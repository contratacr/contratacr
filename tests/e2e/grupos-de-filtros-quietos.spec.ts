import { expect, test } from "playwright/test";
import { build } from "esbuild";
import { resolve } from "node:path";

// Filters sheet open: «Limpiar» in /restaurantes?cuisine=pizza brought «Horario» back above «Distancia» and pushed everything
// 188 px under the finger. A group that appears while the sheet is open goes below what is on screen; reopened, the usual
// order. Runs the real hook in a browser, as the places' and the boards' sheets use it.
const ENTRADA = `
import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useGruposQuietos } from "@/hooks/use-grupos-quietos";
const Hoja = ({ grupos, abierta }) => { const g = useGruposQuietos(grupos, (x) => x, abierta); return abierta ? g.map((x) => React.createElement("section", { key: x, id: x, style: { height: 100 } }, x)) : null; };
const raiz = createRoot(document.getElementById("raiz"));
window.__poner = (grupos, abierta) => flushSync(() => raiz.render(React.createElement(Hoja, { grupos, abierta })));
`;

test("a group that appears while the sheet is open does not push the others", async ({ page }) => {
  const salida = await build({ stdin: { contents: ENTRADA, resolveDir: process.cwd(), loader: "tsx" }, target: "esnext", bundle: true, write: false, format: "iife", jsx: "automatic", alias: { "@": resolve(process.cwd(), "src") }, define: { "process.env.NODE_ENV": '"development"' } });
  await page.setContent('<div id="raiz"></div>');
  await page.addScriptTag({ content: salida.outputFiles[0].text });
  const poner = (grupos: string[], abierta: boolean) => page.evaluate(([g, a]) => { (window as unknown as { __poner: (g: unknown, a: unknown) => void }).__poner(g, a); return [...document.querySelectorAll("section")].map((e) => e.id); }, [grupos, abierta] as const);
  await poner(["orden", "distancia", "tipo"], false);
  expect(await poner(["orden", "distancia", "tipo"], true)).toEqual(["orden", "distancia", "tipo"]);
  const antes = await page.locator("#distancia").boundingBox();
  expect(await poner(["orden", "horario", "distancia", "tipo"], true)).toEqual(["orden", "distancia", "tipo", "horario"]);
  expect(await page.locator("#distancia").boundingBox()).toEqual(antes);
  // One that leaves and comes back goes below too; reopened, the usual order.
  expect(await poner(["distancia", "tipo", "horario"], true)).toEqual(["distancia", "tipo", "horario"]);
  await poner(["orden", "horario", "distancia", "tipo"], false);
  expect(await poner(["orden", "horario", "distancia", "tipo"], true)).toEqual(["orden", "horario", "distancia", "tipo"]);
});
