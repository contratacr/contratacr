"use client";
import { useState } from "react";
import { useLocale } from "next-intl";
import { ChipSheet, FiltersButton, FiltersColumn, FiltersSidebar, OptionContent, SheetFooter, SheetGroup, sheetOption } from "@/components/directory/result-chips";
import { PROVINCES } from "@/lib/data/cr-geography";
import { getCategoryLabel } from "@/lib/data/categories";
import { grupoParte } from "@/lib/marketplace/filtros-por-volumen";
import type { FeedFacets } from "@/lib/marketplace/feed";

export type BoardFilterOption = { value: string; label: string; /** Value of the data-* hook when it differs from `value`. */ hook?: string };
export type BoardFilterGroup = {
  id: string;
  title: string;
  /** Name of the data attribute on each option («data-category-option»). */
  attr: string;
  value: string;
  options: BoardFilterOption[];
  onChange: (value: string) => void;
  /** The value that means «no filter». */
  none: string;
};

/** The groups of a board, the same in the phone sheet and in the computer column. Every tap applies at once. */
function BoardFilterGroups({ groups }: { groups: BoardFilterGroup[] }) {
  return (
    <>
      {groups.map((group) => (
        <SheetGroup key={group.id} id={group.id} title={group.title}>
          {group.options.map((option) => {
            const active = group.value === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                // Tapping the chosen option again removes it.
                onClick={() => group.onChange(active ? group.none : option.value)}
                className={sheetOption(active)}
                {...{ [group.attr]: option.hook ?? option.value }}
              >
                <OptionContent checked={active}>{option.label}</OptionContent>
              </button>
            );
          })}
        </SheetGroup>
      ))}
    </>
  );
}

/** Computers (owner 2026-12-22): the filters of a board in the searches' own left column, always open, without a button. */
export function BoardFiltersColumn({ groups, activeCount, onClear }: { groups: BoardFilterGroup[]; activeCount: number; onClear?: () => void }) {
  const en = useLocale() === "en";
  return (
    <FiltersColumn className="lg:pt-4">
      <FiltersSidebar
        title={en ? "Filters" : "Filtros"}
        clear={onClear ? <button type="button" data-filters-clear onClick={onClear} className="text-[13px] font-bold text-[#007fae] hover:underline">{en ? "Clear" : "Limpiar"}{activeCount > 0 ? ` (${activeCount})` : ""}</button> : undefined}
      >
        <BoardFilterGroups groups={groups} />
      </FiltersSidebar>
    </FiltersColumn>
  );
}

/**
 * Widths of a board that shows the column. From 1280 px: filters, list and detail. From 1024 to 1279 px: filters and list,
 * like the searches, which leave their map out there; a row then opens the publication's own page, as on phones.
 */
export const BOARD_COLUMNS = {
  /** Same left edge as the searches; capped so the lines of the detail stay readable on very wide screens. */
  width: "min-h-16 max-w-[1536px] lg:px-8",
  body: "lg:max-w-[1536px] lg:px-8 lg:flex lg:gap-5",
  frame: "lg:order-2 lg:min-w-0 lg:flex-1",
  grid: "xl:grid xl:grid-cols-[340px_minmax(0,1fr)] min-[90rem]:grid-cols-[380px_minmax(0,1fr)]",
  /** Without the detail beside it no row looks chosen, and its title's link covers the row. */
  list: "lg:max-xl:!border-r-0 lg:max-xl:[&_[data-marketplace-row]]:shadow-none lg:max-xl:[&_[data-marketplace-row]:not(:hover)]:bg-white lg:max-xl:[&_[data-marketplace-row]>button]:hidden lg:max-xl:[&_[data-marketplace-row]_h2_a]:pointer-events-auto",
  detail: "hidden min-w-0 xl:block xl:h-full xl:min-h-0",
} as const;

/**
 * The ONE «Filtros» button of Empleos, Promociones and Solicitudes (owner 2026-12-10), on phones and tablets: the same
 * button and sheet as the directory results (computers: BoardFiltersColumn). Every tap applies at once; «Ver N resultados» only closes the sheet.
 */
export function BoardFilters({ kind, groups, activeCount, total, onClear, compact = false }: {
  /** Icon only, beside the search field. */
  compact?: boolean;
  kind: string;
  groups: BoardFilterGroup[];
  activeCount: number;
  /** Results with the current filters; undefined while they load. */
  total: number | undefined;
  /** Missing = nothing to clear. */
  onClear?: () => void;
}) {
  const en = useLocale() === "en";
  const [open, setOpen] = useState(false);
  const title = en ? "Filters" : "Filtros";
  const count = total == null ? null : String(total).replace(/\B(?=(\d{3})+(?!\d))/g, en ? "," : ".");
  const see = count == null
    ? (en ? "Show results" : "Ver resultados")
    : en ? `Show ${count} ${total === 1 ? "result" : "results"}` : `Ver ${count} ${total === 1 ? "resultado" : "resultados"}`;
  return (
    <>
      <FiltersButton kind={kind} count={activeCount} label={title} compact={compact} onOpen={() => setOpen(true)} />
      {open && (
        <ChipSheet title={title} onClose={() => setOpen(false)} footer={<SheetFooter clear={en ? "Clear" : "Limpiar"} onClear={onClear} seeLabel={see} onSee={() => setOpen(false)} />}>
          <BoardFilterGroups groups={groups} />
        </ChipSheet>
      )}
    </>
  );
}

/** «Categoría», only if it splits the results or is already chosen (`force`: always, when there is any publication). */
export function categoryGroup(facets: FeedFacets | undefined, value: string, onChange: (value: string) => void, locale: string, force = false): BoardFilterGroup[] {
  const active = value !== "all";
  if (!active && !(force ? Object.keys(facets?.categoria ?? {}).length > 0 : grupoParte(facets?.categoria, facets?.total ?? 0))) return [];
  const en = locale === "en";
  const ids = [...new Set([...Object.keys(facets?.categoria ?? {}), ...(active ? [value] : [])])];
  const options = ids.map((id) => ({ value: id, label: getCategoryLabel(id, locale) })).sort((a, b) => a.label.localeCompare(b.label, en ? "en" : "es"));
  return [{ id: "category", title: en ? "Category" : "Categoría", attr: "data-category-option", value, none: "all", onChange, options: [{ value: "all", label: en ? "Any category" : "Cualquier categoría" }, ...options] }];
}

/** «Zona»: provinces with publications. It writes the same place filter as the search field (`force`: always, when any has a place). */
export function zoneGroup(facets: FeedFacets | undefined, location: string, onChange: (location: string) => void, locale: string, force = false): BoardFilterGroup[] {
  const typed = location.trim();
  if (!typed && !(force ? Object.keys(facets?.zona ?? {}).length > 0 : grupoParte(facets?.zona, facets?.total ?? 0))) return [];
  const en = locale === "en";
  const chosen = PROVINCES.find((p) => p.name.toLocaleLowerCase("es-CR") === typed.toLocaleLowerCase("es-CR"));
  const options: BoardFilterOption[] = PROVINCES
    .filter((p) => (facets?.zona[p.name] ?? 0) > 0 || p.id === chosen?.id)
    .map((p) => ({ value: p.name, label: p.name, hook: p.id }));
  // A place typed in the search that is not a province (a canton) also shows as chosen.
  if (typed && !chosen) options.unshift({ value: typed, label: typed });
  return [{ id: "province", title: en ? "Area" : "Zona", attr: "data-province-option", value: chosen?.name ?? typed, none: "", onChange, options: [{ value: "", label: en ? "Whole country" : "Todo el país", hook: "all" }, ...options] }];
}

/**
 * A group with fixed values (experience, job type...): only the values with publications, plus the chosen one.
 * `always` (production's job chips): the group always shows, with every value in its fixed order.
 */
export function valueGroup({ id, title, attr, counts, total, value, values, allLabel, label, onChange, always = false }: {
  id: string; title: string; attr: string; counts: Record<string, number> | undefined; total: number; value: string;
  values: string[]; allLabel: string; label: (value: string) => string; onChange: (value: string) => void; always?: boolean;
}): BoardFilterGroup[] {
  if (!always && value === "all" && !grupoParte(counts, total)) return [];
  const shown = always ? values : values.filter((v) => (counts?.[v] ?? 0) > 0 || v === value);
  return [{ id, title, attr, value, none: "all", onChange, options: [{ value: "all", label: allLabel }, ...shown.map((v) => ({ value: v, label: label(v) }))] }];
}

/**
 * «Fecha», with production's options. Like production (conFiltroDeFecha) it is offered only once the board has volume;
 * if it arrives already set, it shows so it can be removed.
 */
export function dateGroup({ show, title, value, onChange, labels }: {
  show: boolean; title: string; value: string; onChange: (value: string) => void; labels: [string, string, string, string];
}): BoardFilterGroup[] {
  if (!show && value === "all") return [];
  return [{ id: "date", title, attr: "data-date-option", value, none: "all", onChange, options: [{ value: "all", label: labels[0] }, { value: "1", label: labels[1] }, { value: "7", label: labels[2] }, { value: "30", label: labels[3] }] }];
}
