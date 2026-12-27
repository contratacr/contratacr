// Run: node --test tests/direct-chat/cuenta-d1.test.mjs
// The figures, the quotes and the support cases of an account from their private copy (docs/infra/cuenta-d1.md): the real SQL of the three with
// 808, 809, 822, 826, 828 and 834 as they would be applied, on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the real routes with
// the switches off and on. Never a hosted database.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const HOST = "demo.supabase.co", uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ANA, LUIS, OWNER, OTHER, ADMIN, NEW] = [1, 2, 3, 4, 5, 6].map(uid), PRO = uid(50), PRO2 = uid(51);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", PRO_ENABLED: "false" });
console.error = console.warn = () => {};

const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "@/lib/supabase/server": "export const createClient=async()=>globalThis.__session();",
  "@/lib/supabase/get-user": "export const safeGetUser=async(c)=>(await c.auth.getUser()).data.user;export const knownPerson=safeGetUser;export const personAtDoor=async(c)=>{const {data:{user},error}=await c.auth.getUser();return {person:error||!user?null:{id:user.id,live:user},error:error??null};};", "@/lib/moderation/admin": "export const getSupportAdmin=async()=>({id:globalThis.__admin,fullName:'Equipo'});",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;", "@/lib/direct-chat/buzon": "export const guardarPrimeroEnObjeto=async()=>null,vaciar=async()=>true,atenderBuzones=async()=>({});", "@/lib/after-response": "export const despuesDeResponder=(w)=>{globalThis.__later.push(w);};",
  "@/lib/support/firmar-adjuntos": "export const firmarAdjuntos=async(_db,m)=>m;", "@/lib/projects/project-access-server": "export const projectForProfessional=async()=>null;",
  "@/lib/support-notify": "export const notifyUserOfReply=async(o)=>{globalThis.__mail.push(o.eventKey);globalThis.__told.push(globalThis.__state());},notifyUserTicketCreated=async(o)=>{globalThis.__mail.push(`created:${o.ticketRef}`);},supportTicketCreatedAutoMessage=()=>'Recibimos su caso';",
  "@/lib/email/send": "export const sendBrevoEmail=async(o)=>{globalThis.__mail.push(o.eventKey);return {ok:true};},brandedEmailDocument=()=>'';", "@/lib/push/notify": "export const sendNotificationPush=async()=>{globalThis.__mail.push('push');};",
  "@/lib/analytics/growth-server": "export const recordGrowthConversion=async()=>null;", "@/lib/analytics/server-interactions": "export const recordServerInteraction=async()=>{};", "@/lib/audit/user-action": "export const auditUserAction=async(_d,_r,a)=>{globalThis.__audit.push(a.action);};",
  "@/lib/notifications/invitar-ahora": "export const invitarAResenaAhora=async()=>{};", "@/lib/pro/api-access": "export const proApiAccess=async()=>({error:new Response(null,{status:404})});",
  "next/headers": "export const cookies=async()=>globalThis.__jar;",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} };
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas} from './src/lib/data-d1';export * from './src/lib/account/copia';
 export * as activity from './src/app/api/dashboard/activity/route';export * as quotes from './src/app/api/quotes/route';export * as support from './src/app/api/support/route';
 export * as contact from './src/app/api/contact/route';export * as team from './src/app/api/admin/support/route';export * as silence from './src/lib/support/cierre-por-silencio';
 export * as guest from './src/app/api/support/guest/[id]/route';export {guestAccessToken} from './src/lib/support/guest-access';`;
const bundled = await build({ stdin: { contents: SOURCE, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react", "sharp"], banner: { js: `import{createRequire as __cr}from"node:module";const require=__cr(${JSON.stringify(import.meta.url)});` } });
const folder = mkdtempSync(join(tmpdir(), "cuenta-d1-")); let copies = 0;
const load = () => { const file = join(folder, `app${copies++}.mjs`); writeFileSync(file, bundled.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react)"/g, (_, m) => `from "${import.meta.resolve(m === "react" ? m : `${m}.js`)}"`)); return import(file); };
let app = await load();
const read = (f) => readFileSync(f, "utf8"), migration = (n) => read(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`);
const part = (sql, pattern) => { const m = pattern.exec(sql); assert.ok(m, String(pattern)); return m[0]; };
const SQL834 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/834_account_copies.sql`).find((f) => existsSync(f)), UNDO = "docs/infra/rollback/834_account_copies.sql";
const AREAS = ["estadisticas", "cotizaciones", "soporte"], NEEDS = ["actividad", "solicitudes", "empleos"], VIEWS = AREAS.flatMap((a) => app.AREAS[a].tables);

const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb", date: "date" };
  const like = (t, more = "") => `create table ${t}(${Object.entries(app.TABLES[t]).map(([c, k]) => `${c} ${k === "id" && /_at$|_en$|^at$/.test(c) ? "timestamptz" : kinds[k]}${c === "id" ? " primary key default gen_random_uuid()" : c === "created_at" ? " default now()" : ""}`)}${more});`;
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;grant usage on schema auth to anon,authenticated,service_role;create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.person',true),'')::uuid$$;create function gen_random_bytes(int) returns bytea language sql as $$select '\\x00'::bytea$$;
   create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
   create table profiles(id uuid primary key references auth.users(id) on delete cascade,role text default 'client',is_disabled boolean default false,full_name text,email text,avatar_url text);
   create table professionals(id uuid primary key,profile_id uuid references profiles(id) on delete cascade,slug text,business_name text,review_count integer default 0);
   create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid,type text,title text,message text,data jsonb);create table bookings(id uuid primary key);create table direct_conversations(id uuid,professional_id uuid,created_at timestamptz);
   create table professional_offers(id uuid primary key,professional_id uuid references professionals(id) on delete cascade,title text,status text default 'published',created_at timestamptz default now());`);
  for (const a of NEEDS) for (const t of app.AREAS[a].tables) await pg.exec(like(t));
  for (const a of ["catalogo", "eventos", "correo", "auditoria", "resenas", "envios", "costos"]) for (const t of app.AREAS[a].tables) await pg.exec(`create table ${t}(${Object.entries(app.TABLES[t]).map(([c, k]) => `${c} ${kinds[k]}`)})`);
  for (const n of ["191", "192", "193", "194", "195", "197", "039", "040", "041", "078", "227", "242", "243"]) await pg.exec(migration(n));
  await pg.exec("alter table quotes add created_source_host text,add created_app_environment text,add created_supabase_project_ref text".replace(/add created/g, "add column if not exists created")); await pg.exec("alter table support_tickets add column created_source_host text,add column created_app_environment text,add column created_supabase_project_ref text;alter table support_tickets add column detail text;grant all on all tables in schema public to service_role;grant usage on all sequences in schema public to service_role;alter default privileges in schema public grant all on tables to service_role;grant execute on function get_account_activity(integer) to service_role;");
  for (const n of ["808", "809", "822", "826", "828"]) await pg.exec(migration(n));
  await pg.exec(part(migration("814"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/)); await pg.exec(part(migration("813"), /create function public\.area_sync_pending\([\s\S]*?\nend \$\$;/)); await pg.exec("grant execute on function area_sync_pending(text[]) to service_role");
  const before = await pg.dumpDataDir("none"); await pg.exec(read(SQL834));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

let pg, asked;
const many = async (sql, args) => (await pg.query(sql, args)).rows;
function client(own) {
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "*", single = false, kind = "select", values = null, counted = false, max = "", once = "";
    const add = (c, op, v) => { args.push(v); where.push(`t.${c}${op}$${args.length}`); return q; };
    const bind = (v) => { args.push(v !== null && typeof v === "object" ? JSON.stringify(v) : v); return `$${args.length}`; };
    const q = {
      select(c = "*", o = {}) { cols = c; counted = o.count === "exact"; return q; }, eq: (c, v) => add(c, "=", v), neq: (c, v) => add(c, "<>", v), gte: (c, v) => add(c, ">=", v), ilike: (c, v) => add(c, " ilike ", v),
      is(c, v) { assert.equal(v, null); where.push(`t.${c} is null`); return q; }, in(c, v) { args.push(v); where.push(`t.${c}::text = any($${args.length}::text[])`); return q; },
      or(text) { where.push(`(${text.split(",").map((x) => { const [c, op, v] = x.split("."); assert.equal(op, "eq"); args.push(v); return `t.${c}=$${args.length}`; }).join(" or ")})`); return q; },
      order(c, { ascending = true, nullsFirst } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}${nullsFirst === false ? " nulls last" : ""}`); return q; }, limit(n) { max = ` limit ${n}`; return q; },
      maybeSingle() { single = true; return q; }, single() { single = true; return q; }, insert(v) { kind = "insert"; values = v; return q; }, upsert(v, o) { assert.ok(o.ignoreDuplicates); once = ` on conflict(${o.onConflict}) do nothing`; return q.insert(v); }, update(v) { kind = "update"; values = v; return q; }, delete() { kind = "delete"; return q; },
      async run() {
        asked.push(kind === "select" ? table : `${kind}:${table}`);
        try {
          const embed = /profiles\(([^)]*)\)/.exec(cols), object = (list, a) => `jsonb_build_object(${list.split(",").map((c) => c.trim()).filter(Boolean).map((c) => `'${c}',${a}.${c}`).join(",")})`;
          const pick = cols === "*" ? "to_jsonb(t)" : object(cols.replace(/,?\s*profiles\([^)]*\)/, ""), "t") + (embed ? `||jsonb_build_object('profiles',(select ${object(embed[1], "p")} from profiles p where p.id=t.profile_id))` : "");
          let sql;
          if (kind === "insert") sql = [values].flat().map((v) => { const names = Object.keys(v); return `insert into public.${table} as t(${names}) values(${names.map((n) => bind(v[n]))})${once} returning ${pick} j`; });
          else if (kind === "update") { const set = Object.entries(values).map(([n, v]) => `${n}=${bind(v)}`); sql = [`update public.${table} t set ${set}${where.length ? ` where ${where.join(" and ")}` : ""} returning ${pick} j`]; }
          else sql = [`${kind === "delete" ? "delete" : `select ${pick} j`} from public.${table} t${where.length ? ` where ${where.join(" and ")}` : ""}${kind === "delete" ? ` returning ${pick} j` : `${order.length ? ` order by ${order}` : ""}${max}`}`];
          // Several rows are one statement, as in the API: the same moment for all of them.
          const rows = await pg.transaction(async (tx) => { const out = []; let used = 0; for (const s of sql) { const n = Math.max(0, ...[...s.matchAll(/\$(\d+)/g)].map((m) => +m[1])), first = used; used = Math.max(used, n); out.push(...(await tx.query(sql.length > 1 ? s.replace(/\$(\d+)/g, (_, i) => `$${i - first}`) : s, sql.length > 1 ? args.slice(first, n) : args)).rows); } return out; });
          const count = counted ? Number((await many(`select count(*) n from public.${table} t${where.length ? ` where ${where.join(" and ")}` : ""}`, args))[0].n) : null;
          return { data: single ? rows[0]?.j ?? null : rows.map((r) => r.j), count, error: null };
        } catch (e) { return { data: null, error: { message: e.message } }; }
      },
      then: (ok, no) => q.run().then(ok, no),
    };
    return q;
  };
  return { from, rpc: async (name, a = {}) => {
    asked.push(name); const keys = Object.keys(a);
    try {
      return { data: await pg.transaction(async (tx) => { await tx.query("select set_config('test.person',$1,true)", [own ? globalThis.__who?.id ?? "" : ""]); return (await tx.query(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}`)}) j`, keys.map((k) => (name.startsWith("support_") && Array.isArray(a[k]) ? JSON.stringify(a[k]) : a[k])))).rows[0].j; }), error: null };
    } catch (e) { return { data: null, error: { message: e.message, code: e.code, hint: e.hint } }; }
  } };
}
const rpc = async (name, a) => { const r = await client().rpc(name, a); if (r.error) throw new Error(r.error.message); return r.data; };
/** The session of the person in `globalThis.__who`: {id, totp?, aal?}. */
const session = () => {
  const who = globalThis.__who, user = who && { id: who.id, email: `${who.id}@correo.test`, email_confirmed_at: "2026-01-01", factors: who.totp ? [{ factor_type: "totp", status: "verified" }] : [] };
  return { ...client(true), auth: {
    getSession: async () => ({ data: { session: who ? { access_token: `t-${who.id}-${who.aal}`, expires_at: Date.now() / 1000 + 600 } : null } }),
    getUser: async () => ({ data: { user: user ?? null }, error: null }), getClaims: async () => ({ data: { claims: { sub: who?.id, aal: who?.aal ?? "aal1" } }, error: null }),
  } };
};
const FILES = ["0001_areas", "0013_activity_sends_costs", "0016_requests", "0017_jobs", "0022_account"];
function d1(files = FILES) {
  const sql = new DatabaseSync(":memory:"); for (const f of files) sql.exec(read(`cloudflare/d1/datos/migrations/${f}.sql`));
  // As D1 binds them: each ?N is one value.
  const prepare = (text, values = []) => ({ bind: (...v) => prepare(text, v), now: () => (/^\s*select/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }), all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }) });
  const db = { sql, reads: 0, prepare: (t) => prepare(t), batch: async (list) => { db.reads++; sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const canonical = (v) => (Array.isArray(v) ? v.map(canonical) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])])) : v);
const sorted = (rows) => rows.map((r) => JSON.stringify(canonical(r))).sort();
const copy = (t) => sorted(globalThis.__d1.sql.prepare(`select * from ${t}`).all().map((r) => app.decodeRow(t, r))), source = async (t) => sorted((await many(`select to_jsonb(t) j from ${t} t`)).map((r) => r.j));
const same = async (message) => { for (const v of VIEWS) assert.deepEqual(copy(v), await source(v), `${v} ${message ?? ""}`); };

const q = (n, pro, clientId, more = {}) => { const v = { id: uid(n), professional_id: pro, client_id: clientId, client_name: `Cliente ${n} "ñ"`, client_phone: "50688887777", client_email: `c${n}@correo.test`, client_cedula: null, public_code: `codigo${n}`, quote_number: n, title: "Pintura 🙂", items: '[{"description":"Sala","quantity":2.5,"unit_price":1000}]', subtotal: 2500, total: 2500, valid_until: "2027-01-10", created_at: new Date(Date.UTC(2026, 10, 1) + n * 60_000).toISOString(), ...more }; return `insert into quotes(${Object.keys(v)}) values(${Object.values(v).map((x) => (x === null ? "null" : `'${x}'`))});`; };
const caso = (n, who, topic, last, status = "open") => `insert into support_tickets(id,user_id,name,email,subject,message,status,topic,created_at,last_reply_at,last_reply_role) values('${uid(n)}',${who ? `'${who}'` : "null"},'Nombre','${who ?? "visita"}@correo.test','Asunto ${n}','Mensaje "${n}"','${status}','${topic}',now()-interval '9 days',${last ? `now()-interval '${last} hours'` : "null"},'user');`;
const msg = (n, t, role, at, files = "[]") => `insert into support_ticket_messages(id,ticket_id,sender_role,sender_id,sender_name,body,created_at,attachments) values('${uid(n)}','${uid(t)}','${role}',null,'${role === "admin" ? "Equipo" : "Nombre viejo"}','Texto ${n}',now()-interval '${at} hours','${files}');`;
const event = (type, pro, viewer, meta, days = 1, source = "profile") => `insert into interaction_events(event_type,professional_id,viewer_user_id,metadata,created_at,source) values('${type}',${pro ? `'${pro}'` : "null"},${viewer ? `'${viewer}'` : "null"},'${JSON.stringify(meta)}',now()-interval '${days} days','${source}');`;
const FILE = `[{"path":"${uid(301)}/${ANA}/secreto.pdf","name":"secreto.pdf","type":"application/pdf","size":9}]`;
const SEED = `insert into auth.users(id) values${[ANA, LUIS, OWNER, OTHER, ADMIN, NEW].map((u) => `('${u}')`)};
insert into profiles(id,role,full_name,email) values('${ANA}','client','Ana Nueva','${ANA}@correo.test'),('${LUIS}','client','Luis','${LUIS}@correo.test'),('${OWNER}','professional','Dueña','${OWNER}@correo.test'),('${OTHER}','professional','Otro','${OTHER}@correo.test'),('${ADMIN}','admin','Equipo','${ADMIN}@correo.test'),('${NEW}','client','Nueva','${NEW}@correo.test');
insert into professionals(id,profile_id,slug,business_name) values('${PRO}','${OWNER}','uno','Pro Uno'),('${PRO2}','${OTHER}','dos',null);
insert into projects(id,client_id,title,created_at) values('${uid(201)}','${ANA}','Pintar "sala"',now()-interval '3 days'),('${uid(202)}','${ANA}','Techo',now()-interval '2 days'),('${uid(203)}','${LUIS}','De Luis',now());
insert into job_posts(id,employer_id,title,created_at) values('${uid(211)}','${PRO}','Ayudante',now()-interval '5 days'),('${uid(212)}','${PRO2}','De otro',now());
insert into professional_offers(id,professional_id,title,status,created_at) values('${uid(221)}','${PRO}','Promo','published',now()-interval '5 days'),('${uid(222)}','${PRO}','Borrador','draft',now()),('${uid(223)}','${PRO2}','De otro','published',now());
${q(101, PRO, null, { client_cedula: "101110111" })}${q(102, PRO, ANA, { project_id: uid(201) })}${q(103, PRO, null, { deleted_at: "2026-11-02T00:00:00Z" })}${q(104, PRO2, LUIS)}${q(105, PRO2, ANA, { client_cedula: "202220222", status: "accepted" })}${q(106, PRO, null, { quote_number: null, items: "[]" })}
${caso(301, ANA, "subject0", 5)}${caso(302, ANA, "subject1", null, "resolved")}${caso(303, LUIS, "subject0", 2)}${caso(304, OWNER, "verification_documents", 1)}${caso(305, null, "subject1", 1)}${caso(306, ANA, "subject2", 9)}
${msg(401, 301, "user", 8)}${msg(402, 301, "admin", 5)}${msg(403, 303, "user", 2)}${msg(404, 304, "user", 1, FILE)}${msg(405, 305, "user", 1)}${msg(406, 306, "user", 9, FILE)}${msg(407, 302, "user", 200)}
${[[LUIS, 1], [null, 1], [ANA, 1], [LUIS, 20], [LUIS, 400]].map(([v, d]) => event("project_view", null, v, { projectId: uid(201) }, d)).join("")}${event("project_lead_whatsapp", PRO, OWNER, { project_id: uid(201), channel: "whatsapp" })}${event("project_lead_whatsapp", PRO, OWNER, { project_id: uid(201), channel: "chat" })}${event("project_view", null, ANA, { projectId: uid(203) })}
${event("job_view", null, ANA, { jobId: uid(211) })}${event("whatsapp_click", PRO, ANA, { jobId: uid(211) }, 2, "job")}${event("job_view", null, OWNER, { jobId: uid(211) })}${event("offer_view", null, null, { offerId: uid(222) }, 40)}${event("whatsapp_click", PRO, LUIS, { offerId: uid(221) }, 3, "offer")}
${event("profile_view", PRO, ANA, {})}${event("profile_view", PRO, null, {}, 80)}${event("profile_view", PRO, OWNER, {})}${event("whatsapp_click", PRO, ANA, {}, 1, "search")}${event("whatsapp_click", PRO, ANA, {}, 1, "other")}${event("phone_click", PRO, null, {}, 6)}${event("profile_view", PRO2, ANA, {})}`;
const SWITCHES = [...AREAS, ...NEEDS].flatMap((a) => [app.AREAS[a].sync, app.AREAS[a].read]);
const start = async (dir = base.after, files) => {
  SWITCHES.forEach((k) => delete process.env[k]);
  await pg?.close(); pg = new PGlite({ loadDataDir: dir }); await pg.exec("set timezone='UTC'"); await pg.exec(SEED); await pg.exec("set role service_role");
  const jar = new Map(); asked = [];
  Object.assign(globalThis, { __d1: d1(files), __db: client(), __who: null, __admin: ADMIN, __session: session, __later: [], __told: [], __mail: [], __audit: [], __jar: { set: (k, v) => jar.set(k, v), has: (k) => jar.has(k), get: (k) => (jar.has(k) ? { value: jar.get(k) } : undefined), getAll: () => [] },
    __state: () => copy("support_message_rows").length + copy("support_case_rows").filter((r) => r.includes('"resolved"')).length * 100 });
  app = await load();
};
beforeEach(() => start());
after(() => pg?.close());

async function fill() {
  for (const area of [...NEEDS, ...AREAS]) for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, area, HOST, () => t); assert.equal(r.reason, undefined, area); if (r.complete) break; }
  globalThis.__d1.sql.prepare("update copy_state set v=? where k='fresh_at'").run(String(Date.now())); asked.length = 0;
}
const on = async () => { for (const a of [...AREAS, ...NEEDS]) process.env[app.AREAS[a].sync] = "1"; for (const a of AREAS) process.env[app.AREAS[a].read] = "1"; await fill(); };
const minute = async (area) => { const r = await app.syncArea(globalThis.__d1, rpc, area, HOST); assert.equal(r.reason, undefined); };
const { NextRequest } = await import("next/server.js").then((m) => m.default ?? m);
const call = async (who, route, method, path, body) => {
  globalThis.__who = who && (typeof who === "string" ? { id: who } : who);
  const r = await app[route][method](new NextRequest(`https://site.test/api/${path}`, { method, headers: { host: "site.test", origin: "https://site.test", "content-type": "application/json" }, ...(body && { body: JSON.stringify(body) }) }));
  await Promise.all(globalThis.__later.splice(0)); return { ...(await r.json()), status: r.status };
};
const figures = (who, days = 30) => call(who, "activity", "GET", `dashboard/activity?days=${days}`), quotes = (who, query = "") => call(who, "quotes", "GET", `quotes${query}`), cases = (who) => call(who, "support", "GET", "support"), thread = (who, n) => call(who, "support", "GET", `support?id=${uid(n)}`);
/** What the screen of support shows of each answer (support-tickets.tsx and pro-support.tsx). */
const seen = (rows, fields) => rows?.map((r) => Object.fromEntries(fields.map((f) => [f, r[f] ?? null])));
const TICKET = ["id", "subject", "topic", "message", "status", "case_number", "user_confirmed", "created_at", "last_reply_at", "last_reply_role"], MESSAGE = ["id", "sender_role", "sender_name", "body", "created_at", "attachments"];
const shown = (a) => ({ status: a.status, tickets: seen(a.tickets, TICKET), ticket: seen(a.ticket ? [a.ticket] : [], TICKET), messages: seen(a.messages, MESSAGE) });
const PEOPLE = [ANA, LUIS, OWNER, OTHER, NEW];

test("the three lists of columns are the same: application, D1 and the views", async () => {
  for (const v of VIEWS) {
    const spec = app.TABLES[v], columns = await many("select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name=$1", [v]);
    assert.deepEqual(columns.map((r) => r.c).sort(), Object.keys(spec).sort(), v);
    assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${v}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), Object.keys(spec).sort(), v);
    for (const { c, d } of columns) assert.equal(spec[c], { text: "text", integer: "num", bigint: "num", boolean: "bool", jsonb: "json", date: "date" }[d] ?? "id", `${v}.${c}`);
  }
});

test("the figures are the same from the copy as from the function, for every person and period, which is not called", async () => {
  const all = async () => { const out = []; for (const who of PEOPLE) for (const days of [0, 7, 30, 90]) out.push(await figures(who, days)); return out; };
  const before = await all(), ana = before[2], owner = before[10];
  assert.deepEqual([ana.projects[1].views, ana.projects[1].whatsapp, before[0].projects[1].views, ana.projects.length], [3, 1, 4, 2]);
  assert.deepEqual([owner.profile, owner.jobs[0].views, owner.jobs[0].whatsapp, owner.offers.map((o) => o.title)], [{ views: 1, whatsapp: 1, calls: 1 }, 1, 1, ["Borrador", "Promo"]]);
  await on();
  assert.deepEqual(await all(), before); assert.ok(!asked.includes("get_account_activity")); await same();
  assert.equal((await figures(null)).status, 401); assert.equal((await figures(ANA, 5)).status, 400);
  // A request, a job or a promotion of somebody else is never in the answer.
  const text = JSON.stringify([await figures(ANA, 0), await figures(OWNER, 0)]); for (const n of [203, 212, 223]) assert.ok(!text.includes(uid(n)));
});

test("the events of one publication are found by their index, and nothing reads a whole table", async () => {
  await on(); const asks = [], { prepare } = globalThis.__d1; globalThis.__d1.prepare = (t) => { asks.push(t); return prepare(t); };
  await figures(OWNER); await quotes(OWNER); await cases(ANA); await thread(ANA, 301);
  const plans = asks.filter((t) => t.startsWith("select") && !t.includes("copy_state")).map((t) => globalThis.__d1.sql.prepare(`explain query plan ${t}`).all().map((r) => r.detail).join("|"));
  assert.equal(plans.length, 12); for (const p of plans) assert.ok(!/SCAN (?!json_each|LIST)/.test(p), p);
  for (const index of ["project_view", "project_contact", "job", "offer"]) assert.ok(plans.some((p) => p.includes(`interaction_events_${index} `)), `${index}: ${plans.join("\n")}`);
});

test("quotes made and received are the same from the copy, and only what is not copied is asked for", async () => {
  const all = async () => { const out = []; for (const who of PEOPLE) for (const query of ["", `?projectId=${uid(201)}`, `?id=${uid(102)}`, `?id=${uid(105)}`, "?id=x"]) out.push(await quotes(who, query)); return out; };
  const before = await all();
  assert.deepEqual([before[0].quotes.map((r) => r.id), before[10].quotes.map((r) => r.id)], [[uid(105), uid(102)], [uid(106), uid(102), uid(101)]]);
  await on();
  // A quote that has a number is not named after its code, which stays in the database unless something else is read with it.
  const plain = (answers) => answers.map((a) => ({ ...a, quotes: a.quotes.map(({ public_code: _code, ...r }) => r) }));
  const now = await all(); assert.deepEqual(plain(now), plain(before)); await same();
  assert.equal(now[10].quotes[0].public_code, "codigo106"); assert.equal(now[10].quotes[2].client_cedula, "101110111");
  asked.length = 0; await quotes(LUIS); assert.ok(!asked.includes("quotes"), "nothing to ask for");
  asked.length = 0; await quotes(ANA); assert.equal(asked.filter((t) => t === "quotes").length, 1);
});

test("whoever does not take part gets no quote, off and on: another professional, another client, nobody", async () => {
  for (const mode of ["off", "on"]) {
    if (mode === "on") await on();
    for (const [who, n] of [[OTHER, 101], [OTHER, 102], [LUIS, 102], [LUIS, 105], [OWNER, 105], [OWNER, 104], [NEW, 101], [OWNER, 103]]) assert.deepEqual((await quotes(who, `?id=${uid(n)}`)).quotes, [], `${mode} ${n}`);
    assert.deepEqual((await quotes(OTHER, `?projectId=${uid(201)}`)).quotes, []); assert.equal((await quotes(null)).status, 401);
    const before = await many("select * from quotes order by id");
    for (const [who, action] of [[OTHER, "withdraw"], [LUIS, "accept"], [LUIS, "decline"], [OTHER, "delete"], [OTHER, "detach"]]) assert.ok((await call(who, "quotes", "PATCH", "quotes", { id: uid(102), action })).status >= 400, `${mode} ${action}`);
    assert.deepEqual(await many("select * from quotes order by id"), before, mode);
  }
});

test("a quote that is made, answered or deleted is in the copy when the answer leaves", async () => {
  await on();
  const made = await call(OTHER, "quotes", "POST", "quotes", { clientName: "Cliente", clientCedula: "303330333", items: [{ description: "Obra", quantity: 1, unit_price: 5000 }] });
  assert.equal(made.status, 200); await same("made"); assert.equal((await quotes(OTHER)).quotes[0].id, made.quote.id); assert.equal((await quotes(OTHER)).quotes[0].client_cedula, "303330333");
  assert.equal((await call(ANA, "quotes", "PATCH", "quotes", { id: uid(102), action: "accept" })).status, 200); await same("accepted");
  assert.equal((await quotes(OWNER, `?id=${uid(102)}`)).quotes[0].status, "accepted");
  assert.equal((await call(OTHER, "quotes", "PATCH", "quotes", { id: made.quote.id, action: "delete" })).status, 200); await same("deleted"); assert.equal((await quotes(OTHER)).quotes.some((r) => r.id === made.quote.id), false);
});

test("the cases and their messages look the same from the copy, which answers without asking for them", async () => {
  const all = async () => { const out = []; for (const who of PEOPLE) { out.push(shown(await cases(who))); for (const n of [301, 302, 303, 304, 306]) out.push(shown(await thread(who, n))); } return out; };
  const before = await all();
  assert.deepEqual([before[0].tickets.map((t) => t.id), before[1].messages.map((m) => m.sender_name)], [[uid(301), uid(306), uid(302)], ["Ana Nueva", "Equipo"]]);
  await on();
  assert.deepEqual(await all(), before); await same();
  asked.length = 0; await cases(ANA); await thread(ANA, 301); assert.deepEqual(asked.filter((t) => /support/.test(t)), ["update:support_tickets"], "only the address of the account is kept up to date");
  assert.ok(!(await cases(ANA)).tickets.some((t) => "email" in t || "user_id" in t));
});

test("another account, a guest's case and nobody: no case and no message, off and on", async () => {
  for (const mode of ["off", "on"]) {
    if (mode === "on") await on();
    for (const [who, n] of [[LUIS, 301], [OWNER, 303], [ANA, 303], [ANA, 304], [ANA, 305], [ADMIN, 301], [NEW, 306]]) { const r = await thread(typeof who === "string" && who === ADMIN ? { id: ADMIN, totp: true, aal: "aal2" } : who, n); assert.deepEqual([r.status, r.messages], [404, undefined], `${mode} ${n}`); }
    assert.equal((await cases(null)).status, 401); assert.equal((await thread(null, 301)).status, 401);
    const before = await many("select * from support_tickets order by id");
    for (const body of [{ action: "confirm" }, { action: "reopen" }, { body: "Hola" }]) assert.equal((await call(LUIS, "support", "POST", "support", { ticketId: uid(301), ...body })).status, 404);
    assert.deepEqual(await many("select * from support_tickets order by id"), before, mode);
  }
});

test("files, identity reviews, guests, addresses, identity numbers and codes never reach the copy; those screens ask the database", async () => {
  await on();
  const all = VIEWS.flatMap(copy).join("\n");
  for (const secret of ["secreto.pdf", "Asunto 304", "Texto 404", "Asunto 305", "Texto 405", `${ANA}@correo.test`, "101110111", "202220222", "codigo10", "Nombre viejo"]) assert.ok(!all.includes(secret), secret);
  asked.length = 0; assert.equal((await thread(ANA, 306)).messages[0].attachments[0].name, "secreto.pdf"); assert.ok(asked.includes("support_ticket_messages"));
  asked.length = 0; assert.equal((await thread(OWNER, 304)).messages.length, 1); assert.equal((await cases(OWNER)).tickets[0].subject, "Asunto 304"); assert.ok(asked.includes("support_ticket_messages"));
});

test("a case that is opened, answered, closed or deleted is in the copy when the answer leaves, and before the person is told", async () => {
  await on(); globalThis.__who = { id: LUIS };
  assert.equal((await call(LUIS, "contact", "POST", "contact", { name: "Luis", email: "x@correo.test", subject: "Nuevo", message: "Ayuda", topic: "subject5" })).ok, true); await same("opened");
  const [mine] = (await cases(LUIS)).tickets; assert.equal(mine.subject, "Nuevo");
  const opened = await call(LUIS, "support", "GET", `support?id=${mine.id}`); assert.deepEqual(opened.messages.map((m) => m.sender_role), ["user", "admin"]);
  const rows = copy("support_message_rows").length, closed = copy("support_case_rows").filter((r) => r.includes('"resolved"')).length;
  assert.equal((await call(ADMIN, "team", "POST", "admin/support", { id: uid(303), body: "Respuesta" })).status, 200); await same("replied"); assert.deepEqual(globalThis.__told, [rows + 1 + closed * 100]);
  assert.equal((await call(LUIS, "support", "POST", "support", { ticketId: uid(303), body: "Gracias" })).status, 200); await same("answered");
  assert.equal((await thread(LUIS, 303)).messages.at(-1).body, "Gracias");
  assert.equal((await call(ADMIN, "team", "PATCH", "admin/support", { id: uid(303), status: "resolved", reason: "no_reply" })).status, 200); await same("closed"); assert.deepEqual(globalThis.__told[1], rows + 3 + (closed + 1) * 100);
  assert.equal((await call(LUIS, "support", "POST", "support", { ticketId: uid(303), action: "reopen" })).status, 200); await same("reopened");
  assert.equal((await call(LUIS, "support", "POST", "support", { ticketId: uid(303), action: "confirm" })).status, 200); await same("confirmed");
  assert.equal((await call(ADMIN, "team", "DELETE", `admin/support?id=${uid(303)}`)).status, 200); await same("deleted"); assert.equal((await thread(LUIS, 303)).status, 404);
});

test("a case written without an account passes, with its messages, to the account of that address", async () => {
  await on(); await pg.exec(`update support_tickets set email='${NEW}@correo.test' where id='${uid(305)}'`);
  assert.deepEqual((await cases(NEW)).tickets.map((t) => t.id), [uid(305)]); await same();
  asked.length = 0; assert.equal((await thread(NEW, 305)).messages[0].body, "Texto 405"); assert.ok(!asked.includes("support_ticket_messages"));
});

test("a closed account and a missing second factor read nothing; an account that cannot be checked, neither", async () => {
  await on();
  const all = async (who) => [await figures(who), await quotes(who), await cases(who), await thread(who, 301)].map((r) => r.status);
  assert.deepEqual(await all({ id: ANA, totp: true }), [403, 403, 403, 403]); assert.deepEqual(await all({ id: ANA, totp: true, aal: "aal2" }), [200, 200, 200, 200]); assert.deepEqual((await all(ADMIN)).slice(0, 3), [403, 403, 403]);
  await pg.exec(`update profiles set is_disabled=true where id='${ANA}'`); assert.deepEqual(await all(ANA), [401, 401, 401, 401]);
  await pg.exec("reset role;alter table profiles rename column is_disabled to gone;set role service_role"); assert.deepEqual(await all(LUIS), [503, 503, 503, 503]);
});

test("an account that is deleted leaves the three copies", async () => {
  await on();
  // What the deletion does with the support of the account (166), and the rest by cascade.
  await pg.exec(`reset role;update support_ticket_messages set sender_id=null,sender_name='Cuenta eliminada',body='[Contenido eliminado]' where ticket_id in(select id from support_tickets where user_id='${ANA}');update support_tickets set user_id=null,name='Cuenta eliminada',email='eliminada@anonimo.invalid',subject='Cuenta eliminada',message='x' where user_id='${ANA}';
   delete from auth.users where id in('${ANA}','${OWNER}');set role service_role`);
  await app.refreshAreas(); await same();
  const left = VIEWS.flatMap(copy).join("\n"); for (const gone of [ANA, OWNER, PRO, "Cuenta eliminada", "Texto 401"]) assert.ok(!left.includes(`${gone}"`) && !left.includes(`${gone} `), gone);
  assert.match(read("src/lib/account-deletion/process.ts"), /await refreshAreas\(\)/);
});

test("off, D1 is not touched; and when the copy is old, or 834 or 0022 are missing, the database answers the same", async () => {
  const all = async () => [await figures(OWNER), await quotes(OWNER), shown(await cases(ANA)), shown(await thread(ANA, 301))], before = await all();
  assert.equal(globalThis.__d1.reads, 0);
  await on(); globalThis.__d1.sql.exec("update copy_state set v='1' where k='fresh_at'"); assert.deepEqual(await all(), before); assert.ok(asked.includes("get_account_activity") && asked.includes("quotes"));
  await start(); await on(); globalThis.__d1.sql.exec("update copy_state set v='1' where k='fresh_at' and area='actividad'"); assert.deepEqual((await figures(OWNER)).profile, before[0].profile); assert.ok(asked.includes("get_account_activity"), "the copies that it joins must be recent too");
  for (const [dir, files] of [[base.after, FILES.slice(0, 4)], [base.before, undefined]]) {
    await start(dir, files); SWITCHES.forEach((k) => { process.env[k] = "1"; });
    assert.equal((await figures(OWNER)).status, 200); assert.equal((await quotes(OWNER)).quotes.length, 3); assert.equal((await cases(ANA)).tickets.length, 3);
    assert.equal((await call(ANA, "quotes", "PATCH", "quotes", { id: uid(102), action: "decline" })).status, 200); assert.equal((await call(ANA, "support", "POST", "support", { ticketId: uid(301), body: "Hola" })).status, 200);
    assert.equal((await thread(ANA, 301)).messages.length, 3);
  }
});

test("only a change that is shown is noted, and nothing while the areas are off", async () => {
  const notes = async () => Number((await many("select count(*) n from area_sync_log where area=any($1)", [AREAS]))[0].n), touch = "update quotes set created_source_host='x';update support_tickets set email='y@correo.test',handled_by_name='z',reviewed_at=now();update professional_offers set status='closed'";
  await pg.exec("update quotes set notes='a'"); assert.equal(await notes(), 0);
  await on(); const before = await notes(); await pg.exec(touch); assert.equal(await notes(), before);
  await pg.exec(`update professional_offers set title='Otra' where id='${uid(221)}';update support_tickets set topic='verification_appeal' where id='${uid(301)}';update quotes set client_cedula=null where id='${uid(101)}'`); assert.equal(await notes(), before + 5);
  for (const a of AREAS) await minute(a); await same(); assert.ok(!copy("support_message_rows").join().includes("Texto 401"));
});

test("the browser roles cannot read the views, and undoing 834 leaves the screens working", async () => {
  await pg.exec("reset role");
  for (const role of ["anon", "authenticated"]) for (const v of VIEWS) assert.equal((await many(`select has_table_privilege('${role}','${v}','select') p`))[0].p, false);
  await pg.exec(read(UNDO));
  assert.equal(Number((await many(`select (select count(*) from pg_trigger where tgname like 'area_sync_account%')+(select count(*) from area_sync_tables where area=any($1))+(select count(*) from area_sync_state where area=any($1))+(select count(*) from pg_views where viewname=any($2))+(select count(*) from pg_proc where proname='area_sync_note_support_thread') n`, [AREAS, VIEWS]))[0].n), 0);
  await pg.exec("set role service_role"); assert.equal((await quotes(OWNER)).quotes.length, 3); assert.equal((await call(ANA, "support", "POST", "support", { ticketId: uid(301), body: "Hola" })).status, 200);
});

test("the switches travel in the deploy, every write of a route also copies, and what decides a write or a permission asks the database", () => {
  const workflow = read(".github/workflows/cloudflare-compatibility.yml"), names = /const switches = \[([^\]]*)\]/.exec(read("scripts/cloudflare/data-d1-binding.mjs"))[1];
  for (const n of ["STATS", "QUOTES", "SUPPORT"]) { assert.ok(names.includes(`"${n}"`)); for (const k of ["SYNC", "READ"]) assert.ok(workflow.includes(`${n}_D1_${k}: \${{ vars.${n}_D1_${k} }}`)); }
  const writes = (f, area) => (read(f).match(new RegExp(`(writeArea|refreshAreas)\\((["']catalogo["'], )?["']${area}["']`, "g")) ?? []).length;
  for (const [f, n] of [["app/api/quotes/route.ts", 8], ["app/api/pro/quote-create/route.ts", 1], ["app/api/pro/quote-choices/route.ts", 1], ["app/api/pro/manual-lead-quotes/route.ts", 1], ["lib/asistente/tools/negocio/crear_cotizacion.ts", 1]]) assert.equal(writes(`src/${f}`, "cotizaciones"), n, f);
  for (const [f, n] of [["app/api/support/route.ts", 4], ["app/api/contact/route.ts", 2], ["app/api/admin/support/route.ts", 5], ["app/api/admin/providers/[id]/decision/route.ts", 1], ["app/api/admin/categories/clarification/route.ts", 1], ["app/api/pro/company-support/route.ts", 1], ["app/api/verification/documents/route.ts", 1], ["lib/verification/manual-review.ts", 1], ["lib/support/cierre-por-silencio.ts", 1], ["lib/support/claim-guest-tickets.ts", 1]]) assert.equal(writes(`src/${f}`, "soporte"), n, f);
  for (const f of ["lib/files/access.ts", "lib/projects/project-access-server.ts", "lib/pro/quote-links-server.ts", "app/[locale]/cotizacion/[code]/page.tsx", "app/api/support/guest/[id]/route.ts", "app/api/support/adjuntos/route.ts", "app/api/verification/documents/route.ts"]) assert.ok(!read(`src/${f}`).includes("account/copia"), f);
});

// ── A case opened or answered twice is saved once (844, docs/infra/envio-una-vez.md, section 7) ──
const file844 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/844_support_sent_once.sql`).find((f) => existsSync(f)), K = (n) => `00000000-0000-4000-a000-${String(n).padStart(12, "0")}`;
/** The part of Pro that opens a case is checked in its own function; here a small one stands for it. */
const PRO_CASE = `create function pro_private_work_tools_enabled(p uuid) returns boolean language sql as $$select p='${OWNER}'$$;create function pro_support_create(p_actor uuid,p_input jsonb) returns jsonb language plpgsql set search_path=public as $$declare t support_tickets;begin
 insert into support_tickets(user_id,email,subject,message,topic) values(p_actor,'x',p_input->>'subject',p_input->>'message','pro') returning * into t;return jsonb_build_object('id',t.id,'caseNumber',t.case_number,'dueAt',null);end$$;alter table support_tickets add column if not exists first_response_due_at timestamptz;`;
const with844 = async () => { await pg.exec(`reset role;${PRO_CASE}${read(file844)};set role service_role`); Object.assign(globalThis, { __mail: [], __audit: [] }); };
const n = async (sql) => Number((await many(sql))[0].n), total = (t) => n(`select count(*) n from ${t}`);
const effects = async () => ({ cases: await total("support_tickets"), messages: await total("support_ticket_messages"), notices: await total("notifications"), audit: globalThis.__audit.length, mail: new Set(globalThis.__mail).size });
const open = (who, more = {}) => call(who, "contact", "POST", "contact", { name: "Luis", email: "x@correo.test", subject: "Nuevo", message: "Ayuda", topic: "subject5", ...more });
const answer = (who, more = {}) => call(who, "support", "POST", "support", { ticketId: uid(301), body: "Gracias", ...more }), team = (more = {}) => call(ADMIN, "team", "POST", "admin/support", { id: uid(301), body: "Respuesta", ...more });
const asGuest = async (id, body) => { globalThis.__who = null; const r = await app.guest.POST(new NextRequest(`https://site.test/api/support/guest/${id}`, { method: "POST", headers: { host: "site.test", origin: "https://site.test", "content-type": "application/json", cookie: `support_guest_${id}=${app.guestAccessToken(id, "visita@correo.test")}` }, body: JSON.stringify(body) }), { params: Promise.resolve({ id }) }); await Promise.all(globalThis.__later.splice(0)); return { ...(await r.json()), status: r.status }; };

test("a case opened twice is one case, with one set of messages and one e-mail; without a key, or with another text, it is another", async () => {
  await with844(); const before = await effects();
  assert.deepEqual(await open(LUIS, { sendKey: K(1) }), { ok: true, status: 200 }); const once = await effects();
  assert.deepEqual(once, { ...before, cases: before.cases + 1, messages: before.messages + 2, audit: 1, mail: 1 });
  assert.deepEqual(await open(LUIS, { sendKey: K(1).toUpperCase() }), { ok: true, status: 200 }); assert.deepEqual(await effects(), once);
  const [c] = await many("select t.*,(select array_agg(sender_role||':'||body order by created_at) from support_ticket_messages m where m.ticket_id=t.id) thread from support_tickets t order by case_number desc limit 1");
  assert.deepEqual([c.user_id, c.subject, c.message, c.topic, c.status, c.last_reply_role, c.email, c.name, c.thread], [LUIS, "Nuevo", "Ayuda", "subject5", "open", "user", `${LUIS}@correo.test`, "Luis", ["user:Ayuda", "admin:Recibimos su caso"]]);
  assert.equal((await open(LUIS, { sendKey: K(1), message: "Otra cosa" })).status, 409); assert.deepEqual(await effects(), once);
  for (const sendKey of [undefined, null, "x", 7]) assert.equal((await open(LUIS, { sendKey })).ok, true);
  assert.equal((await open(LUIS, { sendKey: K(2) })).ok, true); assert.equal((await effects()).cases, once.cases + 5);
});

test("the form with files: one case and one e-mail to the team; another file with the same name is not taken for the first", async () => {
  await with844(); const before = await total("support_tickets"), pdf = (text) => new File([`%PDF-1.4\n${text}\n%%EOF`], "recibo.pdf", { type: "application/pdf" });
  const send = async (file) => { globalThis.__who = { id: LUIS }; const form = new FormData(); for (const [k, v] of Object.entries({ name: "Luis", email: "x@correo.test", subject: "Pago", message: "Adjunto", topic: "subject5", sendKey: K(40) })) form.set(k, v); form.append("attachments", file);
    const r = await app.contact.POST(new NextRequest("https://site.test/api/contact", { method: "POST", headers: { host: "site.test", origin: "https://site.test" }, body: form })); return { ...(await r.json()), status: r.status }; };
  for (let i = 0; i < 2; i++) assert.deepEqual(await send(pdf("uno")), { ok: true, status: 200 });
  assert.equal(await total("support_tickets"), before + 1); assert.equal(globalThis.__mail.filter((k) => k.startsWith("support-inbox:")).length, 2); assert.equal(new Set(globalThis.__mail).size, 2);
  assert.equal((await send(pdf("dos"))).status, 409); assert.equal(await total("support_tickets"), before + 1);
});

test("the key of a case is of no use to anyone else: another account and a guest open their own, and nobody learns of the first", async () => {
  await with844(); const before = await total("support_tickets");
  await open(ANA, { sendKey: K(3), message: "Privado de Ana" });
  assert.deepEqual(await open(LUIS, { sendKey: K(3), message: "Privado de Ana" }), { ok: true, status: 200 });
  for (const more of [{}, { email: "otra@correo.test" }, { message: "Otro texto" }]) for (let i = 0; i < 2; i++) assert.deepEqual(await open(null, { sendKey: K(3), message: "Privado de Ana", ...more }), { ok: true, status: 200 });
  assert.equal(await total("support_tickets"), before + 5);
  assert.deepEqual((await many(`select user_id from support_tickets where message='Privado de Ana' order by case_number`)).map((r) => r.user_id), [ANA, LUIS, null, null]);
});

test("when the answer of the database is lost, the case is asked for again with its key and is not opened twice", async () => {
  await with844(); const before = await total("support_tickets"), plain = globalThis.__db; let calls = 0;
  globalThis.__db = { ...plain, rpc: async (name, a) => { const r = await plain.rpc(name, a); return name === "support_open_once" && ++calls === 1 ? { data: null, error: { message: "fetch failed", code: "" } } : r; } };
  assert.equal((await open(LUIS, { sendKey: K(4) })).ok, true); assert.deepEqual([calls, await total("support_tickets")], [2, before + 1]); assert.equal(globalThis.__mail.length, 1);
  globalThis.__db = { ...plain, rpc: async (name, a) => { await plain.rpc(name, a); return { data: null, error: { message: "fetch failed", code: "" } }; } };
  const saved = await total("support_ticket_messages"); assert.ok((await answer(ANA, { sendKey: K(5) })).status >= 500);
  globalThis.__db = plain; assert.equal((await answer(ANA, { sendKey: K(5) })).status, 200); assert.equal(await total("support_ticket_messages"), saved + 1);
});

test("an answer sent twice is one message; a late retry does not open the case again", async () => {
  await with844(); const before = await effects(), file = (path) => [{ path: `${uid(301)}/${ANA}/${path}.pdf`, name: "a.pdf", type: "application/pdf", size: 9 }];
  const first = await answer(ANA, { sendKey: K(6), attachments: file("1") }), again = await answer(ANA, { sendKey: K(6), attachments: file("2") });
  assert.equal(first.status, 200); assert.equal(again.message.id, first.message.id); assert.equal(again.message.attachments[0].path, file("1")[0].path);
  assert.deepEqual(await effects(), { ...before, messages: before.messages + 1, audit: 1 });
  assert.equal((await answer(ANA, { sendKey: K(6), body: "Otro" })).status, 409); assert.equal((await answer(ANA, { sendKey: K(7) })).status, 200); assert.equal((await answer(ANA)).status, 200);
  await call(ADMIN, "team", "PATCH", "admin/support", { id: uid(301), status: "in_progress" }); await call(ADMIN, "team", "PATCH", "admin/support", { id: uid(301), status: "resolved", reason: "no_reply" });
  const closed = await effects(); assert.equal((await answer(ANA, { sendKey: K(7) })).ok, true); assert.deepEqual(await effects(), closed); assert.equal((await many(`select status from support_tickets where id='${uid(301)}'`))[0].status, "resolved");
  for (let i = 0; i < 2; i++) assert.equal((await answer(ANA, { sendKey: K(8), body: undefined, action: "reopen" })).ok, true);
  assert.equal(await total("support_ticket_messages"), closed.messages + 1); assert.equal((await many(`select status from support_tickets where id='${uid(301)}'`))[0].status, "in_progress");
});

test("the team answers once: one message, one notice, one e-mail; its key and that of the person do not mix", async () => {
  await with844(); const before = await effects();
  await answer(ANA, { sendKey: K(9), body: "Igual" }); const mine = await effects(); assert.equal(mine.messages, before.messages + 1);
  for (let i = 0; i < 2; i++) assert.equal((await team({ sendKey: K(9), body: "Igual" })).status, 200);
  assert.deepEqual(await effects(), { ...mine, messages: mine.messages + 1, notices: mine.notices + 1, mail: 2 });
  assert.deepEqual((await many(`select sender_role from support_ticket_messages where body='Igual' order by created_at`)).map((r) => r.sender_role), ["user", "admin"]);
  const [notice] = await many("select user_id,type,title,data from notifications"); assert.deepEqual([notice.user_id, notice.type, notice.title, notice.data.ticketId], [ANA, "support_reply", "Respuesta de soporte", uid(301)]);
  const [t] = await many(`select status,last_reply_role,handled_by,handled_by_name from support_tickets where id='${uid(301)}'`); assert.deepEqual(Object.values(t), ["in_progress", "admin", ADMIN, "Equipo"]);
  assert.equal((await team({ sendKey: K(9), body: "Otra" })).status, 409); assert.equal((await team({ body: "Igual" })).status, 200);
});

test("closing by hand with two taps at once leaves one message, one notice and one e-mail; closed again after an answer, for another; the automatic close shares the key", async () => {
  await with844(); const close = () => call(ADMIN, "team", "PATCH", "admin/support", { id: uid(301), status: "resolved", reason: "no_reply" });
  await team({ body: "Respuesta" }); globalThis.__mail = [];
  // Both read the case before either writes: what two taps do.
  const plain = globalThis.__db; let waiting = [];
  globalThis.__db = { ...plain, from: (t) => { const q = plain.from(t); if (t !== "support_tickets") return q; const update = q.update.bind(q); q.update = (row) => { const u = update(row), then = u.then.bind(u); u.then = (...a) => new Promise((go) => { waiting.push(go); if (waiting.length >= 2) for (const g of waiting) g(); }).then(() => then(...a)); return u; }; return q; } };
  assert.deepEqual((await Promise.all([close(), close()])).map((r) => r.status), [200, 200]); globalThis.__db = plain;
  const mail = () => globalThis.__mail.filter((k) => k !== "push"), said = async () => (await many(`select count(*)::int n from support_ticket_messages where ticket_id='${uid(301)}' and sender_role='admin' and body like 'Cerramos el caso%'`))[0].n;
  assert.equal(waiting.length, 2); assert.equal(mail().length, 1); assert.equal(await said(), 1); assert.equal((await many("select count(*)::int n from notifications where title='Caso de soporte cerrado'"))[0].n, 1);
  assert.equal((await close()).status, 200); assert.equal(mail().length, 1); assert.equal(await said(), 1);
  await answer(ANA, { body: "Sigue igual" }); assert.equal((await close()).status, 200); assert.equal(new Set(mail().filter((k) => k.startsWith("support-close:"))).size, 2);
  // The automatic close found it still open and somebody closed it meanwhile: it writes nothing.
  await team({ body: "¿Sigue igual?" }); await pg.exec(`update support_tickets set last_reply_at=now()-interval '9 days' where id='${uid(301)}'`); const before = [await said(), mail().length]; let first = true;
  globalThis.__db = { ...plain, from: (t) => { const q = plain.from(t); if (t !== "support_tickets" || !first) return q; first = false; return Object.assign(q, { lt: () => q, limit: () => q, then: (ok) => ok({ data: [{ id: uid(301), subject: "Hola", email: "a@correo.test", user_id: ANA, last_reply_at: "2026-12-01T00:00:00Z" }], error: null }) }); } };
  await pg.exec(`update support_tickets set status='resolved' where id='${uid(301)}'`); assert.deepEqual(await app.silence.cerrarCasosSinRespuesta(), { revisados: 1, cerrados: 0, fallidos: 0 }); globalThis.__db = plain; assert.deepEqual([await said(), mail().length], before);
  assert.match(read("src/lib/support/cierre-por-silencio.ts"), /eventKey: `support-close:\$\{caso\.id\}:\$\{caso\.last_reply_at\}`/);
});

test("the permission comes before the key: a case of someone else answers as if it did not exist, also with the key of its owner", async () => {
  await with844(); process.env.SUPPORT_GUEST_SECRET = "x";
  await answer(ANA, { sendKey: K(10) }); const saved = await total("support_ticket_messages");
  assert.equal((await answer(LUIS, { sendKey: K(10) })).status, 404); assert.equal((await answer(null, { sendKey: K(10) })).status, 401); assert.equal((await asGuest(uid(301), { action: "reply", body: "Gracias", sendKey: K(10) })).status, 403);
  const direct = (side, sender, email, ticket) => client().rpc("support_reply_once", { p_side: side, p_sender: sender, p_email: email, p_ticket: ticket, p_send_key: K(10), p_content: "x", p_name: null, p_body: "x" });
  for (const [side, sender, email, ticket] of [["account", LUIS, null, 301], ["guest", null, `${ANA}@correo.test`, 301], ["guest", null, "otra@correo.test", 305], ["account", ANA, null, 305], ["account", ANA, null, 999]]) assert.equal((await direct(side, sender, email, uid(ticket))).error.code, "P0002");
  for (const [side, sender] of [["account", null], ["guest", ANA], ["team", null], ["otro", ANA], [null, ANA]]) assert.equal((await direct(side, sender, "", uid(301))).error.code, "22023");
  assert.equal(await total("support_ticket_messages"), saved);
  for (let i = 0; i < 2; i++) assert.equal((await asGuest(uid(305), { action: "reply", body: "Hola", sendKey: K(11) })).status, 200);
  assert.equal(await total("support_ticket_messages"), saved + 1);
  // The case passed to an account: the private link no longer writes, nor gives back what it wrote.
  await pg.exec(`update support_tickets set user_id='${NEW}' where id='${uid(305)}'`); assert.equal((await asGuest(uid(305), { action: "reply", body: "Hola", sendKey: K(11) })).status, 403);
  await pg.exec("reset role;set role authenticated"); for (const sql of ["select * from support_sends", "select support_sends_clean()", `select support_reply_once('team','${ADMIN}',null,'${uid(301)}','${K(10)}','x','x','x')`, `select support_open_once('${ANA}',null,'${K(10)}','x','{}','x')`]) await assert.rejects(pg.query(sql), /permission denied/); await pg.exec("reset role;set role service_role");
});

test("a case of the Pro space is one with the same key, for its account only", async () => {
  await with844(); const go = (who, key, content = "x") => client().rpc("support_open_pro_once", { p_actor: who, p_send_key: K(key), p_content: content, p_input: { subject: "Hola", message: "No abre", priority: "normal" } });
  const before = await total("support_tickets"), a = await go(OWNER, 12), b = await go(OWNER, 12);
  assert.equal(a.data.id, b.data.id); assert.equal(await total("support_tickets"), before + 1); assert.equal((await go(OWNER, 12, "y")).error.hint, "send_key_reused"); assert.equal((await go(ANA, 12)).error.code, "42501");
});

test("before the migration, and after undoing it, everything is saved as always; the keys leave with the case, the account and the days", async () => {
  Object.assign(globalThis, { __mail: [], __audit: [] }); process.env.SUPPORT_GUEST_SECRET = "x"; const all = async () => { const b = await effects();
    assert.equal((await open(LUIS, { sendKey: K(20) })).ok, true); assert.equal((await answer(ANA, { sendKey: K(21) })).status, 200); assert.equal((await team({ sendKey: K(22) })).status, 200); assert.equal((await asGuest(uid(305), { action: "reply", body: "Hola", sendKey: K(23) })).status, 200);
    const a = await effects(); assert.deepEqual([a.cases - b.cases, a.messages - b.messages, a.notices - b.notices], [1, 5, 1]); };
  await all(); await with844(); await all(); assert.equal(await total("support_sends"), 4);
  await pg.exec("update support_sends set created_at=now()-interval '3 days' where side='team'"); await answer(ANA, { sendKey: K(24) }); assert.equal(await n("select count(*) n from support_sends where side='team'"), 0);
  await call(ADMIN, "team", "DELETE", `admin/support?id=${uid(305)}`); assert.equal(await n("select count(*) n from support_sends where side='guest'"), 0);
  await pg.exec(`reset role;delete from auth.users where id='${ANA}';set role service_role`); assert.equal(await n(`select count(*) n from support_sends where sender='${ANA}'`), 0); assert.equal(await total("support_sends"), 1);
  await start(); Object.assign(globalThis, { __mail: [], __audit: [] }); await with844(); await pg.exec(`reset role;${read("docs/infra/rollback/844_support_sent_once.sql")};set role service_role`); await all();
});

test("with the copy on, a case opened or answered with its key is in the copy when the answer leaves", async () => {
  await with844(); await on();
  assert.equal((await open(ANA, { sendKey: K(30) })).ok, true); await same("opened"); assert.equal((await answer(ANA, { sendKey: K(31) })).status, 200); await same("answered"); assert.equal((await team({ sendKey: K(32) })).status, 200); await same("team");
});
