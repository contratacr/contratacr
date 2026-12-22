import { expect, test } from "playwright/test";
import { esSeccionPrincipal } from "../../src/lib/secciones-principales";
import { waitForInteractivePage } from "./helpers";

// Owner 2026-12-22: a section opened again starts at its top. Closing a window goes back in the history without leaving the
// screen; that mark used to stay on until a later section, which then opened where it had been left.
test("main sections are told apart from lists and profiles", () => {
  for (const r of ["/", "/servicios", "/yo", "/dashboard/profesional", "/en/empleos", "/es/mensajes"]) expect(esSeccionPrincipal(r), r).toBe(true);
  for (const r of ["/profesionales/electricidad", "/restaurantes", "/empleos/abc", "/negocio/x"]) expect(esSeccionPrincipal(r), r).toBe(false);
});

test("a section opens at its top after a window was closed with back, and with the back arrow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/servicios"); await waitForInteractivePage(page);
  const ir = async (href: string) => {
    await page.evaluate((h) => { [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].find((a) => a.getAttribute("href") === h)!.click(); }, href);
    await page.waitForURL((u) => u.pathname === href);
  };
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  await page.waitForTimeout(200);
  await ir("/empleos"); await page.waitForTimeout(900);
  // A window opened and closed on this screen: one history entry, same address.
  await page.evaluate(() => new Promise<void>((ok) => { window.addEventListener("popstate", () => ok(), { once: true }); history.pushState({ ...history.state }, ""); history.back(); }));
  await ir("/servicios"); await page.waitForTimeout(1000);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 600)); await page.waitForTimeout(200);
  await ir("/empleos"); await page.waitForTimeout(900);
  await page.goBack(); await page.waitForURL("**/servicios"); await page.waitForTimeout(1000);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
