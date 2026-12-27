// Run: node --test tests/direct-chat/pantallas-en-grupo.test.mjs
// Screens seen that D1 receives first and Supabase receives in groups (docs/infra/eventos-en-grupo.md, section 8): the real functions of
// 239, 241 and 244 with 852 as it would be applied on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the real route
// with the variable off and on. Never a hosted database.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test, { afterEach, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { HOST, bundler, client, d1, migration, read, uid } from "./_d1-primero.mjs";

const [ANA, LUIS, ADMIN] = [1, 2, 3].map(uid), E = "USAGE_EVENTS_D1_WRITE", V = "USAGE_SCREENS_D1_WRITE", SID = "abc";
const VISITOR = createHash("sha256").update(SID).digest("hex");
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}` });
const logs = []; console.error = console.warn = console.log = (...a) => { logs.push(a.join(" ")); };
const app = await bundler({
  "@/lib/supabase/get-user": "export const safeGetUser=async()=>globalThis.__user;export const knownPerson=safeGetUser;",
  "@/lib/privacy/measurement-request": "export const requestStatisticsAllowed=()=>globalThis.__consent;",
})("export * from './src/lib/data-d1/event-queue';export * from './src/lib/analytics/event-store';export {POST as usage} from './src/app/api/analytics/usage/route';");
const { NextRequest } = await import("next/server.js");

const base = await (async () => {
  const pg = new PGlite();
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to service_role;
   create table profiles(id uuid primary key,role text default 'client',full_name text,created_at timestamptz default now());
   create table interaction_events(viewer_user_id uuid,event_type text,metadata jsonb,created_at timestamptz default now());
   create table growth_conversion_events(actor_hash text,action text,attribution jsonb,payload jsonb,is_baseline boolean default false,created_at timestamptz default now());`);
  for (const n of ["239", "241", "244"]) await pg.exec(migration(n));
  await pg.exec("grant all on all tables in schema public to service_role;grant execute on all functions in schema public to service_role;"); await pg.exec(migration("852"));
  const dump = await pg.dumpDataDir("none"); await pg.close(); return dump;
})();

let s, db;
beforeEach(async () => {
  s = { pg: new PGlite({ loadDataDir: base }), asked: [], groups: [] }; logs.length = 0; process.env[E] = "0"; delete process.env[V];
  db = client(s, "server"); s.d1 = d1(["0001_areas", "0028_event_queue", "0036_screen_queue"]);
  Object.assign(globalThis, { __d1: s.d1, __db: db, __user: null, __consent: true, __session: () => ({}), __ctx: { waitUntil: (p) => { (s.after ??= []).push(p); } } });
  await s.pg.exec(`insert into profiles(id,role) values('${ANA}','client'),('${LUIS}','client'),('${ADMIN}','admin')`);
});
afterEach(() => s.pg.close());
/** Supabase over HTTP, as the cron calls it. `s.reply`: the answer is lost after it was saved. */
const rpc = async (name, args) => {
  if (name === "usage_events_apply") return { received: args.p_interactions.length + args.p_journeys.length };
  s.groups.push(args.p_screens.length); await s.before?.();
  if (s.down) throw new Error(`${name} 503`);
  if (s.poison && JSON.stringify(args).includes(s.poison)) throw new Error(`${name} 400`);
  let r;
  try { r = await s.pg.transaction(async (tx) => { await tx.exec("set local role service_role"); return (await tx.query(`select ${name}($1::jsonb,$2) r`, [JSON.stringify(args.p_screens), args.p_until])).rows[0].r; }); }
  catch (e) { throw new Error(`${name} ${/^(22|23)/.test(e.code) ? 400 : e.code === "42883" ? 404 : 500}`); }
  if (s.reply) { s.reply = false; throw new Error("The operation was aborted due to timeout"); }
  return r;
};
const cron = (clock) => app.drainEvents(s.d1, rpc, HOST, process.env, clock);
const ready = async () => { process.env[E] = process.env[V] = "1"; await cron(); assert.equal(state("screens"), "1"); s.groups.length = 0; s.asked.length = 0; };
const state = (k) => s.d1.sql.prepare("select v from event_state where k=?").get(k)?.v, waiting = () => s.d1.sql.prepare("select count(*) n from screen_queue").get().n;
const events = async () => (await s.pg.query("select event_key,event_type,runtime,session_id,visitor_hash,viewer_user_id,path,tab,created_at from app_usage_events order by event_key")).rows;
const sources = async () => (await s.pg.query("select user_id,runtime,captured_at from app_registration_sources order by user_id")).rows;
const see = (screen, { user = null, session = 100, path = "/", first, open, ios, ...more } = {}) => {
  globalThis.__user = user && { id: user, ...(open ? { open: true } : {}) };
  return app.usage(new NextRequest("https://site.test/api/analytics/usage", { method: "POST", body: JSON.stringify({ session: uid(session), screen: uid(screen), path, ...(first ? { firstUse: true } : {}), ...more }), headers: { "content-type": "application/json", cookie: `cc_analytics_sid=${SID}${ios ? "; ccr_platform=native" : ""}` } }));
};
const rpcs = () => s.asked.filter((a) => /^(record_app_usage|exclude_admin_analytics)$/.test(a)), roles = () => s.asked.filter((a) => a === "server:profiles").length;
const screen = (n, more = {}) => ({ visitor: "v", user: null, session: uid(100), screen: uid(n), runtime: "web_mobile", path: "/", tab: null, first: false, at: new Date().toISOString(), ...more });

/** A visit from the first screen as a guest to signing in, another account, and a repeated request. */
const visit = async () => {
  for (const [n, o] of [[1, {}], [2, { path: "/profesionales", tab: "a" }], [3, { user: ANA, path: "/dashboard/profesional" }], [3, { user: ANA, path: "/dashboard/profesional" }], [4, { user: ANA, first: true, ios: true }], [5, { user: LUIS, session: 200 }]]) {
    assert.equal((await see(n, o)).status, 204);
    for (const t = Date.now(); Date.now() === t;) await new Promise((r) => setTimeout(r, 1)); // the queue is in order of the millisecond: nobody sees two screens in the same one
  }
};
const bare = (rows) => rows.map(({ created_at: _c, captured_at: _d, ...r }) => { void _c; void _d; return r; });

test("off, every screen is saved in Supabase as before and D1 is not touched", async () => {
  for (const [e, v] of [["0", undefined], ["1", undefined], ["0", "1"], ["1", "0"]]) {
    process.env[E] = e; if (v === undefined) delete process.env[V]; else process.env[V] = v;
    s.asked.length = 0; await visit(); await cron();
    assert.deepEqual([rpcs().length, waiting(), state("screens"), s.groups.length, roles()], [6, 0, "0", 0, 4], `${e} ${v}`);
  }
});

test("on, Supabase ends with exactly the same rows, with the hour of the visit, in one call", async () => {
  await visit(); const today = [bare(await events()), bare(await sources())]; assert.ok(today[0].length > 8 && today[1].length === 2);
  await s.pg.exec("delete from app_usage_events;delete from app_registration_sources"); await ready();
  const before = Date.now(); await visit();
  assert.deepEqual([rpcs().length, waiting(), (await events()).length], [0, 6, 0]);
  await new Promise((r) => setTimeout(r, 40)); const sent = Date.now(); await cron();
  assert.deepEqual([s.groups, waiting(), state("lease")], [[6], 0, "0"]);
  assert.deepEqual([bare(await events()), bare(await sources())], today);
  for (const r of [...await events(), ...await sources()]) { const at = +(r.created_at ?? r.captured_at); assert.ok(at >= before - 5 && at < sent, `${r.event_key}`); }
  await cron(); assert.equal(s.groups.length, 1, "nothing waits: nothing is asked");
});

test("an account that D1 has just confirmed is not asked for its role; any other is, and off always", async () => {
  await see(1, { user: ANA, open: true }); assert.equal(roles(), 1, "off");
  await ready(); await see(2, { user: ANA, open: true }); assert.deepEqual([roles(), rpcs().length, waiting()], [0, 0, 1]);
  await see(3, { user: ANA }); assert.equal(roles(), 1);
  process.env[E] = "0"; await see(4, { user: ANA, open: true }); assert.equal(roles(), 2);
});

test("the hour of a row that was there does not move, and a group does not touch the others", async () => {
  await see(1, { user: ANA }); await s.pg.exec("update app_usage_events set created_at='2026-01-01T12:00Z';update app_registration_sources set captured_at='2026-01-01T12:00Z'");
  await ready(); await see(1, { user: ANA }); await see(2, { user: ANA }); await cron();
  const old = (await events()).filter((r) => r.created_at.getUTCFullYear() === 2026 && r.created_at.getUTCMonth() === 0);
  assert.deepEqual(old.map((r) => r.event_type).sort(), ["access", "screen", "session"]); assert.equal(+(await sources())[0].captured_at, Date.UTC(2026, 0, 1, 12));
});

test("nothing counts twice: a lost answer, a repeated request, a late D1, both ways", async () => {
  await ready(); await see(1); s.reply = true; await cron(); assert.deepEqual([(await events()).length, waiting()], [2, 1]);
  await cron(); assert.equal(s.groups.length, 1, "it may still be on its way"); await cron(() => Date.now() + 60_000); assert.deepEqual([(await events()).length, waiting()], [2, 0]);
  const prepare = s.d1.prepare; s.d1.prepare = (t) => { const q = prepare(t); return /^insert into screen_queue/.test(t) ? { bind: (...v) => ({ run: async () => { await q.bind(...v).run(); throw new Error("D1 answered late"); } }) } : q; };
  await see(2); s.d1.prepare = prepare; assert.deepEqual([rpcs().length, waiting()], [1, 1]); await cron(); assert.equal((await events()).filter((r) => r.event_type === "screen").length, 2);
  await Promise.all([see(9), see(9), see(9)]); await Promise.all([cron(), cron()]); await cron(() => Date.now() + 60_000); assert.deepEqual([(await events()).filter((r) => r.event_type === "screen").length, waiting()], [3, 0]);
});

test("nothing is lost: Supabase down, D1 down, many at once", async () => {
  await ready(); s.down = true; assert.equal((await see(1)).status, 204); await cron(); assert.equal(waiting(), 1);
  await cron(() => Date.now() + 2 * 3_600_000); assert.ok(logs.some((l) => /screens waiting for more than an hour/.test(l)));
  s.down = false; await cron(() => Date.now() + 3 * 3_600_000); assert.deepEqual([(await events()).length, waiting()], [2, 0]);
  s.d1.down = true; assert.equal((await see(2)).status, 204); assert.equal(rpcs().length, 1); s.d1.down = false; assert.equal((await events()).length, 3);
  s.d1.down = true; const rpcNow = db.rpc; globalThis.__db = { ...db, rpc: async () => ({ error: { message: "down" } }) }; assert.equal((await see(3)).status, 503, "both down: the browser tries again"); globalThis.__db = { ...db, rpc: rpcNow }; s.d1.down = false;
  s.d1.sql.exec("update event_state set v='0' where k='lease'"); s.groups.length = 0;
  for (let i = 0; i < 1100; i++) assert.ok(await app.enqueueScreen(s.d1, HOST, screen(10_000 + i)));
  await cron(); assert.deepEqual([s.groups, waiting()], [[500, 500, 100], 0]); assert.equal((await events()).filter((r) => r.visitor_hash === "v" && r.event_type === "screen").length, 1100);
});

test("one that is refused does not hold back the rest: in Supabase, or before it can read it", async () => {
  await ready(); for (const x of [screen(1), screen(2, { user: uid(99), session: uid(300) }), screen(3, { runtime: "made_up" }), screen(4, { session: "x" }), screen(5, { at: "2999-01-01T00:00:00Z" })]) await app.enqueueScreen(s.d1, HOST, x);
  await cron(); assert.deepEqual(s.groups, [5], "decided inside the group"); const seen = (await events()).filter((r) => r.event_type === "screen"); assert.deepEqual([seen.map((r) => r.event_key.slice(-1)), waiting()], [["1", "5"], 0]); assert.ok(seen.every((r) => +r.created_at <= Date.now() + 1000));
  for (const n of [6, 7, 8]) await app.enqueueScreen(s.d1, HOST, screen(n)); s.poison = uid(7); await cron(); assert.deepEqual([(await events()).filter((r) => r.event_type === "screen").length, waiting()], [4, 0]);
  s.poison = "visitor"; await app.enqueueScreen(s.d1, HOST, screen(9)); await cron(); assert.equal(waiting(), 1, "a general failure removes nothing"); s.poison = null; await cron(); assert.equal(waiting(), 0);
  assert.equal(await app.enqueueScreen(s.d1, HOST, screen(10, { path: "a\u0000" })), false, "a text that Supabase would refuse does not come in");
});

test("the team is not counted: what waits of that visit leaves, also what was on its way, and never what is of others", async () => {
  await ready(); await see(1); await see(2, { session: 200, user: LUIS }); await see(3, { session: 300 });
  await app.enqueueScreen(s.d1, HOST, screen(4, { user: ADMIN, session: uid(400) })); await app.enqueueScreen(s.d1, HOST, screen(5)); await see(11, { user: LUIS });
  const r = await see(6, { user: ADMIN }); assert.equal(r.headers.get("x-analytics-excluded"), "1"); assert.match(r.headers.get("set-cookie") ?? "", /ccr_admin_analytics_excluded=1/);
  assert.deepEqual([waiting(), rpcs()], [4, ["exclude_admin_analytics"]]); await Promise.all(s.after); assert.equal(rpcs().length, 1, "nobody was sending: once");
  await cron(); assert.deepEqual((await events()).filter((e) => e.event_type === "screen").map((e) => e.event_key.slice(-2)).sort(), ["02", "03", "05", "11"]);
  // Being sent at that very moment.
  await see(7, { session: 500 }); s.after = []; let answer; s.before = async () => { s.before = null; answer = await see(8, { user: ADMIN, session: 500 }); };
  await cron(); assert.equal(answer.status, 204); assert.ok((await events()).some((e) => e.event_key.endsWith("7"))); await Promise.all(s.after);
  assert.ok(!(await events()).some((e) => e.session_id === uid(500)), "it is taken out once it has arrived");
  // Given the role while something waited: Supabase decides again.
  await see(9, { user: ANA, session: 600 }); await s.pg.query("update profiles set role='admin' where id=$1", [ANA]); await cron(); assert.ok(!(await events()).some((e) => e.viewer_user_id === ANA || e.session_id === uid(600)));
  s.d1.down = true; assert.equal((await see(10, { user: ADMIN })).status, 204); assert.equal(rpcs().at(-1), "exclude_admin_analytics", "with D1 down, as always");
});

test("a deleted account: what waits leaves, and one that slips through is not saved", async () => {
  await ready(); await see(1, { user: ANA }); await see(2, { user: LUIS, session: 200 }); await app.forgetWaitingEvents(ANA.toUpperCase()); assert.equal(waiting(), 1);
  await see(3, { user: ANA }); await s.pg.query("delete from profiles where id=$1", [ANA]); await cron(); assert.deepEqual([[...new Set((await events()).map((r) => r.viewer_user_id))], waiting()], [[LUIS], 0]);
});

test("going back: at once in D1, by either variable, and what waits still arrives", async () => {
  await ready(); await see(1); s.d1.sql.exec("update event_state set v='off' where k='screens'"); await see(2); assert.deepEqual([rpcs().length, waiting()], [1, 1]);
  await cron(); await cron(); assert.deepEqual([waiting(), state("screens")], [0, "off"]); s.d1.sql.exec("update event_state set v='0' where k='screens'"); await ready();
  await see(3); process.env[V] = "0"; await see(4); assert.deepEqual([rpcs().length, waiting()], [1, 1]); await cron(); assert.deepEqual([waiting(), state("screens")], [0, "0"]);
  await ready(); await see(5); process.env[E] = "0"; await see(6); assert.equal(rpcs().length, 1); await cron(); assert.deepEqual([waiting(), state("screens"), state("ready")], [0, "0", "0"]);
  await ready(); s.d1.sql.exec("update event_state set v='off' where k='ready'"); await see(7); assert.equal(rpcs().length, 1, "the switch of the events stops both"); await cron(); assert.equal(state("screens"), "0");
  assert.equal((await events()).filter((r) => r.event_type === "screen").length, 7);
});

test("never two databases; without 0036 or 852, as before, and the events are not held back", async () => {
  await ready(); await see(1); await app.drainEvents(s.d1, rpc, "other.supabase.co", process.env); assert.deepEqual([waiting(), s.groups.length, state("screens"), state("source")], [1, 0, "0", HOST]);
  s.d1.sql.exec("update event_state set v='1' where k in('screens','ready')"); assert.equal(await app.enqueueScreen(s.d1, "other.supabase.co", screen(9)), false); await cron(); assert.equal(waiting(), 0);
  s.d1.sql.exec("update event_state set v='0' where k='screens'"); await s.pg.exec(read("docs/infra/rollback/852_screens_in_groups.sql")); await cron(); assert.equal(state("screens"), "0"); s.asked.length = 0; await see(2); assert.equal(rpcs().length, 1);
  await s.pg.exec(migration("852")); await cron(); assert.equal(state("screens"), "1");
  s.d1 = globalThis.__d1 = d1(["0001_areas", "0028_event_queue"]); logs.length = 0; s.asked.length = 0; await cron(); assert.deepEqual([state("ready"), logs.filter((l) => /left to|failed/.test(l))], ["1", []]);
  await see(3); assert.equal(rpcs().length, 1); await app.forgetWaitingEvents(ANA); assert.ok(!logs.some((l) => /waiting events/.test(l)));
});

test("852: only the server, no lock of the copies, nothing late, no change to what exists", async () => {
  const f = "usage_screens_apply(jsonb,timestamptz)", sql = migration("852").replace(/^--.*$/gm, "");
  for (const [r, may] of [["anon", false], ["authenticated", false], ["service_role", true]]) assert.equal((await s.pg.query(`select has_function_privilege('${r}','public.${f}','execute') x`)).rows[0].x, may);
  assert.doesNotMatch(sql, /advisory|area_sync|create or replace|alter /);
  await assert.rejects(s.pg.query("select usage_screens_apply('[]',now()-interval '1 second')"), { code: "57014" });
  await assert.rejects(s.pg.query("select usage_screens_apply('{}',now()+interval '1 minute')"), { code: "22023" });
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /USAGE_SCREENS_D1_WRITE: \$\{\{ vars\.USAGE_SCREENS_D1_WRITE \}\}/);
  assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"USAGE_SCREENS_D1_WRITE"/);
});
