// Run: node --test tests/direct-chat/pro-permiso-en-el-middleware.test.mjs
// The one question of the middleware (927, docs/infra/pro-permiso-una-pregunta.md, section 9): the real middleware and the real gates, the real SQL of 851 and 927 over an
// in-memory Postgres, and an accounts server made here. The team function is a small one with the same shape, that leaves its note.
// Contracts: whoever asks gets the answer of today, once and with one question; every request asks again; nothing the browser sends is believed; when it
// does not answer, the questions of today are asked, and a note of the team is never written twice.
// The real team function and the 288 routes: scripts/pro/verify-pro-permission-routes-local.mjs --gate.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migration, read } from "./_d1-primero.mjs";
import { network, pgliteRest, proBundle, serve, uid } from "./_pro-permiso.mjs";

const { MOVED_PREFIXES, proName } = await import("../../src/lib/pro/moved.ts"), { PRO_API_PREFIXES } = await import("../../src/lib/pro/enabled.ts");
console.error = console.warn = () => {};
const totp = [{ factor_type: "totp", status: "verified" }], GATE = "POST rest:rpc/pro_request_gate", TEAM = "POST rest:rpc/pro_team_route_authorize", STEP = "POST rest:rpc/session_mfa_satisfied";
// who: [role, is_disabled, grant, suspended, session]
const PEOPLE = {
  owner: ["professional", false, "active", false, {}], member: ["client", false, null, null, {}], viewer: ["client", false, null, null, {}], removed: ["client", false, null, null, {}], stranger: ["client", false, null, null, {}],
  otherOwner: ["professional", false, "active", false, {}], closed: ["professional", true, "active", false, {}], closedMember: ["client", true, null, null, {}], suspended: ["professional", false, "active", true, {}],
  siteAdmin: ["admin", false, null, null, { factors: totp, mfa: true }], adminNoStep: ["admin", false, null, null, { factors: totp }], adminClosed: ["admin", true, null, null, { factors: totp, mfa: true }], stepMissing: ["professional", false, "active", false, { factors: totp }],
  adminClosedPlain: ["admin", true, null, null, {}],
  noProfile: [null, null, null, null, {}], sessionClosed: ["professional", false, "active", false, { closed: true }],
};
const NAMES = Object.keys(PEOPLE), ID = Object.fromEntries(NAMES.map((n, i) => [n, uid(i + 1)]));
const base = await (async () => {
  const pg = new PGlite();
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
   create table profiles(id uuid primary key,role text not null,is_disabled boolean,is_provider boolean,full_name text,email text);
   create table professionals(id uuid primary key default gen_random_uuid(),profile_id uuid not null unique,is_banned boolean);create table pro_memberships(user_id uuid primary key,status text not null,expires_at timestamptz);
   create table pro_audit(actor uuid,subject uuid,action text,detail jsonb);create schema auth;create table auth.mfa_factors(user_id uuid,factor_type text,status text);
   create table team(owner uuid,member uuid,role text);create table notes(n serial,member uuid,path text);`);
  await pg.exec(read("docs/pro/sql/pro-entitled-draft.sql"));
  await pg.exec(`create function pro_has_module(p_owner uuid,p_module text) returns boolean language sql stable as 'select false';
   create function pro_team_route_authorize(p_member uuid,p_owner uuid,p_method text,p_path text) returns jsonb language plpgsql as $$ declare r text;begin
    select role into r from team where owner=p_owner and member=p_member;if r is null then return '{"allowed":false,"reason":"membership"}';end if;
    if r='viewer' and p_method<>'GET' then return '{"allowed":false,"reason":"role"}';end if;
    insert into notes(member,path) values(p_member,p_path);return jsonb_build_object('allowed',true,'role',r,'capability','read');end $$;grant all on all tables in schema public to service_role;grant all on all sequences in schema public to service_role;`);
  await pg.exec(migration("851"));
  await pg.exec(migration("927"));
  for (const [name, [role, disabled, grant, banned, s]] of Object.entries(PEOPLE)) {
    if (role) await pg.query("insert into profiles(id,role,is_disabled,is_provider) values($1,$2,$3,true)", [ID[name], role, disabled]);
    if (grant) await pg.query("insert into pro_memberships values($1,$2,null)", [ID[name], grant]); if (banned !== null) await pg.query("insert into professionals(profile_id,is_banned) values($1,$2)", [ID[name], banned]);
    for (const f of s.factors ?? []) await pg.query("insert into auth.mfa_factors values($1,$2,$3)", [ID[name], f.factor_type, f.status]);
  }
  await pg.query("insert into team values($1,$2,'member'),($1,$3,'viewer'),($1,$4,'member'),($5,$2,'member')", [ID.owner, ID.member, ID.viewer, ID.closedMember, ID.closed]);
  const dir = await pg.dumpDataDir("none"); await pg.close(); return { dir };
})();
let pg, tamper = null;
const net = await network({ rest: async (path, url, init) => { const real = await pgliteRest(pg)(path, url, init); return tamper ? tamper(path, real) : real; }, roleOf: async (id) => (await pg.query("select role from profiles where id=$1 and not coalesce(is_disabled,false)", [id])).rows[0]?.role });
const bundle = await proBundle(), APPS = { all: bundle.load({ PRO_ACCESS: "all" }), admins: bundle.load({ PRO_ACCESS: "admins" }) }, TOKEN = {};
for (const [name, [, , , , s]] of Object.entries(PEOPLE)) { net.people.set(ID[name], { factors: s.factors, closed: s.closed }); TOKEN[name] = await net.token(ID[name], { mfa: s.mfa }); }
const scope = (v) => pg.query("update pro_permission_state set v=$1 where k='scope'", [v]), variable = (one, gate) => Object.assign(process.env, { PRO_PERMISSION_ONE_QUESTION: one, PRO_PERMISSION_GATE: gate });
const notes = async () => (await pg.query("select count(*)::int n from notes")).rows[0].n, on = async () => { variable("1", "1"); await scope("gate"); }, off = async () => { variable("0", "0"); await scope("off"); };
beforeEach(async () => { await pg?.close(); pg = new PGlite({ loadDataDir: base.dir }); tamper = null; net.net.down = null; await on(); });
after(() => pg?.close());
/** One request through the middleware and `gate`. */
async function ask(who, { mode = "all", ws, method = "GET", headers = {}, gate = "proApiAccess", path = "/api/pro/x", twice = false } = {}) {
  const app = APPS[mode]; net.calls.length = 0; const before = await notes();
  const r = await serve(app, { path, method, headers, cookies: net.cookies(who && TOKEN[who], ws && (ID[ws] ?? ws)) }, async (req) => { const v = await app[gate](req); if (twice) await app[gate](req); return v.error instanceof Response ? v.error : v; });
  const v = r.value; return { said: v ? { user: v.user.id, admin: v.isAdmin ?? null, on: v.accountId ?? v.owner ?? null } : { status: r.status, body: r.body, by: r.by }, calls: [...net.calls], notes: await notes() - before };
}
const asked = (r, what) => r.calls.filter((c) => c === what).length;

test("everybody gets the answer of today, in every business, reading and writing, and the team keeps the same notes", async () => {
  let same = 0, joined = 0; const results = new Set();
  for (const mode of ["all", "admins"]) for (const gate of ["proApiAccess", "proActor"]) for (const method of ["GET", "POST"]) for (const ws of [null, "owner", "otherOwner", "closed", "no es una cuenta"]) for (const who of [...NAMES, null]) {
    const o = { mode, gate, method, ws }, name = JSON.stringify([who, o]);
    await off(); const today = await ask(who, o); await on(); const one = await ask(who, o);
    // A session closed by the accounts server: this test's own refuses it already at the second step, and with one question it is the route that hears it. Refused both ways.
    if (who === "sessionClosed") { assert.ok(one.said.status >= 400 && today.said.status >= 400, name); continue; }
    assert.deepEqual(one.said, today.said, name); assert.equal(one.notes, today.notes, `${name}: notes`); assert.equal(asked(today, GATE), 0, name);
    if (asked(one, GATE)) { joined++; assert.equal(asked(one, GATE), 1, name); const rest = one.calls.filter((c) => c !== GATE && !c.includes("auth:") && !(c === STEP && one.said.by === "middleware")); assert.deepEqual(rest, [], `${name}: nothing else is asked`); }
    same++; results.add(one.said.status ?? "in");
  }
  assert.ok(joined > same * 0.7, `${joined} of ${same}`); for (const s of ["in", 403, 404]) assert.ok(results.has(s), String(s));
});

test("who gets in, said once: owner, member with and without permission, removed, another account, disabled", async () => {
  const st = async (who, ws, method = "GET") => { const r = await ask(who, { ws, method }); return r.said.status ?? "in"; };
  assert.equal(await st("owner"), "in"); assert.equal(await st("member", "owner"), "in"); assert.equal(await st("member", "owner", "POST"), "in"); assert.equal(await st("viewer", "owner"), "in");
  assert.equal(await st("viewer", "owner", "POST"), 403); assert.equal(await st("removed", "owner"), 403); assert.equal(await st("stranger", "owner"), 403); assert.equal(await st("otherOwner", "owner"), 403); assert.equal(await st("member", "otherOwner"), 403);
  assert.equal(await st("closed"), 403); assert.equal(await st("closedMember"), 403); assert.equal(await st("suspended"), 403); assert.equal(await st("member", "closed"), 403); assert.equal(await st("stranger"), 403); assert.equal(await st("sessionClosed"), 401);
  for (const who of ["owner", "member", "stranger", "adminClosed", "adminNoStep"]) assert.notEqual((await ask(who, { mode: "admins", ws: who === "member" ? "owner" : undefined })).said.status ?? "in", "in", `only the team of the site · ${who}`);
  assert.equal((await ask("siteAdmin", { mode: "admins" })).said.admin, true);
});

test("a route of Pro at an address of the main Worker is judged as the one it was, with the switch on and off", async () => {
  const WAS = "/api/pro/dir-listings"; let same = 0, closed = 0; assert.deepEqual(MOVED_PREFIXES.map(proName), [WAS]); for (const path of MOVED_PREFIXES) { assert.ok(PRO_API_PREFIXES.includes(path)); assert.equal(proName(`${path}/`), WAS); } assert.equal(proName("/api/negocio/menu"), "/api/negocio/menu"); assert.equal(PRO_API_PREFIXES.length, 1 + MOVED_PREFIXES.length);
  for (const turn of [on, off]) { await turn(); for (const mode of ["all", "admins"]) for (const method of ["GET", "POST"]) for (const ws of [null, "owner", "closed"]) for (const who of ["owner", "member", "viewer", "removed", "stranger", "siteAdmin", "adminNoStep", "stepMissing", null]) for (const headers of [{}, { "x-pro-workspace-owner": ID.owner, "x-pro-workspace-role": "admin" }]) {
    const o = { mode, method, ws, headers, gate: "proActor" }, was = await ask(who, { ...o, path: WAS }), now = await ask(who, { ...o, path: MOVED_PREFIXES[0] }); assert.deepEqual(now, was, JSON.stringify([who, o])); same++; if (mode === "admins" && now.said.status === 404) closed++;
  } }
  assert.ok(same > 200 && closed > 100, `${same} ${closed}`); await on(); await ask("member", { ws: "owner", path: MOVED_PREFIXES[0] }); assert.equal((await pg.query("select path from notes order by n desc limit 1")).rows[0].path, WAS, "the activity of the team keeps the name it had");
});

test("each request asks again: a member removed, an account disabled or a grant ended count in the next one", async () => {
  assert.equal((await ask("member", { ws: "owner" })).said.status, undefined); await pg.query("delete from team where member=$1 and owner=$2", [ID.member, ID.owner]); assert.equal((await ask("member", { ws: "owner" })).said.status, 403);
  assert.equal((await ask("viewer", { ws: "owner" })).said.status, undefined); await pg.query("update pro_memberships set status='inactive' where user_id=$1", [ID.owner]); assert.equal((await ask("viewer", { ws: "owner" })).said.status, 403);
  await pg.query("update pro_memberships set status='active' where user_id=$1", [ID.owner]); assert.equal((await ask("owner")).said.status, undefined); await pg.query("update profiles set is_disabled=true where id=$1", [ID.owner]); assert.equal((await ask("owner")).said.status, 403); assert.equal((await ask("viewer", { ws: "owner" })).said.status, 403);
});

test("how many: a member 1 and the accounts server, the team of the site one time each", async () => {
  await off(); const before = {}, now = {}; const kinds = { owner: ["owner", {}], member: ["member", { ws: "owner" }], admin: ["siteAdmin", { mode: "admins" }] }; for (const [k, a] of Object.entries(kinds)) before[k] = (await ask(...a)).calls.length;
  await on(); for (const [k, a] of Object.entries(kinds)) { const r = await ask(...a); now[k] = r.calls.length; assert.equal(r.calls.filter((c) => c === "GET auth:user").length, 1, k); }
  assert.deepEqual(now, { owner: 2, member: 2, admin: 2 }); for (const k of Object.keys(now)) assert.ok(before[k] >= 5, `${k}: ${before[k]}`);
});

test("the header of the answer: whatever the browser sends is thrown away, and one of another account, old or altered is not believed", async () => {
  const app = APPS.all, H = app.PRO_WS_HEADERS.known; assert.equal(H, "x-pro-request-known");
  const known = { account: ID.stranger, profile: { role: "professional", is_disabled: false, is_provider: true }, banned: false, grant: { status: "active", expires_at: null }, module: null }, key = await crypto.subtle.importKey("raw", new TextEncoder().encode("ccr-pro-known-v1:service"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sealed = async (o) => { const t = btoa(JSON.stringify(o)); return `${t}.${Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(t))).toString("hex")}`; };
  // Even well signed, coming from outside it does not pass the middleware: with the question on and off.
  const good = await sealed({ at: Date.now(), person: ID.stranger, known }); assert.equal((await ask("stranger", { headers: { [H]: good } })).said.status, 403); await scope("all"); assert.equal((await ask("stranger", { headers: { [H]: good } })).said.status, 403); variable("0", "0"); assert.equal((await ask("stranger", { headers: { [H]: good } })).said.status, 403); await on();
  // Inside, behind the middleware: the signature, the age and the account.
  const inside = async (value, who = "stranger") => { const r = await serve(app, { path: "/api/pro/x", headers: { [H]: value }, cookies: net.cookies(TOKEN[who]) }, async (req) => { const v = await app.proApiAccess(req); return v.error ?? v; }, { middleware: false }); return r.status ?? "in"; };
  assert.equal(await inside(good), "in", "this is what the middleware's own does"); const [t, s] = good.split(".");
  for (const bad of [`${t}.${"0".repeat(s.length)}`, `${btoa(JSON.stringify({ at: Date.now() + 1, person: ID.stranger, known }))}.${s}`, t, `.${s}`, "x", await sealed({ at: Date.now() - 11_000, person: ID.stranger, known }), await sealed({ at: Date.now() + 60_000, person: ID.stranger, known }), await sealed({ at: Date.now(), person: ID.stranger, known: { ...known, account: ID.owner } })]) assert.equal(await inside(bad), 403, bad.slice(0, 30));
  assert.equal(await inside(good, "removed"), 403, "another person's");
});

test("it is used once: a second check in the same request asks the database", async () => { const r = await ask("owner", { twice: true }); assert.equal(asked(r, GATE), 1); assert.ok(r.calls.filter((c) => /rest:/.test(c) && c !== GATE).length >= 1); });

test("without an answer the questions of today are asked: off in either place, function missing, failing or odd", async () => {
  await off(); const today = {}; for (const [who, ws] of [["owner"], ["member", "owner"], ["removed", "owner"], ["siteAdmin"], ["adminNoStep"]]) today[who] = (await ask(who, { ws })).said;
  const same = async (why, gateAsked, ws = true) => { for (const [who, w] of [["owner"], ["member", "owner"], ["removed", "owner"], ["siteAdmin"], ["adminNoStep"]]) { if (w && !ws) continue; const r = await ask(who, { ws: w }); assert.deepEqual(r.said, today[who], `${why} · ${who}`); assert.equal(asked(r, GATE), gateAsked, `${why} · ${who} ${r.calls}`); assert.equal(r.notes, who === "member" ? 1 : 0, why); } };
  await scope("gate"); for (const v of ["0", "", "true"]) { variable("1", v); await same(`variable ${v}`, 0); }
  variable("1", "1"); for (const v of ["off", "all"]) { await scope(v); await same(`scope ${v}`, 1); } await scope("gate");
  const real = (await pg.query("select pg_get_functiondef('pro_request_gate'::regproc) d")).rows[0].d;
  // It fails at the end, with the note already written: the database undoes it.
  await pg.exec(real.replace(/return jsonb_build_object\('on',true,'person'/, "raise exception 'x';$&")); await same("it fails", 1); await pg.exec(real);
  // Odd: with nobody's business it asks as always.
  for (const odd of [null, 7, {}, { on: true }, { on: true, person: null, enough: true, team: null, business: null }, { on: true, person: { on: true, account: ID.otherOwner, profile: { role: "admin", is_disabled: false, is_provider: true }, banned: false, grant: null, module: null }, enough: true, team: null, business: null }]) { tamper = (p, a) => (p === "rpc/pro_request_gate" ? Response.json(odd) : a); await same(JSON.stringify(odd), 1, false); }
  tamper = null; await pg.exec("drop function pro_request_gate(uuid,uuid,text,text,boolean,boolean,boolean)"); await same("missing", 1);
});

test("the answer is lost on the way back: working for another it is refused as when that question fails, and the note is not written twice", async () => {
  tamper = (p, a) => { if (p === "rpc/pro_request_gate") throw new TypeError("network"); return a; }; const r = await ask("member", { ws: "owner" });
  assert.equal(r.said.status, 503); assert.equal(asked(r, TEAM), 0); assert.equal(r.notes, 1, "the one that did arrive"); tamper = (p, a) => (p === "rpc/pro_request_gate" ? Response.json({ on: true, person: null }) : a); const odd = await ask("member", { ws: "owner" }); assert.deepEqual([odd.said.status, odd.notes, asked(odd, TEAM)], [503, 1, 0], "an odd answer is the same");
  tamper = (p, a) => { if (p === "rpc/pro_request_gate") throw new TypeError("network"); return a; }; assert.equal((await ask("owner")).said.status, undefined, "alone nothing was written: it asks as always");
});

test("the functions: only the server, off says nothing, and the second step is the one of today", async () => {
  const q = async (who, second = false, owner = null) => (await pg.query("select pro_request_gate($1,$2,'GET','/api/pro/x',$3,$3,false) r", [who, owner, second])).rows[0].r;
  for (const role of ["anon", "authenticated"]) for (const call of [`pro_request_gate('${ID.owner}',null,'GET','/',true,true,false)`, `pro_first_step_is_enough('${ID.owner}')`, `pro_request_permission('${ID.owner}')`]) { await pg.exec(`set role ${role}`); await assert.rejects(pg.query(`select ${call}`), /permission denied/, `${role} ${call}`); await pg.exec("reset role"); }
  for (const f of ["pro_request_gate", "pro_first_step_is_enough"]) assert.ok((await pg.query("select proconfig::text c from pg_proc where proname=$1", [f])).rows[0].c.includes("search_path"), f);
  const enough = {}; for (const who of ["owner", "member", "siteAdmin", "adminNoStep", "adminClosed", "stepMissing", "noProfile", "adminClosedPlain"]) enough[who] = (await q(ID[who])).enough; assert.deepEqual(enough, { owner: true, member: true, siteAdmin: false, adminNoStep: false, adminClosed: false, stepMissing: false, noProfile: true, adminClosedPlain: true }); assert.equal((await q(ID.siteAdmin, true)).enough, true);
  const n = await notes(); assert.equal((await q(ID.stepMissing, false, ID.owner)).team, null, "refused before: no role is asked"); assert.equal((await q(ID.member, false, ID.owner)).team.allowed, true); assert.equal(await notes(), n + 1);
  for (const v of ["off", "all"]) { await scope(v); assert.deepEqual(await q(ID.owner), { on: false }); } await assert.rejects(pg.query("select pro_request_gate(null,null,'GET','/',true,true,false)"), /Invalid request/); await assert.rejects(scope("otra"), /check/);
  assert.equal((await pg.query("select count(*)::int n from pg_proc where proname='pro_request_gate' and prosecdef")).rows[0].n, 0);
});

test("927 leaves the switch as it was, and its undo leaves what 851 had, with `gate` back to `all`", async () => {
  await pg.exec(read("docs/infra/rollback/927_pro_request_gate.sql")); assert.equal((await pg.query("select v from pro_permission_state where k='scope'")).rows[0].v, "all"); await assert.rejects(scope("gate"), /check/);
  const strip = async () => (await pg.query("select count(*)::int n from pg_proc where proname in('pro_request_gate','pro_first_step_is_enough')")).rows[0].n; assert.equal(await strip(), 0); assert.equal((await ask("member", { ws: "owner" })).said.status, undefined, "and everything answers");
});

test("the switch is in the known list, and nothing sets it by itself", () => { assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /PRO_PERMISSION_GATE/); });
