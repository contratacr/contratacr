import { expect, test } from "playwright/test";
import { originalDeMiniatura, fotoDeFicha } from "../../src/lib/r2-image-url";
import { waitForInteractivePage } from "./helpers";

// Owner 2026-12-22: the loading frame of a search and the results are the same boxes. Measured from the tap to the results.
const medir = (marco: boolean) => {
  const caja = (s: string) => {
    const e = [...document.querySelectorAll(s)].find((x) => !!x.closest("[data-search-pending]") === marco && x.getClientRects().length);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return [r.left, r.top, r.width].map(Math.round);
  };
  return { tarjeta: caja("[data-quick-nav-floating] .ccr-floating-card"), hoja: caja(".ccr-search-bottom-sheet"), filtros: caja('.ccr-search-bottom-sheet [data-chip="filters"]') };
};

test("the frame and the results share the card, the sheet and the filters button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/servicios"); await waitForInteractivePage(page);
  await page.route("**/*", async (r) => { if (r.request().headers()["rsc"]) await new Promise((z) => setTimeout(z, 1200)); await r.continue().catch(() => {}); });
  await page.evaluate(() => { [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].find((a) => /^\/profesionales\/[a-z-]+$/.test(a.getAttribute("href") ?? ""))!.click(); });
  await expect(page.locator("[data-search-pending]")).toBeVisible();
  const antes = await page.evaluate(medir, true);
  await expect(page.locator("[data-search-pending]")).toHaveCount(0, { timeout: 15_000 });
  await page.waitForTimeout(700);
  const despues = await page.evaluate(medir, false);
  expect(antes.tarjeta).not.toBeNull();
  expect(antes.tarjeta).toEqual(despues.tarjeta);
  // Without results the sheet opens higher (nothing to show on the map): only its sides are compared then.
  expect(antes.hoja?.[0]).toBe(despues.hoja?.[0]); expect(antes.hoja?.[2]).toBe(despues.hoja?.[2]);
  expect(antes.filtros?.[2]).toBe(despues.filtros?.[2]);
});

test("the small copy of an older photo, and the way back to the original", () => {
  const vieja = "https://assets.contratacr.com/contratacr/portfolio/u/1-a.jpg";
  expect(fotoDeFicha(vieja)).toBe(vieja + ".sm.webp");
  expect(originalDeMiniatura(vieja + ".sm.webp")).toBe(vieja);
  expect(fotoDeFicha(vieja + ".sm.webp")).toBe(vieja + ".sm.webp");
  expect(fotoDeFicha("https://assets.contratacr.com/contratacr/portfolio/u/1-a.lg.webp")).toBe("https://assets.contratacr.com/contratacr/portfolio/u/1-a.sm.webp");
  expect(fotoDeFicha("https://otro.com/a.jpg")).toBe("https://otro.com/a.jpg");
});
