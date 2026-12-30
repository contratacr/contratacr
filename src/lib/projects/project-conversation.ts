import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendDirectMessage } from "@/lib/direct-chat/envio";
import { avisarCambio, copiarCambio } from "@/lib/direct-chat/sin-leer-copia";
import { despuesDeResponder } from "@/lib/after-response";
import { avisarBandeja, avisarMensajePorId } from "@/lib/realtime/emitir";

/**
 * La conversación de /mensajes entre el cliente y UN profesional, con la solicitud como origen (contexts, migración
 * 188: una sola conversación por pareja). La usan "Solicitar cotización", la propuesta de una solicitud directa y
 * "Elegir" en la comparación.
 *
 * No pasa por POST /api/direct-chat a propósito: esa ruta avisa por correo o WhatsApp fuera del app, y estas tarjetas
 * avisan en el app y al teléfono (la notificación "Nuevo mensaje" que escribe el disparador de direct_messages); el correo
 * a quien no tiene la app lo manda cada ruta, con el contenido del pedido (avisarPorCorreoSinApp).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;

/** Saved in D1 (docs/infra/puerta-de-datos-publicaciones.md), a request or proposal of a moment ago may not have reached Supabase, where the conversation points to it: it is waited for a little. Then it
 * goes without pointing; `contexts` says which one it is all the same, and the conversation is never lost for it. */
async function conOrigen<R extends { error: { code?: string } | null }>(guarda: (conEllas: boolean) => PromiseLike<R>): Promise<R> {
  let r = await guarda(true);
  for (const ms of [300, 900]) { if (r.error?.code !== "23503") return r; await new Promise((listo) => setTimeout(listo, ms)); r = await guarda(true); }
  return r.error?.code === "23503" ? guarda(false) : r;
}
const sinApuntar = <T extends object>(fila: T) => { const { project_id: _p, proposal_id: _q, ...resto } = fila as T & { project_id?: unknown; proposal_id?: unknown }; void _p; void _q; return resto; };

export async function ensureProjectConversation(db: Db, input: {
  clientId: string;
  professionalId: string;
  professionalProfileId: string;
  projectId: string;
  title: string;
  proposalId?: string | null;
}): Promise<{ id: string; blocked: boolean } | null> {
  if (input.clientId === input.professionalProfileId) return null;
  const origin = { type: input.proposalId ? "proposal" : "project", projectId: input.projectId, ...(input.proposalId ? { proposalId: input.proposalId } : {}), title: input.title, at: new Date().toISOString() };
  // Their unread number is about to change (docs/infra/sin-leer-d1.md): one that was deleted on some side comes back with whatever it had, and the
  // message of postCardMessage follows at once. The note covers both, and the copy of the minute ends it.
  await avisarCambio([input.clientId, input.professionalProfileId]);
  const { data: open } = await db.from("direct_conversations").select("id, contexts")
    .eq("client_id", input.clientId).eq("professional_id", input.professionalId).eq("status", "open")
    .order("last_message_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
  if (open) {
    const row = open as { id: string; contexts?: unknown };
    const previous = Array.isArray(row.contexts) ? row.contexts as Array<Record<string, unknown>> : [];
    const rest = previous.filter((item) => item.projectId !== input.projectId);
    const patch: Record<string, unknown> = { contexts: [origin, ...rest].slice(0, 12), project_id: input.projectId, subject: input.title, updated_at: new Date().toISOString(), client_deleted_at: null, professional_deleted_at: null };
    if (input.proposalId) patch.proposal_id = input.proposalId;
    let { error } = await conOrigen((conEllas) => db.from("direct_conversations").update(conEllas ? patch : sinApuntar(patch)).eq("id", row.id));
    if (error) {
      const { client_deleted_at: _a, professional_deleted_at: _b, ...sinBorrado } = patch;
      void _a; void _b;
      ({ error } = await db.from("direct_conversations").update(sinBorrado).eq("id", row.id));
    }
    avisarBandeja([input.clientId, input.professionalProfileId], row.id);
    return { id: row.id, blocked: false };
  }
  const { data: blocked } = await db.from("direct_conversations").select("id")
    .eq("client_id", input.clientId).eq("professional_id", input.professionalId).eq("status", "blocked").limit(1).maybeSingle();
  if (blocked) return { id: (blocked as { id: string }).id, blocked: true };
  const base = {
    client_id: input.clientId,
    professional_id: input.professionalId,
    professional_profile_id: input.professionalProfileId,
    project_id: input.projectId,
    proposal_id: input.proposalId ?? null,
    subject: input.title,
  };
  let { data: inserted, error } = await conOrigen((conEllas) => db.from("direct_conversations").insert({ ...(conEllas ? base : sinApuntar(base)), contexts: [origin] }).select("id").single());
  if (error) ({ data: inserted, error } = await db.from("direct_conversations").insert(base).select("id").single());
  if (error || !inserted) return null;
  avisarBandeja([input.clientId, input.professionalProfileId], (inserted as { id: string }).id);
  return { id: (inserted as { id: string }).id, blocked: false };
}

/**
 * Un mensaje con tarjeta (direct_messages.card, migración 650). El texto queda como respaldo legible: lo muestran la
 * lista de conversaciones, el aviso y cualquier pantalla que todavía no conozca la tarjeta.
 */
export async function postCardMessage(db: Db, input: {
  conversationId: string;
  senderId: string;
  body: string;
  card: Record<string, unknown> & { type: string };
  /** The key of the send: a retry of the same request or proposal leaves one card. */
  key?: string | null;
  content?: unknown;
}): Promise<string | null> {
  const { message, replayed, error } = await sendDirectMessage(db, {
    conversationId: input.conversationId, senderId: input.senderId, body: input.body.slice(0, 2000), key: input.key, content: input.content,
  });
  if (error) { console.error("[project-conversation] send failed:", error.message); return null; }
  if (!message?.id) return null;
  // Saved by an earlier call, with its card: it stays as the other person already saw it.
  if (replayed && message.card) return message.id;
  const { error: cardError } = await db.from("direct_messages").update({ card: input.card }).eq("id", message.id);
  if (cardError) console.error("[project-conversation] card not saved (650 pending?):", cardError.message);
  despuesDeResponder(copiarCambio(), "project-conversation:copia");
  avisarMensajePorId(db, input.conversationId, input.senderId);
  return message.id;
}
