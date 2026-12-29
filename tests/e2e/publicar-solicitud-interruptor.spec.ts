import { expect, test } from "playwright/test";
import { gotoOK } from "./helpers";

// REQUEST_SENTENCE_ENABLED (server side): on, «Publicar solicitud» starts from one sentence; off (production until the
// owner sees it), it is the previous flow. The suites run it on: run it with REQUEST_SENTENCE_ENABLED=true in both the
// server and Playwright, as the workflows do; without it, both check the previous flow.
const on = process.env.REQUEST_SENTENCE_ENABLED === "true";

test(`publicar solicitud: ${on ? "starts from one sentence" : "is the previous flow"}`, async ({ page }) => {
  await gotoOK(page, "/publicar-solicitud");
  await expect(page.locator('[data-publicar-paso="1"]')).toBeVisible();
  await expect(page.locator("#publicar-frase")).toHaveCount(on ? 1 : 0);
  const respuesta = await page.request.post("/api/asistente/frase", { data: { texto: "Busco un electricista en Heredia", locale: "es" } });
  expect(respuesta.status()).toBe(on ? 200 : 404);
});
