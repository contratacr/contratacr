// ONE map-marker design for every ContrataCR map (professionals results map, places results map, branch map, place
// mini map). Owner 2026-12-09 (Yelp app): a small ROUND pin in the brand colour with the white icon of what was searched,
// no list number and no tail; under it the name (bold) and the category in grey while there is room (layoutPinLabels
// hides the ones that would overlap a label, a pin, the pin card or the controls over the map). Verified/claimed results
// use the navy variant with a star; the selected pin is the same circle, 1.3x, white with a 2.5px ring and the icon in the
// ring's colour, a soft shadow and a short spring, drawn on top. Clusters are the same round pin with their count.
// Markers use anchor «center»: the circle's centre is the place. search-map-panel.tsx and places-map.tsx both import
// from here so they cannot drift.

import type { Map as MapLibreMap } from "maplibre-gl";

export const PIN_BASE = "#009FD9";
export const PIN_HOVER = "#162543";
export const PIN_NAVY = "#162543";
/** Size of the round pin (its marker box); markers are anchored at its centre. */
export const PIN_SIZE = 28;
export const PIN_RADIUS = PIN_SIZE / 2;
/** Popups anchored above a pin: half the selected (1.3x) circle plus a gap. */
export const PIN_POPUP_OFFSET = Math.round(PIN_RADIUS * 1.3) + 8;

const HALO = "0 0 2px #fff,0 0 2px #fff,0 0 3px #fff,0 0 4px #fff";
const SPRING = "cubic-bezier(.34,1.56,.64,1)";

const selectedLook = (sel: string, ring: string) =>
  sel + " .ccr-pin-body{background:#fff;border:2.5px solid " + ring + ";color:" + ring + ";transform:scale(1.3);box-shadow:0 4px 12px rgba(15,23,42,.30),0 1px 3px rgba(15,23,42,.20);}";

export const PIN_CSS =
  // No position here: MapLibre positions every marker absolutely (.maplibregl-marker), which the body and label use.
  ".ccr-pin{display:block;width:" + PIN_SIZE + "px;height:" + PIN_SIZE + "px;padding:0;border:0;background:transparent;cursor:pointer;text-decoration:none;color:inherit;-webkit-tap-highlight-color:transparent;}" +
  ".ccr-pin:focus-visible{outline:none;}" +
  ".ccr-pin:focus-visible .ccr-pin-body{outline:3px solid " + PIN_NAVY + ";outline-offset:2px;}" +
  ".ccr-pin-body{position:absolute;left:0;top:0;display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:" + PIN_SIZE + "px;height:" + PIN_SIZE + "px;border-radius:9999px;background:" + PIN_BASE + ";border:2px solid #fff;color:#fff;box-shadow:0 2px 5px rgba(15,23,42,.30);transform-origin:50% 50%;transition:transform .28s " + SPRING + ",background-color .15s ease,border-color .15s ease,color .15s ease,box-shadow .15s ease;}" +
  ".ccr-pin .glyph{display:flex;align-items:center;justify-content:center;line-height:0;}" +
  ".ccr-pin .glyph svg{display:block;width:15px;height:15px;}" +
  ".ccr-pin .num{color:inherit;font:800 11.5px/1 Inter,system-ui,sans-serif;}" +
  ".ccr-pin .num.is-long{font-size:9.5px;}" +
  ".ccr-pin .dot{width:8px;height:8px;border-radius:9999px;background:currentColor;}" +
  // Verified / claimed: navy with a small star (Yelp's blue star pin).
  ".ccr-pin.is-featured .ccr-pin-body{background:" + PIN_NAVY + ";}" +
  ".ccr-pin .star{position:absolute;top:-6px;right:-7px;display:flex;align-items:center;justify-content:center;width:15px;height:15px;border-radius:9999px;background:#16a34a;color:#fff;border:1.5px solid #fff;box-sizing:border-box;box-shadow:0 1px 2px rgba(15,23,42,.35);}" +
  ".ccr-pin .star svg{display:block;width:9px;height:9px;}" +
  // Selected (and hover on computers, never a sticky hover after a tap).
  selectedLook(".ccr-pin.is-active", PIN_BASE) +
  selectedLook(".ccr-pin.is-featured.is-active", PIN_NAVY) +
  "@media (hover: hover){" +
    selectedLook(".ccr-pin:not([role=img]):hover", PIN_BASE) +
    selectedLook(".ccr-pin.is-featured:not([role=img]):hover", PIN_NAVY) +
  "}" +
  // The label under the pin: the whole name (it wraps, never cut) and the category, on a white halo. It never takes taps.
  ".ccr-pin-label{position:absolute;left:50%;top:" + (PIN_SIZE + 2) + "px;width:max-content;max-width:128px;transform:translateX(-50%);pointer-events:none;text-align:center;font-family:Inter,system-ui,sans-serif;text-shadow:" + HALO + ";transition:opacity .15s ease,transform .28s " + SPRING + ";}" +
  ".ccr-pin.is-active .ccr-pin-label{transform:translate(-50%,5px);}" +
  ".ccr-pin-label b{display:block;color:" + PIN_NAVY + ";font-size:11.5px;line-height:1.2;font-weight:800;overflow-wrap:anywhere;}" +
  ".ccr-pin-label span{display:block;color:#5f6f86;font-size:10.5px;line-height:1.25;font-weight:600;overflow-wrap:anywhere;}" +
  ".ccr-pin.no-label .ccr-pin-label{visibility:hidden;opacity:0;}" +
  "@media (prefers-reduced-motion: reduce){.ccr-pin-body,.ccr-pin-label{transition:none;}}" +
  ".ccr-pin[role=img]{cursor:default;}" +
  ".ccr-popwrap{pointer-events:none;}" +
  ".ccr-pop{pointer-events:auto;position:relative;width:min(248px,calc(100vw - 32px));background:#fff;border-radius:14px;box-shadow:0 10px 30px -8px rgba(15,23,42,.30),0 2px 6px rgba(15,23,42,.10);padding:12px;font-family:Inter,system-ui,sans-serif;text-decoration:none;display:block;cursor:pointer;}" +
  ".ccr-pop-x{position:absolute;top:6px;right:6px;width:22px;height:22px;border:0;background:transparent;color:#9ca3af;font-size:16px;line-height:1;cursor:pointer;border-radius:6px;}" +
  ".ccr-pop-x:hover{background:#f3f4f6;color:#374151;}" +
  ".ccr-pop-top{display:flex;gap:10px;align-items:flex-start;}" +
  ".ccr-av{position:relative;width:42px;height:42px;border-radius:9999px;overflow:hidden;background:#EBF5FB;color:#009FD9;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px;flex-shrink:0;}" +
  ".ccr-av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;}" +
  ".ccr-pop-name{font-weight:700;color:#111827;font-size:14px;line-height:1.2;padding-right:18px;display:flex;align-items:center;gap:4px;min-width:0;}" +
  ".ccr-pop-name-text{min-width:0;overflow-wrap:anywhere;}" +
  ".ccr-ver{display:inline-flex;flex:none;width:24px;height:24px;color:#009FD9;border:0;background:transparent;align-items:center;justify-content:center;cursor:pointer;}" +
  ".ccr-ver svg{display:block;width:14px;height:14px;}" +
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

// Verified / claimed: a check (Yelp's verified check), not a star, which read as a rating (owner 2026-12-10).
const STAR_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">` +
  `<path d="M5.5 12.5l4.2 4.2 8.8-9.2"/></svg>`;

export type RoundPinOptions = {
  /** Accessible name (the pin is a real <button>/<a>: keyboard + screen reader). */
  label: string;
  tag?: "button" | "a";
  /** The searched category's icon (pin-glyphs.ts, drawn in currentColor). */
  glyph?: string;
  /** Clusters only: how many results the pin groups. Results never carry their list number. */
  count?: number;
  /** Verified / claimed / featured: the navy pin with a check. */
  featured?: boolean;
  /** The label under the pin: name (bold) and category (grey). */
  name?: string;
  sub?: string;
};

/** THE shared marker: a small round pin with the searched category's icon (anchor «center»: the circle's centre is the place). */
export function roundPinEl({ label, tag = "button", glyph, count, featured = false, name, sub }: RoundPinOptions): HTMLElement {
  const el = document.createElement(tag);
  if (tag === "button") (el as HTMLButtonElement).type = "button";
  el.className = featured ? "ccr-pin is-featured" : "ccr-pin";
  el.setAttribute("aria-label", label);
  const text = count != null ? String(count) : "";
  const inner = text
    ? `<span class="num${text.length > 2 ? " is-long" : ""}" aria-hidden="true">${esc(text)}</span>`
    : glyph ? `<span class="glyph" aria-hidden="true">${glyph}</span>` : `<span class="dot" aria-hidden="true"></span>`;
  const star = featured && !text ? `<span class="star" aria-hidden="true">${STAR_SVG}</span>` : "";
  const caption = name
    ? `<span class="ccr-pin-label" aria-hidden="true"><b>${esc(name)}</b>${sub ? `<span>${esc(sub)}</span>` : ""}</span>`
    : "";
  el.innerHTML = `<span class="ccr-pin-body">${inner}${star}</span>${caption}`;
  el.dataset.pinKind = text ? "cluster" : glyph ? "glyph" : "plain";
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
