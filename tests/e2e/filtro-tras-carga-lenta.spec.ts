import { expect, test } from "playwright/test";
import { build } from "esbuild";
import { resolve } from "node:path";

// Isaac 2026-12-23: right after a deploy, clearing a filter dropped the open results sheet to half height. A document that
// took over a second was sent as <Suspense> + frame and the filter's answer without it: another tree, so React built the
// whole screen again. This runs the real pintarConNombres in a browser, with the request headers as the only mock.
const ENTRADA = `
import React from "react";
import { createRoot } from "react-dom/client";
import { pintarConNombres } from "@/lib/ui/primera-pintura";
const Lista = ({ texto }) => React.createElement("section", { id: "lista" }, React.createElement("p", null, texto), React.createElement("input", { id: "estado" }));
const pide = (texto, espera) => pintarConNombres(new Promise((r) => setTimeout(() => r(React.createElement(Lista, { texto })), espera)), React.createElement("div", { id: "marco" }, "marco"), { alNavegar: window.__alNavegar, mismaPantalla: (r) => r === "/lista" });
// The router receives a server component already resolved, as a lazy node; a browser render would keep it as one more layer.
const resuelto = (n) => !React.isValidElement(n) ? n : n.type?.constructor?.name === "AsyncFunction" ? React.lazy(() => n.type(n.props).then((e) => ({ default: e }))) : n.props.children === undefined ? n : React.cloneElement(n, {}, resuelto(n.props.children));
const raiz = createRoot(document.getElementById("raiz"));
window.__abrir = async (espera) => { window.__cabeceras = { "sec-fetch-dest": "document" }; raiz.render(resuelto(await pide("primera", espera))); };
window.__filtrar = async (espera) => { window.__cabeceras = { "sec-fetch-dest": "empty", referer: "https://contratacr.com/lista?a=1" }; const nueva = await pide("filtrada", espera); React.startTransition(() => raiz.render(resuelto(nueva))); };
`;

let codigo = "";
test.beforeAll(async () => {
  const salida = await build({
    stdin: { contents: ENTRADA, resolveDir: process.cwd(), loader: "tsx" },
    target: "esnext", bundle: true, write: false, format: "iife", jsx: "automatic",
    alias: { "@": resolve(process.cwd(), "src") },
    define: { "process.env.NODE_ENV": '"development"' },
    plugins: [{ name: "cabeceras", setup(b) {
      b.onResolve({ filter: /^next\/headers$/ }, (a) => ({ path: a.path, namespace: "falso" }));
      b.onLoad({ filter: /.*/, namespace: "falso" }, () => ({ loader: "js", contents: "export const headers=async()=>({get:(k)=>window.__cabeceras[k]??null});" }));
    } }],
  });
  codigo = salida.outputFiles[0].text;
});

for (const alNavegar of ["esperar", "marco"] as const) {
  for (const [caso, apertura, filtro] of [["slow opening", 1300, 0], ["slow opening and slow filter", 1300, 1500], ["fast opening, slow filter", 0, 1500]] as const) {
    test(`a filter keeps the same screen (${alNavegar}): ${caso}`, async ({ page }) => {
      await page.setContent('<div id="raiz"></div>');
      await page.evaluate((a) => { (window as unknown as { __alNavegar: string }).__alNavegar = a; }, alNavegar);
      await page.addScriptTag({ content: codigo });
      type Ventana = { __abrir: (ms: number) => Promise<void>; __filtrar: (ms: number) => Promise<void> };
      await page.evaluate((ms) => (window as unknown as Ventana).__abrir(ms), apertura);
      await expect(page.locator("#lista p")).toHaveText("primera");
      await page.locator("#estado").fill("abierta");
      await page.evaluate((ms) => (window as unknown as Ventana).__filtrar(ms), filtro);
      await expect(page.locator("#lista p")).toHaveText("filtrada");
      // The screen is the same one: what the person had left in it is still there.
      await expect(page.locator("#estado")).toHaveValue("abierta", { timeout: 2_000 });
      await expect(page.locator("#marco")).toHaveCount(0);
    });
  }
}
