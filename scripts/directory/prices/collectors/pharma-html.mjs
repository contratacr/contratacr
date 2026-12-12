// Shared parser of Farmacia Fischel and Farmacia La Bomba (same e-commerce vendor, server-rendered HTML; each store has
// its own module: fischel.mjs, labomba.mjs): the public product page
// /detalle-producto/<SLUG>. The basket fixes the product slug per store (stores.fischel.slug / stores.labomba.slug);
// when only a search query is known, the search page lists slugs and the first one matching stores.<id>.pattern is
// used. Prices are shown with IVA included («i.v.a.i.»). One module, two stores, each with its own polite client.
import { makeOffer, politeClient } from '../lib.mjs';

export const PHARMA_HOSTS = { fischel: 'https://fischelenlinea.com', labomba: 'https://www.farmacialabomba.com' };

export function parseProductSlugs(html) {
  return [...new Set([...String(html).matchAll(/detalle-producto\/([A-Za-z0-9-]+)/g)].map((m) => m[1]))];
}

export function parsePharmaProduct(store, html, { url, observedAt = new Date().toISOString() } = {}) {
  const s = String(html);
  const m = s.match(/price-detail[^>]*>\s*<h2[^>]*>\s*₡\s?([0-9.]+,[0-9]{2}|[0-9.]+)\s*(i\.v\.a\.i\.)?/);
  const name = (s.match(/<h1[^>]*>\s*([^<]+)/) || [])[1]?.trim();
  if (!m || !name) return null;
  const slug = url ? url.split('/').pop() : null;
  return makeOffer({ store, storeSku: slug ? slug.split('-').pop() : null, name, price: m[1], ivaIncluded: m[2] ? true : null,
    url, observedAt, method: 'html-product-page' });
}

export async function collectPharma(store, basket, { client = politeClient(store), log = () => {} } = {}) {
  const host = PHARMA_HOSTS[store];
  const offers = [];
  for (const b of basket) {
    const m = b.stores?.[store];
    if (!m) continue;
    let slug = m.slug;
    if (!slug && m.q && m.pattern) {
      const s = await client.request(`${host}/busqueda?f=${encodeURIComponent(m.q)}`, { accept: 'text/html' });
      const re = new RegExp(m.pattern, 'i');
      slug = parseProductSlugs(s.text).find((x) => re.test(x));
    }
    if (!slug) { log(`${store} ${b.slug} -`); continue; }
    const url = `${host}/detalle-producto/${slug}`;
    const r = await client.request(url, { accept: 'text/html' });
    const o = r.ok ? parsePharmaProduct(store, r.text, { url }) : null;
    if (o) offers.push({ ...o, itemSlug: b.slug });
    log(`${store} ${b.slug} ${o?.price ?? '-'}`);
  }
  return offers;
}
