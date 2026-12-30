// The three risks of docs/infra/puerta-de-datos.md, tried on any side: `sitio` is supabase-js with the service key, of Postgres or of the engine. Not a test.
import assert from "node:assert/strict";
import { uid } from "./_motor.mjs";
import { ANA } from "./_llamadas.mjs";

/** The same numbers each time. */
export const dado = (seed) => () => { seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31; return seed / 2 ** 31; };
/** Two or more people at once over the same quota: how each round ended. Nobody goes over it, and what was given is what is written. */
export async function cupos(sitio, rondas, { seed = 7 } = {}) {
  const r = dado(seed), out = [];
  for (let i = 0; i < rondas; i++) {
    const id = uid(10_000 + i), cuota = 1 + Math.floor(r() * 5), gente = 2 + Math.floor(r() * 6), de = i % 2 ? () => 1 : () => 1 + Math.floor(r() * 3), pide = Array.from({ length: gente }, de);
    const made = await sitio.from("zz_padre").insert({ id, owner_id: ANA, cuota }); assert.equal(made.error, null);
    const all = await Promise.all(pide.map((n, k) => sitio.rpc("zz_toma", { p_id: id, p_n: n, p_quien: `${i}-${k}` }))), got = pide.filter((_, k) => !all[k].error);
    for (const a of all) if (a.error) assert.deepEqual([a.error.code, a.error.hint], ["54000", "zz_full"]);
    const { data } = await sitio.from("zz_padre").select("usados,zz_hija(texto,orden)").eq("id", id).single(), sum = got.reduce((x, y) => x + y, 0);
    assert.equal(data.usados, sum, `round ${i}: ${data.usados} written and ${sum} given`); assert.ok(sum <= cuota, `round ${i}: ${sum} of ${cuota}`); assert.equal(data.zz_hija.length, got.length); assert.equal(new Set(data.zz_hija.map((h) => h.orden)).size, got.length);
    // One at a time the order does not matter: exactly as many as fit.
    if (i % 2) assert.equal(got.length, Math.min(gente, cuota)); out.push(i % 2 ? [cuota, gente, got.length] : [cuota, gente]);
  }
  return out;
}
/** The 50 lists of a person: with 47, eight at once are three more. The function of the site, with its advisory lock. */
export async function listas(sitio, rondas) {
  const out = [];
  for (let i = 0; i < rondas; i++) {
    const quien = uid(20_000 + i), hace = "2026-01-01T00:00:00+00:00", lista = (n) => uid((30_000 + i) * 1000 + n);
    assert.equal((await sitio.from("dir_saved_lists").insert(Array.from({ length: 47 }, (_, n) => ({ id: lista(n), owner_id: quien, name: `L${n}`, created_at: hace })))).error, null);
    const all = await Promise.all(Array.from({ length: 8 }, (_, n) => sitio.rpc("dir_saved_list_mutate", { p_actor: quien, p_input: { actionId: lista(500 + n), action: "create", listId: lista(100 + n), name: "x" } })));
    // The same change twice at once, and two different ones with the same revision: only one of each.
    const [a, b] = await Promise.all([1, 2].map((n) => sitio.rpc("dir_saved_list_mutate", { p_actor: quien, p_input: { actionId: lista(600 + n), action: "rename", listId: lista(0), name: `n${n}`, revision: 1 } })));
    const same = await Promise.all([1, 2].map(() => sitio.rpc("dir_saved_list_mutate", { p_actor: quien, p_input: { actionId: lista(700), action: "rename", listId: lista(1), name: "doble", revision: 1 } })));
    const { count } = await sitio.from("dir_saved_lists").select("id", { count: "exact", head: true }).eq("owner_id", quien).eq("status", "active");
    out.push([all.filter((x) => !x.error).length, count, [a, b].map((x) => x.error?.code ?? "sí").sort(), same.map((x) => x.error?.code ?? x.data.revision).sort()]);
  }
  return out;
}
/** A change of something encrypted, cut in each one of its operations, before and after it. */
export async function cortes(m, pide) {
  const id = uid(40_000), quien = { rol: "service_role", persona: null }, viejo = { nombre: "viejo", correo: "viejo@correo.test", codigo: "1".repeat(32) }, nuevo = { nombre: "nuevo", correo: "nuevo@correo.test", codigo: "2".repeat(32) }, out = { cortes: 0, nada: 0, todo: 0 };
  const req = (metodo, consulta, cuerpo) => ["pide", [{ metodo, ruta: "zz_padre", consulta, cabeceras: {}, cuerpo: cuerpo && JSON.stringify(cuerpo) }, quien]];
  const ve = async () => (await pide.from("zz_padre").select("nombre,correo,codigo").eq("id", id)).data, minuto = (ms) => m.claro("minuto", [], { ms, corte: null });
  for (const [que, antes, llamada, espera] of [
    ["mete", null, req("POST", "", { id, owner_id: ANA, ...nuevo }), [[], [nuevo]]],
    ["cambia", viejo, req("PATCH", `?id=eq.${id}`, nuevo), [[viejo], [nuevo]]],
    ["borra", viejo, req("DELETE", `?id=eq.${id}`), [[viejo], []]],
  ]) for (const despues of [false, true]) for (let en = 1; ; en++) {
    await m.llama("minuto", [], { ms: 0, corte: null }); await pide.from("zz_padre").delete().eq("id", id); if (antes) assert.equal((await pide.from("zz_padre").insert({ id, owner_id: ANA, ...antes })).error, null);
    const r = await m.llama(...llamada, { corte: { en, despues } }); if (r.ops < en) break;
    out.cortes++; await m.llama(null, [], { corte: null }); const now = await ve(), k = espera.findIndex((e) => JSON.stringify(e) === JSON.stringify(now));
    assert.notEqual(k, -1, `${que}, cut in ${en} (${despues ? "after" : "before"}): ${JSON.stringify(now)}`); out[k ? "todo" : "nada"]++;
    // Two minutes later nothing is left that no row names, and what is named opens.
    await minuto(130_000); await minuto(260_000); assert.deepEqual(await ve(), now);
    const [{ n }] = await m.filas("select count(correo)+count(codigo) n from datos_zz_padre"), { results: [s] } = await m.contacto.prepare("select count(*) n from datos_sellados where tabla='zz_padre'").all();
    assert.equal(s.n, n, `${que}, cut in ${en}: ${s.n} encrypted and ${n} named`);
  }
  await m.llama(null, [], { ms: 0, corte: null }); return out;
}
