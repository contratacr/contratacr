// Run: node --test tests/direct-chat/escrituras-d1.test.mjs
// D1 saves the favourites first and Supabase receives them after (docs/infra/escrituras-d1.md): the route /api/saved, the queue and the
// cron, over 808, 831 and 836 as shipped on an in-memory Postgres (PGlite) and the real D1 tables on SQLite. Never a hosted database.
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
const ANA = uid(1), LUIS = uid(2), ADMIN = uid(3), JOB = uid(70), OFFER = uid(71), PROJECT = uid(72), NEW = uid(73), PRO = uid(80), PRO2 = uid(81), PRO3 = uid(82);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test" });
let logged = []; console.error = console.warn = (...a) => logged.push(a.join(" ")); console.log = () => {};

const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1},ctx:globalThis.__ctx});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>globalThis.__session();",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null,enforceRateLimitKey=async()=>null;",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} };
const bundle = async (contents) => {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
  const file = join(mkdtempSync(join(tmpdir(), "escrituras-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/(from |import\()"(next\/[\w/-]+|react)"/g, (_, how, m) => `${how}"${import.meta.resolve(m === "react" ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export * as first from './src/lib/data-d1/first';export {refreshAreas} from './src/lib/data-d1';
 export * as route from './src/app/api/saved/route';export * as copia from './src/lib/saved/copia';export {olvidarGuardados} from './src/lib/saved/escritura';`;

const read = (f) => readFileSync(f, "utf8");
const part = (sql, pattern) => { const m = pattern.exec(sql); assert.ok(m, String(pattern)); return m[0]; };
const migration = (n) => read(["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/${n}.sql`).find((f) => existsSync(f)));
const VIEWS = ["saved_item_rows", "saved_professional_rows"], SWITCHES = ["FAVORITES_D1_SYNC", "FAVORITES_D1_READ", "FAVORITES_D1_WRITE"], WRITE = SWITCHES[2];

const base = await (async () => {
  const pg = new PGlite();
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;grant usage on schema auth to public;
   create function auth.uid() returns uuid language sql stable as $$select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
   create table profiles(id uuid primary key,role text,is_disabled boolean default false);create table professionals(id uuid primary key,profile_id uuid references profiles(id) on delete cascade,business_name text,videoconsulta boolean,coverage_country boolean);
   create table job_posts(id uuid primary key,employer_id uuid references professionals(id) on delete cascade);create table professional_offers(id uuid primary key,professional_id uuid references professionals(id) on delete cascade);create table projects(id uuid primary key,client_id uuid references profiles(id) on delete cascade)`);
  await pg.exec(part(read("supabase/migrations/002_sprint2.sql"), /CREATE TABLE IF NOT EXISTS public\.saved_professionals \([\s\S]*?\n\);/).replace("uuid_generate_v4", "gen_random_uuid"));
  for (const f of ["127_saved_professional_snapshots", "158_saved_items"]) await pg.exec(migration(f));
  await pg.exec(part(migration("207_proyectos_tablero_publico"), /alter table public\.saved_items drop constraint[\s\S]*?'project'\)\);/));
  await pg.exec(`create table audit(who uuid,what text);create function note_audit() returns trigger language plpgsql security definer as $$begin insert into audit values(auth.uid(),tg_op);return null;end$$;
   create trigger audit_saved after insert or update or delete on saved_professionals for each row execute function note_audit();grant all on all tables in schema public to service_role`);
  const { TABLES, AREAS, WITHDRAWN_COLUMNS } = await bundle("export * from './src/lib/data-d1/tables';");
  for (const area of ["catalogo", "eventos", "correo", "auditoria"]) for (const t of tablasDe(AREAS, area)) await pg.exec(`create table ${t}(${Object.keys(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map((c) => `${c} text`)})`);
  await pg.exec(migration("808_area_copies"));
  await pg.exec(part(migration("814_queue_contact_copies"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/));
  await pg.exec(part(migration("813_business_copies"), /create function public\.area_sync_pending\(p_areas text\[\]\)[\s\S]*?\nend \$\$;/) + "grant execute on function area_sync_pending(text[]) to service_role;");
  await pg.exec(migration("831_favorite_copies"));
  const before = await pg.dumpDataDir("none");
  await pg.exec(migration("836_favorites_from_d1"));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

let pg, asked, app, down, slow;
const many = async (sql, args) => (await pg.query(sql, args)).rows;
function client(who) {
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "*", single = false, insert = null, o = {}, removal = false;
    const q = {
      select(c = "*") { cols = c; return q; }, eq(c, v) { args.push(v); where.push(`t.${c}::text=$${args.length}::text`); return q; },
      in(c, v) { args.push(v); where.push(`t.${c}::text = any($${args.length}::text[])`); return q; },
      order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}`); return q; }, limit() { return q; }, maybeSingle() { single = true; return q; },
      upsert(v, options) { insert = [v].flat(); o = options; return q; }, delete() { removal = true; return q; },
      async run() {
        asked.push(`${who}:${table}${insert ? ":upsert" : removal ? ":delete" : ""}`);
        if (down && /saved_/.test(table)) return { data: null, error: { message: "down" } };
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
        } catch (e) { return { data: null, error: { code: e.code, message: e.message } }; }
      },
      then: (ok, no) => q.run().then(ok, no),
    };
    return q;
  };
  return { from, rpc: async (name, a = {}) => {
    asked.push(name);
    if (down) return { data: null, error: { message: "down" } };
    const keys = Object.keys(a), before = slow?.before, later = slow?.after; if (name === "favorites_apply" && a.p_writes.length && slow) { slow = null; await before?.(a); }
    try { const data = (await many(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}`)}) j`, keys.map((k) => (k === "p_writes" ? JSON.stringify(a[k]) : a[k]))))[0].j; if (name === "favorites_apply" && a.p_writes.length) await later?.(a); return { data, error: null }; } catch (e) { return { data: null, error: { code: e.code, message: e.message } }; }
  } };
}
const rpc = async (name, a) => { const r = await client("admin").rpc(name, a); if (r.error) throw new Error(`${name} ${r.error.message}`); return r.data; };
const session = () => {
  const who = globalThis.__who, user = who && { id: who.id, factors: who.totp ? [{ factor_type: "totp", status: "verified" }] : [] };
  return { ...client("session"), auth: {
    getSession: async () => ({ data: { session: who ? { access_token: `t-${who.id}-${who.aal}`, expires_at: Date.now() / 1000 + 600 } : null } }),
    getUser: async () => ({ data: { user }, error: null }),
    getClaims: async () => ({ data: { claims: { sub: who?.id, aal: who?.aal ?? "aal1" } }, error: null }),
  } };
};
function d1(files) {
  const sql = new DatabaseSync(":memory:");
  for (const f of files) sql.exec(read(`cloudflare/d1/datos/migrations/${f}.sql`));
  const db = { sql, down: false, queries: 0 }, go = () => { db.queries++; if (db.down) throw new Error("D1_ERROR: internal error"); };
  const prepare = (text, values = []) => {
    const now = () => { const s = sql.prepare(text); return /^\s*select/i.test(text) ? { results: s.all(...values), meta: { changes: 0 } } : { results: [], meta: { changes: Number(s.run(...values).changes) } }; };
    return { bind: (...v) => prepare(text, v), now, all: async () => { go(); return now(); }, run: async () => { go(); return now(); } };
  };
  return Object.assign(db, { prepare: (t) => prepare(t), batch: async (list) => { go(); sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } });
}
const SEED = `
insert into profiles values('${ANA}','client',false),('${LUIS}','client',false),('${ADMIN}','admin',false);
insert into professionals values('${PRO}','${ADMIN}','Pro Uno',true,false),('${PRO2}','${LUIS}','Pro Dos',false,true),('${PRO3}',null,'Pro Tres',false,true);
insert into job_posts values('${NEW}','${PRO2}');insert into professional_offers values('${uid(75)}','${PRO2}');insert into projects values('${uid(76)}','${LUIS}');
insert into saved_items(id,user_id,item_type,item_id,snapshot,created_at) values
 ('${uid(101)}','${ANA}','job','${JOB}','{"title":"Empleo «ñ» 🙂","salary":null}',now()-interval '3 hours'),
 ('${uid(102)}','${ANA}','offer','${OFFER}','{"title":"Promoción","price":4.50}',now()-interval '2 hours'),
 ('${uid(201)}','${LUIS}','job','${JOB}','{"title":"De Luis"}',now()-interval '2 hours');
insert into saved_professionals(id,client_id,professional_id,snapshot,created_at) values
 ('${uid(301)}','${ANA}','${PRO}','{"id":"${PRO}","fullName":"Uno"}',now()-interval '2 hours'),
 ('${uid(303)}','${LUIS}','${PRO}','{"id":"${PRO}","fullName":"Uno"}',now()-interval '2 hours');delete from audit;`;
const start = async (dir = base.after, files = ["0001_areas", "0019_favorites", "0024_favorites_first"]) => {
  SWITCHES.forEach((k) => delete process.env[k]); down = false; slow = null; logged = [];
  await pg?.close(); pg = new PGlite({ loadDataDir: dir }); await pg.exec("set timezone='UTC'"); await pg.exec(SEED); await pg.exec("set role service_role");
  asked = []; Object.assign(globalThis, { __d1: d1(files), __db: client("admin"), __who: null, __session: session, __ctx: undefined });
  app = await bundle(SOURCE);
};
beforeEach(() => start());
after(() => pg?.close());

const state = (k) => globalThis.__d1.sql.prepare("select v from copy_state where area='favoritos' and k=?").get(k)?.v;
const drain = (at = Date.now()) => app.first.drainFirst(globalThis.__d1, rpc, HOST, process.env, () => at);
const minute = async (at = Date.now()) => { await drain(at); return app.syncArea(globalThis.__d1, rpc, "favoritos", HOST, () => at); };
async function on({ write = true } = {}) {
  SWITCHES.forEach((k) => { if (write || k !== WRITE) process.env[k] = "1"; });
  for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, "favoritos", HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; }
  globalThis.__d1.sql.prepare("update copy_state set v=? where area='favoritos' and k='fresh_at'").run(String(Date.now()));
  await drain(); assert.equal(state("leads"), write ? "1" : "0"); asked.length = 0;
}
const pending = () => globalThis.__d1.sql.prepare("select * from pending_writes order by k").all();
const canonical = (v) => (Array.isArray(v) ? v.map(canonical) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])])) : v);
const sorted = (rows) => rows.map((r) => JSON.stringify(canonical(r))).sort();
const copy = (t) => sorted(globalThis.__d1.sql.prepare(`select * from ${t}`).all().map((r) => app.decodeRow(t, r)));
const source = async (t) => sorted((await many(`select to_jsonb(t) j from ${t} t`)).map((r) => r.j));
const same = async (message) => { for (const v of VIEWS) assert.deepEqual(copy(v), await source(v), `${v} ${message ?? ""}`); assert.deepEqual(pending(), [], message); };
const ask = async (who, method, body, query = "") => {
  globalThis.__who = who && (typeof who === "string" ? { id: who } : who);
  const r = await app.route[method](new Request(`https://site.test/api/saved${query}`, method === "GET" ? {} : { method, headers: { origin: "https://site.test", "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: r.status, text: await r.text(), headers: [...r.headers] };
};
const send = async (who, method, body) => (await ask(who, method, body)).status;
const saves = (id, title = "Nuevo", tipo = "job") => ({ item: { tipo, id, snapshot: { title } } }), item = (id, tipo = "job") => ({ item: { tipo, id } });
const items = async (who) => JSON.parse((await ask(who, "GET", null, "?tipo=items")).text).items;
const titles = async (who) => (await items(who)).map((i) => i.snapshot.title);
const inSupabase = async (who, id) => (await many("select snapshot from saved_items where user_id=$1 and item_id=$2", [who, id])).map((r) => r.snapshot.title);
const age = (ms) => globalThis.__d1.sql.exec(`update pending_writes set lease=max(0,lease-${ms}),next_at=max(0,next_at-${ms})`);

test("the same answers, byte by byte, off, copying, and with D1 first; then both databases are the same", async () => {
  const steps = [[ANA, "POST", saves(NEW)], [ANA, "POST", saves(OFFER, "Promoción de hoy", "offer")], [ANA, "DELETE", item(JOB)], [ANA, "DELETE", item(uid(99))], [ANA, "DELETE", { profesional: PRO }], [ANA, "POST", { profesionales: [{ id: PRO, snapshot: { id: PRO } }, { id: PRO2, snapshot: { id: PRO2 } }] }],
    [ANA, "POST", { profesionales: [{ id: PRO, snapshot: { id: "otro" } }, { id: PRO3.toUpperCase(), snapshot: {} }, { id: PRO3, snapshot: { twice: true } }] }], [ANA, "POST", { profesionales: [{ id: uid(89), snapshot: {} }, { id: PRO, snapshot: {} }] }], [ANA, "POST", { item: { tipo: "job", id: NEW, snapshot: { t: "a\u0000b" } } }], [ANA, "POST", { item: { tipo: "job", id: NEW, snapshot: { t: "\ud800" } } }],
    [ANA, "POST", { item: { tipo: "job", id: PROJECT, snapshot: { t: `${"\\"}u0000 de verdad` } } }], [ANA, "POST", { item: { tipo: "otro", id: NEW, snapshot: {} } }], [ANA, "DELETE", {}], [null, "POST", saves(NEW)], [null, "DELETE", item(NEW)]];
  const all = {};
  for (const mode of ["off", "copy", "first"]) {
    await start(); if (mode !== "off") await on({ write: mode === "first" });
    all[mode] = []; for (const s of steps) all[mode].push(await ask(...s));
    const r = await ask(ANA, "GET", null, "?tipo=profesionales"); all[mode].push(sorted(JSON.parse(r.text).items));
    all[mode].push((await items(ANA)).map((i) => [i.item_type, i.item_id, i.snapshot]));
    if (mode !== "off") await same(mode);
  }
  assert.deepEqual(all.copy, all.off); assert.deepEqual(all.first, all.off);
  assert.deepEqual(all.off.slice(0, steps.length).map((r) => r.status), [200, 200, 200, 200, 200, 200, 200, 400, 400, 400, 200, 400, 400, 401, 401]);
});

test("off: the same questions as before, and D1 is not touched; copying, one small question more", async () => {
  await send(ANA, "POST", saves(NEW)); await send(ANA, "DELETE", { profesional: PRO });
  assert.deepEqual(asked, ["admin:profiles", "session:saved_items:upsert", "admin:profiles", "session:saved_professionals:delete"]); assert.equal(globalThis.__d1.queries, 0);
  process.env[WRITE] = "1"; asked.length = 0; await send(ANA, "POST", saves(NEW, "b")); // without the other two it does nothing
  assert.deepEqual(asked, ["admin:profiles", "session:saved_items:upsert"]); assert.equal(globalThis.__d1.queries, 0);
});

test("D1 saves first: one call takes it to the database, without a note that would bring it back, and the audit keeps its author", async () => {
  await on();
  assert.equal(await send(ANA, "POST", saves(NEW)), 200);
  assert.deepEqual(asked, ["admin:profiles", "favorites_apply"]); await same();
  assert.equal(await send(ANA, "POST", { profesionales: [{ id: PRO3, snapshot: { id: PRO3 } }] }), 200); await same();
  assert.deepEqual(await many("select who,what from audit"), [{ who: ANA, what: "INSERT" }]);
  assert.equal((await many("select count(*)::int n from area_sync_log"))[0].n, 0);
  // The next minute has nothing to bring; a change made in the database itself still arrives.
  assert.deepEqual(await rpc("area_sync_pending", { p_areas: ["favoritos"] }), []);
  await pg.exec(`update saved_items set snapshot='{"title":"Desde la base"}' where user_id='${ANA}' and item_id='${NEW}';delete from saved_items where id='${uid(101)}'`);
  await minute(); await same(); assert.deepEqual(await titles(ANA), ["Desde la base", "Promoción"]);
});

test("another account cannot see, add nor remove; without session, closed, deleted or without the second factor, nothing", async () => {
  await on();
  const before = [...VIEWS.map(copy)];
  assert.equal(await send(LUIS, "DELETE", item(OFFER, "offer")), 200);
  assert.equal(await send(LUIS, "POST", { ...saves(OFFER, "De Luis", "offer"), user_id: ANA, userId: ANA }), 200);
  assert.ok(!(await titles(LUIS)).includes("Promoción")); assert.deepEqual(await titles(ANA), ["Promoción", "Empleo «ñ» 🙂"]);
  assert.equal(await send(LUIS, "DELETE", item(OFFER, "offer")), 200); assert.deepEqual(VIEWS.map(copy), before);
  for (const who of [null, ADMIN, { id: ANA, totp: true }]) for (const [m, b] of [["POST", saves(NEW)], ["DELETE", item(JOB)], ["DELETE", { profesional: PRO }]]) {
    const r = await ask(who, m, b); assert.equal(r.status, who ? 403 : 401); if (who) assert.equal(JSON.parse(r.text).code, "MFA_REQUIRED");
  }
  assert.equal(await send({ id: ANA, totp: true, aal: "aal2" }, "DELETE", item(uid(99))), 200);
  assert.equal(await send(uid(9), "POST", saves(NEW)), 401, "an account without a profile");
  await pg.exec(`update profiles set is_disabled=true where id='${ANA}'`);
  assert.equal(await send(ANA, "POST", saves(NEW)), 401); assert.equal(await send(ANA, "DELETE", item(JOB)), 401);
  assert.deepEqual(VIEWS.map(copy), before); await same();
});

test("two taps at once save it once, and save and remove end as the last one left it", async () => {
  await on();
  assert.deepEqual(await Promise.all([1, 2, 3].map(() => send(ANA, "POST", saves(NEW)))), [200, 200, 200]);
  assert.equal(copy("saved_item_rows").filter((r) => r.includes(NEW)).length, 1); await drain(); await same();
  // The first is on its way to the database when the person removes it, saves it again and removes it.
  slow = { before: async () => { for (const [m, b] of [["DELETE", item(NEW)], ["POST", saves(NEW, "c")], ["DELETE", item(NEW)]]) assert.equal(await send(ANA, m, b), 200); } };
  assert.equal(await send(ANA, "POST", saves(NEW, "b")), 200);
  assert.deepEqual(await inSupabase(ANA, NEW), []); await same("removed last");
  slow = { after: async () => { await send(ANA, "DELETE", item(JOB)); await send(ANA, "POST", saves(JOB, "otra vez")); } };
  assert.equal(await send(ANA, "DELETE", item(JOB)), 200);
  assert.deepEqual(await inSupabase(ANA, JOB), ["otra vez"]); await same("saved last");
});

test("what reaches the database after its time is refused", async () => {
  await on();
  const write = [{ k: "x", t: "saved_item_rows", key: [ANA, "job", NEW], row: { id: uid(500), created_at: "2026-01-01T00:00:00+00:00", snapshot: {} } }];
  await assert.rejects(rpc("favorites_apply", { p_writes: write, p_until: new Date(Date.now() - 1000).toISOString() }), /too late/);
  assert.deepEqual(await inSupabase(ANA, NEW), []);
  for (const p_writes of [{}, [{ t: "profiles", key: [ANA] }], Array(51).fill(write[0])]) await assert.rejects(rpc("favorites_apply", { p_writes, p_until: new Date(Date.now() + 9e3).toISOString() }), /Invalid write/);
});

test("with Supabase not answering it is saved, seen and not brought back; the queue takes it later, also after hours", async () => {
  await on(); down = true;
  assert.equal(await send(ANA, "POST", saves(NEW)), 200); assert.equal(await send(ANA, "DELETE", item(JOB)), 200);
  assert.equal(await send(ANA, "POST", saves(OFFER, "Otra", "offer")), 200);
  assert.equal(pending().length, 3); assert.ok(!JSON.stringify(pending()).includes("Nuevo"), "the queue has no cards");
  globalThis.__d1.sql.exec("update copy_state set v='1' where area='favoritos' and k='fresh_at'"); asked.length = 0;
  assert.deepEqual(await titles(ANA), ["Nuevo", "Otra"]); assert.ok(!asked.some((a) => /saved_/.test(a)), "an old copy that leads still answers");
  assert.deepEqual((await app.copia.clavesGuardadas(ANA)).sort(), [`job:${NEW}`, `offer:${OFFER}`, `pro:${PRO}`].sort());
  await drain(); assert.equal(pending().length, 3);
  // The database is back, and its copy runs before the queue: what it says about those three is not used.
  down = false; await pg.exec("update area_sync_state set read_at=null where area='favoritos'");
  for (let i = 0; i < 3; i++) await app.syncArea(globalThis.__d1, rpc, "favoritos", HOST, () => Date.now() + i * 60_000);
  assert.deepEqual(await titles(ANA), ["Nuevo", "Otra"]); assert.equal(pending().length, 3);
  age(3_600_000 * 5); await drain(); await same("after the queue"); assert.deepEqual(await inSupabase(ANA, NEW), ["Nuevo"]);
});

test("an answer that is lost is asked again and changes nothing", async () => {
  await on(); slow = { after: async () => { throw new Error("lost"); } };
  assert.equal(await send(ANA, "POST", saves(NEW)), 200); assert.equal(pending().length, 1); assert.deepEqual(await inSupabase(ANA, NEW), ["Nuevo"]);
  await drain(); assert.equal(pending().length, 1, "nobody sends it while the first could still land");
  await send(ANA, "DELETE", item(NEW)); age(1e7); await drain(); await same(); assert.deepEqual(await inSupabase(ANA, NEW), []);
});

test("one that the database cannot read does not hold back the others", async () => {
  await on(); down = true; for (const [id, t] of [[NEW, "a"], [uid(74), "b"], [uid(77), "c"]]) await send(ANA, "POST", saves(id, t)); down = false;
  globalThis.__d1.sql.exec(`update saved_item_rows set created_at='no es fecha' where item_id='${NEW}'`);
  age(1e7); await drain(); assert.deepEqual(pending().map((p) => p.tries), [2]); assert.deepEqual(await inSupabase(ANA, uid(77)), ["c"]);
});

test("without D1 nothing is said to be saved, and nothing is written elsewhere", async () => {
  await on(); globalThis.__d1.down = true; asked.length = 0;
  assert.equal(await send(ANA, "POST", saves(NEW)), 503); assert.equal(await send(ANA, "DELETE", { profesional: PRO }), 503);
  assert.ok(!asked.some((a) => /upsert|delete|apply/.test(a))); assert.equal((await items(ANA)).length, 2, "the backup answers the lists");
  // Going back (`0`) there may still be something in the queue; where the variable was never set, there is not.
  process.env[WRITE] = "0"; assert.equal(await send(ANA, "DELETE", item(JOB)), 503); assert.ok(!asked.some((a) => /upsert|delete|apply/.test(a)));
  globalThis.__d1.down = false; process.env[WRITE] = "1"; await same();
  await start(); SWITCHES.slice(0, 2).forEach((k) => { process.env[k] = "1"; }); globalThis.__d1.down = true; assert.equal(await send(ANA, "DELETE", item(JOB)), 200); globalThis.__d1.down = false;
});

test("D1 starts only with a complete copy and the function in place, and the database saves first until then", async () => {
  SWITCHES.forEach((k) => { process.env[k] = "1"; });
  await drain(); assert.equal(state("leads"), "0");
  assert.equal(await send(ANA, "POST", saves(NEW)), 200); assert.ok(asked.includes("session:saved_items:upsert"));
  await on(); globalThis.__d1.sql.exec("update copy_state set v='0' where area='favoritos' and k='leads'");
  for (const [k, v] of [["hold", "5"], ["complete", "0"], ["fresh_at", "1"], ["walk_on", "1"], ["source", "otra"]]) {
    const was = state(k); globalThis.__d1.sql.prepare("update copy_state set v=? where area='favoritos' and k=?").run(v, k); await drain(); assert.equal(state("leads"), "0", k);
    globalThis.__d1.sql.prepare("update copy_state set v=? where area='favoritos' and k=?").run(was, k);
  }
  await start(base.before); SWITCHES.forEach((k) => { process.env[k] = "1"; }); await minute(); await minute(Date.now() + 60_000); await drain();
  assert.equal(state("leads"), "0", "without 836"); assert.equal(await send(ANA, "POST", saves(NEW)), 200); await same();
  await start(base.after, ["0001_areas", "0019_favorites"]); SWITCHES.forEach((k) => { process.env[k] = "1"; }); await minute(); await minute(Date.now() + 60_000);
  assert.equal(await send(ANA, "POST", saves(NEW)), 200); assert.equal(await send(ANA, "DELETE", item(JOB)), 200);
  assert.deepEqual(copy("saved_item_rows"), await source("saved_item_rows"), "without 0024"); assert.ok(!logged.some((l) => /pending/.test(l)));
});

test("switched off with writes waiting: nothing is lost, the last one wins, and D1 answers until the queue is empty", async () => {
  await on(); down = true; await send(ANA, "POST", saves(NEW)); await send(ANA, "DELETE", item(JOB)); await send(LUIS, "POST", saves(uid(74), "De Luis 2")); down = false;
  delete process.env[WRITE];
  assert.deepEqual(await titles(ANA), ["Nuevo", "Promoción"]);
  // Someone is still sending it: the write that goes to the database waits for its turn or is refused, never overtakes.
  assert.equal(await send(ANA, "DELETE", item(NEW)), 503); assert.deepEqual(await titles(ANA), ["Nuevo", "Promoción"]);
  age(20_000); asked.length = 0;
  assert.equal(await send(ANA, "DELETE", item(NEW)), 200); assert.deepEqual(asked.slice(0, 4), ["admin:profiles", "favorites_apply", "favorites_apply", "session:saved_items:delete"]);
  assert.deepEqual(await titles(ANA), ["Promoción"]); assert.deepEqual(pending().map((p) => p.owner), [LUIS]);
  await drain(); assert.equal(state("leads"), "1", "not while one is waiting");
  age(1e7); await drain(); assert.equal(state("leads"), "0"); await minute(); await same(); assert.deepEqual(await inSupabase(LUIS, uid(74)), ["De Luis 2"]); assert.deepEqual(await inSupabase(ANA, NEW), []);
  // On again.
  process.env[WRITE] = "1"; await minute(); await drain(); assert.equal(state("leads"), "1"); assert.equal(await send(ANA, "POST", saves(NEW)), 200); await same();
});

test("everything switched off at once, or the immediate switch of D1: what was waiting still arrives", async () => {
  await on(); down = true; await send(ANA, "POST", saves(NEW)); down = false; age(1e7);
  globalThis.__d1.sql.exec("update copy_state set v='apagada' where area='favoritos' and k='schema'");
  assert.equal(await send(ANA, "DELETE", item(JOB)), 200); assert.ok(asked.includes("session:saved_items:delete")); assert.deepEqual(await inSupabase(ANA, NEW), ["Nuevo"]);
  assert.deepEqual(await titles(ANA), ["Nuevo", "Promoción"]);
  await drain(); assert.equal(state("leads"), "0", "to come back it needs a complete copy again");
  globalThis.__d1.sql.exec("update copy_state set v='1' where area='favoritos' and k='schema'"); await minute(); await same(); await drain(); assert.equal(state("leads"), "1");
  down = true; await send(ANA, "POST", saves(uid(74))); down = false; age(1e7); SWITCHES.forEach((k) => delete process.env[k]);
  await app.runAreaCopySync({ DATOS_D1: globalThis.__d1, SUPABASE_SERVICE_ROLE_KEY: "x", NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}` }).catch(() => {});
  assert.ok(logged.some((l) => /not sent yet/.test(l)), "the cron tries with every switch off"); age(1e7); await drain();
  assert.deepEqual(await inSupabase(ANA, uid(74)), ["Nuevo"]); assert.equal(state("leads"), "0");
});

test("switching while two versions of the site are open: both kinds of write end the same in both databases", async () => {
  await on(); const old = app; app = await bundle(SOURCE); // the other version
  const other = async (method, body) => { delete process.env[WRITE]; try { return await send(ANA, method, body); } finally { process.env[WRITE] = "1"; } };
  assert.equal(await send(ANA, "POST", saves(NEW)), 200); assert.equal(await other("DELETE", item(NEW)), 200); await same(); assert.deepEqual(await inSupabase(ANA, NEW), []);
  assert.equal(await other("POST", saves(NEW, "vieja")), 200); assert.equal(await send(ANA, "POST", saves(NEW, "nueva")), 200); await same(); assert.deepEqual(await inSupabase(ANA, NEW), ["nueva"]);
  app = old;
});

test("the same favourite saved in both places has one row, with the identifier of the database", async () => {
  await on(); down = true; await send(ANA, "POST", saves(NEW, "de D1")); down = false;
  await pg.exec(`insert into saved_items(id,user_id,item_type,item_id,snapshot) values('${uid(600)}','${ANA}','job','${NEW}','{"title":"de la base"}')`);
  await minute(); assert.deepEqual((await titles(ANA))[0], "de D1"); age(1e7); await drain(); await same(); assert.equal((await items(ANA))[0].id, uid(600));
});

test("an account that is deleted: nothing of it stays in D1, in the queue, nor comes back from it", async () => {
  await on(); down = true;
  await send(LUIS, "POST", saves(uid(74))); await send(ANA, "POST", { profesionales: [{ id: PRO2, snapshot: { id: PRO2, fullName: "Luis" } }] });
  await send(ANA, "POST", saves(NEW, "Empleo de Luis")); await send(ANA, "POST", saves(uid(75), "Promoción de Luis", "offer")); await send(ANA, "POST", saves(uid(76), "Solicitud de Luis", "project")); await send(ANA, "POST", saves(uid(77), "De otra persona"));
  down = false; age(20_000);
  const again = await app.olvidarGuardados(client("admin"), LUIS);
  assert.deepEqual(pending().map((p) => JSON.parse(p.k).at(-1)), [uid(77)]);
  // A write that was past its checks lands in between; and then the deletion of the database.
  assert.equal(await app.first.saveInD1(globalThis.__d1, "favoritos", HOST, ANA, { table: "saved_item_rows", replace: true, put: [{ item_type: "job", item_id: NEW, snapshot: { title: "Empleo de Luis" } }] }), true);
  await pg.exec(`delete from saved_items where item_id='${NEW}';delete from profiles where id='${LUIS}'`);
  await again(); await app.refreshAreas();
  // One of the deleted account, later still: the database refuses it and D1 lets it go.
  for (const [who, change] of [[LUIS, { table: "saved_item_rows", put: [{ item_type: "job", item_id: uid(79), snapshot: {} }] }], [ANA, { table: "saved_professional_rows", put: [{ professional_id: PRO2, snapshot: { fullName: "Luis" } }] }]]) await app.first.saveInD1(globalThis.__d1, "favoritos", HOST, who, change);
  age(1e7); await drain(); await same();
  const left = JSON.stringify([VIEWS.map(copy), pending(), await source("saved_item_rows")]); for (const x of [LUIS, PRO2, NEW, uid(75), uid(76), "Luis"]) assert.ok(!left.includes(x), x);
  assert.deepEqual(await inSupabase(ANA, uid(77)), ["De otra persona"]);
});

test("the deletion waits for what is on its way, stops if D1 does not answer, and does nothing while D1 was never first", async () => {
  await on(); down = true; await send(ANA, "POST", saves(NEW)); down = false;
  await assert.rejects(app.first.forget(globalThis.__d1, "favoritos", async () => [{ table: "saved_item_rows", column: "item_id", values: [NEW] }], 0), /timeout/);
  globalThis.__d1.down = true; await assert.rejects(app.olvidarGuardados(client("admin"), LUIS)); delete process.env[WRITE]; await app.olvidarGuardados(client("admin"), LUIS);
  await start(); asked.length = 0; await (await app.olvidarGuardados(client("admin"), LUIS))(); assert.equal(globalThis.__d1.queries, 0);
  await on({ write: false }); await (await app.olvidarGuardados(client("admin"), LUIS))(); assert.deepEqual(asked, []);
  const steps = read("src/lib/account-deletion/process.ts"); assert.match(steps, /olvidarGuardados\(db, request\.user_id\)[\s\S]*finalize_account_deletion[\s\S]*await olvidarOtraVez\(\)[\s\S]*await refreshAreas\(\)/);
});

test("what was saved stays when the job is gone, and leaves with the professional, as before", async () => {
  await on(); assert.equal(await send(ANA, "POST", saves(uid(99), "Ya no existe")), 200); await same();
  assert.equal(await send(ANA, "POST", { profesionales: [{ id: PRO3, snapshot: { id: PRO3 } }] }), 200);
  await pg.exec(`delete from professionals where id='${PRO3}'`); await minute(); await same(); assert.ok(!copy("saved_professional_rows").join().includes(PRO3));
  assert.equal(await send(ANA, "DELETE", { profesional: PRO3 }), 200); await same();
});

test("the assistant saves and removes through the same door, with the same refusals, and knows what is saved", async () => {
  await on(); const { cuenta } = await bundle("export {cuenta} from './src/lib/asistente/flujos/cuenta/servidor';");
  const ctx = (id) => ({ locale: "es", user: id && { id }, req: new Request("https://site.test/api/asistente", { method: "POST", headers: { origin: "https://site.test", "content-type": "application/json" }, body: "{}" }) });
  const ask = (who, thing, id, keep, snapshot = { title: "Del asistente" }) => { globalThis.__who = who && (typeof who === "string" ? { id: who } : who); return cuenta.guardarFavorito(thing, { id, nombre: "x", guardado: !keep, snapshot }, keep, ctx(globalThis.__who?.id)); };
  assert.equal(await ask(ANA, "empleo", NEW, true), true); assert.ok(asked.includes("favorites_apply") && !asked.some((a) => /upsert|delete/.test(a)), "D1 first"); await same(); assert.deepEqual(await inSupabase(ANA, NEW), ["Del asistente"]);
  assert.equal(await ask(ANA, "perfil", PRO2, true, { id: PRO2 }), true); assert.equal(await ask(ANA, "promocion", OFFER, false), true); assert.equal(await ask(ANA, "perfil", PRO, false), true); await same();
  assert.deepEqual((await app.copia.clavesGuardadas(ANA)).sort(), [`job:${JOB}`, `job:${NEW}`, `pro:${PRO2}`].sort());
  // Twice, saved and removed quickly, and with Supabase not answering.
  assert.deepEqual(await Promise.all([ask(ANA, "empleo", NEW, true), ask(ANA, "empleo", NEW, true)]), [true, true]); down = true; assert.equal(await ask(ANA, "empleo", NEW, false), true); assert.equal(await ask(ANA, "solicitud", PROJECT, true), true); down = false;
  assert.deepEqual(await titles(ANA), ["Del asistente", "Empleo «ñ» 🙂"]); age(1e7); await drain(); await same(); assert.deepEqual(await inSupabase(ANA, NEW), []);
  const before = VIEWS.map(copy); await pg.exec(`update profiles set is_disabled=true where id='${LUIS}'`);
  for (const who of [LUIS, ADMIN, { id: ANA, totp: true }]) assert.equal(await ask(who, "empleo", uid(74), true), false); assert.equal(await ask(ANA, "perfil", uid(89), true, {}), false, "a profile that does not exist");
  globalThis.__d1.down = true; assert.equal(await ask(ANA, "empleo", uid(74), true), false); globalThis.__d1.down = false; assert.deepEqual(VIEWS.map(copy), before); await same();
});

test("the answer does not wait for the database when the Worker can finish after it", async () => {
  await on(); const left = []; globalThis.__ctx = { waitUntil: (p) => left.push(p) }; let free; slow = { before: () => new Promise((r) => { free = r; }) };
  assert.equal(await send(ANA, "POST", saves(NEW)), 200); assert.deepEqual(await inSupabase(ANA, NEW), []); assert.deepEqual((await titles(ANA))[0], "Nuevo");
  while (!free) await new Promise((r) => setTimeout(r, 1)); free(); await Promise.all(left); await same();
});

test("the daily comparison does not remove what is waiting", async () => {
  await on(); down = true; await send(ANA, "POST", saves(NEW)); await send(ANA, "DELETE", item(JOB)); down = false;
  globalThis.__d1.sql.exec("update copy_state set v='0' where area='favoritos' and k in('complete','walk_done_at')");
  for (let i = 1; i < 4; i++) await app.syncArea(globalThis.__d1, rpc, "favoritos", HOST, () => Date.now() + i * 60_000);
  assert.equal(state("complete"), "1"); assert.deepEqual(await titles(ANA), ["Nuevo", "Promoción"]); age(1e7); await drain(); await same();
});

test("only the service calls 836, the switch travels in the deploy, and undoing it leaves the favourites working", async () => {
  await pg.exec("reset role");
  for (const role of ["anon", "authenticated"]) assert.equal((await many(`select has_function_privilege('${role}','favorites_apply(jsonb,timestamptz)','execute') p`))[0].p, false);
  await pg.exec(read("docs/infra/rollback/836_favorites_from_d1.sql")); await pg.exec("set role service_role"); assert.equal(await send(ANA, "POST", saves(NEW)), 200);
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /FAVORITES_D1_WRITE: \$\{\{ vars\.FAVORITES_D1_WRITE \}\}/); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /concat\(\["FAVORITES_D1_WRITE"/);
  for (const [area, { tables, shared }] of Object.entries(app.LED)) { assert.ok(app.AREAS[area].write); if (!shared) assert.deepEqual(Object.keys(tables).sort(), [...app.AREAS[area].tables].sort()); }
});
