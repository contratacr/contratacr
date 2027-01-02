// Run: node --test tests/datos/resenas-pro-viaje.test.mjs
// Reviews of professionals, stage 5 (docs/infra/puerta-de-datos.md): there and back with the real 987 and the lines of 993, and the total on the profile that the mirror keeps (001). Everybody is invented.
import assert from "node:assert/strict";
import test from "node:test";
import { cliente, de, modulo, motor, NADIE, SITIO, uid } from "./_motor.mjs";
import { migracion, supabase, va } from "./_supabase.mjs";

const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const ANA = uid(97_001), LUIS = uid(97_002), DUENO = uid(97_003), PRO = uid(97_100), R = uid(97_200), NUEVA = uid(97_201), F = uid(97_300);
const TIPO = { uuid: "uuid", si: "boolean", hora: "timestamptz", entero: "integer", corto: "smallint", numero: "numeric" };
const T = ["reviews", "review_photos", "review_helpful_votes"];

test("there and back: the same rows, closed there while they are here, and the profile keeps its total", { timeout: 180_000 }, async () => {
  const { resenasPro } = await modulo("export {resenasPro} from './src/lib/datos/resenas_pro'");
  const tablas = resenasPro.tablas.map((t) => `create table ${t.nombre}(${Object.entries(t.columnas).map(([k, c]) => `${k} ${TIPO[c.tipo] ?? "text"}`).join(",")},primary key(${t.clave.join(",")}));`).join("");
  const lineas = /insert into public\.datos_tablas\(tabla,area,siguen\) values\('reviews','resenas_pro'[^;]*;/.exec(migracion("993_data_moderation.sql"))[0];
  const total = /create or replace function update_professional_rating\(\)[\s\S]*?language plpgsql[^;]*;/.exec(migracion("001_initial_schema.sql"))[0];
  const { pg, url, cierra } = await supabase({
    antes: `create table profiles(id uuid primary key,is_disabled boolean default false);create table professionals(id uuid primary key,profile_id uuid,is_banned boolean default false,rating_avg numeric,review_count integer default 0);
      create table moderation_holds(target_type text,target_id uuid,active boolean);create table dir_review_helpful_votes(review_id uuid,voter_id uuid,created_at timestamptz);create table bookings(id uuid primary key,client_id uuid,professional_id uuid);${tablas}
      ${total}create trigger on_review_change after insert or update or delete on reviews for each row execute function update_professional_rating();`,
    despues: [lineas],
  });
  const m = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  const una = async (q) => (await pg.query(q)).rows;
  const manda = async () => { for (let i = 0; i < 3; i++) await m.claro("minuto", [], { ms: m.reloj += 20_000 }); assert.deepEqual(await m.filas("select tabla,motivo from datos_espejo"), []); };
  const todo = async () => Promise.all(T.map(async (t) => (await una(`select to_jsonb(x) j from ${t} x order by 1`)).map((r) => r.j)));
  const ficha = async () => (await una(`select rating_avg::float a,review_count n from professionals where id='${PRO}'`))[0];
  try {
    await pg.exec(`insert into profiles(id) values('${ANA}'),('${LUIS}'),('${DUENO}');insert into professionals(id,profile_id) values('${PRO}','${DUENO}');
      insert into reviews(id,professional_id,client_id,rating,comment,created_at,moderation_status,client_email_snapshot) values('${R}','${PRO}','${ANA}',4,'Vieja','2026-01-01T00:00:00+00:00','published','secreto@ensayo.invalid');
      insert into review_photos(id,review_id,uploader_id,status,slot,sha256,width,height,path_1600,path_800,path_320,photo_store,created_at,updated_at) values('${F}','${R}','${ANA}','approved',1,'${"a".repeat(64)}',800,600,'resenas/${F}/1600.webp','resenas/${F}/800.webp','resenas/${F}/320.webp','r2','2026-01-01T00:00:00+00:00','2026-01-01T00:00:00+00:00');
      insert into review_helpful_votes values('${R}','${LUIS}',true,'2026-01-01T00:00:00+00:00','2026-01-01T00:00:00+00:00')`);
    const era = await todo();
    await assert.rejects(m.datos.prepare("update datos_areas set estado='yendo' where area='resenas_pro'").run(), /have to be in d1 first/);
    for (const a of ["solicitudes", "seguimientos", "moderacion"]) await m.estado(a, "d1");
    assert.deepEqual(await va(m, "resenas_pro"), { estado: "d1", aviso: null });
    for (const t of T) await assert.rejects(pg.exec(`delete from ${t}`), /saved in another place/);
    assert.ok(!JSON.stringify(await m.filas("select * from datos_reviews")).includes("secreto@ensayo.invalid"), "the e-mail is sealed");
    const sitio = cliente(m, SITIO);
    assert.equal(bien(await sitio.from("reviews").select("client_email_snapshot").eq("id", R).single()).client_email_snapshot, "secreto@ensayo.invalid");
    // Another account and nobody: as before.
    for (const quien of [cliente(m, de(LUIS)), cliente(m, NADIE)]) {
      assert.equal((await quien.from("reviews").insert({ professional_id: PRO, client_id: ANA, rating: 1, comment: "x" })).error.code, "42501");
      assert.equal((await quien.from("reviews").delete().eq("id", R)).error.code, "42501");
      assert.equal((await quien.from("review_photos").select("id")).error.code, "42501");
    }
    bien(await sitio.from("reviews").insert({ id: NUEVA, professional_id: PRO, client_id: LUIS, rating: 5, comment: "Nueva" }));
    await manda();
    assert.deepEqual(await ficha(), { a: 4.5, n: 2 });
    await m.datos.prepare("update datos_areas set estado='volviendo',desde=0,paso=null where area='resenas_pro'").run();
    for (let i = 0; i < 12 && (await m.filas("select estado from datos_areas where area='resenas_pro'"))[0].estado !== "base"; i++) await m.claro("minuto", [], { ms: m.reloj += 20_000 });
    assert.deepEqual(await m.filas("select estado,aviso from datos_areas where area='resenas_pro'"), [{ estado: "base", aviso: null }]);
    const hay = await todo();
    assert.deepEqual(hay[0].filter((r) => r.id === R), era[0]); assert.deepEqual([hay[1], hay[2]], [era[1], era[2]]); assert.equal(hay[0].length, 2);
    await pg.exec(`delete from reviews where id='${NUEVA}'`);
    assert.deepEqual(await ficha(), { a: 4, n: 1 });
  } finally { await m.stop(); await cierra(); }
});
