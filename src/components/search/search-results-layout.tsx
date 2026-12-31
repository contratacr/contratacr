"use client";

import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import { AlCuerpo } from "@/components/ui/al-cuerpo";
import { useSheetExit } from "@/lib/ui/sheet-exit";
import { manageModalFocus } from "@/lib/modal-focus";
import { useLateResults } from "@/components/search/late-results";
import { RESULTS_PENDING } from "@/lib/search/results-pending";
import { AgarreDeHoja, useArrastrarParaCerrar } from "@/lib/ui/hoja-arrastrable";
import { PantallaFija } from "@/components/util/pantalla-fija";
import { EnlaceDeFiltro } from "@/components/search/enlace-de-filtro";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LOCATE_ME_EVENT } from "@/lib/maps/user-location";
import { preconnect, preload } from "react-dom";
import { calentarMapa } from "@/lib/maps/calentar";
import { DEFAULT_MAP_STYLE_URL, mapStyleUrl } from "@/lib/maps/maplibre";
import { BUSCANDO_EN_LA_ZONA, MAPA_NO_DISPONIBLE, hayPedido, pedirAlMapa } from "@/lib/maps/pedidos-al-mapa";
import { BotonesDelMapa } from "@/components/search/botones-del-mapa";
import type { PinIconKey } from "@/lib/maps/pin-glyphs";
import { SearchMapPanel, type MapFocusTarget, type MapProfessional } from "@/components/maps/search-map-panel";
import { FiltersColumn } from "@/components/directory/result-chips";
import { TituloEnUnaLinea } from "@/components/search/titulo-en-una-linea";
import { Skeleton } from "@/components/ui/content-loading";
import "./movimiento-busqueda.css";
import { APP_RESUME_EVENT } from "@/lib/app-events";
import { CAPA_HOJA } from "@/lib/capas";
import { NOTICE_SHEET_VAR } from "@/lib/privacy/cookie-notice-early";
import { OPTIONAL_CONSENT_EVENT } from "@/lib/privacy/optional-consent";
import { regresoPorHistorial, seEstaReponiendo } from "@/lib/volver-por-historial";

// Read before React hydrates this screen: its map is already on view, so its files start now (calentar.ts).
if (typeof document !== "undefined" && document.querySelector("[data-mapa-de-resultados]")?.getClientRects().length) calentarMapa();

interface SearchResultsLayoutProps {
  children: React.ReactNode; // server-rendered list column (cards + pagination)
  filters: React.ReactNode; // the <SearchFilters/> desktop sidebar control
  quickFilters?: React.ReactNode;
  /** The drawer variant of the filters (a <SearchFilters closable/> whose header X
   *  dispatches `ccr:close-filters`). Falls back to `filters` if omitted. */
  drawerFilters?: React.ReactNode;
  /** Mobile-only "<N> profesionales en <área>" count shown in the sheet header. */
  countLabel?: string;
  /** Computers (owner 2026-12-11, Yelp): the always-open filters sidebar on the left of the results. */
  sidebar?: React.ReactNode;
  /** La salida de los filtros, junto al conteo. */
  limpiar?: { href: string; label: string };
  /** Phones (2026-12-10): results behind the filters panel, for its «Ver N resultados» button. */
  resultsTotal?: number;
  mapData?: MapProfessional[];
  apiKey?: string;
  /** Another map for the same slot (the directory places map). When set, the
   *  professionals map is not rendered; the layout, sheet and drawer stay the same. */
  map?: React.ReactNode;
  locale: string;
  /** proId → card number (1..N) for THIS page, mirrored on the map pins. */
  numbering?: Record<string, number>;
  hasActiveFilters?: boolean;
  mapFocusTarget?: MapFocusTarget | null;
  /** The icon inside every pin of the professionals map (what is being searched). */
  mapPinIcon?: PinIconKey;
  resetKey?: string;
  /** Set only while part of the results streams in: what arrives for this search completes the map and the counts. */
  lateKey?: string;
  /** Sin resultados el mapa no tiene nada que enseñar: el panel abre extendido
   *  para que el aviso y su salida se lean sin arrastrarlo. */
  sinResultados?: boolean;
  /** En la app, la pestaña «Profesionales» tiene que abrir la BÚSQUEDA —la
   *  barra y la lista—, no el mapa: el mapa queda un gesto más abajo. */
  hojaAbiertaAlInicio?: boolean;
  /** The count is still on its way (a grey line holds its place). */
  conteoPendiente?: boolean;
  /** Kept for callers; no longer changes the first position: every results map (professionals and directory sections)
   *  opens at the middle detent, map on the top ~44% (owner 2026-12-09, Yelp app). */
  mapaPrimero?: boolean;
  /** Phones: only the map and pins (owner, 2026-11-26: businesses) — the sheet keeps the filters and the count, no cards. */
  soloMapa?: boolean;
  /** Map-only screens (phones): chips floating over the map under the search card, instead of a bottom sheet. */
  floatingFilters?: React.ReactNode;
  /** Mobile title row of the sheet header (Yelp app model): bold category, grey place and a Map/List toggle that
   *  moves the sheet between its lowest and highest stops. */
  titleRow?: { title: string; subtitle?: string; mapLabel: string; listLabel: string };
  /** Movimiento 2026-12-16, each page its own combination: «busqueda» (/buscar) crossfades the
   *  count when the results change (C5); «seccion» (section map pages) compacts the sheet header as the list
   *  scrolls (C4). Without it, neither. */
  movimiento?: "busqueda" | "seccion";
}

// Three mobile detents, as in the Yelp app (owner 2026-12-09): PEEK (only the handle and the chips above the bottom bar,
// sheet top at ~80%), MID (the default: the map keeps the top ~44% of the screen) and FULL (just under the compact
// search card, with a strip of map between them). The values below are the server's first paint; after hydration they
// are measured (mobileSheetSnapPoints).
const MAP_PEEK = 0.2;
const CARD_PEEK = 0.56;
const FULL = 0.94;
// With the cookie notice open (phones, cookie-notice-prepaint.ts) the map still keeps at least 30% of the screen.
const MID_WITH_NOTICE_MAX = 0.7;
const SSR_SNAP_POINTS = [MAP_PEEK, CARD_PEEK, FULL] as const;
// A sheet that opens extended is painted at FULL: the transform clamps it to the CSS height (ALTO_EXTENDIDO), so the
// first paint already equals the measured extended snap.
const SSR_OPEN = FULL;
// Floating search card (phones): ~60px tall over the map, ~42px when the sheet is full; the sheet stops this far below
// its compact bottom edge. --ccr-sheet-top-gap (globals.css) says the same in CSS for the first paint.
const CARD_COMPACT_PX = 42;
const CARD_SHEET_GAP = 12;
// El alto de reposo de la hoja, en unidades del navegador: idéntico en el
// servidor y en el teléfono, así que no hay un segundo pintado que corrija.
// --ccr-alto-hoja (globals.css): in the app, the screen without the keyboard. The sheet of a typed search was born with the
// keyboard still going down: small, and it grew when it finished (owner 2026-12-24).
const ALTO_EXTENDIDO = `calc(var(--ccr-alto-hoja, 100dvh) - var(--ccr-native-header-height, 124px) - var(--ccr-sheet-top-gap, 58px))`;
// Settle without overshoot (an overshoot would slide the sheet under the search card). B9 (movimiento 2026-12-16):
// 350 ms on the house easing; the floating card follows (movimiento-busqueda.css).
const SHEET_TRANSITION = "transform .35s var(--ease-ccr, cubic-bezier(.23,1,.32,1))";

// COMING BACK FROM A PROFILE (phones): the sheet returns as it was, full («Ver lista») or in the middle, noted per address.
// Only for a return through the history; a new visit opens as always. The server never knows it: in a document that the
// browser itself reopens it is applied after hydration (layout effect).
const CLAVE_VISTA = "ccr:vista-hoja";
const claveDeVista = () => window.location.pathname + window.location.search;
let documentoSinHoja = true;

function leerVistas(): Record<string, "list" | "mid"> {
  try { return JSON.parse(sessionStorage.getItem(CLAVE_VISTA) || "{}"); } catch { return {}; }
}
function anotarVista(vista: "list" | "mid") {
  try {
    const { [claveDeVista()]: previa, ...otras } = leerVistas();
    if (previa === vista) return;
    // The latest 30 addresses are plenty for the back trail of a tab.
    sessionStorage.setItem(CLAVE_VISTA, JSON.stringify(Object.fromEntries([...Object.entries(otras).slice(-29), [claveDeVista(), vista]])));
  } catch { /* no storage: it opens in the middle, as before */ }
}
const alturaDeVista = (vista: "list" | "mid" | undefined): number | null => (vista === "list" ? SSR_OPEN : vista === "mid" ? CARD_PEEK : null);
function alturaAlVolver(): number | null {
  return regresoPorHistorial() ? alturaDeVista(leerVistas()[claveDeVista()]) : null;
}

function mobileSheetSnapPoints(): readonly number[] {
  if (typeof window === "undefined") return SSR_SNAP_POINTS;
  const viewportHeight = window.innerHeight || 1;
  const sheet = document.querySelector<HTMLElement>(".ccr-search-bottom-sheet");
  let fullPx = sheet?.offsetHeight ?? 0;
  if (!fullPx) {
    // 0px is a real header height (map screens with the floating card).
    const parsedHeader = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ccr-native-header-height"));
    fullPx = viewportHeight - (Number.isFinite(parsedHeader) ? parsedHeader : 124) - 58;
  }
  // The full detent never reaches the floating card: its compact bottom edge (a wrapped title makes it taller) + a gap.
  const card = document.querySelector<HTMLElement>("[data-quick-nav-floating] [data-ccr-menu-row]");
  if (card && card.getClientRects().length) {
    const search = card.querySelector<HTMLElement>("[data-quick-nav-search]");
    const compact = Math.max(CARD_COMPACT_PX, (search?.offsetHeight ?? 0) + 6);
    const sheetTop = card.getBoundingClientRect().top + compact + CARD_SHEET_GAP;
    fullPx = Math.min(fullPx, viewportHeight - sheetTop);
  }
  const expanded = Math.max(0.5, Math.min(0.98, fullPx / viewportHeight));
  // First visit with the cookie notice open: the middle stop rises just enough to keep the first card's button above it.
  const conAviso = Number.parseFloat(document.documentElement.style.getPropertyValue(NOTICE_SHEET_VAR)) || 0;
  const mid = Math.min(Math.max(CARD_PEEK, Math.min(MID_WITH_NOTICE_MAX, conAviso / viewportHeight)), expanded - 0.15);
  // Peek: the handle, chips and count above the app's floating bottom bar (none in the browser).
  const barra = document.querySelector<HTMLElement>("nav.ccr-native-bottom-nav")?.offsetHeight ?? 0;
  const cabecera = document.querySelector<HTMLElement>("[data-sheet-header]")?.offsetHeight ?? 110;
  const peek = Math.max(0.12, Math.min(mid - 0.15, Math.max(MAP_PEEK, (cabecera + barra + 4) / viewportHeight)));
  return [peek, mid, expanded];
}

// The floating search card follows the sheet (Yelp): 0 = map visible (tall card, list icon), 1 = sheet full (compact
// card, map icon). Written straight on the card element, so dragging never re-renders React or restyles the list.
function pintarTarjeta(h: number, points: readonly number[], arrastrando: boolean) {
  const nav = document.querySelector<HTMLElement>("[data-quick-nav-floating]");
  if (!nav) return;
  const mid = points[1] ?? CARD_PEEK;
  const full = points[points.length - 1] ?? FULL;
  const p = Math.max(0, Math.min(1, (h - mid) / Math.max(0.01, full - mid)));
  nav.style.setProperty("--ccr-card-p", p.toFixed(3));
  nav.toggleAttribute("data-sheet-dragging", arrastrando);
}

// Finger speed at release (px/ms, positive = upwards), from the last ~100 ms of samples.
type Muestra = { y: number; t: number };
function velocidad(muestras: Muestra[]): number {
  const last = muestras[muestras.length - 1];
  if (!last) return 0;
  let first = last;
  for (let i = muestras.length - 1; i >= 0; i--) {
    if (last.t - muestras[i].t > 100) break;
    first = muestras[i];
  }
  const dt = last.t - first.t;
  return dt > 0 ? (first.y - last.y) / dt : 0;
}

// El panel se desplaza hacia abajo para "asomar" en vez de cambiar de alto (así
// no se recalculan todas las tarjetas). El precio es que ese trozo desplazado
// queda FUERA de la pantalla — y con él, el final de la lista: por eso no se
// podía llegar al último profesional. Aquí se publica cuánto quedó fuera para
// que la zona desplazable se recorte exactamente igual.
// `h` is the visible fraction of the screen; the formula is the render's own, so a drag and a settled sheet agree.
const alto = (fraccion: number) => `calc(var(--ccr-alto-hoja, 100dvh) * ${fraccion})`;
function transformDeHoja(h: number) {
  // The server's middle stop: the same height that mobileSheetSnapPoints measures later, so hydration moves nothing.
  const visible = h === CARD_PEEK ? `max(${alto(h)}, min(var(${NOTICE_SHEET_VAR}, 0px), ${alto(MID_WITH_NOTICE_MAX)}))` : alto(h);
  return `translate3d(0, max(0px, calc(${ALTO_EXTENDIDO} - ${visible})), 0)`;
}
function colocarHoja(hoja: HTMLElement | null, h: number, avisar = true) {
  if (!hoja) return;
  hoja.style.transform = transformDeHoja(h);
  // Aviso para que la lista vuelva a medir cuánto quedó fuera de la pantalla.
  // MIENTRAS SE ARRASTRA NO: medir la lista y cambiarle el relleno en cada
  // movimiento del dedo recalculaba todas las tarjetas por cuadro (el arrastre
  // «lagueado»). Se mide una vez, al soltar.
  if (avisar) window.dispatchEvent(new Event("ccr:search-sheet-moved"));
}

// EL ARRASTRE NO PASA POR REACT (3-oct-2026). Marcar «arrastrando» en un estado
// volvía a pintar el panel entero —cientos de tarjetas— en el primer cuadro del
// gesto: el panel se trababa al empezar a moverlo. Se apaga la transición
// directamente en el elemento y se devuelve al soltar.
function empezarArrastre(hoja: HTMLElement | null) {
  if (hoja) hoja.style.transition = "none";
}
function terminarArrastre(hoja: HTMLElement | null) {
  if (hoja) hoja.style.transition = SHEET_TRANSITION;
}

function snapIndex(value: number, points = mobileSheetSnapPoints()) {
  return points.reduce((nearestIndex, point, index) =>
    Math.abs(point - value) < Math.abs(points[nearestIndex] - value) ? index : nearestIndex
  , 0);
}

// Where a released gesture lands (iOS detents): the release position is projected with the finger's speed and the
// nearest detent to that projection wins. A flick always goes at least one detent in its direction, and a strong one
// reaches the far end (full <-> peek). A press that barely moved stays where it was.
function resolveSnapTarget(startH: number, endH: number, speed: number): number {
  const viewportHeight = window.innerHeight || 1;
  const points = mobileSheetSnapPoints();
  const last = points.length - 1;
  const startIndex = snapIndex(startH, points);
  const movedPx = Math.abs(endH - startH) * viewportHeight;
  if (movedPx < 8 && Math.abs(speed) < 0.3) return points[startIndex];
  if (Math.abs(speed) > 1.6) return speed > 0 ? points[last] : points[0];
  let index = snapIndex(endH + (speed * 280) / viewportHeight, points);
  if (Math.abs(speed) > 0.35) {
    const direction = speed > 0 ? 1 : -1;
    const adjacent = Math.max(0, Math.min(last, startIndex + direction));
    index = direction > 0 ? Math.max(index, adjacent) : Math.min(index, adjacent);
  }
  return points[index];
}

/**
 * Responsive search shell — ONE map instance + ONE card list, repositioned via classes.
 *  - Mobile (<lg): a polished map-search experience (Yelp/Airbnb/Hulihealth) — a compact
 *    HEADER (search + a "Filtros" control; the site navbar above is the menu), the MAP as a
 *    full-bleed BACKGROUND filling the rest of the viewport, and the professional cards in a
 *    DRAGGABLE BOTTOM SHEET floating over the map. Swipe the handle up → the sheet expands
 *    (covers more map); swipe down → it collapses to a peek (more map). Tapping a pin springs
 *    the sheet open and scrolls to that card; the pin mini-card still works.
 *  - Computadora (lg+): dos columnas —resultados · mapa— y los filtros en una
 *    fila de pastillas encima de la lista, la misma de Empleos, Promociones y
 *    Proyectos. Antes, de 1280 px en adelante, había una tercera columna con un
 *    panel de filtros que repetía el buscador de la barra de arriba.
 *  DESKTOP is unchanged (same `lg:` classes). The bottom-sheet wrapper is `lg:contents`, so on
 *  desktop it dissolves and the card column (`lg:order-2`) drops into the 3-column flex shell.
 */
export function SearchResultsLayout(props: SearchResultsLayoutProps) {
  // Businesses that streamed in after the first paint (late-results.tsx) complete the map, the numbers and the counts.
  const late = useLateResults(props.lateKey);
  return <SearchResultsLayoutInner {...props}
    mapData={late?.mapData ?? props.mapData} numbering={late?.numbering ?? props.numbering}
    conteoPendiente={!late && props.conteoPendiente} countLabel={late ? late.countLabel : props.countLabel} resultsTotal={late ? late.resultsTotal : props.resultsTotal}
    sinResultados={late?.sinResultados ?? props.sinResultados} />;
}

function SearchResultsLayoutInner({ children, sidebar, filters, quickFilters, drawerFilters, countLabel, conteoPendiente, limpiar, resultsTotal, mapData = [], apiKey = "", map, locale, numbering, mapFocusTarget = null, mapPinIcon, resetKey, sinResultados = false, hojaAbiertaAlInicio = false, soloMapa = false, floatingFilters, titleRow, movimiento }: SearchResultsLayoutProps) {
  const t = useTranslations("searchLayout");
  const contando = !!conteoPendiente && !countLabel;
  // In the server's HTML: the map's style and tile index are asked for with the page, after what paints the list.
  const estilo = mapStyleUrl();
  if (estilo === DEFAULT_MAP_STYLE_URL && map !== null) {
    preconnect("https://tiles.openfreemap.org", { crossOrigin: "anonymous" });
    for (const url of [estilo, "https://tiles.openfreemap.org/planet"]) preload(url, { as: "fetch", crossOrigin: "anonymous", fetchPriority: "low" });
  }
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const primerosResultados = useRef(true);
  const headerRef = useRef<HTMLDivElement | null>(null);

  // C4 (section map pages only): the sheet header compacts once its list has scrolled (a discrete switch, CSS does the rest).
  useEffect(() => {
    const list = listRef.current, header = headerRef.current;
    if (movimiento !== "seccion" || !list || !header) return;
    let compacta = false;
    const leer = () => {
      const ahora = list.scrollTop > 12;
      if (ahora !== compacta) { compacta = ahora; header.toggleAttribute("data-compacta", ahora); }
    };
    list.addEventListener("scroll", leer, { passive: true });
    return () => { list.removeEventListener("scroll", leer); header.removeAttribute("data-compacta"); };
  }, [movimiento]);

  // ── Cuánto de la zona desplazable quedó FUERA de la pantalla ──────────────
  // El panel asoma desplazándose hacia abajo, así que su parte final —y con
  // ella el último profesional— puede quedar bajo el borde. En vez de
  // calcularlo desde el transform (las unidades del WKWebView no siempre
  // cuadran con dvh), se MIDE el rectángulo real contra el área visible y esa
  // cifra exacta se convierte en espacio extra al final del desplazamiento.
  const medirColaDeLista = useCallback(() => {
    const zona = listRef.current;
    if (!zona) return;
    const vv = window.visualViewport;
    let limite = vv ? vv.offsetTop + vv.height : window.innerHeight;
    // The open cookie notice covers the end of the list too: the last card scrolls above it.
    const aviso = document.querySelector<HTMLElement>("[data-cookie-banner]");
    if (aviso?.offsetHeight) limite = Math.min(limite, aviso.getBoundingClientRect().top);
    const fuera = Math.max(0, Math.round(zona.getBoundingClientRect().bottom - limite));
    zona.style.setProperty("--ccr-cola-fuera", `${fuera}px`);
  }, []);
  useEffect(() => {
    const programar = () => {
      requestAnimationFrame(medirColaDeLista);
      // El panel llega a su sitio con transición: se re-mide cuando termina.
      window.setTimeout(medirColaDeLista, 220);
      window.setTimeout(medirColaDeLista, 450);
    };
    programar();
    window.addEventListener("ccr:search-sheet-moved", programar);
    window.addEventListener(OPTIONAL_CONSENT_EVENT, programar);
    window.addEventListener("resize", programar);
    window.visualViewport?.addEventListener("resize", programar);
    // El menú de abajo se auto-esconde al scrollear y el panel BAJA a ocupar su
    // lugar: eso mueve la lista sin disparar ningún resize. El cambio se ve en
    // las clases de la raíz; se re-mide ahí — si no, esa franja del alto del
    // menú quedaba fuera del alcance y el último profesional no terminaba de
    // subir (el fallo que solo se veía en el teléfono).
    const observador = new MutationObserver(programar);
    observador.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    observador.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    return () => {
      observador.disconnect();
      window.removeEventListener("ccr:search-sheet-moved", programar);
      window.removeEventListener(OPTIONAL_CONSENT_EVENT, programar);
      window.removeEventListener("resize", programar);
      window.visualViewport?.removeEventListener("resize", programar);
    };
  }, [medirColaDeLista]);

  // The panel opens at the middle detent (Yelp app, owner 2026-12-09): the map keeps the top ~44% and the list starts
  // below it, also without results (the notice fits there). Only a link to the list (?vista=lista) opens extended.
  // El valor sale de las props, así que servidor y cliente pintan lo mismo.
  // Coming back through the history inside the app keeps the sheet as it was left (alturaAlVolver).
  const [alturaInicial] = useState<number>(() => alturaAlVolver() ?? (hojaAbiertaAlInicio ? SSR_OPEN : CARD_PEEK));
  const [heightFr, setHeightFr] = useState<number>(alturaInicial);
  // Cada cambio de posición del panel re-mide la cola (también al terminar la
  // transición con la que llega a su sitio).
  useEffect(() => {
    medirColaDeLista();
    const tarde = window.setTimeout(medirColaDeLista, 350);
    return () => window.clearTimeout(tarde);
  }, [heightFr, medirColaDeLista]);
  const [dragging, setDragging] = useState(false);
  const [areaSearching, setAreaSearching] = useState(false);
  // No WebGL, or the library never arrived: the buttons of a map that is not there go.
  const [sinMapa, setSinMapa] = useState(false);
  // The server and the first client render must use the exact same geometry.
  // Viewport-derived snap points are applied only after hydration, then kept in
  // sync when rotation or DevTools changes the available height.
  const [currentSnapPoints, setCurrentSnapPoints] = useState<readonly number[]>(SSR_SNAP_POINTS);
  const draggingRef = useRef(false);
  // Nothing glides until the person touches the screen: in the app the header height changes just after the results arrive and
  // the correction was animated, so the sheet appeared lower and rose (owner 2026-12-24: it must simply be there).
  const [tocada, setTocada] = useState(false);
  useEffect(() => {
    const alTocar = () => setTocada(true);
    window.addEventListener("pointerdown", alTocar, { capture: true, once: true });
    window.addEventListener("keydown", alTocar, { capture: true, once: true });
    return () => { window.removeEventListener("pointerdown", alTocar, true); window.removeEventListener("keydown", alTocar, true); };
  }, []);
  const startRef = useRef({ y: 0, h: CARD_PEEK });
  const muestrasRef = useRef<Muestra[]>([]);
  const curRef = useRef<number>(alturaInicial);
  // The same return when the browser loads the document again (back from another site, a reopened tab).
  useLayoutEffect(() => {
    if (!documentoSinHoja) return;
    documentoSinHoja = false;
    const entrada = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
    const altura = entrada?.type === "back_forward" && entrada.name.split("#")[0] === window.location.href.split("#")[0] ? alturaDeVista(leerVistas()[claveDeVista()]) : null;
    if (altura === null) return;
    curRef.current = altura;
    // Once, before the first paint after hydration: the server cannot read what this tab remembers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHeightFr(altura);
  }, []);
  const expandedStart = currentSnapPoints[1] ?? CARD_PEEK;
  const expandedEnd = currentSnapPoints[currentSnapPoints.length - 1] ?? FULL;

  // Quedarse sin resultados MIENTRAS se busca sube el panel.
  //
  // El alto inicial ya contemplaba el caso sin resultados, pero `useState` solo
  // usa su valor inicial al MONTAR: quien ya estaba buscando y aplicó un filtro
  // que dejó cero —cambiar el idioma, apretar la zona— no remonta nada, así que
  // el panel se quedaba a media pantalla y el aviso «No encontramos resultados»
  // y su botón quedaban abajo del borde. Había que arrastrarlo a mano para leer
  // lo que acababa de pasar.
  //
  // Solo sube (hasta la posición media, donde el aviso ya se lee); nunca baja.
  // Si la persona lo arrastró hacia abajo a propósito para ver el mapa, eso se respeta.
  const habiaResultados = useRef(!sinResultados);
  useEffect(() => {
    if (sinResultados && habiaResultados.current) {
      setHeightFr((altura) => Math.max(altura, expandedStart));
    }
    habiaResultados.current = !sinResultados;
  }, [sinResultados, expandedStart]);
  const sheetScrollable = heightFr > (expandedStart + expandedEnd) / 2;
  const sheetFullyExpanded = sheetScrollable;

  // Measured detents after hydration, on rotation and when a new search changes the card's title (it can wrap).
  useEffect(() => {
    const syncSnapPoints = () => {
      const points = mobileSheetSnapPoints();
      setCurrentSnapPoints(points);
      setHeightFr((height) => points[snapIndex(height, points)] ?? CARD_PEEK);
    };
    const frame = window.requestAnimationFrame(syncSnapPoints);
    window.addEventListener("resize", syncSnapPoints);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", syncSnapPoints);
    };
  }, [resetKey]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    // The list that comes back is going to where it was left (RouteScrollReset): only another search starts from the top.
    const alVolver = primerosResultados.current && seEstaReponiendo();
    primerosResultados.current = false;
    if (!alVolver) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      listRef.current?.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
    const frame = window.requestAnimationFrame(() => setAreaSearching(false));
    return () => window.cancelAnimationFrame(frame);
  }, [resetKey]);

  // THE CARDS STAY while a filter, another order or another text is on its way (owner 2026-12-22: «sale skeleton en todo y
  // luego parpadea»; results-pending.ts): slightly dimmed and not clickable until the new ones take their place. A 150 ms
  // grace: a fast answer changes nothing. `resetKey` is the new list; the limit wakes the old cards if it never arrives.
  const [pendingFor, setPendingFor] = useState<string | null>(null);
  const updating = pendingFor !== null && pendingFor === (resetKey ?? "");
  const pendingTimers = useRef<number[]>([]);
  useEffect(() => {
    const clear = () => { pendingTimers.current.forEach((id) => window.clearTimeout(id)); pendingTimers.current = []; };
    const start = () => {
      clear();
      pendingTimers.current = [
        window.setTimeout(() => setPendingFor(resetKey ?? ""), 150),
        window.setTimeout(() => setPendingFor(null), 20_000),
      ];
    };
    window.addEventListener(RESULTS_PENDING, start);
    return () => { clear(); window.removeEventListener(RESULTS_PENDING, start); setPendingFor(null); };
  }, [resetKey]);

  // «Filtros» (`ccr:open-filters` / `ccr:close-filters`) is handled by HojaDeFiltros below, with its own state.
  useEffect(() => {
    // The map redrew (new results, a filter's place): the search of the area is over.
    const alRedibujar = (event: Event) => { if (!(event as CustomEvent<boolean>).detail) setAreaSearching(false); };
    const alBuscar = () => setAreaSearching(true);
    const alFallar = () => { setSinMapa(true); setAreaSearching(false); };
    window.addEventListener("ccr:search-area-visible", alRedibujar);
    window.addEventListener(BUSCANDO_EN_LA_ZONA, alBuscar);
    window.addEventListener(MAPA_NO_DISPONIBLE, alFallar);
    // Tapped before the page answered: the button says it is on it.
    const alEmpezar = window.requestAnimationFrame(() => { if (hayPedido("zona")) setAreaSearching(true); });
    return () => {
      window.cancelAnimationFrame(alEmpezar);
      window.removeEventListener("ccr:search-area-visible", alRedibujar);
      window.removeEventListener(BUSCANDO_EN_LA_ZONA, alBuscar);
      window.removeEventListener(MAPA_NO_DISPONIBLE, alFallar);
    };
  }, []);

  // Al soltar (y en cada cambio de altura) la lista se mide una sola vez.
  useEffect(() => {
    if (!dragging) window.dispatchEvent(new Event("ccr:search-sheet-moved"));
  }, [dragging, heightFr]);

  useEffect(() => {
    curRef.current = heightFr;
    const points = mobileSheetSnapPoints();
    const listDominant = snapIndex(heightFr, points) === points.length - 1;
    window.dispatchEvent(new CustomEvent("ccr:search-view-state", { detail: { listDominant } }));
    // The floating card settles with the sheet (same duration and easing, see globals.css).
    pintarTarjeta(heightFr, points, false);
    anotarVista(listDominant ? "list" : "mid");
  }, [heightFr, resetKey]);

  useEffect(() => {
    const recoverInteractionState = () => {
      draggingRef.current = false;
      setDragging(false);
      const points = mobileSheetSnapPoints();
      const target = points[snapIndex(curRef.current, points)];
      curRef.current = target;
      setHeightFr(target);
      window.requestAnimationFrame(() => {
        colocarHoja(sheetRef.current, target);
        window.dispatchEvent(new Event("resize"));
      });
    };
    window.addEventListener(APP_RESUME_EVENT, recoverInteractionState);
    return () => window.removeEventListener(APP_RESUME_EVENT, recoverInteractionState);
  }, []);

  // The app's bottom bar hides while the sheet rests at its lowest stop (map view, Airbnb style) and comes back when it
  // is raised (native-bottom-nav.tsx, «ccr:sheet-detent»). Sent at once, not after the 200 ms below, so the bar leaves with
  // the sheet; on leaving the screen the bar comes back.
  useEffect(() => {
    if (typeof window === "undefined" || window.matchMedia("(min-width: 1024px)").matches) return;
    const points = mobileSheetSnapPoints();
    window.dispatchEvent(new CustomEvent("ccr:sheet-detent", { detail: { peek: !soloMapa && snapIndex(heightFr, points) === 0 } }));
  }, [heightFr, soloMapa]);
  useEffect(() => () => { window.dispatchEvent(new CustomEvent("ccr:sheet-detent", { detail: { peek: false } })); }, []);

  // The sheet tells the maps and the floating search card where its top edge is (owner 2026-11-26: like Yelp, the map
  // re-frames its pins in the part that stays visible, and the card's icon says «map» or «list»).
  // The resting top is published AT ONCE (QA prod 2026-12-21): the maps frame their first view with it, and a map that
  // started inside the 200 ms used a guess or the value another results page left behind (back from a profile).
  useEffect(() => {
    (window as unknown as { __ccrSheetTop?: number }).__ccrSheetTop = Math.round(window.innerHeight * (1 - heightFr));
  }, [heightFr]);
  useEffect(() => () => { delete (window as unknown as { __ccrSheetTop?: number }).__ccrSheetTop; }, []);
  useEffect(() => {
    const id = window.setTimeout(() => {
      const top = Math.round(window.innerHeight * (1 - heightFr));
      (window as unknown as { __ccrSheetTop?: number }).__ccrSheetTop = top;
      const points = mobileSheetSnapPoints();
      const list = snapIndex(heightFr, points) === points.length - 1;
      window.dispatchEvent(new CustomEvent("ccr:sheet-change", { detail: { top, list } }));
    }, 200);
    return () => window.clearTimeout(id);
  }, [heightFr]);

  // view: "list" → full, "mid" → middle detent (the card's map icon), "map" → peek (show a place on the map).
  useEffect(() => {
    const setSearchView = (event: Event) => {
      const points = mobileSheetSnapPoints();
      const requestedView = (event as CustomEvent<{ view?: "list" | "map" | "mid" }>).detail?.view;
      const target = requestedView === "list" ? points[points.length - 1] : requestedView === "mid" ? points[1] : points[0];
      curRef.current = target;
      setHeightFr(target);
    };
    window.addEventListener("ccr:set-search-view", setSearchView);
    return () => window.removeEventListener("ccr:set-search-view", setSearchView);
  }, []);

  // Draggable bottom sheet (mobile). Anywhere on the header is a drag surface —
  // handle, filter chips, count — the way Yelp's panel behaves. A press that does
  // not move stays a tap (the chip still opens); the drag only takes over once the
  // finger has travelled a few pixels, and only then captures the pointer.
  // (Mouse and pen only: touch is handled by the panel's own listeners below.)
  const pendingPointerRef = useRef<{ id: number; y: number; h: number } | null>(null);
  const puntosDelArrastreRef = useRef<readonly number[] | null>(null);
  function onHandleDown(e: React.PointerEvent) {
    if (e.pointerType === "touch") return;
    const target = e.target as HTMLElement;
    if (target.closest("input, select, textarea")) return;
    pendingPointerRef.current = { id: e.pointerId, y: e.clientY, h: heightFr };
  }
  function beginHandleDrag(e: React.PointerEvent, pending: { id: number; y: number; h: number }) {
    pendingPointerRef.current = null;
    draggingRef.current = true;
    empezarArrastre(sheetRef.current);
    puntosDelArrastreRef.current = mobileSheetSnapPoints();
    startRef.current = { y: pending.y, h: pending.h };
    muestrasRef.current = [{ y: e.clientY, t: performance.now() }];
    curRef.current = pending.h;
    try { (e.currentTarget as HTMLElement).setPointerCapture(pending.id); } catch { /* noop */ }
  }
  function onHandleMove(e: React.PointerEvent) {
    const pending = pendingPointerRef.current;
    if (pending && !draggingRef.current) {
      if (Math.abs(e.clientY - pending.y) < 6) return;
      beginHandleDrag(e, pending);
    }
    if (!draggingRef.current) return;
    const vh = window.innerHeight || 1;
    // Medidas tomadas UNA vez al empezar: leerlas en cada movimiento obligaba a
    // recalcular la página por cuadro.
    const snapPoints = puntosDelArrastreRef.current ?? mobileSheetSnapPoints();
    const min = snapPoints[0];
    const max = snapPoints[snapPoints.length - 1];
    const dy = startRef.current.y - e.clientY; // up = grow
    const h = Math.min(max, Math.max(min, startRef.current.h + dy / vh));
    curRef.current = h;
    muestrasRef.current.push({ y: e.clientY, t: performance.now() });
    if (muestrasRef.current.length > 12) muestrasRef.current.shift();
    // Move the already-laid-out sheet on the compositor layer (1:1 with the pointer).
    colocarHoja(sheetRef.current, h, false);
    pintarTarjeta(h, snapPoints, true);
  }

  function onHandleUp() {
    pendingPointerRef.current = null;
    if (!draggingRef.current) return;
    draggingRef.current = false;
    terminarArrastre(sheetRef.current);
    const target = resolveSnapTarget(startRef.current.h, curRef.current, velocidad(muestrasRef.current));
    curRef.current = target;
    setHeightFr(target);
    pintarTarjeta(target, mobileSheetSnapPoints(), false);
  }

  function onHandleCancel() {
    pendingPointerRef.current = null;
    if (!draggingRef.current) return;
    draggingRef.current = false;
    terminarArrastre(sheetRef.current);
    const snapPoints = mobileSheetSnapPoints();
    const target = snapPoints[snapIndex(startRef.current.h, snapPoints)];
    curRef.current = target;
    setHeightFr(target);
    pintarTarjeta(target, snapPoints, false);
  }

  // Touch gestures on the whole panel, in one native handler (as on Yelp / Google
  // Maps). Non-passive touch listeners are the only way to keep a vertical pull
  // from turning into the browser's own scroll or pan — pointer events get
  // cancelled the moment the browser claims the gesture, which is exactly what
  // happened on the filter chips. Rules, decided on the first few pixels:
  //   · mostly horizontal → leave it alone (the chip rail pans sideways);
  //   · on the header (handle, chips, count) → drag the panel;
  //   · on the cards while the panel is not full → drag the panel (iOS sheet);
  //   · on the cards while full → the list scrolls; a pull DOWN with the list at
  //     its top drags the panel, also when the list reaches its top mid-gesture.
  // The sheet follows the finger 1:1 and, on release, the finger's speed picks the
  // detent (resolveSnapTarget). A press that does not move stays a tap.
  useEffect(() => {
    const sheet = sheetRef.current;
    const list = listRef.current;
    if (!sheet || !list) return;
    let startX = 0;
    let startY = 0;
    let startH = CARD_PEEK;
    let lastY = 0;
    let inList = false;
    let atFull = false;
    let mode: "undecided" | "sheet" | "native" | "horizontal" = "undecided";
    let points: readonly number[] = mobileSheetSnapPoints();
    const startSheetDrag = (y: number) => {
      mode = "sheet";
      draggingRef.current = true;
      empezarArrastre(sheet);
      startY = y;
      startRef.current = { y, h: startH };
      muestrasRef.current = [{ y, t: performance.now() }];
    };
    const onStart = (e: TouchEvent) => {
      if (!window.matchMedia("(max-width: 1023px)").matches || e.touches.length !== 1) { mode = "horizontal"; return; }
      const target = e.target as HTMLElement;
      if (target.closest("input, select, textarea")) { mode = "horizontal"; return; }
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      lastY = startY;
      startH = curRef.current;
      inList = list.contains(target);
      mode = "undecided";
      // Las alturas del panel se miden al tocar, no en cada movimiento.
      points = mobileSheetSnapPoints();
      atFull = startH >= points[points.length - 1] - 0.01;
    };
    const onMove = (e: TouchEvent) => {
      if (mode === "horizontal" || e.touches.length !== 1) return;
      const x = e.touches[0].clientX;
      const y = e.touches[0].clientY;
      const goingDown = y > lastY;
      lastY = y;
      if (mode === "native") {
        // Hand-off: the list was scrolled back to its top and the finger keeps pulling down → the sheet takes over.
        if (inList && goingDown && list.scrollTop <= 0 && e.cancelable) { startH = curRef.current; startSheetDrag(y); }
        else return;
      }
      if (mode === "undecided") {
        const dx = Math.abs(x - startX);
        const dyUp = startY - y;
        const dy = Math.abs(dyUp);
        if (dx < 4 && dy < 4) return;
        if (dx > dy) { mode = "horizontal"; return; }
        const listScrolls = inList && atFull && !(dyUp < 0 && list.scrollTop <= 0);
        if (listScrolls) { mode = "native"; return; }
        startSheetDrag(startY);
      }
      e.preventDefault();
      const vh = window.innerHeight || 1;
      const max = points[points.length - 1];
      const min = points[0];
      const h = Math.min(max, Math.max(min, startH + (startY - y) / vh));
      curRef.current = h;
      muestrasRef.current.push({ y, t: performance.now() });
      if (muestrasRef.current.length > 12) muestrasRef.current.shift();
      colocarHoja(sheet, h, false);
      pintarTarjeta(h, points, true);
    };
    const onEnd = () => {
      const wasSheet = mode === "sheet";
      mode = "undecided";
      if (!wasSheet) return;
      draggingRef.current = false;
      terminarArrastre(sheet);
      const target = resolveSnapTarget(startH, curRef.current, velocidad(muestrasRef.current));
      curRef.current = target;
      setHeightFr(target);
      pintarTarjeta(target, points, false);
    };
    sheet.addEventListener("touchstart", onStart, { passive: true });
    sheet.addEventListener("touchmove", onMove, { passive: false });
    sheet.addEventListener("touchend", onEnd, { passive: true });
    sheet.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      sheet.removeEventListener("touchstart", onStart);
      sheet.removeEventListener("touchmove", onMove);
      sheet.removeEventListener("touchend", onEnd);
      sheet.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  // The page behind the panel must not rubber-band or pan while the panel is in use.
  // Layout effect: with the screen that changes, not one painted frame later (the new screen was laid out with the old one's
  // classes and then moved).
  useLayoutEffect(() => {
    // On phones the results panel is the only scroll area: the page itself never
    // scrolls, so the browser has no page-level indicator to draw next to the
    // panel's own (that was the second bar at the right edge).
    const pageClasses = ["ccr-search-sheet-page", "max-lg:h-dvh", "max-lg:max-h-dvh", "max-lg:overflow-hidden"];
    document.body.classList.add(...pageClasses);
    return () => document.body.classList.remove(...pageClasses);
  }, []);

  // Tapping a map pin (mobile) springs the sheet open and scrolls its card into view. The
  // map dispatches `ccr:focus-card` with the proId; the ring highlight is already applied by
  // the map. Desktop ignores this (the sheet doesn't exist there).
  useEffect(() => {
    const onFocus = (e: Event) => {
      if (typeof window === "undefined" || !window.matchMedia("(max-width: 1023px)").matches) return;
      const proId = (e as CustomEvent<string>).detail;
      setHeightFr((h) => Math.max(h, CARD_PEEK));
      // Wait for the sheet to grow before scrolling the card to the middle of the list.
      window.setTimeout(() => {
        document.getElementById(`pro-card-${proId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 260);
    };
    window.addEventListener("ccr:focus-card", onFocus as EventListener);
    return () => window.removeEventListener("ccr:focus-card", onFocus as EventListener);
  }, []);

  return (
    <>
    <PantallaFija />
    {/* data-sheet-start: a sheet that opens full paints the floating card compact from the first paint (globals.css). */}
    <div data-sheet-start={alturaInicial === SSR_OPEN ? "full" : "mid"} className="ccr-search-results-layout flex h-[calc(100dvh-var(--ccr-native-header-height,64px))] flex-col overflow-hidden bg-white lg:block lg:h-auto lg:overflow-visible lg:bg-transparent">
      {/* Sin botón «Filtros» flotante entre 1024 y 1279 (iPad): era del panel
          lateral que ya no existe y quedaba ENCIMA de la primera tarjeta. Los
          filtros están en la fila de pastillas, igual que de 1280 en adelante
          (9-oct-2026). */}

      {/* Full-filter panel (opened from the phones' «Filtros» button or the computers' «Filtros» pill of the title row;
          on computers it is a centred window like the places' filters, owner 2026-12-11).
          The white "Filtros" card sits on a thin gray frame (`p-2.5`) and rises UP near the
          top — its OWN header now holds the title + the close X (the drawer no longer adds a
          separate X row above it, so there's no wasted gap). X + backdrop both dismiss;
          filters apply INSTANTLY (no apply button). */}
      <HojaDeFiltros contenido={drawerFilters ?? filters} limpiar={limpiar} resultsTotal={resultsTotal} locale={locale} />

      {/* Mobile search lives in the navbar; filters float over the map like modern map apps. */}

      {/* ONE flex container: mobile = the map fills the remaining height (the sheet floats
          over it); desktop = the 3-column shell (filters · cards · map) via `lg:order-*`. */}
      <div className="relative flex min-h-0 flex-1 flex-col gap-0 bg-white lg:flex-row lg:gap-5 lg:bg-transparent">
        {/* Filters sidebar, computers only (owner 2026-12-11, Yelp): always open, its own scroll; phones keep «Filtros». */}
        {sidebar && (
          <FiltersColumn>{sidebar}</FiltersColumn>
        )}
        {/* SIN PANEL LATERAL DE FILTROS. Se llevaba 256 px fijos de 1280 en
            adelante y, encima, repetía el buscador que ya está en la barra de
            arriba: dos campos que hacen lo mismo a 250 px de distancia. Son
            CINCO filtros y caben en la fila de pastillas que ya se usaba entre
            1024 y 1280 px, la misma de Empleos, Promociones y Proyectos. */}

        {/* Map — mobile: full-bleed BACKGROUND, flex-fills the area under the header (the sheet
            overlays its lower part). Desktop: the sticky right column (order-3). ONE instance. */}
        {/* EL REPARTO: tres partes para los resultados y dos para el mapa.
            Al quitar el panel de filtros, sus 256 px se los llevaba ENTEROS el
            mapa —de 400 a 656 px a 1440— y el mapa es el acompañante, no lo que
            se vino a ver. Con 3:2 la lista crece con la pantalla y se detiene en
            max-w-4xl: más ancha que eso, una tarjeta de profesional deja el
            nombre a un lado y los botones al otro con un desierto en medio. */}
        {/* With the filters sidebar, between 1024 and 1279 px there is no room for three columns (the cards broke their names
            letter by letter): the map shows from 1280 px; below that the list and the filters share the width. */}
        <aside data-mapa-de-resultados className={`max-lg:fixed max-lg:inset-0 max-lg:z-0 min-h-0 min-w-0 flex-1 lg:order-3 lg:flex-[2] ${sidebar ? "lg:hidden xl:block" : ""}`}>
          <div className="relative isolate h-full w-full overflow-hidden bg-[#eef2f6] lg:sticky lg:top-20 lg:h-[calc(100vh-104px)] lg:rounded-2xl lg:border lg:border-[#e5e7eb]">
            {map ?? <SearchMapPanel apiKey={apiKey} professionals={mapData} locale={locale} numbering={numbering} focusTarget={mapFocusTarget} pinIcon={mapPinIcon} />}
          </div>
        </aside>

        {/* EL COLOR DE LA BARRA DE SAFARI. Safari 26 en el iPhone ignora
            `theme-color` y tiñe su barra de abajo con el color del elemento
            `fixed` que ocupa el borde inferior de la pantalla. El panel de
            resultados, a media altura, NO termina en ese borde: cuelga por
            debajo (medido: borde en 1084 px con una pantalla de 844). Lo único
            fijo que sí ocupa el borde exacto es el fondo transparente del menú
            lateral, y sin un color que leer Safari cae a lo que se pinta
            detrás: los botones verdes de WhatsApp. Por eso la barra salía
            verde con un cantón elegido y blanca con el panel arriba.

            Esta franja es blanca, opaca, fija y del alto exacto del área bajo
            la barra del navegador, así que Safari la lee y la persona nunca la
            ve. No cambia el diseño ni mueve nada. */}
        <div
          aria-hidden
          // z-[35]: por ENCIMA de la hoja (z-30). Safari 26 tiñe su barra con lo que
          // pinta el elemento fijo MÁS ALTO que toca el borde de abajo, y la hoja
          // sobresale del viewport (medido: su borde inferior queda 240 px por
          // debajo), así que lo que tocaba el borde eran los botones verdes de
          // WhatsApp dentro de ella. Con z-0 esta franja quedaba debajo y no
          // contaba: la barra volvió a salir verde el 24-sep. Por eso la franja
          // tiene que ser la de arriba en ese borde.
          className="pointer-events-none fixed inset-x-0 z-[35] bg-white lg:hidden"
          // La receta comprobada para Safari 26: un poco por debajo del borde y
          // con alto mínimo, para que cuente como «pegado al borde» aunque el
          // navegador redondee. Ancho completo: Safari exige al menos el 80 %.
          style={{ bottom: "-8px", minHeight: "12px" }}
        />

        {/* BOTTOM SHEET — mobile: a fixed draggable panel over the map holding the count + the
            scrolling card list. Desktop: `lg:contents` dissolves it so the card column
            (order-2) and the desktop map sit in the flex shell. */}
        <div
          ref={sheetRef}
          className={(soloMapa ? "max-lg:!hidden " : "")+"ccr-search-bottom-sheet fixed inset-x-0 bottom-0 z-30 flex flex-col overflow-visible rounded-t-[20px] border-x border-t border-[#e5e7eb] bg-white shadow-[0_-12px_36px_-14px_rgba(15,23,42,0.32)] lg:static lg:z-auto lg:rounded-none lg:border-0 lg:bg-transparent lg:shadow-none lg:contents"}
          // maxHeight keeps the navbar AND the map controls visible even when the sheet is
          // expanded. The list scrolls inside the sheet; the sheet itself should never cover
          // the filter/map affordances at the top of the mobile map.
          style={{
            // El alto extendido se dice en CSS, no en una fracción calculada en
            // JS. Antes el servidor pintaba con la constante 0.82 de pantalla y,
            // al hidratar, `mobileSheetSnapPoints()` la reemplazaba por la medida
            // real del teléfono: la hoja entera —y con ella toda la lista— daba
            // un brinco de ~60 px en cada carga. Esta fórmula es la MISMA que ya
            // usaba `maxHeight`, así que el primer pintado ya es el definitivo.
            height: ALTO_EXTENDIDO,
            // Never negative: the sheet only ever moves down from its laid-out place, so it never rises under the
            // floating search card (the settle has no overshoot either).
            transform: transformDeHoja(heightFr),
            transition: dragging || !tocada ? "none" : SHEET_TRANSITION,
            // Promoted only while the finger moves it (the settle is a plain transform transition).
            willChange: dragging ? "transform" : undefined,
          }}
        >
          {/* In-app browsers on iOS shift the sheet's bottom edge as their toolbar
              appears and hides, leaving a strip of map underneath. This apron paints
              that strip white. It exists only where the sheet does. */}
          <div aria-hidden className="pointer-events-none absolute inset-x-[-1px] top-full h-40 bg-white lg:hidden" />
          {/* Sheet header (handle + count) — only the visible handle strip is draggable.
              A press without movement keeps the current snap point. `touch-none` keeps the
              gesture from scrolling the page. Mobile only (desktop shows none of this). */}
          <div
            onPointerDown={onHandleDown}
            onPointerMove={onHandleMove}
            onPointerUp={onHandleUp}
            onPointerCancel={onHandleCancel}
            // A touch pointer is implicitly captured by the element under the finger;
            // taking it over for the header fires `lostpointercapture` on that child,
            // which bubbles here. Only the header itself losing capture ends a drag.
            onLostPointerCapture={(event) => { if (event.target === event.currentTarget) onHandleUp(); }}
            data-sheet-header
            ref={headerRef}
            data-movimiento={movimiento === "seccion" ? "seccion" : undefined}
            className="relative z-40 shrink-0 cursor-grab touch-none select-none overflow-visible rounded-t-[20px] active:cursor-grabbing lg:hidden"
          >
            <div
              data-sheet-drag-handle
              hidden={soloMapa || undefined}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                const points = mobileSheetSnapPoints();
                const current = snapIndex(heightFr, points);
                setHeightFr(points[(current + 1) % points.length]);
              }}
              className="flex h-5 touch-none items-start justify-center rounded-t-[20px] pt-2"
              role="button"
              tabIndex={0}
              aria-label={t("resizePanel")}
            >
              <span className="h-1.5 w-10 rounded-full bg-[#d1d5db]" />
            </div>
            {/* No Map/List button here: the floating search card switches map and list (Yelp, 2026-12-09). */}
            {titleRow && (
              <div data-results-title-row className="flex items-center gap-3 px-4 pb-1 pt-0.5">
                <p className="min-w-0 flex-1 break-words text-[17px] font-extrabold leading-6 text-[#162543]">{titleRow.title}{titleRow.subtitle && <span className="ml-2 text-[14px] font-semibold text-[#6b7280]">{titleRow.subtitle}</span>}</p>
              </div>
            )}
            {/* One row (owner 2026-12-10): the number of results on the left, «Filtros» on the right. */}
            {(quickFilters || countLabel || contando) && (
              <div data-results-count-row className={`flex items-center gap-3 px-4 pb-2 ${sheetFullyExpanded ? "ccr-search-filter-arrows-down" : "ccr-search-filter-arrows-up"}`}>
                {countLabel && <p data-results-updating={updating || undefined} className="ccr-lista-viva min-w-0 flex-1 text-[13.5px] font-bold leading-snug text-[#162543]"><TituloEnUnaLinea texto={countLabel} /></p>}
                {countLabel && limpiar && <EnlaceDeFiltro href={limpiar.href} data-count-clear aria-label={limpiar.label} className="inline-flex min-h-9 shrink-0 items-center text-[13.5px] font-bold text-[#007fae] hover:underline">{t("clear")}</EnlaceDeFiltro>}
                {contando && <div className="min-w-0 flex-1"><Skeleton immediate className="h-4 w-44 max-w-full rounded-full" /></div>}
                {quickFilters && <div className={countLabel || contando ? "shrink-0" : "min-w-0 flex-1"}>{quickFilters}</div>}
              </div>
            )}
            <div data-sheet-drag-handle aria-hidden="true" className="ccr-search-results-divider" />
          </div>

          {/* Cards — mobile: the sheet's scrolling body. Desktop: the middle column (order-2). */}
          <div ref={listRef} data-results-updating={updating || undefined} aria-busy={updating || undefined} className={`${soloMapa ? "max-lg:hidden " : ""}ccr-lista-viva ccr-search-sheet-scroll min-w-0 flex-1 [touch-action:pan-x_pan-y] overflow-x-hidden overflow-y-auto overscroll-contain bg-white px-4 pb-0 pt-0 lg:order-2 lg:flex-[3] lg:max-w-4xl lg:overflow-visible lg:overscroll-auto lg:bg-transparent lg:px-0 lg:pb-0 lg:pt-0`}>
            {/* En computadora los filtros viven en la fila del título (ver
                buscar/page.tsx). Aquí ya no se dibujan: quedaban en un renglón
                propio encima de la lista, que solo empujaba los resultados. */}
            <div className="contents" inert={updating}>{children}</div>
          </div>
        </div>
        {soloMapa && floatingFilters && (
          <div data-floating-filters className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+82px)] z-40 flex justify-center gap-2 px-4 lg:hidden">
            <div className="pointer-events-auto flex gap-2">{floatingFilters}</div>
          </div>
        )}
        {/* Yelp (2.png): a white rectangular «Buscar en esta zona» under the search card and, right beside it, a square
            crosshair button that recentres on the blue dot (it asks for the location only when tapped). Both are there
            with the map's box, from the first frame (owner 2026-12-31; before, only after the person moved the map), and
            always together. Hidden while dragging and when the sheet is full (the map is covered). `map === null`: a
            section without places has no results map of its own to search from. */}
        {map !== null && !sinMapa && !dragging && snapIndex(heightFr, currentSnapPoints) < currentSnapPoints.length - 1 && (
          <BotonesDelMapa
            buscando={areaSearching}
            soloMapa={soloMapa}
            onZona={() => {
              setAreaSearching(true);
              pedirAlMapa("zona");
              window.dispatchEvent(new CustomEvent("ccr:search-this-area"));
            }}
            onUbicacion={() => {
              pedirAlMapa("ubicacion");
              window.dispatchEvent(new Event(LOCATE_ME_EVENT));
            }}
          />
        )}
      </div>
    </div>
    </>
  );
}

/**
 * The «Filtros» sheet of /buscar, opened by `ccr:open-filters` (phones' button, computers' pill) and closed by
 * `ccr:close-filters`. Filtros al instante (2026-12-21): its open state lives HERE, not in SearchResultsLayout, so a tap
 * no longer re-renders the map and every card (150–230 ms on a 4x-throttled phone). The shell (dimmer, panel, footer)
 * paints on the tap's frame and starts its slide on the compositor; the groups (the whole SearchFilters tree) mount on
 * the next frame, while the panel is still below the screen, so the slide never waits for them. The results sheet
 * behind is hidden through an attribute on that element, not a class on <body> (which restyled the whole page).
 */
function HojaDeFiltros({ contenido, limpiar, resultsTotal, locale }: { contenido: React.ReactNode; limpiar?: { href: string; label: string }; resultsTotal?: number; locale: string }) {
  const t = useTranslations("searchLayout");
  const tBusqueda = useTranslations("search");
  const [abierta, setAbierta] = useState(false);
  const [conContenido, setConContenido] = useState(false);
  const hoja = useSheetExit(abierta);
  const cerrar = useCallback(() => setAbierta(false), []);
  // Phone's back closes it (2026-12-23); the filters chosen in it stay.
  useCerrarConAtras(abierta, cerrar, { sigueDireccion: true });
  // Movimiento fase 2: en el teléfono la hoja de filtros también se cierra arrastrándola hacia abajo desde arriba.
  const arrastrar = useArrastrarParaCerrar({ cerrar, media: "(max-width: 1023px)" });
  useEffect(() => {
    const abrir = () => setAbierta(true);
    window.addEventListener("ccr:open-filters", abrir);
    window.addEventListener("ccr:close-filters", cerrar);
    return () => {
      window.removeEventListener("ccr:open-filters", abrir);
      window.removeEventListener("ccr:close-filters", cerrar);
    };
  }, [cerrar]);
  // Keyboard and screen readers (2026-12-22): focus goes in, Tab stays inside, Escape closes, and it returns to the button.
  const panelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (abierta && panelRef.current) return manageModalFocus(panelRef.current, cerrar);
  }, [abierta, cerrar]);
  useEffect(() => {
    if (!abierta) return;
    // One frame for the shell, then the groups and the hidden results sheet (rAF + a task: after that frame painted).
    let tarea = 0;
    const cuadro = window.requestAnimationFrame(() => {
      tarea = window.setTimeout(() => {
        setConContenido(true);
        document.querySelector<HTMLElement>(".ccr-search-bottom-sheet")?.setAttribute("data-filtros-abiertos", "");
      }, 0);
    });
    return () => {
      window.cancelAnimationFrame(cuadro);
      window.clearTimeout(tarea);
      document.querySelector<HTMLElement>(".ccr-search-bottom-sheet")?.removeAttribute("data-filtros-abiertos");
    };
  }, [abierta]);
  // Once mounted, the groups stay mounted while the sheet slides out (and unmount with it).
  if (!hoja.mounted && conContenido) setConContenido(false);
  if (!hoja.mounted) return null;
  return (
    <AlCuerpo><div className={`fixed inset-0 ${CAPA_HOJA}`} data-sheet-closing={hoja.closing || undefined}>{/* above the mobile tab bar */}
      <div className="ccr-sheet-dim absolute inset-0 bg-black/40" onClick={cerrar} />
      {/* Phones (owner 2026-12-10, Yelp): the sheet the single «Filtros» button opens, nearly full height. «Limpiar»
          sits at the left of the panel's header and «Ver N resultados» fills the bottom (filters still apply at once;
          the button closes). */}
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={tBusqueda("filters.title")} onPointerDown={arrastrar} className="ccr-sheet-panel outline-none absolute inset-y-0 left-0 flex w-[88%] max-w-xs flex-col bg-white shadow-xl max-lg:top-[calc(env(safe-area-inset-top)+12px)] max-lg:w-full max-lg:max-w-none max-lg:overflow-hidden max-lg:rounded-t-3xl lg:inset-y-auto lg:left-1/2 lg:top-1/2 lg:max-h-[80dvh] lg:w-[calc(100%-3rem)] lg:max-w-xl lg:-translate-x-1/2 lg:-translate-y-1/2 lg:overflow-hidden lg:rounded-3xl lg:pb-1" data-filters-panel>
        <AgarreDeHoja className="lg:hidden" />
        <div className="min-h-0 flex-1 overflow-y-auto">{conContenido ? contenido : null}</div>
        <div className="flex shrink-0 gap-2 border-t border-[#eef2f6] bg-white px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 lg:px-5" data-filters-footer>
          {limpiar
            ? <EnlaceDeFiltro href={limpiar.href} onClick={cerrar} data-filters-clear className="inline-flex min-h-12 flex-1 items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-4 text-[15px] font-bold text-[#162543] max-lg:absolute max-lg:left-4 max-lg:top-3 max-lg:z-20 max-lg:min-h-11">{t("clear")}</EnlaceDeFiltro>
            : <span aria-disabled="true" className="inline-flex min-h-12 flex-1 items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-4 text-[15px] font-bold text-[#162543] opacity-40 max-lg:absolute max-lg:left-4 max-lg:top-3 max-lg:z-20 max-lg:min-h-11">{t("clear")}</span>}
          <button type="button" onClick={cerrar} data-filters-see data-native-back="filters" className="inline-flex min-h-12 flex-[2] items-center justify-center rounded-full bg-[#009FD9] px-4 py-2 text-[15px] font-extrabold text-white max-lg:min-h-[52px] max-lg:text-[16px]">
            {resultsTotal == null
              ? t("showResults")
              : t("showCount", { count: String(resultsTotal).replace(/\B(?=(\d{3})+(?!\d))/g, ({ en: "," } as Record<string, string>)[locale] ?? "."), unit: t(resultsTotal === 1 ? "resultOne" : "resultMany") })}
          </button>
        </div>
      </div>
    </div></AlCuerpo>
  );
}
