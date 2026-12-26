import type { SupabaseClient } from "@supabase/supabase-js";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { sinLeerDeLaCopia } from "./sin-leer-copia";

type ConversationUnread = {
  id?: string;
  client_id?: string | null;
  client_unread_count?: number | null;
  professional_unread_count?: number | null;
};

/** Mensajes sin leer de esta persona en una lista de conversaciones: del lado que le toca en cada una. */
export function sumarMensajesSinLeer(conversations: readonly ConversationUnread[], userId: string): number {
  return Math.max(0, conversations.reduce((sum, c) => sum + (c.client_id === userId
    ? Number(c.client_unread_count ?? 0)
    : Number(c.professional_unread_count ?? 0)), 0));
}

/**
 * El mismo número que suma el globo de Mensajes a partir de GET /api/direct-chat (mismos filtros: ni bloqueadas, ni
 * archivadas ni borradas de su lado, las 50 más recientes), pero leyendo solo tres columnas. Lo usa el diseño raíz
 * para que el globo salga ya con su número en el primer pintado («Carga una vez por sesión, sin parpadeos»).
 * `null` si no se pudo saber: el navegador lo pregunta entonces como siempre.
 */
export async function contarMensajesDirectosSinLeer(db: SupabaseClient, userId: string): Promise<number | null> {
  // From its copy in D1 (docs/infra/sin-leer-d1.md); off, or if it does not answer soon, from the database.
  const copiadas = await withPromiseTimeout(sinLeerDeLaCopia(userId), 300, "layout-unread-copy-timeout").catch(() => null);
  const filas = copiadas?.filas ?? await conversacionesSinLeer(db, userId);
  return filas && sumarMensajesSinLeer(filas, userId);
}

/** Lo mismo, con las conversaciones que tienen algo sin leer. */
export async function conversacionesSinLeer(db: SupabaseClient, userId: string): Promise<ConversationUnread[] | null> {
  const { data, error } = await db.from("direct_conversations")
    .select("id, client_id, client_unread_count, professional_unread_count")
    .or(`client_id.eq.${userId},professional_profile_id.eq.${userId}`)
    .neq("status", "blocked")
    .or(`and(client_id.eq.${userId},client_archived_at.is.null),and(professional_profile_id.eq.${userId},professional_archived_at.is.null)`)
    .or(`and(client_id.eq.${userId},client_deleted_at.is.null),and(professional_profile_id.eq.${userId},professional_deleted_at.is.null)`)
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) return null;
  return ((data ?? []) as ConversationUnread[]).filter((c) => sumarMensajesSinLeer([c], userId) > 0);
}
