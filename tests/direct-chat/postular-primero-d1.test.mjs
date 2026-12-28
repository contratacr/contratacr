// Run: node --test tests/direct-chat/postular-primero-d1.test.mjs
// Applying to a job, saved first in D1 (docs/infra/empleos-d1.md, section 11): the real routes, the tables of 150, 268, 660 and 775 with 828, 837, 857, 858, 859 and 900 as shipped, on
// an in-memory Postgres, and the real D1 tables on SQLite. The chat and the store of files are replaced. Never a hosted database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after, before, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { ADMIN, ANA, CLARA, EVA, HOST, LUIS, NADIE, OTTO, P_EVA, SUSP, admin, app, asked, base, call, copy, job, many, migration, mine, more, on, page, pg, rebuild, rpc, same, send, sent, setState, start, state, uid, who } from "./_empleos.mjs";

const WRITE = "JOBS_D1_WRITE", SITE = "NOTICES_FROM_SITE", CV = uid(800), CARTA = uid(801), CV_NADIE = uid(802), DE_PRO = uid(110), DE_CLIENTE = uid(111), read = (f) => readFileSync(f, "utf8");
more.real = /^@\/lib\/notifications\/(avisar|primero|del-sitio|no-se-guardo)/;
Object.assign(more.stubs, { "@/lib/after-response": "export const despuesDeResponder=(p)=>{globalThis.__later.push(p);};", "@/lib/push/worker": "export const drainPushOutbox=async()=>{},normalizePushDrainLimit=()=>1;export class PushWorkerError extends Error{};",
  "@/lib/push/firebase-admin": "export class FirebasePushReadinessError extends Error{};export const getFirebaseMessaging=()=>null;export const verifyFirebasePushCredentials=async()=>{};", "@/lib/push/worker-auth": "export const isAuthorizedPushWorkerRequest=(r)=>r.headers.get('authorization')==='Bearer s';",
  "@/lib/push/cola": "", "@/lib/direct-chat/buzon": "", "@/lib/projects/propuesta-primero": "", "@/lib/realtime/emitir": "export const avisar=()=>{},avisarMensaje=()=>{},avisarCopiado=()=>{};",
  "@/lib/notifications/volver-a-avisar": "export const puedeVolverAAvisar=async(...x)=>{globalThis.__limits.push(x);return !globalThis.__full;};",
  "@/lib/notifications/aviso-por-correo": "export const avisarPorCorreoSinApp=async()=>{};export const avisarPorCorreo=async(x)=>{globalThis.__mails.add([x.campana,x.destinatarios[0],x.eventId,x.asunto].join('|'));};",
  "@/lib/files": "export const fileBucket=()=>({upload:async(p)=>{globalThis.__files.add(p);return {error:null}},remove:async(l)=>{l.forEach((p)=>globalThis.__files.delete(p));return {}},download:async(p)=>globalThis.__files.has(p)?{data:new Blob(['%PDF']),error:null}:{data:null,error:{}}});",
  "@/lib/cv/file-validation": "export const CV_BUCKET='cv',CV_FILE_MAX=5e6,cvFileType=()=>({extension:'pdf',mime:'application/pdf'});" });
more.source = `;export * as first from './src/lib/data-d1/first';export * as minuteOf from './src/lib/projects/propuestas-minuto';export * as notices from './src/lib/notifications/del-sitio';export * as drainRoute from './src/app/api/internal/push/drain/route';
 export * as documents from './src/app/api/cv/documento/route';export {cargarCandidato} from './src/lib/jobs/candidato-server';export {olvidarPostulaciones} from './src/lib/account-deletion/olvidar';export * as primero from './src/lib/jobs/postular-primero';
 export * as applyPage from './src/app/[locale]/empleos/[id]/postular/page';export {servidorDeDocumentos as asistente,huella} from './src/lib/asistente/flujos/documentos/servidor';`;
let on858, without;
before(async () => {
  await rebuild(); const db = new PGlite({ loadDataDir: base.after });
  await db.exec(`alter table direct_messages add sender_id uuid,add body text;alter table direct_conversations add client_deleted_at timestamptz,add professional_deleted_at timestamptz,add updated_at timestamptz;insert into auth.users values('${uid(10)}');
   create table if not exists whatsapp_contact_followups(id uuid primary key,professional_id uuid,client_id uuid,anonymous_token_hash text,professional_name text,service_name text,contact_method text,status text,contacted_at timestamptz,follow_up_at timestamptz,responded_at timestamptz,created_at timestamptz,updated_at timestamptz);
   create unique index admin_event on notifications(user_id,(data->>'admin_event_key')) where type='admin_attention';create function notify_admin_attention(event_key text,heading text,destination text) returns void language sql as 'select';create function cron_pending(p_areas text[] default '{}',p_professionals boolean default false,p_directory boolean default false,p_queues text[] default '{}') returns jsonb language sql as 'select null::jsonb';`);
  await db.exec(migration("268")); await db.exec(migration("837")); await db.exec(migration("857")); await db.exec("grant all on all tables in schema public to service_role"); without = await db.dumpDataDir("none"); await db.exec(migration("858")); await db.exec("create table projects(id uuid);create table proposals(professional_id uuid,price integer,price_max integer,needs_visit boolean,start_when text,message text)"); await db.exec(migration("859")); await db.exec(migration("900")); on858 = await db.dumpDataDir("none"); await db.close();
});
const LETTER = "Carta Privada De Luis", NAME = "Hoja De Vida De Luis";
const begin = async (dir = on858, files) => {
  for (const k of [WRITE, SITE, "SANCTIONS_D1_SYNC", "SANCTIONS_D1_READ"]) delete process.env[k]; process.env.PUSH_WORKER_SECRET = "s"; await start(dir, files); Object.assign(globalThis, { __later: [], __mails: new Set(), __files: new Set(), __down: false, __cut: null, __limits: [], __full: false }); console.warn = console.error = () => {};
  const db = globalThis.__db, { from, rpc: real } = db, down = { data: null, error: { message: "down" } };
  // Supabase stops answering, everything or one thing; the chat keeps its card, as the function of 660 does.
  const gone = (name) => globalThis.__down || globalThis.__cut?.(name);
  db.from = (t) => { const q = from(t), run = q.run; let write = ""; for (const w of ["insert", "update", "delete"]) { const f = q[w]; q[w] = (...a) => { write = `${w} `; return f(...a); }; } q.run = async () => (gone(write + t) ? down : run()); if (t === "direct_messages") { const { eq } = q; q.eq = (c, v) => eq(c === "card->>applicationId" ? "card->>'applicationId'" : c, v); }
    if (t === "notifications") q.upsert = (rows) => { const all = [rows].flat(), set = Object.keys(all[0]); return { select: async () => ({ data: await many(`insert into notifications(${set}) select ${set} from jsonb_populate_recordset(null::notifications,$1) on conflict(id) do nothing returning id`, [JSON.stringify(all)]), error: null }) }; }; return q; };
  const doit = async (name, a) => {
    if (gone(name)) return down; if (name !== "send_direct_message_atomic") return real(name, a);
    asked.push(name); const [m] = await many("insert into direct_messages(conversation_id,sender_id,body,card) values($1,$2,$3,$4) returning id", [a.p_conversation_id, a.p_sender_id, a.p_body, JSON.stringify(a.p_card)]); return { data: [m], error: null };
  };
  db.rpc = (name, a) => { const go = doit(name, a); return { then: (x, y) => go.then(x, y), maybeSingle: () => go }; };
  await admin(`${[[CV, LUIS, "cv", NAME], [CARTA, LUIS, "carta", LETTER], [CV_NADIE, NADIE, "cv", "Otro"], [uid(803), NADIE, "carta", "Otra"]].map(([id, u, t, x]) => `insert into cv_documents(id,user_id,tipo,titulo,datos) values('${id}','${u}','${t}','Título ${t}','${JSON.stringify({ cv: { nombre: x }, carta: { texto: x } })}')`).join(";")};
   ${job(110)};${job(111, { employer_id: null, employer_profile_id: uid(23), approved_at: "2026-01-01" })};insert into job_application_drafts(user_id,job_id,datos) values('${LUIS}','${DE_PRO}','{}')`);
};
beforeEach(() => begin()); after(() => pg?.close());
const no = async () => { throw new Error("down"); }, broken = () => ({ bind: broken, all: no, run: no, first: no });
const drain = (at = Date.now()) => app.first.drainFirst(globalThis.__d1, async (n, a) => { const r = await globalThis.__db.rpc(n, a); if (r.error) throw new Error(`${n} ${r.error.message}`); return r.data; }, HOST, process.env, () => at);
const lead = async (write = true) => { await on(); if (write) { process.env[WRITE] = "1"; await drain(); assert.equal(state("leads"), "1"); } asked.length = 0; };
const sql = (q, ...a) => globalThis.__d1.sql.prepare(q).all(...a), pending = () => sql("select k,owner from pending_writes"), tells = () => sql("select * from application_tells");
const soon = () => globalThis.__d1.sql.exec("update application_tells set next=0;update pending_writes set next_at=0,lease=0");
const minute = async () => { const r = await app.minuteOf.runApplicationTells(async (q) => app.drainRoute.POST(q), { DATOS_D1: globalThis.__d1, PUSH_WORKER_SECRET: "s" }, {}); await settle(); return r; }, settle = async () => { while (globalThis.__later.length) await Promise.all(globalThis.__later.splice(0)); };
const body = (x) => { const f = new FormData(); for (const [k, v] of Object.entries({ jobId: DE_PRO, cvSource: "builder", cvDocumentId: CV, letterSource: "builder", letterDocumentId: CARTA, note: 'Nota "ñ" 🙂', answers: '[{"id":"q1","respuesta":"Porque sí"}]', ...x })) if (v !== null) f.set(k, v); return f; };
const apply = async (p, x = {}) => { const r = await call(p, "applications", "POST", { body: body(x) }); await settle(); return r; }, upload = () => ({ cvSource: "upload", cvFile: new File(["%PDF-1.4"], "mi.pdf") });
const change = async (p, id, status) => { const r = await call(p, "applications", "PATCH", { body: { id, status } }); await settle(); return r; };
const stored = (id) => many("select to_jsonb(t)-'updated_at' j from job_applications t where id=$1", [id]).then((r) => r[0]?.j), count = async (t, w = "true") => Number((await many(`select count(*) n from ${t} where ${w}`))[0].n);
/** Everything that is left anywhere, without the numbers and the hours that change each time. */
const world = async () => { const ids = new Map(), clean = (v) => JSON.parse(JSON.stringify(v).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (x) => (x.endsWith("-0000-4000-8000-000000000000") ? x : ids.get(x) ?? ids.set(x, `n${ids.size}`).get(x))).replace(/20\d\d-\d\d-\d\dT[\d:.]+(\+00:00|Z)/g, "at"));
  const all = clean([await many("select to_jsonb(t)-'created_at' j from job_applications t order by job_id,applicant_id"), await many("select client_id,professional_id,subject,contexts from direct_conversations order by client_id,professional_id"), await many("select sender_id,body,card from direct_messages order by card->>'jobId',sender_id"), await many("select user_id,type,title,message,data from notifications order by user_id,title,message,data->>'job_id'"), await many("select job_id,user_id from job_application_drafts"), [...globalThis.__mails].sort(), [...globalThis.__files].sort()]); all[5] = all[5].map((m) => m.replace(/\|n\d+\|/, "|n|")).sort(); return all; };

test("off, copying and with D1 first: the same answers, rows, card, notices and e-mail, with documents and with files", async () => {
  const run = async () => { const out = []; for (const [p, x] of [[LUIS, {}], [LUIS, { jobId: DE_CLIENTE, letterSource: "none", note: "" }], [NADIE, { ...upload(), letterSource: "none" }], [LUIS, {}], [EVA, {}], [NADIE, { jobId: uid(102) }], [NADIE, { jobId: uid(108) }], [NADIE, { jobId: uid(999) }], [NADIE, { jobId: DE_CLIENTE }], [NADIE, { jobId: DE_CLIENTE, cvSource: "x" }], [ANA, { jobId: DE_CLIENTE, cvSource: "builder", cvDocumentId: CV }]]) { const r = await apply(p, x); out.push([r.status, r.error, r.field, !!r.conversationId]); } return [out, await world()]; };
  const expected = await run(); assert.deepEqual(expected[0].map((r) => r[0]), [200, 200, 200, 409, 400, 409, 409, 409, 400, 400, 400]);
  await begin(); await lead(false); assert.deepEqual(await run(), expected, "copying"); assert.ok(!asked.includes("area_apply")); await same("copying");
  await begin(); await lead(); assert.deepEqual(await run(), expected, "D1 first"); assert.equal(asked.filter((a) => a === "area_apply").length, 3); assert.ok(!asked.some((a) => a === "insert job_applications")); await same("D1 first"); assert.deepEqual(pending(), []); assert.deepEqual(tells(), []);
  // The site gives the notices (857), and still each one is given once.
  await begin(); await lead(); process.env[SITE] = "1"; await admin("update notice_sites set live=true"); assert.deepEqual(await run(), expected, "with the notices of the site"); assert.equal(await count("notice_dues"), 0);
});

test("the résumé and the letter are never in D1, not even on their way, and only the two parties read them", async () => {
  const texts = () => JSON.stringify(sql("select name from sqlite_master where type='table'").map(({ name }) => sql(`select * from "${name}"`))); await lead(); assert.ok(!texts().includes(NAME));
  globalThis.__cut = (n) => n === "area_apply"; const { applicationId } = await apply(LUIS); const all = texts(); for (const x of [NAME, LETTER, "nombre"]) assert.ok(!all.includes(x), x); const [t] = tells(); assert.deepEqual(JSON.parse(t.data).papers, { cv_source: "builder", cv_document_id: CV, letter_source: "builder", letter_document_id: CARTA });
  // Nobody sees it but whoever sent it. No route gives what names its documents.
  assert.ok((await sent(LUIS)).applications.some((a) => a.id === applicationId)); assert.ok(!JSON.stringify(await sent(LUIS)).includes(CV)); for (const p of [ANA, NADIE]) assert.ok(!JSON.stringify(await sent(p)).includes(applicationId)); for (const p of [EVA, OTTO, CLARA, SUSP]) { assert.ok(!JSON.stringify(await mine(p)).includes(applicationId)); assert.ok(!JSON.stringify(await page(p)).includes(applicationId)); }
  for (const p of [NADIE, OTTO, null]) for (const s of ["hired", "withdrawn"]) assert.ok([401, 404, 503].includes((await change(p, applicationId, s)).status)); assert.equal(pending().length, 1);
  globalThis.__cut = null; soon(); await minute(); const row = await stored(applicationId); assert.equal(row.cv_snapshot.cv.nombre, NAME); assert.equal(row.letter_snapshot.carta.texto, LETTER); assert.ok(!texts().includes(NAME)); assert.deepEqual(tells(), []); assert.ok(JSON.stringify(await mine(EVA)).includes(applicationId));
  const file = async (p) => (await send(p, "file", "GET", { params: { id: applicationId }, query: "?tipo=cv" })).status; for (const p of [NADIE, OTTO, ANA, CLARA]) assert.equal(await file(p), 404); assert.equal(await file(null), 401); assert.notEqual(await file(EVA), 404); assert.notEqual(await file(LUIS), 404);
  for (const role of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${role}`); await assert.rejects(many(`select apply_job_applications('["${DE_PRO}","${LUIS}"]','{}')`), /permission denied/); } await pg.exec("reset role;set role service_role");
});

test("Supabase does not answer: it is saved, whoever publishes knows nothing yet, and it arrives once", async () => {
  await lead(); globalThis.__cut = (n) => n === "area_apply"; const r = await apply(LUIS, {}); assert.equal(r.status, 200); assert.equal(r.conversationId, null); assert.equal(await count("direct_messages"), 0); assert.equal(await count("notifications"), 0); assert.equal(globalThis.__mails.size, 0);
  // Again, from another tab: D1 has one, and nothing is written elsewhere while it cannot be known.
  assert.equal((await apply(LUIS)).status, 503); assert.equal(pending().length, 1); await minute(); assert.equal(tells().length, 1); globalThis.__cut = null; soon();
  await Promise.all([minute(), minute(), drain()]); soon(); await minute(); assert.equal(await count("job_applications", `job_id='${DE_PRO}'`), 1); assert.equal(await count("direct_messages"), 1); assert.equal(await count("notifications", `data->>'application_id'='${r.applicationId}'`), 2); assert.equal(globalThis.__mails.size, 1); assert.equal((await stored(r.applicationId)).conversation_id !== null, true); await same(); assert.deepEqual(tells(), []); assert.equal((await apply(LUIS)).status, 409); assert.equal(await minute(), "empty");
});

const restrict = (id, until) => admin(`delete from moderation_restrictions where user_id='${id}';insert into moderation_restrictions values('${id}','${until}')`), blind = () => { const { from } = globalThis.__db; globalThis.__db.from = (t) => (t === "moderation_restrictions" ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) } : from(t)); };
test("a restricted account does not apply, off and with D1 first; it can withdraw, and apply again when it ends", async () => {
  for (const write of [null, false, true]) {
    const go = async () => { await begin(); if (write !== null) await lead(write); }; await go(); await restrict(LUIS, "2099-01-01"); const was = await world(), r = await apply(LUIS, upload()); assert.equal(r.status, 403); assert.match(r.error, /^Su cuenta tiene una restricción temporal/); assert.deepEqual(await world(), was); if (write) assert.deepEqual(tells(), []);
    assert.match((await call(LUIS, "applications", "POST", { query: "?locale=en", body: body() })).error, /^Your account has/); assert.equal((await change(LUIS, uid(202), "withdrawn")).status, 200); await restrict(LUIS, "2020-01-01"); assert.equal((await apply(LUIS)).status, 200);
    // Restricted between the look and the saving: the database says it, and no file is left.
    await go(); await restrict(LUIS, "2099-01-01"); blind(); const late = await apply(LUIS, upload()); assert.equal(late.status, 403); assert.match(late.error, /restricción temporal/); assert.equal(globalThis.__files.size, 0); assert.equal(await count("job_applications", `job_id='${DE_PRO}'`), 0); if (write) { assert.deepEqual(tells(), []); assert.deepEqual(pending(), []); }
  }
  await begin(); globalThis.__cut = (n) => n === "moderation_restrictions"; assert.equal((await apply(LUIS)).status, 503); assert.equal(await count("job_applications", `job_id='${DE_PRO}'`), 0);
});

test("two minutes at once: what waits is taken by one", async () => {
  await lead(); globalThis.__cut = (n) => n === "send_direct_message_atomic"; await apply(LUIS); soon(); await Promise.all([minute(), minute()]); assert.equal(tells()[0].tries, 1);
});

test("two at once and a repeat leave one application, one card and one notice", async () => {
  await lead(); const all = await Promise.all([apply(LUIS), apply(LUIS), apply(LUIS, upload())]); assert.equal(all.filter((r) => r.status === 200).length, 1); assert.ok(all.every((r) => [200, 409].includes(r.status))); soon(); await minute();
  assert.equal(await count("job_applications", `job_id='${DE_PRO}' and applicant_id='${LUIS}'`), 1); assert.equal(await count("direct_messages"), 1); assert.equal(await count("notifications", `type='job_application'`), 1); await same(); assert.equal([...globalThis.__files].length, all[2].status === 200 ? 1 : 0);
});

test("cut after Supabase has it: the minute finishes, with one card", async () => {
  // Before the card; after the card, before the application says in which conversation.
  for (const cut of [(n) => n === "send_direct_message_atomic", (n) => n === "update job_applications"]) { await begin(); await lead(); globalThis.__cut = cut; const { status, applicationId } = await apply(LUIS); assert.equal(status, 200); assert.equal(tells().length, 1); assert.deepEqual(pending(), []); soon(); await minute(); assert.equal(tells().length, 1); assert.ok(tells()[0].next > Date.now()); globalThis.__cut = null; soon(); assert.equal(await minute(), "done"); assert.equal(await count("direct_messages"), 1); assert.ok((await stored(applicationId)).conversation_id); assert.deepEqual(tells(), []); assert.equal(await count("notifications", "type='job_application'"), 1); }
  // A card that is never accepted is not tried for ever; withdrawn, it is not told.
  await begin(); await lead(); globalThis.__cut = (n) => n === "send_direct_message_atomic"; const { applicationId } = await apply(LUIS); for (let i = 0; i < 18 && tells().length; i++) { soon(); await minute(); } assert.deepEqual(tells(), []); assert.ok(await stored(applicationId));
  await begin(); await lead(); globalThis.__cut = (n) => n === "send_direct_message_atomic"; const b = await apply(LUIS); assert.equal((await change(LUIS, b.applicationId, "withdrawn")).status, 200); globalThis.__cut = null; soon(); await minute(); assert.deepEqual(tells(), []); assert.equal(await count("direct_messages"), 0);
});

test("D1 does not answer, or answers late: nothing is written elsewhere, and its files stay", async () => {
  await lead(); const { batch } = globalThis.__d1; globalThis.__d1.batch = async (l) => { await batch(l); throw new Error("cut"); }; const r = await apply(LUIS, upload()); assert.equal(r.status, 503); assert.equal(await count("job_applications", `job_id='${DE_PRO}'`), 0); assert.equal(globalThis.__files.size, 1); globalThis.__d1.batch = batch; soon(); await minute(); assert.equal(await count("job_applications", `job_id='${DE_PRO}'`), 1); assert.ok(globalThis.__files.has((await many(`select cv_file_path p from job_applications where job_id='${DE_PRO}'`))[0].p));
  await begin(); await lead(); const { prepare } = globalThis.__d1; globalThis.__d1.prepare = broken; globalThis.__d1.batch = async () => { throw new Error("down"); }; assert.equal((await apply(LUIS)).status, 503); assert.equal((await change(EVA, uid(201), "hired")).status, 503); assert.equal((await call(EVA, "posts", "PATCH", { body: { id: DE_PRO, status: "closed" } })).status, 500); assert.equal(await count("job_applications", `job_id='${DE_PRO}'`), 0); Object.assign(globalThis.__d1, { prepare, batch });
  // Never the first: D1 down changes nothing.
  await begin(); await lead(false); globalThis.__d1.prepare = broken; assert.equal((await apply(LUIS)).status, 200);
});

test("Supabase decides again: what is no longer allowed is refused, leaves D1 with its files, and the usual answer is given", async () => {
  // The copy is behind: closed, past its day, another question, deleted, or already applied.
  for (const [change858, expected] of [[`update job_posts set status='closed' where id='${DE_PRO}'`, 409], [`update job_posts set application_deadline='2020-01-01' where id='${DE_PRO}'`, 409], [`delete from job_posts where id='${DE_PRO}'`, 409], [`insert into job_applications(id,job_id,applicant_id,status) values('${uid(280)}','${DE_PRO}','${LUIS}','reviewing')`, 409], [`update professionals set profile_id='${LUIS}' where id='${P_EVA}'`, 400]]) {
    await begin(); await lead(); const real = globalThis.__db.rpc; let done = false; globalThis.__db.rpc = (n, a) => { if (n !== "area_apply" || done) return real(n, a); done = true; const go = admin(change858).then(() => real(n, a)); return { then: (x, y) => go.then(x, y) }; };
    const r = await apply(LUIS, upload()); assert.equal(r.status, expected, change858); assert.ok(done); assert.equal(globalThis.__files.size, 0); assert.deepEqual(tells(), []); assert.deepEqual(pending(), []); assert.equal(await count("direct_messages"), 0); assert.ok(!copy("job_applications").some((a) => a.applicant_id === LUIS && a.job_id === DE_PRO && a.id !== uid(280)));
  }
  // Supabase has it and it is the copy that lost it: its files stay.
  await begin(); await lead(); globalThis.__cut = (n) => n === "send_direct_message_atomic"; await apply(LUIS, upload()); globalThis.__cut = null; globalThis.__d1.sql.exec(`delete from job_applications where job_id='${DE_PRO}'`); soon(); await minute(); assert.equal(globalThis.__files.size, 1); assert.deepEqual(tells(), []);
  // Refused later, by the minute: its files go too.
  await begin(); await lead(); globalThis.__cut = (n) => n === "area_apply"; await apply(LUIS, upload()); assert.equal(globalThis.__files.size, 1); await admin(`update job_posts set status='closed' where id='${DE_PRO}'`); globalThis.__cut = null; soon(); globalThis.__cut = (n) => n === "job_applications"; await minute(); assert.equal(globalThis.__files.size, 1, "it is not known yet"); globalThis.__cut = null; soon(); await minute(); assert.equal(globalThis.__files.size, 0); assert.deepEqual(tells(), []); const mine = () => many("select user_id u,title t,data->>'link' l from notifications"); assert.deepEqual(await mine(), [{ u: LUIS, t: "Su postulación no se envió", l: `/empleos/${DE_PRO}` }]); soon(); await minute(); assert.equal((await mine()).length, 1);
  // They have another one there, or their account is gone: nothing to say.
  for (const [change, n] of [[`insert into job_applications(id,job_id,applicant_id,status) values('${uid(281)}','${DE_PRO}','${LUIS}','submitted')`, 0], [`delete from profiles where id='${LUIS}'`, 0]]) { await begin(); await lead(); globalThis.__cut = (x) => x === "area_apply"; await apply(LUIS); globalThis.__cut = null; await admin(change); soon(); await minute(); assert.equal(Number((await many("select count(*) n from notifications where data->>'no_se_guardo' is not null"))[0].n), n); assert.deepEqual(tells(), []); }
});

test("858 by itself: only the documents and the folder of whoever applies, within the last day, and never a change to what there is", async () => {
  const at = new Date().toISOString(), id = uid(290), go = (papers, x = {}, who = LUIS, on = DE_PRO) => many("select apply_job_applications($1,$2) k", [JSON.stringify([on, who]), JSON.stringify({ id, created_at: at, note: "n", answers: [], carried: { papers }, ...x })]), builder = { cv_source: "builder", cv_document_id: CV }, file = (p, w = "cv") => ({ ...(w === "cv" ? {} : builder), [`${w}_source`]: "upload", [`${w}_file_path`]: p, [`${w}_file_mime`]: "application/pdf" }), own = `${LUIS}/postulaciones/${id}/`;
  for (const [papers, x, w, on] of [[{ cv_source: "builder", cv_document_id: CV_NADIE }], [{ cv_source: "builder", cv_document_id: CARTA }], [{ cv_source: "builder" }], [{}], [null], [{ ...builder, letter_source: "builder", letter_document_id: CV }], [{ ...builder, letter_source: "builder" }], [{ ...builder, letter_source: "builder", letter_document_id: uid(803) }], [file(`${NADIE}/postulaciones/${id}/cv.pdf`)], [file(`${LUIS}/otro.pdf`)], [file(`${own}`.replace(id, uid(291)))], [file(`${NADIE}/x.pdf`, "letter")], [builder, { created_at: "2099-01-01" }], [builder, { created_at: null }], [builder, {}, EVA], [builder, {}, uid(999)], [builder, {}, LUIS, uid(102)], [builder, {}, LUIS, uid(103)], [builder, {}, LUIS, uid(999)]]) await assert.rejects(go(papers, x, w, on), (e) => /^23/.test(e.code), JSON.stringify([papers, x, w, on]));
  await assert.rejects(many("select apply_job_applications($1,null)", [JSON.stringify([DE_PRO, LUIS])]), /Refused/); assert.equal(await count("job_applications", `job_id='${DE_PRO}'`), 0); assert.equal(await count("job_application_drafts"), 1);
  // Sent on the last day and arrived on the next one.
  await admin(`update job_posts set application_deadline=(now() at time zone 'America/Costa_Rica')::date-1 where id='${DE_PRO}'`); await assert.rejects(go(builder), /Refused/); await go(builder, { created_at: new Date(Date.now() - 86_400_000).toISOString() }); assert.equal(await count("job_application_drafts"), 0);
  const was = await stored(id); assert.equal((await go({ cv_source: "builder", cv_document_id: CV_NADIE }, { id: uid(292), note: "otra" }))[0].k, `["${id}"]`); assert.deepEqual(await stored(id), was);
});

test("any doubt goes the usual way: another question, an old copy, a sanction, a text that D1 cannot keep", async () => {
  const usual = async (go, m) => { await begin(); await lead(); await go(); asked.length = 0; const r = await apply(LUIS); assert.ok(!asked.includes("area_apply"), m); assert.ok(asked.includes("insert job_applications"), m); assert.equal(r.status, 200, m); };
  await usual(() => setState("fresh_at", Date.now() - 11 * 60_000), "old"); await usual(() => setState("hold", "1"), "halfway"); await usual(() => setState("leads", "0"), "not the first"); await usual(() => setState("schema", "apagada"), "switched off without a deployment");
  await usual(() => { const { batch } = globalThis.__d1; globalThis.__d1.batch = async (l) => { globalThis.__d1.sql.exec(`update job_posts set screening_questions='[]' where id='${DE_PRO}'`); return batch(l); }; }, "the questions changed while it was being sent");
  await usual(() => { globalThis.__d1.sql.exec(`update job_posts set status='closed' where id='${DE_PRO}'`); }, "D1 says closed"); await usual(() => { globalThis.__d1.sql.exec(`update job_posts set application_deadline='2020-01-01' where id='${DE_PRO}'`); }, "D1 says late");
  // Half a pair, which the database refuses: never left waiting in D1.
  await begin(); await lead(); asked.length = 0; await app.primero.postularPrimero(globalThis.__db, { applicationId: uid(295), userId: LUIS, empleo: { id: DE_PRO, crudas: null }, answers: [], note: "\ud83d", cv: "", letter: null, papeles: {} }); assert.deepEqual(pending(), []); assert.deepEqual(tells(), []);
  // With the sanctions in D1 (0042): of the person, of the job, or a mark.
  for (const q of ["", `insert into sanctioned_accounts(_k,_h,_at,_seen,id,until,banned) values('a','',0,0,'${LUIS}',null,1)`, `insert into held_content(_k,_h,_at,_seen,kind,id) values('a','',0,0,'job','${DE_PRO}')`, `insert into sanction_stops values('${DE_PRO}',9e15)`]) {
    await begin(); await lead(); Object.assign(process.env, { SANCTIONS_D1_SYNC: "1", SANCTIONS_D1_READ: "1" }); const set = globalThis.__d1.sql.prepare("insert into copy_state(v,area,k) values(?,'sanciones',?) on conflict do update set v=excluded.v"); for (const [k, v] of Object.entries({ schema: "1", complete: "1", scope: "all", source: HOST, fresh_at: String(Date.now()), hold: "0" })) set.run(v, k); if (q) globalThis.__d1.sql.exec(q); asked.length = 0; assert.equal((await apply(LUIS)).status, 200); assert.equal(asked.includes("area_apply"), !q, q);
  }
});

test("whoever answers, closes, edits or deletes waits for what is on its way; so does who changes the résumé", async () => {
  const waiting = async () => { await begin(); await lead(); globalThis.__cut = (n) => n === "area_apply"; const { applicationId } = await apply(LUIS); return applicationId; }, back = () => { globalThis.__cut = null; soon(); };
  const close = () => call(EVA, "posts", "PATCH", { body: { id: DE_PRO, status: "closed" } }), edit = (nombre) => call(LUIS, "documents", "PUT", { body: { documentos: [{ id: CV, tipo: "cv", titulo: "T", datos: { cv: { nombre } } }] } }), drop = () => call(LUIS, "documents", "DELETE", { body: { id: CV } });
  let id = await waiting(); assert.equal((await change(EVA, id, "hired")).status, 503); assert.equal((await change(LUIS, id, "withdrawn")).status, 503); assert.equal((await close()).status, 500); assert.equal((await edit("Otro")).status, 503); assert.equal((await drop()).status, 503); assert.equal((await many(`select status from job_posts where id='${DE_PRO}'`))[0].status, "published"); assert.equal(await count("cv_documents"), 4);
  back(); assert.equal((await change(EVA, id, "hired")).status, 200); assert.equal((await stored(id)).status, "hired");
  id = await waiting(); back(); assert.equal((await close()).status, 200); assert.equal((await stored(id)).status, "submitted");
  id = await waiting(); back(); assert.equal((await edit("Otro")).status, 200); assert.equal((await stored(id)).cv_snapshot.cv.nombre, NAME, "as it was when they applied"); assert.equal((await drop()).status, 200);
  id = await waiting(); back(); who(LUIS); assert.equal((await app.cargarCandidato(globalThis.__session(), LUIS)).postulaciones[DE_PRO], "submitted");
  // The page to apply says that it was already sent, and the assistant neither changes the document.
  const sentTo = async () => { who(LUIS); return (await app.applyPage.default({ params: Promise.resolve({ id: DE_PRO }) })).props.enviada?.id ?? null; };
  id = await waiting(); assert.equal(await sentTo(), null); back(); assert.equal(await sentTo(), id);
  const doc = (nombre) => ({ cv: { nombre }, carta: { texto: "" } }), change2 = () => { who(LUIS); return app.asistente.guardarDocumento({ id: CV, tipo: "cv", titulo: "T", ...doc("Otro") }, { user: { id: LUIS }, locale: "es" }); }, name = async () => (await many(`select datos->'cv'->>'nombre' n from cv_documents where id='${CV}'`))[0].n;
  const waits = async () => { const x = await waiting(); await admin(`update cv_documents set datos='${JSON.stringify({ ...doc(NAME), asistente: app.huella(doc(NAME)) })}' where id='${CV}'`); return x; };
  id = await waits(); assert.equal((await change2()).ok, false); assert.equal(await name(), NAME); back(); assert.deepEqual(await change2(), { ok: true }); assert.equal(await name(), "Otro"); assert.equal((await stored(id)).cv_snapshot.cv.nombre, NAME, "as it was when they applied");
  // Off and never on: nobody asks D1.
  await begin(); const { uses } = globalThis.__d1; await edit("X"); await change(EVA, uid(201), "hired"); assert.equal(globalThis.__d1.uses, uses);
});

test("an account that is deleted leaves nothing: neither what it sent, nor what others sent to its jobs, nor its files", async () => {
  for (const gone of [LUIS, EVA]) { await begin(); await lead(); globalThis.__cut = (n) => n === "area_apply"; await apply(LUIS, upload()); soon(); const again = await app.olvidarPostulaciones(globalThis.__db, gone); assert.deepEqual(pending(), []); assert.ok(!copy("job_applications").some((a) => a.job_id === DE_PRO)); globalThis.__cut = null; await admin(`delete from auth.users where id='${gone}'`); await again(); soon(); await minute(); assert.deepEqual(tells(), []); assert.equal(globalThis.__files.size, 0); assert.equal(await count("job_applications", `job_id='${DE_PRO}'`), 0); }
  // Tried several times already: it leaves in the next minute all the same, and that of others keeps its turn.
  for (const [gone, left] of [[LUIS, 0], [EVA, 1]]) { await begin(); await lead(); globalThis.__cut = (n) => n === "area_apply"; await apply(LUIS, upload()); await apply(LUIS, { ...upload(), jobId: DE_CLIENTE }); globalThis.__d1.sql.exec("update application_tells set next=9e15,tries=5;update pending_writes set lease=0"); const again = await app.olvidarPostulaciones(globalThis.__db, gone); globalThis.__cut = null; await admin(`delete from auth.users where id='${gone}'`); await again(); await minute(); assert.equal(tells().length, left); assert.equal(globalThis.__files.size, left); }
  // And the deletion of an account passes here, before and after.
  assert.match(read("src/lib/account-deletion/process.ts"), /const otraVez = [^\n]*await olvidarPostulaciones\(db, request\.user_id\)[^\n]*\n[\s\S]*finalize_account_deletion[\s\S]*for \(const olvidar of otraVez\) await olvidar\(\)/);
});

const set = (p, id, status) => call(p, "posts", "PATCH", { body: { id, status } }), at = async (id = DE_PRO) => (await many(`select status from job_posts where id='${id}'`))[0]?.status, seen = (id = DE_PRO) => sql("select status from job_posts where id=?", id)[0]?.status, byD1 = async (go) => { asked.length = 0; const r = await go(); return [r.status, asked.includes("area_apply")]; };
const heard = () => many("select user_id,title,message,data->>'application_id' a from notifications where title='El empleo ya se cerró' order by user_id");
test("pausing and closing a job: the same answers, rows and notices off, copying and with D1 first", async () => {
  const run = async () => { await apply(LUIS); await apply(NADIE, { ...upload(), letterSource: "none" }); await apply(LUIS, { jobId: DE_CLIENTE, letterSource: "none" }); await admin(`update job_applications set status='rejected' where job_id='${DE_PRO}' and applicant_id='${NADIE}'`); if (process.env.JOBS_D1_SYNC) await app.refreshAreas("empleos");
    const out = [], did = []; for (const [p, id, st] of [[OTTO, DE_PRO, "closed"], [null, DE_PRO, "closed"], [LUIS, DE_PRO, "paused"], [EVA, DE_PRO, "paused"], [EVA, DE_PRO, "paused"], [EVA, DE_PRO, "published"], [EVA, DE_PRO, "closed"], [EVA, DE_PRO, "closed"], [CLARA, DE_CLIENTE, "paused"], [CLARA, DE_CLIENTE, "closed"], [EVA, uid(103), "closed"], [EVA, uid(999), "closed"], [EVA, uid(101), "x"]]) { asked.length = 0; const r = await set(p, id, st); out.push([r.status, r.error, r.deadlineCleared]); did.push(asked.includes("area_apply")); }
    return [[out, await many("select id,status,approved_at,application_deadline from job_posts order by id"), (await heard()).map(({ a, ...n }) => [n, !!a]), await count("direct_messages"), globalThis.__limits], did]; };
  const [expected, none] = await run(); assert.deepEqual(expected[0].map((r) => r[0]), [403, 403, 403, 200, 200, 200, 200, 200, 200, 200, 200, 403, 400].map((x, i) => (i === 1 ? 401 : x))); assert.equal(expected[2].length, 1); assert.ok(!none.includes(true));
  await begin(); await lead(false); assert.deepEqual((await run())[0], expected, "copying"); await same("copying"); await begin(); await lead(); const [r, did] = await run(); assert.deepEqual(r, expected, "D1 first"); assert.deepEqual(did.map((x, i) => (x ? i : -1)).filter((i) => i >= 0), [3, 6, 8, 9]); await same("D1 first"); assert.deepEqual([pending(), tells()], [[], []]);
});

test("closed or paused here and refused later: whoever published it hears it once, and nobody else", async () => {
  const mine = () => many("select user_id u,title t,data->>'link' l from notifications where data->>'no_se_guardo'='empleo'"), stop = () => admin(`insert into moderation_restrictions values('${EVA}','2099-01-01')`), go = () => admin("delete from moderation_restrictions");
  for (const [estado, before] of [["closed", "published"], ["paused", "published"], ["closed", "paused"]]) {
    await begin(); await lead(); await apply(LUIS); if (before === "paused") await set(EVA, DE_PRO, "paused"); globalThis.__cut = (n) => n === "area_apply"; assert.equal((await set(EVA, DE_PRO, estado)).status, 200); globalThis.__cut = null; await stop(); soon(); await minute(); soon(); await minute();
    assert.deepEqual([await at(), seen()], [before, before]); assert.deepEqual(await mine(), [{ u: EVA, t: "Su empleo sigue como estaba", l: `/empleos/mis-empleos?job=${DE_PRO}` }]); assert.deepEqual([tells(), await heard()], [[], []]);
  }
  // Another account does not silence it; whoever published it, leaving it published, does.
  for (const [who, n] of [[OTTO, 1], [EVA, 0]]) { await begin(); await lead(); globalThis.__cut = (x) => x === "area_apply"; await set(EVA, DE_PRO, "closed"); globalThis.__cut = null; await stop(); globalThis.__d1.sql.exec("update pending_writes set next_at=0,lease=0"); await app.first.settle(globalThis.__d1, () => rpc, "empleos", DE_PRO); assert.deepEqual([pending().length, tells().length, await at()], [0, 1, "published"]); await go(); await set(who, DE_PRO, "published"); soon(); await minute(); assert.equal((await mine()).length, n, who); }
  // Deleted meanwhile.
  await begin(); await lead(); globalThis.__cut = (n) => n === "area_apply"; await set(EVA, DE_PRO, "paused"); globalThis.__cut = null; await admin(`delete from job_posts where id='${DE_PRO}'`); soon(); await minute(); assert.deepEqual([tells(), await mine()], [[], []]);
});

test("closing with Supabase down, D1 down, refused, or with an application on its way", async () => {
  await lead(); await apply(LUIS); globalThis.__cut = (n) => n === "area_apply"; assert.equal((await set(EVA, DE_PRO, "closed")).status, 200); assert.deepEqual([seen(), await at()], ["closed", "published"]); assert.deepEqual(await heard(), []); soon(); await minute(); assert.equal(tells().length, 1); assert.equal((await set(EVA, DE_PRO, "published")).status, 500); for (const p of [OTTO, LUIS, null]) assert.notEqual((await set(p, DE_PRO, "published")).status, 200);
  globalThis.__cut = null; soon(); await Promise.all([minute(), minute()]); assert.equal(await at(), "closed"); assert.deepEqual((await heard()).map((n) => n.user_id), [LUIS]); assert.deepEqual(tells(), []); await same();
  // The notice fails: the minute gives it.
  await begin(); await lead(); await apply(LUIS); const { from } = globalThis.__db; globalThis.__db.from = (t) => { const q = from(t); if (t === "notifications") q.upsert = () => ({ select: async () => ({ data: null, error: { message: "down" } }) }); return q; }; assert.equal((await set(EVA, DE_PRO, "closed")).status, 200); assert.equal(tells().length, 1); globalThis.__db.from = from; soon(); await minute(); assert.equal((await heard()).length, 1); assert.deepEqual(tells(), []);
  // D1 does not answer: Supabase, with D1 not able to say what waits, does not write (as today).
  await begin(); await lead(); const { prepare, batch } = globalThis.__d1; globalThis.__d1.prepare = broken; globalThis.__d1.batch = no; assert.equal((await set(EVA, DE_PRO, "closed")).status, 500); assert.equal(await at(), "published"); Object.assign(globalThis.__d1, { prepare, batch }); assert.equal((await set(EVA, DE_PRO, "closed")).status, 200);
  // The rule of the sanctions.
  await begin(); await lead(); await apply(LUIS); await admin(`insert into moderation_restrictions values('${EVA}','2099-01-01')`); assert.deepEqual(await byD1(() => set(EVA, DE_PRO, "closed")), [500, true]); assert.deepEqual([seen(), await at()], ["published", "published"]); assert.deepEqual([tells(), await heard()], [[], []]); await admin("delete from moderation_restrictions"); await set(EVA, DE_PRO, "closed"); assert.equal((await heard()).length, 1);
  // It changed between looking and saving, or has a sanction in D1 (0042): Supabase decides. The limit is counted once.
  for (const x of ["update job_posts set updated_at='x'", "update job_posts set employer_id='x'"]) { await begin(); await lead(); await apply(LUIS); const { batch } = globalThis.__d1; globalThis.__d1.batch = async (l) => { globalThis.__d1.sql.exec(`${x} where id='${DE_PRO}'`); return batch(l); }; assert.deepEqual(await byD1(() => set(EVA, DE_PRO, "closed")), [200, false]); assert.equal(globalThis.__limits.length, 1); }
  await begin(); await lead(); Object.assign(process.env, { SANCTIONS_D1_SYNC: "1", SANCTIONS_D1_READ: "1" }); const other = globalThis.__d1.sql.prepare("insert into copy_state(v,area,k) values(?,'sanciones',?) on conflict do update set v=excluded.v"); for (const [k, v] of Object.entries({ schema: "1", complete: "1", scope: "all", source: HOST, fresh_at: String(Date.now()), hold: "0" })) other.run(v, k); globalThis.__d1.sql.exec(`insert into sanction_stops values('${DE_PRO}',9e15)`); assert.deepEqual(await byD1(() => set(EVA, DE_PRO, "closed")), [200, false]); assert.deepEqual(await byD1(() => set(CLARA, DE_CLIENTE, "closed")), [200, true]);
  await begin(); await lead(); await apply(LUIS); globalThis.__full = true; assert.deepEqual(await byD1(() => set(EVA, DE_PRO, "closed")), [200, true]); assert.deepEqual([tells(), await heard()], [[], []]);
  // An application that Supabase does not have yet: it goes first, and is told too.
  await begin(); await lead(); globalThis.__cut = (n) => n === "area_apply"; await apply(LUIS); globalThis.__cut = null; soon(); assert.equal((await set(EVA, DE_PRO, "closed")).status, 200); assert.equal((await heard()).length, 1);
  // Nor by this way when the session may not, or it is not known whose the job is.
  await begin(); await lead(); await admin(`update profiles set is_disabled=true where id='${EVA}'`); assert.equal((await byD1(() => set(EVA, DE_PRO, "closed")))[1], false); await begin(); await lead(); assert.equal((await byD1(() => set({ id: EVA, totp: true }, DE_PRO, "closed")))[1], false); await begin(); await lead(); assert.equal((await byD1(() => set({ id: EVA, totp: true, aal: "aal2" }, DE_PRO, "closed")))[1], true);
});

test("the job of an account that is deleted leaves D1, with what was left to tell", async () => {
  await lead(); await apply(LUIS); globalThis.__cut = (n) => n === "area_apply"; await set(EVA, DE_PRO, "closed"); assert.equal(pending().length, 1); globalThis.__d1.sql.exec("update application_tells set next=9e15;update pending_writes set lease=0"); const again = await app.olvidarPostulaciones(globalThis.__db, EVA); globalThis.__cut = null; assert.deepEqual(pending(), []); assert.equal(seen(), undefined); await admin(`delete from auth.users where id='${EVA}'`); await again(); await minute(); assert.deepEqual([tells(), await heard()], [[], []]);
});

test("closing a job asks Supabase the same, one of them for the account", async () => {
  const cost = async (first) => { await begin(); await lead(first); await apply(LUIS); asked.length = 0; assert.equal((await set(EVA, DE_PRO, "closed")).status, 200); return asked.filter((a) => a !== "publication_rules"); }; assert.equal((await cost(false)).length, 5); assert.deepEqual([...await cost(true)].sort(), ["area_apply", "area_sync_changes", "professionals", "profiles", "profiles"]);
});

test("900 by itself, for jobs: only its employer, and only out of sight", async () => {
  const P_OTTO = uid(12), E_CLARA = uid(23), go = async (id, x) => { await many("select apply_job_posts($1,$2)", [JSON.stringify([id]), JSON.stringify({ employer_id: P_EVA, employer_profile_id: null, status: "closed", ...x })]); return at(id); };
  for (const x of [{ employer_id: P_OTTO }, { employer_id: null }, { employer_profile_id: E_CLARA }, { status: "draft" }, { status: "pending_review" }, { status: null }]) assert.equal(await go(DE_PRO, x), "published", JSON.stringify(x)); assert.equal(await go(uid(103)), "draft"); assert.equal(await go(uid(102), { status: "paused" }), "closed"); assert.equal(await go(uid(102), { status: "published" }), "closed"); await assert.rejects(go(uid(999)), (e) => e.code === "23503");
  assert.equal(await go(DE_PRO, { status: "paused" }), "paused"); assert.equal(await go(DE_PRO, { status: "published" }), "paused"); assert.equal(await go(DE_PRO), "closed"); assert.equal(await go(DE_CLIENTE, { employer_id: null, employer_profile_id: E_CLARA }), "closed");
});

test("going back: at once from D1, or with the variable; what was waiting arrives, and nothing is lost", async () => {
  await lead(); globalThis.__cut = (n) => n === "area_apply"; const a = await apply(LUIS); globalThis.__cut = null; soon(); setState("schema", "apagada"); await drain(); assert.ok(await stored(a.applicationId)); assert.equal(state("leads"), "0"); await minute(); assert.equal(await count("direct_messages"), 1); asked.length = 0; assert.equal((await apply(LUIS, { jobId: DE_CLIENTE })).status, 200); assert.ok(!asked.includes("area_apply"));
  await begin(); await lead(); globalThis.__cut = (n) => n === "area_apply"; const b = await apply(LUIS); process.env[WRITE] = "0"; assert.equal((await change(EVA, b.applicationId, "hired")).status, 503); globalThis.__cut = null; soon(); assert.equal((await change(EVA, b.applicationId, "hired")).status, 200); await minute(); assert.deepEqual(tells(), []);
  // Without 858 or 0043 it never leads. Undoing 858 leaves the rest as it was.
  await begin(without); await on(); process.env[WRITE] = "1"; await drain(); assert.equal(state("leads"), "0"); assert.equal((await apply(LUIS)).status, 200);
  await pg.exec("reset role"); await pg.exec(migration("858")); await pg.exec(read("docs/infra/rollback/858_applications_from_d1.sql")); assert.equal(await count("pg_proc", "proname='apply_job_applications'"), 0);
});

test("the queries of applying, and the deployment carries the variable", async () => {
  const cost = async (first) => { await begin(); await lead(first); await apply(LUIS); return asked.filter((a) => !a.startsWith("session")).concat(asked.filter((a) => a === "session cv_documents")).length; }; const [a, b] = [await cost(false), await cost(true)]; assert.deepEqual([a, b], [15, 11]); assert.ok(b < a);
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /JOBS_D1_WRITE: \$\{\{ vars\.JOBS_D1_WRITE \}\}/); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"JOBS_D1_WRITE"/); const w = read("cloudflare-worker.js"); assert.match(w, /runApplicationTells\(handler\.fetch, env, ctx\)/); assert.equal(w.match(/applied === "done"/g).length, 2);
  assert.equal((await app.drainRoute.POST(new Request("https://x.test", { method: "POST", body: '{"postulaciones":true}' }))).status, 401); assert.ok(ADMIN && rpc);
});
