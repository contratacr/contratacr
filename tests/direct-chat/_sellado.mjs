// What the tests of what is saved first in the encrypted base share (docs/infra/negocio-primero-d1.md); not a test. The real routes, engine and readers over 270 to 289, 680, 770, 808 to 816, 842,
// 955, 960, 980 and 986 on an in-memory Postgres, and the real tables of both D1 bases on SQLite, with a key made for the test. Never a hosted database.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { enLaFuente } from "./_fuente.mjs";
import { HOST, bundler, client, d1, migration, person, read, sessionOf, uid } from "./_d1-primero.mjs";

/** Ana manages 1 and 3, Luis 1 and 2; Eva is a client; Marta's account is closed. */
export const [ANA, LUIS, EVA, MARTA, ADMIN] = [1, 2, 3, 4, 7].map(uid), P = (n) => uid(100 + n);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true", PRO_ENABLED: "true" });
export const said = []; for (const k of ["error", "warn", "log"]) console[k] = (...a) => said.push(a.map(String).join(" "));
const AREAS = ["resenas", "ficha", "negocio", "preguntas", "colas", "reclamos", "contactos"], SWITCHES = ["REVIEWS", "PLACE", "BUSINESS", "QUESTIONS", "QUEUES", "CLAIMS", "CONTACTS", "NOTICES"].flatMap((a) => [`${a}_D1_SYNC`, `${a}_D1_READ`]);
export const VARS = ["BUSINESS_D1_WRITE", "CLAIMS_D1_WRITE", "RESERVATIONS_D1_WRITE", "GUEST_REVIEWS_D1_WRITE", "LISTINGS_D1_WRITE", "TEAM_D1_WRITE"];
const STUBS = {
  "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1,CONTACTO_D1:globalThis.__sealed,CONTACT_KEYS:globalThis.__keys,LIMITES:globalThis.__limits},ctx:{waitUntil(){}}});",
  "@/lib/pro/route-common": "export const proSameOrigin=()=>!globalThis.__foreign;export const proBoundedJson=(r)=>r.json();export const proBoundedForm=(r)=>r.formData();export class ProBodyError extends Error{};export const proRouteHeaders={};export const sniffImage=()=>null;export const proActor=async()=>({error:new Response('{}',{status:401})});",
  "@/lib/directory/d1": "export const renewDirectoryPage=async()=>{},renewDirectoryPlace=async(id)=>{globalThis.__renewed.push(id)},readDirectoryCopy=async()=>null,hideFromDirectoryCopy=async()=>{},directoryDatabase=async()=>null;",
  "@/lib/directory/hacienda-claim": "export const lookupJuridica=async()=>({status:'matched',officialName:'NEGOCIO DE PRUEBA SA',score:1});",
  "@/lib/session/closed": "export const refuseClosed=async(u)=>globalThis.__closed === u.id ? new Response('{}',{status:403}) : null;export const openAccount=async(u)=>({refused:await refuseClosed(u),profile:()=>globalThis.__db.from('profiles').select('full_name').eq('id',u.id).maybeSingle()});",
  "@/lib/email/send": "export const EMAIL_LOGO_DARK_MODE_STYLES='',emailLogoMarkup=()=>'',brandedEmailDocument=(o)=>o.bodyHtml;export const sendBrevoEmail=async(o)=>{(globalThis.__mail??=[]).push([o.eventKey??null,o.to,o.subject,o.html]);return{ok:true};};",
  "next-intl/server": "export const getTranslations=async()=>(k)=>k;",
  "@/lib/supabase/get-user": "export const safeGetUser=async()=>globalThis.__who;export const knownPerson=safeGetUser;",
  "next/headers": "export const cookies=async()=>({getAll:()=>[],set(k,v){if(globalThis.__cookies)globalThis.__cookies[k]=v;},delete(k){if(globalThis.__cookies)delete globalThis.__cookies[k];},has:()=>false,get:(k)=>globalThis.__cookies?.[k]&&{value:globalThis.__cookies[k]}});", "next/cache": "export const revalidateTag=()=>{},revalidatePath=()=>{},unstable_cache=(f)=>f;",
}, bundle = bundler(STUBS);
const place = (n, slug, name, more = {}) => { const r = { id: P(n), slug, name, vertical_id: "restaurant", status: "published", claim_status: "claimed", admin_area_1: "Alajuela", admin_area_2: "Grecia", phone: "8888-7777", email: `negocio${n}@correo.test`, address_line: "Calle 1", ...more }; return `insert into dir_places(${Object.keys(r)}) values(${Object.values(r).map((v) => `'${v}'`)});`; };
const manages = (k, n, who) => `insert into dir_place_managers(id,place_id,user_id,role,granted_by) values('${uid(400 + k)}','${P(n)}','${who}','manager','${ADMIN}');`;
const SEED = `insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,9) n;insert into profiles(id) select id from auth.users;update profiles set is_disabled=true where id='${MARTA}';
${place(1, "soda-uno", "Soda Uno")}${place(2, "soda-dos", "Soda Dos")}${place(3, "taller-tres", "Taller Tres")}${place(4, "libre", "Panaderia Libre", { claim_status: "unclaimed" })}${place(5, "otra-libre", "Verduleria Libre", { claim_status: "unclaimed" })}
${manages(1, 1, ANA)}${manages(2, 2, LUIS)}${manages(3, 3, ANA)}${manages(4, 1, LUIS)}`;

/** `listings`: with the vehicles and properties (310, 590, 599, 818 and 985) instead of only the tables that the others name. */
const make = async (listings) => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" }, { TABLES, WITHDRAWN_COLUMNS } = await bundle("export * from './src/lib/data-d1/tables';");
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create schema auth;create table auth.users(id uuid primary key);create table auth.mfa_factors(user_id uuid,factor_type text,status text);create function auth.uid() returns uuid language sql as 'select null::uuid';
   create table profiles(id uuid primary key references auth.users(id) on delete cascade,full_name text,email text,role text default 'client',is_disabled boolean default false);create table professionals(id uuid primary key,profile_id uuid);
   create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid,title text,message text,data jsonb,read boolean default false,created_at timestamptz default now(),type text constraint notifications_type_check check(type = ANY (ARRAY['x'::text])));
   create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);create function content_is_held(text,uuid) returns boolean language sql as 'select false';
   create function pro_entitled(p_actor uuid) returns boolean language sql as 'select true';create function pro_has_module(p_owner uuid,p_module text) returns boolean language sql as 'select true';`);
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "278", "280", "282", "283", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "582", "603", "604", "680", "720", "750", "770"]) await pg.exec(migration(n));
  const other = migration("808");
  for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  if (listings) { await pg.exec("create function pro_company_owner(uuid) returns uuid language sql as 'select $1'"); await pg.exec(read("docs/pro/sql/vehicles-catalog-local.sql")); await pg.exec(migration("310").split("-- ===== dir-listing-photos-bucket-local.sql")[0]); await pg.exec(migration("590")); await pg.exec(migration("599")); }
  else for (const [t, key] of [["dir_listings", "id"], ["dir_listing_saves", "listing_id,profile_id"]]) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)},primary key(${key}))`);
  await pg.exec("grant select on all tables in schema public to service_role;grant all on profiles,professionals,reviews,notifications to service_role;grant execute on all functions in schema public to service_role;");
  await pg.exec(other); for (const n of ["809", "810", "812", "813", "814", "816", ...listings ? ["818"] : [], "842"]) await pg.exec(migration(n));
  await pg.exec("alter table notifications drop constraint notifications_type_check"); // the kinds of notice are of other migrations
  const without = await pg.dumpDataDir("none"); await pg.exec(migration("955")); await pg.exec(migration("960")); await pg.exec(migration("980")); await pg.exec(migration("986")); if (listings) await pg.exec(migration("985")); const dir = await pg.dumpDataDir("none"); await pg.close(); return { without, dir };
}, bases = {}, baseOf = (listings) => bases[+listings] ??= make(listings);

/** `own`: what it replaces besides. `more`: what else the application of this test exports. `s.next`: what happens to the next calls of 955: `down` (nothing arrives), `lost` (it is done and the answer does not arrive), or a function, whose answer, if it gives one, is that of the database. */
export async function sealedSite(more, own, { listings = false, seed = "" } = {}) {
  const base = await baseOf(listings), areas = [...AREAS, ...listings ? ["anuncios", "inventario"] : []], switches = [...SWITCHES, ...listings ? ["LISTINGS_D1_SYNC", "LISTINGS_D1_READ"] : []];
  const s = { pg: null, asked: [], down: false, next: [] }, b = { s, app: null };
  const db = () => { const c = client(s, "admin", "profiles"); return { ...c, auth: { admin: { getUserById: async (id) => ({ data: { user: { id, email: `cuenta-${id.slice(-1)}@correo.test` } } }) } }, rpc: async (name, a) => {
    if (!name.startsWith("dir_first_apply")) return c.rpc(name, a);
    const now = s.next.shift();
    if (now === "down") { s.asked.push(name); return { data: null, error: { message: "fetch failed" } }; }
    if (typeof now === "function") { const said = await now(a); if (said) return said; }
    const r = await c.rpc(name, a); if (r.error?.code === "42883") r.error.code = "PGRST202";
    return now === "lost" ? { data: null, error: { message: "fetch failed" } } : r;
  } }; };
  b.many = async (text, args) => (await s.pg.query(text, args)).rows; b.count = async (text) => Number((await b.many(`select count(*) n from ${text}`))[0].n);
  b.admin = async (text) => { await s.pg.exec(`reset role;${text};set role service_role`); };
  const rpc = async (f, a) => { const r = await client(s, "admin").rpc(f, a); if (r.error) throw new Error(`${f} ${r.error.message}`); return r.data; };
  b.sealed = (q, ...v) => globalThis.__sealed.sql.prepare(q).all(...v).map((r) => ({ ...r })); b.waits = () => b.sealed("select * from sealed_writes order by at");
  b.set = (part, v) => globalThis.__sealed.sql.prepare("update contact_state set v=? where k=?").run(String(v), `first:${part}`); b.told = (k) => b.sealed("select v from contact_state where k=?", `first:${k}`)[0]?.v;
  b.start = async ({ sql = true, d1: withD1 = true } = {}) => {
    [...switches, ...VARS].forEach((k) => delete process.env[k]); Object.assign(s, { asked: [], down: false, next: [] }); said.length = 0;
    await s.pg?.close(); s.pg = new PGlite({ loadDataDir: sql ? base.dir : base.without }); await s.pg.exec("set timezone='UTC'"); await s.pg.exec(`set session_replication_role=replica;${SEED};${seed};set session_replication_role=origin;set role service_role`);
    Object.assign(globalThis, { __d1: d1(["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0007_queues", "0008_contacts", "0009_claims", ...listings ? ["0010_listings", "0076_listing_states"] : []]), __sealed: d1(["0001_contact","0002_more_kinds","0003_quotes", ...withD1 ? ["0004_sealed_writes", "0005_sealed_links", "0006_support_first", "0007_mail_waits", "0008_guest_reviews", "0009_listings_first", "0010_team_first"] : []], "contacto"),
      __keys: `k1:${randomBytes(32).toString("base64")}`, __db: db(), __who: null, __session: sessionOf(client(s, "session", "profiles")), __foreign: false, __closed: null, __renewed: [], __cookies: null, __mail: [] });
    b.app = await (own ? bundler({ ...STUBS, ...own }) : bundle)(`export * from './src/lib/data-d1/sync';export * as first from './src/lib/contact/first';export * as after from './src/lib/contact/after';export {runSealedWrites} from './src/lib/contact/minute';export {forgetPerson} from './src/lib/contact/door';export * as drainRoute from './src/app/api/internal/push/drain/route';
     export {shownPlaces} from './src/lib/directory/business-access';export {openClaims} from './src/lib/directory/open-claims';${more}`);
  };
  b.copies = async () => { for (const a of areas) { for (let i = 0; i < 8; i++) { const t = Date.now() + i * 60_000, r = await b.app.syncArea(globalThis.__d1, rpc, a, HOST, () => t); assert.equal(r.reason, undefined, a); if (r.complete) break; } globalThis.__d1.sql.prepare("update copy_state set v=? where area=? and k='fresh_at'").run(String(Date.now()), a); } };
  /** Copying; `vars`: the variables that save first; `parts`: their switches in the encrypted base. */
  b.on = async ({ vars = VARS, places = "1", claims = "1", reservations = "1", guests = "1", listings: own = "1", team = "1" } = {}) => {
    switches.forEach((k) => { process.env[k] = "1"; }); await b.copies();
    // The accounts are of the area of the notices, whose migrations are of another test.
    const q = globalThis.__d1.sql; q.exec("create table account_states(_k text primary key,id text,is_disabled integer)"); q.exec("insert into copy_state(area,k,v) select 'avisos',k,v from copy_state where area='resenas' on conflict do update set v=excluded.v");
    for (const r of await b.many("select id,is_disabled d from profiles")) q.prepare("insert into account_states values(?,?,?)").run(JSON.stringify([r.id]), r.id, r.d ? 1 : 0);
    vars.forEach((k) => { process.env[k] = "1"; }); b.set("places", places); b.set("claims", claims); b.set("reservations", reservations); b.set("guests", guests); b.set("listings", own); b.set("team", team); s.asked.length = 0;
  };
  b.age = () => globalThis.__sealed.sql.exec("update sealed_writes set lease=0,next_at=0");
  b.drain = () => b.app.after.drainAll(globalThis.__db);
  b.call = async (who, handler, body, { method = "POST", path = "/x", query = "", params } = {}) => {
    person(who); const r = await handler(new Request(`https://site.test${path}${query}`, { method, headers: { "content-type": "application/json", origin: "https://site.test" }, ...body ? { body: JSON.stringify(body) } : {} }), { params: Promise.resolve(params ?? {}) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  b.asked = (f) => s.asked.filter((x) => x === f).length;
  /** What the engine wrote in the logs and in what is not sealed, for the tests that look for a contact in it. */
  b.outside = () => JSON.stringify([said, b.waits().map(({ sealed: _, ...r }) => r), b.sealed("select * from contact_state"), globalThis.__d1.sql.prepare("select * from copy_state").all()]);
  return Object.assign(b, { said });
}
