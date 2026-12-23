import { expect, test } from "playwright/test";
import { gotoOK } from "./helpers";

// «Publicar solicitud», step 1: «N profesionales de este servicio recibirán su solicitud» arrives after each choice. Its line
// did not exist until then, so the options moved down under the finger, and up and down again on the next choice.
for (const prefijo of ["", "/en"]) {
  test(`${prefijo || "/es"}: the options do not move when the count arrives`, async ({ page }) => {
    let pedidas = 0;
    await page.route("**/api/projects?role=destinatarios**", async (ruta) => { pedidas += 1; await new Promise((r) => setTimeout(r, 500)); await ruta.fulfill({ json: { total: 7 } }); });
    await gotoOK(page, `${prefijo}/publicar-solicitud`);
    const opciones = page.locator("[data-publicar-paso]").getByRole("radio");
    await expect(opciones.first()).toBeVisible();
    await page.waitForTimeout(1500);
    const alto = async () => Math.round((await opciones.nth(1).boundingBox())!.y);
    const antes = await alto();
    for (const k of [1, 2]) {
      await opciones.nth(k).click();
      expect(await alto()).toBe(antes);
      await expect(page.locator("[data-destinatarios]")).toContainText("7");
      expect(await alto()).toBe(antes);
    }
    expect(pedidas).toBeGreaterThan(0);
  });
}

// First visit: the notice sits above the footer; «Siguiente» was under it.
test("the cookies notice leaves «Siguiente» free", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1280) >= 640, "On computers the notice is a corner card.");
  await page.addInitScript(() => { for (const p of ["analytics", "advertising"]) localStorage.removeItem(`contratacr:consent:${p}:v1`); });
  await gotoOK(page, "/publicar-solicitud?categoria=plomeria");
  await expect(page.locator("[data-cookie-banner]")).toBeVisible();
  await expect(page.locator("[data-publicar-siguiente]")).toBeEnabled();
  await page.locator("[data-publicar-siguiente]").click({ trial: true, timeout: 5000 });
});
