// La flecha vuelve a la guía (src/lib/volver-a-guia.ts): historial real de un navegador, sin la aplicación.
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { expect, test } from "playwright/test";

type Ventana = Window & { guia: typeof import("../../src/lib/volver-a-guia") };

test("atrás desde la sección o la página abierta por una guía devuelve esa guía, una sola vez", async ({ page }) => {
  const { outputFiles } = await build({ entryPoints: ["src/lib/volver-a-guia.ts"], bundle: true, write: false, format: "iife", globalName: "guia" });
  await page.route("http://panel.local/**", (route) => route.fulfill({ contentType: "text/html", body: `<script>${outputFiles[0].text}</script>` }));
  await page.goto("http://panel.local/dashboard/profesional?tab=home");
  const atras = () => page.evaluate(() => new Promise<void>((listo) => { addEventListener("popstate", () => listo(), { once: true }); history.back(); }));
  const tomar = () => page.evaluate(() => (window as unknown as Ventana).guia.tomarGuiaPendiente());
  const viene = () => page.evaluate(() => (window as unknown as Ventana).guia.vieneDeUnaGuia());

  // Una sección del panel.
  await page.evaluate(() => { const { guia } = window as unknown as Ventana; guia.anotarSalidaDeGuia("services"); history.pushState(null, "", "?tab=services"); guia.anotarDestinoDeGuia(); });
  expect(await viene()).toBe(true);
  await atras();
  expect(await tomar()).toBe("services");
  expect(await tomar()).toBeNull();
  expect(await viene()).toBe(false);

  // Otra página (documento nuevo): la anotación sigue en la entrada de atrás. "" es la lista de guías.
  await page.evaluate(() => (window as unknown as Ventana).guia.anotarSalidaDeGuia(""));
  await page.goto("http://panel.local/solicitudes");
  expect(await tomar()).toBeNull();
  await page.goBack();
  expect(await tomar()).toBe("");
});

test("el panel usa la anotación en cada salida de una guía", () => {
  const panel = readFileSync("src/app/[locale]/dashboard/profesional/mi-panel.tsx", "utf8");
  for (const uso of ["onSalir={salirDeGuias}", "inicial={guiaInicial}", 'window.addEventListener("popstate", reabrir)', "vieneDeUnaGuia()) { window.history.back(); return; }", "else tomarGuiaPendiente();"]) expect(panel).toContain(uso);
  expect(readFileSync("src/components/dashboard/ventana-guias.tsx", "utf8")).toContain('onSalir(abierta ?? "")');
});
