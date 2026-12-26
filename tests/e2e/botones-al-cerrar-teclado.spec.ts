import { test, expect, type Page } from "playwright/test";
import { build } from "esbuild";

// Dueño, 2026-12-23: al cerrar el teclado del iPhone, los botones del pie quedaban en el aire y después brincaban. Se imita un
// teclado que tapa la página y avisa del alto nuevo 400 ms después de soltar el campo, como el iPhone.
async function pantalla(page: Page) {
  const { outputFiles } = await build({
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `import React from "react";import{createRoot}from"react-dom/client";import{ViewportEnvironment}from"./src/components/util/viewport-environment";createRoot(document.getElementById("r")!).render(<ViewportEnvironment/>);` },
    bundle: true, write: false, format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, alias: { "@": `${process.cwd()}/src` },
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/teclado", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><html><body style="margin:0"><div id="r"></div><div style="position:fixed;top:0;left:0;right:0;height:var(--app-visual-viewport-height);display:flex;flex-direction:column"><div style="flex:1"><textarea id="a"></textarea><textarea id="b"></textarea></div><button id="pie" style="height:50px">Enviar</button></div></body></html>` }));
  await page.addInitScript(() => {
    const vv = Object.assign(new EventTarget(), { height: 844, width: 390, offsetTop: 0, offsetLeft: 0, scale: 1 });
    Object.defineProperty(window, "visualViewport", { value: vv });
    const w = window as unknown as { teclado: (abierto: boolean) => void };
    w.teclado = (abierto) => { vv.height = abierto ? 508 : 844; vv.dispatchEvent(new Event("resize")); };
  });
  await page.goto("/teclado");
  await page.addScriptTag({ content: outputFiles[0].text });
  await expect.poll(() => abajo(page)).toBe(844);
}
const abajo = (page: Page) => page.evaluate(() => Math.round(document.getElementById("pie")!.getBoundingClientRect().bottom * 100) / 100);
const teclado = (page: Page, abierto: boolean) => page.evaluate((v) => (window as unknown as { teclado: (a: boolean) => void }).teclado(v), abierto);

test("al cerrar el teclado el pie baja una sola vez, sin esperar al aviso", async ({ page }) => {
  await pantalla(page);
  await page.focus("#a"); await teclado(page, true);
  await expect.poll(() => abajo(page)).toBe(508);
  const lugares = await page.evaluate(async () => {
    const pie = document.getElementById("pie")!; const vistos: number[] = [];
    (document.activeElement as HTMLElement).blur();
    setTimeout(() => (window as unknown as { teclado: (a: boolean) => void }).teclado(false), 400);
    const inicio = performance.now();
    while (performance.now() - inicio < 1200) { await new Promise(requestAnimationFrame); vistos.push(Math.round(pie.getBoundingClientRect().bottom)); }
    return vistos.slice(2);
  });
  expect([...new Set(lugares)]).toEqual([844]);
});

test("pasar de un campo a otro no mueve el pie", async ({ page }) => {
  await pantalla(page);
  await page.focus("#a"); await teclado(page, true);
  await expect.poll(() => abajo(page)).toBe(508);
  const lugares = await page.evaluate(async () => {
    const pie = document.getElementById("pie")!; const vistos: number[] = [];
    document.getElementById("b")!.focus();
    const inicio = performance.now();
    while (performance.now() - inicio < 900) { await new Promise(requestAnimationFrame); vistos.push(Math.round(pie.getBoundingClientRect().bottom)); }
    return vistos;
  });
  expect([...new Set(lugares)]).toEqual([508]);
});

test("si el teclado sigue arriba, el pie vuelve encima de él", async ({ page }) => {
  await pantalla(page);
  await page.focus("#a"); await teclado(page, true);
  await expect.poll(() => abajo(page)).toBe(508);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await expect.poll(() => abajo(page)).toBe(844);
  await expect.poll(() => abajo(page), { timeout: 2000 }).toBe(508);
});
