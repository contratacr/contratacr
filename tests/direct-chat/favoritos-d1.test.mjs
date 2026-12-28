// Run: node --test tests/direct-chat/favoritos-d1.test.mjs
// The copy of what each person saved in D1 (docs/infra/favoritos-d1.md): 808 and 831 as shipped on an in-memory Postgres (PGlite) with the
// real tables of favourites, the real D1 tables on SQLite, and the route /api/saved with the switches off and on. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente, tablasDe } from "./_fuente.mjs";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const HOST = "demo.supabase.co", uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ANA = uid(1), LUIS = uid(2), ADMIN = uid(3), JOB = uid(70), OFFER = uid(71), PROJECT = uid(72), PRO = uid(80), PRO2 = uid(81);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test" });
console.error = console.warn = () => {};

const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1,DIRECTORIO_D1:globalThis.__dir}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>globalThis.__session();",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} };
const bundle = async (contents) => {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
  const file = join(mkdtempSync(join(tmpdir(), "favoritos-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/]+|react)"/g, (_, m) => `from "${import.meta.resolve(m === "react" ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas} from './src/lib/data-d1';
 export * as route from './src/app/api/saved/route';export {clavesGuardadas} from './src/lib/saved/copia';`;

const read = (f) => readFileSync(f, "utf8");
const part = (sql, pattern) => { const m = pattern.exec(sql); assert.ok(m, String(pattern)); return m[0]; };
const SQL831 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/831_favorite_copies.sql`).find((f) => existsSync(f));
const VIEWS = ["saved_item_rows", "saved_professional_rows"];

const base = await (async () => {
  const pg = new PGlite();
  await pg.exec("create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;create function auth.uid() returns uuid language sql as 'select null::uuid';");
  await pg.exec("create table profiles(id uuid primary key,role text,is_disabled boolean default false);create table professionals(id uuid primary key,business_name text,videoconsulta boolean,coverage_country boolean);");
  await pg.exec(part(read("supabase/migrations/002_sprint2.sql"), /CREATE TABLE IF NOT EXISTS public\.saved_professionals \([\s\S]*?\n\);/).replace("uuid_generate_v4", "gen_random_uuid"));
  for (const f of ["127_saved_professional_snapshots", "158_saved_items"]) await pg.exec(read(`supabase/migrations/${f}.sql`));
  await pg.exec(part(read("supabase/migrations/207_proyectos_tablero_publico.sql"), /alter table public\.saved_items drop constraint[\s\S]*?'project'\)\);/));
  await pg.exec("alter table saved_professionals enable row level security;grant all on all tables in schema public to service_role;grant select on saved_items,saved_professionals to anon,authenticated;");
  // 808 needs the tables of its own areas to exist; their shape does not matter here.
  const { TABLES, AREAS, WITHDRAWN_COLUMNS } = await bundle("export * from './src/lib/data-d1/tables';");
  for (const area of ["catalogo", "eventos", "correo", "auditoria"]) for (const t of tablasDe(AREAS, area)) await pg.exec(`create table ${t}(${Object.keys(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map((c) => `${c} text`)})`);
  await pg.exec(read("supabase/migrations/808_area_copies.sql"));
  await pg.exec(part(read("supabase/migrations/814_queue_contact_copies.sql"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/));
  const before = await pg.dumpDataDir("none");
  await pg.exec(read(SQL831));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

let pg, asked, app;
const many = async (sql, args) => (await pg.query(sql, args)).rows;
function client(who) {
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "*", single = false, insert = null, o = {}, removal = false;
    const q = {
      select(c = "*") { cols = c; return q; }, eq(c, v) { args.push(v); where.push(`t.${c}=$${args.length}`); return q; },
      in(c, v) { args.push(v); where.push(`t.${c}::text = any($${args.length}::text[])`); return q; },
      order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}`); return q; }, limit() { return q; }, maybeSingle() { single = true; return q; },
      upsert(v, options) { insert = [v].flat(); o = options; return q; }, delete() { removal = true; return q; },
      async run() {
        asked.push(who === "session" ? `session:${table}` : table);
        const w = where.length ? ` where ${where.join(" and ")}` : "";
        try {
          if (insert) for (const row of insert) {
            const names = Object.keys(row), key = o.onConflict.split(",");
            await pg.query(`insert into public.${table}(${names}) values(${names.map((_, i) => `$${i + 1}`)}) on conflict(${key}) do ${o.ignoreDuplicates ? "nothing" : `update set ${names.map((n) => `${n}=excluded.${n}`)}`}`, names.map((n) => (n === "snapshot" ? JSON.stringify(row[n]) : row[n])));
          }
          if (insert) return { data: null, error: null };
          if (removal) { await pg.query(`delete from public.${table} t${w}`, args); return { data: null, error: null }; }
          const pick = `jsonb_build_object(${cols.split(",").map((c) => c.trim()).map((c) => `'${c}',t.${c}`).join(",")})`;
          const rows = (await many(`select ${pick} j from public.${table} t${w}${order.length ? ` order by ${order}` : ""}`, args)).map((r) => r.j);
          return { data: single ? rows[0] ?? null : rows, error: null };
        } catch (e) { return { data: null, error: { message: e.message } }; }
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
function d1(files = ["0001_areas", "0019_favorites"]) {
  const sql = new DatabaseSync(":memory:");
  for (const f of files) sql.exec(read(`cloudflare/d1/datos/migrations/${f}.sql`));
  const prepare = (text, values = []) => ({
    bind: (...v) => prepare(text, v), now: () => (/^\s*select/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  const db = { sql, reads: 0, prepare: (t) => prepare(t), batch: async (list) => { db.reads++; sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
  return db;
}
const canonical = (v) => (Array.isArray(v) ? v.map(canonical) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])])) : v);
const sorted = (rows) => rows.map((r) => JSON.stringify(canonical(r))).sort();
const copy = (t) => sorted(globalThis.__d1.sql.prepare(`select * from ${t}`).all().map((r) => app.decodeRow(t, r)));
const source = async (t) => sorted((await many(`select to_jsonb(t) j from ${t} t`)).map((r) => r.j));
const same = async (message) => { for (const v of VIEWS) assert.deepEqual(copy(v), await source(v), `${v} ${message ?? ""}`); };

const SEED = `
insert into profiles values('${ANA}','client',false),('${LUIS}','client',false),('${ADMIN}','admin',false);
insert into professionals values('${PRO}','Pro Uno',true,false),('${PRO2}','Pro Dos',false,true);
insert into saved_items(id,user_id,item_type,item_id,snapshot,created_at) values
 ('${uid(101)}','${ANA}','job','${JOB}','{"title":"Empleo «ñ» 🙂","salary":null}',now()-interval '3 hours'),
 ('${uid(102)}','${ANA}','offer','${OFFER}','{"title":"Promoción","price":4.50}',now()-interval '2 hours'),
 ('${uid(103)}','${ANA}','project','${PROJECT}','{"title":"Solicitud"}',now()-interval '1 hour'),
 ('${uid(201)}','${LUIS}','job','${JOB}','{"title":"De Luis"}',now());
insert into saved_professionals(id,client_id,professional_id,snapshot,created_at) values
 ('${uid(301)}','${ANA}','${PRO}','{"id":"${PRO}","fullName":"Uno"}',now()-interval '2 hours'),
 ('${uid(302)}','${ANA}','${PRO2}',null,now()-interval '1 hour'),
 ('${uid(303)}','${LUIS}','${PRO2}','{"id":"${PRO2}","fullName":"Dos"}',now());`;
const SWITCHES = ["FAVORITES_D1_SYNC", "FAVORITES_D1_READ"];
const start = async (dir, files) => {
  SWITCHES.forEach((k) => delete process.env[k]);
  await pg?.close(); pg = new PGlite({ loadDataDir: dir }); await pg.exec("set timezone='UTC'"); await pg.exec(SEED); await pg.exec("set role service_role");
  asked = []; Object.assign(globalThis, { __d1: d1(files), __db: client("admin"), __who: null, __session: session });
  app = await bundle(SOURCE);
};
beforeEach(() => start(base.after));
after(() => pg?.close());

async function fill() {
  for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, "favoritos", HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; }
  globalThis.__d1.sql.prepare("update copy_state set v=? where area='favoritos' and k='fresh_at'").run(String(Date.now()));
  asked.length = 0;
}
const on = async () => { SWITCHES.forEach((k) => { process.env[k] = "1"; }); await fill(); };
const minute = () => app.syncArea(globalThis.__d1, rpc, "favoritos", HOST);
const person = (who) => { globalThis.__who = who && (typeof who === "string" ? { id: who } : who); };
const get = async (who, query) => { person(who); const r = await app.route.GET(new Request(`https://site.test/api/saved?${query}`)); return { status: r.status, ...(await r.json()) }; };
const send = async (who, method, body) => { person(who); return (await app.route[method](new Request("https://site.test/api/saved", { method, headers: { origin: "https://site.test", "content-type": "application/json" }, body: JSON.stringify(body) }))).status; };
const KEYS = `claves=job:${JOB},offer:${OFFER},project:${PROJECT},offer:${JOB}`, QUERIES = ["tipo=items", "tipo=profesionales", KEYS];
const favourites = () => asked.filter((t) => /saved_/.test(t));

test("the three lists of columns are the same: application, D1 and the views", async () => {
  assert.deepEqual(app.AREAS.favoritos.tables, VIEWS);
  for (const v of VIEWS) {
    const spec = app.TABLES[v], columns = await many("select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name=$1", [v]);
    assert.deepEqual(columns.map((r) => r.c).sort(), Object.keys(spec).sort());
    assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${v}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), Object.keys(spec).sort());
    for (const { c, d } of columns) assert.equal(spec[c], d === "boolean" ? "bool" : d === "jsonb" ? "json" : d === "text" ? "text" : "id", c);
  }
});

test("every read answers the same from the copy as from the database, and does not ask it for favourites", async () => {
  const all = async () => { const out = {}; for (const who of [ANA, LUIS]) for (const q of QUERIES) out[`${who} ${q}`] = await get(who, q); return out; };
  const before = await all();
  assert.equal(before[`${ANA} tipo=items`].items.length, 3); assert.equal(before[`${ANA} tipo=profesionales`].current.length, 1);
  await on();
  assert.deepEqual(await all(), before);
  assert.deepEqual(favourites(), []);
  assert.deepEqual((await app.clavesGuardadas(ANA)).sort(), [`job:${JOB}`, `offer:${OFFER}`, `project:${PROJECT}`, `pro:${PRO}`, `pro:${PRO2}`].sort());
  assert.deepEqual((await app.clavesGuardadas(LUIS)).sort(), [`job:${JOB}`, `pro:${PRO2}`]);
  await same();
});

test("another account cannot see, add to nor remove what someone else saved, off and on", async () => {
  for (const mode of ["off", "on"]) {
    if (mode === "on") await on();
    const text = JSON.stringify([await get(LUIS, "tipo=items"), await get(LUIS, "tipo=profesionales"), await get(LUIS, KEYS)]);
    assert.ok(!text.includes("Promoción") && !text.includes("Uno") && !text.includes(`offer:${OFFER}`), mode);
    const before = await many(`select id from saved_items where user_id='${ANA}' union all select id from saved_professionals where client_id='${ANA}'`);
    assert.equal(await send(LUIS, "DELETE", { item: { tipo: "offer", id: OFFER } }), 200);
    assert.equal(await send(LUIS, "DELETE", { profesional: PRO }), 200);
    assert.equal(await send(LUIS, "POST", { item: { tipo: "offer", id: uid(79), snapshot: {}, user_id: ANA }, userId: ANA, user_id: ANA }), 200);
    assert.equal(await send(LUIS, "DELETE", { item: { tipo: "offer", id: uid(79) } }), 200);
    assert.deepEqual(await many(`select id from saved_items where user_id='${ANA}' union all select id from saved_professionals where client_id='${ANA}'`), before, mode);
    for (const q of QUERIES) assert.equal((await get(null, q)).status, 401);
    assert.equal(await send(null, "DELETE", { profesional: PRO }), 401);
  }
  await same();
});

test("saving and removing are in the database first and in the copy when the answer leaves", async () => {
  await on();
  assert.equal(await send(ANA, "POST", { item: { tipo: "job", id: uid(73), snapshot: { title: "Nuevo" } } }), 200);
  assert.equal(await send(ANA, "POST", { item: { tipo: "offer", id: OFFER, snapshot: { title: "Promoción de hoy" } } }), 200);
  assert.equal(await send(ANA, "DELETE", { item: { tipo: "job", id: JOB } }), 200);
  assert.equal(await send(ANA, "DELETE", { profesional: PRO }), 200);
  await same("after four writes");
  asked.length = 0;
  assert.deepEqual((await get(ANA, "tipo=items")).items.map((i) => i.snapshot.title), ["Nuevo", "Solicitud", "Promoción de hoy"]);
  assert.deepEqual((await get(ANA, KEYS)).claves, [`offer:${OFFER}`, `project:${PROJECT}`]);
  assert.equal(await send(ANA, "POST", { profesionales: [{ id: PRO, snapshot: { id: PRO } }, { id: PRO2, snapshot: { id: "otro" } }] }), 200);
  assert.deepEqual((await get(ANA, "tipo=profesionales")).items, [{ professional_id: PRO, snapshot: { id: PRO } }, { professional_id: PRO2, snapshot: null }]);
  assert.ok(!favourites().some((t) => t !== "session:saved_professionals"), "only the write asked the database");
});

test("a card too long for the copy is not sent, and that list comes whole from the database", async () => {
  await pg.query("insert into saved_items(user_id,item_type,item_id,snapshot) values($1,'offer',$2,$3)", [ANA, uid(74), JSON.stringify({ title: "Larga", text: "x".repeat(20_000) })]);
  await on(); await same();
  assert.ok(!JSON.stringify(globalThis.__d1.sql.prepare("select * from saved_item_rows").all()).includes("xxxx"));
  assert.equal((await get(ANA, "tipo=items")).items[0].snapshot.text.length, 20_000);
  assert.ok(favourites().length); asked.length = 0;
  assert.equal((await get(LUIS, "tipo=items")).items.length, 1);
  assert.deepEqual((await get(ANA, `claves=offer:${uid(74)}`)).claves, [`offer:${uid(74)}`]);
  assert.deepEqual(favourites(), []);
});

test("a closed account and a missing second factor read and write nothing", async () => {
  await on();
  for (const q of QUERIES) {
    assert.equal((await get(ADMIN, q)).status, 403);
    assert.equal((await get({ id: ANA, totp: true }, q)).status, 403);
    assert.equal((await get({ id: ANA, totp: true, aal: "aal2" }, q)).status, 200);
  }
  await pg.exec(`update profiles set is_disabled=true where id='${ANA}'`);
  const before = await source("saved_item_rows");
  for (const q of QUERIES) assert.equal((await get(ANA, q)).status, 401);
  assert.equal(await send(ANA, "POST", { item: { tipo: "job", id: uid(75), snapshot: {} } }), 401);
  assert.equal(await send(ANA, "DELETE", { item: { tipo: "job", id: JOB } }), 401);
  assert.deepEqual(await source("saved_item_rows"), before);
});

test("an account that is deleted leaves the copy, and so does what others saved of it", async () => {
  await on();
  // What the deletion does: what others saved of its publications (166), and the account and its profile, which take their own with them.
  await pg.exec(`reset role;delete from saved_items where item_type='offer' and item_id='${OFFER}';delete from professionals where id='${PRO2}';delete from profiles where id='${LUIS}';set role service_role`);
  await app.refreshAreas();
  const left = JSON.stringify(VIEWS.map(copy));
  assert.ok(!left.includes(LUIS) && !left.includes(PRO2) && !left.includes(OFFER));
  await same();
  assert.match(read("src/lib/account-deletion/process.ts"), /await refreshAreas\(\)/);
});

test("off: the same reads as before, with the session of the person, and D1 is not touched", async () => {
  for (const q of QUERIES) assert.equal((await get(ANA, q)).status, 200);
  assert.equal(await send(ANA, "DELETE", { profesional: PRO }), 200);
  assert.ok(asked.every((t) => t.startsWith("session:") || t === "profiles")); assert.equal(globalThis.__d1.reads, 0);
  assert.equal(await app.clavesGuardadas(ANA), null);
  // Copying without reading: the pages still ask the database.
  process.env.FAVORITES_D1_SYNC = "1"; await fill(); globalThis.__d1.reads = 0;
  assert.equal((await get(ANA, "tipo=items")).items.length, 3); assert.equal(globalThis.__d1.reads, 0);
});

test("today's data of the saved professionals: from the copy of the public profiles, and only who is not there from the database", async () => {
  const today = async (who = ANA) => { asked.length = 0; const r = await get(who, "tipo=profesionales"); return [r.current?.sort((a, b) => (a.id < b.id ? -1 : 1)), asked.some((t) => /professionals$/.test(t) && !/saved/.test(t))]; };
  await pg.exec(`update saved_professionals set snapshot='{"id":"${PRO2}"}' where client_id='${ANA}' and professional_id='${PRO2}'`); await on(); const before = await today(); assert.equal(before[0].length, 2); assert.ok(before[1]);
  const dir = d1([]); dir.sql.exec(read("cloudflare/d1/directorio/migrations/0003_professionals.sql")); const set = (k, v) => dir.sql.prepare("insert into pro_state(k,v) values(?,?) on conflict(k) do update set v=excluded.v").run(k, String(v));
  const put = (id, s) => dir.sql.prepare("insert into pro(id,h,at,seen,vid,country,created,s,d) values(?,'h',1,1,0,0,1,?,'{}')").run(id, JSON.stringify(s)); put(PRO, { id: PRO, business_name: "Pro Uno", videoconsulta: true, coverage_country: false, bio: "x" });
  for (const [k, v] of [["complete", 1], ["source", HOST], ["fresh_at", Date.now()]]) set(k, v); globalThis.__dir = dir;
  try {
    assert.deepEqual(await today(), before, "its own switch off"); assert.equal(dir.reads, 0); process.env.PROFESSIONALS_D1_READ = "1";
    // Who left the public list is asked about, as before; with everyone there, nobody is.
    assert.deepEqual(await today(), before); put(PRO2, { id: PRO2, business_name: "Pro Dos", videoconsulta: false, coverage_country: true }); assert.deepEqual(await today(), [before[0], false]);
    put(uid(82), { id: uid(82), business_name: null }); await pg.exec(`insert into professionals(id) values('${uid(82)}');insert into saved_professionals(client_id,professional_id,snapshot) values('${LUIS}','${uid(82)}','{"id":"${uid(82)}"}')`); await minute();
    assert.deepEqual((await today(LUIS))[0].map((p) => p.id), [PRO2, uid(82)]); assert.deepEqual((await today(LUIS))[0][1], { id: uid(82), business_name: null, videoconsulta: null, coverage_country: null });
    assert.equal((await get(null, "tipo=profesionales")).status, 401); assert.equal((await get({ id: ANA, totp: true }, "tipo=profesionales")).status, 403);
    for (const [k, v, back] of [["fresh_at", 1, Date.now()], ["complete", 0, 1], ["hold", 5, 0], ["source", "otra", HOST]]) { set(k, v); assert.deepEqual(await today(), before, k); set(k, back); } assert.equal((await today())[1], false);
    dir.sql.exec("drop table pro"); assert.deepEqual(await today(), before);
  } finally { delete process.env.PROFESSIONALS_D1_READ; delete globalThis.__dir; }
});

test("when the copy is old, or 831 or 0019 are missing, the database answers with the same filters", async () => {
  await on();
  globalThis.__d1.sql.exec("update copy_state set v='1' where area='favoritos' and k='fresh_at'");
  await pg.exec(`delete from saved_items where id='${uid(101)}'`);
  assert.equal((await get(ANA, "tipo=items")).items.length, 2); assert.ok(favourites().includes("session:saved_items"));
  assert.equal(await app.clavesGuardadas(ANA), null);
  for (const [dir, files] of [[base.after, ["0001_areas"]], [base.before, undefined]]) {
    await start(dir, files); SWITCHES.forEach((k) => { process.env[k] = "1"; });
    assert.equal((await get(ANA, "tipo=items")).items.length, 3);
    assert.equal(await send(ANA, "DELETE", { item: { tipo: "job", id: JOB } }), 200);
    assert.equal((await get(ANA, "tipo=items")).items.length, 2);
  }
});

test("only a change is noted, and nothing while the area is off", async () => {
  const notes = async () => Number((await many("select count(*) n from area_sync_log where area='favoritos'"))[0].n);
  await pg.exec("update saved_items set snapshot='{}'"); assert.equal(await notes(), 0);
  await on(); const before = await notes();
  await pg.exec("update saved_items set snapshot=snapshot"); assert.equal(await notes(), before);
  await pg.exec(`update saved_items set snapshot='{"title":"b"}' where id='${uid(101)}'`); assert.equal(await notes(), before + 1);
  await minute(); await same();
});

test("the browser roles cannot read the views, and undoing 831 leaves the favourites working", async () => {
  await pg.exec("reset role");
  for (const role of ["anon", "authenticated"]) for (const v of VIEWS) assert.equal((await many(`select has_table_privilege('${role}','${v}','select') p`))[0].p, false);
  await pg.exec(read("docs/infra/rollback/831_favorite_copies.sql"));
  assert.equal(Number((await many("select (select count(*) from pg_trigger where tgname like 'area_sync_favorite%')+(select count(*) from area_sync_tables where area='favoritos')+(select count(*) from pg_views where viewname like 'saved_%_rows') n"))[0].n), 0);
  await pg.exec("set role service_role");
  assert.equal(await send(ANA, "DELETE", { profesional: PRO }), 200);
  assert.equal((await get(ANA, "tipo=profesionales")).items.length, 1);
});

test("the switches travel in the deploy, every write also copies, and the layout shows nothing of a closed account", () => {
  const workflow = read(".github/workflows/cloudflare-compatibility.yml"), layout = read("src/app/[locale]/layout.tsx"), assistant = read("src/lib/asistente/flujos/cuenta/servidor.ts");
  for (const k of SWITCHES) assert.ok(workflow.includes(`${k}: \${{ vars.${k} }}`));
  assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"FAVORITES"/);
  assert.match(layout, /!favoritosEnCopia\(\) \? guardadosDeLaBase\(\) : cerrada \? \[\]/);
  assert.match(assistant, /writeLed\('favoritos',uid,null,async\(\)=>cosa==='perfil'/);
  assert.equal((read("src/lib/saved/escritura.ts").match(/writeLed</g) ?? []).length, 1); assert.ok(!/\.(upsert|delete)\(/.test(read("src/app/api/saved/route.ts")));
});
