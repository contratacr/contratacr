// Price guides of services (/guias-de-precios): how observations become published figures. Pure functions, no network.
//   1. One value per independent source (`group`): sites of the same company count once. A range counts as its midpoint; a
//      source with several entries for the same job counts with their median. "Desde" prices count as the amount shown.
//   2. A source that says "+ IVA" is brought to the final price (x 1.13). One that says nothing stays as published.
//   3. 5 or more sources: low = p25, typical = median, high = p75, rounded. 2 to 4: the individual figures only.
//      Fewer than 2: the job is not published.
//   4. A typical price never comes from one site or one area. The site is the domain of the page: every ad or profile of a
//      platform is of that platform, and so are the businesses quoted by one article. A source also read outside a platform
//      counts as its own site. When one site has more than half of the prices, only as many of its prices count as all the
//      others have together, taken evenly along its prices from low to high (never chosen by hand). With fewer than 5
//      prices left, or all of them from one area, there is no typical price: the published ones are shown and why.
//   5. Out: another country, a publication date older than 3 years, another currency than the job's, official fees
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

/** The domain of a page: "app.wellfred.com" and "wellfred.com" are one site. A free subdomain of a site builder is its owner's. */
export function siteOf(url) {
  const parts = new URL(url).hostname.split('.');
  const n = /\.(?:co|ac|go|or|fi|ed)\.cr$/.test(url.split('/')[2]) || /\.(?:wixsite\.com|github\.io|lovable\.app)$/.test(url.split('/')[2]) ? 3 : 2;
  return parts.slice(-n).join('.');
}
/** `n` items spread evenly along a sorted list: the same ones every time, and neither the cheap nor the expensive end. */
export const spread = (list, n) => (n >= list.length ? list : Array.from({ length: n }, (_, i) => list[Math.floor(((i + 0.5) * list.length) / n)]));

/** The sources that count for the typical price: [{ value, site, group }] with no site above half of them (rule 4). */
export function balanced(entries) {
  const bySite = Map.groupBy(entries, (x) => x.site);
  const biggest = [...bySite.values()].sort((a, b) => b.length - a.length)[0] ?? [];
  const rest = entries.filter((x) => !biggest.includes(x));
  if (biggest.length <= rest.length) return entries;
  return [...rest, ...spread([...biggest].sort((a, b) => a.value - b.value || (a.group < b.group ? -1 : 1)), rest.length)];
}

/** One job from its valid market observations, or null when it cannot be published. */
export function buildJob(job, observations) {
  const mine = observations.filter((o) => o.job === job.id && o.service === job.service && o.sourceType !== 'oficial' && o.currency === job.currency && o.unit === job.unit);
  const groups = new Map();
  for (const o of mine) groups.set(o.group, [...(groups.get(o.group) ?? []), o]);
  if (groups.size < 2) return null;
  const entries = [...groups].map(([group, list]) => {
    const sites = new Set(list.map((o) => siteOf(o.url)));
    return { group, site: sites.size === 1 ? [...sites][0] : `group:${group}`, value: median(list.map(observationValue)), zones: list.map((o) => o.zone) };
  });
  const counted = balanced(entries);
  const oneArea = (list) => { const zones = new Set(list.flatMap((x) => x.zones)); const [zone] = zones; return zones.size === 1 && zone !== 'Costa Rica' ? zone : null; };
  const area = oneArea(entries);
  const sources = [...groups.values()].flat()
    .sort((a, b) => observationValue(a) - observationValue(b))
    .map((o) => ({ name: o.sourceName, url: o.url, type: o.sourceType, low: o.low, ...(o.high != null && o.high !== o.low ? { high: o.high } : {}), ...(o.from ? { from: true } : {}), tax: o.tax, zone: o.zone, published: o.published ?? null, readOn: o.readOn }));
  const base = { id: job.id, es: job.es, en: job.en, unit: job.unit, currency: job.currency, count: groups.size, ...(area ? { area } : {}), sources };
  if (counted.length < MIN_SAMPLE) return { ...base, level: 'reference', ...(groups.size >= MIN_SAMPLE ? { why: 'one_site' } : {}) };
  if (oneArea(counted)) return { ...base, level: 'reference', why: 'one_area' };
  const r = (q) => roundPrice(quantile(counted.map((x) => x.value), q), job.currency);
  return { ...base, count: counted.length, ...(counted.length < groups.size ? { total: groups.size } : {}), level: 'range', low: r(0.25), typical: r(0.5), high: r(0.75) };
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
  // No typical price (too few sources, or most of them from one site or area): each published figure as it is, never an average. Their sources are in the guide.
  const others = g.jobs.filter((j) => j.level === 'reference').map(({ es, en, unit, currency, count, area, why, sources }) => ({ es, en, unit, currency, count, ...(area ? { area } : {}), ...(why ? { why } : {}),
    prices: sources.map((x) => ({ low: x.low, ...(x.high ? { high: x.high } : {}), ...(x.from ? { from: true } : {}) })).sort((a, b) => a.low - b.low || (a.high ?? 0) - (b.high ?? 0)) }));
  return [g.service, { updated: g.jobs.flatMap((j) => j.sources.map((s) => s.readOn)).sort().at(-1), ranges, others }];
}));
