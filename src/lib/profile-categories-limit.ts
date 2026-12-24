/**
 * A profile has a CATEGORY level (what the account is: catalogue ids in `professionals.professions`) and a SERVICES level
 * (what it does inside each one, with its price: `professionals.services`). A profile may hold at most this many
 * categories. Profiles that already had more keep them and can still edit or remove; they just cannot grow.
 * Shared by the panel editor, the registration form and route, and the assistant flow.
 */
export const MAX_PROFILE_CATEGORIES = 5;

export const CATEGORY_LIMIT_MESSAGE = {
  es: `Puede tener hasta ${MAX_PROFILE_CATEGORIES} categorías. Quite una para agregar otra.`,
  en: `You can have up to ${MAX_PROFILE_CATEGORIES} categories. Remove one to add another.`,
} as const;

function distinct(ids: readonly unknown[] | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const id of ids ?? []) if (typeof id === "string" && id.trim()) out.add(id.trim());
  return out;
}

export function distinctCategoryCount(ids: readonly unknown[] | null | undefined): number {
  return distinct(ids).size;
}

/** May one more category be added to this list? */
export function canAddCategory(current: readonly unknown[] | null | undefined): boolean {
  return distinctCategoryCount(current) < MAX_PROFILE_CATEGORIES;
}

/**
 * Is this save allowed? Rejected only when it INCREASES the number of distinct categories above the limit: an account that
 * already has 12 can still edit, reorder, swap one for another or remove.
 */
export function categoriesChangeAllowed(
  current: readonly unknown[] | null | undefined,
  next: readonly unknown[] | null | undefined,
): boolean {
  const after = distinctCategoryCount(next);
  return after <= MAX_PROFILE_CATEGORIES || after <= distinctCategoryCount(current);
}
