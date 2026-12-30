// Run: node --test tests/pro-core/avance.test.mjs
// What is charged of a job by parts (src/lib/pro/core/billing.ts): the lines of its quote, its progress, its hours and its expenses, each one once. The same as the functions
// of the database, and the same by its route with the switch off and on. No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { day, offAndOn, open, whoMay } from "./_abrir.mjs";
import { functions, ROUTES, states } from "./_avance.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { part } from "./_partes.mjs";
import { on, site } from "./_sitio.mjs";

const c = await comparator({ functions, states }); await c.db.exec(ROUTES); const all = site(c); after(async () => { on(false); await c.stop(); await c.db.close(); });
const issuer = { issuerName: "Negocio de Prueba", issuerIdType: "company", issuerId: "3101000000", issuerEmail: "ventas@example.test", issuerPhone: "2222-0000", issuerAddress: "Atenas", issuerActivity: "4330.0" };
const DETAILS = { color: null, typeId: null, code: null, budgetCents: null, address: null, billingAddress: null, shippingAddress: null, defaultVatCode: null, tags: [] };

async function ready(k) {
  const s = await open(k), { owner, go, done } = s, job = await s.job("trabajo-1"), work = { workId: job }, look = async (workId = job) => done(await go("billing.read", { workId }));
  const wanted = (seen, more = {}) => ({ workId: job, fingerprint: seen.fingerprint, title: " Cobro ", notes: "Gracias", lines: [], agreementBps: null, timeIds: [], expenseIds: [], ...more });
  const bill = async (more, id = uid()) => done(await k.twice(owner, owner, "billing.create", wanted(await look(), more), id)).id;
  const shelve = async (command, id) => { const v = await go("charges.state", { id }); return go(command, { id, revision: v.revision, managementRevision: v.managementRevision }); };
  return { ...s, job, work, look, wanted, bill, shelve };
}
/** A part of what was agreed, until there is nothing left; and an amount that comes back. */
async function progress(k) {
  const s = await ready(k), { go, no, look, wanted, bill, shelve, job, done } = s;
  assert.equal((await look()).agreement, null); assert.equal(await go("billing.read", { workId: "nada" }), "P0002"); await no("billing.read", {}, [[{ workId: "" }, "22023"]]);
  assert.equal(await go("billing.create", wanted(await look(), { agreementBps: 1 })), "40001", "nothing was agreed"); await s.agree(job, 100_001); done(await go("jobdetails.save", { workId: job, revision: 0, ...DETAILS, defaultVatCode: "08" }));
  const seen = await look(); assert.deepEqual(seen.defaultVat, { t: "vat", r: "13" });
  await no("billing.create", wanted(seen, { agreementBps: 3333 }), [[{ workId: "nada" }, "42501"], [{ fingerprint: "0".repeat(32) }, "40001"], [{ title: " " }, "22023"], [{ title: "x".repeat(161) }, "22023"], [{ notes: "x".repeat(2001) }, "22023"], [{ agreementBps: 0 }, "40001"], [{ agreementBps: 10_001 }, "40001"], [{ agreementBps: "1" }, "22023"], [{ agreementBps: 1.5 }, "22023"], [{ agreementBps: null }, "22023"], [{ lines: [{ key: "x", bps: 1 }] }, "40001"], [{ lines: [{ key: "x" }] }, "22023"], [{ timeIds: [uid()] }, "40001"], [{ expenseIds: [uid()] }, "40001"], [{ timeIds: "x" }, "22023"], [{ otra: 1 }, "22023"]]);
  const first = await bill({ agreementBps: 3333 }), after = await look(); assert.equal(after.agreement.billedBps, 3333); assert.equal(after.drafts[0].id, first); assert.equal(after.billedContractCents, 33_330); done(await go("charges.read", { id: first }));
  assert.equal(await go("billing.create", wanted(seen, { agreementBps: 1 })), "40001", "as it was before"); assert.equal(await go("billing.create", wanted(after, { agreementBps: 6668 })), "40001", "more than what is left");
  // One that is put away gives its part back; and it does not come back over what was charged meanwhile.
  done(await shelve("charges.archive", first)); assert.equal((await look()).agreement.billedBps, 0); const whole = await bill({ agreementBps: 10_000 }); assert.equal(await shelve("charges.restore", first), "23505"); done(await shelve("charges.archive", whole)); done(await shelve("charges.restore", first)); assert.equal((await look()).agreement.billedBps, 3333);
  // What was agreed is charged in one way: not by its installments too.
  const planId = uid(), plan = { workId: job, planId, totalCents: 100_001, downPaymentCents: 0, downPaymentDate: null, schedule: { mode: "auto", frequency: "monthly", count: 2, firstDue: day(5) }, feeCents: 0, lateFeeCents: 0, terms: "" }; done(await go("plans.create", plan)); const charge = { workId: job, planId, revision: 1, seq: 1, language: "es" };
  assert.equal(await go("plans.invoice", charge), "23505"); done(await shelve("charges.archive", first)); done(await go("plans.invoice", charge)); assert.equal(await go("billing.create", wanted(await look(), { agreementBps: 100 })), "23505"); assert.equal(await shelve("charges.restore", first), "23505"); done(await go("jobs.overview", { workId: job, part: "finance" }));
}
/** Its hours and its expenses: once each, and while they are charged they do not change. */
async function spent(k) {
  const s = await ready(k), { owner, go, no, look, wanted, bill, shelve, job, done, one } = s, kind = uid(), shop = uid(), costs = async () => (await go("costs.read", { clientId: one.id, workId: job })), money = async () => { const v = await costs(); return { clientId: one.id, workId: job, revision: v.revision, expenseRevision: v.expenseRevision }; };
  done(await go("activities.save", { activityId: kind, revision: 0, name: "Pintura", rateCents: 1_000_001, costCents: 500_000, billable: true })); const hours = async (more = {}) => { const entryId = uid(); done(await go("hours.add", { workId: job, entryId, activityId: kind, billable: true, date: day(-1), minutes: 95, note: "Sala", ...more })); return entryId; };
  const [a, b] = [await hours(), await hours({ date: day(-2), minutes: 7, note: "" })]; await hours({ billable: false }); done(await go("suppliers.save", { id: shop, revision: 0, name: "Ferretería", identification: "", email: "", phone: "", archived: false }));
  const buy = async (more = {}) => { const expenseId = uid(); done(await go("costs.create_expense", { ...(await money()), supplierId: shop, expenseId, date: day(-1), concept: "Pintura", amountCents: 11_301, billable: true, vatRateBps: 1300, category: "materials", ...more })); return expenseId; }, x = await buy(), y = await buy({ vatRateBps: null, amountCents: 700, date: day(-3) }); await buy({ billable: false });
  const seen = await look(); assert.deepEqual([seen.time.map((t) => t.id), seen.expenses.map((e) => e.id)], [[a, b], [x, y]]); assert.equal(await go("billing.create", wanted(seen, { timeIds: [a, a] })), "22023"); assert.equal(await go("billing.create", wanted(seen, { expenseIds: [x, x] })), "22023");
  const id = await bill({ timeIds: [b, a], expenseIds: [x, y] }), now = await look(); assert.ok([...now.time, ...now.expenses].every((v) => v.invoicedDraftId === id)); done(await go("charges.read", { id })); assert.equal(await go("billing.create", wanted(now, { timeIds: [a] })), "40001"); assert.equal(await go("billing.create", wanted(now, { expenseIds: [x] })), "40001");
  done(await go("hours.read", { workId: job, from: day(-9), to: day(0) })); done(await go("expenses.details", { ids: [x, y] })); const { revision } = await go("expenses.page"), same = { id: x, supplierId: shop, date: day(-1), dueDate: null, concept: "Pintura", amountCents: 11_301 };
  // Charged already: neither the hours nor the expense move, but what is not of the charge may.
  assert.equal(await go("hours.void", { entryId: a, revision: 1, reason: "Error" }), "22023"); await no("expenses.save", { ...same, revision }, [[{ amountCents: 11_302 }, "22023"], [{ date: day(-2) }, "22023"], [{ concept: "Otra" }, "22023"], [{ billable: false }, "22023"], [{ vatRateBps: 100 }, "22023"]]); done(await go("expenses.save", { ...same, revision, dueDate: day(9), paymentMethod: "cash" }));
  const { items } = await costs(), line = items.find((i) => i.expenseId === x).id; assert.equal(await go("costs.unlink_expense", { ...only(await money()), entryId: line, reason: "x" }), "22023"); for (const [command, more] of [["costs.void_time", {}], ["costs.edit_time", { date: day(-1), minutes: 5, hourlyCostCents: 1, note: "" }]]) { const answers = []; for (const i of items.filter((l) => l.kind === "time" && !l.reversed)) answers.push(await go(command, { ...only(await money()), entryId: i.id, reason: "x", ...more })); assert.deepEqual(answers.map((v) => v === "22023"), [command === "costs.edit_time", true, true], `${command} ${JSON.stringify(answers).slice(0, 200)}`); }
  done(await shelve("charges.archive", id)); done(await go("costs.unlink_expense", { ...only(await money()), entryId: line, reason: "No era" })); done(await go("hours.void", { entryId: a, revision: 1, reason: "Error" })); await look(); void owner;
}
const only = ({ clientId, workId, revision }) => ({ clientId, workId, revision });
/** The lines of the quote that its client accepted, whole or a percentage of each. */
async function quoted(k) {
  const s = await ready(k), { go, look, wanted, bill, job, done, one, owner } = s; done(await go("issuer.save", { revision: 0, issuer })); const from = await go("quotes.context", { clientId: one.id }), line = (more = {}) => ({ id: uid(), description: "Pintura", unit: "m²", qtyMilli: 12_345, unitPriceCents: 3333, discountBps: 555, taxBps: 1300, catalogProductId: null, ...more }), estimateId = uid();
  done(await go("quotes.save", { estimateId, revision: 0, clientId: one.id, clientFingerprint: from.clientFingerprint, source: from.source, issuer: from.issuer, title: "Pintar", notes: "", currency: "CRC", validUntil: null, refreshClient: false, lines: [line(), line({ description: "Lija", unit: "", taxBps: 0, discountBps: 0, qtyMilli: 1 }), line({ description: "x".repeat(300), unitPriceCents: 10_000_000 })] }));
  const { code, publicationId } = await go("quotes.share", { estimateId, estimateRevision: 1, email: null }), page = await k.step(null, owner, "quotes.page", { code }); done(await k.step(null, owner, "quotes.link_answer", { code, action: "accept", name: "Persona Interesada", seen: page.quote.seen })); const { publication: p } = await go("quotes.version", { publicationId }), { items } = await go("quotes.job_candidates", { publicationId });
  done(await go("quotes.to_job", { publicationId, publicationRevision: p.revision, contentHash: p.contentHash, target: { kind: "existing", workId: job, fingerprint: items[0].fingerprint } }));
  const seen = await look(), [a, b, x] = seen.lines.map((l) => l.key); assert.equal(seen.agreement, null); assert.equal(await go("billing.create", wanted(seen, { agreementBps: 1 })), "40001"); assert.equal(await go("billing.create", wanted(seen, { lines: [{ key: a, bps: 1 }, { key: a, bps: 1 }] })), "22023");
  done(await go("charges.read", { id: await bill({ lines: [{ key: a, bps: 3333 }, { key: x, bps: 1250 }] }) })); assert.equal((await look()).lines[0].billedBps, 3333); assert.equal(await go("billing.create", wanted(await look(), { lines: [{ key: a, bps: 6668 }] })), "40001"); done(await go("charges.read", { id: await bill({ lines: [{ key: a, bps: 6667 }, { key: b, bps: 10_000 }] }) })); await look();
}
async function roles(k) {
  const s = await ready(k); await s.agree(s.job, 1000); const seen = await s.look();
  await whoMay(k, s.owner, [["billing.read", s.work, "read_only"], ["billing.create", s.wanted(seen, { agreementBps: 100 }), "manager"]], ["charges", "charge_items"]);
}
/** Two at once for all that is left: one of them stays with it. */
async function atOnce(k) {
  const s = await ready(k); await s.agree(s.job, 1000); const seen = await s.look(), of = k.w.of(s.owner), ask = () => of.ask(k.call(s.owner, s.owner, "billing.create", s.wanted(seen, { agreementBps: 6000 }), uid()));
  const both = await Promise.all([ask(), ask()]); assert.deepEqual(both.map((r) => r.ok).sort(), [false, true]); assert.equal(both.find((r) => !r.ok).code, "40001"); assert.equal((await of.sqlOf("select sum(percent_bps) n from charge_items"))[0].n, 6000);
}
async function byRoute(routes) {
  const s = await ready(c), { job, work } = s, stranger = await c.business(), B = "work-billing", not = { person: stranger, owner: stranger }; await s.agree(job, 100_000);
  await offAndOn({ all, s: routes, owner: s.owner, least: 4, w: c.w, plain: (v) => JSON.parse(JSON.stringify(v).replace(/"[0-9a-f]{32}"/g, '"mark"')), day: async (h) => {
    const { body } = await h.get(B, work), wanted = { action: "create_billing", requestId: uid(), ...s.wanted(body, { agreementBps: 6000, title: "Cobro" }) }, asked = await h.post(B, wanted); assert.equal(asked.status, 200, JSON.stringify(asked.body)); assert.equal(asked.body.id, wanted.requestId); await h.post(B, wanted); await h.get(B, work);
    assert.equal((await h.post(B, { ...wanted, requestId: uid() })).status, 409); assert.equal((await h.get(B, { workId: "nada" })).status, 404); assert.equal((await h.post(B, { ...wanted, requestId: uid(), agreementBps: null })).status, 400);
    for (const r of [await h.get(B, work, not), await h.post(B, { ...wanted, requestId: uid() }, not)]) assert.ok([403, 404].includes(r.status), JSON.stringify(r));
    return [["get", B, work], ["post", B, wanted]];
  } });
}

part("scenes", () => {
  test("a part of what was agreed", () => progress(c)); test("its hours and its expenses", () => spent(c)); test("the lines of its quote", () => quoted(c)); test("another account, another business, somebody who left and whoever only looks", () => roles(c)); test("two at once", () => atOnce(c));
  test("by its route, off and on", async () => byRoute(await all.load('export * as work_billing from "./src/app/api/pro/work-billing/route";')));
});
part("mistakes", () => {
  for (const [what, scene, file, from, to] of [["more than what is left", progress, "billing.ts", "v > 10_000 - billed ? gone()", "v > 10_000 ? gone()"], ["the tax twice", progress, "billing.ts", "Number(s.defaultVat.r) * 10 : 0", "0 : 0"], ["back over what was charged", progress, "charges.ts", " mayStandAgain(ctx, c.id);", ""], ["installments too", progress, "plans.ts", "if (byParts(ctx, job.id))", "if (!job)"], ["charged hours that are voided", spent, "costs.ts", "  lineNotBilled(ctx, line.id);\n", ""], ["a charged expense that changes", spent, "costs.ts", "before.amount_cents !== amount || ", ""], ["half a cent down", quoted, "billing.ts", "(n * TWO + by) / (by * TWO)", "n / by"]])
    test(`noticed: ${what}`, async () => { const k = await comparator({ functions, states, changes: [[file, from, to]], db: c.db }); try { await assert.rejects(scene(k), { code: "ERR_ASSERTION" }); } finally { await k.stop(); } });
});
