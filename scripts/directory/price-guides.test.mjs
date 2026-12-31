import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGuides, checkOfficial, checkTerms, lightList, PENDING_LIMIT, sourceKey, checkGuideObservation, observationValue, placeOf, roundPrice, siteOf } from './service-prices/guide-rules.mjs';
import { crDay, inForceOn, notExpired, officialMinimumOver } from '../../src/lib/price-guides/official-minimum.mjs';

const today = '2026-12-23';
const job = { id: 'visita', service: 'plomeria', unit: 'visita', currency: 'CRC', es: 'Visita', en: 'Visit' };
const obs = (n, extra = {}) => ({ id: `o${n}`, service: 'plomeria', job: 'visita', unit: 'visita', currency: 'CRC', low: n * 1000, tax: 'no_indica', country: 'CR', zone: 'Costa Rica', sourceType: 'negocio', sourceName: `Fuente ${n}`, group: `g${n}`, url: `https://ejemplo${n}.test/`, published: null, readOn: today, ...extra });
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
test('an official figure says if it is a minimum or a set fee, stays apart from the prices, and leaves when it is no longer in force', () => {
  const five = [10, 20, 30, 40, 50].map((n) => obs(n));
  const fee = { service: 'plomeria', kind: 'minimo', es: 'Hora', en: 'Hour', low: 1, unitEs: 'por hora', unitEn: 'per hour', sourceEs: 'Decreto', sourceEn: 'Decree', url: 'https://oficial.test/' };
  const { data, rejected } = build(five, [fee, { ...fee, es: 'Vencida', validTo: '2026-12-22' }, { ...fee, es: 'Vigente hoy', kind: 'tarifa', high: 2, validTo: today }, { ...fee, es: 'Sin tipo', kind: undefined }]);
  assert.deepEqual(data.guides[0].official.map((o) => [o.es, o.kind]), [['Hora', 'minimo'], ['Vigente hoy', 'tarifa']]);
  assert.deepEqual(rejected.map((r) => r.errs), [['kind']]);
  assert.deepEqual(data.guides[0].jobs, build(five).data.guides[0].jobs);
  assert.deepEqual(checkOfficial(fee), []); assert.deepEqual(checkOfficial({ ...fee, high: 5 }), ['high']); assert.deepEqual(checkOfficial({ ...fee, url: 'http://x', noteEs: 'solo una' }), ['url', 'note']);
  const { guides } = JSON.parse(readFileSync(new URL('../../src/lib/price-guides/data.json', import.meta.url), 'utf8'));
  for (const g of guides) for (const o of g.official) assert.deepEqual(checkOfficial({ service: g.service, ...o }), [], `${g.service}: ${o.es}`);
});
test('a retired observation is not published and it is not an error', () => {
  const out = build([10, 20, 30, 40, 50].map((n) => obs(n, n === 50 ? { retired: { on: today, why: 'condiciones sin leer' } } : {})));
  assert.equal(out.data.guides[0].jobs[0].count, 4); assert.deepEqual(out.rejected, []);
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

test('the official figures the assistant says are the ones of the published guides, job by job', async () => {
  const { officialList, summarize } = await import('./service-prices/guide-rules.mjs');
  const lee = (f) => JSON.parse(readFileSync(new URL(`../../src/lib/price-guides/${f}`, import.meta.url), 'utf8'));
  const data = lee('data.json'), light = lee('officials.json'), estimates = summarize(data);
  assert.deepEqual(light, JSON.parse(JSON.stringify(officialList(data))));
  let shown = 0;
  for (const day of ['2025-06-01', crDay(), '2027-01-15']) for (const g of data.guides) for (const j of g.jobs) {
    const low = j.level === 'range' ? j.low : estimates[g.service].others.find((o) => o.id === j.id).low;
    const whole = officialMinimumOver(inForceOn(g.official, day), j, low), k = light[g.service], job = k?.jobs.find((x) => x.es === j.es);
    const small = k && job && officialMinimumOver(inForceOn(k.official, day), job, job.low);
    assert.deepEqual(small, whole, j.id); if (whole) shown++;
  }
  assert.ok(shown > 0);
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
  // A schedule with a fee for each procedure (dental): the same amount for another procedure is not that fee, so a job is compared with its own.
  const own = (g, j) => (['odontologia', 'ortodoncia'].includes(g.service) ? g.official.filter((o) => officialMinimumOver(g.official, j, 0) === o) : g.official);
  for (const g of guides) for (const j of g.jobs) for (const o of own(g, j)) for (const s of j.sources) for (const n of [o.low, o.low * 1.13]) assert.ok(Math.abs(s.low - n) > 1, `${j.id}: ${s.name} is the official fee`);
  // Sources retired on 2026-12-24: the terms of one do not allow it, and the other two published the official fee.
  for (const url of ['numbeo.com', 'consultecnicosms.com']) assert.ok(!market.some((s) => s.url.includes(url)), url);
  assert.ok(!market.some((s) => s.job === 'consulta-legal' && s.url.includes('bufetedecostarica')));
  assert.ok(!guides.some((g) => g.service === 'topografia'));
});
test('the assistant says that not every source mentions VAT: it is true of every range', () => {
  const { guides } = JSON.parse(readFileSync(new URL('../../src/lib/price-guides/data.json', import.meta.url), 'utf8'));
  for (const j of guides.flatMap((g) => g.jobs).filter((j) => j.level === 'range')) assert.ok(j.sources.some((s) => s.tax === 'no_indica'), j.id);
});
test('no canton, no province outside the GAM and no list of a third party has more than half: taken evenly, always the same ones', () => {
  // 7 prices of one place and 3 of others: 3 and 3, the seven taken from low to high.
  const lista = (extra) => [10, 11, 12, 13, 14, 15, 16].map((n) => obs(n, extra)).concat([20, 30, 40].map((n) => obs(n)));
  for (const extra of [{ zone: 'Escazú' }, { zone: 'Guanacaste' }, { sourceType: 'prensa', url: 'https://diario.test/nota' }, { sourceType: 'guia', url: 'https://www.lista.test/precios' }]) {
    const j = build(lista(extra)).data.guides[0].jobs[0];
    assert.deepEqual([j.level, j.count, j.total, j.sources.length, j.low, j.typical, j.high], ['range', 6, 10, 10, 13500, 17500, 27500], JSON.stringify(extra)); // 11 13 15 and 20 30 40
    assert.equal(build(lista(extra).reverse()).data.guides[0].jobs[0].typical, 17500);
  }
  // Two cantons of one province outside the GAM add up; two of the GAM do not.
  assert.equal(build([10, 11, 12, 13, 14, 15, 16].map((n) => obs(n, { zone: n % 2 ? 'Liberia' : 'Santa Cruz' })).concat([20, 30, 40].map((n) => obs(n)))).data.guides[0].jobs[0].total, 10);
  assert.equal(build([10, 11, 12, 13, 14, 15, 16].map((n) => obs(n, { zone: n % 2 ? 'Escazú' : 'Heredia, cantón central' })).concat([20, 30, 40].map((n) => obs(n)))).data.guides[0].jobs[0].total, undefined);
  // Exactly half: nobody is left out.
  assert.equal(build([10, 11, 12].map((n) => obs(n, { zone: 'Escazú' })).concat([20, 30, 40].map((n) => obs(n)))).data.guides[0].jobs[0].total, undefined);
});
test('on a platform where each business publishes its own price, each one is a source and there is no limit', () => {
  const j = build([10, 20, 30, 40, 50, 60].map((n) => obs(n, { url: `https://citas.test/${n}` }))).data.guides[0].jobs[0];
  assert.deepEqual([j.level, j.count, j.total], ['range', 6, undefined]);
});
test('a zone that does not say the canton is not a bias, and it is not guessed', () => {
  for (const zone of ['Costa Rica', 'San José', 'Heredia', 'GAM', 'Escazú y Heredia, cantón central', 'San Isidro']) assert.deepEqual(placeOf(zone), {}, zone);
  assert.deepEqual(placeOf('Zapote'), placeOf('San José, cantón central')); assert.deepEqual(placeOf('Uvita y Osa'), { canton: 'Osa', province: 'Puntarenas' });
  assert.deepEqual(placeOf('Corredores y Coto Brus'), { province: 'Puntarenas' });
});
test('without 5 left, or all from one area, there is no typical price, and it says why', () => {
  const uno = (list) => build(list).data.guides[0].jobs[0], cinco = [10, 20, 30, 40, 50];
  const zona = uno(cinco.map((n) => obs(n, { zone: 'Uvita y Osa' }))); assert.deepEqual([zona.level, zona.why, zona.area, 'typical' in zona], ['reference', 'one_area', 'Uvita y Osa', false]);
  const nota = uno([10, 20, 30, 40].map((n) => obs(n, { sourceType: 'prensa', url: 'https://diario.test/nota' })).concat(obs(50))); assert.deepEqual([nota.level, nota.why, nota.area], ['reference', 'one_editor', undefined]);
  assert.equal(uno(cinco.map((n) => obs(n))).level, 'range');
});
test('in the published guides no typical price leans on one author or one area', () => {
  const { guides } = JSON.parse(readFileSync(new URL('../../src/lib/price-guides/data.json', import.meta.url), 'utf8')), de = (id) => guides.flatMap((g) => g.jobs).find((j) => j.id === id);
  for (const j of guides.flatMap((g) => g.jobs).filter((x) => x.level === 'range' && !x.total)) {
    const por = (f) => Math.max(0, ...[...Map.groupBy(j.sources.filter(f), f).values()].map((l) => new Set(l.map((s) => s.name)).size));
    for (const [que, f] of [['canton', (s) => placeOf(s.zone).canton], ['editor', (s) => ['guia', 'prensa'].includes(s.type) && siteOf(s.url)]]) assert.ok(por(f) * 2 <= j.count, `${j.id}: ${que}`);
  }
  assert.equal(de('limpieza-hora').level, 'reference'); assert.equal(de('ninera-hora'), undefined);
  for (const id of ['consulta-dermatologo', 'consulta-medico-general', 'consulta-dental', 'corona-zirconio']) assert.equal(de(id).level, 'range', id);
});
test('every published source has the review of its terms on record', () => {
  const leer = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
  const data = leer('../../src/lib/price-guides/data.json'); const registro = leer('./service-prices/condiciones.json');
  assert.deepEqual(checkTerms(data, registro), []);
  // The list of pending sources only gets shorter: these two are the most it can ever have.
  assert.equal(PENDING_LIMIT.length, 2);
  const con = (url, extra = {}) => checkTerms({ guides: [{ jobs: [{ sources: [{ url }] }], official: [] }] }, { reviewed: {}, pending: [], excluded: {}, ...extra });
  assert.match(con('https://www.nueva.cr/precios')[0], /nueva\.cr: sin revisar/);
  assert.deepEqual(con('https://www.nueva.cr/precios', { reviewed: { 'nueva.cr': { result: 'sin-pagina', readOn: '2026-12-27' } } }), []);
  assert.match(con('https://nueva.cr/', { reviewed: { 'nueva.cr': { result: 'no-lo-prohiben', readOn: '2026-12-27' } } })[0], /incompleta/);
  assert.match(con('https://nueva.cr/', { pending: ['nueva.cr'] })[0], /no puede crecer/);
  assert.match(con('https://agendapro.com/', { reviewed: { 'agendapro.com': { result: 'sin-pagina', readOn: '2026-12-28' } }, pending: ['agendapro.com'] })[0], /ya no está pendiente/);
  assert.match(con('https://www.fresha.com/x', { excluded: { 'fresha.com': {} } })[0], /excluida/);
  assert.match(checkTerms({ guides: [{ jobs: [], official: [{ url: 'https://oficial.cr/' }] }] }, { reviewed: {}, pending: [], excluded: {} })[0], /oficial\.cr/);
  assert.equal(sourceKey('https://sites.google.com/view/uno/inicio'), 'sites.google.com/view/uno');
});
test('no source is of a platform whose terms forbid it or do not allow it clearly', () => {
  const { guides } = JSON.parse(readFileSync(new URL('../../src/lib/price-guides/data.json', import.meta.url), 'utf8'));
  const fuera = /encuentra24|petbacker|babysits|wellfred|fresha|tusclases|monitornutricional|proveedoresdecostarica|reparacell-cr|yelp|puraessenzanails|vainillacr|losodontologos|maison-spa/;
  for (const j of guides.flatMap((g) => g.jobs)) for (const s of j.sources) { assert.ok(!fuera.test(s.url), `${j.id}: ${s.url}`); if (/camaron\.app/.test(s.url)) assert.notEqual(s.type, 'anuncio', j.id); }
});

test('what goes to the screens has one estimate per job, with VAT, and never who published a price (owner 2026-12-28)', () => {
  const read = (f) => readFileSync(new URL(`../../src/lib/price-guides/${f}`, import.meta.url), 'utf8');
  for (const f of ['summary.json', 'services.json']) assert.doesNotMatch(read(f), /https?:|"url"|"sources"|"name"|"prices"/, f);
  const summary = JSON.parse(read('summary.json'));
  for (const g of JSON.parse(read('data.json')).guides) for (const j of g.jobs.filter((x) => x.level === 'reference')) {
    const o = summary[g.service].others.find((x) => x.id === j.id);
    const vat = (n, s) => (s.tax === 'mas_iva' ? n * 1.13 : n);
    assert.ok(j.sources.length >= 2, j.id);
    assert.deepEqual([o.low, o.high], [Math.min(...j.sources.map((s) => vat(s.low, s))), Math.max(...j.sources.map((s) => vat(s.high ?? s.low, s)))].map((n) => roundPrice(n, j.currency)), j.id);
  }
  // Neither the page nor its cards reads the sources' names or addresses.
  for (const f of ['../../src/components/price-guides/price-table.tsx', '../../src/app/[locale]/guias-de-precios/[servicio]/page.tsx']) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), /\.sources\b|PriceSource|s\.url/, f);
});

// data.json is static: what expires between two builds has to stop showing by itself (round 110).
const dated = [{ low: 1, validFrom: '2026-01-01', validTo: '2026-12-31' }, { low: 2, validFrom: '2027-01-01' }, { low: 3 }];
const lows = (list) => list.map((o) => o.low);
test('an official figure leaves on its date even if the guides are not built again', () => {
  assert.deepEqual(lows(notExpired(dated, '2026-12-31')), [1, 2, 3]);
  assert.deepEqual(lows(notExpired(dated, '2027-01-01')), [2, 3]);
});
test('a figure approved for later is listed with its date and does not count yet', () => {
  assert.deepEqual(lows(inForceOn(dated, '2026-12-29')), [1, 3]);
  assert.deepEqual(lows(inForceOn(dated, '2027-01-01')), [2, 3]);
});
test('the day changes at midnight in Costa Rica, not in UTC', () => {
  assert.equal(crDay(Date.parse('2027-01-01T05:59:00Z')), '2026-12-31');
  assert.equal(crDay(Date.parse('2027-01-01T06:00:00Z')), '2027-01-01');
});
