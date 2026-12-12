// VTEX group (Walmart, Más x Menos, MaxiPalí): the public catalog search the stores' own sites call
// (/api/catalog_system/pub/products/search). One backend for the three hosts, so ONE polite client is shared and the
// stores run strictly one after another. Prices are the online (chain-wide) price of each store.
import { makeOffer, politeClient, publicGtin } from '../lib.mjs';

export const VTEX_STORES = {
  walmart: { name: 'Walmart', host: 'https://www.walmart.co.cr' },
  masxmenos: { name: 'Más x Menos', host: 'https://www.masxmenos.cr' },
  maxipali: { name: 'MaxiPalí', host: 'https://www.maxipali.co.cr' },
};

/** Parses one VTEX search response into offers. ean filter: keep only the SKU with that EAN. */
export function parseVtexProducts(store, products, { ean = null, observedAt = new Date().toISOString() } = {}) {
  const out = [];
  if (!Array.isArray(products)) return out;
  for (const p of products) {
    const items = Array.isArray(p.items) ? p.items : [];
    for (const it of items) {
      if (ean && it.ean !== ean) continue;
      const offer = it.sellers?.[0]?.commertialOffer;
      if (!offer || !(offer.Price > 0)) continue; // out of stock / no price
      const weighed = it.measurementUnit === 'kg' && Number(it.unitMultiplier) > 0 && Number(it.unitMultiplier) !== 1;
      const o = makeOffer({
        store, gtin: it.ean, storeSku: it.itemId, name: p.productName, brand: p.brand,
        // Weighed items: VTEX price is per kg; keep the per-kg price (qty 1 kg) so unit prices compare.
        price: offer.Price, regularPrice: offer.ListPrice, ivaIncluded: true,
        unit: weighed ? 'kg' : undefined, qty: weighed ? 1 : undefined,
        url: p.link, observedAt, method: 'vtex-catalog', weighed,
      });
      if (o) out.push({ ...o, category: Array.isArray(p.categories) ? p.categories[0] : null });
    }
  }
  return out;
}

export function vtexClient(opts = {}) { return politeClient('vtex', opts); }

/** Looks up the basket GTINs on ONE VTEX store (the runner calls the three stores one after another with one client). */
export async function collectVtex(store, basket, { client = vtexClient(), log = () => {} } = {}) {
  const { host } = VTEX_STORES[store];
  const offers = [];
  for (const b of basket) {
    const g = publicGtin(b.gtin);
    if (!g) continue;
    const r = await client.request(`${host}/api/catalog_system/pub/products/search?fq=alternateIds_Ean:${g}`);
    const found = parseVtexProducts(store, r.ok ? r.json() : [], { ean: g });
    if (found[0]) offers.push({ ...found[0], itemSlug: b.slug });
    log(`${store} ${b.slug} ${found[0]?.price ?? '-'}`);
  }
  return offers;
}

/** Text search (50 per page) used to grow the basket: returns products with a public GTIN. */
export async function discoverVtex(queries, { store = 'walmart', client = vtexClient(), pages = 1, log = () => {} } = {}) {
  const { host } = VTEX_STORES[store];
  const out = [];
  for (const q of queries) {
    for (let p = 0; p < pages; p++) {
      const r = await client.request(`${host}/api/catalog_system/pub/products/search?ft=${encodeURIComponent(q)}&_from=${p * 50}&_to=${p * 50 + 49}`);
      const found = parseVtexProducts(store, r.ok ? r.json() : []).map((o) => ({ ...o, query: q }));
      out.push(...found); log(`${q} p${p} ${found.length}`);
      if (found.length < 20) break;
    }
  }
  return out;
}
