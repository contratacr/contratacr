// Run: node --test tests/pro-core/permisos.test.mjs
// Who may do what in a business, decided inside its object (docs/infra/negocio-en-objetos.md): the whole matrix against pro_team_route_authorize, and every
// command asked by everybody who must not. A command that is added later is asked here without writing anything.
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test, { after } from "node:test";
import { commandRoutes, comparator, uid } from "./_comparador.mjs";
import { functions, states } from "./_equipo.mjs";

const c = await comparator({ functions, states }), routes = await commandRoutes();
after(async () => { await c.stop(); await c.db.close(); });
/** A member put there on both sides at once. */
async function member(owner, role, { active = true, ...patch } = {}) {
  const email = `${role}${uid().slice(-6)}@example.test`, person = await c.account({ name: "Persona del equipo", email, ...patch }), id = uid();
  await c.q("insert into pro_company_members(owner_id,id,member_user_id,member_name,member_email,role,active) values($1,$2,$3,'Persona del equipo','x@example.test',$4,$5)", [owner, id, person, role, active]);
  await c.w.of(owner).sqlOf("insert into members(id, person, name, email, account_email, role, active, created_at, updated_at) values(?, ?, 'Persona del equipo', 'x@example.test', ?, ?, ?, 1, 1)", id, person, email, role, active ? 1 : 0);
  return { person, id };
}
const paths = (function walk(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name === "route.ts" ? [dir.slice("src/app".length)] : [])); })("src/app/api/pro");
const INVENTED = ["/api/pro", "/api/pro/", "/api/pro/no-existe", "/api/pro/pay", "/api/pro/payx", "/api/pro/menu", "/api/pro/menu-items", "/api/pro/inventory", "/api/pro/inventory-x", "/api/pro/listings", "/api/pro/prices", "/api/pro/stock-alerts", "/api/pro/auto-finance", "/api/pro/test-drives", "/api/pro/property-visits", "/api/pro/ai", "/api/pro/workspace/x", "/api/pro/team", "/api/pro/team-x", "/api/pro/Lead-center", "/api/pro/lead-center/csv", "/api/pro//lead-center"];
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "post"];

test("every route of today, with every method and every kind of person: the same verdict as the database", async (t) => {
  const owner = await c.business();
  assert.equal((await c.w.of(owner).ask(c.call(owner, owner, "team.read"))).ok, true);
  const roleId = uid(), who = { stranger: await c.account({ name: "Otra persona" }), owner, out: (await member(owner, "admin", { active: false })).person, closed: (await member(owner, "admin", { disabled: true })).person };
  for (const role of ["admin", "manager", "member", "read_only"]) who[role] = (await member(owner, role)).person;
  const narrow = await member(owner, "manager"), wide = await member(owner, "read_only"); Object.assign(who, { narrow: narrow.person, wide: wide.person });
  await c.step(owner, owner, "roles.save", { roleId, revision: 0, name: "Ventas", baseRole: "manager", capabilities: ["read", "sales.write", "inventory.write"] });
  for (const m of [narrow, wide]) await c.step(owner, owner, "roles.assign", { memberId: m.id, roleId });
  await c.step(owner, owner, "permissions.save", { revision: 0, denies: { member: { lead: ["edit", "view"], menu: ["delete"] }, manager: { finance: ["export", "edit"], work: ["delete"] }, [`custom:${roleId}`]: { sales: ["view"], company: ["export"] } } });
  const cases = [...paths, ...INVENTED].flatMap((path) => METHODS.map((method) => ({ method, path }))); assert.ok(paths.length > 200);
  async function matrix(label) {
    for (const [name, person] of Object.entries(who)) {
      const theirs = (await c.q("select pro_team_route_authorize($1,$2,x->>'method',x->>'path') v from jsonb_array_elements($3::jsonb) with ordinality t(x,n) order by n", [person, owner, JSON.stringify(cases)])).map((r) => r.v);
      const ours = await c.w.of(owner).many(cases.map((args) => c.call(person, owner, "team.authorize", args)));
      for (const [i, a] of ours.entries()) assert.deepEqual(a.value, theirs[i], `${label} ${name} ${cases[i].method} ${cases[i].path}`);
    }
    t.diagnostic(`${label}: ${cases.length * Object.keys(who).length} verdicts`);
  }
  await matrix("no edition");
  const notes = await c.q("select count(*)::int n from pro_company_team_activity where owner_id=$1", [owner]); assert.equal((await c.w.of(owner).sqlOf("select count(*) n from activity"))[0].n, notes[0].n);
  // With an edition, one module off and one lent.
  await c.q("insert into pro_workspace_editions(owner_id,edition,tier) values($1,'restaurantes','basico')", [owner]); await c.q("insert into pro_workspace_modules(owner_id,module,enabled,source) values($1,'menu',false,'owner'),($1,'inventory',true,'admin'),($1,'listings',true,'owner')", [owner]);
  await c.w.of(owner).sqlOf("insert into meta(key, value) values('edition', 'restaurantes'), ('tier', 'basico')"); await c.w.of(owner).sqlOf("insert into modules(module, enabled, source, updated_at) values('menu', 0, 'owner', 1), ('inventory', 1, 'admin', 1), ('listings', 1, 'owner', 1)");
  await matrix("restaurants");
});

test("whoever must not, cannot: every command, by everybody else, and nothing is written", async () => {
  const owner = await c.business(), other = await c.business(), of = c.w.of(owner);
  await of.ask(c.call(owner, owner, "team.read")); await c.w.of(other).ask(c.call(other, other, "team.read"));
  const reader = await member(owner, "read_only"), out = await member(owner, "admin", { active: false }), closed = await member(owner, "admin", { disabled: true }), admin = await member(owner, "admin"), stranger = await c.account();
  const everything = async () => JSON.stringify(await of.tables(Object.fromEntries((await of.left()).tables.map((t) => [t, [`select * from ${t}`]])))), before = await everything();
  const good = (person, command) => c.call(person, owner, command), change = (call, f) => { const copy = structuredClone(call); f(copy); return copy; };
  const intruders = {
    "another business": (k) => good(other, k), stranger: (k) => good(stranger, k), "taken out": (k) => good(out.person, k), "closed account": (k) => good(closed.person, k),
    "a business that is not of this object": (k) => c.call(other, other, k), "deleted owner": (k) => change(good(admin.person, k), (x) => { x.session.owner = null; }),
    "suspended owner": (k) => change(good(owner, k), (x) => { x.session.owner.disabled = x.session.person.disabled = true; }), "banned owner, asked by the team": (k) => change(good(admin.person, k), (x) => { x.session.owner.banned = true; }),
    "Pro that ended": (k) => change(good(owner, k), (x) => { x.session.owner.grant.expires_at = new Date(Date.now() - 1000).toISOString(); }),
    "an old session": (k) => change(good(owner, k), (x) => { x.session.readAt -= 61_000; }), "a session from later": (k) => change(good(owner, k), (x) => { x.session.readAt += 90_000; }),
    "the owner of another in the session": (k) => change(good(other, k), (x) => { x.session.owner = c.call(other, other, k).session.owner; }),
    "a session with a piece missing": (k) => change(good(owner, k), (x) => { delete x.session.owner.banned; }), "no session": (k) => change(good(owner, k), (x) => { x.session = null; }),
  };
  for (const [command, route] of Object.entries(routes)) for (const [name, ask] of Object.entries(intruders)) {
    const asked = ask(command); if (command === "team.authorize") asked.args = { method: "POST", path: "/api/pro/lead-center" }; if (command === "team.may") asked.args = { capability: "read", path: "/api/lugar/fotos" }; if (["crewtalk.inbox", "file_mentions.inbox"].includes(command)) asked.args = { status: "all" }; if (["crew.action", "crewtalk.marked"].includes(command)) asked.args = { actionId: uid() };
    const a = await of.ask(asked), where = `${command} by ${name}`;
    if (route === "question" && a.ok) assert.ok(a.value === null || a.value.allowed === false || a.value.items?.length === 0, where);
    // What a public profile shows anybody sees, and whoever has a link answers it; without a link that opens something, nothing is written (below). Whoever asks a business for something needs only their account, and has nothing here.
    else if (route === "public" || route === "link") assert.ok(a.ok || a.code === "42501" || a.code === "22023", where);
    else if (route === "client" && !["closed account", "deleted owner", "suspended owner", "an old session", "a session from later", "no session", "the owner of another in the session", "a session with a piece missing", "a business that is not of this object"].includes(name)) assert.ok(a.ok ? a.value.items?.length === 0 : ["42501", "22023", "P0002"].includes(a.code), `${where}: ${JSON.stringify(a)}`);
    // To join, or to leave, the account is enough: with nothing to join or leave, it is not there; without the right data, it is not valid.
    else assert.ok(!a.ok && (a.code === "42501" || (route === "person" && a.code === "22023")), `${where}: ${JSON.stringify(a)}`);
  }
  // By role: what the route of the command does not allow, no command does.
  for (const [command, route] of Object.entries(routes)) if (Array.isArray(route)) {
    const [{ v }] = await c.q("select pro_team_route_authorize($1,$2,$3,$4) v", [reader.person, owner, ...route]), a = await of.ask(good(reader.person, command));
    if (!v.allowed) assert.equal(a.code, "42501", `${command} by a reader`);
  }
  assert.equal((await of.ask({ ...good(owner, "team.read"), command: "constructor" })).code, "22023"); assert.equal((await of.ask({ ...good(owner, "team.invite"), id: "x" })).code, "22023");
  assert.equal(await everything(), before);
});

test("taken out, suspended or deleted: the next request finds the door closed, and a key already used does not open it", async () => {
  const owner = await c.business(), of = c.w.of(owner); await of.ask(c.call(owner, owner, "team.read"));
  const m = await member(owner, "admin"), key = uid(), save = c.call(m.person, owner, "permissions.save", { denies: {}, revision: 0 }, key);
  assert.equal((await of.ask(save)).ok, true); assert.equal((await of.ask(save)).repeated, true);
  assert.equal((await of.ask({ ...save, session: { ...save.session, person: { ...save.session.person, disabled: true } } })).code, "42501");
  // The removal and the request of the one who is being taken out, at once: whichever goes first, after the removal nothing passes.
  const [, ...rest] = await Promise.all([of.ask(c.call(owner, owner, "team.remove", { memberId: m.id, revision: 1 })), ...Array.from({ length: 5 }, () => of.ask(c.call(m.person, owner, "roles.read")))]);
  assert.ok(rest.every((a) => a.ok || a.code === "42501")); assert.equal((await of.ask(save)).code, "42501"); assert.equal((await of.ask(c.call(m.person, owner, "roles.read"))).code, "42501");
  const n = await member(owner, "admin"); assert.equal((await of.ask(c.call(n.person, owner, "roles.read"))).ok, true);
  await of.accountDeleted({ owner, person: n.person });
  assert.equal((await of.ask(c.call(n.person, owner, "roles.read"))).code, "42501"); assert.deepEqual(await of.sqlOf("select 1 from members where person = ?", n.person), []);
});
