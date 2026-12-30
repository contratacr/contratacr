import { test, expect, type Page } from 'playwright/test';
import { waitForInteractivePage } from './helpers';

// Menú → sección (dueño, 2026-12-21, app y web): abrir una sección desde el menú de la hamburguesa debe dejarla SIEMPRE
// arriba. El candado de scroll del menú guardaba la altura de la portada y, al soltarse tras el cambio de ruta, la
// devolvía sobre la sección nueva (a media altura). Solo atrás/adelante y perfil→resultados restauran una altura.
// Además, estructura: los negocios y lugares están en el primer nivel de Categorías (un toque a sus resultados), solo los
// servicios llevan divisiones.

async function nativa(page: Page, baseURL: string) {
  await page.context().addCookies([{ name: 'ccr_platform', value: 'native', url: baseURL }]);
  await page.addInitScript(() => {
    localStorage.setItem('ccr:native-first-run-onboarding:v12', '1');
    const bridge = { isNativePlatform: () => true };
    Object.defineProperty(window, 'Capacitor', { configurable: true, get: () => bridge, set: value => { Object.assign(bridge, value); bridge.isNativePlatform = () => true; } });
  });
}

for (const native of [false, true]) {
  for (const destino of ['/servicios', '/promociones']) {
    test(`abrir ${destino} desde el menú empieza arriba (${native ? 'app' : 'web'})`, async ({ page, baseURL }) => {
      test.skip((page.viewportSize()?.width ?? 1280) >= 1024, 'El menú de hamburguesa es del teléfono.');
      if (native) await nativa(page, baseURL!);
      await page.goto('/');
      await waitForInteractivePage(page);
      // Red lenta: la sección tarda en llegar y el menú sigue puesto mientras tanto.
      await page.route(/_rsc=/, async (route) => { await new Promise((r) => setTimeout(r, 600)); await route.continue(); });
      // En la app el que se desplaza es <main>; en la web, la ventana.
      const altura = () => page.evaluate(() => window.scrollY + (document.querySelector('main')?.scrollTop ?? 0));
      await page.evaluate(() => { window.scrollTo({ top: 900, left: 0, behavior: 'instant' }); document.querySelector('main')?.scrollTo({ top: 900, left: 0, behavior: 'instant' }); });
      await expect.poll(altura).toBeGreaterThan(300);
      await page.getByRole('button', { name: 'Abrir menú' }).filter({ visible: true }).first().click();
      const menu = page.getByRole('dialog', { name: 'Menú', exact: true });
      await expect(menu).toBeVisible();
      await menu.locator(`a[href="${destino}"]`).first().click();
      await page.waitForURL(new RegExp(`${destino}$`));
      await expect(menu).toBeHidden();
      // Tiempo para que cualquier restauración tardía del candado actuara.
      await page.waitForTimeout(900);
      expect(await altura()).toBe(0);
    });
  }
}

test('Categorías: un encabezado abre sus categorías y una categoría sus resultados, siempre desde arriba', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1280) >= 1024, 'Lista del teléfono.');
  await page.goto('/servicios');
  await waitForInteractivePage(page);
  const grupo = page.getByTestId('services-mobile-group-option').filter({ hasText: /^Restaurantes/ });
  test.skip(!(await grupo.count()), 'El directorio está apagado en este entorno.');
  await grupo.click();
  // Cada fila es una sola categoría (dueño, 2026-12-26, 72a383b2): ya no hay una fila de «todos los restaurantes».
  const fila = page.locator('[data-services-mobile] [data-group-service-row][href="/restaurantes?cuisine=pizza"]');
  await expect(fila).toBeVisible();
  // Con la lista bajada, la sección que se abre también empieza arriba.
  await fila.scrollIntoViewIfNeeded();
  // Como el dedo o la rueda: al abrirse el grupo la app lo sostiene arriba 0,6 s y solo un gesto de desplazar lo suelta.
  await page.evaluate(() => { window.dispatchEvent(new WheelEvent('wheel')); window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }); });
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  await fila.evaluate((el) => (el as HTMLElement).click());
  await page.waitForURL(/\/restaurantes\?cuisine=pizza/);
  await page.waitForTimeout(900);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
