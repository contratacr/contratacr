// Run: node --test tests/pro-core/cotizar.test.mjs
// The follow-up of a request, and quoting from an opportunity: the same as the functions of the database, by command and by route with the switch off and on; who may; and
// nothing when the object is silent. No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { offAndOn, open, whoMay } from "./_abrir.mjs";
import { functions as before, ROUTES, states } from "./_comercial.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { part } from "./_partes.mjs";
import { site } from "./_sitio.mjs";

const functions = {
  ...before,
  "followups.requests_upcoming": ({ owner, args }) => ["select pro_request_followups_upcoming($1,$2) v", [owner, args.after ?? null]],
  // The product is added by the route, from the catalogue (database-sales.ts).
  "leads.quick_quote": ({ owner, args }) => ["select pro_lead_quick_quote_context($1,$2,$3) - 'match' v", [owner, args.kind, args.id]],
};
const c = await comparator({ functions, states }); await c.db.exec(ROUTES); after(async () => { await c.stop(); await c.db.close(); });
const all = site(c);

const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const forecast = { projectType: "", expectedStart: null, currency: "CRC", revenueCents: null, budgetCents: null, profitCents: null };
/** A business with an opportunity of its own, a request that became a job and one that was only asked. */
async function ready(k) {
  const b = await open(k), own = { id: uid(), revision: 0, catalogRevision: 0, clientId: b.one.id, title: "Pintar la casa", description: "", address: "", sourceLabel: "", forecast, stageMode: "automatic", stageId: null };
  const booked = await b.asked(), person = await k.account({ name: "Solo Pregunta" }), bare = { id: uid(), service: "Instalación de piso", durationMinutes: 60, locationKind: "agree", locationText: "", note: "", start: null, preferredDay: null, preference: "" };
  await b.go("leads.create", own); b.done(await k.step(person, b.owner, "bookings.create", bare));
  return { ...b, own, booked, bare, person };
}
const follow = (leadId, revision, dueDate, note = "Llamar") => ({ kind: "request", leadId, revision, dueDate, note });

part("scenes", () => {
  test("what comes next of the requests, by pages, as in the database", async () => {
    const b = await ready(c), { go, owner } = b, person = await c.account({ name: "Muchas" }), ids = [b.booked.id, b.bare.id];
    for (let n = 0; n < 20; n++) { const id = uid(); await c.step(person, owner, "bookings.create", { id, service: "Limpieza", durationMinutes: 60, locationKind: "agree", locationText: "", note: "", start: null, preferredDay: null, preference: "" }); ids.push(id); }
    assert.deepEqual(await go("followups.requests_upcoming"), { items: [], nextCursor: null });
    for (const [n, id] of ids.entries()) await go("followups.save", follow(id, 0, n === 3 ? null : day(n % 3)));
    const first = await go("followups.requests_upcoming"); assert.equal(first.items.length, 20); assert.ok(first.nextCursor);
    assert.equal((await go("followups.requests_upcoming", { after: first.nextCursor })).items.length, 1);
    for (const after of [uid(), ids[3]]) assert.equal(await go("followups.requests_upcoming", { after }), "22023");
    // One that was put away is still there; one that is done is not.
    await go("leads.archive", { kind: "request", id: b.bare.id, revision: 0 }); await go("followups.complete", { kind: "request", leadId: b.booked.id, revision: 1 });
    await go("followups.requests_upcoming");
  });
  test("what Cotizar needs of an opportunity, of its own or a request with and without a job", async () => {
    const b = await ready(c), { go, own, booked, bare, owner } = b, ask = (kind, id) => go("leads.quick_quote", { kind, id });
    const manual = await ask("manual", own.id); assert.deepEqual([manual.source.kind, manual.blocked], ["manual", null]);
    assert.equal((await ask("request", booked.id)).source.kind, "work"); assert.equal((await ask("request", bare.id)).blocked, "no_client");
    for (const [kind, id] of [["manual", uid()], ["request", uid()], ["manual", bare.id], ["request", own.id]]) assert.equal(await ask(kind, id), "P0002");
    await go("leads.archive", { kind: "request", id: bare.id, revision: 0 }); assert.equal((await ask("request", bare.id)).blocked, "archived");
    await go("clients.save", { mode: "edit", revision: (await go("clients.page")).revision, row: { ...b.one, archived: true } }); assert.equal((await ask("manual", own.id)).blocked, "client_archived");
    await go("leads.archive", { id: own.id, revision: 1 }); assert.equal((await ask("manual", own.id)).blocked, "archived");
    await whoMay(c, owner, [["followups.requests_upcoming", {}, "read_only"], ["leads.quick_quote", { kind: "manual", id: own.id }, "read_only"], ["appointments.quote_context", { requestId: booked.id }, "read_only"], ["appointments.quote_prepare", { requestId: bare.id }, "manager"]], ["clients", "lead_followups"]);
  });
  test("by their routes, off and on", async () => {
    const s = await all.load(["request-followups", "appointment-quote-context", "lead-quick-quote"].map((n) => `export * as ${n.replaceAll("-", "_")} from "./src/app/api/pro/${n}/route";`).join(""));
    const b = await ready(c), { own, booked, bare, owner } = b, F = "request-followups", Q = "appointment-quote-context", L = "lead-quick-quote";
    await c.q(`insert into pro_products(user_id,id,sku,name,unit,price,stock,minimum,cost,archived,"itemType") values($1,'p1','S1','Instalación de piso','m2',5000,0,0,0,false,'service')`, [owner]);
    const stranger = await c.business(), not = { person: stranger, owner: stranger };
    await offAndOn({ all, s, owner, least: 12, account: ["pro_lead_quick_quote_match"], w: c.w, day: async (h) => {
      const save = { action: "save", actionId: uid(), requestId: booked.id, revision: 0, dueDate: day(1), note: "Llamar" };
      await h.get(F, { requestId: booked.id }); assert.equal((await h.post(F, save)).status, 200); await h.post(F, save); await h.post(F, { ...save, note: "Otra" }); assert.equal((await h.post(F, { ...save, actionId: uid() })).status, 409);
      await h.post(F, { action: "complete", actionId: uid(), requestId: booked.id, revision: 1 }); await h.post(F, { action: "reopen", actionId: uid(), requestId: booked.id, revision: 2 });
      await h.get(F, { requestId: booked.id }); await h.get(F, { view: "upcoming" }); assert.equal((await h.get(F, { view: "upcoming", after: uid() })).status, 400); assert.equal((await h.get(F, { requestId: uid() })).status, 404);
      assert.equal((await h.get(Q, { requestId: bare.id })).status, 404); assert.equal((await h.get(L, { kind: "request", id: bare.id })).body.blocked, "no_client");
      assert.equal((await h.post(Q, { requestId: bare.id })).status, 200); await h.post(Q, { requestId: bare.id }); await h.get(Q, { requestId: bare.id }); await h.get(Q, { requestId: booked.id }); assert.equal((await h.get(Q, { requestId: uid() })).status, 404);
      assert.equal((await h.get(L, { kind: "request", id: bare.id })).body.match.productId, "p1"); await h.get(L, { kind: "request", id: booked.id }); await h.get(L, { kind: "manual", id: own.id }); assert.equal((await h.get(L, { kind: "manual", id: uid() })).status, 404);
      // Another account, by all the doors.
      for (const r of [await h.get(F, { requestId: booked.id }, not), await h.post(F, { ...save, actionId: uid() }, not), await h.get(Q, { requestId: booked.id }, not), await h.post(Q, { requestId: booked.id }, not), await h.get(L, { kind: "manual", id: own.id }, not)]) assert.ok(r.status >= 400 && r.status < 500, JSON.stringify(r));
      return [["get", F, { requestId: booked.id }], ["get", F, { view: "upcoming" }], ["post", F, { ...save, actionId: uid() }], ["get", Q, { requestId: booked.id }], ["post", Q, { requestId: booked.id }], ["get", L, { kind: "manual", id: own.id }]];
    } });
  });
});
