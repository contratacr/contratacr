// A window that opens another page (src/hooks/use-cerrar-con-atras.ts, cerrarYAbrir): it closes at once, and the page opens
// after a paint and never before the window's own entry has left the history.
import fs from "node:fs";
import ts from "typescript";
import test from "node:test";
import assert from "node:assert/strict";

const js = ts.transpileModule(fs.readFileSync(new URL("../../src/hooks/use-cerrar-con-atras.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
function cargar(trasHistorial) {
  const m = { exports: {} };
  new Function("exports", "module", "require", "window", js)(m.exports, m, (id) => (id === "react" ? {} : { abrirCapa() {}, trasHistorial }), { setTimeout });
  return m.exports;
}

test("closes first and opens after a paint", async () => {
  const pasos = [];
  cargar((luego) => luego()).cerrarYAbrir(() => pasos.push("cierra"), () => pasos.push("abre"))();
  assert.deepEqual(pasos, ["cierra"]);
  await espera(20);
  assert.deepEqual(pasos, ["cierra"], "opened before the page behind could be painted");
  await espera(100);
  assert.deepEqual(pasos, ["cierra", "abre"]);
});

test("a history that is slow to move back is waited for, and the page opens outside its popstate", async () => {
  const pasos = [];
  let llega;
  cargar((luego) => { llega = luego; }).cerrarYAbrir(() => pasos.push("cierra"), () => pasos.push("abre"))();
  await espera(120);
  assert.deepEqual(pasos, ["cierra"], "opened with the window's entry still in the history");
  llega();
  assert.deepEqual(pasos, ["cierra"], "opened inside popstate: Next's router loses that push");
  await espera(10);
  assert.deepEqual(pasos, ["cierra", "abre"]);
});
