// Run: node --test tests/pro-core/listas.test.mjs
// What the simple screen reads across the jobs (src/lib/pro/core/lists.ts): the tasks of all of them, what waits with a client, the charges of a job, the report and the first
// steps; the same as the functions of the database, and the same by their routes with the switch off and on. No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { comparator, uid } from "./_comparador.mjs";
import { functions, ROUTES, states } from "./_listas.mjs";
import { part } from "./_partes.mjs";
import { handsOf } from "./_rutas.mjs";
import { on, site } from "./_sitio.mjs";

const c = await comparator({ functions, states }); await c.db.exec(ROUTES); after(async () => { on(false); await c.stop(); await c.db.close(); });
const all = site(c), { touched, down } = all, NAMES = ["task-center", "client-pending", "work-invoices", "reports", "getting-started", "quote-print", "appointment-reminders", "private-estimates"];
const load = (changes = []) => all.load(NAMES.map((n) => `export * as ${n.replaceAll("-", "_")} from "./src/app/api/pro/${n}/route";`).join(""), { changes });
const DAY = 86_400_000, day = (n) => new Date(Date.now() - DAY / 4 + n * DAY).toISOString().slice(0, 10), at = (n, time) => `${day(n)}T${time}:00-06:00`;
const HOURS = { durationMinutes: 60, weekly: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start: "06:00", end: "20:00" })), closedDates: [], specialHours: [] };

async function open(k) {
  const owner = await k.business({ hours: HOURS }), one = { id: uid(), name: "Clienta Prueba", email: "clienta@example.test", phone: "8888-0000", notes: "", archived: false }, two = { ...one, id: uid(), name: "Otra Clienta" }; let revision = 0;
  const go = (command, args = {}, id) => k.step(owner, owner, command, args, id), core = () => revision++, no = async (command, base, cases) => { for (const [bad, error] of cases) assert.equal(await go(command, { ...base, ...bad }), error, `${command} ${JSON.stringify(bad)}`); };
  for (const row of [one, two]) await go("clients.save", { mode: "create", revision: core(), row });
  const job = async (id, who = one, patch = {}) => { const v = await go("agenda.save", { revision: core(), work: { id, client: who.name, clientId: who.id, service: "Pintar la sala", stage: "new", start: "", end: "", cancelled: false, ...patch } }); assert.equal(typeof v, "object", v); return id; };
  const task = async (workId, title, dueDate = null, assignee = "", details = "") => { const taskId = uid(); await go("jobtasks.create", { workId, taskId, revision: 0, title, details, dueDate, assignee }); return taskId; };
  return { owner, one, two, go, no, core, job, task, get revision() { return revision; } };
}
async function todo(k) {
  const { two, go, no, job, task } = await open(k), page = async (args = {}) => { const v = await go("tasks.page", args); await go("tasks.page", { ...args, planning: true }); return v; };
  await job("a"); await job("b", two, { service: "Cambiar el techo" }); await job("x", two, { cancelled: true }); await page(); await go("tasks.options"); await go("tasks.jobs");
  const late = await task("a", "Comprar pintura", day(-2), "Ana"), now = await task("a", "Lijar 100%", day(0), " ana "), soon = await task("b", "Medir", day(4), "Beto", "con la escalera"), free = await task("b", "Sin fecha"), gone = await task("a", "Guardada", day(1), "Zoe"); await task("x", "De uno cancelado", day(2));
  await go("jobtasks.archive", { workId: "a", taskId: gone, revision: 1 }); await go("jobtasks.complete", { workId: "b", taskId: soon, revision: 1 }); const phase = uid(); await go("phases.save", { workId: "b", revision: 0, phaseId: phase, title: "Preparativos", position: 0 });
  await go("schedule.plan", { workId: "b", revision: 1, taskId: free, phaseId: phase, plannedStart: day(1), plannedEnd: day(2), dependsOn: [] });
  for (const status of ["open", "done", "all"]) for (const timing of ["all", "overdue", "today", "upcoming"]) await page({ status, timing });
  for (const q of ["PINTURA", "escalera", "techo", "otra", "%", "ana", "nada"]) await page({ q, status: "all" }); assert.equal((await go("tasks.page", { q: "preparat", planning: true })).page.items.length, 1); assert.equal((await go("tasks.page", { q: "preparat" })).items.length, 0);
  for (const more of [{ workId: "a" }, { assignee: "ANA" }, { assignee: "~none" }, { workId: "nada" }, { workId: "b", assignee: "beto", status: "all" }]) await go("tasks.page", { planning: true, ...more });
  assert.deepEqual((await go("tasks.page", { timing: "overdue" })).items.map((i) => i.task.id), [late]); assert.deepEqual((await go("tasks.page", { timing: "today" })).items.map((i) => i.task.id), [now]);
  await go("phases.archive", { workId: "b", revision: 2, phaseId: phase }); await go("tasks.page", { planning: true }); await go("tasks.page", { q: "preparat", planning: true });
  const names = await go("tasks.options"); assert.equal(names.jobs.length, 3); assert.equal(names.assignees.filter((n) => n.toLowerCase() === "ana").length, 1);
  await no("tasks.page", {}, [[{ status: "x" }, "22023"], [{ timing: "x" }, "22023"], [{ q: "x".repeat(101) }, "22023"], [{ after: uid() }, "22023"], [{ after: "x" }, "22023"], [{ after: gone }, "22023"]]); await no("tasks.jobs", {}, [[{ after: "nada" }, "22023"], [{ after: "" }, "22023"], [{ q: "x".repeat(101) }, "22023"]]);
  for (let n = 0; n < 20; n++) await task("a", `Otra ${n}`, n % 2 ? day(3) : null); const first = await page(); assert.equal(first.items.length, 20); assert.equal((await page({ after: first.nextCursor })).nextCursor, null);
  for (let n = 0; n < 21; n++) await job(`mas-${String(n).padStart(2, "0")}`); const jobs = await go("tasks.jobs"); assert.equal(jobs.items.length, 20); assert.equal((await go("tasks.jobs", { after: jobs.nextCursor })).items.length, 3); await go("tasks.jobs", { q: " TECHO " });
}
async function waits(k) {
  const { owner, one, two, go, no, job } = await open(k), look = (id = one.id, after) => go("clients.pending", { id, ...(after ? { after } : {}) }); assert.deepEqual((await look()).items, []); await job("de-otra", two);
  await job("plan"); await job("cotiza", one, { stage: "quoting" }); await job("viene", one, { stage: "scheduled", start: at(3, "09:00"), end: at(3, "10:00") }); await job("fue", one, { stage: "scheduled", start: at(-3, "09:00"), end: at(-3, "10:00") }); await job("no", one, { cancelled: true }); await job("listo", one, { stage: "completed" });
  const v = await look(); assert.deepEqual(v.items.map((i) => i.id), ["fue", "cotiza", "plan", "viene"]); assert.equal(v.summary.plan, 2);
  for (let n = 0; n < 4; n++) await job(`mas-${n}`); const p = await look(); assert.equal(p.items.length, 6); assert.equal((await look(one.id, p.nextCursor)).items.length, 2);
  await no("clients.pending", { id: one.id }, [[{ id: "nada" }, "P0002"], [{ id: "" }, "22023"], [{ after: {} }, "22023"], [{ after: { ...p.nextCursor, priority: 5 } }, "22023"], [{ after: { ...p.nextCursor, asOf: "ayer" } }, "22023"]]);
  // Whoever asked for something from the site, once the business has them as a client.
  await k.q("insert into pro_appointment_notice_rollout(owner_id, enabled) values($1, true)", [owner]); await go("appointments.save_preferences", { enabled: true, revision: 0 }); const person = await k.account({ name: "Quien Pide", email: `q${uid()}@example.test` }), base = { service: "Podar", durationMinutes: 60, locationKind: "agree", locationText: "", note: "", preferredDay: null, preference: "" };
  const ids = [uid(), uid(), uid()]; for (const [n, id] of ids.entries()) assert.equal(typeof (await k.step(person, owner, "bookings.create", { ...base, id, start: n === 2 ? at(7, "09:00") : null, preferredDay: n === 2 ? null : day(6) })), "object");
  await go("appointments.propose", { id: ids[1], revision: 0, start: at(8, "11:00"), durationMinutes: 60, note: "" });
  const mine = `reservation-${person}`, r = await look(mine); assert.equal(typeof r, "object", r); assert.equal(r.summary.request, 1); assert.equal(r.summary.confirmation, 1); await look(); assert.equal((await look()).summary.request, 0);
}
async function money(k) {
  const s = await open(k), { one, two, go, no, job } = s, report = (args = {}) => go("reports.read", args), of = (workId, kind, rest, who = one) => go("ledger.record", { clientId: who.id, workId, kind, revision: s.core(), ...rest });
  await report(); await job("a", one, { start: at(3, "09:00"), end: at(3, "10:00") }); await job("b"); await job("z", two, { cancelled: true }); await go("charges.of_job", { workId: "a" }); await no("charges.of_job", {}, [[{ workId: "nada" }, "P0002"], [{ workId: "" }, "22023"]]);
  await of("a", "agreement", { amountCents: 100_000 }); await of("b", "agreement", { amountCents: 50_000 });
  const charge = async (workId) => { const f = await go("charges.source", { kind: "work", sourceId: workId }); return (await go("charges.create", { kind: "work", sourceId: workId, clientId: f.clientId, fingerprint: f.fingerprint, title: "Cobro", notes: "", receiver: f.receiver })).id; };
  const a = await charge("a"); await go("charges.save_settings", { revision: 0, defaults: { saleCondition: "credit", creditDays: 30, paymentMethod: "sinpe", dateMode: "today", notes: "" } }); const b = await charge("b"); const look = async () => { for (const workId of ["a", "b"]) await go("charges.of_job", { workId }); return report(); }; assert.equal((await look()).outstandingCents, 150_000);
  const pay = async (draftId, amountCents, receivedOn = day(-1)) => { const p = await go("charges.payments", { id: draftId }), v = await go("charges.apply", { draftId, draftRevision: p.draft.revision, revision: p.revision, source: "new", amountCents, receivedOn, method: "sinpe", reference: "" }); assert.equal(typeof v, "object", v); s.core(); };
  await pay(a, 40_000); assert.equal((await look()).collectedCents, 40_000); await pay(b, 50_000, day(-10)); assert.equal((await go("charges.of_job", { workId: "b" })).items[0].status, "paid"); await of("a", "payment", { amountCents: 1000, note: "Sin cobro" }); assert.equal((await look()).collectedCents, 90_000);
  await report({ from: day(-5) }); assert.equal((await report({ from: day(-5), to: day(-1) })).collectedCents, 40_000); await report({ to: day(-20) }); await no("reports.read", {}, [[{ from: day(1), to: day(0) }, "22023"], [{ from: "1999-12-31" }, "22023"], [{ from: "ayer" }, "22023"]]);
  // One that was corrected before a charge took it: it counts on the day that was said then.
  const paid = (await go("payments.list")).items.find((p) => p.amountCents === 1000), fixed = await go("payments.correct", { id: paid.id, revision: 0, receivedOn: day(-3), method: "cash", reference: "", reason: "Fecha" }); assert.equal(typeof fixed, "object", fixed); assert.equal((await look()).collectedCents, 90_000);
  const p = await go("charges.payments", { id: a }), took = await go("charges.apply", { draftId: a, draftRevision: p.draft.revision, revision: p.revision, source: "existing", candidateId: paid.id, amountCents: 500 }); assert.equal(typeof took, "object", took); assert.equal((await look()).collectedCents, 91_000); assert.equal((await report({ from: day(-3), to: day(-3) })).collectedCents, 1000);
  const shelf = await go("charges.state", { id: b }), put = await go("charges.archive", { id: b, revision: shelf.revision, managementRevision: shelf.managementRevision }); assert.equal(typeof put, "object", put); assert.equal((await look()).invoicedCents, 100_000);
}
async function roles(k) {
  const c = k;
  const { owner, go, job, task } = await open(k); await job("a"); await task("a", "Medir", day(1));
  const person = await k.account({ name: "Colaboradora", email: `r${uid()}@example.test` }), asks = (command, args) => c.w.of(owner).ask(c.call(person, owner, command, args)).then((r) => r.code ?? "ok"), ALL = [["tasks.page"], ["tasks.jobs"], ["tasks.options"], ["guide.read"], ["charges.of_job", { workId: "a" }], ["clients.pending", { id: "nada" }], ["reports.read"]];
  for (const [command, args = {}] of ALL) assert.equal(await asks(command, args), "42501", `${command}: another account`); void go;
  await c.w.of(owner).sqlOf("insert into members(id, person, name, email, role, created_at, updated_at) values(?, ?, 'Colaboradora', 'r@example.test', 'member', 1, 1)", uid(), person); assert.deepEqual(await Promise.all(ALL.map((a) => asks(...a))), ["ok", "ok", "ok", "ok", "ok", "P0002", "42501"], "what things cost is not for this role");
  await c.w.of(owner).sqlOf("update members set role = 'manager'"); assert.equal(await asks("reports.read"), "ok"); await c.w.of(owner).sqlOf("update members set active = 0"); for (const [command, args = {}] of ALL) assert.equal(await asks(command, args), "42501", `${command}: somebody who left`);
}
/** The same requests off and on: the same answers. */
async function byRoute(s) {
  const owner = await c.business(), hands = handsOf(all, s, owner), stranger = await c.account({ name: "Otra", email: `o${uid()}@example.test` }), client = { id: uid(), name: "Clienta Prueba", email: "", phone: "8888-0000", notes: "", archived: false }, taskId = uid();
  const call = async (command, args) => { const r = await c.w.of(owner).ask(c.call(owner, owner, command, args)); assert.equal(r.ok, true, `${command} ${r.message}`); };
  on(false); await c.step(owner, owner, "clients.save", { mode: "create", revision: 0, row: client }); await c.step(owner, owner, "agenda.save", { revision: 1, work: { id: "a", client: client.name, clientId: client.id, service: "Pintar", stage: "new", start: "", end: "", cancelled: false } }); await c.step(owner, owner, "jobtasks.create", { workId: "a", taskId, revision: 0, title: "Medir", details: "", dueDate: day(1), assignee: "Ana" }); void call;
  await c.q("update professionals set call_phone = '2222-0000', formatted_address = 'Atenas' where profile_id = $1", [owner]);
  const ask = async () => { const said = []; for (const [route, query] of [["task-center"], ["task-center", { view: "planning", workId: "a" }], ["task-center", { view: "options" }], ["task-center", { view: "jobs" }], ["task-center", { view: "otra" }], ["task-center", { after: uid() }], ["client-pending", { clientId: client.id }], ["client-pending", { clientId: "nada" }], ["work-invoices", { workId: "a" }], ["work-invoices", { workId: "nada" }], ["reports"], ["reports", { from: day(-5), to: day(0) }], ["reports", { from: day(1), to: day(0) }], ["getting-started"], ["quote-print", { estimateId: uid() }]]) { const r = await hands.get(route, query); said.push([route, r.status, r.body]); } return said; };
  const plain = ([route, status, body]) => [route, status, JSON.parse(JSON.stringify(body, (k, x) => (["fingerprint", "asOf", "createdAt", "updatedAt"].includes(k) ? "x" : x)))]; const today = await ask(); on(true); touched.length = 0; const then = await ask(); assert.deepEqual(then.map(plain), today.map(plain)); assert.ok(today.filter(([, status]) => status === 200).length >= 9);
  assert.deepEqual([...new Set(touched)].filter((t) => !["profiles", "professionals", "pro_memberships", "pro_document_branding"].includes(t)), [], "nothing of the business is asked of the database");
  // What was chosen about reminders is of the database, off and on; without the permission of the business they cannot be turned on.
  const chosen = (await hands.get("appointment-reminders")).body; on(false); assert.deepEqual((await hands.get("appointment-reminders")).body, chosen); on(true); assert.equal((await hands.post("appointment-reminders", { enabled: true, expectedRevision: 0, actionId: uid() })).status, 403);
  // An object that does not answer: it is said, and the old rows are not read.
  down.object = true; touched.length = 0; try { for (const [route, query] of [["task-center"], ["client-pending", { clientId: client.id }], ["work-invoices", { workId: "a" }], ["reports"], ["getting-started"], ["quote-print", { estimateId: uid() }]]) assert.equal((await hands.get(route, query)).status, 503, route); } finally { down.object = false; }
  assert.deepEqual([...new Set(touched)].filter((t) => !["profiles", "professionals", "pro_memberships", "pro_document_branding"].includes(t)), []);
  // Another account asks for itself: nothing of this business.
  const other = await hands.get("client-pending", { clientId: client.id }, { person: stranger, owner: stranger }); assert.notEqual(other.status, 200); assert.equal(JSON.stringify(other.body).includes("Pintar"), false); on(false);
}
part("scenes", () => {
  for (const [what, scene] of [["the tasks of all the jobs", todo], ["what waits with a client", waits], ["the charges of a job and the report", money], ["who may read them", roles]]) test(what, () => scene(c));
  test("by their routes, off and on", async () => byRoute(await load()));
});
part("mistakes", () => { const f = "lists.ts";
  for (const [what, scene, from, to, file = f] of [["a task put away", todo, "where t.archived = 0 order", "order"], ["a stage put away still finds", todo, " and f.archived = 0) phase", ") phase"], ["the day of today is late", todo, 't.status === "open" && t.due < today : timing', 't.status === "open" && t.due <= today : timing'], ["the names of others", todo, 'assignee === "~none" && ', ""],
    ["a job that was cancelled waits", waits, "client_id = ? and cancelled = 0", "client_id = ?"], ["of another client", waits, "where client = ? and status in", "where client <> ? and status in"], ["the hour moves between pages", waits, "from?.now ?? ctx.now", "ctx.now + 9e8"],
    ["a charge put away counts", money, "where c.archived = 0", ""], ["a payment without a charge", money, "and (d.revision = 0 or exists(select 1 from allocations a where a.payment_id = e.id))", ""], ["the days of credit", money, "+ p.creditDays * DAY", "", "showing.ts"], ["costs for everybody", roles, 'if (!internal(ctx)) refuse("42501", "Forbidden");', ""]])
    test(`noticed: ${what}`, async () => { const k = await comparator({ functions, states, changes: [[file, from, to]], db: c.db }); try { await assert.rejects(scene === roles ? roles(k) : scene(k), { code: "ERR_ASSERTION" }); } finally { await k.stop(); } });
  test("noticed: the old rows are read when the object is silent", async () => { const s = await load([["task-center/route.ts", "await businessDb(account,user.id)", "account"]]); try { await assert.rejects(byRoute(s), { code: "ERR_ASSERTION" }); } finally { on(false); down.object = false; } });
});
