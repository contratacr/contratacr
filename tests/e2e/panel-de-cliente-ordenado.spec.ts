// Dueño (2026-12-30): Mi panel y Mi perfil de quien no ofrece servicios, con el mismo orden y títulos que los del profesional.
import { expect, test } from "playwright/test";
import { gotoOK, loginAs, waitForInteractivePage } from "./helpers";
import { canRunSeededRegression } from "./seed";
import { cleanupDisposableAccount, createDisposableAccount } from "./disposable-account";

test("Mi panel y Mi perfil de un cliente van por grupos con título y filas planas", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1280) >= 1024, "El estilo plano es del teléfono.");
  test.skip(!canRunSeededRegression(), "Isolated TEST account required");
  test.setTimeout(180_000);
  const account = await createDisposableAccount({ prefix: "panel-ordenado" });
  try {
    await loginAs(page, account.email, account.password);
    await gotoOK(page, "/dashboard/profesional?tab=home");
    await waitForInteractivePage(page);
    const fila = page.getByTestId("panel-tab-profile").filter({ visible: true });
    // Under the «Mi perfil» title the row says «Perfil», as a professional's does.
    await expect(fila).toHaveText("Perfil");
    await expect(fila).toHaveCSS("border-top-width", "0px");
    if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/panel-cliente.png`, fullPage: true });
    await fila.click();
    const datos = page.getByText("Sus datos", { exact: true }), cuenta = page.getByText("Privacidad y cuenta", { exact: true });
    await expect(datos).toBeVisible();
    await expect(cuenta).toBeVisible();
    const alto = async (donde: string) => (await page.locator(donde).boundingBox())!.y;
    expect(await alto("#sec-basic")).toBeLessThan((await cuenta.boundingBox())!.y);
    expect((await cuenta.boundingBox())!.y).toBeLessThan(await alto("#sec-privacidad"));
    await expect(page.locator("#sec-basic > button")).toHaveCSS("border-top-width", "0px");
    if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/perfil-cliente.png`, fullPage: true });
    // An open section keeps the screen for itself: no group titles around it.
    await page.locator("#sec-basic > button").click();
    await expect(cuenta).toHaveCount(0);
  } finally {
    await cleanupDisposableAccount(account);
  }
});
