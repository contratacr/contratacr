// Run: node --test tests/pro-core/cotizaciones.test.mjs
// The quotes of a business: what it writes, what it shares, who answers and the job that comes out of it, in its Durable Object against the functions of the database
// (docs/infra/negocio-en-objetos.md).
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { whoMay } from "./_abrir.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { functions, ROUTES, states } from "./_cotizaciones.mjs";
import { part } from "./_partes.mjs";

const c = await comparator({ functions, states });
await c.db.exec(ROUTES);
after(async () => { await c.stop(); await c.db.close(); });

const DAY = 86_400_000, day = (n) => new Date(Date.now() - DAY / 4 + n * DAY).toISOString().slice(0, 10), at = (n, time) => `${day(n)}T${time}:00-06:00`;
const refuses = async (go, command, base, cases) => { for (const [bad, error] of cases) assert.equal(await go(command, { ...base, ...bad }), error, `${command} ${JSON.stringify(bad)}`); };
const client = (name = "Clienta Prueba", patch = {}) => ({ id: uid(), name, email: "", phone: "8888-0000", notes: "", archived: false, ...patch });
const issuer = { issuerName: "Negocio de Prueba", issuerIdType: "company", issuerId: "3101000000", issuerEmail: "ventas@example.test", issuerPhone: "2222-0000", issuerAddress: "Atenas", issuerActivity: "4330.0" };
const line = (patch = {}) => ({ id: uid(), description: "Pintura", unit: "m²", qtyMilli: 12_345, unitPriceCents: 3333, discountBps: 555, taxBps: 1300, catalogProductId: null, ...patch });
const FORECAST = { projectType: "", expectedStart: null, currency: "CRC", revenueCents: null, budgetCents: null, profitCents: null };
/** A business with two clients that says who it is. */
async function open(k) {
  const owner = await k.business(), one = client(), two = client("Otra Clienta", { identification: "101110111", tradeName: "Techos", address: "Atenas" }), go = (command, args = {}, id) => k.step(owner, owner, command, args, id), again = (command, args) => k.twice(owner, owner, command, args);
  await go("clients.save", { mode: "create", revision: 0, row: one }); await go("clients.save", { mode: "create", revision: 1, row: two }); await go("issuer.save", { revision: 0, issuer });
  let revision = 2; const core = () => revision++;
  /** One that is saved, for one of them or for where it comes from. */
  async function quote(patch = {}, from = { clientId: one.id }) {
    const s = await go("quotes.context", from), args = { estimateId: uid(), revision: 0, clientId: s.client.id, clientFingerprint: s.clientFingerprint, source: s.source, issuer: s.issuer, title: s.title || "Pintar la sala", notes: "Dos manos", currency: "CRC", validUntil: null, refreshClient: false, lines: [line()], ...patch };
    const { estimate } = await go("quotes.save", args); return { args, estimate, id: args.estimateId };
  }
  const job = async (id, who = one, patch = {}) => { await go("agenda.save", { revision: core(), work: { id, client: who.name, clientId: who.id, service: "Pintar la sala", stage: "new", start: "", end: "", cancelled: false, ...patch } }); return id; };
  const share = async (q, revision = 1) => { const { code, publicationId } = await go("quotes.share", { estimateId: q.id, estimateRevision: revision, email: null }); return { code, publicationId, page: () => k.step(null, owner, "quotes.page", { code }), answer: async (action, name = null, seen) => k.step(null, owner, "quotes.link_answer", { code, action, name, seen: seen ?? (await k.step(null, owner, "quotes.page", { code })).quote.seen }) }; };
  return { k, owner, one, two, go, again, quote, job, share, core, no: (command, base, cases) => refuses(go, command, base, cases) };
}
const about = ({ publication: p }) => ({ publicationId: p.publicationId, revision: p.revision, contentHash: p.contentHash });

async function writing(k) {
  const { one, two, go, again, quote, job, no } = await open(k), lead = uid();
  await go("issuer.read"); await no("issuer.save", { revision: 1, issuer }, [[{ revision: 0 }, "40001"]]); await go("issuer.save", { revision: 1, issuer: { ...issuer, issuerPhone: "" } });
  await no("quotes.context", {}, [[{ clientId: uid() }, "40001"], [{ sourceKind: "work", sourceId: uid() }, "40001"], [{ sourceKind: "manual", sourceId: uid() }, "40001"], [{ sourceKind: "otro", sourceId: "x" }, "22023"]]);
  // Money: half a cent goes up, line by line, and what is off is taken before the tax.
  const lines = [line({ qtyMilli: 1500, unitPriceCents: 333, discountBps: 0, taxBps: 1300, group: "Sala" }), line({ qtyMilli: 1, unitPriceCents: 500 }), line({ discountBps: 10_000 }), line({ qtyMilli: 100_000_000, unitPriceCents: 10_000_000, unitCostCents: 77_777 }), line({ unitPriceCents: 0, unit: "" })];
  const a = await quote({ lines, title: " Pintar todo ", validUntil: day(9) }), base = { ...a.args, revision: 1 }; assert.equal(a.estimate.title, "Pintar todo");
  await no("quotes.save", base, [
    [{ revision: 0 }, "40001"], [{ revision: 2 }, "40001"], [{ lines: [] }, "22023"], [{ lines: Array.from({ length: 101 }, () => line()) }, "22023"], [{ lines: [lines[0], lines[0]] }, "22023"], [{ title: " " }, "22023"], [{ title: "x".repeat(161) }, "22023"], [{ notes: "x".repeat(2001) }, "22023"], [{ currency: "EUR" }, "22023"], [{ validUntil: "2026-02-30" }, "22023"], [{ validUntil: "1899-12-31" }, "22023"],
    [{ issuer: { ...issuer, issuerName: " " } }, "22023"], [{ issuer: { ...issuer, issuerIdType: "otro" } }, "22023"], [{ issuer: { ...issuer, otra: "" } }, "22023"], [{ clientFingerprint: "0".repeat(32) }, "40001"], [{ clientFingerprint: "x" }, "22023"], [{ source: { kind: "work", id: "x", fingerprint: "0".repeat(32) } }, "22023"], [{ source: { kind: "otro" } }, "22023"], [{ refreshClient: "no" }, "22023"], [{ clientId: uid() }, "40001"], [{ otra: 1 }, "22023"],
    ...[{ qtyMilli: 0 }, { qtyMilli: 1.5 }, { qtyMilli: 100_000_001 }, { unitPriceCents: -1 }, { unitPriceCents: 10_000_000_001 }, { discountBps: 10_001 }, { taxBps: -1 }, { taxBps: "1300" }, { description: " " }, { description: "x".repeat(2001) }, { unit: "x".repeat(31) }, { group: " Sala" }, { group: "" }, { unitCostCents: -1 }, { catalogProductId: 1 }, { id: "x" }, { otra: 1 }].map((bad) => [{ lines: [line(bad)] }, "22023"]),
    [{ lines: Array.from({ length: 10 }, () => line({ qtyMilli: 100_000_000, unitPriceCents: 10_000_000_000 })) }, "22023"],
  ]);
  // The client as it was then stays, until the business asks for the one of now.
  await go("clients.save", { mode: "edit", revision: 2, row: { ...one, name: "Clienta Renombrada" } }); await go("quotes.save", { ...base, title: "Otra vez", lines: [lines[1], lines[0]] });
  const now = await go("quotes.context", { clientId: one.id }); await no("quotes.save", { ...base, revision: 2, refreshClient: true }, [[{}, "40001"]]); await go("quotes.save", { ...base, revision: 2, refreshClient: true, clientFingerprint: now.clientFingerprint });
  const other = await go("quotes.context", { clientId: two.id }); await again("quotes.save", { ...base, revision: 3, clientId: two.id, clientFingerprint: other.clientFingerprint });
  // From an opportunity, and from a job: neither its origin nor its client changes.
  await go("leads.create", { id: lead, revision: 0, catalogRevision: 0, clientId: two.id, title: "Cambiar el techo", description: "", address: "", sourceLabel: "", forecast: FORECAST, stageMode: "automatic", stageId: null });
  await go("agenda.save", { revision: 3, work: { id: "trabajo-1", client: one.name, clientId: one.id, service: "Pintar la sala", stage: "new", start: "", end: "", cancelled: false } });
  const ofLead = await quote({}, { sourceKind: "manual", sourceId: lead }), ofJob = await quote({ currency: "USD" }, { sourceKind: "work", sourceId: "trabajo-1" }); assert.equal(ofLead.estimate.title, "Cambiar el techo"); void job;
  await no("quotes.save", { ...ofJob.args, revision: 1 }, [[{ clientId: two.id }, "22023"], [{ source: null }, "22023"], [{ source: ofLead.args.source }, "22023"]]); await go("quotes.save", { ...ofJob.args, revision: 1 }); await no("quotes.save", { ...ofLead.args, estimateId: uid() }, [[{ source: { ...ofLead.args.source, revision: 9 } }, "40001"], [{ clientId: one.id }, "40001"]]);
  // Copies, and what is put away.
  const copy = uid(); await again("quotes.duplicate", { estimateId: a.id, revision: 4, targetEstimateId: copy }); await no("quotes.duplicate", { estimateId: a.id, revision: 4, targetEstimateId: copy }, [[{}, "40001"], [{ targetEstimateId: "x" }, "22023"], [{ estimateId: uid(), revision: 0, targetEstimateId: uid() }, "40001"]]);
  await again("quotes.archive", { estimateId: a.id, revision: 4 }); await no("quotes.archive", { estimateId: a.id, revision: 5 }, [[{}, "40001"], [{ revision: 4 }, "40001"]]); assert.equal(await go("quotes.save", { ...base, revision: 5, clientId: two.id, clientFingerprint: other.clientFingerprint }), "40001"); await go("quotes.list", { status: "archived" }); await go("quotes.sales", { status: "archived" }); await go("quotes.sales"); await go("quotes.restore", { estimateId: a.id, revision: 5 }); assert.equal(await go("quotes.restore", { estimateId: a.id, revision: 6 }), "40001");
  await go("quotes.read", { estimateId: a.id }); await go("quotes.read", { estimateId: copy }); assert.equal(await go("quotes.read", { estimateId: uid() }), "P0002"); assert.equal(await go("quotes.read", { estimateId: a.id, after: uid() }), "40001");
  for (const args of [{ q: "TECHO" }, { clientId: two.id }, { currency: "USD" }, { status: "all" }, { sourceKind: "manual", sourceId: lead }, { sourceKind: "work", sourceId: "trabajo-1" }]) await go("quotes.list", args); await no("quotes.list", {}, [[{ status: "x" }, "22023"], [{ currency: "EUR" }, "22023"], [{ sourceKind: "work" }, "22023"], [{ q: "x".repeat(101) }, "22023"], [{ after: uid() }, "40001"]]);
  for (let n = 0; n < 20; n++) await quote({ title: `Número ${n}` }); const page = await go("quotes.list"); assert.equal(page.items.length, 20); assert.equal((await go("quotes.list", { after: page.nextCursor })).items.length, 4);
  const sales = await go("quotes.sales"); assert.equal(sales.items.length, 20); assert.equal((await go("quotes.sales", { after: sales.nextCursor })).items.length, 4); for (const args of [{ q: "número 1" }, { clientId: one.id }, { status: "draft" }, { status: "sent" }]) await go("quotes.sales", args); await no("quotes.sales", {}, [[{ status: "x" }, "22023"], [{ after: { at: "x" } }, "22023"], [{ after: { at: "x", key: "x" } }, "40001"]]);
  for (let n = 6; n < 28; n++) await go("quotes.save", { ...base, revision: n, clientId: two.id, clientFingerprint: other.clientFingerprint }); const past = await go("quotes.read", { estimateId: a.id }); assert.equal(past.history.length, 20); await go("quotes.read", { estimateId: a.id, after: past.nextCursor });
}

async function linking(k) {
  const { owner, two, go, quote, share, no } = await open(k), a = await quote({ lines: [line({ unitCostCents: 99, catalogProductId: null, group: "Sala" })] }), e = { estimateId: a.id }, name = "Persona Interesada";
  await go("quotes.sharing", e); assert.equal(await go("quotes.sharing", { estimateId: uid() }), "P0002"); await no("quotes.share", { ...e, estimateRevision: 1, email: null }, [[{ estimateRevision: 2 }, "40001"], [{ estimateId: uid() }, "P0002"], [{ email: "x" }, "22023"]]);
  const s = await share(a); assert.equal((await go("quotes.share", { ...e, estimateRevision: 1, email: " Persona@Example.test " })).code, s.code, "what is saved has one link"); await go("quotes.version", { publicationId: s.publicationId }); await go("quotes.sales", { status: "sent" });
  const { quote: seen } = await s.page(); assert.deepEqual(Object.keys(seen.content.lines[0]).includes("unitCostCents"), false); assert.equal((await k.step(null, owner, "quotes.page", { code: "x".repeat(20) })).here, false);
  // Whoever answers says who they are, saw what they answer, and answers once.
  for (const bad of [null, "", " a ", "\u0001\u0002", "x".repeat(121)]) assert.equal((await s.answer("accept", bad)).reason, "name"); assert.equal((await s.answer("accept", name, "1.x")).reason, "changed"); assert.equal((await s.answer("otra", name)).reason, "not_found"); assert.equal((await k.step(null, owner, "quotes.link_answer", { code: "x".repeat(20), action: "accept", name, seen: "x" })).reason, "not_found");
  assert.equal((await s.answer("accept", "  Persona \n  Interesada ")).repeated, false); assert.equal((await s.answer("accept", name)).repeated, true); assert.equal((await s.answer("decline")).reason, "answered"); await s.page(); await go("quotes.version", { publicationId: s.publicationId }); await go("quotes.version_history", { publicationId: s.publicationId }); await go("quotes.sharing", e); await go("quotes.sales", { status: "accepted" });
  // What was accepted is not shared again; the draft goes on.
  await go("quotes.save", { ...a.args, revision: 1, title: "Otra cosa" }); assert.equal(await go("quotes.share", { ...e, estimateRevision: 2, email: null }), "40001"); await go("quotes.version", { publicationId: s.publicationId });
  // Another version takes the place of the one that was waiting.
  const b = await quote({ title: "Segunda" }, { clientId: two.id }), first = await share(b); await go("quotes.save", { ...b.args, revision: 1, title: "Segunda, mejor" }); await go("quotes.sales"); const second = await share(b, 2); assert.notEqual(second.code, first.code); assert.equal((await first.answer("accept", name)).reason, "changed"); await first.page(); await go("quotes.version_history", { publicationId: first.publicationId });
  assert.equal((await second.answer("decline")).ok, true); assert.equal((await second.answer("decline")).repeated, true); await go("quotes.sales", { status: "declined" }); const third = await share(b, 2); const v = await go("quotes.version", { publicationId: third.publicationId });
  await no("quotes.withdraw", about(v), [[{ revision: 9 }, "40001"], [{ contentHash: "0".repeat(64) }, "40001"], [{ publicationId: uid() }, "P0002"]]); await go("quotes.withdraw", about(v)); assert.equal(await go("quotes.withdraw", { ...about(v), revision: 2 }), "40001"); assert.equal((await third.answer("accept", name)).reason, "withdrawn"); await go("quotes.sales", { status: "withdrawn" });
  const old = await share(await quote({ validUntil: day(-1) })); assert.equal((await old.answer("accept", name)).reason, "expired"); const last = await share(await quote({ validUntil: day(0) })); assert.equal((await last.answer("accept", name)).ok, true, "until the end of its last day");
  await go("quotes.versions"); await go("quotes.versions", { estimateId: b.id }); assert.equal(await go("quotes.versions", { after: uid() }), "40001");
  // A business that was suspended gives nothing to answer.
  const closed = await share(await quote()), page = await closed.page(); await k.account({ id: owner, banned: true }); assert.equal((await closed.page()).quote.open, false); assert.equal((await closed.answer("accept", name, page.quote.seen)).reason, "unavailable"); await k.account({ id: owner, banned: false });
}

async function said(k) {
  const { go, quote, share, job } = await open(k), a = await quote(), s = await share(a), p = { publicationId: s.publicationId };
  assert.equal((await go("quotes.answer", { publicationId: uid() })).reason, "not_found"); await go("quotes.undo", p); assert.equal((await go("quotes.answer", { ...p, method: "whatsapp" })).repeated, false); assert.equal((await go("quotes.answer", { ...p, method: "phone" })).repeated, true); await go("quotes.version", p); assert.equal((await s.answer("decline")).reason, "answered"); await s.page();
  // Taken back, its link is good again; with a job, it is not taken back.
  assert.equal((await go("quotes.undo", p)).repeated, false); await go("quotes.version", p); await s.page(); await go("quotes.answer", p); const v = await go("quotes.version", p), ctx = await go("quotes.job_context", p); assert.equal(ctx.canCreate, true); await job("trabajo-1"); const [one] = (await go("quotes.job_candidates", p)).items; await go("quotes.to_job", { publicationId: s.publicationId, publicationRevision: v.publication.revision, contentHash: v.publication.contentHash, target: { kind: "existing", workId: "trabajo-1", fingerprint: one.fingerprint } }); assert.equal((await go("quotes.undo", p)).reason, "in_use");
  const other = await share(await quote()); await other.answer("accept", "Persona Interesada"); assert.equal((await go("quotes.undo", { publicationId: other.publicationId })).reason, "answered"); assert.equal((await go("quotes.answer", { publicationId: other.publicationId })).reason, "answered"); const gone = await share(await quote()); await go("quotes.withdraw", about(await go("quotes.version", { publicationId: gone.publicationId }))); assert.equal((await go("quotes.answer", { publicationId: gone.publicationId })).reason, "answered");
}

/** Somebody with an account who agreed on a job with the business. */
async function agreed(k) {
  const all = await open(k), { owner, go } = all, person = await k.account({ name: "Persona Interesada", email: `p${uid()}@example.test` }), asked = uid(); await k.q("insert into pro_appointment_notice_rollout(owner_id,enabled) values($1,true)", [owner]);
  await go("appointments.save_preferences", { enabled: true, revision: 0 }); await go("agenda.open", { revision: all.core(), start: at(5, "08:00"), end: at(5, "12:00") });
  await k.step(person, owner, "bookings.create", { id: asked, service: "Limpieza", durationMinutes: 60, locationKind: "agree", locationText: "", note: "", start: at(5, "09:00"), preferredDay: null, preference: "" }); const { workId: job } = await go("appointments.confirm", { id: asked, revision: 0 }); all.core();
  return { ...all, person, asked, booked: job, theirs: (command, args, who = person, id) => k.step(who, owner, command, args, id), to: { kind: "linked", requestId: asked, recipientId: person }, from: { clientId: `reservation-${person}` } };
}
async function given(k) {
  const { owner, person, asked, booked, go, again, quote, theirs, to, from, one, no } = await agreed(k), a = await quote({ title: "Limpieza a fondo" }, from), other = await k.account({ name: "Otra persona" }), id = uid(), give = { estimateId: a.id, estimateRevision: 1, publicationId: id, recipient: to };
  assert.deepEqual((await go("quotes.recipients", { estimateId: a.id })).items, [{ requestId: asked, recipientId: person, name: "Persona Interesada" }]); assert.equal(await go("quotes.recipients", { estimateId: a.id, after: uid() }), "40001"); const without = await quote({}, { clientId: one.id }); assert.deepEqual((await go("quotes.recipients", { estimateId: without.id })).items, []);
  await no("quotes.publish", give, [[{ recipient: { ...to, recipientId: other } }, "40001"], [{ recipient: { ...to, requestId: uid() } }, "40001"], [{ recipient: { kind: "existing", recipientId: person } }, "40001"], [{ recipient: { kind: "otro" } }, "22023"], [{ estimateRevision: 2 }, "40001"], [{ estimateId: uid() }, "42501"], [{ estimateId: without.id }, "40001"]]);
  assert.equal(await theirs("received.read", { publicationId: id }), "P0002"); await again("quotes.publish", give); assert.equal(await go("quotes.publish", give), "40001"); await go("quotes.sharing", { estimateId: a.id }); await go("quotes.version", { publicationId: id }); assert.equal((await go("quotes.answer", { publicationId: id })).reason, "account");
  let v = await theirs("received.read", { publicationId: id }); assert.equal(v.publication.estimateId, null); assert.equal(v.canRespond, true); assert.equal((await theirs("received.list", {})).items.length, 1); assert.deepEqual((await theirs("received.list", {}, other)).items, []); assert.equal(await theirs("received.read", { publicationId: id }, other), "42501"); assert.equal(await theirs("received.accept", about(v), other), "42501"); assert.equal(await theirs("received.history", { publicationId: id }, other), "42501");
  // What the client asks to change, and what the business says.
  assert.equal(await go("quotes.respond_changes", { ...about(v), note: "No" }), "42501"); for (const note of ["", " ", "x".repeat(1001)]) assert.equal(await theirs("received.request_changes", { ...about(v), note }), "22023"); await theirs("received.request_changes", { ...about(v), note: " Sin el patio " }); v = await theirs("received.read", { publicationId: id }); await go("quotes.respond_changes", { ...about(v), note: "Claro" }); await go("quotes.version", { publicationId: id }); await theirs("received.history", { publicationId: id });
  await go("quotes.save", { ...a.args, revision: 1, title: "Limpieza sin patio" }); assert.equal(await go("quotes.share", { estimateId: a.id, estimateRevision: 2, email: null }), "40001"); const next = uid(); await go("quotes.publish", { ...give, estimateRevision: 2, publicationId: next, recipient: { kind: "existing", recipientId: person } }); v = await theirs("received.read", { publicationId: id }); assert.equal(v.canRespond, false); assert.equal(await theirs("received.accept", about(v)), "40001"); v = await theirs("received.read", { publicationId: next });
  // Accepted, it goes on in the job that they already had, without anybody doing it.
  await no("received.accept", about(v), []); assert.equal(await theirs("received.accept", { ...about(v), revision: 9 }), "40001"); const key = uid(), yes = await theirs("received.accept", about(v), person, key); assert.deepEqual(await theirs("received.accept", about(v), person, key), { ...yes, replayed: true }); assert.equal(await theirs("received.decline", { ...about(v), revision: 2 }), "40001");
  const { agreement } = await go("quotes.agreement", { workId: booked }); assert.equal(agreement.publicationId, next); assert.equal((await go("quotes.job_context", { publicationId: next })).canCreate, false); await go("quotes.agreement", { publicationId: next }); await go("costs.read", { clientId: from.clientId, workId: booked }); await theirs("received.list", {});
  // A second one for the same job is accepted, and stays without one.
  const b = await quote({ title: "Otra limpieza" }, from), late = uid(); await go("quotes.publish", { ...give, estimateId: b.id, publicationId: late }); await theirs("received.accept", about(await theirs("received.read", { publicationId: late }))); assert.equal((await go("quotes.agreement", { publicationId: late })).agreement, null); assert.equal((await go("quotes.job_context", { publicationId: late })).canCreate, true);
  const c1 = await quote({ title: "Vencida", validUntil: day(-1) }, from), old = uid(); await go("quotes.publish", { ...give, estimateId: c1.id, publicationId: old }); assert.equal((await theirs("received.read", { publicationId: old })).canRespond, false); assert.equal(await theirs("received.decline", about(await theirs("received.read", { publicationId: old }))), "40001");
  const d = await quote({ title: "Rechazada" }, from), never = uid(); await go("quotes.publish", { ...give, estimateId: d.id, publicationId: never }); await theirs("received.decline", about(await theirs("received.read", { publicationId: never }))); await go("quotes.sales"); await go("quotes.version", { publicationId: never });
  // While the business has no Pro, what it gave is read, and not answered.
  const f = await quote({ title: "Última" }, from), end = uid(); await go("quotes.publish", { ...give, estimateId: f.id, publicationId: end }); v = await theirs("received.read", { publicationId: end }); await k.account({ id: owner, grant: { status: "inactive", expires_at: null } }); assert.equal((await theirs("received.read", { publicationId: end })).canRespond, false); assert.equal(await theirs("received.accept", about(v)), "42501"); await k.account({ id: owner, grant: { status: "active", expires_at: null } });
  // Those of the job, also the ones that are only given to the account that asked for it.
  const of = await go("quotes.of_job", { workId: booked }); assert.deepEqual([of.items.some((q) => q.agreement), of.items.map((q) => q.status).sort()], [true, ["accepted", "accepted", "declined", "sent", "sent"]]); await go("quotes.of_job", { workId: booked, scope: "client" });
}

async function jobs(k) {
  const { one, two, go, again, quote, job, share, no, core } = await open(k), yes = async (q, revision) => { const s = await share(q, revision); await s.answer("accept", "Persona Interesada"); const { publication: p } = await go("quotes.version", { publicationId: s.publicationId }); return { publicationId: p.publicationId, publicationRevision: p.revision, contentHash: p.contentHash }; }, fresh = (patch = {}) => ({ kind: "new", workId: uid(), conversionActionId: null, leadRevision: null, ...patch });
  await job("a-1"); await job("a-2", one, { service: "Techo" }); await job("a-3", one, { cancelled: true }); await job("b-1", two); const w = await yes(await quote()), p = { publicationId: w.publicationId }, waiting = await share(await quote());
  assert.equal(await go("quotes.job_context", { publicationId: waiting.publicationId }), "40001"); assert.equal(await go("quotes.job_context", { publicationId: uid() }), "42501"); assert.equal(await go("quotes.agreement", {}), "22023"); await go("quotes.agreement", p); await go("quotes.agreement", { workId: "a-1" });
  const { items } = await go("quotes.job_candidates", p); assert.deepEqual(items.map((j) => j.work.id), ["a-1", "a-2"]); await go("quotes.job_candidates", { ...p, q: "TECHO" }); await go("quotes.job_candidates", { ...p, after: "a-1" }); assert.equal(await go("quotes.job_candidates", { ...p, after: "b-1" }), "40001");
  const { source: ofTwo } = await go("quotes.context", { sourceKind: "work", sourceId: "b-1" }), there = { kind: "existing", workId: "a-1", fingerprint: items[0].fingerprint }; await no("quotes.to_job", { ...w, target: there }, [[{ publicationRevision: 1 }, "40001"], [{ contentHash: "0".repeat(64) }, "40001"], [{ target: { ...there, workId: "a-2" } }, "40001"], [{ target: { ...there, fingerprint: "x" } }, "22023"], [{ target: { ...there, workId: "z" } }, "40001"], [{ target: { ...there, workId: "b-1", fingerprint: ofTwo.fingerprint } }, "40001"], [{ target: { kind: "otro", workId: "a-1" } }, "22023"], [{ target: fresh({ leadRevision: 1 }) }, "22023"], [{ target: fresh({ leadRevision: 1, conversionActionId: uid() }) }, "22023"], [{ target: fresh({ workId: "x" }) }, "22023"]]);
  // A job that changed since it was looked at is looked at again.
  await job("a-1", one, { service: "Pintar todo" }); assert.equal(await go("quotes.to_job", { ...w, target: there }), "40001"); const now = (await go("quotes.job_candidates", p)).items[0]; await again("quotes.to_job", { ...w, target: { ...there, fingerprint: now.fingerprint } }); assert.equal(await go("quotes.to_job", { ...w, target: fresh() }), "40001"); await go("quotes.job_context", p); await go("quotes.agreement", { workId: "a-1" });
  // What was agreed is the balance of the job, and the job does not change client any more.
  assert.ok((await go("costs.read", { clientId: one.id, workId: "a-1" })).summary.agreedCents > 0); await go("tracking.enable", { workId: "a-1", showBalance: true }); assert.ok((await go("tracking.open")).pendingCents > 0); assert.equal(await go("agenda.save", { revision: 7, work: { id: "a-1", client: two.name, clientId: two.id, service: "x", stage: "new", start: "", end: "", cancelled: false } }), "23514");
  const direct = await yes(await quote({ title: "Trabajo nuevo", currency: "USD" })); await go("quotes.to_job", { ...direct, target: fresh() }); core(); await go("jobs.list"); const usd = (await go("quotes.agreement", { publicationId: direct.publicationId })).agreement; assert.equal((await go("costs.read", { clientId: one.id, workId: usd.workId })).summary.agreedCents, null, "only colones are the balance of a job"); const taken = await yes(await quote({ title: "Otro" })); await no("quotes.to_job", { ...taken, target: fresh() }, [[{ target: fresh({ workId: usd.workId }) }, "40001"]]);
  // The one that is of a job goes back to it, and the one of an opportunity makes it a job.
  const own = await yes(await quote({}, { sourceKind: "work", sourceId: "a-2" })), ctx = await go("quotes.job_context", { publicationId: own.publicationId }); assert.equal(ctx.requiredWork.work.id, "a-2"); assert.deepEqual((await go("quotes.job_candidates", { publicationId: own.publicationId })).items, []); await no("quotes.to_job", { ...own, target: fresh() }, [[{}, "40001"]]); await go("quotes.to_job", { ...own, target: { kind: "existing", workId: "a-2", fingerprint: ctx.requiredWork.fingerprint } });
  const lead = uid(), l = { id: lead, revision: 0, catalogRevision: 0, clientId: two.id, title: "Cambiar el techo", description: "", address: "", sourceLabel: "", forecast: FORECAST, stageMode: "automatic", stageId: null }, stage = async () => { for (const args of [{}, { stageId: "won" }, { stageId: "estimate_sent" }]) for (const name of ["progress.list", "progress.metrics"]) await go(name, args); return (await go("leads.progress", { kind: "manual", id: lead })).automaticStageId; }; await go("leads.create", l); assert.equal(await stage(), "new");
  const m = await quote({ title: "Techo entero" }, { sourceKind: "manual", sourceId: lead }), sold = await yes(m), child = uid(), target = fresh({ conversionActionId: child, leadRevision: 1 }); assert.equal(await stage(), "estimate_sent"); await go("quotes.job_context", { publicationId: sold.publicationId }); assert.deepEqual((await go("quotes.job_candidates", { publicationId: sold.publicationId })).items, []);
  await no("quotes.to_job", { ...sold, target }, [[{ target: { ...target, leadRevision: 2 } }, "40001"], [{ target: fresh() }, "40001"], [{ target: { kind: "existing", workId: "b-1", fingerprint: "0".repeat(32) } }, "40001"]]); const done = await again("quotes.to_job", { ...sold, target }); core(); core(); assert.equal(done.work.service, "Techo entero"); assert.equal(await stage(), "won"); await go("leads.job", { leadId: lead });
  // The second quote of the same opportunity finds its job, which already has an agreement.
  const more = await yes(await quote({ title: "Techo, más" }, { sourceKind: "manual", sourceId: lead })), again2 = await go("quotes.job_context", { publicationId: more.publicationId }); assert.equal(again2.reason, "work_already_linked"); assert.equal(again2.requiredWork.reason, "converted_manual");
  // A client that was put away.
  const away = client("Clienta Archivada"); await go("clients.save", { mode: "create", revision: core(), row: away }); const z = await yes(await quote({}, { clientId: away.id })); await go("clients.save", { mode: "edit", revision: core(), row: { ...away, archived: true } }); assert.equal((await go("quotes.job_context", { publicationId: z.publicationId })).reason, "client_archived"); assert.equal(await go("quotes.to_job", { ...z, target: fresh() }), "40001");
  // The quotes of each job, and the ones of its client that are of none.
  for (const workId of ["a-1", "a-2", "b-1", child, usd.workId]) for (const scope of ["project", "client"]) await go("quotes.of_job", { workId, scope });
}

async function outside(k) {
  const { one, two, go, again, quote, job, no } = await open(k), a = await quote(), base = { estimateId: a.id, estimateRevision: 1, workId: "a-1", method: "signed_paper", acceptedOn: day(-2), acceptedByName: " Clienta Prueba ", evidenceNote: "Firmó el papel en la casa" };
  await job("a-1"); await job("a-2"); await job("b-1", two); await go("quotes.recorded", { estimateId: a.id }); assert.equal(await go("quotes.recorded", { estimateId: uid() }), "P0002");
  await no("quotes.record", base, [[{ estimateRevision: 2 }, "40001"], [{ estimateId: uid() }, "P0002"], [{ workId: null }, "22023"], [{ workId: "z" }, "P0002"], [{ workId: "b-1" }, "40001"], [{ method: "x" }, "22023"], [{ acceptedOn: day(1) }, "22023"], [{ acceptedOn: day(-366) }, "22023"], [{ acceptedByName: "x" }, "22023"], [{ acceptedByName: "Ana\nPrueba" }, "22023"], [{ evidenceNote: "corta" }, "22023"], [{ evidenceNote: "x".repeat(501) }, "22023"], [{ otra: 1 }, "22023"]]);
  const { publicationId } = await again("quotes.record", base); assert.equal(await go("quotes.record", base), "40001"); await go("quotes.recorded", { estimateId: a.id }); await go("quotes.agreement", { workId: "a-1" }); await go("quotes.version_history", { publicationId }); assert.equal(await go("quotes.job_context", { publicationId }), "40001"); await go("costs.read", { clientId: one.id, workId: "a-1" }); await go("quotes.sales", { status: "accepted" });
  // What was recorded is what the client said yes to: that quote does not change.
  await no("quotes.save", { ...a.args, revision: 1 }, [[{}, "40001"]]); assert.equal(await go("quotes.archive", { estimateId: a.id, revision: 1 }), "40001"); await go("quotes.duplicate", { estimateId: a.id, revision: 1, targetEstimateId: uid() });
  const b = await quote(); assert.equal(await go("quotes.record", { ...base, estimateId: b.id }), "40001", "a job has one agreement"); for (const patch of [{ currency: "USD" }, { lines: [line({ unitPriceCents: 0 })] }]) assert.equal(await go("quotes.record", { ...base, estimateId: (await quote(patch)).id, workId: "a-2" }), "22023"); const own = await quote({}, { sourceKind: "work", sourceId: "a-1" }); assert.equal(await go("quotes.record", { ...base, estimateId: own.id, workId: "a-2" }), "40001");
}

/** Page by page, and who may. */
async function ofJob(k) {
  const { owner, one, go, quote, job, no } = await open(k), base = { workId: "a-1" }; await job("a-1"); await job("a-2"); const first = await quote({ title: "La primera" }, { sourceKind: "work", sourceId: "a-1" }), free = await quote({ title: "Sin trabajo" }); for (let n = 0; n < 20; n++) await quote({}, { sourceKind: "work", sourceId: "a-1" });
  const a = await go("quotes.of_job", base), b = await go("quotes.of_job", { ...base, after: a.nextCursor }); assert.deepEqual([a.items.length, a.counts, b.items.map((q) => q.title), b.nextCursor], [20, { project: 21, client: 1 }, ["La primera"], null]); assert.deepEqual((await go("quotes.of_job", { ...base, scope: "client" })).items.map((q) => q.id), [free.id]); assert.equal((await go("quotes.of_job", { workId: "a-2" })).items.length, 0);
  await no("quotes.of_job", base, [[{ workId: "nada" }, "P0002"], [{ workId: "" }, "22023"], [{ scope: "otro" }, "22023"], [{ after: free.id }, "40001"], [{ after: uid() }, "40001"]]); assert.equal(one.id, a.clientId);
  // What was given is what counts, also when the draft went on; one that was put away is not there.
  const s = await go("quotes.share", { estimateId: first.id, estimateRevision: 1, email: null }); await go("quotes.save", { ...first.args, revision: 1, title: "Cambiada" }); const { items: [last] } = await go("quotes.of_job", { ...base, after: a.nextCursor }); assert.deepEqual([last.title, last.status, last.unpublishedChanges], ["La primera", "sent", true]); assert.ok(s.code); await go("quotes.archive", { estimateId: free.id, revision: 1 }); assert.equal((await go("quotes.of_job", base)).counts.client, 0);
  await whoMay(k, owner, [["quotes.of_job", base, "read_only"]], ["quotes"]);
}

part("scenes", () => {
  test("what a business writes, its money, its copies and its pages, the same as the database", () => writing(c));
  test("the link, and whoever answers it without an account, the same", () => linking(c));
  test("what the client said by phone, written down and taken back, the same", () => said(c));
  test("given to an account: read, changes, answer and its job, the same", () => given(c));
  test("from accepted to a job: one that was there, a new one, the one of an opportunity, the same", () => jobs(c));
  test("accepted outside of the site, the same", () => outside(c));
  test("the quotes of a job, the same", () => ofJob(c));
  test("what only the object can say", async () => {
    const all = await agreed(c), { owner, person, one, quote, share, from, to } = all, of = c.w.of(owner), ask = (command, args = {}, who = owner, id) => of.ask(c.call(who, owner, command, args, id)), rows = (sql, ...v) => of.sqlOf(sql, ...v), link = async (command, args) => (await of.ask(c.call(null, owner, command, args))).value;
    const team = {}; for (const role of ["manager", "member", "read_only"]) { team[role] = await c.account({ name: `Persona ${role}`, email: `${role}-q@example.test` }); await rows("insert into members(id, person, name, email, role, created_at, updated_at) values(?, ?, ?, 'x', ?, 1, 1)", uid(), team[role], `Persona ${role}`, role); }
    // What a line costs the business is not told to whoever only works there, and they do not write quotes.
    const priced = line({ unitCostCents: 654_321 }), a = await quote({ lines: [priced] }), id = { estimateId: a.id }, s = await share(a), b = await quote(), waiting = await share(b), d = await quote({ title: "Reservada" }, from);
    for (const who of ["member", "read_only"]) assert.equal(JSON.stringify(await ask("quotes.read", id, team[who])).includes("654321"), false, who); assert.equal(JSON.stringify(await ask("quotes.read", id, team.manager)).includes("654321"), true);
    for (const command of ["quotes.save", "quotes.share", "quotes.answer", "quotes.to_job", "quotes.record", "quotes.archive", "issuer.save"]) for (const who of ["member", "read_only"]) assert.equal((await ask(command, {}, team[who])).code, "42501", command);
    // The link says whose it is, opens only what is of it, and says neither the cost nor how to reach the client.
    const page = await link("quotes.page", { code: s.code }); assert.match(s.code, /^[a-z0-9]{45}$/); assert.equal(BigInt(`0x${owner.replaceAll("-", "")}`).toString(36).padStart(25, "0"), s.code.slice(0, 25)); assert.equal(/654321|8888-0000|clientId|3101000000|ventas@/.test(JSON.stringify(page)), false);
    const other = await c.business(), none = await c.w.of(other).ask(c.call(null, other, "quotes.page", { code: s.code })); assert.deepEqual(none.value, { here: false, quote: null }); assert.equal((await c.w.of(other).ask(c.call(null, other, "quotes.link_answer", { code: s.code, action: "accept", name: "Persona", seen: page.quote.seen }))).value.reason, "not_found"); assert.deepEqual((await c.w.of(other).left()).tables, []);
    // Ten answers at once are one.
    const many = await Promise.all(Array.from({ length: 10 }, (_, n) => link("quotes.link_answer", { code: s.code, action: n % 2 ? "accept" : "decline", name: "Persona Interesada", seen: page.quote.seen }))); assert.equal(many.filter((r) => r.ok && !r.repeated).length, 1); assert.equal((await rows("select count(*) n from quote_answers"))[0].n, 1);
    // What was accepted outside closes the link that was waiting: there are not two yes.
    const seen = (await link("quotes.page", { code: waiting.code })).quote.seen; await ask("agenda.save", { revision: Number((await rows("select value from meta where key = 'revision'"))[0].value), work: { id: "a-1", client: one.name, clientId: one.id, service: "x", stage: "new", start: "", end: "", cancelled: false } });
    assert.equal((await ask("quotes.record", { estimateId: b.id, estimateRevision: 1, workId: "a-1", method: "phone", acceptedOn: day(-1), acceptedByName: "Clienta", evidenceNote: "Dijo que sí por teléfono" })).ok, true); assert.equal((await link("quotes.link_answer", { code: waiting.code, action: "accept", name: "Persona", seen })).reason, "changed");
    // The index outside and the notices: whom, which one and what; nothing of what it says.
    const version = uid(); await ask("quotes.publish", { estimateId: d.id, estimateRevision: 1, publicationId: version, recipient: to }); const v = (await ask("received.read", { publicationId: version }, person)).value; await ask("received.accept", about(v), person);
    const told = (await of.outbox(500)).filter((o) => o.key === version || JSON.parse(o.value)?.quote === version).map((o) => { const { made, ...value } = JSON.parse(o.value); assert.equal(typeof made, o.topic === "quote" ? "number" : "undefined"); return [o.topic, o.key, value]; }); assert.deepEqual(told, [["quote", version, { client: person, status: "shared" }], ["notice", person, { kind: "quote", action: "shared", quote: version }], ["quote", version, { client: person, status: "accepted" }], ["notice", owner, { kind: "quote", action: "accepted", quote: version }]]);
    // The tables refuse by themselves, also to the site.
    for (const [sql, form] of [["update quote_versions set content = '{}'", /what was shared/], ["update quote_versions set code = 'x'", /what was shared/], ["update quote_events set note = 'x'", /history/], ["update quote_jobs set total_cents = 1", /what was agreed/], ["update jobs set client_id = 'x' where id = 'a-1'", /keeps its client/], ["update quotes set total_cents = -1", /constraint/]]) assert.match(String(await of.refused("sqlOf", sql)), form, sql);
    // One row holds it all: what would not fit is refused before it is written.
    assert.equal((await ask("quotes.save", { ...a.args, estimateId: uid(), lines: Array.from({ length: 100 }, () => line({ description: "ñ".repeat(2000) })) })).code, "22023"); assert.equal((await ask("quotes.save", { ...a.args, estimateId: uid(), lines: Array.from({ length: 100 }, () => line({ description: "n".repeat(1500) })) })).ok, true);
    // Whoever had a quote deletes their account: it stays with the business, and nobody else has it.
    await of.accountDeleted({ owner, person }); assert.equal((await ask("quotes.version", { publicationId: version })).value.publication.status, "accepted");
  });
});

const MISTAKES = [
  ["the quote of a job is also of its client", ofJob, ["job-quotes.ts", "coalesce(q.source_kind, '') <> 'work' and ", ""]],
  ["what is of a job shows the draft", ofJob, ["job-quotes.ts", "said?.title ?? q.title", "q.title"]],
  ["the next page repeats", ofJob, ["job-quotes.ts", "=== after) + 1; if (!from)", "=== after); if (from < 0)"]],
  ["one put away is of the job", ofJob, ["job-quotes.ts", "where q.archived = 0", "where 1"]],
  ["half a cent goes down", writing, ["quotes.ts", "BigInt(of / 2)", "BigInt(0)"]],
  ["the tax is on what was taken off", writing, ["quotes.ts", "part(base - off, l.taxBps", "part(base, l.taxBps"]],
  ["a quote of another version is written over", writing, ["quotes.ts", "(q?.revision ?? 0) === args.revision", "true"]],
  ["the client of now is put in without asking", writing, ["quotes.ts", "&& !refreshClient ? (JSON", "&& refreshClient === 1 ? (JSON"]],
  ["one that was put away is edited", writing, ["quotes.ts", "if (before?.archived) refuse(", "if (false) refuse("]],
  ["the client of a job changes", writing, ["quotes.ts", "if (before.source !== null && clientId !== before.client_id)", "if (false)"]],
  ["the client is not the one that was seen", writing, ["quotes.ts", "if (token(client) !== clientFingerprint)", "if (false)"]],
  ["the second page of sales repeats", writing, ["quotes.ts", "pageOf(all.slice(from + 1))", "pageOf(all.slice(from))"]],
  ["what was put away is in the sales", writing, ["quotes.ts", `!r.archived || status === "archived"`, "true"]],
  ["a copy keeps to whom it was given", given, ["quote-versions.ts", "q.recipient !== null && to.recipientId === q.recipient ? q.recipient", "to.recipientId ? to.recipientId as string"]],
  ["the same thing has two links", linking, ["quote-versions.ts", "if (before) { if (mail)", "if (false) { if (mail)"]],
  ["the old version can still be answered", linking, ["quote-versions.ts", "for (const v of all.filter(isOpen)) moved(", "for (const v of all.filter(() => false)) moved("]],
  ["accepted without a name", linking, ["quote-versions.ts", `wanted === "accepted" && (size(name) < 2`, `false && (size(name) < 2`]],
  ["what was not seen is accepted", linking, ["quote-versions.ts", "if (seen !== `${v.revision}.${v.hash}`)", "if (false)"]],
  ["one that ended is accepted", linking, ["quote-versions.ts", `if (expired(ctx, v)) return no("expired");`, ""]],
  ["it ends the day before", linking, ["quote-versions.ts", "until < dayInCostaRica", "until <= dayInCostaRica"]],
  ["a business that was suspended is answered", linking, ["quote-versions.ts", `if (!entitled(ctx.session.owner, ctx.now)) return no("unavailable");`, ""]],
  ["what it costs the business goes in the link", linking, ["quote-versions.ts", `omit(l, "unitCostCents", "catalogProductId")`, "l"]],
  ["what was accepted is shared again", linking, ["quote-versions.ts", `all.some((v) => v.status === "accepted")`, "false"]],
  ["one withdrawn twice", linking, ["quote-versions.ts", "if (!isOpen(v)) refuse(", "if (false) refuse("]],
  ["the business answers for an account", given, ["quote-versions.ts", `if (v.recipient !== null && !a) return no("account");`, ""]],
  ["the business undoes what its client said", said, ["quote-versions.ts", `a?.source !== "business" || v.status !== "accepted"`, `v.status !== "accepted"`]],
  ["undone with a job", said, ["quote-versions.ts", `if (ctx.store.one("select 1 x from quote_jobs where version_id = ?", v.id))`, "if (false)"]],
  ["it is given to anybody", given, ["quote-versions.ts", "r.id === request && r.client === person", "r.id === request"]],
  ["somebody else reads it", given, ["quote-versions.ts", "v.recipient === ctx.session.person.id ? v", "v ? v"]],
  ["somebody else accepts it", given, ["quote-versions.ts", "v.recipient !== ctx.session.person.id || !entitled", "!entitled"]],
  ["it is accepted while the business has no Pro", given, ["quote-versions.ts", "|| !entitled(ctx.session.owner, ctx.now))) refuse", ")) refuse"]],
  ["the job does not find out", given, ["quote-versions.ts", `if (action === "accept") continueInJob(ctx, after);`, ""]],
  ["the client is told the id of the quote", given, ["quote-versions.ts", `side === "owner" ? v.quote_id : null`, "v.quote_id"]],
  ["a job of another client", jobs, ["quote-jobs.ts", "j.client_id !== client || ", ""]],
  ["a job that was cancelled", jobs, ["quote-jobs.ts", `if (j.cancelled) return "work_cancelled";`, ""]],
  ["two agreements for a job", outside, ["quote-jobs.ts", "a && a.version_id !== version", "false"]],
  ["a job that changed since it was seen", jobs, ["quote-jobs.ts", "jobMark(j) !== to.fingerprint", "false"]],
  ["the one of a job makes another", jobs, ["quote-jobs.ts", "if (to.fingerprint === null ? required !== null", "if (to.fingerprint === null ? false"]],
  ["the new job does not have the name of the quote", jobs, ["quote-jobs.ts", "if (j.service === content.title) return j;", "return j;"]],
  ["dollars are the balance of a job", jobs, ["ledger.ts", "and a.currency = 'CRC'", ""]],
  ["the opportunity does not know that it was quoted", jobs, ["opportunity.ts", `shared !== null ? "estimate_sent"`, `false ? "estimate_sent"`]],
  ["the client of an agreed job changes", jobs, ["migrations.ts", "exists(select 1 from quote_jobs where job_id = old.id)", "0"]],
  ["accepted outside, tomorrow", outside, ["quote-jobs.ts", "on > today || ", ""]],
  ["what was recorded is changed", outside, ["quotes.ts", `const loose = (ctx: Context, q: Quote | undefined) => { if (q &&`, `const loose = (ctx: Context, q: Quote | undefined) => { if (!q &&`]],
];
part("mistakes", () => {
  for (const [what, scene, change] of MISTAKES) test(`noticed: ${what}`, async () => {
    const k = await comparator({ functions, states, db: c.db, changes: [change] });
    try { await assert.rejects(scene(k), /another answer|other rows/); } finally { await k.stop(); }
  });
});
