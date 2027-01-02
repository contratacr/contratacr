import { deArea, FUERA, LUGARES, PERSONAS, NOMBRES_DE_AREAS, VERTICALES } from "./_llamadas.mjs";
import { CLAVES, modulo } from "./_motor.mjs";
/** The rules of who manages a place are checked now that `negocios` has the table: an owner comes from a claim, and a revoked one says when and why. The areas that only look say neither. */
const entera = (r) => ({ ...r, ...(r.role === "owner" && !r.claim_id ? { claim_id: "00000000-0000-4000-8000-000000000999" } : {}), ...(r.status === "revoked" && !r.revoked_at ? { revoked_at: "2026-01-02T03:04:05+00:00", revoke_reason: "staff" } : {}) });
/** Rows of the tables that the areas only look at: the places, and what each area adds in AJENAS ({table: rows}); the same row in two areas is one. */
export async function ajenas() { const out = { dir_verticals: [...VERTICALES], dir_places: [...LUGARES], ...structuredClone(PERSONAS) }; for (const a of NOMBRES_DE_AREAS) for (const [t, rows] of Object.entries((await deArea(a)).AJENAS ?? {})) (out[t] ??= []).push(...rows.filter((r) => !r.id || !out[t]?.some((x) => x.id === r.id))); if (out.dir_place_managers) out.dir_place_managers = out.dir_place_managers.map(entera); return out; }
/** A table of the whole directory whose part an area keeps under its own name. */
const PARTE = { dir_field_provenance: "dir_field_provenance_negocios" };
/** A row as the table of its area keeps it: what goes encrypted, sealed in the other base. */
async function sellador(m) {
  const { REGISTRO, claveDe, guardaSellos, leeClaves } = await modulo("export {REGISTRO} from './src/lib/datos/registro';export {claveDe} from './src/lib/datos/decidir';export {guardaSellos} from './src/lib/datos/sellos';export {keysOf as leeClaves} from './src/lib/contact/seal'");
  const tablas = new Map(REGISTRO.flatMap((a) => a.tablas).map((t) => [t.nombre, t]));
  return async (nombre, fila) => {
    const t = tablas.get(nombre);
    // What Postgres computes by itself, the engine computes when it writes.
    if (t?.generadas) { fila = { ...fila }; for (const [k, g] of Object.entries(t.generadas)) fila[k] = g(fila); }
    const hay = (t?.selladas ?? []).filter((c) => fila[c] != null); if (!hay.length) return fila;
    const nuevas = hay.map((c) => ({ ref: crypto.randomUUID(), tabla: nombre, columna: c, fila: claveDe(t, fila), tipo: t.columnas[c].tipo, valor: fila[c] }));
    await guardaSellos({ db: m.contacto, claves: leeClaves(CLAVES) }, nuevas, 1);
    return { ...fila, ...Object.fromEntries(nuevas.map((n) => [n.columna, n.ref])) };
  };
}
/** Those rows as the copy of every minute leaves them, and every area saved in D1. */
/** Tables of an area that is not registered yet (resenas_pro, 0114): they are in D1, but their truth is still in Supabase, as FUERA says. */
const SIN_REGISTRAR = ["reviews", "review_photos", "review_helpful_votes"];
export async function siembra(m) {
  const has = new Set((await m.filas("select name from sqlite_master where type='table'")).map((r) => r.name));
  // In the table of its area, whole, when D1 has it, and in the copy that the other areas read by hand. What is only there for a foreign key of Postgres (FUERA of the area) is not in D1.
  const fuera = new Set(FUERA); for (const a of NOMBRES_DE_AREAS) for (const t of (await deArea(a)).FUERA ?? []) fuera.add(t);
  const selladas = await sellador(m);
  for (const [table, rows] of Object.entries(await ajenas())) for (const own of [has.has(`datos_${PARTE[table] ?? table}`) && !SIN_REGISTRAR.includes(table) && "own", has.has(table) && !fuera.has(table) && "copy"].filter(Boolean).map((x) => x === "own")) { const hay = new Set((await m.filas(`select name from pragma_table_info('${own ? `datos_${PARTE[table] ?? table}` : table}')`)).map((c) => c.name)); for (const fila of rows) { const r = own ? await selladas(table, fila) : fila, o = { ...(own ? {} : { _k: r.id, _h: "x", _at: 1, _seen: 1 }), ...Object.fromEntries(Object.entries(r).filter(([k]) => own || hay.has(k)).map(([k, v]) => [k, typeof v === "boolean" ? +v : v && typeof v === "object" ? JSON.stringify(v) : v])) }, k = Object.keys(o); await m.datos.prepare(`insert into ${own ? `datos_${PARTE[table] ?? table}` : table}(${k}) values(${k.map((_, i) => `?${i + 1}`)})`).bind(...Object.values(o)).run(); } }
  for (const p of (await ajenas()).dir_places) await m.datos.prepare("insert into dir_place_details(_k,_h,_at,_seen,id,attributes) values(?1,'x',1,1,?1,?2)").bind(p.id, JSON.stringify(p.attributes)).run();
  await m.fresca(); await m.datos.prepare("update datos_areas set estado='d1',desde=0,paso=null").run();
}
/** The functions of Supabase that the engine asks (`antes` of a function): FUNCIONES of each area, {name: (args, rows of the seeds) => answer}. */
export async function funciones() { const out = {}; for (const a of NOMBRES_DE_AREAS) Object.assign(out, (await deArea(a)).FUNCIONES ?? {}); return out; }
