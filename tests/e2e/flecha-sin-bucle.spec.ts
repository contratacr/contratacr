import { test, expect, type Page } from "playwright/test";
import { waitForInteractivePage } from "./helpers";

// THE ARROW NEVER LOOPS (owner 2026-12-28): a price guide opened by its link, «atrás», «atrás»… and never out of the
// guides. With nothing behind, the arrow opened the screen above as a NEW history entry, so that screen's arrow took the
// guide for the screen behind and returned to it, forever. The screen above now takes the entry's place.

test.use({ viewport: { width: 390, height: 844 } });

const INICIO = { "": "/", "/en": "/en" } as const;
const ruta = (page: Page) => { const u = new URL(page.url()); return u.pathname + u.search; };
const flecha = (page: Page) => page.locator("[data-ccr-section-back], [data-native-back]").filter({ visible: true }).first();

/** The app has hydrated and noted this screen in its trail: the arrow is painted by the server before that. */
async function listo(page: Page) {
  await page.waitForFunction(() => {
    try { return (JSON.parse(sessionStorage.getItem("ccr:pila-rutas") ?? "[]") as string[]).some((r) => r.split("?")[0] === (location.pathname.replace(/\/$/, "") || "/")); } catch { return false; }
  }, null, { timeout: 30_000 });
}
async function llegar(page: Page, destino: string | RegExp) {
  await expect.poll(() => ruta(page), { timeout: 30_000 })[typeof destino === "string" ? "toBe" : "toMatch"](destino as never);
  await listo(page);
}
async function abrir(page: Page, path: string) {
  await page.goto(path);
  await waitForInteractivePage(page);
  await listo(page);
}
async function atras(page: Page, destino: string) {
  await flecha(page).click();
  await llegar(page, destino);
}
/** A tap on a card of the guides (of the index, or a related one). */
async function tocar(page: Page, selector: string) {
  const enlace = page.locator(selector).filter({ visible: true }).first();
  const href = (await enlace.getAttribute("href"))!;
  await enlace.click();
  await llegar(page, href);
  return href;
}
const sinPantallaDetras = (page: Page) => expect.poll(() => page.evaluate(() => (history.state as { ccrN?: number } | null)?.ccrN)).toBe(0);

for (const prefix of ["", "/en"] as const) {
  const idioma = prefix ? "en" : "es";
  const indice = `${prefix}/guias-de-precios`, guia = `${indice}/plomeria`, inicio = INICIO[prefix];

  test(`price guides: the arrow undoes the way [${idioma}]`, async ({ page }) => {
    test.setTimeout(240_000);
    await abrir(page, indice);
    // Index → guide → two related guides → back through each one, then the index and home.
    const primera = await tocar(page, "[data-price-guide]");
    const segunda = await tocar(page, "[data-price-guides-related] li a");
    await tocar(page, "[data-price-guides-related] li a");
    await atras(page, segunda);
    await atras(page, primera);
    await atras(page, indice);
    await atras(page, inicio);
  });

  test(`price guides: opened by its link, up once and then home [${idioma}]`, async ({ page }) => {
    test.setTimeout(240_000);
    await abrir(page, guia);
    await atras(page, indice);
    await sinPantallaDetras(page);
    await atras(page, inicio);
  });

  test(`price guides: opened by its link, related guides, reload and the search of the index [${idioma}]`, async ({ page }) => {
    test.setTimeout(240_000);
    await abrir(page, guia);
    const otra = await tocar(page, "[data-price-guides-related] li a");
    await page.reload();
    await waitForInteractivePage(page);
    await atras(page, guia);
    await atras(page, indice);
    await page.locator("[data-price-guide-search]").fill(prefix ? "unclogging" : "destaqueo de una tuberia");
    expect(await tocar(page, "[data-price-guide-results] a")).not.toBe(otra);
    await atras(page, indice);
    await atras(page, inicio);
  });

  test(`price guides opened from the assistant go back to it [${idioma}]`, async ({ page }) => {
    test.setTimeout(240_000);
    await abrir(page, `${prefix}/asistente`);
    // The assistant opens what it recommends through the app's router.
    await page.evaluate((href) => (window as unknown as { next: { router: { push: (h: string) => void } } }).next.router.push(href), guia);
    await llegar(page, guia);
    await atras(page, `${prefix}/asistente`);
  });

  test(`other screens opened by their address: up once, never back down [${idioma}]`, async ({ page }) => {
    test.setTimeout(300_000);
    // Without ContrataCR Pro there are no tools: /herramientas answers 404 and has no arrow to try.
    const conHerramientas = (await page.request.get(`${prefix}/herramientas`)).ok();
    for (const [hija, padre] of [
      ["/como-funciona", ""],
      ["/mis-reservas", ""],
      ["/herramientas?vista=pro", "/herramientas"],
      // «Yo» asks for a session: without one the arrow of Help lands on its sign-in, as the bar's own «Yo» does.
      ["/ayuda", `/login?redirect=${encodeURIComponent(`${prefix}/yo`)}`],
      ["/empleos/publicar", "/empleos"],
      ["/promociones/publicar", "/promociones"],
      ["/publicar-solicitud", "/solicitudes"],
    ].filter(([hija]) => conHerramientas || !hija.startsWith("/herramientas"))) {
      await test.step(hija, async () => {
        await abrir(page, prefix + hija);
        await atras(page, padre ? prefix + padre : inicio);
        await sinPantallaDetras(page);
      });
    }
  });
}
