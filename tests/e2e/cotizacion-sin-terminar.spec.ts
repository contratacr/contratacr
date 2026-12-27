import { expect, test, type Page } from "playwright/test";
import { gotoOK, loginAs, waitForInteractivePage } from "./helpers";
import { canRunSeededRegression, E2E_USERS } from "./seed";

/** This device keeps ONE unfinished quote: starting another asks first, so it is never lost without a warning (27-dic-2026). */
const PANEL = "/dashboard/profesional?tab=quotes";
const cliente = (page: Page) => page.getByLabel(/^Nombre/).first();
const guardado = (page: Page) => page.evaluate(() => Object.entries(localStorage).find(([k]) => k.startsWith("ccr:cotizacion-borrador:"))?.[1] ?? "");

async function dejarUnaSinTerminar(page: Page) {
  await gotoOK(page, PANEL);
  await waitForInteractivePage(page);
  await page.getByTestId("cotizacion-nueva").first().click();
  if (await page.getByTestId("cotizacion-manual").isVisible().catch(() => false)) await page.getByTestId("cotizacion-manual").click();
  await cliente(page).fill("Cliente a medias");
  await expect.poll(() => guardado(page)).toContain("Cliente a medias");
}

test.describe("@seeded cotización sin terminar", () => {
  test.skip(!canRunSeededRegression(), "Necesita las cuentas de regresión.");
  test.beforeEach(async ({ page }) => {
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
    await dejarUnaSinTerminar(page);
  });

  test("Nueva cotización pregunta; cerrar no borra, continuar la trae y empezar otra la descarta", async ({ page }) => {
    await gotoOK(page, PANEL);
    await waitForInteractivePage(page);
    await expect(page.getByTestId("cotizacion-sin-terminar")).toBeVisible();
    await page.getByTestId("cotizacion-nueva").first().click();
    const pregunta = page.getByTestId("cotizacion-antes-de-otra");
    await expect(pregunta).toContainText("Cliente a medias");
    // In the app this small window keeps its own height: it used to fill the whole screen (27-dic-2026).
    await page.evaluate(() => document.documentElement.classList.add("ccr-native-app"));
    const alto = await page.getByRole("dialog").filter({ has: pregunta }).evaluate((e) => e.getBoundingClientRect().height / innerHeight);
    expect(alto).toBeLessThan(0.6);
    await page.evaluate(() => document.documentElement.classList.remove("ccr-native-app"));
    await page.keyboard.press("Escape");
    await expect(pregunta).toHaveCount(0);
    expect(await guardado(page)).toContain("Cliente a medias");

    await page.getByTestId("cotizacion-nueva").first().click();
    await page.getByTestId("cotizacion-seguir-pendiente").click();
    await expect(cliente(page)).toHaveValue("Cliente a medias");

    await gotoOK(page, PANEL);
    await waitForInteractivePage(page);
    await expect(page.getByTestId("cotizacion-sin-terminar")).toBeVisible();
    await page.getByTestId("cotizacion-nueva").first().click();
    await page.getByTestId("cotizacion-empezar-otra").click();
    expect(await guardado(page)).toBe("");
  });

  test("un enlace que abre el formulario también pregunta", async ({ page }) => {
    await gotoOK(page, `${PANEL}&nueva=1`);
    await page.getByTestId("cotizacion-seguir-pendiente").click();
    await expect(cliente(page)).toHaveValue("Cliente a medias");
  });
});
