import { test, expect } from "playwright/test";
import { E2E_USERS } from "./seed";
import { gotoOK } from "./helpers";

// Cookie notice and fixed bars on phones (2026-11-30). On a first visit the notice opens as a bottom sheet; the
// profile's fixed contact strip (WhatsApp / Agendar / Llamar) must stay visible and clickable, and must not move
// when the notice opens or closes. The notice sits above the strip (globals.css, .ccr-aviso-cookies).
test.describe("cookie notice above the fixed contact strip", () => {
  test.beforeEach(({}, info) => test.skip(!/mobile/.test(info.project.name), "Phones only: on computers the notice is a side box."));
  for (const locale of ["es", "en"] as const) test(`first visit to a profile: the strip stays usable (${locale})`, async ({ page }, info) => {
    // First visit: no stored choice (the suite stores a refusal for every page; only once, so "Continuar" sticks).
    await page.addInitScript(() => {
      if (sessionStorage.getItem("cookie-strip-fixture")) return;
      sessionStorage.setItem("cookie-strip-fixture", "1");
      for (const purpose of ["analytics", "advertising"]) localStorage.removeItem(`contratacr:consent:${purpose}:v1`);
    });
    await gotoOK(page, `${locale === "en" ? "/en" : ""}/profesionales/${E2E_USERS.professional.slug}`);
    const notice = page.locator("[data-cookie-banner]");
    const strip = page.locator(".ccr-barra-fija").filter({ visible: true }).first();
    await expect(notice).toBeVisible();
    await expect(strip).toBeVisible();
    const action = strip.locator("a, button").filter({ visible: true }).first();
    await expect(action).toBeVisible();
    // Actionability without clicking: Playwright refuses when another element (the notice) would receive the click.
    await action.click({ trial: true });
    const [n, s] = [(await notice.boundingBox())!, (await strip.boundingBox())!];
    expect(n.y + n.height).toBeLessThanOrEqual(s.y + 1);
    const viewport = page.viewportSize()!;
    expect(s.y + s.height).toBeLessThanOrEqual(viewport.height + 1);
    await page.screenshot({ path: info.outputPath(`notice-over-strip-${locale}.png`) });
    await notice.locator("[data-cookie-continue]").click();
    await expect(notice).toHaveCount(0);
    // The strip did not move: it was at the bottom the whole time.
    await expect.poll(async () => Math.round((await strip.boundingBox())!.y)).toBe(Math.round(s.y));
    await action.click({ trial: true });
  });
});

// The notice never hides the page (Isaac, 2026-11-30): while it is open the end of the page keeps a reserve as tall as
// the notice, so the footer can be scrolled above it and tapped (phones: bottom sheet; computers: side box).
test("while the notice is open, the end of the page scrolls above it and stays clickable", async ({ page }) => {
  await page.addInitScript(() => {
    for (const purpose of ["analytics", "advertising"]) localStorage.removeItem(`contratacr:consent:${purpose}:v1`);
  });
  await gotoOK(page, "/privacidad");
  const notice = page.locator("[data-cookie-banner]");
  await expect(notice).toBeVisible();
  // 2026-12-11 (owner): only phones reserve space under the full-width notice; from 640 px it is a small corner card and a
  // reserve left a white band across the page.
  const phone = (page.viewportSize()?.width ?? 1280) < 640;
  await expect(page.locator("[data-cookie-banner-reserve]")).toHaveCount(phone ? 1 : 0);
  if (phone) {
    await page.evaluate(() => window.scrollTo(0, document.scrollingElement!.scrollHeight));
    const last = page.locator("footer a[href]").filter({ visible: true }).last();
    await expect.poll(async () => {
      const [n, l] = [await notice.boundingBox(), await last.boundingBox()];
      return Boolean(n && l && l.y + l.height <= n.y + 1);
    }).toBe(true);
    // Actionability without clicking: Playwright refuses when the notice would receive the click.
    await last.click({ trial: true });
  }
  await notice.locator("[data-cookie-continue]").click();
  await expect(notice).toHaveCount(0);
  await expect(page.locator("[data-cookie-banner-reserve]")).toHaveCount(0);
});
