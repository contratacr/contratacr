"use client";
import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { IconBadge } from "@/lib/visuals/section-icon";
import { sectionIcon } from "@/lib/visuals/section-visuals";
import { cn } from "@/lib/utils";

export type SubcategoryOption = { key: string; label: string; href: string; /** Entry of section-visuals.ts. */ iconKey: string; active: boolean };

const CHIP = "inline-flex min-h-10 items-center gap-2 rounded-full border py-1 pl-1 pr-3.5 text-[13.5px] font-bold text-[#162543]";
const chipColors = (active: boolean) => (active ? "border-[#009FD9] bg-[#EAF7FD]" : "border-[#d7dde3] bg-white hover:border-[#009FD9]");

/**
 * Subcategory picker at the top of a section's results (/tiendas → Moda, Tecnología...). Every option comes in the same
 * SSR response as the list and is a plain link to an existing filter; the icon is the one /servicios and the map pins use.
 * Whole labels, never cut, and nothing scrolls sideways (owner 2026-12-10). Phones (owner 2026-12-22): at most two rows,
 * then «Más» opens the rest in place, so the results stay on the first screen. The chosen one always shows.
 */
export function SubcategoryPicker({ section, label, options }: { section: string; label: string; /** «Todas las tiendas» first. */ options: readonly SubcategoryOption[] }) {
  const t = useTranslations("landing.carousel");
  const [open, setOpen] = useState(false);
  const chosen = options.findIndex((o) => o.active);
  // «Todas», the first two; with one further down chosen, «Todas» and that one.
  const first = chosen > 2 ? [0, chosen] : [0, 1, 2];
  const more = (
    <li key="more" className="lg:hidden">
      <button type="button" data-subcategory-more="" aria-expanded={open} onClick={() => setOpen(!open)} className={cn(CHIP, chipColors(false), "cursor-pointer")}>
        <IconBadge icon={MoreHorizontal} size="sm" active={open} />
        {open ? t("lessCategories") : t("moreCategories")}
      </button>
    </li>
  );
  const hasMore = options.length > first.length;
  return (
    <nav aria-label={label} data-subcategory-picker={section} className="-mx-4 py-2 lg:mx-0 lg:py-0">
      <ul className="flex flex-wrap gap-2 px-4 pb-1 lg:px-0">
        {options.map((o, i) => (
          <li key={o.key} className={cn("max-w-full", hasMore && !open && !first.includes(i) && "max-lg:hidden")}>
            <a href={o.href} data-subcategory={o.key} aria-current={o.active ? "page" : undefined} className={cn(CHIP, chipColors(o.active))}>
              <IconBadge icon={sectionIcon(o.iconKey)} size="sm" active={o.active} />
              {o.label}
            </a>
          </li>
        ))}
        {hasMore && more}
      </ul>
    </nav>
  );
}
