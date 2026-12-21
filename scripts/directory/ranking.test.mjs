// Run: node --test scripts/directory/
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
const root = new URL("../../src/lib/", import.meta.url).href;
registerHooks({ resolve(s, c, next) { return next(c.parentURL?.startsWith(root) && s.startsWith(".") && !/\.[a-z]+$/i.test(s) ? s + ".ts" : s, c); } });
const { rankDirectory, textMatchScore, freshnessBucket, profileCompleteness, normalizeText, listingBand, nearBand } = await import("../../src/lib/directory/ranking.ts");

const now = new Date("2026-11-16T00:00:00Z");
const ids = (r) => r.map((x) => x.item.id);

test("text match beats locality, locality beats rating", () => {
  const items = [
    { id: "c", kind: "place", name: "Soda Tica", adminArea2: "Escazu", ratingAvg: 5, reviewCount: 50 },
    { id: "b", kind: "place", name: "Soda Tica Centro", adminArea2: "Escazu", ratingAvg: 3, reviewCount: 2 },
    { id: "a", kind: "place", name: "Soda Tica", adminArea2: "Cartago", ratingAvg: 5, reviewCount: 50 },
    { id: "d", kind: "place", name: "Otro", keywords: ["soda tica"], adminArea2: "Escazu", ratingAvg: 5, reviewCount: 99 },
  ];
  const r = rankDirectory(items, { text: "soda tica", adminArea2: "Escazú", now });
  assert.deepEqual(ids(r), ["c", "a", "b", "d"]);
  assert.ok(r[0].ranking_reason.includes("text_exact") && r[0].ranking_reason.includes("locality_canton"));
});

test("rating uses compareByRating (credibility prior)", () => {
  const items = [
    { id: "few", kind: "place", ratingAvg: 5, reviewCount: 1 },
    { id: "many", kind: "place", ratingAvg: 4.8, reviewCount: 100 },
  ];
  assert.deepEqual(ids(rankDirectory(items, { sort: "rating", now })), ["many", "few"]);
});

test("completeness then freshness (listings only) then id", () => {
  const base = { ratingAvg: 4, reviewCount: 10 };
  const items = [
    { id: "z", kind: "listing", ...base, completeness: 0.5, publishedAt: "2026-11-15" },
    { id: "y", kind: "listing", ...base, completeness: 0.9, publishedAt: "2025-01-01" },
    { id: "x", kind: "listing", ...base, completeness: 0.9, publishedAt: "2026-11-10" },
    { id: "w", kind: "listing", ...base, completeness: 0.9, publishedAt: "2026-11-10" },
  ];
  assert.deepEqual(ids(rankDirectory(items, { now })), ["w", "x", "y", "z"]);
  const places = [{ id: "b", kind: "place", updatedAt: "2026-11-15" }, { id: "a", kind: "place", updatedAt: "2020-01-01" }];
  assert.equal(freshnessBucket(places[0], now), 0);
  assert.deepEqual(ids(rankDirectory(places, { now })), ["a", "b"]);
});

test("freshness is capped", () => {
  assert.equal(freshnessBucket({ id: "1", kind: "listing", publishedAt: "2026-11-16" }, now), 3);
  assert.equal(freshnessBucket({ id: "1", kind: "listing", publishedAt: "2026-10-30" }, now), 2);
  assert.equal(freshnessBucket({ id: "1", kind: "listing", publishedAt: "2020-01-01" }, now), 0);
  // Editing (updatedAt) never refreshes a listing: only the publication date counts.
  assert.equal(freshnessBucket({ id: "1", kind: "listing", publishedAt: "2020-01-01", updatedAt: "2026-11-16" }, now), 0);
});

test("price sorts with nulls last", () => {
  const items = [
    { id: "n", kind: "listing" },
    { id: "hi", kind: "listing", priceCrcNorm: 9_000_000 },
    { id: "lo", kind: "listing", priceCrcNorm: 4_000_000 },
  ];
  assert.deepEqual(ids(rankDirectory(items, { sort: "priceAsc", now })), ["lo", "hi", "n"]);
  const d = rankDirectory(items, { sort: "priceDesc", now });
  assert.deepEqual(ids(d), ["hi", "lo", "n"]);
  assert.ok(d[0].ranking_reason.includes("price_desc") && d[2].ranking_reason.includes("price_missing"));
});

test("distance and newest", () => {
  const items = [
    { id: "far", kind: "place", distanceKm: 9, createdAt: "2026-01-01" },
    { id: "near", kind: "place", distanceKm: 1, createdAt: "2025-01-01" },
    { id: "nod", kind: "place", createdAt: "2026-06-01" },
  ];
  assert.deepEqual(ids(rankDirectory(items, { sort: "distance", now })), ["near", "far", "nod"]);
  assert.deepEqual(ids(rankDirectory(items, { sort: "newest", now })), ["nod", "far", "near"]);
});

test("helpers", () => {
  assert.equal(normalizeText("  Café-Ñoño "), "cafe nono");
  assert.equal(textMatchScore("cafe", { name: "Café Tico" }), 2);
  assert.equal(textMatchScore("", { name: "x" }), 0);
  assert.equal(profileCompleteness({ id: "1", kind: "place", completenessFields: { a: "x", b: "", c: [1], d: null } }), 0.5);
});

test("ignores payment-like fields: input extras do not alter order", () => {
  const a = { id: "a", kind: "place", ratingAvg: 4, reviewCount: 5, isFeatured: false, tier: "free" };
  const b = { id: "b", kind: "place", ratingAvg: 4, reviewCount: 5, isFeatured: true, tier: "gold" };
  assert.deepEqual(ids(rankDirectory([b, a], { now })), ["a", "b"]);
});

// Owner 2026-12-07: reviewed first (weighted by count), then owner-managed / team-added, then the rest; place first.
test("default order (777): owner-managed or team-added first, then reviewed, then the rest", () => {
  const items = [
    { id: "plain", kind: "place" },
    { id: "team", kind: "place", teamAdded: true },
    { id: "owner", kind: "place", ownerManaged: true },
    { id: "three", kind: "place", ratingAvg: 3, reviewCount: 1 },
  ];
  assert.deepEqual(items.map(listingBand), [2, 1, 1, 0]);
  const r = rankDirectory(items, { now });
  assert.deepEqual(ids(r), ["owner", "team", "three", "plain"]);
  assert.ok(r[0].ranking_reason.includes("owner_managed") && r[1].ranking_reason.includes("team_added"));
});

test("best rated: a real 3-star review beats the 4.0 prior of a place without reviews", () => {
  const items = [{ id: "none", kind: "place", ownerManaged: true }, { id: "three", kind: "place", ratingAvg: 3, reviewCount: 1 }];
  assert.deepEqual(ids(rankDirectory(items, { sort: "rating", now })), ["three", "none"]);
});

test("around a point: distance bands first, then the same order", () => {
  assert.deepEqual([1, 2, 4, 9, 20, 30, null].map(nearBand), [0, 0, 1, 2, 3, 4, 9]);
  const items = [
    { id: "far-rated", kind: "place", distanceKm: 12, ratingAvg: 5, reviewCount: 30 },
    { id: "near-plain", kind: "place", distanceKm: 1.5 },
    { id: "near-rated", kind: "place", distanceKm: 1.9, ratingAvg: 4, reviewCount: 2 },
  ];
  assert.deepEqual(ids(rankDirectory(items, { now })), ["near-rated", "near-plain", "far-rated"]);
});

// Owner 2026-12-21 («no alfabético», migration 777): quality before the alphabet; digits never lead.
const { trustBand, dataScore, nonLetterName } = await import("../../src/lib/directory/ranking.ts");
const noData = (id, name) => ({ id, kind: "place", name, reviewCount: 0, completeness: 0.3333 });

test("best_rated without reviews: data first, digit names after lettered ones, never A-Z", () => {
  const items = [
    noData("p:0-estres", "0 Estrés"),
    noData("p:2-chingones", "2 Chingones"),
    { ...noData("p:zeta", "Zeta Soda"), dataScore: 7 },
    { ...noData("p:mar", "Mar Azul"), dataScore: 4 },
    noData("p:abuela", "Casa de la Abuela"),
  ];
  for (const sort of ["rating", "relevance"]) {
    assert.deepEqual(ids(rankDirectory(items, { sort, now })), ["p:zeta", "p:mar", "p:abuela", "p:0-estres", "p:2-chingones"], sort);
  }
});

test("relevance: verified / owner-managed / team-added first, then data score, then reviews", () => {
  const items = [
    { id: "reviewed", kind: "place", name: "Reseñada", ratingAvg: 5, reviewCount: 20 },
    { id: "photo", kind: "place", name: "Con foto", dataScore: 9 },
    { id: "owner", kind: "place", name: "Del dueño", ownerManaged: true },
    { id: "verified", kind: "place", name: "Verificada", verificationStatus: "verified", dataScore: 3 },
  ];
  assert.deepEqual(ids(rankDirectory(items, { now })), ["verified", "owner", "photo", "reviewed"]);
  // «Mejor calificados» keeps its promise: reviewed first, then the managed band, then data.
  assert.deepEqual(ids(rankDirectory(items, { sort: "rating", now })), ["reviewed", "verified", "owner", "photo"]);
});

test("relevance: the chosen place and distance bands still come before quality", () => {
  const items = [
    { id: "far-rich", kind: "place", name: "Lejos", adminArea2: "Cartago", dataScore: 10, ownerManaged: true },
    { id: "here-bare", kind: "place", name: "Aquí", adminArea2: "Oreamuno" },
  ];
  assert.deepEqual(ids(rankDirectory(items, { adminArea2: "Oreamuno", now })), ["here-bare", "far-rich"]);
  const near = [
    { id: "near", kind: "place", name: "Cerca", distanceKm: 1 },
    { id: "far", kind: "place", name: "Lejos", distanceKm: 30, dataScore: 10 },
  ];
  assert.deepEqual(ids(rankDirectory(near, { now })), ["near", "far"]);
});

test("distance, price and newest: equal keys fall to data, then lettered names", () => {
  const items = [
    { id: "a1", kind: "place", name: "1 Sabor", distanceKm: 2, priceCrcNorm: 100, createdAt: "2026-12-01", dataScore: 3 },
    { id: "b2", kind: "place", name: "Bueno", distanceKm: 2, priceCrcNorm: 100, createdAt: "2026-12-01", dataScore: 3 },
    { id: "c3", kind: "place", name: "Casa", distanceKm: 2, priceCrcNorm: 100, createdAt: "2026-12-01", dataScore: 7 },
  ];
  for (const sort of ["distance", "priceAsc", "priceDesc"]) assert.deepEqual(ids(rankDirectory(items, { sort, now })), ["c3", "b2", "a1"], sort);
  assert.deepEqual(ids(rankDirectory(items, { sort: "newest", now })), ["b2", "c3", "a1"]);
});

test("helpers: trustBand, dataScore, nonLetterName", () => {
  assert.equal(trustBand({ id: "x", kind: "place", teamAdded: true }), 0);
  assert.equal(trustBand({ id: "x", kind: "place" }), 1);
  assert.equal(dataScore({ id: "x", kind: "place", dataScore: null }), 0);
  assert.equal(nonLetterName({ name: "205 Urban Grill" }), 1);
  assert.equal(nonLetterName({ name: "!!!" }), 1);
  assert.equal(nonLetterName({ name: "¡Ñandú!" }), 0);
  assert.equal(nonLetterName({ name: "Éxito" }), 0);
});

test("778: equal data is not A-Z by name (random slug suffix decides, then the id)", () => {
  const items = [
    { ...noData("p:azuleo-c0ffee", "Azulëo"), dataScore: 6 },
    { ...noData("p:casa-huerta-00a1b2", "Casa Huerta"), dataScore: 6 },
    { ...noData("p:zeta-0000ff", "Zeta"), dataScore: 6 },
  ];
  assert.deepEqual(ids(rankDirectory(items, { sort: "rating", now })), ["p:zeta-0000ff", "p:casa-huerta-00a1b2", "p:azuleo-c0ffee"]);
});
