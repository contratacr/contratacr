// Run: node --test tests/direct-chat/visitas-en-grupo.test.mjs      (COUNT=1 prints what each visit asks of Supabase)
// Visits that D1 receives first and Supabase receives in groups (docs/infra/visitas-en-grupo.md): the functions of 580, 599, 821 and 924 and the rules of the events (135, 241, 242, 246, 251,
// 841) as shipped on an in-memory Postgres (PGlite), the real D1 tables on SQLite, the real routes and the real sender. Never a hosted database.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { HOST, bundler, client, d1, migration, read, uid } from "./_d1-primero.mjs";

const [ANA, LUIS, OWNER, ADMIN] = [1, 2, 3, 4].map(uid), SODA = uid(11), OCULTO = uid(12), CARRO = uid(21), PRO = uid(50), MIN = 60_000, DAY = 86_400_000;
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", DIR_VISITOR_PEPPER: "pepper" });
const logs = []; console.error = console.warn = console.log = (...a) => { logs.push(a.join(" ")); };
const crDay = (ms = Date.now()) => new Date(ms - 6 * 3_600_000).toISOString().slice(0, 10);
const app = await bundler({
  "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:globalThis.__env,ctx:globalThis.__ctx});",
  "@/lib/supabase/get-user": "export const safeGetUser=async()=>globalThis.__user;export const knownPerson=safeGetUser;",
  "@/lib/privacy/measurement-request": "export const requestStatisticsAllowed=()=>true;",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;", "@/lib/session/cookie": "export const headerHasSessionCookie=()=>!!globalThis.__user;",
  "@/lib/directory/feature-flags": "export const DIR_ENABLED=true,DIRECTORY_LISTINGS_ENABLED=true;", "@/lib/directory/listing-bot": "export const isBotView=()=>false;",
  "@/lib/pro/route-common": "export const proSameOrigin=()=>true;export const proBoundedJson=async(r)=>r.json();",
  "@/lib/directory/public-route": `import{createHash}from"node:crypto";export const dirEnabledOnly=()=>null,dirPepper=()=>"pepper",dirDeviceId=async()=>globalThis.__device;
    export const hmacHex=async(_,v)=>createHash("sha256").update(v).digest("hex"),dirOk=(d)=>Response.json(d),dirFail=(s,r)=>Response.json({reason:r},{status:s}),dirDbError=()=>Response.json({},{status:500});`,
  "react/jsx-runtime": "export const jsx=()=>null,jsxs=jsx,Fragment=null;", react: "export const createContext=()=>({}),useContext=()=>null,useLayoutEffect=()=>{},useSyncExternalStore=()=>null;",
})(`export * from './src/lib/counters/visit-queue';export {forgetWaitingVisits} from './src/lib/counters/server';export {drainEvents} from './src/lib/data-d1/event-queue';
 export {POST as ficha} from './src/app/api/lugar/[slug]/actividad/route';export {POST as anuncio} from './src/app/api/anuncios/[code]/vista/route';export {POST as evento} from './src/app/api/analytics/interaction/route';`);
const { NextRequest } = await import("next/server.js");

const m580 = migration("580"), m599 = migration("599"), create = (sql, name) => sql.match(new RegExp(`create table if not exists public\\.${name}\\([\\s\\S]*?\\n\\);`))[0];
const cut = (sql, from, to) => { const a = sql.indexOf(from), b = sql.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return sql.slice(a, b + to.length); };
const base = await (async () => {
  const pg = new PGlite();
  await pg.exec(`set check_function_bodies=off;create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create table profiles(id uuid primary key,role text default 'client',full_name text);create table professionals(id uuid primary key,profile_id uuid references profiles(id) on delete cascade);
   create table projects(id uuid primary key,client_id uuid);create table job_posts(id uuid primary key,employer_id uuid);create table professional_offers(id uuid primary key,professional_id uuid);
   create table app_usage_events(viewer_user_id uuid,session_id uuid,visitor_hash text);create table app_registration_sources(user_id uuid);create table growth_conversion_events(actor_hash text,payload jsonb);
   create table dir_places(id uuid primary key,slug text unique,status text);create table dir_place_managers(place_id uuid,user_id uuid,status text);
   create table dir_listings(id uuid primary key,public_code text unique,status text,moderation_status text,expires_at timestamptz,seller_profile_id uuid);
   ${["dir_place_activity_daily", "dir_place_activity_seen"].map((t) => create(m580, t)).join("")}${["dir_listing_activity_daily", "dir_listing_activity_seen"].map((t) => create(m599, t)).join("")}`);
  await pg.exec(migration("821")); await pg.exec(migration("135"));
  await pg.exec(cut(migration("242"), "alter table public.interaction_events drop constraint", "\n));"));
  await pg.exec(cut(migration("241"), "create table if not exists public.excluded_admin_analytics", "for each row execute function public.exclude_promoted_admin_analytics();"));
  await pg.exec(migration("246")); await pg.exec(migration("249")); await pg.exec(migration("251").slice(0, migration("251").indexOf("execute function public.skip_admin_analytics();") + 46));
  await pg.exec("grant all on all tables in schema public to service_role;"); await pg.exec(migration("841")); await pg.exec(migration("924"));
  await pg.exec(`insert into profiles(id,role) values('${ANA}','client'),('${LUIS}','client'),('${OWNER}','provider'),('${ADMIN}','admin');insert into professionals values('${PRO}','${OWNER}');
   insert into dir_places values('${SODA}','soda-ana','published'),('${OCULTO}','oculto','draft');insert into dir_place_managers values('${SODA}','${OWNER}','active'),('${SODA}','${LUIS}','removed');
   insert into dir_listings values('${CARRO}','abc234','published','clear',null,'${OWNER}');`);
  const dump = await pg.dumpDataDir("none"); await pg.close(); return dump;
})();

let s, objects;
const many = async (sql, args) => (await s.pg.query(sql, args)).rows, q = (text, ...a) => s.d1.sql.prepare(text).all(...a).map((r) => ({ ...r })), set = (k, v) => s.d1.sql.prepare("update visit_state set v=? where k=?").run(String(v), k);
const state = (k) => q("select v from visit_state where k=?", k)[0]?.v, waiting = () => q("select count(*) n from visit_queue")[0].n;
beforeEach(async () => {
  await s?.pg.close(); s = { pg: new PGlite({ loadDataDir: base }), asked: [], groups: [], after: [] }; await s.pg.waitReady; logs.length = 0;
  for (const k of ["VISITS_D1_WRITE", "COUNTERS_DO_WRITE", "USAGE_EVENTS_D1_WRITE"]) delete process.env[k];
  s.d1 = d1(["0001_areas", "0012_visit_counters", "0028_event_queue", "0067_visit_queue"]); objects = new Map();
  const ns = { idFromName: (n) => n, get: (n) => ({ count: async (day, metric, visitor) => { if (s.objectsDown) throw new Error("down"); const seen = objects.get(n) ?? new Set(); objects.set(n, seen); const k = `${day}|${metric}|`; const counted = !seen.has(k + visitor); seen.add(k + visitor); return { counted, total: [...seen].filter((x) => x.startsWith(k)).length }; } }) };
  s.ns = ns; Object.assign(globalThis, { __d1: s.d1, __db: client(s, "server"), __user: null, __device: "one", __session: () => ({}), __env: { DATOS_D1: s.d1, COUNTERS: ns }, __ctx: { waitUntil: (p) => { s.after.push(p); } } });
});
after(() => s.pg.close());
/** Supabase over HTTP, as the cron calls it. `s.reply`: the answer is lost after it was saved. */
const rpc = async (name, args) => {
  s.groups.push([name, (args.p_visits ?? args.p_interactions).length, args.p_write]); if (s.down) throw new Error(`${name} 503`);
  const keys = Object.keys(args); let r;
  try { r = await s.pg.transaction(async (tx) => { await tx.exec("set local role service_role"); return (await tx.query(`select ${name}(${keys.map((k, i) => `${k}=>$${i + 1}`)}) r`, keys.map((k) => (typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k])))).rows[0].r; }); }
  catch (e) { throw new Error(`${name} ${e.code === "42883" ? 404 : 500} ${e.message}`); }
  if (s.reply) { s.reply = false; throw new Error("timeout"); }
  return r;
};
const cron = (later = 0) => app.drainVisits(s.d1, rpc, HOST, process.env, process.env.COUNTERS_DO_WRITE === "1" ? s.ns : null, () => Date.now() + later);
const encender = async (mode = "on") => { process.env.VISITS_D1_WRITE = "1"; await cron(); assert.equal(state("ready"), "1"); set("mode", mode); s.groups.length = 0; s.asked.length = 0; };
const as = (id, open = true) => { globalThis.__user = id && { id, ...(open ? { open: true } : {}) }; };
const ve = async (slug = "soda-ana", metric = "view", device = "one") => { globalThis.__device = device; const r = await app.ficha(new Request("https://site.test/x", { method: "POST", body: JSON.stringify({ metric }) }), { params: Promise.resolve({ slug }) }); await Promise.all(s.after); return { status: r.status, ...(await r.json()) }; };
const mira = async (code = "abc234", device = "one") => { globalThis.__device = device; const r = await app.anuncio(new Request("https://site.test/x", { method: "POST" }), { params: Promise.resolve({ code }) }); await Promise.all(s.after); return r.json(); };
const daily = async () => [...await many("select place_id::text id,day::text \"day\",metric,count from dir_place_activity_daily order by 1,2,3"), ...await many("select listing_id::text id,day::text \"day\",metric,count from dir_listing_activity_daily order by 1,2,3")];
const seen = async () => [...await many("select place_id::text id,day::text \"day\",metric,visitor_hash from dir_place_activity_seen order by 1,2,3,4"), ...await many("select listing_id::text id,day::text \"day\",metric,visitor_hash from dir_listing_activity_seen order by 1,2,3,4")];
const records = () => s.asked.filter((a) => /activity_record/.test(a)).length;
/** The same day of many people: guests, the business itself, somebody who no longer manages it, what is not public, repeated. */
const unDia = async () => {
  for (const [who, f] of [[null, () => ve()], [null, () => ve()], [null, () => ve("soda-ana", "whatsapp")], [null, () => ve("soda-ana", "view", "two")], [OWNER, () => ve("soda-ana", "view", "three")], [LUIS, () => ve("soda-ana", "view", "four")],
    [null, () => ve("oculto")], [null, () => ve("no-existe")], [null, () => mira()], [null, () => mira()], [OWNER, () => mira("abc234", "three")], [ANA, () => mira("abc234", "five")], [null, () => mira("zzz999")]]) { as(who); await f(); }
};

test("off, without D1, with 924 missing or with the queue of another database, it counts as always", async () => {
  await unDia(); const today = [await daily(), await seen()]; assert.equal(records(), 13); assert.equal(waiting(), 0);
  for (const caso of ["mode", "ready", "source", "d1", "variable"]) {
    await s.pg.exec("delete from dir_place_activity_daily;delete from dir_place_activity_seen;delete from dir_listing_activity_daily;delete from dir_listing_activity_seen"); await encender();
    if (caso === "mode") set("mode", "off"); if (caso === "ready") set("ready", "0"); if (caso === "source") set("source", "other.test"); if (caso === "d1") s.d1.down = true; if (caso === "variable") process.env.VISITS_D1_WRITE = "0";
    await unDia(); assert.equal(records(), 13, caso); assert.deepEqual([await daily(), await seen()], today, caso); s.d1.down = false; set("source", HOST); assert.equal(waiting(), 0, caso);
  }
});

test("on, Supabase ends with the same rows, in one call after ten minutes, and the objects and the summary too", async () => {
  process.env.COUNTERS_DO_WRITE = "1"; await unDia(); const today = [await daily(), await seen(), [...objects].map(([k, v]) => [k, [...v].sort()]).sort(), q("select * from activity_daily order by 1,2,3,4")]; assert.ok(today[0].length >= 3 && today[2].length === 2);
  await s.pg.exec("delete from dir_place_activity_daily;delete from dir_place_activity_seen;delete from dir_listing_activity_daily;delete from dir_listing_activity_seen"); s.d1.sql.exec("delete from activity_daily"); objects.clear();
  await encender(); await unDia(); assert.equal(records(), 0); assert.equal(waiting(), 11, "the repeated ones are one"); assert.deepEqual(await daily(), []);
  assert.equal(await cron(), 0); assert.equal(await cron(9 * MIN), 0); assert.deepEqual(s.groups, [], "it waits for others, asking only D1");
  assert.equal(await cron(10 * MIN + 1000), 11); assert.deepEqual(s.groups, [["visits_apply", 11, true]]); assert.equal(waiting(), 0); assert.equal(state("lease"), "0");
  assert.deepEqual([await daily(), await seen(), [...objects].map(([k, v]) => [k, [...v].sort()]).sort(), q("select * from activity_daily order by 1,2,3,4")], today);
  await cron(20 * MIN); assert.equal(s.groups.length, 1, "nothing waits: nothing is asked");
});

test("many at once go without waiting, in groups", async () => {
  await encender(); for (let i = 0; i < 450; i++) await app.enqueueVisit(s.d1, HOST, { kind: "lugar", item: "soda-ana", metric: "view", visitor: createHash("sha256").update(String(i)).digest("hex"), actor: null, day: crDay() });
  assert.equal(await cron(), 450); assert.deepEqual(s.groups.map((g) => g[1]), [200, 200, 50]); assert.equal((await daily())[0].count, 450);
});

test("nothing counts twice: a lost answer, both ways, two crons, another day", async () => {
  await encender(); await ve(); s.reply = true; await cron(11 * MIN); assert.deepEqual([(await daily())[0].count, waiting()], [1, 1]);
  await cron(11 * MIN); assert.equal(s.groups.length, 1, "it may still be on its way"); await cron(12 * MIN); assert.deepEqual([(await daily())[0].count, waiting()], [1, 0]);
  // D1 has it and did not say so: it goes both ways.
  const prepare = s.d1.prepare; s.d1.prepare = (t) => { const x = prepare(t); return /^insert into visit_queue/.test(t) ? { bind: (...v) => ({ run: async () => { await x.bind(...v).run(); throw new Error("late"); } }) } : x; };
  await ve("soda-ana", "call"); s.d1.prepare = prepare; assert.deepEqual([records(), waiting()], [1, 1]); await cron(11 * MIN); assert.equal((await daily()).find((r) => r.metric === "call").count, 1);
  await ve("soda-ana", "menu"); await Promise.all([cron(11 * MIN), cron(11 * MIN)]); await cron(12 * MIN); assert.equal((await daily()).find((r) => r.metric === "menu").count, 1);
  await ve(); await cron(11 * MIN); assert.equal((await daily()).find((r) => r.metric === "view").count, 1, "the same device, the same day");
});

test("nothing is lost: Supabase down for hours, an object down; and it counts on the day of the visit", async () => {
  process.env.COUNTERS_DO_WRITE = "1"; await encender(); await ve(); s.down = true; await cron(11 * MIN); assert.equal(waiting(), 1); await cron(2 * 60 * MIN); assert.ok(logs.some((l) => /more than an hour/.test(l)));
  s.d1.sql.exec(`update visit_queue set day='${crDay(Date.now() - DAY)}'`); s.down = false; s.objectsDown = true; await cron(3 * 60 * MIN); assert.equal(waiting(), 0);
  assert.deepEqual(await daily(), [{ id: SODA, day: crDay(Date.now() - DAY), metric: "view", count: 1 }]); assert.ok(logs.some((l) => /not counted 1/.test(l)));
  const de = (day) => rpc("visits_apply", { p_visits: [{ k: "k", kind: "lugar", item: "soda-ana", metric: "view", visitor: "a".repeat(64), actor: null, day }], p_until: new Date(Date.now() + 9000).toISOString(), p_write: true });
  for (const [n, entra] of [[3, 1], [4, 0], [-1, 0]]) assert.equal((await de(crDay(Date.now() - n * DAY))).visits.length, entra, `${n} days`);
});

test("going back: without a deployment, and with the variable, what waits leaves in the next minute", async () => {
  for (const how of ["mode", "variable"]) {
    await encender(); await ve("soda-ana", how === "mode" ? "view" : "call"); if (how === "mode") set("mode", "off"); else process.env.VISITS_D1_WRITE = "0";
    await ve("soda-ana", "website", how); assert.equal(records(), 1); assert.equal(await cron(), 1, how); assert.equal(waiting(), 0);
  }
  assert.equal(state("ready"), "0"); set("source", "other.test"); s.d1.sql.exec("insert into visit_queue values('x',1,'lugar','soda-ana','view','v',null,'2026-01-01',null)"); await cron(); assert.equal(waiting(), 1, "never to another database");
});

test("compare: Supabase counts as always, D1 only checks, and what does not agree is counted", async () => {
  await encender("compare"); await unDia(); assert.equal(records(), 13); const antes = [await daily(), await seen()]; await cron(11 * MIN); assert.deepEqual([await daily(), await seen()], antes);
  assert.deepEqual(s.groups.map((g) => g[2]), [false]); assert.deepEqual([state("same"), state("other"), state("gone"), waiting()], ["11", "0", "0", 0]);
  as(null); await ve("soda-ana", "view", "six"); await ve("soda-ana", "menu", "six"); await ve("oculto", "view", "six"); await s.pg.exec(`delete from dir_place_activity_seen where metric='menu';update dir_places set status='published' where slug='oculto'`); await mira("abc234", "six"); await s.pg.exec("update dir_listings set status='sold'");
  await cron(11 * MIN); assert.deepEqual([state("same"), state("other"), state("gone")], ["12", "2", "1"]);
  // From comparing to on, what was noted to compare is not counted again.
  await ve("soda-ana", "call", "seven"); set("mode", "on"); await ve("soda-ana", "website", "seven"); await cron(11 * MIN); assert.deepEqual(s.groups.slice(-2).map((g) => g[2]), [true, false]); assert.deepEqual((await daily()).filter((r) => ["call", "website"].includes(r.metric)).map((r) => r.count), [1, 1]);
});

test("an account that is deleted leaves nothing waiting, and what is stored is only what is needed", async () => {
  await encender(); as(ANA); await ve(); as(LUIS); await ve("soda-ana", "call"); await app.forgetWaitingVisits(ANA.toUpperCase()); assert.deepEqual(q("select actor,metric from visit_queue"), [{ actor: LUIS, metric: "call" }]);
  assert.deepEqual(Object.keys(q("select * from visit_queue")[0]), ["k", "at", "kind", "item", "metric", "visitor", "actor", "day", "known"]); assert.ok(!JSON.stringify(q("select * from visit_queue")).includes("one"), "never the device itself");
  assert.equal(read("src/lib/account-deletion/process.ts").match(/forgetWaitingVisits\(request\.user_id\)/g).length, 2);
});

test("only the server can call 924; it refuses what is late, too much or badly made, and one bad visit does not hold back the rest", async () => {
  const f = "public.visits_apply(jsonb,timestamptz,boolean)"; for (const [r, puede] of [["anon", false], ["authenticated", false], ["service_role", true]]) assert.equal((await many(`select has_function_privilege('${r}','${f}','execute') p`))[0].p, puede, r);
  assert.deepEqual((await many(`select prosecdef d,proconfig c from pg_proc where oid='${f}'::regprocedure`))[0], { d: false, c: ["search_path=public, pg_temp"] });
  const v = (o = {}) => ({ k: "k", kind: "lugar", item: "soda-ana", metric: "view", visitor: "a".repeat(64), actor: null, day: crDay(), ...o }), pide = (p_visits, at = 9000) => rpc("visits_apply", { p_visits, p_until: new Date(Date.now() + at).toISOString(), p_write: true });
  await assert.rejects(pide([v()], -1), /too late/); await assert.rejects(pide(Array(501).fill(v())), /Too many/); await assert.rejects(pide({}), /Invalid/);
  const r = await pide([v({ k: "a", day: "ayer" }), v({ k: "b", actor: "x" }), v({ k: "c", metric: "otra" }), v({ k: "d", visitor: "x" }), v({ k: "e", kind: "anuncio", item: "abc234", metric: "call" }), v({ k: "f", kind: "x" }), {}, v({ k: "bien" })]);
  assert.equal(r.received, 8); assert.deepEqual(r.visits.map((x) => x.k), ["bien"]); assert.equal((await daily()).length, 1);
  await s.pg.exec(read("docs/infra/rollback/924_visits_in_groups.sql")); assert.equal((await many("select to_regprocedure('visits_apply(jsonb,timestamptz,boolean)') p"))[0].p, null); assert.equal((await daily()).length, 1);
  process.env.VISITS_D1_WRITE = "1"; set("ready", "0"); await cron(); assert.equal(state("ready"), "0", "without 924 it does not begin"); s.d1.sql.exec(read("docs/infra/rollback/d1_0067_visit_queue.sql")); assert.deepEqual(q("select name from sqlite_master where name like 'visit%'"), []);
  logs.length = 0; assert.deepEqual(await ve("soda-ana", "call"), { status: 200, counted: true }); await cron(); assert.ok(!logs.some((l) => /left to the next run/.test(l)));
});

// ── The visit to a professional ──
const evento = async (type = "profile_view", { pro = PRO, metadata = {}, sid = "abc" } = {}) => (await app.evento(new NextRequest("https://site.test/x", { method: "POST", body: JSON.stringify({ type, professionalId: pro, source: "profile", metadata }), headers: { "content-type": "application/json", cookie: `cc_analytics_sid=${sid}` } }))).status;
const eventos = async () => many("select event_type,viewer_user_id v,professional_id p,visitor_hash h,source from interaction_events order by event_type,visitor_hash,viewer_user_id");
const llegan = () => app.drainEvents(s.d1, rpc, HOST, process.env, () => Date.now()), conEventos = async () => { process.env.USAGE_EVENTS_D1_WRITE = "1"; await llegan(); await encender("off"); set("profiles", "on"); s.asked.length = 0; };
const recorrido = async () => { const estados = []; for (const [who, open, type, o] of [[null, 1, "profile_view"], [ANA, 1, "profile_view"], [ANA, 0, "whatsapp_click"], [OWNER, 1, "profile_view"], [OWNER, 1, "phone_click"], [OWNER, 1, "search_performed"], [OWNER, 1, "profile_view", { metadata: { projectId: uid(99) } }], [ADMIN, 0, "profile_view"], [null, 1, "whatsapp_click"], [null, 1, "profile_view", { pro: uid(77) }]]) { as(who, open); estados.push(await evento(type, o)); } return estados; };

test("the visit to a professional: the same rows as asking first, never the own ones, the team or a profile that is not there", async () => {
  process.env.USAGE_EVENTS_D1_WRITE = "1"; await llegan(); const estados = await recorrido(); await llegan(); const today = await eventos(); assert.equal(today.length, 4); assert.equal(estados.at(-1), 404);
  await s.pg.exec("delete from interaction_events"); await conEventos(); assert.ok((await recorrido()).slice(0, -1).every((x) => x === 204)); await llegan(); assert.deepEqual(await eventos(), today);
});
test("without a session, or with one that D1 confirmed, Supabase is not asked; anything else, as always", async () => {
  await conEventos(); await evento(); as(ANA); await evento("phone_click"); assert.deepEqual(s.asked, []); assert.equal(q("select count(*) n from event_queue")[0].n, 2);
  as(ANA, false); await evento(); assert.deepEqual(s.asked, ["server:profiles", "server:professionals"]); s.asked.length = 0; as(null);
  for (const caso of ["profiles", "variable", "table"]) { if (caso === "profiles") set("profiles", "off"); if (caso === "variable") { set("profiles", "on"); process.env.VISITS_D1_WRITE = "0"; } if (caso === "table") { process.env.VISITS_D1_WRITE = "1"; s.d1.sql.exec("drop table visit_state"); } await evento(); assert.deepEqual(s.asked, ["server:professionals"], caso); s.asked.length = 0; }
  // D1 has it and did not say so: with its identifier, it is one.
  await llegan(); s.d1.sql.exec(read("docs/infra/rollback/d1_0067_visit_queue.sql")); s.d1.sql.exec(read("cloudflare/d1/datos/migrations/0067_visit_queue.sql")); set("profiles", "on"); const antes = (await eventos()).length, prepare = s.d1.prepare;
  s.d1.prepare = (t) => { const x = prepare(t); return /^insert into event_queue/.test(t) ? { bind: (...v) => ({ run: async () => { await x.bind(...v).run(); throw new Error("late"); } }) } : x; }; await evento("profile_view", { sid: "late" }); s.d1.prepare = prepare; await llegan(); assert.equal((await eventos()).length, antes + 1);
});

test("the switch is in the known list, and the Worker sends them before the counters", () => {
  assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"VISITS_D1_WRITE"/); const w = read("cloudflare-worker.js"); assert.ok(w.indexOf("await runVisitQueue(env)") > 0 && w.indexOf("await runVisitQueue(env)") < w.indexOf("await runCounterSync(env)"));
});

if (process.env.COUNT) test("count", async (t) => {
  for (const modo of ["off", "on"]) { process.env.USAGE_EVENTS_D1_WRITE = "1"; await llegan(); await encender(modo); set("profiles", modo); s.asked.length = 0; as(null);
    for (let i = 0; i < 30; i++) { await ve("soda-ana", "view", `${modo}${i}`); if (i < 5) await ve("soda-ana", "whatsapp", `${modo}${i}`); } const negocio = s.asked.length; s.asked.length = 0; for (let i = 0; i < 30; i++) await evento("profile_view", { sid: `${modo}${i}` }); const pro = s.asked.length; s.groups.length = 0; await cron(11 * MIN); t.diagnostic(`${modo}: 30 visits and 5 contacts of a business ${negocio} + ${s.groups.length} group; 30 visits to a professional ${pro}`); await llegan(); }
});
