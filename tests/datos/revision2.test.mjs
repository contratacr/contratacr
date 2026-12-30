// Run: node --test tests/datos/*.test.mjs
// The second review of the engine (docs/infra/puerta-de-datos.md): keys that another area already has, going back without anybody stopping it, a late closing, a restored base, and what is asked of Supabase.
import assert from "node:assert/strict";
import test, { after, before, beforeEach } from "node:test";
import { uid } from "./_motor.mjs";
import { ANA, LUIS } from "./_llamadas.mjs";
import { apaga, dentro, entorno, L, m, pg, pideA, prende, reinicia } from "./_puerta.mjs";
import { fuente } from "./_fuente.mjs";

let X, F; const D = `datos_${L}`, SITIO = { rol: "service_role", persona: null }, de = (persona) => ({ rol: "authenticated", persona });
before(async () => { await prende(); X = await dentro(); F = await fuente(); }); after(async () => { await F.cierra(); await apaga(); });
const uno = async (q) => (await pg.query(q)).rows[0], una = async (q, ...v) => (await m.filas(q, ...v))[0], cierra = (area, v, n) => pg.query(`select datos_cerrar('${area}',${v}${n === undefined ? "" : `,${n}`})`);
const muta = (e, p_actor, p_input) => pideA(X, e, "POST", "rpc/dir_saved_list_mutate", { p_actor, p_input }), crea = (e, quien, n) => muta(e, quien, { actionId: uid(n), action: "create", listId: uid(n), name: "x" });
const callado = async (f) => { const said = [], { error } = console; console.error = (s) => said.push(String(s)); try { await f(said); } finally { console.error = error; } return said; };
const vacia = async () => { await cierra("listas", false); await pg.exec(`delete from dir_saved_list_changes;delete from dir_saved_list_items;delete from ${L};delete from dir_place_actions`); await cierra("listas", true); for (const t of ["dir_place_actions", "dir_saved_list_changes", "dir_saved_list_items", L]) await m.datos.prepare(`delete from datos_${t}`).run(); };
const vuelve = async (e, area = "listas", veces = 12) => { await m.datos.prepare("update datos_areas set estado='volviendo',desde=1,paso=null where area=?1").bind(area).run(); const out = []; for (let i = 0; i < veces; i++) { const [r] = await X.viaja(e); out.push(r); if (r?.estado === "base") break; } return out; };
/** Supabase answered by the seeds: people and moderation. */
const conGente = (o = {}) => ({ ...entorno(X, o), fuente: { url: F.url, llave: F.llave, publica: F.publica, fetcher: async (i, x) => { await o.pregunta?.(String(i)); return fetch(i, x); } } });
beforeEach(async () => { await reinicia(); for (const t of ["datos_espejo", "datos_avisos", "datos_apartadas"]) await m.datos.prepare(`delete from ${t}`).run(); await vacia(); await m.datos.prepare("update datos_areas set estado='base'").run(); for (const a of ["listas", "prueba"]) { await m.estado(a, "d1"); await cierra(a, true); } await m.datos.prepare("update datos_areas set turno=null,turno_hasta=0,restaurada=0").run(); });

test("a request with the key of another area is refused as in Postgres, and its own one sent twice is not", { timeout: 60_000 }, async () => {
  const e = entorno(X), quien = uid(61); await pg.exec(`insert into dir_place_actions(actor_id,action_id,input,result) values('${quien}','${uid(91_000)}','{"placeId":"p","action":"claim"}','{}')`);
  const r = await crea(e, quien, 91_000); assert.deepEqual([r.estado, r.c.code, r.c.message], [400, "22023", "Action id reused"]); assert.equal((await una("select count(*) n from datos_espejo")).n, 0);
  const a = await crea(e, quien, 91_001); await X.espejo.reflejaTodo(e); assert.deepEqual(await crea(e, quien, 91_001), a); assert.equal(a.estado, 200);
});
test("a row that Supabase will never take is put aside whole, and everybody else goes back", { timeout: 120_000 }, () => callado(async () => {
  const e = entorno(X), quien = uid(62), k = uid(91_010); await crea(e, quien, 91_010); await crea(e, ANA, 91_011);
  await pg.exec(`insert into dir_place_actions(actor_id,action_id,input,result) values('${quien}','${k}','{"placeId":"p"}','{"de":"otra"}')`);
  const r = await vuelve(e); assert.equal(r.at(-1).estado, "base", JSON.stringify(r)); assert.ok(await uno(`select 1 from ${L} where id='${uid(91_011)}'`)); assert.deepEqual((await uno(`select result from dir_place_actions where action_id='${k}'`)).result, { de: "otra" });
  const a = await una("select * from datos_apartadas"); assert.deepEqual([a.tabla, a.motivo, JSON.parse(a.fila).actor_id], ["dir_place_actions", "DATO3", quien]); assert.equal(JSON.parse(a.refs).length, 1); assert.equal((await X.espejo.apartadas(m.datos)).aparte, 1);
  // What it had encrypted stays until somebody deletes it, or its account goes.
  const [ref] = JSON.parse(a.refs); await m.contacto.prepare("update datos_sellados set at=0,vigente=0 where ref=?1").bind(ref).run(); await X.espejo.limpiaSellos(e); const hay = async () => (await m.contacto.prepare("select count(*) n from datos_sellados where ref=?1").bind(ref).all()).results[0].n; assert.equal(await hay(), 1);
  await m.claro("olvida", [quien]); assert.equal((await una("select count(*) n from datos_apartadas")).n, 0); await m.datos.prepare("update datos_sobras set at=0").run(); await X.espejo.limpiaSellos(e); assert.equal(await hay(), 0);
}));
test("Supabase down is not a reason to put a row aside", { timeout: 60_000 }, () => callado(async () => {
  await crea(entorno(X), ANA, 91_015); const caido = { ...entorno(X), fuente: { url: "http://x", llave: "x", fetcher: async () => new Response("{}", { status: 503 }) } };
  const r = await vuelve(caido, "listas", 9); assert.equal(r.at(-1).estado, "volviendo"); assert.equal((await una("select count(*) n from datos_apartadas")).n, 0); assert.equal((await una(`select count(*) n from ${D}`)).n, 1);
  assert.equal((await vuelve(entorno(X))).at(-1).estado, "base");
}));
test("going back sends again a row that is missing there, page by page", { timeout: 120_000 }, () => callado(async () => {
  const e = entorno(X), n = 130; for (let i = 0; i < n; i++) await crea(e, uid(500 + i), 92_000 + i); await X.espejo.reflejaTodo(e);
  await pg.exec(`set datos.espejo='1';delete from dir_saved_list_changes where list_id in('${uid(92_003)}','${uid(92_120)}');delete from dir_place_actions where action_id='${uid(92_100)}';set datos.espejo=''`);
  const r = await vuelve(e, "listas", 20); assert.equal(r.at(-1).estado, "base", JSON.stringify(r)); assert.equal(Number((await uno("select count(*) n from dir_saved_list_changes")).n), n); assert.equal(Number((await uno("select count(*) n from dir_place_actions")).n), n);
}));
test("a pass that comes late neither opens nor closes, and each minute what is here is closed there", { timeout: 60_000 }, () => callado(async (said) => {
  await cierra("listas", true, 9e12); await assert.rejects(cierra("listas", false, 9e12 - 1), (x) => x.code === "DATO4"); assert.equal((await uno(`select cerrada from datos_tablas where tabla='${L}'`)).cerrada, true); await pg.exec("delete from datos_viajes");
  const e = entorno(X); assert.deepEqual(await X.vigila(e), []); await cierra("listas", false); assert.deepEqual(await X.vigila(e), ["listas"]); await assert.rejects(pg.exec(`insert into ${L}(id,owner_id,name) values('${uid(1)}','${ANA}','x')`), (x) => x.code === "PT503"); assert.ok(said.some((s) => s.includes("abierta")));
}));
test("a restored D1 whose numbers went back goes on: nothing is lost in silence", { timeout: 60_000 }, async () => {
  const e = entorno(X); await crea(e, ANA, 91_020); await X.espejo.reflejaTodo(e); const top = Number((await uno("select max(v) v from datos_versiones where v<9e9")).v); await m.datos.prepare("update datos_numeros set n=0 where tabla='espejo'").run();
  await muta(e, ANA, { actionId: uid(91_021), action: "rename", listId: uid(91_020), name: "después", revision: 1 }); await X.espejo.reflejaTodo(e);
  assert.equal((await uno(`select name from ${L} where id='${uid(91_020)}'`)).name, "después"); assert.equal((await una("select count(*) n from datos_espejo")).n, 0); assert.ok((await una("select n from datos_numeros where tabla='espejo'")).n > 0 && top > 0);
});
test("deciding again asks Supabase again", { timeout: 60_000 }, () => callado(async () => {
  const id = uid(91_030), padre = X.tablaDe("zz_padre"), held = F.filas.moderation_holds; let choque = true, preguntas = 0; assert.equal((await pideA(X, conGente(), "POST", "zz_padre", { id, owner_id: ANA, cuota: 50 })).estado, 201);
  padre.antes = async (v, n, c) => { if ((await c.fuera.lee(`moderation_holds?select=target_id&target_id=eq.${ANA}&active=is.true`)).length) throw new Error("datos: held"); return n; };
  try {
    const e = conGente({ pregunta: () => { preguntas++; }, antes: async (k, s) => { if (choque && k === "batch" && s.includes("update datos_zz_padre")) { choque = false; held.push({ target_type: "x", target_id: ANA, active: true }); await m.datos.prepare("update datos_zz_padre set usados=usados+1 where id=?1").bind(id).run(); } } });
    assert.equal((await pideA(X, e, "PATCH", "zz_padre", { nombre: "tarde" }, { quien: de(ANA), consulta: `?id=eq.${id}` })).estado, 503); assert.equal(preguntas, 2); assert.equal((await una("select nombre from datos_zz_padre where id=?1", id)).nombre, null);
  } finally { delete padre.antes; if (!choque) held.pop(); }
  // The same with `sabe`: a public profile that is of somebody else since a moment ago.
  const p = F.filas.professionals.find((x) => !held.some((h) => h.target_id === x.id)), antes = p.profile_id; assert.equal((await pideA(X, conGente(), "POST", "zz_ficha", { id: 9101, professional_id: p.id })).estado, 201); choque = true;
  try {
    const e = conGente({ antes: async (k, s) => { if (choque && k === "batch" && s.includes("update datos_zz_ficha")) { choque = false; p.profile_id = uid(777); await m.datos.prepare("update datos_zz_ficha set client_id=?1 where id=9101").bind(LUIS).run(); } } });
    await pideA(X, e, "PATCH", "zz_ficha", { client_id: ANA }, { quien: de(antes), consulta: "?id=eq.9101" }); assert.equal(choque, false); assert.equal((await una("select client_id c from datos_zz_ficha where id=9101")).c, LUIS);
  } finally { p.profile_id = antes; }
}));
test("a public profile that was taken down is not of its owner for a policy", { timeout: 60_000 }, async () => {
  const p = F.filas.professionals.find((x) => F.filas.moderation_holds.some((h) => h.active && h.target_id === x.id)); const r = await pideA(X, conGente(), "POST", "zz_ficha", { id: 9110, professional_id: p.id }, { quien: de(p.profile_id) });
  assert.deepEqual([r.estado, r.c.code], [403, "42501"]); const x = { lee: async (q) => (q.startsWith("prof") ? [{ id: p.id }] : [{ target_id: p.id }]) }; assert.deepEqual([await X.misFichas(x, de(p.profile_id)), await X.todasMisFichas(x, de(p.profile_id))], [[], [p.id]]);
});
test("a rule says one thing, and one that looks at another table sees what that one shows", { timeout: 60_000 }, async () => {
  const e = conGente(), padre = X.tablaDe("zz_padre"), nota = X.tablaDe("zz_nota"), { lee } = padre, { lee: ln, escribe: en } = nota, ve = async (t) => { const r = await pideA(X, e, "GET", t, undefined, { quien: de(ANA), consulta: `?select=id&id=${t === "zz_padre" ? `in.(${uid(91_040)},${uid(91_041)})` : "eq.9140"}` }); return r.estado === 200 ? r.c.length : r.c.code; };
  for (const [n, o] of [[91_040, ANA], [91_041, LUIS]]) await pideA(X, e, "POST", "zz_padre", { id: uid(n), owner_id: o }); await pideA(X, e, "POST", "zz_nota", { id: 9140, padre_id: uid(91_041), owner_id: LUIS, texto: "z" });
  try {
    padre.lee = (q) => ({ owner_id: q.persona, $o: [{ estado: "abierto" }] }); assert.equal(await ve("zz_padre"), "DATOS1"); padre.lee = lee;
    const hay = (mas) => ({ $hay: { tabla: "zz_padre", une: { id: "padre_id" }, ...mas } }); nota.lee = () => hay({}); assert.equal(await ve("zz_nota"), 0); nota.lee = () => hay({ libre: true }); assert.equal(await ve("zz_nota"), 1);
    const mete = async (id) => (await pideA(X, e, "POST", "zz_nota", { id, padre_id: uid(91_041), owner_id: ANA, texto: "z" }, { quien: de(ANA) })).estado; nota.escribe = () => hay({}); assert.equal(await mete(9141), 403); nota.escribe = () => hay({ libre: true }); assert.equal(await mete(9142), 201);
    // Two that look at each other: Postgres refuses it too.
    padre.lee = () => ({ $hay: { tabla: "zz_padre", une: { id: "id" } } }); assert.equal(await ve("zz_padre"), "DATOS1");
  } finally { padre.lee = lee; nota.lee = ln; nota.escribe = en; }
});
test("dates that Postgres or the API do not take are refused", () => {
  for (const [v, code] of [["9999-12-31T23:59:59.9999999Z", "22008"], ["9999-12-31T23:59:59-01:00", "22008"], ["2026-01-01T00:00:00+99:99", "22009"], ["2026-01-01T00:00:00+16", "22009"], ["2026-01-01T00:00:00+05:60", "22009"]]) assert.throws(() => X.hora(v), (x) => x.code === code, v);
  assert.equal(X.hora("9999-12-31T23:59:59.999999Z"), "9999-12-31T23:59:59.999999+00:00"); assert.equal(X.hora("2026-01-01T00:00:00+15:59"), "2025-12-31T08:01:00+00:00");
});
test("what is saved is answered as saved although Supabase falls just then; and `_k` is not a name", { timeout: 60_000 }, () => callado(async () => {
  let n = 0; const p = F.filas.professionals[0], cae = conGente({ pregunta: () => { if (++n > 1) throw new Error("down"); } }), rep = { prefer: "return=representation" };
  const r = await pideA(X, cae, "POST", "zz_ficha", { id: 9120, professional_id: p.id }, { quien: SITIO, consulta: "?select=id,professionals(slug)", cabeceras: rep }); assert.deepEqual([r.estado, r.c], [201, [{ id: 9120, professionals: null }]]);
  const no = await pideA(X, conGente({ pregunta: () => { throw new Error("down"); } }), "POST", "zz_ficha", { id: 9121, professional_id: p.id }, { consulta: "?select=id,professionals(slug)", cabeceras: rep }); assert.equal(no.estado, 503); assert.equal((await una("select count(*) n from datos_zz_ficha where id=9121")).n, 0);
  assert.equal((await pideA(X, conGente(), "GET", "zz_ficha", undefined, { consulta: "?select=id,professionals(_k:slug)" })).c.code, "DATOS1");
}));
const T = ["dir_place_actions", "dir_saved_list_changes", "dir_saved_list_items", L], estado = async () => una("select estado,aviso,restaurada from datos_areas where area='listas'"), nombres = async () => (await pg.query(`select name from ${L} order by name`)).rows.map((r) => r.name);
/** D1 as it was: what `antes` answered. */
const foto = async () => Object.fromEntries(await Promise.all([...T.map((t) => `datos_${t}`), "datos_numeros"].map(async (t) => [t, await m.filas(`select * from ${t}`)])));
const restaura = async (f) => { for (const [t, rows] of Object.entries(f)) { await m.datos.prepare(`delete from ${t}`).run(); for (const r of rows) { const c = Object.keys(r); await m.datos.prepare(`insert into ${t}(${c}) values(${c.map((_, i) => `?${i + 1}`)})`).bind(...Object.values(r)).run(); } } await m.datos.prepare("delete from datos_espejo").run(); };
test("a D1 restored to an earlier moment does not go back: its rows come again from Supabase, with what came later", { timeout: 120_000 }, async () => {
  const said = await callado(async () => {
    let ms = Date.now(); const e = entorno(X, { ahora: () => ms }); await crea(e, ANA, 93_000); await X.espejo.reflejaTodo(e); const f = await foto();
    await muta(e, ANA, { actionId: uid(93_001), action: "rename", listId: uid(93_000), name: "nueva", revision: 1 }); await crea(e, LUIS, 93_002); await X.espejo.reflejaTodo(e); const top = Number((await uno("select max(v) v from datos_versiones")).v);
    // Nothing waits, and nobody wrote since: it is noticed the same.
    await restaura(f); const r = await vuelve(e, "listas", 3); assert.equal(r[0].estado, "d1"); const a = await estado(); assert.deepEqual([a.estado, a.restaurada], ["d1", 1]); assert.match(a.aviso, /restored/); assert.deepEqual(await nombres(), ["nueva", "x"]);
    // Its numbers are after the last one, so a new change is not taken for another.
    await crea(e, uid(63), 93_003); assert.ok((await una("select min(v) v from datos_espejo")).v > top); await X.espejo.reflejaTodo(e); assert.equal((await nombres()).length, 3); assert.equal((await vuelve(e, "listas", 2))[0].estado, "d1");
    // As the guide says.
    await m.datos.batch(["delete from datos_espejo", "delete from datos_areas where area='listas'", "insert into datos_areas(area,estado) values('listas','yendo')"].map((q) => m.datos.prepare(q)));
    for (let i = 0; i < 6 && (await estado()).estado !== "d1"; i++) { ms += 20_000; await X.viaja(e); } assert.deepEqual(await estado(), { estado: "d1", aviso: null, restaurada: 0 }); assert.equal((await una(`select name from ${D} where id=?1`, uid(93_000))).name, "nueva"); assert.equal((await una(`select count(*) n from ${D}`)).n, 3);
    ms += 20_000; assert.equal((await vuelve(e)).at(-1).estado, "base"); assert.deepEqual(await nombres(), ["nueva", "x", "x"]);
  }); assert.ok(said.some((s) => s.includes("restaurada") && s.includes("listas")));
});
test("a restored D1 where somebody writes first never gives a number twice", { timeout: 60_000 }, () => callado(async () => {
  const e = entorno(X); await crea(e, ANA, 93_010); await X.espejo.reflejaTodo(e); const f = await foto(); await crea(e, LUIS, 93_011); await crea(e, uid(64), 93_012); await X.espejo.reflejaTodo(e); const top = Number((await uno("select max(v) v from datos_versiones")).v);
  await restaura(f); await muta(e, ANA, { actionId: uid(93_013), action: "rename", listId: uid(93_010), name: "tarde", revision: 1 }); assert.equal(await X.espejo.reflejaTodo(e), true); assert.equal((await uno(`select name from ${L} where id='${uid(93_010)}'`)).name, "tarde"); assert.equal((await estado()).restaurada, 1);
  assert.equal(Number((await uno(`select count(*) n from datos_versiones where v>${top}`)).n) > 0, true); assert.equal((await una("select count(*) n from datos_espejo")).n, 0);
}));
test("another change that arrives first is not a restored base", { timeout: 60_000 }, () => callado(async () => {
  const e = entorno(X); await crea(e, ANA, 93_020); let una_ = true; const lento = entorno(X, { sale: async (q) => { if (una_ && q.url.includes("datos_espejo")) { una_ = false; await crea(e, LUIS, 93_021); await X.espejo.reflejaTodo(e); } } });
  assert.equal(await X.espejo.reflejaTodo(lento), true); assert.equal((await estado()).restaurada, 0); assert.equal((await nombres()).length, 2); assert.equal((await vuelve(e)).at(-1).estado, "base");
}));
test("what Supabase refuses always, whatever its code, is put aside and said; what passes by itself is waited for", { timeout: 120_000 }, () => callado(async () => {
  const pone = (code) => pg.exec(`alter table dir_saved_list_changes drop constraint if exists nn;create or replace function nv(text) returns boolean language plpgsql as $$begin if $1='create' then raise exception 'x' using errcode='${code}';end if;return true;end$$;alter table dir_saved_list_changes add constraint nn check(nv(action)) not valid`), quita = () => pg.exec("alter table dir_saved_list_changes drop constraint if exists nn");
  try {
    for (const [i, code] of ["54000", "54001", "P0001"].entries()) {
      await vacia(); await m.estado("listas", "d1"); const e = entorno(X); await crea(e, ANA, 93_030 + i); await pone(code); const r = await vuelve(e, "listas", 8); assert.equal(r.at(-1).estado, "base", `${code} ${JSON.stringify(r)}`);
      const a = await estado(); assert.match(a.aviso, /1 rows were put aside/); assert.equal((await una("select motivo from datos_apartadas")).motivo, code); await m.datos.prepare("delete from datos_apartadas").run(); await quita(); await cierra("listas", true);
    }
    for (const code of ["55P03", "40001", "53200", "42703"]) { await vacia(); await m.estado("listas", "d1"); await m.datos.prepare("delete from datos_espejo").run(); const e = entorno(X); await crea(e, ANA, 93_040); await pone(code); assert.equal((await vuelve(e, "listas", 8)).at(-1).estado, "volviendo", code); assert.equal((await una("select count(*) n from datos_apartadas")).n, 0); await quita(); await m.estado("listas", "d1"); }
  } finally { await quita(); }
}));
test("a receipt whose key is of another area does not stop its account from being deleted", { timeout: 60_000 }, () => callado(async () => {
  const e = entorno(X), quien = uid(65), k = uid(93_050), R = X.tablaDe("dir_place_actions"); await crea(e, quien, 93_050); await pg.exec(`insert into dir_place_actions(actor_id,action_id,input,result) values('${quien}','${k}','{"placeId":"p"}','{"de":"otra"}')`); await X.espejo.refleja(e);
  await m.datos.prepare("update datos_espejo set de=?1").bind(quien).run(); await m.claro("olvida", [quien]); assert.equal((await una(`select count(*) n from ${R.en} where actor_id=?1`, quien)).n, 0); assert.equal((await una("select count(*) n from datos_espejo")).n, 0); assert.deepEqual((await uno(`select result from dir_place_actions where action_id='${k}'`)).result, { de: "otra" });
  // One of this area that Supabase has and does not let change is waited for: it still says who it was.
  await crea(e, quien, 93_051); await X.espejo.reflejaTodo(e); await m.datos.prepare("insert into datos_espejo(tabla,clave,v,at,de) select ?1,json_object('id',id),(select n+1 from datos_numeros where tabla='espejo'),0,?2 from datos_dir_saved_lists where owner_id=?2 and status='active'").bind(L, quien).run(); await m.datos.prepare("update datos_numeros set n=n+1 where tabla='espejo'").run();
  await pg.exec(`alter table ${L} add constraint nn check(owner_id<>'${quien}') not valid`); try { await assert.rejects(m.claro("olvida", [quien]), /does not have the last/); } finally { await pg.exec(`alter table ${L} drop constraint nn`); }
}));
test("a row that was put aside in another trip and is different in this one is sent again", { timeout: 60_000 }, () => callado(async () => {
  const e = entorno(X); await crea(e, ANA, 93_060); await X.espejo.reflejaTodo(e); await m.datos.prepare("insert into datos_apartadas(tabla,clave,fila,motivo,at) values(?1,?2,'{}','23514',0)").bind(L, JSON.stringify({ id: uid(93_060) })).run();
  await pg.exec(`set datos.espejo='1';update ${L} set name='otra' where id='${uid(93_060)}';set datos.espejo=''`); assert.equal((await vuelve(e)).at(-1).estado, "base"); assert.deepEqual(await nombres(), ["x"]); assert.match((await estado()).aviso, /1 rows were put aside/);
}));
