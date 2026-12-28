import { expect, test } from "@playwright/test";
import { expectInstantLoad } from "./instant-load";

// "Preguntar a los negocios". The switch is server side: run it with ASK_BUSINESSES_ENABLED=true in both the server and
// this process to cover the screen. Sending and privacy: tests/direct-chat/preguntar-a-negocios.test.mjs.
const on = process.env.ASK_BUSINESSES_ENABLED === "true";

test("switched off, there is no screen and no API", async ({ page }) => {
  test.skip(on, "The switch is on in this run.");
  expect((await page.goto("/preguntar-a-negocios"))?.status()).toBe(404);
  expect((await page.request.get("/api/preguntar-a-negocios?rubro=repuestos&canton=al-po")).status()).toBe(404);
});

test("it paints at once and says how many will get the question", async ({ page }) => {
  test.skip(!on, "Needs ASK_BUSINESSES_ENABLED=true.");
  await expectInstantLoad(page, "/preguntar-a-negocios?rubro=repuestos&canton=al-po");
  await expect(page.locator("[data-ask-form]")).toBeVisible();
  await expect(page.locator("[data-ask-reach]")).toContainText(/La recibir/);
});
