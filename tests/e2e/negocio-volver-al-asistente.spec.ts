import { expect, test, type Page } from "playwright/test";
import { gotoOK } from "./helpers";

// A business opened by the assistant says «Volver al asistente», like the professionals' profile; the same business opened
// later from a search says «Volver a resultados» again (the mark belongs to the history entry, not to the business).
const titulo = (page: Page) => page.locator("[data-ccr-section-title]").filter({ visible: true }).first();
async function ir(page: Page, href: string, porElAsistente = false) {
  await page.evaluate(([destino, asistente]) => {
    // What the assistant writes before opening a screen (ai-concierge.tsx).
    if (asistente) { sessionStorage.setItem("ccr:volver-al-asistente", location.pathname + location.search); sessionStorage.setItem("ccr:abierto-por-el-asistente", destino as string); }
    const a = document.createElement("a");
    a.href = destino as string; a.id = "qa-ir"; a.textContent = "ir";
    a.style.cssText = "position:fixed;top:200px;left:100px;z-index:2147483647;background:#fff;padding:20px";
    document.body.append(a);
  }, [href, porElAsistente] as const);
  await page.click("#qa-ir");
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 30_000 }).toBe(href);
  await page.evaluate(() => document.getElementById("qa-ir")?.remove());
}

test("«Volver al asistente» only on the visit the assistant opened", async ({ page }) => {
  test.setTimeout(120_000);
  test.skip((page.viewportSize()?.width ?? 1280) >= 1024, "The bar with the label is the phone's.");
  await gotoOK(page, "/restaurantes");
  const enlace = page.locator('a[href^="/negocios/"]').first();
  if (!(await enlace.waitFor({ state: "attached", timeout: 10_000 }).then(() => true, () => false))) test.skip(true, "No businesses in this database.");
  const negocio = new URL((await enlace.getAttribute("href"))!, page.url()).pathname;
  await page.waitForTimeout(1500);
  await ir(page, negocio, true);
  await expect(titulo(page)).toHaveText("Volver al asistente");
  // Reloaded, it is still that visit.
  await page.reload(); await expect(titulo(page)).toHaveText("Volver al asistente");
  await page.goBack(); await expect.poll(() => new URL(page.url()).pathname).toBe("/restaurantes");
  await page.waitForTimeout(1500);
  await page.keyboard.press("Escape"); await page.waitForTimeout(500);
  // The same business, now from the results.
  await ir(page, negocio);
  await expect(titulo(page)).toHaveText("Volver a resultados");
});
