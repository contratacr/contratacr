import { test, expect } from "playwright/test";
import { directoryEnabled, gotoOK, isMobileProject } from "./helpers";

// Dueño, 21-dic-2026: profesionales (personas o servicios que se contratan) y negocios/lugares del directorio NUNCA van
// mezclados en una misma lista. Una búsqueda de profesionales lista solo profesionales; una búsqueda que nombra una
// sección de negocios lista solo esa sección (sus lugares y los proveedores que SON ese negocio); donde caben los dos,
// van en bloques separados (/zona/<provincia>, profesionales primero).
test("una búsqueda que nombra una sección de negocios lista solo negocios", async ({ page }) => {
  await gotoOK(page, "/buscar?q=farmacias");
  await expect(page.locator("[data-result-tabs]")).toHaveCount(0);
  await expect(page.locator("[data-businesses-block]")).toHaveCount(0);
  const negocios = page.locator("[data-business-card]");
  if (!(await negocios.count())) return;
  if (isMobileProject(test.info()) && await directoryEnabled(page.request)) {
    await expect(page.locator("[data-app-place-results] [data-place-row]").first()).toBeVisible();
    return;
  }
  const lista = page.locator(".ccr-search-results-list").first();
  await expect(lista.locator("[data-business-card]").first()).toBeVisible();
  // Ningún profesional que solo coincide con el texto va debajo de los negocios: la lista de profesionales está vacía.
  const api = await page.request.get("/api/buscar/results?q=farmacias");
  if (api.ok()) expect((await api.json()).total).toBe(0);
});

test("una categoría de servicio o una zona lista solo profesionales", async ({ page }) => {
  for (const ruta of ["/buscar?categoria=peluqueria_canina", "/buscar?provincia=sj", "/buscar?categoria=contabilidad"]) {
    await gotoOK(page, ruta);
    await expect(page.locator(".ccr-search-results-list [data-business-card]")).toHaveCount(0);
    await expect(page.locator("[data-kind-label]")).toHaveCount(0);
    await expect(page.getByText(/patrocinad/i)).toHaveCount(0);
  }
});

test("la zona de un cantón: profesionales y negocios en dos bloques, profesionales primero", async ({ page }) => {
  await gotoOK(page, "/zona/san-jose?canton=escazu");
  await expect(page.locator("[data-zone-page='sj'][data-zone-canton]")).toHaveCount(1);
  await expect(page.locator("h2#zona-profesionales")).toContainText("Escazú");
  const secciones = page.locator("[data-zone-section]");
  await expect(secciones.first()).toHaveAttribute("data-zone-section", "pros");
  // Ningún negocio en el bloque de profesionales.
  await expect(page.locator("[data-zone-section='pros'] [data-business-card]")).toHaveCount(0);
  if (await directoryEnabled(page.request)) await expect(secciones.nth(1)).toHaveAttribute("data-zone-section", "businesses");
});
