import { deArea, LUGARES, NOMBRES_DE_AREAS, VERTICALES } from "./_llamadas.mjs";
/** Rows of the tables that the areas only look at: the places, and what each area adds in AJENAS ({table: rows}); the same one in two areas is one. */
export async function ajenas() { const out = { dir_verticals: [...VERTICALES], dir_places: [...LUGARES] }; for (const a of NOMBRES_DE_AREAS) for (const [t, rows] of Object.entries((await deArea(a)).AJENAS ?? {})) (out[t] ??= []).push(...rows.filter((r) => !r.id || !out[t]?.some((x) => x.id === r.id))); return out; }
/** Those rows in D1: in the table of its area, whole; as the copy of every minute leaves them, and every area saved in D1. */
export async function siembra(m) {
  const has = new Set((await m.filas("select name from sqlite_master where type='table'")).map((r) => r.name));
  // What D1 does not have yet (a profile that a foreign key asks for) is only in Postgres.
  for (const [table, rows] of Object.entries(await ajenas())) for (const r of rows) { const own = has.has(`datos_${table}`); if (!own && !has.has(table)) continue; const o = { ...(own ? {} : { _k: r.id, _h: "x", _at: 1, _seen: 1 }), ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "boolean" ? +v : v && typeof v === "object" ? JSON.stringify(v) : v])) }, k = Object.keys(o); await m.datos.prepare(`insert into ${own ? `datos_${table}` : table}(${k}) values(${k.map((_, i) => `?${i + 1}`)})`).bind(...Object.values(o)).run(); }
  await m.fresca(); await m.datos.prepare("update datos_areas set estado='d1',desde=0,paso=null").run();
}
