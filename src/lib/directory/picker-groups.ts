import { getCategoryGroupLabel } from "@/lib/data/categories";
import { TREE_GROUP_IDS, treeGroupLabel, treeGroupOfService, treeServiceOrder } from "./group-tree";

type Item = { id: string; groupId?: string | null };
export type PickerGroup<T> = { id: string; label: string; sortOrder: number; items: T[] };

export function pickerGroupId(item: Item, directoryOn: boolean): string {
  return directoryOn ? treeGroupOfService(item.id, item.groupId) : item.groupId ?? "";
}
export function pickerGroupLabel(groupId: string, locale: string, directoryOn: boolean): string {
  return (directoryOn && treeGroupLabel(groupId, locale)) || getCategoryGroupLabel(groupId, locale);
}

/**
 * The groups of a service picker (registration, categories and services, publish a request). Directory on: the headings of the category
 * tree, same names and order as Categorías; a business type (an account registered as a restaurant or a vet keeps its
 * category) is under its own heading. A heading with nothing to pick is not offered. Directory off: the catalogue groups.
 */
export function pickerGroups<T extends Item>(items: readonly T[], directoryOn: boolean, locale: string): PickerGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const id = pickerGroupId(item, directoryOn);
    groups.set(id, [...(groups.get(id) ?? []), item]);
  }
  const ids = directoryOn ? TREE_GROUP_IDS.filter((id) => groups.has(id)) : [...groups.keys()];
  return ids.map((id, i) => ({
    id,
    label: pickerGroupLabel(id, locale, directoryOn),
    sortOrder: i,
    items: directoryOn ? [...groups.get(id)!].sort((a, b) => treeServiceOrder(a.id) - treeServiceOrder(b.id)) : groups.get(id)!,
  }));
}
