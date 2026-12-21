"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useLocale } from "next-intl";
import { ChevronDown, ChevronRight, Compass } from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import { useSiteFeatures } from "@/components/site-features";
import { getAllCategories } from "@/lib/data/categories";
import { useCustomCategories } from "@/lib/data/use-custom-categories";
import { pick } from "@/lib/directory/directory-groups";
import { IconBadge } from "@/lib/visuals/icon-badge";
import { firstLevelPlaces, PLACES_GROUP_LABEL, treeGroups } from "@/components/directory/more-categories";
import { useParametrosDeBusqueda } from "@/hooks/use-parametros-de-busqueda";
import { cn } from "@/lib/utils";

/**
 * Computers (owner 2026-12-11): the header's «Categorías ▾» opens ONE mega-menu with every group of the tree and its
 * categories (treeGroups: the same groups, order, icons and links as the Categorías page). Two panes: the groups on the
 * left, the categories of the group under the pointer (or keyboard focus) on the right, «Ver todas las categorías» at the
 * bottom. Replaces the row of group menus that sat under the header.
 *
 * Opens on hover with intent delays (150 ms in, 250 ms out so the pointer can travel to the panel) and on click / Enter
 * (keyboard and touch laptops: touch pointers never use the hover path). Escape closes and returns focus to the trigger;
 * leaving with Tab, picking a link or any navigation closes it. The open state is the navbar's own `openMenu`, so it never
 * stays open beside «Explorar».
 */
const OPEN_DELAY = 150;
const CLOSE_DELAY = 250;
/** Short delay before another group takes over the right pane, so a diagonal move towards a category does not switch it. */
const SWITCH_DELAY = 90;
const EDGE = 24;
const MAX_WIDTH = 960;

export function CategoriesMegaMenu({ open, onOpenChange, label, className }: { open: boolean; onOpenChange: (open: boolean) => void; label: string; className?: string }) {
  const locale = useLocale();
  const en = locale === "en";
  const pathname = usePathname();
  const search = useParametrosDeBusqueda();
  const { directorySections } = useSiteFeatures();
  useCustomCategories();
  const visible = new Set(getAllCategories().map((c) => c.id));
  const groups = treeGroups(directorySections as readonly string[], visible);
  const lugares = firstLevelPlaces(directorySections as readonly string[]);

  const [active, setActive] = useState<string | null>(null);
  const [box, setBox] = useState<{ left: number; width: number; origin: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const openTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const switchTimer = useRef<number | null>(null);
  const openedByHover = useRef(false);

  const clearTimers = useCallback(() => {
    for (const t of [openTimer, closeTimer, switchTimer]) { if (t.current) window.clearTimeout(t.current); t.current = null; }
  }, []);
  useEffect(() => clearTimers, [clearTimers]);

  const current = groups.find((g) => g.id === active) ?? groups[0] ?? { id: "", label: PLACES_GROUP_LABEL, rows: [] };
  const close = useCallback((refocus = false) => {
    clearTimers();
    openedByHover.current = false;
    onOpenChange(false);
    if (refocus) trigger.current?.focus();
  }, [clearTimers, onOpenChange]);

  // Any navigation (path or query) closes the menu.
  const searchKey = search.toString();
  const lastRoute = useRef(`${pathname}?${searchKey}`);
  useEffect(() => {
    const route = `${pathname}?${searchKey}`;
    if (route !== lastRoute.current) { lastRoute.current = route; close(); }
  }, [pathname, searchKey, close]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); close(true); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  // The panel is placed under the trigger and kept inside the window (24 px from each edge) at every width.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const at = root.current?.getBoundingClientRect();
      if (!at) return;
      const vw = document.documentElement.clientWidth;
      const width = Math.min(MAX_WIDTH, vw - EDGE * 2);
      const left = Math.max(EDGE, Math.min(at.left, vw - EDGE - width));
      // C19: the panel scales from under its trigger (x of the trigger's centre inside the panel).
      setBox({ left: left - at.left, width, origin: at.left + at.width / 2 - left });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);

  if (!groups.length && !lugares.length) return null;

  const hoverIn = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    if (closeTimer.current) { window.clearTimeout(closeTimer.current); closeTimer.current = null; }
    if (open || openTimer.current) return;
    openTimer.current = window.setTimeout(() => { openTimer.current = null; openedByHover.current = true; onOpenChange(true); }, OPEN_DELAY);
  };
  const hoverOut = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    if (openTimer.current) { window.clearTimeout(openTimer.current); openTimer.current = null; }
    if (open && openedByHover.current) closeTimer.current = window.setTimeout(() => { closeTimer.current = null; close(); }, CLOSE_DELAY);
  };
  const onTriggerClick = (e: React.MouseEvent) => {
    if (openTimer.current) { window.clearTimeout(openTimer.current); openTimer.current = null; }
    // A click right after the hover opened it keeps it open (it now stays until the person leaves it or picks something).
    if (open && openedByHover.current) { openedByHover.current = false; return; }
    if (open) { close(); return; }
    openedByHover.current = false;
    setActive(null);
    onOpenChange(true);
    // From the keyboard (Enter / Space), focus goes into the panel, on the first group.
    if (e.detail === 0) window.requestAnimationFrame(() => root.current?.querySelector<HTMLButtonElement>("[data-mega-group]")?.focus());
  };

  const showGroup = (id: string, delayed: boolean) => {
    if (switchTimer.current) { window.clearTimeout(switchTimer.current); switchTimer.current = null; }
    if (!delayed) { setActive(id); return; }
    switchTimer.current = window.setTimeout(() => { switchTimer.current = null; setActive(id); }, SWITCH_DELAY);
  };
  const stopSwitch = () => { if (switchTimer.current) { window.clearTimeout(switchTimer.current); switchTimer.current = null; } };

  const groupKeys = (e: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    const buttons = Array.from(root.current?.querySelectorAll<HTMLButtonElement>("[data-mega-group]") ?? []);
    const go = (i: number) => { const b = buttons[(i + buttons.length) % buttons.length]; b?.focus(); if (b?.dataset.megaGroup) setActive(b.dataset.megaGroup); };
    if (e.key === "ArrowDown") { e.preventDefault(); go(index + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); go(index - 1); }
    else if (e.key === "Home") { e.preventDefault(); go(0); }
    else if (e.key === "End") { e.preventDefault(); go(buttons.length - 1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); root.current?.querySelector<HTMLAnchorElement>("[data-mega-row]")?.focus(); }
  };
  const rowKeys = (e: ReactKeyboardEvent<HTMLAnchorElement>) => {
    if (e.key !== "ArrowLeft") return;
    e.preventDefault();
    root.current?.querySelector<HTMLButtonElement>(`[data-mega-group="${current.id}"]`)?.focus();
  };

  return (
    <div
      ref={root}
      className={cn("relative", className)}
      onPointerEnter={hoverIn}
      onPointerLeave={hoverOut}
      onBlur={(e) => { if (open && !root.current?.contains(e.relatedTarget as Node | null) && e.relatedTarget) close(); }}
    >
      <button
        ref={trigger}
        type="button"
        data-nav-categorias=""
        aria-expanded={open}
        aria-controls="ccr-mega-categorias"
        onClick={onTriggerClick}
        className={cn(
          "relative flex items-center gap-1 rounded-xl px-2.5 py-2 text-sm font-medium transition-colors hover:bg-gray-50 hover:text-[#009FD9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]",
          open ? "text-[#009FD9]" : "text-[#1A2744]",
        )}
      >
        {label}
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-200", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div
          id="ccr-mega-categorias"
          data-mega-menu=""
          role="region"
          aria-label={label}
          // pt-2 is a bridge: the pointer crosses it from the trigger without leaving the menu.
          className="absolute top-full z-50 pt-2"
          style={box ? { left: box.left, width: box.width } : { left: 0, width: MAX_WIDTH, visibility: "hidden" }}
        >
          <div className="ccr-desplegable flex max-h-[calc(100vh-88px)] flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-2xl" style={box ? { transformOrigin: `${box.origin}px 0` } : undefined}>
            <div className="flex min-h-0 flex-1">
              <ul className="w-[15.5rem] shrink-0 overflow-y-auto overscroll-contain border-r border-[#eef2f6] bg-[#f7f9fb] p-2" aria-label={en ? "Groups" : "Grupos"}>
                {groups.map((g, i) => {
                  const on = g.id === current.id;
                  return (
                    <li key={g.id}>
                      <button
                        type="button"
                        data-mega-group={g.id}
                        aria-current={on ? "true" : undefined}
                        onPointerEnter={(e) => { if (e.pointerType === "mouse") showGroup(g.id, true); }}
                        onFocus={() => showGroup(g.id, false)}
                        onClick={() => showGroup(g.id, false)}
                        onKeyDown={(e) => groupKeys(e, i)}
                        className={cn(
                          "flex min-h-8 w-full items-center gap-2 rounded-lg px-3 py-1 text-left text-[13.5px] font-semibold leading-snug transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9]/40",
                          on ? "bg-white text-[#007fae] shadow-sm" : "text-[#162543] hover:bg-white/70",
                        )}
                      >
                        <span className="min-w-0 flex-1 break-words">{pick(g.label, locale)}</span>
                        <ChevronRight className={cn("h-4 w-4 shrink-0", on ? "text-[#009FD9]" : "text-[#b6c2d1]")} aria-hidden />
                      </button>
                    </li>
                  );
                })}
                {/* First level (owner 2026-12-21): businesses and places open their results directly, no division in between. */}
                {lugares.length > 0 && (
                  <li role="presentation" className="mt-2 border-t border-[#e3e9ef] pt-2">
                    <p className="px-3 pb-1 text-[11px] font-extrabold uppercase tracking-wide text-[#5b6b82]">{pick(PLACES_GROUP_LABEL, locale)}</p>
                    <ul>
                      {lugares.map((r) => (
                        <li key={r.key}>
                          <Link href={r.href} prefetch={false} data-mega-place={r.key} onClick={() => close()} className="flex min-h-8 w-full items-center gap-2 rounded-lg px-3 py-1 text-left text-[13.5px] font-semibold leading-snug text-[#162543] transition-colors hover:bg-white/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9]/40">
                            <IconBadge icon={r.icon} size="sm" className="!shadow-none" />
                            <span className="min-w-0 flex-1 break-words">{pick(r.label, locale)}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </li>
                )}
              </ul>
              <section className="min-w-0 flex-1 overflow-y-auto overscroll-contain p-4" onPointerEnter={stopSwitch} aria-labelledby="ccr-mega-titulo">
                {/* Title as plain text (like Yelp): the group's icon would repeat the first row's. */}
                <div className="mb-3 px-3 pt-1">
                  <h2 id="ccr-mega-titulo" className="min-w-0 break-words text-[16px] font-extrabold leading-snug text-[#162543]">{pick(current.label, locale)}</h2>
                </div>
                <ul className="grid grid-cols-2 gap-x-3 gap-y-0.5 xl:grid-cols-3">
                  {current.rows.map((r) => (
                    <li key={r.key} className="min-w-0">
                      <Link
                        href={r.href}
                        prefetch={false}
                        data-mega-row={r.key}
                        onClick={() => close()}
                        onKeyDown={rowKeys}
                        className="flex min-h-11 items-center gap-3 rounded-xl px-2 py-1.5 text-[14px] font-semibold leading-snug text-[#162543] transition-colors hover:bg-[#EBF5FB] hover:text-[#007fae] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9]/40"
                      >
                        <IconBadge icon={r.icon} size="sm" className="!shadow-none" />
                        <span className="min-w-0 break-words">{pick(r.label, locale)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            <div className="flex shrink-0 items-center border-t border-[#eef2f6] px-4 py-2.5">
              <Link href="/servicios" onClick={() => close()} data-mega-all="" className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-2 text-sm font-bold text-[#009FD9] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9]/40">
                <Compass className="h-4 w-4" aria-hidden />
                {en ? "See all categories" : "Ver todas las categorías"}
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
