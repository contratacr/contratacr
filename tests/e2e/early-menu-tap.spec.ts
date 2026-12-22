import { expect, test } from "playwright/test";
import { build } from "esbuild";

// QA 2026-12-22: on a slow phone the first tap on ☰, before the page answers, was lost. The real script and the real replay, on a
// page whose button gets its handler late, like a page that hydrates seconds after it is painted.
test("@contract a tap on ☰ before the page answers opens the menu once, and only that tap", async ({ page }) => {
  const bundle = (await build({ entryPoints: ["src/lib/early-menu-tap.ts"], bundle: true, write: false, format: "iife", globalName: "Early" })).outputFiles[0].text;
  const load = async () => {
    await page.goto("about:blank");
    await page.setContent(`<button data-ccr-menu-burger>☰</button><button id="other">x</button>`);
    await page.addScriptTag({ content: `${bundle};window.opened=0;(0,eval)(Early.EARLY_MENU_TAP_SCRIPT);window.hydrate=()=>{document.querySelector("[data-ccr-menu-burger]").onclick=()=>window.opened++;Early.replayEarlyMenuTap()}` });
  };
  const hydrate = () => page.evaluate(async () => {
    const w = window as unknown as { hydrate: () => void; opened: number };
    w.hydrate();
    await new Promise((r) => setTimeout(r, 30));
    return w.opened;
  });
  const opened = () => page.evaluate(() => (window as unknown as { opened: number }).opened);

  // Two impatient taps still open it once; afterwards every tap works by itself and nothing is replayed again.
  await load();
  await page.locator("[data-ccr-menu-burger]").click();
  await page.locator("[data-ccr-menu-burger]").click();
  expect(await hydrate()).toBe(1);
  await page.locator("[data-ccr-menu-burger]").click();
  expect(await opened()).toBe(2);
  expect(await hydrate()).toBe(2);

  // No early tap, or a later tap somewhere else: the menu stays closed.
  await load();
  expect(await hydrate()).toBe(0);
  await load();
  await page.locator("[data-ccr-menu-burger]").click();
  await page.locator("#other").click();
  expect(await hydrate()).toBe(0);
});
