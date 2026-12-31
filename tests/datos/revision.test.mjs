// Run: node --test tests/datos/*.test.mjs
// What goes wrong when two things cross (docs/infra/puerta-de-datos.md): two deliveries of the mirror, two passes of a trip, two equal requests, a row that Postgres does not take, a notice that fails.
// The engine runs here over the D1 of workerd, so that each one can be stopped where it hurts; Supabase is an in-memory Postgres with the real migration 987. Never a hosted database.
import assert from "node:assert/strict";
import test, { after, before, beforeEach } from "node:test";
import { modulo, uid } from "./_motor.mjs";
import { ANA, EVA, LUIS } from "./_llamadas.mjs";
import { apaga, app, db, dentro, entorno, L, m, pg, pideA, prende, reinicia } from "./_puerta.mjs";

let X; const OTRA = uid(7), D = `datos_${L}`;
before(async () => { await prende(); X = await dentro(); }); after(apaga);
const uno = async (q) => (await pg.query(q)).rows[0], cola = async (w = "1") => (await m.filas(`select count(*) n from datos_espejo where ${w}`))[0].n;
const cierra = (area, v) => pg.query(`select datos_cerrar('${area}',${v})`), area = async (a = "listas") => (await m.filas("select estado,paso,aviso from datos_areas where area=?1", a))[0];
const muta = (e, p_actor, p_input, x = X) => pideA(x, e, "POST", "rpc/dir_saved_list_mutate", { p_actor, p_input });
/** Waits until somebody opens it. */
const reja = () => { let abre; const p = new Promise((r) => { abre = r; }); return { p, abre }; };
beforeEach(async () => { await reinicia(); for (const t of ["datos_espejo", "datos_avisos"]) await m.datos.prepare(`delete from ${t}`).run(); for (const a of ["listas", "prueba"]) { await m.estado(a, "d1"); await cierra(a, true); } await m.datos.prepare("update datos_areas set turno=null,turno_hasta=0").run(); });
/** Open, with several pages of rows, and told to go. */
const ida = async () => { await cierra("listas", false); await pg.exec(`insert into ${L}(id,owner_id,name) select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'${OTRA}','Lista '||n from generate_series(70001,71203) n on conflict(id) do update set owner_id=excluded.owner_id,status='active'`); await m.estado("listas", "yendo"); };
const callado = async (f) => { const { error } = console, said = []; console.error = (...a) => said.push(a.join(" ")); try { await f(said); } finally { console.error = error; } };

/** Two deliveries of the same row: the first one is late. What Supabase has at the end. */
async function cruzados(x, n) {
  const e = entorno(x), id = uid(90_000 + n), sale = reja(), llega = reja(); let first = true; await muta(e, ANA, { actionId: uid(90_100 + n), action: "create", listId: id, name: "v1" }, x);
  const lento = entorno(x, { sale: async (r) => { if (first && r.url.includes("datos_espejo")) { first = false; llega.abre(); await sale.p; } } }), a = x.espejo.refleja(lento); await llega.p;
  assert.equal((await muta(e, ANA, { actionId: uid(90_200 + n), action: "rename", listId: id, name: "v2", revision: 1 }, x)).estado, 200); await x.espejo.refleja(e); sale.abre(); await a; return uno(`select name,revision from ${L} where id='${id}'`);
}
test("the mirror: a delivery that arrives late does not put back what there was", { timeout: 60_000 }, async () => {
  assert.deepEqual(await cruzados(X, 1), { name: "v2", revision: 2 }); assert.equal(await cola(), 0);
  // With the numbers of before (one for each row, from 1), and without saying which was the last one, it does happen.
  const mala = await dentro([["decidir.ts", "do update set v=excluded.v,at=excluded.at", "do update set v=0,at=excluded.at"], ["espejo.ts", ",p_numero:n}", "}"]]); assert.deepEqual(await cruzados(mala, 2), { name: "v1", revision: 1 }); await pg.query(`delete from datos_versiones`);
});
test("coming back: what is different in Supabase is seen, and sent again, before it is the good one", { timeout: 60_000 }, async () => {
  const e = entorno(X, { ahora: () => at }), id = uid(90_010); let at = Date.now(); await muta(e, ANA, { actionId: uid(90_011), action: "create", listId: id, name: "buena" }); await X.espejo.reflejaTodo(e);
  // Everything that D1 has here is there; one row was spoiled by a hand.
  for (const t of ["dir_saved_list_changes", "dir_saved_list_items", L]) { await cierra("listas", false); await pg.exec(`delete from ${t}`); await cierra("listas", true); }
  await pg.exec("delete from dir_place_actions where input->>'listId' is not null; delete from datos_versiones"); await m.datos.prepare("insert into datos_numeros(tabla,n) values('espejo',1) on conflict do nothing").run();
  for (const [t, k] of [[L, "json_object('id',id)"], ["dir_saved_list_items", "json_object('list_id',list_id,'place_id',place_id)"], ["dir_saved_list_changes", "json_object('id',id)"], ["dir_place_actions", "json_object('actor_id',actor_id,'action_id',action_id)"]]) await m.datos.prepare(`insert into datos_espejo(tabla,clave,v,at) select '${t}',${k},(select n from datos_numeros where tabla='espejo'),0 from datos_${t} where 1`).run();
  await X.espejo.reflejaTodo(e, 60); await pg.exec(`set datos.espejo='1';update ${L} set name='mala' where id='${id}';set datos.espejo=''`);
  await m.datos.prepare("update datos_areas set estado='volviendo',desde=1 where area='listas'").run(); let r = await X.viaja(e); assert.equal(r[0].estado, "volviendo"); assert.match(r[0].aviso, /1 rows were different/); assert.equal((await area()).estado, "volviendo"); await assert.rejects(pg.exec(`update ${L} set name='x'`), /saved in another place/);
  for (let i = 0; i < 4 && r[0]?.estado === "volviendo"; i++) r = await X.viaja(e); assert.deepEqual(r, [{ area: "listas", estado: "base" }]); assert.equal((await uno(`select name from ${L} where id='${id}'`)).name, "buena");
});
test("going: two passes at once do not cross, and one that lost its turn saves nothing", { timeout: 60_000 }, async () => {
  await ida(); let ms = Date.now(); const e = entorno(X, { ahora: () => ms }); assert.deepEqual(await X.viaja(e, 1), [{ area: "listas", estado: "yendo" }]); ms += 20_000;
  const sale = reja(), llega = reja(); let first = true;
  const lenta = entorno(X, { ahora: () => ms, antes: async (que, q) => { if (first && que === "batch" && q.includes(`insert into ${D}`)) { first = false; llega.abre(); await sale.p; } } }), b = X.viaja(lenta, 1); await llega.p;
  // While it has the turn, the other one does nothing.
  assert.deepEqual(await X.viaja(e), []); ms += 120_000; let r; for (let i = 0; i < 30; i++) { r = await X.viaja(e); if (r[0]?.estado === "d1") break; } assert.deepEqual(r, [{ area: "listas", estado: "d1" }]);
  const row = (await m.filas(`select id,revision from ${D} where status='active' order by id limit 1 offset 700`))[0]; assert.equal((await muta(e, OTRA, { actionId: uid(90_020), action: "rename", listId: row.id, name: "NUEVO", revision: row.revision })).estado, 200);
  sale.abre(); await b; assert.deepEqual(await m.filas(`select name,revision from ${D} where id=?1`, row.id), [{ name: "NUEVO", revision: row.revision + 1 }]); assert.equal((await area()).estado, "d1");
});
test("a trip that is stopped in the middle of a minute is stopped, and Supabase is opened", { timeout: 60_000 }, async () => {
  await ida(); let ms = Date.now(); const e = entorno(X, { ahora: () => ms }); assert.deepEqual(await X.viaja(e, 1), [{ area: "listas", estado: "yendo" }]); ms += 20_000; let done = false;
  await X.viaja(entorno(X, { ahora: () => ms, antes: async (que, q) => { if (!done && q.includes(`insert into ${D}`)) { done = true; await m.datos.prepare("update datos_areas set paso='cancela' where area='listas'").run(); } } }), 1);
  assert.ok(done); assert.deepEqual([(await area()).estado, (await area()).paso], ["yendo", "cancela"]); assert.deepEqual(await X.viaja(e), [{ area: "listas", estado: "base" }]); assert.equal((await m.filas(`select count(*) n from ${D}`))[0].n, 0); await pg.exec(`update ${L} set name=name where id='${uid(70_001)}'`);
});
test("going: a row that did not come the same is seen, and it begins again", { timeout: 60_000 }, async () => {
  await ida(); let ms = Date.now(); const e = entorno(X, { ahora: () => ms }); assert.deepEqual(await X.viaja(e, 1), [{ area: "listas", estado: "yendo" }]); ms += 20_000;
  await m.datos.prepare(`update ${D} set name='otra' where id=(select min(id) from ${D})`).run(); let r; await callado(async () => { for (let i = 0; i < 9; i++) { r = await X.viaja(e); if (r[0].aviso) break; } }); assert.match(r[0].aviso, /different rows: it begins again/); assert.equal((await m.filas(`select count(*) n from ${D}`))[0].n, 0);
  for (let i = 0; i < 20; i++) { ms += 20_000; r = await X.viaja(e); if (r[0].estado === "d1") break; } assert.equal(r[0].estado, "d1"); assert.equal((await m.filas(`select count(*) n from ${D} where name='otra'`))[0].n, 0);
});
test("the same request twice at once gives the same answer twice, never a refusal of what was saved", { timeout: 60_000 }, async () => {
  const e = entorno(X), id = uid(90_030); await muta(e, ANA, { actionId: uid(90_031), action: "create", listId: id, name: "a" });
  for (const input of [{ actionId: uid(90_032), action: "rename", listId: id, name: "b", revision: 1 }, { actionId: uid(90_033), action: "create", listId: uid(90_034), name: "n" }]) {
    let otra; const b = entorno(X, { despues: async (que, q) => { if (!otra && que === "all" && q.includes("datos_dir_place_actions")) { otra = {}; otra = await muta(e, ANA, input); } } }), r = await muta(b, ANA, input); assert.equal(otra.estado, 200); assert.deepEqual(r, otra);
  }
  // A refusal that is one is still so.
  assert.equal((await muta(e, ANA, { actionId: uid(90_035), action: "rename", listId: id, name: "c", revision: 1 })).estado, 409);
});
test("one row that Supabase does not take is left alone: neither the others, nor the way back of another area, nor the account of somebody else wait for it", () => callado(async (said) => {
  const e = entorno(X), mala = uid(90_040), buena = uid(90_041);
  // The engine refuses them now; one that was already there, as a table of Postgres with one more rule than here.
  assert.equal((await muta(e, LUIS, { actionId: uid(90_042), action: "create", listId: mala, name: "a\u0000b" })).estado, 400); assert.equal((await muta(e, LUIS, { actionId: uid(90_043), action: "create", listId: mala, name: "mala" })).estado, 200); await m.datos.prepare(`update ${D} set name='a'||char(0)||'b' where id=?1`).bind(mala).run();
  await muta(e, ANA, { actionId: uid(90_044), action: "create", listId: buena, name: "buena" });
  for (let i = 0; i < 6; i++) await X.espejo.refleja(e); assert.equal((await uno(`select name from ${L} where id='${buena}'`)).name, "buena"); assert.equal(await cola(`clave like '%${mala}%'`), 1); assert.ok((await cola()) <= 2);
  // Seen: how many, of which table, and nothing of what it says.
  const left = await X.espejo.apartadas(m.datos); assert.ok(left.espejo >= 1 && left.tablas.includes(L)); assert.ok(said.length && !said.join().includes("mala") && !said.join().includes(LUIS), said[0]);
  await app.olvidaEnDatos(EVA); await app.olvidaEnDatos(ANA); assert.equal((await uno(`select status from ${L} where id='${buena}'`)).status, "deleted");
  await m.datos.prepare("update datos_areas set estado='volviendo',desde=1 where area='prueba'").run(); let r; for (let i = 0; i < 4; i++) { r = await X.viaja(e); if (r[0]?.estado === "base") break; } assert.deepEqual(r, [{ area: "prueba", estado: "base" }]);
  await m.datos.prepare(`update ${D} set name='-' where id=?1`).bind(mala).run(); await X.espejo.reflejaTodo(e); assert.equal(await cola(), 0);
}));
test("something encrypted that is missing stops only its row", () => callado(async () => {
  const e = entorno(X), mala = uid(90_050), buena = uid(90_051); for (const id of [mala, buena]) assert.equal((await pideA(X, e, "POST", "zz_padre", { id, owner_id: ANA, correo: `${id.slice(-3)}@correo.test` })).estado, 201);
  await m.contacto.prepare("delete from datos_sellados where ref=?1").bind((await m.filas("select correo r from datos_zz_padre where id=?1", mala))[0].r).run(); await muta(e, ANA, { actionId: uid(90_052), action: "create", listId: uid(90_053), name: "de otra área" });
  await X.espejo.refleja(e); assert.equal((await uno(`select correo from zz_padre where id='${buena}'`)).correo, "051@correo.test"); assert.ok(await uno(`select 1 from ${L} where id='${uid(90_053)}'`)); assert.equal(await cola(), 1); await m.datos.prepare("delete from datos_zz_padre where id=?1").bind(mala).run(); await X.espejo.reflejaTodo(e);
}));
test("what the rules refuse is not saved, and a change that hides the row from who makes it is refused, as in Postgres", { timeout: 60_000 }, async () => {
  const e = entorno(X), padre = X.tablaDe("zz_padre"), { lee } = padre, quien = { rol: "authenticated", persona: ANA }, id = uid(90_060), n = async () => (await m.filas("select count(*) n from datos_zz_padre where id=?1", id))[0].n;
  try {
    padre.lee = () => false; const r = await pideA(X, e, "POST", "zz_padre", { id, owner_id: ANA }, { quien, consulta: "?select=id", cabeceras: { prefer: "return=representation" } }); assert.deepEqual([r.estado, r.c.code, await n()], [403, "42501", 0]);
    assert.equal((await pideA(X, e, "POST", "zz_padre", { id, owner_id: ANA }, { quien })).estado, 201);
    padre.lee = (q) => ({ owner_id: q.persona, estado: "abierto" }); assert.equal((await pideA(X, e, "PATCH", "zz_padre", { estado: "cerrado" }, { quien, consulta: `?id=eq.${id}` })).estado, 403); assert.equal((await m.filas("select estado from datos_zz_padre where id=?1", id))[0].estado, "abierto");
    assert.equal((await pideA(X, e, "PATCH", "zz_padre", { nombre: "z" }, { quien, consulta: `?id=eq.${id}` })).estado, 204);
  } finally { padre.lee = lee; }
  for (const raro of [{ rol: "otro", persona: ANA }, {}]) assert.equal((await pideA(X, e, "GET", "zz_padre", undefined, { quien: raro, consulta: "?select=id" })).estado, 403);
});
test("a receipt of another area that arrived at the same moment is not touched, and it is seen", () => callado(async () => {
  const e = entorno(X), quien = uid(60), clave = uid(90_070), otra = () => pg.exec(`insert into dir_place_actions(actor_id,action_id,input,result) values('${quien}','${clave}','{"placeId":"p","action":"claim"}','{"claim":"aprobado"}')`);
  assert.equal((await muta(e, quien, { actionId: clave, action: "create", listId: uid(90_071), name: "x" })).estado, 200); await otra(); await X.espejo.reflejaTodo(e); assert.deepEqual(await uno(`select result from dir_place_actions where action_id='${clave}'`), { result: { claim: "aprobado" } });
  assert.equal(await cola("tabla='dir_place_actions'"), 1); assert.ok(await uno(`select 1 from ${L} where id='${uid(90_071)}'`)); await m.datos.prepare("delete from datos_dir_place_actions where action_id=?1").bind(clave).run();
}));
test("an area that is in Supabase does not fall with the accounts", { timeout: 60_000 }, async () => {
  await m.estado("listas", "base"); await cierra("listas", false); const { now } = Date; let at = now(); Date.now = () => at;
  try { const f = app.accountsFetch(async (i, o) => (new Request(i, o).url.includes("/auth/v1/user") ? new Response("{}", { status: 503 }) : Response.json([]))), ask = async () => (await f("https://demo.supabase.co/rest/v1/dir_saved_lists?select=id", { headers: { apikey: "anon", authorization: "Bearer x.y.z" } })).status; assert.equal(await ask(), 200); at += 11_000; assert.equal(await ask(), 200); at += 60_000; assert.equal(await ask(), 200); } finally { Date.now = now; }
});
test("a hundred notices that nobody can give do not hide the others", { timeout: 60_000 }, async () => {
  const e = entorno(X), id = uid(90_080), id2 = uid(90_081); await pideA(X, e, "POST", "zz_padre", { id, owner_id: uid(999), cuota: 200 }); for (let i = 0; i < 100; i++) await pideA(X, e, "POST", "rpc/zz_toma", { p_id: id, p_n: 1, p_quien: `m${i}` });
  await pideA(X, e, "POST", "zz_padre", { id: id2, owner_id: ANA }); await m.datos.prepare("update datos_avisos set at=0").run(); await pideA(X, e, "POST", "rpc/zz_toma", { p_id: id2, p_n: 1, p_quien: "bueno" });
  const first = await X.espejo.avisosPendientes(e); assert.equal(first.length, 100); assert.ok(!first.some((a) => a.user_id === ANA)); await X.espejo.avisosDados(e, [], first.map((a) => a.id)); assert.ok((await X.espejo.avisosPendientes(e)).some((a) => a.user_id === ANA));
  for (let i = 0; i < 5; i++) await X.espejo.avisosDados(e, [], first.map((a) => a.id)); assert.equal((await X.espejo.apartadas(m.datos)).avisos, 100);
});
test("987: closed is closed also to truncate, a delivery is of its area, and the triggers that must go on do", { timeout: 60_000 }, async () => {
  await assert.rejects(pg.exec("truncate dir_saved_list_changes"), /saved in another place/); const send = (o) => pg.query("select datos_espejo($1) j", [JSON.stringify([o])]).then((r) => r.rows[0].j);
  const fila = { id: uid(90_090), owner_id: ANA, name: "x", status: "active", revision: 1, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" }; await assert.rejects(send({ a: "prueba", t: L, k: { id: fila.id }, r: fila, v: 9e9 }), /Not a table of the mirror/); assert.equal((await send({ a: "listas", t: L, k: { id: fila.id }, r: fila }))[0].code, "22023");
  assert.deepEqual(await send({ a: "listas", t: L, k: { id: fila.id }, r: fila, v: 9e9 }), []); assert.deepEqual(await send({ a: "listas", t: L, k: { id: fila.id }, r: { ...fila, name: "vieja" }, v: 5 }), [{ n: 0, code: "DATO5", v: 9e9 }]); assert.ok(!(await uno("select string_agg(clave,'') s from datos_versiones")).s.includes(fila.id)); assert.equal((await uno(`select name from ${L} where id='${fila.id}'`)).name, "x");
  assert.equal((await send({ a: "listas", t: "dir_place_actions", k: { actor_id: ANA, action_id: uid(90_091) }, r: { actor_id: ANA, action_id: uid(90_091), input: { placeId: "p" }, result: {}, created_at: fila.created_at }, v: 9e9 }))[0].code, "DATO6");
  await cierra("prueba", false); await pg.exec("update datos_tablas set siguen='{zz_avisa}' where tabla='zz_hija';delete from zz_ruido"); await cierra("prueba", true);
  await pg.exec(`set datos.espejo='1';insert into zz_padre(id,owner_id) values('${uid(90_092)}','${ANA}');set datos.espejo=''`); assert.equal(Number((await uno("select count(*) n from zz_ruido")).n), 0);
  assert.deepEqual(await send({ a: "prueba", t: "zz_hija", k: { id: 5 }, r: { id: 5, padre_id: uid(90_092), texto: "x", orden: null }, v: 9e9 }), []); assert.equal(Number((await uno("select count(*) n from zz_ruido")).n), 1); await cierra("prueba", false); await pg.exec("update datos_tablas set siguen='{}' where tabla='zz_hija'");
});
test("the site refuses such a name before the engine does", { timeout: 60_000 }, async () => {
  const s = await modulo("export {savedListMutationSchema} from './src/lib/directory/place-features'", { "server-only": "" }), r = await db().rpc("dir_saved_list_mutate", { p_actor: ANA, p_input: { actionId: uid(90_095), action: "create", listId: uid(90_096), name: "a\u0000b" } });
  assert.ok(s.savedListMutationSchema); assert.equal(r.status, 400);
});
