// Run: node --test tests/direct-chat/empleos-d1.test.mjs
// The jobs that a person published and the applications to them, from their copy (docs/infra/empleos-d1.md): the tables and permissions of 150, 660 and
// 775, 808, 809 and 828 as shipped, on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the application's own page and routes with the
// switches off and on. A session asks as `authenticated`, with the row security of the migrations. Never a hosted database.
import assert from "node:assert/strict";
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

// ── The application, with its database, its accounts, its screens and its Worker replaced. The session door is the real one ──
const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "@/lib/supabase/server": "export const createClient=async()=>globalThis.__session();export const hasSupabaseServerConfig=()=>true;",
  "@/lib/moderation/admin": "export const privateHeaders={};export const moderationAccess=async()=>globalThis.__admin?{admin:globalThis.__admin,db:globalThis.__session()}:null;export const getModerationAdmin=async()=>globalThis.__admin;",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;", "@/lib/after-response": "export const despuesDeResponder=()=>{};", "@/lib/jobs/aviso-de-vacante": "export const avisarVacanteAProfesionales=async()=>{};export const destinatariosDeVacante=async()=>[];",
  "@/lib/moderation/files": "export const scanUpload=async()=>{};export const quarantinedPaths=async()=>new Set();", "@/lib/files": "export const fileBucket=()=>({upload:async()=>({error:null}),remove:async()=>({}),download:async()=>({data:new Blob(['%PDF']),error:null})});",
  "next-intl/server": "export const getTranslations=async()=>(k)=>k;export const getLocale=async()=>'es';", "next/navigation": "export const redirect=(to)=>{throw new Error('redirect '+to)};export const notFound=()=>{throw new Error('not found')};", "next/cache": "export const revalidatePath=()=>{};export const revalidateTag=()=>{};",
  "next/server": "export class NextResponse extends Response{static json(b,i){return Response.json(b,i)}};export class NextRequest extends Request{};export const after=()=>{};",
  "next/headers": "export const cookies=async()=>globalThis.__jar;export const headers=async()=>new Headers();", "@/i18n/navigation": "export const Link='a';", "lucide-react": "export const ArrowLeft='i';",
};
// Screens, messages to people, statistics and audit: whatever they are asked for is a function that answers nothing.
const ANY = /^@\/(components\/|hooks\/|lib\/(notifications\/(?!copia)|analytics|audit|push|email|cache|cv\/(pdf-documento|jspdf-node)|localized-notification))/;
const NOTHING = "const f=(k)=>Object.assign(async()=>null,{key:k});module.exports=Object.create(new Proxy({},{get:(_,k)=>typeof k==='string'&&k!=='__esModule'&&k!=='then'?f(k):undefined}));";
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : ANY.test(a.path) ? { path: a.path, namespace: "any" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] })); b.onLoad({ filter: /.*/, namespace: "any" }, () => ({ contents: NOTHING, loader: "js" }));
} };
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas} from './src/lib/data-d1';
 export * as page from './src/app/[locale]/empleos/mis-empleos/page';export * as posts from './src/app/api/jobs/posts/route';export * as applications from './src/app/api/jobs/applications/route';export * as file from './src/app/api/jobs/applications/[id]/documento/route';
 export * as moderation from './src/app/api/admin/moderacion/route';export * as edit from './src/app/api/admin/publication-edit/route';export * as panel from './src/app/api/admin/marketplace/route';`;
const bundled = await build({ stdin: { contents: SOURCE, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react", "react/*", "sharp"], banner: { js: `import{createRequire as __cr}from"node:module";const require=__cr(${JSON.stringify(import.meta.url)});` } });
const folder = mkdtempSync(join(tmpdir(), "empleos-d1-")); let copies = 0;
const load = () => { const file = join(folder, `app${copies++}.mjs`); writeFileSync(file, bundled.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react(?:\/[\w-]+)?)"/g, (_, m) => `from "${import.meta.resolve(m.startsWith("react") ? m : `${m}.js`)}"`)); return import(file); };
let app = await load();
const TABLES = app.AREAS.empleos.tables, SQL828 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/828_job_copies.sql`).find((f) => existsSync(f)), UNDO828 = "docs/infra/rollback/828_job_copies.sql";

// ── Supabase ──
const migration = (n) => readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8");
const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb", date: "date" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;grant usage on schema auth to anon,authenticated,service_role;create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.person',true),'')::uuid$$;create function auth.role() returns text language sql stable as $$select current_user::text$$;
   create table profiles(id uuid primary key references auth.users(id) on delete cascade,full_name text,avatar_url text,email text,phone text,role text default 'client',is_disabled boolean default false);
   create table professionals(id uuid primary key,profile_id uuid references profiles(id) on delete cascade,slug text,business_name text,verification_status text,whatsapp text,is_banned boolean default false);
   create table professional_offers(id uuid primary key,professional_id uuid,whatsapp text);create table user_blocks(blocker_id uuid,blocked_id uuid);
   create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid,title text,message text,data jsonb,type text,read boolean default false,created_at timestamptz default now());
   create table direct_conversations(id uuid primary key default gen_random_uuid(),client_id uuid,professional_id uuid,professional_profile_id uuid,subject text,contexts jsonb,status text default 'open',last_message_at timestamptz);create table direct_messages(id uuid primary key default gen_random_uuid(),conversation_id uuid);
   create table moderation_restrictions(user_id uuid,expires_at timestamptz);create table moderation_holds(target_type text,target_id uuid,active boolean);create table moderation_photo_holds(professional_id uuid,active boolean,url text);
   create table moderation_actions(actor_id uuid,target_type text,target_id uuid,action text,reason text,before_data jsonb,after_data jsonb);create function content_is_held(text,uuid) returns boolean language sql as 'select false';create function admin_can_moderate() returns boolean language sql stable as $$select auth.uid() is null or auth.uid()='${uid(9)}'$$;
   alter default privileges in schema public grant all on tables to service_role;grant select on all tables in schema public to anon,authenticated;grant all on all tables in schema public to service_role;`);
  for (const n of ["150", "153", "154", "156", "157", "209"]) await pg.exec(migration(n)); await pg.exec("grant select,insert,update,delete on job_posts,job_applications to anon,authenticated;");
  await pg.exec(migration("660")); await pg.exec(migration("775")); await pg.exec("create trigger moderation_jobs before insert or update on public.job_posts for each row execute function public.enforce_moderation_write()");
  const cat = migration("808"); for (const [, t] of cat.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(app.TABLES[t]).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  // The tables of 809 are of the directory; only its functions matter here.
  await pg.exec(cat); for (const t of app.AREAS.resenas.tables) await pg.exec(`create table ${t}(${Object.entries(app.TABLES[t]).map(([c, k]) => `${c} ${kinds[k]}`)})`); await pg.exec(migration("809"));
  const before = await pg.dumpDataDir("none"); await pg.exec(readFileSync(SQL828, "utf8")); const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

let pg, asked;
const many = async (sql, args) => (await pg.query(sql, args)).rows;
const admin = async (sql) => { await pg.exec(`reset role;${sql};set role service_role`); };
/** `own`: with the row security of the person in session. */
const as = (own, sql, args) => (own ? pg.transaction(async (tx) => { await tx.exec(`set local role authenticated;select set_config('test.person','${globalThis.__who?.id ?? ""}',true)`); return (await tx.query(sql, args)).rows; }) : many(sql, args));
const LINK = { "professionals profiles": ["profile_id", "id"], "job_posts professionals": ["employer_id", "id"], "job_posts employer_profiles": ["employer_profile_id", "id"], "job_posts job_applications": ["id", "job_id", true], "job_applications job_posts": ["job_id", "id"], "job_applications profiles": ["applicant_id", "id"] };
const split = (s) => { const out = []; let depth = 0, from = 0; for (let i = 0; i <= s.length; i++) { if (s[i] === "(") depth++; if (s[i] === ")") depth--; if (i === s.length || (s[i] === "," && !depth)) { out.push(s.slice(from, i).trim()); from = i + 1; } } return out.filter(Boolean); };
let alias = 0;
const json = (table, t, cols) => cols === "*" ? `to_jsonb(${t})` : `jsonb_build_object('_',1)${split(cols).map((c) => { const m = /^(\w+)(?:!\w+)?\((.*)\)$/s.exec(c); if (!m) return `||jsonb_build_object('${c}',${t}.${c})`; const [mine, theirs, list] = LINK[`${table} ${m[1]}`], a = `e${alias++}`, one = json(m[1], a, m[2]); return `||jsonb_build_object('${m[1]}',(select ${list ? `coalesce(jsonb_agg(${one}),'[]')` : one} from ${m[1]} ${a} where ${a}.${theirs}=${t}.${mine}))`; }).join("")}`;
const clean = (v) => (Array.isArray(v) ? v.map(clean) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== "_").map(([k, x]) => [k, clean(x)])) : v);
function client(own = false) {
  const wrong = (e) => ({ data: null, error: { message: e.message, code: e.code } });
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "id", max = null, single = false, write = null;
    const bind = (v) => { args.push(v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v); return `$${args.length}`; }, add = (sql, v) => { where.push(sql.replace("?", bind(v))); return q; };
    const q = {
      select(c) { cols = c ?? "*"; return q; }, eq: (c, v) => add(`t.${c}=?`, v), neq: (c, v) => add(`t.${c}<>?`, v), in: (c, v) => add(`t.${c}::text=any(?::text[])`, v), is(c) { where.push(`t.${c} is null`); return q; }, order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}`); return q; }, limit(n) { max = n; return q; },
      maybeSingle() { single = true; return q; }, single() { single = true; return q; }, insert(r) { write = ["insert", r]; return q; }, update(r) { write = ["update", r]; return q; }, delete() { write = ["delete"]; return q; },
      async run() {
        asked.push(`${own ? "session " : ""}${write ? `${write[0]} ` : ""}${table}`);
        try {
          const w = where.length ? ` where ${where.join(" and ")}` : ""; let sql;
          if (write?.[0] === "insert") { const rows = [write[1]].flat(); sql = `insert into ${table} as t(${Object.keys(rows[0])}) values ${rows.map((r) => `(${Object.values(r).map(bind)})`)} returning ${json(table, "t", "id")} j`; }
          else if (write?.[0] === "update") { const set = Object.entries(write[1]).map(([c, v]) => `${c}=${bind(v)}`); sql = `update ${table} t set ${set}${w} returning ${json(table, "t", table === "job_posts" ? "id,status" : "id")} j`; } else if (write) sql = `delete from ${table} t${w} returning to_jsonb(t) j`;
          else sql = `select ${json(table, "t", cols)} j from ${table} t${w}${order.length ? ` order by ${order}` : ""}${max === null ? "" : ` limit ${max}`}`;
          let rows = clean((await as(own, sql, args)).map((r) => r.j));
          if (write?.[0] === "insert" && table === "job_posts") rows = clean((await many("select jsonb_build_object('id',id,'status',status) j from job_posts where id=$1", [rows[0].id])).map((r) => r.j));
          // !inner
          if (cols.includes("job_posts!inner")) rows = rows.filter((r) => r.job_posts);
          return { data: single ? rows[0] ?? null : rows, error: null };
        } catch (e) { return wrong(e); }
      },
      then: (ok, no) => q.run().then(ok, no),
    };
    return q;
  };
  const rpc = (name, a = {}) => {
    const keys = Object.keys(a), run = async () => {
      asked.push(name);
      if (name === "moderate_content") { await admin(`update job_posts set status='paused' where id='${a.p_id}'`); return { data: {}, error: null }; }
      if (name === "send_direct_message_atomic") return { data: [{}], error: null };
      try { if (name === "my_employer_profile") return { data: (await as(own, "select * from my_employer_profile()"))[0] ?? null, error: null }; return { data: (await as(own, `select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}`)}) j`, keys.map((k) => a[k])))[0].j, error: null }; } catch (e) { return wrong(e); }
    };
    return { maybeSingle: run, then: (ok, no) => run().then(ok, no) };
  };
  return { from, rpc };
}
const rpc = async (name, a) => { const r = await client().rpc(name, a); if (r.error) throw new Error(r.error.message); return r.data; };
/** The session of the person in `globalThis.__who`: {id, totp?, aal?}. */
const session = () => { const who = globalThis.__who, user = who && { id: who.id, email: null, user_metadata: {}, factors: who.totp ? [{ factor_type: "totp", status: "verified" }] : [] }; return { ...client(true), auth: { getSession: async () => ({ data: { session: who ? { access_token: `t-${who.id}-${who.aal}`, expires_at: Date.now() / 1000 + 600 } : null } }), getUser: async () => ({ data: { user }, error: null }), getClaims: async () => ({ data: { claims: { sub: who?.id, aal: who?.aal ?? "aal1" } }, error: null }) } }; };

// ── D1 ──
const FILES = readdirSync("cloudflare/d1/datos/migrations").filter((f) => f.endsWith(".sql")).sort();
function d1(files = FILES) {
  const sql = new DatabaseSync(":memory:"); for (const f of files) sql.exec(readFileSync(`cloudflare/d1/datos/migrations/${f}`, "utf8"));
  const db = { sql, uses: 0, prepare: (text) => { db.uses++; const make = (values = []) => ({ bind: (...v) => make(v), now: () => (/^\s*select/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }), all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }) }); return make(); },
    batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const copy = (table) => globalThis.__d1.sql.prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));
const state = (k) => globalThis.__d1.sql.prepare("select v from copy_state where area='empleos' and k=?").get(k)?.v;
const setState = (k, v) => globalThis.__d1.sql.prepare("update copy_state set v=? where area='empleos' and k=?").run(String(v), k);
const sorted = (rows) => rows.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();
/** Both tables of the copy hold exactly what the source has, in the columns that are copied. */
const same = async (what) => { for (const t of TABLES) assert.deepEqual(sorted(copy(t)), sorted((await many(`select ${json(t, "t", Object.keys(app.TABLES[t]).join(","))} j from ${t} t`)).map((r) => clean(r.j))), `${t} ${what ?? ""}`); };

// ── The people: two professionals and a client who hire, one suspended, one closed, two applicants, somebody else, an administrator ──
const [EVA, OTTO, CLARA, SUSP, CLOSED, ANA, LUIS, NADIE, ADMIN] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(uid), [P_EVA, P_OTTO, P_SUSP, P_CLOSED, E_CLARA] = [11, 12, 14, 15, 23].map(uid);
const text = (v) => (v === null ? "null" : typeof v === "number" || typeof v === "boolean" ? String(v) : `'${String(v).replaceAll("'", "''")}'`), insert = (t, r) => `insert into ${t}(${Object.keys(r)}) values(${Object.values(r).map(text)})`;
const ago = (days) => new Date(Date.now() - days * 86_400_000).toISOString().replace("Z", "123Z");
const job = (n, r = {}) => insert("job_posts", { id: uid(n), employer_id: P_EVA, title: `Empleo ${n}`, description: `Descripción "ñ" 🙂 ${"x".repeat(30)}`, requirements: "{uno,\"dos, tres\"}", employment_type: "full_time", workplace_type: "onsite", location_label: "Heredia", salary_min: 500000 + n, show_salary: false, contact_whatsapp: "8444-0009", application_deadline: n % 2 ? "2031-05-06" : null, screening_questions: '[{"id":"q1","tipo":"texto","texto":"¿Por qué?","obligatoria":false}]', created_at: ago((n % 100) / 10), ...r });
const application = (n, on, person, r = {}) => insert("job_applications", { id: uid(n), job_id: uid(on), applicant_id: person, status: "submitted", note: `Nota ${n}`, answers: '[{"id":"q1","pregunta":"¿Por qué?","tipo":"texto","respuesta":"Sí"}]', cv_source: "builder", cv_snapshot: '{"cv":{"nombre":"Hoja De Vida Privada"}}', letter_source: "builder", letter_snapshot: '{"carta":{"texto":"Carta Privada"}}',
  phone: "8444-0001", applicant_email: "postula@privado.test", resume_url: "https://hoja.privada/1", portfolio_url: "https://hoja.privada/2", created_at: ago((n % 100) / 10), ...r });
const UPLOAD = { cv_source: "upload", cv_snapshot: null, cv_file_path: "ruta-privada/cv.pdf", cv_file_mime: "application/pdf", letter_source: "none", letter_snapshot: null };
const SEED = [...[EVA, OTTO, CLARA, SUSP, CLOSED, ANA, LUIS, NADIE, ADMIN].map((id) => insert("auth.users", { id })),
  ...[[EVA, "Eva"], [OTTO, "Otto"], [CLARA, "Clara"], [SUSP, "Sara"], [CLOSED, "Ciro"], [ANA, "Ana Mora"], [LUIS, ""], [NADIE, "Nadie"], [ADMIN, "Admin"]].map(([id, full_name]) => insert("profiles", { id, full_name, email: `${id}@privado.test`, phone: "8444-0002", role: id === ADMIN ? "admin" : "client", is_disabled: id === CLOSED })),
  ...[[P_EVA, EVA, "Taller Eva"], [P_OTTO, OTTO, null], [P_SUSP, SUSP, "Sara S.A."], [P_CLOSED, CLOSED, null]].map(([id, profile_id, business_name]) => insert("professionals", { id, profile_id, slug: `p${id.slice(6, 8)}`, business_name, whatsapp: "8444-0003", is_banned: id === P_SUSP, verification_status: "verified" })),
  insert("moderation_restrictions", { user_id: SUSP, expires_at: "2099-01-01" }), insert("employer_profiles", { id: E_CLARA, profile_id: CLARA, display_name: "Clara Contrata", whatsapp: "8444-0004" }), insert("direct_conversations", { id: uid(900), client_id: ANA, professional_id: P_EVA }),
  "set session_replication_role=replica", job(101), job(102, { status: "closed" }), job(103, { status: "draft" }), job(104, { employer_id: P_OTTO }), job(105, { employer_id: null, employer_profile_id: E_CLARA, approved_at: ago(1), approved_by: ADMIN }), job(106, { employer_id: null, employer_profile_id: E_CLARA, status: "closed", review_note: "Falta el horario" }), job(107, { employer_id: P_SUSP }), job(108, { employer_id: P_CLOSED, application_deadline: "2020-01-01" }),
  application(201, 101, ANA, { conversation_id: uid(900) }), application(202, 101, LUIS, { ...UPLOAD, status: "shortlisted" }), application(203, 102, ANA, { cv_source: null, cv_snapshot: null, letter_source: "none", letter_snapshot: null, note: null, cover_letter: "Carta Vieja de antes" }), application(204, 104, LUIS), application(205, 105, ANA), application(206, 105, LUIS, { status: "withdrawn", cv_source: null, cv_snapshot: null }), application(207, 107, ANA), application(208, 108, LUIS), application(209, 104, CLOSED), "set session_replication_role=origin"].join(";");
const PRIVATE = ["privado.test", "8444-", "Privada", "privada", "Carta Vieja"];
const EVERYONE = [EVA, OTTO, CLARA, SUSP, ANA, LUIS, NADIE, null];
const jar = () => { const m = new Map(); return { set: (k, v) => m.set(k, v), has: (k) => m.has(k), get: (k) => (m.has(k) ? { value: m.get(k) } : undefined) }; };
const start = async (dir) => { await pg?.close(); pg = new PGlite({ loadDataDir: dir }); await pg.exec("set timezone='UTC'"); await pg.exec(`${SEED};set role service_role`); };
beforeEach(async () => {
  for (const k of ["JOBS_D1_SYNC", "JOBS_D1_READ"]) delete process.env[k];
  await start(base.after); asked = []; Object.assign(globalThis, { __d1: d1(), __db: client(), __session: session, __who: null, __admin: null, __jar: jar() }); app = await load();
});
after(() => pg?.close());
const run = (now = Date.now) => app.syncArea(globalThis.__d1, rpc, "empleos", HOST, now);
async function on() {
  process.env.JOBS_D1_SYNC = "1";
  for (let i = 0; i < 8 && state("complete") !== "1"; i++) { const t = Date.now() + i * 60_000; assert.equal((await run(() => t)).reason, undefined); }
  assert.equal(state("complete"), "1"); setState("fresh_at", Date.now()); process.env.JOBS_D1_READ = "1"; asked.length = 0;
}
const fromDatabase = async (work) => { const kept = process.env.JOBS_D1_READ; delete process.env.JOBS_D1_READ; try { return await work(); } finally { if (kept) process.env.JOBS_D1_READ = kept; } };
const who = (p) => { globalThis.__who = p && (typeof p === "string" ? { id: p } : p); };
const send = async (person, route, method, { query = "", body, params } = {}) => { who(person); const form = body instanceof FormData; return app[route][method](new Request(`https://site.test/api/x${query}`, { method, headers: { origin: "https://site.test", ...(form ? {} : { "content-type": "application/json" }) }, ...(body ? { body: form ? body : JSON.stringify(body) } : {}) }), { params: Promise.resolve(params) }); };
const call = async (...a) => { const r = await send(...a); return { ...(await r.json()), status: r.status }; };
const byId = (rows) => [...rows].sort((a, b) => a.id.localeCompare(b.id));
/** The jobs of a professional, with who applied (the screen orders the applicants). */
const mine = async (p) => { const r = await call(p, "posts", "GET", { query: "?mine=1" }); return r.jobs ? { ...r, jobs: r.jobs.map((j) => ({ ...j, job_applications: byId(j.job_applications) })) } : r; };
const sent = (p) => call(p, "applications", "GET");
/** What the page "Mis empleos" gives to its screen, or why it does not. */
const page = async (p) => {
  who(p); let tree; try { tree = await app.page.default({ searchParams: Promise.resolve({}) }); } catch (e) { return e.message; }
  if (tree.type.key === "LoadFailedScreen") return "nothing";
  const { initialJobs, clientEmployer } = tree.props.children.find((c) => c.props?.initialJobs).props;
  return JSON.parse(JSON.stringify({ clientEmployer, jobs: initialJobs.map(({ job_applications: _raw, ...j }) => ({ ...j, applications: byId(j.applications) })) }));
};
const file = async (p, n) => (await send(p, "file", "GET", { params: { id: uid(n) } })).status;
const everything = async (p) => ({ mine: await mine(p), sent: await sent(p), page: await page(p) });
const n = (id) => Number(id.slice(0, 8)), ids = (rows) => rows?.map((x) => n(x.id)).sort();
const askedJobs = () => asked.filter((t) => /(job_posts|job_applications)$/.test(t));

test("the columns are the same in the application, D1 and the migration, and what is private never leaves the database", async () => {
  for (const { tbl, cols } of await many("select tbl,cols from area_sync_tables where area='empleos'")) {
    assert.deepEqual(cols, Object.keys(app.TABLES[tbl])); assert.deepEqual(d1().sql.prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((c) => !c.startsWith("_")), cols);
    for (const { c, d } of await many(`select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name='${tbl}'`)) if (cols.includes(c)) assert.equal(app.TABLES[tbl][c], d === "boolean" ? "bool" : d === "integer" || d === "smallint" ? "num" : d === "date" ? "date" : d === "jsonb" || d === "ARRAY" ? "json" : d === "text" ? "text" : "id", `${tbl}.${c}`);
  }
  await on(); await same(); const all = JSON.stringify(TABLES.map((t) => globalThis.__d1.sql.prepare(`select * from ${t}`).all())); assert.ok(all.includes("Nota 201")); for (const x of PRIVATE) assert.ok(!all.includes(x), x);
});

test("off: the same questions as before, and the copy untouched", async () => {
  process.env.JOBS_D1_READ = "1";
  const jobs = (await mine(EVA)).jobs; assert.equal(jobs.length, 3); assert.deepEqual(asked, ["session professionals", "job_posts", "session job_posts", "job_posts"]); asked.length = 0;
  await sent(ANA); assert.deepEqual(asked, ["job_applications"]); assert.equal(globalThis.__d1.uses, 0);
});

test("on: every person sees the same as before in every list, and only the number, the names and an old letter are asked", async () => {
  await admin(`insert into user_blocks values('${EVA}','${ANA}'),('${LUIS}','${P_OTTO}')`);
  await on(); for (const person of EVERYONE) { const [now, today] = [await everything(person), await fromDatabase(() => everything(person))]; for (const k of Object.keys(today)) assert.deepEqual(now[k], today[k], `${person} ${k}`); }
  asked.length = 0; const jobs = (await mine(EVA)).jobs;
  // The live check of the account, the names, the letter of the only application without a résumé, and the numbers of the jobs.
  assert.deepEqual([...asked].sort(), ["job_posts", "profiles", "session job_applications", "session professionals", "session profiles"]);
  assert.equal(jobs.find((j) => n(j.id) === 102).job_applications[0].cover_letter, "Carta Vieja de antes"); assert.equal(jobs[0].contact_whatsapp, "8444-0009"); assert.ok(!JSON.stringify(jobs).includes(ANA));
  asked.length = 0; const mySent = (await sent(ANA)).applications; assert.deepEqual(askedJobs(), []); assert.deepEqual(mySent.map((a) => a.employer).filter(Boolean).length, 4); assert.equal((await sent(LUIS)).applications.find((a) => n(a.id) === 208).closed, true);
});

test("another account sees nothing that is not theirs, off and on", async () => {
  for (const mode of ["off", "on"]) {
    if (mode === "on") await on();
    const jobs = async (p) => ids((await mine(p)).jobs), seen = async (p) => { const r = await page(p); return typeof r === "string" ? r : ids(r.jobs); }, applied = async (p) => ids((await sent(p)).applications);
    // The jobs, in any state: only whoever published them. The page of a professional shows the same as their panel.
    assert.deepEqual([await jobs(EVA), await jobs(OTTO), await jobs(CLARA), await jobs(ANA), await jobs(NADIE)], [[101, 102, 103], [104], [], [], []], mode);
    assert.deepEqual([await seen(EVA), await seen(OTTO), await seen(CLARA), await seen(ANA), await seen(NADIE)], [[101, 102, 103], [104], [105, 106], [], []], mode);
    // Who applied: only to the owner of that job, never to another employer nor to another applicant.
    const received = (r) => ids(r.jobs.flatMap((j) => j.job_applications ?? j.applications));
    assert.deepEqual([received(await mine(EVA)), received(await mine(OTTO)), received(await page(CLARA))], [[201, 202, 203], [204, 209], [205, 206]], mode);
    // What each one sent: their own, without what they withdrew.
    assert.deepEqual([await applied(ANA), await applied(LUIS), await applied(EVA), await applied(CLARA), await applied(NADIE)], [[201, 203, 205, 207], [202, 204, 208], [], [], []], mode);
    assert.ok(!/Nota|Empleo 104/.test(JSON.stringify(await sent(ANA))));
    // The contact of an applicant: only to a client who hires, of their own job and while it was not withdrawn; never to a professional.
    assert.deepEqual((await page(CLARA)).jobs.flatMap((j) => j.applications).map((a) => [n(a.id), a.contacto?.correo ?? null]), [[205, `${ANA}@privado.test`], [206, null]], mode); assert.ok(!JSON.stringify([await mine(EVA), await page(EVA)]).includes("privado.test"));
    // The documents: the applicant and the owner of the job.
    assert.deepEqual([await file(LUIS, 202), await file(EVA, 202)], [200, 200]); for (const p of [ANA, OTTO, CLARA, SUSP, NADIE, ADMIN]) assert.equal(await file(p, 202), 404, `${mode} ${p}`); assert.equal(await file(null, 202), 401);
    // Suspended: only their own, and they cannot publish.
    assert.deepEqual([await jobs(SUSP), await seen(SUSP), received(await mine(SUSP)), await applied(SUSP)], [[107], [107], [207], []], mode); assert.equal((await call(SUSP, "posts", "PATCH", { body: { id: uid(107), status: "paused" } })).status, 500);
    // Without a session.
    assert.deepEqual([(await mine(null)).status, (await sent(null)).status], [401, 401]); assert.match(await page(null), /^redirect .*login/);
    // Nobody changes what is not theirs.
    const before = JSON.stringify([await many("select * from job_posts order by id"), await many("select * from job_applications order by id")]);
    for (const p of [OTTO, CLARA, ANA, NADIE, null]) { assert.ok([401, 403].includes((await call(p, "posts", "PATCH", { body: { id: uid(101), status: "closed" } })).status)); assert.ok([401, 403].includes((await call(p, "posts", "DELETE", { query: `?id=${uid(102)}` })).status)); }
    for (const p of [OTTO, CLARA, NADIE, null]) for (const status of ["hired", "withdrawn"]) assert.ok([401, 404].includes((await call(p, "applications", "PATCH", { body: { id: uid(201), status } })).status)); assert.equal((await call(ANA, "applications", "PATCH", { body: { id: uid(201), status: "hired" } })).status, 400);
    assert.equal(JSON.stringify([await many("select * from job_posts order by id"), await many("select * from job_applications order by id")]), before, mode);
  }
});

test("a block gives nobody a list that is not theirs, and hides nothing that was seen before", async () => {
  await on(); await admin(`insert into user_blocks values('${ANA}','${OTTO}'),('${OTTO}','${ANA}'),('${EVA}','${LUIS}')`);
  assert.deepEqual([ids((await mine(OTTO)).jobs), ids((await sent(ANA)).applications), ids((await sent(LUIS)).applications)], [[104], [201, 203, 205, 207], [202, 204, 208]]); assert.ok(!JSON.stringify(await mine(OTTO)).includes("Ana Mora"));
  assert.deepEqual(await mine(EVA), await fromDatabase(() => mine(EVA)));
});

test("on: a closed account and a missing second factor read nothing, and a check that fails is not an answer", async () => {
  await on(); const all = async (p) => [(await mine(p)).status, (await sent(p)).status, await page(p)];
  assert.deepEqual(await all(CLOSED), [401, 401, "nothing"]);
  for (const p of [{ id: EVA, totp: true }, { id: ANA, totp: true }, ADMIN]) assert.deepEqual(await all(p), [403, 403, "nothing"]);
  const second = { id: EVA, totp: true, aal: "aal2" }; assert.equal((await mine(second)).jobs.length, 3); assert.equal((await sent(second)).status, 200); assert.equal((await page(second)).jobs.length, 3);
  const db = globalThis.__db; globalThis.__db = { ...db, from: (t) => (t === "profiles" ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "down" } }) }) }) } : db.from(t)) };
  assert.deepEqual(await all(EVA), [503, 503, "nothing"]);
});

const POST = (r = {}) => ({ title: "Empleo nuevo", description: "Una descripción que pasa de treinta letras.", responsibilities: [], requirements: ["uno"], benefits: [], salary_min: 1, salary_max: null, openings: 1, application_deadline: null, employment_type: "full_time", experience_level: "any", workplace_type: "remote", salary_period: "monthly", currency: "CRC", show_salary: false, status: "published", contact_whatsapp: "88887777", screening_questions: [], ...r });
const applyTo = (id) => { const f = new FormData(); for (const [k, v] of Object.entries({ jobId: id, cvSource: "upload", letterSource: "none", note: "Quiero el puesto", answers: "[]" })) f.set(k, v); f.set("cvFile", new File(["%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"], "cv.pdf", { type: "application/pdf" })); return f; };
test("what each person writes is in the copy when the answer leaves", async () => {
  await on(); const ok = async (...a) => { const r = await call(...a); assert.equal(r.status, 200, JSON.stringify(r)); assert.equal(state("hold"), "0"); await same(JSON.stringify(a)); return r; };
  const posted = await ok(EVA, "posts", "POST", { body: POST({ employer_id: P_EVA }) }); assert.ok((await mine(EVA)).jobs.some((j) => j.id === posted.id));
  await ok(EVA, "posts", "POST", { body: POST({ employer_id: P_EVA, id: posted.id, title: "Empleo cambiado" }) }); assert.equal(copy("job_posts").find((j) => j.id === posted.id).title, "Empleo cambiado");
  const client = await ok(CLARA, "posts", "POST", { body: POST({ employer_name: "Clara Contrata" }) }); assert.equal(copy("job_posts").find((j) => j.id === client.id).status, "pending_review");
  // Applying: both see it at once.
  const one = await ok(NADIE, "applications", "POST", { body: applyTo(posted.id) }); assert.ok(one.conversationId); assert.equal(copy("job_applications").find((a) => a.id === one.applicationId).conversation_id, one.conversationId);
  assert.deepEqual((await sent(NADIE)).applications.map((a) => a.title), ["Empleo cambiado"]); assert.equal((await mine(EVA)).jobs.find((j) => j.id === posted.id).job_applications[0].profiles.full_name, "Nadie");
  await ok(EVA, "applications", "PATCH", { body: { id: one.applicationId, status: "shortlisted" } }); assert.equal((await sent(NADIE)).applications[0].status, "shortlisted");
  await ok(NADIE, "applications", "PATCH", { body: { id: one.applicationId, status: "withdrawn" } }); assert.deepEqual((await sent(NADIE)).applications, []); assert.equal(copy("job_applications").find((a) => a.id === one.applicationId).cv_source, null);
  await ok(EVA, "posts", "PATCH", { body: { id: posted.id, status: "closed" } }); await ok(EVA, "posts", "DELETE", { query: `?id=${posted.id}` }); assert.ok(!copy("job_applications").some((a) => a.id === one.applicationId));
  globalThis.__admin = { id: ADMIN }; await ok(ADMIN, "moderation", "POST", { body: { kind: "job", id: uid(101), action: "hide", reason: "Motivo de prueba" } }); assert.equal(copy("job_posts").find((j) => j.id === uid(101)).status, "paused");
  await ok(ADMIN, "edit", "PATCH", { body: { kind: "job", id: uid(102), title: "Título corregido", description: "Descripción corregida por el equipo de ContrataCR" } });
  await ok(ADMIN, "panel", "PATCH", { body: { kind: "jobs", id: client.id, status: "closed", reason: "Falta el horario" } }); assert.equal(copy("job_posts").find((j) => j.id === client.id).status, "closed");
});

test("what only SQL writes arrives with the next minute, only when a copied column changed", async () => {
  await on(); const notes = async () => (await many("select distinct k from area_sync_log where area='empleos'")).map((r) => n(JSON.parse(r.k)[0])).sort();
  for (const [sql, touched] of [[`update job_applications set status='reviewing' where id='${uid(201)}'`, [201]], [`update job_applications set phone='1',applicant_email='x',cv_snapshot='{"cv":{}}',letter_snapshot='{}',cover_letter='otra' where id='${uid(201)}'`, []], [`delete from direct_conversations where id='${uid(900)}'`, [201]], [`delete from job_applications where id='${uid(204)}'`, [204]], [`update job_posts set status='paused' where id='${uid(104)}'`, [104]]]) { await admin(sql); assert.deepEqual(await notes(), touched, sql); await run(); await same(sql); }
});

test("what decides a write comes from the database, never from a copy that is behind", async () => {
  await on(); await admin(`update job_posts set status='closed' where id='${uid(104)}'`);
  assert.equal((await call(NADIE, "applications", "POST", { body: applyTo(uid(104)) })).status, 409);
  // Withdrawn a moment ago, not copied yet: the contact is no longer given.
  await admin(`update job_applications set status='withdrawn' where id='${uid(205)}'`); assert.equal((await page(CLARA)).jobs.flatMap((j) => j.applications).find((a) => n(a.id) === 205).contacto, null);
});

test("an account that is deleted leaves the copy, with its jobs, the applications to them and those it sent", async () => {
  await on(); await admin(`delete from auth.users where id='${ANA}'`); assert.equal(await app.refreshAreas(), true); await same(); assert.ok(!JSON.stringify(TABLES.map(copy)).includes(ANA)); assert.deepEqual(ids(copy("job_applications")), [202, 204, 206, 208, 209]);
  await admin(`delete from auth.users where id in('${EVA}','${CLARA}')`); await app.refreshAreas(); await same(); assert.deepEqual([ids(copy("job_posts")), ids(copy("job_applications"))], [[104, 107, 108], [204, 208, 209]]);
});

test("an incomplete, old, foreign, held or broken copy is not used, and READ off goes back at once", async () => {
  await on(); const used = async () => { asked.length = 0; assert.equal((await sent(ANA)).applications.length, 4); const one = !askedJobs().length; asked.length = 0; assert.equal((await mine(EVA)).jobs.length, 3); assert.equal(!asked.includes("session job_posts"), one); return one; }; assert.equal(await used(), true);
  for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000]]) { const good = state(k); setState(k, bad); assert.equal(await used(), false, k); setState(k, good); assert.equal(await used(), true); }
  globalThis.__jar.set("ccr_escritura", "1"); assert.equal(await used(), false, "whoever wrote something that could not be copied"); globalThis.__jar = jar();
  assert.equal(await fromDatabase(used), false); globalThis.__d1 = { prepare: globalThis.__d1.prepare, batch: async () => { throw new Error("down"); } }; assert.equal(await used(), false); globalThis.__d1 = undefined; assert.equal(await used(), false);
});

test("without 828 or its tables of D1 nothing changes; it can be undone and applied again", async () => {
  const objects = async () => (await many("select (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid where t.tgname like 'area_sync_note%' and c.relname in('job_posts','job_applications'))::int t,(select count(*) from area_sync_tables where area='empleos')::int a"))[0], undo = readFileSync(UNDO828, "utf8");
  assert.deepEqual(await objects(), { t: 6, a: 2 }); for (let i = 0; i < 2; i++) { await admin(undo); assert.deepEqual(await objects(), { t: 0, a: 0 }); } await admin(`update job_posts set title='Sin copia' where id='${uid(101)}'`); await admin(readFileSync(SQL828, "utf8")); assert.deepEqual(await objects(), { t: 6, a: 2 });
  process.env.JOBS_D1_SYNC = process.env.JOBS_D1_READ = "1"; await start(base.before); await run().catch(() => {}); assert.equal((await mine(EVA)).jobs.length, 3);
  await start(base.after); globalThis.__d1 = d1(FILES.filter((f) => !f.startsWith("0017"))); await run().catch(() => {}); assert.equal((await sent(ANA)).applications.length, 4); assert.equal((await call(EVA, "posts", "PATCH", { body: { id: uid(101), status: "paused" } })).status, 200);
});

test("only these files read the copy, every write of the site passes through it, and the deploy carries its switches", () => {
  const files = readdirSync("src", { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => [f, readFileSync(`src/${f}`, "utf8")]);
  assert.deepEqual(files.filter(([f, t]) => /(readArea|queryArea|areaRead)\(\s*["']empleos["']/.test(t) && !f.startsWith("lib/data-d1/")).map(([f]) => f), ["lib/jobs/copia.ts"]);
  assert.deepEqual(files.filter(([f, t]) => /\b(empleosDeLaCopia|postulacionesDeLaCopia)\(/.test(t) && f !== "lib/jobs/copia.ts").map(([f]) => f).sort(), ["app/api/jobs/applications/route.ts", "lib/marketplace/own-publications-server.ts"]);
  // The name of the table in publication-edit is a variable (tested above); the panel's change of a number touches no copied column but `updated_at`.
  const loose = [], inside = (t, i) => { const from = t.lastIndexOf("writeArea(", i); if (from < 0 || !t.slice(from, from + 60).includes('"empleos"')) return false; let depth = 0; for (const c of t.slice(from + 9, i)) { depth += c === "(" ? 1 : c === ")" ? -1 : 0; if (!depth) return false; } return true; };
  for (const [f, t] of files) for (const m of t.matchAll(/\.from\("(?:job_posts|job_applications)"\)\s*\.(?:insert|update|delete|upsert)\(.{0,40}/gs)) if (!inside(t, m.index) && !/(?:insert|update)\(fila\)/.test(m[0])) loose.push(`${f}: ${m[0]}`);
  assert.deepEqual(loose, []); assert.equal((readFileSync("src/app/api/jobs/posts/route.ts", "utf8").match(/writeArea\(\["tableros", "empleos"\], \(\) => guardar\(/g) ?? []).length, 2); assert.equal((readFileSync("src/app/api/admin/projects/convert-to-job/route.ts", "utf8").match(/writeArea\(\["tableros", "empleos"\], \(\) => insertar\(/g) ?? []).length, 2);
  for (const k of ["JOBS_D1_SYNC", "JOBS_D1_READ"]) assert.ok(readFileSync(".github/workflows/cloudflare-compatibility.yml", "utf8").includes(`${k}: \${{ vars.${k} }}`)); assert.match(readFileSync("scripts/cloudflare/data-d1-binding.mjs", "utf8"), /"JOBS"/);
});
