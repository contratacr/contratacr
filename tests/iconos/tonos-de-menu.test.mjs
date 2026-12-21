// Run: node --test tests/iconos/tonos-de-menu.test.mjs
// Menús y Mi panel: los íconos alternan cielo / hielo sobre las filas que la persona VE, también para un admin, que ve
// «Panel admin» y «Mi negocio» de más (la vista de admin no se puede capturar en vivo por el doble factor).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const code = ts.transpileModule(readFileSync('src/lib/tonos-de-menu.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const M = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

/** Los tonos en el orden en pantalla, solo de lo visible. */
const enOrden = (filas) => { const t = M.tonosVisibles(filas); return filas.filter(([, v]) => v).map(([k]) => [k, t[k]]); };
function alterna(filas, nombre) {
  const orden = enOrden(filas);
  orden.forEach(([k, tono], i) => assert.equal(tono, i % 2 === 0 ? 'cielo' : 'hielo', `${nombre}: ${k} en la fila ${i}`));
  const ocultas = filas.filter(([, v]) => !v).map(([k]) => k);
  const t = M.tonosVisibles(filas);
  for (const k of ocultas) assert.equal(t[k], undefined, `${nombre}: ${k} no se ve y no lleva tono`);
  return orden.map(([k]) => k);
}
const combinaciones = (claves) => claves.reduce((acc, k) => acc.flatMap((o) => [{ ...o, [k]: false }, { ...o, [k]: true }]), [{}]);

test('tonoAlterno: par cielo, impar hielo', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(M.tonoAlterno), ['cielo', 'hielo', 'cielo', 'hielo', 'cielo']);
});

test('menú de la cuenta: persona común y admin alternan sin dos vecinos iguales', () => {
  const comun = alterna(M.filasMenuCuenta({ admin: false, herramientas: true, miNegocio: false }), 'común');
  assert.deepEqual(comun, ['mi-panel', 'herramientas', 'mensajes', 'guardados', 'cuenta', 'salir']);
  const admin = alterna(M.filasMenuCuenta({ admin: true, herramientas: true, miNegocio: true }), 'admin');
  assert.deepEqual(admin, ['admin', 'mi-panel', 'herramientas', 'mensajes', 'mi-negocio', 'guardados', 'cuenta', 'salir']);
  const t = M.tonosVisibles(M.filasMenuCuenta({ admin: true, herramientas: true, miNegocio: true }));
  assert.equal(t.admin, 'cielo');
  assert.equal(t['mi-panel'], 'hielo');
  for (const f of combinaciones(['admin', 'herramientas', 'miNegocio'])) alterna(M.filasMenuCuenta(f), JSON.stringify(f));
});

test('menú del teléfono: sin sesión, cliente, profesional y admin', () => {
  const base = { iconoCuenta: true, ofrecer: false, empleos: true, asistente: false, miNegocio: false, admin: false, descargar: true };
  assert.deepEqual(alterna(M.filasCajon({ ...base, sesion: false, admin: true, miNegocio: true }), 'sin sesión'),
    ['buscar', 'categorias', 'empleos', 'promociones', 'solicitudes', 'herramientas', 'descargar', 'ayuda']);
  assert.deepEqual(alterna(M.filasCajon({ ...base, sesion: true, ofrecer: true }), 'cliente'),
    ['cuenta', 'ofrecer', 'buscar', 'categorias', 'empleos', 'promociones', 'solicitudes', 'herramientas', 'mensajes', 'descargar', 'ayuda']);
  const admin = alterna(M.filasCajon({ ...base, sesion: true, miNegocio: true, admin: true }), 'admin');
  assert.ok(admin.includes('mi-negocio') && admin.includes('admin'));
  const t = M.tonosVisibles(M.filasCajon({ ...base, sesion: true, miNegocio: true, admin: true }));
  assert.notEqual(t['mi-negocio'], t.admin);
  assert.notEqual(t.admin, t.descargar);
  for (const f of combinaciones(['sesion', 'iconoCuenta', 'ofrecer', 'empleos', 'asistente', 'miNegocio', 'admin', 'descargar'])) alterna(M.filasCajon(f), JSON.stringify(f));
});

test('menú Explorar y sus herramientas gratis', () => {
  for (const f of combinaciones(['empleos', 'pro'])) alterna(M.filasExplorar(f), JSON.stringify(f));
  assert.deepEqual(enOrden(M.FILAS_EXPLORAR_HERRAMIENTAS).map(([, t]) => t), ['cielo', 'hielo', 'cielo']);
});
