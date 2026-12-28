// Una tarjeta por cadena en los resultados (dueño, 27-dic-2026: tres "Pizza Hut" seguidas parecían un error).
// Sin servidor ni base: la regla (src/lib/directory/chains.ts) y la lista completa por páginas sobre un SQLite con el
// esquema de la copia D1, con y sin los conteos que solo da esa copia.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { readSource } from "../../scripts/directory/_alias.mjs";
readSource();
const { asksForChain, chainHref, chainLine, chainListId, chainOf, foldChains } = await import("../../src/lib/directory/chains.ts");
const { KNOWN_CHAINS } = await import("../../src/lib/directory/known-chains.ts");
const { D1_SCHEMA, dirNormalize, encodePlace } = await import("../../src/lib/directory/d1/encode.ts");
const { facetsFromCopy, searchFromCopy } = await import("../../src/lib/directory/d1/read.ts");

const place = (slug, name, brand, x = {}) => ({ slug, name, vertical: { id: x.v ?? "restaurant" }, attributes: { ...(brand ? { brand } : {}), ...(x.kind ? { kind: x.kind } : {}), ...(x.chain ? { chain: x.chain } : {}) } });
const fold = (places, search = {}, open) => foldChains(places, (p) => p, search, open);
const shape = (r) => r.rows.map((f) => [f.row.slug, ...f.branches.map((b) => b.slug)]);

test("la que salía primero se queda en su lugar y las demás van debajo, en su orden", () => {
  const list = [place("a", "Soda Lila"), place("ph1", "Pizza Hut", "Pizza Hut"), place("b", "Roma"), place("ph2", "Pizza Hut Santa Ana", "Pizza Hut"), place("ph3", "Pizza Hut", null, { chain: "Pizza Hut" })];
  assert.deepEqual(shape(fold(list)), [["a"], ["ph1", "ph2", "ph3"], ["b"]]);
});

test("el mismo nombre sin marca no es una cadena, ni la misma marca en otra clase de negocio", () => {
  assert.deepEqual(shape(fold([place("a", "Soda La Central"), place("b", "Soda La Central")])), [["a"], ["b"]]);
  assert.deepEqual(shape(fold([place("a", "Delta", "Delta", { v: "convenience" }), place("b", "Delta", "Delta", { v: "restaurant" })])), [["a"], ["b"]]);
  assert.deepEqual(shape(fold([place("s", "BAC", "BAC", { v: "banking", kind: "bank" }), place("c", "BAC", "BAC", { v: "banking", kind: "atm" })])), [["s"], ["c"]], "un cajero no es una sucursal");
});

test("gasolineras y talleres: la marca es lo que venden; solo se juntan las que además se llaman igual", () => {
  const f = (slug, name) => place(slug, name, "Delta", { v: "fuel" });
  assert.deepEqual(shape(fold([f("a", "Delta"), f("b", "Servicentro Delta San Rafael"), f("c", "Delta"), f("d", "Bomba Los Ángeles")])), [["a", "c"], ["b"], ["d"]]);
});

test("un nombre que no dice la marca (siglas) junta las que se llaman así", () => {
  const b = (slug, name) => place(slug, name, "Banco del Valle Azul", { v: "banking" });
  assert.deepEqual(shape(fold([b("a", "BVA"), b("b", "BVA"), b("c", "Banco del Valle Azul")])), [["a", "b"], ["c"]]);
});

// Así están en producción: sin marca ni cadena en la ficha (27-dic-2026, las tres "Pizza Hut" de Santa Ana).
test("sin marca en la ficha: solo el nombre exacto de una cadena de la lista, en su tipo de negocio", () => {
  const p = (slug, name, v) => place(slug, name, null, { v });
  assert.deepEqual(shape(fold([p("a", "Pizza Hut"), p("b", "PIZZA HUT"), p("c", "Pizza Huts"), p("d", "Pizza Hut del Barrio")])), [["a", "b"], ["c"], ["d"]], "parecido no basta");
  assert.deepEqual(shape(fold([p("a", "Sucre", "pharmacy"), p("b", "Sucre", "cafe_bar"), p("c", "Farmacia Sucre", "pharmacy")])), [["a", "c"], ["b"]], "otro tipo de negocio no es la cadena");
  assert.deepEqual(shape(fold([p("a", "La Terraza"), p("b", "La Terraza"), p("c", "Pizza Express"), p("d", "Pizza Express")])), [["a"], ["b"], ["c"], ["d"]]);
  assert.deepEqual(shape(fold([p("a", "BCR", "banking"), p("b", "Banco de Costa Rica", "banking"), p("c", "Cajero automático BCR", "banking")])), [["a", "b"], ["c"]]);
  assert.deepEqual(shape(fold([p("a", "Pizza Hut"), place("b", "Pizza Hut Santa Ana", "Pizza Hut"), place("c", "Pizza Hut", null, { chain: "Pizza Hut" })])), [["a", "b", "c"]], "con y sin marca, la misma cadena");
  const two = [p("a", "McDonald's"), p("b", "McDonald's")];
  assert.deepEqual(shape(fold(two)), [["a", "b"]]);
  assert.deepEqual(shape(fold(two, { q: "mcdonalds" })), [["a"], ["b"]]);
});

test("la lista de cadenas: nombres como los guarda la base, sin repetir en un mismo tipo de negocio", () => {
  const seen = new Map();
  for (const [id, [kinds, names]] of Object.entries(KNOWN_CHAINS)) for (const n of names.split("|")) {
    assert.equal(dirNormalize(n), n, id);
    for (const v of kinds.split(" ")) { assert.equal(seen.get(`${v}:${n}`), undefined, `${id}: ${v}:${n}`); seen.set(`${v}:${n}`, id); }
  }
});

test("al buscar la cadena por su nombre, o con el filtro de marca, salen todas por separado", () => {
  const list = [place("a", "McDonald's", "McDonald's"), place("b", "McDonald's", "McDonald's")];
  for (const q of ["McDonald's", "mcdonalds", "McDonald's Heredia"]) {
    const r = fold(list, { q });
    assert.deepEqual(shape(r), [["a"], ["b"]], q);
    assert.ok(r.rows.every((f) => f.asked && chainLine(f, { x: 1 }, true) === null));
  }
  const hut = chainOf(place("a", "Pizza Hut", "Pizza Hut"));
  assert.equal(asksForChain(hut, { q: "PIZZA HUT santa ana" }), true);
  assert.equal(asksForChain(hut, { q: "pizza" }), false);
  assert.equal(asksForChain(hut, { brand: "kfc,pizza-hut" }), true);
  assert.equal(asksForChain(hut, {}), false);
});

test("el renglón nunca dice un número que nadie contó", () => {
  const [two] = fold([place("a", "KFC", "KFC"), place("b", "KFC", "KFC")]).rows, [one] = fold([place("a", "KFC", "KFC")]).rows, [none] = fold([place("a", "Roma")]).rows;
  assert.deepEqual(chainLine(two, null, true), { total: 2 });
  assert.deepEqual(chainLine(two, null, false), { total: null }, "faltan páginas y no hay conteo");
  assert.deepEqual(chainLine(two, { "restaurant:kfc": 5 }, false), { total: 5 });
  assert.deepEqual(chainLine(two, { "restaurant:kfc": 5 }, true), { total: 2 }, "con la lista completa valen las que se ven");
  assert.deepEqual(chainLine(one, { "restaurant:kfc": 5 }, false), { total: 5 }, "las otras vienen en otra página");
  for (const [f, counts, done] of [[one, {}, false], [one, null, false], [one, null, true], [none, {}, false]]) assert.equal(chainLine(f, counts, done), null);
});

test("el enlace a todas conserva el lugar y los filtros", () => {
  assert.equal(chainHref("/en/restaurantes?q=pizza&province=San+Jos%C3%A9&openNow=1&cursor=x", "Pizza Hut"), "/en/restaurantes?q=Pizza+Hut&province=San+Jos%C3%A9&openNow=1&vista=lista");
  assert.equal(chainListId("restaurantes", { b: "1", a: "2" }), chainListId("restaurantes", { a: "2", b: "1" }));
});

// ---------------------------------------------------------------- la lista por páginas
const NOW = Date.parse("2026-12-27T18:00:00Z");
function copy() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../../cloudflare/d1/directorio/migrations/0001_directory.sql", import.meta.url), "utf8"));
  const put = (table, row) => db.prepare(`insert or replace into ${table}(${Object.keys(row).join(",")}) values(${Object.keys(row).map(() => "?").join(",")})`).run(...Object.values(row));
  for (const [k, v] of Object.entries({ schema: D1_SCHEMA, complete: "1", source: "x", fresh_at: String(NOW) })) put("state", { k, v });
  const add = (i, name, brand, canton) => {
    const e = encodePlace({ slug: `p-${String(i).padStart(3, "0")}`, name, vertical: { id: "restaurant", nameEs: "Restaurantes", nameEn: "Restaurants", pathEs: "restaurantes", pathEn: "restaurants" },
      address: { adminArea1: "San José", adminArea2: canton, adminArea3: null, locality: null, line: `Calle ${i}` }, phone: null, lat: 9.9, lng: -84.1, precision: "exact", ratingAvg: 4 + (i % 9) / 10, ratingCount: i % 7,
      level: "unverified", attributes: { cuisines: ["pizza"], ...(brand ? { brand } : {}) }, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", hasWebsite: false, hasPhoto: false, hasContactLink: false,
      ownerManaged: false, teamAdded: false, reservations: false, offers: [], hours: [], menuPrice: null, menuInfo: null });
    put("place", { ...e.row, seen: 0 }); put("card", { slug: e.slug, j: e.card });
  };
  for (let i = 0; i < 75; i++) {
    const [name, brand] = i % 9 === 0 ? ["Pizza Hut", i % 2 ? "Pizza Hut" : null] : i % 11 === 0 ? ["Papa Johns", null] : i === 40 ? ["Solo Una", "Solo Una"] : i % 13 === 0 ? ["Pizza La Central", null] : [`Pizzería ${i}`, null];
    add(i, name, brand, i % 5 ? "Santa Ana" : "Escazú");
  }
  const statement = (sql, params = []) => ({ sql, params, bind: (...v) => statement(sql, v) });
  return { prepare: statement, batch: async (list) => list.map((s) => ({ results: db.prepare(s.sql).all(...s.params) })) };
}
const o = { now: NOW, source: "x", maxAgeMs: 1000 };

/** Lo que hacen places-section-home.tsx, more-places.tsx e infinite-more.tsx con cada página. */
async function walk(db, args, counted) {
  const facets = await facetsFromCopy(db, args, o), counts = counted ? facets.facets.options.chains : null;
  const cards = [], open = new Map();
  let cursor = null, pages = 0;
  do {
    const r = await searchFromCopy(db, { ...args, p_cursor: cursor, p_limit: 20 }, o);
    cursor = r.nextCursor; pages++;
    const { rows, joined } = foldChains(r.items, (p) => p, { q: args.p_q }, new Set(open.keys()));
    for (const f of rows) {
      const card = { slug: f.row.slug, key: f.chain?.key, line: chainLine(f, counts, !cursor), under: f.branches.map((b) => b.slug) };
      cards.push(card);
      if (card.line) open.set(f.chain.key, card);
    }
    for (const j of joined) open.get(j.key).under.push(j.place.slug);
  } while (cursor);
  return { total: facets.total, cards, pages };
}
const everything = async (db, args) => { const out = []; let cursor = null; do { const r = await searchFromCopy(db, { ...args, p_cursor: cursor, p_limit: 50 }, o); out.push(...r.items.map((x) => x.slug)); cursor = r.nextCursor; } while (cursor); return out; };

for (const [name, extra] of [["mejor calificados", { p_sort: "best_rated" }], ["relevancia con texto", { p_sort: "relevance", p_q: "pizza" }], ["distancia", { p_sort: "distance", p_lat: 9.93, p_lng: -84.08 }], ["un cantón", { p_sort: "best_rated", p_filters: { canton: ["Santa Ana"] } }]]) {
  test(`por páginas (${name}): ni se pierde ni se repite un negocio y cada cadena tiene una tarjeta con su número exacto`, async () => {
    const db = copy(), args = { p_vertical: "restaurantes", p_filters: {}, ...extra };
    const all = await everything(db, args), { cards, total, pages } = await walk(db, args, true);
    const shown = cards.flatMap((c) => [c.slug, ...c.under]);
    assert.ok(pages > 2);
    assert.equal(shown.length, total, "el conteo es el de los negocios de la lista");
    assert.deepEqual([...shown].sort(), [...all].sort());
    assert.deepEqual(cards.map((c) => c.slug), all.filter((s) => cards.some((c) => c.slug === s)), "el orden no cambia");
    const chains = cards.filter((c) => c.key);
    assert.equal(new Set(chains.map((c) => c.key)).size, chains.length, "una tarjeta por cadena");
    for (const c of chains) assert.equal(c.line?.total ?? 1, c.under.length + 1, c.key);
    assert.ok(cards.filter((c) => c.under.length).every((c) => all.indexOf(c.slug) < Math.min(...c.under.map((s) => all.indexOf(s)))), "la principal es la que salía primero");
  });
}

test("sin los conteos de la copia (responde Supabase) tampoco se pierde ni se repite nada", async () => {
  const db = copy(), args = { p_vertical: "restaurantes", p_filters: {}, p_sort: "best_rated" };
  const all = await everything(db, args), { cards } = await walk(db, args, false);
  assert.deepEqual(cards.flatMap((c) => [c.slug, ...c.under]).sort(), [...all].sort());
  for (const c of cards) if (c.line?.total != null) assert.equal(c.line.total, c.under.length + 1);
});
