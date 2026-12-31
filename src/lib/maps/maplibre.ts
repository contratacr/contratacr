// Map DISPLAY for the whole app: MapLibre GL JS + OpenFreeMap vector tiles
// (owner decision 2026-11-18). Google is kept ONLY for address autocomplete and
// geocoding (src/lib/maps/loader.ts), loaded when the user focuses an address
// field, so pages that only show a map never request Google.
//
// MapLibre (~1 MB minified, WebGL2) is never in a page's initial bundle: every
// map component calls `loadMapLibre()` from an effect, which `import()`s
// ./maplibre-runtime (library and worker URL) as a separate client-only chunk.
// Its stylesheet is a static import of each map component (see the note in
// ./maplibre-runtime). MapLibre 6 is ESM-only: a namespace import, no default.
//
// Tiles/style: `NEXT_PUBLIC_MAP_STYLE_URL` (any MapLibre style JSON). Default is
// OpenFreeMap «liberty», toned down by `brandMapStyle()` (2026-11-19: positron was
// greyscale and the owner found it dull). See
// docs/maps-maplibre.md for the fallbacks (MapTiler, Stadia, self-hosted PMTiles)
// and the CSP hosts each one needs.

import { soloNavegador } from "@/lib/solo-navegador";
import { recordarFotoDelMapa } from "@/lib/maps/foto-del-mapa";
import type { Map as MapLibreMap, MapOptions, StyleSpecification } from "maplibre-gl";

export type MapLibreModule = typeof import("maplibre-gl");

export const DEFAULT_MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

export function mapStyleUrl(): string {
  const configured = process.env.NEXT_PUBLIC_MAP_STYLE_URL?.trim();
  return configured && /^https:\/\//.test(configured) ? configured : DEFAULT_MAP_STYLE_URL;
}

// Map label glyphs (Noto Sans, OFL) for the ranges Costa Rica needs — Latin,
// Latin Extended and general punctuation — are served from our own origin
// (public/map-fonts). Same-origin fetches avoid Safari's cross-origin errors on
// cancelled glyph requests and spare a third-party round trip; any other range
// still comes from the style's own glyph server.
const LOCAL_GLYPH_STACKS: Record<string, string> = {
  "Noto Sans Regular": "noto-sans-regular",
  "Noto Sans Bold": "noto-sans-bold",
  "Noto Sans Italic": "noto-sans-italic",
};
const LOCAL_GLYPH_RANGES = new Set(["0-255", "256-511", "8192-8447"]);

/** Rewrites an OpenFreeMap glyph URL to the self-hosted copy when we have it. */
export function localGlyphUrl(url: string, origin: string): string | null {
  const match = /^https:\/\/tiles\.openfreemap\.org\/fonts\/([^/]+)\/(\d+-\d+)\.pbf$/.exec(url);
  if (!match) return null;
  let stack: string;
  try {
    stack = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  const folder = LOCAL_GLYPH_STACKS[stack];
  if (!folder || !LOCAL_GLYPH_RANGES.has(match[2])) return null;
  return `${origin}/map-fonts/${folder}/${match[2]}.pbf`;
}

// Map colours (owner, 2026-11-19: «muy apagado»). OpenFreeMap «liberty» as is
// paints every street yellow, shows bus/shop icons from zoom 15 and extrudes
// buildings: our cyan pins got lost. `brandMapStyle()` keeps its colour (green
// parks and forest, blue water, shaded relief at country zoom, pink hospitals)
// and (2026-11-21) matches the production Google map: light-grey land, aqua water, mint parks, blue-grey
// streets, no third-party POI icons, flat buildings. Only
// colours/visibility change, so it needs no extra request; it applies only to
// the OpenFreeMap liberty style (a custom NEXT_PUBLIC_MAP_STYLE_URL is left as is).
type StyleLayer = StyleSpecification["layers"][number];
const BRAND_FILLS: Record<string, string> = {
  // Production (Google) map: light-mint land everywhere, mint parks, light-grey urban areas, aqua water.
  background: "#cdf1de",
  water: "#83d7ea",
  park: "#c2e9d2",
  landcover_wood: "hsla(150,45%,76%,0.45)",
  landcover_grass: "#c4ecd5",
  landuse_residential: "#f2f2f2",
  landuse_hospital: "#f8e3e8",
  building: "#e6e8ec",
};
/** Land (background layer) of the branded map: mint up to zoom 11.5, easing to urban grey at 13.5. */
export const MAP_LAND_COLOR = BRAND_FILLS.background;
const MAP_LAND_URBAN = "#f3f4f4";
const LAND_ZOOM_FROM = 11.5;
const LAND_ZOOM_TO = 13.5;

/** The land colour the branded map paints at a zoom (same linear RGB interpolation as its background layer). */
export function mapLandColorAt(zoom: number): string {
  const t = Math.min(1, Math.max(0, (zoom - LAND_ZOOM_FROM) / (LAND_ZOOM_TO - LAND_ZOOM_FROM)));
  const rgb = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const ch = [0, 1, 2].map((i) => Math.round(rgb(MAP_LAND_COLOR, i) + (rgb(MAP_LAND_URBAN, i) - rgb(MAP_LAND_COLOR, i)) * t));
  return `rgb(${ch.join(",")})`;
}

/**
 * Keeps the phone map's status-bar strip ([data-status-strip], DirectoryQuickNav) the colour of the land under it as
 * the map zooms, so Safari's solid status bar matches the map. Writes to the strip only, never the root (no restyle
 * of the page per pinch frame). No strip or a custom style: nothing to do.
 */
export function syncStatusStripColor(map: MapLibreMap) {
  if (!isBrandedStyle(mapStyleUrl())) return;
  let last = "";
  const paint = () => {
    const strip = document.querySelector<HTMLElement>("[data-status-strip]");
    if (!strip) return;
    const colour = mapLandColorAt(map.getZoom());
    if (colour !== last) strip.style.backgroundColor = last = colour;
  };
  paint();
  map.on("zoom", paint);
}

const isBrandedStyle = (styleUrl: string) => /^https:\/\/tiles\.openfreemap\.org\/styles\/liberty\/?$/.test(styleUrl);

const BRAND_WATERWAYS = new Set(["waterway_river", "waterway_other", "waterway_tunnel"]);
// natural_earth is the grey shaded-relief raster of the country view: it made the land read grey and hatched.
const HIDDEN_LAYER = /^poi_|^building-3d$|one_way_arrow|^natural_earth$|^park_outline$/;

function brandRoadColor(id: string): string | null {
  // Same blue-grey streets as the production (Google) results map: white streets vanish on its light land.
  const casing = id.includes("casing");
  if (id.includes("motorway")) return casing ? "#a2b0c2" : "#b4c1d1";
  if (id.includes("trunk_primary")) return casing ? "#b2bfce" : "#c3cedb";
  if (/secondary_tertiary|_link|street|minor|service_track/.test(id)) return casing ? "#c3ccd8" : "#d3dbe5";
  return null;
}

function brandLayer(layer: StyleLayer): StyleLayer | null {
  if (HIDDEN_LAYER.test(layer.id)) return null;
  const fill = BRAND_FILLS[layer.id];
  // Land: mint from country to district zoom, easing to the light grey of built-up streets at street zoom (the
  // production map is grey where it is urban and mint where it is green; parks and grass stay mint on top).
  if (fill && layer.type === "background") return { ...layer, paint: { ...layer.paint, "background-color": ["interpolate", ["linear"], ["zoom"], LAND_ZOOM_FROM, fill, LAND_ZOOM_TO, MAP_LAND_URBAN] } };
  if (fill && layer.type === "fill") return { ...layer, paint: { ...layer.paint, "fill-color": fill, ...(layer.id === "park" ? { "fill-outline-color": "rgba(0,0,0,0)" } : {}) } };
  if (layer.type === "line" && BRAND_WATERWAYS.has(layer.id)) return { ...layer, paint: { ...layer.paint, "line-color": "#83d7ea" } };
  if (layer.type === "line" && layer["source-layer"] === "transportation") {
    const color = brandRoadColor(layer.id);
    if (color) return { ...layer, paint: { ...layer.paint, "line-color": color } };
  }
  if (layer.type === "symbol" && layer.id === "waterway_line_label") return { ...layer, paint: { ...layer.paint, "text-color": "#3d6f9e" } };
  return layer;
}

/** Recolours OpenFreeMap «liberty» for ContrataCR; any other style is returned unchanged. */
export function brandMapStyle(style: StyleSpecification, styleUrl: string): StyleSpecification {
  if (!isBrandedStyle(styleUrl)) return style;
  return { ...style, layers: style.layers.flatMap((layer) => brandLayer(layer) ?? []) };
}

let modulePromise: Promise<MapLibreModule> | null = null;

export function loadMapLibre(): Promise<MapLibreModule> {
  if (typeof window === "undefined") return Promise.reject(new Error("MapLibre is client-only"));
  if (!modulePromise) {
    modulePromise = (typeof window === "undefined" ? soloNavegador() : import("./maplibre-runtime"))
      .then(({ maplibre }) => maplibre)
      .catch((error: unknown) => {
        modulePromise = null;
        throw error;
      });
  }
  return modulePromise;
}

/** MapLibre's own UI strings (controls, cooperative-gesture hint) in the page language, «usted» in Spanish. */
export function mapLocale(locale: string): Record<string, string> | undefined {
  if (locale === "en") return undefined; // MapLibre defaults are English
  return {
    "AttributionControl.ToggleAttribution": "Mostrar u ocultar la atribución",
    "AttributionControl.MapFeedback": "Comentarios sobre el mapa",
    "CooperativeGesturesHandler.MacHelpText": "Use ⌘ + desplazamiento para acercar o alejar el mapa",
    "CooperativeGesturesHandler.WindowsHelpText": "Use Ctrl + desplazamiento para acercar o alejar el mapa",
    "CooperativeGesturesHandler.MobileHelpText": "Use dos dedos para mover el mapa",
    "FullscreenControl.Enter": "Ver en pantalla completa",
    "FullscreenControl.Exit": "Salir de pantalla completa",
    "GeolocateControl.FindMyLocation": "Mostrar mi ubicación",
    "GeolocateControl.LocationNotAvailable": "Ubicación no disponible",
    "LogoControl.Title": "Logotipo de MapLibre",
    "Map.Title": "Mapa",
    "Marker.Title": "Marcador del mapa",
    "NavigationControl.ResetBearing": "Arrastre para girar el mapa; pulse para volver al norte",
    "NavigationControl.ZoomIn": "Acercar",
    "NavigationControl.ZoomOut": "Alejar",
    "Popup.Close": "Cerrar",
  };
}

export function supportsWebGL(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    // MapLibre 6 dropped WebGL 1: without WebGL 2 the Map constructor throws.
    return !!canvas.getContext("webgl2");
  } catch {
    return false;
  }
}

type CreateMapOptions = Omit<MapOptions, "container" | "style" | "locale"> & { language?: string };

/**
 * One place that builds every map: style from env, page-language UI strings,
 * compact OSM/OpenFreeMap attribution (the style's TileJSON supplies the text),
 * no rotation (pins are flat), and no telemetry/logos beyond MapLibre's default.
 */
export function createMap(
  maplibre: MapLibreModule,
  container: HTMLElement,
  { language = "es", ...options }: CreateMapOptions,
): MapLibreMap {
  const styleUrl = mapStyleUrl();
  const map = new maplibre.Map({
    container,
    style: styleUrl,
    transformStyle: (_previous, next) => brandMapStyle(next, styleUrl),
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    maxPitch: 0,
    locale: mapLocale(language),
    transformRequest: (url, resourceType) => {
      if (resourceType !== "Glyphs") return undefined;
      const local = localGlyphUrl(url, window.location.origin);
      return local ? { url: local } : undefined;
    },
    ...options,
  });
  recordarFotoDelMapa(map, container);
  return map;
}

/** Costa Rica with its islands near the coast (west, south, east, north). Isla del Coco is left out on purpose. */
const COSTA_RICA_BOX = { w: -86.0, s: 8.0, e: -82.5, n: 11.25 } as const;
export function enCostaRica(lng: number, lat: number) {
  return lng >= COSTA_RICA_BOX.w && lng <= COSTA_RICA_BOX.e && lat >= COSTA_RICA_BOX.s && lat <= COSTA_RICA_BOX.n;
}
/**
 * The points a results map frames when it opens (owner 2026-12-21): those in Costa Rica. One place with coordinates in
 * Panama or at sea stretched the frame to southern Costa Rica and Panama with a lone pin at the edge. A pin outside is
 * still drawn; it only does not decide the first view. With no point inside, all of them.
 */
export function puntosParaEncuadrar<T>(points: T[], pos: (p: T) => { lng: number; lat: number }): T[] {
  const dentro = points.filter((p) => { const { lng, lat } = pos(p); return enCostaRica(lng, lat); });
  return dentro.length ? dentro : points;
}

/** Fallback frame when no result is in Costa Rica: never wider than the country box. */
export function recortarACostaRica(b: { w: number; s: number; e: number; n: number }) {
  const w = Math.max(b.w, COSTA_RICA_BOX.w), e = Math.min(b.e, COSTA_RICA_BOX.e);
  const s = Math.max(b.s, COSTA_RICA_BOX.s), n = Math.min(b.n, COSTA_RICA_BOX.n);
  return w <= e && s <= n ? { w, s, e, n } : b;
}

/** Where the results sheet rests (px from the top of the screen), or null without one. The sheet publishes its resting
 * top (search-results-layout); a value left by another page is ignored when no sheet is on screen. */
export function sheetRestingTop(): number | null {
  if (typeof document === "undefined") return null;
  const sheet = document.querySelector<HTMLElement>(".ccr-search-bottom-sheet");
  if (!sheet || !sheet.getClientRects().length) return null;
  const top = (window as unknown as { __ccrSheetTop?: number }).__ccrSheetTop;
  return typeof top === "number" && Number.isFinite(top) ? top : Math.round(window.innerHeight * 0.44);
}

/**
 * Padding for a results map that sits UNDER the phone results sheet and the floating search card (QA prod 2026-12-21).
 * It is the visible band of the map (below the card, above the sheet's resting top) plus `base` px of margin. Use it as
 * the map's OWN padding: every fitBounds that takes it passes `absolutePadding: true` (fitBounds otherwise ADDS its
 * padding to the map's current one) and the sheet handlers set it with easeTo. Before, a fit offset the pins for the
 * sheet, then the sheet handler set the same padding again: the pins ended under the card with the ocean below
 * (/restaurantes), and a later fit (back from a profile, late results) counted it twice. Desktop: plain `base`.
 */
export function sheetAwarePadding(container: HTMLElement, base: number) {
  if (typeof window === "undefined" || !window.matchMedia("(max-width: 1023px)").matches) return base;
  const rect = container.getBoundingClientRect();
  if (rect.height <= 0) return base;
  // The floating card covers the top of the map: its real bottom edge (a long title wraps to two lines).
  const card = document.querySelector<HTMLElement>("[data-quick-nav-floating] [data-ccr-menu-row]") ?? document.querySelector<HTMLElement>("[data-quick-nav-floating]");
  const cardRect = card?.getBoundingClientRect();
  let cardBottom = cardRect && cardRect.height > 0 && cardRect.top < rect.top + rect.height * 0.4 ? Math.max(0, cardRect.bottom - rect.top) : 0;
  // «Buscar en esta zona» and «mi ubicación» sit under the card from the first framing: no pin under them.
  for (const boton of document.querySelectorAll<HTMLElement>(".ccr-search-area-pill button")) {
    const b = boton.getBoundingClientRect();
    if (b.height > 0 && b.top < rect.top + rect.height * 0.4) cardBottom = Math.max(cardBottom, b.bottom - rect.top);
  }
  const sheetTop = sheetRestingTop();
  const hidden = sheetTop === null ? 0 : Math.max(0, rect.bottom - sheetTop);
  let top = Math.round(cardBottom + base / 2);
  let bottom = Math.round(hidden + base / 2);
  // Never leave less than 100 px to fit into: maplibre does not move a map that cannot fit.
  const room = 100;
  if (rect.height - top - bottom < room) {
    bottom = Math.max(base / 2, rect.height - top - room);
    top = Math.max(base / 2, Math.min(top, rect.height - bottom - room));
  }
  return { top: Math.max(base / 2, top), bottom: Math.max(base / 2, bottom), left: base, right: base };
}

/** The same padding as an object, for easeTo/jumpTo. */
export function paddingBox(padding: number | { top: number; bottom: number; left: number; right: number }) {
  return typeof padding === "number" ? { top: padding, bottom: padding, left: padding, right: padding } : padding;
}

/** Plain-URL directions (no API, no key): Google Maps and Waze open their own app or site. */
export function directionsLinks(lat: number, lng: number) {
  const ll = `${lat},${lng}`;
  return {
    osm: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`,
    google: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(ll)}`,
    waze: `https://waze.com/ul?ll=${encodeURIComponent(ll)}&navigate=yes`,
  };
}

/** Like Yelp: as the results sheet rises the map zooms out, and as it lowers it zooms in, so the same area stays in the part
 * of the map that is visible (zoom changes by log2 of the change in visible height). */
const lastVisible = new WeakMap<object, number>();
export function zoomForSheet(map: { getZoom(): number; getContainer(): HTMLElement }) {
  const top = (window as unknown as { __ccrSheetTop?: number }).__ccrSheetTop ?? window.innerHeight * 0.5;
  const rect = map.getContainer().getBoundingClientRect();
  const visible = Math.max(80, Math.min(rect.bottom, top) - rect.top - 84);
  const before = lastVisible.get(map) ?? visible;
  lastVisible.set(map, visible);
  const z = map.getZoom() + Math.log2(visible / before);
  return Math.max(5, Math.min(18, z));
}
