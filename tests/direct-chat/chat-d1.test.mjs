// Run: node --test tests/direct-chat/chat-d1.test.mjs
// The copy of direct messages in D1 (docs/infra/chat-d1.md): the real tables, send functions and notice triggers, migrations
// 808 and 824 as shipped on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the chat routes with the switches
// off and on. Never a hosted database.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const HOST = "demo.supabase.co", uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ANA = uid(1), BETO = uid(2), CARLA = uid(3), PRO_BETO = uid(12), PRO_CARLA = uid(13), C1 = uid(101), C2 = uid(102);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test" });
console.error = console.warn = () => {};

const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1,PLACE_PHOTOS:globalThis.__r2},ctx:{waitUntil:(p)=>globalThis.__later.push(p)}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>globalThis.__session();",
  "@/lib/supabase/get-user": "export const safeGetUser=async()=>globalThis.__who?{id:globalThis.__who.id,email:null}:null;",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;",
  "@/lib/realtime/emitir": "export const avisar=()=>{},avisarBandeja=()=>{},avisarHilo=()=>{},avisarMensaje=()=>{};",
  "@/lib/realtime/areas-server": "export const areaEncendida=()=>false;",
  "@/lib/after-response": "export const despuesDeResponder=(p)=>{globalThis.__later.push(Promise.resolve(p).catch(()=>{}));};",
  "@/lib/moderation/files": "export const quarantinedPaths=async()=>new Set(globalThis.__quarantined);",
  "@/lib/direct-chat/outside-app-notify": "export const usersWithFreshPush=async()=>new Set(),notifyRecipientOutsideApp=async(x)=>{globalThis.__outside?.push([x.messageId,!!x.onlyEmail]);};",
  "@/lib/push/notify": "export const sendNotificationPush=async()=>{globalThis.__pushes=(globalThis.__pushes??0)+1;};", "@/lib/push/worker": "export const drainPushOutbox=async()=>{};",
  "@/lib/notifications/invitar-ahora": "export const invitarAResenaAhora=async()=>{};",
  "@/lib/analytics/server-interactions": "export const recordServerInteraction=async(a,b,x)=>{globalThis.__counted?.push(x.id);};",
  "@/lib/direct-chat/availability": "export const contactAvailability=async()=>({}),requestArrivesInMessages=async()=>false;",
  "@/lib/projects/project-access-server": "export const projectForProfessional=async()=>null;",
  "@/lib/files": "export const fileBucket=()=>({remove:async()=>({}),createSignedUrl:async(p)=>({data:{signedUrl:`signed:${p}`}})});",
  "@/lib/files/access": "export const CHAT_BUCKET='direct-message-attachments',attachmentUrl=(b,p)=>`/file/${p}`;",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} };
const bundle = async (contents) => {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react", "sharp"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
  const file = join(mkdtempSync(join(tmpdir(), "chat-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/(from |import\()"(next\/[\w/]+|react)"/g, (_, how, m) => `${how}"${import.meta.resolve(m === "react" ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas} from './src/lib/data-d1';
 export * as chat from './src/app/api/direct-chat/route';export * as message from './src/app/api/direct-chat/mensaje/route';export * as block from './src/app/api/block/route';`;

const read = (f) => readFileSync(f, "utf8");
const part = (sql, pattern) => { const m = pattern.exec(sql); assert.ok(m, String(pattern)); return m[0]; };
const migration = (name) => read(`supabase/migrations/${name}.sql`);
const m824 = read("supabase/migrations/824_chat_copies.sql"), undo824 = read("docs/infra/rollback/824_chat_copies.sql");
const base = await (async () => {
  const pg = new PGlite();
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
    create schema auth;create table auth.users(id uuid primary key);create function auth.role() returns text language sql as 'select ''service_role''';grant usage on schema auth to service_role;
    create table profiles(id uuid primary key references auth.users(id) on delete cascade,role text default 'client',is_disabled boolean default false,full_name text,avatar_url text,confirmaciones_de_lectura boolean default true);
    create table professionals(id uuid primary key,profile_id uuid references profiles(id) on delete cascade,slug text,business_name text,public_business_name_only boolean,whatsapp text);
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
  const { TABLES, AREAS } = await bundle("export * from './src/lib/data-d1/tables';");
  for (const area of ["catalogo", "eventos", "correo", "auditoria"]) for (const t of AREAS[area].tables) await pg.exec(`create table ${t}(${Object.keys(TABLES[t]).map((c) => `${c} text`)})`);
  await pg.exec(migration("808_area_copies"));
  await pg.exec(m824);
  await pg.exec(read("supabase/migrations/823_notice_copies.sql"));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return dir;
})();

let pg, asked, app, sentBy = [];
const many = async (sql, args) => (await pg.query(sql, args)).rows;
function client(who) {
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "*", o = {}, max = null, single = false, change = null, added = null, upsert = false, removal = false;
    const bind = (v) => { args.push(v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v); return `$${args.length}`; };
    const condition = (name, op, v, c = name.replace(/->>(\w+)$/, "->>'$1'")) => (op === "is" && v === "null" ? `t.${c} is null` : op === "not.is" ? `t.${c} is not null` : op === "cs" ? `t.${c} @> ${bind(v.replace(/[{}]/g, "").split(","))}` : `t.${c} ${{ eq: "=", neq: "<>" }[op]} ${bind(v)}`);
    // The `or` of PostgREST as the routes write it: and(a.eq.x,b.is.null),c.eq.y
    const either = (text) => text.split(/,(?![^(]*\))/).map((piece) => { const all = /^and\((.*)\)$/.exec(piece); return "(" + (all ? all[1].split(",") : [piece]).map((x) => { const [c, op, ...v] = x.split("."); return op === "not" ? condition(c, "not.is") : condition(c, op, v.join(".")); }).join(" and ") + ")"; }).join(" or ");
    const add = (c, op, v) => { where.push(condition(c, op, v)); return q; };
    const q = {
      select(c = "*", options = {}) { cols = c; o = options; return q; }, eq: (c, v) => add(c, "eq", v), neq: (c, v) => add(c, "neq", v), is: (c) => add(c, "is", "null"),
      not(c, op, v) { if (op === "is") return add(c, "not.is"); where.push(`not (${condition(c, op, v)})`); return q; },
      in(c, v) { where.push(`t.${c}::text = any(${bind(v)}::text[])`); return q; }, or(text) { where.push(`(${either(text)})`); return q; },
      contains(c, v) { where.push(`t.${c} @> ${bind(v)}::jsonb`); return q; },
      order(c, { ascending = true, nullsFirst } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}${nullsFirst === false ? " nulls last" : ""}`); return q; }, limit(n) { max = n; return q; },
      maybeSingle() { single = true; return q; }, single() { single = true; return q; },
      update(v) { change = v; return q; }, delete() { removal = true; return q; }, insert(v) { added = v; return q; }, upsert(v) { added = v; upsert = true; return q; },
      async run() {
        asked.push(who === "session" ? `session:${table}` : table);
        const w = () => (where.length ? ` where ${where.join(" and ")}` : "");
        try {
          if (removal) { await pg.query(`delete from public.${table} t${w()}`, args); return { data: null, error: null }; }
          if (added) { const names = Object.keys(added), marks = names.map((n) => bind(added[n])); const r = await many(`insert into public.${table}(${names}) values(${marks})${upsert ? " on conflict do nothing" : ""} returning to_jsonb(${table}.*) j`, args); return { data: single ? r[0]?.j ?? null : r.map((x) => x.j), error: null }; }
          if (change) { const set = Object.entries(change).map(([k, v]) => `${k}=${bind(v)}`); const r = await many(`update public.${table} t set ${set}${w()} returning to_jsonb(t) j`, args); return { data: r.map((x) => x.j), error: null }; }
          if (o.head) return { data: null, count: Number((await many(`select count(*) n from public.${table} t${w()}`, args))[0].n), error: null };
          const joined = cols.includes("professionals(");
          const plain = joined ? (cols.startsWith("*") ? "*" : null) : cols;
          const rows = (await many(`select to_jsonb(t) j from public.${table} t${w()}${order.length ? ` order by ${order}` : ""}${max === null ? "" : ` limit ${max}`}`, args)).map((r) => r.j);
          const person = async (id) => (await many("select to_jsonb(p) j from (select full_name,avatar_url from profiles where id=$1) p", [id]))[0]?.j ?? null;
          const professional = async (id) => { const p = (await many("select to_jsonb(p) j from professionals p where id=$1", [id]))[0]?.j; return p ? { id: p.id, slug: p.slug, business_name: p.business_name, public_business_name_only: p.public_business_name_only, whatsapp: p.whatsapp, profiles: await person(p.profile_id) } : null; };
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
    const keys = Object.keys(a), call = `public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}`)})`, values = keys.map((k) => (Array.isArray(a[k]) && k === "p_attachment_urls" ? JSON.stringify(a[k]) : a[k]));
    try {
      sentBy.push(name);
      if (name.startsWith("send_direct") && !name.endsWith("_once")) return { data: (await many(`select to_jsonb(s) j from ${call} s`, values)).map((r) => r.j), error: null };
      return { data: (await many(`select ${call} j`, values))[0].j, error: null };
    } catch (e) { return { data: null, error: { message: e.message, code: e.code, hint: e.hint } }; }
  } };
}
const rpc = async (name, a) => { const r = await client("admin").rpc(name, a); if (r.error) throw new Error(r.error.message); return r.data; };
/** The session of the person in `globalThis.__who`: {id, totp?, aal?}. */
const session = () => {
  const who = globalThis.__who, user = who && { id: who.id, factors: who.totp ? [{ factor_type: "totp", status: "verified" }] : [] };
  return { ...client("session"), auth: {
    getSession: async () => ({ data: { session: who ? { access_token: `t-${who.id}-${who.aal}`, expires_at: Date.now() / 1000 + 600 } : null } }),
    getUser: async () => ({ data: { user }, error: null }),
    getClaims: async () => ({ data: { claims: { sub: who?.id, aal: who?.aal ?? "aal1" } }, error: null }),
  } };
};
function d1() {
  const sql = new DatabaseSync(":memory:");
  for (const f of ["0001_areas", "0014_notices", "0015_chat"]) sql.exec(read(`cloudflare/d1/datos/migrations/${f}.sql`));
  const prepare = (text, values = []) => ({
    bind: (...v) => prepare(text, v), now: () => (/^\s*select/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  return { sql, prepare: (t) => prepare(t), batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
}
const TABLE_NAMES = ["direct_conversations", "direct_messages", "user_blocks"];
const copy = (table) => globalThis.__d1.sql.prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));
const source = async (table) => (await many(`select to_jsonb(t) j from ${table} t`)).map((r) => r.j);
const sorted = (rows) => rows.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();
const same = async () => { for (const t of TABLE_NAMES) assert.deepEqual(sorted(copy(t)), sorted(await source(t)), t); };
const count = async (sql) => Number((await many(sql))[0].n);
const settle = async () => { for (let i = 0; i < 4; i++) { await Promise.all(globalThis.__later); await new Promise((r) => setTimeout(r, 1)); } };

const PATH = `${C1}/${ANA}/foto.png`;
const SEED = `
insert into auth.users values('${ANA}'),('${BETO}'),('${CARLA}');
insert into profiles(id,full_name) values('${ANA}','Ana'),('${BETO}','Beto'),('${CARLA}','Carla');
insert into professionals values('${PRO_BETO}','${BETO}','beto','Taller Beto',false,'8888-0000'),('${PRO_CARLA}','${CARLA}','carla',null,false,null);
insert into direct_conversations(id,client_id,professional_id,professional_profile_id,subject) values('${C1}','${ANA}','${PRO_BETO}','${BETO}','Puerta'),('${C2}','${ANA}','${PRO_CARLA}','${CARLA}',null);
select send_direct_message_atomic('${C1}','${ANA}','Hola «Beto» ñ');
select send_direct_message_atomic('${C1}','${BETO}','Buenas');
select send_direct_message_atomic('${C1}','${ANA}','','[{"path":"${PATH}","name":"foto.png","type":"image/png","size":10}]');
select send_direct_message_atomic('${C2}','${CARLA}','Cotización');`;
const SWITCHES = ["CHAT_D1_SYNC", "CHAT_D1_READ"], NOTICES = ["NOTICES_D1_SYNC", "NOTICES_D1_READ"];
beforeEach(async () => {
  [...SWITCHES, ...NOTICES].forEach((k) => delete process.env[k]);
  await pg?.close(); pg = new PGlite({ loadDataDir: base }); await pg.exec("set timezone='UTC'");
  for (const statement of SEED.split(";\n").filter((s) => s.trim())) await pg.exec(statement);
  await pg.exec("set role service_role");
  asked = []; Object.assign(globalThis, { __d1: d1(), __db: client("admin"), __who: null, __session: session, __later: [], __quarantined: [], __r2: { delete: async () => {} } });
  app = await bundle(SOURCE);
});
after(() => pg?.close());
async function fill(area = "chat") {
  for (let i = 0; i < 6; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, area, HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; }
  globalThis.__d1.sql.prepare("update copy_state set v=? where area=? and k='fresh_at'").run(String(Date.now()), area);
  asked.length = 0;
}
const on = async () => { SWITCHES.forEach((k) => { process.env[k] = "1"; }); await fill(); };
const minute = () => app.syncArea(globalThis.__d1, rpc, "chat", HOST);
const call = async (who, route, method, { query = "", body } = {}) => {
  globalThis.__who = who && (typeof who === "string" ? { id: who } : who);
  const r = await app[route][method](new Request(`https://site.test/api/x${query}`, { method, headers: { origin: "https://site.test", "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }));
  await settle();
  return { status: r.status, ...(await r.json()) };
};
const list = (who, query = "?copia=1") => call(who, "chat", "GET", { query });
const thread = (who, id = C1, copia = true) => call(who, "chat", "GET", { query: `?id=${id}${copia ? "&copia=1" : ""}` });
const send = (who, body) => call(who, "chat", "POST", { body });
const askedMessages = () => asked.includes("direct_messages");
/** Both people have opened their chats: nothing is left to mark. */
const readAll = async () => { for (const [who, id] of [[ANA, C1], [BETO, C1], [ANA, C2], [CARLA, C2]]) await thread(who, id, false); };

test("the columns are the same in the application, D1 and the tables of the source", async () => {
  for (const table of TABLE_NAMES) {
    const spec = app.TABLES[table];
    const columns = await many(`select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name='${table}'`);
    assert.deepEqual(columns.map((r) => r.c).sort(), Object.keys(spec).sort(), table);
    assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${table}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), Object.keys(spec).sort(), table);
    for (const { c, d } of columns) assert.equal(spec[c], d === "boolean" ? "bool" : d === "integer" ? "num" : d === "jsonb" || d === "ARRAY" ? "json" : d === "text" ? "text" : "id", `${table}.${c}`);
  }
});

test("off: the database answers as before, also when the browser allows the copy, and D1 is not touched", async () => {
  const plain = await list(ANA, ""), allowed = await list(ANA);
  assert.deepEqual(allowed, plain);
  assert.equal(plain.conversations.length, 2);
  assert.equal((await thread(ANA)).messages.length, 3);
  assert.ok(askedMessages() && !asked.some((t) => t.startsWith("session:")));
  for (const t of TABLE_NAMES) assert.equal(globalThis.__d1.sql.prepare(`select count(*) n from ${t}`).get().n, 0);
});

test("lists and history answer the same from the copy as from the database, without asking it for messages", async () => {
  await readAll();
  const all = async () => {
    const out = {};
    for (const who of [ANA, BETO, CARLA]) for (const q of ["", "?status=archived"]) out[`${who}${q}`] = await list(who, q ? `${q}&copia=1` : "?copia=1");
    for (const [who, id] of [[ANA, C1], [BETO, C1], [ANA, C2], [CARLA, C2]]) out[`${who} ${id}`] = await thread(who, id);
    return out;
  };
  const before = await all();
  await on(); const after = await all();
  assert.deepEqual(after, before);
  assert.ok(!askedMessages(), "the copy answered the messages");
  asked.length = 0; await list(ANA);
  assert.ok(!asked.includes("direct_conversations"), "the copy answered the list");
  await same();
  asked.length = 0; await list(ANA, "");
  assert.ok(asked.includes("direct_conversations"), "without copia=1 the database answers");
});

test("the copy never answers when opening a thread would have to mark something, and unread counts stay the same", async () => {
  await on();
  const unread = () => many(`select id,client_unread_count c,professional_unread_count p from direct_conversations order by id`);
  asked.length = 0;
  const opened = await thread(BETO);
  assert.ok(askedMessages(), "unread messages: the database answers and marks them");
  assert.equal(opened.messages.length, 3);
  assert.deepEqual((await unread()).map((r) => [r.c, r.p]), [[1, 0], [1, 0]]);
  // Ana's side of the first conversation and the second conversation were not touched.
  assert.equal(await count(`select count(*) n from direct_messages where conversation_id='${C2}' and read_at is not null`), 0);
  await minute();
  const listed = await list(ANA);
  assert.deepEqual(listed.conversations.map((c) => [c.id, c.client_unread_count]), [[C2, 1], [C1, 1]]);
});

test("a send gives one message, one notice and one push, and it is never missing from the history", async () => {
  await readAll(); await on();
  const toBeto = () => count(`select count(*) n from notification_push_outbox o join notifications n on n.id=o.notification_id where n.user_id='${BETO}' and n.type='direct_message' and o.status='pending' and n.message='nuevo'`);
  const sent = await send(ANA, { conversationId: C1, message: "nuevo" });
  assert.equal(sent.status, 200);
  assert.equal(await count("select count(*) n from direct_messages where body='nuevo'"), 1);
  assert.equal(await toBeto(), 1);
  assert.equal(await count(`select count(*) n from notifications where user_id='${BETO}' and type='direct_message' and data->>'conversation_id'='${C1}'`), 1);
  assert.equal(await count(`select professional_unread_count n from direct_conversations where id='${C1}'`), 1);
  assert.equal((await thread(ANA)).messages.at(-1).body, "nuevo");
  await same();
  // Written only by SQL and not copied yet: the conversation names a newer message than the copy has.
  await thread(BETO, C1, false); await minute();
  await pg.exec(`select send_direct_message_atomic('${C1}','${BETO}','solo en la base')`);
  asked.length = 0;
  assert.equal((await thread(BETO)).messages.at(-1).body, "solo en la base");
  assert.ok(askedMessages());
});

test("a conversation row that reached the copy before its message does not hide the message", async () => {
  await readAll(); await on();
  await send(ANA, { conversationId: C1, message: "nuevo" });
  await thread(BETO, C1, false); await minute();
  globalThis.__d1.sql.exec("delete from direct_messages where body='nuevo'");
  asked.length = 0;
  assert.equal((await thread(ANA)).messages.at(-1).body, "nuevo");
  assert.ok(askedMessages());
});

test("a copy that is behind never takes back a tick; with read receipts off the copy still answers", async () => {
  await on();
  await thread(BETO, C1, false); await minute();
  // Delivered and read in the database, not copied yet: Ana's messages have no mark in the copy.
  await thread(ANA, C1, false); await minute();
  await send(ANA, { conversationId: C1, message: "visto" });
  await minute();
  await thread(BETO, C1, false);
  globalThis.__d1.sql.prepare("update copy_state set v=? where area='chat' and k='fresh_at'").run(String(Date.now()));
  assert.ok(!copy("direct_messages").find((m) => m.body === "visto").read_at);
  asked.length = 0;
  assert.ok((await thread(ANA)).messages.at(-1).read_at);
  assert.ok(askedMessages(), "a mark of one's own is pending in the copy");
  await pg.exec(`reset role;update profiles set confirmaciones_de_lectura=false where id='${ANA}';set role service_role`);
  await minute(); asked.length = 0;
  assert.equal((await thread(ANA)).messages.at(-1).read_at, null);
  assert.ok(!askedMessages(), "receipts off: nothing of read marks is waited for");
});

test("editing, deleting and hiding are in the copy when the answer leaves", async () => {
  await readAll(); await on();
  const mine = (await many(`select id from direct_messages where conversation_id='${C1}' and sender_id='${ANA}' order by created_at`)).map((r) => r.id);
  assert.equal((await call(ANA, "message", "PATCH", { body: { messageId: mine[0], body: "corregido" } })).status, 200);
  assert.equal(copy("direct_messages").find((m) => m.id === mine[0]).body, "corregido");
  assert.equal((await call(ANA, "message", "DELETE", { body: { messageId: mine[1], scope: "everyone" } })).status, 200);
  const gone = copy("direct_messages").find((m) => m.id === mine[1]);
  assert.deepEqual([gone.body, gone.attachment_urls, !!gone.deleted_at], ["", [], true]);
  assert.equal((await call(BETO, "message", "DELETE", { body: { messageId: mine[0], scope: "me" } })).status, 200);
  asked.length = 0;
  assert.ok(!(await thread(BETO)).messages.some((m) => m.id === mine[0]), "hidden for Beto");
  assert.ok((await thread(ANA)).messages.some((m) => m.id === mine[0]), "Ana keeps it");
  assert.ok(!askedMessages(), "from the copy");
  await same();
});

test("the notice of an edited or deleted message does not keep the previous text, nor does its copy", async () => {
  await readAll(); await on();
  NOTICES.forEach((k) => { process.env[k] = "1"; });
  await send(ANA, { conversationId: C1, message: "texto anterior" });
  await fill("avisos");
  const notice = () => copy("notifications").find((n) => n.user_id === BETO && n.type === "direct_message" && n.data.conversation_id === C1).message;
  assert.equal(notice(), "texto anterior");
  const [{ id: messageId }] = await many("select id from direct_messages where body='texto anterior'");
  assert.equal((await call(ANA, "message", "PATCH", { body: { messageId, body: "texto nuevo" } })).status, 200);
  assert.equal(notice(), "texto nuevo");
  assert.equal((await call(ANA, "message", "DELETE", { body: { messageId, scope: "everyone" } })).status, 200);
  assert.equal(notice(), (await many("select message m from notifications where type='direct_message' and user_id=$1 and data->>'conversation_id'=$2", [BETO, C1]))[0].m);
  assert.doesNotMatch(notice(), /texto/);
});

test("a closed account with an open session gets 401 from every handler and changes nothing, off and on", async () => {
  await readAll();
  const [{ id: messageId }] = await many(`select id from direct_messages where conversation_id='${C1}' and sender_id='${ANA}' limit 1`);
  await pg.exec(`reset role;update profiles set is_disabled=true where id='${ANA}';set role service_role`);
  const all = async () => sorted([...await source("direct_messages"), ...await source("direct_conversations"), ...await source("user_blocks")]);
  const before = await all();
  for (const mode of ["off", "on"]) {
    if (mode === "on") await on();
    for (const [route, method, o] of [
      ["chat", "GET", {}], ["chat", "GET", { query: `?id=${C1}&copia=1` }], ["chat", "POST", { body: { conversationId: C1, message: "x" } }], ["chat", "PATCH", { body: { conversationId: C1, status: "archived" } }], ["chat", "DELETE", { body: { conversationId: C1 } }],
      ["message", "PATCH", { body: { messageId, body: "x" } }], ["message", "DELETE", { body: { messageId, scope: "me" } }],
      ["block", "GET", {}], ["block", "POST", { body: { profileId: BETO } }], ["block", "DELETE", { query: `?profileId=${BETO}` }],
    ]) assert.equal((await call(ANA, route, method, o)).status, 401, `${mode} ${method} ${route}`);
  }
  assert.deepEqual(await all(), before);
});

test("another account cannot read, write in, change nor delete a conversation of others, off and on", async () => {
  await readAll();
  for (const mode of ["off", "on"]) {
    if (mode === "on") await on();
    const before = await source("direct_messages"), conversations = await source("direct_conversations");
    const [message] = await many(`select id from direct_messages where conversation_id='${C1}' and sender_id='${ANA}' limit 1`);
    for (const who of [CARLA, null]) {
      assert.deepEqual((await list(who)).conversations?.map((c) => c.id), who ? [C2] : undefined, mode);
      for (const [route, method, o] of [
        ["chat", "GET", { query: `?id=${C1}&copia=1` }], ["chat", "POST", { body: { conversationId: C1, message: "x" } }], ["chat", "PATCH", { body: { conversationId: C1, read: true } }],
        ["chat", "PATCH", { body: { conversationId: C1, status: "archived" } }], ["chat", "PATCH", { body: { conversationId: C1, action: "block_and_report", reason: "abuso" } }],
        ["chat", "DELETE", { body: { conversationId: C1 } }], ["message", "PATCH", { body: { messageId: message.id, body: "otro" } }], ["message", "DELETE", { body: { messageId: message.id, scope: "everyone" } }],
      ]) assert.ok((await call(who, route, method, o)).status >= 400, `${mode} ${method} ${route}`);
    }
    assert.deepEqual(sorted(await source("direct_messages")), sorted(before), mode);
    assert.deepEqual(sorted(await source("direct_conversations")), sorted(conversations), mode);
  }
});

test("with the copy on, a closed account and a missing second factor read nothing", async () => {
  await readAll(); await on();
  for (const who of [{ id: ANA, totp: true }]) for (const q of ["", "?copia=1", "?conteo=1", `?id=${C1}&copia=1`]) assert.equal((await call(who, "chat", "GET", { query: q })).status, 403, q);
  assert.equal((await call({ id: ANA, totp: true, aal: "aal2" }, "chat", "GET", {})).status, 200);
  await pg.exec(`reset role;update profiles set is_disabled=true where id='${ANA}';set role service_role`);
  for (const q of ["", "?copia=1", "?status=archived&copia=1", "?status=blocked", "?conteo=1", `?id=${C1}`, `?id=${C1}&copia=1`]) assert.equal((await call(ANA, "chat", "GET", { query: q })).status, 401, q);
});

test("a block is in the copy at once: the blocked person loses the conversation from the list", async () => {
  await readAll(); await on();
  assert.equal((await call(ANA, "block", "POST", { body: { profileId: BETO, reason: "abuso" } })).status, 200);
  asked.length = 0;
  assert.deepEqual((await list(BETO)).conversations, []);
  assert.deepEqual((await list(ANA)).conversations.map((c) => c.id), [C2]);
  assert.equal((await send(BETO, { conversationId: C1, message: "x" })).status, 403);
  assert.equal(copy("user_blocks").length, 1);
  await same();
  assert.equal((await call(ANA, "block", "DELETE", { query: `?profileId=${BETO}` })).status, 200);
  assert.equal(copy("user_blocks").length, 0);
  assert.equal((await list(BETO)).conversations.length, 1);
  await same();
});

test("archiving, deleting a conversation and blocking from the chat are in the copy at once", async () => {
  await readAll(); await on();
  assert.equal((await call(ANA, "chat", "PATCH", { body: { conversationId: C2, status: "archived" } })).status, 200);
  assert.deepEqual((await list(ANA)).conversations.map((c) => c.id), [C1]);
  assert.deepEqual((await list(ANA, "?status=archived&copia=1")).conversations.map((c) => c.id), [C2]);
  assert.equal((await call(BETO, "chat", "DELETE", { body: { conversationId: C1 } })).status, 200);
  assert.deepEqual((await list(BETO)).conversations, []);
  assert.equal((await thread(BETO)).status, 404);
  assert.equal((await list(ANA)).conversations.length, 1, "Ana keeps hers");
  assert.equal((await call(CARLA, "chat", "PATCH", { body: { conversationId: C2, action: "block_and_report", reason: "abuso" } })).status, 200);
  assert.deepEqual((await list(ANA, "?status=archived&copia=1")).conversations, []);
  await same();
});

test("an account that is deleted leaves the copy with its conversations, messages and blocks", async () => {
  await on();
  await call(CARLA, "block", "POST", { body: { profileId: ANA } });
  await pg.exec(`reset role;delete from auth.users where id='${ANA}';set role service_role`);
  await app.refreshAreas();
  for (const t of TABLE_NAMES) assert.ok(!JSON.stringify(copy(t)).includes(ANA), t);
  await same();
  assert.match(read("src/lib/account-deletion/process.ts"), /await refreshAreas\(\)/);
});

test("when the copy is old or incomplete the database answers", async () => {
  await readAll(); await on();
  globalThis.__d1.sql.exec("update copy_state set v='1' where area='chat' and k='fresh_at'");
  asked.length = 0;
  assert.equal((await list(ANA)).conversations.length, 2);
  assert.equal((await thread(ANA)).messages.length, 3);
  assert.ok(asked.includes("direct_conversations") && askedMessages());
});

test("a file removed by moderation has no address, also from the copy", async () => {
  await readAll(); await on();
  globalThis.__quarantined = [PATH];
  asked.length = 0;
  const found = (await thread(BETO)).messages.find((m) => m.attachment_urls.length);
  assert.equal(found.attachment_urls[0].url, null);
  assert.ok(!askedMessages());
});

test("undoing 824 leaves messages, notices and sending as they were", async () => {
  await pg.exec("reset role");
  await pg.exec(undo824);
  const before = await count("select count(*) n from direct_messages");
  await pg.exec(`select send_direct_message_atomic('${C1}','${ANA}','después')`);
  assert.equal(await count("select count(*) n from direct_messages"), before + 1);
  assert.equal(await count("select count(*) n from area_sync_log where area='chat'"), 0);
});

test("the browser allows the copy only when nothing changed for a while", async () => {
  const listeners = {}, now = Date.now, add = (n, f) => { listeners[n] = f; };
  globalThis.window = { addEventListener: add }; globalThis.document = { addEventListener: add };
  let t = now(); Date.now = () => t;
  try {
    const browser = await bundle("export * from './src/lib/direct-chat/copia-cliente';");
    assert.equal(browser.rutaDeChat("/api/direct-chat"), "/api/direct-chat");
    t += 3 * 60_000;
    assert.equal(browser.rutaDeChat("/api/direct-chat"), "/api/direct-chat?copia=1");
    assert.equal(browser.rutaDeChat("/api/direct-chat?id=1"), "/api/direct-chat?id=1&copia=1");
    for (const event of ["directMessagesChanged", "notificationsChanged", "focus", "pageshow", "online", "contratacr:app-resume", "visibilitychange"]) {
      t += 3 * 60_000; listeners[event]();
      assert.equal(browser.rutaDeChat("/api/direct-chat"), "/api/direct-chat", event);
    }
    t += 3 * 60_000; browser.marcarCambioDeChat();
    assert.equal(browser.rutaDeChat("/api/direct-chat"), "/api/direct-chat");
  } finally { Date.now = now; delete globalThis.window; delete globalThis.document; }
});

// ── A message sent twice is saved once (docs/infra/envio-una-vez.md) ──
const file840 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/840_message_sent_once.sql`).find((f) => existsSync(f));
/** Only the part of the direct messages: the conversations with a business are in contactos-d1.test.mjs. */
const m840 = read(file840).replace(/-- Conversations with a business: as in 581[\s\S]*?(?=notify pgrst)/, "");
const with840 = async () => { await pg.exec(`reset role;${m840};set role service_role`); sentBy = []; Object.assign(globalThis, { __outside: [], __counted: [], __pushes: 0 }); };
const K = (n) => `00000000-0000-4000-a000-${String(n).padStart(12, "0")}`;
const effects = async (id = C1, who = BETO) => ({
  messages: await count(`select count(*) n from direct_messages where conversation_id='${id}'`),
  unread: await count(`select client_unread_count+professional_unread_count n from direct_conversations where id='${id}'`),
  queued: await count(`select count(*) n from notification_push_outbox where user_id='${who}'`),
  notices: await count(`select count(*) n from notifications where user_id='${who}'`), pushes: globalThis.__pushes,
});

test("sent twice with its key: one message, one notice, one push and one count; without a key, as always", async () => {
  await readAll(); await with840();
  const first = await send(ANA, { conversationId: C1, message: "una vez", sendKey: K(1) }), once = await effects();
  assert.equal(first.status, 200);
  const again = await send(ANA, { conversationId: C1, message: "una vez", sendKey: K(1).toUpperCase() });
  assert.equal(again.status, 200); assert.equal(again.message.id, first.message.id); assert.equal(again.message.body, "una vez");
  assert.deepEqual(await effects(), once);
  // The e-mail goes with the key of the message; WhatsApp only the first time.
  assert.deepEqual(globalThis.__outside, [[first.message.id, false], [first.message.id, true]]);
  // Read by the other person: a late retry does not tell them again, nor tells the sender that it was read.
  await thread(BETO, C1, false);
  const late = await send(ANA, { conversationId: C1, message: "una vez", sendKey: K(1) });
  assert.equal(late.message.id, first.message.id); assert.ok(!("read_at" in late.message) && !("hidden_for" in late.message));
  assert.equal(globalThis.__outside.length, 2);
  // A page or an app from before, and the same words on purpose.
  for (const sendKey of [undefined, "x", 7, null]) assert.equal((await send(ANA, { conversationId: C1, message: "una vez", sendKey })).status, 200);
  assert.equal((await send(ANA, { conversationId: C1, message: "una vez", sendKey: K(2) })).status, 200);
  assert.equal(await count("select count(*) n from direct_messages where body='una vez'"), 6);
});

test("saved, but the answer was lost: the retry gets the message, and its quote", async () => {
  await readAll(); await with840();
  const quoted = (await many(`select id from direct_messages where conversation_id='${C1}' order by created_at limit 1`))[0].id;
  const plain = globalThis.__db;
  globalThis.__db = { ...plain, rpc: async (name, a) => { const r = await plain.rpc(name, a); return name === "send_direct_message_once" ? { data: null, error: { message: "fetch failed", code: "" } } : r; } };
  const lost = await send(ANA, { conversationId: C1, message: "se cortó", sendKey: K(3), replyToId: quoted });
  assert.equal(lost.status, 500);
  assert.deepEqual(sentBy.filter((n) => n.startsWith("send_")), ["send_direct_message_once"], "in doubt it is never sent by the other function");
  globalThis.__db = plain;
  const again = await send(ANA, { conversationId: C1, message: "se cortó", sendKey: K(3), replyToId: quoted });
  assert.equal(again.status, 200); assert.equal(again.message.reply_to_id, quoted);
  assert.equal(await count("select count(*) n from direct_messages where body='se cortó'"), 1);
  assert.deepEqual(globalThis.__outside, [[again.message.id, true]], "the e-mail that the cut call never reached");
});

test("the key of somebody else, or of another conversation, gives nothing of theirs", async () => {
  await readAll(); await with840();
  const mine = await send(ANA, { conversationId: C1, message: "de Ana", sendKey: K(4) });
  const other = await send(BETO, { conversationId: C1, message: "de Beto", sendKey: K(4) });
  const elsewhere = await send(ANA, { conversationId: C2, message: "de Ana", sendKey: K(4) });
  assert.equal(new Set([mine, other, elsewhere].map((r) => r.message.id)).size, 3);
  assert.equal(other.message.sender_id, BETO); assert.equal(elsewhere.message.conversation_id, C2);
  assert.equal((await send(CARLA, { conversationId: C1, message: "de Ana", sendKey: K(4) })).status, 403);
  for (const [who, code] of [[CARLA, "42501"], [null, "42501"]]) {
    const r = await client("admin").rpc("send_direct_message_once", { p_conversation_id: C1, p_sender_id: who, p_send_key: K(4), p_content: "x", p_body: "de Ana" });
    assert.equal(r.error.code, code); assert.equal(r.data, null);
  }
  await pg.exec("set role authenticated");
  await assert.rejects(pg.query("select * from direct_message_sends"), /permission denied/);
  await assert.rejects(pg.query(`select send_direct_message_once('${C1}','${ANA}','${K(4)}','x','x')`), /permission denied/);
  await pg.exec("set role service_role");
});

test("another text with the same key is not taken for sent; the same file uploaded again is", async () => {
  await readAll(); await with840();
  assert.equal((await send(ANA, { conversationId: C1, message: "uno", sendKey: K(5) })).status, 200);
  const other = await send(ANA, { conversationId: C1, message: "dos", sendKey: K(5) });
  assert.equal(other.status, 409); assert.equal(other.message, undefined);
  assert.equal(await count("select count(*) n from direct_messages where body in('uno','dos')"), 1);
  const photo = (name) => [{ path: `${C1}/${ANA}/${name}`, name: "foto.png", type: "image/png", size: 10 }];
  const a = await send(ANA, { conversationId: C1, attachmentUrls: photo("1.png"), sendKey: K(6) }), b = await send(ANA, { conversationId: C1, attachmentUrls: photo("2.png"), sendKey: K(6) });
  assert.equal(b.message.id, a.message.id); assert.match(b.message.attachment_urls[0].path, /1\.png$/);
  // Edited or deleted afterwards: the retry gives it as it is now, and does not bring it back.
  assert.equal((await call(ANA, "message", "DELETE", { body: { messageId: a.message.id, scope: "everyone" } })).status, 200);
  const gone = await send(ANA, { conversationId: C1, attachmentUrls: photo("3.png"), sendKey: K(6) });
  assert.ok(gone.message.deleted_at); assert.deepEqual(gone.message.attachment_urls, []);
});

test("blocked or closed, a key opens nothing: neither a new message nor the one that was saved", async () => {
  await readAll(); await with840();
  assert.equal((await send(ANA, { conversationId: C1, message: "antes", sendKey: K(7) })).status, 200);
  assert.equal((await call(BETO, "chat", "PATCH", { body: { conversationId: C1, action: "block_and_report", reason: "molesta" } })).status, 200);
  const before = await count("select count(*) n from direct_messages");
  for (const [message, sendKey] of [["antes", K(7)], ["después", K(8)]]) {
    assert.equal((await send(ANA, { conversationId: C1, message, sendKey })).status, 403);
    const r = await client("admin").rpc("send_direct_message_once", { p_conversation_id: C1, p_sender_id: ANA, p_send_key: sendKey, p_content: "x", p_body: message });
    assert.equal(r.error.code, "42501");
  }
  await pg.exec(`update direct_conversations set status='archived' where id='${C2}'`);
  assert.equal((await send(ANA, { conversationId: C2, message: "cerrada", sendKey: K(9) })).status, 500);
  assert.equal(await count("select count(*) n from direct_messages"), before);
});

test("a note of voice sent twice keeps the audio of the saved one and drops the second upload", async () => {
  await readAll(); await with840();
  const dropped = []; globalThis.__r2 = { delete: async (k) => { dropped.push(...[k].flat()); } };
  const note = (n) => ({ key: `${HOST}/mensajes-voz/${C1}/${uid(n)}.webm`, durationMs: 23000 });
  const a = await send(ANA, { conversationId: C1, voice: note(901), sendKey: K(10) }), b = await send(ANA, { conversationId: C1, voice: note(902), sendKey: K(10) });
  assert.equal(a.status, 200); assert.equal(b.message.id, a.message.id); assert.equal(b.message.voice_key, note(901).key);
  assert.deepEqual(dropped, [note(902).key]);
  // Without an answer from the database the audio stays; refused by it, the audio goes.
  const plain = globalThis.__db; dropped.length = 0;
  globalThis.__db = { ...plain, rpc: async (name, x) => { await plain.rpc(name, x); return { data: null, error: { message: "fetch failed", code: "" } }; } };
  assert.equal((await send(ANA, { conversationId: C1, voice: note(903), sendKey: K(11) })).status, 500); assert.deepEqual(dropped, []);
  globalThis.__db = { ...plain, rpc: async () => ({ data: null, error: { message: "canceling statement", code: "57014" } }) };
  assert.equal((await send(ANA, { conversationId: C1, voice: note(904), sendKey: K(12) })).status, 500); assert.deepEqual(dropped, [note(904).key]);
});

test("the application before the migration, the migration before the application, and the way back", async () => {
  await readAll(); sentBy = [];
  const early = await send(ANA, { conversationId: C1, message: "sin la 840", sendKey: K(13) });
  assert.equal(early.status, 200); assert.deepEqual(sentBy, ["send_direct_message_once", "send_direct_message_atomic"]);
  await with840();
  // Whoever calls the functions of before keeps working.
  await rpc("send_direct_message_atomic", { p_conversation_id: C1, p_sender_id: ANA, p_body: "página vieja", p_attachment_urls: [] });
  assert.equal((await send(ANA, { conversationId: C1, message: "con la 840", sendKey: K(14) })).status, 200);
  // The keys are kept two days.
  await pg.exec("update direct_message_sends set created_at=now()-interval '3 days'");
  await send(ANA, { conversationId: C1, message: "limpia", sendKey: K(15) });
  assert.equal(await count("select count(*) n from direct_message_sends"), 1);
  const undo = read("docs/infra/rollback/840_message_sent_once.sql").replace(/-- The three functions of the conversations[\s\S]*?(?=notify pgrst)/, "");
  await pg.exec(`reset role;${undo};set role service_role`);
  assert.equal((await send(ANA, { conversationId: C1, message: "de vuelta", sendKey: K(16) })).status, 200);
  assert.equal(await count("select count(*) n from direct_messages where body in('sin la 840','página vieja','con la 840','limpia','de vuelta')"), 5);
});

test("the keys go with the conversation", async () => {
  await with840(); await send(ANA, { conversationId: C1, message: "llave", sendKey: K(17) });
  await pg.exec(`reset role;delete from auth.users where id='${ANA}';set role service_role`);
  assert.equal(await count("select count(*) n from direct_message_sends"), 0);
});

test("on the device: the same message keeps its key until it arrives, also after opening the page again", async () => {
  const { sendKeys } = await bundle("export * from './src/lib/direct-chat/llave-de-envio';");
  const kept = new Map(), store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  let t = 1e12; const page = () => sendKeys("ana", store, () => t), one = page();
  const key = one.take("beto", ["hola", []]);
  assert.equal(one.take("beto", ["hola", []]), key); assert.equal(page().take("beto", ["hola", []]), key, "the page was opened again");
  assert.notEqual(one.take("carla", ["hola", []]), key); assert.equal(page().take("beto", ["hola", []]), key, "another conversation does not touch it");
  assert.ok(![...kept.values()].some((v) => v.includes("hola")), "the text is not kept here");
  assert.notEqual(sendKeys("otra", store, () => t).take("beto", ["hola", []]), key);
  const changed = one.take("beto", ["hola!", []]); assert.notEqual(changed, key);
  one.forget("beto"); assert.notEqual(page().take("beto", ["hola!", []]), changed, "it arrived: the same words are another message");
  const last = page().take("beto", ["hola!", []]); t += 86_400_001; assert.notEqual(page().take("beto", ["hola!", []]), last);
  // Without storage (private mode, blocked) its own retries still work.
  for (const none of [null, { getItem() { throw Error(); }, setItem() { throw Error(); }, removeItem() { throw Error(); } }]) { const k = sendKeys("ana", none); assert.equal(k.take("x", [1]), k.take("x", [1])); k.forget("x"); }
});
