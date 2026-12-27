// Run: node --test tests/direct-chat/ficha-d1.test.mjs
// The rest of the page of a place (photos, brand, menu, events, offers…) from its private copy (docs/infra/ficha-d1.md): the real SQL of
// migrations 270 to 289, 538 to 547, 581, 603, 604 and 720 with 808, 809, 810 and 812 as shipped, on an in-memory Postgres (PGlite), the
// real D1 tables on SQLite, and the application's own routes and pages with the switches off and on. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente } from "./_fuente.mjs";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const HOST = "demo.supabase.co", uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ANA, LUIS, MARTA, EVA, ADMIN] = [1, 2, 3, 4, 9].map(uid), PLACE = uid(101), sha = (n) => n.toString(16).padStart(64, "a");
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true", PRO_ENABLED: "true", DIR_VISITOR_PEPPER: "pepper-for-tests-only-0123456789abcdef" });
console.error = console.warn = () => {};

// ── The application, with its database, its session and its Worker replaced ──
const USER = "globalThis.__user";
const STUBS = {
  "@/lib/contact/no-response-server": "export const responseStanding=async()=>new Map();export const contactPaused=async()=>false;export const afterFollowupAnswer=async()=>{};export const reporterCounts=async()=>new Map();",
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>({});", "@/lib/supabase/get-user": `export const safeGetUser=async()=>${USER};export const knownPerson=safeGetUser;`,
  "@/lib/session/gateway": `export const readingPerson=async()=>${USER};export const knownPerson=readingPerson,pageUser=readingPerson,knownSession=async()=>null;`, "@/lib/auth/session-mfa": "export const sessionClosed=async()=>false;", "@/lib/auth/admin": "export const getApiAdmin=async()=>globalThis.__admin;",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;export const enforceRateLimitKey=async()=>null;",
  "@/lib/pro/route-common": `export const proSameOrigin=()=>true;export const proBoundedJson=(r)=>r.json();export const proBoundedForm=(r)=>r.formData();export class ProBodyError extends Error{};export const proRouteHeaders={};export const sniffImage=()=>null;export const proActor=async()=>${USER}?{user:${USER},db:globalThis.__db}:{error:new Response(null,{status:401})};`,
  "@/lib/directory/owner-notices": "export const notifyReviewReceived=async()=>{};export const notifyReviewReplied=async()=>{};export const notifyReservationReceived=async()=>{};",
  "@/lib/pro/workspace-user": "export const proWorkspaceMember=async()=>null;export const safeGetUser=async()=>globalThis.__user;", "@/lib/directory/place-photo-store": "const m=new Map();const s={name:'supabase',put:async(k,b,t)=>{m.set(k,{bytes:b,contentType:t});return 'created';},get:async(k)=>m.get(k)??{bytes:new Uint8Array([1]),contentType:'image/webp'},remove:async()=>{}};export const uploadPlacePhotoStore=async()=>s;export const placePhotoStoreOf=async()=>s;",
  "@/lib/after-response": "export const despuesDeResponder=(p)=>{Promise.resolve(p).catch(()=>{});};",
  "@/lib/directory/d1": "export const readDirectoryCopy=async(n)=>n==='place_page'?globalThis.__page:null;export const renewDirectoryPage=async()=>{};export const renewDirectoryPlace=async()=>{};export const hideFromDirectoryCopy=async()=>{};",
  "next/headers": "export const cookies=async()=>globalThis.__jar;export const headers=async()=>new Headers();",
  "next-intl/server": "export const getTranslations=async()=>(k)=>k;",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : /^@\/components\//.test(a.path) ? { path: a.path, namespace: "component" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
  // The pages are called, not drawn: every component is an empty one that keeps its name.
  b.onLoad({ filter: /.*/, namespace: "component" }, (a) => {
    const file = ["tsx", "ts"].map((x) => a.path.replace("@/", "src/") + `.${x}`).find((f) => existsSync(f)), names = new Set();
    for (const m of readFileSync(file, "utf8").matchAll(/^export\s+(?:async\s+)?(?:const|function)\s+([\w,=' ]+)|^export\s*\{([^}]+)\}/gm)) for (const n of (m[2] ?? m[1].split("=")[0]).split(",")) names.add(n.trim().split(/\s+as\s+/).at(-1));
    return { contents: [...names].filter((n) => /^\w+$/.test(n)).map((n) => `export const ${n}=Object.assign(()=>[],{part:"${n}"});`).join("") };
  });
} };
const bundle = async (contents) => {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", tsconfig: "tsconfig.json", plugins: [plugin], external: ["sharp", "next", "next/*", "react", "react/*"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
  const file = join(mkdtempSync(join(tmpdir(), "ficha-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react(?:\/[\w-]+)?)"/g, (_, m) => `from "${import.meta.resolve(m.startsWith("react") ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {readArea,refreshAreas,writeArea} from './src/lib/data-d1';
 export {placeParts,placeFromCopy,readPlace,photosByFromCopy} from './src/lib/directory/d1/place';export {publicRpc} from './src/lib/edge-cache/public-rpc';
 export * as photos from './src/app/api/lugar/[slug]/fotos/route';export * as photo from './src/app/api/fotos-lugar/[id]/route';export * as booking from './src/app/api/lugar/[slug]/reservas/route';
 export * as claim from './src/app/api/lugar/[slug]/reclamo/route';export * as brandClaim from './src/app/api/marca/[slug]/reclamo/route';export * as staff from './src/app/api/admin/directorio/route';
 export * as events from './src/app/api/negocio/lugar/route';export * as menu from './src/app/api/negocio/menu/route';export * as offers from './src/app/api/negocio/ofertas/route';
 export * as profile from './src/app/api/negocio/perfil/route';export * as tables from './src/app/api/negocio/reservas/route';export * as brandInfo from './src/app/api/pro/brand-info/route';
 export * as proEvents from './src/app/api/pro/place-events/route';export * as proMenu from './src/app/api/pro/menu/route';export * as proTables from './src/app/api/pro/table-reservations/route';
 export {default as placePage} from './src/app/[locale]/negocios/[slug]/page';export {default as menuPage} from './src/app/[locale]/negocios/[slug]/menu/page';
 export {default as eventsPage} from './src/app/[locale]/eventos/page';export {default as brandPage} from './src/app/[locale]/marca/[slug]/page';
 export {default as photosPage} from './src/app/[locale]/dashboard/negocio/fotos/page';export {default as mePage} from './src/app/[locale]/yo/page';`;
let app = await bundle(SOURCE);
const TABLES = app.AREAS.ficha.tables, AREAS = ["resenas", "ficha"];

// ── Supabase: the real migrations; the tables of the other areas only so that 808 can be applied ──
const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key,full_name text,is_disabled boolean default false);create table professionals(id uuid primary key,profile_id uuid);
   create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);create function content_is_held(text,uuid) returns boolean language sql as 'select false';
   create function pro_entitled(p_actor uuid) returns boolean language sql as 'select true';create function pro_has_module(p_owner uuid,p_module text) returns boolean language sql as 'select true';`);
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "280", "282", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "603", "604", "720"]) await pg.exec(readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8"));
  const other = readFileSync("supabase/migrations/808_area_copies.sql", "utf8");
  for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  await pg.exec("grant select on all tables in schema public to service_role;grant all on profiles,professionals,reviews to service_role;grant execute on all functions in schema public to service_role;");
  // The listings only have the columns that 810 copies: their real tables are in guardados-d1.test.mjs.
  for (const [t, key] of [["dir_listings", "id"], ["dir_listing_saves", "listing_id,profile_id"]]) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)},primary key(${key}))`);
  await pg.exec(other); for (const f of ["809_review_copies", "810_saved_copies", "812_place_copies", "813_business_copies"]) await pg.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return dir;
})();

let pg, asked;
const one = async (sql, args) => (await pg.query(sql, args)).rows[0];
const admin = async (sql) => { await pg.exec(`reset role;${sql};set role service_role`); };
const SQL_JSON = new Set(["p_input", "p_after"]);
/** The part of supabase-js that these routes use. Every request is written down; the errors are those of the database. */
function client() {
  const wrong = (e) => ({ data: null, count: null, error: { message: e.message, code: e.code === "42883" ? "PGRST202" : e.code, hint: e.hint } });
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "*", o = {}, max = null, single = false, set = null;
    const cond = (c, op, v) => { args.push(v); where.push(`t.${c} ${op} $${args.length}`); return q; };
    const q = {
      select(c = "*", options = {}) { cols = c; o = options; return q; }, eq: (c, v) => cond(c, "=", v), neq: (c, v) => cond(c, "<>", v), gte: (c, v) => cond(c, ">=", v), lt: (c, v) => cond(c, "<", v),
      in(c, v) { args.push(v); where.push(`t.${c}::text = any($${args.length}::text[])`); return q; }, is(c) { where.push(`t.${c} is null`); return q; },
      update(v) { set = v; return q; }, order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}`); return q; }, limit(n) { max = n; return q; }, maybeSingle() { single = true; return q; },
      async run() {
        asked.push(table); if (table === "dir_place_media" && !o.head) globalThis.__cols?.push(cols);
        const w = where.length ? ` where ${where.join(" and ")}` : "";
        try {
          if (set) {
            const vals = Object.entries(set).map(([k, v]) => { args.push(v); return `${k}=$${args.length}`; });
            const changed = (await pg.query(`update public.${table} t set ${vals}${w} returning t.id`, args)).rows;
            return { data: changed, error: null, count: null };
          }
          if (o.head) return { data: null, count: Number((await pg.query(`select count(*) n from public.${table} t${w}`, args)).rows[0].n), error: null };
          const pick = cols.split(/,(?![^(]*\))/).map((c) => c.trim()).map((c) => (/^dir_places/.test(c) ? `'dir_places',(select jsonb_build_object('name',p.name,'slug',p.slug) from public.dir_places p where p.id=t.place_id)` : `'${c}',t.${c}`));
          const rows = (await pg.query(`select jsonb_build_object(${pick}) j from public.${table} t${w}${order.length ? ` order by ${order}` : ""}${max === null ? "" : ` limit ${max}`}`, args)).rows.map((r) => r.j);
          return { data: single ? rows[0] ?? null : rows, error: null, count: null };
        } catch (e) { return wrong(e); }
      },
      then: (ok, no) => q.run().then(ok, no),
    };
    return q;
  };
  return { from, storage: { from: () => ({}) }, rpc: async (name, a = {}) => {
    asked.push(name);
    const keys = Object.keys(a);
    try { return { data: (await one(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}${SQL_JSON.has(k) && !name.startsWith("area_sync") ? "::jsonb" : ""}`)}) j`, keys.map((k) => a[k]))).j, error: null }; } catch (e) { return wrong(e); }
  } };
}
const rpc = async (name, a) => { const r = await client().rpc(name, a); if (r.error) throw new Error(r.error.message); return r.data; };

// ── The part of D1 that the copy uses ──
function d1() {
  const sql = new DatabaseSync(":memory:");
  for (const f of ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions"]) sql.exec(readFileSync(`cloudflare/d1/datos/migrations/${f}.sql`, "utf8"));
  const prepare = (text, values = []) => ({
    bind: (...v) => prepare(text, v), now: () => (/^\s*(select|with)/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  const db = { sql, uses: 0, prepare: (t) => { db.uses++; return prepare(t); }, batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const rowsOf = (table) => globalThis.__d1.sql.prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));
const state = (k, area = "ficha") => globalThis.__d1.sql.prepare("select v from copy_state where area=? and k=?").get(area, k)?.v;
const setState = (k, v, area = "ficha") => globalThis.__d1.sql.prepare("update copy_state set v=? where area=? and k=?").run(String(v), area, k);

// ── A public place with everything, and the same things on places that nobody should see ──
const place = (n, slug, extra = {}) => { const p = { id: uid(n), slug, name: `Lugar "${n}"`, vertical_id: "restaurant", status: "published", phone: "2222-3333", email: "dueno@correo.test", claim_status: "claimed", admin_area_1: "Alajuela", admin_area_2: "Atenas", locality: "Centro", lat: 9.97891, lng: -84.37912, location_precision: "exact", ...extra }; return `insert into dir_places(${Object.keys(p)}) values(${Object.values(p).map((v) => (v === null ? "null" : `'${v}'`))})`; };
const PLACES = { 101: ["soda-uno"], 102: ["soda-dos", { claim_status: "unclaimed", admin_area_1: "Cartago", locality: null }], 103: ["oculto", { status: "hidden" }], 104: ["cerrado", { status: "closed_permanently" }], 105: ["farmacia", { vertical_id: "pharmacy" }], 106: ["super", { vertical_id: "grocery" }], 107: ["borrador", { status: "draft" }], 108: ["en-disputa", { claim_status: "disputed", admin_area_1: null, currency: "USD" }], 109: ["ferreteria", { vertical_id: "hardware", admin_area_1: "San José" }], 110: ["vacio", {}] };
const FULL = [101, 102, 103, 104, 105, 106, 107, 108, 109], SLUGS = Object.values(PLACES).map((p) => p[0]);
const PIC = (place, n) => uid(place * 100 + n), EVENT = (place, n) => uid(20_000 + place * 100 + n), OFFER = (place, n) => uid(40_000 + place * 100 + n), SECTION = (place, n) => uid(60_000 + place * 100 + n), DISH = (place, n) => uid(80_000 + place * 100 + n);
const [CHAIN, OLD, OLDER, GONE, LONE, HID] = [701, 702, 703, 704, 705, 706].map(uid);
const SECRET = ["Motivo interno de moderación", "dueno@correo.test", "2222-3333", sha(10101), "Marta la borró"];
const media = (p, n, x = {}) => { const m = { id: PIC(p, n), place_id: uid(p), kind: "photo", url: `https://site.test/api/fotos-lugar/${PIC(p, n)}`, source_id: "owner", sort: 0, status: "active", origin: "owner", uploader_id: LUIS, sha256: sha(p * 100 + n), width: 800, height: 600, path_1600: `dir-places/${PIC(p, n)}/1600.webp`, path_800: `dir-places/${PIC(p, n)}/800.webp`, path_320: `dir-places/${PIC(p, n)}/320.webp`, caption: "Foto ñ", category: "food", created_at: `2026-05-0${1 + (n % 8)} 10:${p - 90}:00+00`, ...x }; return `insert into dir_place_media(${Object.keys(m)}) values(${Object.values(m).map((v) => (v === null ? "null" : `'${v}'`))})`; };
const TODAY = "(now() at time zone 'America/Costa_Rica')::date";
const full = (p) => `
${media(p, 1)};${media(p, 2, { origin: "user", source_id: "community", uploader_id: ANA, category: "menu", sort: 10 })};${media(p, 3, { origin: "user", source_id: "community", uploader_id: ANA, status: "pending", sort: 10 })};
${media(p, 4, { status: "hidden", moderation_reason: SECRET[0], moderated_by: ADMIN, moderated_at: "2026-06-01" })};${media(p, 5, { status: "removed", uploader_id: MARTA, caption: SECRET[4] })};${media(p, 6, { kind: "logo" })};
insert into dir_place_media(id,place_id,kind,url,source_id,origin) values('${PIC(p, 7)}','${uid(p)}','photo','https://site.test/semilla.webp','osm','seed');
insert into dir_events(id,place_id,title,starts_at,ends_at,price_text,description,created_by,status,moderation_status,moderation_reason) values
 ('${EVENT(p, 1)}','${uid(p)}','Música en vivo',now()+interval '2 days',null,'¢5 000','Con "banda"','${LUIS}','published','published',null),('${EVENT(p, 2)}','${uid(p)}','Feria de varios días',now()-interval '3 days',now()+interval '1 day 0.25 seconds',null,null,'${LUIS}','published','published',null),
 ('${EVENT(p, 3)}','${uid(p)}','Evento vencido',now()-interval '40 days',null,null,null,'${LUIS}','published','published',null),('${EVENT(p, 4)}','${uid(p)}','Evento cancelado',now()+interval '3 days',null,null,null,'${LUIS}','cancelled','published',null),
 ('${EVENT(p, 5)}','${uid(p)}','Evento oculto',now()+interval '3 days',null,null,null,'${LUIS}','published','hidden','${SECRET[0]}');
insert into dir_place_offers(id,place_id,title,terms,starts_on,ends_on,on_checkin,status,created_by) values('${OFFER(p, 1)}','${uid(p)}','Dos por uno','Hasta agotar',${TODAY}-2,${TODAY},true,'active','${LUIS}'),('${OFFER(p, 2)}','${uid(p)}','Café gratis','Con el almuerzo',${TODAY},${TODAY}+5,false,'active','${LUIS}'),
 ('${OFFER(p, 3)}','${uid(p)}','Oferta vencida','x',${TODAY}-9,${TODAY}-1,false,'active','${LUIS}'),('${OFFER(p, 4)}','${uid(p)}','Oferta futura','x',${TODAY}+1,${TODAY}+9,false,'active','${LUIS}'),('${OFFER(p, 5)}','${uid(p)}','Oferta terminada','x',${TODAY}-1,${TODAY}+9,false,'ended','${LUIS}');
insert into dir_place_about(place_id,about,updated_by) values('${uid(p)}','Somos una soda "familiar" ñ','${LUIS}');insert into dir_place_order_links(place_id,channel,value,updated_by) values('${uid(p)}','whatsapp','https://wa.me/50688887777','${LUIS}');
insert into dir_reservation_settings(place_id,enabled,waitlist_enabled,party_max,horizon_days,min_notice_minutes,slots,updated_by) values('${uid(p)}',true,true,8,30,60,'[{"weekday":6,"time":"18:00","capacity":10},{"weekday":1,"time":"12:00","capacity":4},{"weekday":1,"time":"13:00","capacity":4},{"weekday":0,"time":"12:00","capacity":4},{"weekday":2,"time":"12:00","capacity":4},{"weekday":3,"time":"12:00","capacity":4},{"weekday":4,"time":"12:00","capacity":4},{"weekday":5,"time":"12:00","capacity":4}]','${LUIS}');
insert into pro_menu_settings(place_id,prices_include_iva,prices_include_service,service_charge,iva_bps,service_bps) values('${uid(p)}',${p % 2 === 0},false,true,1300,1000);
insert into pro_menu_sections(id,place_id,name_es,name_en,description_es,sort,status) values('${SECTION(p, 1)}','${uid(p)}','Platos fuertes','Mains','Con arroz',2,'active'),('${SECTION(p, 2)}','${uid(p)}','Bebidas',null,null,1,'active'),('${SECTION(p, 3)}','${uid(p)}','Archivada',null,null,3,'archived'),('${SECTION(p, 4)}','${uid(p)}','Sin platos',null,null,4,'active');
insert into pro_menu_items(id,place_id,section_id,name_es,name_en,description_es,price_minor,dietary,availability,available_from,available_until,photo_url,photo_alt_es,sort,status) values
 ('${DISH(p, 1)}','${uid(p)}','${SECTION(p, 1)}','Casado','Casado plate','Con "ensalada"',350055,'{vegano,vegetariano}','available','06:00','10:30','https://site.test/casado.webp','Un casado',2,'published'),('${DISH(p, 2)}','${uid(p)}','${SECTION(p, 1)}','Arroz con pollo',null,null,299999,'{}','sold_out',null,null,null,null,1,'published'),
 ('${DISH(p, 3)}','${uid(p)}','${SECTION(p, 1)}','Plato borrador',null,null,1,'{}','available',null,null,null,null,3,'draft'),('${DISH(p, 4)}','${uid(p)}','${SECTION(p, 1)}','Plato archivado',null,null,1,'{}','available',null,null,null,null,4,'archived'),('${DISH(p, 5)}','${uid(p)}','${SECTION(p, 1)}','Plato no disponible',null,null,1,'{}','unavailable',null,null,null,null,5,'published'),
 ('${DISH(p, 6)}','${uid(p)}','${SECTION(p, 2)}','Fresco',null,null,0,'{}','available',null,null,null,null,1,'published'),('${DISH(p, 7)}','${uid(p)}','${SECTION(p, 3)}','Plato de sección archivada',null,null,5,'{}','available',null,null,null,null,1,'published')`;
const SEED = `
insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,80) n;
insert into profiles(id,full_name) values('${ANA}','Ana Prueba'),('${LUIS}','Luis Dueño'),('${MARTA}','Marta Antes'),('${EVA}','Eva Otra');
update dir_verticals set requires_license=true where id='pharmacy';update dir_verticals set active=false where id='grocery';
${Object.entries(PLACES).map(([n, [slug, extra]]) => place(n, slug, extra)).join(";")};
${[101, 103, 108, 109].map((p) => `insert into dir_place_managers(id,place_id,user_id,role,granted_by) values('${uid(400 + p)}','${uid(p)}','${LUIS}','manager','${ADMIN}')`).join(";")};
insert into dir_place_managers(id,place_id,user_id,role,granted_by,status,revoked_at,revoke_reason) values('${uid(301)}','${PLACE}','${MARTA}','manager','${ADMIN}','revoked',now(),'left'),('${uid(302)}','${uid(110)}','${MARTA}','manager','${ADMIN}','revoked',now(),'left');
update dir_places set rating_avg=4.35,rating_count=3 where slug='soda-uno';update dir_places set rating_avg=3.6,rating_count=2 where slug='en-disputa';
insert into dir_brands(id,slug,name,website,description_es,status,claim_status) values('${CHAIN}','cadena','Cadena "Uno"','https://cadena.test','Varias sodas','active','unclaimed'),('${LONE}','sola','Marca de una sede',null,null,'active','unclaimed'),('${HID}','marca-oculta','Marca Oculta',null,null,'hidden','unclaimed');
insert into dir_brands(id,slug,name,status,merged_into) values('${OLD}','vieja','Cadena Vieja','merged','${CHAIN}'),('${GONE}','a-la-oculta','Terminó oculta','merged','${HID}');insert into dir_brands(id,slug,name,status,merged_into) values('${OLDER}','mas-vieja','Cadena más vieja','merged','${OLD}');
insert into dir_place_brands(place_id,brand_id,source,action_id) select id,'${CHAIN}','staff',gen_random_uuid() from dir_places where slug in('soda-uno','soda-dos','oculto','cerrado','farmacia','super','borrador','en-disputa');insert into dir_place_brands(place_id,brand_id,source,action_id) select id,'${LONE}','staff',gen_random_uuid() from dir_places where slug='ferreteria';
${FULL.map(full).join(";")};
update dir_reservation_settings set enabled=false where place_id='${uid(102)}';update dir_place_media set attribution='{"author":"Autora","license":"CC BY 4.0"}' where id='${PIC(101, 1)}';`;
const jar = () => { const m = new Map(); return { set: (k, v) => m.set(k, v), has: (k) => m.has(k), get: (k) => (m.has(k) ? { name: k, value: m.get(k) } : undefined), getAll: () => [...m].map(([name, value]) => ({ name, value })) }; };
const KEYS = ["REVIEWS_D1_SYNC", "PLACE_D1_SYNC", "PLACE_D1_READ"];
beforeEach(async () => {
  [...KEYS, "REVIEWS_D1_READ"].forEach((k) => delete process.env[k]);
  await pg?.close(); pg = new PGlite({ loadDataDir: base }); await pg.exec("set timezone='UTC'"); await pg.exec(`set session_replication_role=replica;${SEED};set session_replication_role=origin`); await pg.exec("set role service_role");
  asked = []; Object.assign(globalThis, { __d1: d1(), __db: client(), __user: null, __admin: null, __page: null, __jar: jar() });
  app = await bundle(SOURCE); // a failure makes the copy rest: every test starts without that memory
});
after(() => pg?.close());
const minute = async () => { for (const a of AREAS) await app.syncArea(globalThis.__d1, rpc, a, HOST); };
async function fill() {
  for (const a of AREAS) {
    for (let i = 0; i < 8 && state("complete", a) !== "1"; i++) { const t = Date.now() + i * 60_000; assert.equal((await app.syncArea(globalThis.__d1, rpc, a, HOST, () => t)).reason, undefined, a); }
    assert.equal(state("complete", a), "1", a); setState("fresh_at", Date.now(), a);
  }
  asked.length = 0;
}
const on = async () => { KEYS.forEach((k) => { process.env[k] = "1"; }); await fill(); };
const plain = (x) => JSON.parse(JSON.stringify(x ?? null));
const params = (slug) => ({ params: Promise.resolve({ slug }) });
const post = (body) => new Request("https://site.test/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const as = (id) => { globalThis.__user = id ? { id, user_metadata: {} } : null; };
const FUNCTIONS = { brand: "dir_place_brand_public", events: "dir_place_events_public", order: "dir_order_link_public", about: "dir_place_about_public", offers: "dir_place_offers_public", reservation: "dir_reservation_public_config", menu: "dir_place_menu_public" };
/** The same question to the database and to the copy. `here`: whether the copy answers it alone, or leaves it to the database. */
const same = async (name, args, here = true) => {
  const want = await client().rpc(name, args); assert.equal(want.error, null, want.error?.message); asked.length = 0;
  const got = await app.readPlace(client()).rpc(name, args);
  assert.deepEqual(asked, here ? [] : [name], `${name} ${JSON.stringify(args)}`); assert.deepEqual(plain(got.data), plain(want.data), `${name} ${JSON.stringify(args)}`);
  return plain(got.data);
};
/** What a visitor gets of one block, and that nobody asked the database for it. */
const now = async (part, slug = "soda-uno") => { asked.length = 0; const p = await app.placeParts(slug, [part]); assert.ok(p, part); assert.deepEqual(asked, []); return plain(p[part]); };
const ok = async (r, status = 200) => { assert.equal(r.status, status, await r.clone().text()); return r.json(); };
const isPublic = async (slug) => (await rpc("dir_place_public", { p_slug: slug })) !== null;

test("the three lists of tables and columns are the same, and what is internal never leaves the database", async () => {
  const listed = (await pg.query("select tbl,cols from area_sync_tables where area='ficha' or tbl='dir_places'")).rows;
  assert.deepEqual(listed.map((r) => r.tbl).sort(), [...TABLES, "dir_places"].sort());
  for (const { tbl, cols } of listed) {
    // What 909 adds is compared in menu-primero-d1.test.mjs.
    assert.deepEqual([...cols, ...(app.LATER_COLUMNS[tbl] ?? [])].sort(), Object.keys(app.TABLES[tbl]).sort(), tbl);
    assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), [...cols].sort(), `${tbl} in D1`);
    for (const { c, d } of (await pg.query("select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name=$1 and column_name=any($2)", [tbl, cols])).rows)
      assert.equal(app.TABLES[tbl][c], d === "boolean" ? "bool" : ["integer", "bigint", "numeric", "smallint"].includes(d) ? "num" : ["jsonb", "ARRAY"].includes(d) ? "json" : d === "text" ? "text" : "id", `${tbl}.${c}`);
    for (const c of ["moderation_reason", "moderated_by", "moderated_at", "sha256", "created_by", "updated_by", "member_id", "import_id", "phone", "email"]) assert.ok(!cols.includes(c), `${tbl}.${c}`);
  }
  await fill(); const everything = JSON.stringify([...TABLES, "dir_places"].map((t) => globalThis.__d1.sql.prepare(`select * from ${t}`).all()));
  // The caption of a removed photo is the only one of these that is content: its row is kept until the database deletes it.
  for (const secret of SECRET.slice(0, 4)) assert.ok(!everything.includes(secret), secret);
});

test("the first load copies every row with the same content, and counts both sides", async () => {
  await fill();
  const sort = (l) => l.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();
  for (const t of [...TABLES, "dir_places"]) {
    // Without 909 the source does not give these, and in the copy they are null.
    const want = (await pg.query(`select jsonb_build_object(${Object.keys(app.TABLES[t]).map((c) => `'${c}',${app.LATER_COLUMNS[t]?.includes(c) ? "null" : c}`)}) j from public.${t}`)).rows.map((r) => r.j);
    assert.ok(want.length > 1, t); assert.deepEqual(sort(rowsOf(t)), sort(want), t);
    const c = JSON.parse(state(`compared_${t}`, t === "dir_places" ? "resenas" : "ficha")); assert.deepEqual([c.source, c.copy], [want.length, want.length], t);
  }
});

test("a copy of the reviews loaded before 812 is compared whole again: no place is left without its claim", async () => {
  // The undo of 812 alone and applying it again is the same moment: the places were already there.
  await fill(); globalThis.__d1.sql.exec("update dir_places set claim_status=null,currency=null,lat=null,_h='antes'");
  await admin("update area_sync_state set read_at=null where area='resenas'"); const t = Date.now();
  for (let i = 0; i < 4; i++) await app.syncArea(globalThis.__d1, rpc, "resenas", HOST, () => t + i * 60_000);
  assert.equal(state("complete", "resenas"), "1"); assert.ok(rowsOf("dir_places").every((p) => p.claim_status && p.currency && p.lat));
});

test("only a change in what is copied is noted; a change made with SQL arrives in the next minute", async () => {
  await fill(); const noted = async () => Number((await one("select count(*) n from area_sync_log")).n), before = await noted();
  await admin(`update dir_place_media set moderation_reason='Otro motivo',revision=revision+1 where status='hidden';update dir_events set revision=revision+1;update dir_place_about set revision=revision+1;update pro_menu_settings set menu_version=menu_version+1;update dir_brands set revision=revision+1 where status='active'`);
  assert.equal(await noted(), before);
  await admin(`update dir_place_about set about='Otro texto' where place_id='${PLACE}';delete from dir_place_offers where id='${OFFER(101, 2)}'`); assert.equal(await noted(), before + 2); await minute();
  assert.equal(rowsOf("dir_place_about").find((a) => a.place_id === PLACE).about, "Otro texto"); assert.ok(!rowsOf("dir_place_offers").some((o) => o.id === OFFER(101, 2)));
});

test("the copy answers as the functions of the database: every block of every place", async () => {
  await on();
  for (const slug of SLUGS) {
    const here = await isPublic(slug); for (const name of Object.values(FUNCTIONS)) await same(name, { p_slug: slug }, here);
    asked.length = 0; const all = await app.placeParts(slug, ["claim", "messages", "photos", ...Object.keys(FUNCTIONS)]); assert.deepEqual(asked, []);
    if (!here) { assert.equal(all, null, slug); continue; }
    for (const [k, name] of Object.entries(FUNCTIONS)) assert.deepEqual(plain(all[k]), plain(await rpc(name, { p_slug: slug })), `${slug} ${k}`);
    const row = await one("select id,claim_status from dir_places where slug=$1", [slug]); assert.deepEqual(plain(all.claim), row);
    assert.equal(all.messages, (await rpc("dir_place_messaging_ok", { p_place: row.id })) === true, `${slug} messages`);
    const photos = (await pg.query("select url,category,origin,uploader_id from dir_place_media where place_id=$1 and kind='photo' and status='active' and origin<>'seed' order by url", [row.id])).rows;
    assert.deepEqual(plain(all.photos).sort((a, b) => (a.url < b.url ? -1 : 1)), photos);
  }
  assert.ok((await now("menu")).sections.length === 2 && (await now("events")).length === 2 && (await now("offers")).length === 2 && (await now("reservation")).weekdays.length === 7 && (await now("messages")) === true && (await now("brand")).branches > 2);
  for (const bad of ["no-existe", "X", null]) await same("dir_place_menu_public", { p_slug: bad }, false);
});

test("the prices of a menu are those of the database, with and without tax and service", async () => {
  await on();
  for (const [iva, service, charge, bps] of [[true, true, true, 1300], [true, false, true, 1300], [false, true, true, 1300], [false, false, true, 1300], [true, false, false, 1300], [false, false, false, 1300], [false, false, true, 0]]) {
    await admin(`update pro_menu_settings set prices_include_iva=${iva},prices_include_service=${service},service_charge=${charge},service_bps=${charge ? 1000 : 0},iva_bps=${bps} where place_id='${PLACE}'`); await minute();
    await same("dir_place_menu_public", { p_slug: "soda-uno" });
  }
});

test("a brand: its branches in order, its rating, the one it was merged into, and none when it is hidden", async () => {
  await on();
  const chain = await same("dir_brand_public", { p_slug: "cadena" }); assert.deepEqual(chain.branches.map((b) => b.slug).sort(), ["en-disputa", "soda-dos", "soda-uno"]); assert.ok(chain.rating.count === 5 && chain.provinces.length === 2);
  assert.deepEqual(await same("dir_brand_public", { p_slug: "vieja" }), { mergedInto: "cadena" }); await same("dir_brand_public", { p_slug: "mas-vieja" }); await same("dir_brand_public", { p_slug: "sola" });
  for (const slug of ["marca-oculta", "a-la-oculta", "ninguna", "NO"]) assert.equal(await same("dir_brand_public", { p_slug: slug }, false), null);
  for (const [a, n] of [["4.10", 7], ["4.15", 1], ["4.95", 13]]) { await admin(`update dir_places set rating_avg=${a},rating_count=${n} where slug='soda-dos'`); await minute(); await same("dir_brand_public", { p_slug: "cadena" }); }
});

test("the page of events: dates, filters and pages as the database, and what it does not know goes there", async () => {
  await on(); const ask = (a = {}, here = true) => same("dir_events_public", { p_from: null, p_province: null, p_vertical: null, p_limit: 30, p_offset: 0, ...a }, here), day = (n) => new Date(Date.now() - 6 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
  const all = await ask(); assert.ok(all.total >= 8 && all.items.every((e) => !/vencido|cancelado|oculto/.test(e.title)));
  for (const p_from of [day(0), day(1), day(2), day(3), day(-4), day(-45), day(60)]) await ask({ p_from });
  for (const p_province of ["Alajuela", "San José", "Limón"]) for (const p_vertical of [null, "restaurant", "hardware"]) await ask({ p_province, p_vertical });
  for (const [p_limit, p_offset] of [[1, 0], [3, 2], [3, 6], [500, 0], [0, 0], [30, 90]]) await ask({ p_limit, p_offset });
  asked.length = 0; for (const p_from of ["2026-02-31", "ayer", 5]) assert.equal(await app.placeFromCopy("dir_events_public", { p_from }), null);
});

test("a photo is served to anyone only while it is approved on a public place; the rest is asked to the database", async () => {
  await on();
  for (const p of FULL) for (let n = 1; n <= 7; n++) await same("dir_place_photo_object", { p_id: PIC(p, n), p_staff: false }, [1, 2, 6].includes(n) && await isPublic(PLACES[p][0]));
  asked.length = 0; assert.equal((await app.photo.GET(new Request("https://site.test/x?s=320"), { params: Promise.resolve({ id: PIC(101, 1) }) })).status, 200); assert.deepEqual(asked, []);
  assert.deepEqual((await (await app.photo.GET(new Request("https://site.test/x?meta=1"), { params: Promise.resolve({ id: PIC(101, 1) }) })).json()).attribution.author, "Autora");
  for (const id of [PIC(101, 3), PIC(101, 4), PIC(101, 5), PIC(103, 1), PIC(107, 1)]) assert.equal((await app.photo.GET(new Request("https://site.test/x"), { params: Promise.resolve({ id }) })).status, 404, id);
  // The team sees the pending one: always the database.
  globalThis.__admin = { id: ADMIN }; asked.length = 0; assert.equal((await app.photo.GET(new Request("https://site.test/x"), { params: Promise.resolve({ id: PIC(101, 3) }) })).status, 200); assert.ok(asked.includes("dir_place_photo_object"));
});

test("off: the same client, the same questions as today, and the copy untouched", async () => {
  const db = client(); assert.equal(app.readPlace(db), db);
  process.env.PLACE_D1_READ = "1"; assert.equal(app.readPlace(db), db, "reading needs the copy to be kept too"); process.env.PLACE_D1_SYNC = "1"; assert.equal(app.readPlace(db), db, "and that of the places"); KEYS.forEach((k) => delete process.env[k]);
  assert.equal(app.placeParts("soda-uno", ["menu"]), null); assert.equal(await app.placeFromCopy("dir_place_menu_public", { p_slug: "soda-uno" }), null); assert.equal(await app.photosByFromCopy(ANA), null);
  const questions = async (work) => { asked.length = 0; await work(); return [...asked]; };
  assert.deepEqual(await questions(() => app.menuPage({ params: Promise.resolve({ locale: "es", slug: "soda-uno" }) })), ["dir_place_menu_public"]);
  assert.deepEqual(await questions(() => app.eventsPage({ params: Promise.resolve({ locale: "es" }), searchParams: Promise.resolve({}) })), ["dir_events_public"]);
  assert.deepEqual(await questions(() => app.photo.GET(new Request("https://site.test/x"), { params: Promise.resolve({ id: PIC(101, 1) }) })), ["dir_place_photo_object"]);
  as(LUIS); assert.deepEqual((await questions(() => app.offers.POST(post({ op: "end", offerId: OFFER(101, 2), placeId: PLACE })))).at(-1), "dir_owner_offer_write");
  as(ANA); const page = await questions(() => view("soda-uno")); for (const n of [...Object.values(FUNCTIONS), "dir_place_media", "dir_place_messaging_ok"]) assert.ok(page.includes(n), n);
  assert.equal(globalThis.__d1.uses, 0);
});

test("incomplete, old, foreign, held back or failing, its copy or that of the places: the database answers", async () => {
  await on(); const read = async () => { asked.length = 0; const r = await app.readPlace(client()).rpc("dir_place_about_public", { p_slug: "soda-uno" }); assert.ok(r.data.includes("familiar")); return asked.length === 0; };
  assert.equal(await read(), true);
  for (const area of AREAS) for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000]]) { const good = state(k, area); setState(k, bad, area); assert.equal(await read(), false, `${area} ${k}`); assert.equal(await app.placeParts("soda-uno", ["about"]), null); assert.equal(await app.photosByFromCopy(ANA), null); setState(k, good, area); assert.equal(await read(), true); }
  const real = globalThis.__d1; let tries = 0; globalThis.__d1 = { prepare: real.prepare, batch: async () => { tries++; throw new Error("down"); } };
  assert.equal(await read(), false); assert.equal(await read(), false); assert.equal(tries, 1, "rests after a failure");
  globalThis.__d1 = undefined; assert.equal(await read(), false);
});

// ── Pages ──
const tree = (x, seen = []) => { if (Array.isArray(x)) x.forEach((c) => tree(c, seen)); else if (x && typeof x === "object") { if (x.type?.part) seen.push([x.type.part, plain(Object.fromEntries(Object.entries(x.props).filter(([k]) => k !== "children")))]); tree(x.props?.children, seen); for (const [k, v] of Object.entries(x.props ?? {})) if (k !== "children" && v && typeof v === "object") tree(v, seen); } return seen; };
const view = async (slug) => tree(await app.placePage({ params: Promise.resolve({ locale: "es", slug }) }));
test("the pages show the same with the copy on, and none of these blocks asks the database", async () => {
  const all = async () => {
    const out = {}, params = (x = {}) => Promise.resolve({ locale: "es", ...x });
    for (const [who, id] of [["nobody", null], ["customer", ANA], ["manager", LUIS], ["revoked", MARTA]]) { as(id); out[who] = await view("soda-uno"); out[`${who} dos`] = await view("soda-dos"); }
    as(null); out.menu = tree(await app.menuPage({ params: params({ slug: "soda-uno" }) })); out.events = tree(await app.eventsPage({ params: params(), searchParams: Promise.resolve({ provincia: "Alajuela" }) }));
    out.brand = tree(await app.brandPage({ params: params({ slug: "cadena" }), searchParams: Promise.resolve({}) }));
    as(LUIS); out.photos = plain(await app.photosPage({ params: params(), searchParams: Promise.resolve({ lugar: "soda-uno" }) })); as(ANA); out.me = plain(await app.mePage({ params: params() }));
    return out;
  };
  const before = await all(); assert.ok(before.nobody.length > 5 && JSON.stringify(before.menu).includes("Casado") && JSON.stringify(before.events).includes("Música en vivo"));
  await on(); globalThis.__cols = []; const after = await all(); for (const k of Object.keys(before)) assert.ok(isDeepStrictEqual(after[k], before[k]), k);
  const left = new Set(asked); for (const n of [...Object.values(FUNCTIONS), "dir_brand_public", "dir_brand_public_if_changed", "dir_events_public", "dir_place_messaging_ok"]) assert.ok(!left.has(n), n);
  // The photos of the cards of other places (card-extras.ts, near-places.ts) belong to the listings, which come later.
  assert.ok(globalThis.__cols.length && globalThis.__cols.every((c) => !/uploader_id|caption|status,/.test(c)), String(globalThis.__cols));
  assert.ok(left.has("dir_place_managers"), "who manages the panel is still asked to the database");
});

test("a page that nobody should see asks the database, which decides", async () => {
  await on(); as(ANA); for (const slug of ["oculto", "borrador", "farmacia", "super", "no-existe"]) { asked.length = 0; const e = await app.placePage({ params: Promise.resolve({ locale: "es", slug }) }).then(() => "shown", (x) => String(x.digest ?? x.message)); assert.match(e, /404|NOT_FOUND|REDIRECT/, slug); assert.ok(asked.includes("dir_place_public"), slug); }
  // The page left while other questions were on their way: they end before this database is closed.
  await new Promise((r) => setTimeout(r, 50)); await pg.query("select 1");
});

// ── Writing: the database first, then the copy, before the answer ──
const businessPost = (route, body) => app[route].POST(post(body));
let actions = 0; const act = () => uid(900_000 + ++actions);
test("whoever writes sees it at once: events, order, offers, description, reservations and menu", async () => {
  await on(); as(LUIS); const soon = new Date(Date.now() + 5 * 86_400_000).toISOString();
  for (const [route, event] of [["events", uid(950)], ["proEvents", uid(951)]]) {
    const has = async () => (await now("events")).find((e) => e.id === event)?.title;
    await ok(await businessPost(route, { op: "event", input: { action: "create", actionId: act(), eventId: event, placeId: PLACE, event: { title: "Noche de baile", startsAt: soon } } })); assert.equal(await has(), "Noche de baile");
    await ok(await businessPost(route, { op: "event", input: { action: "update", actionId: act(), eventId: event, revision: 1, event: { title: "Noche de salsa", startsAt: soon } } })); assert.equal(await has(), "Noche de salsa");
    await ok(await businessPost(route, { op: "event", input: { action: "cancel", actionId: act(), eventId: event, revision: 2 } })); assert.equal(await has(), undefined);
  }
  await ok(await businessPost("events", { op: "order", input: { actionId: act(), placeId: PLACE, revision: 1, channel: "phone", value: "2222-4444" } })); assert.deepEqual(await now("order"), { channel: "phone", value: "2222-4444" });
  await ok(await businessPost("proEvents", { op: "order", input: { actionId: act(), placeId: PLACE, revision: 2, channel: null, value: null } })); assert.equal(await now("order"), null);
  const today = new Date(Date.now() - 6 * 3_600_000).toISOString().slice(0, 10);
  await ok(await businessPost("offers", { op: "create", offerId: uid(952), placeId: PLACE, title: "Postre gratis", terms: "Una por mesa", startsOn: today, endsOn: today, onCheckin: false })); assert.ok((await now("offers")).some((o) => o.id === uid(952)));
  await ok(await businessPost("offers", { op: "end", offerId: uid(952), placeId: PLACE })); assert.ok(!(await now("offers")).some((o) => o.id === uid(952)));
  await ok(await businessPost("profile", { action: "about", actionId: act(), placeId: PLACE, revision: 1, about: "Abrimos los domingos" })); assert.equal(await now("about"), "Abrimos los domingos");
  await ok(await businessPost("profile", { action: "about", actionId: act(), placeId: PLACE, revision: 2, about: "" })); assert.equal(await now("about"), null);
  const settings = { placeId: PLACE, waitlistEnabled: false, partyMax: 5, horizonDays: 10, minNoticeMinutes: 0, slots: [{ weekday: 3, time: "12:00", capacity: 4 }] };
  await ok(await businessPost("tables", { op: "settings", input: { ...settings, actionId: act(), revision: 1, enabled: true } })); assert.deepEqual((({ partyMax, weekdays }) => [partyMax, weekdays])(await now("reservation")), [5, [3]]);
  await ok(await businessPost("proTables", { op: "settings", input: { ...settings, actionId: act(), revision: 2, enabled: false } })); assert.equal(await now("reservation"), null);
  const dishes = async () => (await now("menu")).sections.flatMap((s) => s.items.map((i) => i.nameEs));
  await ok(await businessPost("menu", { action: "items_publish", actionId: act(), placeId: PLACE, itemIds: [DISH(101, 3)] })); assert.ok((await dishes()).includes("Plato borrador"));
  await ok(await businessPost("proMenu", { action: "item_archive", actionId: act(), placeId: PLACE, itemId: DISH(101, 1), revision: 1 })); assert.ok(!(await dishes()).includes("Casado"));
  await ok(await businessPost("menu", { action: "settings", actionId: act(), placeId: PLACE, revision: 1, pricesIncludeIva: true, pricesIncludeService: true, serviceCharge: true })); assert.equal((await now("menu")).pricing.pricesIncludeIva, true); await same("dir_place_menu_public", { p_slug: "soda-uno" });
  for (const area of AREAS) assert.equal(state("hold", area), "0");
});

const upload = async (id, fields = {}, color = "#c03020") => {
  const sharp = (await import("sharp")).default, f = new FormData(), make = async (width) => new Blob([await sharp({ create: { width, height: width * 0.75, channels: 3, background: color } }).webp().toBuffer()], { type: "image/webp" });
  // As the browser sends it: already in its three sizes.
  for (const [k, w] of [["file", 1600], ["v800", 800], ["v320", 320]]) f.set(k, await make(w), `${k}.webp`); f.set("uploadId", id);
  for (const [k, v] of Object.entries(fields)) f.set(k, v); return app.photos.POST(new Request("https://site.test/x", { method: "POST", body: f }), params("soda-uno"));
};
test("whoever writes sees it at once: a photo, the cover, the logo, taking one away and what the team decides", async () => {
  await on(); as(LUIS); const urls = async () => (await now("photos")).map((p) => p.url);
  const own = await ok(await upload(uid(960), { category: "interior" })); assert.equal(own.photo.status, "approved"); assert.ok((await urls()).some((u) => u.includes(own.photo.id)));
  const panel = async () => { asked.length = 0; const r = await app.readArea("ficha", client()).from("dir_place_media").select("id,sort,kind").eq("place_id", PLACE).eq("status", "active").order("sort", { ascending: true }); assert.deepEqual(asked, []); return r.data; };
  await ok(await app.photos.POST(post({ action: "cover", mediaId: own.photo.id }), params("soda-uno"))); assert.equal((await panel())[0].id, own.photo.id);
  const logo = await ok(await upload(uid(961), { purpose: "logo" }, "#2030c0")); assert.deepEqual((await panel()).filter((m) => m.kind === "logo").map((m) => m.id), [logo.photo.id], "the old logo leaves with it");
  await ok(await app.photos.POST(post({ action: "remove", actionId: act(), mediaId: own.photo.id }), params("soda-uno"))); assert.ok(!(await urls()).some((u) => u.includes(own.photo.id)));
  as(ANA); const hers = await ok(await upload(uid(962), {}, "#20c030")); assert.equal(hers.photo.status, "pending"); assert.ok(!(await urls()).some((u) => u.includes(hers.photo.id)), "not public until the team approves it");
  asked.length = 0; assert.deepEqual((await app.photosByFromCopy(ANA)).filter((p) => p.id === hers.photo.id).map((p) => p.status), ["pending"]); assert.deepEqual(asked, []);
  globalThis.__admin = { id: ADMIN }; await ok(await app.staff.POST(post({ kind: "photo", actionId: act(), mediaId: hers.photo.id, decision: "approve", expectedStatus: "pending" }))); assert.ok((await urls()).some((u) => u.includes(hers.photo.id)));
  await ok(await app.staff.POST(post({ kind: "photo", actionId: act(), mediaId: hers.photo.id, decision: "remove", reason: "No es del lugar", expectedStatus: "approved" }))); assert.ok(!(await urls()).some((u) => u.includes(hers.photo.id)));
  assert.equal((await app.photo.GET(new Request("https://site.test/x"), { params: Promise.resolve({ id: hers.photo.id }) })).status === 200, true, "the team still sees it"); globalThis.__admin = null;
});

test("what the team hides, joins or splits is seen at once: events and brands", async () => {
  await on(); globalThis.__admin = { id: ADMIN }; const staff = async (b) => ok(await app.staff.POST(post({ actionId: act(), reason: "Prueba del equipo", ...b })));
  const rev = async (t, id) => (await one(`select revision from ${t} where id=$1`, [id])).revision;
  await staff({ kind: "event", eventId: EVENT(101, 1), decision: "hide", expectedRevision: await rev("dir_events", EVENT(101, 1)) }); assert.ok(!(await now("events")).some((e) => e.id === EVENT(101, 1)));
  await staff({ kind: "event", eventId: EVENT(101, 1), decision: "restore", expectedRevision: await rev("dir_events", EVENT(101, 1)) }); assert.ok((await now("events")).some((e) => e.id === EVENT(101, 1)));
  const split = await staff({ kind: "brand_split", brandId: CHAIN, newBrandId: uid(970), name: "Otra cadena", placeSlugs: ["soda-uno"], expectedRevision: await rev("dir_brands", CHAIN) }); assert.equal(await now("brand"), null, "one branch is not a chain"); assert.equal((await same("dir_brand_public", { p_slug: split.slug })).branchCount, 1);
  await staff({ kind: "brand_merge", brandId: uid(970), intoBrandId: CHAIN, expectedRevision: await rev("dir_brands", uid(970)) }); assert.equal((await now("brand")).slug, "cadena"); assert.deepEqual(await same("dir_brand_public", { p_slug: split.slug }), { mergedInto: "cadena" });
  // Whoever asks for the brand, with a document of their own, and whoever then looks after it.
  as(EVA); globalThis.__admin = null; const claimId = uid(971), path = `dir-claims/${claimId}/doc.pdf`; await admin(`insert into dir_claim_uploads select (jsonb_populate_record(null::dir_claim_uploads,to_jsonb(x))).* from (select '${path}' path,'${claimId}' claim_id,'${EVA}' uploader_id,'other' kind,'application/pdf' mime,10 size,10 bytes,'${sha(1)}' sha256,now() created_at) x`).catch((e) => { throw new Error(`upload: ${e.message}`); });
  await ok(await app.brandClaim.POST(post({ actionId: act(), claimId, documents: [{ kind: "other", path }] }), params("cadena"))); assert.equal((await same("dir_brand_public", { p_slug: "cadena" })).claimPending, true);
  globalThis.__admin = { id: ADMIN }; await staff({ kind: "brand_claim", claimId, decision: "approve" }); globalThis.__admin = null; assert.equal((await same("dir_brand_public", { p_slug: "cadena" })).claimed, true);
  await ok(await app.brandInfo.POST(post({ actionId: act(), brandId: CHAIN, revision: await rev("dir_brands", CHAIN), website: null, descriptionEs: "Texto nuevo", descriptionEn: null }))); assert.equal((await now("brand")).descriptionEs, "Texto nuevo");
  globalThis.__admin = { id: ADMIN }; await staff({ kind: "brand_hide", brandId: LONE, expectedRevision: await rev("dir_brands", LONE) }); assert.equal(await same("dir_brand_public", { p_slug: "sola" }, false), null);
});

test("every write of these tables in the application goes through writeArea", () => {
  const RPC = /rpc\((?:'(dir_place_photo_add|dir_place_photo_remove|dir_admin_photo_moderate|dir_event_mutate|dir_order_link_mutate|dir_owner_offer_write|dir_owner_place_about_write|dir_reservation_settings_mutate|pro_menu_mutate|pro_menu_import_review|dir_brand_info_mutate|dir_brand_claim_open|dir_claim_open|dir_claim_open_reviewed|dir_claim_verify_code|dir_place_owner_create)'|FEATURE_STAFF_RPC|body\.data\.op==='event')/;
  const TABLE = new RegExp(`from\\('(${TABLES.join("|")})'\\)\\s*\\.(update|insert|upsert|delete)`), files = readdirSync("src", { recursive: true }).filter((f) => /\.tsx?$/.test(f)); let found = 0;
  for (const f of files) {
    const lines = readFileSync(`src/${f}`, "utf8").split("\n");
    lines.forEach((l, i) => { if (/^\s*(\/\/|\*)/.test(l) || !(RPC.test(l) || TABLE.test(l))) return; found++; const near = lines.slice(Math.max(0, i - 12), i + 1).join("\n"); assert.ok(/writeArea\(\[?'|writeLed<Result>\('ficha'|await writeMenu\(/.test(near) || (f === "lib/directory/place-write.ts" && /(=>|return )change\((input\.placeId|place),/.test(l)), `${f}:${i + 1}`); });
  }
  assert.match(readFileSync("src/lib/directory/menu-write.ts", "utf8"), /export const writeMenu=[^\n]*=>areaWasFirst\('ficha'\)\?writeLed<Result>\('ficha',place,null,write\):writeArea\('ficha',write\);/);
  assert.match(readFileSync("src/lib/directory/place-write.ts", "utf8"), /async function change\([^\n]*\n \/\/[^\n]*\n if\(!areaWasFirst\('ficha'\)\)return writeArea\('ficha',write\);\n const r:[^\n]*=await writeLed<Result>\('ficha',placeId,[^\n]*,write\);/);
  assert.ok(found >= 20, String(found));
});

test("held back before the write; if copying fails the database answers until the next minute", async () => {
  await on(); as(LUIS); let during; await app.writeArea("ficha", async () => { during = state("hold"); }); assert.notEqual(during, "0"); assert.equal(state("hold"), "0");
  const db = globalThis.__db; globalThis.__db = { ...db, rpc: async (n, a) => (n.startsWith("area_sync") ? { data: null, error: { message: "timeout" } } : db.rpc(n, a)) };
  await ok(await businessPost("profile", { action: "about", actionId: act(), placeId: PLACE, revision: 1, about: "Texto nuevo" })); globalThis.__db = db;
  const read = async () => { asked.length = 0; assert.equal((await app.readPlace(client()).rpc("dir_place_about_public", { p_slug: "soda-uno" })).data, "Texto nuevo"); return [...asked]; };
  assert.deepEqual(await read(), ["dir_place_about_public"]);
  for (const area of AREAS) setState("hold", Number(state("hold", area)) - 1000, area); await minute(); assert.deepEqual(await read(), []);
});

test("when the copy neither takes the change nor can be held back, whoever wrote reads from the database", async () => {
  await on(); const real = globalThis.__d1; as(LUIS);
  globalThis.__d1 = { ...real, prepare: (t) => (/^\s*select/i.test(t) ? real.prepare(t) : (() => { const no = { bind: () => no, run: async () => { throw new Error("read only"); }, now: () => { throw new Error("read only"); } }; return no; })()) };
  await ok(await businessPost("profile", { action: "about", actionId: act(), placeId: PLACE, revision: 1, about: "Texto nuevo" }));
  assert.ok(globalThis.__jar.has("ccr_escritura")); assert.equal((await app.readPlace(client()).rpc("dir_place_about_public", { p_slug: "soda-uno" })).data, "Texto nuevo");
});

// ── Permissions: the copy has none of its own ──
test("a place that is not published, a section that is off or without its licence shows nothing from the copy", async () => {
  await on(); for (const slug of ["oculto", "borrador", "farmacia", "super", "no-existe"]) { assert.equal(await app.placeParts(slug, ["claim", "messages", "photos", ...Object.keys(FUNCTIONS)]), null, slug); for (const name of Object.values(FUNCTIONS)) assert.equal(await app.placeFromCopy(name, { p_slug: slug }), null, `${slug} ${name}`); }
  const chain = JSON.stringify((await app.placeFromCopy("dir_brand_public", { p_slug: "cadena" })).data), events = JSON.stringify((await app.placeFromCopy("dir_events_public", { p_limit: 60 })).data);
  for (const slug of ["oculto", "borrador", "farmacia", "super"]) { assert.ok(!chain.includes(`"${slug}"`), slug); assert.ok(!events.includes(`"${slug}"`), slug); }
});

test("a closed place keeps its photos and gives no orders, offers, reservations nor menu", async () => {
  await on(); assert.equal(await isPublic("cerrado"), true); for (const [k, want] of [["order", null], ["offers", []], ["reservation", null], ["menu", null], ["messages", false]]) assert.deepEqual(await now(k, "cerrado"), want, k); assert.ok((await now("photos", "cerrado")).length === 2);
});

test("a photo under review, hidden or taken away, an event or offer out of date or hidden, and a dish that is a draft are never answered", async () => {
  await on(); const all = JSON.stringify(plain(await app.placeParts("soda-uno", ["photos", ...Object.keys(FUNCTIONS)])));
  for (const id of [PIC(101, 3), PIC(101, 4), PIC(101, 5), EVENT(101, 3), EVENT(101, 4), EVENT(101, 5), OFFER(101, 3), OFFER(101, 4), OFFER(101, 5)]) assert.ok(!all.includes(id), id);
  for (const text of ["semilla", "vencid", "cancelado", "oculto", "futura", "terminada", "borrador", "archivad", "no disponible", "Sin platos"]) assert.ok(!all.includes(text), text);
  assert.ok(all.includes(PIC(101, 1)) && all.includes("Casado"));
  for (const n of [3, 4, 5, 7]) assert.equal(await app.placeFromCopy("dir_place_photo_object", { p_id: PIC(101, n), p_staff: false }), null);
  assert.equal(await app.placeFromCopy("dir_place_photo_object", { p_id: PIC(101, 1), p_staff: true }), null, "what the team sees is never from here");
});

test("a place without an owner, or with only a former manager, offers no messages, orders nor reservations", async () => {
  await on(); for (const k of ["order", "reservation", "menu"]) assert.equal(await now(k, "soda-dos"), null, k); assert.equal(await now("messages", "soda-dos"), false); assert.equal(await now("messages", "vacio"), false);
  // Its last manager leaves with SQL: the next minute.
  await admin(`update dir_place_managers set status='revoked',revoked_at=now(),revoke_reason='left' where place_id='${PLACE}' and user_id='${LUIS}'`); await minute(); assert.equal(await now("messages"), false);
});

test("who uploaded a photo and whose photos are under review never reach another person", async () => {
  await on(); for (const id of [null, EVA, MARTA]) { as(id); assert.ok(!JSON.stringify(await view("soda-uno")).includes(ANA), String(id)); }
  as(ANA); const hers = await app.photosByFromCopy(ANA); assert.ok(hers.some((p) => p.status === "pending")); assert.deepEqual(await app.photosByFromCopy(EVA), []);
  assert.ok((await app.photosByFromCopy(MARTA)).length === 0, "a removed photo is not listed");
  const pages = {}; for (const id of [ANA, EVA]) { as(id); pages[id] = JSON.stringify(plain(await app.mePage({ params: Promise.resolve({ locale: "es" }) }))); } assert.ok(pages[ANA].includes(PIC(101, 3)) && !pages[EVA].includes(PIC(101, 3)));
  as(null); await assert.rejects(app.mePage({ params: Promise.resolve({ locale: "es" }) }), /REDIRECT/); await assert.rejects(app.photosPage({ params: Promise.resolve({ locale: "es" }), searchParams: Promise.resolve({ lugar: "soda-uno" }) }), /REDIRECT/);
  for (const id of [EVA, MARTA]) { as(id); assert.ok(!JSON.stringify(plain(await app.photosPage({ params: Promise.resolve({ locale: "es" }), searchParams: Promise.resolve({ lugar: "soda-uno" }) }))).includes(PIC(101, 1)), "the panel of photos is only of who manages the place"); }
});

test("another account, a former manager and nobody cannot write, and the copy stays as it was", async () => {
  await on(); const dump = () => JSON.stringify(TABLES.map((t) => rowsOf(t))), before = dump(), soon = new Date(Date.now() + 86_400_000).toISOString(), today = new Date(Date.now() - 6 * 3_600_000).toISOString().slice(0, 10);
  const settings = { actionId: uid(980), placeId: PLACE, revision: 1, enabled: false, waitlistEnabled: false, partyMax: 5, horizonDays: 10, minNoticeMinutes: 0, slots: [] }, event = { action: "create", actionId: uid(981), eventId: uid(982), placeId: PLACE, event: { title: "Ajeno total", startsAt: soon } };
  const tries = { events: { op: "event", input: event }, proEvents: { op: "event", input: event }, offers: { op: "create", offerId: uid(983), placeId: PLACE, title: "Ajena", terms: "x", startsOn: today, endsOn: today, onCheckin: false }, profile: { action: "about", actionId: uid(984), placeId: PLACE, revision: 1, about: "Ajeno" },
    tables: { op: "settings", input: settings }, proTables: { op: "settings", input: settings }, menu: { action: "item_archive", actionId: uid(985), placeId: PLACE, itemId: DISH(101, 1), revision: 1 }, proMenu: { action: "item_archive", actionId: uid(985), placeId: PLACE, itemId: DISH(101, 1), revision: 1 }, brandInfo: { actionId: uid(986), brandId: CHAIN, revision: 1, website: null, descriptionEs: "Ajeno", descriptionEn: null } };
  for (const id of [EVA, MARTA, null]) {
    as(id); for (const [route, body] of Object.entries(tries)) { const r = await businessPost(route, body); assert.ok([401, 403, 404].includes(r.status), `${route} ${id} ${r.status} ${await r.text()}`); }
    for (const body of [{ action: "cover", mediaId: PIC(101, 1) }, { action: "remove", actionId: uid(987), mediaId: PIC(101, 1) }]) { const r = await app.photos.POST(post(body), params("soda-uno")); assert.ok([401, 403, 404].includes(r.status), `${body.action} ${id} ${r.status}`); }
    assert.ok([401, 403].includes((await upload(uid(988), { purpose: "logo" })).status), "a logo is only of the business");
  }
  for (const body of [{ kind: "photo", actionId: uid(989), mediaId: PIC(101, 3), decision: "approve", expectedStatus: "pending" }, { kind: "brand_hide", actionId: uid(990), brandId: CHAIN, reason: "Ajeno", expectedRevision: 1 }]) assert.ok([401, 403, 404].includes((await app.staff.POST(post(body))).status));
  assert.equal(dump(), before);
});

test("the browser roles cannot call the functions, and undoing 812 leaves the reviews working and 809 ready to be undone", async () => {
  for (const role of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${role}`); for (const sql of ["select area_sync_rows('dir_place_media','{}')", "select area_sync_list('pro_menu_items')", "select area_sync_changes('ficha')", "select * from area_sync_log"]) await assert.rejects(pg.query(sql), /permission denied/, sql); }
  await pg.exec("reset role"); for (const f of ["813_business_copies", "812_place_copies"]) await pg.exec(readFileSync(`docs/infra/rollback/${f}.sql`, "utf8"));
  assert.equal(Number((await one("select (select count(*) from pg_trigger where tgname like 'area_sync%' and tgrelid::regclass::text=any($1))+(select count(*) from area_sync_tables where area='ficha')+(select count(*) from area_sync_state where area='ficha') n", [TABLES])).n), 0);
  await pg.exec("set role service_role"); const t = Date.now(); for (let i = 0; i < 4; i++) assert.equal((await app.syncArea(globalThis.__d1, rpc, "resenas", HOST, () => t + i * 60_000)).reason, undefined); assert.equal(state("complete", "resenas"), "1");
  assert.notEqual((await app.syncArea(globalThis.__d1, rpc, "ficha", HOST, () => t)).reason, undefined); assert.notEqual(state("complete"), "1");
  await pg.exec("reset role"); for (const f of ["810_saved_copies", "809_review_copies", "808_area_copies"]) await pg.exec(readFileSync(`docs/infra/rollback/${f}.sql`, "utf8"));
});
