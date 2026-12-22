/**
 * Matching a typed name with a business name (businesses-block.tsx). Pure. Same normalisation as dir_places.name_normalized
 * (dir_normalize): «McDonald's» is stored as «mcdonald s».
 */
const norm = (value: string) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** The words the person typed: at most 5, of two letters or more (only the typed text is limited, never the name). */
export const typedNameWords = (text: string): string[] => norm(text).split(" ").filter((word) => word.length >= 2).slice(0, 5);

/** «mcdonalds» also finds «mcdonald s» (the apostrophe is a space in the stored name). */
const spellings = (word: string): string[] => word.length >= 5 && word.endsWith("s") ? [word, `${word.slice(0, -1)} s`] : [word];

/** LIKE patterns of a word over name_normalized; letters, digits and one space only, safe inside a PostgREST `or`. */
export const namePatterns = (word: string): string[] => spellings(word).map((text) => `%${text}%`);

/** The whole name, however long, has every typed word. */
export function nameHasWords(name: string, words: readonly string[]): boolean {
  const full = norm(name);
  return words.every((word) => spellings(word).some((text) => full.includes(text)));
}

/** The typed text for the section reader, which has no spelling variants: «mcdonalds» as «mcdonald s» when that is how it is stored. */
export function asStoredText(text: string, words: readonly string[], storedNames: readonly string[]): string {
  if (!storedNames.length || words.every((word) => storedNames.some((name) => name.includes(word)))) return text;
  return words.map((word) => spellings(word).find((option) => storedNames.some((name) => name.includes(option))) ?? word).join(" ");
}
