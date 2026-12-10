import { IconBadge } from "@/lib/visuals/section-icon";
import { sectionIcon } from "@/lib/visuals/section-visuals";
import type { PlaceSubcategory } from "@/lib/directory/place-subcategories";

/**
 * Subcategory picker at the top of a section's results (taxonomy step 1, 2026-12-09: /tiendas → Moda, Tecnología...).
 * Server component: the rows and the hidden ones (< 5 places) come in the same SSR response as the list, so nothing
 * appears or moves after the first paint. Each option is a plain link to an existing filter; the icon is the same one
 * /servicios and the map pins use (section-visuals.ts). Whole labels: the row scrolls sideways on phones and wraps on
 * computers, never cuts a word.
 */
export function SubcategoryPicker({ section, allLabel, label, items, activeKey, allActive, allHref, hrefOf, en }: {
  section: string; allLabel: string; label: string; items: readonly PlaceSubcategory[]; activeKey: string | null; allActive: boolean;
  allHref: string; hrefOf: (s: PlaceSubcategory) => string; en: boolean;
}) {
  const option = (key: string, text: string, href: string, iconKey: string, active: boolean) => (
    <li key={key} className="shrink-0">
      <a href={href} data-subcategory={key} aria-current={active ? "page" : undefined}
        className={`inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-full border py-1 pl-1 pr-3.5 text-[13.5px] font-bold ${active ? "border-[#009FD9] bg-[#EAF7FD] text-[#162543]" : "border-[#d7dde3] bg-white text-[#162543] hover:border-[#009FD9]"}`}>
        <IconBadge icon={sectionIcon(iconKey)} size="sm" active={active} />
        {text}
      </a>
    </li>
  );
  return (
    <nav aria-label={label} data-subcategory-picker={section} className="-mx-4 py-2 lg:mx-0 lg:py-0">
      <ul className="flex gap-2 overflow-x-auto pb-1 pl-4 lg:flex-wrap lg:overflow-visible lg:pl-0">
        {option("all", allLabel, allHref, section, allActive)}
        {items.map((s) => option(s.key, en ? s.en : s.es, hrefOf(s), s.key, s.key === activeKey))}
        {/* 2026-12-10: a real end margin (8 px + the 8 px gap); iOS Safari ignores padding-right at the end of a scroller. */}
        <li aria-hidden="true" className="w-2 shrink-0 lg:hidden" />
      </ul>
    </nav>
  );
}
