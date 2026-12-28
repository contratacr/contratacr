// Run: node --test tests/pro-core/comercial.test.mjs
// What a business does with an opportunity, its own or one that arrived: stages, notes, calls, tags, tasks, files, where it came from, and the history of a client. In its
// Durable Object, against the functions of the database (docs/infra/negocio-en-objetos.md).
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { functions, ROUTES, states } from "./_comercial.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { part } from "./_partes.mjs";

const c = await comparator({ functions, states });
await c.db.exec(ROUTES);
after(async () => { await c.stop(); await c.db.close(); });

const DAY = 86_400_000, day = (n) => new Date(Date.now() - DAY / 4 + n * DAY).toISOString().slice(0, 10), at = (n, time) => `${day(n)}T${time}:00-06:00`;
const refuses = async (k, person, owner, command, base, cases) => { for (const [bad, error] of cases) assert.equal(await k.step(person, owner, command, { ...base, ...bad }), error, `${command} ${JSON.stringify(bad)}`); };
const asks = (patch = {}) => ({ id: uid(), service: "Limpieza de tapicería", durationMinutes: 60, locationKind: "agree", locationText: "", note: "", start: null, preferredDay: null, preference: "", ...patch });
const forecast = { projectType: "", expectedStart: null, currency: "CRC", revenueCents: null, budgetCents: null, profitCents: null };
const lead = (clientId, patch = {}) => ({ id: uid(), revision: 0, catalogRevision: 0, clientId, title: "Cambiar el techo", description: "", address: "", sourceLabel: "Feria", forecast, stageMode: "automatic", stageId: null, ...patch });
const SIX = ["new", "followed_up", "connected", "meeting_scheduled", "estimate_sent", "won"];
/** A business with a client, an opportunity of its own and one that arrived. */
async function open(k) {
  const owner = await k.business(), person = await k.account({ name: "Persona Interesada" }), client = { id: uid(), name: "Clienta", email: "", phone: "", notes: "", archived: false }, own = lead(client.id), asked = asks();
  await k.q("insert into pro_appointment_notice_rollout(owner_id,enabled) values($1,true)", [owner]);
  await k.step(owner, owner, "appointments.save_preferences", { enabled: true, revision: 0 }); await k.step(owner, owner, "clients.save", { mode: "create", revision: 0, row: client });
  await k.step(owner, owner, "leads.create", own); await k.step(person, owner, "bookings.create", asked);
  return { owner, person, client, own, asked, both: [{ kind: "manual", id: own.id }, { kind: "request", id: asked.id }] };
}

/** What arrives has a stage that follows by itself, until the business says another one. */
async function arrived(k) {
  const { owner, person, client, own, asked } = await open(k), requestId = asked.id, look = async () => { await k.step(owner, owner, "requests.read", { requestId }); return (await k.step(owner, owner, "leads.list")).items.find((i) => i.id === requestId).request.automaticStageId; };
  assert.equal(await look(), "new"); await k.step(owner, owner, "agenda.open", { revision: 1, start: at(3, "08:00"), end: at(3, "12:00") });
  await k.step(owner, owner, "appointments.propose", { id: requestId, revision: 0, start: at(3, "09:00"), durationMinutes: 60, note: "" }); assert.equal(await look(), "followed_up");
  await k.step(person, owner, "bookings.accept", { id: requestId, revision: 1 }); assert.equal(await look(), "meeting_scheduled"); await k.step(person, owner, "bookings.cancel", { id: requestId, revision: 2, note: "" }); assert.equal(await look(), "connected");
  const move = { requestId, revision: 0, catalogRevision: 0, stageId: "won" };
  await refuses(k, owner, owner, "requests.set_stage", move, [[{ revision: 1 }, "40001"], [{ catalogRevision: 1 }, "40001"], [{ stageId: "otra" }, "40001"], [{ requestId: uid() }, "42501"], [{ revision: "0" }, "22023"], [{ otra: 1 }, "22023"]]);
  await k.twice(owner, owner, "requests.set_stage", move); await k.step(owner, owner, "leads.list", { stageId: "won" }); await k.twice(owner, owner, "requests.return_auto", { requestId, revision: 1, catalogRevision: 0 }); await k.step(owner, owner, "requests.history", { requestId }); assert.equal(await k.step(owner, owner, "requests.read", { requestId: uid() }), "P0002");
  // Put away only for the business.
  await refuses(k, owner, owner, "leads.archive", { kind: "request", id: requestId, revision: 0 }, [[{ revision: 1 }, "40001"], [{ id: uid() }, "42501"]]);
  assert.equal(await k.step(owner, owner, "leads.restore", { kind: "request", id: requestId, revision: 0 }), "40001"); await k.twice(owner, owner, "leads.archive", { kind: "request", id: requestId, revision: 0 }); await k.step(owner, owner, "leads.list"); await k.step(owner, owner, "leads.list", { status: "archived" }); await k.step(person, owner, "bookings.read", { id: requestId });
  await k.twice(owner, owner, "leads.restore", { kind: "request", id: requestId, revision: 1 }); await k.step(owner, owner, "leads.read", { kind: "request", id: requestId }); await k.step(owner, owner, "leads.history", { kind: "request", id: requestId }); assert.equal(await k.step(owner, owner, "leads.read", { kind: "request", id: own.id }), "P0002", "one is not the other");
  await k.twice(owner, owner, "leads.assign", { kind: "request", id: requestId, revision: 0, assigneeId: owner }); await k.step(owner, owner, "leads.list", { q: "TAPICERÍA" }); await k.step(owner, owner, "leads.list", { q: "techo" });
  // Its follow-up, with those of the others.
  const f = { kind: "request", leadId: requestId }, save = { ...f, revision: 0, dueDate: day(-1), note: " Llamar " }; await k.step(owner, owner, "followups.read", f); assert.equal(await k.step(owner, owner, "followups.read", { ...f, leadId: uid() }), "P0002");
  await k.twice(owner, owner, "followups.save", save); await refuses(k, owner, owner, "followups.save", save, [[{}, "40001"], [{ revision: 1, leadId: uid() }, "42501"], [{ revision: 1, dueDate: "2027-02-30" }, "22023"]]); await k.step(owner, owner, "followups.save", { leadId: own.id, revision: 0, dueDate: day(-1), note: "" }); await k.step(owner, owner, "followups.upcoming"); assert.equal((await k.step(owner, owner, "followups.many", { ids: [own.id, requestId, uid()] })).items.length, 1);
  await k.twice(owner, owner, "followups.complete", { ...f, revision: 1 }); assert.equal(await k.step(owner, owner, "followups.complete", { ...f, revision: 2 }), "22023"); await k.twice(owner, owner, "followups.reopen", { ...f, revision: 2 }); await k.step(owner, owner, "followups.read", f);
  // With its client put away, it is not in what comes next; archived, neither.
  await k.step(owner, owner, "clients.save", { mode: "edit", revision: 4, row: { ...client, id: `reservation-${person}`, name: "Persona", archived: true } }); assert.equal((await k.step(owner, owner, "followups.upcoming")).summary.open, 1); await k.step(owner, owner, "leads.archive", { kind: "request", id: requestId, revision: 2 }); await k.step(owner, owner, "followups.upcoming");
}

async function stages(k) {
  const { owner, own, asked } = await open(k), mine = uid(), save = { catalogRevision: 0, stageId: mine, name: " Visita hecha " }; await k.step(owner, owner, "stages.read");
  await refuses(k, owner, owner, "stages.save", save, [[{ catalogRevision: 1 }, "40001"], [{ name: "  " }, "22023"], [{ name: "x".repeat(26) }, "22023"], [{ name: "a\nb" }, "22023"], [{ stageId: "won" }, "22023"], [{ otra: 1 }, "22023"]]);
  await k.twice(owner, owner, "stages.save", save); await k.step(owner, owner, "stages.save", { ...save, catalogRevision: 1, name: "Visita lista" });
  const order = ["new", mine, ...SIX.slice(1)]; await refuses(k, owner, owner, "stages.reorder", { catalogRevision: 2, stageIds: order }, [[{ stageIds: SIX }, "40001"], [{ stageIds: [mine, "won", ...SIX.slice(0, 5)] }, "40001"], [{ stageIds: [...order.slice(1), mine] }, "40001"], [{ stageIds: ["new"] }, "22023"]]); await k.twice(owner, owner, "stages.reorder", { catalogRevision: 2, stageIds: order });
  // Both of them are in it, and it goes away: they move, and their history keeps the name.
  await k.step(owner, owner, "leads.set_stage", { id: own.id, revision: 1, catalogRevision: 3, stageId: mine }); await k.step(owner, owner, "requests.set_stage", { requestId: asked.id, revision: 0, catalogRevision: 3, stageId: mine }); await k.step(owner, owner, "leads.list", { stageId: mine });
  const hide = { catalogRevision: 3, stageId: "connected", hidden: true, reassignToId: mine }; await refuses(k, owner, owner, "stages.show", hide, [[{ stageId: "won" }, "22023"], [{ hidden: false }, "22023"], [{ reassignToId: null }, "40001"], [{ reassignToId: "connected" }, "40001"], [{ stageId: "otra" }, "40001"], [{ hidden: 1 }, "22023"]]);
  await k.twice(owner, owner, "stages.show", hide); assert.equal(await k.step(owner, owner, "leads.set_stage", { id: own.id, revision: 2, catalogRevision: 4, stageId: "connected" }), "40001", "a hidden one is not chosen");
  const retire = { catalogRevision: 4, stageId: mine, reassignToId: "followed_up" }; assert.equal(await k.step(owner, owner, "stages.retire", { ...retire, stageId: "new" }), "22023"); assert.equal((await k.twice(owner, owner, "stages.retire", retire)).reassigned, 2);
  await k.step(owner, owner, "stages.read"); await k.step(owner, owner, "leads.read", { id: own.id }); await k.step(owner, owner, "requests.read", { requestId: asked.id }); assert.equal(await k.step(owner, owner, "stages.save", { ...save, catalogRevision: 5 }), "40001", "what was retired does not come back"); await k.step(owner, owner, "stages.show", { ...hide, catalogRevision: 5, hidden: false, reassignToId: null });
  for (let n = 0; n < 12; n++) await k.step(owner, owner, "stages.save", { catalogRevision: 6 + n, stageId: uid(), name: `Etapa ${n}` }); assert.equal(await k.step(owner, owner, "stages.save", { catalogRevision: 18, stageId: uid(), name: "Otra" }), "40001"); await k.step(owner, owner, "leads.list");
}

async function notes(k) {
  const { owner, both } = await open(k);
  for (const { kind, id: leadId } of both) {
    const f = { kind, leadId }, one = { ...f, id: uid(), entry: "note", outcome: null, body: " Quiere color claro " }; await k.step(owner, owner, "notes.read", f); await k.twice(owner, owner, "notes.add", one); await k.step(owner, owner, "notes.add", { ...f, id: uid(), entry: "call", outcome: "call_later", body: "" });
    await refuses(k, owner, owner, "notes.add", { ...one, id: uid() }, [[{ body: " " }, "22023"], [{ body: "x".repeat(2001) }, "22023"], [{ entry: "call" }, "22023"], [{ entry: "call", outcome: "otra" }, "22023"], [{ outcome: "no_answer" }, "22023"], [{ entry: "x" }, "22023"], [{ leadId: uid() }, "P0002"], [{ kind: "otra" }, "22023"], [{ id: one.id }, "23505"]]);
    const edit = { ...f, id: one.id, revision: 1, body: "Quiere color oscuro" }; await k.twice(owner, owner, "notes.edit", edit); await refuses(k, owner, owner, "notes.edit", { ...edit, revision: 2 }, [[{ revision: 1 }, "40001"], [{ body: "" }, "22023"], [{ id: uid() }, "P0002"]]);
    await k.twice(owner, owner, "notes.remove", { ...f, id: one.id, revision: 2 }); assert.equal(await k.step(owner, owner, "notes.edit", { ...edit, revision: 3 }), "40001"); assert.equal(await k.step(owner, owner, "notes.read", { ...f, leadId: uid() }), "P0002");
    await k.step(owner, owner, "tags.add", { ...f, tag: "  Muy   urgente " }); assert.equal((await k.step(owner, owner, "tags.add", { ...f, tag: "MUY URGENTE" })).tags.length, 1); await refuses(k, owner, owner, "tags.add", f, [[{ tag: " " }, "22023"], [{ tag: "x".repeat(41) }, "22023"], [{ tag: 1 }, "22023"]]);
    for (let n = 0; n < 19; n++) await k.step(owner, owner, "tags.add", { ...f, tag: `e${n}` }); assert.equal(await k.step(owner, owner, "tags.add", { ...f, tag: "otra" }), "54000"); await k.step(owner, owner, "tags.remove", { ...f, tag: "muy urgente" }); await k.step(owner, owner, "tags.remove", { ...f, tag: "no hay" });
    const task = { ...f, id: uid(), title: "Medir la sala", dueDate: day(1) }; await k.step(owner, owner, "tasks.read", f); await k.step(owner, owner, "tasks.add", task); await k.step(owner, owner, "tasks.add", task); assert.equal(await k.step(owner, owner, "tasks.add", { ...task, title: "Otra" }), "22023"); await k.step(owner, owner, "tasks.add", { ...task, id: uid(), dueDate: null });
    await k.step(owner, owner, "tasks.done", { ...f, id: task.id, revision: 1, done: true }); assert.equal(await k.step(owner, owner, "tasks.done", { ...f, id: task.id, revision: 1, done: false }), "40001"); await k.step(owner, owner, "tasks.edit", { ...f, id: task.id, revision: 2, title: "Medir todo", dueDate: null }); assert.equal(await k.step(owner, owner, "tasks.remove", { ...f, id: uid(), revision: 1 }), "P0002"); await k.step(owner, owner, "tasks.remove", { ...f, id: task.id, revision: 3 });
    const file = { ...f, id: uid(), purpose: "plan", name: "Plano.pdf", mimeType: "application/pdf", sizeBytes: 1200, sha256: "a".repeat(64) }; await k.step(owner, owner, "leadfiles.add", file); await k.step(owner, owner, "leadfiles.add", file); await k.step(owner, owner, "leadfiles.add", { ...file, id: uid(), purpose: "file" }); await k.step(owner, owner, "leadfiles.list", f); await k.step(owner, owner, "leadfiles.remove", { ...f, id: file.id });
  }
  // Deleted for good: nothing of it is left on either side.
  await k.step(owner, owner, "leads.delete", { leadId: both[0].id });
}

async function origins(k) {
  const { owner, person, client, both } = await open(k), mine = uid(), make = { channelId: mine, name: " Volantes ", revision: 0 }; await k.step(owner, owner, "origins.channels");
  await refuses(k, owner, owner, "origins.create_channel", make, [[{ revision: 1 }, "40001"], [{ channelId: "direct" }, "40001"], [{ channelId: "otra" }, "22023"], [{ name: " " }, "22023"], [{ name: "x".repeat(81) }, "22023"], [{ name: "REDES sociales" }, "40001"], [{ name: "Website" }, "40001"]]);
  await k.twice(owner, owner, "origins.create_channel", make); await k.twice(owner, owner, "origins.rename_channel", { channelId: "social", name: "Instagram", revision: 0 }); await k.step(owner, owner, "origins.create_channel", { ...make, channelId: uid(), name: "Redes sociales" }); await k.twice(owner, owner, "origins.archive_channel", { channelId: "other", revision: 0 });
  assert.equal(await k.step(owner, owner, "origins.rename_channel", { channelId: "other", name: "Varios", revision: 1 }), "40001"); assert.equal(await k.step(owner, owner, "origins.restore_channel", { channelId: "direct", revision: 0 }), "22023"); for (const args of [{ status: "archived" }, { q: "contacto" }, { q: "insta" }]) await k.step(owner, owner, "origins.channels", args);
  for (const l of both) {
    await k.step(owner, owner, "origins.read", l); const put = { ...l, revision: 0, channelId: mine, channelRevision: 1 }; await refuses(k, owner, owner, "origins.assign", put, [[{ revision: 1 }, "40001"], [{ channelRevision: 0 }, "40001"], [{ channelId: "other" }, "40001"], [{ channelId: "x" }, "22023"], [{ id: uid() }, "P0002"]]);
    await k.twice(owner, owner, "origins.assign", put); await k.step(owner, owner, "origins.assign", { ...put, revision: 1, channelId: "referral", channelRevision: 0 }); await k.twice(owner, owner, "origins.clear", { ...l, revision: 2 }); await k.step(owner, owner, "origins.assign", { ...put, revision: 3 }); await k.step(owner, owner, "origins.read", l); await k.step(owner, owner, "origins.history", l);
  }
  await k.step(owner, owner, "origins.many", { refs: both }); assert.equal(await k.step(owner, owner, "origins.many", { refs: [both[0], both[0]] }), "22023"); for (const args of [{}, { channelId: mine }, { channelId: "unspecified" }, { channelId: mine, stageId: "new", q: "techo" }]) await k.step(owner, owner, "origins.list", args); assert.equal(await k.step(owner, owner, "origins.list", { channelId: "otra" }), "22023");
  for (const channelId of [mine, "direct", "otra"]) await k.step(owner, owner, "origins.channel", { channelId }); assert.deepEqual(await k.step(owner, owner, "origins.metrics", { from: day(1) }), await k.step(owner, owner, "progress.metrics", { from: day(1) }));
  for (const args of [{}, { from: day(-1), to: day(0) }, { to: day(-1) }, { stageId: "new", q: "techo" }, { status: "archived" }]) for (const name of ["origins.metrics", "progress.metrics", ...(args.from || args.to ? [] : ["progress.list"])]) await k.step(owner, owner, name, args);
  for (const args of [{ from: day(1), to: day(0) }, { from: "1899-01-01" }, { stageId: "otra" }, { after: "direct" }]) assert.equal(await k.step(owner, owner, "origins.metrics", args), "22023"); assert.equal(await k.step(owner, owner, "origins.metrics", { after: "direct", snapshot: "0".repeat(32) }), "40001");
  // The two at once, or neither.
  const both2 = (patch = {}) => ({ lead: lead(client.id), channel: { id: mine, revision: 1 }, ...patch }), good = both2(); await k.twice(owner, owner, "origins.create_lead", good); await k.step(owner, owner, "origins.create_lead", both2({ channel: null }));
  await refuses(k, owner, owner, "origins.create_lead", both2(), [[{ channel: { id: mine, revision: 9 } }, "40001"], [{ lead: good.lead }, "40001"], [{ lead: lead(uid()) }, "40001"], [{ channel: 3 }, "22023"]]);
  // What was put away is not written.
  await k.step(owner, owner, "leads.archive", { ...both[1], revision: 0 }); assert.equal(await k.step(owner, owner, "origins.clear", { ...both[1], revision: 4 }), "40001"); await k.step(owner, owner, "origins.list", { status: "archived" }); void person;
}

/** What was done for a client, by pages. */
async function client(k) {
  const { owner, client: one } = await open(k), id = one.id; await k.step(owner, owner, "clients.history", { id });
  for (let n = 0; n < 22; n++) await k.step(owner, owner, "agenda.save", { revision: 1 + n, work: { id: uid(), client: one.name, clientId: id, service: `Trabajo ${n}`, stage: n % 3 ? "scheduled" : "new", start: n % 3 ? at(n + 1, "09:00") : "", end: n % 3 ? at(n + 1, "10:00") : "", cancelled: n % 5 === 0 } });
  const page = await k.step(owner, owner, "clients.history", { id }); assert.equal(page.items.length, 20); assert.equal((await k.step(owner, owner, "clients.history", { id, after: page.nextCursor })).items.length, 2);
}

part("scenes", () => {
  test("what arrives from the site: its stage, its follow-up and whose it is, the same as the database", () => arrived(c));
  test("stages of its own, hidden and retired, the same", () => stages(c));
  test("notes, calls, tags, tasks and files, the same", () => notes(c));
  test("where they come from, the same", () => origins(c));
  test("the history of a client, the same", () => client(c));
  test("what only the object can say", async () => {
    const { owner, person, asked, own } = await open(c), of = c.w.of(owner), ask = (command, args, who = owner, id) => of.ask(c.call(who, owner, command, args, id)), f = { kind: "request", leadId: asked.id };
    // The bytes are outside: whoever is there learns which ones to delete, also when what they hang from goes away.
    const file = { id: uid(), purpose: "file", name: "Foto.jpg", mimeType: "image/jpeg", sizeBytes: 5, sha256: "b".repeat(64) }, gone = async () => (await of.sqlOf("select key from outbox where topic = 'file'")).map((r) => r.key), path = (l, id) => `${owner}/${l}/${id}`;
    await ask("leadfiles.add", { ...f, ...file }); assert.equal((await ask("leadfiles.read", { fileId: file.id })).value.objectPath, path(asked.id, file.id)); assert.equal((await ask("leadfiles.read", { fileId: uid() })).code, "P0002"); for (const bad of [{ sizeBytes: 0 }, { sizeBytes: 20_971_521 }, { sha256: "x" }, { purpose: "otra" }, { name: " " }]) assert.equal((await ask("leadfiles.add", { ...f, ...file, id: uid(), ...bad })).code, "22023");
    await ask("leadfiles.remove", { ...f, id: file.id }); assert.deepEqual(await gone(), [path(asked.id, file.id)]);
    const [two, three] = [uid(), uid()]; await ask("leadfiles.add", { kind: "manual", leadId: own.id, ...file, id: two }); await ask("leadfiles.add", { ...f, ...file, id: three }); await ask("notes.add", { ...f, id: uid(), entry: "note", outcome: null, body: "Nota" }); await ask("leads.delete", { leadId: own.id }); assert.deepEqual((await gone()).at(-1), path(own.id, two));
    await of.accountDeleted({ owner, person }); assert.deepEqual((await gone()).at(-1), path(asked.id, three)); for (const t of ["lead_notes", "files", "requests"]) assert.equal((await of.sqlOf(`select count(*) n from ${t}`))[0].n, 0, t);
    // The answer of a change by its key: only for whoever made it, and only while they may still do that.
    const m = await c.account({ name: "Persona del equipo", email: "eq@example.test" }), member = uid(), key = uid(); await of.sqlOf("insert into members(id, person, name, email, role, created_at, updated_at) values(?, ?, 'x', 'x', 'manager', 1, 1)", member, m);
    const made = await ask("stages.save", { catalogRevision: 0, stageId: uid(), name: "Etapa" }, m, key), read = await ask("receipts.read", { id: key }, m); assert.equal(made.ok, true); assert.deepEqual(read.value.result, made.value); assert.equal(read.value.command, "stages.save"); assert.equal(read.value.args.name, "Etapa");
    assert.equal((await ask("receipts.read", { id: key })).code, "P0002", "nor its owner"); assert.equal((await ask("receipts.read", { id: uid() }, m)).code, "P0002"); assert.equal((await ask("receipts.read", { id: "x" }, m)).code, "22023");
    await ask("team.set_role", { memberId: member, revision: 1, role: "read_only" }); assert.equal((await ask("receipts.read", { id: key }, m)).code, "42501"); await ask("team.remove", { memberId: member, revision: 2 }); assert.equal((await ask("receipts.read", { id: key }, m)).code, "42501");
    // Without a public profile there is no commercial side.
    const blind = c.call(owner, owner, "leads.list"); blind.session.owner.professional = null; assert.equal((await of.ask(blind)).code, "42501");
  });
});

const MISTAKES = [
  ["what was only proposed counts as agreed", arrived, ["opportunity.ts", `(r.status === "confirmed" || r.status === "completed")`, `r.status !== "cancelled"`]],
  ["whoever asked is not heard", arrived, ["opportunity.ts", `return { stageId: "connected"`, `return { stageId: "followed_up"`]],
  ["what was put away is still in the list", arrived, ["opportunity.ts", `where coalesce(s.archived, 0) = ?", away`, `where ? in (0, 1)", away`]],
  ["a client that was put away is still to be called", arrived, ["leads.ts", "and coalesce(c.archived, 0) = 0", ""]],
  ["the catalogue of stages is not looked at", stages, ["opportunity.ts", "if (v !== stagesRevision(ctx)) refuse(", "if (false) refuse("]],
  ["a retired stage loses its opportunities", stages, ["pipeline.ts", `store.run("update leads set stage_id = ?, revision = revision + 1, updated_at = ? where stage_id = ?", to, now, s.id);`, ""]],
  ["a hidden stage is chosen", stages, ["opportunity.ts", "s.id === v && !s.hidden", "s.id === v"]],
  ["the name of then is lost", stages, ["pipeline.ts", "called = names(ctx, s.id, to)", "called = names(ctx, null, null)"]],
  ["the six change places", stages, ["pipeline.ts", "ids.filter((i) => STAGES.includes(i)).join() !== STAGES.join() || ", ""]],
  ["a note of another version is written over", notes, ["leadwork.ts", "n.removed || n.revision !== args.revision", "n.removed"]],
  ["two tags that are one", notes, ["leadwork.ts", "key: tag.toLowerCase()", "key: tag"]],
  ["a task of another version is written over", notes, ["leadwork.ts", "t: t.revision === a.args.revision ? t :", "t: t ? t :"]],
  ["what was deleted leaves its notes", notes, ["opportunity.ts", `"lead_notes", "lead_tags"`, `"lead_tags"`]],
  ["two channels with one name", origins, ["origins.ts", ".some((a) => ours.includes(a))", ".some((a) => a === ours[1])"]],
  ["an archived channel is chosen", origins, ["origins.ts", "!c || c.archived ||", "!c ||"]],
  ["what was put away changes its origin", origins, ["origins.ts", "!before.canWrite || ", ""]],
  ["the second page of a client repeats", client, ["leadwork.ts", "h.key > (a.key as string)", "h.key >= (a.key as string)"]],
];
part("mistakes", () => {
  for (const [what, scene, change] of MISTAKES) test(`noticed: ${what}`, async () => {
    const k = await comparator({ functions, states, db: c.db, changes: [change] });
    try { await assert.rejects(scene(k), /another answer|other rows/); } finally { await k.stop(); }
  });
});
