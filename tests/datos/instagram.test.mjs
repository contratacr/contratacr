// Run: node --test tests/datos/instagram.test.mjs
// The Instagram connection and what was brought from it, with the real 542, 987 and 991 (docs/infra/puerta-de-datos.md): there and back, nobody but the site, the token only encrypted, and an account that is
// deleted. Everybody is invented.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cliente, de, motor, SITIO, uid } from "./_motor.mjs";
import { migracion, supabase, va } from "./_supabase.mjs";

const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const YO = uid(83_001), OTRA = uid(83_002), FOTO = uid(83_003);
const sin = (sql) => sql.replace(/^(begin|commit|set local[^;]*);/gm, "");
/** What 991 also needs: the tables of what people save, only what its trigger looks at. */
const ANTES = `create table auth.users(id uuid primary key);create table public.saved_items(item_type text);create table public.saved_professionals(id uuid);`;

test("there and back, nobody but the site, and an account that is deleted leaves nothing", { timeout: 180_000 }, async () => {
  const { pg, url, cierra } = await supabase({ antes: ANTES, despues: [sin(migracion("542_instagram_import.sql")), sin(migracion("991_data_favorites.sql"))] });
  const m = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  const una = async (q, ...v) => (await pg.query(q, v)).rows;
  const manda = async () => { await m.claro("minuto", [], { ms: m.reloj += 20_000 }); assert.deepEqual(await m.filas("select tabla,motivo from datos_espejo"), []); };
  try {
    await pg.exec(`insert into auth.users values('${YO}'),('${OTRA}');
     insert into instagram_connections(user_id,provider,ig_user_id,username,access_token) values('${YO}','meta','111','nombre-secreto','llave-secreta-uno'),('${OTRA}','meta','222',null,'llave-secreta-dos');
     insert into instagram_media_imports(user_id,target_kind,target_id,media_id,permalink,result_ref) values('${YO}','place','lugar','m1','https://instagram.test/p/enlace-secreto','${FOTO}'),('${OTRA}','place','lugar','m1',null,'${FOTO}')`);
    assert.equal((await va(m, "instagram")).estado, "d1");
    const sitio = cliente(m, SITIO), yo = cliente(m, de(YO));
    assert.equal(bien(await sitio.from("instagram_connections").select("access_token").eq("user_id", YO).single()).access_token, "llave-secreta-uno");
    await assert.rejects(pg.exec("delete from instagram_connections"), /saved in another place/); await assert.rejects(pg.exec("delete from instagram_media_imports"), /saved in another place/);
    // Not even its own person, with a session: the token never goes to a browser.
    for (const quien of [yo, cliente(m, de(OTRA)), cliente(m, de(null))]) for (const tabla of ["instagram_connections", "instagram_media_imports"]) {
      assert.equal((await quien.from(tabla).select("user_id")).error.code, "42501"); assert.equal((await quien.from(tabla).delete().eq("user_id", YO)).error.code, "42501");
    }
    for (const base of [m.datos, m.contacto]) for (const { name } of (await base.prepare("select name from sqlite_master where type='table' and name like 'datos_%'").all()).results) { const all = JSON.stringify((await base.prepare(`select * from ${name}`).all()).results); for (const x of ["llave-secreta", "nombre-secreto", "enlace-secreto"]) assert.ok(!all.includes(x), `${x} is readable in ${name}`); }
    bien(await sitio.from("instagram_connections").upsert({ user_id: YO, provider: "meta", ig_user_id: "111", username: "otro", access_token: "llave-nueva", updated_at: "2026-03-01T00:00:00+00:00" }, { onConflict: "user_id" })); await manda();
    assert.deepEqual(await una("select access_token a from instagram_connections where user_id=$1", YO), [{ a: "llave-nueva" }]);
    await m.claro("olvida", [YO]); await m.claro("olvida", [YO]);
    for (const tabla of ["instagram_connections", "instagram_media_imports"]) {
      assert.deepEqual(bien(await sitio.from(tabla).select("user_id")).map((r) => r.user_id), [OTRA], `${tabla} in D1`); assert.deepEqual((await una(`select user_id from ${tabla}`)).map((r) => r.user_id), [OTRA], `${tabla} in Supabase`);
    }
    // The account goes in Supabase without touching a closed table.
    await pg.exec(`delete from auth.users where id='${YO}'`);
    await m.datos.prepare("update datos_areas set estado='volviendo',desde=0,paso=null where area='instagram'").run(); for (let i = 0; i < 12 && (await m.filas("select estado from datos_areas where area='instagram'"))[0].estado !== "base"; i++) await m.claro("minuto", [], { ms: m.reloj += 20_000 });
    assert.deepEqual(await m.filas("select estado,aviso from datos_areas where area='instagram'"), [{ estado: "base", aviso: null }]);
    assert.equal((await una("select access_token a from instagram_connections"))[0].a, "llave-secreta-dos"); await pg.exec("delete from instagram_connections");
    await pg.exec(sin(readFileSync("docs/infra/rollback/991_data_favorites.sql", "utf8"))); assert.equal((await una("select 1 from datos_tablas where area in('favoritos','instagram','costos','horario')")).length, 0);
  } finally { await m.stop(); await cierra(); }
});
