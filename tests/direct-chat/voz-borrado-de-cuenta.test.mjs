// Run: node --test tests/direct-chat/voz-borrado-de-cuenta.test.mjs
// Borrado de cuenta: las notas de voz que la persona envió salen de R2 y las filas quedan sin llave.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const code = ts.transpileModule(readFileSync('src/lib/direct-chat/voz-r2.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const M = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

function fakeDb(rows, { selectError } = {}) {
  const calls = { updated: [], filtros: [] };
  return { calls, from: () => ({
    select: () => ({ eq: (c, v) => { calls.filtros.push([c, v]); return { not: () => Promise.resolve(selectError ? { data: null, error: selectError } : { data: rows.filter((r) => r.sender_id === v), error: null }) }; } }),
    update: (v) => ({ in: (_c, ids) => { calls.updated.push([v, ids]); return Promise.resolve({ error: null }); } }),
  }) };
}
const K = (n) => `h.supabase.co/mensajes-voz/11111111-2222-4333-8444-555555555555/0000000${n}-bbbb-4ccc-8ddd-eeeeeeeeeeee.webm`;

test('borra solo las notas de la persona y les quita la llave', async () => {
  const db = fakeDb([{ id: 'a', sender_id: 'u', voice_key: K(1) }, { id: 'b', sender_id: 'u', voice_key: K(2) }, { id: 'c', sender_id: 'otra', voice_key: K(3) }]);
  const borradas = [];
  const n = await M.borrarNotasDeVozDeLaPersona(db, 'u', { delete: async (k) => { borradas.push(...k); } });
  assert.equal(n, 2);
  assert.deepEqual(borradas, [K(1), K(2)]);
  assert.deepEqual(db.calls.updated, [[{ voice_key: null }, ['a', 'b']]]);
  assert.deepEqual(db.calls.filtros, [['sender_id', 'u']]);
});

test('sin R2 y con notas: falla para que el borrado se reintente', async () => {
  await assert.rejects(M.borrarNotasDeVozDeLaPersona(fakeDb([{ id: 'a', sender_id: 'u', voice_key: K(1) }]), 'u', null));
});

test('sin notas o sin la columna (antes de la 776): no hace nada', async () => {
  assert.equal(await M.borrarNotasDeVozDeLaPersona(fakeDb([]), 'u', null), 0);
  assert.equal(await M.borrarNotasDeVozDeLaPersona(fakeDb([], { selectError: { message: 'column voice_key does not exist' } }), 'u', null), 0);
});
