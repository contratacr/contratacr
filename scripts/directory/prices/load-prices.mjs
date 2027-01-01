#!/usr/bin/env node
// Loads a collection run (collect-prices.mjs) into the TEST database: only the CURRENT price per item × store is kept
// (public.price_offers_current, migration 761, through price_feed_load). The full day (every offer, branch prices,
// names as listed) goes to a compressed daily history file OUTSIDE the database: a local archive folder by default
// (~/contratacr-archivo/precios/AAAA/AAAA-MM-DD-<hora>.jsonl.gz), or Cloudflare R2 with --r2 <bucket> (wrangler).
// Size guard: before loading it reads public.ccr_db_size_mb(); warns at 80 % and ABORTS at 90 % of the limit (test:
// Free plan, 500 MB; --limit-mb to change). Without the function (migration not applied) --apply refuses to load.
// Dry run by default (reads the size, prints what would change and the estimated growth); --apply writes.
// Never production: refuses a Supabase URL of the production project.
// Usage: node scripts/directory/prices/load-prices.mjs <run.json> [--basket <file>] [--env <.env file>] [--apply]
//        [--archive <dir>] [--r2 <bucket>] [--limit-mb 500] [--catalog]
// --catalog also adds the catalogue rows (price_catalog) of new items, which makes them appear in /precios search and
// category lists. Leave it off until the comparator reads price_offers_current (otherwise ~300 products show no price).
// price_feed_load only adds the catalogue row of an item it creates, so --catalog also fills the missing rows of the
// run's items that already exist (loaded earlier without --catalog): brand and category from the basket, source store_web.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
export const PROD_REF = 'kskueodxaksxvjrysouw';
export const LIMIT_MB_TEST = 500;
// Measured on a local Postgres 15 with migration 761: about 0.43 MB for 268 items + 791 offers (rows and indexes).
export const BYTES_PER_NEW_ITEM = 1400; // price_items + price_catalog rows and their indexes
export const BYTES_PER_OFFER = 420; // price_offers_current row + PK + store index

/** ok | warn | abort for a size in MB against the limit. */
export function sizeVerdict(sizeMb, limitMb = LIMIT_MB_TEST) {
  if (typeof sizeMb !== 'number' || !Number.isFinite(sizeMb)) return { level: 'unknown', pct: null };
  const pct = Math.round((sizeMb / limitMb) * 1000) / 10;
  return { level: pct >= 90 ? 'abort' : pct >= 80 ? 'warn' : 'ok', pct };
}

/** Builds one price_feed_load payload per store from a run and the basket. Offers without a basket item are dropped. */
export function buildPayloads(run, basket) {
  const bySlug = new Map(basket.map((b) => [b.slug, b]));
  const per = new Map();
  for (const o of run.offers || []) {
    const b = bySlug.get(o.itemSlug);
    if (!b || !o.url || !(o.price > 0)) continue;
    if (b.kind === 'medicine' && b.otc !== true) continue; // only the curated over-the-counter list
    if (!per.has(o.store)) per.set(o.store, { storeId: o.store, observedAt: o.observedAt, items: new Map(), offers: new Map() });
    const p = per.get(o.store);
    if (o.observedAt > p.observedAt) p.observedAt = o.observedAt;
    p.items.set(b.slug, { slug: b.slug, kind: b.kind, name: b.name, gtin: b.gtin ?? undefined, brand: b.brand ?? undefined, category: b.category,
      presentation: b.presentation ?? undefined, unitBase: b.unitBase, unitQty: b.unitQty, groupSlug: b.groupSlug ?? undefined, otc: b.otc === true ? true : undefined });
    p.offers.set(b.slug, { itemSlug: b.slug, gtin: b.gtin ?? undefined, price: o.price, regularPrice: o.regularPrice ?? undefined, ivaIncluded: o.ivaIncluded ?? undefined,
      storeSku: o.storeSku ?? undefined, sourceUrl: o.url });
  }
  return [...per.values()].map((p) => ({ storeId: p.storeId, observedAt: p.observedAt, items: [...p.items.values()], offers: [...p.offers.values()] }));
}

/** Estimated database growth in MB when the payloads are loaded on a database that already has `existingItems`. */
export function estimateMb(payloads, existingItemSlugs = new Set(), existingOfferKeys = new Set()) {
  const newItems = new Set(); let newOffers = 0;
  for (const p of payloads) {
    for (const i of p.items) if (!existingItemSlugs.has(i.slug)) newItems.add(i.slug);
    for (const o of p.offers) if (!existingOfferKeys.has(`${p.storeId}:${o.itemSlug}`)) newOffers++;
  }
  return { newItems: newItems.size, newOffers, mb: Math.round(((newItems.size * BYTES_PER_NEW_ITEM + newOffers * BYTES_PER_OFFER) / 1048576) * 100) / 100 };
}

/** Compressed JSONL of the whole run (history). */
export function historyBuffer(run) {
  const lines = (run.offers || []).map((o) => JSON.stringify({ d: run.crDate, ...o }));
  return gzipSync(Buffer.from(lines.join('\n') + '\n'));
}

export function readEnvFile(text) {
  return Object.fromEntries(String(text).split('\n').filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => {
    const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^"|"$/g, '')];
  }));
}

export function supabaseFrom(env, fetchImpl = globalThis.fetch) {
  const url = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL; const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');
  if (url.includes(PROD_REF)) throw new Error('Producción NUNCA: este cargador solo escribe en test');
  const h = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' };
  return {
    async rpc(fn, args = {}) {
      const r = await fetchImpl(`${url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: h, body: JSON.stringify(args) });
      const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* text */ }
      return { status: r.status, ok: r.ok, data: j, text: t };
    },
    async select(path) {
      const r = await fetchImpl(`${url}/rest/v1/${path}`, { headers: h });
      return r.ok ? r.json() : [];
    },
    async insert(table, rows) {
      const r = await fetchImpl(`${url}/rest/v1/${table}`, { method: 'POST', headers: { ...h, prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify(rows) });
      return { ok: r.ok, status: r.status, text: r.ok ? '' : await r.text() };
    },
  };
}

export async function loadRun(run, basket, { db, apply = false, withCatalog = false, limitMb = LIMIT_MB_TEST, log = console.log } = {}) {
  const payloads = buildPayloads(run, basket);
  const size = await db.rpc('ccr_db_size_mb');
  const sizeMb = size.ok ? Number(size.data) : null;
  const verdict = sizeVerdict(sizeMb, limitMb);
  const items = await db.select('price_items?select=slug');
  const offers = await db.select('price_offers_current?select=store_id,price_items(slug)');
  const est = estimateMb(payloads, new Set(items.map((i) => i.slug)), new Set(offers.map((o) => `${o.store_id}:${o.price_items?.slug}`)));
  const report = { apply, sizeMb, limitMb, ...verdict, estimate: est, stores: payloads.map((p) => ({ store: p.storeId, items: p.items.length, offers: p.offers.length })), results: [] };
  if (verdict.level === 'warn') log(`AVISO: la base está al ${verdict.pct} % de ${limitMb} MB`);
  if (verdict.level === 'abort') { report.aborted = `la base está al ${verdict.pct} % (≥ 90 %): no se carga`; return report; }
  if (sizeMb !== null && (sizeMb + est.mb) / limitMb >= 0.9) { report.aborted = 'la carga dejaría la base en ≥ 90 %: no se carga'; return report; }
  if (!apply) { if (withCatalog) report.catalog = await backfillCatalog(payloads, basket, { db }); return report; }
  if (verdict.level === 'unknown') { report.aborted = 'no se pudo leer el tamaño (¿falta ccr_db_size_mb, migración 761?): no se carga'; return report; }
  // Through the door of the data one call takes 100 items and 100 offers (docs/infra/puerta-de-datos.md, «precios»).
  const tanda = db.tanda ?? 500;
  for (const p of payloads) {
    for (let i = 0; i < Math.max(p.items.length, p.offers.length); i += tanda) {
      const part = { storeId: p.storeId, observedAt: p.observedAt, withCatalog, items: p.items.slice(i, i + tanda), offers: p.offers.slice(i, i + tanda) };
      const r = await db.rpc('price_feed_load', { p_input: part });
      report.results.push(r.ok ? r.data : { storeId: p.storeId, error: r.text.slice(0, 300) });
    }
  }
  if (withCatalog) report.catalog = await backfillCatalog(payloads, basket, { db, apply });
  return report;
}

/** public.dir_normalize in JS: lower case, accents off, anything else than a-z0-9 → one space. */
const ACCENTS = 'áàäãéèëêíìïîóòöôõúùüûñçâ', PLAIN = 'aaaaeeeeiiiiooooouuuunca';
export function dirNormalize(v) {
  return [...String(v ?? '').toLowerCase()].map((ch) => { const i = ACCENTS.indexOf(ch); return i >= 0 ? PLAIN[i] : ch; }).join('').replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Catalogue rows (price_catalog) of the run's items that exist without one. Returns {missing, inserted, error?}. */
export async function backfillCatalog(payloads, basket, { db, apply = false } = {}) {
  const bySlug = new Map(basket.map((b) => [b.slug, b])), byGtin = new Map(basket.filter((b) => b.gtin).map((b) => [b.gtin, b]));
  const slugs = [...new Set(payloads.flatMap((p) => p.items.map((i) => i.slug)))];
  const gtins = [...new Set(payloads.flatMap((p) => p.items.map((i) => i.gtin).filter(Boolean)))];
  const found = new Map();
  for (let i = 0; i < Math.max(slugs.length, gtins.length); i += 100) {
    const s = slugs.slice(i, i + 100).map(encodeURIComponent).join(','), g = gtins.slice(i, i + 100).join(',');
    const or = [s && `slug.in.(${s})`, g && `gtin.in.(${g})`].filter(Boolean).join(',');
    for (const it of await db.select(`price_items?select=id,slug,gtin,name,presentation,price_catalog(item_id)&or=(${or})`)) found.set(it.id, it);
  }
  const rows = [];
  for (const it of found.values()) {
    if (it.price_catalog) continue;
    const b = bySlug.get(it.slug) ?? byGtin.get(it.gtin);
    if (!b || !/^[a-z][a-z0-9_]{1,39}$/.test(b.category ?? '')) continue;
    const norm = dirNormalize([it.name, it.presentation, b.brand].filter(Boolean).join(' ')).slice(0, 2000);
    if (norm.length < 2) continue;
    rows.push({ item_id: it.id, brand: b.brand ? String(b.brand).trim().slice(0, 80) : null, category: b.category, aliases: [], search_norm: norm, source_id: 'store_web' });
  }
  const out = { missing: rows.length, inserted: 0 };
  if (!apply) return out;
  for (let i = 0; i < rows.length; i += 200) {
    const r = await db.insert('price_catalog', rows.slice(i, i + 200));
    if (!r.ok) { out.error = `${r.status} ${r.text.slice(0, 300)}`; break; }
    out.inserted += rows.slice(i, i + 200).length;
  }
  return out;
}

export async function writeHistory(run, { archiveDir = join(homedir(), 'contratacr-archivo', 'precios'), r2Bucket = null } = {}) {
  const buf = historyBuffer(run);
  const stamp = new Date(run.startedAt || Date.now()).toISOString().slice(11, 19).replace(/:/g, '');
  const name = `${run.crDate}-${stamp}.jsonl.gz`;
  const dir = join(archiveDir, run.crDate.slice(0, 4));
  await mkdir(dir, { recursive: true });
  const file = join(dir, name);
  await writeFile(file, buf);
  if (r2Bucket) {
    execFileSync('npx', ['wrangler', 'r2', 'object', 'put', `${r2Bucket}/precios/${run.crDate.slice(0, 4)}/${name}`, '--file', file, '--remote',
      '--content-type', 'application/gzip'], { stdio: 'inherit' });
  }
  return { file, bytes: buf.length, r2: r2Bucket ? `${r2Bucket}/precios/${run.crDate.slice(0, 4)}/${name}` : null };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
  const runFile = args.find((a) => a.endsWith('.json') && !a.startsWith('--') && a !== opt('--basket'));
  if (!runFile) throw new Error('Uso: load-prices.mjs <run.json> [--apply]');
  const run = JSON.parse(await readFile(runFile, 'utf8'));
  const basket = JSON.parse(await readFile(opt('--basket') ?? join(HERE, 'basket.json'), 'utf8')).items;
  const env = opt('--env') ? readEnvFile(await readFile(opt('--env'), 'utf8')) : process.env;
  const apply = args.includes('--apply');
  // With DATA_DOOR_URL, what writes the prices goes to the site, which asks whoever keeps them.
  const door = env.DATA_DOOR_URL ? (await import('../../datos/puerta-guiones.mjs')).fetchConPuerta(env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL, env) : undefined;
  const db = supabaseFrom(env, door); if (door) db.tanda = 100;
  const report = await loadRun(run, basket, { db, apply, withCatalog: args.includes('--catalog'), limitMb: Number(opt('--limit-mb') ?? LIMIT_MB_TEST) });
  if (apply && !report.aborted) report.history = await writeHistory(run, { archiveDir: opt('--archive') ?? undefined, r2Bucket: opt('--r2') });
  console.log(JSON.stringify(report, null, 1));
  if (report.aborted) process.exitCode = 3;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
