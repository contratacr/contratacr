import { readFileSync } from "node:fs";
import { expect, test, type Page } from "playwright/test";
import { gotoOK, loginAs } from "./helpers";
import { canRunSeededRegression, E2E_USERS } from "./seed";

/** El asistente hace la cotización, el currículum y la carta en la conversación y entrega el PDF (22-dic-2026). */
test.describe("Asistente: documentos en PDF", () => {
  test.skip(!canRunSeededRegression(), "Necesita la base local con cuentas de prueba.");
  test.setTimeout(150_000);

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
  const crear = async (page: Page, boton: string) => {
    const respuesta = page.waitForResponse((r) => r.url().includes("/api/asistente") && r.request().method() === "POST");
    await page.locator("[data-asistente-confirm]").last().getByRole("button", { name: boton, exact: true }).click();
    const r = (await (await respuesta).json()) as { ok: boolean; archivo: { url?: string; generar?: { datos: { id: string } } } };
    expect(r.ok).toBe(true);
    const descarga = page.waitForEvent("download");
    await page.locator("[data-asistente-descargar]").last().click();
    const archivo = await descarga;
    expect(archivo.suggestedFilename()).toMatch(/\.pdf$/);
    expect(readFileSync((await archivo.path())!).subarray(0, 5).toString()).toBe("%PDF-");
    return r.archivo.url ?? r.archivo.generar!.datos.id;
  };

  test("la cotización va a su herramienta; currículum y carta se crean y se descargan", async ({ page }) => {
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
    await gotoOK(page, "/asistente");
    const nuevo = page.locator("[data-assistant-new]");
    if (await nuevo.isVisible().catch(() => false)) await nuevo.click();

    // Quotes in the chat are off (ASISTENTE_COTIZACIONES) until their amounts are reliable: the tool opens instead.
    await decir(page, "Hágame una cotización para Rosa Mora: 3 tomas a 15 mil cada una y mano de obra 40 mil, más IVA, WhatsApp 8888-7777, válida 30 días");
    await expect(page.locator("[data-asistente-confirm]")).toHaveCount(0);
    await page.getByRole("button", { name: "Ir a Cotizaciones" }).last().click();
    await expect(page).toHaveURL(/cotizar|tab=quotes|tab=cotizaciones/);
    await gotoOK(page, "/asistente");
    if (await nuevo.isVisible().catch(() => false)) await nuevo.click();

    for (const t of ["Quiero hacer mi currículum", "Cajera", "Cajera en Walmart de 2019 a 2022, atendía clientes", "No, eso es todo", "Omitir", "Excel, cobros", "Omitir"]) await decir(page, t);
    for (let i = 0; i < 3 && !(await page.locator("[data-asistente-confirm]").last().getByRole("button", { name: "Crear currículum" }).isVisible()); i++) await decir(page, "Omitir");
    const cv = await crear(page, "Crear currículum");
    expect((await page.request.get(cv)).status()).toBe(200);

    for (const t of ["Hágame una carta de presentación para el puesto de recepcionista en Hotel Atenas", "Omitir", "Tengo 4 años atendiendo público", "Omitir"]) await decir(page, t);
    await expect(page.locator("[data-asistente-confirm]").last()).toContainText(/puesto de recepcionista en (?:el )?Hotel Atenas/i);
    await crear(page, "Crear carta");
  });
});
