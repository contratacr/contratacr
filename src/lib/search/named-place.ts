import { normalizeIntentText, stripSearchNoise } from "@/lib/directory/vertical-vocabulary";
import { getAllCategories, getCategoryLabel } from "@/lib/data/categories";
import { subcategoryByKey } from "@/lib/directory/place-subcategories";
import { isWholeSection, mergedRowOfService, placeRowsOn, type Bilingual, type TreeRow } from "@/lib/directory/group-tree";
import { isBusinessServiceId } from "@/lib/directory/service-business-sections";
import { suggestionConceptKey } from "@/lib/search/suggestion-dedupe";

/**
 * A DISH, A CUISINE OR A PRODUCT IS A BUSINESS SEARCH (QA 2026-12-23): «pizza» opened cooking classes, «pollo» the
 * butchers and «zapatos» the shoe repair, all with 0 results, because each word is also an alias of some service. General
 * rule: when the WHOLE text names one business category of the tree (its own name, «comida X», «tienda de X» or one of the
 * words below), it wins over any alias of a service. A service whose own name is that text always keeps it («Pintura»,
 * «Muebles»), and so does any longer request («clases de cocina», «reparar zapatos»).
 */

/** Sections where a product alone («zapatos», «comida china») means its shops. Beauty, vets, workshops, health, gyms… also name a trade: not here. */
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
  "p-restaurantes:sodas": ["soda", "comida típica"],
  "p-cafes:cafeterias": ["cafetería", "café", "coffee", "coffee shop", "cafe shop", "donde tomar café"],
  "p-cafes:bares": ["bar", "cantina"],
  "p-cafes-pub": ["pub", "cervecería", "brewery", "brewpub"],
  "p-cafes-bakery": ["panadería", "pan", "bakery", "bread"],
  "p-cafes-pastry": ["pastelería", "repostería", "pastry shop", "cake shop"],
  "p-cafes-ice_cream": ["heladería", "helado", "ice cream", "ice cream shop", "ice cream parlor"],
  "p-cocina-postres": ["postre", "desserts"],
  "p-tiendas-clothes": ["ropa", "tienda de ropa", "ropa de mujer", "ropa de hombre", "moda", "boutique", "clothes", "clothing", "clothing store", "fashion"],
  "p-tiendas-jewelry": ["joyería", "joyas", "jewelry", "jewelry store", "jeweler"],
  "p-tiendas-q-reloj": ["relojería", "reloj", "watches", "watch store"],
  "p-tiendas-variety_store": ["bazar", "variety store"],
  "p-tiendas-sports": ["artículos deportivos", "tienda deportiva", "sporting goods"],
  "p-tiendas-gift": ["regalo", "gifts"],
  "p-tiendas-agrarian": ["agroservicio", "farm supply"],
  "p-tiendas-garden_centre": ["vivero", "plant nursery", "garden center"],
  "p-tiendas-copyshop": ["fotocopias", "copy shop"],
  "p-pulperias-pulperia": ["pulpería", "pulperida", "pulpe", "abastecedor", "corner store", "convenience store"],
  "p-pulperias-minisuper": ["minisúper", "mini súper", "minisupers", "minimarket", "mini market"],
  "p-ferreterias-hardware": ["ferretería", "hardware store", "materiales de construcción", "building materials", "depósito de materiales"],
  "p-ferreterias-paint": ["tienda de pinturas", "paint store"],
  "p-mercados-y-carnicerias-butcher": ["carnicería", "butcher", "butcher shop"],
  "p-mercados-y-carnicerias-market": ["feria del agricultor", "mercado", "farmers market", "mercado municipal", "mercado central"],
  "p-mercados-y-carnicerias-natural": ["macrobiótica", "tienda naturista", "health food store"],
  "p-bancos-bank": ["banco", "bank"],
  "p-bancos-atm": ["cajero", "cajero automático", "atm"],
  "p-bancos-exchange": ["casa de cambio", "currency exchange"],
  "p-hospedaje-hotel": ["hotel"],
  "p-hospedaje-hostel": ["hostal", "hostel"],
  "p-hospedaje-motel": ["motel"],
  "p-hospedaje-cabins": ["cabina", "cabins"],
  "p-hospedaje-camping": ["camping", "campsite"],
  "p-belleza-hairdresser": ["salón de belleza", "sala de belleza", "peluquería", "beauty salon", "hair salon"],
  "p-belleza-q-barber": ["barbería", "barbero", "barber shop", "barbershop", "barber"],
  "p-veterinarias-veterinary": ["veterinaria", "vet", "veterinary clinic"],
  "p-veterinarias-pet_shop": ["tienda de mascotas", "pet shop", "pet store"],
  "p-gimnasios-gym": ["gimnasio", "gym"],
  "p-talleres-repair": ["taller mecánico", "taller", "auto repair shop", "car repair shop"],
  "p-talleres-tyres": ["llantera", "tire shop"],
  "p-talleres-parts": ["repuestera", "auto parts"],
  "p-tours-museum": ["museo", "museum"],
  "p-tours-gallery": ["galería de arte", "art gallery"],
  "p-tiendas-shoes": ["zapato", "shoes", "calzado"],
  "p-tiendas-second_hand": ["ropa americana", "ropa usada", "ropa de segunda mano"],
  "p-tiendas-furniture": ["mueblería"],
  "p-tiendas-appliance": ["appliances"],
  "p-tiendas-books": ["librería", "libro", "books", "bookstore"],
  "p-tiendas-stationery": ["papelería", "útiles escolares", "school supplies"],
  "p-tiendas-toys": ["juguetería", "juguete", "toys"],
  "p-tiendas-cosmetics": ["perfume", "perfumería"],
  "p-tiendas-fabric": ["tela", "fabrics"],
  "p-mercados-y-carnicerias-greengrocer": ["verdulería", "frutería", "verduras", "frutas", "frutas y verduras"],
  "p-mercados-y-carnicerias-seafood": ["pescadería", "fish market"],
  "p-mercados-y-carnicerias-dairy": ["queso", "lácteo", "quesería"],
  "p-transporte-bus_station": ["terminal de buses", "bus station", "bus terminal"],
  "p-transporte-airport": ["aeropuerto", "aeródromo", "airport"],
  "p-transporte-car_rental": ["alquiler de carros", "rent a car", "rentacar", "car rental"],
};

/** «Tiendas de fotografía», «Tiendas de celulares»: alone, the word asks for the person who does it or repairs it as often
 * as for the shop, so it keeps the service search (the shops are still suggested). */
const NOT_A_PRODUCT = new Set(["fotografía", "celulares", "computadoras", "bicicletas", "electrodomésticos"]);

/** Words of a trade as much as of a place («uñas», «dentista»): the search keeps the professionals; the assistant, which answers with
 * both, needs to know which category of its section each one is. */
const TRADE_WORDS: Readonly<Record<string, readonly string[]>> = {
  "p-belleza-beauty": ["estética", "uñas", "spa", "manicure", "nail salon", "microblading", "cejas"],
  "p-belleza-tattoo": ["tatuaje", "tatuador", "tattoo", "piercing"],
  "p-ferreterias-paint": ["pintura", "pinturería", "venta de pintura"],
  "p-gimnasios-crossfit": ["box"],
  "p-gimnasios-dance": ["zumba"],
  "p-gimnasios-martial_arts": ["boxeo"],
  "p-gimnasios-yoga": ["pilates"],
  "p-salud-dentist": ["dentista", "odontología", "dentist", "blanqueamiento dental"],
  "p-salud-hospital": ["emergencias"],
  "p-salud-laboratory": ["laboratorio clínico"],
  "p-salud-physiotherapy": ["fisioterapia"],
  "p-talleres-inspection": ["riteve", "revisión técnica", "dekra"],
  "p-talleres-parts": ["repuestos", "autorepuestos"],
  "p-talleres-tyres": ["yantera", "vulcanizadora", "tyre shop", "alineado y balanceo"],
  "p-bancos-atm": ["sacar plata"],
  "p-bancos-exchange": ["cambiar dólares"],
  "p-transporte-ferry": ["ferry"],
  "p-veterinarias-pet_shop": ["petshop", "alimento para perro", "comida para perro", "comida para gato", "concentrado para perro"],
  "p-veterinarias-grooming": ["estética canina", "grooming"],
};

export type NamedPlace = { key: string; section: string; label: Bilingual; href: string; row: TreeRow };

const indexes = new Map<string, Map<string, NamedPlace>>();
function indexFor(enabled: readonly string[]): Map<string, NamedPlace> {
  const id = enabled.join("|");
  const known = indexes.get(id);
  if (known) return known;
  const index = new Map<string, NamedPlace>();
  // Singular and plural: the concept key alone does not join «juguete» and «juguetes».
  const add = (text: string, place: NamedPlace) => { for (const key of [conceptOf(text), conceptOf(`${text}s`)]) if (key && !index.has(key)) index.set(key, place); };
  // Every category answers to its own whole name, in any section (owner 2026-12-26).
  const rows = placeRowsOn(enabled).filter(({ row }) => !isWholeSection(row));
  const places = rows.map(({ key, label, href, row }) => ({ row, place: { key: row.link ?? key, section: row.section!, label, href, row }, key }));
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
      if (product && PRODUCT_SECTIONS.has(row.section!) && !NOT_A_PRODUCT.has(product)) add(product, place);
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
  // Its professionals are listed in that category too («Joyería», «barbería» of «Peluquería y barbería»): nobody is lost.
  if (place.row.shares?.includes(item.id) || mergedRowOfService(item.id, [place.section])?.href === place.href) return false;
  if (names.some((name) => conceptOf(name) === concept)) return true;
  // A word reviewed for the category (WORDS) only gives way to the whole name of a service, not to half of one.
  return !(WORDS[place.row.link ? `p-${place.row.link}` : place.key] ?? []).some((word) => conceptOf(word) === concept)
    && names.some((name) => name.split(/,|&|\/| y | e | and /i).some((half) => conceptOf(half) === concept));
});

/** The business category the whole text names («sushi», «zapatos en Heredia», «comida china cerca de mí»), or null. */
export function namedPlace(text: string, enabled: readonly string[]): NamedPlace | null {
  if (!enabled.length) return null;
  const concept = conceptOf(stripSearchNoise(text).replace(/^(?:el|la|los|las|un|una|unos|unas) /, ""));
  const place = concept.length >= 3 ? indexFor(enabled).get(concept) : undefined;
  return place && !isServiceName(concept, place) ? place : null;
}

/** The category of a section a word belongs to, also when a professional does it (for the assistant). */
export function placeOfWord(word: string, section: string, enabled: readonly string[]): NamedPlace | null {
  const concept = conceptOf(word), place = indexFor(enabled).get(concept);
  if (place?.section === section) return place;
  const key = Object.keys(TRADE_WORDS).find((k) => TRADE_WORDS[k].some((w) => conceptOf(w) === concept));
  const row = key ? placeRowsOn(enabled).find((r) => r.key === key && r.row.section === section) : undefined;
  return row ? { key: row.key, section, label: row.label, href: row.href, row: row.row } : null;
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
export function namedPlaceFilter(place: NamedPlace): { kind?: string; cuisine?: string; soda?: "1"; q?: string } {
  const params = new URLSearchParams(place.href.split("?")[1] ?? "");
  const kind = params.get("kind"), cuisine = params.get("cuisine"), q = params.get("q");
  return { ...(kind ? { kind } : {}), ...(cuisine ? { cuisine } : {}), ...(params.get("soda") ? { soda: "1" } : {}), ...(q ? { q } : {}) };
}

/** The category named inside a longer text («panadería artesanal», «bar con música») of a section, or null: the list keeps that type
 * and looks for the rest as text. The longest words win. */
export function namedPlaceInside(text: string, section: string, enabled: readonly string[]): NamedPlace | null {
  if (!enabled.length) return null;
  const words = stripSearchNoise(text).split(" ").filter(Boolean).slice(0, 12), index = indexFor(enabled);
  for (let n = Math.min(4, words.length - 1); n >= 1; n--) for (let i = 0; i + n <= words.length; i++) {
    const place = index.get(conceptOf(words.slice(i, i + n).join(" ")));
    if (place?.section === section && (place.row.kind || place.row.link) && !place.row.cuisine) return place;
  }
  return null;
}
