import { test, expect, type Page, type Locator } from "playwright/test";
import { gotoOK } from "./helpers";

// 2026-12-16 (dueño: «Solicitudes en test no tiene filtros»). Los tres tableros públicos tienen sus filtros
// (botón «Filtros» en el teléfono, columna izquierda en computadora) y cada filtro cambia los resultados, escribe su parámetro en la dirección y «Limpiar» lo quita.
// Empleos conserva las pastillas de producción —Modalidad, Tipo de empleo y Experiencia— primero y en ese orden; cada una
// ofrece solo lo que tiene vacantes y cambia la lista (2026-12-22). Los datos de test cambian, así que las opciones se eligen de la hoja y no se fijan cantidades.

// Desde 1024 px los filtros van en la columna izquierda de las búsquedas, sin botón (2026-12-22); en teléfono y tableta, en la hoja.
const enColumna = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024;
const filtros = (page: Page) => page.locator(enColumna(page) ? "[data-results-sidebar]" : '[role="dialog"]:has([data-filters-see])');

/** Resultados: los de «Ver N resultados», o las filas de la lista en computadora (Infinity si quedan más por cargar). */
const verN = async (page: Page) => {
  if (enColumna(page)) {
    if (await page.locator("[data-marketplace-has-more]").count()) return Infinity;
    return page.locator("[data-marketplace-row]").count();
  }
  const texto = (await page.locator("[data-filters-see]").innerText()).replace(/\./g, "");
  const n = texto.match(/\d+/);
  return n ? Number(n[0]) : NaN;
};

async function abrirFiltros(page: Page) {
  if (enColumna(page)) {
    await expect(filtros(page)).toBeVisible();
    await expect(page.locator('button[data-chip="filters"]').filter({ visible: true })).toHaveCount(0);
    await page.waitForLoadState("networkidle").catch(() => {});
    return;
  }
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
    const respuesta = enColumna(page) ? page.waitForResponse((res) => res.url().includes("/api/marketplace/results")) : null;
    await opcion.click();
    await respuesta;
    if (respuesta) await page.waitForTimeout(300); // la lista se pinta con lo que llegó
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
  test("Solicitudes: los filtros están y la Zona o la Categoría cambian los resultados", async ({ page }) => {
    await gotoOK(page, "/solicitudes");
    const hay = await page.locator('a[href*="/solicitudes/"]').count();
    test.skip(hay === 0, "No hay solicitudes publicadas.");
    await abrirFiltros(page);
    const zona = filtros(page).locator('[data-filter-group="province"]');
    const categoria = filtros(page).locator('[data-filter-group="category"]');
    expect((await zona.count()) + (await categoria.count())).toBeGreaterThan(0);
    let cambio = false;
    if (await zona.count()) cambio = (await probarGrupo(page, zona, "data-province-option", "location")).cambio;
    if (!cambio && (await categoria.count())) cambio = (await probarGrupo(page, categoria, "data-category-option", "categoria")).cambio;
    expect(cambio, "algún filtro de Solicitudes debe acotar la lista").toBe(true);
    // The place is what is searched, not a filter (owner 2026-12-27): it does not turn «Limpiar» on; «Todo el país» takes it off.
    if (await zona.count()) {
      await zona.locator('[data-province-option]:not([data-province-option="all"])').first().click();
      await expect.poll(() => new URL(page.url()).searchParams.get("location")).toBeTruthy();
      // On phones the button of the sheet always shows, off while there is nothing to clear.
      await expect(filtros(page).locator("[data-filters-clear]:not([disabled])")).toHaveCount(0);
      await zona.locator('[data-province-option="all"]').click();
      await expect.poll(() => new URL(page.url()).searchParams.get("location")).toBeNull();
    }
  });

  test("Empleos: Modalidad, Tipo de empleo y Experiencia primero, solo con resultados, y filtran", async ({ page }) => {
    await gotoOK(page, "/empleos");
    await abrirFiltros(page);
    const ids = await filtros(page).locator("[data-filter-group]").evaluateAll((n) => n.map((s) => s.getAttribute("data-filter-group")));
    const titulos: Record<string, string> = { workplace: "Modalidad", employment: "Tipo de empleo", experience: "Experiencia" };
    const primeros = Object.keys(titulos).filter((id) => ids.includes(id));
    expect(ids.slice(0, primeros.length)).toEqual(primeros);
    for (const id of primeros) {
      await expect(filtros(page).locator(`[data-filter-group="${id}"] h3`)).toHaveText(titulos[id]!);
      // «Cualquier…» y al menos dos opciones que cambian la lista.
      expect(await filtros(page).locator(`[data-${id}-option]`).count()).toBeGreaterThan(2);
    }
    test.skip(!primeros.includes("workplace") || !primeros.includes("employment"), "Las vacantes no se reparten en modalidades y tipos.");
    const r = await probarGrupo(page, filtros(page).locator('[data-filter-group="workplace"]'), "data-workplace-option", "workplace");
    const r2 = r.cambio ? r : await probarGrupo(page, filtros(page).locator('[data-filter-group="employment"]'), "data-employment-option", "employment");
    expect(r2.cambio, "Modalidad o Tipo de empleo debe acotar la lista").toBe(true);
    await filtros(page).locator('[data-workplace-option]:not([data-workplace-option="all"])').first().click();
    await expect.poll(() => new URL(page.url()).searchParams.get("workplace")).toBeTruthy();
    await filtros(page).locator("[data-filters-clear]").click();
    await expect.poll(() => new URL(page.url()).searchParams.get("workplace")).toBeNull();
  });

  test("Promociones: los órdenes que cambian algo, y Categoría o Zona cambian los resultados", async ({ page }) => {
    await gotoOK(page, "/promociones");
    await abrirFiltros(page);
    const categoria = filtros(page).locator('[data-filter-group="category"]');
    const zona = filtros(page).locator('[data-filter-group="province"]');
    let cambio = false;
    if (await categoria.count()) cambio = (await probarGrupo(page, categoria, "data-category-option", "categoria")).cambio;
    if (!cambio && (await zona.count())) cambio = (await probarGrupo(page, zona, "data-province-option", "location")).cambio;
    test.skip(!(await categoria.count()) && !(await zona.count()), "Las promociones no se reparten en categorías ni zonas.");
    expect(cambio).toBe(true);
    const descuento = filtros(page).locator('[data-sort-option="descuento"]');
    if (!(await descuento.count())) return; // ninguna promoción de hoy tiene un descuento distinto
    await descuento.click();
    await expect.poll(() => new URL(page.url()).searchParams.get("orden")).toBe("descuento");
    await filtros(page).locator("[data-filters-clear]").click();
    await expect.poll(() => new URL(page.url()).searchParams.get("orden")).toBeNull();
  });

  test("A place searched on a board does not count as a filter, and clearing a filter keeps it", async ({ page }) => {
    for (const ruta of ["/solicitudes", "/empleos", "/promociones"]) {
      await gotoOK(page, `${ruta}?location=Alajuela`);
      await expect(page.locator("[data-filters-clear]").filter({ visible: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^(Limpiar filtros|Filtros.*\d)/ }).filter({ visible: true })).toHaveCount(0);
    }
    await gotoOK(page, "/empleos?location=Alajuela&workplace=onsite");
    await abrirFiltros(page);
    await filtros(page).locator("[data-filters-clear]").click();
    await expect.poll(() => new URL(page.url()).searchParams.get("workplace")).toBeNull();
    expect(new URL(page.url()).searchParams.get("location")).toBe("Alajuela");
  });

  test("Sin desplazamiento lateral con los filtros a la vista", async ({ page }) => {
    for (const ruta of ["/solicitudes", "/empleos", "/promociones"]) {
      await gotoOK(page, ruta);
      await abrirFiltros(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.keyboard.press("Escape");
    }
  });
});
