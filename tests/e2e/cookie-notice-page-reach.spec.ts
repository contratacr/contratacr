import { test, expect } from "playwright/test";
import { gotoOK, waitForInteractivePage } from "./helpers";

// The notice never hides the page (Isaac, 2026-11-30): on phones, while it is open, the end of the page keeps a reserve as
// tall as the notice, so the footer can be scrolled above it and tapped. From 640 px it is a small card in a corner with no
// reserve (owner 2026-12-11: the block left a white band): there every link of the footer can be reached beside or above it.
test("while the notice is open, the end of the page scrolls above it and stays clickable", async ({ page }) => {
  await page.addInitScript(() => {
    for (const purpose of ["analytics", "advertising"]) localStorage.removeItem(`contratacr:consent:${purpose}:v1`);
  });
  await gotoOK(page, "/privacidad");
  // Hydration resets the scroll position; scroll to the end only once the page is interactive.
  await waitForInteractivePage(page);
  const notice = page.locator("[data-cookie-banner]");
  await expect(notice).toBeVisible();
  const ancha = page.viewportSize()!.width >= 640;
  await expect(page.locator("[data-cookie-banner-reserve]")).toHaveCount(ancha ? 0 : 1);
  await page.evaluate(() => window.scrollTo(0, document.scrollingElement!.scrollHeight));
  if (ancha) {
    const caja = (await notice.boundingBox())!;
    expect(caja.width).toBeLessThanOrEqual(400);
    expect(caja.height).toBeLessThanOrEqual(page.viewportSize()!.height / 2);
    // Each link, somewhere on the way down, is free of the notice.
    for (const enlace of await page.locator("footer a[href]").filter({ visible: true }).all()) {
      await enlace.evaluate((el) => window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - window.innerHeight / 4));
      await enlace.click({ trial: true });
    }
    await notice.locator("[data-cookie-continue]").click();
    await expect(notice).toHaveCount(0);
    return;
  }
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
