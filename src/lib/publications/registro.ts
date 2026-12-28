import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { inicioDelDiaCR, type Asunto } from "./ronda-reglas";

// What the round did (937): it is what makes each thing happen once.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = SupabaseClient<any, any, any>;
export type Hecho = { rule: string; action: string; ref_id: string; episode: string; person_id: string; via: string; at: string };
const TABLA = "publication_round_log", COLUMNAS = "rule,action,ref_id,episode,person_id,via,at";

/** `ids` in pieces that fit in an address. */
export function enPartes<T>(ids: readonly T[], cuantos = 100): T[][] {
  const unicos = [...new Set(ids)], partes: T[][] = [];
  for (let i = 0; i < unicos.length; i += cuantos) partes.push(unicos.slice(i, i + cuantos));
  return partes;
}

/** Every row of a query: PostgREST gives a thousand at a time. `tope`: enough is enough, for something that is looked at three times a day. */
export async function todas<T>(pagina: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>, tope = 5_000): Promise<T[]> {
  const filas: T[] = [];
  while (filas.length < tope) {
    const { data, error } = await pagina(filas.length, filas.length + 999);
    if (error) throw error;
    filas.push(...((data ?? []) as T[]));
    if (((data ?? []) as T[]).length < 1000) break;
  }
  return filas;
}

const clave = (h: { action: string; ref: string; episodio: string; persona: string }) => [h.action, h.ref, h.episodio, h.persona].join("|");

/** What was already done of a rule about these publications. */
export async function hechos(db: Db, rule: string, refs: readonly string[], actions?: readonly string[]): Promise<Hecho[]> {
  const partes = await Promise.all(enPartes(refs).map((ids) => todas<Hecho>((a, b) => {
    const q = db.from(TABLA).select(COLUMNAS).eq("rule", rule).in("ref_id", ids);
    return (actions ? q.in("action", [...actions]) : q).order("at").range(a, b);
  })));
  return partes.flat();
}

/** Only what nobody did before. */
export async function pendientes(db: Db, asuntos: readonly Asunto[]): Promise<Asunto[]> {
  const listas = await Promise.all([...new Set(asuntos.map((a) => a.rule))].map(async (rule) => {
    const suyos = asuntos.filter((a) => a.rule === rule), ya = new Set((await hechos(db, rule, suyos.map((a) => a.ref))).map((h) => clave({ action: h.action, ref: h.ref_id, episodio: h.episode, persona: h.person_id })));
    return suyos.filter((a) => !ya.has(clave(a)));
  }));
  return listas.flat();
}

/** Whoever already had an e-mail of the round today. */
export async function conCorreoHoy(db: Db, ahora: number): Promise<Set<string>> {
  const filas = await todas<{ person_id: string }>((a, b) => db.from(TABLA).select("person_id").eq("via", "correo").gte("at", new Date(inicioDelDiaCR(ahora)).toISOString()).order("at").range(a, b));
  return new Set(filas.map((f) => f.person_id));
}

const fila = (a: Pick<Asunto, "rule" | "action" | "ref" | "episodio" | "persona">, ahora: number, via: string) =>
  ({ rule: a.rule, action: a.action, ref_id: a.ref, episode: a.episodio, person_id: a.persona, via, at: new Date(ahora).toISOString() });

/** Takes these things before doing them. What comes back is only what this call took: with two rounds at once, each thing is of one. */
export async function tomar<T extends Pick<Asunto, "rule" | "action" | "ref" | "episodio" | "persona">>(db: Db, asuntos: readonly T[], ahora: number, via = "ninguno"): Promise<T[]> {
  if (!asuntos.length) return [];
  const { data, error } = await db.from(TABLA).upsert(asuntos.map((a) => fila(a, ahora, via)), { onConflict: "rule,action,ref_id,episode,person_id", ignoreDuplicates: true }).select("action,ref_id,episode,person_id");
  if (error) throw error;
  const mias = new Set(((data ?? []) as Hecho[]).map((h) => clave({ action: h.action, ref: h.ref_id, episodio: h.episode, persona: h.person_id })));
  return asuntos.filter((a) => mias.has(clave(a)));
}

async function deCada(asuntos: readonly Asunto[], hacer: (a: Asunto) => PromiseLike<{ error: { message: string } | null }>) {
  for (const a of asuntos) { const { error } = await hacer(a); if (error) throw error; }
}
/** How they were told. */
export const anotarVia = (db: Db, asuntos: readonly Asunto[], via: "correo" | "aviso") =>
  deCada(asuntos, (a) => db.from(TABLA).update({ via }).eq("rule", a.rule).eq("action", a.action).eq("ref_id", a.ref).eq("episode", a.episodio).eq("person_id", a.persona));
/** It could not be done: the next round tries again. */
export const soltar = (db: Db, asuntos: readonly Pick<Asunto, "rule" | "action" | "ref" | "episodio" | "persona">[]) =>
  deCada(asuntos as Asunto[], (a) => db.from(TABLA).delete().eq("rule", a.rule).eq("action", a.action).eq("ref_id", a.ref).eq("episode", a.episodio).eq("person_id", a.persona));
