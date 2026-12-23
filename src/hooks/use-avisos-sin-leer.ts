"use client";

import { useMemo } from "react";
import { leerAvisos } from "@/lib/notifications/mis-avisos";
import { useCachedResource } from "@/hooks/use-cached-resource";

export type AvisoSinLeer = {
  id: string;
  type: string;
  data: Record<string, unknown> | null;
};

/**
 * Los avisos sin leer de esta persona, UNA sola vez.
 *
 * El panel los pedía para repartir el globo entre modo cliente y profesional,
 * Soporte los volvía a pedir filtrados por `support_reply` y la campana pedía
 * aparte el total: tres lecturas de la misma tabla en cada carga y en cada
 * aviso nuevo. Ahora todos leen esta lista, que se guarda por persona y se
 * refresca sola con `notificationsChanged`.
 */
export function useAvisosSinLeer(userId: string | null | undefined) {
  const vacio = useMemo<AvisoSinLeer[]>(() => [], []);
  const { data } = useCachedResource<AvisoSinLeer[]>(
    userId ? `avisos-sin-leer:${userId}` : null,
    async () => {
      // Sin los mensajes del chat, que van en el icono de Mensajes.
      const filas = await leerAvisos<AvisoSinLeer>(userId!, "vista=sin-leer");
      // Si no se pudo, se queda lo que ya se sabía.
      if (!filas) throw new Error("avisos-sin-leer");
      return filas;
    },
    vacio,
    { refreshOn: true },
  );
  return data;
}
