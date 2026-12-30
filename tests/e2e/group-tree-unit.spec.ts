import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "playwright/test";
import { ALL_CATEGORIES, normalizeCategoryGroupId, sortCategoryGroups } from "../../src/lib/data/categories";
import { CATEGORY_SHORTCUTS, CATEGORY_TREE, HEADING_ORDER, KINDS_NOT_LISTED } from "../../src/lib/directory/category-tree";
import { filtersOn, narrowedBy, searchedKeys } from "../../src/lib/directory/filters-on";
import { exactPlaceHref } from "../../src/lib/search/exact-place-search";
import { menuGroups } from "../../src/lib/directory/category-menu";
import { DEMANDA_DE_SERVICIOS } from "../../src/lib/data/home-categories";
import { PLACE_SUBCATEGORIES } from "../../src/lib/directory/place-subcategories";
import { pickerGroups } from "../../src/lib/directory/picker-groups";
import { businessIdsForView, isBusinessServiceId, LEGACY_BUSINESS_CATEGORIES } from "../../src/lib/directory/service-business-sections";
import { verticalName } from "../../src/lib/directory/section-name";
import { DIRECTORY_SECTION_LABELS, suggestDirectoryPlaces } from "../../src/lib/search/directory-search";
import { PLACE_SECTIONS } from "../../src/lib/directory/place-verticals";
import { categoryMenu, type MenuHeading, DUPLICATE_SERVICE_IDS, headingRows, isMixedSection, isWholeSection, placeRowLabel, placeRowsOn, mergedRowOfService, placeViewLabel, SECTION_LABELS, servicesOfView, TREE_GROUP_IDS, TREE_VIEWS, treeGroup, treeGroupOfService, treeGroupServiceIds, treeLinkHref, treeServicePlace } from "../../src/lib/directory/group-tree";

// The category tree (owner 2026-12-22; src/lib/directory/category-tree.ts): Yelp's 21 headings with businesses and services
// together. No browser: every service id (code catalogue + the admin categories of the database), place section, place
// subcategory and kind has its place, exactly once, and every one is reachable from the menus.

// The visible service catalogue of production (public GET /api/categories/approved, 2026-12-21): refresh it with
// `node scripts/directory/categorias-doc.mjs --catalogo` when the admin approves a category, and place the new id in the tree.
const CATALOGUE: readonly { id: string; label: string; labelEn: string; groupId: string }[] = JSON.parse(readFileSync(path.join(__dirname, "../fixtures/catalogo-servicios.json"), "utf8"));
const SECTIONS = PLACE_SECTIONS.map((s) => s.section as string);
/** As served today: every section but Salud (its opticians view stays). */
const PUBLIC_SECTIONS = SECTIONS.filter((s) => s !== "salud");
const ROWS = CATEGORY_TREE.flatMap((h) => headingRows(h));
const MENU = categoryMenu(CATALOGUE, PUBLIC_SECTIONS);

const servicesOf = (h: MenuHeading) => h.rows.flatMap((r) => (r.type === "service" ? [r.service] : r.type === "place" ? r.services : []));
const counts = (list: readonly string[]) => list.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>());
function once(label: string, expected: readonly string[], listed: readonly string[]) {
  const n = counts(listed);
  expect(expected.filter((x) => !n.has(x)), `${label} missing`).toEqual([]);
  expect([...n].filter(([, k]) => k > 1).map(([x]) => x), `${label} listed twice`).toEqual([]);
  expect([...n.keys()].filter((x) => !expected.includes(x)), `${label} unknown`).toEqual([]);
}
const plain = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/\s+/).map((w) => w.replace(/(es|s)$/, "")).join(" ");
const viewOf = (href: string) => { const [p, q = ""] = href.split("?"); return { section: p.slice(1), filters: Object.fromEntries(new URLSearchParams(q)) as Record<string, string> }; };

test("the 21 headings of Yelp, each once, plus the two that divide Local Services, all shown even when empty", () => {
  expect(CATEGORY_TREE.map((h) => h.y).filter((y) => !y.startsWith("~")).sort()).toEqual(["Active Life", "Arts & Entertainment", "Automotive", "Beauty & Spas", "Education", "Event Planning & Services", "Financial Services", "Food", "Health & Medical", "Home Services", "Hotels & Travel", "Local Flavor", "Local Services", "Mass Media", "Nightlife", "Pets", "Professional Services", "Public Services & Government", "Religious Organizations", "Restaurants", "Shopping"]);
  expect(new Set(TREE_GROUP_IDS).size).toBe(23);
  expect(MENU.map((h) => h.id)).toEqual(TREE_GROUP_IDS);
  expect(categoryMenu([], []).map((h) => h.rows.length)).toEqual(Array(23).fill(0));
});

test("the headings follow the order of Yelp's «All Categories», and the short lists open real rows", () => {
  expect(CATEGORY_TREE.map((h) => h.y).filter((y) => !y.startsWith("~"))).toEqual(["Restaurants", "Nightlife", "Shopping", "Food", "Health & Medical", "Beauty & Spas", "Home Services", "Local Services", "Event Planning & Services", "Arts & Entertainment", "Active Life", "Professional Services", "Automotive", "Hotels & Travel", "Education", "Pets", "Financial Services", "Local Flavor", "Public Services & Government", "Mass Media", "Religious Organizations"]);
  expect(CATEGORY_SHORTCUTS[0].rows).toEqual(DEMANDA_DE_SERVICIOS.slice(0, 3));
  const listed = new Map(MENU.flatMap((h) => h.rows).map((r) => [r.key, r.type]));
  for (const s of CATEGORY_SHORTCUTS) { expect(s.rows, s.id).toHaveLength(3); for (const key of s.rows) expect(["place", "service"], key).toContain(listed.get(key)); }
});

test("the categories are shown in turns: services, then businesses (owner 2026-12-28)", () => {
  expect([...HEADING_ORDER].sort()).toEqual(CATEGORY_TREE.map((h) => h.id).sort());
  // The kind is read from what the heading lists, not from a label written beside the order.
  const kind = (rows: readonly { type?: string; href?: string; key: string }[], services: number) => (services * 2 > rows.length ? "services" : "businesses");
  const turns = Array.from({ length: 12 }, (_, i) => (i % 2 ? "businesses" : "services"));
  expect(categoryMenu(CATALOGUE, PUBLIC_SECTIONS).slice(0, 12).map((h) => kind(h.rows, h.rows.filter((r) => r.type === "service").length))).toEqual(turns);
  for (const l of ["es", "en"]) expect(menuGroups(PUBLIC_SECTIONS, l).slice(0, 12).map((g) => kind(g.items, g.items.filter((i) => !i.section).length)), l).toEqual(turns);
});

test("every live service id has its place exactly once; duplicates resolve to their live id", () => {
  const all = [...new Set([...ALL_CATEGORIES.map((c) => c.id), ...CATALOGUE.map((c) => c.id)])];
  once("service", all.filter((id) => !(id in DUPLICATE_SERVICE_IDS)), ROWS.flatMap((r) => [...(r.service ? [r.service] : []), ...(r.legacy ?? []), ...(r.services ?? [])]));
  for (const r of ROWS) { for (const id of [r.service, ...(r.services ?? [])]) if (id) expect(isBusinessServiceId(id), r.key).toBe(false); for (const id of r.legacy ?? []) expect(isBusinessServiceId(id), id).toBe(true); }
  for (const [duplicate, live] of Object.entries(DUPLICATE_SERVICE_IDS)) {
    expect(treeServicePlace(live), live).not.toBeNull();
    expect(treeServicePlace(duplicate)?.category.key, duplicate).toBe(treeServicePlace(live)?.category.key);
  }
});

test("every section, place subcategory and kind has its place; every address resolves and is listed once", () => {
  const whole = ROWS.filter(isWholeSection).map((r) => r.section!);
  // A section of several categories (/cafes, /bancos) is not one: its types are the rows (owner 2026-12-26).
  once("section", SECTIONS.filter((s) => !isMixedSection(s)), whole);
  once("subcategory", [...PLACE_SUBCATEGORIES.filter((s) => !s.old).map((s) => s.key), ...Object.keys(TREE_VIEWS)], ROWS.flatMap((r) => (r.link ? [r.link] : [])));
  for (const s of PLACE_SECTIONS) for (const kind of s.kinds as readonly { value: string }[]) {
    const listed = ROWS.some((r) => r.section === s.section && (r.kind?.split(",").includes(kind.value) || (r.link && (viewOf(treeLinkHref(r.link)!).filters.kind ?? "").split(",").includes(kind.value))));
    expect(listed, `${s.section}?kind=${kind.value}`).toBe(!(KINDS_NOT_LISTED[s.section] ?? []).includes(kind.value));
  }
  for (const r of ROWS) for (const kind of r.kind?.split(",") ?? []) expect(PLACE_SECTIONS.find((s) => s.section === r.section)!.kinds.some((x: { value: string }) => x.value === kind), r.key).toBe(true);
  const hrefs = placeRowsOn(SECTIONS).map((r) => r.href);
  expect(new Set(hrefs).size).toBe(hrefs.length);
  expect(new Set(ROWS.map((r) => r.key)).size).toBe(ROWS.length);
});

test("everything is reachable from the menu: every visible service, every section that is on", () => {
  const shown = MENU.flatMap((h) => h.rows);
  once("menu service", CATALOGUE.map((c) => c.id).filter((id) => !isBusinessServiceId(id)), MENU.flatMap(servicesOf));
  const places = shown.flatMap((r) => (r.type === "place" ? [r] : []));
  expect(PUBLIC_SECTIONS.filter((s) => !places.some((p) => p.section === s))).toEqual([]);
  expect(places.map((p) => p.href)).toContain("/salud?kind=optician");
  expect(places.filter((p) => p.section === "salud")).toHaveLength(1);
  // The accounts registered as a business type are listed by the view of one of those rows (section-accounts.ts).
  const covered = new Set(places.flatMap((p) => { const v = viewOf(p.href); return businessIdsForView(v.section, v.filters); }));
  expect(Object.keys(LEGACY_BUSINESS_CATEGORIES).filter((id) => !covered.has(id))).toEqual([]);
  expect(businessIdsForView("cafes", { kind: "bar,pub" })).toEqual([]);
  expect(businessIdsForView("restaurantes", { cuisine: "mariscos" })).toEqual(["mariscos"]);
  // A title is never alone, and nothing hangs more than one level under a heading's category.
  for (const h of MENU) h.rows.forEach((r, i) => { if (r.type === "title") expect(h.rows[i + 1]?.depth, r.key).toBe(r.depth + 1); expect(r.depth, r.key).toBeLessThan(2); });
});

// Owner 2026-12-22 (same as Yelp): one category per intent. A business type and the service it does are ONE row.
test("one row per intent: no two rows are the same Yelp category", () => {
  const yelp = ROWS.filter((r) => !r.y.startsWith("~")).map((r) => r.y);
  expect([...counts(yelp)].filter(([, n]) => n > 1).map(([y]) => y)).toEqual([]);
});

test("a merged row keeps every service reachable: its page lists the professionals of each one next to the businesses", () => {
  const merged = ROWS.filter((r) => r.services?.length);
  expect(merged.length).toBeGreaterThan(25);
  for (const r of merged) for (const id of r.services!) {
    const place = mergedRowOfService(id, SECTIONS)!;
    expect(place.row.key, id).toBe(r.key);
    const { section, filters } = viewOf(place.href);
    expect(servicesOfView(section, filters), id).toContain(id);
    // Section off (Salud): the service is a row of its own, never lost.
    const off = categoryMenu(CATALOGUE, SECTIONS.filter((s) => s !== section)).flatMap((h) => h.rows);
    if (CATALOGUE.some((c) => c.id === id)) expect(off.filter((x) => x.type === "service" && x.service === id), id).toHaveLength(1);
  }
  // «Ver todo» has the professionals of every category of the section.
  expect(servicesOfView("talleres", {})).toEqual(["mecanica", "venta_repuestos_automotris", "cambio_llantas", "mecanica_de_motos"]);
  expect(servicesOfView("talleres", { kind: "repair" })).toEqual(["mecanica"]);
  expect(servicesOfView("talleres", { kind: "tyres" })).toEqual(["cambio_llantas"]);
  expect(servicesOfView("talleres", { kind: "tyres,parts" })).toEqual([]);
  expect(servicesOfView("restaurantes", {})).toEqual([]);
  expect(mergedRowOfService("plomeria", SECTIONS)).toBeNull();
});

test("a child takes its parent's level when the parent is hidden", () => {
  const without = categoryMenu(CATALOGUE.filter((c) => c.id !== "electricidad"), PUBLIC_SECTIONS).find((h) => h.id === "hogar")!;
  expect(without.rows.find((r) => r.key === "electromecanica")?.depth).toBe(0);
  expect(MENU.find((h) => h.id === "hogar")!.rows.find((r) => r.key === "electromecanica")?.depth).toBe(1);
});

test("Yelp parents: a sample of each kind", () => {
  const headingOf = (key: string) => CATEGORY_TREE.find((h) => headingRows(h).some((r) => r.key === key))?.id;
  for (const [key, heading] of Object.entries({ "p-gasolineras": "automotriz", "p-farmacias": "salud", plomeria: "hogar", hojalateria: "automotriz", "p-restaurantes:mexicana": "restaurantes", "p-supermercados": "comer", "p-cafes:bares": "vida-nocturna", "p-ferreterias-hardware": "comercios", reparacion_electrodomesticos: "servicios-locales", legal: "profesional", "p-bancos-bank": "dinero", "p-hospedaje": "turismo", "p-gimnasios-gym": "vida-activa", "p-tours-museum": "arte", "p-tramites": "servicios-publicos" })) expect(headingOf(key), key).toBe(heading);
});

test("an admin category outside the tree is never lost: the heading of its database group", () => {
  expect(treeGroupOfService("nuevo_servicio_x", "hogar")).toBe("hogar");
  expect(treeGroupOfService("nuevo_servicio_x", "bienestar")).toBe("salud");
  expect(treeGroupOfService("nuevo_servicio_x", "limpieza")).toBe("hogar");
  expect(treeGroupOfService("nuevo_servicio_x", "grupo_desconocido")).toBe("profesional");
  for (const c of [...ALL_CATEGORIES, ...CATALOGUE]) expect(treeGroup(treeGroupOfService("nuevo_servicio_x", c.groupId)), c.groupId).not.toBeNull();
  expect(treeGroupServiceIds("salud", [{ id: "nuevo_servicio_x", groupId: "bienestar" }, { id: "psicologia" }])).toEqual(["psicologia", "nuevo_servicio_x"]);
  expect(categoryMenu([{ id: "nuevo_servicio_x", groupId: "bienestar" }], []).find((h) => h.id === "salud")!.rows.map((r) => r.key)).toEqual(["nuevo_servicio_x"]);
});

test("service pickers: the same headings, names and order, nothing dropped", () => {
  for (const l of ["es", "en"] as const) {
    const groups = pickerGroups(CATALOGUE, true, l);
    once("picker", CATALOGUE.map((c) => c.id), groups.flatMap((g) => g.items.map((i) => i.id)));
    const named = MENU.map((h) => [h.id, h.label[l]]);
    expect(groups.map((g) => [g.id, g.label])).toEqual(named.filter(([id]) => groups.some((g) => g.id === id)));
    for (const g of groups) expect(g.items.map((i) => i.id).filter((id) => !isBusinessServiceId(id)), g.id).toEqual(servicesOf(MENU.find((h) => h.id === g.id)!));
    // CategoryGroupPicker merges groups by normalized id and sorts them again: both must leave these as they are.
    expect(groups.map((g) => normalizeCategoryGroupId(g.id, g.label))).toEqual(groups.map((g) => g.id));
    expect(sortCategoryGroups(groups).map((g) => g.id)).toEqual(groups.map((g) => g.id));
  }
});

test("names: one per section, none repeated, both languages", () => {
  expect(DIRECTORY_SECTION_LABELS).toBe(SECTION_LABELS);
  for (const s of PLACE_SECTIONS) expect(verticalName(s.id, false), s.section).toBe(SECTION_LABELS[s.section].es);
  for (const l of ["es", "en"] as const) {
    const names = [...ROWS.filter((r) => !r.service).map((r) => placeRowLabel(r)[l]), ...CATALOGUE.filter((c) => ROWS.some((r) => r.service === c.id)).map((c) => (l === "es" ? c.label : c.labelEn))];
    expect(names.filter((n) => !n), l).toEqual([]);
    // A title may say the name of the one category inside it («Latinoamericana»), two rows may not say the same.
    expect([...counts(names.map(plain))].filter(([, n]) => n > 1).map(([x]) => x), l).toEqual([]);
  }
});

test("the drawn menu, the page titles and the suggestions use the same names and addresses", () => {
  const drawn = menuGroups(PUBLIC_SECTIONS, "es");
  // A heading with nothing to open yet is not drawn (owner 2026-12-22).
  const empty = ["sabor-local", "medios", "organizaciones-religiosas"];
  expect(MENU.filter((h) => !h.rows.length).map((h) => h.id)).toEqual(empty);
  expect(drawn.map((g) => g.id)).toEqual(TREE_GROUP_IDS.filter((id) => !empty.includes(id)));
  for (const g of drawn) for (const i of g.items) expect(!!i.href === !!i.icon && !!i.label, i.key).toBe(true);
  for (const words of ["mecanica", "lavado_vehiculos"]) expect(drawn.flatMap((g) => g.items).filter((i) => i.services?.includes(words)), words).toHaveLength(1);
  expect(new Set(drawn.map((g) => g.Icon)).size, "one icon per heading").toBe(20);
  expect(placeViewLabel("atracciones", { kind: "beach" })?.es).toBe("Playas");
  expect(placeViewLabel("tiendas", {})).toBeNull();
  expect(placeViewLabel("atracciones", { kind: "beach,cave" })?.es).toBe("Playas y cuevas");
  for (const [text, href] of [["playas", "/atracciones?kind=beach"], ["pizza", "/restaurantes?cuisine=pizza"], ["ópticas", "/salud?kind=optician"], ["floristerías", "/tiendas?kind=florist"]]) expect(suggestDirectoryPlaces(text, PUBLIC_SECTIONS, "es").map((x) => x.href), text).toContain(href);
});

test("«Ver todo» of a heading searches its services only", () => {
  for (const h of CATEGORY_TREE) {
    const ids = treeGroupServiceIds(h.id, CATALOGUE);
    if (h.id === "restaurantes") continue; // no service row of its own (Panaderías is merged): checked below
    if (servicesOf(MENU.find((m) => m.id === h.id)!).length) expect(ids.length > 0 && !ids.some(isBusinessServiceId), h.id).toBe(true);
  }
  // Restaurants with a profile stay in the heading's search, next to the bakers of its merged row.
  expect(treeGroupServiceIds("restaurantes", CATALOGUE)).toEqual(expect.arrayContaining(["restaurantes_comida", "panaderias"]));
});

test("docs/categorias.md is the current tree (node scripts/directory/categorias-doc.mjs)", () => {
  const doc = readFileSync(path.join(__dirname, "../../docs/categorias.md"), "utf8");
  let at = doc.indexOf("## Resumen");
  for (const h of MENU) {
    const next = doc.indexOf(`\n## ${h.label.es}\n`, at);
    expect(next, h.id).toBeGreaterThan(at);
    at = next;
    for (const r of h.rows) expect(doc, r.key).toContain(r.type === "title" ? `**${r.label.es}**` : r.type === "service" ? `servicio \`${r.service}\`` : `${r.label.es} · ${r.services.length ? `profesionales de ${r.services.map((id) => `\`${id}\``).join(", ")} y ` : ""}negocios \`${r.href}\``);
  }
});

// Owner 2026-12-27: «no se haga un filtro con solo la búsqueda». Every category of businesses, by its address and by its name, with and without a place.
test("a search alone never opens with a filter on, in any category", () => {
  const read = (href: string) => { const u = new URL(href, "http://x"); return { section: u.pathname.slice(1), values: Object.fromEntries(u.searchParams) }; };
  const wrong: string[] = [];
  const check = (what: string, href: string) => { const { section, values } = read(href); if (filtersOn(section, values)) wrong.push(`${what} -> ${href}`); };
  const rows = placeRowsOn(SECTIONS);
  expect(rows.length).toBeGreaterThan(150);
  for (const { label, href } of rows) {
    check(label.es, href);
    check(`${label.es}, with a place`, `${href}${href.includes("?") ? "&" : "?"}province=Alajuela&canton=Atenas`);
  }
  const words = [...rows.flatMap(({ label }) => [label.es, label.en]), ...CATALOGUE.flatMap((c) => [c.label, c.labelEn]), "bac", "pali", "gasolinera", "sushi", "motel", "cajero", "ropa americana", "veterinaria", "panadería", "soda", "sodas"];
  let places = 0;
  for (const word of words) { const href = exactPlaceHref(word, SECTIONS, { provinceId: "al" }); if (href) { places++; check(word, href); } }
  expect(places).toBeGreaterThan(100);
  expect(wrong).toEqual([]);
});

test("a filter that is chosen does count, and clearing keeps the category and the place", () => {
  const values = { kind: "veterinary", province: "Alajuela", openNow: "1", rating: "4" };
  expect(filtersOn("veterinarias", values)).toBe(2);
  expect(narrowedBy(values)).toBe(4);
  expect(searchedKeys("veterinarias", values)).toEqual(["kind", "cuisine", "soda", "province", "canton"]);
});
