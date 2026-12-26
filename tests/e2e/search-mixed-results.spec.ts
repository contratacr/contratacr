import { test, expect, type Page } from "playwright/test";
import { directoryEnabled, gotoOK, isMobileProject } from "./helpers";

// Dueño, 26-dic-2026: una sola lista. «No hay negocios ni profesionales, es lo mismo todo»: con reseñas primero, luego los
// que tienen cuenta y luego los demás, con una sola numeración y sin el título «Negocios». (Hasta el 25-dic iban aparte.)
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

const LISTA = ".ccr-search-results-list";
/** Lo que se ve en la lista, de arriba abajo: si es negocio y su texto (la foto puede llevar un contador pegado al número). */
const tarjetas = (page: Page) => page.evaluate((lista) => [...document.querySelectorAll<HTMLElement>(`${lista} > [data-pro-id]`)]
  .filter((e) => e.checkVisibility()).map((e) => ({ negocio: e.hasAttribute("data-business-card"), texto: e.textContent ?? "" })), LISTA);

test("un servicio, una zona o un nombre: una sola lista numerada, sin «Negocios»", async ({ page }) => {
  test.setTimeout(120_000);
  test.skip(!(await directoryEnabled(page.request)), "Directorio apagado.");
  let conNegocios = 0;
  for (const ruta of ["/profesionales/unhas/alajuela/orotina", "/buscar?categoria=peluqueria_canina", "/profesionales/todos/san-jose/escazu", "/buscar?q=Delta"]) {
    await gotoOK(page, ruta);
    await expect(page.locator("[data-business-mix-streaming], [data-results-streaming]")).toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator(LISTA).getByRole("heading", { name: /^Negocios$/ })).toHaveCount(0);
    await expect(page.getByText(/patrocinad/i)).toHaveCount(0);
    const lista = await tarjetas(page);
    if (lista.some((c) => c.negocio)) conNegocios++;
    // Mientras quedan profesionales por cargar, los que nadie administra esperan al final.
    if (!(await page.locator("[data-search-load-more]").count())) for (const [i, c] of lista.entries()) expect(c.texto, `${ruta}: tarjeta ${i + 1}`).toContain(`${i + 1}. `);
  }
  expect(conNegocios, "alguna búsqueda trae negocios en la lista").toBeGreaterThan(0);
});

test("la zona abre la búsqueda normal", async ({ page }) => {
  await gotoOK(page, "/zona/san-jose?canton=escazu");
  await expect(page).toHaveURL(/\/profesionales\/todos\/san-jose\/escazu/);
});

// Una cadena o un nombre con muchos negocios no se corta: los primeros y un enlace al resto (/marca/<slug> si es una marca).
test("el nombre de un negocio no se queda corto: los primeros y «Ver …» al resto", async ({ page }) => {
  test.skip(!(await directoryEnabled(page.request)), "Directorio apagado.");
  for (const q of ["san", "Delta"]) {
    await gotoOK(page, `/buscar?q=${encodeURIComponent(q)}`);
    await expect(page.locator("[data-business-mix-streaming], [data-results-streaming]")).toHaveCount(0, { timeout: 20_000 });
    const negocios = await page.locator(`${LISTA} > [data-business-card]`).count();
    expect(negocios).toBeGreaterThan(0);
    const mas = page.locator("[data-businesses-more]");
    if (await mas.count()) {
      expect(Number((await mas.textContent())?.match(/\d+/)?.[0] ?? 0)).toBeGreaterThan(negocios);
      await expect(mas).toHaveAttribute("href", /\/(marca\/|[a-z-]+\?)/);
    }
  }
});
