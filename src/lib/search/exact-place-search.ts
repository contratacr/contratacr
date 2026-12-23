import { resolveLocation } from "@/lib/data/location-search";
import { stripSearchNoise } from "@/lib/directory/vertical-vocabulary";
import { directorySectionHref, withDirectoryLocation, type DirectoryLocation } from "@/lib/search/directory-search";
import { namedPlace } from "@/lib/search/named-place";

// Apart from directory-search.ts so that file does not pull the district tables into every screen that imports it.

// HOME AND NAVBAR (owner, 2026-12-10): those two match services before places, so «pulpería» opened Supermercados,
// «la bomba» Bombas de agua and «bac» dance classes. When the WHOLE search is one of these place words or brands, it
// opens the places. A short explicit list on purpose: with any other word, or a word that also names a trade
// («bomba», «panadería», «veterinaria», «pintura»), the search stays as it was.
const EXACT_PLACE_WORDS: Record<string, readonly string[]> = {
  bancos: ["banco", "bancos", "cajero", "cajeros", "cajero automatico", "cajeros automaticos", "atm", "bac", "bac credomatic", "bn", "bcr", "banco nacional", "banco de costa rica", "banco popular", "scotiabank", "davivienda", "promerica"],
  gasolineras: ["gasolinera", "gasolineras", "gasolineria", "gasolina", "la bomba", "bomba de gasolina", "servicentro", "servicentros", "estacion de servicio"],
  farmacias: ["farmacia", "farmacias", "farmasia", "botica", "boticas", "drogueria", "droguerias", "fischel", "farmacia fischel", "farmacia sucre"],
  pulperias: ["pulperia", "pulperias", "pulperida", "pulpe", "pulpes", "minisuper", "minisupers", "mini super", "abastecedor", "abastecedores"],
  supermercados: ["supermercado", "supermercados", "super", "super mercado", "automercado", "auto mercado", "pali", "maxi pali", "maxipali", "masxmenos", "mas x menos", "walmart", "megasuper", "mega super", "perimercados", "pricesmart", "price smart"],
  restaurantes: ["soda", "sodas", "restaurante", "restaurantes", "restaurant"],
  cafes: ["cafeteria", "cafeterias", "bar", "bares"],
  ferreterias: ["ferreteria", "ferreterias", "epa", "el lagar"],
  hospedaje: ["hotel", "hoteles", "hostal", "hostales", "hostel", "motel", "moteles"],
  parqueos: ["parqueo", "parqueos"],
  "centros-comerciales": ["centro comercial", "centros comerciales", "mall", "malls"],
};
/** Short names the section page would not find as text. */
const PLACE_WORD_QUERY: Record<string, string> = { bn: "banco nacional" };
const LEADING_ARTICLE = /^(?:el|la|los|las|un|una|unos|unas) /;

// Two more sections of the site whose name is not a service: «empleos» opened pawnshops and «promociones» found nothing.
const SITE_SECTIONS: Record<string, readonly string[]> = {
  "/empleos": ["empleo", "empleos", "vacante", "vacantes", "bolsa de empleo", "ofertas de empleo", "ofertas de trabajo", "job", "jobs", "job openings", "vacancies"],
  "/promociones": ["promocion", "promociones", "promo", "promos", "ofertas", "descuentos", "promotions", "deals", "discounts"],
};

/**
 * Section page for a search that is ONLY a place word or brand («la pulpería», «bac cerca de mí», «banco en Heredia»),
 * or null (also the jobs and promotions sections). A place typed in the search wins over `location` (the location field).
 */
export function exactPlaceHref(text: string, enabled: readonly string[], location: DirectoryLocation = {}): string | null {
  const full = stripSearchNoise(text, false);
  const bare = stripSearchNoise(text);
  const siteSection = Object.keys(SITE_SECTIONS).find((href) => SITE_SECTIONS[href].includes(bare));
  if (siteSection) return siteSection;
  const typed = full === bare ? null : resolveLocation(full.slice(bare.length + " en ".length));
  const where = !typed ? location : typed.type === "province" ? { provinceId: typed.id } : { provinceId: typed.provinceId, cantonId: typed.id };
  for (const word of [bare, bare.replace(LEADING_ARTICLE, "")]) {
    const section = enabled.find((s) => EXACT_PLACE_WORDS[s]?.includes(word));
    if (section) return directorySectionHref(section, PLACE_WORD_QUERY[word] ?? word, where);
  }
  // A dish, a cuisine or a product («pizza», «comida china», «zapatos»): the businesses that have it.
  const named = namedPlace(text, enabled);
  return named ? withDirectoryLocation(named.href, where) : null;
}
