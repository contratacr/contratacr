type BodyScrollLockState = {
  locks: Set<symbol>;
  previousOverflow: string;
  previousPosition: string;
  previousTop: string;
  previousWidth: string;
  scrollY: number;
  /** Dirección (sin consulta) al poner el candado: si cambió al soltarlo, hubo una navegación y no se restaura nada. */
  ruta: string;
  /** Si al soltar el candado hay que devolver la pantalla a donde estaba. */
  restaurar: boolean;
};

declare global {
  // Kept on globalThis so HMR/remounts do not lose the current lock state in dev.
  var __CONTRATACR_BODY_SCROLL_LOCK__: BodyScrollLockState | undefined;
}

function getState(): BodyScrollLockState {
  globalThis.__CONTRATACR_BODY_SCROLL_LOCK__ ??= {
    locks: new Set<symbol>(),
    previousOverflow: "",
    previousPosition: "",
    previousTop: "",
    previousWidth: "",
    scrollY: 0,
    ruta: "",
    restaurar: true,
  };
  // Older HMR instances may still carry the smaller pre-keyboard state shape.
  globalThis.__CONTRATACR_BODY_SCROLL_LOCK__.previousPosition ??= "";
  globalThis.__CONTRATACR_BODY_SCROLL_LOCK__.previousTop ??= "";
  globalThis.__CONTRATACR_BODY_SCROLL_LOCK__.previousWidth ??= "";
  globalThis.__CONTRATACR_BODY_SCROLL_LOCK__.scrollY ??= 0;
  globalThis.__CONTRATACR_BODY_SCROLL_LOCK__.ruta ??= "";
  globalThis.__CONTRATACR_BODY_SCROLL_LOCK__.restaurar ??= true;
  return globalThis.__CONTRATACR_BODY_SCROLL_LOCK__;
}

/**
 * THE FINGER, TOO. A fixed <body> stops the window, but not the other scrollers behind an open window (<main> in the app, a
 * results list), and iPhone hands them the drag that starts on a backdrop, on a header or on a list already at its end. While
 * anything is locked, a drag only moves what can scroll INSIDE the window it started on; any other drag is cancelled.
 */
const RAIZ_DE_VENTANA = '[aria-modal="true"], [role="dialog"], [role="alertdialog"], .app-modal-screen';
let dedo: { id: number; x: number; y: number } | null = null;

/** Whether something between `desde` and the window it belongs to can still scroll towards where the finger goes. */
function algoSeMueve(desde: Element, dy: number): boolean {
  for (let el: Element | null = desde; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    const estilo = getComputedStyle(el);
    // The page itself. A window drawn inside it (not in a portal) must not hand it the drag.
    const esPagina = el.tagName === "MAIN" && !el.closest(RAIZ_DE_VENTANA);
    if (!esPagina && (/auto|scroll/.test(estilo.overflowY) || el.tagName === "TEXTAREA") && el.scrollHeight > el.clientHeight + 1) {
      if (dy > 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
    }
    if (esPagina || estilo.position === "fixed" || el.matches(RAIZ_DE_VENTANA)) return false;
  }
  return false;
}
function alPosarDedo(evento: TouchEvent) {
  const t = evento.touches[0];
  dedo = evento.touches.length === 1 && t ? { id: t.identifier, x: t.clientX, y: t.clientY } : null;
}
function alMoverDedo(evento: TouchEvent) {
  // Two fingers are a zoom (the photo viewers); a scroll that already started can no longer be cancelled.
  if (!dedo || evento.touches.length !== 1 || !evento.cancelable) return;
  const t = evento.touches[0], objetivo = evento.target;
  if (t.identifier !== dedo.id || !(objetivo instanceof Element)) return;
  // A slider is dragged with the browser's own gesture.
  if (objetivo.matches('input[type="range"]')) return;
  // Sideways is never cancelled: it is the iPhone's own back swipe (cancelled, it does nothing) or a row of photos.
  const dx = t.clientX - dedo.x, dy = t.clientY - dedo.y;
  if (Math.abs(dx) > Math.abs(dy)) return;
  if (!algoSeMueve(objetivo, dy)) evento.preventDefault();
}
/** A surface that covers the whole screen and does not fix the page (see frenarFondo). */
let superficies = 0;
function alGirarRueda(evento: WheelEvent) {
  if (evento.cancelable && !evento.ctrlKey && evento.target instanceof Element && Math.abs(evento.deltaY) > Math.abs(evento.deltaX)
    && !algoSeMueve(evento.target, -evento.deltaY)) evento.preventDefault();
}
/**
 * Stops the page behind a full-screen surface WITHOUT fixing the <body>. Fixing it takes Safari to the top of the document, so a
 * scrolled page grew the browser's toolbar back about half a second after the menu opened and its foot (Registrarme, Ingresar)
 * jumped up (27-Dec-2026). Cancelling the drags and the wheel is enough: nothing of the page is on sight.
 */
export function frenarFondo(): () => void {
  if (typeof document === "undefined") return () => {};
  if (superficies++ === 0) {
    document.addEventListener("wheel", alGirarRueda, { capture: true, passive: false });
    if (getState().locks.size === 0) vigilarDedo(true);
  }
  let suelto = false;
  return () => {
    if (suelto) return;
    suelto = true;
    if (--superficies > 0) return;
    document.removeEventListener("wheel", alGirarRueda, { capture: true });
    if (getState().locks.size === 0) vigilarDedo(false);
  };
}

function vigilarDedo(si: boolean) {
  document.removeEventListener("touchstart", alPosarDedo, { capture: true });
  document.removeEventListener("touchmove", alMoverDedo, { capture: true });
  dedo = null;
  if (!si) return;
  document.addEventListener("touchstart", alPosarDedo, { capture: true, passive: true });
  document.addEventListener("touchmove", alMoverDedo, { capture: true, passive: false });
}

export function lockBodyScroll(): () => void {
  if (typeof document === "undefined" || !document.body) return () => {};

  const state = getState();
  const token = Symbol("body-scroll-lock");

  if (state.locks.size === 0) {
    state.previousOverflow = document.body.style.overflow;
    state.previousPosition = document.body.style.position;
    state.previousTop = document.body.style.top;
    state.previousWidth = document.body.style.width;
    state.scrollY = window.scrollY;
    state.ruta = window.location.pathname;
    state.restaurar = true;
    document.body.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.top = `-${state.scrollY}px`;
    document.body.style.width = "100%";
    vigilarDedo(true);
  }

  state.locks.add(token);

  return () => {
    if (!state.locks.delete(token)) return;

    if (state.locks.size === 0 && document.body) {
      vigilarDedo(superficies > 0);
      document.body.style.overflow = state.previousOverflow;
      document.body.style.position = state.previousPosition;
      document.body.style.top = state.previousTop;
      document.body.style.width = state.previousWidth;
      // Solo se devuelve la pantalla si nadie pidió estrenar arriba mientras el
      // candado estaba puesto. Con el cuerpo en `position: fixed` la ventana YA
      // está en 0, así que un `scrollTo(0)` de la pantalla nueva no hacía nada
      // y este `scrollTo` la bajaba de vuelta: abrir una sección desde el menú
      // la dejaba a media altura.
      // Una pantalla nueva (menú → sección) se estrena arriba aunque nadie haya llamado a olvidarDesplazamientoGuardado:
      // el candado se suelta DESPUÉS de que el router puso la sección en 0 y la bajaba de vuelta.
      if (state.restaurar && window.location.pathname === state.ruta) window.scrollTo({ top: state.scrollY, left: 0, behavior: "instant" });
      state.previousOverflow = "";
      state.previousPosition = "";
      state.previousTop = "";
      state.previousWidth = "";
      state.scrollY = 0;
      state.restaurar = true;
    }
  };
}

/**
 * «No devuelvas la pantalla a donde estaba al soltar el candado».
 *
 * La llama `irAlInicio()`: si se abre una sección con un menú o una ventana
 * encima, el candado guarda la altura anterior y la restaura al cerrarse,
 * después de que la sección nueva ya se puso arriba.
 */
export function olvidarDesplazamientoGuardado(): void {
  if (typeof document === "undefined") return;
  const state = getState();
  state.restaurar = false;
  state.scrollY = 0;
  // El cuerpo fijado lleva la altura vieja en `top`: dejarla mueve la página
  // hacia abajo en cuanto se suelte el candado.
  if (document.body?.style.position === "fixed") document.body.style.top = "0px";
  state.previousTop = "";
}

export function recoverBodyScrollLock(): void {
  if (typeof document === "undefined" || !document.body) return;

  const state = getState();
  if (state.locks.size === 0) return;

  // The navigation drawer stays mounted, translated outside the viewport.
  // Its presence alone must not keep an orphaned body lock after resuming.
  const hasVisibleModal = [...document.querySelectorAll<HTMLElement>(
    '[role="dialog"], [role="alertdialog"], [aria-modal="true"], [data-ai-concierge-dialog], [data-candado-de-fondo], .app-bottom-sheet',
  )].some((element) => {
    if (element.closest('[hidden], [aria-hidden="true"], [inert]')) return false;
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") return false;
    const bounds = element.getBoundingClientRect();
    return bounds.width > 0 && bounds.height > 0 && bounds.right > 0 && bounds.bottom > 0
      && bounds.left < window.innerWidth && bounds.top < window.innerHeight;
  });

  if (hasVisibleModal) return;

  state.locks.clear();
  vigilarDedo(superficies > 0);
  document.body.style.overflow = state.previousOverflow;
  document.body.style.position = state.previousPosition;
  document.body.style.top = state.previousTop;
  document.body.style.width = state.previousWidth;
  if (state.restaurar && state.scrollY > 0 && window.location.pathname === state.ruta) window.scrollTo({ top: state.scrollY, left: 0, behavior: "instant" });
  state.previousOverflow = "";
  state.previousPosition = "";
  state.previousTop = "";
  state.previousWidth = "";
  state.scrollY = 0;
  state.restaurar = true;
}
