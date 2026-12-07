// Glyph of a directory section on its map pin (paw for veterinarias, pill for farmacias, fork for restaurantes…). Used only
// by unnumbered pins of mixed-category maps (the list order means nothing there); numbered result lists keep the card number.
// The icon is the SAME one every other screen shows for the section (section-visuals.ts), rendered once to static SVG.

import { createElement } from "react";
import { sectionIconForVertical } from "@/lib/visuals/section-visuals";

const cache = new Map<string, string>();

/** Loads the static renderer on demand (never in the first paint) and returns a verticalId → white outline SVG function. */
export async function loadPinGlyphs(): Promise<(verticalId: string) => string> {
  const { renderToStaticMarkup } = await import("react-dom/server");
  return (verticalId: string) => {
    let svg = cache.get(verticalId);
    if (!svg) {
      svg = renderToStaticMarkup(
        createElement(sectionIconForVertical(verticalId), { width: 14, height: 14, color: "#fff", strokeWidth: 2.2, "aria-hidden": true }),
      );
      cache.set(verticalId, svg);
    }
    return svg;
  };
}
