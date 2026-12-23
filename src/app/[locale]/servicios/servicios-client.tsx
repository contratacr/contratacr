"use client";
import { BotonDelAsistente } from "@/components/asistente/boton-de-cabecera";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { withBar } from "@/components/layout/tap-feedback";
import { SectionBrand } from "@/components/layout/section-brand";

import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Carril } from "@/components/ui/carril";
import { useDesvanecidoVertical } from "@/hooks/use-desvanecido-vertical";
import { useHairlineOnScroll } from "@/components/util/use-hairline-on-scroll";
import { iniciarSeccionArriba, noInsistirArriba } from "@/lib/ir-al-inicio";
import { PanelEmptyState } from "@/components/ui/content-loading";
import { cn } from "@/lib/utils";
import { useLocale } from "next-intl";
import { useTranslations } from "next-intl";
import { HeaderAccountLink, LandingNavbar } from "@/components/landing/landing-navbar";
import { LandingFooter } from "@/components/landing/landing-footer";
import { CategorySuggestionBox } from "@/components/ui/category-suggestion";
import { Link, useRouter } from "@/i18n/navigation";
import { avisarCambioDeCatalogo, instalarCatalogoDelServidor, useCustomCategories } from "@/lib/data/use-custom-categories";
import { useNativeApp } from "@/hooks/use-native-app";
import { useAuth } from "@/hooks/use-auth";
import { categorySearchScore, getAllCategories, getAllCategoryGroups, getCategoryGroupLabel, getCategoryLabel, isOtherCategoryGroup, normalizeText, searchCategories } from "@/lib/data/categories";
import { categoryIcon, serviceGroupIcon } from "@/lib/visuals/section-visuals";
import {
  ArrowLeft,
  ChevronRight,
  Menu,
  Search,
  Wrench,
  X,
} from "lucide-react";
import { CABECERA_BOTON, CABECERA_FILA, CABECERA_FILA_CENTRADA, CABECERA_GLIFO, CABECERA_TITULO } from "@/components/layout/cabecera";
import { rutaDeBusqueda } from "@/lib/buscar-url";
import { menuGroups, type MenuItem } from "@/lib/directory/category-menu";
import { reponer, volverAPantallaAnterior } from "@/lib/volver-por-historial";
import { PHONE_DIRECTORY_HEADER } from "@/lib/directory/phone-header";
import { useSiteFeatures } from "@/components/site-features";
import { IconBadge } from "@/lib/visuals/icon-badge";
import { ROW_ICON_SM, rowIconTono } from "@/lib/visuals/row-icon";
import "./servicios-movimiento.css";

/**
 * What this screen keeps in its history entries (same address): the open group on phones, whether that entry was opened
 * from the list (then the list is the entry behind it), the height the list was left at, and the group chosen on computers.
 */
type EstadoDeCategorias = {
  ccrGrupoServicios?: unknown;
  ccrGrupoAbierto?: unknown;
  ccrAlturaGrupos?: { s: string; y: number };
  ccrGrupoEscritorio?: unknown;
};
function estadoDeCategorias(): EstadoDeCategorias & Record<string, unknown> {
  return (window.history.state ?? {}) as EstadoDeCategorias & Record<string, unknown>;
}
/** The height of the list now: the window on the web, <main> in the app. */
function alturaDeLaLista(): { s: string; y: number } {
  return window.scrollY > 0 ? { s: "ventana", y: Math.round(window.scrollY) } : { s: "main", y: Math.round(document.querySelector("main")?.scrollTop ?? 0) };
}

/**
 * Directory on (owner 2026-12-22): the category tree (lib/directory/category-tree.ts), 21 headings with businesses and
 * services together; a heading opens its categories and a category opens its results in one tap. Production (directory off)
 * keeps its catalogue groups exactly as they are. Nothing is ordered by payment.
 */
export function ServiciosClient({ catalogoInicial, grupoInicial = null }: { catalogoInicial: string | null; /** Heading of the address (/servicios?grupo=…): the screen opens on it. */ grupoInicial?: string | null }) {
  // EL CATÁLOGO COMPLETO, DESDE EL PRIMER PINTADO. Esta página es de cliente y se
  // pre-renderiza en una capa de módulos donde el registro de servicios está
  // vacío: pintaba el catálogo fijo y, al hidratar, los diez grupos cambiaban de
  // número («Hogar 33 opciones» → «52») y la lista entera se rehacía delante de
  // la persona. El servidor manda el catálogo como dato y aquí se instala
  // DENTRO del primer render —en el inicializador de un estado, que corre igual
  // en el servidor y al hidratar—, antes de que nada lo lea.
  const [catalogoCambio] = useState(() => instalarCatalogoDelServidor(catalogoInicial));
  // Si de verdad cambió algo (llegar aquí navegando, con un catálogo más nuevo
  // que el que ya había), el resto de la pantalla se entera ya fuera del render.
  useEffect(() => { if (catalogoCambio) avisarCambioDeCatalogo(); }, [catalogoCambio]);
  const listaDeGruposRef = useRef<HTMLElement | null>(null);
  const { mascara: mascaraDeGrupos } = useDesvanecidoVertical(listaDeGruposRef);
  const t = useTranslations("categories");
  const tp = useTranslations("categoriesPage");
  const locale = useLocale();
  const nativeApp = useNativeApp();
  const { user: usuario, loading: sesionCargando } = useAuth();
  const router = useRouter();
  const customCategories = useCustomCategories();
  const { directorySections } = useSiteFeatures();
  const [query, setQuery] = useState("");
  const [activeGroupKey, setActiveGroupKey] = useState(grupoInicial ?? "hogar");
  const [mobileGroupKey, setMobileGroupKey] = useState<string | null>(grupoInicial);
  // Entering a group is a new view: it opens from the top, never at the height the list had been scrolled to (owner
  // 2026-12-21). Going back to the list returns to the height it was left at. The app scrolls <main>, not the window.
  const vistaEnPantalla = useRef(mobileGroupKey);
  const alturaAlVolver = useRef<{ s: string; y: number } | "igual" | null>(null);
  useLayoutEffect(() => {
    if (vistaEnPantalla.current === mobileGroupKey) return;
    vistaEnPantalla.current = mobileGroupKey;
    const altura = alturaAlVolver.current;
    alturaAlVolver.current = null;
    // The group put back when returning from another screen: RouteScrollReset already restores its height.
    if (altura === "igual") return;
    if (!altura) { iniciarSeccionArriba(); return; }
    noInsistirArriba();
    if (!reponer(altura)) window.requestAnimationFrame(() => reponer(altura));
  }, [mobileGroupKey]);
  // The open group lives in its history entry: back from a category's results returns to that group, the screen the
  // person left, not to the list of groups (owner 2026-12-21: the arrow must land on the previous screen).
  const grupoRepuesto = useRef(false);
  const enGrupoAbierto = useRef(false);
  useLayoutEffect(() => {
    const { ccrGrupoServicios: guardado, ccrGrupoEscritorio: elegido } = estadoDeCategorias();
    // Read once from the history entry (not available on the server), before the first paint.
    if (typeof guardado === "string" || guardado === null) {
      if (guardado !== vistaEnPantalla.current) alturaAlVolver.current = "igual";
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMobileGroupKey(guardado);
    }
    // Computers: the group chosen on the left, when coming back from a category or from "Ver todo".
    if (typeof elegido === "string") setActiveGroupKey(elegido);
    grupoRepuesto.current = true;
  }, []);
  // The phone's back gesture between a group and the list: both are entries of this same address.
  useEffect(() => {
    const ruta = window.location.pathname;
    const alRecorrer = () => {
      if (window.location.pathname !== ruta) return;
      const estado = estadoDeCategorias();
      const guardado = estado.ccrGrupoServicios;
      const destino = typeof guardado === "string" || guardado === null ? guardado : grupoInicial;
      if (destino !== vistaEnPantalla.current) {
        alturaAlVolver.current = destino === null ? estado.ccrAlturaGrupos ?? null : null;
        setMobileGroupKey(destino);
      }
      if (enGrupoAbierto.current !== !!estado.ccrGrupoAbierto) {
        // A search typed inside the group does not stay over the list.
        enGrupoAbierto.current = !!estado.ccrGrupoAbierto;
        setQuery("");
      }
    };
    enGrupoAbierto.current = !!estadoDeCategorias().ccrGrupoAbierto;
    window.addEventListener("popstate", alRecorrer);
    return () => window.removeEventListener("popstate", alRecorrer);
  }, [grupoInicial]);
  useEffect(() => {
    if (!grupoRepuesto.current) return;
    const estado = estadoDeCategorias();
    if ((estado.ccrGrupoServicios ?? null) === mobileGroupKey) return;
    window.history.replaceState({ ...estado, ccrGrupoServicios: mobileGroupKey }, "");
  }, [mobileGroupKey]);
  // La línea bajo el buscador solo cuando hay contenido pasando por debajo:
  // en reposo el encabezado y la página son un mismo blanco y la raya era un
  // corte sin trabajo que hacer.
  const { cabeceraRef, conLinea } = useHairlineOnScroll();
  const categoryCatalogVersion = JSON.stringify(customCategories);
  // Every category of the tree is here, with or without places yet (owner 2026-12-07): one with no listings still leads to its
  // page, which shows the calm empty state. Built from static data only, so the first paint is the final list. Sections
  // that are OFF (health while DIR_HEALTH_ENABLED is off, everything in production) are not offered.
  const dirOn = directorySections.length > 0;
  const en = locale === "en";
  const menu = useMemo(() => {
    void categoryCatalogVersion;
    return dirOn ? menuGroups(directorySections as readonly string[], locale) : [];
  }, [categoryCatalogVersion, dirOn, directorySections, locale]);
  const itemByKey = useMemo(() => new Map<string, MenuItem>(menu.flatMap((g) => g.items.map((i) => [i.key, i]))), [menu]);
  const etiqueta = (id: string) => itemByKey.get(id)?.label ?? getCategoryLabel(id, locale);
  const enlace = (id: string) => itemByKey.get(id)?.href ?? rutaDeBusqueda({ categoria: id });
  const icono = (id: string) => itemByKey.get(id)?.icon ?? categoryIcon(id);
  const tieneServicios = (ids: readonly string[]) => !dirOn || ids.some((id) => itemByKey.get(id)?.services?.length);
  // Owner 2026-12-22 («por qué restaurantes se repite»): the row of the whole section, named like its group (Restaurantes,
  // Supermercados), is not listed inside the group: «Ver todo» opens it. A typed search still finds it.
  const filaDelGrupo = (group: { label: string; ids: readonly string[] }) => dirOn ? group.ids.find((id) => normalizeText(etiqueta(id)) === normalizeText(group.label)) : undefined;
  const filasDe = (group: { label: string; ids: readonly string[] }) => { const propia = filaDelGrupo(group); return propia ? group.ids.filter((id) => id !== propia) : group.ids; };
  const hayVerTodo = (group: { label: string; ids: readonly string[] }) => !!filaDelGrupo(group) || tieneServicios(group.ids);
  const verTodo = (group: { key: string; label: string; ids: readonly string[] }) => { const propia = filaDelGrupo(group); return propia ? enlace(propia) : `/profesionales?grupo=${group.key}`; };
  const groups = useMemo(() => {
    void categoryCatalogVersion;
    const categories = getAllCategories();
    if (!dirOn) {
      // Production (directory off): the catalogue groups exactly as they are.
      const idsByGroup = new Map<string, string[]>();
      for (const category of categories) idsByGroup.set(category.groupId, [...(idsByGroup.get(category.groupId) ?? []), category.id]);
      return getAllCategoryGroups().map((group) => ({
        key: group.id,
        Icon: serviceGroupIcon(group.id, group.iconKey),
        label: getCategoryGroupLabel(group.id, locale),
        ids: idsByGroup.get(group.id) ?? [],
      })).filter((group) => group.ids.length > 0);
    }
    // All the headings, also the ones without categories yet.
    return menu.map((g) => ({ key: g.id, Icon: g.Icon, label: g.label, ids: g.items.map((i) => i.key) }));
  }, [categoryCatalogVersion, dirOn, locale, menu]);
  const categoriesById = useMemo(
    () => {
      void categoryCatalogVersion;
      return new Map(getAllCategories().map((category) => [category.id, category]));
    },
    [categoryCatalogVersion],
  );
  /** Row that lists each service: its own, or the business category it was merged into (one row per intent). */
  const rowOfService = useMemo(() => new Map([...itemByKey.values()].flatMap((item) => (item.services ?? []).map((id) => [id, item.key] as const))), [itemByKey]);
  const normalizedQuery = normalizeText(query.trim());
  const matchedIds = useMemo(() => {
    if (!normalizedQuery) return null;
    const lugares = [...itemByKey.values()].filter((item) => item.section && normalizeText(item.words).includes(normalizedQuery)).map((item) => item.key);
    return new Set([...searchCategories(query, locale).map((category) => rowOfService.get(category.id) ?? category.id), ...lugares]);
  }, [itemByKey, locale, normalizedQuery, query, rowOfService]);
  const visibleGroups = useMemo(() => groups
    .map((group) => ({
      ...group,
      visibleIds: matchedIds ? group.ids.filter((id) => matchedIds.has(id)) : [...group.ids],
      bestScore: matchedIds
        ? Math.max(0, ...group.ids
          .filter((id) => matchedIds.has(id))
          .map((id) => {
            const item = itemByKey.get(id);
            const services = (item?.services ?? [id]).flatMap((service) => categoriesById.get(service) ?? []);
            const score = Math.max(0, ...services.map((category) => categorySearchScore(category, query, locale)));
            if (!item?.section) return score;
            // A place row that starts with what was typed («Playas») goes before a service found by a looser match.
            return Math.max(score, normalizeText(item.label).startsWith(normalizedQuery) ? 110 : 45);
          }))
        : 0,
    }))
    .filter((group) => group.visibleIds.length > 0 || !matchedIds)
    .sort((a, b) => {
      const aOther = isOtherCategoryGroup(a.key, a.label);
      const bOther = isOtherCategoryGroup(b.key, b.label);
      if (aOther !== bOther) return aOther ? 1 : -1;
      if (!matchedIds) return 0;
      if (a.bestScore !== b.bestScore) return b.bestScore - a.bestScore;
      const aLabel = normalizeText(a.label);
      const bLabel = normalizeText(b.label);
      const aLabelMatch = aLabel.includes(normalizedQuery) ? 1 : 0;
      const bLabelMatch = bLabel.includes(normalizedQuery) ? 1 : 0;
      if (aLabelMatch !== bLabelMatch) return bLabelMatch - aLabelMatch;
      return b.visibleIds.length - a.visibleIds.length;
    }), [categoriesById, groups, itemByKey, locale, matchedIds, normalizedQuery, query]);
  const searchResults = useMemo(() => visibleGroups.flatMap((group) =>
    group.visibleIds.map((id) => ({ id, groupLabel: group.label, Icon: group.Icon }))
  ), [visibleGroups]);
  const resultCount = useMemo(
    () => visibleGroups.reduce((sum, group) => sum + group.visibleIds.length, 0),
    [visibleGroups],
  );
  const activeGroup = groups.find((group) => group.key === activeGroupKey) ?? groups[0];
  // Directory on: the order of the tree, the same on phones and computers. Production: alphabetical.
  const mobileGroups = useMemo(() => dirOn ? visibleGroups : [...visibleGroups].sort((a, b) => {
    const aOther = isOtherCategoryGroup(a.key, a.label);
    const bOther = isOtherCategoryGroup(b.key, b.label);
    if (aOther !== bOther) return aOther ? 1 : -1;
    if (matchedIds && a.bestScore !== b.bestScore) return b.bestScore - a.bestScore;
    return a.label.localeCompare(b.label, locale);
  }), [dirOn, locale, matchedIds, visibleGroups]);
  const orderedGroups = useMemo(() => dirOn ? groups : [...groups].sort((a, b) => {
    const aOther = isOtherCategoryGroup(a.key, a.label);
    const bOther = isOtherCategoryGroup(b.key, b.label);
    if (aOther !== bOther) return aOther ? 1 : -1;
    return a.label.localeCompare(b.label, locale);
  }), [dirOn, groups, locale]);
  const mobileGroup = mobileGroupKey
    ? mobileGroups.find((group) => group.key === mobileGroupKey) ?? null
    : null;
  const servicesTitle = en ? "Categories" : "Categorías";
  const serviceSearchPlaceholder = locale === "en" ? "What do you need today?" : "¿Qué necesita hoy?";
  const serviceResultsTitle = locale === "en" ? "Matching categories" : "Categorías encontradas";

  function submitSearch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!query.trim()) {
      router.push(withBar("/profesionales"));
      return;
    }
    const first = searchResults[0]?.id;
    if (first) router.push(withBar(enlace(first)));
    else router.push(withBar("/profesionales"));
  }

  /** The arrow of a group: a step back when the list is behind it; opened from another screen (a heading of the home), that
   *  screen; without one, the list of headings. */
  function volverDelGrupo() {
    if (estadoDeCategorias().ccrGrupoAbierto) window.history.back();
    else if (mobileGroupKey === grupoInicial) volverAPantallaAnterior(() => setMobileGroupKey(null));
    else setMobileGroupKey(null);
  }

  function clearMobileSearch() {
    setQuery("");
    setMobileGroupKey(null);
  }

  // B4 (motion brief 2026-12-16): the category list opens like an iris from the group that was tapped, scale only.
  // The origin is the tapped row's centre measured against the list it replaces (phone) or the panel beside it
  // (computer), read before the jump to the top; both sit at the same place after it.
  const [iris, setIris] = useState<{ x: number; y: number; n: number } | null>(null);
  const selectGroup = useCallback((groupKey: string, mobile: boolean, origen?: HTMLElement) => {
    const marco = origen ? (mobile ? origen.closest("section") : origen.closest("[data-categorias-servicios]")?.querySelector("[data-grupo-panel]")) : null;
    if (origen && marco) {
      const r = origen.getBoundingClientRect();
      const m = marco.getBoundingClientRect();
      setIris((prev) => ({ x: r.left + r.width / 2 - m.left, y: r.top + r.height / 2 - m.top, n: (prev?.n ?? 0) + 1 }));
    }
    const estado = estadoDeCategorias();
    if (mobile) {
      // The group is one more history entry (same address): the phone's back gesture returns to the list, at its height.
      // A second tap on the row while the group opens adds nothing.
      if (estado.ccrGrupoServicios !== groupKey) {
        window.history.replaceState({ ...estado, ccrAlturaGrupos: alturaDeLaLista() }, "");
        // The app's «first screen» tag (mobile-app-bridge) belongs to the list only.
        window.history.pushState({ ...estado, ccrGrupoServicios: groupKey, ccrGrupoAbierto: true, ccrAlturaGrupos: undefined, __ccrNativeBackRoot: undefined }, "");
        enGrupoAbierto.current = true;
      }
    } else {
      // Computers: choosing another group is not one more step back, only what this entry shows when returning to it.
      window.history.replaceState({ ...estado, ccrGrupoEscritorio: groupKey }, "");
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
    startTransition(() => {
      if (mobile) setMobileGroupKey(groupKey);
      else setActiveGroupKey(groupKey);
    });
  }, []);

  const renderServiciosSearch = (inline: boolean) => (
            <form onSubmit={submitSearch} data-testid="services-page-mobile-search" className={inline ? "" : "px-4 pb-4"}>
              <div className="ccr-section-search flex h-11 w-full items-center gap-3 rounded-[10px] border border-[#e5e7eb] bg-white px-4 transition-colors focus-within:ring-2 focus-within:ring-[#009FD9]/20">
                <Search className="h-5 w-5 shrink-0 text-[#162543]" />
                <input
                  type="text"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setMobileGroupKey(null);
                  }}
                  placeholder={serviceSearchPlaceholder}
                  aria-label={serviceSearchPlaceholder}
                  className="h-11 min-w-0 flex-1 bg-transparent text-[15px] font-semibold text-[#162543] placeholder:text-[#8f9aaa] focus:outline-none"
                />
                {query && (
                  <button type="button" onClick={clearMobileSearch} className="grid h-8 w-8 place-items-center rounded-full text-[#8b96a5]" aria-label={tp("clearSearch")}>
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </form>
  );
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <div className="hidden lg:block">
        <LandingNavbar />
        <div className="ccr-navbar-spacer h-16" aria-hidden />
      </div>
      <div className="lg:hidden">
        <LandingNavbar mobileSearch={false} drawerOnly />
      </div>

      <main className="flex-1 bg-[#f4f7fa] lg:bg-white">
        {/* Gray canvas under the white bar (owner 2026-12-11: «el navbar se siente como una sección más»): with page and bar
            the same white, the bar read as one more block of the page. The bar stays white (it matches the iPhone status bar),
            the rows are white cards on the gray, like «Mi panel». */}
        <section data-services-mobile="" className="mx-auto min-h-[100dvh] w-full bg-[#f4f7fa] pb-[calc(2rem+env(safe-area-inset-bottom))] [.ccr-native-app_&]:pb-3 lg:hidden">
          <header ref={cabeceraRef} className={cn("ccr-cabecera-pegada ccr-tope-seguro sticky top-0 z-20 border-b bg-white transition-colors duration-200", conLinea ? "border-[#e5e7eb]" : "border-transparent")}>
            {mobileGroup ? (
              <div className={cn(CABECERA_FILA_CENTRADA, hayVerTodo(mobileGroup) && "pr-[88px]")}>
                <button
                  type="button"
                  onClick={volverDelGrupo}
                  data-native-back="service-group"
                  className={cn("absolute left-4 top-1/2 -translate-y-1/2", CABECERA_BOTON)}
                  aria-label={locale === "en" ? "Back to categories" : "Volver a categorías"}
                >
                  <ArrowLeft className={cn(CABECERA_GLIFO, "stroke-[2.4]")} />
                </button>
                {/* One line always (owner 2026-12-22): the size follows the length of the name and the width of the phone. */}
                <h1
                  data-group-title
                  className={cn(CABECERA_TITULO, "whitespace-nowrap text-center")}
                  style={{ fontSize: `min(19px, calc((100vw - ${hayVerTodo(mobileGroup) ? 148 : 116}px) / ${(mobileGroup.label.length * 0.57).toFixed(2)}))` }}
                >{mobileGroup.label}</h1>
                {/* The whole group, as a short link on the bar (owner 2026-12-11): no «Todos los servicios de X» row repeating
                    the group name. Only for a group with trades: a heading made only of places has no professional search. */}
                {hayVerTodo(mobileGroup) && (
                  <Link
                    href={verTodo(mobileGroup)}
                    data-group-see-all=""
                    aria-label={en ? `See all of ${mobileGroup.label}` : `Ver todo en ${mobileGroup.label}`}
                    className="absolute right-3 top-1/2 inline-flex min-h-10 -translate-y-1/2 items-center rounded-xl px-2 text-[15px] font-bold text-[#009FD9] hover:bg-[#eef5f9]"
                  >
                    {en ? "See all" : "Ver todo"}
                  </Link>
                )}
              </div>
            ) : (
              <div className={CABECERA_FILA}>
                <button data-ccr-menu-burger=""
                  type="button"
                  onClick={() => window.dispatchEvent(new Event("ccr:open-mobile-menu"))}
                  className={cn(CABECERA_BOTON, "-ml-2.5")}
                  aria-label={locale === "en" ? "Open menu" : "Abrir menú"}
                >
                  <Menu className="h-5 w-5" strokeWidth={2.5} />
                </button>
                <SectionBrand title={servicesTitle} compact={PHONE_DIRECTORY_HEADER && directorySections.length > 0} />
                {PHONE_DIRECTORY_HEADER && directorySections.length > 0 && <div data-section-header-search className="min-w-0 flex-1">{renderServiciosSearch(true)}</div>}
                {/* El icono de Mensajes es de la barra de la APP: en la web se
                    llega desde el menú y desde el panel. */}
                <div className="ml-auto flex shrink-0 items-center gap-0.5">
                  {nativeApp ? (usuario ? <NotificationBell scope="all" /> : null) : (
                    /* El acceso SOLO sin sesión. Esta cabecera es propia de la
                       pantalla —no la barra—, así que no se enteraba de la
                       sesión y enseñaba la silueta de «Iniciar sesión» a quien
                       ya estaba dentro. Mientras la sesión se resuelve no se
                       pinta nada: evita que el icono aparezca y desaparezca. */
                    !sesionCargando && (usuario ? <NotificationBell scope="all" /> : <HeaderAccountLink />)
                  )}
                </div>
                <BotonDelAsistente />
              </div>
            )}

            {!(PHONE_DIRECTORY_HEADER && directorySections.length > 0) && renderServiciosSearch(false)}
          </header>

          {query.trim() && resultCount === 0 ? (
            <section className="mx-4 mt-4 rounded-2xl border border-[#e5e7eb] bg-white text-center shadow-sm">
              {/* El MISMO vacío del resto del app; el borde de antes era más
                  oscuro que el de cualquier tarjeta del sitio. */}
              <PanelEmptyState plano icon={Search} title={tp("notListed")} description={tp("suggestDescription")} className="min-h-0 pb-0" />
              <div className="mx-auto flex max-w-xl flex-col items-center px-5 pb-10">
                <CategorySuggestionBox
                  prominent
                  defaultName={query}
                  notListedLabel={tp("suggestCta")}
                  placeholder={tp("suggestPlaceholder")}
                  sendLabel={tp("suggestSend")}
                  sendingLabel={tp("suggestSending")}
                  cancelLabel={tp("cancel")}
                  thanksLabel={tp("suggestThanks")}
                />
              </div>
            </section>
          ) : query.trim() && resultCount > 0 ? (
            <section className="mx-4 mt-3 overflow-hidden rounded border border-[#d7e1ea] bg-white">
              <p className="sr-only">
                {serviceResultsTitle}
              </p>
              {/* Cada oficio lleva a SU página, no a los resultados de búsqueda.
                  Antes todos apuntaban a `/profesionales?categoria=X`, así que las 784
                  páginas por oficio y provincia —que existen, están bien hechas
                  y están en el sitemap— no recibían UN SOLO enlace desde el
                  sitio. Search Console lo dijo con todas sus letras: «Página de
                  referencia: no se ha detectado ninguna» y «Último rastreo:
                  N/D». Google las conocía solo por el sitemap y nunca las
                  visitó, porque una página a la que nadie enlaza parece una
                  página que no importa.

                  La cadena ya estaba armada del segundo eslabón en adelante: la
                  página de oficio enlaza a sus provincias y a los perfiles, y
                  tiene salida a `/profesionales` para quien quiera filtrar. Solo
                  faltaba el primero. */}
              {searchResults.map(({ id, groupLabel }) => {
                const IconoFamilia = icono(id);
                return (
                <Link key={id} href={enlace(id)} className="flex min-h-[62px] items-center justify-between gap-3 border-b border-[#d7e1ea] px-4 py-3 last:border-b-0">
                  <span className={ROW_ICON_SM}><IconoFamilia aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] font-extrabold leading-tight text-[#162543] [overflow-wrap:anywhere]">
                      {etiqueta(id)}
                    </span>
                    <span className="mt-0.5 block text-xs font-semibold text-[#7b8794]">{groupLabel}</span>
                  </span>
                  <ChevronRight className="h-6 w-6 shrink-0 text-[#c2c7cc]" />
                </Link>
                );
              })}
            </section>
          ) : mobileGroup ? (
            // Same rows as production (owner 2026-12-07: no photo tiles). A place category (restaurants,
            // pharmacies...) is one more row and opens its own page.
            mobileGroup.visibleIds.length === 0 ? (
              <PanelEmptyState plano tamano="compacto" icon={mobileGroup.Icon} title={tp("emptyHeading")} className="mx-4 mt-3 min-h-[9rem] rounded border border-[#d7e1ea] bg-white" />
            ) : (
            <section data-group-service-rows data-iris={iris ? "" : undefined} style={iris ? { transformOrigin: `${iris.x}px ${iris.y}px` } : undefined} className="mx-4 mt-3 overflow-hidden rounded border border-[#d7e1ea] bg-white">
              {(matchedIds ? mobileGroup.visibleIds : filasDe(mobileGroup)).map((id) => {
                const IconoFila = dirOn ? icono(id) : null;
                return (
                <Link key={id} href={enlace(id)} data-group-service-row={id} className="flex min-h-[62px] items-center gap-3 border-b border-[#d7e1ea] px-4 py-3 last:border-b-0">
                  {IconoFila && (
                    <span className={ROW_ICON_SM}>
                      <IconoFila className="h-[18px] w-[18px]" aria-hidden />
                    </span>
                  )}
                  <span className="min-w-0 text-[16px] font-extrabold leading-tight text-[#162543] [overflow-wrap:anywhere]">
                    {etiqueta(id)}
                  </span>
                </Link>
                );
              })}
            </section>
            )
          ) : (
              <section data-services-groups className="mx-4 mt-3 overflow-hidden rounded border border-[#d7e1ea] bg-white">
                {mobileGroups.map((group) => {
                  const IconoGrupo = group.Icon;
                  return (
                    <button
                      key={group.key}
                      type="button"
                      data-testid="services-mobile-group-option"
                      onClick={(event) => selectGroup(group.key, true, event.currentTarget)}
                      className="flex min-h-[62px] w-full items-center justify-between gap-3 border-b border-[#d7e1ea] bg-white px-4 py-3 text-left last:border-b-0"
                    >
                      <span className={rowIconTono("hielo", "sm")}>
                        <IconoGrupo className="h-[18px] w-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1 text-[16px] font-extrabold leading-tight text-[#162543] [overflow-wrap:anywhere]">{group.label}</span>
                      <ChevronRight className="h-6 w-6 shrink-0 text-[#c2c7cc]" />
                    </button>
                  );
                })}
              </section>
          )}
        </section>

        <div className="hidden lg:block">
        {/* SIN PORTADA. «SERVICIOS · Encuentra el servicio que necesitas» decía
            en dos renglones grandes lo que la pantalla ya demuestra: el buscador
            y la lista de servicios están justo debajo. Empujaba lo que sirve
            media pantalla hacia abajo, y ninguna otra sección del app se
            presenta a sí misma. El título sigue en la pestaña del navegador y
            en los metadatos, que es donde hace falta para Google. */}
        <section className="px-4 pb-16 pt-6 lg:pt-8">
          <div className="mx-auto max-w-6xl">
          {/* Parity audit 2026-12-11: the phone header says «Categorías» over its search; the computer showed neither title nor
              a search of its own outside the card (the search sat as a box inside the box). Same title and search, one row. */}
          <div className="mb-5 flex items-center gap-6">
            <h1 className="shrink-0 text-[28px] font-extrabold leading-tight text-[#162543]">{servicesTitle}</h1>
            <div className="min-w-0 max-w-xl flex-1">
              <form
                onSubmit={submitSearch}
                data-testid="services-page-search"
                className="flex h-11 w-full items-center gap-3 rounded-[10px] border border-[#e5e7eb] bg-white px-4 text-left transition-colors focus-within:ring-2 focus-within:ring-[#009FD9]/20"
              >
                <Search className="h-5 w-5 shrink-0 text-[#162543]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={serviceSearchPlaceholder}
                  aria-label={serviceSearchPlaceholder}
                  className="h-11 min-w-0 flex-1 bg-transparent text-[15px] font-semibold text-gray-700 placeholder:text-gray-400 focus:outline-none"
                />
                {query && (
                  <button type="button" onClick={() => setQuery("")} className="rounded-full p-1.5 text-[#68778d] hover:bg-[#f3f4f6] hover:text-[#374151]" aria-label={tp("clearSearch")}>
                    <X className="h-4 w-4" />
                  </button>
                )}
              </form>
            </div>
          </div>
          <div className="overflow-hidden rounded-[28px] border border-[#e5e7eb] bg-white shadow-xl">

            {query.trim() && resultCount === 0 ? (
              <section className="text-center">
                <PanelEmptyState plano icon={Search} title={tp("notListed")} description={tp("suggestDescription")} className="min-h-0 pb-0" />
                <div className="mx-auto flex max-w-xl flex-col items-center px-4 pb-10 sm:px-6">
                  <CategorySuggestionBox
                    prominent
                    defaultName={query}
                    notListedLabel={tp("suggestCta")}
                    placeholder={tp("suggestPlaceholder")}
                    sendLabel={tp("suggestSend")}
                    sendingLabel={tp("suggestSending")}
                    cancelLabel={tp("cancel")}
                    thanksLabel={tp("suggestThanks")}
                  />
                </div>
              </section>
            ) : query.trim() && resultCount > 0 ? (
              <section className="scroll-mt-32 lg:min-h-[460px]">
                <div className="min-w-0 p-4">
                  <div className="mb-3 flex items-end justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="sr-only">
                        {serviceResultsTitle}
                      </h2>
                      <p className="text-[13px] font-medium text-[#68778d]">
                        {tp("optionsCount", { count: searchResults.length })}
                      </p>
                    </div>
                  </div>

                  <div className={`grid gap-1.5 ${searchResults.length === 1 ? "max-w-[320px] grid-cols-1" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"}`}>
                    {searchResults.map(({ id, groupLabel }) => (
                      <Link
                        key={id}
                        href={enlace(id)}
                        className="group flex min-h-12 items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-semibold leading-snug text-[#374151] transition-colors hover:bg-[#EBF5FB] hover:text-[#0089bb]"
                      >
                        <span className="min-w-0">
                          <span className="block [overflow-wrap:anywhere]">{etiqueta(id)}</span>
                          <span className="mt-0.5 block text-[11px] font-semibold text-[#8a94a6] group-hover:text-[#6b7280]">{groupLabel}</span>
                        </span>
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#cbd5e1] transition-colors group-hover:bg-[#EAF7FD] group-hover:text-[#009FD9]">
                          <ChevronRight className="h-4 w-4" />
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              </section>
            ) : (
              <>
                <section data-categorias-servicios className="grid scroll-mt-32 lg:min-h-[560px] lg:grid-cols-[300px_minmax(0,1fr)]">
                  {/* EN COMPUTADORA LA LISTA SE DESPLAZA POR DENTRO Y SE DESVANECE
                      ABAJO. Medía lo que midiera la columna de al lado y estaba
                      en `overflow-hidden`: con un grupo corto elegido (Creatividad,
                      12 opciones) la columna quedaba más baja que las 17 categorías
                      y las últimas se cortaban SIN forma de llegar a ellas. Ahora
                      la lista se desplaza y el velo del borde deja ver la fila
                      cortada, que es lo que dice «hay más». */}
                  <aside ref={listaDeGruposRef} style={{ maskImage: mascaraDeGrupos, WebkitMaskImage: mascaraDeGrupos }} className="min-w-0 overflow-hidden border-b border-[#eef2f6] bg-white p-2 lg:overflow-y-auto lg:border-b-0 lg:border-r">
                    <Carril className="flex w-full min-w-0 gap-2 overflow-x-auto pb-1 lg:block lg:space-y-1 lg:overflow-visible lg:pb-0">
                      {/* Same order as the phone list (parity audit 2026-12-11). */}
                      {orderedGroups.map((group) => {
                        const Icon = group.Icon;
                        const active = group.key === activeGroup.key;
                        return (
                          <button
                            key={group.key}
                            type="button"
                            data-testid="services-group-option"
                            onClick={(event) => selectGroup(group.key, false, event.currentTarget)}
                            className={`group flex min-h-[48px] shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors lg:w-full ${
                              active ? "bg-white text-[#162543] shadow-sm" : "text-[#526173] hover:bg-white/80 hover:text-[#162543]"
                            }`}
                          >
                            <IconBadge icon={Icon} active={active} tono="hielo" className="!shadow-none" />
                            <span className="min-w-[130px] flex-1 lg:min-w-0">
                              <span className="block text-sm font-bold leading-tight [overflow-wrap:anywhere]">{group.label}</span>
                              <span className="mt-0.5 block text-[11px] font-medium text-[#68778d]">
                                {(!dirOn || group.ids.length > 0) && tp("optionsCount", { count: filasDe(group).length })}
                              </span>
                            </span>
                            <ChevronRight className={`h-4 w-4 shrink-0 ${active ? "text-[#009FD9]" : "text-[#cbd5e1]"}`} />
                          </button>
                        );
                      })}
                    </Carril>
                  </aside>

                  <div data-grupo-panel className="min-w-0 p-4">
                    {/* Keyed by the click count: each group change replays the iris; the first paint does not animate. */}
                    <div key={iris?.n ?? 0} data-iris={iris ? "" : undefined} style={iris ? { transformOrigin: `${iris.x}px ${iris.y}px` } : undefined}>
                    <div className="mb-3 flex items-end justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="break-words text-lg font-extrabold leading-tight text-[#162543]">
                          {activeGroup.label}
                        </h2>
                        <p className="mt-0.5 text-[11px] font-medium text-[#68778d]">
                          {(!dirOn || activeGroup.ids.length > 0) && tp("optionsCount", { count: filasDe(activeGroup).length })}
                        </p>
                      </div>
                      {/* «Ver todo», as on the phone group bar (parity audit 2026-12-11): only for a group with trades. */}
                      {hayVerTodo(activeGroup) && (
                        <Link
                          href={verTodo(activeGroup)}
                          data-group-see-all-desktop=""
                          aria-label={en ? `See all of ${activeGroup.label}` : `Ver todo en ${activeGroup.label}`}
                          className="inline-flex min-h-9 shrink-0 items-center rounded-xl px-3 text-[14px] font-bold text-[#009FD9] hover:bg-[#eef5f9]"
                        >
                          {en ? "See all" : "Ver todo"}
                        </Link>
                      )}
                    </div>

                    {activeGroup.ids.length > 0 ? (
                      // The tree reads down each column (a category, then the ones inside it); production keeps its grid.
                      <div className={dirOn ? "columns-2 gap-3" : "grid grid-cols-1 gap-1.5 sm:grid-cols-2"}>
                        {filasDe(activeGroup).map((id) => {
                          const IconoFila = dirOn ? icono(id) : null;
                          return (
                          <Link
                            key={id}
                            href={enlace(id)}
                            data-group-service-row={dirOn ? id : undefined}
                            className={cn("group flex min-h-10 items-center justify-between gap-2 rounded-xl py-2 pr-3 text-sm font-semibold leading-snug text-[#374151] transition-colors hover:bg-[#EBF5FB] hover:text-[#0089bb]", "pl-3", dirOn && "break-inside-avoid")}
                          >
                            {IconoFila && (
                              <IconBadge icon={IconoFila} className="!shadow-none" />
                            )}
                            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                              {etiqueta(id) || t(id as any)}
                            </span>
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#cbd5e1] transition-colors group-hover:bg-[#EAF7FD] group-hover:text-[#009FD9]">
                              <ChevronRight className="h-4 w-4" />
                            </span>
                          </Link>
                          );
                        })}
                      </div>
                    ) : (
                      <PanelEmptyState
                        plano
                        tamano="compacto"
                        icon={dirOn ? activeGroup.Icon : Wrench}
                        title={dirOn ? tp("emptyHeading") : locale === "en" ? "This section does not have published services yet." : "Esta sección todavía no tiene servicios publicados."}
                        className="min-h-[9rem]"
                      />
                    )}
                    </div>
                  </div>
                </section>
              </>
            )}
          </div>
          </div>
        </section>
        </div>
      </main>

      <LandingFooter />
    </div>
  );
}
