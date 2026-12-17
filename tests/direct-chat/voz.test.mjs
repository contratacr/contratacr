// Run: node --test tests/direct-chat/voz.test.mjs
// Notas de voz del chat directo: tipo y tamaño del audio, llaves de R2 y quién puede subir o escuchar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const code = ts.transpileModule(readFileSync('src/lib/direct-chat/voz.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const V = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
const ogg = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0, 2, 0, 0]);
const mp4 = new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const C = '11111111-2222-4333-8444-555555555555';
const OTRA = '99999999-2222-4333-8444-555555555555';
const U = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const HOST = 'abc.supabase.co';

test('acepta webm/opus, ogg y mp4/aac de Safari por tipo declarado Y bytes', () => {
  assert.deepEqual(V.validarNotaDeVoz({ mime: 'audio/webm;codecs=opus', size: 10, bytes: webm, durationMs: 23000 }), { ok: true, ext: 'webm', tipo: 'audio/webm', durationMs: 23000 });
  assert.equal(V.validarNotaDeVoz({ mime: 'audio/ogg', size: 10, bytes: ogg, durationMs: 3000 }).ext, 'ogg');
  assert.equal(V.validarNotaDeVoz({ mime: 'audio/mp4', size: 10, bytes: mp4, durationMs: 3000 }).ext, 'm4a');
  assert.equal(V.validarNotaDeVoz({ mime: 'audio/aac', size: 10, bytes: mp4, durationMs: 3000 }).tipo, 'audio/mp4');
  // Opus en webm etiquetado como ogg: mandan los bytes.
  assert.equal(V.validarNotaDeVoz({ mime: 'audio/ogg', size: 10, bytes: webm, durationMs: 3000 }).ext, 'webm');
});

test('rechaza otros tipos, bytes que no son audio y contenedores cruzados', () => {
  for (const mime of ['image/png', 'application/pdf', 'text/html', '', 'audio/mpeg']) {
    assert.equal(V.validarNotaDeVoz({ mime, size: 10, bytes: webm, durationMs: 3000 }).ok, false, mime);
  }
  assert.equal(V.validarNotaDeVoz({ mime: 'audio/webm', size: 10, bytes: png, durationMs: 3000 }).ok, false);
  assert.equal(V.validarNotaDeVoz({ mime: 'audio/mp4', size: 10, bytes: webm, durationMs: 3000 }).ok, false);
  assert.equal(V.validarNotaDeVoz({ mime: 'audio/webm', size: 10, bytes: mp4, durationMs: 3000 }).ok, false);
});

test('tamaño: vacío no, 5 MB sí, un byte más no', () => {
  assert.equal(V.validarNotaDeVoz({ mime: 'audio/webm', size: 0, bytes: webm, durationMs: 3000 }).ok, false);
  assert.equal(V.validarNotaDeVoz({ mime: 'audio/webm', size: 5 * 1024 * 1024, bytes: webm, durationMs: 3000 }).ok, true);
  const grande = V.validarNotaDeVoz({ mime: 'audio/webm', size: 5 * 1024 * 1024 + 1, bytes: webm, durationMs: 3000 });
  assert.equal(grande.ok, false);
  assert.match(grande.error, /5 MB/);
});

test('duración: de 1 s a 2 min, con holgura del corte automático', () => {
  assert.equal(V.duracionValida(200), null);
  assert.equal(V.duracionValida('abc'), null);
  assert.equal(V.duracionValida(800), 1000);
  assert.equal(V.duracionValida(121000), 120000);
  assert.equal(V.duracionValida(130000), null);
  assert.equal(V.formatoDuracion(23000), '0:23');
  assert.equal(V.vistaPreviaVoz(83000), 'Nota de voz (1:23)');
});

test('llaves: <host>/mensajes-voz/<conversación>/<uuid>.<ext>, solo de esa conversación', () => {
  const key = V.llaveDeVoz(HOST, C, U, 'webm');
  assert.equal(key, `${HOST}/mensajes-voz/${C}/${U}.webm`);
  assert.equal(V.llaveEsDeLaConversacion(key, HOST, C), true);
  assert.equal(V.llaveEsDeLaConversacion(key, HOST, OTRA), false);
  assert.equal(V.llaveEsDeLaConversacion(key, 'otro.supabase.co', C), false);
  assert.equal(V.llaveEsDeLaConversacion(`${HOST}/mensajes-voz/${C}/../${U}.webm`, HOST, C), false);
  assert.equal(V.llaveEsDeLaConversacion(`${HOST}/respaldo/${C}/${U}.webm`, HOST, C), false);
  assert.equal(V.llaveEsDeLaConversacion(`${HOST}/mensajes-voz/${C}/${U}.mp3`, HOST, C), false);
  assert.equal(V.llaveEsDeLaConversacion(null, HOST, C), false);
  assert.throws(() => V.llaveDeVoz(HOST, '../x', U, 'webm'));
});

test('acceso: solo las dos partes; bloqueada no sube; eliminada o escondida no se escucha', () => {
  const conv = { client_id: 'cli', professional_profile_id: 'pro', status: 'open' };
  assert.equal(V.puedeSubirVoz(conv, 'cli'), true);
  assert.equal(V.puedeSubirVoz(conv, 'pro'), true);
  assert.equal(V.puedeSubirVoz(conv, 'intruso'), false);
  assert.equal(V.puedeSubirVoz(conv, null), false);
  assert.equal(V.puedeSubirVoz(null, 'cli'), false);
  assert.equal(V.puedeSubirVoz({ ...conv, status: 'blocked' }, 'cli'), false);
  const nota = { message_type: 'voz', voice_key: 'k', deleted_at: null, hidden_for: [] };
  assert.equal(V.puedeEscucharVoz(conv, nota, 'pro'), true);
  assert.equal(V.puedeEscucharVoz(conv, nota, 'intruso'), false);
  assert.equal(V.puedeEscucharVoz(conv, { ...nota, deleted_at: '2026-12-17' }, 'pro'), false);
  assert.equal(V.puedeEscucharVoz(conv, { ...nota, voice_key: null }, 'pro'), false);
  assert.equal(V.puedeEscucharVoz(conv, { ...nota, hidden_for: ['pro'] }, 'pro'), false);
  assert.equal(V.puedeEscucharVoz(conv, { ...nota, hidden_for: ['pro'] }, 'cli'), true);
  assert.equal(V.puedeEscucharVoz(conv, { ...nota, message_type: 'texto' }, 'pro'), false);
});

test('Range: tramos, sufijos y fuera de rango', () => {
  assert.equal(V.leerRango(null, 100), null);
  assert.deepEqual(V.leerRango('bytes=0-', 100), { offset: 0, length: 100 });
  assert.deepEqual(V.leerRango('bytes=10-19', 100), { offset: 10, length: 10 });
  assert.deepEqual(V.leerRango('bytes=90-500', 100), { offset: 90, length: 10 });
  assert.deepEqual(V.leerRango('bytes=-20', 100), { offset: 80, length: 20 });
  assert.equal(V.leerRango('bytes=100-', 100), 'invalido');
  assert.equal(V.leerRango('bytes=5-2', 100), 'invalido');
  assert.equal(V.leerRango('bytes=0-1,5-6', 100), 'invalido');
  assert.equal(V.leerRango('items=0-1', 100), 'invalido');
});
