// Run: node --test tests/pro-core/rutas.test.mjs
// The routes of /api/pro of clients, agenda and jobs, whole: the same requests with the switch off, in the real functions of the database, and with it on, in the real
// object. They have to say the same, and each one touches only its own (docs/infra/negocio-en-objetos.md, section 7). No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { comparator, uid } from "./_comparador.mjs";
import { part } from "./_partes.mjs";
import { on, site } from "./_sitio.mjs";
import { functions, ROUTES, states } from "./_trabajos.mjs";

const c = await comparator({ functions, states });
await c.db.exec(ROUTES);
after(async () => { await c.stop(); await c.db.close(); on(false); });

const all = site(c), { touched, calls, down, who, files } = all;
/** The last two are not in the object: one waits, the other goes on as today. */
const NAMES = ["catalog", "agenda", "appointment-list", "appointment-preferences", "appointment-requests", "appointment-reschedule", "visit-preparation", "projects", "work-tasks", "work-schedule", "work-calendar", "project-notes", "time-tracking", "time-report", "work-timers", "work-costs", "expenses", "work-files", "field-flow", "client-balance", "catalog-kind"];
const load = (changes = []) => all.load(NAMES.map((n) => `export * as ${n.replaceAll("-", "_")} from "./src/app/api/pro/${n}/route";`).join(""), { changes });
const BASE = "https://prueba.example.test", DAY = 86_400_000, day = (n) => new Date(Date.now() - DAY / 4 + n * DAY).toISOString().slice(0, 10), at = (n, time) => `${day(n)}T${time}:00-06:00`;
const HOUR = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)/g, ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const HOURS = { durationMinutes: 60, weekly: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start: "08:00", end: "16:00" })), closedDates: [], specialHours: [] };

/** Somebody in front of the screens. What each side invents gets a name by the order in which it appears; where a list goes on is of each side. */
function hands(s, owner) {
  const said = [], names = new Map();
  const clean = (v, key = "") => (key === "fingerprint" ? "mark" : key === "position" && v !== 0 ? "place" : (key === "personName" || key === "name") && [null, "Propietario", "Persona Propietaria"].includes(v) ? "the owner" : (key === "key" || key === "personKey") && v === `person:${owner}` ? "owner" : key === "nextCursor" || key === "nextEntryCursor" ? (v ? "next" : null) : Array.isArray(v) ? v.map((x) => clean(x)) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, clean(v[k], k)])) : typeof v !== "string" ? v
    : v.replaceAll(owner, "owner").replace(HOUR, (t) => (Date.parse(t) % 900_000 === 0 ? new Date(t).toISOString() : "hour")).replace(ID, (u) => names.get(u) ?? names.set(u, `#${names.size}`).get(u)));
  const go = async (method, route, query, body, as = {}) => {
    Object.assign(who, { person: owner, owner, role: null, ...as });
    const r = await s[route.replaceAll("-", "_")][method](new Request(`${BASE}/api/pro/${route}${query ? `?${new URLSearchParams(query)}` : ""}`, { method, ...(body ? { body: JSON.stringify(body) } : {}), headers: { origin: BASE, host: "prueba.example.test", "content-type": "application/json" } }));
    const type = r.headers.get("content-type") ?? "", v = { status: r.status, body: type.includes("json") ? await r.json() : new TextDecoder().decode(await r.arrayBuffer()) };
    if (typeof v.body === "string") v.body = v.body.replaceAll("Persona Propietaria", "Propietario");
    said.push([`${method} ${route} ${JSON.stringify(query ?? {})} ${JSON.stringify(body ?? {}).slice(0, 200)}`, clean(v)]);
    return v;
  };
  return { said, get: (route, query, as) => go("GET", route, query, undefined, as), post: (route, body, as) => go("POST", route, undefined, body, as), patch: (route, body, as) => go("PATCH", route, undefined, body, as) };
}

const row = (name, patch = {}) => ({ id: uid(), name, email: "", phone: "8888-0000", notes: "", archived: false, ...patch });
async function people({ get, patch }) {
  const ana = row("Ana Prueba", { email: "ana@example.test", identification: "101110111" }), luis = row("Luis Ejemplo", { tradeName: "Taller", group: "Vecinos", address: "Atenas" });
  const save = (r, revision, mode = "create", id = uid()) => patch("catalog", { kind: "clients", revision, rows: [r], movements: [], importing: false, clientActionId: id, clientWriteMode: mode }), key = uid();
  await get("catalog", { kind: "clients" }); await save(ana, 0, "create", key); await save(ana, 0, "create", key); await save({ ...ana, name: "Otra" }, 0, "create", key); await save(luis, 0); await save(luis, 1);
  await save({ ...luis, phone: "2222-0000" }, 2, "edit"); await save(row("x"), 3, "edit"); await patch("catalog", { kind: "clients", revision: 3, rows: [row("Carla"), row("Dora", { archived: true })], importing: true }); await patch("catalog", { kind: "clients", revision: 4, rows: [ana], importing: true });
  await patch("catalog", { kind: "clients", revision: 1, rows: [ana] }); await patch("catalog", { kind: "clients", revision: 4, rows: [{ ...ana, notes: "Con perro" }] }); await patch("catalog", { kind: "clients", revision: 5, rows: [{ id: "" }] });
  for (const q of [{ q: "prueba" }, { filter: "archived" }, { id: ana.id }, { id: ana.id, option: "1" }, { id: uid() }, { id: ana.id, history: "1" }]) await get("catalog", { kind: "clients", ...q });
  for (let n = 0; n < 21; n++) await patch("catalog", { kind: "clients", revision: 5 + n, rows: [row(`Persona ${n}`)] }); const page = await get("catalog", { kind: "clients" }); await get("catalog", { kind: "clients", after: page.body.nextCursor });
  return { ana, luis, revision: 26 };
}
/** Products are not in the object: they go on where they are, with a revision of their own. */
async function products(h) {
  const p = { id: uid(), name: "Brocha", sku: "B1", unit: "unidad", price: 1500, cost: 900, stock: 0, minimum: 0, archived: false };
  await h.get("catalog", { kind: "products" }); const made = await h.patch("catalog", { kind: "products", revision: 0, rows: [p] }); await h.get("catalog", { kind: "products" }); await h.get("catalog", { kind: "products", id: p.id }); await h.get("catalog", { kind: "movements" });
  return made;
}
async function agenda(h, { ana, luis, revision }) {
  const { get, patch } = h, job = (id, patched = {}) => ({ id, client: ana.name, clientId: ana.id, service: "Pintar la sala", stage: "scheduled", start: at(3, "09:00"), end: at(3, "11:00"), cancelled: false, ...patched }), a = uid(), b = uid(), save = (work, r) => patch("agenda", { revision: r, work });
  await save(job(a), revision); await save(job(a, { service: "Pintar la casa" }), revision); await save(job(b, { clientId: luis.id, client: luis.name, service: "Cambiar el techo", stage: "new", start: "", end: "" }), revision + 1); await save(job(uid()), revision + 2); await save(job(uid(), { clientId: uid() }), revision + 2);
  await patch("agenda", { revision: revision + 2, add: { start: at(4, "13:00"), end: at(4, "15:00") } }); await patch("agenda", { revision: revision + 3, add: { start: at(4, "14:00"), end: at(4, "16:00") } }); await patch("agenda", { revision: revision + 3, remove: at(4, "13:00") }); await patch("agenda", { revision: 0, remove: at(4, "13:00") });
  await get("agenda", { day: day(3) }); await get("agenda", { day: day(3), mode: "upcoming", q: "sala" }); await get("agenda", { id: a }); await get("agenda", { id: uid() }); await get("agenda", { day: "x" });
  for (const q of [{}, { status: "all", q: "TECHO" }, { status: "cancelled" }, { after: "0" }]) await get("projects", q);
  await get("catalog", { kind: "clients", id: ana.id }); await get("catalog", { kind: "clients", id: ana.id, history: "1" });
  return { a, b, revision: revision + 4 };
}
async function visits(h, { revision }, person) {
  const { get, post, patch } = h, professional = who.owner; void patch; void revision;
  await get("appointment-preferences"); await post("appointment-preferences", { enabled: true, revision: 0, actionId: uid() }); await post("appointment-preferences", { enabled: false, revision: 0, actionId: uid() }); await get("appointment-preferences");
  await get("visit-preparation", { settings: "1" }); const question = uid(), settings = { action: "settings", actionId: uid(), revision: 0, bufferMinutes: 15, noticeMinutes: 60, questions: [{ id: question, label: "¿Hay parqueo?", service: "", required: false }] }; await post("visit-preparation", settings); await post("visit-preparation", settings); await post("visit-preparation", { ...settings, actionId: uid() });
  // Whoever is not signed in sees the free hours too.
  const nobody = { person: null, owner: null }; await get("appointment-requests", { view: "slots", professional, day: day(5) }, nobody); await get("appointment-requests", { view: "calendar", professional, month: day(5).slice(0, 7) }, nobody); await get("appointment-requests", { view: "slots", professional: uid(), day: day(5) }, nobody);
  const them = { person, owner: person }, id = uid(), other = uid(), ask = (id, start) => ({ action: "create", id, actionId: uid(), professionalId: professional, service: "Limpieza", durationMinutes: 60, locationKind: "agree", locationText: "", note: "", start, preferredDay: null, preference: "" }), first = ask(id, at(5, "09:00"));
  await post("appointment-requests", first, them); await post("appointment-requests", first, them); await post("appointment-requests", { ...ask(other, null), preferredDay: day(6), preference: "En la tarde" }, them); await post("appointment-requests", { ...ask(uid(), at(7, "10:00")), professionalId: uid() }, them);
  await get("appointment-list"); await get("appointment-list", { status: "all" }); await get("appointment-requests", { view: "provider" }); await get("appointment-requests", { view: "detail", id }); await get("visit-preparation", { requestId: id });
  const act = (id, action, revision, more = {}) => post("appointment-requests", { action, id, actionId: uid(), revision, ...more }), proposal = uid(), move = { action: "propose", requestId: id, id: proposal, actionId: uid(), requestRevision: 0, start: at(8, "09:00"), durationMinutes: 60, note: "" };
  await act(other, "confirm", 5); await act(other, "confirm", 0); await act(other, "propose", 0, { start: at(6, "13:00"), durationMinutes: 60, note: "Mejor en la tarde" }); await act(other, "cancel", 1, { note: "No se puede" }); await get("appointment-requests", { view: "detail", id: other });
  await get("appointment-reschedule", { requestId: id }); await get("appointment-reschedule", { requestId: id, day: day(8), duration: "60" }); await post("appointment-reschedule", { ...move, requestRevision: 7 }); await post("appointment-reschedule", { ...move, actionId: uid() }); await get("appointment-reschedule", { requestId: id }); await post("appointment-reschedule", { action: "withdraw", requestId: id, id: proposal, actionId: uid(), revision: 1 }); await get("appointment-reschedule", { requestId: id });
  await get("appointment-list", { status: "confirmed" }); await get("projects", { q: "limpieza" });
}
async function jobs(h, { ana, luis }, { a, b }) {
  const { get, post, patch } = h, workId = a, task = uid(), T = { workId, taskId: task }, make = { action: "create", ...T, actionId: uid(), revision: 0, title: "Lijar", details: "Dos manos", dueDate: day(3), assignee: "" }, act = (route, body) => post(route, { actionId: uid(), ...body }); void patch;
  await post("work-tasks", make); await post("work-tasks", make); await act("work-tasks", { ...make, actionId: uid(), taskId: uid(), workId: uid() }); await act("work-tasks", { action: "complete", ...T, revision: 1 }); await act("work-tasks", { action: "complete", ...T, revision: 1 }); await act("work-tasks", { action: "reopen", ...T, revision: 2 });
  for (const q of [{ workId }, { workId, status: "all" }, { workId, archived: "1" }, { workId, taskId: task }, { workId: uid() }, { view: "assignees", workId, tasks: "" }, { view: "assignees", workId: uid(), tasks: "" }]) await get("work-tasks", q);
  const phase = uid(), mile = uid(), key = uid(); await act("work-schedule", { action: "phase_save", workId, revision: 0, phaseId: phase, title: "Preparar", position: 0 }); const plan = { action: "task_plan", workId, revision: 1, actionId: key, taskId: task, phaseId: phase, plannedStart: day(2), plannedEnd: day(4), dependsOn: [] }; await post("work-schedule", plan); await post("work-schedule", plan); await act("work-schedule", { ...plan, actionId: uid(), revision: 1 });
  await act("work-schedule", { action: "milestone_save", workId, revision: 2, milestoneId: mile, title: "Entrega", date: day(6), notes: "" }); await act("work-schedule", { action: "milestone_archive", workId, revision: 3, milestoneId: mile });
  for (const q of [{ workId }, { workId, view: "options", q: "lij" }, { workId, view: "milestones" }, { workId, view: "milestones", status: "archived" }, { workId, view: "action", actionId: key }, { workId: b, view: "action", actionId: key }, { workId, view: "action", actionId: uid() }]) await get("work-schedule", q);
  await act("work-schedule", { action: "task_clear", workId, revision: 4, taskId: task }); await act("work-schedule", { action: "phase_archive", workId, revision: 5, phaseId: phase }); await get("work-schedule", { workId });
  await get("work-calendar"); await post("work-calendar", { revision: 0, workDays: [1, 2, 3, 4, 5], exceptions: [{ day: day(9), kind: "holiday", label: "Feriado" }] }); await get("work-calendar");
  const note = uid(), N = { workId, id: note }; await act("project-notes", { action: "create", ...N, kind: "note", body: "Llevar escalera", occurredAt: null, durationMinutes: null, direction: null, contact: null }); await act("project-notes", { action: "pin", ...N, revision: 1 }); await act("project-notes", { action: "pin", ...N, id: uid(), revision: 1 }); await act("project-notes", { action: "archive", ...N, revision: 1 });
  await get("project-notes", { view: "list", workId }); await get("project-notes", { view: "history", workId, id: note }); await get("project-notes", { view: "list", workId: uid() });
  const kind = uid(), hours = uid(), H = { action: "manual", entryId: hours, workId, activityId: kind, billable: true, date: day(-1), minutes: 90, note: "Lijado" }; await act("time-tracking", { action: "activity_save", activityId: kind, revision: 0, name: "Pintura", rateCents: 500_000, costCents: 300_000, billable: true }); await act("time-tracking", H); await act("time-tracking", { ...H, entryId: uid(), workId: uid() }); await act("time-tracking", { ...H, entryId: uid(), minutes: 30, activityId: null });
  await get("time-tracking", { workId, from: day(-5), to: day(0) }); await get("time-tracking", { workId: uid(), from: day(-5), to: day(0) }); await act("time-tracking", { action: "void", entryId: hours, revision: 1, reason: "Era otro día" }); await act("time-tracking", { action: "void", entryId: hours, revision: 1, reason: "Otra vez" }); await get("time-report", { from: day(-5), to: day(0), workId }); await get("time-report", { from: day(-5), to: day(0), workId, format: "csv" });
  await get("work-timers"); const start = { action: "start", actionId: uid(), workId, activityId: kind, billable: true, note: "" }; const t = (await post("work-timers", start)).body.timer; await post("work-timers", start); await get("work-timers"); await act("work-timers", { action: "stop", timerId: t.id, revision: t.revision }); await act("work-timers", { action: "save", timerId: t.id, revision: t.revision + 1, activityId: null, billable: false, note: "Listo", date: day(0), minutes: 20 }); await get("work-timers");
  const cost = { clientId: ana.id, workId }, S = uid(), E = uid(), line = { requestId: uid(), revision: 3, ...cost }; void line; await get("work-costs", cost); await get("work-costs", { ...cost, clientId: luis.id });
  const seen = (await get("work-costs", cost)).body, rev = seen.revision; await post("work-costs", { requestId: uid(), revision: rev, ...cost, action: "add_time", date: day(-1), minutes: 60, hourlyCostCents: 200_000, note: "Ayudante" }); await post("work-costs", { requestId: uid(), revision: rev, ...cost, action: "add_time", date: day(-1), minutes: 60, hourlyCostCents: 200_000, note: "Ayudante" });
  await act("expenses", { action: "supplier", revision: 0, id: S, name: "Ferretería Prueba", identification: "", email: "", phone: "", archived: false }); await act("expenses", { action: "expense", revision: 1, id: E, supplierId: S, date: day(-1), dueDate: null, currency: "CRC", concept: "Pintura", amountCents: 900_000 }); await act("expenses", { action: "expense", revision: 1, id: uid(), supplierId: S, date: day(-1), dueDate: null, currency: "CRC", concept: "Pintura", amountCents: 900_000 });
  await get("expenses", { kind: "suppliers" }); await get("expenses", { kind: "suppliers", archived: "1" }); await get("work-costs", { ...cost, kind: "candidates" }); const now = (await get("work-costs", cost)).body; await post("work-costs", { requestId: uid(), revision: now.revision, ...cost, action: "link_expense", expenseId: E, expenseRevision: 2 }); await get("work-costs", cost);
  const file = uid(), bytes = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"), up = { action: "upload", workId, fileId: file, name: "Plano.pdf", data: bytes.toString("base64") }; await post("work-files", up); await post("work-files", up); await post("work-files", { ...up, fileId: uid(), workId: uid() }); await get("work-files", { workId }); await get("work-files", { workId, fileId: file, metadata: "1" }); await get("work-files", { fileId: file });
}
async function flow(h, { ana }, { a }) {
  const { get, post } = h, log = { action: "log", clientId: ana.id, workId: a, template: "on_way", body: "Vamos en camino." };
  await post("field-flow", { action: "prefs", simpleMode: false, trackingStatuses: ["Recibido", "Listo", "Entregado"] }); await get("field-flow"); await post("field-flow", log); await get("field-flow", { client: ana.id }); await post("field-flow", { ...log, template: "review" }); await post("field-flow", { ...log, template: "review" }); await get("field-flow", { client: ana.id }); await get("field-flow", { client: uid() });
  await post("field-flow", { ...log, clientId: uid() }); await get("field-flow", { client: ana.id, timeline: "1" }); await get("field-flow", { client: ana.id, timeline: "1", after: "x" });
}

/** The day whole, for one business. */
async function day1(s, what = {}) {
  const owner = await c.business({ hours: HOURS }), person = await c.account({ name: "Persona Interesada", email: `p${uid()}@example.test` }), h = hands(s, owner); await c.q("insert into pro_appointment_notice_rollout(owner_id,enabled) values($1,true) on conflict do nothing", [owner]);
  const clients = await people(h), made = await agenda(h, clients); await visits(h, made, person); await jobs(h, clients, made); await flow(h, clients, made); Object.assign(what, { owner, person, h, clients, made });
  return h.said;
}
const ACCOUNT = new Set(["professionals", "profiles", "pro_memberships"]);
/** What is said otherwise on purpose (section 4): the same key with something else. The database calls it a conflict; the object, a mistake. */
const OTHERWISE = (name, v, other) => name.includes('"name":"Otra"') && v.status === 409 && other?.status === 400;
async function same(s) {
  touched.length = calls.object = 0; files.clear(); on(false); const today = await day1(s); assert.equal(calls.object, 0, "off, the object is not asked");
  touched.length = 0; files.clear(); on(true); const what = {}, then = await day1(s, what), wrong = [];
  for (const [n, [name, v]] of today.entries()) {
    const other = then[n]?.[1];
    try { assert.deepEqual(other, v); } catch { if (OTHERWISE(name, v, other)) continue; wrong.push(`${name}\n  off ${JSON.stringify(v).slice(0, 700)}\n  on  ${JSON.stringify(other).slice(0, 700)}`); }
  }
  if (process.env.VER) console.log(today.map(([n, v]) => `${v.status} ${n}`).join("\n"));
  assert.ok(!wrong.length, `${wrong.length} other answers\n${wrong.slice(0, Number(process.env.VER ?? 6)).join("\n")}`); assert.equal(then.length, today.length); assert.ok(today.filter(([, v]) => v.status === 200).length > 100, "most of it is done");
  assert.ok(calls.object > 100); assert.deepEqual([...new Set(touched)].filter((t) => !ACCOUNT.has(t)), [], "on, nothing of the business is asked of the database");
}
/** What is not in the object is refused: nobody reads or writes the rows that stayed behind. */
async function refused(s) {
  on(true); const what = {}; await day1(s, what); const { h: { get, post, patch }, clients: { ana }, made: { a }, person, owner } = what, them = { person, owner: person }; touched.length = 0;
  const no = async (answer, status = 503) => { const v = await answer; assert.equal(v.status, status, JSON.stringify(v.body)); };
  await no(get("work-schedule", { view: "timeline", workId: a, from: day(0), to: day(9) })); await no(get("work-schedule", { grantId: uid() })); await no(post("work-schedule", { action: "timeline_task_create", workId: a, actionId: uid(), taskId: uid(), revision: 0, title: "x", phaseId: null, plannedStart: day(1), plannedEnd: day(2) })); await no(get("projects", { v: "2" }));
  const expense = { action: "expense", actionId: uid(), revision: 2, id: uid(), supplierId: uid(), date: day(-1), dueDate: null, currency: "CRC", concept: "x", amountCents: 100 }; for (const more of [{ category: "materials" }, { vatRateBps: 1300 }, { billable: true }, { paymentMethod: "cash" }]) await no(post("expenses", { ...expense, ...more })); await no(get("expenses", { id: uid() })); await no(post("expenses", { action: "reverse", actionId: uid(), revision: 1, expenseId: uid(), paymentId: uid(), date: day(0), note: "x" }));
  await no(post("time-tracking", { action: "start", actionId: uid(), entryId: uid(), workId: a, activityId: null, billable: true, note: "" })); await no(get("work-files", { requestId: uid() })); await no(get("work-files", { requestId: uid(), view: "folders" }));
  // Of whoever asked something of a business, it is not known yet of which one; it is not said that it is not there.
  await no(get("appointment-requests", { view: "client" }, them)); await no(get("appointment-requests", { view: "detail", id: uid() }, them)); await no(post("appointment-requests", { action: "accept", id: uid(), actionId: uid(), revision: 1 }, them)); await no(get("appointment-reschedule", { requestId: uid() }, them)); await no(get("visit-preparation", { requestId: uid() }, them)); await no(post("visit-preparation", { action: "answers", requestId: uid(), actionId: uid(), revision: 0, answers: [] }, them));
  await no(get("client-balance", { workId: a })); assert.deepEqual([...new Set(touched)].filter((t) => !ACCOUNT.has(t)), []);
  // One that does not need clients or jobs goes on as today, and so do the products of the catalogue.
  await get("catalog-kind", { id: uid() }); assert.ok(touched.some((t) => /kind/.test(t))); touched.length = 0; await no(products({ get, patch }), 200); assert.ok(["pro_products", "pro_mutate_catalog", "pro_catalog_page", "pro_workspace_core"].every((t) => touched.includes(t))); assert.ok(!touched.includes("pro_clients")); void ana; void owner;
}
async function unknown(s) {
  on(true); const what = {}; await day1(s, what); const { h: { get, post, patch }, clients: { ana }, made: { a } } = what; touched.length = 0; down.object = true;
  for (const [route, query] of [["catalog", { kind: "clients" }], ["catalog", { kind: "clients", id: ana.id }], ["agenda", { day: day(3) }], ["agenda", { id: a }], ["projects", {}], ["work-tasks", { workId: a }], ["work-schedule", { workId: a }], ["project-notes", { view: "list", workId: a }], ["time-tracking", { workId: a, from: day(-1), to: day(0) }], ["work-timers", {}], ["work-files", { workId: a }], ["field-flow", {}], ["field-flow", { client: ana.id }], ["appointment-preferences", {}], ["appointment-requests", { view: "provider" }]]) assert.equal((await get(route, query)).status, 503, route);
  assert.equal((await patch("catalog", { kind: "clients", revision: 0, rows: [row("x")] })).status, 503); assert.equal((await post("work-tasks", { action: "archive", workId: a, taskId: uid(), actionId: uid(), revision: 1 })).status, 503); assert.equal((await get("appointment-requests", { view: "slots", professional: what.owner, day: day(5) }, { person: null, owner: null })).status, 503);
  down.object = false; assert.deepEqual([...new Set(touched)].filter((t) => !ACCOUNT.has(t)), []);
}
async function strangers(s) {
  on(true); const what = {}; await day1(s, what); const { h: { get, post }, owner, made: { a }, clients: { ana } } = what, other = await c.business(), as = { person: other, owner, role: "member" };
  // The door let them in, and the object says no: it looks at who is signed in.
  for (const [route, query] of [["catalog", { kind: "clients" }], ["projects", {}], ["work-tasks", { workId: a }], ["time-tracking", { workId: a, from: day(-1), to: day(0) }], ["field-flow", { client: ana.id }]]) assert.ok([403, 503].includes((await get(route, query, as)).status), route);
  assert.equal((await get("work-tasks", { workId: a }, { person: other, owner: other })).status, 404, "in their own business there is no such job"); assert.equal((await get("catalog", { kind: "clients", id: ana.id }, { person: other, owner: other })).status, 404);
  // Somebody of the team, by their role; and what they do is written with their name.
  const email = `m${uid()}@example.test`, member = await c.account({ name: "Persona del Equipo", email }), object = c.w.of(owner), codeHash = "a".repeat(64), invited = await object.ask(c.call(owner, owner, "team.invite", { email, role: "member", codeHash, locale: "es" })); assert.ok(invited.ok, invited.message); const joined = await object.ask(c.call(member, owner, "team.accept", { codeHash })); assert.ok(joined.ok, joined.message);
  const mine = { person: member, owner, role: "member" }; assert.equal((await get("work-tasks", { workId: a }, mine)).status, 200); assert.equal((await post("project-notes", { action: "create", actionId: uid(), workId: a, id: uid(), kind: "note", body: "Del equipo", occurredAt: null, durationMinutes: null, direction: null, contact: null }, mine)).status, 200);
  assert.equal((await object.sqlOf("select person_name n from events where entity = 'job_note' order by n desc limit 1"))[0]?.n, "Persona del Equipo");
}

const real = await load();
part("mistakes", () => {
  const db = "core/database.ts", door = "core/door.ts", access = "pro/api-access.ts", common = "pro/route-common.ts";
  for (const [what, scene, ...change] of [
    ["the door is always open", same, door, "(coreOn() ? (await", "(true ? (await"], ["with the switch on, the database", same, door, "(coreOn() ? (await", "(false ? (await"], ["a route by itself in the database", same, "work-tasks/route.ts", "db:await businessDb(db,user.id)", "db"], ["the way of every route in the database", same, access, "db:mine,isAdmin", "db,isAdmin"], ["and of the others", same, common, "db:mine,error", "db,error"],
    ["free hours of the database", same, "appointment-requests/route.ts", "if(coreOn()){const free", "if(false){const free"], ["the preference of the database", same, "appointment-requests/route.ts", "if(coreOn())return {enabled", "if(false)return {enabled"], ["what was already done is said", same, db, "const { replayed: _, ...rest } = value as Json; return rest;", "return value;"],
    ["what is not there is a failure", same, db, `r.code === "P0002" ? yes(null)`, "false ? yes(null)"], ["the answer to another action", same, db, ` && (v.args as Json).workId === p.p_work`, ""], ["without its hours", same, db, "{ id, needs: HOURS, owner:", "{ id, owner:"], ["the request goes to whoever asks", same, db, "owner: who.data.profile_id as string", ""], ["another key each time", same, db, "{ id: v.clientActionId as string }", "{}"],
    ["no review was asked", same, db, "at === null ? null : { created_at: at }", "null"], ["a route that waits goes on", refused, door, `place === "waits" ? null`, `place === "none" ? null`], ["its category is lost in silence", refused, db, "billable || paymentMethod || vatRateBps || category ? null : rest", "rest"],
    ["the products too in the object", refused, "catalog/route.ts", "kind==='clients'?access.db:outside(access.db);", "access.db;"], ["it is said that it is not there", refused, db, `? no("It is not known of which business it is") : told(r)`, "? yes(null) : told(r)"], ["without an answer there is nothing", unknown, db, `return r.code === "unavailable" ? no(r.message)`, `return r.code === "unavailable" ? yes(null)`],
  ]) test(`noticed: ${what}`, async () => { try { await assert.rejects(scene(await load([change])), (e) => e.code === "ERR_ASSERTION" || e instanceof TypeError); } finally { down.object = false; } });
});
part("scenes", () => {
  test("a day of work by the routes: the same words off and on, and each one only in its own place", () => same(real));
  test("what is not in the object is refused, and what does not need it goes on", () => refused(real));
  test("without an answer it is said, and nothing goes to the database", () => unknown(real));
  test("somebody else, another business, and somebody of the team", () => strangers(real));
});
