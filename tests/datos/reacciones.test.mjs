// Run: node --test tests/datos/reacciones.test.mjs
// The reactions on reviews (docs/infra/puerta-de-datos.md): what another account cannot do, what the area waits for and what leaves with an account. Everybody is invented.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { cliente, de, motor, NADIE, SITIO, uid } from "./_motor.mjs";

const ANA = uid(95_001), LUIS = uid(95_002), DUENO = uid(95_003), PRO = uid(95_100), R = uid(95_200);
const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };

test("another account cannot, and the area waits for the reviews", { timeout: 120_000 }, async () => {
  const server = createServer((q, s) => {
    const u = new URL(q.url, "http://x"), tabla = u.pathname.split("/").pop();
    s.setHeader("content-type", "application/json"); s.end(JSON.stringify(tabla === "professionals" ? [{ id: PRO, profile_id: DUENO, is_banned: false }] : []));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const m = await motor({
    fuente: { url: `http://127.0.0.1:${server.address().port}`, llave: "llave-del-sitio" },
    // Nothing is sent to Supabase: the comparator and the trip of every area try that.
    cambios: [["trabajador.ts", "r.guardo&&e.fuente", "false"], ["trabajador.ts", "if(e.fuente){", "if(false){"]],
  });
  try {
    await assert.rejects(m.datos.prepare("update datos_areas set estado='yendo' where area='reacciones'").run(), /have to be in d1 first/);
    for (const a of ["moderacion", "resenas", "resenas_pro", "reacciones"]) await m.estado(a, "d1");
    await assert.rejects(m.datos.prepare("update datos_areas set estado='volviendo' where area='resenas_pro'").run(), /back in base first/);
    await m.datos.prepare("insert into datos_reviews(id,professional_id,client_id,rating,comment,created_at,moderation_status) values(?1,?2,?3,5,'x','2026-01-01T00:00:00+00:00','published')").bind(R, PRO, ANA).run();
    const sitio = cliente(m, SITIO), ana = cliente(m, de(ANA)), luis = cliente(m, de(LUIS)), nadie = cliente(m, NADIE);
    const reacciona = (actor, on = true, quien = sitio) => quien.rpc("review_react", { p_actor: actor, p_kind: "pro", p_review_id: R, p_reaction: "gracias", p_on: on });

    // Nobody but the site reacts or counts, in one's own name or in another's.
    for (const c of [nadie, ana, luis]) {
      assert.equal((await reacciona(LUIS, true, c)).error.code, "42501");
      assert.equal((await c.rpc("review_reaction_counts", { p_kind: "pro", p_ids: [R], p_actor: LUIS })).error.code, "42501");
      assert.equal((await c.from("review_reactions").insert({ review_kind: "pro", review_id: R, user_id: LUIS, reaction: "uy" })).error.code, "42501");
    }
    assert.equal((await reacciona(ANA)).error.hint, "review_reaction_own");
    assert.equal((await reacciona(DUENO)).error.hint, "review_reaction_self");
    assert.deepEqual(bien(await reacciona(LUIS)), { reviewId: R, reaction: "gracias", count: 1, mine: true });
    // Each one reads their own rows and nobody else's, and nobody deletes them from the browser.
    assert.equal(bien(await luis.from("review_reactions").select("user_id")).length, 1);
    assert.deepEqual(bien(await ana.from("review_reactions").select("user_id")), []);
    assert.equal((await nadie.from("review_reactions").select("user_id")).error.code, "42501");
    for (const c of [nadie, ana, luis]) assert.equal((await c.from("review_reactions").delete().eq("user_id", LUIS)).error.code, "42501");
    // Taking back that of another is taking back nothing.
    assert.deepEqual(bien(await reacciona(uid(95_004), false)), { reviewId: R, reaction: "gracias", count: 1, mine: false });
    assert.deepEqual(bien(await sitio.rpc("review_reaction_counts", { p_kind: "pro", p_ids: [R], p_actor: ANA })), { [R]: { gracias: 1, me_encanta: 0, uy: 0, mine: [] } });

    // With the account, its reactions.
    await m.claro("olvida", [LUIS]);
    assert.deepEqual(await m.filas("select * from datos_review_reactions"), []);
  } finally { await m.stop(); server.closeAllConnections(); server.close(); }
});
