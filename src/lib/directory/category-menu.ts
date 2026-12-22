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
  /** 0 = category of the heading, 1 = inside the category above it. */
  depth: number;
  label: string;
  /** Null for a title over its children. */
  href: string | null;
  icon: LucideIcon | null;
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
    items: h.rows.map((r): MenuItem => {
      const base = { key: r.key, depth: r.depth };
      if (r.type === "title") return { ...base, label: r.label[l], href: null, icon: null, words: "" };
      const icon = treeRowIcon(r.row, h.id);
      if (r.type === "service") return { ...base, label: getCategoryLabel(r.service, locale), href: rutaDeBusqueda({ categoria: r.service }), icon, services: [r.service], words: "" };
      return { ...base, label: r.label[l], href: r.href, icon, section: r.section, services: r.services, words: [r.label[l], SECTION_LABELS[r.section]?.[l] ?? "", ...((r.row.link && subcategoryByKey(r.row.link)?.aliases) || []), ...r.services.map((id) => getCategoryLabel(id, locale))].join(" ") };
    }),
  }));
}
