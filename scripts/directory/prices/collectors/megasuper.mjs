// Megasuper: the public search page (server-rendered) searched by GTIN. The site prices its default branch (M102), so
// the store has pricing_scope 'branch'. Only the product whose code equals the GTIN searched is kept.
import { makeOffer, politeClient, publicGtin } from '../lib.mjs';

const HIT = /\[\\"\$\\",\\"div\\",\\"(\d{8,14})\\",\{.{0,200}?\\"name\\":\\"((?:[^\\]|\\\\.)+?)\\",\\"price\\":([0-9.]+)/g;

// RSC payload strings keep JSON escapes (backslash + u + 4 hex digits, possibly double-escaped): decode them.
const ESCAPED = new RegExp(`${String.fromCharCode(92).repeat(2)}+u([0-9a-fA-F]{4})`, 'g');
const unescapeRsc = (s) => s.replace(ESCAPED, (_, h) => String.fromCharCode(parseInt(h, 16)));

export function parseMegasuperSearch(html, { gtin = null, url, observedAt = new Date().toISOString() } = {}) {
  const out = [];
  for (const m of String(html).matchAll(HIT)) {
    if (gtin && m[1] !== gtin) continue;
    const o = makeOffer({ store: 'megasuper', gtin: m[1], storeSku: m[1], name: unescapeRsc(m[2]), price: Number(m[3]),
      ivaIncluded: true, url, observedAt, branch: 'M102', method: 'megasuper-search' });
    if (o) out.push(o);
  }
  return out;
}

export async function collectMegasuper(basket, { client = politeClient('megasuper'), log = () => {} } = {}) {
  const offers = [];
  for (const b of basket) {
    const g = publicGtin(b.gtin);
    if (!g) continue;
    const url = `https://www.megasuper.com/search?name=${g}`;
    const r = await client.request(url, { accept: 'text/html' });
    const found = parseMegasuperSearch(r.text, { gtin: g, url });
    for (const o of found.slice(0, 1)) offers.push({ ...o, itemSlug: b.slug });
    log(`megasuper ${b.slug} ${found[0]?.price ?? '-'}`);
  }
  return offers;
}
