// Run: node --test tests/direct-chat/contactos-d1.test.mjs
// Table reservations and conversations with a business from their private copy (docs/infra/contactos-d1.md): the real SQL of the directory with 808
// to 814 as shipped, on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the application's own routes with the switches off
// and on. Never a hosted database.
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
const [ANA, LUIS, MARTA, EVA, SARA, ADMIN] = [1, 2, 3, 4, 5, 9].map(uid), PLACE = uid(101), PEPPER = "pepper-for-tests-only-0123456789abcdef";
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true", PRO_ENABLED: "true", DIR_VISITOR_PEPPER: PEPPER, DIR_CLAIM_OTP_PEPPER: PEPPER });
console.error = console.warn = () => {};

// ── The application, with its database, its session and its Worker replaced ──
const USER = "globalThis.__user";
const STUBS = {
  "@/lib/contact/no-response-server": "export const responseStanding=async()=>new Map();export const contactPaused=async()=>false;export const afterFollowupAnswer=async()=>{};export const reporterCounts=async()=>new Map();",
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1,DIRECTORIO_D1:globalThis.__dir}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>({auth:{getClaims:async()=>({data:{claims:globalThis.__claims},error:null})}});", "@/lib/supabase/get-user": `export const safeGetUser=async()=>${USER};export const knownPerson=safeGetUser;`,
  "@/lib/session/gateway": `export const readingPerson=async()=>${USER};export const knownPerson=readingPerson,pageUser=readingPerson,knownSession=async()=>null;`,
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;export const enforceRateLimitKey=async()=>null;",
  "@/lib/pro/route-common": `export const proSameOrigin=()=>true;export const proBoundedJson=(r)=>r.json();export const proBoundedForm=(r)=>r.formData();export class ProBodyError extends Error{};export const proRouteHeaders={};export const sniffImage=()=>null;export const proActor=async()=>${USER}?{user:${USER},db:globalThis.__db}:{error:new Response(null,{status:401})};`,
  "@/lib/directory/owner-notices": "export const notifyReviewReceived=async()=>{};export const notifyReviewReplied=async()=>{};export const notifyReservationReceived=async()=>{};",
  "@/lib/pro/workspace-user": "export const proWorkspaceMember=async()=>globalThis.__member??null;export const safeGetUser=async()=>globalThis.__user;", "@/lib/directory/place-photo-store": "const m=new Map();const s={name:'supabase',put:async(k,b,t)=>{m.set(k,{bytes:b,contentType:t});return 'created';},get:async(k)=>m.get(k)??{bytes:new Uint8Array([1]),contentType:'image/webp'},remove:async()=>{}};export const uploadPlacePhotoStore=async()=>s;export const placePhotoStoreOf=async()=>s;",
  "@/lib/after-response": "export const despuesDeResponder=(p)=>{Promise.resolve(p).catch(()=>{});};",
  "@/lib/realtime/emitir": "export const avisarHilosDeNegocio=()=>{};", "@/lib/push/worker": "export const drainPushOutbox=async()=>{};", "@/lib/pro/enabled": "export const PRO_ENABLED=true;", "@/lib/pro/api-access-module": "export const proHasModule=async()=>true;",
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
  const file = join(mkdtempSync(join(tmpdir(), "contactos-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react(?:\/[\w-]+)?)"/g, (_, m) => `from "${import.meta.resolve(m.startsWith("react") ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas} from './src/lib/data-d1';
 export * from './src/lib/directory/d1/contacts';export * from './src/lib/directory/place-unread-count';export * from './src/lib/directory/my-reservations';export {reservationAccessToken} from './src/lib/directory/reservation-access';
 export * as inbox from './src/app/api/mis-mensajes/route';export * as business from './src/app/api/negocio/mensajes/route';export * as write from './src/app/api/lugar/[slug]/mensajes/route';
 export * as reserve from './src/app/api/lugar/[slug]/reservas/route';export * as owner from './src/app/api/negocio/reservas/route';export * as pro from './src/app/api/pro/table-reservations/route';
 export * as link from './src/app/api/reservas/[token]/route';export * as mine from './src/app/api/mis-reservas/route';`;
let app = await bundle(SOURCE);
const TABLES = app.AREAS.contactos.tables, AREAS = ["resenas", "ficha", "negocio", "contactos"];
// It moves to supabase/migrations when it is applied.
const SQL814 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/814_queue_contact_copies.sql`).find((f) => existsSync(f));

// ── Supabase: the real migrations; the tables of the other areas only so that 808 can be applied ──
const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key,full_name text,email text,role text default 'client',is_disabled boolean default false);create table professionals(id uuid primary key,profile_id uuid);create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid,title text,message text,data jsonb,read boolean default false,created_at timestamptz default now(),type text constraint notifications_type_check check(type = ANY (ARRAY['x'::text])));
   create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);create function content_is_held(text,uuid) returns boolean language sql as 'select false';
   create function pro_entitled(p_actor uuid) returns boolean language sql as 'select true';create function pro_has_module(p_owner uuid,p_module text) returns boolean language sql as 'select true';`);
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "278", "280", "282", "283", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "582", "603", "604", "680", "720", "750", "770"]) await pg.exec(readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8"));
  const other = readFileSync("supabase/migrations/808_area_copies.sql", "utf8");
  for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  await pg.exec("grant select on all tables in schema public to service_role;grant all on profiles,professionals,reviews,notifications to service_role;grant execute on all functions in schema public to service_role;");
  // The listings only have the columns that 810 copies: their real tables are in guardados-d1.test.mjs.
  for (const [t, key] of [["dir_listings", "id"], ["dir_listing_saves", "listing_id,profile_id"]]) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)},primary key(${key}))`); await pg.exec("grant select on dir_listings,dir_listing_saves to service_role");
  await pg.exec(other); for (const f of ["809_review_copies", "810_saved_copies", "812_place_copies", "813_business_copies"]) await pg.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  await pg.exec("alter table notifications drop constraint notifications_type_check"); // the kinds of notice are of other migrations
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
  return { from, auth: { admin: { getUserById: async () => ({ data: { user: null } }) } }, storage: { from: () => ({}) }, rpc: async (name, a = {}) => {
    asked.push(name);
    const keys = Object.keys(a);
    try { return { data: (await one(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}${SQL_JSON.has(k) && !name.startsWith("area_sync") ? "::jsonb" : ""}`)}) j`, keys.map((k) => a[k]))).j, error: null }; } catch (e) { return wrong(e); }
  } };
}
const rpc = async (name, a) => { const r = await client().rpc(name, a); if (r.error) throw new Error(r.error.message); return r.data; };

// ── The part of D1 that the copy uses ──
function d1(files = ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0007_queues", "0008_contacts"]) {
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
const state = (k, area = "contactos") => globalThis.__d1.sql.prepare("select v from copy_state where area=? and k=?").get(area, k)?.v;
const setState = (k, v, area = "contactos") => globalThis.__d1.sql.prepare("update copy_state set v=? where area=? and k=?").run(String(v), area, k);

// ── What people wrote and reserved ──
const CR = (ms = 0) => new Date(Date.now() - 6 * 3_600_000 + ms).toISOString(), DAY = 86_400_000, TODAY = CR().slice(0, 10), SOON = CR(2 * DAY).slice(0, 10), PAST = CR(-3 * DAY).slice(0, 10), FAR = CR(60 * DAY).slice(0, 10);
const HASH = "a".repeat(64), hash = (n) => String(n).padStart(64, "0"), [T1, T2, T3, T4, T5, R1, R2, R3, R4, R5, R6, REVIEW] = [501, 502, 503, 504, 505, 601, 602, 603, 604, 605, 606, 301].map(uid);
const place = (n, slug, extra = {}) => { const p = { id: uid(n), slug, name: `Lugar "${n}"`, vertical_id: "restaurant", status: "published", claim_status: "claimed", admin_area_1: "Alajuela", admin_area_2: "Grecia", lat: 10.07 + (n - 100) / 50, lng: -84.31, ...extra }; const e = Object.entries(p).filter(([, v]) => v !== null); return `insert into dir_places(${e.map(([k]) => k)}) values(${e.map(([, v]) => `'${v}'`)})`; };
const manager = (n, where, who, status = "active") => `insert into dir_place_managers(id,place_id,user_id,role,granted_by,status,revoked_at,revoke_reason) values('${uid(n)}','${uid(where)}','${who}','manager','${ADMIN}','${status}',${status === "active" ? "null,null" : "now(),'left'"})`;
const SLOTS = JSON.stringify([0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => [{ weekday, time: "00:00", capacity: 4 }, { weekday, time: "23:45", capacity: 10 }, { weekday, time: "12:30", capacity: 6 }]));
const reservation = (id, x) => { const r = { id, place_id: PLACE, kind: "booking", reference: `REF${id.slice(-3)}`, day: SOON, slot_time: "12:30", party_size: 2, name: "Ana Ñ", phone: "8888-1111", customer_id: ANA, status: "pending", access_hash: hash(Number(id.slice(-3))), created_at: "2026-05-01 10:00:00.123456+00", ...x }; const e = Object.entries(r).filter(([, v]) => v !== null); return `insert into dir_reservations(${e.map(([k]) => k)}) values(${e.map(([, v]) => `'${v}'`)})`; };
const SEED = `insert into profiles(id,full_name,role) values('${ANA}','Ana María Solano','client'),('${LUIS}','Luis','client'),('${MARTA}','Marta','client'),('${EVA}','  ','client'),('${SARA}',null,'client'),('${ADMIN}','Equipo','admin');insert into auth.users select id from profiles;
${[place(101, "soda-uno"), place(102, "cafe-dos", { vertical_id: "cafe_bar" }), place(103, "soda-tres", { locality: "Centro" }), place(104, "farmacia", { vertical_id: "pharmacy" }), place(105, "oculto", { status: "hidden" }), place(106, "sin-dueno", { claim_status: "unclaimed" }), place(107, "sin-mapa", { lat: null, lng: null }), place(108, "otra-provincia", { admin_area_1: "Cartago" }), place(109, "de-ana"), place(110, "arbol", { name: "Arbol", lat: 10.13 }), place(111, "zeta", { name: "Zeta", lat: 10.13 })].join(";")};
${[manager(401, 101, LUIS), manager(402, 101, MARTA, "revoked"), manager(403, 102, SARA), manager(404, 103, LUIS), manager(405, 104, SARA), manager(406, 105, LUIS), manager(407, 107, SARA), manager(408, 108, SARA), manager(409, 109, ANA), manager(410, 110, SARA), manager(411, 111, SARA)].join(";")};
insert into dir_place_media(id,place_id,kind,url,origin,status,sort,created_at,source_id) values('${uid(701)}','${PLACE}','logo','https://img.test/viejo.png','seed','active',1,'2026-05-01','owner'),('${uid(702)}','${PLACE}','logo','https://img.test/nuevo.png','seed','active',0,'2026-05-02','owner'),('${uid(703)}','${uid(103)}','logo','https://img.test/quitado.png','seed','removed',0,'2026-05-02','owner');
insert into dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment,moderation_status) values('${REVIEW}','${PLACE}','${EVA}','Eva',4,'Muy buen lugar para comer','published');
insert into dir_place_threads(id,place_id,customer_id,kind,subject,request_group,created_by,last_message_at,customer_read_at,business_read_at) values('${T1}','${PLACE}','${ANA}','message',null,null,'customer','2026-05-01 10:00:00.5+00','2026-05-01 10:00:00.5+00',null),
 ('${T2}','${uid(103)}','${ANA}','quote','Pintar la sala','${uid(801)}','customer','2026-05-02 10:00:00+00','2026-05-01 10:00:00+00','2026-05-02 10:00:01+00'),('${T3}','${PLACE}','${EVA}','message','Hola',null,'customer','2026-05-03 10:00:00+00',now(),'2026-05-01 10:00:00+00'),
 ('${T4}','${uid(105)}','${SARA}','message',null,null,'customer','2026-05-04 10:00:00+00',null,null),('${T5}','${uid(109)}','${LUIS}','message',null,null,'customer','2026-05-05 10:00:00+00',null,null);
insert into dir_place_thread_messages(thread_id,action_id,sender,author_id,body,created_at) values('${T1}','${uid(811)}','customer','${ANA}','Primer mensaje guardado','2026-05-01 09:00:00+00'),('${T1}','${uid(812)}','customer','${ANA}','¿Tienen "parqueo"? 🙂','2026-05-01 10:00:00.5+00'),('${T2}','${uid(813)}','business','${LUIS}','Con gusto','2026-05-02 10:00:00+00'),
 ('${T3}','${uid(814)}','customer','${EVA}','Una consulta','2026-05-03 10:00:00+00'),('${T4}','${uid(815)}','customer','${SARA}','Hola','2026-05-04 10:00:00+00');
insert into dir_reservation_settings(place_id,enabled,waitlist_enabled,party_max,horizon_days,min_notice_minutes,slots,revision,updated_by) values('${PLACE}',true,true,8,30,60,'${SLOTS}',3,'${LUIS}'),('${uid(103)}',false,false,4,10,0,'[]',1,'${LUIS}');
${[reservation(R1, {}), reservation(R2, { status: "confirmed", customer_id: null, visitor_hash: hash(77), name: "Invitado", phone: null, email: "invitado@correo.test", note: "Silla de bebé", party_size: 3, created_at: "2026-05-01 10:00:00.12+00" }), reservation(R3, { status: "cancelled", party_size: 5, created_at: "2026-04-30" }), reservation(R4, { day: PAST, status: "confirmed", slot_time: "23:45" }),
    reservation(R5, { kind: "waitlist", slot_time: null, day: TODAY, status: "waiting", customer_id: EVA, name: "Eva", created_at: "2026-05-01 10:00:00+00" }), reservation(R6, { kind: "waitlist", slot_time: null, day: TODAY, status: "waiting", created_at: "2026-05-01 10:00:00.5+00" }), reservation(uid(607), { access_hash: null, day: SOON, slot_time: "23:45" })].join(";")}`;
const jar = () => { const m = new Map(); return { set: (k, v) => m.set(k, v), has: (k) => m.has(k), get: (k) => (m.has(k) ? { name: k, value: m.get(k) } : undefined), getAll: () => [...m].map(([name, value]) => ({ name, value })) }; };
const KEYS = AREAS.map((a) => app.AREAS[a].sync).concat("CONTACTS_D1_READ", "BUSINESS_D1_READ"), EVERY = app.AREA_NAMES.flatMap((a) => [app.AREAS[a].sync, app.AREAS[a].read]);
const start = async (dir) => { await pg?.close(); pg = new PGlite({ loadDataDir: dir }); await pg.exec("set timezone='UTC'"); await pg.exec(`set session_replication_role=replica;${SEED};set session_replication_role=origin`); await pg.exec("set role service_role"); };
beforeEach(async () => {
  EVERY.forEach((k) => delete process.env[k]); await start(base.after);
  asked = []; Object.assign(globalThis, { __d1: d1(), __db: client(), __user: null, __member: null, __page: null, __jar: jar(), __renewed: [] });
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
const plain = (x) => JSON.parse(JSON.stringify(x ?? null)), params = (slug) => ({ params: Promise.resolve({ slug }) }), as = (id) => { globalThis.__user = id ? { id, email: "x@correo.test" } : null; };
const post = (body) => new Request("https://site.test/x", { method: "POST", headers: { "content-type": "application/json", origin: "https://site.test" }, body: JSON.stringify(body) }), get = (query = "") => new Request(`https://site.test/x?${query}`);
const ok = async (r, status = 200) => { assert.equal(r.status, status, await r.clone().text()); return r.json(); };
let actions = 0; const act = () => uid(900_000 + ++actions);
const sorted = (l) => l.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();
const rowsIn = async (t) => (await pg.query(`select jsonb_build_object(${Object.keys(app.TABLES[t]).map((c) => `'${c}',${c}`)}) j from public.${t}`)).rows.map((r) => r.j);
const same = async (what = "") => { for (const t of TABLES) assert.deepEqual(sorted(rowsOf(t)), sorted(await rowsIn(t)), `${t} ${what}`); };
const FUNCTIONS = ["dir_place_threads_list", "dir_reservation_availability", "dir_reservation_owner_read", "dir_reservation_mine", "dir_place_quote_candidates"], left = () => asked.filter((x) => FUNCTIONS.includes(x) || /^dir_place_(threads|managers|media)$/.test(x));
/** The same without the copy. */
const fromDatabase = async (work) => { const kept = process.env.CONTACTS_D1_READ; delete process.env.CONTACTS_D1_READ; try { return await work(); } finally { if (kept) process.env.CONTACTS_D1_READ = kept; } };
/** What a business sees with the name or the number of somebody is only in the database: its conversations, the single inbox of whoever has one, and a day with reservations. The rest, and every count, is in the copy. */
const NAMED = ["dir_place_managers", "dir_place_media", "dir_place_threads_list", "dir_reservation_owner_read"], WITH_NAMES = async (who) => (await pg.query("select 1 from dir_place_inbox t join dir_place_managers m on m.place_id=t.place_id and m.status='active' where m.user_id=$1", [who])).rows.length > 0;
const onlyNames = async (who, what) => { const l = left(); if (await WITH_NAMES(who)) { assert.ok(l.length, what); assert.deepEqual(l.filter((x) => !NAMED.includes(x)), [], what); } else assert.deepEqual(l, [], what); };
const counted = async (who) => { as(who); asked.length = 0; await inbox("conteo=1"); await app.contarSinLeerParaElDiseno(globalThis.__db, who); assert.deepEqual(left(), [], "the counts"); };
/** Everything that a person sees of this, as their screens ask for it. */
const inbox = async (q = "") => ok(await app.inbox.GET(get(q))), dayOf = async (day = "", id = PLACE) => ok(await app.owner.GET(get(`placeId=${id}&day=${day}`))), times = async (day, slug = "soda-uno") => ok(await app.reserve.GET(get(`day=${day}`), params(slug)));
async function screens(who) {
  as(who); const all = { threads: await inbox(), tray: await inbox("bandeja=1"), badge: await inbox("conteo=1"), layout: await app.contarSinLeerParaElDiseno(globalThis.__db, who), mine: await ok(await app.mine.GET(get())), times: await times(SOON), quotes: await ok(await app.write.GET(get(), params("soda-uno"))) };
  if (who === LUIS) Object.assign(all, { of: await ok(await app.business.GET(get(`placeId=${PLACE}`))), other: await ok(await app.business.GET(get(`placeId=${uid(103)}`))), today: await dayOf(), soon: await dayOf(SOON), past: await dayOf(PAST), without: await dayOf(SOON, uid(103)), pro: await ok(await app.pro.GET(get(`placeId=${PLACE}&day=${SOON}`))) });
  return plain(all);
}

test("the lists of tables and columns are the same; devices, private links and earlier messages never leave the database", async () => {
  const listed = (await pg.query("select tbl,cols from area_sync_tables where area='contactos'")).rows; assert.deepEqual(listed.map((r) => r.tbl).sort(), [...TABLES].sort());
  for (const { tbl, cols } of listed) {
    assert.deepEqual([...cols].sort(), Object.keys(app.TABLES[tbl]).sort(), tbl); assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), [...cols].sort(), `${tbl} in D1`);
    for (const { c, d } of (await pg.query("select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name=$1 and column_name=any($2)", [tbl, cols])).rows) assert.equal(app.TABLES[tbl][c], d === "boolean" ? "bool" : d === "text" ? "text" : ["integer", "bigint", "smallint"].includes(d) ? "num" : "id", `${tbl}.${c}`);
    for (const internal of ["visitor_hash", "access_hash", "author_id", "action_id", "review_id", "updated_by", "member_id"]) assert.ok(!cols.includes(internal), `${tbl}.${internal}`);
  }
  await fill(); const everything = JSON.stringify(TABLES.map((t) => globalThis.__d1.sql.prepare(`select * from ${t}`).all())); for (const secret of ["Primer mensaje guardado", hash(77), hash(601), "Solano", "Anita", "8888-1111", "invitado@correo.test"]) assert.ok(!everything.includes(secret), secret); assert.ok(everything.includes("parqueo"));
});

test("the first load copies every row with the same content, and only a change in what is copied is noted", async () => {
  await fill(); await same(); for (const t of TABLES) assert.ok(rowsOf(t).length, t);
  const notes = async () => (await pg.query("select tbl,count(distinct k)::int n from area_sync_log where area='contactos' group by 1 order by 1")).rows.map((r) => `${r.tbl} ${r.n}`);
  // Reading again what was read, another section of a profile, and the rest of the settings are not changes here.
  await admin(`update dir_place_threads set customer_read_at=now() where id='${T3}';update profiles set is_disabled=false,role='client';update dir_reservation_settings set party_max=9`); assert.deepEqual(await notes(), []);
  await admin(`update dir_place_threads set business_read_at=now() where id='${T3}';update profiles set full_name='Anita Solano' where id='${ANA}'`); assert.deepEqual(await notes(), ["dir_place_inbox 3"]); await minute(); await same("after a name and a reading"); assert.equal(rowsOf("dir_place_inbox").find((t) => t.id === T3).business_unread, false);
  await admin(`update dir_reservations set status='confirmed',revision=2 where id='${R1}';update dir_place_thread_messages set body='Texto corregido' where thread_id='${T2}';delete from dir_place_thread_messages where action_id='${uid(812)}';update dir_reservation_settings set revision=9;delete from dir_place_threads where id='${T4}'`); await minute(); await same("after every kind of change"); assert.equal(rowsOf("dir_place_inbox").find((t) => t.id === T1).last_body, "Primer mensaje guardado");
});

test("every screen is the same with the copy; only what shows who a customer is comes from the database", async () => {
  await on();
  for (const who of [ANA, LUIS, MARTA, EVA, SARA]) { const want = await fromDatabase(() => screens(who)); asked.length = 0; assert.deepEqual(await screens(who), want, who); await onlyNames(who, who); await counted(who); }
  as(LUIS); const seen = await screens(LUIS); assert.equal(seen.badge.unread, 4); assert.equal(seen.layout, 4); assert.equal(seen.of.threads.length, 2); assert.equal(seen.tray.threads.find((t) => t.threadId === T1).placeLogo.includes("nuevo"), true); assert.equal(seen.soon.pendingUpcoming, 2); assert.equal(seen.soon.settings.revision, 3); assert.deepEqual(seen.today.items.map((r) => r.id), [R5, R6]);
  const ana = await screens(ANA); assert.deepEqual(ana.times.times, [{ time: "00:00", left: 4 }, { time: "12:30", left: 1 }, { time: "23:45", left: 8 }]); assert.equal(ana.mine.items.find((r) => r.kind === "waitlist").position, 2); assert.equal(ana.mine.items.length, 4); assert.ok(ana.quotes.candidates.length >= 3);
});

test("days, limits and what the page never asks for: the same answer, or the database", async () => {
  await on(); const db = client(), ask = async (name, a, here = true) => { const want = await db.rpc(name, a); asked.length = 0; const got = await app.readContacts(db).rpc(name, a), what = `${name} ${JSON.stringify(a)}`; assert.deepEqual(asked, here ? [] : [name], what); assert.deepEqual([plain(got.data), got.error?.code], [plain(want.data), want.error?.code], what); return got.data; };
  for (const day of [PAST, CR(-DAY).slice(0, 10), TODAY, CR(DAY).slice(0, 10), CR(30 * DAY).slice(0, 10), CR(31 * DAY).slice(0, 10), FAR]) await ask("dir_reservation_availability", { p_slug: "soda-uno", p_day: day }); assert.deepEqual(await ask("dir_reservation_availability", { p_slug: "soda-uno", p_day: FAR }), []);
  for (const p_slug of ["soda-tres", "cafe-dos", "oculto", "no-existe"]) await ask("dir_reservation_availability", { p_slug, p_day: SOON }, false); await ask("dir_reservation_availability", { p_slug: "soda-uno", p_day: "2026-02-31" }, false);
  for (const p_slug of ["soda-uno", "cafe-dos", "soda-tres", "farmacia", "sin-mapa", "otra-provincia", "sin-dueno"]) for (const p_actor of [ANA, LUIS, SARA, null]) await ask("dir_place_quote_candidates", { p_slug, p_actor }); await ask("dir_place_quote_candidates", { p_slug: "oculto", p_actor: ANA }, false);
  assert.deepEqual((await ask("dir_place_quote_candidates", { p_slug: "soda-tres", p_actor: LUIS })).slice(-1), [{ slug: "sin-mapa", name: 'Lugar "107"', area: "Grecia", distanceKm: null }]);
  for (const [day, here] of [[null, false], [SOON, false], [CR(5 * DAY).slice(0, 10), true]]) await ask("dir_reservation_owner_read", { p_actor: LUIS, p_member: LUIS, p_place: PLACE, p_day: day }, here); await ask("dir_reservation_owner_read", { p_actor: LUIS, p_member: EVA, p_place: PLACE, p_day: null }, false); await ask("dir_reservation_mine", { p_actor: MARTA });
  await admin(`update dir_reservation_settings set min_notice_minutes=1440 where place_id='${PLACE}'`); await minute(); await ask("dir_reservation_availability", { p_slug: "soda-uno", p_day: CR(DAY).slice(0, 10) });
});

test("off: the same client, the same questions as today, and the copy untouched", async () => {
  const db = client(); assert.equal(app.readContacts(db), db); process.env.CONTACTS_D1_READ = process.env.CONTACTS_D1_SYNC = "1"; assert.equal(app.readContacts(db), db, "the places are needed too"); process.env.REVIEWS_D1_SYNC = "1"; assert.equal(app.readContacts(db), db, "and the hours"); assert.equal(await app.unreadThreadsFromCopy(ANA), null); assert.equal(await app.inboxFromCopy(ANA), null); KEYS.forEach((k) => delete process.env[k]);
  as(ANA); const step = async (work, want) => { asked.length = 0; await work(); assert.deepEqual(asked, want); };
  await step(() => inbox(), ["profiles", "dir_place_threads_list"]); await step(() => app.contarSinLeerParaElDiseno(client(), ANA), ["dir_place_threads_list", "dir_place_managers", "dir_places", "dir_place_threads_list"]); await step(() => inbox(`conversacion=${T1}`), ["profiles", "dir_place_thread_read"]); await step(() => app.mine.GET(get()), ["profiles", "dir_reservation_mine"]);
  await step(() => times(SOON), ["dir_reservation_public_config", "dir_reservation_availability"]); await step(async () => ok(await app.inbox.POST(post({ actionId: act(), threadId: T1, body: "Buenas" }))), ["profiles", "professionals", "dir_place_message_reply"]); as(LUIS); await step(() => dayOf(SOON), ["profiles", "dir_reservation_owner_read"]);
  await step(async () => ok(await app.owner.POST(post({ op: "decide", input: { actionId: act(), reservationId: R1, revision: 1, action: "confirm" } }))), ["profiles", "dir_reservation_decide"]); assert.equal(globalThis.__d1.uses, 0);
});

test("incomplete, old, foreign, held back or failing, its copy or any that it reads: the database answers", async () => {
  await on(); as(ANA); const read = async () => { asked.length = 0; assert.equal((await inbox()).threads.length, 2); assert.equal((await inbox("conteo=1")).unread, 2); return left().length === 0; }; assert.equal(await read(), true);
  for (const area of ["resenas", "ficha", "contactos"]) for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000]]) { const good = state(k, area); setState(k, bad, area); assert.equal(await read(), false, `${area} ${k}`); setState(k, good, area); assert.equal(await read(), true); }
  globalThis.__d1 = { prepare: globalThis.__d1.prepare, batch: async () => { throw new Error("down"); } }; assert.equal(await read(), false); globalThis.__d1 = undefined; assert.equal(await read(), false);
});

test("a conversation: each side sees at once what the other wrote, and who has it unread", async () => {
  await on(); const both = async (what) => { asked.length = 0; const now = []; for (const who of [ANA, LUIS]) { asked.length = 0; now.push(await screens(who)); await onlyNames(who, what); await counted(who); } assert.deepEqual(now, await fromDatabase(async () => [await screens(ANA), await screens(LUIS)]), what); await same(what); return now; };
  as(ANA); const sent = await ok(await app.write.POST(post({ actionId: act(), kind: "quote", subject: "Cena de fin de año", body: "Somos doce personas", alsoSlugs: ["soda-tres"] }), params("soda-uno"))); assert.equal(sent.threads.length, 2); const id = sent.threads.find((t) => t.slug === "soda-uno").threadId, at = (who, list) => list.find((t) => t.threadId === id);
  let [ana, luis] = await both("sent"); assert.equal(at(ANA, ana.threads.threads).unread, false); assert.deepEqual([at(LUIS, luis.of.threads).unread, at(LUIS, luis.of.threads).customerName], [true, "Ana"]); assert.equal(luis.badge.unread, 6);
  as(LUIS); const opened = await inbox(`conversacion=${id}`); assert.equal(opened.side, "business"); assert.equal(opened.messages.length, 1); [, luis] = await both("opened"); assert.equal(luis.badge.unread, 5); assert.equal(luis.layout, 5);
  as(LUIS); await ok(await app.inbox.POST(post({ actionId: act(), threadId: id, body: "Con mucho gusto" }))); [ana] = await both("answered"); assert.deepEqual(at(ANA, ana.threads.threads).last, { sender: "business", body: "Con mucho gusto" }); assert.equal(at(ANA, ana.threads.threads).unread, true);
  as(LUIS); const review = await ok(await app.business.POST(post({ actionId: act(), reviewId: REVIEW, body: "Gracias por su visita" }))); await both("to the author of a review"); as(EVA); asked.length = 0; assert.equal((await inbox()).threads[0].threadId, review.threadId); assert.deepEqual(left(), []);
  as(LUIS); assert.equal((await app.business.POST(post({ actionId: act(), reviewId: REVIEW, body: "¿Me leyó?" }))).status, 409); await both("refused"); for (const a of AREAS) assert.equal(state("hold", a), "0", a);
});

test("a reservation: the seats, the list of the business and the page of the customer change at once", async () => {
  await on(); const slot = async () => (await times(SOON)).times.find((t) => t.time === "12:30").left, check = async (what) => { asked.length = 0; const now = []; for (const who of [ANA, LUIS]) { asked.length = 0; now.push(await screens(who)); await onlyNames(who, what); await counted(who); } assert.deepEqual(now, await fromDatabase(async () => [await screens(ANA), await screens(LUIS)]), what); await same(what); return now; };
  as(null); assert.equal(await slot(), 1); const id = uid(651), made = await ok(await app.reserve.POST(post({ kind: "booking", actionId: act(), reservationId: id, day: SOON, time: "12:30", partySize: 1, name: "Visita Uno", phone: "8777-1234" }), params("soda-uno"))); assert.equal(await slot(), 0);
  // The last word on the seats is of the database.
  assert.equal((await app.reserve.POST(post({ kind: "booking", actionId: act(), reservationId: uid(652), day: SOON, time: "12:30", partySize: 1, name: "Visita Dos", phone: "8777-1235" }), params("soda-uno"))).status, 409);
  let [, luis] = await check("reserved"); const one = luis.soon.items.find((r) => r.id === id); assert.deepEqual([one.name, one.phone, one.status], ["Visita Uno", "8777-1234", "pending"]); assert.ok(!JSON.stringify(luis).includes(made.accessToken));
  as(LUIS); await ok(await app.owner.POST(post({ op: "decide", input: { actionId: act(), reservationId: R1, revision: 1, action: "decline" } }))); const [ana] = await check("declined"); assert.equal(ana.mine.items.find((r) => r.reference === "REF601").status, "declined"); as(null); assert.equal(await slot(), 2);
  await ok(await app.link.POST(post({ actionId: act(), revision: 1 }), { params: Promise.resolve({ token: made.accessToken }) })); assert.equal(await slot(), 3); assert.equal((await ok(await app.link.GET(get(), { params: Promise.resolve({ token: made.accessToken }) }))).status, "cancelled");
  as(LUIS); await ok(await app.pro.POST(post({ op: "decide", input: { actionId: act(), reservationId: R5, revision: 1, action: "notify_ready" } }))); [, luis] = await check("table ready"); assert.equal((await screens(ANA)).mine.items.find((r) => r.kind === "waitlist").position, 1);
  as(EVA); await ok(await app.reserve.POST(post({ kind: "waitlist", actionId: act(), reservationId: uid(653), partySize: 2, name: "Eva", phone: "8777-1236" }), params("soda-tres")), 404); as(SARA); await ok(await app.reserve.POST(post({ kind: "waitlist", actionId: act(), reservationId: crypto.randomUUID(), partySize: 2, name: "Sara", phone: "8777-1237" }), params("soda-uno"))); await check("waiting");
  as(LUIS); await ok(await app.owner.POST(post({ op: "settings", input: { actionId: act(), placeId: PLACE, revision: 3, enabled: true, waitlistEnabled: false, partyMax: 5, horizonDays: 20, minNoticeMinutes: 0, slots: JSON.parse(SLOTS) } }))); [, luis] = await check("settings"); assert.deepEqual([luis.soon.settings.revision, luis.soon.settings.partyMax], [4, 5]);
});

test("if copying fails the database answers both sides, until the next minute", async () => {
  await on(); as(ANA); const db = globalThis.__db; globalThis.__db = { ...db, rpc: async (n, a) => (n.startsWith("area_sync") ? { data: null, error: { message: "timeout" } } : db.rpc(n, a)) };
  await ok(await app.inbox.POST(post({ actionId: act(), threadId: T1, body: "¿Sigue ahí?" }))); globalThis.__db = db; const read = async () => { as(ANA); asked.length = 0; assert.equal((await inbox()).threads[0].last.body, "¿Sigue ahí?"); return asked.includes("dir_place_threads_list"); }; assert.equal(await read(), true);
  for (const a of AREAS) setState("hold", Math.max(0, Number(state("hold", a)) - 1000), a); await minute(); assert.equal(await read(), false);
});

// ── Permissions: the copy has none of its own ──
test("nobody reads or writes a conversation or a reservation of others", async () => {
  await on(); const dump = () => JSON.stringify(TABLES.map((t) => rowsOf(t))), before = dump(), forged = `actor=${LUIS}&p_actor=${LUIS}`;
  // Without a session, or with a closed account in the pages of a business: refused before the copy is opened.
  const all = [() => app.inbox.GET(get(forged)), () => app.inbox.GET(get(`bandeja=1&${forged}`)), () => app.inbox.GET(get(`conteo=1&${forged}`)), () => app.inbox.GET(get(`conversacion=${T1}&${forged}`)), () => app.write.GET(get(forged), params("soda-uno")), () => app.mine.GET(get(forged)), () => app.inbox.POST(post({ actionId: act(), threadId: T1, body: "Ajeno" }))];
  const ofBusiness = [() => app.business.GET(get(`placeId=${PLACE}&${forged}`)), () => app.owner.GET(get(`placeId=${PLACE}&${forged}`)), () => app.business.POST(post({ actionId: act(), reviewId: REVIEW, body: "Ajeno" })), () => app.owner.POST(post({ op: "decide", input: { actionId: act(), reservationId: R1, revision: 1, action: "decline" } }))];
  const refused = async (what, status) => { globalThis.__d1.uses = 0; const r = await what(); assert.equal(r.status, status); const t = await r.text(); for (const x of ["parqueo", "invitado@correo.test", "8888-1111", "Una consulta"]) assert.ok(!t.includes(x)); };
  as(null); for (const w of [...all, ...ofBusiness]) { await refused(w, 401); assert.equal(globalThis.__d1.uses, 0); } await admin(`update profiles set is_disabled=true where id='${LUIS}'`); as(LUIS); for (const w of ofBusiness) { await refused(w, 403); assert.equal(globalThis.__d1.uses, 0); } await admin(`update profiles set is_disabled=false where id='${LUIS}'`);
  // Nor what the person wrote or asked as a customer.
  await admin(`update profiles set is_disabled=true where id='${ANA}'`); as(ANA);
  for (const read of ["", "1"]) { process.env.CONTACTS_D1_READ = read; asked.length = 0; for (const w of [() => app.mine.GET(get()), () => app.write.GET(get(), params("soda-uno")), () => app.write.POST(post({ actionId: act(), kind: "message", body: "Una consulta" }), params("soda-uno"))]) { await refused(w, 403); assert.equal(globalThis.__d1.uses, 0); } assert.deepEqual([...new Set(asked)], ["profiles"]); }
  await admin(`update profiles set is_disabled=false where id='${ANA}'`);
  // The single inbox neither: nothing is read, and nothing is marked read or written.
  for (const read of ["", "1"]) {
    process.env.CONTACTS_D1_READ = read; await admin(`update profiles set is_disabled=true where id='${LUIS}'`); as(LUIS); asked.length = 0; for (const q of ["", "bandeja=1", "conteo=1", `conversacion=${T1}`]) await refused(() => app.inbox.GET(get(q)), 403); await refused(() => app.inbox.POST(post({ actionId: act(), threadId: T1, body: "Ajeno" })), 403);
    assert.ok(!asked.some((x) => /thread_read|message_reply/.test(x))); await admin(`update profiles set is_disabled=false where id='${LUIS}'`);
  }
  // A former manager, the customer, the owner of another business and an administrator are not the business.
  for (const who of [MARTA, ANA, SARA, ADMIN]) { as(who); for (const w of ofBusiness) await refused(w, 403); }
  // The other side of another conversation: neither its text nor its count.
  for (const who of [MARTA, SARA, ADMIN]) { as(who); await refused(() => app.inbox.GET(get(`conversacion=${T1}`)), 403); await refused(() => app.inbox.POST(post({ actionId: act(), threadId: T1, body: "Ajeno" })), 403); for (const q of ["", "bandeja=1"]) assert.ok(!JSON.stringify(await inbox(q)).includes(T1)); assert.ok(!JSON.stringify(await ok(await app.mine.GET(get()))).includes("REF601")); }
  as(MARTA); assert.equal((await inbox("conteo=1")).unread, 0); assert.equal(await app.contarSinLeerParaElDiseno(client(), MARTA), 0);
  // The place of a manager who left, or that is no longer claimed, stops counting and listing.
  await minute(); assert.equal(dump(), before); await admin(`update dir_place_managers set status='revoked',revoked_at=now(),revoke_reason='left' where id='${uid(401)}'`); await minute(); as(LUIS); assert.equal((await inbox("conteo=1")).unread, await fromDatabase(async () => (await inbox("conteo=1")).unread)); assert.ok(!JSON.stringify(await inbox("bandeja=1")).includes("parqueo")); await refused(ofBusiness[0], 403); await refused(ofBusiness[1], 403);
  // A person never receives the first name of a customer, the group of a request of others, or the id of a reservation.
  as(ANA); assert.ok((await inbox()).threads.every((t) => t.customerName === null)); assert.ok(!JSON.stringify(await ok(await app.mine.GET(get()))).includes(R1));
});

test("an employee of a business is checked by the database, in Pro", async () => {
  await on(); as(LUIS); globalThis.__member = { ownerId: LUIS, memberId: EVA }; asked.length = 0; const r = await app.pro.GET(get(`placeId=${PLACE}&day=${SOON}`)); assert.equal(r.status, 403); assert.ok(asked.includes("dir_reservation_owner_read")); assert.ok(!(await r.text()).includes("8888-1111"));
});

test("an account that is deleted leaves its conversations nowhere", async () => {
  await on(); await admin(`delete from profiles where id='${ANA}'`); await app.refreshAreas(); await same(); assert.ok(!JSON.stringify(rowsOf("dir_place_inbox")).includes("parqueo")); as(ANA); for (const q of ["", "bandeja=1"]) assert.equal((await app.inbox.GET(get(q))).status, 403); as(LUIS); asked.length = 0; assert.equal((await ok(await app.business.GET(get(`placeId=${PLACE}`)))).threads.length, 1); assert.deepEqual(left(), ["dir_place_threads_list"]);
});

test("with 815, the reservations of a deleted account lose the person in the copy too, in the same action", async () => {
  await admin(readFileSync(["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/815_records_end_with_the_account.sql`).find((f) => existsSync(f)), "utf8")); await on(); const mine = () => rowsOf("dir_reservation_book").filter((r) => r.customer_id === ANA); assert.ok(mine().some((r) => r.has_link));
  await admin(`delete from profiles where id='${ANA}'`); await app.refreshAreas(); await same(); assert.ok(mine().length); for (const r of mine()) assert.equal(r.has_link, false);
  as(LUIS); asked.length = 0; const day = await dayOf(SOON); assert.ok(day.items.some((r) => r.name === "Cuenta eliminada" && r.status === "cancelled"));
});

test("only these files read the copy, and every write of these tables passes through it", async () => {
  const files = readdirSync("src", { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => [f, readFileSync(`src/${f}`, "utf8")]);
  assert.deepEqual(files.filter(([, t]) => /contacts-copy'/.test(t)).map(([f]) => f), ["lib/directory/reserva-primero.ts", "lib/directory/d1/contacts.ts"]); assert.deepEqual(files.filter(([f, t]) => (/(readArea|queryArea)\(\s*["']contactos["']/.test(t) || TABLES.some((x) => t.includes(x))) && !f.startsWith("lib/data-d1/")).map(([f]) => f), ["lib/directory/d1/contacts-copy.ts"]);
  const WRITES = /'(dir_reservation_(?:request|decide|customer_cancel|settings_mutate)|dir_waitlist_join|dir_place_(?:message_\w+|thread_read))'/, lines = files.flatMap(([, t]) => t.split("\n")).filter((l) => /rpc\(/.test(l) && WRITES.test(l)); assert.equal(lines.length, 11); for (const l of lines) assert.match(l, /writeArea\((?:'contactos'|\['ficha','contactos'\])/);
  // Nobody else changes these tables, except the deletion of an account.
  assert.deepEqual(files.filter(([, t]) => /from\(["']dir_(?:reservations|reservation_settings|place_threads|place_thread_messages)["']\)\s*\.(?:insert|update|upsert|delete)/.test(t)).map(([f]) => f), []);
});

test("with the switches on before 814 or 0008 exist, the other areas keep working and the database answers these", async () => {
  const works = async (what) => {
    KEYS.forEach((k) => { process.env[k] = "1"; }); const others = AREAS.slice(0, 3); await fill(others); await app.syncArea(globalThis.__d1, rpc, "contactos", HOST); assert.notEqual(state("complete"), "1", what); as(LUIS); asked.length = 0;
    assert.equal((await inbox("conteo=1")).unread, 4, what); assert.equal((await dayOf(SOON)).items.length, 4, what); assert.ok(asked.includes("dir_place_threads_list") && asked.includes("dir_reservation_owner_read"), what); await ok(await app.inbox.POST(post({ actionId: act(), threadId: T1, body: "Buenas" }))); assert.equal((await inbox("conteo=1")).unread, 3, what);
    for (const a of others) { assert.equal(state("hold", a), "0", `${what} ${a}`); assert.equal(state("complete", a), "1", a); } await minute(); const at = Date.now() + 1000; assert.deepEqual([...await app.quietAreas(globalThis.__d1, rpc, AREAS, HOST, () => at, false)].sort(), [...others].sort(), what);
  };
  globalThis.__d1 = d1(["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0007_queues"]); await works("without 0008"); app = await bundle(SOURCE);
  await start(base.before); globalThis.__db = client(); globalThis.__d1 = d1(); await works("without 814");
});

test("the browser roles cannot read any of this, and undoing 814 removes it and leaves the rest working", async () => {
  await on(); for (const role of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${role}`); for (const t of TABLES) await assert.rejects(pg.query(`select * from ${t}`), /permission denied/, `${role} ${t}`); await assert.rejects(pg.query("select area_sync_rows('dir_place_inbox','{}')"), /permission denied/); }
  await pg.exec("reset role;set role service_role"); for (const t of TABLES) await assert.rejects(pg.query(`delete from ${t}`), /permission denied|cannot delete/, t);
  await pg.exec("reset role"); await pg.exec(readFileSync("docs/infra/rollback/814_queue_contact_copies.sql", "utf8"));
  assert.equal(Number((await one("select (select count(*) from pg_trigger where tgname like 'area_sync_queue%')+(select count(*) from area_sync_tables where area='contactos')+(select count(*) from area_sync_state where area='contactos')+(select count(*) from pg_class where relname=any($1))+(select count(*) from pg_proc where proname in('area_sync_note_view','area_sync_note_customer')) n", [TABLES])).n), 0);
  await admin(`update profiles set full_name='Otro Nombre' where id='${ANA}'`); as(LUIS); await ok(await app.inbox.POST(post({ actionId: act(), threadId: T1, body: "Buenas" }))); assert.equal((await app.syncArea(globalThis.__d1, rpc, "ficha", HOST)).reason, undefined);
});

// ── The same action sent twice (docs/infra/envio-una-vez.md); the part of 840 for these conversations ──
const m840 = readFileSync(["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/840_message_sent_once.sql`).find((f) => existsSync(f)), "utf8");
test("the same action twice gives the same receipt; with another text, or of somebody else, it is refused", async () => {
  const count = async (sql) => Number((await pg.query(sql)).rows[0].n), all = () => count("select (select count(*) from dir_place_thread_messages)*1000+(select count(*) from dir_place_threads) n");
  for (const undone of [false, true]) {
    await admin(undone ? readFileSync("docs/infra/rollback/840_message_sent_once.sql", "utf8").replace(/drop (function|table) if exists public\.(send_direct|direct_)[^;]*;/g, "") : `begin;${m840.slice(m840.indexOf("-- Conversations with a business: as in 581"))}`);
    const quote = { actionId: act(), kind: "quote", subject: "Pintar", body: "Una sala", alsoSlugs: ["soda-tres"] }; as(EVA);
    const a = await ok(await app.write.POST(post(quote), params("soda-uno"))), saved = await all(), b = await ok(await app.write.POST(post(quote), params("soda-uno")));
    assert.equal(b.replayed, true); assert.deepEqual(b.threads.map((t) => t.threadId).sort(), a.threads.map((t) => t.threadId).sort()); assert.equal(await all(), saved);
    const reply = { actionId: act(), threadId: T1, body: "¿Sigue?" }; as(ANA); const c = await ok(await app.inbox.POST(post(reply))), after = await all(); assert.equal((await ok(await app.inbox.POST(post(reply)))).messageId, c.messageId); assert.equal(await all(), after);
    if (undone) continue;
    assert.equal((await app.inbox.POST(post({ ...reply, body: "Otra cosa" }))).status, 409);
    as(LUIS); const other = await app.inbox.POST(post({ ...reply, body: "Del negocio" })); assert.equal(other.status, 409); assert.ok(!(await other.text()).includes(c.messageId));
    as(EVA); assert.equal((await app.write.POST(post({ ...quote, body: "Otra sala" }), params("soda-uno"))).status, 409); assert.equal(await all(), after);
    const note = { actionId: act(), reviewId: REVIEW, body: "Gracias" }; as(LUIS); const d = await ok(await app.business.POST(post(note))); assert.equal((await ok(await app.business.POST(post(note)))).messageId, d.messageId); assert.equal((await app.business.POST(post({ ...note, body: "Otra" }))).status, 409);
  }
});
