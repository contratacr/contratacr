// Run: node --test tests/direct-chat/solicitudes-d1.test.mjs
// What a client asked for and the proposals to it, from their copy (docs/infra/solicitudes-d1.md): both tables as their migrations make them, 808,
// 809 and 826 as shipped, on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the application's own page and routes with the
// switches off and on. Never a hosted database.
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
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: "x", NEXT_PUBLIC_APP_URL: "https://site.test", NEXT_PUBLIC_DIRECTORY_ENABLED: "true", DIR_ENABLED: "true" });
console.error = console.warn = () => {};

// ── The application, with its database, its accounts, its screens and its Worker replaced. The session door is the real one ──
const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "@/lib/supabase/server": "export const createClient=async()=>globalThis.__session();export const hasSupabaseServerConfig=()=>true;",
  "@/lib/moderation/admin": "export const privateHeaders={};export const moderationAccess=async()=>globalThis.__admin?{admin:globalThis.__admin,db:globalThis.__db}:null;",
  "@/lib/contact/no-response-server": "export const contactPaused=async()=>false;", "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;export const enforceRateLimitKey=async()=>null;",
  "@/lib/directory/feature-flags": "export const DIR_ENABLED=true;export const DIRECTORY_LISTINGS_ENABLED=false;",
  "@/lib/projects/project-conversation": "export const ensureProjectConversation=async()=>({id:'c',blocked:false});export const postCardMessage=async(db,x)=>{globalThis.__cards?.push([x.key,x.content]);return 'm';};",
  "next-intl/server": "export const getTranslations=async()=>(k)=>k;export const getLocale=async()=>'es';", "next/navigation": "export const notFound=()=>{throw new Error('not found')};", "next/cache": "export const revalidatePath=()=>{};export const revalidateTag=()=>{};",
  "next/server": "export class NextResponse extends Response{static json(b,i){return Response.json(b,i)}};export class NextRequest extends Request{get nextUrl(){return new URL(this.url)}};export const after=()=>{};",
  "next/headers": "export const cookies=async()=>globalThis.__jar;export const headers=async()=>new Headers();", "@/i18n/navigation": "export const Link='a';", "lucide-react": "export const ArrowLeft='i';",
};
// Screens, messages to people, statistics and audit: whatever they are asked for is a function that answers nothing.
const ANY = /^@\/(components\/|hooks\/|lib\/(notifications\/(?!copia|avisar|volver-a-avisar)|analytics|audit|push|email|support-notify|cache|localized-notification|verification\/(?!profile-name)))/;
const NOTHING = "const f=(k)=>Object.assign(async()=>null,{key:k});module.exports=Object.create(new Proxy({},{get:(_,k)=>typeof k==='string'&&k!=='__esModule'&&k!=='then'?f(k):undefined}));";
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : ANY.test(a.path) ? { path: a.path, namespace: "any" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] })); b.onLoad({ filter: /.*/, namespace: "any" }, () => ({ contents: NOTHING, loader: "js" }));
} };
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas} from './src/lib/data-d1';
 export * as page from './src/app/[locale]/solicitudes/[id]/page';export * as requests from './src/app/api/projects/route';export * as proposals from './src/app/api/projects/proposals/route';export * as received from './src/app/api/projects/recibidas/route';
 export * as connections from './src/app/api/client/connections/route';export * as activity from './src/app/api/dashboard/activity/route';export * as moderation from './src/app/api/admin/moderacion/route';export * as edit from './src/app/api/admin/publication-edit/route';`;
const bundled = await build({ stdin: { contents: SOURCE, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react", "react/*", "sharp"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
const folder = mkdtempSync(join(tmpdir(), "solicitudes-d1-")); let copies = 0;
const load = () => { const file = join(folder, `app${copies++}.mjs`); writeFileSync(file, bundled.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react(?:\/[\w-]+)?)"/g, (_, m) => `from "${import.meta.resolve(m.startsWith("react") ? m : `${m}.js`)}"`)); return import(file); };
let app = await load();
const TABLES = app.AREAS.solicitudes.tables, SQL826 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/826_request_copies.sql`).find((f) => existsSync(f)), UNDO826 = "docs/infra/rollback/826_request_copies.sql";

// ── Supabase ──
const migration = (n) => readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8");
const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;create table auth.users(id uuid primary key);create function uuid_generate_v4() returns uuid language sql as 'select gen_random_uuid()';
   create table moderation_restrictions(user_id uuid,expires_at timestamptz);create table profiles(id uuid primary key references auth.users(id) on delete cascade,full_name text,avatar_url text,email text,phone text,role text default 'client',is_disabled boolean default false,client_identity_status text default 'unverified');
   create table professionals(id uuid primary key,profile_id uuid references profiles(id) on delete cascade,slug text,business_name text,rating_avg numeric,review_count integer,portfolio_urls text[],category_id text,professions text[],verification_status text,whatsapp text,is_banned boolean default false);
   create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid,title text,message text,data jsonb,type text);create table user_blocks(blocker_id uuid,blocked_id uuid);create table direct_conversations(id uuid primary key default gen_random_uuid(),client_id uuid,professional_id uuid,last_message_at timestamptz,created_at timestamptz default now());
   create table interaction_events(id uuid,professional_id uuid,viewer_user_id uuid,event_type text,created_at timestamptz);create table whatsapp_contact_followups(id uuid,professional_id uuid,client_id uuid,contacted_at timestamptz);`);
  const take = (n, ...res) => res.map((re) => { const m = migration(n).match(re); assert.ok(m, `${n} ${re}`); return m.join("\n"); }).join("\n");
  const cat = migration("808"); for (const [, t] of cat.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  await pg.exec([take("011", /CREATE TABLE IF NOT EXISTS public\.projects \([\s\S]*?\n\);/, /CREATE TABLE IF NOT EXISTS public\.proposals \([\s\S]*?\n\);/), take("024", /ALTER TABLE public\.projects[\s\S]*?;/g), take("070", /alter table public\.projects\s+add column[\s\S]*?;/), take("079", /ALTER TABLE public\.(?:projects|proposals)[\s\S]*?;/g), take("083", /ALTER TABLE public\.projects[\s\S]*?;/),
    take("100", /alter table public\.(?:projects|proposals)[\s\S]*?;/g), take("190", /alter table public\.proposals[\s\S]*?;/), take("207", /alter table public\.projects[\s\S]*?;/), take("221", /alter table public\.projects[\s\S]*?;/), take("650", /alter table public\.(?:projects|proposals)\n[\s\S]*?;/g), "grant all on all tables in schema public to service_role;"].join("\n"));
  // The tables of 809 are of the directory; only its functions matter here.
  await pg.exec(cat); for (const t of app.AREAS.resenas.tables) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`); await pg.exec(migration("809"));
  const before = await pg.dumpDataDir("none"); await pg.exec(readFileSync(SQL826, "utf8")); const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

let pg, asked;
const many = async (sql, args) => (await pg.query(sql, args)).rows;
const admin = async (sql) => { await pg.exec(`reset role;${sql};set role service_role`); };
const LINK = { "professionals profiles": ["profile_id", "id"], "projects provincias": ["provincia_id", "id"], "projects cantones": ["canton_id", "id"], "projects profiles": ["client_id", "id"] };
const split = (s) => { const out = []; let depth = 0, from = 0; for (let i = 0; i <= s.length; i++) { if (s[i] === "(") depth++; if (s[i] === ")") depth--; if (i === s.length || (s[i] === "," && !depth)) { out.push(s.slice(from, i).trim()); from = i + 1; } } return out.filter(Boolean); };
let alias = 0;
const json = (table, t, cols) => cols === "*" ? `to_jsonb(${t})` : `jsonb_build_object('_',1)${split(cols).map((c) => { const m = /^(\w+)\((.*)\)$/s.exec(c); if (!m) return `||jsonb_build_object('${c}',${t}.${c})`; const [mine, theirs] = LINK[`${table} ${m[1]}`], a = `e${alias++}`; return `||jsonb_build_object('${m[1]}',(select ${json(m[1], a, m[2])} from ${m[1]} ${a} where ${a}.${theirs}=${t}.${mine}))`; }).join("")}`;
const clean = (v) => (Array.isArray(v) ? v.map(clean) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== "_").map(([k, x]) => [k, clean(x)])) : v);
function client(label = "") {
  const wrong = (e) => ({ data: null, count: null, error: { message: e.message, code: e.code } });
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "id", max = null, single = false, write = null, head = false;
    const bind = (v) => { args.push(v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v); return `$${args.length}`; }, add = (sql, v) => { where.push(sql.replace("?", bind(v))); return q; };
    const q = {
      select(c, o = {}) { cols = c ?? "*"; head = !!o.head; return q; }, eq: (c, v) => add(`t.${c}=?`, v), neq: (c, v) => add(`t.${c}<>?`, v), gte: (c, v) => add(`t.${c}>=?`, v), lte: (c, v) => add(`t.${c}<=?`, v), in: (c, v) => add(`t.${c}::text=any(?::text[])`, v),
      is(c) { where.push(`t.${c} is null`); return q; }, not(c) { where.push(`t.${c} is not null`); return q; }, order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}`); return q; }, limit(n) { max = n; return q; }, range(a, b) { max = b - a + 1; return q; },
      maybeSingle() { single = true; return q; }, single() { single = true; return q; }, insert(r) { write = ["insert", r]; return q; }, upsert(r, o) { write = ["insert", r, ` on conflict(${o.onConflict}) do nothing`]; return q; }, update(r) { write = ["update", r]; return q; }, delete() { write = ["delete"]; return q; },
      async run() {
        asked.push(`${label}${write ? `${write[0]} ` : ""}${table}`);
        try {
          // What a session may see of requests: its own (011).
          if (label && table === "projects") where.push(`t.client_id=${globalThis.__who ? `'${globalThis.__who.id}'` : "null"}`);
          const w = () => (where.length ? ` where ${where.join(" and ")}` : "");
          if (head) return { data: null, error: null, count: Number((await many(`select count(*) n from ${table} t${w()}`, args))[0].n) };
          let sql;
          if (write?.[0] === "insert") { const rows = [write[1]].flat(); sql = `insert into ${table} as t(${Object.keys(rows[0])}) values ${rows.map((r) => `(${Object.values(r).map(bind)})`)}${write[2] ?? ""} returning to_jsonb(t) j`; }
          else if (write?.[0] === "update") { const set = Object.entries(write[1]).map(([c, v]) => `${c}=${bind(v)}`); sql = `update ${table} t set ${set}${w()} returning to_jsonb(t) j`; } else if (write) sql = `delete from ${table} t${w()} returning to_jsonb(t) j`;
          else sql = `select ${json(table, "t", cols)} j from ${table} t${w()}${order.length ? ` order by ${order}` : ""}${max === null ? "" : ` limit ${max}`}`;
          const rows = clean((await many(sql, args)).map((r) => r.j)); return { data: single ? rows[0] ?? null : rows, error: null };
        } catch (e) { return wrong(e); }
      },
      then: (ok, no) => q.run().then(ok, no),
    };
    return q;
  };
  return { from, rpc: async (name, a = {}) => {
    asked.push(name); const keys = Object.keys(a);
    if (name === "get_account_activity") return { data: { projects: await many("select id,title from projects where client_id=$1 order by id", [globalThis.__who.id]) }, error: null };
    // The decision of the team, as 261 leaves the table.
    if (name === "moderate_content") { await admin(`update projects set allow_direct_contact=false where id='${a.p_id}'`); return { data: {}, error: null }; }
    try { return { data: (await many(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}`)}) j`, keys.map((k) => a[k])))[0].j, error: null }; } catch (e) { return wrong(e); }
  } };
}
const rpc = async (name, a) => { const r = await client().rpc(name, a); if (r.error) throw new Error(r.error.message); return r.data; };
/** The session of the person in `globalThis.__who`: {id, totp?, aal?}. */
const session = () => { const who = globalThis.__who, user = who && { id: who.id, email: null, user_metadata: {}, factors: who.totp ? [{ factor_type: "totp", status: "verified" }] : [] }; return { ...client("session "), auth: { getSession: async () => ({ data: { session: who ? { access_token: `t-${who.id}-${who.aal}`, expires_at: Date.now() / 1000 + 600 } : null } }), getUser: async () => ({ data: { user }, error: null }), getClaims: async () => ({ data: { claims: { sub: who?.id, aal: who?.aal ?? "aal1" } }, error: null }) } }; };

// ── D1 ──
const FILES = readdirSync("cloudflare/d1/datos/migrations").filter((f) => f.endsWith(".sql")).sort();
function d1(files = FILES) {
  const sql = new DatabaseSync(":memory:"); for (const f of files) sql.exec(readFileSync(`cloudflare/d1/datos/migrations/${f}`, "utf8"));
  const db = { sql, uses: 0, prepare: (text) => { db.uses++; const make = (values = []) => ({ bind: (...v) => make(v), now: () => (/^\s*select/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }), all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }) }); return make(); },
    batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const copy = (table) => globalThis.__d1.sql.prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));
const state = (k) => globalThis.__d1.sql.prepare("select v from copy_state where area='solicitudes' and k=?").get(k)?.v;
const setState = (k, v) => globalThis.__d1.sql.prepare("update copy_state set v=? where area='solicitudes' and k=?").run(String(v), k);
const sorted = (rows) => rows.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();
/** Both tables of the copy hold exactly what the source has, in the columns that are copied. */
const same = async (what) => { for (const t of TABLES) assert.deepEqual(sorted(copy(t)), sorted((await many(`select ${json(t, "t", Object.keys(app.TABLES[t]).join(","))} j from ${t} t`)).map((r) => clean(r.j))), `${t} ${what ?? ""}`); };

// ── The people: two clients, three professionals (one suspended), a closed account, an administrator ──
const [ANA, LUIS, BETO, CARLA, SUSP, CLOSED, ADMIN] = [1, 2, 3, 4, 5, 6, 7].map(uid), [P_BETO, P_CARLA, P_SUSP, P_CLOSED] = [13, 14, 15, 16].map(uid);
const text = (v) => (v === null ? "null" : typeof v === "number" || typeof v === "boolean" ? String(v) : `'${String(v).replaceAll("'", "''")}'`), insert = (t, r) => `insert into ${t}(${Object.keys(r)}) values(${Object.values(r).map(text)})`;
const ago = (days) => new Date(Date.now() - days * 86_400_000).toISOString().replace("Z", "123Z");
const request = (n, r = {}) => insert("projects", { id: uid(n), client_id: ANA, title: `Solicitud ${n}`, description: "Texto \"ñ\" 🙂", category_id: "plomeria", provincia_id: "sj", canton_id: n % 2 ? "sj-es" : null, contact_mode: "proposals", photo_urls: "{https://fotos.test/1.webp}", budget_max: 777123, client_name_snapshot: "Ana Vieja", client_email_snapshot: "ana@privado.test", client_phone_snapshot: "8444-0001",
  beneficiary_name: "Beneficiaria Privada", beneficiary_dob: "2015-03-04", created_source_host: "origen.privado", created_at: ago((n % 100) / 10), updated_at: ago((n % 100) / 10), ...r });
const proposal = (n, project, professional, r = {}) => insert("proposals", { id: uid(n), project_id: uid(project), professional_id: professional, price: 1000 * n, message: `Propuesta ${n}`, start_when: "today", professional_name_snapshot: "Nombre Guardado", professional_email_snapshot: "pro@privado.test", created_at: ago((n % 100) / 10), ...r });
const SEED = [insert("provincias", { id: "sj", name: "San José" }), insert("cantones", { id: "sj-es", name: "Escazú", provincia_id: "sj" }), ...[ANA, LUIS, BETO, CARLA, SUSP, CLOSED, ADMIN].map((id) => insert("auth.users", { id })),
  ...[[ANA, "Ana"], [LUIS, ""], [BETO, "Beto"], [CARLA, "Carla"], [SUSP, "Sara"], [CLOSED, "Ciro"], [ADMIN, "Admin"]].map(([id, full_name]) => insert("profiles", { id, full_name, email: `${id}@privado.test`, phone: "8444-0002", role: id === ADMIN ? "admin" : "client", is_disabled: id === CLOSED })),
  ...[[P_BETO, BETO, "Taller Beto"], [P_CARLA, CARLA, null], [P_SUSP, SUSP, "Sara S.A."], [P_CLOSED, CLOSED, null]].map(([id, profile_id, business_name]) => insert("professionals", { id, profile_id, slug: `p${id.slice(6, 8)}`, business_name, whatsapp: "8444-0003", is_banned: id === P_SUSP, verification_status: "verified" })),
  request(101), request(102, { target_professional_id: P_BETO, allow_direct_contact: false }), request(103, { status: "in_progress", accepted_professional_id: P_BETO }), request(104, { status: "cancelled", allow_direct_contact: false }), request(105, { archived_by_client: true, status: "cancelled" }), request(106, { client_id: LUIS, contact_mode: "whatsapp_direct", client_name_snapshot: "Luis Guardado", allow_direct_contact: false }),
  request(107, { client_id: LUIS, target_professional_id: P_SUSP, allow_direct_contact: false }), request(108, { client_id: CLOSED, target_professional_id: P_CLOSED, allow_direct_contact: false }), request(109, { client_id: CARLA, status: "completed", accepted_professional_id: P_BETO, allow_direct_contact: false }),
  proposal(201, 101, P_BETO), proposal(202, 101, P_CARLA, { price: null, needs_visit: true }), proposal(203, 103, P_BETO, { status: "accepted" }), proposal(204, 103, P_CARLA, { status: "declined" }), proposal(205, 101, P_SUSP, { withdrawn_at: ago(1) }), proposal(206, 104, P_CARLA), proposal(207, 106, P_CLOSED)].join(";");
const PRIVATE = ["privado.test", "8444-", "777123", "Beneficiaria", "2015-03-04", "origen.privado", "Nombre Guardado"];
const ALL = [101, 102, 103, 104, 105, 106, 107, 108, 109, 199], EVERYONE = [ANA, LUIS, BETO, CARLA, SUSP, null];
const jar = () => { const m = new Map(); return { set: (k, v) => m.set(k, v), has: (k) => m.has(k), get: (k) => (m.has(k) ? { value: m.get(k) } : undefined) }; };
const start = async (dir) => { await pg?.close(); pg = new PGlite({ loadDataDir: dir }); await pg.exec("set timezone='UTC'"); await pg.exec(`${SEED};set role service_role`); };
beforeEach(async () => {
  for (const k of ["REQUESTS_D1_SYNC", "REQUESTS_D1_READ"]) delete process.env[k];
  await start(base.after); asked = []; Object.assign(globalThis, { __d1: d1(), __db: client(), __session: session, __who: null, __admin: null, __jar: jar() }); app = await load();
});
after(() => pg?.close());
const run = (now = Date.now) => app.syncArea(globalThis.__d1, rpc, "solicitudes", HOST, now);
async function on() {
  process.env.REQUESTS_D1_SYNC = "1";
  for (let i = 0; i < 8 && state("complete") !== "1"; i++) { const t = Date.now() + i * 60_000; assert.equal((await run(() => t)).reason, undefined); }
  assert.equal(state("complete"), "1"); setState("fresh_at", Date.now()); process.env.REQUESTS_D1_READ = "1"; asked.length = 0;
}
const fromDatabase = async (work) => { const kept = process.env.REQUESTS_D1_READ; delete process.env.REQUESTS_D1_READ; try { return await work(); } finally { if (kept) process.env.REQUESTS_D1_READ = kept; } };
const who = (p) => { globalThis.__who = p && (typeof p === "string" ? { id: p } : p); };
class Req extends Request { get nextUrl() { return new URL(this.url); } }
const call = async (person, route, method = "GET", { query = "", body } = {}) => { who(person); const r = await app[route][method](new Req(`https://site.test/api/x${query}`, { method, headers: { origin: "https://site.test", "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) })); return { status: r.status, ...(await r.json()) }; };
const mine = (p) => call(p, "requests", "GET", { query: "?role=client" });
/** What the page of a request gives to whoever looks, or why it does not. */
const page = async (person, n, short = false) => { who(person); try { const e = await app.page.default({ params: Promise.resolve({ id: short ? `solicitud-${uid(n).slice(0, 8)}` : uid(n) }), searchParams: Promise.resolve({}) }); const p = JSON.parse(JSON.stringify(e.props)); p.misProyectos?.sort();/* the database gives them in any order */ return p; } catch (e) { if (e.message === "not found") return "not found"; throw e; } };
const SCREEN = Object.keys(app.TABLES.projects);
const everything = async (person) => {
  const list = await mine(person), out = { mine: list.status === 200 ? list.projects.map((p) => Object.fromEntries([...SCREEN, "categories", "provincias", "cantones"].map((c) => [c, p[c]]))) : list };
  for (const r of ["received", "connections", "activity"]) out[r] = await call(person, r);
  for (const n of ALL) for (const short of [false, true]) out[`page ${n} ${short}`] = await page(person, n, short);
  return out;
};
const askedRequests = () => asked.filter((t) => /(^|\s)(projects|proposals)$/.test(t));

test("the columns are the same in the application, D1 and the migration, and what is private never leaves the database", async () => {
  for (const { tbl, cols } of await many("select tbl,cols from area_sync_tables where area='solicitudes'")) {
    const kept = cols.filter((c) => !app.WITHDRAWN_COLUMNS[tbl]?.includes(c)); assert.deepEqual(kept, Object.keys(app.TABLES[tbl])); assert.deepEqual(d1().sql.prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((c) => !c.startsWith("_")), kept);
    for (const { c, d } of await many(`select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name='${tbl}'`)) if (kept.includes(c)) assert.equal(app.TABLES[tbl][c], d === "boolean" ? "bool" : d === "integer" ? "num" : d === "jsonb" || d === "ARRAY" ? "json" : d === "text" ? "text" : "id", `${tbl}.${c}`);
  }
  await on(); await same(); const all = JSON.stringify(TABLES.map((t) => globalThis.__d1.sql.prepare(`select * from ${t}`).all())); for (const x of PRIVATE) assert.ok(!all.includes(x), x);
});

test("off: the same questions as before, and the copy untouched", async () => {
  process.env.REQUESTS_D1_READ = "1";
  // 2026-12-27: Mis solicitudes also says how many proposals each one has (one question for the whole list).
  await mine(ANA); assert.deepEqual(asked, ["projects", "categories", "proposals"]); asked.length = 0;
  await call(BETO, "received"); assert.deepEqual(asked, ["professionals", "projects", "proposals", "projects"]); assert.equal(globalThis.__d1.uses, 0);
});

test("on: every person sees the same as before in every list and page, without asking the database for requests or proposals", async () => {
  await admin(`insert into user_blocks values('${BETO}','${LUIS}');insert into direct_conversations(client_id,professional_id,last_message_at) values('${ANA}','${P_CARLA}',now())`);
  await on(); for (const person of EVERYONE) { const [now, today] = [await everything(person), await fromDatabase(() => everything(person))]; for (const k of Object.keys(today)) assert.deepEqual(now[k], today[k], `${person} ${k}`); }
  asked.length = 0; assert.equal((await mine(ANA)).projects.length, 4); assert.equal((await call(BETO, "received")).requests.length, 3); await call(ANA, "connections"); await call(BETO, "activity"); assert.equal((await page(ANA, 103)).solicitud.proposals.length, 2); assert.equal((await page(CARLA, 103)).solicitud.own.status, "declined");
  // The board has its own copy (tableros), off here: one question of each page is of the board. The third: "is it Carla's own?", which the
  // copy denies and the database confirms.
  assert.deepEqual(askedRequests(), ["projects", "projects", "projects"]);
});

test("an account without a name of its own shows the one kept with the request, which is read from the database only then", async () => {
  await on(); const views = async () => [await page(ANA, 103), await page(CARLA, 103)];
  asked.length = 0; await views(); const named = askedRequests().length;
  await admin(`update projects set client_name_snapshot='Nombre Guardado' where id='${uid(103)}';update profiles set full_name=null where id='${ANA}'`); asked.length = 0;
  const [now, extra] = [await views(), askedRequests().length - named], today = await fromDatabase(views); assert.deepEqual(now, today); assert.ok(today.every((x) => JSON.stringify(x).includes("Nombre")), JSON.stringify(today)); assert.ok(extra > 0 && extra <= 2);
});

test("another account sees nothing that is not theirs, off and on", async () => {
  for (const mode of ["off", "on"]) {
    if (mode === "on") await on();
    const ids = async (p) => (await mine(p)).projects?.map((x) => Number(x.id.slice(0, 8))).sort();
    assert.deepEqual([await ids(ANA), await ids(LUIS), await ids(BETO)], [[101, 102, 103, 104], [106, 107], []], mode);
    const received = async (p) => (await call(p, "received")).requests?.map((x) => Number(x.id.slice(0, 8))).sort();
    assert.deepEqual([await received(ANA), await received(BETO), await received(CARLA), await received(SUSP)], [[], [101, 102, 103], [101, 103, 104], [107]], mode);
    // A private request: its client and the professional it was sent to. Nobody else, not even by the short address.
    for (const short of [false, true]) { for (const p of [LUIS, CARLA, SUSP, ADMIN, null]) assert.equal(await page(p, 102, short), "not found", `${mode} ${p}`); assert.equal((await page(ANA, 102, short)).solicitud.viewer, "owner"); assert.equal((await page(BETO, 102, short)).solicitud.viewer, "pro"); }
    for (const p of [LUIS, BETO, null]) assert.equal(await page(p, 104), "not found", `closed and off the board, ${mode}`);
    // The proposals: all of them to whoever asked, their own to each professional, none to the rest; the photos, not to a visitor or another client.
    assert.deepEqual((await page(ANA, 101)).solicitud.proposals.map((x) => x.id), [uid(201), uid(202)]);
    for (const [p, n] of [[BETO, 201], [CARLA, 202]]) { const v = (await page(p, 101)).solicitud; assert.equal(v.own.id, uid(n)); assert.equal(v.proposals, undefined); assert.ok(!JSON.stringify(v).includes(`Propuesta ${n === 201 ? 202 : 201}`)); }
    for (const p of [LUIS, null]) { const v = (await page(p, 101)).solicitud; assert.deepEqual([v.proposals, v.own, v.photos], [undefined, undefined, []]); assert.ok(!JSON.stringify(v).includes("Propuesta 2")); }
    // Suspended: only their own, and they cannot send another.
    const s = (await page(SUSP, 101)).solicitud; assert.equal(s.sinPermiso, true); assert.equal(s.proposals, undefined); assert.equal((await call(SUSP, "proposals", "POST", { body: { projectId: uid(101), price: 1, startWhen: "today", message: "hola" } })).status, 403);
    // Without a session.
    for (const r of ["received", "connections", "activity"]) assert.equal((await call(null, r)).status, 401, r); assert.equal((await mine(null)).status, 401);
    assert.ok(!JSON.stringify([await call(LUIS, "connections"), await call(CARLA, "activity")]).includes("Solicitud 103"));
    // Nobody changes what is not theirs.
    const before = JSON.stringify([await many("select * from projects order by id"), await many("select * from proposals order by id")]);
    for (const p of [LUIS, BETO, null]) { for (const body of [{ id: uid(101), status: "cancelled" }, { id: uid(101), action: "edit", categoryId: "x", description: "y" }, { id: uid(104), action: "archive" }]) assert.ok([401, 403].includes((await call(p, "requests", "PATCH", { body })).status)); assert.ok([401, 403].includes((await call(p, "requests", "DELETE", { query: `?id=${uid(104)}` })).status)); assert.ok([401, 403].includes((await call(p, "proposals", "PATCH", { body: { action: "choose", proposalId: uid(201) } })).status)); }
    assert.equal(JSON.stringify([await many("select * from projects order by id"), await many("select * from proposals order by id")]), before, mode);
  }
});

test("whoever blocked a client does not open their request, as before", async () => {
  await on(); assert.equal((await page(BETO, 102)).solicitud.viewer, "pro"); await admin(`insert into user_blocks values('${BETO}','${ANA}')`); assert.equal(await page(BETO, 102), "not found"); assert.equal(await fromDatabase(() => page(BETO, 102)), "not found");
});

test("on: a closed account and a missing second factor read nothing private, and a check that fails is not an answer", async () => {
  await on(); const routes = async (p) => [(await mine(p)).status, ...(await Promise.all([call(p, "received")])).map((r) => r.status), (await call(p, "connections")).status, (await call(p, "activity")).status];
  assert.deepEqual(await routes(CLOSED), [401, 401, 401, 401]); assert.equal(await page(CLOSED, 108), "not found"); assert.equal((await page(CLOSED, 101)).solicitud.viewer, "guest");
  for (const p of [{ id: ANA, totp: true }, ADMIN]) assert.deepEqual(await routes(p), [403, 403, 403, 403]); assert.equal(await page({ id: ANA, totp: true }, 102), "not found");
  assert.deepEqual(await routes({ id: ANA, totp: true, aal: "aal2" }), [200, 200, 200, 200]); assert.equal((await page({ id: ANA, totp: true, aal: "aal2" }, 102)).solicitud.viewer, "owner");
  const db = globalThis.__db; globalThis.__db = { ...db, from: (t) => (t === "profiles" ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "down" } }) }) }) } : db.from(t)) };
  assert.equal((await mine(ANA)).status, 503); assert.equal((await page(ANA, 102)).solicitud, undefined);
});

test("what each person writes is in the copy when the answer leaves", async () => {
  await on(); const ok = async (...a) => { const r = await call(...a); assert.equal(r.status, 200, JSON.stringify(r)); await same(JSON.stringify(a)); return r; };
  const sent = await ok(LUIS, "requests", "POST", { body: { guided: true, targetProfessionalId: P_CARLA, categoryId: "plomeria", description: "Una fuga", guidedAnswers: await answers() } });
  assert.ok(copy("projects").some((p) => p.id === sent.id)); assert.ok((await call(CARLA, "received")).requests.some((r) => r.id === sent.id && r.direct));
  const body = { projectId: sent.id, price: 5000, startWhen: "today", message: "Puedo hoy" }; await ok(CARLA, "proposals", "POST", { body }); await ok(CARLA, "proposals", "POST", { body: { ...body, price: 6000 } }); assert.equal(copy("proposals").find((p) => p.project_id === sent.id).price, 6000);
  await ok(ANA, "proposals", "PATCH", { body: { action: "choose", proposalId: uid(202) } }); assert.deepEqual(copy("proposals").filter((p) => p.project_id === uid(101) && !p.withdrawn_at).map((p) => [p.id, p.status]).sort(), [[uid(201), "declined"], [uid(202), "accepted"]]);
  await ok(ANA, "requests", "PATCH", { body: { id: uid(102), action: "edit", categoryId: "plomeria", description: "Otro texto", guidedAnswers: await answers() } }); await ok(ANA, "requests", "PATCH", { body: { id: uid(102), status: "cancelled" } }); await ok(ANA, "requests", "PATCH", { body: { id: uid(102), action: "archive" } });
  await ok(ANA, "requests", "PATCH", { body: { id: uid(103), status: "cancelled" } }); await ok(ANA, "requests", "PATCH", { body: { id: uid(103), status: "open" } }); assert.ok(copy("proposals").filter((p) => p.project_id === uid(103)).every((p) => p.status === "pending"));
  await ok(ANA, "requests", "DELETE", { query: `?id=${uid(104)}` }); assert.ok(!copy("proposals").some((p) => p.id === uid(206)));
  globalThis.__admin = { id: ADMIN }; await ok(ADMIN, "moderation", "POST", { body: { kind: "project", id: uid(101), action: "hide", reason: "Motivo de prueba" } }); await ok(ADMIN, "edit", "PATCH", { body: { kind: "project", id: uid(103), title: "Título corregido", description: "Descripción corregida por el equipo" } });
});
test("a quote asked twice with its key is one request; changed, or of somebody else, it is not taken for the first", async () => {
  const key = "00000000-0000-4000-a000-000000000001", body = { guided: true, targetProfessionalId: P_CARLA, categoryId: "plomeria", description: "Una fuga", guidedAnswers: await answers(), sendKey: key };
  const count = async () => Number((await many("select count(*) n from projects"))[0].n), before = await count(), ask = (person, x = {}) => call(person, "requests", "POST", { body: { ...body, ...x } });
  globalThis.__cards = [];
  assert.equal((await ask(LUIS)).id, key); assert.equal((await ask(LUIS)).id, key); assert.equal(await count(), before + 1);
  assert.deepEqual(globalThis.__cards, [[key, ["quote_request", key]], [key, ["quote_request", key]]], "the card goes with the same key: the chat keeps one");
  for (const r of [await ask(LUIS, { description: "Otra fuga" }), await ask(ANA)]) { assert.equal(r.status, 500); assert.equal(r.id, undefined); }
  assert.equal(await count(), before + 1); assert.notEqual((await ask(LUIS, { sendKey: undefined })).id, key); assert.equal(await count(), before + 2);
});
async function answers() { const { guidedSetFor } = await questions; return Object.fromEntries(guidedSetFor("plomeria").questions.map((q) => [q.id, q.options[0].id])); }
const questions = build({ entryPoints: ["src/lib/projects/guided-questions.ts"], bundle: true, write: false, format: "esm", tsconfig: "tsconfig.json" }).then((o) => import(`data:text/javascript;base64,${Buffer.from(o.outputFiles[0].text).toString("base64")}`));

test("closing for inactivity is decided with the database, never with a copy that is behind", async () => {
  const old = ago(40); await admin(`update projects set updated_at='${old}',created_at='${old}' where id in('${uid(101)}','${uid(102)}');update proposals set created_at='${old}' where project_id='${uid(101)}'`); await on();
  // Moved a moment ago, not copied yet.
  await admin(`update projects set updated_at=now() where id='${uid(101)}'`);
  const status = Object.fromEntries((await mine(ANA)).projects.map((p) => [p.id, p.status])); assert.deepEqual([status[uid(101)], status[uid(102)]], ["open", "cancelled"]); assert.equal((await many(`select status from projects where id='${uid(101)}'`))[0].status, "open"); await same();
  assert.equal((await many("select count(*)::int n from notifications where type='project_cancelled'"))[0].n, 1); await mine(ANA); assert.equal((await many("select count(*)::int n from notifications where type='project_cancelled'"))[0].n, 1);
});

test("what only SQL writes arrives with the next minute, only when a copied column changed, and a new one opens before that", async () => {
  await on(); const notes = async () => (await many("select distinct k from area_sync_log where area='solicitudes'")).map((r) => Number(JSON.parse(r.k)[0].slice(0, 8))).sort();
  for (const [sql, touched] of [[`update projects set status='completed' where id='${uid(103)}'`, [103]], [`update projects set client_identity_status='verified',client_phone_snapshot='1',budget_max=2 where id='${uid(103)}'`, []], [`update proposals set withdrawn_at=now() where id='${uid(201)}'`, [201]], [`update proposals set professional_name_snapshot='x',updated_at=now() where id='${uid(201)}'`, []], [`delete from proposals where id='${uid(202)}'`, [202]]]) { await admin(sql); assert.deepEqual(await notes(), touched, sql); await run(); await same(sql); }
  await admin(request(120, { allow_direct_contact: false, target_professional_id: P_CARLA })); assert.equal((await page(ANA, 120)).solicitud.viewer, "owner"); assert.equal((await page(CARLA, 120)).solicitud.viewer, "pro"); assert.equal(await page(LUIS, 120), "not found");
});

test("an account that is deleted leaves the copy, with its requests and proposals", async () => {
  await on(); await admin(`delete from auth.users where id='${ANA}'`); assert.equal(await app.refreshAreas(), true); await same(); assert.ok(!JSON.stringify(TABLES.map(copy)).includes(ANA)); assert.deepEqual(copy("proposals").map((p) => p.project_id), [uid(106)]);
  await admin(`delete from auth.users where id='${CLOSED}'`); await app.refreshAreas(); await same(); assert.equal(copy("proposals").length, 0); await admin(`delete from auth.users where id='${SUSP}'`); await app.refreshAreas(); await same(); assert.equal(copy("projects").find((p) => p.id === uid(107)).target_professional_id, null);
});

test("an incomplete, old, foreign, held or broken copy is not used, and READ off goes back at once", async () => {
  await on(); const used = async () => { asked.length = 0; const r = await mine(ANA); assert.equal(r.projects.length, 4); return !askedRequests().length; }; assert.equal(await used(), true);
  for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000]]) { const good = state(k); setState(k, bad); assert.equal(await used(), false, k); setState(k, good); assert.equal(await used(), true); }
  globalThis.__jar.set("ccr_escritura", "1"); assert.equal(await used(), false, "whoever wrote something that could not be copied"); globalThis.__jar = jar();
  assert.equal(await fromDatabase(used), false); globalThis.__d1 = { prepare: globalThis.__d1.prepare, batch: async () => { throw new Error("down"); } }; assert.equal(await used(), false); globalThis.__d1 = undefined; assert.equal(await used(), false);
});

test("without 826 or its tables of D1 nothing changes; it can be undone and applied again", async () => {
  const objects = async () => (await many("select (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid where t.tgname like 'area_sync_note%' and c.relname in('projects','proposals'))::int t,(select count(*) from area_sync_tables where area='solicitudes')::int a"))[0], undo = readFileSync(UNDO826, "utf8");
  assert.deepEqual(await objects(), { t: 6, a: 2 }); for (let i = 0; i < 2; i++) { await admin(undo); assert.deepEqual(await objects(), { t: 0, a: 0 }); } await admin(`update projects set title='Sin copia' where id='${uid(101)}'`); await admin(readFileSync(SQL826, "utf8")); assert.deepEqual(await objects(), { t: 6, a: 2 });
  process.env.REQUESTS_D1_SYNC = process.env.REQUESTS_D1_READ = "1"; await start(base.before); await run().catch(() => {}); assert.equal((await mine(ANA)).projects.length, 4);
  await start(base.after); globalThis.__d1 = d1(FILES.filter((f) => !/^(0016|0041|0071)/.test(f))); await run().catch(() => {}); assert.equal((await mine(ANA)).projects.length, 4); assert.equal((await call(ANA, "requests", "PATCH", { body: { id: uid(102), status: "cancelled" } })).status, 200);
});

test("only these files read the copy, every write of the site passes through it, and the deploy carries its switches", () => {
  const files = readdirSync("src", { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => [f, readFileSync(`src/${f}`, "utf8")]);
  assert.deepEqual(files.filter(([f, t]) => /(readArea|queryArea|areaRead)\(\s*["']solicitudes["']/.test(t) && !f.startsWith("lib/data-d1/")).map(([f]) => f), ["lib/projects/copia.ts"]);
  assert.deepEqual(files.filter(([f, t]) => /\b(lectorDeSolicitudes|unaSolicitud)\(/.test(t) && f !== "lib/projects/copia.ts").map(([f]) => f).sort(), ["app/api/client/connections/route.ts", "app/api/projects/recibidas/route.ts", "app/api/projects/route.ts", "lib/dashboard/in-app-activity.ts", "lib/projects/proposals-server.ts", "lib/queries/proyectos-publicos.ts"]);
  // The state of the identity of a client is not copied. The name of the table in publication-edit is a variable: tested above.
  const loose = [], inside = (t, i) => { const from = t.lastIndexOf("writeArea(", i); if (from < 0 || !t.slice(from, from + 60).includes('"solicitudes"')) return false; let depth = 0; for (const c of t.slice(from + 9, i)) { depth += c === "(" ? 1 : c === ")" ? -1 : 0; if (!depth) return false; } return true; };
  for (const [f, t] of files) for (const m of t.matchAll(/\.from\("(?:projects|proposals)"\)\s*\.(?:insert|update|delete|upsert)\(.{0,60}/gs)) if (!inside(t, m.index) && !/client_identity_status:|insert\(fila\)\.select\("id, created_at"\)/.test(m[0])) loose.push(`${f}: ${m[0]}`);
  assert.deepEqual(loose, []); assert.equal((readFileSync("src/app/api/projects/route.ts", "utf8").match(/writeArea\([^)]*\) => insertar\(/g) ?? []).length, 2);
  // What decides a write reads the database.
  assert.ok(!/loadProjectExtras\([^)]*true\)|lectorDeSolicitudes|unaSolicitud/.test(readFileSync("src/app/api/projects/proposals/route.ts", "utf8")));
  for (const k of ["REQUESTS_D1_SYNC", "REQUESTS_D1_READ"]) assert.ok(readFileSync(".github/workflows/cloudflare-compatibility.yml", "utf8").includes(`${k}: \${{ vars.${k} }}`)); assert.match(readFileSync("scripts/cloudflare/data-d1-binding.mjs", "utf8"), /"REQUESTS"/);
});
