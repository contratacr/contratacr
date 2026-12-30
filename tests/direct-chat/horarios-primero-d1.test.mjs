// Run: node --test tests/direct-chat/horarios-primero-d1.test.mjs
// D1 saves the hours and the services of a business first, never its contact, and Supabase receives them after (docs/infra/lo-del-dueno-primero-d1.md, section 8): the real route and readers over
// the real functions (_negocio.mjs) and 914. Never a hosted database.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { ADMIN, ANA, EVA, LUIS, MARTA, P, business } from "./_negocio.mjs";
import { canonical, migration, read, uid } from "./_d1-primero.mjs";

const PHONE = "8888-7777", MAIL = "soda@correo.test", OSM = '{"wifi":false,"paymentMethods":["card","sinpe"],"parking":true}';
const b = await business({ part: "hours", area: "horarios", areas: ["resenas", "ficha", "negocio", "horarios"], tables: ["dir_place_facts"], route: "perfil", sql: "914", d1: "0053_place_facts_first", before: { sql: ["910"], d1: [] }, stock: ["278", "582", "770"],
  // 1: with hours of a map, a phone and services; 3: nobody manages it; 5: of another business.
  seed: `update dir_places set phone='${PHONE}',email='${MAIL}',address_line='Calle 1',attributes='${OSM}' where slug='soda-uno';insert into dir_place_hours values('${P(1)}',1,0,'08:00','12:00'),('${P(1)}',1,1,'13:00','17:30'),('${P(5)}',2,0,'09:00','18:00');
   insert into dir_field_provenance(place_id,field,source_id,action_id) select '${P(1)}',f,'osm','${uid(900)}' from unnest('{name,hours,attributes}'::text[]) f`,
  more: `export {businessFromCopy} from './src/lib/directory/d1/business';export {unsavedChanges} from './src/lib/directory/unsaved-changes';export {unsavedChangeText} from './src/lib/directory/unsaved-changes-text';export {olvidarNegocios} from './src/lib/account-deletion/olvidar';` });
const { s, call, start, same, drain, minute, age, set, state, pending, count, many, admin, lose, asked } = b, d1 = (q, ...v) => globalThis.__d1.sql.prepare(q).all(...v);
const on = async (o = {}) => { await b.on(o); if (o.part ?? o.write ?? true) set("attributes", "1"); };
beforeEach(() => start()); after(() => s.pg?.close());
let acts = 0; const act = () => uid(9000 + ++acts), H = (weekday, opens = "08:00", closes = "17:00") => ({ weekday, opens, closes });
const post = (who, body, { headers, ...more } = {}) => call(who, "POST", { headers, body: { actionId: act(), placeId: P(1), ...body, ...more } });
const hours = (who, revision, list, more) => post(who, { action: "hours", revision, hours: list }, more), facts = (who, revision, attributes, more) => post(who, { action: "attributes", revision, attributes }, more), contact = (who, revision, place, more) => post(who, { action: "contact", revision, place }, more);
const of = async (n = 1) => (await many("select revision r,phone p,email e,attributes a,(select coalesce(string_agg(h.weekday||' '||to_char(h.opens,'HH24:MI')||'-'||to_char(h.closes,'HH24:MI'),',' order by h.weekday,h.seq),'') from dir_place_hours h where h.place_id=p.id) h from dir_places p where id=$1", [P(n)]))[0];
const rpc = async (f, a) => { const copied = await b.app.businessFromCopy(f, a); if (copied) return copied.data; const r = await globalThis.__db.rpc(f, a); assert.equal(r.error, null); return r.data; };
const page = () => rpc("dir_place_public", { p_slug: "soda-uno" }), source = () => rpc("dir_place_hours_source", { p_slug: "soda-uno" }), opens = async () => (await page()).hours.map((h) => `${h.weekday} ${h.opens}-${h.closes}`).join();
const mine = async (part = "") => (await call(ANA, "GET", { query: `?placeId=${P(1)}${part && "&parte=atributos"}` })), settle = async () => { for (let i = 0; i < 6 && pending().length; i++) { age(); await drain(); } };
const leaves = () => admin(`update dir_place_managers set status='revoked',revoked_at=now(),revoke_reason='left' where user_id='${ANA}'`), still = (v) => JSON.parse(JSON.stringify(canonical(v), (k, x) => (k === "updatedAt" ? "x" : x))), R0 = 1;
await start(); const FIRST = (await of()).r; assert.equal(FIRST, R0);

async function everything() {
  const out = [], run = async (r) => { r = await r; out.push([r.status, canonical(r.body)]); };
  await run(hours(ANA, 1, [H(3), H(1, "13:00", "18:00"), H(1, "07:00", "12:00"), H(5, "20:00", "02:00")])); await run(hours(ANA, 1, [H(1)])); await run(facts(ANA, 2, { wifi: true, parking: null, sinpe: false })); await run(contact(ANA, 3, { phone: "2222-3333" })); await run(facts(ANA, 4, { sinpe: true, delivery: true }));
  await run(hours(ANA, 5, [])); await run(hours(ANA, 6, [H(1), H(1, "10:00", "12:00")])); await run(hours(ANA, 6, [H(1, "08:00", "08:00")])); await run(hours(ANA, 6, [1, 2, 3, 4, 5].map((n) => H(1, `0${n}:00`, `0${n}:30`)))); await run(facts(ANA, 6, { byAppointment: true })); await run(facts(ANA, 6, {})); await run(facts(ANA, 6, { wifi: true, noexiste: true }));
  await run(hours(ANA, 1, [H(1)], { placeId: P(2) })); await run(hours(ANA, 1, [H(1)], { placeId: P(3) })); await run(hours(ANA, 1, [H(1)], { placeId: P(5) })); await run(hours(ANA, 1, [H(1)], { placeId: P(77) })); await run(hours(ANA, 1, [H(2)], { placeId: P(4) })); await run(facts(ANA, 2, { sinpe: null, parking: false }, { placeId: P(4) })); await run(facts(ANA, 3, { wifi: true }, { placeId: P(4) }));
  await run(hours(ANA, 6, [H(1)], { extra: 1 })); await run(facts(ANA, 6, { wifi: "si" })); await run(hours(ANA, 6, [H(2, "06:00", "22:00")]));
  return out;
}
test("the same answers, hours, services, history, sources and pages off, copying, with the switches of D1 off and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "copy", "part", "first"]) {
    await start(); if (mode !== "off") await on({ write: mode !== "copy", part: mode === "first" }); s.asked.length = 0;
    const out = await everything(); if (mode === "part") assert.ok(!asked("area_apply")); if (mode === "first") { assert.ok(asked("area_apply")); await settle(); }
    const pages = async () => still([await page(), await source(), await rpc("dir_place_attribute_state", { p_slug: "soda-uno", p_actor: EVA }), await mine(), await mine("a")]), now = await pages(); if (mode !== "off") await minute(); assert.deepEqual(await pages(), now, mode);
    all[mode] = [out, now, (await many("select id,revision,phone,email,attributes from dir_places order by id")).map(canonical), await many("select * from dir_place_hours order by 1,2,3"), await many("select place_id,field,source_id from dir_field_provenance order by id"), (await many("select place_id,actor_id,action,revision,after-'updatedAt'-'updated_at' af from dir_place_history order by place_id,revision")).map((r) => still(r)), await count("dir_place_actions")]; if (mode !== "off") await same(mode);
  }
  for (const mode of ["copy", "part", "first"]) assert.deepEqual(all[mode], all.off, mode);
  assert.deepEqual(all.off[0].map((r) => r[0]), [200, 409, 200, 200, 200, 200, 400, 400, 400, 400, 400, 400, 403, 403, 403, 404, 200, 200, 400, 400, 400, 200]);
});

test("neither the phone nor the e-mail is in what this adds to D1, also when the contact changes", async () => {
  await on(); await contact(ANA, 1, { phone: "2222-3333", email: "otro@correo.test", website: "https://sitio.test", addressLine: "Calle 2" }); await hours(ANA, 2, [H(1)]); await facts(ANA, 3, { wifi: true }); lose(); await hours(ANA, 4, [H(2)]);
  assert.deepEqual(Object.keys(b.app.TABLES.dir_place_facts), ["place_id", "revision", "updated_at", "hours", "attributes"]);
  const view = (await many("select column_name c from information_schema.columns where table_name='dir_place_facts'")).map((r) => r.c); assert.deepEqual(view.sort(), ["attributes", "hours", "place_id", "revision", "updated_at"]);
  for (const t of ["dir_place_facts", "pending_writes", "first_actions", "refused_changes"]) { const all = JSON.stringify(d1(`select * from ${t}`)); for (const x of [PHONE, MAIL, "2222-3333", "otro@correo.test", "sitio.test", "Calle"]) assert.ok(!all.includes(x), `${t} ${x}`); }
  // Another key of the details, whatever it says, does not enter either; nor a business that nobody manages.
  await settle(); await admin(`update dir_places set attributes=attributes||'{"cuisine":"${MAIL}"}',revision=revision+1 where slug='soda-uno'`); await minute(); await same(); assert.ok(!JSON.stringify(d1("select * from dir_place_facts")).includes(MAIL)); assert.ok(!d1("select place_id p from dir_place_facts").some((r) => r.p === P(3)));
  // The other keys stay in the page while the services travel.
  lose(); assert.equal((await facts(ANA, 6, { wifi: false })).status, 200); const { attributes } = await page(); assert.equal(attributes.cuisine, MAIL); assert.equal(attributes.wifi, false); await settle(); await minute(); await same();
});

test("another account cannot: a client, another professional, whoever no longer manages it, an administrator, nobody", async () => {
  for (const first of [true, false]) {
    await start(); if (first) await on(); const rows = await many("select * from dir_places order by id");
    for (const [who, status] of [[EVA, 403], [LUIS, 403], [MARTA, 403], [ADMIN, 403], [null, 401]]) {
      assert.equal((await hours(who, 1, [H(1)])).status, status); assert.equal((await facts(who, 1, { wifi: true })).status, status); assert.equal((await contact(who, 1, { phone: "2222-3333" })).status, status);
      for (const query of [`?placeId=${P(1)}`, `?placeId=${P(1)}&parte=atributos`]) assert.equal((await call(who, "GET", { query })).status, status);
    }
    globalThis.__foreign = true; assert.equal((await hours(ANA, 1, [H(1)])).status, 403); globalThis.__foreign = false; assert.equal((await hours(ANA, 1, [H(1)], { headers: { "x-pro-expected-actor": LUIS } })).status, 403);
    await admin(`update profiles set is_disabled=true where id='${ANA}'`); assert.ok((await hours(ANA, 1, [H(1)])).status >= 401); assert.deepEqual(await many("select * from dir_places order by id"), rows); assert.equal((await of()).h, "1 08:00-12:00,1 13:00-17:30"); assert.deepEqual(pending(), []); if (first) await same();
  }
});

test("Supabase asks again who may, and what; refused, it goes back and they are told of which of the two", async () => {
  await on(); lose(); assert.equal((await hours(ANA, 1, [H(2)])).status, 200); await leaves(); await settle(); await minute(); await same(); assert.equal(await opens(), "1 08:00-12:00,1 13:00-17:30");
  const told = await b.app.unsavedChanges(ANA, ["hours", "attributes"]); assert.deepEqual(told.map((x) => [x.part, x.placeId]), [["hours", P(1)]]); assert.match(b.app.unsavedChangeText(told[0], false), /en el horario de "Lugar 1"/); assert.deepEqual(await b.app.unsavedChanges(LUIS, ["hours"]), []);
  await start(); await on(); lose(); await facts(ANA, 1, { wifi: true }); await leaves(); await settle(); assert.deepEqual((await b.app.unsavedChanges(ANA, ["hours", "attributes"])).map((x) => x.part), ["attributes"]); await minute(); await same(); assert.equal((await page()).attributes.wifi, false);
  // Refused while they wait for the answer: they hear it then, from the database.
  await start(); await on(); s.slow = { before: leaves }; assert.equal((await hours(ANA, 1, [H(2)])).status, 403); assert.deepEqual(await b.app.unsavedChanges(ANA, ["hours"]), []); await same();
  await start(); await on(); s.slow = { before: () => admin("update dir_places set revision=revision+1,phone='2222-0000' where slug='soda-uno'") }; assert.equal((await hours(ANA, 1, [H(2)])).status, 409); await minute(); await same();
  // What the application would never send.
  await start(); await on(); const put = async (steps, until = 9e3) => (await b.rpc("area_apply", { p_tables: ["dir_place_facts"], p_writes: [{ k: "x", t: "dir_place_facts", key: [P(1)], row: steps === null ? null : { hours: [], carried: steps } }], p_until: new Date(Date.now() + until).toISOString() })).results[0].ok;
  const step = (change = {}, actor = ANA, turn = 0) => ({ turn, actor, change: { actionId: act(), placeId: P(1), revision: 1, action: "hours", hours: [H(4)], ...change } }), was = await of();
  for (const bad of [null, "x", [], [step({}, null)], [step({}, uid(999))], [step({}, LUIS)], [step({}, EVA)], [step({}, MARTA)], [step({ placeId: P(5) })], [step({ revision: 7 })], [step({ hours: [H(9)] })], [step({ extra: 1 })], [step({ action: "contact", hours: undefined, place: { phone: "2222-3333" } })]]) { await put(bad); assert.deepEqual(await of(), was, JSON.stringify(bad)); }
  const good = step(); await assert.rejects(put([good], -1), /too late/); await put([good]); await put([good]); assert.deepEqual([(await of()).h, (await of()).r], ["4 08:00-17:00", 2]);
  // The same identifier, already used for another business, is not a receipt of this one.
  const used = act(); await hours(ANA, 1, [H(1)], { placeId: P(4), actionId: used }); await put([step({ actionId: used, revision: 2, hours: [] })]); assert.equal((await of()).r, 2);
});

test("Supabase failing while it is sent: kept, shown, sent once and in order, the hours and the services together", async () => {
  await on(); lose(); const one = await hours(ANA, 1, [H(2)]); assert.deepEqual(canonical(one.body), canonical({ placeId: P(1), revision: 2, action: "hours" })); assert.equal((await of()).r, 1); assert.equal(await opens(), "2 08:00-17:00"); assert.equal(await source(), "owner"); assert.deepEqual([(await mine()).body.revision, (await mine()).body.phone], [2, PHONE]); await minute(); assert.equal(await opens(), "2 08:00-17:00");
  lose(); assert.equal((await facts(ANA, 2, { wifi: true })).status, 200); lose(); assert.equal((await facts(ANA, 3, { parking: null })).status, 200); assert.deepEqual((await mine("a")).body.values.wifi, true); await settle(); await minute(); await same(); const left = await of(); assert.deepEqual([left.r, left.h, canonical(left.a)], [4, "2 08:00-17:00", canonical({ wifi: true, paymentMethods: ["card", "sinpe"] })]);
  // The answer is lost, and another change comes: what is already there is not done again, and the new one is.
  s.slow = { after: async () => { throw new Error("lost"); } }; await facts(ANA, 4, { terrace: true }); assert.equal((await of()).r, 5); lose(); await facts(ANA, 5, { terrace: false, delivery: true }); await settle(); await minute(); await same(); assert.deepEqual([(await of()).r, (await of()).a.terrace, (await of()).a.delivery], [6, false, true]); assert.equal(await count(`dir_place_history where place_id='${P(1)}'`), 5);
  // Changed while the first one was on its way; two at once; without D1 nothing is said to be saved.
  s.slow = { before: async () => { await facts(ANA, 7, { wifi: false }); } }; await hours(ANA, 6, [H(3)]); await settle(); await same(); assert.deepEqual([(await of()).r, (await of()).h, (await of()).a.wifi], [8, "3 08:00-17:00", false]);
  assert.deepEqual((await Promise.all([hours(ANA, 8, [H(1)]), hours(ANA, 8, [H(2)])])).map((r) => r.status).sort(), [200, 409]); await settle(); await same(); assert.deepEqual(d1("select * from refused_changes"), []);
  globalThis.__d1.down = true; assert.equal((await hours(ANA, 9, [H(5)])).status, 503); globalThis.__d1.down = false; await minute(); await same();
});

test("the contact is never saved first, goes after what waits, and is never shown old with a new revision", async () => {
  await on(); s.asked.length = 0; assert.equal((await contact(ANA, 1, { phone: "2222-3333" })).status, 200); assert.ok(asked("dir_owner_place_update") && !asked("area_apply"));
  lose(); await hours(ANA, 2, [H(2)]); assert.equal((await contact(ANA, 3, { phone: "2222-4444" })).status, 503); age(20_000); assert.equal((await contact(ANA, 3, { phone: "2222-4444" })).status, 200); const now = await of(); assert.deepEqual([now.r, now.h, now.p], [4, "2 08:00-17:00", "2222-4444"]); await minute(); await same();
  // The contact changed in the database, and the copy of the business does not know it yet while that of the hours does: the database answers.
  await admin("update dir_places set phone='2222-5555',revision=revision+1 where slug='soda-uno'"); await b.app.syncArea(globalThis.__d1, b.rpc, "horarios", "demo.supabase.co"); assert.equal(d1("select revision r from dir_place_facts where place_id=?", P(1))[0].r, 5); const seen = (await mine()).body; assert.ok(seen.revision === 5 ? seen.phone === "2222-5555" : seen.phone === "2222-4444" && seen.revision === 4);
});

test("D1 first: the queries of each action; the same one asked twice gives the same", async () => {
  const ask = async (f) => { s.asked.length = 0; const r = await f(); assert.equal(r.status, 200); return s.asked.filter((x) => !/profiles$/.test(x)); }, three = async () => [await ask(() => hours(ANA, 1, [H(1)])), await ask(() => facts(ANA, 2, { wifi: true })), await ask(() => contact(ANA, 3, { phone: "2222-3333" })), await ask(() => mine())];
  const copied = ["area_sync_changes", "area_sync_pending"], before = await three(); await start(); await on({ write: false }); const copying = await three(); await start(); await on(); const now = await three(); await same();
  assert.deepEqual({ before, copying, now }, { before: [["admin:professionals", "dir_owner_place_update"], ["admin:professionals", "dir_owner_place_attributes_write"], ["admin:professionals", "dir_owner_place_update"], ["dir_owner_place_read"]], copying: [["admin:professionals", "dir_owner_place_update", ...copied], ["admin:professionals", "dir_owner_place_attributes_write", ...copied], ["admin:professionals", "dir_owner_place_update", ...copied], []],
    // The contact also brings the copy of the hours: one more.
    now: [["admin:professionals", "area_apply"], ["admin:professionals", "area_apply"], ["admin:professionals", "dir_owner_place_update", "area_sync_changes", ...copied], []] });
});

test("the same action again, also after going back, gives its receipt; refused, it is not said to be done", async () => {
  await on(); const twice = { actionId: act() }, r = await Promise.all([hours(ANA, 1, [H(1)], twice), hours(ANA, 1, [H(1)], twice)]); assert.deepEqual(r[0], r[1]); assert.equal(r[0].status, 200); assert.equal((await hours(ANA, 1, [H(2)], twice)).status, 400);
  const some = { actionId: act() }, f = await facts(ANA, 2, { wifi: true }, some); assert.equal(f.status, 200); process.env.PLACE_D1_WRITE = "0";
  for (const inD1 of [true, false]) { if (!inD1) globalThis.__d1.sql.exec("delete from first_actions"); assert.deepEqual(canonical(await hours(ANA, 1, [H(1)], twice)), canonical(r[0])); assert.deepEqual(canonical(await facts(ANA, 2, { wifi: true }, some)), canonical(f)); } assert.equal((await of()).r, 3);
  await start(); await on(); lose(); await hours(ANA, 1, [H(2)], twice); await leaves(); await settle(); assert.equal((await hours(ANA, 1, [H(2)], twice)).status, 403);
});

test("back at once, in D1 or in the deployment, with a change on its way: nothing is lost", async () => {
  const back = { d1: () => { set("hours", "0"); set("attributes", "0"); }, variable: () => { process.env.PLACE_D1_WRITE = "0"; }, schema: () => set("schema", "apagada") };
  for (const [how, off] of Object.entries(back)) {
    await start(); await on(); lose(); await hours(ANA, 1, [H(2)]); off(); assert.equal((await facts(ANA, 2, { wifi: true })).status, 503, how); age(20_000); s.asked.length = 0; assert.equal((await facts(ANA, 2, { wifi: true })).status, 200, how); assert.ok(asked("dir_owner_place_attributes_write")); assert.deepEqual([(await of()).r, (await of()).h, (await of()).a.wifi], [3, "2 08:00-17:00", true], how);
    set("schema", "1"); await minute(); await same(how);
  }
  // One switch does not turn the other on.
  await start(); await on(); set("attributes", "0"); s.asked.length = 0; await facts(ANA, 1, { wifi: true }); assert.ok(asked("dir_owner_place_attributes_write")); await hours(ANA, 2, [H(1)]); assert.ok(asked("area_apply")); await same();
  // Without the copy of the business nobody would see it: Supabase first.
  delete process.env.BUSINESS_D1_READ; s.asked.length = 0; assert.equal((await hours(ANA, 3, [H(2)])).status, 200); assert.ok(asked("dir_owner_place_update"));
});

test("before 914 or 0053 everything goes on as it was; undone, too; only the service reads or calls it; an account that is deleted leaves its queue", async () => {
  await start({ sql: false, d1: false }); for (const k of ["REVIEWS_D1_SYNC", "REVIEWS_D1_READ", "PLACE_D1_SYNC", "PLACE_D1_READ", "PLACE_D1_WRITE", "BUSINESS_D1_SYNC", "BUSINESS_D1_READ"]) process.env[k] = "1"; for (const a of ["resenas", "ficha", "negocio"]) for (let i = 0; i < 4; i++) await b.app.syncArea(globalThis.__d1, b.rpc, a, "demo.supabase.co", () => Date.now() + i * 60_000);
  assert.equal((await b.app.syncArea(globalThis.__d1, b.rpc, "horarios", "demo.supabase.co")).reason, "schema"); s.asked.length = 0; assert.equal((await hours(ANA, 1, [H(2)])).status, 200); assert.ok(asked("dir_owner_place_update")); assert.equal(await opens(), "2 08:00-17:00"); assert.equal((await facts(ANA, 2, { wifi: true })).status, 200); assert.equal((await mine()).body.revision, 3); await drain(); assert.deepEqual(pending(), []);
  await start(); await hours(ANA, 1, [H(1)]); await facts(ANA, 2, { wifi: true }); await mine(); assert.equal(globalThis.__d1.queries, 0, "off, D1 is not touched");
  await start(); await on(); lose(); await hours(ANA, 1, [H(2)]); age(); const later = await b.app.olvidarNegocios(ANA); await later(); assert.equal((await of()).h, "2 08:00-17:00"); assert.deepEqual(d1("select * from first_actions"), []); await same();
  await s.pg.exec("reset role"); for (const role of ["anon", "authenticated"]) { assert.equal((await many(`select has_function_privilege('${role}','apply_dir_place_facts(jsonb,jsonb)','execute') p`))[0].p, false); assert.equal((await many(`select has_table_privilege('${role}','dir_place_facts','select') p`))[0].p, false); }
  const rows = await many("select * from dir_places order by id"); set("hours", "0"); set("attributes", "0"); set("schema", "0"); await admin(read("docs/infra/rollback/914_place_facts_apart.sql")); assert.deepEqual(await many("select * from dir_places order by id"), rows); assert.equal((await facts(ANA, 2, { parking: false })).status, 200);
  set("schema", "1"); await admin(migration("914")); set("hours", "1"); await on(); await same(); assert.equal(state("leads"), "1");
});
