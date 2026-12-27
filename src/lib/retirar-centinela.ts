/**
 * The entry that the unsaved-changes guard puts over a page to ask «¿Salir sin guardar?» (unsaved-changes-guard.tsx). A form
 * that is the page places its steps on top of it, so when the steps leave, that entry is the one on screen: replacing it with
 * what was just published left the form underneath, and «atrás» opened it again (iPhone, 2026-12-26). Here it leaves too.
 */
type Marcas = { __ccrRetirandoCentinela?: boolean; __ccrUnsavedNavigationBypass?: boolean };

/** Runs `luego` on the page's own entry: at once, or after taking out the guard's one. */
export function sinCentinela(luego: () => void) {
  if (!(window.history.state as { ccrUnsavedGuard?: boolean } | null)?.ccrUnsavedGuard) { luego(); return; }
  const marcas = window as unknown as Marcas;
  let hecho = false;
  const seguir = () => {
    if (hecho) return;
    hecho = true;
    window.removeEventListener("popstate", seguir);
    window.clearTimeout(reloj);
    // Out of `popstate`: Next's router would lose what is opened inside it.
    window.setTimeout(luego, 0);
  };
  const reloj = window.setTimeout(seguir, 600);
  window.addEventListener("popstate", seguir);
  // The guard may be taking it out at this very moment: one step back, never two.
  if (marcas.__ccrRetirandoCentinela) return;
  marcas.__ccrRetirandoCentinela = true;
  marcas.__ccrUnsavedNavigationBypass = true;
  window.history.back();
  window.setTimeout(() => { marcas.__ccrRetirandoCentinela = false; marcas.__ccrUnsavedNavigationBypass = false; }, 250);
}
