import { deArea, FUERA, LUGARES, PERSONAS, NOMBRES_DE_AREAS, VERTICALES } from "./_llamadas.mjs";
/** Rows of the tables that the areas only look at: the places, and what each area adds in AJENAS ({table: rows}). */
export async function ajenas() { const out = { dir_verticals: [...VERTICALES], dir_places: [...LUGARES], ...structuredClone(PERSONAS) }; for (const a of NOMBRES_DE_AREAS) for (const [t, rows] of Object.entries((await deArea(a)).AJENAS ?? {})) (out[t] ??= []).push(...rows); return out; }
/** Those rows as the copy of every minute leaves them, and every area saved in D1. */
export async function siembra(m) {
  const fuera = [...FUERA]; for (const a of NOMBRES_DE_AREAS) fuera.push(...(await deArea(a)).FUERA ?? []);
  for (const [table, rows] of Object.entries(await ajenas())) if (!fuera.includes(table)) { const hay = new Set((await m.filas(`select name from pragma_table_info('${table}')`)).map((c) => c.name)); for (const r of rows) { const o = { _k: r.id, _h: "x", _at: 1, _seen: 1, ...Object.fromEntries(Object.entries(r).filter(([k]) => hay.has(k)).map(([k, v]) => [k, typeof v === "boolean" ? +v : v && typeof v === "object" ? JSON.stringify(v) : v])) }, k = Object.keys(o); await m.datos.prepare(`insert into ${table}(${k}) values(${k.map((_, i) => `?${i + 1}`)})`).bind(...Object.values(o)).run(); } }
  for (const p of (await ajenas()).dir_places) await m.datos.prepare("insert into dir_place_details(_k,_h,_at,_seen,id,attributes) values(?1,'x',1,1,?1,?2)").bind(p.id, JSON.stringify(p.attributes)).run();
  await m.fresca(); await m.datos.prepare("update datos_areas set estado='d1',desde=0,paso=null").run();
}
/** The functions of Supabase that the engine asks (`antes` of a function): FUNCIONES of each area, {name: (args, rows of the seeds) => answer}. */
export async function funciones() { const out = {}; for (const a of NOMBRES_DE_AREAS) Object.assign(out, (await deArea(a)).FUNCIONES ?? {}); return out; }
