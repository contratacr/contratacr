"use client";

// Service-search map (/buscar, /servicios/…): MapLibre GL + OpenFreeMap, replacing
// the former Google Maps panel (google-map-panel.tsx) with the same props and
// behaviour: round category pins with their name underneath (pins.ts), pin↔card highlight, hover mini-card on
// computers, the swipeable pin card on phones (map-result-carousel.tsx), fit to results, focus on the chosen
// canton/province and «Buscar en esta zona».
// MapLibre itself is imported on demand (src/lib/maps/maplibre.ts), so it never
// weighs on the first paint of the result list, and Google is not loaded here.

import { soloNavegador } from "@/lib/solo-navegador";
import { withBar } from "@/components/layout/tap-feedback";
import { VERIFIED_SEAL_SVG } from "@/lib/verified-seal";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ponerFotoDelMapa } from "@/lib/maps/foto-del-mapa";
import { useTranslations } from "next-intl";
import { VerificationExplanation } from "@/components/ui/verification-info";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { useRouter } from "next/navigation";
import { Loader2, MapPin, RefreshCw } from "lucide-react";
import type { LngLatBounds, Map as MapLibreMap, Marker, NavigationControl, FullscreenControl } from "maplibre-gl";
import { createMap, enCostaRica, loadMapLibre, paddingBox, recortarACostaRica, sheetAwarePadding, supportsWebGL, syncStatusStripColor, zoomForSheet, type MapLibreModule } from "@/lib/maps/maplibre";
import { areaView } from "@/lib/maps/cr-area-centers";
import { APP_RESUME_EVENT } from "@/lib/app-events";
import { filtrosDeRuta, rutaDeBusqueda } from "@/lib/buscar-url";
import { esServicioDelCatalogo } from "@/lib/data/categories";
// Static on purpose (route CSS, not a runtime <link>): see src/lib/maps/maplibre-runtime.ts.
import "maplibre-gl/dist/maplibre-gl.css";
import { PIN_CSS, PIN_POPUP_OFFSET, PIN_RADIUS, attachPinLabels, desbordeDeFicha, esc, initials, roundPinEl, type LabeledPin } from "@/lib/maps/pins";
import { MapResultCarousel, PlaceActionButton, isMapCardOpen, type MapCardItem } from "@/components/maps/map-result-carousel";
import { DirectChatLauncher } from "@/components/professionals/direct-chat-launcher";
import { ContactButton } from "@/components/professionals/contact-button";
import { ContactPaused } from "@/components/professionals/contact-paused";
import { servicioEnPantalla } from "@/lib/search/servicio-buscado";
import { SolicitarCotizacion } from "@/components/professionals/solicitar-cotizacion";
import { acceptsRequests } from "@/lib/data/accepts-requests";
import { useSiteFeatures } from "@/components/site-features";
import { getCategoryLabel } from "@/lib/data/categories";
import { LOCATE_ME_EVENT, attachUserLocation } from "@/lib/maps/user-location";
import { BUSCANDO_EN_LA_ZONA, MAPA_NO_DISPONIBLE, hayPedido, tomarPedido } from "@/lib/maps/pedidos-al-mapa";
// Type only: the icon renderer (and section-visuals) loads on demand with the map, never in the first paint.
import type { PinIconKey } from "@/lib/maps/pin-glyphs";
import { formatBusinessName, nombreVisible } from "@/lib/display-name";
/** Map cards and pins: a business keeps its whole name (only case-normalized); a person shows first name + first surname. */
// BACK TO THE SAME MAP (owner 2026-12-21, iPhone app): the camera the person left by panning or zooming is kept per
// results address; coming back to that address by the history (back arrow, edge swipe) puts the map there again
// instead of re-fitting it to the results. A new visit (a link, a new search) still fits the results.
const CLAVE_CAMARA = "ccr:mapa-camara";
type CamaraGuardada = { k: string; lng: number; lat: number; z: number };
let ultimoPopstate = -Infinity;
if (typeof window !== "undefined") window.addEventListener("popstate", () => { ultimoPopstate = performance.now(); });
const claveDeCamara = () => window.location.pathname + window.location.search;
function guardarCamara(map: MapLibreMap) {
  try {
    const c = map.getCenter();
    sessionStorage.setItem(CLAVE_CAMARA, JSON.stringify({ k: claveDeCamara(), lng: c.lng, lat: c.lat, z: map.getZoom() } satisfies CamaraGuardada));
  } catch { /* sin almacenamiento: el mapa vuelve encuadrado en los resultados */ }
}
function camaraAlVolver(): CamaraGuardada | null {
  if (performance.now() - ultimoPopstate > 4000) return null;
  try {
    const d = JSON.parse(sessionStorage.getItem(CLAVE_CAMARA) || "null") as CamaraGuardada | null;
    return d && d.k === claveDeCamara() && Number.isFinite(d.lng) && Number.isFinite(d.lat) && Number.isFinite(d.z) ? d : null;
  } catch { return null; }
}

const mapCardName = (pro: { kind?: string; fullName: string; businessName?: string | null }) => (pro.kind === "business" ? formatBusinessName(pro.fullName) : nombreVisible(pro.fullName, pro.businessName)) || pro.fullName;

export interface MapProfessional {
  id: string;
  /** Canonical professional id (the pin id may carry a workplace suffix). The
   *  card↔pin highlight + numbering both key off this. */
  proId?: string;
  slug: string;
  fullName: string;
  businessName?: string;
  publicBusinessNameOnly?: boolean;
  avatarUrl?: string | null;
  ratingAvg: number;
  reviewCount: number;
  categoryLabel?: string;
  /** Profession labels for the popup (already localized). */
  professions?: string[];
  /** True → the brand-blue "Verificado" pill in the popup (matches the profile badge). */
  verified?: boolean;
  hourlyRate?: number | null;
  /** Pre-formatted "from" price for the popup (e.g. "₡10 000 /hora"). */
  priceLabel?: string | null;
  popupMetricLabel?: string | null;
  provinceName?: string;
  lat?: number | null;
  lng?: number | null;
  /** "business" = a directory business mixed into the results (opens its page). */
  kind?: "business";
  href?: string;
  /** Phone pin card: calls are allowed (the flag only), and the services of the profile. */
  canCall?: boolean;
  serviceIds?: string[];
  /** Phone pin card: a WhatsApp number exists (the flag only, never the number), a real photo, «distance • zone». */
  hasWhatsapp?: boolean;
  /** The contact rests for now: the card says so instead of its buttons. */
  contactPaused?: boolean;
  photoUrl?: string | null;
  /** A business: directory section and logo, for its pin card avatar. */
  businessAvatar?: { verticalId: string; logo?: string | null } | null;
  zone?: string;
  categoryId?: string | null;
  /** Claimed / verified business: the navy star pin (professionals use `verified`). */
  featured?: boolean;
  /** «Abierto ahora» / «Cerrado ahora» on a business card. */
  openLabel?: string;
  openNow?: boolean | null;
  /** Business pin card button: WhatsApp, else Llamar, else Cómo llegar (place-map-points.ts). */
  primaryAction?: { id: "whatsapp" | "call" | "maps"; label: string; href: string; external: boolean };
}

export type MapFocusTarget = {
  key: string;
  label?: string;
  lat?: number;
  lng?: number;
  /** Zoom on the Google scale the search page has always used (MapLibre's is one lower). */
  zoom?: number;
};

interface SearchMapPanelProps {
  /** Kept for the existing call site; the map no longer needs a Google key. */
  apiKey?: string;
  professionals: MapProfessional[];
  locale?: string;
  /** proId → card number (1..N) for the current page: drawn on the pin and its order of precedence (labels, stacking). */
  numbering?: Record<string, number>;
  /** Active location filter. When present, the map centers here instead of fitting all result pins. */
  focusTarget?: MapFocusTarget | null;
  /** What the search is about: every pin (professionals and businesses alike) shows its icon. */
  pinIcon?: PinIconKey;
}

// Default view: the Greater Metropolitan Area (GAM). The map pans/zooms freely
// (no Costa Rica bounds restriction) so the coasts and the region stay reachable.
const GAM_CENTER: [number, number] = [-84.08, 9.9325];
// MapLibre zoom = Google zoom − 1 (512 px vector tiles vs 256 px raster tiles).
const z = (googleZoom: number) => googleZoom - 1;

const MAP_CSS = PIN_CSS;
const isPhone = () => typeof window !== "undefined" && !!window.matchMedia?.("(max-width: 1023px)").matches;

function positionFor(pro: MapProfessional): { lat: number; lng: number } | null {
  if (typeof pro.lat === "number" && typeof pro.lng === "number") return { lat: pro.lat, lng: pro.lng };
  return null;
}

// Highlight the matching result CARD (the same look as the mouse over it, globals.css; + scroll into view).
function highlightCard(proId: string | undefined, on: boolean, scroll: boolean) {
  if (!proId || typeof document === "undefined") return;
  // A branch under the line of its chain (chain-line.tsx): the card that holds it.
  const el = document.getElementById(`pro-card-${proId}`)
    ?? (proId.startsWith("biz-") ? document.querySelector(`[id^='pro-card-'] [data-branch-slug="${CSS.escape(proId.slice(4))}"]`)?.closest("[id^='pro-card-']") : null);
  if (!el) return;
  if (on) {
    el.classList.add("is-from-map");
    if (scroll) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  } else {
    el.classList.remove("is-from-map");
  }
}

export function SearchMapPanel({ professionals, locale = "es", numbering, focusTarget, pinIcon }: SearchMapPanelProps) {
  const en = locale === "en";
  const mapRef = useRef<HTMLDivElement>(null);
  // Coming back: the map as it was left, from the first frame, while the new one loads under it.
  useLayoutEffect(() => { ponerFotoDelMapa(mapRef.current); }, []);
  const libRef = useRef<MapLibreModule | null>(null);
  const mapInstanceRef = useRef<MapLibreMap | null>(null);
  const userLocationCleanupRef = useRef<() => void>(() => {});
  // The results sheet moved: keep the pins framed in the part of the map that is still visible (owner 2026-11-26).
  useEffect(() => {
    const onSheet = () => {
      const map = mapInstanceRef.current;
      // The pin card lowered the sheet: the map stays on the selected pin.
      if (!map || isMapCardOpen()) return;
      map.easeTo({ padding: paddingBox(sheetAwarePadding(map.getContainer(), 48)), zoom: zoomForSheet(map), duration: 300 });
    };
    window.addEventListener("ccr:sheet-change", onSheet);
    return () => window.removeEventListener("ccr:sheet-change", onSheet);
  }, []);
  const boundsRef = useRef<LngLatBounds | null>(null);
  const markerCountRef = useRef(0);
  const markersRef = useRef<Marker[]>([]);
  const popupRef = useRef<Marker | null>(null);
  // The key of the pro the mini-card is showing: re-entering the same pin never rebuilds it.
  const popupKeyRef = useRef<string | null>(null);
  const activePinRef = useRef<string | null>(null);
  // Anchor pin + card element, measured on mousemove to hide the card once the cursor
  // leaves a tight pin+card region (distance-based, so it never flickers on the pin edge).
  const activeAnchorElRef = useRef<HTMLElement | null>(null);
  const popupContentElRef = useRef<HTMLElement | null>(null);
  const canHoverRef = useRef(false);
  // proId → its pin elements (a pro can have several workplace pins).
  const pinsByProRef = useRef<Map<string, HTMLElement[]>>(new Map());
  const hoverCardRef = useRef<string | null>(null);
  const lastFocusKeyRef = useRef<string | null>(null);
  const controlsRef = useRef<{ nav: NavigationControl; full: FullscreenControl } | null>(null);
  const router = useRouter();
  // Phones: the result whose card is showing (null = no card) and the pins' labels.
  const [cardId, setCardId] = useState<string | null>(null);
  // The person pans or zooms with the card open: it fades away until the next pin tap.
  const [cardAway, setCardAway] = useState(false);
  const cardIdRef = useRef<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const labeledRef = useRef<(LabeledPin & { proId: string })[]>([]);
  const labelsRef = useRef<ReturnType<typeof attachPinLabels> | null>(null);
  const [verificationOpen, setVerificationOpen] = useState(false);
  const tv = useTranslations("verificationBadge");
  const [showArea, setShowArea] = useState(false);
  const [areaSearching, setAreaSearching] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  // «Buscar en esta zona» appears only after a USER move; programmatic fits set this.
  const suppressMoveRef = useRef(false);
  // The results (their ids) the map was put back for: while they are the ones shown, nothing re-fits the camera.
  const camaraRepuestaRef = useRef<string | null>(null);
  const userMoveRef = useRef(false);

  function setSearchAreaVisible(visible: boolean) {
    setShowArea(visible);
    if (!visible) setAreaSearching(false);
    window.dispatchEvent(new CustomEvent("ccr:search-area-visible", { detail: visible }));
  }

  function setPinActive(proId: string | undefined, on: boolean) {
    if (!proId) return;
    for (const el of pinsByProRef.current.get(proId) ?? []) {
      el.classList.toggle("is-active", on);
      el.style.zIndex = on ? "9999" : (el.dataset.basez || "1");
    }
  }
  // Shared highlight: a pin AND its card light up together (either direction).
  function setActive(proId: string | undefined, on: boolean, scroll: boolean) {
    setPinActive(proId, on);
    highlightCard(proId, on, scroll);
  }

  function handleHoverProximity(e: React.MouseEvent) {
    if (!popupRef.current || !canHoverRef.current) return;
    const anchor = activeAnchorElRef.current;
    if (!anchor) return;
    const m = 14;
    const x = e.clientX, y = e.clientY;
    const a = anchor.getBoundingClientRect();
    const p = popupContentElRef.current?.getBoundingClientRect();
    const inRect = (r: DOMRect, mm: number) =>
      x >= r.left - mm && x <= r.right + mm && y >= r.top - mm && y <= r.bottom + mm;
    const onPin = inRect(a, m);
    const onCard = p ? inRect(p, m) : false;
    const inBridge = p
      ? x >= a.left - m && x <= a.right + m && y >= Math.min(p.bottom, a.top) - m && y <= a.bottom + m
      : false;
    if (!onPin && !onCard && !inBridge) hidePopup();
  }

  function closePopup() {
    popupRef.current?.remove();
    popupRef.current = null;
    popupContentElRef.current = null;
    popupKeyRef.current = null;
  }
  function hidePopup() {
    if (activePinRef.current) { setActive(activePinRef.current, false, false); activePinRef.current = null; }
    closePopup();
  }

  function profileHref(pro: MapProfessional) {
    const from = encodeURIComponent(window.location.pathname + window.location.search);
    return `${prefijoDeIdioma(locale)}/profesionales/${pro.slug}?from=${from}`;
  }

  // The pin mini-card, as its own HTML marker anchored above the pin.
  function openPopup(lib: MapLibreModule, map: MapLibreMap, pro: MapProfessional, pos: { lat: number; lng: number }) {
    if (popupRef.current && popupKeyRef.current === pro.id) return;
    closePopup();
    popupKeyRef.current = pro.id;
    const href = profileHref(pro);
    const professionLabels = (pro.professions ?? []).filter(Boolean);
    const primaryProfession = professionLabels[0] || pro.categoryLabel || "";
    const extraProfessions = Math.max(0, professionLabels.length - 1);
    const primaryName = mapCardName(pro);
    const verifiedLabel = esc(tv("action"));
    const verifiedMarkup = pro.verified
      ? `<button type="button" class="ccr-ver" aria-haspopup="dialog" aria-label="${verifiedLabel}" title="${verifiedLabel}">${VERIFIED_SEAL_SVG}</button>`
      : "";
    const ratingMetric = pro.popupMetricLabel?.match(/^★\s*([0-9.]+)\s*\((.+)\)$/);
    const metricMarkup = ratingMetric
      ? `<div class="ccr-pop-rate"><span class="star">★</span><span class="score">${esc(ratingMetric[1] ?? "")}</span><span class="count">${esc(ratingMetric[2] ?? "")}</span></div>`
      : pro.popupMetricLabel ? `<div class="ccr-pop-rate"><span class="count">${esc(pro.popupMetricLabel)}</span></div>` : "";
    const priceClass = metricMarkup ? "ccr-pop-price" : "ccr-pop-price is-compact";
    const avatarMarkup = pro.avatarUrl
      ? `${esc(initials(primaryName || pro.fullName))}<img src="${esc(pro.avatarUrl)}" alt="" />`
      : esc(initials(primaryName || pro.fullName));
    const closeLabel = en ? "Close" : "Cerrar";
    const wrap = document.createElement("div");
    wrap.className = "ccr-popwrap";
    wrap.innerHTML =
      `<div class="ccr-pop">` +
        `<button type="button" class="ccr-pop-x" aria-label="${closeLabel}">×</button>` +
        `<div class="ccr-pop-top">` +
          `<div class="ccr-av">${avatarMarkup}</div>` +
          `<div style="min-width:0;">` +
            `<div class="ccr-pop-name"><a href="${href}" class="ccr-pop-name-text" style="color:inherit;text-decoration:none">${esc(primaryName)}</a>${verifiedMarkup}</div>` +
            (primaryProfession ? `<div class="ccr-pop-prof"><span>${esc(primaryProfession)}</span>${extraProfessions > 0 ? `<span class="ccr-pop-more">+${extraProfessions}</span>` : ""}</div>` : "") +
            metricMarkup +
            (pro.priceLabel ? `<div class="${priceClass}">${esc(pro.priceLabel)}</div>` : "") +
          `</div>` +
        `</div>` +
      `</div>`;
    wrap.querySelector(".ccr-pop-x")?.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); hidePopup(); });
    wrap.querySelector(".ccr-pop")?.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); hidePopup(); router.push(withBar(href)); });
    wrap.querySelector(".ccr-ver")?.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setVerificationOpen(true); });
    const popup = new lib.Marker({ element: wrap, anchor: "bottom", offset: [0, -PIN_POPUP_OFFSET] }).setLngLat([pos.lng, pos.lat]).addTo(map);
    popup.getElement().style.zIndex = "100000";
    popupRef.current = popup;
    // Near the map's edge the card moves sideways until it fits.
    const ficha = wrap.querySelector<HTMLElement>(".ccr-pop");
    const [corre] = ficha ? desbordeDeFicha(map.getContainer().getBoundingClientRect(), ficha.getBoundingClientRect()) : [0];
    if (corre) popup.setOffset([-corre, -PIN_POPUP_OFFSET]);
    popupContentElRef.current = wrap;
  }

  // Programmatic camera move without animation; the "search this area" button stays
  // hidden until it settles (the moveend listener below clears the flag).
  function moveQuietly(map: MapLibreMap, move: () => void) {
    suppressMoveRef.current = true;
    move();
    // jumpTo/fitBounds with duration 0 fire moveend synchronously; this is the backstop.
    window.setTimeout(() => { suppressMoveRef.current = false; }, 0);
  }

  function fitToMarkers(map: MapLibreMap, bounds: LngLatBounds | null, count: number) {
    if (camaraRepuestaRef.current) return;
    moveQuietly(map, () => {
      // The map's own padding is the visible band (below the floating card, above the sheet): absolutePadding, so a
      // second fit (resize, late results, back from a profile) lands on the same view instead of adding it again.
      const padding = sheetAwarePadding(map.getContainer(), 64);
      if (!bounds || count === 0) { map.jumpTo({ center: GAM_CENTER, zoom: z(11), padding: paddingBox(padding) }); return; }
      if (count === 1) { map.jumpTo({ center: bounds.getCenter(), zoom: z(13), padding: paddingBox(padding) }); return; }
      map.fitBounds(bounds, { padding, absolutePadding: true, maxZoom: z(13), duration: 0 });
    });
  }

  function focusMapTarget(map: MapLibreMap, target: MapFocusTarget | null | undefined) {
    if (!target?.key) { lastFocusKeyRef.current = null; return false; }
    if (lastFocusKeyRef.current === target.key) return true;
    const zoom = z(target.zoom ?? 12);
    if (typeof target.lat === "number" && typeof target.lng === "number") {
      lastFocusKeyRef.current = target.key;
      moveQuietly(map, () => map.jumpTo({ center: [target.lng!, target.lat!], zoom, padding: paddingBox(sheetAwarePadding(map.getContainer(), 48)) }));
      setSearchAreaVisible(false);
      return true;
    }
    // Canton/province filters: a static table of area centres (OpenStreetMap
    // boundaries), so the map never needs a geocoder — Google stays unloaded.
    const view = areaView(target.key);
    if (!view) return false;
    lastFocusKeyRef.current = target.key;
    moveQuietly(map, () => {
      const padding = sheetAwarePadding(map.getContainer(), 48);
      if (view.bbox && (target.zoom ?? 12) <= 10) map.fitBounds(view.bbox, { padding, absolutePadding: true, duration: 0 });
      else map.jumpTo({ center: view.center, zoom, padding: paddingBox(padding) });
    });
    setSearchAreaVisible(false);
    return true;
  }

  // The user moved the map → re-search the exact visible viewport.
  function searchThisArea() {
    const map = mapInstanceRef.current;
    const bounds = map?.getBounds();
    // Not ready yet: the tap stays kept (pedidos-al-mapa.ts) and runs after the first framing.
    if (!bounds) return;
    tomarPedido("zona");
    const fixed = (n: number) => n.toFixed(6);

    const sp = new URLSearchParams(window.location.search);
    // El servicio vive en la ruta bonita, no en el «?»: se rescata antes de rearmar.
    const enRuta = filtrosDeRuta(window.location.pathname, esServicioDelCatalogo);
    if (enRuta?.categoria) sp.set("categoria", enRuta.categoria);
    sp.delete("page");
    sp.delete("provincia");
    sp.delete("canton");
    sp.set("n", fixed(bounds.getNorth()));
    sp.set("s", fixed(bounds.getSouth()));
    sp.set("e", fixed(bounds.getEast()));
    sp.set("w", fixed(bounds.getWest()));
    const destino = `${prefijoDeIdioma(locale)}${rutaDeBusqueda(sp)}`;
    // The same area again: nothing will redraw, so the button must not stay searching.
    if (destino === window.location.pathname + window.location.search) { setSearchAreaVisible(false); return; }
    setAreaSearching(true);
    router.replace(destino);
  }

  useEffect(() => {
    window.addEventListener("ccr:search-this-area", searchThisArea);
    return () => window.removeEventListener("ccr:search-this-area", searchThisArea);
  });

  function syncNativeControls() {
    const map = mapInstanceRef.current;
    const controls = controlsRef.current;
    if (!map || !controls) return;
    const desktop = !window.matchMedia?.("(max-width: 1023px)").matches;
    for (const control of [controls.nav, controls.full]) {
      const added = map.hasControl(control);
      if (desktop && !added) map.addControl(control, "top-right");
      if (!desktop && added) map.removeControl(control);
    }
  }

  function ensureMap(lib: MapLibreModule): MapLibreMap | null {
    if (mapInstanceRef.current) return mapInstanceRef.current;
    if (!mapRef.current) return null;
    const map = createMap(lib, mapRef.current, {
      language: locale,
      center: GAM_CENTER,
      zoom: z(11),
      minZoom: 3,
      maxZoom: 18,
      // This map IS the page on mobile (full-bleed under the results sheet), so
      // one-finger pan and direct wheel zoom stay, as with the previous map.
      cooperativeGestures: false,
    });
    mapInstanceRef.current = map;
    syncStatusStripColor(map);
    userLocationCleanupRef.current = attachUserLocation(lib, map);
    controlsRef.current = {
      nav: new lib.NavigationControl({ showCompass: false }),
      full: new lib.FullscreenControl(),
    };
    syncNativeControls();
    map.on("click", (e) => {
      const target = e.originalEvent?.target as HTMLElement | null;
      if (target?.closest?.(".ccr-pin, .ccr-popwrap")) return;
      hidePopup();
      closeCard();
    });
    // Only a gesture by the person (touch, drag, wheel) counts: camera moves made by the page (fit to results,
    // re-framing for the sheet) carry no originalEvent, so they never offer «Buscar en esta zona».
    map.on("movestart", (e) => {
      userMoveRef.current = Boolean((e as { originalEvent?: unknown }).originalEvent);
      if (userMoveRef.current && cardIdRef.current) setCardAway(true);
    });
    map.on("moveend", () => {
      const byUser = userMoveRef.current;
      userMoveRef.current = false;
      if (byUser && !suppressMoveRef.current) setSearchAreaVisible(true);
      if (byUser) guardarCamara(map);
    });
    return map;
  }

  // Phones: the pin card. Selecting a result highlights its pins (on top, inverted) and opens or moves the carousel.
  function selectCard(proId: string) {
    const prev = cardIdRef.current;
    if (prev && prev !== proId) setPinActive(prev, false);
    cardIdRef.current = proId;
    setPinActive(proId, true);
    setCardId(proId);
    setCardAway(false);
    labelsRef.current?.schedule();
  }
  // Swiping the pin cards: the pin under the middle card lights up at once (no pan; the selection waits for the settle).
  function previewCard(proId: string) {
    const prev = cardIdRef.current;
    if (prev === proId) return;
    if (prev) setPinActive(prev, false);
    cardIdRef.current = proId;
    setPinActive(proId, true);
    labelsRef.current?.schedule();
  }
  function closeCard() {
    if (!cardIdRef.current) return;
    setPinActive(cardIdRef.current, false);
    cardIdRef.current = null;
    setCardId(null);
    setCardAway(false);
    labelsRef.current?.schedule();
  }
  // Gently bring the selected pin into the band between the floating search card and the pin card (only when it is out).
  function revealPin(proId: string, cardTop: number) {
    const map = mapInstanceRef.current;
    const pin = labeledRef.current.find((p) => p.proId === proId);
    if (!map || !pin) return;
    const w = map.getContainer().clientWidth;
    // Below the floating search card (and the «Buscar en esta zona» pill), above the pin card.
    const top = 140;
    const bottom = Math.max(top + 40, cardTop - 24);
    const pt = map.project(pin.lngLat);
    if (pt.x >= 32 && pt.x <= w - 32 && pt.y - PIN_RADIUS >= top && pt.y + PIN_RADIUS <= bottom) return;
    // A page move (no originalEvent): it never offers «Buscar en esta zona».
    map.panBy([pt.x - w / 2, pt.y - (top + bottom) / 2], { duration: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 0 : 450 });
  }

  // glyphFor: the searched category's icon for every pin; with no search, each professional shows its own service's icon.
  function renderMarkers(lib: MapLibreModule, glyphFor: (pro: MapProfessional) => string | undefined) {
    const map = ensureMap(lib);
    if (!map) return;

    closePopup();
    closeCard();
    setSearchAreaVisible(false);
    for (const marker of markersRef.current) marker.remove();
    markersRef.current = [];
    pinsByProRef.current = new Map();
    const canHover = !!window.matchMedia?.("(hover: hover)").matches;
    canHoverRef.current = canHover;
    const bounds = new lib.LngLatBounds();
    let enMarco = 0;
    const hayPinEnCostaRica = professionals.some((pro) => { const pos = positionFor(pro); return !!pos && enCostaRica(pos.lng, pos.lat); });

    const markers: Marker[] = [];
    const labeled: (LabeledPin & { proId: string; order: number })[] = [];
    for (const pro of professionals) {
      const pos = positionFor(pro);
      if (!pos) continue;
      // The first view frames the pins in Costa Rica (puntosParaEncuadrar): one outlier no longer pulls it to Panama.
      if (enCostaRica(pos.lng, pos.lat) || !hayPinEnCostaRica) { bounds.extend([pos.lng, pos.lat]); enMarco++; }
      const proId = pro.proId ?? pro.id;
      const num = numbering?.[proId];
      // The list order decides who is drawn on top and whose label wins, and the pin shows the card's number (owner 2026-12-21).
      const zIndex = num ? 1000 - num : 1;
      const titleName = mapCardName(pro);
      const sub = pro.categoryLabel || (pro.professions ?? []).find(Boolean) || undefined;
      const label = pro.kind === "business"
        ? (en ? `${titleName}, view page` : `${titleName}, ver ficha`)
        : (en ? `${titleName}, view profile` : `${titleName}, ver perfil`);
      // Yelp (owner 2026-12-21): a place carries its list number; a professional/service the ContrataCR mark (the card keeps the number).
      const el = roundPinEl({ label: num ? `${num}. ${label}` : label, glyph: glyphFor(pro), num, mark: pro.kind !== "business", name: titleName, sub });
      el.dataset.basez = String(zIndex);
      // data-pin-pro-id, not data-pro-id: data-pro-id names the result CARD (buscar/page.tsx) and the pins come first in
      // the DOM, so a shared name made "[data-pro-id]" resolve to a pin wherever the map renders (WebKit, 2026-11-30).
      el.dataset.pinProId = proId;
      const marker = new lib.Marker({ element: el, anchor: "center" }).setLngLat([pos.lng, pos.lat]).addTo(map);
      el.style.zIndex = String(zIndex);
      const list = pinsByProRef.current.get(proId) ?? [];
      list.push(el); pinsByProRef.current.set(proId, list);
      labeled.push({ el, lngLat: [pos.lng, pos.lat], proId, order: num ?? 100000 + labeled.length });

      if (pro.kind === "business") {
        el.addEventListener("mouseenter", () => { if (canHover && !isPhone()) setActive(proId, true, true); });
        el.addEventListener("mouseleave", () => { if (canHover && !isPhone()) setActive(proId, false, false); });
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          if (isPhone()) selectCard(proId);
          else if (pro.href) router.push(withBar(pro.href));
        });
        markers.push(marker);
        continue;
      }

      const showPinPopup = () => {
        if (activePinRef.current && activePinRef.current !== proId) setActive(activePinRef.current, false, false);
        activePinRef.current = proId;
        activeAnchorElRef.current = el;
        setActive(proId, true, false);
        openPopup(lib, map, pro, pos);
      };
      if (canHover) {
        // Desktop: hover (or keyboard focus) previews; there is deliberately no
        // mouseleave close — the proximity check on the wrapper handles it.
        el.addEventListener("mouseenter", () => { if (!isPhone()) showPinPopup(); });
        el.addEventListener("focus", () => { if (!isPhone()) showPinPopup(); });
      }
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        if (isPhone()) {
          // Phones: the swipeable pin card above the lowered sheet (tap the card to open the profile).
          hidePopup();
          selectCard(proId);
        } else if (canHover) {
          hidePopup();
          router.push(withBar(profileHref(pro)));
        } else {
          // Touch screens wider than a phone: the stable mini-card (tap the card to open the profile).
          showPinPopup();
        }
      });
      markers.push(marker);
    }

    labeled.sort((a, b) => a.order - b.order);
    labeledRef.current = labeled;
    if (!labelsRef.current) {
      labelsRef.current = attachPinLabels(map, () => {
        const active = cardIdRef.current ?? activePinRef.current ?? hoverCardRef.current;
        return active ? [...labeledRef.current.filter((p) => p.proId === active), ...labeledRef.current.filter((p) => p.proId !== active)] : labeledRef.current;
      });
    }
    markersRef.current = markers;
    // No pin in Costa Rica: the fallback frame is still clamped to the country box (when they overlap).
    const recorte = !hayPinEnCostaRica && enMarco > 1 ? recortarACostaRica({ w: bounds.getWest(), s: bounds.getSouth(), e: bounds.getEast(), n: bounds.getNorth() }) : null;
    boundsRef.current = !enMarco ? null : recorte ? new lib.LngLatBounds([recorte.w, recorte.s], [recorte.e, recorte.n]) : bounds;
    markerCountRef.current = enMarco;
    const firma = professionals.map((pro) => pro.id).join(",");
    if (camaraRepuestaRef.current !== firma) camaraRepuestaRef.current = null;
    const camara = camaraRepuestaRef.current ? null : camaraAlVolver();
    if (camara) {
      // Saved with the visible-band padding (getCenter is the centre of that band): restored with it.
      moveQuietly(map, () => map.jumpTo({ center: [camara.lng, camara.lat], zoom: camara.z, padding: paddingBox(sheetAwarePadding(map.getContainer(), 48)) }));
      camaraRepuestaRef.current = firma;
    } else if (!camaraRepuestaRef.current && !focusMapTarget(map, focusTarget)) fitToMarkers(map, boundsRef.current, enMarco);
    labelsRef.current.schedule();
    // Buttons tapped while the map was on its way.
    if (tomarPedido("ubicacion")) window.dispatchEvent(new Event(LOCATE_ME_EVENT));
    if (hayPedido("zona")) { window.dispatchEvent(new Event(BUSCANDO_EN_LA_ZONA)); searchThisArea(); }
  }

  const directoryOn = useSiteFeatures().directorySections.length > 0;
  // The same buttons as the result card and the profile (owner 2026-12-10): «Cotizar» + «Llamar» where the service takes
  // requests, WhatsApp + «Llamar» elsewhere; one alone spans the card.
  const proCardButtons = (pro: MapProfessional, proId: string, name: string, href: string) => {
    if (pro.contactPaused) return <ContactPaused className="min-h-10" />;
    const services = (pro.serviceIds?.length ? pro.serviceIds : pro.categoryId ? [pro.categoryId] : [])
      .filter((id, i, all) => all.indexOf(id) === i && acceptsRequests(id))
      .map((id) => ({ id, label: getCategoryLabel(id, locale) || id }));
    const quote = directoryOn && pro.categoryId && acceptsRequests(pro.categoryId) ? pro.categoryId : null;
    const call = directoryOn && pro.canCall;
    const main = quote
      ? <SolicitarCotizacion professionalId={proId} professionalName={name} categoryId={quote} categoryName={getCategoryLabel(quote, locale) || name} services={services} servicioBuscado={servicioEnPantalla()} corto={call} className="!min-h-10 !text-[14px] !font-extrabold" />
      : pro.hasWhatsapp
        ? <DirectChatLauncher professionalId={proId} professionalName={name} categoryId={pro.categoryId ?? null} analyticsSource="search" className="h-10 w-full rounded-full text-[14px] font-extrabold" />
        : null;
    const phone = call
      ? <ContactButton method="phone" professionalId={proId} professionalName={name} categoryId={pro.categoryId ?? null} source="search" label={en ? "Call" : "Llamar"} className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-[#d7e1ea] bg-white py-0 text-[14px] font-extrabold text-[#162543]" />
      : null;
    if (!main && !phone) return <a href={href} className="flex h-10 w-full items-center justify-center rounded-full bg-[#009FD9] px-4 text-[14px] font-extrabold text-white">{en ? "View profile" : "Ver perfil"}</a>;
    return <div className={main && phone ? "grid grid-cols-2 gap-2" : "grid grid-cols-1"} data-map-card-actions>{main}{phone}</div>;
  };

  // One card per result (a professional with several workplace pins appears once), in the list's order.
  const cardItems = useMemo<MapCardItem[]>(() => {
    const seen = new Set<string>();
    const rows = professionals.filter((pro) => {
      const proId = pro.proId ?? pro.id;
      if (positionFor(pro) === null || seen.has(proId)) return false;
      seen.add(proId);
      return true;
    });
    const order = (pro: MapProfessional) => numbering?.[pro.proId ?? pro.id] ?? Number.MAX_SAFE_INTEGER;
    const from = typeof window === "undefined" ? "" : encodeURIComponent(window.location.pathname + window.location.search);
    return rows
      .map((pro, i) => ({ pro, i }))
      .sort((a, b) => order(a.pro) - order(b.pro) || a.i - b.i)
      .map(({ pro }) => {
        const proId = pro.proId ?? pro.id;
        const business = pro.kind === "business";
        const name = mapCardName(pro);
        const href = business ? pro.href ?? "#" : `${prefijoDeIdioma(locale)}/profesionales/${pro.slug}${from ? `?from=${from}` : ""}`;
        const sub = business ? pro.categoryLabel : [pro.professions?.[0] || pro.categoryLabel, pro.priceLabel].filter(Boolean).join(" · ");
        // Businesses: their most useful direct action (tapping the card already opens the page).
        const cta = business
          ? (pro.primaryAction ? <PlaceActionButton action={pro.primaryAction} /> : undefined)
          : proCardButtons(pro, proId, name, href);
        return {
          id: proId,
          name,
          href,
          rating: pro.ratingAvg,
          reviewCount: pro.reviewCount,
          sub: sub || undefined,
          meta: pro.zone || pro.provinceName || undefined,
          extra: business ? pro.openLabel : undefined,
          extraTone: business && pro.openLabel ? (pro.openNow ? "open" : "closed") : undefined,
          photo: pro.photoUrl ?? (business ? null : pro.avatarUrl ?? null),
          business: business ? pro.businessAvatar : null,
          cta,
        } satisfies MapCardItem;
      });
  }, [professionals, numbering, locale, en]);

  useEffect(() => {
    let cancelled = false;
    const fallar = () => { setUnavailable(true); window.dispatchEvent(new Event(MAPA_NO_DISPONIBLE)); };
    // Asked for beside the library, not after it (the icon renderer brings react-dom/server, another download).
    const iconos = (typeof window === "undefined" ? soloNavegador() : import("@/lib/maps/pin-glyphs")).then(({ loadPinIcons, loadProPinIcon }) => Promise.all([loadPinIcons(), loadProPinIcon()]));
    iconos.catch(() => {});
    loadMapLibre()
      .then((lib) => {
        if (cancelled) return;
        if (!supportsWebGL()) { fallar(); return; }
        libRef.current = lib;
        const draw = (glyphFor: (pro: MapProfessional) => string | undefined) => { if (!cancelled) { try { renderMarkers(lib, glyphFor); } catch { fallar(); } } };
        // The icon renderer loads first, so every pin is drawn complete (never a plain pin that changes). The searched
        // category's icon wins; otherwise a professional shows its own service's icon, else a briefcase (never a bare dot).
        iconos
          .then(([icons, proIcon]) => {
            const searched = pinIcon ? icons(pinIcon) : undefined;
            draw((pro) => searched ?? (pro.kind === "business" ? undefined : proIcon(pro.categoryId)));
          })
          .catch(() => draw(() => undefined));
      })
      .catch(() => { if (!cancelled) fallar(); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [professionals, numbering, focusTarget?.key, pinIcon?.kind, pinIcon?.id]);

  // Remove the WebGL context when the panel unmounts.
  useEffect(() => () => {
    userLocationCleanupRef.current();
    labelsRef.current?.dispose();
    labelsRef.current = null;
    mapInstanceRef.current?.remove();
    mapInstanceRef.current = null;
  }, []);

  // Card → pin: hovering a result card highlights its pin (delegated).
  useEffect(() => {
    const cardId = (t: EventTarget | null): string | null => {
      const branch = (t as HTMLElement | null)?.closest?.("[data-branch-slug]")?.getAttribute("data-branch-slug");
      if (branch) return `biz-${branch}`;
      const c = (t as HTMLElement | null)?.closest?.("[id^='pro-card-']") as HTMLElement | null;
      return c ? c.id.slice("pro-card-".length) : null;
    };
    const onOver = (e: MouseEvent) => {
      const id = cardId(e.target);
      if (id && id !== hoverCardRef.current) {
        if (hoverCardRef.current) setPinActive(hoverCardRef.current, false);
        hoverCardRef.current = id; setPinActive(id, true);
      }
    };
    const onOut = (e: MouseEvent) => {
      if (cardId(e.target) && !cardId(e.relatedTarget)) {
        if (hoverCardRef.current) setPinActive(hoverCardRef.current, false);
        hoverCardRef.current = null;
      }
    };
    document.addEventListener("mouseover", onOver);
    document.addEventListener("mouseout", onOut);
    return () => { document.removeEventListener("mouseover", onOver); document.removeEventListener("mouseout", onOut); };
  }, []);

  // Relayout + re-fit when the container becomes visible / resizes.
  useEffect(() => {
    const el = mapRef.current;
    if (!el) return;
    const relayout = () => {
      const map = mapInstanceRef.current;
      if (!map || el.offsetWidth === 0) return;
      map.resize();
      if (boundsRef.current && markerCountRef.current > 0 && !lastFocusKeyRef.current) {
        fitToMarkers(map, boundsRef.current, markerCountRef.current);
      }
    };
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(relayout);
    ro?.observe(el);
    window.addEventListener(APP_RESUME_EVENT, relayout);
    return () => {
      ro?.disconnect();
      window.removeEventListener(APP_RESUME_EVENT, relayout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Zoom/fullscreen buttons on desktop only (mobile uses pinch); follow breakpoint changes.
  useEffect(() => {
    const media = window.matchMedia("(max-width: 1023px)");
    media.addEventListener("change", syncNativeControls);
    return () => media.removeEventListener("change", syncNativeControls);
  }, []);

  if (unavailable) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-4 text-center p-6">
        <div className="w-14 h-14 rounded-full flex items-center justify-center ccr-caja-icono">
          <MapPin className="h-7 w-7" strokeWidth={1.8} />
        </div>
        <div>
          <p className="font-semibold text-[#1a2744] mb-1">{en ? "Map unavailable" : "Mapa no disponible"}</p>
          <p className="text-xs text-[#68778d] max-w-[220px]">
            {en ? "Your browser could not show the map. The results list still works." : "Su navegador no pudo mostrar el mapa. La lista de resultados sigue disponible."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      <VerificationExplanation open={verificationOpen} onClose={() => setVerificationOpen(false)} />
      <style dangerouslySetInnerHTML={{ __html: MAP_CSS }} />
      <div ref={wrapRef} className="ccr-map relative w-full h-full" data-search-map="maplibre" onMouseMove={handleHoverProximity} onMouseLeave={hidePopup}>
        {/* Inline position: maplibre-gl.css sets `.maplibregl-map{position:relative}`, which beat a Tailwind
            `absolute inset-0` and left the map 0 px tall (clipped by its overflow:hidden). */}
        <div ref={mapRef} style={{ position: "absolute", inset: 0, zIndex: 0 }} role="region" aria-label={en ? "Map of results" : "Mapa de resultados"} />
        {/* Phones: the pin card carousel, a sibling of the map so swipes never pan it. */}
        <MapResultCarousel
          en={en}
          items={cardItems}
          activeId={cardId}
          away={cardAway}
          containerRef={wrapRef}
          onSelect={selectCard}
          onPreview={previewCard}
          onClose={closeCard}
          onOpen={(item) => { closeCard(); window.dispatchEvent(new Event("ccr:navigating")); router.push(item.href); }}
          onReveal={revealPin}
        />
        {showArea && (
          <button
            type="button"
            onClick={searchThisArea}
            disabled={areaSearching}
            className="absolute left-1/2 top-3 z-20 hidden h-10 -translate-x-1/2 items-center justify-center gap-1.5 overflow-hidden whitespace-nowrap rounded-full border border-[#d7e1ea] bg-white px-4 text-sm font-extrabold text-[#162543] shadow-lg transition hover:bg-[#f9fafb] active:scale-95 disabled:cursor-wait disabled:opacity-90 lg:inline-flex"
          >
            {areaSearching ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#009FD9]" /> : <RefreshCw className="h-4 w-4 shrink-0 text-[#162543]" />}
            <span className="min-w-0 break-words">
              {areaSearching
                ? en ? "Searching..." : "Buscando..."
                : en ? "Search this area" : "Buscar en esta zona"}
            </span>
          </button>
        )}
      </div>
    </>
  );
}
