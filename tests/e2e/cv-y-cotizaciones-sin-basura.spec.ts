import { expect, test, type Page } from "playwright/test";
import { apiJson, gotoOK, loginAs } from "./helpers";
import { canRunSeededRegression, E2E_USERS, regressionAdminClient } from "./seed";
import { llenarPorMiCuenta } from "./cv-por-mi-cuenta";

/**
 * (1-dic-2026) Lo que se arregló tras revisar Currículum, Carta y Cotizaciones:
 *  - Abrir el currículum sin tocar nada no deja un documento en la cuenta. Antes
 *    cada visita desde un dispositivo nuevo subía uno vacío (y contaba para el
 *    límite de 10).
 *  - Con documentos en la cuenta y ninguno en este dispositivo se ve la lista,
 *    no un currículum nuevo.
 *  - «Duplicar y editar» en una cotización enviada crea OTRA con las mismas líneas.
 *  - El nombre del cliente se lee completo en la lista (sin «…»).
 *  - El WhatsApp del cliente tiene nombre accesible (la etiqueta apunta al campo).
 */

const PRO = E2E_USERS.professional;
const CV_DOCS = /\/rest\/v1\/cv_documents|\/api\/cv\/documento/;

/** Sin documentos en este dispositivo, borrados en el documento nuevo antes de que corra la app. */
async function sinDocumentosLocales(page: Page) {
  await page.addInitScript(() => {
    if (window.sessionStorage.getItem("e2e:cv-locales-borrados")) return;
    window.sessionStorage.setItem("e2e:cv-locales-borrados", "1");
    for (const k of Object.keys(window.localStorage)) if (k.startsWith("ccr:cv-documentos")) window.localStorage.removeItem(k);
  });
}

type Quote = { id: string; title: string | null; client_name: string | null; items: { description: string; quantity: number; unit_price: number }[] };

async function crearCotizacion(page: Page, body: Record<string, unknown>) {
  const r = await apiJson<{ quote: Quote }>(page, "/api/quotes", { method: "POST", body: { taxMode: "incluido", validDays: 15, ...body } });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body.quote;
}
async function borrarCotizaciones(page: Page, titulo: string) {
  const r = await apiJson<{ quotes?: Quote[] }>(page, "/api/quotes");
  for (const q of r.body.quotes ?? []) if (q.title === titulo) await apiJson(page, "/api/quotes", { method: "PATCH", body: { id: q.id, action: "delete" } });
}

test.describe("@seeded currículum sin documentos basura", () => {
  test.skip(!canRunSeededRegression(), "Necesita las cuentas de regresión.");
  // Las dos pruebas miran los documentos de la misma cuenta: una tras otra.
  test.describe.configure({ mode: "serial" });

  test("abrir el currículum sin tocar nada no lo guarda en la cuenta", async ({ page }) => {
    await loginAs(page, PRO.email, PRO.password);
    const subidas: string[] = [];
    page.on("request", (r) => { if (CV_DOCS.test(r.url()) && r.method() !== "GET") subidas.push(`${r.method()} ${r.url()}`); });
    await sinDocumentosLocales(page);
    await gotoOK(page, "/dashboard/profesional?tab=cv");
    await expect(page.getByTestId("cv-builder").or(page.getByTestId("cv-documentos")).or(page.getByTestId("cv-empezar"))).toBeVisible({ timeout: 20_000 });
    // Abrir las preguntas y no contestar tampoco guarda.
    if (await page.getByTestId("cv-empezar").isVisible()) {
      await page.getByTestId("cv-empezar-preguntas").click();
      await expect(page.getByTestId("cv-asistente")).toBeVisible();
    }
    // La subida va 1,2 s después del último cambio: se espera de sobra.
    await page.waitForTimeout(4_000);
    expect(subidas, "un documento que nadie tocó no se sube").toEqual([]);
    // Y tampoco queda en este dispositivo.
    // (Lo que ya estaba en la cuenta sí se copia aquí; el abierto solo, no.)
    const soloLocales = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("ccr:cv-documentos"))
      .flatMap((k) => JSON.parse(localStorage.getItem(k) ?? "[]") as { nube?: boolean }[]).filter((d) => !d.nube).length);
    expect(soloLocales).toBe(0);
  });

  // (13-dic-2026) Volver a la lista y tocar «Nuevo currículum» subía los dos sin escribir.
  test("volver a la lista y abrir uno nuevo sin escribir no sube nada", async ({ page }) => {
    await loginAs(page, PRO.email, PRO.password);
    const subidas: string[] = [];
    page.on("request", (r) => { if (CV_DOCS.test(r.url()) && r.method() !== "GET") subidas.push(`${r.method()} ${r.url()}`); });
    await sinDocumentosLocales(page);
    await gotoOK(page, "/dashboard/profesional?tab=cv");
    const editor = page.getByTestId("cv-builder"), lista = page.getByTestId("cv-documentos"), empezar = page.getByTestId("cv-empezar");
    const volver = page.getByTestId("cv-volver-lista").or(page.locator('[data-ccr-section-back], [data-native-back="dashboard-section"]')).filter({ visible: true }).first();
    await expect(editor.or(lista).or(empezar)).toBeVisible({ timeout: 20_000 });
    if (await editor.isVisible()) { await volver.click(); await expect(lista.or(empezar)).toBeVisible(); }
    // «Nuevo» lleva a «¿Cómo quiere empezar?» (14-dic-2026); sin documentos ya está ahí.
    if (await lista.isVisible()) await page.getByTestId("cv-nuevo").click();
    await page.getByTestId("cv-empezar-preguntas").click();
    // On a phone the questions have one button; the arrow of the header is their «Atrás».
    const atras = page.getByTestId("cv-asistente").getByRole("button", { name: "Atrás", exact: true });
    await ((page.viewportSize()?.width ?? 0) < 640 ? volver : atras).click();
    await expect(lista.or(empezar)).toBeVisible();
    await page.waitForTimeout(4_000);
    expect(subidas, "abrir y cerrar sin escribir no sube documentos").toEqual([]);
  });

  test("con un currículum en la cuenta y ninguno aquí, se ve la lista", async ({ page, browser }) => {
    await loginAs(page, PRO.email, PRO.password);
    await sinDocumentosLocales(page);
    await gotoOK(page, "/dashboard/profesional?tab=cv");
    await expect(page.getByTestId("cv-empezar").or(page.getByTestId("cv-documentos"))).toBeVisible({ timeout: 20_000 });
    if (await page.getByTestId("cv-documentos").isVisible()) await page.getByTestId("cv-nuevo").click();
    await llenarPorMiCuenta(page);
    // Tocarlo sí lo guarda en la cuenta.
    const subida = page.waitForResponse((r) => CV_DOCS.test(r.url()) && r.request().method() === "PUT", { timeout: 15_000 });
    await page.getByLabel("Título profesional").fill("Prueba de la lista");
    expect((await subida).ok()).toBe(true);
    const id = await page.evaluate(() => {
      const k = Object.keys(localStorage).find((x) => x.startsWith("ccr:cv-documentos"));
      return (JSON.parse(localStorage.getItem(k ?? "") ?? "[]") as { id: string; borrador: { cv: { titular: string } } }[]).find((d) => d.borrador.cv.titular === "Prueba de la lista")?.id ?? null;
    });
    expect(id).toBeTruthy();

    // Otro dispositivo: sin nada guardado aquí.
    // Las mismas opciones del proyecto (teléfono o computadora, consentimiento ya elegido).
    const { baseURL, storageState, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, timezoneId } = test.info().project.use;
    const otro = await browser.newContext({ baseURL, storageState, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, timezoneId });
    try {
      const p2 = await otro.newPage();
      await loginAs(p2, PRO.email, PRO.password);
      // (2-dic-2026) Ni un instante: el editor no puede llegar a pintarse mientras
      // se averigua si la cuenta ya tiene documentos (antes salía y luego la lista).
      await p2.addInitScript(() => {
        const w = window as unknown as { __vioEditorCv: boolean };
        w.__vioEditorCv = false;
        new MutationObserver(() => { if (document.querySelector('[data-testid="cv-builder"]')) w.__vioEditorCv = true; }).observe(document, { childList: true, subtree: true });
      });
      await gotoOK(p2, "/dashboard/profesional?tab=cv");
      await expect(p2.getByTestId("cv-documentos")).toBeVisible({ timeout: 20_000 });
      await expect(p2.getByTestId("cv-builder")).toHaveCount(0);
      expect(await p2.evaluate(() => (window as unknown as { __vioEditorCv: boolean }).__vioEditorCv), "el editor se pintó antes de la lista").toBe(false);
      await expect(p2.getByTestId("cv-documento").filter({ hasText: "Prueba de la lista" })).toHaveCount(1);
      // Borrarlo desde la lista lo quita de la cuenta.
      const fila = p2.getByTestId("cv-documento").filter({ hasText: "Prueba de la lista" });
      await fila.getByRole("button", { name: "Más opciones" }).click();
      await p2.getByRole("menuitem", { name: "Eliminar" }).or(p2.getByRole("button", { name: "Eliminar", exact: true })).first().click();
      await fila.getByRole("alert").getByRole("button", { name: "Eliminar" }).click();
      await expect(p2.getByTestId("cv-documento").filter({ hasText: "Prueba de la lista" })).toHaveCount(0);
    } finally {
      await otro.close();
      // Si la prueba se cortó antes de borrarlo, no queda en la cuenta.
      await regressionAdminClient().from("cv_documents").delete().eq("id", id!);
    }
  });
});

test.describe("@seeded cotizaciones: copia, nombres completos y WhatsApp con nombre", () => {
  test.skip(!canRunSeededRegression(), "Necesita las cuentas de regresión.");

  test("«Duplicar y editar» crea otra cotización con las mismas líneas", async ({ page }) => {
    test.slow();
    const titulo = `Copia de prueba ${test.info().project.name} ${Date.now()}`;
    await loginAs(page, PRO.email, PRO.password);
    try {
      await crearCotizacion(page, { title: titulo, clientName: "Cliente de la copia", items: [
        { description: "Revisión eléctrica", quantity: 1, unit_price: 25000 },
        { description: "Tomacorriente doble", quantity: 3, unit_price: 5000 },
      ] });
      await gotoOK(page, "/dashboard/profesional?tab=quotes");
      await page.getByRole("main").getByRole("button", { name: new RegExp(titulo) }).first().click();
      const ficha = page.getByRole("dialog");
      await ficha.getByRole("button", { name: "Más opciones" }).click();
      await page.getByText("Duplicar y editar").filter({ visible: true }).first().click();
      // El editor abre lleno, sin el aviso de borrador.
      // Completa, abre en la revisión y se puede ir a cualquier paso.
      const editor = page.getByRole("dialog");
      await expect(editor.locator('[data-resumen-fila="cliente"]')).toContainText("Cliente de la copia");
      await editor.locator("[data-resumen-fila]").filter({ hasText: "Trabajos y materiales" }).getByRole("button", { name: "Editar" }).click();
      await expect(page.getByRole("textbox", { name: "Descripción" }).nth(1)).toHaveValue("Tomacorriente doble");
      await editor.locator("[data-pasos-siguiente]").click();
      // From an opened step it goes on through the conditions to the review.
      const crear = page.getByRole("button", { name: "Crear cotización" }).last();
      if (!(await crear.isVisible())) await editor.locator("[data-pasos-siguiente]").click();
      await crear.click();
      await expect(page.getByRole("dialog").getByRole("button", { name: /Descargar PDF/ })).toBeVisible({ timeout: 20_000 });

      const lista = await apiJson<{ quotes: Quote[] }>(page, "/api/quotes");
      const copias = lista.body.quotes.filter((q) => q.title === titulo);
      expect(copias).toHaveLength(2);
      const lineas = (q: Quote) => q.items.map((i) => `${i.description}|${Number(i.quantity)}|${Number(i.unit_price)}`).join(";");
      expect(lineas(copias[0])).toBe(lineas(copias[1]));
      expect(new Set(copias.map((q) => q.id)).size).toBe(2);
    } finally {
      await borrarCotizaciones(page, titulo);
    }
  });

  test("el nombre largo del cliente se lee completo y el WhatsApp tiene nombre", async ({ page }) => {
    const titulo = `Nombre largo ${test.info().project.name} ${Date.now()}`;
    const nombre = "María Fernanda Rodríguez Villalobos de la Esquina Muy Larga";
    await loginAs(page, PRO.email, PRO.password);
    try {
      await crearCotizacion(page, { title: titulo, clientName: nombre, items: [{ description: "Visita", quantity: 1, unit_price: 10000 }] });
      await gotoOK(page, "/dashboard/profesional?tab=quotes");
      const fila = page.getByRole("main").getByRole("button", { name: new RegExp(titulo) }).first();
      await expect(fila).toBeVisible({ timeout: 20_000 });
      for (const texto of [nombre, titulo]) {
        const span = fila.locator("span").filter({ hasText: texto }).last();
        const medida = await span.evaluate((el) => ({ overflow: getComputedStyle(el).textOverflow, scroll: el.scrollWidth, client: el.clientWidth, alto: el.getBoundingClientRect().height }));
        expect(medida.overflow, texto).not.toBe("ellipsis");
        expect(medida.scroll, texto).toBeLessThanOrEqual(medida.client);
      }
      // El campo del WhatsApp del cliente se encuentra por su etiqueta.
      await page.getByRole("button", { name: /Nueva cotización/ }).first().click();
      await expect(page.getByRole("textbox", { name: "WhatsApp" })).toBeVisible();
    } finally {
      await borrarCotizaciones(page, titulo);
    }
  });
});
