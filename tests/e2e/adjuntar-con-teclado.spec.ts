import { devices, expect, test } from "playwright/test";
import { build } from "esbuild";

// Dueño, 2026-12-23: con el teclado abierto, el menú de adjuntar del iPhone quedaba en el aire porque la barra bajaba después.
// El menú cuelga de la caja del campo: tiene que abrirse cuando la barra ya está abajo, y nunca quedarse sin abrir.
test.describe("iPhone", () => {
test.use({ userAgent: devices["iPhone 15"].userAgent });
for (const cierra of [true, false]) test(`adjuntar espera a que baje la barra (el teclado ${cierra ? "se cierra" : "no avisa"})`, async ({ page }) => {
  const { outputFiles } = await build({ stdin: { contents: `import{abrirArchivos}from"./src/lib/ui/abrir-archivos";window.abrirArchivos=abrirArchivos`, resolveDir: process.cwd() }, bundle: true, write: false, format: "iife" });
  await page.setContent(`<div id="barra" style="position:fixed;left:0;top:200px"><input id="archivo" type="file" style="width:40px;height:40px"><button id="clip">Adjuntar</button><textarea id="texto"></textarea></div>`);
  await page.addScriptTag({ content: outputFiles[0].text });
  await page.evaluate((avisa) => {
    const raiz = document.documentElement, barra = document.getElementById("barra")!, texto = document.getElementById("texto")!;
    const archivo = document.getElementById("archivo") as HTMLInputElement;
    raiz.setAttribute("data-keyboard-visible", "");
    texto.focus();
    texto.addEventListener("blur", () => { if (avisa) setTimeout(() => { barra.style.top = "600px"; raiz.removeAttribute("data-keyboard-visible"); }, 120); });
    const w = window as unknown as { abrirArchivos: (c: HTMLInputElement) => void; alto: number; veces: number };
    w.veces = 0;
    archivo.addEventListener("click", () => { w.veces++; w.alto = archivo.getBoundingClientRect().top; });
    document.getElementById("clip")!.addEventListener("click", () => w.abrirArchivos(archivo));
  }, cierra);
  const elegir = page.waitForEvent("filechooser", { timeout: 3000 });
  await page.evaluate(() => { const b = document.getElementById("clip")!; b.addEventListener("mousedown", (e) => e.preventDefault()); });
  await page.click("#clip");
  await elegir;
  const r = await page.evaluate(() => { const w = window as unknown as { alto: number; veces: number }; return { alto: w.alto, veces: w.veces }; });
  expect(r.veces).toBe(1);
  if (cierra) expect(r.alto).toBeGreaterThan(550);
});
});

// Dueño, 2026-12-27: al adjuntar se cerraba el teclado y no volvía. Quien escribía sigue en su campo al elegir y al cancelar.
for (const [equipo, userAgent] of [["iPhone", devices["iPhone 15"].userAgent], ["Android", devices["Pixel 7"].userAgent]] as const) test.describe(equipo, () => {
  test.use({ userAgent });
  for (const fin of ["change", "cancel"]) test(`al ${fin === "change" ? "elegir" : "cancelar"} se vuelve a escribir`, async ({ page }) => {
    const { outputFiles } = await build({ stdin: { contents: `import{abrirArchivos}from"./src/lib/ui/abrir-archivos";window.abrirArchivos=abrirArchivos`, resolveDir: process.cwd() }, bundle: true, write: false, format: "iife" });
    await page.setContent(`<input id="archivo" type="file" style="width:40px;height:40px"><textarea id="texto"></textarea><input id="otro">`);
    await page.addScriptTag({ content: outputFiles[0].text });
    const abrir = () => page.evaluate(() => new Promise<{ cerro: boolean }>((listo) => {
      const w = window as unknown as { abrirArchivos: (c: HTMLInputElement) => void }, archivo = document.getElementById("archivo") as HTMLInputElement, texto = document.getElementById("texto")!;
      document.documentElement.setAttribute("data-keyboard-visible", ""); texto.focus();
      // El iPhone cuelga el menú del punto tocado, contado desde el inicio de la página: el foco vuelve dejando que la página se corra.
      const enfocar = texto.focus.bind(texto); texto.focus = (o?: FocusOptions) => { if (o?.preventScroll) document.title = "sin correr"; enfocar(o); };
      archivo.addEventListener("click", (e) => { e.preventDefault(); listo({ cerro: document.activeElement !== texto }); }, { once: true });
      w.abrirArchivos(archivo);
    }));
    expect((await abrir()).cerro).toBe(equipo === "iPhone");
    await page.evaluate((que) => document.getElementById("archivo")!.dispatchEvent(new Event(que, { bubbles: true })), fin);
    await expect(page.locator("#texto")).toBeFocused();
    expect(await page.title()).toBe("");
    // Si mientras tanto pasó a otro campo, no se le quita.
    await abrir();
    await page.evaluate((que) => { document.getElementById("otro")!.focus(); document.getElementById("archivo")!.dispatchEvent(new Event(que, { bubbles: true })); }, fin);
    await expect(page.locator("#otro")).toBeFocused();
  });
});
