"use client";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronDown, ChevronRight, Compass, Users, MoreHorizontal, Search, LayoutList, ArrowLeft, Map as MapIcon, type LucideIcon } from "lucide-react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { useSiteFeatures } from "@/components/site-features";
import { DIRECTORY_SECTION_LABELS, unifiedSearchPlaceholder } from "@/lib/search/directory-search";
import { DIRECTORY_SECTION_ICONS, groupPlaces, pick } from "@/lib/directory/directory-groups";
import { GROUP_TREE, isDuplicateServiceId, serviceShownBySection, treeGroupServiceIds } from "@/lib/directory/group-tree";
import { sectionIcon } from "@/lib/visuals/section-visuals";
import { SectionIcon } from "@/lib/visuals/section-icon";
import { getAllCategories, getCategoryLabel } from "@/lib/data/categories";
import { useCustomCategories } from "@/lib/data/use-custom-categories";
import { rutaDeBusqueda } from "@/lib/buscar-url";
import { BrandMenuMark, toggleBrandMenu } from "@/components/layout/brand-menu-mark";
import { PHONE_DIRECTORY_HEADER } from "@/lib/directory/phone-header";
import { MAP_LAND_COLOR } from "@/lib/maps/maplibre";
import { isNativeAppRuntime } from "@/hooks/use-native-app";
import { Capacitor } from "@capacitor/core";

// Public navigation to the place directory (2026-11-18): the «Categorías» menu (desktop) and the mobile drawer list the
// sections that are on (useSiteFeatures, from the server flags). Short menu labels; the section page keeps its full name.
/** Kept for existing importers; the icons come from lib/visuals/section-visuals.ts. */
export { DIRECTORY_SECTION_ICONS };
const SECTIONS: Record<string, { es: string; en: string; icon: LucideIcon }> = Object.fromEntries(
  Object.entries(DIRECTORY_SECTION_LABELS).map(([section, label]) => [section, { ...label, icon: sectionIcon(section) }]),
);
function useSections() {
  const { directorySections } = useSiteFeatures();
  return Object.keys(SECTIONS).filter((s) => directorySections.includes(s));
}

const TXT = {
  allCategories: { es: "Ver todas las categorías", en: "See all categories" },
  prices: { es: "Comparar precios", en: "Compare prices" },
  events: { es: "Eventos", en: "Events" },
  places: { es: "Negocios", en: "Businesses" },
  categories: { es: "Categorías", en: "Categories" },
  options: { es: "{n} opciones", en: "{n} options" },
};
const FOOT_LINK = "inline-flex items-center rounded-xl px-2.5 py-1.5 text-sm font-semibold text-[#1A2744] transition-colors hover:bg-gray-50 hover:text-[#009FD9]";

/** Number of curated place sections inside a group (0 while the directory is off or for groups without places). */
export function usePlaceCount(): (groupId: string) => number {
  const { directorySections } = useSiteFeatures();
  return (groupId) => groupPlaces(groupId, directorySections).length;
}

/** Row class shared by place rows and service rows of the desktop Categorías panel: one look, the user cannot tell them apart. */
export const MENU_ROW_CLASS = "group flex min-h-10 items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold leading-snug text-[#374151] transition-colors hover:bg-[#EBF5FB] hover:text-[#0089bb] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9]/20";

/** The place rows of one group in the desktop panel (children of the same two-column grid as the service rows). */
export function CategoriesPlaceRows({ groupId, locale, onNavigate }: { groupId: string; locale: string; onNavigate: () => void }) {
  const { directorySections } = useSiteFeatures();
  return (
    <>
      {groupPlaces(groupId, directorySections).map(({ section, label }) => (
        <Link key={section} href={`/${section}`} onClick={onNavigate} data-nav-directory-section={section} className={MENU_ROW_CLASS}>
          <span className="min-w-0 [overflow-wrap:anywhere]">{pick(label, locale)}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-[#cbd5e1] group-hover:text-[#009FD9]" aria-hidden />
        </Link>
      ))}
    </>
  );
}

/** The themes (the groups of the group tree, lib/directory/group-tree.ts), each with the rows shown in menus: places first,
 * then services (at most THEME_SERVICE_ROWS; a service listed inside an enabled section is that section's row). */
export type ThemeRow = { key: string; label: string; href: string };
export type Theme = { id: string; label: string; count: number; rows: ThemeRow[] };
const THEME_SERVICE_ROWS = 10;
export function useThemes(locale: string): Theme[] {
  const { directorySections } = useSiteFeatures();
  useCustomCategories();
  const all = getAllCategories();
  return GROUP_TREE.map((g) => {
    const places = groupPlaces(g.id, directorySections);
    const services = treeGroupServiceIds(g.id, all).filter((id) => !isDuplicateServiceId(id) && !serviceShownBySection(id, directorySections));
    return {
      id: g.id,
      label: locale === "en" ? g.en : g.es,
      count: services.length + places.length,
      rows: [
        ...places.map(({ section, label }) => ({ key: `p-${section}`, label: pick(label, locale), href: `/${section}` })),
        ...services.slice(0, THEME_SERVICE_ROWS).map((id) => ({ key: id, label: getCategoryLabel(id, locale), href: rutaDeBusqueda({ categoria: id }) })),
      ],
    };
  }).filter((t) => t.rows.length > 0);
}

/** Footer row of the Categorías menu with the directory on. */
export function CategoriesMenuFooter({ locale, onNavigate }: { locale: string; onNavigate: () => void }) {
  return (
    <div className="mt-4 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-gray-100 pt-3">
      <Link href="/categorias" onClick={onNavigate} className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-sm font-bold text-[#009FD9] hover:underline">
        <Compass className="h-4 w-4" aria-hidden />{pick(TXT.allCategories, locale)}
      </Link>
      <Link href="/precios" onClick={onNavigate} data-nav-places-prices className={FOOT_LINK}>{pick(TXT.prices, locale)}</Link>
      <Link href="/eventos" onClick={onNavigate} className={FOOT_LINK}>{pick(TXT.events, locale)}</Link>
    </div>
  );
}

/** Mobile drawer accordion "Categorías" (directory on): the same themes as the desktop menu (each opens its places and most
 * demanded services), then the closing links. */
export function CategoriesDrawerGroup({ locale, itemClass, textClass, icon, onNavigate }: { locale: string; itemClass: string; textClass: string; icon: React.ReactNode; onNavigate: () => void }) {
  const [open, setOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const themes = useThemes(locale);
  return (
    <div data-nav-services-drawer>
      <button type="button" aria-expanded={open} aria-controls="ccr-drawer-categorias" onClick={() => setOpen((v) => !v)} className={itemClass}>
        {icon}
        <span className={textClass}>{pick(TXT.categories, locale)}</span>
        <ChevronDown className={cn("h-5 w-5 shrink-0 transition-transform duration-200", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div id="ccr-drawer-categorias" className="ccr-menu-sub">
          {themes.map((g) => (
            <div key={g.id}>
              <button type="button" aria-expanded={openGroup === g.id} onClick={() => setOpenGroup(openGroup === g.id ? null : g.id)} className="ccr-menu-sub-fila w-full text-left">
                {g.label}
              </button>
              {openGroup === g.id && (
                <div className="pl-3">
                  {g.rows.map((row) => (
                    <Link key={row.key} href={row.href} prefetch={false} onClick={onNavigate} {...(row.key.startsWith("p-") ? { "data-nav-directory-section": row.key.slice(2) } : {})} className="ccr-menu-sub-fila">{row.label}</Link>
                  ))}
                </div>
              )}
            </div>
          ))}
          <Link href="/categorias" prefetch={true} onClick={onNavigate} className="ccr-menu-sub-fila font-bold text-[#009FD9]">{pick(TXT.allCategories, locale)}</Link>
          <Link href="/precios" prefetch={false} onClick={onNavigate} className="ccr-menu-sub-fila">{pick(TXT.prices, locale)}</Link>
          <Link href="/eventos" prefetch={false} onClick={onNavigate} className="ccr-menu-sub-fila">{pick(TXT.events, locale)}</Link>
        </div>
      )}
    </div>
  );
}

/** Footer column "Categorías": one representative entry per top theme (its first place, else its first service; themes have
 * no page of their own), then all categories and price comparison. Same accordion on phones as the other footer columns.
 * Renders nothing while the directory is off (the flag-off footer has no such column). */
export const FOOTER_THEMES: readonly string[] = ["comer", "comercios", "hogar", "salud", "automotriz", "belleza", "turismo", "mascotas", "profesional"];
export function FooterPlacesColumn({ locale, heading, open, onToggle, interactive }: { locale: string; heading: string; open: boolean; onToggle: () => void; interactive: boolean }) {
  const themes = useThemes(locale);
  const { directorySections } = useSiteFeatures();
  const entries = FOOTER_THEMES.map((id) => themes.find((t) => t.id === id)?.rows[0]).filter((r): r is ThemeRow => !!r);
  if (!directorySections.length || !entries.length) return null;
  const linkClass = "inline-flex py-2 text-sm leading-5 text-[#162543] hover:text-[#0083b0] transition-colors";
  return (
    <nav data-footer-places aria-label={heading} className="border-b border-[#162543]/10 md:border-0">
      <h3 className="text-[15px] font-semibold text-[#162543] md:mb-3 md:text-sm md:font-bold">
        <span className="hidden md:inline">{heading}</span>
        <button type="button" disabled={!interactive} aria-expanded={open} aria-controls="footer-places" onClick={onToggle} className="flex min-h-16 w-full items-center justify-between gap-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009fd9] md:hidden">
          {heading}
          <ChevronDown aria-hidden="true" className={cn("h-[18px] w-[18px] shrink-0 text-[#64748b] transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />
        </button>
      </h3>
      <ul id="footer-places" className={cn(open ? "grid" : "hidden", "grid-cols-1 gap-y-1 pb-5 md:grid md:pb-0")}>
        {entries.map((row) => (
          <li key={row.key}>
            <Link href={row.href} className={linkClass}>{row.label}</Link>
          </li>
        ))}
        <li><Link href="/categorias" className={linkClass}>{pick(TXT.allCategories, locale)}</Link></li>
        <li><Link href="/precios" className={linkClass}>{pick(TXT.prices, locale)}</Link></li>
      </ul>
    </nav>
  );
}

/** Home page band «Lugares y negocios» (2026-11-18): grid of the sections that are on, with links to price comparison and
 * events. Server-rendered from the same flags as the menu (no layout shift); renders nothing while the directory is off. */
export function DirectoryHomeSection({ locale }: { locale: string }) {
  const sections = useSections(), en = locale === "en";
  if (!sections.length) return null;
  return (
    <section data-home-directory aria-labelledby="ccr-home-directorio" className="bg-white py-10 sm:py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mb-6 text-center sm:mb-8">
          <h2 id="ccr-home-directorio" className="text-2xl font-extrabold text-[#1a2744] sm:text-3xl">{en ? "Businesses" : "Negocios"}</h2>
          <p className="mx-auto mt-2 max-w-2xl text-[15px] text-[#5b6b82] sm:text-base">
            {en ? "Find restaurants, shops and services across Costa Rica: hours, photos, reviews and contact details." : "Encuentre restaurantes, comercios y servicios en todo Costa Rica: horarios, fotos, reseñas y datos de contacto."}
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
          {sections.map((s) => {
            return (
              <li key={s}>
                <Link href={`/${s}`} data-home-directory-section={s} className="flex min-h-14 items-center gap-2.5 rounded-2xl border border-[#e5e9ee] bg-white px-3 py-3 text-sm sm:gap-3 sm:px-3.5 sm:text-[15px] font-semibold text-[#1A2744] shadow-sm transition-colors hover:border-[#009FD9] hover:text-[#009FD9]">
                  <SectionIcon id={s} size="sm" className="sm:h-9 sm:w-9" glyphClassName="h-[18px] w-[18px]" />
                  <span className="min-w-0 leading-tight">{en ? SECTIONS[s].en : SECTIONS[s].es}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/precios" className="inline-flex min-h-11 items-center rounded-full border border-[#1A2744] px-5 text-sm font-bold text-[#1A2744] transition-colors hover:bg-[#1A2744] hover:text-white">{en ? "Compare prices" : "Comparar precios"}</Link>
          <Link href="/eventos" className="inline-flex min-h-11 items-center rounded-full border border-[#1A2744] px-5 text-sm font-bold text-[#1A2744] transition-colors hover:bg-[#1A2744] hover:text-white">{en ? "Events" : "Eventos"}</Link>
        </div>
      </div>
    </section>
  );
}

/** Second row under the main bar (Yelp style): quick links to the most used directory sections, "Profesionales" and "Más"
 * (all categories). In flow (not fixed), so it never changes the navbar height other layouts measure. Renders nothing while
 * the directory is off. On phones the five links are equal columns, icon above label. */
// Owner, 2026-11-26: the most important ones only, like Yelp (Profesionales, Restaurantes, Gasolineras, Farmacias, Más).
export const QUICK_NAV_SECTIONS: readonly string[] = ["restaurantes", "gasolineras", "farmacias"];
/** `spacer`: also reserve the fixed navbar height first (pages whose first block starts under the bar, like the home). */
/** `floating` (map screens, phones): no bar — one white card floats over the map with the brand ▾, the search showing the
 *  section and the businesses are pins only (owner, 2026-11-26). */
export function DirectoryQuickNav({ className, spacer, floating }: { className?: string; spacer?: boolean; floating?: { title: string; subtitle?: string; back?: string; listToggle?: { list: string; map: string } } }) {
  const { directorySections } = useSiteFeatures();
  const pathname = usePathname() ?? "/";
  const locale = useLocale();
  const t = useTranslations("quickNav");
  const sections = QUICK_NAV_SECTIONS.filter((s) => directorySections.includes(s) && SECTIONS[s]);
  const navRef = useRef<HTMLElement>(null);
  const collapsed = useCollapseOnScroll();
  // The floating card keeps one height (owner 2026-11-26), so it no longer follows the results sheet.
  const router = useRouter();
  if (!sections.length) return null;
  const place = (s: string) => ({ key: s, href: `/${s}`, label: pick(SECTIONS[s], locale), icon: SECTIONS[s].icon, active: pathname === `/${s}` });
  const pros = { key: "pros", href: "/profesionales", label: t("professionals"), icon: Users, active: pathname === "/profesionales" };
  const items: { key: string; href: string; label: string; icon: LucideIcon; active: boolean }[] = [
    pros, ...sections.map(place),
    { key: "more", href: "/categorias", label: t("more"), icon: MoreHorizontal, active: pathname === "/categorias" || pathname === "/servicios" || pathname === "/lugares" },
  ];
  return (
    <>
    {/* Phones (owner, 2026-11-26): this IS the header, compact like Airbnb/Booking — the ContrataCR symbol with a chevron
        (opens the menu) and one search bar on the first row, the sections below. The navbar's own phone row hides while this one shows (body.ccr-dir-header). */}
    <PhoneHeaderFlag navRef={navRef} floating={!!floating} />
    {spacer && <div className="hidden h-16 lg:block" aria-hidden />}
    {floating && <MapStatusBar />}
    <nav ref={navRef} data-quick-nav data-quick-nav-floating={floating ? "" : undefined} aria-label={t("label")} className={cn(!floating && !PHONE_DIRECTORY_HEADER && "max-lg:!hidden","bg-white max-lg:z-[60] max-lg:flex max-lg:flex-col lg:border-b lg:border-[#162543]/10", floating
      // Floating card: fixed with equal side margins, never sticky (on a Safari reload sticky won and it hugged the left edge).
      // Yelp app (owner 2026-12-09): 16px side margins, 12px under the status bar. The box itself starts there (top, not
      // padding): Safari 26 samples the fixed element at the middle of the top edge to colour the status bar, and this
      // transparent box reaching y=0 made it pixel-sample the map + veil into one solid near-white colour.
      ? "max-lg:fixed max-lg:left-4 max-lg:right-4 max-lg:top-[calc(env(safe-area-inset-top)+12px)] max-lg:bg-transparent"
      : "max-lg:sticky max-lg:top-0 max-lg:pt-[env(safe-area-inset-top)] max-lg:shadow-[0_6px_12px_-10px_rgba(22,37,67,0.35)]", className)}>
      <ul data-quick-nav-collapsed={collapsed ? "" : undefined} className={cn(floating && "max-lg:!hidden", "mx-auto grid w-full max-w-[1920px] grid-cols-5 overflow-hidden px-1 pb-1.5 transition-[max-height,opacity,padding] duration-200 max-lg:max-h-24", collapsed && "max-lg:max-h-0 max-lg:pb-0 max-lg:opacity-0", "sm:flex sm:items-center sm:gap-0.5 sm:px-6 sm:py-1.5 lg:px-8")}>
        {items.map(({ key, href, label, icon: Icon, active }) => (
          <li key={key} className="min-w-0 sm:shrink-0">
            <Link
              href={href}
              prefetch={false}
              aria-current={active ? "page" : undefined}
              data-quick-nav-link={key}
              className={cn(
                "flex flex-col items-center justify-start gap-1 rounded-xl px-0 py-1 text-center text-[10.5px] tracking-[-0.01em] leading-tight transition-colors sm:inline-flex sm:h-9 sm:flex-row sm:justify-center sm:py-0 sm:gap-1.5 sm:whitespace-nowrap sm:rounded-full sm:px-2.5 sm:text-[13px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#009FD9]",
                active ? "font-semibold text-[#162543] sm:font-bold sm:text-[#0083b0] sm:bg-[#eaf7fd]" : "font-semibold text-[#162543] sm:hover:bg-[#f3f6f9] sm:hover:text-[#0083b0]",
              )}
            >
              <span className={cn("inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] sm:h-auto sm:w-auto sm:rounded-none sm:bg-transparent", "bg-[#eef3f7] text-[#162543] sm:bg-transparent sm:text-current")}><Icon className="h-5 w-5 sm:h-4 sm:w-4" strokeWidth={1.85} aria-hidden /></span><span className="max-w-full whitespace-nowrap">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
      {/* Floating card (Yelp): a wide white rectangle, 6px corners, ~60px tall over the map and ~42px when the results
          sheet is full — the height follows the sheet through --ccr-card-p (search-results-layout, .ccr-floating-card). */}
      <div data-ccr-menu-row className={cn("order-first flex items-center gap-2 lg:hidden", floating ? "ccr-floating-card rounded-[6px] bg-white py-[3px] pl-1.5 pr-1.5 shadow-[0_2px_10px_rgba(15,23,42,0.16)]" : "px-3 pb-1.5 pt-2")}>
        {/* Search and map screens (owner 2026-11-26): ← goes back to wherever the person was; straight in, to the home. */}
        {floating ? (
          <button type="button" data-quick-nav-back aria-label={floating.back ?? "Volver"}
            onClick={() => {
              const desdeLaApp = typeof document !== "undefined" && !!document.referrer && new URL(document.referrer).origin === window.location.origin;
              if (window.history.length > 1 && (desdeLaApp || window.history.state?.__NA || window.history.state?.__PRIVATE_NEXTJS_INTERNALS_TREE)) window.history.back();
              else router.push("/");
            }}
            className="grid h-9 w-10 shrink-0 place-items-center rounded-[6px] text-[#162543]">
            <ArrowLeft className="h-[22px] w-[22px]" strokeWidth={2.4} aria-hidden />
          </button>
        ) : (
          <button type="button" data-quick-nav-menu onClick={(e) => toggleBrandMenu(e.currentTarget)} aria-label={t("menu")}
            className="group inline-flex h-10 shrink-0 items-center pr-1.5"><BrandMenuMark /></button>
        )}
        <button type="button" data-quick-nav-search onClick={() => window.dispatchEvent(new Event("ccr:open-native-search"))}
          className={cn("flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-[#d7e1ea] bg-white pl-3.5 pr-3 text-left", floating && "h-auto min-h-9 rounded-[6px] border-transparent py-1 pl-1", "focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]")}>
          {!floating && <Search className="h-5 w-5 shrink-0 text-[#162543]" aria-hidden />}
          <span data-floating-title={floating ? "" : undefined} className={cn("min-w-0 flex-1 break-words text-[14px] leading-snug", floating ? "font-bold text-[#162543]" : "font-medium text-[#5b6b82]")}>{floating ? <><span className="font-extrabold">{floating.title}</span>{floating.subtitle && <span className="ml-1.5 font-medium text-[#6b7a8f]">{floating.subtitle}</span>}</> : unifiedSearchPlaceholder(locale, true)}</span>
        </button>
        {floating?.listToggle && <FloatingListToggle labels={floating.listToggle} />}
      </div>
    </nav>
    </>
  );
}

/** While the directory header is SHOWN on a phone, the navbar's own row (logo, account) steps aside so the page has one
 * header. Checked on mount and on resize: pages that keep this row desktop-only (Categorías) keep their navbar. */
function PhoneHeaderFlag({ navRef, floating }: { navRef: React.RefObject<HTMLElement | null>; floating: boolean }) {
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => {
      const on = window.innerWidth < 1024 && !!navRef.current?.getClientRects().length;
      document.body.classList.toggle("ccr-dir-header", on);
      // Layouts that fill the screen under the header (search map and sheet) read this height; it is this row's now.
      // Floating card (map screens): the map runs under it, from the very top.
      if (on && navRef.current) root.style.setProperty("--ccr-native-header-height", floating ? "0px" : `${Math.round(navRef.current.getBoundingClientRect().height)}px`);
      else root.style.removeProperty("--ccr-native-header-height");
    };
    sync();
    const ro = new ResizeObserver(sync);
    if (navRef.current) ro.observe(navRef.current);
    window.addEventListener("resize", sync);
    return () => { ro.disconnect(); window.removeEventListener("resize", sync); document.body.classList.remove("ccr-dir-header"); root.style.removeProperty("--ccr-native-header-height"); };
  }, [navRef, floating]);
  return null;
}

/** Phones: the sections row folds away while the page scrolls down and comes back on the way up (Airbnb style). */
function useCollapseOnScroll() {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y < 40) setCollapsed(false);
      else if (y > last + 6) setCollapsed(true);
      else if (y < last - 6) setCollapsed(false);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return collapsed;
}

/** Map/list switch of the floating card (Yelp): with the map visible the list icon expands the results sheet to full;
 *  with the sheet full the map icon brings it back to the middle detent. The two icons cross-fade with the sheet. */
function FloatingListToggle({ labels }: { labels: { list: string; map: string } }) {
  const [list, setList] = useState(false);
  useEffect(() => {
    const onSheet = (e: Event) => setList(!!(e as CustomEvent<{ list?: boolean }>).detail?.list);
    window.addEventListener("ccr:sheet-change", onSheet);
    return () => window.removeEventListener("ccr:sheet-change", onSheet);
  }, []);
  return (
    <button type="button" data-quick-nav-list aria-label={list ? labels.map : labels.list}
      onClick={() => { const next = !list; setList(next); window.dispatchEvent(new CustomEvent("ccr:set-search-view", { detail: { view: next ? "list" : "mid" } })); }}
      className="relative grid h-9 w-10 shrink-0 place-items-center rounded-[6px] text-[#162543]">
      <LayoutList className="ccr-card-icon-list col-start-1 row-start-1 h-[22px] w-[22px]" strokeWidth={2.2} aria-hidden />
      <MapIcon className="ccr-card-icon-map col-start-1 row-start-1 h-[22px] w-[22px]" strokeWidth={2.2} aria-hidden />
    </button>
  );
}

/**
 * Status bar over the phone results map (Yelp app): it should read as part of the map.
 * - Safari (iOS 26) paints the status-bar strip itself with ONE solid colour taken from the fixed element at the top
 *   edge; it never shows the live map through it (the earlier backdrop-filter veil only gave a near-white band). This
 *   1px fixed, opaque strip at top:0 hands it the map's land colour (maplibre.ts; syncStatusStripColor follows the
 *   zoom), so the bar continues the map. No alpha, mask or blur: those make WebKit fall back to its own colour.
 * - iPhone app (Capacitor): the web view is extended under the status bar while this map is mounted, with dark text,
 *   and put back (white bar under the status bar, the configured style) when it unmounts. The card already sits at
 *   env(safe-area-inset-top) + 12px. iOS only: on Android the top inset does not reach env() with the overlay on.
 *   The app loads the production site, so this reaches it only once the website is promoted.
 */
// Status-bar calls run one after another, so leaving one map page for another never lands as "restore" last.
let statusBarQueue: Promise<unknown> = Promise.resolve();
function queueStatusBar(run: (mod: typeof import("@capacitor/status-bar")) => Promise<unknown>) {
  statusBarQueue = statusBarQueue.then(() => import("@capacitor/status-bar")).then(run).catch(() => undefined);
}

function MapStatusBar() {
  useEffect(() => {
    if (!isNativeAppRuntime() || Capacitor.getPlatform() !== "ios") return;
    queueStatusBar(async ({ StatusBar, Style }) => {
      await StatusBar.setOverlaysWebView({ overlay: true });
      await StatusBar.setStyle({ style: Style.Light });
    });
    // capacitor.config.ts StatusBar defaults: not overlaying, white, style LIGHT (dark text).
    return () => queueStatusBar(async ({ StatusBar, Style }) => {
      await StatusBar.setOverlaysWebView({ overlay: false });
      await StatusBar.setBackgroundColor({ color: "#FFFFFF" }).catch(() => undefined);
      await StatusBar.setStyle({ style: Style.Light });
    });
  }, []);
  return <div aria-hidden data-status-strip className="ccr-status-strip pointer-events-none fixed inset-x-0 top-0 z-[59] h-px lg:hidden" style={{ backgroundColor: MAP_LAND_COLOR }} />;
}
