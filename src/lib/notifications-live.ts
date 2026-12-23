"use client";

import { createClient } from "@/lib/supabase/client";
import { LIVE_FRESH_MS, POLL_FRESH_MS, sharedChannel } from "@/lib/supabase/shared-channel";

/** La campana avisa cuando abre o cierra su lista, para que el aviso flotante no quede encima. */
export const NOTIFICATION_BELL_EVENT = "contratacr:notification-bell";

export type Aviso = {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  created_at: string;
  data?: Record<string, unknown> | null;
};

/**
 * Un solo canal de avisos por persona, y una sola consulta a la vez.
 *
 * La campana se dibuja dos veces —la del escritorio y la del teléfono viven en
 * la misma barra— y cada copia abría su propio canal de tiempo real y repetía
 * la consulta en cada evento: dos canales y cuatro lecturas por cada aviso.
 * Aquí viven ambas cosas una sola vez y las campanas se cuelgan.
 *
 * El canal solo está abierto con la pestaña en uso (shared-channel.ts); al volver avisa «resync».
 */

type Cambio =
  | { tipo: "insert"; aviso: Aviso }
  | { tipo: "update"; aviso: Aviso }
  | { tipo: "delete"; id: string }
  | { tipo: "resync" };

const enVuelo = new Map<string, Promise<Aviso[] | null>>();

const canal = sharedChannel<Cambio>({
  topic: (userId) => `notifications-${userId}`,
  reopened: { tipo: "resync" },
  listen: (channel, userId, avisar) => channel
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
      (payload) => { avisar({ tipo: "insert", aviso: payload.new as Aviso }); anunciarCambioDeAvisos(); })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
      (payload) => { avisar({ tipo: "update", aviso: payload.new as Aviso }); anunciarCambioDeAvisos(); })
    .on("postgres_changes", { event: "DELETE", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
      (payload) => { avisar({ tipo: "delete", id: (payload.old as { id: string }).id }); anunciarCambioDeAvisos(); }),
});

let anuncio: ReturnType<typeof setTimeout> | null = null;
/**
 * «Algo cambió» para toda la pantalla (contadores, listas, panel). Marcar veinte como leídas trae veinte cambios seguidos,
 * y cada campana avisaba por cada uno: aquí se juntan y se avisa una vez.
 */
export function anunciarCambioDeAvisos() {
  if (anuncio) clearTimeout(anuncio);
  anuncio = setTimeout(() => { anuncio = null; window.dispatchEvent(new CustomEvent("notificationsChanged")); }, 250);
}

/** Cada cambio llega a `alCambiar` y, junto con los demás, como «notificationsChanged»: con eso basta para volver a pedir. */
export function suscribirseAAvisos(userId: string, alCambiar: (cambio: Cambio) => void = () => {}) {
  return canal.subscribe(userId, (cambio) => {
    alCambiar(cambio);
    if (cambio.tipo === "resync") anunciarCambioDeAvisos();
  });
}

/** Cuánto vale lo ya pedido: con el canal abierto los cambios llegan solos. */
export const frescuraDeAvisos = (userId: string | null | undefined) => (userId && canal.live(userId) ? LIVE_FRESH_MS : POLL_FRESH_MS);

/**
 * Una consulta hecha antes de que el SDK lea la sesión de las cookies sale como anónima y, con RLS, devuelve una
 * lista vacía sin error: la campana guardaba [] en el caché y el globo bajaba a 0 aunque hubiera avisos sin leer
 * (2026-12-17). Igual que el tiempo real (realtime-auth.ts): primero la sesión de ESA cuenta, si no, no se pregunta.
 */
async function conSesion(userId: string): Promise<ReturnType<typeof createClient> | null> {
  const supabase = createClient();
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user.id === userId ? supabase : null;
  } catch {
    return null;
  }
}

/** Los últimos 20 avisos (null si no se pudo preguntar con la sesión). Dos campanas pidiendo a la vez comparten la lectura. */
export function pedirAvisos(userId: string): Promise<Aviso[] | null> {
  const pendiente = enVuelo.get(userId);
  if (pendiente) return pendiente;
  const promesa = conSesion(userId).then(async (supabase) => {
    if (!supabase) return null;
    const { data, error } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", userId)
      // Los mensajes del chat van en el icono de Mensajes, no en la campana.
      .neq("type", "direct_message")
      .order("created_at", { ascending: false })
      .limit(20);
    return error ? null : ((data ?? []) as Aviso[]);
  }).catch(() => null).finally(() => { enVuelo.delete(userId); });
  enVuelo.set(userId, promesa);
  return promesa;
}

/** Cuántos hay sin leer cuando la página de 20 vino llena. */
export function pedirTotalSinLeer(userId: string): Promise<number | null> {
  return conSesion(userId).then((supabase) => supabase && supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("read", false)
    .neq("type", "direct_message")
    .then(({ count, error }) => (!error && typeof count === "number" ? count : null), () => null));
}
