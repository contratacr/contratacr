// Run: node --test tests/direct-chat/precios-de-cuenta-eliminada.test.mjs
// Migration 830: the price reports of an account that was deleted keep the price and not who sent it. The real SQL of the directory and of the prices
// with 819 and the copies of 829, on an in-memory Postgres (PGlite). Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente } from "./_fuente.mjs";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, [ANA, LUIS, EVA, ADMIN, OLD] = [1, 2, 3, 9, 77].map(uid), MARK = /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/;
const migration = (n) => readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8"), NAME = "830_price_reports_end_with_the_account.sql";
const SQL = readFileSync(["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/${NAME}`).find((f) => existsSync(f)), "utf8"), UNDO = readFileSync(`docs/infra/rollback/${NAME}`, "utf8");
const out = await build({ entryPoints: ["src/lib/data-d1/tables.ts"], bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json" }), file = join(mkdtempSync(join(tmpdir(), "precios-de-cuenta-")), "app.mjs");
writeFileSync(file, out.outputFiles[0].text); const { TABLES, WITHDRAWN_COLUMNS } = await import(file);

const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" }, table = (t, more = "") => `create table ${t}(${Object.entries(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)}${more})`;
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;create schema storage;
   create table auth.users(id uuid primary key,email text);create table storage.objects(bucket_id text,name text,owner_id text);
   create function auth.uid() returns uuid language sql as $$select null::uuid$$;create function auth.role() returns text language sql as $$select 'service_role'::text$$;
   create table profiles(id uuid primary key references auth.users on delete cascade,full_name text,email text,role text default 'client',is_disabled boolean default false,disabled_reason text);
   create table professionals(id uuid primary key,profile_id uuid);create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);
   create table account_deletion_requests(id uuid,user_id uuid,status text);create table direct_conversations(id uuid,client_id uuid,professional_profile_id uuid,professional_id uuid);create table direct_messages(id uuid,conversation_id uuid,attachment_urls jsonb);create table job_posts(id uuid,employer_id uuid);create table job_applications(id uuid,applicant_id uuid,job_id uuid,resume_url text);
   create table notifications(id uuid primary key,type text constraint notifications_type_check check(type = ANY (ARRAY['x'::text])));create function content_is_held(text,uuid) returns boolean language sql as 'select false';
   create function pro_entitled(p_actor uuid) returns boolean language sql as 'select true';create function pro_has_module(p_owner uuid,p_module text) returns boolean language sql as 'select true';`);
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "278", "280", "282", "283", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "582", "603", "604", "680", "720", "750", "770"]) await pg.exec(migration(n));
  await pg.exec(readFileSync("docs/pro/sql/vehicles-catalog-local.sql", "utf8")); await pg.exec(migration("310").split("-- ===== dir-listing-photos-bucket-local.sql")[0]); for (const n of ["590", "599"]) await pg.exec(migration(n));
  for (const [, t] of migration("808").matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(table(t));
  for (const n of ["808", "809", "810", "811", "812", "813", "814", "815", "816", "817", "818", "819", "829"]) await pg.exec(migration(n));
  await pg.exec([ANA, LUIS, EVA, ADMIN].map((id, i) => `insert into auth.users values('${id}','p${i}@correo.test');insert into profiles(id,full_name) values('${id}','Persona ${i}')`).join(";") + ";grant select on profiles to service_role");
  await pg.exec(["super-uno", "super-dos"].map((slug, i) => `insert into dir_places(id,slug,name,vertical_id,status) values('${uid(101 + i)}','${slug}','${slug}','grocery','published')`).join(";"));
  await pg.exec(["arroz", "frijoles"].map((slug, i) => `insert into price_items(id,slug,kind,name,unit_base,unit_qty) values('${uid(201 + i)}','${slug}','grocery','${slug}','kg',1)`).join(";"));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return dir;
})();

const open = []; after(() => Promise.all(open.map((pg) => pg.close().catch(() => {}))));
async function site({ sql = SQL } = {}) {
  const pg = new PGlite({ loadDataDir: base }); open.push(pg); let n = 0;
  const rpc = async (name, ...args) => (await pg.query(`select ${name}(${args.map((_, i) => `$${i + 1}`)}) j`, args)).rows[0].j, all = async (t, order = "id") => (await pg.query(`select to_jsonb(x) j from ${t} x order by ${order}`)).rows.map((r) => r.j);
  const report = (who, item, place, price) => rpc("price_observation_record", who, { actionId: uid(9000 + ++n), itemSlug: item, placeSlug: place, price, sourceKind: "user_report", observedAt: new Date(Date.now() - 3_600_000).toISOString() });
  const s = { pg, rpc, all, report, end: (who) => pg.query("delete from auth.users where id=$1", [who]), queue: () => rpc("dir_admin_price_queue", "pending"), shown: async (slug) => (await rpc("public_price_current", slug)).items };
  await pg.exec("select area_sync_changes('precios')");
  // Ana: two that wait for one place, one for another, one published by the team, one refused. Luis: one of the first place, of another price.
  await report(ANA, "arroz", "super-uno", 1000); await report(ANA, "arroz", "super-uno", 1500); await report(ANA, "arroz", "super-dos", 1000); const [yes, no] = [await report(ANA, "frijoles", "super-uno", 900), await report(ANA, "frijoles", "super-dos", 950)]; await report(LUIS, "arroz", "super-uno", 2000);
  for (const [o, decision] of [[yes, "publish"], [no, "reject"]]) await rpc("price_observation_moderate", ADMIN, { actionId: uid(9000 + ++n), observationId: o.observationId, decision, note: "Motivo del equipo" });
  if (sql) await pg.exec(sql);
  return s;
}
const everything = async (s) => ({ o: await s.all("price_observations"), a: await s.all("price_actions", "action_id"), e: await s.all("price_moderation_events") }), without = (rows, ...keys) => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !keys.includes(k))));
const refused = (s, sql) => assert.rejects(s.pg.exec(sql), /append-only|Invalid/, sql);

test("before 830 the identifier stays; applying it changes no row", async () => {
  const s = await site({ sql: null }), was = await everything(s); await s.pg.exec(SQL); assert.deepEqual(await everything(s), was); await s.pg.exec(UNDO);
  await s.end(ANA); assert.deepEqual(await everything(s), was); assert.ok(JSON.stringify(was.o).includes(ANA));
});

test("a deleted account leaves no identifier; its prices and what others reported stay", async () => {
  const s = await site(), was = await everything(s), [queue, shown] = [await s.queue(), await s.shown("super-uno")]; await s.end(ANA); const now = await everything(s);
  assert.ok(!JSON.stringify(now).includes(ANA)); assert.deepEqual(await s.all("dir_account_leftovers", "part"), []);
  assert.deepEqual(without(now.o, "reporter_id", "actor_id"), without(was.o, "reporter_id", "actor_id"), "price, state, dates, and who decided"); assert.deepEqual(without(now.a, "actor_id"), without(was.a, "actor_id")); assert.deepEqual(now.e, was.e);
  for (const [i, o] of was.o.entries()) if (o.reporter_id === ANA) { assert.match(now.o[i].reporter_id, MARK); assert.equal(now.o[i].actor_id, now.o[i].reporter_id); } else assert.deepEqual(now.o[i], o);
  for (const [i, a] of was.a.entries()) if (a.actor_id === ANA) assert.match(now.a[i].actor_id, MARK); else assert.deepEqual(now.a[i], a);
  // One person is still one, and their reports of other places are not joined.
  assert.equal(new Set(now.o.filter((o) => MARK.test(o.reporter_id)).map((o) => o.reporter_id)).size, 4); assert.equal(new Set(now.a.filter((a) => MARK.test(a.actor_id)).map((a) => a.actor_id)).size, 5);
  assert.deepEqual(await s.queue(), queue, "the same queue, with the same number of people"); assert.deepEqual((await s.shown("super-uno")).map((x) => x.current?.price), shown.map((x) => x.current?.price)); assert.equal(shown.length, 1);
});

test("two people who agree are still two: one of them deleted their account", async () => {
  const s = await site(); await s.end(ANA); await s.report(EVA, "arroz", "super-uno", 1000);
  const [rice] = (await s.shown("super-uno")).filter((x) => x.item.slug === "arroz"); assert.deepEqual([rice.current.price, rice.current.confidence], [1000, "community_verified"]);
  // The team can still decide what was left.
  const [left] = (await s.queue()).filter((q) => q.price === 1500); await s.rpc("price_observation_moderate", ADMIN, { actionId: uid(9900), observationId: left.observationId, decision: "reject" }); assert.ok(!(await s.queue()).some((q) => q.price === 1500));
});

test("nothing else can be changed, with the account or without it", async () => {
  const s = await site(), mark = "11111111-1111-8111-a111-111111111111", of = (who) => `where reporter_id='${who}'`; await s.pg.exec("set role service_role");
  await refused(s, `update price_observations set reporter_id='${mark}',actor_id='${mark}' ${of(LUIS)}`); // his account exists
  await s.pg.exec("reset role"); await s.end(ANA); const [o] = (await s.all("price_observations")).filter((x) => MARK.test(x.reporter_id)), row = `where id='${o.id}'`;
  for (const set of [`reporter_id='${mark}',actor_id='${mark}'`, `reporter_id='${LUIS}'`, `reporter_id='${LUIS}',actor_id='${LUIS}'`, "price=1", "action_id=gen_random_uuid()", "observed_at=now()"]) await refused(s, `update price_observations set ${set} ${row}`);
  await refused(s, `delete from price_observations ${row}`); await refused(s, "truncate price_observations cascade");
  for (const sql of [`update price_actions set actor_id='${mark}' where actor_id='${LUIS}'`, `update price_actions set actor_id='${mark}'`, "update price_actions set result='{}'", "delete from price_actions", "update price_moderation_events set actor_id=null"]) await refused(s, sql);
  // An account that no longer exists: the mark alone, never with another change nor for another person.
  await s.pg.exec("set session_replication_role=replica"); await s.pg.exec(`update price_observations set reporter_id='${OLD}',actor_id='${OLD}' ${of(LUIS)};update price_actions set actor_id='${OLD}' where actor_id='${LUIS}'`); await s.pg.exec("set session_replication_role=origin");
  for (const set of [`reporter_id='${mark}',actor_id='${mark}',price=1`, `reporter_id='${mark}'`, `reporter_id='${EVA}',actor_id='${EVA}'`, `reporter_id='${mark}',actor_id='${mark}',moderation_status='published'`]) await refused(s, `update price_observations set ${set} ${of(OLD)}`);
  await refused(s, `update price_actions set actor_id='${mark}',input='{}' where actor_id='${OLD}'`); await refused(s, `update price_actions set actor_id='${EVA}' where actor_id='${OLD}'`);
  // Only the process of the deletion can run it, and never for an account that exists.
  await assert.rejects(s.rpc("dir_account_erase_prices", LUIS), /still exists/);
  for (const role of ["anon", "authenticated", "service_role"]) { await s.pg.exec(`set role ${role}`); await assert.rejects(s.rpc("dir_account_erase_prices", OLD), /permission denied/); await s.pg.exec("reset role"); }
});

test("it can be repeated: the deletion, the part alone, the file and the accounts deleted before", async () => {
  const s = await site(); await s.end(ANA); const now = await everything(s);
  await s.rpc("dir_account_erase", ANA); await s.rpc("dir_account_erase_prices", ANA); await s.pg.exec(SQL); assert.deepEqual(await everything(s), now);
  const count = "select count(distinct reporter_id)::int n from price_observations o where substr(reporter_id::text,15,1)<>'8' and not exists(select 1 from profiles p where p.id=o.reporter_id)", n = async () => (await s.pg.query(count)).rows[0].n; assert.equal(await n(), 0);
  // Deleted before 830: the two lines of docs/infra/precios-d1.md.
  await s.pg.exec(UNDO); await s.end(LUIS); assert.equal(await n(), 1); await s.pg.exec(SQL); assert.equal(await n(), 1);
  const doc = readFileSync("docs/infra/precios-d1.md", "utf8").split("\n").filter((l) => /^select .*reporter_id/.test(l)); assert.equal(doc.length, 2); assert.equal((await s.pg.query(doc[0])).rows[0].count, 1); await s.pg.query(doc[1]); assert.equal(await n(), 0); assert.ok(!JSON.stringify(await everything(s)).includes(LUIS));
});

test("if it fails, the account is deleted anyway and it is finished later", async () => {
  const s = await site(); await s.pg.exec("create function broken() returns trigger language plpgsql as $$begin raise exception 'broken';end $$;create trigger broken before update on price_actions for each row execute function broken()");
  await s.end(ANA); assert.deepEqual((await s.all("dir_account_leftovers", "part")).map((l) => [l.profile_id, l.part]), [[ANA, "prices"]]); assert.equal((await s.pg.query("select count(*)::int n from profiles where id=$1", [ANA])).rows[0].n, 0);
  await s.pg.exec("drop trigger broken on price_actions"); assert.equal(await s.rpc("dir_account_erase_leftovers"), 0); assert.ok(!JSON.stringify(await everything(s)).includes(ANA)); assert.deepEqual(await s.all("dir_account_leftovers", "part"), []);
});

test("the copy is told of the reports of the queue, and only of those", async () => {
  const s = await site(), noted = async () => (await s.pg.query("select tbl,k from area_sync_log where area='precios'")).rows; await s.pg.exec("delete from area_sync_log"); await s.end(ANA); const left = await noted();
  assert.deepEqual([...new Set(left.map((l) => l.tbl))], ["price_report_queue"]); assert.ok(left.length >= 4);
  for (const role of ["anon", "authenticated"]) { await s.pg.exec(`set role ${role}`); await assert.rejects(s.pg.query("select 1 from price_observations"), /permission denied/); await s.pg.exec("reset role"); }
});
