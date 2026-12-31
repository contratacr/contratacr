// The screens whose map is on view from the first moment start it at once, instead of waiting for React to hydrate and
// for each file in turn (owner 2026-12-31: on a slow phone the map took 10 s after the list). Only the files the map
// asks for anyway, once; nothing here is loaded by screens without a map on view.

import { soloNavegador } from "@/lib/solo-navegador";
import { loadMapLibre } from "@/lib/maps/maplibre";

let hecho = false;

export function calentarMapa(): void {
  if (typeof window === "undefined" || hecho) return;
  hecho = true;
  const nada = () => {};
  loadMapLibre().catch(nada);
  // The pin icons need react-dom/server, another download: both now.
  (typeof window === "undefined" ? soloNavegador() : import("@/lib/maps/pin-glyphs")).then(({ loadProPinIcon }) => loadProPinIcon()).catch(nada);
  // The tile worker is a file of its own: asked for now, beside the library, instead of when the map is created.
  fetch(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString()).then((r) => r.blob()).catch(nada);
}
