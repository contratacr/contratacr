// Run: node --test tests/datos/resenas-pro-cuenta.test.mjs
// Reviews of professionals, stage 4 (docs/infra/puerta-de-datos.md): an account that is deleted leaves the engine first and Supabase hears of it, so that its foreign keys (001, 035, 170, 604, 940), with the
// real 987 closing the tables, find nothing left to do. Everybody is invented.
import assert from "node:assert/strict";
import test from "node:test";
import { cliente, de, modulo, motor, NADIE, SITIO, uid } from "./_motor.mjs";
import { supabase } from "./_supabase.mjs";

const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const ANA = uid(96_001), LUIS = uid(96_002), DUENO = uid(96_003), PRO = uid(96_100), OTRO = uid(96_101), CITA = uid(96_500), PEDIDO = uid(96_600);
// ANA's two, one of LUIS on the profile of DUENO, and one of LUIS elsewhere that names ANA's booking and that ANA decided about.
const R1 = uid(96_201), R2 = uid(96_202), R3 = uid(96_203), R4 = uid(96_204);
const [F1, F2, F3, F4] = [1, 2, 3, 4].map((n) => uid(96_300 + n));
const TIPO = { uuid: "uuid", si: "boolean", hora: "timestamptz", entero: "integer", corto: "smallint", numero: "numeric" };
const llaves = `alter table reviews add foreign key(client_id) references profiles(id) on delete cascade,add foreign key(professional_id) references professionals(id) on delete cascade,
  add foreign key(booking_id) references bookings(id) on delete set null,add foreign key(moderated_by) references profiles(id) on delete set null;
 alter table review_photos add foreign key(review_id) references reviews(id) on delete cascade,add foreign key(uploader_id) references profiles(id) on delete cascade;
 alter table review_helpful_votes add foreign key(review_id) references reviews(id) on delete cascade,add foreign key(voter_id) references profiles(id) on delete cascade;`;
const foto = (id, review, uploader, n) => [id, review, uploader, "approved", n, String(n).repeat(64), 800, 600, `resenas/${id}/1600.webp`, `resenas/${id}/800.webp`, `resenas/${id}/320.webp`, "r2", "2026-01-01T00:00:00+00:00", "2026-01-01T00:00:00+00:00"];
const COLS_FOTO = "id,review_id,uploader_id,status,slot,sha256,width,height,path_1600,path_800,path_320,photo_store,created_at,updated_at";

test("an account that is deleted takes its reviews, photos and votes, and Supabase deletes the account with the tables closed", { timeout: 180_000 }, async () => {
  const { resenasPro } = await modulo("export {resenasPro} from './src/lib/datos/resenas_pro'");
  const tablas = resenasPro.tablas.map((t) => `create table ${t.nombre}(${Object.entries(t.columnas).map(([k, c]) => `${k} ${TIPO[c.tipo] ?? "text"}`).join(",")},primary key(${t.clave.join(",")}));`).join("");
  const { pg, url, cierra } = await supabase({
    antes: `create table profiles(id uuid primary key);create table professionals(id uuid primary key,profile_id uuid references profiles(id) on delete cascade,is_banned boolean default false);
      create table bookings(id uuid primary key,client_id uuid references profiles(id) on delete cascade,professional_id uuid references professionals(id) on delete cascade);
      create table account_deletion_requests(id uuid primary key,user_id uuid,status text);${tablas}${llaves}`,
    despues: [`insert into public.datos_tablas(tabla,area) values('reviews','resenas_pro'),('review_photos','resenas_pro'),('review_helpful_votes','resenas_pro')`],
  });
  const m = await motor({ fuente: { url, llave: "llave-del-sitio" }, cambios: [["registro.ts", "import {anunciosArea} from './anuncios';", "import {anunciosArea} from './anuncios';import {resenasPro} from './resenas_pro';"], ["registro.ts", "anunciosArea,prueba]", "anunciosArea,resenasPro,prueba]"]] });
  const una = async (q, ...v) => (await pg.query(q, v)).rows;
  /** The same row in both places, as after the mirror. */
  const pon = async (tabla, cols, valores) => {
    await pg.query(`insert into ${tabla}(${cols}) values(${valores.map((_, i) => `$${i + 1}`)})`, valores);
    await m.datos.prepare(`insert into datos_${tabla}(${cols}) values(${valores.map((_, i) => `?${i + 1}`)})`).bind(...valores.map((v) => (v === true ? 1 : v))).run();
  };
  const quedan = async (en) => ({
    resenas: (await en("select id,booking_id,moderated_by from {reviews} order by id")).map((r) => [r.id, r.booking_id, r.moderated_by]),
    fotos: (await en("select id from {review_photos} order by id")).map((r) => r.id),
    votos: (await en("select review_id,voter_id from {review_helpful_votes} order by review_id,voter_id")).map((r) => [r.review_id, r.voter_id]),
  });
  const enD1 = () => quedan((q) => m.filas(q.replace(/\{(\w+)\}/, "datos_$1"))), enPg = () => quedan((q) => una(q.replace(/\{(\w+)\}/, "$1")));
  try {
    await pg.exec(`insert into profiles values('${ANA}'),('${LUIS}'),('${DUENO}');insert into professionals values('${PRO}','${DUENO}'),('${OTRO}',null);insert into bookings values('${CITA}','${ANA}','${OTRO}');
      insert into account_deletion_requests values('${PEDIDO}','${ANA}','processing')`);
    for (const [id, pro, client, cita, quien] of [[R1, PRO, ANA, CITA, null], [R2, OTRO, ANA, null, null], [R3, PRO, LUIS, null, null], [R4, OTRO, LUIS, CITA, ANA]])
      await pon("reviews", "id,professional_id,client_id,rating,comment,created_at,moderation_status,booking_id,moderated_by", [id, pro, client, 5, "Bien", "2026-01-01T00:00:00+00:00", id === R1 ? "hidden" : "published", cita, quien]);
    for (const f of [foto(F1, R1, ANA, 1), foto(F2, R2, ANA, 2), foto(F3, R3, LUIS, 3), foto(F4, R4, LUIS, 4)]) await pon("review_photos", COLS_FOTO, f);
    for (const [review, voter] of [[R1, LUIS], [R3, ANA], [R4, ANA], [R4, DUENO]]) await pon("review_helpful_votes", "review_id,voter_id,active,created_at,updated_at", [review, voter, true, "2026-01-01T00:00:00+00:00", "2026-01-01T00:00:00+00:00"]);
    await m.datos.prepare("insert into datos_moderation_marks(kind,id,retenida,at) values('review',?1,1,'2026-01-01T00:00:00+00:00')").bind(R1).run();
    await m.datos.prepare("insert into datos_areas(area) values('resenas_pro')").run(); await m.datos.prepare("drop trigger datos_areas_resenas_pro_ida").run(); await m.estado("resenas_pro", "d1");
    await pg.exec("select datos_cerrar('resenas_pro',true)");
    const sitio = cliente(m, SITIO);

    // The files, before the account goes: its own and those of the reviews of its profile. Only the site asks.
    const archivos = async () => [...new Set(bien(await sitio.rpc("account_deletion_review_photos", { p_request_id: PEDIDO })).map((f) => f.path.split("/")[1]))].sort();
    assert.deepEqual(await archivos(), [F1, F2]);
    // One that Supabase does not have yet is listed too.
    await m.datos.prepare("update datos_review_photos set uploader_id=?2 where id=?1").bind(F4, ANA).run();
    assert.deepEqual(await archivos(), [F1, F2, F4]);
    await m.datos.prepare("update datos_review_photos set uploader_id=?2 where id=?1").bind(F4, LUIS).run();
    await pg.exec(`update account_deletion_requests set user_id='${DUENO}'`); assert.deepEqual(await archivos(), [F1, F3]);
    for (const c of [cliente(m, NADIE), cliente(m, de(ANA)), cliente(m, de(LUIS))]) assert.equal((await c.rpc("account_deletion_review_photos", { p_request_id: PEDIDO })).error.code, "42501");

    // Without the engine first, the keys of Supabase find the tables closed.
    await assert.rejects(pg.exec(`delete from profiles where id='${ANA}'`), /saved in another place/);

    await m.claro("olvida", [ANA]); await m.claro("olvida", [ANA]);
    const despues = { resenas: [[R3, null, null], [R4, null, null]], fotos: [F3, F4], votos: [[R4, DUENO]] };
    assert.deepEqual(await enD1(), despues);
    assert.deepEqual(await m.filas("select tabla,motivo from datos_espejo"), []);
    assert.deepEqual(await enPg(), despues, "Supabase has it before it deletes the account");
    await pg.exec(`delete from profiles where id='${ANA}'`);
    assert.equal((await m.filas("select count(*) n from datos_moderation_marks where id=?1", R1))[0].n, 1, "the mark stays, as the hold in Supabase");

    // A professional profile goes with its account, and what others wrote on it.
    await m.claro("olvida", [DUENO]);
    assert.deepEqual(await enPg(), { resenas: [[R4, null, null]], fotos: [F4], votos: [] });
    await pg.exec(`delete from profiles where id='${DUENO}'`);
    assert.deepEqual(await enD1(), await enPg());
  } finally { await m.stop(); await cierra(); }
});
