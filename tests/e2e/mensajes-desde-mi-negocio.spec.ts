// Dueño (2026-12-30): al tocar Mensajes o Notificaciones dentro de «Mi negocio» no había cómo volver. Se abren con una flecha que
// regresa a la misma pantalla. La pantalla de «Mi negocio» se anota en el historial (no hace falta el plan Pro para esto).
import { expect, test, type Page } from "playwright/test";
import { gotoOK, loginAs, waitForInteractivePage } from "./helpers";
import { canRunSeededRegression, regressionAdminClient } from "./seed";
import { cleanupDisposableAccount, createDisposableAccount } from "./disposable-account";

const NEGOCIO = "/es/dashboard/pro?tab=pro_agenda&estado=confirmadas";

test("Mensajes y Notificaciones abiertas desde Mi negocio vuelven a la misma pantalla", async ({ page }) => {
  test.skip(!canRunSeededRegression(), "Isolated TEST account required");
  test.setTimeout(240_000);
  const telefono = (page.viewportSize()?.width ?? 1280) < 1024;
  const account = await createDisposableAccount({ prefix: "desde-negocio" });
  const flecha = (p: Page) => telefono ? p.locator("[data-ccr-section-back]").filter({ visible: true }) : p.locator("[data-volver-a-mi-negocio]");
  const foto = async (nombre: string) => { if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/${nombre}-${test.info().project.name}.png` }); };
  const desdeMiNegocio = async () => {
    await gotoOK(page, "/");
    await waitForInteractivePage(page);
    await expect(page.locator("[data-nav-messages]").filter({ visible: true }).first()).toBeVisible();
    await page.evaluate((ruta) => window.history.pushState(null, "", ruta), NEGOCIO);
  };
  const enMiNegocio = () => expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search).toBe(NEGOCIO);
  try {
    await loginAs(page, account.email, account.password);

    await desdeMiNegocio();
    await page.locator("[data-nav-messages]").filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/mensajes/);
    await expect(flecha(page)).toBeVisible();
    if (telefono) await expect(page.locator("[data-ccr-menu-burger]").filter({ visible: true })).toHaveCount(0);
    await expect(page.getByText("No hay conversaciones todavía")).toBeVisible();
    await foto("mensajes-desde-negocio");
    await page.reload();
    await waitForInteractivePage(page);
    await expect(flecha(page)).toBeVisible();
    await flecha(page).click();
    await enMiNegocio();

    await desdeMiNegocio();
    await page.getByRole("button", { name: "Notificaciones", exact: true }).filter({ visible: true }).first().click();
    if (!telefono) await page.getByRole("button", { name: "Ver todas las notificaciones" }).click();
    await expect(page).toHaveURL(/\/notificaciones/);
    await expect(flecha(page)).toBeVisible();
    await foto("notificaciones-desde-negocio");
    await flecha(page).click();
    await enMiNegocio();

    // A notice tapped in the list leads to its screen, and each arrow goes one step back: the list, then Mi negocio.
    await regressionAdminClient().from("notifications").insert({ user_id: account.id, type: "support_reply", title: "Respuesta de soporte", message: "Aviso de prueba", data: { push_suppressed: true, link: "/dashboard/profesional?tab=soporte" } }).throwOnError();
    if (telefono) {
      await desdeMiNegocio();
      await page.getByRole("button", { name: /^Notificaciones/ }).filter({ visible: true }).first().click();
      await expect(page).toHaveURL(/\/notificaciones/);
      await page.getByRole("button", { name: /Soporte respondió/ }).filter({ visible: true }).first().click();
      await expect(page).toHaveURL(/tab=soporte/);
      await expect(page.locator("[data-ccr-section-back]").filter({ visible: true })).toBeVisible();
      await page.locator("[data-ccr-section-back]").filter({ visible: true }).click();
      await expect(page).toHaveURL(/\/notificaciones/);
      await expect(flecha(page)).toBeVisible();
      await flecha(page).click();
      await enMiNegocio();
    }

    // The system's own «atrás».
    await desdeMiNegocio();
    await page.locator("[data-nav-messages]").filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/mensajes/);
    await page.goBack();
    await enMiNegocio();

    // From the home page they stay as before: the index of the site, with its menu.
    await gotoOK(page, "/");
    await waitForInteractivePage(page);
    await page.locator("[data-nav-messages]").filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/mensajes/);
    if (telefono) await expect(page.locator("[data-ccr-menu-burger]").filter({ visible: true }).first()).toBeVisible();
    await expect(flecha(page)).toHaveCount(0);
    await foto("mensajes-desde-inicio");
  } finally {
    await cleanupDisposableAccount(account);
  }
});
