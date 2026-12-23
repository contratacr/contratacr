import { getCategoryLabel } from "@/lib/data/categories";
import { categoryIds, type FeedFacets } from "@/lib/marketplace/feed";
import { opcionesUtiles } from "@/lib/marketplace/filtros-por-volumen";

/** The values of a group worth offering (opcionesUtiles), plus the chosen one; none when there are fewer than two and nothing is chosen. */
export function offered(counts: Record<string, number> | undefined, base: number | undefined, chosen: string | null): string[] {
  const useful = opcionesUtiles(counts, base ?? 0);
  if (!chosen) return useful.length > 1 ? useful : [];
  return useful.includes(chosen) ? useful : [...useful, chosen];
}

/** «Categoría» of a board: the categories shown with the same name are one option, whose value is their ids joined by commas. */
export function opcionesDeCategoria(facets: FeedFacets | undefined, value: string, locale: string): { options: { value: string; label: string }[]; chosen: string | null } {
  const lang = locale;
  const chosenIds = value === "all" ? [] : categoryIds(value);
  const byName = new Map<string, { ids: string[]; label: string; count: number }>();
  for (const id of new Set([...Object.keys(facets?.categoria ?? {}), ...chosenIds])) {
    const label = getCategoryLabel(id, locale), name = label.trim().toLocaleLowerCase(lang);
    const same = byName.get(name) ?? { ids: [], label, count: 0 };
    same.ids.push(id);
    same.count += facets?.categoria[id] ?? 0;
    byName.set(name, same);
  }
  const merged = [...byName.values()].map((x) => ({ value: x.ids.sort().join(","), label: x.label, count: x.count, on: x.ids.some((id) => chosenIds.includes(id)) }));
  const chosen = merged.find((x) => x.on)?.value ?? null;
  const shown = offered(Object.fromEntries(merged.map((x) => [x.value, x.count])), facets?.base.categoria, chosen);
  return { chosen, options: merged.filter((x) => shown.includes(x.value)).map((x) => ({ value: x.value, label: x.label })).sort((a, b) => a.label.localeCompare(b.label, lang)) };
}
