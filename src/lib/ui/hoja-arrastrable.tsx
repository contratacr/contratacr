"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";

/**
 * Hojas que suben desde abajo, a la manera de iOS (movimiento fase 2, 2026-12-16): suben con la curva de la casa
 * `ease-ccr` = cubic-bezier(.23,1,.32,1) (globals.css, `.ccr-hoja` y `.ccr-sheet-panel`), llevan un agarre arriba y se
 * cierran arrastrándolas hacia abajo. Solo cambia el movimiento: cerrar sigue pasando por el mismo `onClose` de cada
 * hoja, y el foco, Esc y el fondo siguen igual.
 *
 * Reglas del gesto (docs/diseno/reglas.md §11):
 * - El arrastre empieza solo en la franja de arriba (`zona` px: agarre y cabecera), nunca en el cuerpo que se desplaza,
 *   y nunca sobre un botón o un campo.
 * - Captura del puntero: el dedo sigue mandando aunque salga de la hoja.
 * - Se cierra si se lanzó (velocidad media > 0.11 px/ms, como Vaul) o si bajó más de un cuarto de su alto.
 * - Hacia arriba hay resistencia: se mueve poco y cada vez menos (nunca queda «pegada» de golpe).
 * - `touch-action`: mientras dura el gesto se cancela el desplazamiento nativo con un `touchmove` no pasivo, así el
 *   navegador no lo convierte en scroll ni dispara `pointercancel` a mitad del gesto.
 * - `pointercancel` / `lostpointercapture`: la hoja vuelve a su sitio y se quitan todos los oyentes.
 * - `will-change` solo mientras se arrastra. Al soltar no queda `transform` en línea: un ancestro transformado
 *   encerraría los `position: fixed` de adentro (listas desplegables, calendarios).
 * - Tiempos asimétricos: salir 220 ms (rápido), volver a su sitio 300 ms.
 */
const CURVA = "cubic-bezier(.23,1,.32,1)";
const INTERACTIVO = "button, a, input, select, textarea, label, summary, [role='button'], [role='tab'], [contenteditable='true']";
/** Velocidad mínima (px/ms, promedio del gesto) para cerrar con un lanzamiento corto. */
export const VELOCIDAD_PARA_CERRAR = 0.11;
/** Resistencia hacia arriba: con 100 px de dedo la hoja sube ~13 px; nunca más de 24. */
const resistencia = (d: number) => -Math.min(24, 8 * Math.log1p(d / 12));

export function useArrastrarParaCerrar({ cerrar, media, zona = 76 }: {
  /** El cierre de siempre de la hoja (la X, el fondo). */
  cerrar: () => void;
  /** Solo donde la hoja sube desde abajo, p. ej. "(max-width: 639px)". */
  media: string;
  /** Alto de la franja de arriba donde se puede agarrar. */
  zona?: number;
}) {
  const cerrarRef = useRef(cerrar);
  useLayoutEffect(() => { cerrarRef.current = cerrar; }, [cerrar]);
  const tiempos = useRef<number[]>([]);
  useEffect(() => () => { tiempos.current.forEach((t) => window.clearTimeout(t)); tiempos.current = []; }, []);
  return useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !e.isPrimary || !window.matchMedia(media).matches) return;
    const hoja = e.currentTarget;
    const objetivo = e.target as Element;
    if (objetivo.closest(INTERACTIVO) && !objetivo.closest("[data-ccr-agarre]")) return;
    const caja = hoja.getBoundingClientRect();
    // En la app del iPhone la hoja empieza debajo de la hora (borde de arriba): la franja se cuenta desde ahí.
    if (e.clientY - caja.top - hoja.clientTop > zona) return;
    // Un gesto nuevo cancela lo que quedara pendiente del anterior.
    tiempos.current.forEach((t) => window.clearTimeout(t)); tiempos.current = [];
    const despues = (fn: () => void, ms: number) => { tiempos.current.push(window.setTimeout(fn, ms)); };
    const inicioX = e.clientX, inicioY = e.clientY;
    let inicioT = 0, dy = 0, movio = false, termino = false;
    const id = e.pointerId;
    try { hoja.setPointerCapture(id); } catch {}
    const mover = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      const crudo = ev.clientY - inicioY;
      if (!movio && Math.abs(crudo) < 4) return;
      if (!movio) {
        movio = true;
        inicioT = performance.now();
        hoja.style.willChange = "transform";
        hoja.style.userSelect = "none";
        hoja.style.transition = "none";
      }
      dy = crudo;
      hoja.style.transform = `translateY(${crudo >= 0 ? crudo : resistencia(-crudo)}px)`;
    };
    // Sin esto Safari toma el gesto como desplazamiento y manda pointercancel a mitad del arrastre.
    const tactil = (ev: TouchEvent) => {
      const t = ev.touches[0];
      if (ev.cancelable && t && Math.abs(t.clientY - inicioY) >= Math.abs(t.clientX - inicioX)) ev.preventDefault();
    };
    const quitar = () => {
      hoja.removeEventListener("pointermove", mover);
      hoja.removeEventListener("pointerup", soltar);
      hoja.removeEventListener("pointercancel", soltar);
      hoja.removeEventListener("lostpointercapture", soltar);
      hoja.removeEventListener("touchmove", tactil);
      try { if (hoja.hasPointerCapture(id)) hoja.releasePointerCapture(id); } catch {}
      hoja.style.willChange = "";
      hoja.style.userSelect = "";
    };
    const devolver = () => {
      hoja.style.transition = `transform 300ms ${CURVA}`;
      hoja.style.transform = "";
      despues(() => { hoja.style.transition = ""; }, 320);
    };
    function soltar(ev: PointerEvent) {
      if (ev.pointerId !== id || termino) return;
      termino = true;
      quitar();
      if (!movio) return;
      const ms = Math.max(1, performance.now() - inicioT);
      const velocidad = dy / ms;
      const cierra = ev.type === "pointerup" && dy > 0 && (dy > caja.height * 0.25 || (velocidad > VELOCIDAD_PARA_CERRAR && dy > 24));
      if (!cierra) { devolver(); return; }
      hoja.setAttribute("data-hoja-arrastrada", "");
      hoja.style.transition = `transform 220ms ${CURVA}`;
      hoja.style.transform = "translateY(100%)";
      despues(() => {
        cerrarRef.current();
        // Si la hoja no se cerró (tenía cambios sin guardar, estaba ocupada), vuelve a su sitio.
        despues(() => { if (hoja.isConnected) { hoja.removeAttribute("data-hoja-arrastrada"); devolver(); } }, 600);
      }, 220);
    }
    hoja.addEventListener("pointermove", mover);
    hoja.addEventListener("pointerup", soltar);
    hoja.addEventListener("pointercancel", soltar);
    hoja.addEventListener("lostpointercapture", soltar);
    hoja.addEventListener("touchmove", tactil, { passive: false });
  }, [media, zona]);
}

/** El agarre: una barrita gris centrada arriba de la hoja, sobre una franja angosta que no tapa la X ni la flecha. Solo
 *  se ve donde la hoja sube desde abajo (la clase de cada hoja la esconde en pantalla grande). */
export function AgarreDeHoja({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" data-ccr-agarre="" className={`ccr-agarre ${className}`} />;
}
