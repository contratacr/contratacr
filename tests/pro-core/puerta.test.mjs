// Run: node --test tests/pro-core/puerta.test.mjs
// The gate of /api/pro and the routes of the team, whole: the real middleware, the real session and the real SQL, with the switch off and with it on
// (docs/infra/negocio-en-objetos.md, sections 6 and 7). No network, no accounts.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test, { after } from "node:test";
import { network, proBundle, proRoutes, serve } from "../direct-chat/_pro-permiso.mjs";
import { comparator, uid, wording } from "./_comparador.mjs";
import { functions, states } from "./_equipo.mjs";
import { part } from "./_partes.mjs";
import { on } from "./_sitio.mjs";
import { ROUTES } from "./_trabajos.mjs";

const c = await comparator({ functions, states }); await c.db.exec(ROUTES);
after(async () => { on(false); await c.stop(); await c.db.close(); });
const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } }), asked = [], down = { object: false };
/** The part of PostgREST that these routes use. */
async function rest(path, url, init) {
  try {
    if (path.startsWith("rpc/")) {
      const fn = path.slice(4), args = JSON.parse(init.body ?? "{}"), k = Object.keys(args); asked.push(fn);
      return json((await c.q(`select public.${fn}(${k.map((a, i) => `${a}=>$${i + 1}`)}) j`, k.map((a) => (args[a] && typeof args[a] === "object" ? JSON.stringify(args[a]) : args[a]))))[0].j);
    }
    asked.push(path); const where = [], values = [], limit = Number(url.searchParams.get("limit")) || 0;
    for (const [key, v] of url.searchParams) if (!["select", "limit", "order"].includes(key)) { const all = v.startsWith("in.(") ? v.slice(4, -1).split(",").map((x) => x.replace(/"/g, "")) : [v.replace(/^eq\./, "")]; values.push(all); where.push(`${key}::text = any($${values.length})`); }
    const rows = await c.q(`select ${url.searchParams.get("select") ?? "*"} from public.${path}${where.length ? ` where ${where.join(" and ")}` : ""}${limit ? ` limit ${limit}` : ""}`, values);
    return new Headers(init.headers).get("accept")?.includes("pgrst.object") ? (rows.length === 1 ? json(rows[0]) : json({ code: "PGRST116", details: `Results contain ${rows.length} rows`, message: "none" }, 406)) : json(rows);
  } catch (e) { return json({ code: e.code ?? "XX000", message: String(e.message) }, e.code === "PT409" ? 409 : 400); }
}
const net = await network({ rest, roleOf: async (id) => c.people.get(id)?.role }), theirs = globalThis.fetch;
// Each account has its own e-mail, and it is confirmed.
globalThis.fetch = async (input, init) => { const r = await theirs(input, init); if (!r.ok || !String(input.url ?? input).endsWith("/auth/v1/user")) return r; const user = await r.json(); return json({ ...user, email: c.people.get(user.id)?.email ?? user.email, email_confirmed_at: "2026-01-01T00:00:00Z" }); };
globalThis[Symbol.for("__cloudflare-context__")] = { env: { NEGOCIO: { idFromName: (n) => n, get: (n) => ({ ask: async (call) => { asked.push(`object:${call.command}`); if (down.object) throw new Error("cut"); return c.w.of(n).ask(JSON.parse(JSON.stringify(call))); } }) } } };

const TEAM = ["team-roles", "team-roles/custom", "team-roles/modules"], load = async (change) => (await proBundle([...TEAM, "catalog", "work-tasks"], change)).load({ PRO_ACCESS: "all", PRO_PERMISSION_ONE_QUESTION: "0", PRO_PERMISSION_GATE: "0" });
const hash = (code) => createHash("sha256").update(code).digest("hex"), totp = [{ factor_type: "totp", status: "verified" }];
/** One request as the site serves it. `handler` null: only what the gate left for the route. */
async function ask(app, person, route, { ws, method = "GET", query = "", body, handler = true, mfa = false } = {}) {
  if (person && !net.people.has(person)) net.people.set(person, { factors: mfa ? totp : undefined }); asked.length = 0;
  const r = await serve(app, { path: `/api/pro/${route}${query}`, method, body, cookies: net.cookies(person && await net.token(person, { mfa }), ws) }, async (req) => (handler ? app.routes[route][method](req) : Object.fromEntries(["owner", "member", "role"].map((k) => [k, req.headers.get(`x-pro-workspace-${k}`)]))));
  return { status: r.status ?? 200, by: r.by, body: typeof r.body === "string" ? (() => { try { return JSON.parse(r.body); } catch { return r.body; } })() : r.value, asked: [...asked] };
}
/** Who did it and which changes leave a note are wanted differences (docs/infra/negocio-en-objetos.md, section 4). */
const clean = (owner, names) => { const seen = new Map(names.map(([n, id]) => [id, n])); return (v) => JSON.parse(JSON.stringify(v ?? null, (k, x) => (typeof x === "string" && k === "body" ? wording(x) : ["at", "since", "createdAt", "expiresAt"].includes(k) ? "hour" : k === "events" ? x.map((e) => [`${e.action} ${e.after?.email ?? e.after?.name ?? ""} ${e.after?.role ?? ""}`, e]).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, e]) => e) : k === "memberships" ? "elsewhere" : k === "activity" || k === "actorName" ? "of each side" : x))?.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (u) => seen.get(u) ?? seen.set(u, `#${seen.size}`).get(u))); };

/** A business with one of each role. */
async function open(core) {
  const owner = await c.business({ id: crypto.randomUUID() }), people = {}, codeOf = {};
  for (const role of ["admin", "manager", "member", "read_only"]) {
    const email = `${role}${uid()}@example.test`, person = people[role] = await c.account({ name: `Persona ${role}`, email }), code = codeOf[role] = String(uid()).replace(/[^0-9]/g, "").slice(-16), codeHash = hash(code), actionId = uid();
    if (core) { const o = c.w.of(owner); assert.ok((await o.ask(c.call(owner, owner, "team.invite", { email, role, codeHash, locale: "es" }))).ok); assert.ok((await o.ask(c.call(person, owner, "team.accept", { codeHash }))).ok); }
    else { await c.q("select pro_company_team_mutate($1,$2::jsonb,null)", [owner, { action: "invite", actionId, email, role, codeHash, locale: "es" }]); await c.q("select pro_company_team_mutate($1,$2::jsonb,$3)", [person, { action: "accept", actionId: uid(), codeHash }, email]); }
  }
  return { owner, people, stranger: await c.business(), closed: await c.account({ name: "Cerrada", email: `x${uid()}@example.test`, disabled: true }) };
}
/** Both sides, and what each one says of the same. */
async function both(app, day) {
  const out = [];
  for (const core of [false, true]) { on(core); const b = await open(core), say = clean(b.owner, [["owner", b.owner], ["stranger", b.stranger], ["closed", b.closed], ...Object.entries(b.people)]), said = []; await day(b, async (name, r) => { const v = await r; said.push([name, say({ status: v.status, body: v.body })]); return v; }, core); out.push(said); }
  const [today, then] = out, wrong = today.filter(([n, v], i) => { try { assert.deepEqual(then[i]?.[1], v); return false; } catch { return true; } }).map(([n, v]) => `${n}\n  off ${JSON.stringify(v).slice(0, Number(process.env.W ?? 900))}\n  on  ${JSON.stringify(then.find(([m]) => m === n)?.[1]).slice(0, Number(process.env.W ?? 900))}`);
  assert.ok(!wrong.length, `${wrong.length} other answers\n${wrong.slice(0, 6).join("\n")}`); assert.equal(then.length, today.length); return today;
}

/** Every route of the three places that go on, by role, reading and writing: what the gate leaves for them. */
async function gate(app) {
  const { placeOf } = await places(), routes = proRoutes().filter((r) => ["object", "stays"].includes(placeOf(`/api/pro/${r}`))), statuses = new Set();
  const today = await both(app, async (b, say, core) => {
    for (const route of routes) for (const method of ["GET", "POST"]) for (const [name, person] of [...Object.entries(b.people), ["stranger", b.stranger]]) {
      const r = await say(`${method} ${route} ${name}`, ask(app, person, route, { ws: b.owner, method, handler: null, ...(method === "POST" ? { body: {} } : {}) })); statuses.add(r.status);
      if (core) assert.deepEqual(r.asked.filter((a) => /team|role/.test(a) && !a.startsWith("object:")), [], `${route}: the team is not asked of the database`);
    }
  });
  assert.ok(statuses.has(200) && statuses.has(403)); assert.ok(today.length > 500);
}
const places = async () => { const { build } = await import("esbuild"), out = await build({ entryPoints: ["src/lib/pro/core/routes.ts"], bundle: true, write: false, format: "esm" }); return import(`data:text/javascript,${encodeURIComponent(out.outputFiles[0].text)}`); };

/** What waits is closed before it runs, for everybody; off, it goes on. */
async function closed(app) {
  const { placeOf } = await places(), b = (on(true), await open(true)), waits = proRoutes().filter((r) => placeOf(`/api/pro/${r}`) === "waits"); assert.ok(waits.length > 100);
  for (const route of waits) for (const o of [{}, { ws: b.owner, method: "POST", body: {} }]) { const r = await ask(app, b.people.admin, route, { ...o, handler: null }); assert.deepEqual([r.status, r.by], [503, "middleware"], route); assert.match(r.body.error, /no está disponible por ahora/); }
  on(false); for (const route of waits.slice(0, 20)) assert.equal((await ask(app, b.owner, route, { handler: null })).by, "route", route);
}

/** The team by its routes: whoever owns it and whoever administers it. */
async function team(app) {
  await both(app, async (b, say, core) => {
    const { owner, people: { admin, member, manager }, stranger } = b, post = (name, person, route, body, ws) => say(name, ask(app, person, route, { method: "POST", body, ws })), T = "team-roles", C = "team-roles/custom", M = "team-roles/modules";
    const v = (await say("read", ask(app, owner, T))).body, of = (id, from = v) => from.members.find((m) => m.userId === id); assert.equal(v.members.length, 4);
    await say("read as admin", ask(app, admin, T, { ws: owner })); await say("read as member", ask(app, member, T, { ws: owner })); await say("read of nobody", ask(app, stranger, T, { ws: owner })); await post("enter", member, T, { action: "enter", ownerId: owner }); await post("enter where not", stranger, T, { action: "enter", ownerId: owner });
    const invite = { action: "invite", actionId: uid(), email: `nueva${core}@example.test`.replace(/true|false/, ""), role: "member", code: `ABCD${String(uid()).slice(-12)}`, locale: "es" }, i = (await post("invite", owner, T, invite)).body; await post("invite again", owner, T, invite); await post("invite as member", member, T, { ...invite, actionId: uid() }, owner);
    await post("cancel", admin, T, { action: "cancel_invite", actionId: uid(), inviteId: i.invite.id, revision: 1 }, owner); await post("cancel again", admin, T, { action: "cancel_invite", actionId: uid(), inviteId: i.invite.id, revision: 1 }, owner);
    await post("role", admin, T, { action: "set_role", actionId: uid(), memberId: of(manager).id, revision: 1, role: "member" }, owner); await post("role old", owner, T, { action: "set_role", actionId: uid(), memberId: of(manager).id, revision: 1, role: "admin" }); await post("role nobody", owner, T, { action: "set_role", actionId: uid(), memberId: uid(), revision: 1, role: "admin" });
    // Roles of their own, and what each one does not see.
    const roleId = uid(), role = { action: "save", actionId: uid(), roleId, revision: 0, name: "Solo obra", baseRole: "member", capabilities: ["read", "work.write"] }; await say("roles", ask(app, owner, C)); await post("role save", owner, C, role); await post("role save again", owner, C, role); await post("same name", owner, C, { ...role, actionId: uid(), roleId: uid() });
    await post("role assign", admin, C, { action: "assign", actionId: uid(), memberId: of(member).id, roleId }, owner); await post("role as member", member, C, { action: "assign", actionId: uid(), memberId: of(member).id, roleId: null }, owner); await say("roles after", ask(app, admin, C, { ws: owner })); await post("role in use", owner, C, { action: "archive", actionId: uid(), roleId, revision: 1 });
    const deny = { action: "save", actionId: uid(), revision: 0, denies: { member: { leads: ["view"] } } }; await say("modules", ask(app, owner, M)); await post("deny", owner, M, deny); await post("deny again", owner, M, deny); await post("deny as member", member, M, { ...deny, actionId: uid(), revision: 1 }, owner); await say("modules after", ask(app, member, M, { ws: owner }));
    await say("denied", ask(app, manager, "lead-center", { ws: owner, handler: null })); await say("its own role", ask(app, member, "lead-center", { ws: owner, method: "POST", body: {}, handler: null }));
    // Whoever leaves or is taken out is out in the next request.
    await post("remove", owner, T, { action: "remove", actionId: uid(), memberId: of(manager).id, revision: 2 }); await say("out", ask(app, manager, "catalog", { ws: owner, handler: null })); await post("leave", member, T, { action: "leave", actionId: uid(), ownerId: owner, memberId: of(member).id, revision: 1 }); await say("left", ask(app, member, "catalog", { ws: owner, handler: null }));
    if (core) { await say("read at the end", ask(app, owner, T)); assert.deepEqual([...asked].filter((a) => /team|role|company/.test(a) && !a.startsWith("object:")), []); assert.equal((await ask(app, stranger, T, { method: "POST", body: { action: "accept", actionId: uid(), code: "ABCDEFGH01234567" } })).status, 503); } else await say("read at the end", ask(app, owner, T));
  });
}
/** One note for each change, also in what asks the object by itself, and none for whoever only reads. */
async function notes(app) {
  on(true); const b = await open(true), tables = () => c.w.of(b.owner).sqlOf("select path, capability from activity order by n"), as = { ws: b.owner };
  await ask(app, b.people.member, "catalog", { ...as, query: "?kind=clients" }); assert.deepEqual(await tables(), []);
  const saved = await ask(app, b.people.manager, "catalog", { ...as, method: "PATCH", body: { kind: "clients", revision: 0, rows: [{ id: uid(), name: "Clienta Prueba", email: "", phone: "8888-0000", notes: "", archived: false }], movements: [], importing: false, clientActionId: uid(), clientWriteMode: "create" } }); assert.equal(saved.status, 200, JSON.stringify(saved.body)); assert.equal((await tables()).length, 1);
  const { placeOf } = await places(), stays = proRoutes().filter((r) => placeOf(`/api/pro/${r}`) === "stays"); let more = 1;
  for (const route of stays) { const r = await ask(app, b.people.admin, route, { ...as, method: "POST", body: {}, handler: null }); if (r.status === 200 && r.body.owner) { const now = (await tables()).length; if (now > more) more = now; } } assert.ok(more > 5, "a route that stays leaves its note through the gate");
}
/** Without an answer nobody goes on; the owner and whoever is on their own do not depend on it. */
async function unknown(app) {
  on(true); const b = await open(true); down.object = true;
  try { for (const route of ["catalog", "work-tasks"]) assert.equal((await ask(app, b.people.admin, route, { ws: b.owner, handler: null })).status, 503); assert.equal((await ask(app, b.owner, "catalog", { handler: null })).status, 200); assert.equal((await ask(app, b.owner, "team-roles")).status, 503); } finally { down.object = false; }
  // The team of the site needs its second step also here, and a business written in capitals is the same one.
  const site = await c.account({ role: "admin", name: "Persona del Sitio", email: `s${uid()}@example.test` }); assert.notEqual((await ask(app, site, "catalog", { ws: b.owner, handler: null })).body?.owner, b.owner);
  assert.equal((await ask(app, b.people.admin, "catalog", { ws: b.owner.toUpperCase(), handler: null })).body.owner, b.owner);
}
/** With the one question of the middleware on (927), the role still comes from the object. */
async function oneQuestion(app) {
  Object.assign(process.env, { PRO_PERMISSION_ONE_QUESTION: "1", PRO_PERMISSION_GATE: "1" }); on(true);
  try { const b = await open(true), r = await ask(app, b.people.member, "catalog", { ws: b.owner, handler: null }); assert.equal(r.body.owner, b.owner); assert.ok(r.asked.includes("object:team.authorize")); assert.ok(!r.asked.includes("pro_request_gate")); } finally { Object.assign(process.env, { PRO_PERMISSION_ONE_QUESTION: "0", PRO_PERMISSION_GATE: "0" }); }
}

const real = await load();
part("mistakes", () => {
  const door = "pro/workspace-gate.ts", mine = "core/gate-today.ts", db = "core/database-team.ts";
  for (const [what, scene, ...change] of [
    ["the role of the database", gate, door, "coreOn()?await (await import", "false?"+"await (await import"], ["what waits goes on", closed, "core/waits.ts", `=== "waits"`, `=== "none"`], ["closed also when it is off", closed, "core/waits.ts", "coreOn() && ", ""], ["two notes for one change", notes, mine, `note: placeOf(path) !== "object"`, "note: true"], ["no note", notes, mine, `note: placeOf(path) !== "object"`, "note: false"],
    ["without an answer, as nobody's", unknown, mine, `throw new Error("team unavailable")`, `return { allowed: false, reason: "not_member" }`], ["in capitals, another business", unknown, door, "coreOn()?chosen?.toLowerCase():chosen", "chosen"], ["the one question says the role", oneQuestion, "pro/request-gate.ts", "if(owner&&coreOn())return null;", ""],
    ["the team in the database", team, "team-roles/route.ts", "await businessDb(createAdminClient(),user.id)", "createAdminClient()"], ["the roles in the database", team, "custom/route.ts", "await businessDb(createAdminClient(),user.id)", "createAdminClient()"], ["the modules in the database", team, "modules/route.ts", "await businessDb(createAdminClient(),user.id)", "createAdminClient()"],
    ["always in one's own business", team, db, "{ ...more, owner: of(p) }", "more"], ["whoever leaves, from their own", team, db, `action === "leave" ? ownerId : p.p_actor`, "p.p_actor"], ["a code is lost in silence", team, db, `return no("It is not known of which business it is")`, "return { data: {}, error: null }"], ["the invitation is sent twice", team, db, `change(names, undefined, (v) => v)`, `change(names)`], ["whoever has no business is refused", team, db, `r.code === "42501" && p.p_actor === owner`, "false"],
  ]) test(`noticed: ${what}`, async () => { await assert.rejects(async () => scene(await load(change)), (e) => e.code === "ERR_ASSERTION" || e instanceof TypeError); });
});
part("scenes", () => {
  test("every route, by role, reading and writing: the gate says the same off and on", () => gate(real));
  test("what waits is closed before it runs", () => closed(real));
  test("the team, its roles and its permissions by the routes: the same words off and on", () => team(real));
  test("one note for each change", () => notes(real));
  test("without an answer nobody goes on", () => unknown(real));
  test("with the one question of the middleware, the role still comes from the object", () => oneQuestion(real));
});
