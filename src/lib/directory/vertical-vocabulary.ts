import { PROVINCES } from "@/lib/data/cr-geography";

/**
 * Costa Rican Spanish + English intent vocabulary mapped to directory verticals.
 * Accent- and case-insensitive. Entries marked "UNCERTAIN" are slang or ambiguous
 * terms that need native-speaker review before relying on them.
 */
export type DirectoryVertical =
  | "vehiculos"
  | "inmuebles"
  | "restaurantes"
  | "gasolineras"
  | "farmacias"
  | "supermercados"
  | "parqueos"
  // 2026-11-17 place sections (src/lib/directory/place-verticals.ts). Trade words that also name a professional
  // service («mecánico», «plomero», «estilista») are left out on purpose: those searches belong to professionals.
  | "cafes"
  | "pulperias"
  | "ferreterias"
  | "hospedaje"
  | "salud"
  | "veterinarias"
  | "talleres"
  | "belleza"
  | "gimnasios"
  | "tours"
  | "bancos"
  | "lavacar"
  // 2026-11-26 (migration 537)
  | "atracciones"
  | "tiendas"
  | "centros-comerciales"
  | "mercados-y-carnicerias"
  | "tramites"
  | "educacion"
  | "transporte";

export const VERTICAL_VOCABULARY: Record<DirectoryVertical, readonly string[]> = {
  vehiculos: [
    "carro", "carros", "auto", "autos", "automovil", "vehiculo", "vehiculos", "moto", "motos", "motocicleta",
    "pickup", "pick up", "camioneta", "4x4", "doble cabina", "sedan", "suv", "hatchback", "microbus", "camion",
    "usado", "usados", "semi nuevo", "agencia de autos", "car", "cars", "truck", "motorcycle", "used car",
    "cuadra", // UNCERTAIN: CR slang for ATV/quad (cuadraciclo); also means city block
    "cuadraciclo", "bajaj", "scooter", "tuk tuk",
    "chuzo", // UNCERTAIN: pejorative slang for an old/cheap vehicle
    "carrito", // UNCERTAIN: diminutive, usually a small car
    "traila", // UNCERTAIN: CR for trailer/semi-trailer
    "cabezal",
  ],
  inmuebles: [
    "casa", "casas", "apartamento", "apartamentos", "apartment", "condominio", "alquiler", "alquileres", "renta",
    "venta de casa", "lote", "lotes", "terreno", "finca", "quinta", "local comercial", "bodega", "oficina",
    "bienes raices", "house", "rent", "for rent", "for sale", "land", "real estate", "townhouse", "cuarto",
    "apartamento amueblado", "residencial",
    "propiedad", "propiedades",
    "choza", // UNCERTAIN: rustic cabin/hut in some regions
  ],
  restaurantes: [
    "soda", "sodas", "restaurante", "restaurantes", "restaurant", "almuerzo", "desayuno", "cena", "casado",
    "gallo pinto", "comida", "comida rapida", "pizzeria", "pizza", "marisqueria",
    "food", "lunch", "breakfast", "dinner", "sushi", "hamburguesa", "pollo frito",
    "chifrijo", "bocas", "menu", "a domicilio", "delivery",
    "restau", // UNCERTAIN: colloquial abbreviation
    // 2026-12-10
    "restorante", "restorantes", "restaurnte", "soda tica", "comida tica", "comida tipica", "donde comer", "comer", "donde almorzar", "almorzar", "desayunos", "piza", "comida china", "chinos", "comida mexicana", "tacos", "hamburguesas", "pollo asado", "mariscos", "ceviche", "parrillada", "churrasco", "comida italiana", "pastas", "comida japonesa", "comida asiatica", "comida vegetariana",
  ],
  gasolineras: [
    "gasolinera", "gasolineras", "gasolina", "bomba", "bombas", "estacion de servicio", "diesel", "regular",
    "combustible", "combustibles", "gas station", "fuel", "petrol", "recope",
    "bomba de gasolina",
    // 2026-12-10
    "gasolineria", "gasolinra", "la bomba", "servicentro", "echar gasolina",
  ],
  farmacias: [
    "farmacia", "farmacias", "botica", "medicina", "medicinas", "medicamento", "medicamentos", "pharmacy",
    "drugstore", "pastillas", "receta", "droguería", "drogueria", "fischel", "sucre",
    // 2026-12-10
    "farmasia",
  ],
  supermercados: [
    "supermercado", "supermercados", "super", "super mercado", "supermarket", "grocery", "groceries", "abarrotes",
    "automercado", "maxi pali", "pali", "masxmenos", "walmart", "mas x menos", "megasuper", "perimercados", "pricesmart",
    "mandado", // UNCERTAIN: CR for grocery run
    // 2026-12-10
    "supermercdo", "maxipali", "mega super", "price smart", "auto mercado", "compras del diario",
  ],
  cafes: [
    "cafe", "cafes", "cafeteria", "cafeterias", "panaderia", "panaderias", "reposteria", "pasteleria", "heladeria", "bar", "bares",
    "cantina", "pub", "cerveceria", "coffee shop", "bakery", "ice cream", "brunch",
    // 2026-12-10
    "panadria", "postres", "helados", "donde tomar cafe", "cerveceria artesanal",
  ],
  pulperias: [
    "pulperia", "pulperias", "pulpe", "abastecedor", "abastecedores", "minisuper", "mini super", "kiosco", "corner store", "convenience store",
    // 2026-12-10
    "pulperida",
  ],
  ferreterias: [
    "ferreteria", "ferreterias", "materiales de construccion", "deposito de materiales", "pintura", "pinturas", "tornillos", "cemento",
    "hardware store", "building materials", "paint store",
    // 2026-12-10
    "feretería", "epa", "el lagar", "pintureria", "tienda de pintura", "venta de pintura", "herramientas",
  ],
  hospedaje: [
    "hotel", "hoteles", "hostal", "hostales", "hospedaje", "cabinas", "posada", "bed and breakfast", "lodge", "glamping", "camping",
    "hostel", "lodging", "where to stay",
    // 2026-12-10
    "cabana", "cabanas", "motel", "moteles", "donde dormir", "donde hospedarme", "alojamiento", "hotl", "airbnb", "apartamento por dias", "casa por dias",
  ],
  salud: [
    "clinica", "clinicas", "consultorio", "consultorios", "ebais", "hospital", "hospitales", "dentista", "odontologia", "laboratorio clinico",
    "optica", "fisioterapia", "clinic", "dentist", "hospital near me", "medical laboratory",
    // 2026-12-10
    "emergencias", "clinica dental", "blanqueamiento dental",
  ],
  veterinarias: [
    "veterinaria", "veterinarias", "veterinario", "tienda de mascotas", "pet shop", "estetica canina", "grooming", "vet", "vets",
    "veterinary", "alimento para perro",
    // 2026-12-10
    "veterinria", "petshop", "alimento para perros", "comida para perro", "comida para perros", "comida para gato", "comida para gatos", "concentrado para perro", "agroveterinaria",
  ],
  talleres: [
    "taller", "talleres", "taller mecanico", "llantera", "llanteras", "repuestos", "riteve", "revision tecnica",
    "car repair", "tyre shop", "auto parts",
    // 2026-12-10
    "yantera", "vulcanizadora", "dekra", "autorepuestos", "alineado y balanceo",
  ],
  belleza: [
    "salon de belleza", "barberia", "barberias", "peluqueria", "peluquerias", "estetica", "unas", "spa", "manicure", "tatuajes",
    "barber shop", "beauty salon", "nail salon",
    // 2026-12-10
    "peluqeria", "barbershop", "alisado", "keratina", "tatuaje", "tatuador", "tattoo", "piercing", "microblading", "cejas",
  ],
  gimnasios: [
    "gimnasio", "gimnasios", "gym", "gyms", "crossfit", "yoga", "pilates", "artes marciales", "fitness",
    // 2026-12-10
    "gimnacio", "zumba", "spinning", "boxeo", "box",
  ],
  tours: [
    "tour", "tours", "museo", "museos", "canopy", "galeria de arte", "agencia de viajes", "operador de tours",
    "museum", "museums", "art gallery", "travel agency",
    // 2026-12-10
    "canopi", "rafting", "cabalgatas", "avistamiento de ballenas", "excursiones", "tour de cafe",
  ],
  bancos: [
    "banco", "bancos", "cajero", "cajeros", "cajero automatico", "atm", "bank", "banks", "casa de cambio", "sucursal bancaria",
    // 2026-12-10
    "bcr", "bac", "bac credomatic", "banco nacional", "banco de costa rica", "banco popular", "scotiabank", "davivienda", "promerica", "sacar plata", "cambiar dolares",
  ],
  parqueos: [
    "parqueo", "parqueos", "parqueadero", "estacionamiento", "parking", "garaje", "garage", "cochera",
    "parqueo publico", "valet", "park",
    // 2026-12-10
    "parkeo", "parquear", "donde parquear",
  ],
  // 2026-11-26: own section (/lavacar), split out of talleres.
  lavacar: [
    "lavacar", "lavacarros", "lava car", "autolavado", "lavado de carros", "lavado de autos", "car wash", "car detailing",
    // 2026-12-10
    "lavakar", "lava auto", "lavado de motos", "lavar el carro", "donde lavar el carro",
  ],
  // 2026-11-26 (migration 537): new sections. Words that also name a professional service stay out.
  atracciones: [
    "atraccion", "atracciones", "catarata", "cataratas", "cascada", "playa", "playas", "mirador", "miradores", "aguas termales",
    "termales", "parque nacional", "parques nacionales", "volcan", "balneario", "zoologico", "acuario", "parque de diversiones",
    "parque acuatico", "que hacer", "attraction", "attractions", "waterfall", "beach", "viewpoint", "hot springs", "national park", "things to do",
    // 2026-12-10
    "lugares turisticos", "lugares para visitar", "donde pasear",
  ],
  tiendas: [
    "tiendas", "tienda de ropa", "ropa", "zapateria", "zapaterias", "zapatos", "celulares", "tienda de celulares", "electronica",
    "muebleria", "mueblerias", "electrodomesticos", "libreria", "librerias", "papeleria", "floristeria", "jugueteria", "joyeria",
    "bazar", "tienda por departamentos", "stores", "clothing store", "shoe store", "bookstore", "furniture store", "toy store",
    // 2026-12-10
    "tienda", "juguetes", "perfumeria", "instrumentos musicales", "tienda de deportes", "tienda de zapatos", "pinatera", "ropa americana", "regalos", "telas",
  ],
  "centros-comerciales": [
    "centro comercial", "centros comerciales", "mall", "malls", "plaza comercial", "plazas comerciales", "shopping center", "shopping mall",
    // 2026-12-10
    "mol", "multiplaza", "city mall", "lincoln plaza", "paseo de las flores", "terramall", "shopping",
  ],
  "mercados-y-carnicerias": [
    "carniceria", "carnicerias", "pescaderia", "pescaderias", "mercado", "mercado municipal", "mercado central", "feria del agricultor",
    "quesos", "lacteos", "tienda naturista", "butcher", "fish market", "farmers market",
    // 2026-12-10
    "carniseria", "verduleria", "verdulerias", "fruteria", "la feria", "queseria", "macrobiotica", "embutidos",
  ],
  tramites: [
    "tramites", "municipalidad", "municipalidades", "correos", "oficina de correos", "tribunales", "juzgado", "registro nacional",
    "registro civil", "migracion", "delegacion policial", "policia", "fuerza publica", "city hall", "post office", "courthouse", "police station",
    // 2026-12-10
    "la muni", "cedula", "sacar la cedula", "ccss", "la caja", "ice", "aya", "ins", "marchamo", "cosevi", "oficinas publicas",
  ],
  educacion: [
    "education",
    "universidad", "universidades", "colegio", "colegios", "escuela", "escuelas", "kinder", "guarderia", "guarderias",
    "escuela de idiomas", "escuela de manejo", "academia de musica", "university", "school", "schools", "daycare", "language school", "driving school",
    // 2026-12-10
    "preescolar", "instituto", "ina", "colegio privado",
  ],
  transporte: [
    "terminal de buses", "terminales", "terminal", "aeropuerto", "aeropuertos", "aerodromo", "ferry", "alquiler de carros",
    "alquiler de autos", "rent a car", "car rental", "bus station", "airport",
    // 2026-12-10
    "parada de buses", "buses", "bus a", "rentacar", "tren", "estacion del tren",
  ],
};

// «cerca de mí», «abierto ahora», «24 horas» say WHERE or WHEN, never WHAT: they must not pick a section or a service
// («farmacia cerca de mí» used to resolve to Cercas eléctricas). Works on normalized text.
const WHERE_WHEN = /\b(?:(?:por )?aqui cerca|cerca de (?:mi casa|mi|aqui|aca)|cerca mio|cerca mia|near me|(?:el |la |los |las )?mas cercan[oa]s?|abiert[oa]s? (?:ahora|hoy)|abiert[oa]s?|24 horas|24h|24 7|de turno)\b/g;
let inPlace: RegExp | null = null;
function trailingPlace(): RegExp {
  inPlace ??= new RegExp(` en (?:${[...PROVINCES.flatMap((p) => [p.name, ...p.cantons.map((c) => c.name)]), "la fortuna"]
    .map(normalizeIntentText).join("|")})$`);
  return inPlace;
}

/** Normalized text without the «where / when» words; `dropPlace` also removes a trailing «en <provincia o cantón>». */
export function stripSearchNoise(text: string, dropPlace = true): string {
  const typed = normalizeIntentText(text);
  let out = typed.replace(WHERE_WHEN, " ").replace(/\s+/g, " ").trim();
  if (dropPlace) out = out.replace(trailingPlace(), "").trim();
  return out || typed;
}

/** «restaurantes en Heredia», «Delta in Escazú»: the text without the place, and the province (and canton) it names. */
export type PlaceInText = { text: string; provinceId: string; provinceName: string; cantonId?: string; cantonName?: string };
export function placeInText(text: string | null | undefined): PlaceInText | null {
  const raw = String(text ?? "").trim();
  // The last connector whose rest is exactly a province or a canton (the province wins: «San José», «Heredia»).
  for (const match of [...raw.matchAll(/\s(?:en|in)\s+/gi)].reverse()) {
    const before = raw.slice(0, match.index).trim();
    const place = normalizeIntentText(raw.slice(match.index + match[0].length));
    if (!before || !place) continue;
    const province = PROVINCES.find((p) => normalizeIntentText(p.name) === place);
    if (province) return { text: before, provinceId: province.id, provinceName: province.name };
    for (const p of PROVINCES) {
      const canton = p.cantons.find((c) => normalizeIntentText(c.name) === place);
      if (canton) return { text: before, provinceId: p.id, provinceName: p.name, cantonId: canton.id, cantonName: canton.name };
    }
  }
  return null;
}

export function normalizeIntentText(value: string): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type Entry = { vertical: DirectoryVertical; term: string };
// Terms that are too ambiguous alone to attribute a vertical with full weight.
const AMBIGUOUS = new Set(["super", "regular", "gas", "park", "bar", "cafe", "menu", "mercado", "cuarto", "renta", "cuadra",
  "pintura", "cemento", "taller", "spa", "yoga", "estetica", "unas", "camping", "hospital", "grooming", "fitness", "tour", "tours", "vet"]);

const ENTRIES: Entry[] = (Object.entries(VERTICAL_VOCABULARY) as [DirectoryVertical, readonly string[]][])
  .flatMap(([vertical, terms]) => terms.map((t) => ({ vertical, term: normalizeIntentText(t) })))
  .filter((e) => e.term);

export type VerticalMatch = { vertical: DirectoryVertical; score: number; terms: string[] };

/**
 * Matches whole words/phrases (accent-insensitive). Score: 2 per unambiguous term, 1 per ambiguous.
 * Sorted by score desc then vertical name. Returns [] when nothing matches.
 */
export function matchVerticals(text: string): VerticalMatch[] {
  const padded = ` ${normalizeIntentText(text)} `;
  if (padded.trim() === "") return [];
  const found = new Map<DirectoryVertical, VerticalMatch>();
  for (const { vertical, term } of ENTRIES) {
    if (!padded.includes(` ${term} `)) continue;
    const m = found.get(vertical) ?? { vertical, score: 0, terms: [] };
    if (!m.terms.includes(term)) {
      m.terms.push(term);
      m.score += AMBIGUOUS.has(term) ? 1 : 2;
    }
    found.set(vertical, m);
  }
  return [...found.values()].sort((a, b) => b.score - a.score || (a.vertical < b.vertical ? -1 : 1));
}

export function detectVertical(text: string): DirectoryVertical | null {
  return matchVerticals(text)[0]?.vertical ?? null;
}
