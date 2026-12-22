import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "playwright/test";
import { ALL_CATEGORIES } from "../../src/lib/data/categories";
import { PLACE_SUBCATEGORIES } from "../../src/lib/directory/place-subcategories";
import { normalizeCategoryGroupId, sortCategoryGroups } from "../../src/lib/data/categories";
import { PICKER_BUSINESS_GROUP, pickerGroups } from "../../src/lib/directory/picker-groups";
import { businessIdsForView, isBusinessServiceId, LEGACY_BUSINESS_CATEGORIES } from "../../src/lib/directory/service-business-sections";
import { verticalName } from "../../src/lib/directory/section-name";
import { DIRECTORY_SECTION_LABELS } from "../../src/lib/search/directory-search";
import { PLACE_SECTIONS } from "../../src/lib/directory/place-verticals";
import { DUPLICATE_SERVICE_IDS, firstLevelPlaces, GROUP_TREE, SECTION_LABELS, serviceDivisions, TREE_VIEWS, treeServicePlace, treeGroupOfService, treeGroupServiceIds, treeLinkHref, treeLinkLabel, treeSectionPlace } from "../../src/lib/directory/group-tree";

// Group tree (taxonomy study 2026-12-09, rollout step 2; src/lib/directory/group-tree.ts). No browser: every service id
// (code catalogue + the admin categories of the database), every place section and every place subcategory lands EXACTLY
// ONCE, links resolve and the owner decisions of 2026-12-09 hold.

// The visible service catalogue of production (public GET /api/categories/approved, 2026-12-21): refresh it with
// `node scripts/directory/categorias-doc.mjs --catalogo` when the admin approves a category, and place the new id in the tree.
const CATALOGUE: readonly { id: string; label: string; labelEn: string; groupId: string }[] = JSON.parse(readFileSync(path.join(__dirname, "../fixtures/catalogo-servicios.json"), "utf8"));
const DB_SERVICE_IDS: readonly string[] = [...CATALOGUE.map((c) => c.id), ...Object.keys(DUPLICATE_SERVICE_IDS)];
const SECTIONS = PLACE_SECTIONS.map((s) => s.section as string);
/** As served today: every section but Salud (its opticians view stays). */
const PUBLIC_SECTIONS = SECTIONS.filter((s) => s !== "salud");

const counts = (list: readonly string[]) => list.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>());
function once(label: string, expected: readonly string[], listed: readonly string[]) {
  const n = counts(listed);
  expect(expected.filter((x) => !n.has(x)), `${label} missing from the tree`).toEqual([]);
  expect([...n].filter(([, k]) => k > 1).map(([x]) => x), `${label} listed twice`).toEqual([]);
  expect([...n.keys()].filter((x) => !expected.includes(x)), `${label} unknown`).toEqual([]);
}
const categories = GROUP_TREE.flatMap((g) => g.categories.map((c) => ({ ...c, group: g.id })));

test("21 groups with unique ids, deterministic order (services first, then the place groups)", () => {
  const ids = GROUP_TREE.map((g) => g.id);
  expect(ids).toHaveLength(21);
  expect(new Set(ids).size).toBe(21);
  expect(ids[0]).toBe("hogar");
  expect(ids.indexOf("comer")).toBeGreaterThan(ids.indexOf("hogar"));
  for (const id of ["comer", "dinero", "servicios-publicos", "agricultura", "comercios"]) expect(ids, id).toContain(id);
});

test("every live service id lands exactly once; duplicates resolve to their live id", () => {
  const all = [...new Set([...ALL_CATEGORIES.map((c) => c.id), ...DB_SERVICE_IDS])];
  once("service", all.filter((id) => !(id in DUPLICATE_SERVICE_IDS)), categories.flatMap((c) => c.services ?? []));
  for (const [duplicate, live] of Object.entries(DUPLICATE_SERVICE_IDS)) {
    expect(all, duplicate).toContain(duplicate);
    expect(treeServicePlace(duplicate)?.category.key, duplicate).toBe(treeServicePlace(live)?.category.key);
    expect(treeServicePlace(live), live).not.toBeNull();
  }
});

test("every place section lands exactly once", () => {
  once("section", PLACE_SECTIONS.map((s) => s.section), categories.flatMap((c) => (c.section ? [c.section] : [])));
});

test("every place subcategory lands exactly once and every link resolves", () => {
  const links = categories.flatMap((c) => [...(c.link && !TREE_VIEWS[c.link] ? [c.link] : []), ...(c.subcategories ?? [])]);
  once("subcategory", PLACE_SUBCATEGORIES.map((s) => s.key), links);
  for (const c of categories) if (c.link) expect(!!treeLinkHref(c.link) && !!treeLinkLabel(c.link), c.link).toBe(true);
});

test("category keys are unique, one icon per service-only category", () => {
  expect(new Set(categories.map((c) => c.key)).size).toBe(categories.length);
  for (const c of categories) expect(!!(c.icon || c.section || c.link), c.key).toBe(true);
  const icons = categories.flatMap((c) => (c.icon ? [c.icon] : []));
  expect(new Set(icons).size, "one icon per category").toBe(icons.length);
});

test("owner decisions 2026-12-09", () => {
  for (const s of ["restaurantes", "cafes", "supermercados", "pulperias", "mercados-y-carnicerias"]) expect(treeSectionPlace(s)?.group.id, s).toBe("comer");
  expect(treeGroupOfService("masajes")).toBe("belleza");
  expect(treeGroupOfService("optica_lentes")).toBe("comercios");
  expect(treeLinkHref("salud:opticas")).toBe("/salud?kind=optician");
  expect(treeGroupOfService("casa_de_empenos")).toBe("dinero");
  expect(treeGroupOfService("gestoria_tramites")).toBe("servicios-publicos");
  expect(treeGroupServiceIds("agricultura", DB_SERVICE_IDS.map((id) => ({ id }))).length).toBeGreaterThanOrEqual(10);
});

test("an admin category outside the tree keeps its database group (aliases resolved)", () => {
  expect(treeGroupOfService("nuevo_servicio_x", "hogar")).toBe("hogar");
  expect(treeGroupOfService("nuevo_servicio_x", "bienestar")).toBe("salud");
  expect(treeGroupServiceIds("salud", [{ id: "nuevo_servicio_x", groupId: "bienestar" }, { id: "psicologia" }])).toEqual(["psicologia", "nuevo_servicio_x"]);
});

// ─── Owner rule 2026-12-21: a business type is one first-level category, a service lives in a division, never one list. ───

const plain = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/\s+/).map((w) => w.replace(/(es|s)$/, "")).join(" ");
const viewOf = (href: string) => { const [p, q = ""] = href.split("?"); return { section: p.slice(1), filters: Object.fromEntries(new URLSearchParams(q)) as Record<string, string> }; };

test("every visible service is in exactly one division of every menu, also when its category has a business section", () => {
  const services = CATALOGUE.map((c) => c.id).filter((id) => !isBusinessServiceId(id));
  once("division", services, serviceDivisions(CATALOGUE).flatMap((d) => d.services));
  // The services a business section used to hide.
  const listed = new Set(serviceDivisions(CATALOGUE).flatMap((d) => d.services));
  for (const id of ["mecanica", "entrenamiento_personal", "lavado_vehiculos", "transporte_privado", "detailing", "muebles", "peluqueria", "yoga"]) expect(listed.has(id), id).toBe(true);
  // Placed by hand, not by the fallback of an admin category approved later.
  expect(services.filter((id) => !treeServicePlace(id)), "services without a category in the tree").toEqual([]);
  for (const d of serviceDivisions(CATALOGUE)) { expect(d.label, d.id).not.toBeNull(); expect(d.services.length, `${d.id} has one service: fold it`).toBeGreaterThan(1); }
});

test("every business section and view is one first-level category", () => {
  const places = firstLevelPlaces(PUBLIC_SECTIONS);
  expect(new Set(places.map((p) => p.href)).size).toBe(places.length);
  const sections = new Set(places.map((p) => p.section));
  expect(PUBLIC_SECTIONS.filter((s) => !sections.has(s))).toEqual([]);
  expect(places.map((p) => p.href)).toContain("/salud?kind=optician");
  expect(firstLevelPlaces([])).toEqual([]);
});

test("accounts of a business type are listed by a first-level category: their section page has them (section-accounts.ts)", () => {
  const views = firstLevelPlaces(PUBLIC_SECTIONS).map((p) => viewOf(p.href));
  const covered = new Set(views.flatMap((v) => businessIdsForView(v.section, v.filters)));
  expect(Object.keys(LEGACY_BUSINESS_CATEGORIES).filter((id) => !covered.has(id))).toEqual([]);
  // A type filter lists only its own type.
  expect(businessIdsForView("cafes", { kind: "bar,pub" })).toEqual([]);
  expect(businessIdsForView("cafes", { kind: "bakery,pastry,ice_cream" })).toEqual(["panaderia"]);
  expect(businessIdsForView("restaurantes", { cuisine: "mariscos" })).toEqual(["mariscos"]);
});

test("service pickers: the same divisions, the business types in a group of their own, nothing dropped", () => {
  const groups = pickerGroups(CATALOGUE, true, "es");
  once("picker", CATALOGUE.map((c) => c.id), groups.flatMap((g) => g.items.map((i) => i.id)));
  const own = serviceDivisions(CATALOGUE);
  expect(groups.filter((g) => g.id !== PICKER_BUSINESS_GROUP).map((g) => [g.id, g.label, g.items.map((i) => i.id)])).toEqual(own.map((d) => [d.id, d.label!.es, d.services]));
  expect(groups.at(-1)!.id).toBe(PICKER_BUSINESS_GROUP);
  // CategoryGroupPicker merges groups by normalized id and sorts them again: both must leave these as they are.
  for (const l of ["es", "en"]) {
    const own = pickerGroups(CATALOGUE, true, l);
    expect(own.map((g) => normalizeCategoryGroupId(g.id, g.label))).toEqual(own.map((g) => g.id));
    expect(sortCategoryGroups(own).map((g) => g.id)).toEqual(own.map((g) => g.id));
  }
  expect(groups.at(-1)!.items.every((i) => isBusinessServiceId(i.id))).toBe(true);
});

test("one name per category, and no business named like a service or a division", () => {
  expect(DIRECTORY_SECTION_LABELS).toBe(SECTION_LABELS);
  for (const s of PLACE_SECTIONS) expect(verticalName(s.id, false), s.section).toBe(SECTION_LABELS[s.section].es);
  for (const c of categories) {
    if (c.link) expect(treeLinkLabel(c.link), c.link).toEqual({ es: c.es, en: c.en });
    else if (c.section) expect(SECTION_LABELS[c.section], c.section).toEqual({ es: c.es, en: c.en });
  }
  const places = firstLevelPlaces(SECTIONS);
  for (const l of ["es", "en"] as const) {
    const names = places.map((p) => p.label[l]);
    expect(new Set(names).size, l).toBe(names.length);
    const taken = new Set([...GROUP_TREE.filter((g) => g.id !== "comercios").map((g) => plain(g[l])), ...CATALOGUE.filter((c) => !isBusinessServiceId(c.id)).map((c) => plain(l === "es" ? c.label : c.labelEn))]);
    expect(names.filter((n) => taken.has(plain(n))), l).toEqual([]);
  }
});

test("«Ver todo» of a division searches its services only; an old ?grupo= link never loses its filter", () => {
  for (const g of GROUP_TREE) expect(treeGroupServiceIds(g.id, CATALOGUE).length, g.id).toBeGreaterThan(0);
  expect(treeGroupServiceIds("comer", CATALOGUE).filter(isBusinessServiceId)).toEqual([]);
});

test("docs/categorias.md is the current order (node scripts/directory/categorias-doc.mjs)", () => {
  const doc = readFileSync(path.join(__dirname, "../../docs/categorias.md"), "utf8");
  for (const d of serviceDivisions(CATALOGUE)) expect(doc).toContain(`### ${d.label!.es} (${d.services.length})`);
  for (const p of firstLevelPlaces(PUBLIC_SECTIONS)) expect(doc).toContain(`| ${p.label.es} | \`${p.href}\` |`);
});
