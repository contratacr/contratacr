import { test, expect, type Page } from "playwright/test";
import { gotoOK, waitForInteractivePage } from "./helpers";

// Owner 2026-12-22: «inmediatamente salga el nombre de cada card (…) ahorita solo pone skeleton en todo y luego parpadea».
// The results come as plain HTML (no loading frame that hides them, src/lib/ui/primera-pintura.tsx) and a filter, another
// order or another text keeps the cards on screen, dimmed, until the new ones replace them.
const LISTAS = ["/profesionales", "/empleos", "/promociones", "/solicitudes"];

test("the lists send their rows in the first HTML, not behind a loading frame", async ({ request }) => {
  for (const ruta of LISTAS) {
    const html = await (await request.get(ruta, { headers: { "sec-fetch-dest": "document" } })).text();
    // A search slower than PRIMERA_PINTURA_MS legitimately sends the frame first.
    test.info().annotations.push({ type: ruta, description: /data-search-loading|data-marketplace-list-loading/.test(html) ? "frame" : "direct" });
    if (/data-search-loading|data-marketplace-list-loading/.test(html)) continue;
    const main = html.indexOf("<main");
    expect(main, ruta).toBeGreaterThan(0);
    // The data payload goes after the visible list.
    expect(main, `${ruta}: the list is painted before the payload`).toBeLessThan(html.indexOf("self.__next_f.push"));
  }
});

type Cuadro = { hueso: boolean; tarjetas: number };
async function grabar(page: Page) {
  await page.evaluate(() => {
    const cuadros: { hueso: boolean; tarjetas: number }[] = [];
    (window as unknown as { __cuadros: typeof cuadros }).__cuadros = cuadros;
    const visible = (e: Element) => (e as HTMLElement).checkVisibility({ opacityProperty: true }) && e.getClientRects().length > 0;
    const paso = () => {
      cuadros.push({ hueso: [...document.querySelectorAll("[data-search-pending], .ccr-search-sheet-scroll .ccr-skeleton-shimmer")].some(visible), tarjetas: [...document.querySelectorAll("[data-pro-id]")].filter(visible).length });
      requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  });
}

test("a filter keeps the cards, dimmed and inert, until the new ones arrive", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1024, "The always-open filters column is on computers.");
  await gotoOK(page, "/profesionales");
  await waitForInteractivePage(page);
  test.skip(!(await page.locator("[data-pro-id]").count()), "No results in this environment.");
  test.skip(!(await page.locator('[data-results-sidebar] [data-filter-option="experience"]').count()), "Nobody here published experience.");
  await page.route(/_rsc=/, async (route) => { await new Promise((r) => setTimeout(r, 900)); await route.continue(); });
  await grabar(page);
  await page.locator('[data-results-sidebar] [data-filter-option="experience"]').click();
  const lista = page.locator(".ccr-search-sheet-scroll");
  await expect(lista).toHaveAttribute("data-results-updating", "true");
  await expect(lista.locator("[inert]").first()).toHaveCount(1);
  await page.waitForURL(/sortBy=experience/);
  await expect(lista).not.toHaveAttribute("data-results-updating", "true");
  const cuadros = await page.evaluate(() => (window as unknown as { __cuadros: Cuadro[] }).__cuadros);
  expect(cuadros.some((c) => c.hueso), "no skeleton at any moment").toBe(false);
  expect(Math.min(...cuadros.map((c) => c.tarjetas)), "there are cards in every frame").toBeGreaterThan(0);
});
