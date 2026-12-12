// Farmacia Sucre: the public catalogue GraphQL of its Magento store (the same data its product pages show; no login,
// no cart, no token). Matched by the store SKU fixed in the basket (stores.sucre.sku), searched by stores.sucre.q.
import { makeOffer, politeClient } from '../lib.mjs';

export const SUCRE_GRAPHQL = 'https://sucreenlinea.com/graphql';

export function sucreQuery(q) {
  return JSON.stringify({ query: `{products(search:${JSON.stringify(String(q))},pageSize:20){items{name sku url_key price_range{minimum_price{regular_price{value} final_price{value}}}}}}` });
}

export function parseSucre(json, { observedAt = new Date().toISOString() } = {}) {
  const items = json?.data?.products?.items;
  if (!Array.isArray(items)) return [];
  return items.map((it) => {
    const p = it.price_range?.minimum_price;
    return makeOffer({ store: 'sucre', storeSku: it.sku, name: it.name, price: p?.final_price?.value, regularPrice: p?.regular_price?.value,
      ivaIncluded: true, url: it.url_key ? `https://sucreenlinea.com/${it.url_key}.html` : null, observedAt, method: 'magento-graphql' });
  }).filter(Boolean);
}

export async function collectSucre(basket, { client = politeClient('sucre'), log = () => {} } = {}) {
  const offers = [];
  for (const b of basket) {
    const m = b.stores?.sucre;
    if (!m?.sku || !m.q) continue;
    const r = await client.request(SUCRE_GRAPHQL, { method: 'POST', body: sucreQuery(m.q), contentType: 'application/json' });
    const hit = parseSucre(r.json()).find((o) => o.storeSku === m.sku);
    if (hit) offers.push({ ...hit, itemSlug: b.slug });
    log(`sucre ${b.slug} ${hit?.price ?? '-'}`);
  }
  return offers;
}
