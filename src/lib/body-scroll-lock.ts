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
  }

  state.locks.add(token);

  return () => {
    if (!state.locks.delete(token)) return;

    if (state.locks.size === 0 && document.body) {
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
    '[role="dialog"][aria-modal="true"], [data-ai-concierge-dialog], .app-bottom-sheet',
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
