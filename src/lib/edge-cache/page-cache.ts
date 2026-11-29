import { mobileDownloadPlatform } from "../mobile-download-platform";
import { prefersNativeIosAppBanner } from "../mobile/smart-app-banner";
import { PLACE_SECTIONS } from "../directory/place-verticals";
import { SUPABASE_FAILURE_STAMP } from "../supabase/bounded-fetch";

// Supabase IO budget (2026-11-29, docs/infra/supabase-io-budget.md): anonymous HTML of the public directory pages is
// kept in the Cloudflare Cache API of the data center (caches.default: free on every plan, not replicated between data
// centers; cache.match ignores stale-while-revalidate, so that part is done here by hand).
//
// Only these requests are served from or stored in the cache, everything else goes straight to Next:
// - GET (or HEAD, read only) of a directory section (/restaurantes, /en/restaurantes, /lugares…) or a place page (/negocios/<slug>, /menu);
// - the home (/, /en) too since 2026-11-29;
// - with NO Cookie header at all (no session, no device cookie, no language/banner/consent choice: the layout reads
//   those) and no Authorization header; never an RSC/prefetch/server-action request;
// - the key is the full URL plus the user-agent bucket the layout renders differently (Android / iOS / other and the
//   Safari smart-banner case).
// A response is stored only when it is a 200 text/html page whose only Set-Cookie (if any) is NEXT_LOCALE for the URL's
// language (stripped from the stored copy), and no Supabase call failed in this
// isolate while it was being rendered (bounded-fetch.ts stamps every failure): an outage is never frozen in the cache.
// Fresh 60 s («Abierto ahora» changes with the clock), then served at most 10 more minutes while one background render
// refreshes it. The X-CCR-Edge-Cache header says HIT, STALE, MISS or BYPASS. Signed-in people always get a live page.
const FRESH_SECONDS = 60;
const MAX_STALE_SECONDS = 600;
const KEEP_SECONDS = 3_600;
const STORED_AT = "x-ccr-stored-at";
const ORIGINAL_CACHE_CONTROL = "x-ccr-original-cache-control";
export const EDGE_CACHE_HEADER = "X-CCR-Edge-Cache";

const SECTION_SEGMENTS = Array.from(new Set(["lugares", ...PLACE_SECTIONS.flatMap((s) => [s.section, s.pathEn])]));
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The home ("/", "/en") joined on 2026-11-29 (instant load, docs/qa/carga-inmediata-2026-11-29.md): same rules.
const PUBLIC_DIRECTORY_PATH = new RegExp(
  `^(?:/en)?(?:/|/(?:(?:${SECTION_SEGMENTS.map(escapeRe).join("|")})|negocios/[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?(?:/menu)?)/?)$|^/en$`,
);

type Ctx = { waitUntil(promise: Promise<unknown>): void };
type Handle<E, C> = (request: Request, env: E, ctx: C) => Promise<Response>;
const refreshing = new Set<string>();

function edgeCache(): Cache | null {
  try {
    return (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default ?? null;
  } catch {
    return null;
  }
}

/** Pure (exported for tests): is this a directory page the cache handles at all? */
export function isPublicDirectoryPath(pathname: string): boolean {
  return PUBLIC_DIRECTORY_PATH.test(pathname);
}

/** Pure (exported for tests): may this request be answered from / stored in the shared cache? */
export function anonymousCacheable(request: Request): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  const url = new URL(request.url);
  if (!isPublicDirectoryPath(url.pathname) || url.searchParams.has("_rsc")) return false;
  const h = request.headers;
  if ((h.get("cookie") ?? "").trim() !== "" || h.has("authorization")) return false;
  if (h.has("rsc") || h.has("next-router-state-tree") || h.has("next-router-prefetch") || h.has("next-router-segment-prefetch") || h.has("next-action")) return false;
  return true;
}

/** Pure (exported for tests): the user-agent bucket the layout renders differently. */
export function userAgentBucket(userAgent: string): string {
  return `${mobileDownloadPlatform(userAgent) ?? "web"}-${prefersNativeIosAppBanner(userAgent) ? "safari-banner" : "plain"}`;
}

function cacheKey(request: Request): Request {
  const url = new URL(request.url);
  const key = new URL(`${url.origin}/__ccr-edge-cache/v1/page${url.pathname}`);
  key.search = url.search;
  key.searchParams.set("__ua", userAgentBucket(request.headers.get("user-agent") ?? ""));
  return new Request(key.href);
}

function lastSupabaseFailure(): number {
  return Number((globalThis as Record<string, unknown>)[SUPABASE_FAILURE_STAMP] ?? 0) || 0;
}

function withState(response: Response, state: string, restoreCacheControl = false): Response {
  const out = new Response(response.body, response);
  out.headers.set(EDGE_CACHE_HEADER, state);
  if (restoreCacheControl) {
    out.headers.set("Cache-Control", response.headers.get(ORIGINAL_CACHE_CONTROL) ?? "private, no-cache, no-store, max-age=0, must-revalidate");
    out.headers.delete(ORIGINAL_CACHE_CONTROL);
    out.headers.delete(STORED_AT);
  }
  return out;
}

/**
 * Pure (exported for tests): the Set-Cookie lines a response carries. The middleware writes `NEXT_LOCALE=<locale>` on
 * every request without that cookie, so every anonymous page answered with it and NOTHING was ever stored (all MISS,
 * found 2026-11-29). That one cookie only remembers the language of the URL being read; it is not a session and the
 * body does not depend on it, so it alone does not make a page personal. Any other cookie still does.
 */
export function onlyLocaleCookie(setCookies: string[], pathname: string): boolean {
  const locale = /^\/en(?:\/|$)/.test(pathname) ? "en" : "es";
  return setCookies.every((line) => new RegExp(`^NEXT_LOCALE=${locale};`).test(line.trim()));
}

function setCookieLines(headers: Headers): string[] {
  const all = (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.();
  if (all) return all;
  const one = headers.get("set-cookie");
  return one ? [one] : [];
}

function storable(response: Response, pathname: string): boolean {
  return response.status === 200 && onlyLocaleCookie(setCookieLines(response.headers), pathname)
    && (response.headers.get("content-type") ?? "").includes("text/html") && !!response.body;
}

/** Buffers the second copy of the body and stores it unless a Supabase call failed after `startedAt`. */
async function store(cache: Cache, key: Request, response: Response, body: ReadableStream<Uint8Array>, startedAt: number) {
  const buffered = await new Response(body).arrayBuffer();
  if (lastSupabaseFailure() >= startedAt) return;
  const headers = new Headers(response.headers);
  headers.set(ORIGINAL_CACHE_CONTROL, response.headers.get("cache-control") ?? "");
  headers.set("Cache-Control", `public, max-age=${KEEP_SECONDS}`);
  headers.set(STORED_AT, String(Date.now()));
  headers.delete(EDGE_CACHE_HEADER);
  // The stored copy never carries a cookie (storable() allowed only NEXT_LOCALE for the URL's own language).
  headers.delete("set-cookie");
  await cache.put(key, new Response(buffered, { status: 200, headers }));
}

async function renderAndStore<E, C extends Ctx>(cache: Cache, key: Request, request: Request, env: E, ctx: C, handle: Handle<E, C>) {
  const startedAt = Date.now() - 1;
  const response = await handle(request, env, ctx);
  if (!storable(response, new URL(request.url).pathname)) return response;
  const [forClient, forCache] = response.body!.tee();
  ctx.waitUntil(store(cache, key, response, forCache, startedAt).catch(() => undefined));
  return new Response(forClient, response);
}

/** Worker fetch wrapper: serves anonymous directory pages from the edge cache (see the header comment). */
export async function withAnonymousPageCache<E, C extends Ctx>(request: Request, env: E, ctx: C, handle: Handle<E, C>): Promise<Response> {
  const cache = edgeCache();
  const head = request.method === "HEAD";
  if (!cache || !isPublicDirectoryPath(new URL(request.url).pathname) || (request.method !== "GET" && !head)) return handle(request, env, ctx);
  if (!anonymousCacheable(request)) return withState(await handle(request, env, ctx), "BYPASS");
  const key = cacheKey(request);
  let cached: Response | undefined;
  try {
    cached = await cache.match(key);
  } catch {
    cached = undefined;
  }
  if (cached) {
    const age = (Date.now() - Number(cached.headers.get(STORED_AT) ?? 0)) / 1000;
    if (head) cached = new Response(null, cached);
    if (age < FRESH_SECONDS) return withState(cached, "HIT", true);
    if (age < MAX_STALE_SECONDS) {
      if (!refreshing.has(key.url)) {
        refreshing.add(key.url);
        const refresh = (async () => {
          const startedAt = Date.now() - 1;
          const fresh = await handle(new Request(request.url, { method: "GET", headers: request.headers }), env, ctx);
          if (storable(fresh, new URL(request.url).pathname)) await store(cache, key, fresh, fresh.body!, startedAt);
        })().catch(() => undefined).finally(() => refreshing.delete(key.url));
        ctx.waitUntil(refresh);
      }
      return withState(cached, "STALE", true);
    }
  }
  // A HEAD request can use a stored page but never stores one (it has no body).
  if (head) return withState(await handle(request, env, ctx), "MISS");
  return withState(await renderAndStore(cache, key, request, env, ctx, handle), "MISS");
}
