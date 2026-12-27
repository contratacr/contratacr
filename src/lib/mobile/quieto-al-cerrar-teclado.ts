/**
 * THE KEYBOARD GOES DOWN AND THE SCREEN STAYS STILL (owner 2026-12-27: «el robot y en qué le ayudo parpadean»). To show the field, iOS has the
 * whole page moved up; when the keyboard closes it brings the page back in a quarter of a second, but ours already has its final
 * size from the first frame: the bar at the top and the greeting jumped off the screen and slid back in. What must not travel
 * with the page goes from where it was to where it ends, on the same curve as the keyboard.
 *  - `data-quieto`: this element. `data-quietos-hijos`: the children of a list that fits whole (a longer one follows its last message).
 */
const CUALES = ".ccr-app-header, .ccr-tope-seguro.sticky.top-0, .ccr-direct-chat-thread-header, [data-quieto]";
const MS = 420;
/** The keyboard of iOS is a spring without rebound. Measured frame by frame (iOS 26, 2026-12-27): 24 rad/s, 16 ms already gone when the page hears of it; error under 1%. */
const W = 24, YA = 0.016;
const resorte = (t: number) => 1 - (1 + W * t) * Math.exp(-W * t);
export function avanceDelTeclado(ms: number): number {
  const de = resorte(YA), a = resorte(MS / 1000 + YA);
  return Math.min(1, Math.max(0, (resorte(ms / 1000 + YA) - de) / (a - de)));
}
const CURVA = `linear(${Array.from({ length: 29 }, (_, i) => avanceDelTeclado((MS * i) / 28).toFixed(4)).join(", ")})`;

export function conLaPantallaQuieta(acomodar: () => void): void {
  // Nothing was moved up (Android, a field near the top): nothing to keep still.
  if ((window.visualViewport?.offsetTop ?? 0) < 24 || window.innerWidth > 1023) { acomodar(); return; }
  const listas = [...document.querySelectorAll<HTMLElement>("[data-quietos-hijos]")];
  const todos = [...new Set([...document.querySelectorAll<HTMLElement>(CUALES), ...listas.flatMap((l) => [...l.children] as HTMLElement[])])].filter((x) => x.getClientRects().length > 0);
  const antes = todos.map((x) => x.getBoundingClientRect().top);
  acomodar();
  const largas = listas.filter((l) => l.scrollHeight > l.clientHeight + 1);
  const pasos = todos.map((x, i) => ({ x, d: antes[i] - x.getBoundingClientRect().top }));
  for (const { x, d } of pasos) {
    if (Math.abs(d) < 1 || largas.includes(x.parentElement as HTMLElement) || typeof x.animate !== "function") continue;
    // The block that holds the greeting stays put: what moves is the greeting itself.
    if (!x.matches("[data-quieto]") && x.querySelector("[data-quieto]")) continue;
    const cuadros = [{ transform: `translate3d(0, ${d}px, 0)` }, { transform: "none" }];
    try { x.animate(cuadros, { duration: MS, easing: CURVA }); } catch { x.animate(cuadros, { duration: MS, easing: "cubic-bezier(0.2, 0.75, 0.25, 1)" }); }
  }
}
