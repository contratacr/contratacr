/**
 * Small Web Animations helpers for one-off motion that must only run on a CHANGE after the first paint (movimiento
 * 2026-12-16: filter badge, result counter, row stagger, histogram, empty-state icon). Nothing here touches the server
 * markup: the final state is what the server painted, and an animation only plays from a start state back to it.
 * With «reduce motion» (or no WAAPI) nothing plays. `will-change` is never set: WAAPI promotes only while running.
 */
const CURVA_RESPALDO = "cubic-bezier(.22,1,.36,1)";

export function sinMovimiento(): boolean {
  return typeof window === "undefined" || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** The house easing (`--ease-ccr` from globals.css), read once per call so a token change follows. */
export function curvaCcr(): string {
  if (typeof document === "undefined") return CURVA_RESPALDO;
  return getComputedStyle(document.documentElement).getPropertyValue("--ease-ccr").trim() || CURVA_RESPALDO;
}

export function animar(el: Element | null | undefined, cuadros: Keyframe[], opciones: KeyframeAnimationOptions): Animation | null {
  if (!el || sinMovimiento() || typeof (el as HTMLElement).animate !== "function") return null;
  try {
    return (el as HTMLElement).animate(cuadros, { easing: curvaCcr(), ...opciones });
  } catch {
    return null;
  }
}

/**
 * Runs `alVer` once, the first time `el` comes into view, then disconnects. Returns the cleanup.
 */
export function alEntrarEnVista(el: Element, alVer: () => void, margen = "0px 0px -8% 0px"): () => void {
  if (typeof IntersectionObserver === "undefined") return () => {};
  const io = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      io.disconnect();
      alVer();
      return;
    }
  }, { rootMargin: margen });
  io.observe(el);
  return () => io.disconnect();
}

/** True when `el` is (partly) inside the viewport right now. */
export function enPantalla(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
}

/**
 * A search result page remounts on every filter change (its segment is keyed by the query, with loading.tsx in
 * between), so «did this value change?» cannot live in component state. `valorPrevio` remembers the last value of a
 * channel for a few seconds after it was last on screen: it returns the previous value when it differs (a change made
 * in this visit), else undefined (first paint, a fresh load, or a long time since). `recordar` refreshes the moment.
 */
const memoria = new Map<string, { valor: string; en: number }>();
export function valorPrevio(canal: string, valor: string, ms = 5000): string | undefined {
  const m = memoria.get(canal);
  memoria.set(canal, { valor, en: Date.now() });
  return m && m.valor !== valor && Date.now() - m.en < ms ? m.valor : undefined;
}
export function recordar(canal: string, valor: string) {
  memoria.set(canal, { valor, en: Date.now() });
}
