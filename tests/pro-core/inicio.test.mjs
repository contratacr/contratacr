// Run: node --test tests/pro-core/inicio.test.mjs
// The home of the business (src/lib/pro/core/home.ts): its first steps, what there is to suggest and what is still to be charged, with its VAT. The same as the database, by its
// routes with the switch off and on, over the same business. No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { at, day, offAndOn, open, whoMay } from "./_abrir.mjs";
import { functions as expenses } from "./_gastos.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { functions as before, ROUTES, states } from "./_listas.mjs";
import { part } from "./_partes.mjs";
import { on, site } from "./_sitio.mjs";

const functions = { ...before, "suppliers.save": expenses["suppliers.save"], "expenses.save": expenses["expenses.save"], // A payment that was corrected before a charge took it has another number in the second table of the database; here it keeps the one it has everywhere else.
  "reports.finance": ({ owner, args }) => ["select r||jsonb_build_object('payments',(select coalesce(jsonb_agg(case when e is null then p else p||jsonb_build_object('id',e) end order by n),'[]'::jsonb) from (select p,n,(select i.entry_id from pro_invoice_payments i where i.user_id=$1 and i.id=(p->>'id')::uuid and exists(select 1 from pro_payment_metadata_changes m where m.canonical_id=i.entry_id and m.changed_at<=i.created_at)) e from jsonb_array_elements(r->'payments') with ordinality x(p,n)) y)) v from (select pro_reports_finance_read($1,$2::date,$3::date) r) z", [owner, args.from ?? null, args.to ?? null]] };
const c = await comparator({ functions, states }); await c.db.exec(ROUTES); after(async () => { on(false); await c.stop(); await c.db.close(); });
const NAMES = ["home-guide", "finance-reports"], DAY = 86_400_000;
const charged = (patch = {}) => ({ kind: "service", productId: null, sku: "", description: "Pintura", unit: "m²", cabys: "", quantity: "1", unitPrice: "1000", discountType: "percent", discount: "0", discountReason: "", taxTreatment: "vat", taxRate: "13", ...patch });
const quoted = () => ({ id: uid(), description: "Pintura", unit: "m²", qtyMilli: 1000, unitPriceCents: 50_000, discountBps: 0, taxBps: 1300, catalogProductId: null });
const issuer = { issuerName: "Negocio de Prueba", issuerIdType: "company", issuerId: "3101000000", issuerEmail: "", issuerPhone: "", issuerAddress: "", issuerActivity: "" };

/** A business with a bit of everything that the home speaks of. */
async function lived(k) {
  const b = await open(k), { owner, go, one, job, done, core } = b, of = k.w.of(owner);
  /** The same row, older, on both sides. */
  const older = async (theirs, ours, id, days, [a, b] = ["id", "id"]) => { const when = Date.now() - days * DAY; await k.q(`alter table ${theirs} disable trigger user`); await k.q(`update ${theirs} set created_at=$2 where ${a}=$1`, [id, new Date(when).toISOString()]); await k.q(`alter table ${theirs} enable trigger user`); await of.sqlOf(`update ${ours} set created_at = ? where ${b} = ?`, when, id); };
  const direct = async (lines, title = "Cobro", clientId = one.id) => { const id = uid(); done(await go("charges.create_direct", { clientId, title, notes: "", lines }, id)); return id; };
  const pay = async (draftId, amountCents, receivedOn) => { const p = await go("charges.payments", { id: draftId }); return done(await go("charges.apply", { draftId, draftRevision: p.draft.revision, revision: p.revision, source: "new", amountCents, receivedOn, method: "sinpe", reference: "Uno" })); };
  return { ...b, of, older, direct, pay, core, job };
}
async function money(k) {
  const { go, no, job, agree, older, direct, pay, done, core, one } = await lived(k), report = (args = {}) => go("reports.finance", args), two = { ...one, id: uid(), name: "Ana Prueba" }; assert.deepEqual((await report()).customers, []);
  await go("clients.save", { mode: "create", revision: core(), row: two });
  // Thirds of a cent, so that the cents of each rate have to be shared.
  const lines = [charged({ quantity: "0.33333", unitPrice: "10.05" }), charged({ quantity: "1.11111", unitPrice: "7.77", taxRate: "4" }), charged({ unitPrice: "3.335", taxRate: "1" }), charged({ taxTreatment: "exempt", taxRate: "0", discountType: "amount", discount: "0.5", discountReason: "Cliente" }), charged({ taxTreatment: "not_subject", taxRate: "0", discount: "12.5" }), charged({ taxTreatment: "pending", taxRate: "0" })];
  const a = await direct(lines), b = await direct([charged({ unitPrice: "2000.55" })], "Otro", two.id), d = await direct([charged({ unitPrice: "77.777", taxRate: "13" }), charged({ unitPrice: "0.05", taxRate: "13" })], "Tres"); await report();
  await job("a"); await agree("a", 100_000); const f = await go("charges.source", { kind: "work", sourceId: "a" }), e = done(await go("charges.create", { kind: "work", sourceId: "a", clientId: f.clientId, fingerprint: f.fingerprint, title: "Trabajo", notes: "", receiver: f.receiver })).id; await report();
  for (const [id, days] of [[a, 31], [b, 60], [d, 95]]) await older("pro_invoice_drafts", "charges", id, days); await older("pro_invoice_drafts", "charges", "a", 90, ["source_id", "source_id"]);
  const v = await report(); assert.deepEqual(v.customers.map((x) => x.openInvoices).sort(), [1, 3]); assert.deepEqual([...new Set(v.vat.map((r) => r.treatment))], ["vat", "exempt", "not_subject", "pending", "source"]);
  await pay(e, 40_000, day(-2)); core(); await pay(b, 226_062, day(-10)); assert.equal((await report()).customers.length, 1); await report({ from: day(-5) }); await report({ to: day(-80) }); await report({ from: day(-92), to: day(-40) });
  // A payment without a charge is not of the list until it says how it came in; one that was taken back is counted apart.
  done(await go("ledger.record", { clientId: one.id, workId: "a", kind: "payment", revision: core(), amountCents: 500, note: "Suelto" })); assert.equal((await report()).paymentTotals.count, 2);
  const loose = (await go("payments.list")).items.find((p) => p.amountCents === 500); done(await go("payments.correct", { id: loose.id, revision: 0, receivedOn: day(-4), method: "cash", reference: "", reason: "Fecha" })); await report();
  const p = await go("charges.payments", { id: e }); done(await go("charges.apply", { draftId: e, draftRevision: p.draft.revision, revision: p.revision, source: "existing", candidateId: loose.id, amountCents: 100 })); assert.equal((await report()).paymentTotals.count, 3);
  done(await go("ledger.record", { clientId: one.id, workId: "a", kind: "payment_void", entryId: loose.id, revision: core(), note: "Rebotó" })); assert.equal((await report()).paymentTotals.reversedCents, 500);
  const s = await go("charges.state", { id: d }); done(await go("charges.archive", { id: d, revision: s.revision, managementRevision: s.managementRevision })); await report();
  await no("reports.finance", {}, [[{ from: day(1), to: day(0) }, "22023"], [{ from: "1999-12-31" }, "22023"], [{ to: "ayer" }, "22023"]]);
}
async function guide(k, web = site(k)) {
  const s = await web.load(NAMES.map((n) => `export * as ${n.replaceAll("-", "_")} from "./src/app/api/pro/${n}/route";`).join("")), b = await lived(k), { owner, go, one, job, done, core, older, direct, of } = b, stranger = await k.business(), not = { person: stranger, owner: stranger };
  const least = async (role) => { const m = await b.member(role); return { person: m.person, owner, role, out: () => Promise.all([k.q("delete from pro_company_members where id=$1", [m.id]), of.sqlOf("delete from members where id = ?", m.id)]) }; };
  const both = async (n, ...as) => offAndOn({ all: web, s, owner, least: n, w: k.w, account: ["pro_home_memory", "pro_products"], day: async (h) => { for (const who of [{}, ...as]) { await h.get("home-guide", {}, who); await h.get("finance-reports", {}, who); } h.body = (await h.get("home-guide")).body; await h.get("home-guide", {}, not); return [["get", "finance-reports", {}], ["get", "home-guide", {}]]; } }).then((h) => h.body);
  const fresh = await both(4); assert.deepEqual(fresh.steps.map((x) => [x.key, x.done]), [["business", false], ["product", false], ["quote", false]]); assert.deepEqual(fresh.suggestions, []);
  // Those of the catalogue, that is not of the object.
  await k.q("insert into pro_products(user_id,id,sku,name,stock,minimum,cost,price,archived) values($1,'p1','','Rodillo',0,0,0,0,false)", [owner]);
  for (const name of ["Sin Datos", "Sin Nada"]) await go("clients.save", { mode: "create", revision: core(), row: { ...one, id: uid(), name, email: "", phone: "" } });
  await go("issuer.save", { revision: 0, issuer }); const quote = async () => { const x = await go("quotes.context", { clientId: one.id }), id = uid(); done(await go("quotes.save", { estimateId: id, revision: 0, clientId: one.id, clientFingerprint: x.clientFingerprint, source: x.source, issuer: x.issuer, title: "Pintar", notes: "", currency: "CRC", validUntil: null, refreshClient: false, lines: [quoted()] })); return { id, ...done(await go("quotes.share", { estimateId: id, estimateRevision: 1, email: null })) }; };
  const waits = await quote(), new_ = await quote(), yes = await quote(); void new_; await of.sqlOf("drop trigger quote_versions_fixed"); await older("pro_private_estimate_publications", "quote_versions", waits.id, 5, ["estimate_id", "quote_id"]); await older("pro_private_estimate_publications", "quote_versions", yes.id, 6, ["estimate_id", "quote_id"]); done(await go("quotes.answer", { publicationId: yes.publicationId, method: null }));
  await job("hecho", { stage: "completed" }); await job("cobrado", { stage: "completed" }); await job("cita", { start: at(2, "09:00"), end: at(2, "10:00") });
  done(await go("charges.save_settings", { revision: 0, defaults: { saleCondition: "credit", creditDays: 1, paymentMethod: "sinpe", dateMode: "today", notes: "" } })); const due = await direct([charged()], "Vencido"), later = await direct([charged()], "Todavía no"); void later;
  await k.q("update pro_invoice_preparation set planned_date=$2 where draft_id=$1", [due, day(-6)]); await of.sqlOf("update charges set preparation = json_set(preparation, '$.plannedDate', ?) where id = ?", day(-6), due);
  const shop = uid(); done(await go("suppliers.save", { id: shop, revision: 0, name: "Ferretería", identification: "", email: "", phone: "", archived: false })); for (const [concept, n] of [["Pintura", -3], ["Vieja", -70]]) done(await go("expenses.save", { id: uid(), supplierId: shop, date: day(n), dueDate: null, concept, amountCents: 100, revision: (await go("expenses.page")).revision }));
  const team = await both(4); assert.ok(team.suggestions.some((x) => x.kind === "team_invite")); const helper = await least("member"), manager = await least("manager"), looks = await least("read_only"), v = await both(8, helper, manager, looks), kinds = new Set(v.suggestions.map((x) => x.kind));
  assert.deepEqual([...kinds].sort(), ["customer_without_contact", "expense_without_receipt", "invoice_overdue", "product_without_price", "project_without_invoice", "quote_accepted", "quote_waiting"]); assert.equal(v.suggestions.find((x) => x.kind === "invoice_overdue").days, 5); assert.equal(v.suggestions.filter((x) => x.kind === "expense_without_receipt").length, 1);
  // The object itself does not tell a helper what only the finances may see.
  const seen = await of.ask(k.call(helper.person, owner, "guide.home", {})); assert.equal(seen.ok, true); const { suggestions } = seen.result ?? seen.data ?? seen.value; assert.deepEqual(["invoice_overdue", "project_without_invoice", "expense_without_receipt"].map((n) => suggestions[n].length), [0, 0, 0]);
  await Promise.all([helper.out(), manager.out(), looks.out()]);
}
/** An appointment of tomorrow that nobody confirmed. */
async function tomorrow(k) {
  const web = site(k), s = await web.load(`export * as home_guide from "./src/app/api/pro/home-guide/route";`), b = await open(k), asked = await b.asked(); void asked;
  for (const [id, start] of [[uid(), at(1, "09:00")]]) { const person = await k.account({ name: "Quien Pide", email: `q${uid()}@example.test` }), v = await k.step(person, b.owner, "bookings.create", { id, service: "Podar", durationMinutes: 60, locationKind: "agree", locationText: "", note: "", start, preferredDay: null, preference: "" }); assert.equal(typeof v, "object", v); await k.q("update pro_appointment_requests set status='requested' where id=$1", [id]); await k.w.of(b.owner).sqlOf("update requests set status = 'requested' where id = ?", id); }
  const v = await offAndOn({ all: web, s, owner: b.owner, least: 1, w: k.w, account: ["pro_home_memory", "pro_products"], day: async (h) => { h.body = (await h.get("home-guide")).body; return [["post", "home-guide", {}]]; } }); assert.equal(v.body.suggestions.filter((x) => x.kind === "appointment_tomorrow").length, 1);
}
part("scenes", () => {
  test("what is still to be charged, what came in and its VAT", () => money(c)); test("the steps and the suggestions, off and on", () => guide(c)); test("an appointment of tomorrow", () => tomorrow(c));
  test("another account, somebody without the permission and somebody who left", async () => { const b = await open(c); await whoMay(c, b.owner, [["guide.home", {}, "read_only"], ["reports.finance", {}, "manager"]], ["clients", "charges"]); });
});
part("mistakes", () => {
  for (const [what, scene, from, to] of [["a charge put away counts", money, "where c.archived = 0`", "`"], ["the cents of a rate", money, ".slice(0, extra)) r.tax++", ".slice(0, 0)) r.tax++"], ["thirty days", money, "age <= 60", "age < 60"], ["a payment taken back", money, "collectedCents: sum(0)", "collectedCents: sum(0) + sum(1)"], ["the days of credit", guide, "moved(c.planned, c.credit)", "c.planned"], ["finances for everybody", guide, "s.finance && !internal(ctx)", "false"], ["one that was answered waits", guide, "in ('awaiting_claim', 'shared')", "in ('awaiting_claim', 'shared', 'accepted')"]])
    test(`noticed: ${what}`, async () => { const k = await comparator({ functions, states, changes: [["home.ts", from, to]], db: c.db }); try { await assert.rejects(scene(k), { code: "ERR_ASSERTION" }); } finally { on(false); await k.stop(); } });
});
