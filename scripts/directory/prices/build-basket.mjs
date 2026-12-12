#!/usr/bin/env node
// Builds the product basket (scripts/directory/prices/basket.json) from:
// * pilot-seed.json: the 26 pilot products and their per-store matches (Sucre SKU, Fischel/La Bomba product slug,
//   Auto Mercado product number, PriceSmart product id). Identical products share one item; an «equivalent» (other
//   size, brand or club pack) becomes its own item in the same group (groupSlug), never compared as the same product.
// * a VTEX discovery file (discover-basket.mjs output): common products found by text search on Walmart, Más x Menos
//   and MaxiPalí, each with a public GTIN (weighed codes 2… are never a GTIN). Products sold by more of the three
//   stores come first, at most `perQuery` per search term, until `target` items.
// Medicine: only the curated over-the-counter list (OTC_RE) enters, marked otc:true; any other medicine is dropped.
// Usage: node scripts/directory/prices/build-basket.mjs <discovery.json> [--target 300] [--out basket.json]
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseSize, publicGtin, slugify } from './lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const OTC_RE = /acetaminof|paracetamol|ibuprofen|alcohol (de )?fricci|alcohol 70|sal de frutas|antiacido|antiácido/i;
const MEDICINE_QUERIES = new Set(['acetaminofen']);
const fmtSize = (unit, qty) => unit === 'unit' ? `${qty} u` : unit === 'kg' ? (qty < 1 ? `${Math.round(qty * 1000)} g` : `${qty} kg`) : (qty < 1 ? `${Math.round(qty * 1000)} ml` : `${qty} L`);
const category = (s) => { const c = slugify(s, 39).replace(/-/g, '_'); return /^[a-z]/.test(c) && c.length >= 2 ? c : 'otros'; };

export function itemFrom({ name, gtin = null, brand = null, cat, unit, qty, groupSlug, kind = 'grocery', otc, stores = {} }) {
  const size = unit && qty ? { unit, qty } : parseSize(name) ?? { unit: 'unit', qty: 1 };
  const base = slugify(name, 66);
  const slug = `${base}-${(gtin ?? slugify(Object.values(stores).map((s) => s.sku ?? s.pid ?? s.slug ?? '').join('-'))).slice(-8)}`.replace(/-+/g, '-').replace(/-$/, '');
  return { slug: slug.slice(0, 80).replace(/-$/, ''), name: name.slice(0, 160), brand, kind, otc: otc || undefined, category: category(cat), gtin: publicGtin(gtin),
    presentation: fmtSize(size.unit, size.qty), unitBase: size.unit, unitQty: size.qty, groupSlug, stores };
}

/** Pilot seed → items (identical + equivalents). */
export function seedItems(seed) {
  const items = [];
  for (const b of seed.basket) {
    const isMed = /acetaminof|ibuprofen/i.test(b.product);
    const group = `g-${slugify(b.product, 60)}`;
    const main = itemFrom({ name: b.product, gtin: b.gtin, cat: b.category, unit: b.unit, qty: b.weighed ? 1 : b.qty, groupSlug: group,
      kind: isMed ? 'medicine' : 'grocery', otc: isMed ? true : undefined });
    main.slug = slugify(`${b.product} ${b.presentation}`, 80);
    if (b.weighed) { main.presentation = 'precio por kg'; main.unitBase = 'kg'; main.unitQty = 1; }
    items.push(main);
    for (const m of seed.matches.filter((x) => x.basket_id === b.id)) {
      const ref = m.store === 'sucre' ? { sku: m.sku, q: m.q } : m.store === 'pricesmart' ? { pid: m.pid, q: m.q }
        : m.store === 'automercado' ? { sku: m.sku, q: m.q } : { slug: m.slug };
      if (m.match !== 'equivalent') { main.stores[m.store] = ref; continue; }
      const eqMed = OTC_RE.test(m.name) && /acetaminof|ibuprofen/i.test(m.name);
      const eq = itemFrom({ name: m.name, cat: b.category, unit: m.unit, qty: m.qty, groupSlug: group, kind: eqMed ? 'medicine' : 'grocery', otc: eqMed ? true : undefined, stores: { [m.store]: ref } });
      const vendorId = (x) => (x?.slug ?? '').split('-').pop(); // Fischel and La Bomba share product ids (same vendor)
      const twin = items.find((i) => i.groupSlug === group && (i.name.toLowerCase() === eq.name.toLowerCase()
        || (ref.slug && [i.stores.fischel, i.stores.labomba].some((s) => s && vendorId(s) === vendorId(ref)))));
      if (twin) twin.stores[m.store] = ref; else items.push(eq);
    }
  }
  return items;
}

/** VTEX discovery → candidate items ranked by how many of the three stores sell them. */
export function discoveryItems(discovery, { exclude = new Set(), perQuery = 6 } = {}) {
  const byGtin = new Map();
  for (const [store, offers] of Object.entries(discovery.stores || {})) {
    for (const o of offers) {
      const g = publicGtin(o.gtin);
      if (!g || o.weighed || exclude.has(g)) continue;
      if (/precio indicado por|precio por (tableta|unidad|sobre)/i.test(o.name)) continue; // per-tablet prices: size unknown
      if (MEDICINE_QUERIES.has(o.query) && !OTC_RE.test(o.name)) continue;
      const e = byGtin.get(g) ?? { gtin: g, name: o.name, brand: o.brand, query: o.query, stores: new Set() };
      e.stores.add(store); byGtin.set(g, e);
    }
  }
  const perQ = new Map(); const out = [];
  for (const e of [...byGtin.values()].sort((a, b) => b.stores.size - a.stores.size || a.name.localeCompare(b.name))) {
    const n = perQ.get(e.query) ?? 0;
    if (n >= perQuery) continue;
    perQ.set(e.query, n + 1);
    const med = MEDICINE_QUERIES.has(e.query);
    out.push({ ...itemFrom({ name: e.name, gtin: e.gtin, brand: e.brand, cat: e.query, kind: med ? 'medicine' : 'grocery', otc: med ? true : undefined }), vtexStores: e.stores.size });
  }
  return out;
}

export function buildBasket(seed, discovery, { target = 300, perQuery = 6 } = {}) {
  const items = seedItems(seed);
  const have = new Set(items.map((i) => i.gtin).filter(Boolean));
  const slugs = new Set(items.map((i) => i.slug));
  for (const c of discoveryItems(discovery, { exclude: have, perQuery })) {
    if (items.length >= target) break;
    if (slugs.has(c.slug)) continue;
    slugs.add(c.slug); items.push(c);
  }
  return items;
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
  const discovery = JSON.parse(await readFile(args[0], 'utf8'));
  const seed = JSON.parse(await readFile(join(HERE, 'pilot-seed.json'), 'utf8'));
  const items = buildBasket(seed, discovery, { target: Number(opt('--target') ?? 300), perQuery: Number(opt('--per-query') ?? 6) });
  const out = opt('--out') ?? join(HERE, 'basket.json');
  await writeFile(out, JSON.stringify({ builtAt: discovery.at ?? null, note: 'Generado por build-basket.mjs; GTIN público (nunca códigos de peso 2…). Medicina: solo venta libre (otc).', items }, null, 1) + '\n');
  console.log(JSON.stringify({ out, items: items.length, withGtin: items.filter((i) => i.gtin).length, medicine: items.filter((i) => i.kind === 'medicine').length }));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
