// Run: node --test tests/direct-chat/eventos-en-grupo.test.mjs
// Usage events that D1 receives first and Supabase receives in groups (docs/infra/eventos-en-grupo.md): the real rules of the tables
// (135, 241, 242, 246, 249, 251) with 841 as it would be applied on an in-memory Postgres (PGlite), the real D1 table on SQLite, and the
// two routes with the variable off and on. Never a hosted database.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test, { afterEach, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { HOST, bundler, migration, read, uid } from "./_d1-primero.mjs";

const [ANA, LUIS, OWNER, ADMIN] = [1, 2, 3, 4].map(uid), PRO = uid(50), JOB = uid(60), V = "USAGE_EVENTS_D1_WRITE";
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test" });
const logs = []; console.error = console.warn = console.log = (...a) => { logs.push(a.join(" ")); };
const app = await bundler({
  "@/lib/supabase/get-user": "export const safeGetUser=async()=>globalThis.__user;export const knownPerson=safeGetUser;",
  "@/lib/privacy/measurement-request": "export const requestStatisticsAllowed=()=>globalThis.__consent;",
  "react/jsx-runtime": "export const jsx=()=>null,jsxs=jsx,Fragment=null;", react: "export const createContext=()=>({}),useContext=()=>null,useLayoutEffect=()=>{},useSyncExternalStore=()=>null;",
  "@/lib/security/write-guard": "export const isSameOriginRequest=()=>true;",
})(`export * from './src/lib/data-d1/event-queue';export {runAreaCopySync} from './src/lib/data-d1/sync';export * from './src/lib/analytics/event-store';
 export {POST as interaction} from './src/app/api/analytics/interaction/route';export {POST as journey} from './src/app/api/analytics/journey/route';`);
const { NextRequest } = await import("next/server.js");

const base = await (async () => {
  const pg = new PGlite();
  await pg.exec(`set check_function_bodies=off;create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to service_role;
   create table profiles(id uuid primary key,role text default 'client',full_name text);create table professionals(id uuid primary key,profile_id uuid references profiles(id) on delete cascade);
   create table projects(id uuid primary key,client_id uuid);create table job_posts(id uuid primary key,employer_id uuid);create table professional_offers(id uuid primary key,professional_id uuid);
   create table app_usage_events(viewer_user_id uuid,session_id uuid,visitor_hash text);create table app_registration_sources(user_id uuid);create table growth_conversion_events(actor_hash text,payload jsonb);`);
  // 242 and 241 also touch functions of other tables: only what these two tables use.
  const cut = (sql, from, to) => { const a = sql.indexOf(from), b = sql.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return sql.slice(a, b + to.length); };
  await pg.exec(migration("135"));
  await pg.exec(cut(migration("242"), "alter table public.interaction_events drop constraint", "\n));"));
  await pg.exec(cut(migration("241"), "create table if not exists public.excluded_admin_analytics", "for each row execute function public.exclude_promoted_admin_analytics();"));
  await pg.exec(migration("246")); await pg.exec(migration("249")); await pg.exec(migration("251").slice(0, migration("251").indexOf("execute function public.skip_admin_analytics();") + 46));
  await pg.exec("grant all on all tables in schema public to service_role;");
  await pg.exec(migration("841"));
  const dump = await pg.dumpDataDir("none"); await pg.close(); return dump;
})();

let s;
const d1 = () => {
  const sql = new DatabaseSync(":memory:"); sql.exec(read("cloudflare/d1/datos/migrations/0028_event_queue.sql"));
  const prepare = (text, values = []) => ({ bind: (...v) => prepare(text, v),
    all: async () => { if (s.d1Down) throw new Error("D1 down"); return { results: sql.prepare(text).all(...values) }; },
    run: async () => { if (s.d1Down) throw new Error("D1 down"); const r = { meta: { changes: Number(sql.prepare(text).run(...values).changes) } }; if (s.d1Late) { s.d1Late = false; throw new Error("D1 answered late"); } return r; } });
  return { sql, prepare, batch: async (all) => Promise.all(all.map((x) => x.all())) };
};
/** Supabase over HTTP, as the cron calls it. `s.reply`: the answer is lost after it was saved. */
const rpc = async (name, args) => {
  s.calls.push(args); if (s.down) throw new Error(`${name} 503`);
  if (s.poison && JSON.stringify(args).includes(s.poison)) throw new Error(`${name} 400`);
  let r;
  try { r = await s.pg.transaction(async (tx) => { await tx.exec("set local role service_role"); return (await tx.query(`select ${name}($1::jsonb,$2::jsonb,$3) r`, [JSON.stringify(args.p_interactions), JSON.stringify(args.p_journeys), args.p_until])).rows[0].r; }); }
  catch (e) { throw new Error(`${name} ${/^(22|23)/.test(e.code) ? 400 : 500}`); }
  if (s.reply) { s.reply = false; throw new Error("The operation was aborted due to timeout"); }
  return r;
};
const from = (table) => {
  const where = [], q = { select: () => q, eq: (c, v) => { where.push([c, v]); return q; },
    maybeSingle: async () => ({ data: (await s.pg.query(`select * from ${table} where ${where.map(([c], i) => `${c}=$${i + 1}`).join(" and ")}`, where.map((w) => w[1]))).rows[0] ?? null, error: null }),
    insert: (row) => save(table, [row], ""), upsert: (rows, o) => { assert.equal(o.ignoreDuplicates, true); return save(table, [rows].flat(), ` on conflict(${o.onConflict}) do nothing`); } };
  return q;
};
const save = async (table, rows, tail) => {
  s.direct += 1; if (s.down) return { error: { message: "down" } };
  try { for (const r of rows) await s.pg.query(`insert into ${table}(${Object.keys(r)}) values(${Object.keys(r).map((_, i) => `$${i + 1}`)})${tail}`, Object.values(r)); return { error: null }; } catch (e) { return { error: { code: e.code, message: e.message } }; }
};
beforeEach(async () => {
  s = { pg: new PGlite({ loadDataDir: base }), calls: [], direct: 0 }; logs.length = 0; delete process.env[V];
  s.d1 = d1(); Object.assign(globalThis, { __d1: s.d1, __db: { from }, __user: null, __consent: true, __session: () => ({}) });
  await s.pg.exec(`insert into profiles(id,role) values('${ANA}','client'),('${LUIS}','client'),('${OWNER}','professional'),('${ADMIN}','admin');insert into professionals values('${PRO}','${OWNER}');insert into job_posts values('${JOB}','${PRO}');`);
});
afterEach(() => s.pg.close());
const on = () => { process.env[V] = "1"; }, cron = (clock) => app.drainEvents(s.d1, rpc, HOST, process.env, clock);
const ready = async () => { on(); await cron(); s.calls.length = 0; };
const state = (k) => s.d1.sql.prepare("select v from event_state where k=?").get(k).v, waiting = () => s.d1.sql.prepare("select count(*) n from event_queue").get().n;
const events = async (t = "interaction_events") => (await s.pg.query(`select * from ${t} order by created_at`)).rows;
const post = (route, body) => app[route](new NextRequest("https://site.test/api/x", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", cookie: "cc_analytics_sid=abc" } }));
const view = (more = {}) => post("interaction", { type: "profile_view", source: "profile", professionalId: PRO, ...more });
const step = (n) => ({ id: uid(900 + n), action: "button", target: "action", section: "home" });
const row = (n, more = {}) => ({ id: uid(n), created_at: new Date().toISOString(), event_type: "profile_view", professional_id: PRO, viewer_user_id: null, visitor_hash: "h", source: "profile", locale: "es", category_id: null, metadata: {}, ...more });

test("off, everything is saved in Supabase as before and D1 is not touched", async () => {
  assert.equal((await view()).status, 204); assert.equal((await post("journey", { events: [step(1), step(2)] })).status, 204);
  await cron();
  assert.deepEqual([(await events()).length, (await events("app_journey_events")).length, waiting(), s.direct, s.calls.length, state("ready")], [1, 2, 0, 2, 0, "0"]);
});

test("on, they wait in D1 with their time and reach Supabase in one call", async () => {
  on(); assert.equal((await view()).status, 204);
  assert.deepEqual([s.direct, waiting()], [1, 0], "until the cron has seen 841, Supabase receives them");
  await cron(); assert.equal(state("ready"), "1"); s.calls.length = 0; s.direct = 0;
  globalThis.__user = { id: ANA }; const before = Date.now();
  for (let i = 0; i < 6; i++) assert.equal((await view()).status, 204);
  assert.equal((await post("journey", { events: [step(1), step(2)] })).status, 204);
  assert.deepEqual([s.direct, waiting(), (await events()).length], [0, 7, 1]);
  await new Promise((r) => setTimeout(r, 30)); const sent = Date.now(); await cron();
  assert.deepEqual([s.calls.length, waiting(), state("lease")], [1, 0, "0"]);
  const all = (await events()).slice(1), steps = await events("app_journey_events");
  assert.deepEqual([all.length, steps.length, all[0].viewer_user_id, all[0].metadata.runtime !== undefined], [6, 2, ANA, true]);
  for (const e of [...all, ...steps]) assert.ok(+e.created_at >= before - 5 && +e.created_at < sent, "the time is that of the visit");
  await cron(); assert.equal(s.calls.length, 1, "nothing waits: nothing is asked");
});

test("nothing counts twice: a lost answer, a repeated request, a late D1", async () => {
  await ready(); await view(); await post("journey", { events: [step(1)] }); await post("journey", { events: [step(1), step(2)] });
  s.reply = true; const later = Date.now() + 60_000;
  await cron(); assert.deepEqual([(await events()).length, waiting()], [1, 3], "saved, and nobody knows yet");
  await cron(); assert.equal(s.calls.length, 1, "it may still be on its way: not sent again before its time is over");
  await cron(() => later); assert.deepEqual([(await events()).length, (await events("app_journey_events")).length, waiting()], [1, 2, 0]);
  s.d1Late = true; await view(); assert.deepEqual([s.direct, waiting(), (await events()).length], [1, 1, 2]);
  await cron(); assert.deepEqual([(await events()).length, waiting()], [2, 0]);
  await app.saveInteraction({ from }, row(700)); await app.saveInteraction({ from }, row(700)); await cron(); assert.equal((await events()).length, 3);
});

test("nothing is lost: Supabase down, D1 down, more than one run", async () => {
  await ready(); s.down = true; await view(); await cron(); assert.equal(waiting(), 1);
  await cron(() => Date.now() + 2 * 3_600_000); assert.ok(logs.some((l) => /more than an hour/.test(l)));
  s.down = false; await cron(() => Date.now() + 3 * 3_600_000); assert.deepEqual([(await events()).length, waiting()], [1, 0]);
  s.d1Down = true; s.direct = 0; assert.equal((await view()).status, 204); assert.deepEqual([s.direct, (await events()).length], [1, 2]);
  s.d1Down = false; s.d1.sql.exec("update event_state set v='0' where k='lease'"); s.calls.length = 0;
  for (let i = 0; i < 230; i++) await app.enqueueEvents(s.d1, HOST, "journey", null, Array.from({ length: 20 }, (_, j) => ({ event_id: uid(10_000 + i * 20 + j), created_at: new Date().toISOString(), action: "button", target: "action", section: "home", value: null, viewer_user_id: null, visitor_hash: "h", runtime: "web" })));
  await cron(); assert.deepEqual([(await events("app_journey_events")).length, waiting()], [4600, 0]);
  assert.ok(s.calls.every((c) => c.p_journeys.length <= 500) && s.calls.length === 10, String(s.calls.length));
});

test("the rules of the tables decide the same: own activity, administrators, kinds, accounts that left", async () => {
  await ready();
  const list = [row(1), row(2, { viewer_user_id: OWNER }), row(3, { viewer_user_id: ADMIN }), row(4, { viewer_user_id: uid(99) }), row(5, { professional_id: uid(98) }), row(6, { event_type: "made_up" }), row(7, { event_type: "job_view", viewer_user_id: OWNER, metadata: { jobId: JOB } }), row(8, { created_at: "2999-01-01T00:00:00Z" }), row(9, { locale: "xx" }), row(10, { viewer_user_id: ANA, metadata: { a: "ñ\"'" } })];
  for (const r of list) await app.enqueueEvents(s.d1, HOST, "interaction", r.viewer_user_id, [r]);
  await cron();
  const saved = await events(); assert.deepEqual(saved.map((r) => r.id).sort(), [1, 8, 10].map(uid)); assert.equal(waiting(), 0);
  assert.ok(saved.every((r) => +r.created_at <= Date.now() + 1000)); assert.equal(saved.find((r) => r.id === uid(10)).metadata.a, "ñ\"'");
  globalThis.__user = { id: OWNER }; await view(); globalThis.__user = { id: ADMIN }; await view(); globalThis.__consent = false; globalThis.__user = null; await view(); await post("journey", { events: [step(3)] });
  assert.equal(waiting(), 0, "nor do they enter the queue");
});

test("one that Supabase cannot read does not hold back the rest, and a general failure removes nothing", async () => {
  await ready(); for (const n of [1, 2, 3]) await app.enqueueEvents(s.d1, HOST, "interaction", null, [row(n)]);
  s.poison = uid(2); await cron(); assert.deepEqual([(await events()).map((r) => r.id).sort(), waiting()], [[uid(1), uid(3)], 0]);
  s.poison = "p_until"; for (const n of [4, 5]) await app.enqueueEvents(s.d1, HOST, "interaction", null, [row(n)]);
  await cron(); assert.equal(waiting(), 2); s.poison = null; await cron(); assert.deepEqual([(await events()).length, waiting()], [4, 0]);
  s.direct = 0; const zero = await app.saveInteraction({ from }, row(6, { metadata: { q: "a\u0000" } })); assert.ok(zero.error, "refused by Supabase, as today"); assert.deepEqual([s.direct, waiting()], [1, 0]);
});

test("a deleted account: what waits leaves, what is on its way arrives before, and nothing comes back", async () => {
  await ready(); globalThis.__user = { id: ANA }; await view(); await post("journey", { events: [step(1)] }); globalThis.__user = { id: LUIS }; await view();
  s.d1.sql.prepare("update event_state set v=? where k='lease'").run(String(Date.now() + 700));
  const begun = Date.now(); await app.forgetWaitingEvents(ANA.toUpperCase()); assert.ok(Date.now() - begun >= 600); assert.equal(waiting(), 1);
  // One saved after that: the account no longer exists.
  await app.enqueueEvents(s.d1, HOST, "interaction", ANA, [row(5, { viewer_user_id: ANA })]); await s.pg.query("delete from profiles where id=$1", [ANA]);
  await cron(); assert.deepEqual([(await events()).map((r) => r.viewer_user_id), waiting()], [[LUIS], 0]);
  s.d1Down = true; await app.forgetWaitingEvents(LUIS); assert.ok(logs.some((l) => /waiting events/.test(l)), "it does not stop the deletion");
});

test("going back: at once, by the variable or in D1, and what waits still arrives", async () => {
  await ready(); await view(); process.env[V] = "0"; await view(); assert.deepEqual([(await events()).length, waiting()], [1, 1]);
  await cron(); assert.deepEqual([(await events()).length, waiting(), state("ready")], [2, 0, "0"]);
  await ready(); s.d1.sql.exec("update event_state set v='off' where k='ready'"); s.direct = 0; await view(); await cron(); await cron();
  assert.deepEqual([s.direct, waiting(), state("ready")], [1, 0, "off"], "the cron does not switch it on again");
});

test("never two databases in one queue; without 0028 or 841, as before", async () => {
  await ready(); await view(); await app.drainEvents(s.d1, rpc, "other.supabase.co", process.env); assert.deepEqual([waiting(), s.calls.length, state("source")], [1, 0, HOST]);
  assert.equal(await app.enqueueEvents(s.d1, "other.supabase.co", "interaction", null, [row(1)]), false);
  await cron(); await s.pg.exec(read("docs/infra/rollback/841_usage_events_in_groups.sql")); s.d1 = globalThis.__d1 = d1(); s.direct = 0;
  await cron(); assert.equal(state("ready"), "0"); assert.equal((await view()).status, 204); assert.equal(s.direct, 1);
  await s.pg.exec(migration("841")); await cron(); assert.equal(state("ready"), "1");
  s.d1.sql.exec("drop table event_queue;drop table event_state"); logs.length = 0; await cron(); assert.deepEqual(logs, []); assert.equal((await view()).status, 204);
});

test("841: only the server, no lock of the copies, nothing late", async () => {
  const f = "usage_events_apply(jsonb,jsonb,timestamptz)";
  for (const [r, may] of [["anon", false], ["authenticated", false], ["service_role", true]]) assert.equal((await s.pg.query(`select has_function_privilege('${r}','public.${f}','execute') x`)).rows[0].x, may);
  assert.doesNotMatch(migration("841").replace(/^--.*$/gm, ""), /advisory|area_sync/);
  await assert.rejects(s.pg.query("select usage_events_apply('[]','[]',now()-interval '1 second')"), { code: "57014" });
  await assert.rejects(s.pg.query("select usage_events_apply('{}','[]',now()+interval '1 minute')"), { code: "22023" });
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /USAGE_EVENTS_D1_WRITE: \$\{\{ vars\.USAGE_EVENTS_D1_WRITE \}\}/);
  assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"USAGE_EVENTS_D1_WRITE"/); assert.match(read("src/lib/account-deletion/process.ts"), /forgetWaitingEvents/);
});
