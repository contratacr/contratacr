// Run: node --test tests/direct-chat/actividad-d1.test.mjs
// The copies of what people did, of the state of what was sent and of the costs (docs/infra/actividad-d1.md): migration 822 as
// shipped, after 808, 809 and 813, on an in-memory Postgres (PGlite) with the columns of the real migrations, the real D1 tables
// on SQLite and the application's own routes with the switches off and on. Never a hosted database.
import assert from "node:assert/strict";
import { SQL926, aplicar0071, enLaFuente } from "./_fuente.mjs";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const HOST = "demo.supabase.co", uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, ANA = uid(1), LUIS = uid(2), PRO = uid(11);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}` });
console.error = console.warn = () => {};

const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/auth/admin": "export const getApiAdmin=async()=>globalThis.__admin;",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} };
const out = await build({ stdin: { contents: `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {readArea,refreshAreas} from './src/lib/data-d1';
 export * as costs from './src/app/api/admin/costs/route';`, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react"] });
const file = join(mkdtempSync(join(tmpdir(), "actividad-d1-")), "app.mjs");
writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/]+|react)"/g, (_, m) => `from "${import.meta.resolve(m === "react" ? m : `${m}.js`)}"`));
const app = await import(file);
const AREAS = ["actividad", "envios", "costos"], HERE = AREAS.flatMap((a) => app.AREAS[a].tables);

const migration = (n) => readFileSync(`supabase/migrations/${n}.sql`, "utf8");
const m822 = readFileSync("supabase/migrations/822_activity_send_cost_copies.sql", "utf8"), undo822 = readFileSync("docs/infra/rollback/822_activity_send_cost_copies.sql", "utf8");
const base = await (async () => {
  const all = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort((a, b) => parseInt(a) - parseInt(b)).map((f) => readFileSync(`supabase/migrations/${f}`, "utf8"));
  const bare = (sql) => sql.replace(/\s+references\s+[\w.]+\s*(\(\w+\))?(\s+on delete (set null|cascade))?/gi, "").replace(/uuid_generate_v4/g, "gen_random_uuid");
  const pg = new PGlite();
  await pg.exec("create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;");
  // Every table of the areas of 808 and 809 must exist for their triggers; only the ones of this test keep their real shape.
  const before = ["provincias", "cantones", "categories", "category_groups", "category_suggestions", "service_suggestion_requests", "insurers", "client_errors", "email_bajas", "user_action_audit",
    "dir_reviews", "dir_review_helpful_votes", "dir_review_reply_history", "review_reactions", "dir_place_managers", "dir_places", "dir_verticals"];
  const reals = (t) => all.flatMap((sql) => [...sql.matchAll(new RegExp(`create table (?:if not exists )?(?:public\\.)?${t}\\s*\\([\\s\\S]*?\\);`, "gi")),
    ...sql.matchAll(new RegExp(`alter table (?:public\\.)?${t}\\s+(?:add|drop) (?!constraint)[^;]*;`, "gi"))].map((m) => bare(m[0])));
  for (const t of [...HERE, "email_delivery_suppressions", "admin_campaign_sends"]) for (const sql of reals(t)) await pg.exec(sql).catch((e) => { if (!/already exists/.test(e.message)) throw e; });
  const columns = Object.fromEntries(before.map((t) => [t, enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)])), type = { id: "uuid", date: "date", text: "text", num: "integer", bool: "boolean", json: "jsonb" };
  for (const t of before) await pg.exec(`create table if not exists ${t}(${Object.entries(columns[t]).map(([c, k]) => `${c} ${/_at$|_en$/.test(c) && k === "id" ? "timestamptz" : type[k]}`)})`);
  await pg.exec("grant all on all tables in schema public to service_role;");
  await pg.exec(migration("808_area_copies")); await pg.exec(migration("809_review_copies"));
  await pg.exec(m822); await pg.exec(SQL926);
  const dir = await pg.dumpDataDir("none"); await pg.close(); return dir;
})();

let pg;
const many = async (sql, args) => (await pg.query(sql, args)).rows;
function client() {
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "*", o = {}, from = 0, max = null, change = null, removal = false;
    const cond = (c, op, v) => { args.push(v); where.push(`t.${c} ${op} $${args.length}`); return q; };
    const q = {
      select(c = "*", options = {}) { cols = c; o = options; return q; }, eq: (c, v) => cond(c, "=", v), gte: (c, v) => cond(c, ">=", v), lte: (c, v) => cond(c, "<=", v),
      order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}`); return q; }, range(a, b) { from = a; max = b - a + 1; return q; },
      insert(v) { change = v; return q; }, upsert(v) { change = v; return q; }, delete() { removal = true; return q; },
      async run() {
        globalThis.__asked.push(table);
        const w = () => (where.length ? ` where ${where.join(" and ")}` : "");
        if (removal) { await pg.query(`delete from public.${table} t${w()}`, args); return { data: null, error: null }; }
        if (change) { const keys = Object.keys(change); await pg.query(`insert into public.${table}(${keys}) values(${keys.map((_, i) => `$${i + 1}`)})`, keys.map((k) => change[k])); return { data: null, error: null }; }
        if (o.head) return { data: null, count: Number((await many(`select count(*) n from public.${table} t${w()}`, args))[0].n), error: null };
        const pick = cols === "*" ? "to_jsonb(t)" : `jsonb_build_object(${cols.split(",").map((c) => c.trim()).map((c) => `'${c}',t.${c}`).join(",")})`;
        return { data: (await many(`select ${pick} j from public.${table} t${w()}${order.length ? ` order by ${order}` : ""}${max === null ? "" : ` limit ${max} offset ${from}`}`, args)).map((r) => r.j), error: null };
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
const rpc = async (name, a) => { const r = await client().rpc(name, a); if (r.error) throw new Error(r.error.message); return r.data; };
function d1() {
  const sql = new DatabaseSync(":memory:");
  for (const f of ["0001_areas", "0013_activity_sends_costs"]) sql.exec(readFileSync(`cloudflare/d1/datos/migrations/${f}.sql`, "utf8"));
  aplicar0071(sql);
  const prepare = (text, values = []) => ({
    bind: (...v) => prepare(text, v), now: () => (/^\s*select/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...values) }), run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
  });
  return { sql, prepare: (t) => prepare(t), batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
}
const rowsOf = (table) => globalThis.__d1.sql.prepare(`select * from ${table}`).all().map((r) => app.decodeRow(table, r));

const SEED = `
insert into interaction_events(event_type,professional_id,viewer_user_id,visitor_hash,source,metadata) values('profile_view','${PRO}','${ANA}','h1','search','{"jobId":"x"}'),('whatsapp_click','${PRO}',null,'h2','profile','{}');
insert into app_journey_events(event_id,action,target,section,value,viewer_user_id,visitor_hash,runtime) values('${uid(31)}','navigation','a','home',null,'${ANA}','h1','web'),('${uid(32)}','scroll','b','home',50,null,'h2','ios');
insert into growth_conversion_events(event_id,action,audience,actor_hash,payload,status) values('e1','service_contact','client','a1','{"secreto":"no-copiar"}','pending'),('e2','project_published','client','a2',null,'sent');
insert into email_deliveries(event_key,recipient,subject,purpose,level,payload,attempt_token,status,expires_at,reserved_day) values
 ('k1','ana@correo.test','Su codigo 123456','security','critico','{"html":"no-copiar"}','${uid(41)}','failed',now()+interval '1 day',current_date),
 ('k2','luis@correo.test','Asunto privado','activity','normal','{"html":"no-copiar"}',null,'queued',now()+interval '1 day',null);
insert into email_delivery_suppressions(recipient,reason) values('a@correo.test','spam'),('b@correo.test','blocked');
insert into email_cuota_diaria(dia,nivel,enviados) values(current_date,'critico',3),(current_date,'normal',2);
insert into admin_campaign_sends(campana,email,status) values('c1','ana@correo.test','sent'),('c1','luis@correo.test','uncertain');
insert into admin_cost_services(service_id,monthly_usd) values('workers',5),('dominio',1.5);
insert into admin_cost_entries(kind,vendor,description,amount,currency,spent_on) values('unico','Uno','Cosa',12.50,'USD','2026-01-05'),('publicidad','Dos','Anuncio',3000,'CRC','2026-02-01');`;
const OFF = AREAS.flatMap((a) => [app.AREAS[a].sync, app.AREAS[a].read]);
const on = () => OFF.forEach((k) => { process.env[k] = "1"; });
const minute = async (areas = AREAS) => { for (const a of areas) await app.syncArea(globalThis.__d1, rpc, a, HOST); };
const fill = async () => { await minute(); globalThis.__d1.sql.exec("update copy_state set v=cast(v as integer)-60000 where k='walk_from'"); await minute(); };
beforeEach(async () => {
  OFF.forEach((k) => delete process.env[k]);
  await pg?.close(); pg = new PGlite({ loadDataDir: base }); await pg.exec("set timezone='UTC'"); await pg.exec(SEED); await pg.exec("set role service_role");
  globalThis.__d1 = d1(); globalThis.__db = client(); globalThis.__asked = []; globalThis.__admin = { id: ANA };
});
after(async () => { await pg?.close(); });

const same = (l) => l.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]))).sort();
const source = async (table) => (await many(`select to_jsonb(t) j from public.${table} t`)).map((r) => Object.fromEntries(Object.keys(app.TABLES[table]).map((c) => [c, r.j[c] ?? null])));

test("application, D1 and 822 name the same tables and columns", async () => {
  const listed = await many("select area,tbl,cols from area_sync_tables where area=any($1::text[])", [AREAS]);
  assert.deepEqual(listed.map((r) => r.tbl).sort(), [...HERE].sort());
  for (const { tbl, cols } of listed) {
    const spec = Object.keys(app.TABLES[tbl]).sort();
    const real = (await many("select column_name c from information_schema.columns where table_schema='public' and table_name=$1", [tbl])).map((r) => r.c);
    assert.deepEqual((cols ?? real).slice().sort(), spec, `${tbl} in Supabase`);
    assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), spec, `${tbl} in D1`);
  }
});
test("copy and comparison: every row, never a message, a subject, a token or a payload", async () => {
  on(); await fill();
  for (const table of HERE) assert.deepEqual(same(rowsOf(table)), same(await source(table)), table);
  const everything = JSON.stringify(HERE.map((t) => globalThis.__d1.sql.prepare(`select * from ${t}`).all()));
  for (const secret of ["no-copiar", "123456", "Asunto privado", uid(41)]) assert.ok(!everything.includes(secret), secret);
  await pg.exec("update email_deliveries set status='accepted' where event_key='k2';delete from interaction_events where visitor_hash='h2';update app_journey_events set viewer_user_id=null;delete from admin_cost_entries where vendor='Uno'");
  await minute();
  for (const table of HERE) assert.deepEqual(same(rowsOf(table)), same(await source(table)), `${table} after changes`);
});
test("off, the database answers; on, the same answer comes from the copy", async () => {
  const queries = [
    () => app.readArea("envios", globalThis.__db).from("email_deliveries").select("id", { count: "exact", head: true }).eq("status", "failed"),
    () => app.readArea("actividad", globalThis.__db).from("interaction_events").select("event_type,visitor_hash").eq("professional_id", PRO).order("created_at", { ascending: false }).order("id").range(0, 999),
    () => app.readArea("costos", globalThis.__db).from("admin_cost_entries").select("vendor,amount,spent_on").lte("spent_on", "2026-01-31").order("spent_on", { ascending: false }).order("id").range(0, 999),
    () => app.readArea("envios", globalThis.__db).from("email_cuota_diaria").select("enviados").gte("dia", "2026-01-01"),
  ];
  const run = async () => { const r = []; for (const q of queries) { const a = await q(); r.push([a.count ?? null, a.data]); } return JSON.parse(JSON.stringify(r)); };
  const off = await run();
  assert.equal(off[0][0], 1);
  on(); await fill(); globalThis.__asked = [];
  const copied = await run();
  assert.deepEqual(globalThis.__asked, [], "the database was not asked");
  assert.deepEqual(copied, off);
});
test("another account: without an administrator the costs are neither read nor written; an administrator sees an edit at once", async () => {
  on(); await fill(); globalThis.__admin = null; globalThis.__asked = [];
  const post = () => app.costs.POST(new Request("https://site.test/x", { method: "POST", body: JSON.stringify({ kind: "unico", currency: "USD", amount: 9, spentOn: "2026-03-01", vendor: "Tres", description: "Algo" }) }));
  assert.equal((await app.costs.GET()).status, 403);
  assert.equal((await post()).status, 403);
  assert.equal((await app.costs.DELETE(new Request(`https://site.test/x?id=${uid(1)}`, { method: "DELETE" }))).status, 403);
  assert.deepEqual(globalThis.__asked, []);
  globalThis.__admin = { id: ANA };
  const answer = await post();
  assert.equal(answer.status, 200);
  assert.ok(JSON.stringify(await answer.json()).includes("Tres"));
  assert.ok(rowsOf("admin_cost_entries").some((r) => r.vendor === "Tres"));
});
test("the browser roles cannot reach any of it, and 822 can be undone and applied again", async () => {
  await pg.exec("reset role");
  for (const role of ["anon", "authenticated"]) {
    await pg.exec(`set role ${role}`);
    await assert.rejects(pg.query("select public.area_sync_list('email_deliveries')"), /permission denied/);
    await pg.exec("reset role");
  }
  await pg.exec(undo822);
  assert.equal((await many("select count(*)::int n from area_sync_tables where area=any($1::text[])", [AREAS]))[0].n, 0);
  assert.equal((await many("select count(*)::int n from pg_trigger where tgname like 'area_sync_note%' and tgrelid='email_deliveries'::regclass"))[0].n, 0);
  await pg.exec(m822);
});
