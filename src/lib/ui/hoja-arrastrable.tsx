"use client";
import { useCallback, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";

/**
 * Hojas que suben desde abajo, a la manera de iOS (movimiento fase 2, 2026-12-16): suben en 400 ms con la curva
 * cubic-bezier(.32,.72,0,1) (globals.css, `.ccr-hoja` y `.ccr-sheet-panel`), llevan un agarre arriba y se cierran
 * arrastrándolas hacia abajo. Solo cambia el movimiento: cerrar sigue pasando por el mismo `onClose` de cada hoja, y el
 * foco, Esc y el fondo siguen igual.
 *
 * El arrastre empieza solo en la franja de arriba (`zona` px: agarre y cabecera), nunca en el cuerpo que se desplaza, y
 * nunca sobre un botón o un campo. Al soltar, la hoja vuelve a su sitio sin dejar `transform` en línea: un ancestro
 * transformado encerraría los `position: fixed` de adentro (listas desplegables, calendarios).
 */
const CURVA = "cubic-bezier(.32,.72,0,1)";
const INTERACTIVO = "button, a, input, select, textarea, label, summary, [role='button'], [role='tab'], [contenteditable='true']";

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
  return useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !e.isPrimary || !window.matchMedia(media).matches) return;
    const hoja = e.currentTarget;
    const objetivo = e.target as Element;
    if (objetivo.closest(INTERACTIVO) && !objetivo.closest("[data-ccr-agarre]")) return;
    const caja = hoja.getBoundingClientRect();
    if (e.clientY - caja.top > zona) return;
    const inicioY = e.clientY;
    let ultimoY = e.clientY, ultimoT = performance.now(), velocidad = 0, dy = 0, movio = false;
    const id = e.pointerId;
    try { hoja.setPointerCapture(id); } catch {}
    const mover = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      dy = Math.max(0, ev.clientY - inicioY);
      if (!movio && dy < 4) return;
      movio = true;
      const ahora = performance.now();
      velocidad = (ev.clientY - ultimoY) / Math.max(1, ahora - ultimoT);
      ultimoY = ev.clientY; ultimoT = ahora;
      hoja.style.transition = "none";
      hoja.style.transform = `translateY(${dy}px)`;
    };
    const soltar = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      hoja.removeEventListener("pointermove", mover);
      hoja.removeEventListener("pointerup", soltar);
      hoja.removeEventListener("pointercancel", soltar);
      try { hoja.releasePointerCapture(id); } catch {}
      if (!movio) return;
      const devolver = () => {
        hoja.style.transition = `transform 300ms ${CURVA}`;
        hoja.style.transform = "";
        window.setTimeout(() => { hoja.style.transition = ""; }, 320);
      };
      if (ev.type === "pointerup" && (dy > caja.height * 0.25 || (velocidad > 0.5 && dy > 24))) {
        hoja.setAttribute("data-hoja-arrastrada", "");
        hoja.style.transition = `transform 220ms ${CURVA}`;
        hoja.style.transform = "translateY(100%)";
        window.setTimeout(() => {
          cerrarRef.current();
          // Si la hoja no se cerró (tenía cambios sin guardar, estaba ocupada), vuelve a su sitio.
          window.setTimeout(() => { if (hoja.isConnected) { hoja.removeAttribute("data-hoja-arrastrada"); devolver(); } }, 600);
        }, 220);
      } else devolver();
    };
    hoja.addEventListener("pointermove", mover);
    hoja.addEventListener("pointerup", soltar);
    hoja.addEventListener("pointercancel", soltar);
  }, [media, zona]);
}

/** El agarre: una barrita gris centrada arriba de la hoja, sobre una franja angosta que no tapa la X ni la flecha. Solo
 *  se ve donde la hoja sube desde abajo (la clase de cada hoja la esconde en pantalla grande). */
export function AgarreDeHoja({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" data-ccr-agarre="" className={`ccr-agarre ${className}`} />;
}
