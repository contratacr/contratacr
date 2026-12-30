// Run: node --test tests/direct-chat/areas-d1.test.mjs
// The copies of the catalogue and events in D1 (docs/infra/areas-d1.md): migration 808 as shipped on an in-memory
// Postgres (PGlite) with the columns of the real migrations, the real D1 tables on SQLite, and the application's own routes with
// the switches off and on. Never a hosted database.
import assert from "node:assert/strict";
import { LEFT, aplicar0071, enLaFuente, sinLoRetirado } from "./_fuente.mjs";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const HOST = "demo.supabase.co", uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, ANA = uid(1), LUIS = uid(2);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", EMAIL_UNSUBSCRIBE_SECRET: "test-only" });
console.error = console.warn = () => {};

// ── The application, with its database, its session and its Worker replaced ──
const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>({auth:{getUser:async()=>({data:{user:globalThis.__user},error:null})}});",
  "@/lib/supabase/get-user": "export const safeGetUser=async()=>globalThis.__user;export const knownPerson=safeGetUser;",
  "@/lib/auth/admin": "export const getApiAdmin=async()=>globalThis.__admin;",
  "@/lib/moderation/admin": "export const getIdentityAdmin=async()=>globalThis.__admin;export const privateHeaders={'Cache-Control':'private, no-store'};",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} };
const bundle = async (contents) => {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
  const file = join(mkdtempSync(join(tmpdir(), "areas-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/]+|react)"/g, (_, m) => `from "${import.meta.resolve(m === "react" ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/read';export * from './src/lib/data-d1/tables';
 export {readArea,refreshAreas} from './src/lib/data-d1';export {buildApprovedCatalog} from './src/lib/data/approved-catalog';
 export * as requests from './src/app/api/categories/requests/route';export * as categories from './src/app/api/admin/categories/route';
 export * as insurers from './src/app/api/admin/insurers/route';export * as approved from './src/app/api/aseguradoras/route';
 export * as salud from './src/app/api/admin/salud/route';export * as datos from './src/app/api/admin/users/[id]/datos/route';`;
let app = await bundle(SOURCE);
// The areas of the directory (809 to 820), those of 822, the notices (823), the chat (824), the requests (826), the jobs (828) the prices (829), the favourites (831) the contacts to confirm (832), the votes (833) and those of each account (834) and the public links (835) and the sessions (846) have their own tests: respuestas-primero-d1 (913), horarios-primero-d1 (914), lista-mensajes-d1, alcance-d1, barra-d1, sesion-en-d1, enlaces-d1, cuenta-d1, votos-d1, seguimientos-d1, favoritos-d1, precios-d1, empleos-d1, solicitudes-d1, chat-d1, avisos-d1, actividad-d1, resenas-d1, guardados-d1, ficha-d1, negocio-d1, preguntas-d1, colas-d1, contactos-d1, reclamos-d1, anuncios-d1 and tableros-d1.
const NAMES = Object.keys(app.AREAS).filter((a) => !["resenas", "guardados", "ficha", "negocio", "preguntas", "colas", "contactos", "reclamos", "anuncios", "tableros", "actividad", "envios", "costos", "avisos", "chat", "solicitudes", "empleos", "precios", "favoritos", "seguimientos", "votos", "estadisticas", "estados", "enlaces", "sesiones", "barra", "alcance", "personas", "sanciones", "respuestas", "horarios", "retenidos", "propia", "comparador", "aparatos", "inventario"].includes(a)), HERE = NAMES.flatMap((a) => app.AREAS[a].tables);

// ── Supabase: the real columns, read from the migrations ──
function realTables() {
  const all = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(`supabase/migrations/${f}`, "utf8"));
  // References to tables that are not here and checks do not change the shape of a row.
  const bare = (sql) => sql.replace(/\s+references\s+[\w.]+\s*(\(\w+\))?(\s+on delete (set null|cascade))?/gi, "").replace(/uuid_generate_v4/g, "gen_random_uuid");
  return [...HERE, "email_bajas", "user_action_audit"].flatMap((t) => all.flatMap((sql) => [
    ...[...sql.matchAll(new RegExp(`create table (?:if not exists )?(?:public\\.)?${t}\\s*\\([\\s\\S]*?\\n\\s*\\);`, "gi"))].map((m) => bare(m[0])),
    ...[...sql.matchAll(new RegExp(`alter table (?:public\\.)?${t}\\s+(?:add|drop) column[^;]*;`, "gi"))].map((m) => bare(m[0])),
  ])).join("\n");
}
const base = await (async () => {
  const pg = new PGlite();
  await pg.exec("create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;");
  await pg.exec(realTables());
  await pg.exec("create table profiles(id uuid primary key,full_name text,email text,is_disabled boolean not null default false);create table professionals(id uuid primary key,profile_id uuid,business_name text,professions text[],category_id text,services jsonb);create table support_tickets(id uuid,last_reply_role text,status text);create table support_ticket_messages(id uuid,ticket_id uuid,body text,created_at timestamptz,sender_role text);");
  await pg.exec("alter table client_errors enable row level security;grant all on all tables in schema public to service_role;");
  await pg.exec(readFileSync("supabase/migrations/808_area_copies.sql", "utf8"));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return dir;
})();

let pg, asked;
const one = async (sql, args) => (await pg.query(sql, args)).rows[0];
/** The part of supabase-js that these routes use, over PGlite. Every request is written down. */
function client() {
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "*", o = {}, from = 0, max = null, single = false, change = null;
    const cond = (c, op, v) => { args.push(v); where.push(`t.${c} ${op} $${args.length}`); return q; };
    const q = {
      select(c = "*", options = {}) { cols = c; o = options; return q; }, eq: (c, v) => cond(c, "=", v), neq: (c, v) => cond(c, "<>", v), gte: (c, v) => cond(c, ">=", v), lt: (c, v) => cond(c, "<", v), ilike: (c, v) => cond(c, "ilike", v),
      in(c, v) { args.push(v); where.push(`t.${c}::text = any($${args.length}::text[])`); return q; },
      is(c) { where.push(`t.${c} is null`); return q; }, not(c) { where.push(`t.${c} is not null`); return q; }, or: () => q,
      order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}`); return q; },
      range(a, b) { from = a; max = b - a + 1; return q; }, limit(n) { max = n; return q; }, maybeSingle() { single = true; return q; },
      update(v) { change = v; return q; },
      async run() {
        asked.push(table);
        const w = () => (where.length ? ` where ${where.join(" and ")}` : "");
        try {
          if (change) { const set = Object.entries(change).map(([k, v]) => { args.push(v); return `${k}=$${args.length}`; }); await pg.query(`update public.${table} t set ${set}${w()}`, args); return { data: null, error: null }; }
          if (o.head) return { data: null, count: Number((await pg.query(`select count(*) n from public.${table} t${w()}`, args)).rows[0].n), error: null };
          const pick = cols === "*" ? "to_jsonb(t)" : `jsonb_build_object(${cols.split(",").map((c) => c.trim()).map((c) => `'${c}',t.${c}`).join(",")})`;
          const rows = (await pg.query(`select ${pick} j from public.${table} t${w()}${order.length ? ` order by ${order}` : ""}${max === null ? "" : ` limit ${max} offset ${from}`}`, args)).rows.map((r) => r.j);
          return { data: single ? rows[0] ?? null : rows, error: null, count: null };
        } catch (e) { return { data: null, count: null, error: { message: e.message } }; }
      },
      then: (ok, no) => q.run().then(ok, no),
    };
    return q;
  };
  return { from, rpc: async (name, a = {}) => {
    asked.push(name);
    if (!name.startsWith("area_sync")) return { data: null, error: { message: "not here" } };
    const keys = Object.keys(a);
    try { return { data: (await one(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}`)}) j`, keys.map((k) => a[k]))).j, error: null }; } catch (e) { return { data: null, error: { message: e.message } }; }
  } };
}
const rpc = async (name, a) => { const r = await client().rpc(name, a); if (r.error) throw new Error(r.error.message); return r.data; };

// ── The part of D1 that the copy uses ──
function d1() {
  const sql = new DatabaseSync(":memory:");
  sql.exec(readFileSync("cloudflare/d1/datos/migrations/0001_areas.sql", "utf8")); aplicar0071(sql);
  const prepare = (text, values = []) => ({
    bind: (...v) => prepare(text, v), now: () => (/^\s*select/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  const db = { sql, reads: 0, prepare: (t) => prepare(t), batch: async (list) => { db.reads++; sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const rowsOf = (table) => globalThis.__d1.sql.prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));
const state = (area, k) => globalThis.__d1.sql.prepare("select v from copy_state where area=? and k=?").get(area, k)?.v;

const SEED = `
insert into profiles values('${ANA}','Ana Prueba','ana@correo.test'),('${LUIS}','Luis Prueba','luis@correo.test');
insert into professionals(id,profile_id,business_name,services) values('${uid(11)}','${ANA}','Taller Ana','[]'),('${uid(12)}','${LUIS}',null,'[]');
insert into provincias values('sj','San José'),('li','Limón');insert into cantones values('sj-01','Escazú','sj'),('li-01','Pococí','li');
insert into categories(id,name,name_en,group_id,is_hidden,es_salud) values('pintura','Pintura','Painting','hogar',false,false),('arboles','Árboles','Trees','hogar',false,false),('zeta','Zeta "doble" ñ',null,'hogar',false,true),('oculto','Oculto',null,'hogar',true,false),('drones','Drones',null,'otro_grupo',false,false);
update categories set is_active=null where id='zeta';
insert into category_groups(id,label,sort_order,is_hidden,created_at,updated_at) values('otro_grupo','Otro grupo',5,false,'2026-01-01 10:00:00.5+00','2026-01-01 10:00:00.123456-06'),('viejo','Viejo',7,true,now(),now());
insert into category_suggestions(id,label,approved,status,suggested_by,created_at,review_reason,resolved_category_id) values
 ('drones','Drones',true,'approved','${ANA}','2026-02-01 00:00:00+00',null,'drones'),('zeta','Zeta',true,'approved','${LUIS}','2026-02-02 00:00:00.10+00',null,'zeta'),
 ('nuevo','Nuevo',false,'pending','${ANA}','2026-02-03 00:00:00+00',null,null),('malo','Malo',false,'rejected',null,'2026-02-03 00:00:00+00','Texto «libre»',null);
insert into service_suggestion_requests(suggestion_id,profile_id) values('drones','${ANA}'),('zeta','${LUIS}'),('nuevo','${ANA}');
insert into insurers(id,label,approved,status,suggested_by) values('uno','Seguros Uno',true,'approved','${ANA}'),('dos','Seguros Dos',false,'pending','${LUIS}');
insert into client_errors(message,user_id,native,created_at) values('Falla reciente','${ANA}',true,now()-interval '1 hour'),('Falla vieja',null,false,now()-interval '3 days');
insert into email_bajas(correo,motivo) values('ana_perez@correo.test','enlace'),('b@correo.test',null);
insert into user_action_audit(action,entity_table,entity_id,entity_owner_user_id,actor_user_id,before_data,after_data,metadata,created_at) values
 ('admin_edit_user_data','profiles','x','${ANA}','${LUIS}','{"email":"antes@correo.test","n":1.50,"nada":null}','{"email":"ana@correo.test"}','{}',now()-interval '1 minute'),
 ('admin_password_reset_link','profiles','x','${ANA}',null,null,null,'{"a":[1,2]}',now()),('otra_accion','profiles','x','${ANA}',null,null,null,'{}',now()),('admin_edit_user_data','profiles','y','${LUIS}',null,null,'{"email":"luis@correo.test"}','{}',now());`;
const OFF = NAMES.flatMap((a) => [app.AREAS[a].sync, app.AREAS[a].read]);
const only = (value, keys = OFF) => keys.forEach((k) => { process.env[k] = value; });
beforeEach(async () => {
  OFF.forEach((k) => delete process.env[k]);
  await pg?.close(); pg = new PGlite({ loadDataDir: base }); await pg.exec("set timezone='UTC'"); await pg.exec(SEED); await pg.exec("set role service_role"); // UTC as the hosted database
  asked = []; Object.assign(globalThis, { __d1: d1(), __db: client(), __user: null, __admin: null });
  app = await bundle(SOURCE); // a failure makes the copy rest: every test starts without that memory
});
after(() => pg?.close());
/** The minutes of the cron until every area is complete. */
async function fill(areas = NAMES) {
  for (const area of areas) for (let i = 0; i < 5 && state(area, "complete") !== "1"; i++) { const t = Date.now() + i * 60_000; const r = await app.syncArea(globalThis.__d1, rpc, area, HOST, () => t); assert.equal(r.reason, undefined); }
  for (const area of areas) globalThis.__d1.sql.prepare("update copy_state set v=? where area=? and k='fresh_at'").run(String(Date.now()), area);
  asked.length = 0;
}
const on = async (areas) => { only("1"); await fill(areas); };
const url = (path) => new Request(`https://site.test${path}`);
const minute = (area) => app.syncArea(globalThis.__d1, rpc, area, HOST);

test("the three lists of tables and columns are the same: application, D1 and migration 808", async () => {
  for (const table of HERE) {
    const spec = app.TABLES[table];
    const source = (await pg.query("select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name=$1", [table])).rows;
    assert.deepEqual(source.map((r) => r.c).sort(), Object.keys(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, table)).sort(), `${table} in Supabase`);
    assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${table}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), Object.keys(spec).sort(), `${table} in D1`);
    for (const { c, d } of source) if (spec[c]) assert.equal(spec[c], d === "boolean" ? "bool" : d === "jsonb" ? "json" : d === "integer" ? "num" : d === "text" ? "text" : "id", `${table}.${c}`);
  }
  const listed = (await pg.query("select area,array_agg(tbl order by tbl) t from area_sync_tables group by area")).rows;
  assert.deepEqual(Object.fromEntries(listed.map((r) => [r.area, r.t])), { ...Object.fromEntries(NAMES.map((a) => [a, [...app.AREAS[a].tables].sort()])), correo: ["email_bajas"], auditoria: ["user_action_audit"] });
  // The two that left (926): nothing of them is in D1.
  for (const t of Object.keys(LEFT)) assert.ok(!app.TABLES[t] && !globalThis.__d1.sql.prepare("select 1 from sqlite_master where name=?").get(t), t);
});

test("the first load copies every row with the same content, and counts both sides", async () => {
  await fill();
  for (const area of NAMES) for (const table of app.AREAS[area].tables) {
    const sort = (l) => l.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();
    const want = (await pg.query(`select to_jsonb(t) j from public.${table} t`)).rows.map((r) => sinLoRetirado(app.WITHDRAWN_COLUMNS, table, r.j));
    assert.ok(want.length > 1, table); assert.deepEqual(sort(rowsOf(table)), sort(want), table);
    const c = JSON.parse(state(area, `compared_${table}`)); assert.deepEqual([c.source, c.copy], [want.length, want.length], table);
  }
  // The source still gives the whole row, as before 926: what was withdrawn is not kept.
  assert.ok((await one("select area_sync_list('client_errors')::text j")).j); assert.ok(!JSON.stringify(rowsOf("client_errors")).includes("Falla"));
});

test("each statement notes the rows it changed, and one minute copies them", async () => {
  await fill();
  await pg.exec("reset role;insert into categories(id,name) values('extra','Extra'),('extra2','Extra 2');update categories set name='Pintura fina' where id='pintura';update categories set name=name;delete from category_suggestions where id='malo';delete from service_suggestion_requests where suggestion_id='nuevo';set role service_role");
  assert.equal(Number((await one("select count(*) n from area_sync_log")).n), 5, "a statement that changes nothing notes nothing");
  const r = await minute("catalogo");
  assert.deepEqual([r.reason, r.written, r.removed], [undefined, 3, 2]);
  assert.equal(rowsOf("categories").find((c) => c.id === "pintura").name, "Pintura fina");
  assert.equal(rowsOf("categories").length, 7); assert.ok(!rowsOf("category_suggestions").some((s) => s.id === "malo")); assert.equal(rowsOf("service_suggestion_requests").length, 2);
  assert.equal(Number((await one("select count(*) n from area_sync_log")).n), 0, "copied notes are deleted");
});

test("a key that changes leaves with its old name", async () => {
  await fill(["catalogo"]);
  await pg.exec("update insurers set id='tres' where id='dos'");
  await minute("catalogo");
  assert.deepEqual(rowsOf("insurers").map((r) => r.id).sort(), ["tres", "uno"]);
});

test("the comparison finds what no note said", async () => {
  await fill();
  await pg.exec("reset role;alter table insurers disable trigger all;alter table client_errors disable trigger all;update insurers set label='Sin nota' where id='uno';delete from insurers where id='dos';update client_errors set origen='sin nota';set role service_role");
  const walk = async (area) => { globalThis.__d1.sql.prepare("update copy_state set v='0' where area=? and k='complete'").run(area); return minute(area); };
  assert.equal((await walk("catalogo")).removed, 1); await walk("eventos");
  assert.deepEqual(rowsOf("insurers").map((r) => r.label), ["Sin nota"]);
  assert.deepEqual(rowsOf("client_errors").map((r) => r.origen), ["sin nota", "sin nota"]);
});

test("a comparison that would remove too much is not believed", async () => {
  await fill(["catalogo"]);
  for (let i = 0; i < 60; i++) globalThis.__d1.sql.prepare("insert into insurers(_k,_h,_at,_seen,id) values(?,'h',1,0,?)").run(`["x${i}"]`, `x${i}`);
  globalThis.__d1.sql.exec("update copy_state set v='0' where area='catalogo' and k='complete'");
  const r = await minute("catalogo");
  assert.deepEqual([r.complete, r.removed, rowsOf("insurers").length], [false, 0, 62]);
});

test("after two days without being read the source stops noting, and everything is compared before the copy is used again", async () => {
  await fill(["catalogo"]);
  await pg.exec("update area_sync_state set read_at=now()-interval '3 days';insert into insurers(id,label) values('tarde','Tarde')");
  assert.equal(Number((await one("select count(*) n from area_sync_log")).n), 0);
  assert.equal((await minute("catalogo")).complete, false);
  const later = Date.now() + 60_000; await app.syncArea(globalThis.__d1, rpc, "catalogo", HOST, () => later);
  assert.equal(state("catalogo", "complete"), "1"); assert.ok(rowsOf("insurers").some((r) => r.id === "tarde"));
});

test("an older answer neither brings back a row nor undoes a newer one", async () => {
  const db = globalThis.__d1, row = (motivo) => ({ k: '["a"]', h: motivo, r: { ...Object.fromEntries(Object.keys(app.TABLES.insurers).map((c) => [c, null])), id: "a", label: motivo } });
  await app.applyRows(db, "insurers", { at: 20, rows: [row("nuevo")], gone: [] }, 1);
  await app.applyRows(db, "insurers", { at: 10, rows: [row("viejo")], gone: [] }, 1);
  assert.equal(rowsOf("insurers")[0].label, "nuevo");
  await app.applyRows(db, "insurers", { at: 30, rows: [], gone: ['["a"]'] }, 1);
  await app.applyRows(db, "insurers", { at: 25, rows: [row("viejo")], gone: [] }, 1);
  assert.equal(rowsOf("insurers").length, 0);
  await app.applyRows(db, "insurers", { at: 40, rows: [row("otra vez")], gone: [] }, 1);
  assert.equal(rowsOf("insurers").length, 1);
});

test("a new column in the source stops the copy instead of answering without it", async () => {
  await on(["catalogo"]);
  await pg.exec("reset role;alter table insurers add column nueva text;update insurers set label='x';set role service_role");
  assert.match((await minute("catalogo")).reason, /other columns/);
  await app.refreshAreas("catalogo");
  assert.equal((await app.readArea("catalogo", client()).from("insurers").select("id")).data.length, 2); assert.ok(asked.includes("insurers"), "the database answered");
});

// ── Reading ──
const same = async (area, build) => {
  const want = await build(client()); asked.length = 0;
  const got = await build(app.readArea(area, client()));
  assert.deepEqual(asked, [], "the copy did not ask the database");
  assert.deepEqual([got.data, got.count ?? null, got.error], [want.data, want.count ?? null, want.error]);
};
test("the copy answers the queries of the application as the database does", async () => {
  await on();
  const since = new Date(Date.now() - 86400000).toISOString();
  await same("catalogo", (d) => d.from("categories").select("id, name").order("id").range(0, 499));
  await same("catalogo", (d) => d.from("categories").select("id, name").order("id").range(2, 3));
  await same("catalogo", (d) => d.from("category_groups").select("*").eq("is_hidden", false).order("sort_order", { ascending: true }).order("id").range(0, 9));
  await same("catalogo", (d) => d.from("category_suggestions").select("*").order("created_at", { ascending: false }).order("id").eq("status", "pending"));
  await same("catalogo", (d) => d.from("category_suggestions").select("id,reviewed_at").order("created_at", { ascending: false }).order("id"));
  await same("catalogo", (d) => d.from("category_suggestions").select("id", { count: "exact", head: true }).eq("status", "pending"));
  await same("catalogo", (d) => d.from("service_suggestion_requests").select("suggestion_id").not("clarification_ticket_id", "is", null));
  await same("catalogo", (d) => d.from("categories").select("id,is_active").eq("id", "zeta").maybeSingle());
  await same("catalogo", (d) => d.from("categories").select("id").eq("id", "nadie").maybeSingle());
  await same("eventos", (d) => d.from("client_errors").select("id", { count: "exact", head: true }).gte("created_at", since));
  for (const e of ["SEGUROS_uno", "seguros uno", "Seguros Dos", "nadie"]) await same("catalogo", (d) => d.from("insurers").select("id").ilike("label", e));
  await same("catalogo", (d) => d.from("insurers").select("id").in("id", ["dos", "nadie"]));
});
test("times compare as times: with and without a fraction, in either writing", async () => {
  await on(["catalogo"]);
  for (const t of ["2026-02-02T00:00:00.100Z", "2026-02-02T00:00:00.1Z", "2026-02-02T00:00:00.1+00:00", "2026-02-02T00:00:00.101Z", "2026-02-03T00:00:00Z", "2026-02-03T00:00:00.000Z"])
    for (const op of ["gte", "lt", "eq"]) await same("catalogo", (d) => d.from("category_suggestions").select("id")[op]("created_at", t).order("created_at").order("id"));
});
test("what the copy does not know goes to the database, writes always", async () => {
  await on();
  const r = (f) => async () => { asked.length = 0; const reads = globalThis.__d1.reads; await f(app.readArea("catalogo", client())); assert.equal(asked.length, 1); assert.equal(globalThis.__d1.reads, reads); };
  await r((d) => d.from("categories").select("id, profiles(name)"))(); await r((d) => d.from("categories").select("id").or("id.eq.a"))(); await r((d) => d.from("professionals").select("id"))();
  await r((d) => d.from("category_suggestions").select("id").eq("suggested_by", "no-es-uuid"))(); await r((d) => d.from("insurers").update({ label: "Escrito" }).eq("id", "uno"))();
  assert.equal((await one("select label from insurers where id='uno'")).label, "Escrito");
  for (const p of ["a%", "a*", "ñ", "a_".repeat(30)]) assert.throws(() => app.translate("insurers", [["select", ["id"]], ["ilike", ["label", p]]]), app.NotInCopy);
  assert.throws(() => app.translate("projects", [["select", ["id"]], ["is", ["guided_answers", null]]]), app.NotInCopy);
});
test("off, incomplete, old, foreign, half refreshed or failing: the database answers", async () => {
  const db = client(), read = async () => { asked.length = 0; const r = await app.readArea("catalogo", client()).from("insurers").select("id"); assert.equal(r.data.length, 2); return asked.length === 0; };
  assert.equal(app.readArea("catalogo", db), db, "off: the very same client"); assert.equal(await read(), false); assert.equal(globalThis.__d1.reads, 0);
  process.env.CATALOG_D1_READ = "1"; assert.equal(app.readArea("catalogo", db), db, "reading needs the copy to be kept too");
  await on(["catalogo"]); assert.equal(await read(), true);
  const good = { complete: "1", source: HOST, hold: "0", schema: "1", fresh_at: String(Date.now()) };
  for (const [k, v] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "9"], ["fresh_at", String(Date.now() - 601_000)], ["fresh_at", "x"]]) {
    const set = (x) => globalThis.__d1.sql.prepare("update copy_state set v=? where area='catalogo' and k=?").run(x, k);
    set(v); assert.equal(await read(), false, k); set(good[k]); assert.equal(await read(), true);
  }
  const real = globalThis.__d1; let tries = 0;
  globalThis.__d1 = { prepare: real.prepare, batch: async () => { tries++; throw new Error("down"); } };
  assert.equal(await read(), false); assert.equal(await read(), false); assert.equal(tries, 1, "rests after a failure");
  globalThis.__d1 = undefined; assert.equal(await read(), false);
});
test("with every switch off no route asks for anything new", async () => {
  globalThis.__admin = { id: uid(9) }; globalThis.__user = { id: ANA };
  await app.insurers.PATCH(new Request("https://site.test/x", { method: "PATCH", body: JSON.stringify({ id: "dos", status: "approved" }) }));
  await app.requests.PATCH(new Request("https://site.test/x", { method: "PATCH", body: JSON.stringify({ suggestionId: "drones" }) }));
  assert.deepEqual(asked, ["insurers", "profiles", "service_suggestion_requests"]); assert.equal(globalThis.__d1.reads, 0);
});
test("an edit is in the copy when its answer leaves; if copying fails, the database answers until the next minute", async () => {
  await on(["catalogo"]); globalThis.__admin = { id: uid(9) };
  const patch = (status) => app.insurers.PATCH(new Request("https://site.test/x", { method: "PATCH", body: JSON.stringify({ id: "dos", status }) }));
  const list = async () => { asked.length = 0; return (await (await app.approved.GET()).json()).insurers.map((i) => i.id).sort(); };
  await patch("approved"); assert.deepEqual(await list(), ["dos", "uno"]); assert.deepEqual(asked, []);
  const db = globalThis.__db; globalThis.__db = { from: db.from, rpc: async () => ({ data: null, error: { message: "timeout" } }) };
  await patch("rejected"); assert.deepEqual(await list(), ["uno"]); assert.deepEqual(asked, ["insurers"]);
  globalThis.__db = db; globalThis.__d1.sql.exec("update copy_state set v=cast(v-1000 as text) where k='hold' and v<>'0'"); await minute("catalogo");
  assert.deepEqual(await list(), ["uno"]); assert.deepEqual(asked, []);
});
test("the pages that read the copy show the same as before", async () => {
  globalThis.__admin = { id: uid(9) }; globalThis.__user = { id: ANA };
  const params = { params: Promise.resolve({ id: ANA }) };
  const all = async () => ({
    catalog: await app.buildApprovedCatalog(), approved: await (await app.approved.GET()).json(), requests: await (await app.requests.GET(url("/x"))).json(), datos: await (await app.datos.GET(url("/x"), params)).json(),
    errors: (await (await app.salud.GET()).json()).rows.find((r) => r.key === "errors"),
    ...Object.fromEntries(await Promise.all(["pending", "approved", "rejected", "all"].map(async (s) => [s, [await (await app.categories.GET(url(`/x?status=${s}`))).json(), await (await app.insurers.GET(url(`/x?status=${s}`))).json()]]))),
    panel: await (await app.categories.GET(url("/x?status=catalog"))).json(),
  });
  // PGlite orders text by bytes and the flags are asked without an order: those two lists are put in one order to compare.
  const byId = (l) => [...l].sort((a, b) => (a.id < b.id ? -1 : 1));
  const stable = (x) => ({ ...x, catalog: { ...x.catalog, categoryFlags: byId(x.catalog.categoryFlags) }, panel: { ...x.panel, catalog: byId(x.panel.catalog) } });
  const before = await all(); assert.ok(before.requests.invitations.length && before.datos.historial.length === 2 && before.errors.count === 1);
  await on(); const after = await all();
  assert.deepEqual(stable(after), stable(before));
  // The history of an account has its earlier contact: it is read in the database.
  const mine = new Set(HERE); assert.ok(asked.includes("user_action_audit")); assert.deepEqual(asked.filter((t) => mine.has(t)), []);
});

// ── Permissions: the copy has none of its own ──
test("another account cannot read nor change the service requests of someone else, from the copy either", async () => {
  await on(["catalogo"]);
  const mine = async (user) => { globalThis.__user = user; const r = await app.requests.GET(url(`/api/categories/requests?profile_id=${ANA}`)); return r.status === 200 ? (await r.json()).invitations.map((i) => i.suggestionId) : r.status; };
  assert.deepEqual(await mine({ id: ANA }), ["drones"]); assert.deepEqual(await mine({ id: LUIS }), ["zeta"]); assert.deepEqual(await mine({ id: uid(3) }), []); assert.equal(await mine(null), 401);
  globalThis.__user = { id: LUIS };
  await app.requests.PATCH(new Request("https://site.test/x", { method: "PATCH", body: JSON.stringify({ suggestionId: "drones", profile_id: ANA }) }));
  assert.equal(rowsOf("service_suggestion_requests").find((r) => r.suggestion_id === "drones").dismissed, false);
  assert.equal((await one("select dismissed from service_suggestion_requests where suggestion_id='drones'")).dismissed, false);
});
test("without an administrator the panel reads and writes nothing, with the copy on", async () => {
  await on(); globalThis.__user = { id: LUIS }; const reads = globalThis.__d1.reads, params = { params: Promise.resolve({ id: ANA }) };
  const send = (body) => new Request("https://site.test/x", { method: "PATCH", body: JSON.stringify(body) });
  for (const r of [await app.categories.GET(url("/x?status=all")), await app.categories.GET(url("/x?status=catalog")), await app.insurers.GET(url("/x?status=all")), await app.salud.GET(), await app.datos.GET(url("/x"), params),
    await app.categories.PATCH(send({ id: "pintura", label: "Otro" })), await app.insurers.PATCH(send({ id: "dos", status: "approved" })), await app.datos.PATCH(send({ full_name: "Otro" }), params)]) assert.equal(r.status, 403);
  assert.deepEqual([asked, globalThis.__d1.reads], [[], reads]);
});
test("the public list of insurers has only the approved ones, and not who suggested them", async () => {
  for (const area of [[], ["catalogo"]]) { if (area.length) await on(area); assert.deepEqual(await (await app.approved.GET()).json(), { insurers: [{ id: "uno", label: "Seguros Uno" }] }); }
});
test("the browser roles cannot call the functions nor read the tables of migration 808", async () => {
  for (const role of ["anon", "authenticated"]) {
    await pg.exec(`reset role;set role ${role}`);
    for (const sql of ["select area_sync_changes('correo')", "select area_sync_list('email_bajas')", "select area_sync_rows('user_action_audit','{}')", "select area_sync_sql('email_bajas')", "select area_sync_active('correo')", "select * from area_sync_log", "select * from area_sync_state", "select * from area_sync_tables"])
      await assert.rejects(pg.query(sql), /permission denied/, `${role}: ${sql}`);
  }
  await pg.exec("reset role;set role service_role");
  for (const sql of ["select area_sync_list('profiles')", "select area_sync_rows('professionals','{}')", "select area_sync_changes('otra')", "select area_sync_list('email_bajas; drop table x')"]) await assert.rejects(pg.query(sql), /Invalid sync request/);
});
test("an account that is deleted leaves the copies", async () => {
  await on();
  await pg.exec(`update category_suggestions set suggested_by=null where suggested_by='${ANA}';delete from service_suggestion_requests where profile_id='${ANA}';update client_errors set user_id=null where user_id='${ANA}';update user_action_audit set entity_owner_user_id=null,before_data=null,after_data=null where entity_owner_user_id='${ANA}';update insurers set suggested_by=null where suggested_by='${ANA}'`);
  await app.refreshAreas();
  for (const table of HERE) assert.ok(!JSON.stringify(rowsOf(table)).includes(ANA), table);
});
test("undoing migration 808 leaves nothing behind", async () => {
  await pg.exec("reset role"); await pg.exec(readFileSync("docs/infra/rollback/808_area_copies.sql", "utf8"));
  assert.equal(Number((await one("select (select count(*) from pg_proc where proname like 'area_sync%')+(select count(*) from pg_class where relname like 'area_sync%')+(select count(*) from pg_trigger where tgname like 'area_sync%') n")).n), 0);
  await pg.exec("insert into categories(id,name) values('despues','Después')");
});
test("the deploy adds the switches off unless each one is 1", () => {
  const file = join(mkdtempSync(join(tmpdir(), "d1-")), "wrangler.jsonc"), run = (env) => { writeFileSync(file, `{\n "vars": {"A":"1"${env.LIMITS === "0" ? "" : ',"RATE_LIMIT_DO": "1"'}},\n "d1_databases": []\n}`); execFileSync(process.execPath, ["scripts/cloudflare/data-d1-binding.mjs", file], { env: { PATH: process.env.PATH, ...env }, stdio: "pipe" }); return readFileSync(file, "utf8"); };
  const id = { DATA_D1_DATABASE_ID: "11111111-1111-1111-1111-111111111111", EFFECTIVE_TARGET_ENVIRONMENT: "test" };
  assert.doesNotMatch(run({ CATALOG_D1_READ: "1" }), /D1_/);
  const plain = run(id); assert.doesNotMatch(plain, /D1_(SYNC|READ|WRITE)|CHAT_|CRON_/); // 128 text values are the most a Worker accepts: what is off is not written
  assert.match(plain, /contratacr-datos-test/);
  const one = run({ ...id, EFFECTIVE_TARGET_ENVIRONMENT: "production", EVENTS_D1_SYNC: "1" }); assert.match(one, /"DATOS_D1_INTERRUPTORES": "EVENTS_D1_SYNC=1"/); assert.doesNotMatch(one, /EVENTS_D1_READ/); assert.match(one, /"contratacr-datos"/);
  // Never set is not 0: with 0 the queue may still have something (docs/infra/escrituras-d1.md).
  for (const v of ["0", "1"]) assert.match(run({ ...id, FAVORITES_D1_WRITE: v }), new RegExp(`"DATOS_D1_INTERRUPTORES": "FAVORITES_D1_WRITE=${v}"`));
  // What is saved first needs the limits of its door in their object; a count of visits does not.
  for (const k of ["FAVORITES_D1_WRITE", "RESERVATIONS_D1_WRITE", "MAIL_D1_WRITE"]) { assert.throws(() => run({ ...id, LIMITS: "0", [k]: "1" }), /without RATE_LIMIT_DO=1/); assert.throws(() => run({ ...id, LIMITS: "0", D1_SWITCHES: `${k}=1` }), /without RATE_LIMIT_DO=1/); assert.doesNotThrow(() => run({ ...id, LIMITS: "0", [k]: "0" })); }
  for (const k of ["VISITS_D1_WRITE", "USAGE_EVENTS_D1_WRITE", "USAGE_SCREENS_D1_WRITE", "CATALOG_D1_READ"]) assert.doesNotThrow(() => run({ ...id, LIMITS: "0", [k]: "1" }), k);
  assert.throws(() => run({ DATA_D1_DATABASE_ID: "00000000-0000-4000-8000-000000000001" }));
});
