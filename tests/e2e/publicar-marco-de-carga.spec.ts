import { expect, test, type Page } from "playwright/test";

// Owner 2026-12-23: tapping shows the next screen's frame at once and the data fills in without moving anything; never a blank
// screen. «Publicar promoción» and «Publicar empleo» loaded as title + white, then grey bars with neither the form's card nor
// its bottom bar. Without JavaScript the frame the server sends first stays on screen, so it can be measured.
type Caja = { left: number; top: number; width: number };
const medir = (page: Page, tarjeta: string) => page.evaluate((selector) => {
  const visible = (e: Element) => e.getClientRects().length > 0;
  const caja = (e: Element | undefined) => { if (!e) return null; const r = e.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width) }; };
  const barra = [...document.querySelectorAll(".ccr-barra-accion")].find(visible);
  const titulo = [...document.querySelectorAll("h1, [data-form-loading] p.text-2xl")].find(visible);
  return { tarjeta: caja([...document.querySelectorAll(selector)].find(visible)), titulo: caja(titulo), barra: barra ? Math.round(barra.getBoundingClientRect().height) : null, pegada: barra ? innerHeight - Math.round(barra.getBoundingClientRect().bottom) : null };
}, tarjeta) as Promise<{ tarjeta: Caja | null; titulo: Caja | null; barra: number | null; pegada: number | null }>;

for (const ruta of ["/promociones/publicar", "/empleos/publicar", "/en/promociones/publicar"]) {
  test(`${ruta}: the loading frame has the form's card, title and bottom bar in their place`, async ({ page, browser, baseURL }) => {
    const sinJs = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: page.viewportSize(), isMobile: test.info().project.name.includes("mobile") });
    const quieta = await sinJs.newPage();
    await quieta.goto(ruta, { waitUntil: "load" });
    const hayMarco = await quieta.locator("[data-form-loading]").count();
    const marco = hayMarco ? await medir(quieta, "[data-form-loading-card]") : null;
    await sinJs.close();
    test.skip(!marco, "The form answered before the first flush: no frame to measure");

    await page.goto(ruta, { waitUntil: "load" });
    await expect(page.locator("[data-form-pasos]")).toBeVisible();
    const final = await medir(page, "[data-form-pasos]");
    expect(marco!.tarjeta, "the card is there from the first frame").not.toBeNull();
    expect(marco!.tarjeta).toEqual(final.tarjeta);
    expect(marco!.titulo).toMatchObject({ top: final.titulo!.top });
    expect(Math.abs(marco!.titulo!.left - final.titulo!.left)).toBeLessThanOrEqual(1);
    if ((page.viewportSize()?.width ?? 0) < 640) {
      expect(marco!.pegada, "the bar with the buttons rests on the bottom edge").toBe(final.pegada);
      expect(Math.abs((marco!.barra ?? 0) - (final.barra ?? 0))).toBeLessThanOrEqual(1);
    }
  });
}
