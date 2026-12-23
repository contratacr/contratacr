import { test, expect } from "playwright/test";
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from "./disposable-account";
import { gotoOK, loginAs } from "./helpers";

// La app del iPhone dibuja la página debajo de la hora. Una ventana que se estira a toda la pantalla tiene que dejar ese
// espacio: en Guías la flecha y el título quedaban encima de la hora (dueño, 2026-12-23). Se imita la app con sus clases
// y con el borde seguro del aparato; solo Chromium deja fijarlo.
const HORA = 59;

test.describe("ventanas de la app debajo de la hora", () => {
  let cuenta: DisposableAccount;
  test.beforeAll(async () => { cuenta = await createDisposableAccount({ prefix: "ventanas-hora", professional: true }); });
  test.afterAll(async () => { if (cuenta) await cleanupDisposableAccount(cuenta); });

  test("Guías deja libre la hora del iPhone", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "El borde seguro solo se puede fijar en Chromium");
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAs(page, cuenta.email, cuenta.password);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: HORA, topMax: HORA, bottom: 34, bottomMax: 34 } });
    await gotoOK(page, "/dashboard/profesional?tab=guides");
    const ventana = page.getByRole("dialog").filter({ visible: true }).first();
    await expect(ventana).toBeVisible();
    await page.evaluate(() => { for (const e of [document.documentElement, document.body]) e.classList.add("ccr-native-app", "ccr-ios-app"); });
    for (const pieza of [ventana.locator('[data-native-back="modal"]'), ventana.getByRole("heading").first()]) {
      await expect.poll(async () => (await pieza.boundingBox())!.y).toBeGreaterThanOrEqual(HORA);
    }
    // La ventana sigue tapando toda la pantalla: detrás de la hora se ve su propio fondo.
    await expect.poll(async () => (await ventana.boundingBox())!.y).toBeLessThanOrEqual(1);
  });
});
