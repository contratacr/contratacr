// Run: node --test tests/direct-chat/recorrido-de-solicitudes.test.mjs
// Correcting a guided request, choosing somebody else without closing it, and withdrawing a proposal: the real routes on an in-memory Postgres and the real D1
// tables on SQLite, with the switches off (production) and on (test). Never a hosted database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ANA, BETO, CARLA, FOR_CARLA, LUIS, OPEN, P_BETO, P_CARLA, app as routes, bundle, call, choose, many, on, same, send, sql, start, status, tells } from "./_propuestas.mjs";

const app = () => routes;
const RESPUESTAS = { issue: "leak", area: "kitchen", when: "today" }, photo = (who, n) => `https://media.contratacr.com/contratacr/portfolio/${who}/${n}.webp`;
const edit = (who, x = {}, id = OPEN) => call(who, "requests", "PATCH", { id, action: "edit", categoryId: "plomeria", description: "Texto", ...x });
const row = async (id = OPEN) => (await many(`select category_id,title,description,guided_answers,photo_urls,client_phone_snapshot phone from projects where id='${id}'`))[0];
const heard = () => globalThis.__notices.map((n) => [n[0], n[1], n[2].split(":")[2]]);
/** Off as in production, copying, and with D1 first as in test: the three answer the same. */
const each = async (go) => { for (const mode of ["off", "copy", "first"]) { await start(); await sql("alter table profiles add phone text"); if (mode !== "off") await on({ write: mode === "first" }); await go(mode); if (mode !== "off") { await same(mode); assert.deepEqual(tells(), []); } } };
const withdraw = (who, proposalId) => call(who, "proposals", "PATCH", { action: "withdraw", proposalId });

test("answers, photos and phone are corrected, and only whoever has a proposal waiting hears it", async () => each(async (mode) => {
  const b = (await send(BETO)).proposalId; await send(CARLA); await withdraw(CARLA, (await many(`select id from proposals where professional_id='${P_CARLA}'`))[0].id); globalThis.__notices.length = 0;
  assert.equal((await edit(ANA, { guidedAnswers: RESPUESTAS, photoUrls: [photo(ANA, 1), photo(LUIS, 2)], phone: "8888-1234" })).status, 200, mode);
  const r = await row(); assert.deepEqual([r.guided_answers, r.photo_urls, r.phone], [RESPUESTAS, [photo(ANA, 1)], "88881234"]); assert.equal((await many(`select phone from profiles where id='${ANA}'`))[0].phone, "88881234");
  assert.deepEqual(heard(), [["new_project", BETO, "editada"]]);
  // Nothing new: nobody is told. Only the phone: neither.
  assert.equal((await edit(ANA, { guidedAnswers: RESPUESTAS, photoUrls: [photo(ANA, 1)] })).status, 200); assert.equal((await edit(ANA, { phone: "87771234" })).status, 200); assert.equal(heard().length, 1);
  assert.deepEqual([(await edit(ANA, { phone: "22221234" })).status, (await edit(ANA, { phone: "123" })).status, (await edit(ANA, { guidedAnswers: { issue: "leak" } })).status, (await edit(LUIS, { photoUrls: [] })).status], [400, 400, 400, 403]);
  assert.deepEqual((await row()).guided_answers, RESPUESTAS); assert.equal((await many(`select status from proposals where id='${b}'`))[0].status, "pending");
}));

test("another service asks its questions again, and stays as it is once somebody answered", async () => each(async (mode) => {
  const otra = { categoryId: "electricidad", description: "" }, { guidedSetFor } = await bundle("export * from './src/lib/projects/guided-questions';"), suyas = Object.fromEntries(guidedSetFor("electricidad").questions.map((q) => [q.id, q.options[0].id]));
  assert.equal((await edit(ANA, otra)).code, "faltan_respuestas", mode); assert.equal((await row()).category_id, "plomeria");
  assert.equal((await edit(ANA, { ...otra, guidedAnswers: suyas })).status, 200); const r = await row(); assert.deepEqual([r.category_id, r.guided_answers], ["electricidad", suyas]); assert.notEqual(r.title, "Solicitud 101");
  await send(BETO); assert.equal((await edit(ANA, { guidedAnswers: RESPUESTAS })).code, "servicio_fijo"); assert.equal((await row()).category_id, "electricidad");
  // One asked to a single professional is about their service.
  assert.equal((await edit(ANA, { ...otra, guidedAnswers: suyas }, FOR_CARLA)).code, "servicio_fijo");
}));

test("somebody else is chosen without closing the request, and both hear it", async () => each(async (mode) => {
  const b = (await send(BETO)).proposalId, c = (await send(CARLA)).proposalId; assert.equal((await choose(ANA, b)).status, 200); globalThis.__notices.length = 0;
  const otro = (who, proposalId, insteadOf) => call(who, "proposals", "PATCH", { action: "choose", proposalId, insteadOf });
  // Without saying instead of whom, or saying somebody who is not there, it stays; also for another account, and the one already chosen.
  assert.deepEqual([(await choose(ANA, c)).status, (await otro(ANA, c, P_CARLA)).status, (await otro(LUIS, c, P_BETO)).status, (await otro(ANA, b, P_BETO)).status], [409, 409, 403, 409], mode);
  assert.equal((await otro(ANA, c, P_BETO)).status, 200, mode); const now = await status(); assert.deepEqual([now.status, now.pro], ["in_progress", P_CARLA]);
  assert.deepEqual(await many("select id,status from proposals order by status"), [{ id: c, status: "accepted" }, { id: b, status: "declined" }]);
  assert.deepEqual(globalThis.__notices.map((n) => [n[0], n[1]]).sort(), [["project_proposal_accepted", CARLA], ["project_proposal_declined", BETO]]);
  await sql(`update professionals set is_banned=true where id='${P_BETO}'`); assert.equal((await otro(ANA, b, P_CARLA)).code, "no_disponible");
}));

test("published again, whoever keeps a proposal hears it; the one withdrawn does not come back", async () => each(async (mode) => {
  await send(BETO); const c = (await send(CARLA)).proposalId; assert.equal((await withdraw(CARLA, c)).status, 200, mode);
  for (const st of ["cancelled", "open"]) assert.equal((await call(ANA, "requests", "PATCH", { id: OPEN, status: st })).status, 200);
  assert.deepEqual(heard().filter((n) => n[2] === "reabierta"), [["new_project", BETO, "reabierta"]]);
  assert.deepEqual((await many("select professional_id pro,status,withdrawn_at is not null w from proposals order by professional_id")), [{ pro: P_BETO, status: "pending", w: false }, { pro: P_CARLA, status: "declined", w: true }]);
}));

test("a proposal is withdrawn by its professional while nobody was chosen, and can be sent again", async () => each(async (mode) => {
  const b = (await send(BETO)).proposalId, c = (await send(CARLA)).proposalId; assert.deepEqual([(await withdraw(CARLA, b)).status, (await withdraw(ANA, b)).status, (await withdraw(null, b)).status], [404, 404, 401], mode);
  assert.equal((await withdraw(BETO, b)).status, 200); assert.equal((await withdraw(BETO, b)).status, 200); assert.deepEqual(heard(), [["proposal_withdrawn", ANA, "retirada"]]);
  assert.equal((await choose(ANA, b)).code, "retirada"); assert.deepEqual((await app().loadProposalsForOwner(OPEN, ANA)).map((p) => p.id), [c]); assert.equal((await app().loadOwnProposal(OPEN, BETO)).proposal.status, "withdrawn");
  // Again: it is a new one for the client, and it can be chosen.
  const cards = globalThis.__cards.length, again = await send(BETO, OPEN, { price: 9000 }); assert.deepEqual([again.status, again.updated, again.proposalId], [200, false, b], mode); assert.deepEqual([globalThis.__cards.length, globalThis.__cards.at(-1).updated], [cards + 1, false]);
  assert.deepEqual((await many(`select price,status,withdrawn_at w from proposals where id='${b}'`))[0], { price: 9000, status: "pending", w: null });
  assert.equal((await choose(ANA, b)).status, 200); assert.equal((await withdraw(BETO, b)).status, 409); assert.equal((await status()).pro, P_BETO);
}));

test("with somebody chosen, one withdrawn before is not told that another was chosen", async () => each(async () => {
  const b = (await send(BETO)).proposalId, c = (await send(CARLA)).proposalId; await withdraw(BETO, b); globalThis.__notices.length = 0;
  assert.equal((await choose(ANA, c)).status, 200); assert.deepEqual(globalThis.__notices.map((n) => n[1]), [CARLA]);
}));

test("the page: cancelling the question chooses nobody, each proposal opens its own conversation, and creating the profile comes back", () => {
  const page = readFileSync("src/components/projects/solicitud-propuestas.tsx", "utf8");
  assert.doesNotMatch(page, /const ok = await confirm/); assert.equal((page.match(/const \{ confirmed \} = await confirm/g) ?? []).length, 2);
  assert.doesNotMatch(page, /href="\/mensajes"/); assert.match(page, /abrirConversacion\(p\.professionalId, vista\.projectId\)/); assert.match(page, /\/registro\/profesional\?redirect=\$\{encodeURIComponent/);
});

test("the question before applying is a question, not an application", async () => {
  const { textoDePregunta } = await bundle("export * from './src/lib/jobs/postulacion';");
  for (const en of [false, true]) { const text = textoDePregunta({ en, saludo: "Ana", puesto: "Cajero" }); assert.match(text, /"Cajero"/); assert.match(text, en ? /question/ : /pregunta/); assert.doesNotMatch(text, /quiero postular|would like to apply|https?:|curr[ií]culum|resume/i); }
});

test("what is half written survives a reload, only for its account and for two days", async () => {
  const store = new Map(); globalThis.window = { sessionStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } };
  const { guardarAMedias, leerAMedias, olvidarAMedias } = await bundle("export * from './src/lib/borrador-a-medias';"), { now } = Date;
  try {
    guardarAMedias("solicitud", null, { a: 1 }); assert.equal(store.size, 0); guardarAMedias("solicitud", ANA, { a: 1 });
    assert.deepEqual([leerAMedias("solicitud", ANA), leerAMedias("solicitud", LUIS), leerAMedias("solicitud", null), leerAMedias("propuesta:1", ANA)], [{ a: 1 }, null, null, null]);
    Date.now = () => now() + 49 * 3600e3; assert.equal(leerAMedias("solicitud", ANA), null); Date.now = now; olvidarAMedias("solicitud"); assert.equal(leerAMedias("solicitud", ANA), null);
  } finally { Date.now = now; delete globalThis.window; }
});
