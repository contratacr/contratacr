/**
 * LA FLECHA VUELVE A LA GUÍA (dueño, 2026-12-30). Quien sale de una guía hacia una sección o una página vuelve, con atrás,
 * a la misma guía. No cambia ninguna dirección: se anota en las entradas del historial, que el navegador guarda también
 * al ir a otra página y volver.
 */
const ORIGEN = "ccrGuia";
const DESTINO = "ccrDesdeGuia";

const estado = () => (window.history.state ?? {}) as Record<string, unknown>;
const escribir = (nuevo: Record<string, unknown>) => window.history.replaceState(nuevo, "", window.location.href);

/** Antes de salir: la pantalla que queda detrás recuerda la guía ("" = la lista de guías). */
export function anotarSalidaDeGuia(guia: string): void {
  escribir({ ...estado(), [ORIGEN]: guia });
}

/** La guía anotada en esta entrada (se gasta al leerla), o null. */
export function tomarGuiaPendiente(): string | null {
  const actual = estado();
  const guia = actual[ORIGEN];
  if (typeof guia !== "string") return null;
  const resto = { ...actual };
  delete resto[ORIGEN];
  escribir(resto);
  return guia;
}

/** La sección recién abierta desde una guía: su flecha da un paso atrás. */
export function anotarDestinoDeGuia(): void {
  escribir({ ...estado(), [DESTINO]: true });
}

export const vieneDeUnaGuia = (): boolean => estado()[DESTINO] === true;
