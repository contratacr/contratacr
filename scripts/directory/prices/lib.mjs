// Shared helpers of the daily price feed (2026-12-12). No database access here.
// Rules (owner Isaac, lawyer-approved): only public product pages / the JSON the store's own site loads, 08:00–17:00
// Costa Rica time, one store at a time, polite pace, stop a store at the first block or CAPTCHA (never bypass it),
// never log in and never use guest/session tokens.

export const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ContrataCR-precios/1.0 (+https://contratacr.com)';
export const DEFAULT_GAP_MS = 3500;

/** Hour (0–23) and minute in Costa Rica (UTC-6, no DST). */
export function crClock(now = new Date()) {
  const t = new Date(now.getTime() - 6 * 3600 * 1000);
  return { hour: t.getUTCHours(), minute: t.getUTCMinutes(), date: t.toISOString().slice(0, 10) };
}

/** true between 08:00 and 16:59 CR time (a run must be finished by 17:00). */
export function insideCollectionWindow(now = new Date()) {
  const { hour } = crClock(now);
  return hour >= 8 && hour < 17;
}

export class BlockedError extends Error {
  constructor(store, reason) { super(`${store}: bloqueado (${reason}); se detiene esta tienda`); this.store = store; this.reason = reason; }
}
export class WindowClosedError extends Error {
  constructor() { super('Fuera del horario 08:00–17:00 (hora de Costa Rica): se detiene la recolección'); }
}

// Normal store pages embed captcha *configuration* (Magento login captcha, Megasuper's captcha-container), so the bare
// word «captcha» is NOT a block. A block is: a blocking status, a challenge page title, a challenge script, or a short
// page (no catalogue) that asks for a human check. JSON bodies are never pattern-matched.
const TITLE_BLOCK = /<title[^>]*>[^<]*(just a moment|attention required|access denied|acceso denegado|are you a robot|captcha|verif(y|ica)[^<]*human|security check|blocked)[^<]*<\/title>/i;
const CHALLENGE = /cf-chl-|challenge-platform\/h\/|_cf_chl_opt|px-captcha|perimeterx|distil_r_captcha|hcaptcha\.com\/1\/api|datadome/i;
const SHORT_PAGE_HUMAN = /(complete|solve|resuelva|complete el|resolver el)\s+(the\s+|el\s+)?captcha|captcha (required|requerido)|rate.?limit|are you (a )?human|confirm you are human|verifica que eres humano|unusual traffic/i;

/** Detects a block page or status. Returns a reason string or null. */
export function detectBlock(status, text = '') {
  if (status === 401 || status === 403 || status === 429 || status === 503) return `HTTP ${status}`;
  const body = String(text);
  const t = body.trimStart();
  if (t.startsWith('{') || t.startsWith('[')) return null;
  if (TITLE_BLOCK.test(body.slice(0, 20000))) return 'página de verificación (título)';
  if (CHALLENGE.test(body.slice(0, 50000)) && body.length < 200000) return 'página de verificación (script de desafío)';
  if (body.length < 30000 && SHORT_PAGE_HUMAN.test(body)) return 'página de verificación';
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Polite sequential HTTP client for ONE store: waits gapMs between requests, checks the window before every request,
 * throws BlockedError on any block (the caller stops that store). No cookies, no auth headers, ever.
 */
export function politeClient(store, { gapMs = DEFAULT_GAP_MS, fetchImpl = globalThis.fetch, now = () => new Date(), sleepImpl = sleep, ignoreWindow = false } = {}) {
  let last = 0; let requests = 0;
  async function request(url, { method = 'GET', body, accept = 'application/json', contentType } = {}) {
    if (!ignoreWindow && !insideCollectionWindow(now())) throw new WindowClosedError();
    const wait = last + gapMs - Date.now();
    if (last && wait > 0) await sleepImpl(wait);
    last = Date.now(); requests++;
    const headers = { 'user-agent': USER_AGENT, accept, 'accept-language': 'es-CR,es;q=0.9' };
    if (contentType) headers['content-type'] = contentType;
    const r = await fetchImpl(url, { method, headers, body, redirect: 'follow' });
    const text = await r.text();
    const why = detectBlock(r.status, text);
    if (why) throw new BlockedError(store, why);
    return { status: r.status, ok: r.ok, text, json() { try { return JSON.parse(text); } catch { return null; } } };
  }
  return { request, get requests() { return requests; } };
}

/** GTIN check digit (same rule as public.price_gtin_ok). */
export function gtinOk(g) {
  if (typeof g !== 'string' || !/^([0-9]{8}|[0-9]{12,14})$/.test(g)) return false;
  const p = g.padStart(14, '0');
  let s = 0; for (let i = 0; i < 13; i++) s += Number(p[i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (s % 10)) % 10 === Number(p[13]);
}

/** Store-internal weighed/variable-measure codes (EAN-13 prefix 20–29, in CR mostly 26xxxx): never a real GTIN. */
export function isWeighedCode(g) {
  if (typeof g !== 'string') return false;
  const d = g.replace(/^0+(?=\d{13}$)/, '');
  return /^2[0-9]\d{11}$/.test(d);
}

/** A code that may go into price_items.gtin: valid check digit and not an in-store weighed code. */
export function publicGtin(g) {
  if (g == null) return null;
  const s = String(g).trim();
  return gtinOk(s) && !isWeighedCode(s) ? s : null;
}

/** "1.234,50" | "1,234.50" | "₡1 234" | 1234.5 → number (2 decimals) or null. */
export function parseCrc(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
  if (typeof v !== 'string') return null;
  let s = v.replace(/[₡\s]|CRC|&nbsp;/gi, '');
  if (!s) return null;
  if (/,\d{2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/** Size from a product name: "Leche 1 L", "Arroz 1.8 kg", "Atún 3 x 140 g", "Papel 12 rollos". → {unit, qty} or null. */
export function parseSize(name) {
  const s = String(name || '').toLowerCase().replace(/,/g, '.');
  const pack = s.match(/(\d+)\s*(?:x|u\.?\s*x|pack de|unidades de)\s*(\d+(?:\.\d+)?)\s*(kg|g|gr|ml|l|lt|litros?|oz)\b/);
  const one = s.match(/(\d+(?:\.\d+)?)\s*(kg|g|gr|grs|ml|l|lt|lts|litros?|cc)\b/);
  const conv = (q, u) => {
    if (u === 'kg') return { unit: 'kg', qty: q };
    if (u === 'g' || u === 'gr' || u === 'grs') return { unit: 'kg', qty: q / 1000 };
    if (u === 'ml' || u === 'cc') return { unit: 'l', qty: q / 1000 };
    if (u === 'oz') return null;
    return { unit: 'l', qty: q };
  };
  if (pack) { const c = conv(Number(pack[2]), pack[3]); if (c) return { unit: c.unit, qty: Math.round(c.qty * Number(pack[1]) * 10000) / 10000 }; }
  if (one) { const c = conv(Number(one[1]), one[2]); if (c && c.qty > 0) return { unit: c.unit, qty: Math.round(c.qty * 10000) / 10000 }; }
  const units = s.match(/(\d+)\s*(?:rollos|unidades|uds|und|un|tabletas|tab|capsulas|cápsulas|sobres|pañales)\b/);
  if (units) return { unit: 'unit', qty: Number(units[1]) };
  return null;
}

/** URL-safe slug, ≤80 chars, matching the price_items slug check. */
export function slugify(s, max = 80) {
  const base = String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return base.slice(0, max).replace(/-+$/g, '') || 'x';
}

/**
 * Normalized offer every collector returns (one per product found):
 * {store, gtin|null, storeSku|null, name, brand|null, price, regularPrice|null, ivaIncluded:boolean|null, unit, qty,
 *  url (https), observedAt ISO, branch|null, method}
 */
export function makeOffer(o) {
  const price = parseCrc(o.price);
  if (!price) return null;
  const regular = parseCrc(o.regularPrice);
  const size = o.unit && o.qty ? { unit: o.unit, qty: o.qty } : parseSize(o.name);
  return {
    store: o.store,
    gtin: publicGtin(o.gtin),
    storeSku: o.storeSku != null ? String(o.storeSku).slice(0, 80) : null,
    name: String(o.name || '').replace(/\s+/g, ' ').trim().slice(0, 160),
    brand: o.brand ? String(o.brand).trim().slice(0, 80) : null,
    price,
    regularPrice: regular && regular > price ? regular : null,
    ivaIncluded: typeof o.ivaIncluded === 'boolean' ? o.ivaIncluded : null,
    unit: size?.unit ?? null,
    qty: size?.qty ?? null,
    url: typeof o.url === 'string' && /^https:\/\//.test(o.url) ? o.url.slice(0, 1000) : null,
    observedAt: o.observedAt || new Date().toISOString(),
    branch: o.branch ?? null,
    method: o.method,
    weighed: Boolean(o.weighed || isWeighedCode(String(o.gtin ?? ''))),
  };
}
