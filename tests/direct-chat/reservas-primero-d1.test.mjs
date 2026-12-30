// Run: node --test tests/direct-chat/reservas-primero-d1.test.mjs
// A table that somebody books, with or without an account, and what the business answers, first in the encrypted base (docs/infra/reservas-primero-d1.md): the real routes, engine and readers
// (_sellado.mjs) over 284, 815 and 960. No e-mail leaves: the notices go to the list in memory that the routes use.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { ADMIN, ANA, EVA, LUIS, MARTA, P, VARS, sealedSite } from "./_sellado.mjs";
import { d1, migration, read, uid } from "./_d1-primero.mjs";

process.env.DIR_VISITOR_PEPPER = "x".repeat(40);
const b = await sealedSite(`export * as book from './src/app/api/lugar/[slug]/reservas/route';export * as own from './src/app/api/negocio/reservas/route';export * as link from './src/app/api/reservas/[token]/route';
 export {loadMyReservations} from './src/lib/directory/my-reservations';export {reservationMockOutbox} from './src/lib/directory/reservation-notify';`);
const { s, on, call, many, count, admin, waits, age, drain, asked, set, told, outside } = b;
const DAY = new Date(Date.now() - 6 * 3_600_000 + 3 * 86_400_000).toISOString().slice(0, 10), PHONE = "7012-3456", MAIL = "persona@correo.test", NOTE = "Una silla para bebe";
const slots = JSON.stringify([0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => ["12:00", "19:00"].map((time) => ({ weekday, time, capacity: 6 }))));
const start = async (o) => { await b.start(o); await admin(`insert into dir_reservation_settings(place_id,enabled,waitlist_enabled,party_max,slots,updated_by) select id,true,true,5,'${slots}','${ADMIN}' from dir_places where id in('${P(1)}','${P(2)}')`); b.app.reservationMockOutbox().length = 0; globalThis.__cookies = { ccr_dir_device: uid(8001) }; };
beforeEach(() => start()); after(() => s.pg?.close());
// The reference of a booking comes from the first bytes of its number.
let n = 0; const next = () => { const x = (++n * 7919 + 13).toString(16).padStart(8, "0"); return `${x}-${x.slice(4)}-4000-8000-000000000000`; }, box = () => b.app.reservationMockOutbox().map((m) => [m.kind, m.to]);
const book = (who, more = {}, slug = "soda-uno") => call(who, b.app.book.POST, { kind: "booking", actionId: next(), reservationId: next(), day: DAY, time: "12:00", partySize: 2, name: "Eva  Mora", phone: PHONE, email: MAIL, note: NOTE, ...more }, { params: { slug } });
const see = (token) => call(null, b.app.link.GET, null, { method: "GET", params: { token } }), cancel = (token, revision = 1) => call(null, b.app.link.POST, { actionId: next(), revision }, { params: { token } });
const day = (who, n = 1) => call(who, b.app.own.GET, null, { method: "GET", query: `?placeId=${P(n)}&day=${DAY}` }), decide = (who, id, action, revision = 1, actionId = next()) => call(who, b.app.own.POST, { op: "decide", input: { actionId, reservationId: id, revision, action } });
const left = () => waits().filter((x) => !x.arrived), mine = async (who) => (await b.app.loadMyReservations(who, "es")).map((r) => [r.reference, r.status, r.placeName]), notices = () => many("select user_id u,title,data->>'link' link from notifications order by title,user_id");
const rows = () => many("select id,customer_id,status,revision,name,phone,party_size from dir_reservations order by created_at,id"), none = () => { for (const x of [PHONE, MAIL, NOTE, "Mora"]) assert.ok(!outside().includes(x), `outside the seal: ${x}`); };

test("off, comparing and on: the same answers and the same bookings in Supabase", async () => {
  const seen = [];
  for (const mode of ["off", "zero", "compare", "1"]) {
    await start(); n = 0; if (mode !== "off") await on({ reservations: mode === "zero" ? "0" : mode }); const out = [], ids = [next(), next()];
    for (const f of [() => book(EVA, { reservationId: ids[0] }), () => book(null, { reservationId: ids[1], email: undefined }), () => book(LUIS, { partySize: 3 }), () => book(LUIS, { partySize: 6, time: "19:00" }), () => book(LUIS, { time: "13:00" }), () => book(LUIS, { day: "2020-01-01" }), () => book(EVA, {}, "taller-tres"), () => book(EVA, { phone: undefined, email: undefined }),
      () => decide(ANA, ids[0], "confirm"), () => decide(ANA, ids[0], "confirm"), () => decide(EVA, ids[1], "confirm"), () => decide(null, ids[1], "confirm"), () => decide(LUIS, ids[1], "seated"), () => decide(LUIS, ids[1], "decline"), () => book(EVA, { kind: "waitlist", day: undefined, time: undefined, note: undefined })]) out.push(await f());
    seen.push(JSON.stringify([out, await rows(), box(), await notices(), await many("select action,from_status,to_status,actor_id from dir_reservation_events order by id")])); assert.equal(asked("dir_first_apply_reservation") > 0, mode === "1", mode); if (mode !== "off") assert.deepEqual(waits(), []);
    if (mode === "compare") assert.deepEqual([told("reservations_same"), told("reservations_db_no"), told("reservations_d1_no")], ["12", undefined, undefined]);
    if (mode === "1") none();
  }
  assert.equal(new Set(seen).size, 1, seen.join("\n\n")); assert.deepEqual(JSON.parse(seen[0])[0].map((r) => r.status), [200, 200, 409, 400, 400, 400, 404, 400, 200, 409, 403, 401, 409, 200, 200]);
});

test("Supabase does not answer: it is told as sent, its link shows it, and it arrives once with its notices", async () => {
  await on();
  for (const who of [EVA, null]) {
    s.next = ["down"]; const slug = who ? "soda-uno" : "soda-dos", body = { actionId: next(), reservationId: next() }, r = await book(who, body, slug); assert.equal(r.status, 200); assert.equal(r.body.status, "pending"); none(); assert.deepEqual(box(), []); assert.deepEqual(await notices(), []);
    s.next = ["down"]; assert.deepEqual(await book(who, body, slug), r); assert.equal(waits().length, 1); assert.equal((await book(who, { ...body, partySize: 1 }, slug)).status, 400);
    const v = await see(r.body.accessToken); assert.deepEqual([v.status, v.body.reference, v.body.status, v.body.name, v.body.placeSlug, v.body.time], [200, r.body.reference, "pending", "Eva Mora", slug, "12:00"]); assert.ok(!JSON.stringify(v.body).includes(PHONE));
    if (who) assert.deepEqual(await mine(EVA), [[r.body.reference, "pending", "Soda Uno"]]); assert.deepEqual(await mine(LUIS), []);
    age(); assert.equal(await drain(), 1); assert.deepEqual(waits(), []); const [row] = await many("select reference,customer_id,status from dir_reservations where id=$1", [body.reservationId]); assert.deepEqual([row.reference, row.customer_id, row.status], [r.body.reference, who, "pending"]);
    const after = await see(r.body.accessToken); assert.deepEqual({ ...after.body, createdAt: 0, timeline: 0 }, { ...v.body, createdAt: 0, timeline: 0 });
    assert.deepEqual(box(), [["received", MAIL]]); assert.match(b.app.reservationMockOutbox()[0].text, new RegExp(`https://site.test/reserva/${r.body.accessToken}`)); assert.deepEqual((await notices()).map((x) => x.u), who ? [ANA, LUIS] : [LUIS]);
    b.app.reservationMockOutbox().length = 0; await admin("delete from notifications");
  }
  assert.equal(await count("dir_reservations"), 2);
});

test("the answer lost, or cut before the notices: one booking, and nobody is left without knowing", async () => {
  await on(); s.next = ["lost"]; await book(EVA); assert.equal((await rows()).length, 1); assert.equal(waits().length, 1); assert.equal((await mine(EVA)).length, 1, "it is shown once");
  // It arrives, but the business cannot be told: it stays, and the next time only the notices are missing.
  const from = globalThis.__db.from; globalThis.__db.from = () => { throw new Error("down"); }; age(); await drain(); globalThis.__db.from = from; assert.equal(waits().length, 1); assert.deepEqual(box(), []);
  age(); await drain(); assert.deepEqual(waits(), []); assert.equal((await rows()).length, 1); assert.deepEqual((await notices()).map((x) => x.u), [ANA, LUIS]); assert.deepEqual(box(), [["received", MAIL]]);
});

test("another account, another device and somebody without a session cannot", async () => {
  await on(); s.next = ["down"]; const a = { actionId: next(), reservationId: next() }, r = await book(EVA, a);
  // The same action from another account or without one is another request, and it does not go ahead of the first.
  s.next = ["down"]; assert.equal((await book(LUIS, a)).status, 503); s.next = ["down"]; assert.equal((await book(null, a)).status, 503); assert.equal(waits().length, 1);
  assert.equal((await book(LUIS, a)).status, 400, "the first one arrived first, with that number"); assert.deepEqual((await rows()).map((x) => x.customer_id), [EVA]); assert.deepEqual(await mine(LUIS), []); assert.equal((await see("x".repeat(43))).status, 404);
  await b.copies(); s.asked.length = 0;
  for (const who of [EVA, null, MARTA]) { globalThis.__closed = who === MARTA ? MARTA : null; assert.ok([401, 403].includes((await decide(who, a.reservationId, "confirm")).status)); } assert.deepEqual(left(), []); globalThis.__closed = null;
  assert.equal((await day(EVA)).status, 403); assert.equal((await rows())[0].status, "pending"); assert.equal((await see(r.body.accessToken)).body.status, "pending");
  // A row passed to another person does not open.
  s.next = ["down"]; await book(EVA, {}, "soda-dos"); globalThis.__sealed.sql.exec(`update sealed_writes set actor='${LUIS}'`); assert.deepEqual(await mine(LUIS), []);
  // Closed accounts, also when the site does not know it.
  await start(); await on(); globalThis.__d1.sql.exec("update account_states set is_disabled=0"); assert.equal((await book(MARTA)).status, 403); assert.equal(await count("dir_reservations"), 0);
});

test("the last seats are of whoever arrived first", async () => {
  await on(); s.next = ["down"]; assert.equal((await book(EVA, { partySize: 4 })).status, 200); s.next = ["down"]; assert.equal((await book(LUIS, { partySize: 4 })).status, 503);
  const r = await book(LUIS, { partySize: 4 }); assert.deepEqual([r.status, r.body.reason], [409, "reservation_full"]); assert.deepEqual((await rows()).map((x) => x.customer_id), [EVA]); assert.equal((await book(LUIS, { partySize: 2 })).status, 200);
});

test("refused later: with an account, in the bell; without one, by e-mail; and the link says so until its day ends", async () => {
  await on();
  for (const who of [EVA, null]) {
    s.next = ["down"]; const slug = who ? "soda-uno" : "soda-dos", r = await book(who, {}, slug); await admin(`update dir_reservation_settings set enabled=false where place_id='${P(who ? 1 : 2)}'`); age(); await drain();
    assert.equal((await see(r.body.accessToken)).body.status, "declined"); assert.equal((await cancel(r.body.accessToken)).status, 409); assert.deepEqual(await mine(EVA), []);
    assert.deepEqual(await notices(), [{ u: EVA, title: "Su mesa no quedó reservada", link: "/negocios/soda-uno" }]); assert.deepEqual(box(), who ? [] : [["declined", MAIL]]);
    assert.equal(await drain(), 0); assert.ok(waits().at(-1).next_at > Date.parse(`${DAY}T23:00:00Z`)); const sent = asked("dir_first_apply_reservation"); age(); await drain(); assert.deepEqual(waits(), []); assert.equal(asked("dir_first_apply_reservation"), sent); assert.equal((await see(r.body.accessToken)).status, 404);
  }
  assert.equal((await notices()).length, 1); assert.equal(box().length, 1);
});

test("the answer of the business waits: whoever gave it sees it, the customer is told when it arrives, and one that no longer fits is told", async () => {
  await on(); const id = next(); await book(EVA, { reservationId: id }); b.app.reservationMockOutbox().length = 0; s.next = ["down"]; const r = await decide(ANA, id, "confirm"); assert.deepEqual([r.status, r.body.status, r.body.revision, r.body.notice], [200, "confirmed", 2, null]); none();
  assert.deepEqual((await day(ANA)).body.items.map((i) => [i.status, i.revision]), [["confirmed", 2]]); assert.deepEqual((await day(LUIS)).body.items.map((i) => i.status), ["pending"]); assert.deepEqual(box(), []);
  age(); await drain(); assert.deepEqual(waits(), []); assert.equal((await rows())[0].status, "confirmed"); assert.deepEqual(box(), [["confirmed", MAIL]]);
  // Whoever booked cancels while the next answer waits: that one is refused, and the business hears it.
  s.next = ["down"]; assert.equal((await decide(ANA, id, "seated", 2)).status, 200); await many("select dir_reservation_customer_cancel(jsonb_build_object('actionId',$1::text,'accessHash',access_hash,'revision',2)) from dir_reservations", [next()]); age(); await drain();
  assert.equal((await rows())[0].status, "cancelled"); assert.deepEqual((await notices()).filter((x) => /sigue como/.test(x.title)), [{ u: ANA, title: "Una reserva sigue como estaba", link: "/dashboard/negocio/reservas?lugar=soda-uno" }]);
});

test("cancelling one that waits: it arrives first, and until then it is not said", async () => {
  await on(); s.next = ["down"]; const { accessToken } = (await book(null)).body; age(); s.next = ["down"]; assert.equal((await cancel(accessToken)).status, 503); assert.equal(waits().length, 1);
  age(); const r = await cancel(accessToken); assert.deepEqual([r.status, r.body.status], [200, "cancelled"]); assert.deepEqual((await rows()).map((x) => x.status), ["cancelled"]); assert.deepEqual(left(), []);
});

test("going back with one that waits: its link still shows it, it is sent, and the next one is as always", async () => {
  for (const back of [() => set("reservations", "0"), () => { process.env.RESERVATIONS_D1_WRITE = "0"; }]) {
    await start(); await on(); s.next = ["down"]; const r = await book(null); back(); s.asked.length = 0; assert.equal((await see(r.body.accessToken)).body.status, "pending");
    assert.equal((await book(EVA)).status, 200); assert.equal(asked("dir_first_apply_reservation"), 1, "what waited goes before"); assert.equal(asked("dir_reservation_request"), 1); assert.deepEqual(left(), []); assert.equal((await rows()).length, 2);
    // Somebody else took it to Supabase: its notices are still to be given, by the job of every minute, once.
    const told = async () => [box().length, (await notices()).length]; assert.deepEqual(await told(), [1, 2]); age(); assert.equal(await drain(), 1); assert.deepEqual(await told(), [2, 4]); age(); assert.equal(await drain(), 0); assert.deepEqual(await told(), [2, 4]); assert.deepEqual(waits(), []);
  }
});

test("what is not clearly allowed goes to Supabase, and so does everything without its base, its key, 0005 or 960", async () => {
  const usual = async (f, what) => { assert.equal((await f()).status, 200, what); assert.equal(asked("dir_reservation_request"), 1, what); assert.deepEqual(waits(), [], what); };
  await on({ vars: VARS.slice(0, 2) }); await usual(() => book(EVA), "without its variable"); assert.equal(asked("dir_first_apply_reservation"), 0);
  await start(); await on(); await usual(() => book(EVA, { kind: "waitlist", day: undefined, time: undefined, note: undefined }).then((r) => { s.asked.push("dir_reservation_request"); return r; }), "the waitlist");
  await start({ sql: false }); await on(); await usual(() => book(null), "without 960");
  await start(); await on(); globalThis.__sealed.sql.exec(read("docs/infra/rollback/d1_contacto_0005_sealed_links.sql")); await usual(() => book(null), "without 0005");
  await start(); await on(); globalThis.__keys = ""; assert.equal((await book(null)).status, 200); assert.equal(asked("dir_reservation_request"), 1);
  await start(); await on(); globalThis.__sealed.down = true; assert.equal((await book(null)).status, 200); assert.equal(asked("dir_reservation_request"), 1);
  // Three at the same place already: Supabase says no at once, and not later.
  await start(); for (const time of ["12:00", "19:00", "19:00"]) assert.equal((await book(EVA, { time, partySize: 1 })).status, 200); await on(); assert.equal((await book(EVA)).status, 429); assert.equal(asked("dir_first_apply_reservation"), 0);
});

test("two taps at once are one booking", async () => {
  await on(); const body = { actionId: next(), reservationId: next() }, [x, y] = await Promise.all([book(EVA, body), book(EVA, body)]); assert.deepEqual([x.status, y.status, x.body.reference], [200, 200, y.body.reference]); assert.equal((await rows()).length, 1); assert.deepEqual(waits(), []); assert.equal((await notices()).length, 2);
});

test("a deleted account: its booking that waited is erased, and one that was left behind does nothing", async () => {
  await on(); s.next = ["down"]; const r = await book(EVA); await b.app.forgetPerson({ CONTACTO_D1: globalThis.__sealed }, EVA); assert.deepEqual(waits(), []); assert.equal((await see(r.body.accessToken)).status, 404); s.asked.length = 0; assert.equal((await book(EVA)).status, 200); assert.equal(asked("dir_first_apply_reservation"), 0, "nothing new of it enters");
  await assert.rejects(many("select dir_first_apply_reservation('dir_reservation_request',$1,'{}',now()-interval '1 second')", [EVA]), /Too late/);
});

test("960: only the two calls, only for the service, and it goes and comes back; 0005 too", async () => {
  const run = async (call, actor, input) => (await many("select dir_first_apply_reservation($1,$2,$3,now()+interval '1 minute') j", [call, actor, JSON.stringify(input)]))[0].j;
  for (const [c, a, i] of [["dir_reservation_settings_mutate", ANA, {}], ["dir_reservation_decide", null, { visitorHash: "a".repeat(64) }], ["dir_reservation_request", null, {}], ["dir_place_mutate", ANA, {}]]) assert.equal((await run(c, a, i)).code, "22023");
  for (const role of ["anon", "authenticated"]) { await s.pg.exec(`reset role;set role ${role}`); await assert.rejects(run("dir_reservation_request", EVA, {}), /permission denied/); } await s.pg.exec("reset role;set role service_role");
  await s.pg.exec("reset role"); await s.pg.exec(read("docs/infra/rollback/960_reservations_from_d1.sql")); assert.equal(await count("pg_proc where proname='dir_first_apply_reservation'"), 0); await s.pg.exec(migration("960"));
  const c = d1(["0001_contact", "0002_more_kinds", "0003_quotes", "0004_sealed_writes", "0005_sealed_links"], "contacto").sql; c.exec(read("docs/infra/rollback/d1_contacto_0005_sealed_links.sql")); assert.deepEqual(c.prepare("select k from contact_state where k like 'first:%' order by k").all().map((x) => x.k), ["first:claims", "first:places"]); c.exec(read("cloudflare/d1/contacto/migrations/0005_sealed_links.sql"));
});
