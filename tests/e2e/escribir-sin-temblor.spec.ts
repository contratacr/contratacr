import { test, expect, type Page } from "playwright/test";
import { build } from "esbuild";

// Owner 2026-12-24: in Messages, from the second line on, every key made the conversation shake. Real helper, plain page.
async function pantalla(page: Page) {
  const { outputFiles } = await build({
    stdin: { loader: "ts", resolveDir: process.cwd(), contents: `import{ajustarCampo}from"./src/lib/ui/ajustar-campo";const c=document.querySelector("textarea")!,l=document.getElementById("lista")!;l.scrollTop=l.scrollHeight;ajustarCampo(c,l);c.addEventListener("input",()=>ajustarCampo(c,l));` },
    bundle: true, write: false, format: "iife",
  });
  await page.setViewportSize({ width: 390, height: 500 });
  await page.route("**/escribir", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>*{box-sizing:border-box}</style></head><body style="margin:0"><div style="height:100vh;display:flex;flex-direction:column"><div id="lista" style="flex:1;min-height:0;overflow-y:auto">${Array.from({ length: 30 }, (_, i) => `<p style="margin:0;height:40px">${i}</p>`).join("")}</div><div style="flex-shrink:0;padding:12px"><div style="display:flex"><textarea rows="1" style="flex:1;min-height:48px;max-height:144px;resize:none;overflow:hidden;border:1px solid;padding:10px 16px;font:15px/24px sans-serif"></textarea></div></div></div></body></html>` }));
  await page.goto("/escribir");
  await page.addScriptTag({ content: outputFiles[0].text });
}

/** Types letter by letter; after each key, before the next frame, how far the list is from its end. */
const escribir = (page: Page, letras: number) => page.evaluate(async (n) => {
  const campo = document.querySelector("textarea")!, lista = document.getElementById("lista")!;
  const desvios: number[] = []; const altos: number[] = []; const recortes: number[] = [];
  let ultimo = lista.scrollTop;
  for (let i = 0; i < n; i++) {
    campo.value += i % 6 === 5 ? " " : "m";
    campo.dispatchEvent(new Event("input", { bubbles: true }));
    desvios.push(Math.round(lista.scrollHeight - lista.scrollTop - lista.clientHeight));
    altos.push(campo.offsetHeight); recortes.push(campo.scrollHeight - campo.clientHeight);
    if (lista.scrollTop < ultimo) desvios.push(999);
    ultimo = lista.scrollTop;
    await new Promise(requestAnimationFrame);
  }
  return { desvios: [...new Set(desvios)], altos: [...new Set(altos)], recortes: [...new Set(recortes.slice(0, 40))] };
}, letras);

test("typing several lines keeps the conversation still and at its end", async ({ page }) => {
  await pantalla(page);
  const r = await escribir(page, 120);
  expect(r.desvios, "never off its end, never backwards").toEqual([0]);
  expect(r.recortes, "every line fits in the box").toEqual([0]);
  expect(r.altos.length).toBeGreaterThan(2);
  expect([...r.altos]).toEqual([...r.altos].sort((a, b) => a - b));
});

test("someone reading earlier messages is not moved while typing", async ({ page }) => {
  await pantalla(page);
  await page.evaluate(() => { document.getElementById("lista")!.scrollTop = 200; });
  await escribir(page, 60);
  expect(await page.evaluate(() => document.getElementById("lista")!.scrollTop)).toBe(200);
});
