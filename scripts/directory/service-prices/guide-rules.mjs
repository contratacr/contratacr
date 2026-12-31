// Price guides of services (/guias-de-precios): how observations become published figures. Pure functions, no network.
//   1. One value per independent source (`group`): sites of the same company count once. A range counts as its midpoint; a
//      source with several entries for the same job counts with their median. "Desde" prices count as the amount shown.
//   2. A source that says "+ IVA" is brought to the final price (x 1.13). One that says nothing stays as published.
//   3. 5 or more sources: low = p25, typical = median, high = p75, rounded. 2 to 4: the individual figures only.
//      Fewer than 2: the job is not published.
//   4. A typical price does not lean on one author or one area. No canton, no province outside the greater metropolitan area
//      (GAM) and no list written by a third party (a guide or a news article, whatever businesses it quotes) has more than
//      half of the prices. On a platform where each business publishes its own price every business is a source, with no limit
//      for the platform. What is above half is taken evenly along its prices from low to high, never chosen by hand, until it
//      equals the rest. An area that the page does not say is not a bias, and it is not guessed. With fewer than 5 prices
//      left, or all of them from one area, there is no typical price: the published ones are shown and why.
//   5. Out: another country, a publication date older than 3 years, another currency than the job's, official fees
//      (they are listed apart, never inside the range).
import { median, quantile, MIN_SAMPLE } from './lib.mjs';
import { inForceOn, officialMinimumOver } from '../../../src/lib/price-guides/official-minimum.mjs';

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

/** Problems of one official figure (empty = usable). `kind`: a minimum somebody may charge above ("minimo") or the amount or band that is set ("tarifa"). In colones. */
export function checkOfficial(o) {
  const errs = ['service', 'es', 'en', 'unitEs', 'unitEn', 'sourceEs', 'sourceEn'].filter((k) => !o[k]);
  if (!['minimo', 'tarifa'].includes(o.kind)) errs.push('kind');
  if (!(Number.isFinite(o.low) && o.low > 0)) errs.push('low');
  if (o.high != null && !(o.kind === 'tarifa' && o.high > o.low)) errs.push('high');
  if (!/^https:\/\//.test(o.url ?? '')) errs.push('url');
  if (!o.noteEs !== !o.noteEn) errs.push('note');
  for (const k of ['validFrom', 'validTo', 'readOn']) if (o[k] != null && !/^\d{4}-\d{2}-\d{2}$/.test(o[k])) errs.push(k);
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

/** The domain of a page, to know who edits a guide or an article. */
export function siteOf(url) {
  const parts = new URL(url).hostname.split('.');
  const n = /\.(?:co|ac|go|or|fi|ed)\.cr$/.test(parts.join('.')) ? 3 : 2;
  return parts.slice(-n).join('.');
}
/** `n` items spread evenly along a sorted list: the same ones every time, and neither the cheap nor the expensive end. */
export const spread = (list, n) => (n >= list.length ? list : Array.from({ length: n }, (_, i) => list[Math.floor(((i + 0.5) * list.length) / n)]));

/** Cantons by the names used in the observations. "San José", "Heredia", "Alajuela" and "Cartago" alone may be the city or the province, so they
 *  say no canton; "San José, cantón central" does. */
const CANTONS = {
  'San José': ['San José, cantón central', 'Zapote', 'Sabana Sur', 'Barrio Escalante', 'Escazú', 'Desamparados', 'Santa Ana', 'Alajuelita', 'Curridabat', 'Montes de Oca', 'Goicoechea', 'Tibás', 'Moravia', 'Mora', 'Ciudad Colón', 'Tarrazú', 'Pérez Zeledón', 'Coronado'],
  Heredia: ['Heredia, cantón central', 'Barva', 'Belén', 'Santo Domingo', 'San Rafael', 'San Rafael de Heredia', 'Flores', 'San Joaquín de Flores', 'Santa Bárbara', 'San Pablo'],
  Alajuela: ['Alajuela, cantón central', 'Grecia', 'Poás', 'Atenas', 'San Ramón', 'San Carlos', 'Ciudad Quesada', 'Upala'],
  Cartago: ['Cartago, cantón central', 'Tres Ríos', 'La Unión', 'Alvarado'],
  Guanacaste: ['Liberia', 'Santa Cruz', 'Tilarán'],
  Puntarenas: ['Puntarenas, cantón central', 'Cóbano', 'Uvita', 'Uvita y Osa', 'Uvita y Dominical', 'Corredores', 'Coto Brus', 'San Vito', 'Parrita', 'Quepos'],
  Limón: ['Limón, cantón central', 'Pococí', 'Siquirres', 'Talamanca', 'Puerto Viejo'],
};
const SAME = { Zapote: 'San José, cantón central', 'Sabana Sur': 'San José, cantón central', 'Barrio Escalante': 'San José, cantón central', 'Ciudad Colón': 'Mora', 'San Rafael de Heredia': 'San Rafael', 'San Joaquín de Flores': 'Flores', 'Tres Ríos': 'La Unión', 'Ciudad Quesada': 'San Carlos', Cóbano: 'Puntarenas, cantón central', Uvita: 'Osa', 'Uvita y Osa': 'Osa', 'Uvita y Dominical': 'Osa', 'San Vito': 'Coto Brus', 'Puerto Viejo': 'Talamanca' };
const PROVINCE_OF = new Map(Object.entries(CANTONS).flatMap(([province, names]) => names.map((name) => [name, province])));
const OUTSIDE_GAM = ['Guanacaste', 'Puntarenas', 'Limón'];
/** Where a price is from: { canton, province }, each only when the zone says it. Somebody with offices in several cantons is of none. */
export function placeOf(zone) {
  if (OUTSIDE_GAM.includes(zone)) return { province: zone };
  if (PROVINCE_OF.has(zone)) return { canton: SAME[zone] ?? zone, province: PROVINCE_OF.get(zone) };
  const parts = zone.split(' y ').map((x) => PROVINCE_OF.get(x) ?? null);
  return parts.length > 1 && parts[0] && parts.every((x) => x === parts[0]) ? { province: parts[0] } : {};
}
/** What a source has in common with others that would lean the price: { editor, canton, province }. */
function leansOf(list) {
  const same = (values) => (new Set(values).size === 1 ? values[0] : undefined);
  const places = list.map((o) => placeOf(o.zone));
  const province = same(places.map((x) => x.province));
  return { editor: same(list.map((o) => (['guia', 'prensa'].includes(o.sourceType) ? siteOf(o.url) : undefined))), canton: same(places.map((x) => x.canton)), province: OUTSIDE_GAM.includes(province) ? province : undefined };
}
const LEANS = ['editor', 'canton', 'province'];
/** The entries that count for the typical price: [{ value, group, editor, canton, province }], and the first thing that was above half (rule 4). */
export function balanced(entries) {
  let counted = entries; let over = null;
  for (;;) {
    const parts = LEANS.flatMap((kind) => [...Map.groupBy(counted.filter((x) => x[kind]), (x) => x[kind]).values()].map((list) => ({ kind, list })));
    const biggest = parts.sort((a, b) => b.list.length - a.list.length)[0];
    if (!biggest || biggest.list.length * 2 <= counted.length) return { counted, over };
    over ??= biggest.kind;
    const rest = counted.filter((x) => !biggest.list.includes(x));
    counted = [...rest, ...spread([...biggest.list].sort((a, b) => a.value - b.value || (a.group < b.group ? -1 : 1)), rest.length)];
  }
}

/** One job from its valid market observations, or null when it cannot be published. */
export function buildJob(job, observations) {
  const mine = observations.filter((o) => o.job === job.id && o.service === job.service && o.sourceType !== 'oficial' && o.currency === job.currency && o.unit === job.unit);
  const groups = new Map();
  for (const o of mine) groups.set(o.group, [...(groups.get(o.group) ?? []), o]);
  if (groups.size < 2) return null;
  const entries = [...groups].map(([group, list]) => ({ group, value: median(list.map(observationValue)), ...leansOf(list) }));
  const { counted, over } = balanced(entries);
  // Everything from one area: its name as the sources say it, or the canton or province they share.
  const shared = (key) => (new Set(entries.map((x) => x[key])).size === 1 ? entries[0][key] : undefined);
  const zones = new Set(mine.map((o) => o.zone));
  const area = (zones.size === 1 && !zones.has('Costa Rica') ? [...zones][0] : shared('canton') ?? shared('province'))?.replace(/, cantón central$/, '');
  const sources = [...groups.values()].flat()
    .sort((a, b) => observationValue(a) - observationValue(b))
    .map((o) => ({ name: o.sourceName, url: o.url, type: o.sourceType, low: o.low, ...(o.high != null && o.high !== o.low ? { high: o.high } : {}), ...(o.from ? { from: true } : {}), tax: o.tax, zone: o.zone, published: o.published ?? null, readOn: o.readOn }));
  const base = { id: job.id, es: job.es, en: job.en, unit: job.unit, currency: job.currency, count: groups.size, ...(area ? { area } : {}), sources };
  if (counted.length < MIN_SAMPLE) return { ...base, level: 'reference', ...(groups.size >= MIN_SAMPLE ? { why: over === 'editor' ? 'one_editor' : 'one_area' } : {}) };
  if (area) return { ...base, level: 'reference', why: 'one_area' };
  const r = (q) => roundPrice(quantile(counted.map((x) => x.value), q), job.currency);
  return { ...base, count: counted.length, ...(counted.length < groups.size ? { total: groups.size } : {}), level: 'range', low: r(0.25), typical: r(0.5), high: r(0.75) };
}

/** The published data: only services with at least one job; the best supported jobs first. An observation marked `retired` stays in the private file and
 *  is not published; an official figure is not published once its `validTo` has passed. */
export function buildGuides({ jobs, observations, official = [], today }) {
  const rejected = []; const valid = [];
  for (const o of observations) { if (o.retired) continue; const errs = checkGuideObservation(o, today); if (errs.length) rejected.push({ id: o.id, errs }); else valid.push(o); }
  const inForce = [];
  for (const o of official) { const errs = checkOfficial(o); if (errs.length) rejected.push({ id: `oficial ${o.service} ${o.es}`, errs }); else if (!(o.validTo < today)) inForce.push(o); }
  const services = [...new Set(jobs.map((j) => j.service))];
  const guides = services.map((service) => {
    const built = jobs.filter((j) => j.service === service).map((j) => buildJob(j, valid)).filter(Boolean);
    built.sort((a, b) => (a.level === b.level ? 0 : a.level === 'range' ? -1 : 1));
    return { service, jobs: built, official: inForce.filter((x) => x.service === service).map(({ service: _s, ...x }) => x) };
  }).filter((g) => g.jobs.length);
  return { rejected, data: { updated: valid.map((o) => o.readOn).sort().at(-1) ?? today, guides } };
}

/** What screens that only link to a guide need: { service: [jobs with a range] }. A job with fewer than 5 sources is not in it. */
export function lightList({ guides }) {
  return Object.fromEntries(guides.map((g) => [g.service, g.jobs.filter((j) => j.level === 'range' && !officialMinimumOver(inForceOn(g.official ?? []), j, j.low)).map(({ es, en, unit, currency, typical, count }) => ({ es, en, unit, currency, typical, count }))]));
}

/** What the assistant says (src/lib/price-guides/summary.json): every range with its typical price and how many sources it has, and when the
 *  guide was last read. An official minimum is not what the market charges, so it is not here: the guide shows it apart, with its source. */
export const summarize = (data) => Object.fromEntries(data.guides.map((g) => {
  const ranges = g.jobs.filter((j) => j.level === 'range').map(({ es, en, unit, currency, low, typical, high, count }) => ({ es, en, unit, currency, low, typical, high, count }));
  // No typical price (too few sources, or most of them from one author or area): one estimate, from the lowest to the highest published price with VAT, never an average.
  const others = g.jobs.filter((j) => j.level === 'reference').map(({ id, es, en, unit, currency, count, area, why, sources }) => ({ id, es, en, unit, currency, count, ...(area ? { area } : {}), ...(why ? { why } : {}),
    low: roundPrice(Math.min(...sources.map((x) => withTax(x.low, x.tax))), currency), high: roundPrice(Math.max(...sources.map((x) => withTax(x.high ?? x.low, x.tax))), currency) }));
  return [g.service, { updated: g.jobs.flatMap((j) => j.sources.map((s) => s.readOn)).sort().at(-1), ranges, others }];
}));

/** What the assistant needs of the official figures (src/lib/price-guides/officials.json), of any date: the jobs that one of them may take the place of, and those figures, whole. The others are not carried. */
export function officialList(data) {
  const summary = summarize(data);
  return Object.fromEntries(data.guides.filter((g) => g.official?.length).flatMap((g) => {
    const jobs = g.jobs.map((j) => ({ id: j.id, es: j.es, unit: j.unit, currency: j.currency, low: j.level === 'range' ? j.low : summary[g.service].others.find((o) => o.id === j.id).low }))
      .filter((j) => g.official.some((o) => officialMinimumOver([o], j, j.low)));
    const official = g.official.filter((o) => jobs.some((j) => officialMinimumOver([o], j, 0)));
    return jobs.length ? [[g.service, { official, jobs }]] : [];
  }));
}

/** How a source is named in condiciones.json: its domain without www; on Google Sites, one domain for everybody, also the page. */
export function sourceKey(url) {
  const { hostname, pathname } = new URL(url); const host = hostname.replace(/^www\./, '');
  return host === 'sites.google.com' ? `${host}/${pathname.split('/').slice(1, 3).join('/')}` : host;
}
/** The sources still without a review of their terms on 2026-12-28. Never add one: a new source is read before it is published. */
export const PENDING_LIMIT = Object.freeze(['agendapro.com', 'hulihealth.com']);
/** What is wrong between the published sources (official figures too) and the record of the terms that were read. Empty when all is well. */
export function checkTerms({ guides }, { reviewed, pending, excluded }) {
  const urls = guides.flatMap((g) => [...g.jobs.flatMap((j) => j.sources), ...(g.official ?? [])]).map((s) => s.url);
  const keys = [...new Set(urls.map(sourceKey))].sort(); const errs = [];
  for (const k of keys) {
    if (Object.keys(excluded).some((x) => k === x || k.endsWith(`.${x}`))) errs.push(`${k}: excluida por sus condiciones`);
    else if (!reviewed[k] && !pending.includes(k)) errs.push(`${k}: sin revisar sus condiciones`);
  }
  for (const [k, r] of Object.entries(reviewed)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.readOn ?? '') || !(r.result === 'sin-pagina' || (r.result === 'no-lo-prohiben' && /^https:/.test(r.terms ?? '')))) errs.push(`${k}: revisión incompleta`);
  }
  for (const k of pending) {
    if (!PENDING_LIMIT.includes(k)) errs.push(`${k}: la lista de pendientes no puede crecer`);
    if (reviewed[k] || !keys.includes(k)) errs.push(`${k}: ya no está pendiente`);
  }
  return errs;
}
