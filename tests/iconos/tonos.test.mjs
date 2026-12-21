// Run: node --test tests/iconos/tonos.test.mjs
// Un tono por papel, sin alternar (dueño, 2026-12-21): hielo en toda fila, menú y cuadrícula; cielo solo en los puntos
// de énfasis (pantalla de éxito y la puerta «Ofrecer servicios» de Mi panel), puesto a mano con TONO_ENFASIS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync('src/lib/iconos-tonos.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const M = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

const archivos = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? archivos(p) : /\.(tsx?|mjs)$/.test(n) ? [p] : []; });
const fuentes = archivos('src').map((p) => [p.replaceAll('\\', '/'), readFileSync(p, 'utf8')]);

test('claseTono: hielo por defecto, cielo solo con el modificador', () => {
  assert.equal(M.claseTono(), 'ccr-caja-icono');
  assert.equal(M.claseTono('hielo'), 'ccr-caja-icono');
  assert.equal(M.claseTono('cielo'), 'ccr-caja-icono ccr-tono-cielo');
  assert.equal(M.TONO_ENFASIS, 'cielo');
});

test('IconoMejorado, rowIcon y BrandIconBadge empiezan en hielo', () => {
  assert.match(readFileSync('src/components/ui/icono-mejorado.tsx', 'utf8'), /tono = "hielo"/);
  assert.match(readFileSync('src/lib/visuals/row-icon.ts', 'utf8'), /tono: TonoIcono = "hielo"/);
  assert.match(readFileSync('src/components/ui/brand-icon-badge.tsx', 'utf8'), /tono = "hielo"/);
});

test('sin alternancia: ni el módulo de menús ni mapas por id ni tonos por índice', () => {
  assert.ok(!existsSync('src/lib/tonos-de-menu.ts'));
  for (const [p, s] of fuentes) {
    assert.doesNotMatch(s, /tonos-de-menu|tonoAlterno|tonosVisibles|\btonoDe\(/, p);
    assert.doesNotMatch(s, /%\s*2\s*===?\s*0\s*\?\s*["']cielo["']/, p);
  }
});

test('cielo solo en los puntos de énfasis', () => {
  const permitidos = ['src/lib/iconos-tonos.ts', 'src/components/ui/pantalla-de-exito.tsx', 'src/app/[locale]/dashboard/profesional/mi-panel.tsx'];
  const conCielo = fuentes.filter(([, s]) => /tono=\{?["']cielo["']|TONO_ENFASIS|claseTono\(["']cielo["']\)|rowIconTono\(["']cielo["']/.test(s)).map(([p]) => p);
  assert.deepEqual(conCielo.filter((p) => !permitidos.includes(p)), []);
});
