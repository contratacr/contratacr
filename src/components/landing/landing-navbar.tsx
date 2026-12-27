"use client";
import { capacidadVigente as capacidadReciente, leerCapacidadGuardada, recordarCapacidad } from "@/lib/account-capability";
import { withBar } from "@/components/layout/tap-feedback";
import { SEARCH_SHEET_ROW, SEARCH_SHEET_LEADING, SEARCH_SHEET_INPUT } from "@/components/search/search-field-layout";

import { replayEarlyMenuTap } from "@/lib/early-menu-tap";
import { SectionBrand } from "@/components/layout/section-brand";
import { ContrataCRLogo, ContrataCRMark } from "@/components/brand/brand-logo";
import { DesktopAppMenu } from "./desktop-app-menu";
import { MobileAppStoreMenuLink } from "@/components/mobile/mobile-app-store-menu-link";
import { SocialLinks } from "./social-links";
import { tableroTraeSuBuscador } from "@/lib/marketplace-url";
import { EMPLEOS_VISIBLE } from "@/lib/feature-flags";
import { DIRECTORY_SECTION_LABELS, directorySectionLabel, unifiedSearchPlaceholder, withDirectoryLocation } from "@/lib/search/directory-search";
import { BotonDelAsistente } from "@/components/asistente/boton-de-cabecera";
import { useSiteFeatures } from "@/components/site-features";
import { placeViewName, treeGroup, treeGroupLabel, treeGroupOfService, viewRow } from "@/lib/directory/group-tree";
import { dedupeSuggestionsByConcept, suggestionConceptKey } from "@/lib/search/suggestion-dedupe";
import { prefijoDeIdioma, rutaConIdioma } from "@/lib/prefijo-de-idioma";
import { useRouter as useRouterDeNext } from "next/navigation";

import { useContext, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, useTransition, type ReactNode } from "react";
import { soltarFoco } from "@/lib/soltar-foco";
import { Home, Sparkles,
  X, Menu, ChevronDown, ChevronRight, Search, MapPin, List, Map as MapIcon, ArrowLeft, Share2,
  Briefcase, LayoutGrid, Wrench,
  UserRound, UserRoundPlus, LogOut, FileText, Settings, MoreHorizontal,
  HelpCircle, ListChecks, Lightbulb, Headset, Globe2, Shield, Mail, MessageSquareText, ClipboardList, Clock, Bookmark, FileSignature, FileUser, Tag } from "lucide-react";
import { Link, useRouter, usePathname } from "@/i18n/navigation";
import { readRecentVisits, clearRecentVisits, leerBusquedasRecientesConFecha, guardarBusquedaReciente, olvidarBusquedaReciente, olvidarBusquedasRecientes, removeRecentVisit, type BusquedaReciente, type RecentVisit } from "@/lib/recent-visits";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { signOutToHome } from "@/lib/auth/sign-out";
import { useAuth } from "@/hooks/use-auth";
import { useManagesBusiness } from "@/hooks/use-manages-business";
import { Store } from "lucide-react";
import { canOffer } from "@/lib/auth/capabilities";
import { useMode } from "@/hooks/use-mode";
import { AnchoredDropdown } from "@/components/ui/anchored-dropdown";
import { SearchContextSummary } from "@/components/search/search-context-summary";
import { SupportLink } from "@/components/support/support-link";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { NavMessagesIcon } from "@/components/layout/nav-messages-icon";
import { prefetchDashboardBootstrap } from "@/lib/dashboard-bootstrap-cache";
import "./menu-movimiento.css";
import { prefetchConversations } from "@/lib/direct-chat/conversations-cache";
import { marcarPrecargada, precargarUnaVez } from "@/lib/precargar-una-vez";
import { trackMetaEvent } from "@/lib/analytics/meta-pixel";
import { useNativeApp } from "@/hooks/use-native-app";
import { NativeAppInicial } from "@/hooks/native-app-inicial";
import { ALL_CATEGORIES, searchCategories, normalizeText, getCategoryLabel, getCategoryGroupLabel, getAllCategories, getAllCategoryGroups, getCategoryGroupId, esServicioDelCatalogo } from "@/lib/data/categories";
import { useCustomCategories } from "@/lib/data/use-custom-categories";
import { oficiosDeArranque } from "@/lib/data/oficios-de-arranque";

import { allLocationSuggestions, searchLocations, resolveLocation, locationSuggestionKey, locationSuggestionContext, type LocationSuggestion } from "@/lib/data/location-search";
import { abrirCapa, type CapaAbierta } from "@/lib/cerrar-con-atras";
import { lockBodyScroll, olvidarDesplazamientoGuardado } from "@/lib/body-scroll-lock";
import { useContainedTouchScroll } from "@/hooks/use-contained-touch-scroll";
import { PersistentScrollIndicator } from "@/components/ui/persistent-scroll-indicator";
import { repairVisibleText } from "@/lib/text/repair-visible-text";
import { nuevaEleccion, valorTrasEleccion, type Eleccion } from "@/lib/search/eleccion-de-sugerencia";
import { OfferTagPercentIcon } from "@/components/icons/offer-tag-percent-icon";
import { CABECERA_GLIFO, CABECERA_TITULO } from "@/components/layout/cabecera";
import { esRutaDeBusqueda, rutaDeBusqueda } from "@/lib/buscar-url";
import { exactPlaceHref } from "@/lib/search/exact-place-search";
import { namedPlaceTyping, type NamedPlace } from "@/lib/search/named-place";
import { idiomaDe } from "@/lib/prefijo-de-idioma";
import { serviceForTypedText } from "@/lib/search/service-from-text";
import { useParametrosDeBusqueda } from "@/hooks/use-parametros-de-busqueda";
import { CategoriesMegaMenu } from "./categories-mega-menu";
import { getProfessionalDisplayName } from "@/lib/display-name";
import { PRO_UI_ENABLED } from "@/lib/pro/enabled-client";
import { rowIconTono, ROW_ICON_SM } from "@/lib/visuals/row-icon";
import { type TonoIcono } from "@/lib/iconos-tonos";
import { readMyBar } from "@/lib/session/my-account";

/* --- La marca (el cuadrito «CR») ---
 *
 * UN solo tamaño, 32 px, en todas partes: la barra de arriba, el pie, las
 * cabeceras de sección y el panel de administración. Antes había tres —36 en la
 * barra de computadora, 32 en la del teléfono, 28 en el pie y al lado del
 * título de una sección—, así que el mismo dibujo, en el mismo rincón de
 * arriba a la izquierda, cambiaba de tamaño al pasar de la portada a Empleos.
 * 32 es el que cabe en las tres alturas de barra que existen (56, 60 y 64 px)
 * dejando el mismo aire arriba y abajo, y el que ya usaba la barra del teléfono,
 * que es donde se ve casi siempre.
 */
export { ContrataCRLogo, ContrataCRMark } from "@/components/brand/brand-logo";

// Fuera del hook: el compilador de React no deja modificar `document` dentro de él.
function escribirCookie(valor: string) {
  document.cookie = valor;
}

/** Changing the language keeps the menu open (owner 2026-12-23): the page of the other language draws its own navbar, which
 *  opens already in place. Only for the change itself, never for a later visit. */
let menuTrasIdioma: { alto: number; hasta: number } | null = null;
const menuPorIdioma = () => (menuTrasIdioma && menuTrasIdioma.hasta > Date.now() ? menuTrasIdioma : null);

export function useSwitchLang() {
  // El router de Next, no el de next-intl: con `{ locale }` next-intl fuerza el
  // prefijo también para el español (/es/servicios) y el middleware responde
  // 308 a / —también a la petición RSC del cambio—. Next revalida esa respuesta
  // contra su `_rsc` y vuelve a saltar a /es/…: un bucle de redirecciones hasta
  // que el navegador se rinde y Next recarga la página entera, segundos
  // después y con <html lang="en"> mientras tanto. La dirección de cada idioma
  // se arma aquí con la misma regla que el resto del app: español sin prefijo.
  const router = useRouterDeNext();
  const pathname = usePathname();
  const locale = useLocale();
  const [, startTransition] = useTransition();
  const otroIdioma = locale === "en" ? "es" : "en";

  // La otra versión se precarga recién cuando el dedo o el ratón llegan al
  // botón (ver `precargar`). Antes se bajaba en TODAS las páginas, por si
  // acaso: ~200 KB por pantalla para algo que casi nadie usa (7-oct-2026).
  const precargar = () => router.prefetch(rutaConIdioma(otroIdioma, pathname));

  useEffect(() => {
    document.documentElement.removeAttribute("data-locale-switch");
  }, [locale]);

  const cambiar = (lang: string) => {
    const currentState =
      typeof window === "undefined" ? "" : `${window.location.search}${window.location.hash}`;
    if (typeof window !== "undefined") {
      // ELEGIR el idioma con este botón sí se recuerda: un año. Antes era
      // cookie de sesión y quien elegía inglés volvía a encontrarse el sitio en
      // español la próxima vez —una decisión explícita que el app olvidaba—.
      // Lo que NO se recuerda entre visitas es el idioma que uno solo viene
      // LEYENDO por un enlace: esa marca la pone el middleware como cookie de
      // sesión. Así el inglés de paso no se queda pegado para siempre, pero el
      // inglés elegido a mano sí manda.
      escribirCookie(`NEXT_LOCALE=${lang}; path=/; samesite=lax; max-age=${60 * 60 * 24 * 365}`);
      // Marca aparte para que el middleware sepa que hubo una elección a mano
      // y no vuelva a pisarla con la detección del idioma del dispositivo.
      escribirCookie(`ccr_locale_elegido=1; path=/; samesite=lax; max-age=${60 * 60 * 24 * 365}`);
      document.documentElement.setAttribute("data-locale-switch", "1");
      window.setTimeout(() => document.documentElement.removeAttribute("data-locale-switch"), 2500);
    }
    startTransition(() => {
      // scroll: false on purpose: the same screen in the other language stays where it was read.
      router.replace(`${rutaConIdioma(lang, pathname)}${currentState}`, { scroll: false });
    });
  };
  return Object.assign(cambiar, { precargar });
}

/* --- Language menu (DESKTOP navbar) --- */
function LanguageMenu() {
  const locale = useLocale();
  const switchLang = useSwitchLang();
  const nextLocale = locale === "en" ? "es" : "en";
  const label = nextLocale.toUpperCase();

  return (
    <button
      type="button"
      onClick={() => switchLang(nextLocale)}
      onPointerEnter={switchLang.precargar}
      onFocus={switchLang.precargar}
      aria-label={locale === "en" ? "Cambiar a español" : "Switch to English"}
      className="relative z-[70] inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-full px-2 text-[12px] font-bold uppercase tracking-[0.04em] text-[#1A2744] transition-colors hover:bg-gray-50 hover:text-[#009FD9]"
    >
      {label}
    </button>
  );
}

/* --- Mode segmented control (Cliente / Profesional)
   The canonical pattern for switching between two views/contexts: BOTH modes
   shown side by side, the active one FILLED (brand), the inactive one muted but
   clearly tappable - tapping it switches the whole experience. (Carbon-style
   content switcher / iOS segmented control.) Accessible (role=tablist/tab,
   ArrowLeft/Right operable), smooth fill transition, fits the navbar at ~360px.
   `block` makes the two segments share the full width (used in the account menu
   + mobile drawer); the inline default is used in the navbar bar.
   NO notification badge - context switchers stay clean; notifications live in the
   bell (modern-app practice). */
/* In the navbar itself we still keep one compact account entry point. Inside that
   account menu/drawer, providers can switch Cliente/Profesional in place. */

/* --- Header data ---
   The "Categorias" mega-menu (desktop) is built from the FULL catalog `CATEGORY_GROUPS`
   (sprint 525) - every group + its categories, organized with group headers. On mobile the
   drawer shows just a single "Servicios" link -> /servicios. */

// `key` resolves to header.resourceLinks.<key> for the translated label.
const RESOURCES_LINKS: { key: string; href: string }[] = [
  { key: "howItWorks", href: "/como-funciona" },
  { key: "helpCenter", href: "/ayuda" },
  { key: "proTips",    href: "/mejorar-mi-perfil" },
  { key: "support",    href: "/soporte" },
  // ContrataCR Pro lives in Explorar › Herramientas as «Mi negocio» (owner 2026-12-11), not here.
];

/** Same delays as Categorías (categories-mega-menu.tsx). */
const MENU_HOVER_OPEN_MS = 150;
const MENU_HOVER_CLOSE_MS = 250;

const CURRENT_LOCATION_STORAGE_KEY = "contratacr_current_location_hint";

const CANTON_CENTER_HINTS: Record<string, { lat: number; lng: number }> = {
  "sj-sj": { lat: 9.932, lng: -84.08 },
  "sj-es": { lat: 9.918, lng: -84.139 },
  "sj-de": { lat: 9.899, lng: -84.061 },
  "sj-sa": { lat: 9.932, lng: -84.182 },
  "sj-go": { lat: 9.948, lng: -84.056 },
  "sj-ti": { lat: 9.958, lng: -84.079 },
  "sj-mo2": { lat: 9.963, lng: -84.048 },
  "sj-mu": { lat: 9.936, lng: -84.051 },
  "sj-cu": { lat: 9.911, lng: -84.034 },
  "al-al": { lat: 10.016, lng: -84.214 },
  "al-at": { lat: 9.979, lng: -84.379 },
  "al-gr": { lat: 10.073, lng: -84.312 },
  "al-sa": { lat: 10.088, lng: -84.47 },
  "al-sc": { lat: 10.323, lng: -84.428 },
  "ca-ca": { lat: 9.864, lng: -83.919 },
  "ca-lu": { lat: 9.907, lng: -83.987 },
  "ca-pa": { lat: 9.838, lng: -83.865 },
  "he-he": { lat: 9.998, lng: -84.117 },
  "he-be": { lat: 9.978, lng: -84.183 },
  "he-fl": { lat: 10.0, lng: -84.158 },
  "he-sa2": { lat: 10.456, lng: -84.016 },
  "gu-li": { lat: 10.635, lng: -85.437 },
  "gu-ni": { lat: 10.148, lng: -85.452 },
  "gu-sc": { lat: 10.262, lng: -85.586 },
  "pu-pu": { lat: 9.977, lng: -84.833 },
  "pu-es": { lat: 9.994, lng: -84.665 },
  "pu-ag": { lat: 9.431, lng: -84.162 },
  "li-li": { lat: 9.991, lng: -83.036 },
  "li-po": { lat: 10.217, lng: -83.785 },
  "li-si": { lat: 9.991, lng: -83.67 },
};

function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

function provinceSuggestions() {
  return allLocationSuggestions().filter(
    (suggestion): suggestion is Extract<LocationSuggestion, { type: "province" }> => suggestion.type === "province",
  );
}

function nearbyLocationSuggestions(coords: { latitude: number; longitude: number }, limit = 7): LocationSuggestion[] {
  const all = allLocationSuggestions();
  const byId = new Map(all.map((suggestion) => [suggestion.id, suggestion]));
  const nearestCantons = Object.entries(CANTON_CENTER_HINTS)
    .map(([id, center]) => ({ id, distance: distanceKm({ lat: coords.latitude, lng: coords.longitude }, center) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, Math.max(1, limit - 1))
    .map(({ id }) => byId.get(id))
    .filter((suggestion): suggestion is LocationSuggestion => Boolean(suggestion));
  const firstCanton = nearestCantons.find(
    (suggestion): suggestion is Extract<LocationSuggestion, { type: "canton" }> => suggestion.type === "canton",
  );
  const province = firstCanton ? byId.get(firstCanton.provinceId) : null;
  return [firstCanton, ...nearestCantons.filter((suggestion) => suggestion.id !== firstCanton?.id), province]
    .filter((suggestion): suggestion is LocationSuggestion => Boolean(suggestion))
    .filter((suggestion, index, list) => list.findIndex((item) => item.id === suggestion.id) === index)
    .slice(0, limit);
}

function orderCurrentLocationSuggestions(suggestions: LocationSuggestion[], coords: { latitude: number; longitude: number }, limit = 7): LocationSuggestion[] {
  const byId = new Map(allLocationSuggestions().map((suggestion) => [suggestion.id, suggestion]));
  const distanceFor = (suggestion: LocationSuggestion) => {
    const center = CANTON_CENTER_HINTS[suggestion.id as keyof typeof CANTON_CENTER_HINTS];
    return center ? distanceKm({ lat: coords.latitude, lng: coords.longitude }, center) : Number.POSITIVE_INFINITY;
  };
  const cantons = suggestions
    .filter((suggestion): suggestion is Extract<LocationSuggestion, { type: "canton" }> => suggestion.type === "canton")
    .sort((a, b) => distanceFor(a) - distanceFor(b));
  const nearestCanton = cantons[0];
  const nearestProvince = nearestCanton ? byId.get(nearestCanton.provinceId) : null;
  const provinces = [
    nearestProvince,
    ...suggestions.filter((suggestion): suggestion is Extract<LocationSuggestion, { type: "province" }> => suggestion.type === "province"),
  ].filter((suggestion): suggestion is LocationSuggestion => Boolean(suggestion));

  return [...cantons, ...provinces]
    .filter((suggestion, index, list) => list.findIndex((item) => item.id === suggestion.id) === index)
    .slice(0, limit);
}

async function currentLocationSuggestionsFromCoords(coords: { latitude: number; longitude: number }): Promise<LocationSuggestion[]> {
  const nearby = nearbyLocationSuggestions(coords);
  try {
    const response = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${coords.latitude}&longitude=${coords.longitude}&localityLanguage=es`,
      { cache: "no-store" },
    );
    if (!response.ok) return nearby;
    const data = (await response.json()) as {
      city?: string;
      locality?: string;
      principalSubdivision?: string;
      localityInfo?: { administrative?: Array<{ name?: string; adminLevel?: number }> };
    };
    const names = [
      data.city,
      data.locality,
      ...(data.localityInfo?.administrative ?? []).map((item) => item.name),
      data.principalSubdivision,
    ].filter((name): name is string => typeof name === "string" && name.trim().length > 0);
    const resolved = names.flatMap((name) => searchLocations(name, 2));
    return orderCurrentLocationSuggestions([...resolved, ...nearby], coords, 7);
  } catch {
    return nearby;
  }
}

/* --- Accent- and typo-tolerant category matcher ---
   `searchCategories` already does accent-insensitive substring matching over
   labels + keywords; if that yields nothing we fall back to a small edit-
   distance match so minor typos ("plomeria"->"plomeira", "electicidad") still
   resolve. ALL_CATEGORIES is ~90 items, so this stays cheap. */
function editDistance(a: string, b: string): number {
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return dp[m][n];
}

type CatMatch = (typeof ALL_CATEGORIES)[number];
function matchCategories(query: string, limit = 8, locale?: string): CatMatch[] {
  if (!query.trim()) return [];
  const direct = searchCategories(query, locale);
  if (direct.length) return direct.slice(0, limit);
  const needle = normalizeText(query.trim());
  const tol = needle.length > 6 ? 2 : 1;
  return getAllCategories()
    .map((item) => {
      const words = normalizeText(`${getCategoryLabel(item.id, locale)} ${item.label}`).split(/\s+/);
      const comparableWords = words.filter((w) => Math.abs(w.length - needle.length) <= 1);
      const best = comparableWords.length ? Math.min(...comparableWords.map((w) => editDistance(w, needle))) : Number.POSITIVE_INFINITY;
      return { item, best };
    })
    .filter((x) => x.best <= tol)
    .sort((a, b) => a.best - b.best)
    .slice(0, limit)
    .map((x) => x.item);
}

interface AccountMenuProps {
  isPro: boolean;
  isAdmin: boolean;
  displayName: string;
  avatarUrl?: string | null;
  professionalPanelHref: string;
  clientPanelHref: string;
  savedHref: string;
  profileHref: string;
  onSignOut: () => void;
}

function AccountMenu({
  isPro, isAdmin, displayName, avatarUrl, professionalPanelHref, clientPanelHref, profileHref, savedHref, onSignOut,
}: AccountMenuProps) {
  const t = useTranslations("header");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const managesBusiness = useManagesBusiness(true);
  const menuItemClass = "flex min-h-[56px] w-full items-center gap-3 border-b border-[#e5e9ee] py-2 text-left text-[15px] font-semibold leading-snug text-[#162543] transition-colors last:border-b-0 hover:text-[#009FD9]";

  useEffect(() => {
    function onClickOutside(e: Event) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("touchstart", onClickOutside);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("touchstart", onClickOutside);
    };
  }, []);

  // Escape closes it and the focus goes back to its button, like Categorías and Explorar.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      ref.current?.querySelector<HTMLElement>("[data-account-menu-button]")?.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  function toggle() {
    setOpen((o) => !o);
  }

  return (
    <div ref={ref} className="relative">
      <button
        data-account-menu-button
        onClick={toggle}
        aria-expanded={open}
        className="grid h-10 w-10 place-items-center rounded-xl text-[#1A2744] transition-colors hover:bg-[#f3f4f6] hover:text-[#009FD9]"
        aria-label={displayName || t("myPanel")}
      >
        {avatarUrl
          // eslint-disable-next-line @next/next/no-img-element -- account photo, same as the phone menu
          ? <img src={avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
          : <UserRound className="h-5 w-5" />}
      </button>
      {open && (
        <div className="ccr-desplegable ccr-desplegable-der absolute right-0 top-full mt-2 max-h-[min(720px,calc(100vh-92px))] w-80 overflow-y-auto bg-white border border-gray-100 rounded-2xl shadow-[0_22px_55px_-18px_rgba(15,23,42,0.45)] z-50 px-5 py-2">
          {/* Same rows as the phone menu (owner 2026-12-22): photo and name open the panel, large rows with a fine line. */}
          <div>
            <Link
              href={isPro ? professionalPanelHref : clientPanelHref}
              onClick={() => setOpen(false)}
              className={menuItemClass}
              data-account-panel
            >
              {avatarUrl
                // eslint-disable-next-line @next/next/no-img-element -- account photo, same as the phone menu
                ? <img src={avatarUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
                : <DrawerIcon><UserRound aria-hidden /></DrawerIcon>}
              <span className="min-w-0 flex-1">
                <span className="block break-words">{displayName || t("myPanel")}</span>
                {displayName && <span className="mt-0.5 block text-[13px] font-medium text-[#52627a]">{t(isAdmin && isPro ? "professionalPanel" : "myPanel")}</span>}
              </span>
            </Link>
            {/* Ni «Mis proyectos» ni «Publicar proyecto» viven aquí: las
                dos cosas se hacen en el tablero de /solicitudes, que ya está en el
                menú. Repetirlas alargaba la lista sin llevar a ningún lado
                nuevo. */}
            {/* Cotizar es lo que el profesional hace seguido: en la app está en
                la barra de abajo y aquí, en la web, en su menú. */}
            {(isPro || PRO_UI_ENABLED) && (
              <Link href={`${professionalPanelHref.split("?")[0]}?${isPro ? "mode=offer&" : ""}tab=tools`} onClick={() => setOpen(false)} className={menuItemClass}>
                <DrawerIcon><Wrench /></DrawerIcon>
                {t("tools")}
              </Link>
            )}
            <Link href="/mensajes" onClick={() => setOpen(false)} className={menuItemClass}>
              <DrawerIcon><MessageSquareText /></DrawerIcon>
              {locale === "en" ? "Messages" : "Mensajes"}
            </Link>
            {managesBusiness && (
              <Link href="/dashboard/negocio" prefetch={false} data-account-business onClick={() => setOpen(false)} className={menuItemClass}>
                <DrawerIcon><Store /></DrawerIcon>
                {locale === "en" ? "My business" : "Mi negocio"}
              </Link>
            )}
            <Link href={savedHref} onClick={() => setOpen(false)} className={menuItemClass}>
              <DrawerIcon><Bookmark /></DrawerIcon>
              {t("favorites")}
            </Link>
            <Link
              href={profileHref}
              onClick={() => setOpen(false)}
              className={menuItemClass}
            >
              <DrawerIcon><Settings /></DrawerIcon>
              {locale === "en" ? "Profile and account" : "Perfil y cuenta"}
            </Link>
          </div>

          <button
            onClick={onSignOut}
            className={cn(menuItemClass, "border-t")}
          >
            {/* Signing out is not destructive: the same improved icon as the rows above, no red (owner 2026-12-11). */}
            <DrawerIcon><LogOut /></DrawerIcon>
            {locale === "en" ? "Log out" : "Salir"}
          </button>
        </div>
      )}
    </div>
  );
}

// Sin sesión, a la derecha de la barra va la CUENTA, no la campana ni un hueco.
// La campana prometía avisos que un visitante no tiene y chocaba con la
// pantalla de acceso; el hueco dejaba la barra coja y «Iniciar sesión» a dos
// toques, escondido en el menú. La silueta es lo que todo el mundo ya lee como
// «entrar a mi cuenta», y al entrar se vuelve a la página donde se estaba.
// En las pantallas de acceso no se dibuja: apuntaría a sí misma.
// 1-oct-2026: sin la silueta en la cabecera. «Ingresar» y «Registrarme» viven
// dentro del menú (y abajo, en el ícono de perfil). Las pantallas que todavía
// la llaman no pintan nada.
export function HeaderAccountLink() {
  return null;
}

/**
 * EL GEMELO DEL BUSCADOR DE LOS TABLEROS.
 *
 * En Empleos, Promociones y Proyectos el buscador de la barra lo dibuja la
 * PÁGINA —es ella la que tiene el texto, los filtros y las sugerencias— y llega
 * a la barra, que vive en el layout, por un portal. Un portal no existe en el
 * servidor: la barra se pintaba con un hueco y el buscador aparecía ~200 ms
 * después, en cada carga y en cada recarga de los tres tableros.
 *
 * Esto es la misma caja, el mismo icono y el mismo texto de ayuda, pintados
 * desde el servidor. No es un esqueleto gris: es exactamente lo que se va a
 * ver, así que cuando el buscador de verdad se monta encima no cambia ni un
 * píxel. La regla que lo esconde va en el documento (data-ccr-gemelo): cuando
 * el hueco del portal deja de estar vacío, el gemelo se vuelve invisible. Sin
 * estado y sin efecto, para que no haya un segundo render que pueda parpadear.
 */
function GemeloDelBuscador({ pathname }: { pathname: string | null }) {
  const t = useTranslations("tableroBuscador");
  const tablero = /(^|\/)empleos(\/|$)/.test(pathname ?? "") ? "empleos"
    : /(^|\/)solicitudes(\/|$)/.test(pathname ?? "") ? "proyectos"
      : "ofertas";
  return (
    <div aria-hidden data-gemelo-buscador="" className="pointer-events-none absolute inset-0 flex items-center">
      <div className="flex h-11 w-full items-center gap-3 rounded-[10px] border border-[#e5e7eb] bg-white px-4 lg:gap-2 min-[1360px]:gap-3">
        <Search className="h-5 w-5 shrink-0 text-[#162543]" />
        <div className="relative min-w-0 flex-[1.85]">
          {/* Recorta, sin puntos suspensivos: así recorta un <input> su texto de
              ayuda. Con `break-words` el gemelo decía «busca…» y el campo de
              verdad «buscas?», 67 píxeles de diferencia al montarse. Y recorta
              en el borde del CONTENIDO, no del relleno: un <input> no deja ver
              texto bajo su pr-9, un <span> con overflow-hidden sí (en una barra
              angosta el gemelo decía «buscas?» y el campo «buscas», 52 px). */}
          <span className="block h-11 w-full min-w-0 pr-9">
            <span className="block h-11 w-full min-w-0 overflow-hidden whitespace-nowrap text-base font-normal leading-[2.75rem] text-gray-400">{t(tablero)}</span>
          </span>
        </div>
        <span className="block h-6 w-px shrink-0 bg-[#dfe5eb]" />
        <div style={{ minWidth: 120 }} className="relative flex-1">
          <MapPin className="pointer-events-none absolute left-0 top-1/2 h-5 w-5 -translate-y-1/2 text-[#162543]" />
          <span className="block h-10 w-full overflow-hidden whitespace-nowrap pl-8 pr-1 text-base font-normal leading-10 text-gray-400">{t("ubicacion")}</span>
        </div>
      </div>
    </div>
  );
}


/** Drawer row icon: always hielo (owner 2026-12-21, one tone per role, lib/iconos-tonos.ts). */
function DrawerIcon({ children, tono }: { children: ReactNode; tono?: TonoIcono }) {
  return (
    <span className={rowIconTono(tono ?? "hielo")}>
      {children}
    </span>
  );
}

function ResourceIcon({ name, className = "h-5 w-5 shrink-0" }: { name: string; className?: string }) {
  if (name === "howItWorks") return <ListChecks className={className} />;
  if (name === "helpCenter") return <HelpCircle className={className} />;
  if (name === "proTips") return <Lightbulb className={className} />;
  if (name === "contact") return <Mail className={className} />;
  // The three tools: the icons they have in Mi panel.
  if (name === "quotes") return <FileSignature className={className} />;
  if (name === "createResume") return <FileUser className={className} />;
  if (name === "createCoverLetter") return <Mail className={className} />;
  if (name === "priceGuides") return <Tag className={className} />;
  if (name === "terms") return <FileText className={className} />;
  if (name === "privacy") return <Shield className={className} />;
  // Pro had the same headset as «Escribir a soporte»: two rows, one icon (parity audit 2026-12-11).
  if (name === "pro") return <Briefcase className={className} />;
  return <Headset className={className} />;
}

/** Leading icon of an option inside «Herramientas» / «Ayuda y soporte» in the phone menu: the row icon, one size smaller. */
function SubIcon({ name }: { name: string }) {
  return <span className={ROW_ICON_SM} aria-hidden="true"><ResourceIcon name={name} className="shrink-0" /></span>;
}

// Lo que la dirección de /buscar dice sobre la búsqueda en curso, en un solo
// lugar, para que el primer pintado de la barra ya lo lleve puesto.
/** Name of a service group: with the directory on, the group of the group tree (lib/directory/group-tree.ts). */
function nombreDeGrupo(grupoId: string, locale: string, arbol: boolean): string {
  if (arbol && treeGroup(grupoId)) return treeGroupLabel(grupoId, locale) ?? "";
  return getAllCategoryGroups().some((group) => group.id === grupoId) ? getCategoryGroupLabel(grupoId, locale) : "";
}
/** Group name shown next to a service suggestion (directory on: its group in the tree). */
function grupoDeServicio(servicioId: string, grupoId: string | null | undefined, locale: string, arbol: boolean): string {
  return arbol ? (treeGroupLabel(treeGroupOfService(servicioId, grupoId), locale) ?? getCategoryGroupLabel(grupoId ?? "", locale)) : getCategoryGroupLabel(grupoId ?? "", locale);
}

function contextoDeBusquedaDesdeUrl(params: { get(name: string): string | null }, locale: string, arbol: boolean) {
  const categoriaId = params.get("categoria");
  const grupoId = params.get("grupo");
  const grupoLabel = grupoId ? nombreDeGrupo(grupoId, locale, arbol) : "";
  const servicioExplicito =
    categoriaId && categoriaId !== "todas"
      ? getCategoryLabel(categoriaId, locale)
      : grupoLabel || params.get("q")?.trim() || "";
  const cantonId = params.get("canton");
  const provinciaId = params.get("provincia");
  const ubicacionSel = cantonId
    ? allLocationSuggestions().find((location) => location.type === "canton" && location.id === cantonId) ?? null
    : provinciaId
      ? allLocationSuggestions().find((location) => location.type === "province" && location.id === provinciaId) ?? null
      : null;
  const ubicacion = params.get("ubicacion")?.trim() ||
    (ubicacionSel?.type === "canton" ? `${ubicacionSel.label}, ${ubicacionSel.sublabel}` : ubicacionSel?.label ?? "");
  const lat = Number(params.get("lat"));
  const lng = Number(params.get("lng"));
  return {
    // Una familia entera («Agro») no se escribe en el campo: queda como contexto.
    servicio: grupoLabel ? "" : servicioExplicito,
    categoriaId: categoriaId && categoriaId !== "todas" ? categoriaId : null,
    ubicacion,
    ubicacionSel,
    coords: params.get("lat") && params.get("lng") && Number.isFinite(lat) && Number.isFinite(lng) ? { latitude: lat, longitude: lng } : null,
  };
}

/** «Panaderías» for /cafes?kind=bakery: the category on screen, never the name of the page that mixes several. A typed text goes first. */
function nombreDeVista(section: string, params: { get(name: string): string | null }, locale: string) {
  const valores = Object.fromEntries(["kind", "cuisine", "soda", "q"].map((k) => [k, params.get(k) ?? undefined]));
  const fila = viewRow(section, valores);
  if (valores.q && !fila?.q) return "";
  return placeViewName(section, valores, locale) ?? "";
}

// Directory section pages (/farmacias?q=&province=&canton=) are searches too: the sheet opens with their text and place.
function contextoDeDirectorioDesdeUrl(pathname: string | null | undefined, params: { get(name: string): string | null }, locale: string) {
  const section = (pathname ?? "").replace(/^\/(?:es|en)(?=\/|$)/, "").split("/")[1] ?? "";
  if (!DIRECTORY_SECTION_LABELS[section]) return null;
  const canton = params.get("canton")?.trim() ?? "";
  const province = params.get("province")?.trim() ?? "";
  return {
    servicio: nombreDeVista(section, params, locale) || params.get("q")?.trim() || directorySectionLabel(section, locale),
    ubicacion: canton && province ? `${canton}, ${province}` : canton || province,
  };
}

/** A search with no place means the whole country: the sheet shows it instead of an empty field. */
const TODO_EL_PAIS = "Costa Rica";

// Se enciende la primera vez que un encabezado termina de hidratar (ver
// `hydrated` en LandingNavbar).
let encabezadoYaHidratado = false;

// Search sheet (owner 2026-11-26): the most used places first; the rest are one tap away in Categorías.

/** Section bar known by the server (detail screens such as /negocios): the first paint already shows «← Título ···». */

export type SeccionInicialDeBarra = { title: string; menu?: boolean; /** Raíz de una sección (Mi panel): sin flecha, como `root` del evento. */ raiz?: boolean };

/**
 * `sobrePantalla`: the search's loading frame drawn over a screen that is still mounted (SearchPendingScreen). That copy
 * only looks like the search bar: it does not take the old screen's section title (it would show «← Perfil» over a
 * search) nor tell the tab bar about its (closed) search sheet.
 */
export function LandingNavbar({ mobileInline, forceCompactSearch = false, mobileSearch = false, marketplaceDesktop = false, drawerOnly = false, onWelcomeNavigate, seccionInicial, sobrePantalla = false, textoDelMarco }: { textoDelMarco?: { servicio: string; ubicacion: string }; onWelcomeNavigate?: (href: string) => void; mobileInline?: React.ReactNode; forceCompactSearch?: boolean; mobileSearch?: boolean; marketplaceDesktop?: boolean; drawerOnly?: boolean; seccionInicial?: SeccionInicialDeBarra; sobrePantalla?: boolean } = {}) {
  const [compact, setCompact] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(() => menuPorIdioma() !== null);
  const [mobileHelpOpen, setMobileHelpOpen] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const locale = useLocale();
  const pathname = usePathname();
  const currentSearchParams = useParametrosDeBusqueda();
  // Directory on: group names come from the group tree (lib/directory/group-tree.ts).
  const { directorySections } = useSiteFeatures();
  // Phone web (owner 2026-12-22): the loose robot went unnoticed; it lives in the header, next to the menu.
  const conAsistenteEnCabecera = directorySections.length > 0;
  const arbol = directorySections.length > 0;
  // En /buscar el campo de la barra nace YA con lo que dice la dirección. Antes
  // nacía vacío y un efecto lo llenaba tras el primer pintado: se veía el texto
  // de ayuda («Servicio») y un instante después el oficio buscado. El efecto de
  // abajo sigue leyendo la dirección al navegar; aquí solo se adelanta el primer cuadro.
  const contextoBusqueda = esRutaDeBusqueda(pathname, esServicioDelCatalogo) ? contextoDeBusquedaDesdeUrl(currentSearchParams, locale, arbol) : null;
  const contextoDirectorio = contextoBusqueda ? null : contextoDeDirectorioDesdeUrl(pathname, currentSearchParams, locale);
  const contextoInicial = textoDelMarco
    ? { ...textoDelMarco, categoriaId: null, ubicacionSel: null, coords: null }
    : contextoBusqueda
    ? { ...contextoBusqueda, ubicacion: contextoBusqueda.ubicacion }
    : contextoDirectorio
      ? { servicio: contextoDirectorio.servicio, categoriaId: null, ubicacion: contextoDirectorio.ubicacion, ubicacionSel: null, coords: null }
      : null;
  const [searchQuery, setSearchQuery] = useState(contextoInicial?.servicio ?? "");
  const [searchListDominant, setSearchListDominant] = useState(false);
  useCustomCategories();
  // A picked category (so a chosen suggestion filters by id, not free text).
  const [searchCategoryId, setSearchCategoryId] = useState<string | null>(contextoInicial?.categoriaId ?? null);
  const [searchActiveIdx, setSearchActiveIdx] = useState(-1);
  const [searchFocused, setSearchFocused] = useState(false);
  const [nativeSearchOpen, setNativeSearchOpen] = useState(false);
  const nativeSearchNavigating = useRef(false);
  // La barra de abajo marca «Buscar» mientras el buscador está abierto: el
  // buscador va encima de cualquier pantalla y la dirección no cambia, así que
  // sin este aviso la barra no sabía que se estaba buscando.
  useEffect(() => {
    if (sobrePantalla) return;
    window.dispatchEvent(new CustomEvent("ccr:buscador-nativo", { detail: { abierto: nativeSearchOpen } }));
  }, [nativeSearchOpen, sobrePantalla]);
  const [busquedasRecientes, setBusquedasRecientes] = useState<BusquedaReciente[]>([]);
  const [visitasRecientes, setVisitasRecientes] = useState<RecentVisit[]>([]);
  const [currentLocationSuggestions, setCurrentLocationSuggestions] = useState<LocationSuggestion[] | null>(null);
  const [navCurrentCoords, setNavCurrentCoords] = useState<{ latitude: number; longitude: number } | null>(contextoInicial?.coords ?? null);
  // Location is a typeable autocomplete (provinces + cantones), like the hero.
  const [navLocation, setNavLocation] = useState(contextoInicial?.ubicacion ?? "");
  const [navLocationSel, setNavLocationSel] = useState<LocationSuggestion | null>(contextoInicial?.ubicacionSel ?? null);
  const [navLocOpen, setNavLocOpen] = useState(false);
  const [navLocActive, setNavLocActive] = useState(-1);
  const navLocBlurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const compactSvcRef = useRef<HTMLDivElement>(null);
  const compactLocRef = useRef<HTMLDivElement>(null);
  const nativeSearchInputRef = useRef<HTMLInputElement>(null);
  // Campo puente para el teclado: ver openNativeSearch.
  const puenteTecladoRef = useRef<HTMLInputElement>(null);
  const nativeLocationInputRef = useRef<HTMLInputElement>(null);
  const navLocationInputRef = useRef<HTMLInputElement>(null);
  // The label just picked from a suggestion: for a moment a late keyboard echo cannot glue the typed text to it
  // (eleccion-de-sugerencia.ts, «ranteRestaurantes y comida» on iOS, 2026-12-21). No blur: the focus still goes straight
  // to the next field (that move is what makes iOS commit the composition, and the echo it sends is dropped here).
  const eleccionServicio = useRef<Eleccion | null>(null);
  const eleccionLugar = useRef<Eleccion | null>(null);
  // Drives a SHORTER search placeholder on small screens so it never clips.
  const searchBlurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const servicesMenuRef = useRef<HTMLDivElement>(null);
  const exploreMenuRef = useRef<HTMLDivElement>(null);
  const resourcesMenuRef = useRef<HTMLDivElement>(null);
  // Owner 2026-12-22: Explorar and Sobre ContrataCR open when the mouse rests on them, like Categorías (same delays). A click
  // right after keeps it open; touch and keyboard work as before.
  const hoverMenu = useRef<{ timer: number | null; opened: string | null }>({ timer: null, opened: null });
  useEffect(() => { const h = hoverMenu.current; return () => { if (h.timer) window.clearTimeout(h.timer); }; }, []);
  const enterMenu = (menu: "explorar" | "recursos", e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const h = hoverMenu.current;
    if (h.timer) window.clearTimeout(h.timer);
    h.timer = null;
    if (openMenu !== menu) h.timer = window.setTimeout(() => { h.timer = null; h.opened = menu; setOpenMenu(menu); }, MENU_HOVER_OPEN_MS);
  };
  const leaveMenu = (menu: "explorar" | "recursos", e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const h = hoverMenu.current;
    if (h.timer) window.clearTimeout(h.timer);
    h.timer = null;
    if (openMenu === menu && h.opened === menu) h.timer = window.setTimeout(() => { h.timer = null; h.opened = null; setOpenMenu((now) => (now === menu ? null : now)); }, MENU_HOVER_CLOSE_MS);
  };
  const clickMenu = (menu: "explorar" | "recursos") => {
    const h = hoverMenu.current;
    if (h.timer) window.clearTimeout(h.timer);
    h.timer = null;
    if (openMenu === menu && h.opened === menu) { h.opened = null; return; }
    h.opened = null;
    setOpenMenu(openMenu === menu ? null : menu);
  };
  const appMenuRef = useRef<HTMLDivElement>(null);
  const drawerTouchStart = useRef<{ x: number; y: number } | null>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const t = useTranslations("header");
  // Una provincia ES «toda la provincia», pero eso no se veía: al escribir
  // «alajuela» salían «Alajuela» (provincia) y «Alajuela» (cantón) una debajo
  // de otra diciendo casi lo mismo, y nada indicaba que la primera cubre todo.
  const switchLang = useSwitchLang();
  const alternateLocale = locale === "en" ? "es" : "en";
  const alternateLanguageLabel = locale === "en" ? "Español" : "English";
  const nativeApp = useNativeApp();
  // En la app, la línea y la sombra de la barra solo se retiran cuando debajo
  // hay un lienzo de OTRO color que ya separa por sí solo (el gris del panel,
  // el mapa de /buscar). Sobre contenido blanco la línea se queda: sin ella no
  // habría ninguna división entre la barra y la página.
  const [contenidoDebajo, setContenidoDebajo] = useState(false);
  const [lienzoBlanco, setLienzoBlanco] = useState(true);
  useEffect(() => {
    if (!nativeApp) return;
    const transparente = /rgba\(0, 0, 0, 0\)|transparent/;
    const fondoDe = (desde: Element | null): string | null => {
      let nodo: Element | null = desde;
      while (nodo) {
        const fondo = getComputedStyle(nodo).backgroundColor;
        if (fondo && !transparente.test(fondo)) return fondo;
        nodo = nodo.parentElement;
      }
      return null;
    };
    const medir = () => {
      const barra = document.querySelector(".ccr-app-header");
      if (!barra) return;
      const r = barra.getBoundingClientRect();
      if (r.height === 0) return;
      const debajo = fondoDe(document.elementFromPoint(16, Math.round(r.bottom + 4)));
      setLienzoBlanco(!debajo || debajo === "rgb(255, 255, 255)");
    };
    const cuadro = requestAnimationFrame(() => requestAnimationFrame(medir));
    const tarde = window.setTimeout(medir, 700);
    window.addEventListener("resize", medir);
    return () => {
      cancelAnimationFrame(cuadro);
      window.clearTimeout(tarde);
      window.removeEventListener("resize", medir);
    };
  }, [nativeApp, pathname]);
  useEffect(() => {
    if (!nativeApp) return;
    const leer = (objetivo: EventTarget | null): number | null => {
      if (objetivo === document || objetivo === window) {
        return (document.scrollingElement ?? document.documentElement).scrollTop;
      }
      if (objetivo instanceof HTMLElement && objetivo.tagName === "MAIN") return objetivo.scrollTop;
      return null;
    };
    // Una lectura por cuadro como mucho, y solo avisa a React si CAMBIA.
    let ultimo: boolean | null = null;
    let cuadro: number | null = null;
    const onScroll = (evento: Event) => {
      if (cuadro !== null) return;
      const objetivo = evento.target;
      cuadro = requestAnimationFrame(() => {
        cuadro = null;
        const arriba = leer(objetivo);
        if (arriba === null) return;
        const debajo = arriba > 4;
        if (debajo !== ultimo) { ultimo = debajo; setContenidoDebajo(debajo); }
      });
    };
    const principal = document.querySelector("main");
    queueMicrotask(() => setContenidoDebajo(((document.scrollingElement?.scrollTop ?? 0) > 4) || ((principal?.scrollTop ?? 0) > 4)));
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      if (cuadro !== null) cancelAnimationFrame(cuadro);
    };
  }, [nativeApp]);
  // La espera de «hidratado» es para la PRIMERA carga, donde el servidor no
  // sabe si es la app y el primer pintado tiene que coincidir con el suyo.
  // Cada pantalla monta su propio encabezado: después de esa primera vez, uno
  // nuevo nace ya en su versión de la app. Si no, en cada navegación el icono
  // de Mensajes faltaba uno o dos cuadros (el «parpadeo» del icono).
  const [hydrated, setHydrated] = useState(() => encabezadoYaHidratado);
  // Si el servidor YA sabe que es la app (cookie ccr_platform=native), la
  // cabecera nace en su versión de la app desde el HTML: esperar a hidratar
  // dejaba ver medio segundo la campana de la web al volver a la app y
  // recargarse la pantalla (9-oct-2026). En la app la cabecera es SOLO logo y
  // menú.
  const nativeInicial = useContext(NativeAppInicial);
  const nativeHeaderShell = !onWelcomeNavigate && nativeApp && (hydrated || nativeInicial);
  const { user, loading: authLoading, accountName, hasProfessionalProfile: fichaProDelServidor, avatarUrl: avatarUrlCuenta } = useAuth();
  // Search is a full-viewport map + results sheet. Do not merely hide the nav
  // with CSS: leaving it mounted keeps its layout class and safe-area reserve
  // active, which shortens the sheet and the full-screen search overlay.
  const enMensajes = /(^|\/)mensajes(?:\/|$)/.test(pathname ?? "");
  const nativeFullscreenRoute = /(^|\/)(?:publicar-solicitud|(?:empleos|promociones)\/publicar)(?:\/|$)/.test(pathname ?? "");
  // LA PRIMERA PINTURA YA SABE SI ESTA CUENTA OFRECE SERVICIOS.
  //
  // Esto decidía «Ofrecer mis servicios» y se resolvía con una consulta desde
  // el navegador: el enlace aparecía de golpe ~300 ms después de pintar. Había
  // un hueco reservado para que no saltara la fila, pero el texto seguía
  // apareciendo solo —que es lo que se ve como parpadeo—. El servidor ya
  // consulta `professionals` en el layout para sacar el nombre del negocio, así
  // que la respuesta viaja con la página y la barra nace correcta. La consulta
  // de abajo solo sale pasados cinco minutos, por si algo cambió.
  const [accountCapability, setAccountCapability] = useState<{
    userId: string;
    role: string | null;
    hasProfessionalProfile: boolean;
    capabilityKnown: boolean;
    businessName: string;
  } | null>(() =>
    user && fichaProDelServidor !== null
      ? {
          userId: user.id,
          role: null,
          hasProfessionalProfile: fichaProDelServidor,
          capabilityKnown: true,
          businessName: accountName ?? "",
        }
      : null,
  );
  // Depending on whether this render comes from an i18n client transition or a
  // hard refresh, usePathname can expose the home route as `/` or with its
  // locale prefix (`/`, `/en`). Treat all three as home so the compact search
  // is controlled only by the hero sentinel, never by the URL representation.
  // next-intl mirrors Next's runtime behavior and can briefly return null while
  // the client pathname settles. Default that unknown state to the safest home
  // behavior so the compact search never flashes during hydration/refresh.
  const isHomePage = !pathname || pathname === "/" || /^\/(?:es|en)\/?$/.test(pathname);
  const conBuscadorDeTablero = tableroTraeSuBuscador(pathname);
  const effectiveMarketplaceDesktop = marketplaceDesktop || conBuscadorDeTablero;
  // Empleos, ofertas y /buscar traen sus propios filtros pegados a la barra: la
  // línea de la barra caía justo encima de ellos y se leía como una raya suelta.
  // Mensajes igual: su buscador va pegado a la barra, como el de Empleos.
  const rutaConFiltrosPegados = conBuscadorDeTablero || esRutaDeBusqueda(pathname, esServicioDelCatalogo) || enMensajes;
  const effectiveCompact = forceCompactSearch || !isHomePage || compact;
  // En escritorio el buscador compacto del navbar aparece en el home al pasar el
  // hero y SIEMPRE en el resto de páginas públicas (perfil, oficios, ayuda…).
  // Los tableros de empleos, promociones y solicitudes traen el suyo.
  // Dueño 2026-12-24: SIEMPRE en la barra de toda página interna, desde el primer cuadro y sin desplazar, también en
  // Mensajes, publicar una solicitud y eliminar la cuenta. Solo quedan sin él el panel de administración y los dos
  // pasos obligatorios de una cuenta a medias (onboarding y completar perfil), de donde todavía no se puede salir a buscar.
  const rutaSinBuscador = drawerOnly || /\/(?:admin|onboarding|completar-perfil)(?:\/|$)/.test(pathname ?? "");
  const showDesktopCompactSearch = effectiveCompact && !effectiveMarketplaceDesktop && !rutaSinBuscador;
  // The global navbar is navigation-only. /buscar explicitly opts into its
  // contextual professional search; every other destination owns its search.
  const showMobileNavbarSearch = mobileSearch && effectiveCompact && !mobileInline;
  // En el teléfono, al pasar el hero del home el buscador se mete en la barra:
  // antes solo pasaba en escritorio y en el teléfono la barra quedaba vacía al
  // bajar. Va DENTRO del renglón (el logotipo se reduce a la marca) para que la
  // barra no crezca a mitad del scroll y empuje la página.
  const buscadorHomeMovilBase = isHomePage && compact && !mobileInline && !rutaSinBuscador && !showMobileNavbarSearch;
  const showSearchViewToggle = showMobileNavbarSearch && esRutaDeBusqueda(pathname, esServicioDelCatalogo);

  // The layout below the navbar is sized by --ccr-native-header-height. Setting it
  // only from the effect above meant the server-rendered page used the 64px default
  // while the mobile navbar with its search box is 124px tall: everything under it
  // jumped 60px the moment hydration ran (a 0.15 layout shift on every /buscar open).
  // Declaring it in CSS whenever this navbar variant is rendered makes the first
  // paint right; the effect keeps it right on resize.
  const headerHeightStyle = showMobileNavbarSearch
    // + --ccr-app-safe-top: in the iPhone app the header also paints the status-bar inset (globals.css); 0 on the web.
    ? "@media (max-width: 1023px) { :root { --ccr-native-header-height: calc(124px + var(--ccr-app-safe-top, 0px)); } .ccr-navbar-spacer { height: calc(124px + var(--ccr-app-safe-top, 0px)); } main { scroll-padding-top: calc(124px + var(--ccr-app-safe-top, 0px)); } }"
    : null;
  useEffect(() => {
    const updateSearchView = (event: Event) => {
      setSearchListDominant(Boolean((event as CustomEvent<{ listDominant?: boolean }>).detail?.listDominant));
    };
    window.addEventListener("ccr:search-view-state", updateSearchView as EventListener);
    return () => window.removeEventListener("ccr:search-view-state", updateSearchView as EventListener);
  }, []);
  const headerCategoryId = currentSearchParams.get("categoria");
  // Una FAMILIA entera ("Todos los servicios de Agro") también es contexto de
  // búsqueda: sin esto la barra se quedaba con su texto de ayuda —"¿Qué
  // servicio está buscando?"— aunque la búsqueda ya estuviera hecha.
  const headerGroupId = currentSearchParams.get("grupo");
  const headerGroupLabel = headerGroupId ? nombreDeGrupo(headerGroupId, locale, arbol) : "";
  const explicitHeaderService =
    headerCategoryId && headerCategoryId !== "todas"
      ? getCategoryLabel(headerCategoryId, locale)
      : headerGroupLabel || currentSearchParams.get("q")?.trim() || "";
  const headerCantonId = currentSearchParams.get("canton");
  const headerProvinceId = currentSearchParams.get("provincia");
  const headerLocationSuggestion = headerCantonId
    ? allLocationSuggestions().find((location) => location.type === "canton" && location.id === headerCantonId) ?? null
    : headerProvinceId
      ? allLocationSuggestions().find((location) => location.type === "province" && location.id === headerProvinceId) ?? null
      : null;
  const explicitHeaderLocation = currentSearchParams.get("ubicacion")?.trim() ||
    (headerLocationSuggestion?.type === "canton"
      ? `${headerLocationSuggestion.label}, ${headerLocationSuggestion.sublabel}`
      : headerLocationSuggestion?.label ?? "");
  const headerLocationLabel = explicitHeaderLocation || "Costa Rica";
  const headerLatitude = Number(currentSearchParams.get("lat"));
  const headerLongitude = Number(currentSearchParams.get("lng"));
  const headerCoordinates = useMemo(
    () => Number.isFinite(headerLatitude) && Number.isFinite(headerLongitude)
      ? { latitude: headerLatitude, longitude: headerLongitude }
      : null,
    [headerLatitude, headerLongitude],
  );
  const searchRouteHasContext = esRutaDeBusqueda(pathname, esServicioDelCatalogo) && Boolean(explicitHeaderService || explicitHeaderLocation);
  const contextoDirectorioActual = esRutaDeBusqueda(pathname, esServicioDelCatalogo) ? null : contextoDeDirectorioDesdeUrl(pathname, currentSearchParams, locale);
  const hasSearchService = searchQuery.trim().length > 0 || !!searchCategoryId;

  useEffect(() => {
    // The frame's copy keeps the words of the search being opened.
    if (sobrePantalla) return;
    const enBusqueda = esRutaDeBusqueda(pathname, esServicioDelCatalogo);
    if (!enBusqueda && !contextoDirectorioActual) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (!enBusqueda && contextoDirectorioActual) {
        setSearchQuery(contextoDirectorioActual.servicio);
        setSearchCategoryId(null);
        setNavLocation(contextoDirectorioActual.ubicacion);
        setNavLocationSel(null);
        setNavCurrentCoords(null);
        return;
      }
      setSearchQuery(headerGroupLabel ? "" : explicitHeaderService);
      setSearchCategoryId(headerCategoryId && headerCategoryId !== "todas" ? headerCategoryId : null);
      setNavLocation(explicitHeaderLocation);
      setNavLocationSel(headerLocationSuggestion);
      setNavCurrentCoords(headerCoordinates);
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el contexto del directorio se rehace entero con la dirección
  }, [explicitHeaderLocation, explicitHeaderService, headerCategoryId, headerGroupLabel, headerCoordinates, headerLocationSuggestion, pathname, contextoDirectorioActual?.servicio, contextoDirectorioActual?.ubicacion, sobrePantalla]);

  useEffect(() => {
    encabezadoYaHidratado = true;
    queueMicrotask(() => setHydrated(true));
  }, []);

  useEffect(() => {
    let active = true;
    let frame: number | null = null;
    try {
      const raw = window.localStorage.getItem(CURRENT_LOCATION_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { latitude?: number; longitude?: number } | null;
      if (typeof parsed?.latitude !== "number" || typeof parsed?.longitude !== "number") return;
      const coords = { latitude: parsed.latitude, longitude: parsed.longitude };
      frame = window.requestAnimationFrame(() => {
        if (active) setCurrentLocationSuggestions(nearbyLocationSuggestions(coords));
      });
      void currentLocationSuggestionsFromCoords(coords).then((suggestions) => {
        if (active && suggestions.length > 0) setCurrentLocationSuggestions(suggestions);
      });
    } catch {
      window.localStorage.removeItem(CURRENT_LOCATION_STORAGE_KEY);
    }
    return () => {
      active = false;
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, []);

  // Layout effect: with the screen that changes, not one painted frame later (the new screen was laid out with the old one's
  // classes and then moved).
  useLayoutEffect(() => {
    const root = document.documentElement;
    const roots = [document.documentElement, document.body];
    const updateHeaderHeight = () => {
      const mobile = window.matchMedia("(max-width: 1023px)").matches;
      // Plain px (search-results-layout parses it); in the app the body rules in globals.css add the status-bar inset.
      root.style.setProperty("--ccr-native-header-height", mobile && showMobileNavbarSearch ? "124px" : "64px");
      roots.forEach((item) => item.classList.toggle("ccr-mobile-navbar-search-visible", mobile && showMobileNavbarSearch));
    };
    updateHeaderHeight();
    window.addEventListener("resize", updateHeaderHeight);
    window.visualViewport?.addEventListener("resize", updateHeaderHeight);
    return () => {
      window.removeEventListener("resize", updateHeaderHeight);
      window.visualViewport?.removeEventListener("resize", updateHeaderHeight);
      root.style.removeProperty("--ccr-native-header-height");
      roots.forEach((item) => item.classList.remove("ccr-mobile-navbar-search-visible"));
    };
  }, [showMobileNavbarSearch]);

  // "Ingresar" routes to the robust /login PAGE (forgot-password, role-aware
  // post-login redirect to the correct panel, waitForAuthCookie, OAuth `next`,
  // social-only detection). NO `redirect` param: the navbar only sits on PUBLIC
  // pages and login must land on the user's DASHBOARD - a generic public redirect
  // would OVERRIDE the role-based panel redirect (the "login lands on the main page"
  // bug). Meaningful deep-links (support tickets, gated pages) carry their OWN
  // ?redirect= via the proxy and are still honored by /login.
  const loginHref = "/login";
  const quotesToolHref = "/dashboard/profesional?mode=offer&tab=quotes";

  // `isPro` = the account can OFFER services (Airbnb "host" capability). Auth
  // metadata is the fast path; the canonical professional row repairs stale
  // metadata so an existing provider never sees the registration CTA again.
  const capacidadVigente = accountCapability?.userId === user?.id ? accountCapability : null;
  const hasResolvedAccountCapability = !!user && capacidadVigente?.userId === user.id;
  const isPro = canOffer(user) || (hasResolvedAccountCapability && !!capacidadVigente?.hasProfessionalProfile);
  const isAdminUser = user?.user_metadata?.role === "admin" || (hasResolvedAccountCapability && capacidadVigente?.role === "admin");
  // Solo a una cuenta de cliente confirmada: mientras no se sepa si ofrece
  // servicios no se ofrece nada, para no parpadear con el enlace puesto y
  // quitado en cada carga.
  // No se ofrece en la pantalla donde ya se está ofreciendo.
  const enSuPropiaPagina = /\/registro\/profesional(?:\/|$)/.test(pathname ?? "");
  const mostrarOfrecerServicios = !!user && hasResolvedAccountCapability && !isPro && !enSuPropiaPagina;
  // Mientras no se sabe si la cuenta ofrece servicios, el enlace ocupa su
  // lugar sin verse. Antes no ocupaba nada: al saberse, entraba de golpe, el
  // buscador se encogía 175 px y toda la barra saltaba a la izquierda, en CADA
  // página. Así el texto aparece en su sitio y nada se mueve. A un profesional
  // lo delata su metadata al instante (canOffer), así que a él no se le reserva.
  const reservarOfrecerServicios = !!user && !hasResolvedAccountCapability && !canOffer(user) && !enSuPropiaPagina;
  const { mode } = useMode(isPro);

  // ONE unified panel ("Mi panel") for every account; it opens in the right mode
  // by itself. The "Usar servicios" sections live under their own tabs there.
  const panelHref = "/dashboard/profesional";
  const professionalPanelHref = `${panelHref}?mode=offer`;
  const clientPanelHref = `${panelHref}?mode=use`;
  const primaryPanelHref = isPro ? (mode === "offer" ? professionalPanelHref : clientPanelHref) : clientPanelHref;
  const savedHref = "/dashboard/profesional?tab=saved";
  const drawerManagesBusiness = useManagesBusiness(!!user);
  const profilePanelHref = `${panelHref}?mode=${isPro && mode === "offer" ? "offer" : "use"}&tab=profile`;
  // El nombre del negocio vive en otra tabla, así que pedirlo desde el navegador
  // hacía pintar el nombre de la persona y cambiarlo medio segundo después. Ahora
  // el servidor lo entrega con la página (`accountName`) y la barra se pinta una
  // sola vez; lo que llega después solo corrige si de verdad cambió.
  const accountBusinessName = hasResolvedAccountCapability ? capacidadVigente?.businessName ?? "" : (accountName ?? "");
  const accountDisplayName = getProfessionalDisplayName(
    String(user?.user_metadata?.full_name || user?.user_metadata?.name || "").trim(), accountBusinessName,
  ).primaryDesktop;
  useEffect(() => {
    let cancelled = false;
    if (!user) {
      queueMicrotask(() => setAccountCapability(null));
      return;
    }

    // Lo último que se supo de ESTA cuenta, guardado en el dispositivo: se usa
    // ya, y la consulta de abajo solo corrige si algo cambió. Se lee aquí y no
    // al pintar porque el primer cuadro lo pinta el servidor, que no lo ve.
    const guardada = leerCapacidadGuardada(user.id);
    if (guardada) queueMicrotask(() => { if (!cancelled) setAccountCapability(guardada); });

    // La barra se vuelve a montar con cada pantalla: la consulta va una vez por
    // sesión (cinco minutos de vigencia) y no en cada cambio de pantalla. Al
    // abrir la página ya la trae el servidor (AuthProvider la siembra).
    const deLaSesion = capacidadReciente(user.id);
    if (deLaSesion) {
      queueMicrotask(() => { if (!cancelled) setAccountCapability(deLaSesion); });
      return () => { cancelled = true; };
    }

    const loadAccountCapability = async () => {
      // Solo el papel y el resumen de la ficha: la cuenta entera lleva cédula y teléfono.
      const { data, error } = await readMyBar(user.id);
      if (cancelled) return;
      if (error || !data) {
        // Lo que ya se sabía de esta cuenta se queda: un fallo de red no cambia la barra.
        setAccountCapability((antes) => antes?.userId === user.id ? antes : { userId: user.id, role: null, hasProfessionalProfile: false, capabilityKnown: false, businessName: "" });
        return;
      }
      const capacidad = { userId: user.id, role: data.role, hasProfessionalProfile: !!data.professional, capabilityKnown: true, businessName: String(data.professional?.business_name || "").trim() };
      setAccountCapability(capacidad);
      recordarCapacidad(capacidad);
    };
    void loadAccountCapability();

    return () => {
      cancelled = true;
    };
  }, [user]);

  // Auth owns its navigation. A SIGNED_IN event must not start speculative
  // panel requests while the login form is handing off the same session.
  const authRoute = /^\/(?:login|registro|olvide-contrasena|reset-password|onboarding|continuar-perfil|auth)(?:\/|$)/.test(pathname);

  // Warm the two most common destinations after the current page settles. This
  // keeps the initial render light while making the first panel/search transition
  // use Next's prefetched route payload instead of waiting after the click.
  useEffect(() => {
    // La pantalla en la que se está ya quedó entera en el caché del enrutador:
    // precargarla después la cambiaría por una versión a medias (esqueleto al volver).
    marcarPrecargada(pathname);
    if (authRoute) return;
    const timeout = window.setTimeout(() => {
      // En la app la pestaña Profesionales abre el buscador, no la página: no
      // se precarga la búsqueda en cada pantalla. En la web sí se entra a ella.
      if (!nativeApp) precargarUnaVez(router, "/profesionales");
      if (user && !pathname.startsWith("/dashboard/profesional")) {
        precargarUnaVez(router, primaryPanelHref, true);
        precargarUnaVez(router, "/mensajes", true);
        prefetchDashboardBootstrap(user.id);
      }
    }, nativeApp ? 0 : 120);
    return () => window.clearTimeout(timeout);
  }, [authRoute, nativeApp, pathname, primaryPanelHref, router, user]);

  useEffect(() => {
    if (authRoute || !nativeApp || !user) return;
    precargarUnaVez(router, "/mensajes", true);
    precargarUnaVez(router, primaryPanelHref, true);
    prefetchDashboardBootstrap(user.id);
    void prefetchConversations();
  }, [authRoute, nativeApp, primaryPanelHref, router, user]);

  const visibleResourceLinks = useMemo(() => RESOURCES_LINKS, []);
  // El cajón no marca dónde estás: ya lo sabes, y en turquesa se leía como
  // "seleccionado", que es otra cosa. Todos sus enlaces se ven igual.
  const claseCajon = (_href: string) => mobileDrawerItemClass;

  // CERRAR EL CAJÓN NO ALCANZA SI EL ASISTENTE SIGUE ENCIMA. El cajón se pinta
  // sobre el asistente (z-10060 contra z-120), así que se puede abrir y tocar
  // «Cotizaciones» con el asistente abierto: la navegación ocurre, pero al
  // cerrarse el cajón vuelve a verse el asistente tapando la pantalla nueva y
  // el toque parece no haber hecho nada. El logo ya lo apartaba; ahora lo hace
  // cualquier salida del cajón.
  // Al tocar un enlace del menú se va DIRECTO a la sección: el menú desaparece
  // sin animación de cierre (deslizar hacia afuera solo cuando se cierra con la X
  // o con Escape, sin ir a ningún lado).
  // Al tocar un enlace hacia OTRA pantalla, el menú se queda puesto hasta que
  // la pantalla nueva esté lista y entonces se quita sin animación. Si se
  // cerraba en el toque, por un instante se veía el inicio y después la sección.
  const esperandoPantalla = useRef<number | null>(null);
  const capaDelMenu = useRef<CapaAbierta | null>(null);
  const cerrarCajon = useCallback((event?: React.MouseEvent<HTMLElement>) => {
    window.dispatchEvent(new Event("contratacr:close-ai"));
    const destino = event?.currentTarget?.tagName === "A" ? (event.currentTarget as HTMLAnchorElement).pathname : null;
    // A link: the menu stays on screen until the new page is ready, but its entry of the history leaves now, so the new
    // page goes right after this one («atrás» and «adelante» between the two, with nothing of the menu in between).
    if (destino) capaDelMenu.current?.cerrar();
    // Abrir algo desde el menú es una navegación nueva: el candado del cuerpo
    // no debe devolver la altura vieja sobre la pantalla que entra.
    if (destino) olvidarDesplazamientoGuardado();
    if (destino && destino !== window.location.pathname) {
      document.documentElement.classList.add("ccr-menu-sin-cierre");
      if (esperandoPantalla.current) window.clearTimeout(esperandoPantalla.current);
      // Por si la navegación no llega: a los 4 s se cierra igual.
      esperandoPantalla.current = window.setTimeout(() => { setMobileOpen(false); esperandoPantalla.current = null; window.setTimeout(() => document.documentElement.classList.remove("ccr-menu-sin-cierre"), 600); }, 4000);
      return;
    }
    if (destino) document.documentElement.classList.add("ccr-menu-sin-cierre");
    setMobileOpen(false);
    window.setTimeout(() => document.documentElement.classList.remove("ccr-menu-sin-cierre"), 600);
  }, []);
  // La pantalla nueva ya está: se quita el menú (sin animación).
  useEffect(() => {
    menuTrasIdioma = null;
    if (!esperandoPantalla.current) return;
    window.clearTimeout(esperandoPantalla.current);
    esperandoPantalla.current = null;
    olvidarDesplazamientoGuardado();
    setMobileOpen(false);
    // Not cleared on cleanup: a quick second navigation (or the navbar unmounting) must not leave the class behind.
    window.setTimeout(() => document.documentElement.classList.remove("ccr-menu-sin-cierre"), 600);
  }, [pathname]);

  const irAlInicio = useCallback((event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!nativeApp) return;
    event.preventDefault();
    event.stopPropagation();
    // Con el asistente encima, el logo primero lo aparta — si la ruta de abajo
    // ya era la portada, sin esto el toque "no hacía nada".
    window.dispatchEvent(new Event("contratacr:close-ai"));
    const destino = `${prefijoDeIdioma(locale) || "/"}`;
    if (window.location.pathname === destino) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      document.querySelector("main")?.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    // Nunca location.assign como respaldo: una recarga completa del documento
    // vuelve a pintar la marca de arranque, que dentro de la app no va jamás.
    // Si la navegación tarda, la pantalla anterior sigue visible hasta llegar.
    router.push("/");
  }, [locale, nativeApp, router]);

  // Navigation uses the same semibold weight as the panel, with a modest size hierarchy.
  const mobileDrawerItemClass =
    "ccr-menu-fila flex w-full items-center gap-3 border-b border-[#e5e9ee] min-h-[clamp(48px,6.2dvh,62px)] py-1 text-left text-[16px] font-semibold leading-snug text-[#162543] transition-colors hover:text-[#009FD9]";
  const mobileDrawerTextClass = "min-w-0 flex-1 whitespace-normal break-words";

  // Una sola barra superior: si la pantalla actual publica un título de sección
  // ("ccr:section-header"), la barra muestra "← Título" en lugar del logo y
  // confirma con "ccr:section-header-ack" para que la pantalla oculte la suya.
  // EL PRIMER PINTADO YA ES EL DE LA PANTALLA (27-nov-2026). La barra nacía con el
  // logo y el ☰ y, al hidratar, cambiaba a «← Restaurantes ···»: al recargar la
  // ficha de un lugar se veía saltar la cabecera. Si quien pinta la barra ya sabe
  // la sección (`seccionInicial`), el servidor la dibuja así desde el principio.
  const [sectionTitle, setSectionTitle] = useState<string | null>(seccionInicial?.title ?? null);
  // Un paso dentro de una sección (formulario, conversación): sin campana.
  const [sectionPaso, setSectionPaso] = useState(false);
  const [sectionActive, setSectionActive] = useState(!!seccionInicial);
  // El buscador del home entra en una SEGUNDA LÍNEA bajo la barra, igual que en
  // /buscar. No toca --ccr-native-header-height a propósito: si el hueco
  // reservado creciera a mitad del scroll, la página daría un salto de 60 px.
  const buscadorHomeMovil = buscadorHomeMovilBase && !sectionActive;
  const segundaLineaBuscador = !onWelcomeNavigate && (showMobileNavbarSearch || buscadorHomeMovil);
  const [sectionRoot, setSectionRoot] = useState(!!seccionInicial?.raiz);
  const [sectionShare, setSectionShare] = useState(false);
  const [sectionMenu, setSectionMenu] = useState(!!seccionInicial?.menu);
  // A LAYOUT effect (2026-12-23): screens publish their title in a layout effect of the same commit. Listening from a
  // passive effect, a bar mounted together with its screen missed that event and only read it after the paint: one frame
  // with the screen's own back row under the bar (the content then moved up 64 px), or with the brand before the title.
  // Subscribed here, the bar answers before the browser paints.
  useLayoutEffect(() => {
    if (sobrePantalla) return;
    // La pantalla puede haber publicado su título antes de que esta barra
    // montara, así que se lee también el valor global.
    const global = window as unknown as {
      __ccrSectionHeader?: string | null;
      __ccrSectionActive?: boolean;
      __ccrSectionRoot?: boolean;
      __ccrSectionShare?: boolean;
      __ccrSectionMenu?: boolean;
      __ccrSectionPaso?: boolean;
      // La pantalla puede publicar su título ANTES de estar escuchando la
      // confirmación (con la ficha pintada desde el servidor, todo monta en el
      // mismo cuadro). La confirmación queda también aquí para que la pantalla
      // la lea al montar; si no, se veían dos «Volver a resultados».
      __ccrSectionVolver?: boolean;
      __ccrSectionAck?: boolean;
    };
    const inicial = global.__ccrSectionHeader ?? null;
    if (inicial || global.__ccrSectionActive) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lee al montar el título que la pantalla publicó antes (global externo)
      setSectionTitle(inicial);
      setSectionActive(true);
      setSectionRoot(!!global.__ccrSectionRoot);
      setSectionShare(!!global.__ccrSectionShare);
      setSectionMenu(!!global.__ccrSectionMenu);
      setSectionPaso(!!global.__ccrSectionPaso);
      global.__ccrSectionAck = true;
      window.dispatchEvent(new Event("ccr:section-header-ack"));
    }
    const onHeader = (event: Event) => {
      const detail = (event as CustomEvent<{ title?: string | null; share?: boolean; root?: boolean; menu?: boolean; paso?: boolean; volver?: boolean} | null>).detail;
      const title = detail?.title ?? null;
      setSectionTitle(title);
      setSectionActive(detail !== null);
      setSectionRoot(!!detail?.root);
      setSectionShare(!!detail?.share);
      setSectionMenu(!!detail?.menu);
      setSectionPaso(!!detail?.paso);
      global.__ccrSectionAck = detail !== null;
      if (detail !== null) window.dispatchEvent(new Event("ccr:section-header-ack"));
    };
    const onMenuVisible = (event: Event) => {
      const detail = (event as CustomEvent<{ visible?: boolean }>).detail;
      setSectionMenu(!!detail?.visible);
    };
    window.addEventListener("ccr:section-menu-visible", onMenuVisible as EventListener);
    window.addEventListener("ccr:section-header", onHeader as EventListener);
    return () => {
      window.removeEventListener("ccr:section-menu-visible", onMenuVisible as EventListener);
      window.removeEventListener("ccr:section-header", onHeader as EventListener);
    };
  }, [sobrePantalla]);

  // El menú pone su fila de arriba EXACTAMENTE donde está la cabecera de la
  // página (logo y botón en el mismo píxel), lea el aparato el margen que lea.
  const [altoSobreCabecera, setAltoSobreCabecera] = useState(() => menuPorIdioma()?.alto ?? 0);
  // Nunca menos que la barra de estado del iPhone (2026-12-21): con la cabecera retirada al desplazar, oculta (asistente,
  // pantallas sin cabecera) o sin medir, la medida daba 0 y el reloj y la batería quedaban encima del logo y de la X.
  // --ccr-app-safe-top solo existe en la app de iPhone (globals.css); en la web vale 0 y nada cambia.
  const topeDelMenu = `max(${altoSobreCabecera}px, var(--ccr-app-safe-top, 0px))`;
  const openMobileMenu = useCallback(() => {
    const fila = document.querySelector<HTMLElement>("header .lg\\:hidden.flex.h-16");
    if (fila) {
      const downloadNotice = document.querySelector<HTMLElement>(".ccr-download-banner-wrap");
      const noticeHeight = downloadNotice?.getBoundingClientRect().height ?? 0;
      setAltoSobreCabecera(Math.max(0, Math.round(fila.getBoundingClientRect().top - noticeHeight)));
    }
    setMobileHelpOpen(false);
    // Opening always slides in from the right (owner, reported several times through 2026-12-12): «sin cierre» (no closing
    // animation after a menu link) stayed on <html> when the navbar was remounted by the new page, or its timer was
    // cleared, and every later opening then had no slide, only the options appearing one by one from top to bottom.
    document.documentElement.classList.remove("ccr-menu-sin-cierre");
    setMobileOpen(true);
  }, []);

  useEffect(() => {
    const handleExternalMenuOpen = () => openMobileMenu();
    window.addEventListener("ccr:open-mobile-menu", handleExternalMenuOpen);
    replayEarlyMenuTap();
    return () => window.removeEventListener("ccr:open-mobile-menu", handleExternalMenuOpen);
  }, [openMobileMenu]);

  const navigateNativeMarketplace = useCallback(
    (event: React.MouseEvent<HTMLAnchorElement>, href: "/promociones" | "/empleos" | "/solicitudes") => {
      if (!nativeApp) return;
      // Same-document navigation, like every other tab. The old full reload
      // cost a blank frame plus re-running all scripts on each tap; if the RSC
      // payload ever fails, the route error boundary still offers a retry.
      event.preventDefault();
      event.stopPropagation();
      cerrarCajon(event);
      router.push(href);
    },
    [nativeApp, router],
  );

  // Los oficios que se ofrecen cuando no hay nada escrito ni nada reciente.
  // Se filtran contra el catálogo vivo: un servicio que el administrador
  // escondió o renombró no puede quedar ofrecido aquí de adorno. `catalogo`
  // solo está para que la lista se rehaga cuando llegue el catálogo de la base.
  // Los oficios del buscador vacío: uno por grupo y solo donde hay gente
  // registrada. Se eligen en el servidor con la cuenta de oferta (ver
  // `lib/data/oficios-de-arranque.ts`) y llegan aquí por el registro; el filtro
  // contra el catálogo vivo quita cualquiera que el administrador haya
  // escondido. Sin `useMemo` a propósito: son ocho comparaciones, y el catálogo
  // de la base llega después del primer pintado.
  const serviciosMasBuscados = (() => {
    const vivos = new Set(getAllCategories().map((c) => c.id));
    return oficiosDeArranque().filter((id) => vivos.has(id)).slice(0, 8);
  })();
  const serviceMatches = matchCategories(searchQuery, 8, locale);
  // Services first (owner 2026-12-02): one search entry and one Servicios section; the directory sections are categories there.
  // One row per concept («Farmacia» + «Farmacias»), showing the directory's own name when both exist.
  const nombresDeDirectorio = new Set(Object.values(DIRECTORY_SECTION_LABELS).flatMap((l) => [normalizeText(l.es), normalizeText(l.en)]));
  // A dish or a product («pizza», «zapatos») is a business before any service that only mentions it: its row goes first.
  const negocioNombrado = namedPlaceTyping(searchQuery, directorySections);
  // «Veterinarias» (business) and «Veterinaria» (service) are the same thing and open the same results: one row (owner 2026-12-07).
  const conceptoNombrado = negocioNombrado ? suggestionConceptKey(negocioNombrado.label[idiomaDe(locale)]) : null;
  const compactSuggestions = dedupeSuggestionsByConcept(serviceMatches, (c) => getCategoryLabel(c.id, locale), (c) => nombresDeDirectorio.has(normalizeText(getCategoryLabel(c.id, locale))))
    .filter((c) => suggestionConceptKey(getCategoryLabel(c.id, locale)) !== conceptoNombrado);
  const showNativeServiceSuggestions =
    nativeSearchOpen && searchFocused && searchQuery.trim().length >= 2 && (compactSuggestions.length > 0 || !!negocioNombrado);
  const navLocSug = useMemo(() => searchLocations(navLocation), [navLocation]);
  const nativeLocationSuggestions = useMemo(() => {
    const typed = searchLocations(navLocation).filter((suggestion) => suggestion.type === "province" || suggestion.type === "canton");
    if (navLocation.trim()) return typed;
    return currentLocationSuggestions?.length ? currentLocationSuggestions : provinceSuggestions();
  }, [currentLocationSuggestions, navLocation]);

  // The rows share the height of the menu (globals.css), so the networks follow the last option with no empty band. How many
  // there are depends on the session and the app; the unfolded options of «Ayuda» do not count, or the rows would move.
  const filasDelMenu = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const nav = filasDelMenu.current;
    if (nav) nav.style.setProperty("--filas", String(nav.querySelectorAll(".ccr-menu-fila").length));
  });
  // Lock body scroll while the mobile drawer is open (no scrolling behind it).
  useEffect(() => {
    if (!mobileOpen) return;
    // Once the menu covers the screen: fixing the body relayouts the whole page and moves its sticky header, and doing it
    // during the slide was seen as a bounce and dropped frames (2026-12-22).
    let soltar: (() => void) | undefined;
    const espera = window.setTimeout(() => { soltar = lockBodyScroll(); }, 260);
    return () => { window.clearTimeout(espera); soltar?.(); };
  }, [mobileOpen]);
  // The browser's back and the phone's gesture close the menu instead of leaving the page with it open (one entry of the
  // history while it is open, lib/cerrar-con-atras.ts). Only the copy on screen: sections mount a second navbar that is
  // hidden at this width and opens with the same event, and two entries would make back seem to do nothing once.
  useEffect(() => {
    if (!mobileOpen || sobrePantalla || !mobileMenuRef.current?.getClientRects().length) return;
    // `sigueDireccion`: the language button rewrites the address with the menu open; closing keeps the new one.
    const capa = abrirCapa({ camino: [0], sigueDireccion: true, alVolver: () => setMobileOpen(false) });
    capaDelMenu.current = capa;
    return () => { capa.cerrar(); if (capaDelMenu.current === capa) capaDelMenu.current = null; };
  }, [mobileOpen, sobrePantalla]);
  // Escape cierra el menú (teclado de computadora o de iPad).
  useEffect(() => {
    if (!mobileOpen) return;
    const menu = mobileMenuRef.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Focus the dialog itself so touch opening does not draw a ring around X.
    // Keyboard navigation still gives each control its visible focus indicator.
    menu?.focus({ preventScroll: true });
    const alTeclado = (event: KeyboardEvent) => {
      const focusOwner = document.activeElement?.closest('[role="dialog"]');
      if (focusOwner && focusOwner !== menu) return;
      if (event.key === "Escape") { setMobileOpen(false); return; }
      if (event.key !== "Tab" || !menu) return;
      const controls = [...menu.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), [tabindex="0"]')].filter(element => element.getClientRects().length > 0);
      // Safari can omit links from its default Tab sequence. Move explicitly
      // so the social links and every menu option stay inside this dialog.
      event.preventDefault();
      const index = controls.indexOf(document.activeElement as HTMLElement);
      const next = index < 0 ? (event.shiftKey ? controls.length - 1 : 0)
        : (index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
      controls[next]?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", alTeclado);
    return () => {
      window.removeEventListener("keydown", alTeclado);
      // A destination such as Search can already own focus; do not steal it.
      if (menu?.contains(document.activeElement) && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [mobileOpen]);

  async function handleSignOut() {
    // Go STRAIGHT home - `signOutToHome` flags the in-flight sign-out so protected
    // pages (dashboards, etc.) don't bounce the now-absent user to /login mid-logout.
    await signOutToHome(locale);
  }

  useEffect(() => {
    if (!isHomePage) return;

    let frame: number | null = null;
    const update = () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = null;
        const sentinel = document.getElementById("hero-search-sentinel");
        // En la app el que se desplaza es <main> (el body queda fijo), así que
        // mirar solo window.scrollY dejaba el buscador fuera de la barra para
        // siempre. Se mide el desplazamiento venga de donde venga.
        const desplazamientoVentana = window.scrollY || document.scrollingElement?.scrollTop || 0;
        const desplazamientoContenedor = document.querySelector("main")?.scrollTop ?? 0;
        const desplazado = desplazamientoVentana > 0 || desplazamientoContenedor > 0;
        // The compact search appears only after the primary hero search has
        // crossed above the fixed 64px navbar. A scroll measurement is more
        // reliable than observing the zero-height sentinel across refreshes.
        setCompact(desplazado && (sentinel
          ? sentinel.getBoundingClientRect().top <= 64
          : Math.max(desplazamientoVentana, desplazamientoContenedor) > 300));
      });
    };

    update();
    // Con capture también llegan los scroll de <main>, que no burbujean.
    document.addEventListener("scroll", update, { passive: true, capture: true });
    window.addEventListener("resize", update);
    return () => {
      document.removeEventListener("scroll", update, { capture: true });
      window.removeEventListener("resize", update);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [isHomePage]);

  useEffect(() => {
    if (openMenu !== "categorias" && openMenu !== "explorar" && openMenu !== "lugares" && openMenu !== "mas" && openMenu !== "recursos" && openMenu !== "app") return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (openMenu === "categorias" && servicesMenuRef.current?.contains(target)) return;
      if (openMenu === "explorar" && exploreMenuRef.current?.contains(target)) return;
      if (openMenu === "recursos" && resourcesMenuRef.current?.contains(target)) return;
      if (openMenu === "app" && appMenuRef.current?.contains(target)) return;
      setOpenMenu(null);
    };
    // Escape closes Explorar and Sobre ContrataCR and the focus goes back to their button. Categorías and the app menu
    // have their own (categories-mega-menu.tsx, desktop-app-menu.tsx).
    const onKeyDown = (event: KeyboardEvent) => {
      const menu = openMenu === "explorar" ? exploreMenuRef.current : openMenu === "recursos" ? resourcesMenuRef.current : null;
      if (event.key !== "Escape" || !menu) return;
      setOpenMenu(null);
      menu.querySelector<HTMLElement>("button[aria-expanded]")?.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("pointerdown", onPointerDown); document.removeEventListener("keydown", onKeyDown); };
  }, [openMenu]);

  // Build params from current state and navigate. Runs ONLY on Buscar/Enter.
  // Una ubicación elegida se MUESTRA con la provincia detrás («Atenas,
  // Alajuela») pero se guarda con su rótulo corto («Atenas»). Comparando a
  // secas no coincidían, la ubicación se daba por perdida y la búsqueda salía
  // a todo el país: ponías el servicio y Atenas se te caía.
  function mismaUbicacion(sel: LocationSuggestion, escrito: string) {
    const texto = normalizeText(escrito.trim());
    if (!texto) return false;
    const provincia = sel.type === "canton" ? sel.sublabel : "";
    return texto === normalizeText(sel.label)
      || (!!provincia && texto === normalizeText(`${sel.label}, ${provincia}`));
  }

  /** The business row of the suggestions: the search of its own name, which opens those businesses with the place chosen. */
  function elegirNegocio(negocio: NamedPlace) {
    const nombre = negocio.label[idiomaDe(locale)];
    if (navLocation.trim()) { runCompactSearch({ categoria: null, servicio: nombre, negocio }); return; }
    // Without a place, the cursor goes to it, the same as after a service or a recent search (owner 2026-12-27).
    eleccionServicio.current = nuevaEleccion(nombre);
    setSearchQuery(nombre);
    setSearchCategoryId(null);
    setSearchActiveIdx(-1);
    setSearchFocused(false);
    setNavLocOpen(false);
    if (nativeSearchOpen) nativeLocationInputRef.current?.focus({ preventScroll: true });
    else window.setTimeout(() => navLocationInputRef.current?.focus(), 0);
  }

  function runCompactSearch(
    overrides: {
      /** The business row picked in the suggestions. */
      negocio?: NamedPlace;
      location?: LocationSuggestion | null;
      coords?: { latitude: number; longitude: number };
      locationLabel?: string;
      /** El servicio recién elegido. Va a mano porque esta función es la de
       *  ESTE render: el `setSearchCategoryId` de hace un instante todavía no
       *  se ve desde aquí, y sin él la búsqueda salía a ADIVINAR el servicio a
       *  partir del texto escrito —y podía adivinar otro—. */
      categoria?: string | null;
      servicio?: string;
    } = {},
  ) {
    const svc = repairVisibleText(overrides.servicio ?? searchQuery).trim();
    // Owner 2026-12-12: an empty search (no service, no place) does not dump «everything»; it stays on the field with its
    // suggestions open, so the person picks what they need.
    const sinNada = !svc && !overrides.categoria && !("location" in overrides) && !overrides.coords && !navLocation.trim();
    if (sinNada) { setSearchFocused(true); return; }
    if (nativeSearchOpen) irSinParpadeo();
    const params = new URLSearchParams();
    const categoriaElegida = "categoria" in overrides ? overrides.categoria : searchCategoryId;
    const picked = compactSuggestions.find((c) => c.id === categoriaElegida);
    const servicioElegido = !!(svc && categoriaElegida && (!picked || normalizeText(repairVisibleText(picked.label)) === normalizeText(svc)));
    if (servicioElegido && categoriaElegida) {
      params.set("categoria", categoriaElegida);
    } else if (svc) {
      const inferred = serviceForTypedText(svc, locale);
      if (inferred) params.set("categoria", inferred.id);
      else params.set("q", svc);
    }
    const currentLocationLabel = locale === "en" ? "Current location" : "Ubicación actual";
    const activeCurrentCoords =
      overrides.coords ??
      ("location" in overrides ? null : navCurrentCoords && normalizeText(navLocation) === normalizeText(currentLocationLabel) ? navCurrentCoords : null);
    const loc = activeCurrentCoords
      ? null
      : "location" in overrides
        ? overrides.location
        : navLocationSel && mismaUbicacion(navLocationSel, navLocation)
          ? navLocationSel
          : normalizeText(navLocation.trim()) === normalizeText(TODO_EL_PAIS)
            ? null
            : resolveLocation(navLocation);
    if (loc) {
      if (loc.type === "province") params.set("provincia", loc.id);
      else {
        params.set("provincia", loc.provinceId);
        params.set("canton", loc.id);
      }
    }
    if (activeCurrentCoords) {
      params.set("lat", activeCurrentCoords.latitude.toFixed(5));
      params.set("lng", activeCurrentCoords.longitude.toFixed(5));
      params.set("ubicacion", overrides.locationLabel ?? currentLocationLabel);
    }
    setSearchFocused(false);
    setNavLocOpen(false);
    if (svc) {
      guardarBusquedaReciente(svc);
      setBusquedasRecientes(leerBusquedasRecientesConFecha());
    }
    trackMetaEvent("Search", {
      content_type: "professional_service",
      search_string: params.get("categoria") ? "category" : params.get("q") ? "text" : "general",
      has_location: params.has("provincia") || params.has("canton") || params.has("lat") || params.has("lng"),
      source: "navbar",
    });
    // Only a place word or brand («pulpería», «bac»): the places, with the same location. A picked service stays.
    const donde = {
      provinceId: params.get("provincia"),
      cantonId: params.get("canton"),
      lat: activeCurrentCoords?.latitude,
      lng: activeCurrentCoords?.longitude,
    };
    const lugares = overrides.negocio ? withDirectoryLocation(overrides.negocio.href, donde) : servicioElegido ? null : exactPlaceHref(svc, directorySections, donde);
    const destination = lugares ?? rutaDeBusqueda(params);
    const target = new URL(destination, window.location.origin);
    const currentQuery = new URLSearchParams(window.location.search);
    target.searchParams.sort(); currentQuery.sort();
    // No URL change means the route-change effect cannot dismiss the sheet.
    if (nativeSearchOpen && target.pathname === pathname && target.searchParams.toString() === currentQuery.toString()) {
      closeNativeSearch();
      return;
    }
    // Searching again from the results changes them in place; «back» still leaves the results (owner 2026-12-11).
    const enElSitio = esRutaDeBusqueda(pathname, esServicioDelCatalogo) && esRutaDeBusqueda(target.pathname, esServicioDelCatalogo);
    soltarEntradaDelBuscador(() => {
      if (enElSitio) router.replace(withBar(destination));
      else router.push(withBar(destination));
    });
  }

  function handleCompactSearch(e: React.FormEvent) {
    e.preventDefault();
    runCompactSearch();
  }

  // The full-screen search owns ONE history entry (same address), so the phone's back gesture closes only the search. It
  // is pushed in the tap, not in an effect, and remembered in a ref (as in place-map-dialog.tsx).
  const entradaDelBuscador = useRef(false);
  function abrirEntradaDelBuscador() {
    if (entradaDelBuscador.current) return;
    const estado = (window.history.state ?? {}) as Record<string, unknown>;
    // A form with unsaved changes and a step inside Mi panel keep their own entry on top.
    if (estado.ccrUnsavedGuard || estado.ccrPasoInterno) return;
    // The app's «first screen» tag (mobile-app-bridge) belongs to the screen underneath only.
    window.history.pushState({ ...estado, __ccrNativeBackRoot: undefined }, "");
    entradaDelBuscador.current = true;
  }
  /** Takes the search's entry out of the history and then runs `luego`: a result never leaves an empty step behind it. */
  function soltarEntradaDelBuscador(luego?: () => void) {
    if (!entradaDelBuscador.current) { luego?.(); return; }
    entradaDelBuscador.current = false;
    if (luego) window.addEventListener("popstate", () => luego(), { once: true });
    window.history.back();
  }

  function openNativeSearch() {
    nativeSearchNavigating.current = false;
    abrirEntradaDelBuscador();
    // iOS solo levanta el teclado si el foco ocurre DENTRO del mismo toque. El
    // campo real todavía no existe al pulsar (el panel se monta después), así
    // que el foco salta primero a este campo puente —invisible y de un píxel— y
    // de ahí al buscador en cuanto aparece: el teclado ya viene subiendo y
    // cambiar de campo no lo baja. Con el foco diferido a 80 ms, el sistema lo
    // descartaba por venir fuera del gesto y había que tocar otra vez.
    try {
      puenteTecladoRef.current?.focus({ preventScroll: true });
    } catch {
      /* navegador sin preventScroll: el puente es un extra, no un requisito */
    }
    setNativeSearchOpen(true);
    setSearchFocused(true);
  }

  function closeNativeSearch() {
    soltarEntradaDelBuscador();
    ocultarBuscador();
  }

  function ocultarBuscador() {
    nativeSearchNavigating.current = false;
    soltarFoco();
    setNativeSearchOpen(false);
    setSearchFocused(false);
    setNavLocOpen(false);
  }

  // Al NAVEGAR, la hoja NO se cierra a mano. Cerrarla primero dejaba ver la
  // pantalla de abajo —en /buscar, el mapa y la lista entera— durante un cuadro
  // o dos antes de que entrara la ficha: eso es el parpadeo. La hoja se queda
  // puesta, tapando lo viejo, y se cierra sola cuando la dirección cambia. Lo
  // único que sí pasa de inmediato es soltar el teclado.
  function irSinParpadeo() {
    nativeSearchNavigating.current = true;
    soltarFoco();
    setNavLocOpen(false);
  }

  const ultimaRuta = useRef("");
  useLayoutEffect(() => {
    const ahora = `${pathname}?${currentSearchParams.toString()}`;
    if (ultimaRuta.current && ultimaRuta.current !== ahora && nativeSearchOpen) {
      olvidarDesplazamientoGuardado();
      soltarFoco();
      entradaDelBuscador.current = false;
      setNativeSearchOpen(false);
      setSearchFocused(false);
      setNavLocOpen(false);
    }
    ultimaRuta.current = ahora;
  }, [pathname, currentSearchParams, nativeSearchOpen]);

  // The phone's back gesture with the search open: its entry is gone, the search closes and the screen stays.
  useEffect(() => {
    if (!nativeSearchOpen) return;
    const alVolver = () => {
      if (!entradaDelBuscador.current) return;
      entradaDelBuscador.current = false;
      ocultarBuscador();
    };
    window.addEventListener("popstate", alVolver);
    return () => window.removeEventListener("popstate", alVolver);
  }, [nativeSearchOpen]);

  // Without permission the phone's sheet said «No encontramos ese lugar» under a «Costa Rica» nobody wrote, with nothing to tap: the places stay, with the reason.
  const [ubicacionFallida, setUbicacionFallida] = useState(false);
  function searchCurrentLocation() {
      setUbicacionFallida(false);
      const label = locale === "en" ? "Current location" : "Ubicación actual";
    if (!navigator.geolocation) {
      const fallback = resolveLocation("Costa Rica");
      setNavLocation(fallback?.label ?? "Costa Rica");
      setNavLocationSel(fallback);
      setNavCurrentCoords(null);
      setNavLocOpen(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const currentCoords = { latitude: coords.latitude, longitude: coords.longitude };
        const nearby = nearbyLocationSuggestions(currentCoords);
        setCurrentLocationSuggestions(nearby);
        try {
          window.localStorage.setItem(CURRENT_LOCATION_STORAGE_KEY, JSON.stringify(currentCoords));
        } catch {
          // Ignore storage failures; search still works for this session.
        }
        void currentLocationSuggestionsFromCoords(currentCoords).then((suggestions) => {
          if (suggestions.length > 0) setCurrentLocationSuggestions(suggestions);
        });
        setNavLocation(label);
        setNavLocationSel(null);
        setNavCurrentCoords(currentCoords);
        setNavLocOpen(false);
        if (!hasSearchService) {
          (nativeSearchOpen ? nativeSearchInputRef.current : compactSvcRef.current?.querySelector("input"))?.focus();
          setSearchFocused(true);
        } else runCompactSearch({ coords: currentCoords, locationLabel: label });
      },
      () => {
        if (nativeSearchOpen) {
          setNavLocation("");
          setNavLocationSel(null);
          setNavCurrentCoords(null);
          setUbicacionFallida(true);
          return;
        }
        const fallback = resolveLocation("Costa Rica");
        setNavLocation(fallback?.label ?? "Costa Rica");
        setNavLocationSel(fallback);
        setNavCurrentCoords(null);
        setNavLocOpen(false);
      },
      { enableHighAccuracy: true, maximumAge: 300000, timeout: 10000 },
    );
  }

  useEffect(() => {
    // Quien lo pide (la pestaña Profesionales) sabe así que hubo un buscador
    // que lo atendió; si no, navega a la búsqueda.
    const open = (event: Event) => {
      const pedido = (event as CustomEvent<{ atendido?: boolean; campo?: "servicio" | "ubicacion" } | null>).detail;
      // Marketplace pages also mount a desktop navbar inside a hidden wrapper.
      // It must not create an invisible search sheet or retain its scroll lock.
      if (!puenteTecladoRef.current?.getClientRects().length || pedido?.atendido) return;
      if (pedido) pedido.atendido = true;
      event.stopImmediatePropagation();
      openNativeSearch();
      // Desde el campo «Ubicación» de la portada: el cursor va a la ubicación.
      if (pedido?.campo === "ubicacion") {
        setSearchFocused(false);
        window.setTimeout(() => nativeLocationInputRef.current?.focus({ preventScroll: true }), 0);
      }
    };
    // El Asistente y el «+» no cambian de dirección: el buscador no se
    // cerraba solo y quedaba ENCIMA de lo que abrían. Lo piden cerrar.
    const cerrar = () => closeNativeSearch();
    window.addEventListener("ccr:open-native-search", open);
    window.addEventListener("ccr:close-native-search", cerrar);
    return () => {
      window.removeEventListener("ccr:open-native-search", open);
      window.removeEventListener("ccr:close-native-search", cerrar);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- both only use refs, setters and the history
  }, []);

  useEffect(() => {
    if (!nativeSearchOpen) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- al abrir el buscador se leen las búsquedas guardadas en el navegador
    setBusquedasRecientes(leerBusquedasRecientesConFecha());
    setVisitasRecientes([...readRecentVisits("profesionales"), ...readRecentVisits("negocios")]);
  }, [nativeSearchOpen]);

  // Al abrir el buscador, el cursor entra en el primer campo (Servicio). Se
  // intenta tres veces —al montar, en el siguiente cuadro y un pelo después—
  // porque el panel entra animado y el primer intento puede caer antes de que
  // el campo esté en pantalla.
  //
  // Los reintentos no pisan una elección de la persona (6-oct-2026): si en ese
  // intervalo ya tocó «Ubicación», el cursor se quedaba ahí un instante y luego
  // saltaba de vuelta a «Servicio», y con él desaparecía «Buscar cerca de mí».
  useEffect(() => {
    if (!nativeSearchOpen) return;
    const enfocar = () => {
      if (nativeSearchNavigating.current) return;
      const activo = document.activeElement;
      const servicio = nativeSearchInputRef.current;
      const yaEligioOtro = activo instanceof HTMLInputElement && activo !== servicio && activo !== puenteTecladoRef.current;
      if (yaEligioOtro) return;
      servicio?.focus({ preventScroll: true });
    };
    enfocar();
    const cuadro = window.requestAnimationFrame(enfocar);
    const tarde = window.setTimeout(enfocar, 140);
    return () => {
      window.cancelAnimationFrame(cuadro);
      window.clearTimeout(tarde);
    };
  }, [nativeSearchOpen]);

  // Solo la lista del buscador se desplaza, y solo si tiene de qué (ver la hoja de los tableros).
  const listaBuscadorRef = useRef<HTMLDivElement | null>(null);
  useContainedTouchScroll(listaBuscadorRef, nativeSearchOpen);
  // Release the fixed body and reveal the results in the same paint.
  useLayoutEffect(() => {
    if (!nativeSearchOpen) return;
    const roots = [document.documentElement, document.body];
    roots.forEach((root) => root.classList.add("ccr-native-search-overlay-open"));
    const unlock = lockBodyScroll();
    return () => {
      unlock();
      roots.forEach((root) => root.classList.remove("ccr-native-search-overlay-open"));
    };
  }, [nativeSearchOpen]);

  // A selection completes the search when the other field is filled. Pass
  // the new value explicitly so navigation never uses the previous render.
  function selectCompactSuggestion(id: string) {
    const picked = compactSuggestions.find((c) => c.id === id);
    eleccionServicio.current = nuevaEleccion(repairVisibleText(picked?.label ?? getCategoryLabel(id, locale)));
    setSearchQuery(repairVisibleText(picked?.label ?? getCategoryLabel(id, locale)));
    setSearchCategoryId(id);
    setSearchActiveIdx(-1);
    setSearchFocused(false);
    if (navLocation.trim()) {
      runCompactSearch({ categoria: id, servicio: repairVisibleText(picked?.label ?? getCategoryLabel(id, locale)) });
      return;
    }
    // Only move the cursor; the field's onFocus sets the list from its CURRENT
    // text. Forcing it closed here raced with fast typing and hid the places.
    window.setTimeout(() => {
      const input = navLocationInputRef.current;
      if (input && document.activeElement !== input) input.focus();
    }, 0);
  }

  function selectNativeCompactSuggestion(id: string) {
    const picked = compactSuggestions.find((c) => c.id === id);
    eleccionServicio.current = nuevaEleccion(repairVisibleText(picked?.label ?? getCategoryLabel(id, locale)));
    setSearchQuery(repairVisibleText(picked?.label ?? getCategoryLabel(id, locale)));
    setSearchCategoryId(id);
    setSearchActiveIdx(-1);
    setSearchFocused(false);
    if (!navLocation.trim()) {
      nativeLocationInputRef.current?.focus({ preventScroll: true });
      setNavLocOpen(false);
    } else runCompactSearch({ categoria: id, servicio: repairVisibleText(picked?.label ?? getCategoryLabel(id, locale)) });
  }

  function selectNavLocation(s: LocationSuggestion) {
    eleccionLugar.current = nuevaEleccion(repairVisibleText(s.label));
    setNavLocation(repairVisibleText(s.label));
    setNavLocationSel(s);
    setNavCurrentCoords(null);
    setNavLocOpen(false);
    setNavLocActive(-1);
    if (!hasSearchService) {
      (nativeSearchOpen ? nativeSearchInputRef.current : compactSvcRef.current?.querySelector("input"))?.focus({ preventScroll: true });
      setSearchFocused(true);
    } else runCompactSearch({ location: s });
  }

  function handleCompactSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") { e.preventDefault(); runCompactSearch(); return; }
    if (searchFocused && compactSuggestions.length > 0) {
      if (e.key === "ArrowDown") { e.preventDefault(); setSearchActiveIdx(i => Math.min(i + 1, compactSuggestions.length - 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setSearchActiveIdx(i => Math.max(i - 1, 0)); }
      else if (e.key === "Escape") setSearchFocused(false);
    }
  }

  function handleNavLocKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") { e.preventDefault(); runCompactSearch(); return; }
    if (navLocOpen && navLocSug.length > 0) {
      if (e.key === "ArrowDown") { e.preventDefault(); setNavLocActive(i => Math.min(i + 1, navLocSug.length - 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setNavLocActive(i => Math.max(i - 1, 0)); }
      else if (e.key === "Escape") setNavLocOpen(false);
    }
  }

  return (
    <div className="contents" onClickCapture={onWelcomeNavigate ? (event) => {
      const anchor = (event.target as HTMLElement).closest("a[href]");
      const href = anchor?.getAttribute("href");
      if (!href || !href.startsWith("/") || href.startsWith("//")) return;
      event.preventDefault();
      event.stopPropagation();
      onWelcomeNavigate(href);
    } : undefined}>
      {headerHeightStyle && <style id="ccr-header-height-style" dangerouslySetInnerHTML={{ __html: headerHeightStyle }} />}
      <>
        <header
          data-testid="landing-navbar"
          data-hydrated={hydrated ? "true" : "false"}
          data-compact-search={effectiveCompact ? "visible" : "hidden"}
          className={cn(
            "ccr-app-header ccr-cabecera-pegada fixed top-0 left-0 right-0 z-50 border-b bg-white",
            // LA SOMBRA VUELVE, PERO SOLO AL DESPLAZAR Y MUCHO MÁS SUAVE.
            // Se había quitado porque «ensuciaba el borde del contenido» y «se
            // veía como una mancha gris»: era una sombra encendida siempre. La
            // de ahora la enciende `ccr-cabecera-pegada` únicamente cuando hay
            // algo pasando por debajo, y mide 0.18 de opacidad con el borde
            // recogido, que es la misma de todas las cabeceras del app. En
            // reposo la barra sigue separándose con la línea de siempre.
            // Dentro de Archivados/Bloqueados (una vista con flecha, sin
            // buscador) la barra vuelve a llevar su línea, como toda pantalla
            // interna: el buscador pegado, que la hacía sobrar, no está.
            rutaConFiltrosPegados && !(enMensajes && sectionActive && !sectionRoot)
              // En la app la barra se funde con los filtros; en computadora la
              // línea va siempre, o el encabezado y los filtros se leían como
              // una sola mancha blanca.
              ? (nativeHeaderShell ? "border-transparent shadow-none" : "border-[#e5e7eb]")
              : nativeHeaderShell
                // En la app también manda la línea: la sombra proyectada bajo el
                // encabezado se veía como una mancha gris sobre el contenido.
                ? cn("transition-[border-color] duration-200 shadow-none", contenidoDebajo || lienzoBlanco
                    ? "border-gray-100/80"
                    : "border-transparent")
                : "border-[#e5e7eb]",
            drawerOnly && "hidden",
          )}
        >
          <div className="px-4 sm:px-6 lg:px-8">
            <div className={cn(
              "relative h-16",
              segundaLineaBuscador && "h-[124px] lg:h-16",
            )}>
              <div className={cn(
                "absolute left-0 right-0 top-0 flex h-16 items-center lg:hidden",
                // Control spacing stays outside the shared mark/title lockup.
                "justify-start gap-2",
              )}>
                {sectionActive && sectionRoot ? (
                  <>
                    <SectionBrand title={sectionTitle ?? ""} as="p" onHomeClick={irAlInicio} className="mr-auto" />
                  </>
                ) : sectionActive ? (
                  <>
                    <span className="flex min-w-9 flex-1 basis-0"><button
                      type="button"
                      onClick={() => window.dispatchEvent(new Event("ccr:section-back"))}
                      data-ccr-section-back=""
                      className="ccr-boton-tactil -ml-2.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[#162543] transition-colors hover:bg-gray-50"
                      aria-label={t("back")}
                    >
                      <ArrowLeft className={CABECERA_GLIFO} />
                    </button></span>
                    {/* Con flecha, el título va al centro (cabecera.ts): los dos lados de la fila se reparten por igual. */}
                    <p data-ccr-section-title="" className={cn(CABECERA_TITULO, "text-center")}>{sectionTitle}</p>
                                      </>
                ) : (
                  <>
                <Link href="/" aria-label="ContrataCR" onClick={irAlInicio} className={cn("shrink-0", nativeHeaderShell && "mr-auto flex min-w-0 items-center justify-start")}>
                  {mobileInline ? <ContrataCRMark /> : <ContrataCRLogo />}
                </Link>
                  </>
                )}

                {!nativeHeaderShell && mobileInline && (
                  <div className="flex min-w-0 flex-1 items-center gap-2">{mobileInline}</div>
                )}

                {/* EN UNA PANTALLA CON FLECHA Y TÍTULO, LA CABECERA ES DE ESA
                    PANTALLA. Mensajes y la campana son atajos de la portada; en
                    la ficha de un profesional, en soporte o en «mis empleos» no
                    pintan nada y compiten con el «…» propio de la pantalla. La
                    web ya lo hacía así (abajo); la rama nativa los pintaba en
                    toda ruta que no fuera de pantalla completa. Las pantallas
                    raíz (Mensajes, Notificaciones) conservan lo suyo. */}
                <div className={sectionActive && !sectionRoot ? "flex flex-1 basis-0 items-center justify-end" : "contents"}>
                {nativeHeaderShell ? (
                  !nativeFullscreenRoute && !(sectionActive && !sectionRoot) ? (
                    <div className="flex h-10 shrink-0 items-center justify-end gap-1">
                      {/* La campana, arriba (dueño 2026-12-22): en la barra de abajo quedó el asistente. Mensajes sigue abajo. */}
                      {user && <NotificationBell scope="all" />}
                    </div>
                  ) : (
                    <div data-pro-section-actions-slot className="flex h-10 w-10 shrink-0 items-center justify-end" />
                  )
                ) : (
                <div className="ccr-cabecera-acciones-web ml-auto flex shrink-0 items-center gap-0.5">
                  {/* EN UNA FICHA LA CABECERA ES DE LA FICHA: flecha, de dónde
                      se vuelve y el «···» de la publicación. La campana es de la
                      cuenta, no de lo que se está mirando, y ahí solo compite
                      con el «···» —que es el que cierra la fila por la derecha,
                      como en todas las apps—. En móvil queda en las pantallas raíz;
                      las secciones internas respetan la misma regla que la app. */}
                  {user && (!sectionActive || sectionRoot) && !sectionPaso && !sectionMenu && <NotificationBell scope="all" />}
                  {user && (sectionPaso || (sectionActive && !sectionRoot)) && !sectionMenu && <div data-pro-section-actions-slot className="flex h-10 w-10 items-center justify-end" />}
                  {/* Not beside a screen title: it is wider than the arrow and the centred title would run into it. */}
                  {!user && !sectionShare && !sectionMenu && !(sectionActive && !sectionRoot) && <HeaderAccountLink />}
                </div>
                )}
                {/* EL MENÚ VA A LA IZQUIERDA, junto al título (dueño 2026-12-22): a la derecha quedan solo la campana y el
                    asistente. El cajón entra por ese lado. Solo en pantallas sin flecha, que ocupa el mismo lugar. */}
                {(!sectionActive || sectionRoot || (!sectionMenu && !sectionShare && !sectionPaso)) && <BotonDelAsistente />}
                {(!sectionActive || sectionRoot) && (
                  <button
                    data-ccr-menu-burger=""
                    type="button"
                    onClick={openMobileMenu}
                    className="ccr-boton-tactil order-first -ml-2.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[#162543] transition-colors hover:bg-gray-50"
                    aria-label={t("openMenu")}
                  >
                    <Menu className="h-5 w-5 stroke-[2.5]" />
                  </button>
                )}
                {sectionMenu && (
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new Event("ccr:section-menu"))}
                    aria-label={locale === "en" ? "Options" : "Opciones"}
                    data-ccr-section-menu=""
                    className="ccr-boton-tactil grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#162543] transition-colors hover:bg-[#eef3f8]"
                  >
                    {/* El mismo dibujo que el «...» de Empleos, Promociones y
                        Proyectos: antes este era más chico y con un anillo, así
                        que el mismo control se veía distinto según la ficha. */}
                    <MoreHorizontal className="h-[22px] w-[22px]" strokeWidth={2.6} />
                  </button>
                )}
                {sectionShare && (
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new Event("ccr:section-share"))}
                    aria-label={locale === "en" ? "Share" : "Compartir"}
                    data-ccr-section-share=""
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[#162543] transition-colors hover:bg-gray-50"
                  >
                    <Share2 className="h-5 w-5" />
                  </button>
                )}
                </div>
              </div>

              {/* -- Default row -- */}
              {segundaLineaBuscador && (
                <div
                  className="absolute -left-4 -right-4 top-16 z-10 flex h-[56px] items-start px-4 text-left lg:hidden"
                >
                  <div className="flex h-12 w-full items-center gap-3 rounded-[10px] border border-[#e5e7eb] bg-white px-3 transition-colors focus-within:ring-2 focus-within:ring-[#009FD9]/20">
                    <button
                      type="button"
                      onClick={openNativeSearch}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      aria-label={unifiedSearchPlaceholder(locale, false)}
                    >
                      <Search className="h-5 w-5 shrink-0 text-[#162543]" />
                      {searchRouteHasContext ? (
                        <SearchContextSummary
                          service={explicitHeaderService || (locale === "en" ? "Services" : "Servicios")}
                          place={headerLocationLabel}
                        />
                      ) : (
                        <span className="min-w-0 flex-1 break-words text-[15px] font-semibold text-[#8f9aaa]">{unifiedSearchPlaceholder(locale, false)}</span>
                      )}
                    </button>
                    {showSearchViewToggle && (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          window.dispatchEvent(new CustomEvent("ccr:set-search-view", { detail: { view: searchListDominant ? "map" : "list" } }));
                        }}
                        aria-label={searchListDominant
                          ? (locale === "en" ? "Show map" : "Mostrar mapa")
                          : (locale === "en" ? "Show results" : "Mostrar resultados")}
                        className="-mr-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#162543] transition hover:bg-[#eef6fa] active:scale-95"
                      >
                        {searchListDominant ? <MapIcon className="h-5 w-5" /> : <List className="h-5 w-5" />}
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="relative hidden h-16 items-center gap-2 lg:flex xl:gap-3">
                <Link href="/" aria-label="ContrataCR" onClick={irAlInicio} className="shrink-0">
                  {mobileInline ? (
                    <>
                      {/* Compact mark on mobile ONLY when the inline search is present (it needs the
                          row); the full logo + wordmark on desktop. */}
                      <ContrataCRMark className="lg:hidden" />
                      <span className="hidden lg:inline-flex"><ContrataCRLogo /></span>
                    </>
                  ) : (
                    /* Mode switch left the navbar (sprint 518) -> there's room for the FULL logo +
                       "ContrataCR" wordmark on mobile again. */
                    <ContrataCRLogo />
                  )}
                </Link>

                {/* MOBILE inline slot (search + filters) - only when provided, only <lg. */}
                {mobileInline && (
                  <div className="lg:hidden flex min-w-0 flex-1 items-center gap-2">{mobileInline}</div>
                )}

                <nav className={cn("relative z-[70] hidden shrink-0 lg:flex items-center gap-1", effectiveMarketplaceDesktop && "gap-0.5")}>
                {/* Categorías ▾ (owner 2026-12-11): one mega-menu with every group of the tree and its categories. */}
                  <div ref={servicesMenuRef}>
                    <CategoriesMegaMenu open={openMenu === "categorias"} onOpenChange={(v) => setOpenMenu((now) => (v ? "categorias" : now === "categorias" ? null : now))} label={t("categories")} />
                  </div>

                  <div ref={exploreMenuRef} className="relative" onPointerEnter={(e) => enterMenu("explorar", e)} onPointerLeave={(e) => leaveMenu("explorar", e)}>
                    <button
                      type="button"
                      aria-expanded={openMenu === "explorar"}
                      onClick={() => clickMenu("explorar")}
                      className={cn(
                        "relative flex items-center gap-1 rounded-xl py-2 text-sm font-medium transition-colors hover:bg-gray-50 hover:text-[#009FD9]",
                        effectiveMarketplaceDesktop ? "px-2.5" : "px-3",
                        openMenu === "explorar" ? "text-[#009FD9]" : "text-[#1A2744]",
                      )}
                    >
                      {locale === "en" ? "Explore" : "Explorar"}
                      <ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-200", openMenu === "explorar" && "rotate-180")} />
                    </button>
                    {openMenu === "explorar" && (
                      <div className="ccr-desplegable ccr-desplegable-izq absolute left-0 top-full z-50 mt-1.5 w-max min-w-[220px] overflow-hidden rounded-2xl border border-gray-100 bg-white p-3 shadow-2xl">
                        {/* No Categorías row here (owner 2026-12-22): it has its own menu right beside this one, with «ver todas». The
                            phone menu keeps it, because there it is the only way in. */}
                        {EMPLEOS_VISIBLE && (
                          <Link href="/empleos" onClick={() => setOpenMenu(null)} className="flex items-center gap-3 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#1A2744] transition-colors hover:bg-gray-50 hover:text-[#009FD9]">
                            <span className={rowIconTono("hielo", "sm")} aria-hidden="true"><Briefcase /></span>
                            {locale === "en" ? "Jobs" : "Empleos"}
                          </Link>
                        )}
                        <Link href="/promociones" onClick={() => setOpenMenu(null)} className="flex items-center gap-3 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#1A2744] transition-colors hover:bg-gray-50 hover:text-[#009FD9]">
                          <span className={rowIconTono("hielo", "sm")} aria-hidden="true"><OfferTagPercentIcon /></span>
                          {locale === "en" ? "Promotions" : "Promociones"}
                        </Link>
                        {/* Proyectos ya no vive solo adentro del panel: es un
                            tablero público más, como empleos y promociones. */}
                        <Link href="/solicitudes" onClick={() => setOpenMenu(null)} className="flex items-center gap-3 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#1A2744] transition-colors hover:bg-gray-50 hover:text-[#009FD9]">
                          <span className={rowIconTono("hielo", "sm")} aria-hidden="true"><ClipboardList /></span>
                          {locale === "en" ? "Requests" : "Solicitudes"}
                        </Link>
                        {/* Herramientas: with Pro on, ONE row to /herramientas, like the phone menu (parity audit 2026-12-11); the page
                            lists the free tools and «Mi negocio». Production keeps the three free tools listed here. */}
                        {PRO_UI_ENABLED ? (
                          <Link href="/herramientas" prefetch={false} onClick={() => setOpenMenu(null)} data-explore-herramientas className="flex items-center gap-3 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#1A2744] transition-colors hover:bg-gray-50 hover:text-[#009FD9]">
                            <span className={rowIconTono("hielo", "sm")} aria-hidden="true"><Wrench /></span>
                            {t("tools")}
                          </Link>
                        ) : (
                        <>
                        {/* HERRAMIENTAS GRATIS: documentos que cualquiera arma y
                              descarga, sin ser Pro. Las herramientas de negocio
                              (catálogo, clientes, facturación) son de Pro y viven
                              en su panel, no aquí. */}
                          <div className="mx-3 my-2 h-px bg-gray-100" aria-hidden />
                          <p className="px-3 pb-1 pt-0.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#7a899d]">{t("tools")}</p>
                          {/* Cotizaciones es del profesional: quien no ha iniciado sesión va al
                              login y vuelve aquí; quien no es profesional, a ofrecer servicios. */}
                          <Link href={isPro ? quotesToolHref : !user ? `${loginHref}?redirect=${encodeURIComponent(quotesToolHref)}` : "/registro/profesional"} prefetch={false} onClick={() => setOpenMenu(null)} className="flex items-center gap-3 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#1A2744] transition-colors hover:bg-gray-50 hover:text-[#009FD9]">
                            <span className={rowIconTono("hielo", "sm")} aria-hidden="true"><FileSignature /></span>
                            {t("quotes")}
                          </Link>
                          <Link href="/dashboard/profesional?tab=cv" onClick={() => setOpenMenu(null)} className="flex items-center gap-3 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#1A2744] transition-colors hover:bg-gray-50 hover:text-[#009FD9]">
                            <span className={rowIconTono("hielo", "sm")} aria-hidden="true"><FileUser /></span>
                            {t("createResume")}
                          </Link>
                          <Link href="/dashboard/profesional?tab=carta" onClick={() => setOpenMenu(null)} className="flex items-center gap-3 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#1A2744] transition-colors hover:bg-gray-50 hover:text-[#009FD9]">
                            <span className={rowIconTono("hielo", "sm")} aria-hidden="true"><Mail /></span>
                            {t("coverLetter")}
                          </Link>
                          <Link href="/guias-de-precios" prefetch={false} onClick={() => setOpenMenu(null)} className="flex items-center gap-3 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#1A2744] transition-colors hover:bg-gray-50 hover:text-[#009FD9]">
                            <span className={rowIconTono("hielo", "sm")} aria-hidden="true"><Tag /></span>
                            {t("priceGuides")}
                          </Link>
                        </>
                        )}
                      </div>
                    )}
                  </div>

                </nav>

                {effectiveMarketplaceDesktop ? (
                  // El buscador CEDE ancho pero nunca desaparece: 260 px es lo
                  // mínimo en que todavía se lee «¿Qué empleo…» y «Ubicación».
                  // Antes medía 360/430 fijos y, sin sesión, entre 1024 y 1300 px
                  // empujaba «Ofrecer mis servicios» y el idioma FUERA de la
                  // pantalla. El ancho mínimo va en `style` a propósito.
                  <div style={{ minWidth: 260 }} className="pointer-events-auto relative z-[75] mr-2 hidden h-11 flex-1 lg:block xl:mr-3">
                    {/* El hueco va PRIMERO: la regla del documento esconde al
                        hermano que le sigue cuando deja de estar vacío. */}
                    <div id="ccr-marketplace-navbar-slot" className="relative z-[1] h-full w-full" />
                    <GemeloDelBuscador pathname={pathname} />
                  </div>
                ) : (
                  <>
                    {/* Desktop compact search lives in the navbar flow, so it never covers links/actions. */}
                    {/* El mismo mínimo que el buscador de los tableros. Con
                        `min-w-0` era el buscador el que lo cedía TODO: a 1024 px
                        quedaba en dos íconos sueltos dentro de una cajita de
                        70 px, y a 1100 en «des | Ub». */}
                    <div
                      className={cn(
                        "mr-3 hidden flex-1 items-center transition-opacity duration-200 lg:flex xl:mr-4",
                        !showDesktopCompactSearch && "invisible",
                      )}
                      aria-hidden={!showDesktopCompactSearch}
                      style={{ minWidth: 260, opacity: showDesktopCompactSearch ? 1 : 0, pointerEvents: showDesktopCompactSearch ? "auto" : "none" }}
                    >
                      <form onSubmit={handleCompactSearch} className="flex min-w-0 flex-1">
                        <div className="relative w-full">
                          <div className="flex h-11 w-full items-center overflow-hidden rounded-[10px] border border-[#e5e7eb] bg-white pl-3 transition-colors focus-within:ring-2 focus-within:ring-[#009FD9]/20 sm:pl-4">
                            <div ref={compactSvcRef} className="relative flex h-full min-w-0 flex-[3_1_0%] items-center gap-2 sm:gap-3">
                              <button
                                type="submit"
                                aria-label={t("search")}
                                title={t("search")}
                                className="hidden h-8 w-8 shrink-0 place-items-center rounded-full text-[#162543] transition-colors hover:bg-[#EBF5FB] hover:text-[#009FD9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9]/30 sm:grid"
                              >
                                <Search className="h-5 w-5" />
                              </button>
                              <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => {
                                  const valor = repairVisibleText(e.target.value);
                                  if (valorTrasEleccion(valor, eleccionServicio.current) !== null) return;
                                  eleccionServicio.current = null;
                                  setSearchQuery(valor); setSearchCategoryId(null); setSearchActiveIdx(-1);
                                }}
                                autoCorrect="off"
                                spellCheck={false}
                                enterKeyHint="search"
                                onKeyDown={handleCompactSearchKeyDown}
                                onFocus={() => { if (searchBlurTimer.current) clearTimeout(searchBlurTimer.current); setSearchFocused(true); }}
                                onBlur={() => { searchBlurTimer.current = setTimeout(() => setSearchFocused(false), 150); }}
                                placeholder={unifiedSearchPlaceholder(locale, false, "compact")}
                                className="min-w-0 flex-1 bg-transparent text-[15px] text-[#162543] placeholder:text-[#8f9aaa] focus:outline-none"
                                role="combobox"
                                aria-label={t("searchServiceLabel")}
                                aria-expanded={searchFocused && searchQuery.trim().length > 0}
                                aria-autocomplete="list"
                                aria-controls="navbar-service-suggestions"
                              />
                            </div>
                            <div className="mx-2 my-3 hidden w-px shrink-0 self-stretch bg-[#dbe4ee] sm:block" />
                            {/* QA 2026-11-28: at 1024 px the 2/5 share left «Ubicación» clipped. This minimum (icon, gap, 76 px of text and a
                                right inset) keeps the whole placeholder; the service side still fits «Buscar». */}
                            {/* Parity audit 2026-12-11: at 1280 px «¿Qué necesita hoy?» was cut; below 1360 px the place keeps only
                                what «Ubicación» needs and the rest goes to the service. */}
                            {/* Signed in, Mensajes, the bell and the account take that room: the place grows only from 1700 px. */}
                            <div ref={compactLocRef} className={cn("hidden h-full min-w-[7.25rem] flex-[0_1_7.25rem] items-center gap-2 pr-2 sm:flex", user ? "min-[1700px]:flex-[2_1_0%]" : "min-[1360px]:flex-[2_1_0%]")}>
                              <MapPin className="h-5 w-5 shrink-0 text-[#162543]" />
                              <input
                                type="text"
                                ref={navLocationInputRef}
                                enterKeyHint="search"
                                value={navLocation}
                                onChange={(e) => {
                                  const value = repairVisibleText(e.target.value);
                                  if (valorTrasEleccion(value, eleccionLugar.current) !== null) return;
                                  eleccionLugar.current = null;
                                  setNavLocation(value);
                                  setNavLocationSel(null);
                                  setNavCurrentCoords(null);
                                  setNavLocOpen(value.trim().length >= 2);
                                  setNavLocActive(-1);
                                }}
                                onKeyDown={handleNavLocKeyDown}
                                onFocus={() => {
                                  if (navLocBlurTimer.current) clearTimeout(navLocBlurTimer.current);
                                  setNavLocOpen(navLocation.trim().length >= 2);
                                }}
                                onBlur={() => { navLocBlurTimer.current = setTimeout(() => setNavLocOpen(false), 150); }}
                                placeholder={t("location")}
                                className="flex-1 w-full text-base text-gray-700 placeholder:text-gray-400 bg-transparent focus:outline-none min-w-0"
                                role="combobox"
                                aria-label={locale === "en" ? "Location" : "Ubicación"}
                                aria-expanded={navLocOpen && navLocation.trim().length >= 2}
                                aria-autocomplete="list"
                                aria-controls="navbar-location-suggestions"
                              />
                            </div>
                          </div>

                          {/* Service autocomplete - selecting FILLS the field; search
                              runs only on Buscar/Enter. */}
                          <AnchoredDropdown anchorRef={compactSvcRef} open={searchFocused && searchQuery.trim().length > 0} maxHeight={320} className="rounded-xl border-gray-100 shadow-2xl">
                            <div id="navbar-service-suggestions" role="listbox" className="flex flex-col py-1.5">
                              {negocioNombrado && (
                                <button
                                  type="button"
                                  role="option"
                                  aria-selected={false}
                                  data-search-named-place={negocioNombrado.key}
                                  onMouseDown={(e) => { e.preventDefault(); elegirNegocio(negocioNombrado); }}
                                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[#EBF5FB]"
                                >
                                  <span className="text-sm font-medium text-[#1a2744]">{negocioNombrado.label[idiomaDe(locale)]}</span>
                                  <span className="text-[11px] text-gray-400 shrink-0">{t("businessSuggestion")}</span>
                                </button>
                              )}
                              {compactSuggestions.length === 0 ? negocioNombrado ? null : (
                                <button
                                  type="button"
                                  onMouseDown={(e) => { e.preventDefault(); runCompactSearch(); }}
                                  className="w-full text-left px-4 py-2.5 text-sm text-gray-500 hover:bg-gray-50"
                                >
                                  {t("searchAll", { q: searchQuery.trim() })}
                                </button>
                              ) : (
                                <div role="group">
                                  {compactSuggestions.map((s, i) => (
                                    <button
                                      key={s.id}
                                      type="button"
                                      onMouseDown={(e) => { e.preventDefault(); selectCompactSuggestion(s.id); }}
                                      role="option"
                                      aria-selected={i === searchActiveIdx}
                                      className={cn(
                                        "w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors",
                                        i === searchActiveIdx ? "bg-[#EBF5FB]" : "hover:bg-[#EBF5FB]"
                                      )}
                                    >
                                      <span className="text-sm font-medium text-[#1a2744]">{getCategoryLabel(s.id, locale)}</span>
                                      <span className="text-[11px] text-gray-400 shrink-0">{grupoDeServicio(s.id, s.groupId, locale, arbol)}</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </AnchoredDropdown>

                          {/* Location autocomplete (desktop) - selecting FILLS the field. */}
                          <AnchoredDropdown anchorRef={compactLocRef} open={navLocOpen && navLocation.trim().length >= 2} maxHeight={320} className="rounded-xl border-gray-100 shadow-2xl">
                            <div id="navbar-location-suggestions" role="listbox" className="py-1.5">
                              <button
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  searchCurrentLocation();
                                }}
                                className="flex w-full items-center gap-2.5 whitespace-nowrap border-b border-[#eef2f6] px-3.5 py-3 text-left text-sm font-semibold text-[#009FD9] transition-colors hover:bg-[#EBF5FB]"
                              >
                                <MapPin className="h-4 w-4 shrink-0" />
                                <span>{locale === "en" ? "Search near me" : "Buscar cerca de mí"}</span>
                              </button>
                              {navLocSug.map((s, i) => (
                                <button
                                  key={locationSuggestionKey(s)}
                                  type="button"
                                  onMouseDown={(e) => { e.preventDefault(); selectNavLocation(s); }}
                                  role="option"
                                  aria-selected={i === navLocActive}
                                  className={cn(
                                    "w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors",
                                    i === navLocActive ? "bg-[#EBF5FB]" : "hover:bg-[#EBF5FB]"
                                  )}
                                >
                                  <MapPin className="h-4 w-4 text-[#009FD9] shrink-0" />
                                  <span className="flex-1 min-w-0">
                                    <span className="block text-sm font-medium text-[#1a2744] break-words">{s.label}</span>
                                    {locationSuggestionContext(s) && <span className="block text-[11px] text-gray-400 break-words">{locationSuggestionContext(s)}</span>}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </AnchoredDropdown>
                        </div>
                      </form>

                    </div>
                  </>
                )}

                {/* Right actions */}
                <div className="relative z-[60] ml-auto hidden min-w-0 shrink-0 items-center justify-end gap-2 lg:flex">
                  {/* Sobre ContrataCR: con y sin sesión, pero solo desde 1280 px.
                      Es lo primero que cede cuando la ventana se angosta: es
                      material de consulta —también está en el pie—, mientras
                      que el buscador, Ingresar y «Ofrecer mis servicios» son a
                      lo que la gente viene. Con todo adentro no caben 1024 px.
                      Con sesión, desde 1536 px: Mensajes, la campana, la cuenta y
                      «Ofrecer mis servicios» ocupan su lugar, y a 1440 el
                      buscador quedaba en «¿Qué necesita». */}
                  <div
                    ref={resourcesMenuRef}
                    onPointerEnter={(e) => enterMenu("recursos", e)} onPointerLeave={(e) => leaveMenu("recursos", e)}
                    className={cn("relative hidden", user ? "min-[1536px]:block" : "xl:block")}
                  >
                    <button
                      type="button"
                      aria-expanded={openMenu === "recursos"}
                      onClick={() => clickMenu("recursos")}
                      className={cn(
                        "relative flex items-center gap-1 rounded-xl py-2 text-sm font-medium transition-colors after:absolute after:-bottom-1 after:h-0.5 after:rounded-full after:bg-[#009FD9] after:transition-opacity",
                        effectiveMarketplaceDesktop ? "px-2.5 after:left-2.5 after:right-2.5" : "px-3 after:left-3 after:right-3",
                        "text-[#1A2744] after:opacity-0 hover:text-[#009FD9] hover:bg-gray-50"
                      )}
                    >
                      {t("resources")}
                      <ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-200", openMenu === "recursos" && "rotate-180")} />
                    </button>
                    {openMenu === "recursos" && (
                      <div
                        className="ccr-desplegable ccr-desplegable-der absolute top-full right-0 mt-1.5 bg-white rounded-2xl shadow-2xl border border-gray-100 p-3 z-50 min-w-[300px]"
                      >
                        <ul className="space-y-1">
                          {visibleResourceLinks.map((link) => (
                            <li key={link.href}>
                              {link.key === "support" ? (
                                <SupportLink
                                  onNavigate={() => setOpenMenu(null)}
                                  className="flex w-full items-center gap-3 rounded-xl px-3 py-1.5 text-left text-sm font-semibold text-[#1A2744] transition-colors hover:bg-gray-50 hover:text-[#009FD9]"
                                >
                                  <span className={ROW_ICON_SM} aria-hidden="true"><ResourceIcon name={link.key} /></span>
                                  {t(`resourceLinks.${link.key}`)}
                                </SupportLink>
                              ) : (
                                <Link
                                  href={link.href}
                                  onClick={() => setOpenMenu(null)}
                                  className="flex items-center gap-3 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#1A2744] transition-colors hover:bg-gray-50 hover:text-[#009FD9]"
                                >
                                  <span className={ROW_ICON_SM} aria-hidden="true"><ResourceIcon name={link.key} /></span>
                                  {t(`resourceLinks.${link.key}`)}
                                </Link>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                  {/* Con sesión y por debajo de 1280 px el botón de la app es solo
                      un teléfono sin texto, y Mensajes, la campana y la cuenta
                      dejaban el buscador en «¿Qué solicitud bus». Cede él. */}
                  {!nativeApp && <div ref={appMenuRef} className={cn(user && "hidden xl:block")}><DesktopAppMenu conSesion={!!user} open={openMenu === "app"} onOpenChange={open => setOpenMenu((now) => (open ? "app" : now === "app" ? null : now))} /></div>}
                  {authLoading && !user ? (
                    <div className="flex w-[144px] items-center justify-end gap-2" aria-hidden="true">
                      <div className="h-10 w-24 animate-pulse rounded-xl bg-[#eef2f6]" />
                      <div className="h-10 w-10 animate-pulse rounded-full bg-[#eef2f6]" />
                    </div>
                  ) : user ? (
                    <div className="flex w-auto min-w-0 items-center justify-end gap-2">
                      {/* Quien ya tiene cuenta de cliente y quiere ofrecer servicios
                          necesita una puerta: sin sesión el rol se elige en /registro
                          (por eso el enlace salió del navbar en a8c05f7a), pero con
                          sesión ese camino no sirve y la persona se quedaba sin
                          manera de pasarse a profesional desde su cuenta. Texto
                          turquesa, no botón: es una invitación, no la acción
                          principal de la barra. */}
                      {/* También en los tableros: ahí se escondía (la barra de
                          búsqueda de dos campos no le dejaba sitio) y justo en
                          Empleos, Promociones y Proyectos es donde un cliente ve
                          a otros ofreciendo y le dan ganas de hacerlo. */}
                      {(mostrarOfrecerServicios || reservarOfrecerServicios) && (
                        <Link
                          href="/registro/profesional"
                          aria-hidden={reservarOfrecerServicios || undefined}
                          tabIndex={reservarOfrecerServicios ? -1 : undefined}
                          className={cn(
                            "inline-flex items-center rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap text-[#009FD9] transition-colors hover:bg-[#EBF5FB]",
                            reservarOfrecerServicios && "invisible",
                          )}
                        >
                          {t("offerServices")}
                        </Link>
                      )}

                      <NavMessagesIcon />
                      <NotificationBell scope="all" />
                      <AccountMenu
                        isPro={isPro}
                        isAdmin={isAdminUser}
                        displayName={accountDisplayName}
                        avatarUrl={avatarUrlCuenta}
                        professionalPanelHref={professionalPanelHref}
                        clientPanelHref={clientPanelHref}
                        profileHref={profilePanelHref}
                        savedHref={savedHref}
                        onSignOut={() => void handleSignOut()}
                      />
                    </div>
                  ) : (
                    // Registro remains available from login and the mobile drawer.
                    <div className="flex w-auto items-center justify-end gap-2">
                      <Link
                        href={loginHref}
                        className="rounded-full bg-[#009FD9] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0088bb]"
                      >
                        {t("login")}
                      </Link>
                    </div>
                  )}
                  {/* Discreet, quiet globe + code dropdown - visually subordinate to the
                      prominent MODE segmented control (never a competing toggle). */}
                  <LanguageMenu />
                </div>

                {/* Phone web: the assistant next to the menu. Its toggle opens the drawer. */}
                <div className="ml-auto flex items-center lg:hidden">
                <BotonDelAsistente />
                <button
                  type="button"
                  onClick={openMobileMenu}
                  className={cn("ccr-boton-tactil lg:hidden grid", "h-10 w-10 place-items-center rounded-xl text-[#162543] hover:bg-gray-50 transition-colors")}
                  aria-label={t("openMenu")}
                >
                  <Menu className="h-5 w-5 stroke-[2.5]" />
                </button>
                </div>
              </div>

            </div>
          </div>
        </header>

        {/* Campo puente del teclado (ver openNativeSearch). Invisible, de un
            píxel y sin recibir toques: solo existe para que el foco ocurra
            dentro del gesto. */}
        <input
          ref={puenteTecladoRef}
          type="text"
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none fixed left-0 top-0 h-px w-px border-0 bg-transparent p-0 opacity-0"
        />
        {nativeSearchOpen && (
          <div
            onMouseDown={(event) => {
              // Suggestion buttons must not steal focus before their click.
              if (event.target instanceof Element && event.target.closest("button")) event.preventDefault();
            }}
            className="ccr-native-search-panel fixed left-0 right-0 top-0 z-[220] overflow-hidden bg-white px-4 pb-0 pt-[calc(env(safe-area-inset-top)+1rem)] lg:hidden"
          >
            <form
              onSubmit={(event) => {
                event.preventDefault();
                runCompactSearch();
              }}
              className="mx-auto flex h-full max-w-[560px] flex-col pb-[max(1rem,env(safe-area-inset-bottom))]"
            >
              <div className="space-y-3">
                {/* LOS DOS CAMPOS DE UNA BÚSQUEDA SE DIBUJAN IGUAL. Este llevaba
                    16 px de radio, otro gris de borde y una sombra, mientras el
                    de arriba —el del tablero— va con 10 px, #e5e7eb y sin
                    sombra: uno encima del otro se leían como piezas de dos
                    pantallas distintas. Y sombra, ninguna. */}
                <div className={SEARCH_SHEET_ROW}>
                  <button
                    type="button"
                    onClick={closeNativeSearch}
                    data-native-back="search"
                    aria-label={t("back")}
                    className={SEARCH_SHEET_LEADING}
                  >
                    <ChevronRight className="h-6 w-6 rotate-180" />
                  </button>
                  <input
                    ref={nativeSearchInputRef}
                    enterKeyHint="search"
                    type="text"
                    value={searchQuery}
                    onChange={(event) => {
                      const valor = repairVisibleText(event.target.value);
                      if (valorTrasEleccion(valor, eleccionServicio.current) !== null) return;
                      eleccionServicio.current = null;
                      setSearchQuery(valor);
                      setSearchCategoryId(null);
                      setSearchActiveIdx(-1);
                      setSearchFocused(true);
                    }}
                    onFocus={() => setSearchFocused(true)}
                    onKeyDown={handleCompactSearchKeyDown}
                    placeholder={locale === "en" ? "Service" : "Servicio"}
                    autoCorrect="off"
                    spellCheck={false}
                    data-native-service-input
                    className={SEARCH_SHEET_INPUT}
                    aria-label={t("searchServiceLabel")}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-controls="native-service-suggestions"
                    aria-expanded={showNativeServiceSuggestions}
                  />
                  {/* El campo del servicio también se limpia. La flecha de la
                      izquierda CIERRA el buscador, que es otra cosa: quien
                      quería corregir lo escrito no tenía cómo, salvo borrar
                      letra por letra —y la ubicación, justo debajo, sí tenía
                      su equis—. Misma pieza, mismo sitio, misma medida. */}
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setSearchCategoryId(null);
                        setSearchActiveIdx(-1);
                        setSearchFocused(true);
                        nativeSearchInputRef.current?.focus();
                      }}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#eef2f6] text-[#8a97a8]"
                      aria-label={locale === "en" ? "Clear service" : "Limpiar servicio"}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className={SEARCH_SHEET_ROW}>
                  <span className={SEARCH_SHEET_LEADING} aria-hidden="true"><MapPin className="h-6 w-6" /></span>
                  <input
                    ref={nativeLocationInputRef}
                    enterKeyHint="search"
                    type="text"
                    value={navLocation}
                    onChange={(event) => {
                      const value = repairVisibleText(event.target.value);
                      if (valorTrasEleccion(value, eleccionLugar.current) !== null) return;
                      eleccionLugar.current = null;
                      setNavLocation(value);
                      setNavLocationSel(null);
                      setNavCurrentCoords(null);
                      setNavLocActive(-1);
                      setNavLocOpen(value.trim().length >= 2);
                      setSearchFocused(false);
                    }}
                    onFocus={() => {
                      setNavLocOpen(navLocation.trim().length >= 2);
                      setSearchFocused(false);
                    }}
                    onKeyDown={handleNavLocKeyDown}
                            placeholder={locale === "en" ? "Location" : "Ubicación"}
                    className={SEARCH_SHEET_INPUT}
                            aria-label={locale === "en" ? "Location" : "Ubicación"}
                            role="combobox"
                            aria-autocomplete="list"
                            aria-controls="native-location-suggestions"
                            aria-expanded={!showNativeServiceSuggestions && navLocOpen && navLocation.trim().length >= 2}
                  />
                  {navLocation && (
                    <button
                      type="button"
                      onClick={() => {
                        setNavLocation("");
                        setNavLocationSel(null);
                        setNavCurrentCoords(null);
                        nativeLocationInputRef.current?.focus();
                      }}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#eef2f6] text-[#8a97a8]"
                            aria-label={locale === "en" ? "Clear location" : "Limpiar ubicación"}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="relative mt-4 min-h-0 flex-1">
              <div ref={listaBuscadorRef} className="ccr-search-suggestions-scroll h-full overflow-y-auto overscroll-contain pb-3 pr-2">
                {showNativeServiceSuggestions ? (
                  <div id="native-service-suggestions" className="flex flex-col gap-1" role="listbox" aria-label={locale === "en" ? "Suggested services" : "Servicios sugeridos"}>
                    {negocioNombrado && (
                      <button
                        type="button"
                        role="option"
                        aria-selected={false}
                        data-search-named-place={negocioNombrado.key}
                        onClick={() => elegirNegocio(negocioNombrado)}
                        className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left active:bg-[#eef9fd]"
                      >
                        <span className="grid h-9 w-9 shrink-0 place-items-center">
                          <Search className="h-5 w-5 text-[#009FD9]" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-[16px] font-bold text-[#1A2744]">{negocioNombrado.label[idiomaDe(locale)]}</span>
                          <span className="block break-words text-[12px] font-semibold text-[#6b7280]">{t("businessSuggestion")}</span>
                        </span>
                      </button>
                    )}
                    {compactSuggestions.length > 0 && (
                    <div className="space-y-1">
                    <p className="px-2 pb-1 pt-1 text-[12px] font-extrabold uppercase tracking-[0.12em] text-[#7a8797]">
                      {locale === "en" ? "Suggested services" : "Servicios sugeridos"}
                    </p>
                    {compactSuggestions.map((suggestion, index) => (
                      <button
                        key={suggestion.id}
                        type="button"
                        role="option"
                        aria-selected={index === searchActiveIdx}
                        onClick={() => selectNativeCompactSuggestion(suggestion.id)}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left active:bg-[#eef9fd]",
                          index === searchActiveIdx && "bg-[#eef9fd]",
                        )}
                      >
                        <span className="grid h-9 w-9 shrink-0 place-items-center">
                          <Search className="h-5 w-5 text-[#009FD9]" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-[16px] font-bold text-[#1A2744]">
                            {getCategoryLabel(suggestion.id, locale)}
                          </span>
                          <span className="block break-words text-[12px] font-semibold text-[#6b7280]">
                            {grupoDeServicio(suggestion.id, suggestion.groupId, locale, arbol)}
                          </span>
                        </span>
                      </button>
                    ))}
                    </div>
                    )}
                  </div>
                ) : (
                <div id="native-location-suggestions" className="space-y-1" role="listbox" aria-label={locale === "en" ? "Suggested locations" : "Ubicaciones sugeridas"}>
                  {/* Typed text with no suggested service: a row that searches it, never an empty screen. */}
                  {searchFocused && searchQuery.trim().length >= 2 && (
                    <button type="button" data-search-typed-text onClick={() => runCompactSearch()} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left active:bg-[#eef9fd]">
                      <span className="grid h-9 w-9 shrink-0 place-items-center">
                        <Search className="h-5 w-5 text-[#009FD9]" />
                      </span>
                      <span className="min-w-0 flex-1 break-words text-[16px] font-bold text-[#1A2744]">
                        {locale === "en" ? `Search "${searchQuery.trim()}"` : `Buscar "${searchQuery.trim()}"`}
                      </span>
                    </button>
                  )}
                  {/* Lo de abajo pertenece al campo que tiene el cursor, UNA cosa
                      a la vez. Antes salían los recientes y, pegada debajo, la
                      lista de provincias —que es del otro campo—: con el cursor
                      en «Servicio» la pantalla ofrecía lugares, y había que
                      bajar mucho para ver que eran dos listas distintas.
                      Con el cursor en Servicio: los recientes.
                      Con el cursor en Ubicación: cerca de mí y los lugares. */}
                  {/* UNA sola lista de recientes: las búsquedas y los perfiles
                      abiertos, intercalados por fecha. Dos apartados («Recientes» y
                      «Vistos recientemente») partían la pantalla en dos y se veía mal. */}
                  {/* Owner 2026-11-26 (directory on only): «Recientes» shows only what the person opened (profiles and
                      businesses), not typed searches. Production (flags off) keeps the typed searches in the list. */}
                  {searchFocused && !searchQuery.trim() && (busquedasRecientes.length > 0 || visitasRecientes.length > 0) && (
                    // Sin línea al final: separaba los recientes de la lista de
                    // provincias que iba debajo, y esa lista ya no está aquí
                    // —ahora sale con el cursor en Ubicación—, así que la línea
                    // quedaba partiendo la pantalla contra nada.
                    <div className="mb-2 space-y-1">
                      <div className="flex items-center justify-between px-2 pb-1 pt-1">
                        <p className="text-[12px] font-extrabold uppercase tracking-[0.12em] text-[#7a8797]">
                          {t("recent")}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            olvidarBusquedasRecientes();
                            clearRecentVisits("profesionales");
                            clearRecentVisits("negocios");
                            setBusquedasRecientes([]);
                            setVisitasRecientes([]);
                          }}
                          className="text-[12px] font-bold text-[#009FD9]"
                        >
                          {t("recentClear")}
                        </button>
                      </div>
                      {[
                        ...busquedasRecientes.map((busqueda) => ({ clave: `b:${busqueda.termino}`, at: busqueda.at, busqueda, visita: null as RecentVisit | null })),
                        ...visitasRecientes.map((visita) => ({ clave: `v:${visita.id}`, at: visita.at ?? 0, busqueda: null as BusquedaReciente | null, visita })),
                      ]
                        .sort((primero, segundo) => segundo.at - primero.at)
                        // CINCO, no ocho. Con ocho, «Los más buscados» caía al
                        // filo de la pantalla (medido: y=662 de 844, y en el
                        // iPhone la barra de Safari lo tapaba): había que
                        // desplazar para descubrir que abajo había algo. Cinco
                        // bastan para retomar lo que uno estaba haciendo y
                        // dejan los oficios a la vista (y=452).
                        .slice(0, 5)
                        .map((reciente) => reciente.busqueda ? (
                          <div key={reciente.clave} className="flex w-full items-center rounded-xl active:bg-[#eef9fd]">
                            <button
                              type="button"
                              onClick={() => {
                                setSearchQuery(reciente.busqueda!.termino);
                                setSearchCategoryId(null);
                                setSearchFocused(false);
                                if (navLocation.trim()) runCompactSearch({ servicio: reciente.busqueda!.termino, categoria: null });
                                else {
                                  nativeLocationInputRef.current?.focus({ preventScroll: true });
                                  setNavLocOpen(false);
                                }
                              }}
                              className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2.5 text-left"
                            >
                              {/* Hueco de icono de 36 px, el mismo que ocupa la foto de un
                              profesional: así el texto de TODAS las filas del
                              panel empieza en la misma raya. Con el reloj suelto
                              (20 px) los servicios arrancaban 12 px más a la
                              izquierda que los profesionales y la lista se veía
                              quebrada. */}
                              <span className="grid h-9 w-9 shrink-0 place-items-center">
                                <Clock className="h-5 w-5 text-[#8b95a5]" />
                              </span>
                              <span className="min-w-0 flex-1 break-words text-[16px] font-bold text-[#1A2744]">{reciente.busqueda.termino}</span>
                            </button>
                            <button
                              type="button"
                              aria-label={locale === "en" ? `Remove ${reciente.busqueda.termino}` : `Quitar ${reciente.busqueda.termino}`}
                              onClick={() => {
                                const termino = reciente.busqueda!.termino;
                                olvidarBusquedaReciente(termino);
                                setBusquedasRecientes((previas) => previas.filter((item) => item.termino !== termino));
                              }}
                              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[#8b95a5] active:bg-[#e3f2fa]"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <div key={reciente.clave} className="flex w-full items-center rounded-xl active:bg-[#eef9fd]">
                            <Link
                              href={reciente.visita!.href}
                              onClick={(event) => {
                                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                                irSinParpadeo();
                                if (!entradaDelBuscador.current) return;
                                event.preventDefault();
                                const href = reciente.visita!.href;
                                soltarEntradaDelBuscador(() => router.push(withBar(href)));
                              }}
                              className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2.5 text-left"
                            >
                              {reciente.visita!.imagen ? (
                                // eslint-disable-next-line @next/next/no-img-element -- miniatura fija; el optimizador no actúa en Cloudflare
                                <img src={reciente.visita!.imagen} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                              ) : (
                                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[12px] font-extrabold ccr-caja-icono">
                                  {reciente.visita!.iniciales ?? reciente.visita!.titulo.slice(0, 2).toUpperCase()}
                                </span>
                              )}
                              <span className="min-w-0 flex-1">
                                <span className="block break-words text-[15px] font-bold text-[#1A2744]">{reciente.visita!.titulo}</span>
                                {reciente.visita!.subtitulo && (
                                  <span className="block break-words text-[12px] font-semibold text-[#6b7280]">{reciente.visita!.subtitulo}</span>
                                )}
                              </span>
                            </Link>
                            <button
                              type="button"
                              aria-label={locale === "en" ? `Remove ${reciente.visita!.titulo}` : `Quitar ${reciente.visita!.titulo}`}
                              onClick={() => {
                                const id = reciente.visita!.id;
                                removeRecentVisit(id.startsWith("lugar:") ? "negocios" : "profesionales", id);
                                setVisitasRecientes((previas) => previas.filter((item) => item.id !== id));
                              }}
                              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[#8b95a5] active:bg-[#e3f2fa]"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                  {/* LA PANTALLA NUNCA SE QUEDA EN BLANCO.
                      Con el cursor en «Servicio», sin nada escrito y sin
                      recientes —o sea, TODO EL MUNDO la primera vez— aquí no se
                      pintaba absolutamente nada: el buscador, que es la primera
                      pantalla del sitio, era una hoja vacía y no decía qué se
                      puede buscar. Salen los oficios más buscados, que además
                      enseñan de un vistazo que esto no es solo para arreglos de
                      casa (hay abogados, contadores, desarrollo web). Van
                      DESPUÉS de los recientes: quien ya buscó algo ve primero
                      lo suyo, y de todos modos tiene ideas debajo. */}
                  {searchFocused && !searchQuery.trim() && (
                    <div className="space-y-1">
                      <p className="px-2 pb-1 pt-1 text-[12px] font-extrabold uppercase tracking-[0.12em] text-[#7a8797]">
                        {t("masBuscados")}
                      </p>
                      {serviciosMasBuscados.map((id) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => selectNativeCompactSuggestion(id)}
                          className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left active:bg-[#eef9fd]"
                        >
                          <span className="grid h-9 w-9 shrink-0 place-items-center">
                            <Search className="h-5 w-5 text-[#009FD9]" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block break-words text-[16px] font-bold text-[#1A2744]">
                              {getCategoryLabel(id, locale)}
                            </span>
                            <span className="block break-words text-[12px] font-semibold text-[#6b7280]">
                              {grupoDeServicio(id, getCategoryGroupId(id), locale, arbol)}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  {!searchFocused && (
                  <button
                    type="button"
                    onClick={searchCurrentLocation}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left text-[16px] font-bold text-[#009FD9] active:bg-[#eef9fd]"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center">
                      <MapPin className="h-5 w-5" />
                    </span>
                        <span>{locale === "en" ? "Search near me" : "Buscar cerca de mí"}</span>
                  </button>
                  )}
                  {!searchFocused && ubicacionFallida && !navLocation.trim() && <p role="status" className="px-2 pb-2 text-sm text-[#6b7280]">{t("locationFailed")}</p>}
                  {!searchFocused && nativeLocationSuggestions.map((suggestion) => (
                    <button
                      key={locationSuggestionKey(suggestion)}
                      type="button"
                      role="option"
                      aria-selected={navLocationSel !== null && locationSuggestionKey(suggestion) === locationSuggestionKey(navLocationSel)}
                      onClick={() => {
                        selectNavLocation(suggestion);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left text-[16px] font-bold text-[#1A2744] active:bg-[#f4f7fa]"
                    >
                      <span className="grid h-9 w-9 shrink-0 place-items-center">
                        <MapPin className="h-6 w-6 text-[#1A2744]" />
                      </span>
                      <span>
                        {suggestion.label}
                        {locationSuggestionContext(suggestion) && <span className="block text-[12px] font-semibold text-[#6b7280]">{locationSuggestionContext(suggestion)}</span>}
                      </span>
                    </button>
                  ))}
                  {!searchFocused && navLocation.trim() && normalizeText(navLocation.trim()) !== normalizeText(TODO_EL_PAIS) && nativeLocationSuggestions.length === 0 && <p role="status" className="px-2 py-3 text-sm text-[#6b7280]">{t("locationNotFound")}</p>}
                </div>
                )}
              </div>

              <PersistentScrollIndicator scrollRef={listaBuscadorRef} />
              </div>
            </form>
          </div>
        )}

        {/* Mobile menu - slide-in LEFT drawer + transparent outside click layer (OUTSIDE <header>: the
            header's backdrop-filter would otherwise become the containing block
            for these `fixed` elements, breaking full-viewport positioning). */}
          {/* Hidden while closed so Safari does not sample an invisible fixed
              backdrop when choosing the browser toolbar color. */}
          <div
            className={cn(
              "ccr-menu-fondo lg:hidden fixed inset-0 z-[10050] bg-black/15",
              mobileOpen ? "ccr-menu-fondo-abierto" : "pointer-events-none"
            )}
            onClick={cerrarCajon}
            aria-hidden="true"
          />
          <div
            ref={mobileMenuRef}
            tabIndex={-1}
            style={{ outline: "none", ["--ccr-menu-top" as string]: `calc(${topeDelMenu} + 64px)` }}
            role="dialog"
            aria-modal="true"
            aria-label={t("menu")}
            onTouchStart={(e) => { drawerTouchStart.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }}
            onTouchCancel={() => { drawerTouchStart.current = null; }}
            onTouchEnd={(e) => {
              const start = drawerTouchStart.current;
              drawerTouchStart.current = null;
              if (!start || e.touches.length || !e.changedTouches[0]) return;
              const dx = e.changedTouches[0].clientX - start.x;
              const dy = Math.abs(e.changedTouches[0].clientY - start.y);
              if (-dx > 55 && -dx > dy * 1.5) setMobileOpen(false);
            }}
            // One curtain with the options already in place (globals.css); reduced motion disables it there.
            data-menu-cortina=""
            className={cn(
              // One full-screen surface: header and options enter together.
              // Once open, only the options scroll; the close control stays put.
              "ccr-menu-completo lg:hidden fixed inset-0 z-[10060] flex flex-col bg-white !pb-0",
              mobileOpen ? "ccr-menu-abierto visible pointer-events-auto" : "invisible pointer-events-none"
            )}
          >
            {/* La fila de arriba: igual que la cabecera de la página. */}
            <div className="ccr-menu-fila-superior shrink-0 bg-white" style={{ paddingTop: topeDelMenu }}>
              {/* Same row as the page header (CABECERA_FILA, px-4 at every width): the logo stays exactly where it was. */}
              <div className="flex h-16 items-center gap-2 px-4">
                <Link href="/" aria-label="ContrataCR" onClick={(e) => { cerrarCajon(); irAlInicio(e); }} className="shrink-0">
                  <ContrataCRLogo />
                </Link>
                <button type="button" data-menu-close data-native-back="menu" onClick={cerrarCajon} aria-label={t("closeMenu")} className="order-first -ml-2.5 grid h-10 w-10 shrink-0 place-items-center bg-transparent text-[#162543] transition-colors hover:text-[#009FD9]">
                  {/* C20: the ☰ the person tapped turns into this X once the curtain lands (menu-movimiento.css). */}
                  <span className="ccr-menu-morph" aria-hidden><span /><span /><span /></span>
                </button>
              </div>
            </div>
            <div className="ccr-mobile-drawer-scroll ccr-menu-cuerpo flex min-h-0 flex-1 flex-col overflow-y-auto bg-white px-6 pt-1">
              <nav ref={filasDelMenu} data-menu-filas className="flex flex-col">
                {user ? (
                  <>
                    <Link href={primaryPanelHref} prefetch={false} onClick={cerrarCajon} className={mobileDrawerItemClass} data-menu-account aria-label={`${t("myPanel")}: ${accountDisplayName || t("myPanel")}`}>
                      {avatarUrlCuenta
                        // eslint-disable-next-line @next/next/no-img-element -- account thumbnail aligned with a menu row
                        ? <img src={avatarUrlCuenta} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
                        : <DrawerIcon><UserRound aria-hidden /></DrawerIcon>}
                      <span className="min-w-0 flex-1 break-words">{accountDisplayName || t("myPanel")}</span>
                    </Link>
                    {mostrarOfrecerServicios && (
                      <Link
                        href="/registro/profesional"
                        onClick={cerrarCajon}
                        className={cn(mobileDrawerItemClass, "text-[#009FD9] hover:bg-[#EBF5FB]")}
                      >
                        <DrawerIcon><UserRoundPlus /></DrawerIcon>
                        <span className={mobileDrawerTextClass}>{t("offerServices")}</span>
                      </Link>
                    )}
                  </>
                ) : null}
                {/* El orden lo dice el recorrido, no la jerarquía del código:
                   mi panel, buscar, los tres tableros, y al final las
                   herramientas. Cotizaciones va de último porque es un extra
                   del profesional, no una puerta del mercado. */}
                {/* Buscar profesionales ABRE EL BUSCADOR, no la página de
                    resultados: la hoja de servicio y lugar se monta encima de
                    donde estés y /buscar solo se carga cuando ya hay algo que
                    buscar. Entrar a /buscar «por si acaso» traía todas las
                    fichas y el mapa en cada visita, que es lo caro. */}
                {/* EL CAJÓN NO REPITE LA BARRA.
                    En la app, Buscar, Promociones y Empleos ya están fijos
                    abajo: tenerlos también aquí hacía una lista larga donde
                    cuatro de seis renglones no llevaban a ningún lado nuevo.
                    En la web móvil no hay barra de abajo, así que ahí el cajón
                    sigue siendo la única puerta y se muestran todos. */}
                {/* 1-oct-2026: Buscar profesionales va SIEMPRE, también en la app,
                    aunque la lupa de abajo lleve a lo mismo: es lo principal de
                    ContrataCR y el menú es donde alguien nuevo mira qué puede hacer. */}
                {/* Directory on (owner decision 2026-11-21): Servicios and Lugares are the first two rows, as accordions
                    with the same weight; then Promociones, Solicitudes, Empleos and the business entry. */}
                {/* «Inicio» (owner 2026-12-26): the same way home as the logo. */}
                <Link href="/" data-menu-home onClick={(event) => { cerrarCajon(event); irAlInicio(event); }} className={mobileDrawerItemClass}>
                  <DrawerIcon><Home /></DrawerIcon>
                  <span className={mobileDrawerTextClass}>{locale === "en" ? "Home" : "Inicio"}</span>
                </Link>
                {/* «Buscar», general (owner 2026-12-11): professionals, businesses and categories in one search — the same
                    search sheet as the header's magnifier. Then Categorías. */}
                <button
                  type="button"
                  data-menu-search
                  onClick={() => { if (onWelcomeNavigate) { onWelcomeNavigate("/profesionales"); return; } cerrarCajon(); openNativeSearch(); }}
                  className={mobileDrawerItemClass}
                >
                  <DrawerIcon><Search /></DrawerIcon>
                  <span className={mobileDrawerTextClass}>{locale === "en" ? "Search" : "Buscar"}</span>
                </button>
                <Link href="/servicios" prefetch={true} onClick={cerrarCajon} className={claseCajon("/servicios")}>
                  <DrawerIcon><LayoutGrid /></DrawerIcon>
                  <span className={mobileDrawerTextClass}>{t("categories")}</span>
                </Link>
                {/* Desde el menú flotante (30-sep-2026) Proyectos, Promociones y
                    Empleos viven aquí también en la app: abajo quedan buscar,
                    el asistente, crear, notificaciones y el panel. */}
                {EMPLEOS_VISIBLE && (
                  <Link href="/empleos" prefetch={true} onClick={(event) => { cerrarCajon(event); navigateNativeMarketplace(event, "/empleos"); }} className={claseCajon("/empleos")}>
                    <DrawerIcon><Briefcase /></DrawerIcon>
                    <span className={mobileDrawerTextClass}>{locale === "en" ? "Jobs" : "Empleos"}</span>
                  </Link>
                )}
                <Link href="/promociones" prefetch={true} onClick={(event) => { cerrarCajon(event); navigateNativeMarketplace(event, "/promociones"); }} className={claseCajon("/promociones")}>
                  <DrawerIcon><OfferTagPercentIcon className="h-5 w-5" /></DrawerIcon>
                  <span className={mobileDrawerTextClass}>{locale === "en" ? "Promotions" : "Promociones"}</span>
                </Link>
                <Link href="/solicitudes" prefetch={true} onClick={(event) => { cerrarCajon(event); navigateNativeMarketplace(event, "/solicitudes"); }} className={claseCajon("/solicitudes")}>
                    <DrawerIcon><ClipboardList /></DrawerIcon>
                    <span className={mobileDrawerTextClass}>{locale === "en" ? "Requests" : "Solicitudes"}</span>
                  </Link>
                {/* Same three free tools as the computer menu; the Pro tool groups are reached from the account menu. */}
                {/* Pro on (test, owner 2026-12-10, «que se abra como Servicios»): Herramientas opens its own page, where the free
                    tools and «ContrataCR Pro» are shown together with the same rows. Production keeps the unfolding list. */}
                {PRO_UI_ENABLED ? (
                  <Link href="/herramientas" prefetch={false} onClick={cerrarCajon} className={claseCajon("/herramientas")} data-testid="menu-herramientas">
                    <DrawerIcon><Wrench /></DrawerIcon>
                    <span className={mobileDrawerTextClass}>{t("tools")}</span>
                  </Link>
                ) : (
                <div>
                  <button
                    type="button"
                    onClick={() => setMobileToolsOpen((open) => !open)}
                    className={mobileDrawerItemClass}
                    aria-expanded={mobileToolsOpen}
                    data-testid="menu-herramientas"
                  >
                    <DrawerIcon><Wrench /></DrawerIcon>
                    <span className="min-w-0 flex-1 whitespace-nowrap">{t("tools")}</span>
                    <ChevronRight className={cn("ccr-menu-flecha-ayuda ml-auto h-[22px] w-[22px] shrink-0 transition-transform duration-300", mobileToolsOpen && "rotate-90")} strokeWidth={2.2} />
                  </button>
                  {mobileToolsOpen && (
                    <div className="ccr-menu-sub">
                      {[
                        // Cotizaciones es del profesional; el CV y la carta, de todos.
                        { href: isPro ? quotesToolHref : !user ? `${loginHref}?redirect=${encodeURIComponent(quotesToolHref)}` : "/registro/profesional", k: "quotes" as const },
                        { href: "/dashboard/profesional?tab=cv", k: "createResume" as const },
                        { href: "/dashboard/profesional?tab=carta", k: "createCoverLetter" as const },
                        { href: "/guias-de-precios", k: "priceGuides" as const },
                      ].map((o) => (
                        <Link key={o.href} href={o.href} prefetch={false} onClick={cerrarCajon} className="ccr-menu-sub-fila">
                          <SubIcon name={o.k} />
                          <span className="min-w-0 flex-1 break-words">{t(o.k)}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
                )}
                {/* El asistente pasó del menú de abajo a este menú (1-oct-2026). En el
                    teléfono también está en la cabecera (web) o en la barra de abajo (app). */}
                {(nativeHeaderShell || conAsistenteEnCabecera) && (
                  <button
                    type="button"
                    onClick={() => { cerrarCajon(); window.dispatchEvent(new Event("contratacr:open-ai")); }}
                    className={mobileDrawerItemClass}
                  >
                    <DrawerIcon><Sparkles /></DrawerIcon>
                    <span className={mobileDrawerTextClass}>{t("assistant")}</span>
                  </button>
                )}
                {user && (
                  <Link href="/mensajes" onClick={cerrarCajon} className={claseCajon("/mensajes")}>
                    <DrawerIcon><Mail /></DrawerIcon>
                    <span className={mobileDrawerTextClass}>{locale === "en" ? "Messages" : "Mensajes"}</span>
                  </Link>
                )}
                {user && drawerManagesBusiness && (
                  <Link href="/dashboard/negocio" prefetch={false} data-drawer-business onClick={cerrarCajon} className={claseCajon("/dashboard/negocio")}>
                    <DrawerIcon><Store /></DrawerIcon>
                    <span className={mobileDrawerTextClass}>{locale === "en" ? "My business" : "Mi negocio"}</span>
                  </Link>
                )}
                {/* El Asistente es lo único que el cajón aporta de nuevo en la
                    app: una ayuda que se abre encima y se cierra, no un destino.
                    Va para todos, con sesión o sin ella. */}

                <MobileAppStoreMenuLink onClick={cerrarCajon} className={mobileDrawerItemClass} />

                <div>
                  <button
                    type="button"
                    onClick={() => setMobileHelpOpen((open) => !open)}
                    className={mobileDrawerItemClass}
                    aria-expanded={mobileHelpOpen}
                  >
                    <DrawerIcon><HelpCircle /></DrawerIcon>
                    <span className="min-w-0 flex-1 whitespace-nowrap">{locale === "en" ? "Help and support" : "Ayuda y soporte"}</span>
                    {/* La misma flecha «›» de las demás filas; abierta, apunta hacia abajo. */}
                    <ChevronRight className={cn("ccr-menu-flecha-ayuda ml-auto h-[22px] w-[22px] shrink-0 transition-transform duration-300", mobileHelpOpen && "rotate-90")} strokeWidth={2.2} />
                  </button>
                  {/* El submenú, al estilo de las filas de arriba: con el mismo icono mejorado,
                      un punto más chico (2026-12-22), y línea fina entre opciones. */}
                  {mobileHelpOpen && (
                    <div className="ccr-menu-sub">
                      {[
                        { href: "/como-funciona", k: "helpHowItWorks" as const, icon: "howItWorks" },
                        { href: "/ayuda", k: "helpFaq" as const, icon: "helpCenter" },
                        // Para quien tiene o puede tener perfil: no para un cliente con sesión.
                        ...(!user || isPro ? [{ href: "/mejorar-mi-perfil", k: "helpProTips" as const, icon: "proTips" }] : []),
                      ].map((o) => (
                        <Link key={o.href} href={o.href} prefetch={false} onClick={cerrarCajon} className="ccr-menu-sub-fila">
                          <SubIcon name={o.icon} />
                          <span className="min-w-0 flex-1 break-words">{t(o.k)}</span>
                        </Link>
                      ))}
                      <SupportLink onNavigate={cerrarCajon} className="ccr-menu-sub-fila">
                        <SubIcon name="support" />
                        <span className="min-w-0 flex-1 break-words">{t("helpContact")}</span>
                      </SupportLink>
                      {/* Lo legal vive aquí, como en Uber o Airbnb (Ayuda/Legal),
                          no suelto al pie del cajón (9-oct-2026). En la web
                          también está en el pie de la portada. */}
                      <Link href="/terminos" prefetch={false} onClick={cerrarCajon} className="ccr-menu-sub-fila">
                        <SubIcon name="terms" />
                        <span className="min-w-0 flex-1 break-words">{locale === "en" ? "Terms of use" : "Términos de uso"}</span>
                      </Link>
                      <Link href="/privacidad" prefetch={false} onClick={cerrarCajon} className="ccr-menu-sub-fila">
                        <SubIcon name="privacy" />
                        <span className="min-w-0 flex-1 break-words">{locale === "en" ? "Privacy policy" : "Política de privacidad"}</span>
                      </Link>
                    </div>
                  )}
                </div>

              </nav>
            </div>
            {/* The foot never scrolls away (owner 2026-12-26): signing in, the networks and «Salir» stay in sight however many options there are. */}
            <div data-menu-pie className="shrink-0 border-t border-[#e5e9ee] bg-white px-6 pb-[max(env(safe-area-inset-bottom),1rem)]">
              {/* Account actions stay together; brand social links finish the drawer. */}
              {/* Como Angi: «Ingresar» con borde y «Crear cuenta» lleno, separados
                  de la lista. shrink-0: el cajón es columna flexible y al abrir
                  «Ayuda y soporte» los botones se encogían. */}
              {!user && (
                <div className="mt-3 grid shrink-0 grid-cols-2 gap-3">
                  <Link href="/registro" prefetch={false} onClick={cerrarCajon} className="order-1 flex h-12 w-full items-center justify-center rounded-full border border-[#d6dde5] bg-white text-[15px] font-bold text-[#162543] transition-colors hover:bg-[#f8fafc]">
                    {t("signUp")}
                  </Link>
                  <Link href={loginHref} prefetch={false} onClick={cerrarCajon} className="order-2 flex h-12 w-full items-center justify-center rounded-full bg-[#009FD9] text-[15px] font-bold text-white transition-colors hover:bg-[#0089bb]">
                    {t("login")}
                  </Link>
                </div>
              )}

              {/* 320 px (2026-12-14): English, the three networks and «Salir» did not fit in one line and the footer scrolled
                  sideways; below 360 px the spacing tightens and the row may wrap instead of overflowing. */}
              <div data-mobile-menu-footer className="mt-1 flex shrink-0 flex-wrap items-center justify-between gap-0.5 bg-white min-[360px]:flex-nowrap min-[360px]:gap-1">
                <div data-mobile-menu-account-actions className="contents">
                <button
                  type="button"
                  onPointerDown={(e) => { e.stopPropagation(); switchLang.precargar(); }}
                  onClick={(e) => {
                    e.stopPropagation();
                    menuTrasIdioma = { alto: altoSobreCabecera, hasta: Date.now() + 4000 };
                    switchLang(alternateLocale);
                  }}
                  className="order-1 inline-flex min-h-11 shrink-0 items-center gap-2 bg-white min-[360px]:pr-1 text-[14px] font-medium text-[#52627a] transition-colors hover:text-[#162543] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009fd9]"
                >
                  <Globe2 className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 break-words">{alternateLanguageLabel}</span>
                </button>
                {user && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileHelpOpen(false);
                      cerrarCajon();
                      void handleSignOut();
                    }}
                    className="order-3 inline-flex min-h-11 shrink-0 items-center gap-2 bg-white min-[360px]:pl-1 text-[14px] font-medium text-[#52627a] transition-colors hover:text-[#162543] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009fd9]"
                  >
                    <LogOut className="h-4 w-4 shrink-0" />
                    <span className="min-w-0 break-words">{locale === "en" ? "Log out" : "Salir"}</span>
                  </button>
                )}
                </div>
                <SocialLinks compact showLabel={false} testId="mobile-menu-social-links" className={cn("order-2 flex items-center bg-white", user ? "justify-center gap-0" : "justify-end gap-1")} />
              </div>
            </div>
          </div>
      </>
    </div>
  );
}
