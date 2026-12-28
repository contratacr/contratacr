// The jobs and their applications over the tables and permissions of 150, 660 and 775, with 808, 809 and 828 as shipped, on an in-memory Postgres (PGlite),
// the real D1 tables on SQLite and the application's own page and routes; not a test. A session asks as `authenticated`. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente } from "./_fuente.mjs";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

export const HOST = "demo.supabase.co", uid = (n) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: "x", NEXT_PUBLIC_APP_URL: "https://site.test" });
console.error = console.warn = () => {};

// ── The application, with its database, its accounts, its screens and its Worker replaced. The session door is the real one ──
/** What another suite adds before `load`: modules, whatever must be the real one of ANY, and exports. */
export const more = { stubs: {}, real: /^$/, source: "" };
export const STUBS = {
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
export const ANY = /^@\/(components\/|hooks\/|lib\/(notifications\/(?!copia)|analytics|audit|push|email|cache|cv\/(pdf-documento|jspdf-node)|localized-notification))/;
export const NOTHING = "const f=(k)=>Object.assign(async()=>null,{key:k});module.exports=Object.create(new Proxy({},{get:(_,k)=>typeof k==='string'&&k!=='__esModule'&&k!=='then'?f(k):undefined}));";
export const plugin = { name: "stubs", setup(b) {
  const stubs = { ...STUBS, ...more.stubs };
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(stubs, a.path) ? { path: a.path, namespace: "stub" } : ANY.test(a.path) && !more.real.test(a.path) ? { path: a.path, namespace: "any" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: stubs[a.path] })); b.onLoad({ filter: /.*/, namespace: "any" }, () => ({ contents: NOTHING, loader: "js" }));
} };
export const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas} from './src/lib/data-d1';
 export * as page from './src/app/[locale]/empleos/mis-empleos/page';export * as posts from './src/app/api/jobs/posts/route';export * as applications from './src/app/api/jobs/applications/route';export * as file from './src/app/api/jobs/applications/[id]/documento/route';
 export * as moderation from './src/app/api/admin/moderacion/route';export * as edit from './src/app/api/admin/publication-edit/route';export * as panel from './src/app/api/admin/marketplace/route';`;
const make = () => build({ stdin: { contents: SOURCE + more.source, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react", "react/*", "sharp"], banner: { js: `import{createRequire as __cr}from"node:module";const require=__cr(${JSON.stringify(import.meta.url)});` } });
let bundled = await make();
export const rebuild = async () => { bundled = await make(); };
export const folder = mkdtempSync(join(tmpdir(), "empleos-d1-")); let copies = 0;
export const load = () => { const file = join(folder, `app${copies++}.mjs`); writeFileSync(file, bundled.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react(?:\/[\w-]+)?)"/g, (_, m) => `from "${import.meta.resolve(m.startsWith("react") ? m : `${m}.js`)}"`)); return import(file); };
export let app = await load();
export const reload = async () => { app = await load(); };
export const TABLES = app.AREAS.empleos.tables, SQL828 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/828_job_copies.sql`).find((f) => existsSync(f)), UNDO828 = "docs/infra/rollback/828_job_copies.sql";

// ── Supabase ──
export const migration = (n) => readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8");
export const base = await (async () => {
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
  const cat = migration("808"); for (const [, t] of cat.matchAll(/\('(\w+)','\w+','\{[\w,]+\}'/g)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  // The tables of 809 are of the directory; only its functions matter here.
  await pg.exec(cat); for (const t of app.AREAS.resenas.tables) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}`)})`); await pg.exec(migration("809"));
  const before = await pg.dumpDataDir("none"); await pg.exec(readFileSync(SQL828, "utf8")); const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

export let pg; export const asked = [];
export const many = async (sql, args) => (await pg.query(sql, args)).rows;
export const admin = async (sql) => { await pg.exec(`reset role;${sql};set role service_role`); };
/** `own`: with the row security of the person in session. */
export const as = (own, sql, args) => (own ? pg.transaction(async (tx) => { await tx.exec(`set local role authenticated;select set_config('test.person','${globalThis.__who?.id ?? ""}',true)`); return (await tx.query(sql, args)).rows; }) : many(sql, args));
export const LINK = { "professionals profiles": ["profile_id", "id"], "job_posts professionals": ["employer_id", "id"], "job_posts employer_profiles": ["employer_profile_id", "id"], "employer_profiles profiles": ["profile_id", "id"], "job_posts job_applications": ["id", "job_id", true], "job_applications job_posts": ["job_id", "id"], "job_applications profiles": ["applicant_id", "id"] };
export const split = (s) => { const out = []; let depth = 0, from = 0; for (let i = 0; i <= s.length; i++) { if (s[i] === "(") depth++; if (s[i] === ")") depth--; if (i === s.length || (s[i] === "," && !depth)) { out.push(s.slice(from, i).trim()); from = i + 1; } } return out.filter(Boolean); };
export let alias = 0;
export const json = (table, t, cols) => cols === "*" ? `to_jsonb(${t})` : `jsonb_build_object('_',1)${split(cols).map((c) => { const m = /^(\w+)(?:!\w+)?\((.*)\)$/s.exec(c); if (!m) return `||jsonb_build_object('${c}',${t}.${c})`; const [mine, theirs, list] = LINK[`${table} ${m[1]}`], a = `e${alias++}`, one = json(m[1], a, m[2]); return `||jsonb_build_object('${m[1]}',(select ${list ? `coalesce(jsonb_agg(${one}),'[]')` : one} from ${m[1]} ${a} where ${a}.${theirs}=${t}.${mine}))`; }).join("")}`;
export const clean = (v) => (Array.isArray(v) ? v.map(clean) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== "_").map(([k, x]) => [k, clean(x)])) : v);
export function client(own = false) {
  const wrong = (e) => ({ data: null, error: { message: e.message, code: e.code } });
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "id", max = null, single = false, write = null;
    const bind = (v) => { args.push(v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v); return `$${args.length}`; }, add = (sql, v) => { where.push(sql.replace("?", bind(v))); return q; };
    const q = {
      select(c) { cols = c ?? "*"; return q; }, eq: (c, v) => add(`t.${c}=?`, v), neq: (c, v) => add(`t.${c}<>?`, v), in: (c, v) => add(`t.${c}::text=any(?::text[])`, v), is(c) { where.push(`t.${c} is null`); return q; }, order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}`); return q; }, limit(n) { max = n; return q; }, range(_from, to) { max = to + 1; return q; },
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
export const rpc = async (name, a) => { const r = await client().rpc(name, a); if (r.error) throw new Error(r.error.message); return r.data; };
/** The session of the person in `globalThis.__who`: {id, totp?, aal?}. */
export const session = () => { const who = globalThis.__who, user = who && { id: who.id, email: null, user_metadata: {}, factors: who.totp ? [{ factor_type: "totp", status: "verified" }] : [] }; return { ...client(true), auth: { getSession: async () => ({ data: { session: who ? { access_token: `t-${who.id}-${who.aal}`, expires_at: Date.now() / 1000 + 600 } : null } }), getUser: async () => ({ data: { user }, error: null }), getClaims: async () => ({ data: { claims: { sub: who?.id, aal: who?.aal ?? "aal1" } }, error: null }) } }; };

// ── D1 ──
export const FILES = readdirSync("cloudflare/d1/datos/migrations").filter((f) => f.endsWith(".sql")).sort();
export function d1(files = FILES) {
  const sql = new DatabaseSync(":memory:"); for (const f of files) sql.exec(readFileSync(`cloudflare/d1/datos/migrations/${f}`, "utf8"));
  const db = { sql, uses: 0, prepare: (text) => { db.uses++; const make = (values = []) => ({ bind: (...v) => make(v), now: () => (/^\s*select/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }), all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }) }); return make(); },
    batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
export const copy = (table) => globalThis.__d1.sql.prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));
export const state = (k) => globalThis.__d1.sql.prepare("select v from copy_state where area='empleos' and k=?").get(k)?.v;
export const setState = (k, v) => globalThis.__d1.sql.prepare("update copy_state set v=? where area='empleos' and k=?").run(String(v), k);
export const sorted = (rows) => rows.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();
/** Both tables of the copy hold exactly what the source has, in the columns that are copied. */
export const same = async (what) => { for (const t of TABLES) assert.deepEqual(sorted(copy(t)), sorted((await many(`select ${json(t, "t", Object.keys(app.TABLES[t]).join(","))} j from ${t} t`)).map((r) => clean(r.j))), `${t} ${what ?? ""}`); };

// ── The people: two professionals and a client who hire, one suspended, one closed, two applicants, somebody else, an administrator ──
export const [EVA, OTTO, CLARA, SUSP, CLOSED, ANA, LUIS, NADIE, ADMIN] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(uid), [P_EVA, P_OTTO, P_SUSP, P_CLOSED, E_CLARA] = [11, 12, 14, 15, 23].map(uid);
export const text = (v) => (v === null ? "null" : typeof v === "number" || typeof v === "boolean" ? String(v) : `'${String(v).replaceAll("'", "''")}'`), insert = (t, r) => `insert into ${t}(${Object.keys(r)}) values(${Object.values(r).map(text)})`;
export const ago = (days) => new Date(Date.now() - days * 86_400_000).toISOString().replace("Z", "123Z");
export const job = (n, r = {}) => insert("job_posts", { id: uid(n), employer_id: P_EVA, title: `Empleo ${n}`, description: `Descripción "ñ" 🙂 ${"x".repeat(30)}`, requirements: "{uno,\"dos, tres\"}", employment_type: "full_time", workplace_type: "onsite", location_label: "Heredia", salary_min: 500000 + n, show_salary: false, contact_whatsapp: "8444-0009", application_deadline: n % 2 ? "2031-05-06" : null, screening_questions: '[{"id":"q1","tipo":"texto","texto":"¿Por qué?","obligatoria":false}]', created_at: ago((n % 100) / 10), ...r });
export const application = (n, on, person, r = {}) => insert("job_applications", { id: uid(n), job_id: uid(on), applicant_id: person, status: "submitted", note: `Nota ${n}`, answers: '[{"id":"q1","pregunta":"¿Por qué?","tipo":"texto","respuesta":"Sí"}]', cv_source: "builder", cv_snapshot: '{"cv":{"nombre":"Hoja De Vida Privada"}}', letter_source: "builder", letter_snapshot: '{"carta":{"texto":"Carta Privada"}}',
  phone: "8444-0001", applicant_email: "postula@privado.test", resume_url: "https://hoja.privada/1", portfolio_url: "https://hoja.privada/2", created_at: ago((n % 100) / 10), ...r });
export const UPLOAD = { cv_source: "upload", cv_snapshot: null, cv_file_path: "ruta-privada/cv.pdf", cv_file_mime: "application/pdf", letter_source: "none", letter_snapshot: null };
export const SEED = [...[EVA, OTTO, CLARA, SUSP, CLOSED, ANA, LUIS, NADIE, ADMIN].map((id) => insert("auth.users", { id })),
  ...[[EVA, "Eva"], [OTTO, "Otto"], [CLARA, "Clara"], [SUSP, "Sara"], [CLOSED, "Ciro"], [ANA, "Ana Mora"], [LUIS, ""], [NADIE, "Nadie"], [ADMIN, "Admin"]].map(([id, full_name]) => insert("profiles", { id, full_name, email: `${id}@privado.test`, phone: "8444-0002", role: id === ADMIN ? "admin" : "client", is_disabled: id === CLOSED })),
  ...[[P_EVA, EVA, "Taller Eva"], [P_OTTO, OTTO, null], [P_SUSP, SUSP, "Sara S.A."], [P_CLOSED, CLOSED, null]].map(([id, profile_id, business_name]) => insert("professionals", { id, profile_id, slug: `p${id.slice(6, 8)}`, business_name, whatsapp: "8444-0003", is_banned: id === P_SUSP, verification_status: "verified" })),
  insert("moderation_restrictions", { user_id: SUSP, expires_at: "2099-01-01" }), insert("employer_profiles", { id: E_CLARA, profile_id: CLARA, display_name: "Clara Contrata", whatsapp: "8444-0004" }), insert("direct_conversations", { id: uid(900), client_id: ANA, professional_id: P_EVA }),
  "set session_replication_role=replica", job(101), job(102, { status: "closed" }), job(103, { status: "draft" }), job(104, { employer_id: P_OTTO }), job(105, { employer_id: null, employer_profile_id: E_CLARA, approved_at: ago(1), approved_by: ADMIN }), job(106, { employer_id: null, employer_profile_id: E_CLARA, status: "closed", review_note: "Falta el horario" }), job(107, { employer_id: P_SUSP }), job(108, { employer_id: P_CLOSED, application_deadline: "2020-01-01" }),
  application(201, 101, ANA, { conversation_id: uid(900) }), application(202, 101, LUIS, { ...UPLOAD, status: "shortlisted" }), application(203, 102, ANA, { cv_source: null, cv_snapshot: null, letter_source: "none", letter_snapshot: null, note: null, cover_letter: "Carta Vieja de antes" }), application(204, 104, LUIS), application(205, 105, ANA), application(206, 105, LUIS, { status: "withdrawn", cv_source: null, cv_snapshot: null }), application(207, 107, ANA), application(208, 108, LUIS), application(209, 104, CLOSED), "set session_replication_role=origin"].join(";");
export const PRIVATE = ["privado.test", "8444-", "Privada", "privada", "Carta Vieja"];
export const EVERYONE = [EVA, OTTO, CLARA, SUSP, ANA, LUIS, NADIE, null];
export const jar = () => { const m = new Map(); return { set: (k, v) => m.set(k, v), has: (k) => m.has(k), get: (k) => (m.has(k) ? { value: m.get(k) } : undefined) }; };
export const start = async (dir, files) => { await pg?.close(); pg = new PGlite({ loadDataDir: dir }); await pg.exec("set timezone='UTC'"); await pg.exec(`${SEED};set role service_role`);
  for (const k of ["JOBS_D1_SYNC", "JOBS_D1_READ"]) delete process.env[k];
  asked.length = 0; Object.assign(globalThis, { __d1: d1(files), __db: client(), __session: session, __who: null, __admin: null, __jar: jar() }); await reload(); };
export const run = (now = Date.now) => app.syncArea(globalThis.__d1, rpc, "empleos", HOST, now);
export async function on() {
  process.env.JOBS_D1_SYNC = "1";
  for (let i = 0; i < 8 && state("complete") !== "1"; i++) { const t = Date.now() + i * 60_000; assert.equal((await run(() => t)).reason, undefined); }
  assert.equal(state("complete"), "1"); setState("fresh_at", Date.now()); process.env.JOBS_D1_READ = "1"; asked.length = 0;
}
export const fromDatabase = async (work) => { const kept = process.env.JOBS_D1_READ; delete process.env.JOBS_D1_READ; try { return await work(); } finally { if (kept) process.env.JOBS_D1_READ = kept; } };
export const who = (p) => { globalThis.__who = p && (typeof p === "string" ? { id: p } : p); };
export const send = async (person, route, method, { query = "", body, params } = {}) => { who(person); const form = body instanceof FormData; return app[route][method](new Request(`https://site.test/api/x${query}`, { method, headers: { origin: "https://site.test", ...(form ? {} : { "content-type": "application/json" }) }, ...(body ? { body: form ? body : JSON.stringify(body) } : {}) }), { params: Promise.resolve(params) }); };
export const call = async (...a) => { const r = await send(...a); return { ...(await r.json()), status: r.status }; };
export const byId = (rows) => [...rows].sort((a, b) => a.id.localeCompare(b.id));
/** The jobs of a professional, with who applied (the screen orders the applicants). */
export const mine = async (p) => { const r = await call(p, "posts", "GET", { query: "?mine=1" }); return r.jobs ? { ...r, jobs: r.jobs.map((j) => ({ ...j, job_applications: byId(j.job_applications) })) } : r; };
export const sent = (p) => call(p, "applications", "GET");
/** What the page "Mis empleos" gives to its screen, or why it does not. */
export const page = async (p) => {
  who(p); let tree; try { tree = await app.page.default({ searchParams: Promise.resolve({}) }); } catch (e) { return e.message; }
  if (tree.type.key === "LoadFailedScreen") return "nothing";
  const { initialJobs, clientEmployer } = tree.props.children.find((c) => c.props?.initialJobs).props;
  return JSON.parse(JSON.stringify({ clientEmployer, jobs: initialJobs.map(({ job_applications: _raw, ...j }) => ({ ...j, applications: byId(j.applications) })) }));
};
