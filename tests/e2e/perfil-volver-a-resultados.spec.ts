import { test, expect, type Page } from 'playwright/test';
import { waitForInteractivePage } from './helpers';

// Volver desde un perfil (dueño, 2026-12-21, app de iPhone): el gesto del borde y la flecha vuelven EXACTAMENTE a la
// pantalla de la que se vino (resultados con sus filtros y su altura, o el perfil anterior), por el historial, sin
// abrir una lista nueva ni crecer el historial. Antes, volver desde un segundo perfil (o tras volver una vez) empujaba
// /profesionales o una lista nueva, y el siguiente «volver» caía en una página vieja o en el inicio.
// También: pestañas «Información»/«Currículum» completas a 360 px y la portada del perfil (con y sin fotos).

const RESULTADOS = '/profesionales/electricidad';
const TARJETA = 'a[href*="/profesionales/"][href*="from="]:not([href*="#"])';
const PERFIL = /\/(?:profesionales\/)?[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{8,12}(?:[?#]|$)/;

async function nativa(page: Page, baseURL: string) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().addCookies([{ name: 'ccr_platform', value: 'native', url: baseURL }]);
  await page.addInitScript(() => {
    localStorage.setItem('ccr:native-first-run-onboarding:v12', '1');
    const bridge = { isNativePlatform: () => true };
    Object.defineProperty(window, 'Capacitor', { configurable: true, get: () => bridge, set: value => { Object.assign(bridge, value); bridge.isNativePlatform = () => true; } });
  });
}

/**
 * El gesto del borde de iOS en la app: el mismo despacho de toques que native-edge-back.spec.ts. Mientras la barra de
 * arriba cambia su rótulo (un instante tras montar el perfil) el gesto no encuentra la flecha y no hace nada, como en
 * el teléfono; entonces se repite, solo si la dirección no cambió (nunca dos pasos atrás).
 */
async function deslizarAtras(page: Page) {
  const antes = page.url();
  for (let intento = 0; intento < 4 && page.url() === antes; intento++) {
    await unGesto(page);
    await page.waitForURL((url) => url.href !== antes, { timeout: 700 }).catch(() => undefined);
  }
}
async function unGesto(page: Page) {
  await page.locator('main').first().evaluate((target) => {
    const touch = (x: number, y: number) => ({ identifier: 1, target, clientX: x, clientY: y });
    const emit = (name: string, touches: unknown[], changedTouches: unknown[] = []) => {
      const event = new Event(name, { bubbles: true, cancelable: true });
      Object.defineProperties(event, { touches: { value: touches }, changedTouches: { value: changedTouches } });
      target.dispatchEvent(event);
    };
    emit('touchstart', [touch(8, 400)]);
    emit('touchmove', [touch(180, 405)]);
    emit('touchend', [], [touch(180, 405)]);
  });
}

/** Navegación dentro de la app (no un documento nuevo): un enlace temporal tocado desde la portada. */
async function abrirDentroDeLaApp(page: Page, ruta: string) {
  await page.goto('/');
  await waitForInteractivePage(page);
  await page.evaluate((href) => {
    const a = document.createElement('a');
    a.href = href; a.id = 'qa-ir'; a.textContent = 'ir';
    a.style.cssText = 'position:fixed;top:200px;left:100px;z-index:2147483647;background:#fff;padding:20px';
    document.body.append(a);
  }, ruta);
  await page.click('#qa-ir');
  await expect.poll(() => new URL(page.url()).pathname).not.toBe('/');
  await waitForInteractivePage(page);
}

/** The card-to-profile morph is over (the screen is hit-testable again, so the edge gesture finds the arrow). */
async function sinTransicion(page: Page) {
  await waitForInteractivePage(page);
  await expect(page.locator('html')).not.toHaveAttribute('data-ccr-vt', /.*/, { timeout: 6000 });
}

const historial = (page: Page) => page.evaluate(() => history.length);
const alturaDeLista = (page: Page) => page.evaluate(() => document.querySelector('.ccr-search-sheet-scroll')?.scrollTop ?? window.scrollY);

/** La primera tarjeta que se ve en pantalla (tocarla no mueve la lista). */
async function tarjetaVisible(page: Page) {
  const tarjetas = page.locator(TARJETA);
  const n = await tarjetas.count();
  for (let i = 0; i < n; i++) {
    const caja = await tarjetas.nth(i).boundingBox();
    if (caja && caja.y > 320 && caja.y + 30 < 760 && caja.width > 40) return tarjetas.nth(i);
  }
  return null;
}

test.describe('volver desde un perfil', () => {
  test('app: el gesto vuelve a los mismos resultados, a la misma altura, sin crecer el historial', async ({ page, baseURL }) => {
    await nativa(page, baseURL!);
    await abrirDentroDeLaApp(page, RESULTADOS);
    const lista = page.locator('.ccr-search-sheet-scroll').first();
    test.skip(await page.locator(TARJETA).count() < 4 || !(await lista.count()), 'Hace falta una lista con varios resultados.');
    await lista.evaluate(async (el) => { for (let i = 1; i <= 6; i++) { el.scrollTop = i * 120; await new Promise(r => setTimeout(r, 60)); } });
    await page.waitForTimeout(400);
    const altura = await alturaDeLista(page);
    const tarjeta = await tarjetaVisible(page);
    test.skip(!tarjeta, 'Ninguna tarjeta a la vista.');
    const antes = await historial(page);
    await tarjeta!.click();
    await expect(page).toHaveURL(PERFIL);
    await expect(page.locator('[data-ccr-section-back]').filter({ visible: true })).toHaveCount(1);
    await sinTransicion(page);
    await deslizarAtras(page);
    await expect(page).toHaveURL(new RegExp(`${RESULTADOS}$`));
    await expect.poll(() => alturaDeLista(page)).toBeGreaterThan(altura - 40);
    expect(await historial(page)).toBe(antes + 1); // solo la entrada del perfil, ya atrás
  });

  test('app: de un perfil a otro y atrás dos veces vuelve al primero y luego a los resultados', async ({ page, baseURL }) => {
    await nativa(page, baseURL!);
    await abrirDentroDeLaApp(page, RESULTADOS);
    test.skip(await page.locator(TARJETA).count() < 2, 'Hace falta una lista con resultados.');
    await page.locator(TARJETA).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(PERFIL);
    await sinTransicion(page);
    const perfilA = new URL(page.url()).pathname;
    const otro = page.locator('a[href^="/profesionales/"]:not([href*="from="]):not([href*="?"])');
    const hrefs = (await otro.evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''))).filter((h) => /-[a-z0-9]{8,12}$/.test(h) && !h.endsWith(perfilA.split('/').pop()!));
    test.skip(!hrefs.length, 'El perfil no muestra profesionales similares.');
    const antes = await historial(page);
    const enlace = page.locator(`a[href="${hrefs[0]}"]`).first();
    await enlace.scrollIntoViewIfNeeded();
    await enlace.click();
    await expect(page).not.toHaveURL(new RegExp(`${perfilA}$`));
    await expect(page).toHaveURL(PERFIL);
    await sinTransicion(page);
    // The bar names where back goes once the profile has mounted (its back handler is listening by then).
    await expect(page.locator('header').getByText('Volver al perfil')).toBeVisible();
    await deslizarAtras(page);
    await expect(page).toHaveURL(new RegExp(`${perfilA}$`));
    await sinTransicion(page);
    await expect(page.locator('header').getByText('Volver a resultados')).toBeVisible();
    await deslizarAtras(page);
    await expect(page).toHaveURL(new RegExp(`${RESULTADOS}$`));
    expect(await historial(page)).toBe(antes + 1);
  });

  test('app: después de volver una vez con el historial, la flecha del perfil no abre otra lista', async ({ page, baseURL }) => {
    await nativa(page, baseURL!);
    await abrirDentroDeLaApp(page, '/buscar?q=electricista');
    test.skip(await page.locator(TARJETA).count() < 1, 'Sin resultados para «electricista».');
    const resultados = new URL(page.url());
    const antes = await historial(page);
    await page.locator(TARJETA).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(PERFIL);
    await sinTransicion(page);
    await page.locator('[data-ccr-section-back]').filter({ visible: true }).click();
    await expect(page).toHaveURL(resultados.pathname + resultados.search);
    expect(await historial(page)).toBe(antes + 1);
  });

  test('computadora: la flecha del navegador vuelve a los resultados con su dirección', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium-desktop', 'Solo en computadora.');
    await page.goto(RESULTADOS);
    await waitForInteractivePage(page);
    test.skip(await page.locator(TARJETA).count() < 1, 'Sin resultados.');
    await page.locator(TARJETA).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(PERFIL);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${RESULTADOS}$`));
  });
});

test.describe('perfil: pestañas y portada', () => {
  async function perfiles(page: Page) {
    await page.goto(RESULTADOS);
    await waitForInteractivePage(page);
    const hrefs = await page.locator(TARJETA).evaluateAll((as) => [...new Set(as.map((a) => (a.getAttribute('href') ?? '').split('?')[0]))]);
    return hrefs.filter(Boolean).slice(0, 10);
  }

  test('360 px: «Información» y «Currículum» completas, ninguna pestaña cortada', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    for (const href of await perfiles(page)) {
      await page.goto(href);
      const barra = page.locator('[data-spy-tabs]');
      if (!(await barra.count())) continue;
      const pestanas = barra.locator('[data-spy-tab]');
      const textos = (await pestanas.allInnerTexts()).map((t) => t.trim());
      expect(textos).toContain('Información');
      expect(textos).not.toContain('Info');
      expect(textos).not.toContain('CV');
      const cortadas = await pestanas.evaluateAll((bs) => bs.filter((b) => b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().right > window.innerWidth + 0.5).map((b) => b.textContent));
      expect(cortadas).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      return;
    }
    test.skip(true, 'Ningún perfil con la barra de secciones.');
  });

  // QA prod 2026-12-21: on 390 and 412 px «Reseñas» wrapped alone to a second row. The tabs fit one row there.
  for (const width of [390, 412]) test(`${width} px: las pestañas del perfil caben en una fila, ninguna cortada`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    for (const href of await perfiles(page)) {
      await page.goto(href);
      const barra = page.locator('[data-spy-tabs]');
      if (!(await barra.count())) continue;
      await waitForInteractivePage(page);
      const pestanas = barra.locator('[data-spy-tab]:visible');
      const filas = await pestanas.evaluateAll((bs) => new Set(bs.map((b) => Math.round(b.getBoundingClientRect().top))).size);
      expect(filas, `${href}: ${(await pestanas.allInnerTexts()).join(' · ')}`).toBe(1);
      const cortadas = await pestanas.evaluateAll((bs) => bs.filter((b) => b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().right > window.innerWidth + 0.5).map((b) => b.textContent));
      expect(cortadas).toEqual([]);
      if ((await pestanas.count()) >= 5) return;
    }
  });

  test('portada: con fotos, la foto del trabajo con el avatar encima; sin fotos, color de marca con la foto grande al centro', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let conFotos = false, sinFotos = false;
    for (const href of await perfiles(page)) {
      if (conFotos && sinFotos) break;
      await page.goto(href);
      await waitForInteractivePage(page);
      const portada = page.locator('[data-cover-hero]');
      const marca = page.locator('[data-profile-brand-cover]');
      if (!conFotos && await portada.count()) {
        await expect(portada.locator('[data-cover-avatar]')).toBeVisible();
        const caja = (await portada.locator('[data-cover-avatar]').boundingBox())!;
        expect(Math.abs(caja.width - caja.height)).toBeLessThan(1.5);
        await expect(marca).toHaveCount(0);
        conFotos = true;
      } else if (!sinFotos && await marca.count()) {
        await expect(marca).toBeVisible();
        await expect(marca).toHaveCSS('background-color', 'rgb(0, 159, 217)');
        const foto = marca.locator('[data-profile-brand-avatar]');
        const caja = (await foto.boundingBox())!, banda = (await marca.boundingBox())!;
        expect(Math.abs(caja.width - caja.height)).toBeLessThan(1.5);
        expect(caja.width).toBeGreaterThanOrEqual(120);
        expect(Math.abs((caja.x + caja.width / 2) - (banda.x + banda.width / 2))).toBeLessThan(2);
        const img = foto.locator('img');
        if (await img.count()) await expect(img).toHaveCSS('object-fit', 'cover');
        // The small card avatar is not repeated under the band; the name stays readable on white.
        await expect(page.locator('[data-profile-identity-avatar]').filter({ visible: true })).toHaveCount(0);
        await expect(page.getByTestId('professional-profile-name').filter({ visible: true }).first()).toBeVisible();
        sinFotos = true;
      }
    }
    test.skip(!conFotos && !sinFotos, 'Sin portadas (directorio apagado).');
  });
});

test('computadora: la franja con el nombre solo sale cuando el nombre pasó bajo la barra, y no tapa el título', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'Solo en computadora (la franja no existe en el teléfono).');
  await page.goto(RESULTADOS);
  await waitForInteractivePage(page);
  const href = (await page.locator(TARJETA).first().getAttribute('href'))?.split('?')[0];
  test.skip(!href, 'Sin resultados.');
  await page.goto(href!);
  await waitForInteractivePage(page);
  const barra = page.locator('[data-spy-tabs]');
  test.skip(!(await barra.count()), 'Perfil sin barra de secciones.');
  // Arriba del todo: el nombre se ve y la franja no.
  await expect(barra).not.toHaveAttribute('data-spy-compacta', /.*/);
  await expect(page.locator('[data-spy-nombre]')).toHaveCSS('opacity', '0');
  // Ya pasado el nombre bajo la barra: la franja sale.
  const nombre = page.getByTestId('professional-profile-name').filter({ visible: true }).first();
  const fondo = await nombre.evaluate((n) => n.getBoundingClientRect().bottom + window.scrollY);
  await page.evaluate((y) => window.scrollTo(0, y), fondo + 200);
  await expect(barra).toHaveAttribute('data-spy-compacta', '');
  // Tocar una pestaña deja el título de su sección a la vista, debajo de la franja.
  const segunda = barra.locator('[data-spy-tab]').nth(1);
  const id = await segunda.getAttribute('data-spy-tab');
  await segunda.click();
  await page.waitForTimeout(900);
  const franja = await page.locator('[data-spy-nombre]').boundingBox();
  const seccion = await page.locator(`#${id}`).boundingBox();
  expect(seccion!.y).toBeGreaterThanOrEqual(franja!.y + franja!.height - 1);
});
