// Run: node --test tests/direct-chat/ofertas-primero-d1.test.mjs
// D1 saves an offer of a business first and Supabase receives it after (docs/infra/lo-del-dueno-primero-d1.md): the real routes over 270 to 289, 603, 808 to 813, 843, 904, 909
// and 910 on an in-memory Postgres and the real D1 tables on SQLite. Never a hosted database.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { ADMIN, ANA, EVA, LUIS, MARTA, P, business } from "./_negocio.mjs";
import { canonical, migration, read, uid } from "./_d1-primero.mjs";

const O = (n) => uid(300 + n), day = (n) => new Date(Date.now() - 6 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const b = await business({ part: "offers", tables: ["dir_place_offers"], route: "ofertas", sql: "910", d1: "0048_offers_first",
  seed: `insert into dir_place_offers(id,place_id,title,terms,starts_on,ends_on,created_by,created_at,status,ended_at) values('${O(1)}','${P(1)}','Dos por uno','Solo lunes','${day(-3)}','${day(9)}','${ANA}',now()-interval '3 days','active',null),
   ('${O(2)}','${P(1)}','Vieja','Ya pasó','${day(-9)}','${day(-2)}','${ANA}',now()-interval '9 days','active',null),('${O(3)}','${P(1)}','Quitada','Ya no','${day(-3)}','${day(9)}','${ANA}',now()-interval '2 days','ended',now()),('${O(90)}','${P(5)}','De Luis','Solo lunes','${day(-3)}','${day(9)}','${LUIS}',now()-interval '3 days','active',null);` });
const { s, call, on, start, same, drain, minute, age, set, state, pending, count, many, admin, lose, asked } = b;
beforeEach(() => start()); after(() => s.pg?.close());
const list = (who, p = 1) => call(who, "GET", { query: `?placeId=${P(p)}` }), create = (who, n, more = {}, p = 1) => call(who, "POST", { body: { op: "create", offerId: O(n), placeId: P(p), title: "Combo", terms: "Hasta agotar existencias", startsOn: day(0), endsOn: day(5), onCheckin: false, ...more } }), end = (who, n, p = 1) => call(who, "POST", { body: { op: "end", offerId: O(n), placeId: P(p) } });
const of = async (n) => (await many("select title t,status s,ended_at is not null e,created_by b from dir_place_offers where id=$1", [O(n)]))[0], open = async () => (await b.app.placeFromCopy("dir_place_offers_public", { p_slug: "soda-uno" })).data.map((o) => o.title).sort();

/** Everything, allowed and not, with the answer and what is left. */
async function everything() {
  // The clock of this database counts in milliseconds: two offers of the same one have no order in the list, in any mode.
  const out = [], run = async (r) => { r = await r; out.push([r.status, r.body]); await new Promise((ya) => setTimeout(ya, 2)); };
  await run(create(ANA, 10, { title: "  Combo \"ñ\" 🙂 ", terms: "Uno\npor persona", onCheckin: true })); await run(create(ANA, 10)); await run(create(ANA, 11, { startsOn: day(3) })); await run(create(ANA, 90)); await run(end(ANA, 10)); await run(end(ANA, 10)); await run(create(ANA, 10));
  await run(end(ANA, 90)); await run(end(ANA, 77)); await run(create(ANA, 12, { endsOn: day(-1) })); await run(create(ANA, 12, { startsOn: day(5), endsOn: day(4) })); await run(create(ANA, 12, { startsOn: day(200), endsOn: day(201) })); await run(create(ANA, 12, { endsOn: day(380) })); await run(create(ANA, 12, { endsOn: "2027-02-31" }));
  await run(create(ANA, 12, { terms: "Vea www.sitio.test" })); await run(create(ANA, 12, { terms: "En misitio.com" })); await run(create(ANA, 12, { title: "🙂a" })); await run(create(ANA, 12, { title: "x" })); await run(create(ANA, 12, { extra: 1 })); await run(create(ANA, 12, { startsOn: day(180), endsOn: day(180) }));
  // The one that is over does not count for the five.
  for (const n of [13, 14, 15]) await run(create(ANA, n)); await run(end(ANA, 1)); await run(create(ANA, 15)); await run(create(ANA, 16)); await run(create(ANA, 17));
  for (const p of [2, 3, 5, 77]) await run(create(ANA, 30, {}, p)); await run(create(ANA, 31, {}, 4));
  return out;
}
test("the same answers, lists and rows off, copying, with the switch of D1 off and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "copy", "menu", "first"]) {
    await start(); if (mode !== "off") await on({ write: mode !== "copy", part: mode === "first" }); s.asked.length = 0;
    const out = await everything(); if (mode === "menu") assert.ok(!asked("area_apply")); if (mode === "first") { age(); await drain(); }
    const seen = []; for (const p of [1, 2, 3, 4, 5]) { const r = await list(ANA, p); seen.push([r.status, canonical(r.body)]); }
    all[mode] = [out, seen, (await many("select to_jsonb(t)-'{created_at,ended_at}'::text[]||jsonb_build_object('over',ended_at is not null) j from dir_place_offers t order by id")).map((r) => canonical(r.j))]; if (mode !== "off") await same(mode);
  }
  assert.deepEqual(all.copy, all.off); assert.deepEqual(all.menu, all.off); assert.deepEqual(all.first, all.off);
  assert.deepEqual(all.off[0].map((r) => r[0]), [200, 200, 200, 400, 200, 200, 200, 404, 404, 400, 400, 400, 400, 503, 400, 400, 400, 400, 400, 200, 200, 200, 409, 200, 200, 409, 409, 403, 403, 403, 404, 200]);
});

test("D1 first: one call takes it to Supabase, and opening the list asks nothing", async () => {
  const ask = async (f) => { s.asked.length = 0; assert.equal((await f()).status, 200); return s.asked.filter((x) => !/profiles$/.test(x)); }, both = async () => [await ask(() => create(ANA, 10)), await ask(() => list(ANA))];
  const before = await both(); await start(); await on({ write: false }); const copying = await both(), q = globalThis.__d1.queries; await list(ANA); assert.equal(globalThis.__d1.queries, q, "D1 is not asked while it was never first"); await start(); await on(); const now = await both(); await same();
  assert.deepEqual(before, [["admin:professionals", "dir_owner_offer_write"], ["dir_owner_offers_read"]]); assert.equal(copying[0].length, 4); assert.deepEqual(copying[1], ["dir_owner_offers_read"]); assert.deepEqual(now, [["admin:professionals", "area_apply"], []]); assert.equal(await count("area_sync_log"), 0);
});

test("another account cannot read or change them: a client, another professional, whoever no longer manages it, an administrator, nobody", async () => {
  for (const first of [true, false]) {
    await start(); if (first) await on(); const rows = await many("select * from dir_place_offers order by id");
    for (const [who, status] of [[EVA, 403], [LUIS, 403], [MARTA, 403], [ADMIN, 403], [null, 401]]) for (const r of [await list(who), await create(who, 50), await end(who, 1)]) { assert.equal(r.status, status); assert.ok(!JSON.stringify(r.body).includes("Dos por uno")); }
    // Luis from his own business, over the offer of the other one; and with the account of somebody else in the request.
    assert.equal((await end(LUIS, 1, 5)).status, 404); assert.equal((await create(LUIS, 1, {}, 5)).status, 400); globalThis.__foreign = true; assert.equal((await create(ANA, 50)).status, 403); globalThis.__foreign = false;
    assert.equal((await call(ANA, "POST", { headers: { "x-pro-expected-actor": LUIS }, body: { op: "end", offerId: O(1), placeId: P(1) } })).status, 403);
    await admin(`update profiles set is_disabled=true where id='${ANA}'`); assert.ok((await end(ANA, 1)).status >= 401); assert.ok((await list(ANA)).status >= 401);
    assert.deepEqual(await many("select * from dir_place_offers order by id"), rows); assert.deepEqual(pending(), []); if (first) await same();
  }
});

test("Supabase asks again who may, and what: nothing gets in by its function that would not by the usual one", async () => {
  await on(); lose(); assert.equal((await create(ANA, 10)).status, 200); lose(); assert.equal((await end(ANA, 1)).status, 200);
  await admin(`update dir_place_managers set status='revoked',revoked_at=now(),revoke_reason='left' where user_id='${ANA}'`);
  for (let i = 0; i < 4; i++) { age(); await drain(); } await minute(); await same(); assert.equal(await of(10), undefined); assert.equal((await of(1)).s, "active"); assert.equal((await list(ANA)).status, 403);
  const send = async (n, row, until = 9e3) => (await b.rpc("area_apply", { p_tables: ["dir_place_offers"], p_writes: [{ k: "x", t: "dir_place_offers", key: [O(n)], row }], p_until: new Date(Date.now() + until).toISOString() })).results[0].ok;
  const good = { place_id: P(5), title: "Buena", terms: "Todo", starts_on: day(0), ends_on: day(3), on_checkin: false, status: "active", created_at: new Date().toISOString(), carried: { id: uid(9900), actor: LUIS, action: "offer_create" } };
  for (const bad of [{ carried: undefined }, { carried: null }, { carried: { actor: EVA } }, { carried: { actor: uid(999) } }, { place_id: P(1) }, { place_id: P(77) }, { title: "x" }, { title: null }, { terms: "En misitio.com" }, { ends_on: day(-1) }, { starts_on: day(4) }, { ends_on: null }, { ends_on: day(400) }, { status: "otra" }, { status: null }]) assert.equal(await send(60, { ...good, ...bad }), false, JSON.stringify(bad));
  await send(1, { ...good, status: "ended" }); await send(1, { ...good, place_id: P(1), status: "ended" }); assert.equal((await of(1)).s, "active"); await send(90, { ...good, title: "Otro nombre" }); assert.equal((await of(90)).t, "De Luis"); await send(90, null); assert.equal((await of(90)).s, "active");
  assert.equal(await send(60, good), true); assert.equal(await send(60, good), true); assert.deepEqual(await of(60), { t: "Buena", s: "active", e: false, b: LUIS }); await send(90, { ...good, status: "ended" }); assert.equal((await of(90)).e, true); await send(90, good); assert.equal((await of(90)).s, "ended", "it does not come back");
  await assert.rejects(send(61, good, -1), /too late/); assert.equal(await send(62, { ...good, starts_on: day(-1), ends_on: day(-1), created_at: new Date(Date.now() - 86_400_000).toISOString() }), true, "it was good on the day when it was written"); await send(3, { ...good, place_id: P(1) }); assert.equal((await of(3)).s, "ended");
});

test("many at once: five in force, one of each, and the same one asked twice is one", async () => {
  await on(); const all = await Promise.all([10, 11, 12, 13, 14, 15].map((n) => create(ANA, n))); assert.equal(all.filter((r) => r.status === 200).length, 4); for (let i = 0; i < 4 && pending().length; i++) { age(); await drain(); } await same(); assert.equal(await count(`dir_place_offers where place_id='${P(1)}' and status='active' and ends_on>=current_date-1`), 5);
  await end(ANA, 1); const twins = await Promise.all([create(ANA, 20), create(ANA, 20), create(ANA, 20)]); assert.ok(twins.every((r) => r.status === 200 && r.body.offerId === O(20)), JSON.stringify(twins)); for (let i = 0; i < 4 && pending().length; i++) { age(); await drain(); } await same(); assert.equal(await count(`dir_place_offers where id='${O(20)}'`), 1);
});

test("Supabase failing while it is sent: kept, shown to whoever manages it and to the public, and sent once; without D1 nothing is said to be saved", async () => {
  await on(); lose(); assert.equal((await create(ANA, 10)).status, 200); assert.equal(await of(10), undefined); const names = async () => (await list(ANA)).body.offers.map((o) => o.title); assert.ok((await names()).includes("Combo")); assert.deepEqual(await open(), ["Combo", "Dos por uno"]);
  await minute(); assert.ok((await names()).includes("Combo"), "the copy does not take it away"); for (let i = 0; i < 2; i++) { age(); await drain(); } await same(); assert.equal((await of(10)).t, "Combo");
  // The answer is lost: sent again, done once. Created and ended before it arrives: it arrives ended.
  s.slow = { after: async () => { throw new Error("lost"); } }; await end(ANA, 10); assert.equal((await of(10)).s, "ended"); const at = (await many("select ended_at e from dir_place_offers where id=$1", [O(10)]))[0].e; age(); await drain(); await same(); assert.deepEqual((await many("select ended_at e from dir_place_offers where id=$1", [O(10)]))[0].e, at);
  lose(); await create(ANA, 11); lose(); await end(ANA, 11); assert.deepEqual(await open(), ["Dos por uno"]); for (let i = 0; i < 3; i++) { age(); await drain(); } await same(); assert.deepEqual(await of(11), { t: "Combo", s: "ended", e: true, b: ANA });
  lose(); assert.equal((await create(ANA, 12)).status, 200); globalThis.__d1.down = true; assert.equal((await create(ANA, 13)).status, 503); assert.equal((await list(ANA)).status, 503); globalThis.__d1.down = false;
  for (let i = 0; i < 3; i++) { age(); await drain(); } await minute(); await same(); assert.equal((await of(12)).s, "active"); assert.equal(await of(13), undefined);
});

test("back at once, in D1 or in the deployment, with changes on their way: nothing is lost", async () => {
  const back = { d1: () => set("offers", "0"), variable: () => { process.env.PLACE_D1_WRITE = "0"; }, schema: () => set("schema", "apagada") };
  for (const [how, off] of Object.entries(back)) {
    await start(); await on(); lose(); await create(ANA, 10); off(); assert.equal((await end(ANA, 10)).status, 503, `${how}: it waits for its turn`); age(20_000); s.asked.length = 0; assert.equal((await end(ANA, 10)).status, 200, how); assert.ok(asked("dir_owner_offer_write")); assert.ok((await list(ANA)).body.offers.some((o) => o.id === O(10) && o.status === "ended"));
    set("schema", "1"); await minute(); await same(how); assert.equal((await of(10)).s, "ended"); if (how === "d1") { assert.equal(state("leads"), "1", "the menu goes on"); set("offers", "1"); s.asked.length = 0; assert.equal((await create(ANA, 11)).status, 200); assert.ok(!asked("dir_owner_offer_write")); }
  }
});

test("before 910 or 0048 everything goes on as it was; undone, too; only the service calls 910", async () => {
  for (const o of [{ sql: false }, { d1: false }, { sql: false, d1: false }]) { await start(o); await on({ part: o.d1 !== false && o.sql !== false }); s.asked.length = 0; assert.equal((await create(ANA, 10)).status, 200); assert.ok(asked("dir_owner_offer_write")); assert.equal((await list(ANA)).body.offers.length, 4); await minute(); await same(); }
  await start(); await on(); await create(ANA, 10); set("offers", "0"); await s.pg.exec("reset role"); for (const role of ["anon", "authenticated"]) for (const f of ["apply_dir_place_offers(jsonb,jsonb)", "place_change_allowed(uuid,jsonb)"]) assert.equal((await many(`select has_function_privilege('${role}','${f}','execute') p`))[0].p, false);
  await admin(read("docs/infra/rollback/910_offers_from_d1.sql")); await minute(); assert.equal(state("leads"), "1"); assert.equal((await end(ANA, 10)).status, 200); assert.equal((await list(ANA)).status, 200); await same(); await admin(migration("910"));
  await start(); await create(ANA, 10); assert.equal(globalThis.__d1.queries, 0, "off, D1 is not touched");
  // Who did it, for a day, and nothing else of a person.
  await start(); await on(); await create(ANA, 10); const kept = () => globalThis.__d1.sql.prepare("select owner,input from first_actions").all().map((r) => [r.owner, JSON.parse(r.input)]); assert.deepEqual(kept(), [[P(1), { actor: ANA, action: "offer_create" }]]); globalThis.__d1.sql.exec("update first_actions set at=at-90000000"); await drain(); assert.deepEqual(kept(), []);
});
