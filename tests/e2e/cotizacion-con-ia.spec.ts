import { expect, test } from "playwright/test";
import { gotoOK, loginAs, resetAuth, waitForInteractivePage } from "./helpers";
import { canRunSeededRegression, E2E_USERS } from "./seed";

/** "Nueva cotización": with the assistant or by hand, and the language of the document. */
test.describe("@seeded cotización con IA", () => {
  test.skip(!canRunSeededRegression(), "Necesita las cuentas de regresión.");

  test("«Nueva cotización» pregunta cómo hacerla y atrás vuelve a esa pregunta", async ({ page }) => {
    await resetAuth(page);
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
    await gotoOK(page, "/dashboard/profesional?tab=quotes");
    await waitForInteractivePage(page);
    await expect(page.getByTestId("cotizacion-nueva")).toHaveCount(1, { timeout: 20_000 });
    await page.getByTestId("cotizacion-nueva").click();
    const como = page.getByTestId("cotizacion-como");
    await expect(como.getByTestId("cotizacion-con-ia")).toContainText("Hacerla con el asistente");
    await como.getByTestId("cotizacion-manual").click();
    await expect(page.locator("[data-form-paso]")).toHaveAttribute("data-form-paso", "cliente");
    await page.goBack();
    await expect(page.locator("[data-form-paso]")).toHaveCount(0);
    await expect(como).toBeVisible();
    // With the assistant: a conversation with questions, like the résumé (owner 2026-12-23), not a box to fill.
    await como.getByTestId("cotizacion-con-ia").click();
    // Computer: the window of the corner, over the same section (owner 2026-12-24). Phone: the full screen.
    if ((page.viewportSize()?.width ?? 0) >= 1024) {
      await expect(page.locator("[data-ai-concierge-dialog]")).toBeVisible({ timeout: 20_000 });
      await expect(como).toHaveCount(0);
      expect(page.url()).toContain("tab=quotes");
    } else await page.waitForURL(/\/asistente/);
    await expect(page.getByText("Hacer una cotización", { exact: true })).toBeVisible();
    await expect(page.getByText(/Qué trabajo va a cotizar/)).toBeVisible({ timeout: 20_000 });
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
    await expect(editor.getByText("English", { exact: true })).toBeVisible();
    await editor.getByRole("button", { name: "Crear cotización" }).click();
    await expect.poll(() => enviado.documentLang).toBe("en");
  });
});
