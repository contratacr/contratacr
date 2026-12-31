/**
 * A full page load asked for by a tap, which the next tap can still change (owner 2026-12-31: «se traba mi panel y todo click
 * haga el intento de clickear en mi negocio»). The screen that is left stays on sight, and answers, while the other one loads;
 * without this, whatever was tapped meanwhile opened and then jumped to that page anyway. Here the last tap wins: a tap on any
 * other button or link cancels the trip.
 */
export function viajarSalvoOtroToque(href: string): void {
  const quitar = () => {
    document.removeEventListener("click", alTocar, true);
    window.removeEventListener("pagehide", quitar);
  };
  const alTocar = (e: MouseEvent) => {
    if (!(e.target as Element | null)?.closest?.("a[href], button")) return;
    quitar();
    window.stop();
  };
  window.location.assign(href);
  // Not the tap that is asking for it.
  window.setTimeout(() => document.addEventListener("click", alTocar, true), 0);
  window.addEventListener("pagehide", quitar);
}
