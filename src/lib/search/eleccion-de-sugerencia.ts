/**
 * Elegir una sugerencia del buscador REEMPLAZA lo escrito (dueño, 2026-12-21, app de iPhone en producción): tras escribir
 * «rante» y tocar «Restaurantes y comida», el campo quedó en «ranteRestaurantes y comida». En iOS lo escrito seguía como
 * texto en composición (teclado predictivo/autocorrección) cuando el toque puso el rótulo; al pasar el foco al otro
 * campo, el teclado confirmó esa composición y la pegó delante del rótulo, y ese cambio además borraba el servicio
 * elegido. El foco sigue pasando directo al otro campo (eso confirma la composición) y, por un momento, quien llama
 * descarta con esta función el eco tardío del teclado.
 */
export type Eleccion = { label: string; at: number };

/** Margen en el que un cambio que llega del teclado tras elegir se trata como eco y no como una edición. */
export const VENTANA_ECO_MS = 800;

/**
 * Lo que debe quedar en el campo cuando llega `entrante` poco después de elegir: el rótulo elegido si `entrante` es el
 * rótulo con lo escrito pegado (antes o después), o null si es una edición de verdad (o ya pasó el margen).
 */
export function valorTrasEleccion(entrante: string, eleccion: Eleccion | null, ahora: number = Date.now(), ventanaMs = VENTANA_ECO_MS): string | null {
  if (!eleccion || !eleccion.label || ahora - eleccion.at > ventanaMs) return null;
  if (entrante === eleccion.label) return null;
  return entrante.length > eleccion.label.length && entrante.includes(eleccion.label) ? eleccion.label : null;
}

/** The pick, stamped now (kept out of the component so its handlers stay free of clock reads). */
export function nuevaEleccion(label: string, ahora: number = Date.now()): Eleccion {
  return { label, at: ahora };
}
