// Run: node --test tests/direct-chat/comparador-d1.test.mjs   (COUNT=1 also prints what each screen asks and the rows that D1 looks at)
// The price comparator from its private copy (docs/infra/comparador-d1.md): the real SQL of the prices with 829 and 919 as shipped, on an in-memory
// Postgres (PGlite), the real D1 tables on SQLite, and the real functions of /precios, the menu and the assistant, off, comparing and on.
import assert from "node:assert/strict";
import { enLaFuente } from "./_fuente.mjs";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const HOST = "demo.supabase.co", uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, read = (f) => readFileSync(f, "utf8");
const [ANA, ADMIN] = [1, 9].map(uid);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true" });
console.error = console.warn = () => {};

const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1},ctx:{waitUntil:(p)=>{globalThis.__later.push(p);}}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "next/headers": "export const cookies=async()=>globalThis.__jar;",
  "@/lib/edge-cache/clean-cache": "export const cleanCache=(f)=>f;", "@/lib/edge-cache/public-rpc": "export const publicValue=(k,f)=>f();",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} };
const out = await build({ stdin: { contents: `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {writeArea} from './src/lib/data-d1';
 export * from './src/lib/directory/price-compare-server';export {pricesComparable} from './src/lib/directory/price-availability-server';export {gtinOk,normalizedPrice} from './src/lib/directory/d1/comparator-copy';export {readComparator} from './src/lib/directory/d1/comparator';`, resolveDir: process.cwd(), loader: "ts" },
  bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [plugin], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
const dir = mkdtempSync(join(tmpdir(), "comparador-d1-")); let copies = 0;
/** Every test with a bundle of its own: a failure makes the copy rest, and that is remembered. */
const load = () => { const f = join(dir, `app-${++copies}.mjs`); writeFileSync(f, out.outputFiles[0].text); return import(f); };
let app = await load();
const TABLES = app.AREAS.comparador.tables, AREAS = ["resenas", "negocio", "precios", "comparador"], KEYS = [...AREAS.map((a) => app.AREAS[a].sync), "COMPARE_D1_READ"], EVERY = app.AREA_NAMES.flatMap((a) => [app.AREAS[a].sync, app.AREAS[a].read]);

// ── Supabase: the real migrations; the tables of the other areas only so that 808 can be applied ──
const migration = (n) => read(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`);
const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key,full_name text,role text default 'client',is_disabled boolean default false);create table professionals(id uuid primary key,profile_id uuid);create table notifications(id uuid primary key,type text constraint notifications_type_check check(type = ANY (ARRAY['x'::text])));
   create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);create function content_is_held(text,uuid) returns boolean language sql as 'select false';
   create function pro_entitled(p_actor uuid) returns boolean language sql as 'select true';create function pro_has_module(p_owner uuid,p_module text) returns boolean language sql as 'select true';`);
  for (const n of [270, 271, 272, 273, 274, 275, 276, 277, 278, 279, 280, 282, 283, 284, 285, 286, 287, 288, 289, 290, 538, 540, 541, 547, 548, 581, 582, 603, 604, 680, 720, 750, 761, 770, 797]) await pg.exec(migration(n));
  const other = migration(808);
  for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  await pg.exec("grant select on all tables in schema public to service_role;grant all on profiles,professionals,reviews to service_role;grant execute on all functions in schema public to service_role;");
  for (const [t, key] of [["dir_listings", "id"], ["dir_listing_saves", "listing_id,profile_id"]]) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)},primary key(${key}))`); await pg.exec("grant select on dir_listings,dir_listing_saves to service_role");
  await pg.exec(other); for (const n of [809, 810, 812, 813, 814, 829]) await pg.exec(migration(n));
  // Of 848, only the question that it widens.
  await pg.exec(/create or replace function public\.area_sync_pending[\s\S]*?end \$\$;/.exec(migration(848))[0]);
  const before = await pg.dumpDataDir("none"); await pg.exec(migration(919)); const all = await pg.dumpDataDir("none"); await pg.close(); return { before, after: all };
})();

let pg, asked;
const admin = async (sql) => { await pg.exec(`reset role;${sql};set role service_role`); };
/** The part of supabase-js that these functions use. Every request is written down. */
function client() {
  const wrong = (e) => { if (process.env.SHOW) console.log(e.message); return { data: null, error: { message: e.message, code: e.code === "42883" ? "PGRST202" : e.code } }; };
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "", page = "";
    const name = (c) => { const [t, x] = c.split("."); return x ? `${{ price_stores: "s", price_items: "i" }[t]}.${x}` : `t.${c}`; }, cond = (c, op, v) => { args.push(v); where.push(`${name(c)} ${op} $${args.length}`); return q; };
    const q = { select(c) { cols = c; return q; }, eq: (c, v) => cond(c, "=", v), gt: (c, v) => cond(c, ">", v), in(c, v) { args.push(v); where.push(`${name(c)}=any($${args.length}::text[])`); return q; }, order(c) { order.push(`t.${c}`); return q; }, range(a, b) { page = ` limit ${b - a + 1} offset ${a}`; return q; },
      async run() {
        asked.push(table); if (globalThis.__down) return { data: null, error: { code: "57014", message: "down" } };
        const nested = cols.includes("("), catalogue = cols.includes("price_catalog"), w = `${where.length ? ` where ${where.join(" and ")}` : ""}${order.length ? ` order by ${order}` : ""}${page}`;
        try {
          if (!nested) return { data: (await pg.query(`select jsonb_build_object(${cols.split(",").map((c) => `'${c}',t.${c}`)}) j from public.${table} t${w}`, args)).rows.map((r) => r.j), error: null };
          const item = "slug,kind,name,presentation,gtin,unit_base,unit_qty,active,rx_required".split(",").map((c) => `'${c}',i.${c}`);
          return { data: (await pg.query(`select jsonb_build_object('price',t.price,'regular_price',t.regular_price,'source_url',t.source_url,'observed_at',t.observed_at,'store_id',t.store_id,'price_stores',jsonb_build_object('name',s.name,'vertical_id',s.vertical_id,'active',s.active),
           'price_items',jsonb_build_object(${item}${catalogue ? ",'price_catalog',jsonb_build_object('brand',c.brand,'category',c.category)" : ""})) j from public.price_offers_current t join public.price_stores s on s.id=t.store_id join public.price_items i on i.id=t.item_id${catalogue ? " join public.price_catalog c on c.item_id=i.id" : ""}${w}`, args)).rows.map((r) => r.j), error: null };
        } catch (e) { return wrong(e); }
      }, then: (ok, no) => q.run().then(ok, no) };
    return q;
  };
  return { from, rpc: async (name, a = {}) => {
    asked.push(name); if (globalThis.__down) return { data: null, error: { code: "57014", message: "down" } };
    const keys = Object.keys(a), json = (k) => k === "p_input" && !name.startsWith("area_sync");
    try { return { data: (await pg.query(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}${json(k) ? "::jsonb" : ""}`)}) j`, keys.map((k) => a[k]))).rows[0].j, error: null }; } catch (e) { return wrong(e); }
  } };
}
const rpc = async (name, a) => { const r = await client().rpc(name, a); if (r.error) throw new Error(`${name} ${r.error.code} ${r.error.message}`); return r.data; };

const FILES = ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0018_prices", "0029_message_objects", "0064_price_comparison"];
function d1(files = FILES) {
  const sql = new DatabaseSync(":memory:"); for (const f of files) sql.exec(read(`cloudflare/d1/datos/migrations/${f}.sql`));
  const prepare = (text, values = []) => ({ text, values, bind: (...v) => prepare(text, v), now: () => { if (globalThis.__d1down) throw new Error("D1 down"); return /^\s*(select|with)/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }; }, async all() { return this.now(); }, async run() { return this.now(); } });
  const db = { sql, uses: 0, batches: [], prepare: (t) => { db.uses++; return prepare(t); }, batch: async (list) => { db.batches.push(list); sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const D1 = () => globalThis.__d1.sql, state = (k, area = "comparador") => D1().prepare("select v from copy_state where area=? and k=?").get(area, k)?.v;
const setState = (k, v, area = "comparador") => D1().prepare("insert into copy_state(area,k,v) values(?,?,?) on conflict(area,k) do update set v=excluded.v").run(area, k, String(v));
const rowsOf = (table) => D1().prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));
const tally = () => Object.fromEntries(D1().prepare("select what,sum(n) n from message_shadow group by 1").all().map((r) => [r.what, r.n]));

// ── Products, places, prices in every state and what the stores publish: made up, always the same ──
let seed = 7; const random = (n) => (seed = (seed * 48271) % 2147483647) % n, pick = (l) => l[random(l.length)];
const word = (n) => [..."bcdfg"][n % 5] + "aeiou"[(n / 5 | 0) % 5] + "lmnrs"[(n / 25 | 0) % 5] + "aeiou"[n % 5], gtin = (n) => { const b = `74410${String(n).padStart(7, "0")}`, s = [...b].reduce((t, x, i) => t + x * (i % 2 ? 3 : 1), 0); return b + (10 - s % 10) % 10; };
const ITEMS = Array.from({ length: 60 }, (_, i) => ({ id: uid(1000 + i), slug: `producto-${i}`, kind: ["grocery", "grocery", "medicine", "generic"][i % 4], name: `${word(i)}${word(i * 7)}`, unit: ["kg", "g", "ml", "l", "unit"][i % 5], qty: [1, 350, 1500, 0.9, 3, 7, 125.5][i % 7], category: ["granos", "lacteos", "otc_dolor", "otros"][i % 4], brand: i % 3 ? `Marca${i % 5}` : null, gtin: i % 2 ? gtin(i) : null, active: i !== 20, rx: i === 22, listed: i !== 24 }));
const PLACES = Array.from({ length: 14 }, (_, i) => ({ id: uid(2000 + i), slug: `lugar-${i}`, name: `${word(i * 3)} Ñandú ${i}`, vertical: ["grocery", "pharmacy", "convenience"][i % 3], status: i === 5 ? "hidden" : i === 6 ? "draft" : i === 7 ? "closed_permanently" : "published", province: ["San José", "Limón", null, "Heredia"][i % 4] }));
const q = (v) => (v === null ? "null" : `'${String(v).replaceAll("'", "''")}'`), days = (n) => `now()+(${n})*interval '1 day'`;
/** One observation: `from` days ago it is valid, `left` days until it is old. */
const obs = (n, item, place, price, { kind = "business", status = "published", confidence = { business: "business", user_report: "community" }[kind] ?? "official", from = 1, left = 20, to = null, by = null, currency = "CRC" } = {}) =>
  `insert into price_observations(id,item_id,place_id,price,currency,source_kind,source_id,source_ref,observed_at,valid_from,valid_to,stale_after,reporter_id,action_id,actor_id,moderation_status,confidence,moderation_note,superseded_by)
   values('${uid(n)}','${item}','${place}',${price},'${currency}','${kind}','${{ business: "owner", user_report: "community", official_meic: "meic" }[kind]}','Ref interna',${days(-from)},${days(-from)},${to === null ? "null" : days(Math.max(to, 0.05 - from))},${days(left)},${kind === "user_report" ? q(ANA) : "null"},'${uid(n)}','${ADMIN}','${status}','${confidence}','Nota del equipo',${by ? `'${uid(by)}'` : "null"})`;
/** What must come out of no answer: what waits, was rejected, is of tomorrow, or is of a product or a place that is not shown. */
const SECRET = [55555.51, 55555.52, 55555.53, 55555.54, 55555.55, 55555.56, 55555.57];
const SEED = (() => {
  const l = [`insert into auth.users values('${ANA}'),('${ADMIN}')`, `insert into profiles(id,full_name,role) values('${ANA}','Ana Prueba','client'),('${ADMIN}','Equipo','admin')`];
  for (const p of PLACES) l.push(`insert into dir_places(id,slug,name,vertical_id,status,claim_status,admin_area_1,admin_area_2,locality) values('${p.id}','${p.slug}',${q(p.name)},'${p.vertical}','${p.status}','claimed',${q(p.province)},'Centro',null)`);
  for (const i of ITEMS) {
    l.push(`insert into price_items(id,slug,kind,name,presentation,gtin,unit_base,unit_qty,rx_required,active) values('${i.id}','${i.slug}','${i.kind}','${i.name}','Bolsa',${q(i.gtin)},'${i.unit}',${i.qty},${i.rx},${i.active})`);
    if (i.listed) l.push(`insert into price_catalog(item_id,brand,category,aliases,search_norm,source_id) values('${i.id}',${q(i.brand)},'${i.category}','{alias secreto}',dir_normalize(${q(`${i.name} Bolsa ${i.brand ?? ""}`)}),'contratacr')`);
  }
  let n = 5000;
  for (let k = 0; k < 420; k++) { const item = ITEMS[random(58)], place = pick(PLACES), kind = pick(["business", "user_report"]), from = random(60) + random(100) / 100; l.push(obs(n++, item.id, place.id, (random(900000) + 100) / 100, { kind, from, left: random(40) - 12 + 0.5, to: random(5) ? null : random(9) - 4 + 0.25, confidence: kind === "business" ? "business" : pick(["community", "community_verified"]), currency: random(12) ? "CRC" : "USD" })); }
  // Prices that another one replaced, days ago.
  for (let k = 0; k < 60; k++) { const item = ITEMS[random(58)], place = pick(PLACES), by = n++, from = random(70) + 2; l.push(obs(by, item.id, place.id, 7000 + k, { from }), obs(n++, item.id, place.id, 90 + k, { from: from + random(40) + 1, status: "superseded", by, left: 9 })); }
  const [item, place] = [ITEMS[1].id, PLACES[0].id];
  l.push(obs(n++, item, place, SECRET[0], { status: "pending", kind: "user_report" }), obs(n++, item, place, SECRET[1], { status: "rejected", from: 0.5 }), obs(n++, item, PLACES[1].id, SECRET[2], { from: -2 }), obs(n++, item, PLACES[5].id, SECRET[3]), obs(n++, ITEMS[20].id, place, SECRET[4]), obs(n++, ITEMS[22].id, place, SECRET[5]));
  const stores = ["walmart", "masxmenos", "maxipali", "sucre", "fischel", "labomba"];
  for (const i of ITEMS) for (const [k, s] of stores.entries()) if ((i.id.slice(-2) * 3 + k * 5) % 4 < 2) l.push(`insert into price_offers_current(item_id,store_id,price,regular_price,store_sku,source_url,observed_at,price_since,stale_after) values('${i.id}','${s}',${(random(500000) + 100) / 100},${random(3) ? "null" : 9999.95},'SKU-INTERNO','https://tienda.test/${i.slug}',${days(random(6) ? -0.5 : -3.5)},${days(-9)},${days(random(7) ? 2.5 : -0.5)})`);
  l.push(`insert into price_offers_current(item_id,store_id,price,source_url,observed_at,price_since,stale_after) values('${item}','megasuper',${SECRET[6]},'https://tienda.test/x',${days(-0.1)},${days(-9)},${days(2)})`, "update price_stores set active=false,note='Nota de la tienda' where id='megasuper'");
  return l.join(";");
})();
const start = async (data) => { await pg?.close(); pg = new PGlite({ loadDataDir: data }); await pg.exec("set timezone='UTC'"); await pg.exec(`set session_replication_role=replica;${SEED};set session_replication_role=origin`); await pg.exec("set role service_role"); };
beforeEach(async () => {
  EVERY.forEach((k) => delete process.env[k]); await start(base.after); asked = [];
  const m = new Map(); Object.assign(globalThis, { __d1: d1(), __db: client(), __later: [], __down: false, __d1down: false, __jar: { set: (k, v) => m.set(k, v), has: (k) => m.has(k) } });
  app = await load();
});
after(() => pg?.close());
async function fill(areas = AREAS) {
  for (const a of areas) {
    for (let i = 0; i < 12 && state("complete", a) !== "1"; i++) { const t = Date.now() + i * 60_000; assert.equal((await app.syncArea(globalThis.__d1, rpc, a, HOST, () => t)).reason, undefined, a); }
    assert.equal(state("complete", a), "1", a); setState("fresh_at", Date.now(), a);
  }
  asked.length = 0;
}
const on = async (scope = "all") => { KEYS.forEach((k) => { process.env[k] = "1"; }); await fill(); setState("scope", scope); };
const minute = async () => { for (const a of AREAS) await app.syncArea(globalThis.__d1, rpc, a, HOST); asked.length = 0; };
const counted = async () => { await Promise.all(globalThis.__later.splice(0)); await new Promise((r) => setTimeout(r, 20)); await Promise.all(globalThis.__later.splice(0)); };
const plain = (x) => JSON.parse(JSON.stringify(x ?? null), (k, v) => (k === "asOf" ? undefined : v));
/** The same question to the database, whatever the switches say. */
const fromDatabase = async (work) => { const kept = process.env.COMPARE_D1_READ; delete process.env.COMPARE_D1_READ; try { return plain(await work()); } finally { if (kept) process.env.COMPARE_D1_READ = kept; } };
/** What /precios, «Mi lista», the menu and the assistant ask. */
const some = ITEMS.filter((_, i) => i % 3 === 0 || [1, 20, 22, 24].includes(i));
const SCREENS = [
  ...[null, "grocery", "pharmacy"].flatMap((v) => [null, "granos", "otc_dolor", "no_existe"].map((c) => [`landing ${v} ${c}`, () => app.priceOverview(v, c, c ? 60 : 12)])),
  ...[null, "grocery", "pharmacy"].flatMap((v) => ["bolsa", "marca1 bolsa", "MÁRCA2", ITEMS[1].name.slice(0, 3), ITEMS[3].gtin, "zzzz", "a", "", "bolsa ' % _ \""].map((t) => [`search ${v} ${t}`, () => app.searchPriceItems(t, v)])),
  ...some.flatMap((i) => [["product", {}], ["province", { province: "san jose" }], ["section", { vertical: "grocery", sort: "price" }], ["pharmacy by name", { vertical: "pharmacy", sort: "place" }], ["range", { priceMin: 1000, priceMax: 5000, limit: 3 }]].map(([n, o]) => [`${n} ${i.slug}`, () => app.comparePrices(i.slug, o)])),
  ...some.flatMap((i) => [{}, { province: "Limón", days: 30 }, { vertical: "grocery", days: 400 }].map((o, k) => [`history ${k} ${i.slug}`, () => app.priceHistory(i.slug, o)])),
  ["list", () => app.basketPrices(ITEMS.slice(0, 30).map((i, k) => ({ slug: i.slug, qty: 1 + (k % 3) })).concat({ slug: "no-existe", qty: 1 }))], ["empty list", () => app.basketPrices([])], ["menu", () => app.pricesComparable()],
];

test("the lists of tables and columns are the same, and no person, note, code of a store or price that is not published is copied", async () => {
  const listed = (await pg.query("select tbl,cols from area_sync_tables where area='comparador'")).rows; assert.deepEqual(listed.map((r) => r.tbl).sort(), [...TABLES].sort());
  for (const { tbl, cols } of listed) {
    assert.deepEqual([...cols].sort(), Object.keys(app.TABLES[tbl]).sort(), tbl); assert.deepEqual(D1().prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), [...cols].sort(), `${tbl} in D1`);
    for (const { c, d } of (await pg.query("select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name=$1 and column_name=any($2)", [tbl, cols])).rows) assert.equal(app.TABLES[tbl][c], d === "boolean" ? "bool" : d === "text" ? "text" : d === "numeric" ? "num" : "id", `${tbl}.${c}`);
  }
  KEYS.forEach((k) => { process.env[k] = "1"; }); await fill(); const dump = JSON.stringify(TABLES.map(rowsOf));
  for (const secret of [ANA, ADMIN, "Nota", "SKU-INTERNO", "alias secreto", "Ref interna", ...SECRET.slice(0, 6)]) assert.ok(!dump.includes(String(secret)), String(secret));
});

test("the first load has the same rows, and every kind of change ends in the same rows", async () => {
  await admin(`update price_offers_current set store_sku='X' where item_id<>'${ITEMS[22].id}'`); KEYS.forEach((k) => { process.env[k] = "1"; }); await fill();
  const source = async (t) => (await pg.query(`select jsonb_build_object(${Object.keys(app.TABLES[t]).map((c) => `'${c}',${c}`)}) j from public.${t}`)).rows.map((r) => r.j), sorted = (l) => l.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();
  const same = async () => { for (const t of TABLES) { const want = await source(t); assert.ok(want.length >= 9, t); assert.deepEqual(sorted(rowsOf(t)), sorted(want), t); } }; await same();
  const notes = async () => (await pg.query("select tbl,count(*)::int n from area_sync_log where area='comparador' group by 1 order by 1")).rows.map((r) => `${r.tbl} ${r.n}`);
  // What the comparator does not show is no news.
  await admin(`update price_catalog set revision=revision+1,updated_at=now();update price_stores set note='Otra';update price_offers_current set store_sku='OTRO' where item_id<>'${ITEMS[22].id}'`); assert.deepEqual(await notes(), []);
  await rpc("price_feed_load", { p_input: { storeId: "walmart", observedAt: new Date().toISOString(), withCatalog: true, items: [{ slug: "producto-nuevo", kind: "grocery", name: "Producto nuevo", category: "otros", unitBase: "kg", unitQty: 1 }], offers: [{ itemSlug: "producto-nuevo", price: 1234.5, sourceUrl: "https://tienda.test/nuevo" }, { itemSlug: "producto-0", price: 77.25, sourceUrl: "https://tienda.test/0" }] } });
  assert.deepEqual((await notes()).map((x) => x.split(" ")[0]), ["price_catalog", "price_offers_current"]);
  await admin("delete from price_offers_current where store_id='sucre';update price_stores set active=false where id='maxipali'");
  // A new price of the same place replaces the one before.
  const old = rowsOf("price_replaced").length; for (const price of [500, 450]) await rpc("price_observation_record", { p_actor: ADMIN, p_input: { actionId: uid(80_000 + price), itemSlug: "producto-0", placeSlug: "lugar-0", price, sourceKind: "business", observedAt: new Date().toISOString() } }).catch(() => {});
  await admin(`update price_observations set moderation_status='superseded',superseded_by='${uid(5001)}' where id='${uid(5000)}'`); await minute(); await same(); assert.ok(rowsOf("price_replaced").length > old);
});

test("every screen has the same answer as the database, and with the copy on none asks it", async () => {
  await on(); let full = 0;
  for (const [name, work] of SCREENS) { const want = await fromDatabase(work); asked.length = 0; const got = plain(await work()); assert.deepEqual(asked.filter((x) => x !== "public_price_current"), [], name); assert.deepEqual(got, want, name); if (JSON.stringify(want).length > 200) full++; }
  assert.ok(full > 100, `${full} answers with something`);
  const one = (await app.comparePrices("producto-1")).result; assert.ok(one.offers.length && one.regions.length && one.online.length); assert.ok((await app.priceHistory("producto-1", { days: 180 })).result.points.length > 5);
});

test("comparing: the database answers, it is counted whether D1 said the same, and never what was asked", async () => {
  await on("compare"); for (const [name, work] of SCREENS) { const want = await fromDatabase(work); assert.deepEqual(plain(await work()), want, name); }
  await counted(); const n = tally(); assert.deepEqual(Object.keys(n).sort(), ["buscar", "historial", "lista", "menu", "portada", "producto", "tiendas"].map((x) => `comparador_${x}_igual`)); assert.ok(n.comparador_producto_igual > 50);
  D1().exec("update price_offers_current set price=price+1;update price_published set price=price+1;update price_items set name='otro'"); await app.priceOverview(null, null); await app.comparePrices("producto-1"); await app.basketPrices([{ slug: "producto-1", qty: 1 }]);
  await counted(); const m = tally(); for (const x of ["portada", "producto", "lista", "tiendas"]) assert.ok(m[`dif_comparador_${x}`] >= 1, x);
  assert.deepEqual(D1().prepare("select * from message_shadow_differences").all(), []);
  // A database that does not answer is not a difference.
  const before = JSON.stringify(tally()); globalThis.__down = true; assert.equal((await app.priceOverview(null, null)).ok, false); await counted(); assert.equal(JSON.stringify(tally()), before);
});

test("what is not published, was taken away, needs a prescription or is of a place that is not public comes out of no answer, in any mode", async () => {
  const clean = async (what) => { for (const [name, work] of SCREENS) { const text = JSON.stringify(await work()); for (const s of [...SECRET, ANA, ADMIN, "Nota", "SKU-INTERNO", "alias secreto", "Ref interna", "reporter"]) assert.ok(!text.includes(String(s)), `${what} ${name} ${s}`); } };
  await clean("off"); await on("compare"); await clean("compare"); setState("scope", "all"); await clean("on");
  for (const slug of ["producto-20", "producto-22"]) { assert.equal((await app.comparePrices(slug)).result, null); assert.equal((await app.priceHistory(slug)).result, null); }
  // Taken away now: the action of the team copies before it answers.
  const priced = (await app.comparePrices("producto-1")).result.offers.find((o) => !o.observation.stale), at = async () => (await app.comparePrices("producto-1")).result.offers.find((o) => o.place.slug === priced.place.slug)?.observation.price;
  const { id } = (await pg.query("select o.id from price_observations o join dir_places p on p.id=o.place_id where p.slug=$1 and o.price=$2 and o.moderation_status='published'", [priced.place.slug, priced.observation.price])).rows[0];
  const r = await app.writeArea(["precios", "comparador"], () => client().rpc("price_observation_moderate", { p_actor: ADMIN, p_input: { actionId: uid(81_000), observationId: id, decision: "reject", note: "No es" } })); assert.equal(r.error, null); asked.length = 0; assert.notEqual(await at(), priced.observation.price); assert.deepEqual(asked, []);
  await admin(`update dir_places set status='hidden' where slug='${priced.place.slug}';update price_items set active=false where slug='producto-3'`); await minute(); assert.equal(await at(), undefined); assert.equal((await app.comparePrices("producto-3")).result, null); assert.ok(!JSON.stringify(await app.searchPriceItems("bolsa", null, 50)).includes('"producto-3"'));
});

test("off, `scope` off, old, incomplete, foreign, held back, failing or without its tables: the database answers, and D1 comes back alone", async () => {
  const work = () => app.comparePrices("producto-1"), want = plain(await work()), db = async (name) => { asked.length = 0; assert.deepEqual(plain(await work()), want, name); assert.deepEqual(asked.sort(), ["price_offers_current", "public_price_compare"], name); };
  await db("off"); assert.equal(globalThis.__d1.uses, 0, "off: D1 is not even opened"); process.env.COMPARE_D1_READ = "1"; await db("only the reading"); for (const k of KEYS) { KEYS.forEach((x) => { process.env[x] = "1"; }); process.env[k] = "0"; await db(`without ${k}`); } assert.equal(globalThis.__d1.uses, 0);
  await on("off"); await db("scope off"); await counted(); assert.deepEqual(tally(), {}); setState("scope", "otra"); await db("scope unknown"); setState("scope", "all"); asked.length = 0; await work(); assert.deepEqual(asked, []);
  for (const area of AREAS) for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", String(Date.now() - 11 * 60_000)]]) { const good = state(k, area); setState(k, bad, area); await db(`${area} ${k}`); setState(k, good, area); asked.length = 0; await work(); assert.deepEqual(asked, [], `${area} ${k} back`); }
  // A product that the copy does not know may be new.
  D1().exec("update price_items set slug='x' where slug='producto-1'"); asked.length = 0; assert.equal((await work()).result.total, want.result.total); assert.deepEqual(asked, ["public_price_compare"], "unknown product"); D1().exec("update price_items set slug='producto-1' where slug='x'");
  globalThis.__d1down = true; await db("D1 down"); globalThis.__d1down = false; await db("it rests for a while");
  app = await load(); globalThis.__d1 = d1(FILES.slice(0, -1)); await db("without 0064");
  // With Supabase down, what is on keeps answering.
  app = await load(); globalThis.__d1 = d1(); await on(); globalThis.__down = true; assert.deepEqual(plain(await work()), want);
});

test("what an official file says of its origin is not copied: the database answers", async () => {
  await admin(`set session_replication_role=replica;${obs(9_500, ITEMS[1].id, PLACES[0].id, 640, { kind: "official_meic", from: 0.2 })};set session_replication_role=origin`); await on(); const want = await fromDatabase(() => app.comparePrices("producto-1")); asked.length = 0;
  assert.deepEqual(plain(await app.comparePrices("producto-1")), want); assert.deepEqual(asked, ["public_price_compare"]); assert.ok(want.result.offers.some((o) => o.observation.sourceKind === "official_meic"));
});

test("the bar code and the price per kilo or litre are those of the database, to the last decimal", async () => {
  const codes = ["", "7", "7441000000012", gtin(3), gtin(3).slice(0, -1), "00000000", "12345670", "1234567a", "036000291452", ...Array.from({ length: 200 }, () => String(random(1e9) + 1e12).slice(0, pick([8, 12, 13])))];
  for (const r of (await pg.query("select c,price_gtin_ok(c) ok from unnest($1::text[]) c", [codes])).rows) assert.equal(app.gtinOk(r.c), r.ok, r.c);
  for (let i = 0; i < 400; i++) { const p = ((i * 7919) % 9_999_999 + 1) / 100, n = ((i * 104729) % 99_999 + 1) / 10_000, u = ["g", "ml", "kg", "unit"][i % 4]; const { v } = (await pg.query("select round($1::numeric/price_norm_qty($2,$3::numeric),2) v", [p.toFixed(2), u, n.toFixed(4)])).rows[0]; assert.equal(app.normalizedPrice(p, u, n), Number(v), `${p}/${n}${u}`); }
});

test("the browser roles cannot read or write any of this, no write goes through this door, and undoing 919 and 0064 leaves the rest working", async () => {
  for (const role of ["anon", "authenticated"]) for (const t of TABLES) for (const sql of [`select 1 from ${t}`, `delete from ${t}`, `insert into ${t} default values`]) { await pg.exec(`reset role;set role ${role}`); await assert.rejects(pg.query(sql), (e) => e.code === "42501" || (t === "price_replaced" && !sql.startsWith("select") && e.code === "55000"), `${role} ${sql}`); }
  await pg.exec("reset role;set role service_role"); await assert.rejects(pg.query("delete from price_replaced"));
  const code = read("src/lib/directory/d1/comparator-copy.ts"); assert.ok(!/\b(update|delete from|insert into (?!message_shadow))/i.test(code.replace(/do update set n=n\+1/, "").replace(/\/\/.*$/gm, ""))); assert.ok(!/writeArea|refreshAreas/.test(code));
  const files = readdirSync("src", { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => [f, read(`src/${f}`)]), who = (re) => files.filter(([f, t]) => re.test(t) && !f.startsWith("lib/data-d1/")).map(([f]) => f).sort();
  assert.deepEqual(who(/comparator-copy'/), ["lib/directory/d1/comparator.ts"]); assert.deepEqual(who(/d1\/comparator'/), ["lib/directory/price-availability-server.ts", "lib/directory/price-compare-server.ts"]); assert.deepEqual(who(/price_replaced|price_catalog c/), ["lib/directory/d1/comparator-copy.ts"]);
  for (const k of ["COMPARE_D1_SYNC", "COMPARE_D1_READ"]) assert.ok(read(".github/workflows/cloudflare-compatibility.yml").includes(`${k}: \${{ vars.${k} }}`)); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"COMPARE"[,\]]/);
  // Back.
  await on(); const shape = async () => (await pg.query(`select 'v '||table_name x from information_schema.tables where table_schema='public' union all select 't '||tgrelid::regclass||' '||tgname from pg_trigger where not tgisinternal union all select 'a '||tbl||' '||area from area_sync_tables union all select 'f '||p.oid::regprocedure from pg_proc p where pronamespace='public'::regnamespace order by 1`)).rows.map((r) => r.x);
  const tables = () => D1().prepare("select name from sqlite_master where name not like 'sqlite_%' order by 1").all().map((r) => r.name);
  await admin(read("docs/infra/rollback/919_price_comparison_copies.sql")); const undone = await shape(); D1().exec(read("docs/infra/rollback/d1_0064_price_comparison.sql")); assert.deepEqual(tables(), (() => { const x = d1(FILES.slice(0, -1)); return x.sql.prepare("select name from sqlite_master where name not like 'sqlite_%' order by 1").all().map((r) => r.name); })());
  assert.equal((await app.priceOverview(null, null)).ok, true); await start(base.before); assert.deepEqual(undone, await shape()); assert.equal((await app.syncArea(globalThis.__d1, rpc, "precios", HOST)).reason, undefined);
});

test("919 stops without changing anything when 829 or 848 are missing, and before it exists the other areas go on", async () => {
  await start(base.before); KEYS.forEach((k) => { process.env[k] = "1"; }); await fill(["resenas", "negocio", "precios"]); assert.ok((await app.syncArea(globalThis.__d1, rpc, "comparador", HOST)).reason); setState("scope", "all"); asked.length = 0; assert.equal((await app.comparePrices("producto-1")).ok, true); assert.ok(asked.includes("public_price_compare"));
  await admin("create or replace function public.area_sync_pending(p_areas text[]) returns jsonb language plpgsql as 'begin if cardinality(p_areas)>30 then raise exception ''x'';end if;return ''[]'';end'"); await pg.exec("reset role"); await assert.rejects(pg.exec(migration(919)), /Apply 848 first/); await pg.exec("rollback"); assert.equal((await pg.query("select to_regclass('price_replaced') x")).rows[0].x, null);
});

test("each screen in one trip, by its indexes: neither the whole prices nor the whole offers for one product", async () => {
  await on(); const plans = (what) => globalThis.__d1.batches.flat().filter((s) => /price_/.test(s.text)).flatMap((s) => D1().prepare(`explain query plan ${s.text}`).all(...s.values).map((r) => r.detail)).filter((d) => /^SCAN (?!w\b|x\b|json_each|\(subquery|\(join|CONSTANT|c\.|o\.|v\.)/.test(d)).map((d) => `${what}: ${d}`);
  for (const [name, work, trips] of [["product", () => app.comparePrices("producto-1"), 2], ["history", () => app.priceHistory("producto-1"), 1], ["list", () => app.basketPrices([{ slug: "producto-1", qty: 1 }]), 2]]) { globalThis.__d1.batches.length = 0; await work(); assert.equal(globalThis.__d1.batches.length, trips, name); assert.deepEqual(plans(name), [], name); }
  globalThis.__d1.batches.length = 0; await app.searchPriceItems("bolsa", null); await app.priceOverview(null, null); assert.deepEqual([...new Set(plans("x"))].filter((d) => !/SCAN (c USING INDEX price_catalog_item|o USING INDEX price_published_item)$/.test(d)), [], "only the catalogue, and the published prices of a landing");
  globalThis.__d1.batches.length = 0; await app.priceOverview(null, null); assert.ok(globalThis.__d1.batches.flat().filter((s) => /price_offers_current/.test(s.text)).every((s) => D1().prepare(`explain query plan ${s.text}`).all(...s.values).some((r) => /price_offers_current_fresh/.test(r.detail))), "old offers are not even looked at");
  globalThis.__d1.batches.length = 0; await app.pricesComparable(); assert.deepEqual([...new Set(plans("x"))], ["x: SCAN o USING INDEX price_published_item"], "the menu, once every 10 minutes");
});

if (process.env.COUNT) test("what each screen asks", async () => {
  const screens = { portada: async () => { await app.priceOverview(null, null); await app.nationalFuelPrices(); }, categoría: async () => { await app.priceOverview(null, "granos", 60); await app.nationalFuelPrices(); }, búsqueda: async () => { await app.searchPriceItems("bolsa", null); await app.priceOverview(null, null); await app.nationalFuelPrices(); }, producto: async () => { await Promise.all([app.comparePrices("producto-1"), app.priceHistory("producto-1")]); }, "mi lista": () => app.basketPrices(ITEMS.slice(0, 10).map((i) => ({ slug: i.slug, qty: 1 }))), "menú, cada 10 minutos": () => app.pricesComparable() }, n = async (w) => { asked.length = 0; await w(); return asked.length; };
  const before = {}; for (const [k, w] of Object.entries(screens)) before[k] = await n(w);
  await on(); process.env.PRICES_D1_READ = "1"; for (const [k, w] of Object.entries(screens)) console.log(`${k}: ${before[k]} -> ${await n(w)}`);
});
