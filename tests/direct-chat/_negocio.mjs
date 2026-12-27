// What the tests of what whoever manages a business writes about it share (docs/infra/lo-del-dueno-primero-d1.md); not a test. The real routes and readers over 270 to 289, 581,
// 582, 603, 808 to 813, 842, 843, 904, 909 and what is tested, on an in-memory Postgres, and the real D1 tables on SQLite. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente } from "./_fuente.mjs";
import { PGlite } from "@electric-sql/pglite";
import { HOST, bundler, client, d1, migration, part, person, queue, sessionOf, sorted, uid } from "./_d1-primero.mjs";

/** Ana manages 1 to 4, Luis 5; Marta managed 1; Eva is a client. */
export const [ANA, LUIS, EVA, MARTA, ADMIN] = [1, 2, 3, 4, 7].map(uid), P = (n) => uid(100 + n);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true", PRO_ENABLED: "true" });
console.error = console.warn = console.log = () => {};
const FILES = ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0019_favorites", "0024_favorites_first", "0027_saved_lists_first", "0047_menus_first", "0051_refused_changes"];
const bundle = bundler({
  "@/lib/pro/route-common": "export const proSameOrigin=()=>!globalThis.__foreign;export const proBoundedJson=(r)=>r.json();export const proBoundedForm=(r)=>r.formData();export class ProBodyError extends Error{};export const proRouteHeaders={};export const sniffImage=()=>null;export const proActor=async()=>globalThis.__who?{user:globalThis.__who,db:globalThis.__db}:{error:new Response('{}',{status:401})};",
  "@/lib/pro/workspace-user": "export const proWorkspaceMember=async()=>globalThis.__member??null;", "@/lib/pro/api-access-module": "export const proHasModule=async()=>true;", "@/lib/pro/enabled": "export const PRO_ENABLED=true,PRO_PUBLIC_ENABLED=false;",
  "next/headers": "export const cookies=async()=>({set(){},has:()=>false,get:(k)=>globalThis.__jar?.[k]&&{value:globalThis.__jar[k]}});", "next/cache": "export const revalidateTag=()=>{},revalidatePath=()=>{},unstable_cache=(f)=>f;",
});
const place = (n, slug, vertical = "restaurant", claim = "claimed", status = "published") => `insert into dir_places(id,slug,name,vertical_id,status,claim_status) values('${P(n)}','${slug}','Lugar ${n}','${vertical}','${status}','${claim}');`;
const manages = (n, who, k, more = "") => `insert into dir_place_managers(id,place_id,user_id,role,granted_by${more && ",status,revoked_at,revoke_reason"}) values('${uid(400 + k)}','${P(n)}','${who}','manager','${ADMIN}'${more});`;
const SEED = `insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,9) n;insert into profiles(id) select id from auth.users;update profiles set role='admin' where id='${ADMIN}';
${place(1, "soda-uno")}${place(2, "soda-dos", "cafe_bar", "disputed")}${place(3, "sin-reclamar", "restaurant", "unclaimed")}${place(4, "farmacia", "pharmacy")}${place(5, "soda-luis")}
${manages(1, ANA, 1)}${manages(2, ANA, 2)}${manages(3, ANA, 3)}${manages(4, ANA, 4)}${manages(5, LUIS, 5)}${manages(1, MARTA, 6, ",'revoked',now(),'left'")}`;

/** `write`: the variable, with `also` those that it needs besides the usual ones.
 * `sql` and `d1`: the migrations that bring it; `before`: those that it needs. `part`: its switch in D1. `route`: the one of Mi negocio. `tables`: what both databases must have the same. */
export async function business({ part: name, tables, route, sql, d1: file, before = { sql: [], d1: [] }, seed = "", areas = ["resenas", "ficha"], area = "ficha", more = "", stock = [], write: WRITE = "PLACE_D1_WRITE", also: others = [] }) {
  const base = await (async () => {
    const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" }, { TABLES, WITHDRAWN_COLUMNS } = await bundle("export * from './src/lib/data-d1/tables';");
    await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
     create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';
     create table profiles(id uuid primary key references auth.users(id) on delete cascade,role text default 'client',is_disabled boolean default false,full_name text);create table professionals(id uuid primary key,profile_id uuid);
     create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);create function content_is_held(text,uuid) returns boolean language sql as 'select false';
     create function pro_entitled(p_actor uuid) returns boolean language sql as 'select true';create function pro_has_module(p_owner uuid,p_module text) returns boolean language sql as 'select true';
     create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid,type text constraint notifications_type_check check(type is null or type<>'' or type='dir_reservation_received'),title text,message text,data jsonb,read boolean default false,created_at timestamptz default now());grant select,insert on notifications to service_role;`);
    for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "280", "282", "283", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "603", "604", "720", ...stock]) await pg.exec(migration(n));
    const other = migration("808");
    for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
    for (const [t, key] of [["dir_listings", "id"], ["dir_listing_saves", "listing_id,profile_id"]]) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)},primary key(${key}));grant select,insert,update,delete on ${t} to service_role`);
    await pg.exec("grant select on profiles,professionals to service_role"); await pg.exec(other); for (const n of ["809", "810", "811", "812", "813"]) await pg.exec(migration(n));
    await pg.exec(migration("837").match(/create function public\.area_apply[\s\S]*?\nend \$\$;/)[0]); await pg.exec(migration("842")); await pg.exec(migration("843")); await pg.exec(part(migration("904"), /create or replace function public\.area_apply[\s\S]*?\nend \$\$;/));
    await pg.exec("revoke all on function area_apply(text[],jsonb,timestamptz) from public;grant execute on function area_apply(text[],jsonb,timestamptz) to service_role");
    await pg.exec(part(migration("814"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/)); for (const n of ["909", ...before.sql]) await pg.exec(migration(n));
    const without = await pg.dumpDataDir("none"); await pg.exec(migration(sql)); const dir = await pg.dumpDataDir("none"); await pg.close(); return { without, dir };
  })();
  const s = { pg: null, asked: [], down: false, slow: null }, q = queue(area), { state, set, pending, age } = q, switches = [...new Set(["REVIEWS_D1_SYNC", "PLACE_D1_SYNC", "PLACE_D1_READ", ...areas.includes("negocio") ? ["BUSINESS_D1_SYNC", "BUSINESS_D1_READ"] : [], ...areas.includes("respuestas") ? ["REVIEWS_D1_READ"] : [], ...others, WRITE])];
  const b = { s, state, set, pending, age, app: null };
  b.many = async (text, args) => (await s.pg.query(text, args)).rows; b.count = async (text) => Number((await b.many(`select count(*) n from ${text}`))[0].n);
  b.admin = async (text) => { await s.pg.exec(`reset role;${text};set role service_role`); };
  b.rpc = async (f, a) => { const r = await client(s, "admin").rpc(f, a); if (r.error) throw new Error(`${f} ${r.error.message}`); return r.data; };
  b.start = async ({ sql: withSql = true, d1: withD1 = true } = {}) => {
    switches.forEach((k) => delete process.env[k]); Object.assign(s, { down: false, slow: null, asked: [] });
    await s.pg?.close(); s.pg = new PGlite({ loadDataDir: withSql ? base.dir : base.without }); await s.pg.exec("set timezone='UTC'"); await s.pg.exec(`set session_replication_role=replica;${SEED};${seed};set session_replication_role=origin`); await s.pg.exec("set role service_role");
    Object.assign(globalThis, { __d1: d1([...FILES, ...before.d1, ...withD1 ? [file] : []]), __db: client(s, "admin", "profiles"), __who: null, __session: sessionOf(client(s, "session", "profiles")), __ctx: undefined, __foreign: false, __member: null });
    b.app = await bundle(`export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export * as first from './src/lib/data-d1/first';export * as route from './src/app/api/negocio/${route}/route';export {placeFromCopy} from './src/lib/directory/d1/place';${more}`);
  };
  const fresh = () => areas.forEach((a) => set("fresh_at", Date.now(), a));
  b.drain = () => b.app.first.drainFirst(globalThis.__d1, b.rpc, HOST, process.env);
  b.minute = async () => { await b.drain(); for (const a of areas) await b.app.syncArea(globalThis.__d1, b.rpc, a, HOST); fresh(); };
  /** Copying; `write`: with PLACE_D1_WRITE; `part`: with its switch in D1 as well. */
  b.on = async ({ write = true, part: also = write } = {}) => {
    switches.forEach((k) => { if (write || k !== WRITE) process.env[k] = "1"; });
    for (const a of areas) for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await b.app.syncArea(globalThis.__d1, b.rpc, a, HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; }
    fresh(); await b.drain(); if (write) assert.equal(state("leads"), "1"); else assert.notEqual(state("leads"), "1"); if (also) set(name, "1"); s.asked.length = 0;
  };
  const copy = (t) => sorted(globalThis.__d1.sql.prepare(`select * from ${t}`).all().map((r) => b.app.decodeRow(t, r)));
  /** Both databases the same, row by row and column by column, and nothing left to send. */
  b.same = async (message) => { for (const t of tables) assert.deepEqual(copy(t), sorted((await b.many(`select to_jsonb(t) j from public.${t} t`)).map((r) => Object.fromEntries(Object.keys(b.app.TABLES[t]).map((c) => [c, r.j[c] ?? null])))), message ?? t); assert.deepEqual(pending(), [], message ?? "pending"); };
  b.call = async (who, method, { body, query = "", headers = {}, from = "route" } = {}) => { person(who); const a = await b.app[from][method](new Request(`https://site.test/api/negocio${query}`, { method, headers: { "content-type": "application/json", ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) })); return { status: a.status, body: await a.json().catch(() => null) }; };
  b.asked = (f) => s.asked.includes(f); b.lose = () => { s.slow = { before: async () => { throw new Error("down"); } }; };
  return b;
}
