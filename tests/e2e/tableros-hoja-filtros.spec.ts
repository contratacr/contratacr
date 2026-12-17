import { test, expect, type Page, type Locator } from "playwright/test";
import { gotoOK } from "./helpers";

// 2026-12-16 (dueño: «Solicitudes en test no tiene filtros»). Los tres tableros públicos tienen su botón «Filtros»
// (teléfono y computadora) y cada filtro cambia los resultados, escribe su parámetro en la dirección y «Limpiar» lo quita.
// Empleos conserva las pastillas de producción —Modalidad, Tipo de empleo y Experiencia— primero, en ese orden y con
// todas sus opciones. Los datos de test cambian, así que las opciones se eligen de la hoja y no se fijan cantidades.

const verN = async (page: Page) => {
  const texto = (await page.locator("[data-filters-see]").innerText()).replace(/\./g, "");
  const n = texto.match(/\d+/);
  return n ? Number(n[0]) : NaN;
};

async function abrirFiltros(page: Page) {
  // The button is in the server HTML; a tap before hydration does nothing, so retry until the sheet opens.
  await expect(async () => {
    await page.locator('button[data-chip="filters"]').filter({ visible: true }).first().click();
    await expect(page.locator("[data-filters-see]")).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20000 });
  await expect.poll(() => verN(page)).not.toBeNaN();
}

/** Prueba las opciones del grupo hasta dar con una que cambie el total; devuelve cuántas probó con resultado distinto. */
async function probarGrupo(page: Page, grupo: Locator, attr: string, parametro: string) {
  const total = await verN(page);
  const valores = await grupo.locator(`[${attr}]`).evaluateAll((nodos, a) => nodos.map((n) => n.getAttribute(a as string) ?? ""), attr);
  let cambio = false;
  for (const valor of valores.filter((v) => v && v !== "all")) {
    const opcion = grupo.locator(`[${attr}="${valor}"]`);
    // Algunas opciones quedan tras «Ver todas» en el teléfono.
    if (!(await opcion.isVisible())) await grupo.locator("[data-filter-more]").click().catch(() => {});
    await opcion.click();
    await expect(opcion).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => new URL(page.url()).searchParams.get(parametro)).toBeTruthy();
    await expect.poll(() => verN(page)).toBeLessThanOrEqual(total);
    const n = await verN(page);
    await opcion.click(); // tocar otra vez la quita
    await expect.poll(() => new URL(page.url()).searchParams.get(parametro)).toBeNull();
    await expect.poll(() => verN(page)).toBe(total);
    if (n < total) { cambio = true; break; }
  }
  return { cambio, valores: valores.length };
}

test.describe("Filtros de los tableros", () => {
  test("Solicitudes: el botón «Filtros» está y la Zona o la Categoría cambian los resultados", async ({ page }) => {
    await gotoOK(page, "/solicitudes");
    const hay = await page.locator('a[href*="/solicitudes/"]').count();
    test.skip(hay === 0, "No hay solicitudes publicadas.");
    await abrirFiltros(page);
    const zona = page.locator('[data-filter-group="province"]');
    const categoria = page.locator('[data-filter-group="category"]');
    expect((await zona.count()) + (await categoria.count())).toBeGreaterThan(0);
    let cambio = false;
    if (await zona.count()) cambio = (await probarGrupo(page, zona, "data-province-option", "location")).cambio;
    if (!cambio && (await categoria.count())) cambio = (await probarGrupo(page, categoria, "data-category-option", "categoria")).cambio;
    expect(cambio, "algún filtro de Solicitudes debe acotar la lista").toBe(true);
    // «Limpiar» quita lo elegido.
    if (await zona.count()) {
      await zona.locator('[data-province-option]:not([data-province-option="all"])').first().click();
      await expect.poll(() => new URL(page.url()).searchParams.get("location")).toBeTruthy();
      await page.locator("[data-filters-clear]").click();
      await expect.poll(() => new URL(page.url()).searchParams.get("location")).toBeNull();
    }
  });

  test("Empleos: Modalidad, Tipo de empleo y Experiencia primero, completas, y filtran", async ({ page }) => {
    await gotoOK(page, "/empleos");
    await abrirFiltros(page);
    const ids = await page.locator("[data-filter-group]").evaluateAll((n) => n.map((s) => s.getAttribute("data-filter-group")));
    expect(ids.slice(0, 3)).toEqual(["workplace", "employment", "experience"]);
    await expect(page.locator('[data-filter-group="workplace"] h3')).toHaveText("Modalidad");
    await expect(page.locator('[data-filter-group="employment"] h3')).toHaveText("Tipo de empleo");
    await expect(page.locator('[data-filter-group="experience"] h3')).toHaveText("Experiencia");
    // Todas las opciones de producción, más «Cualquier…».
    await expect(page.locator("[data-workplace-option]")).toHaveCount(4);
    await expect(page.locator("[data-employment-option]")).toHaveCount(6);
    await expect(page.locator("[data-experience-option]")).toHaveCount(6);
    const hay = await verN(page);
    test.skip(hay < 2, "Hacen falta al menos dos empleos.");
    const r = await probarGrupo(page, page.locator('[data-filter-group="workplace"]'), "data-workplace-option", "workplace");
    const r2 = r.cambio ? r : await probarGrupo(page, page.locator('[data-filter-group="employment"]'), "data-employment-option", "employment");
    expect(r2.cambio, "Modalidad o Tipo de empleo debe acotar la lista").toBe(true);
    await page.locator('[data-workplace-option="remote"]').click();
    await expect.poll(() => new URL(page.url()).searchParams.get("workplace")).toBe("remote");
    await page.locator("[data-filters-clear]").click();
    await expect.poll(() => new URL(page.url()).searchParams.get("workplace")).toBeNull();
  });

  test("Promociones: Ordenar, y Categoría o Zona cambian los resultados", async ({ page }) => {
    await gotoOK(page, "/promociones");
    await abrirFiltros(page);
    await expect(page.locator('[data-filter-group="sort"]')).toBeVisible();
    const categoria = page.locator('[data-filter-group="category"]');
    const zona = page.locator('[data-filter-group="province"]');
    let cambio = false;
    if (await categoria.count()) cambio = (await probarGrupo(page, categoria, "data-category-option", "categoria")).cambio;
    if (!cambio && (await zona.count())) cambio = (await probarGrupo(page, zona, "data-province-option", "location")).cambio;
    test.skip(!(await categoria.count()) && !(await zona.count()), "Las promociones no se reparten en categorías ni zonas.");
    expect(cambio).toBe(true);
    await page.locator('[data-sort-option="descuento"]').click();
    await expect.poll(() => new URL(page.url()).searchParams.get("orden")).toBe("descuento");
    await page.locator("[data-filters-clear]").click();
    await expect.poll(() => new URL(page.url()).searchParams.get("orden")).toBeNull();
  });

  test("Sin desplazamiento lateral con la hoja abierta", async ({ page }) => {
    for (const ruta of ["/solicitudes", "/empleos", "/promociones"]) {
      await gotoOK(page, ruta);
      await abrirFiltros(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.keyboard.press("Escape");
    }
  });
});
