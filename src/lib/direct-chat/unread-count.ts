import type { SupabaseClient } from "@supabase/supabase-js";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import type { EnEsperaEnLista } from "./lista-en-espera";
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
  // What this person already read, blocked or removed and Supabase does not have yet (docs/infra/mensajes-do.md, section 22). Loaded only with its variable.
  const lista = process.env.MENSAJES_DO_WRITE === "1" ? await import("./lista-en-espera") : null, espera = await lista?.esperaEnLista(userId) ?? null;
  // From its copy in D1 (docs/infra/sin-leer-d1.md); off, or if it does not answer soon, from the database.
  const copiadas = await withPromiseTimeout(sinLeerDeLaCopia(userId), 300, "layout-unread-copy-timeout").catch(() => null);
  const filas = copiadas ? conEspera(copiadas.filas, lista, espera, userId) : await conversacionesSinLeer(db, userId, espera);
  return filas && sumarMensajesSinLeer(filas, userId);
}

const conEspera = <T extends ConversationUnread>(filas: T[], lista: typeof import("./lista-en-espera") | null, espera: EnEsperaEnLista | null, userId: string): T[] => (lista && espera ? lista.listaConLoQueEspera(filas, espera, userId) : filas);

/** Lo mismo, con las conversaciones que tienen algo sin leer. `espera`: lo que Supabase todavía no tiene. */
export async function conversacionesSinLeer(db: SupabaseClient, userId: string, espera: EnEsperaEnLista | null = null): Promise<ConversationUnread[] | null> {
  const { data, error } = await db.from("direct_conversations")
    .select(`id, client_id, client_unread_count, professional_unread_count${espera ? ", last_message_at" : ""}`)
    .or(`client_id.eq.${userId},professional_profile_id.eq.${userId}`)
    .neq("status", "blocked")
    .or(`and(client_id.eq.${userId},client_archived_at.is.null),and(professional_profile_id.eq.${userId},professional_archived_at.is.null)`)
    .or(`and(client_id.eq.${userId},client_deleted_at.is.null),and(professional_profile_id.eq.${userId},professional_deleted_at.is.null)`)
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) return null;
  return conEspera((data ?? []) as unknown as ConversationUnread[], espera ? await import("./lista-en-espera") : null, espera, userId).filter((c) => sumarMensajesSinLeer([c], userId) > 0);
}
