import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGuides, lightList, checkGuideObservation, observationValue, roundPrice } from './service-prices/guide-rules.mjs';

const today = '2026-12-23';
const job = { id: 'visita', service: 'plomeria', unit: 'visita', currency: 'CRC', es: 'Visita', en: 'Visit' };
const obs = (n, extra = {}) => ({ id: `o${n}`, service: 'plomeria', job: 'visita', unit: 'visita', currency: 'CRC', low: n * 1000, tax: 'no_indica', country: 'CR', zone: 'GAM', sourceType: 'negocio', sourceName: `Fuente ${n}`, group: `g${n}`, url: `https://ejemplo.test/${n}`, published: null, readOn: today, ...extra });
const build = (observations, official) => buildGuides({ jobs: [job], observations, official, today });

test('5 sources give p25 / median / p75; 4 only list the figures; 1 is not published', () => {
  const five = build([10, 20, 30, 40, 50].map((n) => obs(n))).data.guides[0].jobs[0];
  assert.deepEqual([five.level, five.low, five.typical, five.high, five.count], ['range', 20000, 30000, 40000, 5]);
  const four = build([10, 20, 30, 40].map((n) => obs(n))).data.guides[0].jobs[0];
  assert.equal(four.level, 'reference'); assert.equal('typical' in four, false);
  assert.equal(build([obs(10)]).data.guides.length, 0);
});
test('sites of the same company are one source', () => {
  const out = build([10, 20, 30, 40, 50].map((n) => obs(n, n > 30 ? { group: 'misma' } : {}))).data.guides[0].jobs[0];
  assert.equal(out.count, 4); assert.equal(out.level, 'reference');
});
test('foreign, old and official figures never enter the range', () => {
  assert.deepEqual(checkGuideObservation(obs(1, { country: 'MX' }), today), ['country']);
  assert.deepEqual(checkGuideObservation(obs(1, { published: '2023-11-30' }), today), ['too old']);
  assert.deepEqual(checkGuideObservation(obs(1, { published: '2024-01' }), today), []);
  const list = [10, 20, 30, 40].map((n) => obs(n)).concat(obs(50, { sourceType: 'oficial' }));
  assert.equal(build(list).data.guides[0].jobs[0].count, 4);
});
test('"+ IVA" is brought to the final price and a range counts as its midpoint', () => {
  assert.equal(Math.round(observationValue(obs(10, { tax: 'mas_iva' }))), 11300);
  assert.equal(observationValue(obs(10, { high: 20000 })), 15000);
  assert.equal(roundPrice(28250, 'CRC'), 28500); assert.equal(roundPrice(1012, 'USD'), 1010);
});
test('every published service has its question and factors, and its id in the light list', () => {
  const read = (f) => readFileSync(new URL(`../../src/lib/price-guides/${f}`, import.meta.url), 'utf8');
  const { guides } = JSON.parse(read('data.json')); const copy = read('copy.ts');
  assert.ok(guides.length > 0);
  const light = JSON.parse(read('services.json'));
  assert.deepEqual(light, lightList({ guides }));
  assert.ok(Object.values(light).flat().every((j) => j.count >= 5 && j.typical > 0));
  for (const { service } of guides) assert.match(copy, new RegExp(`^  ${service}: \\{\\n    question:`, 'm'));
});

test('the figures the assistant says are the ones of the published guides', async () => {
  const { summarize } = await import('./service-prices/guide-rules.mjs');
  const lee = (f) => JSON.parse(readFileSync(new URL(`../../src/lib/price-guides/${f}`, import.meta.url), 'utf8'));
  assert.deepEqual(lee('summary.json'), summarize(lee('data.json')));
});

test('every published figure says its source, link, date, unit, currency and tax, and nothing official enters a range', () => {
  const lee = (f) => readFileSync(new URL(`../../src/lib/price-guides/${f}`, import.meta.url), 'utf8');
  const { guides, updated } = JSON.parse(lee('data.json'));
  const units = [...lee('format.ts').match(/type PriceUnit = ([^;]+);/)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
  const ids = new Set();
  for (const g of guides) for (const j of g.jobs) {
    assert.ok(!ids.has(j.id), `repeated ${j.id}`); ids.add(j.id);
    assert.ok(units.includes(j.unit), `${j.id}: ${j.unit}`); assert.ok(['CRC', 'USD'].includes(j.currency)); assert.ok(j.es && j.en);
    assert.ok(j.count >= (j.level === 'range' ? 5 : 2) && j.count <= j.sources.length, `${j.id}: ${j.count}`);
    if (j.level === 'range') assert.ok(j.low <= j.typical && j.typical <= j.high, j.id); else assert.equal('typical' in j, false);
    for (const s of j.sources) {
      assert.ok(s.name.trim().length > 1, j.id); assert.match(s.url, /^https:\/\/[^\s]+$/, `${j.id}: ${s.url}`);
      assert.match(s.readOn, /^\d{4}-\d{2}-\d{2}$/); assert.ok(s.readOn <= updated); if (s.published) assert.match(s.published, /^\d{4}-\d{2}(-\d{2})?$/);
      assert.ok(['incluido', 'mas_iva', 'no_indica', 'exento'].includes(s.tax)); assert.ok(['negocio', 'anuncio', 'guia', 'prensa'].includes(s.type)); assert.ok(s.zone);
      assert.ok(s.low > 0 && (s.high == null || s.high > s.low), `${j.id}: ${s.name}`);
    }
  }
});

test('a fee schedule or a legal minimum is not listed as a market price, and a service without support is not published', () => {
  const lee = (f) => JSON.parse(readFileSync(new URL(`../../src/lib/price-guides/${f}`, import.meta.url), 'utf8'));
  const { guides } = lee('data.json');
  const market = guides.flatMap((g) => g.jobs.flatMap((j) => j.sources.map((s) => ({ job: j.id, ...s }))));
  for (const g of guides) for (const o of g.official) for (const j of g.jobs) for (const s of j.sources) for (const n of [o.low, o.low * 1.13]) assert.ok(Math.abs(s.low - n) > 1, `${j.id}: ${s.name} is the official fee`);
  // Sources retired on 2026-12-24: the terms of one do not allow it, and the other two published the official fee.
  for (const url of ['numbeo.com', 'consultecnicosms.com']) assert.ok(!market.some((s) => s.url.includes(url)), url);
  assert.ok(!market.some((s) => s.job === 'consulta-legal' && s.url.includes('bufetedecostarica')));
  assert.ok(!guides.some((g) => g.service === 'topografia'));
});
test('the assistant says that not every source mentions VAT: it is true of every range', () => {
  const { guides } = JSON.parse(readFileSync(new URL('../../src/lib/price-guides/data.json', import.meta.url), 'utf8'));
  for (const j of guides.flatMap((g) => g.jobs).filter((j) => j.level === 'range')) assert.ok(j.sources.some((s) => s.tax === 'no_indica'), j.id);
});
