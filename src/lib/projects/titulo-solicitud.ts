// The title of a request (QA prod 2026-12-21, rule «textos nunca cortados»): it is never stored cut with «…». The first
// sentence of what the person asked is kept whole up to PROJECT_TITLE_MAX_LENGTH (room for any normal first sentence;
// the description itself is at most 300); only a longer one ends on its last whole word, without an ellipsis. The lists
// wrap the title.
export const PROJECT_TITLE_MAX_LENGTH = 160;

/** Up to `max` characters, ending on a whole word and without an ellipsis. */
export function limitarSinCortarPalabras(text: string, max: number): string {
  const clean = text.trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max + 1).replace(/\s+\S*$/, "").replace(/[\s,;:—–-]+$/, "").trimEnd();
  return cut.length >= 6 ? cut : clean.slice(0, max).trimEnd();
}

export function deriveTitle(serviceLabel: string, description: string): string {
  // El título es la primera frase de lo que pidió; el servicio ya va aparte en
  // la tarjeta, y anteponerlo repetía la categoría y la descripción dos veces.
  const firstSentence = description.split(/[.\n!?]/)[0]?.trim() ?? "";
  if (firstSentence.length < 6) return limitarSinCortarPalabras(serviceLabel, PROJECT_TITLE_MAX_LENGTH);
  const snippet = limitarSinCortarPalabras(firstSentence, PROJECT_TITLE_MAX_LENGTH);
  return snippet.charAt(0).toUpperCase() + snippet.slice(1);
}
