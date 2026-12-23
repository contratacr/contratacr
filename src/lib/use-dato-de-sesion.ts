"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import {
  SESSION_KEY_PREFIX,
  dashboardCacheUpdatedAt,
  getDashboardCache,
  loadDashboardCache,
  seedDashboardCache,
  setDashboardCache,
  subscribeDashboardCache,
} from "@/lib/dashboard-prefetch-cache";

const sembradasEnEstaCarga = new Set<string>();
const enVuelo = new Map<string, Promise<unknown>>();
const repetir = new Set<string>();
const porPedir = new Map<string, ReturnType<typeof setTimeout>>();

/** Varios avisos seguidos del mismo dato, o varias copias que oyen el mismo aviso: una sola lectura. */
export function revalidarPronto(clave: string, revalidar: () => void) {
  const anterior = porPedir.get(clave);
  if (anterior) clearTimeout(anterior);
  porPedir.set(clave, setTimeout(() => { porPedir.delete(clave); revalidar(); }, 250));
}

/**
 * «Carga una vez por sesión, sin parpadeos» (docs/diseno/reglas.md §12).
 *
 * El ÚNICO mecanismo para datos compartidos de la sesión: contadores (mensajes,
 * avisos), opciones de filtros, catálogos. Vive sobre el caché de
 * `dashboard-prefetch-cache` (memoria + almacenamiento de la pestaña, borrado
 * al cerrar sesión), con claves `sesion:…` que no vencen.
 *
 * - Pinta YA lo que se sabe: el valor guardado o, si no hay, el que mandó el
 *   servidor (`inicial`). Nunca arranca en cero para luego saltar.
 * - Pide al servidor solo si no hay nada o si lo guardado tiene más de
 *   `frescoMs`; también al volver a la pestaña pasado ese plazo. Navegar entre
 *   pantallas no vuelve a pedir.
 * - Varias copias del mismo componente (cabecera + barra de abajo) comparten
 *   una sola petición.
 * - Solo vuelve a pintar si el valor cambió de verdad.
 * - Los datos de una cuenta llevan su id en la clave: nunca se ve lo de otra.
 *
 * `revalidar()` fuerza una lectura (tiempo real, «algo cambió»); `poner(v)`
 * aplica un cambio local al instante (por ejemplo, marcar leído).
 */
export function useDatoDeSesion<T>(
  clave: string | null,
  cargar: () => Promise<T>,
  opciones: { inicial?: T; frescoMs?: number | (() => number); sondeoMs?: number } = {},
): { valor: T | undefined; revalidar: () => void; poner: (valor: T) => void } {
  const { inicial, frescoMs = 5 * 60_000, sondeoMs } = opciones;
  const llave = clave ? `${SESSION_KEY_PREFIX}${clave}` : null;
  const cargarRef = useRef(cargar);
  const frescoRef = useRef(frescoMs);
  useEffect(() => { cargarRef.current = cargar; frescoRef.current = frescoMs; });

  // Lo que mandó el servidor con ESTA carga de página es lo más nuevo: entra al
  // caché antes del primer pintado (durante el render, sin avisar), una sola
  // vez por documento. Así la hidratación y lo guardado coinciden y cabecera y
  // barra de abajo arrancan con el mismo número. En las navegaciones dentro de
  // la app el diseño no se vuelve a pedir: `inicial` es el de la carga, y ahí
  // manda lo guardado (que el tiempo real mantiene al día).
  if (llave && inicial !== undefined && typeof window !== "undefined" && !sembradasEnEstaCarga.has(llave)) {
    sembradasEnEstaCarga.add(llave);
    seedDashboardCache(llave, inicial);
  }

  const suscribir = useCallback(
    (avisar: () => void) => (llave ? subscribeDashboardCache(llave, avisar) : () => {}),
    [llave],
  );
  const leer = useCallback(() => {
    if (!llave) return undefined;
    const guardado = getDashboardCache<T>(llave);
    return guardado === null ? inicial : guardado;
  }, [inicial, llave]);
  const leerEnServidor = useCallback(() => inicial, [inicial]);
  const valor = useSyncExternalStore(suscribir, leer, leerEnServidor);

  const revalidar = useCallback(() => {
    if (!llave) return;
    // Cabecera y barra de abajo escuchan los mismos avisos: una sola petición.
    // Si llega otro aviso mientras tanto, se pide UNA vez más al terminar
    // (la que estaba en curso pudo salir antes del cambio).
    if (enVuelo.has(llave)) { repetir.add(llave); return; }
    const correr = () => {
      repetir.delete(llave);
      const promesa = loadDashboardCache<T>(llave, () => cargarRef.current(), { force: true })
        .catch(() => undefined)
        .finally(() => {
          enVuelo.delete(llave);
          if (repetir.has(llave)) correr();
        });
      enVuelo.set(llave, promesa);
    };
    correr();
  }, [llave]);

  const poner = useCallback((nuevo: T) => {
    if (llave) setDashboardCache(llave, nuevo);
  }, [llave]);

  useEffect(() => {
    if (!llave) return;
    const siVencio = () => {
      // Otra copia ya lo está pidiendo: con esa respuesta basta. Llamar a revalidar() pedía lo mismo una segunda vez.
      if (enVuelo.has(llave)) return;
      const edad = Date.now() - dashboardCacheUpdatedAt(llave);
      if (getDashboardCache(llave) === null || edad > (typeof frescoRef.current === "function" ? frescoRef.current() : frescoRef.current)) revalidar();
    };
    siVencio();
    const alVolver = () => { if (document.visibilityState === "visible") siVencio(); };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", siVencio);
    // Sondeo opcional mientras la pestaña se ve (red de seguridad del tiempo real).
    const sondeo = sondeoMs ? window.setInterval(() => { if (document.visibilityState === "visible") siVencio(); }, sondeoMs) : null;
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", siVencio);
      if (sondeo !== null) window.clearInterval(sondeo);
    };
  }, [llave, revalidar, sondeoMs]);

  return { valor, revalidar, poner };
}
