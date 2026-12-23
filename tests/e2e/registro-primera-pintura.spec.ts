import { expect, test } from "playwright/test";

// Owner rule: everything paints at once and a section never loads as a spinner. The three registration screens sent an empty
// page with a spinner to everybody until the browser had checked the session, which the server already knows.
const PANTALLAS = [
  ["/registro", /Busco servicios/],
  ["/registro/cliente", /Crear cuenta/],
  ["/registro/profesional", /Crear cuenta|Correo/],
  ["/en/registro", /I.m looking for services|Looking for services|services/i],
] as const;

test.describe("first HTML", () => {
  test.use({ javaScriptEnabled: false });
  for (const [ruta, texto] of PANTALLAS) {
    test(`${ruta}: the form comes in the first HTML, not a spinner`, async ({ page }) => {
      await page.goto(ruta);
      await expect(page.locator("main").first()).toBeVisible();
      await expect(page.locator("main").first()).toContainText(texto);
      expect(await page.locator(".animate-spin:visible").count()).toBe(0);
    });
  }
});

for (const [ruta] of PANTALLAS) {
  test(`${ruta}: the same screen after hydration, without errors`, async ({ page }) => {
    const errores: string[] = [];
    page.on("pageerror", (e) => errores.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && /hydrat|did not match/i.test(m.text())) errores.push(m.text()); });
    // Every frame of the first two seconds: once the screen is there it does not go away.
    await page.addInitScript(() => {
      const w = window as unknown as { __perdida: number }; w.__perdida = 0; let vista = false;
      const paso = () => { const hay = [...document.querySelectorAll("main")].some((m) => m.getClientRects().length > 0); if (hay) vista = true; else if (vista) w.__perdida += 1; requestAnimationFrame(paso); };
      requestAnimationFrame(paso);
    });
    await page.goto(ruta, { waitUntil: "load" });
    await page.waitForTimeout(2000);
    expect(errores).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { __perdida: number }).__perdida)).toBe(0);
  });
}
