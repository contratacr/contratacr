/**
 * A value for `.ilike()` that matches itself and nothing else: the wildcards of LIKE (`%`, `_`) and its escape character
 * are escaped. PostgREST also reads `*` as "any text" and has no escape for it, so a value with `*` cannot be matched
 * exactly with a pattern: `hasPatternStar` says so and the caller compares with `.eq()`.
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

export function hasPatternStar(value: string): boolean {
  return value.includes("*");
}
