// Run: node --test tests/pro-core/trabajos.test.mjs
// The jobs of a business: tasks, plan, hours, costs, files and the link that its client follows, in its Durable Object against the functions of the database
// (docs/infra/negocio-en-objetos.md).
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { comparator, uid } from "./_comparador.mjs";
import { part } from "./_partes.mjs";
import { functions, ROUTES, states } from "./_trabajos.mjs";

const c = await comparator({ functions, states });
await c.db.exec(ROUTES);
after(async () => { await c.stop(); await c.db.close(); });

const DAY = 86_400_000, day = (n) => new Date(Date.now() - DAY / 4 + n * DAY).toISOString().slice(0, 10), at = (n, time) => `${day(n)}T${time}:00-06:00`;
const refuses = async (k, person, owner, command, base, cases) => { for (const [bad, error] of cases) assert.equal(await k.step(person, owner, command, { ...base, ...bad }), error, `${command} ${JSON.stringify(bad)}`); };
const client = (name = "Clienta Prueba", phone = "8888-0000") => ({ id: uid(), name, email: "", phone, notes: "", archived: false });
/** A business with two jobs, one of each client. */
async function open(k) {
  const owner = await k.business(), one = client(), two = client("Otra Clienta", ""), a = uid(), b = uid();
  await k.step(owner, owner, "clients.save", { mode: "create", revision: 0, row: one }); await k.step(owner, owner, "clients.save", { mode: "create", revision: 1, row: two });
  const save = (id, who, revision, patch = {}) => k.step(owner, owner, "agenda.save", { revision, work: { id, client: who.name, clientId: who.id, service: "Pintar la sala", stage: "scheduled", start: at(2 + (id === b ? 1 : 0), "09:00"), end: at(2 + (id === b ? 1 : 0), "11:00"), cancelled: false, ...patch } });
  await save(a, one, 2); await save(b, two, 3, { service: "Cambiar el techo" });
  return { owner, one, two, a, b, save, go: (command, args, id) => k.step(owner, owner, command, args, id), again: (command, args) => k.twice(owner, owner, command, args), no: (command, base, cases) => refuses(k, owner, owner, command, base, cases) };
}

async function list(k) {
  const { owner, one, two, a, b, save, go, no } = await open(k), person = await k.account({ name: "Persona Interesada" }), asked = uid();
  for (const status of ["active", "open", "in_progress", "completed", "cancelled", "all"]) await go("jobs.list", { status });
  await save(b, two, 4, { stage: "completed", service: "Cambiar el techo" }); await save(a, one, 5, { cancelled: true }); assert.deepEqual((await go("jobs.list", { status: "all", q: " TECHO " })).items.map((j) => j.status), ["completed"]); await go("jobs.list", {});
  await no("jobs.list", {}, [[{ status: "x" }, "22023"], [{ after: 0 }, "22023"], [{ q: "x".repeat(161) }, "22023"]]);
  for (let n = 0; n < 21; n++) await save(uid(), one, 6 + n, { service: `Trabajo ${n}`, stage: "new", start: "", end: "" });
  const page = await go("jobs.list", {}); assert.equal(page.items.length, 20); assert.equal((await go("jobs.list", { after: page.nextCursor })).items.length, 1);
  // One that came from the site says so.
  await k.q("insert into pro_appointment_notice_rollout(owner_id,enabled) values($1,true)", [owner]); await go("appointments.save_preferences", { enabled: true, revision: 0 }); await go("agenda.open", { revision: 27, start: at(5, "08:00"), end: at(5, "12:00") });
  await k.step(person, owner, "bookings.create", { id: asked, service: "Limpieza", durationMinutes: 60, locationKind: "agree", locationText: "", note: "", start: at(5, "09:00"), preferredDay: null, preference: "" }); await go("appointments.confirm", { id: asked, revision: 0 });
  assert.equal((await go("jobs.list", { q: "limpieza" })).items[0].linkedCustomer, true);
}

async function tasks(k) {
  const { a, b, go, again, no } = await open(k), id = uid(), task = { workId: a, taskId: id, revision: 0, title: " Lijar ", details: "Dos manos", dueDate: day(3), assignee: "Persona del equipo" }, look = () => go("jobtasks.list", { workId: a, status: "all" });
  await look(); assert.equal(await go("jobtasks.list", { workId: uid() }), "P0002"); await again("jobtasks.create", task);
  await no("jobtasks.create", { ...task, taskId: uid() }, [[{ title: " " }, "22023"], [{ title: "x".repeat(161) }, "22023"], [{ details: "x".repeat(2001) }, "22023"], [{ dueDate: "2027-02-30" }, "22023"], [{ dueDate: "1800-01-01" }, "22023"], [{ revision: 1 }, "22023"], [{ taskId: id }, "22023"], [{ taskId: "x" }, "22023"], [{ workId: uid() }, "42501"], [{ otra: 1 }, "22023"], [{ assignee: null }, "22023"]]);
  await again("jobtasks.update", { ...task, revision: 1, title: "Lijar y pintar", dueDate: null }); await no("jobtasks.update", { ...task, revision: 2 }, [[{ revision: 1 }, "40001"], [{ workId: b }, "42501"], [{ taskId: uid() }, "42501"]]);
  const f = { workId: a, taskId: id }; await again("jobtasks.complete", { ...f, revision: 2 }); assert.equal(await go("jobtasks.complete", { ...f, revision: 3 }), "22023"); await go("jobtasks.list", { workId: a, status: "done" }); await again("jobtasks.reopen", { ...f, revision: 3 }); await again("jobtasks.archive", { ...f, revision: 4 });
  assert.equal(await go("jobtasks.update", { ...task, revision: 5 }), "22023"); assert.equal(await go("jobtasks.complete", { ...f, revision: 5 }), "22023"); await go("jobtasks.list", { workId: a, archived: true }); await look(); await again("jobtasks.restore", { ...f, revision: 5 }); assert.equal(await go("jobtasks.restore", { ...f, revision: 6 }), "22023");
  assert.equal((await go("jobtasks.read", f)).history.length, 6); assert.equal(await go("jobtasks.read", { workId: b, taskId: id }), "P0002", "of another job");
  // By pages, the ones without a day at the end.
  for (let n = 0; n < 24; n++) await go("jobtasks.create", { ...task, taskId: uid(), title: `Tarea ${n}`, dueDate: n % 4 ? day(n % 5) : null }); const page = await go("jobtasks.list", { workId: a }); assert.equal(page.items.length, 20); assert.equal((await go("jobtasks.list", { workId: a, after: page.nextCursor })).items.length, 5); assert.equal(await go("jobtasks.list", { workId: a, after: uid() }), "22023");
}

async function notes(k) {
  const { a, b, go, again, no } = await open(k), id = uid(), call = uid(), ago = (days, time) => `${day(-days)}T${time}`, all = { workId: a, kind: "all", state: "active", q: "", after: null }, look = (args = {}) => go("jobnotes.list", { ...all, ...args });
  const note = { workId: a, id, kind: "note", body: "\n Llevar la escalera \n", occurredAt: null, durationMinutes: null, direction: null, contact: null }, rang = { ...note, id: call, kind: "call", body: null, occurredAt: ago(2, "15:30"), durationMinutes: 12, direction: "outbound", contact: " Bodega " };
  await look(); await again("jobnotes.create", note); assert.equal((await again("jobnotes.create", rang)).note.occurredLocal, ago(2, "15:30"));
  await no("jobnotes.create", { ...note, id: uid() }, [[{ body: " \n" }, "22023"], [{ body: null }, "22023"], [{ body: "x".repeat(4001) }, "22023"], [{ body: "x\u0007" }, "22023"], [{ kind: "otra" }, "22023"], [{ contact: "Bodega" }, "22023"], [{ occurredAt: ago(-1, "08:00") }, "22023"], [{ occurredAt: "2026-02-30T08:00" }, "22023"], [{ occurredAt: "1999-12-31T08:00" }, "22023"], [{ occurredAt: day(-1) }, "22023"], [{ id }, "23505"], [{ id: "x" }, "22023"], [{ workId: uid() }, "42501"], [{ workId: "" }, "22023"], [{ otra: 1 }, "22023"]]);
  await no("jobnotes.create", { ...rang, id: uid() }, [[{ occurredAt: null }, "22023"], [{ durationMinutes: 1441 }, "22023"], [{ durationMinutes: null }, "22023"], [{ direction: "x" }, "22023"], [{ direction: null }, "22023"], [{ contact: "a\nb" }, "22023"], [{ contact: "x".repeat(161) }, "22023"]]);
  const f = { workId: a, id }, patch = { ...f, revision: 1, body: "Llevar dos escaleras", occurredAt: ago(1, "07:15"), durationMinutes: null, direction: null, contact: null };
  await no("jobnotes.update", patch, [[{ revision: 2 }, "40001"], [{ revision: 0 }, "22023"], [{ body: "" }, "22023"], [{ workId: b }, "P0002"], [{ workId: uid() }, "42501"], [{ id: uid() }, "P0002"], [{ body: "Llevar la escalera", occurredAt: null }, "22023"]]); assert.equal((await again("jobnotes.update", patch)).note.edited, true);
  await again("jobnotes.pin", { ...f, revision: 2 }); assert.equal(await go("jobnotes.pin", { ...f, revision: 3 }), "22023"); assert.equal((await look()).pinned.length, 1); await again("jobnotes.unpin", { ...f, revision: 3 }); assert.equal(await go("jobnotes.unpin", { ...f, revision: 4 }), "22023"); await go("jobnotes.pin", { ...f, revision: 4 });
  await again("jobnotes.archive", { ...f, revision: 5 }); for (const what of ["archive", "pin"]) assert.equal(await go(`jobnotes.${what}`, { ...f, revision: 6 }), "22023"); assert.equal(await go("jobnotes.update", { ...patch, revision: 6, body: "Otra" }), "22023"); await look({ state: "archived" }); await look(); await again("jobnotes.restore", { ...f, revision: 6 }); assert.equal(await go("jobnotes.restore", { ...f, revision: 7 }), "22023");
  assert.equal((await go("jobnotes.history", f)).versions.length, 7); assert.equal(await go("jobnotes.history", { workId: b, id }), "P0002", "of another job"); await go("jobnotes.history", { workId: a, id: call });
  for (const args of [{ q: "ESCALERAS" }, { q: "bodega" }, { q: " nada " }, { kind: "call" }, { kind: "note" }]) await look(args); await no("jobnotes.list", all, [[{ kind: "x" }, "22023"], [{ state: "x" }, "22023"], [{ q: "x".repeat(161) }, "22023"], [{ after: "x" }, "22023"], [{ workId: uid() }, "P0002"]]);
  // Two at the same minute, on the two sides of a page.
  for (let n = 0; n < 23; n++) { const one = uid(); await go("jobnotes.create", { ...note, id: one, body: `Nota ${n}`, occurredAt: ago(3 + (n >> 1), "10:00") }); if (n < 11) await go("jobnotes.pin", { workId: a, id: one, revision: 1 }); }
  for (let n = 0; n < 12; n++) await go("jobnotes.create", { ...note, id: uid(), body: `Otra ${n}`, occurredAt: ago(9, "10:00") }); const page = await look(); assert.deepEqual([page.items.length, page.pinned.length], [20, 10]); assert.equal((await look({ after: page.nextCursor })).pinned.length, 0);
}

async function plan(k) {
  const { a, b, go, again, no } = await open(k), [x, y, z] = [uid(), uid(), uid()], phase = uid(), mile = uid(), first = { workId: a, revision: 0, phaseId: phase, title: " Preparación ", position: 1 };
  for (const [workId, taskId] of [[a, x], [a, y], [a, z], [b, uid()]]) await go("jobtasks.create", { workId, taskId, revision: 0, title: `Tarea ${taskId.slice(-2)}`, details: "", dueDate: day(9), assignee: "" });
  await go("schedule.read", { workId: a }); await again("phases.save", first); await no("phases.save", { ...first, revision: 1, phaseId: uid() }, [[{ revision: 0 }, "40001"], [{ title: "" }, "22023"], [{ position: 1000 }, "22023"], [{ position: -1 }, "22023"], [{ workId: uid() }, "42501"], [{ otra: 1 }, "22023"]]); await go("phases.save", { ...first, revision: 1, title: "Preparar", position: 0 });
  const p = { workId: a, revision: 2, taskId: x, phaseId: phase, plannedStart: day(1), plannedEnd: day(3), dependsOn: [] }; await again("schedule.plan", p); await go("schedule.plan", { ...p, revision: 3, taskId: y, phaseId: null, dependsOn: [x], plannedStart: null, plannedEnd: null }); await go("schedule.plan", { ...p, revision: 4, taskId: z, dependsOn: [y, x] });
  await no("schedule.plan", { ...p, revision: 5 }, [[{ dependsOn: [z] }, "40001"], [{ dependsOn: [x] }, "22023"], [{ dependsOn: [y, y] }, "22023"], [{ dependsOn: [uid()] }, "40001"], [{ plannedEnd: null }, "22023"], [{ plannedEnd: day(0) }, "22023"], [{ plannedStart: "2027-02-30" }, "22023"], [{ phaseId: uid() }, "40001"], [{ taskId: uid() }, "42501"], [{ workId: b }, "40001"], [{ revision: 4 }, "40001"]]);
  await go("schedule.read", { workId: a }); assert.equal((await go("jobtasks.list", { workId: a })).items[0].id, x, "what is planned goes first");
  // What another one waits for was put away: it is said, without its name.
  await go("jobtasks.archive", { workId: a, taskId: x, revision: 1 }); assert.equal((await go("schedule.read", { workId: a })).items[0].dependencies[0].available, false); assert.equal(await go("schedule.plan", { ...p, revision: 5 }), "42501"); await go("schedule.options", { workId: a }); await go("schedule.options", { workId: a, q: "TAREA" }); await go("schedule.options", { workId: a, q: "nada" }); assert.equal(await go("schedule.options", { workId: a, after: x }), "22023");
  await again("schedule.clear", { workId: a, revision: 5, taskId: z }); await again("phases.archive", { workId: a, revision: 6, phaseId: phase }); assert.equal(await go("phases.archive", { workId: a, revision: 7, phaseId: phase }), "22023"); assert.equal(await go("phases.save", { ...first, revision: 7 }), "22023"); assert.equal(await go("schedule.plan", { ...p, revision: 7, taskId: y }), "40001"); await go("schedule.read", { workId: a }); await go("schedule.read", { workId: b });
  const m = { workId: a, revision: 7, milestoneId: mile, title: " Entrega ", date: day(8), notes: "" }; await again("milestones.save", m); await no("milestones.save", { ...m, revision: 8 }, [[{ date: null }, "22023"], [{ title: "" }, "22023"], [{ notes: "x".repeat(1001) }, "22023"], [{ revision: 7 }, "40001"]]); await go("milestones.save", { ...m, revision: 8, title: "Entrega final" });
  await again("milestones.archive", { workId: a, revision: 9, milestoneId: mile }); await go("milestones.list", { workId: a }); await go("milestones.list", { workId: a, status: "archived" }); assert.equal(await go("milestones.archive", { workId: a, revision: 10, milestoneId: mile }), "40001"); assert.equal(await go("milestones.save", { ...m, revision: 10 }), "40001"); assert.equal(await go("milestones.archive", { workId: a, revision: 10, milestoneId: uid() }), "42501"); await go("milestones.restore", { workId: a, revision: 10, milestoneId: mile }); await go("milestones.list", { workId: a });
  const days = { revision: 0, workDays: [6, 1, 2], exceptions: [{ day: day(4), kind: "holiday", label: "Feriado" }] }; await go("calendar.read"); await go("calendar.save", days); await go("calendar.read");
  await no("calendar.save", { ...days, revision: 1 }, [[{ revision: 0 }, "40001"], [{ workDays: [] }, "22023"], [{ workDays: [7] }, "22023"], [{ workDays: [1, 1] }, "22023"], [{ exceptions: [days.exceptions[0], days.exceptions[0]] }, "22023"], [{ exceptions: [{ ...days.exceptions[0], kind: "x" }] }, "22023"], [{ exceptions: [{ ...days.exceptions[0], label: "" }] }, "22023"]]);
}

async function hours(k) {
  const { owner, one, two, a, b, save, go, again, no } = await open(k), kind = uid(), entry = uid(), span = { from: day(-30), to: day(0) }, look = async () => { await go("hours.read", { workId: a, ...span }); await go("costs.read", { clientId: one.id, workId: a }); };
  const activity = { activityId: kind, revision: 0, name: " Pintura ", rateCents: 1_000_050, costCents: 700_010, billable: true }; await again("activities.save", activity); await no("activities.save", { ...activity, activityId: uid() }, [[{ name: "" }, "22023"], [{ rateCents: 1.5 }, "22023"], [{ rateCents: null }, "22023"], [{ costCents: 10_000_000_001 }, "22023"], [{ revision: 1 }, "40001"], [{ billable: 1 }, "22023"]]);
  const add = { workId: a, entryId: entry, activityId: kind, billable: true, date: day(-1), minutes: 95, note: " Sala " }; await again("hours.add", add);
  await no("hours.add", { ...add, entryId: uid() }, [[{ minutes: 0 }, "22023"], [{ minutes: 1441 }, "22023"], [{ minutes: 1.5 }, "22023"], [{ date: day(1) }, "22023"], [{ date: null }, "22023"], [{ entryId: entry }, "22023"], [{ activityId: uid() }, "40001"], [{ workId: uid() }, "42501"], [{ note: "x".repeat(301) }, "22023"], [{ billable: null }, "22023"]]);
  await go("hours.add", { ...add, entryId: uid(), activityId: null, billable: true, date: day(-2), minutes: 30 }); await go("hours.add", { ...add, entryId: uid(), workId: b, billable: false, date: day(-3) }); await look();
  // Written straight in the costs: they are hours too, once.
  const at0 = { clientId: one.id, workId: a }; await go("costs.add_time", { ...at0, revision: 3, date: day(-4), minutes: 45, hourlyCostCents: 333_333, note: "Aparte" }); await look();
  // Corrected there, the entry says what the correction says, and what it is charged follows.
  const [line] = (await go("costs.read", at0)).items.filter((l) => l.note === "Pintura · Sala"); await go("costs.edit_time", { ...at0, revision: 4, entryId: line.id, reason: "Eran menos", date: day(-1), minutes: 61, hourlyCostCents: 700_010, note: "Corregido" }); assert.equal((await go("hours.read", { workId: a, ...span })).entries.find((e) => e.id === entry).adjusted, true); await look();
  for (const args of [{}, { workId: a }, { billable: "billable" }, { billable: "nonbillable" }, { person: `person:${owner}` }, { person: "owner" }]) await go("hours.report", { ...span, ...args }); await no("hours.report", span, [[{ from: day(1) }, "22023"], [{ from: "2020-01-01" }, "22023"], [{ billable: "x" }, "22023"]]);
  await again("hours.void", { entryId: entry, revision: 1, reason: "No fue" }); await no("hours.void", { entryId: entry, revision: 2, reason: "Otra vez" }, [[{}, "40001"], [{ revision: 1 }, "40001"], [{ reason: " " }, "22023"], [{ entryId: uid() }, "42501"]]); await look(); await go("hours.report", span);
  // A new price does not change what was done.
  await go("activities.save", { ...activity, revision: 1, rateCents: 5, costCents: null }); await look(); await again("activities.archive", { activityId: kind, revision: 2 }); assert.equal(await go("activities.archive", { activityId: kind, revision: 3 }), "22023"); assert.equal(await go("activities.save", { ...activity, revision: 3 }), "22023"); assert.equal(await go("hours.add", { ...add, entryId: uid() }), "40001"); await go("activities.restore", { activityId: kind, revision: 3 }); await go("hours.add", { ...add, entryId: uid() }); await look();
  // Nothing goes to a job that was cancelled, or of a client that was put away.
  await save(a, one, 4, { cancelled: true }); assert.equal(await go("hours.add", { ...add, entryId: uid() }), "22023"); await go("clients.save", { mode: "edit", revision: 5, row: { ...two, archived: true } }); assert.equal(await go("hours.add", { ...add, workId: b, entryId: uid() }), "22023");
}

async function advancing(k) {
  const { owner, one, two, a, b, save, go, no } = await open(k), look = () => go("tracking.read", { workId: a }), to = (status, note = "") => go("tracking.advance", { workId: a, status, note }); await go("clients.names"); await go("jobs.names"); const { statuses } = await look();
  await no("tracking.advance", { workId: a, status: statuses[1], note: "" }, [[{ status: "Otro" }, "22023"], [{ status: null }, "22023"], [{ note: "x".repeat(501) }, "22023"], [{ workId: uid() }, "P0002"]]);
  const { token } = await to(statuses[1], "Ya empezamos"); assert.equal((await look()).events.length, 2); assert.equal((await to(statuses[1], "Ya empezamos")).token, token); assert.equal((await look()).events.length, 2, "asked twice, written once"); await to(statuses[1], "Falta una mano"); assert.equal((await look()).events.length, 3);
  await go("tracking.revoke", { workId: a }); const again = await to(statuses[0], "Volvió"); assert.notEqual(again.token, token); assert.deepEqual((await look()).events.map((e) => e.note), ["Volvió"]); await go("tracking.open");
  await save(b, two, 4, { cancelled: true }); assert.equal(await go("tracking.advance", { workId: b, status: statuses[1], note: "" }), "P0002"); await go("clients.save", { mode: "edit", revision: 5, row: { ...one, archived: true } }); await go("clients.names"); await go("jobs.names"); void owner;
}

async function clock(k) {
  const { a, one, save, go, again, no } = await open(k), kind = uid(), start = { workId: a, activityId: kind, billable: true, note: " En la casa " }; await go("timers.read"); await go("activities.save", { activityId: kind, revision: 0, name: "Visita", rateCents: 600_000, costCents: null, billable: true });
  await no("timers.start", start, [[{ workId: uid() }, "42501"], [{ activityId: uid() }, "40001"], [{ note: null }, "22023"], [{ otra: 1 }, "22023"]]); const { timer } = await again("timers.start", start), t = { timerId: timer.id, revision: 1 }; assert.equal(await go("timers.start", start), "40001", "one at a time"); await go("timers.read");
  const save1 = { ...t, activityId: kind, billable: true, date: day(0), minutes: 12, note: "Listo" }; assert.equal(await go("timers.save", save1), "40001", "it is still running"); await again("timers.stop", t); await no("timers.stop", { ...t, revision: 2 }, [[{}, "40001"], [{ revision: 1 }, "40001"], [{ timerId: uid() }, "42501"]]);
  await no("timers.save", { ...save1, revision: 2 }, [[{ minutes: 0 }, "22023"], [{ date: day(1) }, "22023"], [{ date: day(-368) }, "22023"], [{ revision: 1 }, "40001"]]); await again("timers.save", { ...save1, revision: 2 }); await go("timers.read"); await go("hours.read", { workId: a, from: day(-1), to: day(0) });
  const other = await go("timers.start", start); await again("timers.discard", { timerId: other.timer.id, revision: 1 }); assert.equal(await go("timers.discard", { timerId: other.timer.id, revision: 2 }), "40001"); await save(a, one, 4, { cancelled: true }); assert.equal(await go("timers.start", start), "42501");
}

async function costs(k) {
  const { one, two, a, b, save, go, again, no } = await open(k), shop = uid(), bill = uid(), w = { clientId: one.id, workId: a }, supplier = { id: shop, revision: 0, name: " Ferretería ", identification: "", email: "", phone: "", archived: false }, look = async () => { await go("costs.read", w); await go("costs.candidates", w); await go("expenses.page"); };
  await again("suppliers.save", supplier); await go("suppliers.page"); await go("suppliers.page", { q: "FERRE" }); await go("suppliers.page", { archived: true }); assert.equal(await go("suppliers.save", { ...supplier }), "40001");
  const buy = { id: bill, revision: 1, supplierId: shop, date: day(-3), dueDate: day(5), concept: " Pintura blanca ", amountCents: 2_500_075 }; await again("expenses.save", buy); await no("expenses.save", { ...buy, revision: 2, id: uid() }, [[{ revision: 1 }, "40001"], [{ supplierId: uid() }, "22023"]]); await look();
  await go("costs.candidates", { ...w, q: "pintura" }); await go("costs.candidates", { ...w, q: "nada" }); assert.equal(await go("costs.read", { ...w, clientId: two.id }), "P0002"); assert.equal(await go("costs.read", { ...w, workId: uid() }), "P0002");
  const link = { ...w, revision: 0, expenseId: bill, expenseRevision: 2 }; await no("costs.link_expense", link, [[{ revision: 1 }, "40001"], [{ expenseRevision: 1 }, "40001"], [{ expenseId: uid() }, "22023"], [{ clientId: two.id }, "P0002"], [{ otra: 1 }, "22023"]]); await again("costs.link_expense", link); assert.equal(await go("costs.link_expense", { ...link, revision: 1, clientId: two.id, workId: b }), "23505", "of one job at most"); await look();
  // While it is of the job, its line says what the expense says now.
  await go("expenses.save", { ...buy, revision: 2, amountCents: 3_000_000, concept: "Pintura y brochas" }); await go("suppliers.save", { ...supplier, revision: 3, name: "Otra ferretería" }); await go("expenses.save", { ...buy, revision: 4, amountCents: 3_100_000, concept: "Pintura y brochas" }); await look();
  const [line] = (await go("costs.read", w)).items; await no("costs.unlink_expense", { ...w, revision: 1, entryId: line.id, reason: "Era de otro" }, [[{ reason: "" }, "22023"], [{ entryId: uid() }, "22023"]]); await again("costs.unlink_expense", { ...w, revision: 1, entryId: line.id, reason: "Era de otro" }); assert.equal(await go("costs.unlink_expense", { ...w, revision: 2, entryId: line.id, reason: "Era de otro" }), "22023"); await look();
  const make = { ...w, revision: 2, supplierId: shop, expenseId: uid(), expenseRevision: 5, date: day(-1), concept: "Clavos", amountCents: 150 }; await no("costs.create_expense", make, [[{ expenseId: bill }, "22023"], [{ amountCents: 0 }, "22023"], [{ date: day(1) }, "22023"], [{ concept: " " }, "22023"], [{ supplierId: uid() }, "22023"]]); await again("costs.create_expense", make); await look();
  const time = { ...w, revision: 3, date: day(-1), minutes: 50, hourlyCostCents: 1_000_001, note: "Ayudante" }; await no("costs.add_time", time, [[{ hourlyCostCents: -1 }, "22023"], [{ hourlyCostCents: 1.5 }, "22023"], [{ minutes: 0 }, "22023"], [{ date: day(1) }, "22023"], [{ revision: 2 }, "40001"]]); const added = await again("costs.add_time", time); await go("costs.add_time", { ...time, revision: 4, hourlyCostCents: null }); await look();
  await again("costs.edit_time", { ...time, revision: 5, entryId: added.id, reason: "Fue menos", minutes: 20 }); assert.equal(await go("costs.edit_time", { ...time, revision: 6, entryId: added.id, reason: "Fue menos" }), "22023"); const [now] = (await go("costs.read", w)).items; await again("costs.void_time", { ...w, revision: 6, entryId: now.id, reason: "No fue" }); await look();
  // The history keeps its client, and a job that was cancelled takes only corrections.
  assert.equal(await save(a, two, 4), "23514"); await save(a, one, 4, { cancelled: true }); assert.equal(await go("costs.add_time", { ...time, revision: 7 }), "22023");
  for (let n = 0; n < 21; n++) await go("costs.add_time", { clientId: two.id, workId: b, revision: 7 + n, date: day(-1), minutes: n + 1, hourlyCostCents: 100, note: "" }); const page = await go("costs.read", { clientId: two.id, workId: b }); assert.equal(page.items.length, 20); assert.equal((await go("costs.read", { clientId: two.id, workId: b, after: page.nextCursor })).items.length, 1);
}

const file = (workId, patch = {}) => ({ fileId: uid(), workId, name: "Plano.pdf", sourceName: "plano final.PDF", mimeType: "application/pdf", rawSha256: "a".repeat(64), sha256: "b".repeat(64), sizeBytes: 1200, ...patch });
/** A job that somebody asked for from the site. */
async function agreed(k) {
  const all = await open(k), person = await k.account({ name: "Persona Interesada" }), asked = uid(), { owner, go } = all; await k.q("insert into pro_appointment_notice_rollout(owner_id,enabled) values($1,true)", [owner]); await go("appointments.save_preferences", { enabled: true, revision: 0 }); await go("agenda.open", { revision: 4, start: at(5, "08:00"), end: at(5, "12:00") });
  await k.step(person, owner, "bookings.create", { id: asked, service: "Limpieza", durationMinutes: 60, locationKind: "agree", locationText: "", note: "", start: at(5, "09:00"), preferredDay: null, preference: "" }); const { workId: job } = await go("appointments.confirm", { id: asked, revision: 0 });
  return { ...all, person, asked, job };
}
async function files(k) {
  const { owner, person, asked, job, a, go, again, no } = await agreed(k), other = await k.account({ name: "Otra persona" }), one = file(job), theirs = (command, args, who = person) => k.step(who, owner, command, args);
  await go("jobfiles.list", { workId: job }); await go("jobfiles.reserve", one); await go("jobfiles.reserve", one); assert.equal(await go("jobfiles.open", { fileId: one.fileId }), "P0002", "its bytes are not there yet");
  await no("jobfiles.reserve", one, [[{ sha256: "c".repeat(64) }, "22023"], [{ workId: a }, "22023"]]); await no("jobfiles.reserve", file(job), [[{ mimeType: "text/html" }, "22023"], [{ name: "Plano.exe" }, "22023"], [{ sizeBytes: 0 }, "22023"], [{ sizeBytes: 20_971_521 }, "22023"], [{ sha256: "x" }, "22023"], [{ workId: uid() }, "42501"]]);
  const share = { workId: job, fileId: one.fileId, recipientId: person, revision: 1 }; assert.equal(await go("jobfiles.share", share), "22023", "nor to give"); assert.equal(await go("jobfiles.ready", { fileId: one.fileId, sha256: "c".repeat(64) }), "22023"); assert.equal(await go("jobfiles.ready", { fileId: uid(), sha256: one.sha256 }), "42501"); await go("jobfiles.ready", { fileId: one.fileId, sha256: one.sha256 }); await go("jobfiles.open", { fileId: one.fileId }); await go("jobfiles.read", { workId: job, fileId: one.fileId });
  // Before it is shared nobody else has it; after, only who asked for the job.
  assert.deepEqual((await theirs("bookings.files", { id: asked })).items, []); assert.equal(await theirs("bookings.file", { fileId: one.fileId }), "P0002"); await no("jobfiles.share", share, [[{ recipientId: other }, "40001"], [{ workId: a }, "42501"], [{ fileId: uid() }, "42501"], [{ revision: 2 }, "22023"]]);
  await again("jobfiles.share", share); assert.equal(await go("jobfiles.share", share), "40001"); assert.equal((await theirs("bookings.files", { id: asked })).items.length, 1); await theirs("bookings.file", { fileId: one.fileId }); for (const [command, args] of [["bookings.files", { id: asked }], ["bookings.file", { fileId: one.fileId }]]) assert.equal(await theirs(command, args, other), "P0002");
  for (let n = 0; n < 21; n++) await go("jobfiles.reserve", file(job, { name: `Plano ${n}.pdf` })); const page = await go("jobfiles.list", { workId: job }); assert.equal((await go("jobfiles.list", { workId: job, after: page.nextCursor })).items.length, 2); assert.equal(await go("jobfiles.list", { workId: job, after: uid() }), "22023");
  await go("appointments.cancel", { id: asked, revision: 1, note: "" }); await theirs("bookings.files", { id: asked }); const late = file(job); await go("jobfiles.reserve", late); await go("jobfiles.ready", { fileId: late.fileId, sha256: late.sha256 }); assert.equal(await go("jobfiles.share", { ...share, fileId: late.fileId }), "42501"); await go("jobfiles.list", { workId: job });
}

async function following(k) {
  const { owner, a, b, two, save, go, again, no } = await open(k), f = { workId: a }, link = async () => (await go("tracking.read", f)).tracking.token, page = (token) => k.step(owner, owner, "tracking.page", { token, workId: null });
  await go("tracking.read", f); assert.equal(await go("tracking.read", { workId: uid() }), "P0002"); assert.equal(await go("tracking.status", { ...f, status: "En proceso" }), "P0002", "it is off");
  await go("tracking.enable", { ...f, description: "Dos cuartos", promisedOn: day(4), showBalance: true }); await go("tracking.enable", { ...f, description: "Otra" }); const token = await link(); await page(token); await go("tracking.enable", { workId: b }); await go("tracking.open");
  await go("tracking.status", { ...f, status: "En proceso", note: "Primera mano" }); await no("tracking.status", f, [[{ status: "Otro" }, "22023"], [{ workId: uid(), status: "En proceso" }, "P0002"]]); await go("tracking.settings", { ...f, description: "Tres cuartos", promisedOn: null, showBalance: false }); await go("tracking.read", f); await page(token);
  await go("tracking.status", { workId: b, status: "Listo para entregar" }); assert.equal((await go("tracking.open")).readyCount, 1); await go("tracking.status", { workId: b, status: "Entregado" }); await go("tracking.open"); await save(a, { ...two }, 4); await go("tracking.open");
  // Taken back, it opens nothing; the next one is another, and says nothing of before.
  await go("tracking.revoke", f); assert.equal(await go("tracking.revoke", f), "P0002"); assert.deepEqual(await k.step(owner, owner, "tracking.page", { token, workId: null }), { here: true, tracking: null }); await go("tracking.read", f); await go("tracking.enable", f); assert.notEqual(await link(), token); assert.equal((await page(await link())).tracking.events.length, 1); await go("tracking.read", f);
  // Its own words.
  const words = ["En taller", "Terminado"]; await k.q("insert into pro_business_prefs(user_id,simple_mode,tracking_statuses) values($1,true,$2::jsonb)", [owner, JSON.stringify(words)]); assert.equal((await k.w.of(owner).ask(k.call(owner, owner, "preferences.save", { trackingStatuses: words }))).ok, true); assert.equal(await go("tracking.status", { ...f, status: "En proceso" }), "22023"); await go("tracking.status", { ...f, status: "En taller" }); await go("tracking.open"); void again;
}

part("scenes", () => {
  test("the list of jobs, the same as the database", () => list(c));
  test("the tasks of a job, the same", () => tasks(c));
  test("the notes and the calls of a job, the same", () => notes(c));
  test("stages, plan, dates and working days, the same", () => plan(c));
  test("hours, once in the hours and once in the costs, the same", () => hours(c));
  test("the clock, one for each person, the same", () => clock(c));
  test("costs and expenses, the same", () => costs(c));
  test("files, and the ones that the client is given, the same", () => files(c));
  test("the link to follow a job, the same", () => following(c));
  test("what the assistant asks: the names, and how a job goes on, in one step", () => advancing(c));
  test("what only the object can say", async () => {
    const { owner, one, a, person, asked, job } = await agreed(c), of = c.w.of(owner), ask = (command, args = {}, who = owner, id) => of.ask(c.call(who, owner, command, args, id)), span = { from: day(-30), to: day(0) }, kind = uid();
    const team = {}; for (const role of ["manager", "member", "read_only"]) { team[role] = await c.account({ name: `Persona ${role}`, email: `${role}@example.test` }); await of.sqlOf("insert into members(id, person, name, email, role, created_at, updated_at) values(?, ?, ?, 'x', ?, 1, 1)", uid(), team[role], `Persona ${role}`, role); }
    // What an hour costs the business is not told to whoever only works there, in any answer.
    await ask("activities.save", { activityId: kind, revision: 0, name: "Pintura", rateCents: 900_000, costCents: 654_321, billable: true }); const mine = { workId: a, entryId: uid(), activityId: kind, billable: true, date: day(-1), minutes: 60, note: "" }, added = await ask("hours.add", mine, team.member), id = uid();
    assert.equal(added.ok, true); const started = await ask("timers.start", { workId: a, activityId: kind, billable: true, note: "" }, team.member, id); assert.equal(started.value.timer.personName, "Persona member");
    for (const [command, args] of [["hours.read", { workId: a, ...span }], ["hours.report", span], ["timers.read", {}], ["jobtasks.list", { workId: a }]]) for (const who of ["member", "read_only"]) { const r = await ask(command, args, team[who]); assert.equal(r.ok, true); assert.equal(JSON.stringify(r).includes("654321"), false, `${command} ${who}`); }
    assert.equal(JSON.stringify(added).includes("654321"), false); assert.equal((await ask("hours.read", { workId: a, ...span }, team.manager)).value.totals.costCents, 654_321); assert.equal((await ask("hours.read", { workId: a, ...span }, team.member)).value.costsHidden, true);
    for (const command of ["costs.read", "costs.candidates", "expenses.page", "suppliers.page", "costs.add_time", "costs.void_time", "activities.save", "suppliers.save", "expenses.save", "calendar.save"]) assert.equal((await ask(command, {}, team.member)).code, "42501", command); assert.equal((await ask("calendar.save", { revision: 0, workDays: [1], exceptions: [] }, team.manager)).code, "42501");
    // The clock of one is not stopped by another, each has theirs, and the report has each person once.
    assert.equal((await ask("timers.stop", { timerId: id, revision: 1 })).code, "42501"); assert.equal((await ask("timers.start", { workId: a, activityId: null, billable: false, note: "" })).ok, true); await ask("timers.stop", { timerId: id, revision: 1 }, team.member); assert.equal((await ask("timers.save", { timerId: id, revision: 2, activityId: null, billable: false, date: day(0), minutes: 5, note: "" }, team.member)).ok, true);
    assert.deepEqual((await ask("hours.report", span)).value.byPerson.map((p) => [p.key, p.name, p.minutes]), [[`person:${team.member}`, "Persona member", 65]]);
    // What is written wrong, wherever the database says it with another code.
    const shop = uid(); await ask("suppliers.save", { id: shop, revision: 0, name: "Ferretería", identification: "", email: "", phone: "", archived: false }); const bill = { id: uid(), revision: 1, supplierId: shop, date: day(-1), dueDate: null, concept: "Clavos", amountCents: 100 }; for (const bad of [{ amountCents: 0 }, { amountCents: 1.5 }, { concept: " " }, { dueDate: day(-2) }, { date: null }]) assert.equal((await ask("expenses.save", { ...bill, ...bad })).code, "22023", JSON.stringify(bad)); for (const bad of [{ name: "" }, { archived: 0 }, { email: "x".repeat(255) }]) assert.equal((await ask("suppliers.save", { id: uid(), revision: 1, name: "x", identification: "", email: "", phone: "", archived: false, ...bad })).code, "22023");
    // A line of the costs is not rewritten, not even by the site.
    assert.match(String(await of.refused("sqlOf", "update job_costs set amount_cents = 1")), /history/); await of.sqlOf("insert into expenses(id, supplier_id, supplier_name, day, concept, amount_cents, created_at) values('g', ?, 'x', '2026-01-01', 'x', 1, 1)", shop); assert.match(String(await of.refused("sqlOf", "update expenses set job_id = (select id from jobs limit 1) where id = 'g'")), /constraint/); await of.sqlOf("delete from expenses where id = 'g'");
    // The whole space of the account, and names that would go out of their place.
    for (const name of ["../x.pdf", "a\\b.pdf", "a\u0000.pdf", "a\n.pdf"]) assert.equal((await ask("jobfiles.reserve", file(a, { name }))).code, "22023"); await of.sqlOf("insert into files(id, entity, entity_id, name, mime, size, sha256, object_key, created_at) values('grande', 'job', 'x', 'x', 'x', 2147483000, ?, 'x', 1)", "a".repeat(64)); assert.equal((await ask("jobfiles.reserve", file(a))).code, "54000"); await of.sqlOf("delete from files where id = 'grande'");
    // Whoever asked for the job deletes their account: what they were given is nobody's, and the job stays.
    const given = file(job); await ask("jobfiles.reserve", given); await ask("jobfiles.ready", { fileId: given.fileId, sha256: given.sha256 }); await ask("jobfiles.share", { workId: job, fileId: given.fileId, recipientId: person, revision: 1 }); assert.equal((await ask("bookings.file", { fileId: given.fileId }, person)).ok, true); await of.accountDeleted({ owner, person }); assert.equal((await ask("bookings.file", { fileId: given.fileId }, person)).code, "P0002"); assert.deepEqual(await of.sqlOf("select client, client_name from job_files where file_id = ?", given.fileId), [{ client: null, client_name: null }]); assert.equal((await ask("jobfiles.list", { workId: job })).value.canShare, false); void asked;
    // The words of the business: only what is not the one of the site is kept.
    assert.equal((await ask("preferences.read")).value.simpleMode, true); const saved = await ask("preferences.save", { simpleMode: false, templates: { on_way: " Ya vamos. ", quote: "", otra: "x" } }); assert.equal(saved.value.templates.on_way, "Ya vamos."); assert.equal((await of.sqlOf("select templates from preferences"))[0].templates, '{"on_way":"Ya vamos."}'); assert.equal((await ask("preferences.save", { trackingStatuses: ["Uno", "Dos"] })).value.templates.on_way, "Ya vamos."); for (const bad of [{ simpleMode: 1 }, { templates: { quote: 3 } }, { trackingStatuses: "x" }, { otra: 1 }]) assert.equal((await ask("preferences.save", bad)).code, "22023"); void one;
  });
});

const MISTAKES = [
  ["the assistant writes the same twice", advancing, ["tracking.ts", "last?.status === status && last.note === note", "false"]],
  ["a new link does not say the first word", advancing, ["tracking.ts", `if (status !== statuses[0]) say(`, `if (false) say(`]],
  ["a cancelled job goes on", advancing, ["tracking.ts", `if (job.cancelled) refuse(`, `if (false) refuse(`]],
  ["a note is written over the one of another version", notes, ["notes.ts", `if (found.revision !== args.revision) refuse(`, `if (false) refuse(`]],
  ["a call of tomorrow", notes, ["notes.ts", " || at + COSTA_RICA > ctx.now + 60_000", ""]],
  ["the hour of a note is of another country", notes, ["notes.ts", "new Date(n.occurred_at - COSTA_RICA)", "new Date(n.occurred_at)"]],
  ["one that was put away is still pinned", notes, ["notes.ts", "archived_at: ctx.now, pinned: 0", "archived_at: ctx.now"]],
  ["the second page of notes repeats", notes, ["notes.ts", "n.id < last", "n.id <= last"]],
  ["a note with the fields of a call", notes, ["notes.ts", " || contact !== null)) refuse(", ")) refuse("]],
  ["a job that was cancelled is in the ones to do", list, ["work.ts", `j.cancelled ? "cancelled" : `, ""]],
  ["the second page of jobs repeats", list, ["work.ts", "j.position < (after as number)", "j.position <= (after as number)"]],
  ["a task of another version is written over", tasks, ["work.ts", `if (t.revision !== args.revision) refuse(`, `if (false) refuse(`]],
  ["a task of another job", tasks, ["work.ts", "if (!t || t.job_id !== args.workId)", "if (!t)"]],
  ["a task that was put away is changed", tasks, ["work.ts", `"update", (t) => !t.archived`, `"update", () => true`]],
  ["the tasks without a day go first", tasks, ["work.ts", `LAST = "9999-12-31"`, `LAST = "1000-01-01"`]],
  ["the plan is written over", plan, ["work.ts", "if (planRevision(ctx, job) !== args.revision)", "if (false)"]],
  ["two tasks that wait for each other", plan, ["work.ts", "if (circles(ctx, id))", "if (false)"]],
  ["a task waits for one of another job", plan, ["work.ts", "!dependsOn.every((d) => alive(ctx, job, d))", "false"]],
  ["a stage that was put away is used", plan, ["work.ts", "phase === undefined || phase?.archived", "phase === undefined"]],
  ["the hours are counted twice", hours, ["time.ts", ".filter((l) => !ofEntry(ctx, l))", ""]],
  ["a corrected hour says what it said before", hours, ["time.ts", "const minutes = live?.minutes ?? e.minutes;", "const minutes = e.minutes;"]],
  ["what was taken back is still charged", hours, ["costs.ts", "hours = lines.filter((l) => l.kind === \"time\" && !taken.has(l.id))", "hours = lines.filter((l) => l.kind === \"time\")"]],
  ["cents are cut and not rounded", hours, ["costs.ts", "+ BigInt(30)) / BigInt(60)", ") / BigInt(60)"]],
  ["hours of tomorrow", hours, ["costs.ts", "d <= dayInCostaRica(ctx.now) ? d", "d ? d"]],
  ["hours for a job that was cancelled", hours, ["costs.ts", "return job.cancelled || ", "return "]],
  ["two clocks at once", clock, ["time.ts", `if (openTimer(ctx)) refuse(`, `if (false) refuse(`]],
  ["a clock is saved while it runs", clock, ["time.ts", `if (t.status !== "stopped") refuse(`, `if (false) refuse(`]],
  ["an expense is of two jobs", costs, ["costs.ts", "if (e.job_id !== null) refuse(", "if (false) refuse("]],
  ["the line does not follow its expense", costs, ["costs.ts", "amountCents: e?.amount_cents ?? l.amount_cents", "amountCents: l.amount_cents"]],
  ["the name of the shop changes backwards", costs, ["costs.ts", "before?.supplier_id === s.id ? before.supplier_name : s.name", "s.name"]],
  ["an hour without cost counts as free", costs, ["costs.ts", "l.hourly_cents === null), labor", "false), labor"]],
  ["the costs change client", costs, ["migrations.ts", "exists(select 1 from job_costs where job_id = old.id)", "0"]],
  ["the client has a file that was not shared", files, ["jobfiles.ts", "and j.shared_at is not null and j.client = ?", "and (j.client is null or j.client = ?)"]],
  ["somebody else opens a file by its id", files, ["jobfiles.ts", "f.client === ctx.session.person.id && ", ""]],
  ["it is given to another person", files, ["jobfiles.ts", "if (linked.client !== args.recipientId) refuse(", "if (false) refuse("]],
  ["a file that is not there yet is given", files, ["jobfiles.ts", "return f?.ready ? bytes(f)", "return f ? bytes(f)"]],
  ["the bytes are changed under the same id", files, ["jobfiles.ts", "before.sha256 === sha256 && ", ""]],
  ["a link that was taken back still opens", following, ["tracking.ts", "if (!t || t.revoked_at !== null) return { here", "if (!t) return { here"]],
  ["the new link tells what the one before said", following, ["tracking.ts", "where job_id = ? and at >= ? order", "where job_id = ? and ? > 0 order"]],
  ["the balance is told when the business said no", following, ["tracking.ts", "t.show_balance ? balanceOf(ctx, job.id) : null", "balanceOf(ctx, job.id)"]],
  ["a word that is not of the business", following, ["tracking.ts", "if (!statusesOf(ctx).includes(status.trim()))", "if (false)"]],
];
part("mistakes", () => {
  for (const [what, scene, change] of MISTAKES) test(`noticed: ${what}`, async () => {
    const k = await comparator({ functions, states, db: c.db, changes: [change] });
    try { await assert.rejects(scene(k), /another answer|other rows/); } finally { await k.stop(); }
  });
});
