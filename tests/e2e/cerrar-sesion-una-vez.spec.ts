import { test, expect, type Page } from "playwright/test";
import { gotoOK, isMobileProject, loginAs, waitForInteractivePage } from "./helpers";

// 16-dic-2026 (dueño): al salir, «Cerrando sesión…» aparecía, se iba, volvía a
// aparecer y solo entonces quedaba la portada. Debe verse UNA vez e ir directo a "/".
// La cuenta es de prueba; la contraseña llega por variable de entorno.
const EMAIL = process.env.E2E_CLIENTE_MANUAL_EMAIL ?? "cliente.manual@contratacr.test";
const PASSWORD = process.env.E2E_CLIENTE_MANUAL_PASSWORD ?? "";

/** Cuenta, cuadro a cuadro y a través de la recarga completa, cuántas veces
 *  el aviso pasa de no estar a estar en pantalla. */
async function grabarAviso(page: Page) {
  const apariciones: string[] = [];
  await page.exposeFunction("__avisoCerrando", (ruta: string) => { apariciones.push(ruta); });
  await page.addInitScript(() => {
    let antes = false;
    const mirar = () => {
      const ahora = [...document.querySelectorAll("[role=status]")].some((e) => /Cerrando sesi|Logging out/.test(e.textContent ?? ""));
      if (ahora && !antes) (window as unknown as { __avisoCerrando?: (r: string) => void }).__avisoCerrando?.(location.pathname);
      antes = ahora;
      requestAnimationFrame(mirar);
    };
    requestAnimationFrame(mirar);
  });
  return apariciones;
}

/** Abre el menú de la cuenta (computadora) y pulsa «Salir». */
async function salirDelMenuDeCuenta(page: Page) {
  const salir = page.getByRole("button", { name: /^(Salir|Cerrar sesión)$/ }).filter({ visible: true }).first();
  await expect(async () => {
    if (!(await salir.isVisible())) await page.locator("[data-account-menu-button]").filter({ visible: true }).first().click();
    await expect(salir).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await salir.click({ noWaitAfter: true });
}

async function salirYComprobar(page: Page, apariciones: string[], pulsarSalir: () => Promise<void>) {
  await pulsarSalir();
  await page.waitForURL((url) => url.pathname === "/" && url.search === "", { timeout: 30_000 });
  await page.waitForLoadState("load");
  // Margen para un segundo aviso tardío (la falla volvía a encenderlo tras hidratar).
  await page.waitForTimeout(2_500);
  expect(apariciones, `apariciones del aviso: ${apariciones.join(", ")}`).toHaveLength(1);
  expect(new URL(page.url()).pathname).toBe("/");
  await expect(page.locator("[role=status]").filter({ hasText: /Cerrando sesi/ })).toHaveCount(0);
  await expect(page.locator("[data-account-menu-button], [data-menu-account]").filter({ visible: true })).toHaveCount(0);
}

test.describe("Cerrar sesión: el aviso se ve una sola vez", () => {
  test.skip(!PASSWORD, "Falta E2E_CLIENTE_MANUAL_PASSWORD");

  test("desde Mi panel", async ({ page }, testInfo) => {
    const apariciones = await grabarAviso(page);
    await loginAs(page, EMAIL, PASSWORD);
    await salirYComprobar(page, apariciones, async () => {
      if (isMobileProject(testInfo)) {
        await page.locator("[data-panel-sign-out]").filter({ visible: true }).first().click({ noWaitAfter: true });
      } else {
        await salirDelMenuDeCuenta(page);
      }
    });
  });

  test("desde otra página", async ({ page }, testInfo) => {
    const apariciones = await grabarAviso(page);
    await loginAs(page, EMAIL, PASSWORD);
    if (isMobileProject(testInfo)) {
      await gotoOK(page, "/yo");
      await waitForInteractivePage(page);
      await salirYComprobar(page, apariciones, async () => {
        await page.locator("[data-me-home]").getByRole("button", { name: /^Salir$/ }).click({ noWaitAfter: true });
      });
    } else {
      await gotoOK(page, "/profesionales");
      await salirYComprobar(page, apariciones, async () => {
        await salirDelMenuDeCuenta(page);
      });
    }
  });
});
