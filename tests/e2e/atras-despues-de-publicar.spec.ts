import { answerGuidedQuestions } from "./guided-request";
import { expect, test } from "playwright/test";
import { blockThirdParty, gotoOK, loginAs, waitForInteractivePage } from "./helpers";
import { E2E_USERS } from "./seed";

// The test answers the publish request itself: nothing is written.
test.use({ serviceWorkers: "block" });
test.setTimeout(120_000);

// 2026-12-26: the request just published opened on top of its form, and back showed the form again, empty.
test("atrás desde la solicitud recién publicada no vuelve al formulario", async ({ page, isMobile }) => {
  test.skip(!isMobile, "The app is a phone screen.");
  test.skip(!process.env.E2E_TEST_PASSWORD, "Requires the client account of the tests.");
  await blockThirdParty(page);
  await loginAs(page, E2E_USERS.client.email, E2E_USERS.client.password);
  await gotoOK(page, "/solicitudes");
  await waitForInteractivePage(page);
  const una = await page.locator('main a[href*="/solicitudes/"]').first().getAttribute("href");
  test.skip(!una, "Needs one published request.");
  const id = una!.split("?")[0].split("/").pop()!;
  await page.route("**/api/projects", (r) => (r.request().method() === "POST" ? r.fulfill({ json: { id, conPropuestas: true, notifiedCount: 2 } }) : r.continue()));
  await gotoOK(page, "/publicar-solicitud?categoria=plomeria&provincia=al");
  await waitForInteractivePage(page);
  const siguiente = page.locator("[data-publicar-siguiente]");
  const publicar = page.locator('button[type="submit"]').filter({ visible: true });
  await expect(siguiente.or(publicar).first()).toBeVisible();
  for (let i = 0; i < 12 && !(await publicar.count()); i++) {
    if (await siguiente.isDisabled()) await answerGuidedQuestions(page);
    await siguiente.click();
    await page.waitForTimeout(400);
  }
  const detalle = page.locator("form textarea").filter({ visible: true }).first();
  if (await detalle.count() && !(await detalle.inputValue())) await detalle.fill("Reparar una fuga en la ducha.");
  await page.locator('form input[type="tel"]').filter({ visible: true }).first().fill("88880000");
  const cedula = page.locator('form input[id*="cedula" i], form input[name*="cedula" i]').filter({ visible: true });
  if (await cedula.count()) await cedula.first().fill("101110111");
  await publicar.first().click();
  await page.locator("[data-published-link]").click();
  await expect(page).toHaveURL(/\/solicitudes\/.+/);
  await page.waitForTimeout(500);
  await page.evaluate(() => history.back());
  await expect(page).not.toHaveURL(/\/solicitudes\/.+/);
  expect(new URL(page.url()).pathname).not.toMatch(/publicar-solicitud/);
});
