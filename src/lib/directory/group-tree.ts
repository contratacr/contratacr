import { CATEGORY_TREE, HEADING_ORDER, type TreeHeading, type TreeRow } from "./category-tree";
import { activeSubcategory, subcategoryByKey, subcategoryHref } from "./place-subcategories";
import { kindLabel, placeSection, placeSectionById } from "./place-verticals";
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

/** ONE NAME PER SECTION, everywhere a person reads it. A section with a row of its own (Restaurantes, Farmacias) has that name.
 * These hold different kinds of business, so they have no row (owner 2026-12-26): this is what the page with ALL of them is
 * called, and it is never where a search for one of them ends. PLACE_SECTIONS.nameEs mirrors the database. */
const MIXED_SECTIONS: Readonly<Record<string, Bilingual>> = {
  cafes: { es: "Cafeterías, panaderías y bares", en: "Coffee shops, bakeries and bars" },
  pulperias: { es: "Pulperías y minisúper", en: "Corner stores and mini-markets" },
  ferreterias: { es: "Ferreterías y pinturas", en: "Hardware and paint stores" },
  salud: { es: "Centros de salud", en: "Health centers" },
  veterinarias: { es: "Veterinarias y mascotas", en: "Vets and pet stores" },
  talleres: { es: "Talleres y repuestos", en: "Auto repair and parts" },
  belleza: { es: "Belleza", en: "Beauty" },
  gimnasios: { es: "Gimnasios y deporte", en: "Gyms and sports" },
  tours: { es: "Tours y museos", en: "Tours and museums" },
  bancos: { es: "Bancos y cajeros", en: "Banks and ATMs" },
  "mercados-y-carnicerias": { es: "Mercados y carnicerías", en: "Markets and butchers" },
  transporte: { es: "Transporte", en: "Transport" },
};
/** Whether a section page is a mix of categories («ver todo»), not a category. */
export const isMixedSection = (section: string) => section in MIXED_SECTIONS;

/** Database groups that are not headings (the catalogue keeps its own groups) → the heading of their services when the tree
 * has no row for one (a category the admin approved after this list). */
const DB_GROUP_ALIASES: Readonly<Record<string, string>> = {
  bienestar: "salud", cuidado: "salud", jardin: "hogar", hogar_y_muebles: "hogar", construccion_ingenieria: "hogar", limpieza: "hogar", seguridad: "hogar",
  transporte: "automotriz", autos: "automotriz", restaurantes_comida: "restaurantes", agricultura: "comer", agricultura_y_agroindustria: "comer",
  compras: "comercios", viajes: "turismo", moda_y_cuidado_personal: "servicios-locales", creatividad: "profesional",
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
export const TREE_GROUP_IDS: readonly string[] = HEADING_ORDER;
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
 * the tree does not know goes to Servicios profesionales: no service is ever left out of the menus. */
export function treeGroupOfService(serviceId: string, catalogueGroupId?: string | null): string {
  const placed = SERVICE_PLACE.get(serviceId);
  if (placed) return placed.group.id;
  const id = DB_GROUP_ALIASES[catalogueGroupId ?? ""] ?? catalogueGroupId ?? "";
  return HEADING_BY_ID.has(id) ? id : "profesional";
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
/** The row of a whole section (Farmacias), without a filter. */
export const isWholeSection = (r: TreeRow) => !!r.section && !r.link && !r.kind && !r.cuisine && !r.q;
const MAIN_ROWS = new Map<string, TreeRow>();
for (const r of CATEGORY_TREE.flatMap(headingRows)) if (r.section && isMixedSection(r.section) && !r.link && !r.icon && !MAIN_ROWS.has(r.section)) MAIN_ROWS.set(r.section, r);
/** The category that carries the icon and photo of a mixed section («Bancos» for /bancos): its first row without an icon. */
export const mainRowOf = (section: string): TreeRow | null => MAIN_ROWS.get(section) ?? null;
/** The sections whose own page (or first view) is listed under a heading. */
export const headingSections = (headingId: string): string[] =>
  headingRows(treeGroup(headingId) ?? { id: "", y: "", es: "", en: "", children: [] }).flatMap((r) => (r.section && (isWholeSection(r) || mainRowOf(r.section) === r) ? [r.section] : []));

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
  return `/${row.section}${row.q ? `?q=${row.q}` : row.kind ? `?kind=${row.kind}` : row.cuisine ? `?cuisine=${row.cuisine}` : ""}`;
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
  return TREE_GROUP_IDS.map((id) => HEADING_BY_ID.get(id)!).map((h) => ({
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

type ViewValues = Record<string, string | undefined>;
const isOn = (v: string | undefined) => v === "1" || v === "true";
const setKey = (csv: string | undefined) => (csv ?? "").split(",").filter(Boolean).sort().join(",");
/** kind, cuisine, soda and the row word of a page or a link, comparable. */
const viewKey = (v: ViewValues) => [setKey(v.kind), setKey(v.cuisine), isOn(v.soda) ? "1" : "", (v.q ?? "").trim().toLowerCase()].join("|");
const VIEW_ROWS = new Map<string, TreeRow>();
for (const r of CATEGORY_TREE.flatMap(headingRows)) {
  const href = r.section && !isWholeSection(r) ? placeRowHref(r, TREE_SECTIONS) : null;
  if (href) VIEW_ROWS.set(`${r.section}|${viewKey(Object.fromEntries(new URLSearchParams(href.split("?")[1])))}`, r);
}
/** The row of the tree a section page is exactly showing (/cafes?kind=bakery → Panaderías), or null. A typed text (`q`) does not
 * change it, unless that text is the row itself (Barberías). */
export const viewRow = (section: string, values: ViewValues): TreeRow | null =>
  VIEW_ROWS.get(`${section}|${viewKey(values)}`) ?? (values.q ? VIEW_ROWS.get(`${section}|${viewKey({ ...values, q: undefined })}`) : undefined) ?? null;

const lowerFirst = (s: string) => (/^[A-ZÁÉÍÓÚÑ]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
/** Name of a section page filtered by type («Playas», «Llanteras», «Moda»), or null when it shows the whole section. Two types
 * together say both («Bares, pubs y cervecerías»). */
export function placeViewLabel(section: string, values: ViewValues): Bilingual | null {
  const row = viewRow(section, values);
  if (row) return placeRowLabel(row);
  const old = activeSubcategory(section, values);
  if (old) return { es: old.es, en: old.en };
  const kinds = values.cuisine || isOn(values.soda) ? [] : (values.kind ?? "").split(",").filter(Boolean);
  const id = placeSection(section)?.id;
  const names = kinds.flatMap((kind): Bilingual[] => {
    const one = viewRow(section, { kind });
    if (one) return [placeRowLabel(one)];
    const es = id ? kindLabel(id, kind, false) : null, en = id ? kindLabel(id, kind, true) : null;
    return es && en ? [{ es, en }] : [];
  });
  if (!names.length) return null;
  const join = (list: string[], and: string) => list.map((n, i) => (i ? lowerFirst(n) : n)).reduce((a, n, i) => (i ? `${a}${i === list.length - 1 && !a.includes(` ${and} `) && !n.includes(` ${and} `) ? ` ${and} ` : ", "}${n}` : n), "");
  return { es: join(names.map((n) => n.es), "y"), en: join(names.map((n) => n.en), "and") };
}

/** The same in the language of the page. */
export const placeViewName = (section: string, values: Parameters<typeof placeViewLabel>[1], locale: string): string | null => {
  const label = placeViewLabel(section, values);
  return label ? label[locale as keyof Bilingual] ?? label.es : null;
};

/** One and several places of a filtered page, for «12 panaderías en Atenas», or null when its name cannot be counted
 * («Equipo médico»: «12 resultados de Equipo médico»). */
export function placeViewNoun(section: string, values: ViewValues): { es: { one: string; other: string }; en: { one: string; other: string } } | null {
  const row = viewRow(section, values), id = placeSection(section)?.id;
  if (!row || !id || row.cuisine || row.link === "restaurantes:sodas") return null;
  const label = placeRowLabel(row), kind = row.kind?.split(",")[0] ?? (values.kind ?? "").split(",")[0];
  const one = row.one ?? { es: kindLabel(id, kind, false) ?? "", en: kindLabel(id, kind, true) ?? "" };
  const plural = (single: string, many: string, en: boolean) => {
    if (!single) return false;
    const a = single.split(" "), b = many.split(" ");
    if (single === many) return !en && /^(?:Minisúper|Lavacar)$/.test(many);
    const at = en ? b.length - 1 : 0;
    return (en ? a.length === b.length : true) && /s$/.test(b[at] ?? "") && (a[at] ?? "").slice(0, 2).toLowerCase() === (b[at] ?? "").slice(0, 2).toLowerCase() && !/s$/.test(a[at] ?? "");
  };
  if (!plural(one.es, label.es, false) || !plural(one.en, label.en, true)) return null;
  return { es: { one: lowerFirst(one.es), other: lowerFirst(label.es) }, en: { one: lowerFirst(one.en), other: lowerFirst(label.en) } };
}

/** Address of the category of one place (its own type, or the one its name says), for the path of its page; null: the section. */
export function placeCategoryView(verticalId: string, kind: unknown, name = ""): { label: Bilingual; href: string } | null {
  const section = placeSectionById(verticalId)?.section;
  const row = section ? nameRow(section, name) ?? (typeof kind === "string" ? VIEW_ROWS.get(`${section}|${viewKey({ kind })}`) ?? CATEGORY_TREE.flatMap(headingRows).find((r) => r.section === section && r.kind?.split(",").includes(kind)) : undefined) : undefined;
  const href = row ? placeRowHref(row, TREE_SECTIONS) : null;
  return row && href ? { label: placeRowLabel(row), href } : null;
}

/** What one place IS, on its card, its pin and its page («Bar», «Panadería»): its type, or the name of its section when the data
 * has no useful type. `name`: a shop that its own name classifies (Barbería). */
const PLAIN_KINDS = new Set(["other", "office"]);
const NAME_ROWS = CATEGORY_TREE.flatMap(headingRows).filter((r) => r.q && r.one);
function nameRow(section: string, name: string): TreeRow | undefined {
  const words = name ? name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() : "";
  return words ? NAME_ROWS.find((r) => r.section === section && words.includes(r.q!)) : undefined;
}
export function placeTypeName(verticalId: string, kind: unknown, en: boolean, fallback = "", name = ""): string {
  const section = placeSectionById(verticalId)?.section ?? "", l = en ? "en" : "es";
  const byName = nameRow(section, name);
  if (byName) return byName.one![l];
  const own = PLAIN_KINDS.has(String(kind)) ? null : kindLabel(verticalId, kind, en);
  return own ?? SECTION_LABELS[section]?.[l] ?? fallback;
}

export const SECTION_LABELS: Readonly<Record<string, Bilingual>> = {
  ...Object.fromEntries(CATEGORY_TREE.flatMap((h) => headingRows(h).flatMap((r) => (r.section && isWholeSection(r) ? [[r.section, { es: r.es ?? "", en: r.en ?? "" }]] : [])))),
  ...MIXED_SECTIONS,
};

/** The categories of a section, as the options of its «Tipo» filter: the rows of the tree by type or by name, then the types
 * without a row. Never two kinds of business in one option (owner 2026-12-26). */
export function sectionTypes(section: string): { key: string; label: Bilingual; kind?: string; q?: string }[] {
  const def = placeSection(section);
  const rows = CATEGORY_TREE.flatMap(headingRows).filter((r) => r.section === section).flatMap((r) => {
    const params = new URLSearchParams(placeRowHref(r, TREE_SECTIONS)?.split("?")[1] ?? ""), kind = params.get("kind") ?? undefined, q = params.get("q") ?? undefined;
    return kind || q ? [{ key: q ?? kind!.split(",")[0]!, label: placeRowLabel(r), kind, q }] : [];
  });
  const listed = new Set(rows.flatMap((r) => r.kind?.split(",") ?? []));
  return [...rows, ...(def?.kinds ?? []).filter((k) => !listed.has(k.value)).map((k) => ({ key: k.value as string, label: { es: k.es, en: k.en }, kind: k.value as string, q: undefined }))];
}

/** The business row a service was merged into (one row per intent), with its page while its section is on; else null. */
export function mergedRowOfService(serviceId: string, enabled: readonly string[]): { row: TreeRow; label: Bilingual; href: string } | null {
  const row = SERVICE_PLACE.get(serviceId)?.category;
  if (!row?.services?.includes(serviceId)) return null;
  const href = placeRowHref(row, enabled);
  return href ? { row, label: placeRowLabel(row), href } : null;
}

const MERGED_ROWS = CATEGORY_TREE.flatMap(headingRows).filter((r) => r.services?.length);
/** Services merged into the row a section page is showing (/talleres?kind=tyres → cambio_llantas). Any other filter of type
 * is not a row, so it has none. A mixed section («ver todo») has those of all its rows: nobody is left out of it. */
export function servicesOfView(section: string, values: ViewValues): readonly string[] {
  const row = viewRow(section, values);
  if (row) return row.services ?? [];
  if (setKey(values.kind) || setKey(values.cuisine) || isOn(values.soda)) return [];
  return isMixedSection(section) ? [...new Set(MERGED_ROWS.filter((r) => r.section === section).flatMap((r) => r.services ?? []))]
    : MERGED_ROWS.find((r) => r.section === section && isWholeSection(r))?.services ?? [];
}
/** The row by name a page is showing, with the services it shares (Barberías: the accounts of «Peluquería y barbería» that say
 * so), or null. */
export function sharedServicesOfView(section: string, values: ViewValues): { q: string; services: readonly string[] } | null {
  const row = viewRow(section, values);
  return row?.q ? { q: row.q, services: row.shares ?? [] } : null;
}
