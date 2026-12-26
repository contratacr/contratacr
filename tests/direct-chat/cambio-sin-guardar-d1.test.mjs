// Run: node --test tests/direct-chat/cambio-sin-guardar-d1.test.mjs
// A change of a business that D1 saved and Supabase refused when it arrived (docs/infra/lo-del-dueno-primero-d1.md, section 6): whoever made it is told, asking again does not say yes, going back
// gives the same receipt, and the account that is deleted leaves nothing here. The real routes over the real functions (_negocio.mjs) and 909 to 912. Never a hosted database.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { ADMIN, ANA, EVA, LUIS, MARTA, P, business } from "./_negocio.mjs";
import { read, uid } from "./_d1-primero.mjs";

const b = await business({ part: "about", tables: ["pro_menu_settings", "pro_menu_sections", "pro_menu_items", "dir_place_offers", "dir_events", "dir_place_about"], route: "perfil", sql: "912", d1: "0050_about_first", before: { sql: ["910", "911"], d1: ["0048_offers_first", "0049_events_first"] },
  seed: `insert into dir_place_about(place_id,about,revision,updated_by) values('${P(1)}','Somos una soda',3,'${ANA}');insert into pro_menu_settings(place_id) values('${P(1)}');insert into pro_menu_sections(id,place_id,name_es,sort,status) values('${uid(301)}','${P(1)}','Platos',0,'active');`,
  more: `export * as menu from './src/app/api/negocio/menu/route';export * as offers from './src/app/api/negocio/ofertas/route';export * as events from './src/app/api/negocio/lugar/route';export * as close from './src/app/api/negocio/sin-guardar/route';
   export {unsavedChanges} from './src/lib/directory/unsaved-changes';export {unsavedChangeText} from './src/lib/directory/unsaved-changes-text';export {olvidarNegocios} from './src/lib/account-deletion/olvidar';` });
const { s, call, start, same, drain, age, set, pending, count, many, admin, lose, asked } = b, d1 = (q, ...v) => globalThis.__d1.sql.prepare(q).all(...v);
const on = async () => { await b.on(); set("offers", "1"); set("events", "1"); };
beforeEach(() => start()); after(() => s.pg?.close());
let acts = 0; const next = () => uid(9000 + ++acts), day = (n) => new Date(Date.now() - 6 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const about = (text = "Nueva", revision = 3) => ({ from: "route", body: { action: "about", actionId: next(), placeId: P(1), revision, about: text } });
const section = (nameEs = "Postres", n = 310) => ({ from: "menu", body: { action: "section_create", actionId: next(), placeId: P(1), sectionId: uid(n), section: { nameEs } } });
const rename = (nameEs, revision = 1) => ({ from: "menu", body: { action: "section_update", actionId: next(), placeId: P(1), sectionId: uid(301), revision, section: { nameEs } } });
const offer = () => ({ from: "offers", body: { op: "create", offerId: next(), placeId: P(1), title: "Dos por uno", terms: "Solo martes", startsOn: day(0), endsOn: day(9), onCheckin: false } });
const event = () => ({ from: "events", body: { op: "event", input: { action: "create", actionId: next(), eventId: next(), placeId: P(1), event: { title: "Música en vivo", startsAt: new Date(Date.now() + 86_400_000).toISOString() } } } });
const post = (who, what) => call(who, "POST", what), told = (who, ...parts) => { return b.app.unsavedChanges(who, parts.length ? parts : ["menu", "offers", "events", "about"]); };
const settle = async () => { for (let i = 0; i < 6 && pending().length; i++) { age(); await drain(); } };
const leaves = () => admin(`update dir_place_managers set status='revoked',revoked_at=now(),revoke_reason='left' where user_id='${ANA}' and place_id='${P(1)}'`), returns = () => admin(`set session_replication_role=replica;update dir_place_managers set status='active',revoked_at=null,revoke_reason=null where user_id='${ANA}' and place_id='${P(1)}';set session_replication_role=origin`);
/** Saved in D1, and refused when it arrives. */
const refused = async (what) => { lose(); assert.equal((await post(ANA, what)).status, 200, what.from); await leaves(); await settle(); assert.deepEqual(pending(), []); };
const close = (who, body, more = {}) => call(who, "POST", { from: "close", body, ...more });

test("whoever made it is told the next time, on that screen, in both languages, until they close it", async () => {
  for (const [part, make] of [["menu", section], ["menu", () => rename("Otra")], ["offers", offer], ["events", event], ["about", about], ["about", () => about("")]]) {
    await start(); await on(); assert.deepEqual(await told(ANA), []); const from = Date.now(); await refused(make()); await b.minute(); await same(part);
    const [left, ...more] = await told(ANA); assert.deepEqual(more, []); assert.deepEqual([left.part, left.placeId, left.place], [part, P(1), "Lugar 1"], part); assert.ok(left.at >= from && left.at <= Date.now()); assert.equal((await told(ANA, part)).length, 1); assert.deepEqual(await told(ANA, ...["menu", "offers", "events", "about"].filter((x) => x !== part)), []);
    for (const who of [EVA, LUIS, MARTA, ADMIN]) assert.deepEqual(await told(who), []);
    assert.equal((await close(ANA, { part: left.part, placeId: left.placeId, at: left.at - 1 })).status, 200); assert.equal((await told(ANA)).length, 1, "one that came after what they saw stays"); assert.deepEqual((await close(ANA, { part: left.part, placeId: left.placeId, at: left.at })).body, { ok: true }); assert.deepEqual(await told(ANA), []);
  }
  const c = { part: "menu", place: "Soda Uno", at: Date.UTC(2026, 11, 26, 21, 40) }, text = b.app.unsavedChangeText;
  assert.equal(text(c, false).replace(/\s/g, " "), 'Un cambio que hizo en el menú de "Soda Uno" (26 de diciembre a las 3:40 p. m.) no se guardó. Revise cómo quedó y, si todavía lo necesita, hágalo de nuevo.');
  assert.match(text(c, true), /^A change you made to the menu of "Soda Uno" \(December 26.* was not saved\. Check how it looks now/); assert.match(text({ ...c, place: null }, false), /de su negocio \(/);
});

test("what Supabase takes is never told: also lost answers, several at once, and changes made while another travels", async () => {
  await on(); for (const what of [section(), rename("Uno"), offer(), event(), about()]) assert.equal((await post(ANA, what)).status, 200); await settle(); await same();
  s.slow = { after: async () => { throw new Error("lost"); } }; await post(ANA, rename("Dos", 2)); await settle(); lose(); await post(ANA, rename("Tres", 3)); lose(); await post(ANA, rename("Cuatro", 4)); assert.equal(pending().find((p) => p.k.includes("sections")).acts.split(",").length, 2); await settle(); await same();
  s.slow = { before: async () => { await post(ANA, rename("Seis", 6)); } }; await post(ANA, rename("Cinco", 5)); await settle(); await same(); await post(ANA, about("", 4)); await settle(); await post(ANA, about("Vuelve", 0)); await settle(); await same();
  assert.deepEqual(d1("select * from refused_changes"), []); assert.equal(d1("select * from first_actions where refused is not null").length, 0);
});

test("only the changes that were lost: those before that arrived, and those of somebody else, are not told", async () => {
  await on(); await admin(`insert into dir_place_managers(id,place_id,user_id,role,granted_by) values('${uid(450)}','${P(1)}','${LUIS}','manager','${ADMIN}')`); await b.minute();
  const good = rename("Llegó"); await post(ANA, good); await settle(); assert.deepEqual(pending(), []); lose(); assert.equal((await post(LUIS, offer())).status, 200); lose(); assert.equal((await post(ANA, about())).status, 200); await leaves(); await settle(); await b.minute(); await same();
  assert.deepEqual((await told(ANA)).map((x) => x.part), ["about"]); assert.deepEqual(await told(LUIS), []); assert.equal(await count("dir_place_offers"), 1);
});

test("asked again after Supabase refused it, it does not say yes; allowed again, it is done", async () => {
  for (const make of [section, () => rename("Otra"), event]) {
    await start(); await on(); const what = make(); await refused(what); await b.minute(); const again = await post(ANA, what); assert.equal(again.status, 403, what.from); assert.deepEqual(pending(), []); await same();
    await returns(); await b.minute(); assert.equal((await post(ANA, what)).status, 200); await settle(); await same(); const done = await count(what.from === "events" ? "dir_events" : `pro_menu_sections where name_es='${what.body.section.nameEs}'`); assert.equal(done, 1);
  }
});

test("asked again right after going back, the same receipt, and nothing is done twice; another change is not mistaken for it", async () => {
  const back = { variable: () => { process.env.PLACE_D1_WRITE = "0"; }, schema: () => set("schema", "apagada") };
  for (const [how, off] of Object.entries(back)) for (const make of [section, () => rename("Otra"), event]) for (const waits of [false, true]) {
    await start(); await on(); const what = make(); if (waits) lose(); const first = await post(ANA, what); assert.equal(first.status, 200); if (!waits) await settle(); off(); age();
    const again = await post(ANA, what); assert.equal(again.status, 200, `${how} ${what.from}`); assert.deepEqual(again.body, first.body); assert.deepEqual(pending(), []); assert.ok(!asked("pro_menu_mutate") && !asked("dir_event_mutate"));
    assert.equal(await count(what.from === "events" ? "dir_events" : `pro_menu_sections where name_es='${what.body.section.nameEs}'`), 1); const other = structuredClone(what); (other.body.section ?? other.body.input.event)[other.body.section ? "nameEs" : "title"] = "Distinta"; assert.ok((await post(ANA, other)).status >= 400);
    if (how === "variable") { globalThis.__d1.down = true; assert.equal((await post(ANA, what)).status, 503); globalThis.__d1.down = false; }
  }
});

test("each account closes only its own notice: a client, another professional, whoever managed it before, an administrator, nobody", async () => {
  await on(); await refused(about()); const [c] = await told(ANA), body = { part: c.part, placeId: c.placeId, at: c.at };
  for (const [who, status] of [[EVA, 200], [LUIS, 200], [MARTA, 200], [ADMIN, 200], [null, 401]]) { assert.equal((await close(who, body)).status, status); assert.equal((await told(ANA)).length, 1); }
  assert.equal((await close(ANA, body, { headers: { "x-pro-expected-actor": LUIS } })).status, 403); globalThis.__foreign = true; assert.equal((await close(ANA, body)).status, 403); globalThis.__foreign = false; for (const bad of [{}, { ...body, actor: ANA }, { ...body, part: "x'" }, { ...body, placeId: "1" }, { ...body, at: "1" }]) assert.equal((await close(ANA, bad)).status, 400);
  globalThis.__d1.down = true; assert.equal((await close(ANA, body)).status, 503); assert.deepEqual(await told(ANA), [], "the screen opens all the same"); globalThis.__d1.down = false; assert.equal((await told(ANA)).length, 1);
  await start(); assert.equal((await close(ANA, body)).status, 200); assert.deepEqual(await told(ANA), []); assert.equal(globalThis.__d1.queries, 0, "off, D1 is not touched");
});

test("an account that is deleted leaves nothing of it in the queues, and what it changed of the business stays", async () => {
  const inD1 = () => d1("select name from sqlite_master where type='table'").flatMap(({ name }) => d1(`select * from ${name}`).filter((r) => JSON.stringify(r).includes(ANA)).map(() => name)).filter((t) => ["first_actions", "refused_changes", "pending_writes"].includes(t));
  await on(); await refused(about()); await returns(); await b.minute(); await post(ANA, offer()); await settle(); lose(); await post(ANA, rename("Queda")); age(); assert.deepEqual([...new Set(inD1())].sort(), ["first_actions", "refused_changes"]);
  s.down = true; await assert.rejects(b.app.olvidarNegocios(ANA), /not sent yet/); assert.ok(inD1().length, "it is tried again"); s.down = false; age(); const later = await b.app.olvidarNegocios(ANA); assert.deepEqual(inD1(), []); assert.equal(await count("pro_menu_sections where name_es='Queda'"), 1); await same();
  // Something saved while it was being deleted: it goes too, and Supabase does not take it from nobody.
  lose(); await post(ANA, rename("Tarde", 2)); await later(); assert.deepEqual(inD1(), []); await settle(); await b.minute(); await same(); assert.equal(await count("pro_menu_sections where name_es='Tarde'"), 0); assert.deepEqual(d1("select * from refused_changes"), []);
  assert.match(read("src/lib/account-deletion/process.ts"), /await olvidarNegocios\(request\.user_id\)/); await start(); await (await b.app.olvidarNegocios(ANA))(); assert.equal(globalThis.__d1.queries, 0);
});

test("a day later what was done leaves, but not what still waits; notices leave in ninety days; before 0051 Supabase saves first", async () => {
  await on(); await post(ANA, offer()); await settle(); lose(); await post(ANA, rename("Uno")); lose(); await post(ANA, rename("Dos", 2)); globalThis.__d1.sql.exec(`update first_actions set at=at-90000000;update pending_writes set next_at=${Date.now() + 5e8}`); await drain(); assert.equal(d1("select * from first_actions").length, 2, "both changes of the note"); await settle(); await drain(); assert.deepEqual(d1("select * from first_actions"), []); await same();
  globalThis.__d1.sql.exec(`insert into refused_changes values('${LUIS}','menu','${P(5)}',${Date.now() - 91 * 86_400_000})`); await refused(about()); assert.deepEqual(d1("select actor from refused_changes").map((r) => r.actor), [ANA]);
  await start(); globalThis.__d1.sql.exec("drop table refused_changes;alter table pending_writes drop column acts;alter table first_actions drop column refused"); for (const k of ["REVIEWS_D1_SYNC", "PLACE_D1_SYNC", "PLACE_D1_READ", "PLACE_D1_WRITE"]) process.env[k] = "1"; await b.minute(); set("about", "1"); s.asked.length = 0;
  assert.equal((await post(ANA, about())).status, 200); assert.ok(asked("dir_owner_place_about_write")); assert.equal((await post(ANA, section())).status, 200); assert.ok(asked("pro_menu_mutate")); await b.minute(); assert.deepEqual(pending(), []); assert.deepEqual(await told(ANA), []); assert.equal((await close(ANA, { part: "menu", placeId: P(1), at: 1 })).status, 503);
});
