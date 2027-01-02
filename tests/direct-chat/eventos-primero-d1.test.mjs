// Run: node --test tests/direct-chat/eventos-primero-d1.test.mjs
// D1 saves an event of a business first and Supabase receives it after (docs/infra/lo-del-dueno-primero-d1.md): the real routes, of Mi negocio and of Pro, over the real functions (_negocio.mjs)
// and 910 and 911. Never a hosted database.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { ADMIN, ANA, EVA, LUIS, MARTA, P, business } from "./_negocio.mjs";
import { canonical, migration, read, uid } from "./_d1-primero.mjs";

const E = (n) => uid(300 + n), H = 3_600_000, now = Math.floor(Date.now() / 60_000) * 60_000, at = (hours) => new Date(now + hours * H).toISOString();
const row = (n, p, title, hours, more = "") => `insert into dir_events(id,place_id,title,starts_at,created_by,created_at,updated_at,reviewed${more && ",status,moderation_status,moderation_reason,moderated_by,moderated_at"}) values('${E(n)}','${P(p)}','${title}','${at(hours)}','${ANA}',now()-interval '3 days',now()-interval '3 days',true${more});`;
const b = await business({ part: "events", tables: ["dir_events"], route: "lugar", sql: "911", d1: "0049_events_first", before: { sql: ["910"], d1: ["0048_offers_first"] }, more: "export * as pro from './src/app/api/pro/place-events/route';export {eventAct} from './src/lib/directory/d1/place-first';",
  seed: row(1, 1, "Trova", 48) + row(2, 1, "Pasado", -90) + row(3, 1, "Cancelado", 50, ",'cancelled','published',null,null,null") + row(4, 1, "Oculto", 60, `,'published','hidden','No es un evento','${ADMIN}',now()`) + row(90, 5, "De Luis", 48) });
const { s, call, on, start, same, drain, minute, age, set, state, pending, count, many, admin, lose, asked } = b;
beforeEach(() => start()); after(() => s.pg?.close());
let acts = 0; const F = (title = "Karaoke", hours = 24, more = {}) => ({ title, startsAt: at(hours), ...more });
const send = (who, input, from) => call(who, "POST", { from, body: { op: "event", input: { actionId: uid(9000 + ++acts), ...input } } });
const create = (who, n, event = F(), p = 1, from) => send(who, { action: "create", eventId: E(n), placeId: P(p), event }, from), update = (who, n, revision, event = F("Cambiado"), from) => send(who, { action: "update", eventId: E(n), revision, event }, from), cancel = (who, n, revision, from) => send(who, { action: "cancel", eventId: E(n), revision }, from);
const list = (who, p = 1, from) => call(who, "GET", { from, query: `?placeId=${P(p)}` }), order = (who, more = {}, from) => call(who, "POST", { from, body: { op: "order", input: { actionId: uid(9000 + ++acts), placeId: P(1), revision: 0, channel: "phone", value: "2222-3333", ...more } } });
const of = async (n) => (await many("select title t,status s,revision r,reviewed v,moderation_status m from dir_events where id=$1", [E(n)]))[0], open = async () => (await b.app.placeFromCopy("dir_place_events_public", { p_slug: "soda-uno" })).data.map((e) => e.title);
const settle = async () => { for (let i = 0; i < 6 && pending().length; i++) { age(); await drain(); } };
const bare = (v) => canonical(JSON.parse(JSON.stringify(v, (k, x) => (k === "updatedAt" ? undefined : x))));

/** Everything, allowed and not, with the answer and what is left. */
async function everything() {
  const out = [], run = async (r) => { r = await r; out.push([r.status, bare(r.body)]); };
  await run(create(ANA, 10, F("  Noche  de \"ñ\" 🙂 ", 24, { endsAt: at(30), priceText: " ₡3 000 ", description: "Uno\ndos" }))); await run(create(ANA, 10)); await run(create(ANA, 90)); await run(create(ANA, 11, F("Con zona", 24, { startsAt: `${at(24 - 6).slice(0, 19)}-06:00` })));
  await run(update(ANA, 10, 1, F("Otra noche"))); await run(update(ANA, 10, 1)); await run(cancel(ANA, 10, 1)); await run(cancel(ANA, 10, 2)); await run(update(ANA, 10, 3)); await run(cancel(ANA, 10, 3));
  await run(update(ANA, 4, 1, F("Sigue oculto", 61))); await run(update(ANA, 2, 1, F("Se repite", 5))); await run(cancel(ANA, 1, 1)); await run(update(ANA, 90, 1)); await run(cancel(ANA, 77, 1)); await run(cancel(ANA, 3, 1));
  for (const bad of [F("x"), F("🙂a"), F("Vea www.sitio.test"), F("Viejo", -30), F("Lejos", 24 * 400), F("Al revés", 24, { endsAt: at(23) }), F("Largo", 24, { endsAt: at(24 * 16) }), F("Hora", 24, { startsAt: "mañana" }), F("Precio", 24, { priceText: "" }), F("De más", 24, { otro: 1 })]) await run(create(ANA, 12, bad));
  await run(create(ANA, 13, F("Espacio\u00a0raro"))); for (const p of [2, 3, 5, 77]) await run(create(ANA, 30, F(), p)); await run(create(ANA, 31, F(), 4)); await run(order(ANA, { value: "2222-3333" }));
  return out;
}
test("the same answers, lists and rows off, copying, with the switch of D1 off and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "copy", "menu", "first"]) {
    await start(); if (mode !== "off") await on({ write: mode !== "copy", part: mode === "first" }); s.asked.length = 0;
    const out = await everything(); if (mode === "menu") assert.ok(!asked("area_apply")); if (mode === "first") { assert.ok(asked("area_apply")); await settle(); }
    const seen = []; for (const p of [1, 2, 3, 4, 5]) { const r = await list(ANA, p); seen.push([r.status, bare(r.body)]); }
    all[mode] = [out, seen, (await many("select to_jsonb(t)-'{created_at,updated_at,moderated_at}'::text[] j from dir_events t order by id")).map((r) => canonical(r.j)), (await many("select event_id e,revision r,action a,actor_id w,snapshot-'updatedAt' s from dir_event_history order by event_id,revision")).map(canonical),
      (await many("select input-'actionId' i,result-'updatedAt' r from dir_place_actions where input ? 'eventId' order by input->>'eventId',(result->>'revision')::int")).map(canonical)]; if (mode !== "off") await same(mode);
  }
  assert.deepEqual(all.copy, all.off); assert.deepEqual(all.menu, all.off); assert.deepEqual(all.first, all.off);
  assert.deepEqual(all.off[0].map((r) => r[0]), [200, 400, 400, 200, 200, 409, 409, 200, 409, 409, 200, 200, 200, 403, 404, 409, ...Array(10).fill(400), 200, 403, 403, 403, 404, 200, 200]);
  assert.equal(all.off[1][0][1].events.items.find((e) => e.id === E(4)).moderationReason, "No es un evento");
});

test("D1 first: one call takes it to Supabase, and opening the list only asks for the order button, which stays there", async () => {
  const ask = async (f) => { s.asked.length = 0; assert.equal((await f()).status, 200); return s.asked.filter((x) => !/profiles$/.test(x)).sort(); }, all = async () => [await ask(() => create(ANA, 10)), await ask(() => update(ANA, 10, 1)), await ask(() => list(ANA))];
  const before = await all(); await start(); await on({ write: false }); const copying = await all(); await start(); await on(); const first = await all(); await same();
  assert.deepEqual(before, [["admin:professionals", "dir_event_mutate"], ["admin:professionals", "dir_event_mutate"], ["dir_events_owner_list", "dir_order_link_read"]]); assert.deepEqual(copying.map((x) => x.length), [4, 4, 2]); assert.deepEqual(first, [["admin:professionals", "area_apply"], ["admin:professionals", "area_apply"], ["dir_order_link_read"]]); assert.equal(await count("area_sync_log"), 0);
  assert.deepEqual(await ask(() => order(ANA)).then((x) => x.includes("dir_order_link_mutate") && !x.includes("area_apply")), true); assert.ok(!JSON.stringify(globalThis.__d1.sql.prepare("select * from first_actions").all()).includes("2222"));
});

test("another account cannot read or change them, by neither route: a client, another professional, whoever no longer manages it, an administrator, nobody", async () => {
  for (const first of [true, false]) {
    await start(); if (first) await on(); const rows = await many("select * from dir_events order by id");
    for (const from of ["route", "pro"]) for (const [who, status] of [[EVA, 403], [LUIS, 403], [MARTA, 403], [ADMIN, 403], [null, 401]]) for (const r of [await list(who, 1, from), await create(who, 50, F(), 1, from), await update(who, 1, 1, F(), from), await cancel(who, 1, 1, from)]) { assert.equal(r.status, status); assert.ok(!JSON.stringify(r.body).includes("Trova")); }
    assert.equal((await create(LUIS, 1, F(), 5)).status, 400); globalThis.__foreign = true; assert.equal((await cancel(ANA, 1, 1)).status, 403); globalThis.__foreign = false;
    assert.equal((await call(ANA, "POST", { headers: { "x-pro-expected-actor": LUIS }, body: { op: "event", input: { action: "cancel", actionId: uid(9900), eventId: E(1), revision: 1 } } })).status, 403);
    await admin(`update profiles set is_disabled=true where id='${ANA}'`); assert.ok((await cancel(ANA, 1, 1)).status >= 401); assert.ok((await list(ANA)).status >= 401);
    assert.deepEqual(await many("select * from dir_events order by id"), rows); assert.deepEqual(pending(), []); assert.equal(await count("dir_event_history"), 0); if (first) await same();
  }
});

test("Supabase asks again who may, and what: nothing gets in by its function that would not by the usual one", async () => {
  await on(); lose(); assert.equal((await create(ANA, 10)).status, 200); lose(); assert.equal((await cancel(ANA, 1, 1)).status, 200);
  await admin(`update dir_place_managers set status='revoked',revoked_at=now(),revoke_reason='left' where user_id='${ANA}'`); await settle(); await minute(); await same(); assert.equal(await of(10), undefined); assert.equal((await of(1)).s, "published"); assert.equal((await list(ANA)).status, 403); assert.equal(await count("dir_event_history"), 0);
  let k = 0; const put = async (n, x, until = 9e3) => (await b.rpc("area_apply", { p_tables: ["dir_events"], p_writes: [{ k: "x", t: "dir_events", key: [E(n)], row: x }], p_until: new Date(Date.now() + until).toISOString() })).results[0].ok;
  const by = (actor) => ({ carried: { id: uid(9900 + ++k), actor, change: {} } }), good = () => ({ place_id: P(5), title: "Buena", starts_at: at(24), ends_at: null, price_text: null, description: null, status: "published", moderation_status: "published", revision: 1, created_at: at(0), updated_at: at(0), ...by(LUIS) });
  for (const bad of [{ carried: undefined }, { carried: null }, by(EVA), by(uid(999)), { place_id: P(1) }, { place_id: P(77) }, { title: "x" }, { title: null }, { title: "www.sitio.test" }, { starts_at: null }, { starts_at: at(-40) }, { starts_at: at(24 * 400) }, { ends_at: at(1) }, { ends_at: at(24 * 30) }, { status: "otra" }, { status: null }, { revision: 0 }, { price_text: "" }]) assert.equal(await put(60, { ...good(), ...bad }), false, JSON.stringify(bad));
  // Over the one of another place, over an older one, over a cancelled one, and what only the team decides.
  await put(1, { ...good(), revision: 9 }); assert.equal((await of(1)).t, "Trova"); await put(90, { ...good(), title: "x", revision: 9 }); await put(90, { ...good(), starts_at: at(-40), revision: 9 }); await put(90, null); assert.equal((await of(90)).r, 1); assert.equal(await count("dir_event_history"), 0);
  await admin(`insert into dir_place_managers(id,place_id,user_id,role,granted_by) values('${uid(450)}','${P(1)}','${LUIS}','manager','${ADMIN}')`); await put(3, { ...good(), place_id: P(1), revision: 9 }); assert.equal((await of(3)).s, "cancelled"); await put(4, { ...good(), place_id: P(1), revision: 2 }); assert.deepEqual([(await of(4)).m, (await of(4)).v, (await of(4)).t], ["hidden", false, "Buena"]);
  assert.equal(await put(61, { ...good(), place_id: P(1) }), true); assert.equal(await put(61, { ...good(), place_id: P(1), title: "Vieja" }), true); assert.equal((await of(61)).t, "Buena"); await assert.rejects(put(62, { ...good(), place_id: P(1) }, -1), /too late/);
  assert.equal(await put(63, { ...good(), place_id: P(1), starts_at: at(-30), created_at: at(-24), updated_at: at(-24) }), true, "it was good when it was written");
});

test("two at once, the same one asked twice, and the limits", async () => {
  await on(); assert.deepEqual((await Promise.all([update(ANA, 1, 1, F("Una")), update(ANA, 1, 1, F("Otra"))])).map((r) => r.status).sort(), [200, 409]); await settle(); await same(); assert.equal((await of(1)).r, 2); assert.equal((await of(1)).v, false, "the team looks at it again");
  const again = { actionId: uid(8000), action: "create", eventId: E(20), placeId: P(1), event: F("Una") }, twins = await Promise.all([send(ANA, again), send(ANA, again), send(ANA, again)]); assert.deepEqual(twins[0], twins[1]); assert.deepEqual(twins[0], twins[2]); assert.equal(twins[0].status, 200); assert.equal((await send(ANA, { ...again, event: F("Otra") })).status, 400); await settle(); await same();
  // Asked again when Supabase is the one that saves: D1 still has the receipt, and once it is gone from there, Supabase has it too.
  process.env.PLACE_D1_WRITE = "0"; for (const inD1 of [true, false]) { if (!inD1) globalThis.__d1.sql.exec("delete from first_actions"); s.asked.length = 0; const r = await send(ANA, again); assert.deepEqual([r.status, r.body.title, r.body.revision], [200, "Una", 1]); assert.equal(asked("dir_event_mutate"), !inD1); } assert.equal(await count("dir_event_history where action='create'"), 1); process.env.PLACE_D1_WRITE = "1";
  const many10 = await Promise.all(Array.from({ length: 11 }, (_, i) => create(ANA, 21 + i, F(`Número ${i}`, 30 + i)))); assert.equal(many10.filter((x) => x.status === 200).length, 9); assert.ok(many10.filter((x) => x.status !== 200).every((x) => x.status === 429)); await settle(); await same(); assert.equal(await count("dir_events where created_at>now()-interval '1 day'"), 10);
});

test("Supabase failing while it is sent: kept, shown to whoever manages it and to the public, and sent once; without D1 nothing is said to be saved", async () => {
  await on(); lose(); assert.equal((await create(ANA, 10)).status, 200); assert.equal(await of(10), undefined); const names = async () => (await list(ANA)).body.events.items.map((e) => e.title); assert.ok((await names()).includes("Karaoke")); assert.deepEqual(await open(), ["Karaoke", "Trova"]);
  await minute(); assert.ok((await names()).includes("Karaoke"), "the copy does not take it away"); await settle(); await same(); assert.equal((await of(10)).t, "Karaoke");
  s.slow = { after: async () => { throw new Error("lost"); } }; await cancel(ANA, 10, 1); await settle(); await same(); assert.equal(await count("dir_event_history"), 2);
  // Made, changed and cancelled before it arrives: it arrives cancelled. Changed while the first one was on its way: the last one stays.
  lose(); await create(ANA, 11); lose(); await update(ANA, 11, 1); lose(); await cancel(ANA, 11, 2); assert.deepEqual(await open(), ["Trova"]); await settle(); await same(); assert.deepEqual([(await of(11)).s, (await of(11)).r, (await of(11)).t], ["cancelled", 3, "Cambiado"]);
  s.slow = { before: async () => { await update(ANA, 1, 2, F("Segunda", 49)); } }; await update(ANA, 1, 1, F("Primera", 49)); await settle(); await same(); assert.deepEqual([(await of(1)).t, (await of(1)).r], ["Segunda", 3]);
  // The team hides it while a change waits: it stays hidden.
  lose(); await update(ANA, 1, 3, F("Tercera", 49)); await admin(`update dir_events set reviewed=true where false;select set_config('dir.event_moderation','on',false);update dir_events set moderation_status='hidden',moderation_reason='Motivo',moderated_by='${ADMIN}',moderated_at=now() where id='${E(1)}';select set_config('dir.event_moderation','off',false)`); await settle(); await minute(); await same(); assert.deepEqual([(await of(1)).t, (await of(1)).m], ["Tercera", "hidden"]); assert.deepEqual(await open(), []);
  globalThis.__d1.down = true; assert.equal((await create(ANA, 13)).status, 503); assert.equal((await cancel(ANA, 4, 1)).status, 503); assert.equal((await list(ANA)).status, 503); globalThis.__d1.down = false; await minute(); await same(); assert.equal(await of(13), undefined); assert.equal((await of(4)).s, "published");
});

test("Pro and the order button go on in Supabase, after what waits; a member of the team keeps the permissions of the role", async () => {
  await on(); lose(); await create(ANA, 10); age(20_000); s.asked.length = 0; const seen = await list(ANA, 1, "pro"); assert.ok(seen.body.events.items.some((e) => e.id === E(10))); assert.ok(asked("dir_events_owner_list")); globalThis.__member = { ownerId: ANA, memberId: EVA };
  lose(); await create(ANA, 11); age(20_000); const r = await cancel(ANA, 11, 1, "pro"); assert.equal(r.status, 403, "without a role in that company"); assert.equal((await of(11)).s, "published"); globalThis.__member = null; assert.equal((await list(ANA, 1, "pro")).status, 200); await settle(); await same();
});

test("back at once, in D1 or in the deployment, with changes on their way: nothing is lost", async () => {
  const back = { d1: () => set("events", "0"), variable: () => { process.env.PLACE_D1_WRITE = "0"; }, schema: () => set("schema", "apagada") };
  for (const [how, off] of Object.entries(back)) {
    await start(); await on(); lose(); await create(ANA, 10); off(); assert.equal((await cancel(ANA, 10, 1)).status, 503, `${how}: it waits for its turn`); age(20_000); s.asked.length = 0; assert.equal((await cancel(ANA, 10, 1)).status, 200, how); assert.ok(asked("dir_event_mutate")); assert.ok((await list(ANA)).body.events.items.some((e) => e.id === E(10) && e.status === "cancelled"));
    set("schema", "1"); await minute(); await same(how); assert.equal((await of(10)).r, 2); if (how === "d1") { assert.equal(state("leads"), "1", "the menu goes on"); set("events", "1"); s.asked.length = 0; assert.equal((await create(ANA, 11)).status, 200); assert.ok(!asked("dir_event_mutate")); }
  }
});

test("before 911 or 0049 everything goes on as it was; undone, too; only the service calls 911", async () => {
  for (const o of [{ sql: false }, { d1: false, sql: false }]) { await start(o); await on({ part: o.d1 !== false }); s.asked.length = 0; assert.equal((await create(ANA, 10)).status, 200); assert.ok(asked("dir_event_mutate")); assert.equal((await cancel(ANA, 10, 1)).status, 200); assert.equal((await list(ANA)).body.events.items.length, 5); await minute(); assert.deepEqual(pending(), []); assert.equal((await open()).length, 1); }
  // 911 arrives with the switch on: what was copied without revisions is not used until it is copied again.
  await start({ sql: false }); await on(); await admin(migration("911")); assert.equal((await create(ANA, 10)).status, 200); await on(); assert.equal((await cancel(ANA, 10, 1)).status, 200); assert.ok(!asked("dir_event_mutate")); await same();
  set("events", "0"); await s.pg.exec("reset role"); for (const role of ["anon", "authenticated"]) assert.equal((await many(`select has_function_privilege('${role}','apply_dir_events(jsonb,jsonb)','execute') p`))[0].p, false);
  await admin(read("docs/infra/rollback/911_events_from_d1.sql")); await on({ part: false }); assert.equal((await create(ANA, 11)).status, 200); assert.equal((await list(ANA)).status, 200); assert.equal((await open()).length, 2); await admin(migration("911"));
  await start(); await create(ANA, 10); assert.equal(globalThis.__d1.queries, 0, "off, D1 is not touched"); await start(); await on(); await create(ANA, 10); assert.equal(globalThis.__d1.sql.prepare("select count(*) n from first_actions").get().n, 1); globalThis.__d1.sql.exec("update first_actions set at=at-90000000"); await drain(); assert.equal(globalThis.__d1.sql.prepare("select count(*) n from first_actions").get().n, 0);
});
