import { test, expect, type Page } from 'playwright/test';
import { waitForInteractivePage } from './helpers';

// LA FLECHA DE ARRIBA = LA PANTALLA ANTERIOR (dueño 2026-12-21, app de iPhone): en la página de una marca, abierta
// desde la ficha de un negocio («Ver las N sucursales»), la flecha no volvía a esa ficha sino mucho más atrás, y «casi
// todas las flechas» se portaban igual. La flecha decidía con una pila en sessionStorage anotada solo al cambiar la
// RUTA: una dirección reescrita en la misma pantalla (filtros, ?conversacion=, la dirección corta del perfil), un
// documento nuevo sin «referrer» del mismo sitio (WKWebView) o una página devuelta por el caché de atrás/adelante la
// dejaban desfasada, y la flecha tomaba su salida de emergencia: la portada. Ahora cada entrada del historial lleva su
// propio «hay una pantalla de la app detrás» (history.state.ccrN).

const SECCION = '/restaurantes';

async function nativa(page: Page, baseURL: string) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().addCookies([{ name: 'ccr_platform', value: 'native', url: baseURL }]);
  await page.addInitScript(() => {
    localStorage.setItem('ccr:native-first-run-onboarding:v12', '1');
    const bridge = { isNativePlatform: () => true };
    Object.defineProperty(window, 'Capacitor', { configurable: true, get: () => bridge, set: value => { Object.assign(bridge, value); bridge.isNativePlatform = () => true; } });
  });
}

const ruta = (page: Page) => { const u = new URL(page.url()); return u.pathname + u.search; };
const flecha = (page: Page) => page.locator('[data-ccr-section-back]').filter({ visible: true }).first();
// The arrow is painted by the server: tap it once the app has hydrated and noted this screen.
const lista = (page: Page) => page.waitForFunction(() => {
  try { return (JSON.parse(sessionStorage.getItem('ccr:pila-rutas') ?? '[]') as string[]).some(r => r.split('?')[0] === (location.pathname.replace(/\/$/, '') || '/')); } catch { return false; }
}, null, { timeout: 30_000 });

/** A full-page link (a new document: `data-recarga` keeps it out of enlaces-sin-recarga); `sinReferrer`: it arrives without
 *  a referrer. The brand link of the first case is the page's own and opens inside the app. */
async function tocarEnlace(page: Page, href: string, sinReferrer = false) {
  await page.evaluate(({ href, sinReferrer }) => {
    const a = document.createElement('a');
    a.href = href; a.id = 'qa-ir'; a.textContent = 'ir'; a.dataset.recarga = '';
    if (sinReferrer) a.rel = 'noreferrer';
    a.style.cssText = 'position:fixed;top:200px;left:100px;z-index:2147483647;background:#fff;padding:20px';
    document.body.append(a);
  }, { href, sinReferrer });
  await page.click('#qa-ir');
}

/** A place of a brand with several branches, from the section's list (null when this environment has none). */
async function negocioConMarca(page: Page): Promise<{ negocio: string; marca: string } | null> {
  const res = await page.request.get(SECCION);
  if (res.status() >= 400) return null;
  const negocios = [...new Set([...(await res.text()).matchAll(/href="(\/negocios\/[a-z0-9-]+)"/g)].map(m => m[1]))].slice(0, 30);
  for (const negocio of negocios) {
    const html = await (await page.request.get(negocio)).text();
    const marca = html.match(/href="(\/marca\/[a-z0-9-]+)"/)?.[1];
    if (marca) return { negocio, marca };
  }
  return null;
}

async function abrir(page: Page, baseURL: string) {
  await nativa(page, baseURL);
  const par = await negocioConMarca(page);
  test.skip(!par, 'Ningún negocio con marca en esta sección.');
  await page.goto('/');
  await waitForInteractivePage(page);
  await tocarEnlace(page, SECCION);
  await expect.poll(() => ruta(page)).toBe(SECCION);
  await lista(page);
  await tocarEnlace(page, par!.negocio);
  await expect.poll(() => ruta(page)).toBe(par!.negocio);
  await lista(page);
  return par!;
}

test.describe('la flecha de arriba vuelve a la pantalla anterior', () => {
  test('negocio → marca → flecha vuelve al negocio, y otra vez a la sección', async ({ page, baseURL }) => {
    test.setTimeout(180_000);
    const { negocio, marca } = await abrir(page, baseURL!);
    const enlace = page.locator(`a[href^="${marca}"]`).filter({ visible: true }).first();
    await enlace.scrollIntoViewIfNeeded();
    await enlace.click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(marca);
    await lista(page);
    await flecha(page).click();
    await expect.poll(() => ruta(page), { timeout: 30_000 }).toBe(negocio);
    await lista(page);
    await flecha(page).click();
    await expect.poll(() => ruta(page), { timeout: 30_000 }).toBe(SECCION);
  });

  test('un enlace de página completa sin referrer (WKWebView) sigue teniendo la pantalla anterior detrás', async ({ page, baseURL }) => {
    test.setTimeout(180_000);
    const { negocio, marca } = await abrir(page, baseURL!);
    await tocarEnlace(page, marca, true);
    await expect.poll(() => new URL(page.url()).pathname).toBe(marca);
    await lista(page);
    await flecha(page).click();
    await expect.poll(() => ruta(page), { timeout: 30_000 }).toBe(negocio);
  });

  test('una dirección reescrita en la misma pantalla no manda la flecha a la portada', async ({ page, baseURL }) => {
    test.setTimeout(180_000);
    const { negocio } = await abrir(page, baseURL!);
    // What filters, ?conversacion= and the profile's short URL do: the same screen under a new address.
    await page.evaluate(() => history.replaceState(history.state, '', `${location.pathname}?qa=1`));
    expect(ruta(page)).toBe(`${negocio}?qa=1`);
    await flecha(page).click();
    await expect.poll(() => ruta(page), { timeout: 30_000 }).toBe(SECCION);
  });

  test('abierta directo (sin pantalla detrás), la flecha va a su destino de siempre', async ({ page, baseURL }) => {
    test.setTimeout(120_000);
    await nativa(page, baseURL!);
    const par = await negocioConMarca(page);
    test.skip(!par, 'Ningún negocio con marca en esta sección.');
    await page.goto(par!.marca);
    await lista(page);
    await flecha(page).click();
    await expect.poll(() => ruta(page), { timeout: 30_000 }).toBe('/');
  });

  test('resultados → perfil → flecha vuelve a los mismos resultados', async ({ page, baseURL }) => {
    test.setTimeout(120_000);
    await nativa(page, baseURL!);
    await page.goto('/');
    await waitForInteractivePage(page);
    await tocarEnlace(page, '/buscar?q=electricista');
    await expect.poll(() => new URL(page.url()).pathname).not.toBe('/');
    await waitForInteractivePage(page);
    const resultados = ruta(page);
    const tarjeta = page.locator('a[href*="/profesionales/"][href*="from="]:not([href*="#"])').filter({ visible: true }).first();
    test.skip(!(await tarjeta.count()), 'Sin resultados para «electricista».');
    await tarjeta.click();
    await expect.poll(() => ruta(page)).not.toBe(resultados);
    await lista(page);
    await flecha(page).click();
    await expect.poll(() => ruta(page), { timeout: 30_000 }).toBe(resultados);
  });

  // Dueño, 2026-12-23: con un perfil detrás, la búsqueda y el perfil se devolvían uno al otro sin fin.
  test('la flecha de los resultados nunca vuelve a un perfil: sale a la sección anterior o a la portada', async ({ page, baseURL }) => {
    test.setTimeout(180_000);
    await nativa(page, baseURL!);
    const html = await (await page.request.get('/profesionales/electricidad')).text();
    const perfil = html.match(/href="(\/profesionales\/[a-z0-9-]+-[a-z0-9]{8,12})["?]/)?.[1];
    test.skip(!perfil, 'Sin profesionales en este ambiente.');
    const salir = page.locator('[data-quick-nav-back]').filter({ visible: true }).first();

    // Perfil abierto directo → su flecha abre resultados → la de resultados lleva a la portada.
    await page.goto(perfil!); await waitForInteractivePage(page); await lista(page);
    await flecha(page).click();
    await expect(salir).toBeVisible({ timeout: 30_000 }); await lista(page);
    await salir.click();
    await expect.poll(() => ruta(page), { timeout: 20_000 }).toBe('/');

    // Empleos → resultados → perfil → otros resultados: sale a Empleos, también con páginas completas de por medio.
    await page.goto('/empleos'); await waitForInteractivePage(page); await lista(page);
    for (const destino of ['/profesionales/electricidad', perfil!, '/profesionales/plomeria']) { await tocarEnlace(page, destino); await page.waitForTimeout(1500); await waitForInteractivePage(page); await lista(page); }
    await expect(salir).toBeVisible({ timeout: 30_000 });
    await salir.click();
    await expect.poll(() => ruta(page), { timeout: 20_000 }).toBe('/empleos');
  });

  test('servicios → grupo → categoría → atrás vuelve al mismo grupo', async ({ page, baseURL }) => {
    test.setTimeout(120_000);
    await nativa(page, baseURL!);
    await page.goto('/');
    await waitForInteractivePage(page);
    await tocarEnlace(page, '/servicios');
    await expect.poll(() => ruta(page)).toBe('/servicios');
    await lista(page);
    await page.locator('[data-services-mobile] button').filter({ hasText: 'Hogar' }).first().click();
    await expect(page.locator('[data-native-back="service-group"]')).toBeVisible();
    const categoria = page.locator('[data-services-mobile] a[href*="/profesionales"]').filter({ visible: true }).nth(1);
    test.skip(!(await categoria.count()), 'El grupo no muestra categorías.');
    await categoria.click();
    await expect.poll(() => new URL(page.url()).pathname).not.toBe('/servicios');
    await waitForInteractivePage(page);
    await page.locator('[data-quick-nav-back], [data-ccr-section-back]').filter({ visible: true }).first().click();
    await expect.poll(() => ruta(page), { timeout: 30_000 }).toBe('/servicios');
    await expect(page.locator('[data-native-back="service-group"]')).toBeVisible();
  });
});
