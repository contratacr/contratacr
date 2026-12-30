"use client";
import { useEffect, type RefObject } from "react";
import { seEstaReponiendo } from "@/lib/volver-por-historial";

/**
 * The bar at the foot of the app slides away while reading down and comes back on a quick move up or at the top. One logic for the
 * bar of ContrataCR (native-bottom-nav.tsx) and the one of «Mi negocio» (barra-del-negocio.tsx).
 * `pantalla`: another screen starts with the bar shown. `documento`: the page itself is what scrolls, not a list inside it.
 * `claseOculta`: put on <html> and <body> while the bar is away, so the notices above it can come down.
 */
export function useBarraQueSeRetira(
  navRef: RefObject<HTMLElement | null>,
  { activa, permiteRetirarse, pantalla, documento = false, claseOculta = "ccr-native-bottom-nav-hidden" }: {
    activa: boolean; permiteRetirarse: boolean; pantalla: string | null; documento?: boolean; claseOculta?: string;
  },
) {
  useEffect(() => {
    const nav = navRef.current;
    if (!activa || !nav) return;
    const roots = [document.documentElement, document.body];
    let retirada = 0;
    let entrada: Animation | undefined;
    let direccion = 0;
    let finDelDesplazamiento: number | undefined;
    let tocando = false;
    let ultimaDireccionBaja = false;
    const cancelarSalida = () => { window.clearTimeout(finDelDesplazamiento); finDelDesplazamiento = undefined; };
    const reducirMovimiento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pintar = (valor: number, animar = false, inmediato = false, duracion?: number) => {
      const limite = nav.getBoundingClientRect().height + 16;
      const destino = Math.max(0, Math.min(limite, valor));
      // Más eventos de subida no reinician ni completan de golpe la entrada.
      if (destino === retirada && !inmediato) return;
      const desde = new DOMMatrixReadOnly(getComputedStyle(nav).transform).m42;
      entrada?.cancel();
      entrada = undefined;
      retirada = destino;
      nav.style.transition = "none";
      nav.style.transform = `translate3d(0, ${retirada}px, 0)`;
      if (!inmediato && !reducirMovimiento && desde !== retirada) {
        entrada = nav.animate([
          { transform: `translate3d(0, ${desde}px, 0)` },
          { transform: `translate3d(0, ${retirada}px, 0)` },
        ], {
          // Una subida fuerte puede pedir todo el recorrido en un solo evento.
          // Mantener una entrada pausada al inicio, independiente de ese delta.
          duration: duracion ?? (animar ? 240 : retirada < desde ? 160 : 60),
          easing: duracion != null || retirada < desde ? "cubic-bezier(.23,1,.32,1)" : "linear",
        });
      }
      const oculta = retirada >= limite;
      nav.inert = oculta;
      roots.forEach(root => root.classList.toggle(claseOculta, oculta));
    };
    const completarSalida = () => {
      cancelarSalida();
      if (tocando || !permiteRetirarse || !ultimaDireccionBaja || nav.querySelector(":focus-visible")) return;
      if (retirada <= 0 || retirada >= nav.getBoundingClientRect().height + 16) return;
      finDelDesplazamiento = window.setTimeout(() => {
        finDelDesplazamiento = undefined;
        if (!tocando && ultimaDireccionBaja && !nav.querySelector(":focus-visible")) pintar(nav.getBoundingClientRect().height + 16, true);
      }, 150);
    };
    const alTocar = () => { tocando = true; cancelarSalida(); };
    const alSoltar = () => { tocando = false; completarSalida(); };
    pintar(0, false, true);
    const selector = "main, .ccr-tablero-marco > section, .ccr-tablero-ficha, [data-messages-page-main], .ccr-direct-chat-list, .ccr-direct-chat-thread-scroll, .ccr-search-bottom-sheet, .ccr-search-bottom-sheet *";
    type Posicion = { anterior: number; instante: number; desde: number; subida: number; revelando: boolean };
    const posiciones = new WeakMap<Element, Posicion>();
    const conPosicion = [...document.querySelectorAll(selector)];
    if (documento && document.scrollingElement) conPosicion.push(document.scrollingElement);
    conPosicion.forEach(elemento => posiciones.set(elemento, { anterior: elemento.scrollTop, instante: performance.now(), desde: 0, subida: 0, revelando: false }));
    // Owner 2026-12-21 (Airbnb): on the search and map screens, the bar slides away while the results sheet is collapsed
    // to its lowest stop (to see the map) and comes back when the sheet is raised. The sheet is anchored at bottom 0 under
    // the floating bar, so nothing in the layout moves; reduced motion paints it at once (pintar).
    let ocultaPorHoja = false;
    const alMoverHoja = (event: Event) => {
      const abajo = Boolean((event as CustomEvent<{ peek?: boolean }>).detail?.peek);
      if (abajo === ocultaPorHoja) return;
      ocultaPorHoja = abajo;
      cancelarSalida();
      direccion = 0;
      pintar(abajo ? nav.getBoundingClientRect().height + 16 : 0, true, false, 200);
    };
    const alDesplazar = (event: Event) => {
      const elDocumento = documento && event.target === document;
      const objetivo = elDocumento ? document.scrollingElement : event.target;
      if (ocultaPorHoja || !permiteRetirarse || !(objetivo instanceof Element) || !elDocumento && !objetivo.matches(selector)) return;
      const maximo = Math.max(0, objetivo.scrollHeight - objetivo.clientHeight);
      // A page that barely scrolls gains nothing: the bar would leave with a nudge and there is hardly any way up to bring it back.
      if (retirada === 0 && maximo < 160) return;
      const actual = Math.max(0, Math.min(maximo, objetivo.scrollTop));
      const ahora = performance.now();
      const posicion = posiciones.get(objetivo) ?? { anterior: 0, instante: ahora, desde: ahora, subida: 0, revelando: false };
      posiciones.set(objetivo, posicion);
      const delta = actual - posicion.anterior;
      const transcurrido = ahora - posicion.instante;
      posicion.anterior = actual;
      // The list came back to its height by itself: the bar was shown and slid away on every return (2026-12-23).
      if (seEstaReponiendo()) { posicion.instante = ahora; return; }
      if (actual <= 0) { cancelarSalida(); ultimaDireccionBaja = false; direccion = 0; posicion.subida = 0; posicion.revelando = false; posicion.instante = ahora; pintar(0, true); return; }
      if (delta === 0) return;
      ultimaDireccionBaja = delta > 0;
      cancelarSalida();
      const anteriorInstante = posicion.instante;
      posicion.instante = ahora;
      // Clamping descarta el tramo elástico. En el borde no acumulamos una
      // subida: la devolución automática de iOS no expresa intención.
      if (actual >= maximo - 2) {
        posicion.subida = 0;
        posicion.revelando = false;
        if (delta > 0) { pintar(retirada + delta); direccion = 1; completarSalida(); }
        return;
      }
      if (nav.querySelector(":focus-visible")) { pintar(0); return; }
      if (delta > 0) {
        posicion.subida = 0;
        posicion.revelando = false;
        // Si se interrumpe la animación de regreso, continuar desde la
        // posición pintada, sin saltar a su destino antes de seguir al dedo.
        const pintada = new DOMMatrixReadOnly(getComputedStyle(nav).transform).m42;
        pintar((direccion < 0 ? pintada : retirada) + delta);
        direccion = 1;
        completarSalida();
        return;
      }
      if (transcurrido > 100) posicion.revelando = false;
      if (posicion.revelando) {
        pintar(retirada + delta * 1.5);
        return;
      }
      if (!posicion.subida || transcurrido > 100 || ahora - posicion.desde > 100) {
        posicion.desde = transcurrido > 100 ? ahora : anteriorInstante;
        posicion.subida = 0;
      }
      posicion.subida += -delta;
      if (posicion.subida >= 12 && posicion.subida / Math.max(16, ahora - posicion.desde) >= 0.4) {
        if (direccion > 0) retirada = new DOMMatrixReadOnly(getComputedStyle(nav).transform).m42;
        direccion = -1;
        posicion.revelando = true;
        pintar(retirada - posicion.subida * 1.5);
      }
    };
    const alEnfocar = () => { cancelarSalida(); ultimaDireccionBaja = false; direccion = 0; pintar(0, true); };
    nav.addEventListener("focusin", alEnfocar);
    window.addEventListener("ccr:sheet-detent", alMoverHoja);
    window.addEventListener("scroll", alDesplazar, { capture: true, passive: true });
    window.addEventListener("touchstart", alTocar, { passive: true });
    window.addEventListener("touchend", alSoltar, { passive: true });
    window.addEventListener("touchcancel", alSoltar, { passive: true });
    return () => {
      cancelarSalida();
      window.removeEventListener("touchstart", alTocar);
      window.removeEventListener("touchend", alSoltar);
      window.removeEventListener("touchcancel", alSoltar);
      entrada?.cancel();
      nav.removeEventListener("focusin", alEnfocar);
      window.removeEventListener("ccr:sheet-detent", alMoverHoja);
      window.removeEventListener("scroll", alDesplazar, { capture: true });
      nav.style.removeProperty("transform");
      nav.style.removeProperty("transition");
      nav.inert = false;
      roots.forEach(root => root.classList.remove(claseOculta));
    };
  }, [activa, claseOculta, documento, navRef, pantalla, permiteRetirarse]);

}
