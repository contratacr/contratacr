// Run: node --test tests/direct-chat/ronda-de-publicaciones.test.mjs
// The whole round of the publications over tables in memory: the real rules, notices and e-mails up to the provider, and 937 as shipped on an in-memory
// Postgres (docs/infra/reglas-de-publicaciones.md). Never a hosted database, never a real e-mail.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { load, memory } from "./_tablas.mjs";

console.error = console.warn = () => {};
process.env.NEXT_PUBLIC_APP_URL = "https://site.test";
const app = await load(`export {rondaDePublicaciones} from './src/lib/publications/ronda';export {recordarPostulacionesSinRevisar} from './src/lib/jobs/recordar-postulaciones';export {contarCierre} from './src/lib/projects/contar-cierre';export {contarCierreDeEmpleo} from './src/lib/jobs/aviso-de-cierre';
 export {cerrarQuietas} from './src/lib/projects/cerrar-quietas';export {notificationActionLabel,notificationHref} from './src/lib/notification-link';export {localizedNotificationCopy} from './src/lib/localized-notification';`, {
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "@/lib/push/notify": "export const sendNotificationPush=async()=>{};",
  "@/lib/after-response": "export const despuesDeResponder=(p)=>{globalThis.__later.push(p);};", "@/lib/notifications/volver-a-avisar": "export const puedeVolverAAvisar=async()=>true;",
  "@/lib/jobs/revalidar": "export const revalidateJobViews=(id)=>{globalThis.__drawn.push(id);};",
  "@/lib/email/send": "export const emailLogoMarkup=()=>'',EMAIL_LOGO_DARK_MODE_STYLES='',brandedEmailDocument=(x)=>x.bodyHtml;export const sendBrevoEmail=async(m)=>{if(globalThis.__mail)return globalThis.__mail(m);if(globalThis.__sent.some((x)=>x.eventKey===m.eventKey))return {ok:true,status:'sent',detail:'already_accepted'};globalThis.__sent.push(m);return {ok:true,status:'sent',detail:null};};",
}).catch((e) => { console.log(e.message.slice(0, 900)); throw e; });

const DIA = 86_400_000, now = Date.now, AHORA = Date.parse("2027-01-20T16:00:00Z"), hace = (d, t = AHORA) => new Date(t - d * DIA).toISOString(), uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CLI = uid(1), PABLO = uid(2), PAULA = uid(3), EMP = uid(4), ANA = uid(5), PRO = uid(12), PRO2 = uid(13), SOL = uid(20), JOB = uid(30), HILO = uid(40), KEYS = { publication_round_log: ["rule", "action", "ref_id", "episode", "person_id"], email_bajas: ["correo"] };
let t, ahora; Date.now = () => ahora;
const autores = { [PRO]: { profile_id: PABLO, is_banned: false, profiles: { is_disabled: false } } };
beforeEach(() => {
  ahora = AHORA; globalThis.__sent = []; globalThis.__later = []; globalThis.__drawn = []; globalThis.__mail = null;
  t = {
    publication_rules: [], publication_round_log: [], notifications: [], email_bajas: [], user_push_tokens: [], direct_conversations: [], direct_messages: [], proposals: [], projects: [], job_posts: [], job_applications: [], professional_offers: [], profile_interactions: [],
    profiles: [[CLI, "Carla"], [PABLO, "Pablo"], [PAULA, "Paula"], [EMP, "Emma"], [ANA, "Ana"]].map(([id, full_name]) => ({ id, full_name, email: `${full_name.toLowerCase()}@correo.cr`, is_disabled: false })),
    professionals: [{ id: PRO, profile_id: PABLO, is_banned: false }, { id: PRO2, profile_id: PAULA, is_banned: false }],
  };
  globalThis.__db = Object.assign(memory(t, { keys: KEYS }), { auth: { admin: { getUserById: async (id) => ({ data: { user: { id, last_sign_in_at: t.signed?.[id] ?? null } }, error: null }) } } });
});
const on = (regla, dias = 200) => { t.publication_rules = t.publication_rules.filter((r) => r.rule !== regla).concat({ rule: regla, state: "on", since: hace(dias) }); };
const ronda = () => app.rondaDePublicaciones(ahora), dia = (n = 1) => { ahora += n * DIA; }, para = () => globalThis.__sent.map((m) => m.to.split("@")[0]);
const log = (action) => t.publication_round_log.filter((r) => r.action === action);
const conPropuestas = (...dias) => {
  t.projects.push({ id: SOL, client_id: CLI, title: "Pintar la sala", status: "open", contact_mode: "proposals", created_at: hace(9), updated_at: hace(9) });
  dias.forEach((d, i) => t.proposals.push({ id: uid(50 + i), project_id: SOL, professional_id: i ? PRO2 : PRO, status: "pending", withdrawn_at: null, created_at: hace(d), projects: t.projects.at(-1) }));
};
const conEmpleo = (dias = 8, mas = {}) => {
  t.job_posts.push({ id: JOB, title: "Cajero", status: "published", updated_at: hace(20), application_deadline: null, professionals: autores[PRO], ...mas });
  t.job_applications.push({ id: uid(60), job_id: JOB, applicant_id: ANA, status: "submitted", created_at: hace(dias), updated_at: hace(dias), conversation_id: null, job_posts: t.job_posts.at(-1) });
};

test("everything off, or without 936: nothing is looked at nor sent", async () => {
  conPropuestas(5); conEmpleo(); const r = await ronda(); assert.deepEqual([r.reglas, r.correos], [[], 0]); assert.deepEqual([...new Set(globalThis.__db.asked)], ["publication_rules"]); assert.equal(globalThis.__sent.length, 0);
});

test("a rule on, outside hours or without 937: nothing is sent", async () => {
  on("proposals"); conPropuestas(5); ahora = Date.parse("2027-01-20T23:30:00Z"); assert.equal((await ronda()).fueraDeHorario, true); ahora = AHORA;
  globalThis.__db = memory(t, { keys: KEYS, fails: { publication_round_log: { code: "PGRST205", message: "missing" } } }); await assert.rejects(ronda()); assert.equal(globalThis.__sent.length, 0);
});

test("a request with proposals nobody answered: one reminder, once", async () => {
  on("proposals"); conPropuestas(3, 2.5); assert.equal((await ronda()).correos, 1);
  assert.deepEqual(para(), ["carla"]); assert.match(globalThis.__sent[0].subject, /^2 propuestas para "Pintar la sala" esperan su respuesta$/); assert.ok(globalThis.__sent[0].html.includes(`/solicitudes/${SOL}`));
  assert.deepEqual(log("sin_contestar").map((r) => [r.ref_id, r.person_id, r.via]), [[SOL, CLI, "correo"]]);
  for (let i = 0; i < 4; i++) { dia(); await ronda(); } assert.equal(globalThis.__sent.length, 1);
});

test("answered, chosen, withdrawn, too soon or from before the rule: no reminder", async () => {
  const casos = {
    "the client wrote to that professional": () => { t.direct_conversations.push({ id: HILO, client_id: CLI, professional_id: PRO }); t.direct_messages.push({ id: uid(70), conversation_id: HILO, sender_id: CLI, created_at: hace(1), card: null }); },
    chosen: () => { t.projects[0].status = "in_progress"; }, withdrawn: () => { t.proposals[0].withdrawn_at = hace(1); }, "too soon": () => { t.proposals[0].created_at = hace(1.9); }, before: () => on("proposals", 2.5), disabled: () => { t.projects[0].profiles = { is_disabled: true }; },
  };
  for (const [nombre, hacer] of Object.entries(casos)) { t.projects.length = t.proposals.length = 0; on("proposals"); conPropuestas(3); hacer(); await ronda(); assert.equal(globalThis.__sent.length, 0, nombre); t.direct_conversations.length = t.direct_messages.length = 0; }
  // The professional writing again is not an answer of the client.
  t.projects.length = t.proposals.length = 0; on("proposals"); conPropuestas(3); t.direct_conversations.push({ id: HILO, client_id: CLI, professional_id: PRO }); t.direct_messages.push({ id: uid(71), conversation_id: HILO, sender_id: PABLO, created_at: hace(1), card: null });
  await ronda(); assert.equal(globalThis.__sent.length, 1);
});

test("a job nobody reviews: it is asked, and seven days later paused; the applicant hears that it is not a rejection", async () => {
  on("jobs"); conEmpleo(); await ronda(); assert.match(globalThis.__sent[0].html, /Sigue disponible/); assert.ok(globalThis.__sent[0].html.includes(`/empleos/${JOB}/disponible`));
  assert.deepEqual(t.notifications.map((n) => [n.user_id, n.data.regla]), [[PABLO, "empleo_disponible"]]);
  dia(6); await ronda(); assert.equal(t.job_posts[0].status, "published");
  dia(1); const r = await ronda(); assert.equal(r.pausados, 1); assert.equal(t.job_posts[0].status, "paused"); assert.deepEqual(globalThis.__drawn, [JOB]);
  const de = (id) => t.notifications.filter((n) => n.user_id === id).at(-1); assert.match(de(ANA).message, /No es un rechazo/); assert.equal(de(ANA).data.link, `/empleos/${JOB}/postular`); assert.equal(de(PABLO).data.regla, "empleo_pausado");
  assert.equal(t.job_applications[0].status, "submitted"); assert.deepEqual(para().sort(), ["ana", "pablo", "pablo"]);
  // Published again with one tap: it is not asked nor paused again.
  Object.assign(t.job_posts[0], { status: "published", updated_at: hace(0, ahora) }); const antes = globalThis.__sent.length; for (let i = 0; i < 20; i++) { dia(); await ronda(); } assert.equal(t.job_posts[0].status, "published"); assert.equal(globalThis.__sent.length, antes);
});

test("any sign of whoever published it, or not knowing, and the job is not paused", async () => {
  const señales = {
    "opened the app": () => t.user_push_tokens.push({ user_id: PABLO, is_active: false, last_seen_at: hace(2, ahora) }), "looked at something": () => t.profile_interactions.push({ id: "i", viewer_user_id: PABLO, created_at: hace(2, ahora) }),
    "signed in": () => { t.signed = { [PABLO]: hace(2, ahora) }; }, wrote: () => t.direct_messages.push({ id: "m", conversation_id: "x", sender_id: PABLO, created_at: hace(1, ahora) }), edited: () => { t.job_posts[0].updated_at = hace(2, ahora); },
    confirmed: () => t.publication_round_log.push({ rule: "jobs", action: "confirmado", ref_id: JOB, episode: "", person_id: PABLO, via: "ninguno", at: hace(3, ahora) }), "nobody waits": () => { t.job_applications[0].status = "withdrawn"; }, "the question did not reach them": () => { log("sigue_disponible")[0].via = "ninguno"; },
    "their activity cannot be read": () => { globalThis.__db.auth.admin.getUserById = async () => ({ data: { user: null }, error: { message: "down" } }); }, "the rule went off": () => { t.publication_rules = []; },
  };
  const inicial = structuredClone(t);
  for (const [nombre, hacer] of Object.entries(señales)) {
    for (const k of Object.keys(t)) delete t[k]; Object.assign(t, structuredClone(inicial)); ahora = AHORA; globalThis.__sent = []; on("jobs"); conEmpleo(); await ronda(); assert.equal(log("sigue_disponible").length, 1, nombre); dia(8); hacer(); await ronda(); assert.equal(t.job_posts[0].status, "published", nombre); assert.equal(log("pausado").length, 0, nombre);
  }
});

test("somebody who gets no e-mails: the question goes to Notificaciones, and without the app that does not count as asked", async () => {
  on("jobs"); conEmpleo(); t.email_bajas.push({ correo: "pablo@correo.cr" }); await ronda(); assert.equal(globalThis.__sent.length, 0); assert.equal(t.notifications.length, 1); assert.equal(log("sigue_disponible")[0].via, "aviso");
  dia(8); await ronda(); assert.equal(t.job_posts[0].status, "published");
});

test("the last day of a job and of a promotion: told once, and nothing of them changes", async () => {
  on("expired"); conEmpleo(1, { application_deadline: "2027-01-19" }); t.professional_offers.push({ id: uid(80), title: "Lavado", status: "published", valid_until: "2027-01-19", professionals: { ...autores[PRO], profile_id: PAULA } }, { id: uid(81), title: "Vieja", status: "published", valid_until: "2026-11-01", professionals: autores[PRO] });
  await ronda(); assert.deepEqual(para().sort(), ["pablo", "paula"]); assert.ok(globalThis.__sent.every((m) => m.html.includes("Volver a publicar"))); assert.deepEqual([t.job_posts[0].status, t.professional_offers[0].status], ["published", "published"]);
  dia(); await ronda(); assert.equal(globalThis.__sent.length, 2);
  // Another last day is another thing.
  t.professional_offers[0].valid_until = "2027-01-25"; ahora = Date.parse("2027-01-26T16:00:00Z"); await ronda(); assert.equal(globalThis.__sent.length, 3);
});

test("a message about a promotion that nobody read; one that did not come from the three sections is not looked at", async () => {
  on("messages"); t.professional_offers.push({ id: uid(80), title: "Lavado", professional_id: PRO, status: "published", valid_until: null });
  const hilo = (id, subject, mas = {}) => { t.direct_conversations.push({ id, client_id: CLI, professional_id: PRO, professional_profile_id: PABLO, project_id: null, proposal_id: null, subject, status: "open", client_unread_count: 0, professional_unread_count: 1, last_message_at: hace(3), ...mas }); t.direct_messages.push({ id: `m${id}`, conversation_id: id, sender_id: CLI, created_at: hace(3), card: null }); };
  hilo(HILO, "Lavado"); hilo(uid(41), "Conversación desde un perfil"); hilo(uid(42), "Lavado", { status: "blocked" }); hilo(uid(43), "Lavado", { professional_deleted_at: hace(1) });
  await ronda(); assert.deepEqual(para(), ["pablo"]); assert.deepEqual(log("sin_contestar").map((r) => r.ref_id), [HILO]); assert.ok(globalThis.__sent[0].html.includes(`/mensajes?conversation=${HILO}`)); assert.equal(t.notifications.length, 0, "the message itself already gave its notice");
  // Read, and answered long before these days: it is not reminded.
  t.publication_round_log.length = 0; globalThis.__sent.length = 0; t.direct_conversations[0].professional_unread_count = 0; t.direct_messages.push({ id: "old", conversation_id: HILO, sender_id: PABLO, created_at: hace(90), card: null }); await ronda(); assert.equal(globalThis.__sent.length, 0);
});

test("everything of one person in one e-mail a day, also with the reminder that already existed; what does not go out is tried again", async () => {
  on("jobs"); on("expired"); on("proposals"); conEmpleo(); conPropuestas(3); t.projects[0].client_id = PABLO; t.professional_offers.push({ id: uid(80), title: "Lavado", status: "published", valid_until: "2027-01-19", professionals: autores[PRO] });
  globalThis.__mail = async () => ({ ok: false, status: "failed", detail: "down" }); assert.equal((await ronda()).fallaron, 1); assert.deepEqual([t.publication_round_log.length, t.notifications.length], [0, 0]); globalThis.__mail = null;
  await ronda(); assert.equal(globalThis.__sent.length, 1); assert.match(globalThis.__sent[0].subject, /Tiene 3 asuntos/); assert.equal(globalThis.__sent[0].html.match(/font-weight:700">/g).length >= 3, true);
  // At noon something else appears: it waits for tomorrow.
  t.professional_offers.push({ id: uid(82), title: "Otra", status: "published", valid_until: "2027-01-19", professionals: autores[PRO] }); ahora += 4 * 3_600_000; await ronda(); assert.equal(globalThis.__sent.length, 1);
  t.job_applications.push({ id: uid(61), job_id: JOB, applicant_id: ANA, status: "submitted", created_at: new Date(ahora - 50 * 3_600_000).toISOString(), conversation_id: null, job_posts: t.job_posts[0] }); await app.recordarPostulacionesSinRevisar(ahora); assert.equal(globalThis.__sent.length, 1, "the old reminder waits too");
  ahora += 18 * 3_600_000; await app.recordarPostulacionesSinRevisar(ahora); assert.equal(globalThis.__sent.length, 2); await ronda(); assert.equal(globalThis.__sent.length, 2, "it was the e-mail of that day"); dia(); await ronda(); assert.equal(globalThis.__sent.length, 3);
});

test("two rounds at once do each thing once", async () => {
  on("proposals"); on("jobs"); conPropuestas(3); conEmpleo(); await Promise.all([ronda(), ronda()]); assert.deepEqual(para().sort(), ["carla", "pablo"]); dia(7); await Promise.all([ronda(), ronda()]); assert.equal(log("pausado").length, 1); assert.equal(t.notifications.filter((n) => n.user_id === ANA).length, 1);
});

test("thirty days without movement: the round closes it and tells the two sides; a recent proposal is movement, and what was old before the rule is left alone", async () => {
  conPropuestas(20); Object.assign(t.projects[0], { updated_at: hace(31) }); on("stale", 1.5); assert.equal((await ronda()).cerradas, 0, "a proposal of twenty days ago"); t.proposals[0].created_at = hace(31);
  t.projects.push({ id: uid(21), client_id: CLI, title: "Vieja", status: "open", created_at: hace(90), updated_at: hace(90) });
  assert.equal((await ronda()).cerradas, 1); await Promise.all(globalThis.__later); assert.deepEqual(t.projects.map((p) => p.status), ["cancelled", "open"]);
  assert.deepEqual(t.notifications.map((n) => [n.user_id, n.title]), [[CLI, "Cerramos su solicitud por inactividad"], [PABLO, "Se cerró una solicitud"]]); assert.deepEqual(para(), ["carla"], "to the others only with closing_email");
  await ronda(); assert.equal(t.notifications.length, 2);
});

test("from the list of the client it closes as always, and with the rule off nobody else is told", async () => {
  conPropuestas(31); t.projects[0].updated_at = hace(31); ahora += 61_000; const cerradas = await app.cerrarQuietas(globalThis.__db, t.projects, ahora); assert.equal(cerradas.length, 1); assert.equal(t.projects[0].status, "cancelled"); assert.deepEqual(t.notifications.map((n) => n.user_id), [CLI]);
});

test("closed or not chosen: an e-mail to whoever does not use the app, only with its rule on", async () => {
  const cerrar = async (r) => { await app.contarCierre(globalThis.__db, { id: SOL, title: "Pintar", revision: r }, [PRO, PRO2], async () => true); await app.contarCierreDeEmpleo(globalThis.__db, JOB, { title: "Cajero", revision: r }, [{ id: "a", applicant_id: ANA, status: "submitted" }], async () => true); await Promise.all(globalThis.__later); };
  ahora += 200_000; await cerrar("a"); assert.equal(t.notifications.length, 3); assert.equal(globalThis.__sent.length, 0);
  ahora += 61_000; on("closing_email"); t.user_push_tokens.push({ user_id: PAULA, is_active: true, last_seen_at: hace(1, ahora) }); await cerrar("b"); assert.deepEqual(para().sort(), ["ana", "pablo"]); await cerrar("b"); assert.equal(globalThis.__sent.length, 2);
});

test("each notice reads in Spanish and in English, and its button says what it does", () => {
  for (const regla of ["empleo_disponible", "empleo_pausado", "empleo_en_pausa", "empleo_vencido", "promocion_vencida", "whatsapp_abierto"]) for (const locale of ["es", "en"]) {
    const n = { type: "job_application_status", title: "x", message: "y", data: { regla, nombre: "Cajero", link: `/empleos/${JOB}/disponible` } }, l = app.localizedNotificationCopy(n, locale);
    assert.match(l.message, /"Cajero"/); assert.notEqual(l.title, "x"); assert.ok(app.notificationActionLabel(n, undefined, locale)); assert.equal(app.notificationHref(n, undefined, locale), `${locale === "en" ? "/en" : ""}/empleos/${JOB}/disponible`);
  }
});

test("937: once for each thing, only the server, and it goes with the account", async () => {
  Date.now = now; const pg = new PGlite(); await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create table profiles(id uuid primary key);insert into profiles values('${CLI}');`);
  await pg.exec(readFileSync("supabase/migrations/937_publication_round_log.sql", "utf8")); await pg.exec("set role service_role");
  const poner = (e) => pg.query(`insert into publication_round_log(rule,action,ref_id,episode,person_id,via) values('jobs','pausado','${JOB}','${e}','${CLI}','correo') on conflict(rule,action,ref_id,episode,person_id) do nothing returning id`);
  assert.deepEqual([(await poner("")).rows.length, (await poner("")).rows.length, (await poner("b")).rows.length], [1, 0, 1]); await assert.rejects(pg.exec("update publication_round_log set via='otro'"), /check/);
  for (const r of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${r}`); await assert.rejects(pg.query("select * from publication_round_log"), /permission denied/); }
  await pg.exec("reset role"); await pg.exec("delete from profiles"); assert.equal((await pg.query("select count(*)::int n from publication_round_log")).rows[0].n, 0);
  await pg.exec(readFileSync("docs/infra/rollback/937_publication_round_log.sql", "utf8")); assert.equal((await pg.query("select to_regclass('publication_round_log') t")).rows[0].t, null); await pg.close();
});
