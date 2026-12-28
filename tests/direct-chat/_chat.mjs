// Shared by chat-d1.test.mjs and mensajes-do.test.mjs.
// The copy of direct messages in D1 (docs/infra/chat-d1.md): the real tables, send functions and notice triggers, migrations
// 808 and 824 as shipped on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the chat routes with the switches
// off and on. Never a hosted database.
import assert from "node:assert/strict";
import { aplicar0071, enLaFuente, sinLoRetirado, tablasDe } from "./_fuente.mjs";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

export const HOST = "demo.supabase.co", uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const ANA = uid(1), BETO = uid(2), CARLA = uid(3), PRO_BETO = uid(12), PRO_CARLA = uid(13), C1 = uid(101), C2 = uid(102);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test" });
console.error = console.warn = () => {};

export const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1,PLACE_PHOTOS:globalThis.__r2,...globalThis.__env},ctx:{waitUntil:(p)=>globalThis.__later.push(p)}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>globalThis.__session();",
  "@/lib/supabase/get-user": "export const safeGetUser=async()=>globalThis.__who?{id:globalThis.__who.id,email:null}:null;export const knownPerson=safeGetUser;",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;",
  "@/lib/realtime/emitir": "export const avisar=()=>{},avisarBandeja=()=>{},avisarHilo=()=>{},avisarMensaje=()=>{};",
  "@/lib/realtime/areas-server": "export const areaEncendida=()=>false;",
  "@/lib/after-response": "export const despuesDeResponder=(p)=>{globalThis.__later.push(Promise.resolve(p).catch(()=>{}));};",
  "@/lib/moderation/files": "export const quarantinedPaths=async()=>new Set(globalThis.__quarantined);",
  "@/lib/direct-chat/outside-app-notify": "export const usersWithFreshPush=async()=>new Set(),notifyRecipientOutsideApp=async(x)=>{globalThis.__outside?.push([x.messageId,!!x.onlyEmail]);};",
  "@/lib/push/notify": "export const sendNotificationPush=async()=>{globalThis.__pushes=(globalThis.__pushes??0)+1;};", "@/lib/push/worker": "export const drainPushOutbox=async()=>{};",
  "@/lib/notifications/invitar-ahora": "export const invitarAResenaAhora=async()=>{};",
  "@/lib/analytics/server-interactions": "export const recordServerInteraction=async(a,b,x)=>{globalThis.__counted?.push(x.id);};",
  "@/lib/direct-chat/availability": "export const contactAvailability=async()=>({}),copiedAvailability=async()=>null,requestArrivesInMessages=async()=>false,onlyBlocked=async()=>({}),writesFromTheWeb=async()=>false,FRESH_PUSH_DAYS=30;",
  "@/lib/projects/project-access-server": "export const projectForProfessional=async()=>null;",
  "@/lib/files": "export const fileBucket=()=>({remove:async()=>({}),createSignedUrl:async(p)=>({data:{signedUrl:`signed:${p}`}})});",
  "@/lib/files/access": "export const CHAT_BUCKET='direct-message-attachments',attachmentUrl=(b,p)=>`/file/${p}`;",
};
export const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path], resolveDir: process.cwd() }));
} };
export const bundle = async (contents) => {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react", "sharp"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
  const file = join(mkdtempSync(join(tmpdir(), "chat-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/(from |import\()"(next\/[\w/]+|react)"/g, (_, how, m) => `${how}"${import.meta.resolve(m === "react" ? m : `${m}.js`)}"`));
  return import(file);
};
export const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas} from './src/lib/data-d1';
 export * as chat from './src/app/api/direct-chat/route';export * as message from './src/app/api/direct-chat/mensaje/route';export * as block from './src/app/api/block/route';`;

export const read = (f) => readFileSync(f, "utf8");
export const part = (sql, pattern) => { const m = pattern.exec(sql); assert.ok(m, String(pattern)); return m[0]; };
export const migration = (name) => read(`supabase/migrations/${name}.sql`);
export const m824 = read("supabase/migrations/824_chat_copies.sql"), undo824 = read("docs/infra/rollback/824_chat_copies.sql");
export const base = await (async () => {
  const pg = new PGlite();
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
    create schema auth;create table auth.users(id uuid primary key);create function auth.role() returns text language sql as 'select ''service_role''';grant usage on schema auth to service_role;
    create table profiles(id uuid primary key references auth.users(id) on delete cascade,role text default 'client',is_disabled boolean default false,full_name text,avatar_url text,confirmaciones_de_lectura boolean default true);
    create table professionals(id uuid primary key,profile_id uuid references profiles(id) on delete cascade,slug text,business_name text,public_business_name_only boolean,whatsapp text,is_banned boolean default false);
    create table bookings(id uuid primary key);create table projects(id uuid primary key,client_id uuid,title text,status text);create table proposals(id uuid primary key,status text);
    create table reports(id uuid default gen_random_uuid(),kind text,professional_id uuid,reported_client_id uuid,reporter_professional_id uuid,reporter_email text,reporter_id uuid,conversation_id uuid,message_id uuid,target_type text,target_id uuid,subject_user_id uuid,blocked_profile_id uuid,professional_slug text,professional_name text,priority text,reason text,status text);`);
  const m124 = migration("124_direct_client_professional_chat");
  for (const t of ["direct_conversations", "direct_messages"]) await pg.exec(part(m124, new RegExp(`create table if not exists public\\.${t} \\([\\s\\S]*?\\n\\);`)));
  for (const f of ["126_participant_direct_chat_archives", "131_participant_direct_chat_deletion"]) await pg.exec(part(migration(f), /alter table public\.direct_conversations[\s\S]*?;/));
  const m141 = migration("141_direct_message_attachments");
  await pg.exec(m141.slice(m141.indexOf("alter table public.direct_messages"), m141.indexOf("create or replace function")));
  await pg.exec(part(migration("188_single_conversation_per_pair"), /alter table public\.direct_conversations[\s\S]*?;/));
  await pg.exec(part(migration("222_quien_bloqueo_la_conversacion"), /alter table public\.direct_conversations[\s\S]*?;/));
  await pg.exec(part(migration("224_editar_y_anular_mensajes"), /alter table public\.direct_messages[\s\S]*?hidden_for[^;]*;/));
  await pg.exec(part(migration("224_editar_y_anular_mensajes"), /alter table public\.direct_messages\s+drop constraint[\s\S]*?add constraint[\s\S]*?\);/));
  await pg.exec(part(migration("225_mensaje_recibido"), /alter table public\.direct_messages[\s\S]*?;/));
  await pg.exec(part(migration("228_responder_citando"), /alter table public\.direct_messages[\s\S]*?;/));
  await pg.exec(part(migration("232_bloqueo_de_usuarios"), /create table if not exists public\.user_blocks \([\s\S]*?\n\);/));
  await pg.exec(part(migration("650_guided_requests_proposals"), /alter table public\.direct_messages add column if not exists card jsonb;/));
  // Notices and the queue of the push, as in avisos-d1: every message must give one notice and its push.
  await pg.exec(part(migration("002_sprint2"), /CREATE TABLE IF NOT EXISTS public\.notifications \([\s\S]*?\n\);/).replace("uuid_generate_v4", "gen_random_uuid").replace(/\s+CHECK \(type IN \([^)]*\)\)/, ""));
  await pg.exec(part(migration("167_notification_push_outbox"), /create table if not exists public\.notification_push_outbox \([\s\S]*?\n\);/i));
  const m806 = migration("806_one_notice_per_conversation");
  await pg.exec(m806.slice(m806.indexOf("create or replace function public.capture_notification_push_outbox"), m806.indexOf("-- Conversations with a business")));
  await pg.exec(part(migration("167_notification_push_outbox"), /create trigger trg_capture_notification_push_outbox[\s\S]*?;/i));
  await pg.exec(part(migration("129_direct_message_notification_type"), /create trigger direct_message_recipient_notification[\s\S]*?;/));
  await pg.exec(part(migration("660_job_applications_cv_questions"), /create or replace function public\.send_direct_message_atomic[\s\S]*?\n\$\$;/));
  await pg.exec(migration("776_notas_de_voz_chat"));
  await pg.exec("grant all on all tables in schema public to service_role;");
  // 808 needs the tables of its own areas to exist; their shape does not matter here.
  const { TABLES, AREAS, WITHDRAWN_COLUMNS } = await bundle("export * from './src/lib/data-d1/tables';");
  for (const area of ["catalogo", "eventos", "correo", "auditoria"]) for (const t of tablasDe(AREAS, area)) await pg.exec(`create table ${t}(${Object.keys(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map((c) => `${c} text`)})`);
  await pg.exec(migration("808_area_copies"));
  await pg.exec(m824);
  await pg.exec(read("supabase/migrations/823_notice_copies.sql"));
  await pg.exec(part(read("supabase/migrations/814_queue_contact_copies.sql"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/)); await pg.exec(read("supabase/migrations/845_notices_from_d1.sql"));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return dir;
})();

export let pg, asked, app, sentBy = [];
export const many = async (sql, args) => (await pg.query(sql, args)).rows;
export function client(who) {
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "*", o = {}, max = null, single = false, change = null, added = null, upsert = false, removal = false;
    const bind = (v) => { args.push(v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v); return `$${args.length}`; };
    const condition = (name, op, v, c = name.replace(/->>(\w+)$/, "->>'$1'")) => (op === "is" && v === "null" ? `t.${c} is null` : op === "not.is" ? `t.${c} is not null` : op === "cs" ? `t.${c} @> ${bind(v.replace(/[{}]/g, "").split(","))}` : `t.${c} ${{ eq: "=", neq: "<>", gte: ">=" }[op]} ${bind(v)}`);
    // The `or` of PostgREST as the routes write it: and(a.eq.x,b.is.null),c.eq.y
    const either = (text) => text.split(/,(?![^(]*\))/).map((piece) => { const all = /^and\((.*)\)$/.exec(piece); return "(" + (all ? all[1].split(",") : [piece]).map((x) => { const [c, op, ...v] = x.split("."); return op === "not" ? condition(c, "not.is") : condition(c, op, v.join(".")); }).join(" and ") + ")"; }).join(" or ");
    const add = (c, op, v) => { where.push(condition(c, op, v)); return q; };
    const q = {
      select(c = "*", options = {}) { cols = c; o = options; return q; }, eq: (c, v) => add(c, "eq", v), neq: (c, v) => add(c, "neq", v), gte: (c, v) => add(c, "gte", v), abortSignal: () => q, is: (c) => add(c, "is", "null"),
      not(c, op, v) { if (op === "is") return add(c, "not.is"); where.push(`not (${condition(c, op, v)})`); return q; },
      in(c, v) { where.push(`t.${c}::text = any(${bind(v)}::text[])`); return q; }, or(text) { where.push(`(${either(text)})`); return q; },
      contains(c, v) { where.push(`t.${c} @> ${bind(v)}::jsonb`); return q; },
      order(c, { ascending = true, nullsFirst } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}${nullsFirst === false ? " nulls last" : ""}`); return q; }, limit(n) { max = n; return q; },
      maybeSingle() { single = true; return q; }, single() { single = true; return q; },
      update(v) { change = v; return q; }, delete() { removal = true; return q; }, insert(v) { added = v; return q; }, upsert(v, x = {}) { added = v; upsert = x.onConflict ?? true; return q; },
      async run() {
        asked.push(who === "session" ? `session:${table}` : table);
        const w = () => (where.length ? ` where ${where.join(" and ")}` : "");
        try {
          if (removal) { await pg.query(`delete from public.${table} t${w()}`, args); return { data: null, error: null }; }
          if (added) { const names = Object.keys(added), marks = names.map((n) => bind(added[n])); const r = await many(`insert into public.${table}(${names}) values(${marks})${typeof upsert === "string" ? ` on conflict(${upsert}) do update set ${names.map((n) => `${n}=excluded.${n}`)}` : upsert ? " on conflict do nothing" : ""} returning to_jsonb(${table}.*) j`, args); return { data: single ? r[0]?.j ?? null : r.map((x) => x.j), error: null }; }
          if (change) { const set = Object.entries(change).map(([k, v]) => `${k}=${bind(v)}`); const r = await many(`update public.${table} t set ${set}${w()} returning to_jsonb(t) j`, args); return { data: r.map((x) => x.j), error: null }; }
          if (o.head) return { data: null, count: Number((await many(`select count(*) n from public.${table} t${w()}`, args))[0].n), error: null };
          const joined = cols.includes("professionals(");
          const plain = joined ? (cols.startsWith("*") ? "*" : null) : cols;
          const rows = (await many(`select to_jsonb(t) j from public.${table} t${w()}${order.length ? ` order by ${order}` : ""}${max === null ? "" : ` limit ${max}`}`, args)).map((r) => r.j);
          const person = async (id) => (await many(`select to_jsonb(p) j from (select full_name,avatar_url${cols.includes("is_disabled") ? ",is_disabled" : ""} from profiles where id=$1) p`, [id]))[0]?.j ?? null;
          const professional = async (id) => { const p = (await many("select to_jsonb(p) j from professionals p where id=$1", [id]))[0]?.j; return p ? { id: p.id, ...(cols.includes("profile_id, business") ? { profile_id: p.profile_id } : {}), slug: p.slug, business_name: p.business_name, public_business_name_only: p.public_business_name_only, whatsapp: p.whatsapp, is_banned: p.is_banned, profiles: await person(p.profile_id) } : null; };
          let data = rows;
          if (table === "professionals" && cols.includes("profiles(")) data = await Promise.all(rows.map((r) => professional(r.id)));
          else if (joined) data = await Promise.all(rows.map(async (r) => ({ ...r, professionals: await professional(r.professional_id) })));
          else if (plain !== "*") { const names = plain.split(",").map((c) => c.trim()); data = rows.map((r) => { for (const n of names) assert.ok(n in r, `${table}.${n}`); return Object.fromEntries(names.map((n) => [n, r[n]])); }); }
          return { data: single ? data[0] ?? null : data, error: null };
        } catch (e) { return { data: null, count: null, error: { message: e.message } }; }
      },
      then: (ok, no) => q.run().then(ok, no),
    };
    return q;
  };
  return { from, rpc: async (name, a = {}) => {
    const keys = Object.keys(a), call = `public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}`)})`, values = keys.map((k) => (Array.isArray(a[k]) && /^p_(attachment_urls|messages)$/.test(k) ? JSON.stringify(a[k]) : a[k]));
    try {
      sentBy.push(name);
      if (name.startsWith("send_direct") && !name.endsWith("_once")) return { data: (await many(`select to_jsonb(s) j from ${call} s`, values)).map((r) => r.j), error: null };
      return { data: (await many(`select ${call} j`, values))[0].j, error: null };
    } catch (e) { return { data: null, error: { message: e.message, code: e.code, hint: e.hint } }; }
  } };
}
export const rpc = async (name, a) => { const r = await client("admin").rpc(name, a); if (r.error) throw new Error(r.error.message); return r.data; };
/** The session of the person in `globalThis.__who`: {id, totp?, aal?}. */
export const session = () => {
  const who = globalThis.__who, user = who && { id: who.id, factors: who.totp ? [{ factor_type: "totp", status: "verified" }] : [] };
  return { ...client("session"), auth: {
    getSession: async () => ({ data: { session: who ? { access_token: `t-${who.id}-${who.aal}`, expires_at: Date.now() / 1000 + 600 } : null } }),
    getUser: async () => ({ data: { user }, error: null }),
    getClaims: async () => ({ data: { claims: { sub: who?.id, aal: who?.aal ?? "aal1" } }, error: null }),
  } };
};
export function d1() {
  const sql = new DatabaseSync(":memory:");
  for (const f of ["0001_areas", "0014_notices", "0015_chat", "0019_favorites", "0024_favorites_first", "0030_notices_first"]) sql.exec(read(`cloudflare/d1/datos/migrations/${f}.sql`));
  aplicar0071(sql);
  const prepare = (text, values = []) => ({
    bind: (...v) => prepare(text, v), now: () => (/^\s*(select|with)\b/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  return { sql, prepare: (t) => prepare(t), batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
}
export const TABLE_NAMES = ["direct_conversations", "direct_messages", "user_blocks"];
export const copy = (table) => globalThis.__d1.sql.prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));
export const source = async (table) => (await many(`select to_jsonb(t) j from ${table} t`)).map((r) => r.j);
export const sorted = (rows) => rows.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();
export const same = async () => { for (const t of TABLE_NAMES) assert.deepEqual(sorted(copy(t)), sorted((await source(t)).map((r) => sinLoRetirado(app.WITHDRAWN_COLUMNS, t, r))), t); };
export const count = async (sql) => Number((await many(sql))[0].n);
export const settle = async () => { for (let i = 0; i < 4; i++) { await Promise.all(globalThis.__later); await new Promise((r) => setTimeout(r, 1)); } };

export const PATH = `${C1}/${ANA}/foto.png`;
export const SEED = `
insert into auth.users values('${ANA}'),('${BETO}'),('${CARLA}');
insert into profiles(id,full_name) values('${ANA}','Ana'),('${BETO}','Beto'),('${CARLA}','Carla');
insert into professionals values('${PRO_BETO}','${BETO}','beto','Taller Beto',false,'8888-0000'),('${PRO_CARLA}','${CARLA}','carla',null,false,null);
insert into direct_conversations(id,client_id,professional_id,professional_profile_id,subject) values('${C1}','${ANA}','${PRO_BETO}','${BETO}','Puerta'),('${C2}','${ANA}','${PRO_CARLA}','${CARLA}',null);
select send_direct_message_atomic('${C1}','${ANA}','Hola «Beto» ñ');
select send_direct_message_atomic('${C1}','${BETO}','Buenas');
select send_direct_message_atomic('${C1}','${ANA}','','[{"path":"${PATH}","name":"foto.png","type":"image/png","size":10}]');
select send_direct_message_atomic('${C2}','${CARLA}','Cotización');`;
export const SWITCHES = ["CHAT_D1_SYNC", "CHAT_D1_READ"], NOTICES = ["NOTICES_D1_SYNC", "NOTICES_D1_READ"];
beforeEach(async () => {
  [...SWITCHES, ...NOTICES].forEach((k) => delete process.env[k]);
  await pg?.close(); pg = new PGlite({ loadDataDir: base }); await pg.exec("set timezone='UTC'");
  // The clock of PGlite counts in milliseconds: without the pause two messages can have the same hour, and any order.
  for (const statement of SEED.split(";\n").filter((s) => s.trim())) { await pg.exec(statement); if (statement.includes("send_direct_message_atomic(")) await new Promise((r) => setTimeout(r, 2)); }
  await pg.exec("set role service_role");
  asked = []; Object.assign(globalThis, { __d1: d1(), __db: client("admin"), __who: null, __session: session, __later: [], __quarantined: [], __r2: { delete: async () => {} } });
  app = await bundle(SOURCE);
});
after(() => pg?.close());
export async function fill(area = "chat") {
  for (let i = 0; i < 6; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, area, HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; }
  globalThis.__d1.sql.prepare("update copy_state set v=? where area=? and k='fresh_at'").run(String(Date.now()), area);
  asked.length = 0;
}
export const on = async () => { SWITCHES.forEach((k) => { process.env[k] = "1"; }); await fill(); };
export const minute = () => app.syncArea(globalThis.__d1, rpc, "chat", HOST);
export const call = async (who, route, method, { query = "", body } = {}) => {
  globalThis.__who = who && (typeof who === "string" ? { id: who } : who);
  const r = await app[route][method](new Request(`https://site.test/api/x${query}`, { method, headers: { origin: "https://site.test", "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }));
  await settle();
  return { status: r.status, ...(await r.json()) };
};
export const list = (who, query = "?copia=1") => call(who, "chat", "GET", { query });
export const thread = (who, id = C1, copia = true) => call(who, "chat", "GET", { query: `?id=${id}${copia ? "&copia=1" : ""}` });
export const send = (who, body) => call(who, "chat", "POST", { body });
export const askedMessages = () => asked.includes("direct_messages");
/** Both people have opened their chats: nothing is left to mark. */
export const readAll = async () => { for (const [who, id] of [[ANA, C1], [BETO, C1], [ANA, C2], [CARLA, C2]]) await thread(who, id, false); };
