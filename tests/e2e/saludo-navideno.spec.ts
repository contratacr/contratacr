import { test, expect, type Page } from "playwright/test";
import { waitForInteractivePage } from "./helpers";

// Saludo de Navidad (dueño, 2026-12-23): ventana con el árbol en la portada, solo el 24 y el 25 (hora de Costa Rica) y una sola vez.
async function portada(page: Page, fecha: string) {
  // The greeting stays away from automated browsers so it does not cover other tests; here it is what is being tested.
  await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
  await page.clock.install({ time: new Date(fecha) });
  await page.goto("/");
  await waitForInteractivePage(page);
  const cookies = page.locator("[data-cookie-banner]").getByRole("button").first();
  if (await cookies.isVisible().catch(() => false)) await cookies.click();
}
const saludo = (page: Page) => page.locator("[data-saludo-navideno]");

test("sale el 24, se cierra y no vuelve", async ({ page }) => {
  await portada(page, "2026-12-24T15:00:00Z");
  await page.clock.runFor(8_000);
  await expect(saludo(page)).toBeVisible();
  const caja = (await saludo(page).boundingBox())!, alto = page.viewportSize()!.height;
  expect(caja.y).toBeGreaterThanOrEqual(0);
  expect(caja.y + caja.height).toBeLessThanOrEqual(alto);
  // Sin gorro ni nieve desde el 30-dic-2026 (dueño, src/lib/navidad.ts): la página no está en temporada y el logo sale solo.
  await expect(page.locator("html")).not.toHaveAttribute("data-navidad");
  await expect(saludo(page).locator(".ccr-gorro-navidad")).toBeHidden();
  await expect(page.locator(".ccr-gorro-navidad").filter({ visible: true })).toHaveCount(0);
  await expect(page.locator(".nieve-navidena, .nieve-copo")).toHaveCount(0);
  await saludo(page).getByRole("button", { name: "¡Felices fiestas!" }).click();
  await expect(saludo(page)).toHaveCount(0);
  await page.reload(); await waitForInteractivePage(page); await page.clock.runFor(8_000);
  await expect(saludo(page)).toHaveCount(0);
});

for (const fecha of ["2026-12-24T05:00:00Z", "2026-12-26T07:00:00Z"]) test(`no sale fuera de esos días (${fecha})`, async ({ page }) => {
  await portada(page, fecha);
  await page.clock.runFor(8_000);
  await expect(saludo(page)).toHaveCount(0);
});

test("atrás cierra la ventana y se queda en la portada", async ({ page }) => {
  // WebKit skips an entry added without a tap (cerrar-con-atras.ts), and this window opens on its own.
  test.skip(test.info().project.name.startsWith("webkit"), "On iPhone the entry waits for the first tap.");
  await portada(page, "2026-12-24T15:00:00Z");
  await page.clock.runFor(8_000);
  await expect(saludo(page)).toBeVisible();
  await page.goBack();
  await expect(saludo(page)).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe("/");
});
