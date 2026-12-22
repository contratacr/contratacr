import { test, expect, type Page } from 'playwright/test';
import { waitForInteractivePage } from './helpers';

// Categorías → una categoría (dueño, 2026-12-21, app y web): al tocarla se veían un instante los resultados ANTERIORES
// (o la lista tocada) y luego los nuevos. Dos búsquedas son la misma página para el router (las dos se reescriben a
// /buscar), así que Next no mostraba buscar/loading.tsx entre ellas; y como los enlaces no precargan, desde otra pantalla
// la tocada seguía hasta la primera respuesta del servidor. Ahora el marco de carga de la búsqueda sale desde el toque
// (SearchPendingScreen). Además: toda navegación nueva y toda vista que se abre dentro de una pantalla (un grupo de
// Categorías) empieza arriba; atrás sigue reponiendo la altura.

const RESULTADOS = '/profesionales/desarrollo-web';

async function nativa(page: Page, baseURL: string) {
  await page.context().addCookies([{ name: 'ccr_platform', value: 'native', url: baseURL }]);
  await page.addInitScript(() => {
    localStorage.setItem('ccr:native-first-run-onboarding:v12', '1');
    const bridge = { isNativePlatform: () => true };
    Object.defineProperty(window, 'Capacitor', { configurable: true, get: () => bridge, set: value => { Object.assign(bridge, value); bridge.isNativePlatform = () => true; } });
  });
}

/** Lo que se ve en cada cuadro desde el toque: la dirección, si hay marco de carga encima, y qué tarjetas o filas de la
 * pantalla vieja se ven DE VERDAD (lo que está arriba en su centro es suyo: tapadas por el marco no cuentan). */
async function grabarCuadros(page: Page, viejas: string) {
  await page.evaluate((selectorViejas) => {
    const w = window as unknown as { __cuadros: { url: string; carga: boolean; viejas: number }[] };
    w.__cuadros = [];
    const seVe = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || r.bottom <= 0 || r.top >= innerHeight) return false;
      const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2));
      const y = Math.min(innerHeight - 1, Math.max(0, r.top + Math.min(r.height / 2, 20)));
      const arriba = document.elementFromPoint(x, y);
      return !!arriba && el.contains(arriba);
    };
    // Solo desde el toque: antes, la pantalla vieja se ve, claro.
    let tocado = false;
    window.addEventListener('click', () => { tocado = true; }, { capture: true, once: true });
    const inicio = performance.now();
    const cuadro = () => {
      if (tocado) w.__cuadros.push({
        url: location.pathname,
        carga: !!document.querySelector('[data-search-pending], [data-search-loading]'),
        viejas: [...document.querySelectorAll(selectorViejas)].filter(seVe).length,
      });
      if (performance.now() - inicio < 6000) requestAnimationFrame(cuadro);
    };
    requestAnimationFrame(cuadro);
  }, viejas);
}
const cuadros = (page: Page) => page.evaluate(() => (window as unknown as { __cuadros: { url: string; carga: boolean; viejas: number }[] }).__cuadros);

const altura = (page: Page) => page.evaluate(() => window.scrollY + [...document.querySelectorAll('main')].reduce((s, m) => s + m.scrollTop, 0));

async function abrirCategorias(page: Page) {
  await page.getByRole('button', { name: 'Abrir menú' }).filter({ visible: true }).first().click();
  const menu = page.getByRole('dialog', { name: 'Menú', exact: true });
  await expect(menu).toBeVisible();
  await menu.locator('a[href="/servicios"]').first().click();
  await page.waitForURL(/\/servicios$/);
  await waitForInteractivePage(page);
  // La pantalla nueva insiste arriba un momento (irAlInicio, contra la inercia de iOS): se desplaza después.
  await page.waitForTimeout(900);
}

for (const native of [false, true]) {
  const donde = native ? 'app' : 'web';

  test(`Categorías → categoría: nunca la pantalla anterior, y empieza arriba (${donde})`, async ({ page, baseURL }) => {
    test.skip((page.viewportSize()?.width ?? 1280) >= 1024, 'Categorías del teléfono.');
    if (native) await nativa(page, baseURL!);
    // Categorías desde el menú (la pantalla de resultados no lleva menú: su barra es el buscador).
    await page.goto('/');
    await waitForInteractivePage(page);
    await abrirCategorias(page);
    // Red lenta: la búsqueda tarda en llegar.
    await page.route(/_rsc=/, async (route) => { await new Promise((r) => setTimeout(r, 900)); await route.continue(); });

    // Un grupo con divisiones, con la lista bajada: el grupo abre arriba.
    const grupos = page.getByTestId('services-mobile-group-option');
    await expect(grupos.first()).toBeVisible();
    await page.evaluate(() => { window.scrollTo({ top: 600, behavior: 'instant' }); document.querySelector('main')?.scrollTo({ top: 600, behavior: 'instant' }); });
    await expect.poll(() => altura(page)).toBeGreaterThan(100);
    // «Reparaciones y otros servicios» (con el directorio apagado, el último grupo): uno con servicios.
    const locales = grupos.filter({ hasText: /Reparaciones y otros servicios/ });
    await ((await locales.count()) ? locales.first() : grupos.last()).click();
    const filas = page.locator('[data-group-service-rows] a[href^="/profesionales/"]');
    await expect(filas.first()).toBeVisible();
    await page.waitForTimeout(700);
    expect(await altura(page)).toBe(0);

    // La categoría: desde el toque, el marco de carga de la búsqueda; nunca la lista tocada ni otros resultados.
    const destino = await filas.first().getAttribute('href');
    await page.evaluate(() => { window.scrollTo({ top: 300, behavior: 'instant' }); document.querySelector('main')?.scrollTo({ top: 300, behavior: 'instant' }); });
    await grabarCuadros(page, '[data-services-mobile] [data-group-service-rows], [data-pro-id]');
    await filas.first().click();
    await page.waitForURL((url) => url.pathname === destino);
    await expect(page.locator('[data-search-pending], [data-search-loading]')).toHaveCount(0, { timeout: 15_000 });
    const lista = await cuadros(page);
    const antes = lista.filter((c) => c.url === '/servicios');
    // El primer cuadro tras el toque ya es el marco (la lista vieja no vuelve a verse).
    expect(antes.length).toBeGreaterThan(0);
    expect(antes.every((c) => c.carga && c.viejas === 0), JSON.stringify(antes.slice(0, 5))).toBe(true);
    await page.waitForTimeout(400);
    expect(await altura(page)).toBe(0);
  });

  test(`resultados → otra búsqueda: nunca los resultados anteriores; atrás repone la altura (${donde})`, async ({ page, baseURL }) => {
    test.skip((page.viewportSize()?.width ?? 1280) >= 1024, 'Hoja de resultados del teléfono.');
    if (native) await nativa(page, baseURL!);
    await page.goto(RESULTADOS);
    await waitForInteractivePage(page);
    const tarjetas = page.locator('[data-pro-id]');
    test.skip(!(await tarjetas.count()), 'Sin resultados en este entorno.');
    const viejas = await tarjetas.evaluateAll((els) => els.map((e) => e.getAttribute('data-pro-id')));
    const lista = page.locator('.ccr-search-sheet-scroll');
    await lista.evaluate((el) => el.scrollTo({ top: 120, behavior: 'instant' }));
    const bajada = await lista.evaluate((el) => el.scrollTop);

    // Otra búsqueda desde la barra (la misma vía que el buscador y las categorías: withBar + router), con red lenta.
    await page.route(/_rsc=/, async (route) => { await new Promise((r) => setTimeout(r, 900)); await route.continue(); });
    // Lo que la barra de la página escribe en el documento (alto de la cabecera, buscador visible): el marco de carga lleva
    // su propia copia de la barra y no debe dejarlo cambiado al irse.
    const cabecera = () => page.evaluate(() => [
      document.documentElement.style.getPropertyValue('--ccr-native-header-height'),
      document.documentElement.classList.contains('ccr-mobile-navbar-search-visible'),
      document.body.classList.contains('ccr-mobile-navbar-search-visible'),
    ]);
    const cabeceraAntes = await cabecera();
    const selector = viejas.map((id) => `[data-pro-id="${id}"]`).join(',');
    await grabarCuadros(page, selector);
    await page.evaluate(() => {
      const enlace = document.createElement('a');
      enlace.href = '/profesionales?q=plomero';
      enlace.id = 'qa-otra-busqueda';
      enlace.textContent = 'otra búsqueda';
      enlace.style.cssText = 'position:fixed;top:140px;left:40px;z-index:2147483647;background:#fff;padding:12px';
      // Como un <Link> de la app: el router navega dentro del documento.
      enlace.addEventListener('click', (e) => { e.preventDefault(); (window as unknown as { next: { router: { push: (h: string) => void } } }).next.router.push(enlace.getAttribute('href')!); });
      document.body.append(enlace);
    });
    await page.click('#qa-otra-busqueda');
    await page.waitForURL(/[?&]q=plomero/);
    await expect(page.locator('[data-search-pending], [data-search-loading]')).toHaveCount(0, { timeout: 15_000 });
    const vistos = await cuadros(page);
    const mientras = vistos.filter((c) => c.url === new URL(RESULTADOS, 'http://x').pathname);
    expect(mientras.length).toBeGreaterThan(0);
    // Ni un cuadro con las tarjetas anteriores a la vista una vez tocada la otra búsqueda.
    expect(mientras.every((c) => c.carga && c.viejas === 0), JSON.stringify(mientras.slice(0, 5))).toBe(true);
    await expect.poll(cabecera).toEqual(cabeceraAntes);

    // Atrás: vuelve la lista anterior a su altura.
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.goBack();
    await page.waitForURL((url) => url.pathname === RESULTADOS && !url.search.includes('q='));
    await expect.poll(() => lista.evaluate((el) => el.scrollTop), { timeout: 5000 }).toBeGreaterThan(bajada - 30);
  });
}

test('menú de categorías de la computadora: nunca los resultados anteriores', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1024, 'Menú de la computadora.');
  await page.goto(RESULTADOS);
  await waitForInteractivePage(page);
  const tarjetas = page.locator('[data-pro-id]');
  test.skip(!(await tarjetas.count()), 'Sin resultados en este entorno.');
  const viejas = await tarjetas.evaluateAll((els) => els.map((e) => e.getAttribute('data-pro-id')));
  const disparador = page.locator('[data-nav-categorias]').filter({ visible: true }).first();
  test.skip(!(await disparador.count()), 'Sin menú de categorías en este entorno.');
  await disparador.click();
  // El primer encabezado (Restaurantes) solo tiene negocios: se pasa a uno con servicios.
  await page.locator('[data-mega-menu] [data-mega-group="hogar"]').hover();
  const fila = page.locator('[data-mega-menu] a[href^="/profesionales/"]').filter({ visible: true }).first();
  await expect(fila).toBeVisible();
  const destino = await fila.getAttribute('href');
  test.skip(destino === RESULTADOS, 'La primera fila es la búsqueda actual.');
  await page.route(/_rsc=/, async (route) => { await new Promise((r) => setTimeout(r, 900)); await route.continue(); });
  await grabarCuadros(page, viejas.map((id) => `[data-pro-id="${id}"]`).join(','));
  await fila.click();
  await page.waitForURL((url) => url.pathname === destino);
  await expect(page.locator('[data-search-pending], [data-search-loading]')).toHaveCount(0, { timeout: 15_000 });
  const mientras = (await cuadros(page)).filter((c) => c.url === RESULTADOS);
  expect(mientras.length).toBeGreaterThan(0);
  expect(mientras.every((c) => c.carga && c.viejas === 0), JSON.stringify(mientras.slice(0, 5))).toBe(true);
});
