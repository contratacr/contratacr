// Run: node --test tests/pro-core/solicitudes.test.mjs
// Clients and the opportunities that a business writes down, in its Durable Object, against the functions of the database (docs/infra/negocio-en-objetos.md).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test, { after } from "node:test";
import { comparator, uid } from "./_comparador.mjs";
import { part } from "./_partes.mjs";
import { functions, ROUTES, states } from "./_solicitudes.mjs";

const c = await comparator({ functions, states });
await c.db.exec(ROUTES);
after(async () => { await c.stop(); await c.db.close(); });
const client = (patch = {}) => ({ id: uid(), name: "Clienta de Prueba", email: "", phone: "", notes: "", archived: false, ...patch });
const forecast = { projectType: "Remodelación", expectedStart: "2027-02-28", currency: "CRC", revenueCents: 150_000_00, budgetCents: null, profitCents: -500 };
const lead = (clientId, patch = {}) => ({ id: uid(), revision: 0, catalogRevision: 0, clientId, title: "Cambiar el techo", description: "", address: "", sourceLabel: "", forecast, stageMode: "automatic", stageId: null, ...patch });
let codes = 0;
async function join(k, owner, role) {
  const email = `s${++codes}@example.test`, person = await k.account({ name: `Persona ${role}`, email }), codeHash = createHash("sha256").update(`s${codes}`).digest("hex");
  await k.step(owner, owner, "team.invite", { email, role, codeHash, locale: "es" });
  return { person, member: (await k.step(person, owner, "team.accept", { codeHash })).member };
}
const all = async (k, cases, command, base, person, owner) => { for (const [bad, error] of cases) assert.equal(await k.step(person, owner, command, { ...base, ...bad }), error, `${command} ${JSON.stringify(bad)}`); };

async function customers(k) {
  const owner = await k.business(), row = client({ name: "Álvaro Núñez", email: "alvaro@example.test", phone: "8888-0000", identification: "101110111", tradeName: "Techos Ñandú", group: "Hogar", address: "Atenas" }), create = { mode: "create", revision: 0, row };
  await k.step(owner, owner, "clients.page");
  assert.deepEqual(await k.twice(owner, owner, "clients.save", create), { id: row.id, revision: 1 });
  await all(k, [
    [{}, "40001"], [{ revision: 1 }, "40001"], [{ revision: 7, row: client() }, "40001"], [{ mode: "edit", revision: 1, row: client() }, "40001"], [{ mode: "otro" }, "22023"], [{ revision: -1 }, "22023"],
    ...[{ id: "x" }, { archived: true }, { name: "" }, { name: " x" }, { name: "x".repeat(161) }, { phone: "1".repeat(31) }, { notes: "x".repeat(2001) }, { identification: "1-1" }, { identification: "1".repeat(13) }, { group: "x".repeat(81) }, { otra: 1 }, { email: null }, { archived: "no" }].map((bad) => [{ revision: 1, row: client(bad) }, "22023"]),
    [{ revision: 1, row: client({ identification: "101110111" }) }, "23505"],
  ], "clients.save", create, owner, owner);
  await k.step(owner, owner, "clients.save", { mode: "create", revision: 1, row: client({ name: "😀".repeat(160), identification: "" }) }); await k.step(owner, owner, "clients.save", { mode: "create", revision: 2, row: client({ identification: "" }) });
  // An edit writes the whole row: what does not come, is no longer there.
  await k.twice(owner, owner, "clients.save", { mode: "edit", revision: 3, row: { ...client({ id: row.id, name: "Álvaro Núñez", notes: "Llamar de tarde" }) } });
  await k.step(owner, owner, "clients.read", { id: row.id }); assert.equal(await k.step(owner, owner, "clients.read", { id: uid() }), "P0002");
  const many = Array.from({ length: 21 }, (_, n) => client({ name: `Cliente ${n}`, tradeName: n % 2 ? "Jardinería" : "" })); await k.step(owner, owner, "clients.save_many", { importing: true, revision: 4, rows: many });
  await all(k, [[{}, "23505"], [{ revision: 4 }, "40001"], [{ rows: [] }, "22023"], [{ rows: [many[0], many[0]], importing: false }, "22023"]], "clients.save_many", { importing: true, revision: 5, rows: many }, owner, owner);
  await k.step(owner, owner, "clients.save_many", { importing: false, revision: 5, rows: many.slice(0, 3).map((r) => ({ ...r, archived: true })) });
  const page = await k.step(owner, owner, "clients.page"); assert.equal(page.items.length, 20); await k.step(owner, owner, "clients.page", { after: page.nextCursor });
  for (const args of [{ filter: "archived" }, { q: "JARDINERIA" }, { q: "núnez" }, { q: "%" }, { q: "no hay" }, { q: " 1" }]) await k.step(owner, owner, "clients.page", args);
  // By role: the office changes clients; the field only reads them.
  const { person: field } = await join(k, owner, "member"), { person: office } = await join(k, owner, "manager");
  await k.step(field, owner, "clients.page"); assert.equal(await k.step(field, owner, "clients.save", { mode: "create", revision: 6, row: client() }), "42501"); await k.step(office, owner, "clients.save", { mode: "create", revision: 6, row: client() });
}

async function opportunities(k) {
  const owner = await k.business(), one = client(), two = client({ name: "Otro Cliente" }), gone = client({ name: "Archivado" });
  await k.step(owner, owner, "clients.save_many", { importing: true, revision: 0, rows: [one, two] }); await k.step(owner, owner, "clients.save_many", { importing: false, revision: 1, rows: [{ ...gone, archived: true }] });
  await k.step(owner, owner, "leads.list");
  const l = lead(one.id), key = uid(); await k.twice(owner, owner, "leads.create", l, key);
  assert.equal(await k.step(owner, owner, "leads.create", { ...l, title: "Otra cosa" }, key), "22023", "the key of another change");
  const bad = (f) => ({ forecast: { ...forecast, ...f } });
  await all(k, [
    [{ id: l.id }, "40001"], [{ revision: 1 }, "40001"], [{ catalogRevision: 1 }, "40001"], [{ catalogRevision: null }, "22023"], [{ clientId: uid() }, "40001"], [{ clientId: gone.id }, "40001"], [{ title: "  " }, "22023"], [{ title: "x".repeat(161) }, "22023"], [{ description: "x".repeat(2001) }, "22023"], [{ sourceLabel: 3 }, "22023"], [{ otra: 1 }, "22023"], [{ id: "x" }, "22023"],
    [bad({ expectedStart: "2027-02-30" }), "22023"], [bad({ expectedStart: "1800-01-01" }), "22023"], [bad({ currency: "EUR" }), "22023"], [bad({ revenueCents: -1 }), "22023"], [bad({ budgetCents: 1.5 }), "22023"], [bad({ profitCents: 1e12 + 1 }), "22023"], [bad({ projectType: "x".repeat(81) }), "22023"], [bad({ otra: 1 }), "22023"],
    [{ stageMode: "manual" }, "22023"], [{ stageId: "won" }, "22023"], [{ stageMode: "manual", stageId: "otra" }, "40001"],
  ], "leads.create", lead(one.id), owner, owner);
  const { id: _, catalogRevision: __, stageMode: ___, stageId: ____, ...fields } = l, id = l.id;
  await k.twice(owner, owner, "leads.update", { ...fields, id, revision: 1, clientId: two.id, title: " Cambiar todo el techo ", forecast: { ...forecast, expectedStart: null, currency: "USD", budgetCents: 0 } });
  await all(k, [[{}, "40001"], [{ id: uid() }, "42501"], [{ revision: 2, clientId: gone.id }, "40001"], [{ revision: 2, title: "" }, "22023"]], "leads.update", { ...fields, id, revision: 1 }, owner, owner);
  await k.twice(owner, owner, "leads.set_stage", { id, revision: 2, catalogRevision: 0, stageId: "estimate_sent" });
  await all(k, [[{}, "40001"], [{ revision: 3, stageId: "otra" }, "40001"], [{ revision: 3, stageId: null }, "40001"], [{ revision: 3, catalogRevision: 4 }, "40001"]], "leads.set_stage", { id, revision: 2, catalogRevision: 0, stageId: "won" }, owner, owner);
  for (const args of [{ stageId: "estimate_sent" }, { stageId: "new" }, { q: "OTRO cliente" }, { q: "nada" }]) await k.step(owner, owner, "leads.list", args);
  assert.equal(await k.step(owner, owner, "leads.list", { stageId: "otra" }), "22023");
  await k.twice(owner, owner, "leads.return_auto", { id, revision: 3, catalogRevision: 0 });
  await k.twice(owner, owner, "leads.archive", { id, revision: 4 }); assert.equal(await k.step(owner, owner, "leads.archive", { id, revision: 5 }), "40001"); assert.equal(await k.step(owner, owner, "leads.set_stage", { id, revision: 5, catalogRevision: 0, stageId: "won" }), "40001");
  await k.step(owner, owner, "leads.list"); await k.step(owner, owner, "leads.list", { status: "archived" }); await k.twice(owner, owner, "leads.restore", { id, revision: 5 });
  await k.step(owner, owner, "leads.read", { id }); assert.equal(await k.step(owner, owner, "leads.read", { id: uid() }), "P0002");
  // Whose it is.
  const { person: field, member } = await join(k, owner, "member"); await k.step(owner, owner, "leads.assignees");
  await k.twice(owner, owner, "leads.assign", { id, revision: 0, assigneeId: field }); assert.equal(await k.step(owner, owner, "leads.assign", { id, revision: 0, assigneeId: null }), "40001"); assert.equal(await k.step(owner, owner, "leads.assign", { id, revision: 1, assigneeId: uid() }), "22023"); assert.equal(await k.step(owner, owner, "leads.assign", { id: uid(), revision: 0, assigneeId: null }), "P0002");
  await k.step(field, owner, "leads.assign", { id, revision: 1, assigneeId: null }); await k.step(field, owner, "leads.create", lead(two.id));
  await k.step(owner, owner, "team.remove", { memberId: member.id, revision: 1 }); assert.equal(await k.step(owner, owner, "leads.assign", { id, revision: 2, assigneeId: field }), "22023", "whoever left takes nothing"); assert.equal(await k.step(field, owner, "leads.list"), "42501");
  await k.step(owner, owner, "leads.delete", { leadId: id }); assert.equal(await k.step(owner, owner, "leads.read", { id }), "P0002"); await k.step(owner, owner, "leads.delete", { leadId: uid() });
}

/** Long lists and long histories, by pages. */
async function pages(k) {
  const owner = await k.business(), one = client(), l = lead(one.id), id = l.id; await k.step(owner, owner, "clients.save", { mode: "create", revision: 0, row: one }); await k.step(owner, owner, "leads.create", l);
  for (let n = 0; n < 21; n++) { await k.step(owner, owner, "leads.create", lead(one.id, { title: `Trabajo ${n}` })); await k.step(owner, owner, "leads.set_stage", { id, revision: 1 + n, catalogRevision: 0, stageId: n % 2 ? "won" : "connected" }); }
  const h = await k.step(owner, owner, "leads.history", { id }); await k.step(owner, owner, "leads.history", { id, after: h.nextCursor }); assert.equal(await k.step(owner, owner, "leads.history", { id, after: uid() }), "40001");
  const page = await k.step(owner, owner, "leads.list"), next = { after: page.nextCursor, snapshot: page.snapshotToken }; assert.equal((await k.step(owner, owner, "leads.list", next)).items.length, 2);
  await k.step(owner, owner, "leads.archive", { id, revision: 22 }); assert.equal(await k.step(owner, owner, "leads.list", next), "40001", "the list changed meanwhile");
}

async function followups(k) {
  const owner = await k.business(), one = client(), l = lead(one.id), leadId = l.id, day = (n) => new Date(Date.now() - 6 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
  await k.step(owner, owner, "clients.save", { mode: "create", revision: 0, row: one }); await k.step(owner, owner, "leads.create", l);
  await k.step(owner, owner, "followups.read", { leadId }); assert.equal(await k.step(owner, owner, "followups.read", { leadId: uid() }), "P0002"); assert.equal(await k.step(owner, owner, "followups.complete", { leadId, revision: 0 }), "22023"); assert.equal(await k.step(owner, owner, "followups.complete", { leadId, revision: 1 }), "40001");
  const save = { leadId, revision: 0, dueDate: day(-1), note: " Llamar " }; await k.twice(owner, owner, "followups.save", save);
  await all(k, [[{}, "40001"], [{ revision: 1, dueDate: "2027-13-01" }, "22023"], [{ revision: 1, dueDate: 5 }, "22023"], [{ revision: 1, note: "x".repeat(1001) }, "22023"], [{ revision: 1, leadId: uid() }, "42501"], [{ otra: 1 }, "22023"]], "followups.save", save, owner, owner);
  await k.twice(owner, owner, "followups.complete", { leadId, revision: 1 }); assert.equal(await k.step(owner, owner, "followups.complete", { leadId, revision: 2 }), "22023"); await k.step(owner, owner, "followups.upcoming"); await k.twice(owner, owner, "followups.reopen", { leadId, revision: 2 }); await k.step(owner, owner, "followups.save", { ...save, revision: 3, dueDate: null });
  await k.step(owner, owner, "followups.read", { leadId }); await k.step(owner, owner, "followups.history", { leadId }); await k.step(owner, owner, "followups.save", { ...save, revision: 4 });
  for (let n = 0; n < 21; n++) { const more = lead(one.id, { title: `Trabajo ${n}` }); await k.step(owner, owner, "leads.create", more); await k.step(owner, owner, "followups.save", { ...save, leadId: more.id, dueDate: day((n % 3) - 1) }); }
  const page = await k.step(owner, owner, "followups.upcoming"), next = { after: page.nextCursor, snapshot: page.fingerprint }; assert.deepEqual([page.summary.open, page.items.length], [22, 20]); await k.step(owner, owner, "followups.upcoming", next); assert.equal(await k.step(owner, owner, "followups.upcoming", { after: next.after }), "22023");
}
async function converted(k) {
  const owner = await k.business(), one = client(), l = lead(one.id), leadId = l.id, save = { leadId, revision: 0, dueDate: "2027-01-15", note: "" };
  await k.step(owner, owner, "clients.save", { mode: "create", revision: 0, row: one }); await k.step(owner, owner, "leads.create", l); await k.step(owner, owner, "followups.save", save);
  await k.step(owner, owner, "leads.job", { leadId }); const convert = { leadId, leadRevision: 1, workId: uid() };
  await all(k, [[{ leadRevision: 2 }, "40001"], [{ leadRevision: 0 }, "22023"], [{ workId: "x" }, "22023"], [{ leadId: uid() }, "42501"]], "leads.convert", convert, owner, owner);
  await k.twice(owner, owner, "leads.convert", convert); await k.step(owner, owner, "leads.job", { leadId });
  assert.equal(await k.step(owner, owner, "leads.convert", { ...convert, workId: uid() }), "40001", "one opportunity makes one job"); assert.equal(await k.step(owner, owner, "leads.delete", { leadId }), "40001", "one that is a job stays");
  const other = lead(one.id); await k.step(owner, owner, "leads.create", other); assert.equal(await k.step(owner, owner, "leads.convert", { ...convert, leadId: other.id }), "40001", "the job of another");
  // With its client archived it waits.
  await k.step(owner, owner, "clients.save", { mode: "edit", revision: 2, row: { ...one, archived: true } });
  assert.equal(await k.step(owner, owner, "leads.convert", { leadId: other.id, leadRevision: 1, workId: uid() }), "40001"); assert.equal(await k.step(owner, owner, "leads.job", { leadId: other.id }), "40001"); assert.equal(await k.step(owner, owner, "followups.save", { ...save, leadId: other.id }), "40001"); await k.step(owner, owner, "followups.upcoming"); await k.step(owner, owner, "followups.read", { leadId: other.id });
}

part("scenes", () => {
test("clients: the same answers, the same errors and the same rows as the database", () => customers(c));
test("opportunities, from the first note to the archive, the same", () => opportunities(c));
test("long lists and long histories by pages, the same", () => pages(c));
test("follow-ups, the same", () => followups(c));
test("an opportunity that becomes a job, the same", () => converted(c));
test("what only the object can say", async () => {
  const owner = await c.business(), row = client(), key = uid(), of = c.w.of(owner), many = c.call(owner, owner, "clients.save_many", { importing: true, revision: 0, rows: [row] });
  // The database has no key for several at once, and gives another code to a key of another client.
  assert.equal((await of.ask(many)).ok, true); assert.equal((await of.ask(many)).repeated, true);
  assert.equal((await of.ask(c.call(owner, owner, "clients.save", { mode: "create", revision: 1, row: client() }, key))).ok, true); assert.equal((await of.ask(c.call(owner, owner, "clients.save", { mode: "create", revision: 1, row: client() }, key))).code, "22023");
  // The account of whoever had it was deleted: the opportunity is nobody's.
  const l = lead(row.id), person = uid(); await of.ask(c.call(owner, owner, "leads.create", l));
  await of.sqlOf("insert into members(id, person, name, email, role, created_at, updated_at) values(?, ?, 'x', 'x', 'member', 1, 1)", uid(), person); assert.equal((await of.ask(c.call(owner, owner, "leads.assign", { id: l.id, revision: 0, assigneeId: person }))).ok, true);
  await of.accountDeleted({ owner, person }); assert.deepEqual(await of.sqlOf("select person from lead_assignments"), [{ person: null }]);
  // A job that came from an opportunity keeps its client.
  await of.ask(c.call(owner, owner, "leads.convert", { leadId: l.id, leadRevision: 1, workId: uid() })); assert.match(await of.refused("sqlOf", "update jobs set client_id = (select id from clients where id <> ?)", row.id), /keeps its client/);
});
});

const MISTAKES = [
  ["the revision of the workspace is not looked at", customers, ["clients.ts", "if (v !== workspaceRevision(ctx))", "if (false)"]],
  ["creating writes over a client", customers, ["clients.ts", `if ((args.mode === "edit") !== !!clientOf(ctx, row.id))`, "if (false)"]],
  ["bringing a file writes over a client", customers, ["clients.ts", "if (args.importing && ", "if (false && "]],
  ["the search minds the accents", customers, ["clients.ts", `"aeiouun"["áéíóúüñ".indexOf(l)]`, "l"]],
  ["an edit keeps what did not come", customers, ["clients.ts", "trade_name = ?, grouping = ?, address = ?, archived", "trade_name = ?, grouping = ?, address = coalesce(?, address), archived"]],
  ["an archived client takes opportunities", opportunities, ["leads.ts", "(client.archived && clientId !== before?.client_id)", "false"]],
  ["an archived opportunity is edited", opportunities, ["leads.ts", `(l.archived ? refuse("40001", "Restore before editing") : l)`, "l"]],
  ["the revision of the opportunity is not looked at", opportunities, ["leads.ts", "l.revision === args.revision ? l", "l ? l"]],
  ["a page follows although the list changed", pages, ["opportunity.ts", "snapshot !== mark || ", ""]],
  ["somebody from outside takes an opportunity", opportunities, ["leads.ts", "who !== null && who !== ctx.owner", "false"]],
  ["today is the day of Greenwich, six hours early", followups, ["store.ts", "ms - 6 * 3_600_000", "ms + 18 * 3_600_000"]],
  ["an opportunity makes two jobs", converted, ["leads.ts", `if (mapping(ctx, l.id)) refuse(`, `if (false) refuse(`]],
  ["converting does not advance the revision", converted, ["leads.ts", "    advance(ctx);\n", ""]],
];
part("mistakes", () => { for (const [what, scene, change] of MISTAKES) test(`noticed: ${what}`, async () => {
  const k = await comparator({ functions, states, db: c.db, changes: [change] });
  try { await assert.rejects(scene(k), /another answer|other rows/); } finally { await k.stop(); }
}); });
