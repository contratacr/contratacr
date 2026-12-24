import { test, expect, type Page } from "playwright/test";
import { waitForInteractivePage } from "./helpers";

// Dueño, 2026-12-23: al llegar al final de un perfil, «Profesionales similares» quedaba cortado por los botones de abajo.
// En cada pantalla con algo fijo abajo, el último contenido tiene que terminar por encima, en la app de iPhone y en la web.
async function preparar(page: Page, baseURL: string, app: boolean) {
  // The scroll of a finger is sent through Chrome's protocol, which WebKit does not have.
  test.skip(test.info().project.name.startsWith("webkit"), "Needs a Chromium browser.");
  await page.setViewportSize({ width: 402, height: 874 });
  if (!app) return;
  await page.context().addCookies([{ name: "ccr_platform", value: "native", url: baseURL }]);
  await page.addInitScript(() => {
    localStorage.setItem("ccr:native-first-run-onboarding:v12", "1");
    const bridge = { isNativePlatform: () => true, getPlatform: () => "ios" };
    Object.defineProperty(window, "Capacitor", { configurable: true, get: () => bridge, set: (v) => { Object.assign(bridge, v); bridge.isNativePlatform = () => true; bridge.getPlatform = () => "ios"; } });
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride" as never, { insets: { top: 59, bottom: 34 } } as never);
}

/** Baja hasta el final y mide cuánto queda entre el último contenido y lo que está fijo abajo. */
async function aireAlFinal(page: Page) {
  for (let i = 0; i < 4; i++) {
    await page.evaluate(() => { for (const e of [document.scrollingElement!, ...document.querySelectorAll("main, main *")]) if (e.scrollHeight > e.clientHeight + 1 && (e === document.scrollingElement || /auto|scroll/.test(getComputedStyle(e).overflowY))) e.scrollTop = e.scrollHeight; });
    await page.waitForTimeout(350);
  }
  return page.evaluate(() => {
    const seVe = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
    const fijo = (e: Element | null): Element | null => { for (; e && e !== document.body; e = e.parentElement) if (e.tagName !== "MAIN" && getComputedStyle(e).position === "fixed") return e; return null; };
    // Lo fijo abajo: lo que se toca en el borde inferior, sin contar tarjetas pasajeras.
    let borde = window.innerHeight, quien = "";
    for (const e of document.querySelectorAll("body *")) {
      if (e.tagName === "MAIN" || getComputedStyle(e).position !== "fixed" || !seVe(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.bottom < window.innerHeight - 40 || r.height > 200 || r.width < 200) continue;
      // La barra de secciones flota: cuenta su pastilla, no la caja que la envuelve.
      const cajas = [...e.querySelectorAll("a,button")].filter(seVe).map((b) => b.getBoundingClientRect().top);
      const arriba = getComputedStyle(e).pointerEvents === "none" && cajas.length ? Math.min(...cajas) : r.top;
      if (arriba < borde) { borde = arriba; quien = e.className.toString().slice(0, 60); }
    }
    let fin = 0, ultimo = "";
    const raiz = document.querySelector("main") ?? document.body;
    for (const e of raiz.querySelectorAll("p,h1,h2,h3,h4,a,button,img,li,span,input,textarea")) {
      if (!seVe(e) || fijo(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.bottom > fin && r.left < window.innerWidth && r.right > 0) { fin = r.bottom; ultimo = `${e.tagName} ${(e.textContent ?? "").trim().slice(0, 40)}`; }
    }
    return { aire: Math.round(borde - fin), quien, ultimo };
  });
}

const PANTALLAS = ["perfil", "perfil?tab=resenas", "negocio", "/", "/servicios", "/empleos", "/promociones", "/solicitudes", "/precios", "/ayuda", "/guias-de-precios", "/publicar-solicitud", "/soporte"];
for (const app of [true, false]) for (const pantalla of PANTALLAS) {
  test(`${app ? "app" : "web"}: el final de ${pantalla} queda por encima de los botones`, async ({ page, baseURL }) => {
    test.setTimeout(60_000);
    await preparar(page, baseURL!, app);
    let url = pantalla;
    if (/^(perfil|negocio)/.test(pantalla)) {
      const perfil = pantalla.startsWith("perfil");
      const html = await (await page.request.get(perfil ? "/profesionales/electricidad" : "/restaurantes")).text();
      const ficha = html.match(perfil ? /href="(\/profesionales\/[a-z0-9-]+-[a-z0-9]{8,12})["?]/ : /href="(\/negocios\/[a-z0-9-]+)["?]/)?.[1];
      test.skip(!ficha, "Sin fichas en este ambiente.");
      url = ficha! + (pantalla.split("?")[1] ? `?${pantalla.split("?")[1]}` : "");
    }
    await page.goto(url);
    await waitForInteractivePage(page);
    const { aire, quien, ultimo } = await aireAlFinal(page);
    console.log(JSON.stringify({ app, pantalla, aire, quien, ultimo }));
    expect(aire, `«${ultimo}» contra ${quien || "el borde"}`).toBeGreaterThanOrEqual(8);
  });
}

// Al volver atrás en la app la dirección ya es la corta (/nombre) y la página se desplaza dentro de main: ahí se cortaba.
test("app: al volver atrás a un perfil, el final sigue por encima de los botones", async ({ page, baseURL }) => {
  test.setTimeout(60_000);
  await preparar(page, baseURL!, true);
  await page.goto("/profesionales/desarrollo-web");
  await waitForInteractivePage(page);
  const abrio = await page.evaluate(() => {
    const a = [...document.querySelectorAll<HTMLAnchorElement>('a[href*="/profesionales/"]')].find((e) => /-[a-z0-9]{8,12}(\?|$)/.test(e.getAttribute("href") ?? "") && e.getBoundingClientRect().width > 0);
    a?.click();
    return !!a;
  });
  test.skip(!abrio, "Sin perfiles en este ambiente.");
  const similar = page.locator("[data-pro-similar-card]").first();
  // The list needs another profile of the same category; a small base may have none.
  await similar.waitFor({ state: "attached", timeout: 15_000 }).catch(() => {});
  test.skip((await similar.count()) === 0, "Sin profesionales similares en este ambiente.");
  const primero = await page.getByTestId("professional-profile-name").first().textContent();
  await similar.evaluate((e: HTMLElement) => e.click());
  await expect(page.getByTestId("professional-profile-name").first()).not.toHaveText(primero!, { timeout: 15_000 });
  await page.goBack();
  await expect(page.getByTestId("professional-profile-name").first()).toHaveText(primero!, { timeout: 15_000 });
  const { aire, ultimo } = await aireAlFinal(page);
  expect(aire, ultimo).toBeGreaterThanOrEqual(8);
});
