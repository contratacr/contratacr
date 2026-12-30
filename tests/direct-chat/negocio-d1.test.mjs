// Run: node --test tests/direct-chat/negocio-d1.test.mjs
// The data of a business (contact, address, hours, details, section and state) from its private copy (docs/infra/negocio-d1.md): the real SQL
// of the directory with 808 to 814 as shipped, on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the
// application's own routes and pages with the switches off and on. Never a hosted database.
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
const [ANA, LUIS, MARTA, EVA, ADMIN] = [1, 2, 3, 4, 9].map(uid), PLACE = uid(101), PEPPER = "pepper-for-tests-only-0123456789abcdef";
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true", PRO_ENABLED: "true", DIR_VISITOR_PEPPER: PEPPER, DIR_CLAIM_OTP_PEPPER: PEPPER });
console.error = console.warn = () => {};

// ── The application, with its database, its session and its Worker replaced ──
const USER = "globalThis.__user";
const STUBS = {
  "@/lib/directory/reserva-primero": "", "@/lib/directory/resena-sin-cuenta": "", "./reserva-primero": "", // only where RESERVATIONS_D1_WRITE was set
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1,DIRECTORIO_D1:globalThis.__dir}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>({});", "@/lib/supabase/get-user": `export const safeGetUser=async()=>${USER};export const knownPerson=safeGetUser;`,
  "@/lib/session/gateway": `export const readingPerson=async()=>${USER};export const knownPerson=readingPerson,pageUser=readingPerson,knownSession=async()=>null;`, "@/lib/auth/admin": "export const getApiAdmin=async()=>globalThis.__admin;",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;export const enforceRateLimitKey=async()=>null;",
  "@/lib/pro/route-common": `export const proSameOrigin=()=>true;export const proBoundedJson=(r)=>r.json();export const proBoundedForm=(r)=>r.formData();export class ProBodyError extends Error{};export const proRouteHeaders={};export const sniffImage=()=>null;export const proActor=async()=>${USER}?{user:${USER},db:globalThis.__db}:{error:new Response(null,{status:401})};`,
  "@/lib/directory/owner-notices": "export const notifyReviewReceived=async()=>{};export const notifyReviewReplied=async()=>{};export const notifyReservationReceived=async()=>{};",
  "@/lib/pro/workspace-user": "export const proWorkspaceMember=async()=>null;export const safeGetUser=async()=>globalThis.__user;", "@/lib/directory/place-photo-store": "const m=new Map();const s={name:'supabase',put:async(k,b,t)=>{m.set(k,{bytes:b,contentType:t});return 'created';},get:async(k)=>m.get(k)??{bytes:new Uint8Array([1]),contentType:'image/webp'},remove:async()=>{}};export const uploadPlacePhotoStore=async()=>s;export const placePhotoStoreOf=async()=>s;",
  "@/lib/after-response": "export const despuesDeResponder=(p)=>{Promise.resolve(p).catch(()=>{});};",
  "@/lib/directory/d1": "export const readDirectoryCopy=async(n)=>n==='place_page'?globalThis.__page:null;export const renewDirectoryPage=async()=>{};export const renewDirectoryPlace=async(id)=>{globalThis.__renewed.push(id);};export const hideFromDirectoryCopy=async()=>{};",
  "@/lib/directory/place-request-notice": "export const notifyPlaceRequestDecision=async()=>{};",
  "next/headers": "export const cookies=async()=>globalThis.__jar;export const headers=async()=>new Headers();",
  "next-intl/server": "export const getTranslations=async()=>(k)=>k;",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : /^@\/components\//.test(a.path) && !/\/(admin-phone-report|businesses-block)$/.test(a.path) ? { path: a.path, namespace: "component" } : undefined));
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
  const file = join(mkdtempSync(join(tmpdir(), "negocio-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react(?:\/[\w-]+)?)"/g, (_, m) => `from "${import.meta.resolve(m.startsWith("react") ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {readArea,refreshAreas,writeArea} from './src/lib/data-d1';
 export * from './src/lib/directory/d1/business';export {publicRpc} from './src/lib/edge-cache/public-rpc';export {hashClaimCode} from './src/lib/directory/claim-otp';export {ownerPhoneCodeKey} from './src/lib/directory/owner-create';
 export * as profile from './src/app/api/negocio/perfil/route';export * as lookup from './src/app/api/negocio/buscar/route';export * as create from './src/app/api/negocio/crear/route';
 export * as verify from './src/app/api/negocio/crear/verificar/route';export * as request from './src/app/api/negocio/solicitud/route';export * as answers from './src/app/api/lugar/[slug]/atributos/route';
 export * as staff from './src/app/api/admin/directorio/route';export * as claim from './src/app/api/lugar/[slug]/reclamo/route';export {AdminPhoneReport} from '@/components/directory/admin-phone-report';
 export {loadNameBusinessMix} from './src/components/search/businesses-block';
 export {renewDirectoryPlace} from './src/lib/directory/d1/index';export {default as placePage} from './src/app/[locale]/negocios/[slug]/page';export {default as claimPage} from './src/app/[locale]/negocios/[slug]/reclamar/page';`;
let app = await bundle(SOURCE);
const TABLES = app.AREAS.negocio.tables, AREAS = ["resenas", "ficha", "negocio"];

// ── Supabase: the real migrations; the tables of the other areas only so that 808 can be applied ──
const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key,full_name text,is_disabled boolean default false);create table professionals(id uuid primary key,profile_id uuid);create table notifications(id uuid primary key,type text constraint notifications_type_check check(type = ANY (ARRAY['x'::text])));
   create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);create function content_is_held(text,uuid) returns boolean language sql as 'select false';
   create function pro_entitled(p_actor uuid) returns boolean language sql as 'select true';create function pro_has_module(p_owner uuid,p_module text) returns boolean language sql as 'select true';`);
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "278", "280", "282", "283", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "582", "603", "604", "680", "720", "750", "770"]) await pg.exec(readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8"));
  const other = readFileSync("supabase/migrations/808_area_copies.sql", "utf8");
  for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  await pg.exec("grant select on all tables in schema public to service_role;grant all on profiles,professionals,reviews to service_role;grant execute on all functions in schema public to service_role;");
  // The listings only have the columns that 810 copies: their real tables are in guardados-d1.test.mjs.
  for (const [t, key] of [["dir_listings", "id"], ["dir_listing_saves", "listing_id,profile_id"]]) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)},primary key(${key}))`); await pg.exec("grant select on dir_listings,dir_listing_saves to service_role");
  await pg.exec(other); for (const f of ["809_review_copies", "810_saved_copies", "812_place_copies", "813_business_copies"]) await pg.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  // Every area together, those of 814 too, wherever that file is now.
  for (const n of ["814_queue_contact_copies", "816_claim_copies"]) await pg.exec(readFileSync(["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/${n}.sql`).find((f) => existsSync(f)), "utf8"));
  // 818 and 820 need the real listings and boards (anuncios-d1, tableros-d1): here only their areas, without rows, as those files register them.
  for (const t of [...app.AREAS.anuncios.tables, ...app.AREAS.tableros.tables]) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)},primary key(id));grant select on ${t} to service_role`);
  for (const n of ["818_listing_copies", "820_board_copies"]) await pg.exec(readFileSync(["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/${n}.sql`).find((f) => existsSync(f)), "utf8").match(/insert into public\.area_sync_tables[\s\S]*?values\('(?:anuncios|tableros)'\);/)[0]);
  const dir = await pg.dumpDataDir("none"); await pg.close(); return dir;
})();

let pg, asked;
const one = async (sql, args) => (await pg.query(sql, args)).rows[0];
const admin = async (sql) => { await pg.exec(`reset role;${sql};set role service_role`); };
const SQL_JSON = new Set(["p_input", "p_after"]);
/** The part of supabase-js that these routes use. Every request is written down; the errors are those of the database. */
function client() {
  const wrong = (e) => (process.env.SHOW && console.log(e.message), { data: null, count: null, error: { message: e.message, code: e.code === "42883" ? "PGRST202" : e.code, hint: e.hint } });
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "*", o = {}, max = null, skip = 0, single = false, set = null;
    const col = (c) => { const [name, ...path] = c.split(/->>?/); return `t.${name}${path.map((p, i) => `${i === path.length - 1 ? "->>" : "->"}'${p}'`).join("")}`; };
    const cond = (c, op, v) => { args.push(v); where.push(`${col(c)} ${op} $${args.length}`); return q; };
    /** `or`: the forms that these routes write. */
    const either = (text) => text.split(/,(?![^(]*\))/).map((x) => { const [, c, op, v] = /^(.+?)\.(eq|neq|like|in)\.(.*)$/.exec(x); if (op === "in") { args.push(v.slice(1, -1).split(",")); return `${col(c)}=any($${args.length}::text[])`; } args.push(v); return `${col(c)} ${{ eq: "=", neq: "<>", like: "like" }[op]} $${args.length}`; }).join(" or ");
    const q = {
      select(c = "*", options = {}) { cols = c; o = options; return q; }, eq: (c, v) => cond(c, "=", v), neq: (c, v) => cond(c, "<>", v), gte: (c, v) => cond(c, ">=", v), lt: (c, v) => cond(c, "<", v), like: (c, v) => cond(c, "like", v), ilike: (c, v) => cond(c, "ilike", v), not(c) { where.push(`${col(c)} is not null`); return q; }, or(x) { where.push(`(${either(x)})`); return q; }, range(a, b) { max = b - a + 1; skip = a; return q; },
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
          const pick = cols.split(/,(?![^(]*\))/).map((c) => c.trim()).map((c) => (/^dir_places/.test(c) ? `'dir_places',(select jsonb_build_object('name',p.name,'slug',p.slug) from public.dir_places p where p.id=t.place_id)` : /:/.test(c) ? `'${c.split(":")[0]}',${col(c.split(":")[1])}` : `'${c}',t.${c}`));
          const rows = (await pg.query(`select jsonb_build_object(${pick}) j from public.${table} t${w}${order.length ? ` order by ${order}` : ""}${max === null ? "" : ` limit ${max} offset ${skip}`}`, args)).rows.map((r) => r.j);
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
  for (const f of ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0007_queues", "0008_contacts", "0009_claims", "0010_listings", "0011_boards"]) sql.exec(readFileSync(`cloudflare/d1/datos/migrations/${f}.sql`, "utf8"));
  const prepare = (text, values = []) => ({
    bind: (...v) => prepare(text, v), now: () => (/^\s*(select|with)/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  const db = { sql, uses: 0, prepare: (t) => { db.uses++; return prepare(t); }, batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const rowsOf = (table) => globalThis.__d1.sql.prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));
const state = (k, area = "negocio") => globalThis.__d1.sql.prepare("select v from copy_state where area=? and k=?").get(area, k)?.v;
const setState = (k, v, area = "negocio") => globalThis.__d1.sql.prepare("update copy_state set v=? where area=? and k=?").run(String(v), area, k);

// ── Places in every state, their hours, where their data came from and what visitors answered ──
const place = (n, slug, extra = {}) => { const p = { id: uid(n), slug, name: `Lugar "${n}"`, vertical_id: "restaurant", status: "published", phone: "2222-3333", website: "https://lugar.test/ñ", email: `dueno${n}@correo.test`, address_line: `Del "parque" 100 m norte, ${n}`, claim_status: "claimed", admin_area_1: "Alajuela", admin_area_2: "Atenas", admin_area_3: "Jesús", locality: "Centro", lat: 9.97891, lng: -84.37912, location_precision: "exact", attributes: '{"parking":true,"paymentMethods":["cash"]}', ...extra }; return `insert into dir_places(${Object.keys(p)}) values(${Object.values(p).map((v) => (v === null ? "null" : `'${v}'`))})`; };
const PLACES = {
  101: ["soda-uno", { name: "Soda Uno" }], 102: ["soda-dos", { name: "Soda Dós", claim_status: "unclaimed", admin_area_1: "San José", admin_area_2: "Escazú", locality: null, lat: null, lng: null, location_precision: "unknown", phone: null, website: null, address_line: null, attributes: "{}" }],
  103: ["oculto", { name: "Soda Oculta", status: "hidden" }], 104: ["cerrado", { name: "Soda Cerrada", status: "closed_permanently" }], 105: ["farmacia", { name: "Farmacia Uno", vertical_id: "pharmacy" }],
  106: ["super", { name: "Super Uno", vertical_id: "grocery" }], 107: ["borrador", { name: "Soda Borrador", status: "draft" }], 108: ["en-disputa", { name: "Soda En Disputa", claim_status: "disputed", currency: "USD", phone: "2222333" }],
  109: ["ferreteria", { name: "Ferretería Uno", vertical_id: "hardware", phone: "+1 305 555 0100", attributes: '{"delivery":false}' }], 110: ["clinica", { name: "Clínica Uno", vertical_id: "health", attributes: '{"kind":"clinic"}' }], 111: ["optica", { name: "La Óptica Uno", vertical_id: "health", claim_status: "unclaimed", attributes: '{"kind":"optician"}' }] };
const SLUGS = Object.values(PLACES).map((p) => p[0]), FULL = Object.keys(PLACES).map(Number).filter((n) => n !== 102);
const full = (p) => `
insert into dir_place_hours(place_id,weekday,seq,opens,closes) values('${uid(p)}',3,1,'08:00','12:00'),('${uid(p)}',3,2,'13:30','22:00'),('${uid(p)}',0,1,'00:00','23:59');
insert into dir_field_provenance(place_id,field,source_id,action_id) values('${uid(p)}','name','osm',gen_random_uuid()),('${uid(p)}','phone','osm',gen_random_uuid()),('${uid(p)}','hours','${p % 2 ? "osm" : "owner"}',gen_random_uuid()),('${uid(p)}','phone','owner',gen_random_uuid()),('${uid(p)}','media','community',gen_random_uuid());
insert into dir_place_media(id,place_id,kind,url,source_id,origin,sort,alt_es,alt_en,created_at) values('${uid(p * 100 + 1)}','${uid(p)}','photo','https://site.test/b.webp','osm','seed',5,'Fachada "ñ"','Front','2026-05-01'),('${uid(p * 100 + 2)}','${uid(p)}','logo','https://site.test/a.webp','owner','seed',1,null,null,'2026-05-02'),('${uid(p * 100 + 3)}','${uid(p)}','photo','https://site.test/c.webp','osm','seed',1,null,null,'2026-05-01');
insert into dir_place_media(id,place_id,kind,url,source_id,origin,status) values('${uid(p * 100 + 4)}','${uid(p)}','photo','https://site.test/oculta.webp','osm','seed','hidden');
insert into dir_place_attribute_answers(place_id,key,user_id,answer) select '${uid(p)}',k,('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,case when k='delivery' or n<51 then 'yes' when n=53 then 'unsure' else 'no' end from unnest('{delivery,wifi,sinpe,parking}'::text[]) k,generate_series(50,53) n;
insert into dir_place_attribute_answers(place_id,key,user_id,answer) values('${uid(p)}','terrace','${ANA}','no'),('${uid(p)}','delivery','${ANA}','yes')`;
const SEED = `
insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,80) n;
insert into profiles(id,full_name) values('${ANA}','Ana Prueba'),('${LUIS}','Luis Dueño'),('${MARTA}','Marta Antes'),('${EVA}','Eva Otra'),('${ADMIN}','Equipo');
update dir_verticals set requires_license=true where id='pharmacy';update dir_verticals set active=false where id='grocery';
${Object.entries(PLACES).map(([n, [slug, extra]]) => place(n, slug, extra)).join(";")};
${FULL.map((p) => `insert into dir_place_managers(id,place_id,user_id,role,granted_by) values('${uid(400 + p)}','${uid(p)}','${LUIS}','manager','${ADMIN}')`).join(";")};
insert into dir_place_managers(id,place_id,user_id,role,granted_by,status,revoked_at,revoke_reason) values('${uid(301)}','${PLACE}','${MARTA}','manager','${ADMIN}','revoked',now(),'left');
insert into dir_place_managers(id,place_id,user_id,role,granted_by) values('${uid(302)}','${uid(109)}','${EVA}','manager','${ADMIN}');
update dir_places set rating_avg=4.35,rating_count=3 where slug='soda-uno';${FULL.map(full).join(";")};`;
const jar = () => { const m = new Map(); return { set: (k, v) => m.set(k, v), has: (k) => m.has(k), get: (k) => (m.has(k) ? { name: k, value: m.get(k) } : undefined), getAll: () => [...m].map(([name, value]) => ({ name, value })) }; };
// The areas of 822, 823, 824, 826, 828, 829, 831, 832 to 835 keep their own tables (actividad-d1, avisos-d1, chat-d1, solicitudes-d1, empleos-d1, precios-d1, favoritos-d1, seguimientos-d1, votos-d1, cuenta-d1, enlaces-d1, sesion-en-d1, barra-d1 and alcance-d1).
const APART = ["actividad", "envios", "costos", "avisos", "chat", "solicitudes", "empleos", "precios", "favoritos", "seguimientos", "votos", "estadisticas", "cotizaciones", "soporte", "estados", "enlaces", "sesiones", "barra", "alcance", "personas", "sanciones", "respuestas", "horarios", "retenidos", "propia", "comparador", "aparatos", "inventario"], HERE_AREAS = app.AREA_NAMES.filter((a) => !APART.includes(a));
const KEYS = AREAS.map((a) => app.AREAS[a].sync).concat("BUSINESS_D1_READ"), EVERY = app.AREA_NAMES.filter((a) => !APART.includes(a)).flatMap((a) => [app.AREAS[a].sync, app.AREAS[a].read]);
beforeEach(async () => {
  EVERY.forEach((k) => delete process.env[k]);
  await pg?.close(); pg = new PGlite({ loadDataDir: base }); await pg.exec("set timezone='UTC'"); await pg.exec(`set session_replication_role=replica;${SEED};set session_replication_role=origin`); await pg.exec("set role service_role");
  asked = []; Object.assign(globalThis, { __d1: d1(), __db: client(), __user: null, __admin: null, __page: null, __jar: jar(), __renewed: [] });
  app = await bundle(SOURCE); // a failure makes the copy rest: every test starts without that memory
});
after(() => pg?.close());
const minute = async () => { for (const a of AREAS) await app.syncArea(globalThis.__d1, rpc, a, HOST); };
async function fill(areas = AREAS) {
  for (const a of areas) {
    for (let i = 0; i < 8 && state("complete", a) !== "1"; i++) { const t = Date.now() + i * 60_000; assert.equal((await app.syncArea(globalThis.__d1, rpc, a, HOST, () => t)).reason, undefined, a); }
    assert.equal(state("complete", a), "1", a); setState("fresh_at", Date.now(), a);
  }
  asked.length = 0;
}
const on = async () => { KEYS.forEach((k) => { process.env[k] = "1"; }); await fill(); };
const plain = (x) => JSON.parse(JSON.stringify(x ?? null)), params = (slug) => ({ params: Promise.resolve({ slug }) }), page = (slug) => ({ params: Promise.resolve({ locale: "es", slug }), searchParams: Promise.resolve({}) });
const post = (body) => new Request("https://site.test/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), get = (query) => new Request(`https://site.test/x?${query}`);
const as = (id) => { globalThis.__user = id ? { id, user_metadata: {} } : null; };
const ok = async (r, status = 200) => { assert.equal(r.status, status, await r.clone().text()); return r.json(); };
let actions = 0; const act = () => uid(900_000 + ++actions);
const isPublic = async (slug) => (await rpc("dir_place_public", { p_slug: slug })) !== null, revision = async (id = PLACE) => (await one("select revision from dir_places where id=$1", [id])).revision;
/** The same question to the database and to the copy. `here`: whether the copy answers it alone, or leaves it to the database. */
const same = async (name, args, here = true) => {
  const want = await client().rpc(name, args); asked.length = 0; const got = await app.readBusiness(client()).rpc(name, args);
  assert.deepEqual(asked, here ? [] : [name], `${name} ${JSON.stringify(args)}`); assert.deepEqual(plain(got), plain(want.error ? want : { data: want.data, error: null }), `${name} ${JSON.stringify(args)}`);
  return plain(got.data);
};
/** What a visitor gets, and that nobody asked the database for it. */
const shown = async (slug = "soda-uno") => same("dir_place_public", { p_slug: slug });
const panel = (id = PLACE, who = LUIS) => same("dir_owner_place_read", { p_actor: who, p_member: null, p_place: id });

test("the lists of tables and columns are the same, and the internal data never leaves the database", async () => {
  const listed = (await pg.query("select tbl,area,cols from area_sync_tables where area=any($1)", [AREAS])).rows;
  assert.deepEqual(listed.filter((r) => r.area === "negocio").map((r) => r.tbl).sort(), [...TABLES].sort());
  for (const { tbl, cols } of listed) {
    // What 909 adds is compared in menu-primero-d1.test.mjs.
    assert.deepEqual([...cols, ...(app.LATER_COLUMNS[tbl] ?? [])].sort(), Object.keys(app.TABLES[tbl]).sort(), tbl);
    assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), [...cols].sort(), `${tbl} in D1`);
    for (const { c, d } of (await pg.query("select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name=$1 and column_name=any($2)", [tbl, cols])).rows)
      assert.equal(app.TABLES[tbl][c], d === "boolean" ? "bool" : ["integer", "bigint", "numeric", "smallint", "double precision"].includes(d) ? "num" : ["jsonb", "ARRAY"].includes(d) ? "json" : d === "text" ? "text" : "id", `${tbl}.${c}`);
  }
  for (const internal of ["claimant", "claim_id", "granted_by", "revoke_reason", "source_ref", "action_id", "actor_id", "note"]) assert.ok(listed.every((r) => !r.cols.includes(internal)), internal);
  // Every column of the view is one that the trigger looks at, or comes from the hours and the sources.
  const trigger = (await one("select pg_get_triggerdef(oid) d from pg_trigger where tgname='area_sync_place_update' and tgrelid='dir_places'::regclass")).d;
  for (const c of Object.keys(app.TABLES.dir_place_details).filter((x) => !["id", "hours", "sources"].includes(x))) assert.ok(trigger.includes(`new.${c}`), c);
});

test("the first load copies every row with the same content, and counts both sides", async () => {
  await fill(); const sort = (l) => l.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();
  for (const t of TABLES) {
    const want = (await pg.query(`select jsonb_build_object(${Object.keys(app.TABLES[t]).map((c) => `'${c}',${c}`)}) j from public.${t}`)).rows.map((r) => r.j);
    assert.ok(want.length > 1, t); assert.deepEqual(sort(rowsOf(t)), sort(want), t);
    const c = JSON.parse(state(`compared_${t}`, "negocio")); assert.deepEqual([c.source, c.copy], [want.length, want.length], t);
  }
});

test("an edit leaves one note, whatever it changes, and only of what is copied; SQL and importers arrive in the next minute", async () => {
  await on(); const notes = async () => Number((await one("select count(*) n from area_sync_log where tbl='dir_place_details'")).n);
  await admin(`begin;update dir_places set phone='2222-0001',revision=revision+1 where id='${PLACE}';delete from dir_place_hours where place_id='${PLACE}';insert into dir_place_hours(place_id,weekday,seq,opens,closes) values('${PLACE}',1,1,'09:00','10:00'),('${PLACE}',2,1,'09:00','10:00');insert into dir_field_provenance(place_id,field,source_id,action_id) values('${PLACE}','hours','owner',gen_random_uuid());commit`);
  assert.equal(await notes(), 1); await minute(); assert.equal(await notes(), 0); const p = await shown(); assert.equal(p.phone, "2222-0001"); assert.equal(p.hours.length, 2);
  await admin(`update dir_places set rating_avg=4 where id='${PLACE}'`); assert.equal(await notes(), 0, "the stars belong to the reviews");
  await admin(`update dir_places set address_line='Otra' where slug in('soda-uno','oculto','cerrado')`); assert.equal(await notes(), 3); await minute(); assert.equal((await shown()).address.line, "Otra");
  // Two places in one transaction, one of them twice: none is lost.
  await admin(`begin;update dir_places set phone='2222-0002' where id='${PLACE}';update dir_places set phone='2222-0003' where slug='cerrado';update dir_places set phone='2222-0004' where id='${PLACE}';commit`); await minute();
  assert.equal((await shown()).phone, "2222-0004"); assert.equal((await shown("cerrado")).phone, "2222-0003");
  // A part of a transaction that is undone takes its note with it, and the next change is noted again.
  await admin(`begin;savepoint s;update dir_places set phone='2222-0005' where id='${PLACE}';rollback to s;update dir_places set phone='2222-0006' where id='${PLACE}';commit`); await minute(); assert.equal((await shown()).phone, "2222-0006");
  await admin(`update dir_place_hours set closes='11:00' where place_id='${PLACE}' and weekday=1;insert into dir_place_media(id,place_id,kind,url,source_id,origin) values('${uid(5001)}','${PLACE}','photo','https://site.test/n.webp','osm','seed');insert into dir_field_provenance(place_id,field,source_id,action_id) values('${PLACE}','media','osm',gen_random_uuid())`); await minute(); assert.equal((await shown()).hours[0].closes, "11:00");
});

test("the copy answers as the functions of the database, for every place and person", async () => {
  await on();
  for (const slug of SLUGS) {
    const here = await isPublic(slug), id = (await one("select id from dir_places where slug=$1", [slug])).id;
    for (const name of ["dir_place_public", "dir_place_hours_source"]) await same(name, { p_slug: slug }, here);
    for (const p_actor of [null, ANA, LUIS, uid(53), uid(70)]) await same("dir_place_attribute_state", { p_slug: slug, p_actor }, here);
    for (const p_actor of [LUIS, MARTA, EVA, ANA]) {
      const mine = (await one("select p.claim_status='claimed' and exists(select 1 from dir_place_managers m where m.place_id=p.id and m.user_id=$2 and m.status='active') ok from dir_places p where p.id=$1", [id, p_actor])).ok;
      for (const name of ["dir_owner_place_read", "dir_owner_place_attributes_read"]) await same(name, { p_actor, p_member: null, p_place: id }, mine);
    }
  }
  const p = await shown(); assert.ok(p.media.length === 3 && p.hours.length === 3 && p.sources.length >= 1 && p.location.lat === 9.97891);
  const answers = await same("dir_place_attribute_state", { p_slug: "soda-uno", p_actor: ANA }); assert.deepEqual(answers.answered, ["delivery", "terrace"]); assert.equal(answers.confirmed.delivery, true);
  for (const bad of ["no-existe", "X", null]) await same("dir_place_public", { p_slug: bad }, false);
  // Whoever acts for another person, an unknown function and a write go to the database.
  await same("dir_owner_place_read", { p_actor: LUIS, p_member: EVA, p_place: PLACE }, false); await same("dir_owner_place_read", { p_actor: LUIS, p_member: LUIS, p_place: PLACE });
  asked.length = 0; await app.readBusiness(client()).rpc("dir_claim_options", { p_slug: "soda-uno" }); assert.deepEqual(asked, ["dir_claim_options"]);
});

const lookups = ["q=soda", "q=uno", "q=soda uno", "q=UNO SODA", "q=dós", "q=clínica", "q=optica", "q=nada parecido", "q=a", "q=uno&limit=2", "q=soda&provincia=al", "q=soda&provincia=sj&canton=sj-es", "q=uno&provincia=al&canton=al-at", "q=100%25", "q=soda&fotos=1"];
const staffSearches = ["soda", "uno", "soda uno", "uno soda", "oculta", "borrador", "s u", "zz"];
test("the searches by name and the report of phones give the same with the copy", async () => {
  globalThis.__admin = { id: ADMIN };
  const all = async () => { const out = {}; for (const q of lookups) out[q] = await ok(await app.lookup.GET(get(q))); for (const q of staffSearches) out[`team ${q}`] = await ok(await app.staff.GET(get(`queue=places&q=${q}`))); out.phones = plain(await app.AdminPhoneReport({ locale: "es" })); return out; };
  await admin("alter table profiles add column if not exists email text"); const before = await all();
  assert.ok(before["q=uno"].items.length >= 2 && before["team oculta"].items.length === 1 && before["team soda"].items.some((x) => x.managers.length) && JSON.stringify(before.phones).includes("ferreteria"));
  await on(); process.env.REVIEWS_D1_READ = "1"; asked.length = 0; const after = await all(); for (const k of Object.keys(before)) assert.ok(isDeepStrictEqual(after[k], before[k]), k);
  assert.ok(!asked.includes("dir_places") && !asked.includes("dir_place_managers"), String([...new Set(asked)]));
});

const tree = (x, seen = []) => { if (Array.isArray(x)) x.forEach((c) => tree(c, seen)); else if (x && typeof x === "object") { if (x.type?.part) seen.push([x.type.part, plain(Object.fromEntries(Object.entries(x.props).filter(([k]) => k !== "children")))]); tree(x.props?.children, seen); for (const [k, v] of Object.entries(x.props ?? {})) if (k !== "children" && v && typeof v === "object") tree(v, seen); } return seen; };
const FUNCTIONS = ["dir_place_public", "dir_place_public_if_changed", "dir_place_hours_source", "dir_place_attribute_state", "dir_owner_place_read", "dir_owner_place_attributes_read"];
test("the pages and the panel show the same with the copy on, and none of this asks the database", async () => {
  const all = async () => {
    const out = {}; for (const [who, id] of [["nobody", null], ["customer", ANA], ["manager", LUIS], ["revoked", MARTA]]) { as(id); for (const slug of ["soda-uno", "soda-dos", "cerrado"]) out[`${who} ${slug}`] = tree(await app.placePage(page(slug))); }
    as(ANA); out.claim = tree(await app.claimPage(page("soda-dos"))); as(LUIS); for (const q of ["", "&parte=atributos", "&parte=descripcion"]) out[`panel ${q}`] = await (await app.profile.GET(get(`placeId=${PLACE}${q}`))).json(); return out;
  };
  const before = await all(); assert.ok(before["nobody soda-uno"].length > 5); await on(); process.env.REVIEWS_D1_READ = "1"; const after = await all(); for (const k of Object.keys(before)) assert.ok(isDeepStrictEqual(after[k], before[k]), k);
  for (const n of FUNCTIONS) assert.ok(!asked.includes(n), n);
});

test("off: the same client, the same questions as today, and the copy untouched", async () => {
  const db = client(); assert.equal(app.readBusiness(db), db); process.env.BUSINESS_D1_READ = "1"; assert.equal(app.readBusiness(db), db);
  for (const k of KEYS.slice(0, 3).reverse()) { assert.equal(app.readBusiness(db), db, `${k} is needed too`); process.env[k] = "1"; } assert.notEqual(app.readBusiness(db), db); KEYS.forEach((k) => delete process.env[k]);
  const questions = async (work) => { asked.length = 0; await work(); return [...asked]; }; globalThis.__admin = { id: ADMIN };
  assert.equal(await app.businessFromCopy("dir_place_public", { p_slug: "soda-uno" }), null); assert.equal(await app.lookupFromCopy({ words: ["soda"], healthKinds: null, limit: 8 }), null); assert.equal(await app.staffSearchFromCopy("soda", 25), null); assert.equal(await app.phonesFromCopy(() => true), null);
  as(LUIS); assert.deepEqual(await questions(() => app.profile.GET(get(`placeId=${PLACE}`))), ["profiles", "dir_owner_place_read"]);
  assert.deepEqual(await questions(() => app.lookup.GET(get("q=soda"))), ["dir_places"]); assert.deepEqual(await questions(() => app.lookup.GET(get("q=zz&provincia=al&canton=al-at"))), ["dir_places", "dir_places"]); assert.deepEqual(await questions(() => app.AdminPhoneReport({ locale: "es" })), ["dir_places"]);
  assert.deepEqual(await questions(async () => ok(await app.profile.POST(post({ action: "contact", actionId: act(), placeId: PLACE, revision: await revision(), place: { phone: "2222-9999" } })))), ["profiles", "professionals", "dir_owner_place_update"]);
  as(ANA); assert.deepEqual(await questions(async () => ok(await app.answers.POST(post({ key: "wifi", answer: "yes" }), params("soda-uno")))), ["profiles", "dir_place_attribute_answer"]);
  assert.equal(globalThis.__d1.uses, 0);
});

test("incomplete, old, foreign, held back or failing, its copy or those it needs: the database answers", async () => {
  await on(); const read = async () => { asked.length = 0; assert.equal((await app.readBusiness(client()).rpc("dir_place_public", { p_slug: "soda-uno" })).data.phone, "2222-3333"); return asked.length === 0; }; assert.equal(await read(), true);
  for (const area of AREAS) for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000]]) { const good = state(k, area); setState(k, bad, area); assert.equal(await read(), false, `${area} ${k}`); assert.equal(await app.lookupFromCopy({ words: ["soda"], healthKinds: null, limit: 8 }), null); setState(k, good, area); assert.equal(await read(), true); }
  const real = globalThis.__d1; let tries = 0; globalThis.__d1 = { prepare: real.prepare, batch: async () => { tries++; throw new Error("down"); } };
  assert.equal(await read(), false); assert.equal(await read(), false); assert.equal(tries, 1, "rests after a failure"); globalThis.__d1 = undefined; assert.equal(await read(), false);
});

// ── Writing: the database first, then the copy, before the answer ──
test("the owner sees at once the contact, the address, the hours and the details", async () => {
  await on(); as(LUIS); const change = async (b) => ok(await app.profile.POST(post({ actionId: act(), placeId: PLACE, revision: await revision(), ...b })));
  await change({ action: "contact", place: { phone: "8888-1234", website: "https://nuevo.test", email: "nuevo@correo.test", addressLine: "Frente a la plaza" } });
  assert.deepEqual((({ phone, website, address }) => [phone, website, address.line])(await shown()), ["8888-1234", "https://nuevo.test", "Frente a la plaza"]); assert.equal((await panel()).email, "nuevo@correo.test");
  await change({ action: "hours", hours: [{ weekday: 5, opens: "07:00", closes: "15:00" }] }); assert.deepEqual((await shown()).hours, [{ weekday: 5, opens: "07:00", closes: "15:00" }]); assert.equal(await same("dir_place_hours_source", { p_slug: "soda-uno" }), "owner");
  await change({ action: "hours", hours: [] }); assert.deepEqual((await panel()).hours, []); assert.equal(await same("dir_place_hours_source", { p_slug: "soda-uno" }), null);
  await change({ action: "attributes", attributes: { wifi: true, sinpe: true, parking: null } }); const values = (await same("dir_owner_place_attributes_read", { p_actor: LUIS, p_member: null, p_place: PLACE })).values; assert.deepEqual([values.wifi, values.sinpe, values.parking], [true, true, null]);
  assert.deepEqual(globalThis.__renewed, Array(4).fill(PLACE), "and the page of visitors is renewed"); for (const a of AREAS) assert.equal(state("hold", a), "0");
  // Somebody edited it first: 409, and the panel then shows what was saved.
  await admin(`update dir_places set phone='2222-7777',revision=revision+1 where id='${PLACE}'`); const late = await app.profile.POST(post({ action: "contact", actionId: act(), placeId: PLACE, revision: 1, place: { phone: "1111-1111" } })); assert.equal(late.status, 409); assert.equal((await panel()).phone, "2222-7777");
});

test("the public copy renews the page of the business that was edited; off, it asks nothing", async () => {
  const sent = []; globalThis.__dir = { prepare: (sql) => ({ bind: (...v) => ({ sql, v }) }), batch: async (l) => { sent.push(...l); return []; } };
  await app.renewDirectoryPlace(PLACE); assert.deepEqual([asked, sent], [[], []]);
  process.env.DIRECTORY_D1_READ = "1"; await app.renewDirectoryPlace(PLACE); delete process.env.DIRECTORY_D1_READ; assert.deepEqual(asked, ["dir_places"]); assert.ok(sent.length && JSON.stringify(sent).includes("soda-uno"));
  globalThis.__dir = undefined;
});

test("a visitor sees their answer at once, and nobody else learns who said what", async () => {
  await on(); as(EVA); await ok(await app.answers.POST(post({ key: "petFriendly", answer: "yes" }), params("soda-uno")));
  assert.ok((await same("dir_place_attribute_state", { p_slug: "soda-uno", p_actor: EVA })).answered.includes("petFriendly")); assert.ok(!JSON.stringify(await same("dir_place_attribute_state", { p_slug: "soda-uno", p_actor: null })).includes("petFriendly"));
});

test("a business that is created, verified, requested or added by the team is seen at once", async () => {
  await on(); as(ANA); const lookup = async (q) => { asked.length = 0; const r = await app.lookupFromCopy({ words: [q], healthKinds: null, limit: 8 }); assert.deepEqual(asked, []); return r.map((x) => x.name); }, team = async (q) => (await app.staffSearchFromCopy(q, 25)).map((x) => [x.name, x.status]);
  const made = await ok(await app.create.POST(post({ actionId: act(), place: { vertical: "restaurant", name: "Marisquería Nueva", adminArea1: "Alajuela", adminArea2: "Atenas", phone: "8888-7777" }, hours: [{ weekday: 1, opens: "08:00", closes: "17:00" }] })));
  assert.deepEqual(await lookup("marisqueria"), [], "a draft is not public"); assert.deepEqual(await team("marisqueria"), [["Marisquería Nueva", "draft"]]); assert.equal((await panel(made.placeId, ANA)).hours.length, 1); await same("dir_place_public", { p_slug: made.slug }, false);
  await admin(`insert into dir_place_phone_checks(place_id,user_id,otp_hash,otp_expires_at,sends) values('${made.placeId}','${ANA}','${await app.hashClaimCode(PEPPER, app.ownerPhoneCodeKey(made.placeId), "123456")}',now()+interval '5 minutes',1)`);
  assert.equal((await ok(await app.verify.POST(post({ placeId: made.placeId, code: "123456" })))).verified, true); assert.deepEqual(await lookup("marisqueria"), ["Marisquería Nueva"]); assert.equal((await shown(made.slug)).status, "published");
  as(EVA); await ok(await app.request.POST(post({ actionId: act(), place: { vertical: "restaurant", name: "Pedida Nueva", adminArea1: "Alajuela", adminArea2: "Atenas" } }))); assert.deepEqual(await team("pedida"), [["Pedida Nueva", "draft"]]);
  const asking = await one("select id,revision from dir_places where name='Pedida Nueva'"); globalThis.__admin = { id: ADMIN };
  await ok(await app.staff.POST(post({ kind: "place_request", actionId: act(), placeId: asking.id, revision: asking.revision, decision: "publish" }))); assert.deepEqual(await lookup("pedida"), ["Pedida Nueva"]);
});

test("what the team corrects, moves to another section, closes or hides is seen at once", async () => {
  await on(); globalThis.__admin = { id: ADMIN }; let n = 0;
  const report = async (reason, decision, extra = {}) => { const reportId = uid(7000 + ++n); await admin(`insert into dir_reports(id,place_id,kind,message,reporter_id,input_hash) values('${reportId}','${PLACE}','${reason}','Prueba del equipo','${ANA}','${"a".repeat(64)}')`); return ok(await app.staff.POST(post({ kind: "report", actionId: act(), reportId, decision, reason: "Prueba del equipo", ...(decision === "reject" ? {} : { revision: await revision() }), ...extra }))); };
  await report("wrong_info", "fix", { place: { phone: "2222-8888", name: "Soda Corregida" } }); assert.deepEqual((({ phone, name }) => [phone, name])(await shown()), ["2222-8888", "Soda Corregida"]); assert.deepEqual((await app.lookupFromCopy({ words: ["corregida"], healthKinds: null, limit: 8 })).length, 1);
  await report("wrong_info", "recategorize", { vertical: "cafe_bar" }); assert.equal((await shown()).vertical.id, "cafe_bar");
  await report("closed", "close"); assert.equal((await shown()).status, "closed_permanently"); await report("other", "hide"); assert.equal(await app.businessFromCopy("dir_place_public", { p_slug: "soda-uno" }), null); await same("dir_place_public", { p_slug: "soda-uno" }, false);
});

test("held back before the write; if copying fails the database answers, and whoever wrote never sees the old data", async () => {
  await on(); as(LUIS); let during; await app.writeArea(["resenas", "negocio"], async () => { during = [state("hold", "resenas"), state("hold", "negocio")]; }); assert.ok(during.every((x) => x !== "0"));
  const db = globalThis.__db, read = async () => { asked.length = 0; return (await app.readBusiness(client()).rpc("dir_owner_place_read", { p_actor: LUIS, p_member: null, p_place: PLACE })).data.phone; };
  globalThis.__db = { ...db, rpc: async (n, a) => (n.startsWith("area_sync") ? { data: null, error: { message: "timeout" } } : db.rpc(n, a)) };
  await ok(await app.profile.POST(post({ action: "contact", actionId: act(), placeId: PLACE, revision: await revision(), place: { phone: "8888-0001" } }))); globalThis.__db = db; assert.equal(await read(), "8888-0001"); assert.deepEqual(asked, ["dir_owner_place_read"]);
  for (const a of AREAS) setState("hold", Math.max(0, Number(state("hold", a)) - 1000), a); await minute(); assert.equal(await read(), "8888-0001"); assert.deepEqual(asked, []);
  // D1 answers but does not take a write: the mark goes with the person.
  const real = globalThis.__d1; globalThis.__d1 = { ...real, prepare: (t) => (/^\s*select/i.test(t) ? real.prepare(t) : (() => { const no = { bind: () => no, run: async () => { throw new Error("read only"); }, now: () => { throw new Error("read only"); } }; return no; })()) };
  await ok(await app.profile.POST(post({ action: "contact", actionId: act(), placeId: PLACE, revision: await revision(), place: { phone: "8888-0002" } }))); assert.ok(globalThis.__jar.has("ccr_escritura")); assert.equal(await read(), "8888-0002");
});

test("every write of these tables in the application goes through writeArea with this area", () => {
  const RPC = /rpc\((?:'(dir_owner_place_update|dir_owner_place_attributes_write|dir_place_attribute_answer|dir_place_mutate|dir_place_owner_create|dir_owner_phone_verify|dir_admin_place_create|dir_claim_open|dir_claim_open_reviewed|dir_claim_verify_code|dir_place_photo_add|dir_admin_photo_moderate)'|STAFF_DECISION_RPC)/;
  const TABLE = /from\('(dir_places|dir_place_hours|dir_field_provenance|dir_place_attribute_answers|dir_data_sources)'\)\s*\.(update|insert|upsert|delete)/; let found = 0;
  for (const f of readdirSync("src", { recursive: true }).filter((x) => /\.tsx?$/.test(x))) readFileSync(`src/${f}`, "utf8").split("\n").forEach((l, i, lines) => {
    if (/^\s*(\/\/|\*)/.test(l) || !(RPC.test(l) || TABLE.test(l))) return; found++; assert.match(lines.slice(Math.max(0, i - 3), i + 1).join("\n"), /writeArea\((\[[^\]]*)?'negocio'/, `${f}:${i + 1}`); });
  assert.ok(found >= 12, String(found));
});

// ── Permissions: the copy has none of its own ──
test("a place that is not published, a section that is off or without its licence is never shown, not even to its manager as public", async () => {
  await on(); for (const slug of ["oculto", "borrador", "farmacia", "super", "no-existe"]) for (const name of ["dir_place_public", "dir_place_hours_source", "dir_place_attribute_state"]) assert.equal(await app.businessFromCopy(name, { p_slug: slug, p_actor: LUIS }), null, `${slug} ${name}`);
  const found = JSON.stringify([await app.lookupFromCopy({ words: ["soda"], healthKinds: null, limit: 8 }), await app.phonesFromCopy(() => true)]); for (const slug of ["oculto", "borrador", "cerrado"]) assert.ok(!found.includes(`"${slug}"`), slug);
  assert.deepEqual((await app.lookupFromCopy({ words: ["uno"], healthKinds: ["optician"], limit: 8 })).filter((x) => x.vertical_id === "health").map((x) => x.slug), ["optica"], "health sections that are off stay out");
});

test("the e-mail of a place only reaches its active manager, never the public answers", async () => {
  await on(); const all = []; for (const slug of SLUGS) for (const name of ["dir_place_public", "dir_place_attribute_state", "dir_place_hours_source"]) all.push(await app.businessFromCopy(name, { p_slug: slug, p_actor: LUIS }));
  all.push(await app.lookupFromCopy({ words: ["uno"], healthKinds: null, limit: 8 }), await app.staffSearchFromCopy("uno", 25), await app.phonesFromCopy(() => true)); assert.ok(!JSON.stringify(all).includes("@correo.test"));
  for (const id of [null, ANA, EVA, MARTA]) { as(id); assert.ok(!JSON.stringify(tree(await app.placePage(page("soda-uno")))).includes("dueno101@correo.test"), String(id)); }
  as(LUIS); assert.equal((await ok(await app.profile.GET(get(`placeId=${PLACE}`)))).email, "dueno101@correo.test");
});

test("another account, a former manager, the manager of another place, a place in dispute and nobody: the copy leaves it to the database, which refuses", async () => {
  await on();
  for (const who of [ANA, MARTA, EVA, ADMIN, null]) for (const name of ["dir_owner_place_read", "dir_owner_place_attributes_read"]) assert.equal(await app.businessFromCopy(name, { p_actor: who, p_member: null, p_place: PLACE }), null, `${who} ${name}`);
  for (const id of [uid(102), uid(108), uid(999), "x"]) assert.equal(await app.businessFromCopy("dir_owner_place_read", { p_actor: LUIS, p_member: null, p_place: id }), null, id);
  // What the browser says about who it is does not count: the person is that of the session.
  for (const who of [ANA, MARTA, EVA, null]) { as(who); for (const q of [`placeId=${PLACE}`, `placeId=${PLACE}&p_actor=${LUIS}&actor=${LUIS}`]) { const r = await app.profile.GET(get(q)); assert.ok([401, 403, 404].includes(r.status), `${who} ${r.status}`); assert.ok(!(await r.text()).includes("@correo.test")); } }
  // A manager who is taken away with SQL: the next minute.
  await admin(`update dir_place_managers set status='revoked',revoked_at=now(),revoke_reason='left' where place_id='${PLACE}' and user_id='${LUIS}'`); await minute(); assert.equal(await app.businessFromCopy("dir_owner_place_read", { p_actor: LUIS, p_member: null, p_place: PLACE }), null);
});

test("none of them can write, and the copy stays as it was; without an administrator the team's searches and decisions answer nothing", async () => {
  await on(); const dump = () => JSON.stringify([...TABLES, "dir_places"].map((t) => rowsOf(t))), before = dump(), rev = await revision();
  const tries = [{ action: "contact", place: { phone: "1111-1111" } }, { action: "hours", hours: [] }, { action: "attributes", attributes: { wifi: true } }];
  for (const who of [ANA, MARTA, EVA, null]) { as(who); for (const b of tries) { const r = await app.profile.POST(post({ actionId: act(), placeId: PLACE, revision: rev, ...b })); assert.ok([401, 403, 404].includes(r.status), `${who} ${b.action} ${r.status}`); } }
  as(LUIS); assert.ok([403, 404].includes((await app.answers.POST(post({ key: "wifi", answer: "yes" }), params("soda-uno"))).status), "a business does not answer about itself"); as(null); assert.equal((await app.answers.POST(post({ key: "wifi", answer: "yes" }), params("soda-uno"))).status, 401);
  as(ANA); assert.equal((await app.staff.GET(get("queue=places&q=soda"))).status, 403); assert.equal((await app.staff.POST(post({ kind: "place_request", actionId: act(), placeId: uid(107), revision: 1, decision: "publish" }))).status, 403);
  assert.equal(dump(), before);
});

// ── What a minute costs ──
const cron = () => app.runAreaCopySync({ ...process.env, DATOS_D1: globalThis.__d1, SUPABASE_SERVICE_ROLE_KEY: "x" });
/** The cron asks over HTTP: the same functions, written down. */
const overHttp = async (work, broken = () => null) => { const real = globalThis.fetch; globalThis.fetch = async (url, init) => { const name = String(url).split("/").at(-1), bad = broken(name); if (bad) { asked.push(name); return bad; } const r = await client().rpc(name, JSON.parse(init.body)); return r.error ? new Response(JSON.stringify(r.error), { status: r.error.code === "PGRST202" ? 404 : 500 }) : Response.json(r.data); }; asked.length = 0; try { await work(); } finally { globalThis.fetch = real; } return asked.filter((x) => x.startsWith("area_sync")); };
const allOn = async () => { EVERY.forEach((k) => { process.env[k] = "1"; }); await fill(HERE_AREAS); for (const a of HERE_AREAS) setState("walk_done_at", Date.now(), a); };
test("a minute without changes is one question for every area, and leaves them up to date", async () => {
  await allOn(); for (const a of HERE_AREAS) setState("fresh_at", Date.now() - 300_000, a); setState("hold", Date.now() - 60_000, "ficha");
  assert.deepEqual(await overHttp(cron), ["area_sync_pending"]); for (const a of HERE_AREAS) assert.ok(Number(state("fresh_at", a)) > Date.now() - 60_000, a); assert.equal(state("hold", "ficha"), "0");
  // Only the area that changed is asked for its rows.
  await admin(`update dir_places set phone='2222-1212' where id='${PLACE}'`); const work = await overHttp(cron); assert.equal(work[0], "area_sync_pending"); assert.ok(work.length <= 3 && work.slice(1).every((x) => x === "area_sync_changes"), String(work)); assert.equal((await shown()).phone, "2222-1212");
});
test("a database without 813 is asked area by area, as before; one that does not answer, only once", async () => {
  await allOn(); const missing = (n) => (n === "area_sync_pending" ? new Response("{}", { status: 404 }) : null); const work = await overHttp(cron, missing); assert.equal(work.filter((x) => x === "area_sync_changes").length, HERE_AREAS.length);
  const old = state("fresh_at", "negocio"); assert.deepEqual(await overHttp(cron, () => new Response("", { status: 503 })), ["area_sync_pending"]); assert.equal(state("fresh_at", "negocio"), old);
});
test("a quiet answer never clears a hold that is newer than the question, nor revives a copy that is off", async () => {
  await allOn(); const later = String(Date.now() + 5_000); setState("hold", later, "negocio"); setState("schema", "apagada", "ficha"); const fresh = state("fresh_at", "ficha"); await overHttp(cron); assert.equal(state("hold", "negocio"), later); assert.equal(state("fresh_at", "ficha"), fresh);
});

test("the browser roles cannot call nor read any of this, and undoing 813 leaves the other areas working", async () => {
  for (const role of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${role}`); for (const sql of ["select area_sync_pending('{negocio}')", "select area_sync_rows('dir_place_details','{}')", "select area_sync_list('dir_place_details')", "select * from dir_place_details", "select * from area_sync_log"]) await assert.rejects(pg.query(sql), /permission denied/, `${role} ${sql}`); }
  await pg.exec("reset role"); for (const f of ["816_claim_copies", "814_queue_contact_copies", "813_business_copies"]) await pg.exec(readFileSync(`docs/infra/rollback/${f}.sql`, "utf8"));
  assert.equal(Number((await one("select (select count(*) from pg_trigger where tgname like 'area_sync_place%')+(select count(*) from area_sync_tables where area='negocio')+(select count(*) from area_sync_state where area='negocio')+(select count(*) from pg_class where relname='dir_place_details')+(select count(*) from pg_proc where proname in('area_sync_pending','area_sync_note_place')) n")).n), 0);
  await admin(`update dir_places set phone='2222-0000',name='Otro nombre' where id='${PLACE}'`); const t = Date.now();
  for (const a of ["resenas", "ficha"]) for (let i = 0; i < 4; i++) assert.equal((await app.syncArea(globalThis.__d1, rpc, a, HOST, () => t + i * 60_000)).reason, undefined); assert.equal(state("complete", "ficha"), "1"); assert.equal(rowsOf("dir_places").find((p) => p.id === PLACE).name, "Otro nombre");
  await pg.exec("reset role"); for (const f of ["812_place_copies", "810_saved_copies", "809_review_copies", "808_area_copies"]) await pg.exec(readFileSync(`docs/infra/rollback/${f}.sql`, "utf8"));
});

test("the businesses with a name are the same from the copy as from the database: which, how many, their order and the page of the chain", async () => {
  const CHAIN = uid(801), OTHER = uid(802);
  await admin(`insert into dir_places(id,slug,name,vertical_id,status,claim_status) select ('00000000-0000-4000-8000-'||lpad((70000+n)::text,12,'0'))::uuid,'delta-'||n,'Delta Sucursal '||n,'fuel',case when n>30 then 'hidden' else 'published' end,'unclaimed' from generate_series(1,34) n;
   insert into dir_places(id,slug,name,vertical_id,status,claim_status) values('${uid(803)}','mc-uno','McDonald''s Escazú','restaurant','published','unclaimed'),('${uid(804)}','taller-delta','Taller Delta','auto_services','published','unclaimed');
   insert into dir_brands(id,slug,name,status) values('${CHAIN}','delta','Delta','active'),('${OTHER}','super-delta','Súper Uno','active');
   insert into dir_place_brands(place_id,brand_id,source,action_id) select id,'${CHAIN}','staff',gen_random_uuid() from dir_places where slug like 'delta-%';
   insert into dir_place_brands(place_id,brand_id,source,action_id) values('${uid(106)}','${OTHER}','staff',gen_random_uuid()),('${uid(101)}','${OTHER}','staff',gen_random_uuid())`);
  // What the section readers answer is another copy (directorio-d1.md): here, always the same published places.
  const cards = (await pg.query("select slug,name,vertical_id v from dir_places where status='published' order by slug")).rows;
  const real = client(); globalThis.__db = { ...real, rpc: async (name, a) => (name === "dir_search" ? (asked.push(name), { data: { items: cards.filter((c) => c.name.toLowerCase().includes(a.p_q.toLowerCase().split(" ")[0])).slice(0, 50).map((c) => ({ kind: "place", slug: c.slug, name: c.name })), nextCursor: null }, error: null }) : real.rpc(name, a)) };
  const names = () => asked.filter((t) => ["dir_places", "dir_place_brands", "dir_brands"].includes(t));
  const search = async (text, sections = ["restaurantes", "gasolineras", "talleres", "farmacias", "ferreterias"]) => { asked.length = 0; const mix = await app.loadNameBusinessMix(text, sections, "es", {}); return { mix: plain(mix && { ...mix, extras: undefined }), asked: names() }; };
  const TEXTS = ["Delta", "delta sucursal", "mcdonalds", "McDonald's", "SODA uno", "uno", "sucursal 34", "nadie se llama asi", "a", "100%", "soda oculta", "ferretería"];
  const before = {}; for (const t of TEXTS) before[t] = await search(t);
  assert.equal(before.Delta.mix.brand.slug, "delta"); assert.equal(before.Delta.mix.total, 31); assert.equal(before.Delta.mix.href, "/marca/delta"); assert.equal(before.mcdonalds.mix.items[0].slug, "mc-uno");
  assert.equal(before.uno.mix.brand.slug, "super-delta"); assert.equal(before["SODA uno"].mix.brand, undefined); assert.equal(before["sucursal 34"].mix, null); assert.ok(before.Delta.asked.includes("dir_place_brands"));
  await on();
  for (const t of TEXTS) { const now = await search(t); assert.deepEqual(now.mix, before[t].mix, t); assert.deepEqual(now.asked.slice(0, 1).filter((x) => x !== "dir_places"), [], t); }
  asked.length = 0; assert.deepEqual((await app.namedFromCopy([["delta"]], 3)).rows.map((x) => x.brands.map((b) => b.id)), [[], [CHAIN], [CHAIN]], "in the order of their identifiers"); assert.deepEqual(asked, []);
  // The copy fails: the database, with the same answer.
  setState("hold", Date.now()); const back = await search("Delta"); assert.deepEqual(back.mix, before.Delta.mix); assert.ok(back.asked.includes("dir_place_brands"));
});
