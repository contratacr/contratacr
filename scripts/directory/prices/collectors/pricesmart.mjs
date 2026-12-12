// PriceSmart Costa Rica: renders the public search page (pricesmart.com/es-cr/busqueda?q=…) and reads the product list
// the page loads (its own /api/br_discovery call). Club formats (volume packs): every PriceSmart item is its own
// price_item, grouped with the retail size through groupSlug, never compared as the same product. Matched by the
// product id fixed in the basket (stores.pricesmart.pid), searched by stores.pricesmart.q. Online price, chain-wide.
import { makeOffer } from '../lib.mjs';

export const PS_RESPONSE = /\/api\/br_discovery\//;

export function parsePriceSmart(json, { observedAt = new Date().toISOString() } = {}) {
  const docs = Array.isArray(json) ? json.flatMap((x) => x?.response?.docs || []) : json?.response?.docs;
  if (!Array.isArray(docs)) return [];
  return docs.map((d) => {
    const price = typeof d.price_CR === 'number' ? d.price_CR / 10 ** (d.fractionDigits ?? 2) : null;
    if (d.availability_CR === false) return null;
    return makeOffer({ store: 'pricesmart', storeSku: d.pid, name: d.title, brand: d.brand, price, ivaIncluded: true,
      url: d.slug ? `https://www.pricesmart.com/es-cr/producto/${d.slug}` : null, observedAt, method: 'site-search-render' });
  }).filter(Boolean);
}

export async function collectPriceSmart(basket, { session, log = () => {} } = {}) {
  const offers = [];
  for (const b of basket) {
    const m = b.stores?.pricesmart;
    if (!m?.pid || !m.q) continue;
    const url = `https://www.pricesmart.com/es-cr/busqueda?q=${encodeURIComponent(m.q)}`;
    const bodies = await session.capture(url, PS_RESPONSE);
    const hit = bodies.flatMap((j) => parsePriceSmart(j)).find((o) => o.storeSku === String(m.pid));
    if (hit) offers.push({ ...hit, itemSlug: b.slug });
    log(`pricesmart ${b.slug} ${hit?.price ?? '-'}`);
  }
  return offers;
}
