/**
 * A TAP DURING A SCREEN CHANGE IS NOT LOST (owner 2026-12-27: «no reaccionó a la primera, tengo que volverlo a cliquear»). While a
 * view transition runs, the browser shows pictures of the page and every tap lands on <html>: the button under the finger never
 * hears of it. Here the tap ends the animation at once and reaches what is under the finger. Only taps that begin on <html> with a
 * transition running are handled; anything else goes the browser's own way.
 */
type Transicion = { finished: Promise<unknown>; skipTransition?: () => void };
type Iniciar = (...a: unknown[]) => Transicion;
const MOVIDO_PX = 10, LARGO_MS = 700, ESPERA_MS = 250;

export function entregarToquesDuranteTransicion(): () => void {
  const doc = document as unknown as { startViewTransition?: Iniciar }, raiz = document.documentElement;
  let activa: Transicion | null = null;
  const seguir = (t: Transicion | null | undefined) => {
    if (!t?.finished) return;
    activa = t;
    const fin = () => { if (activa === t) activa = null; };
    t.finished.then(fin, fin);
  };
  const real = doc.startViewTransition;
  const propia = real && function (...a: unknown[]) { const t = real.apply(document, a); seguir(t); return t; };
  if (propia) doc.startViewTransition = propia;
  // A page that arrives with a full load was already animating before this ran: the script of the root layout kept it.
  seguir((window as unknown as { __ccrVT?: Transicion | null }).__ccrVT);

  let toque: { x: number; y: number; t: number } | null = null;
  const alTocar = (e: TouchEvent) => {
    toque = null;
    if (!activa || e.target !== raiz || e.touches.length !== 1) return;
    toque = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now() };
    // The answer starts with the finger down: by the time it lifts, the buttons are back.
    try { activa.skipTransition?.(); } catch { /* it had just ended */ }
  };
  const alSoltar = (e: TouchEvent) => {
    const de = toque, a = e.changedTouches[0];
    toque = null;
    if (!de || !a || !e.cancelable || Math.hypot(a.clientX - de.x, a.clientY - de.y) > MOVIDO_PX || performance.now() - de.t > LARGO_MS) return;
    // The browser's own click would go to <html>, or arrive twice.
    e.preventDefault();
    const desde = performance.now();
    const entregar = () => {
      const el = document.elementFromPoint(a.clientX, a.clientY);
      if ((!el || el === raiz) && performance.now() - desde < ESPERA_MS) { requestAnimationFrame(entregar); return; }
      if (!el || el === raiz) return;
      el.closest<HTMLElement>("input:not([type=checkbox]):not([type=radio]), textarea, select")?.focus({ preventScroll: true });
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, clientX: a.clientX, clientY: a.clientY }));
    };
    entregar();
  };
  document.addEventListener("touchstart", alTocar, { passive: true, capture: true });
  document.addEventListener("touchend", alSoltar, { passive: false, capture: true });
  return () => {
    if (doc.startViewTransition === propia && real) doc.startViewTransition = real;
    document.removeEventListener("touchstart", alTocar, { capture: true });
    document.removeEventListener("touchend", alSoltar, { capture: true });
  };
}
