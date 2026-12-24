import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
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
  const { data: open } = await db.from("direct_conversations").select("id, contexts")
    .eq("client_id", input.clientId).eq("professional_id", input.professionalId).eq("status", "open")
    .order("last_message_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
  if (open) {
    const row = open as { id: string; contexts?: unknown };
    const previous = Array.isArray(row.contexts) ? row.contexts as Array<Record<string, unknown>> : [];
    const rest = previous.filter((item) => item.projectId !== input.projectId);
    const patch: Record<string, unknown> = { contexts: [origin, ...rest].slice(0, 12), project_id: input.projectId, subject: input.title, updated_at: new Date().toISOString(), client_deleted_at: null, professional_deleted_at: null };
    if (input.proposalId) patch.proposal_id = input.proposalId;
    let { error } = await db.from("direct_conversations").update(patch).eq("id", row.id);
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
  let { data: inserted, error } = await db.from("direct_conversations").insert({ ...base, contexts: [origin] }).select("id").single();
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
}): Promise<string | null> {
  const { data, error } = await db.rpc("send_direct_message_atomic", {
    p_conversation_id: input.conversationId,
    p_sender_id: input.senderId,
    p_body: input.body.slice(0, 2000),
    // Explícito, como en /api/direct-chat: con solo tres argumentos la llamada es ambigua entre la versión vieja de
    // tres y la de adjuntos (y la de 660, que suma p_card con valor por omisión).
    p_attachment_urls: [],
  });
  if (error) { console.error("[project-conversation] send failed:", error.message); return null; }
  const message = (Array.isArray(data) ? data[0] : data) as { id?: string } | null;
  if (!message?.id) return null;
  const { error: cardError } = await db.from("direct_messages").update({ card: input.card }).eq("id", message.id);
  if (cardError) console.error("[project-conversation] card not saved (650 pending?):", cardError.message);
  avisarMensajePorId(db, input.conversationId, input.senderId);
  return message.id;
}
