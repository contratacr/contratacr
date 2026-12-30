// Run: node --test tests/direct-chat/pro-permiso-una-pregunta.test.mjs
// The permission of a request to /api/pro in one question (docs/infra/pro-permiso-una-pregunta.md): the real gates (proApiAccess, proModuleAccess,
// proActor and the shape the routes carry inline), the real SQL of 851 over an in-memory Postgres, and an accounts server made here.
// Contracts: with the question answering, every person gets exactly the answer of today; without an answer (off, missing, failing, odd) the
// questions of today are asked; the account is the one of the session; nothing is remembered from one request to the next.
// The real routes and the roles of a team, over every migration: scripts/pro/verify-pro-permission-routes-local.mjs.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migration, read } from "./_d1-primero.mjs";
import { network, pgliteRest, proBundle, serve, uid } from "./_pro-permiso.mjs";

console.error = console.warn = () => {};
const day = 86_400_000, soon = new Date(Date.now() + day).toISOString(), past = new Date(Date.now() - day).toISOString();
const totp = [{ factor_type: "totp", status: "verified" }];
// who: [role, is_disabled, is_provider, grant, professional row (null: none; true: suspended), session]
const PEOPLE = {
  owner: ["professional", false, true, ["active", null], false, {}],
  ownerUntil: ["professional", null, false, ["active", soon], false, {}],
  providerClient: ["client", false, true, ["active", null], null, {}],
  noPro: ["professional", false, true, null, false, {}],
  inactive: ["professional", false, true, ["inactive", null], false, {}],
  expired: ["professional", false, true, ["active", past], false, {}],
  client: ["client", false, false, null, null, {}],
  clientWithGrant: ["client", false, false, ["active", null], null, {}],
  closed: ["professional", true, true, ["active", null], false, {}],
  suspended: ["professional", false, true, ["active", null], true, {}],
  admin: ["admin", false, false, null, null, { factors: totp, mfa: true }],
  adminNoStep: ["admin", false, false, null, null, { factors: totp }],
  adminNoFactor: ["admin", false, false, null, null, { mfa: true }],
  adminUnverified: ["admin", false, false, null, null, { factors: [{ factor_type: "totp", status: "unverified" }], mfa: true }],
  adminClosed: ["admin", true, false, null, null, { factors: totp, mfa: true }],
  adminSuspended: ["admin", false, true, null, true, { factors: totp, mfa: true }],
  adminWithGrant: ["admin", false, true, ["active", null], false, { factors: totp }],
  // Passed a second step of their own, and is not of the team.
  stepNoAdmin: ["professional", false, true, ["active", null], false, { factors: totp, mfa: true }],
  noProfile: [null, null, null, null, null, {}],
  sessionClosed: ["professional", false, true, ["active", null], false, { closed: true }],
};
const NAMES = Object.keys(PEOPLE), ID = Object.fromEntries(NAMES.map((n, i) => [n, uid(i + 1)]));
const MODULE = "menu", OTHER_MODULE = "inventory";

const base = await (async () => {
  const pg = new PGlite();
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create table profiles(id uuid primary key,role text not null,is_disabled boolean,is_provider boolean,full_name text,email text);
   create table professionals(id uuid primary key default gen_random_uuid(),profile_id uuid not null unique,is_banned boolean);
   create table pro_memberships(user_id uuid primary key,status text not null,expires_at timestamptz);
   create table pro_audit(actor uuid,subject uuid,action text,detail jsonb);
   create table modules(owner uuid,module text);`);
  await pg.exec(read("docs/pro/sql/pro-entitled-draft.sql"));
  // The module of an edition, as the real one: never for who is not entitled. `roto` fails, as a database that cannot answer.
  await pg.exec(`create function public.pro_has_module(p_owner uuid,p_module text) returns boolean language plpgsql stable as $$ begin
    if p_module='roto' then raise exception 'no answer';end if;
    return public.pro_entitled(p_owner) and exists(select 1 from modules m where m.owner=p_owner and m.module=p_module);end $$;`);
  await pg.exec("grant all on all tables in schema public to service_role");
  const before = await pg.dumpDataDir("none");
  await pg.exec(migration("851"));
  for (const [name, [role, disabled, provider, grant, pro]] of Object.entries(PEOPLE)) {
    if (role) await pg.query("insert into profiles(id,role,is_disabled,is_provider) values($1,$2,$3,$4)", [ID[name], role, disabled, provider]);
    if (grant) await pg.query("insert into pro_memberships values($1,$2,$3)", [ID[name], ...grant]);
    if (pro !== null) await pg.query("insert into professionals(profile_id,is_banned) values($1,$2)", [ID[name], pro]);
    await pg.query("insert into modules values($1,$2)", [ID[name], MODULE]);
  }
  const dir = await pg.dumpDataDir("none"); await pg.close(); return { before, dir };
})();

let pg, tamper = null;
const net = await network({ rest: async (path, url, init) => { const answer = await pgliteRest(pg)(path, url, init); return tamper ? tamper(path, answer) : answer; }, roleOf: async (id) => (await pg.query("select role from profiles where id=$1", [id])).rows[0]?.role });
const bundle = await proBundle(), APPS = { all: bundle.load({ PRO_ACCESS: "all" }), admins: bundle.load({ PRO_ACCESS: "admins" }) };
const TOKEN = {};
for (const [name, [, , , , , s]] of Object.entries(PEOPLE)) { net.people.set(ID[name], { factors: s.factors, closed: s.closed }); TOKEN[name] = await net.token(ID[name], { mfa: s.mfa }); }

const scope = (v) => pg.query("update pro_permission_state set v=$1 where k='scope'", [v]);
const variable = (v) => { process.env.PRO_PERMISSION_ONE_QUESTION = v; };
const fingerprint = async () => JSON.stringify((await pg.query("select (select jsonb_agg(p order by id) from profiles p) a,(select jsonb_agg(p order by profile_id) from professionals p) b,(select jsonb_agg(m order by user_id) from pro_memberships m) c,(select jsonb_agg(a) from pro_audit a) d,(select jsonb_agg(m order by owner,module) from modules m) e")).rows[0]);
beforeEach(async () => { await pg?.close(); pg = new PGlite({ loadDataDir: base.dir }); tamper = null; net.net.down = null; net.calls.length = 0; variable("1"); await scope("all"); });
after(() => pg?.close());

/** What a gate decided: the refusal as the browser gets it, or who goes on and as what. */
const outcome = (r) => r.value === undefined ? { status: r.status, body: r.body } : "error" in r.value && r.value.error ? null : { user: r.value.user.id, email: r.value.user.email ?? null, isAdmin: r.value.isAdmin ?? null, module: r.value.module ?? null };
const unwrap = async (app, request, handler) => { const r = await serve(app, request, async (req) => { const v = await handler(req); return v && "error" in v && v.error instanceof Response ? v.error : v; }, { middleware: false }); return outcome(r); };
/** The gates, as the routes call them. `inline` is the copy that 57 routes carry in their own file. */
const GATES = {
  "proApiAccess GET": (app) => (req) => app.proApiAccess(req),
  "proApiAccess POST": (app) => (req) => app.proApiAccess(req),
  "proApiAccess POST, another origin": (app) => (req) => app.proApiAccess(req),
  "proApiAccess, administration only": (app) => (req) => app.proApiAccess(req, true),
  "proModuleAccess, a module of the edition": (app) => (req) => app.proModuleAccess(req, MODULE),
  "proModuleAccess, a module it lacks": (app) => (req) => app.proModuleAccess(req, OTHER_MODULE),
  "proModuleAccess, administration only": (app) => (req) => app.proModuleAccess(req, MODULE, true),
  proActor: (app) => (req) => app.proActor(req),
  "proActor, the account changed": (app) => (req) => app.proActor(req),
  inline: (app) => async () => {
    const db = app.createAdminClient(), profile = await app.permission.proProfile(db, globalThis.__inlineUser);
    if (profile.error) return { error: Response.json({ error: "x" }, { status: 503 }) };
    if (!profile.data || profile.data.is_disabled || profile.data.role === "admin" && !await app.permission.proAdmin(profile)) return { error: Response.json({ error: "Sin acceso." }, { status: 403 }) };
    return { user: { id: globalThis.__inlineUser }, isAdmin: null };
  },
};
const requestOf = (gate, who, extra = {}) => ({
  path: "/api/pro/x", method: /POST/.test(gate) ? "POST" : "GET", cookies: net.cookies(who && TOKEN[who]),
  headers: { ...(gate === "proApiAccess POST, another origin" ? { origin: "https://otro.test" } : {}), ...(gate === "proActor, the account changed" ? { "x-pro-expected-actor": uid(999) } : {}), ...extra },
});
async function decide(mode, gate, who, extra) { globalThis.__inlineUser = who ? ID[who] : uid(998); net.calls.length = 0; const result = await unwrap(APPS[mode], requestOf(gate, who, extra), GATES[gate](APPS[mode])); return { result, calls: [...net.calls] }; }
const OLD = /rest:(profiles|professionals|pro_memberships|rpc\/pro_has_module)$/, ONE = "POST rest:rpc/pro_request_permission";
/** Somebody working in the business of `owner`: the headers the middleware leaves, signed by it. */
const working = async (owner, member, role = "member", signature) => ({ "x-pro-workspace-owner": ID[owner], "x-pro-workspace-member": ID[member], "x-pro-workspace-role": role, "x-pro-workspace-signature": signature ?? await APPS.all.proWorkspaceSignature(ID[owner], ID[member], role) });

test("every person gets, with one question, exactly the answer of today; and a refusal touches nothing", async () => {
  let compared = 0, refused = 0; const seen = new Set();
  for (const mode of ["all", "admins"]) for (const gate of Object.keys(GATES)) for (const who of [...NAMES, null]) {
    const name = `${mode} · ${gate} · ${who ?? "nobody"}`, state = await fingerprint();
    variable("0"); const today = await decide(mode, gate, who);
    variable("1"); const one = await decide(mode, gate, who);
    assert.deepEqual(one.result, today.result, name);
    assert.equal(await fingerprint(), state, `${name}: nothing written`);
    assert.ok(!today.calls.includes(ONE), `${name}: off, the function is not called`);
    // With an answer, none of the questions it replaces is asked; and it is asked once.
    if (one.calls.includes(ONE)) { assert.equal(one.calls.filter((c) => c === ONE).length, 1, name); assert.deepEqual(one.calls.filter((c) => OLD.test(c)), [], name); assert.ok(one.calls.filter((c) => c.includes("rest:")).length <= today.calls.filter((c) => c.includes("rest:")).length, `${name}: never more questions`); }
    compared++; if (today.result.status) refused++; seen.add(today.result.status ?? "in");
  }
  assert.equal(compared, 2 * Object.keys(GATES).length * (NAMES.length + 1)); assert.ok(refused > 200 && compared - refused > 60, `${refused} of ${compared}`);
  assert.deepEqual([...seen].sort(), [401, 403, 404, "in"].sort());
});

test("who gets in and who does not, with the question on (the rules of today, said here once)", async () => {
  const status = async (mode, gate, who) => { const { result } = await decide(mode, gate, who); return result.status ?? (result.isAdmin ? "admin" : "in"); };
  const api = {}; for (const who of [...NAMES, null]) api[who ?? "nobody"] = await status("all", "proApiAccess GET", who);
  assert.deepEqual(api, { owner: "in", ownerUntil: "in", providerClient: "in", noPro: 403, inactive: 403, expired: 403, client: 403, clientWithGrant: 403, closed: 403, suspended: 403, admin: "admin", adminNoStep: 403, adminNoFactor: 403, adminUnverified: 403, adminClosed: 403, adminSuspended: 403, adminWithGrant: 403, stepNoAdmin: "in", noProfile: 403, sessionClosed: 401, nobody: 401 });
  for (const who of NAMES) assert.equal(await status("admins", "proApiAccess GET", who), { admin: "admin", sessionClosed: 401, owner: 404, ownerUntil: 404, providerClient: 404, stepNoAdmin: 404, noPro: 404, inactive: 404, expired: 404, client: 404, clientWithGrant: 404 }[who] ?? 403, `admins only · ${who}`);
  for (const who of NAMES) assert.equal(await status("all", "proApiAccess, administration only", who), { admin: "admin", sessionClosed: 401 }[who] ?? 403, `administration only · ${who}`);
  assert.equal(await status("all", "proModuleAccess, a module of the edition", "owner"), "in"); assert.equal(await status("all", "proModuleAccess, a module it lacks", "owner"), 403);
  const actor = {}; for (const who of NAMES) actor[who] = await status("all", "proActor", who);
  // proActor only asks for an open account and a verified administrator: Pro itself is asked by each function of the data, as today.
  assert.deepEqual(actor, { owner: "in", ownerUntil: "in", providerClient: "in", noPro: "in", inactive: "in", expired: "in", client: "in", clientWithGrant: "in", closed: 403, suspended: "in", admin: "in", adminNoStep: 403, adminNoFactor: 403, adminUnverified: 403, adminClosed: 403, adminSuspended: "in", adminWithGrant: 403, stepNoAdmin: "in", noProfile: 403, sessionClosed: 401 });
});

test("how many questions the permission asks of the database, today and with one", async () => {
  const count = {};
  for (const [gate, who] of [["proApiAccess GET", "owner"], ["proApiAccess GET", "admin"], ["proApiAccess GET", "noPro"], ["proModuleAccess, a module of the edition", "owner"], ["proModuleAccess, a module of the edition", "admin"], ["proActor", "owner"], ["proActor", "admin"], ["inline", "admin"]]) {
    const row = [];
    for (const v of ["0", "1"]) { variable(v); const { calls } = await decide("all", gate, who); row.push(calls.filter((c) => c.includes("rest:")).length, calls.filter((c) => c.includes("auth:")).length); }
    count[`${gate} · ${who}`] = row;
  }
  if (process.env.PERMISSION_COUNT) console.log(count);
  // [database today, accounts server today, database with one question, accounts server with one question]
  assert.deepEqual(count, {
    "proApiAccess GET · owner": [3, 1, 1, 1], "proApiAccess GET · admin": [3, 2, 1, 2], "proApiAccess GET · noPro": [3, 1, 1, 1],
    "proModuleAccess, a module of the edition · owner": [4, 1, 1, 1], "proModuleAccess, a module of the edition · admin": [4, 2, 1, 2],
    "proActor · owner": [1, 1, 1, 1], "proActor · admin": [2, 2, 1, 2], "inline · admin": [2, 1, 1, 1],
  });
});

test("without an answer the questions of today are asked: variable off, switch off, function missing, failing, slow to fail or odd", async () => {
  const cases = [["proApiAccess GET", "owner"], ["proApiAccess GET", "closed"], ["proApiAccess GET", "admin"], ["proApiAccess GET", "adminNoStep"], ["proModuleAccess, a module of the edition", "owner"], ["proModuleAccess, a module it lacks", "owner"], ["proActor", "admin"], ["proActor", "closed"], ["inline", "adminClosed"]];
  variable("0"); const today = {}; for (const [gate, who] of cases) today[`${gate}·${who}`] = await decide("all", gate, who);
  const same = async (name, { called = true } = {}) => {
    for (const [gate, who] of cases) {
      const now = await decide("all", gate, who), before = today[`${gate}·${who}`];
      assert.deepEqual(now.result, before.result, `${name} · ${gate} · ${who}`);
      assert.deepEqual(now.calls.filter((c) => c !== ONE), before.calls, `${name} · ${gate} · ${who}: the questions of today`);
      assert.equal(now.calls.includes(ONE), called, `${name} · ${gate} · ${who}`);
    }
  };
  for (const v of ["", "0", "true", "on", " 1"]) { variable(v); await same(`variable "${v}"`, { called: false }); }
  delete process.env.PRO_PERMISSION_ONE_QUESTION; await same("variable unset", { called: false });
  variable("1"); await scope("off"); await same("switch off");
  await pg.query("delete from pro_permission_state"); await same("switch without its row");
  await pg.exec("insert into pro_permission_state(k,v) values('scope','all');drop function public.pro_request_permission(uuid,text)"); await same("function missing");
  await pg.exec("drop table public.pro_permission_state"); await same("nothing of 851");
  await pg.close(); pg = new PGlite({ loadDataDir: base.dir }); await scope("all");
  // From here on the function answers: every case below must be asked the one question AND the questions of today.
  variable("1"); assert.ok((await decide("all", "proApiAccess GET", "owner")).calls.every((c) => !OLD.test(c)), "answering");
  net.net.down = (path) => path === "rest:rpc/pro_request_permission"; await same("the question does not arrive"); net.net.down = null;
  const answer = (change) => { tamper = async (path, response) => { if (path !== "rpc/pro_request_permission") return response; const body = await response.json(); return Response.json(change(body), { status: 200 }); }; };
  const odd = {
    "an error of the database": () => { tamper = async (path, r) => path === "rpc/pro_request_permission" ? Response.json({ code: "57014", message: "timeout" }, { status: 500 }) : r; },
    "not signed in to the database": () => { tamper = async (path, r) => path === "rpc/pro_request_permission" ? Response.json({ code: "42501", message: "denied" }, { status: 403 }) : r; },
    "not JSON": () => { tamper = async (path, r) => path === "rpc/pro_request_permission" ? new Response("<html>", { status: 200, headers: { "content-type": "text/html" } }) : r; },
    null: () => answer(() => null), "true": () => answer(() => true), "a list": () => answer((b) => [b]), "a text": () => answer((b) => JSON.stringify(b)), empty: () => answer(() => ({})),
    "on is not true": () => answer((b) => ({ ...b, on: "true" })), "without on": () => answer(({ on, ...b }) => b),
    "about another account": () => answer((b) => ({ ...b, account: ID.owner === b.account ? ID.admin : ID.owner })), "without the account": () => answer(({ account, ...b }) => b),
    "one more field": () => answer((b) => ({ ...b, role: "admin" })), "without the suspension": () => answer(({ banned, ...b }) => b), "suspension unknown": () => answer((b) => ({ ...b, banned: null })), "suspension as text": () => answer((b) => ({ ...b, banned: "false" })),
    "without the profile": () => answer(({ profile, ...b }) => b), "profile as a list": () => answer((b) => ({ ...b, profile: [b.profile] })), "profile without role": () => answer((b) => ({ ...b, profile: b.profile && { is_disabled: b.profile.is_disabled, is_provider: b.profile.is_provider } })),
    "role empty": () => answer((b) => ({ ...b, profile: b.profile && { ...b.profile, role: "" } })), "role not a text": () => answer((b) => ({ ...b, profile: b.profile && { ...b.profile, role: 1 } })),
    "closed as text": () => answer((b) => ({ ...b, profile: b.profile && { ...b.profile, is_disabled: "false" } })), "provider as a number": () => answer((b) => ({ ...b, profile: b.profile && { ...b.profile, is_provider: 1 } })), "profile with more": () => answer((b) => ({ ...b, profile: b.profile && { ...b.profile, admin: true } })),
    "without the membership": () => answer(({ grant, ...b }) => b), "membership as true": () => answer((b) => ({ ...b, grant: true })), "membership without status": () => answer((b) => ({ ...b, grant: { expires_at: null } })), "membership with a status that is not a text": () => answer((b) => ({ ...b, grant: { status: 1, expires_at: null } })), "membership with a date that is not a text": () => answer((b) => ({ ...b, grant: { status: "active", expires_at: 0 } })), "membership with more": () => answer((b) => ({ ...b, grant: { status: "active", expires_at: null, forever: true } })),
    "a module nobody asked about": () => answer((b) => ({ ...b, module: b.module === null ? true : null })), "module as text": () => answer((b) => ({ ...b, module: "true" })), "without the module": () => answer(({ module, ...b }) => b),
  };
  for (const [name, set] of Object.entries(odd)) { set(); await same(name); }
});

test("an odd answer never opens: whatever it says, the decision is the one of today", async () => {
  // Every answer that would let somebody in, given to everybody who is refused today.
  const lies = [(b) => ({ ...b, profile: { role: "professional", is_disabled: false, is_provider: true }, banned: false, grant: { status: "active", expires_at: null } }), (b) => ({ ...b, account: ID.owner }), (b) => ({ on: true, ...b, ok: true })];
  variable("0"); const today = {}; for (const who of NAMES) today[who] = (await decide("all", "proApiAccess GET", who)).result;
  variable("1");
  for (const [i, lie] of lies.entries()) for (const who of NAMES) {
    tamper = async (path, response) => path === "rpc/pro_request_permission" ? Response.json(lie(await response.json())) : response;
    const { result } = await decide("all", "proApiAccess GET", who);
    // The first lie is a whole answer about the right account: it is believed, as the database is believed today. The others are not answers.
    if (i === 0) assert.ok(result.status === undefined || [401, 403].includes(result.status), who); else assert.deepEqual(result, today[who], `lie ${i} · ${who}`);
  }
});

test("the account is the one of the session: nothing the browser sends chooses another", async () => {
  const asked = async (gate, who, extra, path) => {
    let account; tamper = async (p, r) => { if (p === "rpc/pro_request_permission") account = (await r.clone().json()).account; return r; };
    globalThis.__inlineUser = ID[who]; net.calls.length = 0;
    const result = await unwrap(APPS.all, { ...requestOf(gate, who, extra), ...(path ? { path } : {}) }, GATES[gate](APPS.all));
    return { account, result };
  };
  for (const gate of ["proApiAccess GET", "proActor", "proModuleAccess, a module of the edition"]) {
    for (const extra of [{ "x-pro-workspace-owner": ID.owner }, { "x-user-id": ID.owner, "x-pro-account": ID.owner, authorization: `Bearer ${TOKEN.owner}` }, await working("owner", "client", "admin", "0".repeat(64)), await working("owner", "noPro", "admin", await APPS.all.proWorkspaceSignature(ID.owner, ID.client, "admin"))]) {
      const { account, result } = await asked(gate, "client", extra, `/api/pro/x?account=${ID.owner}&owner=${ID.owner}&p_account=${ID.owner}`);
      assert.equal(account, ID.client, gate); assert.notEqual(result.user, ID.owner, gate);
    }
  }
  // Signed by the middleware for this very person: the business of the owner, as today, and without the e-mail of anybody.
  for (const v of ["0", "1"]) {
    variable(v);
    const { account, result } = await asked("proApiAccess GET", "client", await working("owner", "client"));
    assert.deepEqual(result, { user: ID.owner, email: null, isAdmin: false, module: null }, v); if (v === "1") assert.equal(account, ID.owner);
    // Signed for somebody else: it is not this person, and they stay themselves.
    assert.equal((await asked("proApiAccess GET", "noPro", await working("owner", "client"))).result.status, 403, v);
  }
});

test("working in the business of another: its state is the one asked, and an administrator's business needs the person to be one", async () => {
  for (const [owner, member] of [["owner", "client"], ["closed", "client"], ["suspended", "client"], ["noPro", "client"], ["admin", "client"], ["admin", "owner"], ["admin", "stepNoAdmin"], ["adminWithGrant", "stepNoAdmin"], ["admin", "adminNoStep"], ["adminNoStep", "admin"], ["owner", "admin"], ["owner", "closed"]])
    for (const gate of ["proApiAccess GET", "proActor", "proModuleAccess, a module of the edition", "proApiAccess, administration only"]) {
      const extra = await working(owner, member), name = `${member} in the business of ${owner} · ${gate}`;
      variable("0"); const today = await decide("all", gate, member, extra);
      variable("1"); const one = await decide("all", gate, member, extra);
      assert.deepEqual(one.result, today.result, name);
      // The business of an administrator: the role of the PERSON is asked as always, never taken from the answer about the owner.
      if (/^admin/.test(owner) && !one.result.status) assert.ok(one.calls.includes("GET rest:profiles"), name);
    }
  variable("1");
  assert.equal((await decide("all", "proApiAccess GET", "client", await working("admin", "client"))).result.status, 403, "a customer is not an administrator by working for one");
  assert.equal((await decide("all", "proActor", "adminNoStep", await working("admin", "adminNoStep"))).result.status, 403);
  // A second step of one's own does not make anybody an administrator of the business of one.
  for (const gate of ["proApiAccess GET", "proActor", "inline"]) assert.equal((await decide("all", gate, "stepNoAdmin", await working("admin", "stepNoAdmin"))).result.status, gate === "inline" ? undefined : 403, gate);
});

test("the administration check over an answer: only about the person of this session, only an open account of the team, only with the second step", async () => {
  const check = async (who, known) => { let out; await serve(APPS.all, { path: "/api/pro/x", cookies: net.cookies(who && TOKEN[who]) }, async () => { net.calls.length = 0; out = await APPS.all.getApiAdminKnown(known); return Response.json({}); }, { middleware: false }); return { out, read: net.calls.includes("GET rest:profiles") }; };
  const team = { role: "admin", is_disabled: false };
  assert.deepEqual(await check("admin", { account: ID.admin, profile: team }), { out: true, read: false });
  assert.deepEqual(await check("admin", { account: ID.admin, profile: { role: "admin", is_disabled: null } }), { out: true, read: false });
  // Whatever the answer says, these are not let in.
  assert.deepEqual(await check(null, { account: ID.admin, profile: team }), { out: false, read: false }, "no session");
  assert.deepEqual(await check("sessionClosed", { account: ID.sessionClosed, profile: team }), { out: false, read: false }, "a closed session");
  assert.deepEqual(await check("stepNoAdmin", { account: ID.stepNoAdmin, profile: { role: "professional", is_disabled: false } }), { out: false, read: false }, "not of the team");
  assert.deepEqual(await check("admin", { account: ID.admin, profile: { role: "admin", is_disabled: true } }), { out: false, read: false }, "closed");
  assert.deepEqual(await check("admin", { account: ID.admin, profile: null }), { out: false, read: false }, "no profile");
  for (const who of ["adminNoStep", "adminNoFactor", "adminUnverified"]) assert.deepEqual(await check(who, { account: ID[who], profile: team }), { out: false, read: false }, who);
  // An answer about somebody else is not believed: the person is asked about as always, and decided by that.
  assert.deepEqual(await check("stepNoAdmin", { account: ID.admin, profile: team }), { out: false, read: true });
  assert.deepEqual(await check("admin", { account: ID.owner, profile: { role: "professional", is_disabled: false } }), { out: true, read: true });
  assert.deepEqual(await check("admin", null), { out: true, read: true }); assert.deepEqual(await check("owner", null), { out: false, read: true });
});

test("the question is only asked about an account id, and only with the variable", async () => {
  const asked = []; const db = { rpc: async (name, args) => { asked.push([name, args]); return { data: null, error: null }; } }, { proPermission, readProPermission } = APPS.all.permission;
  for (const account of ["", "x", "null", `${ID.owner} `, "0000000G-0000-4000-8000-000000000001", `${ID.owner}' or '1'='1`]) assert.equal(await proPermission(db, account), null, account);
  assert.deepEqual(asked, []);
  await proPermission(db, ID.owner); await proPermission(db, ID.owner, MODULE); assert.deepEqual(asked, [["pro_request_permission", { p_account: ID.owner }], ["pro_request_permission", { p_account: ID.owner, p_module: MODULE }]]);
  variable("0"); await proPermission(db, ID.owner); assert.equal(asked.length, 2);
  // A function that throws is no answer either.
  variable("1"); assert.equal(await proPermission({ rpc: async () => { throw new Error("gone"); } }, ID.owner), null);
  assert.equal(await proPermission({ rpc: async () => ({ data: { on: true, account: ID.owner, profile: null, banned: false, grant: null, module: null }, error: { code: "XX000" } }) }, ID.owner), null, "an error with data is an error");
  const whole = { on: true, account: ID.owner, profile: { role: "professional", is_disabled: null, is_provider: true }, banned: false, grant: { status: "active", expires_at: "2030-01-01T00:00:00+00:00" }, module: null };
  assert.deepEqual(readProPermission(whole, ID.owner, false), { account: ID.owner, profile: whole.profile, banned: false, grant: whole.grant, module: null });
  assert.equal(readProPermission(whole, ID.owner, true), null); assert.equal(readProPermission({ ...whole, module: false }, ID.owner, false), null); assert.equal(readProPermission(whole, ID.admin, false), null);
});

test("nothing is remembered: what changes counts in the very next request, both ways", async () => {
  const api = async (who, gate = "proApiAccess GET") => { const { result, calls } = await decide("all", gate, who); assert.ok(calls.includes(ONE), "asked again"); return result.status ?? "in"; };
  assert.equal(await api("owner"), "in");
  await pg.query("update pro_memberships set status='inactive' where user_id=$1", [ID.owner]); assert.equal(await api("owner"), 403, "membership turned off");
  await pg.query("update pro_memberships set status='active' where user_id=$1", [ID.owner]); assert.equal(await api("owner"), "in");
  await pg.query("delete from pro_memberships where user_id=$1", [ID.owner]); assert.equal(await api("owner"), 403, "membership removed");
  await pg.query("insert into pro_memberships values($1,'active',now()-interval '1 second')", [ID.owner]); assert.equal(await api("owner"), 403, "expired a second ago");
  await pg.query("update pro_memberships set expires_at=null where user_id=$1", [ID.owner]); assert.equal(await api("owner"), "in");
  await pg.query("update professionals set is_banned=true where profile_id=$1", [ID.owner]); assert.equal(await api("owner"), 403, "business suspended"); assert.equal(await api("owner", "proModuleAccess, a module of the edition"), 403);
  await pg.query("update professionals set is_banned=false where profile_id=$1", [ID.owner]); assert.equal(await api("owner"), "in");
  await pg.query("update profiles set is_disabled=true where id=$1", [ID.owner]); assert.equal(await api("owner"), 403, "account closed"); assert.equal(await api("owner", "proActor"), 403);
  await pg.query("update profiles set is_disabled=false,role='client',is_provider=false where id=$1", [ID.owner]); assert.equal(await api("owner"), 403, "no longer offers services");
  await pg.query("update profiles set role='professional' where id=$1", [ID.owner]); assert.equal(await api("owner"), "in");
  await pg.query("delete from modules where owner=$1", [ID.owner]); assert.equal(await api("owner", "proModuleAccess, a module of the edition"), 403, "module removed");
  await pg.query("delete from profiles where id=$1", [ID.owner]); assert.equal(await api("owner"), 403, "account deleted");
  // The team: the role is taken away, and given back.
  assert.equal(await api("admin", "proApiAccess, administration only"), "in");
  await pg.query("update profiles set role='professional' where id=$1", [ID.admin]); assert.equal(await api("admin", "proApiAccess, administration only"), 403, "no longer of the team"); assert.equal(await api("admin"), 403);
  await pg.query("update profiles set role='admin' where id=$1", [ID.admin]); assert.equal(await api("admin", "proApiAccess, administration only"), "in");
  net.people.get(ID.admin).factors = []; assert.equal(await api("admin"), 403, "second factor removed"); net.people.get(ID.admin).factors = totp;
  net.people.get(ID.admin).closed = true; assert.equal((await decide("all", "proApiAccess GET", "admin")).result.status, 401, "session closed"); net.people.get(ID.admin).closed = false;
  // And the switch itself: off and on between two requests.
  await scope("off"); assert.ok((await decide("all", "proApiAccess GET", "admin")).calls.some((c) => OLD.test(c)), "off: the questions of today, at once"); await scope("all"); assert.equal(await api("admin"), "in");
});

test("the function: only the server may ask, off it says nothing, and it writes nothing", async () => {
  const q = async (sql, args) => (await pg.query(sql, args)).rows[0];
  for (const role of ["anon", "authenticated"]) {
    await pg.exec(`set role ${role}`);
    try { await assert.rejects(pg.query("select public.pro_request_permission($1)", [ID.owner]), (e) => e.code === "42501", role); await assert.rejects(pg.query("select * from public.pro_permission_state"), (e) => e.code === "42501", role); await assert.rejects(pg.query("update public.pro_permission_state set v='all'"), (e) => e.code === "42501", role); } finally { await pg.exec("reset role"); }
  }
  await pg.exec("set role service_role");
  try {
    const state = await fingerprint();
    assert.deepEqual((await q("select public.pro_request_permission($1) j", [ID.owner])).j, { on: true, account: ID.owner, profile: { role: "professional", is_disabled: false, is_provider: true }, banned: false, grant: { status: "active", expires_at: null }, module: null });
    assert.deepEqual((await q("select public.pro_request_permission($1,$2) j", [ID.suspended, MODULE])).j, { on: true, account: ID.suspended, profile: { role: "professional", is_disabled: false, is_provider: true }, banned: true, grant: { status: "active", expires_at: null }, module: false });
    assert.deepEqual((await q("select public.pro_request_permission($1,$2) j", [uid(777), MODULE])).j, { on: true, account: uid(777), profile: null, banned: false, grant: null, module: false });
    assert.equal((await q("select public.pro_request_permission($1,$2) j", [ID.owner, MODULE])).j.module, true);
    await assert.rejects(pg.query("select public.pro_request_permission(null)"), (e) => e.code === "22023");
    await assert.rejects(pg.query("select public.pro_request_permission($1,'roto')", [ID.owner]));
    await assert.rejects(pg.query("insert into public.pro_permission_state(k,v) values('otro','all')")); await assert.rejects(pg.query("delete from public.pro_permission_state"), (e) => e.code === "42501");
    await assert.rejects(pg.query("update public.pro_permission_state set v='some'"), (e) => e.code === "23514");
    await pg.query("update public.pro_permission_state set v='off' where k='scope'");
    assert.deepEqual((await q("select public.pro_request_permission($1,$2) j", [ID.owner, MODULE])).j, { on: false });
    await pg.query("update public.pro_permission_state set v='all' where k='scope'");
    assert.equal(await fingerprint(), state);
  } finally { await pg.exec("reset role"); }
  assert.equal((await q("select prosecdef from pg_proc where proname='pro_request_permission'")).prosecdef, false, "with the rights of who asks");
  for (const role of ["anon", "authenticated", "public"]) assert.equal((await q(`select has_function_privilege('${role}','public.pro_request_permission(uuid,text)','execute') x`)).x, false, role);
  assert.equal((await q("select has_function_privilege('service_role','public.pro_request_permission(uuid,text)','execute') x")).x, true);
  assert.equal((await q("select relrowsecurity x from pg_class where relname='pro_permission_state'")).x, true);
  // One row, one of two values: also for who owns the table.
  await assert.rejects(pg.query("insert into public.pro_permission_state(k,v) values('otro','all')"), (e) => e.code === "23514"); await assert.rejects(pg.query("update public.pro_permission_state set v='some'"), (e) => e.code === "23514");
});

test("851 comes as off, and its undo leaves the database as it was", async () => {
  const fresh = new PGlite({ loadDataDir: base.before }), names = async () => JSON.stringify((await fresh.query("select (select jsonb_agg(c.relname order by c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public') a,(select jsonb_agg(p.proname order by p.proname) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public') b")).rows[0]);
  try {
    const before = await names(); await fresh.exec(migration("851"));
    assert.equal((await fresh.query("select v from pro_permission_state where k='scope'")).rows[0].v, "off");
    assert.deepEqual((await fresh.query("select public.pro_request_permission($1) j", [ID.owner])).rows[0].j, { on: false });
    await assert.rejects(fresh.exec(migration("851")), "it does not apply twice"); await fresh.exec("rollback");
    const undo = read("docs/infra/rollback/851_pro_permission_one_question.sql"); await fresh.exec(undo); assert.equal(await names(), before); await fresh.exec(undo); await fresh.exec(migration("851"));
    assert.doesNotMatch(migration("851"), /40001|serializable|security definer/i);
  } finally { await fresh.close(); }
});

test("the routes: none reads the account on its own any more, and the door of the pages is not touched", async () => {
  const { proRoutes } = await import("./_pro-permiso.mjs");
  let inline = 0;
  for (const route of proRoutes()) {
    const text = read(`src/app/api/pro/${route}/route.ts`);
    if (/proProfile\((db|account),user\.id\)/.test(text)) { inline++; assert.match(text, /\.data\.role\s*===\s*'admin'\s*&&\s*!\s*await proAdmin\(\w+\)/, route); assert.doesNotMatch(text, /getApiAdmin|select\('(is_disabled,role|role,is_disabled)'\)/, route); }
    // The account always comes from the session: no route gives the question an account of its own.
    assert.doesNotMatch(text, /pro_request_permission|proPermission\(/, route);
  }
  assert.equal(inline, 57);
  assert.doesNotMatch(read("src/lib/pro/permission.ts"), /cache\(|new Map|globalThis|setTimeout/, "nothing is kept");
  // The check over an answer asks the session with the lines of getAdminAccess, word for word; and admin.ts is as it was.
  const guard = read("src/lib/auth/admin.ts"), known = read("src/lib/auth/admin-known.ts");
  for (const line of ['let user = await safeGetUser(supabase);', 'if (!user && (await cookies()).getAll().some((c) => isAuthCookie(c.name) && c.value)) user = await safeGetUser(supabase, 12_000);', 'const enrolled = Boolean(user.factors?.some(factor => factor.factor_type === "totp" && factor.status === "verified"));', 'const { data, error } = await supabase.auth.getClaims();', 'if (error || data?.claims.sub !== user.id || !enrolled || !hasAdminSessionMfa(data.claims))'])
    { assert.ok(guard.includes(line), `admin.ts: ${line}`); assert.ok(known.includes(line), `admin-known.ts: ${line}`); }
  assert.doesNotMatch(guard, /admin-known|permission/); assert.doesNotMatch(known, /cache\(|new Map|globalThis|\b(?:knownPerson|knownSession|readingPerson|pageUser)\b/);
  assert.doesNotMatch(read("src/middleware.ts") + read("src/lib/pro/workspace-gate.ts") + read("src/lib/pro/admin-gate.ts") + read("src/lib/pro/server-access.ts"), /pro_request_permission|proPermission|pro\/permission/);
});
