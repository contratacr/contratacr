import { expect, test, type Page } from "playwright/test";
import { gotoOK, loginAs } from "./helpers";
import { canRunSeededRegression, E2E_USERS } from "./seed";

/** El asistente solo guía (25-dic-2026): de la cotización, el currículum y la carta da el botón de su herramienta, sin llenar nada. */
test.describe("Asistente: documentos en su herramienta", () => {
  test.skip(!canRunSeededRegression(), "Necesita la base local con cuentas de prueba.");
  const decir = async (page: Page, texto: string) => {
    const enviar = page.locator("[data-assistant-form] button[type=submit]");
    await expect(async () => {
      await page.locator("[data-assistant-form] textarea").fill(texto);
      await expect(enviar).toBeEnabled({ timeout: 1_000 });
    }).toPass({ timeout: 30_000 });
    const respuesta = page.waitForResponse((r) => r.url().includes("/api/asistente") && r.request().method() === "POST");
    await enviar.click();
    await respuesta;
  };
  test("cada pedido de documento lleva a su herramienta y no arma nada", async ({ page }) => {
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
    for (const [pedido, boton, destino] of [
      ["Hágame una cotización para Rosa Mora: 3 tomas a 15 mil cada una", "Ir a Cotizaciones", /cotizar|tab=quotes/],
      ["Quiero hacer mi currículum", "Hacer mi currículum", /tab=cv/],
      ["Hágame una carta de presentación para el puesto de recepcionista", "Hacer mi carta", /tab=carta/],
    ] as const) {
      await gotoOK(page, "/asistente");
      const nuevo = page.locator("[data-assistant-new]");
      if (await nuevo.isVisible().catch(() => false)) await nuevo.click();
      await decir(page, pedido);
      await expect(page.locator("[data-asistente-confirm]")).toHaveCount(0);
      await page.getByRole("button", { name: boton, exact: true }).last().click();
      await expect(page).toHaveURL(destino);
    }
  });
});
