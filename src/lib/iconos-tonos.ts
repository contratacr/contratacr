// Los dos tonos del icono mejorado (dueño, 2026-12-16): «cielo» es el degradado vivo de «Ofrezco servicios» y «hielo» el
// pálido de «Busco servicios», las dos tarjetas de «¿Cómo quiere empezar?». Los degradados viven una sola vez en
// globals.css (--ccr-tono-cielo / --ccr-tono-hielo).
//
// Regla (dueño, 2026-12-21): UN tono por papel, sin alternar. «hielo» es el tono de TODA fila, menú y cuadrícula
// (menús, «Explorar», «Yo», Mi panel, asistente, Herramientas, ajustes, categorías y secciones). «cielo» solo en los
// pocos puntos de énfasis, puesto a mano en la pantalla: «Ofrezco servicios» del registro, pantallas de éxito y la única
// entrada destacada donde la hay (la puerta «Ofrecer servicios» de Mi panel).
// Sin imports: lo usan piezas de servidor y de cliente.

export type TonoIcono = "cielo" | "hielo";

/** Tono de énfasis: solo donde la regla lo permite (ver arriba). */
export const TONO_ENFASIS: TonoIcono = "cielo";

/** Clase de la caja con su tono: la base `.ccr-caja-icono` (hielo) y el modificador `.ccr-tono-cielo`. */
export function claseTono(tono: TonoIcono = "hielo"): string {
  return tono === "cielo" ? "ccr-caja-icono ccr-tono-cielo" : "ccr-caja-icono";
}
