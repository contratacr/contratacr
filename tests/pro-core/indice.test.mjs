// Run: node --test tests/pro-core/indice.test.mjs
// The index outside (docs/infra/negocio-en-objetos.md, section 9): each business tells it what changed, in order; an old or a repeated message does not undo a new one; a
// business that is gone leaves nothing; and without its tables nothing fails and nothing is lost. The real Worker in workerd, with a real D1.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { uid, worker } from "./_comparador.mjs";
import { make, rows, unmake } from "./_indice.mjs";
import { part } from "./_partes.mjs";

const account = (id, more = {}) => ({ id, role: "professional", disabled: false, provider: true, banned: false, grant: { status: "active", expires_at: null }, name: "Persona Reservada", businessName: "Negocio Reservado", professional: { id, slug: "x" }, ...more });
const call = (owner, command, args = {}, person = owner, id = uid()) => ({ owner, command, id, args, session: { person: { ...account(person), email: `${person}@example.test` }, owner: account(owner), readAt: Date.now(), paywall: false, ...(command.startsWith("bookings.") ? { hours: null } : {}) } });
const hash = (n) => String(n).padStart(64, "a");
const made = []; after(async () => { for (const w of made) await w.stop(); });
const open = async (changes = [], tables = true) => { const w = await worker(changes, { index: true }); made.push(w); if (tables) await make(w.datos); return w; };
const all = (w, owner) => rows(w.datos, "select kind, key, person, status, live from pro_index where owner = ? order by kind, key", owner);
const ok = async (of, c) => { const r = await of.ask(c); assert.equal(r.ok, true, `${c.command}: ${r.message}`); return r.value; };
let codes = 0;
async function joins(w, owner, person) { const of = w.of(owner), codeHash = hash(++codes); await ok(of, call(owner, "team.invite", { email: `${person}@example.test`, role: "member", codeHash, locale: "es" })); return { codeHash, ...(await ok(of, call(owner, "team.accept", { codeHash }, person))) }; }
async function asks(w, owner, person) { const of = w.of(owner), id = uid(); await of.ask(call(owner, "appointments.save_preferences", { enabled: true, revision: 0 })); await ok(of, call(owner, "bookings.create", { id, service: "Limpieza secreta", durationMinutes: 60, locationKind: "customer", locationText: "Casa reservada", note: "Nota reservada", start: null, preferredDay: null, preference: "" }, person)); return id; }

/** What each change says outside, and nothing of what somebody wrote. */
async function told(w) {
  const owner = uid(), person = uid(), of = w.of(owner), { member, codeHash } = await joins(w, owner, person), request = await asks(w, owner, person);
  assert.deepEqual(await all(w, owner), [{ kind: "invite", key: codeHash, person: null, status: null, live: 0 }, { kind: "member", key: person, person, status: null, live: 1 }, { kind: "request", key: request, person, status: "requested", live: 1 }]);
  assert.deepEqual(await of.outbox(), []); assert.equal((await of.left()).alarm, null, "nothing left to tell");
  const text = JSON.stringify([await rows(w.datos, "select * from pro_index"), await rows(w.datos, "select * from pro_tasks")]); for (const word of ["reservada", "Reservad", "secreta", "example.test"]) assert.equal(text.includes(word), false, word);
  // What the list of whoever works here asks: only about themselves, and only while the business is open to them.
  const mine = async (who, end = null) => { const c = call(owner, "team.mine", {}, who); c.session.owner.grant.expires_at = end; return ok(of, c); }; assert.equal((await mine(person)).memberId, member.id); assert.deepEqual([await mine(owner), await mine(uid()), await mine(person, "2020-01-01T00:00:00Z")], [null, null, null]);
  await ok(of, call(owner, "team.remove", { memberId: member.id, revision: 1 })); assert.equal(await mine(person), null); await ok(of, call(owner, "bookings.cancel", { id: request, revision: 0, note: "" }, person));
  assert.deepEqual((await all(w, owner)).map((r) => [r.kind, r.status, r.live]), [["invite", null, 0], ["member", null, 0], ["request", "cancelled", 1]]);
  // One that was sent and another that did not know it had arrived: the notice is there once.
  assert.deepEqual((await rows(w.datos, "select topic, key, value, done from pro_tasks where owner = ?", owner)).map((t) => [t.topic, t.key, JSON.parse(t.value).action, t.done]), [["notice", owner, "requested", 0], ["notice", owner, "cancelled", 0]]);
}
/** The same messages again, all or the first ones, late: everything stays as it was. */
async function late(w) {
  const owner = uid(), person = uid(), of = w.of(owner); await of.ask(call(owner, "team.read")); await unmake(w.datos);
  const { member } = await joins(w, owner, person); await ok(of, call(owner, "team.set_role", { memberId: member.id, revision: 1, role: "manager" })); await ok(of, call(owner, "team.remove", { memberId: member.id, revision: 2 }));
  const waiting = await of.outbox(); assert.equal(waiting.length, 5); assert.ok((await of.left()).alarm > Date.now(), "it is tried again"); await make(w.datos); await of.ring();
  assert.deepEqual(await of.outbox(), []); const now = await all(w, owner), full = JSON.stringify(await rows(w.datos, "select * from pro_index where owner = ?", owner)); assert.deepEqual(now.map((r) => [r.kind, r.live]), [["invite", 0], ["member", 0]]);
  for (const some of [waiting, waiting.slice(0, 1), waiting.slice(0, 3), waiting.slice(3), [...waiting].reverse()]) for (const m of some) { await of.sqlOf("insert into outbox(n, topic, key, value, at) values(?, ?, ?, ?, ?)", m.n, m.topic, m.key, m.value, m.at); await of.ring(); assert.equal(JSON.stringify(await rows(w.datos, "select * from pro_index where owner = ?", owner)), full); }
  // Back again is a new message, and it counts.
  await joins(w, owner, person); assert.equal((await all(w, owner)).find((r) => r.kind === "member").live, 1);
}
/** A business that is erased leaves nothing, what it said before does not bring it back, and opened again it counts. */
async function gone(w) {
  const owner = uid(), person = uid(), of = w.of(owner), old = JSON.stringify({ role: "member" }); await joins(w, owner, person); await asks(w, owner, person); assert.equal((await all(w, owner)).length, 3);
  await of.erase({ owner }); assert.deepEqual(await all(w, owner), []); assert.deepEqual(await rows(w.datos, "select 1 from pro_tasks where owner = ? and done = 0", owner), []);
  const [{ life }] = await rows(w.datos, "select life from pro_index_closed where owner = ?", owner);
  await joins(w, owner, person); assert.equal((await all(w, owner)).length, 2); await of.sqlOf("update meta set value = ? where key = 'life'", String(life)); await of.sqlOf("insert into outbox(topic, key, value, at) values('member', ?, ?, 1)", uid(), old); await of.ring(); assert.equal((await all(w, owner)).length, 2, "something said before it was erased");
  // The account of the owner, with D1 down for a while: the hour of the closed business waits for it too.
  await unmake(w.datos); await of.accountDeleted({ owner, person: owner }); assert.ok((await of.left()).alarm <= Date.now() + 3_600_000); await make(w.datos); await of.ring(); assert.equal((await rows(w.datos, "select life from pro_index_closed where owner = ?", owner)).length, 1); assert.ok((await of.left()).alarm > Date.now() + 3_000_000);
  await of.clock(3_700_000); await of.ring(); assert.deepEqual((await of.left()).tables, []); await of.clock(0);
}
/** Whoever deleted their account is not in it any more, and the others are. */
async function forgotten(w) {
  const owner = uid(), person = uid(), other = uid(), of = w.of(owner); await joins(w, owner, person); await joins(w, owner, other); await asks(w, owner, person);
  await of.accountDeleted({ owner, person }); const live = (await all(w, owner)).filter((r) => r.live); assert.deepEqual(live.map((r) => [r.kind, r.person]), [["member", other]]);
}
/** What came with the transfer is told as if it had been said one by one; a second arrival takes away what is no longer there. */
async function arrives(w) {
  const from = uid(), a = uid(), b = uid(), of = w.of(from); await joins(w, from, a); const { member } = await joins(w, from, b); await asks(w, from, b); await ok(of, call(from, "team.invite", { email: "otra@example.test", role: "member", codeHash: hash(++codes), locale: "es" }));
  const { tables } = await of.everything({ owner: from }), clean = Object.fromEntries(Object.entries(tables).filter(([k]) => k !== "meta" && k !== "job_types")), version = Number(tables.meta.find((m) => m.key === "version").value), live = async () => (await all(w, from)).filter((r) => r.live).map((r) => [r.kind, r.person]); const before = await live(); assert.equal(before.length, 4);
  await of.erase({ owner: from }); assert.deepEqual(await live(), []);
  assert.equal((await of.receive({ owner: from, tables: clean, version })).ok, true); assert.deepEqual(await live(), before); assert.equal((await of.everything({ owner: from })).used, false, "telling it is not using it");
  await new Promise((r) => setTimeout(r, 5)); assert.equal((await of.receive({ owner: from, tables: { ...clean, members: clean.members.filter((m) => m.id !== member.id) }, version })).ok, true); assert.deepEqual(await live(), before.filter(([k, p]) => k !== "member" || p !== b));
}
/** Without its tables, or without D1, the business goes on the same and what it has to tell waits. */
async function without() {
  const w = await open([], false), bare = await worker(); try {
    for (const [each, alarm] of [[w, true], [bare, false]]) { const owner = uid(), person = uid(); await joins(each, owner, person); assert.equal((await each.of(owner).outbox()).length, 3); assert.equal((await each.of(owner).left()).alarm !== null, alarm); assert.equal((await each.of(owner).ask(call(owner, "team.read"))).value.members.length, 1); }
  } finally { await bare.stop(); }
}

part("scenes", () => { let w; const real = async () => (w ??= await open());
  for (const [name, scene] of [["what each change says outside, without a word of anybody", told], ["old, repeated and out of order, nothing changes", late], ["erased, nothing is left and nothing comes back", gone], ["an account that is deleted", forgotten], ["a business that arrives with the transfer", arrives]]) test(name, async () => scene(await real()));
  test("without the tables, nothing fails and it waits", without);
});
part("mistakes", () => {
  for (const [name, scene, ...change] of [
    ["an old message undoes a new one", late, "deliver.ts", "excluded.n > pro_index.n)", "true)"], ["one from before it was erased", gone, "deliver.ts", "where not exists(select 1 from pro_index_closed where owner = ?1 and life >= ?2)", "where true"], ["an erased one that stays", gone, "deliver.ts", 'db.prepare("delete from pro_index where owner = ?1 and life <= ?2").bind(owner, life),', ""],
    ["a business that is closed to them, in their list", told, "team.ts", "who && !who.owner ? store.one<Member>", "true ? store.one<Member>"], ["whoever left, still there", told, "team.ts", "m.active === 1 ? { role: m.role, made: m.created_at } : null", "{ role: m.role, made: m.created_at }"], ["a request that says too much", told, "requests.ts", "{ client: r.client, status: r.status,", "{ client: r.client, status: r.note,"], ["a request that does not say it changed", told, "requests.ts", "  tellRequest(ctx, r);\n}", "  if (action === \"create\") tellRequest(ctx, r);\n}"],
    ["an account that stays", forgotten, "core.ts", 'tell("member", person)', "void 0"], ["what arrives is not told", arrives, "transfer-store.ts", "      tellEverything(store, now);\n", ""], ["what is no longer there stays", arrives, "deliver.ts", 'if (messages.some((m) => m.topic === "start"))', "if (false)"],
  ]) test(`noticed: ${name}`, async () => { const w = await open([change]); await assert.rejects(() => scene(w), { code: "ERR_ASSERTION" }); });
});
