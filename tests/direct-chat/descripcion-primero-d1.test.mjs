// Run: node --test tests/direct-chat/descripcion-primero-d1.test.mjs
// D1 saves the description of a business first and Supabase receives it after (docs/infra/lo-del-dueno-primero-d1.md): the real route over the real functions (_negocio.mjs) and 910 to 912.
// Never a hosted database.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { ADMIN, ANA, EVA, LUIS, MARTA, P, business } from "./_negocio.mjs";
import { canonical, migration, read, uid } from "./_d1-primero.mjs";

const b = await business({ part: "about", tables: ["dir_place_about"], route: "perfil", sql: "912", d1: "0050_about_first", before: { sql: ["910", "911"], d1: ["0048_offers_first", "0049_events_first"] },
  seed: `insert into dir_place_about(place_id,about,revision,updated_by) values('${P(1)}','Somos una soda',3,'${ANA}'),('${P(5)}','De Luis',1,'${LUIS}');` });
const { s, call, on, start, same, drain, minute, age, set, state, pending, count, many, admin, lose, asked } = b;
beforeEach(() => start()); after(() => s.pg?.close());
let acts = 0; const list = (who, p = 1) => call(who, "GET", { query: `?placeId=${P(p)}&parte=descripcion` }), write = (who, revision, about, p = 1, more = {}) => call(who, "POST", { body: { action: "about", actionId: uid(9000 + ++acts), placeId: P(p), revision, about, ...more } });
const of = async (p = 1) => (await many("select about a,revision r,updated_by b from dir_place_about where place_id=$1", [P(p)]))[0], open = async () => (await b.app.placeFromCopy("dir_place_about_public", { p_slug: "soda-uno" })).data;
const settle = async () => { for (let i = 0; i < 6 && pending().length; i++) { age(); await drain(); } };

async function everything() {
  const out = [], run = async (r) => { r = await r; out.push([r.status, canonical(r.body)]); };
  await run(write(ANA, 3, "  Una \"soda\" ñ 🙂\nde barrio  ")); await run(write(ANA, 3, "Una \"soda\" ñ 🙂\nde barrio")); await run(write(ANA, 3, "Otra")); await run(write(ANA, 4, "Vea www.sitio.test")); await run(write(ANA, 4, "En misitio.com")); await run(write(ANA, 4, "x".repeat(1501)));
  await run(write(ANA, 4, "   ")); await run(write(ANA, 4, "")); await run(write(ANA, 0, "")); await run(write(ANA, 0, "Nueva")); await run(write(ANA, 0, "Nueva")); await run(write(ANA, 1, "Nueva dos")); await run(write(ANA, 2, "\n")); await run(write(ANA, 9, "x")); await run(write(ANA, 1, "x", 1, { extra: 1 })); await run(write(ANA, -1, "x"));
  for (const p of [2, 3, 5, 77]) await run(write(ANA, 0, "x", p)); await run(write(ANA, 0, "Farmacia", 4));
  return out;
}
test("the same answers, texts and rows off, copying, with the switch of D1 off and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "copy", "menu", "first"]) {
    await start(); if (mode !== "off") await on({ write: mode !== "copy", part: mode === "first" }); s.asked.length = 0;
    const out = await everything(); if (mode === "menu") assert.ok(!asked("area_apply")); if (mode === "first") { assert.ok(asked("area_apply")); await settle(); }
    const seen = []; for (const p of [1, 2, 3, 4, 5]) { const r = await list(ANA, p); seen.push([r.status, canonical(r.body)]); }
    all[mode] = [out, seen, (await many("select to_jsonb(t)-'updated_at' j from dir_place_about t order by place_id")).map((r) => canonical(r.j))]; if (mode !== "off") await same(mode);
  }
  assert.deepEqual(all.copy, all.off); assert.deepEqual(all.menu, all.off); assert.deepEqual(all.first, all.off); assert.deepEqual(all.off[0].map((r) => r[0]), [200, 200, 409, 400, 400, 400, 200, 409, 200, 200, 200, 200, 200, 409, 400, 400, 403, 403, 403, 404, 200]);
});

test("D1 first: one call takes it to Supabase, and opening it asks nothing", async () => {
  const ask = async (f) => { s.asked.length = 0; assert.equal((await f()).status, 200); return s.asked.filter((x) => !/profiles$/.test(x)); }, both = async () => [await ask(() => write(ANA, 3, "Nueva")), await ask(() => list(ANA))];
  const before = await both(); await start(); await on({ write: false }); const copying = await both(); await start(); await on(); const now = await both(); await same();
  assert.deepEqual(before, [["admin:professionals", "dir_owner_place_about_write"], ["dir_owner_place_about_read"]]); assert.deepEqual(copying.map((x) => x.length), [4, 1]); assert.deepEqual(now, [["admin:professionals", "area_apply"], []]); assert.equal(await count("area_sync_log"), 0);
});

test("another account cannot read it to edit it or change it: a client, another professional, whoever no longer manages it, an administrator, nobody", async () => {
  for (const first of [true, false]) {
    await start(); if (first) await on(); const rows = await many("select * from dir_place_about order by place_id");
    for (const [who, status] of [[EVA, 403], [LUIS, 403], [MARTA, 403], [ADMIN, 403], [null, 401]]) for (const r of [await list(who), await write(who, 3, "Ajena"), await write(who, 3, "")]) { assert.equal(r.status, status); assert.ok(!JSON.stringify(r.body).includes("Somos")); }
    globalThis.__foreign = true; assert.equal((await write(ANA, 3, "x")).status, 403); globalThis.__foreign = false;
    assert.equal((await call(ANA, "POST", { headers: { "x-pro-expected-actor": LUIS }, body: { action: "about", actionId: uid(9900), placeId: P(1), revision: 3, about: "x" } })).status, 403);
    await admin(`update profiles set is_disabled=true where id='${ANA}'`); assert.ok((await write(ANA, 3, "x")).status >= 401); assert.ok((await list(ANA)).status >= 401);
    assert.deepEqual(await many("select * from dir_place_about order by place_id"), rows); assert.deepEqual(pending(), []); if (first) await same();
  }
});

test("Supabase asks again who may, and what", async () => {
  const lost = async (text) => { await on(); lose(); assert.equal((await write(ANA, 3, text)).status, 200); await admin(`update dir_place_managers set status='revoked',revoked_at=now(),revoke_reason='left' where user_id='${ANA}'`); await settle(); await minute(); await same(); assert.deepEqual(await of(), { a: "Somos una soda", r: 3, b: ANA }); assert.equal(await open(), "Somos una soda"); };
  await lost("Tarde"); await start(); await lost(""); await start(); await on(); lose(); await write(ANA, 0, "Tarde", 4); await admin(`update dir_place_managers set status='revoked',revoked_at=now(),revoke_reason='left' where user_id='${ANA}'`); await settle(); await minute(); await same(); assert.equal(await of(4), undefined);
  const put = async (p, x, until = 9e3) => (await b.rpc("area_apply", { p_tables: ["dir_place_about"], p_writes: [{ k: "x", t: "dir_place_about", key: [P(p)], row: x }], p_until: new Date(Date.now() + until).toISOString() })).results[0].ok, good = { about: "Buena", revision: 2, carried: { id: uid(9901), actor: LUIS } };
  for (const bad of [{ carried: undefined }, { carried: null }, { carried: { actor: EVA } }, { carried: { actor: uid(999) } }, { about: null }, { about: "En misitio.com" }, { about: "x".repeat(1501) }, { revision: null }, { revision: 0 }]) { await put(5, { ...good, ...bad }); assert.equal((await of(5)).a, "De Luis", JSON.stringify(bad)); assert.equal(await put(4, { ...good, ...bad }), false); }
  await put(1, good); await put(1, { ...good, about: "" }); await put(5, null); assert.equal((await of()).a, "Somos una soda"); assert.equal((await of(5)).a, "De Luis"); await assert.rejects(put(5, good, -1), /too late/); assert.equal(await put(5, good), true); assert.equal(await put(5, good), true); assert.deepEqual(await of(5), { a: "Buena", r: 2, b: LUIS }); await put(5, { ...good, about: "" }); assert.equal(await of(5), undefined);
});

test("Supabase failing while it is sent: kept, shown, sent once; taken away and written again before it arrives; two at once; without D1 nothing is said to be saved", async () => {
  await on(); lose(); assert.equal((await write(ANA, 3, "Nueva")).status, 200); assert.equal((await of()).a, "Somos una soda"); assert.deepEqual((await list(ANA)).body, { about: "Nueva", revision: 4 }); assert.equal(await open(), "Nueva"); await minute(); assert.equal(await open(), "Nueva"); await settle(); await same();
  // Taken away: nobody sees it, nor when the answer is lost.
  s.slow = { after: async () => { throw new Error("lost"); } }; assert.deepEqual((await write(ANA, 4, "")).body, { revision: 0, replayed: false }); assert.equal(await open(), null); assert.deepEqual((await list(ANA)).body, { about: null, revision: 0 }); await settle(); await same(); assert.equal(await of(), undefined); assert.equal(await open(), null);
  await write(ANA, 0, "Uno"); lose(); await write(ANA, 1, ""); lose(); assert.deepEqual((await write(ANA, 0, "Dos")).body, { revision: 1, replayed: false }); await settle(); await same(); assert.deepEqual(await of(), { a: "Dos", r: 1, b: ANA });
  assert.deepEqual((await Promise.all([write(ANA, 1, "A"), write(ANA, 1, "B")])).map((r) => r.status).sort(), [200, 409]); await settle(); await same(); assert.equal((await of()).r, 2);
  s.slow = { before: async () => { await write(ANA, 3, "Segunda"); } }; await write(ANA, 2, "Primera"); await settle(); await same(); assert.equal((await of()).a, "Segunda");
  globalThis.__d1.down = true; assert.equal((await write(ANA, 4, "x")).status, 503); assert.equal((await list(ANA)).status, 503); globalThis.__d1.down = false; await minute(); await same();
});

test("back at once, in D1 or in the deployment, with changes on their way: nothing is lost", async () => {
  const back = { d1: () => set("about", "0"), variable: () => { process.env.PLACE_D1_WRITE = "0"; }, schema: () => set("schema", "apagada") };
  for (const [how, off] of Object.entries(back)) for (const text of ["En vuelo", ""]) {
    await start(); await on(); lose(); await write(ANA, 3, text); off(); const revision = text ? 4 : 0; assert.equal((await write(ANA, revision, "Después")).status, 503, `${how}: it waits for its turn`); age(20_000); s.asked.length = 0; assert.equal((await write(ANA, revision, "Después")).status, 200, how); assert.ok(asked("dir_owner_place_about_write")); assert.equal((await list(ANA)).body.about, "Después");
    set("schema", "1"); await minute(); await same(how); assert.equal((await of()).r, revision + 1); if (how === "d1") assert.equal(state("leads"), "1", "the menu goes on");
  }
});

test("before 912 or 0050 everything goes on as it was; undone, too; only the service calls 912", async () => {
  for (const o of [{ sql: false }, { d1: false, sql: false }]) { await start(o); await on({ part: o.d1 !== false }); s.asked.length = 0; assert.equal((await write(ANA, 3, "Nueva")).status, 200); assert.ok(asked("dir_owner_place_about_write")); assert.equal((await list(ANA)).body.revision, 4); await minute(); assert.deepEqual(pending(), []); assert.equal(await open(), "Nueva"); }
  await start({ sql: false }); await on(); await admin(migration("912")); assert.equal((await write(ANA, 3, "Nueva")).status, 200); await on(); assert.equal((await write(ANA, 4, "Otra")).status, 200); assert.ok(!asked("dir_owner_place_about_write")); await same();
  set("about", "0"); await s.pg.exec("reset role"); for (const role of ["anon", "authenticated"]) assert.equal((await many(`select has_function_privilege('${role}','apply_dir_place_about(jsonb,jsonb)','execute') p`))[0].p, false);
  await admin(read("docs/infra/rollback/912_descriptions_from_d1.sql")); await on({ part: false }); assert.equal((await write(ANA, 5, "Al regresar")).status, 200); assert.equal((await list(ANA)).body.revision, 6); assert.equal(await open(), "Al regresar"); await admin(migration("912"));
  await start(); await write(ANA, 3, "x"); assert.equal(globalThis.__d1.queries, 0, "off, D1 is not touched");
});
