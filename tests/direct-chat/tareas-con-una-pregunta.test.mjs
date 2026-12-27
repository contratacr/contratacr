// Run: node --test tests/direct-chat/tareas-con-una-pregunta.test.mjs (COUNT=1: also a whole day, minute by minute, for the table of the document)
// The scheduled jobs that ask once whether there is work (docs/infra/tareas-con-una-pregunta.md): the real Worker entry and the real routes, the
// real queues (167, 201, 237, 245) and notes of the copies (782, 793, 808, 813) with 847 on an in-memory Postgres, and the real D1 tables on SQLite.
// Contracts: only a clear "no" skips a job; nothing leaves later, twice or never; no failure leaves a job asleep.
import assert from "node:assert/strict";
import { SQL926, aplicar0071, enLaFuente, tablasDe } from "./_fuente.mjs";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { HOST, bundler, client, d1, migration, part, read, uid } from "./_d1-primero.mjs";

const BASE = `https://${HOST}`, SECRET = "secreto-de-prueba", ANA = uid(1), PHONE = uid(70), realNow = Date.now, realFetch = globalThis.fetch;
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "x", CRON_SECRET: SECRET, PUSH_DELIVERY_ENABLED: "true", BREVO_API_KEY: "invented", NEXT_PUBLIC_APP_URL: "https://contratacr.com",
  META_CAPI_ENABLED: "true", NEXT_PUBLIC_META_PIXEL_ID: "123", META_CAPI_ACCESS_TOKEN: "invented", META_GRAPH_API_VERSION: "v25.0", EMAIL_UNSUBSCRIBE_SECRET: "x" });
const logs = []; console.error = console.warn = console.log = (...a) => { logs.push(a.join(" ")); };
const app = await bundler({
  "./.open-next/worker.js": "export default {fetch:(r)=>globalThis.__site(r)};",
  "@/lib/push/firebase-admin": "export const getFirebaseMessaging=()=>({sendEachForMulticast:(m)=>globalThis.__phone(m)});export const verifyFirebasePushCredentials=async()=>{};export class FirebasePushReadinessError extends Error{};",
  "@/lib/privacy/marketing-consent": "export const hasMarketingConsent=async()=>true;", "@/lib/verification/documents": "export const hasVerificationDocuments=async()=>false;",
  "./revalidate-campaign": "export const queuedCampaignEligible=async()=>true,queuedActivityEligible=async()=>true;",
})(`export {default as worker} from './cloudflare-worker.js';export {resetOutageMemory} from './src/lib/outage-watch';export {noteWrite} from './src/lib/cron/written';export {AREAS} from './src/lib/data-d1/areas';
 export {POST as push} from './src/app/api/internal/push/drain/route';export {POST as email} from './src/app/api/internal/email/drain/route';export {POST as meta} from './src/app/api/internal/meta/drain/route';`);

const AREAS = ["catalogo", "eventos"], COPIES = ["PROFESSIONALS_D1_SYNC", "DIRECTORY_D1_SYNC", ...AREAS.map((a) => app.AREAS[a].sync)];
const base = await (async () => {
  const pg = new PGlite();
  await pg.exec(`set check_function_bodies=off;create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;grant usage on schema auth to public;
   create function auth.uid() returns uuid language sql as $$ select null::uuid $$;create function auth.role() returns text language sql as $$ select 'service_role' $$;
   create table profiles(id uuid primary key,email text,full_name text,avatar_url text,role text default 'client',is_disabled boolean default false,created_at timestamptz default now()-interval '90 days');
   create table professionals(id uuid primary key,profile_id uuid,business_name text,is_verified boolean,verification_status text,is_banned boolean);
   create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid not null references profiles(id) on delete cascade,type text,title text,message text,data jsonb,read boolean not null default false,created_at timestamptz default now());
   create table user_push_tokens(id uuid primary key default gen_random_uuid(),user_id uuid references profiles(id) on delete cascade,token text,platform text,device_id text,app_version text,is_active boolean default true,last_seen_at timestamptz,updated_at timestamptz,created_at timestamptz default now(),unique(user_id,platform,token));
   create table admin_campaign_sends(campana text,email text,status text,enviado_en timestamptz default now());create table email_cuota_diaria(dia date,nivel text,enviados int,primary key(dia,nivel));`);
  const { AREAS: all, TABLES, WITHDRAWN_COLUMNS } = await bundler({})("export * from './src/lib/data-d1/tables';");
  for (const area of ["catalogo", "eventos", "correo", "auditoria"]) for (const t of tablasDe(all, area)) await pg.exec(`create table ${t}(${Object.keys(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map((c) => `${c} text`)})`);
  for (const n of ["167", "201", "807", "245", "808"]) await pg.exec(migration(n));
  await pg.exec(migration("237").split("-- Seed previous")[0]);
  await pg.exec(part(migration("813"), /create function public\.area_sync_pending[\s\S]*?\nend \$\$;/));
  await pg.exec(part(migration("793"), /create table public\.prof_sync_state[\s\S]*?'2 days'\) \$\$;/) + part(migration("793"), /create function public\.prof_sync_changes[\s\S]*?\nend \$\$;/));
  await pg.exec(part(migration("782"), /create table public\.dir_sync_state[\s\S]*?to service_role;/) + part(migration("782"), /create or replace function public\.dir_sync_active[\s\S]*?'2 days'\) \$\$;/) + part(migration("782"), /create or replace function public\.dir_sync_changes[\s\S]*?\nend \$\$;/));
  // The data of a profile or a place is not what is tested here: whoever is noted has left.
  await pg.exec(`create function prof_sync_public(uuid[]) returns setof uuid language sql as $$ select null::uuid where false $$;create function prof_sync_rows(p uuid[]) returns jsonb language sql as $$ select jsonb_build_object('at',floor(extract(epoch from clock_timestamp())*1000000)::bigint,'rows','[]'::jsonb,'gone',to_jsonb(p)) $$;
   create function prof_sync_list(p_after uuid,p_limit integer) returns jsonb language sql as $$ select jsonb_build_object('at',1,'rows','[]'::jsonb,'next',null) $$;create function dir_sync_slugs(p_after uuid,p_limit integer) returns jsonb language sql as $$ select jsonb_build_object('rows','[]'::jsonb,'next',null) $$;
   create function dir_sync_places(p_slugs text[]) returns jsonb language sql as $$ select '{"places":[],"sectionNames":[]}'::jsonb $$;`);
  await pg.exec("grant all on all tables in schema public to service_role;grant all on all sequences in schema public to service_role;grant execute on function area_sync_pending(text[]) to service_role;");
  await pg.exec(migration("847") + migration("849"));
  // What 857 and 903 add. Of Pro, only what the question looks at: a reminder is due for fifteen minutes (772), and the hours of the digest (402).
  await pg.exec(`create table notice_dues(next_at timestamptz);create table cita(at timestamptz);create function pro_appointment_reminder_due(p_as_of timestamptz,p_request uuid default null,p_recipient uuid default null) returns table(due_at timestamptz) language sql stable as $$ select at from cita where at<=p_as_of and p_as_of<at+interval '15 minutes' $$;
   create table pro_notification_schedule(owner_id uuid,person_id uuid,digest_frequency text,digest_hour integer,digest_weekday integer);grant all on notice_dues,cita,pro_notification_schedule to service_role;`);
  await pg.exec(migration("903"));
  await pg.exec(`insert into profiles(id,email) values('${ANA}','ana@correo.cr');insert into user_push_tokens(id,user_id,token,platform,transport,is_active) values('${PHONE}','${ANA}','token-inventado-de-ana','android','fcm',true);`);
  const dump = await pg.dumpDataDir("none"); await pg.close(); return dump;
})();

let s, env, offset; const many = async (sql, args) => (await s.pg.query(sql, args)).rows;
const SETS = new Set(["claim_notification_push_outbox", "claim_growth_conversions"]);
/** supabase-js of the routes. Every call is one request to Supabase, written down in `s.asked`. */
const database = () => {
  const plain = client(s, "db", null);
  return { from: (t) => plain.from(t), rpc: async (name, a = {}) => {
    if (!SETS.has(name)) return plain.rpc(name, Object.fromEntries(Object.entries(a).map(([k, v]) => [k, k === "p_deliveries" ? JSON.stringify(v) : v])));
    s.asked.push(name); if (s.down) return { data: null, error: { message: "down" } };
    const k = Object.keys(a); return { data: (await many(`select to_jsonb(t) j from ${name}(${k.map((x, i) => `${x}=>$${i + 1}`)}) t`, Object.values(a))).map((r) => r.j), error: null };
  } };
};
const minute = (at = realNow() + offset) => app.worker.scheduled({ scheduledTime: at }, env, { waitUntil() {} });
/** A minute of the day in which neither the digest nor the reminders look (they do at 5 past, and every five). */
const QUIET_MINUTE = Date.UTC(2026, 11, 26, 2, 2);
/** The reminders look every five minutes, the digest at five past: four in the afternoon in UTC is ten in the morning here. */
const BOTH = Date.UTC(2026, 11, 26, 16, 5), REMINDERS = Date.UTC(2026, 11, 26, 16, 10);
const call = (route, secret = SECRET) => app[route](new Request(`https://contratacr.com/api/internal/${route}/drain`, { method: "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" }, body: "{}" }));
const during = async (work) => { s.asked.length = 0; await work(); return s.asked.map((x) => x.replace(/^db:/, "")); };
const state = { datos: (area, k) => s.datos.sql.prepare("select v from copy_state where area=? and k=?").get(area, k)?.v, of: (t, k) => s.dir.sql.prepare(`select v from ${t} where k=?`).get(k)?.v };
const cron = (k, v) => s.datos.sql.prepare("insert into cron_state(k,v) values(?,?) on conflict(k) do update set v=excluded.v").run(k, String(v));
const ALWAYS = ["provincias", "claim_notification_push_outbox", "prof_sync_changes", "area_sync_pending", "dir_sync_changes"];
const notice = (n) => s.pg.exec(`insert into notifications(id,user_id,type,title,message) values('${uid(n)}','${ANA}','proposal_received','Aviso ${n}','Texto')`);
const mail = (key, more = "") => s.pg.exec(`insert into email_deliveries(event_key,recipient,subject,purpose,level,payload,user_id,expires_at) values('${key}','ana@correo.cr','${key}','support','critico','{"subject":"${key}"}','${ANA}',now()+interval '2 days');${more}`);
const conversion = (key) => s.pg.exec(`insert into growth_conversion_events(event_id,action,audience,actor_hash,payload,status) values('${key}','service_contact','client','x','${JSON.stringify({ event_name: "Contact", event_id: "conversion-de-prueba-1", event_time: 1, event_source_url: "https://contratacr.com/", user_data: { fbp: "fb.1.1800000000000.123" }, custom_data: { measurement_version: "minimal-optin-2026-10-29", action: "service_contact" } })}','pending')`);

beforeEach(async () => {
  await s?.pg.close(); offset = 0; Date.now = () => realNow() + offset; logs.length = 0; app.resetOutageMemory();
  s = { pg: new PGlite({ loadDataDir: base, parsers: { 1184: (t) => new Date(t).toISOString() } }), asked: [], rung: [], mails: [], sold: [], phone: () => ({ success: true, messageId: "m" }), broken: () => null, r2: new Map() };
  await s.pg.exec("set timezone='UTC'");
  s.datos = d1(["0001_areas", "0028_event_queue", "0032_cron", "0069_cron_quiet", "0013_activity_sends_costs", "0072_cron_hour"]); aplicar0071(s.datos.sql); s.dir = d1(["0001_directory", "0002_pages", "0003_professionals"].map((f) => `../../directorio/migrations/${f}`));
  // Every copy complete, compared a moment ago and read by the cron.
  const now = String(realNow());
  for (const [k, v] of [["complete", "1"], ["source", HOST], ["fresh_at", String(realNow() - 90_000)], ["walk_done_at", now]]) {
    for (const area of AREAS) s.datos.sql.prepare("insert into copy_state(area,k,v) values(?,?,?) on conflict(area,k) do update set v=excluded.v").run(area, k, v);
    for (const t of ["state", "pro_state"]) s.dir.sql.prepare(`insert into ${t}(k,v) values(?,?) on conflict(k) do update set v=excluded.v`).run(k, v);
  }
  await s.pg.exec("update area_sync_state set read_at=now();update prof_sync_state set read_at=now();update dir_sync_state set read_at=now();");
  cron("scope", "all"); for (const t of ["minute", "email", "meta"]) cron(`whole:${t}`, now);
  env = { NEXT_PUBLIC_SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "x", CRON_SECRET: SECRET, PUSH_DELIVERY_ENABLED: "true", NEXT_PUBLIC_APP_URL: "https://contratacr.com", PRO_ENABLED: "true", CRON_ONE_QUESTION: "1", DATOS_D1: s.datos, DIRECTORIO_D1: s.dir,
    NEXT_INC_CACHE_R2_BUCKET: { get: async (k) => (s.r2.has(k) ? { json: async () => JSON.parse(s.r2.get(k)) } : null), put: async (k, v) => { s.r2.set(k, v); } }, ...Object.fromEntries(COPIES.map((k) => [k, "1"])) };
  process.env.CRON_ONE_QUESTION = "1"; globalThis.__d1 = s.datos; globalThis.__db = database();
  globalThis.__phone = async (m) => { const responses = m.tokens.map(() => s.phone()); if (responses[0].success) s.rung.push(m.data?.notification_id ?? m.notification?.title); return { responses }; };
  globalThis.__site = async (r) => { const p = new URL(r.url).pathname; for (const x of ["push", "email", "meta"]) if (p.includes(`/${x}/`)) return app[x](r); s.asked.push(p.includes("digest") ? "pro_notification_digest_tick" : "pro_appointment_reminders_run"); await s.tick?.(); return Response.json({ ok: true }); };
  const site = client(s, "cron", null);
  globalThis.fetch = async (url, o) => {
    const name = String(url).split("/").at(-1).split("?")[0];
    if (String(url).includes("api.brevo.com")) { s.mails.push(JSON.parse(o.body).subject); return Response.json({ messageId: `<${s.mails.length}>` }, { status: 201 }); }
    if (String(url).includes("graph.facebook.com")) { s.sold.push(name); return Response.json({ events_received: 1 }); }
    assert.ok(String(url).startsWith(`${BASE}/rest/v1/`), String(url));
    const bad = s.down ? new Response("", { status: 503 }) : s.broken(name);
    if (bad) { s.asked.push(name); if (bad instanceof Error) throw bad; return bad; }
    if (name === "provincias") { s.asked.push(name); return Response.json([]); }
    const r = await site.rpc(name, JSON.parse(o.body)); return r.error ? new Response("{}", { status: r.error.code === "42883" ? 404 : 500 }) : Response.json(r.data);
  };
});
after(async () => { Date.now = realNow; globalThis.fetch = realFetch; await s.pg.close(); });

test("off, without its database or at once with `scope`: every job looks for itself, as always", async () => {
  for (const off of [() => { env.CRON_ONE_QUESTION = "0"; }, () => { env.CRON_ONE_QUESTION = "1"; cron("scope", "off"); }, () => { delete env.DATOS_D1; }]) {
    off(); assert.deepEqual(await during(() => minute(QUIET_MINUTE)), ALWAYS.filter((x) => env.DATOS_D1 || x !== "area_sync_pending"));
  }
  globalThis.__d1 = s.datos; const email = await during(() => call("email")); assert.equal(email.length, 7, String(email));
  process.env.CRON_ONE_QUESTION = "0"; cron("scope", "all"); assert.equal((await during(() => call("email"))).length, 7);
  assert.deepEqual(await during(() => call("meta")), ["expire_growth_conversion_payloads", "claim_growth_conversions"]);
});

test("a minute without work is one question, and the copies are up to date as of that question", async () => {
  s.datos.sql.exec("update copy_state set v='5' where area='catalogo' and k='hold'"); s.dir.sql.exec("update pro_state set v='5' where k='hold'");
  const later = String(realNow() + 60_000); s.datos.sql.prepare("update copy_state set v=? where area='eventos' and k='hold'").run(later);
  const begun = realNow(); assert.deepEqual(await during(() => minute(QUIET_MINUTE)), ["cron_pending"]);
  for (const v of [...AREAS.map((a) => state.datos(a, "fresh_at")), state.of("state", "fresh_at"), state.of("pro_state", "fresh_at")]) assert.ok(Number(v) >= begun && Number(v) <= realNow());
  assert.equal(state.datos("catalogo", "hold"), "0"); assert.equal(state.of("pro_state", "hold"), "0"); assert.equal(state.datos("eventos", "hold"), later, "an edit that began after the question");
  s.dir.sql.prepare("update pro_state set v=? where k='hold'").run(later); await minute(QUIET_MINUTE); assert.equal(state.of("pro_state", "hold"), later, "also of a professional");
  assert.deepEqual(await during(() => call("email")), ["cron_pending"]); assert.deepEqual(await during(() => call("meta")), ["cron_pending"]);
  assert.deepEqual(await (await call("email")).json(), { ok: true, sent: 0, queued: 0, stopped: 0, uncertain: 0 });
});

test("what is waiting leaves in the same minute, once, and only its job runs", async () => {
  await notice(10); const push = await during(() => minute(QUIET_MINUTE)); assert.equal(push[0], "cron_pending"); assert.ok(push.includes("claim_notification_push_outbox")); assert.ok(!push.some((x) => /_sync_/.test(x)), String(push));
  assert.equal(s.rung.length, 1); assert.deepEqual(await during(() => minute(QUIET_MINUTE)), ["cron_pending"]); assert.equal(s.rung.length, 1);
  await mail("uno"); await call("email"); await call("email"); assert.deepEqual(s.mails, ["uno"]);
  await conversion("a"); await call("meta"); await call("meta"); assert.equal(s.sold.length, 1);
});

test("a change is copied in the same minute, and the other copies are not asked", async () => {
  await s.pg.exec("insert into provincias(id,name) values('sj','San José')"); assert.deepEqual(await during(() => minute(QUIET_MINUTE)), ["cron_pending", "area_sync_changes", "area_sync_changes"]);
  assert.equal(s.datos.sql.prepare("select name from provincias where id='sj'").get().name, "San José");
  s.dir.sql.exec(`insert into pro_gone(id,at) values('${uid(9)}',1)`);
  await s.pg.exec(`insert into prof_sync_log(professional_id) values('${uid(9)}')`); assert.deepEqual(await during(() => minute(QUIET_MINUTE)), ["cron_pending", "prof_sync_changes", "prof_sync_changes"]);
  assert.ok(s.dir.sql.prepare("select at from pro_gone where id=?").get(uid(9)).at > 1);
  await s.pg.exec("insert into dir_sync_log(slug,gone) values('soda',true)"); const dir = await during(() => minute(QUIET_MINUTE)); assert.ok(dir.slice(1).every((x) => x === "dir_sync_changes") && dir.length > 1, String(dir));
  assert.deepEqual(await during(() => minute(QUIET_MINUTE)), ["cron_pending"]);
});

test("a copy that is being filled, compared, paused, off, of another database or that nobody read is not skipped", async () => {
  const cases = [["complete", "0"], ["walk_on", "1"], ["pause_until", String(realNow() + 1e6)], ["schema", "apagada"], ["source", "otra"]], jobs = { state: "dir_sync_changes", pro_state: "prof_sync_changes" };
  for (const [k, v] of cases) {
    for (const t of ["state", "pro_state"]) {
      const old = state.of(t, k), fresh = state.of(t, "fresh_at"); s.dir.sql.prepare(`insert into ${t}(k,v) values(?,?) on conflict(k) do update set v=excluded.v`).run(k, v); let given;
      s.broken = (n) => { if (n === jobs[t]) given = true; return null; }; await minute(QUIET_MINUTE);
      if (["complete", "walk_on"].includes(k)) assert.ok(given, `${t} ${k}`); else assert.equal(state.of(t, "fresh_at"), fresh, `${t} ${k}`);
      s.broken = () => null; for (const [a, b] of [["complete", "1"], ["walk_on", "0"], [k, old ?? "0"]]) s.dir.sql.prepare(`update ${t} set v=? where k=?`).run(b, a); s.dir.sql.prepare(`update ${t} set v=? where k='fresh_at'`).run(fresh);
    }
    const old = state.datos("catalogo", k) ?? "0", fresh = state.datos("catalogo", "fresh_at"); s.datos.sql.prepare("insert into copy_state(area,k,v) values('catalogo',?,?) on conflict(area,k) do update set v=excluded.v").run(k, v);
    const asked = await during(() => minute(QUIET_MINUTE)); assert.equal(asked.includes("area_sync_changes"), ["complete", "walk_on"].includes(k), `${k} ${asked}`); if (!["complete", "walk_on"].includes(k)) assert.equal(state.datos("catalogo", "fresh_at"), fresh, k);
    for (const [a, b] of [["complete", "1"], ["walk_on", "0"], [k, old]]) s.datos.sql.prepare("update copy_state set v=? where area='catalogo' and k=?").run(b, a); s.datos.sql.prepare("update copy_state set v=? where area='catalogo' and k='fresh_at'").run(fresh);
  }
  // A page of the directory that waits to be copied: only D1 knows.
  s.dir.sql.exec("insert into page_todo(slug) values('soda')"); assert.ok((await during(() => minute(QUIET_MINUTE))).includes("dir_sync_changes"));
  // Nobody read for two days: the source was not noting.
  s.dir.sql.exec("delete from page_todo"); s.dir.sql.exec("update state set v='0' where k in('pause_until','pages_pause_until')");
  await s.pg.exec("update area_sync_state set read_at=now()-interval '3 days' where area='catalogo';update prof_sync_state set read_at=now()-interval '3 days';update dir_sync_state set read_at=now()-interval '3 days'");
  const asked = await during(() => minute(QUIET_MINUTE)); for (const x of ["area_sync_changes", "prof_sync_changes", "dir_sync_changes"]) assert.ok(asked.includes(x), x);
});

test("asking is also reading: the source keeps noting although the copies are never asked for anything else", async () => {
  const old = "now()-interval '20 minutes'"; await s.pg.exec(`update area_sync_state set read_at=${old};update prof_sync_state set read_at=${old};update dir_sync_state set read_at=${old}`);
  assert.deepEqual(await during(() => minute(QUIET_MINUTE)), ["cron_pending"]);
  const [r] = await many("select (select count(*) from area_sync_state where area=any($1) and read_at>now()-interval '1 minute')::int areas,(select read_at>now()-interval '1 minute' from prof_sync_state) p,(select read_at>now()-interval '1 minute' from dir_sync_state) d", [AREAS]);
  assert.deepEqual(r, { areas: AREAS.length, p: true, d: true });
});

test("no is always true: whatever the real functions of the queues would touch, the question sees first", async () => {
  const pick = (list) => list[Math.floor(random() * list.length)]; let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const when = () => `now()+interval '${pick([-604800, -518500, -90000, -86390, -22000, -21590, -400, -310, -290, -250, -130, -5, 3, 600, 90000])} seconds'`, seen = { push: [0, 0], email: [0, 0], meta: [0, 0] };
  const ask = async (q) => (await many("select cron_pending(p_queues=>array[$1]) j", [q]))[0].j[q];
  const work = {
    push: { table: "notification_push_outbox", run: () => many("select * from claim_notification_push_outbox('w',1,300)"),
      row: async () => { const busy = random() < 0.4; await s.pg.exec(`insert into notifications(id,user_id,type,title) values('${uid(500)}','${ANA}','x','x');update notification_push_outbox set status='${busy ? "processing" : pick(["pending", "delivered", "failed", "suppressed"])}',attempts=${pick([0, 1, 5])},available_at=${when()},created_at=${when()},locked_at=${busy ? when() : "null"},locked_by=${busy ? "'x'" : "null"}`); } },
    email: { table: "email_deliveries", run: () => app.email(new Request("https://contratacr.com/x", { method: "POST", headers: { Authorization: `Bearer ${SECRET}` } })), before: () => { process.env.CRON_ONE_QUESTION = "0"; },
      row: () => mail("r", `update email_deliveries set status='${pick(["queued", "retry", "sending", "accepted", "failed", "uncertain"])}',available_at=${when()},expires_at=${when()},lease_until=${when()}`) },
    meta: { table: "growth_conversion_events", run: () => many("select expire_growth_conversion_payloads();").then(() => many("select * from claim_growth_conversions(5)")),
      row: async () => { await conversion("r"); await s.pg.exec(`update growth_conversion_events set status='${pick(["pending", "sending", "sent", "expired", "suppressed"])}',created_at=${when()},next_attempt_at=${when()},locked_at=${when()},sent_at=${when()},payload=${pick(["null", "'{}'"])}`); } },
  };
  for (const [q, w] of Object.entries(work)) for (let i = 0; i < 90; i++) {
    await s.pg.exec("delete from notifications;delete from notification_push_outbox;delete from email_deliveries;delete from email_cuota_diaria;delete from growth_conversion_events"); await w.row(); w.before?.();
    const look = async () => JSON.stringify(await many(`select * from ${w.table}`)), before = await look(), yes = await ask(q); await w.run(); const touched = before !== await look();
    assert.ok(yes || !touched, `${q}: ${before}`); seen[q][+touched]++;
  }
  for (const q of Object.keys(seen)) assert.ok(seen[q][0] > 5 && seen[q][1] > 5, `${q} ${seen[q]}`);
});

test("what the queue in objects sets aside after four minutes is also work", async () => {
  await notice(11); await s.pg.exec("update notification_push_outbox set status='processing',locked_by='w',locked_at=now()-interval '3 minutes'"); assert.equal((await many("select cron_pending(p_queues=>'{push}') j"))[0].j.push, false);
  await s.pg.exec("update notification_push_outbox set locked_at=now()-interval '241 seconds'"); assert.equal((await many("select cron_pending(p_queues=>'{push}') j"))[0].j.push, true);
});

test("a conversion that expired, or was sent a day ago with its data still there, is also work", async () => {
  const ask = async () => (await many("select cron_pending(p_queues=>'{meta}') j"))[0].j.meta, old = "created_at=now()-interval '7 days',next_attempt_at=now()+interval '1 day'";
  for (const [set, yes] of [[`status='pending',${old}`, true], ["status='pending',created_at=now(),next_attempt_at=now()+interval '1 day'", false], ["status='sent',sent_at=now()-interval '25 hours'", true], ["status='sent',sent_at=now()-interval '23 hours'", false]]) {
    await s.pg.exec("delete from growth_conversion_events"); await conversion("v"); await s.pg.exec(`update growth_conversion_events set ${set}`); assert.equal(await ask(), yes, set);
    await call("meta"); assert.equal((await many("select payload is null e from growth_conversion_events"))[0].e, yes, set);
  }
});

test("the daily comparison starts at its hour, without waiting for the round of the hour", async () => {
  offset = Date.UTC(2026, 11, 26, 9, 2) - realNow(); const now = Date.now(); cron("whole:minute", now);
  for (const [ago, starts] of [[3, false], [21, true]]) {
    const at = String(now - ago * 3_600_000); for (const t of ["state", "pro_state"]) s.dir.sql.prepare(`update ${t} set v=? where k='walk_done_at'`).run(at); s.datos.sql.prepare("update copy_state set v=? where k='walk_done_at'").run(at);
    const asked = await during(() => minute(now)); for (const x of ["prof_sync_list", "dir_sync_slugs", "area_sync_changes"]) assert.equal(asked.includes(x), starts, `${ago} ${x}`);
  }
});

test("the question fails in any way: everything runs as always and what waited leaves", async () => {
  let n = 20; const strange = [() => new Response("{}", { status: 404 }), () => new Response("", { status: 500 }), () => new Error("timeout"), () => Response.json(null), () => Response.json({}), () => Response.json({ push: "no", areas: [], professionals: false, directory: false }), () => Response.json({ push: false, areas: ["otra"], professionals: false, directory: false }), () => Response.json({ push: false, areas: [], professionals: null, directory: false }), () => Response.json({ push: false, areas: [], professionals: false })];
  for (const answer of strange) { s.broken = (x) => (x === "cron_pending" ? answer() : null); await notice(n++); const asked = await during(() => minute(QUIET_MINUTE)); for (const x of ALWAYS) assert.ok(asked.includes(x), `${answer} ${x}`); assert.equal(s.rung.length, n - 20); await mail(`m${n}`); await call("email"); assert.equal(s.mails.length, n - 20); }
  s.broken = () => null;
  // D1 does not answer, or lacks the table.
  s.datos.down = true; await notice(40); await minute(QUIET_MINUTE); await mail("sin-d1"); await call("email"); assert.equal(s.rung.length, n - 19); assert.equal(s.mails.at(-1), "sin-d1");
  s.datos.down = false; s.datos.sql.exec("drop table cron_state"); await notice(41); await minute(QUIET_MINUTE); assert.equal(s.rung.length, n - 18);
});

test("a D1 that hangs holds nothing back: the push, the e-mail and the conversions leave", { timeout: 60_000 }, async () => {
  const prepare = s.datos.prepare.bind(s.datos), hung = new Promise(() => {}), hang = (what) => { s.datos.prepare = (q) => { if (!what.test(q)) return prepare(q); const st = { bind: () => st, all: () => hung, first: () => hung, run: () => hung }; return st; }; };
  hang(/cron_state/); await notice(42); await minute(QUIET_MINUTE); assert.equal(s.rung.length, 1);
  await mail("colgada"); await call("email"); assert.deepEqual(s.mails, ["colgada"]); await conversion("h"); await call("meta"); assert.equal(s.sold.length, 1);
  // The copies go last: only they wait for their own tables.
  hang(/copy_state/); await notice(43); void minute(QUIET_MINUTE).catch(() => {}); for (let i = 0; i < 80 && s.rung.length < 2; i++) await new Promise((r) => setTimeout(r, 100)); assert.equal(s.rung.length, 2);
});

test("a database that takes twelve seconds is down for the question too, as for the check that it replaces", async () => {
  // Fifty times faster.
  const real = AbortSignal.timeout, quick = globalThis.fetch; AbortSignal.timeout = (ms) => real.call(AbortSignal, ms / 50);
  try {
    globalThis.fetch = (url, o) => new Promise((ok, no) => { const t = setTimeout(() => ok(quick(url, o)), 12_000 / 50); o?.signal?.addEventListener("abort", () => { clearTimeout(t); no(o.signal.reason); }); });
    for (let i = 0; i < 3; i++) await minute(QUIET_MINUTE).catch(() => {}); assert.equal(JSON.parse([...s.r2.values()][0] ?? '{"down":false}').down, true);
  } finally { AbortSignal.timeout = real; globalThis.fetch = quick; }
});

test("what the minute itself sends to the database is copied in that minute, although the question said there was nothing", async () => {
  await s.pg.exec("create function usage_events_apply(p_interactions jsonb,p_journeys jsonb,p_until timestamptz) returns jsonb language plpgsql as $$ begin insert into provincias(id,name) values('he','Heredia');return jsonb_build_object('received',jsonb_array_length(p_interactions)+jsonb_array_length(p_journeys));end $$");
  s.datos.sql.exec(`update event_state set v='1' where k='ready';update event_state set v='${HOST}' where k='source';insert into event_queue(n,at,viewer,kind,events) values('${String(realNow()).padStart(15, "0")}-a',${realNow()},null,'interaction','[{"id":"x"}]')`); env.USAGE_EVENTS_D1_WRITE = "1";
  await minute(QUIET_MINUTE); assert.equal(s.datos.sql.prepare("select name from provincias where id='he'").get()?.name, "Heredia");
});

test("849: what was already cleaned is not written again, what still has data is, and its undo is 237", async () => {
  const rows = () => many("select event_id e,xmin::text x,payload is null clean from growth_conversion_events order by 1"), shape = () => many("select proname,prosrc,prosecdef,proconfig::text c,proacl::text a from pg_proc where proname in('claim_growth_conversions','expire_growth_conversion_payloads') order by 1");
  for (const run of ["select expire_growth_conversion_payloads()", "select * from claim_growth_conversions(5)"]) {
    await s.pg.exec("delete from growth_conversion_events"); await conversion("limpia"); await conversion("vieja"); await conversion("reciente");
    await s.pg.exec("update growth_conversion_events set status='sent',sent_at=now()-interval '2 days';update growth_conversion_events set payload=null where event_id='limpia';update growth_conversion_events set sent_at=now() where event_id='reciente'");
    const before = await rows(); await many(run); const now = await rows(); assert.deepEqual(now.map((r) => r.clean), [true, false, true], run); assert.deepEqual(now.map((r, i) => r.x === before[i].x), [true, true, false], run);
  }
  const fixed = await shape(); await s.pg.exec(read("docs/infra/rollback/849_conversions_cleaned_once.sql")); const undone = await shape(); assert.ok(undone.every((f) => !f.prosrc.includes("payload is not null")));
  await s.pg.exec(migration("237").split("-- Seed previous")[0]); assert.deepEqual(undone, await shape()); await s.pg.exec(migration("849")); assert.deepEqual(fixed, await shape());
});

test("a push that fails is asked about again until it leaves, and two minutes at once ring once", async () => {
  await notice(12); s.phone = () => ({ success: false, error: { code: "messaging/internal-error" } }); await assert.rejects(minute(QUIET_MINUTE), /incomplete/); assert.equal(s.rung.length, 0);
  s.phone = () => ({ success: true, messageId: "m" }); await s.pg.exec("update notification_push_outbox set available_at=now()"); await Promise.all([minute(QUIET_MINUTE), minute(QUIET_MINUTE)]); assert.equal(s.rung.length, 1);
  for (let i = 13; i < 18; i++) await notice(i); await mail("a"); await Promise.all([minute(QUIET_MINUTE), minute(QUIET_MINUTE), call("push"), call("email"), call("email")]); await minute(QUIET_MINUTE);
  assert.equal(s.rung.length, 6); assert.deepEqual(s.mails, ["a"]);
});

test("although the question always said no, everything is done once an hour, and the push every ten minutes", async () => {
  s.broken = (x) => (x === "cron_pending" ? Response.json({ push: false, email: false, meta: false, areas: [], professionals: false, directory: false }) : null);
  await notice(14); await mail("b"); await conversion("b"); await s.pg.exec("insert into provincias(id,name) values('li','Limón')");
  for (const m of [1, 20, 54]) { offset = m * 60_000; await minute(QUIET_MINUTE); await call("email"); await call("meta"); } assert.deepEqual([s.rung.length, s.mails.length, s.sold.length], [0, 0, 0]);
  await call("push"); assert.equal(s.rung.length, 1, "the round of GitHub does not ask"); await notice(15);
  offset = 56 * 60_000; const asked = await during(() => minute(QUIET_MINUTE)); assert.deepEqual([...new Set(asked)].filter((x) => ALWAYS.includes(x)).length, ALWAYS.length); await call("email"); await call("meta");
  assert.deepEqual([s.rung.length, s.mails.length, s.sold.length], [2, 1, 1]); assert.equal(s.datos.sql.prepare("select name from provincias where id='li'").get().name, "Limón");
  offset += 60_000; assert.deepEqual(await during(() => minute(QUIET_MINUTE)), ["cron_pending"]);
  // A clock written ahead does not put it to sleep.
  cron("whole:minute", realNow() + 1e9); assert.ok((await during(() => minute(QUIET_MINUTE))).includes("claim_notification_push_outbox"));
});

test("the notices that the reminders or the digest write leave in that same minute", async () => {
  for (const [at, n] of [[Date.UTC(2026, 11, 26, 16, 10), 16], [Date.UTC(2026, 11, 26, 3, 5), 17]]) { const before = s.rung.length; s.tick = () => notice(n); await minute(at); assert.equal(s.rung.length, before + 1); }
});

test("the answer is also the check of the database: down, the site closes on the third minute and opens after two", async () => {
  const down = () => JSON.parse([...s.r2.values()][0] ?? '{"down":false}').down, seen = [];
  await minute(QUIET_MINUTE); assert.equal(s.r2.size, 0); s.down = true; for (let i = 0; i < 4; i++) { s.asked.length = 0; await minute(QUIET_MINUTE).catch(() => {}); seen.push(down()); }
  assert.deepEqual(seen, [false, false, true, true]); assert.ok(!s.asked.some((x) => /sync|claim/.test(x)), "closed, the other jobs do not add load");
  s.down = false; await notice(18); await minute(QUIET_MINUTE); assert.equal(down(), true); await minute(QUIET_MINUTE); assert.equal(down(), false); assert.equal(s.rung.length, 1);
  // Only the question fails: it is not an outage.
  s.broken = (x) => (x === "cron_pending" ? new Response("", { status: 500 }) : null); for (let i = 0; i < 4; i++) await minute(QUIET_MINUTE); assert.equal(down(), false);
});

test("nobody else can ask, and the answer has nothing of anybody", async () => {
  for (const role of ["anon", "authenticated"]) { await s.pg.exec(`set role ${role}`); await assert.rejects(many("select cron_pending(p_queues=>'{push}')"), /permission denied for function cron_pending/); await s.pg.exec("reset role"); }
  await s.pg.exec("set role service_role"); await notice(19).catch(() => {}); const [{ j }] = await many("select cron_pending($1,true,true,'{push,email,meta}') j", [AREAS]); await s.pg.exec("reset role");
  assert.deepEqual(Object.keys(j).sort(), ["areas", "directory", "email", "meta", "professionals", "push"]); assert.deepEqual(j.areas, []); for (const [k, v] of Object.entries(j)) if (k !== "areas") assert.equal(typeof v, "boolean");
  for (const bad of ["p_queues=>'{otra}'", "p_queues=>null", "p_areas=>null", "p_professionals=>null", "p_directory=>null"]) await assert.rejects(many(`select cron_pending(${bad})`), /Invalid cron request/, bad);
  await mail("c"); await conversion("c"); for (const route of ["push", "email", "meta"]) assert.deepEqual(await during(async () => assert.equal((await call(route, "otro")).status, 401)), [], route);
  assert.deepEqual([s.mails.length, s.sold.length], [0, 0]);
});

test("undoing 847 leaves every job as before", async () => {
  await s.pg.exec(read("docs/infra/rollback/847_cron_one_question.sql")); await notice(21); await minute(QUIET_MINUTE); await mail("d"); await call("email"); assert.deepEqual([s.rung.length, s.mails.length], [1, 1]);
  assert.equal((await many("select count(*)::int n from pg_proc where proname='cron_pending'"))[0].n, 0); await s.pg.exec(migration("847"));
});

test("`more`: the jobs of the calendar run only with something to do, and their notices still leave in that minute", async () => {
  // Without it, as before.
  assert.deepEqual((await during(() => minute(BOTH))).sort(), ["claim_notification_push_outbox", "cron_pending", "pro_appointment_reminders_run", "pro_notification_digest_tick"]);
  cron("more", "all"); assert.deepEqual(await during(() => minute(BOTH)), ["cron_pending"]); assert.deepEqual(await during(() => minute(REMINDERS)), ["cron_pending"]);
  await s.pg.exec("insert into cita values(now()-interval '14 minutes')"); s.tick = () => notice(30); const asked = await during(() => minute(REMINDERS)); assert.ok(asked.includes("pro_appointment_reminders_run")); assert.equal(s.rung.length, 1, "in the same minute"); s.tick = null;
  // In a minute that is not theirs, nobody asks about them.
  assert.deepEqual(await during(() => minute(QUIET_MINUTE)), ["cron_pending"]);
  const here = "(clock_timestamp() at time zone 'America/Costa_Rica')"; await s.pg.exec("delete from cita");
  for (const [f, h, d, yes] of [["daily", 0, 0, true], ["off", 0, 0, false], ["daily", 1, 0, false], ["weekly", 0, 0, true], ["weekly", 0, 1, false]]) {
    await s.pg.exec(`delete from pro_notification_schedule;insert into pro_notification_schedule select null,null,'${f}',mod(extract(hour from ${here})::int+${h},24),mod(extract(isodow from ${here})::int-1+${d},7)+1`);
    assert.equal((await during(() => minute(BOTH))).includes("pro_notification_digest_tick"), yes, `${f} ${h} ${d}`);
  }
  // Due in a few seconds, gone in a few seconds, and what cannot be known.
  const ask = async () => (await many("select cron_pending(p_queues=>'{reminders,digest}') j"))[0].j; for (const [at, yes] of [["now()+interval '8 seconds'", true], ["now()+interval '1 minute'", false], ["now()-interval '895 seconds'", true], ["now()-interval '901 seconds'", false]]) { await s.pg.exec(`delete from cita;insert into cita values(${at})`); assert.equal((await ask()).reminders, yes, at); }
  await s.pg.exec("drop function pro_appointment_reminder_due(timestamptz,uuid,uuid);drop table pro_notification_schedule"); assert.deepEqual(await ask(), { reminders: true, digest: true });
});

/** Queued a while ago: the route reads the real clock, which `offset` does not move. */
const mailed = (key) => mail(key, `update email_deliveries set available_at=now()-interval '3 hours' where event_key='${key}'`);
test("`more`: the rounds of GitHub ask nothing after a quiet minute, and what arrives later does not wait for the next one", async () => {
  const round = async () => { for (const r of ["push", "email", "meta"]) assert.equal((await call(r)).status, 200, r); }; cron("whole:push", realNow());
  assert.deepEqual((await during(round)).sort(), ["claim_notification_push_outbox", "cron_pending", "cron_pending"], "without it, as before");
  cron("more", "all"); assert.equal((await during(round)).length, 3, "no minute has said anything yet"); await minute(QUIET_MINUTE); assert.deepEqual(await during(round), []);
  // Just after that answer: the push as always, with its minute; the e-mail and the conversion, with the same one, and once.
  await notice(31); await mailed("late"); await conversion("late"); assert.deepEqual(await during(round), []); assert.deepEqual([s.rung.length, s.mails.length, s.sold.length], [0, 0, 0]);
  offset += 60_000; await minute(QUIET_MINUTE); assert.deepEqual([s.rung.length, s.mails.length, s.sold.length], [1, 1, 1]);
  // From then on they wait for their round, as always: the minute does not take over the work of the rounds.
  await mailed("next"); offset += 60_000; await minute(QUIET_MINUTE); assert.equal(s.mails.length, 1); await round(); assert.deepEqual(s.mails, ["late", "next"]);
  // Two minutes at once: once.
  await minute(QUIET_MINUTE); await round(); await mailed("both"); await Promise.all([minute(QUIET_MINUTE), minute(QUIET_MINUTE)]); assert.deepEqual(s.mails, ["late", "next", "both"]);
});

test("`more`: with the minute stopped, the second way does everything; and once an hour, always", async () => {
  cron("more", "all"); for (const t of ["push", "email", "meta"]) cron(`whole:${t}`, realNow()); await minute(QUIET_MINUTE); await notice(32); await mailed("stopped");
  offset = 89_000; await call("push"); assert.equal(s.rung.length, 0); offset = 91_000; await call("push"); await call("email"); assert.deepEqual([s.rung.length, s.mails.length], [1, 1]);
  // The minute says no by mistake for a whole hour.
  s.broken = (x) => (x === "cron_pending" ? Response.json({ push: false, email: false, meta: false, reminders: false, digest: false, areas: [], professionals: false, directory: false }) : null); cron("whole:minute", realNow() + 50 * 60_000); offset = 54 * 60_000; await minute(QUIET_MINUTE); await notice(33); await mailed("hour"); await call("push"); await call("email"); assert.deepEqual([s.rung.length, s.mails.length], [1, 1]);
  offset = 56 * 60_000; await minute(QUIET_MINUTE); await call("push"); await call("email"); assert.deepEqual([s.rung.length, s.mails.length], [2, 2]); s.broken = () => null;
  // A late round that fails is not lost; and a Worker that does not send the pushes never answers for them.
  await minute(QUIET_MINUTE); await call("email"); await mailed("fails"); const site = globalThis.__site; globalThis.__site = async (r) => (r.url.includes("/email/") ? new Response("", { status: 500 }) : site(r)); await minute(QUIET_MINUTE); globalThis.__site = site; assert.equal(s.mails.length, 2); await call("email"); assert.equal(s.mails.at(-1), "fails");
  s.datos.sql.exec("delete from cron_state where k='calm'"); env.NEXT_PUBLIC_APP_URL = "https://test.contratacr.com"; await minute(QUIET_MINUTE); assert.equal(s.datos.sql.prepare("select count(*) n from cron_state where k='calm'").get().n, 0);
});

test("`more`: nothing is skipped with an answer that is not clear, without its SQL, or for whoever has no secret", async () => {
  cron("more", "all"); cron("whole:push", realNow()); for (const bad of ["no", "{}", '{"at":"x","no":["push"]}', `{"at":${realNow() + 1e9},"no":["push"]}`]) { cron("calm", bad); assert.ok((await during(() => call("push"))).includes("claim_notification_push_outbox"), bad); }
  await minute(QUIET_MINUTE); for (const r of ["push", "email", "meta"]) assert.equal((await call(r, "otro")).status, 401);
  // Going back in D1, at once.
  s.datos.sql.exec("delete from cron_state where k='more'"); assert.ok((await during(() => call("push"))).includes("claim_notification_push_outbox")); cron("more", "all"); cron("scope", "off"); assert.ok((await during(() => call("push"))).includes("claim_notification_push_outbox")); cron("scope", "all");
  await s.pg.exec(read("docs/infra/rollback/903_cron_question_calendar.sql")); await notice(34); const asked = await during(() => minute(BOTH)); for (const x of ["pro_appointment_reminders_run", "pro_notification_digest_tick", ...ALWAYS]) assert.ok(asked.includes(x), x); assert.equal(s.rung.length, 1);
  assert.ok(migration("857").includes((await many("select prosrc from pg_proc where proname='cron_pending'"))[0].prosrc)); cron("more", "off"); assert.deepEqual(await during(() => minute(QUIET_MINUTE)), ["cron_pending"]);
  for (const role of ["anon", "authenticated"]) { await s.pg.exec(migration("903")); await s.pg.exec(`set role ${role}`); await assert.rejects(many("select cron_pending(p_queues=>'{reminders}')"), /permission denied for function cron_pending/); await s.pg.exec("reset role"); }
});

const quieto = (v = "on") => { cron("quiet", v); cron("more", "all"); cron("written", 0); s.datos.sql.exec("delete from cron_state where k='still'"); for (const x of ["push", "email", "meta"]) cron(`whole:${x}`, realNow()); };
/** Minute `m` from now, and what it asks. */
const alMinuto = async (m, at = QUIET_MINUTE) => { offset = m * 60_000; return during(() => minute(at)); };
const NADA = [], UNA = ["cron_pending"];

test("`quiet`: with nothing to do it asks every other time, after two questions without anything; off and at once, every time", async () => {
  quieto(); for (const [m, asked] of [[0, UNA], [1, UNA], [2, NADA], [3, UNA], [4, NADA], [5, UNA], [6, NADA]]) assert.deepEqual(await alMinuto(m), asked, String(m));
  // The copies go on being recent: two minutes at most.
  assert.ok(Date.now() - Number(state.datos("catalogo", "fresh_at")) < 125_000); cron("quiet", "off"); for (const m of [7, 8, 9, 10]) assert.deepEqual(await alMinuto(m), UNA);
  quieto(); for (const m of [11, 12]) await alMinuto(m); await s.pg.exec("select 1"); s.datos.sql.exec(read("docs/infra/rollback/d1_0069_cron_quiet.sql")); for (const m of [13, 14, 15]) assert.deepEqual(await alMinuto(m), UNA, "undone");
});
test("`quiet`: what somebody sends to the site is asked about in its minute; a reading, a job and an old one do not count", async () => {
  const pide = (method, path = "/api/x") => { const p = []; app.noteWrite(new Request(`https://contratacr.com${path}`, { method, ...(method === "GET" ? {} : { body: "x" }) }), env, { waitUntil: (x) => p.push(x) }); return Promise.all(p); }, dicho = () => Number(s.datos.sql.prepare("select v from cron_state where k='written'").get().v);
  quieto(); await alMinuto(0); await alMinuto(1); offset = 100_000; await pide("GET"); await pide("POST", "/api/internal/email/drain"); assert.equal(dicho(), 0); await pide("POST"); assert.ok(dicho() >= realNow() + 99_000); const primero = dicho(); offset = 110_000; { const { prepare } = s.datos; let n = 0; s.datos.prepare = (x) => { n++; return prepare(x); }; await pide("DELETE"); s.datos.prepare = prepare; assert.equal(n, 0); } assert.equal(dicho(), primero, "not one for each request");
  // Nor one for each copy of the Worker: another one said it a moment ago. And it is the Worker who says it, of any request.
  offset = 125_000; const otro = Date.now() - 5_000; cron("written", otro); await pide("POST"); assert.equal(dicho(), otro); offset = 150_000; cron("written", 0); const p = []; await app.worker.fetch(new Request("https://contratacr.com/api/x", { method: "POST", body: "x" }), env, { waitUntil: (x) => p.push(x) }).catch(() => {}); await Promise.allSettled(p); assert.ok(dicho() > 0); cron("written", primero); offset = 110_000;
  await notice(60); assert.equal(s.rung.length, 0); assert.ok((await alMinuto(2)).includes("claim_notification_push_outbox")); assert.equal(s.rung.length, 1, "in the same minute"); for (const m of [3, 4]) assert.deepEqual(await alMinuto(m), UNA, "for three minutes"); assert.deepEqual([await alMinuto(5), await alMinuto(6)], [NADA, UNA]);
  // Nothing is written while it is off, nor when it cannot be known when it was.
  cron("quiet", "off"); offset += 60_000; await pide("POST"); assert.equal(dicho(), primero); for (const malo of ["x", String(Date.now() + 1e9)]) { quieto(); await alMinuto(20); await alMinuto(21); cron("written", malo); assert.deepEqual(await alMinuto(22), UNA, malo); }
  env.DATOS_D1 = { prepare: () => { throw new Error("down"); } }; offset += 60_000; await pide("POST"); env.DATOS_D1 = s.datos;
});
test("`quiet`: what is born in the database by itself waits one minute more at most, once, and is never lost", async () => {
  quieto(); await alMinuto(0); await alMinuto(1); await notice(61); await mailed("sola");
  assert.deepEqual(await alMinuto(2), NADA); offset = 2 * 60_000; await call("push"); await call("email"); assert.deepEqual([s.rung.length, s.mails.length], [0, 0], "the rounds of GitHub see the same minute"); await alMinuto(3); assert.deepEqual([s.rung.length, s.mails.length], [1, 1]); for (const m of [4, 5, 6]) await alMinuto(m); assert.deepEqual([s.rung.length, s.mails.length], [1, 1], "once");
  // With the minute stopped, the second way does it after two and a half.
  quieto(); await alMinuto(10); await alMinuto(11); await notice(62); offset = 11 * 60_000 + 149_000; await call("push"); assert.equal(s.rung.length, 1); offset += 2_000; await call("push"); assert.equal(s.rung.length, 2);
});
test("`quiet`: never two in a row, nor after work, a failure, another thing to ask about, or in the minute of the calendar and of the hour", async () => {
  quieto(); await alMinuto(0); await alMinuto(1); assert.deepEqual(await alMinuto(2, REMINDERS), UNA, "the calendar"); assert.deepEqual(await alMinuto(3), NADA); assert.deepEqual(await alMinuto(4), UNA);
  await notice(63); await alMinuto(5); await alMinuto(6); assert.equal(s.rung.length, 1); assert.deepEqual([await alMinuto(7), await alMinuto(8), await alMinuto(9)], [UNA, UNA, NADA], "twice without anything, again");
  quieto(); await alMinuto(20); await alMinuto(21); env[COPIES[0]] = "0"; assert.ok((await alMinuto(22)).includes("cron_pending")); env[COPIES[0]] = "1";
  quieto(); await alMinuto(30); await alMinuto(31); cron("whole:minute", 0); assert.ok((await alMinuto(32)).includes("provincias"), "the hour");
  for (const malo of ["x", "{}", "[]", `{"at":${realNow() + 1e9},"of":"","n":9}`]) { quieto(); await alMinuto(40); await alMinuto(41); cron("still", malo); assert.deepEqual(await alMinuto(42), UNA, malo); }
  // Noted by a clock that is ahead, and a cron that stopped for a while: two questions again.
  const nota = () => JSON.parse(s.datos.sql.prepare("select v from cron_state where k='still'").get().v); quieto(); await alMinuto(50); await alMinuto(51); cron("still", JSON.stringify({ ...nota(), at: Date.now() + 5 * 60_000 })); assert.deepEqual(await alMinuto(52), UNA);
  quieto(); await alMinuto(53); await alMinuto(54); assert.equal(nota().n, 2); await alMinuto(57); assert.equal(nota().n, 1); assert.deepEqual([await alMinuto(58), await alMinuto(59)], [UNA, NADA]);
  // A copy that changed is also work.
  await alMinuto(60); await s.pg.exec("insert into provincias(id,name) values('sj','San José')"); await alMinuto(61); await alMinuto(62); assert.ok(s.datos.sql.prepare("select 1 from provincias where id='sj'").get()); assert.ok(nota().n < 2);
});
test("`quiet`: a minute that did not ask does not say that the database is up", async () => {
  const abajo = () => JSON.parse([...s.r2.values()][0] ?? "null"); quieto(); await alMinuto(0); await alMinuto(1); s.down = true; assert.deepEqual(await alMinuto(2), NADA); assert.equal(abajo(), null);
  for (const m of [3, 4, 5]) await alMinuto(m).catch(() => {}); assert.equal(abajo().down, true, "the third one that asks"); s.down = false; await alMinuto(6); assert.equal(abajo().down, true); await alMinuto(7); assert.equal(abajo().down, false, "the second, and it was asked");
  quieto(); await alMinuto(10); await alMinuto(11); const k = [...s.r2.keys()][0]; s.r2.set(k, JSON.stringify({ down: true, fails: 0, oks: 1, checkedAt: Date.now(), since: 1 })); assert.deepEqual(await alMinuto(12), NADA); assert.equal(abajo().down, true);
});
test("`quiet` comparing: it asks every minute, and counts when not asking would have been late", async () => {
  const cuenta = () => ["rest:right", "rest:late"].map((k) => Number(s.datos.sql.prepare("select v from cron_state where k=?").get(k).v)); quieto("compare"); for (const m of [0, 1, 2, 3]) assert.deepEqual(await alMinuto(m), UNA); assert.deepEqual(cuenta(), [2, 0]);
  await notice(64); await alMinuto(4); assert.equal(s.rung.length, 1, "in its minute, as before"); assert.deepEqual(cuenta(), [2, 1]);
});

// ── The full round of each hour, from the copies of the queues (section 11) ──
const QUEUES = ["envios", "actividad"], HOUR = 56 * 60_000;
/** The copies of the two queues, with their real notes (809, 822, 926), filled and read by the minute. */
const withCopies = async (hour = "on") => {
  const { AREAS: all, TABLES, WITHDRAWN_COLUMNS } = await bundler({})("export * from './src/lib/data-d1/tables';"), kinds = { num: "integer", bool: "boolean", json: "jsonb" };
  for (const a of ["resenas", "envios", "actividad", "costos"]) for (const t of tablasDe(all, a)) {
    const cols = Object.entries(enLaFuente(TABLES, WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${/_at$/.test(c) ? "timestamptz" : kinds[k] ?? (k === "date" ? "date" : k === "id" ? "uuid" : "text")}`);
    await s.pg.exec(`create table if not exists ${t}(${cols});${cols.map((c) => `alter table ${t} add column if not exists ${c};`).join("")}`);
  }
  await s.pg.exec(migration("809")); await s.pg.exec(migration("822")); await s.pg.exec(SQL926); await s.pg.exec("grant all on all tables in schema public to service_role");
  for (const a of QUEUES) { env[all[a].sync] = process.env[all[a].sync] = "1"; }
  cron("more", "all"); for (const t of ["minute", "email", "meta", "push"]) cron(`whole:${t}`, realNow());
  for (let i = 0; i < 6; i++) { offset += 60_000; await minute(QUIET_MINUTE); } for (const a of QUEUES) assert.equal(state.datos(a, "complete"), "1", a);
  cron("hour", hour); for (const t of ["email", "meta"]) cron(`full:${t}`, realNow());
};
const kept = (k) => s.datos.sql.prepare("select v from cron_state where k=?").get(k)?.v;
/** An hour later: the minute first, as always, and the three rounds. What the rounds ask. */
const hourLater = async (h = 1) => { offset = h * HOUR + 10 * 60_000; await minute(QUIET_MINUTE); offset += 1000; await minute(QUIET_MINUTE); const r = {}; for (const q of ["push", "email", "meta"]) r[q] = await during(async () => assert.equal((await call(q)).status, 200)); return r; };
const FULL = { push: 1, email: 7, meta: 2 }, sizes = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.length])), NONE = { push: 0, email: 0, meta: 0 };

test("`hour`: off, the round of each hour is whole; on, D1 says that nothing is left and it asks nothing; off again at once", async () => {
  await withCopies("off"); s.datos.sql.exec("delete from cron_state where k like 'full:%'"); assert.deepEqual(sizes(await hourLater(1)), FULL); cron("hour", "on"); assert.deepEqual(sizes(await hourLater(2)), { ...FULL, push: 0 }, "the first one is whole: nobody knows when the last was"); assert.ok(Number(kept("full:email")) > 0);
  assert.deepEqual(sizes(await hourLater(3)), NONE); assert.deepEqual(sizes(await hourLater(4)), NONE); cron("hour", "off"); assert.deepEqual(sizes(await hourLater(5)), FULL);
  cron("hour", "on"); assert.deepEqual(sizes(await hourLater(6)), NONE); s.datos.sql.exec(read("docs/infra/rollback/d1_0072_cron_hour.sql")); assert.deepEqual(sizes(await hourLater(7)), FULL, "undone");
});

test("`hour`: whatever the copy says, one round of each six hours is whole", async () => {
  await withCopies(); const n = []; for (let h = 1; h <= 14; h++) n.push(sizes(await hourLater(h)).email); assert.deepEqual(n.map((x) => x > 0 ? 1 : 0), [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1], "each 56 minutes here");
});

test("`hour`: what the question misses, and the copy has, leaves in that hour as before", async () => {
  await withCopies(); const wrong = (x) => (x === "cron_pending" ? Response.json({ push: false, email: false, meta: false, areas: QUEUES, professionals: false, directory: false }) : null);
  await mailed("missed"); await conversion("missed"); s.broken = wrong; const r = await hourLater(1); assert.ok(r.email.length >= 7, String(r.email)); assert.ok(r.meta.length >= 2); assert.deepEqual([s.mails, s.sold.length], [["missed"], 1]);
  // Also what is not due yet, or was left halfway: the hour does not decide, the round does.
  s.broken = () => null; await mail("later", "update email_deliveries set available_at=now()+interval '20 days',expires_at=now()+interval '30 days' where event_key='later'"); s.broken = wrong; assert.equal((await hourLater(2)).email.length, 7); assert.deepEqual(s.mails, ["missed"]);
});

test("`hour`: what arrives after the minute looked leaves with the next one, once", async () => {
  await withCopies(); offset = HOUR + 11 * 60_000; await minute(QUIET_MINUTE); offset += 1000; await minute(QUIET_MINUTE); await mailed("just after"); await conversion("just after"); assert.deepEqual([(await during(() => call("email"))).length, (await during(() => call("meta"))).length], [0, 0]); assert.deepEqual([kept("owed:email"), kept("owed:meta")], ["1", "1"]);
  offset += 60_000; await Promise.all([minute(QUIET_MINUTE), minute(QUIET_MINUTE)]); assert.deepEqual([s.mails, s.sold.length], [["just after"], 1]);
});

test("`hour`: any doubt is the whole round: a copy that is old, incomplete, held, of another database, off or without its table; no minute; D1 that fails", async () => {
  await withCopies(); let h = 1; const set = (k, v) => QUEUES.forEach((a) => s.datos.sql.prepare("insert into copy_state(area,k,v) values(?,?,?) on conflict(area,k) do update set v=excluded.v").run(a, k, String(v)));
  const doubt = async (name, make, undo) => {
    h++; offset = h * HOUR; for (const t of ["email", "meta"]) { cron(`full:${t}`, Date.now()); cron(`whole:${t}`, 0); } await minute(QUIET_MINUTE); offset += 1000; await minute(QUIET_MINUTE); await make();
    const r = {}; for (const q of ["email", "meta"]) r[q] = (await during(() => call(q))).length; assert.deepEqual(r, { email: 7, meta: 2 }, name); await undo?.();
  };
  await doubt("old", () => set("fresh_at", Date.now() - 181_000)); await doubt("of the future", () => set("fresh_at", Date.now() + 60_000)); await doubt("incomplete", () => set("complete", 0), () => set("complete", 1)); await doubt("being compared", () => set("walk_on", 1), () => set("walk_on", 0));
  await doubt("held", () => set("hold", 5), () => set("hold", 0)); await doubt("another database", () => set("source", "otra.supabase.co"), () => set("source", HOST)); await doubt("no minute", () => { offset += 151_000; }); await doubt("the minute found something", () => cron("calm", JSON.stringify({ at: Date.now(), no: [] })));
  await doubt("off", () => { process.env.SENDS_D1_SYNC = process.env.ACTIVITY_D1_SYNC = "0"; }, () => { process.env.SENDS_D1_SYNC = process.env.ACTIVITY_D1_SYNC = "1"; });
  await doubt("a state that nobody knows", () => { s.datos.sql.exec("insert into email_deliveries(_k,_h,_at,_seen,id,status) values('x','x',0,0,'x','nuevo');insert into growth_conversion_events(_k,_h,_at,_seen,event_id,status) values('x','x',0,0,'x',null)"); }, () => { s.datos.sql.exec("delete from email_deliveries where _k='x';delete from growth_conversion_events where _k='x'"); });
  await doubt("without its table", () => { s.datos.sql.exec("alter table email_deliveries rename to a;alter table growth_conversion_events rename to b"); }, () => { s.datos.sql.exec("alter table a rename to email_deliveries;alter table b rename to growth_conversion_events"); });
  assert.deepEqual(["whole:email", "full:email"].map((k) => Number(kept(k)) === Date.now() || Date.now() - Number(kept(k)) < 60_000), [true, true], "a failure of the copy does not make every round whole");
  // The pushes: only while the minute has done its own whole round.
  h++; offset = h * HOUR; await minute(QUIET_MINUTE); offset += 1000; await minute(QUIET_MINUTE); cron("whole:push", 0); assert.equal((await during(() => call("push"))).length, 0); cron("whole:push", 0); cron("whole:minute", Date.now() - 61 * 60_000); assert.equal((await during(() => call("push"))).length, 1);
  const { batch, prepare } = s.datos; s.datos.prepare = () => { throw new Error("D1 down"); }; assert.equal((await during(() => call("email"))).length, 7); Object.assign(s.datos, { batch, prepare });
  for (const q of ["push", "email", "meta"]) { cron(`whole:${q}`, 0); assert.equal((await call(q, "otro")).status, 401); }
});

test("`hour`: the data of a conversion that was sent a day ago is still erased in its hour", async () => {
  await withCopies(); await conversion("sent"); await s.pg.exec("update growth_conversion_events set status='sent',sent_at=now()-interval '23 hours 30 minutes' where event_id='sent'"); s.broken = (x) => (x === "cron_pending" ? Response.json({ push: false, email: false, meta: false, areas: QUEUES, professionals: false, directory: false }) : null);
  assert.ok((await hourLater(1)).meta.includes("expire_growth_conversion_payloads")); assert.deepEqual((await hourLater(2)).meta, [], "it had its round");
});

test("`hour` comparing: the round is whole and it is counted whether the database said the same", async () => {
  await withCopies("compare"); const r = await hourLater(1); assert.deepEqual(sizes(r), { push: 2, email: 8, meta: 3 }); assert.deepEqual([kept("hour:right"), kept("hour:wrong")], ["3", "0"]);
  // One that reached the database after the minute: the copy did not know, and it leaves now, as before.
  offset = 2 * HOUR + 10 * 60_000; await minute(QUIET_MINUTE); offset += 1000; await minute(QUIET_MINUTE); await mailed("now"); await call("email"); assert.deepEqual([kept("hour:right"), kept("hour:wrong"), s.mails.length], ["3", "1", 1]);
});

/** Every request to Supabase of the scheduled jobs in `minutes`, with nobody using the site. */
const quietDay = async (minutes, value) => {
  env.CRON_ONE_QUESTION = process.env.CRON_ONE_QUESTION = value; const start = Date.UTC(2026, 11, 26, 6), total = {}; offset = start - realNow(); for (const t of ["state", "pro_state"]) s.dir.sql.prepare(`update ${t} set v=? where k in('walk_done_at','fresh_at')`).run(String(start - 21 * 3_600_000)); s.datos.sql.prepare("update copy_state set v=? where k in('walk_done_at','fresh_at')").run(String(start - 21 * 3_600_000));
  const add = async (who, work) => { for (const x of await during(work)) { const k = `${who}`; (total[k] ??= {})[x] = ((total[k] ??= {})[x] ?? 0) + 1; } };
  for (let m = 0; m < minutes; m++) { offset = start + m * 60_000 - realNow(); await add("minute", () => minute(start + m * 60_000)); if (m % 10 === 0) for (const r of ["push", "email", "meta"]) await add(r, () => call(r)); }
  return Object.assign(total, { all: Object.values(total).flatMap((t) => Object.values(t)).reduce((a, b) => a + b, 0) });
};
test("an hour without anybody costs less than a third", { timeout: 600_000 }, async () => {
  const minutes = process.env.COUNT ? 1440 : 60, before = await quietDay(minutes, "0"); for (const t of ["minute", "email", "meta"]) cron(`whole:${t}`, 0); const now = await quietDay(minutes, "1");
  for (const t of ["minute", "email", "meta", "push"]) cron(`whole:${t}`, 0); cron("more", "all"); const least = await quietDay(minutes, "1");
  for (const t of ["minute", "email", "meta", "push"]) cron(`whole:${t}`, 0); cron("quiet", "on"); const rested = await quietDay(minutes, "1");
  // The same day with the copies of the two queues, before and after `hour`.
  if (process.env.COUNT) {
    offset = 0; cron("quiet", "off"); await withCopies("off"); cron("quiet", "on"); const day = async (hour) => { cron("hour", hour); for (const t of ["whole:minute", "whole:email", "whole:meta", "whole:push", "full:email", "full:meta"]) cron(t, 0); return quietDay(minutes, "1"); };
    process.stderr.write(`${JSON.stringify({ whole: await day("off"), hour: await day("on") }, null, 1)}\n`);
  }
  if (process.env.COUNT) process.stderr.write(`${JSON.stringify({ before, now, least, rested }, null, 1)}\n`);
  assert.ok(now.all < before.all / 3, `${before.all} -> ${now.all}`); assert.ok(least.all < now.all - 15, `${now.all} -> ${least.all}`); assert.ok(rested.all < least.all * 0.75, `${least.all} -> ${rested.all}`);
});
