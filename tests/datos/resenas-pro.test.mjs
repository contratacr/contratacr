// Run: node --test tests/datos/resenas-pro.test.mjs
// Reviews of professionals, stage 1 (docs/infra/puerta-de-datos.md): the area is not selectable, and another account cannot. Supabase is a small server that answers what is still asked there. Everybody is invented.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cliente, de, motor, NADIE, SITIO, uid } from "./_motor.mjs";

const ANA = uid(94_001), LUIS = uid(94_002), DUENO = uid(94_003), PRO = uid(94_100), R = uid(94_200), OCULTA = uid(94_201), F = uid(94_300);
const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };

test("the area is in no registry: nothing of the site nor of the engine knows it", () => {
  for (const f of ["src/lib/datos/registro.ts", "src/lib/datos/areas.ts"]) assert.doesNotMatch(readFileSync(f, "utf8"), /resenas_pro|resenasPro/);
});

test("another account cannot, and the area cannot leave base", { timeout: 120_000 }, async () => {
  const retenidas = new Set();
  const server = createServer((q, s) => {
    const u = new URL(q.url, "http://x"), tabla = u.pathname.split("/").pop(), id = u.searchParams.get("id")?.replace("eq.", "");
    const filas = tabla === "professionals" ? (id === PRO ? [{ id: PRO, profile_id: DUENO, is_banned: false }] : [])
      : tabla === "profiles" ? [{ id, is_disabled: false }]
      : tabla === "moderation_holds" ? [...retenidas].filter((x) => !u.searchParams.get("target_id") || u.searchParams.get("target_id") === `eq.${x}`).map((x) => ({ target_id: x })) : [];
    s.setHeader("content-type", "application/json"); s.end(JSON.stringify(filas));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const m = await motor({
    fuente: { url: `http://127.0.0.1:${server.address().port}`, llave: "llave-del-sitio" },
    cambios: [["registro.ts", "import {anunciosArea} from './anuncios';", "import {anunciosArea} from './anuncios';import {resenasPro} from './resenas_pro';"], ["registro.ts", "anunciosArea,prueba]", "anunciosArea,resenasPro,prueba]"],
      // Nothing is sent to Supabase: the trip and the mirror of this area are of a later stage.
      ["trabajador.ts", "r.guardo&&e.fuente", "false"], ["trabajador.ts", "if(e.fuente){", "if(false){"]],
  });
  try {
    const pone = (estado) => m.datos.prepare(`insert into datos_areas(area,estado) values('resenas_pro','${estado}')`).run();
    for (const e of ["yendo", "d1"]) await assert.rejects(pone(e), /cannot leave base/);
    await pone("base");
    // To save, restrictions and holds are the marks of moderation: without its area here, nothing is saved.
    const moderacion = (estado) => m.datos.prepare(`update datos_areas set estado='${estado}',paso=null where area='moderacion'`).run();
    for (const e of ["yendo", "d1", "volviendo"]) await assert.rejects(m.datos.prepare(`update datos_areas set estado='${e}' where area='resenas_pro'`).run(), /cannot leave base|in d1 first/); // 0116 may say it first
    // Only the test takes the guard away.
    await m.datos.prepare("drop trigger datos_areas_resenas_pro_ida").run(); await m.estado("resenas_pro", "d1");
    const sitio = cliente(m, SITIO), ana = cliente(m, de(ANA)), luis = cliente(m, de(LUIS)), nadie = cliente(m, NADIE);
    const nueva = { id: R, professional_id: PRO, client_id: ANA, rating: 4.5, comment: "Muy buen trabajo", client_email_snapshot: "secreto@ensayo.invalid" };

    assert.equal((await sitio.from("reviews").insert(nueva)).error.code, "DATOS2");
    await moderacion("d1");

    // Writing: only as oneself, and never what is of the team.
    assert.equal((await luis.from("reviews").insert({ professional_id: PRO, client_id: ANA, rating: 1, comment: "en nombre de otra" })).error.code, "42501");
    assert.equal((await nadie.from("reviews").insert({ professional_id: PRO, client_id: ANA, rating: 1, comment: "sin sesión" })).error.code, "42501");
    assert.equal((await ana.from("reviews").insert(nueva)).error.code, "42501", "the id is not a column that the browser writes");
    const { id: _, ...sinId } = nueva;
    assert.equal((await ana.from("reviews").insert({ ...sinId, moderation_status: "hidden" })).error.code, "42501");
    bien(await sitio.from("reviews").insert(nueva));
    bien(await sitio.from("reviews").insert({ id: OCULTA, professional_id: PRO, client_id: LUIS, rating: 1, comment: "Oculta", moderation_status: "hidden" }));
    assert.deepEqual(bien(await luis.from("reviews").update({ comment: "cambiada por otro" }).eq("id", R).select("id")), []);
    assert.equal((await ana.from("reviews").update({ moderation_status: "hidden" }).eq("id", R)).error.code, "42501");
    assert.equal((await ana.from("reviews").update({ client_id: LUIS }).eq("id", R)).error.code, "42501");
    assert.equal((await ana.from("reviews").delete().eq("id", R)).error.code, "42501");
    bien(await ana.from("reviews").update({ comment: "Muy buen trabajo de verdad" }).eq("id", R));

    // Reading: what is published, and one's own hidden one. Never the e-mail.
    assert.deepEqual(bien(await ana.from("reviews").select("id,comment")), [{ id: R, comment: "Muy buen trabajo de verdad" }]);
    assert.deepEqual(bien(await nadie.from("reviews").select("id")).map((x) => x.id), [R]);
    assert.deepEqual(bien(await luis.from("reviews").select("id").order("id")).map((x) => x.id), [R, OCULTA]);
    for (const c of [nadie, ana, luis]) assert.equal((await c.from("reviews").select("client_email_snapshot")).error.code, "42501");
    assert.ok(!JSON.stringify(await m.filas("select * from datos_reviews")).includes("secreto@ensayo.invalid"));
    for (const t of ["review_photos", "review_helpful_votes"]) for (const c of [nadie, ana]) assert.equal((await c.from(t).select("review_id")).error.code, "42501");
    for (const c of [nadie, ana]) assert.equal((await c.rpc("review_helpful_vote", { p_actor: LUIS, p_review_id: R, p_helpful: true })).error.code, "42501");

    // Photos: only whoever wrote the review, and pending ones are not anybody's to see.
    const foto = { id: F, professionalId: PRO, sha256: "a".repeat(64), width: 800, height: 600, path1600: `resenas/${F}/1600.webp`, path800: `resenas/${F}/800.webp`, path320: `resenas/${F}/320.webp`, store: "r2" };
    assert.equal((await sitio.rpc("review_photo_add", { p_actor: LUIS, p_input: foto })).error.code, "P0002", "his review is hidden, and that of Ana is not his");
    assert.equal((await sitio.rpc("review_photo_add", { p_actor: DUENO, p_input: foto })).error.code, "42501");
    assert.deepEqual(bien(await sitio.rpc("review_photo_add", { p_actor: ANA, p_input: foto })), { id: F, status: "pending" });
    assert.equal((await sitio.rpc("review_photo_remove", { p_actor: LUIS, p_id: F })).error.code, "42501");
    assert.equal(bien(await sitio.rpc("review_photo_object", { p_id: F })), null);
    assert.equal(bien(await sitio.rpc("review_photo_object", { p_id: F, p_viewer: LUIS })), null);
    assert.equal(bien(await sitio.rpc("review_photo_object", { p_id: F, p_viewer: ANA })).public, false);
    assert.deepEqual(bien(await sitio.rpc("review_photos_public", { p_professional: PRO })), {});
    assert.deepEqual(bien(await sitio.rpc("review_photos_own", { p_actor: LUIS, p_professional: PRO })), []);
    assert.deepEqual(bien(await sitio.rpc("review_photos_own", { p_actor: ANA, p_professional: PRO })), [{ id: F, status: "pending" }]);

    // Votes: not one's own review nor one's own profile, and never who voted.
    const vota = (actor, review = R, si = true) => sitio.rpc("review_helpful_vote", { p_actor: actor, p_review_id: review, p_helpful: si });
    assert.equal((await vota(ANA)).error.hint, "review_vote_own");
    assert.equal((await vota(DUENO)).error.hint, "review_vote_self");
    assert.equal((await vota(ANA, OCULTA)).error.code, "P0002");
    assert.deepEqual(bien(await vota(LUIS)), { reviewId: R, helpful: 1, votedByMe: true });
    assert.deepEqual(bien(await vota(LUIS)), { reviewId: R, helpful: 1, votedByMe: true });
    assert.deepEqual(bien(await sitio.rpc("review_helpful_state", { p_professional_id: PRO, p_actor: ANA })), { counts: { [R]: 1 }, voted: [], own: [R], self: false, canVote: true });
    assert.deepEqual(bien(await vota(LUIS, R, false)), { reviewId: R, helpful: 0, votedByMe: false });

    // Taken down by moderation: not even its author reads nor changes it.
    retenidas.add(R);
    await m.datos.prepare("insert into datos_moderation_marks(kind,id,retenida,at) values('review',?1,1,'2027-01-01T00:00:00.000Z')").bind(R).run();
    assert.deepEqual(bien(await ana.from("reviews").select("id")), []);
    assert.equal((await sitio.from("reviews").update({ comment: "otra vez" }).eq("id", R)).error.code, "42501");
    assert.equal((await vota(LUIS)).error.code, "P0002");
    // A restriction, that is only its mark here: nothing written, and no photo.
    retenidas.clear();
    await m.datos.prepare("delete from datos_moderation_marks").run();
    await m.datos.prepare("insert into datos_moderation_marks(kind,id,retenida,hasta,at) values('account',?1,0,'2099-01-01T00:00:00.000Z','2027-01-01T00:00:00.000Z')").bind(ANA).run();
    assert.equal((await ana.from("reviews").update({ comment: "restringida" }).eq("id", R)).error.message, "Cuenta restringida temporalmente; consulta soporte.");
    assert.equal((await sitio.rpc("review_photo_add", { p_actor: ANA, p_input: { ...foto, id: uid(94_301), sha256: "b".repeat(64), path1600: `resenas/${uid(94_301)}/1600.webp`, path800: `resenas/${uid(94_301)}/800.webp`, path320: `resenas/${uid(94_301)}/320.webp` } })).error.code, "42501");
  } finally { await m.stop(); server.closeAllConnections(); server.close(); }
});
