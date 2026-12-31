// Run: node --test tests/direct-chat/propuestas-primero-d1.test.mjs
// D1 saves a proposal first and Supabase right after (docs/infra/solicitudes-d1.md, section 12): the real routes over the tables as their migrations make
// them, 808, 809, 826, 837, 855 and 859 on an in-memory Postgres, and the real D1 tables on SQLite. Never a hosted database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { beforeEach } from "node:test";
import { read, migration, uid } from "./_d1-primero.mjs";
import { ANA, app, key, BETO, CARLA, CLOSED, DIRECT, FILES, FOR_CARLA, LUIS, OF_BETO, OPEN, P_BETO, P_CARLA, P_SUSP, SUSP, SWITCHES, T, WRITE, age, base, call, choose, drain, firstKey, inD1, mails, many, minute, on, pending, rows, rpc, s, same, send, set, sql, start, state, status, sync, tells, told, wait } from "./_propuestas.mjs";

beforeEach(() => start());

test("the same answers, rows, cards, notices and audit off, copying and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "copy", "first"]) {
    await start(); if (mode !== "off") await on({ write: mode === "first" });
    const ids = new Map(), name = (v) => JSON.parse(JSON.stringify(v ?? null, (_, x) => (typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x) ? (x.startsWith("00000000") ? x.toLowerCase() : ids.get(x) ?? ids.set(x, `id${ids.size}`).get(x)) : x))), out = [];
    firstKey();
    for (const [who, project, x] of [[BETO], [BETO, OPEN, { price: 6000 }], [CARLA, OPEN, { mode: "visit" }], [CARLA, FOR_CARLA.toUpperCase(), { mode: "range", price: "4.000", priceMax: "9 000" }], [BETO, FOR_CARLA], [BETO, CLOSED], [BETO, DIRECT], [BETO, OF_BETO], [BETO, uid(99)], [BETO, "x"], [SUSP], [ANA], [null],
      [BETO, OPEN, { price: 0 }], [BETO, OPEN, { mode: "range", priceMax: 1 }], [BETO, OPEN, { startWhen: "ayer" }], [BETO, OPEN, { message: " " }], [BETO, CLOSED, { price: 0 }], [CARLA, OPEN, { sendKey: undefined }]]) out.push(name(await send(who, project, x)));
    out.push(name(await rows()), name(globalThis.__cards.map((c) => ({ ...c, key: c.key?.startsWith("00000000") ? c.key : null/* a page without its own */ }))), name(globalThis.__notices), name(globalThis.__audit), name(await mails()));
    all[mode] = out; if (mode !== "off") await same(mode);
  }
  assert.equal(all.off[0].status, 200); assert.deepEqual(all.off.slice(0, 19).map((r) => r.status), [200, 200, 200, 200, 404, 409, 404, 409, 404, 400, 403, 403, 401, 400, 400, 400, 400, 409, 200]);
  assert.deepEqual(all.copy, all.off); assert.deepEqual(all.first, all.off);
});

test("sending asks Supabase three times instead of seven", async () => {
  const count = async (write) => { await start(); await on({ write }); const n = async (x) => { s.asked.length = 0; assert.equal((await send(BETO, OPEN, x)).status, 200); return s.asked.filter((a) => a.startsWith("admin:") || !a.includes(":")); }; return [await n({}), await n({ price: 6000 })]; };
  // The last question of each is the one of the invented chat above.
  assert.deepEqual(await count(false), [["admin:moderation_restrictions", "admin:professionals", "admin:projects", "admin:proposals", "admin:insert:proposals", "area_sync_changes", "admin:projects", "admin:proposals"], ["admin:moderation_restrictions", "admin:professionals", "admin:projects", "admin:proposals", "admin:update:proposals", "area_sync_changes", "admin:projects", "admin:proposals"]]);
  assert.deepEqual(await count(true), Array(2).fill(["admin:moderation_restrictions", "admin:professionals", "area_apply", "admin:proposals"]));
});

const restrict = (id, until = "now()+interval '1 day'") => sql(`insert into moderation_restrictions values('${id}','x',${until},now(),'${uid(9)}') on conflict(user_id) do update set expires_at=excluded.expires_at`);
test("a restricted account neither sends nor corrects, off and with D1 first, and can again when it ends; the rest goes on", async () => {
  for (const write of [null, false, true]) {
    await start(); if (write !== null) await on({ write }); const { proposalId } = await send(BETO); await restrict(BETO); await restrict(CARLA); const was = await rows();
    for (const [who, x] of [[BETO, { price: 1 }], [CARLA, {}]]) { const r = await send(who, OPEN, x); assert.equal(r.status, 403); assert.match(r.error, /^Su cuenta tiene una restricción temporal/); }
    assert.deepEqual(await rows(), was); assert.equal(globalThis.__cards.length, 1); if (write) assert.deepEqual(tells(), []);
    // Being chosen is of the client, and the one that ended no longer counts.
    await restrict(CARLA, "now()-interval '1 second'"); assert.equal((await send(CARLA)).status, 200); assert.equal((await choose(ANA, proposalId)).status, 200); assert.deepEqual((await rows()).map((r) => r.status), ["accepted", "declined"]);
  }
  // It cannot be known: nothing is saved.
  await start(); const { from } = globalThis.__db; globalThis.__db.from = (t) => (t === "moderation_restrictions" ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "down" } }) }) }) } : from(t)); assert.equal((await send(BETO)).status, 503); assert.equal((await rows()).length, 0);
});

test("restricted between the look and the saving: the database says it too, with the same words", async () => {
  // The look of the site is made before the restriction.
  const blind = () => { const { from } = globalThis.__db; globalThis.__db.from = (t) => (t === "moderation_restrictions" ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) } : from(t)); };
  for (const write of [null, true]) for (const before of [true, false]) {
    await start(); if (write) await on(); if (before) await send(BETO); const was = await rows(); await restrict(BETO); blind(); const r = await send(BETO, OPEN, { price: 1 }); assert.equal(r.status, 403, `${write} ${before}`); assert.match(r.error, /restricción temporal/); assert.deepEqual(await rows(), was); if (write) { assert.deepEqual(tells(), []); assert.deepEqual(inD1().map((p) => p.price), was.map((p) => p.price)); }
  }
});

test("off, D1 is not touched", async () => {
  await send(BETO); await choose(ANA, (await rows())[0].id); assert.equal(globalThis.__d1.queries, 0); assert.equal((await rows())[0].status, "accepted");
});

test("whoever is suspended or closed their account cannot be chosen, by both ways; nothing changes, and another one can", async () => {
  const LEFT = [`update professionals set is_banned=true where id='${P_BETO}'`, `update profiles set is_disabled=true where id='${BETO}'`];
  for (const first of [false, true]) for (const change of LEFT) {
    await start(); if (first) await on(); const { proposalId } = await send(BETO), other = await send(CARLA); await sql(change); const said = told();
    const r = await choose(ANA, proposalId); assert.equal(r.status, 409); assert.equal(r.code, "no_disponible"); assert.match(r.error, /ya no está disponible/);
    assert.deepEqual([(await status()).status, (await rows()).map((x) => x.status), told()], ["open", ["pending", "pending"], said]); assert.deepEqual(globalThis.__limits, []); if (first) assert.deepEqual(tells(), []);
    assert.equal((await choose(ANA, other.proposalId)).status, 200); assert.equal((await status()).pro, P_CARLA);
  }
});

test("another account neither reads nor chooses nor changes a proposal, also while it waits in D1", async () => {
  await on(); const sent = await send(BETO); s.down = true; const waits = await send(CARLA); s.down = false; assert.equal(pending().length, 1);
  for (const id of [sent.proposalId, waits.proposalId]) for (const who of [LUIS, BETO, CARLA, SUSP, null]) for (const later of [false, true]) { if (later) age(); assert.ok((later ? [401, 403] : [401, 403, 503]).includes((await choose(who, id)).status)); }
  assert.deepEqual((await rows()).map((r) => r.status), ["pending", "pending"]); assert.equal((await many(`select status from projects where id='${OPEN}'`))[0].status, "open");
  for (const who of [LUIS, BETO, CARLA]) assert.deepEqual(await app.loadProposalsForOwner(OPEN, who), []); assert.equal((await app.loadProposalsForOwner(OPEN, ANA)).length, 2);
  assert.equal((await app.loadOwnProposal(OPEN, BETO)).proposal.id, sent.proposalId); assert.equal((await app.loadOwnProposal(OPEN, LUIS)).proposal, null);
  // The professional comes from the session, whatever the page says.
  await send(BETO, OPEN, { professionalId: P_CARLA, proId: P_CARLA, userId: CARLA, price: 1 }); assert.deepEqual((await rows()).map((r) => [r.professional_id, r.price]), [[P_BETO, 1], [P_CARLA, 5000]]);
  // Nor in D1 when Supabase is not there to say it: it does not get in.
  s.down = true; const before = inD1(); for (const [who, project] of [[BETO, FOR_CARLA], [BETO, OF_BETO], [BETO, CLOSED], [BETO, DIRECT], [SUSP, OPEN], [ANA, OPEN]]) assert.notEqual((await send(who, project)).status, 200); assert.deepEqual(inD1(), before);
  // One that was answered is not changed, though the request were open.
  s.down = false; await sql("update proposals set status='declined'"); await sync(); s.down = true; const answered = inD1(); assert.equal(answered[0].status, "declined"); assert.notEqual((await send(BETO, OPEN, { price: 2 })).status, 200); assert.deepEqual(inD1(), answered);
});

test("two at once leave one proposal and one card, and a retry is the same one", async () => {
  await on(); const k = key(), twice = await Promise.all([send(BETO, OPEN, { sendKey: k }), send(BETO, OPEN, { sendKey: k })]);
  assert.deepEqual(twice.map((r) => r.status), [200, 200]); assert.equal(twice[0].proposalId, twice[1].proposalId); wait(); await minute(); assert.deepEqual(told(), [1, 0]); await same();
  const again = await send(BETO, OPEN, { sendKey: k }); assert.deepEqual([again.status, again.updated, again.proposalId, again.conversationId === null], [200, false, twice[0].proposalId, false]); assert.deepEqual(told(), [1, 0]);
  // Two professionals at once, and two different ones of the same person.
  const [c, b1, b2] = await Promise.all([send(CARLA), send(BETO, OPEN, { price: 7000 }), send(BETO, OPEN, { price: 8000 })]); assert.deepEqual([c.status, b1.status, b2.status], [200, 200, 200]); wait(); await minute(); await drain();
  assert.equal((await rows()).length, 2); assert.ok([7000, 8000].includes((await rows())[0].price)); await same();
  assert.deepEqual((await mails()).map((m) => m[0]), Array(globalThis.__mails.length).fill("aviso-propuesta"));
});

test("Supabase does not answer: the proposal waits in D1, and the client is told once, when Supabase has it", async () => {
  await on(); s.down = true; const r = await send(BETO); assert.deepEqual([r.status, r.conversationId], [200, null]); assert.deepEqual(told(), [0, 0]); assert.equal((await many("select count(*)::int n from proposals"))[0].n, 0); assert.equal(pending().length, 1);
  assert.equal((await mails()).length, 0); assert.equal((await app.loadProposalsForOwner(OPEN, ANA)).length, 1);
  wait(); await minute(); assert.deepEqual(told(), [0, 0]); assert.equal(tells().length, 1);
  s.down = false; wait(); assert.equal(await minute(), "done"); assert.deepEqual(told(), [1, 0]); assert.equal((await rows())[0].n, "Taller Beto"); assert.equal((await rows())[0].u, BETO); await same(); assert.equal((await mails()).length, 1);
  assert.equal(await minute(Date.now() + 1e9), "empty"); assert.deepEqual(told(), [1, 0]);
  // Its answer is lost, but it was saved: once.
  s.slow = { after: () => { throw new Error("cut"); } }; await send(CARLA); assert.equal((await rows()).length, 2); assert.deepEqual(told(), [1, 0]); wait(); await minute(); assert.deepEqual(told(), [2, 0]); assert.equal((await rows()).length, 2); await same();
});

test("whoever sends waits for Supabase also in the Worker; and changed twice while it waited, only the last one is told", async () => {
  await on(); globalThis.__ctx = { waitUntil() {} }; const r = await send(BETO); assert.ok(r.conversationId); assert.equal((await rows()).length, 1); assert.deepEqual(told(), [1, 0]); await same();
  s.down = true; await send(CARLA); age(); await send(CARLA, OPEN, { price: 6000 }); assert.equal(tells().length, 2); s.down = false; wait(); await minute(); assert.deepEqual(globalThis.__cards.map((c) => c.price), [5000, 6000]); await same();
});

test("the chat does not answer: the notice goes instead, and with neither it is told later", async () => {
  await on(); globalThis.__chat = "down"; await send(BETO); assert.deepEqual(told(), [0, 1]); assert.equal(globalThis.__notices[0][0], "proposal_received"); await same();
  const k = key(); await send(BETO, OPEN, { price: 2, sendKey: k }); const [kind, whom, name] = globalThis.__notices.pop(); assert.deepEqual([kind, whom, name.endsWith(`:cambio:${k}`)], ["proposal_updated", ANA, true]);
  globalThis.__chat = "blocked"; await send(BETO, OPEN, { price: 1 }); assert.deepEqual(told(), [0, 1]); await same();
  globalThis.__chat = "down"; s.slow = { after: () => { s.down = true; } }; s.asked.length = 0; await send(CARLA); assert.equal(tells().length, 1); assert.equal((await rows()).length, 2); assert.equal((await mails()).length, 1, "only the first one, that was told");
  s.down = false; globalThis.__chat = ""; wait(); await minute(); assert.deepEqual(told(), [1, 1]); await same();
});

test("D1 does not answer: nothing is saved in either place, and with the variable never set it goes on as always", async () => {
  await on(); globalThis.__d1.down = true; assert.equal((await send(BETO)).status, 503); assert.equal((await rows()).length, 0); assert.deepEqual(told(), [0, 0]);
  // Also when only that write was not confirmed: it may be there.
  globalThis.__d1.down = false; const { batch } = globalThis.__d1; globalThis.__d1.batch = async (l) => { globalThis.__d1.batch = batch; await batch(l); throw new Error("D1_ERROR: cut"); }; assert.equal((await send(BETO)).status, 503); assert.equal((await rows()).length, 0); wait(); await minute(); assert.equal((await rows()).length, 1); assert.deepEqual(told(), [1, 0]); await sql("delete from proposals"); globalThis.__d1.down = true;
  process.env[WRITE] = "0"; assert.equal((await send(BETO)).status, 503); delete process.env[WRITE]; assert.equal((await send(BETO)).status, 200); assert.equal((await rows()).length, 1);
});

test("closed, given to another or suspended while it was on its way: it is refused with the usual reason, and nobody is told", async () => {
  for (const [change, status] of [[`update projects set status='cancelled' where id='${OPEN}'`, 409], [`update projects set target_professional_id='${P_CARLA}' where id='${OPEN}'`, 404], [`update projects set contact_mode='whatsapp_direct' where id='${OPEN}'`, 404], [`delete from projects where id='${OPEN}'`, 404], [`update projects set client_id='${BETO}' where id='${OPEN}'`, 409], [`update professionals set is_banned=true where id='${P_BETO}'`, 403]]) {
    await start(); await on(); s.slow = { before: () => sql(change) }; const r = await send(BETO); assert.equal(r.status, status, change); assert.equal((await rows()).length, 0); assert.deepEqual(inD1(), []); assert.deepEqual(tells(), []); assert.deepEqual(pending(), []); assert.deepEqual(told(), [0, 0]);
  }
  // One that was answered meanwhile stays as it was answered.
  await start(); await on(); await send(BETO); s.slow = { before: () => sql(`update proposals set status='accepted';update projects set status='in_progress' where id='${OPEN}'`) }; const late = await send(BETO, OPEN, { price: 9 }); assert.equal(late.status, 409); assert.deepEqual((await rows()).map((r) => [r.price, r.status]), [[5000, "accepted"]]); await same(); assert.deepEqual(told(), [1, 0]);
});

const mine = () => globalThis.__notices.filter((n) => n[2].startsWith("no-se-guardo:")).map((n) => [n[1], n[2].split(":")[1]]);
test("a proposal, a correction of it or a choice refused later: whoever did it hears it once, and nobody else", async () => {
  // A new one: the request was closed or deleted.
  for (const change of [`update projects set status='cancelled' where id='${OPEN}'`, `delete from projects where id='${OPEN}'`]) { await start(); await on(); s.down = true; await send(BETO); s.down = false; await sql(change); wait(); globalThis.__noNotices = true; await minute(); assert.equal(tells().length, 1); globalThis.__noNotices = false; wait(); await Promise.all([minute(), minute()]); wait(); await minute(); assert.deepEqual(mine(), [[BETO, "propuesta"]]); assert.equal(globalThis.__notices.length, 1); assert.deepEqual(tells(), []); }
  // Corrected after it was answered: Supabase keeps the one before.
  await start(); await on(); await send(BETO); s.down = true; await send(BETO, OPEN, { price: 9 }); s.down = false; await sql(`update proposals set status='accepted',updated_at=now();update projects set status='in_progress' where id='${OPEN}'`); wait(); await minute(); assert.deepEqual(mine(), [[BETO, "propuesta"]]); assert.match(globalThis.__said, /^No pudimos guardar los cambios de su propuesta.*El cliente sigue viendo la anterior\.$/); assert.equal((await rows())[0].price, 5000);
  // Sent again by the usual way, which arrived.
  await start(); await on(); s.down = true; await send(BETO); s.down = false; await sql(`update projects set status='cancelled' where id='${OPEN}'`); await drain(Date.now() + 1e6); await sql(`update projects set status='open' where id='${OPEN}'`); process.env[WRITE] = "0"; assert.equal((await send(BETO, OPEN, { price: 7 })).status, 200); process.env[WRITE] = "1"; wait(); await minute(); assert.deepEqual([mine(), tells()], [[], []]);
  // A choice that Supabase does not take: the client. Closed or chosen meanwhile, nothing to say.
  for (const [change, left] of [["select 1", [[ANA, "elegir"]]], [`update projects set status='cancelled' where id='${OPEN}'`, []]]) {
    await start(); await on(); const { proposalId } = await send(BETO); s.down = true; assert.equal((await choose(ANA, proposalId)).status, 200); s.down = false; await sql(`${change};create function no() returns trigger language plpgsql as $$begin raise exception 'no' using errcode='42501';end$$;create trigger no before update on projects for each row execute function no()`); wait(); await minute(); wait(); await minute(); assert.deepEqual(mine(), left); assert.deepEqual(tells(), []);
  }
  // Accepted, not told yet, and published again: it was not refused.
  await start(); await on(); const { proposalId } = await send(BETO); globalThis.__noNotices = true; await choose(ANA, proposalId); await sql(`update projects set status='cancelled' where id='${OPEN}'`); assert.equal((await call(ANA, "requests", "PATCH", { id: OPEN, status: "open" })).status, 200); globalThis.__noNotices = false; wait(); await minute(); assert.deepEqual([mine(), tells()], [[], []]);
});

test("refused while nobody waited: it leaves D1 and only whoever sent it is told", async () => {
  await on(); s.down = true; await send(BETO); s.down = false; await sql(`update projects set status='cancelled' where id='${OPEN}'`); wait(); await minute(); assert.deepEqual([inD1(), tells(), pending(), told()], [[], [], [], [0, 1]]); assert.equal((await rows()).length, 0);
});

test("choosing, closing, publishing again and deleting wait for what D1 has of that request", async () => {
  await on(); await send(CARLA); s.down = true; const b = await send(BETO); assert.equal((await choose(ANA, b.proposalId)).status, 503); assert.equal((await call(ANA, "requests", "PATCH", { id: OPEN, status: "cancelled" })).status !== 200, false);
  await start(); await on(); await send(CARLA); s.down = true; const late = await send(BETO); s.down = false; age();
  assert.equal((await choose(ANA, late.proposalId)).status, 200); assert.deepEqual((await rows()).map((r) => [r.professional_id, r.status]), [[P_BETO, "accepted"], [P_CARLA, "declined"]]); assert.deepEqual(globalThis.__notices.map((n) => [n[0], n[1]]), [["project_proposal_accepted", BETO], ["project_proposal_declined", CARLA]]);
  // Choosing another one also takes it into account.
  await start(); await on(); const c = await send(CARLA); s.down = true; await send(BETO); s.down = false; age(); assert.equal((await choose(ANA, c.proposalId)).status, 200); assert.deepEqual((await rows()).map((r) => r.status), ["declined", "accepted"]);
  assert.equal((await send(BETO, OPEN, { price: 1 })).status, 409);
  // Closed with one waiting: whoever sent it hears that it was closed.
  await start(); await on(); s.down = true; await send(BETO); s.down = false; age(); assert.equal((await call(ANA, "requests", "PATCH", { id: OPEN, status: "cancelled" })).status, 200); assert.deepEqual(globalThis.__notices.map((n) => [n[0], n[1]]), [["project_cancelled", BETO]]);
  assert.equal((await call(ANA, "requests", "PATCH", { id: OPEN, status: "open" })).status, 200); assert.equal((await call(ANA, "requests", "PATCH", { id: OPEN, status: "cancelled" })).status, 200);
  assert.equal((await call(ANA, "requests", "DELETE", null, `?id=${OPEN}`)).status, 200); assert.deepEqual([await rows(), inD1(), pending()], [[], [], []]);
  // And with Supabase not taking it, neither of the two goes ahead of it.
  await start(); await on(); s.down = true; await send(BETO); await sql(`update projects set status='cancelled' where id='${OPEN}'`); s.slow = null;
  for (const [m, body, q] of [["PATCH", { id: OPEN, status: "open" }], ["DELETE", null, `?id=${OPEN}`]]) assert.equal((await call(ANA, "requests", m, body, q)).status, 503, m); assert.equal((await many(`select status from projects where id='${OPEN}'`))[0].status, "cancelled");
});

test("a request that is being written, or a copy that is old, held or of another database: Supabase decides and saves", async () => {
  await on(); for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000], ["leads", "0"]]) { const good = state(k); set(k, bad); s.asked.length = 0; assert.equal((await send(BETO)).status, 200, k); assert.ok(!s.asked.includes("area_apply"), k); set(k, good); set("hold", "0"); set("fresh_at", Date.now()); }
  s.asked.length = 0; await send(BETO); assert.ok(s.asked.includes("area_apply"));
});

test("going back without a deployment, or with it, loses nothing", async () => {
  await on(); s.down = true; await send(BETO); s.down = false; set("schema", "apagada"); await drain(Date.now() + 1e6); assert.equal(state("leads"), "0"); assert.equal((await rows()).length, 1);
  assert.equal((await send(CARLA)).status, 200); assert.equal((await rows()).length, 2); wait(); await minute(); assert.equal(globalThis.__cards.length, 2); assert.equal((await send(BETO, OPEN, { price: 2 })).status, 200); assert.equal((await rows())[0].price, 2);
  set("schema", "1"); await sync(); set("fresh_at", Date.now()); await drain(); assert.equal(state("leads"), "1"); await same();
  // The same person writes again after going back: what waited goes first.
  s.down = true; await send(BETO, OPEN, { price: 3 }); s.down = false; process.env[WRITE] = "0"; age(); assert.equal((await send(BETO, OPEN, { price: 4 })).status, 200); assert.equal((await rows())[0].price, 4); await drain(Date.now() + 1e6); assert.equal((await rows())[0].price, 4); assert.equal(state("leads"), "0");
});

test("an account that is deleted: nothing of it comes back, on either side", async () => {
  for (const [who, left] of [[BETO, [P_CARLA]], [ANA, []]]) {
    await start(); await on(); await send(CARLA); s.down = true; await send(BETO); s.down = false; age(); assert.equal(pending().length, 1); assert.ok(tells()[0].data.includes("Puedo"));
    const again = await app.olvidarPropuestas(globalThis.__db, who); assert.deepEqual(pending(), []); assert.deepEqual(inD1().map((r) => r.professional_id), left);
    await sql(`delete from profiles where id='${who}'`); await sync(); await again(); wait(); await minute(); await drain(Date.now() + 1e6); assert.deepEqual((await rows()).map((r) => r.professional_id), left); assert.deepEqual(tells(), []); await same(); assert.equal(globalThis.__cards.length, 1);
  }
});

test("an account that is deleted with a choice on its way: it leaves D1 at once, and nobody hears of it", async () => {
  await on(); const { proposalId } = await send(BETO); s.down = true; await choose(ANA, proposalId); s.down = false; age(); assert.equal(pending().length, 1); const again = await app.olvidarPropuestas(globalThis.__db, ANA); assert.deepEqual(pending(), []);
  assert.equal(globalThis.__d1.sql.prepare("select count(*) n from projects where client_id=?").get(ANA).n, 0); await sql(`delete from profiles where id='${ANA}'`); await sync(); await again(); wait(); await minute(); assert.deepEqual([tells(), globalThis.__notices], [[], []]); await same();
});

test("Supabase decides by itself what it takes: 855, only for the service, once and again", async () => {
  await on(); const row = (x = {}) => ({ id: uid(500), project_id: OPEN, professional_id: P_BETO, price: 1, price_max: null, needs_visit: false, start_when: "today", message: "hola", status: "accepted", created_at: "2026-12-26T10:00:00+00:00", withdrawn_at: null, ...x });
  const apply = async (project, pro, x) => (await rpc("area_apply", { p_tables: [T], p_writes: [{ k: "a", t: T, key: [project, pro], row: x }], p_until: new Date(Date.now() + 9000).toISOString() })).results[0].ok;
  for (const [project, pro] of [[FOR_CARLA, P_BETO], [CLOSED, P_BETO], [DIRECT, P_BETO], [OF_BETO, P_BETO], [OPEN, P_SUSP], [uid(99), P_BETO], [OPEN, uid(98)]]) assert.equal(await apply(project, pro, row()), false, project);
  assert.equal(await apply(OPEN, P_BETO, row({ start_when: "ayer" })), false); assert.equal(await apply(OPEN, P_BETO, null), false); assert.equal((await rows()).length, 0);
  // It never arrives as chosen, whatever D1 says.
  for (let i = 0; i < 2; i++) assert.equal(await apply(OPEN, P_BETO, row()), true); assert.deepEqual((await rows()).map((r) => [r.id, r.status]), [[uid(500), "pending"]]);
  await sql("update proposals set status='declined'"); assert.equal(await apply(OPEN, P_BETO, row({ price: 7 })), true); assert.deepEqual((await rows()).map((r) => [r.price, r.status]), [[1, "declined"]]);
  assert.equal(await apply(OPEN, P_CARLA, row({ professional_id: P_CARLA })), false, "the identifier of another one"); assert.equal(await apply(OPEN, P_BETO, null), true); assert.equal((await rows()).length, 1);
  const who = await many("select grantee from information_schema.role_routine_grants where routine_name in('apply_proposals','apply_projects')"); assert.ok(!who.some((r) => ["PUBLIC", "anon", "authenticated"].includes(r.grantee)));
  const there = async () => (await many("select count(*)::int n from pg_proc where proname in('apply_proposals','apply_projects')"))[0].n; for (let i = 0; i < 2; i++) { await sql(read("docs/infra/rollback/855_requests_from_d1.sql")); assert.equal(await there(), 0); } await sql(migration("855")); assert.equal(await there(), 2);
});

test("undoing 859 leaves 855 as it was", async () => {
  const body = async () => (await many("select prosrc from pg_proc where proname='apply_proposals'"))[0].prosrc, mine = await body();
  await s.pg.exec("reset role"); await s.pg.exec(read("docs/infra/rollback/859_same_rule_for_answers.sql")); const left = await body(); assert.notEqual(left, mine); assert.equal(migration("855").includes(left), true); assert.equal((await many("select count(*)::int n from pg_trigger where tgname like 'moderation_%'"))[0].n, 0); assert.equal((await many("select count(*)::int n from pg_proc where proname='enforce_answer_write'"))[0].n, 0);
});

test("without 855, or without 0041, Supabase goes on saving", async () => {
  await start(base.before); SWITCHES.forEach((k) => { process.env[k] = "1"; }); for (let i = 0; i < 4; i++) await sync(Date.now() + i * 60_000); set("fresh_at", Date.now()); await drain(); assert.equal(state("leads"), "0"); assert.equal((await send(BETO)).status, 200); assert.equal((await rows()).length, 1);
  await start(base.after, FILES.filter((f) => !f.startsWith("0041"))); SWITCHES.forEach((k) => { process.env[k] = "1"; }); for (let i = 0; i < 4; i++) await sync(Date.now() + i * 60_000); set("fresh_at", Date.now()); await drain(); assert.equal((await send(BETO)).status, 200); assert.equal((await rows()).length, 1); assert.equal(await minute(), "off");
});

test("choosing: the same answers, rows, notices, e-mails and audit off, copying and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "copy", "first"]) {
    await start(); await sql(`update professionals set whatsapp='8444-0003' where id='${P_CARLA}'`); if (mode !== "off") await on({ write: mode === "first" });
    const b = (await send(BETO)).proposalId, c = (await send(CARLA)).proposalId, f = (await send(CARLA, FOR_CARLA)).proposalId, name = (v) => JSON.parse(JSON.stringify(v).replaceAll(b, "b").replaceAll(c, "c").replaceAll(f, "f").replace(/:20\d\d-[^:]+:\d\d:[\d.]+(?:Z|\+00:00):/g, ":when:")), out = [];
    for (const [who, id] of [[LUIS, b], [BETO, b], [null, b], [ANA, uid(77)], [ANA, "x"], [ANA, c.toUpperCase()], [ANA, c], [ANA, b], [ANA, f]]) out.push(name(await choose(who, id)));
    out.push(await status(), await status(FOR_CARLA), name(await rows()), name(globalThis.__notices).sort(), name(globalThis.__audit).sort(), name(await mails()).sort(), globalThis.__limits.slice()); all[mode] = out; if (mode !== "off") await same(mode);
    // Published again, the same person can be chosen again, and hears it again.
    for (const s of ["cancelled", "open"]) assert.equal((await call(ANA, "requests", "PATCH", { id: OPEN, status: s })).status, 200, `${mode} ${s}`); const before = globalThis.__notices.length; s.asked.length = 0; assert.equal((await choose(ANA, c)).status, 200, mode); assert.equal(s.asked.includes("area_apply"), mode === "first");
    // Beyond the limit nobody is chosen.
    globalThis.__full = true; const more = (await send(CARLA, FOR_CARLA)).status, last = await send(BETO, OPEN); assert.deepEqual([more, last.status], [409, 409]); await sql(`update projects set status='open' where id='${FOR_CARLA}';update proposals set status='pending'`); if (mode !== "off") await sync(); assert.equal((await choose(ANA, f)).status, 429, mode); assert.equal((await status(FOR_CARLA)).status, "open"); assert.equal(globalThis.__notices.length, before + 2); assert.equal(new Set(globalThis.__notices.map(String)).size, globalThis.__notices.length);
  }
  assert.deepEqual(all.off.slice(0, 9).map((r) => r.status), [403, 403, 401, 404, 400, 200, 409, 409, 200]); assert.match(all.off[5].whatsappHref, /wa\.me/); assert.deepEqual(all.off[9], { status: "in_progress", pro: P_CARLA, at: true }); assert.deepEqual(all.copy, all.off); assert.deepEqual(all.first, all.off);
});

// With the board copied too (`tableros`), one more in each.
// The switch of the buttons (936) is asked at most once a minute, whatever is chosen: it is not counted.
test("choosing asks Supabase five times instead of seven, and without 995 it chooses all the same", async () => {
  const count = async (write) => { await start(); await on({ write }); await send(BETO); await send(CARLA); const { proposalId } = await send(BETO, OPEN, { price: 1 }); s.asked.length = 0; assert.equal((await choose(ANA, proposalId)).status, 200); return s.asked.filter((a) => a !== "admin:publication_rules").filter((a) => a.startsWith("admin:") || !a.includes(":")).slice(0, -1); };
  assert.deepEqual(await count(false), ["admin:profiles", "admin:proposals", "admin:projects", "admin:professionals", "request_choose", "area_sync_changes", "admin:professionals"]);
  assert.deepEqual(await count(true), ["admin:profiles", "admin:professionals", "area_apply", "area_sync_changes", "admin:professionals"]);
  // 995 not applied yet: in three calls, as always.
  await start(); await on({ write: false }); const b = (await send(BETO)).proposalId; await send(CARLA); await sql("alter function request_choose(uuid,uuid,uuid) rename to nada"); assert.deepEqual([(await choose(ANA, b)).status, (await choose(ANA, b)).status], [200, 409]);
  const asi = [[false, "declined"], [true, "accepted"]], quedan = async () => (await rows()).map((x) => [x.professional_id === P_BETO, x.status]).sort(); assert.deepEqual(await quedan(), asi);
  // Saved, and its answer lost on the way: it is asked again, and both hear it once.
  await start(); await on({ write: false }); const c = (await send(BETO)).proposalId; await send(CARLA); const { pg } = s, veces = []; s.pg = new Proxy(pg, { get: (o, k) => (k === "query" ? async (q, ...a) => { const r = await o.query(q, ...a); if (/request_choose/.test(q) && veces.push(r.rows) === 1) throw new Error("lost"); return r; } : typeof o[k] === "function" ? o[k].bind(o) : o[k]) });
  try { assert.equal((await choose(ANA, c)).status, 200); } finally { s.pg = pg; } assert.equal(veces.length, 2); assert.deepEqual(globalThis.__notices.map((n) => n[0]).filter((n) => /_(accepted|declined)$/.test(n)).sort(), ["project_proposal_accepted", "project_proposal_declined"]); assert.deepEqual(await quedan(), asi);
});

test("two choices at once, of two people or twice the same: one is chosen, and each one hears it once", async () => {
  await on(); const b = (await send(BETO)).proposalId, c = (await send(CARLA)).proposalId; const r = await Promise.all([choose(ANA, b), choose(ANA, c), choose(ANA, b)]); wait(); await minute(); await drain(Date.now() + 1e6);
  assert.ok(r.some((x) => x.status === 200)); const { status: st, pro } = await status(); assert.equal(st, "in_progress"); assert.deepEqual((await rows()).map((x) => [x.professional_id === pro, x.status]).sort(), [[false, "declined"], [true, "accepted"]]);
  assert.deepEqual(globalThis.__notices.map((n) => n[0]).filter((n, i, l) => l.indexOf(n) === i).sort(), ["project_proposal_accepted", "project_proposal_declined"]); assert.equal(new Set(globalThis.__notices.map((n) => n[1])).size, 2); await sync(); await same();
});

test("chosen while Supabase does not answer: it waits, the client already sees it chosen, and they hear it when it is there", async () => {
  await on(); const b = (await send(BETO)).proposalId; await send(CARLA); s.down = true; const r = await choose(ANA, b); assert.deepEqual([r.status, r.conversationId, r.whatsappHref], [200, null, null]); assert.equal((await status()).status, "open"); assert.equal(globalThis.__notices.length, 0); assert.equal((await mails()).filter((m) => m[0] === "aviso-elegido").length, 0);
  assert.equal(globalThis.__d1.sql.prepare("select status from projects where id=?").get(OPEN).status, "in_progress"); assert.notEqual((await choose(ANA, b)).status, 200); wait(); await minute(); assert.equal(globalThis.__notices.length, 0);
  s.down = false; wait(); await minute(); assert.deepEqual(globalThis.__notices.map((n) => [n[0], n[1]]), [["project_proposal_accepted", BETO], ["project_proposal_declined", CARLA]]); assert.equal((await status()).pro, P_BETO); assert.equal((await mails()).filter((m) => m[0] === "aviso-elegido").length, 1); await same();
  // The professional was still told nothing because the notices failed: later.
  await start(); await on(); const c = (await send(CARLA)).proposalId; globalThis.__noNotices = true; assert.equal((await choose(ANA, c)).status, 200); assert.equal(tells().length, 1); globalThis.__noNotices = false; wait(); await minute(); assert.deepEqual(globalThis.__notices.map((n) => n[1]), [CARLA]); assert.deepEqual(tells(), []);
});

test("closed, deleted or sanctioned while the choice was on its way: nothing is chosen, with the usual reason", async () => {
  for (const [change, code, left] of [[`update projects set status='cancelled' where id='${OPEN}'`, 409, "pending"], [`delete from projects where id='${OPEN}'`, 404], [`delete from proposals where professional_id='${P_BETO}'`, 404], [`update projects set client_id='${LUIS}' where id='${OPEN}'`, 403, "pending"],
    [`create or replace function refuse_it() returns trigger language plpgsql as 'begin raise exception ''Cuenta restringida'' using errcode=''42501'';end';create trigger refuse_it before update on projects for each row execute function refuse_it()`, 500, "pending"]]) {
    await start(); await on(); const { proposalId } = await send(BETO); s.slow = { before: () => sql(change) }; const r = await choose(ANA, proposalId); assert.equal(r.status, code, change); assert.deepEqual((await rows()).map((x) => x.status), left ? [left] : []); assert.deepEqual([tells(), pending(), globalThis.__notices], [[], [], []], change);
    await sync(); await same(change);
  }
});

test("the request changed in D1 between looking at it and saving the choice: Supabase decides", async () => {
  await on(); const { proposalId } = await send(BETO), db = globalThis.__d1, { batch } = db, kept = db.sql.prepare("select * from projects where id=?").get(OPEN);
  for (const change of ["update projects set status='cancelled'", "update projects set updated_at='2026-01-01T00:00:00+00:00'", `update projects set client_id='${LUIS}'`, "update proposals set status='declined'", `insert into pending_writes(area,k,owner,n,at,next_at) values('solicitudes','["x"]','${OPEN}','n',1,9e15)`]) {
    s.asked.length = 0; let once = true; db.batch = async (l) => { if (once) { once = false; db.batch = batch; db.sql.exec(change); } return batch(l); };
    await choose(ANA, proposalId); assert.ok(!s.asked.includes("area_apply"), change);
    db.sql.exec("delete from pending_writes"); await sql(`update projects set status='open',accepted_professional_id=null;update proposals set status='pending'`); db.sql.prepare("update projects set status='open',client_id=?,updated_at=?,accepted_professional_id=null where id=?").run(kept.client_id, kept.updated_at, OPEN); db.sql.exec("update proposals set status='pending'"); set("hold", "0"); set("fresh_at", Date.now());
  }
  s.asked.length = 0; await choose(ANA, proposalId); assert.ok(s.asked.includes("area_apply"));
});

test("D1 does not answer: nobody is chosen; and an old, held or foreign copy goes the usual way", async () => {
  await on(); const { proposalId } = await send(BETO); globalThis.__d1.down = true; assert.equal((await choose(ANA, proposalId)).status, 503); assert.equal((await status()).status, "open"); globalThis.__d1.down = false;
  const { batch } = globalThis.__d1; globalThis.__d1.batch = async (l) => { globalThis.__d1.batch = batch; await batch(l); throw new Error("D1_ERROR: cut"); }; assert.equal((await choose(ANA, proposalId)).status, 503); wait(); await minute(); assert.equal((await status()).pro, P_BETO); assert.equal(globalThis.__notices.length, 1);
  await start(); await on(); const { proposalId: other } = await send(CARLA); set("fresh_at", Date.now() - 601_000); s.asked.length = 0; assert.equal((await choose(ANA, other)).status, 200); assert.ok(!s.asked.includes("area_apply")); assert.equal((await status()).pro, P_CARLA);
});

test("what D1 says of a request, other than a choice or closing it (cerrar-primero-d1), changes nothing in Supabase", async () => {
  await on(); await send(BETO); const mine = (x) => ({ id: OPEN, client_id: ANA, status: "in_progress", accepted_professional_id: P_BETO, updated_at: "2026-12-26T10:00:00+00:00", title: "Otro", ...x });
  const apply = async (row, id = OPEN) => (await rpc("area_apply", { p_tables: ["projects", T], p_writes: [{ k: "a", t: "projects", key: [id], row }], p_until: new Date(Date.now() + 9000).toISOString() })).results[0].ok, before = JSON.stringify(await many("select * from projects order by id"));
  for (const row of [null, mine({ status: "cancelled", client_id: LUIS }), mine({ status: "open" }), mine({ client_id: LUIS }), mine({ accepted_professional_id: P_CARLA }), mine({ accepted_professional_id: null })]) { assert.equal(await apply(row), true); assert.equal(JSON.stringify(await many("select * from projects order by id")), before); }
  assert.equal(await apply(mine(), uid(99)), false);
  // One that was no longer waiting is left as it was.
  await send(CARLA); await sql(`update proposals set status='declined' where professional_id='${P_CARLA}'`); const old = async () => JSON.stringify(await many(`select * from proposals where professional_id='${P_CARLA}'`)), was = await old(); assert.equal(await apply(mine()), true); assert.equal(await old(), was); assert.deepEqual((await rows()).map((r) => r.status).sort(), ["accepted", "declined"]);
});

test("904: a refusal without a code of its own ends there, new or corrected, and the rest is still tried again", async () => {
  const no = (code = "P0001") => sql(`create or replace function no() returns trigger language plpgsql as $$begin raise exception 'no' using errcode='${code}';end$$;drop trigger if exists no on proposals;create trigger no before insert or update on proposals for each row execute function no()`), prices = async () => (await rows()).map((r) => r.price);
  // Before: for ever in the queue.
  await on(); s.down = true; assert.equal((await send(BETO)).status, 200); s.down = false; await no(); wait(); await minute(); assert.equal(pending().length, 1);
  await sql(migration("843")); await sql(migration("904")); wait(); await minute(); assert.deepEqual([pending(), await prices(), inD1()], [[], [], []]); await sql("drop trigger no on proposals"); assert.equal((await send(BETO)).status, 200); const [was] = await prices();
  // A correction: the proposal goes back to what it was, in both.
  s.down = true; assert.equal((await send(BETO, OPEN, { price: was + 1000 })).status, 200); assert.equal(inD1()[0].price, was + 1000); s.down = false; await no(); wait(); await minute(); assert.deepEqual([pending(), await prices(), inD1().map((r) => r.price)], [[], [was], [was]]);
  // Not a refusal: it waits, and arrives.
  await sql("drop trigger no on proposals"); s.down = true; await send(BETO, OPEN, { price: was + 2000 }); s.down = false; await no("55P03"); wait(); await minute(); assert.equal(pending().length, 1); await sql("drop trigger no on proposals"); wait(); await minute(); assert.deepEqual([pending(), await prices()], [[], [was + 2000]]); await same();
  for (const role of ["anon", "authenticated"]) { await s.pg.exec(`reset role;set role ${role}`); await assert.rejects(many("select area_apply('{proposals}','[]',now())"), /permission denied/); } await s.pg.exec("reset role");
  await s.pg.exec(read("docs/infra/rollback/904_refusals_without_code.sql")); for (const [n, f] of [["843", "area_apply"], ["859", "apply_proposals"]]) assert.ok(migration(n).includes((await many("select prosrc from pg_proc where proname=$1", [f]))[0].prosrc), f);
});

test("the deployment carries the variable, the job of the minute is in its place and an account that is deleted passes here", () => {
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /REQUESTS_D1_WRITE: \$\{\{ vars\.REQUESTS_D1_WRITE \}\}/); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"REQUESTS_D1_WRITE"/);
  assert.match(read("cloudflare-worker.js"), /runProposalTells\(handler\.fetch, env, ctx\)/); assert.match(read("src/lib/account-deletion/process.ts"), /await olvidarPropuestas\(db, request\.user_id\)/);
  assert.ok(readFileSync("src/app/api/projects/proposals/route.ts", "utf8").includes('await import("@/lib/projects/propuesta-primero")'));
});
