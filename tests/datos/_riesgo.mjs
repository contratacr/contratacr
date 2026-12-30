// The three risks of docs/infra/puerta-de-datos.md, tried on any side: `sitio` is supabase-js with the service key, of Postgres or of the engine. Not a test.
import assert from "node:assert/strict";
import { uid } from "./_motor.mjs";
import { ANA } from "./_llamadas.mjs";

/** The same numbers each time. */
export const dado = (seed) => () => { seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31; return seed / 2 ** 31; };
/** Two or more people at once over the same quota: how each round ended. Nobody goes over it, and what was given is what is written. */
export async function cupos(sitio, rondas, { seed = 7 } = {}) {
  const r = dado(seed), out = [];
  for (let i = 0; i < rondas; i++) {
    const id = uid(10_000 + i), cuota = 1 + Math.floor(r() * 5), gente = 2 + Math.floor(r() * 6), de = i % 2 ? () => 1 : () => 1 + Math.floor(r() * 3), pide = Array.from({ length: gente }, de);
    const made = await sitio.from("zz_padre").insert({ id, owner_id: ANA, cuota }); assert.equal(made.error, null);
    const all = await Promise.all(pide.map((n, k) => sitio.rpc("zz_toma", { p_id: id, p_n: n, p_quien: `${i}-${k}` }))), got = pide.filter((_, k) => !all[k].error);
    for (const a of all) if (a.error) assert.deepEqual([a.error.code, a.error.hint], ["54000", "zz_full"]);
    const { data } = await sitio.from("zz_padre").select("usados,zz_hija(texto,orden)").eq("id", id).single(), sum = got.reduce((x, y) => x + y, 0);
    assert.equal(data.usados, sum, `round ${i}: ${data.usados} written and ${sum} given`); assert.ok(sum <= cuota, `round ${i}: ${sum} of ${cuota}`); assert.equal(data.zz_hija.length, got.length); assert.equal(new Set(data.zz_hija.map((h) => h.orden)).size, got.length);
    // One at a time the order does not matter: exactly as many as fit.
    if (i % 2) assert.equal(got.length, Math.min(gente, cuota)); out.push(i % 2 ? [cuota, gente, got.length] : [cuota, gente]);
  }
  return out;
}
/** The 50 lists of a person: with 47, eight at once are three more. The function of the site, with its advisory lock. */
export async function listas(sitio, rondas) {
  const out = [];
  for (let i = 0; i < rondas; i++) {
    const quien = uid(20_000 + i), hace = "2026-01-01T00:00:00+00:00", lista = (n) => uid((30_000 + i) * 1000 + n);
    assert.equal((await sitio.from("dir_saved_lists").insert(Array.from({ length: 47 }, (_, n) => ({ id: lista(n), owner_id: quien, name: `L${n}`, created_at: hace })))).error, null);
    const all = await Promise.all(Array.from({ length: 8 }, (_, n) => sitio.rpc("dir_saved_list_mutate", { p_actor: quien, p_input: { actionId: lista(500 + n), action: "create", listId: lista(100 + n), name: "x" } })));
    // The same change twice at once, and two different ones with the same revision: only one of each.
    const [a, b] = await Promise.all([1, 2].map((n) => sitio.rpc("dir_saved_list_mutate", { p_actor: quien, p_input: { actionId: lista(600 + n), action: "rename", listId: lista(0), name: `n${n}`, revision: 1 } })));
    const same = await Promise.all([1, 2].map(() => sitio.rpc("dir_saved_list_mutate", { p_actor: quien, p_input: { actionId: lista(700), action: "rename", listId: lista(1), name: "doble", revision: 1 } })));
    const { count } = await sitio.from("dir_saved_lists").select("id", { count: "exact", head: true }).eq("owner_id", quien).eq("status", "active");
    out.push([all.filter((x) => !x.error).length, count, [a, b].map((x) => x.error?.code ?? "sí").sort(), same.map((x) => x.error?.code ?? x.data.revision).sort()]);
  }
  return out;
}
/** A change of something encrypted, cut in each one of its operations, before and after it. */
export async function cortes(m, pide) {
  const id = uid(40_000), quien = { rol: "service_role", persona: null }, viejo = { nombre: "viejo", correo: "viejo@correo.test", codigo: "1".repeat(32) }, nuevo = { nombre: "nuevo", correo: "nuevo@correo.test", codigo: "2".repeat(32) }, out = { cortes: 0, nada: 0, todo: 0 };
  const req = (metodo, consulta, cuerpo) => ["pide", [{ metodo, ruta: "zz_padre", consulta, cabeceras: {}, cuerpo: cuerpo && JSON.stringify(cuerpo) }, quien]];
  const ve = async () => (await pide.from("zz_padre").select("nombre,correo,codigo").eq("id", id)).data, minuto = (ms) => m.claro("minuto", [], { ms, corte: null });
  for (const [que, antes, llamada, espera] of [
    ["mete", null, req("POST", "", { id, owner_id: ANA, ...nuevo }), [[], [nuevo]]],
    ["cambia", viejo, req("PATCH", `?id=eq.${id}`, nuevo), [[viejo], [nuevo]]],
    ["borra", viejo, req("DELETE", `?id=eq.${id}`), [[viejo], []]],
  ]) for (const despues of [false, true]) for (let en = 1; ; en++) {
    await m.llama("minuto", [], { ms: 0, corte: null }); await pide.from("zz_padre").delete().eq("id", id); if (antes) assert.equal((await pide.from("zz_padre").insert({ id, owner_id: ANA, ...antes })).error, null);
    const r = await m.llama(...llamada, { corte: { en, despues } }); if (r.ops < en) break;
    out.cortes++; await m.llama(null, [], { corte: null }); const now = await ve(), k = espera.findIndex((e) => JSON.stringify(e) === JSON.stringify(now));
    assert.notEqual(k, -1, `${que}, cut in ${en} (${despues ? "after" : "before"}): ${JSON.stringify(now)}`); out[k ? "todo" : "nada"]++;
    // Two minutes later nothing is left that no row names, and what is named opens.
    await minuto(130_000); await minuto(260_000); assert.deepEqual(await ve(), now);
    const [{ n }] = await m.filas("select count(correo)+count(codigo) n from datos_zz_padre"), { results: [s] } = await m.contacto.prepare("select count(*) n from datos_sellados where tabla='zz_padre'").all();
    assert.equal(s.n, n, `${que}, cut in ${en}: ${s.n} encrypted and ${n} named`);
  }
  await m.llama(null, [], { ms: 0, corte: null }); return out;
}
/** The caps of questions, answers and reports, with several at once, in `soda-uno`. `ayer`: leaves its questions as of two days ago, so that the 30 of a business do not stop the next round. */
export async function preguntas(sitio, rondas, ayer) {
  const out = [], si = (all) => { for (const a of all) if (a.error) assert.equal(a.error.code, "54000", JSON.stringify(a.error)); return all.filter((a) => !a.error).length; }, mete = async (t, rows) => assert.equal((await sitio.from(t).insert(rows)).error, null), varias = (n, f) => Promise.all(Array.from({ length: n }, (_, k) => f(k)));
  for (let i = 0; i < rondas; i++) {
    const id = (n) => uid((60_000 + i) * 1000 + n), quien = id(0), yo = id(1), ask = (who, n) => sitio.rpc("dir_question_ask", { p_actor: who, p_input: { actionId: id(500 + n), questionId: id(n), slug: "soda-uno", body: `¿Tienen esto ${n}?`, authorName: "Persona" } });
    const q = (n, who) => ({ id: id(n), place_id: uid(101), author_id: who, author_name_snapshot: "Persona", body: `Pregunta ${n}` });
    // Three of five; the same request twice at once; three answers to one question; eighteen of twenty reports.
    await mete("dir_questions", [10, 11, 12].map((n) => q(n, quien))); const cinco = si(await varias(5, (k) => ask(quien, 20 + k))), doble = await varias(2, () => ask(id(2), 30));
    const tres = si(await varias(5, (k) => sitio.rpc("dir_answer_post", { p_actor: yo, p_member: null, p_input: { actionId: id(600 + k), answerId: id(40 + k), questionId: id(10), body: "Sí", authorName: "Persona" } })));
    await mete("dir_qa_flags", Array.from({ length: 18 }, (_, n) => ({ id: id(100 + n), target_kind: "question", target_id: id(200 + n), reporter_id: yo, reason: "fake" })));
    const veinte = si(await varias(3, (k) => sitio.rpc("dir_qa_flag_create", { p_actor: yo, p_input: { flagId: id(150 + k), targetKind: "question", targetId: id(10 + k), reason: "spam" } })));
    await ayer(); await mete("dir_questions", Array.from({ length: 28 }, (_, n) => q(300 + n, id(700 + n)))); const lugar = si(await varias(4, (k) => ask(id(800 + k), 50 + k))); await ayer();
    out.push([cinco, doble.map((x) => x.error?.code ?? x.data.status), tres, veinte, lugar]);
  }
  return out;
}
/** What is left of a person who asked, answered (as anybody and as a business) and reported. `borra`: deletes the account. */
export const cuenta = async (sitio, borra) => {
  const yo = uid(70_001), otra = uid(70_002), id = (n) => uid(70_100 + n), ok = (r) => assert.equal(r.error, null), ask = (who, n) => sitio.rpc("dir_question_ask", { p_actor: who, p_input: { actionId: id(50 + n), questionId: id(n), slug: "soda-uno", body: `¿Tienen esto ${n}?`, authorName: who === yo ? "Persona Real" : "Vecina" } }).then(ok);
  await ask(yo, 1); await ask(otra, 2); const r = (n, mas) => ({ id: id(n), question_id: id(2), author_id: yo, author_name_snapshot: "Persona Real", is_owner: false, body: "Yo digo que sí", ...mas });
  ok(await sitio.from("dir_answers").insert([r(11, {}), r(12, { is_owner: true }), r(13, { is_owner: true, author_name_snapshot: "Otro nombre" }), r(14, { author_id: otra, member_id: yo, is_owner: true })]));
  ok(await sitio.rpc("dir_qa_flag_create", { p_actor: yo, p_input: { flagId: id(21), targetKind: "question", targetId: id(2), reason: "other", message: "Esa persona es mi vecina" } })); await borra(yo);
  const [q, a, f] = await Promise.all([sitio.from("dir_questions").select("*").in("id", [id(1), id(2)]).order("id"), sitio.from("dir_answers").select("*").eq("question_id", id(2)).order("id"), sitio.from("dir_qa_flags").select("*").eq("id", id(21))]); for (const x of [q, a, f]) ok(x);
  return [q.data, a.data, f.data].map((l) => l.map(({ created_at: _, ...x }) => { void _; return x; }));
};
/** What a round of `resenas` has to give. */
export const RESENAS = [["PT409", "PT409", "PT409", "sí"], ["54000", "sí"], ["sí", "sí", "sí", "sí", "sí"], 5, ["54000", "54000", "sí"], ["PT409", "PT409", "sí", 2]];
/** Reviews with several at once: one for each person and business, ten a day, twenty reports, one first reply, and each vote counted once. */
export async function resenas(sitio, rondas, gente = [ANA, uid(2), uid(3), uid(4), uid(5), uid(6)]) {
  const out = [], codes = (all) => all.map((a) => a.error?.code ?? "sí").sort(), varias = (n, f) => Promise.all(Array.from({ length: n }, (_, k) => f(k))), mete = async (t, rows) => assert.equal((await sitio.from(t).insert(rows)).error, null);
  for (let i = 0; i < rondas; i++) {
    const id = (n) => uid((90_000 + i) * 1000 + n), yo = id(0), hace = new Date(Date.now() - 3_600_000).toISOString();
    const hace_ = (who, n, slug = "soda-dos") => sitio.rpc("dir_review_submit", { p_actor: who, p_input: { actionId: id(500 + n), reviewId: id(n), slug, revision: 0, rating: 4, comment: "Buena", authorName: "Persona" } });
    // The same person in two windows: one review. With nine of the day, one more.
    const dos = codes(await varias(4, (k) => hace_(yo, 10 + k))), [una] = (await sitio.from("dir_reviews").select("id").eq("author_id", yo)).data, tope = id(1), fila = (n, author_id, place_id) => ({ id: id(n), place_id, author_id, author_name_snapshot: "Persona", rating: 3, comment: "x", created_at: hace }); assert.ok(una);
    await mete("dir_reviews", Array.from({ length: 9 }, (_, k) => fila(20 + k, tope, uid(121 + k)))); const pocas = codes(await Promise.all([hace_(tope, 30, "soda-uno"), hace_(tope, 31)]));
    const votos = codes(await Promise.all(gente.slice(1).map((p_actor) => sitio.rpc("dir_review_helpful_vote", { p_actor, p_slug: "soda-dos", p_review_id: una.id, p_helpful: true })))), n = (await sitio.rpc("dir_review_helpful_vote", { p_actor: gente[1], p_slug: "soda-dos", p_review_id: una.id, p_helpful: true })).data.helpful;
    // With nineteen reports of the day, one more.
    await mete("dir_reviews", Array.from({ length: 22 }, (_, k) => fila(100 + k, id(300 + k), uid(102)))); await mete("dir_review_flags", Array.from({ length: 19 }, (_, k) => ({ id: id(150 + k), review_id: id(100 + k), reporter_id: id(2), reason: "fake", input_hash: "e".repeat(64), created_at: hace })));
    const flags = codes(await varias(3, (k) => sitio.rpc("dir_review_flag_create", { p_actor: id(2), p_input: { flagId: id(180 + k), reviewId: id(119 + k), reason: "spam" } })));
    // Two of the business reply at once: one reply, and the one who changes it keeps the text that it had.
    await mete("dir_reviews", [fila(40, id(3), uid(101))]); const responde = (n, replyRevision) => sitio.rpc("dir_review_reply_write", { p_actor: ANA, p_member: null, p_input: { actionId: id(190 + n), reviewId: id(40), reply: `Gracias ${n}`, replyRevision } }), replies = codes(await varias(3, (k) => responde(k, 0)));
    assert.equal((await responde(5, 1)).error, null); replies.push((await sitio.from("dir_review_reply_history").select("id").eq("review_id", id(40))).data.length);
    out.push([dos, pocas, votos, n, flags, replies]);
  }
  return out;
}
/** What is left of a person who wrote reviews, voted and reported. */
export const cuentaResenas = async (sitio, borra) => {
  const yo = uid(70_001), id = (n) => uid(70_300 + n), ok = (r) => assert.equal(r.error, null, JSON.stringify(r.error)), fila = (n, mas) => ({ id: id(n), place_id: uid(102), author_id: id(50 + n), author_name_snapshot: "Vecina", rating: 4, comment: "Me gustó", ...mas });
  ok(await sitio.rpc("dir_review_submit", { p_actor: yo, p_input: { actionId: id(90), reviewId: id(1), slug: "soda-uno", revision: 0, rating: 5, comment: "Fui con mi familia", authorName: "Persona Real" } })); ok(await sitio.from("dir_reviews").insert([fila(2), fila(3)]));
  ok(await sitio.rpc("dir_review_helpful_vote", { p_actor: yo, p_slug: "soda-dos", p_review_id: id(2), p_helpful: true })); for (const [n, message] of [[2, "Esa persona es mi vecina"], [3, "Es mentira"]]) ok(await sitio.rpc("dir_review_flag_create", { p_actor: yo, p_input: { flagId: id(20 + n), reviewId: id(n), reason: "other", message } }));
  ok(await sitio.rpc("dir_admin_review_moderate", { p_actor: uid(4), p_input: { actionId: id(91), reviewId: id(3), target: "review", decision: "dismiss", reason: "No hay nada", expectedStatus: "published" } })); await borra(yo);
  // The one that is open is decided afterwards: what it said goes away then.
  const antes = (await sitio.from("dir_review_flags").select("*").in("id", [id(22), id(23)]).order("id")).data; ok(await sitio.rpc("dir_admin_review_moderate", { p_actor: uid(4), p_input: { actionId: id(92), reviewId: id(2), target: "review", decision: "hide", reason: "Es cierto", expectedStatus: "published" } }));
  const [r, v, f] = await Promise.all([sitio.from("dir_reviews").select("*").in("id", [id(1), id(2), id(3)]).order("id"), sitio.from("dir_review_helpful_votes").select("*").eq("review_id", id(2)), sitio.from("dir_review_flags").select("*").in("id", [id(22), id(23)]).order("id")]); for (const x of [r, v, f]) ok(x);
  for (const x of [...antes, ...f.data]) { assert.match(x.visitor_hash, /^[0-9a-f]{64}$/); assert.equal(x.reporter_id, null); } return [antes, r.data, v.data, f.data].map((l) => l.map((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !/_at$|^visitor_hash$/.test(k)))));
};
/** One answer more with fifty-nine of the day, three at once; and three people who confirm at once are three. */
export async function atributos(sitio, rondas) {
  const out = [], KEYS = ["reservations", "delivery", "takeaway", "sinpe", "parking", "wifi", "terrace", "vegetarianOptions", "petFriendly", "accessible"], hace = new Date(Date.now() - 3_600_000).toISOString();
  for (let i = 0; i < rondas; i++) {
    const id = (n) => uid((95_000 + i) * 1000 + n), di = (who, slug, key) => sitio.rpc("dir_place_attribute_answer", { p_actor: who, p_input: { slug, key, answer: "yes" } });
    assert.equal((await sitio.from("dir_place_attribute_answers").insert(Array.from({ length: 59 }, (_, k) => ({ place_id: uid(121 + (k % 6)), key: KEYS[Math.floor(k / 6)], user_id: id(0), answer: "yes", created_at: hace, updated_at: hace })))).error, null);
    const tope = (await Promise.all(["takeaway", "parking", "terrace"].map((k) => di(id(0), "soda-dos", k)))).map((a) => a.error?.code ?? "sí").sort(), tres = await Promise.all([1, 2, 3, 3].map((n) => di(id(n), `otra-${6 + (i % 6)}`, KEYS[Math.floor(i / 6) % 10])));
    const { count } = await sitio.from("dir_place_attribute_answers").select("key", { count: "exact", head: true }).in("user_id", [id(1), id(2), id(3)]); out.push([tope, tres.map((a) => a.error?.code ?? "sí"), count]);
  }
  return out;
}
/** The caps of `vitrina` with several at once, on a business that ANA manages: offers in force, events of the day, and one "about" of the same version. How many got in of each. */
export async function vitrina(sitio, lugar, base) {
  const id = (n) => uid(base + n), dia = (n) => new Date(Date.now() - 6 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10), varias = (n, f) => Promise.all(Array.from({ length: n }, (_, k) => f(k))), si = (all) => all.filter((a) => !a.error).length;
  const ofertas = si(await varias(9, (k) => sitio.rpc("dir_owner_offer_write", { p_actor: ANA, p_member: null, p_input: { op: "create", offerId: id(k), placeId: lugar, title: `Oferta ${k}`, terms: "x", startsOn: dia(0), endsOn: dia(5), onCheckin: false } })));
  const eventos = si(await varias(13, (k) => sitio.rpc("dir_event_mutate", { p_actor: ANA, p_member: null, p_input: { actionId: id(100 + k), action: "create", eventId: id(200 + k), placeId: lugar, event: { title: `Evento ${k}`, startsAt: `${dia(5)}T18:00:00Z` } } })));
  const acerca = si(await varias(3, (k) => sitio.rpc("dir_owner_place_about_write", { p_actor: ANA, p_member: null, p_input: { actionId: id(300 + k), placeId: lugar, revision: 0, about: `Texto ${k}` } })));
  return [ofertas, eventos, acerca];
}
