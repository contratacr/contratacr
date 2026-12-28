// Run: node --test tests/direct-chat/cuentas-vivas.test.mjs
// The accounts working from D1 (docs/infra/cuentas-d1.md, section 12), end to end: supabase-js as the site and the browser use it, the door (puerta.ts), the route, the accounts server,
// the real tables of D1 on SQLite, and Supabase as an in-memory Postgres with the real 945. Google, Apple and the mail are invented here. Everybody is invented; nothing leaves this computer.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, globSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const SUPA = "https://demo.supabase.co", SITE = "https://site.test", SERVICE = "service-role-key-of-the-tests";
const folder = mkdtempSync(join(tmpdir(), "cuentas-vivas-")); after(() => rmSync(folder, { recursive: true, force: true }));
const b64 = (v) => Buffer.from(typeof v === "string" || Buffer.isBuffer(v) ? v : JSON.stringify(v)).toString("base64url");
const makeKey = async (kid) => ({ ...await crypto.subtle.exportKey("jwk", (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])).privateKey), kid, alg: "ES256" });
const open = ({ d: _d, key_ops: _k, ...k }) => k;
const jwt = async (key, body, kid = key.kid) => { const t = `${b64({ alg: "ES256", kid, typ: "JWT" })}.${b64(body)}`, { kty, crv, x, y, d } = key, k = await crypto.subtle.importKey("jwk", { kty, crv, x, y, d }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]); return `${t}.${Buffer.from(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, Buffer.from(t))).toString("base64url")}`; };
const [ours, theirs, google, apple, strange, p8] = await Promise.all(["ours", "theirs", "g", "a", "ours", "p8"].map(makeKey));
const p8Text = Buffer.from(await crypto.subtle.exportKey("pkcs8", await crypto.subtle.importKey("jwk", { kty: p8.kty, crv: p8.crv, x: p8.x, y: p8.y, d: p8.d }, { name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]))).toString("base64");
const KEYS = { pepper: "p".repeat(40), vault: b64(Buffer.alloc(32, 7)), sign: ours, accept: [open(theirs)], google: { client: "web-google", audiences: ["ios-google"], secret: "s" }, apple: { client: "web-apple", audiences: ["com.app"], team: "T", key: "K", p8: `-----BEGIN PRIVATE KEY-----\n${p8Text}\n-----END PRIVATE KEY-----` }, resend: "r" };
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: SUPA, NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: SERVICE, NEXT_PUBLIC_APP_URL: SITE, ACCOUNTS_D1: "1", NEXT_PUBLIC_ACCOUNTS_DOOR: "1", ACCOUNTS_KEYS: JSON.stringify(KEYS) });

await build({ stdin: { contents: `export * from './src/lib/cuentas/puerta';export * from './src/lib/cuentas/traer';export * from './src/lib/cuentas/minuto';export {codeAt} from './src/lib/cuentas/entrar';export {letterHtml} from './src/lib/cuentas/correo';
 export * as route from './src/app/api/cuentas/v1/[...ruta]/route';export {createClient} from '@supabase/supabase-js';export {createServerClient} from '@supabase/ssr';export {verifySessionLocally} from './src/lib/session/local-verify';export * as bcrypt from 'bcryptjs';`, resolveDir: process.cwd(), loader: "ts" },
  bundle: true, format: "esm", platform: "node", outfile: join(folder, "app.mjs"), tsconfig: "tsconfig.json", nodePaths: (process.env.NODE_PATH ?? "").split(":").filter(Boolean), logLevel: "error",
  banner: { js: "import{createRequire}from'node:module';const require=createRequire(import.meta.url);" }, plugins: [{ name: "server-only", setup: (b) => { b.onResolve({ filter: /^server-only$/ }, () => ({ path: "x", namespace: "nothing" })); b.onLoad({ filter: /.*/, namespace: "nothing" }, () => ({ contents: "" })); } }] });
const app = await import(join(folder, "app.mjs"));

// ── What is written in the logs, in the whole file ──
const logs = []; for (const k of ["log", "warn", "error", "info"]) { const real = console[k]; console[k] = (...a) => { logs.push(a.map(String).join(" ")); if (process.env.SHOW) real(...a); }; }

// ── Supabase ──
const pg = new PGlite(); after(() => pg.close());
await pg.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create type auth.aal_level as enum('aal1','aal2','aal3');create type auth.factor_type as enum('totp','phone');create type auth.factor_status as enum('unverified','verified');
 create table auth.users(instance_id uuid,id uuid primary key,aud text,role text,email text unique,encrypted_password text,email_confirmed_at timestamptz,banned_until timestamptz,raw_app_meta_data jsonb,raw_user_meta_data jsonb,last_sign_in_at timestamptz,created_at timestamptz default now(),updated_at timestamptz,deleted_at timestamptz,is_anonymous boolean not null default false,
  confirmation_token text,recovery_token text,email_change_token_new text,email_change text,email_change_token_current text,phone_change text,phone_change_token text,reauthentication_token text);
 create table auth.identities(id uuid primary key,user_id uuid references auth.users on delete cascade,provider text,provider_id text,identity_data jsonb,email text generated always as (lower(identity_data->>'email')) stored,created_at timestamptz,updated_at timestamptz,last_sign_in_at timestamptz,unique(provider_id,provider));
 create table auth.mfa_factors(id uuid primary key,user_id uuid references auth.users on delete cascade,friendly_name text,factor_type auth.factor_type,status auth.factor_status,secret text,created_at timestamptz default now(),updated_at timestamptz);
 create table auth.sessions(id uuid primary key,user_id uuid references auth.users on delete cascade,aal auth.aal_level,factor_id uuid,created_at timestamptz default now(),updated_at timestamptz,not_after timestamptz,refresh_token_hmac_key text);
 create table auth.mfa_amr_claims(id uuid primary key default gen_random_uuid(),session_id uuid references auth.sessions on delete cascade,authentication_method text,created_at timestamptz default now(),updated_at timestamptz default now(),unique(session_id,authentication_method));
 create table auth.refresh_tokens(id bigserial primary key,instance_id uuid,token text unique,user_id text,session_id uuid references auth.sessions on delete cascade,revoked boolean,parent text,created_at timestamptz,updated_at timestamptz);
 create table public.profiles(id uuid primary key references auth.users on delete cascade,email text);
 create function public.new_user() returns trigger language plpgsql as $$begin if new.email like 'sinperfil%' then raise exception 'no profile';end if;insert into public.profiles values(new.id,new.email);return new;end$$;create trigger t after insert on auth.users for each row execute function public.new_user();`);
await pg.exec(readFileSync("supabase/migrations/945_accounts_from_d1.sql", "utf8"));
const uid = (n) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`, SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", PASS = "Una clave de ñ 1", HASH = app.bcrypt.hashSync(PASS, 4).replace("$2b$", "$2a$");
const [ANA, LUIS, SOLO, BLOCKED, PENDING, BOSS] = [1, 2, 3, 4, 5, 6].map(uid);
const SEED = `truncate auth.users cascade;truncate public.accounts_from_d1;update public.accounts_door set until='infinity';insert into auth.users(id,email,encrypted_password,email_confirmed_at,banned_until,raw_app_meta_data,raw_user_meta_data) values
 ('${ANA}','Ana@x.invalid','${HASH}',now(),null,'{"provider":"email","providers":["email"]}','{"full_name":"Ana","onboarding_completed":true}'),('${LUIS}','luis@x.invalid','${HASH}',now(),null,'{"provider":"email"}','{"full_name":"Luis"}'),('${SOLO}','solo@x.invalid','',now(),null,'{"provider":"google"}','{}'),
 ('${BLOCKED}','fuera@x.invalid','${HASH}',now(),'2999-01-01','{}','{}'),('${PENDING}','falta@x.invalid','${HASH}',null,null,'{}','{}'),('${BOSS}','jefa@x.invalid','${HASH}',now(),null,'{}','{}');
 insert into auth.identities(id,user_id,provider,provider_id,identity_data,created_at,last_sign_in_at) values('${uid(11)}','${ANA}','email','${ANA}','{"email":"ana@x.invalid"}',now(),now()),('${uid(13)}','${SOLO}','google','g-3','{"sub":"g-3","email":"solo@x.invalid"}',now(),now());
 insert into auth.mfa_factors(id,user_id,friendly_name,factor_type,status,secret) values('${uid(21)}','${BOSS}','x','totp','verified','${SECRET}');
 insert into auth.sessions(id,user_id,aal) values('${uid(31)}','${ANA}','aal1'),('${uid(33)}','${LUIS}','aal1');insert into auth.mfa_amr_claims(session_id,authentication_method) values('${uid(31)}','password'),('${uid(33)}','password');
 insert into auth.refresh_tokens(token,session_id,revoked,parent) values('uno','${uid(31)}',true,null),('dos','${uid(31)}',true,'uno'),('tres','${uid(31)}',false,'dos'),('luis','${uid(33)}',false,null);`;

// ── D1, as Cloudflare gives it ──
function d1() {
  const sql = new DatabaseSync(":memory:"); sql.exec("pragma foreign_keys=on"); for (const f of readdirSync("cloudflare/d1/cuentas/migrations").sort()) sql.exec(readFileSync(`cloudflare/d1/cuentas/migrations/${f}`, "utf8"));
  const db = { sql, down: false }, call = async (f) => { if (db.down) throw new Error("down ana@x.invalid"); return f(); };
  db.prepare = (text) => { const make = (v = []) => ({ bind: (...x) => make(x), now: () => ({ results: sql.prepare(text).all(...v) }), all: () => call(() => ({ results: sql.prepare(text).all(...v) })), run: () => call(() => { sql.prepare(text).run(...v); return {}; }) }); return make(); };
  db.batch = (list) => call(() => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } });
  return db;
}

// ── The network: the site, Supabase, the providers and the mail ──
let db, mails, supa, going, ip, skew = 0; const realNow = Date.now; Date.now = () => realNow() + skew;
const codes = new Map(); // what a provider gives for a code
globalThis.fetch = async (input, init) => {
  const request = new Request(new URL(typeof input === "string" ? input : input.url ?? input, SITE), init), url = new URL(request.url), json = (v, status = 200) => Response.json(v, { status });
  if (url.origin === SITE && url.pathname.startsWith("/api/cuentas/v1/")) { const headers = new Headers(request.headers); headers.set("cf-connecting-ip", ip); if (!headers.has("origin")) headers.set("origin", SITE); return app.route[request.method](new Request(request.url, { method: request.method, headers, body: ["GET", "HEAD"].includes(request.method) ? undefined : await request.text(), redirect: "manual" })); }
  if (url.href === "https://api.resend.com/emails") { const m = await request.json(); mails.push({ to: m.to[0], subject: m.subject, code: />(\d{6})<\/div>/.exec(m.html)?.[1], link: /token_hash=([0-9a-f]+)/.exec(m.html)?.[1] }); return json({ id: "1" }); }
  if (url.href === "https://www.googleapis.com/oauth2/v3/certs") return json({ keys: [open(google)] });
  if (url.href === "https://appleid.apple.com/auth/keys") return json({ keys: [open(apple)] });
  if (/oauth2\.googleapis\.com\/token|appleid\.apple\.com\/auth\/token/.test(url.href)) { const b = new URLSearchParams(await request.text()); going.push(Object.fromEntries(b)); return codes.has(b.get("code")) ? json({ id_token: codes.get(b.get("code")) }) : json({ error: "invalid_grant" }, 400); }
  if (url.origin === SUPA) {
    supa.asked.push(`${request.method} ${url.pathname}`); if (supa.down) return json({}, 503);
    const rpc = /\/rest\/v1\/rpc\/(accounts_\w+)$/.exec(url.pathname)?.[1];
    if (rpc) { assert.equal(request.headers.get("authorization"), `Bearer ${SERVICE}`); try { const { rows: [r] } = await pg.query(rpc === "accounts_export" ? "select public.accounts_export() j" : "select to_json(public.accounts_apply($1::jsonb)) j", rpc === "accounts_export" ? [] : [JSON.stringify((await request.json()).p)]); return json(r.j); } catch (e) { supa.why = e.message; return json({ message: "x" }, 400); } }
    return json({ from: "supabase", code: 400, error_code: "supabase_said_no", msg: "x" }, 400);
  }
  throw new Error(`nobody at ${url.origin}`);
};

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: (k) => { m.delete(k); } }; };
/** Everything of the browser runs with a window; the rest is the server. */
const asBrowser = async (f) => { globalThis.window = { location: { origin: SITE, href: `${SITE}/`, assign: (u) => { going.push(u); } } }; try { return await f(); } finally { delete globalThis.window; } };
/** A browser: what it asks goes through the route of the site. */
function browser(storage = memory()) {
  const c = app.createClient(SUPA, "anon", { auth: { storage, autoRefreshToken: false, persistSession: true, detectSessionInUrl: false, flowType: "pkce", storageKey: "sb-demo-auth-token" }, global: { fetch: app.accountsFetch() } });
  const wrap = (o) => new Proxy(o, { get: (t, k) => typeof t[k] === "function" ? (...a) => asBrowser(() => t[k](...a)) : k === "mfa" ? wrap(t[k]) : t[k] });
  return Object.assign(wrap(c.auth), { storage, client: c });
}
/** The server, with the cookies of a browser. */
function server(session) {
  const jar = new Map(); if (session) jar.set("sb-demo-auth-token", `base64-${b64(session)}`);
  const c = app.createServerClient(SUPA, "anon", { global: { fetch: app.accountsFetch() }, cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach(({ name, value }) => value ? jar.set(name, value) : jar.delete(name)) } });
  return Object.assign(c.auth, { jar });
}
const admin = () => app.createClient(SUPA, SERVICE, { auth: { autoRefreshToken: false, persistSession: false }, global: { fetch: app.accountsFetch() } }).auth.admin;
const ok = ({ data, error }) => { assert.equal(error, null, error && `${error.status} ${error.code} ${error.message}`); return data; }, why = ({ error }) => error?.code ?? error?.name ?? null;
const enter = async (email = "ana@x.invalid", password = PASS, b = browser()) => { ok(await b.signInWithPassword({ email, password })); return b; };
const sessionOf = async (b) => (await b.getSession()).data.session, claims = (t) => JSON.parse(Buffer.from(t.split(".")[1], "base64url")), sql = (q, ...v) => db.sql.prepare(q).all(...v), pgRows = async (q) => (await pg.query(q)).rows, step = () => Math.floor(Date.now() / 30_000), leave = (n) => { skew += n; };
const lead = (v) => db.sql.exec(`update account_state set v='${v}' where k='leads'`), minute = () => app.runAccountsMinute(globalThis[Symbol.for("__cloudflare-context__")].env), ask = () => db.sql.exec("insert into account_state values('ask','bring')");
const letter = (to) => mails.filter((m) => m.to === to).at(-1);
/** Straight to the route, as anybody could. */
const knock = (path, init = {}) => fetch(`${SITE}/api/cuentas/v1${path}`, { ...init, headers: { "content-type": "application/json", ...init.headers }, body: init.body && JSON.stringify(init.body) });

beforeEach(async () => {
  skew += 31_000; // past what a browser remembers of who leads
  mails = []; going = []; ip = "203.0.113.7"; supa = { asked: [], down: false }; codes.clear(); await pg.exec(SEED); db = d1();
  globalThis[Symbol.for("__cloudflare-context__")] = { env: { ...process.env, CUENTAS_D1: db } };
  ask(); assert.equal(await minute(), "brought", sql("select v from account_state where k='last'")[0]?.v); lead(1); supa.asked = [];
});

test("the password of always enters, and the cookie, the token and the person are those of today", async () => {
  const b = await enter("ANA@x.invalid"), s = await sessionOf(b), c = claims(s.access_token);
  assert.deepEqual([c.iss, c.sub, c.aud, c.role, c.aal, c.email, c.amr[0].method, c.user_metadata.full_name, s.token_type, s.expires_in], [`${SUPA}/auth/v1`, ANA, "authenticated", "authenticated", "aal1", "ana@x.invalid", "password", "Ana", "bearer", 3600]); assert.match(s.refresh_token, /^[a-z2-7]{12}$/);
  const on = server(s), { user } = ok(await on.getUser()); assert.equal(user.id, ANA); assert.equal(user.identities[0].provider, "email"); assert.ok(!JSON.stringify(user).includes("$2"));
  // The same check that the Worker already makes of a token, and what the middleware asks.
  assert.equal((await app.verifySessionLocally(s.access_token, { supabaseUrl: SUPA, fetcher: app.accountsFetch() })).sub, ANA); assert.equal(ok(await on.getClaims()).claims.sub, ANA);
  assert.deepEqual(supa.asked.filter((x) => x.includes("/auth/")), [], "nothing of the accounts was asked to Supabase");
  for (const [mail, pass, no] of [["ana@x.invalid", "otra clave", "invalid_credentials"], ["nadie@x.invalid", PASS, "invalid_credentials"], ["solo@x.invalid", PASS, "invalid_credentials"], ["fuera@x.invalid", PASS, "user_banned"], ["falta@x.invalid", PASS, "email_not_confirmed"], ["falta@x.invalid", "otra", "invalid_credentials"]]) assert.equal(why(await browser().signInWithPassword({ email: mail, password: pass })), no, mail);
});

test("whoever was inside goes on inside, without signing in: with the token, the key and the key before it", async () => {
  const at = Math.floor(Date.now() / 1000), old = await jwt(theirs, { iss: `${SUPA}/auth/v1`, sub: ANA, aud: "authenticated", role: "authenticated", exp: at + 1800, iat: at, aal: "aal1", session_id: uid(31), email: "ana@x.invalid" });
  assert.equal(ok(await server({ access_token: old, refresh_token: "tres", expires_at: at + 1800, expires_in: 1800, token_type: "bearer", user: { id: ANA } }).getUser()).user.id, ANA);
  // The token ended: the page renews it on its own and writes the same cookie.
  const on = server({ access_token: old, refresh_token: "tres", expires_at: at - 10, expires_in: 3600, token_type: "bearer", user: { id: ANA } }); assert.equal(ok(await on.getUser()).user.id, ANA);
  const kept = JSON.parse(Buffer.from([...on.jar.entries()].sort().map(([, v]) => v).join("").slice(7), "base64url")); assert.equal(claims(kept.access_token).session_id, uid(31)); assert.notEqual(kept.refresh_token, "tres");
  const b = browser(); assert.equal(ok(await b.refreshSession({ refresh_token: "dos" })).session.refresh_token, kept.refresh_token, "another tab, with the key before the last one");
  assert.equal(why(await browser().refreshSession({ refresh_token: "uno" })), "refresh_token_not_found");
});

test("a token that is not perfect is nobody's, and one that cannot be checked takes no session away", async () => {
  const b = await enter(), t = (await sessionOf(b)).access_token, c = claims(t), [h, , s] = t.split("."), get = (token) => knock("/user", { headers: token ? { authorization: `Bearer ${token}` } : {} });
  for (const [name, token] of Object.entries({ altered: `${h}.${b64({ ...c, sub: LUIS })}.${s}`, "another key with our name": await jwt(strange, c), "no signature": `${b64({ alg: "none", kid: "ours" })}.${b64(c)}.`, "HS256 with the public key": `${b64({ alg: "HS256", kid: "ours" })}.${b64(c)}.${s}`, old: await jwt(ours, { ...c, exp: 5 }), "of another project": await jwt(ours, { ...c, iss: "https://x/auth/v1" }), "of the server": await jwt(ours, { ...c, role: "service_role" }), "session of somebody else": await jwt(ours, { ...c, sub: LUIS }), anon: "anon" })) assert.equal((await get(token)).status, 403, name);
  assert.equal((await get(null)).status, 401); assert.equal((await get(await jwt(ours, c, "later"))).status, 503); assert.equal((await get(t)).status, 200);
});

test("an account is made, confirmed with its code once, and enters", async () => {
  const b = browser(), made = ok(await b.signUp({ email: "Nueva@x.invalid", password: "Clave nueva 1", options: { data: { full_name: "Nueva", role: "client" } } }));
  assert.equal(made.session, null); assert.equal(made.user.identities.length, 1); assert.equal(why(await b.signInWithPassword({ email: "nueva@x.invalid", password: "Clave nueva 1" })), "email_not_confirmed");
  const [row] = await pgRows(`select u.id,u.raw_user_meta_data->>'full_name' n,u.email_confirmed_at c,p.email from auth.users u join public.profiles p on p.id=u.id where u.email='nueva@x.invalid'`); assert.deepEqual([row.id, row.n, row.c, row.email], [made.user.id, "Nueva", null, "nueva@x.invalid"], "its profile exists before the code is asked");
  const { code } = letter("nueva@x.invalid"); assert.equal(why(await b.verifyOtp({ email: "nueva@x.invalid", token: code === "000000" ? "111111" : "000000", type: "signup" })), "otp_expired"); assert.equal(why(await b.verifyOtp({ email: "luis@x.invalid", token: code, type: "signup" })), "otp_expired");
  const both = await Promise.all([1, 2].map(() => browser().verifyOtp({ email: "nueva@x.invalid", token: code, type: "signup" }))); assert.equal(both.filter((r) => !r.error).length, 1, "a code serves once, also twice at the same time");
  await enter("nueva@x.invalid", "Clave nueva 1"); assert.ok((await pgRows("select email_confirmed_at c from auth.users where email='nueva@x.invalid'"))[0].c);
  // Nobody is told that somebody has an account.
  const again = ok(await browser().signUp({ email: "luis@x.invalid", password: "Clave nueva 1" })); assert.deepEqual([again.user.identities, again.user.id === LUIS, letter("luis@x.invalid")], [[], false, undefined]);
  for (const [email, password, no] of [["otra@x.invalid", "corta", "weak_password"], ["otra@x.invalid", "x".repeat(73), "validation_failed"], ["no es", "Clave nueva 1", "email_address_invalid"]]) assert.equal(why(await browser().signUp({ email, password })), no);
});

test("without Supabase, or without its profile, no account is left half made", async () => {
  supa.down = true; assert.ok((await browser().signUp({ email: "una@x.invalid", password: "Clave nueva 1" })).error); supa.down = false; assert.ok((await browser().signUp({ email: "sinperfil@x.invalid", password: "Clave nueva 1" })).error);
  assert.equal(sql("select 1 from people where email in('una@x.invalid','sinperfil@x.invalid')").length, 0); assert.equal(mails.length, 0); await minute(); assert.equal((await pgRows("select 1 from auth.users where email like 'una%'")).length, 0);
  leave(61_000); ok(await browser().signUp({ email: "una@x.invalid", password: "Clave nueva 1" }));
});

test("a code dies after ten tries and after an hour, and asking for another takes a minute", async () => {
  ok(await browser().signUp({ email: "n@x.invalid", password: "Clave nueva 1" })); const { code } = letter("n@x.invalid"), wrong = code === "123456" ? "654321" : "123456";
  assert.equal(why(await browser().resend({ type: "signup", email: "n@x.invalid" })), "over_email_send_rate_limit"); assert.equal(why(await browser().resend({ type: "signup", email: "nadie@x.invalid" })), null); assert.equal(why(await browser().resend({ type: "signup", email: "nadie@x.invalid" })), "over_email_send_rate_limit", "the same with an account and without it");
  for (let i = 0; i < 10; i++) await browser().verifyOtp({ email: "n@x.invalid", token: wrong, type: "signup" }); assert.equal(why(await browser().verifyOtp({ email: "n@x.invalid", token: code, type: "signup" })), "otp_expired");
  leave(61_000); ok(await browser().resend({ type: "signup", email: "n@x.invalid" })); const next = letter("n@x.invalid").code; leave(3_600_001); assert.equal(why(await browser().verifyOtp({ email: "n@x.invalid", token: next, type: "signup" })), "otp_expired");
});

test("a password is guessed ten times from one place, and a hundred from all of them", async () => {
  for (let i = 0; i < 10; i++) assert.equal(why(await browser().signInWithPassword({ email: "ana@x.invalid", password: `mala ${i}` })), "invalid_credentials");
  const r = await browser().signInWithPassword({ email: "ana@x.invalid", password: PASS }); assert.deepEqual([why(r), r.error.status], ["over_request_rate_limit", 429]); await enter("luis@x.invalid"); ip = "198.51.100.1"; await enter();
  leave(900_001); ip = "203.0.113.7"; await enter(); assert.ok(!JSON.stringify(sql("select k from attempts")).includes("x.invalid"));
  db.sql.exec("update attempts set n=1000"); assert.equal(why(await browser().signInWithPassword({ email: "ana@x.invalid", password: PASS })), "over_request_rate_limit");
});

test("a forgotten password: the link serves once, on any device, and every other session ends", async () => {
  const phone = await enter(), { properties } = ok(await admin().generateLink({ type: "recovery", email: "ana@x.invalid" })), on = server();
  assert.equal(ok(await on.verifyOtp({ type: "recovery", token_hash: properties.hashed_token })).user.id, ANA); assert.equal(why(await server().verifyOtp({ type: "recovery", token_hash: properties.hashed_token })), "otp_expired"); assert.equal(why(await server().verifyOtp({ type: "email_change", token_hash: "0".repeat(64) })), "otp_expired");
  assert.equal(why(await on.updateUser({ password: PASS })), "same_password"); ok(await on.updateUser({ password: "Clave cambiada 1" })); assert.equal(ok(await on.getUser()).user.id, ANA, "this one goes on");
  assert.ok((await phone.getUser()).error); assert.equal(why(await browser().refreshSession({ refresh_token: "tres" })), "refresh_token_not_found"); assert.equal(why(await browser().signInWithPassword({ email: "ana@x.invalid", password: PASS })), "invalid_credentials"); await enter("ana@x.invalid", "Clave cambiada 1");
  // By e-mail, asked from the page: the answer does not say who has an account.
  assert.equal(why(await browser().resetPasswordForEmail("nadie@x.invalid")), null); assert.equal(why(await browser().resetPasswordForEmail("luis@x.invalid")), null); assert.deepEqual(mails.map((m) => m.to), ["luis@x.invalid"]); ok(await server().verifyOtp({ type: "recovery", token_hash: letter("luis@x.invalid").link }));
});

test("the e-mail changes when both have answered, and the old one no longer enters", async () => {
  const b = await enter(); assert.equal(why(await b.updateUser({ email: "luis@x.invalid" })), "email_exists"); assert.equal(ok(await b.updateUser({ email: "ana2@x.invalid" })).user.new_email, "ana2@x.invalid"); assert.deepEqual(mails.map((m) => m.to), ["ana@x.invalid", "ana2@x.invalid"]);
  const [first, second] = mails.map((m) => m.link); assert.equal((await server().verifyOtp({ type: "email_change", token_hash: second })).data.user, null); await enter(); assert.equal(why(await browser().signInWithPassword({ email: "ana2@x.invalid", password: PASS })), "invalid_credentials");
  assert.equal(ok(await server().verifyOtp({ type: "email_change", token_hash: first })).user.email, "ana2@x.invalid"); await enter("ana2@x.invalid"); assert.equal(why(await browser().signInWithPassword({ email: "ana@x.invalid", password: PASS })), "invalid_credentials");
  assert.equal((await pgRows(`select email from auth.users where id='${ANA}'`))[0].email, "ana2@x.invalid"); assert.equal(ok(await b.getUser()).user.identities[0].identity_data.email, "ana2@x.invalid");
});

test("a code to leave a review: makes the account if there is none, and whoever made one with somebody else's e-mail is left outside", async () => {
  ok(await browser().signInWithOtp({ email: "resena@x.invalid", options: { shouldCreateUser: true, data: { full_name: "R", role: "client" } } })); const b = browser(); ok(await b.verifyOtp({ email: "resena@x.invalid", token: letter("resena@x.invalid").code, type: "email" })); assert.equal(ok(await b.getUser()).user.user_metadata.full_name, "R");
  ok(await browser().signInWithOtp({ email: "falta@x.invalid" })); ok(await browser().verifyOtp({ email: "falta@x.invalid", token: letter("falta@x.invalid").code, type: "email" })); assert.equal(why(await browser().signInWithPassword({ email: "falta@x.invalid", password: PASS })), "invalid_credentials");
  assert.equal(why(await browser().signInWithOtp({ email: "nadie@x.invalid", options: { shouldCreateUser: false } })), "otp_disabled"); assert.equal(why(await browser().signInWithOtp({ email: "fuera@x.invalid" })), "user_banned");
});

test("two tabs renew at once and both go on; a key from long ago closes the session", async () => {
  const b = await enter(), k0 = (await sessionOf(b)).refresh_token, two = await Promise.all([1, 2, 3].map(() => browser().refreshSession({ refresh_token: k0 }))), k = two.map((r) => ok(r).session.refresh_token); assert.equal(new Set(k).size, 1);
  const k2 = ok(await browser().refreshSession({ refresh_token: k[0] })).session.refresh_token; assert.equal(ok(await browser().refreshSession({ refresh_token: k[0] })).session.refresh_token, k2);
  assert.equal(why(await browser().refreshSession({ refresh_token: k0 })), "refresh_token_already_used"); assert.equal(why(await browser().refreshSession({ refresh_token: k2 })), "refresh_token_not_found"); assert.ok((await b.getUser()).error); assert.ok(!JSON.stringify(sql("select * from sessions")).includes(k2) && !JSON.stringify(sql("select * from old_keys")).includes(k2));
});

test("signing out: this device, the others or all, at that moment", async () => {
  const [a, b, c, luis] = [await enter(), await enter(), await enter(), await enter("luis@x.invalid")], inside = async () => Promise.all([a, b, c, luis].map(async (x) => !(await x.getUser()).error)), t = (await sessionOf(a)).access_token;
  ok({ data: 1, ...await a.signOut({ scope: "local" }) }); assert.equal((await knock("/user", { headers: { authorization: `Bearer ${t}` } })).status, 403); assert.deepEqual((await inside()).slice(1), [true, true, true]);
  ok({ data: 1, ...await b.signOut({ scope: "others" }) }); assert.deepEqual((await inside()).slice(1), [true, false, true]);
  ok({ data: 1, ...await admin().signOut((await sessionOf(b)).access_token, "global") }); assert.deepEqual((await inside()).slice(1), [false, false, true]); assert.deepEqual((await pgRows(`select user_id from auth.sessions`)).map((r) => r.user_id), [LUIS, LUIS]);
});

test("the second factor: without it there is no level, a code serves once, and guessing stops", async () => {
  const b = await enter("jefa@x.invalid"), f = uid(21); assert.equal(claims((await sessionOf(b)).access_token).aal, "aal1"); assert.equal(why(await b.updateUser({ password: "Clave cambiada 1" })), "insufficient_aal"); assert.equal(why(await b.updateUser({ email: "z@x.invalid" })), "insufficient_aal"); assert.equal(why(await b.mfa.unenroll({ factorId: f })), "insufficient_aal"); assert.equal(why(await b.mfa.enroll({ factorType: "totp", friendlyName: "otro" })), "insufficient_aal"); assert.equal(why(await b.linkIdentity({ provider: "google", token: "x" })), "insufficient_aal");
  assert.equal(why(await (await enter()).mfa.challengeAndVerify({ factorId: f, code: await app.codeAt(SECRET, step()) })), "mfa_factor_not_found", "the factor of somebody else");
  const code = await app.codeAt(SECRET, step()), other = await enter("jefa@x.invalid"), both = await Promise.all([b, other].map((x) => x.mfa.challengeAndVerify({ factorId: f, code }))); assert.deepEqual(both.map(why).sort(), ["mfa_verification_failed", null].sort());
  const sure = both[0].error ? other : b, on = server(await sessionOf(sure)); assert.deepEqual([ok(await on.getClaims()).claims.aal, ok(await on.getClaims()).claims.amr.map((x) => x.method)], ["aal2", ["password", "totp"]]); assert.equal(claims(ok(await sure.refreshSession()).session.access_token).aal, "aal2");
  leave(400_000); const bad = await enter("jefa@x.invalid"); for (let i = 0; i < 8; i++) assert.equal(why(await bad.mfa.challengeAndVerify({ factorId: f, code: "000000" })), "mfa_verification_failed"); assert.equal(why(await bad.mfa.challengeAndVerify({ factorId: f, code: await app.codeAt(SECRET, step()) })), "over_request_rate_limit");
  ok(await sure.refreshSession()); ok(await sure.mfa.unenroll({ factorId: f })); assert.equal(claims(ok(await sure.refreshSession()).session.access_token).aal, "aal1"); assert.equal((await pgRows("select 1 from auth.mfa_factors")).length, 0);
});

test("a new second factor: Supabase knows it at that moment, the other devices enter again, and this one goes on, also with a session of before", async () => {
  const other = await enter(), b = browser(); ok(await b.refreshSession({ refresh_token: "tres" })); const f = ok(await b.mfa.enroll({ factorType: "totp", friendlyName: "ContrataCR", issuer: "ContrataCR" })); assert.match(f.totp.qr_code, /svg/); assert.ok(!JSON.stringify(sql("select * from factors")).includes(f.totp.secret));
  const code = () => app.codeAt(f.totp.secret, step()); supa.down = true; assert.ok((await b.mfa.challengeAndVerify({ factorId: f.id, code: await code() })).error); assert.equal(sql("select status from factors where user_id=?", ANA)[0].status, "unverified"); supa.down = false; leave(31_000);
  ok(await b.mfa.challengeAndVerify({ factorId: f.id, code: await code() })); assert.equal(claims((await sessionOf(b)).access_token).aal, "aal2"); assert.equal(ok(await b.getUser()).user.id, ANA); assert.ok((await other.getUser()).error);
  assert.deepEqual((await pgRows(`select secret,status::text from auth.mfa_factors where user_id='${ANA}'`))[0], { secret: f.totp.secret, status: "verified" }); assert.equal(claims((await sessionOf(await enter())).access_token).aal, "aal1");
});

test("somebody whose token was made before the second factor does not get its level from the session", async () => {
  const b = await enter("jefa@x.invalid"), before = (await sessionOf(b)).access_token; ok(await b.mfa.challengeAndVerify({ factorId: uid(21), code: await app.codeAt(SECRET, step()) }));
  assert.equal((await knock("/user", { method: "PUT", headers: { authorization: `Bearer ${before}` }, body: { password: "Clave robada 1" } })).status, 401);
});

const said = (key, body, nonce) => jwt(key, { iss: key === google ? "https://accounts.google.com" : "https://appleid.apple.com", aud: key === google ? "web-google" : "web-apple", exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000), email_verified: true, ...(nonce ? { nonce } : {}), ...body });
test("Google and Apple with what the provider signed: the same account, a new one, and never the one of somebody else", async () => {
  const go = async (provider, body, nonce = "n", b = browser()) => [await b.signInWithIdToken({ provider, token: await said(provider === "google" ? google : apple, body, nonce), nonce: "n" }), b];
  assert.equal(ok((await go("google", { sub: "g-3", email: "solo@x.invalid" }))[0]).user.id, SOLO); assert.equal(ok((await go("google", { sub: "g-3", email: "otro@x.invalid", aud: "ios-google" }))[0]).user.id, SOLO, "the number says who it is, also from the phone");
  assert.equal(ok((await go("google", { sub: "g-1", email: "ana@x.invalid", name: "Otro nombre" }))[0]).user.id, ANA); assert.equal(ok(await (await enter()).getUser()).user.user_metadata.full_name, "Ana"); assert.deepEqual(ok(await admin().getUserById(ANA)).user.app_metadata.providers, ["email", "google"]);
  const [n, b] = await go("apple", { sub: "a-9", email: "oculto@privaterelay.appleid.com", aud: "com.app" }); assert.equal((await pgRows(`select email from public.profiles where id='${ok(n).user.id}'`))[0].email, "oculto@privaterelay.appleid.com"); assert.equal(ok(await b.getUser()).user.app_metadata.provider, "apple");
  assert.equal(ok((await go("google", { sub: "g-5", email: "falta@x.invalid" }))[0]).user.id, PENDING); assert.equal(why(await browser().signInWithPassword({ email: "falta@x.invalid", password: PASS })), "invalid_credentials", "the password of whoever never confirmed goes");
  const both = await Promise.all([1, 2].map(() => go("google", { sub: "g-8", email: "a-la-vez@x.invalid" }))); assert.equal(new Set(both.map(([r]) => ok(r).user.id)).size, 1);
  for (const [body, nonce, no] of [[{ sub: "g-3", aud: "otra" }, "n", "bad_oauth_callback"], [{ sub: "g-3", iss: "https://x" }, "n", "bad_oauth_callback"], [{ sub: "g-3", exp: 5 }, "n", "bad_oauth_callback"], [{ sub: "g-3" }, "otro", "bad_oauth_callback"], [{ sub: "g-3" }, null, "bad_oauth_callback"], [{ sub: "g-6", email: "luis@x.invalid", email_verified: false }, "n", "email_exists"], [{ sub: "g-7" }, "n", "provider_email_needs_verification"], [{ sub: "g-9", email: "fuera@x.invalid" }, "n", "user_banned"]]) assert.equal(why((await go("google", body, nonce))[0]), no, JSON.stringify(body));
  assert.equal(why(await browser().signInWithIdToken({ provider: "google", token: await said(apple, { sub: "g-3" }), nonce: "n" })), "bad_oauth_callback");
  // Added to an account that is open: it stays in that one, and what is of another one cannot be taken.
  const luis = await enter("luis@x.invalid"), add = async (sub, email) => luis.linkIdentity({ provider: "google", token: await said(google, { sub, email }, "n"), nonce: "n" }); assert.equal(why(await add("g-3", "solo@x.invalid")), "identity_already_exists"); assert.equal(ok(await add("g-20", "ana@x.invalid")).user.id, LUIS); assert.equal(ok((await go("google", { sub: "g-20", email: "ana@x.invalid" }))[0]).user.id, LUIS);
});

test("going to the provider and back: only the browser that left can finish, once, and only at this site", async () => {
  const client = (b) => app.withAccountsDoor(b.client), leaveTo = async (b, provider, redirectTo = `${SITE}/auth/callback?next=%2Fes`) => new URL(ok(await asBrowser(() => client(b).auth.signInWithOAuth({ provider, options: { redirectTo, skipBrowserRedirect: true } }))).url);
  const b = browser(), first = await leaveTo(b, "google"); assert.equal(first.origin + first.pathname, `${SITE}/api/cuentas/v1/authorize`); const out = new URL((await fetch(first)).headers.get("location")); assert.equal(out.origin, "https://accounts.google.com"); assert.equal(out.searchParams.get("redirect_uri"), `${SITE}/api/cuentas/v1/callback`);
  codes.set("c1", await said(google, { sub: "g-3", email: "solo@x.invalid" }, out.searchParams.get("nonce"))); const back = (state, code = "c1") => fetch(`${SITE}/api/cuentas/v1/callback?code=${code}&state=${state}`).then((r) => new URL(r.headers.get("location")));
  const home = await back(out.searchParams.get("state")); assert.equal(home.origin + home.pathname + home.searchParams.get("next"), `${SITE}/auth/callback/es`); assert.equal((await back(out.searchParams.get("state"))).searchParams.get("error_code"), "bad_oauth_state");
  assert.equal(ok(await b.exchangeCodeForSession(home.searchParams.get("code"))).user.id, SOLO);
  // Somebody else who gets the address of the way back, with a verifier of their own.
  const c = browser(), o2 = new URL((await fetch(await leaveTo(c, "google"))).headers.get("location")); codes.set("c2", await said(google, { sub: "g-3", email: "solo@x.invalid" }, o2.searchParams.get("nonce"))); const h2 = (await back(o2.searchParams.get("state"), "c2")).searchParams.get("code"), thief = browser(); await leaveTo(thief, "google"); assert.equal(why(await thief.exchangeCodeForSession(h2)), "bad_code_verifier"); assert.equal(why(await c.exchangeCodeForSession(h2)), "flow_state_not_found");
  // What the provider signed for another trip.
  const o3 = new URL((await fetch(await leaveTo(browser(), "google"))).headers.get("location")); assert.equal((await back(o3.searchParams.get("state"), "c2")).searchParams.get("error_code"), "bad_oauth_callback");
  // Apple comes back with a form from its site, and its password is a note signed at that moment.
  const d = browser(), o4 = new URL((await fetch(await leaveTo(d, "apple", "https://malo.test/auth/callback"))).headers.get("location")); assert.equal(o4.searchParams.get("response_mode"), "form_post"); codes.set("c4", await said(apple, { sub: "a-1", email: "manzana@x.invalid" }, o4.searchParams.get("nonce")));
  const r = await app.route.POST(new Request(`${SITE}/api/cuentas/v1/callback`, { method: "POST", headers: { origin: "https://appleid.apple.com", "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ state: o4.searchParams.get("state"), code: "c4", user: JSON.stringify({ name: { firstName: "Man", lastName: "Zana" } }) }) })), h4 = new URL(r.headers.get("location")); assert.equal(h4.origin, SITE, "never to another site");
  assert.equal(ok(await d.exchangeCodeForSession(h4.searchParams.get("code"))).user.user_metadata.full_name, "Man Zana"); const note = claims(going.at(-1).client_secret); assert.deepEqual([note.iss, note.sub, note.aud], ["T", "web-apple", "https://appleid.apple.com"]);
  assert.equal((await fetch(`${SITE}/api/cuentas/v1/authorize?provider=google&redirect_to=${SITE}/auth/callback`)).status, 400, "without PKCE nobody leaves");
  // Adding it from an account that is open.
  const luis = await enter("luis@x.invalid"), o5 = new URL(ok(await luis.linkIdentity({ provider: "apple", options: { redirectTo: `${SITE}/auth/callback`, skipBrowserRedirect: true } })).url); codes.set("c5", await said(apple, { sub: "a-2", email: "x2@x.invalid" }, o5.searchParams.get("nonce"))); ok(await luis.exchangeCodeForSession((await back(o5.searchParams.get("state"), "c5")).searchParams.get("code"))); assert.equal(ok(await luis.getUser()).user.id, LUIS); assert.ok(ok(await luis.getUser()).user.identities.some((i) => i.id === "a-2"));
});

test("disabled, back again and deleted: on every device at that moment, and nobody else notices", async () => {
  const [a, luis] = [await enter(), await enter("luis@x.invalid")]; ok(await admin().updateUserById(ANA, { ban_duration: "876000h" })); assert.ok((await a.getUser()).error); assert.equal(why(await browser().signInWithPassword({ email: "ana@x.invalid", password: PASS })), "user_banned"); assert.equal(why(await browser().refreshSession({ refresh_token: "tres" })), "user_banned"); assert.ok((await pgRows(`select banned_until b from auth.users where id='${ANA}'`))[0].b);
  ok(await admin().updateUserById(ANA, { ban_duration: "none" })); await enter(); ok(await admin().deleteUser(ANA)); assert.equal(why(await browser().signInWithPassword({ email: "ana@x.invalid", password: PASS })), "invalid_credentials"); assert.equal(why(await admin().getUserById(ANA)), "user_not_found");
  for (const t of ["identities", "sessions", "factors", "codes"]) assert.equal(sql(`select 1 from ${t} where user_id=?`, ANA).length, 0, t); assert.equal((await pgRows(`select 1 from auth.users where id='${ANA}'`)).length, 0); assert.equal(ok(await luis.getUser()).user.id, LUIS); leave(61_000); ok(await browser().signUp({ email: "ana@x.invalid", password: "Clave nueva 1" }));
  // Deleted inside the database, as the site does it: it goes from here with the first thing that is sent.
  await pg.exec(`delete from auth.users where id='${LUIS}'`); ok(await luis.updateUser({ data: { x: 1 } })); assert.ok((await luis.getUser()).error); assert.equal(sql("select 1 from people where id=?", LUIS).length, 0);
});

test("one account never sees nor changes another, and from outside nobody administers", async () => {
  const luis = await enter("luis@x.invalid"), t = (await sessionOf(luis)).access_token, auth = { authorization: `Bearer ${t}` };
  for (const [path, method, body] of [[`/admin/users/${ANA}`, "GET"], ["/admin/users", "GET"], [`/admin/users/${ANA}`, "PUT", { password: "Clave robada 1" }], [`/admin/users/${ANA}`, "DELETE"], ["/admin/generate_link", "POST", { type: "recovery", email: "ana@x.invalid" }]]) for (const headers of [{}, auth, { authorization: `Bearer ${SERVICE}`, apikey: SERVICE }]) assert.equal((await knock(path, { method, headers, body })).status, 403, path);
  assert.equal((await app.route.GET(new Request(`${SITE}/api/cuentas/v1//admin/users`, { headers: { authorization: `Bearer ${SERVICE}` } }))).ok, false);
  for (const body of [{ app_metadata: { role: "admin" } }]) assert.equal((await knock("/user", { method: "PUT", headers: auth, body })).status, 403); ok(await luis.updateUser({ data: { full_name: "L", sub: ANA, id: ANA, role: "admin" } })); assert.equal(ok(await luis.getUser()).user.id, LUIS); assert.equal(claims(ok(await luis.refreshSession()).session.access_token).role, "authenticated");
  assert.equal((await knock(`/factors/${uid(21)}`, { method: "DELETE", headers: auth })).status, 404); assert.equal((await knock("/token?grant_type=password", { method: "POST", headers: { origin: "https://malo.test" }, body: { email: "ana@x.invalid", password: PASS } })).status, 403); assert.equal(ok(await admin().getUserById(ANA)).user.user_metadata.full_name, "Ana");
  const wrongKey = app.createClient(SUPA, "otra", { auth: { persistSession: false }, global: { fetch: app.accountsFetch() } }).auth.admin; assert.equal(why(await wrongKey.getUserById(ANA)), "not_admin");
  const list = ok(await admin().listUsers({ page: 1, perPage: 2 })); assert.deepEqual([list.users.length, list.total, list.nextPage], [2, 6, 2]);
});

test("the switch: with Supabase leading nothing is answered here, and with D1 down nobody is let in nor put out", async () => {
  const b = await enter(), s = await sessionOf(b); lead(0); assert.equal(why(await server(s).getUser()), "supabase_said_no"); assert.ok(supa.asked.includes("GET /auth/v1/user")); assert.equal((await knock("/user")).status, 421); assert.equal((await knock("/authorize?provider=google", { redirect: "manual" })).headers.get("location"), `${SUPA}/auth/v1/authorize?provider=google`);
  supa.asked = []; assert.equal(why(await b.signInWithPassword({ email: "ana@x.invalid", password: PASS })), "supabase_said_no", "the browser goes on to Supabase on its own"); assert.deepEqual(supa.asked, ["POST /auth/v1/token"]); lead(1); assert.equal(ok(await server(s).getUser()).user.id, ANA); leave(30_001);
  db.down = true; const r = await server(s).getUser(); assert.deepEqual([r.error.name, r.error.status], ["AuthRetryableFetchError", 503]); assert.equal((await browser().signInWithPassword({ email: "ana@x.invalid", password: PASS })).error.status, 503); db.down = false; assert.equal(ok(await server(s).getUser()).user.id, ANA);
  process.env.ACCOUNTS_D1 = "0"; supa.asked = []; await server(s).getUser(); assert.deepEqual(supa.asked, ["GET /auth/v1/user"]); assert.equal((await knock("/user")).status, 404); process.env.ACCOUNTS_D1 = "1";
});

test("Supabase has everything to go back: password, sessions and their keys; an old copy never covers a new one; and it can be brought again", async () => {
  supa.down = true; const b = await enter(); ok(await b.updateUser({ password: "Clave cambiada 1", data: { full_name: "Ana B" } })); supa.down = false; assert.equal(await minute(), "done"); assert.equal(sql("select 1 from person_changes where done<v").length, 0);
  const s = ok(await b.refreshSession()).session, [u] = await pgRows(`select encrypted_password p,raw_user_meta_data->>'full_name' n from auth.users where id='${ANA}'`); assert.ok(app.bcrypt.compareSync("Clave cambiada 1", u.p)); assert.equal(u.n, "Ana B");
  assert.deepEqual(await pgRows(`select r.token,r.parent is not null p from auth.refresh_tokens r join auth.sessions s on s.id=r.session_id where s.user_id='${ANA}' and not r.revoked`), [{ token: s.refresh_token, p: true }]);
  await pg.exec("update auth.users set banned_until=null"); assert.equal((await pg.query("select public.accounts_apply($1::jsonb) a", [JSON.stringify({ id: ANA, v: 1, person: null })])).rows[0].a, "old"); assert.equal(sql("select v from account_state where k='leads'")[0].v, "1"); ask(); assert.equal(await minute(), "done"); assert.equal(sql("select 1 from people where id=?", ANA).length, 1, "while D1 leads nothing is brought");
  // Back to Supabase, and later here again: the same session goes on.
  lead(0); assert.equal(await minute(), "brought"); assert.deepEqual(JSON.parse(sql("select v from account_state where k='last'")[0].v).different, []); lead(1); const again = ok(await browser().refreshSession({ refresh_token: s.refresh_token })).session; assert.equal(claims(again.access_token).session_id, claims(s.access_token).session_id);
});

test("the doors of 945 are closed until somebody opens them with SQL, and only the server may call", async () => {
  await pg.exec("update public.accounts_door set until='-infinity'"); await assert.rejects(pg.query("select public.accounts_export()"), /closed/); await assert.rejects(pg.query("select public.accounts_apply('{\"id\":\"00000001-0000-4000-8000-000000000000\",\"v\":9}')"), /closed/);
  for (const role of ["anon", "authenticated"]) for (const f of ["accounts_export()", "accounts_apply(jsonb)"]) assert.equal((await pgRows(`select has_function_privilege('${role}','public.${f}','execute') x`))[0].x, false); assert.equal((await pgRows("select has_table_privilege('service_role','public.accounts_door','update') x"))[0].x, false);
  await pg.exec("update public.accounts_door set until='infinity'"); assert.deepEqual((await pgRows("select public.accounts_export() j"))[0].j, (await pg.query(app.SOURCE_SQL)).rows[0].j);
  const undo = new PGlite(); await undo.exec("create role anon;create role authenticated;create role service_role;create schema auth;create type auth.aal_level as enum('aal1');" + ["users", "identities", "sessions", "refresh_tokens", "mfa_factors", "mfa_amr_claims"].map((t) => `create table auth.${t}(id int);`).join("")); await undo.exec(readFileSync("supabase/migrations/945_accounts_from_d1.sql", "utf8")); await undo.exec(readFileSync("docs/infra/rollback/945_accounts_from_d1.sql", "utf8")); assert.equal((await undo.query("select 1 from pg_class where relname like 'accounts_%' and relkind='r'")).rows.length, 0); await undo.close();
});

test("what no longer serves is deleted, and what is still waiting for Supabase is not", async () => {
  const b = await enter(); ok(await browser().signInWithOtp({ email: "luis@x.invalid" })); await b.signOut({ scope: "local" }); leave(31 * 86_400_000); await minute(); assert.deepEqual(["attempts", "codes"].map((t) => sql(`select 1 from ${t}`).length), [0, 0]); assert.equal(sql("select 1 from sessions where ended_at is not null").length, 0);
});

test("the letters say nothing that somebody wrote as if it were the page", () => {
  const { html } = app.letterHtml({ kind: "email_change", code: "123456", link: "ab", from: "<b>x</b>@x.invalid", next: "\"><script>" }, SITE); assert.ok(!html.includes("<script>") && !html.includes("<b>x")); assert.ok(html.includes(`${SITE}/auth/callback?token_hash=ab`)); assert.ok(!html.includes("123456")); assert.ok(!app.letterHtml({ kind: "signup", code: "123456", link: "ab" }, SITE).html.includes("token_hash"));
});

test("every client of Supabase is made with the door, and nobody asks the accounts on their own", () => {
  const files = globSync("src/**/*.{ts,tsx}").filter((f) => !f.startsWith("src/lib/cuentas/")); let made = 0;
  for (const f of files) {
    const code = readFileSync(f, "utf8"), n = /import\s*\{[^}]*\b(createClient|createServerClient|createBrowserClient)\b[^}]*\}\s*from\s*["']@supabase\/(?:ssr|supabase-js)["']/.exec(code)?.[1];
    if (n) { const calls = code.split(new RegExp(`(?<!function )\\b${n}\\(\\s*(?!\\))`)).length - 1, doors = code.split("accountsFetch(").length - 1; assert.ok(calls > 0 && doors >= calls, `${f}: ${calls} clients and ${doors} doors`); made += calls; }
    // The door of the server does not carry the letters (entorno.ts): only the route sends them.
    if (/auth\.(signUp|resend|signInWithOtp|resetPasswordForEmail)\(|mfa\.enroll\(/.test(code)) assert.match(code, /^["']use client["']/m, `${f} asks for a letter from the server`);
    if (/fetch\([^)]*\/auth\/v1/.test(code)) assert.fail(`${f} asks the accounts on its own`);
  }
  assert.ok(made >= 10, String(made));
});

test("no key, code, token nor e-mail was written in the logs", () => { const all = logs.join("\n"); assert.ok(logs.some((l) => l.startsWith("[cuentas]"))); assert.doesNotMatch(all, /x\.invalid|eyJ|\b\d{6}\b|\$2[aby]\$|service-role-key|203\.0\.113/); });
