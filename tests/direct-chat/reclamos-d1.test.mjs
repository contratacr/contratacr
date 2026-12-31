// Run: node --test tests/direct-chat/reclamos-d1.test.mjs
// Claims and who manages what from their private copy (docs/infra/reclamos-d1.md): the real SQL of the directory with 808 to 816 as shipped, on an
// in-memory Postgres (PGlite), the real D1 tables on SQLite, and the real routes with their checks of the person, with the switches off and on.
// Never a hosted database.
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
  "@/lib/session/gateway": `export const readingPerson=async()=>${USER};export const knownPerson=readingPerson,pageUser=readingPerson,knownSession=async()=>null;`, "@/lib/auth/session-mfa": "export const sessionClosed=async()=>Boolean(globalThis.__closed);",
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
  const file = join(mkdtempSync(join(tmpdir(), "reclamos-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react(?:\/[\w-]+)?)"/g, (_, m) => `from "${import.meta.resolve(m.startsWith("react") ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas} from './src/lib/data-d1';
 export * from './src/lib/directory/d1/claims';export * from './src/lib/directory/open-claims';export {businessPlaces,shownPlaces} from './src/lib/directory/business-access';export {businessPage} from './src/lib/directory/business-page';export {managedPlaces} from './src/lib/directory/pro-place-route';
 export * as mine from './src/app/api/negocio/route';export * as profile from './src/app/api/negocio/perfil/route';export * as tables from './src/app/api/negocio/reservas/route';export * as events from './src/app/api/negocio/lugar/route';
 export * as claim from './src/app/api/lugar/[slug]/reclamo/route';export * as send from './src/app/api/reclamos/[id]/codigo/route';export * as verify from './src/app/api/reclamos/[id]/verificar/route';export * as brandClaim from './src/app/api/marca/[slug]/reclamo/route';
 export * as staff from './src/app/api/admin/directorio/route';export * as counts from './src/app/api/admin/pending-counts/route';export * as health from './src/app/api/admin/salud/route';export {getAdminBusinessAnalytics} from './src/lib/admin/business-analytics';
 export * as brand from './src/app/api/pro/brand-info/route';export * as proTables from './src/app/api/pro/table-reservations/route';export * as proEvents from './src/app/api/pro/place-events/route';export * as hub from './src/app/api/pro/place-hub/route';`;
let app = await bundle(SOURCE);
const TABLES = app.AREAS.reclamos.tables, AREAS = ["resenas", "ficha", "negocio", "preguntas", "colas", "reclamos"];
// It moves to supabase/migrations when it is applied.
const SQL816 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/816_claim_copies.sql`).find((f) => existsSync(f));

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
  await pg.exec(other); for (const f of ["809_review_copies", "810_saved_copies", "812_place_copies", "813_business_copies", "814_queue_contact_copies"]) await pg.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  await pg.exec("alter table notifications drop constraint notifications_type_check"); // the kinds of notice are of other migrations
  const before = await pg.dumpDataDir("none"); await pg.exec(readFileSync(SQL816, "utf8")); const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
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
function d1(files = ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0007_queues", "0008_contacts", "0009_claims"]) {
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
const state = (k, area = "reclamos") => globalThis.__d1.sql.prepare("select v from copy_state where area=? and k=?").get(area, k)?.v;
const setState = (k, v, area = "reclamos") => globalThis.__d1.sql.prepare("update copy_state set v=? where area=? and k=?").run(String(v), area, k);

// ── Who claimed what and who manages what ──
const [OPEN, CODE, DONE, OTHERS, REVOKED, OLD, BC1, BC2, B1, B2, B3] = [501, 502, 503, 504, 505, 506, 521, 522, 601, 602, 603].map(uid);
const values = (table, r) => { const e = Object.entries(r).filter(([, v]) => v !== null && v !== undefined); return `insert into ${table}(${e.map(([k]) => k)}) values(${e.map(([, v]) => `'${typeof v === "object" ? JSON.stringify(v) : v}'`)})`; };
const place = (n, slug, extra = {}) => values("dir_places", { id: uid(n), slug, name: `Lugar "${n}"`, vertical_id: "restaurant", status: "published", claim_status: "claimed", admin_area_1: "Alajuela", admin_area_2: "Grecia", email: `negocio${n}@correo.test`, ...extra });
const manager = (n, where, who, status = "active", role = "manager") => values("dir_place_managers", { id: uid(n), place_id: uid(where), user_id: who, role, granted_by: ADMIN, claim_id: role === "owner" ? DONE : null, status, ...(status === "active" ? {} : { revoked_at: "2026-05-01", revoke_reason: "left" }) });
const DOCS = (id) => ({ documents: [{ kind: "municipal_license", path: `dir-claims/${id}/patente-privada.pdf` }] });
const claim = (id, where, who, x = {}) => values("dir_place_claims", { id, place_id: uid(where), claimant_id: who, method: "document_review", status: "open", evidence: DOCS(id), note: "Nota privada del reclamo", expires_at: "2030-01-01", created_at: "2026-05-01 10:00:00.123456+00", ...x });
const brand = (id, slug, name, x = {}) => values("dir_brands", { id, slug, name, status: "active", claim_status: "claimed", revision: 1, ...x });
const SEED = `insert into profiles(id,full_name,email,role) values('${ANA}','Ana','ana@correo.test','client'),('${LUIS}','Luis','luis@correo.test','client'),('${MARTA}','Marta','marta@correo.test','client'),('${EVA}','Eva','eva@correo.test','client'),('${SARA}','Sara','sara@correo.test','client'),('${ADMIN}','Equipo','equipo@correo.test','admin');insert into auth.users select id from profiles;
${[place(101, "soda-uno"), place(102, "arbol", { name: "Árbol", vertical_id: "cafe_bar" }), place(103, "borrador", { status: "draft" }), place(104, "banco", { vertical_id: "banking" }), place(105, "quitado", { status: "removed" }), place(106, "sin-dueno", { claim_status: "unclaimed" }), place(107, "en-revision", { claim_status: "claim_pending" }), place(108, "con-codigo", { claim_status: "claim_pending" }), place(109, "de-sara"), place(110, "libre", { claim_status: "unclaimed" })].join(";")};
${[manager(401, 101, LUIS, "active", "owner"), manager(402, 101, MARTA, "revoked"), manager(403, 102, LUIS), manager(404, 103, LUIS, "active", "owner"), manager(405, 104, LUIS), manager(406, 105, LUIS), manager(407, 106, LUIS), manager(408, 109, SARA, "active", "owner")].join(";")};
${[claim(OPEN, 107, ANA), claim(CODE, 108, ANA, { method: "email_domain", status: "code_sent", evidence: {}, contact_email: "secreto@negocio.test", otp_hash: "a".repeat(64), otp_expires_at: "2030-01-01", otp_sends: 1, created_at: "2026-05-02 10:00:00+00" }), claim(DONE, 101, LUIS, { status: "approved", reviewed_by: ADMIN, reviewed_at: "2026-05-01", resolved_at: "2026-05-01" }),
    claim(OTHERS, 107, EVA, { status: "rejected", decision_reason: "Motivo interno", reviewed_by: ADMIN, reviewed_at: "2026-05-01", resolved_at: "2026-05-01" }), claim(REVOKED, 106, MARTA, { status: "withdrawn", resolved_at: "2026-05-01", created_at: new Date(Date.now() - 86_400_000).toISOString() }), claim(OLD, 101, EVA, { status: "expired", resolved_at: "2026-05-01" })].join(";")};
${[brand(B1, "cadena-uno", "Cadena Uno", { wikidata: "Q42", website: "https://cadena.test", description_es: "Descripción" }), brand(B2, "arce", "Arce"), brand(B3, "unida", "Unida", { status: "merged", merged_into: B1 }), brand(uid(604), "sin-dueno", "Sin dueño", { claim_status: "unclaimed" })].join(";")};
insert into dir_field_provenance(place_id,field,source_id,observed_at,action_id,recorded_at) values('${uid(110)}','email','osm','2026-01-01','${uid(703)}','2026-01-01');
insert into dir_place_brands(place_id,brand_id,source,action_id) values('${uid(101)}','${B1}','osm','${uid(701)}'),('${uid(102)}','${B1}','osm','${uid(702)}');
${[[BC1, B1, "approved"], [BC2, uid(604), "open"]].map(([id, b, status]) => values("dir_brand_claims", { id, brand_id: b, claimant_id: status === "open" ? ANA : SARA, documents: DOCS(id).documents, note: "Nota privada de la marca", status, ...(status === "open" ? {} : { reviewed_by: ADMIN, reviewed_at: "2026-05-01" }) })).join(";")};
${[[531, B1, SARA, "active"], [532, B2, SARA, "active"], [533, B3, SARA, "active"], [534, B1, MARTA, "revoked"]].map(([n, b, who, status]) => values("dir_brand_managers", { id: uid(n), brand_id: b, user_id: who, claim_id: BC1, status, granted_by: ADMIN })).join(";")}`;
const SECRETS = ["patente-privada", "Nota privada", "secreto@negocio.test", "a".repeat(64), "Motivo interno", "correo.test"];
const jar = () => { const m = new Map(); return { set: (k, v) => m.set(k, v), has: (k) => m.has(k), get: (k) => (m.has(k) ? { name: k, value: m.get(k) } : undefined), getAll: () => [...m].map(([name, value]) => ({ name, value })) }; };
const KEYS = AREAS.map((a) => app.AREAS[a].sync).concat("CLAIMS_D1_READ"), EVERY = app.AREA_NAMES.flatMap((a) => [app.AREAS[a].sync, app.AREAS[a].read]);
const start = async (dir) => { await pg?.close(); pg = new PGlite({ loadDataDir: dir }); await pg.exec("set timezone='UTC'"); await pg.exec(`set session_replication_role=replica;${SEED};set session_replication_role=origin`); await pg.exec("set role service_role"); };
beforeEach(async () => {
  EVERY.forEach((k) => delete process.env[k]); await start(base.after); globalThis.__ccrClaimCodeOutbox = [];
  asked = []; Object.assign(globalThis, { __d1: d1(), __db: client(), __user: null, __claims: null, __member: null, __page: null, __jar: jar(), __renewed: [] });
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
const plain = (x) => JSON.parse(JSON.stringify(x ?? null)), params = (o) => ({ params: Promise.resolve(o) });
/** Who has the session, with a second step registered and passed unless `step` says otherwise. */
const as = (id, { factor = true, step = true, claimsOf = id } = {}) => {
  globalThis.__user = id ? { id, email: "x@correo.test", user_metadata: {}, factors: factor ? [{ factor_type: "totp", status: "verified" }] : [] } : null;
  globalThis.__claims = id ? { sub: claimsOf, aal: step ? "aal2" : "aal1", amr: [{ method: "password", timestamp: 1_700_000_000 }, ...(step ? [{ method: "totp", timestamp: 1_700_000_000 }] : [])] } : null;
};
const post = (body) => new Request("https://site.test/x", { method: "POST", headers: { "content-type": "application/json", origin: "https://site.test" }, body: JSON.stringify(body) }), get = (query = "") => new Request(`https://site.test/x?${query}`);
const ok = async (r, status = 200) => { assert.equal(r.status, status, await r.clone().text()); return r.json(); };
let actions = 0; const act = () => uid(900_000 + ++actions);
const sorted = (l) => l.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();
const rowsIn = async (t) => (await pg.query(`select jsonb_build_object(${Object.keys(app.TABLES[t]).map((c) => `'${c}',${c}`)}) j from public.${t}`)).rows.map((r) => r.j);
const same = async (what = "") => { for (const t of TABLES) assert.deepEqual(sorted(rowsOf(t)), sorted(await rowsIn(t)), `${t} ${what}`); };
/** What this group stops asking the database. */
const left = () => asked.filter((x) => ["dir_place_managers", "dir_places", "dir_place_claims", "dir_claim_queue", "dir_admin_brand_claim_queue", "dir_brand_manager_read"].includes(x));
const fromDatabase = async (work) => { const kept = process.env.CLAIMS_D1_READ; delete process.env.CLAIMS_D1_READ; try { return await work(); } finally { if (kept) process.env.CLAIMS_D1_READ = kept; } };
const businesses = async () => ok(await app.mine.GET(get()));
/** Every list that a person sees of this, as their screens ask for it. */
async function screens(who) {
  as(who); const pro = async (route) => ok(await app[route].GET(get()));
  return plain({ mine: await businesses(), open: await app.openClaims(client(), who), profile: await pro("profile"), tables: await pro("tables"), events: await pro("events"), page: (({ places, sections }) => ({ places, sections }))(await app.businessPage("es", "")),
    proTables: await pro("proTables"), proEvents: await pro("proEvents"), hub: await pro("hub"), brands: await pro("brand"), dining: await app.managedPlaces(client(), who, ["restaurant", "cafe_bar"]) });
}
const queue = async (q) => ok(await app.staff.GET(get(`queue=${q}`)));
/** The numbers of the panel. The other sections ask tables that this base does not have: only the ones of this group are looked at. */
const analytics = async () => { const n = []; const db = client(), counted = { ...db, from: (t) => { const q = db.from(t === "dir_place_claims" ? t : "profiles"); return t === "dir_place_claims" ? q : new Proxy(q, { get: (o, k) => (k === "then" ? (a, b) => Promise.resolve({ data: [], count: 0, error: null }).then(a, b) : () => new Proxy({}, { get: (_, x) => (x === "then" ? (a, b) => Promise.resolve({ data: [], count: 0, error: null }).then(a, b) : () => counted.from(t)) })) }); } }; n.push((await app.getAdminBusinessAnalytics("week", counted)).claims); return n[0]; };
const numbers = async () => { const h = await ok(await app.health.GET()); return { waiting: await app.claimsToReviewFromCopy(), health: (h.items ?? h.signals ?? h.checks ?? Object.values(h).find(Array.isArray)).find((x) => x.key === "dir_claims"), week: await analytics() }; };

test("the lists of tables and columns are the same; proofs, notes, e-mails and codes never leave the database, nor who claimed once it ended", async () => {
  const listed = (await pg.query("select tbl,cols from area_sync_tables where area='reclamos'")).rows; assert.deepEqual(listed.map((r) => r.tbl).sort(), [...TABLES].sort());
  for (const { tbl, cols } of listed) {
    assert.deepEqual([...cols].sort(), Object.keys(app.TABLES[tbl]).sort(), tbl); assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), [...cols].sort(), `${tbl} in D1`);
    for (const { c, d } of (await pg.query("select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name=$1 and column_name=any($2)", [tbl, cols])).rows) assert.equal(app.TABLES[tbl][c], d === "text" ? "text" : d === "integer" ? "num" : "id", `${tbl}.${c}`);
  }
  await on(); const everything = JSON.stringify(TABLES.map((t) => globalThis.__d1.sql.prepare(`select * from ${t}`).all())); for (const secret of SECRETS) assert.ok(!everything.includes(secret), secret);
  const claims = rowsOf("dir_claim_states"); assert.equal(claims.length, 6); for (const c of claims) if (![OPEN, CODE].includes(c.id)) assert.deepEqual([c.place_id, c.claimant_id, c.method, c.status], [null, null, null, null]);
  assert.deepEqual(rowsOf("dir_brand_claims_waiting").map((r) => r.id), [BC2]);
});

test("the first load copies every row with the same content, and only a change in what is copied is noted", async () => {
  await fill(); await same(); for (const t of TABLES) assert.ok(rowsOf(t).length, t);
  const notes = async () => (await pg.query("select tbl,count(distinct k)::int n from area_sync_log where area='reclamos' group by 1 order by 1")).rows.map((r) => `${r.tbl} ${r.n}`);
  await admin(`update dir_place_claims set otp_attempts=2,otp_hash='${"b".repeat(64)}' where id='${CODE}';update dir_brand_claims set note='Otra' where id='${BC2}'`); assert.deepEqual(await notes(), []);
  await admin(`update dir_place_claims set status='withdrawn',resolved_at=now(),otp_hash=null,otp_expires_at=null where id='${CODE}';update dir_brand_claims set status='approved',reviewed_by='${ADMIN}',reviewed_at=now() where id='${BC2}';update dir_brand_managers set status='revoked' where id='${uid(531)}'`);
  assert.deepEqual(await notes(), ["dir_brand_claims_waiting 1", "dir_brand_managers 1", "dir_claim_states 1"]); await admin(`update dir_brands set revision=revision+1 where status='active'`); assert.ok((await notes()).includes("dir_claimed_brands 3")); await minute(); await same("after every kind of change"); assert.deepEqual(rowsOf("dir_brand_claims_waiting"), []); assert.equal(rowsOf("dir_claim_states").find((c) => c.id === CODE).claimant_id, null);
  await admin(`delete from dir_brand_managers where id='${uid(532)}'`); await minute(); await same("after a deletion");
});

test("every list is the same with the copy, and none is asked to the database", async () => {
  await on();
  for (const who of [ANA, LUIS, MARTA, EVA, SARA]) { const want = await fromDatabase(() => screens(who)); asked.length = 0; assert.deepEqual(await screens(who), want, who); assert.deepEqual(left(), [], who); }
  const luis = await screens(LUIS); assert.deepEqual(luis.mine.places.map((p) => [p.slug, p.role, p.status]), [["arbol", "manager", "published"], ["soda-uno", "owner", "published"], ["borrador", "owner", "draft"], ["banco", "manager", "published"]]); assert.ok(luis.proEvents.places.some((p) => p.slug === "quitado")); assert.deepEqual(luis.brands.brands, []);
  const ana = await screens(ANA); assert.deepEqual(ana.open, [{ slug: "con-codigo", name: 'Lugar "108"', waitingCode: true }, { slug: "en-revision", name: 'Lugar "107"', waitingCode: false }]); assert.deepEqual(ana.mine.claims, ana.open); assert.deepEqual(ana.mine.places, []);
  const sara = await screens(SARA); assert.deepEqual(sara.brands.brands.map((b) => [b.slug, b.branches, b.wikidata]), [["arce", 0, null], ["cadena-uno", 2, "Q42"]]);
});

test("a person with more claims than the list shows: the same five, each business once", async () => {
  await admin(`reset role;drop index if exists dir_place_claims_one_open;set session_replication_role=replica;${[101, 102, 101, 103, 104, 109, 102].map((p, i) => claim(uid(540 + i), p, EVA, { created_at: `2026-06-0${i + 1}` })).join(";")};set session_replication_role=origin`); await on();
  const want = await fromDatabase(() => app.openClaims(client(), EVA)); asked.length = 0; assert.deepEqual(plain(await app.openClaims(client(), EVA)), plain(want)); assert.deepEqual(left(), []); assert.deepEqual(want.map((c) => c.slug), ["arbol", "de-sara", "banco", "borrador", "soda-uno"]);
});

test("the numbers of the panel are the same, and a queue is only asked to the database when someone waits in it", async () => {
  await on(); as(ADMIN); const now = await numbers(); assert.deepEqual([now.waiting, now.week], [1, 1]); assert.ok(!asked.includes("dir_place_claims")); const before = await fromDatabase(numbers); assert.deepEqual([now.health, now.week], [before.health, before.week]); assert.equal(now.health.count, 1);
  for (const [q, name] of [["claims", "dir_claim_queue"], ["brand_claims", "dir_admin_brand_claim_queue"]]) { asked.length = 0; const seen = await queue(q); assert.ok(asked.includes(name)); assert.equal(seen.items.length, 1); assert.ok(JSON.stringify(seen).includes("patente-privada")); assert.deepEqual(seen, await fromDatabase(() => queue(q))); }
  await ok(await app.staff.POST(post({ kind: "claim", actionId: act(), claimId: OPEN, decision: "reject", reason: "No coincide" }))); await ok(await app.staff.POST(post({ kind: "brand_claim", actionId: act(), claimId: BC2, decision: "reject", reason: "No coincide" }))); await same("after the decisions");
  for (const [q, name] of [["claims", "dir_claim_queue"], ["brand_claims", "dir_admin_brand_claim_queue"]]) { asked.length = 0; const seen = await queue(q); assert.deepEqual(seen.items, []); assert.ok(!asked.includes(name)); assert.deepEqual(seen, await fromDatabase(() => queue(q))); }
  assert.equal(await app.claimsToReviewFromCopy(), 0); as(ANA); assert.deepEqual((await businesses()).claims.map((c) => c.slug), ["con-codigo"]);
});

test("off: the same client, the same questions as today, and the copy untouched", async () => {
  const db = client(); process.env.CLAIMS_D1_READ = process.env.CLAIMS_D1_SYNC = "1"; assert.equal(app.readClaimQueues({ id: ADMIN }, db), db, "the places are needed too"); process.env.REVIEWS_D1_SYNC = "1"; assert.equal(app.readOwnBrands(db), db, "and the brands"); assert.equal(await app.placesOfManagerFromCopy(LUIS), null); KEYS.forEach((k) => delete process.env[k]);
  assert.equal(app.readClaimQueues({ id: ADMIN }, db), db); for (const work of [app.placesOfManagerFromCopy(LUIS), app.openClaimsFromCopy(ANA), app.claimsSinceFromCopy(new Date().toISOString()), app.claimsToReviewFromCopy()]) assert.equal(await work, null);
  const step = async (work, want) => { asked.length = 0; await work(); assert.deepEqual(asked, want); }, LIST = ["dir_place_managers", "dir_places"];
  as(ANA); await step(businesses, ["profiles", "dir_place_managers", "dir_place_claims", "dir_places"]); as(LUIS); await step(businesses, ["profiles", ...LIST]); await step(() => app.profile.GET(get()), ["profiles", ...LIST]); await step(() => app.businessPage("es", ""), LIST); await step(() => app.managedPlaces(db, LUIS), LIST);
  as(ADMIN); asked.length = 0; await queue("brand_claims"); assert.ok(asked.includes("dir_admin_brand_claim_queue")); as(SARA); asked.length = 0; await ok(await app.brand.GET(get())); assert.ok(asked.includes("dir_brand_manager_read"));
  as(EVA); await step(async () => ok(await app.claim.POST(post({ actionId: act(), claimId: uid(560), method: "email_listed" }), params({ slug: "libre" }))), ["profiles", "professionals", "dir_claim_open"]); assert.equal(globalThis.__d1.uses, 0);
});

test("incomplete, old, foreign, held back or failing, its copy or the one of the places: the database answers", async () => {
  await on(); as(LUIS); const read = async () => { asked.length = 0; assert.equal((await businesses()).places.length, 4); return left().length === 0; }; assert.equal(await read(), true);
  for (const area of ["resenas", "ficha", "reclamos"]) for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000]]) { const good = state(k, area); setState(k, bad, area); assert.equal(await read(), false, `${area} ${k}`); as(ADMIN); asked.length = 0; assert.equal((await queue("claims")).items.length, 1); as(LUIS); setState(k, good, area); assert.equal(await read(), true); }
  // A brand with a manager and without its claim in the copy: all of the answer is of the database.
  as(SARA); asked.length = 0; await ok(await app.brand.GET(get())); assert.deepEqual(left(), []); globalThis.__d1.sql.exec(`delete from dir_claimed_brands where id='${B2}'`); assert.equal((await ok(await app.brand.GET(get()))).brands.length, 2); assert.ok(asked.includes("dir_brand_manager_read")); as(LUIS);
  globalThis.__d1 = { prepare: globalThis.__d1.prepare, batch: async () => { throw new Error("down"); } }; assert.equal(await read(), false); globalThis.__d1 = undefined; assert.equal(await read(), false);
});

test("claiming with a code: each step is seen at once, and the business only after the right code", async () => {
  await on(); as(EVA); const id = uid(561), check = async (what) => { asked.length = 0; const now = await screens(EVA); assert.deepEqual(left(), [], what); assert.deepEqual(now, await fromDatabase(() => screens(EVA)), what); await same(what); for (const a of AREAS) assert.equal(state("hold", a), "0", `${what} ${a}`); return now; };
  await ok(await app.claim.POST(post({ actionId: act(), claimId: id, method: "email_listed" }), params({ slug: "libre" }))); let now = await check("opened"); assert.deepEqual([now.mine.claims, now.mine.places], [[{ slug: "libre", name: 'Lugar "110"', waitingCode: true }], []]);
  await ok(await app.send.POST(post({ actionId: act() , claimId: id }), params({ id }))); await check("sent"); const code = globalThis.__ccrClaimCodeOutbox.at(-1).code, wrong = code === "111111" ? "222222" : "111111"; const dump = JSON.stringify(rowsOf("dir_claim_states")); assert.ok(!dump.includes(code) && !dump.includes("negocio110"));
  const tried = await ok(await app.verify.POST(post({ actionId: act(), claimId: id, code: wrong }), params({ id }))); assert.equal(tried.verified, false); now = await check("wrong code"); assert.deepEqual(now.mine.places, []);
  assert.equal((await ok(await app.verify.POST(post({ actionId: act(), claimId: id, code }), params({ id })))).verified, true); now = await check("verified"); assert.deepEqual([now.mine.places.map((p) => [p.slug, p.role]), now.mine.claims], [[["libre", "owner"]], []]); assert.equal(rowsOf("dir_claim_states").find((c) => c.id === id).claimant_id, null);
});

test("claiming with documents, a business and a brand: the panel sees it at once, and so does whoever is approved", async () => {
  await on(); const id = uid(562), brandId = uid(563), upload = (c) => values("dir_claim_uploads", { path: DOCS(c).documents[0].path, claim_id: c, uploader_id: EVA, kind: "municipal_license", mime: "application/pdf", size: 1000, sha256: c.replaceAll("-", "").padEnd(64, "0") }); await admin(`${upload(id)};${upload(brandId)}`);
  as(EVA); await ok(await app.claim.POST(post({ actionId: act(), claimId: id, method: "document_review", ...DOCS(id) }), params({ slug: "libre" }))); await same("claimed"); assert.equal(await app.claimsToReviewFromCopy(), 2); assert.deepEqual((await businesses()).claims.map((c) => c.waitingCode), [false]);
  as(ADMIN); assert.equal((await queue("claims")).items.length, 2); await ok(await app.staff.POST(post({ kind: "claim", actionId: act(), claimId: id, decision: "approve" }))); assert.equal(await app.claimsToReviewFromCopy(), 1); as(EVA); asked.length = 0; assert.deepEqual((await businesses()).places.map((p) => p.slug), ["libre"]); assert.deepEqual(left(), []);
  await admin(`set session_replication_role=replica;update dir_brand_claims set status='rejected',decision_reason='No coincide',reviewed_by='${ADMIN}',reviewed_at=now() where id='${BC2}';set session_replication_role=origin`);
  as(EVA); await ok(await app.brandClaim.POST(post({ actionId: act(), claimId: brandId, ...DOCS(brandId) }), params({ slug: "sin-dueno" }))); assert.ok(rowsOf("dir_brand_claims_waiting").some((c) => c.id === brandId)); as(ADMIN); await ok(await app.staff.POST(post({ kind: "brand_claim", actionId: act(), claimId: brandId, decision: "approve" })));
  as(EVA); asked.length = 0; const [mine] = (await ok(await app.brand.GET(get()))).brands; assert.equal(mine.slug, "sin-dueno"); assert.deepEqual(left(), []);
  await ok(await app.brand.POST(post({ actionId: act(), brandId: mine.id, revision: mine.revision, website: "https://nuevo.test", descriptionEs: "Nueva", descriptionEn: null }))); asked.length = 0; const [after] = (await ok(await app.brand.GET(get()))).brands; assert.deepEqual([after.website, after.descriptionEs, after.revision > mine.revision], ["https://nuevo.test", "Nueva", true]); assert.deepEqual(left(), []);
  assert.deepEqual(await fromDatabase(async () => (await ok(await app.brand.GET(get()))).brands), [after]);
});

test("a write whose copy fails: nobody sees the old data", async () => {
  await on(); as(EVA); const db = globalThis.__db; globalThis.__db = { ...db, rpc: (n, a) => (n.startsWith("area_sync") ? Promise.resolve({ data: null, error: { message: "down" } }) : db.rpc(n, a)) };
  await ok(await app.claim.POST(post({ actionId: act(), claimId: uid(564), method: "email_listed" }), params({ slug: "libre" }))); assert.notEqual(state("hold"), "0"); asked.length = 0; assert.deepEqual((await businesses()).claims.map((c) => c.slug), ["libre"]); assert.ok(asked.includes("dir_place_claims"));
  globalThis.__db = db; await minute(); asked.length = 0; assert.deepEqual((await businesses()).claims.map((c) => c.slug), ["libre"]); assert.deepEqual(left(), []);
});

test("nobody receives the businesses, claims or brands of another account, whatever they send", async () => {
  await on(); const before = JSON.stringify(TABLES.map((t) => rowsOf(t))), forged = `userId=${LUIS}&p_actor=${LUIS}&actor=${LUIS}&placeId=`, lists = [() => app.mine.GET(get(forged)), () => app.profile.GET(get(forged)), () => app.tables.GET(get(forged)), () => app.events.GET(get(forged))];
  // Without a session, or with a closed account: refused before the copy is opened.
  const refused = async (work, status) => { globalThis.__d1.uses = 0; const r = await work(); assert.equal(r.status, status); assert.ok(!/soda-uno|en-revision|cadena/.test(await r.text())); assert.equal(globalThis.__d1.uses, 0); };
  as(null); for (const w of [...lists, () => app.brand.GET(get(forged)), () => app.proTables.GET(get(forged)), () => app.proEvents.GET(get(forged))]) await refused(w, 401);
  await admin(`update profiles set is_disabled=true where id='${LUIS}'`); as(LUIS); for (const w of lists) await refused(w, 403); await admin(`update profiles set is_disabled=false where id='${LUIS}'`); as(uid(77)); for (const w of lists) await refused(w, 403);
  // An ordinary person, a former manager, the owner of another business, whoever claimed the same one, and an administrator.
  for (const [who, own] of [[EVA, []], [MARTA, []], [SARA, ["de-sara"]], [ANA, []], [ADMIN, []]]) {
    as(who); for (const w of lists) { const r = await ok(await w()); assert.deepEqual(r.places.map((p) => p.slug), own, who); } const all = JSON.stringify(await screens(who)); assert.ok(!/soda-uno|arbol|borrador/.test(all), who); if (who !== ANA) assert.ok(!/en-revision|con-codigo/.test(all), who); if (who !== SARA) assert.ok(!/cadena-uno|arce/.test(all), who);
  }
  // Seeing a list gives no permission: what a claimant or a former manager saves or opens is refused by the database, also with a copy that says otherwise.
  globalThis.__d1.sql.prepare("update dir_place_managers set status='active' where user_id=?").run(MARTA); as(MARTA); assert.deepEqual((await businesses()).places.map((p) => p.slug), ["soda-uno"]);
  for (const w of [() => app.profile.GET(get(`placeId=${uid(101)}`)), () => app.profile.POST(post({ action: "contact", actionId: act(), placeId: uid(101), revision: 1, place: { phone: "2222-3333" } })), () => app.events.GET(get(`placeId=${uid(101)}`)), () => app.events.POST(post({ op: "order", input: { actionId: act(), placeId: uid(101), revision: 0, channel: "phone", value: "2222-3333" } }))]) assert.notEqual((await w()).status, 200);
  globalThis.__d1.sql.prepare("update dir_place_managers set status='revoked' where user_id=?").run(MARTA); as(EVA); assert.equal((await app.verify.POST(post({ actionId: act(), claimId: CODE, code: "123456" }), params({ id: CODE }))).status, 404); assert.equal((await app.send.POST(post({ actionId: act(), claimId: CODE }), params({ id: CODE }))).status, 404);
  assert.equal((await app.brand.POST(post({ actionId: act(), brandId: B1, revision: 1, website: null, descriptionEs: "Ajena", descriptionEn: null }))).status === 200, false);
  await minute(); assert.equal(JSON.stringify(TABLES.map((t) => rowsOf(t))), before);
});

test("no queue, number or decision for anyone but an administrator with the second step passed; the copy is not even opened", async () => {
  await on(); assert.throws(() => app.readClaimQueues(null, client()), /administrators only/); assert.throws(() => app.readClaimQueues({}, client()), /administrators only/);
  const CASES = { "without a session": [null], "a person": [EVA], "the owner of a business": [LUIS], "a former manager": [MARTA], "who claimed it": [ANA], "an administrator without the second step": [ADMIN, { step: false }], "one who never registered it": [ADMIN, { factor: false }], "with the proof of another account": [ADMIN, { claimsOf: ANA }], "an administrator whose account is closed": [ADMIN, {}, `update profiles set is_disabled=true where id='${ADMIN}'`] };
  for (const [who, [id, options, sql]] of Object.entries(CASES)) {
    if (sql) await admin(sql); as(id, options); globalThis.__d1.uses = 0;
    for (const w of [() => app.staff.GET(get("queue=claims")), () => app.staff.GET(get("queue=brand_claims")), () => app.counts.GET(), () => app.health.GET(), () => app.staff.POST(post({ kind: "claim", actionId: act(), claimId: OPEN, decision: "approve" })), () => app.staff.POST(post({ kind: "brand_claim", actionId: act(), claimId: BC2, decision: "approve" }))]) { const r = await w(); assert.equal(r.status, 403, who); assert.ok(!/patente|Lugar/.test(await r.text())); }
    assert.equal(globalThis.__d1.uses, 0, who);
  }
  assert.equal((await one(`select status from dir_place_claims where id='${OPEN}'`)).status, "open");
});

test("a manager who leaves, or a brand that is taken away, stops appearing with the next minute", async () => {
  await on(); await admin(`update dir_place_managers set status='revoked',revoked_at=now(),revoke_reason='left' where user_id='${SARA}';update dir_brand_managers set status='revoked' where user_id='${SARA}'`); await minute(); as(SARA); asked.length = 0; assert.deepEqual((await businesses()).places, []); assert.deepEqual((await ok(await app.brand.GET(get()))).brands, []); assert.deepEqual(left(), []);
});

test("when an account is deleted (815 and 817), its claims and permissions leave the copy with the next minute", async () => {
  const file = (n) => ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/${n}`).find((f) => existsSync(f)); await admin(["815_records_end_with_the_account.sql", "817_claims_end_with_the_account.sql"].map((n) => readFileSync(file(n), "utf8")).join(";"));
  await on(); const rows = rowsOf, has = (id) => TABLES.filter((t) => JSON.stringify(rows(t)).includes(id));
  assert.ok(has(ANA).length); await admin(`delete from profiles where id in('${ANA}','${SARA}')`); await minute(); for (const id of [ANA, SARA]) assert.ok(!rows("dir_claim_states").some((r) => r.claimant_id === id)); assert.ok(!rows("dir_brand_managers").some((r) => r.user_id === SARA && r.status === "active"));
  const waiting = (await pg.query("select id from dir_brand_claims where status='open' order by id")).rows.map((r) => r.id); assert.deepEqual(rows("dir_brand_claims_waiting").map((r) => r.id).sort(), waiting);
  as(LUIS); assert.ok((await businesses()).places.length, "those of another person stay");
});

test("a closed account with an open session is sent to sign in by the pages of a business", async () => {
  as(LUIS); globalThis.__closed = true; try { await assert.rejects(app.businessPage("es", "/perfil")); } finally { globalThis.__closed = false; } assert.ok((await app.businessPage("es", "/perfil")).places.length);
});

test("only these files read the copy, and every write of these tables passes through it", async () => {
  const files = readdirSync("src", { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => [f, readFileSync(`src/${f}`, "utf8")]);
  assert.deepEqual(files.filter(([, t]) => /claims-copy'/.test(t)).map(([f]) => f), ["lib/directory/d1/claims.ts"]); assert.deepEqual(files.filter(([f, t]) => (/(readArea|queryArea)\(\s*["']reclamos["']/.test(t) || TABLES.some((x) => t.includes(x))) && !f.startsWith("lib/data-d1/")).map(([f]) => f), ["lib/directory/d1/claims-copy.ts"]);
  const WRITES = /'(dir_claim_(?:open\w*|send_code|verify_code|withdraw|review)|dir_brand_claim_open|dir_place_owner_create|dir_owner_phone_verify|dir_place_self_signup|dir_place_manager_mutate)'/, lines = files.flatMap(([, t]) => t.split("\n")).filter((l) => /rpc\(/.test(l) && WRITES.test(l)); assert.equal(lines.length, 7); for (const l of lines) assert.match(l, /writeArea\((?:'reclamos'|\[[^\]]*'reclamos'\])/);
  assert.deepEqual(files.filter(([, t]) => /from\(["']dir_(?:place_claims|brand_claims|brand_managers|place_managers)["']\)\s*\.(?:insert|update|upsert|delete)/.test(t)).map(([f]) => f), []);
  // The pages that show something of the place without asking the database about the person again keep the live list.
  for (const p of ["fotos", "resenas"]) assert.match(readFileSync(`src/app/[locale]/dashboard/negocio/${p}/page.tsx`, "utf8"), new RegExp(`businessPage\\(locale,'/${p}',true\\)`));
});

test("with the switches on before 816 or 0009 exist, the other areas keep working and the database answers these", async () => {
  const works = async (what) => {
    KEYS.forEach((k) => { process.env[k] = "1"; }); const others = AREAS.slice(0, 5); await fill(others); await app.syncArea(globalThis.__d1, rpc, "reclamos", HOST); assert.notEqual(state("complete"), "1", what); as(LUIS); asked.length = 0;
    assert.equal((await businesses()).places.length, 4, what); assert.ok(asked.includes("dir_place_managers"), what); as(EVA); await ok(await app.claim.POST(post({ actionId: act(), claimId: uid(565), method: "email_listed" }), params({ slug: "libre" }))); assert.deepEqual((await businesses()).claims.map((c) => c.slug), ["libre"], what); as(ADMIN); assert.equal((await queue("claims")).items.length, 1, what);
    for (const a of others) { assert.equal(state("hold", a), "0", `${what} ${a}`); assert.equal(state("complete", a), "1", a); } await minute(); const at = Date.now() + 1000; assert.deepEqual([...await app.quietAreas(globalThis.__d1, rpc, AREAS, HOST, () => at, false)].sort(), [...others].sort(), what);
  };
  globalThis.__d1 = d1(["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0007_queues", "0008_contacts"]); await works("without 0009"); app = await bundle(SOURCE);
  await start(base.before); globalThis.__db = client(); globalThis.__d1 = d1(); globalThis.__jar = jar(); await works("without 816");
});

test("the browser roles cannot read any of this, and undoing 816 removes it and leaves the rest working", async () => {
  await on(); for (const role of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${role}`); for (const t of TABLES) await assert.rejects(pg.query(`select * from ${t}`), /permission denied/, `${role} ${t}`); await assert.rejects(pg.query("select area_sync_rows('dir_claim_states','{}')"), /permission denied/); }
  await pg.exec("reset role;set role service_role"); for (const t of ["dir_claim_states", "dir_brand_claims_waiting", "dir_claimed_brands"]) await assert.rejects(pg.query(`delete from ${t}`), /permission denied|cannot delete/, t);
  await pg.exec("reset role"); await pg.exec(readFileSync("docs/infra/rollback/816_claim_copies.sql", "utf8"));
  assert.equal(Number((await one("select (select count(*) from pg_trigger where tgname like 'area_sync_claim%')+(select count(*) from area_sync_tables where area='reclamos')+(select count(*) from area_sync_state where area='reclamos')+(select count(*) from pg_class where relname in('dir_claim_states','dir_brand_claims_waiting','dir_claimed_brands')) n")).n), 0);
  await pg.exec("set role service_role"); as(EVA); await ok(await app.claim.POST(post({ actionId: act(), claimId: uid(566), method: "email_listed" }), params({ slug: "libre" }))); assert.deepEqual((await businesses()).claims.map((c) => c.slug), ["libre"]); assert.equal((await app.syncArea(globalThis.__d1, rpc, "colas", HOST)).reason, undefined);
  await pg.exec("reset role"); await pg.exec(readFileSync("docs/infra/rollback/814_queue_contact_copies.sql", "utf8"));
});
