// Rehearsal of moving the accounts (docs/infra/cuentas-d1.md), only on this computer:
//   node scripts/cuentas/ensayo.mjs --bcrypt=<folder with bcryptjs> [--people=300]
// Its own accounts server, Postgres and PostgREST in Docker (names `cuentas-ensayo-*`, ports 55990 to 55993), made for this run and
// deleted at the end, and a local D1. Everybody in it is invented. There is no mail server and it takes no address: it cannot touch a real database.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const root = resolve(import.meta.dirname, "../.."), PEOPLE = Number(arg("people") ?? 300);
if (!arg("bcrypt")) { console.error("--bcrypt=<folder with bcryptjs>"); process.exit(2); }
const bcrypt = (await import(pathToFileURL(join(resolve(arg("bcrypt")), "index.js")))).default;
const NAMES = ["db", "auth", "rest"].map((n) => `cuentas-ensayo-${n}`), NET = "cuentas-ensayo", AUTH = "http://127.0.0.1:55992", REST = "http://127.0.0.1:55993", ISSUER = `${AUTH}/auth/v1`;
const docker = (args, input) => execFileSync("docker", args, { encoding: "utf8", input, maxBuffer: 2 ** 28, stdio: ["pipe", "pipe", "pipe"] }).trim();
const quiet = (f) => { try { return f(); } catch { return null; } };
const down = () => { for (const n of NAMES) quiet(() => docker(["rm", "-f", "-v", n])); quiet(() => docker(["network", "rm", NET])); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f) => { for (let i = 0; i < 80; i++) { try { if (await f()) return; } catch { /* not yet */ } await pause(500); } throw new Error("did not start"); };
const sql = (q) => docker(["exec", "-i", NAMES[0], "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"], q);
const step = (what, detail = "") => console.log(`ok  ${what}${detail ? ` · ${detail}` : ""}`);

const signing = () => ({ ...generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" }), alg: "ES256", use: "sig", kid: randomUUID(), key_ops: ["sign", "verify"] });
const open = ({ kty, crv, x, y, alg, use, kid }) => ({ kty, crv, x, y, alg, use, kid, key_ops: ["verify"] });
const theirs = signing(), ours = signing(), strange = signing();

// A provider of accounts that says whatever the code tells it.
const provider = createServer((q, r) => { let body = ""; q.on("data", (c) => { body += c; }); q.on("end", () => { r.setHeader("content-type", "application/json"); r.end(q.url.endsWith("/token") ? JSON.stringify({ access_token: new URLSearchParams(body).get("code"), token_type: "bearer", expires_in: 60 }) : Buffer.from(q.headers.authorization.slice(7), "base64url").toString()); }); });
const folder = mkdtempSync(join(tmpdir(), "cuentas-ensayo-"));
let mf;
async function run() {
  await build({ stdin: { contents: ["traer", "llaves", "entrar", "pase", "proveedor"].map((f) => `export * from './src/lib/cuentas/${f}';`).join(""), resolveDir: root, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: join(folder, "app.mjs"), logLevel: "error" });
  const app = await import(pathToFileURL(join(folder, "app.mjs")));

  // ── Start ──
  down(); docker(["network", "create", NET]); await new Promise((r) => provider.listen(55990, "0.0.0.0", r));
  docker(["run", "-d", "--name", NAMES[0], "--network", NET, "-e", "POSTGRES_PASSWORD=ensayo", "--memory", "500m", "postgres:17"]);
  await until(() => docker(["exec", NAMES[0], "psql", "-U", "postgres", "-h", "127.0.0.1", "-Atc", "select 1"]) === "1");
  sql(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create role authenticator login noinherit password 'ensayo';grant anon,authenticated,service_role to authenticator;
   create role supabase_auth_admin login superuser password 'ensayo';alter role supabase_auth_admin set search_path=auth;create schema auth authorization supabase_auth_admin;grant usage on schema auth to anon,authenticated,service_role;`);
  const env = (o) => Object.entries(o).flatMap(([k, v]) => ["-e", `${k}=${v}`]);
  const accounts = async (confirm) => { quiet(() => docker(["rm", "-f", NAMES[1]])); docker(["run", "-d", "--name", NAMES[1], "--network", NET, "--add-host", "host.docker.internal:host-gateway", "-p", "127.0.0.1:55992:9999", "--memory", "200m", ...env({
    GOTRUE_API_HOST: "0.0.0.0", GOTRUE_API_PORT: "9999", API_EXTERNAL_URL: AUTH, GOTRUE_DB_DRIVER: "postgres", GOTRUE_DB_DATABASE_URL: `postgres://supabase_auth_admin:ensayo@${NAMES[0]}:5432/postgres`, GOTRUE_SITE_URL: "http://127.0.0.1:55990",
    GOTRUE_JWT_SECRET: "ensayo-local-ensayo-local-ensayo-local", GOTRUE_JWT_KEYS: JSON.stringify([theirs]), GOTRUE_JWT_ISSUER: ISSUER, GOTRUE_JWT_AUD: "authenticated", GOTRUE_JWT_ADMIN_ROLES: "service_role", GOTRUE_JWT_DEFAULT_GROUP_NAME: "authenticated", GOTRUE_JWT_EXP: "3600",
    GOTRUE_DISABLE_SIGNUP: "false", GOTRUE_EXTERNAL_EMAIL_ENABLED: "true", GOTRUE_MAILER_AUTOCONFIRM: String(!confirm), GOTRUE_MFA_TOTP_ENROLL_ENABLED: "true", GOTRUE_MFA_TOTP_VERIFY_ENABLED: "true", GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED: "true", GOTRUE_SECURITY_REFRESH_TOKEN_REUSE_INTERVAL: "1",
    GOTRUE_EXTERNAL_KEYCLOAK_ENABLED: "true", GOTRUE_EXTERNAL_KEYCLOAK_CLIENT_ID: "x", GOTRUE_EXTERNAL_KEYCLOAK_SECRET: "x", GOTRUE_EXTERNAL_KEYCLOAK_REDIRECT_URI: `${AUTH}/callback`, GOTRUE_EXTERNAL_KEYCLOAK_URL: "http://host.docker.internal:55990",
  }), "public.ecr.aws/supabase/gotrue:v2.199.0"]); await until(async () => (await fetch(`${AUTH}/health`)).ok); };
  await accounts(false);
  const migration = (n) => readFileSync(join(root, "supabase/migrations", readdirSync(join(root, "supabase/migrations")).find((f) => f.startsWith(`${n}_`))), "utf8");
  // The real rule of the second factor (247 and 253), over a table with the usual permission.
  sql(`create or replace function auth.uid() returns uuid language sql stable as $$select (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid$$;create or replace function auth.jwt() returns jsonb language sql stable as $$select current_setting('request.jwt.claims',true)::jsonb$$;
   create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,role text default 'client',is_disabled boolean default false);create table public.notes(owner uuid references auth.users(id) on delete cascade,t text);
   alter table notes enable row level security;create policy mine on notes for all to authenticated using(owner=auth.uid()) with check(owner=auth.uid());grant select,insert on notes to authenticated;grant select on profiles to service_role;
   ${migration("247")};${migration("253")}`);
  docker(["run", "-d", "--name", NAMES[2], "--network", NET, "-p", "127.0.0.1:55993:3000", "--memory", "200m", ...env({ PGRST_DB_URI: `postgres://authenticator:ensayo@${NAMES[0]}:5432/postgres`, PGRST_DB_SCHEMAS: "public", PGRST_DB_ANON_ROLE: "anon", PGRST_JWT_SECRET: JSON.stringify({ keys: [open(theirs), open(ours)] }) }), "public.ecr.aws/supabase/postgrest:v16.7"]);
  await until(async () => (await fetch(`${REST}/`)).status < 500);

  const ask = async (path, body, token, method = "POST") => { const r = await fetch(AUTH + path, { method, redirect: "manual", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, to: r.headers.get("location"), ...(await r.json().catch(() => ({}))) }; };
  const pass = (p, k = ours) => app.passFor(p, k, ISSUER), claims = (t) => JSON.parse(Buffer.from(t.split(".")[1], "base64url"));
  const service = async () => { const part = (v) => Buffer.from(JSON.stringify(v)).toString("base64url"), b = `${part({ alg: "ES256", typ: "JWT", kid: theirs.kid })}.${part({ role: "service_role", iss: ISSUER, aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3000 })}`; const k = await crypto.subtle.importKey("jwk", theirs, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]); return `${b}.${Buffer.from(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, Buffer.from(b))).toString("base64url")}`; };
  const boss = await service(), admin = (path, body, method) => ask(`/admin${path}`, body, boss, method);
  const enter = (email, password) => ask("/token?grant_type=password", { email, password }), renew = (t) => ask("/token?grant_type=refresh_token", { refresh_token: t });

  // ── The people ──
  const mail = (n) => `persona${n}@ensayo.invalid`, word = (n) => `Clave de ñ ${n} 🙂`;
  const signup = async (n) => { const r = await ask("/signup", { email: n % 2 ? mail(n) : mail(n).toUpperCase(), password: word(n), data: { full_name: `Persona "${n}" ñ`, role: n % 3 ? "client" : "professional" } }); assert.equal(r.status, 200, JSON.stringify(r)); return r; };
  const web = {}; for (let n = 1; n <= 12; n++) web[n] = await signup(n);
  const HASHES = ["$2a$", "$2b$", "$2y$"].flatMap((v) => [4, 10, 12].map((c) => bcrypt.hashSync(word("todas"), c).replace("$2b$", v)));
  for (let n = 100; n < 100 + PEOPLE; n++) { const r = await admin("/users", { email: mail(n), password_hash: HASHES[n % HASHES.length], email_confirm: n % 10 !== 0, user_metadata: { full_name: `P ${n}` } }); assert.equal(r.status, 200, JSON.stringify(r)); }
  const enroll = async (t) => { const f = await ask("/factors", { factor_type: "totp", friendly_name: "x" }, t), c = await ask(`/factors/${f.id}/challenge`, {}, t); const v = await ask(`/factors/${f.id}/verify`, { challenge_id: c.id, code: await app.codeAt(f.totp.secret, Math.floor(Date.now() / 30000)) }, t); assert.equal(v.status, 200, JSON.stringify(v)); return { ...v, secret: f.totp.secret, factor: f.id }; };
  web[1] = await enroll(web[1].access_token); web[2] = await enroll(web[2].access_token); web["2b"] = await enter(mail(2), word(2));
  const first = web[3].refresh_token; web["3a"] = await renew(first); web["3b"] = await renew(web["3a"].refresh_token); web[3] = web["3b"];
  await ask("/logout?scope=local", {}, web[4].access_token); await admin(`/users/${web[5].user.id}`, { ban_duration: "876000h" }, "PUT");
  // Through a provider: authorize, and back with what it says of the person.
  const social = async (who) => { const go = await ask("/authorize?provider=keycloak&redirect_to=http://127.0.0.1:55990", null, null, "GET"), state = new URL(go.to).searchParams.get("state"); const back = await ask(`/callback?code=${Buffer.from(JSON.stringify(who)).toString("base64url")}&state=${encodeURIComponent(state)}`, null, null, "GET"); const at = new URL(back.to), got = new URLSearchParams(at.hash.slice(1) || at.search); return got.get("access_token") ? { person: claims(got.get("access_token")).sub, refresh_token: got.get("refresh_token") } : { error: got.get("error_code") ?? got.get("error") ?? "?" }; };
  const S = (sub, email, email_verified = true) => ({ sub, email, email_verified, name: "Social" });
  web.social = await social(S("g-1", "social1@ensayo.invalid")); assert.ok(web.social.person, JSON.stringify(web.social));
  step("personas inventadas en un servidor de cuentas de verdad", `${sql("select count(*) from auth.users")} cuentas, ${sql("select count(*) from auth.sessions")} sesiones, ${sql("select count(*) from auth.mfa_factors")} con segundo factor`);

  // ── Bringing them ──
  mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "x", modules: true, script: "export default{fetch(){return new Response()}}", compatibilityDate: "2026-07-29", d1Databases: { D: "cuentas-ensayo" } }] }));
  const db = await mf.getD1Database("D", "x"), dir = join(root, "cloudflare/d1/cuentas/migrations"); for (const f of readdirSync(dir).sort()) for (const s of readFileSync(join(dir, f), "utf8").replace(/^--.*$/gm, "").replace(/ --.*$/gm, "").split(/;\s*\n(?=\s*(?:create|alter|insert|update|drop|$))/i).filter((x) => x.trim())) await db.prepare(s).run();
  const keys = await app.openKeys("pimienta de ensayo de treinta y dos o más", app.base64Url(crypto.getRandomValues(new Uint8Array(32))));
  const read = async () => app.toKeep(JSON.parse(sql(app.SOURCE_SQL)), keys), bring = async () => { const all = await read(); assert.equal(await app.bring(db, all), true); assert.deepEqual(await app.compare(db, all, keys), []); return all; };
  const review = JSON.parse(sql(app.REVIEW_SQL)); assert.deepEqual(Object.entries(review).filter(([k, n]) => n && k !== "sin_confirmar"), [["otro_proveedor", 1]], JSON.stringify(review)); step("revisión previa: solo aparece el proveedor inventado", `${review.sin_confirmar} sin confirmar, que se conservan`);
  const cut = await read(); let calls = 0;
  for (let at = 1; at < 40; at++) { calls = 0; const broken = { prepare: (q) => { const wrap = (s) => ({ bind: (...v) => wrap(s.bind(...v)), all: () => s.all(), run: () => { if (++calls === at) throw new Error("cut"); return s.run(); } }); return wrap(db.prepare(q)); }, batch: (l) => db.batch(l) }; broken.batch = async () => { if (++calls === at) throw new Error("cut"); return [{ results: [{ leads: "0", v: "1" }] }]; }; if (await app.bring(broken, cut).then(() => true, () => false)) break; }
  const t0 = performance.now(), all = await bring(); step("traídas, comparadas en los dos sentidos: 0 diferencias", `${Object.entries(all).map(([t, r]) => `${t} ${r.length}`).join(", ")}; ${Math.round(performance.now() - t0)} ms, después de ${calls} cortes`);
  // Between the first run and the night, everything goes on moving.
  await ask("/user", { password: "Cambiada mientras tanto 1" }, web[6].access_token, "PUT"); await admin(`/users/${web[7].user.id}`, null, "DELETE"); await admin(`/users/${web[8].user.id}`, { email: mail(7), email_confirm: true }, "PUT"); web[9] = await renew(web[9].refresh_token); await ask("/logout?scope=global", {}, web[10].access_token); web[20] = await signup(20);
  await bring(); step("con cambios de clave, correo, sesiones y bajas en medio, traer otra vez: 0 diferencias");
  assert.equal(await app.personOf(db, keys, "x"), null); await db.prepare("update account_state set v='1' where k='leads' and exists(select 1 from account_state where k='complete' and v='1')").run(); assert.equal(await app.bring(db, all), false); step("con D1 al mando, traer ya no escribe");

  // ── Every way in, against the server of today ──
  const matches = async (a, b) => bcrypt.compareSync(a, b.replace(/^\$2y\$/, "$2b$"));
  const tries = []; for (let n = 1; n <= 20; n++) if (n < 13 || n === 20) tries.push([mail(n), word(n)], [mail(n), "otra"]); tries.push([mail(6), "Cambiada mientras tanto 1"], [mail(7), word(8)], [` ${mail(1)}`.trim().toUpperCase(), word(1)], ["social1@ensayo.invalid", ""], ["social1@ensayo.invalid", "algo"], ["nadie@ensayo.invalid", "algo"]); for (let n = 100; n < 100 + Math.min(PEOPLE, 60); n++) tries.push([mail(n), word("todas")], [mail(n), word("todas") + "x"]);
  const said = {}; for (const [email, plain] of tries) { const a = await enter(email, plain), b = await app.byPassword(db, email, plain, matches), was = a.access_token ? claims(a.access_token).sub : a.error_code, is = b.person ?? b.refused; if (was !== "validation_failed" || plain) assert.equal(is, was, `${email} ${plain}`); said[a.access_token ? "entra" : was] = (said[a.access_token ? "entra" : was] ?? 0) + 1; }
  step("correo y clave: la misma respuesta que el servidor de hoy", JSON.stringify(said));
  for (const [n, s] of Object.entries(web)) {
    if ([4, 5, 7, 10, 6, 8].includes(Number(n)) || !s.refresh_token) continue;
    const key = await app.adopt(db, keys, s.refresh_token), p = key && await app.personOf(db, keys, key); assert.ok(p, `session ${n}`); assert.equal(await app.adopt(db, keys, s.refresh_token), key); const c = s.access_token && claims(s.access_token);
    if (c) assert.deepEqual([p.id, p.email, p.session, p.aal, p.amr, p.app_meta, p.user_meta], [c.sub, c.email, c.session_id, c.aal, c.amr, c.app_metadata, c.user_metadata], n); s.key = key; s.p = p;
  }
  assert.equal(await app.adopt(db, keys, web["3a"].refresh_token), web[3].key); assert.equal(await app.adopt(db, keys, first), null); assert.equal((await renew(first)).status, 400);
  for (const n of [4, 5, 7, 10]) assert.equal(await app.adopt(db, keys, web[n].refresh_token), null, `closed ${n}`); assert.equal(web[1].p.aal, "aal2"); assert.equal(web["2b"].p.pending, true);
  step("las sesiones vigentes siguen sin volver a entrar, con su nivel; las cerradas, bloqueadas o borradas, no");
  { const now = Date.now(), code = await app.codeAt(web[2].secret, Math.floor(now / 30000)); assert.equal(await app.passSecondFactor(db, keys, web["2b"].key, "000000"), false); assert.deepEqual((await Promise.all([1, 2].map(() => app.passSecondFactor(db, keys, web["2b"].key, code, now)))).sort(), [false, true]); web["2b"].p = await app.personOf(db, keys, web["2b"].key); assert.equal(web["2b"].p.aal, "aal2"); const c = await ask(`/factors/${web[2].factor}/challenge`, {}, web["2b"].access_token), v = await ask(`/factors/${web[2].factor}/verify`, { challenge_id: c.id, code: await app.codeAt(web[2].secret, Math.floor(Date.now() / 30000)) }, web["2b"].access_token); assert.equal(v.status, 200); step("segundo factor: el mismo teléfono da el código que aceptan los dos; una sola vez con dos a la vez"); }
  // Google and Apple go through the same decision; here a provider that can be asked for anything. With e-mails that must be confirmed:
  // without that setting the server of today joins accounts by an e-mail that nobody confirmed.
  await accounts(true);
  { const cases = [["ya conocido", S("g-1", "social1@ensayo.invalid")], ["conocido con otro correo", S("g-1", "otro@ensayo.invalid")], ["mismo correo confirmado", S("g-2", mail(11))], ["correo sin confirmar en la cuenta", S("g-3", mail(110))], ["cuenta bloqueada", S("g-5", mail(5))], ["correo que el proveedor no confirma", S("g-6", mail(12), false)], ["nadie", S("g-7", "nuevo@ensayo.invalid")]], out = [];
    for (const [name, c] of cases) { const before = sql("select coalesce(json_object_agg(email,id),'{}') from auth.users where email is not null"), mine = await app.whoseAccount(db, "keycloak", { sub: c.sub, email: c.email, verified: c.email_verified }), a = await social(c), ids = Object.values(JSON.parse(before)); out.push([name, mine.person ? "cuenta" : mine.how, a.person ? (ids.includes(a.person) ? "cuenta" : "new") : `refused ${a.error}`]); if (mine.person || (a.person && ids.includes(a.person))) assert.equal(mine.person, a.person, name); else assert.equal(mine.how === "new", !!a.person, `${name} ${JSON.stringify([mine, a])}`); }
    // Whoever signed up first with an e-mail that was not theirs is left outside.
    assert.equal((await app.whoseAccount(db, "keycloak", { sub: "g-9", email: mail(120), verified: true })).how, "claim"); assert.equal((await enter(mail(110), word("todas"))).error_code, "invalid_credentials"); assert.equal((await enter(mail(120), word("todas"))).error_code, "email_not_confirmed");
    step("de quién es una cuenta que llega por un proveedor: igual que hoy", out.map((o) => o.join(" → ")).join("; ")); }

  // ── Supabase still has the data: the pass that the Worker makes ──
  const rest = async (token, init) => { const r = await fetch(`${REST}/notes`, { ...init, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json", prefer: "return=representation" } }); return [r.status, await r.json().catch(() => null)]; };
  const mine = await pass(web[11].p), write = (t, owner) => rest(t, { method: "POST", body: JSON.stringify({ owner, t: "x" }) }); assert.equal((await write(mine, web[11].p.id))[0], 201); assert.equal((await write(mine, web[12].p.id))[0], 403); assert.equal((await rest(mine))[1].length, 1); assert.equal((await rest(await pass(web[12].p)))[1].length, 0); assert.equal((await rest(web[11].access_token))[1].length, 1);
  assert.equal((await rest(await pass(web[11].p, strange)))[0], 401); assert.equal((await rest(await pass(web[1].p)))[0], 200);
  // With the factor only in D1, Supabase alone would let a session without it pass: that is why the Worker does not make that pass.
  const half = { ...web["2b"].p, aal: "aal1", pending: true }; assert.equal(await pass(half), null); assert.equal((await rest(await pass({ ...half, pending: false })))[0], 403); sql(`delete from auth.mfa_factors where user_id='${half.id}'`); assert.equal((await rest(await pass({ ...half, pending: false })))[0], 200);
  step("el pase del Worker sirve con las reglas reales de la base, y otra cuenta u otra llave no pasan");

  // ── Going back ──
  assert.equal((await renew(web[12].refresh_token)).status, 200); const id = randomUUID(), hash = bcrypt.hashSync("Nueva después 1", 10); assert.equal((await admin("/users", { id, email: "despues@ensayo.invalid", password_hash: hash, email_confirm: true })).id, id); assert.ok((await enter("despues@ensayo.invalid", "Nueva después 1")).access_token);
  const other = bcrypt.hashSync("Cambiada después 1", 10), put = await admin(`/users/${id}`, { password_hash: other }, "PUT"); assert.equal(put.status, 200); assert.equal((await enter("despues@ensayo.invalid", "Cambiada después 1")).status, 400); sql(`update auth.users set encrypted_password='${other}' where id='${id}'`); assert.ok((await enter("despues@ensayo.invalid", "Cambiada después 1")).access_token);
  const [ended] = await app.endSessions(db, keys, web[11].key, "this"); assert.equal(await app.personOf(db, keys, web[11].key), null); sql(`delete from auth.sessions where id='${ended}'`); assert.equal((await renew(web[11].refresh_token)).status, 400);
  step("regreso: la sesión anterior sigue sirviendo en Supabase; cuenta nueva por su API, clave cambiada y sesión cerrada solo por SQL");
}
const stop = () => { down(); provider.close(); rmSync(folder, { recursive: true, force: true }); };
process.on("SIGINT", () => { stop(); process.exit(130); });
try { await run(); console.log("Ensayo completo."); } catch (e) { console.error("FALLA", e); process.exitCode = 1; } finally { await mf?.dispose(); stop(); }
