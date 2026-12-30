"use client";

import { ViewTransition, useEffect } from "react";
import { usePathname } from "next/navigation";
import { CLAVE_VT_SESION, TIPO_NAVEGAR, admiteTransiciones, limpiarTransicion, marcarOrigen } from "@/lib/motion/transiciones";
import { entregarToquesDuranteTransicion } from "@/lib/motion/toque-durante-transicion";

/** Ficha de profesional o de negocio (con o sin /en): el destino de una tarjeta de resultado. */
const FICHA = /^\/(?:en\/|es\/)?(?:profesionales|negocios)\/[^/]+\/?$/;
const FOTO = "[data-result-square-photo], [data-result-photo-carousel] a, [data-result-photo-strip] > span";
const AVATAR = "[data-result-thumb] > span:first-child, [data-testid='professional-card-desktop-avatar']";

function visible(el: Element): boolean {
  if (!el.getClientRects().length) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
}

/** La foto de la tarjeta que se ve: la tocada si se tocó una foto; si no, la primera foto visible; si no, el avatar. */
function origenDeTarjeta(tarjeta: Element, objetivo: Element): { el: HTMLElement; clave: "foto" | "avatar" } | null {
  const tocada = objetivo.closest(FOTO);
  if (tocada && tarjeta.contains(tocada) && visible(tocada)) return { el: tocada as HTMLElement, clave: "foto" };
  const foto = [...tarjeta.querySelectorAll<HTMLElement>(FOTO)].find(visible);
  if (foto) return { el: foto, clave: "foto" };
  // La miniatura redonda de un negocio es una foto del lugar: va a la portada, como las fotos.
  const thumb = [...tarjeta.querySelectorAll<HTMLElement>("[data-result-thumb='photo'] > span:first-child")].find(visible);
  if (thumb) return { el: thumb, clave: "foto" };
  const avatar = [...tarjeta.querySelectorAll<HTMLElement>(AVATAR)].find(visible);
  return avatar ? { el: avatar, clave: "avatar" } : null;
}

/**
 * Transiciones entre pantallas (movimiento fase 2, 2026-12-16; ver src/lib/motion/transiciones.ts).
 *
 * El <span> de abajo cambia con la ruta. Cuando ese cambio llega con el tipo `ccr-navegar` (todo <Link> de la app lo
 * lleva), React arranca una View Transition justo al confirmar la pantalla nueva, nunca antes: una página lenta sigue
 * mostrando la anterior y su barra de carga, sin congelarse. Sin el tipo (atrás/adelante del navegador, el gesto de
 * iOS, un cambio solo de filtros) no hay transición. La raíz del documento lleva nombre en línea para que React no la
 * cancele: así el fundido es de la pantalla entera, sin depender de la altura de cada página.
 *
 * Además, al tocar una tarjeta de resultado su foto visible se marca como origen: se transforma en la portada (o el
 * avatar) del perfil, también en una carga completa (el script `pagereveal` del layout raíz pone el destino).
 */
export function TransicionDePagina() {
  // El servidor lee la dirección ya reescrita (/es/…) y el navegador la que se ve: sin el prefijo del idioma por defecto son la misma.
  const ruta = (usePathname() ?? "/").replace(/^\/es(?=\/|$)/, "") || "/";

  useEffect(() => {
    document.documentElement.style.viewTransitionName = "root";
    const alTocar = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !admiteTransiciones()) return;
      const objetivo = e.target as Element | null;
      const enlace = objetivo?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!enlace || enlace.target === "_blank" || enlace.origin !== window.location.origin || !FICHA.test(enlace.pathname)) return;
      if (enlace.pathname === window.location.pathname) return;
      const tarjeta = enlace.closest(".ccr-toque-tarjeta");
      if (!tarjeta || !objetivo) return;
      const origen = origenDeTarjeta(tarjeta, objetivo);
      if (!origen) return;
      marcarOrigen(origen.el, origen.clave);
      try { sessionStorage.setItem(CLAVE_VT_SESION, JSON.stringify({ k: origen.clave, t: Date.now() })); } catch {}
    };
    // Volver desde el caché del navegador (bfcache) trae la página tal cual quedó: sin marcas viejas.
    const alMostrar = (e: PageTransitionEvent) => { if (e.persisted) limpiarTransicion(); };
    // Una transición que el navegador aborta (otra navegación, pestaña oculta) rechaza promesas que crea React y no
    // atiende: solo es una animación que no se hizo, no un error de la página. Únicamente ese caso se silencia.
    const abortada = (r: unknown) => { const x = r as { message?: unknown } | null; return !!x && typeof x.message === "string" && /^Transition was (aborted|skipped)/.test(x.message); };
    const alRechazo = (e: PromiseRejectionEvent) => { if (abortada(e.reason)) e.preventDefault(); };
    // React también la informa con reportError (evento «error» de window).
    const alError = (e: ErrorEvent) => { if (abortada(e.error)) { e.preventDefault(); e.stopImmediatePropagation(); } };
    document.addEventListener("click", alTocar, { capture: true });
    window.addEventListener("pageshow", alMostrar);
    window.addEventListener("unhandledrejection", alRechazo);
    window.addEventListener("error", alError, true);
    // Navegación entre documentos (@view-transition): si el destino no la acepta (una impresión, una descarga), el
    // navegador la salta y rechaza las promesas de la transición de esta página; se atienden aquí.
    const alSalir = (e: Event) => {
      const vt = (e as Event & { viewTransition?: { ready?: Promise<unknown>; finished?: Promise<unknown>; updateCallbackDone?: Promise<unknown> } | null }).viewTransition;
      if (!vt) return;
      for (const p of [vt.ready, vt.finished, vt.updateCallbackDone]) p?.catch(() => {});
    };
    window.addEventListener("pageswap", alSalir);
    return () => {
      window.removeEventListener("pageswap", alSalir);
      document.removeEventListener("click", alTocar, { capture: true });
      window.removeEventListener("pageshow", alMostrar);
      window.removeEventListener("unhandledrejection", alRechazo);
      window.removeEventListener("error", alError, true);
    };
  }, []);

  useEffect(() => entregarToquesDuranteTransicion(), []);

  // Ya en la pantalla nueva: las marcas se quitan cuando terminó la animación.
  useEffect(() => {
    try { sessionStorage.removeItem(CLAVE_VT_SESION); } catch {}
    const t = window.setTimeout(limpiarTransicion, 700);
    return () => window.clearTimeout(t);
  }, [ruta]);

  return (
    <ViewTransition default="none" update={{ [TIPO_NAVEGAR]: "ccr-pulso", default: "none" }}>
      <span aria-hidden="true" data-ccr-vt-ruta={ruta} className="ccr-vt-pulso" />
    </ViewTransition>
  );
}
