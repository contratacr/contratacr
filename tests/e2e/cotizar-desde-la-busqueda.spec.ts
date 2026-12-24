import { expect, test } from "playwright/test";
import { gotoOK, waitForInteractivePage } from "./helpers";

// Coming from the search of a service, the quote request already knows it: from the card and from the profile opened there
// (owner 2026-12-24). The profile cleans its address when it opens, and the service must survive that.
test("the quote request does not ask for the service that was searched", async ({ page }) => {
  await gotoOK(page, "/profesionales/electricidad");
  await waitForInteractivePage(page);
  const aviso = page.locator("[data-cookie-close]");
  if (await aviso.isVisible()) await aviso.click();
  const perfil = page.locator('.ccr-search-card-slot a[href*="/profesionales/"][href*="from="]').first();
  test.skip((await perfil.count()) === 0, "No electricians in this environment.");
  const pedir = page.getByRole("button", { name: /^Solicitar cotización/ }).filter({ visible: true }).first();
  const destino = (await perfil.getAttribute("href"))!;
  await gotoOK(page, destino);
  await waitForInteractivePage(page);
  await expect.poll(() => new URL(page.url()).search, { message: "the profile cleans its address" }).not.toContain("from=");
  test.skip((await pedir.count()) === 0, "This professional takes no quote requests.");
  await pedir.click();
  const paso = page.getByRole("dialog").filter({ hasText: "Solicitar cotización" });
  await expect(paso).toBeVisible();
  await expect(paso.getByText("¿Qué servicio necesita?")).toHaveCount(0);
});
