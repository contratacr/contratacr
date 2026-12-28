// Run: node --test tests/pro-core/equipo.test.mjs
// The team of a business in its Durable Object, against the functions of the database (docs/infra/negocio-en-objetos.md): the same sequences to the two.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test, { after } from "node:test";
import { part } from "./_partes.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { functions, states } from "./_equipo.mjs";

const c = await comparator({ functions, states });
after(async () => { await c.stop(); await c.db.close(); });
const code = (n) => createHash("sha256").update(`${n}`).digest("hex");
let codes = 0;
/** Somebody of the team, through the invitation, as it happens. */
async function join(k, owner, role, patch = {}) {
  const person = patch.id ?? await k.account({ name: `Persona ${role}`, email: `p${++codes}@example.test`, ...patch }), codeHash = code(`c${++codes}`);
  await k.step(owner, owner, "team.invite", { email: k.people.get(person).email, role, codeHash, locale: "es" });
  const { member } = await k.step(person, owner, "team.accept", { codeHash });
  return { person, member };
}

/** The life of a team, with everything repeated and with every refusal. The mutants below run it too. */
async function life(k) {
  const owner = await k.business(), ana = await k.account({ name: "Ana Prueba", email: "ana@example.test" }), beto = await k.account({ name: "Beto Prueba", email: "beto@example.test" });
  await k.step(owner, owner, "team.read");
  const h = [1, 2, 3, 4, 5].map((n) => code(`${owner}${n}`)), invite = { email: "ana@example.test", role: "manager", codeHash: h[0], locale: "es" }, key = uid();
  const { invite: first } = await k.twice(owner, owner, "team.invite", invite, key);
  assert.equal(await k.step(owner, owner, "team.invite", { ...invite, role: "admin" }, key), "22023", "the key of another change");
  assert.equal(await k.step(owner, owner, "team.invite", invite), "23505", "the same code twice");
  for (const bad of [{ email: "Ana@example.test" }, { email: "sin-arroba" }, { role: "owner" }, { codeHash: "x" }, { locale: "fr" }, { extra: 1 }]) assert.equal(await k.step(owner, owner, "team.invite", { ...invite, codeHash: h[4], ...bad }), "22023");
  await k.step(owner, owner, "team.invite", { ...invite, email: "beto@example.test", role: "member", codeHash: h[1], locale: "en" });
  assert.equal(await k.step(beto, owner, "team.accept", { codeHash: h[0] }), "42501", "the code of somebody else");
  assert.equal(await k.step(ana, owner, "team.accept", { codeHash: h[4] }), "P0002");
  const { member } = await k.twice(ana, owner, "team.accept", { codeHash: h[0] });
  assert.equal(await k.step(ana, owner, "team.accept", { codeHash: h[0] }), "P0002", "a code opens once");
  assert.equal(await k.step(owner, owner, "team.cancel_invite", { inviteId: first.id, revision: 2 }), "40001");
  assert.equal(await k.step(ana, owner, "team.read"), "42501", "only whoever administers");
  assert.equal(await k.step(ana, owner, "team.set_role", { memberId: member.id, revision: 1, role: "admin" }), "42501", "nobody promotes themselves");
  assert.equal(await k.step(owner, owner, "team.set_role", { memberId: member.id, revision: 9, role: "admin" }), "40001");
  assert.equal(await k.step(owner, owner, "team.set_role", { memberId: uid(), revision: 1, role: "admin" }), "P0002");
  await k.twice(owner, owner, "team.set_role", { memberId: member.id, revision: 1, role: "admin" });
  await k.step(ana, owner, "team.read"); await k.step(ana, owner, "team.workspace"); await k.step(owner, owner, "team.workspace"); await k.step(beto, owner, "team.workspace");
  // Ana administers now: what she does there is written down with her name.
  const { member: b } = await k.step(beto, owner, "team.accept", { codeHash: h[1] });
  await k.twice(ana, owner, "team.set_role", { memberId: b.id, revision: 1, role: "read_only" });
  assert.equal(await k.step(ana, owner, "team.leave", { memberId: b.id, revision: 2 }), "P0002", "nobody leaves for somebody else");
  // Whoever is taken out also loses the invitation that was waiting.
  await k.step(ana, owner, "team.invite", { email: "beto@example.test", role: "admin", codeHash: h[2], locale: "es" });
  await k.twice(ana, owner, "team.remove", { memberId: b.id, revision: 2 });
  assert.equal(await k.step(beto, owner, "team.accept", { codeHash: h[2] }), "P0002");
  assert.equal(await k.step(owner, owner, "team.set_role", { memberId: b.id, revision: 3, role: "member" }), "22023", "no role for whoever is not here");
  await k.step(owner, owner, "team.invite", { email: "beto@example.test", role: "member", codeHash: h[3], locale: "es" });
  await k.step(beto, owner, "team.accept", { codeHash: h[3] });
  await k.twice(beto, owner, "team.leave", { memberId: b.id, revision: 4 });
  await k.step(owner, owner, "team.read"); await k.step(ana, owner, "team.read");
  for (const command of ["team.read", "roles.read", "permissions.read"]) assert.equal(await k.step(beto, owner, command), "42501", "whoever left sees nothing");
}
async function fine(k) {
  const owner = await k.business(), { person: ana, member } = await join(k, owner, "manager"), roleId = uid(), save = { roleId, revision: 0, name: " Ventas ", baseRole: "manager", capabilities: ["sales.write", "read", "lead.write"] };
  await k.twice(owner, owner, "roles.save", save);
  for (const [bad, error] of [[{ revision: 7 }, "40001"], [{ roleId: uid(), capabilities: ["team.manage", "read"], name: "Otro" }, "22023"], [{ roleId: uid(), capabilities: ["sales.write"], name: "Otro" }, "22023"], [{ roleId: uid(), capabilities: ["read", "read"], name: "Otro" }, "22023"], [{ roleId: uid(), name: "VENTAS" }, "23505"], [{ roleId: uid(), name: "" }, "22023"], [{ roleId: uid(), name: "x".repeat(41) }, "22023"], [{ roleId: uid(), baseRole: "owner" }, "22023"]])
    assert.equal(await k.step(owner, owner, "roles.save", { ...save, ...bad }), error, JSON.stringify(bad));
  assert.equal(await k.step(ana, owner, "roles.save", { ...save, roleId: uid(), name: "Mío" }), "42501");
  await k.twice(owner, owner, "roles.assign", { memberId: member.id, roleId });
  assert.equal(await k.step(owner, owner, "roles.archive", { roleId, revision: 1 }), "40001", "somebody has it");
  await k.step(ana, owner, "team.workspace"); await k.step(ana, owner, "roles.read");
  assert.equal(await k.step(owner, owner, "roles.assign", { memberId: uid(), roleId }), "P0002");
  assert.equal(await k.step(owner, owner, "roles.assign", { memberId: member.id, roleId: uid() }), "40001");
  const denies = { manager: { sales: ["edit", "edit"], work: ["delete"], lead: [] }, [`custom:${roleId}`]: { sales: ["export"] } };
  await k.twice(owner, owner, "permissions.save", { denies, revision: 0 });
  for (const [bad, error] of [[{ denies, revision: 0 }, "40001"], [{ denies: { admin: { sales: ["edit"] } }, revision: 1 }, "22023"], [{ denies: { member: { otro: ["edit"] } }, revision: 1 }, "22023"], [{ denies: { member: { sales: ["todo"] } }, revision: 1 }, "22023"], [{ denies: { member: { work: ["view"] } }, revision: 1 }, "22023"], [{ denies: [], revision: 1 }, "22023"]])
    assert.equal(await k.step(owner, owner, "permissions.save", bad), error, JSON.stringify(bad));
  await k.step(ana, owner, "team.workspace"); await k.step(ana, owner, "permissions.read"); await k.step(owner, owner, "permissions.read");
  for (const [method, path] of [["POST", "/api/pro/request-quotes"], ["GET", "/api/pro/invoice-print"], ["GET", "/api/pro/contract-print"], ["DELETE", "/api/pro/work-tasks"], ["POST", "/api/pro/invoice-drafts"], ["POST", "/api/pro/lead-center"], ["GET", "/otra"]]) await k.step(ana, owner, "team.authorize", { method, path });
  await k.step(owner, owner, "roles.assign", { memberId: member.id, roleId: null });
  await k.step(ana, owner, "team.workspace");
  await k.twice(owner, owner, "roles.archive", { roleId, revision: 1 }); await k.step(owner, owner, "roles.restore", { roleId, revision: 2 });
  assert.equal(await k.step(owner, owner, "roles.restore", { roleId, revision: 3 }), "40001");
  assert.equal(await k.step(owner, owner, "roles.archive", { roleId: uid(), revision: 0 }), "P0002");
  await k.step(owner, owner, "roles.read");
}

/** Whoever joined with one email and has another one in their account now: taken out, no invitation from before lets them in, whichever address it was for. */
async function elsewhere(k) {
  const owner = await k.business(), { person, member } = await join(k, owner, "manager"), of = k.w.of(owner), now = "nuevo@example.test", unseen = "otro@example.test", h = [1, 2, 3].map((n) => code(`${owner}e${n}`));
  await k.account({ id: person, email: now }); await k.step(person, owner, "team.workspace");
  await k.step(owner, owner, "team.invite", { email: now, role: "admin", codeHash: h[0], locale: "es" }); await k.step(owner, owner, "team.invite", { email: unseen, role: "admin", codeHash: h[1], locale: "es" });
  await k.step(owner, owner, "team.remove", { memberId: member.id, revision: 1 }); assert.equal(await k.step(person, owner, "team.accept", { codeHash: h[0] }), "P0002", "the one for the email of their account");
  // An address that the business never saw them with: the database cannot tell, and lets them in; the object remembers that it is from before they were taken out.
  await k.account({ id: person, email: unseen }); assert.equal((await of.ask(k.call(person, owner, "team.accept", { codeHash: h[1] }))).code, "P0002"); assert.equal((await of.ask(k.call(person, owner, "team.read"))).code, "42501"); assert.equal((await of.ask(k.call(person, owner, "leads.list"))).code, "42501");
  // Somebody else may still use it, and they too, if they are invited again.
  assert.equal((await of.sqlOf("select status from invites where code_hash = ?", h[1]))[0].status, "pending");
  await k.step(owner, owner, "team.invite", { email: unseen, role: "read_only", codeHash: h[2], locale: "es" }); assert.equal((await k.step(person, owner, "team.accept", { codeHash: h[2] })).member.role, "read_only");
}

part("scenes", () => {
test("somebody taken out whose account has another email: no way in", () => elsewhere(c));
test("the life of a team: the same answers, the same errors and the same rows as the database", () => life(c));
test("custom roles and permissions by module, the same", () => fine(c));
test("an invitation that expired, and the fifty that may wait", async () => {
  const owner = await c.business(), codeHash = code("vence"), person = await c.account({ name: "Tarde", email: "tarde@example.test" });
  await c.step(owner, owner, "team.invite", { email: "tarde@example.test", role: "member", codeHash, locale: "es" });
  await c.q("update pro_company_invites set expires_at=now()-interval '1 minute' where owner_id=$1", [owner]); await c.w.of(owner).sqlOf("update invites set expires_at = ?", Date.now() - 60_000);
  assert.equal(await c.step(person, owner, "team.accept", { codeHash }), "P0002"); await c.step(owner, owner, "team.read");
  const later = Date.now() + 3_600_000;
  await c.q("insert into pro_company_invites(owner_id,id,email,role,token_sha256,expires_at,draft_subject,draft_body) select $1,('00000000-0000-4000-9000-'||lpad(n::text,12,'0'))::uuid,'n'||n||'@example.test','member',lpad(to_hex(n),64,'a'),to_timestamp($2::float8/1000),'x','x' from generate_series(1,49) n", [owner, later]);
  await c.w.of(owner).sqlOf("with recursive s(n) as (select 1 union all select n + 1 from s where n < 49) insert into invites(id, email, role, code_hash, expires_at, created_at, subject, body) select printf('00000000-0000-4000-9000-%012d', n), printf('n%d@example.test', n), 'member', substr(replace(hex(zeroblob(32)), '0', 'a'), 1, 64 - length(printf('%x', n))) || printf('%x', n), ?, 1, 'x', 'x' from s", later);
  await c.step(owner, owner, "team.invite", { email: "n0@example.test", role: "member", codeHash: code("n0"), locale: "es" });
  assert.equal(await c.step(owner, owner, "team.invite", { email: "n50@example.test", role: "member", codeHash: code("n50"), locale: "es" }), "54000");
});
});

// Mistakes put there on purpose: if the comparator does not notice one, it proves nothing.
const MISTAKES = [
  ["a manager may administer the team", life, ["permissions.ts", `c !== "settings.write" && c !== "team.manage"`, `c !== "settings.write"`]],
  ["whoever was taken out still enters", life, ["permissions.ts", "where m.person = ? and m.active = 1", "where m.person = ?"]],
  ["the revision is not looked at", life, ["team.ts", "m.revision === wanted ? m", "m.revision >= 0 ? m"]],
  ["the same change is done twice", life, ["core.ts", "if (before) {", "if (before && before.hash !== hash) {"]],
  ["the key of another change is taken", life, ["core.ts", `if (before.hash !== hash) refuse("22023", "Action id reused");`, ""]],
  ["the email of the invitation is not looked at", life, ["team.ts", `if (!person.email || btrim(person.email).toLowerCase() !== i.email)`, "if (!person.email)"]],
  ["the invitation lasts another time", life, ["team.ts", "72 * 3_600_000", "48 * 3_600_000"]],
  ["whoever leaves keeps the waiting invitation", life, ["team.ts", "if (!change.active) for", "if (false) for"]],
  ["the invitation for the other email of whoever leaves still waits", elsewhere, ["team.ts", "m.email.trim().toLowerCase(), m.account_email)", "m.email.trim().toLowerCase(), \"\")"]],
  ["an invitation from before lets them in", elsewhere, ["team.ts", "if (before && !before.active && ", "if (false && "]],
  ["what a member did is not written down", life, ["core.ts", "note?.();", ""]],
  ["a custom role gives more than it says", fine, ["permissions.ts", "(!custom || custom.includes(c))", "true"]],
  ["what was denied by module is not looked at", fine, ["permissions.ts", "who.denied[area]?.includes(action)", "false"]],
  ["exporting counts as looking", fine, ["permissions.ts", `? "export" : "view"`, `? "view" : "view"`]],
];
part("mistakes", () => { for (const [what, scene, change] of MISTAKES) test(`noticed: ${what}`, async () => {
  const k = await comparator({ functions, states, db: c.db, changes: [change] });
  try { await assert.rejects(scene(k), /another answer|other rows|Expected values/); } finally { await k.stop(); }
}); });
