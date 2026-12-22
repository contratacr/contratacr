"use client";

import { useMemo, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale } from "next-intl";
import { cn } from "@/lib/utils";
import { getCategoryGroupLabel, getCategoryLabel, normalizeCategoryGroupId, sortCategoryGroups, type CategoryItem } from "@/lib/data/categories";
import { categoryIcon, treeGroupIcon } from "@/lib/visuals/section-visuals";
import { rowIconTono } from "@/lib/visuals/row-icon";

export type CategoryPickerGroup = {
  id: string;
  label?: string;
  sortOrder?: number;
  items: (CategoryItem & { groupId?: string; groupLabel?: string })[];
};

/** Frame and rows of the framed list; the search results of a picker use the same ones. */
export const PICKER_FRAME = "overflow-hidden rounded-2xl border border-[#d7e1ea] bg-white";
export const PICKER_ROW = "min-h-[58px] border-b border-[#eef2f6] px-4 last:border-b-0 active:bg-[#f1f9fc]";

export function CategoryGroupPicker({
  groups,
  activeGroupId,
  onActiveGroupChange,
  onSelect,
  selectedId,
  backLabel = "Volver",
  hideBack = false,
  countLabel,
  optionAction,
  className,
  groupClassName,
  optionClassName,
  framed = false,
}: {
  groups: CategoryPickerGroup[];
  activeGroupId: string | null;
  onActiveGroupChange: (id: string | null) => void;
  onSelect: (id: string) => void;
  selectedId?: string;
  backLabel?: string;
  /** La pantalla que lo contiene ya muestra la vuelta atrás (y el nombre de la
   *  categoría) en su propia barra de título: aquí sobraría repetirla. */
  hideBack?: boolean;
  countLabel?: (count: number) => string;
  optionAction?: ReactNode;
  className?: string;
  groupClassName?: string;
  optionClassName?: string;
  /** One bordered list with a line between rows, like Categorías, for a screen that does not already draw the frame. */
  framed?: boolean;
}) {
  const locale = useLocale();
  const normalizedGroups = useMemo(() => {
    const byId = new Map<string, CategoryPickerGroup>();
    for (const group of groups) {
      const id = normalizeCategoryGroupId(group.id, group.label);
      const existing = byId.get(id);
      if (existing) existing.items.push(...group.items);
      else byId.set(id, { ...group, id, items: [...group.items] });
    }
    return sortCategoryGroups(Array.from(byId.values()));
  }, [groups]);
  const activeGroup = activeGroupId ? normalizedGroups.find((g) => g.id === activeGroupId) ?? null : null;

  if (activeGroup) {
    return (
      <div className={cn("flex flex-col", className)}>
        {/* La vuelta atrás dice ADEMÁS dónde estás: «‹ Hogar» resuelve las dos
            preguntas de golpe (en qué categoría entré y cómo salgo). Antes decía
            «Volver a servicios», que se confundía con la sección Servicios y no
            daba ninguna pista del lugar. */}
        {!hideBack && <button
          type="button"
          onClick={() => onActiveGroupChange(null)}
          aria-label={backLabel}
          className="mb-1 flex w-full items-center gap-1.5 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-[#EBF5FB]"
        >
          <ChevronLeft className="h-5 w-5 shrink-0 text-[#009FD9]" />
          <span className="min-w-0 break-words text-[15px] font-bold text-[#162543]">
            {activeGroup.label ?? getCategoryGroupLabel(activeGroup.id, locale)}
          </span>
        </button>}
        <div className={cn("grid grid-cols-1", framed && PICKER_FRAME)}>
          {activeGroup.items.map((item) => {
            const Icono = categoryIcon(item.id);
            return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={cn(
                "flex w-full items-center gap-3 px-3 py-2.5 text-left text-[15px] font-semibold leading-snug transition-colors",
                framed ? PICKER_ROW : "rounded-lg",
                selectedId === item.id
                  ? "bg-[#EBF5FB] text-[#009FD9]"
                  : "text-[#162543] hover:bg-[#f9fafb] hover:text-[#0089bb]",
                optionClassName
              )}
            >
              <span className={rowIconTono("hielo", "sm")}><Icono className="h-[18px] w-[18px]" aria-hidden /></span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{getCategoryLabel(item.id, locale)}</span>
              {optionAction}
            </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className={cn("grid grid-cols-1", framed && PICKER_FRAME, className)}>
      {normalizedGroups.map((group) => {
        const IconoFamilia = treeGroupIcon(group.id);
        return (
        <button
          key={group.id}
          type="button"
          onClick={() => onActiveGroupChange(group.id)}
          className={cn(
            "flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-[#f9fafb] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9]/20",
            framed ? PICKER_ROW : "rounded-lg",
            groupClassName
          )}
        >
          <span className={rowIconTono("hielo", "sm")}>
            <IconoFamilia className="h-[18px] w-[18px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold leading-snug text-[#162543] [overflow-wrap:anywhere]">
              {group.label ?? getCategoryGroupLabel(group.id, locale)}
            </span>
            <span className="mt-0.5 block text-xs text-[#68778d]">
              {countLabel ? countLabel(group.items.length) : `${group.items.length}`}
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-[#009FD9]" />
        </button>
        );
      })}
    </div>
  );
}
