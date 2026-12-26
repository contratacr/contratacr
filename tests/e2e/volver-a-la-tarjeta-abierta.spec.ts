import { expect, test } from "playwright/test";
import { blockThirdParty, gotoOK, loginAs, waitForInteractivePage } from "./helpers";
import { E2E_USERS } from "./seed";

// The rows of this test are its own answer to the page's request: nothing is written.
test.use({ serviceWorkers: "block" });
test.setTimeout(120_000);

// 2026-12-26: a list opened at one of its cards (`?project=`) slid to that card again each time the person came back to it.
test("@seeded volver a mis solicitudes no vuelve a deslizar la lista hasta la tarjeta del enlace", async ({ page, isMobile }) => {
  test.skip(!isMobile, "The app is a phone screen.");
  test.skip(!process.env.E2E_TEST_PASSWORD, "Requires the client account of the tests.");
  await blockThirdParty(page);
  await page.addInitScript(() => {
    const w = window as unknown as { __deslizadas: string[] };
    w.__deslizadas = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (...a) { w.__deslizadas.push(this.id); return original.apply(this, a); };
  });
  const fila = (n: number) => ({ id: `aaaaaaa${n}-0000-4000-8000-000000000000`, title: `Solicitud de prueba ${n}`, description: "Reparar una fuga.", status: "open", created_at: new Date().toISOString(), allow_direct_contact: true });
  const filas = Array.from({ length: 8 }, (_, i) => fila(i + 1));
  await page.route("**/api/projects?role=client", (r) => r.fulfill({ json: { projects: filas } }));
  await loginAs(page, E2E_USERS.client.email, E2E_USERS.client.password);
  await gotoOK(page, `/dashboard/profesional?tab=sent_projects&project=${filas[5].id}`);
  await waitForInteractivePage(page);
  const tarjeta = page.locator(`#project-${filas[5].id}`);
  const deslizadas = () => page.evaluate(() => (window as unknown as { __deslizadas: string[] }).__deslizadas.filter((id) => id.startsWith("project-")).length);
  await expect.poll(deslizadas, { message: "the link did not take the person to its card", timeout: 20_000 }).toBeGreaterThan(0);
  const ver = tarjeta.locator('a[href*="/solicitudes/"]').first();
  await expect(ver).toBeVisible();
  const antes = await deslizadas();
  await ver.click();
  await expect(page).toHaveURL(/\/solicitudes\//);
  await page.waitForTimeout(800);
  await page.evaluate(() => history.back());
  await expect(page).toHaveURL(/tab=sent_projects/);
  await expect(ver, "the card came back closed").toBeVisible();
  await page.waitForTimeout(800);
  expect(await deslizadas(), "the list was moved again").toBe(antes);
});
