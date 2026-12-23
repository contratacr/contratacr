import type { Map as MapLibreMap } from "maplibre-gl";
import { claveDeRuta, regresoPorHistorial } from "@/lib/volver-por-historial";

/**
 * COMING BACK TO A MAP (2026-12-23). Every return to the results made the map again: grey box, green box, tiles, pins and a
 * camera that slid to its place, 0.6 to 0.9 s of flicker over half the phone. The map that leaves keeps its last picture
 * (canvas and pins) and its camera. The screen that comes back through the history shows that picture from its first
 * frame, the new map loads under it with the same camera, and the picture goes when both are the same.
 *
 * Only for a return, the same address and the same size: a new visit or another search never shows an old map. Two pictures at
 * most, in memory, at two device pixels: nothing is stored or asked to the network.
 */
type Foto = { clave: string; ancho: number; alto: number; lienzo: HTMLCanvasElement; pines: HTMLElement; camara: { center: [number, number]; zoom: number; padding: { top: number; bottom: number; left: number; right: number } } };
const MAXIMO = 2;
const LIMITE_MS = 5_000;
let fotos: Foto[] = [];
const puestas = new WeakMap<Element, Foto>();

const claveDe = (contenedor: HTMLElement) => `${claveDeRuta()}|${contenedor.getAttribute("aria-label") ?? ""}`;

/** Puts the last picture of this map, if the person is coming back to it. From a layout effect: before the first paint. */
export function ponerFotoDelMapa(contenedor: HTMLElement | null): void {
  if (!contenedor || !regresoPorHistorial() || contenedor.querySelector("[data-mapa-foto]")) return;
  const clave = claveDe(contenedor);
  const foto = fotos.find((f) => f.clave === clave && Math.abs(f.ancho - contenedor.clientWidth) <= 1 && Math.abs(f.alto - contenedor.clientHeight) <= 1);
  if (!foto) return;
  const capa = document.createElement("div");
  capa.dataset.mapaFoto = "";
  capa.setAttribute("aria-hidden", "true");
  capa.inert = true;
  // Over the pins of the new map too (they carry their own z-index); the box is a stacking context of its own.
  capa.style.cssText = "position:absolute;inset:0;z-index:2147483647;overflow:hidden;pointer-events:none";
  foto.lienzo.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
  capa.append(foto.lienzo, foto.pines);
  puestas.set(capa, foto);
  contenedor.append(capa);
}

function tomarFoto(map: MapLibreMap, clave: string): void {
  const lienzo = map.getCanvas();
  const ancho = lienzo.clientWidth || parseFloat(lienzo.style.width), alto = lienzo.clientHeight || parseFloat(lienzo.style.height);
  if (!ancho || !alto || !lienzo.width) return;
  // A lost WebGL context copies as nothing: no picture is better than an empty one.
  if ((lienzo.getContext("webgl2") as WebGL2RenderingContext | null)?.isContextLost()) return;
  // The drawing buffer is empty outside a frame: drawn again and copied in this same task.
  map.redraw();
  const escala = Math.min(1, 2 / (lienzo.width / ancho));
  const copia = document.createElement("canvas");
  copia.width = Math.round(lienzo.width * escala);
  copia.height = Math.round(lienzo.height * escala);
  const dibujo = copia.getContext("2d");
  if (!dibujo) return;
  dibujo.drawImage(lienzo, 0, 0, copia.width, copia.height);
  const pines = document.createElement("div");
  pines.style.cssText = "position:absolute;inset:0";
  for (const pin of map.getContainer().querySelectorAll<HTMLElement>(".maplibregl-marker")) {
    if (pin.querySelector(".ccr-pop") || pin.style.display === "none" || pin.closest("[data-mapa-foto]")) continue;
    // Role and label stay: the styles of buttons in the app read them. The layer is inert and hidden from readers.
    const igual = pin.cloneNode(true) as HTMLElement;
    for (const el of [igual, ...igual.querySelectorAll<HTMLElement>("*")]) for (const a of ["href", "id"]) el.removeAttribute(a);
    pines.append(igual);
  }
  const centro = map.getCenter(), relleno = map.getPadding();
  fotos = [{
    clave, ancho, alto, lienzo: copia, pines,
    camara: { center: [centro.lng, centro.lat] as [number, number], zoom: map.getZoom(), padding: { top: relleno.top ?? 0, bottom: relleno.bottom ?? 0, left: relleno.left ?? 0, right: relleno.right ?? 0 } },
  } satisfies Foto, ...fotos.filter((f) => f.clave !== clave)].slice(0, MAXIMO);
}

/** For every map (createMap): keeps its picture when it leaves, and takes the one on screen away when the map is ready. */
export function recordarFotoDelMapa(map: MapLibreMap, contenedor: HTMLElement): void {
  // By the time the map is removed the address is already the next screen's.
  let clave: string | null = null;
  map.on("idle", () => { clave = claveDe(contenedor); contenedor.dataset.mapaPintado = ""; });
  const quitarMapa = map.remove.bind(map);
  map.remove = () => {
    if (clave) { try { tomarFoto(map, clave); } catch { /* no picture: the map loads as on a first visit */ } }
    quitarMapa();
  };

  const capa = contenedor.querySelector("[data-mapa-foto]");
  const foto = capa && puestas.get(capa);
  if (!capa || !foto) return;
  let repuesta = false;
  const quitar = () => { window.clearTimeout(limite); capa.remove(); map.off("idle", alQuedarQuieto); map.off("movestart", alMover); };
  const limite = window.setTimeout(quitar, LIMITE_MS);
  function alQuedarQuieto() {
    if (repuesta) { quitar(); return; }
    // The page has framed its pins by now: the camera the person left, and one more quiet moment.
    repuesta = true;
    map.jumpTo(foto!.camara);
    map.triggerRepaint();
  }
  // The person moves the map under the picture: theirs wins.
  function alMover(e: unknown) { if ((e as { originalEvent?: unknown }).originalEvent) quitar(); }
  map.on("idle", alQuedarQuieto);
  map.on("movestart", alMover);
}
