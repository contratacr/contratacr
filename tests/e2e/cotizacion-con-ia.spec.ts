import { expect, test } from "playwright/test";
import { gotoOK, loginAs, resetAuth, waitForInteractivePage } from "./helpers";
import { canRunSeededRegression, E2E_USERS } from "./seed";

/** "Nueva cotización": with the assistant or by hand, and the language of the document. */
test.describe("@seeded cotización con IA", () => {
  test.skip(!canRunSeededRegression(), "Necesita las cuentas de regresión.");

  // The assistant only makes quotes with ASISTENTE_COTIZACIONES=on, and /api/quotes says so. Off, that choice would send the
  // person back to this same list, so the editor opens at once.
  test("«Nueva cotización» abre el editor y ofrece el asistente solo si las hace", async ({ page }) => {
    await resetAuth(page);
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
    let conAsistente = false;
    await page.route("**/api/quotes", async (r) => {
      if (r.request().method() !== "GET") return r.continue();
      const respuesta = await r.fetch();
      return r.fulfill({ response: respuesta, json: { ...(await respuesta.json()), conAsistente } });
    });
    const paso = page.locator("[data-form-paso]"), como = page.getByTestId("cotizacion-como"), nueva = page.getByTestId("cotizacion-nueva");
    const abrir = async () => {
      const lista = page.waitForResponse((r) => r.url().endsWith("/api/quotes"));
      await gotoOK(page, "/dashboard/profesional?tab=quotes");
      await waitForInteractivePage(page);
      await lista;
      await expect(nueva).toHaveCount(1, { timeout: 20_000 });
      await nueva.click();
    };
    await abrir();
    await expect(paso).toHaveAttribute("data-form-paso", "cliente");
    await expect(como).toHaveCount(0);
    await page.goBack();
    await expect(paso).toHaveCount(0);
    await expect(nueva).toBeVisible();

    conAsistente = true;
    await abrir();
    await expect(como.getByTestId("cotizacion-con-ia")).toContainText("Hacerla con el asistente");
    await como.getByTestId("cotizacion-manual").click();
    await expect(paso).toHaveAttribute("data-form-paso", "cliente");
    await page.goBack();
    await expect(paso).toHaveCount(0);
    await expect(como).toBeVisible();
    await como.getByTestId("cotizacion-con-ia").click();
    // Computer: the window of the corner, over the same section (owner 2026-12-24). Phone: the full screen.
    if ((page.viewportSize()?.width ?? 0) >= 1024) await expect(page.locator("[data-ai-concierge-dialog]")).toBeVisible({ timeout: 20_000 });
    else await page.waitForURL(/\/asistente/);
  });

  test("the quote starts in the app's language and only the document changes to English", async ({ page }) => {
    await resetAuth(page);
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
    await gotoOK(page, "/dashboard/profesional?tab=quotes&nueva=1");
    await waitForInteractivePage(page);
    const manual = page.getByTestId("cotizacion-manual");
    const paso = page.locator("[data-form-paso]");
    await expect(manual.or(paso).first()).toBeVisible({ timeout: 20_000 });
    if (await manual.isVisible()) await manual.click();
    const editor = page.getByRole("dialog").filter({ hasText: "Nueva cotización" });
    const siguiente = editor.locator("[data-pasos-siguiente]");
    await expect(editor.getByTestId("cotizacion-ia"), "the free-text box is gone").toHaveCount(0);
    await editor.getByRole("textbox", { name: "Nombre" }).fill("María");
    await siguiente.click();
    await editor.getByLabel("Descripción").first().fill("Cambiar tomas");
    await editor.getByLabel(/Precio/).first().fill("45000");
    await siguiente.click();
    await expect(paso).toHaveAttribute("data-form-paso", "condiciones");
    await expect(editor.locator('[data-idioma-documento="es"]')).toHaveAttribute("aria-checked", "true");
    await editor.locator('[data-idioma-documento="en"]').click();
    let enviado: Record<string, unknown> = {};
    await page.route("**/api/quotes", (r) => { if (r.request().method() !== "POST") return r.continue(); enviado = r.request().postDataJSON(); return r.fulfill({ status: 503, json: { error: "x" } }); });
    await siguiente.click();
    await expect(editor.getByRole("definition").filter({ hasText: "English" })).toBeVisible();
    await editor.getByRole("button", { name: "Crear cotización" }).click();
    await expect.poll(() => enviado.documentLang).toBe("en");
  });
});
