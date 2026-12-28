// Run: node --test tests/direct-chat/tableros-d1.test.mjs
// Jobs, promotions and requests from their copy (docs/infra/tableros-d1.md): the tables as their migrations make them, 808 to 814 and 820 as shipped,
// on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the application's own lists, pages, pictures of a link and routes with the
// switches off and on. Never a hosted database. The permissions of a session are imitated by the client below.
import assert from "node:assert/strict";
import { enLaFuente } from "./_fuente.mjs";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const HOST = "demo.supabase.co", uid = (n) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: "x", NEXT_PUBLIC_APP_URL: "https://site.test" });
console.error = console.warn = () => {};
const day = (n) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica" }).format(new Date(Date.now() + n * 86_400_000));

// ── The application, with its database, its session, its screens and its Worker replaced ──
const USER = "globalThis.__user";
const STUBS = {
  "@/lib/contact/no-response-server": "export const responseStanding=async()=>new Map();export const contactPaused=async()=>false;export const afterFollowupAnswer=async()=>{};export const reporterCounts=async()=>new Map();",
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "@/lib/supabase/server": "export const createClient=async()=>globalThis.__session;export const hasSupabaseServerConfig=()=>true;",
  "@/lib/supabase/get-user": `export const safeGetUser=async()=>${USER};export const knownPerson=safeGetUser;`, "@/lib/session/gateway": `export const readingPerson=async()=>${USER};export const liveSession=async()=>null;export const knownPerson=readingPerson,pageUser=readingPerson,knownSession=async()=>null;`, "@/lib/moderation/admin": `export const privateHeaders={};export const moderationAccess=async()=>globalThis.__admin?{admin:globalThis.__admin,db:globalThis.__db}:null;`,
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;export const enforceRateLimitKey=async()=>null;",
  "@/lib/edge-cache/live-or-kept": "export const liveOrKept=(_k,read)=>read();", "@/lib/direct-chat/availability": "export const contactAvailability=async()=>({}),publicationAvailability=contactAvailability;export const initialContactAvailability=async()=>({values:{}});",
  "next-intl/server": "export const getTranslations=async()=>(k)=>k;export const getLocale=async()=>globalThis.__locale??'es';", "@/lib/seo/tarjeta": "export const dibujarTarjeta=(x)=>x;",
  "@/lib/seo/tarjeta-de-ficha": "export const OG_TAMANO={};export const OG_TIPO='';export const fotoDeTarjeta=async(x)=>x??null;export const fotoEntera=async(x)=>x?{foto:x,proporcion:1}:null;", "next/navigation": "export const notFound=()=>{throw new Error('not found')};", "next/cache": "export const revalidatePath=()=>{};export const revalidateTag=()=>{};",
  "next/server": "export class NextResponse extends Response{static json(b,i){return Response.json(b,i)}static redirect(){return Object.assign(new Response(null,{status:307}),{cookies:{set(){}}})}};export class NextRequest extends Request{};export const after=()=>{};",
  "@supabase/ssr": "export const createServerClient=()=>({auth:{exchangeCodeForSession:async()=>({data:{user:globalThis.__user},error:null}),getUser:async()=>({data:{user:null}})},rpc:async()=>({data:null})});", "@/lib/session/session-copy": "export const askSupabaseAbout=async()=>true;", "@/lib/session/cerrar-en-todos": "export const cerrarEnTodos=async()=>{};",
  "@/lib/support/claim-guest-tickets": "export const claimGuestTicketsByEmail=async()=>{};", "@/lib/queries/supply": "export const getSupplyCounts=async()=>({byCategory:{},byCategoryProvince:{}});export const MIN_SUPPLY_FOR_LANDING=3;",
  "next/headers": "export const cookies=async()=>{globalThis.__looked=(globalThis.__looked??0)+1;return globalThis.__jar;};export const headers=async()=>new Headers();", "@/i18n/navigation": "export const Link='a';", "lucide-react": "export const ArrowLeft='i';",
};
// Screens, notices, statistics and audit: whatever they are asked for is a function that answers nothing.
const ANY = /^@\/(lib\/realtime\/emitir$|components\/(?!jobs\/jobs-page-content$)|hooks\/|lib\/(notifications|analytics|audit|push|email|support-notify|cache|jobs\/aviso|localized-notification|direct-chat\/(?!availability)))/;
const NOTHING = "const f=(k)=>Object.assign(async()=>null,{key:k});module.exports=Object.create(new Proxy({},{get:(_,k)=>typeof k==='string'&&k!=='__esModule'&&k!=='then'?f(k):undefined}));";
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : ANY.test(a.path) ? { path: a.path, namespace: "any" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] })); b.onLoad({ filter: /.*/, namespace: "any" }, () => ({ contents: NOTHING, loader: "js" }));
} };
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas,writeArea,queryArea} from './src/lib/data-d1';export * from './src/lib/marketplace/d1/boards';
 export {marketplacePage} from './src/lib/marketplace/feed-server';export {cargarProyectoPublico,cargarProyectosPublicos} from './src/lib/queries/proyectos-publicos';export {JobsPageContent} from './src/components/jobs/jobs-page-content';
 export * as job from './src/app/[locale]/empleos/[id]/page';export * as offer from './src/app/[locale]/promociones/[id]/page';
 export {default as jobPicture} from './src/app/[locale]/empleos/[id]/opengraph-image';export {default as offerPicture} from './src/app/[locale]/promociones/[id]/opengraph-image';export {default as requestPicture} from './src/app/[locale]/solicitudes/[id]/opengraph-image';
 export * as offers from './src/app/api/offers/route';export * as jobs from './src/app/api/jobs/posts/route';export * as requests from './src/app/api/projects/route';export * as moderation from './src/app/api/admin/moderacion/route';
 export * as request from './src/app/[locale]/solicitudes/[id]/page';export {contactFlagsFor} from './src/lib/contact-flags';export * as account from './src/app/api/account/disable/route';export {GET as signedIn} from './src/app/auth/callback/route';export {default as sitemap} from './src/app/sitemap';`;
const bundled = await build({ stdin: { contents: SOURCE, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react", "react/*"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
const folder = mkdtempSync(join(tmpdir(), "tableros-d1-")); let copies = 0;
const load = () => { const file = join(folder, `app${copies++}.mjs`); writeFileSync(file, bundled.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react(?:\/[\w-]+)?)"/g, (_, m) => `from "${import.meta.resolve(m.startsWith("react") ? m : `${m}.js`)}"`)); return import(file); };
let app = await load();
const TABLES = app.AREAS.tableros.tables, SQL934 = readFileSync("supabase/migrations/934_boards_closed_accounts.sql", "utf8"), SQL820 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/820_board_copies.sql`).find((f) => existsSync(f));

// ── Supabase: the tables of the boards as their migrations make them; those of the directory so that 808 to 814 can be applied ──
const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  const migration = (n) => readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8");
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as 'select null::uuid';create function uuid_generate_v4() returns uuid language sql as 'select gen_random_uuid()';
   create table profiles(id uuid primary key,full_name text,avatar_url text,email text,phone text,cedula text,role text default 'client',is_disabled boolean default false,disabled_reason text,disabled_at timestamptz,client_identity_status text default 'unverified');create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid,title text,message text,data jsonb,read boolean default false,created_at timestamptz default now(),type text constraint notifications_type_check check(type = ANY (ARRAY['x'::text])));
   create table professionals(id uuid primary key,profile_id uuid references profiles(id) on delete cascade,slug text,business_name text,verification_status text default 'pending',whatsapp text,call_phone text,allow_phone_call boolean default false,contact_email text,is_banned boolean default false,oculto_del_buscador boolean default false,updated_at timestamptz default '2026-12-01');create table user_blocks(blocker_id uuid,blocked_id uuid);
   create table reviews(id uuid primary key,professional_id uuid,client_id uuid,moderation_status text);create table cv_documents(id uuid primary key,tipo text);create table proposals(id uuid primary key default gen_random_uuid(),project_id uuid,professional_id uuid,status text,message text,created_at timestamptz default now());`);
  // Only the statements about these tables: the rest of each file is about others.
  const take = (n, ...res) => res.map((re) => { const m = migration(n).match(re); assert.ok(m, `${n} ${re}`); return m.join("\n"); }).join("\n");
  await pg.exec([take("011", /CREATE TABLE IF NOT EXISTS public\.projects \([\s\S]*?\n\);/), take("100", /alter table public\.projects[\s\S]*?;/), take("070", /alter table public\.projects\s+add column[\s\S]*?;/), "alter table projects add column if not exists archived_by_client boolean default false;alter table projects add column if not exists work_done_at timestamptz;alter table projects add column if not exists completed_at timestamptz;alter table projects add column if not exists accepted_professional_id uuid;",
    take("207", /alter table public\.projects[\s\S]*?;/), take("221", /alter table public\.projects[\s\S]*?;/), take("650", /alter table public\.projects\n[\s\S]*?;/),
    take("150", /create table if not exists public\.job_posts \([\s\S]*?\n\);/, /create table if not exists public\.job_applications \([\s\S]*?\n\);/), take("151", /create table if not exists public\.professional_offers \([\s\S]*?\n\);/),
    ...["153", "154", "156"].map((n) => take(n, /alter table public\.job_posts[\s\S]*?;/)), take("155", /alter table public\.professional_offers[\s\S]*?;/), take("157", /alter table public\.job_posts[\s\S]*?;/g), take("209", /alter table public\.(?:job_posts|professional_offers)[\s\S]*?;/g),
    take("660", /create or replace function public\.valid_job_screening_questions[\s\S]*?\$\$;/, /alter table public\.job_posts[^;]*;/g), take("775", /create table if not exists public\.employer_profiles \([\s\S]*?\n\);/, /alter table public\.job_posts [\s\S]*?;/g), take("261", /create table public\.moderation_holds \([\s\S]*?\n\);/, /create function public\.content_is_held[\s\S]*?\$\$;/),
    "grant all on all tables in schema public to service_role;"].join("\n"));
  for (const n of ["270", "271", "272", "273", "274", "275", "276", "277", "278", "280", "282", "283", "284", "285", "286", "287", "288", "289", "538", "540", "541", "547", "548", "581", "582", "603", "604", "680", "720", "750", "770"]) await pg.exec(migration(n));
  await pg.exec(readFileSync("docs/pro/sql/vehicles-catalog-local.sql", "utf8")); await pg.exec(migration("310").split("-- ===== dir-listing-photos-bucket-local.sql")[0]); await pg.exec(migration("590")); await pg.exec(migration("599"));
  const other = migration("808"); for (const [, t] of other.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  for (const n of ["808", "809", "810", "812", "813", "814"]) await pg.exec(migration(n));
  const before = await pg.dumpDataDir("none"); await pg.exec(readFileSync(SQL820, "utf8")); await pg.exec(migration("934")); const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

let pg, asked;
const one = async (sql, args) => (await pg.query(sql, args)).rows[0];
const admin = async (sql) => { await pg.exec(`reset role;${sql};set role service_role`); };
// ── The part of supabase-js that these pages use, with the tables that the API embeds ──
const LINK = { "job_posts professionals": ["employer_id", "id"], "professional_offers professionals": ["professional_id", "id"], "professionals profiles": ["profile_id", "id"], "job_posts employer_profiles": ["employer_profile_id", "id"], "employer_profiles profiles": ["profile_id", "id"] };
const split = (s) => { const out = []; let depth = 0, from = 0; for (let i = 0; i <= s.length; i++) { if (s[i] === "(") depth++; if (s[i] === ")") depth--; if (i === s.length || (s[i] === "," && !depth)) { out.push(s.slice(from, i).trim()); from = i + 1; } } return out.filter(Boolean); };
let alias = 0;
const json = (table, t, cols) => `jsonb_build_object('_',1)${split(cols).map((c) => {
  const m = /^(\w+)(?:!(\w+))?(?:!inner)?\((.*)\)$/s.exec(c);
  if (!m) return `||jsonb_build_object('${c}',${t}.${c})`;
  if (m[1] === "job_applications") return `||jsonb_build_object('job_applications',(select jsonb_build_array(jsonb_build_object('count',count(*))) from job_applications x where x.job_id=${t}.id))`;
  const [mine, theirs] = LINK[`${table} ${m[1]}`], a = `e${alias++}`; return `||jsonb_build_object('${m[1]}',(select ${json(m[1], a, m[3])} from ${m[1]} ${a} where ${a}.${theirs}=${t}.${mine}))`;
}).join("")}`;
const clean = (v) => (Array.isArray(v) ? v.map(clean) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== "_").map(([k, x]) => [k, clean(x)])) : v);
function client(session = false) {
  const wrong = (e) => ({ data: null, error: { message: e.message, code: e.code } });
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "id", max = null, skip = 0, single = false, write = null;
    const add = (sql, v) => { args.push(v); where.push(sql.replace("?", `$${args.length}`)); return q; }, bind = (v) => { args.push(v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v); return `$${args.length}`; };
    const q = {
      select(c) { cols = c ?? "*"; return q; }, eq: (c, v) => add(`t.${c}=?`, v), neq: (c, v) => add(`t.${c}<>?`, v), gte: (c, v) => add(`t.${c}>=?`, v), lte: (c, v) => add(`t.${c}<=?`, v), in: (c, v) => add(`t.${c}::text=any(?::text[])`, v),
      is(c) { where.push(`t.${c} is null`); return q; }, not(c) { where.push(`t.${c} is not null`); return q; }, or(s) { where.push(`(${s.split(",").map((x) => { const [c, op, ...v] = x.split("."); return op === "is" ? `t.${c} is null` : `t.${c}>='${v.join(".")}'`; }).join(" or ")})`); return q; },
      order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}`); return q; }, limit(n) { max = n; return q; }, range(a, b) { skip = a; max = b - a + 1; return q; }, maybeSingle() { single = true; return q; }, single() { single = true; return q; },
      insert(r) { write = ["insert", r]; return q; }, update(r) { write = ["update", r]; return q; }, delete() { write = ["delete"]; return q; },
      async run() {
        asked.push(`${write ? `${write[0]} ` : ""}${table}`);
        try {
          // What a session may see of these tables (150, 151, 261).
          if (session && !write && ["job_posts", "professional_offers"].includes(table)) where.push(`(t.status='published' or t.${table === "job_posts" ? "employer_id" : "professional_id"} in(select id from professionals where profile_id=${globalThis.__user ? `'${globalThis.__user.id}'` : "null"})) and not content_is_held('${table === "job_posts" ? "job" : "offer"}',t.id)`);
          const w = () => (where.length ? ` where ${where.join(" and ")}` : "");
          let sql;
          if (write?.[0] === "insert") sql = `insert into ${table} as t(${Object.keys(write[1])}) values(${Object.values(write[1]).map(bind)}) returning to_jsonb(t) j`;
          else if (write?.[0] === "update") { const set = Object.entries(write[1]).map(([c, v]) => `${c}=${bind(v)}`); sql = `update ${table} t set ${set}${w()} returning to_jsonb(t) j`; } else if (write) sql = `delete from ${table} t${w()} returning to_jsonb(t) j`;
          else sql = `select ${cols === "*" ? "to_jsonb(t)" : json(table, "t", cols)} j from ${table} t${w()}${order.length ? ` order by ${order}` : ""}${max === null ? "" : ` limit ${max} offset ${skip}`}`;
          const rows = clean((await pg.query(sql, args)).rows.map((r) => r.j)); return { data: single ? rows[0] ?? null : rows, error: null };
        } catch (e) { return wrong(e); }
      },
      then: (ok, no) => q.run().then(ok, no),
    };
    return q;
  };
  return { from, rpc: async (name, a = {}) => {
    asked.push(name); const keys = Object.keys(a);
    // The decision of the team, as 261 leaves the tables.
    if (name === "moderate_content") { await admin(a.p_kind === "professional" ? `update professionals set is_banned=${a.p_action === "hide"} where id='${a.p_id}'` : `insert into moderation_holds(target_type,target_id,previous_state,reason) values('${a.p_kind}','${a.p_id}','{}','motivo');update ${{ job: "job_posts", offer: "professional_offers" }[a.p_kind]} set status='paused' where id='${a.p_id}'`); return { data: {}, error: null }; }
    try { return { data: (await one(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}`)}) j`, keys.map((k) => a[k]))).j, error: null }; } catch (e) { return wrong(e); }
  } };
}
const rpc = async (name, a) => { const r = await client().rpc(name, a); if (r.error) throw new Error(r.error.message); return r.data; };

// ── The part of D1 that the copy uses ──
const FILES = readdirSync("cloudflare/d1/datos/migrations").filter((f) => f.endsWith(".sql")).sort();
function d1(files = FILES) {
  const sql = new DatabaseSync(":memory:"); for (const f of files) sql.exec(readFileSync(`cloudflare/d1/datos/migrations/${f}`, "utf8"));
  const prepare = (text, values = []) => ({
    bind: (...v) => prepare(text, v), now: () => (/^\s*(select|with)/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  const db = { sql, uses: 0, prepare: (t) => { db.uses++; return prepare(t); }, batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const rowsOf = (table) => globalThis.__d1.sql.prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));
const state = (k) => globalThis.__d1.sql.prepare("select v from copy_state where area='tableros' and k=?").get(k)?.v;
const setState = (k, v) => globalThis.__d1.sql.prepare("update copy_state set v=? where area='tableros' and k=?").run(String(v), k);

// ── The data: accounts 1 to 9, professionals 11 to 15, the client who hires 21, jobs 1xx, promotions 2xx, requests 3xx ──
const [VISITOR, PRO, FIRM, BANNED, DISABLED, CLIENT, NAMELESS] = [1, 2, 3, 4, 5, 6, 7].map(uid), [P_PRO, P_FIRM, P_BANNED, P_DISABLED] = [11, 12, 13, 14].map(uid), HIRES = uid(21);
const text = (v) => (v === null ? "null" : typeof v === "number" || typeof v === "boolean" ? String(v) : `'${String(v).replaceAll("'", "''")}'`);
const insert = (t, r) => `insert into ${t}(${Object.keys(r)}) values(${Object.values(r).map(text)})`;
const LONG = "Descripción del trabajo con más de treinta letras, \"comillas\" y ñ 🙂";
const ago = (hours, extra = "") => new Date(Date.now() - hours * 3_600_000).toISOString().replace("Z", `${extra}Z`);
const job = (n, r = {}) => insert("job_posts", { id: uid(n), employer_id: P_PRO, title: `Empleo ${n}`, description: LONG, employment_type: "full_time", workplace_type: "onsite", location_label: "Escazú, San José", created_at: ago(n - 100, "123"), ...r });
const offer = (n, r = {}) => insert("professional_offers", { id: uid(n), professional_id: P_PRO, title: `Promoción ${n}`, description: LONG, location_label: "Heredia", price_now: 1000 * n, created_at: ago(n - 200), ...r });
const request = (n, r = {}) => insert("projects", { id: uid(n), client_id: CLIENT, title: `Solicitud ${n}`, description: LONG, category_id: "plomeria", provincia_id: "sj", canton_id: "sj-escazu", client_name_snapshot: "Nombre Viejo", client_email_snapshot: "correo@privado.test", client_phone_snapshot: "8111-0006", budget_max: 777123, created_at: ago(n - 300), ...r });
const SHOWN = { board_jobs: [101, 102, 103, 104, 105, 106, 112, 113], board_offers: [201, 202, 203, 204, 211], board_requests: [301, 302, 303, 304] };
const SEED = [
  ...[[VISITOR, "Vera Mira"], [PRO, "José Ñáñez Peña"], [FIRM, "Fabián Firma"], [BANNED, "Bruno Bloqueado"], [DISABLED, "Dina Otra"], [CLIENT, "Clara Cliente"], [NAMELESS, ""]].map(([id, full_name, off = false]) => insert("profiles", { id, full_name, email: `${id.slice(6, 8)}@privado.test`, phone: `8444-00${id.slice(6, 8)}`, cedula: "1-1111-1111", is_disabled: off, avatar_url: id === PRO ? "https://fotos.test/pro.webp" : null, client_identity_status: id === CLIENT ? "verified" : "unverified" })),
  insert("professionals", { id: P_PRO, profile_id: PRO, slug: "jose", business_name: null, verification_status: "verified", whatsapp: "8111-0001", call_phone: "8111-0002", allow_phone_call: true, contact_email: "pro@privado.test" }), insert("professionals", { id: P_FIRM, profile_id: FIRM, slug: "firma", business_name: "Construcción Ágil S.A.", whatsapp: " ", call_phone: "8111-0003" }),
  insert("professionals", { id: P_BANNED, profile_id: BANNED, slug: "bruno", whatsapp: "8111-0004", is_banned: true }), insert("professionals", { id: P_DISABLED, profile_id: DISABLED, slug: "dina", whatsapp: "8111-0005" }), insert("employer_profiles", { id: HIRES, profile_id: CLIENT, display_name: "Panadería Clara", whatsapp: "8111-0007" }),
  // Shown: hidden salary, dollars, remote without place, last day today, a client who hires, another professional, the same moment twice.
  job(101, { title: "Electricista con ñandú", salary_min: 500000, salary_max: 800123, show_salary: false, service_category_id: "electricidad", contact_whatsapp: "8222-0001", requirements: '{"Licencia B1","Inglés, básico"}', screening_questions: '[{"id":"a","tipo":"si_no","texto":"¿Tiene licencia?","obligatoria":true}]' }),
  job(102, { employer_id: P_FIRM, title: "Diseñadora gráfica", workplace_type: "remote", location_label: null, currency: "USD", salary_min: 1200, employment_type: "contract", experience_level: "two_plus" }), job(103, { application_deadline: day(0), workplace_type: "hybrid", location_label: "Limón", employment_type: "part_time" }), job(104, { employer_id: null, employer_profile_id: HIRES, title: "Panadero", contact_whatsapp: "8222-0002", approved_at: ago(1), review_note: "Nota del equipo" }),
  job(105, { employer_id: P_DISABLED, application_deadline: day(30) }), job(106, { salary_min: 300000, salary_max: 300000, created_at: ago(24 * 40) }), job(112, { created_at: "2026-12-01T10:00:00.5Z" }), job(113, { created_at: "2026-12-01T10:00:00.500100Z" }),
  // Not shown: past its last day, draft, paused, closed, waiting for approval, of a blocked account.
  job(107, { application_deadline: day(-1) }), job(108, { status: "draft" }), job(109, { status: "closed" }), job(110, { employer_id: null, employer_profile_id: HIRES, status: "pending_review", title: "Empleo por aprobar" }), job(111, { employer_id: P_BANNED }),
  offer(201, { title: "Pintura económica", service_label: "Pintura", service_category_id: "pintura", price_now: 9000, price_before: 10000, contact_whatsapp: "8222-0003", image_urls: "{https://fotos.test/1.webp}" }), offer(202, { professional_id: P_FIRM, price_now: null, valid_until: day(0), offer_type: "package", location_label: null }), offer(203, { price_now: 50, price_before: 200, currency: "USD", valid_until: day(9), offer_type: "product", quantity_available: 0 }), offer(204, { professional_id: P_DISABLED }), offer(211, { title: "Título mal codificado: jardiner\u00c3\u00ada" }),
  offer(205, { valid_until: day(-1) }), offer(206, { status: "draft" }), offer(207, { status: "paused" }), offer(208, { status: "sold_out" }), offer(209, { professional_id: P_BANNED }),
  request(301, { title: "Fuga de agua", contact_mode: "proposals", guided_answers: '{"tipo":"fuga"}', allow_phone_contact: true }), request(302, { client_id: NAMELESS, provincia_id: null, canton_id: null, category_id: null }), request(303, { client_id: VISITOR, canton_id: null }), request(304, { client_id: DISABLED, category_id: "electricidad" }),
  request(305, { status: "cancelled" }), request(306, { allow_direct_contact: false }), request(307, { target_professional_id: P_PRO, title: "Solicitud privada" }), request(308, { status: "in_progress" }),
  insert("job_applications", { job_id: uid(101), applicant_id: VISITOR, cover_letter: "Carta privada de quien se postula", phone: "8333-0001" }), insert("proposals", { project_id: uid(301), professional_id: P_PRO, status: "pending", message: "Propuesta privada" }),
].join(";");
const NEVER = ["privado.test", "8444-00", "8111-000", "8222-000", "8333-000", "1-1111-1111", "500000", "800123", "777123", "Carta privada", "Propuesta privada", "Nota del equipo", "Empleo por aprobar", "Solicitud privada", "Bruno Bloqueado", ...[107, 108, 109, 110, 111, 205, 206, 207, 208, 209, 305, 306, 307, 308].map(uid)];
const jar = () => { const m = new Map(); return { set: (k, v) => m.set(k, v), has: (k) => m.has(k), get: (k) => (m.has(k) ? { value: m.get(k) } : undefined) }; };
const start = async (dir) => { await pg?.close(); pg = new PGlite({ loadDataDir: dir }); await pg.exec("set timezone='UTC'"); await pg.exec(`set session_replication_role=replica;${SEED};set session_replication_role=origin`); await pg.exec("set role service_role"); };
beforeEach(async () => {
  for (const k of ["BOARDS_D1_SYNC", "BOARDS_D1_READ"]) delete process.env[k];
  await start(base.after); asked = []; Object.assign(globalThis, { __d1: d1(), __db: client(), __session: client(true), __user: null, __admin: null, __jar: jar(), __locale: "es", __looked: 0 });
  app = await load(); // a failure makes the copy rest: every test starts without that memory
});
after(() => pg?.close());
const run = (now = Date.now) => app.syncArea(globalThis.__d1, rpc, "tableros", HOST, now);
async function on() {
  process.env.BOARDS_D1_SYNC = "1";
  for (let i = 0; i < 8 && state("complete") !== "1"; i++) { const t = Date.now() + i * 60_000; assert.equal((await run(() => t)).reason, undefined); }
  assert.equal(state("complete"), "1"); setState("fresh_at", Date.now()); process.env.BOARDS_D1_READ = "1"; asked.length = 0;
}
const fromDatabase = async (work) => { const kept = process.env.BOARDS_D1_READ; delete process.env.BOARDS_D1_READ; try { return await work(); } finally { if (kept) process.env.BOARDS_D1_READ = kept; } };
/** What a screen receives, without the functions and the marks of React. */
const plain = (x) => JSON.parse(JSON.stringify(x, (k, v) => (k.startsWith("_") || k === "copied" || k === "resolvedAt" || k === "asOf" ? undefined : v)) ?? "null");
const page = async (work) => { try { return plain(await work()); } catch (e) { if (e.message === "not found") return "not found"; throw e; } };
const params = (id, locale = "es") => ({ params: Promise.resolve({ id, locale }) });
/** The page of a job, with the screen that it draws inside. */
const jobPage = (id) => page(async () => { const tree = await app.job.default(params(id)), kids = [tree?.props?.children].flat(), inner = kids.find((c) => c?.type === app.JobsPageContent); return [tree, inner && await app.JobsPageContent(inner.props)]; });
const FILTERS = {
  empleos: [{}, { q: "ñandu" }, { q: "ñandú" }, { q: "DISEÑADORA" }, { q: "ágil" }, { q: "licencia" }, { location: "san josé" }, { location: "Limón" }, { categoria: "electricidad" }, { published: "1" }, { published: "30" }, { workplace: "remote" }, { employment: "part_time" }, { experience: "any" }, { experience: "two_plus" }, { q: "nada de esto" }],
  promociones: [{}, { q: "económica" }, { q: "jardinería" }, { q: "agil" }, { q: "Ágil" }, { tipo: "package" }, { descuento: "1" }, { orden: "descuento" }, { orden: "vence" }, { categoria: "pintura" }, { location: "heredia", published: "7" }],
  proyectos: [{}, { q: "fuga" }, { q: "plomería" }, { location: "Escazú" }, { categoria: "electricidad" }, { published: "1" }],
};
const lists = async (viewer) => { const out = {}; for (const [section, all] of Object.entries(FILTERS)) for (const f of all) for (const locale of f.q || Object.keys(f).length > 1 ? ["es"] : ["es", "en"]) out[`${section} ${locale} ${JSON.stringify(f)}`] = plain(await app.marketplacePage(section, f, viewer, locale, { selectedId: section === "empleos" ? uid(101) : section === "promociones" ? uid(203) : null })); return out; };
const JOBS = [101, 102, 103, 104, 105, 107, 108, 109, 110, 111, 199], OFFERS = [201, 202, 203, 204, 205, 206, 207, 209, 211, 299], REQUESTS = [301, 302, 303, 304, 305, 306, 307, 308, 399];
/** Every page, every head and every picture of a link, by the whole id and by the short one. */
async function pages(viewer) {
  globalThis.__user = viewer ? { id: viewer } : null; const out = {};
  for (const n of JOBS) for (const id of [uid(n), uid(n).slice(0, 8)]) out[`job ${id}`] = [await jobPage(id), plain(await app.job.generateMetadata(params(id, "en"))), plain(await app.jobPicture(params(id)))];
  for (const n of OFFERS) for (const id of [uid(n), `titulo-${uid(n).slice(0, 8)}`]) out[`offer ${id}`] = [await page(() => app.offer.default(params(id))), plain(await app.offer.generateMetadata(params(id))), plain(await app.offerPicture(params(id)))];
  for (const n of REQUESTS) for (const id of [uid(n), uid(n).slice(0, 8)]) out[`request ${id}`] = [plain(await app.cargarProyectoPublico(id, viewer)), plain(await app.requestPicture(params(id)))];
  globalThis.__user = null; return out;
}
const same = (a, b, what = "") => { for (const k of Object.keys(b)) assert.deepEqual(a[k], b[k], `${what} ${k}`); };
const post = (method, body) => new Request("https://site.test/x", { method, headers: { "content-type": "application/json", origin: "https://site.test" }, body: JSON.stringify(body) });

test("the lists of tables and columns are the same, and what is private never leaves the database", async () => {
  const listed = (await pg.query("select tbl,cols from area_sync_tables where area='tableros'")).rows; assert.deepEqual(listed.map((r) => r.tbl).sort(), [...TABLES].sort());
  for (const { tbl, cols } of listed) { assert.deepEqual(cols, Object.keys(app.TABLES[tbl])); assert.deepEqual(d1().sql.prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((c) => !c.startsWith("_")), cols); }
  await on(); for (const [t, ns] of Object.entries(SHOWN)) assert.deepEqual(rowsOf(t).map((r) => r.id).sort(), ns.map(uid), t);
  const copy = JSON.stringify(TABLES.map(rowsOf)); for (const x of NEVER) assert.ok(!copy.includes(x), x); assert.ok(!copy.includes("Nombre Viejo") || rowsOf("board_requests").filter((r) => r.page.client_name_snapshot).every((r) => r.id === uid(302)));
});

test("off: the same questions as today, and the copy untouched", async () => {
  process.env.BOARDS_D1_READ = "1"; for (const w of [app.boardFromCopy("empleos"), app.publicationFromCopy("promociones", uid(201)), app.requestsFromCopy(9, 0, undefined)]) assert.equal(await w, null);
  await app.marketplacePage("empleos", {}, undefined, "es"); assert.deepEqual(asked, ["job_posts", "job_posts", "professionals"]); assert.equal(globalThis.__d1.uses, 0);
});

test("on: every list gives the same with every filter and order, to a visitor, to an owner and to who blocked someone", async () => {
  await admin(`insert into user_blocks values('${VISITOR}','${FIRM}'),('${VISITOR}','${CLIENT}')`); await on();
  for (const viewer of [undefined, VISITOR, PRO, CLIENT]) { const [copy, today] = [await lists(viewer), await fromDatabase(() => lists(viewer))]; same(copy, today, viewer); if (!viewer) { assert.equal(today["empleos es {}"].total, 8); assert.equal(today['empleos es {"q":"ágil"}'].total, 1); assert.equal(today["promociones es {}"].total, 5); assert.equal(today["proyectos es {}"].total, 4); } }
  asked.length = 0; await lists(undefined); assert.deepEqual(asked, []);
  // The number and the hidden salary of a job reach only its owner, from the database.
  const mine = async (viewer) => (await app.marketplacePage("empleos", {}, viewer, "es")).items.find((j) => j.id === uid(101)); assert.deepEqual([(await mine(PRO)).contact_whatsapp, (await mine(PRO)).salary_min], ["8222-0001", 500000]); assert.deepEqual([(await mine(VISITOR)).contact_whatsapp, (await mine(VISITOR)).salary_min, (await mine(VISITOR)).employer_has_whatsapp], [undefined, null, true]);
});

test("on: more than one page and more than one reading of the database, in the same order", async () => {
  await admin(`insert into job_posts(id,employer_id,title,description,employment_type,workplace_type,location_label,created_at) select ('0000'||lpad(i::text,4,'0')||'-0000-4000-8000-000000000000')::uuid,'${P_PRO}','Masivo '||i,repeat('texto ',9),'full_time','onsite','Cartago','2026-12-02T00:00:00Z'::timestamptz-(i/3)*interval '1 minute' from generate_series(1000,1229) i;
   insert into projects(id,client_id,title,description,created_at) select ('0000'||lpad(i::text,4,'0')||'-0000-4000-8000-000000000000')::uuid,'${CLIENT}','Masiva '||i,'texto','2026-12-02T00:00:00Z'::timestamptz-(i/3)*interval '1 minute' from generate_series(2000,2229) i`);
  await on(); const all = async (section) => { const ids = []; let cursor = null; do { const p = await app.marketplacePage(section, {}, undefined, "es", { cursor }); ids.push(...p.items.map((i) => i.id)); cursor = p.nextCursor; } while (cursor); return ids; };
  for (const [section, n] of [["empleos", 238], ["proyectos", 234]]) { const copy = await all(section); assert.equal(new Set(copy).size, n); assert.deepEqual(copy, await fromDatabase(() => all(section))); }
});

test("on: every page, head and picture of a link is the same, also of what is not on a board", async () => {
  await on(); for (const viewer of [undefined, VISITOR, PRO]) same(await pages(viewer), await fromDatabase(() => pages(viewer)), viewer);
  asked.length = 0; const [j, h] = [await jobPage(uid(101).slice(0, 8)), await app.offer.generateMetadata(params(uid(201)))]; assert.ok(JSON.stringify(j).includes("Electricista")); assert.ok(h.title); await page(() => app.offer.default(params(uid(203)))); await app.jobPicture(params(uid(102))); await app.offerPicture(params(uid(201))); await app.requestPicture(params(uid(301))); assert.ok(await app.cargarProyectoPublico(uid(301).slice(0, 8))); assert.deepEqual(asked, []);
  for (const x of NEVER) assert.ok(!JSON.stringify(j).includes(x), x); assert.ok(!JSON.stringify(await page(() => app.offer.default(params(uid(201))))).includes(PRO), "a visitor is not told which account it is");
  // A short address that two publications share, or with the title of another, is left to the database.
  const other = "00000101-0000-4000-8000-000000000001"; assert.equal((await app.publicationFromCopy("empleos", "otro-titulo-00000101")), null); await admin(job(150).replace(uid(150), other)); await run(); assert.equal(await app.publicationFromCopy("empleos", "00000101"), null); assert.equal((await app.publicationFromCopy("empleos", other)).row.id, other);
});

test("a last day ends by the clock, without waiting for the copy", async () => {
  await on(); for (const t of ["board_jobs", "board_offers"]) globalThis.__d1.sql.exec(`update ${t} set ends_on='${day(-1)}' where ends_on='${day(0)}'`);
  assert.equal(await app.publicationFromCopy("empleos", uid(103)), null); assert.equal(await app.publicationFromCopy("promociones", uid(202)), null); assert.deepEqual((await app.boardFromCopy("empleos")).map((p) => p.row.id).sort(), SHOWN.board_jobs.filter((n) => n !== 103).map(uid)); assert.equal((await app.marketplacePage("promociones", {}, undefined, "es")).total, 4);
});

test("every change reaches the copy with the next minute, and only what it touches", async () => {
  await on(); const notes = async () => [...new Set((await pg.query("select tbl,k from area_sync_log where area='tableros' order by 1,2")).rows.map((r) => JSON.parse(r.k)[0].slice(5, 8)))];
  const CLOSED_CLIENT = ["104", "110", "306", "307"], pros = ["101", "103", "106", "107", "112", "113"], offs = ["201", "203", "205", "211"];
  for (const [sql, touched] of [[`update job_posts set title='Otro título' where id='${uid(101)}'`, ["101"]], [`update job_posts set approved_at=now(),review_note='x' where id='${uid(104)}'`, []], [`update job_posts set contact_whatsapp=null where id='${uid(101)}'`, ["101"]], [`update job_posts set status='closed' where id='${uid(102)}'`, ["102"]], [`update job_posts set status='published' where id='${uid(110)}'`, ["110"]],
    [`update professional_offers set price_now=1 where id='${uid(201)}'`, ["201"]], [`update professional_offers set status='sold_out' where id='${uid(204)}'`, ["204"]], [`update projects set status='in_progress' where id='${uid(301)}'`, ["301"]], [`update projects set archived_by_client=true,client_phone_snapshot='1' where id='${uid(302)}'`, []], [`update projects set target_professional_id='${P_PRO}' where id='${uid(303)}'`, ["303"]],
    [`update professionals set whatsapp=null,call_phone=null where id='${P_PRO}'`, [...pros, ...offs]], [`update professionals set contact_email='z@z' where id='${P_PRO}'`, []], [`update professionals set is_banned=true where id='${P_DISABLED}'`, ["105"]], [`update professionals set is_banned=false where id='${P_BANNED}'`, ["111", "209"]], [`update profiles set full_name='Clara Nueva' where id='${CLIENT}'`, ["306", "307"]], [`update profiles set phone='1' where id='${CLIENT}'`, []],
    [`update profiles set avatar_url=null where id='${PRO}'`, [...pros, ...offs]], [`update employer_profiles set display_name='Panadería Nueva' where id='${HIRES}'`, ["104", "110"]], [`update profiles set is_disabled=true where id='${PRO}'`, [...pros.filter((n) => n !== "101"), "101", ...offs]], [`update profiles set is_disabled=false where id='${PRO}'`, [...pros, ...offs]], [`update profiles set is_disabled=true,disabled_reason='x' where id='${CLIENT}'`, CLOSED_CLIENT], [`update profiles set is_disabled=false where id='${CLIENT}'`, CLOSED_CLIENT], [`update profiles set disabled_reason=null where id='${CLIENT}'`, []], [`insert into moderation_holds(target_type,target_id,previous_state,reason) values('job','${uid(103)}','{}','motivo');update job_posts set status='paused' where id='${uid(103)}'`, ["103"]], [`delete from professional_offers where id='${uid(203)}'`, ["203"]], [offer(230), ["230"]], [`delete from profiles where id='${DISABLED}'`, ["105", "204", "304"]]]) {
    await admin(sql); assert.deepEqual((await notes()).sort(), [...touched].sort(), sql); await run(); same(await lists(undefined), await fromDatabase(() => lists(undefined)), sql); }
  same(await pages(undefined), await fromDatabase(() => pages(undefined)));
});

test("what a person or the team changes in the site is seen at once", async () => {
  await on(); globalThis.__user = { id: PRO }; const done = async (r) => assert.equal(r.status, 200, await r.clone().text()), ids = (t) => rowsOf(t).map((r) => r.id);
  await done(await app.offers.PATCH(post("PATCH", { id: uid(201), status: "paused" }))); assert.ok(!ids("board_offers").includes(uid(201)));
  await done(await app.jobs.PATCH(post("PATCH", { id: uid(101), status: "closed" }))); assert.ok(!ids("board_jobs").includes(uid(101))); assert.equal((await app.marketplacePage("empleos", { q: "ñandú" }, undefined, "es")).total, 0); await done(await app.jobs.PATCH(post("PATCH", { id: uid(101), status: "published" }))); assert.ok(ids("board_jobs").includes(uid(101)));
  globalThis.__user = { id: CLIENT }; await done(await app.requests.PATCH(post("PATCH", { id: uid(301), status: "cancelled" }))); assert.ok(!ids("board_requests").includes(uid(301)));
  globalThis.__admin = { id: VISITOR }; for (const [kind, id] of [["job", uid(102)], ["professional", P_DISABLED]]) await done(await app.moderation.POST(post("POST", { kind, id, action: "hide", reason: "Motivo de prueba" }))); assert.ok(!ids("board_jobs").some((i) => [uid(102), uid(105)].includes(i))); assert.ok(!ids("board_offers").includes(uid(204)));
});

// ── The account of whoever publishes, closed and opened again ──
const close = (who, action = "disable") => { globalThis.__user = { id: who }; return app.account.POST(post("POST", { action, reason: "Motivo" })).then((r) => { globalThis.__user = null; assert.equal(r.status, 200); }); };
const BOARDS = { empleos: [101, 103, 106, 112, 113], promociones: [201, 203, 211] }, OF_CLIENT = { empleos: [104], proyectos: [301] };
const listed = async (section, viewer) => (await app.marketplacePage(section, {}, viewer, "es")).items.map((i) => Number(i.id.slice(0, 8))).sort();
const kept = async () => (await pg.query("select 'j' t,id,status,to_jsonb(j)::text x from job_posts j union all select 'o',id,status,to_jsonb(o)::text from professional_offers o union all select 'p',id,status,to_jsonb(p)::text from projects p order by 1,2")).rows;
const map = async () => { const kept = process.env.NEXT_PUBLIC_APP_URL; process.env.NEXT_PUBLIC_APP_URL = "https://contratacr.com"; try { return JSON.stringify(await (await load()).sitemap()); } finally { process.env.NEXT_PUBLIC_APP_URL = kept; } };

test("a closed account, of a professional or of a client: nothing of it is listed, its links say that it is gone, and it all comes back", async () => {
  for (const copied of [false, true]) {
    if (copied) await on(); const was = await kept(), before = plain(await lists(undefined)), pagesBefore = await pages(undefined), mapBefore = await map();
    for (const [who, mine] of [[PRO, BOARDS], [CLIENT, OF_CLIENT]]) {
      for (const [section, ns] of Object.entries(mine)) for (const n of ns) assert.ok((await listed(section)).includes(n), `${section} ${n}`);
      await close(who); if (copied) assert.ok(TABLES.every((t) => rowsOf(t).every((r) => r.owner_id !== who)), "it left the copy in the same action");
      assert.deepEqual(await kept(), was, "no publication is changed");
      for (const read of copied ? [(w) => w(), fromDatabase] : [(w) => w()]) await read(async () => {
        for (const viewer of [undefined, VISITOR, who]) for (const [section, ns] of Object.entries(mine)) { const now = await listed(section, viewer); for (const n of ns) assert.ok(!now.includes(n), `${section} ${n}`); assert.ok(now.length, section); }
        for (const viewer of [null, { id: VISITOR }]) for (const [section, ns] of Object.entries(mine)) for (const n of ns) for (const id of [uid(n), `titulo-${uid(n).slice(0, 8)}`]) {
          globalThis.__user = viewer; const [p, name] = section === "empleos" ? [app.job, app.jobPicture] : section === "promociones" ? [app.offer, app.offerPicture] : [app.request, app.requestPicture];
          const screen = JSON.stringify(section === "empleos" ? await jobPage(id) : await page(() => p.default(params(id)))), what = `${section} ${id}`;
          if (section === "proyectos") { const tree = await p.default(params(id)); assert.match(JSON.stringify(plain(await tree.type(tree.props))), /Esta solicitud ya no está disponible/, what); assert.match(JSON.stringify(plain(await tree.type(tree.props))), /allProjects/); }
          else assert.match(screen, section === "empleos" ? /"unavailable"/ : /Esta promoción ya no está disponible/, what);
          for (const x of ["Ñáñez", "Panadería Clara", "Clara", '"jose"', "8111", "8222", "fotos.test/pro"]) assert.ok(!screen.includes(x), `${what} ${x}`);
          assert.deepEqual((await p.generateMetadata(params(id))).robots, { index: false, follow: true }, what); assert.match((await name(params(id))).titulo, /NoDisponible/, what); globalThis.__user = null;
        }
      });
      const m = await map(); for (const n of Object.values(mine).flat()) assert.ok(mapBefore.includes(uid(n).slice(0, 8)) && !m.includes(uid(n).slice(0, 8)), `sitemap ${n}`); assert.equal(m.includes("/profesionales/jose"), who !== PRO); assert.ok(mapBefore.includes("/profesionales/jose") && m.includes("/profesionales/firma"));
      assert.equal(Object.keys(await app.contactFlagsFor([P_PRO])).length, who === PRO ? 0 : 1);
      // Both ways of coming back: the button, and signing in.
      if (who === PRO) await close(who, "reactivate"); else { globalThis.__user = { id: who, user_metadata: { onboarding_completed: true } }; assert.equal((await app.signedIn(new Request("https://site.test/auth/callback?code=x"))).status, 307); globalThis.__user = null; }
      assert.deepEqual(plain(await lists(undefined)), before); same(await pages(undefined), pagesBefore); assert.equal(await map(), mapBefore); assert.deepEqual(await kept(), was);
    }
  }
});

test("a closed account asks nothing more of the database: neither the lists nor the pages of the others", async () => {
  const count = async (work) => { asked.length = 0; await work(); return [...asked]; };
  await app.marketplacePage("empleos", {}, undefined, "es"); // it looks once whether clients can hire
  // The same as before 934: a list of jobs or promotions is one reading and its contacts; the requests, the board and their authors.
  assert.deepEqual(await count(() => app.marketplacePage("promociones", {}, undefined, "es")), ["professional_offers", "professionals"]); assert.deepEqual(await count(() => app.marketplacePage("proyectos", {}, undefined, "es")), ["projects", "profiles"]);
  await on(); await close(PRO); assert.deepEqual(await count(() => lists(undefined)), []); assert.deepEqual(await count(() => jobPage(uid(102))), []);
});

test("many requests of closed accounts do not cut the list", async () => {
  await admin(`insert into projects(id,client_id,title,description,created_at) select ('0000'||lpad(i::text,4,'0')||'-0000-4000-8000-000000000000')::uuid,case when i%2=0 then '${CLIENT}'::uuid else '${DISABLED}'::uuid end,'Masiva '||i,'texto','2026-12-02T00:00:00Z'::timestamptz-i*interval '1 minute' from generate_series(2000,2449) i;update profiles set is_disabled=true where id='${DISABLED}'`);
  const today = (await app.marketplacePage("proyectos", {}, undefined, "es")).total; assert.equal(today, 3 + 225); await on(); assert.equal((await app.marketplacePage("proyectos", {}, undefined, "es")).total, today);
});

test("934 on a copy that is already on: what is of a closed account leaves with the next minute; undone, it is as 820 left it", async () => {
  const undo = readFileSync("docs/infra/rollback/934_boards_closed_accounts.sql", "utf8"), shape = async () => (await pg.query("select (select string_agg(pg_get_viewdef(c.oid)||coalesce(c.reloptions::text,'')||c.relacl::text,'' order by relname) from pg_class c where relname like 'board\\_%') v,(select string_agg(pg_get_triggerdef(oid),'' order by oid::text) from pg_trigger where tgname='area_sync_board' and tgrelid='profiles'::regclass) t,(select prosrc from pg_proc where proname='area_sync_note_board') f")).rows[0];
  await admin("select 1"); const with934 = await shape(); await admin(undo); const with820 = await shape(); await start(base.before); await admin(readFileSync(SQL820, "utf8")); assert.deepEqual(with820, await shape());
  await admin(`update profiles set is_disabled=true where id in('${DISABLED}','${CLIENT}')`); await on(); const there = (n, t) => rowsOf(t).some((r) => r.id === uid(n)); for (const [n, t] of [[105, "board_jobs"], [104, "board_jobs"], [204, "board_offers"], [301, "board_requests"], [304, "board_requests"]]) assert.ok(there(n, t));
  for (let i = 0; i < 2; i++) { await admin(SQL934); assert.deepEqual(await shape(), with934); await run(); for (const [n, t] of [[105, "board_jobs"], [104, "board_jobs"], [204, "board_offers"], [301, "board_requests"], [304, "board_requests"]]) assert.ok(!there(n, t), String(n)); assert.ok(there(101, "board_jobs")); }
  await admin(undo); await run(); assert.ok(there(105, "board_jobs") && there(301, "board_requests"));
});

test("an incomplete, old, foreign, held or broken copy is not used, and a shared answer never looks at the person", async () => {
  await on(); const read = async () => { asked.length = 0; assert.equal((await app.marketplacePage("empleos", {}, undefined, "es")).total, 8); return !asked.length; }; assert.equal(await read(), true);
  for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000]]) { const good = state(k); setState(k, bad); assert.equal(await read(), false, k); setState(k, good); assert.equal(await read(), true); }
  globalThis.__looked = 0; await app.jobPicture(params(uid(101))); await app.offerPicture(params(uid(201))); await app.requestPicture(params(uid(301))); assert.equal(globalThis.__looked, 0); globalThis.__jar.set("ccr_escritura", "1"); assert.equal(await read(), false, "whoever wrote something that could not be copied"); globalThis.__jar = jar();
  globalThis.__d1 = { prepare: globalThis.__d1.prepare, batch: async () => { throw new Error("down"); } }; assert.equal(await read(), false); globalThis.__d1 = undefined; assert.equal(await read(), false);
});

test("the browser roles cannot read any of this; without 820 nothing changes, and it can be undone and applied again", async () => {
  for (const role of ["anon", "authenticated"]) for (const t of TABLES) { await pg.exec(`reset role;set role ${role}`); await assert.rejects(pg.query(`select 1 from ${t}`), /permission denied/); }
  await admin("select 1"); await assert.rejects(pg.query("delete from board_jobs"), /permission denied|cannot delete/); await assert.rejects(pg.query("select area_sync_note_board()"), /permission denied/);
  const undo = readFileSync("docs/infra/rollback/820_board_copies.sql", "utf8"), objects = async () => (await pg.query("select (select count(*) from pg_trigger where tgname like 'area_sync_board%')::int t,(select count(*) from pg_views where viewname like 'board\\_%')::int v,(select count(*) from area_sync_tables where area='tableros')::int a")).rows[0];
  await admin(undo); assert.deepEqual(await objects(), { t: 0, v: 0, a: 0 }); await admin(`update job_posts set title='Sin copia' where id='${uid(101)}'`); await admin(undo); await admin(readFileSync(SQL820, "utf8")); await admin(SQL934); assert.deepEqual(await objects(), { t: 13, v: 3, a: 3 });
  await start(base.before); process.env.BOARDS_D1_SYNC = process.env.BOARDS_D1_READ = "1"; await run().catch(() => {}); asked.length = 0; assert.equal((await app.marketplacePage("empleos", {}, undefined, "es")).total, 8); assert.ok(asked.includes("job_posts"));
  // And without the tables of D1.
  await start(base.after); globalThis.__d1 = d1(FILES.filter((f) => !f.startsWith("0011"))); await run().catch(() => {}); assert.equal((await app.marketplacePage("promociones", {}, undefined, "es")).total, 5);
});

test("only these files read the copy, and every write of the site passes through it", () => {
  const files = readdirSync("src", { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => [f, readFileSync(`src/${f}`, "utf8")]);
  assert.deepEqual(files.filter(([, t]) => /boards-copy'/.test(t)).map(([f]) => f), ["lib/marketplace/d1/boards.ts"]);
  assert.deepEqual(files.filter(([f, t]) => (/(readArea|queryArea)\(\s*["']tableros["']/.test(t) || TABLES.some((x) => t.includes(x))) && !f.startsWith("lib/data-d1/")).map(([f]) => f), ["lib/marketplace/d1/boards-copy.ts"]);
  // Not noted at once, on purpose: a new profile of who hires, the note of a rejected job, and the state of the identity of a client (next minute).
  const later = /upsert\(newProfileRow|insert\(\{ profile_id: user\.id|review_note:|client_identity_status:/, loose = [];
  for (const [f, t] of files) for (const m of t.matchAll(/(.{0,60})\.from\((?:"(?:job_posts|professional_offers|projects|employer_profiles)"|table)\)\s*\.(?:insert|update|delete|upsert)\(.{0,60}/gs)) if (!/writeArea\((?:\["tableros"(?:, "(?:solicitudes|empleos)")+\]|"tableros")|\(fila: Record|\? supabase|: supabase/.test(m[0]) && !later.test(m[0]) && /job_posts|professional_offers|projects|employer_profiles|publication/.test(m[0] + f)) loose.push(`${f}: ${m[0].slice(0, 120)}`);
  assert.deepEqual(loose, []);
});
