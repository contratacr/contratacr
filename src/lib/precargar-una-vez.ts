import { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";

/**
 * Precarga de rutas UNA vez por sesión (cada cinco minutos como mucho, lo que dura el armazón en el caché del
 * enrutador: `staleTimes.dynamic` en next.config.ts).
 *
 * La cabecera y la barra de abajo se vuelven a montar con cada pantalla y precargaban sus destinos en cada montaje.
 * Además de repetir peticiones, una precarga nueva reemplazaba la página ya visitada por su versión a medias: al
 * volver atrás a la búsqueda reaparecía su esqueleto entero («Carga una vez por sesión, sin parpadeos»,
 * docs/diseno/reglas.md §12).
 */
const precargadas = new Map<string, number>();
const VIGENCIA_MS = 5 * 60_000;

export function yaPrecargada(ruta: string): boolean {
  return Date.now() - (precargadas.get(ruta) ?? 0) < VIGENCIA_MS;
}

/** Marca una ruta como ya cargada en esta sesión (la persona acaba de estar en ella). */
export function marcarPrecargada(ruta: string) {
  precargadas.set(ruta, Date.now());
}

type Precargador = { prefetch: (href: string, options?: { kind: PrefetchKind }) => void };

/** `completa`: the whole screen and its code, not only its frame. For Mi panel, which must open at once (owner 2026-12-22). */
export function precargarUnaVez(router: Precargador, ruta: string, completa = false) {
  if (yaPrecargada(ruta)) return;
  precargadas.set(ruta, Date.now());
  if (completa) router.prefetch(ruta, { kind: PrefetchKind.FULL });
  else router.prefetch(ruta);
}
