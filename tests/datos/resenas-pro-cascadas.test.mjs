// Run: node --test tests/datos/resenas-pro-cascadas.test.mjs
// Reviews of professionals, stage 3 (docs/infra/puerta-de-datos.md): deleting the request or the contact that a review names takes the name from it, in the same step. Everybody is invented.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { cliente, de, motor, NADIE, SITIO, uid } from "./_motor.mjs";

const ANA = uid(95_001), LUIS = uid(95_002), DUENO = uid(95_003), PRO = uid(95_100), OTRO = uid(95_101), R = uid(95_200), R2 = uid(95_201), P = uid(95_300), P2 = uid(95_301), C = uid(95_400);
const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };

const servidor = async () => {
  const server = createServer((q, s) => {
    const u = new URL(q.url, "http://x"), tabla = u.pathname.split("/").pop(), id = u.searchParams.get("id")?.replace("eq.", "");
    const filas = tabla === "professionals" ? (id === PRO || id === OTRO ? [{ id, profile_id: DUENO, is_banned: false }] : []) : tabla === "profiles" ? [{ id, is_disabled: false }] : [];
    s.setHeader("content-type", "application/json"); s.end(JSON.stringify(filas));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return server;
};
const apagado = [["trabajador.ts", "r.guardo&&e.fuente", "false"], ["trabajador.ts", "if(e.fuente){", "if(false){"]];
const registrada = [["registro.ts", "import {anunciosArea} from './anuncios';", "import {anunciosArea} from './anuncios';import {resenasPro} from './resenas_pro';"], ["registro.ts", "anunciosArea,prueba]", "anunciosArea,resenasPro,prueba]"]];
const arranca = async (cambios) => {
  const server = await servidor(), m = await motor({ fuente: { url: `http://127.0.0.1:${server.address().port}`, llave: "llave-del-sitio" }, cambios: [...apagado, ...cambios] });
  for (const a of ["solicitudes", "seguimientos", "moderacion"]) await m.datos.prepare("insert or ignore into datos_areas(area,estado) values(?1,'base')").bind(a).run().then(() => m.estado(a, "d1"));
  return { m, cierra: async () => { await m.stop(); server.close(); } };
};
const siembra = async (sitio) => {
  for (const [id, client_id] of [[P, ANA], [P2, ANA]]) bien(await sitio.from("projects").insert({ id, client_id, title: "Pintar", description: "Una pared", status: "cancelled" }));
  bien(await sitio.from("whatsapp_contact_followups").insert({ id: C, professional_id: OTRO, client_id: LUIS, professional_name: "Otro" }));
};
const resenas = (m) => m.filas("select id,project_id,whatsapp_contact_id from datos_reviews order by id");

test("with the area not registered, deleting does not look at reviews", { timeout: 120_000 }, async () => {
  const { m, cierra } = await arranca([]);
  try {
    const sitio = cliente(m, SITIO); await siembra(sitio);
    await m.datos.prepare("insert into datos_reviews(id,professional_id,client_id,rating,comment,created_at,project_id,moderation_status) values(?1,?2,?3,5,'x','2026-01-01T00:00:00+00:00',?4,'published')").bind(R, PRO, ANA, P).run();
    bien(await sitio.from("projects").delete().eq("id", P));
    bien(await sitio.from("whatsapp_contact_followups").delete().eq("id", C));
    assert.deepEqual(await resenas(m), [{ id: R, project_id: P, whatsapp_contact_id: null }]);
  } finally { await cierra(); }
});

test("with the reviews here, the review stays and lets go; another account cannot", { timeout: 120_000 }, async () => {
  const { m, cierra } = await arranca(registrada);
  try {
    await m.datos.prepare("insert into datos_areas(area,estado) values('resenas_pro','base')").run();
    const sitio = cliente(m, SITIO), ana = cliente(m, de(ANA)), luis = cliente(m, de(LUIS)), nadie = cliente(m, NADIE); await siembra(sitio);
    // In `base` its rows are not touched, even if some are left here.
    await m.datos.prepare("insert into datos_reviews(id,professional_id,client_id,rating,comment,created_at,project_id,moderation_status) values(?1,?2,?3,5,'x','2026-01-01T00:00:00+00:00',?4,'published')").bind(R, PRO, ANA, P2).run();
    bien(await sitio.from("projects").delete().eq("id", P2));
    assert.deepEqual(await resenas(m), [{ id: R, project_id: P2, whatsapp_contact_id: null }]);
    await m.datos.prepare("delete from datos_reviews").run();

    // The order of the two areas (0116).
    await m.datos.prepare("drop trigger datos_areas_resenas_pro_ida").run();
    await m.estado("seguimientos", "base");
    await assert.rejects(m.datos.prepare("update datos_areas set estado='yendo' where area='resenas_pro'").run(), /have to be in d1 first/);
    await m.estado("seguimientos", "d1"); await m.estado("resenas_pro", "d1");
    await assert.rejects(m.datos.prepare("update datos_areas set estado='volviendo' where area='solicitudes'").run(), /back in base first/);

    bien(await sitio.from("reviews").insert({ id: R, professional_id: PRO, client_id: ANA, rating: 5, comment: "Bien", project_id: P }));
    bien(await sitio.from("reviews").insert({ id: R2, professional_id: OTRO, client_id: LUIS, rating: 4, comment: "Bien", whatsapp_contact_id: C }));
    const antes = await resenas(m);
    for (const c of [nadie, luis]) assert.equal((await c.from("projects").delete().eq("id", P)).error.code, "42501");
    assert.equal((await ana.from("projects").delete().eq("id", P)).error.code, "42501", "not even its client: only the site");
    for (const c of [nadie, ana]) await c.from("whatsapp_contact_followups").delete().eq("id", C);
    assert.deepEqual(await resenas(m), antes);

    bien(await sitio.from("projects").delete().eq("id", P));
    bien(await sitio.from("whatsapp_contact_followups").delete().eq("id", C));
    assert.deepEqual(await resenas(m), [{ id: R, project_id: null, whatsapp_contact_id: null }, { id: R2, project_id: null, whatsapp_contact_id: null }]);
    const espejo = await m.filas("select tabla from datos_espejo where tabla='reviews'");
    assert.equal(espejo.length, 2, "and Supabase hears of both");

    // As in Postgres, whose trigger also runs on `set null`: what moderation took down is not changed, so its request is not deleted. The deletion of an account is not stopped.
    bien(await sitio.from("projects").insert({ id: P, client_id: ANA, title: "Otra", description: "x", status: "cancelled" })); await m.datos.prepare("update datos_reviews set project_id=?2 where id=?1").bind(R, P).run();
    await m.datos.prepare("insert into datos_moderation_marks(kind,id,retenida,at) values('review',?1,1,'2026-01-01T00:00:00+00:00')").bind(R).run();
    assert.equal((await sitio.from("projects").delete().eq("id", P)).error.code, "42501");
    assert.equal((await resenas(m))[0].project_id, P);
    assert.equal((await m.filas("select count(*) n from datos_projects where id=?1", P))[0].n, 1, "nothing of the step is saved");
    // Its account goes: the request and the review of that account both leave, and the one of somebody else stays.
    await m.claro("olvida", [ANA]);
    assert.deepEqual((await resenas(m)).map((r) => r.id), [R2]);
    assert.equal((await m.filas("select count(*) n from datos_projects where id=?1", P))[0].n, 0);
    await m.datos.prepare("delete from datos_moderation_marks").run();
    bien(await sitio.from("reviews").insert({ id: R, professional_id: PRO, client_id: ANA, rating: 5, comment: "Bien" }));

    // Several at once, in one step.
    for (const [id, review] of [[P, R], [P2, R2]]) { bien(await sitio.from("projects").insert({ id, client_id: ANA, title: "Otra", description: "x", status: "cancelled" })); await m.datos.prepare("update datos_reviews set project_id=?2 where id=?1").bind(review, id).run(); }
    bien(await sitio.from("projects").delete().in("id", [P, P2]));
    assert.deepEqual((await resenas(m)).map((r) => r.project_id), [null, null]);
  } finally { await cierra(); }
});
