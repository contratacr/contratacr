import { test, expect, type Page } from 'playwright/test';
import { waitForInteractivePage } from './helpers';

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
