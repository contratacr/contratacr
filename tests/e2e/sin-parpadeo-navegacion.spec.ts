import { expect, test, type Locator, type Page } from "playwright/test";
import { blockThirdParty, gotoOK, loginAs, waitForInteractivePage } from "./helpers";
import { comoApp, faltas, flechaDeCabecera, instalarSonda, medirViaje } from "./parpadeo-navegacion";
import { canRunSeededRegression, E2E_USERS, ensureRegressionSeed } from "./seed";

// THE GUARD AGAINST FLICKER BETWEEN SCREENS (owner 2026-12-23: "too much flicker when moving to many pages of the app or
// going back"). Every painted frame of a trip is looked at (parpadeo-navegacion.ts), going and coming back, by the history
// (the swipe) and by the header arrow, first visit and again. To cover another screen, add a line to VIAJES.
test.setTimeout(150_000);

type Viaje = { nombre: string; desde: string; abrir: string; bajar?: number; sesion?: boolean };
const VIAJES: Viaje[] = [
  { nombre: "empleos y un empleo", desde: "/empleos", abrir: 'main a[href*="/empleos/"]:not([href*="publicar"]):not([href*="mis-empleos"])', bajar: 200 },
  { nombre: "promociones y una promoción", desde: "/promociones", abrir: 'main a[href*="/promociones/"]:not([href*="publicar"]):not([href*="mis-promociones"])', bajar: 200 },
  { nombre: "resultados y un perfil", desde: "/profesionales", abrir: '.ccr-search-card-slot a[href*="/profesionales/"]', bajar: 400 },
  // 2026-12-26: the form's frame came with an empty card for the 180 ms its skeleton waited.
  { nombre: "empleos y publicar empleo", desde: "/empleos", abrir: 'main a[href*="/empleos/publicar"]' },
  { nombre: "Mi panel y Herramientas", desde: "/dashboard/profesional", abrir: 'main button:has-text("Herramientas")', sesion: true },
  { nombre: "Mi panel y Solicitudes", desde: "/dashboard/profesional", abrir: 'main button:has-text("Solicitudes")', sesion: true },
  // QA 2026-12-23: the first tap on these went content, blank, skeleton, content (their skeleton waited 180 ms).
  { nombre: "Mi panel y Empleos", desde: "/dashboard/profesional", abrir: 'main button:has-text("Empleos")', sesion: true },
  { nombre: "Mi panel y Estadísticas", desde: "/dashboard/profesional", abrir: 'main button:has-text("Estadísticas")', sesion: true },
];

/** The first one that is on screen, clear of the header and the tab bar. */
async function aLaVista(page: Page, selector: string): Promise<Locator> {
  const todos = page.locator(selector).filter({ visible: true });
  await todos.first().waitFor({ state: "visible", timeout: 30_000 });
  for (let i = 0, n = await todos.count(); i < n; i++) {
    const caja = await todos.nth(i).boundingBox();
    if (caja && caja.y > 70 && caja.y + Math.min(caja.height, 40) < 720 && caja.x < 370 && caja.x + caja.width > 20) return todos.nth(i);
  }
  return todos.first();
}

/** Scrolls whatever moves under the finger (mobile WebKit has no wheel). */
async function bajar(page: Page, y: number) {
  await page.evaluate((top) => {
    let e: Element | null = document.elementFromPoint(195, 600);
    while (e && !(e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement;
    (e ?? window).scrollBy({ top, behavior: "instant" });
  }, y);
}

async function preparar(page: Page, desde: string) {
  await instalarSonda(page);
  await gotoOK(page, desde);
  await waitForInteractivePage(page);
  const aviso = page.locator("[data-cookie-close]");
  if (await aviso.isVisible()) await aviso.click();
  // The first load ends (pictures, counters, the shell's own requests) before anything is measured.
  await page.waitForTimeout(3_000);
}

for (const viaje of VIAJES) {
  test(`@seeded sin parpadeo al ir y volver: ${viaje.nombre}`, async ({ page, baseURL, isMobile }) => {
    test.skip(!isMobile, "The app is a phone screen.");
    test.skip(!canRunSeededRegression(), "Requires isolated regression data.");
    await ensureRegressionSeed();
    await blockThirdParty(page);
    if (viaje.sesion) await loginAs(page, E2E_USERS.professional.email, E2E_USERS.professional.password);
    await comoApp(page, baseURL!);
    await preparar(page, viaje.desde);
    const inicio = page.url();
    for (const [vez, volver] of [["primera vez", "historial"], ["otra vez", "flecha"]] as const) {
      if (viaje.bajar) {
        await bajar(page, viaje.bajar);
        await page.waitForTimeout(600);
      }
      const objetivo = await aLaVista(page, viaje.abrir);
      const ida = await medirViaje(page, () => objetivo.click({ noWaitAfter: true }));
      expect(page.url(), "the trip did not start").not.toBe(inicio);
      expect.soft(faltas(ida), `ida, ${vez}`).toEqual([]);
      await page.waitForTimeout(300);
      const regreso = await medirViaje(page, async () => {
        if (volver === "historial") await page.evaluate(() => history.back());
        else await flechaDeCabecera(page).click({ noWaitAfter: true });
      });
      expect.soft(faltas(regreso, { vuelta: true }), `vuelta por ${volver}, ${vez}`).toEqual([]);
      await page.waitForTimeout(300);
    }
  });
}

test("un enlace simple a otra pantalla no carga el documento de nuevo", async ({ page, baseURL, isMobile }) => {
  test.skip(!isMobile, "The app is a phone screen.");
  await blockThirdParty(page);
  await comoApp(page, baseURL!);
  await preparar(page, "/servicios");
  // Server-drawn cards and map pins are <a href>, not <Link>: one like them.
  await page.evaluate(() => {
    const a = document.createElement("a");
    a.href = "/empleos"; a.id = "qa-simple"; a.textContent = "Empleos QA";
    a.style.cssText = "position:fixed;top:200px;left:40px;z-index:99999;padding:20px;background:#fff";
    document.body.append(a);
  });
  const ida = await medirViaje(page, () => page.locator("#qa-simple").click({ noWaitAfter: true }));
  expect(new URL(page.url()).pathname).toBe("/empleos");
  expect(ida.reloaded, "the document was loaded again").toBe(false);
  expect(ida.blankMs).toBe(0);
});

// 2026-12-26: a generic list while the code arrived and then the section's own rows, two skeletons for one screen.
for (const cuenta of ["professional", "client"] as const) {
  test(`Estadísticas abre con un solo esqueleto: ${cuenta}`, async ({ page, baseURL, isMobile }) => {
    test.skip(!isMobile, "The app is a phone screen.");
    test.skip(!process.env.E2E_TEST_PASSWORD, "Requires the accounts of the tests.");
    await blockThirdParty(page);
    await loginAs(page, E2E_USERS[cuenta].email, E2E_USERS[cuenta].password);
    await comoApp(page, baseURL!);
    await preparar(page, "/dashboard/profesional");
    const fila = page.getByTestId("panel-tab-statistics");
    await fila.waitFor({ state: "visible", timeout: 30_000 });
    const ida = await medirViaje(page, () => fila.click({ noWaitAfter: true }));
    expect(ida.blankMs).toBe(0);
    expect(ida.skeletonKinds, "two different skeletons").toBeLessThanOrEqual(1);
  });
}

// 2026-12-26: the guide was painted at the job that was tapped and, a moment later, at its top.
test("un enlace a una parte de otra pantalla la abre ahí y ahí se queda", async ({ page, baseURL, isMobile }) => {
  test.skip(!isMobile, "The app is a phone screen.");
  await blockThirdParty(page);
  await comoApp(page, baseURL!);
  await preparar(page, "/guias-de-precios");
  // The last job of a guide. The highlighted ones may be the first of theirs, which opens at its top: that is where they are.
  const guia = (await page.locator("[data-price-top-job]").first().getAttribute("href"))!.split("#")[0];
  const parte = (await (await page.request.get(guia)).text()).match(/<(?:article|section|li)[^>]*\bid="([a-z0-9-]+)"/g)!.at(-1)!.match(/\bid="([^"]+)"/)![1];
  await page.evaluate((href) => {
    const a = document.createElement("a");
    a.href = href; a.id = "qa-parte"; a.textContent = "Parte QA";
    a.style.cssText = "position:fixed;top:200px;left:40px;z-index:99999;padding:20px;background:#fff";
    document.body.append(a);
  }, `${guia}#${parte}`);
  const trabajo = page.locator("#qa-parte");
  const ida = await medirViaje(page, async () => {
    await trabajo.click({ noWaitAfter: true });
    await page.waitForURL((url) => url.hash === `#${parte}`, { waitUntil: "commit" });
  });
  expect(new URL(page.url()).hash).toBe(`#${parte}`);
  expect(ida.scrollJumpMs, "it was seen at another height first").toBe(0);
  expect(ida.scrollTo, "it ended at the top, not at the job").toBeGreaterThan(0);
});

test("la sonda ve un parpadeo cuando lo hay", async ({ page, baseURL, isMobile }) => {
  test.skip(!isMobile, "The app is a phone screen.");
  await blockThirdParty(page);
  await comoApp(page, baseURL!);
  await preparar(page, "/servicios");
  // The three things the owner sees: the screen goes blank, a skeleton comes back, a picture fades in again.
  const v = await medirViaje(page, () => page.evaluate(async () => {
    const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
    history.pushState(history.state, "", "/servicios?qa=1");
    const capa = document.createElement("div");
    capa.style.cssText = "position:fixed;inset:0;padding-top:160px;z-index:2147483647;background:#fff;color:#000";
    document.body.append(capa);
    await espera(60);
    for (const html of ["<p>Uno de prueba</p><p>Dos de prueba</p>", "", '<div class="animate-pulse" style="height:400px;background:#eee"></div>', "<p>Uno de prueba</p><p>Dos de prueba</p>"]) { capa.innerHTML = html; await espera(150); }
  }));
  expect(v.blankMs).toBeGreaterThan(60);
  expect(v.backToSkeleton).toBeGreaterThan(0);
  expect(v.returned).toContain("Uno de prueba");
  expect(faltas(v, { vuelta: true }).length).toBeGreaterThanOrEqual(3);
});
