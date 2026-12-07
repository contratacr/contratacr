import { test, expect } from "playwright/test";
import { readFileSync } from "node:fs";
import { gotoOK, waitForInteractivePage } from "./helpers";

// iPhone Safari «Agregar mi empresa» scroll glitch: the page root used min-h-dvh, and Safari changes dvh while scrolling
// (toolbar collapse), so the document length changed mid-scroll and the page fought the finger. The root now uses svh
// (constant). Emulated viewports cannot tell svh from dvh, so the source is also guarded.
test("add-my-business root does not use a dynamic viewport height", () => {
  expect(readFileSync("src/components/directory/business-signup.tsx", "utf8")).not.toMatch(/min-h-dvh|100dvh/);
});

test("add-my-business page scrolls natively and the document length does not follow the browser toolbar", async ({ page }) => {
  await page.addInitScript(() => {
    for (const purpose of ["analytics", "advertising"]) localStorage.removeItem(`contratacr:consent:${purpose}:v1`);
  });
  await page.setViewportSize({ width: 390, height: 664 });
  await gotoOK(page, "/registro/empresa");
  await waitForInteractivePage(page);
  await expect(page.locator("[data-business-signup]")).toBeVisible();
  await expect(page.locator("[data-cookie-banner-reserve]")).toHaveCount(1);
  const height = () => page.locator("[data-cookie-banner-reserve]").evaluate(el => el.getBoundingClientRect().height);
  const before = await height();
  const ys: number[] = [];
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => window.scrollBy(0, 40));
    await page.waitForTimeout(60);
    // The toolbar collapsing grows the viewport mid-scroll.
    if (i === 2) await page.setViewportSize({ width: 390, height: 750 });
    ys.push(await page.evaluate(() => window.scrollY));
    expect(Math.abs((await height()) - before), "scroll reserve follows the toolbar").toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({ width: 390, height: 664 });
  const total = await page.evaluate(() => document.scrollingElement!.scrollHeight - window.innerHeight);
  await page.evaluate(() => window.scrollTo(0, document.scrollingElement!.scrollHeight));
  await expect.poll(() => page.evaluate(() => Math.ceil(window.scrollY))).toBeGreaterThanOrEqual(total - 1);
  for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeGreaterThanOrEqual(ys[i - 1]!);
  expect(ys[ys.length - 1]).toBeGreaterThan(0);
  
});
