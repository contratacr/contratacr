// The person's position on the results maps (Yelp model, owner 2026-12-09): a blue dot with a white ring and a soft
// shadow. It appears when the position is already known — the search carries lat/lng (they chose "my location" or a
// place) or the browser already granted geolocation — and never prompts on page load. The square «locate me» button of
// the search layout (LOCATE_ME_EVENT) asks for the position on tap and recentres the map on it.

import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import type { MapLibreModule } from "./maplibre";
import { tomarPedido } from "./pedidos-al-mapa";

export const LOCATE_ME_EVENT = "ccr:locate-me";
/** Fired when the PERSON pans or zooms a results map (camera moves made by the page do not count). */
export const MAP_USER_MOVED_EVENT = "ccr:map-user-moved";

type Punto = { lat: number; lng: number };

function valido(lat: number, lng: number): Punto | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function puntoDeLaUrl(): Punto | null {
  const sp = new URLSearchParams(window.location.search);
  const lat = sp.get("lat");
  const lng = sp.get("lng");
  if (!lat || !lng) return null;
  return valido(Number.parseFloat(lat), Number.parseFloat(lng));
}

function puntoAzul(): HTMLElement {
  const el = document.createElement("div");
  el.className = "ccr-user-dot";
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = [
    "width:20px", "height:20px", "box-sizing:border-box", "border-radius:9999px",
    "background:#0a7cff", "border:3px solid #fff",
    "box-shadow:0 0 0 7px rgba(10,124,255,0.16),0 1px 5px rgba(15,23,42,0.38)",
    "pointer-events:none",
  ].join(";");
  return el;
}

/** Adds the dot and the locate-me behaviour to a results map. Returns the cleanup. */
export function attachUserLocation(lib: MapLibreModule, map: MapLibreMap): () => void {
  let marker: Marker | null = null;
  let conocido: Punto | null = null;
  let vivo = true;

  const mostrar = (p: Punto) => {
    if (!vivo) return;
    conocido = p;
    if (!marker) {
      marker = new lib.Marker({ element: puntoAzul(), anchor: "center" }).setLngLat([p.lng, p.lat]).addTo(map);
      marker.getElement().style.zIndex = "0";
    } else marker.setLngLat([p.lng, p.lat]);
  };
  const recentrar = (p: Punto) => {
    if (vivo) map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 13), duration: 600 });
  };

  const deLaUrl = puntoDeLaUrl();
  if (deLaUrl) mostrar(deLaUrl);
  else {
    // Permission already granted: read the position silently (no prompt).
    try {
      navigator.permissions?.query({ name: "geolocation" as PermissionName })
        .then((estado) => {
          if (estado.state !== "granted" || !navigator.geolocation) return;
          navigator.geolocation.getCurrentPosition(
            (pos) => { const p = valido(pos.coords.latitude, pos.coords.longitude); if (p) mostrar(p); },
            () => {},
            { maximumAge: 300000, timeout: 10000 },
          );
        })
        .catch(() => {});
    } catch { /* browsers without the Permissions API */ }
  }

  const onLocate = () => {
    tomarPedido("ubicacion");
    if (conocido) recentrar(conocido);
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = valido(pos.coords.latitude, pos.coords.longitude);
        if (!p) return;
        mostrar(p);
        recentrar(p);
      },
      () => {},
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };
  const onMoveStart = (e: { originalEvent?: unknown }) => {
    if (e.originalEvent) window.dispatchEvent(new Event(MAP_USER_MOVED_EVENT));
  };

  window.addEventListener(LOCATE_ME_EVENT, onLocate);
  map.on("movestart", onMoveStart);
  return () => {
    vivo = false;
    window.removeEventListener(LOCATE_ME_EVENT, onLocate);
    map.off("movestart", onMoveStart);
    marker?.remove();
    marker = null;
  };
}
