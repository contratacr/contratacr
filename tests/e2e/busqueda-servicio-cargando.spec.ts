import { test, expect } from "playwright/test";

// QA de producción, 2026-12-21: en el teléfono, una búsqueda de servicio («electricista») mostraba 0,5–1,3 s de blanco
// bajo la cabecera antes de las tarjetas. El marco de carga (buscar/loading.tsx) tenía la hoja sin alto: crecía hasta
// sus cinco tarjetas, su borde quedaba por encima de la pantalla y solo se veía su fondo blanco. Debe verse como la
// búsqueda de negocios: el mapa arriba y la hoja en reposo con las filas esqueleto.
//
// Sin JavaScript el marco de carga que el servidor manda primero se queda en pantalla (no hay script que lo cambie por
// la página), así se mide sin depender de lo que tarde la búsqueda. Desde el 2026-12-22 el marco solo sale si la búsqueda
// tarda más de un segundo (src/lib/ui/primera-pintura.tsx); si contesta antes, las tarjetas vienen en el primer HTML.
test.use({ javaScriptEnabled: false });
test("service search loading frame on a phone: the sheet rests mid-screen with its skeleton cards visible", async ({ page }) => {
  test.skip(test.info().project.name !== "chromium-mobile", "Phone loading frame");
  await page.goto("/profesionales?q=electricista", { waitUntil: "load" });
  const marco = page.locator("[data-search-loading]");
  test.skip(!(await marco.count()), "The search answered before the first flush: no loading frame to measure");
  // The skeleton reveals after its 600 ms grace (CSS animation, no JavaScript needed).
  await page.waitForTimeout(1000);
  const r = await page.evaluate(() => {
    const sheet = document.querySelector("[data-search-loading] .ccr-search-bottom-sheet")!.getBoundingClientRect();
    const cards = [...document.querySelectorAll("[data-search-loading] .ccr-search-bottom-sheet .ccr-skeleton-shimmer")]
      .map((el) => el.getBoundingClientRect()).filter((b) => b.height > 0 && b.top >= 0 && b.bottom <= innerHeight);
    return { top: sheet.top, h: innerHeight, visibles: cards.length };
  });
  expect(r.top, JSON.stringify(r)).toBeGreaterThan(r.h * 0.3);
  expect(r.top, JSON.stringify(r)).toBeLessThan(r.h * 0.6);
  expect(r.visibles, JSON.stringify(r)).toBeGreaterThan(3);
});
