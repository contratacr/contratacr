import { deArea, FUERA, LUGARES, PERSONAS, NOMBRES_DE_AREAS, VERTICALES } from "./_llamadas.mjs";
/** The rules of who manages a place are checked now that `negocios` has the table: an owner comes from a claim, and a revoked one says when and why. The areas that only look say neither. */
const entera = (r) => ({ ...r, ...(r.role === "owner" && !r.claim_id ? { claim_id: "00000000-0000-4000-8000-000000000999" } : {}), ...(r.status === "revoked" && !r.revoked_at ? { revoked_at: "2026-01-02T03:04:05+00:00", revoke_reason: "staff" } : {}) });
/** Rows of the tables that the areas only look at: the places, and what each area adds in AJENAS ({table: rows}); the same row in two areas is one. */
export async function ajenas() { const out = { dir_verticals: [...VERTICALES], dir_places: [...LUGARES], ...structuredClone(PERSONAS) }; for (const a of NOMBRES_DE_AREAS) for (const [t, rows] of Object.entries((await deArea(a)).AJENAS ?? {})) (out[t] ??= []).push(...rows.filter((r) => !r.id || !out[t]?.some((x) => x.id === r.id))); if (out.dir_place_managers) out.dir_place_managers = out.dir_place_managers.map(entera); return out; }
/** Those rows as the copy of every minute leaves them, and every area saved in D1. */
export async function siembra(m) {
  const has = new Set((await m.filas("select name from sqlite_master where type='table'")).map((r) => r.name));
  // In the table of its area, whole, when D1 has it, and in the copy that the other areas read by hand. What is only there for a foreign key of Postgres (FUERA of the area) is not in D1.
  const fuera = new Set(FUERA); for (const a of NOMBRES_DE_AREAS) for (const t of (await deArea(a)).FUERA ?? []) fuera.add(t);
  for (const [table, rows] of Object.entries(await ajenas())) for (const own of [has.has(`datos_${table}`) && "own", has.has(table) && !fuera.has(table) && "copy"].filter(Boolean).map((x) => x === "own")) { const hay = new Set((await m.filas(`select name from pragma_table_info('${own ? `datos_${table}` : table}')`)).map((c) => c.name)); for (const r of rows) { const o = { ...(own ? {} : { _k: r.id, _h: "x", _at: 1, _seen: 1 }), ...Object.fromEntries(Object.entries(r).filter(([k]) => own || hay.has(k)).map(([k, v]) => [k, typeof v === "boolean" ? +v : v && typeof v === "object" ? JSON.stringify(v) : v])) }, k = Object.keys(o); await m.datos.prepare(`insert into ${own ? `datos_${table}` : table}(${k}) values(${k.map((_, i) => `?${i + 1}`)})`).bind(...Object.values(o)).run(); } }
  for (const p of (await ajenas()).dir_places) await m.datos.prepare("insert into dir_place_details(_k,_h,_at,_seen,id,attributes) values(?1,'x',1,1,?1,?2)").bind(p.id, JSON.stringify(p.attributes)).run();
  await m.fresca(); await m.datos.prepare("update datos_areas set estado='d1',desde=0,paso=null").run();
}
/** The functions of Supabase that the engine asks (`antes` of a function): FUNCIONES of each area, {name: (args, rows of the seeds) => answer}. */
export async function funciones() { const out = {}; for (const a of NOMBRES_DE_AREAS) Object.assign(out, (await deArea(a)).FUNCIONES ?? {}); return out; }
