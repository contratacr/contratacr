"use client";

import { useEffect } from "react";

/**
 * Las dos marcas que encienden las sombras del borde, en TODAS las pantallas.
 *
 * - `data-ccr-desplazado`: hay contenido pasando por debajo de la cabecera.
 * - `data-ccr-al-final`: no queda nada debajo de la franja del pie.
 * - `data-ccr-cabecera-sombra` (B10, reglas de diseño 2026-12-16): se bajó más de 8 px. Enciende la capa de sombra de
 *   `.ccr-cabecera-pegada` (un `::after` que solo cambia de opacidad, globals.css). Mismos oyentes pasivos de siempre.
 *
 * Vivían dentro de `useBarraAccionFija`, que solo corre en las pantallas que
 * montan una franja de acciones al pie. Resultado: en la mayoría del app la
 * cabecera pegada NUNCA levantaba sombra al desplazar, por mucho que llevara la
 * clase. Isaac lo reportó como «hay muchas secciones en las que el navbar al
 * scrollear no tiene sombras», y tenía razón: no era que faltara la regla, es
 * que faltaba quien la encendiera.
 *
 * Va montado en el layout, así que no depende de qué tenga cada pantalla.
 * Las reglas de CSS viven en `src/app/layout.tsx` (`data-ccr-sombras`).
 */
const UMBRAL_SOMBRA = 8;

export function SombrasAlDesplazar() {
  useEffect(() => {
    // HAY PANTALLAS QUE NO DESPLAZAN LA VENTANA. En /buscar el resultado se
    // mueve DENTRO de un contenedor, así que mirando solo `scrollingElement` la
    // cabecera nunca se enteraba. Se cuenta también cualquier contenedor grande
    // que se haya desplazado: lo que importa es si hay algo pasando por debajo,
    // no quién lleva la barra de desplazamiento.
    const CONTENEDOR_GRANDE = 300;
    // El contenedor, no su número: el valor se lee en vivo y vuelve a 0 si el contenedor ya no está (otra pantalla, una
    // hoja cerrada). Con el número guardado, la sombra de la cabecera quedaba encendida al cambiar de pantalla.
    let contenedor: HTMLElement | null = null;
    const mirar = () => {
      const doc = document.scrollingElement ?? document.documentElement;
      const interno = contenedor?.isConnected ? contenedor.scrollTop : 0;
      const alFinal = doc.scrollTop + doc.clientHeight >= doc.scrollHeight - 2;
      document.body.toggleAttribute("data-ccr-al-final", alFinal);
      document.body.toggleAttribute("data-ccr-desplazado", doc.scrollTop > 1 || interno > 1);
      document.body.toggleAttribute("data-ccr-cabecera-sombra", doc.scrollTop > UMBRAL_SOMBRA || interno > UMBRAL_SOMBRA);
    };
    const alDesplazarDentro = (evento: Event) => {
      const nodo = evento.target;
      if (!(nodo instanceof HTMLElement) || nodo.clientHeight < CONTENEDOR_GRANDE) return;
      contenedor = nodo;
      mirar();
    };
    // En captura: los eventos de desplazamiento de un elemento no burbujean.
    document.addEventListener("scroll", alDesplazarDentro, { capture: true, passive: true });
    mirar();
    // El alto de la página cambia solo —una lista que llega, una sección que se
    // abre—, así que no basta con escuchar el desplazamiento.
    const observador = new ResizeObserver(mirar);
    observador.observe(document.documentElement);
    if (document.body) observador.observe(document.body);
    window.addEventListener("scroll", mirar, { passive: true });
    window.addEventListener("resize", mirar);
    return () => {
      observador.disconnect();
      window.removeEventListener("scroll", mirar);
      window.removeEventListener("resize", mirar);
      document.removeEventListener("scroll", alDesplazarDentro, { capture: true });
      document.body.removeAttribute("data-ccr-al-final");
      document.body.removeAttribute("data-ccr-desplazado");
      document.body.removeAttribute("data-ccr-cabecera-sombra");
    };
  }, []);
  return null;
}
