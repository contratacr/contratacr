"use client";

// Embedded directory map (place page, brand page, vertical lists): MapLibre GL +
// OpenFreeMap. The library is imported only when the map scrolls near the
// viewport, so the page itself stays as light as before. Markers are real links
// (or labelled images for a single place), the map uses cooperative gestures so
// one finger keeps scrolling the page on mobile, and the OpenStreetMap /
// OpenFreeMap attribution comes from the tile source.

import { soloNavegador } from "@/lib/solo-navegador";
import { monogramInitials } from "@/lib/directory/monogram";
import { withPendingResults } from "@/lib/search/results-pending";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ponerFotoDelMapa } from "@/lib/maps/foto-del-mapa";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";
import type { GeoJSONSource, Map as MapLibreMap, Marker } from "maplibre-gl";
import type { MapLibreModule } from "@/lib/maps/maplibre";
import { abrirPantalla } from "@/lib/abrir-pantalla";
import { createMap, loadMapLibre, paddingBox, puntosParaEncuadrar, recortarACostaRica, sheetAwarePadding, supportsWebGL, syncStatusStripColor, zoomForSheet } from "@/lib/maps/maplibre";
// Static on purpose (route CSS, not a runtime <link>): see src/lib/maps/maplibre-runtime.ts.
import { BUSCANDO_EN_LA_ZONA, MAPA_NO_DISPONIBLE, hayPedido, tomarPedido } from "@/lib/maps/pedidos-al-mapa";
import "maplibre-gl/dist/maplibre-gl.css";
import { PIN_CSS, PIN_POPUP_OFFSET, PIN_RADIUS, attachPinLabels, desbordeDeFicha, esc, roundPinEl, type LabeledPin } from "@/lib/maps/pins";
import { MapResultCarousel, PlaceActionButton, isMapCardOpen, type MapCardItem } from "@/components/maps/map-result-carousel";
// The pin icon renderer (and section-visuals) loads on demand with the map, never in the first paint.
import { LOCATE_ME_EVENT, attachUserLocation } from "@/lib/maps/user-location";

export type PlacesMapPoint = {
  id: string;
  lat: number;
  lng: number;
  /** Accessible name of the marker (place or branch name). */
  label: string;
  /** When set, the marker is a link to this page. */
  href?: string;
  /** Result number (1..N) of the list card: drawn on the pin (owner 2026-12-21) and its order of precedence (labels, stacking). */
  rank?: number;
  /** Directory vertical (restaurant, pharmacy…): the pin shows its section icon. */
  verticalId?: string;
  /** Icon key of the pin (section-visuals.ts `section:variant`, e.g. "tiendas:moda"); without it, the vertical's section icon. */
  visual?: string;
  /** Mini-card data (same card as the professionals map): plain name, «sección · tipo», rating. */
  name?: string;
  sub?: string;
  rating?: number | null;
  ratingCount?: number;
  /** «Abierto ahora» / «Cerrado ahora» label, and whether it is open (colour). */
  open?: string;
  openNow?: boolean | null;
  /** Up to two quick actions on the pin card (Llamar, Cómo llegar). */
  actions?: { id: string; label: string; href: string; external?: boolean }[];
  /** Claimed / verified place: the navy star pin. */
  featured?: boolean;
  /** Phone pin card: «distance • zone», the place's own photo and its button (WhatsApp, else Llamar, else Cómo llegar). */
  meta?: string;
  photo?: string | null;
  /** The business's logo for the pin card (the pin itself keeps the category icon). */
  logo?: string | null;
  primary?: { id: "whatsapp" | "call" | "maps"; label: string; href: string; external: boolean };
};

const SOURCE = "ccr-places";
const NO_POINTS: PlacesMapPoint[] = [];

// Selection state shared by every pin of this map: id → its pin elements, the open popup and the highlighted card.
type Ctx = {
  lib: MapLibreModule;
  map: MapLibreMap;
  en: boolean;
  byId: Map<string, HTMLElement>;
  popup: Marker | null;
  popupId: string | null;
  active: string | null;
  canHover: boolean;
  /** Every point on the map by id (first page + pages added by infinite scroll). */
  points: Map<string, PlacesMapPoint>;
  /** Grouped into count bubbles (GeoJSON source) or one marker per point. */
  clustered: boolean;
  /** verticalId → icon SVG of the pin (null when no point has a vertical). */
  glyph: ((verticalId: string, visual?: string) => string) | null;
  /** Point pins currently on the map (labels take part in the collision layout). */
  onMap: Map<string, LabeledPin & { rank: number }>;
  labels: ReturnType<typeof attachPinLabels> | null;
  /** Phones on the results map: a pin tap opens the swipeable pin card instead of the mini-card. */
  onPinTap: ((id: string) => void) | null;
};

const isPhone = () => !!window.matchMedia?.("(max-width: 1023px)").matches;
/** Label priority: the selected pin first, then the list order. */
function labeledPins(ctx: Ctx): LabeledPin[] {
  const all = [...ctx.onMap.entries()].sort((a, b) => a[1].rank - b[1].rank);
  const first = all.filter(([id]) => id === ctx.active);
  return [...first, ...all.filter(([id]) => id !== ctx.active)].map(([, pin]) => pin);
}

function highlightCard(id: string, on: boolean, scroll: boolean) {
  // A branch under the line of its chain (chain-line.tsx): the card that holds it.
  const el = document.querySelector<HTMLElement>(`[data-search-item="p:${CSS.escape(id)}"]`)
    ?? document.querySelector(`[data-branch-slug="${CSS.escape(id)}"]`)?.closest<HTMLElement>("[data-search-item]");
  if (!el) return;
  // The same look as the mouse over the card (globals.css), never a second ring.
  el.classList.toggle("is-from-map", on);
  if (on && scroll) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function setActive(ctx: Ctx, id: string | null, on: boolean, scroll = false) {
  if (!id) return;
  const el = ctx.byId.get(id);
  if (el) { el.classList.toggle("is-active", on); el.style.zIndex = on ? "9999" : (el.dataset.basez ?? ""); }
  highlightCard(id, on, scroll);
  ctx.labels?.schedule();
}
function closePopup(ctx: Ctx) {
  ctx.popup?.remove();
  ctx.popup = null;
  ctx.popupId = null;
}
function hidePopup(ctx: Ctx) {
  if (ctx.active) { setActive(ctx, ctx.active, false); ctx.active = null; }
  closePopup(ctx);
}

// The same white mini-card as the professionals map (.ccr-pop), with the place's data.
function openPopup(ctx: Ctx, p: PlacesMapPoint) {
  if (ctx.popup && ctx.popupId === p.id) return;
  closePopup(ctx);
  ctx.popupId = p.id;
  const name = p.name ?? p.label;
  const rate = p.rating != null && (p.ratingCount ?? 0) > 0
    ? `<div class="ccr-pop-rate"><span class="star">★</span><span class="score">${esc(p.rating.toFixed(1))}</span><span class="count">${esc(`${p.ratingCount} ${ctx.en ? (p.ratingCount === 1 ? "review" : "reviews") : (p.ratingCount === 1 ? "reseña" : "reseñas")}`)}</span></div>`
    : "";
  // Never more than two buttons, of the same width: the contact and «Cómo llegar», which turns into Google Maps | Waze in the
  // same row (owner 2026-12-22: three did not fit and «Google Maps» came out of its button).
  const link = (a: NonNullable<PlacesMapPoint["actions"]>[number], main: boolean) =>
    `<a class="ccr-pop-act${main ? " is-main" : ""}" href="${esc(a.href)}"${a.external ? ' target="_blank" rel="noopener noreferrer"' : ""}>${esc(a.label)}</a>`;
  const nav = (p.actions ?? []).filter((a) => a.id === "waze" || a.id === "maps").sort((a) => (a.id === "maps" ? -1 : 1));
  const contact = (p.actions ?? []).filter((a) => !nav.includes(a)).slice(0, nav.length ? 1 : 2);
  const acts = !contact.length && !nav.length ? "" : `<div class="ccr-pop-acts">` + contact.map((a, i) => link(a, i === 0)).join("") +
    (nav.length ? `<button type="button" class="ccr-pop-act${contact.length ? "" : " is-main"}" data-pop-directions>${ctx.en ? "Directions" : "Cómo llegar"}</button>` : "") + `</div>`;
  const wrap = document.createElement("div");
  wrap.className = "ccr-popwrap";
  wrap.innerHTML =
    `<div class="ccr-pop">` +
      `<button type="button" class="ccr-pop-x" aria-label="${ctx.en ? "Close" : "Cerrar"}">×</button>` +
      `<div class="ccr-pop-top">` +
        `<div class="ccr-av">${esc(monogramInitials(name))}${p.photo || p.logo ? `<img src="${esc((p.photo || p.logo) as string)}" alt=""${p.photo ? "" : ' class="is-logo"'} />` : ""}</div>` +
        `<div style="min-width:0;">` +
          `<div class="ccr-pop-name"><a href="${esc(p.href ?? "#")}" class="ccr-pop-name-text" style="color:inherit;text-decoration:none">${esc(name)}</a></div>` +
          (p.sub ? `<div class="ccr-pop-prof"><span>${esc(p.sub)}</span></div>` : "") +
          rate +
          (p.open ? `<div class="ccr-pop-open" style="font-size:12px;font-weight:700;margin-top:2px;color:${p.openNow ? "#047857" : "#b91c1c"}">${esc(p.open)}</div>` : "") +
        `</div>` +
      `</div>` +
      acts +
    `</div>`;
  wrap.querySelector(".ccr-pop-x")?.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); hidePopup(ctx); });
  wrap.querySelector<HTMLElement>("[data-pop-directions]")?.addEventListener("click", (e) => {
    e.preventDefault(); e.stopPropagation();
    const row = wrap.querySelector<HTMLElement>(".ccr-pop-acts");
    if (row) { row.innerHTML = nav.map((a, i) => link(a, i === 0)).join(""); row.querySelector<HTMLElement>("a")?.focus({ preventScroll: true }); }
  });
  wrap.querySelector<HTMLImageElement>(".ccr-av img")?.addEventListener("error", (e) => (e.currentTarget as HTMLElement).remove());
  wrap.querySelector(".ccr-pop")?.addEventListener("click", (e) => {
    // The action buttons (Llamar, Cómo llegar) follow their own link; the rest of the card opens the place.
    if ((e.target as Element | null)?.closest?.(".ccr-pop-act")) { e.stopPropagation(); return; }
    e.preventDefault(); e.stopPropagation(); if (p.href) { window.dispatchEvent(new Event("ccr:navigating")); abrirPantalla(p.href); }
  });
  ctx.popup = new ctx.lib.Marker({ element: wrap, anchor: "bottom", offset: [0, -PIN_POPUP_OFFSET] }).setLngLat([p.lng, p.lat]).addTo(ctx.map);
  ctx.popup.getElement().style.zIndex = "100000";
  // Phones: a pin near the edge opened its card outside the map's frame (name cut above, text cut at the side). The map
  // moves just enough for the whole card to show. With a mouse it stays still: the card follows the cursor there.
  const card = wrap.querySelector<HTMLElement>(".ccr-pop");
  if (!ctx.canHover && card) {
    const [x, y] = desbordeDeFicha(ctx.map.getContainer().getBoundingClientRect(), card.getBoundingClientRect());
    if (x || y) ctx.map.panBy([x, y], { duration: 250 });
  }
  // With a mouse the map stays still, so the card itself moves sideways until it fits (it was cut at the map's edge).
  if (ctx.canHover && card) {
    const [x] = desbordeDeFicha(ctx.map.getContainer().getBoundingClientRect(), card.getBoundingClientRect());
    if (x) ctx.popup.setOffset([-x, -PIN_POPUP_OFFSET]);
  }
}

// Desktop: the mini-card closes once the cursor leaves the pin+card region (distance based, never flickers on the pin edge).
function hoverProximity(ctx: Ctx, e: React.MouseEvent) {
  if (!ctx.popup || !ctx.canHover || !ctx.active) return;
  const anchor = ctx.byId.get(ctx.active);
  if (!anchor) return;
  const m = 14, x = e.clientX, y = e.clientY;
  const a = anchor.getBoundingClientRect();
  const pr = ctx.popup.getElement().firstElementChild?.getBoundingClientRect();
  const inRect = (r: DOMRect, mm: number) => x >= r.left - mm && x <= r.right + mm && y >= r.top - mm && y <= r.bottom + mm;
  const inBridge = pr ? x >= a.left - m && x <= a.right + m && y >= Math.min(pr.bottom, a.top) - m && y <= a.bottom + m : false;
  if (!inRect(a, m) && !(pr && inRect(pr, m)) && !inBridge) hidePopup(ctx);
}

function pointMarker(ctx: Ctx | null, lib: MapLibreModule, p: PlacesMapPoint): Marker {
  const interactive = !!p.href;
  // Every place pin carries its section icon and, underneath, its name and type (pins.ts, owner 2026-12-09).
  const glyph = p.verticalId ? ctx?.glyph?.(p.verticalId, p.visual) : undefined;
  const name = p.name ?? p.label;
  const el = roundPinEl({ label: p.rank != null ? `${p.rank}. ${name}` : name, tag: interactive ? "a" : "button", glyph, num: p.rank, name, sub: p.sub });
  if (p.href) (el as HTMLAnchorElement).href = p.href;
  else { el.setAttribute("role", "img"); el.setAttribute("tabindex", "-1"); }
  if (p.rank != null) { el.dataset.basez = String(1000 - p.rank); el.style.zIndex = el.dataset.basez; }
  if (ctx && interactive) {
    ctx.byId.set(p.id, el);
    // A marker made later (cluster split, infinite scroll) of the selected place comes in selected.
    if (ctx.active === p.id) { el.classList.add("is-active"); el.style.zIndex = "9999"; }
    const show = () => {
      if (ctx.active && ctx.active !== p.id) setActive(ctx, ctx.active, false);
      ctx.active = p.id;
      setActive(ctx, p.id, true, true);
      openPopup(ctx, p);
    };
    if (ctx.canHover) {
      el.addEventListener("mouseenter", () => { if (!(ctx.onPinTap && isPhone())) show(); });
      el.addEventListener("focus", () => { if (!(ctx.onPinTap && isPhone())) show(); });
    }
    el.addEventListener("click", (e) => {
      if (ctx.onPinTap && isPhone()) { e.preventDefault(); e.stopPropagation(); ctx.onPinTap(p.id); return; }
      // Phones: the first tap opens the stable mini-card, tapping the card opens the place.
      if (!ctx.canHover) { e.preventDefault(); e.stopPropagation(); show(); }
    });
  }
  return new lib.Marker({ element: el, anchor: "center" }).setLngLat([p.lng, p.lat]);
}

/** Adds a point marker and lets its label join the collision layout. */
function addPoint(ctx: Ctx, p: PlacesMapPoint, marker = pointMarker(ctx, ctx.lib, p)) {
  marker.addTo(ctx.map);
  ctx.onMap.set(p.id, { el: marker.getElement(), lngLat: [p.lng, p.lat], rank: p.rank ?? 100000 + ctx.onMap.size });
  ctx.labels?.schedule();
  return marker;
}

/**
 * Clustered markers for many points (brand branches, list results): a GeoJSON source with `cluster: true` decides what
 * is grouped; clusters and single points are drawn as HTML markers with the SAME teardrop (a cluster carries its count,
 * a place its card number), so they stay focusable links/buttons. A cluster click zooms to the level where it splits.
 * The list on the page remains the accessible fallback for points hidden inside a pin.
 */
function clusterData(points: Iterable<PlacesMapPoint>): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: [...points].map((p) => ({ type: "Feature", properties: { id: p.id }, geometry: { type: "Point", coordinates: [p.lng, p.lat] } })),
  };
}
function addClusteredMarkers(ctx: Ctx) {
  const { lib, map, en } = ctx;
  const byId = ctx.points;
  map.addSource(SOURCE, {
    type: "geojson",
    cluster: true,
    clusterRadius: 48,
    clusterMaxZoom: 15,
    data: clusterData(byId.values()),
  });
  // Invisible layer: a source is only tiled while a layer uses it.
  map.addLayer({ id: `${SOURCE}-hit`, type: "circle", source: SOURCE, paint: { "circle-radius": 1, "circle-opacity": 0 } });
  let shown = new Map<string, Marker>();
  const cache = new Map<string, Marker>();
  const refresh = () => {
    if (!map.getSource(SOURCE) || !map.isSourceLoaded(SOURCE)) return;
    const next = new Map<string, Marker>();
    for (const f of map.querySourceFeatures(SOURCE)) {
      const props = f.properties as { cluster?: boolean; cluster_id?: number; point_count?: number; id?: string };
      const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates as [number, number];
      const key = props.cluster ? `c${props.cluster_id}` : `p${props.id}`;
      if (next.has(key)) continue;
      let marker = cache.get(key);
      if (!marker) {
        if (props.cluster) {
          const count = props.point_count ?? 0;
          // Same pin as a single place, no number (owner 2026-12-10). Its icon is the section's when the map has only one.
          const first = byId.values().next().value;
          const oneKind = first?.verticalId && [...byId.values()].every((p) => p.verticalId === first.verticalId && p.visual === first.visual);
          const btn = roundPinEl({
            grouped: true,
            glyph: oneKind ? ctx.glyph?.(first.verticalId!, first.visual) : undefined,
            label: en ? `${count} businesses here: show them` : `${count} negocios aquí: verlos`,
          });
          btn.addEventListener("click", async (e) => {
            e.stopPropagation();
            // Frame every place of the group, so one tap shows them all.
            const source = map.getSource(SOURCE) as GeoJSONSource | undefined;
            const leaves = await source?.getClusterLeaves(props.cluster_id!, count, 0).catch(() => null);
            if (!leaves?.length) { map.easeTo({ center: [lng, lat], zoom: map.getZoom() + 2 }); return; }
            const bounds = new lib.LngLatBounds();
            for (const leaf of leaves) bounds.extend((leaf.geometry as GeoJSON.Point).coordinates as [number, number]);
            const { clientWidth: w, clientHeight: h } = map.getContainer();
            // Phones: inside the visible band (below the search card, above the sheet), as the map's own padding.
            if (isPhone()) map.fitBounds(bounds, { padding: sheetAwarePadding(map.getContainer(), 48), absolutePadding: true, maxZoom: 17 });
            else map.fitBounds(bounds, { padding: { top: h * 0.2, bottom: h * 0.2, left: w * 0.12, right: w * 0.12 }, maxZoom: 17 });
          });
          marker = new lib.Marker({ element: btn, anchor: "center" }).setLngLat([lng, lat]);
        } else {
          const point = props.id ? byId.get(props.id) : undefined;
          if (!point) continue;
          marker = pointMarker(ctx, lib, point);
        }
        cache.set(key, marker);
      }
      next.set(key, marker);
      if (!shown.has(key)) {
        const point = !props.cluster && props.id ? byId.get(props.id) : undefined;
        if (point) addPoint(ctx, point, marker);
        else marker.addTo(map);
      }
    }
    for (const [key, marker] of shown) if (!next.has(key)) { marker.remove(); if (key.startsWith("p")) ctx.onMap.delete(key.slice(1)); }
    shown = next;
    ctx.labels?.schedule();
  };
  map.on("render", refresh);
}

/** Small maps start with the attribution folded into its «i» button (still one tap away, as OSM allows). */
function foldAttribution(container: HTMLElement) {
  if (container.offsetWidth > 640) return;
  const attrib = container.querySelector(".maplibregl-ctrl-attrib.maplibregl-compact");
  attrib?.classList.remove("maplibregl-compact-show");
  attrib?.removeAttribute("open");
}

export function PlacesMap({
  points,
  locale,
  label,
  className = "h-64 sm:h-80",
  zoom = 15,
  cluster = false,
  cooperative = true,
  bare = false,
  searchArea = false,
  area = null,
}: {
  points: PlacesMapPoint[];
  locale: string;
  /** Accessible name of the map region. */
  label: string;
  className?: string;
  /** Zoom for a single point (MapLibre scale). */
  zoom?: number;
  /** Group nearby points into count bubbles (brand branches, list results). */
  cluster?: boolean;
  /** Two-finger / Ctrl+scroll gestures (embedded maps inside a scrolling page). Off for the full-height results map. */
  cooperative?: boolean;
  /** No rounded frame of its own (the results map sits in the search layout's own frame). */
  bare?: boolean;
  /** «Buscar en esta zona» (section results, 2026-12-09): after the PERSON pans or zooms, the search can be redone on the
   * visible map (bbox in the URL, replaced in place). Phones show the layout's pill (ccr:search-area-visible /
   * ccr:search-this-area, the same events as the professionals map); computers a button on the map. */
  searchArea?: boolean;
  /** The map area of the current search (bbox): the camera opens on it, and the map stays even when it has no results. */
  area?: { w: number; s: number; e: number; n: number } | null;
}) {
  const en = locale === "en";
  const boxRef = useRef<HTMLDivElement>(null);
  // Coming back: the map as it was left, from the first frame, while the new one loads under it.
  useLayoutEffect(() => { ponerFotoDelMapa(boxRef.current); }, []);
  const mapRef = useRef<MapLibreMap | null>(null);
  // Kept current below; the map's creation also calls it, for a tap made before the map was there.
  const searchThisAreaRef = useRef<() => void>(() => {});
  const ctxRef = useRef<Ctx | null>(null);
  const mediaCleanup = useRef<() => void>(() => {});
  const userLocationCleanup = useRef<() => void>(() => {});
  const [state, setState] = useState<"idle" | "ready" | "failed">("idle");
  const areaKey = area ? `${area.w},${area.s},${area.e},${area.n}` : "";
  // The rank is part of it: a filter can keep the same places and move their numbers.
  const key = `${areaKey}#${points.map((p) => `${p.id}:${p.lat},${p.lng}:${p.rank ?? ""}`).join("|")}`;
  const router = useRouter();
  // Phones, results map (searchArea): the place whose pin card is showing (null = none).
  const [cardId, setCardId] = useState<string | null>(null);
  // The person pans or zooms with the card open: it fades away until the next pin tap.
  const [cardAway, setCardAway] = useState(false);
  const cardIdRef = useRef<string | null>(null);
  useEffect(() => { cardIdRef.current = cardId; }, [cardId]);
  const frameRef = useRef<HTMLDivElement>(null);
  // Phones: select a place on the pin card (pin on top and inverted).
  const selectCard = (id: string) => {
    const ctx = ctxRef.current;
    if (ctx) {
      if (ctx.popup) closePopup(ctx);
      if (ctx.active && ctx.active !== id) setActive(ctx, ctx.active, false);
      ctx.active = id;
      setActive(ctx, id, true);
    }
    setCardId(id);
    setCardAway(false);
  };
  // Swiping the pin cards: the pin under the middle card lights up at once (same look as the selection, no pan).
  const previewCard = (id: string) => {
    const ctx = ctxRef.current;
    if (!ctx || ctx.active === id) return;
    if (ctx.active) setActive(ctx, ctx.active, false);
    ctx.active = id;
    setActive(ctx, id, true);
  };
  const selectCardRef = useRef(selectCard);
  useEffect(() => { selectCardRef.current = selectCard; });
  // «Buscar en esta zona»: shown after a move by the person on THIS map (`key`); «Buscando…» until the new results arrive.
  const [areaOffer, setAreaOffer] = useState<{ key: string; searching: boolean } | null>(null);
  const offer = areaOffer?.key === key ? areaOffer : null;
  // Pins of the results loaded later by infinite scroll (ccr:places-map-add from InfiniteMore). They join the map without
  // moving the camera; a new first page (other filters → other `key`) starts over.
  const [added, setAdded] = useState<{ key: string; points: PlacesMapPoint[] }>({ key, points: [] });
  const extra = added.key === key ? added.points : NO_POINTS;
  const extraRef = useRef<PlacesMapPoint[]>([]);
  useEffect(() => {
    extraRef.current = [];
    const onAdd = (event: Event) => {
      const incoming = (event as CustomEvent<{ points?: PlacesMapPoint[] }>).detail?.points ?? [];
      const seen = new Set([...points, ...extraRef.current].map((p) => p.id));
      const fresh = incoming.filter((p) => p && typeof p.lat === "number" && typeof p.lng === "number" && !seen.has(p.id) && (seen.add(p.id), true));
      if (!fresh.length) return;
      extraRef.current = [...extraRef.current, ...fresh];
      setAdded({ key, points: extraRef.current });
    };
    window.addEventListener("ccr:places-map-add", onAdd);
    return () => window.removeEventListener("ccr:places-map-add", onAdd);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || (points.length === 0 && !area)) return;
    let cancelled = false;
    let observer: IntersectionObserver | null = null;

    const fallar = () => { setState("failed"); if (searchArea) window.dispatchEvent(new Event(MAPA_NO_DISPONIBLE)); };

    const start = () => {
      observer?.disconnect();
      if (!supportsWebGL()) { fallar(); return; }
      // Icon renderer first, so every pin is drawn complete (no plain pin → icon swap).
      const needsGlyphs = points.some((p) => p.verticalId);
      Promise.all([loadMapLibre(), needsGlyphs ? (typeof window === "undefined" ? soloNavegador() : import("@/lib/maps/pin-glyphs")).then(({ loadPinGlyphs }) => loadPinGlyphs()).catch(() => null) : Promise.resolve(null)])
        .then(([lib, glyph]) => {
          if (cancelled || !boxRef.current) return;
          const map = createMap(lib, boxRef.current, {
            language: locale,
            center: points[0] ? [points[0].lng, points[0].lat] : [(area!.w + area!.e) / 2, (area!.s + area!.n) / 2],
            zoom,
            maxZoom: 18,
            cooperativeGestures: cooperative,
          });
          mapRef.current = map;
          syncStatusStripColor(map);
          // The results map under the phone sheet: the person's blue dot and «locate me» (Yelp).
          if (bare) userLocationCleanup.current = attachUserLocation(lib, map);
          const clustered = cluster && points.length > 1;
          const ctx: Ctx = { lib, map, en, byId: new Map(), popup: null, popupId: null, active: null, canHover: !!window.matchMedia?.("(hover: hover)").matches,
            points: new Map([...points, ...extraRef.current].map((p) => [p.id, p])), clustered, glyph, onMap: new Map(), labels: null,
            onPinTap: searchArea ? (id) => selectCardRef.current(id) : null };
          ctx.labels = attachPinLabels(map, () => labeledPins(ctx));
          ctxRef.current = ctx;
          // Same controls as the professionals map: zoom (+ fullscreen on the desktop results/branch maps).
          const nav = new lib.NavigationControl({ showCompass: false });
          const full = new lib.FullscreenControl();
          const syncControls = () => {
            const desktop = !window.matchMedia?.("(max-width: 1023px)").matches;
            const wantNav = bare ? desktop : true;
            const wantFull = (bare || cluster) && desktop;
            for (const [control, want] of [[nav, wantNav], [full, wantFull]] as const) {
              const added = map.hasControl(control);
              if (want && !added) map.addControl(control, "top-right");
              if (!want && added) map.removeControl(control);
            }
          };
          syncControls();
          const media = window.matchMedia?.("(max-width: 1023px)");
          media?.addEventListener?.("change", syncControls);
          mediaCleanup.current = () => media?.removeEventListener?.("change", syncControls);
          map.on("click", (e) => {
            const target = e.originalEvent?.target as HTMLElement | null;
            if (target?.closest?.(".ccr-pin, .ccr-popwrap")) return;
            hidePopup(ctx);
            setCardId(null);
            setCardAway(false);
          });
          let bounds = new lib.LngLatBounds();
          const encuadre = puntosParaEncuadrar(points, (p) => p);
          for (const p of encuadre) bounds.extend([p.lng, p.lat]);
          if (encuadre.length > 1) {
            const r = recortarACostaRica({ w: bounds.getWest(), s: bounds.getSouth(), e: bounds.getEast(), n: bounds.getNorth() });
            bounds = new lib.LngLatBounds([r.w, r.s], [r.e, r.n]);
          }
          if (!clustered) for (const p of ctx.points.values()) addPoint(ctx, p);
          // The bare map is the results map under the mobile sheet: keep the points above it.
          // A map-area search opens on the area the person chose (the same view), not on its pins.
          if (area) map.fitBounds([[area.w, area.s], [area.e, area.n]], { padding: 0, duration: 0 });
          // absolutePadding: the visible band becomes the map's own padding, so the sheet's re-framing (ccr:sheet-change)
          // keeps this view instead of shifting it a second time (QA prod 2026-12-21, /restaurantes opened on the ocean).
          else if (encuadre.length > 1) map.fitBounds(bounds, { padding: bare ? sheetAwarePadding(boxRef.current, 48) : 48, absolutePadding: true, maxZoom: 15, duration: 0 });
          else if (bare && encuadre.length === 1) map.jumpTo({ padding: paddingBox(sheetAwarePadding(boxRef.current, 48)) });
          if (searchArea) {
            // Only a gesture by the person counts (same rule as the professionals map): camera moves made by the page — the
            // fit above, the sheet re-framing, «Ver en el mapa» — carry no originalEvent and never offer the button.
            let byUser = false;
            map.on("movestart", (e) => {
              byUser = Boolean((e as { originalEvent?: unknown }).originalEvent);
              if (byUser && cardIdRef.current) setCardAway(true);
            });
            map.on("moveend", () => {
              if (!byUser || cancelled) return;
              byUser = false;
              setAreaOffer({ key, searching: false });
              window.dispatchEvent(new CustomEvent("ccr:search-area-visible", { detail: true }));
            });
          }
          // Buttons tapped while the map was on its way: answered now that it is framed.
          if (searchArea) {
            if (tomarPedido("ubicacion")) window.dispatchEvent(new Event(LOCATE_ME_EVENT));
            if (hayPedido("zona")) { window.dispatchEvent(new Event(BUSCANDO_EN_LA_ZONA)); searchThisAreaRef.current(); }
          }
          map.once("load", () => {
            if (cancelled) return;
            if (clustered) addClusteredMarkers(ctx);
            foldAttribution(map.getContainer());
            map.once("idle", () => foldAttribution(map.getContainer()));
            setState("ready");
          });
          map.on("error", () => { /* a failed tile keeps the rest of the map */ });
        })
        .catch(() => { if (!cancelled) fallar(); });
    };

    if (typeof IntersectionObserver === "undefined") start();
    else {
      observer = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) start(); }, { rootMargin: "300px" });
      observer.observe(box);
    }
    return () => {
      cancelled = true;
      observer?.disconnect();
      mediaCleanup.current();
      userLocationCleanup.current();
      userLocationCleanup.current = () => {};
      ctxRef.current?.labels?.dispose();
      ctxRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // `key` captures the points; the other props do not change per page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // «Buscar en esta zona»: the visible map becomes the bbox of the URL, replaced in place (the sheet keeps its position);
  // the server answers the new list and pins, numbered from 1. Province/canton, the distance reach and «Más cercanos» give
  // way to the area.
  const searchThisArea = () => {
    const bounds = mapRef.current?.getBounds();
    if (!searchArea || !bounds) return;
    tomarPedido("zona");
    const fixed = (n: number) => n.toFixed(5);
    const url = new URL(window.location.href);
    const sp = url.searchParams;
    for (const k of ["cursor", "page", "province", "canton", "radiusKm"]) sp.delete(k);
    if (sp.get("sort") === "distance") sp.delete("sort");
    sp.set("bbox", [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()].map(fixed).join(","));
    const destino = `${url.pathname}?${sp.toString().replace(/%2C/g, ",")}`;
    // The same area again: nothing will redraw, so the button must not stay searching.
    if (destino === window.location.pathname + window.location.search) { window.dispatchEvent(new CustomEvent("ccr:search-area-visible", { detail: false })); return; }
    setAreaOffer({ key, searching: true });
    // scroll: false on purpose: «search this area» changes the list in place, the map stays in view.
    router.replace(withPendingResults(destino), { scroll: false });
  };
  useEffect(() => { searchThisAreaRef.current = searchThisArea; });
  useEffect(() => {
    if (!searchArea) return;
    const run = () => searchThisAreaRef.current();
    window.addEventListener("ccr:search-this-area", run);
    return () => window.removeEventListener("ccr:search-this-area", run);
  }, [searchArea]);

  // Card → pin: hovering a result card highlights its pin (delegated), like the professionals list.
  useEffect(() => {
    let current: string | null = null;
    const cardId = (t: EventTarget | null): string | null => {
      const branch = (t as HTMLElement | null)?.closest?.("[data-branch-slug]")?.getAttribute("data-branch-slug");
      if (branch) return branch;
      const c = (t as HTMLElement | null)?.closest?.("[data-search-item^='p:']") as HTMLElement | null;
      return c ? (c.getAttribute("data-search-item") ?? "").slice(2) : null;
    };
    const pin = (id: string | null, on: boolean) => {
      const el = id ? ctxRef.current?.byId.get(id) : null;
      if (el) { el.classList.toggle("is-active", on); el.style.zIndex = on ? "9999" : ""; }
    };
    const onOver = (e: MouseEvent) => {
      const id = cardId(e.target);
      if (id && id !== current) { pin(current, false); current = id; pin(id, true); }
    };
    const onOut = (e: MouseEvent) => {
      if (cardId(e.target) && !cardId(e.relatedTarget)) { pin(current, false); current = null; }
    };
    document.addEventListener("mouseover", onOver);
    document.addEventListener("mouseout", onOut);
    return () => { document.removeEventListener("mouseover", onOver); document.removeEventListener("mouseout", onOut); };
  }, []);

  // The results sheet moved: keep the pins framed in the part of the map that is still visible.
  useEffect(() => {
    const onSheet = () => {
      const ctx = ctxRef.current;
      // The pin card lowered the sheet: the map stays on the selected place.
      if (!ctx || !bare || !boxRef.current || isMapCardOpen()) return;
      ctx.map.easeTo({ padding: paddingBox(sheetAwarePadding(boxRef.current, 48)), zoom: zoomForSheet(ctx.map), duration: 300 });
    };
    window.addEventListener("ccr:sheet-change", onSheet);
    return () => window.removeEventListener("ccr:sheet-change", onSheet);
  }, [bare]);

  // Pins added after the map started (infinite scroll): into the cluster source, or one marker each. No fitBounds.
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx || !extra.length) return;
    const fresh = extra.filter((p) => !ctx.points.has(p.id));
    if (!fresh.length) return;
    for (const p of fresh) ctx.points.set(p.id, p);
    if (!ctx.clustered) { for (const p of fresh) addPoint(ctx, p); return; }
    // Before «load» the source does not exist yet: addClusteredMarkers will read ctx.points then.
    (ctx.map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(clusterData(ctx.points.values()));
  }, [extra, state]);

  // «Ver en el mapa» on a result card (ccr:places-map-focus {id}): fly to that place and open its pin card.
  useEffect(() => {
    const onFocus = (event: Event) => {
      const id = (event as CustomEvent<{ id?: string }>).detail?.id;
      const ctx = ctxRef.current;
      const p = id ? ctx?.points.get(id) ?? null : null;
      if (!ctx || !p) return;
      ctx.map.flyTo({ center: [p.lng, p.lat], zoom: Math.max(ctx.map.getZoom(), 16), duration: 600 });
      // Phones on the results map: the same pin card as a pin tap; elsewhere the mini-card.
      window.setTimeout(() => {
        if (!ctxRef.current) return;
        if (ctxRef.current.onPinTap && isPhone()) ctxRef.current.onPinTap(p.id);
        else openPopup(ctxRef.current, p);
      }, 650);
    };
    window.addEventListener("ccr:places-map-focus", onFocus);
    return () => window.removeEventListener("ccr:places-map-focus", onFocus);
  }, []);

  const closeCard = () => {
    const ctx = ctxRef.current;
    if (ctx?.active) { setActive(ctx, ctx.active, false); ctx.active = null; }
    setCardId(null);
    setCardAway(false);
  };
  // Bring the place into the band between the floating search card and the pin card; a place grouped inside a cluster is
  // zoomed in first so its pin appears.
  const revealPin = (id: string, cardTop: number) => {
    const ctx = ctxRef.current;
    const p = ctx?.points.get(id);
    if (!ctx || !p) return;
    const map = ctx.map;
    const duration = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 0 : 450;
    const w = map.getContainer().clientWidth;
    const top = 140;
    const bottom = Math.max(top + 40, cardTop - 24);
    const pan = () => {
      const pt = map.project([p.lng, p.lat]);
      if (pt.x >= 32 && pt.x <= w - 32 && pt.y - PIN_RADIUS >= top && pt.y + PIN_RADIUS <= bottom) return;
      map.panBy([pt.x - w / 2, pt.y - (top + bottom) / 2], { duration });
    };
    if (ctx.clustered && !ctx.onMap.has(id)) {
      // Listen first: with no animation (reduced motion) moveend fires inside easeTo.
      map.once("moveend", pan);
      map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 16), duration });
    } else pan();
  };
  const cardItems = useMemo<MapCardItem[]>(() => {
    if (!searchArea) return [];
    const seen = new Set<string>();
    return [...points, ...extra]
      .filter((p) => !!p.href && !seen.has(p.id) && (seen.add(p.id), true))
      .map((p) => {
        const name = p.name ?? p.label;
        // The most useful direct action (WhatsApp, else Llamar, else Cómo llegar): tapping the card already opens the page.
        const cta = p.primary ? <PlaceActionButton action={p.primary} /> : undefined;
        return {
          id: p.id, name, href: p.href!, rating: p.rating ?? null, reviewCount: p.ratingCount ?? 0, sub: p.sub, meta: p.meta,
          extra: p.open, extraTone: p.open ? (p.openNow ? "open" : "closed") : undefined, photo: p.photo ?? null, business: p.verticalId ? { verticalId: p.verticalId, logo: p.logo } : null, cta,
        } satisfies MapCardItem;
      });
  }, [searchArea, points, extra]);

  if (points.length === 0 && !area) return null;
  return (
    <div ref={frameRef} className={`ccr-pmap relative overflow-hidden bg-[#eef2f6] ${bare ? "" : "rounded-2xl border border-[#d7e1ea] "}${className}`} data-places-map={points.length + extra.length} data-map-state={state} onMouseMove={(e) => ctxRef.current && hoverProximity(ctxRef.current, e)} onMouseLeave={() => ctxRef.current && hidePopup(ctxRef.current)}>
      <style dangerouslySetInnerHTML={{ __html: PIN_CSS }} />
      {/* Inline position: maplibre-gl.css sets `.maplibregl-map{position:relative}`, which beat a Tailwind
          `absolute inset-0` and left the map 0 px tall (clipped by its overflow:hidden). */}
      <div ref={boxRef} style={{ position: "absolute", inset: 0, zIndex: 0 }} role="region" aria-label={label} />
      {/* Phones, results map: the swipeable pin card, a sibling of the map so swipes never pan it. */}
      {searchArea && (
        <MapResultCarousel
          en={en}
          items={cardItems}
          activeId={cardId}
          away={cardAway}
          containerRef={frameRef}
          onSelect={selectCard}
          onPreview={previewCard}
          onClose={closeCard}
          onOpen={(item) => { closeCard(); window.dispatchEvent(new Event("ccr:navigating")); abrirPantalla(item.href); }}
          onReveal={revealPin}
        />
      )}
      {/* Computers: the same button as the professionals map (phones use the layout's rectangular pill). */}
      {searchArea && offer && (
        <button
          type="button"
          data-map-search-area
          onClick={searchThisArea}
          disabled={offer.searching}
          className="absolute left-1/2 top-3 z-20 hidden min-h-10 max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center justify-center gap-1.5 rounded-full py-1.5 border border-[#d7e1ea] bg-white px-4 text-sm font-extrabold text-[#162543] shadow-lg transition hover:bg-[#f9fafb] active:scale-95 disabled:cursor-wait disabled:opacity-90 lg:inline-flex"
        >
          {offer.searching ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#009FD9]" aria-hidden /> : <RefreshCw className="h-4 w-4 shrink-0 text-[#162543]" aria-hidden />}
          <span className="min-w-0 break-words">
            {offer.searching ? (en ? "Searching..." : "Buscando...") : en ? "Search this area" : "Buscar en esta zona"}
          </span>
        </button>
      )}
      {state !== "ready" && (
        // While it loads the box is only its quiet map colour (owner 2026-12-22); the words are for screen readers.
        <p className={state === "failed" ? "pointer-events-none absolute inset-0 grid place-items-center px-4 text-center text-sm text-slate-600" : "sr-only"} aria-live="polite">
          {state === "failed"
            ? en ? "The map could not be shown in this browser." : "No se pudo mostrar el mapa en este navegador."
            : en ? "Loading map" : "Cargando mapa"}
        </p>
      )}
    </div>
  );
}
