// Mensajes y Notificaciones abiertas desde «Mi negocio» saben volver (src/lib/volver-por-historial.ts, vieneDeMiNegocio):
// historial real de un navegador, sin la aplicación.
import { build } from "esbuild";
import { expect, test } from "playwright/test";

type Ventana = Window & { historial: typeof import("../../src/lib/volver-por-historial") };
let guion = "";
test.beforeAll(async () => {
  const { outputFiles } = await build({ entryPoints: ["src/lib/volver-por-historial.ts"], bundle: true, write: false, format: "iife", globalName: "historial", tsconfig: "tsconfig.json", logLevel: "silent" });
  guion = outputFiles[0].text;
});

test("la pantalla de atrás es Mi negocio, también con una conversación abierta y al recargar", async ({ page }) => {
  await page.route("https://historial.local/**", (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><script>${guion};historial.instalarProfundidadDelHistorial()</script>` }));
  const viene = () => page.evaluate(() => (window as unknown as Ventana).historial.vieneDeMiNegocio());
  const ir = (ruta: string) => page.evaluate((destino) => history.pushState({}, "", destino), ruta);

  await page.goto("https://historial.local/dashboard/pro?tab=pro_agenda&estado=confirmadas");
  await ir("/mensajes");
  expect(await viene(), "Mensajes").toBe(true);
  await ir("/mensajes?conversation=1");
  expect(await viene(), "una conversación abierta").toBe(true);
  await page.reload();
  expect(await viene(), "al recargar").toBe(true);

  await page.goBack();
  await page.goBack();
  expect(page.url()).toContain("/dashboard/pro?tab=pro_agenda&estado=confirmadas");

  await ir("/notificaciones");
  await ir("/mensajes?conversation=2&back=%2Fnotificaciones");
  expect(await viene(), "de un aviso a su conversación").toBe(true);

  // From anywhere else, they are the index of the site as before.
  await ir("/promociones");
  await ir("/mensajes");
  expect(await viene(), "desde otra pantalla").toBe(false);
  await page.goto("https://historial.local/en/mensajes");
  expect(await viene(), "abierta directamente").toBe(false);
});
