"use client";

import { useCallback, useEffect } from "react";
import { useAuth } from "@/hooks/use-auth";
import { frescuraDeAvisos, pedirTotalSinLeer, suscribirseAAvisos } from "@/lib/notifications-live";
import { dashboardCacheUpdatedAt, expireDashboardCache, getDashboardCache, setDashboardCache, SESSION_KEY_PREFIX } from "@/lib/dashboard-prefetch-cache";
import { revalidarPronto, useDatoDeSesion } from "@/lib/use-dato-de-sesion";

// Cuántos avisos sin leer tiene la persona: globo de Notificaciones de la barra
// de abajo y de «Mi cuenta», y el número de la campana. Vive en el caché de la
// sesión («Carga una vez por sesión, sin parpadeos», docs/diseno/reglas.md §12):
// arranca con el conteo que mandó el servidor con la página, no se vuelve a
// pedir al cambiar de pantalla y se actualiza con cada aviso nuevo o cambio.
const clave = (userId: string) => `avisos-sin-leer:${userId}`;
let ultimoUsuario: string | null = null;

// En la pantalla de Notificaciones la barra de abajo no está montada, así que
// su cambio de «todas leídas» no le llegaba: al salir, la barra volvía con el
// número viejo medio segundo y luego lo quitaba. Este oyente vive aunque la
// barra no, y deja el número al día (o lo olvida) para que vuelva limpia.
if (typeof window !== "undefined") {
  window.addEventListener("notificationsChanged", (event) => {
    const detalle = (event as CustomEvent<{ sinLeer?: number; userId?: string }>).detail;
    if (typeof detalle?.sinLeer === "number" && detalle.userId) recordarAvisos(detalle.userId, detalle.sinLeer);
    // Sin número (marcar leídas, borrar…): el que está a la vista sigue, pero
    // el próximo montaje lo vuelve a pedir en vez de esperar cinco minutos.
    else if (ultimoUsuario) expireDashboardCache(`${SESSION_KEY_PREFIX}${clave(ultimoUsuario)}`);
  });
}

/** Lo último que se supo del total sin leer de esta persona, o null. */
export function avisosRecordados(userId: string | undefined): number | null {
  return userId ? getDashboardCache<number>(`${SESSION_KEY_PREFIX}${clave(userId)}`) : null;
}

/** Cuándo se anotó ese total (0 si nunca). */
export function avisosRecordadosEn(userId: string): number {
  return dashboardCacheUpdatedAt(`${SESSION_KEY_PREFIX}${clave(userId)}`);
}

function anotarUsuario(userId: string) {
  ultimoUsuario = userId;
}

export function recordarAvisos(userId: string, total: number) {
  anotarUsuario(userId);
  setDashboardCache(`${SESSION_KEY_PREFIX}${clave(userId)}`, total);
}

export function useAvisosPorVer(activo: boolean): number {
  const { user, notificationUnread } = useAuth();
  const userId = activo && user ? user.id : null;
  const cargar = useCallback(async () => {
    const n = userId ? await pedirTotalSinLeer(userId) : 0;
    if (n === null) throw new Error("avisos-sin-leer");
    return n;
  }, [userId]);
  const { valor, revalidar } = useDatoDeSesion<number>(userId ? clave(userId) : null, cargar, {
    inicial: notificationUnread.offer + notificationUnread.use + notificationUnread.neutral,
    frescoMs: () => frescuraDeAvisos(userId),
    sondeoMs: 30_000,
  });

  useEffect(() => {
    if (!userId) return;
    anotarUsuario(userId);
    const quitar = suscribirseAAvisos(userId); // sus cambios llegan como «notificationsChanged»
    // Un «notificationsChanged» que ya trae el número lo deja el oyente de
    // arriba; sin número, hay que preguntar.
    const alCambiar = (event: Event) => {
      if (typeof (event as CustomEvent<{ sinLeer?: number }>).detail?.sinLeer !== "number") revalidarPronto(clave(userId), revalidar);
    };
    window.addEventListener("notificationsChanged", alCambiar);
    return () => {
      quitar();
      window.removeEventListener("notificationsChanged", alCambiar);
    };
  }, [revalidar, userId]);

  return userId ? valor ?? 0 : 0;
}
