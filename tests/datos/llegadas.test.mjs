// Run: node --test tests/datos/llegadas.test.mjs
// "Estoy aquí" in `preguntas`, there and back with the real 987 and the lines of 988: another account, two at once and an account that is deleted. Everybody is invented.
import assert from "node:assert/strict";
import test from "node:test";
import { cliente, de, modulo, motor, SITIO, uid } from "./_motor.mjs";
import { migracion, supabase, va } from "./_supabase.mjs";

const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const YO = uid(1), OTRA = uid(2), LOCAL = uid(101);
const TIPO = { uuid: "uuid", texto: "text", si: "boolean", json: "jsonb", hora: "timestamptz", dia: "date", grande: "bigint" };

test("there and back, another account neither sees nor writes my visits, and an account that is deleted takes them", { timeout: 180_000 }, async () => {
  const { preguntas } = await modulo("export {preguntas} from './src/lib/datos/preguntas'");
  // The tables of the area as it knows them; of `dir_place_checkins`, as 603 makes it, with the key that takes the visits with the account.
  const tablas = preguntas.tablas.filter((t) => t.nombre !== "dir_place_checkins").map((t) => `create table ${t.alla ?? t.nombre}(${Object.entries(t.columnas).map(([k, c]) => `${k} ${TIPO[c.tipo]}`).join(",")},primary key(${t.clave.join(",")}));`).join("");
  const antes = `create table profiles(id uuid primary key,full_name text,is_disabled boolean default false);create table dir_places(id uuid primary key,slug text,status text);
    create table dir_place_managers(id serial primary key,place_id uuid,user_id uuid,status text);create table dir_place_offers(id uuid primary key,place_id uuid,title text,terms text,starts_on date,ends_on date,status text,on_checkin boolean);
    ${/create table if not exists public\.dir_place_checkins\([\s\S]*?\n\);/.exec(migracion("603_dir_place_checkins_offers.sql"))[0]}${tablas}
    create table rastro(de text);create function area_sync_note() returns trigger language plpgsql as $$begin insert into public.rastro values('copia');return null;end$$;
    create trigger area_sync_note_insert after insert on dir_place_checkins for each row execute function area_sync_note();`;
  const de988 = [...migracion("988_data_directory.sql").matchAll(/^insert into public\.datos_tablas[^;]*;/gm)].map(([q]) => q).filter((q) => q.includes("'preguntas'")).join("\n").replace(/,\('dir_reviews'[^;]*(?=;)/g, "");
  const { pg, url, cierra } = await supabase({ antes, despues: [de988] });
  const m = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  const una = async (q, ...v) => (await pg.query(q, v)).rows, manda = async () => { await m.claro("minuto", [], { ms: m.reloj += 20_000 }); assert.deepEqual(await m.filas("select tabla,motivo from datos_espejo"), []); };
  try {
    await pg.exec(`insert into profiles(id,full_name) values('${YO}','Uno'),('${OTRA}','Dos');insert into dir_places values('${LOCAL}','soda','published');`);
    await m.datos.prepare("insert into dir_verticals(_k,_h,_at,_seen,id,active,requires_license) values('restaurant','x',1,1,'restaurant',1,0)").run();
    await m.datos.prepare("insert into dir_places(_k,_h,_at,_seen,id,slug,vertical_id,status,lat,lng) values(?1,'x',1,1,?1,'soda','restaurant','published',9.9,-84.1)").bind(LOCAL).run(); await m.fresca();
    assert.equal((await va(m, "preguntas")).estado, "d1");
    const sitio = cliente(m, SITIO, { suelto: true }), llega = (p_actor, mas = {}) => sitio.rpc("dir_place_checkin", { p_actor, p_input: { slug: "soda", ...mas } }), ve = (p_actor) => sitio.rpc("dir_place_checkin_state", { p_slug: "soda", p_actor });
    // At once: one visit of each day, and the one that was near is not lost.
    for (const r of await Promise.all([llega(YO), llega(YO, { lat: 9.9, lng: -84.1 }), llega(YO)])) bien(r);
    assert.deepEqual([bien(await ve(YO)).count, bien(await ve(YO)).today.verified], [1, true]);
    assert.deepEqual(bien(await ve(OTRA)), { today: null, count: 0 });
    // Another account, with its own session: neither the functions nor the table.
    for (const quien of [cliente(m, de(OTRA)), cliente(m, de(null))]) {
      assert.equal((await quien.rpc("dir_place_checkin", { p_actor: YO, p_input: { slug: "soda" } })).error.code, "42501");
      assert.equal((await quien.rpc("dir_place_checkin_state", { p_slug: "soda", p_actor: YO })).error.code, "42501");
      assert.equal((await quien.from("dir_place_checkins").select("id")).error.code, "42501");
      assert.equal((await quien.from("dir_place_checkins").delete().eq("user_id", YO)).error.code, "42501");
    }
    bien(await llega(OTRA)); await manda();
    assert.deepEqual((await una("select user_id,verified from dir_place_checkins order by user_id")).map((r) => [r.user_id, r.verified]), [[YO, true], [OTRA, false]]);
    assert.ok((await una("select 1 from rastro")).length, "what tells the copy goes on running with the mirror");
    await assert.rejects(pg.exec("delete from dir_place_checkins"), /saved in another place/);
    // The account goes: first the engine, which sends it before Supabase takes the profile, so its key has nothing left to take.
    await m.claro("olvida", [YO]); await pg.exec(`delete from profiles where id='${YO}'`); await manda();
    assert.deepEqual((await una("select user_id from dir_place_checkins")).map((r) => r.user_id), [OTRA]);
    // Back: Supabase keeps what D1 had, and writes again.
    await m.datos.prepare("update datos_areas set estado='volviendo',desde=0,paso=null where area='preguntas'").run(); for (let i = 0; i < 20 && (await m.filas("select estado from datos_areas where area='preguntas'"))[0].estado !== "base"; i++) await m.claro("minuto", [], { ms: m.reloj += 20_000 });
    assert.deepEqual(await m.filas("select estado,aviso from datos_areas where area='preguntas'"), [{ estado: "base", aviso: null }]);
    await pg.exec("delete from dir_place_checkins"); assert.equal((await una("select 1 from dir_place_checkins")).length, 0);
  } finally { await m.stop(); await cierra(); }
});
