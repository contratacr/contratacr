import { expect, test, type Page } from "playwright/test";
import { gotoOK } from "./helpers";

// Phones: with the «Filtros» sheet open, the browser's back (or the gesture) closes the sheet and keeps the section, the
// filters already chosen and what was behind; it used to leave the section. Filters rewrite the address while the sheet is
// open, so closing must also leave the page's own entry with the new address (src/lib/cerrar-con-atras.ts, `sigueDireccion`).
const SECCIONES = ["/profesionales", "/restaurantes", "/empleos", "/promociones", "/solicitudes"];
const hoja = (page: Page) => page.getByRole("dialog", { name: "Filtros", exact: true });
const profundidad = (page: Page) => page.evaluate(() => Number(history.state?.ccrCapa ?? 0));
const direccion = (page: Page) => page.evaluate(() => location.pathname + location.search);
const atras = (page: Page) => page.evaluate(() => history.back());

async function abrir(page: Page) {
  const boton = page.locator('[data-chip="filters"]').filter({ visible: true }).first();
  await expect(boton).toBeEnabled();
  await expect(async () => { if (!(await hoja(page).count())) await boton.click(); await expect(hoja(page)).toBeVisible({ timeout: 1500 }); }).toPass();
  await expect.poll(() => profundidad(page)).toBe(1);
}
/** Taps the last option of the sheet that is not chosen; null when this database offers none. «Más cercanos» is left out:
 *  without the location permission it changes nothing and says so (it was the last one when only the order is offered). */
async function elegir(page: Page): Promise<string | null> {
  const antes = await direccion(page);
  const opcion = hoja(page).locator('[aria-pressed="false"], [aria-checked="false"], a[data-filter-option][aria-current="false"]').and(page.locator(':not([data-filter-option="cercania"])')).filter({ visible: true }).last();
  if (!(await opcion.waitFor({ timeout: 5000 }).then(() => true, () => false))) return null;
  await opcion.click();
  await expect.poll(() => direccion(page), { timeout: 20_000 }).not.toBe(antes);
  return direccion(page);
}

test.beforeEach(async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1280) >= 1024, "The sheet is the phone's; computers keep the filters open.");
  await page.addInitScript(() => localStorage.setItem("ccr:native-first-run-onboarding:v12", "1"));
});

for (const seccion of SECCIONES) {
  test(`${seccion}: back closes the filters and keeps what was chosen`, async ({ page }) => {
    test.setTimeout(120_000);
    await gotoOK(page, "/ayuda");
    await gotoOK(page, seccion);
    const marco = () => page.evaluate(() => (window as unknown as { __mismo?: number }).__mismo);
    await page.evaluate(() => { (window as unknown as { __mismo?: number }).__mismo = 1; });

    // Nothing chosen: back closes it and the section stays.
    await abrir(page); await atras(page);
    await expect(hoja(page)).toHaveCount(0); expect(await direccion(page)).toBe(seccion); expect(await profundidad(page)).toBe(0);

    // Something chosen: back closes it, the filter stays.
    await abrir(page);
    const elegida = await elegir(page);
    if (elegida) {
      await atras(page);
      await expect(hoja(page)).toHaveCount(0); await page.waitForTimeout(800);
      expect(await direccion(page)).toBe(elegida); expect(await profundidad(page)).toBe(0);
    }

    // Closed with «Ver resultados»: same address, and nothing left in the history.
    await abrir(page);
    const segunda = await elegir(page);
    await page.locator("[data-filters-see]").click();
    await expect(hoja(page)).toHaveCount(0); await expect.poll(() => profundidad(page)).toBe(0); await page.waitForTimeout(800);
    if (segunda) expect(await direccion(page)).toBe(segunda);
    expect(await marco()).toBe(1);

    // One more back leaves the section, as always.
    await atras(page).catch(() => {});
    await page.waitForURL("**/ayuda");
  });
}

test("reloading with the sheet open keeps the filter and leaves nothing behind", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoOK(page, "/ayuda");
  await gotoOK(page, "/empleos");
  await abrir(page);
  const elegida = await elegir(page);
  test.skip(!elegida, "No job filters in this database.");
  await page.reload();
  await expect.poll(() => profundidad(page)).toBe(0); await page.waitForTimeout(1500);
  expect(await direccion(page)).toBe(elegida);
  await atras(page).catch(() => {});
  await page.waitForURL("**/ayuda");
});

test("back before the filtered results arrive: the sheet closes and the filter still applies", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoOK(page, "/ayuda");
  await gotoOK(page, "/profesionales");
  await abrir(page);
  await page.route("**/profesionales?**", async (ruta) => { await new Promise((r) => setTimeout(r, 1500)); await ruta.continue(); });
  const opcion = hoja(page).locator('[data-filter-option="experience"]');
  if (!(await opcion.waitFor({ timeout: 5000 }).then(() => true, () => false))) test.skip(true, "No order options in this database.");
  await opcion.click(); await page.waitForTimeout(150);
  await atras(page);
  await expect(hoja(page)).toHaveCount(0);
  await expect.poll(() => direccion(page), { timeout: 20_000 }).toContain("?");
  await page.waitForTimeout(800);
  expect(await profundidad(page)).toBe(0);
  await atras(page).catch(() => {});
  await page.waitForURL("**/ayuda");
});

// The notice of a denied location sat on the line that closes the order group and read as struck through (2026-12-30).
test("«Más cercanos» without permission: the notice sits below the order, clear of its line", async ({ page }) => {
  await gotoOK(page, "/profesionales");
  await abrir(page);
  await hoja(page).locator('[data-filter-option="cercania"]').click();
  const aviso = hoja(page).locator("[data-sort-location-error]");
  await expect(aviso).toBeVisible();
  const grupo = (await hoja(page).locator('[data-filter-group="sort"]').boundingBox())!;
  expect((await aviso.boundingBox())!.y).toBeGreaterThanOrEqual(grupo.y + grupo.height);
});
