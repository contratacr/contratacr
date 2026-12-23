/**
 * Arrows of the rows that slide. A tap during the slide counts from where the row is GOING, not from where it is halfway:
 * measured halfway, quick taps asked for the same place again and again and the row looked stuck (2026-12-22).
 */
const enCurso = new WeakMap<HTMLElement, { left: number; soltar: () => void }>();

/** Where the row is, or where it is going. */
export const posicionDeCarril = (fila: HTMLElement): number => enCurso.get(fila)?.left ?? fila.scrollLeft;

export function moverCarril(fila: HTMLElement, destino: number): void {
  const left = Math.min(fila.scrollWidth - fila.clientWidth, Math.max(0, destino));
  enCurso.get(fila)?.soltar();
  let reloj = 0;
  const soltar = () => {
    window.clearTimeout(reloj);
    fila.removeEventListener("scroll", espera);
    for (const gesto of ["pointerdown", "wheel", "touchstart"] as const) fila.removeEventListener(gesto, soltar);
    enCurso.delete(fila);
  };
  // Safari has no scrollend before 26: the row has arrived when it stops moving.
  const espera = () => { window.clearTimeout(reloj); reloj = window.setTimeout(soltar, 180); };
  fila.addEventListener("scroll", espera, { passive: true });
  // The hand on the row takes over.
  for (const gesto of ["pointerdown", "wheel", "touchstart"] as const) fila.addEventListener(gesto, soltar, { passive: true });
  enCurso.set(fila, { left, soltar });
  espera();
  fila.scrollTo({ left, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
