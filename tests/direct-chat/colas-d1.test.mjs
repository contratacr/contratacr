// Run: node --test tests/direct-chat/colas-d1.test.mjs
// The queues of the team from their private copy (docs/infra/colas-d1.md): the real SQL of the directory with 808 to 814 as shipped, on an in-memory
// Postgres (PGlite), the real D1 tables on SQLite, and the route of the panel with its real check of the administrator (role, account and second
// step), with the switches off and on. Never a hosted database.
import assert from "node:assert/strict";
import { SQL926, aplicar0071, enLaFuente } from "./_fuente.mjs";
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
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1,DIRECTORIO_D1:globalThis.__dir}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>({auth:{getClaims:async()=>({data:{claims:globalThis.__claims},error:null})}});", "@/lib/supabase/get-user": `export const safeGetUser=async()=>${USER};export const knownPerson=safeGetUser;`,
  "@/lib/session/gateway": `export const readingPerson=async()=>${USER};export const knownPerson=readingPerson,pageUser=readingPerson,knownSession=async()=>null;`,
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;export const enforceRateLimitKey=async()=>null;",
  "@/lib/pro/route-common": `export const proSameOrigin=()=>true;export const proBoundedJson=(r)=>r.json();export const proBoundedForm=(r)=>r.formData();export class ProBodyError extends Error{};export const proRouteHeaders={};export const sniffImage=()=>null;export const proActor=async()=>${USER}?{user:${USER},db:globalThis.__db}:{error:new Response(null,{status:401})};`,
  "@/lib/directory/owner-notices": "export const notifyReviewReceived=async()=>{};export const notifyReviewReplied=async()=>{};export const notifyReservationReceived=async()=>{};",
  "@/lib/pro/workspace-user": "export const proWorkspaceMember=async()=>null;export const safeGetUser=async()=>globalThis.__user;", "@/lib/directory/place-photo-store": "const m=new Map();const s={name:'supabase',put:async(k,b,t)=>{m.set(k,{bytes:b,contentType:t});return 'created';},get:async(k)=>m.get(k)??{bytes:new Uint8Array([1]),contentType:'image/webp'},remove:async()=>{}};export const uploadPlacePhotoStore=async()=>s;export const placePhotoStoreOf=async()=>s;",
  "@/lib/after-response": "export const despuesDeResponder=(p)=>{Promise.resolve(p).catch(()=>{});};",
  "@/lib/directory/d1": "export const readDirectoryCopy=async(n)=>n==='place_page'?globalThis.__page:null;export const renewDirectoryPage=async()=>{};export const renewDirectoryPlace=async(id)=>{globalThis.__renewed.push(id);};export const hideFromDirectoryCopy=async()=>{};",
  "@/lib/directory/place-request-notice": "export const notifyPlaceRequestDecision=async()=>{};",
  "next/headers": "export const cookies=async()=>globalThis.__jar;export const headers=async()=>new Headers();",
  "next-intl/server": "export const getTranslations=async()=>(k)=>k;export const getLocale=async()=>'es';",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : /^@\/components\//.test(a.path) && !a.path.endsWith("/admin-phone-report") ? { path: a.path, namespace: "component" } : undefined));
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
  const file = join(mkdtempSync(join(tmpdir(), "colas-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react(?:\/[\w-]+)?)"/g, (_, m) => `from "${import.meta.resolve(m.startsWith("react") ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas} from './src/lib/data-d1';
 export * from './src/lib/directory/d1/queues';export {queueFromCopy} from './src/lib/directory/d1/queues-copy';export * as staff from './src/app/api/admin/directorio/route';
 export * as report from './src/app/api/lugar/[slug]/reporte/route';`;
let app = await bundle(SOURCE);
const TABLES = app.AREAS.colas.tables, AREAS = ["resenas", "ficha", "negocio", "preguntas", "colas"];
// It moves to supabase/migrations when it is applied.
const SQL814 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/814_queue_contact_copies.sql`).find((f) => existsSync(f));

// ── Supabase: the real migrations; the tables of the other areas only so that 808 can be applied ──
const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key,full_name text,email text,role text default 'client',is_disabled boolean default false);create table professionals(id uuid primary key,profile_id uuid);create table notifications(id uuid primary key,type text constraint notifications_type_check check(type = ANY (ARRAY['x'::text])));
   create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);create function content_is_held(text,uuid) returns boolean language sql as 'select false';
   create function pro_entitled(p_actor uuid) returns boolean language sql as 'select true';create function pro_has_module(p_owner uuid,p_module text) returns boolean language sql as 'select true';`);
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "278", "280", "282", "283", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "582", "603", "604", "680", "720", "750", "770"]) await pg.exec(readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8"));
  const other = readFileSync("supabase/migrations/808_area_copies.sql", "utf8");
  for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  await pg.exec("grant select on all tables in schema public to service_role;grant all on profiles,professionals,reviews to service_role;grant execute on all functions in schema public to service_role;");
  // The listings only have the columns that 810 copies: their real tables are in guardados-d1.test.mjs.
  for (const [t, key] of [["dir_listings", "id"], ["dir_listing_saves", "listing_id,profile_id"]]) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)},primary key(${key}))`); await pg.exec("grant select on dir_listings,dir_listing_saves to service_role");
  await pg.exec(other); for (const f of ["809_review_copies", "810_saved_copies", "812_place_copies", "813_business_copies"]) await pg.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  const before = await pg.dumpDataDir("none"); await pg.exec(readFileSync(SQL814, "utf8")); await pg.exec(SQL926); const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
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
function d1(files = ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0007_queues"]) {
  const sql = new DatabaseSync(":memory:");
  for (const f of files) sql.exec(readFileSync(`cloudflare/d1/datos/migrations/${f}.sql`, "utf8"));
  aplicar0071(sql);
  const prepare = (text, values = []) => ({
    bind: (...v) => prepare(text, v), now: () => (/^\s*(select|with)/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  const db = { sql, uses: 0, prepare: (t) => { db.uses++; return prepare(t); }, batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const rowsOf = (table) => globalThis.__d1.sql.prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));
const state = (k, area = "colas") => globalThis.__d1.sql.prepare("select v from copy_state where area=? and k=?").get(area, k)?.v;
const setState = (k, v, area = "colas") => globalThis.__d1.sql.prepare("update copy_state set v=? where area=? and k=?").run(String(v), area, k);

// ── What each queue shows: in every state, with places that are not public ──
const PLACES = { 101: ["soda-uno"], 102: ["oculto", { status: "hidden" }], 103: ["borrador", { status: "draft" }], 104: ["borrador-b", { status: "draft", claim_status: "claimed" }], 105: ["farmacia", { vertical_id: "pharmacy", claim_status: "unclaimed" }],
  106: ["farmacia-b", { vertical_id: "pharmacy", locality: "Escazú", attributes: '{"licenseNumber":"MS-1"}' }], 107: ["farmacia-c", { vertical_id: "pharmacy", verification_level: "license_verified" }], 108: ["pedido", { status: "published" }] };
const place = (n, slug, extra = {}) => { const p = { id: uid(n), slug, name: `Lugar "${n}"`, vertical_id: "restaurant", status: "published", claim_status: "claimed", admin_area_1: "Alajuela", admin_area_2: "Grecia", phone: "2222-3333", email: "negocio@correo.test", address_line: "Frente al parque", created_at: `2026-05-0${n - 100} 10:00:00.25+00`, ...extra }; return `insert into dir_places(${Object.keys(p)}) values(${Object.values(p).map((v) => `'${v}'`)})`; };
const HASH = "a".repeat(64), hash = (n) => String(n).padStart(64, "0"), [REVIEW, REPORT, QUESTION, ANSWER, EVENT, PHOTO, BRAND, BRAND2] = [301, 302, 303, 304, 305, 306, 307, 308].map(uid);
const photo = (n, o) => { const p = { id: uid(n), place_id: PLACE, kind: "photo", url: `https://site.test/api/fotos-lugar/${uid(n)}`, source_id: "community", origin: "user", status: "pending", uploader_id: ANA, sha256: hash(n), width: 800, height: 600, path_1600: `dir-places/${uid(n)}/1600.webp`, path_800: `dir-places/${uid(n)}/800.webp`, path_320: `dir-places/${uid(n)}/320.webp`, created_at: `2026-05-01 10:00:${n % 60}+00`, ...o }; const k = Object.keys(p).filter((x) => p[x] !== null); return `insert into dir_place_media(${k}) values(${k.map((x) => `'${p[x]}'`)})`; };
const SEED = `
insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,80) n;
insert into profiles(id,full_name,email,role) values('${ANA}','Ana Prueba','ana@correo.test','client'),('${LUIS}','Luis Dueño','luis@correo.test','professional'),('${MARTA}','Marta Antes','marta@correo.test','client'),('${EVA}','Eva Otra','eva@correo.test','client'),('${ADMIN}','Equipo','equipo@correo.test','admin');
update dir_verticals set requires_license=true where id='pharmacy';
${Object.entries(PLACES).map(([n, [slug, extra]]) => place(n, slug, extra)).join(";")};
insert into dir_place_managers(id,place_id,user_id,role,granted_by) values('${uid(401)}','${PLACE}','${LUIS}','manager','${ADMIN}');
insert into dir_place_managers(id,place_id,user_id,role,granted_by,status,revoked_at,revoke_reason) values('${uid(402)}','${PLACE}','${MARTA}','manager','${ADMIN}','revoked',now(),'left');
insert into dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment,moderation_status,revision,updated_at) values('${REVIEW}','${PLACE}','${EVA}','Eva "Ñ"',4.5,'Muy buen lugar para comer','published',1,'2026-05-01');
insert into dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment,moderation_status,moderation_reason,moderated_by,moderated_at,revision,updated_at) values('${uid(311)}','${uid(102)}','${ANA}','Ana',1,'Reseña escondida','hidden','Motivo del equipo','${ADMIN}','2026-05-02 10:00:00.5+00',2,'2026-05-02');
insert into dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment,moderation_status,owner_reply,owner_reply_by,owner_reply_at,owner_reply_status,owner_reply_revision,revision,updated_at) values('${uid(312)}','${PLACE}','${MARTA}','Marta',3,'Regular nada más','published','Respuesta escondida','${LUIS}',now(),'hidden',1,1,'2026-05-03');
insert into dir_reports(id,place_id,kind,message,contact_email,reporter_id,input_hash,created_at) values('${REPORT}','${PLACE}','wrong_info','El "teléfono" está malo','reporta@correo.test','${ANA}','${HASH}','2026-05-01 10:00:00.123456+00'),('${uid(321)}','${PLACE}','other','Otro mensaje interno',null,null,'${HASH}','2026-05-02'),('${uid(322)}','${uid(102)}','closed','Ya cerró hace meses',null,'${EVA}','${HASH}','2026-05-03');
insert into dir_reports(id,place_id,kind,message,contact_email,reporter_id,input_hash,created_at,status,resolved_by,resolved_at,resolution_note) values('${uid(323)}','${PLACE}','abuse','Mensaje ya resuelto','resuelto@correo.test','${ANA}','${HASH}','2026-05-01','accepted','${ADMIN}',now(),'Nota del equipo');
insert into dir_review_flags(id,review_id,reporter_id,visitor_hash,reason,message,input_hash,created_at) values('${uid(331)}','${REVIEW}','${ANA}',null,'spam','Nota de quien reporta','${HASH}','2026-05-04'),('${uid(332)}','${REVIEW}',null,'${hash(7)}','fake',null,'${HASH}','2026-05-05');
insert into dir_questions(id,place_id,author_id,author_name_snapshot,body,created_at) select ('00000000-0000-4000-8000-'||lpad((2000+n)::text,12,'0'))::uuid,'${PLACE}','${ANA}','Ana','¿Tienen parqueo? '||n,now()-n*interval '3 days' from generate_series(1,14) n;
insert into dir_questions(id,place_id,author_id,author_name_snapshot,body,created_at) values('${QUESTION}','${PLACE}','${ANA}','Ana','¿Abren los domingos?','2026-05-01');
insert into dir_answers(id,question_id,author_id,author_name_snapshot,is_owner,body,created_at) values('${ANSWER}','${QUESTION}','${LUIS}','Soda',true,'Sí, "todo" el día','2026-05-02 10:00:00.5+00');
insert into dir_answers(id,question_id,author_id,author_name_snapshot,is_owner,body,created_at,status,moderation_reason,moderated_by,moderated_at) values('${uid(341)}','${QUESTION}','${EVA}','Eva',false,'Respuesta escondida','2026-05-03','hidden','Motivo del equipo','${ADMIN}',now());
insert into dir_qa_flags(id,target_kind,target_id,reporter_id,reason,message,created_at) values('${uid(342)}','question','${QUESTION}','${EVA}','spam','Es propaganda','2026-05-05'),('${uid(343)}','question','${QUESTION}','${MARTA}','other',null,'2026-05-04'),('${uid(344)}','answer','${ANSWER}','${EVA}','fake',null,'2026-05-06');
insert into dir_events(id,place_id,title,starts_at,created_by,updated_at,price_text) values('${EVENT}','${PLACE}','Noche de música','2026-06-01','${LUIS}',now()-interval '40 days','₡2.000'),('${uid(351)}','${uid(102)}','Feria','2026-06-02','${LUIS}',now()-interval '2 days',null);
insert into dir_events(id,place_id,title,starts_at,created_by,updated_at,moderation_status,moderation_reason,moderated_by,moderated_at,reviewed,revision) values('${uid(352)}','${PLACE}','Evento escondido','2026-06-03','${LUIS}',now()-interval '1 day','hidden','Motivo del equipo','${ADMIN}',now(),true,3);
${[photo(306, { review_id: REVIEW, category: "food" }), photo(361, { status: "active", caption: "Mi plato" }), photo(362, { status: "removed" }), photo(363, { origin: "seed", status: "active" }),
    photo(364, { origin: "openverse", uploader_id: null, attribution: '{"note":"Fachada","provider":"Flickr","sourceUrl":"https://site.test/f","license":"CC BY"}' }), photo(365, { origin: "commons", uploader_id: null, status: "active", attribution: '{"author":"Alguien","license":"CC BY-SA","sourceUrl":"https://commons.wikimedia.org/wiki/File:X.jpg"}' })].join(";")};
insert into dir_place_media_flags(id,media_id,reporter_id,reason,message,input_hash,created_at) values('${uid(371)}','${uid(361)}','${EVA}','not_this_place','No es aquí','${HASH}',now()),('${uid(372)}','${uid(361)}','${MARTA}','other',null,'${HASH}',now()-interval '1 hour');
insert into dir_brands(id,slug,name,wikidata,website) values('${BRAND}','cadena-uno','Cadena Uno','Q123','https://cadena.test'),('${BRAND2}','arbol','Árbol Café',null,null),('${uid(381)}','sin-lugares','Zeta',null,null);
insert into dir_place_brands(place_id,brand_id,source,action_id) values('${PLACE}','${BRAND}','osm','${uid(1)}'),('${uid(102)}','${BRAND}','name','${uid(1)}'),('${uid(108)}','${BRAND}','name','${uid(1)}'),('${uid(105)}','${BRAND2}','staff','${uid(1)}');
insert into dir_moderation_log(actor_id,action_id,kind,target_id,place_id,decision,reason,before,after,at) values('${ADMIN}','${uid(391)}','report','${uid(323)}','${PLACE}','fix','Nota del equipo','{"phone":"estado anterior"}','{"phone":"estado nuevo"}','2026-05-01 10:00:00.5+00'),('${ADMIN}','${uid(392)}','brand','${BRAND}',null,'merge',null,null,'{}','2026-05-02');
insert into dir_place_actions(actor_id,action_id,input,result,created_at) values('${ANA}','${uid(393)}','{"action":"create","placeId":"${uid(103)}","source":{"id":"owner"}}','{}','2026-05-03'),('${LUIS}','${uid(394)}','{"action":"create","placeId":"${uid(104)}","source":{"id":"owner"}}','{}','2026-05-04'),
 ('${EVA}','${uid(395)}','{"action":"create","placeId":"${uid(108)}","source":{"id":"owner"}}','{}','2026-05-05'),('${ADMIN}','${uid(396)}','{"action":"create","placeId":"${uid(106)}","source":{"id":"contratacr"},"secreto":"recibo interno"}','{}','2026-05-06')`;
const jar = () => { const m = new Map(); return { set: (k, v) => m.set(k, v), has: (k) => m.has(k), get: (k) => (m.has(k) ? { name: k, value: m.get(k) } : undefined), getAll: () => [...m].map(([name, value]) => ({ name, value })) }; };
const KEYS = AREAS.map((a) => app.AREAS[a].sync).concat("QUEUES_D1_READ"), EVERY = app.AREA_NAMES.flatMap((a) => [app.AREAS[a].sync, app.AREAS[a].read]);
const start = async (dir) => { await pg?.close(); pg = new PGlite({ loadDataDir: dir }); await pg.exec("set timezone='UTC'"); await pg.exec(`set session_replication_role=replica;${SEED};set session_replication_role=origin`); await pg.exec("set role service_role"); };
beforeEach(async () => {
  EVERY.forEach((k) => delete process.env[k]); await start(base.after);
  asked = []; Object.assign(globalThis, { __d1: d1(), __db: client(), __user: null, __claims: null, __page: null, __jar: jar(), __renewed: [] });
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
const plain = (x) => JSON.parse(JSON.stringify(x ?? null)), params = (slug) => ({ params: Promise.resolve({ slug }) });
const post = (body) => new Request("https://site.test/x", { method: "POST", headers: { "content-type": "application/json", origin: "https://site.test" }, body: JSON.stringify(body) }), get = (query) => new Request(`https://site.test/x?${query}`);
const ok = async (r, status = 200) => { assert.equal(r.status, status, await r.clone().text()); return r.json(); };
let actions = 0; const act = () => uid(900_000 + ++actions);
/** Who has the session, with a second step registered and passed unless `step` says otherwise. */
const as = (id, { factor = true, step = true, claimsOf = id } = {}) => {
  globalThis.__user = id ? { id, email: "x@correo.test", user_metadata: {}, factors: factor ? [{ factor_type: "totp", status: "verified" }] : [] } : null;
  globalThis.__claims = id ? { sub: claimsOf, aal: step ? "aal2" : "aal1", amr: [{ method: "password", timestamp: 1_700_000_000 }, ...(step ? [{ method: "totp", timestamp: 1_700_000_000 }] : [])] } : null;
};
/** Every queue of the panel that the copy can answer, as the page asks for it, and the function or table that it takes from the database. */
const QUEUES = [["queue=reviews&filter=flagged", "dir_admin_review_queue"], ["queue=reviews&filter=hidden", "dir_admin_review_queue"], ["queue=reviews&filter=recent", "dir_admin_review_queue"], ["queue=reports", "dir_admin_report_queue"], ["queue=log", "dir_admin_moderation_log"],
  ["queue=questions&filter=flagged", "dir_admin_qa_queue"], ["queue=questions&filter=hidden", "dir_admin_qa_queue"], ["queue=questions&filter=recent", "dir_admin_qa_queue"], ["queue=events&filter=new", "dir_admin_event_queue"], ["queue=events&filter=hidden", "dir_admin_event_queue"], ["queue=events&filter=recent", "dir_admin_event_queue"],
  ["queue=photos&filter=pending", "dir_admin_photo_queue"], ["queue=photos&filter=flagged", "dir_admin_photo_queue"], ["queue=photos&filter=recent", "dir_admin_photo_queue"], ["queue=brands", "dir_admin_brand_queue"], ["queue=brands&q=ARBOL", "dir_admin_brand_queue"], ["queue=brands&q=nada", "dir_admin_brand_queue"],
  ["queue=pharmacies", "dir_admin_pharmacy_queue"], ["queue=pharmacies&q=escazu", "dir_admin_pharmacy_queue"], ["queue=pharmacies&offset=1", "dir_admin_pharmacy_queue"], ["queue=place_requests", "dir_place_actions"]];
const ALWAYS_THERE = [["queue=claims", "dir_claim_queue"], ["queue=prices", "dir_admin_price_queue"], ["queue=brand_claims", "dir_admin_brand_claim_queue"]];
/** What a report says is only in the database, which answers whole the queue that shows one. */
const SAYS = (r) => r.items.some((i) => i.flags?.length || i.reportId), CLEAN = "set session_replication_role=replica;delete from dir_review_flags;delete from dir_place_media_flags;delete from dir_qa_flags;delete from dir_reports;set session_replication_role=origin";
const PERSON = ["profiles"];// the check of the administrator, and the names of who asked for a place
const queue = async (q) => ok(await app.staff.GET(get(q)));
const everyQueue = async () => { const all = {}; for (const [q] of QUEUES) all[q] = plain(await queue(q)); return all; };
/** The same without the copy. */
const fromDatabase = async (work) => { const kept = process.env.QUEUES_D1_READ; delete process.env.QUEUES_D1_READ; try { return await work(); } finally { if (kept) process.env.QUEUES_D1_READ = kept; } };
const sorted = (l) => l.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();

test("the lists of tables and columns are the same; what was resolved, who or what device reported, and the receipts never leave the database", async () => {
  const listed = (await pg.query("select tbl,cols from area_sync_tables where area='colas'")).rows; assert.deepEqual(listed.map((r) => r.tbl).sort(), [...TABLES].sort());
  for (const { tbl, cols } of listed) {
    assert.deepEqual([...cols].sort(), Object.keys(app.TABLES[tbl]).sort(), tbl); assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), [...cols].sort(), `${tbl} in D1`);
    for (const { c, d } of (await pg.query("select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name=$1 and column_name=any($2)", [tbl, cols])).rows) assert.equal(app.TABLES[tbl][c], d === "boolean" ? "bool" : d === "text" ? "text" : ["integer", "bigint"].includes(d) ? "num" : "id", `${tbl}.${c}`);
    for (const internal of ["reporter_id", "visitor_hash", "input_hash", "resolved_by", "resolution_note", "moderated_by", "before", "after", "input", "result", "sha256"]) assert.ok(!cols.includes(internal), `${tbl}.${internal}`);
  }
  await fill(); const everything = JSON.stringify(TABLES.map((t) => globalThis.__d1.sql.prepare(`select * from ${t}`).all()));
  for (const secret of ["Mensaje ya resuelto", "resuelto@correo.test", "estado anterior", "estado nuevo", "recibo interno", hash(7)]) assert.ok(!everything.includes(secret), secret);
  for (const said of ["Nota de quien reporta", "reporta@correo.test", "está malo", "Ya cerró"]) assert.ok(!everything.includes(said), said);
});

test("the first load copies every row with the same content, and only a change in what is copied is noted", async () => {
  await fill();
  for (const t of TABLES) { const want = (await pg.query(`select jsonb_build_object(${Object.keys(app.TABLES[t]).map((c) => `'${c}',${c}`)}) j from public.${t}`)).rows.map((r) => r.j); assert.ok(want.length >= 1, t); assert.deepEqual(sorted(rowsOf(t)), sorted(want), t); const c = JSON.parse(state(`compared_${t}`)); assert.deepEqual([c.source, c.copy], [want.length, want.length], t); }
  const notes = async () => (await pg.query("select tbl,count(*)::int n from area_sync_log where area='colas' group by 1 order by 1")).rows.map((r) => `${r.tbl} ${r.n}`);
  await admin(`update dir_places set phone='2222-9999';update dir_reviews set updated_at=now();update dir_place_media set caption='x' where id='${uid(361)}';insert into dir_place_actions(actor_id,action_id,input,result) select '${ADMIN}',gen_random_uuid(),'{"action":"update"}','{}' from generate_series(1,50)`); assert.deepEqual(await notes(), []);
  await admin(`insert into dir_place_actions(actor_id,action_id,input,result) values('${EVA}','${uid(397)}','{"action":"create","placeId":"${uid(105)}","source":{"id":"owner"}}','{}');update dir_events set revision=revision+1 where id='${EVENT}';update dir_brands set name='Cadena Dos' where id='${BRAND}'`);
  assert.deepEqual(await notes(), ["dir_brand_details 1", "dir_event_details 1", "dir_place_requests 1"]); await minute();
  assert.equal(rowsOf("dir_brand_details").find((b) => b.id === BRAND).name_normalized, "cadena dos"); assert.ok(rowsOf("dir_place_requests").some((r) => r.actor_id === EVA && r.place_id === uid(105)));
  // Every kind of change ends in the same rows as the source.
  await admin(`update dir_place_brands set source='staff' where place_id='${PLACE}';update dir_review_flags set status='dismissed',resolved_by='${ADMIN}',resolved_at=now() where id='${uid(331)}'`); await rpc("dir_admin_qa_moderate", { p_actor: ADMIN, p_input: { actionId: act(), targetKind: "question", targetId: QUESTION, decision: "hide", reason: "Por spam", expectedStatus: "published" } }); await minute();
  for (const t of TABLES) assert.deepEqual(sorted(rowsOf(t)), sorted((await pg.query(`select jsonb_build_object(${Object.keys(app.TABLES[t]).map((c) => `'${c}',${c}`)}) j from public.${t}`)).rows.map((r) => r.j)), t);
});

test("every queue is the same with the copy; only one with a report in it is asked to the database", async () => {
  await on(); as(ADMIN);
  for (const [q, source] of QUEUES) {
    const want = await fromDatabase(() => queue(q)); asked.length = 0; const got = await queue(q);
    assert.deepEqual([...new Set(asked)], SAYS(want) ? [...PERSON, source] : PERSON, `${q}: ${asked}`); assert.deepEqual(plain(got), plain(want), q); assert.ok(source && (want.items.length || q.endsWith("=nada")), `${q} has nothing to compare`);
  }
  for (const [q, source] of ALWAYS_THERE) { asked.length = 0; await queue(q); assert.ok(asked.includes(source), q); }
  const all = await everyQueue(); assert.deepEqual(all["queue=reports"].items.map((r) => [r.openReports, r.signedIn, r.contactEmail]), [[2, true, "reporta@correo.test"], [2, false, null], [1, true, null]]); assert.equal(all["queue=reviews&filter=flagged"].items[0].openFlags, 2);
  assert.equal(all["queue=photos&filter=pending"].items.find((p) => p.origin === "openverse").caption, "Fachada Fuente: Flickr https://site.test/f · sin autor · CC BY"); assert.ok(!JSON.stringify(all["queue=photos&filter=recent"]).includes(uid(363)), "never those of the import"); assert.deepEqual(all["queue=place_requests"].items.map((p) => [p.slug, p.requesterEmail, p.ownerCreated]), [["borrador-b", "luis@correo.test", true], ["borrador", "ana@correo.test", true]]);
  // With nothing reported, none is.
  await admin(CLEAN); globalThis.__d1 = d1(); await fill(); for (const [q] of QUEUES) { const want = await fromDatabase(() => queue(q)); asked.length = 0; assert.deepEqual(plain(await queue(q)), plain(want), q); assert.deepEqual([...new Set(asked)], PERSON, `${q}: ${asked}`); }
});

test("limits and what the page never asks for: the same answer, or the database", async () => {
  await admin(CLEAN); await on(); const db = client(), ask = async (name, a, here = true) => { const want = await db.rpc(name, a); asked.length = 0; const got = await app.readQueues({ id: ADMIN }, db).rpc(name, a); assert.deepEqual(asked, here ? [] : [name], `${name} ${JSON.stringify(a)}`); assert.deepEqual(plain(got.data), plain(want.data), `${name} ${JSON.stringify(a)}`); };
  for (const p_limit of [1, 2, 0, -3, 900, null]) { await ask("dir_admin_review_queue", { p_filter: "recent", p_limit }); await ask("dir_admin_report_queue", { p_limit }); await ask("dir_admin_moderation_log", { p_limit }); await ask("dir_admin_brand_queue", { p_query: null, p_limit }); await ask("dir_admin_pharmacy_queue", { p_query: " ", p_limit, p_offset: 0 }); }
  await ask("dir_admin_qa_queue", {}); await ask("dir_admin_review_queue", { p_filter: "otro", p_limit: 5 }, false); await ask("dir_claim_queue", { p_limit: 5 }, false);
});

test("off: the same client, the same questions as today, and the copy untouched", async () => {
  const db = client(), team = { id: ADMIN }; assert.equal(app.readQueues(team, db), db); assert.equal(await app.placeRequestsFromCopy(team), null); process.env.QUEUES_D1_READ = "1"; assert.equal(app.readQueues(team, db), db); process.env.QUEUES_D1_SYNC = "1"; assert.equal(app.readQueues(team, db), db, "the other four are needed too");
  for (const a of AREAS.slice(0, 3)) { process.env[app.AREAS[a].sync] = "1"; assert.equal(app.readQueues(team, db), db); } KEYS.forEach((k) => delete process.env[k]); as(ADMIN);
  for (const [q, source] of [...QUEUES, ...ALWAYS_THERE]) { asked.length = 0; await queue(q); assert.deepEqual(asked.filter((x) => x !== "profiles"), source === "dir_place_actions" ? ["dir_place_actions", "dir_places"] : [source], q); }
  asked.length = 0; await ok(await app.staff.POST(post({ kind: "report", actionId: act(), reportId: REPORT, decision: "reject", reason: "Prueba del equipo" }))); assert.deepEqual(asked, ["profiles", "dir_admin_report_resolve"]); assert.equal(globalThis.__d1.uses, 0);
});

test("incomplete, old, foreign, held back or failing, its copy or any that it reads: the database answers", async () => {
  await on(); as(ADMIN); const read = async () => { asked.length = 0; assert.ok((await queue("queue=events&filter=recent")).items.length); return !asked.includes("dir_admin_event_queue"); }; assert.equal(await read(), true);
  for (const area of AREAS) for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000]]) { const good = state(k, area); setState(k, bad, area); assert.equal(await read(), false, `${area} ${k}`); setState(k, good, area); assert.equal(await read(), true); }
  globalThis.__d1 = { prepare: globalThis.__d1.prepare, batch: async () => { throw new Error("down"); } }; assert.equal(await read(), false); globalThis.__d1 = undefined; assert.equal(await read(), false);
});

test("whatever the team decides is seen in every queue at once, and a resolved report leaves the copy", async () => {
  await on(); as(ADMIN); const reason = "Prueba del equipo";
  const decide = async (b) => { await ok(await app.staff.POST(post({ actionId: act(), ...b }))); asked.length = 0; const now = await everyQueue(); const said = QUEUES.filter(([q]) => SAYS(now[q])).map(([, s]) => s); assert.deepEqual(asked.filter((x) => !PERSON.includes(x)), said); assert.deepEqual(now, await fromDatabase(everyQueue), b.kind); return now; };
  const place = async (id) => (await one("select revision from dir_places where id=$1", [id])).revision;
  let now = await decide({ kind: "report", reportId: REPORT, decision: "fix", reason, revision: await place(PLACE), place: { phone: "2222-7777" } }); assert.deepEqual(now["queue=reports"].items.map((r) => [r.reportId, r.place.phone]), [[uid(321), "2222-7777"], [uid(322), "2222-3333"]]); assert.equal(now["queue=log"].items[0].decision, "fix");
  assert.ok(!JSON.stringify(TABLES.map((t) => rowsOf(t))).includes("reporta@correo.test"));
  now = await decide({ kind: "review", reviewId: REVIEW, target: "review", decision: "hide", reason, expectedStatus: "published" }); assert.equal(now["queue=reviews&filter=flagged"].items.length, 0); assert.equal(now["queue=reviews&filter=hidden"].items.length, 3);
  now = await decide({ kind: "qa", targetKind: "question", targetId: QUESTION, decision: "hide", reason, expectedStatus: "published" }); assert.deepEqual(now["queue=questions&filter=flagged"].items.map((i) => i.targetId), [ANSWER]);
  now = await decide({ kind: "event", eventId: EVENT, decision: "approve", expectedRevision: 1 }); assert.ok(!JSON.stringify(now["queue=events&filter=new"]).includes(EVENT));
  now = await decide({ kind: "photo", mediaId: PHOTO, decision: "approve", expectedStatus: "pending" }); assert.ok(!JSON.stringify(now["queue=photos&filter=pending"]).includes(PHOTO));
  now = await decide({ kind: "brand_merge", brandId: BRAND2, intoBrandId: BRAND, reason, expectedRevision: 1 }); assert.equal(now["queue=brands"].items[0].branches, 4);
  now = await decide({ kind: "place_request", placeId: uid(103), revision: await place(uid(103)), decision: "publish" }); assert.deepEqual(now["queue=place_requests"].items.map((p) => p.slug), ["borrador-b"]);
  now = await decide({ kind: "permit", placeId: uid(106), revision: await place(uid(106)), permitNumber: "MS-22", evidence: { kind: "document", reference: "Oficio 22" } }); assert.equal(now["queue=pharmacies"].total, 1);
  for (const a of AREAS) assert.equal(state("hold", a), "0", a);
});

test("a decision over something that changed is refused, and the next read is already the new one", async () => {
  await on(); as(ADMIN); await admin(`update dir_events set revision=2 where id='${EVENT}'`); assert.equal((await queue("queue=events&filter=new")).items.find((e) => e.id === EVENT).revision, 1);
  assert.equal((await app.staff.POST(post({ kind: "event", actionId: act(), eventId: EVENT, decision: "approve", expectedRevision: 1 }))).status, 409); asked.length = 0; assert.equal((await queue("queue=events&filter=new")).items.find((e) => e.id === EVENT).revision, 2); assert.ok(!asked.includes("dir_admin_event_queue"));
});

test("with 815, a report of a deleted account loses its person in the queue too", async () => {
  await admin(readFileSync(["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/815_records_end_with_the_account.sql`).find((f) => existsSync(f)), "utf8")); await on(); const seen = () => rowsOf("dir_open_reports").filter((r) => [REPORT, uid(322)].includes(r.id)).map((r) => r.signed_in); assert.deepEqual(seen(), [true, true]);
  await admin(`delete from profiles where id in('${ANA}','${EVA}')`); await app.refreshAreas(); assert.deepEqual(seen(), [false, false]);
});

test("a new report reaches the queue in the next minute", async () => {
  await on(); as(EVA); await ok(await app.report.POST(post({ reportId: uid(5001), kind: "other", message: "Cambió de local hace poco" }), params("soda-uno"))); await minute(); as(ADMIN); asked.length = 0; assert.equal((await queue("queue=reports")).items.at(-1).message, "Cambió de local hace poco"); assert.ok(rowsOf("dir_open_reports").some((r) => r.kind === "other" && r.signed_in)); assert.ok(!JSON.stringify(rowsOf("dir_open_reports")).includes("Cambió"));
});

test("if copying fails the database answers the team, until the next minute", async () => {
  await on(); as(ADMIN); const db = globalThis.__db; globalThis.__db = { ...db, rpc: async (n, a) => (n.startsWith("area_sync") ? { data: null, error: { message: "timeout" } } : db.rpc(n, a)) };
  await ok(await app.staff.POST(post({ kind: "report", actionId: act(), reportId: REPORT, decision: "reject", reason: "Prueba del equipo" }))); globalThis.__db = db;
  const read = async () => { asked.length = 0; assert.equal((await queue("queue=log")).items[0].decision, "reject"); return asked.includes("dir_admin_moderation_log"); }; assert.equal(await read(), true);
  for (const a of AREAS) setState("hold", Math.max(0, Number(state("hold", a)) - 1000), a); await minute(); assert.equal(await read(), false);
});

// ── Permissions: the copy has none of its own ──
test("no queue and no decision for anyone but an administrator with the second step passed; the copy is not even opened", async () => {
  await on(); const dump = () => JSON.stringify(TABLES.map((t) => rowsOf(t))), before = dump();
  const CASES = { "without a session": [null], "a person": [ANA], "the owner of the business": [LUIS], "a former manager": [MARTA], "an administrator without the second step": [ADMIN, { step: false }], "one who never registered it": [ADMIN, { factor: false }], "with the proof of another account": [ADMIN, { claimsOf: ANA }], "an administrator whose account is closed": [ADMIN, {}, "update profiles set is_disabled=true where id="], "one who is no longer an administrator": [ADMIN, {}, "update profiles set is_disabled=false,role='client' where id="], "an account that no longer exists": [ADMIN, {}, "delete from profiles where id="] };
  for (const [who, [id, how, sql]] of Object.entries(CASES)) {
    if (sql) await admin(`${sql}'${ADMIN}'`); as(id, how); globalThis.__d1.uses = 0; asked.length = 0;
    for (const [q] of [...QUEUES, ...ALWAYS_THERE]) { const r = await app.staff.GET(get(`${q}&actor=${ADMIN}&p_actor=${ADMIN}`)); assert.equal(r.status, 403, `${who}: ${q}`); assert.deepEqual(Object.keys(await r.json()).filter((k) => !["error", "reason"].includes(k)), []); }
    for (const b of [{ kind: "report", reportId: REPORT, decision: "reject", reason: "Ajeno total" }, { kind: "review", reviewId: REVIEW, target: "review", decision: "hide", reason: "Ajeno total", expectedStatus: "published" }, { kind: "photo", mediaId: PHOTO, decision: "approve", expectedStatus: "pending" }, { kind: "event", eventId: EVENT, decision: "approve", expectedRevision: 1 }]) assert.equal((await app.staff.POST(post({ actionId: act(), ...b, actor: ADMIN }))).status, 403, `${who}: ${b.kind}`);
    assert.equal(globalThis.__d1.uses, 0, who); assert.ok(asked.every((x) => x === "profiles"), who);
  }
  await minute(); assert.equal(dump(), before);
});
test("the door itself refuses to open without an administrator, and only the route that verifies one uses it", async () => {
  await on(); for (const nobody of [null, undefined, {}, { id: "" }]) { assert.throws(() => app.readQueues(nobody, client()), /administrators only/); await assert.rejects(app.placeRequestsFromCopy(nobody), /administrators only/); }
  const files = readdirSync("src", { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => [f, readFileSync(`src/${f}`, "utf8")]);
  assert.deepEqual(files.filter(([, t]) => /d1\/queues'|\.\/queues'/.test(t)).map(([f]) => f).sort(), ["app/api/admin/directorio/route.ts", "lib/directory/equipo-primero.ts"]);
  // What the team decides first in D1 is only loaded by that same route, after its check.
  assert.deepEqual(files.filter(([, t]) => /\/equipo-primero'/.test(t)).map(([f]) => f), ["app/api/admin/directorio/route.ts"]); assert.deepEqual(files.filter(([, t]) => /queues-copy'/.test(t)).map(([f]) => f), ["lib/directory/d1/queues.ts"]);
  // No other reader of these tables, nor of their area.
  assert.deepEqual(files.filter(([f, t]) => (/(readArea|queryArea)\(\s*["']colas["']/.test(t) || TABLES.some((x) => x !== "dir_moderation_log" && t.includes(x))) && !f.startsWith("lib/data-d1/")).map(([f]) => f), ["lib/directory/d1/queues-copy.ts"]);
  const route = files.find(([f]) => f === "app/api/admin/directorio/route.ts")[1]; for (const m of ["GET", "POST"]) assert.match(route.slice(route.indexOf(`export async function ${m}`)), /^[^\n]*\n[\s\S]{0,260}?const admin=await getApiAdmin\(\);if\(!admin\)return dirFail\(403/); const writes = route.split("\n").filter((l) => /rpc\((?:'dir_(?:admin_\w+(?:create|moderate)|place_mutate)'|FEATURE_STAFF_RPC|STAFF_DECISION_RPC)/.test(l)); assert.equal(writes.length, 5); for (const l of writes) assert.match(l, /writeArea\(\[[^\]]*'colas'\]/);
});

test("with the switches on before 814 or 0007 exist, the other areas keep working and the database answers these", async () => {
  const works = async (what) => {
    KEYS.forEach((k) => { process.env[k] = "1"; }); await fill(AREAS.slice(0, 4)); await app.syncArea(globalThis.__d1, rpc, "colas", HOST); assert.notEqual(state("complete"), "1", what); as(ADMIN);
    asked.length = 0; assert.equal((await queue("queue=reports")).items.length, 3, what); assert.ok(asked.includes("dir_admin_report_queue"), what); await ok(await app.staff.POST(post({ kind: "report", actionId: act(), reportId: REPORT, decision: "reject", reason: "Prueba del equipo" })));
    asked.length = 0; assert.equal((await queue("queue=reports")).items.length, 2, what); for (const a of AREAS.slice(0, 4)) { assert.equal(state("hold", a), "0", `${what} ${a}`); assert.equal(state("complete", a), "1", a); } assert.equal(rowsOf("dir_reports").find((r) => r.id === REPORT).status, "rejected", what);
    await minute(); const at = Date.now() + 1000; assert.deepEqual([...await app.quietAreas(globalThis.__d1, rpc, AREAS, HOST, () => at, false)].sort(), [...AREAS.slice(0, 4)].sort(), what);
  };
  globalThis.__d1 = d1(["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions"]); await works("without 0007"); app = await bundle(SOURCE);
  await start(base.before); globalThis.__db = client(); globalThis.__d1 = d1(); await works("without 814");
});

test("the browser roles cannot read any of this, and undoing 814 removes it and leaves the other areas working", async () => {
  await on(); for (const role of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${role}`); for (const t of TABLES) await assert.rejects(pg.query(`select * from ${t}`), /permission denied/, `${role} ${t}`); await assert.rejects(pg.query("select area_sync_rows('dir_open_reports','{}')"), /permission denied/); }
  await pg.exec("reset role;set role service_role"); for (const t of TABLES.filter((x) => x !== "dir_moderation_log")) await assert.rejects(pg.query(`delete from ${t}`), /permission denied|cannot delete/, t);
  await pg.exec("reset role"); await pg.exec(readFileSync("docs/infra/rollback/814_queue_contact_copies.sql", "utf8"));
  assert.equal(Number((await one("select (select count(*) from pg_trigger where tgname like 'area_sync_queue%')+(select count(*) from area_sync_tables where area='colas')+(select count(*) from area_sync_state where area='colas')+(select count(*) from pg_class where relname=any($1) and relkind='v')+(select count(*) from pg_class where relname='dir_place_actions_owner_create')+(select count(*) from pg_proc where proname='area_sync_note_view') n", [TABLES])).n), 0);
  await admin(`update dir_reports set message='Otro texto distinto' where id='${REPORT}';update dir_events set title='Otro título' where id='${EVENT}'`); for (const a of ["ficha", "preguntas"]) assert.equal((await app.syncArea(globalThis.__d1, rpc, a, HOST)).reason, undefined); assert.equal(rowsOf("dir_events").find((e) => e.id === EVENT).title, "Otro título");
});
