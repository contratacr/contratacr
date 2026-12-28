// Run: node --test scripts/directory/
// One list per business section (owner 2026-12-07): the category → section map (single source of truth), the merge of
// places with the old-model providers (dedupe + one ranking) and the migration script's pure helpers.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
const src = new URL("../../src/", import.meta.url);
registerHooks({
  resolve(s, c, next) {
    if (s.startsWith("@/")) {
      const base = new URL(s.slice(2), src);
      for (const ext of [".ts", "/index.ts"]) if (existsSync(new URL(base.href + ext))) return next(base.href + ext, c);
    }
    if (c.parentURL?.startsWith(src.href) && s.startsWith(".") && !/\.[a-z]+$/i.test(s)) return next(s + ".ts", c);
    return next(s, c);
  },
});
const { LEGACY_BUSINESS_CATEGORIES, businessLinksForCategory, legacyCategoriesForSection, sectionForCategory, legacyBusinessCategory } =
  await import("../../src/lib/directory/service-business-sections.ts");
const { PLACE_SECTIONS } = await import("../../src/lib/directory/place-verticals.ts");
const { mergedRowOfService } = await import("../../src/lib/directory/group-tree.ts");
const { getAllCategories } = await import("../../src/lib/data/categories.ts");
const { mergeSectionEntries, withoutDuplicatePros, phoneKey } = await import("../../src/lib/directory/section-merge.ts");
const { applyInput, summarize, categoryMap } = await import("./migrate-legacy-businesses.mjs");

const categories = new Map(getAllCategories().map((c) => [c.id, c]));
// Taxonomy 2026-12-09 (step 5): admin-created ids of the `categories` table (not in the code catalogue) that are businesses.
const DATABASE_ONLY = new Set(["cafeteria", "farmacia", "gasolinera", "gimnasio", "hotel", "hostel", "cabina", "airbnb", "pizzeria", "mariscos", "comida_asiatica", "comida_rapida"]);

test("every business category exists and points at a real section, vertical and kind", () => {
  for (const [id, m] of Object.entries(LEGACY_BUSINESS_CATEGORIES)) {
    assert.ok(categories.has(id) || DATABASE_ONLY.has(id), `category ${id}`);
    const section = PLACE_SECTIONS.find((s) => s.section === m.section);
    assert.ok(section, `section ${m.section}`);
    assert.equal(section.id, m.vertical, `${id}: vertical of ${m.section}`);
    if (m.kind) assert.ok(section.kinds.some((k) => k.value === m.kind), `${id}: kind ${m.kind}`);
  }
});

test("every shop of the old Comercios group is a business or linked to a section", () => {
  const comercios = getAllCategories().filter((c) => c.groupId === "comercios").map((c) => c.id);
  assert.ok(comercios.length >= 10);
  // A service that IS a type of shop (florists, medical equipment) has its row in the tree, and shows that type; the others, a link.
  const sections = PLACE_SECTIONS.map((s) => s.section);
  for (const id of comercios) { const row = mergedRowOfService(id, sections)?.row; assert.ok(businessLinksForCategory(id, "comercios").length > 0 || (row?.section && sections.includes(row.section)), `${id} has no section`); }
  assert.deepEqual(["floristeria", "venta_equipo_medico_dental"].map((id) => mergedRowOfService(id, sections)?.row.section), ["tiendas", "tiendas"]);
  assert.deepEqual(businessLinksForCategory("venta_sistemas_de_sonido", "comercios"), [{ section: "tiendas", direct: false, text: "audio" }]);
});

test("restaurantes_comida (the empty category page) now leads to restaurantes", () => {
  assert.deepEqual(businessLinksForCategory("restaurantes_comida", "comercios"), [{ section: "restaurantes", direct: true }]);
  assert.equal(sectionForCategory("restaurantes_comida"), "restaurantes");
  assert.equal(sectionForCategory("veterinaria"), "veterinarias");
  assert.equal(sectionForCategory("plomeria"), null);
  assert.deepEqual(legacyCategoriesForSection("veterinarias").sort(), ["tiendas_mascotas", "veterinaria"]);
  // Trades stay services: grooming and cakes to order only link to a section.
  assert.equal(sectionForCategory("peluqueria_canina"), null);
  assert.equal(sectionForCategory("panaderias"), null);
  assert.equal(legacyBusinessCategory("veterinaria"), "veterinaria");
  assert.equal(legacyBusinessCategory("plomeria"), null);
});

const place = (key, name, o = {}) => ({
  kind: "place", key: `p:${key}`, slug: key, name, status: "published", phone: o.phone ?? null,
  vertical: { id: "vet_pets", nameEs: "Veterinarias", nameEn: "Vets", pathEs: "veterinarias", pathEn: "vets" },
  address: { adminArea1: o.province ?? "San José", adminArea2: o.canton ?? "Escazú", adminArea3: null, locality: null },
  location: null, rating: { average: o.rating ?? null, count: o.count ?? 0 }, verificationLevel: o.level ?? "imported",
  openNow: null, open24h: false, attributes: {}, keywords: [], distanceKm: o.km ?? null,
  signals: { textScore: 0, localityRank: 0, ratingAvg: o.rating ?? null, reviewCount: o.count ?? 0, verificationStatus: null, completeness: 0.5, freshness: 0,
    createdAt: null, updatedAt: null, priceCrcNorm: null, ...(o.owner != null ? { ownerManaged: o.owner } : {}), ...(o.team != null ? { teamAdded: o.team } : {}) },
  ranking_reason: [],
});
const pro = (id, name, o = {}) => ({ id, businessName: name, fullName: "Persona", ratingAvg: o.rating ?? 0, reviewCount: o.count ?? 0,
  provinceName: o.province ?? "San José", cantonName: o.canton ?? "Escazú", whatsapp: o.phone ?? null, callPhone: null });
const keys = (entries) => entries.map((e) => e.key);

test("phoneKey keeps the last 8 digits", () => {
  assert.equal(phoneKey("+506 8888-1111"), "88881111");
  assert.equal(phoneKey("8888 1111"), "88881111");
  assert.equal(phoneKey("123"), null);
});

test("a provider that is already a place is listed once (link, phone, or same name in the same canton)", () => {
  const places = [place("patitas", "Veterinaria Patitas", { phone: "+506 2222 3333" }), place("dr-gato", "Dr. Gato", { canton: "Heredia" })];
  const pros = [pro("a", "Otra Vete", { phone: "2222-3333" }), pro("b", "Dr Gato", { canton: "Heredia" }), pro("c", "Dr. Gato", { canton: "Escazú" }), pro("d", "Linked"), pro("e", "Nueva")];
  assert.deepEqual(withoutDuplicatePros(pros, places, new Set(["d"])).map((p) => p.id), ["c", "e"]);
});

test("one ranking (777): owner-managed or team-added first, then data, then reviewed (weighted), then the rest", () => {
  const places = [
    place("plain", "Plain"),
    place("team", "Team", { team: true }),
    place("rated3", "Rated three", { rating: 3, count: 1 }),
    place("rated5", "Rated five many", { rating: 4.9, count: 40 }),
  ];
  const pros = [pro("old", "Old provider"), pro("oldrated", "Old provider rated", { rating: 5, count: 2 })];
  const ranked = keys(mergeSectionEntries(places, pros));
  // Owner 2026-12-21: managed profiles (an old provider keeps its own account) lead; inside each band reviews still order.
  assert.deepEqual(ranked, ["pro:oldrated", "p:team", "pro:old", "p:rated5", "p:rated3", "p:plain"]);
});

test("a chosen canton comes first, then the same order (managed before reviewed)", () => {
  const places = [place("far", "Far rated", { canton: "Cartago", rating: 5, count: 50 }), place("near", "Near plain", { canton: "Escazú" })];
  assert.deepEqual(keys(mergeSectionEntries(places, [pro("x", "Near pro", { canton: "Heredia" })], { adminArea2: "Escazú" })), ["p:near", "pro:x", "p:far"]);
});

test("a claimed place without the 670 signal still counts as owner-managed", () => {
  const places = [place("claimed", "Claimed", { level: "claimed" }), place("imported", "Imported")];
  assert.deepEqual(keys(mergeSectionEntries(places, [])), ["p:claimed", "p:imported"]);
});

test("migration script: the map comes from the single list; --apply only takes safe verdicts", () => {
  assert.deepEqual(categoryMap("veterinaria"), { veterinaria: { vertical: "vet_pets", kind: "veterinary" } });
  assert.equal(Object.keys(categoryMap()).length, Object.keys(LEGACY_BUSINESS_CATEGORIES).length);
  const row = (verdict) => ({ professional_id: "p1", category_id: "veterinaria", vertical: "vet_pets", kind: "veterinary", verdict, place_id: "pl1" });
  assert.deepEqual(applyInput(row("create")), { professionalId: "p1", categoryId: "veterinaria", vertical: "vet_pets", kind: "veterinary" });
  assert.equal(applyInput(row("match_phone")), null);
  assert.deepEqual(applyInput(row("match_phone"), { mergeMatches: true }).placeId, "pl1");
  assert.equal(applyInput(row("match_phone"), { mergeMatches: true }).matchMethod, "phone");
  for (const v of ["match_name_canton", "conflict_multiple", "conflict_claimed", "conflict_name", "skipped_hidden", "already_confirmed"])
    assert.equal(applyInput(row(v), { mergeMatches: true }), null, v);
  assert.equal(applyInput(row("create"), { unclaimed: true }).grantOwner, false);
  const blocked = { ...row("create"), detail: { reviewsBlocked: 1 } };
  assert.equal(applyInput(blocked), null, "reviews that cannot move need a person");
  assert.equal(applyInput(blocked, { includeBlockedReviews: true }).professionalId, "p1");
  const s = summarize([{ ...row("create"), detail: { reviews: 2, reviewsBlocked: 1, photos: 3 } }, { ...row("already_confirmed"), detail: {} }]);
  assert.deepEqual(s.veterinaria, { total: 2, create: 1, already_confirmed: 1, reviews: 2, reviewsBlocked: 1, photos: 3 });
});

test("a service search is one list: reviewed first, then the ones with an account, then the rest (owner 2026-12-26)", async () => {
  const { mergeServiceBusinesses } = await import("../../src/lib/directory/section-merge.ts");
  const biz = (slug, o = {}) => ({ kind: "place", key: `p:${slug}`, slug, name: slug, phone: o.phone ?? null, keywords: [], address: { adminArea2: "Orotina" }, verificationLevel: o.level ?? "unverified",
    signals: { ratingAvg: o.rating ?? null, reviewCount: o.reviews ?? 0, completeness: 0, ownerManaged: !!o.level } });
  const pro = (id, o = {}) => ({ id, fullName: id, cantonName: "Orotina", ratingAvg: o.rating ?? null, reviewCount: o.reviews ?? 0, whatsapp: o.phone ?? null });
  const pros = [pro("con-resenas", { rating: 4.9, reviews: 10 }), pro("sin-resenas", { phone: "8888-1111" })];
  const places = [biz("nadie"), biz("reclamado", { level: "claimed" }), biz("cinco", { rating: 5, reviews: 40 }), biz("repetido", { phone: "+506 88881111" })];
  const names = (r) => r.entries.map((e) => (e.kind === "pro" ? e.pro.id : e.item.slug));
  const one = mergeServiceBusinesses(pros, pros, places, true);
  assert.deepEqual(names(one), ["cinco", "con-resenas", "sin-resenas", "reclamado"]);
  assert.deepEqual(one.tail.map((i) => i.slug), ["nadie"]);
  // Late, or in another order: the professionals on screen do not move.
  const late = mergeServiceBusinesses(pros, pros, places, false);
  assert.deepEqual(names(late), ["con-resenas", "sin-resenas"]);
  assert.deepEqual(late.tail.map((i) => i.slug), ["nadie", "reclamado", "cinco"]);
});
