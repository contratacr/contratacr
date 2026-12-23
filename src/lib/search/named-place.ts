import { normalizeIntentText, stripSearchNoise } from "@/lib/directory/vertical-vocabulary";
import { getAllCategories, getCategoryLabel } from "@/lib/data/categories";
import { subcategoryByKey } from "@/lib/directory/place-subcategories";
import { mergedRowOfService, placeRowsOn, type Bilingual } from "@/lib/directory/group-tree";
import { isBusinessServiceId } from "@/lib/directory/service-business-sections";
import { suggestionConceptKey } from "@/lib/search/suggestion-dedupe";

/**
 * A DISH, A CUISINE OR A PRODUCT IS A BUSINESS SEARCH (QA 2026-12-23): «pizza» opened cooking classes, «pollo» the
 * butchers and «zapatos» the shoe repair, all with 0 results, because each word is also an alias of some service. General
 * rule: when the WHOLE text names one business category of the tree (its own name, «comida X», «tienda de X» or one of the
 * words below), it wins over any alias of a service. A service whose own name is that text always keeps it («Pintura»,
 * «Muebles»), and so does any longer request («clases de cocina», «reparar zapatos»).
 */

/** Sections where people name what they eat or buy. Beauty, vets, workshops, health, gyms… also name a trade: not here. */
const PRODUCT_SECTIONS = new Set(["restaurantes", "cafes", "tiendas", "mercados-y-carnicerias", "pulperias"]);

/** What people type for a category whose name does not say it, by row key of the tree. Whole searches only. */
const WORDS: Readonly<Record<string, readonly string[]>> = {
  "p-restaurantes:pizza": ["pizza", "piza", "pizzería", "pizza a domicilio", "pizza delivery"],
  "p-restaurantes:pollo": ["pollo", "pollo frito", "pollo asado", "pollo a la leña", "chicken", "fried chicken"],
  "p-restaurantes:hamburguesas": ["hamburguesa", "burger", "hamburger"],
  "p-restaurantes:mariscos": ["mariscos", "marisquería", "ceviche", "restaurante de mariscos", "seafood", "seafood restaurant"],
  "p-restaurantes:mexicana": ["taco", "burrito", "tacos mexicanos"],
  "p-restaurantes:china": ["comida china", "arroz cantonés", "chop suey"],
  "p-restaurantes:italiana": ["pasta", "lasaña"],
  "p-restaurantes:japonesa": ["sushi", "ramen", "sushi bar"],
  "p-restaurantes:carnes": ["parrillada", "churrasco", "steakhouse"],
  "p-restaurantes:sandwiches": ["sándwich", "emparedado", "sandwich"],
  "p-restaurantes:asiatica": ["restaurante asiático"],
  "p-cocina-vegetariana": ["comida vegana", "restaurante vegano", "vegan food"],
  "p-cocina-comida-rapida": ["comida rápida", "comidas rápidas", "fast food"],
  "p-cocina-desayunos": ["desayuno", "breakfast"],
  "p-cafes:cafeterias": ["café", "coffee", "coffee shop", "donde tomar café"],
  "p-cafes:postres": ["postre", "desserts"],
  "p-cafes-ice_cream": ["helado", "ice cream"],
  "p-tiendas:moda": ["ropa", "tienda de ropa", "ropa de mujer", "ropa de hombre", "clothes", "clothing", "clothing store"],
  "p-tiendas-shoes": ["zapato", "shoes", "calzado"],
  "p-tiendas-second_hand": ["ropa americana", "ropa usada", "ropa de segunda mano"],
  "p-tiendas-furniture": ["mueblería"],
  "p-tiendas-appliance": ["appliances"],
  "p-tiendas-books": ["libro", "books"],
  "p-tiendas-stationery": ["útiles escolares", "school supplies"],
  "p-tiendas-toys": ["juguete", "toys"],
  "p-tiendas-cosmetics": ["perfume", "perfumería"],
  "p-tiendas-fabric": ["tela", "fabrics"],
  "p-mercados-y-carnicerias-greengrocer": ["verdulería", "frutería"],
  "p-mercados-y-carnicerias-seafood": ["pescadería"],
  "p-mercados-y-carnicerias-dairy": ["queso", "lácteo"],
};

/** «Tiendas de fotografía», «Tiendas de celulares»: alone, the word asks for the person who does it or repairs it as often
 * as for the shop, so it keeps the service search (the shops are still suggested). */
const NOT_A_PRODUCT = new Set(["fotografía", "celulares", "computadoras", "bicicletas", "electrodomésticos"]);

export type NamedPlace = { key: string; section: string; label: Bilingual; href: string };

const indexes = new Map<string, Map<string, NamedPlace>>();
function indexFor(enabled: readonly string[]): Map<string, NamedPlace> {
  const id = enabled.join("|");
  const known = indexes.get(id);
  if (known) return known;
  const index = new Map<string, NamedPlace>();
  // Singular and plural: the concept key alone does not join «juguete» and «juguetes».
  const add = (text: string, place: NamedPlace) => { for (const key of [conceptOf(text), conceptOf(`${text}s`)]) if (key && !index.has(key)) index.set(key, place); };
  const rows = placeRowsOn(enabled).filter(({ row }) => (row.link || row.kind || row.cuisine) && PRODUCT_SECTIONS.has(row.section!));
  const places = rows.map(({ key, label, href, row }) => ({ row, place: { key: row.link ?? key, section: row.section!, label, href }, key }));
  // The reviewed words first: a word listed for one category is never taken by the generated names of another.
  for (const { key, place } of places) for (const word of WORDS[key] ?? []) add(word, place);
  for (const { row, place } of places) {
    const { es, en } = place.label;
    if (row.section === "restaurantes" && (row.cuisine || subcategoryByKey(row.link ?? "")?.cuisines)) {
      // «Peruana», «India» alone may be a language or a person: they need «comida» or «restaurante».
      for (const word of [`comida ${es}`, `restaurante ${es}`, `restaurante de comida ${es}`]) add(word, place);
      for (const word of [`${en} food`, `${en} restaurant`]) add(word, place);
      continue;
    }
    for (const word of [es, en, ...(subcategoryByKey(row.link ?? "")?.aliases ?? [])]) {
      add(word, place);
      // «Tiendas de zapatos» is also just «zapatos».
      const product = /^tiendas de (.+)$/i.exec(word)?.[1];
      if (product && !NOT_A_PRODUCT.has(product)) add(product, place);
    }
  }
  indexes.set(id, index);
  return index;
}
const conceptOf = (text: string) => suggestionConceptKey(normalizeIntentText(text));

const namesOf = (id: string, label: string) => [label, getCategoryLabel(id, "es"), getCategoryLabel(id, "en")];
/** A live service (not a business type kept in the old catalogue) whose own name is this text, or one half of it
 * («Fotografía y video»). The half of a service already merged in that same category («Colchones y descanso») does not count. */
const isServiceName = (concept: string, place: NamedPlace) => getAllCategories().some((item) => {
  if (isBusinessServiceId(item.id)) return false;
  const names = namesOf(item.id, item.label);
  if (names.some((name) => conceptOf(name) === concept)) return true;
  return mergedRowOfService(item.id, [place.section])?.href !== place.href
    && names.some((name) => name.split(/,|&|\/| y | e | and /i).some((half) => conceptOf(half) === concept));
});

/** The business category the whole text names («sushi», «zapatos en Heredia», «comida china cerca de mí»), or null. */
export function namedPlace(text: string, enabled: readonly string[]): NamedPlace | null {
  if (!enabled.length) return null;
  const concept = conceptOf(stripSearchNoise(text).replace(/^(?:el|la|los|las|un|una|unos|unas) /, ""));
  const place = concept.length >= 3 ? indexFor(enabled).get(concept) : undefined;
  return place && !isServiceName(concept, place) ? place : null;
}

/** The same while it is being typed («hambur», «zapat»), unless a live service has that word in its name. */
export function namedPlaceTyping(text: string, enabled: readonly string[]): NamedPlace | null {
  const whole = namedPlace(text, enabled);
  if (whole || !enabled.length) return whole;
  const typed = normalizeIntentText(text);
  if (typed.length < 4) return null;
  const inName = (label: string) => ` ${normalizeIntentText(label)}`.includes(` ${typed}`);
  if (getAllCategories().some((item) => !isBusinessServiceId(item.id) && namesOf(item.id, item.label).some(inName))) return null;
  for (const [concept, place] of indexFor(enabled)) if (!concept.includes(" ") && concept.startsWith(typed)) return place;
  return null;
}

/** The filter of that category inside its section page (kind or cuisine), for the results of an old or shared ?q= link. */
export function namedPlaceFilter(place: NamedPlace): { kind?: string; cuisine?: string } {
  const params = new URLSearchParams(place.href.split("?")[1] ?? "");
  const kind = params.get("kind"), cuisine = params.get("cuisine");
  return { ...(kind ? { kind } : {}), ...(cuisine ? { cuisine } : {}) };
}
