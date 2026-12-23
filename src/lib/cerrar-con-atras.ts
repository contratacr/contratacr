import { onPopstateFirst } from "@/lib/popstate-first";

/**
 * THE PHONE'S BACK GESTURE CLOSES WHAT IS OPEN (a photo, a form over the page) instead of leaving the page.
 * Each open layer owns ONE history entry with the same address (so the header arrows skip it, volver-por-historial.ts).
 * Going back onto the page consumes that entry and closes the top layer only. Closing it with its own button takes the
 * entry back, silently. Both traversals stop here: they never leave the address, and the panel's listeners (unsaved
 * changes, open section) would read them as «the person wants to leave».
 */
type Capa = { direccion: string; cerrar: () => void };
const capas: Capa[] = [];
let retiradas = 0;
let restauracion: ScrollRestoration | null = null;

/** The page behind a dialog may be locked (position: fixed): the browser must not «restore» its height as 0. */
function sinRestaurarAltura() {
  if (restauracion !== null || !("scrollRestoration" in window.history)) return;
  restauracion = window.history.scrollRestoration;
  window.history.scrollRestoration = "manual";
}
function restaurarModo() {
  window.setTimeout(() => {
    if (restauracion === null || capas.length > 0 || retiradas > 0) return;
    window.history.scrollRestoration = restauracion;
    restauracion = null;
  }, 300);
}

onPopstateFirst((evento) => {
  if (retiradas > 0) {
    retiradas -= 1;
    evento.stopImmediatePropagation();
    restaurarModo();
    return;
  }
  const capa = capas.pop();
  if (!capa) return;
  // Another address: the page itself is going away, everyone else must hear it.
  if (window.location.href === capa.direccion) evento.stopImmediatePropagation();
  capa.cerrar();
  restaurarModo();
});

/** Opens a layer; the function it returns closes it (call it when the layer goes away for any reason). */
export function abrirCapaConAtras(cerrar: () => void): () => void {
  let capa: Capa | null = null;
  let espera = 0;
  const poner = () => {
    // The entry of a layer that just closed is still being taken back: ours must go after it.
    if (retiradas > 0) { espera = window.setTimeout(poner, 30); return; }
    sinRestaurarAltura();
    window.history.pushState(window.history.state, "");
    capa = { direccion: window.location.href, cerrar };
    capas.push(capa);
  };
  // Deferred: the effect React runs twice in development never leaves an extra entry.
  espera = window.setTimeout(poner, 0);
  return () => {
    window.clearTimeout(espera);
    const i = capa ? capas.indexOf(capa) : -1;
    if (i < 0) return;
    capas.splice(i, 1);
    // Closed because the person went to another page: the entry stays behind and nothing moves.
    if (window.location.href !== capa!.direccion) { restaurarModo(); return; }
    retiradas += 1;
    window.history.back();
  };
}
