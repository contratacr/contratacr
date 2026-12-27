// Run: node --test tests/direct-chat/barra-d1.test.mjs
// What the bar shows of its own account, from D1 (docs/infra/barra-d1.md): 808, 813, 847 and 848 as shipped on an in-memory Postgres, the real D1 tables on
// SQLite, the real sync and the real routes. Only the door of the session is invented: `open` is what gateway.ts says of an account it confirmed in D1.
import assert from "node:assert/strict";
import { enLaFuente, tablasDe } from "./_fuente.mjs";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { HOST, bundler, client, d1, migration, part, read, uid } from "./_d1-primero.mjs";

const ANA = uid(1), LUIS = uid(2), RITA = uid(3), PRO = uid(80), PRO2 = uid(81);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test" });
console.error = console.warn = () => {};
const app = await bundler({ "@/lib/session/gateway": "const p=async()=>globalThis.__person;export const knownPerson=p,readingPerson=p,livePerson=p;export const knownSession=async()=>{const x=await p();return x&&{user:{id:x.id},role:'client',...(x.open?{open:true}:{})}};" })(`export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';
 export * as cuenta from './src/app/api/me/profile/route';export * as ficha from './src/app/api/me/professional/route';export {barAccount} from './src/lib/session/bar-copy';`);

const SCHEMA = async (pg) => {
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key,email text,full_name text,phone text,cedula text,avatar_url text,role text,is_disabled boolean default false);
   create table professionals(id uuid primary key,profile_id uuid unique not null references profiles(id) on delete cascade,business_name text,verification_status text,whatsapp text,rating_avg numeric);`);
  const done = new Set(); for (const area of ["catalogo", "eventos", "correo", "auditoria"]) for (const t of tablasDe(app.AREAS, area)) if (!done.has(t)) { done.add(t); await pg.exec(`create table ${t}(${Object.keys(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map((c) => `${c} text`)})`); }
  await pg.exec(migration("808")); await pg.exec(part(migration("813"), /create function public\.area_sync_pending[\s\S]*?\nend \$\$;/));
};
const base = await (async () => {
  const pg = new PGlite(); await SCHEMA(pg); const before = await pg.dumpDataDir("none");
  await pg.exec(migration("848")); await pg.exec(`grant all on profiles,professionals to service_role;
   insert into profiles(id,email,full_name,phone,cedula,avatar_url) values('${ANA}','ana@correo.cr','Ana Mora','88887777','101110111','https://foto/ana'),('${LUIS}','luis@correo.cr','Luis Rojas','86665555','202220222','https://foto/luis'),('${RITA}','rita@correo.cr','Rita Vega',null,null,null);
   insert into professionals(id,profile_id,business_name,verification_status,whatsapp) values('${PRO}','${LUIS}','Taller Luis','pending','86665555');`);
  const dump = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dump };
})();

// After D1 fails nobody asks it for a while: each test begins later than that.
const realNow = Date.now; let later = 0; Date.now = () => realNow() + later;
let s; const many = async (sql, args) => (await s.pg.query(sql, args)).rows, rpc = async (name, a) => { const r = await client(s, "cron", null).rpc(name, a); if (r.error) throw new Error(r.error.message); return r.data; };
const sql = (text, ...args) => globalThis.__d1.sql.prepare(text), set = (k, v) => sql("insert into copy_state(area,k,v) values('barra',?,?) on conflict(area,k) do update set v=excluded.v").run(k, String(v));
const start = async (dir = base.after, files = ["0001_areas", "0033_bar"]) => {
  later += 600_000; await s?.pg.close(); s = { pg: new PGlite({ loadDataDir: dir }), asked: [] }; await s.pg.exec("set timezone='UTC'"); globalThis.__d1 = d1(files); globalThis.__db = client(s, "cron", null); globalThis.__session = () => client(s, "db", null); globalThis.__person = null;
  process.env.BAR_D1_SYNC = process.env.BAR_D1_READ = "0";
};
const minute = async () => assert.equal((await app.syncArea(globalThis.__d1, rpc, "barra", HOST)).reason, undefined);
const on = async () => {
  process.env.BAR_D1_SYNC = "1"; for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, "barra", HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; }
  process.env.BAR_D1_READ = "1"; set("fresh_at", Date.now()); set("scope", "all"); s.asked.length = 0;
};
const as = (id, open = true) => { globalThis.__person = id && { id, ...(open ? { open: true } : {}) }; };
const get = async (route, query) => { const r = await app[route].GET(new Request(`https://site.test/api/me/x?campos=${query}`)); return { status: r.status, ...(await r.json()) }; };
const patch = async (route, body) => (await app[route].PATCH(new Request("https://site.test/api/me/x", { method: "PATCH", headers: { origin: "https://site.test", "sec-fetch-site": "same-origin", "content-type": "application/json" }, body: JSON.stringify(body) }))).status;
const both = async () => [await get("cuenta", "avatar"), await get("ficha", "resumen")];
const same = async (m) => { const show = (r) => JSON.stringify(Object.entries(r).sort()); assert.deepEqual(sql("select * from bar_accounts").all().map((r) => show(app.decodeRow("bar_accounts", r))).sort(), (await many("select to_jsonb(t) j from bar_accounts t")).map((r) => show(r.j)).sort(), m); };
beforeEach(() => start()); after(() => s.pg.close());

test("the three lists of columns are the same, and nothing private of the account is in them", async () => {
  const spec = Object.keys(app.TABLES.bar_accounts).sort(); assert.deepEqual((await many("select column_name c from information_schema.columns where table_name='bar_accounts'")).map((r) => r.c).sort(), spec);
  assert.deepEqual(sql("select name from pragma_table_info('bar_accounts')").all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), spec);
  await on(); await same();
  // The hour of the copy is left out, once seen that it is only that: in microseconds, some have an "8888" of their own.
  const rows = sql("select * from bar_accounts").all().map(({ _at, ...row }) => { assert.ok(Number.isSafeInteger(_at) && Math.abs(_at / 1000 - Date.now()) < 3_600_000, String(_at)); return row; });
  assert.equal(rows.length, 3); const all = JSON.stringify(rows); for (const x of ["correo.cr", "8888", "8666", "101110111", "Ana Mora"]) assert.ok(!all.includes(x), x);
});

test("the same answer from the copy as from the database, without asking it; without the copy it is as before", async () => {
  const all = async () => { const out = []; for (const id of [ANA, LUIS, RITA]) { as(id); out.push(await both()); } return out; }, before = await all();
  assert.equal(globalThis.__d1.queries, 0, "off, D1 is not touched"); assert.equal(s.asked.length, 6); assert.equal(before[1][1].professional.business_name, "Taller Luis");
  await on(); assert.deepEqual(await all(), before); assert.deepEqual(s.asked, []);
});

test("each person reads only their own, whatever the request says", async () => {
  await on(); as(ANA); const r = await app.cuenta.GET(new Request(`https://site.test/api/me/profile?campos=avatar&id=${LUIS}&userId=${LUIS}`)); assert.deepEqual(await r.json(), { profile: { avatar_url: "https://foto/ana" } }); assert.equal((await get("ficha", "resumen")).professional, null);
  as(LUIS); assert.equal((await get("ficha", "resumen")).professional.id, PRO); as(null); assert.deepEqual((await both()).map((x) => x.status), [401, 401]); assert.deepEqual(s.asked, []);
  assert.equal(await app.barAccount(`${ANA}' or '1'='1`), null);
});

test("the bar in one question: the same business as before, from the copy or from the database, and only the own", async () => {
  const ask = async () => { const out = []; for (const id of [ANA, LUIS, RITA]) { as(id); const r = await get("ficha", `barra&id=${LUIS}`); assert.deepEqual(r.professional, (await get("ficha", "resumen")).professional); assert.equal(r.role, "client"); out.push(r); } return out; }, before = await ask();
  assert.equal(before[1].professional.id, PRO); assert.equal(before[0].professional, null); await on(); assert.deepEqual(await ask(), before); assert.deepEqual(s.asked, []);
  as(LUIS, false); assert.deepEqual(await get("ficha", "barra"), before[1]); assert.deepEqual(s.asked, ["db:professionals"], "not confirmed in D1: the database"); as(null); assert.equal((await get("ficha", "barra")).status, 401);
});

test("an account that was not confirmed open and with its second factor is asked about in the database", async () => {
  await on(); as(ANA, false); await both(); assert.deepEqual(s.asked, ["db:profiles", "db:professionals"]);
  // The page: the closed account, before the copy; the missing second factor, before all of it.
  const page = read("src/app/[locale]/layout.tsx"); assert.match(page, /cerrada \? null : await withPromiseTimeout\(barAccount\(initialUser\.id\), 500/); assert.match(page, /if \(supabase && initialUser && !initialMfa\.required\) \{/); assert.equal(page.split("barAccount(").length, 2);
});

test("`scope`, an old copy, a held one, an unknown account, a long photo or D1 down: the database answers", async () => {
  await on(); as(LUIS); const right = await both(), falls = async (m) => { s.asked.length = 0; assert.deepEqual(await both(), right, m); assert.deepEqual(s.asked, ["db:profiles", "db:professionals"], m); };
  set("scope", "off"); await falls("scope"); set("scope", "all"); await both(); assert.equal(s.asked.length, 2, "and back");
  set("fresh_at", 1); await falls("old"); set("fresh_at", Date.now()); set("hold", Date.now() + 1e6); await falls("held"); set("hold", 0); set("complete", 0); await falls("incomplete"); set("complete", 1);
  sql("delete from bar_accounts where id=?").run(LUIS); await falls("unknown");
  await s.pg.exec(`update profiles set avatar_url=repeat('x',3000) where id='${ANA}'`); await minute(); assert.equal(sql("select avatar_url v from bar_accounts where id=?").get(ANA).v, null); as(ANA); s.asked.length = 0; assert.equal((await get("cuenta", "avatar")).profile.avatar_url.length, 3000); assert.deepEqual(s.asked, ["db:profiles"]);
  globalThis.__d1.down = true; as(LUIS); await falls("down");
});

test("without 848 or without 0033 the database answers", async () => {
  await start(base.after, ["0001_areas"]); process.env.BAR_D1_SYNC = process.env.BAR_D1_READ = "1"; as(LUIS); assert.equal((await both())[1].professional.id, PRO); assert.equal(s.asked.filter((x) => x.startsWith("db:")).length, 2);
});

test("whoever changes their photo or business sees it in the next question, from the copy", async () => {
  await on(); as(LUIS); assert.equal(await patch("cuenta", { values: { avatar_url: "https://foto/nueva" } }), 200); s.asked.length = 0; assert.equal((await get("cuenta", "avatar")).profile.avatar_url, "https://foto/nueva"); assert.deepEqual(s.asked, []);
  assert.equal(await patch("ficha", { id: PRO, values: { business_name: "Taller Nuevo" } }), 200); s.asked.length = 0; assert.equal((await get("ficha", "resumen")).professional.business_name, "Taller Nuevo"); assert.deepEqual(s.asked, []); await same();
  for (const [f, n] of [["app/api/me/professional", 1], ["app/api/register/professional", 2]]) assert.equal(read(`src/${f}/route.ts`).split('refreshAreas("enlaces", "barra"').length - 1, n, f);
  assert.match(read("src/app/api/admin/users/[id]/datos/route.ts"), /refreshAreas\("barra"/);
  assert.match(read("src/lib/asistente/tools/crear/_comun.ts"), /async refrescarPerfiles\(\)\{[\s\S]{0,400}refreshAreas\('enlaces','barra'/); assert.match(read("src/lib/verification/run-verification.ts"), /if \(updateError \|\| !saved\) return "skipped";\n  await refreshAreas\("barra"/);
});

test("every change of any path reaches the copy, and what the bar does not show is not noted", async () => {
  await on(); const notes = async () => Number((await many("select count(*) n from area_sync_log where area='barra'"))[0].n);
  await s.pg.exec("update profiles set full_name='x',phone='1',is_disabled=true;update professionals set whatsapp='1',rating_avg=5"); assert.equal(await notes(), 0);
  for (const [m, q] of [["photo", `update profiles set avatar_url=null where id='${ANA}'`], ["new account", `insert into profiles(id) values('${uid(4)}')`], ["new business", `insert into professionals(id,profile_id,business_name,verification_status) values('${PRO2}','${ANA}','Soda Ana','pending')`],
    ["name", `update professionals set business_name='Otro' where id='${PRO2}'`], ["verified", `update professionals set verification_status='verified' where id='${PRO2}'`], ["another owner", `update professionals set profile_id='${RITA}' where id='${PRO2}'`], ["business gone", `delete from professionals where id='${PRO2}'`], ["account gone", `delete from profiles where id='${LUIS}'`]]) {
    await s.pg.exec(q); assert.ok(await notes() > 0, m); await minute(); await same(m); }
});

test("a note that fails does not stop somebody from registering, and does stop a change that would be believed wrongly", async () => {
  await on(); await s.pg.exec("alter table area_sync_log add constraint broken check(area<>'barra')"); await s.pg.exec(`insert into profiles(id) values('${uid(5)}')`);
  await assert.rejects(s.pg.exec(`update profiles set avatar_url='z' where id='${ANA}'`), /broken/); await assert.rejects(s.pg.exec(`delete from professionals where id='${PRO}'`), /broken/);
});

test("nobody else can read the view or call the functions", async () => {
  for (const role of ["anon", "authenticated"]) {
    assert.equal((await many(`select has_table_privilege('${role}','bar_accounts','select') p`))[0].p, false); assert.equal((await many(`select has_function_privilege('${role}','area_sync_note_bar()','execute') p`))[0].p, false);
  }
  assert.equal((await many("select has_table_privilege('service_role','bar_accounts','select') p"))[0].p, true); assert.equal((await many("select has_table_privilege('service_role','bar_accounts','update') p"))[0].p, false);
});

test("more than thirty areas fit in one question; undoing 848 leaves it all as it was", async () => {
  const ask = (n) => many("select area_sync_pending($1) j", [Array.from({ length: n }, () => "barra")]); await ask(app.AREA_NAMES.length); assert.ok(app.AREA_NAMES.length > 30); await ask(60); await assert.rejects(ask(61), /Invalid sync request/);
  const shape = async () => (await many("select p.oid::regprocedure::text n,md5(prosrc) h,coalesce(proacl::text,'') a from pg_proc p where pronamespace='public'::regnamespace union all select tgrelid::regclass||'.'||tgname,'','' from pg_trigger where not tgisinternal union all select viewname,'','' from pg_views where schemaname='public' order by 1"));
  await s.pg.exec(read("docs/infra/rollback/848_bar_copies.sql")); const undone = await shape(), left = await many("select (select count(*) from area_sync_log where area='barra')+(select count(*) from area_sync_tables where area='barra')+(select count(*) from area_sync_state where area='barra') n"); assert.equal(Number(left[0].n), 0);
  await start(base.before); assert.deepEqual(undone, await shape());
});

test("the switches travel in the deploy", () => {
  assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"BAR"/); for (const k of ["SYNC", "READ"]) assert.ok(read(".github/workflows/cloudflare-compatibility.yml").includes(`BAR_D1_${k}: \${{ vars.BAR_D1_${k} }}`));
});
