/**
 * Movimiento de formularios (2026-12-16, docs/diseno/reglas.md). Web Animations sin relleno: si no corre, todo queda
 * en su sitio. Con «reducir movimiento» no se mueve nada.
 */
const CURVA = "cubic-bezier(.23,1,.32,1)";

function reducido() {
  return typeof window === "undefined" || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** C14: el paso nuevo entra de lado (24 px + opacidad). `sentido` 1 = adelante (desde la derecha), −1 = atrás. */
export function deslizarPaso(el: HTMLElement | null, sentido: 1 | -1) {
  if (!el || reducido() || typeof el.animate !== "function") return;
  el.animate(
    [{ transform: `translateX(${24 * sentido}px)`, opacity: 0 }, { transform: "none", opacity: 1 }],
    { duration: 240, easing: CURVA },
  );
}

/** C15: un campo inválido se sacude ±4 px en 300 ms. Sin destello de color: el error lo dice el texto del campo. */
export function sacudirCampo(el: HTMLElement | null) {
  if (!el || reducido() || typeof el.animate !== "function") return;
  el.animate(
    [
      { transform: "translateX(0)" },
      { transform: "translateX(-4px)" },
      { transform: "translateX(4px)" },
      { transform: "translateX(-4px)" },
      { transform: "translateX(4px)" },
      { transform: "translateX(0)" },
    ],
    { duration: 300, easing: CURVA },
  );
}
