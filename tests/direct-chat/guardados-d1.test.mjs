// Run: node --test tests/direct-chat/guardados-d1.test.mjs
// Saved lists and saved listings from their private copy (docs/infra/guardados-d1.md): the real SQL of migrations 270 to 277, 286, 310
// (listings) and 599 with 808, 809, 810 and 812 as shipped, on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the
// application's own routes and page with the switches off and on. Never a hosted database.
import assert from "node:assert/strict";
import { SQL926, aplicar0071, enLaFuente } from "./_fuente.mjs";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const HOST = "demo.supabase.co", uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ANA, LUIS, EVA, SELLER, ADMIN] = [1, 2, 3, 4, 9].map(uid);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true", DIRECTORY_LISTINGS_ENABLED: "true" });
console.error = console.warn = () => {};

// ── The application, with its database, its session and its Worker replaced ──
const USER = "globalThis.__user";
const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "@/lib/supabase/server": "export const createClient=async()=>({});",
  "@/lib/supabase/get-user": `export const safeGetUser=async()=>${USER};export const knownPerson=safeGetUser;`, "@/lib/session/gateway": `export const readingPerson=async()=>${USER};export const knownPerson=readingPerson,pageUser=readingPerson,knownSession=async()=>null;`, "@/lib/auth/admin": "export const getApiAdmin=async()=>globalThis.__admin;",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;export const enforceRateLimitKey=async()=>null;",
  "@/lib/pro/route-common": `export const proRouteHeaders={};export const proSameOrigin=(r)=>!r.headers.get('origin');export const proBoundedJson=(r)=>r.json();export const proActor=async()=>${USER}?{user:${USER},db:globalThis.__db}:{error:new Response(null,{status:401})};`,
  "@/lib/directory/list-suggestions": "export const listSuggestions=async()=>[];", "@/lib/notifications/copia": "export const cuentaNoPuedeEscribir=async()=>null;",
  "@/lib/directory/d1": "export const hideFromDirectoryCopy=async()=>{};",
  "@/lib/directory/place-request-notice": "export const notifyPlaceRequestDecision=async()=>{};",
  "@/components/directory/directory-shell": "export const DirectoryShell=()=>null;", "@/components/mobile/section-header-title": "export const SectionHeaderTitle=()=>null;",
  "next/headers": "export const cookies=async()=>globalThis.__jar;export const headers=async()=>new Headers();",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} };
const bundle = async (contents) => {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react", "react/*"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
  const file = join(mkdtempSync(join(tmpdir(), "guardados-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react(?:\/[\w-]+)?)"/g, (_, m) => `from "${import.meta.resolve(m.startsWith("react") ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas,writeArea} from './src/lib/data-d1';
 export {readSaved,savedListingsFromCopy} from './src/lib/directory/d1/saved';
 export * as lists from './src/app/api/listas/route';export * as save from './src/app/api/anuncios/[code]/guardar/route';export * as saved from './src/app/api/anuncios/guardados/route';
 export * as listings from './src/app/api/pro/dir-listings/route';export * as staff from './src/app/api/admin/directorio/route';
 export {default as sharedPage,generateMetadata} from './src/app/[locale]/lista/[token]/page';`;
let app = await bundle(SOURCE);
const TABLES = app.AREAS.guardados.tables, AREAS = ["resenas", "guardados"];

// ── Supabase: the real migrations; the tables of the other areas only so that 808 can be applied ──
const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key,full_name text,is_disabled boolean default false);create table professionals(id uuid primary key,profile_id uuid);
   create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);create function content_is_held(text,uuid) returns boolean language sql as 'select false';`);
  const migration = (n) => readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8");
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "280", "282", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "603", "604", "720"]) await pg.exec(migration(n));
  await pg.exec(readFileSync("docs/pro/sql/vehicles-catalog-local.sql", "utf8"));
  await pg.exec(migration("310").split("-- ===== dir-listing-photos-bucket-local.sql")[0]); await pg.exec(migration("599"));
  const other = readFileSync("supabase/migrations/808_area_copies.sql", "utf8");
  for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  await pg.exec("grant select on profiles to service_role");
  await pg.exec(other); for (const f of ["809_review_copies", "810_saved_copies", "812_place_copies", "813_business_copies"]) await pg.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  await pg.exec(SQL926); const dir = await pg.dumpDataDir("none"); await pg.close(); return dir;
})();

let pg, asked;
const one = async (sql, args) => (await pg.query(sql, args)).rows[0];
const admin = async (sql) => { await pg.exec(`reset role;${sql};set role service_role`); };
/** The part of supabase-js that these routes use. Every request is written down; the errors are those of the database. */
function client() {
  const wrong = (e) => ({ data: null, error: { message: e.message, code: e.code, hint: e.hint } });
  const from = (table) => {
    const where = [], args = [], order = []; let cols, max = null, single = false;
    const q = {
      select(c) { cols = c; return q; }, eq(c, v) { args.push(v); where.push(`t.${c}=$${args.length}`); return q; }, in(c, v) { args.push(v); where.push(`t.${c}::text = any($${args.length}::text[])`); return q; },
      order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}`); return q; }, limit(n) { max = n; return q; }, maybeSingle() { single = true; return q; },
      async run() {
        asked.push(table);
        try {
          const rows = (await pg.query(`select jsonb_build_object(${cols.split(",").map((c) => `'${c}',t.${c}`)}) j from public.${table} t where ${where.join(" and ")}${order.length ? ` order by ${order}` : ""}${max === null ? "" : ` limit ${max}`}`, args)).rows.map((r) => r.j);
          return { data: single ? rows[0] ?? null : rows, error: null };
        } catch (e) { return wrong(e); }
      },
      then: (ok, no) => q.run().then(ok, no),
    };
    return q;
  };
  return { from, rpc: async (name, a = {}) => {
    asked.push(name); const keys = Object.keys(a);
    try { return { data: (await one(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}${k === "p_input" ? "::jsonb" : ""}`)}) j`, keys.map((k) => a[k]))).j, error: null }; } catch (e) { return wrong(e); }
  } };
}
const rpc = async (name, a) => { const r = await client().rpc(name, a); if (r.error) throw new Error(r.error.message); return r.data; };

// ── The part of D1 that the copy uses ──
function d1() {
  const sql = new DatabaseSync(":memory:");
  for (const f of ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions"]) sql.exec(readFileSync(`cloudflare/d1/datos/migrations/${f}.sql`, "utf8"));
  aplicar0071(sql);
  const prepare = (text, values = []) => ({
    bind: (...v) => prepare(text, v), now: () => (/^\s*select/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  const db = { sql, uses: 0, prepare: (t) => { db.uses++; return prepare(t); }, batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const rowsOf = (table) => globalThis.__d1.sql.prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));
const state = (k, area = "guardados") => globalThis.__d1.sql.prepare("select v from copy_state where area=? and k=?").get(area, k)?.v;
const setState = (k, v, area = "guardados") => globalThis.__d1.sql.prepare("update copy_state set v=? where area=? and k=?").run(String(v), area, k);

const TOKEN = "a1".repeat(16), DELETED = uid(503), SECRET_ACTION = uid(777);
const place = (n, slug, extra = {}) => { const p = { id: uid(n), slug, name: `Lugar "${n}" ñ`, vertical_id: "restaurant", status: "published", phone: "2222-3333", email: "dueno@correo.test", ...extra }; return `insert into dir_places(${Object.keys(p)}) values(${Object.values(p).map((v) => `'${v}'`)})`; };
const listing = (n, code, extra = {}) => { const l = { id: uid(n), public_code: code, vertical: "vehiculos", seller_kind: "private", seller_profile_id: SELLER, status: "published", title: `Carro "${n}" ñ`, description: "Descripción que no se copia", price_minor: 500000000 + n, price_crc_norm: 500000000 + n, currency: "CRC", lat: 9.123456, lng: -84.123456, published_at: "2026-12-01", expires_at: "2099-01-01", ...extra }; return `insert into dir_listings(${Object.keys(l)}) values(${Object.values(l).map((v) => `'${v}'`)})`; };
const SEED = `
insert into profiles(id,full_name) values('${ANA}','Ana Prueba'),('${LUIS}','Luis Prueba'),('${EVA}','Eva Otra'),('${SELLER}','Vende');
update dir_verticals set requires_license=true where id='pharmacy';update dir_verticals set active=false where id='grocery';
${place(101, "soda-uno", { locality: "Escazú", admin_area_1: "San José", rating_avg: 4.25, rating_count: 3 })};${place(102, "soda-dos", { admin_area_1: "Heredia" })};${place(103, "oculto", { status: "hidden" })};${place(104, "cerrado", { status: "closed_permanently", locality: "Liberia" })};
${place(105, "farmacia", { vertical_id: "pharmacy" })};${place(106, "super", { vertical_id: "grocery" })};${place(107, "borrador", { status: "draft" })};
insert into dir_saved_lists(id,owner_id,name,created_at) select ('00000000-0000-4000-8000-'||lpad((500+n)::text,12,'0'))::uuid,case when n=9 then '${LUIS}'::uuid else '${ANA}'::uuid end,'Lista '||n||' "ñ"',timestamptz '2026-05-01 10:00:00+00'+n*interval '1.1 seconds' from generate_series(1,9) n;
update dir_saved_lists set share_token='${TOKEN}',revision=2 where id='${uid(501)}';update dir_saved_lists set status='deleted' where id='${DELETED}';
insert into dir_saved_list_items(list_id,place_id,added_at) select '${uid(501)}',id,timestamptz '2026-06-01 10:00:00+00'+right(id::text,3)::int*interval '1.25 hours' from dir_places;
insert into dir_saved_list_items(list_id,place_id,added_at,removed_at) values('${uid(502)}','${uid(101)}',now(),now()),('${uid(502)}','${uid(102)}',now(),null),('${DELETED}','${uid(101)}',now(),null),('${uid(509)}','${uid(102)}',now(),null);
insert into dir_saved_list_changes(list_id,actor_id,action_id,action) values('${uid(501)}','${ANA}','${SECRET_ACTION}','create');
insert into dir_listing_sellers(profile_id) values('${SELLER}');
${listing(601, "aaaaa2")};${listing(602, "aaaaa3", { status: "reserved", vertical: "inmuebles", moderation_status: "approved" })};${listing(603, "aaaaa4", { moderation_status: "review" })};${listing(604, "aaaaa5", { expires_at: "2026-12-02" })};${listing(605, "aaaaa6", { status: "draft" })};${listing(606, "aaaaa7")};
insert into dir_listing_saves(listing_id,profile_id,created_at) select id,'${ANA}',timestamptz '2026-07-01 10:00:00+00'+right(id::text,3)::int*interval '1 minute' from dir_listings where id<>'${uid(606)}';insert into dir_listing_saves(listing_id,profile_id) values('${uid(606)}','${LUIS}');`;
const jar = () => { const m = new Map(); return { set: (k, v) => m.set(k, v), has: (k) => m.has(k) }; };
const KEYS = ["REVIEWS_D1_SYNC", "REVIEWS_D1_READ", "SAVED_D1_SYNC", "SAVED_D1_READ"];
beforeEach(async () => {
  KEYS.forEach((k) => delete process.env[k]);
  await pg?.close(); pg = new PGlite({ loadDataDir: base }); await pg.exec("set timezone='UTC'"); await pg.exec(SEED); await pg.exec("set role service_role");
  asked = []; Object.assign(globalThis, { __d1: d1(), __db: client(), __user: null, __admin: null, __jar: jar() });
  app = await bundle(SOURCE); // a failure makes the copy rest: every test starts without that memory
});
after(() => pg?.close());
const minute = async () => { for (const area of AREAS) await app.syncArea(globalThis.__d1, rpc, area, HOST); };
async function fill() {
  for (const area of AREAS) {
    for (let i = 0; i < 5 && state("complete", area) !== "1"; i++) { const t = Date.now() + i * 60_000; assert.equal((await app.syncArea(globalThis.__d1, rpc, area, HOST, () => t)).reason, undefined); }
    setState("fresh_at", Date.now(), area);
  }
  asked.length = 0;
}
// The reviews are only copied: their reads have their own switch.
const on = async () => { for (const k of KEYS) if (k !== "REVIEWS_D1_READ") process.env[k] = "1"; await fill(); };
const plain = (x) => JSON.parse(JSON.stringify(x ?? null));
/** The same question to the database and to the copy; the copy must not ask the database. */
const same = async (name, args) => {
  const want = await client().rpc(name, args); assert.equal(want.error, null, want.error?.message); asked.length = 0;
  const got = await app.readSaved(client()).rpc(name, args);
  // The link of a shared list is only in the database: whoever has it asks there, and its owner only for it.
  const link = name === "dir_saved_list_public" ? [name] : name === "dir_saved_lists_mine" && want.data.some((l) => l.shareToken) ? ["dir_saved_lists"] : [];
  assert.deepEqual(asked, link, `${name} ${JSON.stringify(args)} asked the database`); assert.deepEqual(plain(got.data), plain(want.data), JSON.stringify(args));
  return plain(got.data);
};
/** Only the database knows: the copy hands the question over. */
const ask = async (name, args) => { asked.length = 0; const r = await app.readSaved(client()).rpc(name, args); assert.deepEqual(asked, [name], JSON.stringify(args)); return r; };
const post = (body, headers) => new Request("https://site.test/x", { method: "POST", body: JSON.stringify(body), headers });
const as = (id) => { globalThis.__user = id ? { id } : null; };
const code = (c) => ({ params: Promise.resolve({ code: c }) });
const mine = async (query = "") => { const r = await app.lists.GET(new Request(`https://site.test/api/listas${query}`)); return r.status === 200 ? (await r.json()).items : r.status; };
const change = (body) => app.lists.POST(post({ actionId: crypto.randomUUID(), ...body }));
const savedListings = async () => { const r = await app.saved.GET(); return r.status === 200 ? (await r.json()).items : r.status; };
/** What the shared page shows, or null: it answers 404. */
const page = async (token) => { try { return plain(await app.sharedPage({ params: Promise.resolve({ locale: "es", token }) })); } catch (e) { assert.match(String(e.digest ?? e.message), /404|NOT_FOUND/); return null; } };

test("the three lists of tables and columns are the same, and what is not needed never leaves the database", async () => {
  const listed = (await pg.query("select tbl,cols from area_sync_tables where area='guardados' or tbl in('dir_places','dir_verticals')")).rows;
  assert.deepEqual(listed.map((r) => r.tbl).sort(), [...TABLES, "dir_places", "dir_verticals"].sort());
  for (const { tbl, cols } of listed) {
    assert.deepEqual([...cols].sort(), Object.keys(app.TABLES[tbl]).sort(), tbl);
    assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), [...cols].sort(), `${tbl} in D1`);
    for (const { c, d } of (await pg.query("select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name=$1 and column_name=any($2)", [tbl, cols])).rows)
      assert.equal(app.TABLES[tbl][c], d === "boolean" ? "bool" : ["integer", "bigint", "numeric"].includes(d) ? "num" : d === "text" ? "text" : "id", `${tbl}.${c}`);
  }
  await fill();
  const all = JSON.stringify([...TABLES, "dir_places"].map((t) => globalThis.__d1.sql.prepare(`select * from ${t}`).all()));
  for (const secret of [SELLER, SECRET_ACTION, "Descripción que no se copia", "84.123456", "dueno@correo.test", "2222-3333", TOKEN]) assert.ok(!all.includes(secret), secret);
});

test("the first load copies every row with the same content, and counts both sides", async () => {
  await fill();
  const sort = (l) => l.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();
  for (const t of [...TABLES, "dir_places", "dir_verticals"]) {
    const want = (await pg.query(`select jsonb_build_object(${Object.keys(app.TABLES[t]).map((c) => `'${c}',${c}`)}) j from public.${t}`)).rows.map((r) => r.j);
    assert.ok(want.length > 1, t); assert.deepEqual(sort(rowsOf(t)), sort(want), t);
    const c = JSON.parse(state(`compared_${t}`, TABLES.includes(t) ? "guardados" : "resenas")); assert.deepEqual([c.source, c.copy], [want.length, want.length], t);
  }
});

test("a copy of the reviews loaded before 810 is compared whole again: no place is left without its zone", async () => {
  await fill(); globalThis.__d1.sql.exec("update dir_places set locality=null,admin_area_1=null,_h='old'"); await admin("update area_sync_state set read_at=null where area='resenas'");
  await minute(); assert.equal(state("complete", "resenas"), "0", "not used meanwhile");
  await fill(); assert.equal(rowsOf("dir_places").find((p) => p.slug === "soda-uno").locality, "Escazú");
});

test("only a change in what is copied is noted; a change made with SQL arrives in the next minute", async () => {
  await fill(); const notes = async () => Number((await one("select count(*) n from area_sync_log")).n);
  await admin("update dir_listings set description='Otra descripción más larga',updated_at=now();update dir_places set phone='8888-9999'"); assert.equal(await notes(), 0);
  await admin(`update dir_listings set status='sold' where id='${uid(601)}';update dir_places set locality='Belén' where slug='soda-dos';delete from dir_listing_saves where profile_id='${LUIS}'`); assert.equal(await notes(), 3);
  await minute();
  assert.equal(rowsOf("dir_listings").find((l) => l.id === uid(601)).status, "sold"); assert.equal(rowsOf("dir_places").find((p) => p.slug === "soda-dos").locality, "Belén"); assert.ok(!rowsOf("dir_listing_saves").some((s) => s.profile_id === LUIS));
});

test("the copy answers as the functions of the database, for every person, place, link and listing", async () => {
  await on();
  for (const p_actor of [ANA, LUIS, EVA]) for (const p_slug of [null, "soda-uno", "soda-dos", "oculto", "no-existe"]) await same("dir_saved_lists_mine", { p_actor, p_slug });
  const hers = await same("dir_saved_lists_mine", { p_actor: ANA, p_slug: "soda-uno" });
  assert.equal(hers.length, 7, "without the deleted one"); assert.deepEqual([hers[0].count, hers[0].hasPlace, hers[0].places.map((p) => [p.slug, p.area])], [3, true, [["cerrado", "Liberia"], ["soda-dos", "Heredia"], ["soda-uno", "Escazú, San José"]]]);
  const open = await same("dir_saved_list_public", { p_token: TOKEN }); assert.deepEqual(open.places.map((p) => p.slug), ["cerrado", "soda-dos", "soda-uno"]); assert.equal(open.places[2].rating, 4.25);
  for (const p_actor of [ANA, LUIS, EVA]) for (const p_code of ["aaaaa2", "AAAAA4 ", "aaaaa7", "zzzzz9"]) await same("dir_listing_saved_mine", { p_actor, p_code });
});

test("the routes and the shared page show the same with the copy on, asking the database only for the link", async () => {
  const all = async () => {
    const out = { page: await page(TOKEN), title: (await app.generateMetadata({ params: Promise.resolve({ locale: "es", token: TOKEN }) })).title };
    for (const id of [null, ANA, LUIS, EVA]) { as(id); out[id] = [await mine(), await mine("?slug=soda-dos"), await savedListings(), await (await app.save.GET(null, code("aaaaa2"))).json()]; }
    return out;
  };
  const before = await all(); assert.deepEqual(before[ANA][2].map((l) => l.code), ["aaaaa3", "aaaaa2"]); assert.ok(JSON.stringify(before.page).includes("Escazú, San José")); assert.deepEqual(before.null.slice(0, 3), [401, 401, 401]);
  await on(); assert.deepEqual(await all(), before); assert.deepEqual(asked, ["dir_saved_list_public", "dir_saved_list_public", "dir_saved_lists", "dir_saved_lists"], "the shared page, and the link of who shares; who shares nothing, no question");
});

test("between the code and 0071, D1 without the new column: the database answers the lists, and every change is saved", async () => {
  as(ANA); const before = await mine(); await on(); globalThis.__d1.sql.exec("alter table dir_saved_lists drop column shared"); assert.deepEqual(await mine(), before);
  assert.equal((await change({ action: "create", listId: uid(930), name: "En el medio" })).status, 200); assert.ok((await mine()).some((l) => l.name === "En el medio"));
  // And with it, before the lists were copied again: not known is not "not shared".
  globalThis.__d1 = d1(); await fill(); globalThis.__d1.sql.exec("update dir_saved_lists set shared=null"); asked.length = 0; assert.ok((await mine()).some((l) => l.shareToken === TOKEN)); assert.ok(asked.includes("dir_saved_lists_mine"));
});

test("off: the same client, the same questions as today, and the copy untouched", async () => {
  const db = client(); assert.equal(app.readSaved(db), db);
  process.env.SAVED_D1_READ = "1"; assert.equal(app.readSaved(db), db, "reading needs the copy to be kept too"); process.env.SAVED_D1_SYNC = "1"; assert.equal(app.readSaved(db), db, "and that of the places"); KEYS.forEach((k) => delete process.env[k]);
  as(ANA); const questions = async (work) => { asked.length = 0; await work(); return [...asked]; };
  assert.deepEqual(await questions(() => mine()), ["dir_saved_lists_mine"]); assert.deepEqual(await questions(() => page(TOKEN)), ["dir_saved_list_public"]);
  assert.deepEqual(await questions(() => savedListings()), ["dir_listing_saves", "dir_listings"]); assert.deepEqual(await questions(() => app.save.GET(null, code("aaaaa2"))), ["dir_listing_saved_mine"]);
  assert.deepEqual(await questions(() => change({ action: "create", listId: uid(900), name: "Nueva" })), ["profiles", "dir_saved_list_mutate"]); assert.deepEqual(await questions(() => app.save.POST(post({ saved: false }), code("aaaaa2"))), ["profiles", "dir_listing_save_set"]);
  as(SELLER); assert.deepEqual(await questions(() => app.listings.POST(post({ action: "status", actionId: uid(901), listingId: uid(601), revision: 1, status: "archived" }))), ["dir_listings", "dir_listing_mutate"]);
  assert.equal(globalThis.__d1.uses, 0);
});

test("incomplete, old, foreign, held back or failing, its copy or that of the places: the database answers", async () => {
  await on(); as(ANA); const read = async () => { asked.length = 0; assert.equal((await mine()).length, 7); return !asked.includes("dir_saved_lists_mine"); };
  assert.equal(await read(), true);
  for (const area of AREAS) for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000]]) { const good = state(k, area); setState(k, bad, area); assert.equal(await read(), false, `${area} ${k}`); setState(k, good, area); assert.equal(await read(), true); }
  const real = globalThis.__d1; let tries = 0; globalThis.__d1 = { prepare: real.prepare, batch: async () => { tries++; throw new Error("down"); } };
  assert.equal(await read(), false); assert.equal(await read(), false); assert.equal(tries, 1, "rests after a failure");
  globalThis.__d1 = undefined; assert.equal(await read(), false);
});

// ── Writing: the database first, then the copy, before the answer ──
test("whoever writes sees it at once: lists, places, the link and listings", async () => {
  await on(); as(EVA); const L = uid(910), now = async (slug) => { asked.length = 0; const l = await mine(slug ? `?slug=${slug}` : ""); assert.deepEqual(asked, []); return l; };
  let revision = 1; const step = async (body) => { const r = await change({ listId: L, revision, ...body }); assert.equal(r.status, 200, JSON.stringify(body)); const j = await r.json(); revision = j.revision; return j; };
  assert.equal((await change({ action: "create", listId: L, name: "Para el finde" })).status, 200); assert.deepEqual((await now()).map((l) => [l.name, l.count]), [["Para el finde", 0]]);
  await step({ action: "add", slug: "soda-uno" }); assert.deepEqual((await now("soda-uno")).map((l) => [l.count, l.hasPlace, l.revision]), [[1, true, 2]]);
  await step({ action: "remove", slug: "soda-uno" }); assert.deepEqual((await now("soda-uno")).map((l) => [l.count, l.hasPlace]), [[0, false]]);
  await step({ action: "add", slug: "soda-uno" }); await step({ action: "rename", name: "Domingos" }); assert.deepEqual((await now()).map((l) => [l.name, l.count]), [["Domingos", 1]]);
  const { shareToken } = await step({ action: "share_on" }); asked.length = 0; assert.ok(JSON.stringify(await page(shareToken)).includes("Domingos")); assert.deepEqual(asked, ["dir_saved_list_public"]); assert.equal((await mine())[0].shareToken, shareToken);
  await step({ action: "share_off" }); assert.equal(await page(shareToken), null, "the old link stops working at once");
  const again = (await step({ action: "share_on" })).shareToken; assert.equal(await page(shareToken), null); assert.ok(await page(again));
  await step({ action: "delete" }); assert.deepEqual(await now(), []); assert.equal(await page(again), null);
  await app.save.POST(post({ saved: true }), code("aaaaa2")); asked.length = 0; assert.deepEqual((await savedListings()).map((l) => l.code), ["aaaaa2"]); assert.equal((await (await app.save.GET(null, code("aaaaa2"))).json()).saved, true); assert.deepEqual(asked, []);
  await app.save.POST(post({ saved: false }), code("aaaaa2")); asked.length = 0; assert.deepEqual(await savedListings(), []); assert.deepEqual(asked, []);
  for (const area of AREAS) assert.equal(state("hold", area), "0");
});

test("a place published a moment ago is seen in the list that saves it", async () => {
  await on(); await admin(place(120, "recien-publicado")); as(LUIS);
  assert.equal((await change({ action: "add", listId: uid(509), revision: 1, slug: "recien-publicado" })).status, 200); asked.length = 0;
  assert.deepEqual((await mine())[0].places.map((p) => p.slug), ["recien-publicado", "soda-dos"]); assert.deepEqual(asked, []);
});

test("what stops being public leaves the lists and the saved listings in the same action", async () => {
  await on(); as(SELLER);
  assert.equal((await app.listings.POST(post({ action: "status", actionId: uid(920), listingId: uid(601), revision: 1, status: "archived" }))).status, 200);
  as(ANA); asked.length = 0; assert.deepEqual((await savedListings()).map((l) => l.code), ["aaaaa3"]); assert.deepEqual(asked, []);
  // The place, taken down by the team from the panel.
  globalThis.__admin = { id: ADMIN }; const { revision } = await one("select revision from dir_places where slug='soda-uno'");
  const r = await app.staff.POST(post({ kind: "place_request", actionId: uid(921), placeId: uid(101), revision, decision: "reject" })); assert.equal(r.status, 200, await r.clone().text());
  asked.length = 0; assert.ok(!JSON.stringify(await mine()).includes("soda-uno")); assert.ok(!JSON.stringify(await page(TOKEN)).includes("soda-uno")); assert.deepEqual(asked, ["dir_saved_lists", "dir_saved_list_public"]);
});

test("held back before the write; if copying fails the database answers until the next minute", async () => {
  await on(); as(LUIS); let during; await app.writeArea("guardados", async () => { during = state("hold"); }); assert.notEqual(during, "0"); assert.equal(state("hold"), "0");
  const db = globalThis.__db; globalThis.__db = { from: db.from, rpc: async (n, a) => (n.startsWith("area_sync") ? { data: null, error: { message: "timeout" } } : db.rpc(n, a)) };
  assert.equal((await change({ action: "rename", listId: uid(509), revision: 1, name: "Con otro nombre" })).status, 200); globalThis.__db = db;
  const read = async () => { asked.length = 0; assert.equal((await mine())[0].name, "Con otro nombre"); return [...asked]; };
  assert.deepEqual(await read(), ["dir_saved_lists_mine"]);
  for (const area of AREAS) setState("hold", Number(state("hold", area)) - 1000, area); await minute(); assert.deepEqual(await read(), []);
});

test("when the copy neither takes the change nor can be held back, whoever wrote reads from the database", async () => {
  await on(); const real = globalThis.__d1; as(LUIS);
  globalThis.__d1 = { ...real, prepare: (t) => (/^\s*select/i.test(t) ? real.prepare(t) : (() => { const no = { bind: () => no, run: async () => { throw new Error("read only"); }, now: () => { throw new Error("read only"); } }; return no; })()) };
  assert.equal((await change({ action: "rename", listId: uid(509), revision: 1, name: "Con otro nombre" })).status, 200);
  assert.equal((await mine())[0].name, "Con otro nombre"); assert.ok(globalThis.__jar.has("ccr_escritura"));
});

// ── Permissions: the copy has none of its own ──
test("another account and nobody cannot read a private list, a saved listing nor who made a shared list", async () => {
  await on();
  as(EVA); assert.deepEqual(await mine(`?slug=soda-uno&p_actor=${ANA}&actor=${ANA}&owner_id=${ANA}`), [], "what the browser says does not count"); assert.deepEqual(await savedListings(), []); assert.equal((await (await app.save.GET(null, code("aaaaa2"))).json()).saved, false);
  as(LUIS); assert.deepEqual((await mine()).map((l) => l.listId), [uid(509)]); assert.deepEqual((await savedListings()).map((l) => l.code), ["aaaaa7"]); assert.deepEqual(asked, [], "all of it was answered by the copy");
  as(null); for (const r of [await mine(), await mine("?slug=soda-uno"), await savedListings()]) assert.equal(r, 401); assert.deepEqual(await (await app.save.GET(null, code("aaaaa2"))).json(), { saved: false, signedIn: false });
  assert.equal((await ask("dir_saved_lists_mine", { p_actor: null, p_slug: null })).data.length, 0); await ask("dir_saved_lists_mine", { p_actor: "' or 1=1", p_slug: null }); await ask("dir_saved_lists_mine", { p_actor: ANA, p_slug: "' or 1=1" });
  // The link: only while it is shared, only that list, and nothing of its owner, of places that are not public or of who saved them.
  const text = JSON.stringify([(await app.readSaved(client()).rpc("dir_saved_list_public", { p_token: TOKEN })).data, await page(TOKEN)]);
  for (const secret of [ANA, uid(501), uid(101), TOKEN, "Lista 2", "oculto", "farmacia", "super", "borrador"]) assert.ok(!text.includes(secret), secret);
  for (const token of ["b2".repeat(16), TOKEN.toUpperCase(), uid(501), uid(501).replaceAll("-", ""), "", "%"]) { assert.equal((await ask("dir_saved_list_public", { p_token: token })).data, null, token); assert.equal(await page(token), null, token); }
  assert.equal((await ask("dir_saved_list_public", { p_token: null })).data, null, "a list that is not shared has no link");
});

test("another account and nobody cannot write, and the copy stays as it was", async () => {
  await on(); const tables = () => JSON.stringify(TABLES.map(rowsOf)), before = tables(), L = { listId: uid(501), revision: 2 };
  const every = [{ action: "rename", name: "Mía" }, { action: "delete" }, { action: "share_off" }, { action: "share_on" }, { action: "add", slug: "soda-dos" }, { action: "remove", slug: "soda-uno" }];
  for (const [id, status] of [[null, 401], [EVA, 404], [LUIS, 404]]) { as(id); for (const b of every) assert.equal((await change({ ...L, ...b })).status, status, `${id} ${b.action}`); }
  as(EVA); assert.equal((await change({ ...L, action: "delete", ownerId: ANA })).status, 400); assert.equal((await change({ action: "create", listId: uid(501), name: "Con el id de otra" })).status, 400);
  assert.equal((await app.lists.POST(post({ actionId: uid(930), action: "create", listId: uid(931), name: "De otro sitio" }, { origin: "https://otro.test" }))).status, 403);
  as(ANA); for (const slug of ["oculto", "borrador", "farmacia", "super", "no-existe"]) assert.equal((await change({ listId: uid(502), revision: 1, action: "add", slug })).status, 404, slug);
  assert.equal((await change({ listId: DELETED, revision: 1, action: "rename", name: "De vuelta" })).status, 404); assert.equal((await change({ ...L, revision: 1, action: "rename", name: "Vieja" })).status, 409);
  as(null); assert.equal((await app.save.POST(post({ saved: true }), code("aaaaa2"))).status, 401); assert.equal((await app.listings.POST(post({ action: "status", actionId: uid(932), listingId: uid(601), revision: 1, status: "archived" }))).status, 401);
  as(EVA); for (const c of ["aaaaa4", "aaaaa5", "aaaaa6", "zzzzz9"]) assert.equal((await app.save.POST(post({ saved: true }), code(c))).status, 404, c);
  assert.equal((await app.save.POST(post({ saved: false }), code("aaaaa2"))).status, 200, "only her own save, which does not exist"); assert.equal((await app.listings.POST(post({ action: "status", actionId: uid(933), listingId: uid(601), revision: 1, status: "archived" }))).status, 404);
  as(SELLER); assert.equal((await app.save.POST(post({ saved: true }), code("aaaaa2"))).status, 409);
  assert.equal(tables(), before);
});

test("an account that is closed: without a session nothing private is read, and the copy keeps exactly what the database keeps", async () => {
  await on(); await admin(`delete from dir_listing_saves where profile_id='${ANA}';delete from profiles where id='${ANA}'`); await app.refreshAreas(); as(null);
  assert.equal(await mine(), 401); assert.equal(await savedListings(), 401); assert.ok(!rowsOf("dir_listing_saves").some((s) => s.profile_id === ANA));
  await same("dir_saved_list_public", { p_token: TOKEN }); await same("dir_saved_lists_mine", { p_actor: ANA, p_slug: null });
});

test("the browser roles cannot call the functions, and undoing 810 leaves the reviews working and 809 ready to be undone", async () => {
  for (const role of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${role}`); for (const sql of ["select area_sync_rows('dir_saved_lists','{}')", "select area_sync_list('dir_listing_saves')", "select area_sync_changes('guardados')", "select * from dir_saved_lists", "select * from dir_listing_saves"]) await assert.rejects(pg.query(sql), /permission denied/, sql); }
  await pg.exec("reset role"); await assert.rejects(pg.exec(readFileSync("docs/infra/rollback/809_review_copies.sql", "utf8")), /depend/, "not before 810"); await pg.exec("rollback");
  await pg.exec(readFileSync("docs/infra/rollback/810_saved_copies.sql", "utf8"));
  assert.equal(Number((await one("select (select count(*) from pg_trigger where tgname like 'area_sync%' and tgrelid::regclass::text like any(array['dir_saved%','dir_listing%']))+(select count(*) from area_sync_tables where area='guardados')+(select count(*) from area_sync_state where area='guardados') n")).n), 0);
  await pg.exec("set role service_role"); const t = Date.now(); for (let i = 0; i < 3; i++) assert.equal((await app.syncArea(globalThis.__d1, rpc, "resenas", HOST, () => t + i * 60_000)).reason, undefined); assert.equal(state("complete", "resenas"), "1");
  await pg.exec("reset role"); for (const f of ["813_business_copies", "812_place_copies", "809_review_copies", "808_area_copies"]) await pg.exec(readFileSync(`docs/infra/rollback/${f}.sql`, "utf8"));
});
