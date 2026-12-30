// Run: node --test tests/pro-core/recordatorios.test.mjs
// Who sends the reminders of appointments with the switch on (src/lib/pro/core/reminders-today.ts): the same ones as the function of the database, once each, only of what was asked
// from the site, and the same after a business comes to its object or goes back. No network, no accounts, nothing is sent.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { at, open } from "./_abrir.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { functions, ROUTES, states } from "./_listas.mjs";
import { transfer } from "./_pase.mjs";
import { on, site } from "./_sitio.mjs";
import { part } from "./_partes.mjs";

const c = await comparator({ functions, states, }), t = await transfer(); await c.db.exec(ROUTES);
after(async () => { on(false); await c.stop(); await c.db.close(); });
const all = site(c), { down } = all;
const load = () => all.load(`export { sendReminders } from "./src/lib/pro/core/reminders-today"; export * as tick from "./src/app/api/internal/pro/appointment-reminders-tick/route"; export * as preferences from "./src/app/api/pro/appointment-reminders/route";`, { fakes: { "next/server": "export const NextResponse=Response;", "./primero": "export const avisosPrimero=()=>false;", "./primero-d1": "export const guardar=async()=>{};", "@/lib/realtime/emitir": "export const avisarCopiado=()=>{};", "@/lib/push/notify": "export const sendNotificationPush=async()=>{};", "@/lib/push/worker-auth": "export const isAuthorizedPushWorkerRequest=()=>true;" } });

const notices = (person) => c.q("select type, title, message, data from notifications where user_id = $1 and type like 'pro_appointment_reminder%' order by created_at", [person]);
/** A business with the reminders allowed, and somebody with an appointment who wants them too. `send`: when both are due. */
async function appointment({ rollout = true } = {}) {
  const b = await open(c), who = await b.asked();
  if (rollout) await c.q("insert into pro_appointment_reminder_rollout(owner_id, enabled) values($1, true)", [b.owner]);
  for (const person of [b.owner, who.person]) await c.q("insert into pro_appointment_reminder_preferences(user_id, enabled, revision, enabled_since) values($1, true, 1, now())", [person]);
  const start = Date.parse(at(5, "09:00")), send = start - 86_400_000;
  return { ...b, who, start, send };
}
const due = async (when, owner) => (await c.q("select request_id, recipient_id from pro_appointment_reminder_due($1) where owner_id = $2", [new Date(when).toISOString(), owner])).map((r) => `${r.request_id} ${r.recipient_id}`).sort();
const theirs = async (b, when) => (await c.w.of(b.owner).dueReminders({ owner: b.owner, now: when })).due.flatMap((d) => d.to.map((to) => `${d.request} ${to}`)).sort();
/** Only the business of this scene is looked at. */
const only = (b) => c.q("update pro_appointment_reminder_rollout set enabled = (owner_id = $1)", [b.owner]).then(() => c.q("update pro_appointment_reminder_rollout set enabled_since = now() where owner_id = $1", [b.owner]));

part("scenes", () => {
  test("the same ones as the database, at the same hours, and never of an account that was only invited", async () => {
    const b = await appointment();
    for (const when of [b.send - 1, b.send, b.send + 14 * 60_000, b.send + 15 * 60_000]) assert.deepEqual(await theirs(b, when), await due(when, b.owner), new Date(when).toISOString());
    assert.equal((await theirs(b, b.send)).length, 2);
    // An invitation is "confirmed" too.
    await c.w.of(b.owner).sqlOf("update requests set origin = 'project_invite'"); assert.deepEqual(await theirs(b, b.send), []);
  });
  test("sent once, with the words of the database; not to whoever did not choose it or whose account is closed", async () => {
    const s = await load(), b = await appointment(); await only(b); on(true);
    assert.deepEqual(await s.sendReminders(all.db, b.send - 60_000), { created: 0, invalidated: 0, failed: 0 });
    assert.deepEqual(await s.sendReminders(all.db, b.send), { created: 2, invalidated: 0, failed: 0 }); assert.deepEqual(await s.sendReminders(all.db, b.send + 300_000), { created: 0, invalidated: 0, failed: 0 });
    const [mine] = await notices(b.owner), [their] = await notices(b.who.person);
    assert.deepEqual([mine.type, their.type, mine.title, mine.message], ["pro_appointment_reminder_provider", "pro_appointment_reminder_client", "Recordatorio de cita", "Consulte la fecha y hora actuales de su cita."]);
    assert.equal(mine.data.push_suppressed, false); assert.equal(their.data.link, `/dashboard/profesional?tab=appointments&citaSolicitud=${b.who.id}`);
    const closed = await appointment(); await only(closed); await c.q("update pro_appointment_reminder_preferences set enabled = false, enabled_since = null where user_id = $1", [closed.owner]); await c.q("update profiles set is_disabled = true where id = $1", [closed.who.person]);
    assert.equal((await s.sendReminders(all.db, closed.send)).created, 0); on(false);
  });
  test("moved or cancelled: what was given says that it changed, and the new hour has its own", async () => {
    const s = await load(), b = await appointment(); await only(b); on(true); await s.sendReminders(all.db, b.send);
    await c.w.of(b.owner).sqlOf("update requests set status = 'cancelled' where id = ?", b.who.id);
    assert.deepEqual(await s.sendReminders(all.db, b.send + 60_000), { created: 0, invalidated: 2, failed: 0 }); assert.equal((await notices(b.who.person))[0].data.invalidated, true);
    assert.deepEqual(await s.sendReminders(all.db, b.send + 120_000), { created: 0, invalidated: 0, failed: 0 }); on(false);
  });
  test("a business that does not answer is said, and nothing is taken from the old rows", async () => {
    const s = await load(), b = await appointment(); await only(b); on(true); down.object = true;
    const before = all.touched.length, real = Date.now; let out;
    // Through the route, inside the hours of sending.
    Date.now = () => b.send; process.env.CRON_SECRET = "x";
    try { out = await s.tick.POST(new Request("https://prueba.example.test/api/internal/pro/appointment-reminders-tick", { method: "POST" })); } finally { Date.now = real; delete process.env.CRON_SECRET; down.object = false; on(false); }
    assert.equal(out.status, 500); assert.deepEqual(await out.json(), { ok: false, created: 0, invalidated: 0, failed: 1 }); assert.equal((await notices(b.owner)).length, 0);
    assert.equal(all.touched.slice(before).includes("pro_appointment_requests"), false);
  });
  test("there and back: nothing is sent twice, and what is pending still is", async () => {
    const s = await load(), b = await appointment(); await only(b);
    // The database gave one before the business was in use.
    await c.q("select pro_appointment_reminders_run($1, 100)", [new Date(b.send).toISOString()]); assert.equal((await notices(b.owner)).length, 1);
    on(true); assert.equal((await s.sendReminders(all.db, b.send)).created, 0); on(false);
    // Another one is given by the object, and goes back with the business.
    const next = await appointment(); await only(next); on(true); assert.equal((await s.sendReminders(all.db, next.send)).created, 2); on(false);
    const of = c.w.of(next.owner), { tables } = await of.everything({ owner: next.owner }), rows = {};
    for (const { name, owner, through } of t.TABLES.values()) rows[name] = owner ? (await c.q(`select to_jsonb(x) r from ${name} x where ${owner} = $1`, [next.owner])).map((r) => r.r) : (await c.q(`select to_jsonb(x) r from ${name} x where ${through[0]} = any($1::uuid[])`, [rows[through[1]].map((r) => r.id)])).map((r) => r.r);
    assert.equal(rows.pro_appointment_reminder_receipts.length, 0); assert.equal((await due(next.send, next.owner)).length, 2);
    const back = t.compare(rows, tables, next.owner, Date.now()).differences.filter((d) => d.table === "pro_appointment_reminder_receipts"); assert.equal(back.length, 2);
    await c.db.exec(t.backSql(back, tables, next.owner)); assert.deepEqual(await due(next.send, next.owner), []);
    assert.equal((await c.q("select count(*)::int n from pro_appointment_reminder_receipts where owner_id = $1 and notification_id is not null", [next.owner]))[0].n, 2);
    // And those of the database that the object does not have are not taken away.
    assert.equal(t.compare({ ...rows, pro_appointment_reminder_receipts: (await c.q("select to_jsonb(x) r from pro_appointment_reminder_receipts x where owner_id = $1", [next.owner])).map((r) => r.r) }, { ...tables, reminders: [] }, next.owner, Date.now()).differences.filter((d) => d.table === "pro_appointment_reminder_receipts").length, 0);
  });
  test("an account that is deleted leaves no reminder in the business", async () => {
    const s = await load(), b = await appointment(); await only(b); on(true); await s.sendReminders(all.db, b.send); on(false);
    const count = async () => (await c.w.of(b.owner).sqlOf("select count(*) n from reminders"))[0].n; assert.equal(await count(), 2);
    await c.w.of(b.owner).accountDeleted({ owner: b.owner, person: b.who.person }); assert.equal(await count(), 0);
  });
  test("whoever asked a business of the object may turn them on; somebody else may not", async () => {
    const s = await load(), b = await appointment(); await only(b);
    // The index says that this person asked this business something.
    const rows = (person) => (person === b.who.person ? [{ owner: b.owner }] : []);
    globalThis[Symbol.for("__cloudflare-context__")].env.DATOS_D1 = { prepare: () => ({ bind: (person) => ({ all: async () => ({ results: rows(person) }) }) }) };
    // Its appointment is only in the object.
    await c.q("delete from pro_appointment_requests where owner_id = $1", [b.owner]); await c.q("delete from pro_appointment_reminder_preferences where user_id = $1", [b.who.person]);
    const ask = async (person, body) => { Object.assign(all.who, { person, owner: person, role: null }); const r = await s.preferences[body ? "POST" : "GET"](new Request("https://prueba.example.test/api/pro/appointment-reminders", { method: body ? "POST" : "GET", headers: { origin: "https://prueba.example.test", host: "prueba.example.test", "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) })); return [r.status, await r.json()]; };
    on(true);
    assert.deepEqual(await ask(b.who.person), [200, { enabled: false, revision: 0, available: true }]);
    assert.deepEqual(await ask(b.who.person, { enabled: true, expectedRevision: 0, actionId: uid() }), [200, { enabled: true, revision: 1, available: true }]);
    const stranger = await c.account({ name: "Otra Persona" }); assert.deepEqual(await ask(stranger), [200, { enabled: false, revision: 0, available: false }]); assert.equal((await ask(stranger, { enabled: true, expectedRevision: 0, actionId: uid() }))[0], 403);
    on(false); delete globalThis[Symbol.for("__cloudflare-context__")].env.DATOS_D1;
  });
});
