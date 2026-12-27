// Run: node --test tests/direct-chat/seguimientos-d1.test.mjs
// The copy of whom each person contacted in D1 (docs/infra/seguimientos-d1.md): 808 and 832 as they would be applied on an in-memory
// Postgres (PGlite) with the real table, the real D1 tables on SQLite, and the real routes with the switches off and on. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente, tablasDe } from "./_fuente.mjs";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const { NextRequest } = createRequire(import.meta.url)("next/server");
const HOST = "demo.supabase.co", uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ANA = uid(1), LUIS = uid(2), ADMIN = uid(3), PRO = uid(80), PRO2 = uid(81), PRO3 = uid(82);
const COOKIE_A = uid(901), COOKIE_B = uid(902), COOKIE_C = uid(903), hash = (t) => createHash("sha256").update(t).digest("hex");
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test" });
console.error = console.warn = () => {};

const STUBS = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1}});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>globalThis.__session();",
  "@/lib/supabase/get-user": "export const safeGetUser=async()=>globalThis.__who?{id:globalThis.__who.id}:null;export const knownPerson=safeGetUser;",
  "@/lib/analytics/growth-server": "export const recordGrowthConversion=async()=>null;",
  "@/lib/contact/no-response-server": "export const afterFollowupAnswer=async()=>{},contactPaused=async()=>false;",
  "@/lib/after-response": "export const despuesDeResponder=(work)=>{globalThis.__later.push(work);};",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} };
const bundle = async (contents) => {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
  const file = join(mkdtempSync(join(tmpdir(), "seguimientos-d1-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/]+|react)"/g, (_, m) => `from "${import.meta.resolve(m === "react" ? m : `${m}.js`)}"`));
  return import(file);
};
const SOURCE = `export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export {refreshAreas} from './src/lib/data-d1';
 export * as route from './src/app/api/contact/follow-up/route';export * as record from './src/app/api/contact/follow-up/record/route';
 export * as connections from './src/app/api/client/connections/route';export * from './src/lib/contact/seguimientos-copia';`;

const read = (f) => readFileSync(f, "utf8");
const part = (sql, pattern) => { const m = pattern.exec(sql); assert.ok(m, String(pattern)); return m[0]; };
const SQL832 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/832_contact_followup_copies.sql`).find((f) => existsSync(f));
const VIEWS = ["contact_followup_rows"];

const base = await (async () => {
  const pg = new PGlite();
  await pg.exec("create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;");
  await pg.exec("create table profiles(id uuid primary key,role text,is_disabled boolean default false,full_name text,avatar_url text);create table professionals(id uuid primary key,profile_id uuid references profiles(id),slug text,business_name text,category_id text,verification_status text);create table job_posts(employer_id uuid,title text);create table projects(id uuid,client_id uuid,accepted_professional_id uuid,status text,title text,category_id text,created_at timestamptz,updated_at timestamptz,completed_at timestamptz,work_done_at timestamptz);create table direct_conversations(client_id uuid,professional_id uuid,last_message_at timestamptz,created_at timestamptz);create table interaction_events(viewer_user_id uuid,professional_id uuid,event_type text,created_at timestamptz);");
  await pg.exec(part(read("supabase/migrations/134_whatsapp_contact_review_followup.sql"), /create table if not exists[\s\S]*?enable row level security;/));
  for (const f of ["137_contact_followup_method", "168_fix_contact_followup_account_deletion"]) await pg.exec(read(`supabase/migrations/${f}.sql`));
  await pg.exec(part(read("supabase/migrations/234_seguimiento_sin_respuesta_y_trabajos_reportados.sql"), /do \$\$[\s\S]*?'no_response'\)\);/));
  await pg.exec("grant all on all tables in schema public to service_role;");
  // 808 needs the tables of its own areas to exist; their shape does not matter here.
  const { TABLES, AREAS, WITHDRAWN_COLUMNS } = await bundle("export * from './src/lib/data-d1/tables';");
  for (const area of ["catalogo", "eventos", "correo", "auditoria"]) for (const t of tablasDe(AREAS, area)) await pg.exec(`create table ${t}(${Object.keys(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map((c) => `${c} text`)})`);
  await pg.exec(read("supabase/migrations/808_area_copies.sql"));
  await pg.exec(part(read("supabase/migrations/814_queue_contact_copies.sql"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/));
  const before = await pg.dumpDataDir("none");
  await pg.exec(read(SQL832));
  const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, after: dir };
})();

let pg, asked, app;
const many = async (sql, args) => (await pg.query(sql, args)).rows;
function client(who) {
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "*", single = false, kind = "select", values = null, counted = false, max = "";
    const add = (c, op, v) => { args.push(v); where.push(`t.${c}${op}$${args.length}`); return q; };
    const q = {
      select(c = "*", o = {}) { cols = c; counted = o.count === "exact"; return q; }, eq: (c, v) => add(c, "=", v), lte: (c, v) => add(c, "<=", v), gte: (c, v) => add(c, ">=", v), gt: (c, v) => add(c, ">", v), lt: (c, v) => add(c, "<", v), neq: (c, v) => add(c, "<>", v),
      is(c, v) { assert.equal(v, null); where.push(`t.${c} is null`); return q; }, not(c, op, v) { assert.ok(op === "is" && v === null); where.push(`t.${c} is not null`); return q; },
      in(c, v) { args.push(v); where.push(`t.${c}::text = any($${args.length}::text[])`); return q; },
      order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}`); return q; }, limit(n) { max = ` limit ${n}`; return q; },
      maybeSingle() { single = true; return q; }, single() { single = true; return q; }, insert(v) { kind = "insert"; values = v; return q; }, update(v) { kind = "update"; values = v; return q; },
      async run() {
        asked.push(kind === "select" ? table : `${kind}:${table}`);
        const w = where.length ? ` where ${where.join(" and ")}` : "", names = Object.keys(values ?? {});
        try {
          if (kind === "insert") return { data: (await many(`insert into public.${table}(${names}) values(${names.map((_, i) => `$${i + 1}`)}) returning id`, Object.values(values)))[0], error: null };
          if (kind === "update") return { data: await many(`update public.${table} t set ${names.map((n, i) => `${n}=$${args.length + i + 1}`)}${w} returning id`, [...args, ...Object.values(values)]), error: null };
          const embed = /profiles\(([^)]*)\)/.exec(cols), object = (list, a) => `jsonb_build_object(${list.split(",").map((c) => c.trim()).filter(Boolean).map((c) => `'${c}',${a}.${c}`).join(",")})`;
          const pick = object(cols.replace(/,?\s*profiles\([^)]*\)/, ""), "t") + (embed ? `||jsonb_build_object('profiles',(select ${object(embed[1], "p")} from profiles p where p.id=t.profile_id))` : "");
          const rows = (await many(`select ${pick} j from public.${table} t${w}${order.length ? ` order by ${order}` : ""}${max}`, args)).map((r) => r.j);
          const count = counted ? Number((await many(`select count(*) n from public.${table} t${w}`, args))[0].n) : null;
          return { data: single ? rows[0] ?? null : rows, count, error: null };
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
function d1(files = ["0001_areas", "0020_followups"]) {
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

const row = (n, pro, who, cookie, status, days, due, extra = "null") => `('${uid(n)}','${pro}',${who ? `'${who}'` : "null"},'${hash(cookie)}','Nombre ${n} «ñ»',${extra},'${status}',now()-interval '${days} days',now()+interval '${due} hours')`;
const SEED = `
insert into profiles(id,role,full_name) values('${ANA}','client','Ana'),('${LUIS}','client','Luis'),('${ADMIN}','admin','Equipo'),('${uid(11)}','professional','Uno'),('${uid(12)}','professional','Dos'),('${uid(13)}','professional','Tres');
insert into professionals values('${PRO}','${uid(11)}','uno','Pro Uno','pintura','verified'),('${PRO2}','${uid(12)}','dos',null,'taller','pending'),('${PRO3}','${uid(13)}','tres','Pro Tres',null,'pending');
insert into whatsapp_contact_followups(id,professional_id,client_id,anonymous_token_hash,professional_name,service_name,status,contacted_at,follow_up_at) values
 ${[row(101, PRO, ANA, COOKIE_A, "contacted", 4, -20, "'Pintura 🙂'"), row(102, PRO2, ANA, COOKIE_A, "hire_intent", 6, -30), row(103, PRO3, ANA, COOKIE_A, "contacted", 1, 48), row(104, PRO3, ANA, COOKIE_A, "contacted", 40, -900), row(105, PRO, ANA, COOKIE_A, "reviewed", 9, -100),
  row(201, PRO2, LUIS, COOKIE_B, "contacted", 5, -10), row(301, PRO, null, COOKIE_C, "contacted", 4, -5, "'De la visita'"), row(302, PRO2, null, COOKIE_C, "dismissed", 5, -5)].join(",\n ")};`;
const SWITCHES = ["FOLLOWUPS_D1_SYNC", "FOLLOWUPS_D1_READ"], T = "whatsapp_contact_followups";
const start = async (dir, files) => {
  SWITCHES.forEach((k) => delete process.env[k]);
  await pg?.close(); pg = new PGlite({ loadDataDir: dir }); await pg.exec("set timezone='UTC'"); await pg.exec(SEED); await pg.exec("set role service_role");
  asked = []; Object.assign(globalThis, { __d1: d1(files), __db: client("admin"), __who: null, __session: session, __later: [] });
  app = await bundle(SOURCE);
};
beforeEach(() => start(base.after));
after(() => pg?.close());

async function fill() {
  for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, "seguimientos", HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; }
  globalThis.__d1.sql.prepare("update copy_state set v=? where area='seguimientos' and k='fresh_at'").run(String(Date.now()));
  asked.length = 0;
}
const on = async () => { SWITCHES.forEach((k) => { process.env[k] = "1"; }); await fill(); };
const minute = () => app.syncArea(globalThis.__d1, rpc, "seguimientos", HOST);
const person = (who) => { globalThis.__who = who && (typeof who === "string" ? { id: who } : who); };
const request = (path, cookie, method = "GET", body) => new NextRequest(`https://site.test/api/${path}`, { method, headers: { origin: "https://site.test", "content-type": "application/json", ...(cookie && { cookie: `ccr_whatsapp_contact=${cookie}` }) }, ...(body && { body: JSON.stringify(body) }) });
const get = async (who, cookie) => { person(who); const r = await app.route.GET(request("contact/follow-up", cookie)); return { status: r.status, ...(await r.json()) }; };
const answer = async (who, cookie, id, action) => { person(who); return (await app.route.PATCH(request("contact/follow-up", cookie, "PATCH", { id, action }))).status; };
const mine = async (who) => { person(who); const r = await app.connections.GET(request("client/connections")); return { status: r.status, ...(await r.json()) }; };
const WHO = [[ANA, COOKIE_A], [ANA, null], [LUIS, COOKIE_B], [LUIS, null], [null, COOKIE_C], [null, COOKIE_A], [null, uid(999)], [null, null]];

test("the three lists of columns are the same: application, D1 and the view", async () => {
  assert.deepEqual(app.AREAS.seguimientos.tables, VIEWS);
  for (const v of VIEWS) {
    const spec = app.TABLES[v], columns = await many("select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name=$1", [v]);
    assert.deepEqual(columns.map((r) => r.c).sort(), Object.keys(spec).sort());
    assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${v}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), Object.keys(spec).sort());
    for (const { c, d } of columns) assert.equal(spec[c], d === "text" ? "text" : "id", c);
  }
});

test("the question and the contacts are the same from the copy as from the database, which is not asked for them", async () => {
  const all = async () => { const out = []; for (const [who, cookie] of WHO) out.push(await get(who, cookie)); for (const who of [ANA, LUIS]) out.push(await mine(who)); return out; };
  const before = await all();
  assert.deepEqual([before[0].followUp.id, before[0].pendingCount, before[2].followUp.id, before[4].followUp.service_name, before[4].pendingCount, before[5].followUp], [uid(101), 2, uid(201), "De la visita", 1, null]);
  assert.equal(before[8].connections.length, 3);
  await on();
  assert.deepEqual(await all(), before);
  assert.deepEqual(asked.filter((t) => t.includes(T)), [], "neither read nor written");
  await same();
});

test("another account, another browser and a visitor cannot see nor answer what is not theirs, off and on", async () => {
  for (const mode of ["off", "on"]) {
    if (mode === "on") await on();
    const text = JSON.stringify([await get(LUIS, COOKIE_B), await get(null, COOKIE_A), await get(null, COOKIE_B), await mine(LUIS)]);
    assert.ok(![101, 102, 103, 301].some((n) => text.includes(uid(n))) && !text.includes(PRO3), mode);
    const before = await source("contact_followup_rows");
    for (const action of ["not_now", "not_hired", "no_response", "hired", "review_later"]) for (const [who, cookie] of [[LUIS, COOKIE_B], [LUIS, COOKIE_A], [null, COOKIE_A], [null, COOKIE_B]]) assert.ok((await answer(who, cookie, uid(101), action)) >= 400, `${mode} ${action}`);
    assert.ok((await answer(null, COOKIE_A, uid(301), "not_hired")) >= 400);
    assert.deepEqual(await source("contact_followup_rows"), before, mode);
    assert.equal((await mine(null)).status, 401);
  }
});

test("what a visitor contacted passes to the account that enters in that browser, and stops being of the cookie", async () => {
  await on();
  const first = await get(LUIS, COOKIE_C);
  assert.deepEqual([first.followUp.id, first.pendingCount], [uid(301), 2]);
  assert.ok(asked.includes(`update:${T}`)); await same();
  asked.length = 0;
  assert.equal((await get(null, COOKIE_C)).followUp, null); assert.equal((await get(LUIS, COOKIE_C)).pendingCount, 2);
  assert.deepEqual(asked.filter((t) => t.includes(T)), []);
  assert.ok(!JSON.stringify(copy("contact_followup_rows")).includes(hash(COOKIE_C)), "with an account, no hash");
});

test("every answer is in the database first and in the copy when it leaves; the next question is another", async () => {
  await on();
  assert.equal(await answer(ANA, COOKIE_A, uid(101), "not_hired"), 200); await same("not hired");
  assert.equal((await get(ANA, COOKIE_A)).followUp.id, uid(102));
  assert.equal(await answer(ANA, COOKIE_A, uid(102), "not_now"), 200); await same("not now");
  assert.equal((await get(ANA, COOKIE_A)).followUp, null);
  assert.equal(await answer(LUIS, COOKIE_B, uid(201), "no_response"), 200); assert.equal((await get(LUIS, null)).followUp, null);
  assert.equal(await answer(null, COOKIE_C, uid(301), "hired"), 200); await same("hired");
  const kept = copy("contact_followup_rows").map(JSON.parse);
  assert.ok(kept.filter((r) => !["contacted", "hire_intent"].includes(r.status)).every((r) => r.professional_name === null && r.service_name === null));
});

test("a new contact does not wait for the copy, and is there right after", async () => {
  await on(); person(null);
  const r = await app.record.POST(request("contact/follow-up/record", COOKIE_C, "POST", { professionalId: PRO3, method: "phone" }));
  assert.equal(r.status, 200); assert.equal(globalThis.__later.length, 1);
  await Promise.all(globalThis.__later); await same();
  assert.ok(copy("contact_followup_rows").some((x) => x.includes(PRO3) && x.includes('"phone"')));
});

test("a closed account and a missing second factor read and answer nothing", async () => {
  await on();
  assert.equal((await get(ADMIN, COOKIE_A)).status, 403);
  assert.equal((await get({ id: ANA, totp: true }, COOKIE_A)).status, 403); assert.equal((await mine({ id: ANA, totp: true })).status, 403);
  assert.equal((await get({ id: ANA, totp: true, aal: "aal2" }, COOKIE_A)).followUp.id, uid(101));
  await pg.exec(`update profiles set is_disabled=true where id='${ANA}'`);
  const before = await source("contact_followup_rows");
  assert.equal((await get(ANA, COOKIE_C)).status, 401); assert.equal((await mine(ANA)).status, 401);
  assert.equal(await answer(ANA, COOKIE_A, uid(101), "not_hired"), 401);
  assert.deepEqual(await source("contact_followup_rows"), before);
});

test("an account that is deleted leaves the copy, and so does whoever was contacted", async () => {
  await on();
  await pg.exec(`reset role;delete from professionals where id='${PRO2}';delete from profiles where id='${ANA}';set role service_role`);
  await app.refreshAreas();
  const left = JSON.stringify(copy("contact_followup_rows")); assert.ok(!left.includes(ANA) && !left.includes(PRO2)); await same();
  assert.match(read("src/lib/account-deletion/process.ts"), /await refreshAreas\(\)/);
});

test("off, D1 is not touched; and when the copy is old, or 832 or 0020 are missing, the database answers the same", async () => {
  const before = await get(ANA, COOKIE_A), list = await mine(ANA);
  assert.equal(globalThis.__d1.reads, 0);
  await on(); globalThis.__d1.sql.exec("update copy_state set v='1' where area='seguimientos' and k='fresh_at'");
  assert.deepEqual(await get(ANA, COOKIE_A), before); assert.deepEqual(await mine(ANA), list); assert.ok(asked.includes(T));
  for (const [dir, files] of [[base.after, ["0001_areas"]], [base.before, undefined]]) {
    await start(dir, files); SWITCHES.forEach((k) => { process.env[k] = "1"; });
    assert.equal((await get(ANA, COOKIE_A)).followUp.id, uid(101)); assert.equal((await get(null, COOKIE_C)).followUp.id, uid(301));
    assert.equal(await answer(ANA, COOKIE_A, uid(101), "not_hired"), 200);
    assert.equal((await get(ANA, COOKIE_A)).followUp.id, uid(102));
  }
});

test("only a change that is shown is noted, and nothing while the area is off", async () => {
  const notes = async () => Number((await many("select count(*) n from area_sync_log where area='seguimientos'"))[0].n);
  await pg.exec(`update ${T} set status='dismissed' where id='${uid(302)}'`); assert.equal(await notes(), 0);
  await on(); const before = await notes();
  await pg.exec(`update ${T} set updated_at=now(),responded_at=now()`); assert.equal(await notes(), before);
  await pg.exec(`update ${T} set follow_up_at=now() where id='${uid(101)}'`); assert.equal(await notes(), before + 1);
  await minute(); await same();
});

test("the browser roles cannot read the view, and undoing 832 leaves the question working", async () => {
  await pg.exec("reset role");
  for (const role of ["anon", "authenticated"]) assert.equal((await many(`select has_table_privilege('${role}','contact_followup_rows','select') p`))[0].p, false);
  await pg.exec(read("docs/infra/rollback/832_contact_followup_copies.sql"));
  assert.equal(Number((await many("select (select count(*) from pg_trigger where tgname like 'area_sync_followup%')+(select count(*) from area_sync_tables where area='seguimientos')+(select count(*) from pg_views where viewname='contact_followup_rows') n"))[0].n), 0);
  await pg.exec("set role service_role");
  assert.equal(await answer(ANA, COOKIE_A, uid(101), "not_hired"), 200); assert.equal((await get(ANA, COOKIE_A)).followUp.id, uid(102));
});

test("the switches travel in the deploy, every write of a route also copies, and what decides a write asks the database", () => {
  const workflow = read(".github/workflows/cloudflare-compatibility.yml");
  for (const k of SWITCHES) assert.ok(workflow.includes(`${k}: \${{ vars.${k} }}`));
  assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"FOLLOWUPS"/);
  for (const [f, n] of [["contact/follow-up", 7], ["reviews", 1]]) assert.equal((read(`src/app/api/${f}/route.ts`).match(/(writeArea|refreshAreas)\("seguimientos"/g) ?? []).length, n, f);
  assert.match(read("src/lib/reviews/contar-resena.ts"), /writeArea\("seguimientos"/);
  for (const f of ["contact/follow-up/record", "contact/whatsapp-link"]) assert.match(read(`src/app/api/${f}/route.ts`), /await registrarContacto\(/, f);
  assert.match(read("src/lib/contact/seguimientos-escritura.ts"), /refreshAreas\("seguimientos"\)/);
  for (const f of ["src/lib/contact/no-response-server.ts", "src/app/api/reviews/route.ts"]) assert.ok(!read(f).includes("seguimientos-copia"), f);
});
