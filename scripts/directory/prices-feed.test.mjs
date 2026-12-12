// Run: node --test scripts/directory/
// Daily price feed (2026-12-12): collectors over saved fixtures (no network), block detection, collection window,
// sequential runner, loader (dry run by default, size guard), basket builder, gas-station gap.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";

const lib = await import("./prices/lib.mjs");
const { parseVtexProducts, collectVtex } = await import("./prices/collectors/vtex.mjs");
const { parseMegasuperSearch } = await import("./prices/collectors/megasuper.mjs");
const { parseSucre } = await import("./prices/collectors/sucre.mjs");
const { parsePharmaProduct, parseProductSlugs } = await import("./prices/collectors/pharma-html.mjs");
const { parseAutoMercado } = await import("./prices/collectors/automercado.mjs");
const { parsePriceSmart } = await import("./prices/collectors/pricesmart.mjs");
const { runCollection, fixtureRun, runFromDiscovery } = await import("./prices/collect-prices.mjs");
const loader = await import("./prices/load-prices.mjs");
const { buildBasket, seedItems } = await import("./prices/build-basket.mjs");
const { fuelGap } = await import("./fuel-stations-gap.mjs");

const FX = new URL("./fixtures/prices/", import.meta.url);
const fx = (f) => readFile(new URL(f, FX), "utf8");
const AT = "2026-12-12T20:00:00.000Z";
const atCr = (h, m = 0) => new Date(Date.UTC(2026, 11, 14, h + 6, m)); // Costa Rica = UTC-6

test("collection window is 08:00–16:59 Costa Rica time", () => {
  assert.equal(lib.insideCollectionWindow(atCr(7, 59)), false);
  assert.equal(lib.insideCollectionWindow(atCr(8, 0)), true);
  assert.equal(lib.insideCollectionWindow(atCr(16, 59)), true);
  assert.equal(lib.insideCollectionWindow(atCr(17, 0)), false);
});

test("GTIN rules: check digit, weighed in-store codes (prefix 2) are never a GTIN", () => {
  assert.equal(lib.gtinOk("7441006003092"), true);
  assert.equal(lib.gtinOk("7441006003093"), false);
  assert.equal(lib.isWeighedCode("2618260000005"), true);
  assert.equal(lib.publicGtin("2618260000005"), null);
  assert.equal(lib.publicGtin("0796500000403"), "0796500000403");
});

test("prices and sizes parse from Costa Rican formats", () => {
  assert.equal(lib.parseCrc("₡ 1.774,44"), 1774.44);
  assert.equal(lib.parseCrc("1,234.50"), 1234.5);
  assert.equal(lib.parseCrc("0"), null);
  assert.deepEqual(lib.parseSize("Atún 3 x 140 g"), { unit: "kg", qty: 0.42 });
  assert.deepEqual(lib.parseSize("LECHE caja 1000 mL"), { unit: "l", qty: 1 });
  assert.deepEqual(lib.parseSize("Papel 12 rollos"), { unit: "unit", qty: 12 });
});

test("block detection: real store pages with captcha config are NOT blocks; challenge pages and 403/429 are", async () => {
  for (const f of ["megasuper-search.html", "fischel-product.html", "labomba-search.html"]) assert.equal(lib.detectBlock(200, await fx(f)), null, f);
  assert.equal(lib.detectBlock(200, '{"captcha":true}'), null, "JSON is never pattern-matched");
  assert.equal(lib.detectBlock(200, '<div id="captcha-container"></div>' + "x".repeat(40000)), null);
  assert.match(lib.detectBlock(429, ""), /429/);
  assert.match(lib.detectBlock(403, "ok"), /403/);
  assert.ok(lib.detectBlock(200, "<html><title>Just a moment...</title></html>"));
  assert.ok(lib.detectBlock(200, "<html><body>Please complete the captcha</body></html>"));
  assert.ok(lib.detectBlock(200, "local_rate_limited"));
});

test("polite client: no cookies or auth headers, waits between requests, stops on a block, refuses after 17:00", async () => {
  const seen = []; const waits = [];
  const fetchImpl = async (url, init) => { seen.push(init.headers); return { status: url.includes("blocked") ? 429 : 200, ok: !url.includes("blocked"), text: async () => "[]" }; };
  const c = lib.politeClient("t", { fetchImpl, gapMs: 3500, sleepImpl: async (ms) => waits.push(ms), now: () => atCr(10) });
  await c.request("https://a/1"); await c.request("https://a/2");
  assert.ok(waits.length === 1 && waits[0] > 3000);
  for (const h of seen) { assert.equal(h.cookie, undefined); assert.equal(h.authorization, undefined); }
  await assert.rejects(c.request("https://a/blocked"), lib.BlockedError);
  const late = lib.politeClient("t", { fetchImpl, now: () => atCr(17, 5) });
  await assert.rejects(late.request("https://a/3"), lib.WindowClosedError);
});

test("VTEX: GTIN offer with regular price, weighed item kept per kg without GTIN, out-of-stock dropped", async () => {
  const offers = parseVtexProducts("walmart", JSON.parse(await fx("vtex-search.json")), { observedAt: AT });
  assert.equal(offers.length, 2);
  assert.deepEqual([offers[0].gtin, offers[0].price, offers[0].regularPrice, offers[0].ivaIncluded], ["7441006003092", 1100, 1250, true]);
  assert.equal(offers[1].gtin, null); assert.equal(offers[1].weighed, true); assert.deepEqual([offers[1].unit, offers[1].qty], ["kg", 1]);
});

test("VTEX collector asks by GTIN and skips weighed codes", async () => {
  const urls = []; const body = await fx("vtex-search.json");
  const client = { requests: 0, async request(u) { urls.push(u); return { ok: true, json: () => JSON.parse(body) }; } };
  const basket = [{ slug: "arroz", gtin: "7441006003092" }, { slug: "huevo", gtin: "2618260000005" }];
  const out = await collectVtex("masxmenos", basket, { client });
  assert.equal(urls.length, 1); assert.match(urls[0], /masxmenos\.cr.*alternateIds_Ean:7441006003092/);
  assert.equal(out[0].itemSlug, "arroz");
});

test("Megasuper, Sucre, Fischel/La Bomba, Auto Mercado and PriceSmart parsers read the saved pages", async () => {
  const mega = parseMegasuperSearch(await fx("megasuper-search.html"), { gtin: "7441018001376", url: "https://www.megasuper.com/search?name=7441018001376" });
  assert.deepEqual(mega.map((o) => [o.gtin, o.price]), [["7441018001376", 1100]]);
  const sucre = parseSucre(JSON.parse(await fx("sucre-graphql.json")));
  assert.ok(sucre.find((o) => o.storeSku === "0070160" && o.price === 1295 && o.url.startsWith("https://sucreenlinea.com/")));
  const fis = parsePharmaProduct("fischel", await fx("fischel-product.html"), { url: "https://fischelenlinea.com/detalle-producto/ACETAMINOFEN-BAYER-TABLETAS-500MG-X-20-6115561" });
  assert.deepEqual([fis.price, fis.ivaIncluded, fis.storeSku], [1774.44, true, "6115561"]);
  assert.ok(parseProductSlugs(await fx("labomba-search.html")).length >= 2);
  const am = parseAutoMercado(JSON.parse(await fx("automercado-algolia.json")), { url: "https://automercado.cr/buscar?q=arroz" });
  assert.equal(am[0].storeSku, "136513"); assert.equal(am[0].branch, "06"); assert.ok(Object.keys(am[0].branchPrices).length >= 2);
  assert.ok(am.some((o) => o.regularPrice > o.price), "sale price keeps the regular price");
  const ps = parsePriceSmart(JSON.parse(await fx("pricesmart-search.json")));
  assert.ok(ps.length >= 1 && ps.every((o) => o.url.startsWith("https://www.pricesmart.com/es-cr/producto/")));
});

test("fixtures carry no site keys or tokens", async () => {
  for (const f of ["automercado-algolia.json", "pricesmart-search.json", "sucre-graphql.json", "megasuper-search.html", "vtex-search.json"]) {
    const t = await fx(f);
    assert.doesNotMatch(t, /x-algolia-api-key|auth_key|userToken|bearer|session/i, f);
  }
});

test("runner: stores one after another; a blocked store stops alone; 17:00 stops the run", async () => {
  const order = [];
  const deps = {
    collectVtex: async (store) => { order.push(store); if (store === "masxmenos") throw new lib.BlockedError(store, "HTTP 429"); return [{ store, itemSlug: "a" }]; },
    collectMegasuper: async () => { order.push("megasuper"); throw new lib.WindowClosedError(); },
    collectSucre: async () => { order.push("sucre"); return []; },
    vtexClient: {},
  };
  const run = await runCollection([], { stores: ["walmart", "masxmenos", "maxipali", "megasuper", "sucre"], deps, log: () => {}, ignoreWindow: true });
  assert.deepEqual(order, ["walmart", "masxmenos", "maxipali", "megasuper"]);
  assert.equal(run.stores.masxmenos.status, "blocked");
  assert.equal(run.stores.maxipali.status, "ok");
  assert.equal(run.windowClosed, true);
  const closed = await runCollection([], { now: () => atCr(18), deps, log: () => {} });
  assert.equal(closed.windowClosed, true); assert.equal(closed.offers.length, 0);
});

test("offline fixture run parses every store", async () => {
  const run = await fixtureRun();
  assert.deepEqual([...new Set(run.offers.map((o) => o.store))].sort(), ["automercado", "fischel", "megasuper", "pricesmart", "sucre", "walmart"]);
});

const basket = [
  { slug: "arroz-1kg", kind: "grocery", name: "Arroz 1 kg", gtin: "7441006003092", category: "granos", unitBase: "kg", unitQty: 1 },
  { slug: "acetaminofen-20", kind: "medicine", otc: true, name: "Acetaminofén 500 mg x 20", category: "farmacia", unitBase: "unit", unitQty: 20 },
  { slug: "medicina-x", kind: "medicine", name: "Medicina sin marca OTC", category: "farmacia", unitBase: "unit", unitQty: 1 },
];
const run = { crDate: "2026-12-12", startedAt: AT, offers: [
  { store: "walmart", itemSlug: "arroz-1kg", price: 1100, regularPrice: 1250, ivaIncluded: true, storeSku: "1", url: "https://www.walmart.co.cr/a/p", observedAt: AT },
  { store: "fischel", itemSlug: "acetaminofen-20", price: 1774.44, url: "https://fischelenlinea.com/detalle-producto/A-1", observedAt: AT },
  { store: "fischel", itemSlug: "medicina-x", price: 10, url: "https://fischelenlinea.com/detalle-producto/B-2", observedAt: AT },
  { store: "walmart", itemSlug: "no-en-canasta", price: 5, url: "https://www.walmart.co.cr/x/p", observedAt: AT },
] };

test("loader payloads: one per store, only basket items, medicine only when marked over-the-counter", () => {
  const p = loader.buildPayloads(run, basket);
  assert.deepEqual(p.map((x) => x.storeId).sort(), ["fischel", "walmart"]);
  const f = p.find((x) => x.storeId === "fischel");
  assert.deepEqual(f.offers.map((o) => o.itemSlug), ["acetaminofen-20"]);
  assert.equal(f.items[0].otc, true);
  const w = p.find((x) => x.storeId === "walmart");
  assert.deepEqual([w.offers[0].regularPrice, w.offers[0].gtin, w.offers[0].sourceUrl], [1250, "7441006003092", "https://www.walmart.co.cr/a/p"]);
});

test("size guard: warn at 80 %, abort at 90 % of 500 MB", () => {
  assert.equal(loader.sizeVerdict(399).level, "ok");
  assert.equal(loader.sizeVerdict(400).level, "warn");
  assert.equal(loader.sizeVerdict(450).level, "abort");
  assert.equal(loader.sizeVerdict(null).level, "unknown");
});

function fakeDb(sizeMb) {
  const calls = [];
  return { calls, async rpc(fn, args) { calls.push(fn); if (fn === "ccr_db_size_mb") return sizeMb === null ? { ok: false, status: 404, text: "" } : { ok: true, data: sizeMb };
    return { ok: true, data: { storeId: args.p_input.storeId, inserted: args.p_input.offers.length } }; }, async select() { return []; } };
}

test("loader is a dry run by default; --apply loads; ≥90 % or unknown size never loads", async () => {
  const dry = fakeDb(120); const r1 = await loader.loadRun(run, basket, { db: dry, log: () => {} });
  assert.equal(r1.apply, false); assert.ok(!dry.calls.includes("price_feed_load")); assert.equal(r1.estimate.newItems, 2); assert.equal(r1.estimate.newOffers, 2);
  const wet = fakeDb(120); const r2 = await loader.loadRun(run, basket, { db: wet, apply: true, log: () => {} });
  assert.equal(wet.calls.filter((c) => c === "price_feed_load").length, 2); assert.equal(r2.results.length, 2);
  const full = fakeDb(460); const r3 = await loader.loadRun(run, basket, { db: full, apply: true, log: () => {} });
  assert.ok(r3.aborted); assert.ok(!full.calls.includes("price_feed_load"));
  const warn = []; await loader.loadRun(run, basket, { db: fakeDb(410), log: (m) => warn.push(m) });
  assert.match(warn[0], /AVISO/);
  const unk = fakeDb(null); const r4 = await loader.loadRun(run, basket, { db: unk, apply: true, log: () => {} });
  assert.match(r4.aborted, /tamaño/); assert.ok(!unk.calls.includes("price_feed_load"));
});

test("loader refuses the production project", () => {
  assert.throws(() => loader.supabaseFrom({ SUPABASE_URL: "https://kskueodxaksxvjrysouw.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "x" }), /Producción/);
});

test("history file is gzip JSONL with every offer", () => {
  const lines = gunzipSync(loader.historyBuffer(run)).toString().trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 4); assert.equal(lines[0].d, "2026-12-12");
});

test("basket builder: equivalents grouped, no weighed GTIN, medicine only over-the-counter, target respected", () => {
  const seed = { basket: [
    { id: "B1", product: "Leche Dos Pinos semidescremada", presentation: "1 L", gtin: "7441001601064", category: "lacteos", unit: "l", qty: 1 },
    { id: "B2", product: "Huevo (precio por kg)", presentation: "cartón", gtin: null, category: "huevos", unit: "kg", qty: null, weighed: true },
  ], matches: [{ basket_id: "B1", store: "pricesmart", match: "equivalent", name: "Leche 12 Unidades / 1 L", unit: "l", qty: 12, pid: "102379", q: "leche" }] };
  const items = seedItems(seed);
  assert.equal(items.length, 3);
  assert.equal(items[0].groupSlug, items[1].groupSlug);
  assert.deepEqual(items[1].stores, { pricesmart: { pid: "102379", q: "leche" } });
  const discovery = { stores: {
    walmart: [{ gtin: "2618260000005", name: "Huevo", query: "huevos", weighed: true }, { gtin: "0751963311268", name: "Aceite Clover 900 ml", query: "aceite" },
      { gtin: "7441006818283", name: "Medicina X 10 tabletas", query: "acetaminofen" }, { gtin: "7441042699624", name: "Azúcar 2 kg", query: "azucar" }],
    masxmenos: [{ gtin: "0751963311268", name: "Aceite Clover 900 ml", query: "aceite" }] } };
  const all = buildBasket(seed, discovery, { target: 5 });
  assert.equal(all.length, 5);
  assert.ok(all.every((i) => i.gtin === null || lib.publicGtin(i.gtin)));
  assert.ok(!all.some((i) => i.name.startsWith("Medicina X")));
  assert.equal(all[3].gtin, "0751963311268", "sold by more stores first");
  const r = runFromDiscovery(discovery, all);
  assert.ok(r.offers.every((o) => o.itemSlug));
});

test("gas stations: matched by OSM reference, nearby ones only for review, the rest missing", () => {
  const els = [{ type: "node", id: 1, lat: 10, lon: -84 }, { type: "way", id: 2, center: { lat: 10.0005, lon: -84 } }, { type: "node", id: 3, lat: 9, lon: -83, tags: { name: "Nueva" } }];
  const places = [{ id: "p1", slug: "a", lat: "10", lng: "-84", status: "published" }];
  const g = fuelGap(els, places, new Map([["node/1", "p1"]]));
  assert.deepEqual(g.byRef, ["node/1"]);
  assert.equal(g.review[0].ref, "way/2");
  assert.deepEqual(g.missing.map((e) => e.id), [3]);
});

test("--catalog fills the missing catalogue rows of existing items (dir_normalize in JS)", async () => {
  assert.equal(loader.dirNormalize("Café TÍO Pelón 95% - 1000 g"), "cafe tio pelon 95 1000 g");
  const inserted = [];
  const db = {
    async select() { return [{ id: "a", slug: "arroz-1", gtin: null, name: "Arroz Ñ", presentation: "1 kg", price_catalog: null }, { id: "b", slug: "cafe-1", gtin: null, name: "Café", presentation: null, price_catalog: { item_id: "b" } }]; },
    async insert(table, rows) { inserted.push([table, rows]); return { ok: true }; },
  };
  const payloads = [{ storeId: "walmart", items: [{ slug: "arroz-1" }, { slug: "cafe-1" }], offers: [] }];
  const basket = [{ slug: "arroz-1", category: "granos", brand: "Tío" }, { slug: "cafe-1", category: "cafe" }];
  assert.deepEqual(await loader.backfillCatalog(payloads, basket, { db }), { missing: 1, inserted: 0 });
  assert.equal(inserted.length, 0);
  assert.deepEqual(await loader.backfillCatalog(payloads, basket, { db, apply: true }), { missing: 1, inserted: 1 });
  assert.deepEqual(inserted[0], ["price_catalog", [{ item_id: "a", brand: "Tío", category: "granos", aliases: [], search_norm: "arroz n 1 kg tio", source_id: "store_web" }]]);
});
