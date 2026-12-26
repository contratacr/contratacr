import { CandadoDeFondo } from "@/hooks/use-candado-de-fondo";
import { SEARCH_SHEET_ROW, SEARCH_SHEET_LEADING, SEARCH_SHEET_INPUT } from "@/components/search/search-field-layout";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { lockBodyScroll } from "@/lib/body-scroll-lock";
import { useContainedTouchScroll } from "@/hooks/use-contained-touch-scroll";
import { PersistentScrollIndicator } from "@/components/ui/persistent-scroll-indicator";
import { allLocationSuggestions, searchLocations, locationSuggestionKey, locationSuggestionContext } from "@/lib/data/location-search";
import { soltarFoco } from "@/lib/soltar-foco";
import { Check, ChevronDown, ChevronRight, Clock3, MapPin, Search, Wrench, X } from "lucide-react";
import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import { readRecentVisits, type RecentVisit, type RecentVisitSurface } from "@/lib/recent-visits";
import { useToquePropio } from "@/hooks/use-toque-propio";
import { useRouter } from "next/navigation";
import { alTocarEnlaceDeVentana, useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";

const MARKETPLACE_CONTROL_COPY = {
  es: {
    clearSearch: "Limpiar búsqueda",
    recents: "Recientes",
    clearAll: "Borrar búsquedas",
    removeRecent: (value: string) => `Eliminar ${value} de búsquedas recientes`,
    clearService: "Limpiar servicio",
    back: "Volver",
    suggestions: "Sugerencias",
    clear: "Borrar",
    country: "Costa Rica",
    searchInCountry: "Buscar en Costa Rica",
    deleteRecent: "Borrar búsqueda reciente",
    emptyRecents: "Sus búsquedas recientes aparecerán aquí.",
    closeFilter: "Cerrar filtro",
    close: "Cerrar",
    showResults: "Ver resultados",
    clearFilters: "Limpiar filtros",
  },
  en: {
    clearSearch: "Clear search",
    recents: "Recent",
    clearAll: "Clear searches",
    removeRecent: (value: string) => `Remove ${value} from recent searches`,
    clearService: "Clear service",
    back: "Back",
    suggestions: "Suggestions",
    clear: "Clear",
    country: "Costa Rica",
    searchInCountry: "Search in Costa Rica",
    deleteRecent: "Remove recent search",
    emptyRecents: "Your recent searches will appear here.",
    closeFilter: "Close filter",
    close: "Close",
    showResults: "Show results",
    clearFilters: "Clear filters",
  },
} as const;

export function MarketplaceNavbarPortal({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    let frame = 0;
    const findTarget = () => {
      const node = document.getElementById("ccr-marketplace-navbar-slot");
      if (node) {
        setTarget(node);
        return;
      }
      frame = window.requestAnimationFrame(findTarget);
    };
    findTarget();
    return () => window.cancelAnimationFrame(frame);
  }, []);

  if (!target) return null;
  return createPortal(children, target);
}

const MARKETPLACE_RECENTS_KEY = "ccr-marketplace-search-recents";
const MAX_MARKETPLACE_RECENTS = 8;

function normalizeRecent(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

function isUsefulPrimarySuggestion(value: string) {
  const letters = value.match(/\p{L}/gu)?.length ?? 0;
  return letters >= 3;
}

function readRecentSearches(storageKey: string) {
  if (typeof window === "undefined") return [] as string[];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(storageKey) || "[]");
    if (!Array.isArray(parsed)) return [] as string[];
    return parsed
      .map((item) => (typeof item === "string" ? normalizeRecent(item) : ""))
      .filter((item) => item && isUsefulPrimarySuggestion(item))
      .slice(0, MAX_MARKETPLACE_RECENTS);
  } catch {
    return [] as string[];
  }
}

type MarketplaceSecondarySearch = {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  suggestions?: string[];
  ariaLabel?: string;
  icon?: "service" | "location";
  clearLabel?: string;
};

export function MarketplaceSearch({
  value,
  onChange,
  placeholder,
  suggestions = [],
  onSubmit,
  secondary,
  recentStorageKey = MARKETPLACE_RECENTS_KEY,
  visitSurface,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  suggestions?: string[];
  onSubmit?: () => void;
  secondary?: MarketplaceSecondarySearch;
  recentStorageKey?: string;
  // Lo último que se abrió en esta sección, con su foto.
  visitSurface?: RecentVisitSurface;
}) {
  const locale = useLocale() === "en" ? "en" : "es";
  const copy = MARKETPLACE_CONTROL_COPY[locale];
  const desktopPlaceholder = placeholder;
  const SecondaryIcon = secondary?.icon === "location" ? MapPin : Wrench;
  const secondaryClearLabel = secondary?.clearLabel ?? copy.clearService;
  const [open, setOpen] = useState(false);
  // Con la hoja abierta la página de atrás NO se mueve: en Safari, con el
  // teclado abierto, arrastrar movía la página de fondo y no la lista.
  useEffect(() => (open ? lockBodyScroll() : undefined), [open]);
  // Solo la lista se desplaza, y solo si tiene de qué: sin recientes, el dedo
  // movía la vista de Safari y la hoja temblaba persiguiéndola.
  const listaHojaRef = useRef<HTMLDivElement | null>(null);
  useContainedTouchScroll(listaHojaRef, open);
  const [desktopField, setDesktopField] = useState<"primary" | "secondary" | null>(null);
  const [mobileField, setMobileField] = useState<"primary" | "secondary">("primary");
  const [recents, setRecents] = useState<string[]>([]);
  const [visitas, setVisitas] = useState<RecentVisit[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const fullInputRef = useRef<HTMLInputElement>(null);
  const fullSecondaryInputRef = useRef<HTMLInputElement>(null);
  const desktopSecondaryInputRef = useRef<HTMLInputElement>(null);
  const cleanValue = value.trim().toLocaleLowerCase("es-CR");
  const uniqueSuggestions = useMemo(() => {
    const seen = new Set<string>();
    return suggestions.map(normalizeRecent).filter((suggestion) => {
      if (!suggestion || !isUsefulPrimarySuggestion(suggestion)) return false;
      const key = suggestion.toLocaleLowerCase("es-CR");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [suggestions]);
  const visibleSuggestions = useMemo(
    () => uniqueSuggestions
      .filter((suggestion) => cleanValue && suggestion.toLocaleLowerCase("es-CR").includes(cleanValue))
      .slice(0, 8),
    [cleanValue, uniqueSuggestions],
  );
  const exactSuggestion = uniqueSuggestions.some((suggestion) => suggestion.toLocaleLowerCase("es-CR") === cleanValue);
  const secondaryNeedle = secondary?.value.trim().toLocaleLowerCase("es-CR") ?? "";
  const uniqueSecondarySuggestions = useMemo(() => {
    const seen = new Set<string>();
    return (secondary?.suggestions ?? []).map(normalizeRecent).filter((suggestion) => {
      if (!suggestion) return false;
      const key = suggestion.toLocaleLowerCase("es-CR");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [secondary?.suggestions]);
  // Los lugares se ofrecen APENAS se toca el campo, sin tener que escribir
  // nada. Y son los lugares que DE VERDAD hay en el tablero, no las siete
  // provincias del país: en una lista de quince empleos, ofrecer una provincia
  // sin ninguno es mandar a la persona a un vacío. Como salen los que existen,
  // la lista mide lo que mida el tablero —hoy dos o tres— y no se estira hacia
  // abajo; el tope de seis es por si algún día crece.
  //
  //
  // 3-oct-2026 (Isaac): la UBICACIÓN se sugiere IGUAL que en /profesionales:
  // vacío → las siete provincias; al escribir → provincias, cantones y barrios
  // del país (searchLocations), con su provincia debajo y sin truncar la lista. Un
  // barrio filtra por su cantón, que es como vienen las publicaciones.
  const esUbicacion = secondary?.icon === "location";
  const lugares = useMemo(() => {
    if (!esUbicacion) return [] as { key: string; valor: string; etiqueta: string; sub: string }[];
    const encontrados = secondaryNeedle ? searchLocations(secondaryNeedle) : allLocationSuggestions().filter((l) => l.type === "province");
    return encontrados.map((l) => {
      const canton = l.type === "canton" ? allLocationSuggestions().find((c) => c.type === "canton" && c.id === l.id) : null;
      return {
        key: locationSuggestionKey(l),
        valor: canton?.label ?? l.label,
        etiqueta: l.label,
        sub: locationSuggestionContext(l),
      };
    });
  }, [esUbicacion, secondaryNeedle]);
  const visibleSecondarySuggestions = useMemo(() => {
    if (esUbicacion) return lugares.map((l) => l.key);
    return uniqueSecondarySuggestions
      .filter((suggestion) => !secondaryNeedle || suggestion.toLocaleLowerCase("es-CR").includes(secondaryNeedle))
      .slice(0, 6);
  }, [esUbicacion, lugares, secondaryNeedle, uniqueSecondarySuggestions]);
  const lugarPorClave = useMemo(() => new Map(lugares.map((l) => [l.key, l])), [lugares]);

  useEffect(() => {
    setRecents(readRecentSearches(recentStorageKey));
  }, [recentStorageKey]);

  useEffect(() => {
    if (!desktopField) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setDesktopField(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [desktopField]);

  useEffect(() => {
    if (!open) return;
    setRecents(readRecentSearches(recentStorageKey));
    if (visitSurface) setVisitas(readRecentVisits(visitSurface));
  }, [open, recentStorageKey]);

  // Mount and focus within the opening gesture. A timeout plus blurring the
  // header field briefly dismissed the mobile keyboard before it reopened.
  useLayoutEffect(() => {
    if (open) fullInputRef.current?.focus({ preventScroll: true });
  }, [open]);

  function writeRecents(next: string[]) {
    const cleaned = next.map(normalizeRecent).filter(Boolean).slice(0, MAX_MARKETPLACE_RECENTS);
    setRecents(cleaned);
    if (typeof window !== "undefined") window.localStorage.setItem(recentStorageKey, JSON.stringify(cleaned));
  }

  function saveRecent(rawValue = value) {
    const nextValue = normalizeRecent(rawValue);
    if (!nextValue) return;
    writeRecents([nextValue, ...recents.filter((item) => item.toLocaleLowerCase("es-CR") !== nextValue.toLocaleLowerCase("es-CR"))]);
  }

  function removeRecent(item: string) {
    writeRecents(recents.filter((recent) => recent.toLocaleLowerCase("es-CR") !== item.toLocaleLowerCase("es-CR")));
  }

  function clearRecents() {
    writeRecents([]);
  }

  function openMobileSearch() {
    if (window.innerWidth < 1024) {
      setMobileField("primary");
      setOpen(true);
    }
  }

  function closeMobileSearch(recentValue = value) {
    // Los resultados filtran EN VIVO: si la hoja se cierra con algo escrito,
    // esa búsqueda ya ocurrió y merece quedar en recientes. Antes solo se
    // guardaba al pulsar Intro con ambos campos llenos — casi nunca.
    if (recentValue.trim()) saveRecent(recentValue);
    soltarFoco();
    setOpen(false);
    inputRef.current?.blur();
  }

  function chooseSearch(nextValue: string) {
    const normalized = normalizeRecent(nextValue);
    if (!normalized) return;
    onChange(normalized);
    saveRecent(normalized);
    // Completing the first field hands the focus to the second; only when both
    // are answered does the sheet close (the results are already filtering).
    if (secondary && !secondary.value.trim()) {
      setMobileField("secondary");
      fullSecondaryInputRef.current?.focus({ preventScroll: true });
      return;
    }
    closeMobileSearch(normalized);
  }

  // The browser's back and the phone's gesture close the sheet, like its arrow, instead of leaving the section. Searching
  // rewrites the address while it is open: closing keeps the new one (`sigueDireccion`).
  useCerrarConAtras(open, () => closeMobileSearch(), { sigueDireccion: true });

  // Enter always shows the results for the current fields, including empty ones.
  const pistaPrincipal = "search";
  const pistaSecundaria = "search";

  function introDesdePrincipal() {
    setDesktopField(null);
    closeMobileSearch();
    submitSearch();
  }

  function introDesdeSecundario() {
    setDesktopField(null);
    closeMobileSearch();
    submitSearch();
  }

  function submitSearch() {
    saveRecent();
    onSubmit?.();
  }

  function choosePrimarySuggestion(suggestion: string) {
    onChange(suggestion);
    saveRecent(suggestion);
    if (secondary && !secondary.value.trim()) {
      setDesktopField("secondary");
      window.setTimeout(() => desktopSecondaryInputRef.current?.focus(), 60);
      return;
    }
    setDesktopField(null);
  }

  function chooseSecondarySuggestion(suggestion: string) {
    secondary?.onChange(suggestion);
    setDesktopField(null);
    if (!value.trim()) {
      if (open) { setMobileField("primary"); fullInputRef.current?.focus({ preventScroll: true }); }
      else { setDesktopField("primary"); inputRef.current?.focus({ preventScroll: true }); }
      return;
    }
    // Both fields answered: live-filtered results can be shown immediately.
    if (open) closeMobileSearch();
  }

  return (
    <div ref={rootRef} className="relative min-w-0 flex-1">
      <div className="ccr-section-search flex h-11 w-full items-center gap-3 lg:gap-2 min-[1360px]:gap-3 rounded-[10px] border border-[#e5e7eb] bg-white px-4 transition-colors focus-within:ring-2 focus-within:ring-[#009FD9]/20">
        <Search className="h-5 w-5 shrink-0 text-[#162543]" />
        <div className="relative min-w-0 flex-[1.85]">
          <input
            ref={inputRef}
            value={value}
            onChange={(event) => { onChange(event.target.value); setDesktopField("primary"); }}
            onFocus={() => { openMobileSearch(); if (window.innerWidth >= 1024) setDesktopField("primary"); }}
            onClick={openMobileSearch}
            placeholder={desktopPlaceholder}
            enterKeyHint={pistaPrincipal}
            onKeyDown={(event) => {
              if (!event.nativeEvent.isComposing && event.key === "Enter") { event.preventDefault(); introDesdePrincipal(); }
            }}
            className={`h-11 w-full min-w-0 bg-transparent text-[15px] font-semibold text-[#162543] outline-none placeholder:text-[#8f9aaa] lg:text-base lg:font-normal lg:text-gray-700 lg:placeholder:text-gray-400 ${value ? "pr-9" : ""}`} /* room for the X only when there is one: «¿Qué promoción busca?» was cut at 360 */
          />
          {value && <button type="button" onClick={() => onChange("")} aria-label={copy.clearSearch} className="absolute right-0 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-[#8b96a5] hover:bg-[#edf3f7]"><X className="h-4 w-4" /></button>}
          {desktopField === "primary" && ((cleanValue && visibleSuggestions.length > 0) || (!cleanValue && recents.length > 0)) && (
            <div className="absolute -left-10 right-0 top-[calc(100%+8px)] z-50 hidden overflow-hidden rounded-xl border border-[#d7e1ea] bg-white py-1 shadow-[0_16px_38px_-24px_rgba(15,23,42,0.8)] lg:block">
              {!cleanValue && (
                <div className="flex items-center justify-between gap-3 border-b border-[#e5e7eb] px-4 py-2">
                  <span className="text-xs font-extrabold uppercase text-[#68778d]">{copy.recents}</span>
                  <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={clearRecents} className="text-xs font-bold text-[#009fd9] hover:text-[#0082b3]">{copy.clearAll}</button>
                </div>
              )}
              {cleanValue
                ? visibleSuggestions.map((suggestion) => <button key={suggestion} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => choosePrimarySuggestion(suggestion)} className="block w-full px-4 py-2.5 text-left text-sm font-semibold text-[#162543] transition hover:bg-[#f1f9fc] focus:bg-[#f1f9fc] focus:outline-none">{suggestion}</button>)
                : recents.map((recent) => (
                  <div key={recent} className="group flex items-center gap-2 px-2 hover:bg-[#f1f9fc]">
                    <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => choosePrimarySuggestion(recent)} className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2.5 text-left text-sm font-semibold text-[#162543] focus:outline-none">
                      <Clock3 className="h-4 w-4 shrink-0 text-[#7b8ba1]" />
                      <span className="break-words">{recent}</span>
                    </button>
                    <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => removeRecent(recent)} aria-label={copy.removeRecent(recent)} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#94a3b8] hover:bg-[#e3edf4] hover:text-[#162543]">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>
        {secondary && (
          <>
            <span aria-hidden="true" className="hidden h-6 w-px shrink-0 bg-[#dfe5eb] lg:block" />
            {/* 120 px es lo justo para «Ubicación» con su ícono. Con 140/180
                fijos, cuando el navbar se angostaba el que cedía TODO era el
                campo del servicio, que quedaba en «¿C» —y justo a 1280 px, al
                volver «Sobre ContrataCR», el mínimo saltaba a 180 y lo
                apretaba otra vez—. */}
            <div style={{ minWidth: 120 }} className="relative hidden flex-1 lg:block">
              <SecondaryIcon className="pointer-events-none absolute left-0 top-1/2 h-5 w-5 -translate-y-1/2 text-[#162543]" aria-hidden="true" />
              <input ref={desktopSecondaryInputRef} value={secondary.value} onChange={(event) => { secondary.onChange(event.target.value); setDesktopField("secondary"); }} onFocus={() => setDesktopField("secondary")} placeholder={secondary.placeholder} aria-label={secondary.ariaLabel ?? secondary.placeholder} className={`h-10 w-full bg-transparent pl-8 text-base font-normal text-gray-700 outline-none placeholder:text-gray-400 ${secondary.value ? "pr-8" : "pr-1"}`} />
              {secondary.value && <button type="button" onClick={() => secondary.onChange("")} aria-label={secondaryClearLabel} className="absolute right-0 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-[#8b96a5] hover:bg-[#edf3f7]"><X className="h-4 w-4" /></button>}
            {desktopField === "secondary" && visibleSecondarySuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-xl border border-[#d7e1ea] bg-white py-1 shadow-[0_16px_38px_-24px_rgba(15,23,42,0.8)]">
                {visibleSecondarySuggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => chooseSecondarySuggestion(lugarPorClave.get(suggestion)?.valor ?? suggestion)}
                    className="block w-full px-3 py-2.5 text-left text-sm font-semibold text-[#162543] transition hover:bg-[#f1f9fc] focus:bg-[#f1f9fc] focus:outline-none"
                  >
                    {lugarPorClave.get(suggestion)?.etiqueta ?? suggestion}
                    {lugarPorClave.get(suggestion)?.sub && <span className="block text-xs font-normal text-[#6b7280]">{lugarPorClave.get(suggestion)?.sub}</span>}
                  </button>
                ))}
              </div>
            )}
            </div>
          </>
        )}
      </div>
      {open && (
        <div onMouseDown={(event) => {
          if (event.target instanceof Element && event.target.closest("button")) event.preventDefault();
        }} className="ccr-hoja-buscador ccr-tope-seguro fixed inset-0 z-[1300] flex flex-col bg-white text-[#162543] lg:hidden">
          <CandadoDeFondo media="(max-width: 1023px)" />
          <div className="shrink-0 space-y-3 px-4 py-4">
            <div className={SEARCH_SHEET_ROW}>
              <button type="button" onClick={() => closeMobileSearch()} data-native-back="marketplace-search" aria-label={copy.back} className={SEARCH_SHEET_LEADING}>
                <ChevronRight className="h-6 w-6 rotate-180" />
              </button>
              <input
                ref={fullInputRef}
                value={value}
                onChange={(event) => { onChange(event.target.value); setMobileField("primary"); }}
                onFocus={() => setMobileField("primary")}
                onKeyDown={(event) => {
                  if (!event.nativeEvent.isComposing && event.key === "Enter") { event.preventDefault(); introDesdePrincipal(); }
                }}
                placeholder={placeholder}
                enterKeyHint={pistaPrincipal}
                className={SEARCH_SHEET_INPUT}
              />
            </div>
            {/* EL MISMO DIBUJO QUE EL CAMPO DE ARRIBA. Este llevaba 16 px de
                radio, otro gris de borde y una sombra, mientras el de servicio
                va con 10 px, #e5e7eb y sin sombra: uno encima del otro se leían
                como piezas de dos pantallas distintas. */}
            {secondary && (
              <label className={SEARCH_SHEET_ROW}>
                <span className={SEARCH_SHEET_LEADING} aria-hidden="true">
                  <SecondaryIcon className="h-6 w-6" />
                </span>
                <input
                  ref={fullSecondaryInputRef}
                  value={secondary.value}
                  onChange={(event) => { secondary.onChange(event.target.value); setMobileField("secondary"); }}
                  onFocus={() => setMobileField("secondary")}
                  onKeyDown={(event) => { if (!event.nativeEvent.isComposing && event.key === "Enter") { event.preventDefault(); introDesdeSecundario(); } }}
                  enterKeyHint={pistaSecundaria}
                  placeholder={secondary.placeholder}
                  aria-label={secondary.ariaLabel ?? secondary.placeholder}
                  className={SEARCH_SHEET_INPUT}
                />
                {secondary.value && (
                  <button type="button" onClick={() => secondary.onChange("")} aria-label={secondaryClearLabel} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#edf3f7] text-[#64748b]">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </label>
            )}
          </div>
          {/* La lista se desplaza POR DENTRO: antes la hoja no tenía nada que
              se desplazara y con el teclado abierto lo de abajo era inalcanzable. */}
          <div className="relative min-h-0 flex-1">
          <div ref={listaHojaRef} className="ccr-search-suggestions-scroll h-full overflow-y-auto overscroll-contain px-6 py-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-base font-extrabold">{mobileField === "secondary" || cleanValue ? copy.suggestions : copy.recents}</h2>
              {mobileField === "primary" && !cleanValue && recents.length > 0 && (
                <button type="button" onClick={clearRecents} className="rounded-full px-2 py-1 text-sm font-bold text-[#009FD9]">
                  {copy.clear}
                </button>
              )}
            </div>
            <div className="space-y-1">
              {mobileField === "secondary" ? (
                visibleSecondarySuggestions.map((suggestion) => (
                  // Un lugar se marca con un pin, no con una lupa: es el mismo
                  // icono que usa /buscar para lo mismo.
                  <button key={suggestion} type="button" onClick={() => chooseSecondarySuggestion(lugarPorClave.get(suggestion)?.valor ?? suggestion)} className="flex min-h-14 w-full items-center gap-4 rounded-xl px-1 text-left transition hover:bg-[#f4f8fb]">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#f4f8fb] text-[#162543]"><SecondaryIcon className="h-5 w-5" /></span>
                    <span className="min-w-0">
                      <span className="block break-words text-base font-bold">{lugarPorClave.get(suggestion)?.etiqueta ?? suggestion}</span>
                      {lugarPorClave.get(suggestion)?.sub && <span className="block break-words text-[12px] font-semibold text-[#6b7280]">{lugarPorClave.get(suggestion)?.sub}</span>}
                    </span>
                  </button>
                ))
              ) : cleanValue ? (
                <>
                  {visibleSuggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => chooseSearch(suggestion)}
                      className="flex min-h-14 w-full items-center gap-4 rounded-xl px-1 text-left transition hover:bg-[#f4f8fb]"
                    >
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#f4f8fb] text-[#162543]">
                        <Search className="h-5 w-5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block break-words text-base font-bold">{lugarPorClave.get(suggestion)?.etiqueta ?? suggestion}</span>
                        <span className="block text-sm font-semibold text-[#7a8798]">{copy.country}</span>
                      </span>
                    </button>
                  ))}
                  {value.trim() && !exactSuggestion && (
                    <button type="button" onClick={() => chooseSearch(value)} className="flex min-h-14 w-full items-center gap-4 rounded-xl px-1 text-left transition hover:bg-[#f4f8fb]">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#f4f8fb] text-[#162543]">
                        <Search className="h-5 w-5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block break-words text-base font-bold">{value}</span>
                        <span className="block text-sm font-semibold text-[#7a8798]">{copy.searchInCountry}</span>
                      </span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  {/* Un solo apartado: «Recientes». Debajo iba un segundo
                      rótulo, «Vistos recientemente», que decía lo mismo con
                      otras palabras y partía la lista en dos. Lo que se abrió y
                      lo que se buscó ya se distinguen solos —uno trae foto y
                      nombre, el otro un reloj—, así que no hacía falta
                      anunciarlo. */}
                  {visitas.length > 0 && (
                    <div className="mb-1">
                      {visitas.map((visita) => (
                        <Link
                          key={visita.id}
                          href={visita.href}
                          onClick={(evento) => alTocarEnlaceDeVentana(() => closeMobileSearch(), (href) => router.push(href))(evento)}
                          className="flex min-h-14 w-full items-center gap-4 rounded-xl px-1 text-left transition hover:bg-[#f4f8fb]"
                        >
                          <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-[#eef5f9] text-[13px] font-extrabold text-[#0d5c86]">
                            {visita.imagen ? (
                              // eslint-disable-next-line @next/next/no-img-element -- miniatura fija; el optimizador no actúa en Cloudflare
                              <img src={visita.imagen} alt="" className="h-full w-full object-cover" />
                            ) : (
                              visita.iniciales ?? visita.titulo.slice(0, 2).toUpperCase()
                            )}
                          </span>
                          <span className="min-w-0">
                            <span className="block break-words text-base font-bold">{visita.titulo}</span>
                            {visita.subtitulo && (
                              <span className="block break-words text-sm font-semibold text-[#7a8798]">{visita.subtitulo}</span>
                            )}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                  {recents.map((recent) => (
                    <div key={recent} className="group flex min-h-14 w-full items-center gap-2 rounded-xl px-1 transition hover:bg-[#f4f8fb]">
                      <button type="button" onClick={() => chooseSearch(recent)} className="flex min-w-0 flex-1 items-center gap-4 text-left">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#f4f8fb] text-[#162543]">
                          <Clock3 className="h-5 w-5" />
                        </span>
                        <span className="min-w-0">
                          <span className="block break-words text-base font-bold">{recent}</span>
                          <span className="block text-sm font-semibold text-[#7a8798]">{copy.country}</span>
                        </span>
                      </button>
                      <button type="button" onClick={() => removeRecent(recent)} aria-label={copy.deleteRecent} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#94a3b8] hover:bg-[#e8f0f6] hover:text-[#162543]">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                  {/* El aviso de vacío solo cuando NO hay nada: con una ficha
                      recién vista arriba, decir «tus búsquedas recientes
                      aparecerán aquí» contradecía lo que se estaba viendo. */}
                  {recents.length === 0 && visitas.length === 0 && (
                    <div className="rounded-2xl border border-[#e5e7eb] bg-white px-4 py-5 text-sm font-semibold text-[#6b778a]">
                      {copy.emptyRecents}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
          <PersistentScrollIndicator scrollRef={listaHojaRef} />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * UNA FILA DE FILTROS SIN SALIDA NO ES UNA FILA DE FILTROS. Con cuatro chips
 * puestos, volver a «todos» obligaba a abrir los cuatro y desmarcarlos uno por
 * uno; en el teléfono, además, los de la derecha ni se ven. Este chip aparece
 * SOLO cuando hay algo puesto —así no ocupa lugar en la fila vacía— y devuelve
 * todos los filtros a su valor inicial de un toque. No toca la búsqueda: lo que
 * se escribió en el buscador y la ubicación se quedan donde estaban, que es lo
 * que hacen LinkedIn e Indeed.
 */
/**
 * «LIMPIAR FILTROS» VA EN LA LÍNEA DEL CONTEO, como enlace de texto, no como
 * pastilla entre las pastillas. Entre los filtros competía con ellos —parecía
 * un filtro más— y en el teléfono se cortaba contra el filo del carril. Es lo
 * que hacen Airbnb, Booking e Idealista: el conteo dice cuántos quedaron y, al
 * lado, la salida para volver a verlos todos. Aparece solo cuando hay algo que
 * limpiar, y sin conteo propio: las pastillas ya muestran cuáles están puestas.
 */
export function MarketplaceClearFilters({ activos, onClear, conSeparador = false }: { activos: number; onClear: () => void; conSeparador?: boolean }) {
  const copy = MARKETPLACE_CONTROL_COPY[useLocale() === "en" ? "en" : "es"];
  if (activos < 1) return null;
  return (
    <>
      {conSeparador && <span aria-hidden="true"> · </span>}
      <button type="button" onClick={onClear} className="inline font-semibold text-[#007fae] hover:underline">
        {copy.clearFilters}
      </button>
    </>
  );
}

export function MarketplaceFilterChip({ label, value, options, onChange }: { label: string; value: string; options: Array<[string, string]>; onChange: (value: string) => void }) {
  const locale = useLocale() === "en" ? "en" : "es";
  const copy = MARKETPLACE_CONTROL_COPY[locale];
  const [open, setOpen] = useState(false);
  const { onPointerDown, alTocar } = useToquePropio();
  const [pending, setPending] = useState(value);
  const rootRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const selectedLabel = options.find(([item]) => item === value)?.[1] ?? label;
  const active = value !== options[0]?.[0];
  // Back closes the open filter instead of leaving the section; applying it rewrites the address, which stays.
  useCerrarConAtras(open, () => setOpen(false), { sigueDireccion: true });

  useEffect(() => {
    if (!open) return;
    setPending(value);
    const close = (event: PointerEvent) => {
      if (window.innerWidth >= 1024 && !rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open, value]);

  const sheetBody = (
    <>
      <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#c7d2dc] lg:hidden" />
      <div className="flex min-h-12 items-center justify-between border-b border-[#e5e7eb] lg:min-h-10">
        <h2 className="text-lg font-bold lg:text-base">{label}</h2>
        {/* La equis va sobre el MISMO eje que los círculos de la lista. Su área
            de toque mide 40 px y la del círculo 24, así que centrada dejaba la
            equis 8 px a la izquierda de la columna de marcas y la cabecera se
            veía desalineada. El `-mr-2` corre la caja, no el tamaño: se sigue
            tocando igual de fácil. */}
        <button type="button" onClick={() => setOpen(false)} data-native-back="marketplace-filter" aria-label={copy.close} className="-mr-2 grid h-10 w-10 place-items-center"><X className="h-5 w-5" /></button>
      </div>
      <div className="py-2">
        {options.map(([itemValue, itemLabel]) => (
          <button key={itemValue} type="button" onClick={() => setPending(itemValue)} className="flex min-h-12 w-full items-center justify-between gap-4 text-left text-sm font-semibold">
            <span>{itemLabel}</span>
            <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border ${pending === itemValue ? "border-[#009fd9] bg-[#009fd9] text-white" : "border-[#b9c5d1]"}`}>
              {pending === itemValue && <Check className="h-4 w-4" />}
            </span>
          </button>
        ))}
      </div>
      <button type="button" onClick={() => { onChange(pending); setOpen(false); }} className="h-12 w-full rounded-full bg-[#009fd9] text-sm font-bold text-white hover:bg-[#008fc3]">{copy.showResults}</button>
    </>
  );

  return (
    <div ref={rootRef} className={`relative shrink-0 ${open ? "z-[140]" : "z-[1]"}`}>
      <button
        type="button"
        // Solo si el dedo empezó aquí (ver useToquePropio): al tocar el campo de
        // búsqueda, el teclado movía la página y el filtro que quedaba bajo el
        // dedo se abría solo.
        onPointerDown={onPointerDown}
        onClick={alTocar(() => setOpen(true))}
        title={active ? selectedLabel : label}
        className={`inline-flex h-9 max-w-[calc(100vw-2rem)] items-center gap-1 rounded-full border px-2.5 text-[13px] font-bold sm:gap-1.5 sm:px-3.5 lg:max-w-[18rem] ${active ? "border-[#009fd9] bg-[#eaf7fc] text-[#007fae]" : "border-[#cbd7e2] bg-white text-[#24344d]"}`}
      >
        <span className="break-words">{active ? selectedLabel : label}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0" />
      </button>
      {open && (
        <>
          {/* Desktop: panel anclado al chip, como siempre. */}
          <div className="absolute left-0 top-[calc(100%+8px)] z-[120] hidden w-80 rounded-xl border border-[#e5e7eb] bg-white p-4 shadow-2xl lg:block">
            {sheetBody}
          </div>
          {/* Móvil: portal a <body> — el sticky (isolation) encerraba el sheet en
              su stacking context y las cards pintaban encima. */}
          {mounted && createPortal(
            <div className="lg:hidden">
              <CandadoDeFondo media="(max-width: 1023px)" />
              <button type="button" aria-label={copy.closeFilter} onClick={() => setOpen(false)} className="fixed inset-0 z-[1190] bg-[#0f172a]/35" />
              <div className="fixed inset-x-0 bottom-0 z-[1200] rounded-t-2xl bg-white px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-3 shadow-2xl">
                {sheetBody}
              </div>
            </div>,
            document.body,
          )}
        </>
      )}
    </div>
  );
}
