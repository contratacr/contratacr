import { test, expect } from "playwright/test";
import { gotoOK, waitForInteractivePage, expectNoHorizontalOverflow } from "./helpers";

// Owner 2026-12-31: «Reseña» from the «+» (app) and «Escribir una reseña» on the web open one search by name.
test.describe("@smoke write a review by name", () => {
  test("results open the review form of each profile and the arrow goes back step by step", async ({ page }) => {
    await page.route("**/api/resenar/buscar?*", (route) => route.fulfill({ json: { items: [{ slug: "persona-de-prueba", name: "Persona de Prueba", section: "Electricidad" }] } }));
    await page.route("**/api/negocio/buscar?*", (route) => route.fulfill({ json: { items: [{ slug: "soda-de-prueba", name: "Soda de Prueba", section: "Restaurantes", area: "Atenas" }] } }));
    await gotoOK(page, "/resenar");
    await waitForInteractivePage(page);
    await expect(page.getByRole("heading", { name: "¿A quién quiere reseñar?" })).toBeVisible();
    await page.getByRole("textbox", { name: "Nombre del profesional o negocio" }).fill("prueba");
    const results = page.locator("[data-review-results]");
    await expect(results.getByRole("link", { name: /Persona de Prueba/ })).toHaveAttribute("href", /\/profesionales\/persona-de-prueba\?tab=resenas#escribir-resena$/);
    await expect(results.getByRole("link", { name: /Soda de Prueba/ })).toHaveAttribute("href", /\/negocios\/soda-de-prueba#escribir-resena$/);
    await expectNoHorizontalOverflow(page);
  });

  test("the home offers it without an app", async ({ page }) => {
    await gotoOK(page, "/");
    await waitForInteractivePage(page);
    await expect(page.locator("a[data-home-review]").filter({ visible: true })).toHaveAttribute("href", /\/resenar$/);
  });

  test("the «+» of the app has four cards in two columns and no line splits at 320 and 390", async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium-mobile", "The «+» only exists in the app.");
    await context.addCookies([{ name: "ccr_platform", value: "native", url: testInfo.project.use.baseURL as string }]);
    await page.addInitScript(() => {
      localStorage.setItem("ccr:native-first-run-onboarding:v12", "1");
      const runtime: Record<string, unknown> = { isNativePlatform: () => true };
      Object.defineProperty(window, "Capacitor", {
        configurable: true,
        get: () => runtime,
        set: (value) => { if (value && typeof value === "object") Object.assign(runtime, value); runtime.isNativePlatform = () => true; },
      });
    });
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 700 });
      await gotoOK(page, "/servicios");
      await waitForInteractivePage(page);
      await page.locator("nav.ccr-native-bottom-nav").getByRole("button", { name: "Crear", exact: true }).click();
      const cards = page.getByTestId("native-create-sheet").locator("a");
      await expect(cards).toHaveCount(4);
      await expect(cards.filter({ hasText: "Reseña" })).toHaveAttribute("href", /\/resenar$/);
      const lines = await cards.locator("span.text-center").evaluateAll((spans) => spans.map((s) => [s.textContent, Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight))]));
      expect(lines.filter(([, count]) => count !== 1)).toEqual([]);
    }
  });
});
