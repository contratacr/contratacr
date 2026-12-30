import { LUGARES, VERTICALES } from "./_llamadas.mjs";
/** The places, as the copy of every minute leaves them, and both areas saved in D1. */
export async function siembra(m) {
  const put = async (table, rows) => { for (const r of rows) { const o = { _k: r.id, _h: "x", _at: 1, _seen: 1, ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "boolean" ? +v : v])) }, k = Object.keys(o); await m.datos.prepare(`insert into ${table}(${k}) values(${k.map((_, i) => `?${i + 1}`)})`).bind(...Object.values(o)).run(); } };
  await put("dir_verticals", VERTICALES); await put("dir_places", LUGARES); await m.fresca(); for (const a of ["listas", "prueba"]) await m.estado(a, "d1");
}
