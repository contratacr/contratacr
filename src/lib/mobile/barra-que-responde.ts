import { reportClientError } from "@/lib/report-client-error";

/**
 * The top bar always answers (owner 2026-12-23: now and then the ☰, the bell and the logo stop answering on the iPhone,
 * once in Mi panel). It could not be reproduced in WebKit, so this does two things on touch screens:
 *
 *  1. A short tap that lands on a control of the top bar and produces no click at all is repeated on that control.
 *  2. The reason is reported (/api/client-error): what was over it, whether the page was locked, how far the iPhone had
 *     shifted the visible area.
 *
 * Something really drawn over the bar (a window, a sheet, the menu) keeps its taps: nothing is repeated through it.
 */
const BARRA = "header.ccr-app-header, .ccr-cabecera-pegada";
const TOQUE_MAX_MS = 600;
const MOVIMIENTO_MAX = 10;
const ESPERA_DEL_CLIC_MS = 450;
const AVISOS_MAX = 3;

function controlEn(x: number, y: number): HTMLElement | null {
  for (const barra of document.querySelectorAll<HTMLElement>(BARRA)) {
    if (!barra.getClientRects().length || barra.closest("[inert], [aria-hidden='true']")) continue;
    for (const el of barra.querySelectorAll<HTMLElement>("a[href], button")) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      if (el.matches(":disabled, [aria-disabled='true']") || getComputedStyle(el).visibility === "hidden") continue;
      return el;
    }
  }
  return null;
}

const nombre = (el: Element | null) => (el ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}.${String(el.getAttribute("class") ?? "").split(/\s+/).slice(0, 4).join(".")}` : "nothing");

function reparar() {
  // The iPhone can leave the visible area shifted after the keyboard goes away: what is drawn and what is touched differ.
  if ((window.visualViewport?.offsetTop ?? 0) > 0 && !document.activeElement?.matches("input, textarea, [contenteditable='true']")) window.scrollTo(window.scrollX, window.scrollY);
}

export function vigilarLaBarra(): () => void {
  let inicio: { x: number; y: number; t: number; control: HTMLElement; tocado: Element | null } | null = null;
  let espera = 0;
  let avisos = 0;
  const bajar = (e: PointerEvent) => {
    inicio = null;
    if (e.pointerType !== "touch" || !e.isPrimary) return;
    const control = controlEn(e.clientX, e.clientY);
    if (control) inicio = { x: e.clientX, y: e.clientY, t: performance.now(), control, tocado: e.target as Element | null };
  };
  const cancelar = () => { inicio = null; };
  const subir = (e: PointerEvent) => {
    const toque = inicio;
    inicio = null;
    if (!toque || performance.now() - toque.t > TOQUE_MAX_MS || Math.hypot(e.clientX - toque.x, e.clientY - toque.y) > MOVIMIENTO_MAX) return;
    const antes = window.location.href;
    window.clearTimeout(espera);
    espera = window.setTimeout(() => {
      if (!toque.control.isConnected || window.location.href !== antes) return;
      const encima = document.elementFromPoint(toque.x, toque.y);
      const libre = !!encima && (encima === toque.control || toque.control.contains(encima));
      if (avisos < AVISOS_MAX) {
        avisos += 1;
        const v = window.visualViewport;
        reportClientError("window", new Error(`Top bar tap lost: ${toque.control.getAttribute("aria-label") ?? "control"}; touched ${nombre(toque.tocado)}; over it ${libre ? "the control" : nombre(encima)}; body ${document.body.style.position || "free"}/${getComputedStyle(document.body).pointerEvents}; viewport ${Math.round(v?.offsetTop ?? 0)}/${Math.round(v?.height ?? 0)}/${window.innerHeight}`));
      }
      reparar();
      if (libre) toque.control.click();
    }, ESPERA_DEL_CLIC_MS);
  };
  const clic = () => { window.clearTimeout(espera); };
  window.addEventListener("pointerdown", bajar, { capture: true, passive: true });
  window.addEventListener("pointerup", subir, { capture: true, passive: true });
  window.addEventListener("pointercancel", cancelar, { capture: true, passive: true });
  window.addEventListener("click", clic, true);
  return () => {
    window.clearTimeout(espera);
    window.removeEventListener("pointerdown", bajar, { capture: true });
    window.removeEventListener("pointerup", subir, { capture: true });
    window.removeEventListener("pointercancel", cancelar, { capture: true });
    window.removeEventListener("click", clic, true);
  };
}
