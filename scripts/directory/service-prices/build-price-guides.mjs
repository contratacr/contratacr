#!/usr/bin/env node
// Builds src/lib/price-guides/data.json (published figures) from the private observations file. No network, no database.
//   node scripts/directory/service-prices/build-price-guides.mjs [--in <observaciones-servicios.json>] [--check]
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { buildGuides, checkTerms, lightList, officialList, summarize } from './guide-rules.mjs';
import { crClock } from '../prices/lib.mjs';

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const input = arg('--in') ?? join(homedir(), 'contratacr-archivo', 'guias-precios', 'observaciones-servicios.json');
const out = new URL('../../../src/lib/price-guides/data.json', import.meta.url);
const outSummary = new URL('../../../src/lib/price-guides/summary.json', import.meta.url);
const outIds = new URL('../../../src/lib/price-guides/services.json', import.meta.url);
const outOfficials = new URL('../../../src/lib/price-guides/officials.json', import.meta.url);
const { jobs, observations, official } = JSON.parse(readFileSync(input, 'utf8'));
const { data, rejected } = buildGuides({ jobs, observations, official, today: crClock().date });
const text = `${JSON.stringify(data, null, 1)}\n`;
for (const r of rejected) console.warn(`descartada ${r.id}: ${r.errs.join(', ')}`);
for (const g of data.guides) for (const j of g.jobs) console.log(`${g.service} · ${j.es} · ${j.count} fuentes · ${j.level === 'range' ? `${j.low} / ${j.typical} / ${j.high} ${j.currency}` : 'referencia'}`);
const published = new Set(data.guides.flatMap((g) => g.jobs.map((j) => `${g.service}/${j.id}`)));
for (const j of jobs) if (!published.has(`${j.service}/${j.id}`)) console.log(`sin publicar: ${j.service} · ${j.es}`);
// Every published source needs its terms read first, noted in condiciones.json. Without it nothing is written and --check fails.
const terms = checkTerms(data, JSON.parse(readFileSync(new URL('./condiciones.json', import.meta.url), 'utf8')));
for (const e of terms) console.error(`condiciones: ${e}`);
if (terms.length) process.exit(1);
if (process.argv.includes('--check')) process.exit(readFileSync(out, 'utf8') === text ? 0 : 1);
writeFileSync(out, text);
writeFileSync(outIds, `${JSON.stringify(lightList(data))}\n`);
writeFileSync(outOfficials, `${JSON.stringify(officialList(data))}\n`);
writeFileSync(outSummary, `${JSON.stringify(summarize(data))}\n`);
