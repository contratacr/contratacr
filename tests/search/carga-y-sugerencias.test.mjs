// Run: node --test tests/search/*.test.mjs
// /buscar (dueño, 2026-12-21): la lista pinta sin esperar lo lento (paint-budget.ts) y elegir una sugerencia reemplaza lo
// escrito aunque el teclado de iOS confirme tarde su composición (eleccion-de-sugerencia.ts, «ranteRestaurantes y comida»).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const cargar = async (ruta) => import('data:text/javascript;base64,' + Buffer.from(ts.transpileModule(readFileSync(ruta, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64'));
const P = await cargar('src/lib/search/paint-budget.ts');
const E = await cargar('src/lib/search/eleccion-de-sugerencia.ts');
const espera = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));

test('a read back within the budget is painted with the list', async () => {
  const r = await P.withinBudget(espera(5, 'negocios'), espera(60));
  assert.deepEqual(r, { done: true, value: 'negocios' });
});

test('a slow read does not hold the page: the pending promise is handed on to stream later', async () => {
  const lenta = espera(120, 'negocios');
  const inicio = Date.now();
  const r = await P.withinBudget(lenta, espera(20));
  assert.equal(r.done, false);
  assert.ok(Date.now() - inicio < 100, 'returned at the budget, not when the read finished');
  assert.equal(await r.promise, 'negocios');
});

test('the budget is short: the list never waits seconds for the directory', () => {
  assert.ok(P.PAINT_BUDGET_MS > 0 && P.PAINT_BUDGET_MS <= 500);
});

test('the typed text glued before the chosen label is an echo: the label stays', () => {
  const eleccion = E.nuevaEleccion('Restaurantes y comida', 1000);
  assert.equal(E.valorTrasEleccion('ranteRestaurantes y comida', eleccion, 1100), 'Restaurantes y comida');
  assert.equal(E.valorTrasEleccion('Restaurantes y comidarante', eleccion, 1100), 'Restaurantes y comida');
});

test('real edits after a pick are kept', () => {
  const eleccion = E.nuevaEleccion('Restaurantes y comida', 1000);
  assert.equal(E.valorTrasEleccion('Restaurantes y comid', eleccion, 1100), null, 'backspace');
  assert.equal(E.valorTrasEleccion('Restaurantes y comida', eleccion, 1100), null, 'same value');
  assert.equal(E.valorTrasEleccion('pizza', eleccion, 1100), null, 'typed over');
});

test('after the echo window, any change is an edit', () => {
  const eleccion = E.nuevaEleccion('Atenas', 1000);
  assert.equal(E.valorTrasEleccion('atenAtenas', eleccion, 1000 + E.VENTANA_ECO_MS + 1), null);
  assert.equal(E.valorTrasEleccion('atenAtenas', null, 1000), null);
});
