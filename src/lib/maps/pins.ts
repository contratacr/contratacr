// ONE map-marker design for every ContrataCR map (professionals results map, places results map, branch map, place
// mini map). Owner 2026-12-09 (Yelp app): a small ROUND pin in the brand colour, no tail; since 2026-12-21 it carries the
// result's list number (the same «1.» as its card, so map and list connect); a pin with no list number keeps the white icon; under it the name (bold) and the category in grey while there is room (layoutPinLabels
// hides the ones that would overlap a label, a pin, the pin card or the controls over the map). Every result pin looks
// the same (verified / claimed shows on the card, never on the pin); the selected pin is the same circle, 1.15x (movimiento 2026-12-16, C6), white with a 2.5px ring and the icon in the
// ring's colour, a soft shadow, drawn on top; while the phone pin card is open the other pins' circles dim to .78. Grouped places use the same round pin, without a number.
// Markers use anchor «center»: the circle's centre is the place. search-map-panel.tsx and places-map.tsx both import
// from here so they cannot drift.

import type { Map as MapLibreMap } from "maplibre-gl";

export const PIN_BASE = "#009FD9";
export const PIN_HOVER = "#162543";
export const PIN_NAVY = "#162543";
/** Size of the round pin (its marker box); markers are anchored at its centre. */
export const PIN_SIZE = 28;
export const PIN_RADIUS = PIN_SIZE / 2;
/** Selected pin scale (C6). */
const PIN_SELECTED_SCALE = 1.15;
/** Popups anchored above a pin: half the selected circle plus a gap. */
export const PIN_POPUP_OFFSET = Math.round(PIN_RADIUS * PIN_SELECTED_SCALE) + 8;

const HALO = "0 0 2px #fff,0 0 2px #fff,0 0 3px #fff,0 0 4px #fff";
// House easing (docs/diseno/reglas.md): only the selected pin animates, and only its transform.
const EASE = "var(--ease-ccr,cubic-bezier(.23,1,.32,1))";

const selectedLook = (sel: string, ring: string) =>
  sel + " .ccr-pin-body{background:#fff;border:2.5px solid " + ring + ";color:" + ring + ";transform:scale(" + PIN_SELECTED_SCALE + ");box-shadow:0 4px 12px rgba(15,23,42,.30),0 1px 3px rgba(15,23,42,.20);}";

export const PIN_CSS =
  // No position here: MapLibre positions every marker absolutely (.maplibregl-marker), which the body and label use.
  ".ccr-pin{display:block;width:" + PIN_SIZE + "px;height:" + PIN_SIZE + "px;padding:0;border:0;background:transparent;cursor:pointer;text-decoration:none;color:inherit;-webkit-tap-highlight-color:transparent;}" +
  ".ccr-pin:focus-visible{outline:none;}" +
  ".ccr-pin:focus-visible .ccr-pin-body{outline:3px solid " + PIN_NAVY + ";outline-offset:2px;}" +
  ".ccr-pin-body{position:absolute;left:0;top:0;display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:" + PIN_SIZE + "px;height:" + PIN_SIZE + "px;border-radius:9999px;background:" + PIN_BASE + ";border:2px solid #fff;color:#fff;box-shadow:0 2px 5px rgba(15,23,42,.30);transform-origin:50% 50%;}" +
  // C6 (2026-12-16): the transition lives on the selected pin only (it scales in; leaving, it snaps back), never will-change.
  ".ccr-pin.is-active .ccr-pin-body{transition:transform .3s " + EASE + ";}" +
  ".ccr-pin .glyph{display:flex;align-items:center;justify-content:center;line-height:0;}" +
  ".ccr-pin .glyph svg{display:block;width:15px;height:15px;}" +
  ".ccr-pin .glyph.mark svg{width:16px;height:16px;}" +
  ".ccr-pin .num{color:inherit;font:800 12px/1 Inter,system-ui,sans-serif;font-variant-numeric:tabular-nums;letter-spacing:-0.02em;}" +
  ".ccr-pin .num.is-long{font-size:9.5px;letter-spacing:-0.04em;}" +
  ".ccr-pin .dot{width:8px;height:8px;border-radius:9999px;background:currentColor;}" +
  // Selected (and hover on computers, never a sticky hover after a tap).
  selectedLook(".ccr-pin.is-active", PIN_BASE) +
  "@media (hover: hover) and (pointer: fine){" +
    selectedLook(".ccr-pin:not([role=img]):hover", PIN_BASE) +
  "}" +
  // The label under the pin: the whole name (it wraps, never cut) and the category, on a white halo. It never takes taps.
  ".ccr-pin-label{position:absolute;left:50%;top:" + (PIN_SIZE + 2) + "px;width:max-content;max-width:128px;transform:translateX(-50%);pointer-events:none;text-align:center;font-family:Inter,system-ui,sans-serif;text-shadow:" + HALO + ";}" +
  ".ccr-pin.is-active .ccr-pin-label{transform:translate(-50%,2px);transition:transform .3s " + EASE + ";}" +
  // While the phone pin card is open (and not swiped away), the other pins' circles dim to .78 at once (no
  // transition; the white-on-blue icon keeps 3:1 and the labels stay at full contrast).
  ":is(.ccr-map,.ccr-pmap):has(> [data-map-carousel]:not(.is-away)) .ccr-pin:not(.is-active) .ccr-pin-body{opacity:.78;}" +
  ".ccr-pin-label b{display:block;color:" + PIN_NAVY + ";font-size:11.5px;line-height:1.2;font-weight:800;overflow-wrap:anywhere;}" +
  ".ccr-pin-label span{display:block;color:#5f6f86;font-size:10.5px;line-height:1.25;font-weight:600;overflow-wrap:anywhere;}" +
  ".ccr-pin.no-label .ccr-pin-label{visibility:hidden;opacity:0;}" +
  "@media (prefers-reduced-motion: reduce){.ccr-pin.is-active :is(.ccr-pin-body,.ccr-pin-label){transition:none;}}" +
  ".ccr-pin[role=img]{cursor:default;}" +
  // 44 px tap areas on touch screens, the drawing unchanged: an invisible square centred on the pin, and on the map's
  // own buttons (zoom, fullscreen, attribution).
  "@media (pointer: coarse){.ccr-pin:not([role=img])::after{content:'';position:absolute;left:50%;top:50%;width:44px;height:44px;transform:translate(-50%,-50%);}}" +
  ":is(.ccr-map,.ccr-pmap) .maplibregl-ctrl-group button{position:relative;}" +
  ":is(.ccr-map,.ccr-pmap) :is(.maplibregl-ctrl-group button,.maplibregl-ctrl-attrib-button)::after{content:'';position:absolute;left:50%;top:50%;width:max(100%,44px);height:max(100%,44px);transform:translate(-50%,-50%);}" +
  ".ccr-popwrap{pointer-events:none;}" +
  ".ccr-pop{pointer-events:auto;position:relative;width:min(248px,calc(100vw - 32px));background:#fff;border-radius:14px;box-shadow:0 10px 30px -8px rgba(15,23,42,.30),0 2px 6px rgba(15,23,42,.10);padding:12px;font-family:Inter,system-ui,sans-serif;text-decoration:none;display:block;cursor:pointer;}" +
  ".ccr-pop-x{position:absolute;top:6px;right:6px;width:22px;height:22px;border:0;background:transparent;color:#9ca3af;font-size:16px;line-height:1;cursor:pointer;border-radius:6px;}" +
  ".ccr-pop-x:hover{background:#f3f4f6;color:#374151;}" +
  ".ccr-pop-top{display:flex;gap:10px;align-items:flex-start;}" +
  ".ccr-av{position:relative;width:48px;height:48px;border-radius:12px;overflow:hidden;background:linear-gradient(135deg,#eaf6fc 0%,#cbe8f6 48%,#f0f8fd 100%);color:#162543;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:16px;flex-shrink:0;}" +
  ".ccr-av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:#EBF5FB;}" +
  ".ccr-av img.is-logo{object-fit:contain;background:#fff;}" +
  ".ccr-pop-acts{display:flex;gap:8px;margin-top:10px;}" +
  ".ccr-pop-act{flex:1 1 0;min-width:0;display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:4px 8px;border-radius:9999px;border:1px solid #d7e1ea;background:#fff;color:#162543;font:800 13px/1.15 Inter,system-ui,sans-serif;text-align:center;text-decoration:none;cursor:pointer;}" +
  ".ccr-pop-act.is-main{background:#009FD9;border-color:#009FD9;color:#fff;}" +
  ".ccr-pop-name{font-weight:700;color:#111827;font-size:14px;line-height:1.2;padding-right:18px;display:flex;align-items:center;gap:4px;min-width:0;}" +
  ".ccr-pop-name-text{min-width:0;overflow-wrap:anywhere;}" +
  ".ccr-ver{display:inline-flex;flex:none;width:24px;height:24px;margin:-5px -5px -5px -1px;color:#009FD9;border:0;background:transparent;align-items:center;justify-content:center;cursor:pointer;}" +
  // Same seal and size as beside every other name: 1em of the 14px name (owner 2026-12-11).
  ".ccr-ver svg{display:block;width:1em;height:1em;}" +
  ".ccr-pop-prof{display:flex;align-items:center;gap:4px;color:#6b7280;font-size:12px;margin-top:2px;line-height:1.3;}" +
  ".ccr-pop-more{display:inline-flex;align-items:center;font-size:10px;font-weight:800;color:#526277;line-height:1;}" +
  ".ccr-pop-rate{display:flex;align-items:center;gap:3px;font-size:12px;margin-top:4px;color:#5f6f86;font-weight:600;line-height:1;}" +
  ".ccr-pop-rate .star{color:#f59e0b;font-weight:800;}" +
  ".ccr-pop-rate .score{color:#162543;font-weight:800;}" +
  ".ccr-pop-rate .count{color:#5f6f86;font-weight:600;}" +
  ".ccr-pop-price{font-size:12.5px;font-weight:700;color:" + PIN_BASE + ";margin-top:6px;overflow-wrap:anywhere;letter-spacing:-0.01em;}" +
  ".ccr-pop-price.is-compact{margin-top:3px;}" +
  // MapLibre attribution: compact «i» that keeps OpenStreetMap/OpenFreeMap credit readable.
  ".ccr-map .maplibregl-ctrl-attrib,.ccr-pmap .maplibregl-ctrl-attrib{font:11px/1.4 Inter,system-ui,sans-serif;}" +
  ".ccr-map .maplibregl-ctrl-attrib a,.ccr-pmap .maplibregl-ctrl-attrib a{color:#334155;}";


/** The ContrataCR mark (the logo's «C», one colour, currentColor): white on the blue pin, blue on the selected one. The
 * pin of a professional/service in the results (owner 2026-12-21, Yelp): places carry their list number instead. */
export const CONTRATACR_MARK_SVG = '<svg viewBox="180 180 910 890" aria-hidden="true"><path fill="currentColor" d="m 628.67574,1011.925 c -19.02832,-1.0755 -43.17303,-4.17 -62.17574,-7.9688 C 426.87918,976.04469 304.5222,875.40106 253.49895,746.5 239.92852,712.21676 231.96825,680.40899 227.34657,642 c -2.4737,-20.55804 -2.4681,-66.12528 0.0105,-85.5 C 238.36065,470.48805 275.87377,394.57921 337.5,333.62279 402.72629,269.10543 489.50257,230.68265 581.75723,225.47061 l 12.25722,-0.69248 -0.25722,65.83854 -0.25723,65.83855 -11.61971,1.14969 c -54.72914,5.41505 -112.97027,33.98665 -153.88998,75.49445 -66.82401,67.78438 -90.73973,167.20005 -61.92106,257.40064 13.36192,41.82195 34.98014,76.70501 66.68678,107.60548 18.9439,18.46224 38.07186,32.47549 60.91845,44.62919 24.18138,12.86377 53.6732,22.64345 80.82552,26.80228 6.05,0.92665 11.9,1.84414 13,2.03885 1.54611,0.27367 9.89856,16.19151 36.80358,70.13911 19.14196,38.3818 34.77946,70.03059 34.75,70.33059 -0.0839,0.8537 -14.12772,0.798 -30.37784,-0.1205 z M 838.98402,1000.25 C 833.78377,993.2375 790.03499,934.72159 741.76451,870.21465 693.49403,805.70771 654,752.72021 654,752.46465 654,752.20909 674.4186,752 699.37467,752 c 41.5108,0 46.4285,-0.17894 57.75,-2.10129 70.09992,-11.90272 122.37797,-67.98508 133.3249,-143.02705 2.01885,-13.83939 2.01715,-40.45664 -0.004,-54.94417 C 877.26502,457.42344 798.09301,379.26135 696.58164,360.53601 689.38674,359.2088 679.9,357.84793 675.5,357.51187 c -4.4,-0.33607 -9.4625,-0.83411 -11.25,-1.10677 L 661,355.90937 v -65.60709 -65.60709 l 12.75,0.67685 C 782.85529,231.16402 884.68266,284.43786 952.10264,371 c 55.51146,71.27252 82.78226,162.12554 74.44716,248.02198 -5.142,52.99078 -22.388,101.568 -51.22706,144.29262 -21.56372,31.94631 -52.24264,61.56872 -84.0983,81.20213 -6.35354,3.91585 -8.99208,6.07376 -8.37572,6.85001 0.49491,0.62329 9.58653,12.83326 20.2036,27.13326 10.61707,14.3 27.0146,36.35 36.43896,49 28.20847,37.86329 62.50872,84.5194 62.50872,85.0261 0,0.2606 -34.55122,0.4739 -76.78049,0.4739 h -76.78049 z"/></svg>';

export type RoundPinOptions = {
  /** Accessible name (the pin is a real <button>/<a>: keyboard + screen reader). */
  label: string;
  tag?: "button" | "a";
  /** The searched category's icon (pin-glyphs.ts, drawn in currentColor): the fallback for a pin with no list number. */
  glyph?: string;
  /** The result's number in the list («1. KL Servicios Contables»): drawn instead of the icon (owner 2026-12-21, Yelp). */
  num?: number;
  /** Professionals/services: the ContrataCR mark instead of a number or icon (owner 2026-12-21). */
  mark?: boolean;
  /** A pin that stands for several places too close to draw apart. It looks like any other; a tap spreads them out. */
  grouped?: boolean;
  /** The label under the pin: name (bold) and category (grey). */
  name?: string;
  sub?: string;
};

/** THE shared marker: a small round pin with the searched category's icon (anchor «center»: the circle's centre is the place). */
export function roundPinEl({ label, tag = "button", glyph, num, mark, grouped, name, sub }: RoundPinOptions): HTMLElement {
  const el = document.createElement(tag);
  if (tag === "button") (el as HTMLButtonElement).type = "button";
  // Every pin looks the same (Yelp): verified / claimed shows on the card and the page, never on the map (owner 2026-12-10).
  el.className = "ccr-pin";
  el.setAttribute("aria-label", label);
  const marked = !grouped && !!mark;
  const numbered = !marked && !grouped && typeof num === "number" && Number.isFinite(num) && num > 0;
  const inner = marked
    ? `<span class="glyph mark" aria-hidden="true">${CONTRATACR_MARK_SVG}</span>`
    : numbered
    ? `<span class="num${num >= 100 ? " is-long" : ""}" aria-hidden="true">${Math.floor(num)}</span>`
    : glyph ? `<span class="glyph" aria-hidden="true">${glyph}</span>` : `<span class="dot" aria-hidden="true"></span>`;
  const caption = name
    ? `<span class="ccr-pin-label" aria-hidden="true"><b>${esc(name)}</b>${sub ? `<span>${esc(sub)}</span>` : ""}</span>`
    : "";
  el.innerHTML = `<span class="ccr-pin-body">${inner}</span>${caption}`;
  el.dataset.pinKind = grouped ? "cluster" : marked ? "mark" : numbered ? "number" : glyph ? "glyph" : "plain";
  if (name) el.classList.add("no-label");
  return el;
}

/** A pin whose label takes part in the collision layout. `lngLat` is the place (the pin's centre). */
export type LabeledPin = { el: HTMLElement; lngLat: [number, number] };

const labelSize = new WeakMap<HTMLElement, { w: number; h: number }>();
type Box = { l: number; t: number; r: number; b: number };
const overlaps = (a: Box, b: Box) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

/**
 * Collision-aware labels (Yelp): pins always stay; a label shows only when it overlaps neither a label already placed nor
 * another pin. `pins` comes in priority order (the selected pin first, then the list order). Positions come from
 * map.project() and each label's size is measured once, so this is cheap enough to run on every animation frame.
 */
export function layoutPinLabels(map: MapLibreMap, pins: LabeledPin[]) {
  const canvas = map.getContainer();
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const pts = pins.map((p) => map.project(p.lngLat));
  const circles: Box[] = pts.map((pt) => ({ l: pt.x - PIN_RADIUS, t: pt.y - PIN_RADIUS, r: pt.x + PIN_RADIUS, b: pt.y + PIN_RADIUS }));
  // What floats over the map (the pin card, the search card, «Buscar en esta zona»): no label underneath it.
  const origin = canvas.getBoundingClientRect();
  const covers: Box[] = [];
  for (const el of document.querySelectorAll<HTMLElement>("[data-map-cover],[data-search-this-area],[data-locate-me],[data-quick-nav-floating]")) {
    if (el.closest(".is-away")) continue;
    const r = el.getBoundingClientRect();
    if (r.width && r.height) covers.push({ l: r.left - origin.left, t: r.top - origin.top, r: r.right - origin.left, b: r.bottom - origin.top });
  }
  const placed: Box[] = [...covers];
  pins.forEach((pin, i) => {
    const node = pin.el.querySelector<HTMLElement>(".ccr-pin-label");
    if (!node) return;
    const pt = pts[i];
    let size = labelSize.get(node);
    if (!size || size.w === 0) {
      size = { w: node.offsetWidth, h: node.offsetHeight };
      labelSize.set(node, size);
    }
    const top = pt.y + PIN_RADIUS + 2 + (pin.el.classList.contains("is-active") ? 5 : 0);
    const box: Box = { l: pt.x - size.w / 2 - 2, t: top, r: pt.x + size.w / 2 + 2, b: top + size.h };
    const offscreen = box.r < 0 || box.l > width || box.b < 0 || pt.y - PIN_RADIUS > height;
    let show = !offscreen && size.w > 0;
    if (show) for (const other of placed) if (overlaps(box, other)) { show = false; break; }
    if (show) for (let j = 0; j < circles.length; j++) if (j !== i && overlaps(box, circles[j])) { show = false; break; }
    if (show) placed.push(box);
    pin.el.classList.toggle("no-label", !show);
  });
}

/** Re-runs layoutPinLabels on every camera frame (one per animation frame) until dispose(). */
export function attachPinLabels(map: MapLibreMap, getPins: () => LabeledPin[]) {
  let frame = 0;
  const schedule = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => { frame = 0; layoutPinLabels(map, getPins()); });
  };
  map.on("move", schedule);
  map.on("resize", schedule);
  // The pin card (or another cover) appeared, moved or hid.
  window.addEventListener("ccr:map-covers", schedule);
  return {
    schedule,
    dispose() {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("ccr:map-covers", schedule);
      map.off("move", schedule);
      map.off("resize", schedule);
    },
  };
}

export function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
}
export function initials(name: string): string {
  return name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
}

/** How far (px) the map has to pan so that `card` fits inside `frame` with a margin; the top left corner wins if it cannot. */
type Caja = { left: number; top: number; right: number; bottom: number };
export function desbordeDeFicha(frame: Caja, card: Caja, margin = 10): [number, number] {
  const axis = (start: number, end: number, from: number, to: number) =>
    from < start + margin ? from - start - margin : to > end - margin ? Math.min(to - end + margin, from - start - margin) : 0;
  return [axis(frame.left, frame.right, card.left, card.right), axis(frame.top, frame.bottom, card.top, card.bottom)];
}
