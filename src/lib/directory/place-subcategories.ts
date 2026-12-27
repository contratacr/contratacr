import { MIN_VALUE_PLACES } from "./section-filters";

/**
 * Subcategories of the place sections (taxonomy study 2026-12-09, rollout step 1: menus and pages on the CURRENT data, no
 * migration). Each one is a filter URL that already works (`/tiendas?kind=clothes,shoes,jewelry`, `/restaurantes?cuisine=pizza`,
 * `/restaurantes?soda=1`, `/cafes?kind=bar`); only existing `attributes.kind` values and cuisine slugs are used, so
 * parseSearchParams never rejects a link. Its icon is the `section:variant` entry of lib/visuals/section-visuals.ts (key),
 * the same in /servicios, the /tiendas picker and the map pins. Plain module: server pages and client screens import it.
 * A subcategory with fewer than MIN_VALUE_PLACES places is hidden (counts from the server, never fetched on the client).
 */
export type SubcategorySection = "tiendas" | "restaurantes" | "cafes";
export type PlaceSubcategory = {
  /** `section:variant`: id of its icon in section-visuals.ts and of its row in /servicios. */
  key: string;
  section: SubcategorySection;
  es: string;
  en: string;
  /** Existing section filter: kind values, cuisine slugs (OR) or the soda flag. */
  kinds?: readonly string[];
  cuisines?: readonly string[];
  soda?: true;
  /** A group of the old menus (owner 2026-12-26: every category is one kind of business). Kept only so its shared addresses
   * still open with their name and for the pins; never a row, a filter or a search result. */
  old?: true;
  /** Other words people type for it (search suggestions only, never shown). */
  aliases?: readonly string[];
};

const tienda = (v: string, es: string, en: string, kinds: string[], old?: true): PlaceSubcategory => ({ key: `tiendas:${v}`, section: "tiendas", es, en, kinds, ...(old ? { old } : {}) });
const cocina = (v: string, es: string, en: string, cuisines: string[]): PlaceSubcategory => ({ key: `restaurantes:${v}`, section: "restaurantes", es, en, cuisines });

export const PLACE_SUBCATEGORIES: readonly PlaceSubcategory[] = [
  // Restaurants by type. «Sodas y comida típica» is the soda flag: since migration 690 the soda filter of dir_search (and its
  // chip count) means soda OR cuisine comida-tipica. Before 690 is applied the same link lists the sodas only (710 places).
  // Never add cuisine=comida-tipica to the link: soda and cuisine are joined with AND, it would narrow the list.
  { key: "restaurantes:sodas", section: "restaurantes", es: "Sodas y comida típica", en: "Sodas and Costa Rican food", soda: true },
  cocina("pizza", "Pizza", "Pizza", ["pizza"]),
  cocina("pollo", "Pollo", "Chicken", ["pollo"]),
  cocina("hamburguesas", "Hamburguesas", "Burgers", ["hamburguesas"]),
  cocina("mariscos", "Mariscos", "Seafood", ["mariscos"]),
  cocina("mexicana", "Mexicana", "Mexican", ["mexicana"]),
  cocina("china", "China", "Chinese", ["china"]),
  cocina("italiana", "Italiana", "Italian", ["italiana"]),
  cocina("japonesa", "Japonesa y sushi", "Japanese and sushi", ["japonesa"]),
  cocina("carnes", "Carnes y parrilla", "Steak and grill", ["carnes"]),
  cocina("sandwiches", "Sándwiches", "Sandwiches", ["sandwiches"]), // «Desayunos» is its own category (owner 2026-12-22)
  cocina("asiatica", "Asiática", "Asian", ["asiatica"]),
  // Cafés: each type is its own category (owner 2026-12-26); bakeries, pastry and ice cream shops are rows by kind of the tree.
  { key: "cafes:cafeterias", section: "cafes", es: "Cafeterías", en: "Coffee shops", kinds: ["cafe"] },
  { key: "cafes:bares", section: "cafes", es: "Bares", en: "Bars", kinds: ["bar"] },
  { key: "cafes:postres", section: "cafes", es: "Panaderías y postres", en: "Bakeries and desserts", kinds: ["bakery", "pastry", "ice_cream"], old: true },
  // Stores split by what they sell. «Otra tienda» (other) stays only in /tiendas. 2026-12-09 (step 3): each list also takes the
  // kinds the OSM reclassification split out of it (taxonomy-reclassify.mjs), so no store leaves its subcategory.
  tienda("moda", "Moda", "Fashion", ["clothes", "shoes", "jewelry", "bags", "second_hand"], true),
  tienda("tecnologia", "Tecnología y celulares", "Technology and phones", ["mobile_phone", "telecom", "electronics", "computer", "video_games", "photo"], true),
  tienda("hogar", "Hogar y decoración", "Home and decor", ["furniture", "mattress", "home_decor", "appliance"], true),
  tienda("deportes", "Deportes y bicicletas", "Sports and bicycles", ["sports", "outdoor", "bicycle"], true),
  tienda("libros", "Libros y papelería", "Books and stationery", ["books", "stationery", "copyshop"], true),
  tienda("regalos", "Regalos, juguetes y fiestas", "Gifts, toys and parties", ["gift", "toys", "baby", "party", "crafts"], true),
  { ...tienda("floristerias", "Floristerías", "Flower shops", ["florist"]), aliases: ["Tiendas de flores", "Florists"] },
  tienda("departamentos", "Tiendas por departamentos", "Department stores", ["department_store"]),
];

export const subcategoryByKey = (key: string) => PLACE_SUBCATEGORIES.find((s) => s.key === key) ?? null;
export const subcategoriesOf = (section: string) => PLACE_SUBCATEGORIES.filter((s) => s.section === section);

/** URL parameters of a subcategory (the others are cleared so two subcategories never stack). */
export function subcategoryParams(s: PlaceSubcategory): { kind: string | undefined; cuisine: string | undefined; soda: string | undefined } {
  return { kind: s.kinds?.join(","), cuisine: s.cuisines?.join(","), soda: s.soda ? "1" : undefined };
}
export function subcategoryHref(s: PlaceSubcategory): string {
  // Plain k=v (values are [a-z_-]): the same URL as «Más categorías» (/tiendas?kind=clothes,shoes), not kind=clothes%2Cshoes.
  return `/${s.section}?${Object.entries(subcategoryParams(s)).flatMap(([k, v]) => (v ? [`${k}=${v}`] : [])).join("&")}`;
}

const sameSet = (a: readonly string[] | undefined, csv: string | undefined) => {
  const b = String(csv ?? "").split(",").filter(Boolean);
  return (a?.length ?? 0) === b.length && b.length > 0 && b.every((x) => a!.includes(x));
};
/** The subcategory the current filters are exactly (kind / cuisine / soda), or null. */
export function activeSubcategory(section: string, values: Record<string, string | undefined>): PlaceSubcategory | null {
  const soda = values.soda === "1" || values.soda === "true";
  return subcategoriesOf(section).find((s) =>
    s.soda ? soda && !values.kind && !values.cuisine
      : s.kinds ? sameSet(s.kinds, values.kind) && !values.cuisine && !soda
        : sameSet(s.cuisines, values.cuisine) && !values.kind && !soda) ?? null;
}

/** Places per subcategory key; null = unknown (then every subcategory is shown). */
export type SubcategoryCounts = Record<string, number>;
/** Counts from the section data: kind counts (dir_facets) and cuisine/soda counts (dir_section_filter_stats). Cuisine
 * counts are summed, so a place with two listed cuisines counts twice: only used against the minimum. */
export function subcategoryCounts(data: { kinds?: Partial<Record<SubcategorySection, { value: string | number; count: number }[] | undefined>>; cuisines?: { value: string; count: number }[]; soda?: number }): SubcategoryCounts {
  const out: SubcategoryCounts = {};
  for (const s of PLACE_SUBCATEGORIES) {
    if (s.kinds) {
      const list = data.kinds?.[s.section];
      if (list) out[s.key] = list.filter((x) => s.kinds!.includes(String(x.value))).reduce((n, x) => n + x.count, 0);
    } else if (s.cuisines) {
      if (data.cuisines) out[s.key] = data.cuisines.filter((x) => s.cuisines!.includes(x.value)).reduce((n, x) => n + x.count, 0);
    } else if (s.soda && typeof data.soda === "number") out[s.key] = data.soda;
  }
  return out;
}
/** Shown when its count is unknown or reaches the minimum; `keep` (the active one) always stays. */
export const subcategoryShown = (s: PlaceSubcategory, counts: SubcategoryCounts | null, keep?: string | null) =>
  s.key === keep || !counts || counts[s.key] == null || counts[s.key] >= MIN_VALUE_PLACES;

/** Icon key of one place for its map pin: the active subcategory, else the first one its data matches, else its section. */
export function placeVisualKey(section: string | null, attributes: Record<string, unknown>, active?: PlaceSubcategory | null): string | null {
  if (!section) return null;
  if (active && active.section === section) return active.key;
  const kind = typeof attributes.kind === "string" ? attributes.kind : null;
  const cuisines = Array.isArray(attributes.cuisines) ? attributes.cuisines.filter((x): x is string => typeof x === "string") : [];
  const hit = subcategoriesOf(section).find((s) =>
    s.kinds ? !!kind && s.kinds.includes(kind) : s.cuisines ? cuisines.some((c) => s.cuisines!.includes(c)) : s.soda ? attributes.soda === true || cuisines.includes("comida-tipica") : false);
  return hit?.key ?? section;
}

/** Icon key of the pins of a filtered page: its subcategory, else its one type (section-visuals.ts; a type without an entry there
 * shows the icon of its section). */
export const pinVisual = (section: string, values: Record<string, string | undefined>, active: PlaceSubcategory | null): { key: string } | null =>
  active ?? (values.kind && !values.kind.includes(",") ? { key: `${section}:${values.kind}` } : null);
