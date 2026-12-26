import { expect, test } from "playwright/test";
import { gotoOK, loginAs, resetAuth, waitForInteractivePage } from "./helpers";
import { canRunSeededRegression, E2E_USERS } from "./seed";

/** "Nueva cotización": by hand, and the language of the document. */
test.describe("@seeded cotización con IA", () => {
  test.skip(!canRunSeededRegression(), "Necesita las cuentas de regresión.");

  // Isaac, 25-Dec-2026: inside the tools there is no «with the assistant» choice, whatever the server says it can do.
  test("«Nueva cotización» abre el editor de una vez, sin opción del asistente", async ({ page }) => {
    await resetAuth(page);
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
    await page.route("**/api/quotes", async (r) => {
      if (r.request().method() !== "GET") return r.continue();
      const respuesta = await r.fetch();
      return r.fulfill({ response: respuesta, json: { ...(await respuesta.json()), conAsistente: true } });
    });
    const lista = page.waitForResponse((r) => r.url().endsWith("/api/quotes"));
    await gotoOK(page, "/dashboard/profesional?tab=quotes");
    await waitForInteractivePage(page);
    await lista;
    const nueva = page.getByTestId("cotizacion-nueva");
    await expect(nueva).toHaveCount(1, { timeout: 20_000 });
    await nueva.click();
    await expect(page.locator("[data-form-paso]")).toHaveAttribute("data-form-paso", "cliente");
    await expect(page.getByTestId("cotizacion-como")).toHaveCount(0);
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
