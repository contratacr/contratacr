import type { LucideIcon } from "lucide-react";
import { rutaDeBusqueda } from "@/lib/buscar-url";
import { getAllCategories, getCategoryLabel } from "@/lib/data/categories";
import { idiomaDe } from "@/lib/prefijo-de-idioma";
import { treeRowIcon } from "@/lib/visuals/category-tree-icons";
import { treeGroupIcon } from "@/lib/visuals/section-visuals";
import { categoryMenu, SECTION_LABELS } from "./group-tree";
import { subcategoryByKey } from "./place-subcategories";

/**
 * The category menu ready to draw (names, icons and links of group-tree.ts categoryMenu). /servicios, the desktop menu,
 * «Más categorías» and the footer read this one list, so they show the same tree, names and order.
 */
export type MenuItem = {
  key: string;
  label: string;
  href: string;
  icon: LucideIcon;
  /** Service ids of the catalogue this category lists: its own, or the ones merged in a business category. */
  services?: readonly string[];
  /** Section of a place view. */
  section?: string;
  /** Other words for the same view («Floristerías»): search only, never shown. */
  words: string;
};
export type MenuGroup = { id: string; label: string; Icon: LucideIcon; items: MenuItem[] };

/** Address of a heading: /servicios opened on it. */
export const headingHref = (id: string) => `/servicios?grupo=${id}`;

export function menuGroups(enabled: readonly string[], locale: string): MenuGroup[] {
  const l = idiomaDe(locale);
  // A heading without anything to open yet (Medios, Organizaciones religiosas, Sabor local) is not drawn until it has something.
  return categoryMenu(getAllCategories(), enabled).filter((h) => h.rows.length > 0).map((h) => ({
    id: h.id,
    label: h.label[l],
    Icon: treeGroupIcon(h.id),
    // One flat list, every icon on the same line (owner 2026-12-22). The tree's levels only give the order, so a title without a
    // page of its own is left out: without the indent it would seem to cover every row below it.
    items: h.rows.flatMap((r): MenuItem[] => {
      if (r.type === "title") return [];
      const base = { key: r.key };
      const icon = treeRowIcon(r.row, h.id);
      if (r.type === "service") return [{ ...base, label: getCategoryLabel(r.service, locale), href: rutaDeBusqueda({ categoria: r.service }), icon, services: [r.service], words: "" }];
      return [{ ...base, label: r.label[l], href: r.href, icon, section: r.section, services: r.services, words: [r.label[l], SECTION_LABELS[r.section]?.[l] ?? "", ...((r.row.link && subcategoryByKey(r.row.link)?.aliases) || []), ...r.services.map((id) => getCategoryLabel(id, locale))].join(" ") }];
    }),
  }));
}
