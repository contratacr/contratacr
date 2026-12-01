/**
 * Preguntas guiadas de una solicitud (2026-11-30).
 *
 * En vez de un texto libre vago ("necesito un plomero"), la solicitud pregunta 3-4 cosas del servicio con opciones
 * para tocar. Las respuestas viajan como { preguntaId: opcionId } en projects.guided_answers y se muestran al
 * profesional antes de que mande su propuesta. Los mismos conjuntos sirven para "Solicitar cotización" desde un perfil
 * y para el texto que se prellena en WhatsApp.
 *
 * Datos puros, sin dependencias: lo importan el formulario (cliente), la API (servidor) y la ficha.
 * Para agregar un servicio: sumar su id del catálogo (src/lib/data/categories.ts) a `SET_BY_CATEGORY`.
 */

export type Locale = "es" | "en";
type Text = { es: string; en: string };
export type GuidedOption = { id: string } & Text;
export type GuidedQuestion = { id: string; label: Text; options: GuidedOption[] };
export type GuidedSet = { id: string; questions: GuidedQuestion[] };
/** Lo que se guarda: una opción por pregunta. */
export type GuidedAnswers = Record<string, string>;

const o = (id: string, es: string, en: string): GuidedOption => ({ id, es, en });

const WHEN: GuidedQuestion = {
  id: "when",
  label: { es: "¿Para cuándo lo necesita?", en: "When do you need it?" },
  options: [o("today", "Hoy", "Today"), o("this_week", "Esta semana", "This week"), o("this_month", "Este mes", "This month"), o("no_rush", "Sin prisa", "No rush")],
};
const PLACE: GuidedQuestion = {
  id: "place",
  label: { es: "¿Dónde es el trabajo?", en: "Where is the job?" },
  options: [o("house", "Casa", "House"), o("apartment", "Apartamento", "Apartment"), o("business", "Oficina o local", "Office or shop"), o("other", "Otro", "Other")],
};

const SETS: Record<string, GuidedSet> = {
  plumbing: { id: "plumbing", questions: [
    { id: "issue", label: { es: "¿Qué necesita?", en: "What do you need?" }, options: [o("leak", "Una fuga", "A leak"), o("install", "Instalación", "Installation"), o("unclog", "Destaqueo", "Unclogging"), o("no_water", "Sin agua o poca presión", "No water or low pressure"), o("other", "Otro", "Other")] },
    { id: "area", label: { es: "¿En qué parte?", en: "Where in the property?" }, options: [o("bathroom", "Baño", "Bathroom"), o("kitchen", "Cocina", "Kitchen"), o("outside", "Afuera o jardín", "Outside or garden"), o("tank", "Tanque o bomba", "Tank or pump"), o("other", "Otro", "Other")] },
    WHEN,
  ] },
  electrical: { id: "electrical", questions: [
    { id: "issue", label: { es: "¿Qué necesita?", en: "What do you need?" }, options: [o("no_power", "No hay luz en una parte", "No power in part of the place"), o("install", "Instalación nueva", "New installation"), o("outlets", "Tomacorrientes o apagadores", "Outlets or switches"), o("panel", "Breakers o tablero", "Breakers or panel"), o("lights", "Lámparas", "Lights"), o("other", "Otro", "Other")] },
    PLACE,
    WHEN,
  ] },
  ac: { id: "ac", questions: [
    { id: "issue", label: { es: "¿Qué necesita?", en: "What do you need?" }, options: [o("install", "Instalación", "Installation"), o("maintenance", "Mantenimiento o limpieza", "Maintenance or cleaning"), o("not_cooling", "No enfría", "Not cooling"), o("noise_leak", "Hace ruido o gotea", "Noise or dripping")] },
    { id: "units", label: { es: "¿Cuántos equipos?", en: "How many units?" }, options: [o("1", "1", "1"), o("2_3", "2 o 3", "2 or 3"), o("4_plus", "4 o más", "4 or more")] },
    { id: "type", label: { es: "¿Qué tipo de equipo?", en: "What type of unit?" }, options: [o("minisplit", "Minisplit", "Mini-split"), o("central", "Central", "Central"), o("unknown", "No sé", "Not sure")] },
    WHEN,
  ] },
  painting: { id: "painting", questions: [
    { id: "scope", label: { es: "¿Qué hay que pintar?", en: "What needs painting?" }, options: [o("interior", "Interior", "Interior"), o("exterior", "Exterior", "Exterior"), o("both", "Interior y exterior", "Interior and exterior"), o("other", "Otro (muebles, rejas)", "Other (furniture, gates)")] },
    { id: "size", label: { es: "¿De qué tamaño es?", en: "How big is it?" }, options: [o("one_room", "Un cuarto", "One room"), o("several", "Varios cuartos", "Several rooms"), o("whole", "Casa o local completo", "Whole house or shop")] },
    { id: "paint", label: { es: "¿Quién pone la pintura?", en: "Who supplies the paint?" }, options: [o("client", "Yo la tengo", "I have it"), o("pro", "Que la incluya el profesional", "The professional includes it"), o("unknown", "No sé", "Not sure")] },
    WHEN,
  ] },
  cleaning: { id: "cleaning", questions: [
    { id: "type", label: { es: "¿Qué tipo de limpieza?", en: "What kind of cleaning?" }, options: [o("general", "General", "General"), o("deep", "Profunda", "Deep"), o("post_build", "Después de construcción", "After construction"), o("move", "Por mudanza", "Moving in or out")] },
    PLACE,
    { id: "size", label: { es: "¿De qué tamaño?", en: "How big?" }, options: [o("small", "1 o 2 habitaciones", "1 or 2 bedrooms"), o("medium", "3 habitaciones", "3 bedrooms"), o("large", "4 o más", "4 or more")] },
    { id: "frequency", label: { es: "¿Cada cuánto?", en: "How often?" }, options: [o("once", "Una vez", "Once"), o("weekly", "Cada semana", "Weekly"), o("biweekly", "Cada quince días", "Every two weeks"), o("monthly", "Cada mes", "Monthly")] },
  ] },
  carpentry: { id: "carpentry", questions: [
    { id: "issue", label: { es: "¿Qué necesita?", en: "What do you need?" }, options: [o("custom", "Mueble a medida", "Custom furniture"), o("kitchen_closet", "Cocina o clóset", "Kitchen or closet"), o("doors", "Puertas", "Doors"), o("repair", "Reparación", "Repair"), o("other", "Otro", "Other")] },
    { id: "material", label: { es: "¿Qué material prefiere?", en: "Preferred material?" }, options: [o("wood", "Madera", "Wood"), o("melamine", "Melamina", "Melamine"), o("unknown", "No sé", "Not sure")] },
    WHEN,
  ] },
  garden: { id: "garden", questions: [
    { id: "issue", label: { es: "¿Qué necesita?", en: "What do you need?" }, options: [o("mow", "Chapia o corta de zacate", "Mowing"), o("prune", "Poda de árboles", "Tree pruning"), o("design", "Diseño o siembra", "Design or planting"), o("maintenance", "Mantenimiento", "Maintenance")] },
    { id: "size", label: { es: "¿De qué tamaño es el área?", en: "How big is the area?" }, options: [o("small", "Pequeña", "Small"), o("medium", "Mediana", "Medium"), o("large", "Grande o lote", "Large or lot")] },
    { id: "frequency", label: { es: "¿Cada cuánto?", en: "How often?" }, options: [o("once", "Una vez", "Once"), o("weekly", "Cada semana", "Weekly"), o("biweekly", "Cada quince días", "Every two weeks"), o("monthly", "Cada mes", "Monthly")] },
  ] },
  locksmith: { id: "locksmith", questions: [
    { id: "issue", label: { es: "¿Qué necesita?", en: "What do you need?" }, options: [o("open", "Abrir una puerta", "Open a door"), o("change", "Cambiar llavín", "Change a lock"), o("copy", "Copia de llaves", "Key copy"), o("car", "Llaves de carro", "Car keys"), o("safe", "Caja fuerte", "Safe")] },
    PLACE,
    { id: "when", label: { es: "¿Qué tan urgente es?", en: "How urgent is it?" }, options: [o("now", "Ahora mismo", "Right now"), o("today", "Hoy", "Today"), o("this_week", "Esta semana", "This week")] },
  ] },
  appliances: { id: "appliances", questions: [
    { id: "appliance", label: { es: "¿Qué aparato?", en: "Which appliance?" }, options: [o("fridge", "Refrigeradora", "Fridge"), o("washer", "Lavadora", "Washer"), o("dryer", "Secadora", "Dryer"), o("stove", "Cocina u horno", "Stove or oven"), o("microwave", "Microondas", "Microwave"), o("other", "Otro", "Other")] },
    { id: "issue", label: { es: "¿Qué le pasa?", en: "What is wrong?" }, options: [o("no_power", "No enciende", "Does not turn on"), o("no_temp", "No enfría o no calienta", "Not cooling or heating"), o("noise_leak", "Hace ruido o bota agua", "Noise or leaking"), o("install", "Instalación", "Installation"), o("other", "Otro", "Other")] },
    WHEN,
  ] },
  moving: { id: "moving", questions: [
    { id: "size", label: { es: "¿Qué hay que mover?", en: "What needs moving?" }, options: [o("few", "Pocas cosas", "A few items"), o("apartment", "Un apartamento", "An apartment"), o("house", "Una casa", "A house"), o("business", "Oficina o local", "Office or shop")] },
    { id: "help", label: { es: "¿Qué ayuda necesita?", en: "What help do you need?" }, options: [o("transport", "Solo el transporte", "Transport only"), o("load", "Carga y descarga", "Loading and unloading"), o("pack", "También empacar", "Packing too")] },
    WHEN,
  ] },
  mechanic: { id: "mechanic", questions: [
    { id: "issue", label: { es: "¿Qué necesita?", en: "What do you need?" }, options: [o("service", "Mantenimiento", "Service"), o("no_start", "No arranca", "Will not start"), o("noise", "Ruido o falla", "Noise or fault"), o("brakes", "Frenos", "Brakes"), o("body", "Golpe o pintura", "Body or paint"), o("other", "Otro", "Other")] },
    { id: "where", label: { es: "¿Dónde lo revisan?", en: "Where should it be checked?" }, options: [o("shop", "Lo llevo al taller", "I take it to the shop"), o("home", "A domicilio", "At my place"), o("unknown", "Lo que convenga", "Whatever works")] },
    WHEN,
  ] },
  tech: { id: "tech", questions: [
    { id: "device", label: { es: "¿Qué equipo?", en: "Which device?" }, options: [o("laptop", "Laptop", "Laptop"), o("desktop", "Computadora de escritorio", "Desktop computer"), o("phone", "Celular o tableta", "Phone or tablet"), o("printer", "Impresora", "Printer"), o("network", "Internet o red", "Internet or network"), o("other", "Otro", "Other")] },
    { id: "issue", label: { es: "¿Qué le pasa?", en: "What is wrong?" }, options: [o("slow", "Está lento", "It is slow"), o("no_power", "No enciende", "Does not turn on"), o("screen", "Pantalla", "Screen"), o("virus", "Virus o programas", "Virus or software"), o("data", "Recuperar datos", "Data recovery"), o("other", "Otro", "Other")] },
    { id: "mode", label: { es: "¿Cómo prefiere la atención?", en: "How do you prefer the service?" }, options: [o("home", "A domicilio", "At my place"), o("dropoff", "Llevo el equipo", "I drop it off"), o("remote", "En línea", "Remote")] },
  ] },
  pests: { id: "pests", questions: [
    { id: "pest", label: { es: "¿Qué plaga?", en: "Which pest?" }, options: [o("cockroach", "Cucarachas", "Cockroaches"), o("ants", "Hormigas", "Ants"), o("mosquito", "Zancudos", "Mosquitoes"), o("rodents", "Ratas o ratones", "Rats or mice"), o("termites", "Comején", "Termites"), o("other", "Otra", "Other")] },
    PLACE,
    WHEN,
  ] },
  building: { id: "building", questions: [
    { id: "type", label: { es: "¿Qué tipo de obra?", en: "What kind of work?" }, options: [o("new", "Obra nueva", "New build"), o("extension", "Ampliación", "Extension"), o("remodel", "Remodelación", "Remodel"), o("repair", "Reparación", "Repair")] },
    { id: "area", label: { es: "¿Qué parte?", en: "Which part?" }, options: [o("bathroom", "Baño", "Bathroom"), o("kitchen", "Cocina", "Kitchen"), o("whole", "Casa completa", "Whole house"), o("outside", "Tapia, cochera o exterior", "Wall, garage or outside"), o("other", "Otro", "Other")] },
    { id: "plans", label: { es: "¿Tiene planos?", en: "Do you have plans?" }, options: [o("yes", "Sí, tengo planos", "Yes, I have plans"), o("need", "Necesito planos", "I need plans"), o("na", "No hacen falta", "Not needed")] },
    WHEN,
  ] },
  roof: { id: "roof", questions: [
    { id: "issue", label: { es: "¿Qué necesita?", en: "What do you need?" }, options: [o("leak", "Una gotera", "A leak"), o("replace", "Cambiar el techo", "Replace the roof"), o("gutters", "Canoas", "Gutters"), o("waterproof", "Impermeabilizar", "Waterproofing")] },
    { id: "size", label: { es: "¿De qué tamaño?", en: "How big?" }, options: [o("small", "Una parte", "One section"), o("whole", "Todo el techo", "The whole roof"), o("unknown", "No sé", "Not sure")] },
    WHEN,
  ] },
  generic: { id: "generic", questions: [
    { id: "type", label: { es: "¿Qué tipo de trabajo es?", en: "What kind of job is it?" }, options: [o("repair", "Reparación", "Repair"), o("install", "Instalación o trabajo nuevo", "Installation or new work"), o("maintenance", "Mantenimiento", "Maintenance"), o("advice", "Consulta o asesoría", "Consultation or advice"), o("other", "Otro", "Other")] },
    { id: "place", label: { es: "¿Dónde es?", en: "Where is it?" }, options: [o("house", "Casa", "House"), o("apartment", "Apartamento", "Apartment"), o("business", "Oficina o local", "Office or shop"), o("online", "En línea", "Online"), o("other", "Otro", "Other")] },
    WHEN,
  ] },
};

const SET_BY_CATEGORY: Record<string, string> = {
  plomeria: "plumbing", bombas_agua: "plumbing", calentadores: "plumbing",
  electricidad: "electrical", ingenieria_electrica: "electrical", reparacion_de_plantas_electricas: "electrical", electromecanica: "electrical",
  aire_acondicionado: "ac",
  pintura: "painting",
  limpieza: "cleaning", limpieza_oficinas: "cleaning", limpieza_post_construccion: "cleaning", desinfeccion: "cleaning", lavado_alfombras: "cleaning", lavado_muebles: "cleaning",
  carpinteria: "carpentry", ebanisteria: "carpentry", tapiceria: "carpentry",
  jardin: "garden", jardineria: "garden", poda_arboles: "garden", paisajismo: "garden",
  cerrajeria: "locksmith",
  reparacion_electrodomesticos: "appliances",
  mudanzas: "moving", fletes: "moving",
  mecanica: "mechanic", electricidad_automotriz: "mechanic", hojalateria: "mechanic",
  reparacion_computadoras: "tech", soporte_tecnico: "tech", reparacion_celulares: "tech", reparacion_impresoras: "tech", redes_internet: "tech",
  control_plagas: "pests", fumigacion: "pests",
  construccion: "building", maestro_obras: "building", remodelacion: "building", gypsum: "building", pisos: "building", soldadura: "building", herreria: "building",
  techos: "roof", impermeabilizacion: "roof",
};

/** El conjunto de preguntas de un servicio; sin uno propio, el genérico. */
export function guidedSetFor(categoryId: string | null | undefined): GuidedSet {
  return SETS[SET_BY_CATEGORY[String(categoryId ?? "")] ?? "generic"] ?? SETS.generic;
}

export function hasSpecificSet(categoryId: string | null | undefined): boolean {
  return Boolean(SET_BY_CATEGORY[String(categoryId ?? "")]);
}

/** Solo las respuestas válidas para ese servicio: pregunta conocida, opción conocida. Lo demás se descarta. */
export function cleanGuidedAnswers(categoryId: string | null | undefined, raw: unknown): GuidedAnswers {
  const set = guidedSetFor(categoryId);
  const out: GuidedAnswers = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const question of set.questions) {
    const value = (raw as Record<string, unknown>)[question.id];
    if (typeof value === "string" && question.options.some((option) => option.id === value)) out[question.id] = value;
  }
  return out;
}

/** Las preguntas que faltan por contestar (todas se contestan con un toque y todas tienen "Otro" o "No sé" donde hace falta). */
export function missingGuidedAnswers(categoryId: string | null | undefined, answers: GuidedAnswers): string[] {
  return guidedSetFor(categoryId).questions.filter((question) => !answers[question.id]).map((question) => question.id);
}

/** Pregunta y respuesta legibles, en el orden del conjunto. Respuestas de otro servicio no salen. */
export function describeGuidedAnswers(categoryId: string | null | undefined, answers: unknown, locale: Locale = "es"): Array<{ id: string; label: string; value: string }> {
  const clean = cleanGuidedAnswers(categoryId, answers);
  return guidedSetFor(categoryId).questions.flatMap((question) => {
    const option = question.options.find((item) => item.id === clean[question.id]);
    return option ? [{ id: question.id, label: question.label[locale], value: option[locale] }] : [];
  });
}

/** Título corto a partir de la primera respuesta: "Plomería: una fuga". */
export function titleFromAnswers(serviceLabel: string, categoryId: string | null | undefined, answers: GuidedAnswers): string {
  const first = describeGuidedAnswers(categoryId, answers, "es")[0];
  if (!first || /^(otro|otra|other)$/i.test(first.value)) return serviceLabel;
  return `${serviceLabel}: ${first.value.charAt(0).toLowerCase()}${first.value.slice(1)}`;
}

/**
 * El texto que se prellena en WhatsApp cuando el profesional no usa el chat del app. Corto, de usted, sin datos que la
 * persona no escribió para este mensaje (nunca la cédula). WhatsApp lo muestra para que la persona lo envíe ella misma.
 */
export function quoteWhatsAppText(input: {
  recipientName?: string | null;
  serviceLabel: string;
  categoryId: string | null | undefined;
  answers: GuidedAnswers;
  zone?: string | null;
  extra?: string | null;
  locale?: Locale;
  /** Primera línea propia (la ficha de un negocio saluda con su nombre). */
  intro?: string | null;
}): string {
  const locale = input.locale ?? "es";
  const name = (input.recipientName ?? "").trim();
  const lines = describeGuidedAnswers(input.categoryId, input.answers, locale).map((row) => `- ${row.label} ${row.value}`);
  const extra = (input.extra ?? "").replace(/\s+/g, " ").trim().slice(0, 240);
  const parts = {
    en: [
      input.intro || `Hello${name ? ` ${name}` : ""}, I found you on ContrataCR and would like a quote for ${input.serviceLabel}.`,
      ...lines,
      ...(input.zone ? [`- Area: ${input.zone}`] : []),
      ...(extra ? [`- Anything else: ${extra}`] : []),
      "Could you tell me an approximate price and when you could start?",
    ],
    es: [
      input.intro || `Hola${name ? ` ${name}` : ""}, le escribo desde ContrataCR para pedirle una cotización de ${input.serviceLabel}.`,
      ...lines,
      ...(input.zone ? [`- Zona: ${input.zone}`] : []),
      ...(extra ? [`- Algo más: ${extra}`] : []),
      "¿Me puede indicar un precio aproximado y cuándo podría empezar?",
    ],
  }[locale];
  return parts.join("\n").slice(0, 700);
}

/* ── Propuestas ─────────────────────────────────────────────────────────── */

export const START_WHEN = ["today", "tomorrow", "this_week", "next_week", "this_month", "to_agree"] as const;
export type StartWhen = (typeof START_WHEN)[number];
const START_LABEL: Record<StartWhen, Text> = {
  today: { es: "Hoy", en: "Today" },
  tomorrow: { es: "Mañana", en: "Tomorrow" },
  this_week: { es: "Esta semana", en: "This week" },
  next_week: { es: "La próxima semana", en: "Next week" },
  this_month: { es: "Este mes", en: "This month" },
  to_agree: { es: "A convenir", en: "To be agreed" },
};
export function startWhenLabel(value: string | null | undefined, locale: Locale = "es"): string {
  return START_LABEL[value as StartWhen]?.[locale] ?? "";
}
export function isStartWhen(value: unknown): value is StartWhen {
  return typeof value === "string" && (START_WHEN as readonly string[]).includes(value);
}

export const PROPOSAL_MESSAGE_MAX = 500;
export const PROPOSAL_PRICE_MAX = 100_000_000;

/** "₡25 000", "₡25 000 a ₡40 000" o "Necesita visitar para cotizar". */
export function proposalPriceLabel(p: { price?: number | null; price_max?: number | null; needs_visit?: boolean | null }, locale: Locale = "es"): string {
  if (p.needs_visit) return { es: "Necesita visitar para cotizar", en: "Needs a visit to quote" }[locale];
  const fmt = (n: number) => `₡${new Intl.NumberFormat({ es: "es-CR", en: "en-US" }[locale], { maximumFractionDigits: 0 }).format(n)}`;
  if (typeof p.price !== "number") return "";
  if (typeof p.price_max === "number" && p.price_max > p.price) return `${fmt(p.price)} ${{ es: "a", en: "to" }[locale]} ${fmt(p.price_max)}`;
  return fmt(p.price);
}
