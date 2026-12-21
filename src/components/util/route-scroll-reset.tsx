"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { recoverBodyScrollLock } from "@/lib/body-scroll-lock";
// Registers the shared early popstate listener while the page hydrates, before Next's router listener.
import "@/lib/popstate-first";
import { anotarCambioEnElDocumento, documentoRecienAbierto, irAlInicio, noInsistirArriba } from "@/lib/ir-al-inicio";
import { anotarCambioDeRuta, anotarPosicion, posicionAnotada, reponer, volverSiEsLaAnterior } from "@/lib/volver-por-historial";

// Volver o avanzar con el historial (flecha del navegador, gesto de iOS o una
// flecha de la app que vuelve a la pantalla anterior) repone la altura en vez
// de estrenar arriba.
let porHistorial = false;
let reponiendo = false;
// The first route of this document (its initial load), as opposed to later client-side route changes.
let primeraRuta = true;
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => { porHistorial = true; });
  // LAS FLECHAS DE «VOLVER» de toda la app (enlaces con la flecha ← o rotulados
  // «Volver…»): si llevan a la pantalla de la que se vino, se vuelve por el
  // historial —la lista queda donde estaba— en vez de abrirla de nuevo arriba.
  // Va en captura, antes que el manejador del <Link>.
  document.addEventListener("click", (evento) => {
    if (evento.defaultPrevented || evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
    const enlace = (evento.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!enlace || enlace.target === "_blank" || enlace.origin !== window.location.origin) return;
    // A screen that moves with its own pushState (the Pro space) is not in the trail: a step back there would land on
    // one of its own entries. Such links opt out and navigate to their address.
    if (enlace.hasAttribute("data-volver-directo")) return;
    const esVolver = !!enlace.querySelector("svg.lucide-arrow-left, svg.lucide-chevron-left") || /^(volver|back)/i.test(enlace.getAttribute("aria-label") ?? "");
    if (!esVolver) return;
    if (volverSiEsLaAnterior(enlace.pathname + enlace.search)) {
      evento.preventDefault();
      evento.stopImmediatePropagation();
    }
  }, { capture: true });
  let cuadro = 0;
  let ultimoObjetivo: EventTarget | null = null;
  window.addEventListener("scroll", (evento) => {
    ultimoObjetivo = evento.target;
    if (cuadro) return;
    // Recién vuelto por el historial la dirección ya es la de la lista pero en
    // pantalla sigue la ficha: lo que se mueva ahora NO es la altura de la lista.
    cuadro = window.requestAnimationFrame(() => { cuadro = 0; if (!porHistorial && !reponiendo) anotarPosicion(ultimoObjetivo); });
  }, { capture: true, passive: true });
}

/**
 * A NEW ENTRY WITH ONLY A NEW QUERY is a forward navigation too (owner 2026-12-21: every forward navigation starts at the
 * top). The effect below only sees the path, so the router's own pushes are watched here: a push that keeps the path and
 * changes the query (another page of results, a panel section opened by a link) goes to the top. Only PUSHES made by the
 * router: its replaces (filters, the map rectangle, panel tabs, all with `scroll: false`) keep their place on purpose, and
 * the app's own history entries (a dialog that «back» closes, the unsaved-changes guard) are not screens.
 *
 * The wrapper goes OUTSIDE Next's own patch (installed by the app router in an effect, after this component's effects,
 * hence the timeout): there a router push still carries its `__NA` marker, which Next adds to everybody else's states.
 */
let empujesVigilados = false;
function vigilarEmpujesDeConsulta() {
  if (empujesVigilados || typeof window === "undefined") return;
  empujesVigilados = true;
  const empujar = window.history.pushState;
  window.history.pushState = function pushState(this: History, data: unknown, unused: string, url?: string | URL | null) {
    const delRouter = !!(data as { __NA?: unknown } | null)?.__NA;
    const antes = new URL(window.location.href);
    const resultado = empujar.call(this, data, unused, url);
    if (delRouter && url != null) {
      const despues = new URL(String(url), antes);
      if (despues.pathname === antes.pathname && despues.search !== antes.search && !despues.hash) {
        anotarCambioEnElDocumento();
        // The router writes the address while it commits the new screen: once it is painted, to the top.
        window.requestAnimationFrame(() => { recoverBodyScrollLock(); irAlInicio(); });
      }
    }
    return resultado;
  };
}

/**
 * Client-side navigation keeps the browser document alive, so an old page's
 * scroll position (or a stale modal body lock) can otherwise leak into the
 * next section. This handles route changes app-wide (and, above, router pushes
 * that only change the query). In-page drill-downs use useScrollTopOnViewChange.
 */
export function RouteScrollReset() {
  const pathname = usePathname();

  useEffect(() => {
    const id = window.setTimeout(vigilarEmpujesDeConsulta, 0);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    anotarCambioDeRuta(primeraRuta);
    const documentoNuevo = primeraRuta && documentoRecienAbierto();
    if (!primeraRuta) anotarCambioEnElDocumento();
    primeraRuta = false;
    if (window.location.hash) return;
    const volviendo = porHistorial;
    porHistorial = false;
    const destino = volviendo ? posicionAnotada() : null;
    if (destino) {
      // La lista puede tardar en tener su altura (datos, imágenes): se insiste
      // hasta llegar o hasta 1,2 s, y se corta si el dedo arrastra.
      noInsistirArriba();
      recoverBodyScrollLock();
      reponiendo = true;
      const inicio = performance.now();
      let cortado = false;
      const cortar = () => { cortado = true; };
      window.addEventListener("touchmove", cortar, { passive: true, capture: true });
      window.addEventListener("wheel", cortar, { passive: true, capture: true });
      let id = 0;
      const paso = () => {
        if (cortado) { reponiendo = false; return; }
        const llego = reponer(destino);
        // Se sigue sosteniendo un rato aunque ya llegó: la pantalla termina de
        // acomodarse (la hoja de resultados cambia de alto) y la movía de nuevo.
        const t = performance.now() - inicio;
        if ((!llego || t < 900) && t < 3000) id = window.requestAnimationFrame(paso);
        else reponiendo = false;
      };
      id = window.requestAnimationFrame(paso);
      return () => {
        reponiendo = false;
        window.cancelAnimationFrame(id);
        window.removeEventListener("touchmove", cortar, { capture: true });
        window.removeEventListener("wheel", cortar, { capture: true });
      };
    }
    // A document freshly opened by a normal navigation (link, address bar, location.assign) already starts at the
    // top, and none of the forces irAlInicio fights apply to it: no finger inertia carries over from another
    // document, no body lock is waiting to restore a height, and the browser restores nothing on a new entry. Its
    // 600 ms insistence there only undid scrolls the person or the page asked for meanwhile (scrollbar drag,
    // focus moving to a control lower down, an automated scrollIntoView before a click), so the click then
    // landed on whatever had slid under the pointer (CI run 45742172948: the Statistics entry of the team page
    // side menu, clicked right after load, hit the «Gestión» heading and nothing opened). Reloads and
    // back/forward still insist: there the browser may re-apply an old height after our effects.
    if (documentoNuevo) {
      recoverBodyScrollLock();
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      recoverBodyScrollLock();
      irAlInicio();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pathname]);

  return null;
}
