// The icon inside every map pin (owner 2026-12-09): what is being searched, the SAME icon every other screen shows for it
// (section-visuals.ts) — paw for veterinarias, pill for farmacias, fork and knife for restaurantes, and for a trade its own
// service icon (lib/data/category-icons.ts). Drawn in currentColor, so the pin decides the colour (white on the brand pin, brand on the selected one).
// Rendered once to static SVG, on demand.

import { createElement, type ReactElement } from "react";
import { BriefcaseBusiness, PawPrint, type LucideIcon } from "lucide-react";
import { categoryIcon, sectionIcon, sectionIconForVertical, serviceGroupIcon } from "@/lib/visuals/section-visuals";

/** What a results map is about: a business section ("veterinarias"), a service ("electricista") or a service group. */
export type PinIconKey = { kind: "section" | "category" | "group" | "vertical"; id: string };

const cache = new Map<string, string>();

function iconFor(key: PinIconKey): LucideIcon {
  if (key.kind === "vertical") return sectionIconForVertical(key.id);
  if (key.kind === "section") return sectionIcon(key.id);
  if (key.kind === "category") return categoryIcon(key.id);
  return serviceGroupIcon(key.id);
}

type Render = (Icon: LucideIcon) => string;
function makeRender(renderToStaticMarkup: (el: ReactElement) => string): Render {
  return (Icon) =>
    renderToStaticMarkup(
      // Filled paw: an outline paw at pin size read as dots (owner: «no se entiende»).
      createElement(Icon, Icon === PawPrint
        ? { width: 15, height: 15, color: "currentColor", fill: "currentColor", strokeWidth: 1.6, "aria-hidden": true }
        : { width: 15, height: 15, color: "currentColor", strokeWidth: 2.4, "aria-hidden": true }),
    );
}

/** Loads the static renderer on demand (never in the first paint) and returns a key → SVG (currentColor) function. */
export async function loadPinIcons(): Promise<(key: PinIconKey) => string> {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const render = makeRender(renderToStaticMarkup);
  return (key: PinIconKey) => {
    const id = `${key.kind}:${key.id}`;
    let svg = cache.get(id);
    if (!svg) {
      svg = render(iconFor(key));
      cache.set(id, svg);
    }
    return svg;
  };
}

/** Directory places maps: verticalId (or the pin's subcategory key, "tiendas:moda") → glyph SVG (same icons, same renderer). */
export async function loadPinGlyphs(): Promise<(verticalId: string, visual?: string) => string> {
  const icons = await loadPinIcons();
  return (verticalId: string, visual?: string) => icons(visual ? { kind: "section", id: visual } : { kind: "vertical", id: verticalId });
}

/** Professionals with no searched category: their own service's icon (categoryIcon), else a briefcase. */
export async function loadProPinIcon(): Promise<(categoryId?: string | null) => string> {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const render = makeRender(renderToStaticMarkup);
  return (categoryId) => {
    const id = categoryId ? `category:${categoryId}` : "pro:default";
    let svg = cache.get(id);
    if (!svg) {
      svg = render(categoryId ? categoryIcon(categoryId) : BriefcaseBusiness);
      cache.set(id, svg);
    }
    return svg;
  };
}
