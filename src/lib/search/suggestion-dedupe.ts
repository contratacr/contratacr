// ONE ENTRY PER CONCEPT in every search suggestion list (owner, 2026-12-07): «Farmacia» and «Farmacias» are the same
// thing, and so are a professional-service category and a directory place category with the same meaning
// («Veterinaria» / «Veterinarias»). Client-safe and dependency-free: the navbar, the app search entry and the
// suggestions endpoint share it.

function stripAccents(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Spanish/English plural -> singular for one lower-case, accent-free word. Only used to compare, never shown. */
function singularWord(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith("es") && word.length > 4 && !/[aeiou]/.test(word[word.length - 3])) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss") && /[aeiou]/.test(word[word.length - 2])) return word.slice(0, -1);
  return word;
}

/** Accent-, case-, spacing- and plural-insensitive identity of a suggestion label. */
export function suggestionConceptKey(label: string): string {
  return stripAccents(label)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map(singularWord)
    .join(" ");
}

/**
 * Keeps one item per concept, in the position of the first one. Among duplicates the item the caller marks as
 * canonical (`isCanonical`, e.g. the catalogue / directory name) is the one shown; otherwise the first stays.
 */
export function dedupeSuggestionsByConcept<T>(items: readonly T[], label: (item: T) => string, isCanonical?: (item: T) => boolean): T[] {
  const slot = new Map<string, number>();
  const out: T[] = [];
  for (const item of items) {
    const key = suggestionConceptKey(label(item));
    if (!key) { out.push(item); continue; }
    const at = slot.get(key);
    if (at === undefined) { slot.set(key, out.length); out.push(item); continue; }
    if (isCanonical && !isCanonical(out[at]) && isCanonical(item)) out[at] = item;
  }
  return out;
}
