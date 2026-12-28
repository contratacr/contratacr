// Rehearsal of the accounts working from D1 and of going back (docs/infra/cuentas-d1.md, section 12), only on this computer:
//   node scripts/cuentas/ensayo-vivo.mjs [--from=supabase_db_contratacr-local] [--packages=<folder with bcryptjs, if it is not installed>]
// The local stack is only read, once, with pg_dump. Everything else is made for this run and deleted at the end: a Postgres with the real tables, triggers and rules, the accounts server of Supabase and a
// PostgREST in Docker (names `cuentas-vivo-*`, ports 55970 and 55971) and a local D1 (workerd). The people it uses are invented. It takes no address, no key and no env file: it cannot reach a hosted database.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

const arg = (k, or) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? or;
const root = resolve(import.meta.dirname, "../.."), FROM = arg("from", "supabase_db_contratacr-local"), [DB, AUTH_NAME, REST_NAME] = ["db", "auth", "rest"].map((n) => `cuentas-vivo-${n}`), NET = "cuentas-vivo", AUTH = "http://127.0.0.1:55970", REST = "http://127.0.0.1:55971";
if (!/^[a-zA-Z0-9_.-]+$/.test(FROM) || FROM === DB) throw new Error("--from: the container of a local Postgres");
const SUPA = "https://ensayo.supabase.co", SITE = "https://ensayo.invalid"; // Names only: `fetch` below sends the first to Docker and the second to the route, and refuses any other.
const docker = (args, input) => execFileSync("docker", args, { encoding: "utf8", input, maxBuffer: 2 ** 29, stdio: ["pipe", "pipe", "pipe"] }).trim(), quiet = (f) => { try { return f(); } catch { return null; } };
const down = () => { for (const n of [REST_NAME, AUTH_NAME, DB]) quiet(() => docker(["rm", "-f", "-v", n])); quiet(() => docker(["network", "rm", NET])); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f) => { for (let i = 0; i < 120; i++) { try { if (await f()) return; } catch { /* not yet */ } await pause(500); } throw new Error("did not start"); };
const sql = (q, user = "supabase_admin") => docker(["exec", "-i", "-e", "PGPASSWORD=ensayo", DB, "psql", "-X", "-U", user, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"], q);
const step = (what, detail = "") => console.log(`ok  ${what}${detail ? ` · ${detail}` : ""}`);
const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url"), claims = (t) => JSON.parse(Buffer.from(t.split(".")[1], "base64url"));
const key = { ...generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" }), alg: "ES256", use: "sig", kid: randomUUID(), key_ops: ["sign", "verify"] }, { d: _d, ...open } = key;
const signed = async (body) => { const t = `${b64({ alg: "ES256", typ: "JWT", kid: key.kid })}.${b64(body)}`, k = await crypto.subtle.importKey("jwk", key, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]); return `${t}.${Buffer.from(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, Buffer.from(t))).toString("base64url")}`; };
const folder = mkdtempSync(join(tmpdir(), "cuentas-vivo-")), real = globalThis.fetch; let mf;

async function run() {
  const at = Math.floor(Date.now() / 1000), SERVICE = await signed({ role: "service_role", iss: `${SUPA}/auth/v1`, aud: "authenticated", iat: at, exp: at + 7200 }), ANON = await signed({ role: "anon", iss: `${SUPA}/auth/v1`, iat: at, exp: at + 7200 });
  // ── Start ──
  down(); docker(["network", "create", NET]); docker(["run", "-d", "--name", DB, "--network", NET, "--memory", "3g", "-e", "POSTGRES_PASSWORD=ensayo", "public.ecr.aws/supabase/postgres:15.8.1.085"]);
  await until(() => docker(["exec", "-e", "PGPASSWORD=ensayo", DB, "psql", "-U", "supabase_admin", "-h", "127.0.0.1", "-d", "postgres", "-Atc", "select 1"]) === "1"); await pause(3_000);
  sql("drop schema if exists auth,storage,graphql_public,realtime,supabase_functions cascade;do $$ declare r text;begin foreach r in array array['supabase_realtime_admin','supabase_functions_admin'] loop if to_regrole(r) is null then execute 'create role '||r;end if;end loop;end $$");
  execFileSync("bash", ["-c", `docker exec ${FROM} pg_dump -U postgres -Fc postgres | docker exec -i -e PGPASSWORD=ensayo ${DB} pg_restore -U supabase_admin -d postgres --clean --if-exists >/dev/null 2>&1; test "\${PIPESTATUS[0]}" = 0`]);
  sql("alter role authenticator with login password 'ensayo';alter role supabase_auth_admin with login password 'ensayo'");
  const env = (o) => Object.entries(o).flatMap(([k, v]) => ["-e", `${k}=${v}`]);
  docker(["run", "-d", "--name", AUTH_NAME, "--network", NET, "-p", "127.0.0.1:55970:9999", "--memory", "200m", ...env({ GOTRUE_API_HOST: "0.0.0.0", GOTRUE_API_PORT: "9999", API_EXTERNAL_URL: AUTH, GOTRUE_DB_DRIVER: "postgres", GOTRUE_DB_DATABASE_URL: `postgres://supabase_auth_admin:ensayo@${DB}:5432/postgres`, GOTRUE_SITE_URL: SITE,
    GOTRUE_JWT_SECRET: "ensayo-local-ensayo-local-ensayo-local", GOTRUE_JWT_KEYS: JSON.stringify([key]), GOTRUE_JWT_ISSUER: `${SUPA}/auth/v1`, GOTRUE_JWT_AUD: "authenticated", GOTRUE_JWT_ADMIN_ROLES: "service_role", GOTRUE_JWT_DEFAULT_GROUP_NAME: "authenticated", GOTRUE_JWT_EXP: "3600",
    GOTRUE_EXTERNAL_EMAIL_ENABLED: "true", GOTRUE_MFA_TOTP_ENROLL_ENABLED: "true", GOTRUE_MFA_TOTP_VERIFY_ENABLED: "true", GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED: "true", GOTRUE_SECURITY_REFRESH_TOKEN_REUSE_INTERVAL: "10" }), "public.ecr.aws/supabase/gotrue:v2.199.0"]);
  await until(async () => (await real(`${AUTH}/health`)).ok);
  for (const f of readdirSync(join(root, "supabase/migrations")).filter((f) => f.startsWith("945_"))) sql(readFileSync(join(root, "supabase/migrations", f), "utf8"), "postgres");
  docker(["run", "-d", "--name", REST_NAME, "--network", NET, "-p", "127.0.0.1:55971:3000", "--memory", "300m", ...env({ PGRST_DB_URI: `postgres://authenticator:ensayo@${DB}:5432/postgres`, PGRST_DB_SCHEMAS: "public", PGRST_DB_ANON_ROLE: "anon", PGRST_JWT_SECRET: JSON.stringify({ keys: [open] }) }), "public.ecr.aws/supabase/postgrest:v16.7"]);
  await until(async () => (await real(`${REST}/`)).status < 500);
  step("copia de la base local con sus tablas, avisos y reglas, y el 945 aplicado con el usuario de las migraciones", `${sql("select count(*) from auth.users")} cuentas`);

  // ── The site ──
  mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "x", modules: true, script: "export default{fetch(){return new Response()}}", compatibilityDate: "2026-07-29", d1Databases: { D: "cuentas-vivo" } }] })); const db = await mf.getD1Database("D", "x"), dir = join(root, "cloudflare/d1/cuentas/migrations");
  for (const f of readdirSync(dir).sort()) for (const s of readFileSync(join(dir, f), "utf8").replace(/^--.*$/gm, "").replace(/ --.*$/gm, "").split(/;\s*\n(?=\s*(?:create|alter|insert|update|drop|$))/i).filter((x) => x.trim())) await db.prepare(s).run();
  Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: SUPA, NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE, NEXT_PUBLIC_APP_URL: SITE, ACCOUNTS_D1: "1", ACCOUNTS_KEYS: JSON.stringify({ pepper: b64(Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex")), vault: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url"), sign: key, resend: "x" }) });
  const worker = { ...process.env, CUENTAS_D1: db }, context = { env: worker }; globalThis[Symbol.for("__cloudflare-context__")] = context;
  await build({ stdin: { contents: "export * from './src/lib/cuentas/puerta';export * from './src/lib/cuentas/minuto';export {codeAt} from './src/lib/cuentas/entrar';export {SOURCE_SQL} from './src/lib/cuentas/traer';export * as route from './src/app/api/cuentas/v1/[...ruta]/route';export {createClient} from '@supabase/supabase-js';", resolveDir: root, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: join(folder, "app.mjs"), tsconfig: join(root, "tsconfig.json"), logLevel: "error",
    nodePaths: arg("packages") ? [resolve(arg("packages"))] : [], banner: { js: "import{createRequire}from'node:module';const require=createRequire(import.meta.url);" }, plugins: [{ name: "server-only", setup: (b) => { b.onResolve({ filter: /^server-only$/ }, () => ({ path: "x", namespace: "nothing" })); b.onLoad({ filter: /.*/, namespace: "nothing" }, () => ({ contents: "" })); } }] });
  const app = await import(pathToFileURL(join(folder, "app.mjs"))), mails = []; let gotrue = 0;
  globalThis.fetch = async (input, init) => {
    const q = new Request(input, init), u = new URL(q.url); if (["127.0.0.1", "localhost"].includes(u.hostname)) return real(q);
    if (u.href === "https://api.resend.com/emails") { const m = await q.json(); mails.push({ to: m.to[0], code: />(\d{6})<\/div>/.exec(m.html)?.[1] }); return Response.json({ id: "1" }); }
    const to = u.origin !== SUPA ? null : u.pathname.startsWith("/auth/v1/") ? (gotrue++, AUTH + u.pathname.slice(8)) : u.pathname.startsWith("/rest/v1/") ? REST + u.pathname.slice(8) : null; if (!to) throw new Error("only this computer");
    const headers = new Headers(q.headers); if (headers.get("authorization") === null) headers.set("authorization", `Bearer ${ANON}`); return real(to + u.search, { method: q.method, headers, body: ["GET", "HEAD"].includes(q.method) ? undefined : await q.text() });
  };
  // A browser goes through the route of the site, and to Supabase if it answers that Supabase leads; the server goes through its own door. What a browser remembers between both is in cuentas-vivas.test.mjs.
  const browser = () => { let cookie = ""; return async (input, init) => {
    const q = new Request(input, init), u = new URL(q.url); if (!u.pathname.startsWith("/auth/v1/")) return fetch(q);
    const headers = new Headers(q.headers), body = ["GET", "HEAD"].includes(q.method) ? undefined : await q.text(); headers.set("origin", SITE); if (cookie) headers.set("cookie", cookie); headers.set("cf-connecting-ip", "203.0.113.7");
    const r = await app.route[q.method](new Request(`${SITE}/api/cuentas/v1${u.pathname.slice(8)}${u.search}`, { method: q.method, headers, body })); cookie = r.headers.get("set-cookie")?.split(";")[0] ?? cookie; return r.status === 421 ? fetch(q.url, { method: q.method, headers: q.headers, body }) : r;
  }; };
  const client = (k = ANON, f = browser()) => app.createClient(SUPA, k, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: f } }), boss = client(SERVICE, app.accountsFetch()), ok = ({ data, error }) => { assert.equal(error, null, error && `${error.status} ${error.code} ${error.message}`); return data; }, why = (r) => r.error?.code ?? r.error?.status ?? null;
  const tag = randomUUID().slice(0, 8), mail = (n) => `ensayo-${tag}-${n}@ensayo.invalid`, word = (n) => `Clave de ñ ${n} 🙂`, enter = async (n, p = word(n)) => { const c = client(); ok(await c.auth.signInWithPassword({ email: mail(n), password: p })); return c; }, sess = async (c) => (await c.auth.getSession()).data.session;
  const state = async (k) => (await db.prepare("select v from account_state where k=?1").bind(k).all()).results[0]?.v, minute = () => app.runAccountsMinute(worker);

  // ── With Supabase, as today ──
  const ids = {}; for (const n of [1, 2, 3, 4]) ids[n] = ok(await boss.auth.admin.createUser({ email: mail(n), password: word(n), email_confirm: true, user_metadata: { full_name: `Persona ${n}`, role: "client" } })).user.id;
  const [a, b, c, d] = await Promise.all([1, 2, 3, 4].map((n) => enter(n))), old = { a: await sess(a), b: await sess(b) }; assert.ok(gotrue >= 8);
  // Somebody with a second factor of today.
  const f = ok(await d.auth.mfa.enroll({ factorType: "totp", friendlyName: "x" })), code = (s, more = 0) => app.codeAt(s, Math.floor(Date.now() / 30_000) + more); ok(await d.auth.mfa.challengeAndVerify({ factorId: f.id, code: await code(f.totp.secret) })); const secure = await sess(d);
  assert.equal(await minute(), "rest"); await db.prepare("insert into account_state values('ask','bring')").run(); assert.equal(await minute(), "failed"); assert.match(await state("last"), /export 4/); step("con las puertas de la base cerradas no sale nada");
  sql("update public.accounts_door set until='infinity' where k<>'guard'", "postgres"); assert.equal(sql("select public.accounts_export()=(" + app.SOURCE_SQL.trim().replace(/;$/, "") + ")::jsonb").replace("true", "t"), "t");
  await db.prepare("insert into account_state values('ask','bring')").run(); const t0 = performance.now(); assert.equal(await minute(), "brought", await state("last")); const last = JSON.parse(await state("last")); step("todas las cuentas traídas y comparadas: 0 diferencias", `${Object.entries(last.brought).map(([t, n]) => `${t} ${n}`).join(", ")}; ${Math.round(performance.now() - t0)} ms`);

  // ── D1 leads ──
  await db.prepare("insert into account_state values('ask','lead')").run(); const t1 = performance.now(); assert.equal(await minute(), "leads", await state("last")); step("el cambio con un solo pedido: traer, cerrar, traer otra vez, mandar y comparar otra vez", `${Math.round(performance.now() - t1)} ms`); gotrue = 0; const own = async (x) => ok(await x.from("profiles").select("id").eq("id", (await sess(x)).user.id)).length;
  assert.equal(ok(await a.auth.getUser()).user.id, ids[1]); const next = ok(await a.auth.refreshSession()).session; assert.equal(claims(next.access_token).session_id, claims(old.a.access_token).session_id); assert.equal(await own(a), 1);
  assert.equal(ok(await client().auth.refreshSession({ refresh_token: old.a.refresh_token })).session.refresh_token, next.refresh_token); assert.equal(claims(ok(await d.auth.refreshSession()).session.access_token).aal, "aal2"); step("quien ya estaba adentro sigue, con su misma sesión y su segundo factor, y la base acepta su permiso nuevo");
  const e = client(); ok(await e.auth.signUp({ email: mail(5), password: word(5), options: { data: { full_name: "Persona 5", role: "client" } } })); assert.equal(why(await e.auth.signInWithPassword({ email: mail(5), password: word(5) })), "email_not_confirmed"); ok(await e.auth.verifyOtp({ email: mail(5), token: mails.at(-1).code, type: "signup" })); ids[5] = (await sess(e)).user.id;
  assert.equal(await own(e), 1); assert.equal(sql(`select role::text from public.profiles where id='${ids[5]}'`), "client"); assert.equal(ok(await e.from("profiles").update({ full_name: "Otra" }).eq("id", ids[1]).select("id")).length, 0); assert.equal(sql(`select full_name from public.profiles where id='${ids[1]}'`), "Persona 1"); step("cuenta nueva con código: su perfil lo hacen los avisos reales de la base, y no cambia el de otra");
  { // Started by somebody and confirmed by somebody else: with the real tables and triggers, nothing of the first one stays.
    const first = client(), she = client(), id = ok(await first.auth.signUp({ email: mail(6), password: word(6), options: { data: { full_name: "Quien empezó", role: "client", legal_acceptance: { version: "2026-10-19", accepted: true, locale: "es" } } } })).user.id; assert.equal(sql(`update public.profiles set onboarding_completed=true where id='${id}' returning onboarding_completed`), "t");
    const { user } = ok(await she.auth.verifyOtp({ email: mail(6), token: mails.at(-1).code, type: "signup" })); assert.deepEqual([user.id, user.app_metadata.needs_password, user.user_metadata.full_name], [id, true, undefined]);
    assert.equal(sql(`select coalesce(phone,'-')||onboarding_completed||(full_name='Quien empezó') from public.profiles where id='${id}'`), "-falsefalse"); assert.equal(sql(`select count(*) from public.privacy_choices where user_id='${id}'`), "0"); assert.equal(await own(she), 1); ok(await she.auth.updateUser({ password: word(6) })); ok(await boss.auth.admin.deleteUser(id));
    const other = client(), kept = ok(await client().auth.signUp({ email: mail(7), password: word(7), options: { data: { full_name: "Con teléfono", role: "client" } } })).user.id; sql(`update public.profiles set phone='88887777' where id='${kept}'`); assert.equal(ok(await other.auth.verifyOtp({ email: mail(7), token: mails.at(-1).code, type: "signup" })).user.user_metadata.full_name, "Con teléfono"); assert.equal(sql(`select full_name||phone from public.profiles where id='${kept}'`), "Con teléfono88887777"); ok(await boss.auth.admin.deleteUser(kept)); step("quien confirma un registro que empezó otro lo comienza de nuevo: de lo anterior no queda nada en las tablas reales; si ya tenía teléfono, conserva todo");
  }
  ok(await b.auth.updateUser({ password: "Cambiada en D1 1" })); assert.equal(why(await client().auth.signInWithPassword({ email: mail(2), password: word(2) })), "invalid_credentials"); const n5 = ok(await e.auth.mfa.enroll({ factorType: "totp", friendlyName: "x" })); ok(await e.auth.mfa.challengeAndVerify({ factorId: n5.id, code: await code(n5.totp.secret) })); const lost = await enter(3); await lost.auth.signOut({ scope: "global" }); ok(await e.auth.refreshSession()); ok(await a.auth.refreshSession());
  assert.equal(why(await client().auth.refreshSession({ refresh_token: (await sess(c)).refresh_token })), "refresh_token_not_found"); ok(await boss.auth.admin.updateUserById(ids[3], { ban_duration: "876000h" })); assert.equal(why(await client().auth.signInWithPassword({ email: mail(3), password: word(3) })), "user_banned");
  assert.equal(await minute(), "done"); assert.equal(gotrue, 0);
  { // The accounts server of Supabase, asked directly.
    const go = async (path, body, method = "POST", token = SERVICE) => (await real(`${AUTH}${path}`, { method, headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) })).status, now = await sess(await enter(4, word(4))); assert.equal(await minute(), "done"); const was = sql(`select md5(string_agg(encrypted_password||email,'' order by id)) from auth.users`);
    for (const [what, status] of Object.entries({ alta: await go("/admin/users", { email: mail(90), password: word(90), email_confirm: true }), clave: await go(`/admin/users/${ids[4]}`, { password: "Cambiada aparte 1" }, "PUT"), propia: await go("/user", { password: "Cambiada aparte 1" }, "PUT", now.access_token), bloqueo: await go(`/admin/users/${ids[4]}`, { ban_duration: "1h" }, "PUT"), entrar: await go("/token?grant_type=password", { email: mail(4), password: word(4) }), eliminar: await go(`/admin/users/${ids[4]}`, null, "DELETE") })) assert.ok(status >= 400, `${what} ${status}`);
    assert.equal(sql(`select md5(string_agg(encrypted_password||email,'' order by id)) from auth.users`), was); const renewed = await real(`${AUTH}/token?grant_type=refresh_token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ refresh_token: now.refresh_token }) }); assert.equal(renewed.status, 200); step("con D1 al mando, el servidor de cuentas de Supabase no acepta altas, claves, bloqueos, entradas ni bajas; renovar una sesión abierta, sí");
    // The deletion of the site, with its real function.
    const gone = await enter(4), id = ids[4]; ok(await boss.auth.admin.updateUserById(id, { ban_duration: "876000h" })); const request = sql(`insert into public.account_deletion_requests(user_id,status) values('${id}','pending') returning id`); await app.forgetAccount(id); assert.equal((await db.prepare("select 1 from people where id=?1").bind(id).all()).results.length, 0); const done = await boss.rpc("finalize_account_deletion", { p_request_id: request }); assert.equal(done.error, null, done.error?.message); assert.equal(sql(`select (select count(*) from auth.users where id='${id}')||(select status from public.account_deletion_requests where id='${request}')`), "0completed"); assert.ok(why(await gone.auth.getUser())); assert.equal(await minute(), "done"); step("eliminar una cuenta con la función real de la base: sale primero de D1");
  } gotrue = 0; step("clave, segundo factor, cierre de sesión y bloqueo hechos en D1, sin preguntar nada a las cuentas de Supabase");

  // ── Going back ──
  await db.prepare("insert into account_state values('ask','back')").run(); assert.equal(await minute(), "back"); const [A, B, E] = await Promise.all([a, b, e].map(sess));
  for (const [n, s] of [[1, A], [2, B], [5, E]]) { const r = ok(await client().auth.refreshSession({ refresh_token: s.refresh_token })).session; assert.equal(claims(r.access_token).session_id, claims(s.access_token).session_id, `${n}`); if (n === 5) assert.equal(claims(r.access_token).aal, "aal2"); }
  assert.ok(gotrue >= 3); ok(await client().auth.signInWithPassword({ email: mail(2), password: "Cambiada en D1 1" })); assert.equal(why(await client().auth.signInWithPassword({ email: mail(2), password: word(2) })), "invalid_credentials"); assert.equal(why(await client().auth.signInWithPassword({ email: mail(3), password: word(3) })), "user_banned");
  assert.ok(why(await client().auth.refreshSession({ refresh_token: (await sess(c)).refresh_token }))); const back = await enter(5); await pause(30_000 - Date.now() % 30_000 + 200); ok(await back.auth.mfa.challengeAndVerify({ factorId: n5.id, code: await code(n5.totp.secret) }));
  step("regreso a Supabase: las sesiones, la clave nueva, el segundo factor y los bloqueos hechos en D1 siguen sirviendo allá");
  await db.prepare("insert into account_state values('ask','lead')").run(); assert.equal(await minute(), "leads", await state("last")); ok(await back.auth.refreshSession()); ok(await boss.auth.admin.deleteUser(ids[1])); assert.equal(sql(`select (select count(*) from auth.users where id='${ids[1]}')+(select count(*) from public.profiles where id='${ids[1]}')`), "0"); assert.ok(why(await a.auth.getUser())); step("y otra vez a D1: todo se trae de nuevo, la sesión sigue, y una cuenta eliminada desaparece de los dos lados");
  sql(readFileSync(join(root, "docs/infra/rollback/945_accounts_from_d1.sql"), "utf8"), "postgres"); assert.equal(sql("select count(*) from pg_proc where proname like 'accounts_%' and pronamespace='public'::regnamespace"), "0"); assert.equal(sql("select count(*) from pg_trigger where tgname='accounts_only_from_d1'"), "0"); step("el 945 se quita sin dejar nada");
}
const stop = () => { down(); rmSync(folder, { recursive: true, force: true }); };
process.on("SIGINT", () => { stop(); process.exit(130); });
try { await run(); console.log("Ensayo completo."); } catch (e) { console.error("FALLA", e); process.exitCode = 1; } finally { await mf?.dispose(); stop(); }
