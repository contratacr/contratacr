// Run: node --test tests/direct-chat/candado-por-area.test.mjs
// One lock per area (843, docs/infra/escrituras-d1.md, section 11): the real SQL of 808, 809, 836, 837, 843 and its undo on an in-memory Postgres
// (PGlite). It has one connection: what several do at the same time was measured apart, with a real server (section 10). Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente, tablasDe } from "./_fuente.mjs";
import test, { after, before } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { bundler, migration, read } from "./_d1-primero.mjs";

const app = await bundler({})("export * from './src/lib/data-d1/tables';"), UNDO = read("docs/infra/rollback/843_area_lock.sql"), pg = new PGlite();
const one = async (sql, args) => (await pg.query(sql, args)).rows[0], kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb", date: "date" };
const LOCKING = ["area_sync_rows", "area_sync_changes", "area_sync_list", "area_apply", "favorites_apply"];
const functions = async () => (await pg.query(`select proname,prosrc,proacl::text,proconfig::text,prosecdef,pg_get_function_arguments(oid) args from pg_proc where proname=any($1) order by proname`, [LOCKING])).rows;
/** The locks that a call holds when it answers: whole (shared or not) and by number. */
const locksOf = async (sql) => {
  await pg.exec("begin"); await pg.query(sql);
  const { rows } = await pg.query("select objsubid,classid::bigint c,objid::bigint o,mode from pg_locks where locktype='advisory' order by objsubid,o"); await pg.exec("rollback");
  return { all: rows.filter((r) => r.objsubid === 1 && Number(r.o) === 8080001).map((r) => r.mode), areas: rows.filter((r) => r.objsubid === 2 && Number(r.c) === 8080001).map((r) => (assert.equal(r.mode, "ExclusiveLock"), Number(r.o))) };
};
const numbers = async (...areas) => (await pg.query("select lock_no from area_sync_state where area=any($1) order by 1", [areas])).rows.map((r) => r.lock_no);
const WRITES = `[{"k":"a","t":"insurers","key":["uno"],"row":{}},{"k":"b","t":"email_bajas","key":["x@y.test"],"row":{}}]`, apply = (tables) => `select area_apply(array[${tables.map((t) => `'${t}'`)}],'${WRITES}',now()+interval '1 minute') r`;
const CALLS = ["select area_sync_rows('insurers',array['[\"uno\"]','[\"no\"]']) r", "select area_sync_list('insurers') r", "select area_sync_changes('catalogo') r", apply(["insurers", "email_bajas"]), "select favorites_apply('[]',now()+interval '1 minute') r"];
const answers = async () => { const out = []; for (const c of CALLS) { await pg.exec("begin"); out.push(JSON.parse(JSON.stringify((await one(c)).r, (k, v) => (k === "at" || k === "ids" ? 0 : v)))); await pg.exec("rollback"); } return out; };
let old, oldAnswers;

before(async () => {
  await pg.exec("create role anon;create role authenticated;create role service_role bypassrls;");
  for (const a of ["catalogo", "eventos", "correo", "auditoria", "resenas", "favoritos"]) for (const t of tablasDe(app.AREAS, a)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  for (const n of ["808", "809", "836", "837"]) await pg.exec(migration(n));
  await pg.exec(`insert into area_sync_tables(tbl,area,keys) select x,'favoritos','{id}' from unnest(array['saved_item_rows','saved_professional_rows']) x;insert into area_sync_state(area) values('favoritos');update area_sync_state set read_at=now();
   create function apply_insurers(jsonb,jsonb) returns text language sql as $$select $1::text$$;create function apply_email_bajas(jsonb,jsonb) returns text language sql as $$select $1::text$$;
   insert into insurers(id) values('uno'),('dos');insert into email_bajas(correo) values('x@y.test');grant all on all tables in schema public to service_role;`);
  old = await functions(); oldAnswers = await answers(); assert.equal(old.length, 5);
  assert.deepEqual(await locksOf(CALLS[0]), { all: ["ExclusiveLock"], areas: [] }, "as it was");
  await pg.exec(migration("843"));
});
after(() => pg.close());

test("the answers, the permissions and the settings of the five functions stay the same", async () => {
  assert.deepEqual(await answers(), oldAnswers);
  const now = await functions(); for (const [i, f] of now.entries()) { const { prosrc, ...rest } = f, { prosrc: was, ...before } = old[i]; assert.deepEqual(rest, before); assert.notEqual(prosrc, was); }
  assert.ok(!now.some((f) => f.prosrc.includes("8080001")), "only area_sync_lock takes it");
  for (const f of ["area_sync_lock(text[])", "area_sync_read(text,text[])"]) for (const [role, can] of [["anon", false], ["authenticated", false], ["service_role", true]]) assert.equal((await one("select has_function_privilege($1,$2,'execute') r", [role, f])).r, can);
});

test("each call holds the lock of everyone shared, and alone the one of its area", async () => {
  const [catalogo] = await numbers("catalogo"), [favoritos] = await numbers("favoritos");
  for (const c of CALLS.slice(0, 3)) assert.deepEqual(await locksOf(c), { all: ["ShareLock"], areas: [catalogo] }, c);
  assert.deepEqual(await locksOf(CALLS[4]), { all: ["ShareLock"], areas: [favoritos] });
});

test("what touches tables of two areas takes both, those of the tables and not those of who asks, and in the same order however they are asked", async () => {
  const both = await numbers("catalogo", "correo"); assert.equal(both.length, 2);
  for (const t of [["insurers", "email_bajas"], ["email_bajas", "insurers"], ["insurers", "email_bajas", "insurers"]]) assert.deepEqual(await locksOf(apply(t)), { all: ["ShareLock"], areas: both });
  assert.match((await one("select prosrc r from pg_proc where proname='area_sync_lock'")).r, /order by s\.lock_no[\s\S]*lock_shared\(8080001\)[\s\S]*foreach n in array numbers/);
});

test("each area has its own number, also one that is added later; without an area nothing is read", async () => {
  await pg.exec("begin;insert into area_sync_state(area) values('nueva')"); const r = await one("select count(*)::int n,count(distinct lock_no)::int d,count(lock_no)::int f from area_sync_state"); await pg.exec("rollback");
  assert.deepEqual([r.d, r.f], [r.n, r.n]);
  for (const sql of ["select area_sync_rows('no',array['x'])", "select area_sync_rows(null,array['x'])", "select area_sync_list('no')", "select area_sync_changes('no')", "select area_sync_lock('{}')", "select area_sync_lock(null)", "select area_sync_lock(array['catalogo','no'])"]) await assert.rejects(pg.query(sql), (e) => e.code === "22023", sql);
});

test("undone, the functions are those of before; it can be applied again, and a call on its way still finds its helpers", async () => {
  const mine = await functions(), at = await numbers("catalogo", "correo");
  await pg.exec(UNDO); assert.deepEqual(await functions(), old); assert.deepEqual(await answers(), oldAnswers); assert.deepEqual(await locksOf(apply(["insurers", "email_bajas"])), { all: ["ExclusiveLock"], areas: [] });
  assert.equal((await one("select area_sync_read('insurers',array['[\"uno\"]'])->'rows'->0->>'k' r")).r, '["uno"]'); await pg.query("select area_sync_lock(array['catalogo'])");
  await pg.exec(migration("843")); assert.deepEqual(await functions(), mine); assert.deepEqual(await numbers("catalogo", "correo"), at);
  await pg.exec(UNDO + /drop function public\.area_sync_lock[^\n]*/.exec(UNDO)[0]); assert.deepEqual(await answers(), oldAnswers); await pg.exec(migration("843")); assert.deepEqual(await functions(), mine);
});

test("no later migration takes the old lock alone", () => {
  for (const d of ["supabase/migrations", "docs/infra/por-aplicar"]) for (const f of readdirSync(d)) if (/^\d+_/.test(f) && Number.parseInt(f, 10) > 843) assert.ok(!/8080001/.test(readFileSync(`${d}/${f}`, "utf8")), `${f}: use area_sync_lock`);
});
