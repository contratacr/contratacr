import { getCategoryGroupLabel } from "@/lib/data/categories";
import { idiomaDe } from "@/lib/prefijo-de-idioma";
import { PLACES_GROUP_LABEL, TREE_GROUP_IDS, treeGroupLabel, treeGroupOfService, treeServiceOrder } from "./group-tree";
import { isBusinessServiceId } from "./service-business-sections";

type Item = { id: string; groupId?: string | null };
export type PickerGroup<T> = { id: string; label: string; sortOrder: number; items: T[] };

/** Id of the group of business types in a service picker: always apart from the service divisions. */
export const PICKER_BUSINESS_GROUP = "lugares";

export function pickerGroupId(item: Item, directoryOn: boolean): string {
  if (!directoryOn) return item.groupId ?? "";
  return isBusinessServiceId(item.id) ? PICKER_BUSINESS_GROUP : treeGroupOfService(item.id, item.groupId);
}
export function pickerGroupLabel(groupId: string, locale: string, directoryOn: boolean): string {
  if (directoryOn && groupId === PICKER_BUSINESS_GROUP) return PLACES_GROUP_LABEL[idiomaDe(locale)];
  return (directoryOn && treeGroupLabel(groupId, locale)) || getCategoryGroupLabel(groupId, locale);
}

/**
 * The groups of a service picker (registration, my services, publish a request). Directory on: the divisions of the group
 * tree, same names and order as Categorías, and the business types (an account registered as a restaurant or a vet keeps
 * its category) in a last group of their own. Directory off: the catalogue groups, in catalogue order.
 */
export function pickerGroups<T extends Item>(items: readonly T[], directoryOn: boolean, locale: string): PickerGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const id = pickerGroupId(item, directoryOn);
    groups.set(id, [...(groups.get(id) ?? []), item]);
  }
  const rank = (id: string) => { const i = TREE_GROUP_IDS.indexOf(id); return i >= 0 ? i : id === PICKER_BUSINESS_GROUP ? 999 : 500; };
  const ids = directoryOn ? [...groups.keys()].sort((a, b) => rank(a) - rank(b)) : [...groups.keys()];
  return ids.map((id, i) => ({
    id,
    label: pickerGroupLabel(id, locale, directoryOn),
    sortOrder: i,
    items: directoryOn ? [...groups.get(id)!].sort((a, b) => treeServiceOrder(a.id) - treeServiceOrder(b.id)) : groups.get(id)!,
  }));
}
