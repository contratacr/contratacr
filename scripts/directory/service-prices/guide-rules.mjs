// Price guides of services (/guias-de-precios): how observations become published figures. Pure functions, no network.
//   1. One value per independent source (`group`): sites of the same company count once. A range counts as its midpoint; a
//      source with several entries for the same job counts with their median. "Desde" prices count as the amount shown.
//   2. A source that says "+ IVA" is brought to the final price (x 1.13). One that says nothing stays as published.
//   3. 5 or more sources: low = p25, typical = median, high = p75, rounded. 2 to 4: the individual figures only.
//      Fewer than 2: the job is not published.
//   4. Out: another country, a publication date older than 3 years, another currency than the job's, official fees
//      (they are listed apart, never inside the range).
import { median, quantile, MIN_SAMPLE } from './lib.mjs';

export const IVA = 0.13;
export const MAX_AGE_YEARS = 3;
export const SOURCE_TYPES = ['negocio', 'anuncio', 'guia', 'prensa', 'oficial'];
export const TAX = ['incluido', 'mas_iva', 'no_indica', 'exento'];
const DATE = /^\d{4}-\d{2}(-\d{2})?$/;

/** Problems of one observation (empty = usable). `today` = YYYY-MM-DD. */
export function checkGuideObservation(o, today) {
  const errs = [];
  for (const k of ['id', 'service', 'job', 'unit', 'group', 'sourceName', 'zone']) if (!o[k]) errs.push(k);
  if (o.country !== 'CR') errs.push('country');
  if (!SOURCE_TYPES.includes(o.sourceType)) errs.push('sourceType');
  if (!TAX.includes(o.tax)) errs.push('tax');
  if (!['CRC', 'USD'].includes(o.currency)) errs.push('currency');
  if (!(Number.isFinite(o.low) && o.low > 0)) errs.push('low');
  if (o.high != null && !(Number.isFinite(o.high) && o.high >= o.low)) errs.push('high');
  if (!/^https?:\/\//.test(o.url ?? '')) errs.push('url');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.readOn ?? '')) errs.push('readOn');
  if (o.published != null) {
    if (!DATE.test(o.published)) errs.push('published');
    else if (o.published < `${Number(today.slice(0, 4)) - MAX_AGE_YEARS}${today.slice(4)}`.slice(0, o.published.length)) errs.push('too old');
  }
  return errs;
}

const withTax = (n, tax) => (tax === 'mas_iva' ? n * (1 + IVA) : n);
export function observationValue(o) {
  return withTax(o.high == null ? o.low : (o.low + o.high) / 2, o.tax);
}
/** Rounds to a step a person would say: 100 under 10 000, 500 under 100 000, 1 000 above (USD: 5 from 100, else 1). */
export function roundPrice(n, currency) {
  const step = currency === 'USD' ? (n >= 100 ? 5 : 1) : n < 10000 ? 100 : n < 100000 ? 500 : 1000;
  return Math.round(n / step) * step;
}

/** One job from its valid market observations, or null when it cannot be published. */
export function buildJob(job, observations) {
  const mine = observations.filter((o) => o.job === job.id && o.service === job.service && o.sourceType !== 'oficial' && o.currency === job.currency && o.unit === job.unit);
  const groups = new Map();
  for (const o of mine) groups.set(o.group, [...(groups.get(o.group) ?? []), o]);
  if (groups.size < 2) return null;
  const values = [...groups.values()].map((list) => median(list.map(observationValue)));
  const sources = [...groups.values()].flat()
    .sort((a, b) => observationValue(a) - observationValue(b))
    .map((o) => ({ name: o.sourceName, url: o.url, type: o.sourceType, low: o.low, ...(o.high != null && o.high !== o.low ? { high: o.high } : {}), ...(o.from ? { from: true } : {}), tax: o.tax, zone: o.zone, published: o.published ?? null, readOn: o.readOn }));
  const base = { id: job.id, es: job.es, en: job.en, unit: job.unit, currency: job.currency, count: groups.size, sources };
  if (groups.size < MIN_SAMPLE) return { ...base, level: 'reference' };
  const r = (q) => roundPrice(quantile(values, q), job.currency);
  return { ...base, level: 'range', low: r(0.25), typical: r(0.5), high: r(0.75) };
}

/** The published data: only services with at least one job; the best supported jobs first. */
export function buildGuides({ jobs, observations, official = [], today }) {
  const rejected = []; const valid = [];
  for (const o of observations) { const errs = checkGuideObservation(o, today); if (errs.length) rejected.push({ id: o.id, errs }); else valid.push(o); }
  const services = [...new Set(jobs.map((j) => j.service))];
  const guides = services.map((service) => {
    const built = jobs.filter((j) => j.service === service).map((j) => buildJob(j, valid)).filter(Boolean);
    built.sort((a, b) => (a.level === b.level ? 0 : a.level === 'range' ? -1 : 1));
    return { service, jobs: built, official: official.filter((x) => x.service === service).map(({ service: _s, ...x }) => x) };
  }).filter((g) => g.jobs.length);
  return { rejected, data: { updated: valid.map((o) => o.readOn).sort().at(-1) ?? today, guides } };
}

/** What screens that only link to a guide need: { service: [jobs with a range] }. A job with fewer than 5 sources is not in it. */
export function lightList({ guides }) {
  return Object.fromEntries(guides.map((g) => [g.service, g.jobs.filter((j) => j.level === 'range').map(({ es, en, unit, currency, typical, count }) => ({ es, en, unit, currency, typical, count }))]));
}

/** What the assistant says (src/lib/price-guides/summary.json): every range with its typical price and how many sources it has, and when the
 *  guide was last read. An official minimum is not what the market charges, so it is not here: the guide shows it apart, with its source. */
export const summarize = (data) => Object.fromEntries(data.guides.map((g) => {
  const ranges = g.jobs.filter((j) => j.level === 'range').map(({ es, en, unit, currency, low, typical, high, count }) => ({ es, en, unit, currency, low, typical, high, count }));
  // 2 to 4 sources: too few for a typical price, so each published figure as it is, never an average. Their sources are in the guide.
  const others = g.jobs.filter((j) => j.level === 'reference').map(({ es, en, unit, currency, count, sources }) => ({ es, en, unit, currency, count,
    prices: sources.map((x) => ({ low: x.low, ...(x.high ? { high: x.high } : {}), ...(x.from ? { from: true } : {}) })).sort((a, b) => a.low - b.low || (a.high ?? 0) - (b.high ?? 0)) }));
  return [g.service, { updated: g.jobs.flatMap((j) => j.sources.map((s) => s.readOn)).sort().at(-1), ranges, others }];
}));
