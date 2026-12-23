import { test, expect } from "playwright/test";
import { buildFilesOf, withAnonymousPageCache, EDGE_CACHE_HEADER } from "../../src/lib/edge-cache/page-cache";
import { readThroughCache, type RpcSource } from "../../src/lib/edge-cache/public-rpc-core";
import { RETRY_SCRIPT } from "../../src/lib/edge-cache/unavailable-page";
import { cleanCacheWith } from "../../src/lib/edge-cache/clean-cache-core";
import { boundedSupabaseFetch, resetSupabaseBreaker } from "../../src/lib/supabase/bounded-fetch";
import { notePlaceGone } from "../../src/lib/edge-cache/gone-marks";
import { SUPABASE_FAILURE_STAMP, markDegradedRender } from "../../src/lib/supabase/bounded-fetch";

// Rules of the Worker's anonymous page cache (src/lib/edge-cache/page-cache.ts), without a server: a fake caches.default,
// fake assets and a fake Next handler. Incident 2026-11-30: every ES place answered 500 for about a minute.
test.describe.configure({ mode: "default" });

const SITE = "https://test.example";
const PLACE = SITE + "/negocios/pan-e-vino";
const LIST = SITE + "/restaurantes";
const PAGE = '<link rel="stylesheet" href="/_next/static/a.css"><script src="/_next/static/b.js"></script>';
const html = (body = PAGE, init: ResponseInit = {}) => new Response(body, { status: 200, ...init, headers: { "content-type": "text/html; charset=utf-8", ...(init.headers as Record<string, string>) } });

let stored: Map<string, Response>;
let pending: Promise<unknown>[];
let assets: Set<string>;
const ctx = { waitUntil(p: Promise<unknown>) { pending.push(p); } };
const env = { ASSETS: { fetch: async (r: Request) => new Response(null, { status: assets.has(new URL(r.url).pathname) ? 200 : 404 }) } };
const realCaches = Object.getOwnPropertyDescriptor(globalThis, "caches");

test.beforeEach(() => {
  stored = new Map(); pending = [];
  // The presence of a file is remembered for the life of an isolate, so a test that needs a missing file names its own.
  assets = new Set(["/_next/static/a.css", "/_next/static/b.js"]);
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: {
    match: async (k: Request) => stored.get(k.url)?.clone(),
    put: async (k: Request, r: Response) => { stored.set(k.url, r); },
    delete: async (k: Request) => stored.delete(k.url),
  } } });
  (globalThis as Record<string, unknown>)[SUPABASE_FAILURE_STAMP] = 0;
});
test.afterAll(() => {
  if (realCaches) Object.defineProperty(globalThis, "caches", realCaches);
  else Reflect.deleteProperty(globalThis, "caches");
});

const isCopy = (k: string) => k.includes("/page/");
const copies = () => [...stored].filter(([k]) => isCopy(k)).map(([, r]) => r);
const over = () => { (globalThis as Record<string, unknown>)[SUPABASE_FAILURE_STAMP] = 0; };
const fail = (what = "500:rpc:dir_test") => { markDegradedRender(what); };
const ask = async (handle: () => Response | Promise<Response>, url = PLACE, init: RequestInit = {}) => {
  const answer = await withAnonymousPageCache(new Request(url, init), env, ctx, async () => handle());
  const text = await answer.text();
  await Promise.all(pending.splice(0));
  return { status: answer.status, state: answer.headers.get(EDGE_CACHE_HEADER), text, headers: answer.headers };
};
/** Stores a good copy and makes it `seconds` old. */
const keep = async (seconds: number, url = PLACE, body = PAGE) => {
  over(); // the outage of an earlier step
  expect((await ask(() => html(body), url)).state).toBe("MISS");
  for (const [k, r] of stored) if (isCopy(k)) stored.set(k, new Response(await r.arrayBuffer(), { headers: { ...Object.fromEntries(r.headers), "x-ccr-stored-at": String(Date.now() - seconds * 1000) } }));
};
/** As if the minute between two attempts to render an expired page had passed. */
const nextAttempt = () => { for (const k of [...stored.keys()]) if (k.includes("/attempt")) stored.delete(k); };
const error500 = () => { fail(); return html("raw error", { status: 500 }); };

test("an ad click id is rendered live and never kept; campaign tags are kept under their own address", async () => {
  // A copy under a unique fbclid would never be read again; a copy for another address would make the browser drop the id.
  for (const id of ["fbclid=IwAR0abc", "gclid=Cj0K", "msclkid=1a2b"]) {
    expect((await ask(() => html(), `${LIST}?${id}`)).state).toBe("BYPASS");
    expect((await ask(() => html(), `${LIST}?utm_source=fb&${id}`)).state).toBe("BYPASS");
  }
  expect(copies()).toHaveLength(0);
  expect((await ask(() => html(), `${LIST}?utm_source=fb&utm_campaign=x`)).state).toBe("MISS");
  expect((await ask(() => html(), `${LIST}?utm_source=fb&utm_campaign=x`)).state).toBe("HIT");
  expect([...stored.keys()].filter(isCopy).every((k) => k.includes("utm_source=fb"))).toBe(true);
});

test("fresh copy is a HIT, a 5 minute one is STALE and refreshes behind", async () => {
  await keep(5);
  expect((await ask(() => html("new"))).state).toBe("HIT");
  stored.clear(); await keep(300);
  expect(await ask(() => html("new"))).toMatchObject({ state: "STALE", text: PAGE });
  expect((await ask(() => html("later"))).text).toBe("new");
});

for (const [name, handle] of [["a 500", error500], ["a thrown error", () => { throw new Error("boom"); }], ["a 404 during a failure", () => { fail(); return html("no", { status: 404 }); }]] as const)
  for (const [kind, url, works, late] of [["list", LIST, 5 * 3600, 7 * 3600], ["place", PLACE, 3500, 3700]] as const)
    test(`${name} on a ${kind} serves the kept copy up to ${kind === "place" ? "1 h" : "6 h"} old, and a 503 after that`, async () => {
      await keep(works, url);
      expect(await ask(handle, url)).toMatchObject({ status: 200, state: "STALE-IF-ERROR", text: PAGE });
      expect(copies().length).toBe(1); // the failure neither replaces nor deletes the copy
      stored.clear(); await keep(late, url);
      const after = await ask(handle, url);
      expect(after).toMatchObject({ status: 503, state: "MISS" });
      expect(after.text).toContain("Tenemos un problema temporal");
      expect(after.headers.get("retry-after")).toBe("30");
      expect(after.headers.get("cache-control")).toContain("no-store");
    });

test("an expired page is rendered once at a time: the other visits get the kept copy at once, and nobody insists for a minute after a failure", async () => {
  await keep(2 * 3600, LIST);
  let renders = 0;
  const slow = () => { renders++; return new Promise<Response>((r) => setTimeout(() => r(html("new")), 300)); };
  const answers = await Promise.all([ask(slow, LIST), ask(slow, LIST), ask(slow, LIST)]);
  expect(renders).toBe(1);
  expect(answers.map((a) => a.text).sort()).toEqual([PAGE, PAGE, "new"].sort());
  stored.clear(); await keep(2 * 3600, LIST);
  expect((await ask(error500, LIST)).state).toBe("STALE-IF-ERROR");
  over();
  expect(await ask(() => { throw new Error("must not render"); }, LIST)).toMatchObject({ status: 200, state: "STALE", text: PAGE });
  nextAttempt();
  expect((await ask(() => html("recovered"), LIST)).text).toBe("recovered");
});

test("an expired answer of the database is asked for once a minute while it fails", async () => {
  let calls = 0;
  const source: RpcSource = { call: async () => { calls++; return calls === 1 ? { data: "first", error: null } : { data: null, error: { message: "timeout" } }; }, later: (work) => { pending.push(work); } };
  const read = async () => { const a = await readThroughCache<string>(source, "dir_search", { p_vertical: "restaurant" }, { freshSeconds: 0, maxStaleSeconds: 3600 }); await Promise.all(pending.splice(0)); return a.data; };
  for (let i = 0; i < 5; i++) expect(await read()).toBe("first");
  expect(calls).toBe(2);
});

test("a slow render serves the kept copy", async () => {
  await keep(3600 * 2, LIST);
  const started = Date.now();
  expect((await ask(() => new Promise<Response>((r) => setTimeout(() => r(html("slow but good")), 4600)), LIST)).state).toBe("STALE-IF-ERROR");
  expect(Date.now() - started).toBeLessThan(7000);
  await expect.poll(async () => (await copies()[0]!.clone().text())).toBe("slow but good"); // finished behind and stored
  stored.clear(); await keep(1800);
  const late = await ask(() => new Promise<Response>((r) => setTimeout(() => r(html("late")), 2600)));
  expect([late.text, late.headers.get("x-ccr-origin-status"), late.headers.get("x-ccr-origin-supabase")]).toEqual([PAGE, "timeout", "unknown"]);
});

test("a partial page (Supabase failing) prefers a copy up to 1 h old, is never stored, then the live page wins", async () => {
  await keep(1800);
  const partial = () => { fail(); return html("partial"); };
  expect(await ask(partial)).toMatchObject({ state: "STALE-IF-ERROR", text: PAGE });
  stored.clear(); await keep(2 * 3600, LIST);
  expect(await ask(partial, LIST)).toMatchObject({ status: 200, state: "MISS", text: "partial" });
  expect(copies()[0] && await copies()[0]!.clone().text()).toBe(PAGE);
  stored.clear();
  expect((await ask(partial)).text).toBe("partial");
  expect(copies().length).toBe(0);
});

const gone = () => html("gone", { status: 404 });
const IPHONE = { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" };
const ANDROID = { "user-agent": "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36" };
/** Every variant of one place that gets its own copy. */
const VARIANTS: [string, string, Record<string, string>][] = [
  ["desktop", PLACE, {}], ["iPhone", PLACE, IPHONE], ["Android", PLACE, ANDROID], ["query", PLACE + "?x=1", {}], ["/en", SITE + "/en/negocios/pan-e-vino", {}],
  ["/menu", PLACE + "/menu", {}], ["/en menu on iPhone", SITE + "/en/negocios/pan-e-vino/menu", IPHONE], ["trailing slash", PLACE + "/", {}],
];
const keepAll = async (seconds: number, variants = VARIANTS) => {
  over();
  for (const [, url, headers] of variants) expect((await ask(() => html(), url, { headers })).state).toBe("MISS");
  expect(copies().length).toBe(variants.length);
  for (const [k, r] of stored) if (isCopy(k)) stored.set(k, new Response(await r.clone().arrayBuffer(), { headers: { ...Object.fromEntries(r.headers), "x-ccr-stored-at": String(Date.now() - seconds * 1000) } }));
};
/** In an outage, what each variant answers. */
const inOutage = async (variants = VARIANTS) => Object.fromEntries(await variants.reduce(async (all, [name, url, headers]) => {
  const done = await all; const a = await ask(error500, url, { headers });
  return [...done, [name, a.status] as [string, number]];
}, Promise.resolve([] as [string, number][])));
const all = (status: number, variants = VARIANTS) => Object.fromEntries(variants.map(([name]) => [name, status]));
const later = () => new Promise((r) => setTimeout(r, 5));

test("a removed place never comes back from any variant: user agent, query, /en, /menu", async () => {
  await keepAll(900);
  expect((await ask(gone)).status).toBe(404);
  expect(await inOutage()).toEqual(all(503));
});

test("the same when the 404 arrives on another variant, behind a STALE answer, on a HEAD, or to somebody with cookies", async () => {
  const ways: [string, () => Promise<unknown>][] = [
    ["/en", () => ask(gone, SITE + "/en/negocios/pan-e-vino")], ["query", () => ask(gone, PLACE + "?utm=1")], ["iPhone", () => ask(gone, PLACE, { headers: IPHONE })],
    ["410", () => ask(() => html("gone", { status: 410 }))], ["HEAD", () => ask(gone, PLACE, { method: "HEAD" })],
    ["cookies", () => ask(gone, PLACE, { headers: { cookie: "sb-x-auth-token=1" } })],
  ];
  for (const [name, way] of ways) {
    stored.clear(); await keepAll(900);
    await way();
    expect(await inOutage(), name).toEqual(all(503));
  }
  stored.clear(); await keepAll(300); // STALE: the refresh behind it finds the 404
  expect((await ask(gone)).state).toBe("STALE");
  expect(await inOutage()).toEqual(all(503));
});

test("a removed place is not served fresh (HIT) or STALE from another variant either", async () => {
  for (const seconds of [5, 300]) {
    stored.clear(); await keepAll(seconds);
    await ask(gone, PLACE + "?utm=1");
    for (const [name, url, headers] of VARIANTS) expect(await ask(gone, url, { headers }), name).toMatchObject({ status: 404, state: "MISS" });
  }
});

test("a republished place is kept again, and copies from before its removal stay dead", async () => {
  await keepAll(900);
  await ask(gone); await later();
  expect((await ask(() => html("republished"))).text).toBe("republished");
  expect((await ask(() => html("x"))).state).toBe("HIT");
  expect(await ask(error500)).toMatchObject({ state: "HIT", text: "republished" });
  const others = VARIANTS.slice(1);
  expect(await inOutage(others)).toEqual(all(503, others)); // their copies are the old place
});

test("a page that started rendering before the removal and ended after it is not kept", async () => {
  over();
  let finish = () => {};
  const slow = ask(() => new Promise<Response>((r) => { finish = () => r(html("old place")); }), PLACE, { headers: IPHONE });
  await later(); await ask(gone); await later();
  finish(); await slow;
  expect((await ask(error500, PLACE, { headers: IPHONE })).status).toBe(503);
});

test("a menu that is gone only drops the menu's copies; a 404 during a failure drops nothing; another place is untouched", async () => {
  const MENUS = VARIANTS.filter(([name]) => name.includes("menu")), PLACES = VARIANTS.filter(([name]) => !name.includes("menu"));
  await keepAll(900);
  await ask(gone, PLACE + "/menu?x=2");
  expect(await inOutage(PLACES)).toEqual(all(200, PLACES));
  expect(await inOutage(MENUS)).toEqual(all(503, MENUS));
  stored.clear(); await keepAll(900);
  await ask(() => { fail(); return gone(); });
  await ask(gone, SITE + "/negocios/pan-e-vino-2");
  expect(await inOutage()).toEqual(all(200));
});

test("the mark of a removed place outlives every copy, and place copies do not outlive 1 h", async () => {
  await ask(() => html()); await ask(() => html(), LIST);
  await ask(gone, SITE + "/negocios/otro");
  const maxAge = (part: string) => Number(/max-age=(\d+)/.exec([...stored].find(([k]) => k.includes(part))?.[1].headers.get("cache-control") ?? "")?.[1]);
  expect(maxAge("/page/negocios/pan-e-vino")).toBe(3600);
  expect(maxAge("/page/restaurantes")).toBe(21_600);
  expect(maxAge("/gone/")).toBeGreaterThan(21_600);
});

test("without its mark readable, a place's copy is not used", async () => {
  await keep(900);
  const cache = (globalThis as unknown as { caches: { default: Cache } }).caches.default, match = cache.match;
  cache.match = async (k) => { if ((k as Request).url.includes("/gone/")) throw new Error("cache down"); return match(k); };
  expect((await ask(error500)).status).toBe(503);
});

test("a 5xx stays visible behind a copy or the 503: header and log tell a bug from an outage, and show no query or cookie", async () => {
  const lines: string[] = [], real = { error: console.error, warn: console.warn };
  console.error = (...a) => { lines.push("error " + a.join(" ")); }; console.warn = (...a) => { lines.push("warn " + a.join(" ")); };
  try {
    const bug = () => html("raw", { status: 500 });
    await keep(1800, PLACE + "?token=secret");
    const copy = await ask(bug, PLACE + "?token=secret");
    expect(copy).toMatchObject({ status: 200, state: "STALE-IF-ERROR" });
    expect([copy.headers.get("x-ccr-origin-status"), copy.headers.get("x-ccr-origin-supabase")]).toEqual(["500", "ok"]);
    nextAttempt();
    const outage = await ask(error500, PLACE + "?token=secret");
    expect([outage.headers.get("x-ccr-origin-status"), outage.headers.get("x-ccr-origin-supabase")]).toEqual(["500", "failing"]);
    over();
    const page = await ask(() => { throw new Error("boom"); }, PLACE, { headers: { cookie: "sb-x-auth-token=secret" } });
    expect([page.status, page.headers.get("x-ccr-origin-status"), page.headers.get("x-ccr-origin-supabase")]).toEqual([503, "exception", "ok"]);
    stored.clear(); await keep(300, LIST); lines.length = 0;
    expect((await ask(bug, LIST)).state).toBe("STALE"); // hidden refresh: only the log can show it
    expect(lines.join("\n")).toContain('"path":"/restaurantes"');
    expect(lines.join("\n")).toMatch(/^error .*"origin":"500".*"supabase":"ok"/m);
    stored.clear(); lines.length = 0;
    await ask(error500, PLACE + "?token=secret", { headers: { cookie: "a=secret" } });
    expect(lines.join("\n")).toMatch(/^warn .*"origin":"500".*"supabase":"failing"/m);
    expect(lines.join("\n")).not.toContain("secret");
  } finally { Object.assign(console, real); }
});

// The kept answer of dir_place_public (public-rpc.ts) follows the same rules, for signed-in renders too.
const PLACE_RPC = { freshSeconds: 0, maxStaleSeconds: 0, maxErrorSeconds: 3600 };
const readPlace = (answer: () => Promise<{ data: unknown; error: { message: string } | null }>, slug = "pan-e-vino") => {
  const source: RpcSource = { call: answer, later: (work) => { pending.push(work); } };
  return readThroughCache<string>(source, "dir_place_public", { p_slug: slug }, PLACE_RPC);
};
const good = async () => ({ data: "the place", error: null }), none = async () => ({ data: null, error: null });
const broken = async () => ({ data: null, error: { message: "supabase-unavailable" } });
const ageRpc = async (seconds: number) => { for (const [k, r] of stored) if (k.includes("/rpc/")) stored.set(k, new Response(await r.clone().text(), { headers: { ...Object.fromEntries(r.headers), "x-ccr-stored-at": String(Date.now() - seconds * 1000) } })); };

// RSC navigations. What Next answers (test, 2026-11-30): a missing place is 200 text/x-component with the 404 only in the
// body; a redirect of the middleware has its real status. The page's read (dir_place_public) is what knows.
const RSC = { rsc: "1" };
const rscMissing = async () => {
  await readPlace(none);
  return new Response('e:E{"digest":"NEXT_HTTP_ERROR_FALLBACK;404"}', { headers: { "content-type": "text/x-component" } });
};

test("a removed place found by an RSC navigation, in any form, leaves the mark", async () => {
  const ways: [string, string, Record<string, string>][] = [
    ["RSC", PLACE + "?_rsc=abc", RSC], ["RSC with cookies", PLACE + "?_rsc=abc", { ...RSC, cookie: "sb-x-auth-token=1" }], ["RSC /en", SITE + "/en/negocios/pan-e-vino?_rsc", RSC],
    ["RSC state tree", PLACE + "?_rsc=abc", { ...RSC, "next-router-state-tree": "x" }], ["RSC iPhone", PLACE + "?_rsc=abc", { ...RSC, ...IPHONE }],
    ["encoded slug", SITE + "/negocios/pan%2De-vino", {}], ["encoded slug, RSC", SITE + "/n%65gocios/pan-e-vino?_rsc=abc", RSC], ["page with another address", SITE + "/otra/pagina", {}],
  ];
  for (const [name, url, headers] of ways) {
    stored.clear(); await keepAll(900);
    expect((await ask(rscMissing, url, { headers })).status, name).toBe(200);
    expect(await inOutage(), name).toEqual(all(503));
  }
});

test("an RSC status 404 or 410 also counts, and a 308 to another place; not a redirect to the same one, a 307 or a failure", async () => {
  const to = (location: string, status = 308) => () => new Response(null, { status, headers: { location } });
  const marks: [string, () => Response, Record<string, string>][] = [
    ["404", gone, RSC], ["410", () => html("gone", { status: 410 }), RSC],
    ["308 RSC", to("/negocios/pan-nuevo?_rsc=1"), RSC], ["308", to("/negocios/pan-nuevo"), {}], ["301", to("/negocios/pan-nuevo", 301), {}], ["308 full", to(SITE + "/en/negocios/pan-nuevo"), {}],
    ["308 cookies", to("/negocios/pan-nuevo"), { cookie: "a=1" }], ["308 menu to another place", to("/negocios/pan-nuevo/menu"), {}],
  ];
  for (const [name, handle, headers] of marks) {
    stored.clear(); await keepAll(900);
    expect((await ask(handle, PLACE + "?r=1", { headers })).status, name).toBe(handle().status);
    expect(await inOutage(), name).toEqual(all(503));
  }
  const nothing: [string, () => Response, Record<string, string>][] = [
    ["same slug", to("/negocios/pan-e-vino?_rsc=xyz", 308), RSC], ["307", to("/negocios/pan-nuevo", 307), RSC], ["language", to("/en/negocios/pan-e-vino"), {}], ["slash", to(PLACE + "/"), {}],
    ["to the login", to("/login"), { cookie: "a=1" }], ["during a failure", () => { fail(); return gone(); }, RSC], ["308 during a failure", () => { fail(); return to("/negocios/pan-nuevo")(); }, {}],
    ["prefetch (the page is not read)", () => new Response("4:x", { headers: { "content-type": "text/x-component" } }), { ...RSC, "next-router-prefetch": "1" }],
    ["its text in a review", () => new Response('T9,NEXT_HTTP_ERROR_FALLBACK;404', { headers: { "content-type": "text/x-component" } }), RSC],
  ];
  for (const [name, handle, headers] of nothing) {
    stored.clear(); await keepAll(900);
    await ask(handle, PLACE + "?r=1", { headers });
    expect(await inOutage(), name).toEqual(all(200));
  }
});

test("a failed read, another place or an invalid slug leave no mark; a menu read marks only the menu; requests do not mix", async () => {
  const MENUS = VARIANTS.filter(([name]) => name.includes("menu")), PLACES = VARIANTS.filter(([name]) => !name.includes("menu"));
  for (const [name, read] of [["failed", () => readPlace(broken)], ["another place", () => readPlace(none, "otro")], ["good", () => readPlace(good)]] as [string, () => Promise<unknown>][]) {
    stored.clear(); await keepAll(900);
    await ask(async () => { await read(); return new Response("x"); }, PLACE + "?_rsc=1", { headers: RSC });
    expect(await inOutage(), name).toEqual(all(200));
  }
  for (const url of [SITE + "/negocios/PAN-E-VINO", SITE + "/EN/negocios/pan-e-vino"]) {
    stored.clear(); await keepAll(900);
    await ask(gone, url);
    expect(await inOutage(), url).toEqual(all(200));
  }
  stored.clear(); await keepAll(900);
  await ask(async () => { await notePlaceGone("pan-e-vino", "/menu"); return new Response("x"); }, PLACE + "/menu?_rsc=1", { headers: RSC });
  expect(await inOutage(PLACES)).toEqual(all(200, PLACES));
  expect(await inOutage(MENUS)).toEqual(all(503, MENUS));
  // Outside a request there is no store: nothing happens and nothing fails.
  stored.clear(); await notePlaceGone("pan-e-vino");
  expect(stored.size).toBe(0);
  // Two requests at once, on two hosts: each mark lands on its own host.
  const OTHER = "https://other.example/negocios/uno";
  await Promise.all([ask(async () => { await later(); await notePlaceGone("uno"); return new Response("x"); }, OTHER, { headers: RSC }), ask(() => new Response("x"), SITE + "/negocios/dos", { headers: RSC })]);
  expect([...stored.keys()].filter((k) => k.includes("/gone/"))).toEqual(["https://other.example/__ccr-edge-cache/v1/gone/negocios/uno"]);
});

test("the kept list data (dir_search) is used for at most 6 h when the database fails", async () => {
  const list = (answer: RpcSource["call"]) => readThroughCache<string>({ call: answer, later: (w) => { pending.push(w); } }, "dir_search", { p_vertical: "restaurant" }, { freshSeconds: 60 });
  await list(async () => ({ data: "list", error: null }));
  await ageRpc(5 * 3600); expect((await list(broken)).data).toBe("list");
  await ageRpc(7 * 3600); expect((await list(broken)).error).toBeTruthy();
});

test("the kept place data is used for at most 1 h, only when the database fails, and that page is never stored", async () => {
  expect((await readPlace(good)).data).toBe("the place");
  expect((await readPlace(async () => ({ data: "changed", error: null }))).data).toBe("changed"); // always live
  await ageRpc(3500);
  expect((await readPlace(broken)).data).toBe("changed");
  expect((globalThis as Record<string, unknown>)[SUPABASE_FAILURE_STAMP]).toBeGreaterThan(0);
  await ageRpc(3700);
  expect(await readPlace(broken)).toMatchObject({ data: null, error: { message: "supabase-unavailable" } });
});

test("a clean not-found drops the kept place data, also against a slower read that started before it", async () => {
  await readPlace(good); await later();
  expect((await readPlace(none)).data).toBeNull();
  expect((await readPlace(broken)).data).toBeNull();
  let finish = () => {};
  const slow = readPlace(() => new Promise((r) => { finish = () => r({ data: "old place", error: null }); }));
  await later(); await readPlace(none); await later();
  finish(); await slow;
  expect((await readPlace(broken)).data).toBeNull();
  await later(); await readPlace(good); // republished
  expect((await readPlace(broken)).data).toBe("the place");
  expect((await readPlace(broken, "otro")).data).toBeNull();
});

test("without a copy: 503 for a 500 and for a 404 during a failure; a clean 404 stays 404; English copy on /en", async () => {
  expect((await ask(error500)).status).toBe(503);
  expect((await ask(() => { fail(); return html("no", { status: 404 }); })).status).toBe(503);
  over();
  expect((await ask(() => html("no", { status: 404 }))).status).toBe(404);
  const en = await ask(error500, "https://test.example/en/negocios/pan-e-vino");
  expect(en.text).toContain("We have a temporary problem"); expect(en.text).toContain('lang="en"');
  expect(en.headers.get("x-ccr-origin-status")).toBe("500");
});

test("section lists and the home follow the same rule; the home copy is STALE for 6 h", async () => {
  for (const path of ["/restaurantes", "/en/restaurants", "/lugares"]) {
    const url = "https://test.example" + path;
    stored.clear(); await keep(7200, url);
    expect((await ask(error500, url)).state, path).toBe("STALE-IF-ERROR");
  }
  stored.clear(); await keep(7200, "https://test.example/");
  expect((await ask(error500, "https://test.example/")).state).toBe("STALE");
  over();
  expect((await ask(() => html("new"), "https://test.example/")).text).toBe(PAGE);
  expect((await ask(() => html("x"), "https://test.example/")).text).toBe("new");
});

test("signed-in, cookie and authorization requests never read or leave a copy; their documents get the 503, RSC does not", async () => {
  await keep(1800);
  for (const headers of [{ cookie: "sb-x-auth-token=1" }, { cookie: "NEXT_LOCALE=es" }, { authorization: "Bearer x" }] as Record<string, string>[]) {
    expect(await ask(() => html("live"), PLACE, { headers })).toMatchObject({ state: "BYPASS", text: "live" });
    expect(await ask(error500, PLACE, { headers })).toMatchObject({ status: 503, state: "BYPASS" });
  }
  expect(await ask(error500, PLACE, { headers: { rsc: "1" } })).toMatchObject({ status: 500, state: "BYPASS" });
  expect(await copies()[0]!.clone().text()).toBe(PAGE);
  const session = await ask(() => html("x", { status: 500, headers: { "set-cookie": "sb-x-auth-token=2; Path=/" } }), PLACE, { headers: { cookie: "sb-x-auth-token=1" } });
  expect(session.headers.get("set-cookie")).toContain("sb-x-auth-token=2"); // a refreshed session is not lost
});

test("a response with any cookie but this URL's NEXT_LOCALE is never stored", async () => {
  for (const cookie of ["sb-x-auth-token=1; Path=/", "NEXT_LOCALE=en; Path=/"]) {
    await ask(() => html(PAGE, { headers: { "set-cookie": cookie } }));
    expect(copies().length).toBe(0);
  }
  await ask(() => html(PAGE, { headers: { "set-cookie": "NEXT_LOCALE=es; Path=/" } }));
  expect(copies()[0]!.headers.has("set-cookie")).toBe(false);
});

test("a copy whose build files are gone (earlier deploy) is not used, fresh or not", async () => {
  const other = '<link rel="stylesheet" href="/_next/static/old-build.css">';
  await keep(5, PLACE, other);
  expect(await ask(() => html("live"))).toMatchObject({ state: "MISS", text: "live" });
  stored.clear(); await keep(1800, PLACE, other);
  expect((await ask(error500)).status).toBe(503);
  stored.clear(); await keep(1800, PLACE, other.replace("old-build", "older-build"));
  await ask(error500);
  expect(copies().length).toBe(0); // deleted, so it cannot come back after a rollback
  stored.clear(); await keep(1800, PLACE, other.replace("old-build", "unknown-build"));
  const real = env.ASSETS.fetch;
  env.ASSETS.fetch = async () => { throw new Error("assets down"); };
  try { await ask(error500); } finally { env.ASSETS.fetch = real; }
  expect(copies().length).toBe(1); // "could not look" is not "gone"
  env.ASSETS.fetch = async () => new Response(null, { status: 503 });
  try { await ask(error500); } finally { env.ASSETS.fetch = real; }
  expect(copies().length).toBe(1);
  expect(buildFilesOf(PAGE + PAGE)).toEqual(["/_next/static/a.css", "/_next/static/b.js"]);
});

test("HEAD uses a kept copy but never stores; other paths are untouched", async () => {
  await ask(() => html(), PLACE, { method: "HEAD" });
  expect(copies().length).toBe(0);
  await keep(1800);
  expect(await ask(error500, PLACE, { method: "HEAD" })).toMatchObject({ status: 200, state: "STALE-IF-ERROR", text: "" });
  expect(await ask(error500, "https://test.example/empleos")).toMatchObject({ status: 500, state: null, text: "raw error" });
});

test("only this request's own failures count: another request failing at the same time does not stop the page from being kept", async () => {
  let release = () => {};
  const slow = ask(() => new Promise<Response>((r) => { release = () => r(html()); }), LIST);
  await later();
  await ask(error500, SITE + "/negocios/otro"); // fails while the list is still rendering, in the same isolate
  (globalThis as Record<string, unknown>)[SUPABASE_FAILURE_STAMP] = Date.now(); // and a failure outside any request
  release(); await slow;
  expect(copies().length).toBe(1);
  expect((await ask(() => html("x"), LIST)).state).toBe("HIT");
});

test("a page not kept says why: a log line, and on the test Worker the X-CCR-Not-Kept header of the next answer", async () => {
  const lines: string[] = [], real = console.warn;
  console.warn = (...a) => { lines.push(a.join(" ")); };
  try {
    const partial = () => { fail("timeout:rpc:dir_zone_counts"); return html(); };
    await ask(partial, SITE + "/");
    expect(copies().length).toBe(0);
    expect(lines.join("\n")).toContain('[page-cache] not kept {"path":"/","what":"timeout:rpc:dir_zone_counts"}');
    const debug = await withAnonymousPageCache(new Request(SITE + "/"), { ...env, CCR_SERVER_TIMING: "1" }, ctx, async () => html());
    await debug.text(); await Promise.all(pending.splice(0));
    expect(debug.headers.get("x-ccr-not-kept")).toBe("timeout:rpc:dir_zone_counts");
    const plain = await ask(partial, SITE + "/");
    expect(plain.headers.get("x-ccr-not-kept")).toBeNull(); // production: no header
    const failed = await ask(error500, PLACE);
    expect(failed.headers.get("x-ccr-origin-failed")).toBeNull(); // production: what failed is only in the log
    const testWorker = await withAnonymousPageCache(new Request(PLACE + "?t=1"), { ...env, CCR_SERVER_TIMING: "1" }, ctx, async () => error500());
    await testWorker.text(); await Promise.all(pending.splice(0));
    expect(testWorker.headers.get("x-ccr-origin-failed")).toBe("500:rpc:dir_test");
  } finally { console.warn = real; }
});

test("the 503 page reloads itself at most 3 times, and never when storage is blocked or does not keep what it writes", () => {
  type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
  const loads = (storage: () => Store) => {
    let reloads = 0, pending = true;
    while (pending && reloads < 50) {
      pending = false;
      const window = { get sessionStorage() { return storage(); } };
      new Function("window", "location", "setTimeout", RETRY_SCRIPT)(window, { pathname: "/negocios/x", reload() {} }, () => { reloads++; pending = true; });
    }
    return reloads;
  };
  const kept = new Map<string, string>();
  const real: Store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); }, removeItem: (k) => { kept.delete(k); } };
  expect(loads(() => real)).toBe(3);
  expect(kept.size).toBe(0); // cleared after the last try: a later outage gets its 3 tries again
  expect(loads(() => { throw new Error("SecurityError"); })).toBe(0);
  expect(loads(() => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} }))).toBe(0);
  expect(loads(() => ({ getItem: () => null, setItem: () => { throw new Error("QuotaExceeded"); }, removeItem: () => {} }))).toBe(0);
});

// A cross-request cache (unstable_cache) on a kept page: a read that catches the error and returns [] must not leave that []
// for the next requests (2026-11-30 review: the home band of professionals).
test("a value read while Supabase failed is not kept across requests: request B neither gets it from the cache nor is kept on it", async () => {
  const memo = new Map<string, unknown>();
  const fakeUnstableCache = (<A extends unknown[], R>(fn: (...a: A) => Promise<R>, keys?: string[]) => async (...a: A): Promise<R> => {
    const k = (keys ?? []).join("|") + JSON.stringify(a);
    if (memo.has(k)) return memo.get(k) as R;
    const v = await fn(...a); memo.set(k, v); return v; // like unstable_cache: only a value that resolved is kept
  }) as Parameters<typeof cleanCacheWith>[0];
  let database: number = 503;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(database === 200 ? '[{"name":"Ana"}]' : "{}", { status: database })) as typeof fetch;
  resetSupabaseBreaker();
  const db = boundedSupabaseFetch(1000);
  // Like searchProfessionalsUncached: catches the failure and answers an empty list.
  const pros = cleanCacheWith(fakeUnstableCache)(async () => {
    const r = await db("https://db.example/rest/v1/professionals");
    return r.ok ? ((await r.json()) as { name: string }[]).map((p) => p.name) : [];
  }, ["home-pros"]);
  const home = async () => html(`<p>${(await pros()).join(",") || "sin profesionales"}</p>${PAGE}`);
  try {
    const a = await ask(home, SITE + "/");
    expect(a.text).toContain("sin profesionales");
    expect(memo.size).toBe(0); // the [] was not kept
    expect(copies().length).toBe(0); // and neither was A's page
    const b = await ask(home, SITE + "/"); // still failing: B reads again, is not kept either
    expect([b.text.includes("sin profesionales"), memo.size, copies().length]).toEqual([true, 0, 0]);
    database = 200; resetSupabaseBreaker();
    const c = await ask(home, SITE + "/");
    expect(c.text).toContain("Ana");
    expect([memo.size, copies().length]).toEqual([1, 1]);
    database = 503;
    expect((await ask(home, SITE + "/")).state).toBe("HIT"); // the good page
  } finally { globalThis.fetch = realFetch; resetSupabaseBreaker(); }
});

// 2026-12-22: the last good answer outside the data center. A quiet night empties caches.default, and the first visitor of
// /gasolineras waited 11 s for a cold database.
const kept = () => {
  const objects = new Map<string, { value: string; at: number }>();
  return {
    objects,
    store: {
      get: async (k: string) => objects.get(k)?.value ?? null,
      writtenAt: async (k: string) => objects.get(k)?.at ?? null,
      put: async (k: string, value: string) => { objects.set(k, { value, at: Date.now() }); },
      delete: async (k: string) => { objects.delete(k); },
    },
  };
};
const LAST_GOOD = { freshSeconds: 60, maxStaleSeconds: 21_600, lastGoodSeconds: 86_400 };
const sourceOf = (answer: () => unknown, r2: ReturnType<typeof kept>) => {
  const calls: string[] = [];
  const source: RpcSource = {
    call: async (name) => { calls.push(name); const data = await answer(); if (data instanceof Error) return { data: null, error: { message: data.message } }; return { data, error: null }; },
    later: (work) => { pending.push(work); },
    lastGood: async () => r2.store,
  };
  return { source, calls };
};
const settle = async () => { while (pending.length) await Promise.all(pending.splice(0)); };

test("an empty data center answers with the last good copy at once and refreshes behind", async () => {
  const r2 = kept();
  const first = sourceOf(() => "old list", r2);
  expect(await readThroughCache(first.source, "dir_search", { a: 1 }, LAST_GOOD)).toMatchObject({ data: "old list", cache: "MISS" });
  await settle();
  expect(r2.objects.size).toBe(1);
  // The quiet night: nothing left in the data center, the copy is 12 h old and the database takes for ever.
  stored.clear();
  for (const k of [...r2.objects.keys()]) r2.objects.set(k, { value: JSON.stringify({ at: Date.now() - 12 * 3_600_000, data: "old list" }), at: Date.now() - 12 * 3_600_000 });
  let answer: (v: string) => void = () => undefined;
  const cold = sourceOf(() => new Promise((resolve) => { answer = resolve; }), r2);
  const seen = await readThroughCache(cold.source, "dir_search", { a: 1 }, LAST_GOOD);
  expect(seen).toMatchObject({ data: "old list", cache: "STALE" });
  expect(seen.ageSeconds).toBeGreaterThan(40_000);
  // The next visitor of this data center, while the database is still thinking, does not wait either.
  expect(await readThroughCache(cold.source, "dir_search", { a: 1 }, LAST_GOOD)).toMatchObject({ data: "old list", cache: "STALE" });
  expect(cold.calls).toHaveLength(1);
  answer("new list"); await settle();
  expect(await readThroughCache(cold.source, "dir_search", { a: 1 }, LAST_GOOD)).toMatchObject({ data: "new list", cache: "HIT" });
  expect([...r2.objects.values()][0]!.value).toContain("new list");
});

test("with sharedRefresh one data center renews for all of them", async () => {
  const SHARED = { freshSeconds: 300, maxStaleSeconds: 1800, maxErrorSeconds: 0, lastGoodSeconds: 1800, sharedRefresh: true };
  const age = (seconds: number) => { for (const [k, r] of [...stored]) { const h = new Headers(r.headers); h.set("x-ccr-stored-at", String(Date.now() - seconds * 1000)); stored.set(k, new Response(r.body, { headers: h })); } };
  const r2 = kept(), a = sourceOf(() => "first", r2);
  await readThroughCache(a.source, "list", { r: 1 }, SHARED); await settle();
  // This data center's answer is 10 min old; another one renewed the shared copy a moment ago.
  age(600);
  const key = [...r2.objects.keys()][0]!;
  r2.objects.set(key, { value: JSON.stringify({ at: Date.now() - 1000, data: "second" }), at: Date.now() });
  const b = sourceOf(() => "third", r2);
  expect(await readThroughCache(b.source, "list", { r: 1 }, SHARED)).toMatchObject({ data: "first", cache: "STALE" }); await settle();
  expect(b.calls).toHaveLength(0);
  expect(await readThroughCache(b.source, "list", { r: 1 }, SHARED)).toMatchObject({ data: "second", cache: "HIT" });
  // The shared copy is old too: one read, written for the rest although the copy is only minutes old.
  age(600); r2.objects.set(key, { value: JSON.stringify({ at: Date.now() - 400_000, data: "second" }), at: Date.now() - 400_000 });
  await readThroughCache(b.source, "list", { r: 1 }, SHARED); await settle();
  expect(b.calls).toHaveLength(1); expect(r2.objects.get(key)!.value).toContain("third");
  // Another revision (a suspended profile) never sees the earlier list, and a failure is an error, not an old list.
  expect((await readThroughCache(sourceOf(() => new Error("down"), r2).source, "list", { r: 2 }, SHARED)).error).toBeTruthy();
  age(4000); r2.objects.clear();
  expect((await readThroughCache(sourceOf(() => new Error("down"), r2).source, "list", { r: 1 }, SHARED)).error).toBeTruthy();
});

test("a failed read is never kept as the last good answer, and one too old is not used", async () => {
  const r2 = kept();
  const down = sourceOf(() => new Error("supabase-timeout"), r2);
  expect((await readThroughCache(down.source, "dir_search", { a: 2 }, LAST_GOOD)).error).toBeTruthy();
  await settle();
  expect(r2.objects.size).toBe(0);
  const good = sourceOf(() => "list", r2);
  await readThroughCache(good.source, "dir_search", { a: 2 }, LAST_GOOD); await settle();
  stored.clear();
  for (const k of r2.objects.keys()) r2.objects.set(k, { value: JSON.stringify({ at: Date.now() - 90_000_000, data: "ancient" }), at: 0 });
  expect(await readThroughCache(good.source, "dir_search", { a: 2 }, LAST_GOOD)).toMatchObject({ data: "list", cache: "MISS" });
  await settle();
  // Without `lastGoodSeconds` nothing is written outside the data center.
  const plain = kept();
  await readThroughCache(sourceOf(() => "x", plain).source, "dir_search", { a: 3 }, { freshSeconds: 60 }); await settle();
  expect(plain.objects.size).toBe(0);
});
