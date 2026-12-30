// Run: node --test tests/direct-chat/respuestas-primero-d1.test.mjs
// D1 saves the public answer of a business to a review first, apart from the review, and Supabase receives it after (docs/infra/lo-del-dueno-primero-d1.md, section 7): the real routes and readers
// over the real functions (_negocio.mjs) and 913. Never a hosted database.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { ADMIN, ANA, EVA, LUIS, MARTA, P, business } from "./_negocio.mjs";
import { canonical, migration, read, uid } from "./_d1-primero.mjs";

const R = (n) => uid(1000 + n), HASH = "a".repeat(64);
const review = (n, who, more = {}) => { const x = { id: R(n), place_id: P(1), author_id: who, author_name_snapshot: `Persona ${n}`, rating: 4, comment: `Reseña ${n}`, created_at: `2026-05-0${n} 10:00:00+00`, ...more }; return `insert into dir_reviews(${Object.keys(x)}) values(${Object.values(x).map((v) => (v === null ? "null" : `'${v}'`))});`; };
const answered = (text, more = {}) => ({ owner_reply: text, owner_reply_by: ANA, owner_reply_at: "2026-05-10 10:00:00+00", owner_reply_status: "published", ...more });
const b = await business({ part: "replies", area: "respuestas", areas: ["resenas", "respuestas"], tables: ["dir_place_replies"], route: "respuestas", sql: "913", d1: "0052_replies_first", before: { sql: ["910"], d1: [] },
  // 2: an answer from before the revisions; 3: edited; 4: her own; 5: hidden; 6: without an account; 7: of another business; 8: its answer hidden by the team.
  seed: `insert into dir_place_contacts(id,place_id,channel,visitor_hash) values('${uid(901)}','${P(1)}','whatsapp','${HASH}');${review(1, EVA)}${review(2, MARTA, answered("De antes"))}${review(3, uid(8), answered("Corregida", { owner_reply_revision: 2 }))}${review(4, ANA)}${review(5, uid(9), { moderation_status: "hidden", moderation_reason: "Motivo", moderated_by: ADMIN, moderated_at: "2026-05-11" })}
   ${review(6, null, { guest_contact_id: uid(901), guest_visitor_hash: HASH })}${review(7, EVA, { place_id: P(5) })}${review(8, uid(6), answered("Escondida", { owner_reply_status: "hidden", owner_reply_revision: 1 }))}
   insert into dir_review_reply_history(review_id,revision,reply,edited_by,action_id,at) values('${R(3)}',1,'Primera','${ANA}','${uid(902)}','2026-05-10'),('${R(3)}',2,'Corregida','${ANA}','${uid(903)}','2026-05-12');`,
  more: `export * as pro from './src/app/api/pro/review-replies/route';export {readReviews,reviewsByFromCopy} from './src/lib/directory/d1/reviews';export {tellRepliesLeft,unansweredNow,withWaitingReplies,replyArrives} from './src/lib/directory/reply-write';export {unsavedChanges} from './src/lib/directory/unsaved-changes';export {olvidarNegocios} from './src/lib/account-deletion/olvidar';export * from './src/lib/projects/propuestas-minuto';` });
const { s, call, on, start, same, drain, minute, age, set, state, pending, count, many, admin, lose, asked } = b, d1 = (q, ...v) => globalThis.__d1.sql.prepare(q).all(...v);
beforeEach(() => start()); after(() => s.pg?.close());
let acts = 0; const reply = (who, n, replyRevision, text, more = {}) => { const { from, headers, ...body } = more; return call(who, "POST", { from, headers, body: { actionId: uid(9000 + ++acts), reviewId: R(n), reply: text, replyRevision, ...body } }); };
const of = async (n) => (await many("select owner_reply t,owner_reply_revision r,owner_reply_status s,owner_reply_by b from dir_reviews where id=$1", [R(n)]))[0], history = async (n) => (await many("select revision r,reply t from dir_review_reply_history where review_id=$1 order by revision", [R(n)])).map((x) => `${x.r} ${x.t}`);
const rpc = async (f, a) => { const r = await b.app.readReviews(globalThis.__db).rpc(f, a); assert.equal(r.error, null); return r.data; }, open = async (n) => (await rpc("dir_place_reviews_sorted", { p_slug: "soda-uno", p_actor: null, p_sort: "recientes", p_after: null })).items.find((x) => x.id === R(n))?.ownerReply?.text ?? null;
const told = () => many("select user_id u,message m from notifications where type='dir_review_replied'"), settle = async () => { for (let i = 0; i < 6 && pending().length; i++) { age(); await drain(); } }, leaves = () => admin(`update dir_place_managers set status='revoked',revoked_at=now(),revoke_reason='left' where user_id='${ANA}'`);
/** Without the hours, which are of each time it is asked. */
const still = (v) => JSON.parse(JSON.stringify(canonical(v), (k, x) => (["at", "editedAt", "updatedAt"].includes(k) && typeof x === "string" ? "x" : x)));

async function everything() {
  const out = [], run = async (r) => { r = await r; out.push([r.status, canonical(r.body)]); };
  await run(reply(ANA, 1, 0, "  Gracias \"Eva\" 🙂 ")); await run(reply(ANA, 1, 0, "Otra vez")); await run(reply(ANA, 1, 1, "Gracias \"Eva\" 🙂")); await run(reply(ANA, 1, 1, "Corregida ñ")); await run(reply(ANA, 1, 9, "x"));
  await run(reply(ANA, 2, 0, "x")); await run(reply(ANA, 2, 1, "Ya no de antes")); await run(reply(ANA, 3, 2, "Tercera")); await run(reply(ANA, 6, 0, "A la visita")); await run(reply(ANA, 8, 1, "Escondida y corregida"));
  for (const n of [4, 5, 7, 77]) await run(reply(ANA, n, 0, "x")); await run(reply(ANA, 1, 2, "Vea www.sitio.test")); await run(reply(ANA, 1, 2, "   ")); await run(reply(ANA, 1, 2, "x".repeat(1001))); await run(reply(ANA, 1, 2, "x", { extra: 1 })); await run(reply(ANA, 1, -1, "x"));
  return out;
}
test("the same answers, texts, versions, notices and pages off, copying, with the switch of D1 off and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "copy", "part", "first"]) {
    await start(); if (mode !== "off") await on({ write: mode !== "copy", part: mode === "first" }); s.asked.length = 0;
    const out = await everything(); if (mode === "part") assert.ok(!asked("area_apply")); if (mode === "first") { assert.ok(asked("area_apply")); await settle(); }
    const pages = async () => still([await rpc("dir_place_reviews_sorted", { p_slug: "soda-uno", p_actor: EVA, p_sort: "recientes", p_after: null }), await rpc("dir_place_reviews_public", { p_slug: "soda-uno", p_after: null }), await rpc("dir_review_mine", { p_actor: EVA, p_slug: "soda-uno" }), await rpc("dir_review_reply_targets", { p_actor: ANA, p_slug: "soda-uno" }), await rpc("dir_review_reply_targets", { p_actor: EVA, p_slug: "soda-uno" })]);
    const now = await pages(); if (mode !== "off") await minute(); assert.deepEqual(await pages(), now, mode);
    all[mode] = [out, now, (await many("select id,comment,rating,revision,moderation_status,owner_reply,owner_reply_by,owner_reply_status,owner_reply_revision from dir_reviews order by id")).map(canonical), (await many("select review_id,revision,reply,edited_by,member_id from dir_review_reply_history order by review_id,revision")).map(canonical), (await told()).map((x) => `${x.u} ${x.m}`).sort(), await count("dir_place_actions")]; if (mode !== "off") await same(mode);
  }
  assert.deepEqual(all.copy, all.off); assert.deepEqual(all.part, all.off); assert.deepEqual(all.first, all.off); assert.deepEqual(all.off[0].map((r) => r[0]), [200, 409, 400, 200, 409, 409, 200, 200, 200, 200, 403, 404, 403, 404, 400, 400, 400, 400, 400]); assert.deepEqual(all.off[4], [`${EVA} "Lugar 1" respondió su reseña.`]);
});

test("one that is on its way counts as answered, the team sees it, and it can be hidden at once", async () => {
  const waiting = () => count(`dir_reviews where place_id='${P(1)}' and moderation_status='published' and owner_reply is null`), now = async () => b.app.unansweredNow(globalThis.__db, P(1), await waiting());
  const queue = async () => (await b.app.withWaitingReplies(await b.rpc("dir_admin_review_queue", { p_filter: "recent", p_limit: 100 }))).filter((x) => [R(1), R(3), R(8)].includes(x.reviewId)).map((x) => `${x.reviewId.slice(-1)} ${x.ownerReply} ${x.replyStatus} ${x.replyRevision}`).sort();
  const usual = ["1 null null null", "3 Corregida published 2", "8 Escondida hidden 1"];
  // Off, or only copying, nothing is asked.
  for (const go of [async () => {}, () => on({ write: false, part: false })]) { await start(); await go(); const q = globalThis.__d1.queries, n = await waiting(); s.asked.length = 0; assert.equal(await b.app.unansweredNow(globalThis.__db, P(1), n), n); assert.deepEqual(s.asked, []); assert.deepEqual(await queue(), usual); await b.app.replyArrives(R(1)); assert.equal(globalThis.__d1.queries, q); }
  await start(); await on(); const n = await waiting(); assert.equal(await now(), n);
  lose(); assert.equal((await reply(ANA, 1, 0, "Gracias")).status, 200); assert.equal(await waiting(), n); assert.equal(await now(), n - 1); lose(); await reply(ANA, 3, 2, "Tercera"); assert.equal(await now(), n - 1, "one that is corrected was answered already");
  assert.deepEqual(await queue(), ["1 Gracias published 1", "3 Tercera published 3", "8 Escondida hidden 1"]); assert.equal(await b.app.unansweredNow(globalThis.__db, P(5), 1), 1, "of another business");
  globalThis.__d1.down = true; assert.equal(await now(), n); assert.deepEqual(await queue(), usual); globalThis.__d1.down = false;
  age(); await b.app.replyArrives(R(1)); await b.rpc("dir_admin_review_moderate", { p_actor: ADMIN, p_input: { actionId: uid(951), reviewId: R(1), target: "reply", decision: "hide", reason: "No cumple", expectedStatus: "published" } });
  assert.equal(await waiting(), n - 1); assert.equal(await now(), n - 1); await minute(); await settle(); await same(); assert.equal(await open(1), null);
});

test("the earlier answers are all there, and none has who wrote it", async () => {
  await on(); assert.deepEqual(d1("select review_id i,reply t,revision r,reply_status s from dir_place_replies order by i").map((x) => [x.i, x.t, x.r, x.s]), [[R(2), "De antes", 1, "published"], [R(3), "Corregida", 2, "published"], [R(8), "Escondida", 1, "hidden"]]); await same();
  assert.deepEqual(Object.keys(b.app.TABLES.dir_place_replies), ["review_id", "place_id", "reply", "reply_at", "reply_status", "revision", "edited_at"]); for (const row of d1("select * from dir_place_replies")) assert.ok(!JSON.stringify(row).includes(ANA));
  // What the team does in Supabase arrives.
  await b.rpc("dir_admin_review_moderate", { p_actor: ADMIN, p_input: { actionId: uid(950), reviewId: R(2), target: "reply", decision: "hide", reason: "No cumple", expectedStatus: "published" } }); await minute(); await same(); assert.equal(await open(2), null);
});

test("another account cannot answer: a client, another professional, whoever no longer manages it, an administrator, nobody; nor whoever wrote the review", async () => {
  for (const first of [true, false]) {
    await start(); if (first) await on(); const rows = await many("select * from dir_reviews order by id");
    for (const [who, status] of [[EVA, 403], [LUIS, 403], [MARTA, 403], [ADMIN, 403], [null, 401]]) for (const n of [1, 2]) { assert.equal((await reply(who, n, n - 1, "Ajena")).status, status); assert.equal((await reply(who, n, n - 1, "Ajena", { from: "pro" })).status, status); }
    assert.equal((await reply(ANA, 4, 0, "La mía")).status, 403); assert.equal((await reply(ANA, 7, 0, "x")).status, 403); globalThis.__foreign = true; assert.equal((await reply(ANA, 1, 0, "x")).status, 403); globalThis.__foreign = false;
    assert.equal((await reply(ANA, 1, 0, "x", { headers: { "x-pro-expected-actor": LUIS } })).status, 403); await admin(`update profiles set is_disabled=true where id='${ANA}'`); assert.ok((await reply(ANA, 1, 0, "x")).status >= 401);
    assert.deepEqual(await many("select * from dir_reviews order by id"), rows); assert.deepEqual(pending(), []); if (first) await same();
  }
});

test("Supabase asks again who may, and what; refused, it goes back and they are told", async () => {
  await on(); lose(); assert.equal((await reply(ANA, 1, 0, "Tarde")).status, 200); lose(); assert.equal((await reply(ANA, 2, 1, "Tarde")).status, 200); await leaves(); await settle(); await minute(); await same();
  assert.deepEqual([(await of(1)).t, (await of(2)).t, await open(1), await open(2)], [null, "De antes", null, "De antes"]); assert.deepEqual((await b.app.unsavedChanges(ANA, ["replies"])).map((x) => [x.part, x.placeId]), [["replies", P(1)]]); await b.app.tellRepliesLeft(globalThis.__db, Date.now() + 1e8); assert.deepEqual(await told(), []); assert.deepEqual(d1("select * from reply_tells"), []);
  // Refused while they wait for the answer: they hear it then, from the database.
  await start(); await on(); s.slow = { before: leaves }; assert.equal((await reply(ANA, 1, 0, "Tarde")).status, 403); assert.deepEqual(await b.app.unsavedChanges(ANA, ["replies"]), []); await same();
  await start(); await on(); const put = async (n, steps, until = 9e3) => (await b.rpc("area_apply", { p_tables: ["dir_place_replies"], p_writes: [{ k: "x", t: "dir_place_replies", key: [R(n)], row: steps === null ? null : { reply: "x", carried: steps } }], p_until: new Date(Date.now() + until).toISOString() })).results[0].ok;
  const step = (more = {}, actor = ANA) => ({ turn: 0, actor, change: { actionId: uid(9900 + ++acts), reviewId: R(1), reply: "Buena", replyRevision: 0, ...more } });
  for (const bad of [null, "x", [], [step({}, null)], [step({}, uid(999))], [step({}, LUIS)], [step({}, EVA)], [step({ reviewId: R(2) })], [step({ reply: "Vea www.sitio.test" })], [step({ replyRevision: 1 })], [step({ extra: 1 })]]) { assert.equal(await put(1, bad), false, JSON.stringify(bad)); assert.equal((await of(1)).t, null); }
  const good = step(); await assert.rejects(put(1, [good], -1), /too late/); assert.equal(await put(1, [good]), true); assert.equal(await put(1, [good]), true); assert.deepEqual(await history(1), ["1 Buena"]);
});

test("the review and its answer never step on each other: corrected by whoever wrote it while the answer travels, both stay", async () => {
  await on(); lose(); await reply(ANA, 1, 0, "Gracias"); await many("select dir_review_submit($1,$2)", [EVA, { actionId: uid(960), reviewId: R(1), slug: "soda-uno", revision: 1, rating: 2, comment: "Cambié de idea", authorName: "Eva" }]); await minute(); assert.equal(await open(1), "Gracias"); await settle(); await minute(); await same();
  const [r] = await many("select comment c,owner_reply t from dir_reviews where id=$1", [R(1)]); assert.deepEqual(r, { c: "Cambié de idea", t: "Gracias" });
  // One that is still on its way to Supabase is not answered here: the database decides.
  globalThis.__d1.sql.prepare("insert into pending_writes(area,k,owner,n,at) values('votos',json_array('dir_reviews',?,?),?,'x',0)").run(uid(8), P(1), uid(8)); s.asked.length = 0; assert.equal((await reply(ANA, 3, 2, "Nueva")).status, 200); assert.ok(asked("dir_review_reply_write")); globalThis.__d1.sql.exec("delete from pending_writes where area='votos'"); await minute(); await same();
});

test("Supabase failing while it is sent: kept, shown, sent once, with every version and one notice; without D1 nothing is said to be saved", async () => {
  await on(); lose(); const one = await reply(ANA, 1, 0, "Una"); assert.deepEqual(one.body, { reviewId: R(1), replyRevision: 1, ownerReplyStatus: "published" }); assert.equal((await of(1)).t, null); assert.equal(await open(1), "Una"); assert.deepEqual(await told(), []); await minute(); assert.equal(await open(1), "Una");
  lose(); await reply(ANA, 1, 1, "Dos"); lose(); await reply(ANA, 1, 2, "Tres"); assert.equal(await open(1), "Tres"); assert.deepEqual((await rpc("dir_review_reply_targets", { p_actor: ANA, p_slug: "soda-uno" })).find((x) => x.reviewId === R(1)).replyRevision, 3); await settle(); await same(); assert.deepEqual(await history(1), ["1 Una", "2 Dos", "3 Tres"]); assert.equal(await open(1), "Tres");
  // The notice was left for the job of the minute, which only asks when there is one.
  const seen = [], run = (now) => b.app.runReplyTells(async (r) => { seen.push(await r.json()); await b.app.tellRepliesLeft(globalThis.__db, now); return new Response("{}"); }, { DATOS_D1: globalThis.__d1, CRON_SECRET: "x" }, null, now); assert.equal(await run(Date.now() + 1e8), "done"); assert.deepEqual(seen, [{ respuestas: true }]); assert.equal((await told()).length, 1); assert.equal(await run(Date.now() + 2e8), "empty"); assert.equal((await told()).length, 1);
  // The answer is lost: written once. Changed while the first one was on its way.
  s.slow = { after: async () => { throw new Error("lost"); } }; await reply(ANA, 6, 0, "A la visita"); await settle(); await same(); assert.deepEqual(await history(6), ["1 A la visita"]); s.slow = { before: async () => { await reply(ANA, 2, 2, "Segunda"); } }; await reply(ANA, 2, 1, "Primera"); await settle(); await same(); assert.deepEqual(await history(2), ["1 De antes", "2 Primera", "3 Segunda"]);
  assert.deepEqual((await Promise.all([reply(ANA, 3, 2, "A"), reply(ANA, 3, 2, "B")])).map((r) => r.status).sort(), [200, 409]); await settle(); await same(); assert.deepEqual(d1("select * from refused_changes"), []);
  globalThis.__d1.down = true; assert.equal((await reply(ANA, 3, 3, "x")).status, 503); globalThis.__d1.down = false; await minute(); await same();
});

test("D1 first: the queries of each action; the same one asked twice gives the same", async () => {
  const ask = async (f) => { s.asked.length = 0; await f(); return s.asked.filter((x) => !/profiles$/.test(x)); }, first = () => ask(() => reply(ANA, 1, 0, "Una")), edit = () => ask(() => reply(ANA, 1, 1, "Dos"));
  const before = [await first(), await edit()]; await start(); await on({ write: false }); const copying = [await first(), await edit()]; await start(); await on(); const now = [await first(), await edit()]; await same();
  assert.deepEqual(before.map((x) => x.length), [7, 3]); assert.deepEqual(copying.map((x) => x.length), [8, 4]); assert.deepEqual(now.map((x) => x.length), [7, 2]); assert.equal(now.flat().filter((x) => x === "area_apply").length, 2); assert.equal(await count("area_sync_log where area='respuestas'"), 0);
  const twice = { actionId: uid(8000) }, r = await Promise.all([reply(ANA, 6, 0, "Una", twice), reply(ANA, 6, 0, "Una", twice)]); assert.deepEqual(r[0], r[1]); assert.equal(r[0].status, 200); assert.equal((await reply(ANA, 6, 0, "Otra", twice)).status, 400);
  process.env.PLACE_D1_WRITE = "0"; for (const inD1 of [true, false]) { if (!inD1) globalThis.__d1.sql.exec("delete from first_actions"); assert.deepEqual(await reply(ANA, 6, 0, "Una", twice), r[0]); } assert.deepEqual(await history(6), ["1 Una"]);
});

test("back at once, in D1 or in the deployment, with an answer on its way: nothing is lost; from Pro, after what waits", async () => {
  const back = { d1: () => set("replies", "0"), variable: () => { process.env.PLACE_D1_WRITE = "0"; }, schema: () => set("schema", "apagada") };
  for (const [how, off] of Object.entries(back)) {
    await start(); await on(); lose(); await reply(ANA, 1, 0, "En vuelo"); off(); assert.equal((await reply(ANA, 1, 1, "Después")).status, 503, how); age(20_000); s.asked.length = 0; assert.equal((await reply(ANA, 1, 1, "Después")).status, 200, how); assert.ok(asked("dir_review_reply_write")); assert.equal(await open(1), "Después"); assert.deepEqual(await history(1), ["1 En vuelo", "2 Después"]);
    set("schema", "1"); await minute(); await same(how);
  }
  await start(); await on(); lose(); await reply(ANA, 1, 0, "En vuelo"); age(20_000); assert.equal((await reply(ANA, 1, 1, "Desde Pro", { from: "pro" })).status, 200); assert.deepEqual(await history(1), ["1 En vuelo", "2 Desde Pro"]); await minute(); await same();
  // Without the copy of the reviews nobody would see it: Supabase first.
  delete process.env.REVIEWS_D1_READ; s.asked.length = 0; assert.equal((await reply(ANA, 6, 0, "x")).status, 200); assert.ok(asked("dir_review_reply_write"));
});

test("before 913 or 0052 everything goes on as it was; undone, too; only the service reads or calls it; an account that is deleted leaves its queue", async () => {
  await start({ sql: false, d1: false }); for (const k of ["REVIEWS_D1_SYNC", "REVIEWS_D1_READ", "PLACE_D1_SYNC", "PLACE_D1_READ", "PLACE_D1_WRITE"]) process.env[k] = "1"; for (let i = 0; i < 4; i++) await b.app.syncArea(globalThis.__d1, b.rpc, "resenas", "demo.supabase.co", () => Date.now() + i * 60_000);
  assert.equal((await b.app.syncArea(globalThis.__d1, b.rpc, "respuestas", "demo.supabase.co")).reason, "schema"); s.asked.length = 0; assert.equal((await reply(ANA, 1, 0, "Una")).status, 200); assert.ok(asked("dir_review_reply_write")); assert.equal(await open(1), "Una"); assert.equal((await told()).length, 1); await drain(); assert.deepEqual(pending(), []);
  await start(); await reply(ANA, 1, 0, "x"); assert.equal(globalThis.__d1.queries, 0, "off, D1 is not touched");
  await start(); await on(); lose(); await reply(ANA, 1, 0, "Queda"); age(); const later = await b.app.olvidarNegocios(ANA); await later(); assert.equal((await of(1)).t, "Queda"); assert.deepEqual(d1("select * from first_actions"), []); await same();
  await s.pg.exec("reset role"); for (const role of ["anon", "authenticated"]) { assert.equal((await many(`select has_function_privilege('${role}','apply_dir_place_replies(jsonb,jsonb)','execute') p`))[0].p, false); assert.equal((await many(`select has_table_privilege('${role}','dir_place_replies','select') p`))[0].p, false); }
  const rows = await many("select * from dir_reviews order by id"); set("replies", "0"); set("schema", "0"); await admin(read("docs/infra/rollback/913_review_replies_apart.sql")); assert.deepEqual(await many("select * from dir_reviews order by id"), rows); assert.equal((await reply(ANA, 1, 1, "Al regresar")).status, 200); assert.equal(await open(1), "Al regresar");
  set("schema", "1"); await admin(migration("913")); set("replies", "1"); await on(); await same(); assert.match(read("cloudflare-worker.js"), /runReplyTells\(handler\.fetch, env, ctx\)/); assert.equal(state("leads"), "1");
});
