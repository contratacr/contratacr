import { expect, test } from "playwright/test";
import { gotoOK, loginAs, resetAuth, waitForInteractivePage } from "./helpers";
import { canRunSeededRegression, E2E_USERS } from "./seed";

/**
 * "HACERLA CON IA" en Cotizaciones (22-dic-2026). La respuesta del modelo va
 * simulada: lo que revisa esa respuesta está en scripts/asistente/cotizacion_con_ia.test.mjs.
 * Aquí: que llene el mismo formulario, que un precio que falta se señale y no
 * deje crear, y que sin IA el formulario siga sirviendo.
 */
const DETALLE = "Cambiar 3 tomas y revisar el tablero, materiales 20 mil, para María";

test("la IA de cotizaciones pide sesión", async ({ request }) => {
  const res = await request.post("/api/quotes/ai", { data: { detalle: DETALLE } });
  expect(res.status()).toBe(401);
});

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

  test("llena el formulario, señala el precio que falta y se puede deshacer", async ({ page }) => {
    await resetAuth(page);
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
    let responde = false;
    await page.route("**/api/quotes/ai", (r) => responde
      ? r.fulfill({ json: { clientName: "María", clientPhone: "", title: "Cambio de 3 tomas", notes: "", rows: [{ description: "Cambiar tomas", quantity: "3", unit_price: "" }, { description: "Materiales", quantity: "1", unit_price: "20000" }], taxMode: null, validDays: null, sinUbicar: [], dolares: false } })
      : r.fulfill({ status: 503, json: { error: "no_disponible" } }));
    await gotoOK(page, "/dashboard/profesional?tab=quotes&nueva=1&ia=1");
    await waitForInteractivePage(page);
    const caja = page.getByTestId("cotizacion-ia");
    await expect(caja).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("cotizacion-ia-llenar")).toBeDisabled();
    await caja.locator("textarea").fill(DETALLE);
    await page.getByTestId("cotizacion-ia-llenar").click();
    await expect(caja.getByRole("alert")).toContainText("El asistente no está disponible");
    await expect(caja.locator("textarea")).toHaveValue(DETALLE);

    responde = true;
    await page.getByTestId("cotizacion-ia-llenar").click();
    await expect(page.getByTestId("cotizacion-ia-hecha")).toContainText("Falta el precio de 1 línea");
    const editor = page.getByRole("dialog").filter({ hasText: "Nueva cotización" });
    // Llena, se puede ir directo a cualquier paso; nada avanza solo.
    await expect(editor.locator("[data-form-paso]")).toHaveAttribute("data-form-paso", "cliente");
    await expect(editor.getByRole("textbox", { name: "Nombre" })).toHaveValue("María");
    await editor.getByRole("button", { name: "Trabajo y precios" }).click();
    await expect(editor.getByLabel("Descripción").first()).toHaveValue("Cambiar tomas");
    await expect(editor.getByText("Falta el precio", { exact: true })).toHaveCount(1);
    const enviadas: string[] = [];
    page.on("request", (r) => { if (r.method() === "POST" && new URL(r.url()).pathname === "/api/quotes") enviadas.push(r.url()); });
    await editor.getByRole("button", { name: "Revisar y crear" }).click();
    await editor.getByRole("button", { name: "Crear cotización" }).click();
    // El error lleva al paso donde está la línea.
    await expect(editor.locator("[data-form-paso]")).toHaveAttribute("data-form-paso", "trabajo");
    await expect(editor.getByText(/Hay líneas sin precio/)).toBeVisible();
    expect(enviadas, "nada se crea sin precio ni sin la persona").toEqual([]);

    await editor.getByRole("button", { name: "Deshacer" }).click();
    await expect(caja.locator("textarea")).toHaveValue(DETALLE);
    await editor.getByRole("textbox", { name: "Nombre" }).fill("María");
    await editor.locator("[data-pasos-siguiente]").click();
    await expect(editor.getByLabel("Descripción").first()).toHaveValue("");
    // El servidor de verdad (page.request no pasa por la respuesta simulada) rechaza un texto demasiado corto.
    expect((await page.request.post("/api/quotes/ai", { data: { detalle: "corto" } })).status()).toBe(400);
  });
});
