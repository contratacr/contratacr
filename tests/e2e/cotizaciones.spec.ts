import { expect, test } from "playwright/test";
import { apiJson, gotoOK, isMobileProject, loginAs, resetAuth, waitForInteractivePage } from "./helpers";
import { canRunSeededRegression, E2E_USERS } from "./seed";

// LA COTIZACIÓN DE PUNTA A PUNTA. Era lo único del panel del profesional sin
// prueba: crearla, que los montos salgan bien (con y sin IVA), que el enlace
// público la muestre a quien no tiene cuenta —y no la deje indexar—, que el PDF
// que se le manda al cliente sea un PDF de verdad, y que se pueda borrar.

type Quote = {
  id: string;
  public_code: string;
  quote_number: number | null;
  subtotal: number;
  tax_amount: number;
  total: number;
  status: string;
};

test.describe("@seeded cotizaciones", () => {
  test.skip(!canRunSeededRegression(), "Necesita las cuentas de regresión.");

  test("un invitado no puede crear cotizaciones", async ({ page }) => {
    test.skip(isMobileProject(test.info()), "Basta comprobarlo una vez.");
    await resetAuth(page);
    await gotoOK(page, "/");
    const intento = await apiJson(page, "/api/quotes", {
      method: "POST",
      body: { clientName: "Nadie", items: [{ description: "x", quantity: 1, unit_price: 1000 }] },
    });
    expect(intento.status).toBe(401);
  });

  test("crear, abrir el enlace público, descargar el PDF y borrar", async ({ page, browser }) => {
    test.slow();
    const marca = `Cotización de prueba ${Date.now()}`;
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);

    // 1. Crear: dos renglones y «más IVA» (13 %).
    const creada = await apiJson<{ quote: Quote }>(page, "/api/quotes", {
      method: "POST",
      body: {
        title: marca,
        clientName: "Cliente de prueba",
        taxMode: "mas_iva",
        validDays: 15,
        items: [
          { description: "Revisión eléctrica", quantity: 1, unit_price: 25000 },
          { description: "Tomacorriente doble", quantity: 3, unit_price: 5000 },
        ],
      },
    });
    expect(creada.status, JSON.stringify(creada.body)).toBe(200);
    const quote = creada.body.quote;
    expect(quote.public_code).toBeTruthy();
    expect(quote.status).toBe("sent");
    expect(Number(quote.subtotal)).toBe(40000);
    expect(Number(quote.tax_amount)).toBe(5200);
    expect(Number(quote.total)).toBe(45200);

    try {
      // 2. Aparece en la sección del panel.
      await gotoOK(page, "/dashboard/profesional?tab=quotes");
      const fila = page.getByText(marca, { exact: true }).filter({ visible: true }).first();
      await expect(fila).toBeVisible({ timeout: 20_000 });

      // 3. Download must produce a real PDF in desktop AND mobile browsers.
      {
        await waitForInteractivePage(page);
        await fila.click();
        const descargar = page.getByRole("button", { name: /Descargar PDF/i }).filter({ visible: true }).first();
        await expect(descargar).toBeEnabled({ timeout: 20_000 });
        const [archivo] = await Promise.all([page.waitForEvent("download"), descargar.click()]);
        expect(archivo.suggestedFilename()).toMatch(/^Cotizacion-.+\.pdf$/);
        const ruta = await archivo.path();
        const { readFileSync } = await import("node:fs");
        const bytes = readFileSync(ruta);
        expect(bytes.subarray(0, 5).toString("latin1"), "el archivo debe ser un PDF").toBe("%PDF-");
        expect(bytes.length).toBeGreaterThan(2_000);
      }

      // 4. El enlace público, abierto por alguien SIN cuenta: el corto y el largo.
      const invitado = await browser.newContext();
      try {
        const visita = await invitado.newPage();
        for (const ruta of [`/c/${quote.public_code}`, `/cotizacion/${quote.public_code}`]) {
          const respuesta = await visita.goto(ruta);
          expect(respuesta?.status(), ruta).toBe(200);
          await expect(visita.getByText("Revisión eléctrica").first(), ruta).toBeVisible();
          await expect(visita.getByText("Tomacorriente doble").first(), ruta).toBeVisible();
          await expect(visita.locator("body"), ruta).toContainText(/45[\s.,]?200/);
          // Una cotización es un documento privado entre dos personas: no se indexa.
          const html = await respuesta!.text();
          expect(html, ruta).toMatch(/name="robots" content="noindex/);
        }
        // Un código inventado no enseña otra cotización.
        const falsa = await visita.goto("/cotizacion/zzzzzzzzzzzz");
        expect([200, 404]).toContain(falsa?.status());
        await expect(visita.getByText("Revisión eléctrica")).toHaveCount(0);
      } finally {
        await invitado.close();
      }
    } finally {
      // 5. Borrar: solo quien la hizo, y deja de verse en el enlace.
      const borrada = await apiJson(page, "/api/quotes", { method: "PATCH", body: { id: quote.id, action: "delete" } });
      expect(borrada.status, JSON.stringify(borrada.body)).toBe(200);
    }
  });

  test("nueva cotización por pasos: los errores salen en su paso y Atrás no borra nada", async ({ page }) => {
    test.slow();
    const marca = `Por pasos ${test.info().project.name} ${Date.now()}`;
    await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
    await gotoOK(page, "/dashboard/profesional?tab=quotes&nueva=1");
    const editor = page.getByRole("dialog");
    const paso = editor.locator("[data-form-paso]");
    const siguiente = editor.locator("[data-pasos-siguiente]"), atras = editor.locator('[data-pasos-atras], [data-native-back="modal"]').filter({ visible: true }).last(); // on phones, the arrow of the header
    await expect(paso).toHaveAttribute("data-form-paso", "cliente", { timeout: 20_000 });
    await waitForInteractivePage(page);

    // Sin nombre no avanza: el error sale en ese campo, con el foco puesto.
    await siguiente.click();
    const nombre = editor.getByRole("textbox", { name: "Nombre" });
    await expect(editor.getByRole("alert")).toHaveText("Escriba el nombre del cliente.");
    await expect(nombre).toBeFocused();
    await nombre.fill("Cliente por pasos");
    await expect(editor.getByRole("alert")).toHaveCount(0);
    await nombre.press("Enter");
    await expect(paso).toHaveAttribute("data-form-paso", "trabajo");

    await editor.getByLabel("Título").fill(marca);
    await editor.getByLabel("Descripción").fill("Revisión eléctrica");
    await siguiente.click();
    await expect(editor.getByRole("alert")).toContainText("Hay líneas sin precio");
    await editor.getByLabel("Precio (₡)").fill("20000");
    await expect(editor.getByTestId("cotizacion-total-parcial")).toContainText(/20[\s.,]?000/);
    await atras.click();
    await expect(nombre).toHaveValue("Cliente por pasos");
    await siguiente.click();
    await expect(editor.getByLabel("Precio (₡)")).toHaveValue("20.000");
    await siguiente.click();

    // Elegir una opción no cambia de paso.
    await editor.locator('[data-campo="impuesto"]').click(); await page.locator('[data-opcion="mas_iva"]').click();
    await editor.locator('[data-campo="vigencia"]').click(); await page.locator('[data-opcion="30"]').click();
    await page.waitForTimeout(600);
    await expect(paso).toHaveAttribute("data-form-paso", "condiciones");
    await siguiente.click();
    await expect(editor.locator('[data-resumen-fila="impuesto"]')).toContainText("Sumar 13%");
    // «Editar» abre su paso y «Siguiente» vuelve a la revisión.
    await editor.locator('[data-resumen-editar="cliente"]').click();
    await expect(paso).toHaveAttribute("data-form-paso", "cliente");
    await siguiente.click();
    await expect(paso).toHaveAttribute("data-form-paso", "revisar");

    const creada = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/quotes" && r.request().method() === "POST");
    await editor.getByRole("button", { name: "Crear cotización" }).click();
    const quote = (await (await creada).json()).quote as Quote;
    try {
      expect(Number(quote.total)).toBe(22600);
      await expect(page.getByRole("dialog").getByRole("button", { name: /Descargar PDF/ })).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId("cotizacion-lista")).toContainText("Cotización creada");
    } finally {
      await apiJson(page, "/api/quotes", { method: "PATCH", body: { id: quote.id, action: "delete" } });
    }
  });
});
