import { expect, test } from "playwright/test";
import { originalDeMiniatura, fotoDeFicha } from "../../src/lib/r2-image-url";
import { waitForInteractivePage } from "./helpers";

// The category tapped is that of the seeded professional: the first one of the list may have nobody, and then there are no cards to
// compare and the sheet opens higher.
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
  await page.evaluate(() => { document.querySelector<HTMLAnchorElement>('a[href="/profesionales/redes-internet"]')!.click(); });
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

// Owner 2026-12-23: in the app, the first search of a session drew the loading sheet with another height than its results.
test("in the app the loading sheet and the results have the same height, from any screen", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "ccr_platform", value: "native", url: baseURL! }]);
  await page.addInitScript(() => {
    localStorage.setItem("ccr:native-first-run-onboarding:v12", "1");
    (window as unknown as { Capacitor: unknown }).Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios", platform: "ios", Plugins: {}, isPluginAvailable: () => false };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/servicios"); await waitForInteractivePage(page);
  await page.route("**/*", async (r) => { if (r.request().headers()["rsc"]) await new Promise((z) => setTimeout(z, 1200)); await r.continue().catch(() => {}); });
  // Every frame from the tap: the sheet and its «Filtros» button never move (2026-12-24: only the end was measured, and the
  // sheet appeared 124 px lower with a blank band inside).
  await page.evaluate(() => {
    const w = window as unknown as { __hoja: string[] }; w.__hoja = [];
    const mirar = () => {
      const hoja = [...document.querySelectorAll(".ccr-search-bottom-sheet")].find((x) => x.getClientRects().length)?.getBoundingClientRect();
      const filtros = [...document.querySelectorAll('.ccr-search-bottom-sheet [data-chip="filters"]')].find((x) => x.getClientRects().length)?.getBoundingClientRect();
      const linea = hoja && filtros ? [hoja.top, hoja.height, filtros.top].map(Math.round).join() : "";
      if (linea && linea !== w.__hoja.at(-1)) w.__hoja.push(linea);
      requestAnimationFrame(mirar);
    };
    mirar();
    document.querySelector<HTMLAnchorElement>('a[href="/profesionales/redes-internet"]')!.click();
  });
  await expect(page.locator("[data-search-pending]")).toBeVisible();
  await expect(page.locator("[data-search-pending]")).toHaveCount(0, { timeout: 15_000 });
  await page.waitForTimeout(1_000);
  expect(await page.evaluate(() => (window as unknown as { __hoja: string[] }).__hoja)).toHaveLength(1);
});

// Owner 2026-12-23: «el contenedor se hace más pequeño». The skeleton cards have the place and width of the real ones and are never
// taller than the first; the cards keep their height from their first frame; the order filter is there from the tap.
for (const [nombre, ancho, alto] of [["computer", 1440, 900], ["phone", 390, 844]] as const) {
  test(`the skeleton cards and the results are the same size (${nombre})`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.goto("/servicios"); await waitForInteractivePage(page);
    await page.route("**/*", async (r) => { if (r.request().headers()["rsc"]) await new Promise((z) => setTimeout(z, 1500)); await r.continue().catch(() => {}); });
    await page.evaluate(() => {
      const w = window as unknown as { __altos: string[] }; w.__altos = [];
      const mirar = () => {
        const altos = [...document.querySelectorAll(".ccr-search-card-slot")].slice(0, 4).map((e) => Math.round(e.getBoundingClientRect().height)).join();
        if (altos && altos !== w.__altos.at(-1)) w.__altos.push(altos);
        requestAnimationFrame(mirar);
      };
      mirar();
      document.querySelector<HTMLAnchorElement>('a[href="/profesionales/redes-internet"]')!.click();
    });
    const caja = (s: string) => page.evaluate((sel) => {
      const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length);
      const r = e?.getBoundingClientRect(); return r ? { x: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height) } : null;
    }, s);
    await expect(page.locator("[data-search-pending]")).toBeVisible();
    // From the first frame: no blank list before the grey one (owner 2026-12-23).
    expect(await page.evaluate(() => (document.querySelector("[data-search-pending] [data-card-skeleton]") as HTMLElement | null) && [...document.querySelectorAll<HTMLElement>("[data-search-pending] [data-card-skeleton]")].some((e) => e.getClientRects().length > 0 && e.checkVisibility({ opacityProperty: true })))).toBe(true);
    const hueso = await caja("[data-search-pending] [data-card-skeleton]");
    if (ancho > 1023) await expect(page.locator('[data-search-pending] [data-filter-group="sort"]')).toContainText("Más cercanos");
    await expect(page.locator("[data-search-pending]")).toHaveCount(0, { timeout: 15_000 });
    await page.waitForTimeout(700);
    const tarjeta = await caja(".ccr-search-card-slot");
    expect(hueso).not.toBeNull(); expect(tarjeta).not.toBeNull();
    expect({ x: hueso!.x, w: hueso!.w }).toEqual({ x: tarjeta!.x, w: tarjeta!.w });
    expect(hueso!.h).toBeLessThanOrEqual(tarjeta!.h + 8);
    if (ancho > 1023) expect(await page.evaluate(() => (window as unknown as { __altos: string[] }).__altos)).toHaveLength(1);
  });
}

test("a search from the home shows the loading frame at once", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/"); await waitForInteractivePage(page);
  await page.route("**/*", async (r) => { if (r.request().headers()["rsc"]) await new Promise((z) => setTimeout(z, 2000)); await r.continue().catch(() => {}); });
  const campo = page.locator("main input[placeholder]:visible").first();
  await campo.fill("electricista"); await campo.press("Enter");
  await expect(page.locator("[data-search-pending]")).toBeVisible({ timeout: 1000 });
  // The bar already says what is being searched.
  expect(await page.locator("[data-search-pending] input").evaluateAll((l) => l.map((e) => (e as HTMLInputElement).value).join("|"))).toMatch(/electric/i);
});

test("the small copy of an older photo, and the way back to the original", () => {
  const vieja = "https://assets.contratacr.com/contratacr/portfolio/u/1-a.jpg";
  expect(fotoDeFicha(vieja)).toBe(vieja + ".sm.webp");
  expect(originalDeMiniatura(vieja + ".sm.webp")).toBe(vieja);
  expect(fotoDeFicha(vieja + ".sm.webp")).toBe(vieja + ".sm.webp");
  expect(fotoDeFicha("https://assets.contratacr.com/contratacr/portfolio/u/1-a.lg.webp")).toBe("https://assets.contratacr.com/contratacr/portfolio/u/1-a.sm.webp");
  expect(fotoDeFicha("https://otro.com/a.jpg")).toBe("https://otro.com/a.jpg");
});
