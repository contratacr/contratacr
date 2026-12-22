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
  // Computers render two result lists (one per layout); the visible one carries the cards.
  await expect(page.locator(".ccr-search-results-list [data-business-card]:visible").first()).toBeVisible();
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

// Dueño, 21-dic-2026 (Yelp): el nombre de un negocio escrito como texto libre lo encuentra, en su propio bloque
// «Negocios» después de los profesionales (o solo, si no hay profesionales); nunca intercalado.
test("el nombre de un negocio como texto libre: bloque «Negocios» aparte", async ({ page }) => {
  test.skip(!(await directoryEnabled(page.request)), "Directorio apagado.");
  await gotoOK(page, "/buscar?q=Delta");
  const bloque = page.locator("[data-businesses-section='nombre']");
  await expect(bloque).toHaveCount(1, { timeout: 15_000 });
  await expect(bloque.getByRole("heading", { level: 2 })).toHaveText(/Negocios/);
  // Ninguna tarjeta de negocio fuera del bloque, ni profesionales dentro.
  await expect(page.locator(".ccr-search-results-list [data-business-card]:not([data-businesses-section] *)")).toHaveCount(0);
  await expect(bloque.locator("[data-pro-id]:not([data-pro-id^='biz-'])")).toHaveCount(0);
  const tarjetas = bloque.locator("[data-business-card]");
  if (await tarjetas.count()) await expect(tarjetas.first()).toContainText(/delta/i);
});

// Dueño, 21-dic-2026: los negocios relacionados con una categoría de servicio vuelven, como bloque aparte al final y
// sin contar en «N profesionales en …».
test("una categoría de servicio con negocios: bloque «Negocios» después de los profesionales", async ({ page }) => {
  test.skip(!(await directoryEnabled(page.request)), "Directorio apagado.");
  await gotoOK(page, "/buscar?categoria=peluqueria_canina");
  const bloque = page.locator("[data-businesses-section]");
  await expect(page.locator(".ccr-search-results-list [data-business-card]:not([data-businesses-section] *)")).toHaveCount(0);
  if (!(await bloque.count())) return;
  await expect(bloque.locator("[data-pro-id]:not([data-pro-id^='biz-'])")).toHaveCount(0);
  // «Negocios» como título (igual que /zona), la sección (Veterinarias) debajo.
  await expect(bloque.getByRole("heading", { level: 2 })).toHaveText(/^Negocios$/);
  await expect(bloque.locator("[data-businesses-section-label]")).not.toBeEmpty();
  const pros = page.locator(".ccr-search-results-list [data-pro-id]:not([data-pro-id^='biz-'])");
  // Sin profesionales: lo dice claro (nunca «0 resultados de …» sobre los negocios).
  if (!(await pros.count())) {
    await expect(page.getByText(/Aún no hay profesionales de/).first()).toBeVisible();
    await expect(page.locator("[data-results-headline]").first()).not.toContainText(/^0 /);
  }
  if (await pros.count()) {
    // El bloque va después del último profesional cargado.
    const despues = await page.evaluate(() => {
      const b = document.querySelector("[data-businesses-section]"); const p = [...document.querySelectorAll(".ccr-search-results-list [data-pro-id]:not([data-pro-id^='biz-'])")].pop();
      return !!b && !!p && !!(p.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(despues).toBe(true);
  }
});

// Una cadena o un nombre con muchos negocios no se corta: el bloque muestra los primeros y un enlace al resto (la página
// /marca/<slug> si el nombre es una marca).
test("el nombre de un negocio no se queda corto: los primeros y «Ver …» al resto", async ({ page }) => {
  test.skip(!(await directoryEnabled(page.request)), "Directorio apagado.");
  for (const q of ["san", "Delta"]) {
    await gotoOK(page, `/buscar?q=${encodeURIComponent(q)}`);
    const bloque = page.locator("[data-businesses-section='nombre']");
    await expect(bloque).toHaveCount(1, { timeout: 20_000 });
    const tarjetas = await bloque.locator("[data-business-card]").count();
    expect(tarjetas).toBeLessThanOrEqual(8);
    const mas = bloque.locator("[data-businesses-more]");
    if (await mas.count()) {
      // «Ver las N sucursales de …» / «Ver los N negocios»: N es más de lo que se ve, y lleva a la marca o a la sección.
      const n = Number((await mas.textContent())?.match(/\d+/)?.[0] ?? 0);
      expect(n).toBeGreaterThan(tarjetas);
      await expect(mas).toHaveAttribute("href", /\/(marca\/|[a-z-]+\?)/);
    } else {
      // Sin enlace: todo lo que hay con ese nombre ya está en el bloque (8 o menos).
      expect(tarjetas).toBeGreaterThan(0);
    }
  }
});
