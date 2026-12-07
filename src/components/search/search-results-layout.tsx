"use client";

import { useNativeApp } from "@/hooks/use-native-app";
import { PantallaFija } from "@/components/util/pantalla-fija";
import { Link } from "@/i18n/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Map as MapIcon, RefreshCw } from "lucide-react";
import { SearchMapPanel, type MapFocusTarget, type MapProfessional } from "@/components/maps/search-map-panel";
import { APP_RESUME_EVENT } from "@/lib/app-events";
import { CAPA_HOJA } from "@/lib/capas";

interface SearchResultsLayoutProps {
  children: React.ReactNode; // server-rendered list column (cards + pagination)
  filters: React.ReactNode; // the <SearchFilters/> desktop sidebar control
  quickFilters?: React.ReactNode;
  /** The drawer variant of the filters (a <SearchFilters closable/> whose header X
   *  dispatches `ccr:close-filters`). Falls back to `filters` if omitted. */
  drawerFilters?: React.ReactNode;
  /** Mobile-only "<N> profesionales en <área>" count shown in the sheet header. */
  countLabel?: string;
  /** La salida de los filtros, junto al conteo. */
  limpiar?: { href: string; label: string };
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
  resetKey?: string;
  /** Sin resultados el mapa no tiene nada que enseñar: el panel abre extendido
   *  para que el aviso y su salida se lean sin arrastrarlo. */
  sinResultados?: boolean;
  /** En la app, la pestaña «Profesionales» tiene que abrir la BÚSQUEDA —la
   *  barra y la lista—, no el mapa: el mapa queda un gesto más abajo. */
  hojaAbiertaAlInicio?: boolean;
  /** Phones: open on the map (Waze style) with the sheet folded to its lowest stop (owner, 2026-11-26: businesses). */
  mapaPrimero?: boolean;
  /** Phones: only the map and pins (owner, 2026-11-26: businesses) — the sheet keeps the filters and the count, no cards. */
  soloMapa?: boolean;
  /** Map-only screens (phones): chips floating over the map under the search card, instead of a bottom sheet. */
  floatingFilters?: React.ReactNode;
  /** Mobile title row of the sheet header (Yelp app model): bold category, grey place and a Map/List toggle that
   *  moves the sheet between its lowest and highest stops. */
  titleRow?: { title: string; subtitle?: string; mapLabel: string; listLabel: string };
}

// Three mobile snap points: map-first, one-card browsing, and expanded.
// The expanded height stops below "Buscar en esta zona" so that map action stays reachable.
const MAP_PEEK = 0.16;
const CARD_PEEK = 0.5;
const FULL = 0.92;
const SHEET_TOP_GAP = 58;
const SSR_SNAP_POINTS = [MAP_PEEK, CARD_PEEK, 0.82] as const;
// A sheet that opens extended is painted at FULL: the transform clamps it to the CSS height (ALTO_EXTENDIDO), so the
// first paint already equals the measured extended snap — under the 124px navbar (where 0.82 clamped the same way) and
// under the floating card, where 0.82 left it ~85px low until hydration (2026-11-27).
const SSR_OPEN = FULL;
// El alto de reposo de la hoja, en unidades del navegador: idéntico en el
// servidor y en el teléfono, así que no hay un segundo pintado que corrija.
const ALTO_EXTENDIDO = `calc(100dvh - var(--ccr-native-header-height, 124px) - ${SHEET_TOP_GAP}px)`;

function mobileSheetSnapPoints(): readonly number[] {
  if (typeof window === "undefined") return SSR_SNAP_POINTS;
  const viewportHeight = window.innerHeight || 1;
  const headerValue = getComputedStyle(document.documentElement)
    .getPropertyValue("--ccr-native-header-height");
  // 0px is a real height (map screens with the floating card, 2026-11-27): `|| 124` read it as missing and the open
  // sheet re-snapped 30px lower right after arriving.
  const parsedHeader = Number.parseFloat(headerValue);
  const headerHeight = Number.isFinite(parsedHeader) ? parsedHeader : 124;
  const expanded = Math.max(CARD_PEEK + 0.2, Math.min(FULL, (viewportHeight - headerHeight - SHEET_TOP_GAP) / viewportHeight));
  const oneCard = Math.min(CARD_PEEK, expanded - 0.2);
  // En la app el panel llega hasta el fondo y la barra flotante tapa su parte
  // de abajo: recogido y a media altura sube ese alto para que lo que asoma
  // (el total, los filtros, la primera tarjeta) no quede debajo de la barra.
  const barra = document.querySelector<HTMLElement>("nav.ccr-native-bottom-nav")?.offsetHeight ?? 0;
  const reserva = barra / viewportHeight;
  // Recogido asoman el asa, los filtros y el total (~130 px) por encima de la barra.
  const recogido = barra ? (130 + barra) / viewportHeight : MAP_PEEK;
  return [Math.min(Math.max(MAP_PEEK, recogido), oneCard), Math.min(oneCard + reserva, expanded - 0.1), expanded];
}

// El panel se desplaza hacia abajo para "asomar" en vez de cambiar de alto (así
// no se recalculan todas las tarjetas). El precio es que ese trozo desplazado
// queda FUERA de la pantalla — y con él, el final de la lista: por eso no se
// podía llegar al último profesional. Aquí se publica cuánto quedó fuera para
// que la zona desplazable se recorte exactamente igual.
function colocarHoja(hoja: HTMLElement | null, fuera: number, avisar = true) {
  if (!hoja) return;
  hoja.style.transform = `translate3d(0, ${fuera * 100}dvh, 0)`;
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
  if (hoja) hoja.style.transition = "transform .18s cubic-bezier(.22,.8,.3,1)";
}

function snapIndex(value: number, points = mobileSheetSnapPoints()) {
  return points.reduce((nearestIndex, point, index) =>
    Math.abs(point - value) < Math.abs(points[nearestIndex] - value) ? index : nearestIndex
  , 0);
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
export function SearchResultsLayout({ children, filters, quickFilters, drawerFilters, countLabel, limpiar, mapData = [], apiKey = "", map, locale, numbering, mapFocusTarget = null, resetKey, sinResultados = false, hojaAbiertaAlInicio = false, mapaPrimero = false, soloMapa = false, floatingFilters, titleRow }: SearchResultsLayoutProps) {
  const [showFilters, setShowFilters] = useState(false); // full-filter drawer (mobile + lg-xl)
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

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
    const limite = vv ? vv.offsetTop + vv.height : window.innerHeight;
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
      window.removeEventListener("resize", programar);
      window.visualViewport?.removeEventListener("resize", programar);
    };
  }, [medirColaDeLista]);

  // Con resultados el panel abre a media pantalla (mapa arriba, primera tarjeta
  // a la vista). Sin resultados no hay nada que ver en el mapa y sí un aviso con
  // su botón: abre extendido, o el botón quedaba bajo el borde de la pantalla.
  // El valor sale de las props, así que servidor y cliente pintan lo mismo.
  const [heightFr, setHeightFr] = useState<number>(sinResultados || hojaAbiertaAlInicio ? SSR_OPEN : mapaPrimero ? MAP_PEEK : CARD_PEEK);
  // Cada cambio de posición del panel re-mide la cola (también al terminar la
  // transición con la que llega a su sitio).
  useEffect(() => {
    medirColaDeLista();
    const tarde = window.setTimeout(medirColaDeLista, 350);
    return () => window.clearTimeout(tarde);
  }, [heightFr, medirColaDeLista]);
  const [dragging, setDragging] = useState(false);
  const [areaSearching, setAreaSearching] = useState(false);
  const [searchAreaVisible, setSearchAreaVisible] = useState(false);
  // The server and the first client render must use the exact same geometry.
  // Viewport-derived snap points are applied only after hydration, then kept in
  // sync when rotation or DevTools changes the available height.
  const [currentSnapPoints, setCurrentSnapPoints] = useState<readonly number[]>(SSR_SNAP_POINTS);
  // En la app, la posición media sube el alto de la barra flotante (ver
  // mobileSheetSnapPoints). Hasta medir, esa reserva se dice en CSS para que
  // el primer pintado ya sea el definitivo y la hoja no se reacomode.
  const appNativa = useNativeApp();
  const [reservaEnCss, setReservaEnCss] = useState(true);
  const draggingRef = useRef(false);
  const startRef = useRef({ y: 0, h: CARD_PEEK });
  const dragStartedAtRef = useRef(0);
  const curRef = useRef<number>(sinResultados || hojaAbiertaAlInicio ? SSR_OPEN : mapaPrimero ? MAP_PEEK : CARD_PEEK);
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
  // Solo sube; nunca baja. Si la persona lo arrastró hacia abajo a propósito
  // para ver el mapa, eso se respeta.
  const habiaResultados = useRef(!sinResultados);
  useEffect(() => {
    if (sinResultados && habiaResultados.current) {
      setHeightFr((altura) => Math.max(altura, expandedEnd));
    }
    habiaResultados.current = !sinResultados;
  }, [sinResultados, expandedEnd]);
  const sheetScrollable = heightFr > (expandedStart + expandedEnd) / 2;
  const sheetFullyExpanded = sheetScrollable;

  useEffect(() => {
    const syncSnapPoints = () => {
      const points = mobileSheetSnapPoints();
      setCurrentSnapPoints(points);
      setReservaEnCss(false);
      setHeightFr((height) => points[snapIndex(height, points)] ?? CARD_PEEK);
    };
    const frame = window.requestAnimationFrame(syncSnapPoints);
    window.addEventListener("resize", syncSnapPoints);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", syncSnapPoints);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    listRef.current?.scrollTo({ top: 0, left: 0, behavior: "instant" });
    const frame = window.requestAnimationFrame(() => { setAreaSearching(false); setSearchAreaVisible(false); });
    return () => window.cancelAnimationFrame(frame);
  }, [resetKey]);

  // The single-line mobile header (in the navbar) hosts the "Filtros" icon button, which
  // dispatches `ccr:open-filters`; the drawer's in-card X dispatches `ccr:close-filters`.
  useEffect(() => {
    const open = () => setShowFilters(true);
    const close = () => setShowFilters(false);
    const setAreaVisible = (event: Event) => {
      setSearchAreaVisible(Boolean((event as CustomEvent<boolean>).detail));
      if (!(event as CustomEvent<boolean>).detail) setAreaSearching(false);
    };
    window.addEventListener("ccr:open-filters", open);
    window.addEventListener("ccr:close-filters", close);
    window.addEventListener("ccr:search-area-visible", setAreaVisible as EventListener);
    return () => {
      window.removeEventListener("ccr:open-filters", open);
      window.removeEventListener("ccr:close-filters", close);
      window.removeEventListener("ccr:search-area-visible", setAreaVisible as EventListener);
    };
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!showFilters) {
      document.body.classList.remove("ccr-search-filters-open");
      return;
    }
    document.body.classList.add("ccr-search-filters-open");
    return () => {
      document.body.classList.remove("ccr-search-filters-open");
    };
  }, [showFilters]);

  // Al soltar (y en cada cambio de altura) la lista se mide una sola vez.
  useEffect(() => {
    if (!dragging) window.dispatchEvent(new Event("ccr:search-sheet-moved"));
  }, [dragging, heightFr]);

  useEffect(() => {
    curRef.current = heightFr;
    const points = mobileSheetSnapPoints();
    const listDominant = snapIndex(heightFr, points) === points.length - 1;
    window.dispatchEvent(new CustomEvent("ccr:search-view-state", { detail: { listDominant } }));
  }, [heightFr]);

  useEffect(() => {
    const recoverInteractionState = () => {
      draggingRef.current = false;
      setDragging(false);
      const points = mobileSheetSnapPoints();
      const target = points[snapIndex(curRef.current, points)];
      curRef.current = target;
      setHeightFr(target);
      window.requestAnimationFrame(() => {
        const max = points[points.length - 1];
        colocarHoja(sheetRef.current, Math.max(0, max - target));
        window.dispatchEvent(new Event("resize"));
      });
    };
    window.addEventListener(APP_RESUME_EVENT, recoverInteractionState);
    return () => window.removeEventListener(APP_RESUME_EVENT, recoverInteractionState);
  }, []);

  // The sheet tells the maps and the floating search card where its top edge is (owner 2026-11-26: like Yelp, the map
  // re-frames its pins in the part that stays visible, and the card's icon says «map» or «list»).
  useEffect(() => {
    const id = window.setTimeout(() => {
      const top = Math.round(window.innerHeight * (1 - heightFr));
      (window as unknown as { __ccrSheetTop?: number }).__ccrSheetTop = top;
      window.dispatchEvent(new CustomEvent("ccr:sheet-change", { detail: { top, list: heightFr > 0.6 } }));
    }, 200);
    return () => window.clearTimeout(id);
  }, [heightFr]);

  useEffect(() => {
    const setSearchView = (event: Event) => {
      const points = mobileSheetSnapPoints();
      const requestedView = (event as CustomEvent<{ view?: "list" | "map" }>).detail?.view;
      const target = requestedView === "list" ? points[points.length - 1] : points[0];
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
  const pendingPointerRef = useRef<{ id: number; y: number; h: number; at: number } | null>(null);
  const puntosDelArrastreRef = useRef<readonly number[] | null>(null);
  function onHandleDown(e: React.PointerEvent) {
    if (e.pointerType === "touch") return; // touch is handled by the panel's own listeners
    const target = e.target as HTMLElement;
    if (target.closest("input, select, textarea")) return;
    pendingPointerRef.current = { id: e.pointerId, y: e.clientY, h: heightFr, at: performance.now() };
  }
  function beginHandleDrag(e: React.PointerEvent, pending: { id: number; y: number; h: number; at: number }) {
    pendingPointerRef.current = null;
    draggingRef.current = true;
    empezarArrastre(sheetRef.current);
    puntosDelArrastreRef.current = mobileSheetSnapPoints();
    startRef.current = { y: pending.y, h: pending.h };
    dragStartedAtRef.current = pending.at;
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
    // Move the already-laid-out sheet on the compositor layer. Animating its
    // height would force the browser to recalculate every result card.
    colocarHoja(sheetRef.current, Math.max(0, max - h), false);
  }
  // Where a released gesture lands. A short but deliberate move (≥12px) or a flick
  // goes to the next state in that direction — Yelp-style, the panel answers the
  // lightest intentional pull. A long drag lands on whichever state is nearest to
  // where the finger let go, so one sweep can also go from map-first to expanded.
  function resolveSnapTarget(startH: number, endH: number, elapsedMs: number): number {
    const viewportHeight = window.innerHeight || 1;
    const snapPoints = mobileSheetSnapPoints();
    const deltaFr = endH - startH;
    const movedPx = Math.abs(deltaFr) * viewportHeight;
    const speed = movedPx / Math.max(1, elapsedMs);
    const startIndex = snapIndex(startH, snapPoints);
    if (movedPx < 12 && speed < 0.3) return snapPoints[startIndex];
    const direction = deltaFr > 0 ? 1 : -1;
    const adjacentIndex = Math.max(0, Math.min(snapPoints.length - 1, startIndex + direction));
    const nearestIndex = snapIndex(endH, snapPoints);
    // Never fall short of the adjacent state in the direction of the gesture, but
    // let a long drag skip past it when the finger travelled that far.
    const farther = direction > 0 ? Math.max(adjacentIndex, nearestIndex) : Math.min(adjacentIndex, nearestIndex);
    return snapPoints[farther];
  }

  function onHandleUp() {
    pendingPointerRef.current = null;
    if (!draggingRef.current) return;
    draggingRef.current = false;
    terminarArrastre(sheetRef.current);
    const target = resolveSnapTarget(startRef.current.h, curRef.current, performance.now() - dragStartedAtRef.current);
    curRef.current = target;
    setHeightFr(target);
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
  }

  // Touch gestures on the whole panel, in one native handler (as on Yelp / Google
  // Maps). Non-passive touch listeners are the only way to keep a vertical pull
  // from turning into the browser's own scroll or pan — pointer events get
  // cancelled the moment the browser claims the gesture, which is exactly what
  // happened on the filter chips. Rules, decided on the first few pixels:
  //   · mostly horizontal → leave it alone (the chip rail pans sideways);
  //   · on the header (handle, chips, count) → drag the panel;
  //   · on the cards while the panel is not expanded → drag the panel;
  //   · on the cards while expanded → the list scrolls, except a pull DOWN from
  //     the very top, which collapses the panel.
  // A press that does not move stays a tap: chips and cards still open.
  useEffect(() => {
    const sheet = sheetRef.current;
    const list = listRef.current;
    if (!sheet || !list) return;
    let startX = 0;
    let startY = 0;
    let startH = CARD_PEEK;
    let startedAt = 0;
    let inList = false;
    let mode: "undecided" | "sheet" | "native" = "undecided";
    let points: readonly number[] = mobileSheetSnapPoints();
    const onStart = (e: TouchEvent) => {
      if (!window.matchMedia("(max-width: 1023px)").matches || e.touches.length !== 1) { mode = "native"; return; }
      const target = e.target as HTMLElement;
      if (target.closest("input, select, textarea")) { mode = "native"; return; }
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      startH = curRef.current;
      startedAt = performance.now();
      inList = list.contains(target);
      mode = "undecided";
      // Las alturas del panel se miden al tocar, no en cada movimiento.
      points = mobileSheetSnapPoints();
    };
    const onMove = (e: TouchEvent) => {
      if (mode === "native" || e.touches.length !== 1) return;
      const x = e.touches[0].clientX;
      const y = e.touches[0].clientY;
      const dyUp = startY - y;
      const max = points[points.length - 1];
      const min = points[0];
      if (mode === "undecided") {
        const dx = Math.abs(x - startX);
        const dy = Math.abs(dyUp);
        if (dx < 4 && dy < 4) return;
        if (dx > dy) { mode = "native"; return; }
        mode = inList ? "native" : "sheet";
        if (mode === "native") return;
        draggingRef.current = true;
        empezarArrastre(sheet);
        startRef.current = { y: startY, h: startH };
        dragStartedAtRef.current = startedAt;
      }
      e.preventDefault();
      const vh = window.innerHeight || 1;
      const h = Math.min(max, Math.max(min, startH + dyUp / vh));
      curRef.current = h;
      colocarHoja(sheetRef.current, Math.max(0, max - h), false);
    };
    const onEnd = () => {
      const wasSheet = mode === "sheet";
      mode = "undecided";
      if (!wasSheet) return;
      draggingRef.current = false;
      terminarArrastre(sheet);
      const target = resolveSnapTarget(startH, curRef.current, performance.now() - startedAt);
      curRef.current = target;
      setHeightFr(target);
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
    // resolveSnapTarget only reads refs and the viewport; it is stable enough to omit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The page behind the panel must not rubber-band or pan while the panel is in use.
  useEffect(() => {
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
    <div className="ccr-search-results-layout flex h-[calc(100dvh-var(--ccr-native-header-height,64px))] flex-col overflow-hidden bg-white lg:block lg:h-auto lg:overflow-visible lg:bg-transparent">
      {/* Sin botón «Filtros» flotante entre 1024 y 1279 (iPad): era del panel
          lateral que ya no existe y quedaba ENCIMA de la primera tarjeta. Los
          filtros están en la fila de pastillas, igual que de 1280 en adelante
          (9-oct-2026). */}

      {/* Full-filter drawer (opened from the lg–xl button OR the mobile header "Filtros").
          The white "Filtros" card sits on a thin gray frame (`p-2.5`) and rises UP near the
          top — its OWN header now holds the title + the close X (the drawer no longer adds a
          separate X row above it, so there's no wasted gap). X + backdrop both dismiss;
          filters apply INSTANTLY (no apply button). */}
      {showFilters && (
        <div className={`xl:hidden fixed inset-0 ${CAPA_HOJA}`}>{/* above the mobile tab bar */}
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowFilters(false)} />
          <div className="absolute inset-y-0 left-0 w-[88%] max-w-xs overflow-y-auto bg-white p-2.5 shadow-xl">
            {drawerFilters ?? filters}
          </div>
        </div>
      )}

      {/* Mobile search lives in the navbar; filters float over the map like modern map apps. */}

      {/* ONE flex container: mobile = the map fills the remaining height (the sheet floats
          over it); desktop = the 3-column shell (filters · cards · map) via `lg:order-*`. */}
      <div className="relative flex min-h-0 flex-1 flex-col gap-0 bg-white lg:flex-row lg:gap-5 lg:bg-transparent">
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
        <aside className="max-lg:fixed max-lg:inset-0 max-lg:z-0 min-h-0 min-w-0 flex-1 lg:order-3 lg:flex-[2]">
          <div className="relative isolate h-full w-full overflow-hidden bg-[#eef2f6] lg:sticky lg:top-20 lg:h-[calc(100vh-104px)] lg:rounded-2xl lg:border lg:border-[#e5e7eb] lg:bg-transparent">
            {map ?? <SearchMapPanel apiKey={apiKey} professionals={mapData} locale={locale} numbering={numbering} focusTarget={mapFocusTarget} />}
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
            // Never negative: the sheet only ever moves down from its laid-out place.
            transform: `translate3d(0, max(0px, calc(${ALTO_EXTENDIDO} - ${heightFr * 100}dvh${reservaEnCss && appNativa && heightFr === CARD_PEEK ? " - var(--ccr-native-bottom-nav-height, 0px)" : ""})), 0)`,
            transition: dragging ? "none" : "transform .18s cubic-bezier(.22,.8,.3,1)",
            willChange: "transform",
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
              className="flex h-8 touch-none items-start justify-center rounded-t-[20px] pt-2"
              role="button"
              tabIndex={0}
              aria-label={locale === "en" ? "Resize results panel" : "Cambiar tamaño del panel de resultados"}
            >
              <span className="h-1.5 w-10 rounded-full bg-[#d1d5db]" />
            </div>
            {titleRow && (
              <div data-results-title-row className="flex items-center gap-3 px-4 pb-1 pt-0.5">
                <p className="min-w-0 flex-1 break-words text-[17px] font-extrabold leading-6 text-[#162543]">{titleRow.title}{titleRow.subtitle && <span className="ml-2 text-[14px] font-semibold text-[#6b7280]">{titleRow.subtitle}</span>}</p>
                <button
                  type="button"
                  data-results-map-toggle
                  onClick={() => {
                    const points = mobileSheetSnapPoints();
                    setHeightFr(heightFr > points[0] + 0.05 ? points[0] : points[points.length - 1]);
                  }}
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-[#d7e1ea] bg-white px-3.5 text-[13px] font-bold text-[#162543] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]"
                >
                  <MapIcon className="h-4 w-4 text-[#009FD9]" aria-hidden />{heightFr > MAP_PEEK + 0.05 ? titleRow.mapLabel : titleRow.listLabel}
                </button>
              </div>
            )}
            {quickFilters && (
              <div className={`px-4 pb-2 pt-1 ${sheetFullyExpanded ? "ccr-search-filter-arrows-down" : "ccr-search-filter-arrows-up"}`}>
                {quickFilters}
              </div>
            )}
            {countLabel && <p className="px-4 pb-2 pt-0.5 text-[13px] font-semibold text-[#162543]">{countLabel}{limpiar && <> · <Link href={limpiar.href} className="text-[#007fae] hover:underline">{limpiar.label}</Link></>}</p>}
            <div data-sheet-drag-handle aria-hidden="true" className="ccr-search-results-divider" />
          </div>

          {/* Cards — mobile: the sheet's scrolling body. Desktop: the middle column (order-2). */}
          <div ref={listRef} className={`${soloMapa ? "max-lg:hidden " : ""}ccr-search-sheet-scroll min-w-0 flex-1 [touch-action:pan-x_pan-y] overflow-x-hidden overflow-y-auto overscroll-contain bg-white px-4 pb-0 pt-0 lg:order-2 lg:flex-[3] lg:max-w-4xl lg:overflow-visible lg:overscroll-auto lg:bg-transparent lg:px-0 lg:pb-0 lg:pt-0`}>
            {/* En computadora los filtros viven en la fila del título (ver
                buscar/page.tsx). Aquí ya no se dibujan: quedaban en un renglón
                propio encima de la lista, que solo empujaba los resultados. */}
            {children}
          </div>
        </div>
        {soloMapa && floatingFilters && (
          <div data-floating-filters className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+68px)] z-40 flex justify-center gap-2 px-4 lg:hidden">
            <div className="pointer-events-auto flex gap-2">{floatingFilters}</div>
          </div>
        )}
        {searchAreaVisible && !dragging && heightFr <= CARD_PEEK + 0.05 && (
        <div className={`ccr-search-area-pill pointer-events-none fixed inset-x-0 ${soloMapa ? "top-[calc(env(safe-area-inset-top)+132px)]" : "top-[calc(var(--ccr-native-header-height,124px)+0.75rem)]"} z-40 flex justify-center px-4 lg:hidden`}>
          <button
            type="button"
            onClick={() => {
              setAreaSearching(true);
              window.dispatchEvent(new CustomEvent("ccr:search-this-area"));
            }}
            disabled={areaSearching}
            className="pointer-events-auto inline-flex h-8 items-center justify-center gap-1.5 rounded-full border border-[#d7dde3] bg-white px-3.5 text-[12.5px] font-bold text-[#162543] shadow-sm disabled:opacity-70"
          >
            {areaSearching ? <Loader2 className="h-3.5 w-3.5 animate-spin text-[#009FD9]" /> : <RefreshCw className="h-3.5 w-3.5" />}
            {areaSearching
              ? locale === "en" ? "Searching..." : "Buscando..."
              : locale === "en" ? "Search this area" : "Buscar en esta zona"}
          </button>
        </div>
        )}
      </div>
    </div>
    </>
  );
}
