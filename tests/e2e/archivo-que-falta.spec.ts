import { expect, test, type Page } from "playwright/test";

// While a version is being published a page can ask for a script that is not there yet: the sign-in stayed disabled.
// The 404 carries the header the server gives it; without it Safari kept the mocked answer and did not ask again.
async function abrir(page: Page, fallos: number) {
  let pedidas = 0, negados = 0;
  page.on("request", (r) => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) pedidas += 1; });
  let negado = "";
  await page.route("**/_next/static/chunks/*.js", async (ruta) => {
    const url = ruta.request().url();
    negado ||= url;
    if (url === negado && negados < fallos) { negados += 1; await ruta.fulfill({ status: 404, headers: { "cache-control": "private, no-cache, no-store, max-age=0, must-revalidate" }, contentType: "text/plain", body: "" }); return; }
    await ruta.continue();
  });
  await page.goto("/login");
  return () => pedidas;
}

test("a missing file is asked again by itself and the sign-in works", async ({ page }) => {
  const pedidas = await abrir(page, 1);
  await expect(page.locator('main input[type="email"]')).toBeEnabled({ timeout: 25_000 });
  expect(pedidas()).toBe(2);
});

test("it reloads only once when the file never comes", async ({ page }) => {
  const pedidas = await abrir(page, 99);
  await expect.poll(pedidas, { timeout: 20_000 }).toBe(2);
  await page.waitForTimeout(5000);
  expect(pedidas()).toBe(2);
});
