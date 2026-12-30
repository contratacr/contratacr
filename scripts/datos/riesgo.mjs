// The three risks of the data door (docs/infra/puerta-de-datos.md), with a real Postgres and a real PostgREST on one side and the real Worker in workerd on the other. Only on this computer:
//   node scripts/datos/riesgo.mjs [--rondas=200]
import assert from "node:assert/strict";
import { cliente, motor, NADIE, SITIO, uid } from "../../tests/datos/_motor.mjs";
import { ANA } from "../../tests/datos/_llamadas.mjs";
import { cortes, cupos, listas } from "../../tests/datos/_riesgo.mjs";
import { siembra } from "../../tests/datos/_siembra.mjs";
import { CLIENTES, enciende, SERVICIO, sql, URL_REST } from "./_base.mjs";

const rondas = Number(process.argv.find((a) => a.startsWith("--rondas="))?.slice(9) ?? 200), di = (x, y = "") => console.log(`ok  ${x}${y ? ` · ${y}` : ""}`), base = await enciende(); let m;
try {
  const pg = CLIENTES().sitio; m = await motor({ fuente: { url: URL_REST, llave: SERVICIO } }); await siembra(m); const d1 = cliente(m, SITIO, { suelto: true });
  const ruido = () => Number(sql("select count(*) from zz_ruido"));

  // b) Two people at once.
  let at = Date.now(); const a = await cupos(pg, rondas); di("cupo con for update, Postgres", `${rondas} rondas, ${Date.now() - at} ms`);
  at = Date.now(); const b = await cupos(d1, rondas); assert.deepEqual(b, a); di("el mismo cupo, D1: igual y sin pasarse", `${rondas} rondas, ${Date.now() - at} ms`);
  const la = await listas(pg, 10), lb = await listas(d1, 10); assert.deepEqual(lb.map((x) => x.slice(0, 3)), la.map((x) => x.slice(0, 3)));
  // The same request twice at once: Postgres looks for the receipt before its lock, and the second one may be told to reload; here both get the answer.
  for (const x of lb) assert.deepEqual(x[3], [2, 2]); di("tope de 50 listas con candado por persona: igual en los dos", JSON.stringify(la[0]));

  // From here both areas are of D1, and closed in Postgres, as the trip leaves them.
  const suelto = sql("select string_agg(tgrelid::regclass||tgname||tgenabled::text,' ' order by tgrelid::regclass::text,tgname) from pg_trigger where not tgisinternal"); for (const p_area of ['prueba', 'listas']) assert.equal((await pg.rpc('datos_cerrar', { p_area, p_cerrada: true })).error, null);
  // a) The mirror: what D1 has goes to Postgres, and nothing runs there.
  sql("set session_replication_role=replica;delete from zz_hija;delete from zz_padre;delete from zz_ruido;delete from area_sync_log;delete from dir_place_actions;delete from dir_saved_list_changes;delete from dir_saved_list_items;delete from dir_saved_lists");
  for (let i = 0; i < 100; i++) { await m.claro("minuto"); if (!(await m.filas("select count(*) n from datos_espejo"))[0].n) break; }
  const igual = async () => { for (const t of ["zz_padre", "zz_hija", "dir_saved_lists", "dir_saved_list_items", "dir_saved_list_changes"]) { const of = async (c) => { const all = []; for (let i = 0; ; i += 1000) { const { data, error } = await c.from(t).select("*").order(t === "dir_saved_list_items" ? "place_id" : "id").range(i, i + 999); assert.equal(error, null); all.push(...data); if (data.length < 1000) return all; } }; const [x, y] = [await of(pg), await of(d1)]; assert.deepEqual(y, x, t); di(`espejo de ${t}`, `${x.length} filas iguales`); } };
  await igual(); assert.equal(ruido(), 0); assert.equal(sql("select count(*) from area_sync_log"), "0"); di("el espejo no disparó ningún trigger ni aviso de copia");
  await d1.from("zz_padre").insert({ id: uid(77), owner_id: ANA, nombre: "x" }); await d1.from("zz_padre").update({ nombre: "y" }).eq("id", uid(77)); await d1.from("zz_padre").delete().eq("id", uid(10_000)); await m.claro("minuto"); await igual(); assert.equal(ruido(), 0);
  const anon = cliente(m, NADIE); assert.deepEqual((await anon.from("zz_padre").select("id")).data, []); assert.equal((await CLIENTES().ana.rpc("datos_espejo", { p_filas: [] })).error.code, "42501"); di("nadie más que el sitio puede llamar al espejo");

  // c) Cut between the encrypted base and the other one.
  const c = await cortes(m, d1); di("corte en cada operación, antes y después", JSON.stringify(c));

  // The way back and the way there, with somebody writing.
  await m.estado("prueba", "volviendo"); assert.equal((await d1.from("zz_padre").insert({ id: uid(78), owner_id: ANA })).status, 503); assert.equal((await d1.from("zz_padre").select("id").eq("id", uid(77))).data.length, 1);
  const estado = async () => (await m.filas("select estado,aviso from datos_areas where area='prueba'"))[0]; await m.claro("minuto"); await m.claro("minuto", [], { ms: 20_000 }); assert.equal((await estado()).estado, "base", JSON.stringify(await estado()));
  assert.equal((await d1.from("zz_padre").select("id")).status, 421); assert.equal((await m.filas("select count(*) n from datos_zz_padre"))[0].n, 0); const next = await pg.from("zz_hija").insert({ padre_id: uid(77), texto: "sigue" }).select("id").single(); assert.equal(next.error, null); di("regreso: Supabase abierta, con sus números al día", `siguiente ${next.data.id}`);
  assert.ok(ruido() > 0); await pg.from("zz_padre").insert(Array.from({ length: 1300 }, (_, i) => ({ id: uid(50_000 + i), owner_id: ANA, nombre: `n${i}`, correo: i % 3 ? null : `c${i}@correo.test`, codigo: i % 100 ? null : i.toString(16).padStart(32, "0") })));
  await m.estado("prueba", "yendo"); base.puerta.corta = true; await m.claro("minuto"); assert.equal((await estado()).estado, "yendo"); base.puerta.corta = false;
  let n = 0; while ((await estado()).estado === "yendo" && n++ < 20) { await m.claro("minuto", [], { ms: 20_000 * (n + 1) }); if (n === 1) { const w = await pg.from("zz_padre").insert({ id: uid(79), owner_id: ANA }); assert.deepEqual([w.status, w.error.code, w.error.hint], [503, "PT503", "datos_cerrada"]); } } assert.equal((await estado()).estado, "d1", JSON.stringify(await estado()));
  await igual(); const h = await d1.from("zz_hija").insert({ padre_id: uid(77), texto: "después" }).select("id").single(); assert.ok(h.data.id > next.data.id); di("ida con Supabase cortada a la mitad y alguien que escribía por fuera", `${n} minutos`);
  await m.claro("minuto"); for (const p_area of ["prueba", "listas"]) await pg.rpc("datos_cerrar", { p_area, p_cerrada: false }); assert.equal(sql("select string_agg(tgrelid::regclass||tgname||tgenabled::text,' ' order by tgrelid::regclass::text,tgname) from pg_trigger where not tgisinternal"), suelto); di("los triggers quedaron exactamente como estaban");
  console.log("\nlas tres pasan");
} finally { await m?.stop(); base.cierra(); }
