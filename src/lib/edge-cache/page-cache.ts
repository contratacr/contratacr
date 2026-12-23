import { AsyncLocalStorage } from "node:async_hooks";
import { mobileDownloadPlatform } from "../mobile-download-platform";
import { prefersNativeIosAppBanner } from "../mobile/smart-app-banner";
import { PLACE_SECTIONS } from "../directory/place-verticals";
import { GONE_STORE, type GoneStore } from "./gone-marks";
import { unavailableResponse } from "./unavailable-page";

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
// refreshes it. Signed-in people always get a live page.
// When the live page fails (2026-11-30: every ES place answered 500 for about a minute), an earlier copy is better:
// - a 5xx, or no complete answer in 4 s (2 s when the copy is under 1 h old) → the kept copy (STALE-IF-ERROR): up to 6 h old
//   for lists and the home, up to 1 h for a place (other data centers cannot see that a place was removed);
// - a 200 rendered while Supabase was failing (parts missing) → the kept copy, up to 1 h old; after that the live page,
//   so one optional block that always fails cannot freeze a page for a day;
// - no usable copy → a light 503 with Retry-After and the house screen (unavailable-page.ts), never a raw 500, and never
//   a 404 from a render that overlapped a failure.
// A removed place never comes back: a clean 404/410 of /negocios/<slug> leaves a mark for the slug (no user agent, query,
// language or /menu; whoever saw it, since a 404 of these pages does not depend on the person); so do a clean 301/308 to another
// slug, and the read of the place itself when it finds nothing (gone-marks.ts), because an RSC navigation to a missing place is
// a 200. Every copy of that place and
// of its menu that started rendering before the mark is dead, fresh or not. The mark is a time, so a republished place is
// kept again without reviving what other variants hold of the old one. A clean 404 of /menu (a place without a published
// menu) marks only the menu. A mark that cannot be read counts as a removal.
// A copy (fresh or not) is only used while its stylesheets and scripts exist in this Worker's assets: after a deploy the
// old ones are gone and the page would come out without styles. A copy whose files are gone is deleted.
// What failed stays visible behind a copy or the 503: X-CCR-Origin-Status (500, exception, timeout, 404, partial),
// X-CCR-Origin-Supabase (failing = a Supabase call failed in this isolate meanwhile, an outage; ok = look for a bug;
// unknown = too slow to tell yet) and a log line with the same, error for a bug and warn for the rest. Also for the refresh nobody waits for.
// The home streams its bands, so waiting for the whole page would delay its first byte; it has nothing that depends on the
// clock either: its copy is served (and refreshed behind) for 6 h instead of 10 minutes.
// Only anonymous requests get or leave copies; for the rest only the 503 applies (documents, not RSC or actions).
// The X-CCR-Edge-Cache header says HIT, STALE, STALE-IF-ERROR, MISS or BYPASS.
const FRESH_SECONDS = 60;
const MAX_STALE_SECONDS = 600;
const HOME_STALE_SECONDS = 21_600;
const STALE_IF_ERROR_SECONDS = 21_600;
const STALE_IF_DEGRADED_SECONDS = 3_600;
// How long a visitor waits for the live page when there is a copy: less when the copy is recent (up to 1 h).
const RENDER_PATIENCE_MS = 4_000;
const RENDER_PATIENCE_RECENT_MS = 2_000;
const PLACE_STALE_IF_ERROR_SECONDS = 3_600;
const GONE_SECONDS = 2 * STALE_IF_ERROR_SECONDS; // longer than any copy
const STORED_AT = "x-ccr-stored-at";
const GONE_AT = "x-ccr-gone-at";
const BUILD_FILES = "x-ccr-build-files";
const ORIGINAL_CACHE_CONTROL = "x-ccr-original-cache-control";
export const EDGE_CACHE_HEADER = "X-CCR-Edge-Cache";
const READS_HEADER = "X-CCR-Reads";

const SECTION_SEGMENTS = Array.from(new Set(["lugares", ...PLACE_SECTIONS.flatMap((s) => [s.section, s.pathEn])]));
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The home ("/", "/en") joined on 2026-11-29 (instant load, docs/qa/carga-inmediata-2026-11-29.md): same rules.
const PUBLIC_DIRECTORY_PATH = new RegExp(
  `^(?:/en)?(?:/|/(?:(?:${SECTION_SEGMENTS.map(escapeRe).join("|")})|negocios/[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?(?:/menu)?)/?)$|^/en$`,
);

const PLACE_PATH = /^(?:\/en)?\/negocios\/([^/]+)(\/menu)?\/?$/;
const staleIfErrorSeconds = (pathname: string) => (PLACE_PATH.test(pathname) ? PLACE_STALE_IF_ERROR_SECONDS : STALE_IF_ERROR_SECONDS);

type Ctx = { waitUntil(promise: Promise<unknown>): void };
type Handle<E, C> = (request: Request, env: E, ctx: C) => Promise<Response>;
const refreshing = new Set<string>();
// While one visit renders an expired page (or just failed to), the others of this data center get the kept copy at once for
// this long. Before, every visit started the same heavy reads again on a database that was already late (2026-12-22).
const ATTEMPT_SECONDS = 60;
function attemptKey(key: Request): Request {
  const url = new URL(key.url);
  url.pathname = url.pathname.replace("/v1/page", "/v1/attempt");
  return new Request(url.href);
}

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

// Ad click ids (2026-11-30): unique per click, so a copy kept under one is never read again, and every ad visit would
// leave one more. They are not dropped from the key either: the page names its own address (search included) and the
// browser is moved to it when it starts, so a copy made for another address would erase the id before the pixel reads it.
// Such a visit is rendered live and not kept. Campaign tags (utm_*) repeat across visitors and stay in the key.
const CLICK_IDS = ["fbclid", "gclid", "gbraid", "wbraid", "dclid", "msclkid", "ttclid", "twclid", "li_fat_id", "igshid", "mc_eid"];

/** Pure (exported for tests): may this request be answered from / stored in the shared cache? */
export function anonymousCacheable(request: Request): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  const url = new URL(request.url);
  if (!isPublicDirectoryPath(url.pathname) || url.searchParams.has("_rsc")) return false;
  if (CLICK_IDS.some((id) => url.searchParams.has(id))) return false;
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

function goneKey(request: Request, scope: string): Request {
  return new Request(`${new URL(request.url).origin}/__ccr-edge-cache/v1/gone/negocios/${scope}`);
}

/** When this place (or its menu) was last seen removed in this data center; 0 = never. Throws if the cache cannot say. */
async function goneAt(cache: Cache, request: Request): Promise<number> {
  const place = PLACE_PATH.exec(new URL(request.url).pathname);
  if (!place) return 0;
  const marks = await Promise.all([place[1]!, ...(place[2] ? [place[1]! + place[2]] : [])].map((scope) => cache.match(goneKey(request, scope))));
  return Math.max(...marks.map((mark) => (mark ? Number(mark.headers.get(GONE_AT)) || Infinity : 0)));
}

const isGone = (response: Response | null | undefined) => response?.status === 404 || response?.status === 410;

/** A permanent redirect to another place (renamed or merged); not to the same one (language, slash, _rsc). */
function movedAway(request: Request, response: Response | null | undefined): boolean {
  if (response?.status !== 301 && response?.status !== 308) return false;
  const here = PLACE_PATH.exec(new URL(request.url).pathname);
  const there = PLACE_PATH.exec(new URL(response.headers.get("location") ?? "", request.url).pathname);
  return !!here && !!there && here[1] !== there[1];
}

const removed = (request: Request, response: Response | null | undefined) => isGone(response) || movedAway(request, response);

async function mark(cache: Cache, request: Request, scope: string) {
  try {
    await cache.put(goneKey(request, scope), new Response("gone", {
      headers: { "Cache-Control": `public, max-age=${GONE_SECONDS}`, [GONE_AT]: String(Date.now()) },
    }));
  } catch (error) {
    console.error("[page-cache] a removal could not be noted", error);
  }
}

/** A clean 404/410 or move: the page's own copy goes, and for a place every other variant of it (see the header). */
async function noteGone(cache: Cache, request: Request, response: Response, key: Request | null) {
  const place = PLACE_PATH.exec(new URL(request.url).pathname);
  if (place) await mark(cache, request, place[1]! + (movedAway(request, response) ? "" : place[2] ?? ""));
  if (key) await cache.delete(key).catch(() => undefined);
}

const goneStorage = new AsyncLocalStorage<GoneStore>();
/** What failed in this request's render; null outside the Worker cache. */
type Run = GoneStore | null;
const failedSince = (run: Run, startedAt: number) => !!run && run.failedAt >= startedAt;
(globalThis as unknown as Record<symbol, unknown>)[GONE_STORE] = goneStorage;

type Failure = { origin: string; supabase: "failing" | "ok" | "unknown"; what?: string };

function failureOf(response: Response | null, run: Run, startedAt: number): Failure {
  return { origin: response ? String(response.status) : "exception", supabase: failedSince(run, startedAt) ? "failing" : "ok", ...(run?.failures.length ? { what: run.failures.join(" ") } : {}) };
}

/** The path only: never the query, a cookie or a header. */
function logFailure(request: Request, failure: Failure) {
  const line = `[page-cache] origin failure ${JSON.stringify({ path: new URL(request.url).pathname, ...failure })}`;
  if (failure.supabase === "ok") console.error(line);
  else console.warn(line);
}

// Why a page was not kept (2026-11-30: the home was MISS on every request): one log line, and the last reasons per path in
// this isolate for the X-CCR-Not-Kept header of the test Worker (CCR_SERVER_TIMING=1). Call and status only, no data.
const notKeptReasons = new Map<string, string>();
function notKept(key: Request, pathname: string, run: GoneStore) {
  const what = run.failures.join(" ") || "unknown";
  console.warn(`[page-cache] not kept ${JSON.stringify({ path: pathname, what })}`);
  notKeptReasons.delete(key.url);
  notKeptReasons.set(key.url, what);
  if (notKeptReasons.size > 100) notKeptReasons.delete(notKeptReasons.keys().next().value!);
}

function explained(response: Response, failure: Failure, debug = false): Response {
  response.headers.set("X-CCR-Origin-Status", failure.origin);
  response.headers.set("X-CCR-Origin-Supabase", failure.supabase);
  // What failed (calls and statuses) only on the test Worker (CCR_SERVER_TIMING=1); the log has it everywhere.
  if (debug && failure.what) response.headers.set("X-CCR-Origin-Failed", failure.what);
  return response;
}


function withState(response: Response, state: string, restoreCacheControl = false): Response {
  const out = new Response(response.body, response);
  out.headers.set(EDGE_CACHE_HEADER, state);
  if (restoreCacheControl) {
    out.headers.set("Cache-Control", response.headers.get(ORIGINAL_CACHE_CONTROL) ?? "private, no-cache, no-store, max-age=0, must-revalidate");
    out.headers.delete(ORIGINAL_CACHE_CONTROL);
    out.headers.delete(STORED_AT);
    out.headers.delete(BUILD_FILES);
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
async function store(cache: Cache, key: Request, response: Response, body: ReadableStream<Uint8Array>, run: Run, startedAt: number, pathname: string) {
  const buffered = await new Response(body).arrayBuffer();
  if (failedSince(run, startedAt)) return notKept(key, pathname, run!);
  await put(cache, key, response, buffered, startedAt, pathname);
}

/** `startedAt`: the copy is as old as the start of its render, so a removal noted meanwhile makes it dead. */
async function put(cache: Cache, key: Request, response: Response, buffered: ArrayBuffer, startedAt: number, pathname: string) {
  const headers = new Headers(response.headers);
  headers.set(ORIGINAL_CACHE_CONTROL, response.headers.get("cache-control") ?? "");
  headers.set("Cache-Control", `public, max-age=${staleIfErrorSeconds(pathname)}`);
  headers.set(STORED_AT, String(startedAt));
  headers.set(BUILD_FILES, buildFilesOf(new TextDecoder().decode(buffered)).join(" "));
  headers.delete(EDGE_CACHE_HEADER);
  headers.delete(READS_HEADER);
  // The stored copy never carries a cookie (storable() allowed only NEXT_LOCALE for the URL's own language).
  headers.delete("set-cookie");
  await cache.put(key, new Response(buffered, { status: 200, headers }));
}

type Assets = { fetch(request: Request): Promise<Response> };

/** Pure (exported for tests): the build files a page needs to be drawn (every stylesheet, the first scripts). */
export function buildFilesOf(html: string): string[] {
  const all = Array.from(new Set(html.match(/\/_next\/static\/[^"'\\\s<>?]+\.(?:css|js)/g) ?? []));
  return [...all.filter((f) => f.endsWith(".css")), ...all.filter((f) => f.endsWith(".js")).slice(0, 12)];
}

// One isolate runs one deployed version, so a file's presence never changes inside it (completed values only).
const presentFiles = new Map<string, boolean>();

/** Can a kept copy still be drawn: are its build files in this Worker's assets (they change with each deploy)? */
async function drawable(copy: Response, request: Request, env: unknown): Promise<"yes" | "gone" | "unknown"> {
  const assets = (env as { ASSETS?: Assets } | undefined)?.ASSETS;
  if (!assets) return "yes";
  // A copy stored before this header existed has an unknown build.
  const files = (copy.headers.get(BUILD_FILES) ?? "/_unknown-build").split(" ").filter(Boolean);
  try {
    const found = await Promise.all(files.map(async (f): Promise<"yes" | "gone" | "unknown"> => {
      const known = presentFiles.get(f);
      if (known !== undefined) return known ? "yes" : "gone";
      const answer = await assets.fetch(new Request(new URL(f, request.url).href, { method: "HEAD" }));
      if (!answer.ok && answer.status !== 404) return "unknown";
      presentFiles.set(f, answer.ok);
      return answer.ok ? "yes" : "gone";
    }));
    return found.includes("gone") ? "gone" : found.includes("unknown") ? "unknown" : "yes";
  } catch {
    return "unknown";
  }
}

/** A browser opening the page (not an RSC payload, a prefetch or a server action, which Next's client handles itself). */
function documentRequest(request: Request): boolean {
  const h = request.headers;
  return !new URL(request.url).searchParams.has("_rsc")
    && !["rsc", "next-router-state-tree", "next-router-prefetch", "next-router-segment-prefetch", "next-action"].some((name) => h.has(name));
}

async function tryHandle<E, C>(request: Request, env: E, ctx: C, handle: Handle<E, C>): Promise<Response | null> {
  try {
    return await handle(request, env, ctx);
  } catch (error) {
    console.error("[page-cache] the page threw", error);
    return null;
  }
}

type Rendered = { response: Response | null; body: ArrayBuffer | null; degraded: boolean; startedAt: number };

/** Renders to the end (nothing streamed): only used when there is an earlier copy to fall back to. */
async function renderWhole<E, C>(request: Request, env: E, ctx: C, handle: Handle<E, C>, run: Run): Promise<Rendered> {
  const startedAt = Date.now() - 1;
  const response = await tryHandle(request, env, ctx, handle);
  let body: ArrayBuffer | null = null;
  try {
    body = response?.body ? await response.arrayBuffer() : null;
  } catch {
    logFailure(request, failureOf(null, run, startedAt));
    return { response: null, body: null, degraded: true, startedAt };
  }
  if (!response || response.status >= 500) logFailure(request, failureOf(response, run, startedAt));
  const degraded = failedSince(run, startedAt);
  if (degraded && response?.status === 200) notKept(cacheKey(request), new URL(request.url).pathname, run!);
  return { response, body, degraded, startedAt };
}

async function keepRendered(cache: Cache, key: Request, request: Request, rendered: Rendered) {
  const { response, body, degraded } = rendered;
  if (!response || degraded) return;
  if (removed(request, response)) await noteGone(cache, request, response, key);
  else if (request.method === "GET" && body && storable(new Response(body, response), new URL(request.url).pathname)) await put(cache, key, response, body, rendered.startedAt, new URL(request.url).pathname);
}

/** Worker fetch wrapper: serves anonymous directory pages from the edge cache (see the header comment). */
export async function withAnonymousPageCache<E, C extends Ctx>(request: Request, env: E, ctx: C, next: Handle<E, C>): Promise<Response> {
  const cache = edgeCache();
  // Every request, not only the cached paths: a place is also read from other addresses (an encoded slug, for one).
  const debug = (env as { CCR_SERVER_TIMING?: string } | undefined)?.CCR_SERVER_TIMING === "1";
  const run: Run = cache ? { gone: (scope) => mark(cache, request, scope), failures: [], failedAt: 0, failCount: 0, ...(debug ? { reads: [], startedAt: Date.now() } : {}) } : null;
  const inRequest: Handle<E, C> = run ? (r, e, c) => goneStorage.run(run, () => next(r, e, c)) : next;
  // Test Worker only: every Supabase call made before the first byte (name, start+duration in ms, status), to see what a slow page waited for.
  const handle: Handle<E, C> = !run?.reads ? inRequest : async (r, e, c) => {
    const answer = await inRequest(r, e, c);
    const out = new Response(answer.body, answer);
    out.headers.set(READS_HEADER, run.reads!.join(", ").slice(0, 6_000));
    return out;
  };
  const head = request.method === "HEAD";
  const pathname = new URL(request.url).pathname;
  if (!isPublicDirectoryPath(pathname) || (request.method !== "GET" && !head)) return handle(request, env, ctx);
  if (!cache || !anonymousCacheable(request)) {
    const startedAt = Date.now() - 1;
    if (!documentRequest(request)) {
      const live = await handle(request, env, ctx);
      if (cache && removed(request, live) && !failedSince(run, startedAt)) await noteGone(cache, request, live, null);
      return cache ? withState(live, "BYPASS") : live;
    }
    const live = await tryHandle(request, env, ctx, handle);
    const failure = failureOf(live, run, startedAt);
    const failed = !live || live.status >= 500;
    if (failed) logFailure(request, failure);
    if (cache && live && removed(request, live) && failure.supabase === "ok") await noteGone(cache, request, live, null);
    const answer = failed ? explained(unavailableResponse(request, live), failure, debug) : live;
    return cache ? withState(answer, "BYPASS") : answer;
  }
  const key = cacheKey(request);
  const why = (response: Response) => {
    const what = debug && notKeptReasons.get(key.url);
    if (what) response.headers.set("X-CCR-Not-Kept", what);
    return response;
  };
  let cached: Response | undefined;
  try {
    const [copy, removedAt] = await Promise.all([cache.match(key), goneAt(cache, request)]);
    cached = copy;
    const dead = copy && Number(copy.headers.get(STORED_AT) ?? 0) <= removedAt ? "gone" : copy && await drawable(copy, request, env);
    if (dead && dead !== "yes") {
      cached = undefined;
      if (dead === "gone") ctx.waitUntil(cache.delete(key).catch(() => undefined));
    }
  } catch {
    cached = undefined;
  }
  const age = cached ? (Date.now() - Number(cached.headers.get(STORED_AT) ?? 0)) / 1000 : Infinity;
  const kept = (state: string) => withState(head ? new Response(null, cached!) : cached!, state, true);
  if (cached && age < FRESH_SECONDS) return kept("HIT");
  if (cached && age < (/^\/(?:en\/?)?$/.test(pathname) ? HOME_STALE_SECONDS : MAX_STALE_SECONDS)) {
    if (!refreshing.has(key.url)) {
      refreshing.add(key.url);
      const fresh = new Request(request.url, { method: "GET", headers: request.headers });
      ctx.waitUntil(renderWhole(fresh, env, ctx, handle, run).then((r) => keepRendered(cache, key, fresh, r))
        .catch(() => undefined).finally(() => refreshing.delete(key.url)));
    }
    return why(kept("STALE"));
  }
  const usable = (limit: number) => !!cached && age < limit;
  if (!usable(staleIfErrorSeconds(pathname))) {
    // Nothing to fall back to: stream the page as it renders (a HEAD request never stores, it has no body).
    const startedAt = Date.now() - 1;
    const response = await tryHandle(request, env, ctx, handle);
    const failure = failureOf(response, run, startedAt);
    const falseMissing = isGone(response) && failure.supabase === "failing";
    if (!response || response.status >= 500 || falseMissing) {
      logFailure(request, failure);
      return withState(explained(unavailableResponse(request, response), failure, debug), "MISS");
    }
    if (removed(request, response) && failure.supabase === "ok") await noteGone(cache, request, response, key);
    if (head || !storable(response, pathname)) return why(withState(response, "MISS"));
    const [forClient, forCache] = response.body!.tee();
    ctx.waitUntil(store(cache, key, response, forCache, run, startedAt, pathname).catch(() => undefined));
    return why(withState(new Response(forClient, response), "MISS"));
  }
  const attempt = attemptKey(key);
  // Asked again after the wait: visits of the same instant all found no mark.
  if (refreshing.has(key.url) || await cache.match(attempt).then(Boolean, () => false) || refreshing.has(key.url)) return why(kept("STALE"));
  refreshing.add(key.url);
  ctx.waitUntil(cache.put(attempt, new Response("1", { headers: { "Cache-Control": `public, max-age=${ATTEMPT_SECONDS}` } })).catch(() => undefined));
  // There is an earlier copy: wait for the whole page, so a failure half-way can still be replaced.
  const startedAt = Date.now() - 1;
  const work = renderWhole(request, env, ctx, handle, run);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const patience = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), usable(STALE_IF_DEGRADED_SECONDS) ? RENDER_PATIENCE_RECENT_MS : RENDER_PATIENCE_MS); });
  const rendered = await Promise.race([work, patience]);
  clearTimeout(timer);
  const settled = work.then((r) => keepRendered(cache, key, request, r)).catch(() => undefined).finally(() => refreshing.delete(key.url));
  if (removed(request, rendered?.response)) await settled; // the mark is there before the visitor reads the 404
  else ctx.waitUntil(settled);
  const status = rendered?.response?.status ?? 0;
  const failed = !rendered || !rendered.response || status >= 500 || (isGone(rendered.response) && rendered.degraded);
  const partial = !failed && rendered!.degraded && status === 200 && usable(STALE_IF_DEGRADED_SECONDS);
  if (failed || partial) {
    const origin = !rendered ? "timeout" : partial ? "partial" : rendered.response ? String(status) : "exception";
    const failure: Failure = { origin, supabase: (rendered ? rendered.degraded : failedSince(run, startedAt)) ? "failing" : rendered ? "ok" : "unknown", ...(run?.failures.length ? { what: run.failures.join(" ") } : {}) };
    if (!rendered) logFailure(request, failure);
    return explained(kept("STALE-IF-ERROR"), failure, debug);
  }
  return withState(new Response(rendered!.body, rendered!.response!), "MISS");
}
