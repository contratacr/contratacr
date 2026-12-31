// Run: node --test tests/datos/negocios-promedio.test.mjs
// The stars of a place while `negocios` moves (docs/infra/puerta-de-datos.md): with the places in D1 the engine sums them from the reviews of D1, and Supabase does not sum over what the mirror brings;
// with them in Supabase its trigger sums as always; and neither area moves in an order that would lose a sum. Everybody is invented.
import assert from "node:assert/strict";
import test from "node:test";
import { ANA, LUIS } from "./_llamadas.mjs";
import { cliente, motor, sentencias, SITIO, uid } from "./_motor.mjs";
import { siembra } from "./_siembra.mjs";
import { funcion, migracion, supabase } from "./_supabase.mjs";
import { readFileSync } from "node:fs";

const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const JEFE = uid(4);

test("Supabase: it sums while the places are open, not while they are closed, and sums them all again when they open", { timeout: 100_000 }, async () => {
  const tablas = ["dir_place_history", "dir_place_managers", "dir_place_claims", "dir_place_claim_events", "dir_claim_uploads", "dir_place_media", "dir_place_media_flags", "dir_place_phone_checks", "dir_place_permits"];
  const { pg, cierra } = await supabase({ antes: `create table dir_places(id uuid primary key,rating_avg numeric(3,2),rating_count int not null default 0,check((rating_avg is null)=(rating_count=0)));
    create table dir_reviews(id uuid primary key,place_id uuid not null references dir_places(id),rating numeric(2,1) not null,moderation_status text not null default 'published');
    create table dir_place_hours(id int);${tablas.map((t) => `create table ${t}(id int);`).join("")}
    ${funcion("274_dir_reviews.sql", "dir_reviews_aggregate")}
    create trigger dir_reviews_aggregate after insert or update of rating,moderation_status on dir_reviews for each row execute function dir_reviews_aggregate();
    grant select,insert,update on dir_places,dir_reviews to service_role` });
  try {
    await pg.exec("insert into datos_tablas(tabla,area) values('dir_claim_uploads','negocios'),('dir_place_media','negocios'),('dir_place_media_flags','negocios')");
    await pg.exec("create table dir_field_provenance(id int);create table dir_place_actions(id int);create table dir_moderation_log(id int)");
    await pg.exec(migracion("999_data_business_places.sql"));
    const P = uid(1), OTRO = uid(2), de = async (id) => (await pg.query("select rating_count n,rating_avg::float a from dir_places where id=$1", [id])).rows[0];
    const resena = async (n, rating) => { await pg.exec("set role service_role"); try { await pg.query("insert into dir_reviews(id,place_id,rating) values($1,$2,$3)", [uid(100 + n), P, rating]); } finally { await pg.exec("reset role"); } };
    await pg.query("insert into dir_places(id) values($1)", [P]);
    // A place without reviews keeps what it has.
    await pg.query("insert into dir_places(id,rating_avg,rating_count) values($1,4,9)", [OTRO]);
    await resena(1, 4); assert.deepEqual(await de(P), { n: 1, a: 4 });
    await pg.exec("select datos_cerrar('negocios',true)");
    await pg.exec("set datos.espejo='1'"); await resena(2, 1); await pg.exec("set datos.espejo=''");
    assert.deepEqual(await de(P), { n: 1, a: 4 });
    await pg.exec("select datos_cerrar('negocios',false)");
    assert.deepEqual([await de(P), await de(OTRO)], [{ n: 2, a: 2.5 }, { n: 9, a: 4 }]);
    await resena(3, 5); assert.deepEqual(await de(P), { n: 3, a: 3.33 });
    await pg.exec(readFileSync("docs/infra/rollback/999_data_business_places.sql", "utf8"));
    assert.equal((await pg.query("select count(*)::int n from pg_trigger where tgname='dir_places_stars_again'")).rows[0].n, 0);
    await resena(4, 5); assert.deepEqual(await de(P), { n: 4, a: 3.75 });
  } finally { await cierra(); }
});

test("D1: the stars follow each review that is written, changed, hidden or erased, only with the places here, as Postgres rounds them", { timeout: 200_000 }, async () => {
  const m = await motor();
  try {
    await siembra(m);
    const d = cliente(m, SITIO), P = uid(8801), lugar = async () => bien(await d.from("dir_places").select("rating_count,rating_avg").eq("id", P))[0];
    const escribe = (actor, n, rating, mas = {}) => d.rpc("dir_review_submit", { p_actor: actor, p_input: { actionId: uid(9100 + n), reviewId: uid(9200 + (mas.de ?? n)), slug: "estrellas", revision: mas.revision ?? 0, rating, comment: "Buena", authorName: "Visita Fija" } });
    await m.estado("resenas", "d1"); await m.estado("negocios", "d1");
    bien(await d.from("dir_places").insert({ id: P, slug: "estrellas", vertical_id: "restaurant", name: "Estrellas", status: "published" }));
    const alEspejo = async () => (await m.filas("select clave from datos_espejo where tabla='dir_places' and clave=?1", JSON.stringify({ id: P }))).length;
    await m.datos.prepare("delete from datos_espejo").run();
    bien(await escribe(LUIS, 1, 4.5)); assert.deepEqual(await lugar(), { rating_count: 1, rating_avg: 4.5 }); assert.equal(await alEspejo(), 1, "the place goes back to Supabase with its stars");
    // Eight that add up to 35: 4.375 is 4.38 in Postgres. Sent at once.
    const todas = await Promise.all([4.5, 4.5, 4.5, 4.5, 4, 4, 4.5].map((r, k) => escribe(uid(9300 + k), 2 + k, r))); todas.forEach(bien);
    assert.deepEqual(await lugar(), { rating_count: 8, rating_avg: 4.38 });
    bien(await escribe(LUIS, 20, 0.5, { de: 1, revision: 1 })); assert.deepEqual(await lugar(), { rating_count: 8, rating_avg: 3.88 });
    bien(await d.rpc("dir_review_moderate", { p_actor: JEFE, p_input: { actionId: uid(9400), reviewId: uid(9201), target: "review", status: "hidden", reason: "Publicidad" } }));
    assert.deepEqual(await lugar(), { rating_count: 7, rating_avg: 4.36 });
    // Another account cannot write over it, and nothing moves.
    assert.equal((await escribe(ANA, 1, 1, { revision: 1 })).error?.code, "PT409"); assert.deepEqual(await lugar(), { rating_count: 7, rating_avg: 4.36 });
    // Each account is erased here first; these seeds have no Supabase to send it to, and it says so.
    for (let k = 0; k < 7; k++) await assert.rejects(m.claro("olvida", [uid(9300 + k)]), /Supabase does not have the last/);
    assert.deepEqual(await lugar(), { rating_count: 0, rating_avg: null });
    // With the places still in Supabase the engine sums nothing there.
    await m.estado("negocios", "base"); await m.datos.prepare("delete from datos_espejo").run();
    bien(await d.rpc("dir_review_submit", { p_actor: uid(9600), p_input: { actionId: uid(9500), reviewId: uid(9501), slug: "soda-uno", revision: 0, rating: 3, comment: "Regular", authorName: "Ana Sol" } }));
    assert.equal((await m.filas("select 1 from datos_espejo where tabla='dir_places'")).length, 0);
  } finally { await m.stop(); }
});

test("neither area moves in an order that would lose a sum", { timeout: 100_000 }, async () => {
  const m = await motor();
  try {
    for (const q of sentencias(readFileSync("cloudflare/d1/datos/migrations/0088_data_business_ratings.sql", "utf8"))) await m.datos.prepare(q).run();
    const pasa = (area, de, a) => m.datos.prepare("update datos_areas set estado=?3 where area=?1 and estado=?2").bind(area, de, a).run();
    await assert.rejects(pasa("negocios", "base", "yendo"), /resenas has to be in d1 first/);
    await pasa("resenas", "base", "yendo"); await assert.rejects(pasa("negocios", "base", "yendo"), /resenas has to be in d1 first/);
    await pasa("resenas", "yendo", "d1"); await pasa("negocios", "base", "yendo");
    await assert.rejects(pasa("resenas", "d1", "volviendo"), /negocios has to be back in base first/);
    await pasa("negocios", "yendo", "d1"); await assert.rejects(pasa("resenas", "d1", "volviendo"), /negocios has to be back/);
    await pasa("negocios", "d1", "volviendo"); await assert.rejects(pasa("resenas", "d1", "volviendo"), /negocios has to be back/);
    await pasa("negocios", "volviendo", "base"); await pasa("resenas", "d1", "volviendo");
  } finally { await m.stop(); }
});
