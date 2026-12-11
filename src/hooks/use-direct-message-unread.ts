"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import { useSiteFeatures } from "@/components/site-features";

type ConversationUnread = {
  client_id?: string;
  client_unread_count?: number;
  professional_unread_count?: number;
};

// El último conteo conocido, por cuenta. La cabecera se vuelve a montar en
// cada navegación, y arrancar de cero hacía que la burbuja de mensajes
// desapareciera y volviera en cada cambio de sección. Con esta memoria el
// número que ya se conocía se pinta de una vez y la consulta lo confirma
// después, sin parpadeo. Vive en memoria: se pierde al recargar, que es
// justo cuando sí conviene volver a preguntar.
let ultimoConteo: { userId: string; total: number } | null = null;

export function useDirectMessageUnread(enabled = true) {
  const { user } = useAuth();
  // One inbox (owner 2026-12-11): with the directory on, conversations with businesses count too. Off (production):
  // only the direct chat is asked, exactly as before.
  const directorio = useSiteFeatures().directorySections.length > 0;
  const [unread, setUnread] = useState(() => (
    user && ultimoConteo?.userId === user.id ? ultimoConteo.total : 0
  ));

  const recordar = useCallback((total: number) => {
    if (user) ultimoConteo = { userId: user.id, total };
    setUnread(total);
  }, [user]);

  const refresh = useCallback(async () => {
    if (!enabled || !user) {
      ultimoConteo = null;
      setUnread(0);
      return;
    }
    const [response, negocios] = await Promise.all([
      fetch("/api/direct-chat", { cache: "no-store" }).catch(() => null),
      directorio ? fetch("/api/mis-mensajes?conteo=1", { cache: "no-store" }).catch(() => null) : null,
    ]);
    if (!response?.ok) return;
    const payload = await response.json().catch(() => ({ conversations: [] }));
    // A failed business count adds nothing rather than hiding the chat's.
    const conNegocios = negocios?.ok ? Number((await negocios.json().catch(() => null) as { unread?: number } | null)?.unread ?? 0) : 0;
    const total = (payload.conversations ?? []).reduce((sum: number, conversation: ConversationUnread) => (
      sum + (conversation.client_id === user.id
        ? Number(conversation.client_unread_count ?? 0)
        : Number(conversation.professional_unread_count ?? 0))
    ), 0);
    recordar(Math.max(0, total + conNegocios));
  }, [directorio, enabled, recordar, user]);

  useEffect(() => {
    if (!enabled || !user) {
      queueMicrotask(() => setUnread(0));
      return;
    }
    // Al volver a montar con un conteo recordado, se pinta ya mismo.
    if (ultimoConteo?.userId === user.id) setUnread(ultimoConteo.total);

    let stopped = false;
    const supabase = createClient();
    const reload = () => {
      if (!stopped) void refresh();
    };
    reload();
    window.addEventListener("notificationsChanged", reload);
    window.addEventListener("directMessagesChanged", reload);
    // Un cambio hecho AQUÍ (marcar leído / no leído) mueve el número al instante;
    // el servidor lo confirma después con «directMessagesChanged».
    const ajustar = (event: Event) => {
      const delta = Number((event as CustomEvent<number>).detail) || 0;
      if (!delta) return;
      setUnread((actual) => {
        const siguiente = Math.max(0, actual + delta);
        ultimoConteo = { userId: user.id, total: siguiente };
        return siguiente;
      });
    };
    window.addEventListener("ccr:mensajes-sin-leer", ajustar);
    // RealtimeClient reuses channels by topic. React can reconnect passive
    // effects before removeChannel() finishes, so a stable topic may return a
    // channel that has already subscribed and reject new postgres callbacks.
    // A per-mount topic keeps that race from taking down the whole route.
    const channelTopic = `navbar-direct-message-unread-${user.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      // CON FILTRO: sin él, el servidor de tiempo real evaluaba CADA mensaje de
      // toda la plataforma contra cada persona conectada. Una conversación se
      // mira por sus dos lados, y el filtro no admite un "o", así que son dos
      // suscripciones a la misma tabla. Los mensajes sueltos no se pueden
      // filtrar por persona (la fila no la trae), pero el conteo que importa lo
      // dan las conversaciones.
      channel = supabase
        .channel(channelTopic)
        .on("postgres_changes", { event: "*", schema: "public", table: "direct_conversations", filter: `client_id=eq.${user.id}` }, reload)
        .on("postgres_changes", { event: "*", schema: "public", table: "direct_conversations", filter: `professional_profile_id=eq.${user.id}` }, reload)
        .subscribe();
    } catch (error) {
      console.warn("[direct-message-unread] realtime subscription unavailable", error);
    }

    return () => {
      stopped = true;
      window.removeEventListener("notificationsChanged", reload);
      window.removeEventListener("directMessagesChanged", reload);
      window.removeEventListener("ccr:mensajes-sin-leer", ajustar);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [enabled, refresh, user]);

  return unread;
}
