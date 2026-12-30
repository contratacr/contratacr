/**
 * Preguntas guiadas de una solicitud (2026-11-30; por servicio 2026-12-10).
 *
 * En vez de un texto libre vago ("necesito un plomero"), la solicitud pregunta 2-4 cosas del servicio con opciones
 * para tocar. Las respuestas viajan como { preguntaId: opcionId } en projects.guided_answers y se muestran al
 * profesional antes de que mande su propuesta. Los mismos conjuntos sirven para "Solicitar cotización" desde un perfil
 * y para el texto que se prellena en WhatsApp.
 *
 * Cada conjunto pregunta lo que un profesional de Costa Rica necesita para dar precio y disponibilidad (lo mismo que
 * preguntan Thumbtack, Angi o Houzz, adaptado a CR). La zona no se pregunta: ya se conoce por otro lado. La primera
 * pregunta es casi siempre "qué necesita" (de ahí sale el título de la solicitud) y la última, casi siempre, "para cuándo".
 * Detalle y razones por conjunto: docs/preguntas-cotizacion.md.
 *
 * NUNCA borrar ni renombrar ids de conjuntos, preguntas u opciones: hay respuestas guardadas y pruebas que los usan.
 * Se pueden agregar opciones y conjuntos.
 *
 * Datos puros: lo importan el formulario (cliente), la API (servidor) y la ficha. La única importación es la tabla de
 * ids duplicados del catálogo (sin dependencias).
 * Para agregar un servicio: sumar su id del catálogo (src/lib/data/categories.ts) a `SET_BY_CATEGORY`.
 */
import { canonicalServiceId } from "@/lib/data/service-id-aliases";
import { formatColones } from "@/lib/pricing";

export type Locale = "es" | "en";
type Text = { es: string; en: string };
export type GuidedOption = { id: string } & Text;
/** `multi`: se pueden marcar varias. `alone`: opciones que no se combinan con otras ("No sé", "Me da igual"). */
export type GuidedQuestion = { id: string; label: Text; options: GuidedOption[]; multi?: boolean; alone?: readonly string[] };
export type GuidedSet = { id: string; questions: GuidedQuestion[] };
/** Lo que se guarda por pregunta: el id de la opción; donde se pueden marcar varias, los ids separados por coma ("leak,heater"). */
export type GuidedAnswers = Record<string, string>;

const o = (id: string, es: string, en: string): GuidedOption => ({ id, es, en });
const q = (id: string, es: string, en: string, options: GuidedOption[]): GuidedQuestion => ({ id, label: { es, en }, options });

/* ── Preguntas compartidas ──────────────────────────────────────────────── */

const WHEN = q("when", "¿Para cuándo lo necesita?", "When do you need it?", [
  o("today", "Hoy", "Today"),
  o("this_week", "Esta semana", "This week"),
  o("next_2_weeks", "Próximas 2 semanas", "Next 2 weeks"),
  o("this_month", "Este mes", "This month"),
  o("no_rush", "Sin prisa", "No rush"),
  o("quoting", "Solo estoy cotizando", "Just getting quotes"),
]);
/** Para clases, terapias y servicios que se contratan para empezar (no hay "hoy"). */
const START = q("when", "¿Cuándo quiere empezar?", "When would you like to start?", [
  o("this_week", "Esta semana", "This week"),
  o("next_2_weeks", "Próximas 2 semanas", "Next 2 weeks"),
  o("this_month", "Este mes", "This month"),
  o("quoting", "Solo estoy cotizando", "Just getting quotes"),
]);
/** Eventos y viajes: se cotizan con semanas o meses de anticipación. */
const EVENT_DATE = q("when", "¿Cuándo es la fecha?", "When is the date?", [
  o("this_month", "Este mes", "This month"),
  o("1_3_months", "En 1 a 3 meses", "In 1 to 3 months"),
  o("3_6_months", "En 3 a 6 meses", "In 3 to 6 months"),
  o("later", "En más de 6 meses", "In more than 6 months"),
  o("no_date", "Aún no tengo fecha", "No date yet"),
]);
/** Urgencia para cerrajería, grúa y similares. */
const URGENT = q("when", "¿Qué tan urgente es?", "How urgent is it?", [
  o("now", "Ahora mismo", "Right now"),
  o("today", "Hoy", "Today"),
  o("this_week", "Esta semana", "This week"),
  o("scheduled", "Para una fecha programada", "For a scheduled date"),
]);
const PLACE = q("place", "¿Dónde necesita el trabajo?", "Where do you need the work done?", [
  o("house", "Casa", "House"),
  o("apartment", "Apartamento", "Apartment"),
  o("business", "Oficina o local comercial", "Office or shop"),
  o("other", "Otro", "Other"),
]);
const VEHICLE = q("vehicle", "¿Qué tipo de vehículo?", "What type of vehicle?", [
  o("car", "Carro (sedán o hatchback)", "Car (sedan or hatchback)"),
  o("suv", "SUV o pickup", "SUV or pickup"),
  o("van", "Microbús o buseta", "Van or minibus"),
  o("truck", "Camión", "Truck"),
  o("moto", "Moto", "Motorcycle"),
  o("other", "Otro", "Other"),
]);
/** Presencial o virtual: clases, salud, asesorías. */
const MODALITY = q("mode", "¿Cómo prefiere la atención?", "How would you like the service?", [
  o("office", "En el consultorio u oficina", "At their office"),
  o("home", "A domicilio", "At my place"),
  o("online", "En línea", "Online"),
  o("any", "Me da igual", "Either works"),
]);
const CLASS_MODE = q("mode", "¿Cómo prefiere las clases?", "How would you like the classes?", [
  o("home", "Presenciales en mi casa", "In person at my place"),
  o("teacher", "Presenciales donde el profesor", "In person at the teacher's place"),
  o("online", "En línea", "Online"),
  o("any", "Me da igual", "Either works"),
]);
const GUESTS = q("guests", "¿Cuántas personas?", "How many people?", [
  o("up_to_30", "Hasta 30", "Up to 30"),
  o("31_80", "31 a 80", "31 to 80"),
  o("81_150", "81 a 150", "81 to 150"),
  o("150_plus", "Más de 150", "More than 150"),
  o("unknown", "Aún no sé", "Not sure yet"),
]);
const EVENT_TYPE = q("event", "¿Qué tipo de evento es?", "What kind of event is it?", [
  o("wedding", "Boda", "Wedding"),
  o("birthday", "Cumpleaños", "Birthday"),
  o("quince", "Quince años", "Quinceañera"),
  o("kids", "Fiesta infantil", "Kids' party"),
  o("corporate", "Evento de un negocio", "Company event"),
  o("other", "Otro", "Other"),
]);
const CLIENT_KIND = q("client", "¿Para quién es el servicio?", "Who is the service for?", [
  o("person", "Para mí (persona física)", "For me (individual)"),
  o("small_business", "Para mi negocio o pyme", "For my small business"),
  o("company", "Para un negocio mediano o grande", "For a medium or large company"),
]);
const QUANTITY = q("quantity", "¿Cuántas piezas son?", "How many items?", [
  o("1", "1", "1"),
  o("2_3", "2 o 3", "2 or 3"),
  o("4_plus", "4 o más", "4 or more"),
]);
const PET = q("pet", "¿Qué mascota?", "What pet?", [
  o("small_dog", "Perro pequeño (menos de 10 kg)", "Small dog (under 10 kg)"),
  o("medium_dog", "Perro mediano (10 a 25 kg)", "Medium dog (10 to 25 kg)"),
  o("large_dog", "Perro grande (más de 25 kg)", "Large dog (over 25 kg)"),
  o("cat", "Gato", "Cat"),
  o("several", "Varias mascotas", "Several pets"),
  o("other", "Otra", "Other"),
]);
const BUDGET = q("budget", "¿Qué presupuesto tiene?", "What is your budget?", [
  o("under_300k", "Menos de ₡300 000", "Under ₡300,000"),
  o("300k_1m", "₡300 000 a ₡1 000 000", "₡300,000 to ₡1,000,000"),
  o("1m_3m", "₡1 000 000 a ₡3 000 000", "₡1,000,000 to ₡3,000,000"),
  o("3m_plus", "Más de ₡3 000 000", "Over ₡3,000,000"),
  o("unknown", "No sé, necesito asesoría", "Not sure, I need advice"),
]);

/* ── Conjuntos ──────────────────────────────────────────────────────────── */

const SETS: Record<string, GuidedSet> = {
  /* Hogar: agua, luz, clima */
  plumbing: { id: "plumbing", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("leak", "Una fuga o goteo", "A leak or drip"),
      o("unclog", "Destaqueo de cañería o inodoro", "Unclogging a drain or toilet"),
      o("install", "Instalación de grifería o sanitario", "Installing taps or a toilet"),
      o("no_water", "Sin agua o poca presión", "No water or low pressure"),
      o("heater", "Calentador o ducha eléctrica", "Water heater or electric shower"),
      o("pump", "Tanque o bomba de agua", "Water tank or pump"),
      o("other", "Otro", "Other"),
    ]),
    q("area", "¿En qué parte?", "Where in the property?", [
      o("bathroom", "Baño", "Bathroom"),
      o("kitchen", "Cocina", "Kitchen"),
      o("laundry", "Pila o cuarto de pilas", "Laundry sink or area"),
      o("outside", "Afuera o jardín", "Outside or garden"),
      o("tank", "Tanque o bomba", "Tank or pump"),
      o("other", "Otro", "Other"),
    ]),
    WHEN,
  ] },
  electrical: { id: "electrical", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("no_power", "Falla, corto o se va la luz", "Fault, short or power loss"),
      o("install", "Instalación nueva o ampliar circuitos", "New wiring or extra circuits"),
      o("outlets", "Tomacorrientes o apagadores", "Outlets or switches"),
      o("lights", "Lámparas o iluminación", "Lights or lighting"),
      o("panel", "Breakers o tablero", "Breakers or panel"),
      o("ev_charger", "Cargador de carro eléctrico", "Electric car charger"),
      o("other", "Otro", "Other"),
    ]),
    PLACE,
    q("materials", "¿Quién pone los materiales?", "Who supplies the materials?", [
      o("client", "Tengo los materiales", "I have the materials"),
      o("pro", "Que el profesional los traiga", "The professional brings them"),
      o("unknown", "No sé, necesito que me asesoren", "Not sure, I need advice"),
    ]),
    WHEN,
  ] },
  generator: { id: "generator", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("install", "Instalar una planta nueva", "Install a new generator"),
      o("maintenance", "Mantenimiento preventivo", "Preventive maintenance"),
      o("no_start", "No arranca o se apaga", "Won't start or shuts off"),
      o("transfer", "Transferencia automática", "Automatic transfer switch"),
      o("other", "Otro", "Other"),
    ]),
    q("size", "¿Qué tamaño de planta?", "What size of generator?", [
      o("portable", "Portátil", "Portable"),
      o("home", "Para una casa completa", "For a whole house"),
      o("commercial", "Comercial o industrial", "Commercial or industrial"),
      o("unknown", "No sé", "Not sure"),
    ]),
    PLACE,
    WHEN,
  ] },
  ac: { id: "ac", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("install", "Instalación", "Installation"),
      o("maintenance", "Mantenimiento o limpieza", "Maintenance or cleaning"),
      o("not_cooling", "No enfría", "Not cooling"),
      o("noise_leak", "Hace ruido o gotea", "Noise or dripping"),
      o("relocate", "Cambiarlo de lugar", "Move it to another spot"),
    ]),
    q("units", "¿Cuántos equipos?", "How many units?", [o("1", "1", "1"), o("2_3", "2 o 3", "2 or 3"), o("4_plus", "4 o más", "4 or more")]),
    q("type", "¿Qué tipo de equipo?", "What type of unit?", [
      o("minisplit", "Minisplit", "Mini-split"),
      o("window", "De ventana o portátil", "Window or portable"),
      o("central", "Central", "Central"),
      o("unknown", "No sé", "Not sure"),
    ]),
    WHEN,
  ] },
  gas: { id: "gas", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("refill", "Recarga o entrega de cilindro", "Cylinder refill or delivery"),
      o("leak", "Revisar una fuga u olor a gas", "Check a leak or gas smell"),
      o("install", "Instalar tubería o cocina de gas", "Install gas piping or a stove"),
      o("regulator", "Cambiar regulador o manguera", "Replace regulator or hose"),
      o("other", "Otro", "Other"),
    ]),
    PLACE,
    WHEN,
  ] },
  security_systems: { id: "security_systems", questions: [
    q("system", "¿Qué sistema necesita?", "Which system do you need?", [
      o("cameras", "Cámaras de seguridad", "Security cameras"),
      o("alarm", "Alarma", "Alarm"),
      o("fence", "Cerca eléctrica", "Electric fence"),
      o("access", "Control de acceso o portón", "Access control or gate"),
      o("smart_home", "Casa inteligente (domótica)", "Smart home"),
      o("monitoring", "Monitoreo 24/7", "24/7 monitoring"),
      o("other", "Otro", "Other"),
    ]),
    q("work", "¿Qué hay que hacer?", "What needs to be done?", [
      o("new", "Instalar un sistema nuevo", "Install a new system"),
      o("expand", "Ampliar el que tengo", "Expand my current one"),
      o("repair", "Reparar o revisar", "Repair or check"),
      o("service", "Solo el servicio mensual", "Monthly service only"),
    ]),
    PLACE,
    WHEN,
  ] },
  fire_safety: { id: "fire_safety", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("extinguishers", "Extintores: compra o recarga", "Extinguishers: buy or recharge"),
      o("detection", "Detectores y alarma de incendio", "Fire detection and alarm"),
      o("sprinklers", "Rociadores o red de hidrantes", "Sprinklers or hydrant system"),
      o("permit", "Revisión para permisos de Bomberos", "Inspection for fire permits"),
      o("other", "Otro", "Other"),
    ]),
    q("place", "¿Dónde lo necesita?", "Where do you need it?", [
      o("house", "Casa o condominio", "House or condo"),
      o("business", "Oficina o local comercial", "Office or shop"),
      o("industrial", "Bodega o planta industrial", "Warehouse or plant"),
      o("other", "Otro", "Other"),
    ]),
    WHEN,
  ] },

  /* Hogar: acabados y estructura */
  painting: { id: "painting", questions: [
    q("scope", "¿Qué hay que pintar?", "What needs painting?", [
      o("interior", "Interior", "Interior"),
      o("exterior", "Exterior", "Exterior"),
      o("both", "Interior y exterior", "Interior and exterior"),
      o("other", "Otro (muebles, rejas, portones)", "Other (furniture, gates)"),
    ]),
    q("size", "¿De qué tamaño es?", "How big is it?", [
      o("one_room", "Un cuarto o una pared (hasta 40 m²)", "One room or wall (up to 40 m²)"),
      o("several", "Varios cuartos (40 a 150 m²)", "Several rooms (40 to 150 m²)"),
      o("whole", "Casa o local completo", "Whole house or shop"),
      o("large", "Edificio o más de 300 m²", "Building or over 300 m²"),
    ]),
    q("paint", "¿Quién pone la pintura?", "Who supplies the paint?", [
      o("client", "Yo la tengo", "I have it"),
      o("pro", "Que la incluya el profesional", "The professional includes it"),
      o("unknown", "No sé", "Not sure"),
    ]),
    WHEN,
  ] },
  carpentry: { id: "carpentry", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("custom", "Mueble a medida", "Custom furniture"),
      o("kitchen_closet", "Cocina o clóset", "Kitchen or closet"),
      o("doors", "Puertas", "Doors"),
      o("deck", "Deck, pérgola o cielo de madera", "Deck, pergola or wood ceiling"),
      o("repair", "Reparación", "Repair"),
      o("other", "Otro", "Other"),
    ]),
    q("material", "¿Qué material prefiere?", "Preferred material?", [
      o("wood", "Madera", "Wood"),
      o("melamine", "Melamina", "Melamine"),
      o("mdf", "MDF o plywood", "MDF or plywood"),
      o("unknown", "No sé", "Not sure"),
    ]),
    q("design", "¿Tiene diseño o medidas?", "Do you have a design or measurements?", [
      o("has", "Sí, tengo diseño y medidas", "Yes, design and measurements"),
      o("photo", "Tengo una foto de referencia", "I have a reference photo"),
      o("need", "Necesito que me asesoren", "I need advice"),
    ]),
    WHEN,
  ] },
  upholstery: { id: "upholstery", questions: [
    q("item", "¿Qué hay que tapizar?", "What needs upholstering?", [
      o("sofa", "Sillones o sofá", "Sofa or armchairs"),
      o("chairs", "Sillas de comedor", "Dining chairs"),
      o("headboard", "Respaldar de cama", "Headboard"),
      o("car", "Asientos de carro", "Car seats"),
      o("boat_other", "Lancha, moto u otro", "Boat, motorcycle or other"),
    ]),
    q("work", "¿Qué trabajo es?", "What kind of work?", [
      o("reupholster", "Cambiar la tela o el cuero", "Replace fabric or leather"),
      o("repair", "Reparar (roto, espuma, resortes)", "Repair (tears, foam, springs)"),
      o("new", "Hacer uno nuevo", "Make a new one"),
    ]),
    q("fabric", "¿Quién pone la tela?", "Who supplies the fabric?", [
      o("client", "Yo la tengo", "I have it"),
      o("pro", "Que el profesional la traiga", "The professional brings it"),
      o("unknown", "Necesito ver opciones", "I need to see options"),
    ]),
    WHEN,
  ] },
  building: { id: "building", questions: [
    q("type", "¿Qué tipo de obra?", "What kind of work?", [
      o("new", "Obra nueva", "New build"),
      o("extension", "Ampliación", "Extension"),
      o("remodel", "Remodelación", "Remodel"),
      o("repair", "Reparación", "Repair"),
    ]),
    q("area", "¿Qué parte?", "Which part?", [
      o("bathroom", "Baño", "Bathroom"),
      o("kitchen", "Cocina", "Kitchen"),
      o("whole", "Casa completa", "Whole house"),
      o("ceiling", "Cielos o paredes de gypsum", "Ceilings or drywall"),
      o("outside", "Tapia, cochera o exterior", "Wall, garage or outside"),
      o("other", "Otro", "Other"),
    ]),
    q("plans", "¿Tiene planos?", "Do you have plans?", [
      o("yes", "Sí, tengo planos", "Yes, I have plans"),
      o("need", "Necesito planos", "I need plans"),
      o("na", "No hacen falta", "Not needed"),
    ]),
    WHEN,
  ] },
  flooring: { id: "flooring", questions: [
    q("type", "¿Qué necesita?", "What do you need?", [
      o("new", "Instalar piso nuevo", "Install new flooring"),
      o("replace", "Cambiar el piso que tengo", "Replace existing flooring"),
      o("walls", "Enchapar paredes (baño o cocina)", "Tile walls (bathroom or kitchen)"),
      o("polish", "Pulir o reparar piso", "Polish or repair flooring"),
      o("other", "Otro", "Other"),
    ]),
    q("material", "¿Qué material?", "Which material?", [
      o("porcelain", "Porcelanato", "Porcelain tile"),
      o("ceramic", "Cerámica", "Ceramic tile"),
      o("vinyl", "Vinílico o laminado", "Vinyl or laminate"),
      o("wood", "Madera", "Wood"),
      o("stone", "Piedra, terrazo o cemento pulido", "Stone, terrazzo or polished concrete"),
      o("unknown", "No sé, necesito asesoría", "Not sure, I need advice"),
    ]),
    q("size", "¿Cuántos metros cuadrados?", "How many square meters?", [
      o("under_20", "Menos de 20 m²", "Under 20 m²"),
      o("20_60", "20 a 60 m²", "20 to 60 m²"),
      o("60_150", "60 a 150 m²", "60 to 150 m²"),
      o("150_plus", "Más de 150 m²", "Over 150 m²"),
      o("unknown", "No sé", "Not sure"),
    ]),
    WHEN,
  ] },
  metalwork: { id: "metalwork", questions: [
    q("item", "¿Qué necesita?", "What do you need?", [
      o("gate", "Portón", "Gate"),
      o("bars", "Verjas o rejas", "Window bars or railings"),
      o("structure", "Estructura o techo metálico", "Steel structure or roof frame"),
      o("stairs", "Escalera o baranda", "Stairs or handrail"),
      o("repair", "Reparación o soldadura puntual", "Repair or spot welding"),
      o("other", "Otro", "Other"),
    ]),
    q("work", "¿Qué trabajo es?", "What kind of work?", [
      o("new", "Hacerlo nuevo e instalarlo", "Make and install new"),
      o("repair", "Reparar lo que tengo", "Repair what I have"),
      o("motor", "Poner motor a un portón", "Add a gate motor"),
    ]),
    q("finish", "¿Incluye pintura?", "Include paint?", [
      o("yes", "Sí, con pintura anticorrosiva", "Yes, with anti-rust paint"),
      o("no", "No, solo la estructura", "No, just the metalwork"),
      o("unknown", "No sé", "Not sure"),
    ]),
    WHEN,
  ] },
  windows_doors: { id: "windows_doors", questions: [
    q("item", "¿Qué necesita?", "What do you need?", [
      o("windows", "Ventanas", "Windows"),
      o("doors", "Puertas", "Doors"),
      o("broken_glass", "Cambiar un vidrio quebrado", "Replace broken glass"),
      o("shower", "Cancel o puerta de baño", "Shower screen or door"),
      o("mirror", "Espejos", "Mirrors"),
      o("other", "Otro", "Other"),
    ]),
    q("material", "¿Qué material?", "Which material?", [
      o("aluminum", "Aluminio y vidrio", "Aluminum and glass"),
      o("tempered", "Vidrio templado", "Tempered glass"),
      o("pvc", "PVC", "PVC"),
      o("wood", "Madera", "Wood"),
      o("unknown", "No sé", "Not sure"),
    ]),
    QUANTITY,
    WHEN,
  ] },
  curtains: { id: "curtains", questions: [
    q("item", "¿Qué necesita?", "What do you need?", [
      o("curtains", "Cortinas", "Curtains"),
      o("blinds", "Persianas", "Blinds"),
      o("blackout", "Cortinas blackout", "Blackout curtains"),
      o("awning", "Toldos", "Awnings"),
      o("repair", "Reparar o reinstalar", "Repair or reinstall"),
    ]),
    q("windows", "¿Cuántas ventanas?", "How many windows?", [
      o("1_2", "1 o 2", "1 or 2"),
      o("3_5", "3 a 5", "3 to 5"),
      o("6_plus", "6 o más", "6 or more"),
    ]),
    q("measure", "¿Tiene las medidas?", "Do you have the measurements?", [
      o("has", "Sí, tengo las medidas", "Yes, I have them"),
      o("approx", "Tengo medidas aproximadas", "I have rough measurements"),
      o("need", "Que el profesional venga a medir", "The professional should measure"),
    ]),
    WHEN,
  ] },
  roof: { id: "roof", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("leak", "Una gotera", "A leak"),
      o("replace", "Cambiar el techo", "Replace the roof"),
      o("new", "Techo nuevo o ampliación", "New roof or extension"),
      o("gutters", "Canoas o bajantes", "Gutters or downspouts"),
      o("waterproof", "Impermeabilizar", "Waterproofing"),
    ]),
    q("material", "¿De qué es el techo?", "What is the roof made of?", [
      o("zinc", "Láminas de zinc", "Metal sheets"),
      o("tile", "Teja", "Tiles"),
      o("concrete", "Losa de concreto", "Concrete slab"),
      o("unknown", "No sé", "Not sure"),
    ]),
    q("size", "¿De qué tamaño?", "How big?", [
      o("small", "Una parte", "One section"),
      o("whole", "Todo el techo", "The whole roof"),
      o("unknown", "No sé", "Not sure"),
    ]),
    WHEN,
  ] },
  engineering: { id: "engineering", questions: [
    q("service", "¿Qué necesita?", "What do you need?", [
      o("plans", "Planos o diseño", "Plans or design"),
      o("permits", "Permisos (CFIA o municipalidad)", "Permits (CFIA or municipality)"),
      o("inspection", "Inspección o dirección de obra", "Site inspection or supervision"),
      o("survey", "Levantamiento o plano catastrado", "Land survey or cadastral plan"),
      o("study", "Estudio, cálculo o peritaje", "Study, calculation or appraisal"),
      o("other", "Otro", "Other"),
    ]),
    q("place", "¿Para qué tipo de proyecto?", "What type of project?", [
      o("house", "Casa", "House"),
      o("building", "Edificio o condominio", "Building or condo"),
      o("business", "Local comercial u oficina", "Shop or office"),
      o("industrial", "Industrial o bodega", "Industrial or warehouse"),
      o("lot", "Lote o finca", "Lot or farm"),
      o("other", "Otro", "Other"),
    ]),
    q("size", "¿De qué tamaño es?", "How big is it?", [
      o("under_100", "Menos de 100 m²", "Under 100 m²"),
      o("100_300", "100 a 300 m²", "100 to 300 m²"),
      o("300_plus", "Más de 300 m²", "Over 300 m²"),
      o("unknown", "No sé", "Not sure"),
    ]),
    WHEN,
  ] },

  /* Limpieza */
  cleaning: { id: "cleaning", questions: [
    q("type", "¿Qué tipo de limpieza?", "What kind of cleaning?", [
      o("general", "General", "General"),
      o("deep", "Profunda", "Deep"),
      o("post_build", "Después de construcción", "After construction"),
      o("move", "Por mudanza", "Moving in or out"),
      o("disinfect", "Desinfección", "Disinfection"),
    ]),
    PLACE,
    q("size", "¿De qué tamaño?", "How big?", [
      o("small", "1 o 2 habitaciones", "1 or 2 bedrooms"),
      o("medium", "3 habitaciones", "3 bedrooms"),
      o("large", "4 o más", "4 or more"),
      o("office_small", "Oficina o local pequeño", "Small office or shop"),
      o("office_large", "Oficina o local grande", "Large office or shop"),
    ]),
    q("frequency", "¿Cada cuánto?", "How often?", [
      o("once", "Una vez", "Once"),
      o("weekly", "Cada semana", "Weekly"),
      o("biweekly", "Cada quince días", "Every two weeks"),
      o("monthly", "Cada mes", "Monthly"),
    ]),
  ] },
  fabric_cleaning: { id: "fabric_cleaning", questions: [
    q("item", "¿Qué hay que lavar?", "What needs cleaning?", [
      o("sofa", "Sillones o sofá", "Sofa or armchairs"),
      o("mattress", "Colchones", "Mattresses"),
      o("carpet", "Alfombras o tapetes", "Carpets or rugs"),
      o("chairs", "Sillas", "Chairs"),
      o("car", "Interior de carro", "Car interior"),
      o("other", "Otro", "Other"),
    ]),
    q("amount", "¿Cuánto es?", "How much is it?", [
      o("small", "1 o 2 piezas", "1 or 2 items"),
      o("medium", "3 a 5 piezas", "3 to 5 items"),
      o("large", "6 o más piezas", "6 or more items"),
      o("wall_carpet", "Alfombra de pared a pared", "Wall-to-wall carpet"),
    ]),
    PLACE,
    WHEN,
  ] },
  pool: { id: "pool", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("cleaning", "Limpieza", "Cleaning"),
      o("green", "Agua verde o turbia", "Green or cloudy water"),
      o("equipment", "Bomba, filtro o calentador", "Pump, filter or heater"),
      o("repair", "Reparación (fugas, azulejo)", "Repair (leaks, tiles)"),
      o("other", "Otro", "Other"),
    ]),
    q("size", "¿De qué tamaño?", "How big?", [
      o("jacuzzi", "Jacuzzi", "Hot tub"),
      o("small", "Pequeña (casa)", "Small (home)"),
      o("large", "Grande (condominio u hotel)", "Large (condo or hotel)"),
    ]),
    q("frequency", "¿Cada cuánto?", "How often?", [
      o("once", "Una vez", "Once"),
      o("weekly", "Cada semana", "Weekly"),
      o("biweekly", "Cada quince días", "Every two weeks"),
      o("monthly", "Cada mes", "Monthly"),
    ]),
    WHEN,
  ] },
  pests: { id: "pests", questions: [
    q("pest", "¿Qué plaga?", "Which pest?", [
      o("cockroach", "Cucarachas", "Cockroaches"),
      o("ants", "Hormigas", "Ants"),
      o("mosquito", "Zancudos", "Mosquitoes"),
      o("rodents", "Ratas o ratones", "Rats or mice"),
      o("termites", "Comején", "Termites"),
      o("bats_bees", "Murciélagos, abejas o avispas", "Bats, bees or wasps"),
      o("other", "Otra", "Other"),
    ]),
    PLACE,
    q("size", "¿De qué tamaño es el lugar?", "How big is the place?", [
      o("small", "Hasta 100 m²", "Up to 100 m²"),
      o("medium", "100 a 300 m²", "100 to 300 m²"),
      o("large", "Más de 300 m² o lote", "Over 300 m² or a lot"),
      o("unknown", "No sé", "Not sure"),
    ]),
    WHEN,
  ] },

  /* Jardín */
  garden: { id: "garden", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("mow", "Chapia o corta de zacate", "Mowing"),
      o("prune", "Poda de árboles", "Tree pruning"),
      o("tree_removal", "Cortar o botar un árbol", "Tree removal"),
      o("design", "Diseño o siembra", "Design or planting"),
      o("maintenance", "Mantenimiento", "Maintenance"),
      o("other", "Otro", "Other"),
    ]),
    q("size", "¿De qué tamaño es el área?", "How big is the area?", [
      o("small", "Pequeña (menos de 100 m²)", "Small (under 100 m²)"),
      o("medium", "Mediana (100 a 500 m²)", "Medium (100 to 500 m²)"),
      o("large", "Grande o lote", "Large or lot"),
    ]),
    q("frequency", "¿Cada cuánto?", "How often?", [
      o("once", "Una vez", "Once"),
      o("weekly", "Cada semana", "Weekly"),
      o("biweekly", "Cada quince días", "Every two weeks"),
      o("monthly", "Cada mes", "Monthly"),
    ]),
    WHEN,
  ] },
  irrigation: { id: "irrigation", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("install", "Instalar riego nuevo", "Install a new system"),
      o("automate", "Automatizar el que tengo", "Automate my current one"),
      o("repair", "Reparar fugas o aspersores", "Repair leaks or sprinklers"),
      o("maintenance", "Mantenimiento", "Maintenance"),
    ]),
    q("size", "¿De qué tamaño es el área?", "How big is the area?", [
      o("small", "Pequeña (menos de 100 m²)", "Small (under 100 m²)"),
      o("medium", "Mediana (100 a 500 m²)", "Medium (100 to 500 m²)"),
      o("large", "Grande, finca o cultivo", "Large, farm or crops"),
    ]),
    WHEN,
  ] },

  /* Reparaciones y oficios */
  locksmith: { id: "locksmith", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("open", "Abrir una puerta", "Open a door"),
      o("change", "Cambiar llavín", "Change a lock"),
      o("copy", "Copia de llaves", "Key copy"),
      o("car", "Llaves de carro", "Car keys"),
      o("smart", "Cerradura digital", "Smart lock"),
      o("safe", "Caja fuerte", "Safe"),
    ]),
    PLACE,
    q("when", "¿Qué tan urgente es?", "How urgent is it?", [
      o("now", "Ahora mismo", "Right now"),
      o("today", "Hoy", "Today"),
      o("this_week", "Esta semana", "This week"),
      o("quoting", "Solo estoy cotizando", "Just getting quotes"),
    ]),
  ] },
  appliances: { id: "appliances", questions: [
    q("appliance", "¿Qué aparato?", "Which appliance?", [
      o("fridge", "Refrigeradora", "Fridge"),
      o("washer", "Lavadora", "Washer"),
      o("dryer", "Secadora", "Dryer"),
      o("stove", "Cocina u horno", "Stove or oven"),
      o("microwave", "Microondas", "Microwave"),
      o("dishwasher", "Lavaplatos", "Dishwasher"),
      o("other", "Otro", "Other"),
    ]),
    q("issue", "¿Qué le pasa?", "What is wrong?", [
      o("no_power", "No enciende", "Does not turn on"),
      o("no_temp", "No enfría o no calienta", "Not cooling or heating"),
      o("noise_leak", "Hace ruido o bota agua", "Noise or leaking"),
      o("install", "Instalación", "Installation"),
      o("other", "Otro", "Other"),
    ]),
    q("age", "¿Qué antigüedad tiene?", "How old is it?", [
      o("under_3", "Menos de 3 años", "Under 3 years"),
      o("3_8", "3 a 8 años", "3 to 8 years"),
      o("over_8", "Más de 8 años", "Over 8 years"),
      o("unknown", "No sé", "Not sure"),
    ]),
    WHEN,
  ] },
  tailoring: { id: "tailoring", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("hem", "Ruedo o ajuste de talla", "Hem or resizing"),
      o("zipper", "Cambiar cierre o reparar", "Zipper or repair"),
      o("custom", "Confección a medida", "Made to measure"),
      o("formal", "Vestido de fiesta o traje", "Formal dress or suit"),
      o("uniforms", "Uniformes", "Uniforms"),
      o("other", "Otro", "Other"),
    ]),
    q("quantity", "¿Cuántas prendas?", "How many garments?", [
      o("1", "1", "1"),
      o("2_5", "2 a 5", "2 to 5"),
      o("6_plus", "6 o más", "6 or more"),
    ]),
    WHEN,
  ] },
  item_repair: { id: "item_repair", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("repair", "Reparación", "Repair"),
      o("part", "Cambio de pieza (batería, suela…)", "Part replacement (battery, sole…)"),
      o("adjust", "Ajuste de tamaño o medida", "Resizing or adjustment"),
      o("custom", "Hacer una pieza a medida", "Make a custom piece"),
      o("cleaning", "Limpieza o mantenimiento", "Cleaning or maintenance"),
      o("other", "Otro", "Other"),
    ]),
    QUANTITY,
    WHEN,
  ] },
  print3d: { id: "print3d", questions: [
    q("issue", "¿Qué necesita imprimir?", "What do you need printed?", [
      o("part", "Pieza o repuesto", "Part or replacement"),
      o("prototype", "Prototipo", "Prototype"),
      o("model", "Maqueta", "Scale model"),
      o("gift", "Figura o regalo", "Figure or gift"),
      o("other", "Otro", "Other"),
    ]),
    q("file", "¿Tiene el archivo 3D?", "Do you have the 3D file?", [
      o("has", "Sí, tengo el archivo", "Yes, I have the file"),
      o("design", "Necesito que lo diseñen", "It needs to be designed"),
      o("scan", "Tengo la pieza para copiarla", "I have the piece to copy"),
    ]),
    QUANTITY,
    WHEN,
  ] },

  /* Mudanzas y transporte */
  moving: { id: "moving", questions: [
    q("size", "¿Qué hay que mover?", "What needs moving?", [
      o("few", "Pocas cosas", "A few items"),
      o("apartment", "Un apartamento", "An apartment"),
      o("house", "Una casa", "A house"),
      o("business", "Oficina o local", "Office or shop"),
      o("cargo", "Carga o mercadería", "Cargo or goods"),
    ]),
    q("help", "¿Qué ayuda necesita?", "What help do you need?", [
      o("transport", "Solo el transporte", "Transport only"),
      o("load", "Carga y descarga", "Loading and unloading"),
      o("pack", "También empacar", "Packing too"),
    ]),
    q("distance", "¿A qué distancia?", "How far?", [
      o("same_canton", "Dentro del mismo cantón", "Within the same canton"),
      o("same_province", "Dentro de la provincia", "Within the province"),
      o("other_province", "A otra provincia", "To another province"),
      o("abroad", "Fuera del país", "Abroad"),
    ]),
    WHEN,
  ] },
  courier: { id: "courier", questions: [
    q("item", "¿Qué hay que enviar?", "What needs sending?", [
      o("documents", "Documentos", "Documents"),
      o("small", "Paquete pequeño", "Small package"),
      o("large", "Paquete grande", "Large package"),
      o("errand", "Compras o diligencias", "Shopping or errands"),
    ]),
    q("frequency", "¿Cada cuánto?", "How often?", [
      o("once", "Una vez", "Once"),
      o("weekly", "Varias veces por semana", "Several times a week"),
      o("daily", "Todos los días (negocio)", "Every day (business)"),
    ]),
    URGENT,
  ] },
  transport: { id: "transport", questions: [
    q("trip", "¿Qué viaje necesita?", "What trip do you need?", [
      o("airport", "Al aeropuerto o desde él", "To or from the airport"),
      o("local", "Dentro de la ciudad", "Within the city"),
      o("province", "A otra provincia o a la playa", "To another province or the beach"),
      o("hourly", "Por horas o por el día", "By the hour or day"),
      o("event", "Para un evento o grupo", "For an event or group"),
    ]),
    q("passengers", "¿Cuántos pasajeros?", "How many passengers?", [
      o("1_4", "1 a 4", "1 to 4"),
      o("5_8", "5 a 8", "5 to 8"),
      o("9_15", "9 a 15", "9 to 15"),
      o("16_plus", "16 o más", "16 or more"),
    ]),
    WHEN,
  ] },
  tow: { id: "tow", questions: [
    q("issue", "¿Qué pasó?", "What happened?", [
      o("broken", "No arranca o se varó", "Won't start or broke down"),
      o("crash", "Choque", "Accident"),
      o("transfer", "Traslado programado", "Scheduled transfer"),
      o("stuck", "Está atascado o volcado", "Stuck or overturned"),
    ]),
    VEHICLE,
    URGENT,
  ] },

  /* Vehículos */
  mechanic: { id: "mechanic", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("service", "Mantenimiento o cambio de aceite", "Service or oil change"),
      o("no_start", "No arranca", "Will not start"),
      o("noise", "Ruido, falla o luz en el tablero", "Noise, fault or warning light"),
      o("brakes", "Frenos o suspensión", "Brakes or suspension"),
      o("electric", "Eléctrico, batería o aire", "Electrical, battery or A/C"),
      o("body", "Golpe o pintura", "Body or paint"),
      o("other", "Otro", "Other"),
    ]),
    VEHICLE,
    q("where", "¿Dónde lo revisan?", "Where should it be checked?", [
      o("shop", "Lo llevo al taller", "I take it to the shop"),
      o("home", "A domicilio", "At my place"),
      o("tow", "No se mueve, necesita grúa", "It can't move, needs a tow"),
      o("unknown", "Lo que convenga", "Whatever works"),
    ]),
    WHEN,
  ] },
  tires: { id: "tires", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("new", "Llantas nuevas", "New tires"),
      o("flat", "Reparar un ponchazo", "Fix a flat"),
      o("alignment", "Alineado y balanceo", "Alignment and balancing"),
      o("swap", "Cambiar llanta por repuesto", "Put on the spare"),
    ]),
    VEHICLE,
    q("where", "¿Dónde lo prefiere?", "Where would you like it?", [
      o("shop", "Lo llevo al taller", "I take it to the shop"),
      o("home", "A domicilio", "At my place"),
      o("road", "Estoy varado en carretera", "I'm stranded on the road"),
    ]),
    WHEN,
  ] },
  car_care: { id: "car_care", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("wash", "Lavado completo", "Full wash"),
      o("interior", "Limpieza profunda de interior", "Deep interior cleaning"),
      o("polish", "Pulido y encerado", "Polish and wax"),
      o("ceramic", "Tratamiento cerámico", "Ceramic coating"),
      o("tint", "Polarizado", "Window tint"),
      o("other", "Otro", "Other"),
    ]),
    VEHICLE,
    q("where", "¿Dónde lo prefiere?", "Where would you like it?", [
      o("shop", "Lo llevo al local", "I take it to them"),
      o("home", "A domicilio", "At my place"),
      o("any", "Me da igual", "Either works"),
    ]),
    WHEN,
  ] },
  bike: { id: "bike", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("service", "Mantenimiento general", "General service"),
      o("brakes_gears", "Frenos o cambios", "Brakes or gears"),
      o("tires", "Llantas o neumáticos", "Tires or tubes"),
      o("assembly", "Armar una bici", "Assemble a bike"),
      o("other", "Otro", "Other"),
    ]),
    q("type", "¿Qué tipo de bicicleta?", "What type of bike?", [
      o("road", "Ruta", "Road"),
      o("mtb", "Montaña", "Mountain"),
      o("urban", "Urbana o de niño", "City or kids"),
      o("electric", "Eléctrica o scooter", "Electric or scooter"),
    ]),
    WHEN,
  ] },

  /* Tecnología */
  tech: { id: "tech", questions: [
    q("device", "¿Qué equipo?", "Which device?", [
      o("laptop", "Laptop", "Laptop"),
      o("desktop", "Computadora de escritorio", "Desktop computer"),
      o("phone", "Celular o tableta", "Phone or tablet"),
      o("printer", "Impresora", "Printer"),
      o("network", "Internet o red", "Internet or network"),
      o("other", "Otro", "Other"),
    ]),
    q("issue", "¿Qué le pasa?", "What is wrong?", [
      o("slow", "Está lento", "It is slow"),
      o("no_power", "No enciende", "Does not turn on"),
      o("screen", "Pantalla quebrada o falla", "Broken or faulty screen"),
      o("virus", "Virus o programas", "Virus or software"),
      o("data", "Recuperar datos", "Data recovery"),
      o("setup", "Instalar o configurar", "Install or set up"),
      o("other", "Otro", "Other"),
    ]),
    q("mode", "¿Cómo prefiere la atención?", "How do you prefer the service?", [
      o("home", "A domicilio", "At my place"),
      o("dropoff", "Llevo el equipo", "I drop it off"),
      o("remote", "En línea", "Remote"),
    ]),
    WHEN,
  ] },
  network: { id: "network", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("slow", "Mejorar una señal lenta o débil", "Improve a slow or weak signal"),
      o("install", "Instalar o configurar el WiFi", "Install or set up WiFi"),
      o("cabling", "Cablear una red", "Run network cables"),
      o("down", "No hay internet", "There is no internet"),
      o("other", "Otro", "Other"),
    ]),
    q("place", "¿Dónde lo necesita?", "Where do you need it?", [
      o("home", "Casa o apartamento", "House or apartment"),
      o("office", "Oficina o local", "Office or shop"),
      o("building", "Edificio o condominio", "Building or condominium"),
    ]),
    WHEN,
  ] },
  software: { id: "software", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("website", "Página web informativa", "Business website"),
      o("store", "Tienda en línea", "Online store"),
      o("app", "App para celular", "Mobile app"),
      o("system", "Sistema a la medida", "Custom software"),
      o("improve", "Mejorar algo que ya tengo", "Improve something I have"),
      o("other", "Otro", "Other"),
    ]),
    q("stage", "¿En qué etapa está?", "What stage is it at?", [
      o("idea", "Solo tengo la idea", "Just an idea"),
      o("design", "Tengo diseño o ejemplos", "I have designs or examples"),
      o("existing", "Ya existe y hay que mejorarlo", "It exists and needs work"),
    ]),
    BUDGET,
    START,
  ] },
  it_services: { id: "it_services", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("security", "Revisión de seguridad", "Security review"),
      o("backups", "Respaldos y recuperación", "Backups and recovery"),
      o("cloud", "Correo, nube o Microsoft/Google", "Email, cloud or Microsoft/Google"),
      o("infrastructure", "Servidores o red del negocio", "Servers or company network"),
      o("support", "Soporte mensual al negocio", "Monthly company support"),
      o("other", "Otro", "Other"),
    ]),
    q("users", "¿Cuántas personas usan los equipos?", "How many people use the systems?", [
      o("1_5", "1 a 5", "1 to 5"),
      o("6_25", "6 a 25", "6 to 25"),
      o("26_plus", "26 o más", "26 or more"),
    ]),
    WHEN,
  ] },
  audio_install: { id: "audio_install", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("home", "Sonido o cine en casa", "Home audio or theater"),
      o("business", "Sonido para local o restaurante", "Sound for a shop or restaurant"),
      o("church", "Iglesia, auditorio o salón", "Church, auditorium or hall"),
      o("car", "Sonido para carro", "Car audio"),
      o("repair", "Reparar un equipo", "Repair equipment"),
      o("other", "Otro", "Other"),
    ]),
    q("work", "¿Qué incluye?", "What does it include?", [
      o("supply_install", "Equipo e instalación", "Equipment and installation"),
      o("install_only", "Solo instalación (tengo el equipo)", "Installation only (I have it)"),
      o("advice", "Asesoría para escoger", "Advice to choose"),
    ]),
    WHEN,
  ] },
  equipment_service: { id: "equipment_service", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("preventive", "Mantenimiento preventivo", "Preventive maintenance"),
      o("repair", "Reparación", "Repair"),
      o("install", "Instalación o calibración", "Installation or calibration"),
      o("contract", "Contrato de mantenimiento", "Maintenance contract"),
    ]),
    q("equipment", "¿Qué equipo?", "Which equipment?", [
      o("dental", "Equipo dental", "Dental equipment"),
      o("lab", "Equipo de laboratorio", "Laboratory equipment"),
      o("imaging", "Rayos X o imágenes", "X-ray or imaging"),
      o("hospital", "Equipo de consultorio u hospital", "Clinic or hospital equipment"),
      o("other", "Otro", "Other"),
    ]),
    WHEN,
  ] },

  /* Guardas */
  guards: { id: "guards", questions: [
    q("place", "¿Qué hay que cuidar?", "What needs guarding?", [
      o("residential", "Residencial o condominio", "Home or condo"),
      o("business", "Comercio u oficina", "Shop or office"),
      o("event", "Un evento", "An event"),
      o("site", "Obra en construcción", "Construction site"),
      o("other", "Otro", "Other"),
    ]),
    q("schedule", "¿Qué horario?", "What schedule?", [
      o("night", "Solo de noche", "Nights only"),
      o("day", "Solo de día", "Days only"),
      o("24h", "24 horas", "24 hours"),
      o("event", "Solo el día del evento", "Event day only"),
    ]),
    q("guards", "¿Cuántos oficiales?", "How many guards?", [
      o("1", "1", "1"),
      o("2_3", "2 o 3", "2 or 3"),
      o("4_plus", "4 o más", "4 or more"),
      o("unknown", "Necesito asesoría", "I need advice"),
    ]),
    START,
  ] },

  /* Salud y bienestar (citas, nunca emergencias) */
  health: { id: "health", questions: [
    q("reason", "¿Qué necesita?", "What do you need?", [
      o("first", "Primera consulta o valoración", "First visit or assessment"),
      o("followup", "Seguimiento o control", "Follow-up"),
      o("treatment", "Tratamiento o terapia", "Treatment or therapy"),
      o("exams", "Exámenes o pruebas", "Tests or exams"),
      o("other", "Otro", "Other"),
    ]),
    q("patient", "¿Para quién es?", "Who is it for?", [
      o("adult", "Una persona adulta", "An adult"),
      o("child", "Un niño o niña", "A child"),
      o("teen", "Un adolescente", "A teenager"),
      o("senior", "Un adulto mayor", "An older adult"),
    ]),
    MODALITY,
    START,
  ] },
  dental: { id: "dental", questions: [
    q("reason", "¿Qué necesita?", "What do you need?", [
      o("cleaning", "Limpieza y revisión", "Cleaning and check-up"),
      o("pain", "Dolor, caries o calza", "Pain, cavity or filling"),
      o("extraction", "Extracción o muela del juicio", "Extraction or wisdom tooth"),
      o("braces", "Frenillos u ortodoncia", "Braces or orthodontics"),
      o("aesthetic", "Blanqueamiento o carillas", "Whitening or veneers"),
      o("implants", "Implantes o prótesis", "Implants or dentures"),
      o("other", "Otro", "Other"),
    ]),
    q("patient", "¿Para quién es?", "Who is it for?", [
      o("adult", "Una persona adulta", "An adult"),
      o("child", "Un niño o niña", "A child"),
      o("senior", "Un adulto mayor", "An older adult"),
    ]),
    START,
  ] },
  therapy: { id: "therapy", questions: [
    q("reason", "¿Qué tipo de atención busca?", "What kind of care are you looking for?", [
      o("individual", "Individual", "Individual"),
      o("couple", "De pareja", "Couples"),
      o("family", "Familiar", "Family"),
      o("child", "Para un niño o adolescente", "For a child or teenager"),
      o("assessment", "Valoración o informe", "Assessment or report"),
    ]),
    MODALITY,
    START,
  ] },
  care: { id: "care", questions: [
    q("patient", "¿A quién hay que cuidar?", "Who needs care?", [
      o("senior", "Un adulto mayor", "An older adult"),
      o("disability", "Una persona con discapacidad", "A person with a disability"),
      o("recovery", "Alguien en recuperación", "Someone recovering"),
      o("nursing", "Curaciones, inyecciones o sueros", "Wound care, shots or IV"),
    ]),
    q("schedule", "¿Qué horario?", "What schedule?", [
      o("hours", "Algunas horas", "A few hours"),
      o("day", "Turno de día", "Day shift"),
      o("night", "Turno de noche", "Night shift"),
      o("live_in", "24 horas o interna", "24 hours or live-in"),
    ]),
    q("frequency", "¿Cada cuánto?", "How often?", [
      o("once", "Una vez", "Once"),
      o("some_days", "Algunos días por semana", "Some days a week"),
      o("daily", "Todos los días", "Every day"),
    ]),
    START,
  ] },
  childcare: { id: "childcare", questions: [
    q("schedule", "¿Qué horario necesita?", "What schedule do you need?", [
      o("hours", "Algunas horas", "A few hours"),
      o("part_time", "Medio tiempo", "Part time"),
      o("full_time", "Tiempo completo", "Full time"),
      o("nights", "Noches o fines de semana", "Nights or weekends"),
    ]),
    q("kids", "¿Cuántos niños?", "How many children?", [o("1", "1", "1"), o("2", "2", "2"), o("3_plus", "3 o más", "3 or more")]),
    q("age", "¿Qué edades?", "What ages?", [
      o("baby", "Bebé (menos de 1 año)", "Baby (under 1)"),
      o("toddler", "1 a 5 años", "1 to 5 years"),
      o("school", "6 a 12 años", "6 to 12 years"),
      o("mixed", "Varias edades", "Mixed ages"),
    ]),
    START,
  ] },
  ambulance: { id: "ambulance", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("transfer", "Traslado programado de paciente", "Scheduled patient transfer"),
      o("discharge", "Salida del hospital a la casa", "Hospital discharge home"),
      o("event", "Cobertura para un evento", "Event medical coverage"),
      o("other", "Otro", "Other"),
    ]),
    q("mobility", "¿Cómo se moviliza el paciente?", "How does the patient move?", [
      o("walks", "Camina", "Walks"),
      o("wheelchair", "En silla de ruedas", "Wheelchair"),
      o("stretcher", "En camilla", "Stretcher"),
      o("na", "No aplica", "Not applicable"),
    ]),
    q("when", "¿Para cuándo lo necesita?", "When do you need it?", [
      o("today", "Hoy", "Today"),
      o("this_week", "Esta semana", "This week"),
      o("this_month", "Este mes", "This month"),
      o("quoting", "Solo estoy cotizando", "Just getting quotes"),
    ]),
  ] },
  fitness: { id: "fitness", questions: [
    q("goal", "¿Cuál es su objetivo?", "What is your goal?", [
      o("weight", "Bajar de peso", "Lose weight"),
      o("strength", "Ganar fuerza o masa muscular", "Gain strength or muscle"),
      o("sport", "Rendimiento en un deporte", "Sports performance"),
      o("health", "Salud o rehabilitación", "Health or rehab"),
      o("other", "Otro", "Other"),
    ]),
    q("mode", "¿Dónde prefiere entrenar?", "Where would you like to train?", [
      o("gym", "En un gimnasio", "At a gym"),
      o("home", "A domicilio", "At my place"),
      o("outdoors", "Al aire libre", "Outdoors"),
      o("online", "En línea", "Online"),
    ]),
    q("frequency", "¿Cuántas veces por semana?", "How many times a week?", [
      o("1", "1", "1"),
      o("2_3", "2 o 3", "2 or 3"),
      o("4_plus", "4 o más", "4 or more"),
    ]),
    START,
  ] },
  wellness: { id: "wellness", questions: [
    q("issue", "¿Qué busca?", "What are you looking for?", [
      o("relax", "Relajación", "Relaxation"),
      o("therapeutic", "Terapéutico o descontracturante", "Therapeutic or deep tissue"),
      o("sports", "Deportivo", "Sports"),
      o("package", "Paquete de spa", "Spa package"),
      o("other", "Otro", "Other"),
    ]),
    q("people", "¿Para cuántas personas?", "For how many people?", [
      o("1", "1", "1"),
      o("2", "2 (pareja)", "2 (couple)"),
      o("group", "Grupo", "Group"),
    ]),
    q("mode", "¿Dónde lo prefiere?", "Where would you like it?", [
      o("venue", "En el local", "At their place"),
      o("home", "A domicilio", "At my place"),
      o("hotel", "En un hotel o evento", "At a hotel or event"),
    ]),
    WHEN,
  ] },
  beauty: { id: "beauty", questions: [
    q("occasion", "¿Para qué ocasión?", "What is the occasion?", [
      o("regular", "Para el día a día", "Everyday"),
      o("event", "Evento o fiesta", "Event or party"),
      o("wedding", "Boda (novia o cortejo)", "Wedding (bride or party)"),
      o("photos", "Sesión de fotos", "Photo shoot"),
    ]),
    q("people", "¿Para cuántas personas?", "For how many people?", [
      o("1", "1", "1"),
      o("2_3", "2 o 3", "2 or 3"),
      o("4_plus", "4 o más", "4 or more"),
    ]),
    q("mode", "¿Dónde lo prefiere?", "Where would you like it?", [
      o("venue", "En el salón", "At the salon"),
      o("home", "A domicilio", "At my place"),
      o("any", "Me da igual", "Either works"),
    ]),
    WHEN,
  ] },

  /* Mascotas */
  grooming: { id: "grooming", questions: [
    q("issue", "¿Qué servicio necesita?", "Which service do you need?", [
      o("bath", "Baño", "Bath"),
      o("full", "Baño y corte", "Bath and haircut"),
      o("nails", "Uñas, oídos o glándulas", "Nails, ears or glands"),
      o("medicated", "Baño medicado o antipulgas", "Medicated or flea bath"),
    ]),
    PET,
    q("mode", "¿Dónde lo prefiere?", "Where would you like it?", [
      o("venue", "Lo llevo al local", "I take it to them"),
      o("home", "A domicilio o unidad móvil", "At my place or mobile unit"),
      o("pickup", "Que lo recojan y lo traigan", "Pick-up and drop-off"),
    ]),
    WHEN,
  ] },
  pet_care: { id: "pet_care", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("walks", "Paseos", "Walks"),
      o("visits", "Visitas en mi casa", "Home visits"),
      o("boarding", "Hospedaje", "Boarding"),
      o("sitting", "Que se quede en mi casa", "House sitting"),
      o("training", "Adiestramiento", "Training"),
    ]),
    PET,
    q("frequency", "¿Cada cuánto?", "How often?", [
      o("once", "Una vez o un viaje", "Once or one trip"),
      o("some_days", "Algunos días por semana", "Some days a week"),
      o("daily", "Todos los días", "Every day"),
    ]),
    WHEN,
  ] },
  pet_transport: { id: "pet_transport", questions: [
    q("trip", "¿Qué viaje necesita?", "What trip do you need?", [
      o("vet", "Al veterinario o grooming", "To the vet or groomer"),
      o("airport", "Al aeropuerto (viaje o exportación)", "To the airport (travel or export)"),
      o("moving", "Mudanza a otra provincia", "Moving to another province"),
      o("other", "Otro", "Other"),
    ]),
    PET,
    WHEN,
  ] },

  /* Eventos y creatividad */
  events: { id: "events", questions: [EVENT_TYPE, GUESTS,
    q("venue", "¿Dónde será?", "Where will it be?", [
      o("hall", "Salón o finca de eventos", "Event hall or venue"),
      o("home", "En una casa", "At a home"),
      o("outdoors", "Al aire libre o playa", "Outdoors or beach"),
      o("company", "En un negocio u hotel", "At a company or hotel"),
      o("unknown", "Aún no tengo lugar", "No venue yet"),
    ]),
    EVENT_DATE,
  ] },
  food_events: { id: "food_events", questions: [EVENT_TYPE, GUESTS,
    q("service", "¿Qué tipo de servicio?", "What kind of service?", [
      o("bocas", "Bocas o boquitas", "Appetizers"),
      o("buffet", "Bufé", "Buffet"),
      o("plated", "Plato fuerte servido", "Plated meal"),
      o("private_chef", "Chef en casa (cena privada)", "Private chef at home"),
      o("meal_prep", "Comidas de la semana", "Weekly meal prep"),
    ]),
    EVENT_DATE,
  ] },
  photo_video: { id: "photo_video", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("wedding", "Boda", "Wedding"),
      o("event", "Evento o fiesta", "Event or party"),
      o("portrait", "Retratos o fotos familiares", "Portraits or family photos"),
      o("business", "Producto, negocio o propiedad", "Product, business or property"),
      o("video", "Video promocional o redes", "Promo or social video"),
      o("other", "Otro", "Other"),
    ]),
    q("deliverable", "¿Qué quiere recibir?", "What would you like delivered?", [
      o("photos", "Solo fotos", "Photos only"),
      o("video", "Solo video", "Video only"),
      o("both", "Fotos y video", "Photos and video"),
    ]),
    q("duration", "¿Cuánto tiempo de cobertura?", "How much coverage time?", [
      o("1_2h", "1 a 2 horas", "1 to 2 hours"),
      o("half_day", "Medio día", "Half day"),
      o("full_day", "Día completo", "Full day"),
      o("unknown", "No sé", "Not sure"),
    ]),
    EVENT_DATE,
  ] },
  custom_order: { id: "custom_order", questions: [
    q("occasion", "¿Para qué ocasión?", "What is the occasion?", [
      o("birthday", "Cumpleaños", "Birthday"),
      o("wedding", "Boda o quince años", "Wedding or quinceañera"),
      o("anniversary", "Aniversario o detalle", "Anniversary or gift"),
      o("corporate", "Negocio o evento", "Company or event"),
      o("sympathy", "Condolencias", "Sympathy"),
      o("other", "Otro", "Other"),
    ]),
    q("size", "¿De qué tamaño?", "What size?", [
      o("small", "Pequeño (hasta 10 personas)", "Small (up to 10 people)"),
      o("medium", "Mediano (10 a 30 personas)", "Medium (10 to 30 people)"),
      o("large", "Grande (más de 30 personas)", "Large (over 30 people)"),
      o("several", "Varias piezas o arreglos", "Several pieces or arrangements"),
    ]),
    q("delivery", "¿Cómo lo recibe?", "How will you get it?", [
      o("pickup", "Lo recojo", "I pick it up"),
      o("delivery", "Entrega a domicilio", "Home delivery"),
      o("venue", "Entrega en el lugar del evento", "Delivered to the venue"),
    ]),
    WHEN,
  ] },
  design: { id: "design", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("logo", "Logo o marca", "Logo or branding"),
      o("social", "Diseños para redes sociales", "Social media designs"),
      o("print", "Impresos, rótulos o empaques", "Print, signs or packaging"),
      o("ads", "Campaña o anuncios", "Campaign or ads"),
      o("illustration", "Ilustración o arte", "Illustration or art"),
      o("other", "Otro", "Other"),
    ]),
    q("stage", "¿Cómo está su marca?", "Where is your brand at?", [
      o("new", "Negocio nuevo, sin marca", "New business, no brand"),
      o("has", "Ya tengo logo y colores", "I have a logo and colors"),
      o("refresh", "Quiero renovarla", "I want to refresh it"),
    ]),
    BUDGET,
    START,
  ] },
  marketing: { id: "marketing", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("social", "Manejo de redes sociales", "Social media management"),
      o("ads", "Anuncios en Facebook, Instagram o Google", "Facebook, Instagram or Google ads"),
      o("seo", "Aparecer en Google (SEO)", "Show up on Google (SEO)"),
      o("content", "Textos o contenido", "Copy or content"),
      o("strategy", "Estrategia de mercadeo", "Marketing strategy"),
      o("other", "Otro", "Other"),
    ]),
    q("frequency", "¿Qué tipo de contrato?", "What kind of engagement?", [
      o("project", "Un proyecto puntual", "A one-off project"),
      o("monthly", "Servicio mensual", "Monthly service"),
      o("unknown", "No sé, necesito asesoría", "Not sure, I need advice"),
    ]),
    BUDGET,
    START,
  ] },

  /* Educación */
  tutoring: { id: "tutoring", questions: [
    q("subject", "¿Qué materia?", "Which subject?", [
      o("math", "Matemáticas", "Math"),
      o("science", "Ciencias, física o química", "Science, physics or chemistry"),
      o("spanish", "Español o lectura", "Spanish or reading"),
      o("english", "Inglés", "English"),
      o("admission", "Examen de admisión (UCR, TEC)", "Admission exam (UCR, TEC)"),
      o("other", "Otra", "Other"),
    ]),
    q("level", "¿Qué nivel?", "What level?", [
      o("primary", "Escuela", "Primary school"),
      o("secondary", "Colegio", "High school"),
      o("university", "Universidad", "University"),
      o("adult", "Adulto", "Adult"),
    ]),
    CLASS_MODE,
    START,
  ] },
  language: { id: "language", questions: [
    q("goal", "¿Para qué lo necesita?", "What do you need it for?", [
      o("conversation", "Conversación", "Conversation"),
      o("work", "Trabajo o entrevistas", "Work or interviews"),
      o("exam", "Examen o certificación", "Exam or certification"),
      o("school", "Escuela, colegio o universidad", "School or university"),
      o("travel", "Viajes", "Travel"),
    ]),
    q("level", "¿Qué nivel tiene?", "What is your level?", [
      o("zero", "Desde cero", "Beginner"),
      o("basic", "Básico", "Basic"),
      o("intermediate", "Intermedio", "Intermediate"),
      o("advanced", "Avanzado", "Advanced"),
    ]),
    CLASS_MODE,
    START,
  ] },
  lessons: { id: "lessons", questions: [
    q("student", "¿Para quién son las clases?", "Who are the lessons for?", [
      o("child", "Un niño o niña", "A child"),
      o("teen", "Un adolescente", "A teenager"),
      o("adult", "Un adulto", "An adult"),
      o("group", "Un grupo", "A group"),
    ]),
    q("level", "¿Qué nivel tiene?", "What is the level?", [
      o("zero", "Desde cero", "Beginner"),
      o("some", "Sabe un poco", "Some experience"),
      o("advanced", "Avanzado", "Advanced"),
    ]),
    CLASS_MODE,
    START,
  ] },
  driving: { id: "driving", questions: [
    q("goal", "¿Qué necesita?", "What do you need?", [
      o("learn", "Aprender desde cero", "Learn from scratch"),
      o("practice", "Practicar para la prueba", "Practice for the test"),
      o("test_vehicle", "Vehículo para la prueba práctica", "A vehicle for the road test"),
      o("confidence", "Perder el miedo a manejar", "Gain confidence driving"),
    ]),
    q("vehicle", "¿En qué vehículo?", "Which vehicle?", [
      o("manual", "Carro de cambios", "Manual car"),
      o("automatic", "Carro automático", "Automatic car"),
      o("moto", "Moto", "Motorcycle"),
    ]),
    START,
  ] },
  coaching: { id: "coaching", questions: [
    q("issue", "¿Qué tipo de acompañamiento?", "What kind of coaching?", [
      o("personal", "Vida personal", "Personal life"),
      o("career", "Carrera o trabajo", "Career or job"),
      o("business", "Negocio o liderazgo", "Business or leadership"),
      o("team", "Capacitación para un equipo", "Training for a team"),
      o("other", "Otro", "Other"),
    ]),
    MODALITY,
    START,
  ] },

  /* Servicios profesionales */
  accounting: { id: "accounting", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("bookkeeping", "Contabilidad mensual", "Monthly bookkeeping"),
      o("taxes", "Declaraciones (renta o IVA)", "Tax returns (income or VAT)"),
      o("registration", "Inscribirme en Hacienda", "Register with the tax office"),
      o("audit", "Auditoría o estados financieros", "Audit or financial statements"),
      o("advice", "Asesoría puntual", "One-off advice"),
      o("other", "Otro", "Other"),
    ]),
    CLIENT_KIND,
    START,
  ] },
  legal: { id: "legal", questions: [
    q("issue", "¿Qué tema es?", "What is it about?", [
      o("family", "Familia, divorcio o pensión", "Family, divorce or support"),
      o("labor", "Laboral", "Employment"),
      o("property", "Propiedades o traspasos", "Property or transfers"),
      o("business", "Sociedades o contratos", "Companies or contracts"),
      o("criminal", "Penal o tránsito", "Criminal or traffic"),
      o("immigration", "Migración o residencia", "Immigration or residency"),
      o("other", "Otro", "Other"),
    ]),
    q("type", "¿Qué necesita?", "What do you need?", [
      o("consult", "Una consulta", "A consultation"),
      o("document", "Un trámite o documento", "A filing or document"),
      o("case", "Llevar un proceso o juicio", "Handle a case or lawsuit"),
    ]),
    START,
  ] },
  real_estate: { id: "real_estate", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("sell", "Vender", "Sell"),
      o("buy", "Comprar", "Buy"),
      o("rent_out", "Poner en alquiler", "Rent out"),
      o("rent", "Alquilar", "Rent"),
      o("appraisal", "Avalúo", "Appraisal"),
    ]),
    q("property", "¿Qué tipo de propiedad?", "What type of property?", [
      o("house", "Casa", "House"),
      o("apartment", "Apartamento", "Apartment"),
      o("lot", "Lote o finca", "Lot or farm"),
      o("business", "Local u oficina", "Shop or office"),
      o("other", "Otro", "Other"),
    ]),
    START,
  ] },
  insurance: { id: "insurance", questions: [
    q("issue", "¿Qué seguro busca?", "Which insurance?", [
      o("auto", "Vehículo", "Vehicle"),
      o("home", "Casa", "Home"),
      o("health", "Gastos médicos", "Health"),
      o("life", "Vida", "Life"),
      o("business", "Negocio o riesgos del trabajo", "Business or workers' comp"),
      o("other", "Otro", "Other"),
    ]),
    CLIENT_KIND,
    START,
  ] },
  translation: { id: "translation", questions: [
    q("issue", "¿Qué necesita?", "What do you need?", [
      o("official", "Traducción oficial de documentos", "Official document translation"),
      o("simple", "Traducción simple", "Standard translation"),
      o("interpreting", "Interpretación en persona o en línea", "In-person or online interpreting"),
      o("website", "Página web o app", "Website or app"),
    ]),
    q("language", "¿Qué idioma?", "Which language?", [
      o("english", "Inglés", "English"),
      o("french", "Francés", "French"),
      o("portuguese", "Portugués", "Portuguese"),
      o("other", "Otro", "Other"),
    ]),
    q("size", "¿De qué tamaño es?", "How long is it?", [
      o("short", "1 a 5 páginas", "1 to 5 pages"),
      o("medium", "6 a 30 páginas", "6 to 30 pages"),
      o("long", "Más de 30 páginas", "Over 30 pages"),
      o("hours", "Por horas (interpretación)", "Hourly (interpreting)"),
    ]),
    WHEN,
  ] },
  business_services: { id: "business_services", questions: [
    q("type", "¿Qué tipo de servicio?", "What kind of service?", [
      o("consult", "Una consulta o diagnóstico", "A consultation or assessment"),
      o("project", "Un proyecto puntual", "A one-off project"),
      o("monthly", "Servicio mensual", "Monthly service"),
      o("other", "Otro", "Other"),
    ]),
    CLIENT_KIND,
    MODALITY,
    START,
  ] },
  travel: { id: "travel", questions: [
    q("trip", "¿Qué viaje busca?", "What trip are you looking for?", [
      o("day_tour", "Tour de un día", "Day tour"),
      o("national", "Paseo de varios días en Costa Rica", "Multi-day trip in Costa Rica"),
      o("international", "Viaje al exterior", "Trip abroad"),
      o("group", "Viaje de grupo o de un negocio", "Group or company trip"),
    ]),
    q("people", "¿Cuántas personas?", "How many people?", [
      o("1_2", "1 o 2", "1 or 2"),
      o("3_5", "3 a 5", "3 to 5"),
      o("6_10", "6 a 10", "6 to 10"),
      o("11_plus", "11 o más", "11 or more"),
    ]),
    EVENT_DATE,
  ] },

  /* Respaldo: servicios sin conjunto propio (categorías nuevas u "otro") */
  generic: { id: "generic", questions: [
    q("type", "¿Qué tipo de trabajo es?", "What kind of job is it?", [
      o("repair", "Reparación", "Repair"),
      o("install", "Instalación o trabajo nuevo", "Installation or new work"),
      o("maintenance", "Mantenimiento", "Maintenance"),
      o("advice", "Consulta o asesoría", "Consultation or advice"),
      o("other", "Otro", "Other"),
    ]),
    q("place", "¿Dónde lo necesita?", "Where do you need it?", [
      o("house", "Casa", "House"),
      o("apartment", "Apartamento", "Apartment"),
      o("business", "Oficina o local comercial", "Office or shop"),
      o("online", "En línea", "Online"),
      o("other", "Otro", "Other"),
    ]),
    WHEN,
  ] },
};

/** Id del catálogo → conjunto. Todos los servicios que aceptan solicitudes (accepts-requests.ts) tienen el suyo. */
const SET_BY_CATEGORY: Record<string, string> = {
  // Hogar
  plomeria: "plumbing", bombas_agua: "plumbing", calentadores: "plumbing",
  electricidad: "electrical", electromecanica: "electrical",
  reparacion_de_plantas_electricas: "generator",
  aire_acondicionado: "ac",
  servicio_gas: "gas",
  pintura: "painting",
  carpinteria: "carpentry", ebanisteria: "carpentry",
  tapiceria: "upholstery", tapiceria_automotriz: "upholstery",
  construccion: "building", maestro_obras: "building", remodelacion: "building", gypsum: "building",
  pisos: "flooring",
  soldadura: "metalwork", herreria: "metalwork",
  ventanas_puertas: "windows_doors", vidrieria: "windows_doors",
  cortinas_y_persianas: "curtains",
  techos: "roof", impermeabilizacion: "roof",
  cerrajeria: "locksmith",
  reparacion_electrodomesticos: "appliances",
  control_plagas: "pests", fumigacion: "pests",
  jardin: "garden", jardineria: "garden", poda_arboles: "garden", paisajismo: "garden",
  riego_automatizado: "irrigation",
  limpieza_piscinas: "pool",
  // Construcción e ingeniería
  ingenieria_civil: "engineering", ingenieria_electrica: "engineering", ingenieria_mecanica: "engineering",
  arquitectura: "engineering", topografia: "engineering", automatizacion_industrial: "engineering",
  sistemas_contra_incendio: "fire_safety",
  // Limpieza
  limpieza: "cleaning", limpieza_oficinas: "cleaning", limpieza_post_construccion: "cleaning", desinfeccion: "cleaning",
  lavado_alfombras: "fabric_cleaning", lavado_muebles: "fabric_cleaning",
  // Salud y bienestar
  medicina_domicilio: "health", medico_especialista: "health", cardiologia: "health", pediatria: "health",
  optometria: "health", fisioterapia: "health", terapia_lenguaje: "health", terapia_ocupacional: "health",
  podologia: "health", acupuntura: "health", nutricion: "health", laboratorio_clinico: "health",
  odontologia: "dental", ortodoncia: "dental",
  psicologia: "therapy", psiquiatria: "therapy",
  enfermeria: "care", cuidado_adultos: "care", cuidado_discapacidad: "care",
  cuidado_infantil: "childcare",
  ambulancias_privadas: "ambulance",
  entrenamiento_personal: "fitness", entrenamiento_deportivo: "fitness",
  masajes: "wellness", spa: "wellness",
  // Belleza y cuidado personal
  peluqueria: "beauty", maquillaje: "beauty", unhas: "beauty", pestanas: "beauty", depilacion: "beauty",
  estetica_facial: "beauty", bronceado: "beauty",
  costura_y_arreglos_de_ropa: "tailoring",
  zapateria: "item_repair", relojeria: "item_repair", joyeria: "item_repair",
  // Transporte y vehículos
  mudanzas: "moving", fletes: "moving",
  mensajeria: "courier",
  transporte_privado: "transport",
  grua: "tow",
  mecanica: "mechanic", electricidad_automotriz: "mechanic", hojalateria: "mechanic",
  cambio_llantas: "tires",
  detailing: "car_care", polarizado: "car_care",
  mecanica_bicicletas: "bike",
  // Tecnología
  tecnologia: "tech", reparacion_computadoras: "tech", soporte_tecnico: "tech", reparacion_celulares: "tech",
  reparacion_impresoras: "tech", redes_internet: "network",
  desarrollo_web: "software", diseno_apps: "software",
  ciberseguridad: "it_services", consultoria_ti: "it_services",
  impresion_3d: "print3d",
  venta_sistemas_de_sonido: "audio_install",
  mantenimiento_equipo_medico: "equipment_service",
  // Seguridad
  camaras_seguridad: "security_systems", cctv: "security_systems", alarmas: "security_systems",
  monitoreo_alarmas: "security_systems", cercas_electricas: "security_systems", control_acceso: "security_systems",
  domotica: "security_systems",
  guardas_seguridad: "guards",
  // Profesionales
  contabilidad: "accounting", auditoria: "accounting", asesoria_tributaria: "accounting", asesoria_financiera: "accounting",
  legal: "legal", notaria: "legal",
  bienes_raices: "real_estate", avaluos: "real_estate",
  corredor_seguros: "insurance",
  traduccion: "translation",
  consultoria: "business_services", recursos_humanos: "business_services", gestoria_tramites: "business_services",
  consultoria_ambiental: "business_services", investigacion_privada: "business_services",
  // Eventos, comida por encargo y creatividad
  organizacion_eventos: "events", decoracion: "events", alquiler_mobiliario: "events", dj_sonido: "events",
  maestro_ceremonias: "events", animacion_infantil: "events", bartending: "events",
  catering: "food_events", chef: "food_events",
  fotografia: "photo_video", fotografia_eventos: "photo_video", videografia: "photo_video",
  produccion_video: "photo_video", audio_video: "photo_video",
  floristeria: "custom_order", panaderias: "custom_order",
  diseno_grafico: "design", diseno: "design", publicidad: "design",
  marketing_digital: "marketing", redaccion_contenido: "marketing",
  // Educación
  tutorias: "tutoring", matematicas: "tutoring", preparacion_universitaria: "tutoring",
  idiomas: "language", clases_frances: "language", clases_portugues: "language", clases_mandarin: "language", clases_japones: "language",
  musica: "lessons", clases_baile: "lessons", clases_cocina: "lessons",
  clases_manejo: "driving",
  coaching: "coaching", capacitacion_empresarial: "coaching",
  // Turismo y mascotas
  agencia_viajes: "travel", operador_turistico: "travel", guia_turistico: "travel",
  peluqueria_canina: "grooming",
  cuido_mascotas: "pet_care",
  transporte_mascotas: "pet_transport",
};

/**
 * Preguntas donde se pueden marcar varias (dueño, 2026-12-23): lo que se necesita suele ser más de una cosa (una fuga y cambiar
 * la grifería, perro y gato, cámaras y alarma). Tamaños, fechas, presupuestos, lugares y quién pone los materiales siguen siendo
 * una sola respuesta: dos a la vez no le dicen nada a quien cotiza.
 */
const MULTI: Record<string, readonly string[]> = {
  plumbing: ["issue", "area"], electrical: ["issue"], generator: ["issue"], ac: ["issue"], gas: ["issue"],
  security_systems: ["system", "work"], fire_safety: ["issue"],
  carpentry: ["issue"], upholstery: ["item", "work"], building: ["type", "area"], flooring: ["type"], metalwork: ["item", "work"],
  windows_doors: ["item", "material"], curtains: ["item"], roof: ["issue"], engineering: ["service"],
  cleaning: ["type"], fabric_cleaning: ["item"], pool: ["issue"], pests: ["pest"], garden: ["issue"], irrigation: ["issue"], locksmith: ["issue"],
  appliances: ["appliance", "issue"], tailoring: ["issue"], item_repair: ["issue"], print3d: ["issue"],
  moving: ["help"], courier: ["item"],
  mechanic: ["issue"], tires: ["issue"], car_care: ["issue"], bike: ["issue"],
  tech: ["device", "issue"], network: ["issue"], software: ["issue"], it_services: ["issue"], audio_install: ["issue"], equipment_service: ["issue", "equipment"],
  health: ["reason"], dental: ["reason"], care: ["schedule"], childcare: ["schedule", "age"], fitness: ["goal", "mode"], wellness: ["issue"],
  grooming: ["issue", "pet"], pet_care: ["issue", "pet"], pet_transport: ["pet"],
  food_events: ["service"], photo_video: ["issue"], design: ["issue"], marketing: ["issue"],
  tutoring: ["subject"], language: ["goal"], driving: ["goal"], coaching: ["issue"],
  accounting: ["issue"], legal: ["issue"], real_estate: ["issue", "property"], insurance: ["issue"], translation: ["issue", "language"],
  generic: ["type"],
};
const ALONE = ["unknown", "any", "several"];
/** Solo en esa pregunta: "Solo el transporte" no va con "Carga y descarga"; "24 horas" ya incluye los turnos. */
const ALONE_IN: Record<string, readonly string[]> = { "moving.help": ["transport"], "care.schedule": ["live_in"] };
for (const [setId, ids] of Object.entries(MULTI)) {
  const set = SETS[setId];
  set.questions = set.questions.map((question) => ids.includes(question.id)
    ? { ...question, multi: true, alone: [...ALONE, ...(ALONE_IN[`${setId}.${question.id}`] ?? [])] }
    : question);
}

/** Las opciones marcadas de una pregunta, en el orden en que se muestran. */
export function pickedOptions(question: GuidedQuestion, value: unknown): GuidedOption[] {
  if (typeof value !== "string") return [];
  const ids = question.multi ? value.split(",") : [value];
  return question.options.filter((option) => ids.includes(option.id));
}

/** La respuesta que queda al tocar una opción: la cambia, o la marca y desmarca donde se pueden varias. */
export function toggleOption(question: GuidedQuestion, value: string | undefined, id: string): string {
  if (!question.multi) return id;
  const before = pickedOptions(question, value).map((option) => option.id);
  if (before.includes(id)) return before.filter((other) => other !== id).join(",");
  if (question.alone?.includes(id)) return id;
  const next = [...before.filter((other) => !question.alone?.includes(other)), id];
  return pickedOptions(question, next.join(",")).map((option) => option.id).join(",");
}

/** El id del conjunto de un servicio: el id tal cual o, si es un duplicado del catálogo ("fontaneria"), el del id vivo. */
function setIdFor(categoryId: string | null | undefined): string | undefined {
  const id = String(categoryId ?? "").trim().toLowerCase();
  if (!id) return undefined;
  return SET_BY_CATEGORY[id] ?? SET_BY_CATEGORY[canonicalServiceId(id)];
}

/** El conjunto de preguntas de un servicio; sin uno propio, el genérico. */
export function guidedSetFor(categoryId: string | null | undefined): GuidedSet {
  return SETS[setIdFor(categoryId) ?? "generic"] ?? SETS.generic;
}

export function hasSpecificSet(categoryId: string | null | undefined): boolean {
  return Boolean(setIdFor(categoryId));
}

/** Solo las respuestas válidas para ese servicio: pregunta conocida, opción conocida. Lo demás se descarta. */
export function cleanGuidedAnswers(categoryId: string | null | undefined, raw: unknown): GuidedAnswers {
  const set = guidedSetFor(categoryId);
  const out: GuidedAnswers = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const question of set.questions) {
    let picked = pickedOptions(question, (raw as Record<string, unknown>)[question.id]);
    if (picked.length > 1) {
      const alone = picked.find((option) => question.alone?.includes(option.id));
      if (alone) picked = [alone];
    }
    if (picked.length > 0) out[question.id] = picked.map((option) => option.id).join(",");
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
    const picked = pickedOptions(question, clean[question.id]);
    // Con punto y coma: varias opciones ya llevan comas dentro.
    return picked.length ? [{ id: question.id, label: question.label[locale], value: picked.map((option) => option[locale]).join("; ") }] : [];
  });
}

/** Título corto a partir de la primera respuesta: "Plomería: una fuga o goteo" ("… y 2 más" si marcó varias). */
export function titleFromAnswers(serviceLabel: string, categoryId: string | null | undefined, answers: GuidedAnswers): string {
  const question = guidedSetFor(categoryId).questions.find((item) => cleanGuidedAnswers(categoryId, answers)[item.id]);
  const picked = question ? pickedOptions(question, cleanGuidedAnswers(categoryId, answers)[question.id]) : [];
  const first = picked.find((option) => !/^(otro|otra|other)$/i.test(option.es));
  if (!first) return serviceLabel;
  const rest = picked.length > 1 ? ` y ${picked.length - 1} más` : "";
  return `${serviceLabel}: ${first.es.charAt(0).toLowerCase()}${first.es.slice(1)}${rest}`;
}

/** El mismo tope que /api/contact/whatsapp-link. */
const WHATSAPP_MAX = 1000;

/**
 * El texto que se prellena en WhatsApp cuando el profesional no usa el chat del app. Corto, de usted, sin datos que la
 * persona no escribió para este mensaje (nunca la cédula). WhatsApp lo muestra para que la persona lo envíe ella misma.
 * Cada respuesta sale como "- ¿Pregunta? Respuesta". Si no cabe en 1000 caracteres, se acorta el texto libre, nunca
 * una respuesta.
 */
export function quoteWhatsAppText(input: {
  recipientName?: string | null;
  serviceLabel: string;
  categoryId: string | null | undefined;
  answers: GuidedAnswers;
  zone?: string | null;
  extra?: string | null;
  /** Longest free text; the one-sentence request passes its own (PEDIDO_MAX) so nothing written is cut. */
  max?: number;
  locale?: Locale;
  /** Primera línea propia (la ficha de un negocio saluda con su nombre). */
  intro?: string | null;
}): string {
  const locale = input.locale ?? "es";
  const name = (input.recipientName ?? "").trim();
  const lines = describeGuidedAnswers(input.categoryId, input.answers, locale).map((row) => `- ${row.label} ${row.value}`);
  const t = {
    en: {
      intro: `Hello${name ? ` ${name}` : ""}, I found you on ContrataCR and would like a quote for ${input.serviceLabel}.`,
      zone: "- Area: ",
      extra: "- Anything else: ",
      close: "Could you tell me an approximate price and when you could start?",
    },
    es: {
      intro: `Hola${name ? ` ${name}` : ""}, le escribo desde ContrataCR para pedirle una cotización de ${input.serviceLabel}.`,
      zone: "- Zona: ",
      extra: "- Algo más: ",
      close: "¿Me puede indicar un precio aproximado y cuándo podría empezar?",
    },
  }[locale];
  const head = [input.intro || t.intro, ...lines, ...(input.zone ? [`${t.zone}${input.zone}`] : [])];
  const fixedLength = [...head, t.close].join("\n").length;
  const room = WHATSAPP_MAX - fixedLength - t.extra.length - 1;
  const full = (input.extra ?? "").replace(/\s+/g, " ").trim();
  const limit = Math.min(input.max ?? 240, room);
  let extra = full.length <= limit ? full : `${full.slice(0, Math.max(0, limit - 1)).replace(/\s+\S*$/, "").trim()}…`;
  if (extra === "…") extra = "";
  return [...head, ...(extra ? [`${t.extra}${extra}`] : []), t.close].join("\n").slice(0, WHATSAPP_MAX);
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

/** "₡25.000", "₡25.000 a ₡40.000" o "Necesita visitar para cotizar". */
export function proposalPriceLabel(p: { price?: number | null; price_max?: number | null; needs_visit?: boolean | null }, locale: Locale = "es"): string {
  if (p.needs_visit) return { es: "Necesita visitar para cotizar", en: "Needs a visit to quote" }[locale];
  const fmt = (n: number) => formatColones(n, locale);
  if (typeof p.price !== "number") return "";
  if (typeof p.price_max === "number" && p.price_max > p.price) return `${fmt(p.price)} ${{ es: "a", en: "to" }[locale]} ${fmt(p.price_max)}`;
  return fmt(p.price);
}
