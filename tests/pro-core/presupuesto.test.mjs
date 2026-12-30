// Run: node --test tests/pro-core/presupuesto.test.mjs
// The budget of a job by codes (src/lib/pro/core/budget.ts and budget-extras.ts): codes, what each cost is assigned to, markup and VAT, what the client is shown and
// the codes of an accepted quote. The same as the functions of the database, and the same by its routes with the switch off and on. No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { offAndOn, open, whoMay } from "./_abrir.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { make } from "./_indice.mjs";
import { part } from "./_partes.mjs";
import { functions, ROUTES, states } from "./_presupuesto.mjs";
import { on, site } from "./_sitio.mjs";

const c = await comparator({ functions, states }); await c.db.exec(ROUTES);
const without = (side) => async (first, owner) => ({ ...(await states[side](first, owner)), notices: [] }), web = await comparator({ functions, states: { postgres: without("postgres"), object: without("object") }, db: c.db, index: true }); await make(web.w.datos);
const all = site(web); globalThis[Symbol.for("__cloudflare-context__")].env.DATOS_D1 = web.w.datos; after(async () => { on(false); await c.stop(); await web.stop(); await c.db.close(); });
const day = (n) => new Date(Date.now() - 6 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const VAT = ["01", "02", "03", "04", "08", "09", "10", "11"];

async function lived(k) {
  const s = await open(k), { owner, go, no } = s, asked = await s.asked(), job = asked.job, clientId = asked.clientId, work = { workId: job };
  const costs = async () => (await go("costs.read", { clientId, workId: job })).revision;
  const hour = async (minutes, hourlyCostCents, note) => { const id = uid(); s.done(await go("costs.add_time", { clientId, workId: job, revision: await costs(), date: day(-1), minutes, hourlyCostCents, note }, id)); return id; };
  const revision = async () => (await go("budget.overview", work)).revision;
  const put = async (action, more, id) => go(`budget.${action}`, { clientId, workId: job, revision: await revision(), ...more }, id);
  const empty = await go("budget.overview", work); assert.equal(empty.revision, 0); assert.equal(empty.summary.plannedCents, null); assert.equal(await go("budget.overview", { workId: "nada" }), "42501");
  const group = uid(), item = uid(), other = uid(), first = uid();
  await k.twice(owner, owner, "budget.save_group", { clientId, workId: job, revision: 0, id: group, code: "G001", title: "Obra gris" }, first);
  s.done(await put("save_item", { id: item, code: "001", title: "Cemento", parentId: group, plannedCents: 100_000 }));
  s.done(await put("save_item", { id: other, code: "002", title: "Suelto", parentId: null, plannedCents: 5 }));
  const base = { clientId, workId: job, revision: await revision(), id: uid(), code: "003", title: "x", parentId: null, plannedCents: 1 };
  await no("budget.save_item", base, [[{ revision: 0 }, "40001"], [{ clientId: "otro" }, "40001"], [{ code: "a b" }, "22023"], [{ title: "  " }, "22023"], [{ plannedCents: -1 }, "22023"], [{ plannedCents: 9_000_000_000_001 }, "22023"], [{ parentId: other }, "40001"], [{ code: "001" }, "23505"], [{ id: group, code: "G001" }, "40001"]]);
  await no("budget.archive", { clientId, workId: job, revision: await revision(), id: group }, [[{}, "40001"], [{ id: uid() }, "40001"]]);
  // What it cost: an hour with its price and one without.
  const priced = await hour(90, 3_333, "Medición"), unknown = await hour(30, null, "Sin precio");
  const source = async (id) => (await go("budget.cost", { workId: job, kind: "time", code: id })).item;
  const one = await source(priced); assert.equal(one.amountCents, 5_000);
  const assign = { source: { kind: "time", id: priced, fingerprint: one.fingerprint }, codeId: item };
  await no("budget.assign", { clientId, workId: job, revision: await revision(), ...assign }, [[{ codeId: group }, "40001"], [{ source: { ...assign.source, fingerprint: "0".repeat(32) } }, "40001"], [{ source: { ...assign.source, id: uid() } }, "40001"]]);
  const assigned = uid(); s.done(await put("assign", assign, assigned)); assert.equal((await go("budget.action", { actionId: assigned })).receipt.result.assignment.codeId, item); assert.equal((await go("budget.action", { actionId: uid() })).receipt, null);
  const loose = await source(unknown); s.done(await put("assign", { source: { kind: "time", id: unknown, fingerprint: loose.fingerprint }, codeId: other }));
  const frame = await go("budget.overview", work); assert.equal(frame.summary.actualCents, 5_000); assert.equal(frame.summary.unknownCount, 1); assert.equal(frame.suggestedItemCode, "003");
  await go("budget.codes", work); await go("budget.codes", { workId: job, kind: "item", q: "cem" }); await go("budget.code", { workId: job, code: group }); await go("budget.costs", work); await go("budget.costs", { workId: job, code: group }); await go("budget.costs", { workId: job, code: "unassigned" }); await go("budget.history", work);
  assert.equal(await go("budget.codes", { workId: job, after: item }), "22023"); assert.equal(await go("budget.codes", { workId: job, after: item, revision: 1, fingerprint: frame.fingerprint }), "40001");
  // Pages: more than twenty codes.
  for (let n = 10; n < 32; n++) s.done(await put("save_item", { id: uid(), code: `P${n}`, title: `Partida ${n}`, parentId: null, plannedCents: n }));
  const page = await go("budget.codes", work); await go("budget.codes", { workId: job, after: page.nextCursor, revision: page.revision, fingerprint: page.fingerprint }); const past = await go("budget.history", work); await go("budget.history", { workId: job, after: past.nextCursor });
  s.done(await put("archive", { id: other })); await go("budget.codes", { workId: job, status: "archived" }); s.done(await put("restore", { id: other }));

  // Markup, VAT and what is heading where. Half a cent goes up, and large amounts stay whole.
  const big = uid(); s.done(await put("save_item", { id: big, code: "BIG", title: "Enorme", parentId: group, plannedCents: 9_000_000_000_000 }));
  const extra = async () => (await go("budget.forecast", work)).revision;
  for (const [n, vatCode] of VAT.entries()) s.done(await go("budget.price", { workId: job, revision: await extra(), codeIds: [other], markupBp: 1000 + n, vatCode }));
  s.done(await go("budget.price", { workId: job, revision: await extra(), codeIds: [big], markupBp: 100_000, vatCode: "08" }));
  s.done(await go("budget.price", { workId: job, revision: await extra(), codeIds: [item], markupBp: 1_550, vatCode: "09" }));
  await no("budget.price", { workId: job, revision: await extra(), codeIds: [item], markupBp: 0, vatCode: null }, [[{ codeIds: [group] }, "40001"], [{ codeIds: [] }, "22023"], [{ markupBp: 100_001 }, "22023"], [{ vatCode: "05" }, "22023"], [{ revision: 0 }, "40001"]]);
  const forecast = await go("budget.forecast", work); assert.equal(forecast.rows.find((r) => r.codeId === big).saleCents, 99_000_000_000_000); assert.equal(forecast.customerName, "Quien Pide");

  // Its client sees it only when the business shares it.
  const ask = { requestId: asked.id }, theirs = (who = asked.person) => k.step(who, owner, "bookings.budget", ask), stranger = await k.account({ name: "Ajena" });
  assert.deepEqual(await theirs(), { visible: false });
  s.done(await go("budget.share", { workId: job, revision: await extra() })); const seen = await theirs(); assert.equal(seen.visible, true); assert.equal(JSON.stringify(seen).includes("markup"), false); assert.equal(await theirs(stranger), null);
  s.done(await put("save_item", { id: item, code: "001", title: "Cemento", parentId: group, plannedCents: 200_000 })); assert.equal((await go("budget.forecast", work)).share.stale, true);
  s.done(await go("budget.share", { workId: job, revision: await extra() })); const share = (await go("budget.forecast", work)).share;
  await no("budget.revoke", { workId: job, revision: await extra(), shareId: share.id }, [[{ shareId: uid() }, "40001"]]);
  s.done(await go("budget.revoke", { workId: job, revision: await extra(), shareId: share.id })); assert.deepEqual(await theirs(), { visible: false }); await go("budget.forecast", work);
  s.done(await go("budget.share", { workId: job, revision: await extra() }));
  return { s, job, clientId, asked, group, item, put, extra, hour };
}

/** From an accepted quote, and from the library of the account. */
async function agreed(k) {
  const s = await open(k), { owner, go, no, one } = s, job = await s.job("trabajo-1"), work = { workId: job };
  await go("issuer.save", { revision: 0, issuer: { issuerName: "Negocio de Prueba", issuerIdType: "company", issuerId: "3101000000", issuerEmail: "ventas@example.test", issuerPhone: "2222-0000", issuerAddress: "Atenas", issuerActivity: "4330.0" } });
  const from = await go("quotes.context", { clientId: one.id }), line = (description, more = {}) => ({ id: uid(), description, unit: "Sp", qtyMilli: 1_500, unitPriceCents: 3_333, discountBps: 250, taxBps: 1300, catalogProductId: null, ...more });
  const args = { estimateId: uid(), revision: 0, clientId: one.id, clientFingerprint: from.clientFingerprint, source: null, issuer: from.issuer, title: "Remodelación", notes: "", currency: "CRC", validUntil: null, refreshClient: false, lines: [line("Pintura", { group: "Sala", unitCostCents: 1_001 }), line("Mano de obra", { group: "Sala", unitCostCents: 3_000, taxBps: 50 }), line("Limpieza", { taxBps: 0 }), line("Extra", { group: "Cocina", unitCostCents: 0, taxBps: 700 })] };
  const { estimate } = s.done(await go("quotes.save", args)); assert.equal((await go("budget.sync_read", work)).sources.length, 0);
  s.done(await go("quotes.record", { estimateId: args.estimateId, estimateRevision: estimate.revision, method: "signed_paper", acceptedByName: "Clienta Prueba", acceptedOn: day(0), evidenceNote: "Firmó el presupuesto impreso", workId: job }));
  const read = await go("budget.sync_read", work), from_ = read.sources[0]; assert.equal(from_.itemCount, 4);
  const apply = { workId: job, revision: 0, sourceKind: "estimate", sourceId: from_.id };
  await no("budget.sync_apply", apply, [[{ revision: 1 }, "40001"], [{ sourceId: uid() }, "40001"], [{ sourceKind: "change" }, "40001"]]);
  const made = await k.twice(owner, owner, "budget.sync_apply", apply); assert.equal(made.created, 6);
  assert.equal(await go("budget.sync_apply", { ...apply, revision: made.revision }), "40001"); await go("budget.sync_read", work); await go("budget.forecast", work); await go("budget.codes", work);

  // The library stays in the database: its rows arrive with the request.
  const library = async (input) => (await k.q("select pro_cost_codes_mutate($1,$2::jsonb) v", [owner, { actionId: uid(), revision: (await k.q("select pro_cost_codes_read($1,'{\"view\":\"library\",\"status\":\"all\"}') v", [owner]))[0].v.revision, ...input }]))[0].v;
  const g = uid(), a = uid(), b = uid(), saved = (id, kind, code, title, parentId, more = {}) => ({ action: "save", id, kind, code, title, parentId, unit: null, vatCode: null, markupBp: null, ...more });
  await library(saved(g, "group", "L1", "De la biblioteca", null)); await library(saved(a, "item", "L1.1", "Nueva", g, { vatCode: "08", markupBp: 2000 })); await library(saved(b, "item", "COT-001", "Ya estaba", null, { markupBp: 10 }));
  const rows = (await k.q("select id::text id,kind,code,title,parent_id::text \"parentId\",vat_code \"vatCode\",markup_bp \"markupBp\",archived from pro_cost_code_library where owner_id=$1", [owner]));
  const extra = (await go("budget.forecast", work)).revision, budgetRevision = (await go("budget.overview", work)).revision;
  const took = s.done(await go("budget.apply_library", { workId: job, revision: extra, budgetRevision, libraryIds: [a, b], library: rows })); assert.deepEqual([took.created, took.linked, took.skipped], [2, 1, 0]);
  await go("budget.overview", work); await go("budget.codes", work);
  return { s, job };
}

async function roles(k) {
  const s = await open(k), job = await s.job("trabajo-1"), clientId = s.one.id, id = uid(), work = { workId: job }; s.done(await s.go("budget.save_group", { clientId, workId: job, revision: 0, id, code: "G001", title: "Obra" }));
  const m = { clientId, workId: job, revision: 1 };
  await whoMay(k, s.owner, [...["budget.overview", "budget.codes", "budget.costs", "budget.history", "budget.forecast", "budget.sync_read"].map((n) => [n, work, "manager"]), ["budget.code", { ...work, code: id }, "manager"], ["budget.cost", { ...work, kind: "time", code: uid() }, "manager"], ["budget.action", { actionId: uid() }, "manager"], ["budget.save_group", { ...m, id: uid(), code: "G002", title: "x" }, "manager"], ["budget.save_item", { ...m, id: uid(), code: "001", title: "x", parentId: null, plannedCents: 1 }, "manager"], ["budget.archive", { ...m, id }, "manager"], ["budget.restore", { ...m, id }, "manager"], ["budget.share", { ...work, revision: 0 }, "manager"], ["budget.price", { ...work, revision: 0, codeIds: [id], markupBp: 1, vatCode: null }, "manager"], ["budget.sync_apply", { ...work, revision: 1, sourceKind: "estimate", sourceId: uid() }, "manager"]], ["budget_codes", "budget_actions", "budget_shares", "budget_syncs"]);
}

/** By its routes, off and on: the same answers, whoever should not see costs does not, and without an answer of the object a clear error. */
async function byRoute(routes) {
  const o = await open(web), { owner } = o, asked = await o.asked(), job = asked.job, stranger = await web.account({ name: "Ajena" }), out = await o.member("admin", "Quien Salió"), only = await o.member("member", "Solo Trabaja"), B = "work-budget", F = "work-budget-forecast", S = "work-budget-sync", work = { workId: job };
  const as = { person: asked.person, owner: asked.person }, not = { person: stranger, owner: stranger }, ask = { requestId: asked.id }, group = uid(), item = uid();
  const then = await offAndOn({ all: routes, s: routes.routes, owner, least: 9, w: web.w, account: ["pro_client_preview_actor", "pro_cost_code_library"], plain: (v) => JSON.parse(JSON.stringify(v).replace(/\d{4}-\d\d-\d\dT[^"]+/g, "at").replace(/[0-9a-f]{32,64}/g, "hash").replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "#")), day: async (h) => {
    const base = { clientId: asked.clientId, workId: job };
    assert.equal((await h.get(B, { view: "overview", ...work })).body.revision, 0);
    const first = { action: "save_group", actionId: uid(), ...base, revision: 0, id: group, code: "G001", title: "Obra" };
    for (const r of [await h.post(B, first), await h.post(B, first), await h.post(B, { action: "save_item", actionId: uid(), ...base, revision: 1, id: item, code: "001", title: "Cemento", parentId: group, plannedCents: 123_456 })]) assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await h.post(B, { ...first, actionId: uid() })).status, 409);
    await h.get(B, { view: "overview", ...work }); await h.get(B, { view: "codes", ...work }); await h.get(B, { view: "code", ...work, id: item }); await h.get(B, { view: "costs", ...work }); await h.get(B, { view: "history", ...work }); await h.get(B, { view: "action", actionId: first.actionId });
    assert.equal((await h.post(F, { action: "price", actionId: uid(), workId: job, revision: 0, codeIds: [item], markupBp: 1500, vatCode: "08" })).status, 200);
    assert.equal((await h.post(F, { action: "share", actionId: uid(), workId: job, revision: 1 })).status, 200);
    await h.get(F, work); await h.get(S, work); assert.equal((await h.get(F, ask, as)).body.visible, true);
    // Somebody else, at the business and as a client; and whoever asked for the job does not see costs.
    for (const r of [await h.get(B, { view: "overview", ...work }, not), await h.get(F, work, not), await h.get(F, ask, not), await h.get(S, work, not), await h.get(B, { view: "overview", ...work }, as), await h.post(F, { action: "share", actionId: uid(), workId: job, revision: 2 }, as)]) assert.ok([403, 404].includes(r.status), JSON.stringify(r));
    return [["get", B, { view: "overview", ...work }], ["get", F, work], ["get", F, ask, as], ["get", S, work], ["post", B, first], ["post", F, { action: "share", actionId: uid(), workId: job, revision: 2 }]];
  } });
  on(true);
  await web.w.of(owner).sqlOf("update members set active = 0 where person = ?", out.person);
  for (const who of [{ person: out.person, owner, role: "admin" }, { person: only.person, owner, role: "member" }]) for (const r of [await then.get(B, { view: "overview", ...work }, who), await then.get(F, work, who), await then.get(S, work, who), await then.post(F, { action: "share", actionId: uid(), workId: job, revision: 2 }, who)]) assert.equal(r.status, 403, JSON.stringify(r));
  on(false);
}

part("scenes", () => {
  test("codes, costs, pages, markup, VAT and what the client is shown", async () => { await lived(c); });
  test("from an accepted quote and from the library", async () => { await agreed(c); });
  test("another account, another business, somebody who left and whoever only looks", async () => { await roles(c); });
  test("by its routes, off and on", async () => { const routes = await all.load(["work-budget", "work-budget-forecast", "work-budget-sync"].map((n) => `export * as ${n.replaceAll("-", "_")} from "./src/app/api/pro/${n}/route";`).join("")); await byRoute({ ...all, routes }); });
});
part("mistakes", () => {
  for (const [what, scene, file, from, to] of [["an unknown hour as zero", lived, "budget.ts", "e.hourly_cents === null ? e.minutes : 0", "0"], ["half a cent down", lived, "budget-extras.ts", "BigInt(of / 2)", "BigInt(0)"], ["shared without being asked", lived, "budget-extras.ts", "if (!share) return { visible: false };", "if (!share) return { visible: true };"], ["the sale planned where there is a cost", agreed, "budget-extras.ts", "planned: cost ?? net,", "planned: net,"]])
    test(`noticed: ${what}`, async () => { const k = await comparator({ functions, states, changes: [[file, from, to]], db: c.db }); try { await assert.rejects(scene(k), { code: "ERR_ASSERTION" }); } finally { await k.stop(); } });
});
