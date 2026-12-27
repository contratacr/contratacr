import { placeViewLabel } from "@/lib/directory/group-tree";

// bbox («Buscar en esta zona») is where the person looks, not a filter of the panel: it does not count on «Filtros».
const NOT_FILTERS = ["q", "sort", "cursor", "page", "lat", "lng", "bbox"];
type Values = Record<string, string | undefined>;

/**
 * What the search bar already says in a list of businesses: the category that was searched (Veterinarias, Pizza, Sodas) and its place. The same rule as the
 * professionals' «Filtros» (owner 2026-12-27: a search alone opened with «1» and «Limpiar» on). «Limpiar» keeps them.
 */
export const searchedKeys = (section: string, values: Values): string[] => [...(placeViewLabel(section, values) ? ["kind", "cuisine", "soda"] : []), "province", "canton"];
const on = (values: Values, but: readonly string[]) => Object.entries(values).filter(([k, v]) => !!v && !NOT_FILTERS.includes(k) && !but.includes(k)).length;
/** The number on «Filtros». */
export const filtersOn = (section: string, values: Values): number => on(values, searchedKeys(section, values));
/** Everything that makes the list shorter, the category and the place included: an empty page offers to take it all off. */
export const narrowedBy = (values: Values): number => on(values, []);
