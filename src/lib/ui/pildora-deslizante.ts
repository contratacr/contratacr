"use client";
import { useLayoutEffect, useRef, type RefObject } from "react";

/**
 * Pestañas y controles segmentados con la marca que se desliza (movimiento fase 2, 2026-12-16).
 *
 * La marca de la opción activa se pinta con el HTML del servidor (`.ccr-pildora` + `::before` en globals.css): la
 * primera pantalla sale completa, sin medir nada ni moverse. Al cambiar de opción, la marca de la nueva arranca en el
 * sitio y el tamaño de la anterior y llega a la suya en 180 ms (FLIP con la Web Animations API). El desplazamiento es en
 * x y en y, porque las pestañas se envuelven en varias filas. Con movimiento reducido o sin soporte, cambia sin más.
 *
 * `parte`: la marca es un hijo de la pestaña (`.ccr-pestana`, p. ej. el subrayado de SpyTabs) en vez de su `::before`.
 */
const ACTIVA = ':is(.ccr-pildora,.ccr-pestana):is([aria-pressed="true"],[aria-selected="true"],[aria-current]:not([aria-current="false"]))';

export function usePildoraDeslizante(contenedor: RefObject<HTMLElement | null>, clave: unknown, parte?: string) {
  const anterior = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const caja = contenedor.current;
    const activa = caja?.querySelector<HTMLElement>(ACTIVA) ?? null;
    const previa = anterior.current;
    anterior.current = activa;
    if (!caja || !activa || !previa || previa === activa || !previa.isConnected || !caja.contains(previa)) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const destino = parte ? activa.querySelector<HTMLElement>(parte) : activa;
    const origen = parte ? previa.querySelector<HTMLElement>(parte) : previa;
    if (!destino || !origen || typeof destino.animate !== "function") return;
    const a = origen.getBoundingClientRect(), b = destino.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const dx = a.left - b.left, dy = a.top - b.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(a.width - b.width) < 1) return;
    try {
      destino.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)`, width: `${a.width}px`, height: `${a.height}px` },
          { transform: "translate(0px, 0px)", width: `${b.width}px`, height: `${b.height}px` },
        ],
        { duration: 180, easing: "cubic-bezier(0.22, 1, 0.36, 1)", ...(parte ? {} : { pseudoElement: "::before" }) },
      );
    } catch {}
  }, [contenedor, clave, parte]);
}
