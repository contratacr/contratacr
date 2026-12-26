// Run: node --test tests/direct-chat/contadores-do.test.mjs
// Visit and click counters in Durable Objects (docs/infra/contadores-do.md): the real object in the Workers runtime (workerd,
// through miniflare), the functions of 580, 599 and 821 as shipped on an in-memory Postgres (PGlite), the real D1 table on
// SQLite and the application's own routes with the switches off and on. Never a hosted database.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, ANA = uid(1), LUIS = uid(2), SODA = uid(11), TALLER = uid(12), CARRO = uid(21), MOTO = uid(22);
const DAY = 86_400_000, crDay = (ms = Date.now()) => new Date(ms - 6 * 3_600_000).toISOString().slice(0, 10), ago = (n) => crDay(Date.now() - n * DAY);
console.error = console.warn = () => {};

// ── The object, in workerd ──
const bundled = async (contents, plugins = [], options = {}) => (await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", target: "es2022", tsconfig: "tsconfig.json", plugins, ...options })).outputFiles[0].text;
const limites = await bundled(`import worker, { ContadorDeFicha as Base, LimiteDeUso } from "./cloudflare-worker-limites.js";
export { LimiteDeUso };
export class ContadorDeFicha extends Base {
  async limpiar(){ await this.alarm(); return this.ctx.storage.sql.exec("select day from visto order by day").toArray().map(r=>r.day); }
  async vacio(){ return (await this.ctx.storage.list()).size + this.ctx.storage.sql.exec("select name from sqlite_master where name in ('dia','visto')").toArray().length; }
}
export default worker;`, [], { external: ["cloudflare:workers"] });
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "limites", modules: true, script: limites, compatibilityDate: "2026-07-29",
  durableObjects: { LIMITES: { className: "LimiteDeUso", useSQLite: true }, COUNTERS: { className: "ContadorDeFicha", useSQLite: true } } }] }));
after(async () => { await pg?.close(); await mf.dispose(); });
const COUNTERS = await mf.getDurableObjectNamespace("COUNTERS", "limites");
// Every test gets its own objects: the same names would keep the counts of the one before.
let generation = 0;
const namespace = () => { const g = ++generation; return { idFromName: (name) => COUNTERS.idFromName(`${g}:${name}`), get: (id) => COUNTERS.get(id) }; };
let ns = namespace();
const object = (kind, id) => ns.get(ns.idFromName(`${kind}:${id}`));
const rows = async (kind, id) => (await object(kind, id).daily("2000-01-01", "2100-01-01")).map((r) => ({ ...r }));

// ── The application ──
const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:globalThis.__env});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>({});",
  "@/lib/supabase/get-user": "export const safeGetUser=async()=>globalThis.__user;export const knownPerson=safeGetUser;",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;",
  "@/lib/edge-cache/edge-marks": "export const edgeMarkExists=async()=>false;export const edgeMarkSet=async()=>{};export const edgeWindowHit=async()=>null;",
  "@/lib/directory/feature-flags": "export const DIR_ENABLED=true,DIRECTORY_LISTINGS_ENABLED=true,DIRECTORY_CLAIMS_ENABLED=true;",
  "@/lib/pro/route-common": `export const proSameOrigin=()=>true,proRouteHeaders={};export const proBoundedJson=async(r)=>r.json();
    export const proActor=async()=>globalThis.__user?{user:globalThis.__user,db:globalThis.__db}:{error:new Response(null,{status:401})};`,
  "@/lib/directory/public-route": `export const dirEnabledOnly=()=>null,dirPepper=()=>"pepper";export const dirDeviceId=async()=>globalThis.__device;
    export const hmacHex=async(_,v)=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v)))].map(b=>b.toString(16).padStart(2,"0")).join("");
    export const dirOk=(d)=>Response.json(d),dirFail=(s,r)=>Response.json({reason:r},{status:s}),dirDbError=()=>Response.json({},{status:500});`,
};
const stubs = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} };
const file = join(mkdtempSync(join(tmpdir(), "contadores-")), "app.mjs");
writeFileSync(file, await bundled(`export * from './src/lib/counters/server';export * from './src/lib/counters/sync';
 export * as ficha from './src/app/api/lugar/[slug]/actividad/route';export * as anuncio from './src/app/api/anuncios/[code]/vista/route';
 export * as metricas from './src/app/api/pro/dir-listing-metrics/route';`, [stubs], { platform: "node", external: ["next", "next/*", "react"] }));
const app = await import(file);

// ── Supabase: the tables and functions of 580 and 599 ──
const m580 = readFileSync("supabase/migrations/580_dir_place_activity.sql", "utf8"), m599 = readFileSync("supabase/migrations/599_dir_listing_financing_metrics.sql", "utf8");
const m821 = readFileSync("supabase/migrations/821_visit_counter_ids.sql", "utf8"), undo821 = readFileSync("docs/infra/rollback/821_visit_counter_ids.sql", "utf8");
const create = (sql, name) => sql.match(new RegExp(`create table if not exists public\\.${name}\\([\\s\\S]*?\\n\\);`))[0].replace(/\s+references\s+public\.\w+\(\w+\)(\s+on delete cascade)?/g, "");
const fn = (sql, name) => sql.match(new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?\\nend \\$\\$;|create or replace function public\\.${name}\\([\\s\\S]*?\\$\\$;`))[0];
const base = await (async () => {
  const pg = new PGlite();
  await pg.exec(`create table dir_places(id uuid primary key,slug text,name text,status text);
   create table dir_place_managers(place_id uuid,user_id uuid,status text);
   create table dir_listings(id uuid primary key,public_code text,status text,moderation_status text,expires_at timestamptz,seller_profile_id uuid,vertical text,updated_at timestamptz default now());
   create table dir_listing_requests(listing_id uuid,kind text,created_at timestamptz);
   create table dir_reviews(place_id uuid,moderation_status text,created_at timestamptz,rating int,owner_reply text);
   ${["dir_place_activity_daily", "dir_place_activity_seen"].map((t) => create(m580, t)).join("\n")}
   ${["dir_listing_activity_daily", "dir_listing_activity_seen", "dir_listing_saves"].map((t) => create(m599, t)).join("\n")}
   create function dir_tool_authorize(p_actor uuid,p_member uuid,p_place uuid,p_mode text) returns dir_places language plpgsql as $$
    declare p dir_places;begin select x.* into p from dir_places x join dir_place_managers m on m.place_id=x.id and m.user_id=p_actor and m.status='active' where x.id=p_place;
    if p.id is null then raise exception 'Not yours' using errcode='42501';end if;return p;end $$;
   ${fn(m580, "dir_place_activity_record")}${fn(m580, "dir_owner_place_stats")}${fn(m599, "dir_listing_activity_record")}${fn(m599, "dir_listing_owner_metrics")}`);
  const dir = await pg.dumpDataDir("none"); await pg.close(); return dir;
})();

let pg, rpcs;
const many = async (sql, args) => (await pg.query(sql, args)).rows;
const db = { rpc: async (name, args) => {
  rpcs.push(name);
  const keys = Object.keys(args);
  try { return { data: (await many(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}`)}) j`, keys.map((k) => args[k])))[0].j, error: null }; }
  catch (e) { return { data: null, error: { message: e.message, code: e.code } }; }
} };
const SOURCE = { lugar: ["dir_place_activity_daily", "place_id", "dir_places"], anuncio: ["dir_listing_activity_daily", "listing_id", "dir_listings"] };
const source = {
  rows: async (kind, { until, only }, offset, limit) => { const [t, id] = SOURCE[kind]; return many(`select ${id}::text item,day::text "day",metric,count from ${t} where day ${only ? "=" : "<="} $1 order by ${id},day,metric offset $2 limit $3`, [only ?? until, offset, limit]); },
  existing: async (kind, ids) => (await many(`select id::text id from ${SOURCE[kind][2]} where id::text = any($1::text[])`, [ids])).map((r) => r.id),
};
function d1() {
  const sql = new DatabaseSync(":memory:");
  sql.exec(readFileSync("cloudflare/d1/datos/migrations/0012_visit_counters.sql", "utf8"));
  const prepare = (text, values = []) => ({ bind: (...v) => prepare(text, v), now: () => sql.prepare(text).run(...values),
    all: async () => ({ results: sql.prepare(text).all(...values).map((r) => ({ ...r })) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }) });
  return { sql, prepare: (t) => prepare(t), batch: async (list) => list.map((s) => s.now()) };
}
const q = (sql) => globalThis.__env.DATOS_D1.sql.prepare(sql).all().map((r) => ({ ...r }));
const state = (k) => q(`select v from activity_state where k='${k}'`)[0]?.v;
const env = (extra = {}) => ({ COUNTERS: ns, DATOS_D1: globalThis.__env.DATOS_D1, COUNTERS_DO_WRITE: "1", ...extra });

beforeEach(async () => {
  delete process.env.COUNTERS_DO_WRITE; delete process.env.COUNTERS_DO_READ;
  await pg?.close(); pg = new PGlite({ loadDataDir: base });
  await pg.exec(m821);
  await pg.exec(`insert into dir_places values('${SODA}','soda','Soda','published'),('${TALLER}','taller','Taller','published');
   insert into dir_place_managers values('${SODA}','${ANA}','active'),('${TALLER}','${LUIS}','active');
   insert into dir_listings(id,public_code,status,moderation_status,seller_profile_id,vertical) values('${CARRO}','abc234','published','clear','${ANA}','vehiculos'),('${MOTO}','def456','published','clear','${LUIS}','vehiculos');`);
  ns = namespace(); rpcs = []; globalThis.__db = db; globalThis.__user = null; globalThis.__device = "device-1";
  globalThis.__env = { COUNTERS: ns, DATOS_D1: d1() };
});
const on = (read = false) => { process.env.COUNTERS_DO_WRITE = "1"; if (read) process.env.COUNTERS_DO_READ = "1"; };
const signed = () => (globalThis.__user ? { cookie: "sb-demo-auth-token=x" } : {});
const visit = async (slug, metric = "view") => (await app.ficha.POST(new Request("https://site.test/x", { method: "POST", headers: signed(), body: JSON.stringify({ metric }) }), { params: Promise.resolve({ slug }) })).json();
const look = async (code) => (await app.anuncio.POST(new Request("https://site.test/x", { method: "POST", headers: { ...signed(), "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors" } }), { params: Promise.resolve({ code }) })).json();

test("off: the database counts alone, and the answer is the one of before", async () => {
  assert.deepEqual(await visit("soda"), { counted: true });
  assert.deepEqual(await visit("soda"), { counted: false });
  await look("abc234");
  assert.deepEqual(await rows("lugar", SODA), []);
  assert.deepEqual(await rows("anuncio", CARRO), []);
  assert.deepEqual(q("select * from activity_daily"), []);
});
test("writing to both: once per device and day, never the own business, and the same totals", async () => {
  on();
  assert.deepEqual(await visit("soda"), { counted: true });
  assert.deepEqual(await visit("soda"), { counted: false });
  await visit("soda", "call");
  globalThis.__device = "device-2"; await visit("soda");
  globalThis.__device = "device-3"; globalThis.__user = { id: ANA }; assert.deepEqual(await visit("soda"), { counted: false });
  await look("abc234");// her own listing
  globalThis.__user = null; await look("abc234"); await look("abc234"); await visit("no-existe");
  assert.deepEqual(await rows("lugar", SODA), [{ day: crDay(), metric: "call", count: 1 }, { day: crDay(), metric: "view", count: 2 }]);
  assert.deepEqual(await rows("anuncio", CARRO), [{ day: crDay(), metric: "view", count: 1 }]);
  assert.deepEqual(await rows("lugar", TALLER), []);
  assert.deepEqual((await source.rows("lugar", { only: crDay() }, 0, 10)).map((r) => [r.metric, r.count]), [["call", 1], ["view", 2]]);
  assert.deepEqual(q("select kind,metric,count from activity_daily order by 1,2"), [{ kind: "anuncio", metric: "view", count: 1 }, { kind: "lugar", metric: "call", count: 1 }, { kind: "lugar", metric: "view", count: 2 }]);
});
test("an object that fails changes nothing for the visitor", async () => {
  on();
  globalThis.__env.COUNTERS = { idFromName: () => 1, get: () => ({ count: async () => { throw new Error("down"); } }) };
  assert.deepEqual(await visit("soda"), { counted: true });
  assert.equal((await source.rows("lugar", { only: crDay() }, 0, 10))[0].count, 1);
});
test("the device keys last three days and the totals stay", async () => {
  const o = object("lugar", SODA), h = (c) => c.repeat(64);
  await o.count(ago(5), "view", h("a")); await o.count(ago(3), "view", h("b")); await o.count(crDay(), "view", h("c"));
  assert.deepEqual(await o.limpiar(), [ago(3), crDay()]);
  assert.deepEqual((await rows("lugar", SODA)).map((r) => r.day), [ago(5), ago(3), crDay()]);
  await o.erase();
  assert.equal(await object("lugar", SODA).vacio(), 0);
  await assert.rejects(async () => { await object("lugar", SODA).count("hoy", "view", h("a")); });
});

const history = () => pg.exec(`insert into dir_place_activity_daily values('${SODA}','${ago(40)}','view',7),('${SODA}','${ago(2)}','view',5),('${SODA}','${ago(2)}','call',2),('${TALLER}','${ago(2)}','view',9);
 insert into dir_listing_activity_daily values('${CARRO}','${ago(2)}','view',4);`);
const stats = async (actor, place) => (await db.rpc("dir_owner_place_stats", { p_actor: actor, p_member: null, p_place: place, p_days: 30 }));
const clockAt = (days, hourCR = 3) => () => Date.parse(`${ago(-days)}T${String(hourCR + 6).padStart(2, "0")}:00:00Z`);
/** The cron, without the 15 minutes of silence that would start it over. */
const run = async (clock) => { if (state("beat")) globalThis.__env.DATOS_D1.sql.prepare("update activity_state set v=? where k='beat'").run(String(clock() - 60_000)); await app.runCounterSync(env(), source, clock); };

test("history comes in once the first day is closed; then the figures of the owner and the panel are the same", async () => {
  on(true); await history(); await visit("soda");
  await app.runCounterSync(env(), source);
  const today = await stats(ANA, SODA);
  assert.equal(state("ready"), "0");
  assert.equal(await app.placeStatsFrom(today.data, SODA), today.data, "not ready: the database answers");
  assert.equal(await app.placeActivitySummary(ago(60)), null);
  for (let i = 0; i < 3; i++) await run(clockAt(1, 12));
  assert.equal(state("ready"), "1");
  globalThis.__env.DATOS_D1.sql.prepare("update activity_state set v=? where k='beat'").run(String(Date.now()));
  const fromDatabase = (await stats(ANA, SODA)).data, fromObject = await app.placeStatsFrom(fromDatabase, SODA);
  assert.notEqual(fromObject, fromDatabase);
  assert.deepEqual(fromObject, fromDatabase);
  assert.equal(fromObject.totals.view, 6); assert.equal(fromObject.previous.view, 7);
  assert.equal((await app.placeActivitySummary(ago(60))).reduce((n, r) => n + r.count, 0), 24);
  // The cron stopped: back to the database.
  globalThis.__env.DATOS_D1.sql.prepare("update activity_state set v='1' where k='beat'").run();
  assert.equal(await app.placeStatsFrom(fromDatabase, SODA), fromDatabase);
  delete process.env.COUNTERS_DO_READ;
  assert.equal(await app.placeActivitySummary(ago(60)), null);
});
test("each closed day is compared, written down and set to the database's figure", async () => {
  on(); await history(); await app.runCounterSync(env(), source);
  for (let i = 0; i < 3; i++) await run(clockAt(1, 12));
  // The next day: one visit that only the database has, and one that only the object has.
  await pg.exec(`insert into dir_place_activity_daily values('${SODA}','${ago(-1)}','view',3),('${TALLER}','${ago(-1)}','call',1);`);
  await object("lugar", SODA).set([{ day: ago(-1), metric: "view", count: 2 }, { day: ago(-1), metric: "menu", count: 1 }]);
  await object("lugar", TALLER).set([{ day: ago(-1), metric: "call", count: 1 }]);
  await run(clockAt(2, 12));
  assert.equal(state("compared"), undefined, "only between 2 and 5 a.m.");
  await run(clockAt(2));
  assert.deepEqual(JSON.parse(state("last_compare")).differences, 2);
  assert.deepEqual(q("select metric,source,object from activity_diff order by metric"), [{ metric: "menu", source: 0, object: 1 }, { metric: "view", source: 3, object: 2 }]);
  assert.deepEqual((await rows("lugar", SODA)).filter((r) => r.day === ago(-1)).map((r) => [r.metric, r.count]), [["menu", 0], ["view", 3]]);
  assert.equal(q(`select count from activity_daily where item='${SODA}' and day='${ago(-1)}' and metric='view'`)[0].count, 3);
});
test("a comparison that stopped halfway does not make the next day skip anything", async () => {
  on(); await history(); await app.runCounterSync(env(), source);
  for (let i = 0; i < 3; i++) await run(clockAt(1, 12));
  await pg.exec(`insert into dir_place_activity_daily values('${SODA}','${ago(-1)}','view',3);`);
  // As a window that closed with an older day half done: its place is past every key.
  for (const [k, v] of [["compare_day", ago(5)], ["compare_after", "zzz"], ["compare_differences", "7"]]) globalThis.__env.DATOS_D1.sql.prepare("insert or replace into activity_state values(?,?)").run(k, v);
  await run(clockAt(2));
  assert.equal(JSON.parse(state("last_compare")).differences, 1);
  assert.deepEqual((await rows("lugar", SODA)).filter((r) => r.day === ago(-1)).map((r) => r.count), [3]);
});
test("switched off and on again: what was counted meanwhile is brought again", async () => {
  on(); await history(); await app.runCounterSync(env(), source);
  for (let i = 0; i < 3; i++) await run(clockAt(1, 12));
  await pg.exec(`insert into dir_place_activity_daily values('${TALLER}','${ago(-1)}','view',8);`);
  await app.runCounterSync(env(), source, clockAt(3, 12));// two days without the cron
  assert.equal(state("ready"), "0");
  for (let i = 0; i < 3; i++) await run(clockAt(4, 12));
  assert.equal(state("ready"), "1");
  assert.deepEqual((await rows("lugar", TALLER)).map((r) => r.count), [9, 8]);
});
test("a deleted account keeps what the database keeps; a place whose row is gone loses its counters", async () => {
  on(); await history(); await app.runCounterSync(env(), source);
  for (let i = 0; i < 3; i++) await run(clockAt(1, 12));
  // As account deletion leaves it (819): the row stays, without its data.
  await pg.exec(`update dir_places set status='removed',name='Cuenta eliminada' where id='${SODA}';delete from dir_place_managers where place_id='${SODA}';
   delete from dir_places where id='${TALLER}';delete from dir_place_activity_daily where place_id='${TALLER}';`);
  for (let i = 0; i < 4; i++) await run(clockAt(2));
  assert.equal((await rows("lugar", SODA)).length, 3);
  assert.deepEqual(await rows("lugar", TALLER), []);
  assert.deepEqual(q("select distinct item from activity_daily where kind='lugar'"), [{ item: SODA }]);
});
test("another account reads only its own figures", async () => {
  on(true); await history(); await app.runCounterSync(env(), source);
  for (let i = 0; i < 3; i++) await run(clockAt(1, 12));
  globalThis.__env.DATOS_D1.sql.prepare("update activity_state set v=? where k='beat'").run(String(Date.now()));
  assert.equal((await stats(LUIS, SODA)).error.code, "42501", "the database refuses before any object is asked");
  const page = readFileSync("src/app/[locale]/dashboard/negocio/estadisticas/page.tsx", "utf8");
  assert.match(page, /r&&!r\.error\?await placeStatsFrom\(/);
  await object("anuncio", CARRO).set([{ day: ago(2), metric: "view", count: 40 }]);
  const mine = async (user) => { globalThis.__user = user; return app.metricas.GET(new Request("https://site.test/api/pro/dir-listing-metrics?vertical=vehiculos&days=30")); };
  assert.equal((await mine(null)).status, 401);
  assert.deepEqual((await (await mine({ id: LUIS })).json()).items.map((i) => [i.listingId, i.views]), [[MOTO, 0]]);
  assert.deepEqual((await (await mine({ id: ANA })).json()).items.map((i) => [i.listingId, i.views]), [[CARRO, 40]]);
  // The Worker of the objects answers nothing by itself.
  assert.equal((await (await mf.getWorker("limites")).fetch("http://x/")).status, 404);
});
test("the history is read from the database with the service key, a page at a time", async () => {
  const asked = [], real = globalThis.fetch;
  globalThis.fetch = async (url, init) => { asked.push([url, init.headers.apikey]); return Response.json([{ id: SODA }]); };
  try {
    const rest = app.restSource({ NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service" });
    await rest.rows("lugar", { until: "2026-01-01" }, 200, 200); await rest.rows("anuncio", { only: "2026-01-02" }, 0, 1000);
    assert.deepEqual(await rest.existing("lugar", [SODA, TALLER]), [SODA]);
  } finally { globalThis.fetch = real; }
  assert.deepEqual(asked.map((a) => a[0].split("/rest/v1/")[1]), [
    "dir_place_activity_daily?select=item:place_id,day,metric,count&day=lte.2026-01-01&order=place_id,day,metric&offset=200&limit=200",
    "dir_listing_activity_daily?select=item:listing_id,day,metric,count&day=eq.2026-01-02&order=listing_id,day,metric&offset=0&limit=1000",
    `dir_places?select=id&id=in.(${SODA},${TALLER})`]);
  assert.ok(asked.every((a) => a[1] === "service"));
});
test("821 can be undone and applied again", async () => {
  await pg.exec(undo821);
  assert.deepEqual((await db.rpc("dir_place_activity_record", { p_slug: "soda", p_metric: "view", p_visitor: "a".repeat(64), p_actor: null })).data, { counted: true });
  await pg.exec(m821); await pg.exec(m821);
  assert.deepEqual((await db.rpc("dir_place_activity_record", { p_slug: "soda", p_metric: "view", p_visitor: "a".repeat(64), p_actor: null })).data, { counted: false, id: SODA, day: crDay() });
});
test("the binding is added only when the workflow deployed the objects", () => {
  const dir = mkdtempSync(join(tmpdir(), "contadores-bind-")), target = join(dir, "wrangler.jsonc");
  const bind = (extra) => { copyFileSync("wrangler.jsonc", target); execFileSync("node", ["scripts/cloudflare/counters-binding.mjs", target], { env: { PATH: process.env.PATH, ...extra }, stdio: "pipe" }); return readFileSync(target, "utf8"); };
  assert.equal(bind({ COUNTERS_DO_WRITE: "1" }), readFileSync("wrangler.jsonc", "utf8"));
  const bound = bind({ COUNTERS_WORKER: "contratacr-limites-preview" });
  assert.match(bound, /"COUNTERS","class_name":"ContadorDeFicha","script_name":"contratacr-limites-preview"/);
  assert.match(bound, /"COUNTERS_DO_WRITE": "1",\n    "COUNTERS_DO_READ": "0",/);
  for (const main of ["wrangler.jsonc", "wrangler.pro.jsonc", "wrangler.aux.jsonc"]) assert.doesNotMatch(readFileSync(main, "utf8"), /migrations|durable_objects/);
});
