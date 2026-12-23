import { directorySectionHref, directorySectionQuery, type DirectoryLocation } from "@/lib/search/directory-search";
import { prepareDirectoryText, type SearchVertical } from "./search-schemas";

/** What is left of the text for the section's search; empty: the text only names the section («restaurante»). */
export const sectionSearchText = (section: string, text: string): string => prepareDirectoryText(text, section as SearchVertical).text;

/** `?vista=lista`: a section page that opens on its list instead of the map (phones). */
export const OPEN_LIST = { vista: "lista" } as const;

/**
 * «Ver los N resultados» of a search in /buscar (QA 2026-12-22): the section page with the words the person typed, the place
 * and the filters that were on, open on the list. The typed words go as they are only when the section page reads them as
 * the search did; words that page would look for literally («almuerzo») go reduced.
 */
export function fullListHref(section: string, text: string, location: DirectoryLocation, filters: Record<string, string | undefined> = {}): string {
  const typed = text.trim().slice(0, 100);
  const [path, query = ""] = directorySectionHref(section, typed, location).split("?");
  const params = new URLSearchParams(query);
  if (typed && sectionSearchText(section, typed) === sectionSearchText(section, directorySectionQuery(section, typed))) params.set("q", typed);
  for (const [key, value] of Object.entries({ ...filters, ...OPEN_LIST })) if (value) params.set(key, value);
  return `${path}?${params.toString()}`;
}
