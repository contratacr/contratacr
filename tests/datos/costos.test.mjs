// Run: node --test tests/datos/costos.test.mjs
// What ContrataCR costs, with the real 178, 987 and 991 (docs/infra/puerta-de-datos.md): there and back, nobody but the site, and an account that is deleted. Everything is invented.
import assert from "node:assert/strict";
import test from "node:test";
import { cliente, de, motor, SITIO, uid } from "./_motor.mjs";
import { migracion, supabase, va } from "./_supabase.mjs";

const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const YO = uid(84_001), OTRA = uid(84_002);
const sin = (sql) => sql.replace(/^(begin|commit|set local[^;]*);/gm, "");
/** What 991 also needs: the tables of what people save, only what its trigger looks at. */
const ANTES = `create table auth.users(id uuid primary key);create table public.saved_items(item_type text);create table public.saved_professionals(id uuid);`;

test("there and back, nobody but the site, and what a deleted account wrote down stays without it", { timeout: 180_000 }, async () => {
  const { pg, url, cierra } = await supabase({ antes: ANTES, despues: [sin(migracion("178_admin_costs.sql")), sin(migracion("991_data_favorites.sql"))] });
  const m = await motor({ fuente: { url, llave: "llave-del-sitio" } });
  const una = async (q, ...v) => (await pg.query(q, v)).rows;
  const manda = async () => { await m.claro("minuto", [], { ms: m.reloj += 20_000 }); assert.deepEqual(await m.filas("select tabla,motivo from datos_espejo"), []); };
  try {
    await pg.exec(`insert into auth.users values('${YO}'),('${OTRA}');
     insert into admin_cost_entries(kind,vendor,description,amount,currency,spent_on,created_by) values('unico','Uno','a',10,'USD','2026-03-01','${YO}'),('publicidad','Dos','b',25000,'CRC','2026-03-02','${OTRA}');
     insert into admin_cost_services(service_id,monthly_usd) values('meta-ads',5)`);
    assert.equal((await va(m, "costos")).estado, "d1");
    const sitio = cliente(m, SITIO);
    assert.equal(bien(await sitio.from("admin_cost_entries").select("vendor").order("spent_on")).length, 2);
    await assert.rejects(pg.exec("delete from admin_cost_entries"), /saved in another place/); await assert.rejects(pg.exec("delete from admin_cost_services"), /saved in another place/);
    for (const quien of [cliente(m, de(YO)), cliente(m, de(OTRA)), cliente(m, de(null))]) for (const tabla of ["admin_cost_entries", "admin_cost_services"]) {
      assert.equal((await quien.from(tabla).select("*")).error.code, "42501"); assert.equal((await quien.from(tabla).delete().neq("notes", "x")).error.code, "42501");
    }
    bien(await sitio.from("admin_cost_services").upsert({ service_id: "meta-ads", monthly_usd: 7.25, updated_at: "2026-03-03T00:00:00+00:00" }, { onConflict: "service_id" })); await manda();
    assert.deepEqual(await una("select monthly_usd::text v from admin_cost_services"), [{ v: "7.25" }]);
    await m.claro("olvida", [YO]); await m.claro("olvida", [YO]);
    assert.deepEqual(await una("select vendor,created_by from admin_cost_entries order by vendor"), [{ vendor: "Dos", created_by: OTRA }, { vendor: "Uno", created_by: null }]);
    // The account goes in Supabase without touching a closed table.
    await pg.exec(`delete from auth.users where id='${YO}'`);
    await m.datos.prepare("update datos_areas set estado='volviendo',desde=0,paso=null where area='costos'").run(); for (let i = 0; i < 12 && (await m.filas("select estado from datos_areas where area='costos'"))[0].estado !== "base"; i++) await m.claro("minuto", [], { ms: m.reloj += 20_000 });
    assert.deepEqual(await m.filas("select estado,aviso from datos_areas where area='costos'"), [{ estado: "base", aviso: null }]);
    await pg.exec("delete from admin_cost_entries");
  } finally { await m.stop(); await cierra(); }
});
