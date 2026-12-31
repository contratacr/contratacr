// Run: node --test tests/pro-core/eliminar.test.mjs
// An account that is deleted (src/lib/account-deletion/negocio.ts): its business with its files, the teams where it works or worked, and what it asked of others. What cannot
// be known stops the deletion, which is tried again. The real objects and the real index; no network, no accounts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after } from "node:test";
import { comparator, uid } from "./_comparador.mjs";
import { functions, states } from "./_solicitudes.mjs";
import { breakable, make, rows, unmake } from "./_indice.mjs";
import { part } from "./_partes.mjs";
import { site } from "./_sitio.mjs";

const c = await comparator({ functions, states, index: true }); await make(c.w.datos); const all = site(c), { files } = all, env = globalThis[Symbol.for("__cloudflare-context__")].env, d1 = breakable(c.w.datos), silent = new Set(), called = [];
/** Files without their job: those of a business that stayed do not travel (PASE=1). */
const raw = new Set();
after(async () => { for (const id of raw) await c.w.of(id).refused("sqlOf", "delete from files"); delete process.env.PRO_NEGOCIO_DO; await c.stop(); await c.db.close(); });
env.DATOS_D1 = d1.db; env.NEGOCIO = { idFromName: (n) => n, get: (n) => Object.fromEntries(["filesOf", "accountDeleted"].map((m) => [m, async (a) => { called.push([m, n]); if (silent.has(n)) throw new Error("cut"); return c.w.of(n)[m](a); }])) };
const load = async (changes = []) => (await all.load('export { olvidarNegocioPro } from "./src/lib/account-deletion/negocio";', { changes })).olvidarNegocioPro, mode = (v) => { if (v) process.env.PRO_NEGOCIO_DO = v; else delete process.env.PRO_NEGOCIO_DO; };
const ok = async (owner, person, command, args) => { const r = await c.w.of(owner).ask(c.call(person, owner, command, args)); assert.equal(r.ok, true, `${command}: ${r.message}`); return r.value; }; let codes = 0;
const joins = async (owner, person) => { const codeHash = String(++codes).padStart(64, "e"); await ok(owner, owner, "team.invite", { email: c.people.get(person).email, role: "member", codeHash, locale: "es" }); return (await ok(owner, person, "team.accept", { codeHash })).member; };
const has = async (owner, person) => JSON.stringify(await c.w.of(owner).sqlOf("select person from members where person = ? union all select client from requests where client = ?", person, person)) !== "[]";
/** Somebody with a business and its file; a team where they work, one that they left, and one of which they asked something. Somebody else is in all of them. */
async function scene() {
  const [person, works, left, asked, other] = [await c.business({ name: "Persona", email: `p${uid()}@example.test` }), await c.business(), await c.business(), await c.business(), await c.account({ name: "Otra", email: `o${uid()}@example.test` })];
  await joins(works, person); await joins(works, other); await joins(person, other); const m = await joins(left, person); await ok(left, left, "team.remove", { memberId: m.id, revision: m.revision });
  for (const [owner, who] of [[asked, person], [asked, other], [person, other]]) { const s = await c.w.of(owner).ask(c.call(owner, owner, "appointments.save_preferences", { enabled: true, revision: 0 })); void s; const call = c.call(who, owner, "bookings.create", { id: uid(), service: "Limpieza", durationMinutes: 60, locationKind: "agree", locationText: "", note: "", start: null, preferredDay: null, preference: "" }); call.session.hours = null; const r = await c.w.of(owner).ask(call); assert.equal(r.ok, true, r.message); }
  files.clear(); for (const [entity, key] of [["job", `${person}/a.pdf`], ["lead", `${person}/x/b`], ["request", `${person}/y/c`]]) { files.set(key, new Uint8Array([1])); raw.add(person); await c.w.of(person).sqlOf("insert into files(id, entity, entity_id, name, mime, size, sha256, object_key, created_at) values(?, ?, 'x', 'n', 'm', 1, ?, ?, 1)", uid(), entity, "a".repeat(64), key); }
  const at = (text, ...v) => c.w.of(person).sqlOf(text, ...v), [shop, bill, receipt] = [uid(), uid(), uid()], bytes = `${person}/${receipt}.pdf`; files.set(bytes, new Uint8Array([1]));
  await at("insert into suppliers(id, name, identification, email, phone) values(?, 'n', '', '', '')", shop); await at("insert into expenses(id, supplier_id, supplier_name, day, concept, amount_cents, created_at) values(?, ?, 'n', '2026-01-01', 'x', 1, 1)", bill, shop); await at("insert into expense_receipts(id, expense_id, object_key, name, mime, size, sha256, created_at) values(?, ?, ?, 'n', 'application/pdf', 1, ?, 1)", receipt, bill, bytes, "a".repeat(64));
  files.set(`${works}/a.pdf`, new Uint8Array([1])); called.length = 0; return { person, works, left, asked, other };
}
async function goes(forget) {
  mode("todos"); const { person, works, left, asked, other } = await scene(), again = await forget(all.db, person);
  assert.deepEqual((await c.w.of(person).left()).tables, []); assert.deepEqual([...files.keys()], [`${works}/a.pdf`]); for (const o of [works, left, asked]) assert.equal(await has(o, person), false, o); assert.equal(await has(works, other), true); assert.equal(await has(asked, other), true);
  assert.deepEqual(await rows(c.w.datos, "select 1 from pro_index where person = ? and live = 1", person), []); assert.deepEqual(await rows(c.w.datos, "select 1 from pro_index where owner = ?", person), []); assert.deepEqual(await rows(c.w.datos, "select 1 from pro_tasks where key = ?", person), []);
  assert.equal((await rows(c.w.datos, "select 1 from pro_index where person = ? and live = 1", other)).length, 2, "of the other one, what is not of the business that went"); assert.equal((await c.w.of(person).ask(c.call(person, person, "team.read"))).ok, false, "it does not open again");
  await again(); await again();
}
async function waits(forget) {
  mode("todos"); const { person, works, asked } = await scene();
  d1.state.down = true; try { await assert.rejects(forget(all.db, person), /not known/); } finally { d1.state.down = false; } assert.deepEqual(called, [], "nothing goes by halves before it is known where"); assert.equal(files.size, 5);
  await unmake(c.w.datos); try { await assert.rejects(forget(all.db, person), /not known/); mode("pase"); called.length = 0; const only = await c.business(); await forget(all.db, only); assert.deepEqual(called, [["filesOf", only], ["accountDeleted", only]]); mode("todos"); } finally { await make(c.w.datos); }
  for (const o of [person, works, asked]) await c.w.of(o).retell({ owner: o }); silent.add(works); try { await assert.rejects(forget(all.db, person), /cut/); } finally { silent.clear(); } assert.equal(await has(works, person), true); assert.ok((await rows(c.w.datos, "select 1 from pro_index where person = ? and owner = ?", person, works)).length, "it is still known where");
  await forget(all.db, person); assert.equal(await has(works, person), false); assert.equal(await has(asked, person), false);
}
async function off(forget) { mode(null); const { person, works } = await scene(); d1.state.asked = 0; await (await forget(all.db, person))(); assert.deepEqual(called, []); assert.equal(d1.state.asked, 0); assert.equal(files.size, 5); assert.equal(await has(works, person), true); }

part("scenes", () => {
  test("its business, its files, its teams and what it asked for", async () => goes(await load())); test("what does not answer stops it, and it is tried again", async () => waits(await load())); test("off, nothing", async () => off(await load()));
  test("the deletion calls it before the account goes, and after it again", () => { const s = readFileSync("src/lib/account-deletion/process.ts", "utf8"), at = s.indexOf("await olvidarNegocioPro(db, request.user_id)] : [];"); assert.ok(at > 0 && at < s.indexOf("await forgetAccount(")); assert.ok(s.indexOf("for (const olvidar of otraVez) await olvidar();") > s.indexOf('rpc("finalize_account_deletion"')); });
});
part("mistakes", () => {
  const f = "account-deletion/negocio.ts";
  for (const [what, scene_, ...change] of [
    ["the ones where it is not any more", goes, "core/where-today.ts", '"select distinct owner from pro_index where person = ?1"', '"select distinct owner from pro_index where person = ?1 and live = 1"'], ["its files stay", goes, f, "const keys = files.filter(", "const keys = [].filter("], ["its business stays", goes, f, "await own.accountDeleted({ owner: person, person });", ""],
    ["it is not known, and it goes on", waits, f, 'found === "lost" || ', ""], ["without the tables it goes on", waits, f, "coreOn())) throw", "false)) throw"], ["what does not answer is forgotten", waits, f, ".accountDeleted({ owner, person });\n    await", ".accountDeleted({ owner, person }).catch(() => {});\n    await"], ["off, it calls", off, f, "if (!coreThere())", "if (false)"],
  ]) test(`noticed: ${what}`, async () => { const s = await load([change]); try { await assert.rejects(scene_(s), (e) => e.code === "ERR_ASSERTION" || /not known/.test(e.message)); } finally { silent.clear(); d1.state.down = false; } });
});
