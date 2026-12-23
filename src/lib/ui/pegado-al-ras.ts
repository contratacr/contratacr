"use client";
import { useLayoutEffect, type RefObject } from "react";

/** Lo que de verdad se desplaza alrededor de `el`: en la app con la barra de abajo es `main`; en la web, la ventana (null). */
export function contenedorQueSeDesplaza(el: Element | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  }
  return null;
}

/**
 * Una barra `sticky` (pestañas del perfil) a ras de la barra de arriba, también en la app (2026-12-21).
 * En la app, con la barra de abajo visible, el que se desplaza es `main` (fijo bajo la cabecera, globals.css) y no la
 * ventana. Un `sticky` se pega al borde de su contenedor MENOS su relleno: con el `pt-4` de `main` quedaba una franja de
 * 16 px entre la cabecera y las pestañas por donde se veía pasar el contenido. Si el contenedor que se desplaza es un
 * elemento, `top` pasa a ser menos su relleno de arriba; si es la ventana, manda la clase (top-16 en la web, la altura
 * de la cabecera de la app en la app). Se recalcula cuando cambian las clases del <body> (barra de abajo que aparece o
 * se va) y al cambiar el tamaño.
 */
export function usePegadoAlRas(ref: RefObject<HTMLElement | null>, activo = true) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !activo) return;
    const ajustar = () => {
      el.style.removeProperty("top");
      const caja = contenedorQueSeDesplaza(el);
      if (caja) el.style.top = `${-(parseFloat(getComputedStyle(caja).paddingTop) || 0)}px`;
    };
    ajustar();
    const mo = new MutationObserver(ajustar);
    mo.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("resize", ajustar);
    return () => { mo.disconnect(); window.removeEventListener("resize", ajustar); el.style.removeProperty("top"); };
  }, [ref, activo]);
}
