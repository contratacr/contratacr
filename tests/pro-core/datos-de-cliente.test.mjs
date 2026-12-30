// Run: node --test tests/pro-core/datos-de-cliente.test.mjs
// What is written of a client for its charges and receipts (src/lib/pro/core/client-fiscal.ts), and the lookup of an identification: the same as the functions of the database,
// by command and by route with the switch off and on; who may; and nothing when the object is silent. No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { open, whoMay } from "./_abrir.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { functions as before, ROUTES, states as beforeStates } from "./_listas.mjs";
import { part } from "./_partes.mjs";
import { handsOf } from "./_rutas.mjs";
import { on, site } from "./_sitio.mjs";

const functions = {
  ...before,
  "client_fiscal.read": ({ owner, args }) => ["select pro_client_fiscal_read($1,$2) v", [owner, args.clientId]],
  "client_fiscal.save": ({ owner, args }) => ["select pro_client_fiscal_save($1,$2,$3,$4::jsonb) v", [owner, args.clientId, args.revision, JSON.stringify(args.receiver)]],
};
const saved = (rows) => rows.map((r) => ({ ...r }));
const states = {
  async postgres(q, owner) { return { ...(await beforeStates.postgres(q, owner)), fiscal: saved(await q("select client_id client, name, identification, email, phone, address, identification_type, activity, province, canton, district, neighborhood, revision from pro_client_fiscal_settings where user_id=$1", [owner])) }; },
  async object(tables, owner) { return { ...(await beforeStates.object(tables, owner)), fiscal: saved((await tables({ fiscal: ["select client_id client, name, identification, email, phone, address, identification_type, activity, province, canton, district, neighborhood, revision from client_fiscal"] })).fiscal) }; },
};
const c = await comparator({ functions, states }); await c.db.exec(ROUTES); after(async () => { on(false); await c.stop(); await c.db.close(); });
const all = site(c), { down, touched } = all;
const RECEIVER = { name: "Clienta Sociedad", identification: "3101000000", email: "cobros@example.test", phone: "2222-0000", address: "Atenas", identificationType: "company", activity: "4330.0", province: "Alajuela", canton: "Atenas", district: "Atenas", neighborhood: "Centro" };

part("scenes", () => {
  test("read and written as in the database, and the charges and receipts say it", async () => {
    const b = await open(c), { go, one, owner } = b, clientId = one.id;
    await go("client_fiscal.read", { clientId }); assert.equal(await go("client_fiscal.save", { clientId, revision: 3, receiver: RECEIVER }), "40001");
    assert.equal(await go("client_fiscal.save", { clientId: "nada", revision: 0, receiver: RECEIVER }), "22023");
    for (const bad of [{ name: "  " }, { identificationType: "otra" }, { activity: "a1" }, { neighborhood: "x".repeat(101) }]) assert.equal(await go("client_fiscal.save", { clientId, revision: 0, receiver: { ...RECEIVER, ...bad } }), "23514", JSON.stringify(bad));
    await go("client_fiscal.save", { clientId, revision: 0, receiver: RECEIVER }); await go("client_fiscal.save", { clientId, revision: 1, receiver: { ...RECEIVER, phone: "7000-0000" } }); await go("client_fiscal.read", { clientId });
    const job = await b.job(uid()); await b.agree(job, 50_000);
    const source = await go("charges.source", { kind: "work", sourceId: job }); assert.equal(source.receiver.name, "Clienta Sociedad");
    const direct = await go("charges.create_direct", { clientId, title: "Visita", notes: "", lines: [{ kind: "service", productId: null, sku: "", description: "Visita", unit: "h", cabys: "", quantity: "1", unitPrice: "10000", discountType: "amount", discount: "0", discountReason: "", taxTreatment: "vat", taxRate: "13" }] }); await go("charges.read", { id: direct.id });
    const paid = uid(); await go("ledger.record", { clientId, workId: job, kind: "payment", amountCents: 1_000, note: "Abono", revision: (await go("clients.page")).revision }, paid);
    await go("payment_receipts.prepare", { entryId: paid });
    await whoMay(c, owner, [["client_fiscal.read", { clientId }, "read_only"], ["client_fiscal.save", { clientId, revision: 2, receiver: RECEIVER }, "manager"], ["clients.by_identification", { identification: "3101000000" }, "manager"]], ["client_fiscal"]);
  });
  test("by their routes, off and on; the lookup of an identification asks the business", async () => {
    const s = await all.load(["client-fiscal", "identity-lookup"].map((n) => `export * as ${n.replaceAll("-", "_")} from "./src/app/api/pro/${n}/route";`).join(""), { fakes: { "@opennextjs/cloudflare": "export const getCloudflareContext=async()=>({});", "@/lib/verification/identity-verifier": "export const getIdentityVerifier=()=>({lookup:async()=>({found:false})});" } });
    process.env.PRO_IDENTITY_RATE_LIMIT_SECRET = "x".repeat(40);
    const b = await open(c), { one, owner } = b, identification = "109990888"; await b.go("clients.save", { mode: "edit", revision: 1, row: { ...one, identification } });
    const hands = handsOf(all, s, owner);
    const ask = async () => {
      const said = [], say = async (r) => said.push([r.status, r.body]), { revision } = (await hands.get("client-fiscal", { clientId: one.id })).body;
      await say(await hands.get("client-fiscal", { clientId: one.id })); await say(await hands.get("client-fiscal", { clientId: "nada" }));
      await say(await hands.post("client-fiscal", { clientId: "nada", revision: 0, receiver: RECEIVER })); await say(await hands.post("client-fiscal", { clientId: one.id, revision: revision + 5, receiver: RECEIVER }));
      await say(await hands.post("identity-lookup", { identification, purpose: "client_contact" })); await say(await hands.post("identity-lookup", { identification: "208880777", purpose: "client_contact" }));
      return said;
    };
    on(false); const today = await ask(); on(true); touched.length = 0; const then = await ask(); assert.deepEqual(then, today);
    assert.equal(today.find(([, body]) => body.existingClientId)?.[1].existingClientId, one.id);
    assert.equal(touched.includes("pro_clients"), false); assert.equal(touched.includes("pro_client_fiscal_read"), false);
    // Saved from the screen with the switch on, it is in the object and not in the database.
    assert.equal((await hands.post("client-fiscal", { clientId: one.id, revision: 0, receiver: RECEIVER })).status, 200); assert.equal((await c.q("select count(*)::int n from pro_client_fiscal_settings where user_id=$1", [owner]))[0].n, 0);
    const other = await c.business(); assert.notEqual((await hands.get("client-fiscal", { clientId: one.id }, { person: other, owner: other })).status, 200);
    assert.deepEqual((await hands.post("identity-lookup", { identification, purpose: "client_contact" }, { person: other, owner: other })).body.existingClientId, undefined);
    await c.q("delete from pro_identity_quota");
    down.object = true; try { for (const r of [await hands.get("client-fiscal", { clientId: one.id }), await hands.post("identity-lookup", { identification, purpose: "client_contact" })]) assert.equal(r.status, 503, JSON.stringify(r.body)); } finally { down.object = false; on(false); delete process.env.PRO_IDENTITY_RATE_LIMIT_SECRET; }
  });
});
