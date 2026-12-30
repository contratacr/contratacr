import { test, expect, type Page } from "playwright/test";
import { directoryEnabled, gotoOK, isMobileProject, waitForInteractivePage } from "./helpers";

// QA 2026-12-23: coming back to a long list showed empty boxes for good; food searches opened services with 0 results;
// a service with only businesses said «nobody here yet» above them; a missing small copy of a photo.
const SCROLL = ".ccr-search-sheet-scroll";

/** The cards the list added while scrolling (after the first twenty) that are on screen, with what each one shows. */
const enPantalla = (page: Page) => page.evaluate((sel) => {
  const zona = document.querySelector(sel)!.getBoundingClientRect();
  return [...document.querySelectorAll<HTMLElement>(`${sel} [data-result-id]`)].flatMap((e) => {
    const c = e.getBoundingClientRect();
    return c.bottom > zona.top + 4 && c.top < Math.min(zona.bottom, innerHeight) - 4 ? [{ id: e.dataset.resultId!, top: Math.round(c.top), vacia: e.childElementCount === 0 }] : [];
  });
}, SCROLL);

for (const ruta of ["/profesionales", "/profesionales?q=electricista", "/profesionales/electricidad"]) {
  test(`coming back to a long list shows the same cards at the same height: ${ruta}`, async ({ page }) => {
    test.setTimeout(90_000);
    await gotoOK(page, ruta);
    await waitForInteractivePage(page);
    const agregadas = page.locator(`${SCROLL} [data-result-id]`);
    // Down until card 45 or so exists, so the ones looked at are not among the newest ten (always real).
    for (let i = 0; i < 40 && await agregadas.count() < 25; i++) {
      await page.locator(SCROLL).first().evaluate((el) => { el.scrollTop = el.scrollHeight; window.scrollTo(0, document.documentElement.scrollHeight); });
      await page.waitForTimeout(350);
    }
    test.skip(await agregadas.count() < 20, "The list is not long enough in this environment.");
    await agregadas.nth(6).evaluate((el) => el.scrollIntoView({ block: "center" }));
    await expect.poll(async () => { const v = await enPantalla(page); return v.length > 0 && v.every((c) => !c.vacia); }).toBe(true);
    await page.waitForTimeout(700);
    const antes = await enPantalla(page);
    const origen = page.url();
    await page.locator(`[data-result-id="${antes[Math.floor((antes.length - 1) / 2)].id}"] a[href*="/profesionales/"]`).first().evaluate((a: HTMLElement) => a.click());
    await page.waitForURL((u) => u.href !== origen);
    await waitForInteractivePage(page);
    await page.goBack();
    await page.waitForURL(origen);
    await expect.poll(async () => (await enPantalla(page)).map((c) => c.id).join()).toBe(antes.map((c) => c.id).join());
    const despues = await enPantalla(page);
    expect(despues.filter((c) => c.vacia), "no empty boxes").toEqual([]);
    for (const [i, c] of despues.entries()) expect(Math.abs(c.top - antes[i].top), `card ${c.id}`).toBeLessThanOrEqual(3);
  });
}

test("food and products typed in the home search open the businesses", async ({ page }) => {
  test.setTimeout(120_000);
  test.skip(!(await directoryEnabled(page.request)), "Directory off.");
  for (const [texto, destino] of [["pizza", /\/restaurantes\?cuisine=pizza/], ["sushi", /\/restaurantes\?cuisine=japonesa/], ["zapatos", /\/tiendas\?kind=shoes/], ["plomero", /\/profesionales\/plomeria/]] as const) {
    await gotoOK(page, "/");
    await waitForInteractivePage(page);
    const telefono = isMobileProject(test.info());
    await page.locator('input[role="combobox"]:visible').first().click();
    const campo = telefono ? page.locator('input[aria-controls="native-service-suggestions"]:visible, input[role="combobox"]:visible').first() : page.locator('input[role="combobox"]:visible').first();
    await campo.fill(texto);
    if (texto === "pizza") await expect(page.getByRole("option").first()).toHaveText(/^Pizza/);
    await campo.press("Enter");
    await page.waitForURL(destino);
  }
});

test("a shared ?q= link of a dish lists its businesses", async ({ page }) => {
  test.skip(!(await directoryEnabled(page.request)), "Directory off.");
  const api = await page.request.get("/api/directorio/search?vertical=restaurantes&cuisine=japonesa");
  test.skip(!api.ok() || !(await api.json()).items?.length, "No Japanese restaurants in this environment.");
  await gotoOK(page, "/profesionales?q=sushi");
  await expect(page.locator("[data-business-card]:visible, [data-place-row]:visible").first()).toBeVisible();
});

test("a service with only businesses shows them first, without «nothing here»", async ({ page }) => {
  test.skip(!(await directoryEnabled(page.request)), "Directory off.");
  let vistos = 0;
  for (const ruta of ["/profesionales/spa", "/profesionales/floristeria", "/profesionales/zapateria"]) {
    await gotoOK(page, ruta);
    await expect(page.locator("[data-results-streaming]")).toHaveCount(0);
    if (await page.locator(`${SCROLL} [data-pro-id]:not([data-pro-id^="biz-"])`).count() || !(await page.locator("[data-business-card]:visible").count())) continue;
    vistos++;
    await expect(page.locator("[data-search-empty-state]")).toHaveCount(0);
    await expect(page.getByText(/Aún no hay (?:profesionales|resultados)/)).toHaveCount(0);
  }
  test.skip(!vistos, "No service here has only businesses.");
});

test("an empty list without typed words does not end in a loose colon", async ({ page }) => {
  // A place with nothing may answer 404 with the same screen, depending on the data: what is looked at is the text.
  await page.goto("/profesionales/pizzeria/guanacaste/hojancha");
  await expect(page.locator("main, body").first()).toBeVisible();
  await expect(page.getByText(/Sin resultados para:\s*$/)).toHaveCount(0);
});

test("a photo whose small copy is missing shows the original", async ({ page }) => {
  // Every small copy fails: the list must still show the photos, from their originals.
  const pedidas: string[] = [];
  await page.route(/\.(?:png|jpe?g|webp)\.sm\.webp(?:\?|$)/i, (route) => { pedidas.push(route.request().url()); return route.fulfill({ status: 404, body: "" }); });
  await gotoOK(page, "/profesionales");
  await waitForInteractivePage(page);
  // The photos load as they come near the screen.
  for (let i = 0; i < 20 && !pedidas.length; i++) {
    await page.locator(SCROLL).first().evaluate((el) => { el.scrollTop += 500; });
    await page.waitForTimeout(250);
  }
  test.skip(!pedidas.length, "No photo without a pair in this list.");
  await expect.poll(() => page.locator('img[src$=".sm.webp"]').evaluateAll((imgs) => imgs.filter((i) => (i as HTMLImageElement).complete && !!(i as HTMLImageElement).currentSrc && i.checkVisibility()).length)).toBe(0);
  const originales = pedidas.map((u) => u.replace(/\.sm\.webp$/, ""));
  await expect.poll(() => page.locator("img").evaluateAll((imgs, urls) => imgs.some((i) => urls.includes((i as HTMLImageElement).currentSrc) && (i as HTMLImageElement).naturalWidth > 0), originales)).toBe(true);
});
