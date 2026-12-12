#!/usr/bin/env node
// Daily price collection (TEST feed of the price comparator, 2026-12-12). Reads the basket and asks each store in turn
// (never two at once) for the basket prices, then writes one run file. NO database access: load-prices.mjs loads it.
// Rules: only 08:00–17:00 Costa Rica time (stops at 17:00 even mid-store), polite pace, a store stops at its first block
// or CAPTCHA (never bypassed), no login, no guest or session tokens, no cookies kept.
// Usage: node scripts/directory/prices/collect-prices.mjs [--basket <file>] [--stores walmart,sucre,…] [--out <dir>]
//        [--fixtures]  (offline: parse the saved fixtures instead of the network; used by the tests and after 17:00)
//        [--from-discovery <file>]  (offline: today's VTEX prices already captured by discover-basket.mjs)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BlockedError, WindowClosedError, crClock, insideCollectionWindow, politeClient } from './lib.mjs';
import { collectVtex, vtexClient, parseVtexProducts } from './collectors/vtex.mjs';
import { collectMegasuper, parseMegasuperSearch } from './collectors/megasuper.mjs';
import { collectSucre, parseSucre } from './collectors/sucre.mjs';
import { collectFischel } from './collectors/fischel.mjs';
import { collectLaBomba } from './collectors/labomba.mjs';
import { parsePharmaProduct } from './collectors/pharma-html.mjs';
import { collectAutoMercado, parseAutoMercado } from './collectors/automercado.mjs';
import { collectPriceSmart, parsePriceSmart } from './collectors/pricesmart.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const STORE_ORDER = ['walmart', 'masxmenos', 'maxipali', 'megasuper', 'sucre', 'fischel', 'labomba', 'automercado', 'pricesmart'];

/** Runs the stores one after another. deps lets the tests inject fake collectors. Returns the run object. */
export async function runCollection(basket, { stores = STORE_ORDER, deps = {}, log = console.log, now = () => new Date(), ignoreWindow = false } = {}) {
  const run = { startedAt: now().toISOString(), crDate: crClock(now()).date, stores: {}, offers: [] };
  if (!ignoreWindow && !insideCollectionWindow(now())) { run.windowClosed = true; return run; }
  const vtex = deps.vtexClient ?? vtexClient({ ignoreWindow });
  let browser = null;
  const getBrowser = async (sid) => {
    if (deps.browserSession) return deps.browserSession;
    const { openBrowserSession } = await import('./browser.mjs');
    browser?.close(); browser = await openBrowserSession(sid, { ignoreWindow });
    return browser;
  };
  const collectors = {
    walmart: () => (deps.collectVtex ?? collectVtex)('walmart', basket, { client: vtex, log }),
    masxmenos: () => (deps.collectVtex ?? collectVtex)('masxmenos', basket, { client: vtex, log }),
    maxipali: () => (deps.collectVtex ?? collectVtex)('maxipali', basket, { client: vtex, log }),
    megasuper: () => (deps.collectMegasuper ?? collectMegasuper)(basket, { client: deps.client?.('megasuper') ?? politeClient('megasuper', { ignoreWindow }), log }),
    sucre: () => (deps.collectSucre ?? collectSucre)(basket, { client: deps.client?.('sucre') ?? politeClient('sucre', { ignoreWindow }), log }),
    fischel: () => (deps.collectFischel ?? collectFischel)(basket, { client: deps.client?.('fischel') ?? politeClient('fischel', { ignoreWindow }), log }),
    labomba: () => (deps.collectLaBomba ?? collectLaBomba)(basket, { client: deps.client?.('labomba') ?? politeClient('labomba', { ignoreWindow }), log }),
    automercado: async () => (deps.collectAutoMercado ?? collectAutoMercado)(basket, { session: await getBrowser('automercado'), log }),
    pricesmart: async () => (deps.collectPriceSmart ?? collectPriceSmart)(basket, { session: await getBrowser('pricesmart'), log }),
  };
  try {
    for (const sid of stores) {
      if (!collectors[sid]) continue;
      const t0 = Date.now();
      try {
        const offers = await collectors[sid]();
        run.offers.push(...offers);
        run.stores[sid] = { status: 'ok', offers: offers.length, seconds: Math.round((Date.now() - t0) / 1000) };
      } catch (e) {
        if (e instanceof BlockedError) { run.stores[sid] = { status: 'blocked', reason: e.reason }; log(e.message); continue; }
        if (e instanceof WindowClosedError) { run.stores[sid] = { status: 'window_closed' }; run.windowClosed = true; log(e.message); break; }
        run.stores[sid] = { status: 'error', reason: String(e.message).slice(0, 200) }; log(`${sid}: error ${e.message}`);
      }
    }
  } finally { await browser?.close(); }
  run.finishedAt = now().toISOString();
  return run;
}

/** Offline run over the saved fixtures (no network): proves every parser end to end. */
export async function fixtureRun(fixturesDir = join(HERE, '..', 'fixtures', 'prices')) {
  const r = (f) => readFile(join(fixturesDir, f), 'utf8');
  const at = '2026-12-12T20:00:00.000Z';
  const offers = [
    ...parseVtexProducts('walmart', JSON.parse(await r('vtex-search.json')), { observedAt: at }),
    ...parseMegasuperSearch(await r('megasuper-search.html'), { url: 'https://www.megasuper.com/search?name=x', observedAt: at }),
    ...parseSucre(JSON.parse(await r('sucre-graphql.json')), { observedAt: at }),
    parsePharmaProduct('fischel', await r('fischel-product.html'), { url: 'https://fischelenlinea.com/detalle-producto/ACETAMINOFEN-BAYER-TABLETAS-500MG-X-20-6115561', observedAt: at }),
    ...parseAutoMercado(JSON.parse(await r('automercado-algolia.json')), { url: 'https://automercado.cr/buscar?q=arroz', observedAt: at }),
    ...parsePriceSmart(JSON.parse(await r('pricesmart-search.json')), { observedAt: at }),
  ].filter(Boolean);
  return { startedAt: at, crDate: '2026-12-12', fixtures: true, stores: {}, offers };
}

/** A discovery file already holds today's VTEX prices: map them to basket items by GTIN (no network). */
export function runFromDiscovery(discovery, basket) {
  const slugByGtin = new Map(basket.filter((b) => b.gtin).map((b) => [b.gtin, b.slug]));
  const offers = []; const seen = new Set();
  for (const [store, list] of Object.entries(discovery.stores || {})) {
    for (const o of list) {
      const slug = o.gtin && slugByGtin.get(o.gtin);
      if (!slug || seen.has(`${store}:${slug}`)) continue;
      seen.add(`${store}:${slug}`); offers.push({ ...o, itemSlug: slug });
    }
  }
  const at = discovery.at ?? new Date().toISOString();
  return { startedAt: at, crDate: crClock(new Date(at)).date, fromDiscovery: true, stores: {}, offers };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
  const out = opt('--out') ?? join(homedir(), 'contratacr-archivo', 'precios', 'corridas');
  await mkdir(out, { recursive: true });
  let run;
  if (args.includes('--fixtures')) run = await fixtureRun();
  else if (opt('--from-discovery')) {
    const basket = JSON.parse(await readFile(opt('--basket') ?? join(HERE, 'basket.json'), 'utf8')).items;
    run = runFromDiscovery(JSON.parse(await readFile(opt('--from-discovery'), 'utf8')), basket);
  }
  else {
    const basket = JSON.parse(await readFile(opt('--basket') ?? join(HERE, 'basket.json'), 'utf8')).items;
    const stores = opt('--stores')?.split(',') ?? STORE_ORDER;
    run = await runCollection(basket, { stores });
    if (run.windowClosed && !run.offers.length) { console.error('Fuera del horario 08:00–17:00 (hora de Costa Rica): no se recolecta.'); process.exitCode = 2; }
  }
  const file = join(out, `run-${run.crDate}-${Date.now()}.json`);
  await writeFile(file, JSON.stringify(run));
  console.log(JSON.stringify({ file, offers: run.offers.length, stores: run.stores }, null, 1));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
