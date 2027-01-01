// Run: node --test tests/pro-core/fuera.test.mjs
// Outside of /api/pro, where somebody does something as the business of another: its photos, its answers to reviews and to questions, what the public page shows them
// (docs/infra/negocio-en-objetos.md, section 6). Off, the database says the role, as always; on, only the object. The real routes, over a small double of the tables of the
// directory. No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { comparator, uid } from "./_comparador.mjs";
import { functions, states } from "./_equipo.mjs";
import { part } from "./_partes.mjs";
import { on, site } from "./_sitio.mjs";

process.env.DIR_ENABLED = "true"; const c = await comparator({ functions, states }); after(async () => { on(false); await c.stop(); await c.db.close(); });
const all = site(c), { who, down } = all, PLACE = uid(), REVIEW = uid(), QUESTION = uid(), dir = globalThis.__dir = { owner: null, author: null, managers: [], roles: true, wrote: [], asked: [], cookie: null, lost: false };
/** The client of the database for these routes: the role by the real functions, and of the directory only what is asked here. */
dir.db = {
  from(table) {
    const where = {}, row = () => (table === "dir_place_managers" ? (dir.managers.includes(where.user_id) ? { id: 1, place_id: PLACE } : null) : table === "dir_places" ? (where["dir_place_managers.user_id"] ? null : { id: PLACE, name: "Taller de Prueba", claim_status: "claimed" }) : table === "dir_reviews" ? { place_id: PLACE, author_id: dir.author }
      : table === "dir_questions" ? { author_id: dir.author, dir_places: { slug: "taller-de-prueba" } } : table === "profiles" ? { full_name: "Persona", is_disabled: false } : table === "dir_place_media" || table === "professionals" ? null : assert.fail(table));
    const b = { select: () => b, eq: (k, v) => { where[k] = v; return b; }, maybeSingle: async () => (table === "dir_reviews" && dir.lost ? { data: null, error: { code: "XX000" } } : { data: row(), error: null }) }; return b;
  },
  async rpc(fn, args) { dir.asked.push(fn); if (/^pro_role/.test(fn)) return all.db.rpc(fn, args); dir.wrote.push([fn, args.p_actor, args.p_member]); return { data: { ok: true }, error: null }; },
};
const FAKES = {
  "next/server": "export const after=(f)=>f(),NextResponse=Response,NextRequest=Request;",
  "@/lib/supabase/admin": "export const createAdminClient=()=>__dir.db;", "@/lib/supabase/get-user": `export const knownPerson=async()=>({id:${all.at}.who.person,open:true});export const safeGetUser=async()=>({id:${all.at}.who.person});`, "next/headers": "export const cookies=async()=>({get:()=>__dir.cookie?{value:__dir.cookie}:undefined});",
  "@/lib/directory/reply-write": "export const writeReply=async(db,a,m,b)=>db.rpc('dir_review_reply_write',{p_actor:a,p_member:m,p_input:b}),tellReplied=async()=>{};", "@/lib/data-d1": "export const areaWasFirst=()=>false,writeArea=async(_,f)=>f(),refreshAreas=async()=>{},queryArea=async()=>null,areaRead=()=>false,areaWrite=()=>false,settleArea=async()=>{};", "@/lib/directory/answer-write": "export const writeAnswer=0,answerArrives=0;", "@/lib/directory/community-write": "export const writeInPage=0,questionArrives=0;", "@/lib/directory/d1/questions": "export const readQuestions=(db)=>db;",
  "./d1/claims": "export const placesOfManagerFromCopy=async()=>null;", "@/lib/directory/photo-keep": "export const keepPhoto=0,readyPhoto=0;", "@/lib/directory/photo-pipeline": "export const PHOTO_MAX_BYTES=1,photoRejectText=()=>'',derivedUuid=async()=>'x';", "@/lib/directory/client-variants": "export const clientVariantsOf=0;",
  "@/lib/directory/place-photo-store": "export const placePhotoStoreOf=async()=>null;", "@/lib/directory/place-photos-server": "export const photoDbError=()=>new Response(null,{status:503});", "@/lib/session/closed": "export const refuseClosed=async()=>null;",
};
const load = (changes = []) => all.load(`export { POST as reply } from "./src/app/api/negocio/respuestas/route"; export { POST as answer } from "./src/app/api/lugar/[slug]/preguntas/route"; export { POST as photo } from "./src/app/api/lugar/[slug]/fotos/route"; export { mayInBusiness, roleIsTheSame } from "./src/lib/pro/core/role-today";`, { changes, fakes: FAKES });
const BASE = "https://prueba.example.test", ctx = { params: Promise.resolve({ slug: "taller-de-prueba" }) };
async function ask(s, name, person, owner) {
  who.person = person; who.owner = person; dir.cookie = owner; dir.wrote.length = dir.asked.length = 0;
  const body = { reply: { actionId: uid(), reviewId: REVIEW, reply: "Muchas gracias por su visita", replyRevision: 0 }, answer: { type: "answer", actionId: uid(), answerId: uid(), questionId: QUESTION, body: "Abrimos a las ocho" }, photo: { action: "remove", actionId: uid(), mediaId: uid() } }[name];
  const r = await s[name](new Request(`${BASE}/api/x`, { method: "POST", body: JSON.stringify(body), headers: { origin: BASE, host: "prueba.example.test", "content-type": "application/json" } }), ctx);
  return { status: r.status, body: await r.json().catch(() => null), wrote: [...dir.wrote], asked: [...dir.asked] };
}
const NAMES = ["reply", "answer", "photo"];
async function team(core) {
  const owner = await c.business({ id: crypto.randomUUID() }), people = {}, of = c.w.of(owner);
  for (const role of ["admin", "manager", "member", "read_only"]) {
    const email = `${role}${uid()}@example.test`, person = people[role] = await c.account({ name: `Persona ${role}`, email }), codeHash = String(uid()).replace(/[^0-9]/g, "").padStart(64, "0");
    if (core) { assert.ok((await of.ask(c.call(owner, owner, "team.invite", { email, role, codeHash, locale: "es" }))).ok); assert.ok((await of.ask(c.call(person, owner, "team.accept", { codeHash }))).ok); }
    else { await c.q("select pro_company_team_mutate($1,$2::jsonb,null)", [owner, { action: "invite", actionId: uid(), email, role, codeHash, locale: "es" }]); await c.q("select pro_company_team_mutate($1,$2::jsonb,$3)", [person, { action: "accept", actionId: uid(), codeHash }, email]); }
  }
  Object.assign(dir, { managers: [owner], author: null, lost: false }); return { owner, people, of, stranger: await c.business({ id: crypto.randomUUID() }) };
}
/** Off: the same as always. The function of the database receives who it was, and the object is not asked. */
async function off(s) {
  on(false); const { owner, people, stranger } = await team(false); all.calls.object = 0;
  for (const name of ["reply", "answer"]) for (const person of [people.admin, people.member, stranger]) assert.deepEqual((await ask(s, name, person, owner)).wrote.map((w) => w.slice(1)), [[owner, person]], "the database is the one that says no");
  assert.deepEqual((await ask(s, "photo", people.manager, owner)).wrote[0].slice(1), [owner, people.manager]); assert.deepEqual((await ask(s, "photo", people.member, owner)).wrote[0].slice(1), [people.member, null]);
  assert.equal(await s.roleIsTheSame(dir.db, { memberId: people.admin, ownerId: owner, role: "x" }), true); assert.equal(all.calls.object, 0);
}
async function role(s) {
  on(true); const { owner, people, of, stranger } = await team(true), who_ = { ...people, stranger };
  for (const name of NAMES) for (const [r, person] of Object.entries(who_)) {
    const v = await ask(s, name, person, owner), may = ["admin", "manager"].includes(r), where = `${name} by ${r}`; assert.deepEqual(v.asked.filter((a) => /role/.test(a)), [], "the role is not asked of the database");
    // A visitor may take away their own photo: that goes on as themselves, never as the business.
    if (may) assert.deepEqual(v.wrote.map((w) => w.slice(1)), [[owner, null]], where); else if (name === "photo") assert.deepEqual(v.wrote[0].slice(1), [person, null], where); else { assert.equal(v.status, 403, where); assert.deepEqual(v.wrote, []); }
  }
  const notes = await of.sqlOf("select person p, capability c, path from activity order by n"); assert.equal(notes.length, 6); assert.deepEqual(notes[0], { p: people.admin, c: "listing.publish", path: "/api/negocio/respuestas" });
  // As whoever wrote it, not as the business.
  dir.author = people.admin; for (const name of ["reply", "answer"]) { const v = await ask(s, name, people.admin, owner); assert.equal(v.status, 403); assert.deepEqual(v.wrote, []); } dir.author = null;
  dir.lost = true; assert.equal((await ask(s, "reply", people.admin, owner)).status, 503); dir.lost = false;
  // A business in which they do not work, and one of the place that the cookie does not say.
  assert.equal((await ask(s, "reply", people.admin, stranger)).status, 403); assert.equal(await s.mayInBusiness(dir.db, people.admin, stranger, "listing.publish"), "no");
}
/** Taken out, or with another role: the next request already knows, whatever the old rows of the database say. */
async function left(s) {
  on(false); const old = await team(false); on(true); const { owner, people, of } = old, email = c.people.get(people.admin).email, codeHash = "d".repeat(64);
  for (const name of ["reply", "answer"]) assert.equal((await ask(s, name, people.admin, owner)).status, 403, "only in the old rows"); assert.deepEqual((await ask(s, "photo", people.admin, owner)).wrote[0].slice(1), [people.admin, null]);
  assert.ok((await of.ask(c.call(owner, owner, "team.invite", { email, role: "manager", codeHash, locale: "es" }))).ok); const { value: { member } } = await of.ask(c.call(people.admin, owner, "team.accept", { codeHash })); assert.equal((await ask(s, "reply", people.admin, owner)).status, 200);
  // The tools that still give the member to the database: only while both say the same.
  who.person = people.admin; assert.equal(await s.roleIsTheSame(dir.db, { memberId: people.admin, ownerId: owner, role: "manager" }), false); assert.equal(await s.roleIsTheSame(dir.db, { memberId: people.admin, ownerId: owner, role: "admin" }), true); assert.equal(await s.roleIsTheSame(dir.db, null), true);
  assert.ok((await of.ask(c.call(owner, owner, "team.remove", { memberId: member.id, revision: member.revision }))).ok);
  for (const name of ["reply", "answer"]) { const v = await ask(s, name, people.admin, owner); assert.equal(v.status, 403); assert.deepEqual(v.wrote, []); } assert.deepEqual((await ask(s, "photo", people.admin, owner)).wrote[0].slice(1), [people.admin, null]); assert.equal(await s.mayInBusiness(dir.db, people.admin, owner, "listing.publish"), "no");
}
async function silent(s) {
  on(true); const { owner, people } = await team(true); down.object = true;
  try { for (const name of NAMES) { const v = await ask(s, name, people.admin, owner); assert.equal(v.status, 503, name); assert.deepEqual(v.wrote, []); assert.deepEqual(v.asked.filter((a) => /role/.test(a)), []); } assert.equal(await s.mayInBusiness(dir.db, people.admin, owner, "menu.write"), "unknown"); } finally { down.object = false; }
}
part("scenes", () => {
  let s; const real = async () => (s ??= await load());
  test("off, the same as always", async () => off(await real())); test("on, by the role of the object", async () => role(await real())); test("whoever left, or is only in the old rows, is out", async () => left(await real())); test("the business does not answer: it is said, and nothing is saved", async () => silent(await real()));
});
part("mistakes", () => {
  const today = "core/role-today.ts";
  for (const [what, scene, ...change] of [
    ["the database says the role", left, today, "if (there) {", "if (false) {"], ["no answer is a no", silent, today, `? "unknown" : "no"`, `? "no" : "no"`], ["the photo of somebody who may be of the business is of a visitor", silent, "fotos/route.ts", "if(unknown)return dirFail(503,'unavailable');", ""], ["the member goes to the database", role, today, "return there ? null : person;", "return person;"],
    ["off, without the member", off, today, "return there ? null : person;", "return null;"], ["the reply does not ask", role, "respuestas/route.ts", "if(there){", "if(false){"], ["the answer does not ask", role, "preguntas/route.ts", "if(there){", "if(false){"], ["their own review", role, "respuestas/route.ts", "review.data?.author_id===user", "false"], ["their own question", role, "preguntas/route.ts", "asked.data?.author_id===userId", "false"],
    ["the old role goes on", left, today, "role.data === member.role", "true"], ["nobody writes who it was", role, today, "...(path && { path })", ""],
  ]) test(`noticed: ${what}`, async () => { const s = await load([change]); try { await assert.rejects(scene(s), { code: "ERR_ASSERTION" }); } finally { down.object = false; dir.lost = false; } });
});
