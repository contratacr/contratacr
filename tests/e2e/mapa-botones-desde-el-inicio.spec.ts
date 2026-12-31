import { test, expect, type Page, type Route } from "playwright/test";
import { directoryEnabled, isMobileProject } from "./helpers";

// Owner report 2026-12-31 (iPhone): «el mapa dura mucho en cargar y duran aún más los botones Buscar en esta zona y el
// de ir a donde yo estoy». The two buttons only mounted after the map had loaded AND the person had moved it. They are
// now painted with the map's box in the server's HTML, and a tap made before the map is ready is kept and answered.

// The page's own scripts are held back, so it stays exactly as the server painted it: no React, no map library.
async function retenerScripts(page: Page) {
  const retenidos: Route[] = [];
  let libre = false;
  await page.route(/\/_next\/static\/.*\.js(\?.*)?$/, (route) => (libre ? route.continue() : void retenidos.push(route)));
  return async () => {
    libre = true;
    await Promise.all(retenidos.splice(0).map((route) => route.continue()));
  };
}

const caja = async (page: Page, selector: string) => {
  const b = await page.locator(`${selector}:visible`).last().boundingBox();
  return b && [b.x, b.y, b.width, b.height].map(Math.round);
};

const PANTALLAS = [
  { nombre: "professionals", ruta: "/profesionales", area: /[?&]n=-?\d/, soloDirectorio: false },
  { nombre: "a section of places", ruta: "/restaurantes?province=San%20Jos%C3%A9", area: /[?&]bbox=-?\d/, soloDirectorio: true },
];

test.use({ serviceWorkers: "block", permissions: ["geolocation"], geolocation: { latitude: 9.9325, longitude: -84.08 } });

for (const { nombre, ruta, area, soloDirectorio } of PANTALLAS) {
  test(`${nombre}: both map buttons are there before the map, and an early tap is answered`, async ({ page, request }, testInfo) => {
    test.skip(!isMobileProject(testInfo), "The two buttons over the map are the phone layout.");
    if (soloDirectorio) test.skip(!(await directoryEnabled(request)), "Business sections exist only with the directory on.");
    await page.setViewportSize({ width: 390, height: 844 });
    const soltar = await retenerScripts(page);
    await page.goto(ruta, { waitUntil: "commit" });

    // A slow document draws the loading frame first, with its own two buttons: the ones on screen count.
    const zona = page.locator("[data-search-this-area]:visible").last();
    const ubicacion = page.locator("[data-locate-me]:visible").last();
    await expect(zona).toBeVisible();
    await expect(ubicacion).toBeVisible();
    await expect(page.locator(".maplibregl-canvas")).toHaveCount(0);
    // Styles may still be arriving: the place is taken once the pill is where the style sheet puts it.
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    await expect.poll(() => caja(page, "[data-locate-me]").then((b) => b?.[2])).toBe(36);
    const antes = [await caja(page, "[data-search-this-area]"), await caja(page, "[data-locate-me]")];

    // Tapped while nothing is listening yet.
    await ubicacion.click();
    await zona.click();
    await soltar();

    // Both are answered once the map is ready: the search of the visible area, and the blue dot where the person is.
    await expect(page).toHaveURL(area, { timeout: 45_000 });
    await expect(page.locator(".ccr-user-dot")).toHaveCount(1, { timeout: 30_000 });
    expect(await page.evaluate(() => Object.values((window as unknown as { __ccrMapa?: Record<string, { atendido?: boolean }> }).__ccrMapa ?? {}).map((p) => !!p.atendido)), "no tap is left waiting").toEqual([true, true]);
    await expect(zona).toBeEnabled({ timeout: 30_000 });
    await expect(zona).toBeVisible();
    expect([await caja(page, "[data-search-this-area]"), await caja(page, "[data-locate-me]")], "the buttons never move").toEqual(antes);
  });
}

for (const { nombre, ruta, soloDirectorio } of PANTALLAS) {
  test(`${nombre}: the first framing leaves no pin under the two buttons`, async ({ page, request }, testInfo) => {
    test.skip(!isMobileProject(testInfo), "The two buttons over the map are the phone layout.");
    if (soloDirectorio) test.skip(!(await directoryEnabled(request)), "Business sections exist only with the directory on.");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.context().clearPermissions();
    await page.goto(ruta);
    await expect(page.locator("[data-mapa-pintado]")).toHaveCount(1, { timeout: 45_000 });
    const tapados = await page.evaluate(() => {
      const botones = [...document.querySelectorAll<HTMLElement>(".ccr-search-area-pill button")].map((b) => b.getBoundingClientRect()).filter((b) => b.height > 0);
      return [...document.querySelectorAll<HTMLElement>(".ccr-pin")].map((p) => p.getBoundingClientRect())
        .filter((p) => botones.some((b) => p.left < b.right && p.right > b.left && p.top < b.bottom && p.bottom > b.top)).length;
    });
    expect(tapados, "pins under the buttons").toBe(0);
  });
}

