// Run: node --test tests/pro-core/planes.test.mjs
// The installment plan of a job (src/lib/pro/core/plans.ts): what is written, what covers each installment, its charge, what its client sees and accepts, the late ones
// and their reminders. The same as the functions of the database, and the same by its routes with the switch off and on. No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { at, day, offAndOn, open, whoMay } from "./_abrir.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { make } from "./_indice.mjs";
import { part } from "./_partes.mjs";
import { functions, ROUTES, states } from "./_planes.mjs";
import { on, site } from "./_sitio.mjs";

const c = await comparator({ functions, states }); await c.db.exec(ROUTES);
const without = (side) => async (first, owner) => ({ ...(await states[side](first, owner)), notices: [] }), web = await comparator({ functions, states: { postgres: without("postgres"), object: without("object") }, db: c.db, index: true }); await make(web.w.datos);
const all = site(web); globalThis[Symbol.for("__cloudflare-context__")].env.DATOS_D1 = web.w.datos; after(async () => { on(false); await c.stop(); await web.stop(); await c.db.close(); });
const VIEW = { showUpdates: true, showDailyLogs: true, showFiles: true, welcomeText: null };
const auto = (more = {}) => ({ totalCents: 100_000, downPaymentCents: 10_000, downPaymentDate: day(-40), schedule: { mode: "auto", frequency: "monthly", count: 3, firstDue: day(-35) }, feeCents: 0, lateFeeCents: 500, terms: "  Sin intereses  ", ...more });
const item = (amountCents, more = {}) => ({ amountCents, dueDate: null, milestoneId: null, taskId: null, ...more });
const custom = (items, more = {}) => ({ totalCents: items.reduce((n, i) => n + i.amountCents, 0), downPaymentCents: 0, downPaymentDate: null, schedule: { mode: "custom", items }, feeCents: 1000, lateFeeCents: 0, terms: "", ...more });

async function lived(k) {
  const s = await open(k), { owner, go, no } = s, asked = await s.asked(), job = asked.job, { person } = asked, theirs = (command, args, who = person, id) => k.step(who, owner, command, args, id), other = await k.account({ name: "Otra Persona" });
  const clientId = asked.clientId, revision = async () => (await go("clients.page")).revision, money = async (kind, amountCents, more = {}) => s.done(await go("ledger.record", { clientId, workId: job, kind, revision: await revision(), amountCents, ...more }));
  await money("agreement", 120_000); await money("payment", 5_000, { note: "Antes del plan" });
  const planId = uid(), work = { workId: job };
  assert.equal((await go("plans.read", work)).plan, null); assert.equal((await go("plans.notices", work)).active, false); assert.equal(await go("plans.read", { workId: "nada" }), "P0002");
  const made = { workId: job, planId, ...auto() };
  await no("plans.create", made, [[{ workId: "nada" }, "42501"], [{ totalCents: 99 }, "22023"], [{ downPaymentCents: 100_000 }, "22023"], [{ downPaymentDate: null }, "22023"], [{ downPaymentDate: day(-20) }, "22023"], [{ feeCents: -1 }, "22023"], [{ terms: "x".repeat(1001) }, "22023"], [{ schedule: { mode: "auto", frequency: "daily", count: 3, firstDue: day(1) } }, "22023"], [{ schedule: { mode: "auto", frequency: "weekly", count: 61, firstDue: day(1) } }, "22023"], [{ schedule: { mode: "otro" } }, "22023"], [{ schedule: { mode: "custom", items: [item(1, { dueDate: day(1) })] } }, "22023"], [{ totalCents: 100_000, downPaymentCents: 0, downPaymentDate: null, schedule: { mode: "custom", items: [item(100_000)] } }, "22023"], [{ schedule: { mode: "custom", items: [item(90_000, { milestoneId: uid() })] } }, "22023"], [{ schedule: { mode: "custom", items: [item(90_000, { taskId: uid() })] } }, "22023"], [{ otra: 1 }, "22023"]]);
  const key = uid(), first = (await k.twice(owner, owner, "plans.create", made, key)).plan;
  assert.equal(first.appliedCents, 0, "what was paid before is not of the plan"); assert.equal(first.items.length, 4); await no("plans.create", made, [[{ planId: uid() }, "40001"]]);
  await money("payment", 25_000, { note: "Abono" }); const after = (await go("plans.read", work)).plan; assert.equal(after.appliedCents, 25_000); assert.equal((await go("plans.notices", work)).awaitingAcceptance, true);
  assert.equal(await go("plans.edit", { workId: job, planId, revision: 1, ...auto() }), "22023", "nothing changed"); await no("plans.edit", { workId: job, planId, revision: 1, ...auto({ lateFeeCents: 700 }) }, [[{ revision: 2 }, "40001"], [{ planId: uid() }, "42501"]]);
  s.done(await go("plans.edit", { workId: job, planId, revision: 1, ...auto({ lateFeeCents: 700 }) }));
  // The client sees it only when the business shows it.
  const ask = { requestId: asked.id }; assert.deepEqual(await theirs("bookings.plan", ask), { visible: false });
  s.done(await go("views.save", { workId: job, revision: 0, ...VIEW, showPaymentPlan: true }));
  const seen = await theirs("bookings.plan", ask); assert.equal(seen.plan.canAccept, true); assert.equal(await theirs("bookings.plan", ask, other), "P0002");
  const accept = { requestId: asked.id, planId, revision: 2, contentHash: seen.plan.contentHash };
  await no("bookings.accept_plan", accept, [[{ revision: 1 }, "40001"], [{ contentHash: "0".repeat(64) }, "40001"], [{ contentHash: "x" }, "22023"], [{ planId: uid() }, "42501"]], theirs);
  assert.equal(await theirs("bookings.accept_plan", accept, other), "42501"); assert.equal(await go("bookings.accept_plan", accept), "42501");
  await k.twice(person, owner, "bookings.accept_plan", accept); assert.equal(await theirs("bookings.accept_plan", accept), "40001");
  // Its charge: once, and while it stands the plan does not change.
  const billing = { workId: job, planId, revision: 2, seq: 1, language: "es" }, charged = uid(), v = await k.twice(owner, owner, "plans.invoice", billing, charged); assert.equal(v.draftId, charged);
  s.done(await go("charges.read", { id: charged })); await no("plans.invoice", billing, [[{}, "23505"], [{ seq: 9 }, "22023"], [{ language: "fr" }, "22023"]]);
  assert.equal(await go("plans.edit", { workId: job, planId, revision: 2, ...auto() }), "22023"); assert.equal(await go("plans.cancel", { workId: job, planId, revision: 2, reason: "Ya no" }), "22023");
  const state = await go("charges.state", { id: charged }); s.done(await go("charges.archive", { id: charged, revision: state.revision, managementRevision: state.managementRevision }));
  assert.equal((await go("plans.read", work)).plan.items[1].invoiceDraftId, null);
  s.done(await go("plans.invoice", { ...billing, seq: 2 }));
  const put = await go("charges.state", { id: charged }); s.done(await go("charges.restore", { id: charged, revision: put.revision, managementRevision: put.managementRevision }));
  assert.equal((await go("plans.read", work)).plan.items[1].invoiceDraftId, charged);
  // Paid from its charge: the money is of the job, and so it covers the plan too.
  const paying = await go("charges.payments", { id: charged }); assert.equal(paying.draft.workId, job); s.done(await go("charges.apply", { draftId: charged, draftRevision: paying.draft.revision, revision: paying.revision, source: "new", amountCents: 1_000, receivedOn: day(0), method: "cash", reference: "" }));
  assert.equal((await go("plans.read", work)).plan.appliedCents, 26_000); s.done(await go("charges.payments", { id: charged })); s.done(await go("jobs.overview", { workId: job, part: "finance" }));
  // Late ones: what is said, and the reminders, once each.
  const late = await go("plan_reminders.read", {}); assert.ok(late.summary.lateCount > 0); assert.equal((await go("plan_reminders.read", work)).rows.length, late.rows.length); assert.equal(await go("plan_reminders.read", { workId: "nada" }), "P0002");
  const ready = await go("plan_reminders.prepare", {}); assert.ok(ready.created > 0); assert.equal((await go("plan_reminders.prepare", work)).created, 0); assert.equal(await go("plan_reminders.prepare", { workId: "nada" }), "42501");
  const told = await go("plan_reminders.tell_clients", { today: day(0) }); assert.ok(told > 0); assert.equal(await go("plan_reminders.tell_clients", { today: day(0) }), 0);
  const notices = await go("notices.page", { view: "all", after: null }); assert.ok(notices.items.some((i) => i.event === "invoice_overdue"));
  return { s, job, planId, asked, work, ask, theirs, other };
}

/** By a milestone and by a task, a plan about to be due, and the one that is cancelled. */
async function linked(k) {
  const s = await open(k), { go, no } = s, job = await s.job("trabajo-1"), work = { workId: job }, milestoneId = uid(), task = await s.task(job, "Terminar"), planId = uid();
  s.done(await go("milestones.save", { workId: job, revision: 0, milestoneId, title: "Entrega", date: day(2), notes: "" }));
  const items = [item(20_000, { dueDate: day(1) }), item(30_000, { milestoneId }), item(50_000, { taskId: task })];
  await no("plans.create", { workId: job, planId, ...custom(items) }, [[{ schedule: { mode: "custom", items: [item(60_000, { dueDate: day(5) }), item(40_000, { dueDate: day(1) })] } }, "22023"]]);
  s.done(await go("plans.create", { workId: job, planId, ...custom(items) })); assert.equal((await go("plans.notices", work)).upcomingCount, 2);
  s.done(await go("jobtasks.complete", { workId: job, taskId: task, revision: 1 })); assert.equal((await go("plans.read", work)).plan.items[2].dueDate, day(0));
  s.done(await go("notices.page", { view: "all", after: null }));
  // A client with e-mail and phone: the e-mail and the SMS wait for whoever sends them, once.
  const ready = await go("plan_reminders.prepare", {}); assert.ok(ready.email > 0 && ready.sms > 0);
  const queue = await go("plan_reminders.queue", {}); assert.equal(queue.length, ready.email + ready.sms);
  for (const [n, row] of queue.entries()) s.done(await go("plan_reminders.mark", { id: row.id, status: n ? "sandbox_sent" : "failed", providerRef: n ? "prueba-1" : null }));
  assert.equal(await go("plan_reminders.mark", { id: queue[0].id, status: "sandbox_sent", providerRef: null }), "40001"); assert.equal((await go("plan_reminders.read", {})).reminders.length, ready.created);
  s.done(await go("plans.cancel", { workId: job, planId, revision: 1, reason: " Se acordó otra cosa " })); assert.equal((await go("plans.read", work)).cancelledPlans.length, 1); assert.equal((await go("plans.notices", work)).active, false);
  assert.equal(await go("plans.cancel", { workId: job, planId, revision: 1, reason: "Otra vez" }), "40001");
  s.done(await go("plans.create", { workId: job, planId: uid(), ...custom(items) })); assert.equal(await go("plans.create", { workId: job, planId, ...custom(items) }), "40001");
}

async function roles(k) {
  const s = await open(k), job = await s.job("trabajo-1"), planId = uid(); await s.go("plans.create", { workId: job, planId, ...auto() });
  const going = { workId: job, planId, revision: 1 };
  await whoMay(k, s.owner, [["plans.read", { workId: job }, "read_only"], ["plans.notices", { workId: job }, "read_only"], ["plans.create", { workId: job, planId: uid(), ...auto() }, "manager"], ["plans.edit", { ...going, ...auto({ terms: "x" }) }, "manager"], ["plans.cancel", { ...going, reason: "x" }, "manager"], ["plans.invoice", { ...going, seq: 1, language: "es" }, "manager"], ["plan_reminders.read", {}, "read_only"], ["plan_reminders.prepare", {}, "manager"], ["plan_reminders.queue", {}, "manager"], ["plan_reminders.mark", { id: uid(), status: "failed", providerRef: null }, "manager"]], ["plans", "plan_revisions", "plan_history", "plan_reminders", "charges"]);
}

/** Whoever accepted a plan deletes their account: what they accepted and were told goes; the plan is of the business. */
async function forgotten(k) {
  const { s, asked } = await lived(k), of = k.w.of(s.owner), count = async () => (await of.sqlOf("select (select count(*) from plans) plans, (select count(*) from plan_acceptances) accepted, (select count(*) from plan_client_notices) told, (select count(*) from plan_charges) charged"))[0];
  const before = await count(); assert.ok(before.accepted && before.told); await of.accountDeleted({ owner: s.owner, person: asked.person });
  assert.deepEqual(await count(), { ...before, accepted: 0, told: 0 });
}

/** By its routes, off and on: the same answers, the client only what is theirs, and without an answer of the object a clear error. */
async function byRoute(routes) {
  const o = await open(web), { owner } = o, asked = await o.asked(), job = asked.job, stranger = await web.account({ name: "Ajena" }), out = await o.member("admin", "Quien Salió"), P = "payment-plan", R = "payment-plan-reminders", work = { workId: job };
  o.done(await o.go("views.save", { workId: job, revision: 0, ...VIEW, showPaymentPlan: true }));
  const as = { person: asked.person, owner: asked.person }, not = { person: stranger, owner: stranger }, ask = { requestId: asked.id }, planId = uid();
  const then = await offAndOn({ all: routes, s: routes.routes, owner, least: 9, w: web.w, account: ["pro_document_branding_for_print", "pro_client_preview_actor"], plain: (v) => JSON.parse(JSON.stringify(v).replace(/\d{4}-\d\d-\d\dT[^"]+/g, "at").replace(/[0-9a-f]{64}/g, "hash").replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "#").replace(/nonce[-=]\\?"?[\w+/=-]+/g, "nonce").replace(/\d{1,2}:\d\d(\s|\u00a0|\u202f)?[ap]\.\s?m\./g, "hour")), day: async (h) => {
    assert.equal((await h.get(P, work)).body.plan, null);
    const made = await h.post(P, { action: "create", actionId: uid(), workId: job, planId, ...auto({ terms: "Sin intereses" }) }); assert.equal(made.status, 200, JSON.stringify(made.body));
    await h.get(P, work); await h.get(P, { ...work, part: "notices" }); await h.get("payment-plan-print", work); await h.get(R, {}); await h.get(R, work); await h.post(R, { action: "prepare" });
    const seen = await h.get(P, ask, as); assert.equal(seen.body.visible, true, JSON.stringify(seen.body));
    // Somebody else, at the business and as a client.
    for (const r of [await h.get(P, work, not), await h.get(P, ask, not), await h.get("payment-plan-print", work, not), await h.post(P, { action: "accept", actionId: uid(), requestId: asked.id, planId, revision: 1, contentHash: seen.body.plan.contentHash }, not)]) assert.ok([403, 404].includes(r.status), JSON.stringify(r));
    const accept = { action: "accept", actionId: uid(), requestId: asked.id, planId, revision: 1, contentHash: seen.body.plan.contentHash }; assert.equal((await h.post(P, accept, as)).status, 200); await h.post(P, accept, as);
    assert.equal((await h.post(P, { ...accept, actionId: uid() }, as)).status, 409);
    const invoice = { action: "invoice", actionId: uid(), workId: job, planId, revision: 1, seq: 1, language: "es" }; assert.equal((await h.post(P, invoice)).status, 200); assert.equal((await h.post(P, { ...invoice, actionId: uid() })).status, 409);
    assert.equal((await h.post(P, { action: "cancel", actionId: uid(), workId: job, planId, revision: 1, reason: "x" })).body.reason, "invoiced");
    return [["get", P, work], ["get", P, ask, as], ["post", P, accept, as], ["get", "payment-plan-print", work], ["get", R, {}], ["post", R, { action: "prepare" }], ["post", P, invoice]];
  } });
  on(true);
  await web.w.of(owner).sqlOf("update members set active = 0 where person = ?", out.person); const late = { person: out.person, owner, role: "admin" };
  for (const r of [await then.get(P, work, late), await then.get(R, {}, late), await then.post(R, { action: "prepare" }, late)]) assert.equal(r.status, 403, JSON.stringify(r));
  on(false);
}

/** What is told to the account of the client leaves by the site, once. */
async function told() {
  const { doTasks } = await all.load('export { doTasks } from "./src/lib/pro/core/tasks-today";', { fakes: { "@/lib/notifications/avisar": "export const avisar=async(_,n)=>{globalThis.prueba_given.push(n);return{nuevos:[],error:null};};" } }), given = (globalThis.prueba_given = []);
  const o = await open(web), asked = await o.asked(), job = asked.job; o.done(await o.go("views.save", { workId: job, revision: 0, ...VIEW, showPaymentPlan: true }));
  o.done(await o.go("plans.create", { workId: job, planId: uid(), ...auto() })); await web.w.datos.prepare("delete from pro_tasks").run(); const n = await o.go("plan_reminders.tell_clients", { today: day(0) }); assert.ok(n > 0); await web.w.of(o.owner).retell({ owner: o.owner });
  assert.equal(await doTasks(all.db), n); assert.equal(given.length, n); assert.ok(given.every((g) => g.user_id === asked.person && g.type === "pro_payment_plan_client" && g.data.request_id === asked.id && g.data.push_suppressed));
}

part("scenes", () => {
  test("a plan, its payments, its charge, its client and its reminders", async () => { await lived(c); });
  test("milestones, tasks and a plan that is cancelled", async () => { await linked(c); });
  test("another account, another business, somebody who left and whoever only looks", async () => { await roles(c); });
  test("whoever accepted deletes their account", async () => { const k = await comparator({ functions, states: { postgres: async () => ({}), object: async () => ({}) }, db: c.db }); try { await forgotten(k); } finally { await k.w.stop(); } });
  test("by its routes, off and on", async () => { const routes = await all.load(["payment-plan", "payment-plan-print", "payment-plan-reminders"].map((n) => `export * as ${n.replaceAll("-", "_")} from "./src/app/api/pro/${n}/route";`).join("")); await byRoute({ ...all, routes }); });
  test("what the client is told leaves once", told);
});
part("mistakes", () => {
  for (const [what, scene, file, from, to] of [["what was paid before counts", lived, "plans.ts", "base_entry: base, created_at", "base_entry: null, created_at"], ["a plan without its sum", lived, "plans.ts", "!== total) bad(", "< 0) bad("], ["shown without being asked to", lived, "plans.ts", '|| !mayShow(ctx, job, "showPaymentPlan")) return { visible: false }', ") return { visible: false }"], ["a charge twice", lived, "plans.ts", 'if (billed(ctx, key)) refuse', 'if (!key) refuse'], ["upcoming counted a day more", linked, "plans.ts", "week = later(day, 7)", "week = later(day, 1)"]])
    test(`noticed: ${what}`, async () => { const k = await comparator({ functions, states, changes: [[file, from, to]], db: c.db }); try { await assert.rejects(scene(k), { code: "ERR_ASSERTION" }); } finally { await k.stop(); } });
});
