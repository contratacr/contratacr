import { test, expect } from "playwright/test";
import { gotoOK, waitForInteractivePage } from "./helpers";

// The notice never hides the page (Isaac, 2026-11-30): while it is open the end of the page keeps a reserve as tall as
// the notice, so the footer can be scrolled above it and tapped (phones: bottom sheet; computers: side box).
test("while the notice is open, the end of the page scrolls above it and stays clickable", async ({ page }) => {
  await page.addInitScript(() => {
    for (const purpose of ["analytics", "advertising"]) localStorage.removeItem(`contratacr:consent:${purpose}:v1`);
  });
  await gotoOK(page, "/privacidad");
  // Hydration resets the scroll position; scroll to the end only once the page is interactive.
  await waitForInteractivePage(page);
  const notice = page.locator("[data-cookie-banner]");
  await expect(notice).toBeVisible();
  await expect(page.locator("[data-cookie-banner-reserve]")).toHaveCount(1);
  await page.evaluate(() => window.scrollTo(0, document.scrollingElement!.scrollHeight));
  const last = page.locator("footer a[href]").filter({ visible: true }).last();
  await expect.poll(async () => {
    const [n, l] = [await notice.boundingBox(), await last.boundingBox()];
    return Boolean(n && l && l.y + l.height <= n.y + 1);
  }).toBe(true);
  // Actionability without clicking: Playwright refuses when the notice would receive the click.
  await last.click({ trial: true });
  await notice.locator("[data-cookie-continue]").click();
  await expect(notice).toHaveCount(0);
  await expect(page.locator("[data-cookie-banner-reserve]")).toHaveCount(0);
});
