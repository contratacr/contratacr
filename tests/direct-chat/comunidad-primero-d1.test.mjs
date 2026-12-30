// Run: node --test tests/direct-chat/comunidad-primero-d1.test.mjs
// D1 saves first what anybody with an account leaves on the page of a business: a question, an answer that is not of the business, and "Estoy aquí" (docs/infra/comunidad-primero-d1.md). The real
// routes and readers over the real functions (_negocio.mjs), 916, 917, 920 and 921. Never a hosted database.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { ADMIN, ANA, EVA, LUIS, MARTA, P, business } from "./_negocio.mjs";
import { canonical, migration, person, read, uid } from "./_d1-primero.mjs";

const Q = (n) => uid(1000 + n), WRITE = "QUESTIONS_D1_WRITE", AREAS = ["resenas", "ficha", "preguntas"], COOKIE = /PRO_WS_COOKIE\s*=\s*['"]([^'"]+)/.exec(read("src/lib/pro/workspace-gate.ts"))[1], NADIE = uid(99);
const question = (n, who, place = 1, more = {}) => { const x = { id: Q(n), place_id: P(place), author_id: who, author_name_snapshot: `Persona ${n}`, body: `¿Pregunta ${n}?`, created_at: `2026-05-0${n} 10:00:00+00`, ...more }; return `insert into dir_questions(${Object.keys(x)}) values(${Object.values(x).map((v) => `'${v}'`)});`; };
const offer = (n, place, more = {}) => { const x = { id: uid(3000 + n), place_id: P(place), title: `Oferta ${n}`, terms: "Una por persona", starts_on: "2026-01-01", ends_on: "2026-12-31", on_checkin: true, status: "active", created_by: ANA, ...more }; return `insert into dir_place_offers(${Object.keys(x)}) values(${Object.values(x).map((v) => (v === "today" ? "dir_cr_today()" : `'${v}'`))});`; };
const b = await business({ part: "asks", area: "preguntas", areas: AREAS, tables: ["dir_answers", "dir_questions", "dir_place_checkins"], route: "respuestas", sql: "920", d1: "0065_community_first", before: { sql: ["916", "917"], d1: ["0045_refused_votes", "0055_answers_first"] }, write: WRITE, also: ["QUESTIONS_D1_SYNC", "QUESTIONS_D1_READ"],
  // 1: open; 2: asked by Eva; 4: hidden; 5: of another business; 6: of a pharmacy, not public.
  seed: `update profiles set full_name='  Nombre   Propio ';update profiles set full_name=null where id='${MARTA}';update dir_verticals set requires_license=true where id='pharmacy';update dir_places set lat=9.93,lng=-84.08 where id='${P(1)}';
   ${question(1, LUIS)}${question(2, EVA)}${question(4, LUIS, 1, { status: "hidden", moderation_reason: "Motivo", moderated_by: ADMIN, moderated_at: "2026-05-11" })}${question(5, ANA, 5)}${question(6, LUIS, 4)}
   ${offer(1, 1, { starts_on: "today", ends_on: "today" })}${offer(2, 1, { starts_on: "today", ends_on: "today", on_checkin: false })}${offer(3, 1, { starts_on: "2025-01-01", ends_on: "2025-02-01" })}`,
  more: `export * as qa from './src/app/api/lugar/[slug]/preguntas/route';export * as visit from './src/app/api/lugar/[slug]/checkin/route';export {readQuestions} from './src/lib/directory/d1/questions';export {tellRefused} from './src/lib/directory/community-write';
   export {olvidarNegocios} from './src/lib/account-deletion/olvidar';export {runCommunityTells} from './src/lib/projects/propuestas-minuto';export {near} from './src/lib/directory/d1/community-first';export {localizedNotificationCopy} from './src/lib/localized-notification';` });
const { s, start: begin, same, drain, minute, age, set, state, pending, count, many, admin, lose, asked } = b, d1 = (q, ...v) => globalThis.__d1.sql.prepare(q).all(...v);
/** What the route asks with tables inside others, which the client of _d1-primero.mjs does not do. */
const inside = { dir_questions: "select jsonb_build_object('dir_places',jsonb_build_object('slug',p.slug)) j from dir_questions t join dir_places p on p.id=t.place_id where t.id=$1", dir_answers: "select jsonb_build_object('dir_questions',jsonb_build_object('dir_places',jsonb_build_object('slug',p.slug))) j from dir_answers t join dir_questions q on q.id=t.question_id join dir_places p on p.id=q.place_id where t.id=$1",
  dir_places: "select jsonb_build_object('id',p.id,'name',p.name) j from dir_places p join dir_place_managers m on m.place_id=p.id where p.slug=$1 and m.user_id=$2 and m.status=$3" };
async function start(o) {
  await begin(o); await admin(migration("921")); globalThis.__jar = {}; const db = globalThis.__db;
  globalThis.__db = { ...db, from: (t) => ({ ...db.from(t), select: (cols, ...more) => {
    if (!/!inner/.test(cols)) return db.from(t).select(cols, ...more);
    const args = [], q = { eq: (_c, v) => { args.push(v); return q; }, maybeSingle: async () => { s.asked.push(`admin:${t}`); if (s.down) return { data: null, error: { message: "down" } }; return { data: (await many(inside[t], args))[0]?.j ?? null, error: null }; } }; return q;
  } }) };
}
const on = async ({ mode = "1", ...o } = {}) => { await b.on({ part: false, ...o }); set("answers", "1"); set("asks", mode); set("visits", mode); };
beforeEach(() => start()); after(() => s.pg?.close());
let acts = 0; const ids = () => { acts++; return { actionId: uid(9000 + acts), item: uid(5000 + acts) }; };
const send = async (route, who, body, slug, lang = "es") => { person(who); const r = await b.app[route].POST(new Request("https://site.test/x", { method: "POST", headers: { "content-type": "application/json", "accept-language": lang }, body: JSON.stringify(body) }), { params: Promise.resolve({ slug }) }); return { status: r.status, body: await r.json() }; };
const askIt = (who, body, { slug = "soda-uno", lang, ...more } = {}) => { const { actionId, item } = ids(); return send("qa", who, { type: "question", actionId, questionId: item, body, ...more }, slug, lang); };
const reply = (who, q, body, { slug = "soda-uno", lang, ...more } = {}) => { const { actionId, item } = ids(); return send("qa", who, { type: "answer", actionId, answerId: item, questionId: q, body, ...more }, slug, lang); };
const HERE = { lat: 9.9301, lng: -84.0801 }, FAR = { lat: 9.95, lng: -84.08 }, visit = (who, at = {}, slug = "soda-uno") => send("visit", who, at, slug);
const list = async (slug = "soda-uno") => { const r = await b.app.readQuestions(globalThis.__db).rpc("dir_place_questions_public", { p_slug: slug }); assert.equal(r.error, null); return r.data; };
const seen = async (who, slug = "soda-uno") => (await b.app.readQuestions(globalThis.__db).rpc("dir_place_checkin_state", { p_slug: slug, p_actor: who })).data;
const plain = (v) => JSON.parse(JSON.stringify(canonical(v), (k, x) => (["createdAt", "at", "created_at"].includes(k) ? "x" : x)));
const rows = async () => plain([await many("select id,place_id,author_id,author_name_snapshot,body,status from dir_questions order by id"), await many("select id,question_id,author_id,member_id,author_name_snapshot,is_owner,body,status from dir_answers order by id"), await many("select place_id,user_id,day::text,verified from dir_place_checkins order by 1,2,3")]);
const settle = async () => { for (let i = 0; i < 6 && pending().length; i++) { age(); await drain(); } }, close = (who, yes = true) => admin(`update profiles set is_disabled=${yes} where id='${who}'`), cost = () => s.asked.filter((x) => !x.startsWith("session:"));
const tell = () => b.app.tellRefused(globalThis.__db), told = () => many("select user_id,title,message,data->>'link' link from notifications order by message");

test("the same answers, rows and pages off, copying, comparing and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "copy", "compare", "first"]) {
    acts = 0; await start(); if (mode !== "off") await on({ write: mode !== "copy", mode: mode === "first" ? "1" : mode === "compare" ? "compare" : "0" }); s.asked.length = 0; const out = [], run = async (r) => { r = await r; out.push([r.status, plain(r.body)]); return r; };
    const q = (await run(askIt(EVA, "  ¿Tienen,  \"todos\"\n los días, 🙂? "))).body.questionId; await run(askIt(MARTA, "¿Abren hoy?", { lang: "en" })); await run(askIt(MARTA, "¿Abren mañana?"));
    for (const [text, more] of [["x"], ["Vea www.sitio.test"], ["x".repeat(301)], ["¿Otra vez?", { questionId: Q(1) }], ["¿Farmacia?", { slug: "farmacia" }], ["¿No hay?", { slug: "no-hay" }], ["Con\u00a0espacio raro"], ["¿Extra?", { extra: 1 }]]) await run(askIt(EVA, text, more));
    await run(askIt(ANA, "¿Siendo del negocio?")); for (let i = 0; i < 4; i++) await run(askIt(EVA, `¿Tope ${i}?`));
    await run(reply(LUIS, q, "De un cliente")); await run(reply(MARTA, Q(1), "Yes", { lang: "en" })); await run(reply(ANA, q, "La del negocio")); await run(reply(EVA, q, "La propia"));
    for (const [n, more] of [[4], [5], [77], [6, { slug: "farmacia" }], [1, { slug: "soda-dos" }], [1, { answerId: "x" }]]) await run(reply(EVA, Q(n), "x", more)); for (let i = 0; i < 4; i++) await run(reply(EVA, Q(1), `Número ${i}`));
    await run(visit(EVA)); await run(visit(EVA, FAR)); await run(visit(EVA, HERE)); await run(visit(EVA)); await run(visit(LUIS, HERE)); await run(visit(LUIS, HERE, "sin-reclamar")); await run(visit(ANA, HERE)); await run(visit(EVA, {}, "no-hay")); await run(visit(EVA, { lat: 99, lng: 0 })); await run(visit(EVA, { lat: 9 }));
    if (mode === "first") { await settle(); assert.ok(asked("area_apply")); assert.deepEqual(d1("select * from refused_changes"), [], "said while they waited"); } else assert.ok(!asked("area_apply") || mode === "compare");
    const pages = async () => plain([await list(), await seen(EVA), await seen(LUIS), await seen(ANA)]), now = await pages(); if (mode !== "off") { await minute(); await same(mode); } assert.deepEqual(await pages(), now, mode);
    all[mode] = [out, now, await rows(), (await many("select actor_id,action_id,input,result from dir_place_actions order by action_id")).map(canonical)];
    if (mode === "compare") { const n = (k) => Number(state(k) ?? 0); assert.ok(n("asks_same") > 8); assert.equal(n("asks_db_no"), 3, "her own question and, of what the copy does not say who wrote, the limits"); assert.equal(n("visits_same"), 7); assert.equal(n("visits_db_no") + n("visits_d1_no") + n("visits_other"), 0); }
  }
  for (const mode of ["copy", "compare", "first"]) assert.deepEqual(all[mode], all.off, mode);
  assert.deepEqual(all.off[2][0].filter((x) => /Abren/.test(x.body)).map((x) => x.author_name_snapshot), ["ContrataCR user", "Persona usuaria de ContrataCR"]);
  assert.deepEqual(all.off[0].slice(-10).map((r) => [r[0], r[1].verified ?? r[1].reason]), [[200, false], [200, false], [200, true], [200, true], [200, true], [200, false], [403, "checkin_own_place"], [404, "not_found"], [400, "invalid"], [400, "invalid"]]); assert.equal(all.off[0].at(-10)[1].offers.length, 1);
});

test("what each one asks of Supabase; off, D1 is not touched", async () => {
  const each = async () => { const out = []; for (const f of [() => askIt(EVA, "¿Una?"), () => reply(MARTA, Q(1), "Una"), () => visit(EVA)]) { s.asked.length = 0; assert.equal((await f()).status, 200); out.push(cost().length); } return out; };
  // An answer also asks whether the account is suspended.
  assert.deepEqual(await each(), [2, 5, 1]); assert.equal(globalThis.__d1.queries, 0);
  await start(); await on({ write: false, mode: "0" }); assert.deepEqual(await each(), [4, 7, 3]); await start(); await on({ mode: "0" }); assert.deepEqual(await each(), [4, 7, 3]); assert.deepEqual(d1("select * from first_actions"), []);
  await start(); await on(); assert.deepEqual(await each(), [1, 2, 1]); assert.ok(asked("area_apply")); await minute(); await same();
});

test("nobody without a session, from another site, or with a closed account; whoever is not closed goes on", async () => {
  for (const mode of ["off", "0", "compare", "1"]) {
    await start(); if (mode !== "off") await on({ mode }); const before = await rows(), three = (who) => Promise.all([askIt(who, "¿Una?"), reply(who, Q(1), "Una"), visit(who, HERE)]);
    for (const r of await three(null)) assert.equal(r.status, 401); globalThis.__foreign = true; for (const r of await three(EVA)) assert.equal(r.status, 403); globalThis.__foreign = false;
    await close(EVA); for (const r of [await askIt(EVA, "¿Una?"), await reply(EVA, Q(1), "Una"), await visit(EVA, HERE)]) assert.deepEqual([r.status, r.body.reason], [403, "account_disabled"], mode);
    assert.deepEqual(await rows(), before, mode); if (mode !== "off") { await minute(); await same(mode); assert.deepEqual(d1("select * from refused_changes"), []); assert.equal(await tell(), 0); }
    await close(EVA, false); for (const r of [await askIt(EVA, "¿Una?"), await reply(EVA, Q(1), "Una"), await visit(EVA, HERE)]) assert.equal(r.status, 200, mode);
  }
});

test("each one does only their own: nobody writes over another, nor as the business, nor sees the visits of another", async () => {
  await on(); const q = await askIt(EVA, "¿De Eva?"), id = q.body.questionId; await reply(MARTA, id, "De Marta"); await visit(EVA, HERE); await minute(); const before = await rows();
  for (const who of [LUIS, MARTA, ADMIN]) { assert.ok((await askIt(who, "¿Encima?", { questionId: id })).status >= 400); const [a] = d1("select id from dir_answers"); assert.ok((await reply(who, Q(1), "Encima", { answerId: a.id })).status >= 400); }
  assert.deepEqual(await rows(), before); await same(); assert.deepEqual([await seen(LUIS), await seen(NADIE)], [{ today: null, count: 0 }, { today: null, count: 0 }]);
  // The person of the session, whatever the browser sends.
  for (const extra of [{ actor: LUIS }, { p_actor: LUIS }, { user_id: LUIS }]) { assert.equal((await visit(MARTA, extra)).status, 400); assert.equal((await askIt(MARTA, "¿Una?", extra)).status, 400); }
  assert.equal((await reply(EVA, Q(1), "Como cliente")).body.isOwner, false); assert.equal((await reply(ANA, Q(1), "Como negocio")).body.isOwner, true);
  // From the workspace of a business that they do not work in, the database decides.
  globalThis.__jar = { [COOKIE]: ANA }; s.asked.length = 0; assert.equal((await reply(EVA, Q(1), "Por Ana")).status, 403); assert.equal((await askIt(EVA, "¿Por Ana?")).status, 200); assert.ok(!asked("area_apply")); await minute(); await same();
  // The page never says who, and D1 does not keep who wrote, their name before it arrives, nor where a person was.
  const page = JSON.stringify(await list()), kept = JSON.stringify([d1("select * from dir_questions"), d1("select * from dir_answers")]); for (const who of [EVA, MARTA, LUIS]) assert.ok(!page.includes(who) && !kept.includes(who));
  assert.ok(!/9\.930|84\.080/.test(JSON.stringify([d1("select * from first_actions"), d1("select * from dir_place_checkins"), d1("select * from pending_writes")])));
});

test("Supabase asks again who may, and what", async () => {
  await on(); const put = async (t, key, row, until = 9e3) => (await b.rpc("area_apply", { p_tables: [t], p_writes: [{ k: "x", t, key, row }], p_until: new Date(Date.now() + until).toISOString() })).results[0].ok, before = await rows();
  const N = uid(6000), step = (kind, more = {}, actor = EVA, en = false) => ({ carried: [{ turn: 0, actor, en, change: { actionId: uid(9900 + ++acts), ...(kind === "q" ? { questionId: N, slug: "soda-uno" } : { answerId: N, questionId: Q(1) }), body: "¿Buena?", ...more } }] });
  await close(MARTA);
  for (const bad of [null, {}, { carried: [] }, step("q", {}, null), step("q", {}, NADIE), step("q", {}, MARTA), step("q", {}, ANA), step("q", { questionId: Q(1) }), step("q", { slug: "farmacia" }), step("q", { slug: "no-hay" }), step("q", { body: "Vea www.sitio.test" }), step("q", { extra: 1 })]) assert.equal(await put("dir_questions", [N], bad), false, JSON.stringify(bad));
  assert.equal(await put("dir_questions", [Q(1)], step("q", { questionId: Q(1) })), false, "over the question of somebody else");
  for (const bad of [step("a", {}, null), step("a", {}, NADIE), step("a", {}, MARTA), step("a", {}, ANA), step("a", { questionId: Q(2) }), step("a", { questionId: Q(4) }), step("a", { authorName: "Lugar 1" }), step("a", { authorName: "Lugar 1" }, EVA, null)]) assert.equal(await put("dir_answers", [N], bad), false, JSON.stringify(bad));
  const day = d1("select date('now','-6 hours') d")[0].d, go = (more = {}) => ({ id: N, verified: true, created_at: new Date().toISOString(), ...more }), ago = (n) => new Date(Date.now() - n * 864e5);
  for (const [key, row] of [[[P(1), EVA, day], null], [[P(1), NADIE, day], go()], [[P(1), MARTA, day], go()], [[P(1), ANA, day], go()], [[uid(77), EVA, day], go()], [[P(1), EVA, "2020-01-01"], go()], [[P(1), EVA, "2020-01-01"], go({ created_at: "2020-01-01T15:00:00Z" })], [[P(1), EVA, day], go({ created_at: ago(2).toISOString() })]]) assert.equal(await put("dir_place_checkins", key, row), false, JSON.stringify([key, row]));
  assert.deepEqual(await rows(), before);
  for (const [t, key, row] of [["dir_questions", [N], step("q")], ["dir_answers", [N], step("a")], ["dir_place_checkins", [P(1), EVA, day], go()]]) { await assert.rejects(put(t, key, row, -1), /too late/); assert.equal(await put(t, key, row), true); assert.equal(await put(t, key, row), true); assert.equal(await count(t), before[["dir_questions", "dir_answers", "dir_place_checkins"].indexOf(t)].length + 1, t); }
  // What the team hid stays hidden when it arrives again.
  await b.rpc("dir_admin_qa_moderate", { p_actor: ADMIN, p_input: { actionId: uid(951), targetKind: "question", targetId: N, decision: "hide", reason: "No cumple", expectedStatus: "published" } }); assert.equal(await put("dir_questions", [N], step("q")), true); assert.equal((await many("select status from dir_questions where id=$1", [N]))[0].status, "hidden");
});

test("Supabase failing: kept, shown and sent once, in order; without D1, Supabase saves it as always", async () => {
  await on(); const fail = async (f) => { lose(); const r = await f(); assert.equal(r.status, 200); return r; };
  const q = await fail(() => askIt(EVA, "¿En vuelo?")); assert.equal(await count(`dir_questions where id='${q.body.questionId}'`), 0); let x = (await list()).items[0]; assert.deepEqual([x.id, x.name], [q.body.questionId, "Persona usuaria de ContrataCR"], "her name is not in D1");
  // Nobody answers or reports a question that the database does not have: it goes first.
  assert.equal((await reply(LUIS, q.body.questionId, "Muy pronto")).status, 503, "it is being sent"); age(); assert.equal((await reply(LUIS, q.body.questionId, "Primero la pregunta")).status, 200); assert.equal(await count(`dir_questions where id='${q.body.questionId}'`), 1); x = (await list()).items[0]; assert.deepEqual([x.name, x.answers.length], ["Nombre   Propio".replace(/\s+/g, " "), 1]);
  const own = await fail(() => askIt(MARTA, "¿Y del negocio?")); age(); assert.equal((await reply(ANA, own.body.questionId, "Sí")).body.isOwner, true);
  const flagged = await fail(() => askIt(MARTA, "¿Reportable?")); age(); assert.equal((await send("qa", EVA, { type: "flag", flagId: uid(7002), targetKind: "question", targetId: flagged.body.questionId, reason: "spam" }, "soda-uno")).status, 200);
  await fail(() => visit(EVA)); assert.equal((await seen(EVA)).count, 1); await fail(() => visit(EVA, HERE)); await fail(() => reply(MARTA, Q(1), "Una")); await settle(); await minute(); await same(); assert.deepEqual((await rows())[2].map((r) => r.verified), [true]); assert.equal(await tell(), 0);
  // The database saved it and its answer was lost.
  for (const f of [() => askIt(EVA, "¿Se pierde?"), () => reply(MARTA, Q(1), "Se pierde"), () => visit(LUIS, HERE)]) { s.slow = { after: async () => { throw new Error("lost"); } }; assert.equal((await f()).status, 200); await settle(); } await minute(); await same(); assert.equal(await tell(), 0); assert.equal(await count("dir_questions where body='¿Se pierde?'"), 1);
  // D1 does not answer.
  globalThis.__d1.down = true; const again = { type: "question", actionId: uid(8801), questionId: uid(8802), body: "¿Sin D1?" }; assert.equal((await send("qa", MARTA, again, "soda-uno")).status, 200); assert.equal((await reply(MARTA, Q(1), "Sin D1")).status, 200); assert.equal((await visit(MARTA, HERE)).status, 200); globalThis.__d1.down = false;
  await minute(); await same(); assert.equal((await send("qa", MARTA, again, "soda-uno")).status, 200); assert.equal(await count(`dir_questions where id='${again.questionId}'`), 1);
  // Neither of them: it is not said to be saved.
  s.down = true; set("asks", "0"); assert.equal((await askIt(LUIS, "¿Nadie?")).status, 503); s.down = false;
});

test("the same one twice, at once or later, is one; the limits hold with Supabase down", async () => {
  await on(); const one = { type: "question", actionId: uid(8801), questionId: uid(8802), body: "¿Una sola?" }, r = await Promise.all([send("qa", EVA, one, "soda-uno"), send("qa", EVA, one, "soda-uno")]); assert.deepEqual(r[0], r[1]); assert.deepEqual(r[0], { status: 200, body: { questionId: one.questionId, status: "published" } }); assert.equal((await send("qa", EVA, { ...one, body: "¿Con otro texto?" }, "soda-uno")).status, 400);
  const v = await Promise.all([visit(EVA), visit(EVA, HERE), visit(EVA)]); assert.deepEqual(v.map((x) => x.status), [200, 200, 200]); const last = await visit(EVA); assert.equal(last.body.verified, true); await settle(); await minute(); await same(); assert.equal(await count("dir_place_checkins"), 1);
  process.env[WRITE] = "0"; for (const inD1 of [true, false]) { if (!inD1) globalThis.__d1.sql.exec("delete from first_actions"); assert.deepEqual(await send("qa", EVA, one, "soda-uno"), r[0]); } assert.equal(await count("dir_questions where body='¿Una sola?'"), 1); process.env[WRITE] = "1";
  const out = []; for (let i = 0; i < 5; i++) { lose(); out.push((await askIt(EVA, `¿Caída ${i}?`)).status); } assert.deepEqual(out.slice(0, 4), [200, 200, 200, 200]); await settle(); await minute(); await same(); assert.equal(await count(`dir_questions where author_id='${EVA}' and created_at>now()-interval '1 day'`), 5); assert.equal((await askIt(EVA, "¿Otra?")).status, 429);
  // Thirty visits a day.
  await start(); await admin(`set session_replication_role=replica;insert into dir_places(id,slug,name,vertical_id,status) select ('00000000-0000-4000-8000-'||lpad((7000+i)::text,12,'0'))::uuid,'otra-'||i,'Otra '||i,'restaurant','published' from generate_series(1,30) i;insert into dir_place_checkins(place_id,user_id,day) select id,'${EVA}',dir_cr_today() from dir_places where slug like 'otra-%' and slug<>'otra-30';set session_replication_role=origin`); await on(); assert.equal((await visit(EVA)).status, 200); assert.equal((await visit(EVA, {}, "otra-30")).status, 429); assert.equal((await visit(LUIS)).status, 200);
});

test("what Supabase refuses later leaves the page, and whoever sent it hears it once, without the reason", async () => {
  await on(); lose(); const q = await askIt(EVA, "¿Tarde?"); lose(); await reply(MARTA, Q(1), "Tarde"); lose(); await visit(LUIS, HERE); await admin(`update dir_places set status='archived' where id='${P(1)}'`).catch(() => admin(`set session_replication_role=replica;update dir_places set status='draft' where id='${P(1)}';set session_replication_role=origin`));
  await settle(); await minute(); await same(); assert.equal(await count(`dir_questions where id='${q.body.questionId}'`), 0); assert.equal(await count("dir_place_checkins"), 0); assert.equal(d1("select * from refused_changes").length, 3);
  // By the job of every minute, only when there is something.
  const env = { DATOS_D1: globalThis.__d1, PUSH_WORKER_SECRET: "s" }; let calls = 0; const handle = async (r) => { calls++; assert.deepEqual(await r.json(), { aportes: true }); return new Response("{}"); }; assert.equal(await b.app.runCommunityTells(handle, env, null), "done");
  assert.equal(await tell(), 3); assert.equal(await tell(), 0); assert.equal(await b.app.runCommunityTells(handle, env, null), "empty"); assert.equal(calls, 1);
  const [raw] = await many("select type,title,message,data from notifications limit 1"); assert.match(b.app.localizedNotificationCopy(raw, "en").message, /^We could not save the last thing you sent about "Lugar 1"/);
  const notices = await told(); assert.deepEqual(notices.map((n) => n.user_id).sort(), [LUIS, EVA, MARTA].sort()); for (const n of notices) { assert.equal(n.title, "Lo que envió no se guardó"); assert.match(n.message, /^No pudimos guardar lo último que envió sobre "Lugar 1"\./); assert.equal(n.link, "/negocios/soda-uno"); }
});

test("a closed account while it waits, and one that is deleted", async () => {
  await on(); lose(); await askIt(EVA, "¿Tarde?"); lose(); await visit(EVA, HERE); await close(EVA); await settle(); await minute(); await same(); assert.equal(await count("dir_questions where body='¿Tarde?'"), 0); assert.equal(await count("dir_place_checkins"), 0);
  await start(); await on(); lose(); const q = await askIt(EVA, "¿Queda?"); lose(); await visit(EVA, HERE); age(); const later = await b.app.olvidarNegocios(EVA); assert.equal(await count(`dir_questions where id='${q.body.questionId}'`), 1, "as always, it reaches the database, which decides what stays"); await later(); assert.deepEqual([d1("select * from first_actions"), d1("select * from refused_changes")], [[], []]); await same();
});

test("back at once, in D1 or in the deployment, with something on its way: nothing is lost or twice", async () => {
  const back = { d1: () => { set("asks", "0"); set("visits", "0"); }, compare: () => { set("asks", "compare"); set("visits", "compare"); }, variable: () => { process.env[WRITE] = "0"; }, schema: () => set("schema", "apagada") };
  for (const [how, off] of Object.entries(back)) {
    await start(); await on(); lose(); const q = await askIt(EVA, "¿En vuelo?"); lose(); await reply(MARTA, Q(1), "En vuelo"); lose(); await visit(EVA, HERE); off(); age(); s.asked.length = 0;
    assert.equal((await reply(LUIS, q.body.questionId, "Después")).status, 200, how); assert.equal((await askIt(MARTA, "¿Después?")).status, 200, how); assert.equal((await visit(EVA)).status, 200, how); assert.ok(asked("dir_question_ask") && asked("dir_answer_post") && asked("dir_place_checkin"), how);
    set("schema", "1"); await settle(); await minute(); await same(how); assert.equal(await count("dir_questions where body in('¿En vuelo?','¿Después?')"), 2, how); assert.equal(await count("dir_answers where body in('En vuelo','Después')"), 2, how); assert.deepEqual((await rows())[2].map((r) => r.verified), [true], how); assert.deepEqual(d1("select * from refused_changes"), [], how);
  }
});

test("before 920 or 0065 everything goes on as it was; undone, too; only the service calls it", async () => {
  for (const without of [{ sql: false }, { d1: false }]) { await start(without); await b.on({ part: false }); for (const f of [() => askIt(EVA, "¿Una?"), () => reply(MARTA, Q(1), "Una"), () => visit(EVA, HERE)]) assert.equal((await f()).status, 200); assert.ok(!asked("area_apply")); assert.deepEqual(pending(), []); await minute(); await same(); }
  await start(); await s.pg.exec("reset role"); for (const role of ["anon", "authenticated"]) for (const f of ["apply_dir_questions(jsonb,jsonb)", "apply_dir_answers(jsonb,jsonb)", "apply_dir_place_checkins(jsonb,jsonb)", "dir_page_author(uuid,boolean)", "dir_place_checkin(uuid,jsonb)"]) assert.equal((await many(`select has_function_privilege('${role}','${f}','execute') p`))[0].p, false, f); await s.pg.exec("set role service_role");
  // Undone in order, the functions are as before, and it can be applied again.
  const source = () => many("select proname,prosrc from pg_proc where proname in('apply_dir_answers','apply_dir_questions','apply_dir_place_checkins','dir_page_author','dir_place_checkin') order by 1"), with920 = await source(), sql = (f) => globalThis.__d1.sql.exec(read(f));
  await on(); await askIt(EVA, "¿Una?"); await visit(EVA, HERE); const was = await rows(); set("asks", "0"); set("visits", "0"); await admin(read("docs/infra/rollback/921_closed_accounts_do_not_check_in.sql")); await admin(read("docs/infra/rollback/920_community_from_d1.sql")); sql("docs/infra/rollback/d1_0065_community_first.sql"); assert.deepEqual(await rows(), was);
  const undone = await source(); await begin({ sql: false }); assert.deepEqual(undone, await source()); await admin(migration("920")); await admin(migration("921")); assert.deepEqual(await source(), with920);
});
