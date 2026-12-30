// Run: node --test tests/direct-chat/respuestas-a-preguntas-primero-d1.test.mjs
// D1 saves the answer of a business to a question of its page first, and Supabase receives it after (docs/infra/lo-del-dueno-primero-d1.md, section 9): the real route and readers over the real
// functions (_negocio.mjs), 916 and 917. Never a hosted database.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { ADMIN, ANA, EVA, LUIS, MARTA, P, business } from "./_negocio.mjs";
import { HOST, canonical, migration, person, read, uid } from "./_d1-primero.mjs";

const Q = (n) => uid(1000 + n), A = (n) => uid(2000 + n), WRITE = "QUESTIONS_D1_WRITE", COOKIE = /PRO_WS_COOKIE\s*=\s*['"]([^'"]+)/.exec(read("src/lib/pro/workspace-gate.ts"))[1], AREAS = ["resenas", "preguntas"];
const question = (n, who, place = 1, more = {}) => { const x = { id: Q(n), place_id: P(place), author_id: who, author_name_snapshot: `Persona ${n}`, body: `¿Pregunta ${n}?`, created_at: `2026-05-0${n} 10:00:00+00`, ...more }; return `insert into dir_questions(${Object.keys(x)}) values(${Object.values(x).map((v) => `'${v}'`)});`; };
const said = (n, q, who, owner = false, at = "2026-05-10") => `insert into dir_answers(id,question_id,author_id,author_name_snapshot,is_owner,body,created_at) values('${A(n)}','${Q(q)}','${who}','Alguien',${owner},'Respuesta ${n}','${at}');`;
const b = await business({ part: "answers", area: "preguntas", areas: AREAS, tables: ["dir_answers", "dir_questions"], route: "respuestas", sql: "916", d1: "0055_answers_first",  write: WRITE, also: ["QUESTIONS_D1_SYNC", "QUESTIONS_D1_READ"],
  // 1: open; 2: with two answers of the business; 3: asked by Ana before; 4: hidden; 5: of another business; 6: of a pharmacy, not public; 7: open.
  seed: `update profiles set full_name='Nombre Propio';update dir_verticals set requires_license=true where id='pharmacy';${question(1, EVA)}${question(2, EVA)}${question(3, ANA)}${question(4, EVA, 1, { status: "hidden", moderation_reason: "Motivo", moderated_by: ADMIN, moderated_at: "2026-05-11" })}${question(5, EVA, 5)}${question(6, EVA, 4)}${question(7, LUIS)}
   ${said(1, 2, ANA, true)}${said(2, 2, ANA, true)}${said(3, 1, EVA)}`,
  more: `export * as qa from './src/app/api/lugar/[slug]/preguntas/route';export {readQuestions} from './src/lib/directory/d1/questions';export {unsavedChanges,closeUnsaved} from './src/lib/directory/unsaved-changes';export {olvidarNegocios} from './src/lib/account-deletion/olvidar';` });
const { s, start: begin, same, drain, minute, age, set, state, pending, count, many, admin, lose, asked } = b, d1 = (q, ...v) => globalThis.__d1.sql.prepare(q).all(...v);
/** What the route asks with tables inside others, which the client of _d1-primero.mjs does not do. */
const inside = { dir_questions: "select jsonb_build_object('dir_places',jsonb_build_object('slug',p.slug)) j from dir_questions t join dir_places p on p.id=t.place_id where t.id=$1", dir_answers: "select jsonb_build_object('dir_questions',jsonb_build_object('dir_places',jsonb_build_object('slug',p.slug))) j from dir_answers t join dir_questions q on q.id=t.question_id join dir_places p on p.id=q.place_id where t.id=$1",
  dir_places: "select jsonb_build_object('id',p.id,'name',p.name) j from dir_places p join dir_place_managers m on m.place_id=p.id where p.slug=$1 and m.user_id=$2 and m.status=$3" };
async function start(o) {
  await begin(o); if (o?.sql !== false) await admin(migration("917")); globalThis.__jar = {}; const db = globalThis.__db;
  globalThis.__db = { ...db, from: (t) => ({ select: (cols, ...more) => {
    if (!/!inner/.test(cols)) return db.from(t).select(cols, ...more);
    const args = [], q = { eq: (_c, v) => { args.push(v); return q; }, maybeSingle: async () => { s.asked.push(`admin:${t}`); if (s.down) return { data: null, error: { message: "down" } }; return { data: (await many(inside[t], args))[0]?.j ?? null, error: null }; } }; return q;
  } }) };
}
const on = async (o) => { await b.on(o); };
beforeEach(() => start()); after(() => s.pg?.close());
let acts = 0; const ids = () => { acts++; return { actionId: uid(9000 + acts), answerId: uid(5000 + acts) }; };
const send = async (who, body, slug) => { person(who); const r = await b.app.qa.POST(new Request("https://site.test/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ slug }) }); return { status: r.status, body: await r.json() }; };
const answer = (who, n, body, { slug = "soda-uno", ...more } = {}) => send(who, { type: "answer", ...ids(), questionId: Q(n), body, ...more }, slug);
const list = async (slug = "soda-uno") => { const r = await b.app.readQuestions(globalThis.__db).rpc("dir_place_questions_public", { p_slug: slug }); assert.equal(r.error, null); return r.data; };
const shown = async (n) => (await list()).items.find((x) => x.id === Q(n)).answers.map((a) => `${a.isOwner ? "negocio" : "persona"} ${a.name}: ${a.body}`);
const rows = () => many("select id,question_id,author_id,member_id,author_name_snapshot,is_owner,body,status from dir_answers order by id"), settle = async () => { for (let i = 0; i < 6 && pending().length; i++) { age(); await drain(); } };
const leaves = () => admin(`update dir_place_managers set status='revoked',revoked_at=now(),revoke_reason='left' where user_id='${ANA}'`), still = (v) => JSON.parse(JSON.stringify(canonical(v), (k, x) => (k === "createdAt" ? "x" : x)));

test("the same answers, rows and pages off, copying, with the switch of D1 off and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "copy", "part", "first"]) {
    acts = 0; await start(); if (mode !== "off") await on({ write: mode !== "copy", part: mode === "first" }); s.asked.length = 0; const out = [], run = async (r) => { r = await r; out.push([r.status, canonical(r.body)]); };
    await run(answer(ANA, 1, "  Sí,  \"todos\"\n los días 🙂 ")); await run(answer(ANA, 1, "Dos")); await run(answer(ANA, 1, "Tres")); await run(answer(ANA, 1, "Cuatro")); await run(answer(ANA, 2, "La tercera")); await run(answer(ANA, 2, "La cuarta"));
    for (const n of [3, 4, 5, 77]) await run(answer(ANA, n, "x")); await run(answer(ANA, 6, "x", { slug: "farmacia" })); await run(answer(ANA, 7, "x", { slug: "soda-dos" })); await run(answer(ANA, 7, "x", { slug: "no-hay" })); await run(answer(ANA, 7, "Vea www.sitio.test")); await run(answer(ANA, 7, "   ")); await run(answer(ANA, 7, "x".repeat(501))); await run(answer(ANA, 7, "x", { extra: 1 }));
    await run(answer(ANA, 7, "x", { answerId: A(1) })); await run(answer(ANA, 7, "Con\u00a0espacio raro")); await run(answer(EVA, 7, "De una clienta")); await run(answer(LUIS, 5, "La de Luis", { slug: "soda-luis" }));
    if (mode === "first") { assert.equal(s.asked.filter((x) => x === "area_apply").length, 6, "her own question was sent, and refused while she waited"); assert.deepEqual(d1("select * from refused_changes"), []); await settle(); } else assert.ok(!asked("area_apply"));
    const pages = async () => still([await list(), await list("soda-luis")]), now = await pages(); if (mode !== "off") { await minute(); await same(mode); } assert.deepEqual(await pages(), now, mode);
    all[mode] = [out, now, (await rows()).map(canonical), (await many("select actor_id,action_id,input,result from dir_place_actions order by action_id")).map(canonical)];
  }
  assert.deepEqual(all.copy, all.off); assert.deepEqual(all.part, all.off); assert.deepEqual(all.first, all.off);
  assert.deepEqual(all.off[0].map((r) => r[0]), [200, 200, 200, 429, 200, 429, 403, 404, 404, 404, 404, 404, 404, 400, 400, 400, 400, 400, 200, 200, 200]);
});

test("off, nothing new is asked, and D1 is not touched", async () => {
  const ask = async (f) => { s.asked.length = 0; await f(); return [...s.asked]; }, usual = ["session:profiles", "admin:professionals", "admin:profiles", "admin:dir_questions", "admin:dir_places", "dir_answer_post"];
  const off = await ask(() => answer(ANA, 1, "Una")); assert.deepEqual(off.filter((x) => !x.startsWith("session:")), usual.slice(1)); assert.equal(globalThis.__d1.queries, 0);
  const flag = await ask(() => send(EVA, { type: "flag", flagId: uid(7001), targetKind: "answer", targetId: A(1), reason: "spam" }, "soda-uno")); assert.deepEqual(flag.filter((x) => !x.startsWith("session:")), ["admin:dir_answers", "dir_qa_flag_create"]); assert.equal(globalThis.__d1.queries, 0);
  assert.deepEqual(await b.app.unsavedChanges(ANA, ["answers"]), []); assert.equal(globalThis.__d1.queries, 0);
});

test("D1 first: one question instead of four; the same one asked twice, at once, after or having gone back, is one answer", async () => {
  const cost = async (who = ANA, n = 1) => { s.asked.length = 0; assert.equal((await answer(who, n, "Una")).status, 200); return s.asked.filter((x) => !x.startsWith("session:")); };
  assert.equal((await cost()).length, 5); await start(); await on({ write: false }); assert.equal((await cost()).length, 7); assert.equal((await cost(EVA, 7)).length, 7); await start();
  await on(); assert.deepEqual(await cost(), ["admin:professionals", "area_apply"]); const other = await cost(EVA, 7); assert.equal(other.length, 7); assert.ok(other.includes("dir_answer_post"), "anybody else, in the database"); await same();
  const twice = { type: "answer", ...ids(), questionId: Q(7), body: "Una sola" }, r = await Promise.all([send(ANA, twice, "soda-uno"), send(ANA, twice, "soda-uno")]); assert.deepEqual(r[0], r[1]); assert.deepEqual(r[0], { status: 200, body: { answerId: twice.answerId, isOwner: true, status: "published" } });
  assert.deepEqual(await send(ANA, twice, "soda-uno"), r[0]); assert.equal((await send(ANA, { ...twice, body: "Otra" }, "soda-uno")).status, 400);
  process.env[WRITE] = "0"; for (const inD1 of [true, false]) { if (!inD1) globalThis.__d1.sql.exec("delete from first_actions"); assert.deepEqual(await send(ANA, twice, "soda-uno"), r[0]); }
  assert.equal(await count(`dir_answers where id='${twice.answerId}'`), 1); await minute(); await same();
});

test("another account cannot answer as the business, nor change or take away an answer of it: a client, another professional, whoever managed it, an administrator, nobody", async () => {
  for (const first of [true, false]) {
    await start(); if (first) await on(); const before = (await rows()).filter((x) => x.is_owner);
    for (const who of [EVA, LUIS, MARTA, ADMIN]) {
      const n = who === EVA ? 7 : 1, r = await answer(who, n, "Como si fuera el negocio"); assert.deepEqual([r.status, r.body.isOwner], [200, false]);
      const [row] = await many("select is_owner,author_name_snapshot n from dir_answers where id=$1", [r.body.answerId]); assert.deepEqual(row, { is_owner: false, n: "Nombre Propio" }, "with their own name, as always");
      assert.ok((await answer(who, n, "Encima", { answerId: A(1) })).status >= 400);
    }
    assert.equal((await answer(null, 1, "x")).status, 401); globalThis.__foreign = true; assert.equal((await answer(ANA, 1, "x")).status, 403); globalThis.__foreign = false;
    assert.ok((await answer(ANA, 5, "x", { slug: "soda-luis" })).body.isOwner === false); assert.deepEqual((await rows()).filter((x) => x.is_owner), before); assert.deepEqual(pending(), []); assert.deepEqual(d1("select * from first_actions"), []); if (first) await same();
    // In the workspace of another business, the database decides, by role; in their own page too.
    globalThis.__jar = { [COOKIE]: LUIS }; s.asked.length = 0; assert.equal((await answer(ANA, 5, "Por Luis", { slug: "soda-luis" })).status, 403); assert.deepEqual((await rows()).filter((x) => x.is_owner), before); assert.equal((await answer(ANA, 1, "La suya")).body.isOwner, true); assert.ok(!asked("area_apply")); if (first) await same();
  }
});

test("a closed account neither asks nor answers, with D1 off, copying and first; it costs nothing more, and whoever is not closed goes on", async () => {
  const close = (who, yes = true) => admin(`update profiles set is_disabled=${yes} where id='${who}'`), ask = (who) => send(who, { type: "question", actionId: uid(9000 + ++acts), questionId: uid(8000 + acts), body: "¿Tienen parqueo?" }, "soda-uno"), questions = () => many("select id from dir_questions order by id");
  for (const mode of ["off", "copy", "first"]) {
    await start(); if (mode !== "off") await on({ write: mode === "first" }); await close(ANA); await close(EVA); const was = await rows(), before = await questions();
    for (const r of [await answer(ANA, 1, "Una"), await answer(EVA, 7, "Una"), await ask(EVA)]) assert.deepEqual([r.status, r.body.reason], [403, "account_disabled"], mode);
    s.asked.length = 0; await ask(EVA); assert.deepEqual(s.asked.filter((x) => !x.startsWith("session:")), ["admin:profiles"], "one question, the one of always");
    assert.deepEqual(await rows(), was); assert.deepEqual(await questions(), before); if (mode !== "off") { await minute(); await same(mode); } assert.deepEqual(mode === "first" ? await b.app.unsavedChanges(ANA, ["answers"]) : [], [], "said now, not again later");
    await close(ANA, false); await close(EVA, false); assert.equal((await answer(ANA, 1, "Una")).status, 200); assert.equal((await ask(EVA)).status, 200);
  }
  // In their language, with "usted". And when nobody can say whether it is closed, nothing is published.
  await start(); await close(EVA); person(EVA); const said = async (en) => (await (await b.app.qa.POST(new Request("https://site.test/x", { method: "POST", headers: { "content-type": "application/json", "accept-language": en ? "en" : "es" }, body: JSON.stringify({ type: "question", actionId: uid(9999), questionId: uid(8999), body: "¿Abren hoy?" }) }), { params: Promise.resolve({ slug: "soda-uno" }) })).json()).error;
  assert.match(await said(false), /^Su cuenta está deshabilitada/); assert.match(await said(true), /^Your account is disabled/); await close(EVA, false); s.down = true; assert.equal((await ask(EVA)).status, 503); s.down = false;
  // Closed while the answer waits in D1: it does not arrive, and leaves the page.
  await start(); await on(); lose(); const late = await answer(ANA, 1, "Tarde"); assert.equal(late.status, 200); await close(ANA); await settle(); await minute(); await same(); assert.equal(await count(`dir_answers where id='${late.body.answerId}'`), 0); assert.ok(!(await shown(1)).some((x) => x.includes("Tarde")));
});

test("Supabase asks again who may, and what; refused, it goes back and they are told", async () => {
  await on(); lose(); const late = await answer(ANA, 1, "Tarde"); assert.equal(late.status, 200); assert.ok((await shown(1)).includes("negocio Lugar 1: Tarde")); await leaves(); await settle(); await minute(); await same();
  assert.equal(await count(`dir_answers where id='${late.body.answerId}'`), 0, "nor as an answer of anybody"); assert.ok(!(await shown(1)).some((x) => x.includes("Tarde")));
  assert.deepEqual((await b.app.unsavedChanges(ANA, ["answers"])).map((x) => [x.part, x.placeId, x.place]), [["answers", P(1), "Lugar 1"]]); assert.deepEqual(await b.app.unsavedChanges(EVA, ["answers"]), []);
  await b.app.closeUnsaved(EVA, { part: "answers", placeId: P(1), at: Date.now() }); assert.equal((await b.app.unsavedChanges(ANA, ["answers"])).length, 1); await b.app.closeUnsaved(ANA, { part: "answers", placeId: P(1), at: Date.now() }); assert.deepEqual(await b.app.unsavedChanges(ANA, ["answers"]), []);
  // The question was hidden by the team meanwhile.
  await start(); await on(); lose(); await answer(ANA, 1, "Tarde"); await b.rpc("dir_admin_qa_moderate", { p_actor: ADMIN, p_input: { actionId: uid(950), targetKind: "question", targetId: Q(1), decision: "hide", reason: "No cumple", expectedStatus: "published" } }); await settle(); await minute(); await same(); assert.equal((await b.app.unsavedChanges(ANA, ["answers"])).length, 1);
  await start(); await on(); const put = async (id, steps, until = 9e3) => (await b.rpc("area_apply", { p_tables: ["dir_answers"], p_writes: [{ k: "x", t: "dir_answers", key: [id], row: steps === null ? null : { body: "x", carried: steps } }], p_until: new Date(Date.now() + until).toISOString() })).results[0].ok;
  const N = uid(6000), step = (more = {}, actor = ANA) => ({ turn: 0, actor, change: { actionId: uid(9900 + ++acts), answerId: N, questionId: Q(1), body: "Buena", authorName: "Lugar 1", ...more } }), before = await rows();
  for (const bad of [null, "x", [], [step({}, null)], [step({}, uid(999))], [step({}, LUIS)], [step({}, EVA)], [step({}, MARTA)], [step({}, ADMIN)], [step({ answerId: A(1) })], [step({ questionId: Q(3) })], [step({ questionId: Q(4) })], [step({ questionId: Q(5) })], [step({ body: "Vea www.sitio.test" })], [step({ extra: 1 })]]) assert.equal(await put(N, bad), false, JSON.stringify(bad));
  assert.equal(await put(A(3), [step({ answerId: A(3) })]), false, "over the answer of somebody else"); assert.deepEqual(await rows(), before);
  const good = step(); await assert.rejects(put(N, [good], -1), /too late/); assert.equal(await put(N, [good]), true); assert.equal(await put(N, [good]), true); assert.equal(await count(`dir_answers where id='${N}'`), 1);
  await b.rpc("dir_admin_qa_moderate", { p_actor: ADMIN, p_input: { actionId: uid(951), targetKind: "answer", targetId: N, decision: "hide", reason: "No cumple", expectedStatus: "published" } }); assert.equal(await put(N, [good]), true); assert.equal((await many("select status from dir_answers where id=$1", [N]))[0].status, "hidden");
});

test("Supabase failing: kept, shown and sent once; without D1, Supabase saves it as always", async () => {
  await on(); lose(); const one = await answer(ANA, 1, "Una"); assert.deepEqual(one.body, { answerId: one.body.answerId, isOwner: true, status: "published" }); assert.equal(await count(`dir_answers where id='${one.body.answerId}'`), 0); await minute(); assert.ok((await shown(1)).includes("negocio Lugar 1: Una"));
  lose(); await answer(ANA, 7, "Otra"); await settle(); await minute(); await same(); assert.equal(await count("dir_answers where body in('Una','Otra')"), 2);
  s.slow = { after: async () => { throw new Error("lost"); } }; const lost = await answer(ANA, 1, "Se pierde la respuesta"); await settle(); await same(); assert.equal(await count(`dir_answers where id='${lost.body.answerId}'`), 1); assert.deepEqual(d1("select * from refused_changes"), []);
  // Nobody can report an answer that the database does not have: it goes first.
  lose(); const seen = await answer(ANA, 7, "Reportable"); age(); assert.equal((await send(EVA, { type: "flag", flagId: uid(7002), targetKind: "answer", targetId: seen.body.answerId, reason: "spam" }, "soda-uno")).status, 200); await same();
  // D1 does not answer: the same person, and anybody else.
  const again = { type: "answer", ...ids(), questionId: Q(7), body: "Sin D1" }; globalThis.__d1.down = true; assert.equal((await send(ANA, again, "soda-uno")).status, 200); assert.equal((await answer(EVA, 7, "Sin D1 tampoco")).status, 200); globalThis.__d1.down = false; await minute(); await same(); assert.equal((await send(ANA, again, "soda-uno")).status, 200); assert.equal(await count(`dir_answers where id='${again.answerId}'`), 1);
});

test("what D1 does not clearly know is asked: the limits, who asked, the hidden ones; two at once do not go over them", async () => {
  await on(); const decided = async (n, more) => { s.asked.length = 0; const r = await answer(ANA, n, "x", more); return [r.status, asked("dir_answer_post")]; };
  assert.deepEqual(await decided(3), [403, true], "her own question: refused while she waits, and the database says why"); assert.ok(!(await shown(3)).length); assert.deepEqual(await b.app.unsavedChanges(ANA, ["answers"]), []); assert.deepEqual(await decided(4), [404, true]); await same();
  // Whoever stops managing it while they wait answers as anybody else, with their own name, as always.
  s.slow = { before: leaves }; const r = await answer(ANA, 1, "Ya no"); assert.deepEqual([r.status, r.body.isOwner], [200, false]); assert.ok((await shown(1)).includes("persona Nombre Propio: Ya no")); await same(); await start(); await on();
  const all = await Promise.all([1, 2, 3, 4, 5].map((i) => answer(ANA, 1, `A la vez ${i}`))); assert.deepEqual(all.map((r) => r.status).sort(), [200, 200, 200, 429, 429]); await settle(); await minute(); await same();
  // Twenty a day, in every question.
  await start(); await admin(`set session_replication_role=replica;${Array.from({ length: 19 }, (_, i) => said(100 + i, 5, ANA, false, new Date().toISOString())).join("")}set session_replication_role=origin`); await on(); assert.deepEqual(await decided(1), [200, false]); assert.deepEqual(await decided(1), [429, true]); await minute(); await same();
});

test("back at once, in D1 or in the deployment, with an answer on its way: nothing is lost; what is copied does not say who wrote it", async () => {
  const back = { d1: () => set("answers", "0"), variable: () => { process.env[WRITE] = "0"; }, schema: () => set("schema", "apagada") };
  for (const [how, off] of Object.entries(back)) {
    await start(); await on(); lose(); await answer(ANA, 1, "En vuelo"); off(); age(); s.asked.length = 0; assert.equal((await answer(ANA, 1, "Después")).status, 200, how); assert.ok(asked("dir_answer_post"), how); assert.equal(await count("dir_answers where body in('En vuelo','Después')"), 2, how); set("schema", "1"); await minute(); await same(how); assert.deepEqual((await shown(1)).filter((x) => x.startsWith("negocio")), ["negocio Lugar 1: En vuelo", "negocio Lugar 1: Después"]);
  }
  assert.deepEqual(Object.keys(b.app.TABLES.dir_answers), ["id", "question_id", "author_name_snapshot", "is_owner", "body", "status", "created_at"]); for (const row of d1("select * from dir_answers")) assert.ok(!JSON.stringify(row).includes(ANA));
  await start(); await on(); lose(); const mine = await answer(ANA, 1, "Queda"); age(); const later = await b.app.olvidarNegocios(ANA); await later(); assert.equal(await count(`dir_answers where id='${mine.body.answerId}'`), 1); assert.deepEqual(d1("select * from first_actions"), []); await same();
});

test("before 916 or 0055 everything goes on as it was; undone, too; only the service calls it", async () => {
  for (const without of [{ sql: false }, { d1: false }]) {
    await start(without); for (const k of ["REVIEWS_D1_SYNC", "QUESTIONS_D1_SYNC", "QUESTIONS_D1_READ", WRITE]) process.env[k] = "1"; for (const a of AREAS) for (let i = 0; i < 4; i++) await b.app.syncArea(globalThis.__d1, b.rpc, a, HOST, () => Date.now() + i * 60_000);
    set("answers", "1"); await drain(); assert.notEqual(state("leads"), "1"); s.asked.length = 0; assert.equal((await answer(ANA, 1, "Una")).status, 200); assert.ok(asked("dir_answer_post")); assert.deepEqual(pending(), []);
  }
  await start(); await s.pg.exec("reset role"); for (const role of ["anon", "authenticated"]) assert.equal((await many(`select has_function_privilege('${role}','apply_dir_answers(jsonb,jsonb)','execute') p`))[0].p, false); await s.pg.exec("set role service_role");
  await on(); await answer(ANA, 1, "Una"); const was = await rows(), sql = (f) => globalThis.__d1.sql.exec(read(f)); set("answers", "0"); await admin(read("docs/infra/rollback/917_closed_accounts_do_not_answer.sql")); await admin(read("docs/infra/rollback/916_answers_from_d1.sql")); sql("docs/infra/rollback/d1_0055_answers_first.sql"); assert.deepEqual(await rows(), was); assert.equal((await answer(ANA, 1, "Al regresar")).status, 200);
  sql("cloudflare/d1/datos/migrations/0055_answers_first.sql"); await admin(migration("916")); await admin(migration("917")); await on(); assert.equal((await answer(ANA, 7, "Otra vez")).status, 200); await same();
  assert.match(read(".github/workflows/cloudflare-compatibility.yml"), /QUESTIONS_D1_WRITE: \$\{\{ vars\.QUESTIONS_D1_WRITE \}\}/); assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"QUESTIONS_D1_WRITE"/);
});
