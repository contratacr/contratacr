import { expect, test } from "playwright/test";
import { gotoOK } from "./helpers";

// A result card opens the profile wherever it is tapped, except on its own buttons. The location line of the professionals'
// cards sat above the card's link and swallowed the tap.
test("tapping the location line of a card opens the profile", async ({ page }) => {
  await gotoOK(page, "/profesionales");
  await page.waitForTimeout(1500);
  const cerrar = page.locator("[data-cookie-close]");
  if (await cerrar.isVisible().catch(() => false)) await cerrar.click();
  const linea = page.locator('[data-testid="professional-card-location-row"] > p').filter({ visible: true }).first();
  if (!(await linea.waitFor({ timeout: 10_000 }).then(() => true, () => false))) test.skip(true, "No cards with a location in this database.");
  await linea.scrollIntoViewIfNeeded();
  const caja = (await linea.boundingBox())!;
  await page.mouse.click(caja.x + 30, caja.y + caja.height / 2);
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).not.toBe("/profesionales");
});
