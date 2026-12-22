import { SECTION_LABELS } from "./group-tree";
import { placeSectionById } from "./place-verticals";

/** Visible name of a directory vertical ("beauty"): the one name of its section (group-tree.ts SECTION_LABELS). `fallback`:
 * the name the row carries (dir_verticals), for an id that is not a section. */
export function verticalName(verticalId: string, en: boolean, fallback = ""): string {
  const label = SECTION_LABELS[placeSectionById(verticalId)?.section ?? ""];
  return label ? (en ? label.en : label.es) : fallback;
}
