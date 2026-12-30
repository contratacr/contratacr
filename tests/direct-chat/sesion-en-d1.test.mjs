// Run: node --test tests/direct-chat/sesion-en-d1.test.mjs
// The session confirmed without the accounts server (docs/infra/sesion-en-d1.md): the real middleware, gateway and routes, the real SQL of 846 over
// an invented schema of accounts (PGlite), the real copy to the real tables of D1 (SQLite) and an accounts server and keys made here.
// Contracts: only a perfect token of a session that D1 knows open, of an active account that is not of the team and lacks no second factor, is
// answered here; anything else is what Supabase says, and a failure never signs anybody out nor lets anybody in.
import assert from "node:assert/strict";
import { enLaFuente, tablasDe } from "./_fuente.mjs";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";
import { d1 as sqlite, migration, part, read, uid } from "./_d1-primero.mjs";

// With a port, as a local project has: the copy is signed with the name alone.
const HOST = "proyecto.supabase.co", BASE = `https://${HOST}:8443`, ISS = `${BASE}/auth/v1`, SITE = "https://sitio.test", require = createRequire(import.meta.url);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: BASE, NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service", PRO_ENABLED: "true", PRO_ACCESS: "all" });
console.error = console.warn = () => {};
const file = (path) => [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`].find((p) => existsSync(p) && statSync(p).isFile());
const FAKE = {
  react: `export const cache = (fn) => (...a) => { const r = globalThis.render; if (!r) return fn(...a); if (!r.has(fn)) r.set(fn, fn(...a)); return r.get(fn); };`,
  "next/headers": `export const cookies = async () => globalThis.jar; export const headers = async () => new Headers(globalThis.address ? { "x-ccr-app-path": globalThis.address } : {});`,
  "next-intl/middleware": `import { NextResponse } from "next/server"; export default () => () => NextResponse.next();`,
  "server-only": "", "@/lib/realtime/emitir": "export const cerrarCanales = () => {}, avisar = cerrarCanales, avisarBandeja = avisar, avisarHilo = avisar, avisarMensaje = avisar;", "@/lib/cache/professional-revision": "export const invalidateProfessionalCache = async () => {}, professionalRevision = async () => 1;",
  "@/lib/rate-limit": "export const enforceRateLimit = async () => null, enforceRateLimitKey = enforceRateLimit;",
  // The search and the translation, without their catalogue: what matters here is whose the answer is.
  "@/lib/search/query-core": "const pro={id:'p1',profileId:'x'};export const RESULTS_PER_PAGE=20,cardData=(p)=>p,locationDecisions=()=>({shouldShowContactOnly:()=>false,shouldPreferVideoLocation:()=>false}),resolveSearchResults=async()=>({filters:{},ordered:[pro],workHours:{statusById:{}}});",
  "@/lib/queries/bloqueos": "export const perfilesBloqueadosPor=async(id)=>{globalThis.__seen.push(['blocked',id??null]);return new Set();};", "@/lib/queries/contactos-del-mes": "export const contactosDelMes=async()=>({});",
  "@/lib/direct-chat/availability": "export const FRESH_PUSH_DAYS=30;export const contactAvailability=async(id)=>{globalThis.__seen.push(['contact',id]);return {p1:true};};export const publicationAvailability=contactAvailability;",
  "@/lib/translation/service-labels": "export const normalizeServiceDisplayName=(n)=>n.trim(),suggestEnglishServiceLabel=async(n)=>n,suggestSpanishServiceLabel=suggestEnglishServiceLabel;",
};
const { outputFiles } = await build({
  stdin: { resolveDir: process.cwd(), loader: "ts", contents: `
    export { safeGetUser } from "@/lib/supabase/get-user"; export * from "@/lib/session/gateway"; export * from "@/lib/auth/session-mfa"; export { enforceApiMfa } from "@/lib/auth/api-mfa";
    export { createClient } from "@/lib/supabase/server"; export { middleware } from "@/middleware"; export { resetSupabaseBreaker } from "@/lib/supabase/bounded-fetch"; export { resetSessionKeys } from "@/lib/session/local-verify";
    export * from "@/lib/session/session-copy"; export { MOVED_PREFIXES, proName } from "@/lib/pro/moved"; export { isProOnlyPath, isProAdminGateExempt } from "@/lib/pro/enabled"; export { isDemoBlockedWrite } from "@/lib/pro/demo"; export { placeGate } from "@/lib/pro/core/place-gate"; export { syncArea } from "@/lib/data-d1/sync"; export { AREAS, AREA_NAMES, TABLES } from "@/lib/data-d1/tables"; export { ownReader } from "@/lib/session/own-rows"; export { cuentaCerrada } from "@/lib/direct-chat/cuenta-cerrada";
    export * as disable from "@/app/api/account/disable/route"; export * as recheck from "@/app/api/auth/session-recheck/route";
    export * as ficha from "@/app/api/me/professional/route"; export * as cuenta from "@/app/api/me/profile/route"; export * as canal from "@/app/api/tiempo-real/route";
    export * as buscar from "@/app/api/buscar/results/route"; export * as actividad from "@/app/api/dashboard/activity/route"; export * as sugerir from "@/app/api/categories/suggest/route"; export * as soporte from "@/app/api/contact/route";
    export * as privacidad from "@/app/api/privacy/choices/route"; export { servidorDeDocumentos } from "@/lib/asistente/flujos/documentos/servidor"; export { servidor } from "@/lib/asistente/tools/crear/_comun";` },
  bundle: true, write: false, format: "cjs", platform: "node", logLevel: "error", external: ["next/server"],
  plugins: [{ name: "app", setup(b) {
    b.onResolve({ filter: /.*/ }, ({ path }) => Object.hasOwn(FAKE, path) ? { path, namespace: "fake" } : /server-category-catalog$/.test(path) ? { path: "catalog", namespace: "fake" } : /i18n\/routing$/.test(path) ? { path: "routing", namespace: "fake" } : path.startsWith("@/") ? { path: join(process.cwd(), file(join("src", path.slice(2)))) } : undefined);
    b.onLoad({ filter: /.*/, namespace: "fake" }, ({ path }) => ({ resolveDir: process.cwd(), contents: FAKE[path] ?? { catalog: "export const ensureServerCategoryCatalog = async () => {};", routing: "export const routing = {};" }[path] }));
  } }],
});
const box = { exports: {} };
new Function("module", "exports", "require", outputFiles[0].text)(box, box.exports, require);
const app = box.exports, { NextRequest } = require("next/server");

// ── The database of the accounts ────────────────────────────────────────────
const ANA = uid(1), BETO = uid(2), TEAM = uid(3), CLOSED = uid(4), S = { ana: uid(101), ana2: uid(102), beto: uid(103), team: uid(104), closed: uid(105), timed: uid(106) };
const { before, base } = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb", date: "date" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;
   create table auth.users(id uuid primary key,email text,encrypted_password text,banned_until timestamptz,deleted_at timestamptz,updated_at timestamptz);
   create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade,not_after timestamptz,refreshed_at timestamp,ip inet,user_agent text);
   create table auth.mfa_factors(id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade,factor_type text,status text,secret text);
   create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,full_name text,phone text,role text not null default 'client',is_disabled boolean,onboarding_completed boolean);`);
  const areas = ["catalogo", "eventos", "correo", "auditoria", "resenas", "envios", "costos"];
  for (const a of areas) for (const t of tablasDe(app.AREAS, a)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}${t === "dir_places" && c === "id" ? " primary key" : ""}`)})`);
  await pg.exec("grant all on all tables in schema public to service_role"); for (const n of ["808", "809"]) await pg.exec(migration(n));
  await pg.exec(part(migration("814"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/));
  const before = await pg.dumpDataDir("none"); await pg.exec(migration("846"));
  await pg.exec(`insert into auth.users(id,email) select id::uuid,'persona@correo.test' from unnest('{${[ANA, BETO, TEAM, CLOSED]}}'::text[]) id;
   insert into profiles(id,full_name,phone,role,is_disabled) values('${ANA}','Ana Prueba','8888-0000','client',false),('${BETO}','Beto','8888-0001','professional',null),('${TEAM}','Equipo',null,'admin',false),('${CLOSED}','Cerrada',null,'client',true);
   insert into auth.sessions(id,user_id,not_after,ip,user_agent) values('${S.ana}','${ANA}',null,'127.0.0.1','x'),('${S.ana2}','${ANA}',null,'127.0.0.1','x'),('${S.beto}','${BETO}',null,null,null),('${S.team}','${TEAM}',null,null,null),('${S.closed}','${CLOSED}',null,null,null),('${S.timed}','${BETO}',now()+interval '1 day',null,null)`);
  const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, base: dir };
})();
let pg, net, calls, db;
const one = async (sql, args) => (await pg.query(sql, args)).rows[0], run = (sql, args) => pg.query(sql, args);
const rpc = async (name, a) => { const k = Object.keys(a); return (await one(`select public.${name}(${k.map((c, i) => `${c}=>$${i + 1}`)}) j`, k.map((c) => a[c]))).j; };

// ── The invented accounts server, over that database ────────────────────────
const pair = () => crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]), good = await pair(), other = await pair();
const jwk = async (keys, kid) => ({ ...(await crypto.subtle.exportKey("jwk", keys.publicKey)), kid, alg: "ES256", use: "sig" });
const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url"), claimsOf = (t) => JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString());
async function token(claims = {}, { keys = good, header = {} } = {}) {
  const now = Math.floor(Date.now() / 1000), body = `${b64({ alg: "ES256", typ: "JWT", kid: "k1", ...header })}.${b64({ iss: ISS, aud: "authenticated", role: "authenticated", sub: ANA, aal: "aal1", iat: now, exp: now + 3600, session_id: S.ana, user_metadata: { onboarding_completed: true }, ...claims })}`;
  return `${body}.${Buffer.from(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.privateKey, new TextEncoder().encode(body))).toString("base64url")}`;
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const factorsOf = async (id) => (await run("select factor_type,status from auth.mfa_factors where user_id=$1", [id])).rows;
/** Whom the accounts server accepts: signature, life, session still open, account not blocked. */
async function accepted(bearer) {
  try {
    const [h, p, s] = bearer.split("."), c = claimsOf(bearer);
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, good.publicKey, Buffer.from(s, "base64url"), new TextEncoder().encode(`${h}.${p}`));
    if (!ok || JSON.parse(Buffer.from(h, "base64url").toString()).alg !== "ES256" || c.iss !== ISS || c.exp * 1000 < Date.now()) return null;
    return await one("select u.id from auth.users u join auth.sessions s on s.user_id=u.id where u.id=$1 and s.id=$2 and (u.banned_until is null or u.banned_until<now()) and u.deleted_at is null", [c.sub, c.session_id]) ? c : null;
  } catch { return null; }
}
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input.url ?? input.href), path = url.pathname.replace("/auth/v1/", "auth:").replace("/rest/v1/", "rest:"), method = init?.method ?? "GET";
  calls.push(method === "PATCH" ? `patch:${path}` : path);
  const bearer = new Headers(init?.headers).get("authorization")?.slice(7) ?? "";
  if (path === "auth:.well-known/jwks.json") return net.keysDown ? json({}, 500) : json({ keys: net.keys ?? [await jwk(good, "k1")] });
  if (net.down) throw new TypeError("network");
  if (path === "auth:user") { const c = await accepted(bearer); return c ? json({ id: c.sub, email: "x@example.test", user_metadata: { full_name: "De Supabase" }, factors: await factorsOf(c.sub) }) : json({ error_code: "bad_jwt", msg: "rejected" }, 403); }
  if (path === "auth:token") { await new Promise((r) => setTimeout(r, 20)); return net.refresh ? json(net.refresh) : json({ error_code: "refresh_token_not_found", msg: "gone" }, 400); }
  if (path === "rest:profiles") {
    const id = url.searchParams.get("id").slice(3);
    if (method === "PATCH") { await run("update profiles set is_disabled=$2 where id=$1", [id, JSON.parse(init.body).is_disabled]); return json([]); }
    const row = await one("select role,is_disabled from profiles where id=$1", [id]); return json(row ? [row] : []);
  }
  if (path === "rest:rpc/session_mfa_satisfied") {
    const c = await accepted(bearer); if (!c) return json({ message: "JWT" }, 401);
    return json(c.aal === "aal2" || (!(await factorsOf(c.sub)).some((f) => f.status === "verified") && (await one("select role from profiles where id=$1", [c.sub]))?.role !== "admin"));
  }
  // The professional rows, without row security on purpose: only the filter of the route keeps one from another.
  if (path === "rest:professionals") return json(PROS.filter((p) => p.profile_id === url.searchParams.get("profile_id")?.slice(3)).map(({ id, business_name, verification_status }) => ({ id, business_name, verification_status })));
  if (path === "rest:rpc/get_my_profile" || path === "rest:rpc/get_my_professional") {
    const c = await accepted(bearer); if (!c) return json({ message: "JWT" }, 401);
    return json(path.endsWith("profile") ? await one("select id,full_name,phone,role from profiles where id=$1", [c.sub]) : PROS.filter((p) => p.profile_id === c.sub));
  }
  return json([]);
};
const PROS = [{ id: uid(80), profile_id: BETO, business_name: "Taller Beto", verification_status: "verified", whatsapp: "8888-0001" }];
const asked = () => calls.filter((c) => !c.includes("jwks"));
const session = (access, exp = claimsOf(access).exp) => ({ access_token: access, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: claimsOf(access).sub, email: "suyo@example.test", user_metadata: { full_name: "De Su Navegador" } } });
const cookiesFor = (access, exp) => { const value = `base64-${b64(session(access, exp))}`, half = Math.ceil(value.length / 2); return [{ name: "sb-proyecto-auth-token.0", value: value.slice(0, half) }, { name: "sb-proyecto-auth-token.1", value: value.slice(half) }]; };
const signIn = (access, exp) => { const all = access ? cookiesFor(access, exp) : []; globalThis.jar = { getAll: () => all, get: (n) => all.find((c) => c.name === n), set() {} }; return all; };
const request = (path, all = globalThis.jar.getAll(), init = {}) => new NextRequest(`${SITE}${path}`, { ...init, headers: { cookie: all.map((c) => `${c.name}=${c.value}`).join("; "), ...init.headers } });
const cleared = (r) => (r.headers.get("set-cookie") ?? "").includes("sb-proyecto-auth-token"), toLogin = (r) => /\/login/.test(r.headers.get("location") ?? "");
const known = async () => app.knownPerson(await app.createClient()), live = async () => app.safeGetUser(await app.createClient());

const state = (k, v) => db.sql.prepare("update copy_state set v=? where area='sesiones' and k=?").run(String(v), k), scope = (v) => state("scope", v);
const minute = async () => { const r = await app.syncArea(db, rpc, "sesiones", HOST); assert.equal(r.reason, undefined); return r; };
const envs = (sync, reads) => { process.env.SESSIONS_D1_SYNC = sync; process.env.SESSIONS_D1_READ = reads; };
/** 846 and 0031 applied, the first copy done and both switches on. */
async function on() { envs("1", "1"); for (let i = 0; i < 4; i++) { const t = Date.now() + i * 60_000; await app.syncArea(db, rpc, "sesiones", HOST, () => t); } state("fresh_at", Date.now()); scope("all"); calls.length = 0; }
beforeEach(async () => {
  await pg?.close(); pg = new PGlite({ loadDataDir: base }); await pg.exec("set timezone='UTC';set role service_role"); await pg.exec("reset role");
  db = sqlite(["0001_areas", "0031_sessions"]);
  const prepare = db.prepare; db.prepare = (sql) => { const wrap = (s) => ({ ...s, bind: (...v) => wrap(s.bind(...v)), first: async () => (await s.all()).results[0] ?? null }); return wrap(prepare(sql)); };
  globalThis[Symbol.for("__cloudflare-context__")] = { env: { DATOS_D1: db } };
  calls = []; net = { keys: null, keysDown: false, down: false, refresh: null }; globalThis.render = null; envs("0", "0"); delete process.env.SESSION_LOCAL_VERIFY;
  app.resetSessionKeys(); app.resetSupabaseBreaker(); app.resetSessionCopy(); signIn(await token());
});
after(() => pg?.close());

/** Whether D1 alone answered for this session: nothing was asked and the person is that one. */
async function alone(name, id = ANA) { calls.length = 0; const p = await known(); assert.deepEqual(p, { id, open: true }, name); assert.deepEqual(asked(), [], name); }
/** Supabase was asked, and its answer is the one that counts. */
async function askedFor(name, id) { calls.length = 0; const p = await known(); assert.equal(p?.id ?? null, id, name); assert.equal(p?.open, undefined, name); assert.ok(asked().includes("auth:user"), name); }

test("the calls of each page and route, off and on", async () => {
  const view = async (path, person) => { await app.middleware(request(path)); globalThis.address = path; globalThis.render = new Map(); if (await app.pageUser(await app.createClient(), globalThis.jar.getAll())) { await app.getSessionMfa(); } await person(); globalThis.render = globalThis.address = null; };
  const api = async (path, person, closed) => { assert.equal(await app.enforceApiMfa(request(path)), null); const p = await person(); if (closed) await app.cuentaCerrada(p); }, count = {};
  for (const mode of ["off", "on"]) {
    if (mode === "on") await on();
    for (const [name, work] of Object.entries({ "a public page": () => view("/promociones", known), "a panel page": () => view("/dashboard/cliente", known), "Pro": () => view("/dashboard/pro/agenda", live), "an ordinary route": () => api("/api/listas", known), "a chat route": () => api("/api/direct-chat/conversations", known, true), "a route of the account": () => api("/api/account/disable", live) })) {
      calls.length = 0; await work(); (count[name] ??= []).push(asked().length);
    }
  }
  if (process.env.SESSION_COUNT) console.log(count);
  assert.deepEqual(count, { "a public page": [3, 0], "a panel page": [3, 0], Pro: [3, count.Pro[1]], "an ordinary route": [2, 0], "a chat route": [3, 0], "a route of the account": [2, 2] });
  assert.ok(count.Pro[1] >= 2, "Pro always asks");
});
test("off, or with only one of the two switches, D1 is not even read", async () => {
  await on(); for (const [a, b] of [["0", "0"], ["1", "0"], ["0", "1"], ["1", ""]]) { envs(a, b); db.queries = 0; await askedFor(`${a}${b}`, ANA); assert.equal(db.queries, 0); }
});
test("on and off with sessions open: nobody signs in again, and going back needs only one value in D1", async () => {
  const all = globalThis.jar.getAll(); await askedFor("off", ANA); assert.equal(db.sql.prepare("select v from copy_state where area='sesiones' and k='scope'").get().v, "off", "0031 leaves it off"); await on(); await alone("on");
  scope("off"); await askedFor("scope off", ANA); const page = await app.middleware(request("/dashboard/cliente", all)); assert.ok(!cleared(page) && !toLogin(page));
  scope("all"); await alone("on again"); envs("0", "0"); await askedFor("off again", ANA);
});
test("a token that is not perfect is never answered here", async () => {
  await on(); const valid = await token(), [h, p, s] = valid.split("."), past = Math.floor(Date.now() / 1000) - 10;
  const cases = {
    invented: ["a.b.c", past + 3600], altered: [`${h}.${b64({ ...claimsOf(valid), sub: BETO, session_id: S.beto })}.${s}`], "signed with another key": [await token({}, { keys: other })], "of another project": [await token({ iss: "https://otro.supabase.co/auth/v1" })],
    "alg none": [`${b64({ alg: "none", kid: "k1" })}.${p}.`], "alg none, signed": [`${b64({ alg: "none", kid: "k1" })}.${p}.${s}`], "alg HS256": [`${b64({ alg: "HS256", kid: "k1" })}.${p}.${s}`], "alg RS256": [await token({}, { header: { alg: "RS256" } })], expired: [await token({ exp: past }), past + 3600],
  };
  for (const [name, [access, exp]] of Object.entries(cases)) {
    globalThis.jar = name === "invented" ? (() => { const v = `base64-${b64({ ...session(valid), access_token: access })}`; return { getAll: () => [{ name: "sb-proyecto-auth-token", value: v }], set() {} }; })() : (signIn(access, exp), globalThis.jar);
    await askedFor(name, null);
  }
  for (const [name, claims] of Object.entries({ "another audience": { aud: "anon" }, "service role": { role: "service_role" }, "without session": { session_id: undefined }, "not yet valid": { nbf: past + 600 } })) { signIn(await token(claims)); calls.length = 0; assert.equal((await known())?.open, undefined, name); assert.ok(asked().includes("auth:user"), name); }
});
test("the keys: a new one is taken, a withdrawn one stops, and with them down Supabase answers", async () => {
  await on(); net.keysDown = true; await askedFor("keys down", ANA); net.keysDown = false; app.resetSessionKeys(); await alone("keys back");
  const now = Date.now; try { Date.now = () => now() + 11 * 60_000; state("fresh_at", Date.now()); net.keys = [await jwk(other, "k2")]; await askedFor("withdrawn", ANA); } finally { Date.now = now; }
});
test("a session closed anywhere is seen with the next minute of the copy; the other devices go on", async () => {
  await on(); await alone("open"); await run("delete from auth.sessions where id=$1", [S.ana]); await minute(); await askedFor("closed", null);
  signIn(await token({ session_id: S.ana2 })); await alone("another device");
  await run("delete from auth.sessions where user_id=$1", [ANA]); await minute(); await askedFor("everywhere", null);
  signIn(await token({ session_id: uid(999) })); await askedFor("one that never existed", null);
});
test("a session with a fixed end always asks", async () => { await on(); signIn(await token({ sub: BETO, session_id: S.timed })); await askedFor("timed", BETO); await run("update auth.sessions set not_after=now() where id=$1", [S.beto]); await minute(); signIn(await token({ sub: BETO, session_id: S.beto })); await askedFor("now with an end", BETO); });
test("another account cannot: the session, the account and the token must be of the same person", async () => {
  await on(); signIn(await token({ sub: BETO, session_id: S.ana })); await askedFor("the session of another", null);
  signIn(await token({ sub: BETO, session_id: S.beto })); await alone("their own", BETO); signIn(await token()); await alone("each one is who they are", ANA);
  const p = await (async () => { globalThis.render = new Map(); const a = await known(); signIn(await token({ sub: BETO, session_id: S.beto })); const b = await known(); globalThis.render = null; return [a.id, b.id]; })(); assert.deepEqual(p, [ANA, BETO]);
});
test("a closed or blocked account: by the site at once, by any other way with the next minute", async () => {
  await on(); signIn(await token({ sub: CLOSED, session_id: S.closed })); await askedFor("already closed", CLOSED); assert.equal((await app.knownSession(await app.createClient())).disabled, true);
  assert.equal(await app.cuentaCerrada(await known()), true, "whoever writes sees it closed");
  signIn(await token()); assert.equal(await app.cuentaCerrada(await known()), false);
  const r = await app.disable.POST(request("/api/account/disable", undefined, { method: "POST", body: JSON.stringify({ action: "disable", reason: "x" }) })); assert.equal(r.status, 200, await r.clone().text());
  await askedFor("closed by the site, before the copy", ANA); assert.equal(await app.cuentaCerrada(await known()), true); signIn(await token({ session_id: S.ana2 })); await askedFor("and on the other device", ANA);
  await minute(); db.sql.exec("delete from session_stops"); await askedFor("and by the copy", ANA);
  signIn(await token({ sub: BETO, session_id: S.beto })); await alone("another person goes on", BETO);
  await run("update auth.users set banned_until=now()+interval '10 years' where id=$1", [BETO]); await minute(); await askedFor("blocked", null);
  await run("update auth.users set banned_until=null,deleted_at=now() where id=$1", [BETO]); await minute(); await askedFor("deleted", null);
});
test("an account that is deleted leaves the copy whole", async () => {
  await on(); await app.askSupabaseAbout(ANA); await run("delete from auth.users where id=$1", [ANA]); await minute();
  for (const [t, c] of [["session_accounts", "id"], ["session_rows", "user_id"], ["session_stops", "user_id"]]) assert.equal(db.sql.prepare(`select count(*) n from ${t} where ${c}=?`).get(ANA).n, 0, t);
  await askedFor("deleted", null);
});
test("the mark comes before the change, and without it nothing is closed", async () => {
  await on(); const post = () => app.disable.POST(request("/api/account/disable", undefined, { method: "POST", body: JSON.stringify({ action: "disable", reason: "x" }) }));
  const batch = db.batch; db.batch = async (l) => { calls.push("mark"); return batch.call(db, l); };
  db.down = true; calls.length = 0; assert.equal((await post()).status, 503); assert.ok(!calls.includes("patch:rest:profiles")); assert.equal((await one("select is_disabled from profiles where id=$1", [ANA])).is_disabled, false);
  db.down = false; calls.length = 0; assert.equal((await post()).status, 200); assert.ok(calls.indexOf("mark") >= 0 && calls.indexOf("mark") < calls.indexOf("patch:rest:profiles"));
  const erase = read("src/app/api/account/delete/route.ts"); assert.ok(erase.indexOf("await askSupabaseAbout(") > 0 && erase.indexOf("await askSupabaseAbout(") < erase.indexOf('"request_my_account_deletion"'));
  assert.equal(db.sql.prepare("select user_id from session_stops").all().length, 1);
});
test("the mark lasts longer than the copy can be old, and then ends", async () => {
  assert.ok(app.STOP_MS >= 2 * app.MAX_AGE_MS); await on(); assert.equal(await app.askSupabaseAbout(ANA), true); await askedFor("marked", ANA);
  const now = Date.now; try { Date.now = () => now() + app.STOP_MS + 1000; state("fresh_at", Date.now()); app.resetSessionKeys(); await alone("ended"); } finally { Date.now = now; }
});
test("before signing out or changing the password: only about oneself, and only from the site", async () => {
  await on(); const post = (headers) => app.recheck.POST(request("/api/auth/session-recheck", undefined, { method: "POST", headers })), marks = () => db.sql.prepare("select user_id from session_stops").all().map((r) => r.user_id);
  assert.equal((await post({ origin: "https://otro.test", "sec-fetch-site": "cross-site" })).status, 403); assert.deepEqual(marks(), []);
  assert.equal((await post({ origin: SITE })).status, 200); assert.deepEqual(marks(), [ANA]); await askedFor("marked", ANA); signIn(await token({ sub: BETO, session_id: S.beto })); await alone("nobody else", BETO);
  signIn(null); assert.equal((await post({ origin: SITE })).status, 401); assert.deepEqual(marks(), [ANA]);
  for (const [f, change] of [["src/lib/auth/sign-out.ts", "auth.signOut("], ["src/components/account/account-security.tsx", "updateUser({ password"], ["src/app/[locale]/reset-password/page.tsx", "auth.updateUser({"], ["src/components/account/two-factor-security.tsx", "mfa.unenroll("], ["src/components/admin/admin-mfa.tsx", "challengeAndVerify("], ["src/components/admin/admin-login.tsx", "auth.signOut("], ["src/lib/auth/native-social-login.ts", "auth.signOut("]]) {
    const text = read(f), at = text.indexOf("recheckMySessions()"); assert.ok(at > 0 && at < text.lastIndexOf(change), f);
  }
  const back = read("src/app/auth/callback/route.ts"); assert.match(back, /await askSupabaseAbout\(u\.id\);[^\n]*\n\s*await supabase\.auth\.signOut\(\)/);
  // A recovery link opens its session after the page was painted without anybody: the page must say it all the same.
  assert.match(read("src/app/[locale]/layout.tsx"), /\{sessionCopyOn\(\) && <meta name="ccr-sesion-d1"/);
});
test("the team is always asked about, so whoever stops being of it stops at once", async () => {
  await on(); signIn(await token({ sub: TEAM, session_id: S.team, aal: "aal2" })); await askedFor("the team", TEAM); assert.equal((await app.getSessionMfa()).isAdmin, true);
  await run("update profiles set role='client' where id=$1", [TEAM]); assert.equal((await app.getSessionMfa()).isAdmin, false, "the same second, before the copy");
  signIn(await token({ sub: BETO, session_id: S.beto })); await run("update profiles set role='admin' where id=$1", [BETO]); assert.notEqual((await app.knownSession(await app.createClient())).role, "admin"); await minute(); assert.equal((await app.knownSession(await app.createClient())).role, "admin");
});
test("a second factor that is missing asks Supabase, which demands it", async () => {
  await on(); assert.equal((await app.getSessionMfa()).required, false); await run("insert into auth.mfa_factors values($1,$2,'totp','unverified','x')", [uid(500), ANA]); await minute(); await alone("not verified yet");
  await run("update auth.mfa_factors set status='verified' where id=$1", [uid(500)]); await minute(); await askedFor("pending", ANA);
  assert.equal((await app.getSessionMfa()).required, true); assert.equal((await app.enforceApiMfa(request("/api/listas"))).status, 403);
  signIn(await token({ aal: "aal2" })); await alone("passed"); assert.deepEqual(await app.getSessionMfa(), { userId: ANA, authenticated: true, isAdmin: false, enrolled: true, required: false }); assert.equal(await app.enforceApiMfa(request("/api/listas")), null); assert.deepEqual(asked(), []);
  await run("delete from auth.mfa_factors where id=$1", [uid(500)]); await minute(); signIn(await token()); await alone("removed");
});
test("with the renewal of the cookie due, what counts is the session that comes out of it", async () => {
  await on(); await run("insert into auth.mfa_factors values($1,$2,'totp','verified','x')", [uid(500), BETO]); await minute();
  const past = Math.floor(Date.now() / 1000) - 10; net.refresh = session(await token({ sub: BETO, session_id: S.beto }));
  for (const [name, all] of Object.entries({ due: cookiesFor(await token(), past), "almost due": cookiesFor(await token(), Math.floor(Date.now() / 1000) + 95) })) {
    globalThis.jar = { getAll: () => all, get: (n) => all.find((c) => c.name === n), set() {} }; calls.length = 0;
    const answer = await app.enforceApiMfa(request("/api/listas", all)); assert.ok(asked().length > 0, name); if (name === "due") assert.equal(answer?.status, 403);
    calls.length = 0; await app.middleware(request("/promociones", all)); assert.ok(asked().length > 0, `${name}, a page`);
  }
});
test("the second factor of a sensitive page is asked live, whatever the copy says", async () => {
  await on(); await run("insert into auth.mfa_factors values($1,$2,'totp','verified','x')", [uid(500), ANA]);
  try {
    for (const path of ["/dashboard/pro/agenda?x=1", "/en/dashboard/pro", "/pagar/x"]) { globalThis.address = path; assert.equal((await app.getSessionMfa()).required, true, path); }
    globalThis.address = "/promociones"; assert.equal((await app.getSessionMfa()).required, false, "the copy, until its next minute");
  } finally { globalThis.address = null; }
});
test("a copy that is old, incomplete, of another database or on hold is not believed", async () => {
  await on(); for (const [k, bad, fine] of [["fresh_at", Date.now() - app.MAX_AGE_MS - 1000, null], ["complete", 0, 1], ["source", "otra.supabase.co", HOST], ["hold", Date.now(), 0], ["schema", 2, 1], ["scope", "off", "all"]]) {
    state(k, bad); await askedFor(k, ANA); state(k, fine ?? Date.now()); await alone(k);
  }
});
test("D1 down, slow or absent: Supabase answers, nobody waits again and nobody is signed out", async () => {
  await on(); db.down = true; await askedFor("down", ANA); db.queries = 0; await askedFor("resting", ANA); assert.equal(db.queries, 0);
  for (const path of ["/promociones", "/dashboard/cliente"]) { const r = await app.middleware(request(path)); assert.ok(!cleared(r) && !toLogin(r), path); } assert.equal(await app.enforceApiMfa(request("/api/listas")), null);
  db.down = false; app.resetSessionCopy(); await alone("back"); const prepare = db.prepare; db.prepare = (sql) => { const s = { bind: () => s, first: () => new Promise(() => {}) }; return s; }; const from = Date.now(); await askedFor("slow", ANA); assert.ok(Date.now() - from < 2_000); db.prepare = prepare;
  app.resetSessionCopy(); delete globalThis[Symbol.for("__cloudflare-context__")]; await askedFor("without a Worker", ANA); assert.equal(await app.askSupabaseAbout(ANA), true);
});
test("D1 and Supabase down: nobody gets in and nobody is signed out", async () => {
  await on(); db.down = net.down = true; assert.equal(await known(), null); assert.equal((await app.enforceApiMfa(request("/api/listas"))).status, 503); const r = await app.middleware(request("/dashboard/cliente")); assert.ok(!cleared(r));
});
test("Supabase down and the copy up to date: the ordinary pages go on, the account does not", async () => { await on(); net.down = true; await alone("goes on"); assert.equal(await live(), null); });
test("two tabs renew the token at once and both stay in", async () => {
  await on(); const soon = Math.floor(Date.now() / 1000) + 60, old = await token({ exp: soon }), fresh = await token({ iat: soon }); net.refresh = session(fresh);
  const all = signIn(old), [a, b] = await Promise.all(["/promociones", "/dashboard/cliente"].map((p) => app.middleware(request(p, all))));
  for (const r of [a, b]) { assert.ok(!toLogin(r)); assert.ok(cleared(r) && r.cookies.getAll().some((c) => c.value), "the new token is written"); }
  signIn(old); assert.equal((await known()).id, ANA); signIn(fresh); await alone("the new token");
});
test("a page of the panel needs the registration finished in both places", async () => {
  await on(); const go = async (claims, path = "/dashboard/cliente") => { signIn(await token(claims)); calls.length = 0; await app.middleware(request(path)); return asked().length; };
  assert.equal(await go({}), 0); assert.ok(await go({ user_metadata: {} }) > 0); await run("update profiles set onboarding_completed=false where id=$1", [ANA]); await minute(); assert.ok(await go({}) > 0); assert.equal(await go({}, "/promociones"), 0);
});
test("what the page paints is of the same person, and the e-mail never decides", async () => {
  await on(); const paint = async () => app.pageUser(await app.createClient(), globalThis.jar.getAll()); assert.equal((await paint()).user_metadata.full_name, "De Su Navegador"); assert.deepEqual(asked(), []);
  const all = [{ name: "sb-proyecto-auth-token", value: `base64-${b64({ ...session(await token()), user: { id: BETO, email: "otra@example.test" } })}` }]; globalThis.jar = { getAll: () => all, set() {} }; assert.equal((await paint()).user_metadata.full_name, "De Supabase");
  assert.deepEqual(Object.keys(await known()).sort(), ["id", "open"]);
});
test("the sensitive paths always ask, with everything on", async () => {
  await on();
  for (const path of ["/api/admin/x", "/api/pro/x", "/api/account/delete", "/api/auth/session-recheck", "/api/verify-identity", "/api/quotes", "/api/projects/proposals", "/api/lugar/soda/reclamo", "/admin", "/admin/usuarios", "/dashboard/pro/agenda", "/eliminar-cuenta", "/reset-password", "/pagar/x", "/login", "/registro/profesional"]) assert.ok(app.isAlwaysLivePath(path), path);
  for (const path of ["/", "/promociones", "/dashboard/cliente", "/api/listas", "/api/direct-chat/conversations", "/administracion", "/api/profesionales"]) assert.ok(!app.isAlwaysLivePath(path), path);
  // One that was moved out of /api/pro, as the one it was: each gate that looks at the address, for all of them. Who gets in, by the whole middleware: pro-permiso-en-el-middleware.test.mjs.
  const gates = { live: app.isAlwaysLivePath, only: app.isProOnlyPath, exempt: app.isProAdminGateExempt, demo: (p) => ["GET", "POST"].map((m) => app.isDemoBlockedWrite(m, p)), place: async (p) => (await app.placeGate(request(p), null))?.status ?? null };
  assert.ok(app.MOVED_PREFIXES.length > 0); for (const now of app.MOVED_PREFIXES) for (const path of [now, `${now}/`]) { const was = app.proName(path); assert.notEqual(was, path); for (const [gate, look] of Object.entries(gates)) assert.deepEqual(await look(path), await look(was), `${gate} ${path}`); assert.ok(app.isAlwaysLivePath(path)); }
  calls.length = 0; assert.equal(await app.enforceApiMfa(request("/api/account/delete")), null); assert.deepEqual(asked(), ["rest:rpc/session_mfa_satisfied"]);
  calls.length = 0; await app.middleware(request("/dashboard/pro/agenda")); assert.ok(asked().includes("auth:user"));
  calls.length = 0; assert.equal((await app.ownReader({ sensitive: true })).userId, ANA); assert.deepEqual(asked(), ["auth:user"]);
  calls.length = 0; await app.liveSessionMfa(); assert.ok(asked().includes("auth:user"));
  // And their code never uses the fast door.
  const files = (dir) => existsSync(dir) ? readdirSync(dir, { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => join(dir, f)) : [];
  const own = ["admin", "pro", "account", "auth", "register", "internal", "webhooks", "integrations", "quotes", "privacy", "add-cedula", "cedula", "cedula-available", "verify-identity", "verification", "reclamos", "appeals", "negocio/crear", "projects/proposals", "lugar/[slug]/reclamo"].flatMap((d) => files(`src/app/api/${d}`));
  assert.ok(own.length > 40);
  for (const f of [...own, ...["admin", "dashboard/pro", "eliminar-cuenta", "pagar"].flatMap((d) => files(`src/app/[locale]/${d}`)), "src/lib/auth/admin.ts", "src/lib/moderation/admin.ts", "src/lib/pro/workspace-user.ts", "src/lib/pro/server-access.ts"]) assert.doesNotMatch(readFileSync(f, "utf8"), /\b(?:knownPerson|knownSession|readingPerson|pageUser|personAtDoor)\b/, f);
});
test("the copy has only what it needs: the same columns in the three places, private, and nothing personal", async () => {
  for (const t of app.AREAS.sesiones.tables) {
    const mine = Object.keys(app.TABLES[t]).sort(), pgCols = (await run("select column_name c from information_schema.columns where table_schema='public' and table_name=$1", [t])).rows.map((r) => r.c).sort();
    assert.deepEqual(pgCols, mine, t); assert.deepEqual(db.sql.prepare(`select name from pragma_table_info('${t}') where name not in('_k','_h','_at','_seen')`).all().map((r) => r.name).sort(), mine, t);
    for (const role of ["anon", "authenticated"]) assert.equal((await one("select has_table_privilege($1,$2,'select') y", [role, `public.${t}`])).y, false);
  }
  await on(); const kept = JSON.stringify([...db.sql.prepare("select * from session_accounts").all(), ...db.sql.prepare("select * from session_rows").all()]); assert.doesNotMatch(kept, /correo|Ana|8888|127\.0/); assert.equal(app.AREA_NAMES[0], "sesiones");
});
test("a renewal of the token or a new name writes nothing; a new session is known in a minute", async () => {
  await on(); const notes = async () => Number((await one("select count(*) n from area_sync_log where area='sesiones'")).n), was = await notes();
  await run("update auth.sessions set refreshed_at=now()"); await run("update profiles set full_name='Otra'"); await run("update auth.users set encrypted_password='x',updated_at=now()"); assert.equal(await notes(), was);
  signIn(await token({ session_id: uid(700) })); await run("insert into auth.sessions(id,user_id) values($1,$2)", [uid(700), ANA]); await askedFor("just signed in", ANA); await minute(); await alone("a minute later");
});
test("a note that fails never stops who signs in or registers, and never hides what closes", async () => {
  await on(); await pg.exec("alter table area_sync_log add constraint broken check(area<>'sesiones') not valid"); const NEW = uid(9);
  await run("insert into auth.users(id) values($1)", [NEW]); await run("insert into profiles(id) values($1)", [NEW]); await run("insert into auth.sessions(id,user_id) values($1,$2)", [uid(900), NEW]);
  await minute(); signIn(await token({ sub: NEW, session_id: uid(900) })); await askedFor("not copied: asked about", NEW);
  for (const sql of [`delete from auth.sessions where id='${S.ana}'`, `update auth.users set banned_until=now() where id='${ANA}'`, `update profiles set is_disabled=true where id='${ANA}'`]) await assert.rejects(run(sql), /broken/, sql);
});
test("846 and its undo wait for nobody: the tables of the accounts are only taken inside the attempt that lets go of them", () => {
  for (const [f, what] of [["supabase/migrations/846_sessions_in_d1.sql", /create trigger/g], ["docs/infra/rollback/846_sessions_in_d1.sql", /drop (?:trigger|function)/g]]) {
    const sql = read(f), from = sql.indexOf("set_config('lock_timeout','300ms',true)"), to = sql.indexOf("exception when lock_not_available"), at = [...sql.matchAll(what)].map((m) => m.index);
    assert.ok(from > 0 && at.length && at.every((i) => i > from && i < to), f);
  }
});
test("846 goes back whole, twice, and does not go in without the right to watch", async () => {
  const undo = read("docs/infra/rollback/846_sessions_in_d1.sql"), left = async (p) => (await p.query("select (select count(*) from pg_trigger where tgname like 'area_sync_session_%')::int t,(select count(*) from pg_class where relname in('session_accounts','session_rows'))::int v,(select count(*) from area_sync_tables where area='sesiones')::int a")).rows[0];
  assert.deepEqual(await left(pg), { t: 10, v: 2, a: 2 }); for (let i = 0; i < 2; i++) { await pg.exec(undo); assert.deepEqual(await left(pg), { t: 0, v: 0, a: 0 }); } await pg.exec(migration("846")); assert.equal((await left(pg)).t, 10);
  const p = new PGlite({ loadDataDir: before }); await p.exec("create role dueno;grant all on schema public to dueno;grant all on all tables in schema public to dueno;grant usage on schema auth to dueno;grant select on all tables in schema auth to dueno;set role dueno"); await assert.rejects(p.exec(migration("846")), /nothing was changed/); await p.exec("rollback;reset role"); assert.deepEqual(await left(p), { t: 0, v: 0, a: 0 }); await p.close();
});
test("the database of the Worker is found where the adapter leaves it", () => {
  const adapter = read("node_modules/@opennextjs/cloudflare/dist/api/cloudflare-context.js"); assert.match(adapter, /Symbol\.for\("__cloudflare-context__"\)/); assert.match(read("src/lib/session/session-copy.ts"), /Symbol\.for\("__cloudflare-context__"\)/);
});

// ── What the bar, the channel and the panel ask on every load with a session ──
/** One call of the browser to a route, as it happens: the second factor of the middleware and then the route. */
async function api(path, handler) {
  calls.length = 0; const gate = await app.enforceApiMfa(request(path)); if (gate) return { status: gate.status, n: asked().length };
  const r = await handler(new Request(`${SITE}${path}`, { headers: { origin: SITE, "sec-fetch-site": "same-origin" } })); return { status: r.status, body: await r.json(), n: asked().length };
}
const BAR = "/api/me/professional?campos=barra", bar = () => api(BAR, app.ficha.GET), both = () => api("/api/me/professional?campos=cuenta", app.ficha.GET);
const channel = async () => { process.env.TIEMPO_REAL_CHAT = "1"; globalThis[Symbol.for("__cloudflare-context__")].env.TIEMPO_REAL = {}; try { return await api("/api/tiempo-real", app.canal.GET); } finally { delete process.env.TIEMPO_REAL_CHAT; } };
/** The copy of the bar (0033), complete and with Beto in it. */
function barCopy() {
  db.sql.exec(read("cloudflare/d1/datos/migrations/0033_bar.sql"));
  const put = db.sql.prepare("insert into copy_state(area,k,v) values('barra',?,?) on conflict(area,k) do update set v=excluded.v"); for (const [k, v] of Object.entries({ source: HOST, complete: "1", hold: "0", fresh_at: String(Date.now()), scope: "all" })) put.run(k, v);
  db.sql.prepare("insert into bar_accounts(_k,_h,_at,_seen,id,avatar_url,professional_id,business_name,verification_status,whole) values(?1,'',1,1,?1,null,?2,'Taller Beto','verified',1)").run(BETO, uid(80)); process.env.BAR_D1_SYNC = process.env.BAR_D1_READ = "1";
}
test("the bar, the channel and the panel: what each asks, off and on", async () => {
  signIn(await token({ sub: BETO, session_id: S.beto })); const count = {}, old = async () => (await api("/api/me/profile", app.cuenta.GET)).n + (await api("/api/me/professional?campos=resumen", app.ficha.GET)).n, singles = async () => (await api("/api/me/profile", app.cuenta.GET)).n + (await api("/api/me/professional", app.ficha.GET)).n;
  const right = { role: "professional", professional: { id: uid(80), business_name: "Taller Beto", verification_status: "verified" } };
  for (const mode of ["off", "sessions", "sessions and bar"]) {
    if (mode === "sessions") await on(); if (mode === "sessions and bar") barCopy();
    const b = await bar(), c = await channel(), p = await both(); assert.deepEqual([b.status, c.status, p.status], [200, 200, 200], mode); assert.deepEqual(b.body, right, mode); assert.equal(c.body.persona, BETO);
    assert.deepEqual([p.body.profile.id, p.body.professional.profile_id], [BETO, BETO]);
    for (const [name, n] of Object.entries({ "the bar, before": await old(), "the bar": b.n, "the channel": c.n, "the panel, before": await singles(), "the panel": p.n })) (count[name] ??= []).push(n);
  }
  delete process.env.BAR_D1_SYNC; delete process.env.BAR_D1_READ;
  if (process.env.SESSION_COUNT) console.log(count);
  assert.deepEqual(count, { "the bar, before": [6, 3, 2], "the bar": [4, 1, 0], "the channel": [3, 0, 0], "the panel, before": [6, 4, 4], "the panel": [4, 3, 3] });
});
test("the bar and the channel: another account, a closed one, a missing second factor and the team", async () => {
  await on(); barCopy();
  // Whoever the address names, it is the person of the session.
  const r = await api(`${BAR}&id=${BETO}&userId=${BETO}`, app.ficha.GET); assert.deepEqual(r.body, { role: "client", professional: null }); assert.equal((await channel()).body.persona, ANA);
  assert.doesNotMatch(JSON.stringify((await bar()).body), /8888|Ana Prueba|correo/);
  signIn(await token({ sub: BETO, session_id: S.ana })); assert.notEqual((await bar()).status, 200); assert.notEqual((await channel()).status, 200);
  signIn(null); assert.deepEqual([(await bar()).status, (await both()).status, (await channel()).status], [401, 401, 401]);
  signIn(await token({ sub: CLOSED, session_id: S.closed })); assert.equal((await channel()).status, 403); assert.ok(asked().includes("rest:profiles"));
  await run("insert into auth.mfa_factors values($1,$2,'totp','verified','x')", [uid(501), ANA]); await minute(); signIn(await token());
  assert.deepEqual([(await bar()).status, (await both()).status, (await channel()).status], [403, 403, 403]); const inside = await app.canal.GET(new Request(`${SITE}/api/tiempo-real`, { headers: { origin: SITE } })); assert.notEqual(inside.status, 200);
  signIn(await token({ sub: TEAM, session_id: S.team, aal: "aal2" })); const team = await bar(); assert.equal(team.body.role, "admin"); assert.ok(asked().includes("auth:user") && asked().includes("rest:profiles"), "the team, always live");
  // Blocked by the site a second ago: neither of them waits for the copy.
  signIn(await token({ sub: BETO, session_id: S.beto })); assert.equal((await channel()).n, 0); await app.askSupabaseAbout(BETO); await run("update auth.users set banned_until=now()+interval '1 day' where id=$1", [BETO]); assert.notEqual((await channel()).status, 200); assert.notEqual((await bar()).status, 200);
  delete process.env.BAR_D1_SYNC; delete process.env.BAR_D1_READ;
});
test("the own rows, unchanged since the browser read them: nothing is asked; and who gets that answer (docs/infra/ficha-propia-d1.md)", async () => {
  const beto = async () => signIn(await token({ sub: BETO, session_id: S.beto })), whole = (rev) => api(`/api/me/professional?campos=cuenta${rev ? `&rev=${rev}` : ""}`, app.ficha.GET), alone = (rev) => api(`/api/me/profile${rev ? `?rev=${rev}` : ""}`, app.cuenta.GET), REV = "b".repeat(32), REVA = "a".repeat(32);
  db.sql.exec(read("cloudflare/d1/datos/migrations/0061_own_rows.sql")); const put = db.sql.prepare("insert into copy_state(area,k,v) values('propia',?,?) on conflict(area,k) do update set v=excluded.v"); for (const [k, v] of Object.entries({ source: HOST, complete: "1", hold: "0", fresh_at: String(Date.now()), scope: "all" })) put.run(k, v);
  const set = db.sql.prepare("insert into own_row_stamps(_k,_h,_at,_seen,id,rev) values(?1,'',1,1,?1,?2) on conflict(_k) do update set rev=excluded.rev"); for (const id of [TEAM, CLOSED]) set.run(id, REV); set.run(BETO, REV); set.run(ANA, REVA);
  await beto(); const today = await whole(REV), one = await alone(); assert.deepEqual([today.n, "rev" in today.body], [4, false]); process.env.OWN_ROWS_D1_SYNC = process.env.OWN_ROWS_D1_READ = "1";
  // With the sessions out of D1 it is as today, also in how much is asked.
  assert.deepEqual(await whole(REV), today); assert.deepEqual(await alone(REV), one);
  await on(); const first = await whole(), again = await whole(REV), single = await alone(REV); assert.deepEqual([first.n, first.body.rev, first.body.professional.profile_id], [3, REV, BETO]); assert.deepEqual([again.n, again.body, single.n, single.body], [0, { igual: true }, 0, { igual: true }]);
  if (process.env.SESSION_COUNT) console.log({ "the panel, off": today.n, "sessions in D1, first time": first.n, "again, nothing changed": again.n });
  // The mark of somebody else is worth nothing, and whoever the address names it is the person of the session.
  const other = await api(`/api/me/professional?campos=cuenta&rev=${REVA}&id=${ANA}&userId=${ANA}`, app.ficha.GET); assert.equal(other.body.profile.id, BETO); assert.equal(other.n, 3);
  signIn(null); assert.equal((await whole(REV)).status, 401); assert.equal((await alone(REV)).status, 401);
  signIn(await token({ sub: BETO, session_id: S.ana })); assert.notEqual((await whole(REV)).body?.igual, true);
  for (const x of [{ sub: CLOSED, session_id: S.closed }, { sub: TEAM, session_id: S.team, aal: "aal2" }]) { signIn(await token(x)); assert.notEqual((await whole(REV)).body?.igual, true); assert.ok(asked().includes("auth:user")); }
  await run("insert into auth.mfa_factors values($1,$2,'totp','verified','x')", [uid(502), ANA]); await minute(); signIn(await token()); const half = await app.ficha.GET(new Request(`${SITE}/api/me/professional?campos=cuenta&rev=${REVA}`, { headers: { origin: SITE } })); assert.notEqual((await half.json()).igual, true, "a second factor that is missing");
  // Disabled from the site a second ago, and deleted.
  await beto(); await app.askSupabaseAbout(BETO); assert.equal((await whole(REV)).body?.igual, undefined); db.sql.exec("delete from session_stops"); assert.equal((await whole(REV)).body.igual, true); db.sql.prepare("delete from own_row_stamps where id=?").run(BETO); assert.equal((await whole(REV)).body.igual, undefined);
  delete process.env.OWN_ROWS_D1_SYNC; delete process.env.OWN_ROWS_D1_READ;
});

// ── The routes that asked on their own (docs/infra/sesion-en-d1.md, section 8) ──
const D0063 = read("cloudflare/d1/datos/migrations/0063_session_doors.sql"), doors = (v) => state("doors", v), BODY = { "content-type": "application/json", origin: SITE, "sec-fetch-site": "same-origin" };
const get = (path) => new NextRequest(`${SITE}${path}`), post = (path, body) => new NextRequest(`${SITE}${path}`, { method: "POST", headers: BODY, body: JSON.stringify(body) });
/** What each route left in the database, and with whose name; and what it asked. */
const DOORS = {
  search: { path: "/api/buscar/results", go: () => app.buscar.GET(get("/api/buscar/results?offset=0")), who: (r) => r.body.contactAvailability?.viewerId || null },
  activity: { path: "/api/dashboard/activity", go: () => app.actividad.GET(get("/api/dashboard/activity?days=30")), who: (r) => (r.status === 200 ? r.bearer : null) },
  suggest: { path: "/api/categories/suggest", go: () => app.sugerir.POST(post("/api/categories/suggest", { name: "Afinar pianos", locale: "es", userId: BETO })), who: (r) => r.sent["rest:category_suggestions"]?.suggested_by ?? null },
  support: { path: "/api/contact", go: () => app.soporte.POST(post("/api/contact", { name: "Escrito", email: "escrito@example.test", subject: "Ayuda", message: "Hola", userId: BETO })), who: (r) => r.sent["rest:support_tickets"]?.user_id ?? null },
  letter: { path: "/api/asistente", go: async () => Response.json(await app.servidorDeDocumentos.guardarDocumento({ id: uid(90), tipo: "cv", titulo: "x", cv: {}, carta: {} }, { locale: "es", user: { id: ANA } })), who: (r) => (r.body.ok ? r.sent["rest:cv_documents"] && r.bearer : null) },
};
async function door(name, { middleware = false } = {}) {
  const real = globalThis.fetch, sent = {}; let bearer = null; globalThis.__seen = []; calls.length = 0;
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url ?? input.href), key = url.pathname.replace("/rest/v1/", "rest:");
    if (init?.method === "POST" && key.startsWith("rest:")) { const b = JSON.parse(init.body ?? "null"); sent[key] ??= Array.isArray(b) ? b[0] : b; try { bearer = claimsOf(new Headers(init.headers).get("authorization").slice(7)).sub; } catch { /* the service key */ } }
    if (key === "rest:profiles" && /full_name/.test(url.search)) { calls.push(key); return net.down ? Promise.reject(new TypeError("network")) : json(net.unnamed ? [{ full_name: null, email: null }] : [{ full_name: `Perfil ${url.searchParams.get("id").slice(3)}`, email: "perfil@example.test" }]); }
    if (key === "rest:support_tickets" && !net.down) { calls.push(key); return json({ id: uid(91), created_at: null, case_number: 1 }); }
    return real(input, init);
  };
  try {
    if (middleware) { const gate = await app.enforceApiMfa(request(DOORS[name].path)); if (gate) return { status: gate.status, who: null, seen: [], n: asked().length }; }
    const res = await DOORS[name].go(), r = { status: res.status, body: await res.json(), sent, bearer }; return { ...r, who: DOORS[name].who(r), seen: globalThis.__seen, auth: asked().filter((c) => c === "auth:user").length };
  } finally { globalThis.fetch = real; }
}
const onDoors = async (v = "on") => { process.env.SESSION_DOORS_D1 = "1"; await on(); db.sql.exec(D0063); doors(v); }, offDoors = () => { delete process.env.SESSION_DOORS_D1; };
const TODAY = { search: 1, activity: 1, suggest: 1, support: 2, letter: 1 }, tally = (what) => db.sql.prepare("select n from message_shadow where what=?").get(what)?.n ?? 0;

test("the last doors: whose it is, and what each asks, off and on; the same answer", async () => {
  const count = {}, all = async (label, auth) => { const out = {}; for (const name of Object.keys(DOORS)) { const r = await door(name); assert.equal(r.status, 200, `${label} ${name}`); assert.equal(r.who, ANA, `${label} ${name}`); assert.equal(r.auth, auth[name], `${label} ${name}`); (count[name] ??= {})[label] = r.auth; out[name] = JSON.parse(JSON.stringify({ ...r, auth: 0 }).replace(/"(resolvedAt|created_at|last_reply_at)":("[^"]*"|\d+)/g, '"$1":0')); } return out; };
  const today = await all("today", TODAY), none = Object.fromEntries(Object.keys(TODAY).map((k) => [k, 0]));
  assert.deepEqual(today.search.seen, [["blocked", ANA], ["contact", ANA]]); assert.equal(today.support.sent["rest:support_tickets"].email, "perfil@example.test");
  // Off in each way of being off: without the variable, without the sessions, without 0063, and with `off`.
  await on(); assert.deepEqual(await all("sessions only", TODAY), today); process.env.SESSION_DOORS_D1 = "1"; assert.deepEqual(await all("without 0063", TODAY), today); db.sql.exec(D0063); assert.deepEqual(await all("0063 leaves it off", TODAY), today);
  doors("on"); assert.deepEqual(await all("on", none), today); offDoors(); assert.deepEqual(await all("on in D1 without the variable", TODAY), today); process.env.SESSION_DOORS_D1 = "1"; envs("1", "0"); assert.deepEqual(await all("sessions not read", TODAY), today); envs("1", "1");
  // Back at once, and with its undo.
  doors("off"); assert.deepEqual(await all("off again", TODAY), today); doors("on"); db.sql.exec(read("docs/infra/rollback/d1_0063_session_doors.sql")); assert.deepEqual(await all("undone", TODAY), today); await alone("the other pages do not change");
  if (process.env.SESSION_COUNT) console.log(count); offDoors();
});
test("the last doors: another account, a session of somebody else, closed, blocked, deleted, of the team, or without the second factor", async () => {
  const names = Object.keys(DOORS), closedTo = async (label, id = null) => { for (const name of names) { const r = await door(name); assert.equal(r.who, name === "letter" && id !== ANA ? null : id, `${label} ${name}`); if (name !== "letter") assert.equal(r.auth, TODAY[name], `${label} ${name}: Supabase decides`); } };
  await onDoors();
  // The assistant was told that it is Ana, and the session is of Beto: nothing is saved.
  signIn(await token({ sub: BETO, session_id: S.beto })); for (const name of names) { const r = await door(name); assert.equal(r.who, name === "letter" ? null : BETO, name); assert.equal(r.auth, 0, name); if (name === "letter") assert.equal(r.sent["rest:cv_documents"], undefined); }
  signIn(await token({ sub: BETO, session_id: S.ana })); await closedTo("the session of another");
  const valid = await token(), [h, , sign] = valid.split("."); signIn(`${h}.${b64({ ...claimsOf(valid), sub: BETO, session_id: S.beto })}.${sign}`); await closedTo("altered");
  signIn(await token({ sub: TEAM, session_id: S.team, aal: "aal2" })); await closedTo("the team", TEAM);
  signIn(null); for (const name of names) { const r = await door(name); assert.equal(r.who, null); assert.equal(r.status, name === "activity" ? 401 : 200, name); }
  signIn(await token()); await app.askSupabaseAbout(ANA); await closedTo("noted a second ago, still open", ANA); await run("update auth.users set banned_until=now()+interval '1 day' where id=$1", [ANA]); await closedTo("blocked"); await run("delete from auth.users where id=$1", [ANA]); await closedTo("deleted");
  signIn(await token({ sub: BETO, session_id: S.beto })); await run("insert into auth.mfa_factors values($1,$2,'totp','verified','x')", [uid(503), BETO]); await minute(); for (const name of names) assert.equal((await door(name, { middleware: true })).status, 403, `second factor ${name}`); offDoors();
});
test("the last doors: D1 or Supabase down", async () => {
  await onDoors(); db.down = true; for (const name of Object.keys(DOORS)) { app.resetSessionCopy(); const r = await door(name); assert.deepEqual([r.status, r.who, r.auth], [200, ANA, TODAY[name]], name); }
  // Both down: as today, an error and not somebody else's answer; the search does not show as a visitor what this person hid.
  net.down = true; app.resetSessionCopy(); const both = await door("search"); assert.deepEqual([both.status, both.seen], [500, []]); assert.equal((await door("activity")).status, 401); assert.equal((await door("letter")).body.ok, false);
  // Only Supabase down: who it is is known, and what has a copy goes on.
  db.down = false; app.resetSessionCopy(); app.resetSupabaseBreaker(); const r = await door("search"); assert.deepEqual([r.status, r.who], [200, ANA]); offDoors();
});
test("support: with D1, the name and the e-mail that the profile lacks still come from the account, never from what was written", async () => {
  net.unnamed = true; const today = await door("support"); await onDoors(); const r = await door("support"), { name, email } = r.sent["rest:support_tickets"];
  assert.deepEqual([name, email, r.who, r.auth], ["De Supabase", "x@example.test", ANA, 1]); assert.deepEqual([today.sent["rest:support_tickets"].name, today.sent["rest:support_tickets"].email, today.auth], [name, email, 2]); offDoors();
});
test("comparing the last doors: Supabase answers always, and only a yes that it denies is a difference", async () => {
  db.sql.exec(read("cloudflare/d1/datos/migrations/0029_message_objects.sql")); await onDoors("compare"); const rest = (ms) => new Promise((ok) => setTimeout(ok, ms));
  for (const name of Object.keys(DOORS)) { const r = await door(name); assert.deepEqual([r.who, r.auth], [ANA, TODAY[name]], name); } await rest(100); assert.deepEqual([tally("puerta_igual"), tally("dif_puerta")], [6, 0]);
  doors("off"); await door("activity"); await rest(100); assert.equal(tally("puerta_igual"), 6, "off counts nothing"); doors("compare");
  // Supabase down says nothing. Closed by another way, and the copy does not know yet: a difference, and the answer is the one of Supabase.
  net.down = true; await door("activity"); net.down = false; app.resetSupabaseBreaker(); await run("update auth.users set banned_until=now()+interval '1 day' where id=$1", [ANA]);
  const no = await door("activity"); assert.equal(no.status, 401); await rest(2_200); assert.deepEqual([tally("puerta_igual"), tally("dif_puerta")], [6, 1]);
  // Seen in the copy before two seconds: it was the moment, not a difference.
  await door("activity"); await minute(); await rest(2_200); assert.equal(tally("dif_puerta"), 1);
  assert.deepEqual(db.sql.prepare("select name from pragma_table_info('message_shadow')").all().map((c) => c.name), ["day", "what", "n"]); offDoors();
});
test("the privacy choices always ask the accounts server; what the assistant writes with an e-mail, too", async () => {
  await onDoors(); calls.length = 0; assert.equal((await app.privacidad.GET()).status, 200); assert.ok(asked().includes("auth:user")); signIn(null); assert.equal((await app.privacidad.GET()).status, 401);
  signIn(await token()); calls.length = 0; assert.equal((await app.servidorDeDocumentos.cuenta({ locale: "es", user: { id: ANA } })).correo, "x@example.test"); assert.ok(asked().includes("auth:user")); offDoors();
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /SESSION_DOORS_D1: \$\{\{ vars\.SESSION_DOORS_D1 \}\}/); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"SESSION_DOORS_D1"/);
});
