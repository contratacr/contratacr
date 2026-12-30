// Run: node --test tests/direct-chat/cola-sin-trabas-d1.test.mjs
// What is saved first in the encrypted base never holds anybody more than it must (docs/infra/negocio-primero-d1.md, section 3): what cannot be kept is refused at once, what is refused is told, what the
// database never takes is put aside for the team, and two people at once are answered as well as with it off. The real routes, engine and SQL (_sellado.mjs). Support and the e-mails have theirs in their files.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { ADMIN, ANA, EVA, LUIS, P, sealedSite } from "./_sellado.mjs";
import { uid } from "./_d1-primero.mjs";

process.env.DIR_VISITOR_PEPPER = "x".repeat(40);
const b = await sealedSite(`export * as book from './src/app/api/lugar/[slug]/reservas/route';export * as own from './src/app/api/negocio/reservas/route';export * as link from './src/app/api/reservas/[token]/route';export * as claim from './src/app/api/lugar/[slug]/reclamo/route';
 export * as contact from './src/app/api/lugar/[slug]/contacto/route';export * as review from './src/app/api/lugar/[slug]/resenas/route';export * as create from './src/app/api/negocio/crear/route';export * as request from './src/app/api/negocio/solicitud/route';export * as profile from './src/app/api/negocio/perfil/route';`);
const { s, on, call, many, count, admin, waits, age, drain, asked, set } = b;
const DAY = new Date(Date.now() - 6 * 3_600_000 + 3 * 86_400_000).toISOString().slice(0, 10), slots = JSON.stringify([0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => ["12:00", "19:00"].map((time) => ({ weekday, time, capacity: 6 }))));
const start = async () => { await b.start(); await admin(`insert into dir_reservation_settings(place_id,enabled,waitlist_enabled,party_max,slots,updated_by) select id,true,true,5,'${slots}','${ADMIN}' from dir_places where id in('${P(1)}','${P(2)}')`); globalThis.__cookies = { ccr_dir_device: uid(8001) }; };
beforeEach(start); after(() => s.pg?.close());
/** Written with its bar, a code is only text. */
const SLASH = "\\";
let n = 0; const next = () => { const x = (++n * 7919 + 13).toString(16).padStart(8, "0"); return `${x}-${x.slice(4)}-4000-8000-000000000000`; }, wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const book = (who, more = {}, slug = "soda-uno") => call(who, b.app.book.POST, { kind: "booking", actionId: next(), reservationId: next(), day: DAY, time: "12:00", partySize: 1, name: "Eva Mora", phone: "7012-3456", ...more }, { params: { slug } });
const decide = (who, id, action, revision = 1) => call(who, b.app.own.POST, { op: "decide", input: { actionId: next(), reservationId: id, revision, action } });
const contact = (who, place = { phone: "7012-3456" }, more = {}) => call(who, b.app.profile.POST, { action: "contact", actionId: next(), placeId: P(1), revision: 1, place, ...more });
const make = (who, more = {}, extra = {}) => call(who, b.app.create.POST, { actionId: next(), place: { vertical: "restaurant", name: "Marisqueria Azul", adminArea1: "Alajuela", adminArea2: "Grecia", phone: "7012-3456", ...more }, ...extra });
const ask = (who, more = {}) => call(who, b.app.request.POST, { actionId: next(), place: { vertical: "restaurant", name: "Fonda Verde", adminArea1: "Alajuela", adminArea2: "Grecia", phone: "7012-3456", ...more } });
const claim = (who, more = {}, slug = "libre") => call(who, b.app.claim.POST, { actionId: next(), claimId: next(), method: "hacienda_juridica", cedula: "3101123456", legalName: "Negocio de prueba", ...more }, { params: { slug } });
const tap = (slug = "soda-uno") => call(null, b.app.contact.POST, { channel: "whatsapp" }, { params: { slug } }), review = (more = {}) => call(null, b.app.review.POST, { actionId: next(), rating: 4.5, comment: "Muy buena atencion", authorName: "Rosa Mora", ...more }, { params: { slug: "soda-uno" } });
const notices = () => many("select user_id u,title from notifications where data->>'no_se_guardo' is not null"), says = (code, status = 400) => async () => ({ data: null, error: { code, message: "x" }, status }), LOCK = says("55P03", 500);
const booking = async () => { const id = next(); assert.equal((await book(EVA, { reservationId: id })).status, 200); return id; };
/** Each one that may wait here: what leads to it, how it is saved, what somebody else does in the same place, and who hears a refusal. */
const PARTS = [
  ["booking", async () => () => book(EVA), () => contact(ANA), EVA], ["booking of a visitor", async () => () => book(null), () => book(LUIS), null],
  ["decision", async () => { const id = await booking(); return () => decide(ANA, id, "confirm"); }, () => contact(ANA), ANA], ["contact", async () => () => contact(ANA), () => contact(LUIS), ANA],
  ["business", async () => () => make(ANA), () => make(EVA, { name: "Heladeria Norte" }), ANA], ["request", async () => () => ask(EVA), () => ask(LUIS, { name: "Fonda Roja" }), EVA],
  ["claim", async () => () => claim(EVA), () => claim(LUIS), EVA], ["contact of a visitor", async () => () => tap(), () => book(LUIS), null], ["review", async () => { await tap(); return () => review(); }, () => contact(ANA), null],
];

test("a text that cannot be kept: the answer of an invalid form, nothing waits, and everybody else goes on", async () => {
  for (const bad of ["hola\u0000", "hola \ud800x"]) for (const [what, go, prepare] of [["note", () => book(EVA, { note: bad })], ["name", () => book(null, { name: bad })], ["address", () => contact(ANA, { addressLine: bad })], ["business", () => make(ANA, { addressLine: bad })], ["request", () => ask(EVA, { addressLine: bad })], ["claim", () => claim(EVA, { note: bad })], ["review", () => review({ comment: bad }), tap], ["author", () => review({ authorName: bad }), tap]]) {
    await start(); await on(); await prepare?.(); const sent = s.asked.length, r = await go(); assert.equal(r.status, 400, `${what} ${JSON.stringify(r)}`); assert.deepEqual(waits(), [], what); assert.ok(!s.asked.slice(sent).some((x) => /first_apply/.test(x)), what); assert.equal((await contact(LUIS)).status, 200, what);
  }
  await start(); await on(); assert.equal((await book(EVA, { note: `\u{1F600} ${SLASH}u0000 escrito` })).status, 200);
  await start(); await on("compare"); assert.equal((await book(EVA, { note: "hola\ud800x" })).status, 400); assert.equal(b.told("reservations_db_no"), undefined);
  // What the database really says of one, through each door: a code of its own, which none of them turns into an answer.
  for (const door of ["dir_first_apply", "dir_first_apply_reservation", "dir_first_apply_guest"]) for (const raw of ["u0000", "ud800"].map((x) => `{"a":"${SLASH}${x}"}`)) await assert.rejects(many(`select ${door}('x',null,$1::jsonb,now()+interval '1 minute')`, [raw]), (e) => /^22P0[25]$/.test(e.code), door);
});

test("what the database refuses for what it says is a refusal: now it is answered, later it is told once", async () => {
  for (const [what, prepare, , who] of PARTS) for (const code of ["22P05", "22001", "23502", "PGRST102"]) {
    await start(); await on(); let go = await prepare(); s.next = Array(2).fill(says(code)); const r = await go(); assert.equal(r.status, 400, `${what} ${code}`); assert.deepEqual(waits().filter((x) => !x.arrived), [], what);
    if (code !== "22P05") continue;
    await start(); await on(); go = await prepare(); s.next = ["down"]; assert.equal((await go()).status, 200, what); age(); s.next = [says(code)]; await drain(); s.next = []; assert.deepEqual(waits().filter((x) => !x.refused), [], what); assert.deepEqual((await notices()).map((x) => x.u), who ? [who] : [], what); age(); await drain(); assert.equal((await notices()).length, who ? 1 : 0);
  }
});

test("one that the database answers and never takes: it holds nobody, it is put aside, and it is neither sent nor lost", async () => {
  for (const [what, prepare, other] of PARTS) {
    await start(); await on(); const go = await prepare(); s.next = [LOCK]; assert.equal((await go()).status, 200, what); const row = () => waits().find((x) => !x.arrived); assert.ok(row(), what);
    s.next = [LOCK]; age(); assert.equal((await other()).status, 200, `${what}: another one, meanwhile`); s.next = [];
    for (let i = 0; i < 14; i++) { globalThis.__sealed.sql.exec("update sealed_writes set lease=0,next_at=0 where arrived=0"); s.next = [LOCK]; await drain(); } s.next = [];
    assert.equal(row().parked, 1, what); assert.equal(await b.app.first.putAside(), 1); const sent = s.asked.length; age(); await drain(); assert.ok(!s.asked.slice(sent).some((x) => /first_apply/.test(x)), what); assert.equal(waits().filter((x) => x.parked).length, 1, what); assert.equal(b.said.filter((x) => /put aside/.test(x)).length, 1);
  }
});

test("asking for it before its turn does not use up its tries, and a long time away does not either", async () => {
  await on(); s.next = [LOCK]; await contact(ANA); for (let i = 0; i < 30; i++) { s.next = [LOCK]; await contact(LUIS, { phone: "x" }).catch(() => {}); s.next = [LOCK]; await b.app.first.settleItem(P(1)); } s.next = []; assert.deepEqual(waits().map((x) => [x.parked, x.answered]), [[0, 1]]);
  for (const away of ["down", says("PGRST002", 503), says("57P03", 500), says("53300", 503), says("PGRST301", 401), says("", 429), says("", 502)]) { await start(); await on(); s.next = ["down"]; await contact(ANA); for (let i = 0; i < 40; i++) { age(); s.next = [away]; await drain(); } s.next = []; assert.deepEqual(waits().map((x) => [x.parked, x.answered, x.refused]), [[0, 0, 0]]); age(); await drain(); assert.equal((await many(`select phone from dir_places where id='${P(1)}'`))[0].phone, "7012-3456"); }
  // Six hours answering, even with few tries. The time away in between does not count.
  await start(); await on(); s.next = [LOCK]; await contact(ANA); for (let i = 0; i < 2; i++) { age(); s.next = [LOCK]; await drain(); } globalThis.__sealed.sql.exec("update sealed_writes set since=since-7*3600000"); age(); s.next = ["down", LOCK]; await drain(); age(); await drain(); assert.equal(waits()[0].parked, 0);
  globalThis.__sealed.sql.exec("update sealed_writes set since=since-7*3600000"); age(); s.next = [LOCK]; await drain(); assert.equal(waits()[0].parked, 1);
});

test("one that was put aside: whoever saved it keeps seeing the booking, and the team sends it or refuses it", async () => {
  const aside = async () => { await start(); await on(); s.next = [LOCK]; const r = await book(EVA); globalThis.__sealed.sql.exec("update sealed_writes set parked=1"); return r; }, see = (r) => call(null, b.app.link.GET, null, { method: "GET", params: { token: r.body.accessToken } });
  let r = await aside(); assert.equal((await see(r)).body.status, "pending"); globalThis.__sealed.sql.exec("update sealed_writes set parked=0,answered=0,since=0,next_at=0 where parked=1"); await drain(); assert.equal(await count("dir_reservations"), 1); assert.deepEqual(waits(), []);
  r = await aside(); globalThis.__sealed.sql.exec("update sealed_writes set parked=0,refused=1,since=unixepoch()*1000,next_at=0 where parked=1"); await drain(); assert.equal((await see(r)).body.status, "declined"); assert.deepEqual((await notices()).map((x) => x.u), [EVA]);
  // A contact that was put aside does not stay in the way of its own form.
  await start(); await on(); s.next = [LOCK]; await contact(ANA); globalThis.__sealed.sql.exec("update sealed_writes set parked=1"); assert.equal((await contact(ANA, { phone: "7000-1111" })).status, 200);
});

test("a booking holds only its own hour: the business, another hour and another place go on while the database is away", async () => {
  await on(); s.next = ["down"]; assert.equal((await book(EVA, { partySize: 5 })).status, 200); const row = waits()[0]; assert.equal(row.item, `soda-uno:${DAY}:12:00`);
  s.next = ["down"]; assert.equal((await book(LUIS, { time: "19:00", partySize: 5 })).status, 200); s.next = ["down"]; assert.equal((await contact(ANA)).status, 200); s.next = ["down"]; assert.equal((await book(LUIS)).status, 200, "there is one seat left"); assert.equal(waits().length, 4);
  s.next = ["down"]; assert.equal((await book(ANA)).status, 503, "there is none"); assert.equal(waits().length, 4);
  // The three of each person in a place count what waits.
  s.next = ["down"]; assert.equal((await book(EVA, { time: "19:00" })).status, 200); await many("select 1"); for (let i = 0; i < 8; i++) { age(); await drain(); } assert.deepEqual(waits(), []); assert.equal(await count("dir_reservations"), 4); assert.deepEqual(await notices(), []);
});

test("in 0, what waited goes on leaving and does not hold what is new", async () => {
  for (const [what, prepare, other] of PARTS) { await start(); await on(); const go = await prepare(); s.next = [LOCK]; await go(); for (const k of ["places", "claims", "reservations", "guests"]) set(k, "0"); s.next = [LOCK]; assert.equal((await other()).status, 200, what); s.next = []; for (let i = 0; i < 3; i++) { age(); await drain(); } assert.deepEqual(waits().filter((x) => !x.told), [], what); }
});

test("two people at once, with everything in order, are answered as with it off", async () => {
  const slow = () => wait(300), two = [
    ["the same hour", () => book(EVA), () => book(LUIS), [200, 200]], ["the last seats", () => book(EVA, { partySize: 4 }), () => book(LUIS, { partySize: 4 }), [200, 409]], ["the business and a booking", () => book(EVA), () => contact(ANA), [200, 200]],
    ["two managers", () => contact(ANA), () => contact(LUIS, { phone: "7000-1111" }), [200, 409]], ["two claims", () => claim(EVA), () => claim(LUIS), [200, 409]]];
  for (const [what, first, second, wanted] of two) for (const gap of [0, 100]) { await start(); await on(); s.next = [slow, slow]; const a = first(); if (gap) await wait(gap); const r = await Promise.all([a, second()]); assert.deepEqual(r.map((x) => x.status).sort(), wanted, `${what} ${gap}`); assert.deepEqual(waits().filter((x) => !x.arrived), [], what); }
});

test("two people at once, with the database away: what only one may have is told to one", async () => {
  const id = {}, pairs = [["the last seats", () => book(EVA, { partySize: 4 }), () => book(LUIS, { partySize: 4 })], ["two managers", () => contact(ANA), () => contact(LUIS, { phone: "7000-1111" })], ["two claims", () => claim(EVA), () => claim(LUIS)], ["two answers to a booking", () => decide(ANA, id.of, "confirm"), () => decide(LUIS, id.of, "decline")], ["two businesses of one", () => make(ANA), () => make(ANA)]];
  for (const [what, first, second] of pairs) { await start(); await on(); id.of = await booking(); const { from, rpc } = globalThis.__db, dark = !/managers|answers/.test(what), no = async () => ({ data: null, error: { message: "fetch failed" } }), q = new Proxy({}, { get: (_, k) => (k === "then" ? (ok) => no().then(ok) : () => q) }); if (dark) Object.assign(globalThis.__db, { from: () => q, rpc: no }); else s.next = Array(9).fill("down");
    const r = await Promise.all([first(), second()]); Object.assign(globalThis.__db, { from, rpc }); s.next = []; assert.deepEqual(r.map((x) => x.status).sort(), [200, 503], what); assert.equal(waits().filter((x) => !x.arrived).length, 1, what); for (let i = 0; i < 3; i++) { age(); await drain(); } assert.deepEqual(waits(), [], what); assert.deepEqual(await notices(), [], what); }
  // The three of a person in a place, asked for at once.
  await start(); await on(); s.next = Array(20).fill("down"); const r = await Promise.all(["12:00", "19:00", "12:00", "19:00"].map((time) => book(EVA, { time }))); s.next = []; assert.equal(waits().length, 3); assert.equal(r.filter((x) => x.status === 200).length >= 3, true);
});

/** The insert reaches D1 and its answer does not. `late`: it only gets there after that. */
const lose = (ms) => { const { prepare } = globalThis.__sealed; let once = true; globalThis.__sealed.prepare = (t) => { const p = prepare(t); if (!once || !/^insert into sealed_writes/.test(t)) return p; once = false; return { bind: (...v) => { const x = p.bind(...v); return { ...x, all: async () => { if (ms) await wait(ms); await x.all(); return new Promise(() => {}); } }; } }; }; };
test("saved here without an answer: it is looked for, and it is one; one that gets there late does not enter", async () => {
  await on(); lose(0); s.next = ["down"]; const r = await make(ANA); assert.equal(r.status, 200); assert.equal(asked("dir_place_owner_create"), 0, "not by both ways"); assert.equal(waits().length, 1); age(); await drain(); assert.equal(await count("dir_places where name='Marisqueria Azul'"), 1); assert.deepEqual(waits(), []);
  await start(); await on(); lose(1_800); assert.equal((await make(ANA)).status, 200); assert.equal(asked("dir_place_owner_create"), 1); await wait(500); assert.deepEqual(waits(), []);
});

test("one that arrived and whose notices are missing is never told as not saved", async () => {
  await on(); s.next = ["down"]; await book(EVA); const { from } = globalThis.__db; globalThis.__db.from = () => { throw new Error("down"); }; age(); await drain(); globalThis.__db.from = from; assert.equal(waits()[0].arrived, 1);
  await admin(`update profiles set is_disabled=true where id='${EVA}'`); const sent = asked("dir_first_apply_reservation"); age(); await drain(); assert.equal(asked("dir_first_apply_reservation"), sent); assert.deepEqual(await notices(), []); assert.equal((await many("select count(*)::int n from notifications"))[0].n, 2); assert.deepEqual(waits(), []);
});

test("the notices are not given up because it waited for long before arriving, or before it was refused", async () => {
  for (const refused of [false, true]) { await start(); await on(); s.next = ["down"]; await book(EVA); globalThis.__sealed.sql.exec("update sealed_writes set at=at-9*3600000"); if (refused) await admin(`update dir_reservation_settings set enabled=false`); const { from } = globalThis.__db; globalThis.__db.from = () => { throw new Error("down"); }; age(); await drain(); globalThis.__db.from = from; assert.equal(waits().length, 1); age(); await drain(); assert.equal((await many("select count(*)::int n from notifications"))[0].n, refused ? 1 : 2); }
});

test("the private link of a booking that is already there is not given to whoever sends its number", async () => {
  await on(); const id = await booking(); for (const who of [LUIS, null, EVA]) { s.next = ["down"]; const r = await book(who, { reservationId: id, time: "19:00" }); s.next = []; assert.notEqual(r.status, 200); assert.equal(r.body.accessToken, undefined); assert.deepEqual(waits(), []); }
  // One that waits, asked for at another hour, neither.
  const other = next(); s.next = ["down"]; await book(EVA, { reservationId: other }); s.next = ["down"]; const r = await book(LUIS, { reservationId: other, time: "19:00" }); assert.equal(r.status, 503); assert.equal(r.body.accessToken, undefined); assert.equal(waits().length, 1);
});

const held = () => many("select user_id u,title,message m from notifications where data->>'detenido' is not null"), team = () => globalThis.__mail.filter((m) => String(m[0]).startsWith("sealed-aside:"));
/** Twelve answers of the database without taking it. */
const park = async (code = LOCK) => { for (let i = 0; i < 14; i++) { globalThis.__sealed.sql.exec("update sealed_writes set lease=0,next_at=0 where arrived=0 and parked=0"); s.next = [code]; await drain(); } s.next = []; };
test("one that is put aside is told once, to whoever saved it and to the team, as detained and not as refused, and they still see it as waiting", async () => {
  await start(); await on(); s.next = [LOCK]; await contact(ANA); await park(); assert.equal(waits()[0].parked, 1); await drain(); await drain();
  let h = await held(); assert.deepEqual(h.map((x) => x.u), [ANA]); assert.match(h[0].title, /detenido/); assert.match(h[0].m, /equipo lo está revisando/); assert.deepEqual(await notices(), []); assert.equal(team().length, 1); assert.ok(!JSON.stringify(team()).includes("7012")); assert.equal(await b.app.first.putAside(), 1);
  assert.match(JSON.stringify((await call(ANA, b.app.profile.GET, null, { method: "GET", query: `?placeId=${P(1)}` })).body), /7012-3456/, "the form shows what they saved");
  // An account that books, and a visitor in the private link.
  for (const who of [EVA, null]) { await start(); await on(); s.next = [LOCK]; const r = await book(who); await park(); const see = await call(null, b.app.link.GET, null, { method: "GET", params: { token: r.body.accessToken } }); assert.equal(see.body.status, "pending"); assert.equal(see.body.held, true); assert.equal((await held()).length, who ? 1 : 0); assert.deepEqual(await notices(), []);
    assert.equal((await call(null, b.app.link.POST, { actionId: next(), revision: 1 }, { params: { token: r.body.accessToken } })).status, 503); }
  // The business still sees its decision.
  await start(); await on(); const id = await booking(); s.next = [LOCK]; await decide(ANA, id, "confirm"); await park(); assert.match(JSON.stringify((await call(ANA, b.app.own.GET, null, { method: "GET", query: `?placeId=${P(1)}&day=${DAY}` })).body), /"status":"confirmed"/);
  // The notice could not be given: later.
  await start(); await on(); s.next = [LOCK]; await contact(ANA); globalThis.__sealed.sql.exec("update sealed_writes set parked=1,next_at=0"); const { from } = globalThis.__db; globalThis.__db.from = () => { throw new Error("away"); }; await drain(); globalThis.__db.from = from; assert.equal((await held()).length, 0); globalThis.__sealed.sql.exec("update sealed_writes set next_at=0"); await drain(); assert.equal((await held()).length, 1);
});

/** Four days later: the hour of the table has passed. */
const later = async (go) => { const { now } = Date; Date.now = () => now() + 4 * 86_400_000; try { return await go(); } finally { Date.now = now; } };
test("a table for an hour that has passed was not done, and it is told", async () => {
  for (const parked of [0, 1]) { await start(); await on(); s.next = [LOCK]; await book(EVA); globalThis.__sealed.sql.exec(`update sealed_writes set parked=${parked},warned=${parked},lease=0,next_at=0`); s.next = [LOCK]; await later(drain); s.next = []; assert.deepEqual((await notices()).map((x) => x.u), [EVA], String(parked)); assert.equal(waits().filter((x) => !x.refused).length, 0); assert.equal(await count("dir_reservations"), 0); }
  // Without an answer it may be there: it is not said.
  await start(); await on(); s.next = ["down"]; await book(EVA); age(); s.next = ["down"]; await later(drain); assert.deepEqual(await notices(), []); assert.equal(waits()[0].refused, 0);
});

test("saved again after it was put aside, it is one and nothing is left; the number of somebody else says nothing", async () => {
  const id = next(), actionId = next(), again = () => book(EVA, { reservationId: id, actionId }); await on(); s.next = [LOCK]; await again(); await park(); assert.equal((await again()).status, 200); assert.equal(await count("dir_reservations"), 1); assert.deepEqual(waits().filter((x) => x.parked), []); assert.equal(await b.app.first.putAside(), 0);
  for (const state of ["parked=0", "parked=1", "refused=1"]) { await start(); await on(); s.next = [LOCK]; await book(EVA, { reservationId: id }); globalThis.__sealed.sql.exec(`update sealed_writes set ${state}`); for (const who of [LUIS, null]) { const r = await book(who, { reservationId: id, name: "Otro" }); assert.equal(r.status, 400, state); assert.ok(!/accessToken|Eva/.test(JSON.stringify(r.body)), state); } assert.equal((await many("select name from dir_reservations where name='Otro'")).length, 0); }
});

test("without its SQL, or without its key, it is put aside and counted; an answer without a code is later", async () => {
  await on(); s.next = ["down"]; await contact(ANA); await park(says("PGRST202", 404)); assert.equal(waits()[0].parked, 1);
  for (const status of [400, 413, 414, 422]) { await start(); await on(); s.next = [says("", status)]; assert.equal((await contact(ANA)).status, 200, String(status)); age(); s.next = [says("", status)]; await drain(); assert.deepEqual([waits()[0].refused, waits()[0].parked], [0, 0]); assert.deepEqual(await notices(), []); s.next = []; age(); await drain(); assert.deepEqual(waits(), []); }
  // The key goes away: one that waits, and one that arrived and whose notices are still to be given.
  for (const arrived of [0, 1]) { await start(); await on(); s.next = ["down"]; await book(EVA); globalThis.__sealed.sql.exec(`update sealed_writes set arrived=${arrived}`); globalThis.__keys = globalThis.__keys.replace("k1:", "k2:"); for (let i = 0; i < 14; i++) { globalThis.__sealed.sql.exec("update sealed_writes set lease=0,next_at=0 where parked=0"); await drain(); } assert.equal(waits()[0].parked, 1, String(arrived)); assert.equal(await b.app.first.putAside(), 1); assert.equal(team().length > 0, true); assert.equal((await held()).length, arrived ? 0 : 1); }
});

test("reading stops at the first silence", async () => {
  await on(); for (const time of ["12:00", "19:00"]) { s.next = ["down"]; await book(EVA, { time }); } s.next = ["down"]; await book(EVA, {}, "soda-dos"); assert.equal(waits().length, 3); age(); s.next = Array(9).fill("down"); s.asked.length = 0; assert.equal((await b.app.first.waitingOf(EVA, "reservations")).length, 3); assert.equal(s.asked.filter((x) => /first_apply/.test(x)).length, 1);
});

/** Contacts of visitors that wait since before. */
const crowd = async (n) => { const first = b.app.first; for (let i = 0; i < n; i++) { const made = await first.keepSealed({ part: "guests", actor: first.visitorActor(`crowd${i}`), act: next(), item: next(), call: "dir_place_contact_record", answer: null, name: null, input: { contactId: next(), channel: "whatsapp", visitorHash: "a".repeat(64), slug: "soda-uno" } }); assert.equal(made, true); if (i % 400 === 399) globalThis.__sealed.sql.exec("update sealed_writes set parked=1 where part='guests'"); } globalThis.__sealed.sql.exec("update sealed_writes set parked=0,lease=0,at=1,next_at=1 where part='guests'"); };
test("behind 600 contacts of visitors, a booking and a security e-mail go out in the first round, and some of each part", async () => {
  await on(); process.env.MAIL_D1_WRITE = "1"; set("mail", "1"); await crowd(600); assert.equal(waits().length, 600);
  s.next = ["down"]; await book(EVA); globalThis.__sealed.sql.exec("update sealed_writes set lease=0"); const first = b.app.first, order = [];
  assert.equal(await first.keepSealed({ part: "mail", actor: first.visitorActor("mail"), act: next(), item: "security:x", call: "enqueue_email_delivery", answer: null, name: null, input: { key: "k" } }), true); globalThis.__sealed.sql.exec("update sealed_writes set lease=0,next_at=min(next_at,1000)");
  const { rpc } = globalThis.__db; globalThis.__db.rpc = async (name, a) => { if (/first_apply/.test(name)) order.push(name); return name === "mail_first_apply" ? { data: { ok: true, result: null }, error: null } : rpc(name, a); };
  await drain(); assert.equal(order[0], "mail_first_apply"); assert.equal(order[1], "dir_first_apply_reservation"); assert.equal(await count("dir_reservations"), 1); assert.ok(order.length > 20, "it goes on while it is answered"); assert.deepEqual(waits().filter((x) => x.part !== "guests"), []);
  // Away, a round does not go through them all.
  await start(); await on(); await crowd(600); delete process.env.MAIL_D1_WRITE; s.asked.length = 0; s.next = Array(700).fill("down"); await drain(); assert.ok(s.asked.filter((x) => /first_apply/.test(x)).length <= 3);
});
test("over so many contacts of visitors that wait, the next is as without this, and the others still wait", async () => {
  await on(); await crowd(499); s.next = ["down"]; await tap(); assert.equal(waits().length, 500); globalThis.__cookies = { ccr_dir_device: uid(8002) }; s.next = ["down"]; assert.equal((await tap()).status, 200); assert.equal(waits().length, 500); s.next = ["down"]; assert.equal((await book(null)).status, 200); assert.equal(waits().length, 501);
});
