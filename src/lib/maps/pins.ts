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
  ".ccr-av{position:relative;width:42px;height:42px;border-radius:9999px;overflow:hidden;background:#EBF5FB;color:#009FD9;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px;flex-shrink:0;}" +
  ".ccr-av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;}" +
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


export type RoundPinOptions = {
  /** Accessible name (the pin is a real <button>/<a>: keyboard + screen reader). */
  label: string;
  tag?: "button" | "a";
  /** The searched category's icon (pin-glyphs.ts, drawn in currentColor): the fallback for a pin with no list number. */
  glyph?: string;
  /** The result's number in the list («1. KL Servicios Contables»): drawn instead of the icon (owner 2026-12-21, Yelp). */
  num?: number;
  /** A pin that stands for several places too close to draw apart. It looks like any other; a tap spreads them out. */
  grouped?: boolean;
  /** The label under the pin: name (bold) and category (grey). */
  name?: string;
  sub?: string;
};

/** THE shared marker: a small round pin with the searched category's icon (anchor «center»: the circle's centre is the place). */
export function roundPinEl({ label, tag = "button", glyph, num, grouped, name, sub }: RoundPinOptions): HTMLElement {
  const el = document.createElement(tag);
  if (tag === "button") (el as HTMLButtonElement).type = "button";
  // Every pin looks the same (Yelp): verified / claimed shows on the card and the page, never on the map (owner 2026-12-10).
  el.className = "ccr-pin";
  el.setAttribute("aria-label", label);
  const numbered = !grouped && typeof num === "number" && Number.isFinite(num) && num > 0;
  const inner = numbered
    ? `<span class="num${num >= 100 ? " is-long" : ""}" aria-hidden="true">${Math.floor(num)}</span>`
    : glyph ? `<span class="glyph" aria-hidden="true">${glyph}</span>` : `<span class="dot" aria-hidden="true"></span>`;
  const caption = name
    ? `<span class="ccr-pin-label" aria-hidden="true"><b>${esc(name)}</b>${sub ? `<span>${esc(sub)}</span>` : ""}</span>`
    : "";
  el.innerHTML = `<span class="ccr-pin-body">${inner}</span>${caption}`;
  el.dataset.pinKind = grouped ? "cluster" : numbered ? "number" : glyph ? "glyph" : "plain";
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
