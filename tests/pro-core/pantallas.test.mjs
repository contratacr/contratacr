// Run: node --test tests/pro-core/pantallas.test.mjs
// The screens of a job (its head, its summary, its details and the list with everything) in the object: the same as the functions of the database, and the same by
// their routes with the switch off and on (docs/infra/negocio-en-objetos.md). No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { comparator, uid } from "./_comparador.mjs";
import { functions, ROUTES, states } from "./_pantallas.mjs";
import { part } from "./_partes.mjs";
import { handsOf, sameDay } from "./_rutas.mjs";
import { on, site } from "./_sitio.mjs";

const c = await comparator({ functions, states });
await c.db.exec(ROUTES);
after(async () => { await c.stop(); await c.db.close(); on(false); });

const all = site(c), { touched, down } = all;
const NAMES = ["catalog", "agenda", "work-tasks", "work-schedule", "work-costs", "client-operations", "work-header", "work-overview", "project-details", "projects-hub"];
const load = (changes = []) => all.load(NAMES.map((n) => `export * as ${n.replaceAll("-", "_")} from "./src/app/api/pro/${n}/route";`).join(""), { changes });
const DAY = 86_400_000, day = (n) => new Date(Date.now() - DAY / 4 + n * DAY).toISOString().slice(0, 10), at = (n, time) => `${day(n)}T${time}:00-06:00`;
const client = (name, patch = {}) => ({ id: uid(), name, email: "", phone: "8888-0000", notes: "", archived: false, ...patch });
const EMPTY = { color: null, typeId: null, code: null, budgetCents: null, address: null, billingAddress: null, shippingAddress: null, defaultVatCode: null, tags: [] };
const PARTS = ["client", "schedule", "finance", "activity", "open"];

/** A business with two jobs, one of each client. */
async function open(k) {
  const owner = await k.business(), one = client("Clienta Prueba", { address: " Atenas, centro ", email: "clienta@example.test" }), two = client("Otra Clienta", { phone: "" }), go = (command, args = {}, id) => k.step(owner, owner, command, args, id), again = (command, args, id) => k.twice(owner, owner, command, args, id);
  let revision = 0; const core = () => revision++, a = "trabajo-a", b = "trabajo-b";
  const no = async (command, base, cases) => { for (const [bad, error] of cases) assert.equal(await go(command, { ...base, ...bad }), error, `${command} ${JSON.stringify(bad)}`); };
  for (const row of [one, two]) await go("clients.save", { mode: "create", revision: core(), row });
  const job = async (id, who = one, patch = {}) => { const v = await go("agenda.save", { revision: core(), work: { id, client: who.name, clientId: who.id, service: "Pintar la sala", stage: "new", start: "", end: "", cancelled: false, ...patch } }); assert.equal(typeof v, "object", v); return id; };
  await job(a); await job(b, two, { service: "Cambiar el techo" });
  return { owner, one, two, a, b, job, go, again, no, core, get revision() { return revision; } };
}

async function details(k) {
  const { a, b, go, again, no, core } = await open(k), look = (workId = a) => go("jobdetails.read", { workId }), save = (workId, revision, patch = {}) => ({ workId, revision, ...EMPTY, ...patch }); void core;
  const first = await look(); assert.equal(first.catalog.types.length, 7); assert.equal(first.project.suggestedAddress, "Atenas, centro"); assert.equal(first.details.revision, 0); await look(b); await go("jobdetails.catalog"); await no("jobdetails.read", {}, [[{ workId: "nada" }, "P0002"], [{ workId: "" }, "22023"], [{ workId: a, otra: 1 }, "22023"]]);
  const [remodel, , , , , design] = first.catalog.types.map((t) => t.id), full = { color: "teal", typeId: remodel, code: "OBRA-1", budgetCents: 10_000_000_000_000, address: " Atenas\ncentro ", billingAddress: "Atenas\ncentro", shippingAddress: "Bodega", defaultVatCode: "08", tags: ["Urgente", "sala", "Con perro"] };
  await no("jobdetails.save", save(a, 0, full), [
    [{ revision: 1 }, "40001"], [{ workId: "nada" }, "42501"], [{ color: "negro" }, "22023"], [{ color: 1 }, "22023"], [{ typeId: uid() }, "22023"], [{ typeId: "x" }, "22023"], [{ code: "con espacio" }, "22023"], [{ code: "-1" }, "22023"], [{ code: "x".repeat(25) }, "22023"], [{ budgetCents: -1 }, "22023"], [{ budgetCents: 1.5 }, "22023"], [{ budgetCents: 10_000_000_000_001 }, "22023"], [{ budgetCents: "1" }, "22023"],
    [{ address: "x".repeat(301) }, "22023"], [{ address: "a\u0007b" }, "22023"], [{ defaultVatCode: "05" }, "22023"], [{ tags: ["a", "A"] }, "22023"], [{ tags: [" "] }, "22023"], [{ tags: ["x".repeat(41)] }, "22023"], [{ tags: ["a\nb"] }, "22023"], [{ tags: Array.from({ length: 11 }, (_, n) => `t${n}`) }, "22023"], [{ tags: "a" }, "22023"], [{ otra: 1 }, "22023"],
  ]);
  // A type of the start is as good as any; and one of the two addresses that is the same as the other is not written twice.
  const key = uid(), saved = await again("jobdetails.save", save(a, 0, full), key); assert.equal(saved.details.billingSameAsAddress, true); assert.equal(saved.catalog.revision, 2); await look();
  assert.equal(await go("jobdetails.save", save(a, 0), key), "22023", "the same key for something else"); await no("jobdetails.save", save(a, 1, full), [[{}, "22023"], [{ tags: [" Urgente ", "SALA", "con perro"] }, "22023"]]); await go("jobdetails.save", save(a, 1, { ...full, tags: ["sala", "Urgente"] }));
  await no("jobdetails.save", save(b, 0, { code: "obra-1" }), [[{}, "23505"]]); await go("jobdetails.save", save(b, 0, { tags: ["URGENTE", "Techo"], typeId: design })); await look(b); await go("jobdetails.save", save(a, 2)); const back = await look(); assert.deepEqual(back.history.map((h) => h.action), ["save", "save", "save"]); assert.equal(back.history[2].before, null); assert.equal(back.history[0].actionId === back.history[1].actionId, false);
  for (let n = 3; n < 24; n++) await go("jobdetails.save", save(a, n, { budgetCents: n })); assert.equal((await look()).history.length, 20);
}
async function kinds(k) {
  const { a, b, go, again, no, job } = await open(k), start = (await go("jobdetails.catalog")).catalog.types, mine = uid(), now = async () => (await go("jobdetails.catalog")).catalog.revision, save = (workId, revision, patch) => go("jobdetails.save", { workId, revision, ...EMPTY, ...patch });
  await again("jobtypes.create", { id: mine, name: " Piscinas ", catalogRevision: 0 }); assert.equal(await now(), 1); await no("jobtypes.create", { id: uid(), name: "Techos", catalogRevision: 1 }, [[{ catalogRevision: 0 }, "40001"], [{ id: mine }, "23505"], [{ name: "piscinas" }, "22023"], [{ name: " " }, "22023"], [{ name: "x".repeat(61) }, "22023"], [{ id: "x" }, "22023"], [{ otra: 1 }, "22023"]]);
  await go("jobtypes.rename", { typeId: start[0].id, name: "Remodelación completa", catalogRevision: 1 }); await no("jobtypes.rename", { typeId: mine, name: "Piscinas", catalogRevision: 2 }, [[{}, "22023"], [{ name: "REMODELACIóN COMPLETA" }, "22023"], [{ typeId: uid(), name: "Otra" }, "P0002"]]);
  await save(a, 0, { typeId: mine }); await go("jobtypes.archive", { typeId: mine, catalogRevision: 2 }); await no("jobtypes.archive", { typeId: mine, catalogRevision: 3 }, [[{}, "22023"]]); assert.equal(await save(b, 0, { typeId: mine }), "22023", "it is put away"); await save(a, 1, { typeId: mine, color: "red" });
  await go("jobtypes.restore", { typeId: mine, catalogRevision: 3 }); await no("jobtypes.restore", { typeId: mine, catalogRevision: 4 }, [[{}, "22023"], [{ typeId: uid() }, "P0002"]]); await save(b, 0, { typeId: mine, tags: ["uno", "dos", "tres"] }); await save(a, 2, { tags: ["dos"] });
  const tag = async (name) => (await go("jobdetails.catalog")).catalog.tags.find((t) => t.name === name).id, two = await tag("dos"), rev = await now();
  await go("jobtags.rename", { tagId: two, name: "Dos manos", catalogRevision: rev }); await no("jobtags.rename", { tagId: two, name: "Dos manos", catalogRevision: rev + 1 }, [[{}, "22023"], [{ name: "UNO" }, "22023"], [{ tagId: uid() }, "P0002"], [{ catalogRevision: rev }, "40001"], [{ name: "x".repeat(41) }, "22023"]]); await go("jobtags.rename", { tagId: two, name: "DOS MANOS", catalogRevision: rev + 1 });
  // It goes away from the two jobs, and each one says it.
  await again("jobtags.delete", { tagId: two, catalogRevision: rev + 2 }); await no("jobtags.delete", { tagId: two, catalogRevision: rev + 3 }, [[{}, "P0002"]]); const left = await go("jobdetails.read", { workId: b }); assert.deepEqual(left.details.tags.map((t) => t.name), ["uno", "tres"]); assert.equal(left.history[0].action, "tag_removed"); await go("jobdetails.read", { workId: a });
  for (let n = await now(), made = 8; made < 50; made++, n++) await go("jobtypes.create", { id: uid(), name: `Tipo ${made}`, catalogRevision: n }); assert.equal(await go("jobtypes.create", { id: uid(), name: "Uno más", catalogRevision: await now() }), "54000");
  void job;
}
async function listed(k) {
  const { one, two, a, b, job, go, no } = await open(k), page = (args = {}) => go("hub.page", args), names = async (args) => (await page(args)).items.map((j) => j.id);
  await job("trabajo-c", one, { service: "Aceras", stage: "scheduled", start: at(2, "09:00"), end: at(2, "10:00") }); await job("trabajo-d", two, { service: "Zócalos", stage: "completed" }); await job("trabajo-e", two, { service: "Muebles", cancelled: true });
  const save = (workId, patch) => go("jobdetails.save", { workId, revision: 0, ...EMPTY, ...patch }), type = (await go("jobdetails.catalog")).catalog.types[3].id; await save(a, { code: "X-1", address: "Orotina", color: "blue", typeId: type, tags: ["Urgente"] }); await save(b, { address: "Atenas", tags: ["Urgente", "Techo"] });
  await page(); for (const sort of ["default", "name", "client", "status", "created", "viewed", "location"]) for (const dir of ["asc", "desc"]) if (sort !== "created") await page({ sort, dir });
  await go("hub.viewed", { workId: b }); await go("hub.pin", { workId: a, pinned: true }); for (const sort of ["default", "viewed", "name"]) for (const dir of ["asc", "desc"]) await page({ sort, dir }); assert.equal((await names({ sort: "name", dir: "asc" }))[0], a, "the one on top");
  const { catalog: { tags } } = await go("jobdetails.catalog"), urgent = tags.find((t) => t.name === "Urgente").id; assert.deepEqual(await names({ tagId: urgent }), [a, b]); assert.deepEqual(await names({ typeId: type }), [a]); assert.deepEqual(await names({ q: "x-1" }), [a]); await page({ q: " TECHO " }); await page({ q: "clienta" }); await page({ statuses: ["completed", "cancelled"] }); await page({ statuses: ["open"], tagId: urgent }); assert.deepEqual(await names({ managerId: uid() }), []); assert.deepEqual(await names({ tagId: uid() }), []);
  await no("hub.page", {}, [[{ statuses: ["x"] }, "22023"], [{ q: "x".repeat(161) }, "22023"], [{ offset: -1 }, "22023"], [{ offset: 100_001 }, "22023"], [{ sort: "x" }, "22023"], [{ dir: "x" }, "22023"], [{ typeId: "x" }, "22023"]]);
  // Its own words for where each one is.
  const s1 = uid(), s2 = uid(); await go("hub.status_create", { id: s1, name: " Falta material ", color: "amber" }); await go("hub.status_create", { id: s2, name: "En obra", color: "green" }); await go("hub.status_create", { id: s1, name: "Otra cosa", color: "red" }); await go("hub.status_rename", { id: s1, name: "Sin material", color: "red" }); await no("hub.status_rename", { id: s1, name: "x", color: "red" }, [[{ id: uid() }, "P0002"], [{ name: " " }, "22023"], [{ name: "x".repeat(41) }, "22023"], [{ color: "negro" }, "22023"], [{ id: "x" }, "22023"]]);
  await go("hub.status_set", { workId: a, statusId: s1 }); await go("hub.status_set", { workId: b, statusId: s2 }); await no("hub.status_set", { workId: a, statusId: s1 }, [[{ statusId: uid() }, "P0002"], [{ workId: "nada" }, "P0002"], [{ statusId: "x" }, "22023"]]); await go("hub.status_reorder", { ids: [s2, uid(), s1] }); await no("hub.status_reorder", {}, [[{ ids: ["x"] }, "22023"], [{ ids: "x" }, "22023"], [{ ids: Array.from({ length: 21 }, uid) }, "22023"]]); await page();
  await go("hub.status_delete", { id: s1 }); await go("hub.status_delete", { id: s1 }); await go("hub.status_set", { workId: b, statusId: null }); await go("hub.pin", { workId: a, pinned: false }); await no("hub.pin", { workId: a, pinned: true }, [[{ pinned: "true" }, "22023"], [{ workId: "nada" }, "P0002"]]); assert.equal(await go("hub.viewed", { workId: "nada" }), "P0002"); await page();
  await go("hub.managers", { workId: a, memberIds: [] }); await no("hub.managers", { workId: a, memberIds: [] }, [[{ memberIds: [uid()] }, "22023"], [{ memberIds: "x" }, "22023"], [{ workId: "nada" }, "P0002"]]);
  for (let n = 1; n < 20; n++) await go("hub.status_create", { id: uid(), name: `Estado ${n}`, color: "gray" }); assert.equal(await go("hub.status_create", { id: uid(), name: "Uno más", color: "gray" }), "54000");
  for (let n = 0; n < 17; n++) await job(`mas-${n}`, one, { service: `Trabajo ${n}` }); const last = await page(); assert.equal(last.items.length, 20); assert.equal(last.nextCursor, 20); const rest = await page({ offset: 20 }); assert.equal(rest.items.length, 2); assert.equal(rest.nextCursor, null);
}

const issuer = { issuerName: "Negocio de Prueba", issuerIdType: "company", issuerId: "3101000000", issuerEmail: "ventas@example.test", issuerPhone: "2222-0000", issuerAddress: "Atenas", issuerActivity: "4330.0" };
async function heads(k) {
  const { owner, one, two, a, b, job, go, no, core } = await open(k), head = (workId) => go("jobs.header", { workId }), look = async (workId = a) => { const v = await head(workId); for (const part of PARTS) await go("jobs.overview", { workId, part }); return v.phase; };
  assert.equal(await look(), "new"); await look(b); await no("jobs.header", {}, [[{ workId: "nada" }, "P0002"], [{ workId: "" }, "22023"]]); await no("jobs.overview", { workId: a, part: "open" }, [[{ workId: "nada" }, "P0002"], [{ part: "x" }, "22023"]]);
  for (const [phase, patch] of [["quoting", { stage: "quoting" }], ["scheduled", { stage: "scheduled", start: at(4, "09:00"), end: at(4, "10:00") }], ["scheduled", { stage: "scheduled", start: at(-4, "09:00"), end: at(-4, "10:00") }], ["in_progress", { stage: "scheduled", start: at(0, "00:15"), end: at(0, "23:45") }], ["completed", { stage: "completed" }], ["cancelled", { cancelled: true }], ["new", {}]]) { await job(a, one, patch); assert.equal(await look(), phase); }
  // What there is to do, and until when.
  const task = async (title, dueDate) => { const taskId = uid(); await go("jobtasks.create", { workId: a, taskId, revision: 0, title, details: "", dueDate, assignee: "" }); return taskId; }, late = await task("Tarde", day(-2)), free = await task("Sin fecha", null), soon = await task("Pronto", day(5)); await look();
  let plan = 0; const planned = (command, args) => go(command, { workId: a, revision: plan++, ...args }); await planned("schedule.plan", { taskId: free, phaseId: null, plannedStart: day(-1), plannedEnd: day(1), dependsOn: [] }); assert.equal(await look(), "in_progress"); await planned("schedule.plan", { taskId: free, phaseId: null, plannedStart: day(2), plannedEnd: day(3), dependsOn: [] }); assert.equal(await look(), "scheduled"); await planned("schedule.plan", { taskId: free, phaseId: null, plannedStart: day(-3), plannedEnd: day(-2), dependsOn: [] }); assert.equal(await look(), "new");
  for (const [title, on] of [["Entrega", 6], ["Hoy", 0], ["Ayer", -1], ["Visita", 3], ["Final", 9]]) await planned("milestones.save", { milestoneId: uid(), title, date: day(on), notes: "" }); for (let n = 0; n < 4; n++) await task(`Otra ${n}`, day(7)); await look(); await go("jobtasks.complete", { workId: a, taskId: late, revision: 1 }); await go("jobtasks.archive", { workId: a, taskId: free, revision: 1 }); await look(); void soon;
  // Money: what was agreed, paid, charged and spent.
  let r = core(); const money = (kind, rest) => go("ledger.record", { clientId: one.id, workId: a, kind, revision: r, ...rest }).then((v) => { assert.equal(typeof v, "object", v); r = core(); }); await money("agreement", { amountCents: 100_000 }); await money("payment", { amountCents: 60_000, note: "" }); await look();
  await go("costs.add_time", { clientId: one.id, workId: a, revision: 0, date: day(-1), minutes: 60, hourlyCostCents: 20_000, note: "" }); assert.equal((await go("jobs.overview", { workId: a, part: "finance" })).resultCents, 80_000); await go("costs.add_time", { clientId: one.id, workId: a, revision: 1, date: day(-1), minutes: 60, hourlyCostCents: null, note: "" }); await look();
  await go("issuer.save", { revision: 0, issuer }); const s = await go("charges.source", { kind: "work", sourceId: a }); const charge = await go("charges.create", { kind: "work", sourceId: a, clientId: s.clientId, fingerprint: s.fingerprint, title: "Cobro", notes: "", receiver: s.receiver }); await look(); assert.equal((await go("jobs.overview", { workId: a, part: "finance" })).invoiceCount, 1); void charge;
  // Files: only the ones that are there.
  for (let n = 0; n < 6; n++) { const f = { workId: a, fileId: uid(), name: `Plano ${n}.pdf`, sourceName: `Plano ${n}.pdf`, mimeType: "application/pdf", rawSha256: "a".repeat(64), sha256: "b".repeat(64), sizeBytes: 1000 }; await go("jobfiles.reserve", f); if (n < 5) await go("jobfiles.ready", { fileId: f.fileId, sha256: f.sha256 }); } await go("jobs.overview", { workId: a, part: "activity" });
  // Its quotes: one that waits, and then one that the client accepted.
  const quote = async (from) => { const x = await go("quotes.context", from), estimateId = uid(); await go("quotes.save", { estimateId, revision: 0, clientId: x.client.id, clientFingerprint: x.clientFingerprint, source: x.source, issuer: x.issuer, title: "Pintar", notes: "", currency: "CRC", validUntil: null, refreshClient: false, lines: [{ id: uid(), description: "Pintura", unit: "m²", qtyMilli: 1000, unitPriceCents: 50_000, discountBps: 0, taxBps: 1300, catalogProductId: null }] }); const { code } = await go("quotes.share", { estimateId, estimateRevision: 1, email: null }); return { estimateId, code }; };
  const answer = async (code) => { const { quote: q } = await k.step(null, owner, "quotes.page", { code }); await k.step(null, owner, "quotes.link_answer", { code, action: "accept", name: "Otra Clienta", seen: q.seen }); };
  const q1 = await quote({ sourceKind: "work", sourceId: b }); await quote({ clientId: two.id }); assert.equal((await go("jobs.overview", { workId: b, part: "open" })).quotesWaiting, 1); await answer(q1.code); await look(b);
}
/** Who only works there sees the summary, and not what the job costs the business. */
async function hidden(k) {
  const { owner, a, one, go } = await open(k), email = `m${uid()}@example.test`, member = await k.account({ name: "Persona del Equipo", email }), object = k.w.of(owner), codeHash = "d".repeat(64); await go("costs.add_time", { clientId: one.id, workId: a, revision: 0, date: day(-1), minutes: 60, hourlyCostCents: 20_000, note: "" });
  await object.ask(k.call(owner, owner, "team.invite", { email, role: "member", codeHash, locale: "es" })); const joined = await object.ask(k.call(member, owner, "team.accept", { codeHash })); assert.ok(joined.ok, joined.message);
  const see = async (who) => (await object.ask(k.call(who, owner, "jobs.overview", { workId: a, part: "finance" }))).value; assert.equal((await see(owner)).costCents, 20_000); const theirs = await see(member); for (const key of ["costCents", "committedCents", "resultCents", "resultWithCommittedCents", "resultBasis"]) assert.equal(theirs[key], null, key); assert.equal(theirs.uncostedCount, 0);
}

// ---- By their routes
async function screens(s) {
  const owner = await c.business(), h = handsOf(all, s, owner), { get, post, patch } = h, one = client("Ana Prueba", { address: "Atenas" }), a = uid(), b = uid(), act = (route, body, actionId = uid()) => post(route, { actionId, ...body });
  await patch("catalog", { kind: "clients", revision: 0, rows: [one], movements: [], importing: false, clientActionId: uid(), clientWriteMode: "create" }); for (const [n, id] of [a, b].entries()) await patch("agenda", { revision: 1 + n, work: { id, client: one.name, clientId: one.id, service: n ? "Techo" : "Sala", stage: "scheduled", start: at(3 + n, "09:00"), end: at(3 + n, "11:00"), cancelled: false } });
  const look = async (workId) => { await get("work-header", { workId }); for (const part of PARTS) await get("work-overview", { workId, part }); await get("project-details", { view: "detail", workId }); }; await look(a); await look(uid()); await get("work-header", {}); await get("work-overview", { workId: a, part: "x" }); await get("project-details", { view: "x" });
  await act("work-tasks", { action: "create", workId: a, taskId: uid(), revision: 0, title: "Lijar", details: "", dueDate: day(-2), assignee: "" }); await post("work-costs", { action: "add_time", requestId: uid(), clientId: one.id, workId: a, revision: 0, date: day(-1), minutes: 60, hourlyCostCents: 20_000, note: "" });
  const types = (await get("project-details", { view: "catalog" })).body.catalog.types, key = uid(), save = { action: "save", workId: a, revision: 0, ...EMPTY, code: "A-1", typeId: types[1].id, tags: ["Urgente"], address: "Atenas" }; await act("project-details", save, key); await act("project-details", save, key); await act("project-details", { ...save, code: "A-2" }, key); await act("project-details", save); const dup = await act("project-details", { ...save, workId: b }); assert.equal(dup.body.field, "code"); await act("project-details", { ...save, workId: uid() });
  await get("project-details", { view: "action", actionId: key }); await get("project-details", { view: "action", actionId: uid() }); const mine = uid(), n = 2; await act("project-details", { action: "type_create", catalogRevision: n, id: mine, name: "Piscinas" }); await act("project-details", { action: "type_rename", catalogRevision: n + 1, typeId: mine, name: "Piscina" }); await act("project-details", { action: "type_archive", catalogRevision: n + 2, typeId: mine }); await act("project-details", { action: "type_restore", catalogRevision: n + 3, typeId: mine }); await act("project-details", { action: "type_archive", catalogRevision: n + 4, typeId: uid() });
  const tag = (await get("project-details", { view: "catalog" })).body.catalog.tags[0].id; await act("project-details", { action: "tag_rename", catalogRevision: n + 4, tagId: tag, name: "Muy urgente" }); await get("projects-hub", { tag }); await get("projects-hub", { type: types[1].id }); await act("project-details", { action: "tag_delete", catalogRevision: n + 5, tagId: tag }); await act("project-details", { action: "tag_delete", catalogRevision: n + 6, tagId: tag });
  const state = uid(); for (const body of [{ action: "viewed", workId: a }, { action: "pin", workId: b, pinned: true }, { action: "status_create", id: state, name: "En obra", color: "green" }, { action: "status_rename", id: state, name: "Ya en obra", color: "teal" }, { action: "status_set", workId: a, statusId: state }, { action: "status_reorder", ids: [state] }, { action: "managers", workId: a, memberIds: [] }, { action: "managers", workId: a, memberIds: [uid()] }, { action: "viewed", workId: uid() }, { action: "x" }]) await post("projects-hub", body);
  for (const q of [{}, { statuses: "in_progress,open" }, { statuses: "x" }, { q: "sala" }, { sort: "name", dir: "asc" }, { sort: "viewed" }, { manager: uid() }, { after: "20" }]) await get("projects-hub", q); await post("projects-hub", { action: "status_delete", id: state }); await get("projects-hub"); await look(a);
  assert.equal((await get("work-overview", { workId: a, part: "finance" }, { role: "member" })).body.costCents, null);
  return h.said;
}
const ACCOUNT = new Set(["profiles", "professionals", "pro_memberships", "pro_admin_paywall_enabled", "pro_appointment_schedules"]);
const same = (s) => sameDay(all, () => screens(s), { account: ACCOUNT, least: 45 });
async function unknown(s) {
  on(true); const owner = await c.business(), { get, post } = handsOf(all, s, owner); touched.length = 0; down.object = true;
  for (const [route, query] of [["work-header", { workId: "a" }], ["work-overview", { workId: "a", part: "open" }], ["project-details", { view: "detail", workId: "a" }], ["project-details", { view: "action", actionId: uid() }], ["projects-hub", {}]]) assert.equal((await get(route, query)).status, 503, route);
  assert.equal((await post("projects-hub", { action: "viewed", workId: "a" })).status, 503); assert.equal((await post("project-details", { action: "save", actionId: uid(), workId: "a", revision: 0, ...EMPTY })).status, 503);
  down.object = false; assert.deepEqual([...new Set(touched)].filter((t) => !ACCOUNT.has(t)), []);
}

const real = await load();
part("scenes", () => {
  for (const [name, scene] of [["the details of a job", details], ["its types and its tags", kinds], ["the list with everything", listed], ["the head and the summary", heads]]) test(name, () => scene(c));
  test("what it costs is not for whoever only works there", () => hidden(c));
  test("by the routes: the same words off and on, and each one only in its own place", () => same(real));
  test("without an answer it is said, and nothing goes to the database", () => unknown(real));
});
const J = "jobdetails.ts", H = "hub.ts", O = "overview.ts";
const MISTAKES = [
  ["the details are written over", details, [J, `if ((was?.revision ?? 0) !== args.revision) refuse(`, "if (false) refuse("]], ["the same address twice", details, [J, "return t === address ? null : t;", "return t;"]], ["nothing changed and it is saved", details, [J, `if (was && (Object`, "if (false && (Object"]],
  ["a tag by its capitals", details, [J, "a !== null && a.toLowerCase() === b.toLowerCase()", "a === b"]], ["the revision of the types stays", details, [J, "if (made.length) {", "if (false) {"]], ["where the client lives is not suggested", details, [J, ` || btrim(home?.t ?? "")`, ""]], ["all of the history", details, [J, "SHOWN = 20", "SHOWN = 200"]],
  ["a type that was put away", kinds, [J, "(t.archived && was?.type_id !== typeId)", "false"]], ["a type of its own with that name", kinds, [J, `if (all.some((t) => same(t.name, name))) refuse("22023", "Duplicated type")`, ""]], ["the types are written over", kinds, [J, "if (catalogRevision(ctx) !== args.catalogRevision)", "if (false)"]], ["a tag goes and nobody says it", kinds, [J, `event(ctx, "tag_removed"`, `if (false) event(ctx, "tag_removed"`]], ["more types than there may be", kinds, [J, "MOST_TYPES = 50", "MOST_TYPES = 51"]],
  ["the one on top is not", listed, [H, "(b.j.pinned ?? 0) - (a.j.pinned ?? 0) || ", ""]], ["never seen goes first", listed, [H, "Number(x === null) - Number(y === null)", "Number(y === null) - Number(x === null)"]], ["it is not looked for by its code", listed, [H, `, j.code ?? ""]`, "]"]], ["the filter is not one", listed, [H, "(!only.length || only.includes(s))", "true"]], ["any tag", listed, [H, "(!tagged || tagged.has(j.id))", "true"]], ["the page after the last", listed, [H, "rows.length > offset + PAGE ?", "rows.length >= PAGE ?"]],
  ["a word is made twice", listed, [H, "const s = named(args); if (statusOne(ctx, s.id)) return said(ctx);", "const s = named(args); ctx.store.run(\"delete from job_statuses where id = ?\", s.id);"]], ["the order of the words", listed, [H, `"update job_statuses set position = ? where id = ?", n,`, `"update job_statuses set position = ? where id = ?", 0,`]], ["one is in charge that is not here", listed, [H, '?? refuse("22023", "Invalid manager"))', "?? all[0])"]],
  ["the plan is not looked at", heads, [O, "|| (plan.s !== null && plan.s <= today && today <= plan.e!)", ""]], ["a task that was put away counts", heads, [O, "and t.archived = 0 and p.starts", "and p.starts"]], ["it is late by its plan only", heads, [O, "(t.due ?? t.ends ?? today) < today", "(t.ends ?? today) < today"]], ["a date that is past", heads, [O, "and day >= ?", "and ? <> ''"]], ["a file that is not there", heads, [O, "and j.ready = 1", ""]], ["the quotes of another", heads, [O, "(q.source_kind = 'work' and q.source_id = ?1)", "(q.source_kind is null or q.source_id = ?1)"]],
  ["one that was accepted still waits", heads, [O, "v.status in ('awaiting_claim', 'shared', 'changes_requested') and", ""]], ["what is left is what was agreed", heads, [O, "Math.max(a.agreed - a.paid, 0)", "a.agreed"]], ["the costs of the business for all", hidden, [O, "return internal(ctx)", "return true"]],
];
part("mistakes", () => {
  for (const [what, scene, change] of MISTAKES) test(`noticed: ${what}`, async () => { const k = await comparator({ functions, states, db: c.db, changes: [change] }); try { await assert.rejects(scene(k), (e) => e.code === "ERR_ASSERTION"); } finally { await k.stop(); } });
  const db = "core/database.ts";
  for (const [what, ...change] of [["what is not there is a failure", db, `pro_work_header: async ({ ask }, p) => orNull(`, `pro_work_header: async ({ ask }, p) => told(`], ["the answer to any other change", db, "Object.values(DETAILS).includes(v.command as string) ? v.result : null", "null"], ["the tag is not said", db, "tagId: p.p_tag, ", ""], ["the plans of the database", "core/database-plans.ts", `orNull(await ask("plans.notices"`, `told(await ask("plans.nothing"`]])
    test(`noticed: ${what}`, async () => { await assert.rejects(same(await load([change])), (e) => e.code === "ERR_ASSERTION" || e instanceof TypeError); });
});
