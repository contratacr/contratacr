"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { MapPin, X, Plus, Check, Search, Pencil, Trash2 } from "lucide-react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import { loadGoogleMaps } from "@/lib/maps/loader";
import { createMap, loadMapLibre, supportsWebGL, type MapLibreModule } from "@/lib/maps/maplibre";
import { PROVINCES, getCantonsByProvince, getCantonById, getProvinceById, matchProvinceCanton } from "@/lib/data/cr-geography";
import { AnchoredDropdown } from "@/components/ui/anchored-dropdown";
import { SelectMenu } from "@/components/ui/select-menu";
import { withHomeServiceScope, type HomeServiceScope } from "@/lib/location";
import { FilaInterruptor } from "@/components/ui/fila-interruptor";
import { isFixedWorkplace } from "@/lib/public-workplaces";
// Static on purpose (route CSS, not a runtime <link>): see src/lib/maps/maplibre-runtime.ts.
import "maplibre-gl/dist/maplibre-gl.css";

export type Workplace = {
  id: string;
  name: string;
  address: string;
  level?: "country" | "provincia" | "canton";
  homeService?: boolean;
  homeServicePaused?: boolean;
  showAddress?: boolean;
  receivesClients?: boolean;
  lat?: number;
  lng?: number;
  // Authoritative administrative areas - chosen by the pro in the selects. These
  // drive /buscar. The pin (lat/lng) is an OPTIONAL exact marker only; it never
  // changes the provincia/cantón the pro picked.
  provinciaId?: string;
  cantonId?: string;
};

interface WorkplacesPickerProps {
  mode?: "local" | "coverage" | "reference";
  value: Workplace[];
  onChange: (next: Workplace[]) => void;
  apiKey?: string;
  /** Map viewport height in px (default 200). */
  mapHeight?: number;
  extraPlaces?: {
    id: string;
    label: string;
    description?: string;
    icon?: ReactNode;
    onRemove?: () => void;
    removeLabel?: string;
  }[];
  extraActions?: ReactNode;
  /**
   * Tells the parent whether a NEW place (pin already placed) is still waiting
   * for "Guardar lugar". The parent form uses it to say what is missing instead
   * of the generic "choose a province and canton" error.
   */
  onDraftPendingChange?: (pending: boolean) => void;
}

type AddressPart = { types?: string[]; longText?: string; long_name?: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type GMaps = any;

// [lng, lat] (MapLibre order). The map shows with MapLibre + OpenFreeMap; Google is
// loaded ONLY for the address search box and to put an address to a dropped pin.
const COSTA_RICA_CENTER: [number, number] = [-83.7534, 9.7489];

function genId() {
  return `wp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Add one or more work zones - Uber/Airbnb style: the STRUCTURED field comes
 * first (provincia -> cantón, the authoritative data used by search), then an
 * OPTIONAL map pin refines the exact spot. The pin only stores lat/lng; it never
 * re-asks or overrides the provincia/cantón the pro already chose. Multiple zones
 * are supported; each is listed and removable.
 */
export function WorkplacesPicker({ value, onChange, apiKey, mapHeight = 200, extraPlaces = [], extraActions, mode, onDraftPendingChange }: WorkplacesPickerProps) {
  const t = useTranslations("workplacesPicker");
  const locale = useLocale();
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<MapLibreMap | null>(null);
  const libRef = useRef<MapLibreModule | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const [mapFailed, setMapFailed] = useState(false);
  const [mapAttempt, setMapAttempt] = useState(0);
  // Hint under the selects when the address could not fill provincia/cantón.
  const [areaHint, setAreaHint] = useState<string | null>(null);
  const valueRef = useRef<Workplace[]>(value);

  // Address search - OUR OWN standard input + dropdown (NOT the Google
  // `gmp-place-autocomplete` web component, whose shadow-DOM input draws its own
  // border we can't remove -> a double border). Suggestions come from the
  // `AutocompleteSuggestion` data API (same one the homepage hero uses), so the
  // field uses the app's standard input chrome with ONE clean border.
  const mapsReadyRef = useRef(false);
  const googleRequestRef = useRef<Promise<boolean> | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sessionTokenRef = useRef<any>(null);
  const addrFieldRef = useRef<HTMLDivElement>(null);
  const [addrQuery, setAddrQuery] = useState("");
  const [addrSug, setAddrSug] = useState<{ placeId: string; label: string }[]>([]);
  const [addrOpen, setAddrOpen] = useState(false);

  // Draft for the zone being added: provincia/cantón (+ optional pin). The exact
  // place SEARCH now lives inside the map option (no separate "name" field).
  const [editingId, setEditingId] = useState<string | null>(null);
  const [province, setProvince] = useState("");
  const [canton, setCanton] = useState("");
  const [avisoRepetido, setAvisoRepetido] = useState<string | null>(null);
  const [showMap, setShowMap] = useState(false);
  // The draft form is shown while adding; once a zone is committed it collapses
  // behind an explicit "+ Agregar otra ubicación" action so the flow is clear.
  const [adding, setAdding] = useState(mode === "local" ? false : value.length + extraPlaces.length === 0);
  const [draftPin, setDraftPin] = useState<{ lat: number; lng: number; address: string } | null>(null);
  const draftPinRef = useRef<typeof draftPin>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const cantons = getCantonsByProvince(province);
  const effectiveKey = apiKey ?? process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";
  const homeService = value.some(wp => wp.homeService !== false && (wp.level === "country" || wp.level === "provincia" || wp.cantonId));
  const baseProvinces = [...new Set(value.filter(wp => wp.provinciaId && wp.cantonId).map(wp => wp.provinciaId!))];
  const visiblePlaces = value.filter(wp => wp.level !== "country" && (mode === 'local' ? isFixedWorkplace(wp) && wp.receivesClients !== false : mode === 'coverage' ? !!wp.cantonId && wp.homeService !== false : true));
  const addedCount = visiblePlaces.length + extraPlaces.length;
  const showAddForm = adding || addedCount === 0;
  const isLocal = mode === "local";
  // A local place IS its pin (without coordinates it is not a place clients can
  // visit), so for "local" the address search + map are open as soon as the form
  // is. Other modes keep the pin behind its link.
  const mapOpen = isLocal ? showAddForm : showMap;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function getMaps(): any {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (window as any).google?.maps;
  }

  // Google Places/Geocoder on demand: when the pro focuses the address box or
  // drops a pin (to name the address). Showing the map never loads Google.
  function ensureGoogle(): Promise<boolean> {
    if (!effectiveKey) return Promise.resolve(false);
    if (!googleRequestRef.current) {
      googleRequestRef.current = loadGoogleMaps(effectiveKey)
        .then(() => { mapsReadyRef.current = true; return true; })
        .catch(() => { googleRequestRef.current = null; return false; });
    }
    return googleRequestRef.current;
  }

  async function reverseGeocode(lat: number, lng: number): Promise<{ address: string; parts?: AddressPart[] }> {
    if (!(await ensureGoogle())) return { address: "" };
    const maps = getMaps();
    if (!maps?.Geocoder) return { address: "" };
    return new Promise((resolve) => {
      try {
        new maps.Geocoder().geocode({ location: { lat, lng } }, (results: GMaps, status: string) => {
          const ok = status === "OK" && results?.[0];
          resolve(ok ? { address: results[0].formatted_address as string, parts: results[0].address_components } : { address: "" });
        });
      } catch { resolve({ address: "" }); }
    });
  }

  // Pin first (instant feedback), then the address and, for a local place, the
  // provincia/cantón it is in once the geocoder answers.
  function pinAndName(lat: number, lng: number) {
    onPinPlaced(lat, lng, "");
    void reverseGeocode(lat, lng).then(({ address, parts }) => {
      const current = draftPinRef.current;
      if (!current || current.lat !== lat || current.lng !== lng) return;
      if (address) onPinPlaced(lat, lng, address);
      fillAreaFrom(parts);
    });
  }

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(() => {
    draftPinRef.current = draftPin;
  }, [draftPin]);

  const draftPending = isLocal && showAddForm && !editingId && !!draftPin;
  useEffect(() => {
    onDraftPendingChange?.(draftPending);
  }, [draftPending, onDraftPendingChange]);
  useEffect(() => () => onDraftPendingChange?.(false), [onDraftPendingChange]);

  // The address (search, map tap or "use my location") says which provincia and
  // cantón it is in: fill both selects so nobody has to pick them again. If the
  // address cannot be matched the selects stay as they are and a hint says so.
  function fillAreaFrom(parts: AddressPart[] | undefined) {
    if (!isLocal) return;
    const pick = (type: string) => {
      const part = (parts ?? []).find((c) => c.types?.includes(type));
      return (part?.longText ?? part?.long_name) as string | undefined;
    };
    const { provinceId, cantonId } = matchProvinceCanton(pick("administrative_area_level_1"), pick("administrative_area_level_2"));
    if (!provinceId) { setAreaHint(t("areaNotDetected")); return; }
    setProvince(provinceId);
    setCanton(cantonId ?? "");
    setAreaHint(cantonId ? null : t("cantonNotDetected"));
  }

  function commitWorkplace() {
    // Sin provincia no hay nada que agregar. «Todo Costa Rica» es el
    // interruptor de abajo, que se SUMA a las zonas; aquí ya no se agrega.
    if (!province || !canton) return;
    const pin = mode === 'coverage' || mode === 'reference' ? null : canton ? draftPinRef.current : null;
    if (mode === 'local' && !pin) { setAvisoRepetido(t('localPinRequired')); return; }
    const cantonName = getCantonById(canton)?.name ?? "";
    const provinceName = getProvinceById(province)?.name ?? "";
    const readable = canton
      ? [cantonName, provinceName].filter(Boolean).join(", ")
      : t("wholeProvinceName", { province: provinceName });
    // El mismo lugar dos veces no es un lugar más. Sin esto, pulsar «Agregar
    // toda la provincia» con Alajuela ya en la lista metía un segundo chip
    // idéntico, y quien lo pulsaba no sabía si había pasado algo. Se avisa y
    // no se agrega (un punto en el mapa sí distingue: es otra dirección).
    const referencePlace = mode === "coverage" && valueRef.current.find(w => w.provinciaId === province && w.cantonId === canton && !isFixedWorkplace(w) && w.homeService === false);
    if (referencePlace && !editingId) {
      onChange(valueRef.current.map(w => w.id === referencePlace.id ? { ...w, homeService: true } : w));
      setProvince(""); setCanton(""); setAdding(false);
      return;
    }
    const repetido = !pin && valueRef.current.some((wp) => {
      const w = wp as { id?: string; provinciaId?: string; cantonId?: string; lat?: number | null };
      return w.id !== editingId && w.provinciaId === province && (w.cantonId ?? "") === (canton || "") && w.lat == null;
    });
    if (repetido) {
      setAvisoRepetido(readable);
      window.setTimeout(() => setAvisoRepetido(null), 2500);
      return;
    }
    onChange([
      ...valueRef.current.filter(w => w.id !== editingId),
      {
        id: editingId || genId(),
        receivesClients: mode === "local" ? true : mode === "reference" ? false : undefined,
        name: readable,
        homeService: mode === "reference" ? false : mode === "coverage" ? true : mode === "local" ? (editingId ? valueRef.current.find(w => w.id === editingId)?.homeService : false) : editingId ? valueRef.current.find(w => w.id === editingId)?.homeService : valueRef.current.length === 0 ? true : homeService,
        address: pin?.address || "",
        lat: pin?.lat,
        lng: pin?.lng,
        level: canton ? "canton" : "provincia",
        provinciaId: province,
        cantonId: canton || undefined,
      },
    ]);
    setEditingId(null);
    setProvince("");
    setCanton("");
    setDraftPin(null);
    setShowMap(false);
    setAdding(false);
    setAddrQuery("");
    setAddrSug([]);
    setAddrOpen(false);
    setAreaHint(null);
  }
  // A pin placed via search / map click / current location -> just stores lat/lng.
  // It does NOT touch provincia/cantón (the selects are the source of truth).
  function onPinPlaced(lat: number, lng: number, address: string) {
    setGeoError(null);
    // The ref moves with the tap, not one render later: pinAndName() compares the geocoder's answer with it, and an
    // answer that arrived before React re-rendered (a cached or fast geocoder) was dropped as stale, so provincia and
    // cantón stayed empty without any hint.
    draftPinRef.current = { lat, lng, address };
    setDraftPin({ lat, lng, address });
  }

  function removeWorkplace(id: string) {
    if (editingId === id) { setEditingId(null); setAdding(false); }
    const next = mode === "coverage" && valueRef.current.some(w => w.id === id && isFixedWorkplace(w)) ? valueRef.current.map(w => w.id === id ? { ...w, homeService: false } : w) : valueRef.current.filter((w) => w.id !== id);
    onChange(next);
    if (next.length + extraPlaces.length === 0) setAdding(true);
  }

  function toggleMap() {
    if (showMap) {
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
      setAddrQuery("");
      setAddrSug([]);
      setAddrOpen(false);
    }
    setShowMap(!showMap);
  }

  function renderMarkers() {
    const lib = libRef.current;
    const map = mapInstanceRef.current;
    if (!lib || !map) return;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];
    const bounds = new lib.LngLatBounds();
    let count = 0;
    const pins = [
      ...valueRef.current.filter((w) => w.lat != null && w.lng != null).map((w) => ({ lat: w.lat!, lng: w.lng!, title: w.name, draft: false })),
      ...(draftPinRef.current ? [{ lat: draftPinRef.current.lat, lng: draftPinRef.current.lng, title: t("pinPlaced"), draft: true }] : []),
    ];
    for (const p of pins) {
      const marker = new lib.Marker({ color: p.draft ? "#009FD9" : "#162543" }).setLngLat([p.lng, p.lat]).addTo(map);
      const el = marker.getElement();
      el.setAttribute("role", "img");
      el.setAttribute("aria-label", p.title);
      el.removeAttribute("tabindex");
      markersRef.current.push(marker);
      bounds.extend([p.lng, p.lat]);
      count++;
    }
    // MapLibre zoom = Google zoom − 1 (the previous map used 15 for one pin).
    if (count === 1) {
      map.jumpTo({ center: [pins[0].lng, pins[0].lat], zoom: 14 });
    } else if (count > 1) {
      map.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: 0 });
    }
  }

  // Picking an address suggestion -> resolve its lat/lng + formatted address and
  // drop the pin (same outcome the old web component produced). The provincia/
  // cantón selects stay the source of truth; the pin is just the exact marker.
  async function selectAddress(placeId: string, label: string) {
    setAddrOpen(false);
    setAddrQuery(label);
    setAddrSug([]);
    try {
      const maps = getMaps();
      const place = new maps.places.Place({ id: placeId });
      await place.fetchFields({ fields: ["location", "formattedAddress", "addressComponents"] });
      const loc = place.location;
      if (!loc) return;
      const lat = typeof loc.lat === "function" ? loc.lat() : loc.lat;
      const lng = typeof loc.lng === "function" ? loc.lng() : loc.lng;
      mapInstanceRef.current?.jumpTo({ center: [lng, lat], zoom: 14 });
      onPinPlaced(lat, lng, place.formattedAddress || label);
      fillAreaFrom(place.addressComponents);
      sessionTokenRef.current = null; // end the Places session after a selection
    } catch { /* keep the typed label; the map click still works */ }
  }

  function initMap(lib: MapLibreModule) {
    if (!mapRef.current || mapInstanceRef.current) return;
    libRef.current = lib;
    const first = value.find((w) => w.lat != null && w.lng != null);
    const map = createMap(lib, mapRef.current, {
      language: locale,
      center: first ? [first.lng!, first.lat!] : COSTA_RICA_CENTER,
      zoom: first ? 13 : 7,
      // Inside a long form: one finger scrolls the page, two fingers move the map
      // (Ctrl/⌘ + wheel on desktop), so the map never traps the scroll.
      cooperativeGestures: true,
    });
    map.addControl(new lib.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new lib.FullscreenControl(), "top-right");
    mapInstanceRef.current = map;

    map.on("click", (e) => {
      const { lat, lng } = e.lngLat;
      pinAndName(lat, lng);
    });

    renderMarkers();
  }

  function useMyLocation() {
    setGeoError(null);
    if (!navigator.geolocation) { setGeoError(t("geoUnsupported")); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        mapInstanceRef.current?.jumpTo({ center: [lng, lat], zoom: 14 });
        setLocating(false);
        pinAndName(lat, lng);
      },
      () => { setGeoError(t("geoFailed")); setLocating(false); },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  // Initialize the map only once the optional refinement is opened (the container
  // doesn't exist until then). On CLOSE, drop the map instance + clear the search.
  useEffect(() => {
    if (!mapOpen) {
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
      return;
    }
    let cancelled = false;
    loadMapLibre()
      .then((lib) => {
        if (cancelled) return;
        if (!supportsWebGL()) { setMapFailed(true); return; }
        initMap(lib);
      })
      .catch(() => { if (!cancelled) setMapFailed(true); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapOpen, mapAttempt]);

  useEffect(() => () => { mapInstanceRef.current?.remove(); mapInstanceRef.current = null; }, []);

  useEffect(() => {
    renderMarkers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, draftPin]);

  // Debounced Costa Rica address predictions (new AutocompleteSuggestion API).
  // Best-effort: any failure just leaves the map click + "use my location" working.
  useEffect(() => {
    const q = addrQuery.trim();
    if (q.length < 3) return;
    const id = setTimeout(async () => {
      try {
        await ensureGoogle();
        const maps = getMaps();
        if (!mapsReadyRef.current || !maps?.places?.AutocompleteSuggestion) { setAddrSug([]); return; }
        if (!sessionTokenRef.current) sessionTokenRef.current = new maps.places.AutocompleteSessionToken();
        const { suggestions } = await maps.places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: q, includedRegionCodes: ["cr"], sessionToken: sessionTokenRef.current,
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const items = (suggestions ?? []).map((s: any) => s.placePrediction).filter(Boolean).slice(0, 5).map((p: any) => ({
          placeId: p.placeId as string, label: (p.text?.text ?? p.text ?? "").toString(),
        })).filter((a: { placeId: string; label: string }) => a.placeId && a.label);
        setAddrSug(items);
      } catch { setAddrSug([]); }
    }, 250);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addrQuery]);

  // Address search + "use my location" + map + the placed-pin chip.
  const mapPanel = (
            <div className="flex flex-col gap-2">
              {/* Address search -> drops the pin. OUR standard input (single border
                  matching the section's other fields) + the app's shared dropdown. */}
              {effectiveKey && <div ref={addrFieldRef} className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#68778d]" />
                <input
                  type="text"
                  value={addrQuery}
                  onChange={(e) => {
                    const next = e.target.value;
                    setAddrQuery(next);
                    setAddrOpen(true);
                    if (next.trim().length < 3) setAddrSug([]);
                  }}
                  onFocus={() => { void ensureGoogle(); if (addrSug.length > 0) setAddrOpen(true); }}
                  onBlur={() => setTimeout(() => setAddrOpen(false), 150)}
                  placeholder={t("searchPlaceholder")}
                  aria-label={t("searchPlaceholder")}
                  className="h-11 w-full rounded-xl border border-[#e5e7eb] bg-white pl-9 pr-3 text-sm text-[#162543] placeholder:text-[#68778d] focus:outline-none focus:ring-2 focus:ring-[#009FD9] focus:border-transparent transition-all"
                />
                <AnchoredDropdown anchorRef={addrFieldRef} open={addrOpen && addrSug.length > 0} maxHeight={240}>
                  <ul className="py-1">
                    {addrSug.map((a) => (
                      <li key={a.placeId}>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => selectAddress(a.placeId, a.label)}
                          className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-[#374151] hover:bg-[#EBF5FB]"
                        >
                          <MapPin className="h-4 w-4 shrink-0 text-[#009FD9]" />
                          <span className="break-words">{a.label}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </AnchoredDropdown>
              </div>}
              <button type="button" onClick={useMyLocation} disabled={locating} className="self-start inline-flex items-center gap-1.5 text-sm font-medium text-[#009FD9] hover:underline disabled:opacity-60">
                <MapPin className="h-4 w-4" />
                {locating ? t("locating") : t("useMyLocation")}
              </button>
              {geoError && <p className="text-xs text-amber-600">{geoError}</p>}
              <div className="relative rounded-xl overflow-hidden border border-[#e5e7eb]" style={{ height: mapHeight }} data-workplaces-map="maplibre">
                <div ref={mapRef} className="w-full h-full" role="region" aria-label={t("mapPointTitle")} />
              </div>
              {draftPin && (
                <div className="flex items-center gap-2 rounded-xl border border-[#bbf7d0] bg-[#f0fdf4] px-3 py-2 text-xs text-[#166534]">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span className="flex-1 min-w-0 break-words">{draftPin.address || t("pinPlaced")}</span>
                  <button type="button" onClick={() => setDraftPin(null)} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 font-semibold text-[#b91c1c] shadow-sm ring-1 ring-[#fecaca] transition-colors hover:bg-red-50 hover:ring-red-200">
                    <X className="h-3.5 w-3.5" />
                    {t("clearPin")}
                  </button>
                </div>
              )}
            </div>
  );

  return (
    <div className="flex flex-col gap-3.5">
      {/* Added zones - listed FIRST, above the add-another-location form. */}
      {addedCount > 0 && (
        <div className={mode === "local" ? "overflow-hidden rounded-xl border border-[#e5e7eb] bg-white" : "flex flex-col gap-2.5"}>
          {/* «Todo el país» no se lista como lugar: es cobertura y ya lo dice su
              interruptor. Listado aquí parecía cumplir el lugar obligatorio y el
              formulario igual pedía uno («Falta tu lugar de trabajo»). */}
          {visiblePlaces.map((wp, index) => (
            <div key={wp.id} className={mode === "local" ? `bg-white px-4 py-3 ${index ? "border-t border-[#e5e7eb]" : ""}` : "rounded-xl border border-[#e5e7eb] bg-white p-4"}>
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f1f8fb] text-[#009FD9]"><MapPin size={20}/></span>
                <div className="min-w-0 flex-1">
                  {/* EL NOMBRE COMPARTE FILA CON LAS ACCIONES; LA DIRECCIÓN NO.
                      Con «Editar ubicación» y la X al lado de todo el texto, la
                      dirección quedaba en una columna angosta y bajaba palabra
                      por palabra. El nombre es corto; la dirección va debajo,
                      con todo el ancho de la tarjeta. */}
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 break-words pt-2 text-sm font-semibold leading-5 text-[#162543]">{wp.name}</p>
                    {mode === "local" && <div className="-mr-2 flex shrink-0 items-center">
                      <button type="button" title={t("editPlace")} aria-label={t("editPlace")} className="grid h-9 w-9 place-items-center rounded-full text-[#0089bb] hover:bg-[#f1f8fb]" onClick={() => { setEditingId(wp.id); setProvince(wp.provinciaId || ''); setCanton(wp.cantonId || ''); setDraftPin(isFixedWorkplace(wp) ? { lat: wp.lat!, lng: wp.lng!, address: wp.address } : null); setShowMap(isFixedWorkplace(wp)); setAdding(true); }}><Pencil className="h-4 w-4"/></button>
                      <button type="button" title={t("removePlace")} aria-label={`${t("removePlace")}: ${wp.name}`} className="grid h-9 w-9 place-items-center rounded-full text-[#a12828] hover:bg-red-50" onClick={() => removeWorkplace(wp.id)}><Trash2 className="h-4 w-4"/></button>
                    </div>}
                  </div>
                  {mode !== "coverage" && wp.address && isFixedWorkplace(wp) && <p className="mt-0.5 break-words text-[13px] leading-5 text-[#64748b]">{wp.address}</p>}
                </div>
              </div>
              {/* SIN «MOSTRAR DIRECCIÓN». Un lugar donde se reciben clientes
                  siempre muestra su dirección (y Maps/Waze): ocultarla dejaba
                  un local al que nadie podía llegar. */}
              {mode !== "local" && <div className="mt-1 flex flex-wrap items-center gap-x-5">
                {wp.cantonId && mode !== "coverage" && <button type="button" className="min-h-11 text-sm font-semibold text-[#0089bb]" onClick={() => { setEditingId(wp.id); setProvince(wp.provinciaId || ''); setCanton(wp.cantonId || ''); setDraftPin(isFixedWorkplace(wp) ? { lat: wp.lat!, lng: wp.lng!, address: wp.address } : null); setShowMap(isFixedWorkplace(wp)); setAdding(true); }}>{t("editPlace")}</button>}
                <button type="button" className="min-h-11 text-sm font-medium text-[#a12828]" onClick={() => removeWorkplace(wp.id)}>{t("removePlace")}</button>
              </div>}
            </div>
          ))}
          {extraPlaces.map((place) => (
            <div key={place.id} className="flex items-center gap-3 rounded-2xl border border-[#dbe7ef] bg-[#f8fcff] px-4 py-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full ccr-caja-icono-plana">
                {place.icon ?? <MapPin className="h-4 w-4" />}
              </span>
              <div className="flex-1 min-w-0">
                <p className="break-words text-sm font-bold text-[#162543]">{place.label}</p>
                {place.description && <p className="mt-0.5 break-words text-xs font-medium text-[#64748b]">{place.description}</p>}
              </div>
              {place.onRemove && (
                <button
                  type="button"
                  onClick={place.onRemove}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#68778d] transition-colors hover:bg-red-50 hover:text-red-500"
                  aria-label={place.removeLabel ?? t("removePlace")}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}


      {/* Add-another-location form - the COMPLETE group BELOW the list, in order:
          provincia -> cantón -> optional map pin -> "Agregar esta ubicación". Shown
          while adding; collapses behind "Agregar otra ubicación" after a commit. */}
      {showAddForm && (
      <div className={mode === "local" ? "flex flex-col gap-3 rounded-xl border border-[#dbe7ef] bg-[#f8fcff] p-4" : "flex flex-col gap-3"}>
      {mode === "local" && <div className="flex items-center justify-between gap-2"><p className="text-sm font-bold text-[#162543]">{editingId ? t("editPlace") : addedCount > 0 ? t("addAnotherPlace") : t("addFirstPlace")}</p>{addedCount > 0 && !editingId && <button type="button" onClick={() => { setAdding(false); setProvince(""); setCanton(""); setDraftPin(null); setShowMap(false); }} className="min-h-11 px-2 text-sm font-semibold text-[#64748b]">{t("cancelAdd")}</button>}</div>}
      {/* 2 - Exact pin. LOCAL: open from the start, above the selects (the
             address fills them). Other modes: optional, behind a link. */}
      {isLocal ? (
        !mapFailed ? (
          <div className="flex flex-col gap-2">
            <p className="text-[13px] leading-5 text-[#52627a]">{t("localMapLead")}</p>
            {mapPanel}
          </div>
        ) : (
          <div className="flex flex-col items-start gap-2">
            <p className="text-sm text-[#52627a]">{t("mapFailed")}</p>
            <button type="button" onClick={() => { setMapFailed(false); setMapAttempt((n) => n + 1); }} className="inline-flex min-h-11 items-center rounded-full bg-[#e8f7fd] px-4 text-sm font-bold text-[#0089bb]">{t("retryMap")}</button>
          </div>
        )
      ) : null}

      {/* 1 - Structured field: provincia -> cantón (authoritative for search).
          Polished popover dropdowns (shared SelectMenu). SIDE-BY-SIDE
          (provincia | cantón). For LOCAL they are filled from the address. */}
      <div className="grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
        <SelectMenu
          value={province}
          onChange={(v) => { setProvince(v); setCanton(""); setAreaHint(null); }}
          label={<>{t("provincePlaceholder")} <span className="text-red-500">*</span></>}
          placeholder={t("provincePlaceholder")}
          className="[&>button]:h-11 [&>button]:rounded-xl [&>button]:border-[#e5e7eb] [&>button]:bg-white [&>button]:pl-3.5 [&>button]:pr-8 [&>button]:shadow-none [&>button>span]:text-[13px] sm:[&>button>span]:text-sm"
          // SOLO provincias. «Todo Costa Rica» vivía aquí, como si fuera una
          // provincia más, y la gente lo elegía EN LUGAR de poner su zona: 63
          // de 288 perfiles terminaron sin provincia ni cantón y quedaron
          // fuera de toda búsqueda por lugar (medido). Ahora es un
          // interruptor aparte, abajo, que se SUMA a las zonas.
          options={PROVINCES.map((p) => ({ value: p.id, label: p.name }))}
        />
        <SelectMenu
          value={canton}
          onChange={(v) => { setCanton(v); setAreaHint(null); }}
          disabled={!province}
          label={<>{t("cantonLabel")} <span className="text-red-500">*</span></>}
          placeholder={t("cantonLabel")}
          className="[&>button]:h-11 [&>button]:rounded-xl [&>button]:border-[#e5e7eb] [&>button]:bg-white [&>button]:pl-3.5 [&>button]:pr-8 [&>button]:shadow-none [&>button>span]:text-[13px] sm:[&>button>span]:text-sm"
          options={[
            ...cantons.map((c) => ({ value: c.id, label: c.name })),
          ]}
        />
      </div>
      {areaHint && <p role="status" className="text-xs font-medium text-[#b45309]">{areaHint}</p>}

      {!isLocal && !mode && canton && !mapFailed ? (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={toggleMap}
            aria-expanded={showMap}
            className="self-start inline-flex min-h-11 max-w-full items-center gap-1.5 whitespace-nowrap text-[13px] font-semibold text-[#009FD9] transition-colors hover:text-[#0089bb] hover:underline cursor-pointer"
          >
            <MapPin className="h-4 w-4 shrink-0" />
            <span>{draftPin ? t("changeMapPoint") : t("mapPointTitle")}</span>
            {draftPin && !showMap && <Check className="h-3.5 w-3.5 text-[#16a34a]" />}
          </button>
          {showMap && mapPanel}
        </div>
      ) : (
        !isLocal && !mode && canton && <p className="text-xs text-[#68778d]">{t("mapUnavailableShort")}</p>
      )}

      {/* 3 - Guardar ESTE lugar. LOCAL: el botón principal, a todo el ancho, en
             cuanto hay punto + provincia + cantón (sin guardar, «Continuar» no
             lo ve). Otros modos: el botón pequeño de siempre. */}
      {isLocal && draftPin && province && canton ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-[#52627a]">{t("localSaveHint")}</p>
          <button
            type="button"
            onClick={commitWorkplace}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#009FD9] px-5 text-[15px] font-bold text-white shadow-sm transition-colors hover:bg-[#0089bb]"
          >
            <Check className="h-4 w-4" /> {editingId ? t("savePlace") : t("addThisPlace")}
          </button>
        </div>
      ) : !isLocal && province && canton ? (
        <button
          type="button"
          onClick={commitWorkplace}
          className="self-start inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#e8f7fd] px-3.5 text-sm font-bold text-[#0089bb] transition-colors hover:bg-[#d8f1fb]"
        >
          <Plus className="h-4 w-4" /> {editingId ? t("savePlace") : canton ? t("addThisPlace") : t("addWholeProvince")}
        </button>
      ) : null}
      {editingId && <button type="button" className="min-h-11 self-start text-sm font-semibold text-[#68778d]" onClick={() => { setEditingId(null); setAdding(false); setProvince(''); setCanton(''); setDraftPin(null); setShowMap(false); }}>{t("cancelEdit")}</button>}
      {avisoRepetido && (
        <p role="status" className="text-xs font-semibold text-[#0089bb]">{avisoRepetido === t("localPinRequired") ? avisoRepetido : t("yaAgregado")}</p>
      )}
      </div>
      )}

      {/* Agregar otro lugar (solo con el borrador cerrado). */}
      {!showAddForm && (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="inline-flex min-h-10 w-fit items-center gap-1.5 rounded-full px-1 text-sm font-bold text-[#009FD9] transition-colors hover:text-[#0089bb]"
        >
          <Plus className="h-4 w-4" /> {t("addAnotherPlace")}
        </button>
      )}

      {/* En «local» este bloque queda vacío: sin él no sobra un hueco debajo de «Agregar otro lugar». */}
      {(mode !== "local" || extraActions) && <div className="flex w-full flex-col gap-3 pt-2">
        {!mode && <FilaInterruptor
          estirar
          titulo={t("homeServiceTitle")}
          checked={homeService}
          onChange={enabled => {
            const bases = withHomeServiceScope(valueRef.current, "cantons", { country: "", province: () => "" });
            onChange(bases.map(wp => ({ ...wp, homeService: enabled })));
          }}
        />}
        {(mode === "coverage" || !mode) && homeService && <SelectMenu
          label={t("homeServiceScope")}
          value={value.some(wp => wp.level === "country" && wp.homeService !== false) ? "country" : value.some(wp => wp.level === "provincia" && !wp.cantonId && wp.homeService !== false) ? "province" : "cantons"}
          options={[
            { value: "cantons", label: t("selectedCantons", { count: new Set(value.filter(wp => wp.cantonId).map(wp => wp.cantonId)).size }) },
            { value: "province", label: t("provinceScope", { count: baseProvinces.length }) },
            { value: "country", label: t("countryScope") },
          ]}
          disabled={baseProvinces.length === 0}
          onChange={scope => {
            // Broad scopes include the narrower scopes; persist one scope only.
            // Keep every declared canton and exact address when changing scope.
            onChange(withHomeServiceScope(valueRef.current, scope as HomeServiceScope, {
              country: t("wholeCountryName"),
              province: id => t("wholeProvinceName", { province: getProvinceById(id)?.name ?? "" }),
            }));
          }}
        />}
        {extraActions}
      </div>}
    </div>
  );
}
