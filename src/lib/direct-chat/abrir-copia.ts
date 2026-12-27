import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { queryArea, refreshAreas } from "@/lib/data-d1";
import { despuesDeResponder } from "@/lib/after-response";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { conQuienes, deQuienesSon, type ListaDeLaCopia } from "./lista-copia";
import { visibles } from "./objeto-reglas";
import { alDiaPara } from "./sin-leer-copia";

// A conversation with something new, opened from the copy in D1 (docs/infra/mensajes-do.md, section 18). Loaded only with CHAT_CHECK_D1 and MENSAJES_DO_WRITE in 1, and used
// only while `open` says so in D1 (0058) and the object takes the changes: opening it writes what was read, and that goes to the object.
//  · Only a yes: an open conversation of whoever asks, not deleted on their side, with something unread. Anything else is read in Supabase, as always.
//  · Of the moment, like the list: whoever writes notes it before (sin-leer-copia.ts), and until the copy has it Supabase answers those two people.
//  · Who confirms readings is not in D1: the route asks it, as always.
// The person is always the one of the session, never what the request says.

type Fila = Record<string, unknown>;
export type AbiertaEnCopia = { modo: "on" | "compare"; conversacion: Fila; /** All, also the ones that this person hid. */ mensajes: Fila[]; /** With the row, who is in it and what it is about. */ lista?: Omit<ListaDeLaCopia, "sinRecibir"> };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, LEER_MS = 800, LARGA = 1_000;
const SUYA = `select * from direct_conversations where id=?2 and status='open'
  and exists(select 1 from message_object_state where k='open' and v<>'off')
  and (client_id=?1 and client_deleted_at is null and client_unread_count>0 or professional_profile_id=?1 and client_id<>?1 and professional_deleted_at is null and professional_unread_count>0)`;
const MENSAJES = `select m.* from direct_messages m where m.conversation_id=(select id from(${SUYA})) order by m.created_at limit ${LARGA + 1}`;

export async function abrirDeLaCopia(db: Pick<SupabaseClient, "from">, id: string, persona: string, conFila: boolean): Promise<AbiertaEnCopia | null> {
  const alDia = UUID.test(id) && UUID.test(persona) ? alDiaPara(persona) : null;
  if (!alDia) return null;
  const args = [persona, id];
  const filas = await withPromiseTimeout(queryArea(conFila ? "personas" : "chat", "open", [
    { sql: "select max(case when k='open' then v end) open,max(case when k='changes' then v end) changes from message_object_state", args: [] },
    ...alDia(conFila ? ["chat", "personas", "solicitudes"] : ["chat"]),
    { sql: SUYA, args }, { sql: MENSAJES, args },
    ...(conFila ? deQuienesSon(SUYA, args) : []),
  ]), LEER_MS, "open timeout").catch(() => null);
  const estado = filas?.[0]?.[0], modo = estado?.open;
  if (!filas || (modo !== "on" && modo !== "compare") || estado!.changes !== "on" || !filas[1]!.length || filas[2]!.length || !filas[3]!.length) return null;
  const { decodeRow } = await import("@/lib/data-d1/tables");
  const conversacion = decodeRow("direct_conversations", filas[3]![0]!) as Fila, mensajes = filas[4]!.map((r) => decodeRow("direct_messages", r) as Fila);
  // The newest message is the one that the conversation names: none is missing at the end.
  if (!mensajes.length || mensajes.length > LARGA || mensajes.at(-1)!.created_at !== conversacion.last_message_at) return null;
  if (!conFila) return { modo, conversacion, mensajes };
  const lista = await conQuienes(db, filas[3]!, filas.slice(5));
  return lista && { modo, conversacion: lista.conversaciones[0]!, mensajes, lista };
}

type D1 = { prepare(sql: string): { bind(...v: unknown[]): unknown }; batch(list: unknown[]): Promise<unknown> };
type Par = { conversacion: Fila | null; mensajes: Fila[] };
const DE_CONVERSACION = ["client_id", "professional_id", "professional_profile_id", "status", "blocked_by", "last_message_at"], DE_MENSAJE = ["id", "sender_id", "body", "attachment_urls", "created_at", "deleted_at", "message_type"];
// Neither what was read nor the numbers: opening it changes them. Of the messages, the ones that this person sees.
const resumen = ({ conversacion: c, mensajes }: Par, persona: string) => JSON.stringify([c && DE_CONVERSACION.map((k) => c[k] ?? null), visibles(mensajes, persona).map((m) => DE_MENSAJE.map((k) => (m as Fila)[k] ?? null))]);

/** Beside the answer of Supabase (`vivo`). What was only late, and what is still different once the copy is up to date, are counted apart. `leer`: again in Supabase. */
export function compararAbierta(id: string, persona: string, copia: AbiertaEnCopia, vivo: Par, leer: () => Promise<Par | null>): void {
  despuesDeResponder((async () => {
    let que = "abrir_igual";
    if (resumen(copia, persona) !== resumen(vivo, persona)) {
      if (!await refreshAreas("chat")) return;
      const filas = await queryArea("chat", "open again", [{ sql: "select * from direct_conversations where id=?1", args: [id] }, { sql: "select * from direct_messages where conversation_id=?1 order by created_at", args: [id] }]), ahora = await leer();
      if (!filas || !ahora) return;
      const { decodeRow } = await import("@/lib/data-d1/tables");
      const otra = { conversacion: filas[0]![0] ? decodeRow("direct_conversations", filas[0]![0]) as Fila : null, mensajes: filas[1]!.map((r) => decodeRow("direct_messages", r) as Fila) };
      que = resumen(otra, persona) === resumen(ahora, persona) ? "abrir_tarde" : "dif_abrir";
    }
    const { getCloudflareContext } = await import("@opennextjs/cloudflare"), { DATOS_D1: d1 } = getCloudflareContext().env as { DATOS_D1?: D1 };
    // Counted with those of the shadow (section 5): neither has a text or a person.
    await d1?.batch([
      d1.prepare("insert into message_shadow(day,what,n) values(?1,?2,1) on conflict(day,what) do update set n=n+1").bind(new Date().toISOString().slice(0, 10), que),
      ...(que === "dif_abrir" ? [d1.prepare("insert into message_shadow_differences(at,conversation_id,what) values(?1,?2,'abrir')").bind(Date.now(), id)] : []),
    ]);
  })().catch((error) => console.warn("[mensajes-do] not compared", error instanceof Error ? error.message.slice(0, 160) : "failed")), "mensajes-do:abrir");
}
