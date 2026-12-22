import { CATEGORY_TREE, type TreeHeading, type TreeRow } from "./category-tree";
import { subcategoryByKey, subcategoryHref, type PlaceSubcategory } from "./place-subcategories";
import { isBusinessServiceId } from "./service-business-sections";

/**
 * Functions over THE CATEGORY TREE (category-tree.ts, owner 2026-12-22): the one list every directory-on surface reads
 * (home, /servicios, the desktop menu, «Más categorías», the footer, the service pickers, the group label of the
 * suggestions and the /buscar?grupo= expansion). A heading opens its categories; a category opens its results in one tap.
 * docs/categorias.md is generated from it (scripts/directory/categorias-doc.mjs).
 *
 * Production (directory off) keeps its catalogue grouping (CATEGORY_SEGMENTS in lib/data/categories.ts): nothing here is
 * read while the directory is off.
 */
export type { TreeHeading, TreeRow } from "./category-tree";
export type Bilingual = { es: string; en: string };
type CatalogueItem = { id: string; groupId?: string | null };

/** Filtered views that are not place subcategories. Ópticas (owner 2026-12-09): opticians are shops, reachable while the
 * Salud section is off — the only health kind served then (feature-flags.ts healthKindPublic). */
export const TREE_VIEWS: Readonly<Record<string, Bilingual & { section: string; kinds: readonly string[] }>> = {
  "salud:opticas": { section: "salud", kinds: ["optician"], es: "Ópticas", en: "Opticians" },
};

/** ONE NAME PER SECTION, everywhere a person reads it (cards, forms, suggestions, results). /cafes holds three categories, so
 * the whole section has its own name. PLACE_SECTIONS.nameEs mirrors the database. The «Todos los…» rows are menu rows only. */
const ALL_ROWS: Readonly<Record<string, Bilingual>> = {
  restaurantes: { es: "Restaurantes", en: "Restaurants" },
  tiendas: { es: "Tiendas", en: "Stores" },
};

/** Database groups that are not headings (the catalogue keeps its own groups) → the heading of their services when the tree
 * has no row for one (a category the admin approved after this list). */
const DB_GROUP_ALIASES: Readonly<Record<string, string>> = {
  bienestar: "salud", cuidado: "salud", jardin: "hogar", hogar_y_muebles: "hogar", construccion_ingenieria: "hogar", limpieza: "hogar", seguridad: "hogar",
  transporte: "automotriz", autos: "automotriz", restaurantes_comida: "restaurantes", agricultura: "comer", agricultura_y_agroindustria: "comer",
  compras: "comercios", viajes: "turismo", moda_y_cuidado_personal: "servicios-locales", tecnologia: "servicios-locales", creatividad: "profesional",
};

/** Duplicate service ids → their live id (taxonomy study 1.5; mirrors SERVICE_ID_ALIASES of the catalogue cleanup,
 * src/lib/data/service-id-aliases.ts + migration 700). Only LIVE ids are listed in the tree; a duplicate still in the
 * catalogue resolves to its live id's place, never gets a row of its own, and still widens a group search. */
export const DUPLICATE_SERVICE_IDS: Readonly<Record<string, string>> = {
  cafeteria: "cafeterias", farmacia: "farmacias", gasolinera: "gasolineras", cctv: "camaras_seguridad",
  control_plagas: "fumigacion", sublimacion_y_personalizacion: "sublimaciones", sistemas_de_seguridad: "alarmas",
  sistemas_de_riego: "riego_automatizado",
  preparacion_para_examenes_de_admision: "preparacion_universitaria", quiropodia: "podologia",
};
export const isDuplicateServiceId = (id: string) => id in DUPLICATE_SERVICE_IDS;

const HEADING_BY_ID = new Map(CATEGORY_TREE.map((h) => [h.id, h]));
const flatten = (rows: readonly TreeRow[]): TreeRow[] => rows.flatMap((r) => [r, ...flatten(r.children ?? [])]);
/** Every row of a heading, parents before their children. */
export const headingRows = (heading: TreeHeading): TreeRow[] => flatten(heading.children);

const SERVICE_PLACE = new Map<string, { group: TreeHeading; category: TreeRow }>();
const SERVICE_ORDER = new Map<string, number>();
for (const group of CATEGORY_TREE) for (const category of headingRows(group)) {
  for (const id of [...(category.service ? [category.service] : []), ...(category.legacy ?? []), ...(category.services ?? [])]) {
    if (!SERVICE_PLACE.has(id)) { SERVICE_PLACE.set(id, { group, category }); SERVICE_ORDER.set(id, SERVICE_ORDER.size); }
  }
}
for (const [duplicate, live] of Object.entries(DUPLICATE_SERVICE_IDS)) {
  const placed = SERVICE_PLACE.get(live);
  if (placed && !SERVICE_PLACE.has(duplicate)) SERVICE_PLACE.set(duplicate, placed);
}

/** Heading ids in the order shown. */
export const TREE_GROUP_IDS: readonly string[] = CATEGORY_TREE.map((h) => h.id);
/** Position of a service in the tree (the unlisted ones last). */
export const treeServiceOrder = (id: string): number => SERVICE_ORDER.get(id) ?? SERVICE_ORDER.size;

export const treeGroup = (id: string | null | undefined): TreeHeading | null => (id ? HEADING_BY_ID.get(id) ?? null : null);
export const treeGroupLabel = (id: string, locale: string): string | null => {
  const g = treeGroup(id);
  return g ? (locale === "en" ? g.en : g.es) : null;
};
/** Heading and row of a service listed in the tree, or null (an admin category approved after this list). */
export const treeServicePlace = (serviceId: string) => SERVICE_PLACE.get(serviceId) ?? null;

/** Heading of a service: its place in the tree, else the group the catalogue gives it (database group id, aliased). A group
 * the tree does not know goes to Servicios locales: no service is ever left out of the menus. */
export function treeGroupOfService(serviceId: string, catalogueGroupId?: string | null): string {
  const placed = SERVICE_PLACE.get(serviceId);
  if (placed) return placed.group.id;
  const id = DB_GROUP_ALIASES[catalogueGroupId ?? ""] ?? catalogueGroupId ?? "";
  return HEADING_BY_ID.has(id) ? id : "servicios-locales";
}

/** The service ids of the catalogue that belong to a heading, in tree order (then the unlisted ones, alphabetically). Services
 * only: the ids that ARE a business (restaurantes_comida…) are listed by their section, never among the professionals. A
 * heading left with nothing else (Restaurantes) keeps them, or its search would lose the filter. */
export function treeGroupServiceIds(groupId: string, catalogue: readonly CatalogueItem[]): string[] {
  const all = catalogue.filter((x) => treeGroupOfService(x.id, x.groupId) === groupId).map((x) => x.id);
  // Services with a row of their own. One merged into a business row (Panaderías, in Restaurantes) does not make the heading
  // a heading of services: its search keeps the restaurants with a profile too.
  const services = all.filter((id) => !isBusinessServiceId(id));
  const ownRow = services.some((id) => !SERVICE_PLACE.get(DUPLICATE_SERVICE_IDS[id] ?? id)?.category.services?.includes(DUPLICATE_SERVICE_IDS[id] ?? id));
  // A duplicate id follows its live id (it keeps the providers not yet moved by the cleanup in the group's search).
  const order = (id: string) => treeServiceOrder(DUPLICATE_SERVICE_IDS[id] ?? id) + (isDuplicateServiceId(id) ? 0.5 : 0);
  return [...(ownRow ? services : all)].sort((a, b) => order(a) - order(b) || (a < b ? -1 : 1));
}

/** Every place section, in tree order (the order sections are listed in). */
export const TREE_SECTIONS: readonly string[] = (() => {
  const seen = new Set<string>();
  for (const h of CATEGORY_TREE) for (const r of headingRows(h)) if (r.section) seen.add(r.section);
  return [...seen];
})();
/** The sections whose own page (or first view) is listed under a heading. */
export const headingSections = (headingId: string): string[] =>
  headingRows(treeGroup(headingId) ?? { id: "", y: "", es: "", en: "", children: [] }).flatMap((r) => (r.section && !r.link && !r.kind && !r.cuisine ? [r.section] : []));

/** URL of a link (subcategory filter or view). */
export function treeLinkHref(link: string): string | null {
  const sub = subcategoryByKey(link);
  if (sub) return subcategoryHref(sub);
  const view = TREE_VIEWS[link];
  return view ? `/${view.section}?kind=${view.kinds.join(",")}` : null;
}
/** Label of a link (subcategory or view). */
export function treeLinkLabel(link: string): Bilingual | null {
  const sub = subcategoryByKey(link);
  if (sub) return { es: sub.es, en: sub.en };
  const view = TREE_VIEWS[link];
  return view ? { es: view.es, en: view.en } : null;
}
/** A view is reachable while the directory is on even when its section is not listed (Ópticas with Salud off). */
export const isTreeView = (link: string) => !!TREE_VIEWS[link];

/** Name of a place row (a service row takes the catalogue's name). */
export const placeRowLabel = (row: TreeRow): Bilingual => (row.link && treeLinkLabel(row.link)) || { es: row.es ?? "", en: row.en ?? "" };

/** Route of a place row, or null when its section is off. */
export function placeRowHref(row: TreeRow, enabled: readonly string[]): string | null {
  if (!row.section) return null;
  if (row.link) return enabled.includes(row.section) || (isTreeView(row.link) && enabled.length > 0) ? treeLinkHref(row.link) : null;
  if (!enabled.includes(row.section)) return null;
  return `/${row.section}${row.kind ? `?kind=${row.kind}` : row.cuisine ? `?cuisine=${row.cuisine}` : ""}`;
}

/** One line of a menu: a heading's title over its children, a service (its page) or a place view (its results). */
export type MenuRow = { key: string; depth: number; row: TreeRow } & (
  | { type: "title"; label: Bilingual }
  | { type: "service"; service: string }
  | { type: "place"; label: Bilingual; href: string; section: string; /** Services merged in this row. */ services: readonly string[] }
);
export type MenuHeading = { id: string; label: Bilingual; rows: MenuRow[] };

/**
 * THE MENU: the 21 headings, always all of them, each with its visible rows. A service is visible when the catalogue has it
 * and a place when its section is on; a title without children is dropped, and the children of a row that is not visible
 * take its level. A business row with merged services is one line; while its section is off, those services are the lines.
 * Services of the catalogue without a row in the tree close their heading.
 */
export function categoryMenu(catalogue: readonly CatalogueItem[], enabled: readonly string[]): MenuHeading[] {
  const visible = new Set(catalogue.filter((x) => !isBusinessServiceId(x.id) && !isDuplicateServiceId(x.id)).map((x) => x.id));
  const lines = (rows: readonly TreeRow[], depth: number): MenuRow[] => rows.flatMap((row): MenuRow[] => {
    const href = placeRowHref(row, enabled);
    const own: MenuRow | null = row.service
      ? (visible.has(row.service) ? { key: row.key, depth, row, type: "service", service: row.service } : null)
      : row.section ? (href ? { key: row.key, depth, row, type: "place", label: placeRowLabel(row), href, section: row.section, services: (row.services ?? []).filter((id) => visible.has(id)) } : null) : null;
    const title: MenuRow | null = !row.service && !row.section ? { key: row.key, depth, row, type: "title", label: placeRowLabel(row) } : null;
    const alone: MenuRow[] = row.section && !own ? (row.services ?? []).filter((id) => visible.has(id)).map((id) => ({ key: id, depth, row: { key: id, y: row.y, service: id }, type: "service", service: id })) : [];
    const children = lines(row.children ?? [], own || title || alone.length ? depth + 1 : depth);
    if (title) return children.length ? [title, ...children] : [];
    return own ? [own, ...children] : [...alone, ...children];
  });
  const extra = [...visible].filter((id) => !SERVICE_PLACE.has(id)).sort();
  const groupOf = new Map(catalogue.map((x) => [x.id, x.groupId]));
  return CATEGORY_TREE.map((h) => ({
    id: h.id,
    label: { es: h.es, en: h.en },
    rows: [
      ...lines(h.children, 0),
      ...extra.filter((id) => treeGroupOfService(id, groupOf.get(id)) === h.id).map((id): MenuRow => ({ key: id, depth: 0, row: { key: id, y: "", service: id }, type: "service", service: id })),
    ],
  }));
}

/** Every place row that is on, with its URL (search suggestions). */
export function placeRowsOn(enabled: readonly string[]): { key: string; label: Bilingual; href: string; row: TreeRow }[] {
  return CATEGORY_TREE.flatMap((h) => headingRows(h)).flatMap((row) => {
    const href = placeRowHref(row, enabled);
    return href ? [{ key: row.key, label: placeRowLabel(row), href, row }] : [];
  });
}

/** Name of a section page filtered to exactly one row of the tree («Playas», «Llanteras»), or null. */
export function placeViewLabel(section: string, values: Record<string, string | undefined>): Bilingual | null {
  if (values.soda || (values.kind && values.cuisine) || !(values.kind || values.cuisine)) return null;
  const query = values.kind ? `kind=${values.kind}` : `cuisine=${values.cuisine}`;
  return placeRowsOn([section]).find((r) => r.href === `/${section}?${query}`)?.label ?? null;
}

export const SECTION_LABELS: Readonly<Record<string, Bilingual>> = {
  ...Object.fromEntries(CATEGORY_TREE.flatMap((h) => headingRows(h).flatMap((r) => (r.section && !r.link && !r.kind && !r.cuisine ? [[r.section, { es: r.es ?? "", en: r.en ?? "" }]] : [])))),
  ...ALL_ROWS,
  cafes: { es: "Cafeterías, panaderías y bares", en: "Coffee shops, bakeries and bars" },
};

/** The subcategories of a section in the order of the tree (chips of /tiendas). */
export const treeSubcategories = (section: string): PlaceSubcategory[] =>
  CATEGORY_TREE.flatMap(headingRows).flatMap((r) => (r.link ? [subcategoryByKey(r.link)] : [])).filter((s): s is PlaceSubcategory => s?.section === section);

/** The business row a service was merged into (one row per intent), with its page while its section is on; else null. */
export function mergedRowOfService(serviceId: string, enabled: readonly string[]): { row: TreeRow; label: Bilingual; href: string } | null {
  const row = SERVICE_PLACE.get(serviceId)?.category;
  if (!row?.services?.includes(serviceId)) return null;
  const href = placeRowHref(row, enabled);
  return href ? { row, label: placeRowLabel(row), href } : null;
}

const MERGED_ROWS = CATEGORY_TREE.flatMap(headingRows).filter((r) => r.services?.length);
/** Services merged into the row a section page is showing (/talleres?kind=tyres → cambio_llantas). Any other filter of type
 * is not a row, so it has none. */
export function servicesOfView(section: string, values: Record<string, string | undefined>): readonly string[] {
  if (values.soda || (values.kind && values.cuisine)) return [];
  const query = values.kind ? `?kind=${values.kind}` : values.cuisine ? `?cuisine=${values.cuisine}` : "";
  return MERGED_ROWS.find((r) => placeRowHref(r, [section]) === `/${section}${query}`)?.services ?? [];
}
