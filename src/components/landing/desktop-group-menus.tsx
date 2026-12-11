"use client";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { ChevronDown } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useSiteFeatures } from "@/components/site-features";
import { getAllCategories } from "@/lib/data/categories";
import { useCustomCategories } from "@/lib/data/use-custom-categories";
import { pick } from "@/lib/directory/directory-groups";
import { IconBadge } from "@/lib/visuals/icon-badge";
import { treeGroups, type Group } from "@/components/directory/more-categories";
import { cn } from "@/lib/utils";

/**
 * Computers (owner 2026-12-11, Yelp desktop header): under the search bar, one row of GROUP menus built from the group tree
 * (the same groups and rows as «Más categorías» and /servicios). Each opens on hover or click and lists its categories with
 * their improved icons, linking to their results. The most searched groups are on the row; «Más» holds the rest. Below
 * 1280 px the last top group also moves into «Más» so the row never wraps or cuts a label.
 */
const TOP: readonly { id: string; es?: string; en?: string }[] = [
  { id: "comer" },
  { id: "hogar" },
  { id: "automotriz", es: "Vehículos", en: "Vehicles" },
  { id: "salud" },
  { id: "belleza" },
  { id: "tecnologia" },
];
/** The top groups that also show between 1024 and 1279 px (the rest go into «Más» there). */
const TOP_AT_LG = 5;

export function DesktopGroupMenus() {
  const locale = useLocale();
  const en = locale === "en";
  const { directorySections } = useSiteFeatures();
  useCustomCategories();
  const visible = new Set(getAllCategories().map((c) => c.id));
  const all = treeGroups(directorySections as readonly string[], visible);
  const byId = new Map(all.map((g) => [g.id, g]));
  const top = TOP.flatMap((t) => (byId.get(t.id) ? [{ group: byId.get(t.id)!, label: (en ? t.en : t.es) ?? pick(byId.get(t.id)!.label, locale) }] : []));
  const topIds = new Set(top.map((t) => t.group.id));
  const rest = all.filter((g) => !topIds.has(g.id));
  const [open, setOpen] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  if (!all.length) return null;
  const hoverOpen = (id: string) => () => { if (closeTimer.current) window.clearTimeout(closeTimer.current); setOpen(id); };
  const hoverClose = () => { closeTimer.current = window.setTimeout(() => setOpen(null), 160); };
  const close = () => setOpen(null);

  const rows = (g: Group) => (
    <ul className="grid gap-0.5">
      {g.rows.map((r) => (
        <li key={r.key}>
          <Link href={r.href} prefetch={false} onClick={close} data-group-menu-row={r.key} className="flex min-h-10 items-center gap-3 rounded-xl px-2.5 py-1.5 text-[14px] font-semibold leading-snug text-[#162543] hover:bg-[#EBF5FB] hover:text-[#007fae] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]">
            <IconBadge icon={r.icon} size="sm" className="!shadow-none" />
            <span className="min-w-0 break-words">{pick(r.label, locale)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );

  const trigger = (id: string, label: string, extra = "") => (
    <button
      type="button"
      aria-expanded={open === id}
      aria-haspopup="true"
      data-group-menu={id}
      onClick={() => setOpen(open === id ? null : id)}
      className={cn(
        "inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-full px-3 text-[13.5px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]",
        open === id ? "bg-[#eaf7fd] text-[#0083b0]" : "text-[#162543] hover:bg-[#f3f6f9] hover:text-[#0083b0]",
        extra,
      )}
    >
      {label}
      <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 transition-transform", open === id && "rotate-180")} aria-hidden />
    </button>
  );

  const panel = "absolute top-full z-[80] mt-1 rounded-2xl border border-[#e5e7eb] bg-white p-2 shadow-[0_24px_60px_-22px_rgba(15,23,42,0.45)]";
  const moreGroups = (lgOnlyExtra: typeof top) => [...lgOnlyExtra.map((t) => t.group), ...rest];

  return (
    <div ref={root} data-group-menus className="relative mx-auto hidden w-full max-w-[1920px] items-center gap-0.5 px-8 py-1.5 lg:flex">
      {top.map((t, i) => (
        <div key={t.group.id} className={cn("relative", i >= TOP_AT_LG && "hidden xl:block")} onMouseEnter={hoverOpen(t.group.id)} onMouseLeave={hoverClose}>
          {trigger(t.group.id, t.label)}
          {open === t.group.id && (
            <div className={cn(panel, "left-0", t.group.rows.length > 7 ? "w-[34rem]" : "w-[19rem]")}>
              <div className={t.group.rows.length > 7 ? "[&>ul]:grid-cols-2" : ""}>{rows(t.group)}</div>
            </div>
          )}
        </div>
      ))}
      {(rest.length > 0 || top.length > TOP_AT_LG) && (
        // «Más» is wide: its panel spans the row (anchored to the row, not to the button) so it never leaves the screen.
        <div onMouseEnter={hoverOpen("mas")} onMouseLeave={hoverClose}>
          {trigger("mas", en ? "More" : "Más")}
          {open === "mas" && (
            <div className={cn(panel, "left-8 right-8 mt-0 max-h-[70vh] overflow-y-auto p-4")}>
              <div className="columns-3 gap-6 xl:columns-4">
                {moreGroups(top.slice(TOP_AT_LG)).map((g, i) => (
                  <section key={g.id} className={cn("mb-4 break-inside-avoid", i < top.length - TOP_AT_LG && "xl:hidden")} data-group-menu-section={g.id}>
                    <h3 className="mb-1 px-2.5 text-[12px] font-extrabold uppercase tracking-wide text-[#5b6b82]">{pick(g.label, locale)}</h3>
                    {rows(g)}
                  </section>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
