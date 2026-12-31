// Run: node --test tests/datos/negocios-permisos.test.mjs
// Who may act for a business, with `negocios` here and while it is not (docs/infra/puerta-de-datos.md). Each of the three places that say who manages (the table of the area, the copy of every minute and Supabase) is
// changed on its own: with the area here only its table counts, and while it is in Supabase only Supabase. Everybody is invented.
import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { cliente, de, motor, SITIO, uid } from "./_motor.mjs";
import { siembra } from "./_siembra.mjs";

const DUENNA = uid(41), ENCARGADO = uid(42), OTRA = uid(43), AUTORA = uid(44), LUGAR = uid(7700), SLUG = "permiso-uno";
const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const no = (r, code, hint) => { assert.equal(r.error?.code, code, JSON.stringify(r)); if (hint) assert.equal(r.error.hint, hint, JSON.stringify(r.error)); };
let m, d, n = 0, G = {};
const id = () => uid(7_000_000 + ++n);

const mete = async (tabla, o) => { const k = Object.keys(o); await m.datos.prepare(`insert into ${tabla}(${k}) values(${k.map((_, i) => `?${i + 1}`)})`).bind(...Object.values(o)).run(); };
const copia = (o) => ({ _k: o.id, _h: "x", _at: 1, _seen: 1, ...o });
const prepara = async (cambios = []) => {
  m = await motor({ cambios }); await siembra(m); d = cliente(m, SITIO);
  const base = { id: LUGAR, slug: SLUG, vertical_id: "restaurant", name: "Permiso Uno", status: "published", claim_status: "claimed" };
  await mete("datos_dir_places", base); const { claim_status: _, ...enCopia } = base; void _; await mete("dir_places", copia({ ...enCopia, claim_status: "claimed" }));
  await mete("dir_place_details", copia({ id: LUGAR, attributes: "{}" }));
  m.fuente.filas.dir_places.push({ ...base, verification_level: "unverified", attributes: {} });
  for (const [quien, role] of [[DUENNA, "owner"], [ENCARGADO, "manager"]]) {
    const g = { id: id(), place_id: LUGAR, user_id: quien, role, status: "active" }; G[quien] = g.id;
    await mete("datos_dir_place_managers", { ...g, granted_by: DUENNA, claim_id: uid(999) }); await mete("dir_place_managers", copia(g)); m.fuente.filas.dir_place_managers.push({ ...g });
  }
};
before(() => prepara(), { timeout: 120_000 });
after(() => m.stop());

/** Whether this person manages the place in the table of the area, and in what Supabase says. The copy stays as it was: active. */
const enD1 = (quien, si) => m.datos.prepare(`update datos_dir_place_managers set status=?2,revoked_at=?3,revoke_reason=?4 where id=?1`).bind(G[quien], ...si ? ["active", null, null] : ["revoked", "2026-01-02T03:04:05+00:00", "staff"]).run();
const enSupabase = (quien, si) => { m.fuente.filas.dir_place_managers.find((x) => x.id === G[quien]).status = si ? "active" : "revoked"; };

const pregunta = (quien) => d.rpc("dir_question_ask", { p_actor: quien, p_input: { actionId: id(), questionId: id(), slug: SLUG, body: "¿Abren el domingo?", authorName: "Persona" } });
const resena = async () => { const reviewId = id(); bien(await d.rpc("dir_review_submit", { p_actor: AUTORA, p_input: { actionId: id(), reviewId, slug: SLUG, revision: 0, rating: 4, comment: "Muy bueno todo", authorName: "Persona" } })); return reviewId; };
let laResena;
const contesta = (quien, reviewId) => d.rpc("dir_review_reply_write", { p_actor: quien, p_member: null, p_input: { actionId: id(), reviewId, reply: `Gracias ${n}` } });
const porContestar = (quien) => d.rpc("dir_review_reply_targets", { p_actor: quien, p_slug: SLUG });
const puedeVotar = async (quien) => bien(await d.rpc("dir_place_reviews_sorted", { p_slug: SLUG, p_sort: "recientes", p_after: null, p_actor: quien })).canVote;
const voto = (quien) => d.rpc("dir_review_helpful_vote", { p_actor: quien, p_slug: SLUG, p_review_id: laResena, p_helpful: true });
const atributo = (quien) => d.rpc("dir_place_attribute_answer", { p_actor: quien, p_input: { slug: SLUG, key: "parking", answer: "yes" } });
const oferta = (quien) => d.rpc("dir_owner_offer_write", { p_actor: quien, p_member: null, p_input: { op: "end", offerId: id(), placeId: LUGAR } });
const acerca = (quien) => d.rpc("dir_owner_place_about_write", { p_actor: quien, p_member: null, p_input: { actionId: id(), placeId: LUGAR, about: "Cocina de casa" } });
const evento = (quien) => d.rpc("dir_event_mutate", { p_actor: quien, p_member: null, p_input: { actionId: id(), action: "create", eventId: id(), placeId: LUGAR, event: { title: "Feria del sábado", startsAt: new Date(Date.now() + 5 * 86_400_000).toISOString() } } });
const lectura = (quien) => d.rpc("dir_owner_offers_read", { p_actor: quien, p_member: null, p_place: LUGAR });
const foto = (quien) => { const mediaId = id(); return d.rpc("dir_place_photo_add", { p_actor: quien, p_member: null, p_input: { actionId: id(), mediaId, slug: SLUG, sha256: n.toString(16).padStart(64, "0"), width: 800, height: 600, path1600: `dir-places/${mediaId}/1600.webp`, path800: `dir-places/${mediaId}/800.webp`, path320: `dir-places/${mediaId}/320.webp`, url: `https://contratacr.com/api/fotos-lugar/${mediaId}` } }).then((r) => ({ ...r, mediaId })); };
const quita = (quien, mediaId) => d.rpc("dir_place_photo_remove", { p_actor: quien, p_member: null, p_input: { actionId: id(), mediaId } });

/** Everything that only who manages the place may do: refused. */
const nada = async (quien) => {
  no(await contesta(quien, laResena), "42501", "dir_reply_not_manager");
  assert.equal(bien(await porContestar(quien)), null);
  no(await oferta(quien), "42501", "dir_tool_not_manager"); no(await acerca(quien), "42501", "dir_tool_not_manager"); no(await evento(quien), "42501", "dir_tool_not_manager"); no(await lectura(quien), "42501", "dir_tool_not_manager");
};

test("with negocios here, who is taken off stops at once, although the copy and Supabase still say they manage", { timeout: 120_000 }, async () => {
  laResena = await resena();
  const suya = await foto(ENCARGADO); assert.equal(bien(suya).photo.status, "approved");
  m.fuente.pedidas.length = 0;
  no(await pregunta(ENCARGADO), "42501", "dir_qa_own_place"); no(await atributo(ENCARGADO), "42501", "dir_attr_own_place"); no(await voto(ENCARGADO), "42501", "review_vote_self");
  assert.equal(await puedeVotar(ENCARGADO), false); assert.equal(bien(await porContestar(ENCARGADO)).length, 1); bien(await lectura(ENCARGADO)); bien(await acerca(ENCARGADO));
  await enD1(ENCARGADO, false);
  await nada(ENCARGADO);
  assert.equal(await puedeVotar(ENCARGADO), true);
  assert.equal(bien(await foto(ENCARGADO)).photo.status, "pending", "a picture of somebody who no longer manages waits for the team");
  // Its own picture it may still take away; the one of the business of another manager, no.
  const deLaDuenna = await foto(DUENNA); bien(deLaDuenna); no(await quita(ENCARGADO, deLaDuenna.mediaId), "42501", "dir_photo_not_owner");
  bien(await pregunta(ENCARGADO)); bien(await atributo(ENCARGADO)); bien(await voto(ENCARGADO));
  assert.ok(!m.fuente.pedidas.some((p) => /dir_place(s|_managers)$/.test(p)), `asked of Supabase: ${m.fuente.pedidas}`);
  await enD1(ENCARGADO, true);
});

test("with negocios here, another account can do nothing of it, and who is only in the copy or in Supabase neither", { timeout: 120_000 }, async () => {
  await nada(OTRA);
  const deLaDuenna = await foto(DUENNA); bien(deLaDuenna); no(await quita(OTRA, deLaDuenna.mediaId), "42501", "dir_photo_not_owner");
  assert.equal(bien(await foto(OTRA)).photo.status, "pending");
  // The team never moderates what is of its own place.
  const pendiente = await foto(OTRA);
  no(await d.rpc("dir_admin_photo_moderate", { p_actor: DUENNA, p_input: { actionId: id(), mediaId: pendiente.mediaId, decision: "approve", expectedStatus: "pending" } }), "42501", "dir_review_self_moderation");
});

test("claims with negocios here: another account touches nothing, who manages does not decide, and once taken off it is one more", { timeout: 60_000 }, async () => {
  const lugar = uid(7800), slug = "permiso-reclamo", quien = uid(45), reclamo = id(), codigo = "c".repeat(64);
  await mete("datos_dir_places", { id: lugar, slug, vertical_id: "restaurant", name: "Permiso Reclamo", status: "published", claim_status: "claimed" });
  await mete("datos_dir_place_managers", { id: id(), place_id: lugar, user_id: DUENNA, role: "owner", status: "active", granted_by: DUENNA, claim_id: uid(999) });
  const encargado = id(); await mete("datos_dir_place_managers", { id: encargado, place_id: lugar, user_id: ENCARGADO, role: "manager", status: "active", granted_by: DUENNA });
  const disputa = (actor) => d.rpc("dir_claim_open", { p_actor: actor, p_input: { actionId: id(), claimId: actor === quien ? reclamo : id(), slug, method: "document_review", dispute: true, evidence: { documents: [{ path: `dir-claims/${reclamo}/other-1.pdf`, kind: "other" }] } } });
  no(await disputa(ENCARGADO), "22023", "dir_claim_already_manager"); bien(await disputa(quien));
  const pide = (f, actor, mas = {}) => d.rpc(f, { p_actor: actor, p_input: { actionId: id(), claimId: reclamo, ...mas } });
  no(await pide("dir_claim_withdraw", OTRA), "P0002"); no(await pide("dir_claim_send_code", OTRA, { codeHash: codigo }), "P0002"); no(await pide("dir_claim_verify_code", OTRA, { codeHash: codigo }), "P0002");
  assert.equal(bien(await d.rpc("dir_claim_read", { p_actor: OTRA, p_claim: reclamo })), null);
  no(await pide("dir_claim_review", quien, { decision: "approve" }), "42501", "dir_claim_self_review");
  for (const f of ["dir_claim_review", "dir_admin_claim_decide"]) no(await pide(f, ENCARGADO, { decision: "approve" }), "42501", "dir_claim_conflict");
  // By its name: only the site calls these, so a session is refused anyway, and a closed account before that.
  const cerrada = await cliente(m, de(quien, { cerrada: true })).rpc("dir_claim_withdraw", { p_actor: quien, p_input: { actionId: id(), claimId: reclamo } }); no(cerrada, "42501"); assert.equal(cerrada.error.message, "ACCOUNT_CLOSED");
  await m.datos.prepare("update datos_dir_place_managers set status='revoked',revoked_at=?2,revoke_reason='staff' where id=?1").bind(encargado, "2026-01-02T03:04:05+00:00").run();
  assert.equal(bien(await pide("dir_claim_review", ENCARGADO, { decision: "reject", reason: "No es suyo" })).status, "rejected");
});

test("a closed account asks for nothing by itself", { timeout: 60_000 }, async () => {
  // What a suspension stops in a business is checked by the routes of the site, before any of this: the engine does not know it, as the SQL functions do not.
  const cerrada = cliente(m, de(DUENNA, { cerrada: true }));
  // By its name: an open session is also refused here, as these are only of the site.
  const fuera = (r) => { no(r, "42501"); assert.equal(r.error.message, "ACCOUNT_CLOSED"); };
  for (const t of ["dir_places", "dir_place_managers"]) fuera(await cerrada.from(t).select("id"));
  fuera(await cerrada.rpc("dir_owner_offers_read", { p_actor: DUENNA, p_member: null, p_place: LUGAR }));
  no(await cliente(m, de(DUENNA)).rpc("dir_owner_offers_read", { p_actor: DUENNA, p_member: null, p_place: LUGAR }), "42501");
});

test("the business itself is only written by the site: not by another account, by who was taken off, by a closed one nor by its own manager", { timeout: 60_000 }, async () => {
  const pide = (cliente_) => cliente_.rpc("dir_place_mutate", { p_actor: DUENNA, p_input: { action: "status", actionId: id(), placeId: LUGAR, revision: 1, status: "hidden" } });
  await enD1(ENCARGADO, false);
  try {
    for (const quien of [de(OTRA), de(ENCARGADO), de(DUENNA), { rol: "anon", persona: null }]) no(await pide(cliente(m, quien)), "42501");
    for (const quien of [de(DUENNA, { cerrada: true }), de(OTRA, { cerrada: true })]) { const r = await pide(cliente(m, quien)); no(r, "42501"); assert.equal(r.error.message, "ACCOUNT_CLOSED"); }
    for (const tabla of ["dir_places", "dir_place_history"]) no(await cliente(m, de(OTRA)).from(tabla).select("*"), "42501");
  } finally { await enD1(ENCARGADO, true); }
  assert.deepEqual(await m.filas("select status,revision from datos_dir_places where id=?1", LUGAR), [{ status: "published", revision: 1 }]);
});

test("reports of a place are only written and resolved by the site: not by another account, its manager, a visitor nor a closed one", { timeout: 60_000 }, async () => {
  const reportId = id(), datos = { reportId, kind: "wrong_info", message: "El horario está mal", email: null };
  const pide = [
    (c) => c.rpc("dir_report_create", { p_actor: OTRA, p_slug: SLUG, p_input: datos }),
    (c) => c.rpc("dir_report_resolve", { p_actor: OTRA, p_input: { actionId: id(), reportId, decision: "accept" } }),
    (c) => c.rpc("dir_admin_report_resolve", { p_actor: OTRA, p_input: { actionId: id(), reportId, decision: "hide", reason: "Ya no existe", revision: 1 } }),
  ];
  bien(await d.rpc("dir_report_create", { p_actor: null, p_slug: SLUG, p_input: datos }));
  for (const uno of pide) {
    for (const quien of [de(OTRA), de(DUENNA), { rol: "anon", persona: null }]) no(await uno(cliente(m, quien)), "42501");
    no(await uno(cliente(m, de(OTRA, { cerrada: true }))), "42501");
  }
  assert.deepEqual(await m.filas("select status,reporter_id from datos_dir_reports_negocios where id=?1", reportId), [{ status: "open", reporter_id: null }]);
  assert.deepEqual(await m.filas("select status,revision from datos_dir_places where id=?1", LUGAR), [{ status: "published", revision: 1 }]);
});

test("a business is added and changed only by the site for who it says: not by hand, not by another account, by who was taken off nor by a closed one", { timeout: 60_000 }, async () => {
  const lugar = () => ({ name: "Gimnasio Nuevo", slug: "gimnasio-nuevo", vertical: "fitness", adminArea1: "Heredia", adminArea2: "Flores" });
  const altas = [["dir_place_owner_create", () => ({ actionId: id(), claimId: id(), placeId: id(), place: lugar() })], ["dir_place_self_signup", () => ({ actionId: id(), claimId: id(), placeId: id(), method: "document_review", place: lugar() })], ["dir_admin_place_create", () => ({ actionId: id(), place: { name: "Del equipo", vertical: "fitness" } })]];
  for (const quien of [de(OTRA), de(DUENNA), { rol: "anon", persona: null }, de(DUENNA, { cerrada: true })]) {
    for (const [f, pedido] of altas) no(await cliente(m, quien).rpc(f, { p_actor: DUENNA, p_input: pedido() }), "42501");
    for (const [f, mas] of [["dir_owner_place_update", { action: "hours", hours: [] }], ["dir_owner_place_attributes_write", { attributes: { parking: true } }]])
      no(await cliente(m, quien).rpc(f, { p_actor: DUENNA, p_member: null, p_input: { actionId: id(), placeId: LUGAR, revision: 1, ...mas } }), "42501");
  }
  const horas = (actor) => d.rpc("dir_owner_place_update", { p_actor: actor, p_member: null, p_input: { actionId: id(), placeId: LUGAR, revision: 1, action: "hours", hours: [] } });
  const atributos = (actor) => d.rpc("dir_owner_place_attributes_write", { p_actor: actor, p_member: null, p_input: { actionId: id(), placeId: LUGAR, revision: 1, attributes: { parking: true } } });
  await enD1(ENCARGADO, false);
  try { for (const actor of [OTRA, ENCARGADO]) for (const f of [horas, atributos]) no(await f(actor), "42501", "dir_tool_not_manager"); }
  finally { await enD1(ENCARGADO, true); }
  assert.deepEqual(await m.filas("select status,revision from datos_dir_places where id=?1", LUGAR), [{ status: "published", revision: 1 }]);
  assert.deepEqual(await m.filas("select count(*) n from datos_dir_places where slug='gimnasio-nuevo'"), [{ n: 0 }]);
});

test("the code to the phone and the permit of a pharmacy: only the site, only for who added the business and still owns it", { timeout: 60_000 }, async () => {
  const pedidos = [["dir_owner_phone_send_code", { placeId: LUGAR, codeHash: "a".repeat(64) }], ["dir_owner_phone_verify", { placeId: LUGAR, codeHash: "a".repeat(64) }], ["dir_admin_pharmacy_verify", { actionId: id(), placeId: LUGAR, revision: 1, permitNumber: "PS-1", evidence: { kind: "document", reference: "abc" } }]];
  for (const quien of [de(OTRA), de(DUENNA), { rol: "anon", persona: null }, de(DUENNA, { cerrada: true })]) for (const [f, p_input] of pedidos) no(await cliente(m, quien).rpc(f, { p_actor: DUENNA, p_input }), "42501");
  // An owner that did not add it, another account and a manager: the same answer as for a place that is not there.
  for (const actor of [DUENNA, OTRA, ENCARGADO]) for (const [f, p_input] of pedidos.slice(0, 2)) no(await d.rpc(f, { p_actor: actor, p_input }), "P0002");
  assert.deepEqual(await m.filas("select count(*) n from datos_dir_place_phone_checks"), [{ n: 0 }]);
});

test("what is read by hand is of the table of the area: hidden there, it is not shown although the copy still publishes it", { timeout: 60_000 }, async () => {
  const lee = () => Promise.all(["dir_place_reviews_public", "dir_place_questions_public", "dir_place_about_public", "dir_place_offers_public", "dir_place_events_public", "dir_place_photos_public", "dir_place_attribute_state"].map(async (f) => [f, bien(await d.rpc(f, { p_slug: SLUG }))]));
  const antes = await lee(); assert.ok(antes.every(([, v]) => v !== null), JSON.stringify(antes));
  await m.datos.prepare("update datos_dir_places set status='hidden' where id=?1").bind(LUGAR).run();
  try {
    // The offers of a place that is not published are an empty list, and the text about it too, as in SQL.
    for (const [f, v] of await lee()) assert.ok(v === null || (Array.isArray(v) && !v.length), `${f}: ${JSON.stringify(v)}`);
    no(await pregunta(OTRA), "P0002"); no(await atributo(OTRA), "P0002"); no(await voto(OTRA), "P0002");
  } finally { await m.datos.prepare("update datos_dir_places set status='published' where id=?1").bind(LUGAR).run(); }
});

test("while negocios is in Supabase, only Supabase says who manages: not the table of the area nor the copy", { timeout: 120_000 }, async () => {
  for (const estado of ["base", "yendo"]) {
    await m.estado("negocios", estado);
    enSupabase(ENCARGADO, false); await enD1(ENCARGADO, true);
    for (const f of [oferta, acerca, evento, lectura]) no(await f(ENCARGADO), "42501", "dir_tool_not_manager");
    no(await contesta(ENCARGADO, laResena), "42501", "dir_reply_not_manager");
    enSupabase(ENCARGADO, true); await enD1(ENCARGADO, false);
    bien(await lectura(ENCARGADO)); bien(await acerca(ENCARGADO)); bien(await contesta(ENCARGADO, laResena));
    for (const f of [oferta, acerca, evento, lectura]) no(await f(OTRA), "42501", "dir_tool_not_manager");
  }
});

test("coming back, the table of the area is still the one that decides", { timeout: 60_000 }, async () => {
  await m.estado("negocios", "volviendo"); enSupabase(ENCARGADO, true); await enD1(ENCARGADO, false);
  await nada(ENCARGADO);
  await m.estado("negocios", "base"); bien(await lectura(ENCARGADO));
});

// The comparator runs with every area here: the mistakes on purpose in what is asked of Supabase are noticed by this file.
test("a mistake on purpose in what is asked of Supabase is noticed", { timeout: 200_000 }, async () => {
  for (const [antes, despues, porLugar] of [["&status=eq.active&limit=1`", "&limit=1`", true], ["&status=eq.active&limit=1000", "&limit=1000", false]]) {
    await m.stop(); await prepara([["directorio.ts", antes, despues]]);
    const reviewId = porLugar ? null : await resena();
    await m.estado("negocios", "base"); enSupabase(ENCARGADO, false);
    bien(await (porLugar ? lectura(ENCARGADO) : contesta(ENCARGADO, reviewId)));
  }
});

test("an account that is erased with negocios here: which drafts are its own is read here, and what was written about them goes first", { timeout: 60_000 }, async () => {
  await m.estado("negocios", "d1");
  const quien = uid(46), suyo = uid(7810), publicado = uid(7811);
  for (const [lugar, slug, status] of [[suyo, "permiso-borrador", "draft"], [publicado, "permiso-publicado", "published"]]) {
    await mete("datos_dir_places", { id: lugar, slug, vertical_id: "restaurant", name: slug, status, claim_status: "claimed" });
    await mete("datos_dir_place_about", { place_id: lugar, about: "Cocina de casa", revision: 1, updated_by: quien, updated_at: "2026-01-02T03:04:05+00:00" });
    bien(await d.from("dir_place_claims").insert({ id: uid(lugar === suyo ? 7812 : 7813), place_id: lugar, claimant_id: quien, method: "owner_created", status: "approved", resolved_at: "2026-01-02T03:04:05+00:00", expires_at: "2026-01-02T03:04:05+00:00" }));
  }
  assert.deepEqual(bien(await d.rpc("dir_account_draft_places", { p_user: quien })), [suyo]);
  // The Supabase of here takes no mirror: it says so after every area has decided. The way there and back, with a real one, is in negocios.test.mjs and vitrina.test.mjs.
  await assert.rejects(m.claro("olvida", [quien]), /Supabase does not have the last of/);
  assert.deepEqual((await m.datos.prepare("select place_id from datos_dir_place_about where updated_by=?1 order by place_id").bind(quien).all()).results.map((r) => r.place_id), [publicado]);
});

// The bulk loads are only of the importer's lean call, fifty rows at a time: Postgres takes more, so the comparator cannot ask this.
test("the bulk loads: not another account, not without lean, not more than fifty rows; nothing is written", { timeout: 60_000 }, async () => {
  await m.stop(); await prepara(); await m.estado("negocios", "d1");
  const importador = "c0a7f0e5-0000-4000-8000-000000000536", lote = id(), cuantas = async () => (await m.datos.prepare("select (select count(*) from datos_dir_import_batches)+(select count(*) from datos_dir_import_extra_batches)+(select count(*) from datos_dir_import_rows)+(select count(*) from datos_dir_import_extra_rows) n").first()).n;
  const fila = (i) => ({ ref: `p/${i}`, vertical: "restaurant", name: `Lote ${i}`, lat: 9.9 + i / 1000, lng: -84, websiteRaw: "https://x.test", website: "https://x.test" });
  const pide = (fn, quien, mas = {}) => d.rpc(fn, { p_actor: quien, p_input: { actionId: id(), batchId: lote, sourceId: "osm", fileName: "a", fileSha256: "a".repeat(64), rows: [fila(1)], lean: true, publish: true, ...mas } });
  m.fuente.filas.dir_data_sources = [{ id: "osm", active: true, allows_phone: true, kind: "osm" }];
  m.fuente.filas.dir_verticals = [{ id: "restaurant", active: true, requires_license: false, attribute_keys: [] }];
  for (const fn of ["dir_import_stage", "dir_import_extras_stage"]) {
    for (const quien of [DUENNA, ENCARGADO, OTRA, importador.replace(/6$/, "7")]) assert.ok((await pide(fn, quien)).error, `${fn} ${quien}`);
    assert.ok((await pide(fn, importador, { lean: false })).error, `${fn} without lean`);
    assert.ok((await pide(fn, importador, { rows: Array.from({ length: 51 }, (_, i) => fila(i)) })).error, `${fn} 51 rows`);
    assert.equal(await cuantas(), 0, fn);
  }
  for (const [stage, commit] of [["dir_import_stage", "dir_import_commit"], ["dir_import_extras_stage", "dir_import_extras_commit"]]) {
    const suyo = id(), r0 = await pide(stage, importador, { batchId: suyo, rows: [fila(2)], fileSha256: (stage.length % 2 ? "b" : "c").repeat(64) }); bien(r0);
    const antes = await cuantas();
    for (const quien of [DUENNA, OTRA]) assert.ok((await pide(commit, quien, { batchId: suyo })).error, `${commit} ${quien}`);
    assert.ok((await pide(commit, importador, { batchId: suyo, lean: false })).error, `${commit} without lean`);
    assert.equal(await cuantas(), antes, commit);
    bien(await pide(commit, importador, { batchId: suyo }));
  }
});

// The heaviest step of each commit: fifty new places published, and fifty with a whole week in four parts, a website and an e-mail.
test("the largest batches of the loads fit in one step", { timeout: 200_000 }, async () => {
  await m.stop(); await prepara(); await m.estado("negocios", "d1");
  const importador = "c0a7f0e5-0000-4000-8000-000000000536";
  m.fuente.filas.dir_data_sources = [{ id: "osm", active: true, allows_phone: true, kind: "osm" }];
  m.fuente.filas.dir_verticals = [{ id: "restaurant", active: true, requires_license: false, attribute_keys: ["menuUrl"] }];
  const largo = (i, c, k) => `${c}`.repeat(k) + i;
  const filas = Array.from({ length: 50 }, (_, i) => ({ ref: `grande/${i}`, vertical: "restaurant", name: largo(i, "n", 150), lat: 9 + i / 100, lng: -84, phone: "2222 0000", adminArea1: largo(i, "a", 75), adminArea2: largo(i, "b", 75), adminArea3: largo(i, "c", 75), locality: largo(i, "l", 75), addressLine: largo(i, "d", 290), attributes: { menuUrl: `https://${largo(i, "m", 1900)}.test` } }));
  const horas = Array.from({ length: 28 }, (_, i) => ({ weekday: i % 7, opens: `${String(4 + 5 * Math.floor(i / 7)).padStart(2, "0")}:00`, closes: `${String(5 + 5 * Math.floor(i / 7)).padStart(2, "0")}:00` }));
  const extras = filas.map(({ ref }, i) => ({ ref, hoursRaw: "h".repeat(255), hours: horas, websiteRaw: "w".repeat(500), website: `https://${largo(i, "w", 450)}.test`, emailRaw: "e".repeat(254), email: `${largo(i, "e", 50)}@${"f".repeat(150)}.test` }));
  for (const [stage, commit, rows, huella] of [["dir_import_stage", "dir_import_commit", filas, "d"], ["dir_import_extras_stage", "dir_import_extras_commit", extras, "e"]]) {
    const lote = id(), pide = (fn, mas) => d.rpc(fn, { p_actor: importador, p_input: { actionId: id(), batchId: lote, lean: true, ...mas } });
    bien(await pide(stage, { sourceId: "osm", fileName: "g", fileSha256: huella.repeat(64), rows }));
    const hecho = bien(await pide(commit, { publish: true }));
    assert.equal(hecho.audit.rows.length, 50);
    assert.deepEqual(stage === "dir_import_stage" ? hecho.counts.accepted : [hecho.hours.applied, hecho.website.applied, hecho.email.applied], stage === "dir_import_stage" ? 50 : [50, 50, 50], JSON.stringify([hecho.counts, hecho.reasons, hecho.hours, hecho.website, hecho.email]));
  }
});
