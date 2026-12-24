// The session door (src/lib/session): the real gateway, middleware and Supabase client, with an invented accounts server
// and keys made here. Contracts: a local "yes" only for a perfect token, any doubt asks the accounts server, a sensitive
// route always asks, one person never gets another's answer, and a network failure never closes a session.
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { build } from "esbuild";

// SESSION_ROOT points at another copy of the sources, to compare the number of calls (see docs/infra/salida-de-supabase.md).
const ROOT = resolve(process.env.SESSION_ROOT || new URL("../..", import.meta.url).pathname);
const NEW = existsSync(join(ROOT, "src/lib/session/gateway.ts"));
const URL_BASE = "https://proyecto.supabase.co", ISS = `${URL_BASE}/auth/v1`, SITE = "https://sitio.test";
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: URL_BASE, NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service" });

const file = (path) => [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`].find((p) => /\.tsx?$/.test(p) && existsSync(p));
const { outputFiles } = await build({
  stdin: { resolveDir: ROOT, loader: "ts", contents: `
    export { safeGetUser } from "@/lib/supabase/get-user";
    export * from "@/lib/auth/session-mfa";
    export { enforceApiMfa } from "@/lib/auth/api-mfa";
    export { createClient } from "@/lib/supabase/server";
    export { middleware } from "@/middleware";
    export { resetSupabaseBreaker } from "@/lib/supabase/bounded-fetch";
    ${NEW ? `export { readingPerson, liveSession } from "@/lib/session/gateway";
    export { resetSessionKeys, verifySessionLocally } from "@/lib/session/local-verify";
    export * from "@/lib/session/cookie";
    export { isReadingPath } from "@/lib/session/local-person";` : ""}` },
  bundle: true, write: false, format: "cjs", platform: "node", logLevel: "error", external: ["next/server"], nodePaths: [new URL("../../node_modules", import.meta.url).pathname],
  plugins: [{ name: "app", setup(b) {
    // React's cache with a render the test opens and closes; outside of one it does not keep anything, like a route.
    b.onResolve({ filter: /^react$/ }, () => ({ path: "react", namespace: "fake" }));
    b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: "headers", namespace: "fake" }));
    b.onResolve({ filter: /server-category-catalog$/ }, () => ({ path: "catalog", namespace: "fake" }));
    b.onResolve({ filter: /^next-intl\/middleware$/ }, () => ({ path: "intl", namespace: "fake" }));
    b.onResolve({ filter: /i18n\/routing$/ }, () => ({ path: "routing", namespace: "fake" }));
    b.onLoad({ filter: /.*/, namespace: "fake" }, ({ path }) => ({ resolveDir: ROOT, contents: {
      react: `export const cache = (fn) => (...a) => { const r = globalThis.render; if (!r) return fn(...a); if (!r.has(fn)) r.set(fn, fn(...a)); return r.get(fn); };`,
      headers: `export const cookies = async () => globalThis.jar; export const headers = async () => new Headers();`,
      catalog: `export const ensureServerCategoryCatalog = async () => {};`,
      intl: `import { NextResponse } from "next/server"; export default () => () => NextResponse.next();`,
      routing: `export const routing = {};`,
    }[path] }));
    b.onResolve({ filter: /^@\// }, ({ path }) => ({ path: file(join(ROOT, "src", path.slice(2))) }));
  } }],
});
const box = { exports: {} };
new Function("module", "exports", "require", outputFiles[0].text)(box, box.exports, createRequire(import.meta.url));
const app = box.exports;
const { NextRequest } = createRequire(import.meta.url)("next/server");

// ── Invented accounts server ────────────────────────────────────────────────
const pair = async () => crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const good = await pair(), other = await pair();
const jwk = async (keys, kid) => ({ ...(await crypto.subtle.exportKey("jwk", keys.publicKey)), kid, alg: "ES256", use: "sig" });
const ANA = "11111111-1111-4111-8111-111111111111", BETO = "22222222-2222-4222-8222-222222222222";
const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
let serial = 0;
async function token(claims = {}, { keys = good, header = {} } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "ES256", typ: "JWT", kid: "k1", ...header })}.${b64({ iss: ISS, aud: "authenticated", role: "authenticated", sub: ANA, aal: "aal1", iat: now, exp: now + 3600, session_id: `s${++serial}`, ...claims })}`;
  return `${body}.${Buffer.from(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.privateKey, new TextEncoder().encode(body))).toString("base64url")}`;
}
const claimsOf = (t) => JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString());
let net, calls;
function reset() {
  calls = [];
  net = { keys: null, keysDown: false, authDown: false, blocked: new Set(), factors: new Map(), roles: new Map(), closed: new Set(), refresh: null, delay: 0 };
  globalThis.render = null;
  delete process.env.SESSION_LOCAL_VERIFY;
  app.resetSessionKeys?.();
  app.resetSupabaseBreaker();
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input.url ?? input.href), headers = new Headers(init?.headers);
  const path = url.pathname.replace("/auth/v1/", "auth:").replace("/rest/v1/", "rest:");
  calls.push(path);
  if (net.delay) await new Promise((r) => setTimeout(r, net.delay));
  if (path === "auth:.well-known/jwks.json") return net.keysDown ? json({}, 500) : json({ keys: net.keys ?? [await jwk(good, "k1")] });
  if (path === "auth:user") {
    if (net.authDown) throw new TypeError("network");
    const bearer = headers.get("authorization").slice(7);
    let claims; try { claims = claimsOf(bearer); } catch { return json({ error_code: "bad_jwt", msg: "bad" }, 403); }
    const signed = bearer.split(".");
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, good.publicKey, Buffer.from(signed[2], "base64url"), new TextEncoder().encode(`${signed[0]}.${signed[1]}`));
    if ((!ok && !signed[2].startsWith("hs")) || claims.exp * 1000 < Date.now() || net.blocked.has(claims.sub)) return json({ error_code: "bad_jwt", msg: "rejected" }, 403);
    return json({ id: claims.sub, email: "x@example.test", user_metadata: {}, factors: net.factors.get(claims.sub) ?? [] });
  }
  if (path === "auth:token") return net.refresh ? json(net.refresh) : json({ error_code: "refresh_token_not_found", msg: "gone" }, 400);
  if (path === "rest:profiles") { const id = url.searchParams.get("id")?.slice(3); return json([{ role: net.roles.get(id) ?? "client", is_disabled: net.closed.has(id) }]); }
  if (path === "rest:rpc/session_mfa_satisfied") return json(!net.factors.size);
  return json([]);
};
const accountCalls = () => calls.filter((c) => c.startsWith("auth:") && !c.includes("jwks")).length;
const session = (access, exp = claimsOf(access).exp) => ({ access_token: access, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: "from-the-cookie" } });
function cookiesFor(access, exp, name = "sb-proyecto-auth-token") {
  const value = `base64-${b64(session(access, exp))}`, half = Math.ceil(value.length / 2);
  return [{ name: `${name}.0`, value: value.slice(0, half) }, { name: `${name}.1`, value: value.slice(half) }];
}
const signIn = (access, exp) => { const all = access ? cookiesFor(access, exp) : []; globalThis.jar = { getAll: () => all, set() {} }; return all; };
const request = (path, all) => new NextRequest(`${SITE}${path}`, { headers: { cookie: all.map((c) => `${c.name}=${c.value}`).join("; ") } });
const read = async () => app.readingPerson(await app.createClient());
const live = async () => app.safeGetUser(await app.createClient());
const cleared = (response) => (response.headers.get("set-cookie") ?? "").includes("sb-proyecto-auth-token");
beforeEach(reset);

/** What a page view asks: middleware, then the layout (person and second factor), then the page itself. */
async function pageView(path, person, { layout = true } = {}) {
  await app.middleware(request(path, globalThis.jar.getAll()));
  globalThis.render = new Map();
  if (layout && await app.safeGetUser(await app.createClient(), 3000)) await app.getSessionMfa();
  await person();
  globalThis.render = null;
}
test("Accounts calls per page view", async () => {
  const page = NEW ? read : live, rows = {};
  for (const on of NEW ? ["0", "1"] : ["0"]) {
    for (const [name, run] of Object.entries({
      "public page, opened": () => pageView("/promociones", page),
      "public page, from a link inside": () => pageView("/promociones", page, { layout: false }),
      "panel, opened": () => pageView("/dashboard/profesional", live),
      "reading API": async () => { await app.enforceApiMfa(request("/api/listas", globalThis.jar.getAll())); await page(); },
      "sensitive API": async () => { await app.enforceApiMfa(request("/api/account/delete", globalThis.jar.getAll())); await live(); },
    })) {
      reset(); process.env.SESSION_LOCAL_VERIFY = on; signIn(await token());
      await run(); rows[`${name} | ${on === "1" ? "on" : "off"}`] = accountCalls();
    }
  }
  if (process.env.SESSION_ROOT || process.env.SESSION_COUNT) console.log(rows);
  if (!NEW) return;
  assert.deepEqual(rows, {
    "public page, opened | off": 2, "public page, from a link inside | off": 2, "panel, opened | off": 2, "reading API | off": 1, "sensitive API | off": 1,
    "public page, opened | on": 1, "public page, from a link inside | on": 0, "panel, opened | on": 2, "reading API | on": 0, "sensitive API | on": 1,
  });
});

if (NEW) {
  test("switched off, everything asks the accounts server", async () => {
    signIn(await token());
    assert.deepEqual(await read(), { id: ANA });
    assert.deepEqual(calls, ["auth:user"]);
  });
  test("a valid token is read here, with the person of the token and not of the cookie", async () => {
    process.env.SESSION_LOCAL_VERIFY = "1"; signIn(await token());
    assert.deepEqual(await read(), { id: ANA });
    signIn(await token({ sub: BETO }));
    assert.deepEqual(await read(), { id: BETO });
    assert.deepEqual(calls, ["auth:.well-known/jwks.json"]);
  });
  test("whatever is not a perfect token is decided by the accounts server", async () => {
    process.env.SESSION_LOCAL_VERIFY = "1";
    const past = Math.floor(Date.now() / 1000) - 10, valid = await token();
    const [h, , s] = valid.split("."), altered = `${h}.${b64({ ...claimsOf(valid), sub: BETO })}.${s}`;
    const cases = {
      expired: [await token({ exp: past }), past + 3600, null], altered: [altered, undefined, null],
      "signed with another key": [await token({}, { keys: other }), undefined, null],
      "other issuer": [await token({ iss: "https://otro.supabase.co/auth/v1" }), undefined, ANA],
      "other audience": [await token({ aud: "anon" }), undefined, ANA], "service role": [await token({ role: "service_role" }), undefined, ANA],
      "unknown kid": [await token({}, { header: { kid: "k9" } }), undefined, ANA], "no kid": [await token({}, { header: { kid: undefined } }), undefined, ANA],
      "no level": [await token({ aal: undefined }), undefined, ANA], "not yet valid": [await token({ nbf: past + 600 }), undefined, ANA],
      "alg none": [`${b64({ alg: "none", kid: "k1" })}.${valid.split(".")[1]}.x`, undefined, null],
      symmetric: [`${b64({ alg: "HS256", kid: "k1" })}.${valid.split(".")[1]}.hs00`, undefined, ANA],
    };
    for (const [name, [access, exp, expected]] of Object.entries(cases)) {
      calls = []; signIn(access, exp);
      assert.equal((await read())?.id ?? null, expected, name);
      assert.equal(calls.filter((c) => c === "auth:user").length, 1, name);
      assert.equal(await app.verifySessionLocally(access, { supabaseUrl: URL_BASE, fetcher: fetch }), null, name);
    }
  });
  test("an unknown kid does not download the keys every time", async () => {
    process.env.SESSION_LOCAL_VERIFY = "1"; signIn(await token({}, { header: { kid: "k9" } }));
    for (let i = 0; i < 5; i++) await read();
    assert.equal(calls.filter((c) => c.includes("jwks")).length, 1);
  });
  test("a key is only used with its own algorithm, and a withdrawn key stops being accepted", async () => {
    const access = await token(), at = (now) => app.verifySessionLocally(access, { supabaseUrl: URL_BASE, fetcher: fetch, now });
    assert.equal((await at(Date.now())).sub, ANA);
    assert.equal(await app.verifySessionLocally(await token({}, { header: { alg: "RS256" } }), { supabaseUrl: URL_BASE, fetcher: fetch }), null);
    net.keys = [await jwk(other, "k2")];
    assert.equal(await at(Date.now() + 11 * 60_000), null);
  });
  test("with the keys down the session is confirmed as always", async () => {
    process.env.SESSION_LOCAL_VERIFY = "1"; net.keysDown = true; signIn(await token());
    for (let i = 0; i < 4; i++) assert.deepEqual(await read(), { id: ANA });
    assert.equal(calls.filter((c) => c.includes("jwks")).length, 1);
    assert.equal(calls.filter((c) => c === "auth:user").length, 4);
  });
  test("a blocked account stops at once on a sensitive route and in the panel, with the switch on", async () => {
    process.env.SESSION_LOCAL_VERIFY = "1"; const all = signIn(await token()); net.blocked.add(ANA);
    assert.equal(await live(), null);
    assert.equal(await app.liveSession(await app.createClient()), null);
    const response = await app.middleware(request("/dashboard/profesional", all));
    assert.match(response.headers.get("location"), /\/login\?redirect=/);
    assert.ok(cleared(response));
    // The accepted cost of a reading page: up to the token's own expiry.
    assert.deepEqual(await read(), { id: ANA });
  });
  test("second factor: only aal2 of an account that still has its factor, always live", async () => {
    process.env.SESSION_LOCAL_VERIFY = "1"; const totp = [{ factor_type: "totp", status: "verified" }];
    const mfa = async (aal) => { signIn(await token({ aal })); return app.getSessionMfa(); };
    assert.equal((await mfa("aal1")).required, false);
    net.factors.set(ANA, totp);
    assert.deepEqual(await mfa("aal1"), { userId: ANA, authenticated: true, isAdmin: false, enrolled: true, required: true });
    assert.equal((await mfa("aal2")).required, false);
    signIn(await token({ aal: "aal1" }));
    assert.equal((await app.enforceApiMfa(request("/api/listas", globalThis.jar.getAll()))).status, 403);
    net.factors.clear(); net.roles.set(ANA, "admin");
    assert.deepEqual(await mfa("aal2"), { userId: ANA, authenticated: true, isAdmin: true, enrolled: false, required: true });
  });
  test("a closed account with an open session is known without asking anything more in the same page", async () => {
    signIn(await token()); assert.equal(await app.sessionClosed(), false); net.closed.add(ANA);
    globalThis.render = new Map(); calls.length = 0; const answer = await app.getSessionMfa(), asked = [...calls]; assert.equal(await app.sessionClosed(), true); assert.deepEqual(calls, asked); assert.equal(asked.filter((c) => c === "rest:profiles").length, 1);
    assert.deepEqual(answer, { userId: ANA, authenticated: true, isAdmin: false, enrolled: false, required: false }, "what the browser receives does not change");
    globalThis.render = null; signIn(null); assert.equal(await app.sessionClosed(), false);
  });
  test("inside one page the answer is shared by the same token only, and never a failure", async () => {
    globalThis.render = new Map(); signIn(await token());
    const [a, b] = await Promise.all([live(), live()]);
    assert.equal(a.id, ANA); assert.equal(b.id, ANA); assert.equal(accountCalls(), 1);
    signIn(await token({ sub: BETO }));
    assert.equal((await live()).id, BETO);
    signIn(await token({ sub: ANA })); net.authDown = true;
    assert.equal(await live(), null);
    net.authDown = false;
    assert.equal((await live()).id, ANA);
  });
  test("outside a page nothing is kept: a session closed between two requests is seen", async () => {
    signIn(await token()); assert.equal((await live()).id, ANA);
    net.blocked.add(ANA); assert.equal(await live(), null);
  });
  test("a network failure never clears the session cookies; a rejection does", async () => {
    for (const on of ["0", "1"]) {
      reset(); process.env.SESSION_LOCAL_VERIFY = on; net.authDown = net.keysDown = true;
      const all = signIn(await token());
      for (const path of ["/promociones", "/dashboard/profesional"]) {
        const response = await app.middleware(request(path, all));
        assert.equal(cleared(response), false); assert.equal(response.headers.get("location"), null);
      }
      reset(); process.env.SESSION_LOCAL_VERIFY = on;
      const [h, p] = (await token()).split(".");
      assert.ok(cleared(await app.middleware(request("/promociones", signIn(`${h}.${p}.AAAA`)))));
    }
  });
  test("a token about to expire is renewed by the middleware as before", async () => {
    const soon = Math.floor(Date.now() / 1000) + 60;
    for (const on of ["0", "1"]) {
      reset(); process.env.SESSION_LOCAL_VERIFY = on;
      const fresh = await token(); net.refresh = session(fresh);
      const response = await app.middleware(request("/promociones", signIn(await token({ exp: soon }))));
      assert.deepEqual(calls, ["auth:token", "auth:user"]);
      const kept = response.cookies.getAll().filter((c) => c.value);
      assert.equal(app.accessTokenFromCookies(kept, app.sessionCookieName(URL_BASE)), fresh);
    }
  });
  test("only reading sections skip the check in the middleware", () => {
    for (const yes of ["/", "/promociones", "/promociones/pintura-1", "/negocios/pan-e-vino", "/empleos"]) assert.ok(app.isReadingPath(yes), yes);
    for (const no of ["/admin", "/dashboard/pro", "/login", "/registro/profesional", "/eliminar-cuenta", "/reset-password", "/pagar/x", "/promociones/publicar", "/empleos/x/postular", "/empleos/mis-empleos", "/negocios/x/reclamar", "/vehiculos/v/x/solicitar", "/verificacion-de-identidad", "/mensajes", "/yo", "/promocionesx"]) assert.ok(!app.isReadingPath(no), no);
  });
  test("the cookie name comes from one place", () => {
    assert.equal(app.sessionCookieName("http://127.0.0.1:54321"), "sb-127-auth-token");
    assert.ok(app.isSessionCookie("sb-x-auth-token.1")); assert.ok(!app.isSessionCookie("sb-x-auth-token-code-verifier"));
    assert.ok(app.isAuthCookie("sb-x-auth-token-code-verifier"));
    assert.ok(app.headerHasSessionCookie("a=1; sb-x-auth-token.0=2")); assert.ok(!app.headerHasSessionCookie("a=sb-x-auth-token"));
    assert.equal(app.accessTokenFromCookies([{ name: "sb-otro-auth-token", value: "{}" }], "sb-x-auth-token"), null);
  });
  test("sensitive routes never use the local reading", () => {
    const read = (path) => readFileSync(join(ROOT, "src", path), "utf8");
    for (const path of ["app/api/account/delete", "app/api/account/disable", "app/api/verification/documents", "app/api/verify-identity", "app/api/add-cedula", "app/api/direct-chat", "app/api/contact/reveal", "app/api/upload", "app/api/quotes", "app/api/projects"])
      assert.doesNotMatch(read(`${path}/route.ts`), /readingPerson/, path);
    for (const path of ["lib/auth/admin.ts", "lib/auth/session-mfa.ts", "lib/pro/workspace-user.ts", "lib/pro/server-access.ts", "app/[locale]/layout.tsx", "app/[locale]/profesionales/[slug]/page.tsx"]) assert.doesNotMatch(read(path), /readingPerson/, path);
    // In a route that also writes, only GET reads locally.
    for (const path of ["reviews", "jobs/posts", "listas", "reviews/votos", "review-reactions", "lugar/[slug]/resenas", "lugar/[slug]/checkin", "anuncios/[code]/guardar"])
      assert.doesNotMatch(read(`app/api/${path}/route.ts`).split("export async function ").slice(1).filter((part) => !part.startsWith("GET(")).join(""), /readingPerson\(/, path);
  });
}
