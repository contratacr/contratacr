import { test, expect, type Page } from "playwright/test";
import { waitForInteractivePage } from "./helpers";

// Saludo de Navidad (dueño, 2026-12-23): tarjeta pequeña en la portada, solo el 24 y el 25 (hora de Costa Rica) y una sola vez.
async function portada(page: Page, fecha: string) {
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
  const caja = (await saludo(page).boundingBox())!;
  expect(caja.height).toBeLessThan(130);
  await saludo(page).getByRole("button").click();
  await expect(saludo(page)).toHaveCount(0);
  await page.reload(); await waitForInteractivePage(page); await page.clock.runFor(8_000);
  await expect(saludo(page)).toHaveCount(0);
});

for (const fecha of ["2026-12-24T05:00:00Z", "2026-12-26T07:00:00Z"]) test(`no sale fuera de esos días (${fecha})`, async ({ page }) => {
  await portada(page, fecha);
  await page.clock.runFor(8_000);
  await expect(saludo(page)).toHaveCount(0);
});
