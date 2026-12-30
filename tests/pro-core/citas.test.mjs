// Run: node --test tests/pro-core/citas.test.mjs
// The agenda of a business and what people ask it from the site, in its Durable Object, against the functions of the database (docs/infra/negocio-en-objetos.md).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { functions, ROUTES, states } from "./_citas.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { part } from "./_partes.mjs";

const c = await comparator({ functions, states });
await c.db.exec(ROUTES);
after(async () => { await c.stop(); await c.db.close(); });

const HOUR = 3_600_000, DAY = 24 * HOUR, day = (n) => new Date(Date.now() - 6 * HOUR + n * DAY).toISOString().slice(0, 10);
/** "2026-12-31T09:00:00-06:00", `n` days from today in Costa Rica. */
const at = (n, time) => `${day(n)}T${time}:00-06:00`;
const week = (start, end) => [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start, end }));
const hours = (patch = {}) => ({ durationMinutes: 60, weekly: week("08:00", "12:00"), closedDates: [], specialHours: [], ...patch });
const refuses = async (k, person, owner, command, base, cases) => { for (const [bad, error] of cases) assert.equal(await k.step(person, owner, command, { ...base, ...bad }), error, `${command} ${JSON.stringify(bad)}`); };
/** A business that receives requests and tells about them. */
async function open(k, patch = {}) {
  const owner = await k.business(patch);
  await k.q("insert into pro_appointment_notice_rollout(owner_id,enabled) values($1,true) on conflict do nothing", [owner]);
  await k.step(owner, owner, "appointments.save_preferences", { enabled: true, revision: 0 });
  await k.step(owner, owner, "clients.save", { mode: "create", revision: 0, row: { id: uid(), name: "Primer Cliente", email: "", phone: "", notes: "", archived: false } });
  return owner;
}
/** The first thing that a business has is an appointment (migration 951): taken right away, confirmed or accepted. */
async function first(k) {
  for (const way of ["now", "confirm", "accept"]) {
    const owner = await k.business({ hours: hours() }), person = await k.account({ name: "Persona Interesada" }), need = { id: uid(), label: "Qué hay que limpiar", service: "", required: true }; await k.q("insert into pro_appointment_notice_rollout(owner_id,enabled) values($1,true)", [owner]);
    await k.step(owner, owner, "appointments.save_preferences", { enabled: true, revision: 0 }); if (way === "confirm") await k.step(owner, owner, "visits.save_settings", { revision: 0, bufferMinutes: 0, noticeMinutes: 15, questions: [need] });
    const asked = asks(way === "accept" ? { preferredDay: day(3) } : { start: at(3, "09:00") }), { id } = asked; await k.step(person, owner, "bookings.create", asked);
    if (way === "confirm") { await k.step(person, owner, "bookings.answer", { requestId: id, revision: 0, answers: [{ id: need.id, value: "La sala" }] }); await k.step(owner, owner, "appointments.confirm", { id, revision: 1 }); }
    if (way === "accept") { await k.step(owner, owner, "appointments.propose", { id, revision: 0, start: at(3, "09:00"), durationMinutes: 60, note: "" }); await k.step(person, owner, "bookings.accept", { id, revision: 1 }); }
    const { revision } = await k.step(owner, owner, "clients.read", { id: `reservation-${person}` }); assert.equal(revision, 1, way); await k.step(owner, owner, "clients.save", { mode: "create", revision: 1, row: { id: uid(), name: "Otra Clienta", email: "", phone: "", notes: "", archived: false } });
  }
}
const asks = (patch = {}) => ({ id: uid(), service: "Limpieza de tapicería", durationMinutes: 60, locationKind: "agree", locationText: "", note: " Portón negro ", start: null, preferredDay: null, preference: "De mañana", ...patch });
const opening = (k, owner, revision, n, from = "08:00", to = "12:00") => k.step(owner, owner, "agenda.open", { revision, start: at(n, from), end: at(n, to) });

/** Asked, proposed, agreed, cancelled: the whole way, without a week of its own. */
async function agreed(k) {
  const owner = await k.business(), person = await k.account({ name: "Persona Interesada" }), other = await k.account({ name: "Otra Persona" });
  await k.q("insert into pro_appointment_notice_rollout(owner_id,enabled) values($1,true)", [owner]);
  await k.step(owner, owner, "appointments.preferences"); const one = asks();
  assert.equal(await k.step(owner, owner, "appointments.save_preferences", { enabled: true, revision: 1 }), "40001"); await k.twice(owner, owner, "appointments.save_preferences", { enabled: false, revision: 0 });
  assert.equal(await k.step(person, owner, "bookings.create", one), "42501", "it does not receive requests now");
  await k.step(owner, owner, "appointments.save_preferences", { enabled: true, revision: 1 });
  await k.twice(person, owner, "bookings.create", one); const id = one.id;
  await refuses(k, person, owner, "bookings.create", asks(), [
    [{ id }, "22023"], [{ service: " " }, "22023"], [{ service: "x".repeat(161) }, "22023"], [{ durationMinutes: 20 }, "22023"], [{ durationMinutes: 495 }, "22023"], [{ locationKind: "casa" }, "22023"], [{ locationKind: "customer" }, "22023"], [{ locationText: "x".repeat(501) }, "22023"], [{ note: 3 }, "22023"], [{ otra: 1 }, "22023"],
    [{ preferredDay: day(-1) }, "22023"], [{ preferredDay: day(91) }, "22023"], [{ preferredDay: "2027-02-30" }, "22023"], [{ start: at(3, "09:00") }, "40001"], [{ start: "mañana" }, "40001"],
  ]);
  assert.equal(await k.step(owner, owner, "bookings.create", asks()), "42501", "not to oneself");
  await k.step(person, owner, "bookings.create", asks({ service: "Otra", locationKind: "customer", locationText: " Casa azul ", preferredDay: day(2) }));
  for (const [who, side] of [[person, "bookings"], [other, "bookings"], [owner, "appointments"]]) { await k.step(who, owner, `${side}.list`); await k.step(who, owner, `${side}.read`, { id }); await k.step(who, owner, `${side}.list`, { status: "requested" }); }
  assert.equal(await k.step(other, owner, "bookings.read", { id }), "P0002", "of somebody else, nothing");
  for (const [command, args] of [["bookings.cancel", { id, revision: 0, note: "" }], ["bookings.accept", { id, revision: 0 }], ["bookings.preparation", { requestId: id }]]) assert.equal(await k.step(other, owner, command, args), "42501", command);

  await opening(k, owner, 0, 3); assert.equal(await opening(k, owner, 1, 3, "11:00", "13:00"), "22023", "one over the other"); assert.equal(await opening(k, owner, 0, 4), "40001");
  assert.equal(await k.step(owner, owner, "appointments.confirm", { id, revision: 0 }), "40001", "nobody said an hour");
  const proposal = { id, revision: 0, start: at(3, "09:00"), durationMinutes: 90, note: " Llevo escalera " };
  await refuses(k, owner, owner, "appointments.propose", proposal, [[{ revision: 1 }, "40001"], [{ start: at(3, "09:10") }, "40001"], [{ start: at(3, "11:00") }, "40001"], [{ start: at(4, "09:00") }, "40001"], [{ start: at(95, "09:00") }, "40001"], [{ durationMinutes: 1000 }, "22023"], [{ durationMinutes: 50 }, "40001"], [{ note: "x".repeat(501) }, "22023"], [{ id: uid() }, "42501"]]);
  await k.twice(owner, owner, "appointments.propose", proposal); await k.step(person, owner, "bookings.read", { id }); await k.step(owner, owner, "appointments.inbox", { status: "all" });
  assert.equal(await k.step(owner, owner, "appointments.confirm", { id, revision: 1 }), "40001", "it is the other side's turn"); assert.equal(await k.step(person, owner, "bookings.accept", { id, revision: 0 }), "40001");
  await k.twice(person, owner, "bookings.accept", { id, revision: 1 }); await k.step(person, owner, "bookings.read", { id }); await k.step(owner, owner, "agenda.item", { id });
  await k.step(owner, owner, "clients.page");
  // The hour is taken now, for the other one and for whoever comes later.
  const [second] = (await k.step(owner, owner, "appointments.list", { status: "requested" })).items; assert.equal(await k.step(owner, owner, "appointments.propose", { ...proposal, id: second.id, start: at(3, "10:00") }), "40001");
  await k.twice(owner, owner, "appointments.decline", { id: second.id, revision: 0, note: "" }); assert.equal(await k.step(person, owner, "bookings.cancel", { id: second.id, revision: 1, note: "" }), "40001");
  await k.twice(person, owner, "bookings.cancel", { id, revision: 2, note: "No puedo" }); assert.equal(await k.step(owner, owner, "appointments.cancel", { id, revision: 3, note: "" }), "40001");
  // The business writes a client down in its own words: what is agreed later does not write over them, and brings them back if they were put away.
  await k.step(owner, owner, "clients.save", { mode: "edit", revision: 3, row: { id: `reservation-${person}`, name: "Doña Persona", email: "", phone: "8888-0000", notes: "Portón", archived: true } });
  const third = asks({ start: at(3, "08:00") }); await k.step(person, owner, "bookings.create", third); await k.twice(owner, owner, "appointments.confirm", { id: third.id, revision: 0 }); await k.step(owner, owner, "clients.read", { id: `reservation-${person}` }); await k.step(owner, owner, "appointments.cancel", { id: third.id, revision: 1, note: "Se enfermó el equipo" });
  for (const status of ["pending", "confirmed", "completed", "cancelled", "all"]) await k.step(owner, owner, "appointments.inbox", { status });
  // Paused: nothing new, and what there was can still be cancelled.
  const last = asks(); await k.step(person, owner, "bookings.create", last); await k.step(owner, owner, "appointments.save_preferences", { enabled: false, revision: 2 }); assert.equal(await k.step(person, owner, "bookings.create", asks()), "42501"); await k.step(person, owner, "bookings.cancel", { id: last.id, revision: 0, note: "" });
}

/** With a week of its own: what the profile shows, and what is taken without waiting for anybody. */
async function weekly(k) {
  const closed = day(5), special = { date: day(6), start: "13:00", end: "15:00" }, owner = await open(k, { hours: hours({ closedDates: [closed], specialHours: [special] }) }), person = await k.account({ name: "Persona Interesada" });
  for (const n of [0, 1, 5, 6, 90]) await k.step(null, owner, "booking.slots", { day: day(n) });
  assert.deepEqual((await k.step(null, owner, "booking.slots", { day: closed })).slots, []); assert.deepEqual((await k.step(null, owner, "booking.slots", { day: day(6) })).slots.map((s) => s.start.slice(11, 16)), ["13:00", "14:00"]);
  for (const bad of [day(-1), day(91), "2027-02-30"]) assert.equal(await k.step(null, owner, "booking.slots", { day: bad }), "22023");
  await k.step(null, owner, "booking.calendar", { month: `${day(0).slice(0, 7)}-01` }); await k.step(person, owner, "booking.calendar", { month: `${day(40).slice(0, 7)}-01` }); assert.equal(await k.step(null, owner, "booking.calendar", { month: day(0).slice(0, 7) + "-02" }), "22023");
  const one = asks({ start: at(2, "09:00") }); await k.twice(person, owner, "bookings.create", one);
  await refuses(k, person, owner, "bookings.create", asks(), [[{ start: at(2, "09:00") }, "40001"], [{ start: at(2, "10:30") }, "40001"], [{ start: at(2, "10:00"), durationMinutes: 30 }, "40001"], [{ start: at(5, "09:00") }, "40001"], [{ start: at(6, "09:00") }, "40001"]]);
  await k.step(person, owner, "bookings.create", asks({ start: at(6, "13:00") })); await k.step(null, owner, "booking.slots", { day: day(2) }); await k.step(person, owner, "bookings.create", asks());
  // One hour opened by hand counts too, from where it starts.
  await k.step(owner, owner, "agenda.open", { revision: 3, start: at(2, "17:15"), end: at(2, "19:15") }); await k.step(null, owner, "booking.slots", { day: day(2) }); await k.step(person, owner, "bookings.create", asks({ start: at(2, "18:15") }));
  await k.step(owner, owner, "agenda.close", { revision: 5, start: at(2, "17:15") }); await k.step(null, owner, "booking.slots", { day: day(2) });
  // Pro ended, or there is no public profile: nobody asks.
  const paused = await k.business({ hours: hours() }); await k.step(null, paused, "booking.slots", { day: day(1) });
}

async function visits(k) {
  const owner = await open(k, { hours: hours() }), person = await k.account({ name: "Persona Interesada" }), q = (label, more = {}) => ({ id: uid(), label, service: "", required: false, ...more });
  await k.step(owner, owner, "visits.settings"); const need = q("¿Cuántos sillones son?", { required: true, service: "limpieza de TAPICERÍA " }), extra = q("¿Hay parqueo?"), settings = { revision: 0, bufferMinutes: 30, noticeMinutes: 1440, questions: [need, extra, q("Otra cosa", { service: "Pintura" })] };
  await refuses(k, owner, owner, "visits.save_settings", settings, [[{ revision: 1 }, "40001"], [{ bufferMinutes: 20 }, "22023"], [{ bufferMinutes: 195 }, "22023"], [{ noticeMinutes: 0 }, "22023"], [{ questions: [q(" ")] }, "22023"], [{ questions: [need, need] }, "22023"], [{ questions: [{ ...need, otra: 1 }] }, "22023"]]);
  await k.twice(owner, owner, "visits.save_settings", settings); for (const n of [0, 1, 2]) await k.step(null, owner, "booking.slots", { day: day(n) });
  const one = asks({ start: at(3, "09:00") }), requestId = one.id; await k.step(person, owner, "bookings.create", one); assert.equal((await k.step(person, owner, "bookings.read", { id: requestId })).request.status, "requested", "there is something to answer first");
  await k.step(person, owner, "bookings.preparation", { requestId }); await k.step(owner, owner, "visits.read", { requestId }); assert.equal(await k.step(owner, owner, "appointments.confirm", { id: requestId, revision: 0 }), "23514");
  const answers = { requestId, revision: 0, answers: [{ id: need.id, value: " Tres " }] };
  await refuses(k, person, owner, "bookings.answer", answers, [[{ revision: 1 }, "40001"], [{ answers: [{ id: uid(), value: "x" }] }, "22023"], [{ answers: [...answers.answers, ...answers.answers] }, "22023"], [{ answers: [{ id: need.id, value: "x".repeat(501) }] }, "22023"], [{ requestId: uid() }, "42501"]]);
  await k.twice(person, owner, "bookings.answer", answers); await k.step(person, owner, "bookings.answer", { ...answers, revision: 1, answers: [...answers.answers, { id: extra.id, value: "" }] });
  await k.step(owner, owner, "appointments.confirm", { id: requestId, revision: 2 }); assert.equal(await k.step(person, owner, "bookings.answer", { ...answers, revision: 2 }), "42501", "it was agreed");
  // Between two visits goes the time that was asked for, also in the agenda.
  await k.step(null, owner, "booking.slots", { day: day(3) }); const client = { id: uid(), name: "Clienta", email: "", phone: "", notes: "", archived: false }; await k.step(owner, owner, "clients.save", { mode: "create", revision: 2, row: client });
  const work = { id: uid(), client: client.name, clientId: client.id, service: "Visita", stage: "scheduled", start: at(3, "10:15"), end: at(3, "11:15"), cancelled: false };
  assert.equal(await k.step(owner, owner, "agenda.save", { revision: 3, work }), "23514"); await k.step(owner, owner, "agenda.save", { revision: 3, work: { ...work, start: at(3, "10:30") } });
}

async function moved(k) {
  const owner = await open(k, { hours: hours() }), person = await k.account({ name: "Persona Interesada" }), other = await k.account(), one = asks({ start: at(2, "09:00") }), requestId = one.id;
  await k.step(person, owner, "bookings.create", one); await k.step(person, owner, "bookings.moves", { requestId }); await k.step(owner, owner, "appointments.moves", { requestId }); assert.equal(await k.step(other, owner, "bookings.moves", { requestId }), "P0002");
  for (const [who, command] of [[owner, "appointments.move_slots"], [person, "bookings.move_slots"]]) await k.step(who, owner, command, { requestId, day: day(2), durationMinutes: 90 });
  const move = { id: uid(), requestId, requestRevision: 0, start: at(4, "10:00"), durationMinutes: 90, note: " Me atraso " };
  await refuses(k, owner, owner, "appointments.propose_move", move, [[{ requestRevision: 1 }, "40001"], [{ start: at(2, "09:00"), durationMinutes: 60 }, "40001"], [{ start: at(4, "11:00") }, "40001"], [{ note: 1 }, "22023"], [{ requestId: uid() }, "42501"]]);
  await k.twice(owner, owner, "appointments.propose_move", move); assert.equal(await k.step(owner, owner, "appointments.propose_move", { ...move, id: uid() }), "23505", "one at a time"); await k.step(person, owner, "bookings.moves", { requestId });
  assert.equal(await k.step(other, owner, "bookings.accept_move", { id: move.id, requestId, revision: 1 }), "42501"); assert.equal(await k.step(person, owner, "bookings.accept_move", { id: move.id, requestId, revision: 0 }), "40001");
  await k.twice(person, owner, "bookings.accept_move", { id: move.id, requestId, revision: 1 }); await k.step(person, owner, "bookings.read", { id: requestId }); await k.step(owner, owner, "agenda.item", { id: requestId });
  const next = (n) => ({ id: uid(), requestId, requestRevision: 1, start: at(5, `${n}:00`), durationMinutes: 60, note: "" }), two = next("09"), three = next("10"), four = next("11");
  await k.step(owner, owner, "appointments.propose_move", two); await k.twice(person, owner, "bookings.decline_move", { id: two.id, requestId, revision: 1 }); await k.step(owner, owner, "appointments.propose_move", three); await k.twice(owner, owner, "appointments.withdraw_move", { id: three.id, requestId, revision: 1 }); assert.equal(await k.step(person, owner, "bookings.accept_move", { id: three.id, requestId, revision: 2 }), "40001");
  // Somebody took the hour that was proposed, or the appointment was cancelled: it can no longer be accepted.
  await k.step(owner, owner, "appointments.propose_move", four); await k.step(other, owner, "bookings.create", asks({ start: four.start })); await k.step(person, owner, "bookings.moves", { requestId }); assert.equal(await k.step(person, owner, "bookings.accept_move", { id: four.id, requestId, revision: 1 }), "40001");
  await k.step(owner, owner, "appointments.cancel", { id: requestId, revision: 1, note: "" }); assert.equal(await k.step(person, owner, "bookings.accept_move", { id: four.id, requestId, revision: 1 }), "40001"); await k.step(owner, owner, "appointments.moves", { requestId });
}

/** What the business writes in its agenda, and what that does to something that was agreed. */
async function written(k) {
  const owner = await open(k, { hours: hours() }), person = await k.account({ name: "Persona Interesada" }), client = { id: uid(), name: "Clienta", email: "", phone: "", notes: "", archived: false };
  await k.step(owner, owner, "clients.save", { mode: "create", revision: 1, row: client }); const work = (patch = {}) => ({ id: uid(), client: client.name, clientId: client.id, service: "Pintar la sala", stage: "new", start: "", end: "", cancelled: false, ...patch });
  const free = work(), set = work({ stage: "scheduled", start: at(1, "13:00"), end: at(1, "15:00") }); await k.step(owner, owner, "agenda.save", { revision: 2, work: free }); await k.step(owner, owner, "agenda.save", { revision: 3, work: set });
  await refuses(k, owner, owner, "agenda.save", { revision: 4, work: work({ stage: "scheduled", start: at(1, "14:00"), end: at(1, "16:00") }) }, [[{}, "22023"], [{ revision: 3 }, "40001"], [{ work: work({ stage: "scheduled" }) }, "22023"], [{ work: work({ start: at(1, "16:00"), end: at(1, "15:00") }) }, "22023"], [{ work: work({ clientId: uid() }) }, "22023"], [{ work: { ...free, bookingClientId: person } }, "22023"]]);
  await k.step(owner, owner, "agenda.save", { revision: 4, work: work({ start: at(1, "14:00"), end: at(1, "16:00") }) }); await k.step(owner, owner, "agenda.save", { revision: 5, work: { ...set, cancelled: true } });
  for (const n of [0, 1, 2]) await k.step(owner, owner, "agenda.page", { day: day(n), month: day(n).slice(0, 7) }); await k.step(owner, owner, "agenda.page", { day: day(0), month: day(0).slice(0, 7), mode: "upcoming", q: "pintar" }); assert.equal(await k.step(owner, owner, "agenda.item", { id: uid() }), "P0002");
  // What was agreed is finished or cancelled there, not moved.
  const one = asks({ start: at(2, "09:00") }), two = asks({ start: at(2, "10:00") }); for (const r of [one, two]) await k.step(person, owner, "bookings.create", r); const { work: job } = await k.step(owner, owner, "agenda.item", { id: one.id }), { work: second } = await k.step(owner, owner, "agenda.item", { id: two.id });
  await refuses(k, owner, owner, "agenda.save", { revision: 8, work: job }, [[{ work: { ...job, start: at(2, "11:00"), end: at(2, "12:00") } }, "23514"], [{ work: { ...job, service: "Otra cosa" } }, "23514"], [{ work: { ...job, clientId: client.id } }, "23514"], [{ work: { ...job, stage: "quoting" } }, "23514"], [{ work: { ...job, bookingClientId: uid() } }, "22023"]]);
  await k.step(owner, owner, "agenda.save", { revision: 8, work: job }); await k.step(owner, owner, "agenda.save", { revision: 9, work: { ...job, stage: "completed" } }); assert.equal(await k.step(owner, owner, "agenda.save", { revision: 10, work: job }), "23514", "it does not come back"); await k.step(person, owner, "bookings.read", { id: one.id });
  await k.step(owner, owner, "agenda.save", { revision: 10, work: { ...second, cancelled: true } }); await k.step(person, owner, "bookings.list", { status: "cancelled" }); for (const status of ["pending", "completed", "cancelled", "all"]) await k.step(owner, owner, "appointments.inbox", { status });
}

/** Long lists, by pages, on the two sides; twenty at a time from each person. */
async function pages(k) {
  const owner = await open(k), person = await k.account({ name: "Persona Interesada" }), other = await k.account({ name: "Otra Persona" }); let first;
  for (let n = 0; n < 20; n++) { const r = asks({ service: `Visita ${n}` }); first ??= r; await k.step(person, owner, "bookings.create", r); }
  assert.equal(await k.step(person, owner, "bookings.create", asks()), "54000", "twenty that wait"); for (let n = 0; n < 6; n++) await k.step(other, owner, "bookings.create", asks({ service: `Otra ${n}` }));
  const page = await k.step(owner, owner, "appointments.list"); assert.equal(page.items.length, 20); assert.equal((await k.step(owner, owner, "appointments.list", { after: page.nextCursor })).items.length, 6); await k.step(person, owner, "bookings.list");
  const inbox = await k.step(owner, owner, "appointments.inbox", { status: "all" }); assert.equal(inbox.items.length, 25); assert.equal((await k.step(owner, owner, "appointments.inbox", { status: "all", after: inbox.nextCursor })).items.length, 1);
  await opening(k, owner, 1, 3); for (let n = 0; n < 21; n++) await k.step(owner, owner, "appointments.propose", { id: first.id, revision: n, start: at(3, "09:00"), durationMinutes: 60, note: String(n) });
  const d = await k.step(person, owner, "bookings.read", { id: first.id }); assert.equal(d.events.length, 20); await k.step(person, owner, "bookings.read", { id: first.id, after: d.nextCursor });
}

part("scenes", () => {
  test("the first appointment of a business that never saved anything, the same", () => first(c));
  test("migration 951: before it the first one failed, it can be applied twice, and it can be undone", async () => {
    const sql = (path) => readFile(new URL(`../../${path}/951_first_booking_of_a_business.sql`, import.meta.url), "utf8"), up = await sql("supabase/migrations"), down = await sql("docs/infra/rollback");
    const opened = async () => { const owner = await c.business(); await c.q("insert into pro_workspace_core(user_id,document,revision) values($1,'{\"version\":1,\"social\":[]}',0)", [owner]); return (await c.q("select revision from pro_workspace_core where user_id=$1", [owner])).length; };
    await c.db.exec(down); await assert.rejects(opened(), { code: "23514" }); await c.db.exec(up); await c.db.exec(up); assert.equal(await opened(), 1);
  });
  test("asked, proposed, agreed and cancelled: the same as the database", () => agreed(c));
  test("a week of its own, special days and closed days, the same", () => weekly(c));
  test("time between visits, notice and what has to be answered first, the same", () => visits(c));
  test("another hour for what was agreed, the same", () => moved(c));
  test("what the business writes in its agenda, the same", () => written(c));
  test("long lists by pages, the same", () => pages(c));
  test("two people want the same hour at once: one has it", async () => {
    const owner = await c.business({ hours: hours() }), of = c.w.of(owner), start = at(2, "09:00"); await of.ask(c.call(owner, owner, "appointments.save_preferences", { enabled: true, revision: 0 }));
    const people = await Promise.all(Array.from({ length: 6 }, () => c.account({ name: "Persona" }))), all = await Promise.all(people.map((p) => of.ask(c.call(p, owner, "bookings.create", asks({ start })))));
    assert.deepEqual(all.map((a) => a.ok).filter(Boolean), [true]); assert.ok(all.every((a) => a.ok || a.code === "40001")); assert.equal((await of.sqlOf("select count(*) n from jobs"))[0].n, 1);
  });
  test("what only the object can say", async () => {
    const owner = await c.business({ hours: hours() }), of = c.w.of(owner), person = await c.account({ name: "Persona Interesada" }), stranger = await c.account(); await of.ask(c.call(owner, owner, "appointments.save_preferences", { enabled: true, revision: 0 }));
    const one = asks({ start: at(2, "09:00") }); assert.equal((await of.ask(c.call(person, owner, "bookings.create", one))).ok, true);
    // Without the hours, what depends on them is refused, not guessed; whoever did not sign in sees the hours that are free and nothing else.
    const blind = c.call(null, owner, "booking.slots", { day: day(2) }); delete blind.session.hours; assert.equal((await of.ask(blind)).code, "XX000");
    assert.equal((await of.ask(c.call(owner, owner, "appointments.inbox", { status: "x" }))).code, "22023");
    for (const command of ["bookings.list", "bookings.read", "appointments.list", "agenda.page", "receipts.read"]) assert.equal((await of.ask(c.call(null, owner, command, {}))).code, "42501", command);
    assert.ok(!JSON.stringify(await of.ask(c.call(null, owner, "booking.slots", { day: day(2) }))).includes("Persona"));
    // Only what is theirs, whatever they send; an account that was closed, nothing.
    const mine = { id: one.id, revision: 0, note: "" };
    for (const command of ["bookings.cancel", "bookings.accept", "bookings.read", "bookings.preparation", "bookings.answer", "bookings.moves", "bookings.move_slots", "bookings.accept_move", "bookings.decline_move"]) for (const args of [mine, { requestId: one.id }, { ...mine, requestId: one.id }]) { const a = await of.ask(c.call(stranger, owner, command, args)); assert.ok(!a.ok && ["42501", "P0002", "22023"].includes(a.code), command); }
    const closed = c.call(person, owner, "bookings.cancel", mine); closed.session.person.disabled = true; assert.equal((await of.ask(closed)).code, "42501"); assert.deepEqual((await of.ask(c.call(stranger, owner, "bookings.list"))).value.items, []);
    // The index outside learns which business holds a request and how it is, never what it says.
    const told = (await of.sqlOf("select value from outbox where topic = 'request'")).map((r) => JSON.parse(r.value)); assert.ok(Math.abs(told[0].made - Date.now()) < 60_000); assert.deepEqual(told, [{ client: person, status: "confirmed", made: told[0].made }]);
    // Their account was deleted: what they asked goes; the job that was agreed stays with the business.
    await of.accountDeleted({ owner, person }); for (const t of ["requests", "request_events", "preparations"]) assert.equal((await of.sqlOf(`select count(*) n from ${t}`))[0].n, 0, t); assert.equal((await of.sqlOf("select count(*) n from jobs"))[0].n, 1);
  });
});

const MISTAKES = [
  ["two at the same hour", weekly, ["hours.ts", "return !taken.some(", "return !!taken.some || !taken.some("]],
  ["a closed day is offered", weekly, ["hours.ts", "if (hours?.closedDates.includes(dayInCostaRica(at))) return false;", ""]],
  ["a special day keeps the hours of the week", weekly, ["hours.ts", "return own.length ? own :", "return false ? own :"]],
  ["Sunday is another day", weekly, ["hours.ts", ".getUTCDay() || 7", ".getUTCDay()"]],
  ["the notice of the business is not looked at", visits, ["hours.ts", "at <= ctx.now + notice_minutes * MINUTE", "at <= ctx.now"]],
  ["the time between visits is not kept", visits, ["jobs.ts", "if (gap > 0 && ", "if (false && "]],
  ["agreed without the answers", visits, ["appointments.ts", "  answered(ctx, r.id);\n", ""]],
  ["the revision of a request is not looked at", agreed, ["appointments.ts", `if (r.revision !== args.revision) refuse(`, `if (false) refuse(`]],
  ["somebody else's request is shown", agreed, ["appointments.ts", `side === "provider" || r.client === ctx.session.person.id`, "true"]],
  ["agreeing writes over the client", agreed, ["appointments.ts", "client?.name ?? r.client_name", "r.client_name"]],
  ["a paused business receives", agreed, ["appointments.ts", `if (settings(ctx)?.enabled !== 1) refuse(`, `if (false) refuse(`]],
  ["the other side is not told", agreed, ["requests.ts", `side === "provider" ? r.client : ctx.owner`, `side === "provider" ? ctx.owner : r.client`]],
  ["another hour is accepted although it was taken", moved, ["appointments.ts", `if (!agenda(ctx, p.starts_at, p.starts_at, j.id).free(p.starts_at, p.duration)) refuse(`, "if (false) refuse("]],
  ["what was agreed is moved from the agenda", written, ["requests.ts", "|| j.starts !== before.starts || j.ends !== before.ends", ""]],
  ["finishing a job does not finish its request", written, ["requests.ts", `j.stage === "completed" ? "completed" : "confirmed"`, `"confirmed"`]],
  ["more than twenty wait", pages, ["appointments.ts", "!.n >= 20 ||", "!.n >= 21 ||"]],
];
part("mistakes", () => {
  for (const [what, scene, change] of MISTAKES) test(`noticed: ${what}`, async () => {
    const k = await comparator({ functions, states, db: c.db, changes: [change] });
    try { await assert.rejects(scene(k), /another answer|other rows/); } finally { await k.stop(); }
  });
});
