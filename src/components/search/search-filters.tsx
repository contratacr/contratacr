"use client";
import { withPendingResults } from "@/lib/search/results-pending";
import { CABECERA_TITULO } from "@/components/layout/cabecera";
import { resolveSearchSort } from "@/lib/search/sort";

import { useRouter, usePathname } from "@/i18n/navigation";
import { Carril } from "@/components/ui/carril";
import { FiltersButton, FiltersSidebar, OptionContent, SheetGroup, sheetOption } from "@/components/directory/result-chips";
import { useToquePropio } from "@/hooks/use-toque-propio";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Search, X, Loader2, MapPin, ChevronDown, Check, SlidersHorizontal } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { matchProvinceCanton, PROVINCES } from "@/lib/data/cr-geography";
import { AnchoredDropdown } from "@/components/ui/anchored-dropdown";
import { useSiteFeatures } from "@/components/site-features";
import { treeGroupLabel } from "@/lib/directory/group-tree";
import { getCategoryGroupLabel, getCategoryLabel, isHealthCategory, searchCategories, supportsVideoConsultCategory } from "@/lib/data/categories";
import { resolveLocation, searchLocations, locationSuggestionKey, locationSuggestionContext, type LocationSuggestion } from "@/lib/data/location-search";
import { INSURERS } from "@/lib/data/insurers";
import { LANGUAGES, languageLabel } from "@/lib/data/languages";
import { createClient } from "@/lib/supabase/client";
import { loadGoogleMaps } from "@/lib/maps/loader";
import { useCustomCategories } from "@/lib/data/use-custom-categories";
import { useDatoDeSesion } from "@/lib/use-dato-de-sesion";

async function cargarAseguradorasAprobadas(): Promise<{ id: string; label: string }[]> {
  const { data, error } = await createClient().from("insurers").select("id, label").eq("approved", true);
  if (error) throw error;
  return ((data ?? []) as { id: string; label: string }[]).map((d) => ({ id: d.id, label: d.label }));
}

async function cargarOpcionesDeBusqueda(): Promise<{ languages: string[]; insurers: string[] }> {
  const r = await fetch("/api/buscar/opciones");
  const d = r.ok ? await r.json() : null;
  if (!d || !Array.isArray(d.languages) || !Array.isArray(d.insurers)) throw new Error("buscar-opciones");
  return { languages: d.languages, insurers: d.insurers };
}
import { cn } from "@/lib/utils";
import { rutaDeBusqueda } from "@/lib/buscar-url";
import { useParametrosDeBusqueda } from "@/hooks/use-parametros-de-busqueda";

// Filter Select triggers stay on the ContrataCR blue system for focus/hover so
// the fields read the same whether a service filter is active or not.
const FILTER_TRIGGER = "text-sm";
// Open menu = EXACTLY the trigger's width, flush-aligned (left+right edges line up with
// the field) - like the "Servicio" autocomplete. By default Radix popper content sizes to
// its OPTIONS (with a min-w), so a short list (e.g. Aseguradora) opens narrower than its
// full-width trigger and misaligns. `--radix-select-trigger-width` is the trigger's width
// (exposed on popper content); `min-w-0` drops the shared `min-w-[8rem]` so the match is
// exact even for a narrow trigger. Filters only - the shared Select is untouched.
const FILTER_CONTENT = "min-w-0 w-[var(--radix-select-trigger-width)]";
// Sentinel for the in-dropdown "Cualquier aseguradora" reset item (Radix Select forbids
// an empty-string value, so we map this back to "" = no insurer filter).
const ANY_LANGUAGE = "__any_language__";
const GMAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";
const SORT_OPTIONS = ["rating", "cercania", "experience"] as const;
const parseMultiParam = (value?: string | null) =>
  Array.from(new Set((value ?? "").split(",").map((item) => item.trim()).filter(Boolean)));
const serializeMultiParam = (values: string[]) => values.join(",");
const toggleMultiValue = (values: string[], value: string) =>
  values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
type SearchModality = "in_person" | "video";
const isSearchModality = (value: string): value is SearchModality =>
  value === "in_person" || value === "video";

type AddressSuggestion = {
  type: "address";
  placeId: string;
  label: string;
  sublabel?: string;
};

type LocationOption = LocationSuggestion | AddressSuggestion;

type FilterSheetOption = {
  value: string;
  label: string;
};

function ViewportPortal({ children }: { children: ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(children, document.body);
}

function FilterSheet({
  open,
  title,
  value,
  options,
  onClose,
  onSelect,
  ancla,
}: {
  open: boolean;
  title: string;
  value: string;
  options: FilterSheetOption[];
  onClose: () => void;
  onSelect: (value: string) => void;
  /** Caja del filtro que abrió: en computadora el panel cuelga de él. */
  ancla?: DOMRect | null;
}) {
  const tControl = useTranslations("uiControls");
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose, open]);

  if (!open) return null;

  return (
    <ViewportPortal>
    <div className={cn("fixed inset-0 z-[220] flex items-end justify-center", ancla ? "lg:block" : "lg:items-center lg:p-6")} role="presentation">
      <button type="button" aria-label={tControl("close")} className={cn("absolute inset-0 bg-[#071426]/55", ancla && "ccr-filtro-anclado-velo")} onClick={onClose} />
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={ancla ? ({ "--ccr-anc-x": `${Math.round(Math.min(ancla.left, (typeof window === "undefined" ? 1440 : window.innerWidth) - 368))}px`, "--ccr-anc-y": `${Math.round(ancla.bottom + 8)}px` } as React.CSSProperties) : undefined}
        className={cn("relative z-10 w-full max-w-xl overflow-hidden rounded-t-[22px] bg-white shadow-2xl lg:rounded-[18px]", ancla && "ccr-filtro-anclado")}
      >
        <div className="flex items-center justify-between border-b border-[#eef2f6] px-5 py-4">
          <h2 className={CABECERA_TITULO}>{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={tControl("close")}
            className="inline-flex h-9 w-9 items-center justify-center text-[#162543]"
          >
            <X className="h-6 w-6" />
          </button>
        </div>
        <div className="px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-1">
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => onSelect(option.value)}
                className="flex min-h-[58px] w-full items-center justify-between gap-4 border-b border-[#eef2f6] py-3 text-left last:border-b-0"
              >
                <span className={cn("text-[16px] font-semibold", selected ? "text-[#008fbe]" : "text-[#162543]")}>{option.label}</span>
                <span className={cn(
                  "grid h-6 w-6 shrink-0 place-items-center rounded-full border-2",
                  selected ? "border-[#009FD9] bg-[#009FD9]" : "border-[#d7e1ea] bg-white",
                )}>
                  {selected && <Check className="h-4 w-4 stroke-[3] text-white" />}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
    </ViewportPortal>
  );
}

function MultiFilterSheet({
  open,
  title,
  values,
  options,
  onClose,
  onApply,
  ancla,
}: {
  open: boolean;
  title: string;
  values: string[];
  options: FilterSheetOption[];
  onClose: () => void;
  onApply: (values: string[]) => void;
  /** Caja del filtro que abrió: en computadora el panel cuelga de él. */
  ancla?: DOMRect | null;
}) {
  if (!open) return null;

  return (
    <MultiFilterSheetContent
      title={title}
      values={values}
      options={options}
      onClose={onClose}
      onApply={onApply}
      ancla={ancla}
    />
  );
}

function MultiFilterSheetContent({
  title,
  values,
  options,
  onClose,
  onApply,
  ancla,
}: Omit<React.ComponentProps<typeof MultiFilterSheet>, "open">) {
  const t = useTranslations("search");
  const tControl = useTranslations("uiControls");
  const [draftValues, setDraftValues] = useState(values);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  return (
    <ViewportPortal>
    <div className={cn("fixed inset-0 z-[220] flex items-end justify-center", ancla ? "lg:block" : "lg:items-center lg:p-6")} role="presentation">
      <button type="button" aria-label={tControl("close")} className={cn("absolute inset-0 bg-[#071426]/55", ancla && "ccr-filtro-anclado-velo")} onClick={onClose} />
      <section role="dialog" aria-modal="true" aria-label={title} style={ancla ? ({ "--ccr-anc-x": `${Math.round(Math.min(ancla.left, (typeof window === "undefined" ? 1440 : window.innerWidth) - 368))}px`, "--ccr-anc-y": `${Math.round(ancla.bottom + 8)}px` } as React.CSSProperties) : undefined}
        className={cn("relative z-10 w-full max-w-xl overflow-hidden rounded-t-[22px] bg-white shadow-2xl lg:rounded-[18px]", ancla && "ccr-filtro-anclado")}>
        <div className="flex items-center justify-between border-b border-[#eef2f6] px-5 py-4">
          <div>
            <h2 className={CABECERA_TITULO}>{title}</h2>
            {draftValues.length > 0 && <p className="mt-0.5 text-xs font-semibold text-[#64748b]">{tControl("selectedCount", { count: draftValues.length })}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label={tControl("close")} className="inline-flex h-9 w-9 items-center justify-center text-[#162543]">
            <X className="h-6 w-6" />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-1">
          {/* SIN «LIMPIAR FILTROS» DENTRO DE LA HOJA DE UN FILTRO. Decía
              «filtros», en plural, desde un sitio que solo controla uno —y ni
              siquiera limpiaba los demás: solo desmarcaba estos—. La salida
              global vive junto al conteo; desmarcar estos son casillas a un
              toque, con el encabezado diciendo cuántas hay. */}
          {options.map((option) => {
            const selected = draftValues.includes(option.value);
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setDraftValues((current) => toggleMultiValue(current, option.value))}
                className="flex min-h-[58px] w-full items-center justify-between gap-4 border-b border-[#eef2f6] py-3 text-left last:border-b-0"
              >
                <span className={cn("text-[16px] font-semibold", selected ? "text-[#008fbe]" : "text-[#162543]")}>{option.label}</span>
                <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-[6px] border-2", selected ? "border-[#009FD9] bg-[#009FD9]" : "border-[#d7e1ea] bg-white")}>
                  {selected && <Check className="h-4 w-4 stroke-[3] text-white" />}
                </span>
              </button>
            );
          })}
          <button type="button" onClick={() => onApply(draftValues)} className="mt-4 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#009FD9] px-5 text-sm font-bold text-white">
            {t("filters.showResults")}
          </button>
        </div>
      </section>
    </div>
    </ViewportPortal>
  );
}

function DesktopMultiSelect({
  label,
  emptyLabel,
  values,
  options,
  onChange,
}: {
  label: string;
  emptyLabel: string;
  values: string[];
  options: FilterSheetOption[];
  onChange: (values: string[]) => void;
}) {
  const t = useTranslations("search");
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const selectedLabels = options.filter((option) => values.includes(option.value)).map((option) => option.label);
  const summary = selectedLabels.length === 0 ? emptyLabel : selectedLabels.length === 1 ? selectedLabels[0] : `${label} (${selectedLabels.length})`;

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("click", close);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("click", close);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        className={cn(
          "flex min-h-10 w-full items-center justify-between gap-2 rounded-xl border bg-white px-4 py-2.5 text-left text-sm transition duration-150 outline-none",
          open
            ? "border-[#009FD9]"
            : "border-[#e5e7eb] hover:border-[#8ccfe8] hover:bg-[#fbfdff]",
        )}
      >
        <span className={cn("min-w-0 break-words", values.length ? "font-semibold text-[#162543]" : "text-[#68778d]")}>{summary}</span>
        <span className="flex shrink-0 items-center gap-1.5">
          {values.length > 1 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#EBF5FB] px-1 text-[11px] font-extrabold text-[#008fbe]">{values.length}</span>}
          <ChevronDown className={cn("h-4 w-4 text-[#64748b] transition-transform", open && "rotate-180")} />
        </span>
      </button>
      <AnchoredDropdown open={open} anchorRef={triggerRef} className="z-[210] max-h-72 w-[var(--anchor-width)] min-w-[220px] overflow-y-auto rounded-[10px] border border-[#e5e7eb] bg-white p-1.5 shadow-xl">
        <div ref={menuRef}>
          {values.length > 0 && <button type="button" onClick={() => onChange([])} className="flex min-h-10 w-full items-center rounded-[7px] px-3 text-left text-sm font-bold text-[#009FD9] hover:bg-[#f4f9fc]">{t("filters.clearAll")}</button>}
          {options.map((option) => {
            const selected = values.includes(option.value);
            return <button key={option.value} type="button" onClick={() => onChange(toggleMultiValue(values, option.value))} className={cn("flex min-h-10 w-full items-center justify-between gap-3 rounded-[7px] px-3 text-left text-sm font-semibold hover:bg-[#f4f9fc]", selected ? "text-[#008fbe]" : "text-[#162543]")}>
              <span>{option.label}</span>
              <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-[5px] border-2", selected ? "border-[#009FD9] bg-[#009FD9]" : "border-[#d7e1ea]")}>{selected && <Check className="h-3.5 w-3.5 stroke-[3] text-white" />}</span>
            </button>;
          })}
        </div>
      </AnchoredDropdown>
    </div>
  );
}

function locationFilterLabel(provinceId: string, cantonId: string) {
  if (!provinceId || provinceId === "todas") return "";
  const province = PROVINCES.find((p) => p.id === provinceId);
  if (!province) return "";
  if (cantonId && cantonId !== "todos") {
    const canton = province.cantons.find((c) => c.id === cantonId);
    if (canton) return `${canton.name}, ${province.name}`;
  }
  return province.name;
}

function suggestionLabel(suggestion: LocationSuggestion) {
  return suggestion.type === "canton" ? `${suggestion.label}, ${suggestion.sublabel}` : suggestion.label;
}

function locationOptionLabel(suggestion: LocationOption) {
  if (suggestion.type === "address") return suggestion.sublabel ? `${suggestion.label}, ${suggestion.sublabel}` : suggestion.label;
  return suggestionLabel(suggestion);
}

function crOnlyLocationMessage(locale: string) {
  return locale === "en"
    ? "For now, locations can only be searched inside Costa Rica."
    : "Por ahora solo se pueden buscar ubicaciones dentro de Costa Rica.";
}

function isLikelyCostaRicaCoordinate(lat: number, lng: number) {
  // Generous bounds include Costa Rica mainland and Isla del Coco while rejecting
  // places from other countries if Google omits country address components.
  return lat >= 5 && lat <= 11.8 && lng >= -87.5 && lng <= -82;
}

type SearchFiltersInitialValues = {
  q?: string;
  categoria?: string;
  grupo?: string;
  provincia?: string;
  canton?: string;
  sortBy?: string;
  modalidad?: string;
  aseguradora?: string;
  idioma?: string;
  ubicacion?: string;
  lat?: string;
  lng?: string;
};

type SearchFiltersProps = {
  variant?: "sidebar" | "chips";
  hideSearch?: boolean;
  hideHeader?: boolean;
  closable?: boolean;
  initialValues?: SearchFiltersInitialValues;
  /** Chips variant only: extra chips before / after the existing ones, inside the same scrolling row (app results). */
  leadingChips?: React.ReactNode;
  trailingChips?: React.ReactNode;
  /** Chips variant, phones (owner 2026-12-09, Yelp/production): separate chips in a fixed order, each with its own small
   *  sheet, URL replaced in place. The desktop row keeps its chips. */
  single?: boolean;
  /** `single` only: the search has enough working hours to offer «Atiende ahora / hoy» (workHours.useful). */
  workNow?: boolean;
  /** Sidebar variant: extra controls shown at the top of the panel (the work-hours chips in the phone drawer). */
  panelExtras?: React.ReactNode;
  /** Chips variant, computers (owner 2026-12-11): a «Filtros» pill at the end of the row that opens the same panel as
   *  the phones' «Filtros» button (every group, same labels and order). */
  panelButton?: boolean;
  /** Computers (owner 2026-12-11, Yelp): the panel's groups (same as the phones' «Filtros») as the always-open left sidebar
   *  of the results; no close button, a «Limpiar» link instead. */
  sidebar?: boolean;
};

// «Cerca de mí» sin preguntar, solo si la persona YA dio permiso de ubicación
// antes: pedirlo al entrar hace que muchos lo rechacen por reflejo. Una vez por
// sesión (la página monta varias instancias de estos filtros) y nunca después
// de que la persona lo apague.
const CERCA_AUTOMATICA = "ccr_cerca_automatica";
let cercaAutomaticaIntentada = false;
function marcarCercaAutomatica() {
  cercaAutomaticaIntentada = true;
  try { sessionStorage.setItem(CERCA_AUTOMATICA, "1"); } catch { /* sin almacenamiento: basta la marca en memoria */ }
}
function cercaAutomaticaYaIntentada() {
  if (cercaAutomaticaIntentada) return true;
  try { return sessionStorage.getItem(CERCA_AUTOMATICA) === "1"; } catch { return false; }
}

export function SearchFilters({ variant = "sidebar", hideSearch = false, hideHeader: hideHeaderProp = false, closable: closableProp = false, initialValues, leadingChips, trailingChips, single = false, workNow = false, panelExtras, panelButton = false, sidebar = false }: SearchFiltersProps = {}) {
  // The sidebar shows the panel's groups (closable content) with its own heading (FiltersSidebar).
  const closable = closableProp || sidebar;
  const hideHeader = hideHeaderProp || sidebar;
  const router = useRouter();
  const pathname = usePathname();
  const params = useParametrosDeBusqueda();
  const t = useTranslations("search");
  const locale = useLocale();
  const customCategories = useCustomCategories();
  void customCategories;
  const paramsKey = params.toString();

  // ONE unified service control: the search field IS the category picker. Free text and a
  // picked category are MUTUALLY EXCLUSIVE (`q` XOR `categoria`), so on load we seed the
  // field from `q`, else from the active category's label (so arriving at ?categoria=X
  // shows "X" in the field instead of an empty box).
  const initialParam = useCallback((key: keyof SearchFiltersInitialValues) => params.get(key) ?? initialValues?.[key] ?? "", [initialValues, params]);
  const initialCategory = initialParam("categoria");
  // Llegar por una familia ("Todos los servicios de Tecnología") también tiene
  // que verse en el campo: si no, la búsqueda filtra pero el campo se ve vacío
  // y parece que no se buscó nada.
  const directoryOn = useSiteFeatures().directorySections.length > 0;
  const etiquetaDeGrupo = useCallback(
    (id: string) => (id ? (directoryOn && treeGroupLabel(id, locale)) || getCategoryGroupLabel(id, locale) : ""),
    [locale, directoryOn],
  );
  const initialGroup = initialParam("grupo");
  const [query, setQuery] = useState(
    initialParam("q")
      || (initialCategory ? getCategoryLabel(initialCategory, locale) : "")
      || etiquetaDeGrupo(initialGroup)
  );
  // Service autocomplete for the sidebar text search (our categories taxonomy).
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchActive, setSearchActive] = useState(-1);
  const searchBlurRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchFieldRef = useRef<HTMLDivElement>(null);
  const searchSug = useMemo(() => (query.trim().length >= 2 ? searchCategories(query).slice(0, 6) : []), [query, customCategories]);
  const [category, setCategory] = useState(initialCategory);
  const [province, setProvince] = useState(initialParam("provincia"));
  const [canton, setCanton] = useState(initialParam("canton"));
  const [locationQuery, setLocationQuery] = useState(() =>
    initialParam("ubicacion")
      ? initialParam("ubicacion")
      : initialParam("lat") && initialParam("lng")
      ? t("filters.nearMeActive")
      : locationFilterLabel(initialParam("provincia"), initialParam("canton"))
  );
  const [locationOpen, setLocationOpen] = useState(false);
  const [locationActiveIndex, setLocationActiveIndex] = useState(-1);
  const [addressSuggestions, setAddressSuggestions] = useState<AddressSuggestion[]>([]);
  const locationBlurRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const locationFieldRef = useRef<HTMLDivElement>(null);
  const mapsReadyRef = useRef(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sessionTokenRef = useRef<any>(null);
  const initialSort = initialParam("sortBy");
  const [sortBy, setSortBy] = useState<string>(resolveSearchSort({sortBy:initialSort,lat:initialParam("lat"),lng:initialParam("lng"),provincia:initialParam("provincia"),canton:initialParam("canton")}));
  const sortLabel = t(`sort.${SORT_OPTIONS.includes(sortBy as (typeof SORT_OPTIONS)[number]) ? sortBy : "rating"}`);
  // UNA SOLA MODALIDAD. Solo hay dos —presencial y videoconsulta— y la
  // consulta filtra únicamente cuando hay UNA marcada: con las dos no filtraba
  // nada, pero el chip decía «Modalidad (2)». Un estado muerto. Es una opción
  // única con «Cualquier modalidad», como Orden y Precio a su lado; se guarda
  // en lista de uno para no tocar la dirección (`modalidad=`) ni la consulta.
  const [modalities, setModalities] = useState<SearchModality[]>(() =>
    parseMultiParam(initialParam("modalidad")).filter(isSearchModality).slice(0, 1)
  );
  const [insurers, setInsurers] = useState(() =>
    isHealthCategory(initialCategory) ? parseMultiParam(initialParam("aseguradora")) : []
  );
  const [languages, setLanguages] = useState<string[]>(() => parseMultiParam(initialParam("idioma")));
  const [openChip, setOpenChip] = useState<"sort" | "language" | "modality" | "insurer" | null>(null);
  // EL PANEL CUELGA DEL FILTRO QUE LO ABRIÓ, como en Empleos, Promociones y
  // Proyectos. Era una ventana centrada con velo oscuro que tapaba los
  // resultados: para cambiar un filtro y ver el efecto había que cerrarla.
  // Se guarda la caja del chip; la coloca la regla `ccr-filtro-anclado`.
  const [anclaChip, setAnclaChip] = useState<DOMRect | null>(null);
  const { onPointerDown: onPointerDownChip, alTocar: alTocarChip } = useToquePropio();
  // La caja se toma en el pointerdown, que sí trae el evento: `alTocar` recibe
  // una función sin argumentos.
  const anclarEn = (evento: React.PointerEvent<HTMLButtonElement>) => {
    setAnclaChip(evento.currentTarget.getBoundingClientRect());
    onPointerDownChip();
  };
  // Geolocation ("cerca de mí") - opt-in, requested only when the user taps the
  // control, never auto-popped. Denied/unavailable -> text search still works.
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const geoActive = !!params.get("lat") && !!params.get("lng");
  const selectableSortOptions = SORT_OPTIONS;

  // Official list = static INSURERS + admin-approved additions from the DB.
  // The filter never offers a "Ninguna / Todas / sin seguros" entry - those are a
  // pro attribute or a stray placeholder, NOT a way to filter clients. Default is
  // simply no insurer selected (unfiltered). Excluded by id AND by label so a DB
  // row like "Ninguna" can't leak in regardless of its id.
  const NON_INSURER_ID = new Set(["ninguna", "none", "sin_seguros", "sin_seguro", "no_insurance", "todas", "todos", "all"]);
  const isRealInsurer = (i: { id: string; label: string }) =>
    !NON_INSURER_ID.has(i.id?.toLowerCase?.() ?? "") && !/^(ninguna|todas|todos|sin seguros?)$/i.test((i.label ?? "").trim());
  // Aprobadas en la base: un dato público de la sesión («Carga una vez por
  // sesión», docs/diseno/reglas.md §12). Antes se pedía en cada visita a la
  // búsqueda; ahora una vez por sesión, con la lista fija mientras tanto.
  const { valor: aseguradorasAprobadas } = useDatoDeSesion<{ id: string; label: string }[]>("publico:aseguradoras", cargarAseguradorasAprobadas, { frescoMs: 30 * 60_000 });
  const insurerOptions = useMemo(() => {
    const map = new Map(INSURERS.map((i) => [i.id, { id: i.id, label: i.label }]));
    for (const d of aseguradorasAprobadas ?? []) map.set(d.id, { id: d.id, label: d.label });
    return Array.from(map.values()).filter(isRealInsurer);
    // isRealInsurer depends on nothing that changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aseguradorasAprobadas]);

  useEffect(() => {
    const nextCategory = params.get("categoria") ?? initialValues?.categoria ?? "";
    const nextGroup = params.get("grupo") ?? initialValues?.grupo ?? "";
    const nextQuery = params.get("q") ?? initialValues?.q ?? "";
    const nextProvince = params.get("provincia") ?? initialValues?.provincia ?? "";
    const nextCanton = params.get("canton") ?? initialValues?.canton ?? "";
    const nextSort = params.get("sortBy") ?? initialValues?.sortBy ?? "";
    const nextModalities = parseMultiParam(params.get("modalidad") ?? initialValues?.modalidad ?? "").filter((value) => value === "video" || value === "in_person").slice(0, 1);
    const nextInsurers = parseMultiParam(params.get("aseguradora") ?? initialValues?.aseguradora ?? "");
    const nextLanguages = parseMultiParam(params.get("idioma") ?? initialValues?.idioma ?? "");
    const nextLat = params.get("lat") ?? initialValues?.lat ?? "";
    const nextLng = params.get("lng") ?? initialValues?.lng ?? "";
    const nextLocation = params.get("ubicacion") ?? initialValues?.ubicacion ?? "";

    // URL navigation is the external source of truth for the filter controls.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCategory(nextCategory);
    setQuery(
      nextQuery
      || (nextCategory && nextCategory !== "todas" ? getCategoryLabel(nextCategory, locale) : "")
      || etiquetaDeGrupo(nextGroup),
    );
    setProvince(nextProvince);
    setCanton(nextCanton);
    setSortBy(resolveSearchSort({sortBy:nextSort,lat:nextLat,lng:nextLng,provincia:nextProvince,canton:nextCanton}));
    setModalities(supportsVideoConsultCategory(nextCategory) ? nextModalities : []);
    setInsurers(isHealthCategory(nextCategory) ? nextInsurers : []);
    setLanguages(nextLanguages);
    setLocationQuery(
      nextLocation
        ? nextLocation
        : nextLat && nextLng
        ? t("filters.nearMeActive")
        : locationFilterLabel(nextProvince, nextCanton)
    );
    setSearchOpen(false);
    setSearchActive(-1);
    setLocationOpen(false);
    setLocationActiveIndex(-1);
    setAddressSuggestions([]);
  }, [
    paramsKey,
    initialValues?.aseguradora,
    initialValues?.canton,
    initialValues?.categoria,
    initialValues?.grupo,
    etiquetaDeGrupo,
    initialValues?.idioma,
    initialValues?.lat,
    initialValues?.lng,
    initialValues?.modalidad,
    initialValues?.provincia,
    initialValues?.q,
    initialValues?.sortBy,
    initialValues?.ubicacion,
    locale,
    t,
  ]);

  // Solo se ofrecen los idiomas y aseguradoras que tienen al menos un profesional
  // publicado; mientras llega la respuesta (o si falla), solo español e inglés (nunca idiomas que quizá nadie habla).
  // Una vez por sesión, como las aseguradoras.
  const disponibles = useDatoDeSesion<{ languages: string[]; insurers: string[] }>("publico:opciones-busqueda", cargarOpcionesDeBusqueda, { frescoMs: 30 * 60_000 }).valor ?? null;
  const idiomasOfrecidos = disponibles
    ? LANGUAGES.filter((item) => disponibles.languages.includes(item.id) || languages.includes(item.id))
    : LANGUAGES.filter((item) => item.id === "es" || item.id === "en" || languages.includes(item.id));
  const aseguradorasOfrecidas = disponibles
    ? insurerOptions.filter((item) => disponibles.insurers.includes(item.id) || insurers.includes(item.id))
    : insurerOptions;

  // Google Places is only for ADDRESS autocomplete: it loads the first time the
  // location field gets focus (like the home hero), never with the results map,
  // which now draws with MapLibre/OpenFreeMap.
  const mapsRequestRef = useRef<Promise<void> | null>(null);
  const ensureMaps = () => {
    if (!GMAPS_KEY) return Promise.resolve();
    if (!mapsRequestRef.current) {
      mapsRequestRef.current = loadGoogleMaps(GMAPS_KEY)
        .then(() => { mapsReadyRef.current = true; })
        .catch(() => { mapsRequestRef.current = null; });
    }
    return mapsRequestRef.current;
  };

  useEffect(() => {
    const q = locationQuery.trim();
    if (q.length < 3) return;
    const id = setTimeout(async () => {
      try {
        await ensureMaps();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const maps = (window as any).google?.maps;
        if (!mapsReadyRef.current || !maps?.places?.AutocompleteSuggestion) {
          setAddressSuggestions([]);
          return;
        }
        if (!sessionTokenRef.current) sessionTokenRef.current = new maps.places.AutocompleteSessionToken();
        const { suggestions } = await maps.places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: q,
          includedRegionCodes: ["cr"],
          sessionToken: sessionTokenRef.current,
        });
        const items: AddressSuggestion[] = (suggestions ?? [])
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((s: any) => s.placePrediction)
          .filter(Boolean)
          .slice(0, 5)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((p: any) => {
            const full = (p.text?.text ?? p.text ?? "").toString();
            const main = (p.mainText?.text ?? "").toString();
            const secondary = (p.secondaryText?.text ?? "").toString();
            return {
              type: "address" as const,
              placeId: p.placeId,
              label: main || full,
              sublabel: secondary || (main && full && full !== main ? full : undefined),
            };
          })
          .filter((item: AddressSuggestion) => item.placeId && item.label);
        setAddressSuggestions(items);
      } catch {
        setAddressSuggestions([]);
      }
    }, 250);
    return () => clearTimeout(id);
  }, [locationQuery]);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localLocationSug = useMemo(() => {
    const trimmed = locationQuery.trim();
    if (trimmed.length < 2) return [];
    return searchLocations(trimmed);
  }, [locationQuery]);
  const locationSug = useMemo<LocationOption[]>(() => {
    const includeAddresses = locationQuery.trim().length >= 3;
    const seen = new Set<string>();
    const options: LocationOption[] = [];
    for (const suggestion of localLocationSug) {
      seen.add(locationOptionLabel(suggestion).toLowerCase());
      options.push(suggestion);
    }
    if (includeAddresses) {
      for (const suggestion of addressSuggestions) {
        const key = locationOptionLabel(suggestion).toLowerCase();
        if (!seen.has(key)) options.push(suggestion);
      }
    }
    return options;
  }, [addressSuggestions, localLocationSug, locationQuery]);
  const areaActive = !!(params.get("n") && params.get("s") && params.get("e") && params.get("w"));
  const showInsurerFilter = isHealthCategory(category && category !== "todas" ? category : null) && aseguradorasOfrecidas.length > 0;
  const showVideoFilter = supportsVideoConsultCategory(category && category !== "todas" ? category : null);

  const applyFilters = useCallback(
    (overrides: Record<string, string> = {}) => {
      const next = new URLSearchParams();
      // In CHIPS mode the search input lives in the header search bar, not here,
      // so take `q` from the URL - never from this instance's stale local `query` - to
      // avoid clobbering what the search bar set. The sidebar keeps using its own input.
      const vals = {
        q: variant === "chips" ? (params.get("q") ?? "") : query,
        categoria: category,
        provincia: province,
        canton,
        sortBy,
        modalidad: serializeMultiParam(modalities),
        aseguradora: serializeMultiParam(insurers),
        idioma: serializeMultiParam(languages),
        lat: params.get("lat") ?? "",
        lng: params.get("lng") ?? "",
        ubicacion: params.get("ubicacion") ?? "",
        n: params.get("n") ?? "",
        s: params.get("s") ?? "",
        e: params.get("e") ?? "",
        w: params.get("w") ?? "",
        ...overrides,
      };
      const locationChanged =
        Object.prototype.hasOwnProperty.call(overrides, "provincia") ||
        Object.prototype.hasOwnProperty.call(overrides, "canton") ||
        Object.prototype.hasOwnProperty.call(overrides, "lat") ||
        Object.prototype.hasOwnProperty.call(overrides, "lng") ||
        Object.prototype.hasOwnProperty.call(overrides, "ubicacion");
      const hasSelectedCategory = !!(vals.categoria && vals.categoria !== "todas");
      // Cambiar de servicio abandona la familia: si se quedara en la dirección,
      // seguiría filtrando por ella a espaldas de lo que dice el campo.
      next.delete("grupo");
      if (vals.q && !hasSelectedCategory) next.set("q", vals.q);
      if (hasSelectedCategory) next.set("categoria", vals.categoria);
      if (vals.provincia && vals.provincia !== "todas") next.set("provincia", vals.provincia);
      if (vals.canton && vals.canton !== "todos" && vals.provincia) next.set("canton", vals.canton);
      if (vals.sortBy && vals.sortBy !== "rating") next.set("sortBy", vals.sortBy);
      if (supportsVideoConsultCategory(vals.categoria) && vals.modalidad) next.set("modalidad", vals.modalidad);
      if (isHealthCategory(vals.categoria) && vals.aseguradora) next.set("aseguradora", vals.aseguradora);
      if (vals.idioma) next.set("idioma", vals.idioma);
      // Carry the geolocation coords so changing another filter keeps proximity.
      if (vals.lat && vals.lng) { next.set("lat", vals.lat); next.set("lng", vals.lng); }
      if (vals.ubicacion && vals.lat && vals.lng) next.set("ubicacion", vals.ubicacion);
      // Keep "Buscar en esta area" active while changing service/sort/verified
      // filters. A province/canton or "cerca de mi" pick is a new location filter.
      if (!locationChanged && vals.n && vals.s && vals.e && vals.w) {
        next.set("n", vals.n);
        next.set("s", vals.s);
        next.set("e", vals.e);
        next.set("w", vals.w);
      }
      // «Atiende hoy / ahora» (work-hours-chips.tsx) is its own chip: changing another filter keeps it.
      const atiende = params.get("atiende");
      if (atiende === "hoy" || atiende === "ahora") next.set("atiende", atiende);
      // A filter change never adds a history step (owner 2026-12-11): «back» leaves the results, it does not undo
      // filters. In the phone chip row (single) the page also stays where it is, so the sheet keeps its position.
      router.replace(withPendingResults(rutaDeBusqueda(next)), single ? { scroll: false } : undefined);
    },
    [query, category, province, canton, sortBy, modalities, insurers, languages, params, router, pathname, variant, single]
  );

  // Request geolocation on demand; the visible sort label matches the order.
  function requestMyLocation() {
    if (geoActive) {
      // Toggle OFF - drop the proximity sort + coords, keep other filters.
      marcarCercaAutomatica();
      setGeoError(null);
      setLocationQuery("");
      const fallbackSort = sortBy === "cercania" ? "rating" : sortBy;
      if (sortBy === "cercania") setSortBy("rating");
      applyFilters({ sortBy: fallbackSort, lat: "", lng: "", ubicacion: "", provincia: "", canton: "" });
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoError(t("filters.geoUnsupported"));
      return;
    }
    setGeoLoading(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setProvince("");
        setCanton("");
        setLocationQuery(t("filters.nearMeActive"));
        setGeoLoading(false);
        setSortBy("cercania");
        // Dos decimales (~1 km), no cinco (~1 m): la dirección viaja en el
        // enlace, y compartir «electricistas cerca de mí» mandaba la ubicación
        // exacta de la casa. Para ordenar por cercanía en un radio de 25 km,
        // un kilómetro de margen no cambia nada.
        applyFilters({ sortBy: "cercania", provincia: "", canton: "", ubicacion: "", lat: String(latitude.toFixed(2)), lng: String(longitude.toFixed(2)) });
      },
      () => {
        setGeoLoading(false);
        setGeoError(t("filters.geoFailed"));
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
    );
  }

  // Sin ubicación en la búsqueda y con el permiso ya concedido: ordenar por
  // cercanía de una vez. Con provincia, cantón, área del mapa, un orden elegido
  // o atención por video, se respeta lo que la búsqueda ya dice.
  useEffect(() => {
    if (cercaAutomaticaYaIntentada()) return;
    const tieneUbicacion = ["lat", "lng", "ubicacion", "provincia", "canton", "n", "s", "e", "w"].some((clave) => {
      const valor = params.get(clave);
      return !!valor && valor !== "todas" && valor !== "todos";
    });
    if (tieneUbicacion || params.get("sortBy") || parseMultiParam(params.get("modalidad") ?? "").includes("video")) return;
    if (typeof navigator === "undefined" || !navigator.geolocation || !navigator.permissions?.query) return;
    marcarCercaAutomatica();
    navigator.permissions.query({ name: "geolocation" }).then((estado) => {
      if (estado.state !== "granted") return;
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          setProvince("");
          setCanton("");
          setLocationQuery(t("filters.nearMeActive"));
          setSortBy("cercania");
          applyFilters(
            { sortBy: "cercania", provincia: "", canton: "", ubicacion: "", lat: String(latitude.toFixed(2)), lng: String(longitude.toFixed(2)) },
          );
        },
        () => { /* silencioso: la persona no pidió nada, se queda el orden normal */ },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
      );
    }).catch(() => { /* navegadores sin consulta de permisos: se queda el orden normal */ });
    // Solo al montar: después, la ubicación la decide la persona.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleQueryChange(value: string) {
    setQuery(value);
    // Free text supersedes any picked category (mutually exclusive).
    if (category) setCategory("");
    if (modalities.length) setModalities([]);
    if (insurers.length) setInsurers([]);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const hasCategorySuggestions = value.trim().length >= 2 && searchCategories(value).length > 0;
    if (hasCategorySuggestions) return;
    debounceRef.current = setTimeout(() => applyFilters({ q: value, categoria: "", aseguradora: "", modalidad: "" }), 400);
  }

  const pistaServicio = "search";
  const pistaUbicacion = "search";

  function handleQueryKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      if (debounceRef.current) clearTimeout(debounceRef.current);
      setSearchOpen(false);
      applyFilters({ q: category ? "" : query, categoria: category, aseguradora: serializeMultiParam(insurers), modalidad: serializeMultiParam(modalities) });
    }
  }

  // Picking a category suggestion -> set `categoria`, clear the free-text `q`, and cancel
  // any pending free-text debounce (so it can't fire afterward and wipe the category).
  function pickCategory(id: string) {
    if (searchBlurRef.current) {
      clearTimeout(searchBlurRef.current);
      searchBlurRef.current = null;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const nextInsurers = isHealthCategory(id) ? insurers : [];
    const nextModalities = supportsVideoConsultCategory(id) ? modalities : [];
    setCategory(id);
    if (!nextInsurers.length) setInsurers([]);
    if (!nextModalities.length) setModalities([]);
    setQuery(getCategoryLabel(id, locale));
    setSearchOpen(false);
    applyFilters({ categoria: id, q: "", aseguradora: serializeMultiParam(nextInsurers), modalidad: serializeMultiParam(nextModalities) });
    // Service answered → hand the focus to the location field (if still empty).
    if (!locationQuery.trim()) window.setTimeout(() => locationInputRef.current?.focus(), 80);
  }

  function clearQuery() {
    setQuery(""); setCategory(""); setModalities([]); setInsurers([]);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    applyFilters({ q: "", categoria: "", aseguradora: "", modalidad: "" });
  }

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (locationBlurRef.current) clearTimeout(locationBlurRef.current);
      if (searchBlurRef.current) clearTimeout(searchBlurRef.current);
    };
  }, []);

  function pickLocation(suggestion: LocationSuggestion) {
    const nextProvince = suggestion.type === "province" ? suggestion.id : suggestion.provinceId;
    const nextCanton = suggestion.type === "canton" ? suggestion.id : "";
    setProvince(nextProvince);
    setCanton(nextCanton);
    setLocationQuery(suggestionLabel(suggestion));
    setLocationOpen(false);
    setLocationActiveIndex(-1);
    setAddressSuggestions([]);
    applyFilters({ provincia: nextProvince, canton: nextCanton, lat: "", lng: "", ubicacion: "" });
  }

  async function pickAddress(suggestion: AddressSuggestion) {
    const label = locationOptionLabel(suggestion);
    setLocationQuery(label);
    setLocationOpen(false);
    setLocationActiveIndex(-1);
    setAddressSuggestions([]);
    try {
      await ensureMaps();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const maps = (window as any).google?.maps;
      if (!mapsReadyRef.current || !maps?.places?.Place) throw new Error("Google Places unavailable");
      const place = new maps.places.Place({ id: suggestion.placeId });
      await place.fetchFields({ fields: ["location", "addressComponents"] });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const components: any[] = place.addressComponents ?? [];
      const pick = (type: string) => components.find((c) => c.types?.includes(type))?.longText as string | undefined;
      const pickShort = (type: string) => components.find((c) => c.types?.includes(type))?.shortText as string | undefined;
      const country = pick("country");
      const countryCode = pickShort("country");
      const countryLooksCostaRica = country ? /costa\s+rica/i.test(country) : false;
      const countryCodeLooksCostaRica = countryCode ? countryCode.toUpperCase() === "CR" : false;
      if ((country || countryCode) && !countryLooksCostaRica && !countryCodeLooksCostaRica) {
        setGeoError(crOnlyLocationMessage(locale));
        return;
      }
      const { provinceId, cantonId } = matchProvinceCanton(
        pick("administrative_area_level_1"),
        pick("administrative_area_level_2")
      );
      const lat = typeof place.location?.lat === "function" ? place.location.lat() : place.location?.lat;
      const lng = typeof place.location?.lng === "function" ? place.location.lng() : place.location?.lng;
      if (typeof lat === "number" && typeof lng === "number" && !isLikelyCostaRicaCoordinate(lat, lng)) {
        setGeoError(crOnlyLocationMessage(locale));
        return;
      }
      setGeoError(null);
      setProvince(provinceId ?? "");
      setCanton(cantonId ?? "");
      sessionTokenRef.current = null;
      if (typeof lat === "number" && typeof lng === "number") {
        applyFilters({
          provincia: provinceId ?? "",
          canton: cantonId ?? "",
          lat: String(lat.toFixed(5)),
          lng: String(lng.toFixed(5)),
          ubicacion: label,
        });
        return;
      }
      if (provinceId) {
        applyFilters({ provincia: provinceId, canton: cantonId ?? "", lat: "", lng: "", ubicacion: "" });
      }
    } catch {
      const fallback = resolveLocation(label);
      if (fallback) pickLocation(fallback);
    }
  }

  function pickLocationOption(suggestion: LocationOption) {
    if (suggestion.type === "address") {
      void pickAddress(suggestion);
      return;
    }
    pickLocation(suggestion);
  }

  function clearLocation() {
    setProvince("");
    setCanton("");
    setLocationQuery("");
    setLocationOpen(false);
    setLocationActiveIndex(-1);
    setAddressSuggestions([]);
    applyFilters({ provincia: "", canton: "", lat: "", lng: "", ubicacion: "" });
  }

  const locationInputRef = useRef<HTMLInputElement>(null);
  const serviceInputRef = useRef<HTMLInputElement>(null);
  function handleLocationKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" && locationSug.length > 0) {
      e.preventDefault();
      setLocationOpen(true);
      setLocationActiveIndex((i) => Math.min(i + 1, locationSug.length - 1));
      return;
    }
    if (e.key === "ArrowUp" && locationSug.length > 0) {
      e.preventDefault();
      setLocationActiveIndex((i) => Math.max(i - 1, 0));
      return;
    }
    if (e.key === "Escape") {
      setLocationOpen(false);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const trimmed = locationQuery.trim();
      if (!trimmed || /^costa\s+rica$/i.test(trimmed)) {
        clearLocation();
        return;
      }
      const selected = resolveLocation(trimmed);
      if (selected) pickLocationOption(selected);
      setLocationOpen(false);
    }
  }

  // «Más cercanos» needs the location: it is marked once there is one (requestMyLocation), never while asking or denied.
  function chooseSort(value: string) {
    if (value === "cercania" && !geoActive) { requestMyLocation(); return; }
    setGeoError(null);
    setSortBy(value);
    applyFilters({ sortBy: value });
  }

  // The panel's own «Limpiar filtros»: what was searched (text, service, place) stays, like the page's clear link.
  function clearPanel() {
    const next = new URLSearchParams(params.toString());
    for (const key of ["sortBy", "modalidad", "aseguradora", "idioma", "atiende", "n", "s", "e", "w", "page"]) next.delete(key);
    setGeoError(null);
    setSortBy("rating"); setModalities([]); setInsurers([]); setLanguages([]);
    router.replace(withPendingResults(rutaDeBusqueda(next)));
  }

  function clearAll() {
    setQuery(""); setCategory(""); setProvince(""); setCanton(""); setLocationQuery(""); setSortBy("rating"); setModalities([]); setInsurers([]); setLanguages([]);
    setAddressSuggestions([]);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    router.replace(withPendingResults("/profesionales"));
  }

  // The unified service field (free text OR a picked category) counts as ONE filter - not
  // two - even though it's backed by `q` XOR `categoria`.
  const serviceActive = !!(query.trim() || (category && category !== "todas"));
  const locationDisplay = params.get("ubicacion") ?? (geoActive ? t("filters.nearMeActive") : locationFilterLabel(province, canton));
  const locationFilterActive = geoActive || !!locationDisplay;
  const activeCount =
    (serviceActive ? 1 : 0) +
    (locationFilterActive ? 1 : 0) +
    (showVideoFilter && modalities.length ? 1 : 0) +
    (areaActive ? 1 : 0) +
    (showInsurerFilter && insurers.length ? 1 : 0) +
    (languages.length > 0 ? 1 : 0);

  // What the «Filtros» panel sets (phones' button and the computers' pill): the service and the place come from the
  // search field above, so they are not counted.
  const panelCount =
    (showVideoFilter && modalities.length ? 1 : 0) +
    (showInsurerFilter && insurers.length ? 1 : 0) +
    (languages.length > 0 ? 1 : 0) +
    ((workNow || (sidebar && panelExtras)) && params.get("atiende") ? 1 : 0) +
    (sidebar && areaActive ? 1 : 0);
  // The order is not a filter (it is not counted), but it can be put back too.
  const sortChanged = sortBy !== "rating" && sortBy !== "cercania";

  // -- MOBILE chips variant --------------------------------------------------
  // A single horizontally-scrollable row of pill controls (NO vertical sidebar, NO
  // search input - that lives in the header search bar). Reuses every handler above,
  // so the filtering/URL logic is identical; only the presentation differs.
  if (variant === "chips" && single) {
    // Phones (owner 2026-12-10, Yelp/Airbnb): ONE «Filtros» button with the number of active filters; it opens the
    // layout's filters panel, which holds everything (Ordenar, Atiende ahora/hoy, Atención, Idioma, Aseguradora) with
    // «Limpiar» and «Ver N resultados». No quick chips beside it. The badge counts only what that panel sets: the service
    // and the place come from the search field above.
    return <FiltersButton kind="professionals" count={panelCount} label={t("filters.title")} onOpen={() => window.dispatchEvent(new Event("ccr:open-filters"))} />;
  }

  if (variant === "chips") {
    const sortOptions = selectableSortOptions.map((option) => ({ value: option, label: t(`sort.${option}`) }));
    const languageOptions = [
      { value: ANY_LANGUAGE, label: t("filters.allLanguages") },
      ...idiomasOfrecidos.map((item) => ({ value: item.id, label: languageLabel(item.id, locale) })),
    ];
    const modalityOptions = [
      { value: "in_person", label: t("filters.attentionInPerson") },
      { value: "video", label: t("filters.attentionVideo") },
    ];
    // Solo cuenta lo que se pone DESDE ESTA FILA. El servicio y la ubicación
    // vienen del buscador de arriba y no se borran aquí.
    // «Limpiar filtros» ya no vive aquí: va en la línea del conteo, que la
    // página dibuja con el enlace sin filtros (ver MarketplaceClearFilters).
    const languageText = languages.length === 1
      ? languageOptions.find((option) => option.value === languages[0])?.label ?? t("filters.language")
      : languages.length > 1
        ? `${t("filters.languageShort")} · ${languages.length}`
        : t("filters.languageShort");
    // Los filtros solo se abren si el dedo empezó en ellos: al tocar el campo
    // de búsqueda, el teclado mueve la página y el «click» caía sobre el chip
    // que quedaba debajo (ver useToquePropio).
    const pill = "ccr-search-filter-chip inline-flex h-9 w-max shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border border-[#d7e1ea] bg-white px-2.5 text-[10px] font-bold text-[#162543] shadow-sm min-[350px]:px-3 min-[350px]:text-[11px] min-[390px]:text-[12px]";
    return (
      <Carril className="scrollbar-none flex w-full min-w-0 items-center gap-1 overflow-x-auto overflow-y-visible pb-0.5">
        <div className="flex w-max min-w-full items-center justify-start gap-1">
          {leadingChips}
          <button type="button" onPointerDown={anclarEn} onClick={alTocarChip(() => setOpenChip("sort"))} className={pill}>
            <span className="min-w-0 whitespace-nowrap">{sortLabel}</span><ChevronDown className="h-3 w-3 shrink-0 min-[390px]:h-3.5 min-[390px]:w-3.5" />
          </button>
          {showVideoFilter && <button type="button" onPointerDown={anclarEn} onClick={alTocarChip(() => setOpenChip("modality"))} className={pill}>
            <span className="min-w-0 whitespace-nowrap">{modalityOptions.find((option) => option.value === modalities[0])?.label ?? t("filters.attention")}</span><ChevronDown className="h-3.5 w-3.5 shrink-0" />
          </button>}
          {showInsurerFilter && <button type="button" onPointerDown={anclarEn} onClick={alTocarChip(() => setOpenChip("insurer"))} className={pill}>
            <span className="min-w-0 whitespace-nowrap">{insurers.length ? `${t("filters.insurer")} (${insurers.length})` : t("filters.insurer")}</span><ChevronDown className="h-3.5 w-3.5 shrink-0" />
          </button>}
          {/* El idioma se usa poco: va de último para no empujar lo que sí depende de la categoría. */}
          {idiomasOfrecidos.length > 0 && <button data-testid="mobile-language-filter" type="button" onPointerDown={anclarEn} onClick={alTocarChip(() => setOpenChip("language"))} className={pill}>
            <span className="min-w-0 whitespace-nowrap">{languageText}</span><ChevronDown className="h-3 w-3 shrink-0 min-[390px]:h-3.5 min-[390px]:w-3.5" />
          </button>}
          {trailingChips}
          {panelButton && (
            <button type="button" data-chip="filters" aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event("ccr:open-filters"))}
              className={cn(pill, "gap-1.5", panelCount > 0 && "border-[#009FD9] bg-[#EBF5FB] text-[#00688f]")}>
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">{t("filters.title")}{panelCount > 0 ? ` (${panelCount})` : ""}</span>
            </button>
          )}
          {/* UNA FILA DE FILTROS NECESITA SALIDA. Con el orden, el precio, el
              idioma y la modalidad puestos, volver al principio pedía abrir
              cuatro paneles y desmarcarlos uno por uno. Sale SOLO cuando hay
              algo puesto, para no ocupar lugar en la fila limpia, y NO toca la
              búsqueda: el servicio y la ubicación son lo que la persona vino a
              buscar, no un filtro que se le quita por debajo. */}
        </div>
        <FilterSheet ancla={anclaChip}
          open={openChip === "sort"}
          title={locale === "en" ? "Sort" : "Ordenar"}
          value={sortBy}
          options={sortOptions}
          onClose={() => setOpenChip(null)}
          onSelect={(value) => {
            chooseSort(value);
            setOpenChip(null);
          }}
        />
        <MultiFilterSheet ancla={anclaChip}
          open={openChip === "language"}
          title={t("filters.language")}
          values={languages}
          options={languageOptions.filter((option) => option.value !== ANY_LANGUAGE)}
          onClose={() => setOpenChip(null)}
          onApply={(next) => {
            setLanguages(next);
            applyFilters({ idioma: serializeMultiParam(next) });
            setOpenChip(null);
          }}
        />
        {showVideoFilter && <FilterSheet ancla={anclaChip} open={openChip === "modality"} title={t("filters.attention")} value={modalities[0] ?? ""} options={[{ value: "", label: t("filters.attentionAny") }, ...modalityOptions]} onClose={() => setOpenChip(null)} onSelect={(value) => { const next = isSearchModality(value) ? [value] : []; setModalities(next); applyFilters({ modalidad: serializeMultiParam(next) }); setOpenChip(null); }} />}
        {showInsurerFilter && <MultiFilterSheet ancla={anclaChip} open={openChip === "insurer"} title={t("filters.insurer")} values={insurers} options={aseguradorasOfrecidas.map((item) => ({ value: item.id, label: item.label }))} onClose={() => setOpenChip(null)} onApply={(next) => { setInsurers(next); applyFilters({ aseguradora: serializeMultiParam(next) }); setOpenChip(null); }} />}
      </Carril>
    );
  }

  // The filters panel (`closable`, owner 2026-12-10, Yelp): everything stacked top to bottom, a heading per group. Phones:
  // one full-width row per option. Computers (owner 2026-12-11): the same groups, labels and order, as pills; the old
  // dropdowns and the service/place fields stay only in the non-panel sidebar (the search bar above already has both).
  const fieldLabel = cn("mb-1.5 block text-[12px] font-bold text-[#52627a]", closable && "max-lg:mb-3 max-lg:text-[22px] max-lg:font-extrabold max-lg:leading-tight max-lg:text-[#162543]");
  const desktopOnly = closable ? "hidden" : "";
  function chooseModality(value: string) {
    const next = isSearchModality(value) ? [value] : [];
    setModalities(next);
    applyFilters({ modalidad: serializeMultiParam(next) });
  }
  function chooseLanguage(value: string) {
    // En escritorio se elige de a uno; la app permite varios.
    const next = value === ANY_LANGUAGE ? [] : [value];
    setLanguages(next);
    applyFilters({ idioma: serializeMultiParam(next) });
  }
  function chooseInsurers(next: string[]) {
    setInsurers(next);
    applyFilters({ aseguradora: serializeMultiParam(next) });
  }
  const phoneRows = (id: string, title: string, current: string[], options: FilterSheetOption[], onPick: (value: string) => void, multi = false) => (
    <SheetGroup id={id} title={title}>
      {options.map((option) => {
        const checked = current.includes(option.value);
        return (
          <button key={option.value} type="button" data-filter-option={option.value} aria-pressed={checked} onClick={() => onPick(option.value)} className={sheetOption(checked)}>
            <OptionContent multi={multi} checked={checked}>{option.label}</OptionContent>
          </button>
        );
      })}
    </SheetGroup>
  );
  // `hideHeader` = rendered inside the mobile filter sheet, which supplies its own
  // chrome (title bar / padding) - so drop the card border/rounding/padding here.
  const inDrawer = hideHeader;
  const panelBody = (
    <div className={cn(!inDrawer && !closable && "rounded-2xl border border-[#e5e7eb] bg-white p-4", closable && "bg-white")}>
      {/* Header - "Filtros" + a live active-count (inline clear when any are on) + an
          optional close X. `closable` is set ONLY for the mobile drawer instance, so the
          X lives INSIDE this white container's header; the desktop sidebar has no X. */}
      {!hideHeader && (
        <div className={cn("mb-3 flex items-center justify-between gap-2", closable && "sticky top-0 z-10 mb-0 bg-white max-lg:h-[68px] max-lg:justify-center max-lg:border-b max-lg:border-[#e8edf2] lg:px-5 lg:pb-2 lg:pt-4")}>
          <h2 className={cn("text-sm font-bold text-[#162543]", closable && "text-[18px] font-extrabold")}>{t("filters.title")}</h2>
          <div className="flex items-center gap-1.5">
            {activeCount > 0 && (
              // CLEAR = a LABELLED text link "Limpiar filtros (N)" - NOT a bare X (which read
              // like a close). A modern, unambiguous "clear all filters" affordance, visually
              // distinct from the panel-close X beside it (sprint 333).
              <button onClick={clearAll} className={cn("text-[12px] font-semibold text-[#009FD9] hover:underline transition-colors whitespace-nowrap", closable && "hidden")}>
                {t("filters.clearAll")} ({activeCount})
              </button>
            )}
            {closable && (
              // CLOSE the whole filters panel - a distinct, LARGER FILLED circle X button, so
              // it never reads like the labelled "Limpiar filtros" clear action beside it.
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent("ccr:close-filters"))}
                data-filters-close
                aria-label={t("close")}
                className="-mr-1 inline-flex h-11 w-11 items-center justify-center rounded-full text-[#162543] hover:bg-[#f4f7fa] active:scale-95 transition max-lg:absolute max-lg:right-4 max-lg:top-3 max-lg:mr-0 max-lg:h-11 max-lg:w-11 max-lg:rounded-full max-lg:border max-lg:border-[#d7e1ea] max-lg:bg-white max-lg:text-[#162543]"
              >
                <X className="h-[18px] w-[18px]" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Vertical stack - EVERY filter is the SAME field shape: a `fieldLabel` + an
          `h-10 w-full rounded-xl border px-4` box, so all five line up identically (the
          user wants them all the exact size of Aseguradora). The unified service/category
          control is the FIRST field - a search INPUT, but boxed + padded to match the
          Select triggers EXACTLY (it used to be a label-less, icon-indented `pl-9` input,
          which read as a different size next to the px-4 dropdowns). */}
      <div className={cn("flex flex-col gap-3", closable && (sidebar ? "gap-0" : "gap-0 px-5 pb-4"))}>
        {closable && phoneRows("sort", t("filters.sortBy"), [sortBy], selectableSortOptions.map((option) => ({ value: option, label: t(`sort.${option}`) })), chooseSort)}
        {closable && geoError && <p role="alert" data-sort-location-error className="-mt-2 pb-3 text-[13px] font-semibold leading-snug text-[#b45309]">{geoError}</p>}
        {panelExtras && <div data-panel-extras className={cn("flex flex-wrap gap-2", closable && "block")}>{panelExtras}</div>}
        {/* Ordenar no es filtrar: no quita ni un resultado, solo los acomoda.
            Mezclado entre Precio e Idioma parecía uno más —y el contador de
            «Limpiar filtros» nunca lo contó, que es la prueba—. Va arriba, con
            una línea que lo separa de lo que sí reduce la lista. */}
        <div className={cn("border-b border-[#eef2f6] pb-4", desktopOnly)}>
          <label className={fieldLabel}>{t("filters.sortBy")}</label>
          <Select value={sortBy} onValueChange={chooseSort}>
            <SelectTrigger className={FILTER_TRIGGER}><SelectValue>{sortLabel}</SelectValue></SelectTrigger>
            <SelectContent className={FILTER_CONTENT}>
              {selectableSortOptions.map((option) => (
                <SelectItem key={option} value={option}>{t(`sort.${option}`)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Service/category - free text OR a picked category. Same box as the Selects:
            label + h-10 w-full px-4 (NO left search icon, so its text starts at the same
            x as Provincia/Canton/Ordenar/Aseguradora). */}
        {!hideSearch && (
          <div className={desktopOnly}>
            <label className={fieldLabel}>{t("filters.service")}</label>
            <div ref={searchFieldRef} className="relative">
              <input
                ref={serviceInputRef}
                enterKeyHint={pistaServicio}
                type="text"
                value={query}
                onChange={(e) => { handleQueryChange(e.target.value); setSearchActive(-1); setSearchOpen(true); }}
                onFocus={() => {
                  if (searchBlurRef.current) {
                    clearTimeout(searchBlurRef.current);
                    searchBlurRef.current = null;
                  }
                  if (searchSug.length > 0) setSearchOpen(true);
                }}
                onBlur={() => {
                  if (searchBlurRef.current) clearTimeout(searchBlurRef.current);
                  searchBlurRef.current = setTimeout(() => {
                    setSearchOpen(false);
                    searchBlurRef.current = null;
                  }, 150);
                }}
                onKeyDown={(e) => {
                  if (searchOpen && searchSug.length > 0) {
                    if (e.key === "ArrowDown") { e.preventDefault(); setSearchActive((i) => Math.min(i + 1, searchSug.length - 1)); return; }
                    if (e.key === "ArrowUp") { e.preventDefault(); setSearchActive((i) => Math.max(i - 1, 0)); return; }
                    if (e.key === "Escape") { setSearchOpen(false); return; }
                  }
                  handleQueryKeyDown(e);
                }}
                placeholder={t("filters.searchPlaceholder")}
                role="combobox"
                aria-expanded={searchOpen}
                aria-autocomplete="list"
                // EXACT same box as the Select triggers: h-10 w-full rounded-xl border, px-4
                // left, and pr-9 ALWAYS so the right glyph sits exactly where the dropdowns'
                // chevron does - so this field is indistinguishable in size + layout.
                className="h-10 w-full rounded-xl border border-[#e5e7eb] bg-white pl-4 pr-9 text-base sm:text-sm text-[#162543] placeholder-[#9ca3af] transition hover:border-[#009FD9]/50 focus:border-[#009FD9] focus:outline-none focus:ring-2 focus:ring-[#009FD9]/20"
              />
              {/* Right-side glyph: a Search icon at rest (matches the Select chevron spot/
                  size/color), and while typing a SMALL, SUBTLE clear-X INSIDE the field - a
                  tiny icon in a hover-only circle, deliberately quieter + smaller than the
                  filled close-panel button so "clear my text" != "close the panel" (sprint 327). */}
              {query ? (
                <button onClick={() => { clearQuery(); setSearchOpen(false); }} className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex h-5 w-5 items-center justify-center rounded-full text-[#68778d] hover:bg-[#f3f4f6] hover:text-[#374151] transition-colors" aria-label={t("filters.clearSearch")}>
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <Search className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#6b7280]" />
              )}
              <AnchoredDropdown anchorRef={searchFieldRef} open={searchOpen && searchSug.length > 0} maxHeight={288}>
                <ul className="py-1" role="listbox">
                  {searchSug.map((s, i) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={i === searchActive}
                        onPointerDown={(e) => {
                          // Select before the input blur can close the portalled list.
                          e.preventDefault();
                          pickCategory(s.id);
                        }}
                        className={`flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm transition-colors ${i === searchActive ? "bg-[#EBF5FB]" : "hover:bg-[#f9fafb]"}`}
                      >
                        <Search className="h-4 w-4 shrink-0 text-[#009FD9]" />
                        <span className="break-words text-[#374151]">{getCategoryLabel(s.id, locale)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </AnchoredDropdown>
            </div>
          </div>
        )}

        {/* Provincia + Canton - FULL-WIDTH stacked, exactly like every other filter
            (Categoria / Ordenar / Aseguradora). The old 2-column row made each box too
            narrow for "Todas las provincias"/"Todos los cantones" (overflow) and put the
            disabled-Canton faded border right next to Provincia - visually inconsistent. */}
        {/* Phones: service and place are changed in the search bar above, not twice (owner 2026-12-10, like Yelp). */}
        <div className={desktopOnly}>
          <label className={fieldLabel}>{t("filters.location")}</label>
          <div ref={locationFieldRef} className="relative">
            <input
              type="text"
              value={locationQuery}
              onChange={(e) => {
                const nextValue = e.target.value;
                setLocationQuery(nextValue);
                setLocationActiveIndex(-1);
                setLocationOpen(nextValue.trim().length >= 2);
                if (!nextValue.trim()) {
                  setProvince("");
                  setCanton("");
                  setAddressSuggestions([]);
                  applyFilters({ provincia: "", canton: "", lat: "", lng: "", ubicacion: "" });
                }
              }}
              onFocus={() => { void ensureMaps(); setLocationOpen(locationQuery.trim().length >= 2); }}
              onBlur={() => { locationBlurRef.current = setTimeout(() => setLocationOpen(false), 150); }}
              ref={locationInputRef}
              enterKeyHint={pistaUbicacion}
              onKeyDown={handleLocationKeyDown}
              placeholder={t("filters.locationPlaceholder")}
              role="combobox"
              aria-label={t("filters.location")}
              aria-expanded={locationOpen}
              aria-autocomplete="list"
              className="h-10 w-full rounded-xl border border-[#e5e7eb] bg-white pl-4 pr-9 text-base sm:text-sm text-[#162543] placeholder-[#9ca3af] transition hover:border-[#009FD9]/50 focus:border-[#009FD9] focus:outline-none focus:ring-2 focus:ring-[#009FD9]/20"
            />
            {locationQuery ? (
              <button
                type="button"
                onClick={clearLocation}
                className="absolute right-3 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-[#68778d] transition-colors hover:bg-[#f3f4f6] hover:text-[#374151]"
                aria-label={t("filters.clearLocation")}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
            <AnchoredDropdown
              anchorRef={locationFieldRef}
              open={locationOpen && locationQuery.trim().length >= 2}
              maxHeight={288}
            >
              <ul className="py-1" role="listbox">
                {!geoActive && (
                  <li>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setLocationOpen(false);
                        requestMyLocation();
                      }}
                      disabled={geoLoading}
                      className="flex w-full items-center gap-2.5 whitespace-nowrap border-b border-[#eef2f6] px-3.5 py-3 text-left text-sm font-semibold text-[#009FD9] transition-colors hover:bg-[#EBF5FB] disabled:opacity-60"
                    >
                      {geoLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
                      <span>{t("filters.nearMe")}</span>
                    </button>
                  </li>
                )}
                {locationSug.map((suggestion, i) => (
                  <li key={suggestion.type === "address" ? `address-${suggestion.placeId}` : locationSuggestionKey(suggestion)}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={i === locationActiveIndex}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => pickLocationOption(suggestion)}
                      className={`flex w-full flex-col px-3.5 py-2.5 text-left text-sm transition-colors ${i === locationActiveIndex ? "bg-[#EBF5FB]" : "hover:bg-[#f9fafb]"}`}
                    >
                      <span className="font-semibold text-[#162543]">{suggestion.label}</span>
                      {(suggestion.type === "address" ? suggestion.sublabel : locationSuggestionContext(suggestion)) && <span className="text-xs text-[#6b7280]">{suggestion.type === "address" ? suggestion.sublabel : locationSuggestionContext(suggestion)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </AnchoredDropdown>
          </div>
          {geoError && <span className="mt-1 block px-1 text-[11px] text-[#b45309]">{geoError}</span>}
        </div>

        {closable && showVideoFilter && phoneRows("attention", t("filters.attention"), [modalities[0] ?? ""], [
          { value: "", label: t("filters.attentionAny") },
          { value: "in_person", label: t("filters.attentionInPerson") },
          { value: "video", label: t("filters.attentionVideo") },
        ], chooseModality)}
        {showVideoFilter && (
          <div className={desktopOnly}>
            <label className={fieldLabel}>{t("filters.attention")}</label>
            <DesktopMultiSelect
              label={t("filters.attention")}
              emptyLabel={t("filters.attentionAny")}
              values={modalities}
              options={[
                { value: "in_person", label: t("filters.attentionInPerson") },
                { value: "video", label: t("filters.attentionVideo") },
              ]}
              onChange={(next) => {
                const nextModalities = next.filter(isSearchModality);
                setModalities(nextModalities);
                applyFilters({ modalidad: serializeMultiParam(nextModalities) });
              }}
            />
          </div>
        )}

        {closable && idiomasOfrecidos.length > 0 && phoneRows("language", t("filters.language"), [languages[0] ?? ANY_LANGUAGE], [
          { value: ANY_LANGUAGE, label: t("filters.anyLanguage") },
          ...idiomasOfrecidos.map((item) => ({ value: item.id, label: languageLabel(item.id, locale) })),
        ], chooseLanguage)}
        {idiomasOfrecidos.length > 0 && (
        <div className={desktopOnly}>
          <label className={fieldLabel}>{t("filters.language")}</label>
          <Select
            value={languages[0] ?? ANY_LANGUAGE}
            onValueChange={chooseLanguage}
          >
            {/* Con hijos explícitos el rótulo sale en el primer pintado; vacío,
                Radix no lo conoce hasta montar las opciones y el control nacía
                en blanco y se llenaba un instante después. */}
            <SelectTrigger className={FILTER_TRIGGER} aria-label={t("filters.language")}>
              <SelectValue>{languages[0] ? languageLabel(languages[0], locale) : t("filters.anyLanguage")}</SelectValue>
            </SelectTrigger>
            <SelectContent className={FILTER_CONTENT}>
              <SelectItem value={ANY_LANGUAGE}>{t("filters.anyLanguage")}</SelectItem>
              {idiomasOfrecidos.map((item) => (
                <SelectItem key={item.id} value={item.id}>{languageLabel(item.id, locale)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        )}

        {closable && showInsurerFilter && phoneRows("insurer", t("filters.insurer"), insurers,
          aseguradorasOfrecidas.map((item) => ({ value: item.id, label: item.label })),
          (value) => chooseInsurers(toggleMultiValue(insurers, value)), true)}
        {showInsurerFilter && (
        <div className={desktopOnly}>
          <label className={fieldLabel}>{t("filters.insurer")}</label>
          <DesktopMultiSelect
            label={t("filters.insurer")}
            emptyLabel={t("filters.anyInsurer")}
            values={insurers}
            options={aseguradorasOfrecidas.map((item) => ({ value: item.id, label: item.label }))}
            onChange={chooseInsurers}
          />
        </div>
        )}
      </div>
    </div>
  );
  if (sidebar) {
    return (
      <FiltersSidebar
        title={t("filters.title")}
        clear={panelCount > 0 || sortChanged ? <button type="button" onClick={clearPanel} data-filters-clear className="text-[13px] font-bold text-[#007fae] hover:underline">{t("filters.clearAll")}{panelCount > 0 ? ` (${panelCount})` : ""}</button> : undefined}
      >
        {panelBody}
      </FiltersSidebar>
    );
  }
  return panelBody;
}
