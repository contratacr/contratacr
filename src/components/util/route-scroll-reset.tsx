"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { recoverBodyScrollLock } from "@/lib/body-scroll-lock";
// Registers the shared early popstate listener while the page hydrates, before Next's router listener.
import "@/lib/popstate-first";
import { anotarCambioEnElDocumento, documentoRecienAbierto, irAlInicio, noInsistirArriba } from "@/lib/ir-al-inicio";
import { esSeccionPrincipal } from "@/lib/secciones-principales";
import { anotarCambioDeRuta, anotarPosicion, documentoPorHistorial, marcarReposicion, instalarProfundidadDelHistorial, posicionAnotada, reponer, rutaAnterior, volverPorFlechaDeCabecera, volverSiEsLaAnterior } from "@/lib/volver-por-historial";

// Volver o avanzar con el historial (flecha del navegador, gesto de iOS o una
// flecha de la app que vuelve a la pantalla anterior) repone la altura en vez
// de estrenar arriba.
// A page opened with a plain link (the photos of a business row, a brand) is another document: Back loads the list again and
// no popstate runs. That is a return too, and until the first route is handled nothing that moves is the person's place.
let porHistorial = documentoPorHistorial();
// The path on screen. Closing a menu, a sheet or a window also goes back in the history without leaving the screen: that is
// not «coming back», and the mark stayed on until the NEXT section, which then opened at its old height (owner 2026-12-22).
let rutaEnPantalla = typeof window === "undefined" ? "" : window.location.pathname;
let reponiendo = false;
const reponiendoAhora = (si: boolean) => { reponiendo = si; marcarReposicion(si); };
// The first route of this document (its initial load), as opposed to later client-side route changes.
let primeraRuta = true;
if (typeof window !== "undefined") {
  // Before Next's router hydrates and writes its first history entry: every entry carries its own «screen behind?».
  instalarProfundidadDelHistorial();
  window.addEventListener("popstate", () => { porHistorial = window.location.pathname !== rutaEnPantalla; });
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
    const deCabecera = enlace.hasAttribute("data-native-back") || enlace.hasAttribute("data-manager-back");
    if (volverSiEsLaAnterior(enlace.pathname + enlace.search) || (deCabecera && volverPorFlechaDeCabecera())) {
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
 * Client-side navigation keeps the browser document alive, so an old page's
 * scroll position (or a stale modal body lock) can otherwise leak into the
 * next section. This handles route changes app-wide. A change of the query
 * alone belongs to the surface that owns it: the search results (resetKey in
 * search-results-layout), the panel sections (mi-panel and pro-space, with
 * irAlInicio). It is not done here on purpose: the app's own history entries
 * (unsaved-changes guards re-pushing their address, dialogs that «back»
 * closes) carry the router's state too and would jump to the top. In-page
 * drill-downs use useScrollTopOnViewChange.
 */
export function RouteScrollReset() {
  const pathname = usePathname();
  const desdeArriba = useRef(false);

  // Layout effect (2026-12-23): in the same frame the screen changes. As an effect, the new screen was painted once at the
  // height of the one that was left, and a list that came back was painted at its top, before each went to its place.
  useLayoutEffect(() => {
    desdeArriba.current = false;
    const antes = primeraRuta ? rutaAnterior()?.split("?")[0] ?? null : rutaEnPantalla;
    anotarCambioDeRuta(primeraRuta);
    const documentoNuevo = primeraRuta && documentoRecienAbierto();
    if (!primeraRuta) anotarCambioEnElDocumento();
    primeraRuta = false;
    rutaEnPantalla = window.location.pathname;
    // From one main section to another, always from the top, also with the back arrow. A list opened from one of its cards
    // keeps its place.
    const volviendo = porHistorial && !(antes !== null && esSeccionPrincipal(antes) && esSeccionPrincipal(rutaEnPantalla));
    porHistorial = false;
    if (window.location.hash) return;
    const destino = volviendo ? posicionAnotada() : null;
    if (destino) {
      // La lista puede tardar en tener su altura (datos, imágenes): se insiste
      // hasta llegar o hasta 1,2 s, y se corta si el dedo arrastra.
      noInsistirArriba();
      recoverBodyScrollLock();
      reponiendoAhora(true);
      const inicio = performance.now();
      let cortado = false;
      const cortar = () => { cortado = true; };
      window.addEventListener("touchmove", cortar, { passive: true, capture: true });
      window.addEventListener("wheel", cortar, { passive: true, capture: true });
      let id = 0;
      const paso = () => {
        if (cortado) { reponiendoAhora(false); return; }
        const llego = reponer(destino);
        // Se sigue sosteniendo un rato aunque ya llegó: la pantalla termina de
        // acomodarse (la hoja de resultados cambia de alto) y la movía de nuevo.
        const t = performance.now() - inicio;
        if ((!llego || t < 900) && t < 3000) id = window.requestAnimationFrame(paso);
        else reponiendoAhora(false);
      };
      // Now, and then on every frame: the list was seen at its top for a moment.
      paso();
      // And once more when every other layout effect of this same change has run (the app's shell decides there how tall its
      // scroller is): still before the paint.
      queueMicrotask(() => { if (!cortado && reponiendo) reponer(destino); });
      return () => {
        reponiendoAhora(false);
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
    recoverBodyScrollLock();
    irAlInicio();
    desdeArriba.current = true;
    // Next's own scroll handler runs after this one, in the same change, and may leave the screen a little below its top (the
    // price guides, opened from low on the list, were seen 87 px down and then jumped). Again, still before the paint.
    let vigente = true;
    queueMicrotask(() => { if (vigente) irAlInicio(); });
    return () => { vigente = false; };
  }, [pathname]);

  // Again once the screen that left has undone its own locks and heights (its effects are cleaned up after the paint).
  useEffect(() => {
    if (!desdeArriba.current) return;
    const frame = window.requestAnimationFrame(() => {
      recoverBodyScrollLock();
      irAlInicio();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pathname]);

  return null;
}
