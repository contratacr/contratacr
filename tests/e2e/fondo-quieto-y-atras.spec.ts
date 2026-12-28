import { expect, test, type Page } from 'playwright/test';
import { gotoOK, loginAs, waitForInteractivePage } from './helpers';

// Owner, 2026-12-23 (iPhone): with a window open the page behind it scrolled; back from a chat left two screens; back from the
// assistant showed the previous screen, the assistant and the previous screen. The two-screen skip of the iPhone's own swipe
// (an entry added without a tap) is not reproduced by Playwright: here only the entries themselves are checked.
const PERFIL = '/estudio-delta-ae9caa2b1f';

async function arrastrar(page: Page, desdeY: number, hastaY: number, x = 195) {
  const cdp = await page.context().newCDPSession(page);
  const punto = (y: number) => [{ x, y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: punto(desdeY) });
  for (let i = 1; i <= 12; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: punto(desdeY + ((hastaY - desdeY) * i) / 12) });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(500);
}
/** Where the page is drawn, whichever element scrolls it (the window or the app's <main>). */
const fondo = (page: Page) => page.evaluate(() => {
  const h = [...document.querySelectorAll('main h1, main h2')].find((e) => (e as HTMLElement).offsetHeight);
  return Math.round(h!.getBoundingClientRect().top);
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('ccr:native-first-run-onboarding:v12', '1'));
});

test('con «Reportar reseña» abierta, arrastrar no mueve la página y al cerrar sigue donde estaba', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium' || !test.info().project.use.hasTouch, 'Needs real touch through CDP.');
  await gotoOK(page, PERFIL);
  await waitForInteractivePage(page);
  await page.locator('button').filter({ hasText: /^Reseñas/, visible: true }).first().click();
  await page.waitForTimeout(1200);
  const reportar = page.getByRole('button', { name: 'Reportar reseña' }).filter({ visible: true }).first();
  if (!(await reportar.waitFor({ timeout: 20_000 }).then(() => true, () => false))) test.skip(true, 'No reviewed profile in this database.');
  await reportar.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const antes = await fondo(page);
  // Without a window the same drag does move it: the test would otherwise pass with a dead finger.
  await arrastrar(page, 600, 300);
  if ((await fondo(page)) === antes) await arrastrar(page, 300, 600);
  expect(await fondo(page)).not.toBe(antes);
  await reportar.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const abierta = await fondo(page);
  await reportar.click();
  const hoja = page.locator('.app-bottom-sheet').first();
  await expect(hoja).toBeVisible();
  await page.waitForTimeout(500);
  expect(await fondo(page)).toBe(abierta);
  const borde = Math.round((await hoja.boundingBox())!.y);
  for (const [y1, y2] of [[borde - 10, 20], [30, borde - 10], [borde + 30, 60], [borde + 300, borde], [borde + 150, 800]]) {
    await arrastrar(page, y1!, y2!);
    expect(await fondo(page), `drag ${y1} to ${y2}`).toBe(abierta);
  }
  await page.goBack();
  await expect(hoja).toHaveCount(0);
  await expect.poll(() => fondo(page)).toBe(abierta);
  expect(new URL(page.url()).pathname).toBe(PERFIL);
});

test('chat abierto por un enlace o recargado: atrás va a la lista, y de ahí a la pantalla anterior', async ({ page }) => {
  test.skip(!process.env.E2E_TEST_PASSWORD, 'Needs the seeded client account.');
  await loginAs(page, 'e2e.client@contratacr.test', process.env.E2E_TEST_PASSWORD!);
  await gotoOK(page, '/empleos');
  await gotoOK(page, '/mensajes');
  const filas = page.locator('.ccr-direct-chat-list .ccr-fila-chat').filter({ visible: true });
  await filas.first().click();
  const flecha = page.locator('[data-native-back="conversations"]').filter({ visible: true });
  await expect(flecha).toBeVisible();
  await page.reload();
  await expect(flecha).toBeVisible();
  await page.locator('.ccr-direct-chat-thread-scroll').first().click({ position: { x: 5, y: 5 } });
  await expect.poll(() => page.evaluate(() => Number(history.state?.ccrCapa ?? 0))).toBe(1);
  // At a person's pace: two backs within 100 ms of a reload, with the page still starting, is not a gesture anyone makes.
  await page.waitForTimeout(800);
  await page.goBack();
  await expect(filas.first()).toBeVisible();
  // On a computer the list never leaves the screen, so seeing it does not say that the address is already back.
  await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search).toBe('/mensajes');
  await page.waitForTimeout(800);
  await page.goBack();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/empleos');
});

test('volver a una pantalla que hay que pedir de nuevo la cubre su espera, no la que se dejó', async ({ page }) => {
  await gotoOK(page, '/empleos');
  await waitForInteractivePage(page);
  await page.evaluate(() => (window as unknown as { next: { router: { push(u: string): void } } }).next.router.push('/asistente'));
  await expect.poll(() => new URL(page.url()).pathname).toBe('/asistente');
  await page.reload();
  await waitForInteractivePage(page);
  // The iPhone's swipe marks the event like this.
  await page.evaluate(() => {
    Object.defineProperty(PopStateEvent.prototype, 'hasUAVisualTransition', { configurable: true, get: () => true });
    const w = window as unknown as { vistas: string[] };
    w.vistas = [];
    addEventListener('popstate', () => {
      const ver = () => {
        const cubierta = !!document.querySelector('[data-regreso-en-camino]');
        const asistente = !!document.querySelector('[data-asistente-pantalla], main textarea');
        w.vistas.push(cubierta ? 'espera' : asistente ? 'asistente' : 'anterior');
        if (w.vistas.length < 200) requestAnimationFrame(ver);
      };
      setTimeout(() => requestAnimationFrame(ver), 0);
    });
  });
  await page.goBack({ waitUntil: 'commit' });
  await expect.poll(() => page.evaluate(() => (window as unknown as { vistas: string[] }).vistas.at(-1)), { timeout: 20_000 }).toBe('anterior');
  await expect(page.locator('[data-regreso-en-camino]')).toHaveCount(0);
  const vistas = await page.evaluate(() => (window as unknown as { vistas: string[] }).vistas);
  expect(vistas.filter((v) => v === 'asistente')).toEqual([]);
  expect(vistas[0]).toBe('espera');
});
