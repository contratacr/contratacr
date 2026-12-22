"use client";

import { useCallback, useEffect } from "react";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import { prepararTiempoReal } from "@/lib/supabase/realtime-auth";
import { useSiteFeatures } from "@/components/site-features";
import { getDashboardCache, SESSION_KEY_PREFIX } from "@/lib/dashboard-prefetch-cache";
import { sumarMensajesSinLeer } from "@/lib/direct-chat/unread-count";
import { useDatoDeSesion } from "@/lib/use-dato-de-sesion";

// Una sola confirmación por carga de página cuando el servidor dijo que hay
// algo sin leer: la lista de conversaciones marca «recibido» (✓✓) lo que llegó
// mientras la persona no estaba. Con cero no hace falta preguntar.
const confirmadosEnEstaCarga = new Set<string>();

/**
 * Mensajes sin leer (globo de Mensajes en la cabecera y en la barra de abajo).
 *
 * «Carga una vez por sesión, sin parpadeos» (docs/diseno/reglas.md §12): el
 * número llega con la página (diseño raíz) y queda en el caché de la sesión
 * (`useDatoDeSesion`). Cambiar de pantalla ya no vuelve a pedir la lista de
 * conversaciones; el tiempo real y los avisos de la app («directMessagesChanged»,
 * «notificationsChanged») la vuelven a pedir, y un cambio hecho aquí
 * («ccr:mensajes-sin-leer») mueve el número al instante.
 */
export function useDirectMessageUnread(enabled = true) {
  const { user, directMessageUnread } = useAuth();
  // One inbox (owner 2026-12-11): with the directory on, conversations with businesses count too. Off (production):
  // only the direct chat is asked, exactly as before.
  const directorio = useSiteFeatures().directorySections.length > 0;
  const userId = enabled && user ? user.id : null;
  const clave = userId ? `mensajes-sin-leer:${userId}` : null;

  const cargar = useCallback(async (): Promise<number> => {
    if (!userId) return 0;
    const [response, negocios] = await Promise.all([
      fetch("/api/direct-chat", { cache: "no-store" }).catch(() => null),
      directorio ? fetch("/api/mis-mensajes?conteo=1", { cache: "no-store" }).catch(() => null) : null,
    ]);
    if (!response?.ok) throw new Error("direct-chat-unread");
    const payload = await response.json().catch(() => ({ conversations: [] }));
    // A failed business count adds nothing rather than hiding the chat's.
    const conNegocios = negocios?.ok ? Number((await negocios.json().catch(() => null) as { unread?: number } | null)?.unread ?? 0) : 0;
    return Math.max(0, sumarMensajesSinLeer(payload.conversations ?? [], userId) + conNegocios);
  }, [directorio, userId]);

  const { valor, revalidar, poner } = useDatoDeSesion<number>(clave, cargar, {
    inicial: typeof directMessageUnread === "number" ? directMessageUnread : undefined,
    // Red de seguridad del tiempo real: si un cambio no llega por el canal, el
    // número se confirma en segundo plano cada 30 s con la pestaña a la vista
    // y al volver a ella, sin parpadeo (solo cambia si cambió).
    frescoMs: 30_000,
    sondeoMs: 30_000,
  });

  useEffect(() => {
    if (!userId || !clave) return;
    if ((valor ?? 0) > 0 && !confirmadosEnEstaCarga.has(userId)) {
      confirmadosEnEstaCarga.add(userId);
      revalidar();
    }
    // Solo al montar: la confirmación es una por carga de página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);

  useEffect(() => {
    if (!userId || !clave) return;
    const supabase = createClient();
    window.addEventListener("notificationsChanged", revalidar);
    window.addEventListener("directMessagesChanged", revalidar);
    // Un cambio hecho AQUÍ (marcar leído / no leído) mueve el número al instante;
    // el servidor lo confirma después con «directMessagesChanged».
    const ajustar = (event: Event) => {
      const delta = Number((event as CustomEvent<number>).detail) || 0;
      if (!delta) return;
      const actual = getDashboardCache<number>(`${SESSION_KEY_PREFIX}${clave}`) ?? 0;
      poner(Math.max(0, actual + delta));
    };
    window.addEventListener("ccr:mensajes-sin-leer", ajustar);
    // RealtimeClient reuses channels by topic. React can reconnect passive
    // effects before removeChannel() finishes, so a stable topic may return a
    // channel that has already subscribed and reject new postgres callbacks.
    // A per-mount topic keeps that race from taking down the whole route.
    const channelTopic = `navbar-direct-message-unread-${userId}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let vivo = true;
    let aperturas = 0;
    // Con el token de la sesión: sin él, el canal quedaba anónimo y no llegaba nada (src/lib/supabase/realtime-auth.ts).
    // Solo con la pestaña a la vista, como las notificaciones (notifications-live.ts): cada canal abierto hace que la
    // base busque cambios varias veces por segundo, y una pestaña olvidada la tenía trabajando todo el día (2026-12-22).
    // Al volver, useDatoDeSesion confirma el número y el canal se abre de nuevo.
    const visible = () => document.visibilityState !== "hidden";
    let abriendo = false;
    const abrir = () => {
      if (channel || abriendo) return;
      abriendo = true;
      void prepararTiempoReal(supabase, userId).then((listo) => {
        abriendo = false;
        if (!vivo || !listo || channel || !visible()) return;
        try {
          // CON FILTRO: sin él, el servidor de tiempo real evaluaba CADA mensaje de
          // toda la plataforma contra cada persona conectada. Una conversación se
          // mira por sus dos lados, y el filtro no admite un "o", así que son dos
          // suscripciones a la misma tabla. Los mensajes sueltos no se pueden
          // filtrar por persona (la fila no la trae), pero el conteo que importa lo
          // dan las conversaciones.
          channel = supabase
            .channel(`${channelTopic}-${++aperturas}`)
            .on("postgres_changes", { event: "*", schema: "public", table: "direct_conversations", filter: `client_id=eq.${userId}` }, revalidar)
            .on("postgres_changes", { event: "*", schema: "public", table: "direct_conversations", filter: `professional_profile_id=eq.${userId}` }, revalidar)
            .subscribe();
        } catch (error) {
          console.warn("[direct-message-unread] realtime subscription unavailable", error);
        }
      }).catch(() => { abriendo = false; });
    };
    const cerrar = () => { if (channel) { void supabase.removeChannel(channel); channel = null; } };
    const alCambiarVisibilidad = () => { if (visible()) abrir(); else cerrar(); };
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    if (visible()) abrir();

    return () => {
      vivo = false;
      window.removeEventListener("notificationsChanged", revalidar);
      window.removeEventListener("directMessagesChanged", revalidar);
      window.removeEventListener("ccr:mensajes-sin-leer", ajustar);
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
      cerrar();
    };
  }, [clave, poner, revalidar, userId]);

  return userId ? valor ?? 0 : 0;
}
