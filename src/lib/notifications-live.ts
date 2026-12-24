"use client";

import { contarAvisos, leerAvisos } from "@/lib/notifications/mis-avisos";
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

/** Los últimos 20 avisos (null si no se pudo preguntar con la sesión de ESA cuenta). Dos campanas pidiendo a la vez comparten la lectura. */
export function pedirAvisos(userId: string): Promise<Aviso[] | null> {
  const pendiente = enVuelo.get(userId);
  if (pendiente) return pendiente;
  const promesa = leerAvisos<Aviso>(userId, "vista=lista").finally(() => { enVuelo.delete(userId); });
  enVuelo.set(userId, promesa);
  return promesa;
}

/** Cuántos hay sin leer cuando la página de 20 vino llena. */
const totalEnVuelo = new Map<string, Promise<number | null>>();
/** The bells on screen and the counter hook asking at the same moment share ONE request (it went out up to four times on Mi panel). */
export function pedirTotalSinLeer(userId: string): Promise<number | null> {
  const pendiente = totalEnVuelo.get(userId);
  if (pendiente) return pendiente;
  const promesa = contarAvisos(userId, "vista=total").finally(() => { totalEnVuelo.delete(userId); });
  totalEnVuelo.set(userId, promesa);
  return promesa;
}
