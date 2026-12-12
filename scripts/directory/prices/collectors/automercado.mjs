// Auto Mercado: renders the public search page (automercado.cr/buscar?q=…) and reads the product list the page loads.
// Each product carries the price of EVERY branch (storeDetail by store id), so one search gives branch prices. The
// site has no GTIN in the listing: items are matched by the store product number fixed in the basket
// (stores.automercado.sku), searched by stores.automercado.q. The default branch is AM Moravia (store id 06); the other
// branch prices go to the daily history file (offer.branchPrices) until each branch is linked to its dir_places row.
import { makeOffer } from '../lib.mjs';

export const AM_DEFAULT_BRANCH = '06';
export const AM_RESPONSE = /\/1\/indexes\/\*\/queries/;

export function parseAutoMercado(json, { url, branch = AM_DEFAULT_BRANCH, observedAt = new Date().toISOString() } = {}) {
  const hits = json?.results?.[0]?.hits;
  if (!Array.isArray(hits)) return [];
  const out = [];
  for (const h of hits) {
    const sd = h.storeDetail || {};
    const here = sd[branch];
    if (!here || !here.productAvailable || !(here.amount > 0)) continue;
    const o = makeOffer({ store: 'automercado', storeSku: h.productNumber, name: h.ecomDescription, brand: h.marca,
      price: here.amount, regularPrice: here.basePrice, ivaIncluded: true, url, observedAt, branch, method: 'site-search-render' });
    if (!o) continue;
    o.branchPrices = Object.fromEntries(Object.entries(sd).filter(([, v]) => v?.productAvailable && v.amount > 0).map(([k, v]) => [k, v.amount]));
    out.push(o);
  }
  return out;
}

export async function collectAutoMercado(basket, { session, log = () => {} } = {}) {
  const offers = [];
  for (const b of basket) {
    const m = b.stores?.automercado;
    if (!m?.sku || !m.q) continue;
    const url = `https://automercado.cr/buscar?q=${encodeURIComponent(m.q)}`;
    const bodies = await session.capture(url, AM_RESPONSE);
    const hit = bodies.flatMap((j) => parseAutoMercado(j, { url })).find((o) => o.storeSku === String(m.sku));
    if (hit) offers.push({ ...hit, itemSlug: b.slug });
    log(`automercado ${b.slug} ${hit?.price ?? '-'}`);
  }
  return offers;
}
