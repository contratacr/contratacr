// Run: node --test tests/direct-chat/avisos-d1.test.mjs
// The copy of the notices of each person in D1 (docs/infra/avisos-d1.md): migrations 808, 813 and 823 as shipped on an in-memory
// Postgres (PGlite) with the real table of notices and the real push queue trigger of 806, the real D1 table on SQLite, and the
// route /api/notifications with the switches off and on. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente, tablasDe } from "./_fuente.mjs";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const HOST = "demo.supabase.co", uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ANA = uid(1), LUIS = uid(2), ADMIN = uid(3), EX = uid(4);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test" });
console.error = console.warn = () => {};

const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>globalThis.__session();",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;",
  "@/lib/realtime/emitir": "export const avisarCopiado=(who)=>{globalThis.__told.push(who);};",
  "@/lib/session/own-fetch": "export const ownFetch=async(path)=>{globalThis.__paths.push(path);return {items:[],count:0};};",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} };
const bundle = async (contents) => {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
  const file = join(mkdtempSync(join(tmpdir(), "avisos-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/]+|react)"/g, (_, m) => `from "${import.meta.resolve(m === "react" ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas} from './src/lib/data-d1';
 export * as route from './src/app/api/notifications/route';`;

const read = (f) => readFileSync(f, "utf8");
const part = (sql, pattern) => { const m = pattern.exec(sql); assert.ok(m, String(pattern)); return m[0]; };
const m823 = read("supabase/migrations/823_notice_copies.sql"), undo823 = read("docs/infra/rollback/823_notice_copies.sql");
const base = await (async () => {
  const pg = new PGlite(), m167 = read("supabase/migrations/167_notification_push_outbox.sql"), m806 = read("supabase/migrations/806_one_notice_per_conversation.sql");
  await pg.exec("create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;");
  await pg.exec("create table profiles(id uuid primary key,role text,is_disabled boolean default false);");
  await pg.exec(part(read("supabase/migrations/002_sprint2.sql"), /CREATE TABLE IF NOT EXISTS public\.notifications \([\s\S]*?\n\);/)
    .replace("uuid_generate_v4", "gen_random_uuid").replace(/\s+CHECK \(type IN \([^)]*\)\)/, ""));
  // The push: the real queue and the real trigger that fills it. Nothing of this area touches them.
  await pg.exec(part(m167, /create table if not exists public\.notification_push_outbox \([\s\S]*?\n\);/i));
  await pg.exec(part(m806, /create or replace function public\.capture_notification_push_outbox\(\)[\s\S]*?\n\$\$;/));
  await pg.exec(part(m167, /create trigger trg_capture_notification_push_outbox[\s\S]*?;/i));
  await pg.exec("grant all on all tables in schema public to service_role;");
  // 808 needs the tables of its own areas to exist; their shape does not matter here.
  const { TABLES, AREAS, WITHDRAWN_COLUMNS } = await bundle("export * from './src/lib/data-d1/tables';");
  for (const area of ["catalogo", "eventos", "correo", "auditoria"]) for (const t of tablasDe(AREAS, area)) await pg.exec(`create table ${t}(${Object.keys(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map((c) => `${c} text`)})`);
  await pg.exec(read("supabase/migrations/808_area_copies.sql"));
  await pg.exec(m823); // The area also copies role and closed or not of each account (845).
  await pg.exec(part(read("supabase/migrations/814_queue_contact_copies.sql"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/)); await pg.exec(read("supabase/migrations/845_notices_from_d1.sql"));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return dir;
})();

let pg, asked, app;
const many = async (sql, args) => (await pg.query(sql, args)).rows;
function client(who) {
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "*", o = {}, max = null, single = false, change = null, removal = false;
    const cond = (c, op, v) => { args.push(v); where.push(`t.${c} ${op} $${args.length}`); return q; };
    const q = {
      select(c = "*", options = {}) { cols = c; o = options; return q; }, eq: (c, v) => cond(c, "=", v), neq: (c, v) => cond(c, "<>", v), gt: (c, v) => cond(c, ">", v),
      in(c, v) { args.push(v); where.push(`t.${c}::text = any($${args.length}::text[])`); return q; },
      contains(c, v) { args.push(JSON.stringify(v)); where.push(`t.${c} @> $${args.length}::jsonb`); return q; },
      order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}`); return q; }, limit(n) { max = n; return q; }, maybeSingle() { single = true; return q; },
      update(v) { change = v; return q; }, delete() { removal = true; return q; },
      async run() {
        asked.push(who === "session" ? `session:${table}` : table);
        const w = () => (where.length ? ` where ${where.join(" and ")}` : "");
        try {
          if (removal) { await pg.query(`delete from public.${table} t${w()}`, args); return { data: null, error: null }; }
          if (change) { const set = Object.entries(change).map(([k, v]) => { args.push(v); return `${k}=$${args.length}`; }); await pg.query(`update public.${table} t set ${set}${w()}`, args); return { data: null, error: null }; }
          if (o.head) return { data: null, count: Number((await many(`select count(*) n from public.${table} t${w()}`, args))[0].n), error: null };
          const pick = `jsonb_build_object(${cols.split(",").map((c) => c.trim()).map((c) => `'${c}',t.${c}`).join(",")})`;
          const rows = (await many(`select ${pick} j from public.${table} t${w()}${order.length ? ` order by ${order}` : ""}${max === null ? "" : ` limit ${max}`}`, args)).map((r) => r.j);
          return { data: single ? rows[0] ?? null : rows, error: null };
        } catch (e) { return { data: null, count: null, error: { message: e.message } }; }
      },
      then: (ok, no) => q.run().then(ok, no),
    };
    return q;
  };
  return { from, rpc: async (name, a = {}) => {
    const keys = Object.keys(a);
    try { return { data: (await many(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}`)}) j`, keys.map((k) => a[k])))[0].j, error: null }; } catch (e) { return { data: null, error: { message: e.message } }; }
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
  for (const f of ["0001_areas", "0014_notices", "0019_favorites", "0024_favorites_first", "0030_notices_first"]) sql.exec(read(`cloudflare/d1/datos/migrations/${f}.sql`));
  const prepare = (text, values = []) => ({
    bind: (...v) => prepare(text, v), now: () => (/^\s*select/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  const db = { sql, reads: 0, prepare: (t) => prepare(t), batch: async (list) => { db.reads++; sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const copy = () => globalThis.__d1.sql.prepare("select * from notifications").all().map((r) => app.decodeRow("notifications", r));
const source = async () => (await many("select to_jsonb(t) j from notifications t")).map((r) => r.j);
const sorted = (rows) => rows.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();

const SEED = `
insert into profiles values('${ANA}','client',false),('${LUIS}','client',false),('${ADMIN}','admin',false),('${EX}','client',false);
insert into notifications(id,user_id,type,title,message,data,read,created_at) values
 ('${uid(101)}','${ANA}','direct_message','Nuevo mensaje','Hola «Ana» ñ','{"conversation_id":"c1","actor_profile_id":"${LUIS}"}',false,now()-interval '3 hours'),
 ('${uid(102)}','${ANA}','resena_google','Reseña','Deje su reseña',null,false,now()-interval '2 hours'),
 ('${uid(103)}','${ANA}','support_reply','Soporte','Respuesta','{"ticketId":"${uid(900)}"}',true,now()-interval '1 hour'),
 ('${uid(201)}','${LUIS}','direct_message','Nuevo mensaje','Para Luis','{}',false,now()-interval '1 hour'),
 ('${uid(301)}','${ADMIN}','admin_attention','Panel','Hay un reporte','{"admin_event_key":"r1"}',false,now()),
 ('${uid(401)}','${EX}','admin_attention','Panel','Aviso viejo de cuando administraba','{"admin_event_key":"r0"}',false,now()),
 ('${uid(402)}','${EX}','review_received','Reseña','Recibió una reseña','{}',false,now()-interval '1 day');`;
const SWITCHES = ["NOTICES_D1_SYNC", "NOTICES_D1_READ"];
beforeEach(async () => {
  SWITCHES.forEach((k) => delete process.env[k]);
  await pg?.close(); pg = new PGlite({ loadDataDir: base }); await pg.exec("set timezone='UTC'"); await pg.exec(SEED); await pg.exec("set role service_role");
  asked = []; Object.assign(globalThis, { __d1: d1(), __db: client("admin"), __who: null, __session: session, __told: [], __paths: [] });
  app = await bundle(SOURCE);
});
after(() => pg?.close());
async function fill() {
  for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, "avisos", HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; }
  globalThis.__d1.sql.prepare("update copy_state set v=? where area='avisos' and k='fresh_at'").run(String(Date.now()));
  asked.length = 0;
}
const on = async () => { SWITCHES.forEach((k) => { process.env[k] = "1"; }); await fill(); };
const minute = () => app.syncArea(globalThis.__d1, rpc, "avisos", HOST);
const get = async (who, query = "vista=lista") => {
  globalThis.__who = who && (typeof who === "string" ? { id: who } : who);
  const r = await app.route.GET(new Request(`https://site.test/api/notifications?${query}`));
  return { status: r.status, ...(await r.json()) };
};
const send = async (who, method, body) => {
  globalThis.__who = who && (typeof who === "string" ? { id: who } : who);
  const r = await app.route[method](new Request("https://site.test/api/notifications", { method, headers: { origin: "https://site.test", "content-type": "application/json" }, body: JSON.stringify(body) }));
  return r.status;
};
const ids = async (who, query) => (await get(who, query)).items.map((i) => i.id);
/** The administrator with the second factor passed. */
const ADMIN_OK = { id: ADMIN, totp: true, aal: "aal2" };
const VIEWS = ["vista=lista", "vista=lista&limite=100", "vista=sin-leer", "vista=total", "vista=ultima", "vista=resena", `vista=desde&fecha=${new Date(Date.now() - 90 * 60_000).toISOString()}`];

test("the three lists of columns are the same: application, D1 and the table of notices", async () => {
  const spec = app.TABLES.notifications;
  const columns = await many("select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name='notifications'");
  assert.deepEqual(columns.map((r) => r.c).sort(), Object.keys(spec).sort());
  assert.deepEqual(globalThis.__d1.sql.prepare("select name from pragma_table_info('notifications')").all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), Object.keys(spec).sort());
  for (const { c, d } of columns) assert.equal(spec[c], d === "boolean" ? "bool" : d === "jsonb" ? "json" : d === "text" ? "text" : "id", c);
});

test("every view answers the same from the copy as from the database, and does not ask it for notices", async () => {
  const who = { ana: ANA, luis: LUIS, admin: ADMIN_OK };
  const all = async () => { const out = {}; for (const [name, person] of Object.entries(who)) for (const v of VIEWS) out[`${name} ${v.split("&fecha")[0]}`] = await get(person, v); return out; };
  const before = await all();
  await on(); const after = await all();
  assert.deepEqual(after, before);
  assert.ok(!asked.some((t) => t.endsWith("notifications")), "the copy answered");
  assert.deepEqual(sorted(copy()), sorted(await source()));
});

test("what only SQL writes reaches the copy in the next run; a read after a signal does not wait for it", async () => {
  await on();
  await pg.exec(`insert into notifications(id,user_id,type,title,message) values('${uid(104)}','${ANA}','professional_followed','Nuevo seguidor','Alguien le sigue');update notifications set read=true where id='${uid(101)}';delete from notifications where id='${uid(102)}';`);
  assert.ok(!(await ids(ANA)).includes(uid(104)), "the copy has not run yet");
  assert.ok((await ids(ANA, "vista=lista&fresco=1")).includes(uid(104)));
  const r = await minute();
  assert.deepEqual([r.reason, r.written, r.removed], [undefined, 2, 1]);
  asked.length = 0;
  assert.deepEqual(await ids(ANA), [uid(104), uid(103), uid(101)]);
  assert.ok(!asked.includes("session:notifications"));
});

test("another account cannot see, count, mark nor delete the notices of someone else, off and on", async () => {
  for (const mode of ["off", "on"]) {
    if (mode === "on") await on();
    assert.deepEqual(await ids(LUIS), [uid(201)], mode);
    assert.equal((await get(LUIS, "vista=total")).count, 1);
    assert.equal(await send(LUIS, "PATCH", { ids: [uid(101)] }), 200);
    assert.equal(await send(LUIS, "PATCH", { ticketId: uid(900) }), 200);
    assert.equal(await send(LUIS, "DELETE", { ids: [uid(101), uid(102), uid(103)] }), 200);
    assert.equal((await many(`select 1 from notifications where user_id='${ANA}'`)).length, 3, mode);
    assert.equal((await many(`select read from notifications where id='${uid(101)}'`))[0].read, false, mode);
    assert.equal((await get(null)).status, 401);
    assert.equal(await send(null, "DELETE", { todas: true }), 401);
  }
  assert.deepEqual(globalThis.__told.filter((w) => w === ANA), [], "nobody else was told");
  assert.equal(copy().filter((n) => n.user_id === ANA).length, 3);
});

test("marking and deleting are in the database first and in the copy when the answer leaves", async () => {
  await on();
  assert.equal(await send(ANA, "PATCH", { ids: [uid(101)] }), 200);
  assert.equal(copy().find((n) => n.id === uid(101)).read, true);
  assert.equal((await get(ANA, "vista=total")).count, 1);
  assert.equal(await send(ANA, "DELETE", { todas: true }), 200);
  assert.deepEqual(await ids(ANA), []);
  assert.equal((await many(`select 1 from notifications where user_id='${ANA}'`)).length, 0);
  assert.deepEqual(await ids(LUIS), [uid(201)]);
});

test("a closed account reads nothing from the copy", async () => {
  await on();
  await pg.exec(`reset role;update profiles set is_disabled=true where id='${ANA}';set role service_role`);
  for (const v of VIEWS) for (const q of [v, `${v}&fresco=1`]) assert.equal((await get(ANA, q)).status, 401, q);
  const before = await source();
  assert.equal(await send(ANA, "PATCH", { todas: true }), 401);
  assert.equal(await send(ANA, "DELETE", { todas: true }), 401);
  assert.deepEqual(sorted(await source()), sorted(before));
});

test("the notices of the panel are only for an active administrator with the second factor", async () => {
  await on();
  assert.deepEqual(await ids(EX), [uid(402)]);
  assert.equal((await get(EX, "vista=total")).count, 1);
  assert.deepEqual((await get(EX, "vista=sin-leer")).items.map((i) => i.id), [uid(402)]);
  assert.deepEqual(await ids(ADMIN_OK), [uid(301)]);
  assert.equal((await get(ADMIN)).status, 403);
  assert.equal((await get({ id: ANA, totp: true })).status, 403, "who has a second factor passes it");
  assert.equal((await get({ id: ANA, totp: true, aal: "aal2" })).status, 200);
  await pg.exec(`reset role;update profiles set role='client' where id='${ADMIN}';set role service_role`);
  assert.deepEqual(await ids(ADMIN_OK), []);
});

test("an account that is deleted leaves the copy, its own notices and those of others that named it", async () => {
  await on();
  // What the deletion does: the notices that point at the account (166) and the account itself, which takes its own with it.
  await pg.exec(`reset role;delete from notifications where data::text like '%${LUIS}%';delete from profiles where id='${LUIS}';set role service_role`);
  await app.refreshAreas();
  assert.ok(!JSON.stringify(copy()).includes(LUIS));
  assert.deepEqual(sorted(copy()), sorted(await source()));
  assert.match(read("src/lib/account-deletion/process.ts"), /await refreshAreas\(\)/);
});

test("the push queue gets one row per notice, with the copy triggers and the copy on; reading and marking add none", async () => {
  await on();
  const queue = async () => Number((await many("select count(*) n from notification_push_outbox"))[0].n);
  const before = await queue();
  assert.equal(before, 7);
  await pg.exec(`insert into notifications(user_id,type,title,message) values('${ANA}','review_received','a','b'),('${LUIS}','review_received','a','b')`);
  await minute(); await minute(); await get(ANA); await send(ANA, "PATCH", { todas: true });
  assert.equal(await queue(), before + 2);
});

test("off: the same reads as before, with the session of the person, and D1 is not touched", async () => {
  for (const v of VIEWS) assert.equal((await get(ANA, v)).status, 200);
  assert.deepEqual([...new Set(asked)], ["session:notifications"]);
  assert.equal(globalThis.__d1.reads, 0);
});

test("when the copy is old or fails, the database answers with the same filters", async () => {
  await on();
  globalThis.__d1.sql.exec("update copy_state set v='1' where area='avisos' and k='fresh_at'");
  await pg.exec(`insert into notifications(id,user_id,type,title,message) values('${uid(403)}','${EX}','review_received','a','b')`);
  assert.deepEqual(await ids(EX), [uid(403), uid(402)]);
  assert.ok(asked.includes("notifications"));
});

test("undoing 823 leaves the notices and the push as they were", async () => {
  await pg.exec("reset role");
  await pg.exec(undo823);
  const before = Number((await many("select count(*) n from notification_push_outbox"))[0].n);
  await pg.exec(`insert into notifications(user_id,type,title,message) values('${ANA}','review_received','a','b')`);
  assert.equal(Number((await many("select count(*) n from area_sync_log where area='avisos'"))[0].n), 0);
  assert.equal(Number((await many("select count(*) n from notification_push_outbox"))[0].n), before + 1);
});

test("the browser asks the database right after a change and when the page opens", async () => {
  const listeners = {}, now = Date.now;
  const add = (n, f) => { listeners[n] = f; };
  globalThis.window = { addEventListener: add }; globalThis.document = { addEventListener: add };
  let t = now(); Date.now = () => t;
  try {
    const client = await bundle("export * from './src/lib/notifications/mis-avisos';");
    const asks = async () => { globalThis.__paths.length = 0; await client.leerAvisos(ANA, "vista=lista"); await client.contarAvisos(ANA, "vista=total"); return globalThis.__paths.map((p) => p.includes("&fresco=1")); };
    assert.deepEqual(await asks(), [true, true]);
    t += 3 * 60_000; assert.deepEqual(await asks(), [false, false]);
    listeners.notificationsChanged(); assert.deepEqual(await asks(), [true, true]);
    t += 3 * 60_000; client.marcarCambioDeAvisos(); assert.deepEqual(await asks(), [true, true]);
    for (const event of ["focus", "pageshow", "visibilitychange", "contratacr:app-resume"]) { t += 3 * 60_000; listeners[event](); assert.deepEqual(await asks(), [true, true], event); }
  } finally { Date.now = now; delete globalThis.window; delete globalThis.document; }
});
