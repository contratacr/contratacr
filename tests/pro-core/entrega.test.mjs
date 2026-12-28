// Run: node --test tests/pro-core/entrega.test.mjs
// What a business hands over when it finishes a job (src/lib/pro/core/handover.ts): the report, its photos, each version that was given and that its client has it. The same as
// the functions of the database, and the same by its route with the switch off and on. No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import sharp from "sharp";
import { offAndOn, open, whoMay } from "./_abrir.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { functions, ROUTES, states } from "./_entrega.mjs";
import { make, rows } from "./_indice.mjs";
import { part } from "./_partes.mjs";
import { on, site } from "./_sitio.mjs";

const c = await comparator({ functions, states }); await c.db.exec(ROUTES);
/** With the index, for the routes: what was already told to it is no longer waiting in the object. */
const without = (side) => async (first, owner) => ({ ...(await states[side](first, owner)), notices: [] }), web = await comparator({ functions, states: { postgres: without("postgres"), object: without("object") }, db: c.db, index: true }); await make(web.w.datos);
const all = site(web); globalThis[Symbol.for("__cloudflare-context__")].env.DATOS_D1 = web.w.datos; after(async () => { on(false); await c.stop(); await web.stop(); await c.db.close(); });
/** The photos are looked at as in the Worker, where there is no image library: they come ready from the screen. */
Object.defineProperty(globalThis, "navigator", { value: { userAgent: "Cloudflare-Workers" }, configurable: true });
const load = (changes = []) => all.load(`export * as work_delivery from "./src/app/api/pro/work-delivery/route";`, { changes });
const EMPTY = { summary: "", checklist: [], recommendations: "", photoIds: [] }, FULL = { summary: "Quedó pintada", checklist: [{ label: "Dos manos", done: true }, { label: "Limpieza", done: false }], recommendations: "Ventilar", photoIds: [] }, PHOTO = { name: "sala.jpg", sha256: "a".repeat(64), sizeBytes: 100 };
/** The job is done, as its agenda says it. */
async function finish(s, job) { const { work } = await s.go("agenda.item", { id: job }); s.done(await s.go("agenda.save", { revision: (await s.go("clients.page")).revision, work: { ...work, stage: "completed" } })); }

async function whole(k) {
  const s = await open(k), { go, no, owner } = s, { id, job, look, person } = await s.asked(), other = await s.asked("Otra"), mine = await s.job("trabajo-propio", { stage: "completed" }), at = (revision) => ({ workId: job, revision }), ask = { requestId: id };
  const v = await go("handover.read", { workId: job }); assert.deepEqual([v.side, v.revision, v.draft, v.internalNote, v.canPublish], ["provider", 0, EMPTY, "", false]); assert.deepEqual((await go("handover.read", ask)).side, "client"); for (const bad of [{ workId: "nada" }, { requestId: uid() }]) assert.equal(await go("handover.read", bad), "P0002");
  await k.twice(owner, owner, "handover.save", { ...at(0), content: FULL, internalNote: "Solo para nosotros" });
  const content = (more) => ({ content: { ...FULL, ...more } }), item = (more) => content({ checklist: [{ label: "x", done: true, ...more }] });
  await no("handover.save", { ...at(1), content: FULL, internalNote: "" }, [[{ revision: 0 }, "40001"], [{ revision: "1" }, "22023"], [{ workId: "nada" }, "42501"], [{ internalNote: "x".repeat(2001) }, "22023"], [{ internalNote: 3 }, "22023"], [{ otra: 1 }, "22023"], [{ content: { ...FULL, otra: 1 } }, "22023"], [content({ summary: "x".repeat(2001) }), "22023"], [content({ recommendations: null }), "22023"], [content({ checklist: Array(21).fill({ label: "x", done: true }) }), "22023"], [item({ label: "  " }), "22023"], [item({ label: "x".repeat(161) }), "22023"], [item({ done: 1 }), "22023"], [item({ otra: 1 }), "22023"], [content({ photoIds: [uid()] }), "42501"], [content({ photoIds: "x" }), "22023"]]);
  // It is given once the job is done and says something, to the account that asked.
  assert.equal(await go("handover.publish", at(1)), "22023"); assert.deepEqual((await look("bookings.handover", ask)).versions, []); await finish(s, job); assert.equal((await go("handover.read", { workId: job })).canPublish, true); assert.equal(await go("handover.publish", at(0)), "40001"); await k.twice(owner, owner, "handover.publish", at(1));
  const seen = await look("bookings.handover", ask); assert.deepEqual([seen.side, seen.draft, seen.internalNote, seen.revision, seen.canPublish, seen.versions.map((x) => [x.version, x.content.summary, x.acknowledgedAt])], ["client", null, null, 0, false, [[1, "Quedó pintada", null]]]);
  // A version stays as it was given.
  await go("handover.save", { ...at(2), content: { ...FULL, summary: "Con otra mano" }, internalNote: "" }); await go("handover.publish", at(3)); assert.deepEqual((await look("bookings.handover", ask)).versions.map((x) => x.content.summary), ["Con otra mano", "Quedó pintada"]); assert.deepEqual((await look("bookings.handover", { ...ask, after: 2 })).versions.map((x) => x.version), [1]);
  await k.twice(person, owner, "bookings.have_handover", { ...ask, version: 1 }); await look("bookings.have_handover", { ...ask, version: 1 }); assert.ok((await go("handover.read", { workId: job })).versions[1].acknowledgedAt); assert.equal((await go("handover.read", { workId: job })).versions[0].acknowledgedAt, null);
  for (const version of [9, 0]) assert.equal(await look("bookings.have_handover", { ...ask, version }), "42501"); assert.equal(await look("bookings.have_handover", { ...ask, version: "x" }), "22023");
  for (const who of [other.look, s.as(await k.account())]) { assert.equal(await who("bookings.handover", ask), "P0002"); assert.equal(await who("bookings.have_handover", { ...ask, version: 1 }), "42501"); }
  // Without anything written, or without an account that asked, there is nothing to give.
  assert.equal(await go("handover.publish", { workId: mine, revision: 0 }), "22023"); await go("handover.save", { workId: mine, revision: 0, content: FULL, internalNote: "" }); assert.equal(await go("handover.publish", { workId: mine, revision: 1 }), "42501"); assert.equal((await go("handover.read", { workId: mine })).canPublish, false);
}
async function photos(k) {
  const s = await open(k), { go, no, owner } = s, { id, job, look } = await s.asked(), other = await s.asked("Otra"), one = uid(), two = uid(), up = { workId: job, ...PHOTO };
  assert.equal((await k.twice(owner, owner, "handover.photo", up, one)).path, `${owner}/${one}.jpg`); assert.equal(await go("handover.photo", { ...up, name: "otra.jpg" }, one), "22023"); await go("handover.photo", up, two);
  await no("handover.photo", up, [[{ name: "" }, "23514"], [{ name: "x".repeat(161) }, "23514"], [{ sha256: "x" }, "23514"], [{ sizeBytes: 0 }, "23514"], [{ sizeBytes: 2_097_153 }, "23514"], [{ workId: "nada" }, "42501"], [{ otra: 1 }, "22023"]]);
  // Until its bytes are there, it is not in a report.
  const save = (revision, photoIds) => go("handover.save", { workId: job, revision, content: { ...FULL, photoIds }, internalNote: "" }); assert.equal(await save(0, [one]), "42501"); assert.equal(await go("handover.photo_place", { id: one }), "P0002"); for (const x of [one, two]) assert.equal((await go("handover.photo_ready", { id: x })).ready, true); assert.equal((await go("handover.photo_ready", { id: uid() })).ready, false);
  assert.equal(await save(0, [one, one]), "42501"); await save(0, [one]); assert.equal((await go("handover.photo_place", { id: one })).path, `${owner}/${one}.jpg`); assert.equal(await look("bookings.handover_photo", { id: one }), "P0002"); await finish(s, job); await go("handover.publish", { workId: job, revision: 1 });
  // Its client sees the ones that were given, not the others.
  assert.equal((await look("bookings.handover_photo", { id: one })).path, `${owner}/${one}.jpg`); assert.equal(await look("bookings.handover_photo", { id: two }), "P0002"); assert.deepEqual((await look("bookings.handover", { requestId: id })).photos.map((p) => p.id), [one]); assert.equal((await go("handover.read", { workId: job })).photos.length, 2); assert.equal(await other.look("bookings.handover_photo", { id: one }), "P0002");
  await save(2, []); await go("handover.publish", { workId: job, revision: 3 }); assert.equal((await look("bookings.handover_photo", { id: one })).path, `${owner}/${one}.jpg`); for (let n = 0; n < 4; n++) await go("handover.photo", up); assert.equal(await go("handover.photo", up), "54000");
}
async function many(k) {
  const s = await open(k), { go } = s, { id, job, look } = await s.asked(); await finish(s, job); await go("handover.save", { workId: job, revision: 0, content: FULL, internalNote: "" }); for (let n = 1; n <= 21; n++) await go("handover.publish", { workId: job, revision: n });
  for (const [who, command, args] of [[go, "handover.read", { workId: job }], [look, "bookings.handover", { requestId: id }]]) { const v = await who(command, args); assert.deepEqual([v.versions.length, v.versions.at(-1).version, v.nextCursor], [20, 2, 2]); const rest = await who(command, { ...args, after: 2 }); assert.deepEqual([rest.versions.length, rest.nextCursor], [1, null]); }
}
async function roles(k) {
  const s = await open(k), { job } = await s.asked(), one = uid(); await s.go("handover.photo", { workId: job, ...PHOTO }, one); await s.go("handover.photo_ready", { id: one });
  await whoMay(k, s.owner, [["handover.read", { workId: job }, "read_only"], ["handover.photo_place", { id: one }, "read_only"], ["handover.save", { workId: job, revision: 0, content: FULL, internalNote: "" }, "member"], ["handover.publish", { workId: job, revision: 0 }, "member"], ["handover.photo", { workId: job, ...PHOTO }, "member"], ["handover.photo_ready", { id: one }, "member"]], ["handover_drafts", "handovers", "files"]);
}
/** Whoever was given it deletes their account: what they were given goes, and the photos of the business stay. */
async function forgotten(k) {
  const s = await open(k), one = await s.asked(), of = k.w.of(s.owner), photo = uid(); await s.go("handover.photo", { workId: one.job, ...PHOTO }, photo); await s.go("handover.photo_ready", { id: photo }); await finish(s, one.job); await s.go("handover.save", { workId: one.job, revision: 0, content: { ...FULL, photoIds: [photo] }, internalNote: "" }); await s.go("handover.publish", { workId: one.job, revision: 1 });
  const told = async () => (await of.outbox(1000)).filter((m) => m.topic === "given").map((m) => [m.key, JSON.parse(m.value)?.client ?? null]); assert.deepEqual(await told(), [[photo, one.person]]); await of.accountDeleted({ owner: s.owner, person: one.person }); assert.deepEqual((await told()).at(-1), [photo, null]);
  assert.deepEqual(await of.sqlOf("select (select count(*) from handovers) given, (select count(*) from handover_drafts) drafts, (select count(*) from handover_photos) photos"), [{ given: 0, drafts: 1, photos: 1 }]); assert.deepEqual((await of.filesOf({ owner: s.owner })).map((f) => f.entity), ["handover"]);
}
async function byRoute(s) {
  const o = await open(web), { owner } = o, { id, job, person } = await o.asked(), stranger = await web.account({ name: "Ajena", email: `s${uid()}@example.test` }), out = await o.member("admin", "Quien Salió"), as = { person, owner: person }, not = { person: stranger, owner: stranger }, D = "work-delivery"; await finish(o, job); let last = null;
  const data = (await sharp({ create: { width: 8, height: 8, channels: 3, background: "#0a0" } }).jpeg().toBuffer()).toString("base64");
  const then = await offAndOn({ all, s, owner, least: 12, w: web.w, plain: (v) => JSON.parse(JSON.stringify(v).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "#").replace(/\d{4}-\d\d-\d\dT[^"]+/g, "at")), day: async (h) => {
    const act = (action, more, who) => h.post(D, { action, actionId: uid(), workId: job, ...more }, who); await h.get(D, { workId: job }); const key = { action: "photo", actionId: uid(), workId: job, name: "sala.jpg", data }, up = await h.post(D, key); assert.equal(up.status, 200, JSON.stringify(up.body)); await h.post(D, key); last = up.body.id; assert.equal(all.files.size, 1);
    const same = { action: "save", actionId: uid(), workId: job, revision: 0, content: { ...FULL, photoIds: [last] }, internalNote: "Adentro" }; await h.post(D, same); await h.post(D, same); await h.post(D, { ...same, internalNote: "Otra" }); await act("save", { revision: 0, content: FULL, internalNote: "" }); await act("publish", { revision: 1 });
    await h.get(D, { workId: job }); await h.get(D, { requestId: id }); const v = await h.get(D, { requestId: id }, as); assert.equal(v.body.versions.length, 1); assert.equal(JSON.stringify(v.body).includes("Adentro"), false); await h.post(D, { action: "acknowledge", actionId: uid(), requestId: id, version: 1 }, as); await h.get(D, { photo: last }); assert.equal((await h.get(D, { photo: last }, as)).status, 200); await h.get(D, { workId: job, after: 1 });
    // Another account, by all the doors.
    for (const r of [await h.get(D, { requestId: id }, not), await h.get(D, { photo: last }, not), await h.get(D, { workId: job }, not), await h.post(D, { action: "acknowledge", actionId: uid(), requestId: id, version: 1 }, not), await act("publish", { revision: 2 }, not), await act("photo", { name: "x.jpg", data }, not)]) assert.ok([403, 404].includes(r.status), JSON.stringify(r)); assert.equal(all.files.size, 1); await h.get(D, { photo: uid() }); await h.get(D, { workId: "nada" });
    return [["get", D, { workId: job }], ["post", D, same], ["get", D, { requestId: id }, as], ["get", D, { photo: last }, as], ["post", D, { action: "acknowledge", actionId: uid(), requestId: id, version: 1 }, as]];
  } });
  on(true); await web.w.of(owner).sqlOf("update members set active = 0 where person = ?", out.person); const late = await then.get(D, { workId: job }, { person: out.person, owner, role: "admin" }); assert.equal(late.status, 404); assert.equal(JSON.stringify(late.body).includes("pintada"), false);
  assert.equal((await rows(web.w.datos, "select 1 from pro_index where kind = 'given' and key = ? and person = ? and live = 1", last, person)).length, 1); on(false);
}
part("scenes", () => {
  for (const [what, scene] of [["the report and its versions", whole], ["its photos", photos], ["page by page", many], ["who may", roles]]) test(what, () => scene(c));
  test("whoever was given it deletes their account", async () => { const k = await comparator({ functions, states: { postgres: async () => ({}), object: async () => ({}) }, db: c.db }); try { await forgotten(k); } finally { await k.w.stop(); } });
  test("by its route, off and on", async () => byRoute(await load()));
});
part("mistakes", () => { const m = "handover.ts";
  for (const [what, scene, from, to, f = m] of [["given before the job is done", whole, 'job.stage !== "completed" || ', ""], ["the note of the business", whole, 'if (client !== null) return { ...same,', 'if (client === "") return { ...same,'], ["the report of another", whole, "r?.client === ctx.session.person.id && ", "", "showing.ts"], ["that they have it, twice", whole, " and acknowledged_at is null", ""], ["a version that is not", whole, 'refuse("42501", "Version unavailable")', "null"], ["a photo without its bytes", photos, "f.entity_id = ? and p.ready = 1`, job", "f.entity_id = ?`, job"], ["a photo that was not given", photos, ".some((v) => shown(v).includes(p.id))", ".length > 0"], ["as many photos as one wants", photos, ">= PHOTOS)", ">= 100)"], ["the next page repeats", many, "version < ?3", "version <= ?3"]])
    test(`noticed: ${what}`, async () => { const k = await comparator({ functions, states, changes: [[f, from, to]], db: c.db }); try { await assert.rejects(scene(k), { code: "ERR_ASSERTION" }); } finally { await k.stop(); } });
});
