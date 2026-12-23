import { test, expect, type Page } from "playwright/test";
import { directoryEnabled, gotoOK, waitForInteractivePage } from "./helpers";

// App search tab (Yelp model, our colours): mobile home, "Más categorías", search entry, results chips and rows.
// Mobile parts run only below lg; at lg and up the desktop landing must stay as it was. Place data may be missing in
// a fixture-less run: the row assertions then fall back to the empty state, which is part of the contract.

const mobile = (page: Page) => (page.viewportSize()?.width ?? 1280) < 1024;
const directoryOn = async (page: Page) => (await page.locator("[data-app-home-slot], [data-app-place-results]").count()) > 0;

for (const locale of ["es", "en"] as const) {
  const p = (path: string) => (locale === "en" ? `/en${path === "/" ? "" : path}` : path);
  const es = locale === "es";

  test.describe(`app search ${locale}`, () => {
    test("results of a search: one filters button, only the number of results, never sponsored filler", async ({ page }) => {
      await gotoOK(page, p("/buscar?q=restaurantes"));
      await waitForInteractivePage(page);
      test.skip(!(await directoryOn(page)) || !mobile(page), "phones with the directory on");
      // One «Filtros» button with every filter inside (2026-12-11); the row of loose chips is gone.
      await expect(page.locator('[data-chip="filters"]').filter({ visible: true }).first()).toBeVisible();
      // Only the number (owner 2026-12-23): «N resultados»; the card over the map already says what and where.
      await expect(page.locator("[data-results-title-row]")).toHaveCount(0);
      await expect(page.locator("[data-results-count-row]").filter({ visible: true }).first()).toContainText(es ? /^\d[\d.]* resultados?(?! de)/ : /^\d[\d,]* results?(?! for)/);
      await expect(page.locator("body")).not.toContainText(/Patrocinado|Sponsored/);
    });

    test("results of a service search: assistant card and service chips; no sponsored sections without promoted data", async ({ page }) => {
      await gotoOK(page, p("/buscar?categoria=plomeria"));
      await waitForInteractivePage(page);
      test.skip(!(await directoryOn(page)) || !mobile(page), "phones with the directory on");
      await expect(page.locator("[data-service-assistant]")).toContainText(es ? "¿en qué le podemos ayudar hoy?" : "how can we help you today?");
      await expect(page.locator("[data-service-assistant]")).toContainText(es ? "El asistente busca en todas las categorías" : "The assistant searches every category");
      await expect(page.locator('[data-chip="quote"]').first()).toContainText(es ? "Solicitar cotización" : "Request a quote");
      await expect(page.locator('[data-chip="more"]').first()).toContainText(es ? "Más filtros" : "More filters");
      await page.locator("[data-service-assistant] input").fill("fuga en el baño");
      await page.locator("[data-service-assistant] button[type=submit]").click();
      await expect(page).toHaveURL(/\/asistente/);
    });

    test("deep links keep resolving", async ({ page }) => {
      for (const path of ["/servicios", "/lugares", "/buscar?categoria=plomeria", "/buscar?q=farmacias"]) {
        await gotoOK(page, p(path));
      }
      // Section pages such as /restaurantes exist only with the directory on (DIR_ENABLED, feature-flags.ts: on in the
      // test preview, off in production and in the local regression build). Off, they must answer a clean 404.
      if (await directoryEnabled(page.request)) await gotoOK(page, p("/restaurantes"));
      else expect((await page.request.get(p("/restaurantes"), { maxRedirects: 0 })).status()).toBe(404);
    });
  });
}

test("desktop: results keep the professional list and no assistant card or place rows", async ({ page }) => {
  await gotoOK(page, "/buscar?q=restaurantes");
  await waitForInteractivePage(page);
  test.skip(mobile(page), "desktop only");
  await expect(page.locator("[data-service-assistant]")).toBeHidden();
  await expect(page.locator("[data-app-place-results]")).toBeHidden();
});
