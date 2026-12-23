/** Phrases the speech model invents when nobody speaks (subtitles it learned from videos): they are not what the person said. */
const INVENTADAS = /^(muchas )?gracias por ver( el v[ií]deo| este v[ií]deo)?$|^(thanks|thank you) for watching$|^subt[ií]tulos (realizados |hechos )?por\b|^suscr[ií]bete( al canal)?$|amara\.org/i;

export const DICTADO_MAX = 4000;
export function limpiarDictado(texto: unknown): string {
  const t = typeof texto === "string" ? texto.replace(/\s+/g, " ").trim() : "";
  return !t || INVENTADAS.test(t.replace(/[.!¡]+/g, "").trim()) ? "" : t.slice(0, DICTADO_MAX);
}
