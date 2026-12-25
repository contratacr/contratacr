"use client";

import { useCallback, useEffect } from "react";
import { useAuth } from "@/hooks/use-auth";
import { LIVE_FRESH_MS, POLL_FRESH_MS, sharedChannel } from "@/lib/supabase/shared-channel";
import { useSiteFeatures } from "@/components/site-features";
import { marcarCambioDeChat } from "@/lib/direct-chat/copia-cliente";
import { getDashboardCache, SESSION_KEY_PREFIX } from "@/lib/dashboard-prefetch-cache";
import { revalidarPronto, useDatoDeSesion } from "@/lib/use-dato-de-sesion";

// Una sola confirmación por carga de página cuando el servidor dijo que hay
// algo sin leer: la lista de conversaciones marca «recibido» (✓✓) lo que llegó
// mientras la persona no estaba. Con cero no hace falta preguntar.
/** CON FILTRO: una conversación se mira por sus dos lados y el filtro no admite un «o», así que son dos suscripciones. Los
 *  mensajes sueltos no traen de quién son; el conteo que importa lo dan las conversaciones. */
const canal = sharedChannel<null>({
  topic: (userId) => `navbar-direct-message-unread-${userId}`,
  reopened: null,
  own: { area: "chat", heard: (s, _userId, avisar) => { if (s.que === "mensaje" || s.que === "bandeja" || s.que === "hilo") avisar(null); } },
  listen: (channel, userId, avisar) => channel
    .on("postgres_changes", { event: "*", schema: "public", table: "direct_conversations", filter: `client_id=eq.${userId}` }, () => avisar(null))
    .on("postgres_changes", { event: "*", schema: "public", table: "direct_conversations", filter: `professional_profile_id=eq.${userId}` }, () => avisar(null)),
});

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
      fetch("/api/direct-chat?conteo=1", { cache: "no-store" }).catch(() => null),
      directorio ? fetch("/api/mis-mensajes?conteo=1", { cache: "no-store" }).catch(() => null) : null,
    ]);
    if (!response?.ok) throw new Error("direct-chat-unread");
    // Solo el número: la lista entera eran seis lecturas más, cada 30 s en cada pestaña.
    const { unread } = await response.json() as { unread?: unknown };
    if (typeof unread !== "number") throw new Error("direct-chat-unread");
    // A failed business count adds nothing rather than hiding the chat's.
    const conNegocios = negocios?.ok ? Number((await negocios.json().catch(() => null) as { unread?: number } | null)?.unread ?? 0) : 0;
    return Math.max(0, unread + conNegocios);
  }, [directorio, userId]);

  const { valor, revalidar, poner } = useDatoDeSesion<number>(clave, cargar, {
    inicial: typeof directMessageUnread === "number" ? directMessageUnread : undefined,
    // Red de seguridad del tiempo real: si un cambio no llega por el canal, el
    // número se confirma en segundo plano cada 30 s con la pestaña a la vista
    // y al volver a ella, sin parpadeo (solo cambia si cambió).
    // Con el canal abierto los cambios llegan solos y basta cada 2 min.
    frescoMs: () => (userId && canal.live(userId) ? LIVE_FRESH_MS : POLL_FRESH_MS),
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
    const pedir = () => { marcarCambioDeChat(); revalidarPronto(clave, revalidar); };
    window.addEventListener("notificationsChanged", pedir);
    window.addEventListener("directMessagesChanged", pedir);
    // Un cambio hecho AQUÍ (marcar leído / no leído) mueve el número al instante;
    // el servidor lo confirma después con «directMessagesChanged».
    const ajustar = (event: Event) => {
      const delta = Number((event as CustomEvent<number>).detail) || 0;
      if (!delta) return;
      const actual = getDashboardCache<number>(`${SESSION_KEY_PREFIX}${clave}`) ?? 0;
      poner(Math.max(0, actual + delta));
    };
    window.addEventListener("ccr:mensajes-sin-leer", ajustar);
    // Un canal para todas las copias (cabecera, barra de abajo, panel): cada una abría el suyo.
    const cerrar = canal.subscribe(userId, pedir);

    return () => {
      window.removeEventListener("notificationsChanged", pedir);
      window.removeEventListener("directMessagesChanged", pedir);
      window.removeEventListener("ccr:mensajes-sin-leer", ajustar);
      cerrar();
    };
  }, [clave, poner, revalidar, userId]);

  return userId ? valor ?? 0 : 0;
}
