// Run: node --test tests/direct-chat/equipo-primero-d1.test.mjs
// What the team decides of a claim, a review and a report, first in the encrypted base (docs/infra/equipo-primero-d1.md): the real route with its real check of the administrator and of their second step,
// the real engine and readers (_sellado.mjs) over 277 and 986.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { ADMIN, ANA, EVA, LUIS, P, VARS, sealedSite } from "./_sellado.mjs";
import { d1, read, uid } from "./_d1-primero.mjs";

const ADMIN2 = uid(8), own = {
  "@/lib/supabase/server": "export const createClient=async()=>({auth:{getClaims:async()=>({data:{claims:globalThis.__who?.claims},error:null})}});",
  "next-intl/server": "export const getTranslations=async()=>(k)=>k,getLocale=async()=>'es';", "@/lib/directory/d1": "export const hideFromDirectoryCopy=async(r)=>{(globalThis.__hidden??=[]).push(r)},renewDirectoryPage=async()=>{},renewDirectoryPlace=async()=>{},readDirectoryCopy=async()=>null,directoryDatabase=async()=>null;",
  "@/lib/directory/place-request-notice": "export const notifyPlaceRequestDecision=async()=>{};",
};
const [REVIEW, ANSWERED, MINE, REPORT, REPORT2, CLAIM, DISPUTE, CODE] = [601, 602, 603, 611, 612, 621, 622, 623].map(uid), WHY = "Motivo reservado de la prueba", HASH = "a".repeat(64);
const review = (id, n, who, reply = null) => `insert into dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment${reply ? ",owner_reply,owner_reply_by,owner_reply_at,owner_reply_status" : ""}) values('${id}','${P(n)}','${who}','Persona Uno',4,'Muy bien'${reply ? `,'${reply}','${LUIS}',now(),'published'` : ""});`;
const claim = (id, n, who, method, more = "false") => `insert into dir_place_claims(id,place_id,claimant_id,method,is_dispute,expires_at) values('${id}','${P(n)}','${who}','${method}',${more},now()+interval '30 days');`;
const seed = `update profiles set role='admin' where id in('${ADMIN}','${ADMIN2}');insert into auth.mfa_factors values('${ADMIN}','totp','verified'),('${ADMIN2}','totp','verified');${review(REVIEW, 1, EVA)}${review(ANSWERED, 2, EVA, "Gracias por venir")}${review(MINE, 2, ADMIN)}
 ${[[REPORT, 1], [REPORT2, 2]].map(([id, n]) => `insert into dir_reports(id,place_id,kind,message,input_hash) values('${id}','${P(n)}','closed','Lleva meses cerrado','${HASH}');`).join("")}
 ${claim(CLAIM, 4, EVA, "document_review")}${claim(DISPUTE, 1, EVA, "document_review", "true")}${claim(CODE, 5, EVA, "phone_listed")}update dir_places set claim_status='claim_pending' where id='${P(4)}';`;
const b = await sealedSite(`export * as staff from './src/app/api/admin/directorio/route';`, own, { seed });
const { s, on, many, count, admin, waits, age, drain, asked, set, told, outside } = b, F = "dir_first_apply_team";
beforeEach(() => { globalThis.__hidden = []; return b.start(); }); after(() => s.pg?.close());
let n = 0; const next = () => uid(910000 + ++n);
const as = (id, { aal = "aal2", factor = true, sub = id } = {}) => ({ id, factors: factor ? [{ factor_type: "totp", status: "verified" }] : [], claims: { sub, aal, amr: aal === "aal2" ? [{ method: "totp", timestamp: 1 }] : [] } });
const decide = (body, who = as(ADMIN)) => b.call(who, b.app.staff.POST, { actionId: next(), ...body }), queue = async (q, who = as(ADMIN)) => (await b.call(who, b.app.staff.GET, null, { method: "GET", query: `?queue=${q}` })).body;
const hide = (reviewId = REVIEW, more = {}) => ({ kind: "review", reviewId, target: "review", decision: "hide", reason: WHY, expectedStatus: "published", ...more }), judgeClaim = (claimId = CLAIM, decision = "approve") => ({ kind: "claim", claimId, decision, reason: WHY }), report = (more = {}) => ({ kind: "report", reportId: REPORT, decision: "reject", reason: WHY, ...more });
const revision = async (k) => (await many(`select revision::int r from dir_places where id='${P(k)}'`))[0].r, log = () => many("select actor_id,kind,target_id,decision,reason from dir_moderation_log order by id"), refresh = async () => { await b.copies(); s.asked.length = 0; };

test("off, comparing and on: the same answers, the same rows and the same log, each with its reason", async () => {
  const seen = [];
  for (const mode of ["off", "zero", "compare", "1"]) {
    await b.start(); n = 0; if (mode !== "off") await on({ team: mode === "zero" ? "0" : mode }); const out = [], once = { actionId: next(), ...hide() };
    for (const f of [() => decide(once), () => decide(once), () => decide({ ...once, reason: "Otro motivo distinto" }), () => decide(hide()), () => decide(hide(REVIEW, { decision: "restore", expectedStatus: "hidden" })), () => decide(hide(REVIEW, { decision: "dismiss" })), () => decide(hide(ANSWERED, { target: "reply" })), () => decide(hide(REVIEW, { target: "reply" })), () => decide(hide(MINE)), () => decide(hide(next())),
      () => decide(hide(REVIEW, { reason: "x" })), async () => decide(report({ decision: "hide", revision: await revision(1) })), () => decide(report()), () => decide(report({ reportId: REPORT2, decision: "close", revision: 99 })), async () => decide(report({ reportId: REPORT2, decision: "fix", revision: await revision(2), place: { locality: "Centro" } })),
      () => decide(judgeClaim()), () => decide(judgeClaim()), () => decide(judgeClaim(CODE)), () => decide(judgeClaim(DISPUTE)), () => decide({ kind: "claim", claimId: CODE, decision: "reject" })]) { out.push(await f()); if (mode !== "off") await b.copies(); }
    const text = JSON.stringify([out, await log(), await many("select id,moderation_status,owner_reply_status,moderation_reason from dir_reviews order by id"), await many("select id,status,claim_status,revision from dir_places order by id"), await many("select id,status,reviewed_by from dir_place_claims order by id"), await many("select user_id,place_id,status from dir_place_managers order by place_id,user_id"), await many("select id,status,resolved_by from dir_reports order by id")]);
    seen.push(text); assert.equal(asked(F) > 0, mode === "1", mode); if (mode !== "off") assert.deepEqual(waits(), []);
    if (mode === "compare") assert.deepEqual([told("team_db_no"), Number(told("team_same")) > 9], [undefined, true]); if (mode === "1") assert.ok(!outside().includes(WHY));
  }
  assert.equal(new Set(seen).size, 1, seen.map((x) => x.slice(0, 3000)).join("\n\n"));
  assert.deepEqual(JSON.parse(seen[0])[0].map((r) => r.status), [200, 200, 400, 409, 200, 200, 200, 404, 403, 404, 400, 200, 409, 409, 200, 200, 409, 400, 200, 400]);
});

test("Supabase does not answer: it is told as saved, the log says it when it arrives, once, and whoever decided no longer sees it in the queue", async () => {
  await on(); const act = { actionId: next(), ...hide() }; s.next = ["down", "down", "down"];
  const r = await decide(act); assert.deepEqual([r.status, r.body], [200, { reviewId: REVIEW, status: "hidden", replyStatus: null, waits: true }]);
  assert.deepEqual([(await decide(judgeClaim())).body, (await decide(report({ decision: "remove", revision: await revision(1) }))).body.waits], [{ claimId: CLAIM, status: "approved", waits: true }, true]);
  assert.equal(waits().length, 3); assert.deepEqual(await log(), []); assert.equal(await count(`dir_reviews where moderation_status='hidden'`), 0); assert.ok(!outside().includes(WHY)); assert.deepEqual(globalThis.__hidden, [], "nothing leaves the site before it is decided there");
  s.next = Array(12).fill("down"); assert.deepEqual([(await queue("reports")).items.length, (await queue("claims")).items.map((c) => c.claimId)], [1, [DISPUTE]]); s.next = [];
  s.next = Array(4).fill("down"); assert.equal((await queue("reports", as(ADMIN2))).items.length, 2, "for the others it is still there"); s.next = ["down"]; assert.deepEqual(await decide(act), r, "another tap of it");
  s.next = []; age(); await drain(); await drain(); assert.deepEqual(waits(), []);
  assert.deepEqual((await log()).map((l) => [l.actor_id, l.kind, l.decision, l.reason]).sort(), [[ADMIN, "claim", "approve", WHY], [ADMIN, "review", "hide", WHY], [ADMIN, "report", "remove", WHY]].sort()); assert.equal(globalThis.__hidden.length, 3);
  assert.deepEqual(await many(`select user_id u,role from dir_place_managers where place_id='${P(4)}' and status='active'`), [{ u: EVA, role: "owner" }]); assert.equal(await count("notifications"), 0);
  // Done, and only the answer was lost.
  await refresh(); s.next = ["lost"]; assert.equal((await decide(hide(ANSWERED))).status, 200); age(); await drain(); assert.equal((await log()).length, 4); assert.deepEqual(waits(), []);
});

test("nobody without the second step decides or saves anything, and the base is not even opened", async () => {
  await on(); const before = JSON.stringify([await log(), await many("select * from dir_places order by id")]);
  const cases = { "no session": [null], "a person": [as(EVA)], "the owner of the business": [as(ANA)], "without the second step now": [as(ADMIN, { aal: "aal1" })], "who never registered it": [as(ADMIN, { factor: false })], "with the proof of another account": [as(ADMIN, { sub: ANA })], "a closed account": [as(ADMIN), "is_disabled=true"], "no longer an administrator": [as(ADMIN), "is_disabled=false,role='client'"] };
  for (const [who, [person, change]] of Object.entries(cases)) { if (change) await admin(`update profiles set ${change} where id='${ADMIN}'`); for (const x of [hide(), report(), judgeClaim()]) assert.equal((await decide(x, person)).status, 403, who); assert.equal((await b.call(person, b.app.staff.GET, null, { method: "GET", query: "?queue=claims" })).status, 403, who); }
  assert.deepEqual([waits(), asked(F)], [[], 0]); assert.equal(JSON.stringify([await log(), await many("select * from dir_places order by id")]), before);
});

test("what waits is looked at again when it arrives: whoever is no longer an administrator, is suspended or has no second step decides nothing, and hears it once", async () => {
  const changes = { "role='client'": ["update profiles set role='client'", "id"], suspended: ["update profiles set is_disabled=true", "id"], "second step": ["update auth.mfa_factors set status='unverified'", "user_id"] };
  for (const [what, [sql, key]] of Object.entries(changes)) {
    await b.start(); await on(); s.next = ["down"]; assert.equal((await decide(hide())).body.waits, true); await admin(`${sql} where ${key}='${ADMIN}'`); age(); await drain(); await drain();
    assert.deepEqual([await log(), waits(), await count("dir_reviews where moderation_status='hidden'")], [[], [], 0], what); assert.deepEqual(await many("select user_id u,title,data->>'link' link from notifications"), [{ u: ADMIN, title: "Una decisión no se aplicó", link: "/admin/directorio" }], what);
  }
});

test("two at once: two taps are one decision, and of two administrators over the same one stays", async () => {
  await on(); const act = { actionId: next(), ...hide() }, both = await Promise.all([decide(act), decide(act)]); assert.deepEqual(both.map((r) => r.status), [200, 200]); assert.equal((await log()).length, 1);
  await refresh(); const two = await Promise.all([decide(hide(ANSWERED)), decide(hide(ANSWERED), as(ADMIN2))]); assert.deepEqual(two.map((r) => r.status).sort(), [200, 409]); assert.equal((await log()).length, 2);
  // One that waits goes before what another one decides of the same.
  await refresh(); s.next = ["down"]; assert.equal((await decide(report())).body.waits, true); age(); assert.equal((await decide(report({ decision: "hide", revision: await revision(1) }), as(ADMIN2))).status, 409); assert.deepEqual((await log()).at(-1), { actor_id: ADMIN, kind: "report", target_id: REPORT, decision: "reject", reason: WHY });
  assert.equal((await decide({ ...act, reason: "La misma llave, otro motivo" })).status, 400);
});

test("Supabase answers with an error, refuses it later, or never takes it: nothing twice, nothing lost, and it is told", async () => {
  await on(); s.next = [() => ({ data: null, status: 500, error: { code: "XX000", message: "boom" } })]; assert.equal((await decide(hide())).body.waits, true); age(); await drain(); await drain(); assert.equal((await log()).length, 1); assert.deepEqual(waits(), []);
  await refresh(); s.next = ["down"]; assert.equal((await decide(report())).body.waits, true); await admin(`update dir_reports set status='rejected',resolved_at=now(),resolved_by='${ADMIN2}' where id='${REPORT}'`); age(); await drain(); await drain();
  assert.deepEqual(waits(), []); assert.deepEqual((await many("select title,message from notifications")).map((x) => [x.title, x.message.includes('"Soda Uno"')]), [["Una decisión no se aplicó", true]]); assert.equal((await log()).length, 1);
  // Put aside: it is told, it is seen again in the queue, and it holds nobody.
  await refresh(); const broken = () => ({ data: null, status: 500, error: { code: "XX000", message: "boom" } }); s.next = Array(20).fill(broken); assert.equal((await decide(judgeClaim())).body.waits, true); for (let i = 0; i < 13; i++) { age(); await drain(); }
  assert.deepEqual([waits()[0].parked, (await many("select title from notifications order by created_at")).at(-1).title], [1, "Algo que guardó está detenido"]); s.next = []; assert.ok((await queue("claims")).items.some((c) => c.claimId === CLAIM));
  assert.equal((await decide(judgeClaim(CLAIM, "reject"), as(ADMIN2))).status, 200);
});

test("what takes a business away from somebody, corrects it or has no copy goes to Supabase, and so does everything without its variable, its base, its key, 0010 or 986", async () => {
  const usual = async (what) => { const r = await decide(hide()); assert.equal(r.status, 200, what); assert.equal(r.body.waits, undefined, what); assert.deepEqual(waits(), [], what); assert.equal((await log()).length, 1, what); };
  await on(); for (const x of [judgeClaim(DISPUTE), report({ decision: "fix", revision: await revision(1), place: { locality: "Centro" } }), hide(MINE)]) await decide(x); assert.equal(asked(F), 0);
  await b.start(); await on({ vars: VARS.filter((v) => v !== "TEAM_D1_WRITE") }); await usual("without the variable"); await b.start(); await on(); process.env.QUEUES_D1_READ = process.env.REVIEWS_D1_READ = "0"; await usual("without the copies"); assert.equal(asked(F), 0);
  await b.start({ sql: false }); await on(); await usual("without 986"); await b.start(); await on(); globalThis.__keys = ""; await usual("without the key"); await b.start(); await on(); globalThis.__sealed.down = true; const r = await decide(hide()); assert.equal(r.status, 200); globalThis.__sealed.down = false;
  await b.start(); await on(); globalThis.__sealed.sql.exec(read("docs/infra/rollback/d1_contacto_0010_team_first.sql")); await usual("without 0010");
  // Going back with one that waits: it is sent, and the next one is as always.
  await b.start(); await on(); s.next = ["down"]; await decide(hide()); set("team", "0"); age(); await drain(); await drain(); assert.deepEqual([(await log()).length, waits()], [1, []]); s.asked.length = 0; await decide(report()); assert.equal(asked(F), 0);
});

test("986: only the three calls, only for the service, not after its time; and it goes and comes back", async () => {
  const call = async (f, input, actor = ADMIN, until = "now()+interval '1 minute'") => (await many(`select dir_first_apply_team('${f}','${actor}',$1::jsonb,${until}) r`, [JSON.stringify(input)]))[0].r, { kind: _, ...input } = { actionId: next(), ...hide() };
  assert.deepEqual([(await call("dir_place_mutate", input)).code, (await call("dir_admin_review_moderate", input, ANA)).hint, (await call("dir_admin_review_moderate", input, EVA)).ok], ["22023", "dir_team_access", false]); await assert.rejects(call("dir_admin_review_moderate", input, ADMIN, "now()-interval '1 second'"), /Too late/); assert.deepEqual(await log(), []);
  for (const role of ["anon", "authenticated"]) for (const f of ["dir_first_apply_team(text,uuid,jsonb,timestamptz)", "dir_team_second_step(uuid)"]) assert.equal((await many(`select has_function_privilege('${role}','${f}','execute') x`))[0].x, false);
  await s.pg.exec("reset role"); await s.pg.exec(read("docs/infra/rollback/986_team_decisions_from_d1.sql")); assert.equal(await count("pg_proc where proname in('dir_first_apply_team','dir_team_second_step')"), 0); await s.pg.exec(read("supabase/migrations/986_team_decisions_from_d1.sql")); assert.equal(await count("pg_proc where proname='dir_first_apply_team'"), 1);
  const c = d1(["0001_contact", "0002_more_kinds", "0003_quotes", "0004_sealed_writes", "0005_sealed_links", "0010_team_first"], "contacto"); c.sql.exec(read("docs/infra/rollback/d1_contacto_0010_team_first.sql")); assert.equal(c.sql.prepare("select count(*) n from contact_state where k like 'first:team%'").get().n, 0);
});
