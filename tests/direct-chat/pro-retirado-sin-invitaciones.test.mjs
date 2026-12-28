// Run: node --test tests/direct-chat/pro-retirado-sin-invitaciones.test.mjs
// Migration 929 over the real tables and functions of 295 and 307: whoever is taken out of a business loses its invitations to single jobs, and nobody else loses anything.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createTable } from "./_pro-account.mjs";

const read = (f) => readFileSync(f, "utf8"), M295 = read("supabase/migrations/295_pro_04_work_files.sql"), M307 = read("supabase/migrations/307_pro_16_catalog_clipper.sql"), M929 = read("supabase/migrations/929_member_jobs_end.sql"), UNDO = read("docs/infra/rollback/929_member_jobs_end.sql");
const fn = (text, name) => { const a = text.indexOf(`create or replace function public.${name}(`); assert.ok(a >= 0, name); const q = /\$\w*\$/.exec(text.slice(a))[0], b = text.indexOf(q, text.indexOf(q, a) + q.length); return `${text.slice(a, text.indexOf(";", b) + 1)}\n`; };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, W = id(1), Z = id(2), ROLES = { admin: id(11), manager: id(12), member: id(13), read_only: id(14) }, GUEST = id(20), hash = (x) => createHash("sha256").update(x).digest("hex"), mail = (u) => `p${Number(u.slice(-4))}@correo.test`;
const pg = new PGlite(), q = async (s, v) => (await pg.query(s, v)).rows; after(() => pg.close());
await pg.exec(`create role anon;create role authenticated;create role service_role;create table profiles(id uuid primary key,full_name text,email text,is_disabled boolean default false);create table professionals(profile_id uuid,business_name text);
  create table pro_work(user_id uuid,id text,primary key(user_id,id));create table pro_work_tasks(id uuid,owner_id uuid,work_id text,title text,status text,revision integer,archived boolean,updated_at timestamptz);
  create function pro_private_work_tools_enabled(uuid) returns boolean language sql as 'select true';create function pro_appointment_enabled(uuid) returns boolean language sql as 'select true';`);
for (const t of ["pro_team_invites", "pro_team_grants", "pro_team_comments", "pro_team_events", "pro_team_actions", "pro_company_members", "pro_company_invites", "pro_company_team_actions", "pro_company_team_events"]) await pg.exec(createTable(t));
await pg.exec(["pro_team_name", "pro_team_invite_json", "pro_team_grant_json", "pro_team_context"].map((n) => fn(M295, n)).join("") + ["pro_role_allows", "pro_role_of", "pro_role_require", "pro_company_member_json", "pro_company_invite_json", "pro_company_team_mutate"].map((n) => fn(M307, n)).join(""));
await pg.exec(`create function pro_work_task_json(pro_work_tasks) returns jsonb language sql as 'select null::jsonb';create function pro_team_task_json(pro_work_tasks) returns jsonb language sql as 'select null::jsonb';create function pro_team_comment_json(pro_team_comments) returns jsonb language sql as 'select null::jsonb';${fn(M295, "pro_team_mutate")}`);
for (const u of [W, Z, GUEST, ...Object.values(ROLES)]) await q("insert into profiles values($1,$2,$3)", [u, `Persona ${u.slice(-2)}`, mail(u)]);
for (const [o, w] of [[W, "uno"], [W, "dos"], [Z, "uno"]]) await q("insert into pro_work values($1,$2)", [o, w]);

const company = async (actor, input, email = null) => (await q("select pro_company_team_mutate($1,$2,$3) r", [actor, { actionId: randomUUID(), ...input }, email]))[0].r, jobs = async (actor, input, email = null) => (await q("select pro_team_mutate($1,$2,$3) r", [actor, { actionId: randomUUID(), ...input }, email]))[0].r;
/** Joins the business with that role, or a single job; each time with a new code. */
const join = async (owner, who, role) => { const code = hash(randomUUID()); await company(owner, { action: "invite", codeHash: code, email: mail(who), locale: "es", role }); return (await company(who, { action: "accept", codeHash: code }, mail(who))).member; };
const invite = async (owner, who, work) => { const code = hash(randomUUID()); await jobs(owner, { action: "invite", codeHash: code, email: mail(who), role: "contributor", workId: work }); return code; }, accept = async (who, code) => (await jobs(who, { action: "accept", codeHash: code }, mail(who))).grant;
const opens = (who, grant) => q("select pro_team_context($1,$2,false)", [who, grant.id]).then(() => true, (e) => { assert.equal(e.code, "42501"); return false; });
const out = async (owner, who, leave) => { const [m] = await q("select id,revision from pro_company_members where owner_id=$1 and member_user_id=$2", [owner, who]); return company(leave ? who : owner, { action: leave ? "leave" : "remove", memberId: m.id, revision: m.revision, ...(leave ? { ownerId: owner } : {}) }); };

test("before 929, and after its undo, the invitations to single jobs stay", async () => {
  const who = ROLES.member; await join(W, who, "member"); const g = await accept(who, await invite(W, who, "uno")); await out(W, who); assert.equal(await opens(who, g), true);
  await pg.exec(M929); const now = async () => (await q("select pg_get_functiondef('pro_company_team_mutate(uuid,jsonb,text)'::regprocedure) d"))[0].d, once = await now(); await pg.exec(M929); assert.equal(await now(), once, "twice is once"); assert.equal(await opens(who, g), true, "by itself it changes nobody");
  await pg.exec(UNDO); await pg.exec(UNDO); await join(W, who, "member"); await out(W, who); assert.equal(await opens(who, g), true); await pg.exec(M929); await jobs(W, { action: "revoke", grantId: g.id, revision: (await q("select revision r from pro_team_grants where id=$1", [g.id]))[0].r, workId: "uno" });
});

for (const [role, who] of Object.entries(ROLES)) for (const leave of [false, true]) test(`${role}, ${leave ? "leaving" : "taken out"}: the jobs of that business end at once, the others do not`, async () => {
  await join(W, who, role); await join(Z, who, role); const [one, two, other] = [await accept(who, await invite(W, who, "uno")), await accept(who, await invite(W, who, "dos")), await accept(who, await invite(Z, who, "uno"))];
  for (const g of [one, two, other]) assert.equal(await opens(who, g), true);
  // Accepted for one job and invited again, and somebody who was never a member.
  await jobs(W, { action: "revoke", grantId: two.id, revision: two.revision, workId: "dos" }); const waiting = await invite(W, who, "dos"), elsewhere = await invite(Z, who, "uno"), guest = (await q("select 1 from pro_team_grants where owner_id=$1 and member_user_id=$2 and active", [W, GUEST])).length ? null : await accept(GUEST, await invite(W, GUEST, "uno"));
  const before = await q("select id,active,revision from pro_team_grants where member_user_id<>$1 or owner_id<>$2 order by id", [who, W]), code = await invite(W, GUEST, "dos"); await out(W, who, leave);
  assert.deepEqual([await opens(who, one), await opens(who, two), await opens(who, other)], [false, false, true]); assert.deepEqual(await q("select id,active,revision from pro_team_grants where member_user_id<>$1 or owner_id<>$2 order by id", [who, W]), before); if (guest) assert.equal(await opens(GUEST, guest), true);
  await assert.rejects(accept(who, waiting), { code: "42501" }); assert.deepEqual((await q("select token_sha256 t,status s from pro_team_invites where token_sha256=any($1) order by s", [[waiting, elsewhere, code]])).map((r) => [r.t, r.s]).sort(), [[waiting, "revoked"], [elsewhere, "pending"], [code, "pending"]].sort());
  // It is written down, by who did it.
  const notes = await q("select action,actor_id from pro_team_events where owner_id=$1 and (grant_id=$2 and action='revoke' or action='cancel_invite') order by at desc limit 2", [W, one.id]); assert.deepEqual(notes.map((n) => [n.action, n.actor_id]).sort(), [["cancel_invite", leave ? who : W], ["revoke", leave ? who : W]]);
  // Back in the business: the role, and none of the old ones; a new invitation does work.
  await join(W, who, role); assert.deepEqual([await opens(who, one), await opens(who, two)], [false, false]); await assert.rejects(accept(who, waiting), { code: "42501" });
  const again = await accept(who, await invite(W, who, "uno")); assert.equal(await opens(who, again), true); await out(W, who); await out(Z, who); assert.equal(await opens(who, again), false);
});

test("changing the role takes nothing away, and nobody else may take somebody out or call the function", async () => {
  const who = ROLES.member; const m = await join(W, who, "member"), g = await accept(who, await invite(W, who, "uno")); const c = await company(W, { action: "set_role", memberId: m.id, revision: m.revision, role: "read_only" }); assert.equal(await opens(who, g), true);
  for (const x of [Z, GUEST, who]) await assert.rejects(company(x, { action: "remove", memberId: m.id, revision: c.member.revision })); await assert.rejects(company(GUEST, { action: "leave", memberId: m.id, revision: c.member.revision, ownerId: W })); await assert.rejects(company(W, { action: "remove", memberId: m.id, revision: 1 })); assert.equal(await opens(who, g), true);
  for (const r of ["anon", "authenticated", "service_role"]) assert.equal((await q("select has_function_privilege($1,'pro_company_member_jobs_end(uuid,uuid,text,uuid)','execute') y", [r]))[0].y, r === "service_role", r);
});
