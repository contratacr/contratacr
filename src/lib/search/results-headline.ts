import { placeViewLabel, placeViewNoun } from "@/lib/directory/group-tree";

/**
 * The one-line results heading (owner 2026-12-11), on computers and phones: count + what + where in one short sentence.
 *   «287 profesionales en Costa Rica» · «6.646 restaurantes en Costa Rica» · «12 electricistas en Alajuela»
 *   «1 electricista en Atenas» · «35 resultados para "pizza" en Heredia» · «4 resultados de Plomería en Heredia»
 * Category names go in plural lower case inside the sentence (the maps below); a category or group without a noun here
 * falls back to «N resultados de <Nombre> en …». Thousands with «.» in Spanish and «,» in English (same as the counts so far).
 */
export type Noun = { one: string; other: string };
type Bi = { es: Noun; en: Noun };

const n = (es1: string, es: string, en1: string, en: string): Bi => ({ es: { one: es1, other: es }, en: { one: en1, other: en } });

/** Place sections (DIRECTORY_SECTION_LABELS): the noun for one and for several places of the section. */
export const SECTION_NOUNS: Readonly<Record<string, Bi>> = {
  restaurantes: n("restaurante", "restaurantes", "restaurant", "restaurants"),
  cafes: n("cafetería, panadería o bar", "cafeterías, panaderías y bares", "coffee shop, bakery or bar", "coffee shops, bakeries and bars"),
  supermercados: n("supermercado", "supermercados", "supermarket", "supermarkets"),
  pulperias: n("pulpería o minisúper", "pulperías y minisúper", "corner store or mini-market", "corner stores and mini-markets"),
  farmacias: n("farmacia", "farmacias", "pharmacy", "pharmacies"),
  ferreterias: n("ferretería o tienda de pinturas", "ferreterías y tiendas de pinturas", "hardware or paint store", "hardware and paint stores"),
  gasolineras: n("gasolinera", "gasolineras", "fuel station", "fuel stations"),
  talleres: n("taller o tienda de repuestos", "talleres y tiendas de repuestos", "auto repair or parts store", "auto repair and parts stores"),
  hospedaje: n("hospedaje", "hospedajes", "place to stay", "places to stay"),
  tours: n("tour o museo", "tours y museos", "tour or museum", "tours and museums"),
  belleza: n("salón o barbería", "salones y barberías", "salon or barber", "salons and barbers"),
  gimnasios: n("gimnasio o centro deportivo", "gimnasios y centros deportivos", "gym or sports center", "gyms and sports centers"),
  veterinarias: n("veterinaria o tienda de mascotas", "veterinarias y tiendas de mascotas", "vet or pet shop", "vets and pet shops"),
  salud: n("establecimiento de salud", "establecimientos de salud", "health facility", "health facilities"),
  bancos: n("banco o cajero", "bancos y cajeros", "bank or ATM", "banks and ATMs"),
  parqueos: n("parqueo", "parqueos", "parking lot", "parking lots"),
  lavacar: n("lavacar", "lavacar", "car wash", "car washes"),
  atracciones: n("atracción", "atracciones", "attraction", "attractions"),
  tiendas: n("tienda", "tiendas", "store", "stores"),
  "centros-comerciales": n("centro comercial", "centros comerciales", "shopping center", "shopping centers"),
  "mercados-y-carnicerias": n("mercado o carnicería", "mercados y carnicerías", "market or butcher", "markets and butchers"),
  tramites: n("oficina pública", "oficinas públicas", "public office", "public offices"),
  educacion: n("centro educativo", "centros educativos", "school", "schools"),
};

/** Service categories (lib/data/categories.ts ids): the person who does the work, for the most searched ones. */
export const CATEGORY_NOUNS: Readonly<Record<string, Bi>> = {
  plomeria: n("fontanero", "fontaneros", "plumber", "plumbers"),
  electricidad: n("electricista", "electricistas", "electrician", "electricians"),
  maestro_obras: n("maestro de obras", "maestros de obras", "builder", "builders"),
  pintura: n("pintor", "pintores", "painter", "painters"),
  carpinteria: n("carpintero", "carpinteros", "carpenter", "carpenters"),
  ebanisteria: n("ebanista", "ebanistas", "cabinetmaker", "cabinetmakers"),
  tapiceria: n("tapicero", "tapiceros", "upholsterer", "upholsterers"),
  fumigacion: n("fumigador", "fumigadores", "exterminator", "exterminators"),
  cerrajeria: n("cerrajero", "cerrajeros", "locksmith", "locksmiths"),
  soldadura: n("soldador", "soldadores", "welder", "welders"),
  herreria: n("herrero", "herreros", "blacksmith", "blacksmiths"),
  electromecanica: n("electromecánico", "electromecánicos", "electromechanic", "electromechanics"),
  ingenieria_civil: n("ingeniero civil", "ingenieros civiles", "civil engineer", "civil engineers"),
  ingenieria_electrica: n("ingeniero eléctrico", "ingenieros eléctricos", "electrical engineer", "electrical engineers"),
  ingenieria_mecanica: n("ingeniero mecánico", "ingenieros mecánicos", "mechanical engineer", "mechanical engineers"),
  arquitectura: n("arquitecto", "arquitectos", "architect", "architects"),
  topografia: n("topógrafo", "topógrafos", "surveyor", "surveyors"),
  jardineria: n("jardinero", "jardineros", "gardener", "gardeners"),
  paisajismo: n("paisajista", "paisajistas", "landscaper", "landscapers"),
  desarrollo_web: n("desarrollador web", "desarrolladores web", "web developer", "web developers"),
  diseno_grafico: n("diseñador gráfico", "diseñadores gráficos", "graphic designer", "graphic designers"),
  contabilidad: n("contador", "contadores", "accountant", "accountants"),
  legal: n("abogado", "abogados", "lawyer", "lawyers"),
  notaria: n("notario", "notarios", "notary", "notaries"),
  auditoria: n("auditor", "auditores", "auditor", "auditors"),
  corredor_seguros: n("corredor de seguros", "corredores de seguros", "insurance broker", "insurance brokers"),
  traduccion: n("traductor", "traductores", "translator", "translators"),
  fotografia: n("fotógrafo", "fotógrafos", "photographer", "photographers"),
  coaching: n("coach", "coaches", "coach", "coaches"),
  entrenamiento_personal: n("entrenador personal", "entrenadores personales", "personal trainer", "personal trainers"),
  nutricion: n("nutricionista", "nutricionistas", "nutritionist", "nutritionists"),
  masajes: n("masajista", "masajistas", "massage therapist", "massage therapists"),
  psicologia: n("psicólogo", "psicólogos", "psychologist", "psychologists"),
  psiquiatria: n("psiquiatra", "psiquiatras", "psychiatrist", "psychiatrists"),
  fisioterapia: n("fisioterapeuta", "fisioterapeutas", "physiotherapist", "physiotherapists"),
  odontologia: n("odontólogo", "odontólogos", "dentist", "dentists"),
  ortodoncia: n("ortodoncista", "ortodoncistas", "orthodontist", "orthodontists"),
  pediatria: n("pediatra", "pediatras", "pediatrician", "pediatricians"),
  optometria: n("optometrista", "optometristas", "optometrist", "optometrists"),
  enfermeria: n("enfermero", "enfermeros", "nurse", "nurses"),
  medicina_domicilio: n("médico general", "médicos generales", "general practitioner", "general practitioners"),
  medico_especialista: n("médico especialista", "médicos especialistas", "medical specialist", "medical specialists"),
  cardiologia: n("cardiólogo", "cardiólogos", "cardiologist", "cardiologists"),
  podologia: n("podólogo", "podólogos", "podiatrist", "podiatrists"),
  veterinaria: n("veterinario", "veterinarios", "veterinarian", "veterinarians"),
  maquillaje: n("maquillista", "maquillistas", "makeup artist", "makeup artists"),
  peluqueria: n("peluquero o barbero", "peluqueros y barberos", "hairdresser or barber", "hairdressers and barbers"),
  tutorias: n("tutor", "tutores", "tutor", "tutors"),
  chef: n("chef", "chefs", "chef", "chefs"),
  dj_sonido: n("DJ", "DJ", "DJ", "DJs"),
  bartending: n("bartender", "bartenders", "bartender", "bartenders"),
  fotografia_eventos: n("fotógrafo de eventos", "fotógrafos de eventos", "event photographer", "event photographers"),
  videografia: n("videógrafo", "videógrafos", "videographer", "videographers"),
  maestro_ceremonias: n("maestro de ceremonias", "maestros de ceremonias", "master of ceremonies", "masters of ceremonies"),
  guardas_seguridad: n("guarda de seguridad", "guardas de seguridad", "security guard", "security guards"),
  investigacion_privada: n("investigador privado", "investigadores privados", "private investigator", "private investigators"),
  mecanica: n("mecánico", "mecánicos", "mechanic", "mechanics"),
  hojalateria: n("hojalatero", "hojalateros", "body shop", "body shops"),
  electricidad_automotriz: n("electricista automotriz", "electricistas automotrices", "auto electrician", "auto electricians"),
  guia_turistico: n("guía turístico", "guías turísticos", "tour guide", "tour guides"),
  operador_turistico: n("operador turístico", "operadores turísticos", "tour operator", "tour operators"),
  agencia_viajes: n("agencia de viajes", "agencias de viajes", "travel agency", "travel agencies"),
  floristeria: n("floristería", "floristerías", "florist", "florists"),
  laboratorio_clinico: n("laboratorio clínico", "laboratorios clínicos", "clinical lab", "clinical labs"),
};

export const fmtCount = (count: number, en: boolean) => String(count).replace(/\B(?=(\d{3})+(?!\d))/g, en ? "," : ".");

export type HeadlineWhat =
  | { kind: "pros" }
  | { kind: "noun"; noun: Bi }
  | { kind: "label"; label: string }
  | { kind: "query"; q: string }
  | { kind: "results" };

/** `where`: a place name («Alajuela»), «esta zona» / «this area» passed as `area`, or nothing for the whole country. */
export function resultsHeadline({ count, what, where, area, en }: { count: number; what: HeadlineWhat; where?: string | null; area?: boolean; en: boolean }): string {
  const one = count === 1;
  const num = fmtCount(count, en);
  const place = area ? (en ? "in this area" : "en esta zona") : `${en ? "in" : "en"} ${where || "Costa Rica"}`;
  const results = en ? (one ? "result" : "results") : (one ? "resultado" : "resultados");
  switch (what.kind) {
    case "pros": return `${num} ${en ? (one ? "professional" : "professionals") : (one ? "profesional" : "profesionales")} ${place}`;
    case "noun": { const w = what.noun[en ? "en" : "es"]; return `${num} ${one ? w.one : w.other} ${place}`; }
    case "label": return `${num} ${results} ${en ? "for" : "de"} ${what.label} ${place}`;
    case "query": return `${num} ${results} ${en ? "for" : "para"} "${what.q}" ${place}`;
    default: return `${num} ${results} ${place}`;
  }
}

/** Results around a point («Cerca de mí»), without a number: «Cafés y bares cerca de Atenas», «"pizza" cerca de Atenas». */
export function nearHeadline(what: HeadlineWhat, where: string | null, en: boolean): string {
  const name = what.kind === "noun" ? what.noun[en ? "en" : "es"].other : what.kind === "label" ? what.label : what.kind === "query" ? `"${what.q}"`
    : what.kind === "pros" ? (en ? "professionals" : "profesionales") : (en ? "results" : "resultados");
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${en ? "near" : "cerca de"} ${where || (en ? "you" : "usted")}`;
}

/** What the count of a service category is: its noun when known, else its name. */
export function categoryWhat(id: string, label: string): HeadlineWhat {
  const noun = CATEGORY_NOUNS[id];
  return noun ? { kind: "noun", noun } : { kind: "label", label };
}

/** What the count of a place section is: its noun when known, else its name. With a type chosen (`values`), the noun or the name
 * of that category («12 panaderías en Atenas»), never the one of the whole section. */
export function sectionWhat(section: string, label: string, values?: Record<string, string | undefined>, en = false): HeadlineWhat {
  const view = values ? placeViewLabel(section, values) : null;
  if (view) {
    const own = placeViewNoun(section, values!);
    return own ? { kind: "noun", noun: own } : { kind: "label", label: en ? view.en : view.es };
  }
  const noun = SECTION_NOUNS[section];
  return noun ? { kind: "noun", noun } : { kind: "label", label };
}

/**
 * The same sentence, shorter each time, for a phone where it must take one line (owner 2026-12-24): whole; without the place,
 * which the search card above already says; only the number. "Ninguno en esta zona · los más cercanos…" keeps its first part.
 */
export function headlineVersions(text: string): string[] {
  const [, num] = /^(\d[\d.,]*)\s/.exec(text) ?? [];
  if (!num) return [...new Set([text, text.split(" · ")[0].replace(/ (?:cerca de|near) .*$/, "")])];
  const en = /\sin (?!.*\sin )/.test(text) && !/\sen (?!.*\sen )/.test(text);
  const sinLugar = text.replace(en ? /\sin (?!.*\sin ).*$/ : /\sen (?!.*\sen ).*$/, "");
  return [...new Set([text, sinLugar, `${num} ${en ? (num === "1" ? "result" : "results") : (num === "1" ? "resultado" : "resultados")}`])];
}
