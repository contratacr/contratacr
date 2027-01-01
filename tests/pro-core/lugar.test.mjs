// Run: node --test tests/pro-core/lugar.test.mjs
// Each business where its mark says (docs/infra/negocio-en-objetos.md, section 5): two businesses at the same time, one that goes to its object and one that stays, with
// somebody who works in both and somebody who asked something of both. The trip, its failures, the way back and what is not known. No network, no accounts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after } from "node:test";
import { comparator, uid } from "./_comparador.mjs";
import { functions as team, states as teamStates } from "./_equipo.mjs";
import { breakable, make, rows } from "./_indice.mjs";
import { part } from "./_partes.mjs";
import { gateway } from "./_puerta.mjs";
import { handsOf } from "./_rutas.mjs";
import { APART, crowd, nothingLost } from "./_simultaneos.mjs";
import { site } from "./_sitio.mjs";
import { functions, ROUTES, states } from "./_cobros.mjs";

const c = await comparator({ functions: { ...functions, ...team }, states: { object: async (...a) => ({ ...(await teamStates.object(...a)), ...(await states.object(...a)) }), postgres: async (...a) => ({ ...(await teamStates.postgres(...a)), ...(await states.postgres(...a)) }) }, index: true });
await make(c.w.datos); await c.db.exec(ROUTES); await c.db.exec(readFileSync("supabase/migrations/970_pro_reminders_except.sql", "utf8"));
const all = site(c), { db } = all, g = await gateway(c, ["catalog", "work-tasks", "projects", "team-roles", "company-files"]), d1 = breakable(c.w.datos); g.site.env.DATOS_D1 = d1.db;
const mode = (v) => { if (v) process.env.PRO_NEGOCIO_DO = v; else delete process.env.PRO_NEGOCIO_DO; };
after(async () => { mode(null); await c.stop(); await c.db.close(); });

const NAMES = ["catalog", "appointment-preferences", "appointment-requests", "private-estimates", "private-estimate-publications", "invoice-drafts"], P = "private-estimate-publications", R = "appointment-requests", QUIET = 60;
const FAKES = { "next/server": "export const NextResponse=Response;", "./primero": "export const avisosPrimero=()=>false;", "./primero-d1": "export const guardar=async()=>{};", "@/lib/realtime/emitir": "export const avisarCopiado=()=>{};", "@/lib/push/notify": "export const sendNotificationPush=async()=>{};", "@/lib/push/worker-auth": "export const isAuthorizedPushWorkerRequest=()=>true;" };
const load = async (...changes) => {
  const s = await all.load(`${NAMES.map((n) => `export * as ${n.replaceAll("-", "_")} from "./src/app/api/pro/${n}/route";`).join("")} export { transferBusiness } from "./src/lib/pro/core/transfer-today"; export * as change from "./src/lib/pro/core/place-change"; export * as today from "./src/lib/pro/core/place-today"; export { onlyInBase } from "./src/lib/pro/core/door"; export * as tick from "./src/app/api/internal/pro/appointment-reminders-tick/route"; export { olvidarNegocioPro } from "./src/lib/account-deletion/negocio";`, { changes: changes.filter(Boolean), fakes: FAKES });
  return { ...s, trip: (owner, action, anyway = true, quiet = QUIET) => s.transferBusiness(db, owner, action, anyway, { quiet }).then((r) => ({ status: r.status, ...r.body })) };
};
const DAY = 86_400_000, day = (n) => new Date(Date.now() - DAY / 4 + n * DAY).toISOString().slice(0, 10), at = (n, time) => `${day(n)}T${time}:00-06:00`;
const HOURS = { durationMinutes: 60, weekly: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start: "08:00", end: "16:00" })), closedDates: [], specialHours: [] };
const issuer = { issuerName: "Negocio de Prueba", issuerIdType: "company", issuerId: "3101000000", issuerEmail: "ventas@example.test", issuerPhone: "2222-0000", issuerAddress: "Atenas", issuerActivity: "4330.0" };
const client = (name) => ({ id: uid(), name, email: "", phone: "8888-0000", notes: "", archived: false });
/** Saved as the page of clients does it: with the revision that it says it saw. */
const save = (app, person, row, ws, revision) => g.ask(app, person, "catalog", { ws, method: "PATCH", body: { kind: "clients", revision, rows: [row], movements: [], importing: false, clientActionId: uid(), clientWriteMode: "create" } });
const list = async (app, person, ws) => { const r = await g.ask(app, person, "catalog", { ws, query: "?kind=clients" }); return r.status === 200 ? { names: r.body.items.map((i) => i.name).sort(), revision: r.body.revision } : r.status; };
const inBase = async (owner) => (await c.q("select name from pro_clients where user_id=$1 order by name", [owner])).map((r) => r.name).filter((n) => !n.startsWith("Persona Interesada"));
const inObject = async (owner) => (await c.w.of(owner).left()).tables.length ? (await c.w.of(owner).sqlOf("select name from clients order by name")).map((r) => r.name).filter((n) => !n.startsWith("Persona Interesada")) : null;
const own = (names) => names.filter((n) => !n.startsWith("Persona Interesada"));

/** Two businesses in the database, each one with a client of its own, somebody who works in both, somebody who only looks, and a person who asked for something in both and has a quote of each. */
async function two(s) {
  mode(null);
  const [a, b] = [await c.business({ hours: HOURS }), await c.business({ hours: HOURS })], email = `ambos${uid()}@example.test`, member = await c.account({ name: "Persona de los Dos", email }), reader = await c.account({ name: "Persona que Mira", email: `mira${uid()}@example.test` }), person = await c.account({ name: "Persona Interesada", email: `p${uid()}@example.test` });
  for (const [owner, who, mail, role] of [[a, member, email, "manager"], [b, member, email, "manager"], [a, reader, c.people.get(reader).email, "read_only"]]) {
    const codeHash = g.hash(uid()); await c.q("select pro_company_team_mutate($1,$2::jsonb,null)", [owner, { action: "invite", actionId: uid(), email: mail, role, codeHash, locale: "es" }]); await c.q("select pro_company_team_mutate($1,$2::jsonb,$3)", [who, { action: "accept", actionId: uid(), codeHash }, mail]);
  }
  const h = handsOf(all, s, a), as = (p) => ({ person: p, owner: p }), act = (route, body, who) => h.post(route, { actionId: uid(), ...body }, who), them = as(person), made = {};
  for (const [owner, name] of [[a, "Clienta de A"], [b, "Clienta de B"]]) {
    await c.q("insert into pro_appointment_notice_rollout(owner_id,enabled) values($1,true) on conflict do nothing", [owner]); await act("appointment-preferences", { enabled: true, revision: 0 }, as(owner));
    assert.equal((await h.patch("catalog", { kind: "clients", revision: 0, rows: [client(name)], movements: [], importing: false, clientActionId: uid(), clientWriteMode: "create" }, as(owner))).status, 200);
    const id = uid(), asked = await act(R, { action: "create", id, professionalId: owner, service: "Limpieza", durationMinutes: 60, locationKind: "agree", locationText: "", note: "", start: at(5, "09:00"), preferredDay: null, preference: "" }, them); assert.equal(asked.status, 200, JSON.stringify(asked.body));
    made[owner] = { request: id, quote: await quote(h, act, as(owner), person, id) };
  }
  return { a, b, member, reader, person, stranger: await c.business(), h, act, as, them, made };
}
async function quote(h, act, me, person, requestId) {
  const s = (await h.get("private-estimates", { view: "context", clientId: `reservation-${person}` }, me)).body, estimateId = uid(), publicationId = uid();
  const saved = await act("private-estimates", { action: "save", estimateId, revision: 0, clientId: s.client.id, clientFingerprint: s.clientFingerprint, source: s.source, issuer, title: "Limpieza de sala", notes: "", currency: "CRC", validUntil: null, refreshClient: false, lines: [{ id: uid(), description: "Limpieza", unit: "m2", qtyMilli: 1000, unitPriceCents: 5000, discountBps: 0, taxBps: 1300, catalogProductId: null }] }, me); assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const r = await act(P, { action: "publish", publicationId, estimateId, estimateRevision: 1, recipient: { kind: "linked", requestId, recipientId: person } }, me); assert.equal(r.status, 200, JSON.stringify(r.body)); return { publicationId, contentHash: r.body.publication.contentHash };
}
const goes = async (s, owner) => { mode("1"); const r = await s.trip(owner, "go", "everything"); assert.equal(r.status, 200, JSON.stringify(r)); return r; };

/** Nobody went: the same as always, and no object is asked. Off, not even where they are. */
async function nobody(s, app) {
  const { a, member, person, h, them } = await two(s); d1.state.asked = 0; const before = [await list(app, member, a), (await h.get(R, { view: "client" }, them)).body, (await h.get(P, { view: "list", side: "client" }, them)).body]; assert.equal(d1.state.asked, 0, "off, D1 is not asked");
  mode("1"); s.today.forgetPlaces(); all.calls.object = 0; const now = [await list(app, member, a), (await h.get(R, { view: "client" }, them)).body, (await h.get(P, { view: "list", side: "client" }, them)).body]; assert.deepEqual(now, before); assert.equal(all.calls.object, 0); assert.ok(!g.asked.some((x) => x.startsWith("object:")));
  assert.equal((await save(app, member, client("Otra de A"), a, before[0].revision)).status, 200); assert.equal((await inBase(a)).length, 2); assert.equal(await inObject(a), null, "a business that did not go leaves nothing in its object");
  // Everything of one request with one question, and none again in the next seconds.
  d1.state.asked = 0; await list(app, member, a); await list(app, member, a); assert.ok(d1.state.asked <= 1, `${d1.state.asked} questions`);
}

/** One goes while people use both. */
async function crossing(s, app) {
  const { a, b, member, reader, person, stranger, h, act, as, them, made } = await two(s); mode("1");
  const rev = { a: (await list(app, member, a)).revision, b: (await list(app, member, b)).revision };
  // On its way: it is read, it is said why it is not written, and the other one goes on.
  const going = s.trip(a, "go", "everything", 1500); await new Promise((r) => setTimeout(r, 700)); assert.equal((await s.change.placeNow(a)).home, "to_object");
  const again = await s.trip(a, "go", "everything"), shut = await save(app, member, client("Perdida"), a, rev.a), open = await save(app, member, client("Nueva de B"), b, rev.b), seen = await list(app, member, a), asked = await act(R, { action: "cancel", id: made[a].request, revision: 0, note: "" }, them); assert.equal((await s.change.placeNow(a)).home, "to_object", "all of that was on the way");
  assert.equal(again.error, "already"); assert.equal(shut.status, 503); assert.equal(shut.body.code, "business_moving"); assert.match(shut.body.error, /Estamos pasando su negocio/); assert.equal(open.status, 200); assert.deepEqual(own(seen.names), ["Clienta de A"]); assert.equal(asked.status, 503, "whoever asked something of it neither");
  assert.equal((await g.ask(app, member, "work-tasks", { ws: a, method: "POST", body: {}, handler: null })).by, "middleware"); assert.equal((await g.ask(app, member, "work-tasks", { ws: b, method: "POST", body: {}, handler: null })).by, "route");
  const r = await going; assert.equal(r.status, 200, JSON.stringify(r)); assert.equal(r.place, "object"); assert.deepEqual(await inBase(a), ["Clienta de A"]); assert.deepEqual(await inObject(a), ["Clienta de A"]);
  // Somebody who works in both, one after the other.
  const x = await list(app, member, a), y = await list(app, member, b); assert.deepEqual([own(x.names), own(y.names)], [["Clienta de A"], ["Clienta de B", "Nueva de B"]]);
  const wrote = [await save(app, member, client("Nueva de A"), a, x.revision), await save(app, member, client("Tercera de B"), b, y.revision)]; assert.deepEqual(wrote.map((w) => w.status), [200, 200], JSON.stringify(wrote));
  assert.deepEqual(await inObject(a), ["Clienta de A", "Nueva de A"]); assert.deepEqual(await inBase(a), ["Clienta de A"], "nothing in the rows that stayed behind"); assert.deepEqual(await inBase(b), ["Clienta de B", "Nueva de B", "Tercera de B"]); assert.equal(await inObject(b), null);
  // In which ones they work: the two, once each.
  const mine = await g.ask(app, member, "team-roles"); assert.deepEqual(mine.body.memberships.map((m) => m.ownerId).sort(), [a, b].sort());
  // Nobody else.
  for (const ws of [a, b]) { const no = await list(app, stranger, ws); assert.ok(typeof no === "number" || !own(no.names).length, "somebody else sees nothing"); assert.notEqual((await g.ask(app, stranger, "catalog", { ws, handler: null })).body?.owner, ws); }
  assert.deepEqual(own((await list(app, reader, a)).names), ["Clienta de A", "Nueva de A"]); assert.equal((await save(app, reader, client("x"), a, x.revision + 1)).status, 403, "whoever only looks does not write"); assert.notEqual((await g.ask(app, reader, "catalog", { ws: b, handler: null })).body?.owner, b);
  // What is only in the database is closed for the one that went.
  assert.equal((await g.ask(app, a, "bids", { handler: null })).status, 503); assert.equal((await g.ask(app, b, "file-versions", { handler: null })).by, "route"); assert.equal((await s.onlyInBase(a, new Request("https://x.test")))?.status, 503); assert.equal(await s.onlyInBase(b, new Request("https://x.test")), null);
  // A file of the library, which stays in the database, is not copied to a job that is not there any more.
  const copy = { action: "copy", actionId: uid(), fileId: uid(), revision: 1, workId: "x", targetFileId: uid() }, files = (o) => g.ask(app, o, "company-files", { method: "POST", body: copy }); assert.equal((await files(a)).status, 503); assert.equal((await files(b)).status, 403, "its own route answers: that file does not exist"); assert.equal((await g.ask(app, a, "company-files", { query: "?view=list&scope=folder&status=active&type=all" })).status, 200);
  // The person who asked in both sees the two, once each, and answers each one where it is.
  const both = (await h.get(R, { view: "client" }, them)).body.items.map((i) => i.id); assert.deepEqual([...both].sort(), [made[a].request, made[b].request].sort()); const quotes = (await h.get(P, { view: "list", side: "client" }, them)).body.items.map((i) => i.publicationId); assert.deepEqual([...quotes].sort(), [made[a].quote.publicationId, made[b].quote.publicationId].sort());
  for (const o of [a, b]) { assert.equal((await h.get(P, { view: "detail", publicationId: made[o].quote.publicationId }, them)).status, 200); const yes = await act(P, { action: "accept", ...made[o].quote, revision: 1 }, them); assert.equal(yes.status, 200, JSON.stringify(yes.body)); assert.equal((await act(R, { action: "cancel", id: made[o].request, revision: 0, note: "" }, as(stranger))).status, 403); assert.equal((await act(R, { action: "cancel", id: made[o].request, revision: 0, note: "Ya no" }, them)).status, 200); }
  const status = async (o) => (await c.q("select s.status from pro_private_estimate_publication_states s where publication_id=$1", [made[o].quote.publicationId]))[0].status; assert.deepEqual([await status(a), await status(b)], ["shared", "accepted"]);
  assert.deepEqual([(await c.q("select status from pro_appointment_requests where id=$1", [made[a].request]))[0].status, (await c.q("select status from pro_appointment_requests where id=$1", [made[b].request]))[0].status], ["confirmed", "cancelled"]);
  // A new one to each: only where that business is.
  for (const o of [a, b]) { const id = uid(); assert.equal((await act(R, { action: "create", id, professionalId: o, service: "Limpieza", durationMinutes: 60, locationKind: "agree", locationText: "", note: "", start: at(7, "10:00"), preferredDay: null, preference: "" }, them)).status, 200); assert.equal((await c.q("select 1 from pro_appointment_requests where id=$1", [id])).length, o === b ? 1 : 0); const seen = await h.get(R, { view: "detail", id }, them); assert.equal(seen.status, 200); assert.equal(seen.body.apart, o === a ? true : undefined, "its client is told which one is in its object, so that nothing that waits is offered"); }
  // Whoever is taken out of the one that went is out of it at once, whatever its old rows say, and goes on in the other.
  const members = (await g.ask(app, a, "team-roles")).body.members, m = members.find((v) => v.userId === member); assert.equal((await g.ask(app, a, "team-roles", { method: "POST", body: { action: "remove", actionId: uid(), memberId: m.id, revision: m.revision } })).status, 200);
  assert.notEqual((await g.ask(app, member, "catalog", { ws: a, handler: null })).body?.owner, a); assert.equal((await g.ask(app, member, "catalog", { ws: b, handler: null })).body.owner, b);
}

/** Whatever fails half way, the business is where it was and goes on. */
async function halfway(s, app) {
  const { a, member } = await two(s); mode("1"); const works = async (why) => { assert.equal((await s.change.placeNow(a)).home, "base", why); assert.equal(await inObject(a), null, `${why}: nothing stays in the object`); s.today.forgetPlaces(); const l = await list(app, member, a); assert.equal((await save(app, member, client(`Después de ${why}`), a, l.revision)).status, 200, why); };
  g.down.object = "receive"; try { assert.equal((await s.trip(a, "go", "everything")).status, 503); } finally { g.down.object = false; } await works("no llega");
  // It arrives, and then something fails.
  g.down.object = "outbox"; try { assert.equal((await s.trip(a, "go", "everything")).status, 503); } finally { g.down.object = false; } await works("llega y falla");
  // Somebody who had started before changes a row in the middle.
  const from = db.from; let n = 0; db.from = (t) => { if (t === "pro_clients") n++; const q = from(t); if (t === "pro_clients" && n === 4) { const then = q.then; q.then = (y, x) => c.q("update pro_clients set notes='tarde' where user_id=$1", [a]).then(() => then(y, x)); } return q; };
  try { const r = await s.trip(a, "go", "everything"); assert.equal(r.error, "changed_meanwhile", `${n} ${JSON.stringify(r)}`); } finally { db.from = from; } assert.equal(n >= 4, true); await works("cambio tarde");
  // D1 stops answering when it is about to say that it arrived: it is not known, and nothing is erased or opened by guessing.
  const batch = d1.db.batch; d1.db.batch = async () => { d1.state.down = true; throw new Error("D1_ERROR"); };
  try { assert.equal((await s.trip(a, "go", "everything")).error, "not_known"); } finally { d1.db.batch = batch; d1.state.down = false; } assert.deepEqual((await inObject(a))?.length > 0, true); assert.equal((await s.change.placeNow(a)).home, "to_object"); s.today.forgetPlaces(); assert.equal((await save(app, member, client("x"), a, 0)).status, 503);
  // A trip that was lost does not close a business for ever, and does not arrive late.
  const { token } = await s.change.placeNow(a); await c.w.datos.prepare("update pro_place set since = since - 400000 where owner = ?").bind(a).run(); s.today.forgetPlaces(); assert.equal(await s.change.arrive(a, token, Date.now()), false); assert.equal((await save(app, member, client("Sigue"), a, (await list(app, member, a)).revision)).status, 200); assert.equal((await s.trip(a, "go", "everything")).status, 200); assert.ok((await inObject(a)).includes("Sigue"));
}

/** It is not known where it is: it is said, and nobody writes in either of the two. */
async function unknown(s, app) {
  const { a, b, member, person, h, act, them, made } = await two(s); await goes(s, a); const l = await list(app, member, b), before = [await inBase(a), await inObject(a), await inBase(b)];
  const closed = async () => {
    s.today.forgetPlaces(); for (const ws of [a, b]) { const r = await save(app, member, client("Perdida"), ws, l.revision); assert.equal(r.status, 503); s.today.forgetPlaces(); assert.equal(await list(app, member, ws), 503); }
    assert.equal((await act(R, { action: "cancel", id: made[a].request, revision: 0, note: "" }, them)).status, 503); assert.equal((await h.get(R, { view: "client" }, them)).status, 503); assert.equal((await s.onlyInBase(b, new Request("https://x.test"))).status, 503); assert.equal(await s.today.awayFromBase(), null);
    assert.deepEqual([await inBase(a), await inObject(a), await inBase(b)], before);
  };
  d1.state.down = true; try { await closed(); } finally { d1.state.down = false; }
  const kept = g.site.env.DATOS_D1; delete g.site.env.DATOS_D1; try { await closed(); } finally { g.site.env.DATOS_D1 = kept; } void person;
  s.today.forgetPlaces(); assert.deepEqual(own((await list(app, member, a)).names), ["Clienta de A"]);
}

/** It comes back with what was done there. */
async function back(s, app) {
  const { a, b, member, person, h, them, made } = await two(s); mode("1"); for (const x of ["return", "cancel", "finish", "back"]) assert.equal((await s.trip(a, x)).status, 409, x); await goes(s, a); assert.equal((await s.trip(a, "erase")).error, "in_use"); assert.equal((await s.trip(a, "back")).error, "not_returning"); assert.equal((await s.trip(a, "go", "everything")).error, "already");
  let l = await list(app, member, a); assert.equal((await save(app, member, client("Hecha allá"), a, l.revision)).status, 200); l = await list(app, member, a);
  assert.equal((await s.trip(a, "return")).status, 200); const shut = await save(app, member, client("Tarde"), a, l.revision); assert.equal(shut.status, 503); assert.equal(shut.body.code, "business_moving"); assert.deepEqual(own((await list(app, member, a)).names), ["Clienta de A", "Hecha allá"], "it is read there until it is back");
  // Whoever still remembers that it was open is stopped by the object itself.
  const direct = await c.w.of(a).ask(c.call(a, a, "clients.save", { mode: "create", revision: l.revision, row: client("Tarde") })); assert.equal(direct.code, "XX000"); assert.ok((await c.w.of(a).ask(c.call(a, a, "clients.page", {}))).ok);
  // It stays after all, and is used again.
  assert.equal((await s.trip(a, "cancel")).status, 200); assert.equal((await save(app, member, client("Otra de allá"), a, l.revision)).status, 200);
  assert.equal((await s.trip(a, "return")).status, 200); assert.equal((await s.trip(a, "return")).status, 200); assert.equal((await s.trip(a, "finish")).error, "different", "not with something only there");
  const { sql } = await s.trip(a, "back"); await c.db.exec(sql); const done = await s.trip(a, "finish"); assert.equal(done.status, 200, JSON.stringify(done)); assert.equal((await s.trip(a, "where")).place, "base");
  assert.deepEqual(await inBase(a), ["Clienta de A", "Hecha allá", "Otra de allá"]); l = await list(app, member, a); assert.deepEqual(own(l.names), ["Clienta de A", "Hecha allá", "Otra de allá"]); assert.equal((await save(app, member, client("De vuelta"), a, l.revision)).status, 200); assert.ok((await inBase(a)).includes("De vuelta")); assert.ok(!(await inObject(a)).includes("De vuelta"));
  assert.deepEqual((await h.get(R, { view: "client" }, them)).body.items.map((i) => i.id).sort(), [made[a].request, made[b].request].sort()); assert.deepEqual(await rows(c.w.datos, "select * from pro_place where owner = ?", a), []); assert.deepEqual(await rows(c.w.datos, "select * from pro_place_people where owner = ?", a), []); void person;
  // And it may go again, with the new rows, once what was left there is erased.
  assert.equal((await s.trip(a, "erase")).status, 200); await goes(s, a); assert.ok((await inObject(a)).includes("De vuelta"));
}

/**
 * Many saving charges at the same time, by two copies of the site that remember where the business is for REMEMBERED, while it goes, comes back and what was left there is erased at once.
 * What was said to be saved is where the business is, and never in the place that it left.
 * REMEMBERED has to be longer than the whole way back (return, text, finish) on a busy machine: with 1 s, whoever remembered the old place
 * had already forgotten it, and the mistakes of the way back went unnoticed.
 */
const REMEMBERED = 4_000, QUIET_AT_ONCE = REMEMBERED + 3_000, KEPT = ["core/place-today.ts", "KEPT_MS = 5_000", `KEPT_MS = ${REMEMBERED}`], LINE = { kind: "service", productId: null, sku: "", description: "Visita", unit: "u", cabys: "", quantity: "1", unitPrice: "1000", discountType: "percent", discount: "0", discountReason: "", taxTreatment: "vat", taxRate: "13" };
async function atOnce(quiet = QUIET_AT_ONCE, ...changes) {
  const one = await load(KEPT, ...changes), other = await load(KEPT, APART, ...changes), { a, member } = await two(one), who = [{ person: a, owner: a }, { person: member, owner: a, role: "manager" }], pause = (ms) => new Promise((r) => setTimeout(r, ms)); mode("1");
  const clientId = (await c.q("select id from pro_clients where user_id=$1 and name='Clienta de A'", [a]))[0].id, doors = [one, other].flatMap((s) => who.map((as) => async (requestId) => (await handsOf(all, s, a).post("invoice-drafts", { action: "create_direct", requestId, clientId, title: "Visita", notes: "", lines: [LINE] }, as)).status));
  const base = async () => (await c.q("select id::text id from pro_invoice_drafts where user_id=$1", [a])).map((r) => r.id), object = async () => ((await c.w.of(a).left()).tables.length ? (await c.w.of(a).sqlOf("select id from charges")).map((r) => r.id) : []), money = async () => [Number((await c.q("select coalesce(sum(total_cents),0) n from pro_invoice_drafts where user_id=$1", [a]))[0].n), (await c.w.of(a).sqlOf("select coalesce(sum(total_cents),0) n from charges"))[0].n];
  let many; try {
  // There. What was saved before the mark, or by whoever still remembered the old place, was read after it.
  many = crowd(doors); await pause(400); const go = await one.trip(a, "go", "everything", quiet), moved = many.mark(); assert.equal(go.status, 200, JSON.stringify(go)); await pause(REMEMBERED + 200); let said = await many.stop();
  nothingLost(said, { there: await object(), behind: await base(), moved: moved - quiet + REMEMBERED + 100 }); assert.ok(said.some((s) => s.status === 200 && s.from > moved), "it is written there"); assert.equal((await one.trip(a, "compare")).same, false);
  // Back, with everybody saving, and the object erased the moment that it is over.
  many = crowd(doors); await pause(400); const held = many.mark(); assert.equal((await one.trip(a, "return")).status, 200); const { sql } = await one.trip(a, "back"); await c.db.exec(sql); const done = await one.trip(a, "finish"); assert.equal(done.status, 200, JSON.stringify(done)); const [x, y] = await money(); assert.equal(x, y, "the same money in the two"); const left = await object();
  assert.equal((await one.trip(a, "erase", true, quiet)).status, 200); await pause(300); said = said.concat(await many.stop()); nothingLost(said, { there: await base(), behind: left, moved: held + 50 }); assert.deepEqual(await object(), [], "nobody writes in what was erased"); assert.ok(said.some((s) => s.status === 200 && s.from > held + REMEMBERED), "it is written in the database again");
  await pause(REMEMBERED + 100); one.today.forgetPlaces();
  } finally { await many.stop(); }
}

/** What may still be written in the database from outside stops the trip, unless it is an account of tests. */
async function behind(s) {
  const { a } = await two(s); mode("1"); const from = db.from; db.from = (t) => (t === "pro_esign_requests" ? from("pro_clients") : from(t));
  try { const r = await s.trip(a, "go", true); assert.equal(r.error, "still_written_outside"); assert.deepEqual(r.behind, ["firmas electrónicas"]); assert.equal((await s.change.placeNow(a)).home, "base"); assert.equal((await s.trip(a, "go", false)).error, "it_waits"); assert.match(r.message, /se queda en la base porque usa .*: firmas electrónicas\. No se movió nada\./); } finally { db.from = from; }
}

/** The reminders of appointments, by the task of every minute: each business from its place, nobody twice. */
async function reminders(s) {
  const { a, b, person } = await two(s), both = [a, b]; await c.q("update pro_appointment_reminder_rollout set enabled=false"); for (const o of both) await c.q("insert into pro_appointment_reminder_rollout(owner_id,enabled) values($1,true)", [o]);
  for (const p of [a, b, person]) await c.q("insert into pro_appointment_reminder_preferences(user_id,enabled,revision,enabled_since) values($1,true,1,now())", [p]);
  await goes(s, a); const send = Date.parse(at(5, "09:00")) - DAY, real = Date.now, given = async () => (await c.q("select user_id u, data->>'link' l from notifications where type like 'pro_appointment_reminder%' and user_id = any($1)", [[a, b, person]])).map((r) => r.u).sort();
  const tick = async () => { Date.now = () => send; process.env.CRON_SECRET = "x"; try { const r = await s.tick.POST(new Request("https://prueba.example.test/api/internal/pro/appointment-reminders-tick", { method: "POST" })); return [r.status, await r.json()]; } finally { Date.now = real; delete process.env.CRON_SECRET; s.today.forgetPlaces(); } };
  // It is not known where they are: nobody is reminded in this round.
  d1.state.down = true; try { assert.equal((await tick())[0], 500); } finally { d1.state.down = false; } assert.deepEqual(await given(), []);
  const first = await tick(); assert.equal(first[0], 200, JSON.stringify(first)); while ((await tick())[1].created); assert.deepEqual(await given(), [a, b, person, person].sort());
  assert.deepEqual((await c.q("select distinct owner_id o from pro_appointment_reminder_receipts where owner_id = any($1)", [both])).map((r) => r.o), [b], "the rows that stayed behind remind nobody"); await assert.rejects(c.q("select pro_appointment_reminders_run_except(now(),100,null)"));
}

/** A person who is deleted: in the businesses of the two places, and their own, which may not be on its way. */
async function deleted(s) {
  const { a, b, person, member } = await two(s); void b; await goes(s, a); await s.trip(a, "return"); await assert.rejects(s.olvidarNegocioPro(db, a), /on its way/); await s.trip(a, "cancel");
  const has = async (p) => (await c.w.of(a).sqlOf("select person from members where person = ? union all select client from requests where client = ?", p, p)).length; assert.equal(await has(person), 1); await (await s.olvidarNegocioPro(db, person))(); assert.equal(await has(person), 0); assert.equal(await has(member), 1);
  assert.deepEqual(await rows(c.w.datos, "select 1 from pro_place_people where person = ?", person), []); await (await s.olvidarNegocioPro(db, a))(); assert.deepEqual((await c.w.of(a).left()).tables, []); assert.equal((await s.change.placeNow(a)).home, "base");
}

part("scenes", () => {
  let s, app; const ready = async (scene) => { s ??= await load(); app ??= await g.load(); s.today.forgetPlaces(); try { await scene(s, app); } finally { mode(null); s.today.forgetPlaces(); } };
  test("nobody went: the same as always", () => ready(nobody)); test("one goes and the other stays, and nothing crosses", () => ready(crossing)); test("it fails half way", () => ready(halfway)); test("it is not known where it is", () => ready(unknown));
  test("it comes back with what was done there", () => ready(back)); test("what is still written outside stops it", () => ready(behind)); test("many saving while it goes and comes back, and while its place is remembered", () => ready(() => atOnce())); test("the reminders, each one from its place", () => ready(reminders)); test("a person who is deleted", () => ready(deleted));
});
part("mistakes", () => {
  const place = "core/place-today.ts", mixed = "core/database-mixed.ts", trip = "core/transfer-today.ts", gate = "core/place-gate.ts";
  // `side`: which of the two copies of the site has the mistake.
  for (const [what, scene, side, ...change] of [
    ["not known is the database", unknown, "both", place, "if (!found) return null;\n  const others", 'if (!found) return { home: "base", others: new Map() };\n  const others'], ["on its way it is written", crossing, "app", gate, "return onItsWay(at.home) &&", "return false &&"],
    ["whoever asked something goes on writing", crossing, "s", mixed, 'return write && onItsWay(home) ? "busy" :', "return"], ["what a person asked is looked for only in the database", crossing, "s", mixed, "const whose = found.get(w.key); if (whose) return by(whose, w.write);", 'const whose = found.get(w.key); if (whose) return "today";'],
    ["the old rows are shown too", crossing, "s", mixed, 'homes.get(whose.get(i[id] as string) ?? "") !== "object"', "true"], ["the businesses of others are not looked at", crossing, "s", place, 'if (r.owner !== id && home !== "base") others.set(r.owner, home);', ""],
    ["it goes although something changed", halfway, "s", trip, "if (canonical(await once(db, owner)) !== canonical(rows))", "if (false)"], ["what arrived stays", halfway, "s", trip, "if (arrived) await there.erase({ owner }); return answer;", "return answer;"], ["not known if it arrived, it is erased", halfway, "s", trip, "if (!(await stay(owner, token).catch(() => false))) return", "if (!(await stay(owner, token).catch(() => true))) return"],
    ["it is there before nobody writes", crossing, "s", trip, "if (!(await leave(owner, token, Date.now())))", "if (await leave(owner, token, Date.now()), false)"], ["what is still written outside goes", behind, "s", trip, "coreOn() && behind.length", "false && behind.length"], ["it comes back with something only there", back, "s", trip, "if (differences.length) return no(409,", "if (false) return no(409,"],
    ["coming back, it is still written", back, "app", "core/place-today.ts", 'home === "to_object" || home === "to_base";', 'home === "to_object";'], ["a role of the old rows", crossing, "app", "pro/workspace-gate.ts", "livesThere(home)?await (await import", "false ? await (await import"],
    ["the rows that stayed behind remind", reminders, "s", "appointment-reminders-tick/route.ts", "except=away.map(b=>b.owner);", "except=[];"], ["the objects do not remind", reminders, "s", "appointment-reminders-tick/route.ts", "if(there.size)", "if(false)"], ["deleted on its way", deleted, "s", "account-deletion/negocio.ts", "if (marked && onItsWay(", "if (false && onItsWay("],
  ]) test(`noticed: ${what}`, async () => {
    const s = await load(side === "app" ? undefined : change), app = await g.load(side === "s" ? undefined : change); s.today.forgetPlaces();
    try { await assert.rejects(async () => scene(s, app), (e) => e.code === "ERR_ASSERTION" || e instanceof TypeError); } finally { mode(null); s.today.forgetPlaces(); d1.state.down = false; g.down.object = false; }
  });
  // Many at once: read before those who remembered the old place forget it, or without anybody shutting the object on the way back.
  for (const [what, quiet, ...change] of [["it is read too soon", 0], ["the object is not shut", QUIET_AT_ONCE, trip, "(await there.hold({ owner, on: true }))", "true"], ["it is erased while somebody remembers it", QUIET_AT_ONCE, trip, "if (marked) { await pause(quiet); const now", "if (marked) { const now"]])
    test(`noticed: ${what}`, async () => { try { await assert.rejects(atOnce(quiet, ...(change.length ? [change] : [])), { code: "ERR_ASSERTION" }); } finally { await new Promise((r) => setTimeout(r, REMEMBERED + 100)); mode(null); } });
});
