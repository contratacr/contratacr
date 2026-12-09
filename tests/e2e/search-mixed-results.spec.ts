import { test, expect } from "playwright/test";
import { expectInstantLoad } from "./instant-load";
import { directoryEnabled, gotoOK, isMobileProject } from "./helpers";

// Búsqueda unificada (dueño, 22-nov-2026): profesionales y empresas en UN solo resultado, sin pestañas ni
// encabezados separados. Si el texto nombra una sección con empresas, sus tarjetas van INTERCALADAS con las de los
// profesionales (una empresa cada dos profesionales), con el mismo formato, y el mapa lleva sus propios pines.
test("la búsqueda mezcla empresas y profesionales en una sola lista", async ({ page }) => {
  await gotoOK(page, "/buscar?q=farmacias");
  await expect(page.locator("[data-result-tabs]")).toHaveCount(0);
  await expect(page.getByText(/\bLugares\b/)).toHaveCount(0);
  // Owner 2026-12-07: no side note («Incluye resultados de … Ver las N»): the section is ONE list.
  await expect(page.locator("[data-businesses-block]")).toHaveCount(0);
  const negocios = page.locator("[data-business-card]");
  if (await negocios.count()) {
    // Directory on, phones: a place search shows the app rows («Mejores resultados», directory-app-search.spec.ts)
    // and the same single list of cards stays for the computer layout.
    if (isMobileProject(test.info()) && await directoryEnabled(page.request)) {
      await expect(page.locator("[data-app-place-results] [data-place-row]").first()).toBeVisible();
      return;
    }
    // Places and the section's providers of the old model are ranked together (ranking.ts), not interleaved.
    await expect(negocios.first()).toBeVisible();
    await expect(negocios.first().locator("article[data-search-item]")).toHaveCount(1);
    // Mismo contenedor de lista que los profesionales (no un bloque aparte).
    const lista = page.locator(".ccr-search-results-list").first();
    await expect(lista.locator("[data-business-card]").first()).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: /^Profesionales$/ })).toHaveCount(0);
  }
});

// Dueño, 3-dic-2026: bajo una categoría de SERVICIO (Peluquería canina) profesionales y empresas van en una lista (sin rótulos desde 9-dic),
// sin patrocinio ni orden por pago. 7-dic-2026: una categoría que ES un negocio (Veterinaria) es su sección: sin rótulos ni nota.
test("una categoría de servicio mezcla profesionales y empresas en una lista numerada", async ({ page }) => {
  await expectInstantLoad(page, "/buscar?categoria=veterinaria");
  await gotoOK(page, "/buscar?categoria=veterinaria");
  await expect(page.locator("[data-kind-label], [data-businesses-block]")).toHaveCount(0);
  await gotoOK(page, "/buscar?categoria=peluqueria_canina");
  const lista = page.locator(".ccr-search-results-list").first();
  const empresas = lista.locator("[data-business-card]");
  if (!(await empresas.count())) return;
  // Owner 2026-12-09: no «Profesional» / «Empresa» labels on the cards; every card carries its number instead.
  await expect(lista.locator("[data-kind-label]")).toHaveCount(0);
  await expect(empresas.first().locator("h3")).toHaveText(/^\d+\. /);
  await expect(page.locator("[data-result-tabs]")).toHaveCount(0);
  await expect(page.getByText(/patrocinad/i)).toHaveCount(0);
});

test("una categoría sin empresas vinculadas no cambia la lista de profesionales", async ({ page }) => {
  await gotoOK(page, "/buscar?categoria=contabilidad");
  await expect(page.locator("[data-business-card]")).toHaveCount(0);
  await expect(page.locator("[data-kind-label]")).toHaveCount(0);
});
