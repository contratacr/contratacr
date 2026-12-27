// Run: node --test tests/direct-chat/invitacion-d1.test.mjs
// The invitation to review ContrataCR on Google, asked in each send, from what D1 noted (docs/infra/mensajes-do.md, section 17): the real send route, the real receipts and
// trigger of the database (236 and 254 as shipped) on an in-memory Postgres and the real tables of D1. Never a hosted database.
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { ANA, BETO, C1, CARLA, STUBS, asked, bundle, call, count, many, migration, pg, read, send, settle, uid } from "./_chat.mjs";

delete STUBS["@/lib/notifications/invitar-ahora"];
const mod = await bundle("export {invitarAResenaAhora} from './src/lib/notifications/invitar-ahora';export {olvidarMensajes} from './src/lib/direct-chat/objeto';");
const RECIBOS = "notification_once_receipts", d0057 = read("cloudflare/d1/datos/migrations/0057_review_invites.sql"), undo = read("docs/infra/rollback/d1_0057_review_invites.sql");
const sql = () => globalThis.__d1.sql, pon = (v) => sql().prepare("update message_object_state set v=? where k='invite'").run(v), notas = () => sql().prepare("select account_id a from review_invites order by 1").all().map((r) => r.a);
const cuenta = (q) => sql().prepare("select n from message_shadow where what=?").get(q)?.n ?? 0;
const admin = async (t) => { await pg.exec("reset role"); try { await pg.exec(t); } finally { await pg.exec("set role service_role"); } };
beforeEach(async () => {
  delete process.env.REVIEW_INVITE_D1; globalThis.__env = {};
  await admin("alter table profiles add column if not exists email text;create table if not exists admin_campaign_sends(profile_id uuid,email text,enviado_en timestamptz);");
  await admin(migration("236_avisos_una_vez_y_campanas_seguras")); await admin(migration("254_coordinar_todos_los_recordatorios")); await admin(`delete from ${RECIBOS}`);
  sql().exec(read("cloudflare/d1/datos/migrations/0029_message_objects.sql")); sql().exec(d0057);
});
const dice = async (quien, conversationId = C1) => { asked.length = 0; const r = await send(quien, { conversationId, message: "hola" }); return { s: r.status, pregunta: asked.filter((t) => t === RECIBOS).length, todas: asked.length }; };
const invitaciones = (quien) => count(`select count(*) n from notifications where type='resena_google' and user_id='${quien}'`);
const encender = (modo = "on") => { process.env.REVIEW_INVITE_D1 = "1"; pon(modo); };

test("off, in every way of being off: Supabase is asked in each send, as today, and nothing is noted", async () => {
  await dice(ANA); assert.equal(await invitaciones(ANA), 1); const hoy = await dice(ANA); assert.deepEqual([hoy.s, hoy.pregunta], [200, 1]);
  let d = 0; const { batch } = globalThis.__d1; globalThis.__d1.batch = (l) => { d++; return batch(l); };
  assert.deepEqual(await dice(ANA), hoy); assert.equal(d, 0, "without the variable D1 is not asked"); pon("on"); assert.deepEqual(await dice(ANA), hoy); assert.equal(d, 0);
  encender("off"); assert.deepEqual(await dice(ANA), hoy); assert.deepEqual(notas(), []); sql().exec(undo); assert.deepEqual(await dice(ANA), hoy, "without 0057"); sql().exec(d0057); globalThis.__d1.batch = batch; const real = globalThis.__d1; globalThis.__d1 = undefined; assert.deepEqual(await dice(ANA), hoy, "without D1"); globalThis.__d1 = real;
  assert.deepEqual(notas(), []); assert.equal(await invitaciones(ANA), 1);
});

test("on: given once, noted when Supabase says that it has it, and not asked again; one query less in each send", async () => {
  encender();
  assert.equal((await dice(ANA)).pregunta, 1); assert.equal(await invitaciones(ANA), 1); assert.deepEqual(notas(), [], "given now: Supabase has not said it yet");
  const segundo = await dice(ANA); assert.equal(segundo.pregunta, 1); assert.deepEqual(notas(), [ANA]);
  for (let i = 0; i < 5; i++) { const r = await dice(ANA); assert.deepEqual([r.s, r.pregunta, r.todas], [200, 0, segundo.todas - 1]); } assert.equal(await invitaciones(ANA), 1);
  // Of each account its own: the other one is still asked about, and the invitation that somebody deleted does not come back.
  assert.equal((await dice(CARLA, uid(102))).pregunta, 1); assert.equal(await invitaciones(CARLA), 1); await many("delete from notifications where user_id=$1", [ANA]); await dice(ANA); assert.equal(await invitaciones(ANA), 0);
  // Back at once, without publishing.
  pon("off"); assert.equal((await dice(ANA)).pregunta, 1);
});

test("the ones of history count as given, and one that Supabase refuses for now is not noted", async () => {
  encender(); await many(`insert into ${RECIBOS}(user_id,type,status) values($1,'resena_google','historical_unknown')`, [ANA]); await dice(ANA); assert.deepEqual(notas(), [ANA]); assert.equal(await invitaciones(ANA), 0);
  // Another reminder a moment ago: the database leaves it for later, and it is asked each time until it has it.
  await many(`insert into ${RECIBOS}(user_id,type,status,sent_at) values($1,'completa_perfil','sent',now())`, [BETO]); for (let i = 0; i < 2; i++) assert.equal((await dice(BETO)).pregunta, 1); assert.deepEqual([notas(), await invitaciones(BETO)], [[ANA], 0]);
  await many(`update ${RECIBOS} set sent_at=now()-interval '2 days' where status='sent'`); await dice(BETO); assert.equal(await invitaciones(BETO), 1);
});

test("D1 failing or slow, an old note, and Supabase failing: the message is sent, and nothing is noted by mistake", async () => {
  encender(); await dice(ANA); await dice(ANA); const { batch } = globalThis.__d1;
  globalThis.__d1.batch = async () => { throw new Error("down"); }; assert.deepEqual(Object.values(await dice(ANA)).slice(0, 2), [200, 1]);
  globalThis.__d1.batch = async (l) => { await new Promise((ya) => setTimeout(ya, 700)); return batch(l); }; assert.deepEqual(Object.values(await dice(ANA)).slice(0, 2), [200, 1]); globalThis.__d1.batch = batch;
  sql().prepare("update review_invites set at=?").run(Date.now() - 91 * 86_400_000); sql().prepare("insert into review_invites values(?,1)").run(uid(77)); assert.equal((await dice(ANA)).pregunta, 1); assert.deepEqual(notas(), [ANA], "renewed, and the ones that nobody renews go away"); assert.equal((await dice(ANA)).pregunta, 0);
  const { from } = globalThis.__db; globalThis.__db.from = (t) => (t === RECIBOS ? { select: () => { const q = { in: () => q, then: (ok) => Promise.resolve({ data: null, error: { message: "down" } }).then(ok) }; return q; } } : from(t));
  assert.equal((await dice(BETO)).s, 200); assert.deepEqual([notas(), await invitaciones(BETO)], [[ANA], 0]); assert.equal((await dice(ANA)).s, 200); globalThis.__db.from = from;
});

test("comparing: Supabase answers always, and what is different is counted without saying whose it is", async () => {
  encender("compare"); await dice(ANA); await dice(ANA); assert.deepEqual(notas(), [ANA]); sql().exec("update review_invites set at=at-5000"); const at = () => sql().prepare("select at from review_invites").get().at, era = at(); assert.equal((await dice(ANA)).pregunta, 1); assert.equal(at(), era, "written once"); assert.deepEqual([cuenta("invitacion_igual"), cuenta("dif_invitacion")], [1, 0]);
  await many(`delete from ${RECIBOS}`); await many("delete from notifications where user_id=$1", [ANA]); await dice(ANA); assert.equal(await invitaciones(ANA), 1, "it was missing, and it is given"); assert.deepEqual([cuenta("invitacion_igual"), cuenta("dif_invitacion")], [1, 1]);
  assert.equal(sql().prepare("select count(*) n from message_shadow_differences").get().n, 0);
});

test("whose it is comes from the session: nobody, a closed account or a conversation of somebody else note nothing; a deleted account leaves nothing", async () => {
  encender(); const robo = (quien) => call(quien, "chat", "POST", { body: { conversationId: C1, message: "x", userId: ANA, cuentaId: ANA } });
  for (const [quien, s] of [[null, 401], [CARLA, 403]]) { assert.equal((await robo(quien)).status, s); } await admin(`update profiles set is_disabled=true where id='${BETO}'`); assert.equal((await robo(BETO)).status, 401); assert.deepEqual(notas(), []); assert.equal(await count("select count(*) n from notifications where type='resena_google'"), 0);
  await dice(ANA); await dice(ANA); await mod.invitarAResenaAhora(null); assert.deepEqual(notas(), [ANA]);
  globalThis.__env = {}; delete process.env.REVIEW_INVITE_D1; await mod.olvidarMensajes(CARLA, globalThis.__db); assert.deepEqual(notas(), [ANA]); await mod.olvidarMensajes(ANA, globalThis.__db); assert.deepEqual(notas(), [], "also with this off");
  sql().exec(undo); await mod.olvidarMensajes(ANA, globalThis.__db); sql().exec(d0057); const { prepare } = globalThis.__d1; globalThis.__d1.prepare = (t) => { if (/review_invites/.test(t)) throw new Error("down"); return prepare(t); };
  await assert.rejects(async () => mod.olvidarMensajes(ANA, globalThis.__db), "the deletion is tried again"); globalThis.__d1.prepare = prepare; await settle();
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /REVIEW_INVITE_D1: \$\{\{ vars\.REVIEW_INVITE_D1 \}\}/); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"REVIEW_INVITE_D1"/);
});
