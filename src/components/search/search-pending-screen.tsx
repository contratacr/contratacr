"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { usePathname, useSearchParams } from "next/navigation";
import { NAVIGATING } from "@/components/layout/tap-feedback";
import { esRutaDeBusqueda, esRutaDeSeccion } from "@/lib/buscar-url";
import { esServicioDelCatalogo } from "@/lib/data/categories";
import { withPendingResults } from "@/lib/search/results-pending";
import { SearchLoadingFrame } from "@/components/search/search-loading-frame";

/** If the new screen never arrives (offline, an aborted navigation), the old one comes back after this. Generous: between
 * two searches the address only changes once the whole new page is ready (a slow directory read takes seconds). */
const LIMITE_MS = 30_000;

/** The rise of the results sheet, the same as `.ccr-marco-hoja` in globals.css. */
const SUBIDA_MS = 520;
/** The results arrived while the frame's sheet was still rising: theirs goes on from the same point, without a jump. */
function seguirSubiendo(desde: number) {
  const pasado = performance.now() - desde;
  if (pasado >= SUBIDA_MS || !window.matchMedia("(max-width: 1023px) and (prefers-reduced-motion: no-preference)").matches) return;
  const hoja = [...document.querySelectorAll<HTMLElement>(".ccr-search-bottom-sheet")].find((x) => !x.closest("[data-search-pending]"));
  if (!hoja) return;
  hoja.style.animation = `ccr-hoja-sube ${SUBIDA_MS}ms var(--ease-ccr) ${-Math.round(pasado)}ms both`;
  hoja.addEventListener("animationend", (e) => { if (e.target === hoja) hoja.style.animation = ""; }, { once: true });
}

/**
 * NEVER THE OLD RESULTS AFTER CHOOSING NEW ONES (owner 2026-12-21, app and web). Tapping a category in Categorías, in
 * «Más categorías» or in the computer's mega menu showed the previous screen (the earlier search results, or the list
 * that was tapped) for a moment and only then the new results. Two causes:
 *
 * 1. Every search is the SAME page for the router (/profesionales/x and /profesionales/y are both rewritten to /buscar).
 *    Next keeps a page's boundary when only its data changes, so no loading frame shows between two searches:
 *    React keeps the old results on screen until the new ones have arrived whole.
 * 2. Links do not prefetch (src/i18n/navigation.ts), so from any other screen the loading frame only arrives with the
 *    server's first answer; until then the tapped list stays.
 *
 * So the destination's loading frame (the same SearchLoadingFrame a slow document gets, primera-pintura.tsx) goes up FROM THE TAP, over
 * everything, and comes down in the very render in which the router shows the new address (the new results or Next's
 * loading frame, which looks the same). Back and forward never show it: they come from the router's cache at once.
 *
 * ONE FRAME PER TRIP (owner 2026-12-21, iPhone): the router could first show the route's own copy of the frame (since
 * 2026-12-22 only a slow document has one, primera-pintura.tsx). Dropping this one in the render where the address changed mounted that copy fresh, and its
 * skeleton waits its 180 ms grace again (ccr-delayed-loading): skeleton, blank, skeleton, results, measured on every
 * section → search trip of the app. So after the address changes this frame stays up while the route's own loading frame
 * is in the document, and comes down in the same frame the page replaces it (or at once when there is none: between two
 * searches the router goes straight to the results).
 *
 * BUSINESS SECTIONS TOO (owner 2026-12-22): /tiendas, /restaurantes… are the same results screen and have no loading.tsx,
 * so the tapped screen stayed up to 1.6 s. The same frame goes up from the tap and the page replaces it.
 *
 * Triggers: a tap on a link to a search or a section, and `withBar(href)` for a search started by code (search forms, the native
 * search sheet). The tap listener is on `window` in the bubble phase, after the app's own handlers: one that takes the tap
 * over (the tab bar opening the search sheet) stops it there. Filters and chips change the list in place and are left out,
 * as in TapFeedback.
 */
export function SearchPendingScreen() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const actual = `${pathname}?${searchParams.toString()}`;
  const actualRef = useRef(actual);
  useEffect(() => { actualRef.current = actual; }, [actual]);
  // The router address when the trip started: the frame stays only while the router is still there.
  const [desde, setDesde] = useState<string | null>(null);
  const [destinoAbierto, setDestinoAbierto] = useState<string | undefined>(undefined);

  useEffect(() => {
    const empezar = (href: string) => {
      let destino: URL;
      try { destino = new URL(href, window.location.href); } catch { return; }
      if (destino.origin !== window.location.origin) return;
      if (destino.pathname + destino.search === window.location.pathname + window.location.search) return;
      if (!esRutaDeBusqueda(destino.pathname, esServicioDelCatalogo) && !esRutaDeSeccion(destino.pathname)) return;
      setDestinoAbierto(destino.pathname + destino.search);
      setDesde(actualRef.current);
    };
    const alTocar = (evento: MouseEvent) => {
      if (evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
      const enlace = (evento.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!enlace || enlace.target === "_blank" || enlace.hasAttribute("download")) return;
      if (enlace.hasAttribute("data-chip") || enlace.hasAttribute("data-en-su-lugar") || enlace.closest("[data-filter-group]")) return;
      empezar(enlace.href);
    };
    const alNavegar = (evento: Event) => {
      const href = (evento as CustomEvent<{ href?: string } | null>).detail?.href;
      if (!href) return;
      // Another text typed on the results themselves (owner 2026-12-22): the cards stay, dimmed, until the new ones replace
      // them (SearchResultsLayout), like a filter. The frame is for a tap on another category or from another screen.
      let destino: URL;
      try { destino = new URL(href, window.location.href); } catch { return; }
      const enResultados = !!document.querySelector(".ccr-search-results-layout") && [window.location.pathname, destino.pathname].every((ruta) => esRutaDeBusqueda(ruta, esServicioDelCatalogo));
      if (enResultados) withPendingResults(destino.href);
      else empezar(href);
    };
    const soltar = () => setDesde(null);
    window.addEventListener("click", alTocar);
    window.addEventListener(NAVIGATING, alNavegar);
    window.addEventListener("popstate", soltar);
    window.addEventListener("pageshow", soltar);
    return () => {
      window.removeEventListener("click", alTocar);
      window.removeEventListener(NAVIGATING, alNavegar);
      window.removeEventListener("popstate", soltar);
      window.removeEventListener("pageshow", soltar);
    };
  }, []);

  const visible = desde !== null;
  // The frame's own copy of the bar wrote the header height and its classes on <html>/<body> and clears them when it
  // goes. Between two searches the page's bar is the same one (it does not mount again), so it is asked to write them back.
  const habiaMarco = useRef(false);
  useEffect(() => {
    if (habiaMarco.current && !visible) window.dispatchEvent(new Event("resize"));
    habiaMarco.current = visible;
  }, [visible]);
  // When the sheet of the frame started to rise.
  const subeDesde = useRef(0);
  useLayoutEffect(() => { if (visible) subeDesde.current = performance.now(); }, [visible]);
  // The router moved on: stay over a loading frame of the route until the page takes its place (see ONE FRAME PER TRIP). Layout
  // effect and flushSync: the frame comes down before the browser paints the commit that removed the route's frame.
  useLayoutEffect(() => {
    if (desde === null || desde === actual) return;
    const marcoDeRuta = () => Array.from(document.querySelectorAll("[data-search-loading]")).some((el) => !el.closest("[data-search-pending]"));
    let vivo = true;
    const bajar = () => { if (vivo && !marcoDeRuta()) { seguirSubiendo(subeDesde.current); flushSync(() => setDesde(null)); } };
    // Between two searches there is no route frame: down in a microtask, still before this commit is painted.
    queueMicrotask(bajar);
    const observador = new MutationObserver(bajar);
    observador.observe(document.body, { childList: true, subtree: true });
    return () => { vivo = false; observador.disconnect(); };
  }, [desde, actual]);
  useEffect(() => {
    if (desde === null) return;
    const id = window.setTimeout(() => setDesde(null), LIMITE_MS);
    return () => window.clearTimeout(id);
  }, [desde]);

  if (!visible) return null;
  // Over the old screen and its header (z 220) and under the search sheet (10050), which waits for the new address
  // itself. The tab bar is raised over it in globals.css: it is the same on the results.
  return (
    <div data-search-pending="" className="fixed inset-0 z-[10040] overflow-hidden bg-white">
      <SearchLoadingFrame sobrePantalla destino={destinoAbierto} />
    </div>
  );
}
