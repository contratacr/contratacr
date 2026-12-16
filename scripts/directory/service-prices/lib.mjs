// Guías de precios de servicios (2026-12-16): shared helpers. No database access here.
// Observations are the unit of evidence. Two kinds never mix:
//   - market   : what clients and pros actually price (own data, later public price lists/classifieds). Feeds median/IQR.
//   - official_floor / official_tariff : legal floors (MTSS minimum wages) or regulated tariffs. Shown only as
//     «Referencia oficial», NEVER folded into the market median, so a minimum wage is never presented as a typical price.
// HTTP politeness (08:00–17:00 CR, one request at a time, stop on any block) is reused from ../prices/lib.mjs.

export { crClock, insideCollectionWindow, politeClient, BlockedError, WindowClosedError } from '../prices/lib.mjs';

export const KINDS = ['market', 'official_floor', 'official_tariff'];
export const UNITS = ['por_hora', 'por_dia', 'por_mes', 'por_visita', 'por_proyecto', 'por_m2', 'pct_obra', 'por_consulta'];
/** Minimum distinct contributors (pros or clients) before a market range is published. */
export const MIN_SAMPLE = 5;

/** The 15 guide services of the MVP (category ids of the catalogue). */
export const GUIDE_SERVICES = [
  'electricidad', 'plomeria', 'limpieza', 'pintura', 'mecanica', 'jardineria', 'aire_acondicionado', 'construccion',
  'remodelacion', 'cerrajeria', 'mudanzas', 'legal', 'contabilidad', 'fisioterapia', 'reparacion_computadoras',
];

/** Median of a numeric array (null when empty). */
export function median(xs) {
  const a = xs.filter((x) => Number.isFinite(x)).sort((p, q) => p - q);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/** Linear-interpolated quantile (same rule as Postgres percentile_cont). */
export function quantile(xs, q) {
  const a = xs.filter((x) => Number.isFinite(x)).sort((p, r) => p - r);
  if (!a.length) return null;
  const pos = (a.length - 1) * q; const lo = Math.floor(pos); const hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

/** Summary of one (service, unit) market group: p25 / median / p75 and whether it may be published. */
export function summarize(values, distinctContributors = values.length) {
  return {
    n: values.length,
    contributors: distinctContributors,
    p25: quantile(values, 0.25), median: median(values), p75: quantile(values, 0.75),
    publishable: distinctContributors >= MIN_SAMPLE,
  };
}

/** Validates an observation; returns a list of problems (empty = ok). */
export function checkObservation(o) {
  const errs = [];
  if (!o.source) errs.push('source');
  if (!o.service) errs.push('service');
  if (!KINDS.includes(o.kind)) errs.push(`kind ${o.kind}`);
  if (!UNITS.includes(o.unit)) errs.push(`unit ${o.unit}`);
  if (!(Number.isFinite(o.low) && o.low > 0)) errs.push('low');
  if (o.high != null && !(Number.isFinite(o.high) && o.high >= o.low)) errs.push('high');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.observed_on ?? '')) errs.push('observed_on');
  if (!(o.confidence >= 0 && o.confidence <= 1)) errs.push('confidence');
  if (o.kind !== 'market' && !o.evidence_url) errs.push('evidence_url');
  return errs;
}

/** «¢13.991,86» → 13991.86 (CR format: dot thousands, comma decimals). Also accepts a stray comma as thousands. */
export function parseColones(s) {
  const m = String(s).match(/¢\s*([0-9][0-9.,]*)/);
  if (!m) return null;
  let t = m[1].replace(/[.,]$/, '');
  const dec = t.match(/,(\d{1,2})$/);
  const intPart = dec ? t.slice(0, -dec[0].length) : t;
  const n = Number(intPart.replace(/[.,]/g, '') + (dec ? `.${dec[1]}` : ''));
  return Number.isFinite(n) ? n : null;
}

import { detectBlock, insideCollectionWindow as inWindow, BlockedError as Blocked, WindowClosedError as Closed, USER_AGENT } from '../prices/lib.mjs';

/**
 * Same rules as prices/politeClient (window check before every request, gap between requests, stop on any block, no
 * cookies or auth) but keeps the raw bytes, for PDFs. A PDF answer is never pattern-matched; an HTML answer where a PDF
 * was expected goes through detectBlock.
 */
export function politeBinaryClient(source, { gapMs = 4000, fetchImpl = globalThis.fetch, now = () => new Date(), sleepImpl = (ms) => new Promise((r) => setTimeout(r, ms)), ignoreWindow = false } = {}) {
  let last = 0; let requests = 0;
  async function request(url, { accept = '*/*', headers: extra = {} } = {}) {
    if (!ignoreWindow && !inWindow(now())) throw new Closed();
    const wait = last + gapMs - Date.now();
    if (last && wait > 0) await sleepImpl(wait);
    last = Date.now(); requests++;
    const r = await fetchImpl(url, { headers: { 'user-agent': USER_AGENT, accept, 'accept-language': 'es-CR,es;q=0.9', ...extra }, redirect: 'follow' });
    const bytes = new Uint8Array(await r.arrayBuffer());
    const type = r.headers?.get?.('content-type') ?? '';
    const isPdf = type.includes('pdf') || (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46);
    const text = isPdf ? '' : new TextDecoder().decode(bytes);
    const why = r.status === 404 ? null : detectBlock(r.status, text);
    if (why) throw new Blocked(source, why);
    return { status: r.status, ok: r.ok, bytes, text, isPdf, json() { try { return JSON.parse(text); } catch { return null; } } };
  }
  return { request, get requests() { return requests; } };
}
