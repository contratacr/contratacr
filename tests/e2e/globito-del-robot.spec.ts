import { expect, test, type Page } from "playwright/test";
import { gotoOK, isMobileProject, resetAuth } from "./helpers";

// Owner 2026-12-27: on a computer the corner robot offers something for the page, once per visit; closing it rests it 30 days.
/** The cookie notice is a window too: the robot waits until the person closes it. */
async function sinAvisoDeCookies(page: Page) {
  const seguir = page.getByRole("button", { name: "Continuar", exact: true });
  if (await seguir.isVisible()) await seguir.click();
  await expect(seguir).toHaveCount(0);
}

test.describe("what the corner robot offers", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(isMobileProject(testInfo), "computers only");
    await resetAuth(page);
    await page.route("**/api/asistente", (route) => route.fulfill({ json: { replies: [{ kind: "answer", text: "Respuesta de prueba.", action: "answer" }] } }));
    await page.clock.install();
  });

  test("waits, shows once per visit and opens the assistant with the question", async ({ page }) => {
    await gotoOK(page, "/empleos");
    await expect(page.locator("[data-asistente-boton]")).toBeVisible();
    const globito = page.locator("[data-globito-del-robot]");
    await expect(globito).toHaveCount(0);
    await sinAvisoDeCookies(page);
    await page.clock.runFor(16_000);
    await expect(globito).toContainText("¿Le ayudo con su currículum?");
    const robot = (await page.locator("[data-asistente-boton]").boundingBox())!;
    const caja = (await globito.boundingBox())!;
    expect(caja.x + caja.width).toBeLessThanOrEqual(robot.x + 4);
    await globito.getByRole("button", { name: "¿Le ayudo con su currículum?" }).click();
    await page.clock.runFor(2_000);
    const dialog = page.getByRole("dialog", { name: "Asistente ContrataCR" });
    await expect(dialog).toContainText("Quiero hacer mi currículum");
    await expect(globito).toHaveCount(0);
    await gotoOK(page, "/promociones");
    await page.clock.runFor(31_000);
    await expect(globito).toHaveCount(0);
  });

  test("never while the person writes, and closing it leaves it out of the next visit", async ({ page }) => {
    await gotoOK(page, "/promociones");
    await expect(page.locator("[data-asistente-boton]")).toBeVisible();
    await sinAvisoDeCookies(page);
    await page.evaluate(() => { const campo = document.createElement("input"); campo.id = "campo-de-prueba"; document.body.append(campo); campo.focus({ preventScroll: true }); });
    const globito = page.locator("[data-globito-del-robot]");
    await page.clock.runFor(31_000);
    await expect(globito).toHaveCount(0);
    await page.evaluate(() => document.getElementById("campo-de-prueba")!.remove());
    await page.clock.runFor(16_000);
    await expect(globito).toBeVisible();
    await globito.getByRole("button", { name: "Cerrar sugerencia" }).click();
    await expect(globito).toHaveCount(0);
    await page.evaluate(() => window.sessionStorage.removeItem("ccr:robot-globito"));
    await gotoOK(page, "/empleos");
    await page.clock.runFor(31_000);
    await expect(globito).toHaveCount(0);
  });
});
