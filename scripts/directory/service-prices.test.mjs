// Run: node --test scripts/directory/
// Guías de precios de servicios: parser del MTSS (fixture con ítems reales de la lista 2026, dato oficial público),
// agregado de perfiles (perfiles inventados) y reglas de la corrida.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { parseColones, quantile, summarize, checkObservation, MIN_SAMPLE } = await import('./service-prices/lib.mjs');
const { parseMtssItems, MTSS_URL } = await import('./service-prices/collectors/mtss.mjs');
const { aggregateProfiles } = await import('./service-prices/collectors/own-data.mjs');
const { runCollection } = await import('./service-prices/collect-service-prices.mjs');

const items = JSON.parse(readFileSync(new URL('./fixtures/service-prices/mtss-items.json', import.meta.url), 'utf8'));
const rows = JSON.parse(readFileSync(new URL('./fixtures/service-prices/perfiles.json', import.meta.url), 'utf8'));

test('colones in CR format', () => {
  assert.equal(parseColones('¢13.991,86'), 13991.86);
  assert.equal(parseColones('¢268,731,31'), 268731.31);
  assert.equal(parseColones('¢419.755,80'), 419755.8);
  assert.equal(parseColones('sin monto'), null);
});

test('quantiles and the publish gate', () => {
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
  assert.equal(summarize([1, 2, 3, 4]).publishable, false);
  assert.equal(summarize([1, 2, 3, 4, 5]).publishable, true);
  assert.equal(MIN_SAMPLE, 5);
});

test('MTSS list: decree, scale codes and occupation floors', () => {
  const r = parseMtssItems(items, { year: 2026, url: MTSS_URL(2026), observedOn: '2026-12-16' });
  assert.equal(r.decree, '45303-MTSS');
  assert.equal(r.validFrom, '2026-01-01');
  assert.deepEqual(r.skipped, []);
  const get = (service, variant) => r.observations.find((o) => o.service === service && (!variant || o.variant === variant));
  assert.equal(get('electricidad').low, 13991.86);
  assert.equal(get('electricidad').unit, 'por_dia');
  assert.equal(get('construccion', 'Maestro de obras').low, 16244.5);
  assert.equal(get('limpieza').unit, 'por_mes');
  assert.equal(get('limpieza').low, 268731.31);
  for (const o of r.observations) {
    assert.equal(o.kind, 'official_floor');
    assert.deepEqual(checkObservation(o), []);
  }
});

test('MTSS: a wage that disagrees with its scale code is skipped, never attached', () => {
  const bad = items.map((i) => (i.str === '¢13.991,86' && items.some((h) => h.str === 'Cerrajero' && h.page === i.page && Math.abs(h.y - i.y) <= 2 && i.x - h.x > 170 && i.x - h.x < 240) ? { ...i, str: '¢99.999,00' } : i));
  const r = parseMtssItems(bad, { year: 2026, url: 'u', observedOn: '2026-12-16' });
  assert.ok(r.skipped.some((s) => s.label === 'Cerrajero'));
  assert.ok(!r.observations.some((o) => o.service === 'cerrajeria'));
});

test('profiles: only aggregates with ≥5 distinct pros, one value per pro, no individual amounts', () => {
  const r = aggregateProfiles(rows, { observedOn: '2026-12-16', evidenceUrl: 'https://contratacr.com/servicios' });
  assert.equal(r.observations.length, 1);
  const o = r.observations[0];
  assert.equal(o.service, 'electricidad');
  assert.equal(o.sample_size, 6); // e0 counted once (its hourly_rate 99999 does not double it)
  assert.equal(o.kind, 'market');
  assert.ok(o.low <= o.typical && o.typical <= o.high);
  assert.deepEqual(r.held, [{ service: 'plomeria', unit: 'por_hora', contributors: 2 }]);
  assert.ok(!JSON.stringify(r).includes('"e1"'));
});

test('outside 08:00–17:00 CR the network run does nothing', async () => {
  const run = await runCollection({ now: () => new Date('2026-12-16T02:00:00Z'), log: () => {} }); // 20:00 CR
  assert.equal(run.windowClosed, true);
  assert.equal(run.observations.length, 0);
});

test('fixtures run: both sources, all observations valid', async () => {
  const run = await runCollection({ fixtures: true, log: () => {}, now: () => new Date('2026-12-16T18:00:00Z') });
  assert.equal(run.rejected.length, 0);
  assert.equal(run.sources.mtss.observations, 13);
  assert.equal(run.sources.perfiles.observations, 1);
});

test('a block stops only that source', async () => {
  const { BlockedError } = await import('./service-prices/lib.mjs');
  const run = await runCollection({
    sources: ['mtss', 'perfiles'], now: () => new Date('2026-12-16T18:00:00Z'), log: () => {},
    deps: { collectMtss: async () => { throw new BlockedError('mtss', 'HTTP 403'); }, collectOwnData: async () => ({ observations: [], held: [] }) },
  });
  assert.equal(run.sources.mtss.blocked, true);
  assert.ok(run.sources.perfiles);
});
