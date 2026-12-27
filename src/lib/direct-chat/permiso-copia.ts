import "server-only";
import { queryArea } from "@/lib/data-d1";
import { despuesDeResponder } from "@/lib/after-response";
import { withPromiseTimeout } from "@/lib/promise-timeout";

// Before a person writes to a conversation the route reads whose it is, and which message is changed. Here that comes from the copy in D1 (docs/infra/mensajes-do.md,
// section 16). Off unless CHAT_CHECK_D1 and MENSAJES_DO_WRITE are 1, the copy of the chat is on, and `check` says `on` in D1 (0056).
//  · The copy can only say YES: an open conversation of whoever asks and, of a message, one that is still there. Anything else (not found, blocked, of somebody else, an old copy, D1
//    failing) is read in Supabase, which is the one that says no.
//  · A yes is not the last word: the object of the conversation checks who writes, and so does the function of Supabase that receives it (907). When it does not go through the
//    object, the route reads Supabase before it writes anything.
//  · `compare` reads both, answers with Supabase, and counts what is different.
// The person is always the one of the session, never what the request says.

type Fila = Record<string, unknown>;
type D1 = { prepare(sql: string): { bind(...v: unknown[]): unknown }; batch(list: unknown[]): Promise<unknown> };
/** `copiada`: from D1. Whoever writes by any other way than the object has to read it again. */
export type Leida<T> = { fila: T | null; copiada: boolean };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, LEER_MS = 800, OTRA_MIRADA_MS = 2_000;
const encendida = () => process.env.CHAT_CHECK_D1 === "1" && process.env.MENSAJES_DO_WRITE === "1";
const MODO = { sql: "select v from message_object_state where k='check'", args: [] };
const DE_CONVERSACION = ["client_id", "professional_id", "professional_profile_id", "status", "blocked_by", "project_id", "proposal_id", "last_message_at"];
const DE_MENSAJE = ["conversation_id", "sender_id", "body", "attachment_urls", "created_at", "deleted_at", "message_type", "voice_key"];

type Par = { conversacion: Fila | null; mensaje: Fila | null };
async function deLaCopia(que: "conversacion" | "mensaje", id: string): Promise<{ modo: unknown } & Par | null> {
  if (!UUID.test(id)) return null;
  const suya = que === "conversacion" ? "?1" : "(select m.conversation_id from direct_messages m where m.id=?1)", args = [id.toLowerCase()];
  const filas = await withPromiseTimeout(queryArea("chat", "check", [MODO, { sql: `select * from direct_conversations where id=${suya}`, args }, ...(que === "mensaje" ? [{ sql: "select * from direct_messages where id=?1", args }] : [])]), LEER_MS, "check timeout").catch(() => null);
  if (!filas) return null;
  const { decodeRow } = await import("@/lib/data-d1/tables"), una = (tabla: string, r?: Fila) => (r ? decodeRow(tabla, r) as Fila : null);
  return { modo: filas[0]![0]?.v, conversacion: una("direct_conversations", filas[1]![0]), mensaje: una("direct_messages", filas[2]?.[0]) };
}
const suya = (c: Fila | null, persona: string) => !!c && c.status === "open" && (c.client_id === persona || c.professional_profile_id === persona);

const distinto = (columnas: string[], a: Fila | null, b: Fila | null) => !a !== !b || (!!a && !!b && columnas.some((k) => k in b && JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)));
/** Beside the answer. Something that changed between the two readings is not a difference: it is looked at again. */
function comparar(que: "conversacion" | "mensaje", id: string, copia: Par, vivo: Par, leer: () => PromiseLike<Par>): void {
  const difiere = (a: Par, b: Par) => distinto(DE_CONVERSACION, a.conversacion, b.conversacion) || (que === "mensaje" && distinto(DE_MENSAJE, a.mensaje, b.mensaje));
  despuesDeResponder((async () => {
    let otra: Par | null = copia, mal = difiere(copia, vivo);
    if (mal) {
      await new Promise((ya) => setTimeout(ya, OTRA_MIRADA_MS));
      otra = await deLaCopia(que, id);
      if (!otra) return;
      mal = difiere(otra, vivo = await leer());
    }
    const { getCloudflareContext } = await import("@opennextjs/cloudflare"), { DATOS_D1: d1 } = getCloudflareContext().env as { DATOS_D1?: D1 };
    // Counted with those of the shadow (section 5): neither has a text or a person.
    await d1?.batch([
      d1.prepare("insert into message_shadow(day,what,n) values(?1,?2,1) on conflict(day,what) do update set n=n+1").bind(new Date().toISOString().slice(0, 10), mal ? "dif_copia" : "copia_igual"),
      ...(mal ? [d1.prepare("insert into message_shadow_differences(at,conversation_id,message_id,what) values(?1,?2,?3,'copia')").bind(Date.now(), String((vivo.conversacion ?? otra?.conversacion)?.id ?? id), que === "mensaje" ? id : null)] : []),
    ]);
  })().catch((error) => console.warn("[mensajes-do] not compared", error instanceof Error ? error.message.slice(0, 160) : "failed")), "mensajes-do:copia");
}

/** The conversation to which this person is about to write. `leer`: as always, in Supabase. */
export async function conversacionParaEscribir<T extends Fila>(id: string, persona: string, leer: () => PromiseLike<T | null>): Promise<Leida<T>> {
  const copia = encendida() ? await deLaCopia("conversacion", id) : null;
  if (copia?.modo === "on" && suya(copia.conversacion, persona)) return { fila: copia.conversacion as T, copiada: true };
  const fila = await leer();
  if (copia?.modo === "compare") comparar("conversacion", id, copia, { conversacion: fila, mensaje: null }, async () => ({ conversacion: await leer(), mensaje: null }));
  return { fila, copiada: false };
}
/** The message that this person is about to change, with its conversation. */
export async function mensajeParaCambiar<M extends Fila, C extends Fila>(id: string, persona: string, leer: () => PromiseLike<{ mensaje: M; conversacion: C | null } | null>): Promise<Leida<{ mensaje: M; conversacion: C | null }>> {
  const copia = encendida() ? await deLaCopia("mensaje", id) : null;
  if (copia?.modo === "on" && copia.mensaje && !copia.mensaje.deleted_at && suya(copia.conversacion, persona)) return { fila: { mensaje: copia.mensaje as M, conversacion: copia.conversacion as C }, copiada: true };
  const fila = await leer(), par = (x: typeof fila): Par => ({ mensaje: x?.mensaje ?? null, conversacion: x?.conversacion ?? null });
  if (copia?.modo === "compare") comparar("mensaje", id, copia, par(fila), async () => par(await leer()));
  return { fila, copiada: false };
}
