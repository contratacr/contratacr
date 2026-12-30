// Run: node --test tests/direct-chat/anuncios-d1.test.mjs
// Vehicles and properties from their copy (docs/infra/anuncios-d1.md): the real SQL of the directory, 310, 590 and 599 with 808 to 814 and 818 as
// shipped, on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the application's own pages and routes with the switches off and on.
// Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente } from "./_fuente.mjs";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const HOST = "demo.supabase.co", uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ANA, SELLER, DEALER, ADMIN] = [1, 4, 5, 9].map(uid), [AGENCY, HOUSES] = [101, 102].map(uid);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true", DIRECTORY_LISTINGS_ENABLED: "true" });
console.error = console.warn = () => {};

// ── The application, with its database, its session and its Worker replaced ──
const USER = "globalThis.__user";
const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "@/lib/supabase/server": "export const createClient=async()=>({});",
  "@/lib/supabase/get-user": `export const safeGetUser=async()=>${USER};export const knownPerson=safeGetUser;`, "@/lib/session/gateway": `export const readingPerson=async()=>${USER};export const knownPerson=readingPerson,pageUser=readingPerson,knownSession=async()=>null;`, "@/lib/auth/admin": "export const getApiAdmin=async()=>globalThis.__admin;",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;export const enforceRateLimitKey=async()=>null;",
  "@/lib/pro/route-common": `export class ProBodyError extends Error{};export const proBoundedForm=(r)=>r.formData();export const proRouteHeaders={};export const proSameOrigin=(r)=>!r.headers.get('origin');export const proBoundedJson=(r)=>r.json();export const proActor=async()=>${USER}?{user:${USER},db:globalThis.__db}:{error:new Response(null,{status:401})};`,
  "@/lib/pro/api-access-module": "export const proHasModule=async()=>true;", "@/lib/files": "export const fileBucket=()=>({download:async(path)=>({data:new Blob([path]),error:null})});",
  "@/components/directory/listing-client": "export const ListingClient=()=>null;", "next-intl/server": "export const getTranslations=async()=>(k)=>k;", "@/lib/seo/imagen-social": "export const tarjetaSocial=()=>({});export const imagenSocial=()=>({});",
  "@/lib/directory/photo-codec-cf-images": "export class NoServerCodecError extends Error{};export const pickPhotoCodec=async()=>{throw new NoServerCodecError();};",
  "@/components/directory/directory-shell": "export const DirectoryShell=()=>null;", "@/components/mobile/section-header-title": "export const SectionHeaderTitle=()=>null;",
  "next/headers": "export const cookies=async()=>globalThis.__jar;export const headers=async()=>new Headers();",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} };
const bundle = async (contents) => {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react", "react/*"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
  const file = join(mkdtempSync(join(tmpdir(), "anuncios-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react(?:\/[\w-]+)?)"/g, (_, m) => `from "${import.meta.resolve(m.startsWith("react") ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas,writeArea} from './src/lib/data-d1';export * from './src/lib/directory/d1/listings';
 export * as photo from './src/app/api/anuncios/foto/[id]/route';export * as mine from './src/app/api/negocio/anuncios/route';export * as before from './src/app/api/pro/dir-listings/route';export * as photos from './src/app/api/pro/dir-listing-photos/route';export * as financing from './src/app/api/pro/dir-listing-financing/route';
 export {generateMetadata as vehiclePage} from './src/app/[locale]/vehiculos/v/[slug]/page';export {generateMetadata as propertyPage} from './src/app/[locale]/inmuebles/i/[slug]/page';`;
let app = await bundle(SOURCE);
const TABLES = app.AREAS.anuncios.tables;
// It moves to supabase/migrations when it is applied.
const SQL818 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/818_listing_copies.sql`).find((f) => existsSync(f));

// ── Supabase: the real migrations; the tables of the other areas only so that 808 can be applied ──
const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key,full_name text,email text,role text default 'client',is_disabled boolean default false);create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid,title text,message text,data jsonb,read boolean default false,created_at timestamptz default now(),type text constraint notifications_type_check check(type = ANY (ARRAY['x'::text])));create table professionals(id uuid primary key,profile_id uuid);
   create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);create function content_is_held(text,uuid) returns boolean language sql as 'select false';`);
  const migration = (n) => readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8");
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "278", "280", "282", "283", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "582", "603", "604", "680", "720", "750", "770"]) await pg.exec(migration(n));
  await pg.exec(readFileSync("docs/pro/sql/vehicles-catalog-local.sql", "utf8"));
  await pg.exec(migration("310").split("-- ===== dir-listing-photos-bucket-local.sql")[0]); await pg.exec(migration("590")); await pg.exec(migration("599"));
  const other = readFileSync("supabase/migrations/808_area_copies.sql", "utf8");
  for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  await pg.exec("grant select on profiles to service_role");
  await pg.exec(other); for (const f of ["809_review_copies", "810_saved_copies", "812_place_copies", "813_business_copies", "814_queue_contact_copies"]) await pg.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  const before = await pg.dumpDataDir("none"); await pg.exec(readFileSync(SQL818, "utf8")); const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

let pg, asked;
const one = async (sql, args) => (await pg.query(sql, args)).rows[0];
const admin = async (sql) => { await pg.exec(`reset role;${sql};set role service_role`); };
/** The part of supabase-js that these routes use. Every request is written down; the errors are those of the database. */
function client() {
  const wrong = (e) => ({ data: null, error: { message: e.message, code: e.code, hint: e.hint } });
  const from = (table) => {
    const where = [], args = [], order = []; let cols, count = false, max = null, single = false;
    const q = {
      select(c, o) { cols = c; count = !!o?.count; return q; }, neq(c, v) { args.push(v); where.push(`t.${c}<>$${args.length}`); return q; }, eq(c, v) { args.push(v); where.push(`t.${c}=$${args.length}`); return q; }, in(c, v) { args.push(v); where.push(`t.${c}::text = any($${args.length}::text[])`); return q; },
      order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}`); return q; }, limit(n) { max = n; return q; }, maybeSingle() { single = true; return q; },
      async run() {
        asked.push(table);
        try {
          const rows = (await pg.query(`select ${cols === "*" ? "to_jsonb(t)" : `jsonb_build_object(${cols.split(",").map((c) => `'${c}',t.${c}`)})`} j${count ? ",count(*) over()::int n" : ""} from public.${table} t where ${where.join(" and ")}${order.length ? ` order by ${order}` : ""}${max === null ? "" : ` limit ${max}`}`, args)).rows;
          return { data: single ? rows[0]?.j ?? null : rows.map((r) => r.j), error: null, ...(count ? { count: rows[0]?.n ?? 0 } : {}) };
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

const FILES = ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0007_queues", "0008_contacts", "0009_claims", "0010_listings"];
// ── The part of D1 that the copy uses ──
function d1(files = FILES) {
  const sql = new DatabaseSync(":memory:");
  for (const f of files) sql.exec(readFileSync(`cloudflare/d1/datos/migrations/${f}.sql`, "utf8"));
  const prepare = (text, values = []) => ({
    bind: (...v) => prepare(text, v), now: () => (/^\s*(select|with)/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  const db = { sql, uses: 0, prepare: (t) => { db.uses++; return prepare(t); }, batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const rowsOf = (table) => globalThis.__d1.sql.prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));
const state = (k, area = "anuncios") => globalThis.__d1.sql.prepare("select v from copy_state where area=? and k=?").get(area, k)?.v;
const setState = (k, v, area = "anuncios") => globalThis.__d1.sql.prepare("update copy_state set v=? where area=? and k=?").run(String(v), area, k);

const insert = (t, r) => `insert into ${t}(${Object.keys(r)}) values(${Object.values(r).map((v) => (v === null ? "null" : `'${v}'`))})`;
const listing = (n, code, extra = {}) => insert("dir_listings", { id: uid(n), public_code: code, vertical: "vehiculos", seller_kind: "private", seller_profile_id: SELLER, status: "published", title: `Anuncio "${n}" ñ`, description: "Línea uno\nLínea dos 🙂", price_minor: 500000000 + n, price_crc_norm: 500000000 + n, currency: "CRC", admin_area_1: "San José", lat: 9.123456, lng: -84.123456, published_at: `2026-12-01 10:00:00.${n}+00`, expires_at: "2099-01-01", ...extra });
const car = (n, extra = {}) => insert("dir_listing_vehicle", { listing_id: uid(n), make_id: 9090, model_id: 9091, vehicle_type: "suv", year: 2020, condition: "used", mileage_km: 45000, plate_private: "SECRETA1", vin_private: "1HGCM82633A004352", ...extra });
const house = (n) => insert("dir_listing_property", { listing_id: uid(n), operation: "sale", property_type: "house", bedrooms: 3, bathrooms: 2.5, built_m2: 120.5, amenities: "{pool,gym}", folio_real_private: "FOLIO-998877", cadastral_plan_private: "SJ-1234567-2020" });
const picture = (id, n, sort, extra = {}) => insert("dir_listing_media", { id: uid(id), listing_id: uid(n), sort, sha256: String(id).repeat(64).slice(0, 64), width: 1600, height: 1200, path_1600: `dir-listings/${uid(id)}/1600.webp`, path_800: `dir-listings/${uid(id)}/800.webp`, path_320: `dir-listings/${uid(id)}/320.webp`, exif_stripped: true, uploaded_by: SELLER, alt_es: "Frente", ...extra });
// Public: a car, a car of the agency (with financing), a reserved house, a house of the agency. The rest nobody may see.
const PUBLIC = { aaaaa2: 601, aaaaa3: 602, aaaaa4: 603, aaaaa5: 604 }, HIDDEN = { aaaaa6: 605, aaaaa7: 606, aaaaa8: 607, aaaaa9: 608 };
const SEED = `insert into profiles(id,full_name) values('${ANA}','Ana Compra'),('${SELLER}','Sergio Vende'),('${DEALER}','Dora Agencia');insert into dir_listing_sellers(profile_id,business_verified,verified_by,verified_at) values('${SELLER}',false,null,null),('${DEALER}',true,'${ADMIN}',now());
insert into ref_vehicle_makes(id,name,slug) overriding system value values(9090,'Marca Ñ','marca-n'),(9092,'Otra','otra');insert into ref_vehicle_models(id,make_id,name,slug,vehicle_type) overriding system value values(9091,9090,'Modelo','modelo','suv'),(9093,9092,'Otro','otro','car');
insert into dir_places(id,slug,name,vertical_id,status,claim_status) values('${AGENCY}','agencia','Agencia "Uno"','vehicle_dealer','published','claimed'),('${HOUSES}','casas','Casas','real_estate','published','claimed');insert into dir_place_managers(id,place_id,user_id,role,granted_by,claim_id) values('${uid(201)}','${AGENCY}','${DEALER}','owner','${ADMIN}','${uid(301)}'),('${uid(202)}','${HOUSES}','${DEALER}','owner','${ADMIN}','${uid(301)}');
insert into dir_listing_financing(place_id,annual_rate_pct,max_term_months,min_down_payment_pct,declared_by,provider_kind,provider_name) values('${AGENCY}',9.5,60,20,'${DEALER}','bank','Banco Uno');
${[listing(601, "aaaaa2"), car(601), listing(602, "aaaaa3", { seller_kind: "business", seller_profile_id: DEALER, place_id: AGENCY, currency: "USD", price_crc_norm: 700000, fx_rate_date: "2026-12-01", fx_usd_crc: 510.25 }), car(602, { seller_financing: true, make_id: 9092, model_id: 9093 }), listing(603, "aaaaa4", { vertical: "inmuebles", status: "reserved", moderation_status: "approved" }), house(603),
  listing(604, "aaaaa5", { vertical: "inmuebles", seller_kind: "business", seller_profile_id: DEALER, place_id: HOUSES, lat: null, lng: null }), house(604), listing(605, "aaaaa6", { status: "draft", published_at: null, expires_at: null }), car(605), listing(606, "aaaaa7", { moderation_status: "review" }), car(606), listing(607, "aaaaa8", { status: "sold" }), car(607), listing(608, "aaaaa9", { expires_at: "2026-12-02" }), car(608)].join(";")};
${[picture(701, 601, 0), picture(702, 601, 1), picture(703, 601, null, { status: "removed", removed_at: "2026-12-02" }), picture(704, 602, 0), picture(705, 603, 0), picture(706, 605, 0), picture(707, 606, 0), picture(708, 608, 0)].join(";")};
${insert("dir_listing_requests", { id: uid(801), listing_id: uid(601), requester_id: ANA, kind: "interest", name: "Ana Compra", email: "ana@correo.test", phone: "8888-1111", message: "Me interesa" })};insert into dir_listing_saves(listing_id,profile_id) values('${uid(601)}','${ANA}');`;
const NEVER = [SELLER, DEALER, ANA, ADMIN, "Sergio Vende", "Ana Compra", "ana@correo.test", "8888-1111", "SECRETA1", "1HGCM82633A004352", "FOLIO-998877", "SJ-1234567-2020", "9.123456", "-84.123456", ...Object.keys(HIDDEN), ...[703, 706, 707, 708].map(uid)];
const jar = () => { const m = new Map(); return { set: (k, v) => m.set(k, v), has: (k) => m.has(k) }; };
const KEYS = ["LISTINGS_D1_SYNC", "LISTINGS_D1_READ", "SAVED_D1_SYNC", "SAVED_D1_READ"];
const start = async (dir) => { await pg?.close(); pg = new PGlite({ loadDataDir: dir }); await pg.exec("set timezone='UTC'"); await pg.exec(`set session_replication_role=replica;${SEED};set session_replication_role=origin`); await pg.exec("set role service_role"); };
beforeEach(async () => {
  KEYS.forEach((k) => delete process.env[k]); await start(base.after);
  asked = []; Object.assign(globalThis, { __d1: d1(), __db: client(), __user: null, __admin: null, __jar: jar() });
  app = await bundle(SOURCE); // a failure makes the copy rest: every test starts without that memory
});
after(() => pg?.close());
const minute = () => app.syncArea(globalThis.__d1, rpc, "anuncios", HOST);
async function on() {
  process.env.LISTINGS_D1_SYNC = "1";
  for (let i = 0; i < 8 && state("complete") !== "1"; i++) { const t = Date.now() + i * 60_000; assert.equal((await app.syncArea(globalThis.__d1, rpc, "anuncios", HOST, () => t)).reason, undefined); }
  assert.equal(state("complete"), "1"); setState("fresh_at", Date.now()); process.env.LISTINGS_D1_READ = "1"; asked.length = 0;
}
const plain = (x) => JSON.parse(JSON.stringify(x)), page = async (code) => (await app.readListings(client()).rpc("dir_listing_public", { p_code: code })).data;
const ofPlace = async (vertical, slug) => plain((await app.listingsOfPlaceFromCopy(vertical, slug, 6)) ?? (await client().from(vertical === "vehiculos" ? "public_vehicle_listings" : "public_property_listings").select("*", { count: "exact" }).eq("place_slug", slug).order("published_at", { ascending: false }).order("code").limit(6)));
const photo = async (n, size = 800) => { const r = await app.photo.GET(new Request(`https://site.test/api/anuncios/foto/${uid(n)}?s=${size}`), { params: Promise.resolve({ id: uid(n) }) }); return [r.status, r.headers.get("cache-control"), await r.text()]; };
const meta = (kind, slug) => app[kind]({ params: Promise.resolve({ locale: "es", slug }) });
/** Everything that is shown, as the application shows it. */
const shown = async () => ({ pages: await Promise.all([...Object.keys(PUBLIC), ...Object.keys(HIDDEN), "zzzzz2"].map(page)), agency: await ofPlace("vehiculos", "agencia"), houses: await ofPlace("inmuebles", "casas"), none: await ofPlace("vehiculos", "casas"),
  photos: await Promise.all([701, 702, 703, 704, 705, 706, 707, 708, 799].map((n) => photo(n))), small: await photo(701, 320), car: await meta("vehiclePage", "x-aaaaa2"), house: await meta("propertyPage", "x-aaaaa4"), crossed: await meta("vehiclePage", "x-aaaaa4"), hidden: await meta("vehiclePage", "x-aaaaa6") });
const fromDatabase = async (work) => { const kept = process.env.LISTINGS_D1_READ; delete process.env.LISTINGS_D1_READ; try { return await work(); } finally { if (kept) process.env.LISTINGS_D1_READ = kept; } };
const MINE = "/api/negocio/anuncios", post = (body, path = "/x") => new Request(`https://site.test${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

test("the lists of tables and columns are the same, and what nobody may see never leaves the database", async () => {
  const listed = (await pg.query("select tbl,cols from area_sync_tables where area='anuncios'")).rows; assert.deepEqual(listed.map((r) => r.tbl).sort(), [...TABLES].sort());
  for (const { tbl, cols } of listed) { assert.deepEqual(cols, Object.keys(app.TABLES[tbl])); assert.deepEqual(d1().sql.prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((c) => !c.startsWith("_")), cols); }
  await on(); assert.deepEqual(rowsOf("dir_listing_pages").map((r) => r.code).sort(), Object.keys(PUBLIC)); assert.deepEqual(rowsOf("dir_listing_photo_files").map((r) => r.id).sort(), [701, 702, 704, 705].map(uid));
  const text = JSON.stringify(TABLES.map(rowsOf)); for (const x of NEVER) assert.ok(!text.includes(x), x);
});

test("off: the same client, the same questions as today, and the copy untouched", async () => {
  const db = client(); assert.equal(app.readListings(db), db); process.env.LISTINGS_D1_SYNC = "1"; assert.equal(app.readListings(db), db); delete process.env.LISTINGS_D1_SYNC;
  asked.length = 0; await page("aaaaa2"); await photo(701); assert.deepEqual(asked, ["dir_listing_public", "dir_listing_media", "dir_listings"]); for (const w of [app.vehicleMakesFromCopy(), app.listingPhotoFromCopy(uid(701)), app.listingsOfPlaceFromCopy("vehiculos", "agencia", 6)]) assert.equal(await w, null); assert.equal(globalThis.__d1.uses, 0);
});

test("on: the same answers as the database, and without asking it for what is public", async () => {
  const before = plain(await shown()); assert.equal(before.pages.filter(Boolean).length, 4); assert.equal(before.pages[1].financing.providerName, "Banco Uno"); assert.equal(before.agency.count, 1); assert.deepEqual(before.photos.map((p) => p[0]), [200, 200, 404, 200, 200, 404, 404, 404, 404]);
  await on(); assert.deepEqual(plain(await shown()), before);
  asked.length = 0; for (const c of Object.keys(PUBLIC)) assert.ok(await page(c)); await ofPlace("vehiculos", "agencia"); await ofPlace("inmuebles", "agencia"); await photo(701); await photo(705, 1600); await meta("propertyPage", "x-aaaaa5"); assert.deepEqual((await app.vehicleMakesFromCopy()).sort((a, b) => (a.slug < b.slug ? -1 : 1)).map((m) => ({ ...m })), [{ slug: "marca-n", name: "Marca Ñ" }, { slug: "otra", name: "Otra" }]); assert.deepEqual(asked, []);
  // What the copy does not know is decided by the database: the seller sees the photo of a draft, and nobody else.
  asked.length = 0; globalThis.__user = { id: SELLER }; assert.deepEqual((await photo(706)).slice(0, 2), [200, "no-store, private"]); globalThis.__user = { id: ANA }; assert.equal((await photo(706))[0], 404); assert.ok(asked.length); for (const bad of ["aaaaa2' or 1=1", "", null, "AAAAA2"]) assert.equal(await app.readListings({ rpc: async () => ({ data: "database" }) }).rpc("dir_listing_public", { p_code: bad }).then((r) => r.data), "database");
});

test("a listing and a declaration end by the clock, without waiting for the copy", async () => {
  await on(); globalThis.__d1.sql.prepare("update dir_listing_pages set expires_at=? where code='aaaaa2'").run(new Date(Date.now() - 1000).toISOString().replace("Z", "+00:00")); const refuse = { rpc: async () => ({ data: null }) };
  assert.equal((await app.readListings(refuse).rpc("dir_listing_public", { p_code: "aaaaa2" })).data, null); assert.equal(await app.listingPhotoFromCopy(uid(701)), null); assert.deepEqual((await app.vehicleMakesFromCopy()).map((m) => m.slug), ["otra"]);
  assert.ok((await page("aaaaa3")).financing); globalThis.__d1.sql.prepare("update dir_listing_pages set financing_until=? where code='aaaaa3'").run("2026-01-01T00:00:00+00:00"); assert.equal((await page("aaaaa3")).financing, null);
  await admin("update dir_listing_financing set declared_at=now()-interval '181 days'"); await minute(); assert.equal((await page("aaaaa3")).financing, null); assert.equal(rowsOf("dir_listing_pages").find((r) => r.code === "aaaaa3").financing_until, null);
});

test("every change reaches the copy with the next minute, and only the listings it touches", async () => {
  await on(); const same = async (what) => { await minute(); assert.deepEqual(plain(await shown()), plain(await fromDatabase(shown)), what); };
  const notes = async () => (await pg.query("select tbl,k from area_sync_log where area='anuncios' order by 1,2")).rows.map((r) => `${r.tbl === "dir_listing_pages" ? "page" : "photo"} ${JSON.parse(r.k)[0].slice(-3)}`).filter((x, i, a) => a.indexOf(x) === i);
  for (const [sql, touched] of [[`update dir_listings set title='Otro título' where id='${uid(601)}'`, ["page 601", "photo 701", "photo 702"]], [`update dir_listing_vehicle set mileage_km=99 where listing_id='${uid(601)}'`, ["page 601"]], [`update dir_listing_property set bedrooms=5 where listing_id='${uid(603)}'`, ["page 603"]],
    [`update dir_listing_media set status='removed',sort=null,removed_at=now() where id='${uid(702)}'`, ["page 601", "photo 702"]], [`update dir_places set name='Agencia nueva',slug='agencia-nueva' where id='${AGENCY}'`, ["page 602"]], [`update dir_places set phone='2222-0000' where id='${AGENCY}'`, []], [`update dir_places set status='hidden' where id='${AGENCY}'`, ["page 602"]], [`update dir_places set status='published' where id='${AGENCY}'`, ["page 602"]],
    [`update dir_listing_sellers set business_verified=false where profile_id='${DEALER}'`, ["page 602", "page 604"]], [`update dir_listing_financing set annual_rate_pct=12`, ["page 602"]], ["update dir_listing_limits set value=1 where key='financing_max_age_days'", ["page 602"]], ["update dir_listing_limits set value=5 where key='min_photos_publish'", []], ["update ref_vehicle_makes set name='Marca nueva' where id=9092", ["page 602"]], ["update ref_vehicle_models set name='Modelo nuevo' where id=9091", ["page 601", "page 605", "page 606", "page 607", "page 608"]],
    [`update dir_listings set moderation_status='review' where id='${uid(603)}'`, ["page 603", "photo 705"]], [`update dir_listings set status='published',published_at=now(),expires_at='2099-01-01' where id='${uid(605)}'`, ["page 605", "photo 706"]]]) { await admin(sql); assert.deepEqual(await notes(), touched, sql); await same(sql); }
  assert.deepEqual(rowsOf("dir_listing_pages").map((r) => r.code).sort(), ["aaaaa2", "aaaaa3", "aaaaa5", "aaaaa6"]); assert.deepEqual(rowsOf("dir_listing_photo_files").map((r) => r.id).sort(), [701, 704, 706].map(uid));
  // Requests, saves and views are not of this copy.
  await admin(`update dir_listing_requests set status='seen';delete from dir_listing_saves;insert into dir_listing_activity_daily(listing_id,day,metric,count) values('${uid(601)}','2026-12-01','view',1)`); assert.deepEqual(await notes(), []);
});

test("what the seller changes is seen at once, and is withdrawn from the copy at once", async () => {
  await admin("update dir_listing_limits set value=1 where key='min_photos_publish'"); await on(); globalThis.__user = { id: SELLER }; const done = async (r) => { assert.equal(r.status, 200, await r.clone().text()); return r.json(); }, act = uid(9001);
  await done(await app.photos.POST(post({ action: "remove", actionId: act, listingId: uid(601), mediaId: uid(702) }))); assert.equal((await page("aaaaa2")).photo_count, 1); assert.equal(await app.listingPhotoFromCopy(uid(702)), null);
  const revision = (await one("select revision from dir_listings where id=$1", [uid(601)])).revision; await done(await app.mine.POST(post({ action: "status", actionId: uid(9002), listingId: uid(601), revision, status: "sold" }, MINE))); assert.equal(await page("aaaaa2"), null); assert.ok(!rowsOf("dir_listing_pages").some((r) => r.code === "aaaaa2")); assert.equal((await photo(701))[0], 200, "its seller"); globalThis.__user = null; assert.equal((await photo(701))[0], 404);
  globalThis.__user = { id: DEALER }; await done(await app.financing.POST(post({ actionId: uid(9003), placeId: AGENCY, revision: 1, financing: null }))); assert.equal((await page("aaaaa3")).financing, null);
});

test("the inventory at its address in the main Worker: the answers of the old one, only for its seller, and repeating changes nothing twice", async () => {
  await admin("update dir_listing_limits set value=1 where key='min_photos_publish'"); await on();
  const read = async (at, path) => { const r = await app[at].GET(new Request(`https://site.test${path}?vertical=vehiculos`)); return [r.status, r.status === 200 ? await r.json() : null]; };
  const both = async () => { const now = await read("mine", MINE); assert.deepEqual(plain(now), plain(await read("before", "/api/pro/dir-listings"))); return now; };
  const change = (n, revision, action = 9101) => post({ action: "status", actionId: uid(action), listingId: uid(n), revision, status: "sold" }, MINE), revision = async (n) => (await one("select revision,status from dir_listings where id=$1", [uid(n)]));
  const first = await revision(601);
  globalThis.__user = null; assert.equal((await both())[0], 401); assert.equal((await app.mine.POST(change(601, first.revision))).status, 401);
  globalThis.__user = { id: DEALER }; assert.ok(!JSON.stringify(await both()).includes(uid(601)), "nobody sees the listings of another"); assert.equal((await app.mine.POST(change(601, first.revision))).status, 404); assert.deepEqual(await revision(601), first);
  globalThis.__user = { id: SELLER }; const [status, list] = await both(); assert.equal(status, 200); assert.ok(JSON.stringify(list).includes(uid(601)));
  const foreign = change(601, first.revision); assert.equal((await app.mine.POST(new Request(foreign, { headers: { "content-type": "application/json", origin: "https://otro.test" } }))).status, 403);
  // The database fails in the middle: nothing is kept, and the same send goes in later, once.
  const db = globalThis.__db; globalThis.__db = new Proxy(db, { get: (t, k) => (k === "rpc" ? (name, a) => (name === "dir_listing_mutate" ? Promise.reject(new TypeError("network")) : t.rpc(name, a)) : typeof t[k] === "function" ? t[k].bind(t) : t[k]) });
  assert.equal((await app.mine.POST(change(601, first.revision))).status, 503); globalThis.__db = db; assert.deepEqual(await revision(601), first);
  const said = await app.mine.POST(change(601, first.revision)); assert.equal(said.status, 200, await said.clone().text()); const after = await revision(601); assert.equal(after.status, "sold");
  const again = await app.mine.POST(change(601, first.revision)); assert.equal(again.status, 200); assert.deepEqual(plain(await again.json()), plain(await said.json())); assert.deepEqual(await revision(601), after);
  assert.equal((await app.before.POST(change(601, first.revision))).status, 200, "a screen that was open repeats it at the old address"); assert.deepEqual(await revision(601), after);
  assert.equal((await app.mine.POST(change(601, first.revision, 9102))).status, 409);
  for (const path of ["/api/negocio/%61nuncios", "/api/negocio/anuncios%2F"]) { assert.equal((await app.mine.GET(new Request(`https://site.test${path}?vertical=vehiculos`))).status, 404, path); assert.equal((await app.mine.POST(post({}, path))).status, 404, path); }
});

test("an incomplete, old, foreign, held or broken copy is not used", async () => {
  await on(); const read = async () => { asked.length = 0; assert.ok(await page("aaaaa2")); return !asked.length; }; assert.equal(await read(), true);
  for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000]]) { const good = state(k); setState(k, bad); assert.equal(await read(), false, k); assert.equal((await photo(701))[0], 200); setState(k, good); assert.equal(await read(), true); }
  globalThis.__d1 = { prepare: globalThis.__d1.prepare, batch: async () => { throw new Error("down"); } }; assert.equal(await read(), false); globalThis.__d1 = undefined; assert.equal(await read(), false);
});

test("only these files read the copy, and every write of the site passes through it", () => {
  const files = readdirSync("src", { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => [f, readFileSync(`src/${f}`, "utf8")]);
  assert.deepEqual(files.filter(([, t]) => /listings-copy'/.test(t)).map(([f]) => f), ["lib/directory/d1/listings.ts"]); assert.deepEqual(files.filter(([f, t]) => (/(readArea|queryArea)\(\s*["']anuncios["']/.test(t) || TABLES.some((x) => t.includes(x))) && !f.startsWith("lib/data-d1/")).map(([f]) => f), ["lib/directory/d1/listings-copy.ts"]);
  const lines = files.flatMap(([, t]) => t.split("\n")).filter((l) => /rpc\('dir_listing_(?:mutate|assign_agent|media_mutate|financing_set|moderate|expire_due|fx_refresh)'/.test(l)); assert.equal(lines.length, 5); for (const l of lines) assert.match(l, /writeArea\((?:'anuncios'|\[[^\]]*'anuncios'\])/);
  for (const [f, t] of files) for (const l of t.split("\n")) if (l.includes("rpc('dir_listing_public'")) assert.match(l, /readListings\(/, f);
});

test("with the switches on before 818 or 0010 exist, the database answers", async () => {
  const works = async (what) => { process.env.LISTINGS_D1_SYNC = process.env.LISTINGS_D1_READ = "1"; await minute(); assert.notEqual(state("complete"), "1", what); asked.length = 0; assert.ok(await page("aaaaa2")); assert.equal((await photo(701))[0], 200); assert.ok(asked.includes("dir_listing_public")); };
  globalThis.__d1 = d1(FILES.slice(0, 9)); await works("without 0010"); app = await bundle(SOURCE); await start(base.before); globalThis.__db = client(); globalThis.__d1 = d1(); globalThis.__jar = jar(); await works("without 818");
});

test("the browser roles cannot read any of this, and undoing 818 removes it and leaves the rest working", async () => {
  await pg.exec("reset role");
  for (const role of ["anon", "authenticated"]) { await pg.exec(`set role ${role}`); for (const sql of [...TABLES.map((t) => `select * from ${t}`), "select area_sync_rows('dir_listing_pages','{}')", "select area_sync_list('dir_listing_pages')", "select area_sync_changes('anuncios')", "select * from area_sync_log"]) await assert.rejects(pg.query(sql), /permission denied/, `${role} ${sql}`); await pg.exec("reset role"); assert.equal((await one("select has_function_privilege($1,'area_sync_note_listing()','execute') j", [role])).j, false); }
  for (const t of TABLES) assert.deepEqual((await pg.query("select privilege_type p from information_schema.role_table_grants where table_name=$1 and grantee='service_role'", [t])).rows.map((r) => r.p), ["SELECT"]);
  await pg.exec("set role service_role"); await on(); const before = plain(await fromDatabase(shown)); delete process.env.LISTINGS_D1_SYNC; delete process.env.LISTINGS_D1_READ; await pg.exec("reset role"); await pg.exec(readFileSync("docs/infra/rollback/818_listing_copies.sql", "utf8"));
  assert.equal(Number((await one("select (select count(*) from pg_trigger where tgname='area_sync_listing')+(select count(*) from area_sync_tables where area='anuncios')+(select count(*) from area_sync_state where area='anuncios')+(select count(*) from pg_class where relname in('dir_listing_pages','dir_listing_photo_files')) n")).n), 0);
  await pg.exec("set role service_role"); assert.deepEqual(plain(await shown()), before); await admin(`update dir_listings set title='Después de quitarla' where id='${uid(601)}'`); assert.equal((await page("aaaaa2")).title, "Después de quitarla");
  await pg.exec("reset role"); await pg.exec(readFileSync(SQL818, "utf8")); await pg.exec("set role service_role");
});
