"use client";

import { useEffect, useLayoutEffect, type RefObject } from "react";

const ACTIVA = '[aria-selected="true"], [data-active="true"], [aria-pressed="true"], [aria-current]:not([aria-current="false"])';
// Lo que tiene que quedar libre a cada lado de la activa: ahí va el desvanecido y asoma su vecina.
const MARGEN = 44;

function traer(carril: HTMLElement, activa: HTMLElement, behavior: ScrollBehavior) {
  // Todo cabe (o en computadora la fila es una columna): no hay nada que mover.
  if (carril.scrollWidth <= carril.clientWidth + 1) return;
  const a = activa.getBoundingClientRect();
  const c = carril.getBoundingClientRect();
  if (!a.width || (a.left >= c.left + MARGEN && a.right <= c.right - MARGEN)) return;
  // Solo se mueve la fila, nunca la página (scrollIntoView movería las dos).
  carril.scrollTo({ left: carril.scrollLeft + (a.left - c.left) - (c.width - a.width) / 2, behavior });
}

/**
 * La opción activa de una fila que se desliza siempre se ve entera, con su vecina asomando.
 *
 * Al abrir la pantalla se coloca antes del primer cuadro, sin animación (nada se mueve al cargar); después, al cambiar
 * de opción, la fila se corre suavemente. Se sigue la opción que ACABA de activarse: en una fila de filtros donde se
 * pueden marcar varios, marcar el cuarto no devuelve la fila al primero.
 *
 * `clave`: cambia cuando la fila aparece o se reemplaza después de montar.
 */
export function useActivaALaVista(ref: RefObject<HTMLElement | null>, clave?: unknown) {
  useLayoutEffect(() => {
    const carril = ref.current;
    const activa = carril?.querySelector<HTMLElement>(ACTIVA);
    if (carril && activa) traer(carril, activa, "instant");
  }, [ref, clave]);

  useEffect(() => {
    const carril = ref.current;
    if (!carril) return;
    const observador = new MutationObserver((cambios) => {
      const activa = cambios.map((c) => c.target as HTMLElement).filter((el) => el.matches(ACTIVA)).pop();
      if (activa) traer(carril, activa, "smooth");
    });
    observador.observe(carril, { attributes: true, subtree: true, attributeFilter: ["aria-selected", "data-active", "aria-pressed", "aria-current"] });
    return () => observador.disconnect();
  }, [ref, clave]);
}
