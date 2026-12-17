import { VERTICAL_VOCABULARY, matchVerticals, normalizeIntentText, stripSearchNoise, type DirectoryVertical } from "@/lib/directory/vertical-vocabulary";
import { idiomaDe } from "@/lib/prefijo-de-idioma";
import { PROVINCES } from "@/lib/data/cr-geography";
import { PLACE_SUBCATEGORIES } from "@/lib/directory/place-subcategories";
import { TREE_VIEWS, treeLinkHref } from "@/lib/directory/group-tree";

// ONE SEARCH FOR EVERYTHING (owner, 2026-11-19, Yelp style): the header/home
// search finds professional services AND the place directory. Client-safe (no
// server flags here): callers pass the sections that are ON, from
// useSiteFeatures().directorySections — empty while DIR_ENABLED is off, so the
// directory never shows where it is disabled.

/** Short section names (menu, home band and search suggestions). */
export const DIRECTORY_SECTION_LABELS: Record<string, { es: string; en: string }> = {
  restaurantes: { es: "Restaurantes", en: "Restaurants" },
  cafes: { es: "Cafeterías y bares", en: "Coffee shops and bars" },
  supermercados: { es: "Supermercados", en: "Supermarkets" },
  pulperias: { es: "Pulperías", en: "Corner stores" },
  farmacias: { es: "Farmacias", en: "Pharmacies" },
  ferreterias: { es: "Ferreterías", en: "Hardware stores" },
  gasolineras: { es: "Gasolineras", en: "Fuel stations" },
  talleres: { es: "Talleres", en: "Auto repair" },
  hospedaje: { es: "Hospedaje", en: "Lodging" },
  tours: { es: "Tours", en: "Tours" },
  belleza: { es: "Belleza", en: "Beauty" },
  gimnasios: { es: "Gimnasios", en: "Gyms" },
  veterinarias: { es: "Veterinarias", en: "Vets and pets" },
  salud: { es: "Salud", en: "Health" },
  bancos: { es: "Bancos y cajeros", en: "Banks and ATMs" },
  parqueos: { es: "Parqueos", en: "Parking" },
  lavacar: { es: "Lavacar", en: "Car washes" },
  atracciones: { es: "Atracciones", en: "Attractions" },
  tiendas: { es: "Tiendas", en: "Stores" },
  "centros-comerciales": { es: "Centros comerciales", en: "Shopping centers" },
  "mercados-y-carnicerias": { es: "Mercados y carnicerías", en: "Markets and butchers" },
  tramites: { es: "Trámites", en: "Public offices" },
  educacion: { es: "Educación", en: "Education" },
  transporte: { es: "Transporte", en: "Transport" },
};

export function directorySectionLabel(section: string, locale: string): string {
  const label = DIRECTORY_SECTION_LABELS[section];
  return label ? label[idiomaDe(locale)] : section;
}

const PLACEHOLDER_CLASSIC = { es: "¿Qué necesita hoy?", en: "What do you need today?" };
/** Examples alternate business, service, business, service (static: first paint is final, no location or permission needed). */
const PLACEHOLDER_SHORT = { es: "Restaurantes, electricista, farmacias", en: "Restaurants, electrician, pharmacies" };
const PLACEHOLDER_FULL = {
  es: "Restaurantes, electricista, veterinarias, plomería, farmacias, limpieza de casas, supermercados, mecánico",
  en: "Restaurants, electrician, vets, plumbing, pharmacies, house cleaning, supermarkets, mechanic",
};
/** Desktop navbar field (QA 2026-11-28): it shares the bar with «Ubicación» and was clipped to «Profesionales o lug» at
 * 1280 px (narrower still at 1024). One word always fits; the field's aria-label keeps the full meaning. */
const PLACEHOLDER_COMPACT = { es: "Buscar", en: "Search" };

/** Placeholder of the unified search field (directory on) or the classic one. */
export function unifiedSearchPlaceholder(locale: string, directoryOn: boolean, short: boolean | "compact" = false): string {
  const l = idiomaDe(locale);
  if (!directoryOn) return PLACEHOLDER_CLASSIC[l];
  return (short === "compact" ? PLACEHOLDER_COMPACT : short ? PLACEHOLDER_SHORT : PLACEHOLDER_FULL)[l];
}

/**
 * Rolling examples of the home hero search with the directory on (2026-12-09): businesses alternate with services
 * («Busque restaurantes», «Busque electricidad», «Busque farmacias»…), like the directory-nav placeholder. Static and in
 * this order, so the first word painted by the server is the final one. Only sections that are on.
 */
const HERO_BUSINESS_EXAMPLES: { section: string; es: string; en: string }[] = [
  { section: "restaurantes", es: "restaurantes", en: "restaurants" },
  { section: "farmacias", es: "farmacias", en: "pharmacies" },
  { section: "supermercados", es: "supermercados", en: "supermarkets" },
  { section: "veterinarias", es: "veterinarias", en: "vets" },
  { section: "ferreterias", es: "ferreterías", en: "hardware stores" },
  { section: "gasolineras", es: "gasolineras", en: "fuel stations" },
];
export function heroBusinessExamples(enabled: readonly string[], locale: string): string[] {
  const l = idiomaDe(locale);
  return HERO_BUSINESS_EXAMPLES.filter((x) => enabled.includes(x.section)).map((x) => x[l]);
}
/** business, service, business, service… (the business goes first). */
export function alternateExamples(businesses: readonly string[], services: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < Math.max(businesses.length, services.length); i++) {
    if (businesses[i]) out.push(businesses[i]);
    if (services[i]) out.push(services[i]);
  }
  return [...new Set(out)];
}

// A section word inside a phrase that is clearly something else («bomba de agua», «comida para eventos», «peluquería
// canina», «pintura de carros»): that section is skipped, so the search stays with the professionals.
const NOT_THIS_SECTION: Record<string, RegExp> = {
  gasolineras: /\b(agua|incendios?|piscina|farmacia)\b|^gas$/,
  restaurantes: /\b(perros?|gatos?|mascotas?|eventos?|fiestas?|chef)\b/,
  belleza: /\b(canina|perros?|mascotas?)\b/,
  ferreterias: /\b(carros?|autos?|enderezado|chapa)\b/,
  talleres: /\b(bicicletas?|bicis?|cletas?)\b/,
  tiendas: /\b(reparar|reparacion|arreglar|arreglos|costura|lavar|lavado|tecnico|personalizad[oa]s?|mascotas?)\b/,
  transporte: /\b(al aeropuerto|turismo|privado|mascotas?)\b/,
  farmacias: /\b(alternativa|estetica|general)\b/,
  cafes: /\b(gourmet|clases?|curso)\b/,
  tramites: /\bgestor(ia)?\b/,
  hospedaje: /\b(perros?|gatos?|mascotas?)\b/,
};
/** Section words that only count when they are the whole search: inside a phrase they usually describe something else. */
const NEVER_INSIDE_A_PHRASE = new Set(["a domicilio", "delivery", "tienda", "comer", "electronica", "spinning"]);

const termsBySection = new Map<string, string[]>();
function sectionTerms(section: string): string[] {
  let terms = termsBySection.get(section);
  if (!terms) {
    const label = DIRECTORY_SECTION_LABELS[section];
    const vocabulary = VERTICAL_VOCABULARY[section as DirectoryVertical] ?? [];
    terms = [...new Set([label?.es, label?.en, section, ...vocabulary].filter((t): t is string => !!t).map(normalizeIntentText).filter(Boolean))];
    termsBySection.set(section, terms);
  }
  return terms;
}

export type DirectorySectionSuggestion = { section: string; label: string };

/**
 * Sections whose name or search words start with what was typed («farm» →
 * Farmacias, «gasol» → Gasolineras, «soda» → Restaurantes). Cheap and local: no
 * request. At most `limit`, best match first, in the order of `enabled`.
 */
export function suggestDirectorySections(text: string, enabled: readonly string[], locale: string, limit = 3): DirectorySectionSuggestion[] {
  const q = stripSearchNoise(text);
  if (q.length < 3 || !enabled.length) return [];
  const scored: { section: string; score: number; order: number }[] = [];
  enabled.forEach((section, order) => {
    if (!DIRECTORY_SECTION_LABELS[section] || NOT_THIS_SECTION[section]?.test(q)) return;
    let score = 0;
    for (const term of sectionTerms(section)) {
      if (term === q) score = Math.max(score, 4);
      else if (term.startsWith(q)) score = Math.max(score, 3);
      // The longer the matched words, the more specific («tour de café» is a tour, not a café).
      else if (` ${q} `.includes(` ${term} `) && term.length >= 4 && !NEVER_INSIDE_A_PHRASE.has(term)) score = Math.max(score, 2 + term.length / 1000);
    }
    if (score > 0) scored.push({ section, score, order });
  });
  return scored
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map(({ section }) => ({ section, label: directorySectionLabel(section, locale) }));
}

export type DirectoryPlaceSuggestion = { key: string; label: string; href: string };

/** Shared stem of two accent-free words («deportivas» / «deportes» → 6). */
function sharedStem(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}
const LINK_WORDS_IGNORED = new Set(["y", "and", "de", "del", "la", "el", "los", "las", "por", "para", "otra", "otro"]);
/** How well the typed words name a subcategory or view label (0: not at all). */
function linkScore(typedWords: string[], typed: string, labels: string[]): number {
  let score = 0;
  for (const raw of labels) {
    const label = normalizeIntentText(raw);
    if (!label) continue;
    if (label === typed) score = Math.max(score, 4);
    else if (label.startsWith(typed)) score = Math.max(score, 3);
    const words = label.split(" ").filter((w) => !LINK_WORDS_IGNORED.has(w));
    for (const t of typedWords) {
      if (t.length < 3) continue;
      for (const w of words) {
        if (w.startsWith(t) || (t.length >= 5 && w.length >= 5 && sharedStem(t, w) >= 5)) score = Math.max(score, 2);
      }
    }
  }
  return score;
}

/**
 * Directory rows of the unified search suggestions (home hero, directory on, 2026-12-09): the sections («Restaurantes»,
 * «Farmacias»), the place subcategories of the sections that are on («Pizza», «Deportes y bicicletas») and the filtered
 * views of the group tree («Ópticas», reachable while Salud is off). Each one links to its own page. Local, no request.
 */
export function suggestDirectoryPlaces(text: string, enabled: readonly string[], locale: string, limit = 4): DirectoryPlaceSuggestion[] {
  const typed = normalizeIntentText(text);
  if (typed.length < 3 || !enabled.length) return [];
  const l = idiomaDe(locale);
  const typedWords = typed.split(" ").filter((w) => w && !LINK_WORDS_IGNORED.has(w));
  const sections = suggestDirectorySections(text, enabled, locale, limit).map((x) => ({ key: `section:${x.section}`, label: x.label, href: `/${x.section}`, score: 5 }));
  const links: (DirectoryPlaceSuggestion & { score: number })[] = [];
  for (const sub of PLACE_SUBCATEGORIES) {
    if (!enabled.includes(sub.section)) continue;
    const score = linkScore(typedWords, typed, [sub.es, sub.en]);
    const href = treeLinkHref(sub.key);
    if (score > 0 && href) links.push({ key: sub.key, label: sub[l], href, score });
  }
  for (const [key, view] of Object.entries(TREE_VIEWS)) {
    const score = linkScore(typedWords, typed, [view.es, view.en]);
    const href = treeLinkHref(key);
    if (score > 0 && href) links.push({ key, label: view[l], href, score });
  }
  links.sort((a, b) => b.score - a.score);
  return [...sections, ...links].slice(0, limit).map(({ key, label, href }) => ({ key, label, href }));
}

/** A directory page (section, subcategory or view href) with the location in the parameters it reads (province and canton by name, lat/lng). */
export function withDirectoryLocation(href: string, location: DirectoryLocation = {}): string {
  const [path, query = ""] = href.split("?");
  const params = new URLSearchParams(query);
  const province = location.provinceId ? PROVINCES.find((p) => p.id === location.provinceId) : undefined;
  if (province) {
    params.set("province", province.name);
    const canton = location.cantonId ? province.cantons.find((c) => c.id === location.cantonId) : undefined;
    if (canton) params.set("canton", canton.name);
  }
  if (location.lat != null && location.lng != null && Number.isFinite(location.lat) && Number.isFinite(location.lng)) {
    params.set("lat", location.lat.toFixed(5));
    params.set("lng", location.lng.toFixed(5));
  }
  // Plain commas, like the links of «Más categorías» (/cafes?kind=bar,pub).
  const out = params.toString().replace(/%2C/g, ",");
  return out ? `${path}?${out}` : path;
}

// Free text sent WITHOUT picking a suggestion goes to a directory section only
// when it clearly names a place. Sections that overlap professional services
// (salud, belleza, veterinarias, talleres: dentists, barbers, groomers,
// mechanics) keep the professionals search; their section is still offered in
// the suggestions. Words that also name a trade («bomba» de agua, «pinturas»,
// «delivery», «a domicilio»…) never redirect on their own.
const FREE_TEXT_SECTIONS = new Set(["restaurantes", "cafes", "gasolineras", "farmacias", "supermercados", "pulperias", "ferreterias", "hospedaje", "tours", "bancos", "gimnasios", "parqueos", "atracciones", "centros-comerciales", "tramites", "transporte"]);
const NOT_ON_THEIR_OWN = new Set([
  "bomba", "bombas", "a domicilio", "delivery", "lunch", "menu", "pinturas", "materiales de construccion", "kiosco", "pub",
  "agencia de viajes", "terminal", "ferry", "crossfit", "artes marciales", "pilates", "casa de cambio", "carniceria", "verduleria", "mas x menos",
].map(normalizeIntentText));

export function directorySectionForQuery(text: string, enabled: readonly string[]): string | null {
  if (!enabled.length) return null;
  for (const match of matchVerticals(text)) {
    if (!FREE_TEXT_SECTIONS.has(match.vertical) || !enabled.includes(match.vertical)) continue;
    if (match.terms.some((term) => !NOT_ON_THEIR_OWN.has(term) && match.score >= 2)) return match.vertical;
  }
  return null;
}

// Search words that ARE what people look for inside a section (a dish, a chain,
// an activity): they stay as the text query. Every other section word only
// names the section and is dropped, so «gasolina» or «almuerzo» open the whole
// section instead of a text filter with no results.
const KEPT_AS_QUERY = new Set([
  "soda", "sodas", "pizza", "pizzeria", "sushi", "hamburguesa", "pollo frito", "chifrijo", "marisqueria", "casado", "gallo pinto",
  "fischel", "sucre", "automercado", "maxi pali", "pali", "masxmenos", "walmart", "megasuper", "perimercados", "pricesmart",
  "heladeria", "panaderia", "panaderias", "reposteria", "pasteleria", "cerveceria", "yoga", "canopy", "museo", "museos", "zoologico",
  "glamping", "camping", "hostal", "hostel", "cajero", "cajeros", "atm", "casa de cambio",
  // 2026-12-10: dishes, chains and names people look for inside the section.
  "tacos", "ceviche", "parrillada", "churrasco", "pastas", "mariscos", "hamburguesas", "pollo asado", "helados", "postres",
  "maxipali", "epa", "el lagar", "bcr", "bac", "bac credomatic", "banco nacional", "banco de costa rica", "banco popular", "scotiabank",
  "davivienda", "promerica", "multiplaza", "city mall", "lincoln plaza", "paseo de las flores", "terramall", "motel", "rafting",
  "zumba", "boxeo", "ccss", "ice", "aya", "ins", "cosevi",
].map(normalizeIntentText));
const CONNECTORS = new Set(["en", "de", "del", "la", "el", "los", "las", "cerca", "near", "in", "the", "y", "and", "a", "por", "un", "una", "mi", "donde", "comprar", "hay", "busco", "necesito", "ocupo"]);

/** Text query for a section page: what is left once the section's own words are removed («farmacia en Heredia» → «heredia»). */
export function directorySectionQuery(section: string, text: string): string {
  // «cerca de mí», «abierto ahora», «24 horas» are not words of any place: the list would come back empty.
  const typed = stripSearchNoise(text, false);
  if (!typed) return "";
  const original = typed === normalizeIntentText(text) ? text.trim() : typed;
  if (KEPT_AS_QUERY.has(typed)) return original;
  const terms = sectionTerms(section);
  // Half-typed section word («farm», «gasol»): it only chose the section.
  if (terms.some((term) => term.startsWith(typed))) return "";
  let padded = ` ${typed} `;
  let removed = false;
  for (const term of [...terms].sort((a, b) => b.length - a.length)) {
    if (KEPT_AS_QUERY.has(term) || !padded.includes(` ${term} `)) continue;
    padded = padded.split(` ${term} `).join(" ");
    removed = true;
  }
  const words = padded.trim().split(/\s+/).filter((word) => word && !CONNECTORS.has(word));
  if (!words.length) return "";
  return removed ? words.join(" ") : original;
}

export type DirectoryLocation = { provinceId?: string | null; cantonId?: string | null; lat?: number | null; lng?: number | null };

/**
 * Section page with the typed text and the location, in the parameters the
 * section page already reads (q, province, canton by name, lat/lng).
 */
export function directorySectionHref(section: string, text: string, location: DirectoryLocation = {}): string {
  const params = new URLSearchParams();
  const q = directorySectionQuery(section, text).slice(0, 100);
  if (q) params.set("q", q);
  const province = location.provinceId ? PROVINCES.find((p) => p.id === location.provinceId) : undefined;
  if (province) {
    params.set("province", province.name);
    const canton = location.cantonId ? province.cantons.find((c) => c.id === location.cantonId) : undefined;
    if (canton) params.set("canton", canton.name);
  }
  if (location.lat != null && location.lng != null && Number.isFinite(location.lat) && Number.isFinite(location.lng)) {
    params.set("lat", location.lat.toFixed(5));
    params.set("lng", location.lng.toFixed(5));
  }
  const query = params.toString();
  return `/${section}${query ? `?${query}` : ""}`;
}

/**
 * Words that mean BOTH a trade people hire and a place people visit (beauty, vets, workshops, health, gyms,
 * pharmacies). For these the list keeps the service row AND the place row, each with its intent label
 * ("Contratar un servicio" / "Ver lugares"), so the person chooses instead of the app guessing.
 */
export const AMBIGUOUS_SECTIONS: ReadonlySet<string> = new Set(["belleza", "veterinarias", "talleres", "salud", "gimnasios", "farmacias"]);

/**
 * The professional catalogue also has shop categories (Comercios: «Farmacias»,
 * «Gasolineras»…). When the same name is offered under «Lugares», the service row
 * is dropped so the list does not show «Farmacias» twice, EXCEPT for the sections
 * that are also a service (AMBIGUOUS_SECTIONS), where both rows stay.
 */
export function withoutPlaceDuplicates<T>(items: T[], label: (item: T) => string, places: DirectorySectionSuggestion[]): T[] {
  const duplicated = places.filter((p) => !AMBIGUOUS_SECTIONS.has(p.section));
  if (!duplicated.length) return items;
  const names = new Set(duplicated.map((p) => normalizeIntentText(p.label)));
  return items.filter((item) => !names.has(normalizeIntentText(label(item))));
}
