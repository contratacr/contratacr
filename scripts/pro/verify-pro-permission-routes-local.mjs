// LOCAL ONLY. The permission of /api/pro in one question (docs/infra/pro-permiso-una-pregunta.md), route by route: the real middleware and the
// real handler of every method of every route, for a matrix of people, over a local Postgres that has every migration of supabase/migrations
// behind a local PostgREST. Each request is served twice, as today and with the one question answering, and the two answers must be the same:
// same status and same body; and a request that is refused must write nothing, anywhere in the database.
//
// It needs three things that only a local rehearsal has, and refuses anything that is not loopback:
//   PRO_PERMISSION_REST_URL=http://127.0.0.1:<port>   a PostgREST over that database
//   PRO_PERMISSION_DB_CONTAINER=<name>                the container of that Postgres (psql inside it seeds the people)
//   PRO_PERMISSION_KEYS=<file>                        { private, public, service }: the ES256 pair PostgREST trusts, and its service key
//   node scripts/pro/verify-pro-permission-routes-local.mjs [--modes=all,admins] [--only=<route prefix>] [--gate] [--keep] [--list]
//   --keep: the people stay, for measure-pro-requests-local.mjs.
//   --gate: the other side is the question of the middleware (section 9, migration 927), not only the one of the route (851).
// The accounts server is made here (tests/direct-chat/_pro-permiso.mjs). No hosted project is ever addressed: every other address throws.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { network, proBundle, proRoutes, serve, uid } from "../../tests/direct-chat/_pro-permiso.mjs";

const { PRO_PERMISSION_REST_URL: REST, PRO_PERMISSION_DB_CONTAINER: CONTAINER, PRO_PERMISSION_KEYS: KEYS } = process.env;
if (!REST || !CONTAINER || !KEYS) { console.error("Local only: set PRO_PERMISSION_REST_URL, PRO_PERMISSION_DB_CONTAINER and PRO_PERMISSION_KEYS (see the head of this file)."); process.exit(2); }
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(REST) || !/^[a-z0-9_-]+$/.test(CONTAINER)) { console.error("Refusing a database that is not loopback."); process.exit(2); }
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const real = globalThis.fetch, keys = JSON.parse(readFileSync(KEYS, "utf8"));
console.error = console.warn = () => {};

function sql(text) {
  const r = spawnSync("docker", ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"], { input: text, encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr.slice(-600));
  return r.stdout.trim();
}
const service = { apikey: keys.service, Authorization: `Bearer ${keys.service}`, "Content-Type": "application/json" };
const ask = async (fn, args = {}) => { const r = await real(`${REST}/rpc/${fn}`, { method: "POST", headers: service, body: JSON.stringify(args) }); if (!r.ok) throw new Error(`${fn}: ${await r.text()}`); return r.json(); };

// ── The people ──────────────────────────────────────────────────────────────
const P = Object.fromEntries(["owner", "teamAdmin", "manager", "member", "readOnly", "exMember", "invited", "memberClosed", "linkedClient", "client", "closed", "suspended", "noPro", "expired", "siteAdmin", "siteAdminNoStep", "otherOwner"].map((n, i) => [n, uid(7100 + i)]));
const totp = [{ factor_type: "totp", status: "verified" }];
// who → [what the browser carries, ...]: `ws` is the business the person chose to work in (the cookie of Equipo).
const PEOPLE = {
  owner: {}, teamAdmin: { ws: P.owner }, manager: { ws: P.owner }, member: { ws: P.owner }, readOnly: { ws: P.owner }, exMember: { ws: P.owner }, invited: { ws: P.owner }, memberClosed: { ws: P.owner },
  linkedClient: {}, client: {}, closed: {}, suspended: {}, noPro: {}, expired: {}, siteAdmin: { factors: totp, mfa: true }, siteAdminNoStep: { factors: totp },
  otherOwner: {}, otherOwnerInTheFirst: { as: "otherOwner", ws: P.owner }, memberOfSuspended: { as: "member", ws: P.suspended }, nobody: { none: true },
};
function seed() {
  const ids = Object.values(P), list = ids.map((id) => `'${id}'`).join(",");
  sql(`
   delete from auth.users where id in(${list});
   insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
    select id::uuid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','persona'||row_number() over()||'@example.test','',now(),'{}','{"full_name":"Persona de prueba"}',now(),now() from unnest(array[${list}]) id;
   insert into public.profiles(id,full_name,email) select u.id,'Persona de prueba',u.email from auth.users u where u.id in(${list}) on conflict(id) do nothing;
   update public.profiles set role='client',is_provider=false,is_disabled=false where id in(${list});
   update public.profiles set role='professional',is_provider=true where id in('${P.owner}','${P.closed}','${P.suspended}','${P.noPro}','${P.expired}','${P.otherOwner}');
   update public.profiles set role='admin' where id in('${P.siteAdmin}','${P.siteAdminNoStep}');
   update public.profiles set is_disabled=true where id in('${P.closed}','${P.memberClosed}');
   insert into public.professionals(profile_id,category_id,bio,whatsapp,provincia_id,canton_id,slug,business_name,is_banned)
    select id::uuid,(select id from public.categories order by id limit 1),'Prueba','+50600000000',(select provincia_id from public.cantones order by id limit 1),(select id from public.cantones order by id limit 1),'prueba-permiso-'||right(id,4),'Negocio de prueba',id='${P.suspended}'
    from unnest(array['${P.owner}','${P.closed}','${P.suspended}','${P.noPro}','${P.expired}','${P.otherOwner}']) id;
   insert into public.pro_memberships(user_id,status,expires_at) values('${P.owner}','active',null),('${P.closed}','active',null),('${P.suspended}','active',null),('${P.otherOwner}','active',now()+interval '30 days'),('${P.expired}','active',now()-interval '1 day');
   insert into public.pro_company_members(owner_id,member_user_id,member_name,role,active) values
    ('${P.owner}','${P.teamAdmin}','Administración','admin',true),('${P.owner}','${P.manager}','Gerencia','manager',true),('${P.owner}','${P.member}','Miembro','member',true),('${P.owner}','${P.readOnly}','Solo lectura','read_only',true),
    ('${P.owner}','${P.exMember}','Ex miembro','member',false),('${P.owner}','${P.memberClosed}','Cuenta cerrada','member',true),('${P.suspended}','${P.member}','Miembro','member',true);
   insert into public.pro_company_invites(owner_id,id,email,role,token_sha256,expires_at,draft_subject,draft_body)
    select '${P.owner}',gen_random_uuid(),email,'member',encode(sha256('prueba'::bytea),'hex'),now()+interval '7 days','Invitación','Invitación' from auth.users where id='${P.invited}';`);
  // A customer linked to the business: a request of an appointment of theirs. Best effort: the gates do not depend on it.
  try { sql(`insert into public.pro_appointment_requests(id,professional_id,owner_id,client_user_id,client_name,professional_name,service,duration_minutes,location_kind)
    select gen_random_uuid(),(select id from public.professionals where profile_id='${P.owner}'),'${P.owner}','${P.linkedClient}','Cliente','Negocio de prueba','Visita',60,'agree';`); return true; } catch (e) { return String(e.message).split("\n")[0]; }
}

// ── The run ─────────────────────────────────────────────────────────────────
const routes = proRoutes().filter((r) => !arg("only") || r.startsWith(arg("only")));
if (process.argv.includes("--list")) { console.log(routes.join("\n")); process.exit(0); }
const linked = seed();
sql("create or replace function public.permiso_prueba_xmax() returns bigint language sql as $$ select txid_snapshot_xmax(txid_current_snapshot())::bigint $$;grant execute on function public.permiso_prueba_xmax() to service_role;create or replace function public.permiso_prueba_notas() returns bigint language sql as $$ select count(*) from public.pro_company_team_activity $$;grant execute on function public.permiso_prueba_notas() to service_role;notify pgrst,'reload schema';");
await new Promise((r) => setTimeout(r, 1500));
const privateKey = await crypto.subtle.importKey("jwk", keys.private, { name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]), publicKey = await crypto.subtle.importKey("jwk", { ...keys.public, key_ops: ["verify"] }, { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);
const net = await network({
  keys: { privateKey, publicKey }, serviceKey: keys.service,
  roleOf: async (id) => (await (await real(`${REST}/profiles?select=role&id=eq.${id}`, { headers: service })).json())[0]?.role,
  rest: (path, url, init) => real(`${REST}/${path}${url.search}`, { method: init.method, headers: init.headers, body: init.body }),
});
const bundle = await proBundle(routes), TOKEN = {};
for (const [name, p] of Object.entries(PEOPLE)) { if (p.none) continue; const id = P[p.as ?? name]; net.people.set(id, { factors: p.factors }); TOKEN[name] = await net.token(id, { mfa: p.mfa }); }
const scope = (v) => sql(`update public.pro_permission_state set v='${v}' where k='scope';`);
const xmax = () => ask("permiso_prueba_xmax");
// The detector of writes detects one: otherwise "wrote nothing" would mean nothing.
{ const a = await xmax(); sql("update public.pro_permission_state set updated_at=now() where k='scope';"); assert.notEqual(await xmax(), a, "a write must be seen"); const b = await xmax(); await ask("pro_request_permission", { p_account: P.owner }); assert.equal(await xmax(), b, "a reading must not"); }
/** Ids, moments and nonces that are new in every answer. */
const steady = (body) => body.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<id>").replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})/g, "<moment>").replace(/nonce-?[="']?[A-Za-z0-9+/=_-]{8,}/g, "<nonce>");
const GATE = process.argv.includes("--gate"), ON = GATE ? "gate" : "all", ONE = GATE ? "POST rest:rpc/pro_request_gate" : "POST rest:rpc/pro_request_permission";
const notes = () => (GATE ? ask("permiso_prueba_notas") : 0);
const FAMILIES = { pagos: /^(invoice-|payment-|pay$|credit|payables|cash-flow|income-statement|finance-reports|accounting|einvoice|expense|allowance|work-billing|work-invoices|work-costs|work-budget|work-profitability|reports|purchase-order|po-portal|online-payments|client-statement|client-finances|client-balance)/, equipo: /^(team|team-roles|team-task-|workspace|company-folder-access)/, archivos: /(file|photo|files|upload|attachment)/, exportaciones: /(export|print|accounting|reports|statement|import)/ };

const report = { requests: 0, compared: 0, refused: 0, differences: [], stateDependent: [], wroteWhenRefused: [], writesTodayToo: [], reached: new Set(), methods: new Set(), byStatus: {}, families: Object.fromEntries(Object.keys(FAMILIES).map((f) => [f, new Set()])), answeredByOne: 0, questions: { today: 0, one: 0 } };
async function once(app, route, method, who, on, query = "") {
  process.env.PRO_PERMISSION_ONE_QUESTION = on ? "1" : "0"; process.env.PRO_PERMISSION_GATE = on && GATE ? "1" : "0"; net.calls.length = 0;
  const p = PEOPLE[who], handler = app.routes[route][method];
  let r;
  try { r = await serve(app, { path: `/api/pro/${route}${query}`, method, cookies: net.cookies(TOKEN[who], p.ws), body: method === "GET" ? undefined : {} }, (req) => handler(req, { params: Promise.resolve({}) })); }
  catch (error) { r = { by: "throw", status: 599, body: String(error?.message ?? error).slice(0, 200) }; }
  report.requests++;
  return { by: r.by, status: r.status, body: steady(r.body ?? ""), calls: [...net.calls] };
}
// A route that checks its address before the account never reaches the permission with a bare request: the first of these with which the
// owner does reach it is used for everybody.
const SHAPES = ["", "?workId=w1", `?id=${uid(1)}`, `?workId=w1&id=${uid(1)}`, `?estimateId=${uid(1)}`, `?requestId=${uid(1)}`, "?view=list", "?view=summary", `?workId=w1&view=list`, `?placeId=${uid(1)}`, `?listingId=${uid(1)}`];
async function shapeOf(app, route, method) { for (const q of SHAPES) if ((await once(app, route, method, "owner", true, q)).calls.includes(ONE)) return q; return ""; }
const same = (a, b) => a.status === b.status && a.body === b.body && a.by === b.by;

const started = Date.now();
for (const mode of (arg("modes") ?? "all,admins").split(",")) {
  const app = bundle.load({ PRO_ACCESS: mode });
  sql(`update public.pro_permission_state set v='${ON}' where k='scope';`);
  for (const route of routes) for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"].filter((m) => typeof app.routes[route][m] === "function")) {
    report.methods.add(`${method} ${route}`);
    const query = await shapeOf(app, route, method);
    for (const who of Object.keys(PEOPLE)) {
      const name = `${mode} · ${method} ${route} · ${who}`, before = await xmax(), n0 = await notes();
      const today = await once(app, route, method, who, false, query), middle = await xmax(), n1 = await notes(), one = await once(app, route, method, who, true, query), end = await xmax(), n2 = await notes();
      // The note that a role leaves in the activity of the business: with both the same, neither lost nor twice.
      if (n2 - n1 !== n1 - n0) report.differences.push({ name, notes: [n1 - n0, n2 - n1] }); report.notes = (report.notes ?? 0) + n2 - n0;
      report.compared++; report.byStatus[today.status] = (report.byStatus[today.status] ?? 0) + 1;
      report.questions.today += today.calls.filter((c) => c.includes("rest:")).length; report.questions.one += one.calls.filter((c) => c.includes("rest:")).length;
      if (one.calls.includes(ONE)) { report.answeredByOne++; report.reached.add(`${method} ${route}`); for (const [f, re] of Object.entries(FAMILIES)) if (re.test(route)) report.families[f].add(`${method} ${route}`); }
      if (!same(today, one)) {
        // A request that changed something may be answered differently the second time, whoever asks: ask as today once more before calling it a difference.
        const again = await once(app, route, method, who, false, query);
        if (same(again, one)) report.stateDependent.push(name); else { const more = await once(app, route, method, who, true, query); if (same(more, again)) report.stateDependent.push(name); else report.differences.push({ name, today: [today.status, today.by, today.body.slice(0, 160)], one: [one.status, one.by, one.body.slice(0, 160)] }); }
      }
      // Refused by the permission: nothing may have been written by either. A number that moved is looked at again, alone: other work of the database moves it too.
      if ([401, 403, 404].includes(today.status) && today.status === one.status) {
        report.refused++;
        if (middle !== before || end !== middle) {
          const wrote = {};
          for (const on of [false, true]) { let moved = 0; for (let i = 0; i < 3; i++) { const a = await xmax(); await once(app, route, method, who, on, query); if (await xmax() !== a) moved++; } wrote[on] = moved === 3; }
          // What already writes today while refusing (the note of the team gate, a webhook that keeps what it received) is listed apart: it is not of this change.
          if (wrote.true && !wrote.false) report.wroteWhenRefused.push(name); else if (wrote.true || wrote.false) report.writesTodayToo.push(name);
        }
      }
    }
  }
  console.log(`${mode}: ${report.compared} comparisons so far, ${Math.round((Date.now() - started) / 1000)} s`);
}
scope("off");
sql(`drop function if exists public.permiso_prueba_xmax();drop function if exists public.permiso_prueba_notas();${process.argv.includes("--keep") ? "" : `delete from auth.users where id in(${Object.values(P).map((id) => `'${id}'`).join(",")});`}notify pgrst,'reload schema';`);

const never = [...report.methods].filter((m) => !report.reached.has(m));
console.log(JSON.stringify({
  routes: routes.length, methods: report.methods.size, people: Object.keys(PEOPLE).length, linkedClient: linked, requests: report.requests, comparisons: report.compared,
  refusedByPermission: report.refused, answersByStatus: report.byStatus, comparisonsAnsweredByTheOneQuestion: report.answeredByOne, methodsWhereTheOneQuestionWasAsked: report.reached.size,
  families: Object.fromEntries(Object.entries(report.families).map(([f, s]) => [f, s.size])), questionsToTheDatabase: report.questions,
  differences: report.differences, dependOnWhatAnEarlierRequestChanged: report.stateDependent.length, wroteWhenRefused: report.wroteWhenRefused, refusedButWritesTodayToo: Object.entries(report.writesTodayToo.reduce((m, n) => { const k = n.split(" · ")[1]; (m[k] ??= new Set()).add(n.split(" · ")[2]); return m; }, {})).map(([k, v]) => `${k}: ${[...v].join(", ")}`),
  methodsThatNeverAskTheOneQuestion: never.length, seconds: Math.round((Date.now() - started) / 1000),
}, null, 1));
if (process.argv.includes("--never")) console.log(never.join("\n"));
if (report.stateDependent.length) console.log("depend on state:", report.stateDependent.slice(0, 40).join(" | "));
assert.deepEqual(report.differences, [], "the answer with one question must be the answer of today");
assert.deepEqual(report.wroteWhenRefused, [], "a refused request writes nothing");
assert.ok(report.answeredByOne > 0, "the one question was never asked: is 851 applied?");
console.log("PASS: every answer with the one question is the answer of today, and no refused request wrote anything. Local database only.");
