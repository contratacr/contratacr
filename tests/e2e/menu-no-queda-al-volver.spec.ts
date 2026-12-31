import { expect, test, type Page } from 'playwright/test';
import { gotoOK, waitForInteractivePage } from './helpers';

// Owner, 2026-12-31 (iPhone): swiping back showed the previous screen with the side menu open, then it closed. The iPhone keeps a
// picture of the screen at the moment an entry of the history is added and shows it during the swipe. Playwright cannot see that
// picture: what is checked is that no entry is ever added with the menu on screen, and that one «atrás» returns to the screen
// the menu was opened from.
test.use({ serviceWorkers: 'block' });
type Ventana = { conMenu: string[] };
const menu = '.ccr-menu-completo.ccr-menu-abierto, [data-negocio-menu-abierto]';
const ruta = (page: Page) => { const u = new URL(page.url()); return u.pathname + u.search; };

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((selector) => {
    localStorage.setItem('ccr:native-first-run-onboarding:v12', '1');
    const w = window as unknown as Ventana;
    w.conMenu = [];
    // Under every wrapper of the app: what reaches here is what the browser records.
    const push = History.prototype.pushState;
    History.prototype.pushState = function (data, unused, url) {
      const abierto = [...document.querySelectorAll(selector)].some((e) => getComputedStyle(e).visibility !== 'hidden' && e.getClientRects().length > 0 && e.getBoundingClientRect().right > 1);
      const otra = url != null && new URL(String(url), location.href).href !== location.href;
      if (abierto && otra) w.conMenu.push(String(url));
      return push.call(this, data, unused, url);
    };
  }, menu);
});

async function abrirMenu(page: Page) {
  await page.locator('[data-menu-burger], [data-ccr-menu-burger], button[aria-label="Abrir menú"]').filter({ visible: true }).first().click();
  // Some sections keep a second navbar that opens with the same tap: the one on top.
  const caja = page.locator('.ccr-menu-completo.ccr-menu-abierto').filter({ visible: true }).first();
  await expect(caja).toBeVisible();
  // The slide is over and the menu has its entry of the history.
  await expect.poll(() => page.evaluate(() => Number(history.state?.ccrCapa ?? 0))).toBe(1);
  await page.waitForTimeout(350);
  return caja;
}

test('ir por una fila del menú y volver: una sola entrada nueva y ninguna foto con el menú', async ({ page }) => {
  await gotoOK(page, '/');
  await waitForInteractivePage(page);
  for (const destino of ['/servicios', '/empleos', '/solicitudes', '/promociones']) {
    const origen = ruta(page);
    const indice = () => page.evaluate(() => (window as unknown as { navigation: { currentEntry: { index: number } } }).navigation.currentEntry.index);
    const antes = await indice();
    const caja = await abrirMenu(page);
    const enlace = caja.locator(`a[href="${destino}"]`).first();
    if (!(await enlace.count())) { await page.locator('[data-menu-close]').filter({ visible: true }).first().click(); continue; }
    await enlace.click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(destino);
    await expect(page.locator('.ccr-menu-completo.ccr-menu-abierto').filter({ visible: true })).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as Ventana).conMenu), `entries added with the menu open on the way to ${destino}`).toEqual([]);
    // The menu's entry became the new screen's: no step of the menu is left in between.
    expect(await indice()).toBe(antes + 1);
    expect(await page.evaluate(() => Number(history.state?.ccrCapa ?? 0))).toBe(0);
    await page.goBack();
    await expect.poll(() => ruta(page)).toBe(origen);
    await expect(page.locator('.ccr-menu-completo.ccr-menu-abierto').filter({ visible: true })).toHaveCount(0);
    await page.goForward();
    await expect.poll(() => new URL(page.url()).pathname).toBe(destino);
    await page.goBack();
    await expect.poll(() => ruta(page)).toBe(origen);
    await waitForInteractivePage(page);
  }
});

test('cerrar el menú o cerrarlo con atrás sigue dejando la pantalla donde estaba', async ({ page }) => {
  await gotoOK(page, '/servicios');
  await gotoOK(page, '/empleos');
  await waitForInteractivePage(page);
  await abrirMenu(page);
  await page.locator('[data-menu-close]').filter({ visible: true }).first().click();
  await expect.poll(() => page.evaluate(() => Number(history.state?.ccrCapa ?? 0))).toBe(0);
  await abrirMenu(page);
  await page.goBack();
  await expect(page.locator('.ccr-menu-completo.ccr-menu-abierto').filter({ visible: true })).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe('/empleos');
  await page.goBack();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/servicios');
});
