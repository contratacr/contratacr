import { flushSync } from "react-dom";

/**
 * Transiciones entre pantallas (movimiento fase 2, 2026-12-16). API nativa View Transitions, sin dependencias.
 *
 * - Navegación de Next (Link): `TIPOS_NAVEGAR` viaja con el enlace (src/i18n/navigation.ts, PlaceLink) y
 *   TransicionDePagina hace que React arranque la transición al confirmar la nueva pantalla: fundido de ~200 ms.
 * - Cambio de pantalla hecho con estado (filas de Mi panel y de «Administrar mi negocio»): `conTransicion`.
 * - Carga completa (principal ↔ Pro, enlaces <a> simples): `@view-transition { navigation: auto }` en globals.css.
 *
 * Un elemento que «se transforma» en otro (la foto de una tarjeta en la portada del perfil, la fila en la cabecera de
 * su pantalla) lleva nombre SOLO él: se lo pone `marcarOrigen` al tocarlo, y el destino lo recibe por CSS mientras
 * <html data-ccr-vt="…"> está puesto y el origen ya no existe (así nunca hay dos con el mismo nombre).
 */
export { TIPO_NAVEGAR, TIPOS_NAVEGAR, CLAVE_VT_SESION } from "./tipos-de-transicion";
const ORIGEN = "data-ccr-vt-origen";

type DocumentoConVT = Document & { startViewTransition?: (update: () => void) => { finished: Promise<void>; ready?: Promise<void> } };

export function movimientoReducido(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function admiteTransiciones(): boolean {
  return typeof document !== "undefined" && typeof (document as DocumentoConVT).startViewTransition === "function" && !movimientoReducido();
}

let temporizador = 0;

/** Quita toda marca de transición (nombre del origen y el atributo de <html>). */
export function limpiarTransicion() {
  if (typeof document === "undefined") return;
  window.clearTimeout(temporizador);
  document.documentElement.removeAttribute("data-ccr-vt");
  for (const el of document.querySelectorAll<HTMLElement>(`[${ORIGEN}]`)) {
    el.style.viewTransitionName = "";
    el.removeAttribute(ORIGEN);
  }
}

/** El elemento tocado pasa a ser el origen de `clave` («foto», «avatar», «fila»). Se borra solo a los `ms`. */
export function marcarOrigen(el: HTMLElement, clave: string, ms = 4000) {
  limpiarTransicion();
  el.setAttribute(ORIGEN, "");
  el.style.viewTransitionName = `ccr-${clave}`;
  document.documentElement.setAttribute("data-ccr-vt", clave);
  temporizador = window.setTimeout(limpiarTransicion, ms);
}

/**
 * Cambio de pantalla dentro del mismo documento, hecho con estado (no con el router). Sin soporte o con movimiento
 * reducido, `actualizar` corre tal cual. El origen pierde su nombre ANTES de pintar la pantalla nueva: en computadora la
 * fila del menú lateral sigue ahí y, con nombre, chocaría con la cabecera.
 */
export function conTransicion(clave: string, origen: HTMLElement | null, actualizar: () => void) {
  if (!admiteTransiciones() || document.visibilityState !== "visible") { actualizar(); return; }
  if (origen) marcarOrigen(origen, clave);
  try {
    const transicion = (document as DocumentoConVT).startViewTransition!(() => {
      if (origen) { origen.style.viewTransitionName = ""; origen.removeAttribute(ORIGEN); }
      flushSync(actualizar);
    });
    // An aborted or skipped transition rejects its promises: handle them, or the page reports an unhandled rejection.
    transicion.finished.then(limpiarTransicion, limpiarTransicion);
    transicion.ready?.catch(() => {});
  } catch {
    limpiarTransicion();
    actualizar();
  }
}
