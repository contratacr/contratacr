// Run: node --test tests/direct-chat/telefono-visto-d1.test.mjs
// The phone that the application records at each start (docs/infra/push-directo.md, section 8): the real route and the real functions of the database (140, 167 and 807 as shipped)
// on an in-memory Postgres, and the real tables of D1. Never a hosted database.
import assert from "node:assert/strict";
import test, { before, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { bundler, client, d1, migration, part, person, read, sessionOf, uid } from "./_d1-primero.mjs";

const ANA = uid(1), BETO = uid(2), T1 = "token-secreto-uno", T2 = "token-secreto-dos", s = { pg: new PGlite(), asked: [], down: false };
const mod = await bundler({ "next/headers": "export const cookies=async()=>({getAll:()=>[],get:()=>undefined,set(){}});" })("export {POST,DELETE} from './src/app/api/push/register/route';export {olvidarTelefonosDe} from './src/lib/push/telefono-visto';");
const undo = read("docs/infra/rollback/d1_0073_phone_seen.sql"), sql = () => globalThis.__d1.sql, scope = (v) => sql().prepare("update phone_seen_state set v=?").run(v);
before(async () => {
  await s.pg.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('ccr.uid',true),'')::uuid $$;");
  await s.pg.exec(migration(140)); const f = migration(167);
  await s.pg.exec("alter table user_push_tokens add column if not exists transport text not null default 'fcm'"); await s.pg.exec(part(f, /create or replace function public\.deactivate_user_push_token[\s\S]*?\$\$;/)); await s.pg.exec(migration(807));
  await s.pg.query("insert into auth.users values($1),($2)", [ANA, BETO]);
  await s.pg.exec("create table profiles(id uuid primary key,is_disabled boolean not null default false);insert into profiles(id) select id from auth.users;grant select on profiles to service_role");
});
beforeEach(async () => {
  Object.assign(process.env, { SUPABASE_SERVICE_ROLE_KEY: "llave-local", PHONE_SEEN_D1: "1" }); globalThis.__d1 = d1(["0073_phone_seen"]); globalThis.__db = client(s, "service", null); s.down = false;
  globalThis.__session = () => ({ ...sessionOf(client(s, "session", null))(), rpc: async (name, a) => { await s.pg.query("select set_config('ccr.uid',$1,false)", [globalThis.__who?.id ?? ""]); return client(s, "session", null).rpc(name, a); } });
  await s.pg.exec("delete from user_push_tokens"); scope("on");
});
const base = { platform: "android", deviceId: "android", appVersion: "1.0.13", locale: "es" };
const llama = async (who, method, body) => { person(who); s.asked.length = 0; const r = await mod[method](new Request("https://demo.test/api/push/register", { method, body: JSON.stringify(body) })); return [r.status, s.asked.filter((x) => /push_token/.test(x)).length]; };
const abre = (who, token = T1, more = {}) => llama(who, "POST", { ...base, token, ...more }), sale = (who, token = T1) => llama(who, "DELETE", { token });
const activos = async () => (await s.pg.query("select user_id u,token t from user_push_tokens where is_active order by 1,2")).rows.map((r) => `${r.u === ANA ? "ana" : "beto"} ${r.t}`);

test("off, in every way of being off, each start is recorded in Supabase", async () => {
  const always = async (why) => { for (let i = 0; i < 3; i++) assert.deepEqual(await abre(ANA), [200, 1], why); };
  delete process.env.PHONE_SEEN_D1; await always("no variable"); assert.equal(sql().prepare("select count(*) n from phone_seen").get().n, 0);
  process.env.PHONE_SEEN_D1 = "1"; scope("off"); await always("off in D1"); globalThis.__d1.down = true; await always("D1 fails"); globalThis.__d1.down = false; sql().exec(undo); await always("undone"); globalThis.__d1 = undefined; await always("without D1");
});
test("on: once a day for each phone and account; anything different, or another day, is recorded", async () => {
  assert.deepEqual(await abre(ANA), [200, 1]); for (let i = 0; i < 4; i++) assert.deepEqual(await abre(ANA), [200, 0]);
  for (const x of [{ appVersion: "1.0.14" }, { locale: "en" }, { deviceId: "otro" }, { platform: "web" }]) { assert.deepEqual(await abre(ANA, T1, x), [200, 1], JSON.stringify(x)); assert.deepEqual(await abre(ANA, T1, x), [200, 0]); }
  assert.deepEqual(await abre(ANA, T2), [200, 1]); sql().exec("update phone_seen set day='2026-01-01'"); assert.deepEqual(await abre(ANA, T2), [200, 1]); assert.equal(sql().prepare("select count(*) n from phone_seen").get().n, 1, "the old ones leave");
});
test("the phone of one account says nothing for another one", async () => {
  await abre(ANA); assert.deepEqual(await abre(BETO), [200, 1]); assert.deepEqual(await activos(), [`beto ${T1}`]);
  assert.deepEqual(await abre(ANA), [200, 1], "it was no longer hers"); assert.deepEqual(await activos(), [`ana ${T1}`]);
  await sale(ANA); assert.deepEqual(await activos(), []); assert.deepEqual(await abre(ANA), [200, 1], "after signing out"); assert.deepEqual(await activos(), [`ana ${T1}`]);
  assert.deepEqual(await llama(null, "POST", { ...base, token: T1 }), [401, 0]);
});
test("turned off because it does not arrive, refused, or more than ten: recorded again", async () => {
  await abre(ANA); await s.pg.exec("update user_push_tokens set is_active=false"); await mod.olvidarTelefonosDe([ANA]); assert.deepEqual(await abre(ANA), [200, 1]); assert.deepEqual(await activos(), [`ana ${T1}`]);
  s.down = true; assert.equal((await abre(BETO, T2))[0], 500); s.down = false; assert.deepEqual(await abre(BETO, T2), [200, 1], "a refusal is not noted");
  for (let i = 0; i < 11; i++) await abre(ANA, `token-numero-${i}`); assert.deepEqual(await abre(ANA), [200, 1], "the eleventh turned one off"); assert.ok((await activos()).includes(`ana ${T1}`));
});
test("two accounts that cross on the same phone: neither is believed", async () => {
  await abre(ANA); const fila = sql().prepare("select * from phone_seen").get(); await abre(BETO);
  sql().prepare("insert into phone_seen(t,u,s,day) values(?,?,?,?) on conflict(t) do update set day=case when phone_seen.u=excluded.u then excluded.day else '' end,s=excluded.s").run(fila.t, fila.u, fila.s, fila.day);
  for (const who of [ANA, BETO]) { const r = await abre(who); assert.deepEqual(r, [200, 1]); }
});
test("nothing of anybody is left in D1", async () => { await abre(ANA); const all = JSON.stringify(sql().prepare("select * from phone_seen").all()); for (const x of [T1, ANA, "android", "1.0.13"]) assert.ok(!all.includes(x)); });
