// Run: node --test tests/direct-chat/cuentas-d1.test.mjs
// Moving the accounts (docs/infra/cuentas-d1.md): the tables of the accounts server on an in-memory Postgres (PGlite), the real tables of D1 on SQLite
// and the real code. Against a real accounts server, scripts/cuentas/ensayo.mjs. Never a hosted database; everybody is invented.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const folder = mkdtempSync(join(tmpdir(), "cuentas-d1-")); after(() => rmSync(folder, { recursive: true, force: true }));
await build({ stdin: { contents: ["traer", "llaves", "entrar", "pase", "proveedor"].map((f) => `export * from './src/lib/cuentas/${f}';`).join(""), resolveDir: process.cwd(), loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: join(folder, "app.mjs") });
const app = await import(join(folder, "app.mjs"));
const uid = (n) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`, HASH = (c) => `$2a$10$${c.repeat(53)}`, SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const keys = await app.openKeys("p".repeat(32), app.base64Url(new Uint8Array(32).fill(7)));
/** The password of a person is the letter of the hash. */
const matches = async (plain, hash) => hash === HASH(plain);

const pg = new PGlite(); after(() => pg.close());
await pg.exec(`create schema auth;create table auth.users(id uuid primary key,email text,encrypted_password text,email_confirmed_at timestamptz,banned_until timestamptz,raw_app_meta_data jsonb,raw_user_meta_data jsonb,last_sign_in_at timestamptz,created_at timestamptz default now(),updated_at timestamptz,deleted_at timestamptz,is_anonymous boolean not null default false);
 create table auth.identities(id uuid primary key,user_id uuid references auth.users on delete cascade,provider text,provider_id text,identity_data jsonb,email text,created_at timestamptz,last_sign_in_at timestamptz);
 create table auth.mfa_factors(id uuid primary key,user_id uuid references auth.users on delete cascade,friendly_name text,factor_type text,status text,secret text,created_at timestamptz default now());
 create table auth.sessions(id uuid primary key,user_id uuid references auth.users on delete cascade,aal text,factor_id uuid,created_at timestamptz default now(),not_after timestamptz,refresh_token_hmac_key text);
 create table auth.mfa_amr_claims(session_id uuid references auth.sessions on delete cascade,authentication_method text,updated_at timestamptz default now());create table auth.refresh_tokens(token text,session_id uuid references auth.sessions on delete cascade,revoked boolean,parent text);`);
const [ANA, LUIS, SOLO, BLOCKED, PENDING] = [1, 2, 3, 4, 5].map(uid);
const SEED = `truncate auth.users cascade;insert into auth.users(id,email,encrypted_password,email_confirmed_at,banned_until,raw_app_meta_data,raw_user_meta_data) values
 ('${ANA}','Ana@x.invalid','${HASH("a")}',now(),null,'{"provider":"email"}','{"full_name":"Ana \\"ñ\\" 🙂"}'),('${LUIS}','luis@x.invalid','${HASH("b")}',now(),null,'{}',null),('${SOLO}','solo@x.invalid','',now(),null,'{}','{}'),
 ('${BLOCKED}','fuera@x.invalid','${HASH("d")}',now(),'2999-01-01','{}','{}'),('${PENDING}','falta@x.invalid','${HASH("e")}',null,null,'{}','{}');
 insert into auth.users(id,email,deleted_at) values('${uid(6)}','x@x.invalid',now());insert into auth.users(id,is_anonymous) values('${uid(7)}',true);
 insert into auth.identities values('${uid(11)}','${ANA}','email','${ANA}','{}','ana@x.invalid',now(),now()),('${uid(13)}','${SOLO}','google','g-3','{"sub":"g-3"}','solo@x.invalid',now(),now()),('${uid(14)}','${BLOCKED}','apple','a-4','{}','fuera@x.invalid',now(),now());
 insert into auth.mfa_factors values('${uid(21)}','${ANA}','x','totp','verified','${SECRET}'),('${uid(22)}','${LUIS}','x','totp','unverified','${SECRET}');
 insert into auth.sessions values('${uid(31)}','${ANA}','aal2','${uid(21)}',now(),null),('${uid(32)}','${ANA}','aal1',null,now(),null),('${uid(33)}','${LUIS}','aal1',null,now(),null),('${uid(34)}','${LUIS}','aal1',null,now(),'2001-01-01'),('${uid(35)}','${BLOCKED}','aal1',null,now(),null);
 insert into auth.mfa_amr_claims values('${uid(31)}','password'),('${uid(31)}','totp');
 insert into auth.refresh_tokens values('uno','${uid(31)}',true,null),('dos','${uid(31)}',true,'uno'),('tres','${uid(31)}',false,'dos'),('ana2','${uid(32)}',false,null),('luis','${uid(33)}',false,null),('vencida','${uid(34)}',false,null),('fuera','${uid(35)}',false,null);`;
const source = async () => app.toKeep((await pg.query(app.SOURCE_SQL)).rows[0].j, keys);

function d1() {
  const sql = new DatabaseSync(":memory:"); sql.exec("pragma foreign_keys=on"); for (const f of readdirSync("cloudflare/d1/cuentas/migrations").sort()) sql.exec(readFileSync(`cloudflare/d1/cuentas/migrations/${f}`, "utf8"));
  // `cut`: which call to the database fails; `lost`: it was done, and its answer never arrived.
  const db = { sql, calls: 0, cut: 0, lost: false };
  const call = async (f) => { const now = ++db.calls === db.cut; if (now && !db.lost) throw new Error("down"); const r = f(); if (now) throw new Error("down"); return r; };
  db.prepare = (text) => { const make = (v = []) => ({ bind: (...x) => make(x), now: () => ({ results: sql.prepare(text).all(...v) }), all: () => call(() => ({ results: sql.prepare(text).all(...v) })), run: () => call(() => { sql.prepare(text).run(...v); return {}; }) }); return make(); };
  db.batch = (list) => call(() => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } });
  return db;
}
const state = (k) => db.sql.prepare("select v from account_state where k=?").get(k).v, lead = () => db.sql.exec("update account_state set v='1' where k='leads'");
let db; beforeEach(async () => { await pg.exec(SEED); db = d1(); });
const ready = async () => { const all = await source(); assert.equal(await app.bring(db, all), true); lead(); return all; };
const enter = async (email, plain) => { const r = await app.byPassword(db, email, plain, matches); return r.refused ?? app.openSession(db, keys, r.person, "password", { was: r.was }); };
const who = (key) => app.personOf(db, keys, key), T = 1_900_000_000_000, code = (t = T) => app.codeAt(SECRET, Math.floor(t / 30_000));

test("everything is brought and nothing of it can be read as it was: 0 differences, no key and no secret", async () => {
  const all = await source(); assert.deepEqual(Object.keys(app.COLUMNS).map((t) => all[t].length), [5, 3, 1, 4, 5]); await app.bring(db, all); assert.equal(state("complete"), "1"); assert.deepEqual(await app.compare(db, all, keys), []);
  const text = JSON.stringify(Object.keys(app.COLUMNS).map((t) => db.sql.prepare(`select * from ${t}`).all())); for (const x of [SECRET, "tres", "ana2", '"luis"']) assert.ok(!text.includes(x), x);
  const hidden = db.sql.prepare("select secret from factors").get().secret; assert.equal(await keys.show(uid(21), hidden), SECRET); await assert.rejects(keys.show(uid(22), hidden)); await assert.rejects((await app.openKeys("p".repeat(32), app.base64Url(new Uint8Array(32)))).show(uid(21), hidden));
  await assert.rejects(app.openKeys("corta", app.base64Url(new Uint8Array(32)))); await assert.rejects(app.openKeys("p".repeat(32), "AAAA"));
});

test("a difference is seen, in either direction, without saying what it was", async () => {
  const all = await source(); await app.bring(db, all); db.sql.exec(`update people set password='x' where id='${ANA}';delete from identities where id='${uid(13)}';insert into sessions(id,user_id,k,aal,amr,factor_id,created_at,not_after,ended_at) values('${uid(99)}','${LUIS}',null,'aal1','[]',null,'x',null,null)`);
  const found = await app.compare(db, all, keys); assert.deepEqual(found, [{ table: "people", missing: 0, extra: 0, different: { password: 1 } }, { table: "identities", missing: 1, extra: 0, different: {} }, { table: "sessions", missing: 0, extra: 1, different: {} }]);
});

test("cut at any step, before or after it was written, the next run ends the same and meanwhile it is not complete", async () => {
  await app.bring(db, await source()); await pg.exec(`update auth.users set email='tmp' where id='${ANA}';update auth.users set email='ana@x.invalid' where id='${LUIS}';update auth.users set email='luis@x.invalid' where id='${ANA}';delete from auth.users where id='${SOLO}';insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data) values('${uid(8)}','solo@x.invalid','{}','{}');
   update auth.identities set provider_id='g-3',provider='google',id='${uid(15)}' where id='${uid(14)}';delete from auth.sessions where id='${uid(32)}'`); const all = await source(); db.calls = 0; await app.bring(db, all); const steps = db.calls;
  await pg.exec(SEED); const old = await source(); assert.equal(steps, 13);
  for (const lost of [false, true]) for (let at = 1; at <= steps; at++) {
    db = d1(); await app.bring(db, old); db.calls = 0; Object.assign(db, { cut: at, lost }); await assert.rejects(app.bring(db, all)); assert.equal(state("complete"), (at === 1 && !lost) || (at === steps && lost) ? "1" : "0", `${at}`);
    db.cut = 0; assert.equal(await app.bring(db, all), true); assert.equal(state("complete"), "1"); assert.deepEqual(await app.compare(db, all, keys), [], `${lost} ${at}`);
  }
});

test("while Supabase leads nobody enters through D1; once D1 leads, bringing them again writes nothing, not even halfway", async () => {
  const all = await source(); await app.bring(db, all); assert.equal(await enter("ana@x.invalid", "a"), "invalid_credentials"); assert.equal(await app.adopt(db, keys, "tres"), null); assert.equal(await app.openSession(db, keys, ANA, "password"), null);
  lead(); const key = await enter("ana@x.invalid", "a"); await app.changePassword(db, keys, key, HASH("a"), HASH("z")); const now = JSON.stringify(db.sql.prepare("select * from people").all()); assert.equal(await app.bring(db, all), false); assert.equal(JSON.stringify(db.sql.prepare("select * from people").all()), now); assert.ok(await who(key));
  // D1 takes over in the middle of a run.
  db = d1(); const batch = db.batch; db.batch = async (l) => { const r = await batch(l); lead(); return r; }; assert.equal(await app.bring(db, all), false); assert.equal(db.sql.prepare("select count(*) n from people").get().n, 0);
  db = d1(); await app.bring(db, all); const kept = () => JSON.stringify(Object.keys(app.COLUMNS).map((t) => db.sql.prepare(`select * from ${t}`).all())), had = kept(), again = db.batch; db.batch = async (l) => { const r = await again(l); lead(); return r; }; assert.equal(await app.bring(db, { people: [], identities: [], factors: [], sessions: [], old_keys: [] }), false); assert.equal(kept(), had, "nothing is deleted either");
});

test("a password: only the right one, of an account that can enter; the answers are those of today", async () => {
  await ready();
  for (const [email, plain, said] of [["ana@x.invalid", "b", "invalid_credentials"], ["nadie@x.invalid", "a", "invalid_credentials"], ["solo@x.invalid", "", "invalid_credentials"], ["solo@x.invalid", "a", "invalid_credentials"], ["fuera@x.invalid", "d", "user_banned"], ["falta@x.invalid", "e", "email_not_confirmed"], ["falta@x.invalid", "a", "invalid_credentials"], ["x@x.invalid", "a", "invalid_credentials"]]) assert.equal(await enter(email, plain), said, `${email} ${plain}`);
  assert.equal(db.sql.prepare("select count(*) n from sessions where k is not null").get().n, 0); const key = await enter(" ANA@x.invalid ", "a"), me = await who(key); assert.deepEqual([me.id, me.aal, me.pending, me.user_meta.full_name], [ANA, "aal1", true, 'Ana "ñ" 🙂']); assert.equal((await who(await enter("luis@x.invalid", "b"))).pending, false, "a factor that was never confirmed asks nothing");
  for (const bad of ["", "x", key.slice(1), await keys.seal(key), "tres", me.session]) assert.equal(await who(bad), null);
  // An e-mail that nobody has is compared too, so it takes as long.
  let asked = 0; await app.byPassword(db, "nadie@x.invalid", "a", async (_, h) => { asked++; assert.match(h, /^\$2a\$10\$.{53}$/); return true; }); assert.equal(asked, 1);
});

test("the sessions of today go on with their level; closed, expired, blocked or replaced ones do not", async () => {
  await ready(); const [one, two] = await Promise.all([app.adopt(db, keys, "tres"), app.adopt(db, keys, "dos")]); assert.equal(one, two, "two tabs, one with the key before"); const me = await who(one); assert.deepEqual([me.id, me.session, me.aal, me.pending, me.amr.map((a) => a.method).sort()], [ANA, uid(31), "aal2", false, ["password", "totp"]]);
  for (const t of ["uno", "vencida", "fuera", "nada", ""]) assert.equal(await app.adopt(db, keys, t), null, t); const other = await app.adopt(db, keys, "ana2"); assert.notEqual(other, one); assert.equal((await who(other)).pending, true);
  assert.deepEqual(await app.endSessions(db, keys, one, "this"), [uid(31)]); assert.equal(await who(one), null); for (const t of ["tres", "dos"]) assert.equal(await app.adopt(db, keys, t), null, "closed is closed"); assert.ok(await who(other));
  db.sql.exec(`update sessions set not_after='2030-01-01T00:00:00.000000Z' where id='${uid(33)}'`); assert.equal(await app.adopt(db, keys, "luis", Date.parse("2030-01-02")), null, "expired after it was brought"); const luis = await app.adopt(db, keys, "luis"); assert.ok(await who(luis)); assert.equal(await app.personOf(db, keys, luis, Date.parse("2030-01-02")), null);
  db.sql.exec(`update sessions set ended_at='x' where id='${uid(33)}'`); assert.equal(await app.adopt(db, keys, "luis"), null);
});

test("another account cannot: a session closes, changes and passes only what is its own", async () => {
  await ready(); const [ana, luis] = [await enter("ana@x.invalid", "a"), await enter("luis@x.invalid", "b")], rows = () => JSON.stringify([db.sql.prepare(`select id,password from people where id='${ANA}'`).all(), db.sql.prepare(`select id,ended_at,aal from sessions where user_id='${ANA}'`).all(), db.sql.prepare("select * from factors").all(), db.sql.prepare(`select * from old_keys where session_id in('${uid(31)}','${uid(32)}')`).all()]), before = rows();
  assert.equal(await app.passSecondFactor(db, keys, luis, await code(), T), false); assert.equal(await app.changePassword(db, keys, luis, HASH("a"), HASH("z")), false); await app.changePassword(db, keys, luis, HASH("b"), HASH("c")); await app.endSessions(db, keys, luis, "others"); await app.endSessions(db, keys, luis, "all");
  for (const nobody of [luis, "", "x"]) for (const which of ["this", "others", "all"]) assert.deepEqual(await app.endSessions(db, keys, nobody, which), []); assert.equal(await app.changePassword(db, keys, "x", HASH("a"), HASH("z")), false); assert.equal(rows(), before); assert.equal((await who(ana)).id, ANA); assert.equal(await who(luis), null);
});

test("a blocked or deleted account is nobody from that moment, in every way in", async () => {
  await ready(); const key = await enter("ana@x.invalid", "a"); db.sql.exec(`update people set banned_until='2999-01-01' where id='${ANA}'`); assert.equal(await who(key), null); assert.equal(await app.adopt(db, keys, "tres"), null); assert.equal(await app.openSession(db, keys, ANA, "google"), null); assert.equal(await app.passSecondFactor(db, keys, key, await code(), T), false);
  db.sql.exec(`update people set banned_until='2001-01-01' where id='${ANA}'`); assert.ok(await who(key)); db.sql.exec(`delete from people where id='${ANA}'`); assert.equal(await who(key), null); for (const t of ["sessions", "factors", "identities"]) assert.equal(db.sql.prepare(`select count(*) n from ${t} where user_id='${ANA}'`).get().n, 0); assert.equal(await app.adopt(db, keys, "tres"), null);
});

test("two at once: one password change, one use of a code, and a sign-in with the old password does not survive the change", async () => {
  await ready(); const [a, b] = [await enter("ana@x.invalid", "a"), await enter("ana@x.invalid", "a")];
  assert.deepEqual((await Promise.all([app.passSecondFactor(db, keys, a, await code(), T), app.passSecondFactor(db, keys, b, await code(), T)])).sort(), [false, true]); assert.equal(await app.passSecondFactor(db, keys, b, await code(T - 30_000), T), false, "nor an earlier one"); assert.equal(await app.passSecondFactor(db, keys, b, await code(T + 30_000), T), true); assert.equal((await who(b)).aal, "aal2");
  const checked = await app.byPassword(db, "ana@x.invalid", "a", matches); const changed = await Promise.all([app.changePassword(db, keys, a, HASH("a"), HASH("y")), app.changePassword(db, keys, b, HASH("a"), HASH("z"))]); assert.deepEqual([...changed].sort(), [false, true]);
  // Either of the two may arrive first: the one that did keeps its session and its password, and the other keeps neither.
  const [won, lost] = changed[0] ? ["y", "z"] : ["z", "y"];
  assert.equal(await app.openSession(db, keys, checked.person, "password", { was: checked.was }), null); assert.deepEqual([!!(await who(a)), !!(await who(b))], changed); for (const t of ["tres", "ana2"]) assert.equal(await app.adopt(db, keys, t), null); assert.equal(await enter("ana@x.invalid", "a"), "invalid_credentials"); assert.ok(await who(await enter("ana@x.invalid", won))); assert.equal(await enter("ana@x.invalid", lost), "invalid_credentials"); assert.ok(await app.adopt(db, keys, "luis"));
});

test("without its second factor an account that lost it is not aal2, and the pass for Supabase is not made while it is missing", async () => {
  await ready(); const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]), jwk = { ...(await crypto.subtle.exportKey("jwk", privateKey)), kid: "k" }, half = await who(await app.adopt(db, keys, "ana2")); assert.equal(await app.passFor(half, jwk, "https://x/auth/v1"), null);
  const key = await app.adopt(db, keys, "tres"), full = await who(key), token = await app.passFor(full, jwk, "https://x/auth/v1", T), [h, b, s] = token.split("."), c = JSON.parse(Buffer.from(b, "base64url")); assert.deepEqual([c.sub, c.aal, c.session_id, c.role, c.exp - c.iat], [ANA, "aal2", uid(31), "authenticated", 120]); assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, publicKey, Buffer.from(s, "base64url"), Buffer.from(`${h}.${b}`)));
  db.sql.exec("delete from factors"); assert.deepEqual([(await who(key)).aal, (await who(key)).pending], ["aal1", false]);
});

test("Google and Apple: only what they signed, for us, now and for this attempt; and whose account it is", async () => {
  const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]), p = { issuers: ["https://accounts.google.com"], audiences: ["web", "ios"], keys: [{ ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid: "g" }] }, part = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const sha = Buffer.from(await crypto.subtle.digest("SHA-256", Buffer.from("n"))).toString("hex"), make = async (c = {}, h = {}) => { const b = `${part({ alg: "RS256", kid: "g", ...h })}.${part({ iss: p.issuers[0], aud: "web", sub: "g-3", email: "Solo@x.invalid", email_verified: true, iat: T / 1000 - 5, exp: T / 1000 + 60, nonce: "n", ...c })}`; return `${b}.${Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, Buffer.from(b))).toString("base64url")}`; }, read = async (c, h, nonce = "n") => app.readIdToken(await make(c, h), p, nonce, T);
  assert.deepEqual(await read(), { sub: "g-3", email: "solo@x.invalid", verified: true }); assert.ok(await read({ nonce: sha, aud: "ios", email_verified: "true" })); assert.equal((await read({ email_verified: "false" })).verified, false);
  for (const c of [{ iss: "https://otro" }, { aud: "otra" }, { aud: ["web", "otra"] }, { exp: T / 1000 - 1 }, { iat: T / 1000 + 600 }, { nonce: "m" }, { nonce: undefined }, { sub: "" }]) assert.equal(await read(c), null, JSON.stringify(c)); assert.equal(await read({}, { alg: "none" }), null); assert.equal(await read({}, { alg: "HS256" }), null); assert.equal(await read({}, { kid: "z" }), null); assert.equal(await read({}, {}, null), null, "it has a nonce that we did not give");
  const good = await make(); assert.equal(await app.readIdToken(good.replace(/\.[^.]+\./, `.${part({ sub: "otro" })}.`), p, "n", T), null); assert.equal(await app.readIdToken("x", p, "n", T), null);
  await ready(); const whose = (provider, sub, email, verified = true) => app.whoseAccount(db, provider, { sub, email, verified });
  assert.deepEqual(await whose("google", "g-3", "otro@x.invalid"), { how: "known", person: SOLO }); assert.deepEqual(await whose("apple", "g-3", null), { how: "new" }, "the number is of its provider"); assert.deepEqual(await whose("google", "g-9", "ana@x.invalid"), { how: "link", person: ANA }); assert.deepEqual(await whose("google", "g-9", "ana@x.invalid", false), { how: "refused", why: "email_in_use" });
  assert.deepEqual(await whose("google", "g-9", "falta@x.invalid"), { how: "claim", person: PENDING }); for (const [a, b, c] of [["apple", "a-4", null], ["google", "g-9", "fuera@x.invalid"]]) assert.deepEqual(await whose(a, b, c), { how: "refused", why: "user_banned" });
});

test("the codes are those of the authenticators (RFC 6238)", async () => { for (const [t, c] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [20000000000, "353130"]]) assert.equal(await app.codeAt(SECRET, Math.floor(t / 30)), c); });

test("with D1 down nobody enters and nothing is left half done", async () => {
  await ready(); const key = await enter("ana@x.invalid", "a"), before = JSON.stringify(["people", "sessions", "old_keys", "factors"].map((t) => db.sql.prepare(`select * from ${t}`).all())), now = await code();
  for (const f of [() => who(key), () => app.byPassword(db, "ana@x.invalid", "a", matches), () => app.openSession(db, keys, ANA, "password"), () => app.adopt(db, keys, "tres"), () => app.endSessions(db, keys, key, "all"), () => app.changePassword(db, keys, key, HASH("a"), HASH("z")), () => app.passSecondFactor(db, keys, key, now, T)]) { db.calls = 0; db.cut = 1; await assert.rejects(f()); }
  db.cut = 0; assert.equal(JSON.stringify(["people", "sessions", "old_keys", "factors"].map((t) => db.sql.prepare(`select * from ${t}`).all())), before);
});

test("the review counts what this does not know how to bring", async () => {
  const review = async () => Object.fromEntries(Object.entries((await pg.query(app.REVIEW_SQL)).rows[0].j).filter(([, n]) => n)), usual = { sin_confirmar: 1, anonima: 1, borrada_a_medias: 1 }; assert.deepEqual(await review(), usual, "an account with neither a password nor an identity would be here");
  await pg.exec(`update auth.users set encrypted_password='$argon2id$x' where id='${ANA}';update auth.users set encrypted_password='',email='ANA@x.invalid' where id='${LUIS}';update auth.mfa_factors set secret='{"key_id":"x"}' where user_id='${ANA}';update auth.sessions set refresh_token_hmac_key='x' where id='${uid(31)}';insert into auth.mfa_factors values('${uid(23)}','${LUIS}','x','webauthn','verified',null);update auth.identities set provider='azure' where id='${uid(14)}';insert into auth.users(id) values('${uid(9)}')`);
  assert.deepEqual(await review(), { ...usual, sin_confirmar: 2, hash_que_no_es_bcrypt: 1, secreto_que_no_es_base32: 1, otro_segundo_factor: 1, sesion_con_llave_de_otro_formato: 1, cuenta_sin_correo: 1, correo_repetido: 1, cuenta_sin_forma_de_entrar: 2, otro_proveedor: 1 });
});

test("the site only knows the door, no deploy knows its database, and the rehearsal only knows this computer", () => {
  const files = readdirSync("src", { recursive: true }).filter((f) => /\.tsx?$/.test(f) && !f.startsWith("lib/cuentas/") && f !== "app/api/cuentas/v1/[...ruta]/route.ts");
  for (const f of files) for (const [, what] of readFileSync(`src/${f}`, "utf8").matchAll(/["'][^"'\n]*lib\/cuentas\/([^"'\n]*)["']/g)) assert.equal(what, "puerta", f);
  for (const f of [...readdirSync(".github/workflows").map((f) => `.github/workflows/${f}`), "wrangler.jsonc", "package.json"]) assert.ok(!/d1\/cuentas|contratacr-cuentas/.test(readFileSync(f, "utf8")), f);
  const text = readFileSync("scripts/cuentas/ensayo.mjs", "utf8"); assert.ok(!/process\.env|supabase\.co\b/.test(text)); for (const [, host] of text.matchAll(/https?:\/\/([\w.]+)/g)) assert.ok(["127.0.0.1", "host.docker.internal"].includes(host), host);
});
