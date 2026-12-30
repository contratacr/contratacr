import { test, expect, type Page } from 'playwright/test';
import { waitForInteractivePage } from './helpers';
import { cleanupDisposableAccount, createDisposableAccount, type DisposableAccount } from './disposable-account';
import { canRunSeededRegression, regressionAdminClient } from './seed';

// The regression base has no electrician: the map of «electricista» gets one of its own.
let electricista: DisposableAccount | undefined;
test.beforeAll(async () => {
  if (!canRunSeededRegression()) return;
  electricista = await createDisposableAccount({ prefix: 'mapa-electricista', professional: true, publicDiscoverable: true, categoryId: 'electricidad' });
  // Only a professional who marked a point is on the map.
  await regressionAdminClient().from('professionals').update({
    lat: 9.9333, lng: -84.0833,
    workplaces: [{ id: 'local-electricista', name: 'Taller', address: 'Avenida Central, San José', lat: 9.9333, lng: -84.0833, receivesClients: true }],
  }).eq('id', electricista.professionalId!).throwOnError();
});
test.afterAll(async () => { await cleanupDisposableAccount(electricista); });

// Dueño, 2026-12-21 (app de iPhone, producción): en algunas búsquedas de negocios (las secciones del directorio, p. ej.
// «Bancos y cajeros») el mapa empezaba ~140 px más abajo, tras una franja blanca bajo la tarjeta de búsqueda, y los pines
// quedaban encuadrados hacia Panamá. Esas pantallas no son la ruta de búsqueda, y el cascarón de la app les fijaba el
// <main> bajo una cabecera de 64 px + barra de estado que ahí no existe. El mapa va desde arriba, como en la web.

async function nativa(page: Page, baseURL: string) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().addCookies([{ name: 'ccr_platform', value: 'native', url: baseURL }]);
  await page.addInitScript(() => {
    localStorage.setItem('ccr:native-first-run-onboarding:v12', '1');
    const bridge = { isNativePlatform: () => true };
    Object.defineProperty(window, 'Capacitor', { configurable: true, get: () => bridge, set: value => { Object.assign(bridge, value); bridge.isNativePlatform = () => true; } });
  });
}

for (const ruta of ['/farmacias', '/bancos', '/profesionales?q=farmacias']) {
  test(`app map screen ${ruta}: the map fills from the top under the floating card, no white band`, async ({ page, baseURL }) => {
    test.skip(test.info().project.name !== 'chromium-mobile', 'Phone app layout');
    await nativa(page, baseURL!);
    await page.goto(ruta);
    await waitForInteractivePage(page);
    await expect(page.locator('[data-quick-nav-floating]')).toBeVisible();
    const cajas = await page.evaluate(() => {
      const top = (el: Element | null) => (el ? Math.round(el.getBoundingClientRect().top) : null);
      const mapa = [...document.querySelectorAll('aside, [data-places-map], .maplibregl-map')].find((el) => el.getBoundingClientRect().height > 300);
      return { main: top(document.querySelector('main')), mapa: top(mapa ?? null), layout: top(document.querySelector('.ccr-search-results-layout')) };
    });
    expect(cajas.main).toBe(0);
    expect(cajas.mapa).toBe(0);
    if (cajas.layout !== null) expect(cajas.layout).toBe(0);
  });
}

// QA de producción, 2026-12-21: en el teléfono `/restaurantes` abría casi todo océano con los pines bajo la tarjeta de
// búsqueda, y `?q=electricista` a veces (y al volver de un perfil) dejaba los pines pegados arriba. El primer encuadre
// se desplazaba dos veces por la hoja (fitBounds con su relleno y luego el relleno de la hoja otra vez). Los pines deben
// quedar en la franja visible: debajo de la tarjeta flotante y encima del borde de la hoja en reposo.
async function pinesEnLaFranja(page: Page) {
  await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.ccr-pin').first()).toBeAttached({ timeout: 20_000 });
  // The sheet re-frames 200 ms after it settles (ccr:sheet-change) and eases for 300 ms: measure after that.
  await page.waitForTimeout(1500);
  return page.evaluate(() => {
    const card = document.querySelector('[data-quick-nav-floating] [data-ccr-menu-row]') ?? document.querySelector('[data-quick-nav-floating]');
    const sheet = document.querySelector('.ccr-search-bottom-sheet');
    const arriba = card ? card.getBoundingClientRect().bottom : 0;
    const abajo = sheet ? sheet.getBoundingClientRect().top : innerHeight;
    const centros = [...document.querySelectorAll('.ccr-pin .ccr-pin-body')].map((el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })
      .filter((c) => c.x >= 0 && c.x <= innerWidth && c.y >= 0 && c.y <= innerHeight);
    const enFranja = centros.filter((c) => c.y >= arriba - 4 && c.y <= abajo + 4).length;
    const bajoLaTarjeta = centros.filter((c) => c.y < arriba - 4).length;
    return { arriba, abajo, total: centros.length, enFranja, bajoLaTarjeta };
  });
}

for (const ruta of ['/restaurantes', '/profesionales?q=electricista']) {
  for (const app of [false, true]) test(`phone map framing ${ruta}${app ? ' (app)' : ''}: the first view puts the pins between the search card and the sheet`, async ({ page, baseURL }) => {
    test.skip(test.info().project.name !== 'chromium-mobile', 'Phone results map');
    if (app) await nativa(page, baseURL!);
    await page.goto(ruta);
    await waitForInteractivePage(page);
    const r = await pinesEnLaFranja(page);
    expect(r.abajo - r.arriba).toBeGreaterThan(100);
    expect(r.enFranja, JSON.stringify(r)).toBeGreaterThan(0);
    // Pins hidden under the floating card are the bug; allow one outlier (a place drawn at the edge of a wide frame).
    expect(r.bajoLaTarjeta, JSON.stringify(r)).toBeLessThanOrEqual(1);
    expect(r.enFranja / r.total, JSON.stringify(r)).toBeGreaterThanOrEqual(0.8);
  });
}

test('phone map framing after back from a profile: the pins stay in the visible band', async ({ page }) => {
  test.skip(test.info().project.name !== 'chromium-mobile', 'Phone results map');
  await page.goto('/profesionales?q=electricista');
  await waitForInteractivePage(page);
  await pinesEnLaFranja(page);
  const perfil = page.locator('a[href*="/profesionales/"]:visible').filter({ hasNot: page.locator('[aria-hidden="true"]') }).first();
  await perfil.click();
  await page.waitForURL((url) => !url.search.includes('q=electricista'));
  await page.goBack();
  await page.waitForURL(/q=electricista/);
  const r = await pinesEnLaFranja(page);
  expect(r.enFranja, JSON.stringify(r)).toBeGreaterThan(0);
  expect(r.bajoLaTarjeta, JSON.stringify(r)).toBeLessThanOrEqual(1);
  expect(r.enFranja / r.total, JSON.stringify(r)).toBeGreaterThanOrEqual(0.8);
});
