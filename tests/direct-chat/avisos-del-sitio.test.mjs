// Run: node --test tests/direct-chat/avisos-del-sitio.test.mjs
// The notices that triggers gave, given by the site (docs/infra/avisos-del-sitio.md): the triggers of 257, 660 and 775 and 847 and 857 as shipped, the route
// of the applications and the job of the minute, on an in-memory Postgres. Never a hosted database.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, before, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { ADMIN, ANA, CLARA, EVA, LUIS, NADIE, OTTO, P_EVA, admin, app, asked, base, call, many, migration, more, pg, rebuild, start, uid } from "./_empleos.mjs";

const SITE = "NOTICES_FROM_SITE", part = (sql, re) => { const m = re.exec(sql); assert.ok(m, String(re)); return m[0]; }, CV = uid(800);
more.real = /^@\/lib\/notifications\/(avisar|primero|del-sitio)/;
Object.assign(more.stubs, { "@/lib/after-response": "export const despuesDeResponder=(p)=>{globalThis.__later.push(p);};", "@/lib/push/worker": "export const drainPushOutbox=async()=>{globalThis.__pushed.push('drain')},normalizePushDrainLimit=()=>1;export class PushWorkerError extends Error{};",
  "@/lib/push/firebase-admin": "export class FirebasePushReadinessError extends Error{};export const verifyFirebasePushCredentials=async()=>{};", "@/lib/push/worker-auth": "export const isAuthorizedPushWorkerRequest=(r)=>r.headers.get('authorization')==='Bearer s';",
  "@/lib/push/cola": "", "@/lib/direct-chat/buzon": "", "@/lib/projects/propuesta-primero": "",
  "@/lib/realtime/emitir": "export const avisar=(p,...s)=>{globalThis.__told.push([p,s[0].tema]);},avisarMensaje=()=>{},avisarCopiado=()=>{};" });
more.source = ";export * as site from './src/lib/notifications/del-sitio';export * from './src/lib/notifications/del-sitio-minuto';export * as drainRoute from './src/app/api/internal/push/drain/route';export {askMinute} from './src/lib/cron/pending';";
let on857, before857;
before(async () => {
  await rebuild(); const db = new PGlite({ loadDataDir: base.after }), m = migration("257");
  await db.exec(`alter table notifications add constraint n_user foreign key(user_id) references profiles(id) on delete cascade;create table reports(id uuid primary key default gen_random_uuid(),status text);create table support_tickets(id uuid primary key default gen_random_uuid(),status text,topic text,professional_id uuid);
   create table support_ticket_messages(id uuid primary key default gen_random_uuid(),ticket_id uuid,sender_role text);
   ${part(m, /create unique index if not exists admin_attention_event_once[\s\S]*?;/)}${part(m, /create or replace function public\.notify_admin_attention[\s\S]*?end \$\$;/)}${part(m, /create or replace function public\.capture_admin_attention[\s\S]*?end \$\$;/)}
   ${["reports", "support_tickets", "support_ticket_messages"].map((t) => `create trigger capture_admin_attention after insert${t.endsWith("messages") ? "" : " or update"} on ${t} for each row execute function capture_admin_attention();`).join("")}
   `); await db.exec(migration("268")); await db.exec(migration("847"));
  before857 = await db.dumpDataDir("none"); await db.exec(migration("857")); on857 = await db.dumpDataDir("none"); await db.close();
});
const begin = async (dir = on857) => {
  delete process.env[SITE]; Object.assign(process.env, { PUSH_WORKER_SECRET: "s" }); await start(dir); Object.assign(globalThis, { __later: [], __pushed: [], __told: [] });
  // As the store asks: what was already there is left, and the ids of what went in come back.
  const { from } = globalThis.__db; globalThis.__db.from = (t) => { const q = from(t); if (t === "notifications") q.upsert = (rows, o) => { assert.deepEqual(o, { onConflict: "id", ignoreDuplicates: true }); const all = [rows].flat(), set = Object.keys(all[0]); return { select: async () => { asked.push("upsert notifications"); if (globalThis.__down?.(all)) return { data: null, error: { message: "down" } }; try { return { data: await many(`insert into notifications(${set}) select ${set} from jsonb_populate_recordset(null::notifications,$1) on conflict(id) do nothing returning id`, [JSON.stringify(all)]), error: null }; } catch (e) { return { data: null, error: { message: e.message, code: e.code } }; } } }; }; return q; };
  globalThis.__down = null; await admin(`insert into cv_documents(id,user_id,tipo,titulo,datos) values('${CV}','${LUIS}','cv','Mi CV','{"cv":{"nombre":"Luis"}}')`);
};
beforeEach(() => begin()); after(() => pg?.close());
const live = (g, v = true) => admin(`update notice_sites set live=${v} where grp='${g}'`), dues = () => many("select * from notice_dues order by created_at,id"), due = () => admin("update notice_dues set next_at=now(),taken_until=now()");
const settle = async () => { for (let i = 0; i < 4; i++) await Promise.all(globalThis.__later.splice(0)); };
const minute = (nothing) => app.runSiteNotices(async (r) => app.drainRoute.POST(r), process.env, {}, nothing);
const given = async (ids = new Map()) => (await many("select user_id,type,title,message,data,read from notifications order by type,title,message,user_id")).map((r) => JSON.parse(JSON.stringify(r).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (x) => (x.endsWith("-0000-4000-8000-000000000000") ? x : ids.get(x) ?? ids.set(x, "new").get(x)))));
const apply = (who, job) => { const f = new FormData(); for (const [k, v] of Object.entries({ jobId: job, cvSource: "builder", cvDocumentId: CV, answers: "[]" })) f.set(k, v); return call(who, "applications", "POST", { body: f }); };
const change = (who, id, status) => call(who, "applications", "PATCH", { body: { id, status } });
const STATES = ["reviewing", "shortlisted", "submitted", "hired", "rejected"];
/** Everything that can happen to an application, and what the team hears. */
const life = async (step = async () => {}) => {
  for (const job of [101, 105]) { if (job === 101) await admin(`delete from job_applications where id='${uid(202)}'`); else await admin(`delete from job_applications where id='${uid(206)}'`); const r = await apply(LUIS, uid(job)); assert.equal(r.status, 200, JSON.stringify(r)); await step(); }
  for (const status of STATES) { assert.equal((await change(EVA, uid(201), status)).status, 200); await step(); } assert.equal((await change(CLARA, uid(205), "hired")).status, 200); await step();
  assert.equal((await change(ANA, uid(201), "withdrawn")).status, 200); await step(); assert.equal((await change(ANA, uid(205), "withdrawn")).status, 200); await step();
  await admin(`update job_applications set status='withdrawn' where id='${uid(204)}'`); // without a name
  await admin(`insert into reports(id,status) values('${uid(301)}','open');insert into support_tickets values('${uid(302)}','open','x',null);insert into support_ticket_messages values('${uid(303)}','${uid(302)}','user');insert into support_ticket_messages values('${uid(304)}','${uid(302)}','user')`); await settle();
};

test("the same notices given by the database and by the site, one for each person", async () => {
  await begin(before857); await life(); const expected = await given(); assert.equal(expected.length, 16); assert.ok(globalThis.__pushed.length > 5);
  // 857 with everything off: the database, and nobody asks for anything new.
  await begin(); await life(); assert.deepEqual(await given(), expected); assert.deepEqual(await dues(), []); assert.ok(!asked.includes("notice_dues_take"));
  // The site ready, and the database still giving them: the same.
  await begin(); process.env[SITE] = "1"; await life(settle); await minute(); assert.deepEqual(await given(), expected);
  // The site gives them, one after another.
  await begin(); process.env[SITE] = "1"; await live("postulaciones"); await live("equipo"); await life(settle); assert.equal(await count("notifications where type<>'admin_attention'"), 12); await due(); assert.equal(await minute(), "done"); assert.deepEqual(await given(), expected); assert.deepEqual(await dues(), []);
  assert.ok(globalThis.__told.some(([p]) => Array.isArray(p) && p.includes(ADMIN)));
  // Nobody tells at once: the job of the minute gives them all.
  await begin(); await live("postulaciones"); await live("equipo"); await life(); assert.deepEqual(await given(), []); process.env[SITE] = "1"; await due(); await minute(); assert.deepEqual(await given(), expected); assert.equal(await minute(), "empty");
});
const count = async (what) => Number((await many(`select count(*) n from ${what}`))[0].n);

test("two at once, a cut halfway and a repeat leave one notice", async () => {
  process.env[SITE] = "1"; await live("postulaciones"); await admin(`update job_applications set status='hired' where id='${uid(201)}'`); assert.equal((await dues()).length, 1);
  await Promise.all([app.site.contarNotas(globalThis.__db, uid(201)), app.site.contarNotas(globalThis.__db, uid(201)), app.site.contarNotas(globalThis.__db)]); assert.equal(await count("notifications"), 1); assert.deepEqual(await dues(), []);
  // Told, and it stopped before closing the note.
  await admin(`update job_applications set status='rejected' where id='${uid(201)}'`); const [note] = await dues(); const { from } = globalThis.__db; globalThis.__db.from = (t) => (t === "notice_dues" ? { delete: () => ({ in: async () => ({ error: { message: "cut" } }) }) } : from(t)); await app.site.contarNotas(globalThis.__db, uid(201)); globalThis.__db.from = from;
  assert.equal(await count("notifications"), 2); assert.equal((await dues()).length, 1); assert.equal(await count(`notifications where id='${note.id}'`), 1); assert.equal(await app.site.contarNotas(globalThis.__db, uid(201)), 0, "it is taken"); await due(); await minute(); assert.equal(await count("notifications"), 2); assert.deepEqual(await dues(), []);
});

test("Supabase does not take the notice: it stays noted, later each time, and does not hold back the others", async () => {
  process.env[SITE] = "1"; await live("postulaciones"); await admin(`update job_applications set status='hired' where id in('${uid(201)}','${uid(204)}')`); globalThis.__down = (rows) => rows[0].user_id === ANA; await due(); await minute(); assert.equal(await count("notifications"), 1); let [left] = await dues(); assert.equal(left.user_id, ANA); assert.equal(left.tries, 1);
  const waits = []; for (let i = 0; i < 7; i++) { waits.push(Math.round((left.next_at - Date.now()) / 60_000)); await due(); await minute(); [left] = await dues(); } assert.deepEqual(waits, [1, 2, 4, 8, 16, 30, 30]); globalThis.__down = null; assert.equal(await count("notifications"), 1); await due(); await minute(); assert.equal(await count("notifications"), 2); assert.deepEqual(await dues(), []);
  // Somebody who left, and a kind that this version does not know.
  await admin(`update job_applications set status='submitted' where id in('${uid(201)}')`); await admin(`delete from profiles where id='${ANA}'`); assert.deepEqual(await dues(), []); await admin(`insert into notice_dues(user_id,kind,data) values('${LUIS}','otra','{}')`); await due(); await minute(); assert.equal((await dues()).length, 1);
});

test("only what is due, whoever is still here, and never oneself or a closed account of the team", async () => {
  process.env[SITE] = "1"; await live("postulaciones"); await live("equipo"); await admin(`update job_applications set status='hired' where id='${uid(201)}'`); assert.equal(await app.site.contarNotas(globalThis.__db), 0, "not due yet"); assert.equal((await dues()).length, 1);
  // The account leaves between taking the note and giving the notice: nothing to give, and nothing left to repeat.
  await admin(`insert into notice_dues(id,user_id,kind,data) values('${uid(990)}','${NADIE}','postulacion-estado','{}')`); await due(); const { rpc } = globalThis.__db; globalThis.__db.rpc = async (...a) => { const r = await rpc(...a); await admin(`delete from auth.users where id='${NADIE}'`); return r; }; let errors = 0; const { error } = console; console.error = () => { errors++; }; await minute(); console.error = error; globalThis.__db.rpc = rpc; assert.equal(errors, 0); assert.equal(await count("notifications"), 1); assert.deepEqual(await dues(), []);
  // Whoever applies to a job of their own hears only that it was sent (the route does not let it happen; the trigger of 775 says the same).
  await admin(`insert into job_applications(id,job_id,applicant_id,status) values('${uid(991)}','${uid(101)}','${EVA}','submitted')`); assert.deepEqual((await dues()).map((d) => d.kind), ["postulacion-enviada"]); await admin("delete from notice_dues");
  await admin(`update profiles set role='admin',is_disabled=true where id='${LUIS}';select notify_admin_attention('z','x','/x')`); assert.deepEqual((await dues()).map((d) => d.user_id), [ADMIN]);
});

test("going back without a deployment: what happens from then on is given by the database, and what was noted is told", async () => {
  process.env[SITE] = "1"; await live("postulaciones"); await live("equipo"); await admin(`update job_applications set status='hired' where id='${uid(201)}';insert into reports(id,status) values('${uid(301)}','open')`); await live("postulaciones", false); await live("equipo", false); await admin(`update job_applications set status='rejected' where id='${uid(201)}'`);
  assert.equal(await count("notifications"), 1); await due(); await minute(); assert.deepEqual((await given()).map((n) => n.title).sort(), ["Actualización de su postulación", "Actualización de su postulación", "Nuevo reporte por revisar"]);
  // The team hears an event once, whoever gave it first.
  await live("equipo"); await admin(`select notify_admin_attention('report:${uid(301)}','x','/x')`); assert.deepEqual(await dues(), []); await admin("select notify_admin_attention('k','x','/x');select notify_admin_attention('k','x','/x')"); assert.equal((await dues()).length, 1); await admin(`insert into notifications(user_id,type,title,message,data) values('${ADMIN}','admin_attention','x','x','{"admin_event_key":"k"}')`); await due(); await minute(); assert.deepEqual(await dues(), []); assert.equal(await count("notifications where data->>'admin_event_key'='k'"), 1);
});

test("the variable in 0: the minute goes on with what is noted; never set, nobody asks", async () => {
  await live("postulaciones"); await admin(`update job_applications set status='hired' where id='${uid(201)}'`); await due(); for (const never of [undefined, ""]) { if (never === undefined) delete process.env[SITE]; else process.env[SITE] = never; asked.length = 0; assert.equal(await minute(), "off"); assert.deepEqual(asked, []); }
  process.env[SITE] = "0"; assert.equal(await minute(), "done"); assert.equal(await count("notifications"), 1); assert.deepEqual(await dues(), []); assert.equal(await minute(), "empty");
  // The deployment says which of the three it is.
  const dir = mkdtempSync(join(tmpdir(), "avisos-")), says = (v) => { const f = join(dir, "w.json"); writeFileSync(f, '{"d1_databases": [], "vars": {}}'); execFileSync("node", ["scripts/cloudflare/data-d1-binding.mjs", f], { env: { PATH: process.env.PATH, DATA_D1_DATABASE_ID: uid(5).replace("00000005", "abcdef01"), ...(v !== undefined && { [SITE]: v }) } }); return /"DATOS_D1_INTERRUPTORES": "NOTICES_FROM_SITE=(.*?)"/.exec(readFileSync(f, "utf8"))?.[1]; };
  assert.deepEqual([undefined, "", "0", "1"].map(says), [undefined, undefined, "0", "1"], "never set is not written"); rmSync(dir, { recursive: true });
});

test("nobody else reads or takes what is to be told, and the fact is not saved without its note", async () => {
  await live("postulaciones"); await admin(`update job_applications set status='hired' where id='${uid(201)}'`);
  for (const role of ["anon", "authenticated"]) for (const q of ["select * from notice_dues", "select * from notice_sites", "select notice_dues_take()", "select notices_from_site('equipo')", "delete from notice_dues"]) { await pg.exec(`reset role;set role ${role}`); await assert.rejects(many(q), /permission denied/, `${role} ${q}`); } await pg.exec("reset role;set role service_role");
  await assert.rejects(many("update notice_sites set live=false"), /permission denied/); assert.equal((await app.drainRoute.POST(new Request("https://x.test", { method: "POST", body: '{"avisos":true}' }))).status, 401);
  // The other parties: the answer to somebody else is the same as always, and leaves no note.
  const was = (await dues()).length; for (const [who, id] of [[NADIE, 201], [OTTO, 201], [LUIS, 201], [null, 201]]) assert.ok([401, 404].includes((await change(who, uid(id), "rejected")).status)); assert.equal((await dues()).length, was);
  await admin("alter table notice_dues add constraint no check(false) not valid"); assert.equal((await change(EVA, uid(201), "rejected")).status, 500); assert.equal((await many(`select status from job_applications where id='${uid(201)}'`))[0].status, "hired");
});

test("the minute asks only when there is something", async () => {
  const quiet = async (queues) => (await many("select cron_pending('{}',false,false,$1::text[]) j", [queues]))[0].j; assert.deepEqual(await quiet(["notices"]), { notices: false }); await live("postulaciones"); await admin(`update job_applications set status='hired' where id='${uid(201)}'`); assert.deepEqual(await quiet(["notices"]), { notices: false }, "the site has twenty seconds first"); await due(); assert.deepEqual(await quiet(["notices", "email"].slice(0, 1)), { notices: true }); await assert.rejects(quiet(["x"]));
  // The question of the minute carries it only with the variable.
  const queues = []; const { fetch } = globalThis, envQ = { CRON_ONE_QUESTION: "1", SUPABASE_SERVICE_ROLE_KEY: "k", NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co", DATOS_D1: globalThis.__d1 }; globalThis.__d1.sql.exec("update cron_state set v='all' where k='scope'"); globalThis.fetch = async (_u, o) => { const b = JSON.parse(o.body); queues.push(b.p_queues); return Response.json(await quiet(b.p_queues.filter((q) => q === "notices"))); };
  const ask = async (env) => { let r; for (let i = 0; i < 3 && !r; i++) r = await app.askMinute(env, false); return r; }; assert.equal("notices" in (await ask(envQ)), false); assert.equal((await ask({ ...envQ, [SITE]: "1" })).notices, false); await admin("delete from notice_dues"); assert.equal((await ask({ ...envQ, [SITE]: "1" })).notices, true); assert.equal((await ask({ ...envQ, [SITE]: "0" })).notices, true); assert.equal("notices" in (await ask({ ...envQ, [SITE]: "" })), false); globalThis.fetch = fetch; assert.deepEqual([...new Set(queues.map(String))], ["", "notices"]);
  assert.equal(await minute(), "off"); process.env[SITE] = "1"; asked.length = 0; assert.equal(await minute(true), "empty"); assert.deepEqual(asked, []); await assert.rejects(app.runSiteNotices(async () => new Response("", { status: 500 }), process.env, {})); delete process.env.PUSH_WORKER_SECRET; await assert.rejects(minute(), /not_configured/);
  const w = readFileSync("cloudflare-worker.js", "utf8"); assert.match(w, /runSiteNotices\(handler\.fetch, env, ctx, quiet\?\.notices\)/); assert.match(w, /noticed === "done" \|\| digest/); assert.match(w, /noticed === "done" \? undefined : quiet\?\.areas/); assert.match(readFileSync("scripts/cloudflare/data-d1-binding.mjs", "utf8"), /NOTICES_FROM_SITE/); assert.match(readFileSync(".github/workflows/cloudflare-compatibility.yml", "utf8"), /NOTICES_FROM_SITE: \$\{\{ vars\.NOTICES_FROM_SITE \}\}/);
});

test("902: only the service turns a group on or off, and only one that exists; undone, each stays as it was", async () => {
  await begin(); await pg.exec(`reset role;${migration("902")}`); const now = () => admin("select 1").then(() => many("select grp,live from notice_sites order by grp")), as = (role) => pg.exec(`reset role;set role ${role}`), turn = (g, v) => many("select notice_site_set($1,$2) j", [g, v]);
  for (const role of ["anon", "authenticated"]) { await as(role); await assert.rejects(turn("equipo", true), /permission denied/, role); } await as("service_role"); await assert.rejects(many("update notice_sites set live=true"), /permission denied/);
  assert.deepEqual((await turn("postulaciones", true))[0].j, { group: "postulaciones", live: true }); assert.deepEqual(await now(), [{ grp: "equipo", live: false }, { grp: "postulaciones", live: true }]);
  await as("service_role"); for (const [g, v] of [["otro", true], [null, true], ["equipo", null]]) await assert.rejects(turn(g, v), /Unknown group|Invalid switch/); assert.equal((await turn("postulaciones", false))[0].j.live, false); await turn("equipo", true);
  await pg.exec(`reset role;${readFileSync("docs/infra/rollback/902_notice_site_switch.sql", "utf8")}`); assert.deepEqual(await many("select grp from notice_sites where live"), [{ grp: "equipo" }]); await assert.rejects(turn("equipo", false), /does not exist/);
});

test("the queries of a change of state, and undoing 857", async () => {
  const count = async (site) => { await begin(); if (site) { process.env[SITE] = "1"; await live("postulaciones"); } asked.length = 0; await change(EVA, uid(201), "hired"); const during = asked.length; await settle(); return [during, asked.length]; }; const [a, b] = [await count(false), await count(true)]; assert.equal(b[1] - a[1], 3); assert.ok(P_EVA);
  await begin(); await live("equipo"); const undo = readFileSync("docs/infra/rollback/857_notices_from_the_site.sql", "utf8"); await pg.exec("reset role"); await assert.rejects(pg.exec(undo), /still to be told/); await pg.exec("rollback;update notice_sites set live=false"); await pg.exec(undo); const bodies = () => many("select proname,prosrc from pg_proc where proname in('notify_job_application_received','notify_job_application_status','notify_admin_attention','cron_pending') order by 1"); const left = await bodies(); assert.equal(await (async () => Number((await many("select count(*) n from pg_class where relname like 'notice_%'"))[0].n))(), 0); await begin(before857); assert.deepEqual(left, await bodies());
});
