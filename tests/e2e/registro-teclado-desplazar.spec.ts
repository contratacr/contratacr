import { test, expect, type Page } from "playwright/test";
import { gotoOK, isMobileProject, waitForInteractivePage } from "./helpers";

// «SE DEVUELVE» (21-dic-2026, iPhone y app): en «Cuenta profesional» y en el registro de cliente, con el teclado
// abierto, deslizar la página la hacía volver al campo enfocado. ViewportEnvironment volvía a centrar el campo en cada
// aviso `scroll`/`resize` del visualViewport, y en iOS deslizar con el teclado arriba mueve justo ese viewport.
// Aquí el teclado se simula con un visualViewport falso (el emulador no tiene teclado): el campo se acerca una vez al
// subir el teclado y, después, lo que la persona desplaza se queda.

const ALTO_TECLADO = 336;

async function tecladoFalso(page: Page) {
  await page.addInitScript((alto) => {
    const estado = { abierto: false };
    const vv = new EventTarget();
    const def = (nombre: string, get: () => number) => Object.defineProperty(vv, nombre, { get, configurable: true });
    def("height", () => window.innerHeight - (estado.abierto ? alto : 0));
    def("width", () => window.innerWidth);
    def("offsetTop", () => 0);
    def("offsetLeft", () => 0);
    def("pageTop", () => window.scrollY);
    def("pageLeft", () => window.scrollX);
    def("scale", () => 1);
    Object.defineProperty(window, "visualViewport", { get: () => vv, configurable: true });
    (window as unknown as { __teclado: (abierto: boolean) => void }).__teclado = (abierto) => {
      estado.abierto = abierto;
      vv.dispatchEvent(new Event("resize"));
    };
    (window as unknown as { __avisoViewport: () => void }).__avisoViewport = () => {
      vv.dispatchEvent(new Event("scroll"));
      vv.dispatchEvent(new Event("resize"));
    };
  }, ALTO_TECLADO);
}

async function desplazarConTecladoAbierto(page: Page, campo: ReturnType<Page["locator"]>, browserName: string) {
  await expect(campo).toBeVisible({ timeout: 30_000 });
  await campo.focus();
  await campo.pressSequentially("Sod", { delay: 30 });
  await page.evaluate(() => (window as unknown as { __teclado: (a: boolean) => void }).__teclado(true));
  await expect.poll(() => page.evaluate(() => document.documentElement.hasAttribute("data-keyboard-open"))).toBe(true);
  // El acercamiento del campo (al enfocar y al subir el teclado) ya terminó.
  await page.waitForTimeout(700);
  await expect(campo).toBeFocused();

  const antes = await page.evaluate(() => window.scrollY);
  const maximo = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  expect(maximo, "la página debe poder desplazarse").toBeGreaterThanOrEqual(200);
  // Hacia el lado que tenga espacio: abajo si se puede, si no arriba.
  const delta = maximo - antes >= 200 ? 300 : -300;
  if (browserName === "webkit") {
    // WebKit móvil no admite rueda en Playwright: el arrastre se avisa como en el iPhone y la página se mueve.
    await page.evaluate((d) => {
      document.dispatchEvent(new Event("touchmove", { bubbles: true }));
      window.scrollBy({ top: d, behavior: "instant" });
    }, delta);
  } else {
    await page.mouse.move(195, 300);
    await page.mouse.wheel(0, delta);
  }
  await expect.poll(() => page.evaluate(() => window.scrollY)).not.toBe(antes);
  const movido = await page.evaluate(() => window.scrollY);

  // Lo que hace iOS mientras se desliza con el teclado arriba: avisa scroll/resize del visualViewport varias veces.
  for (let i = 0; i < 4; i++) {
    await page.evaluate(() => (window as unknown as { __avisoViewport: () => void }).__avisoViewport());
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(500);
  const despues = await page.evaluate(() => window.scrollY);
  expect(Math.abs(despues - movido), `la página volvió de ${movido} a ${despues}`).toBeLessThanOrEqual(2);
  await expect(campo).toBeFocused();
}

test.describe("registro con el teclado abierto: se puede desplazar", () => {
  test.use({ serviceWorkers: "block" });

  test("registro profesional: nombre del negocio", async ({ page, browserName }, testInfo) => {
    test.skip(!isMobileProject(testInfo), "El teclado en pantalla es del teléfono.");
    await page.route("**/api/negocio/buscar**", (route) => route.fulfill({ json: { items: [] } }));
    await tecladoFalso(page);
    await gotoOK(page, "/registro/profesional");
    await waitForInteractivePage(page);
    await desplazarConTecladoAbierto(page, page.locator("#registro-nombre-negocio"), browserName);
  });

  // El formulario de cliente cabe entero en 844 px. En la app el WebView se encoge con el teclado y lo que queda
  // visible se desplaza: aquí se reproduce con una pantalla más baja, para que haya algo que desplazar.
  test.describe("pantalla baja", () => {
    test.use({ viewport: { width: 390, height: 560 } });
    test("registro de cliente: primer campo", async ({ page, browserName }, testInfo) => {
      test.skip(!isMobileProject(testInfo), "El teclado en pantalla es del teléfono.");
      await tecladoFalso(page);
      await gotoOK(page, "/registro/cliente");
      await waitForInteractivePage(page);
      const campo = page.locator("main input:not([type=hidden]):not([type=checkbox]):not([type=radio])").filter({ visible: true }).first();
      await desplazarConTecladoAbierto(page, campo, browserName);
    });
  });
});
