import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { areaRead } from "@/lib/data-d1";
import { despuesDeResponder } from "@/lib/after-response";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { conversacionConLoQueEspera } from "./buzon";
import type { EsperaEnLista, ObjetoDeConversacion } from "./objeto-reglas";

// The list of Mensajes and the unread number with what waits in the objects of the conversations (docs/infra/mensajes-do.md, section 22). Off unless MENSAJES_DO_WRITE is 1, the
// copy of the chat is on (so the route has already looked at the second factor) and `list` says so in D1 (0062). With nothing waiting it costs one reading of D1, and nothing in Supabase.
//  · Asked BEFORE the conversations: what reaches Supabase meanwhile is in one of the two places.
//  · Whoever wrote a message sees it in their list; the other person, when Supabase has it. What takes something away (a deletion, a block) counts for the two.
//  · Any doubt (D1 or an object that does not answer) leaves the list as Supabase gives it.
// The person is always the one of the session: D1 says which conversations are theirs, and each object checks it again.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;
type Consulta = { bind(...v: unknown[]): Consulta; all<T>(): Promise<{ results: T[] }> };
type D1 = { prepare(sql: string): Consulta; batch(list: Consulta[]): Promise<unknown> };
type Enlace = { idFromName(name: string): unknown; get(id: unknown): ObjetoDeConversacion };
type Fila = { id?: string; client_id?: string | null; status?: string | null; last_message?: string | null; last_message_at?: string | null; client_unread_count?: number | null; professional_unread_count?: number | null };
export type EnEsperaEnLista = { modo: "on" | "compare"; de: Map<string, EsperaEnLista> };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, D1_MS = 500, OBJETO_MS = 800, OTRA_MIRADA_MS = 2_000, LISTA = 50;
/** From the ones that wait, which are almost always none, to whose they are. */
const ESPERAN = `select b.conversation_id id,s.v modo from message_object_state s cross join message_outbox b cross join message_objects o
  where s.k='list' and s.v in('on',?2) and b.waits=1 and o.conversation_id=b.conversation_id and (o.client_id=?1 or o.professional_profile_id=?1) limit ${LISTA}`;
const motivo = (error: unknown) => (error instanceof Error ? error.message.slice(0, 160) : "failed");

async function entorno(): Promise<{ MENSAJES?: Enlace; DATOS_D1?: D1 }> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    return getCloudflareContext().env as { MENSAJES?: Enlace; DATOS_D1?: D1 };
  } catch { return {}; /* no Worker */ }
}

/** What waits in the conversations of this person, or null: nothing, or nobody knows. `comparar`: also when it is only to be compared. */
export async function esperaEnLista(persona: string, comparar = false): Promise<EnEsperaEnLista | null> {
  if (process.env.MENSAJES_DO_WRITE !== "1" || !areaRead("chat") || !UUID.test(persona)) return null;
  const { MENSAJES, DATOS_D1: d1 } = await entorno();
  if (!MENSAJES || !d1) return null;
  try {
    const { results } = await withPromiseTimeout(d1.prepare(ESPERAN).bind(persona, comparar ? "compare" : "on").all<{ id: string; modo: "on" | "compare" }>(), D1_MS, "list note timeout");
    if (!results.length) return null;
    const de = new Map<string, EsperaEnLista>();
    await Promise.all(results.map(async ({ id }) => {
      const suyo = await withPromiseTimeout(MENSAJES.get(MENSAJES.idFromName(id)).paraLista({ conversacion: id, persona }), OBJETO_MS, "list timeout").catch((error) => { console.warn("[mensajes-do] not in the list", motivo(error)); return null; });
      if (suyo && (suyo.mio || suyo.cambios.length)) de.set(id, suyo);
    }));
    return de.size ? { modo: results[0]!.modo, de } : null;
  } catch (error) {
    if (!/no such table/i.test(motivo(error))) console.warn("[mensajes-do] list not read", motivo(error));
    return null;
  }
}

const hora = (x: unknown) => Date.parse(String(x ?? "")) || 0;
/** The row as this person has to see it already, also blocked; null: they removed it. */
function comoSeVe<T extends Fila>(fila: T, { mio, cambios }: EsperaEnLista, persona: string): T | null {
  const c = conversacionConLoQueEspera(fila, { mios: mio ? [{ envio: "espera", created_at: mio.creado }] : [], cambios }, persona);
  if (!c) return null;
  const sale: Fila = { ...c }, mia = c.client_id === persona ? "client_unread_count" as const : "professional_unread_count" as const;
  for (const x of cambios) {
    // Only the last message is in the list.
    if ((x.tipo === "editar" || x.tipo === "eliminar") && x.de && hora(x.de) === hora(c.last_message_at)) sale.last_message = x.texto || "Archivo adjunto";
    const antes = Number(sale[mia] ?? 0);
    if (x.tipo === "eliminar" && x.persona !== persona && !x.leida) sale[mia] = Math.max(0, antes - 1);
    else if (x.tipo === "leido" && hora(c.last_message_at) <= hora(x.hasta)) sale[mia] = 0;
    else if (x.tipo === "marcar") sale[mia] = x.leido ? 0 : 1;
  }
  // One that Supabase already has, and what came after it, is in the row.
  if (mio && hora(mio.creado) > hora(c.last_message_at)) Object.assign(sale, { last_message: mio.texto || "Archivo adjunto", last_message_at: mio.creado, last_sender_id: persona });
  return sale as T;
}

/** The conversations of a list, open or archived, or of the unread number, in their order. */
export function listaConLoQueEspera<T extends Fila>(filas: T[], espera: EnEsperaEnLista | null, persona: string): T[] {
  if (espera?.modo !== "on" || !filas.some((c) => espera.de.has(String(c.id)))) return filas;
  const todas = filas.flatMap((c) => { const suyo = espera.de.get(String(c.id)), x = suyo ? comoSeVe(c, suyo, persona) : c; return x && x.status !== "blocked" ? [x] : []; });
  return todas.some((c) => espera.de.get(String(c.id))?.mio) ? todas.sort((a, b) => hora(b.last_message_at) - hora(a.last_message_at)).slice(0, LISTA) : todas;
}
/** With a full list: the conversations where this person has just written and that are not among the latest that Supabase knows. */
export const masAbajo = (filas: readonly Fila[], espera: EnEsperaEnLista | null) => (espera?.modo === "on" && filas.length >= LISTA ? [...espera.de].filter(([id, x]) => x.mio && !filas.some((c) => c.id === id)).map(([id]) => id) : []);

/** The ones that this person is blocking and Supabase does not have as blocked yet, for their list of blocked ones. */
export const bloqueadasEnCamino = (espera: EnEsperaEnLista | null, persona: string) => (espera?.modo === "on" ? [...espera.de].filter(([, x]) => x.cambios.some((c) => c.tipo === "bloquear" && c.persona === persona)).map(([id]) => id) : []);
export function bloqueadasConLoQueEspera<T extends Fila & { blocked_by?: unknown }>(filas: T[], espera: EnEsperaEnLista, persona: string): T[] {
  return filas.flatMap((c) => { const suyo = espera.de.get(String(c.id)), x = suyo && comoSeVe(c, suyo, persona); return x && x.status === "blocked" && x.blocked_by === persona ? [x] : []; });
}

/** `compare`: Supabase answered as always. What the list would have said is looked at a moment later, in what has reached Supabase by then; the rest is not counted. */
export function compararLista(db: Db, filas: readonly Fila[], espera: EnEsperaEnLista | null, persona: string): void {
  if (espera?.modo !== "compare") return;
  const previstas = filas.flatMap((c) => { const suyo = espera.de.get(String(c.id)); return suyo ? [{ antes: c, suyo, x: comoSeVe(c, suyo, persona) }] : []; });
  if (previstas.length) despuesDeResponder((async () => {
    await new Promise((ya) => setTimeout(ya, OTRA_MIRADA_MS));
    const { DATOS_D1: d1 } = await entorno();
    if (!d1) return;
    const { results } = await d1.prepare(ESPERAN).bind(persona, "compare").all<{ id: string }>(), llegaron = previstas.filter(({ antes }) => !results.some((r) => r.id === antes.id));
    if (!llegaron.length) return;
    const { data, error } = await db.from("direct_conversations").select("*").in("id", llegaron.map(({ antes }) => String(antes.id)));
    if (error) return;
    const distintas: string[] = []; let iguales = 0;
    for (const { antes, suyo, x } of llegaron) {
      const r = (data as (Fila & { client_deleted_at?: unknown; professional_deleted_at?: unknown })[]).find((c) => c.id === antes.id);
      // Somebody wrote after that, or Supabase refused the message: it says nothing about the list.
      if (!r || (x && hora(r.last_message_at) > hora(x.last_message_at) + 1) || (suyo.mio && hora(r.last_message_at) === hora(antes.last_message_at))) continue;
      const quitada = !!(r.client_id === persona ? r.client_deleted_at : r.professional_deleted_at);
      if (x ? !quitada && (r.status === "blocked") === (x.status === "blocked") && r.last_message === x.last_message : quitada) iguales++; else distintas.push(String(r.id));
    }
    const dia = new Date().toISOString().slice(0, 10), contar = (que: string, n: number) => (n ? [d1.prepare("insert into message_shadow(day,what,n) values(?1,?2,?3) on conflict(day,what) do update set n=n+excluded.n").bind(dia, que, n)] : []);
    // Counted with those of the shadow (section 5): neither has a text or a person.
    const cuentas = [...contar("lista_igual", iguales), ...contar("dif_lista", distintas.length), ...distintas.map((id) => d1.prepare("insert into message_shadow_differences(at,conversation_id,what) values(?1,?2,'lista')").bind(Date.now(), id))];
    if (cuentas.length) await d1.batch(cuentas);
  })().catch((error) => console.warn("[mensajes-do] not compared", motivo(error))), "mensajes-do:lista");
}
