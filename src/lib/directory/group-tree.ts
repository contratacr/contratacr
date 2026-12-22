import { subcategoryByKey, subcategoryHref } from "./place-subcategories";
import { isBusinessServiceId } from "./service-business-sections";

/**
 * THE GROUP TREE (taxonomy study 2026-12-09, rollout step 2; owner «sí a todo»). ONE tree of Group > Category for every
 * directory-on surface: /servicios, «Más categorías», the home tabs, the /buscar?grupo= expansion and the group label of
 * the search suggestions. It replaces the four maps that contradicted each other (DIRECTORY_GROUPS, PLACE_MENU_GROUPS,
 * the curated list of more-categories.tsx and the directory-on moves of /servicios).
 *
 * Production (directory off) keeps its catalogue grouping (CATEGORY_SEGMENTS in lib/data/categories.ts): nothing here is
 * read while the directory is off.
 *
 * Rules:
 * - Every LIVE service id of the catalogue (code + the admin categories of the database), every place section and every
 *   place subcategory (place-subcategories.ts) lands EXACTLY ONCE; duplicate ids resolve to their live id
 *   (DUPLICATE_SERVICE_IDS) (tests/e2e/group-tree-unit.spec.ts).
 * - Group and category ids/URLs are the existing ones: a category opens a section (/restaurantes), a subcategory filter
 *   (/cafes?kind=bar,pub), a view ("/salud?kind=optician") or its first service (/servicios/plomeria). No id is renamed.
 * - Owner 2026-12-21: a BUSINESS type is one first-level category (firstLevelPlaces), a SERVICE lives in a division
 *   (serviceDivisions). A category may hold both a section and services: the section is listed as a business and each
 *   service in its division, neither hides the other. The group names are the names of the service divisions. Every menu
 *   reads those two functions; docs/categorias.md is generated from them (scripts/directory/categorias-doc.mjs).
 * - The order of the groups is the order shown (deterministic, never the database sort_order): service trades first, as
 *   production, then the groups that are mostly places (owner 2026-12-02 «Servicios first»).
 * - Owner decisions 2026-12-09: food (comer) is its own group with restaurants, cafés, bars, bakeries,
 *   supermarkets, markets and pulperías; Masajes lives in Belleza; Ópticas are shown under Compras even while Salud is
 *   off; Agro is a group fed by the admin categories of the database (hidden when none is visible); nightclubs stay out.
 * - Icons: a category that is a section, subcategory or view uses that place visual (lib/visuals/section-visuals.ts); a
 *   service-only category has its own lucide icon name (`icon`, resolved in lib/visuals/category-tree-icons.ts). The
 *   services of a category show the category's icon. Plain strings only: this module carries no React or lucide code.
 */
export type Bilingual = { es: string; en: string };
export type TreeCategory = {
  /** Unique across the tree. */
  key: string;
  es: string;
  en: string;
  /** lucide icon name (kebab case) of a service-only category; place categories use their place visual instead. */
  icon?: string;
  /** Place section the category holds (each section in exactly one category). */
  section?: string;
  /** The filtered place view the category opens: a place-subcategory key ("cafes:bares") or a TREE_VIEWS key. */
  link?: string;
  /** Place subcategories listed inside the category (rows after the section). */
  subcategories?: readonly string[];
  /** Service ids of the catalogue (fixed and admin-approved). The first visible one is the category URL when it has no place. */
  services?: readonly string[];
};
export type TreeGroup = { id: string; es: string; en: string; categories: readonly TreeCategory[] };

/** Filtered views that are not place subcategories. Ópticas (owner 2026-12-09): opticians are shops, reachable while the
 * Salud section is off — the only health kind served then (feature-flags.ts healthKindPublic). */
export const TREE_VIEWS: Readonly<Record<string, Bilingual & { section: string; kinds: readonly string[] }>> = {
  "salud:opticas": { section: "salud", kinds: ["optician"], es: "Ópticas", en: "Opticians" },
};

const c = (key: string, es: string, en: string, rest: Omit<TreeCategory, "key" | "es" | "en">): TreeCategory => ({ key, es, en, ...rest });

export const GROUP_TREE: readonly TreeGroup[] = [
  { id: "hogar", es: "Hogar y jardín", en: "Home and garden", categories: [
    c("plomeria", "Plomería, gas y agua", "Plumbing, gas and water", { icon: "shower-head", services: ["plomeria", "calentadores", "bombas_agua", "servicio_gas", "instalacion_y_certificacion_de_red_de_gl", "drenajes_y_alcantarillados", "captacion_y_reuso_de_agua_de_lluvia"] }),
    c("electricidad", "Electricidad y energía", "Electrical and energy", { icon: "zap", services: ["electricidad", "energia_solar_instalaciones", "reparacion_de_plantas_electricas", "electromecanica"] }),
    c("aire", "Aire acondicionado y refrigeración", "Air conditioning and refrigeration", { icon: "snowflake", services: ["aire_acondicionado", "refrigeracion"] }),
    c("electrodomesticos", "Electrodomésticos", "Appliance repair", { icon: "plug-zap", services: ["reparacion_electrodomesticos"] }),
    c("cerrajeria", "Cerrajería", "Locksmiths", { icon: "key-round", services: ["cerrajeria"] }),
    c("acabados", "Pintura, pisos y acabados", "Painting, floors and finishes", { icon: "paint-roller", services: ["pintura", "pisos", "gypsum", "impermeabilizacion", "muralismo"] }),
    c("techos", "Techos y canoas", "Roofs and gutters", { icon: "house", services: ["techos", "instalacion_de_canoas"] }),
    c("puertas", "Puertas, ventanas y metal", "Doors, windows and metalwork", { icon: "door-open", services: ["ventanas_puertas", "vidrieria", "herreria", "soldadura", "portones_electricos", "cortinas_y_persianas"] }),
    c("carpinteria", "Carpintería y muebles a la medida", "Carpentry and custom furniture", { icon: "axe", services: ["carpinteria", "ebanisteria", "closets", "tapiceria", "instalaciones_y_armado_de_muebles"] }),
    c("muebles", "Muebles y camas", "Furniture and beds", { icon: "sofa", services: ["muebles", "muebles_de_oficina", "camas", "colchones_y_descanso"] }),
    c("jardin", "Jardín y exterior", "Garden and outdoors", { icon: "leaf", services: ["jardineria", "poda_arboles", "paisajismo", "cesped_sintetico", "riego_automatizado", "pergolas", "limpieza_piscinas"] }),
    c("plagas", "Fumigación y control de plagas", "Pest control", { icon: "bug", services: ["fumigacion"] }),
  ] },
  { id: "construccion_ingenieria", es: "Construcción e ingeniería", en: "Construction and engineering", categories: [
    c("construccion", "Construcción y remodelación", "Construction and remodeling", { icon: "hard-hat", services: ["construccion", "maestro_obras", "remodelacion", "microcemento", "pulido_de_concreto", "instalacion_de_adoquin_y_colocacion_de_a", "pavimentacion_asfaltica", "construccion_de_gaviones", "alquiler_de_maquinaria_y_equipo"] }),
    c("ingenieria", "Arquitectura e ingeniería", "Architecture and engineering", { icon: "ruler", services: ["arquitectura", "ingenieria_civil", "ingenieria_electrica", "electricidad_industrial", "ingenieria_mecanica", "ingenieria_industrial", "automatizacion_industrial", "manufactura", "topografia", "inspeccion_de_propiedades"] }),
    c("sistemas-especiales", "Sistemas especiales", "Special systems", { icon: "flame-kindling", services: ["sistemas_contra_incendio", "mantenimiento_de_extintores", "ascensores_y_escaleras_electricas"] }),
  ] },
  { id: "limpieza", es: "Limpieza", en: "Cleaning", categories: [
    c("limpieza-casas", "Limpieza de casas y oficinas", "Home and office cleaning", { icon: "brush-cleaning", services: ["limpieza", "limpieza_oficinas", "limpieza_post_construccion", "hidro_lavado_de_paredes_y_techos", "desinfeccion", "productos_de_limpieza"] }),
    c("alfombras", "Alfombras y muebles", "Carpets and upholstery", { icon: "layers", services: ["lavado_alfombras", "lavado_muebles"] }),
    c("lavanderias", "Lavanderías", "Laundries", { icon: "washing-machine", services: ["lavanderia"] }),
    c("septicos", "Tanques sépticos y chatarra", "Septic tanks and scrap", { icon: "trash-2", services: ["limpieza_de_tanques_septicos", "recoleccion_de_chatarra"] }),
  ] },
  { id: "salud", es: "Salud y bienestar", en: "Health and wellness", categories: [
    c("clinicas", "Clínicas y consultorios", "Clinics and practices", { section: "salud" }),
    c("medicos", "Médicos y especialistas", "Doctors and specialists", { icon: "stethoscope", services: ["medicina_domicilio", "medico_especialista", "pediatria", "cardiologia", "dermatologia", "ginecologia", "urologia", "neurologia", "neumologia", "ortopedia", "psiquiatria", "cirugia_general", "cirugia_bariatrica", "cirugia_plastica", "medicina_estetetica"] }),
    c("odontologia", "Odontología", "Dentistry", { icon: "smile", services: ["odontologia", "ortodoncia"] }),
    c("salud-mental", "Salud mental", "Mental health", { icon: "brain", services: ["psicologia", "neuropsicologa"] }),
    c("terapias", "Terapias y rehabilitación", "Therapy and rehabilitation", { icon: "activity", services: ["fisioterapia", "terapia_lenguaje", "terapia_ocupacional", "audiologia", "podologia", "osteopatia", "acupuntura"] }),
    c("nutricion", "Nutrición", "Nutrition", { icon: "apple", services: ["nutricion", "nutricion_pediatrica", "consultoria_en_lactancia_materna"] }),
    c("vision", "Optometría", "Optometry", { icon: "eye", services: ["optometria"] }),
    c("laboratorios", "Laboratorios", "Laboratories", { icon: "flask-conical", services: ["laboratorio_clinico"] }),
    c("enfermeria", "Enfermería y ambulancias", "Nursing and ambulances", { icon: "ambulance", services: ["enfermeria", "ambulancias_privadas"] }),
    c("farmacias", "Farmacias", "Pharmacies", { section: "farmacias", services: ["farmacias", "venta_equipo_medico_dental", "mantenimiento_equipo_medico"] }),
    c("gimnasios", "Gimnasios", "Gyms", { section: "gimnasios", services: ["gimnasio", "yoga", "entrenamiento_personal", "entrenamiento_deportivo"] }),
  ] },
  { id: "belleza", es: "Belleza", en: "Beauty", categories: [
    c("peluquerias", "Salones de belleza y barberías", "Beauty salons and barbers", { section: "belleza", services: ["peluqueria"] }),
    c("unas", "Uñas", "Nails", { icon: "hand", services: ["unhas"] }),
    c("estetica", "Estética y cuidado facial", "Aesthetics and skin care", { icon: "smile-plus", services: ["belleza", "estetica_facial", "maquillaje", "pestanas", "depilacion", "bronceado", "cosmeticos"] }),
    // Owner 2026-12-09: massage lives here (spa), the therapeutic side is Fisioterapia.
    c("spa-masajes", "Spa y masajes", "Spa and massage", { icon: "flower-2", services: ["spa", "masajes"] }),
  ] },
  { id: "moda_y_cuidado_personal", es: "Arreglos de ropa, calzado y joyas", en: "Clothing, shoe and jewelry repair", categories: [
    c("arreglos", "Arreglos y reparaciones", "Alterations and repairs", { icon: "spool", services: ["costura_y_arreglos_de_ropa", "zapateria", "relojeria", "joyeria"] }),
  ] },
  { id: "automotriz", es: "Vehículos y transporte", en: "Vehicles and transport", categories: [
    c("talleres", "Talleres mecánicos", "Auto repair", { section: "talleres", services: ["mecanica", "mecanica_de_motos", "hojalateria", "electricidad_automotriz", "aire_acondicionado_automotriz", "transmisiones_automaticas", "tapiceria_automotriz", "polarizado", "alarmas_para_vehiculos"] }),
    c("llantas", "Llantas y repuestos", "Tires and parts", { icon: "cog", services: ["cambio_llantas", "venta_repuestos_automotris"] }),
    c("lavacar", "Lavacar", "Car washes", { section: "lavacar", services: ["lavado_vehiculos", "detailing"] }),
    c("gasolineras", "Gasolineras", "Fuel stations", { section: "gasolineras", services: ["gasolineras"] }),
    c("parqueos", "Parqueos", "Parking", { section: "parqueos" }),
    c("grua", "Grúas y asistencia", "Towing and roadside help", { icon: "triangle-alert", services: ["grua"] }),
    c("bicicletas", "Bicicletas", "Bicycles", { icon: "bike", services: ["mecanica_bicicletas", "accesorios_para_bicicletas"] }),
    c("mudanzas", "Mudanzas y fletes", "Moving and freight", { icon: "package", services: ["mudanzas", "fletes", "mensajeria", "logistica_y_distribucion"] }),
    c("transporte", "Transporte y terminales", "Transport and terminals", { section: "transporte", services: ["transporte_privado", "alquiler_vehiculos"] }),
  ] },
  { id: "tecnologia", es: "Tecnología", en: "Technology", categories: [
    c("reparacion-equipos", "Reparación de equipos", "Device repair", { icon: "monitor-cog", services: ["reparacion_computadoras", "reparacion_celulares", "reparacion_impresoras", "reparacion_de_televisores"] }),
    c("soporte", "Soporte, redes y TI", "IT support and networks", { icon: "network", services: ["tecnologia", "soporte_tecnico", "redes_internet", "consultoria_ti", "ciberseguridad", "suscripciones_y_licencias"] }),
    c("software", "Desarrollo de software", "Software development", { icon: "code", services: ["desarrollo_web", "diseno_apps"] }),
    c("audio-domotica", "Audio, video y casa inteligente", "Audio, video and smart home", { icon: "speaker", services: ["domotica", "venta_sistemas_de_sonido", "radios_de_comunicacion", "impresion_3d"] }),
  ] },
  { id: "seguridad", es: "Seguridad", en: "Security", categories: [
    c("camaras", "Cámaras y alarmas", "Cameras and alarms", { icon: "cctv", services: ["camaras_seguridad", "alarmas", "monitoreo_alarmas"] }),
    c("cercas", "Cercas y control de acceso", "Fences and access control", { icon: "fence", services: ["cercas_electricas", "control_acceso"] }),
    c("vigilancia", "Vigilancia e investigación", "Guards and investigation", { icon: "shield", services: ["guardas_seguridad", "investigacion_privada", "servicio_de_rastreo_por_gps"] }),
  ] },
  { id: "cuidado", es: "Cuidado de personas", en: "Care services", categories: [
    c("cuidado-casa", "Cuidado en casa", "In-home care", { icon: "heart-handshake", services: ["cuidado_adultos", "cuidado_discapacidad", "cuidado_infantil"] }),
  ] },
  // "Empresas" would clash with «Negocios» while the directory is on (owner 2026-11-26).
  { id: "profesional", es: "Servicios para negocios", en: "Business services", categories: [
    c("legal", "Legal y notarial", "Legal and notary", { icon: "scale", services: ["legal", "notaria"] }),
    c("contabilidad", "Contabilidad e impuestos", "Accounting and taxes", { icon: "calculator", services: ["contabilidad", "asesoria_tributaria", "auditoria"] }),
    c("consultoria", "Consultoría y gestión", "Consulting and management", { icon: "briefcase", services: ["consultoria", "gestion_de_proyectos", "consultoria_ambiental", "consultoria_alimentaria"] }),
    c("recursos-humanos", "Recursos humanos y empleo", "Human resources and hiring", { icon: "users", services: ["recursos_humanos", "elaboracion_de_curriculum", "capacitacion_empresarial"] }),
    c("apoyo", "Apoyo administrativo y ventas", "Office support and sales", { icon: "headset", services: ["asistente_administrativo", "vendedor", "call_center"] }),
    c("traduccion", "Traducción", "Translation", { icon: "book-a", services: ["traduccion"] }),
    c("bienes-raices", "Bienes raíces", "Real estate", { icon: "house-plus", services: ["bienes_raices", "avaluos"] }),
  ] },
  { id: "dinero", es: "Finanzas y seguros", en: "Finance and insurance", categories: [
    c("bancos", "Bancos y cajeros", "Banks and ATMs", { section: "bancos" }),
    c("empeno", "Casas de empeño", "Pawn shops", { icon: "hand-coins", services: ["casa_de_empenos"] }),
    c("seguros", "Seguros y asesoría financiera", "Insurance and financial advice", { icon: "shield-check", services: ["corredor_seguros", "asesoria_financiera"] }),
  ] },
  { id: "creatividad", es: "Marketing, diseño y medios", en: "Marketing, design and media", categories: [
    c("marketing", "Marketing y publicidad", "Marketing and advertising", { icon: "megaphone", services: ["marketing_digital", "publicidad", "rotulacion", "imprenta", "redaccion_contenido"] }),
    c("diseno", "Diseño", "Design", { icon: "pen-tool", services: ["diseno_grafico", "diseno", "sublimaciones"] }),
    c("foto-video", "Fotografía y video", "Photo and video", { icon: "camera", services: ["fotografia", "produccion_video", "fotografia_y_video_con_drones", "audio_video"] }),
    c("artesania", "Artesanía y restauración", "Crafts and restoration", { icon: "brush", services: ["restauracion_de_piezas_decorativas", "velas"] }),
  ] },
  { id: "eventos", es: "Eventos", en: "Events", categories: [
    c("organizacion", "Organización y decoración", "Planning and decoration", { icon: "party-popper", services: ["organizacion_eventos", "decoracion", "floristeria", "alquiler_mobiliario", "invitaciones_digitales"] }),
    c("musica-animacion", "Música y animación", "Music and entertainment", { icon: "disc-3", services: ["dj_sonido", "cimarrona", "animacion_infantil", "animacion_de_eventos", "maestro_ceremonias"] }),
    c("foto-eventos", "Fotografía y video de eventos", "Event photo and video", { icon: "aperture", services: ["fotografia_eventos", "videografia"] }),
  ] },
  { id: "educacion", es: "Educación y clases", en: "Education and classes", categories: [
    c("centros-educativos", "Centros educativos", "Schools and universities", { section: "educacion" }),
    c("idiomas", "Idiomas", "Languages", { icon: "languages", services: ["idiomas", "clases_frances", "clases_portugues", "clases_mandarin", "clases_japones"] }),
    c("tutorias", "Tutorías y exámenes", "Tutoring and exams", { icon: "notebook-pen", services: ["tutorias", "matematicas", "preparacion_universitaria"] }),
    c("musica-baile", "Música y baile", "Music and dance", { icon: "music", services: ["musica", "clases_baile"] }),
    c("manejo", "Manejo", "Driving lessons", { icon: "traffic-cone", services: ["clases_manejo"] }),
    c("cocina-oficios", "Cocina, oficios y coaching", "Cooking, trades and coaching", { icon: "cooking-pot", services: ["clases_cocina", "capacitacion_en_manipulacion_de_alimento", "clases_de_doblaje", "coaching"] }),
  ] },
  { id: "turismo", es: "Turismo y viajes", en: "Tourism and travel", categories: [
    c("hospedaje", "Hospedaje", "Lodging", { section: "hospedaje", services: ["hotel", "cabina", "hostel", "airbnb", "alquiler_vacacional"] }),
    c("atracciones", "Atracciones", "Attractions", { section: "atracciones" }),
    c("tours", "Tours y museos", "Tours and museums", { section: "tours", services: ["operador_turistico", "agencia_viajes", "guia_turistico"] }),
  ] },
  { id: "mascotas", es: "Mascotas", en: "Pets", categories: [
    c("veterinarias", "Veterinarias y tiendas de mascotas", "Vets and pet shops", { section: "veterinarias", services: ["veterinaria", "tiendas_mascotas"] }),
    c("cuido-mascotas", "Cuido y estética", "Pet care and grooming", { icon: "dog", services: ["peluqueria_canina", "cuido_mascotas", "entrenamiento_canino", "transporte_mascotas"] }),
  ] },
  // Agro: only admin categories of the database (10 visible on 2026-12-09). Hidden by every consumer when none is visible.
  { id: "agricultura", es: "Agro", en: "Agriculture", categories: [
    c("productos-campo", "Productos del campo", "Farm products", { icon: "wheat", services: ["productos_agricolas", "cafe_gourmet", "cacao", "miel", "huevos"] }),
    c("insumos", "Insumos y maquinaria", "Supplies and machinery", { icon: "tractor", services: ["fertilizantes", "semillas", "maquinaria_agricola"] }),
    c("viveros", "Viveros y huertas", "Nurseries and gardens", { icon: "sprout", services: ["viveros", "asesoria_en_huertas"] }),
  ] },
  // Owner 2026-12-09: Comida y bebida is its own group again (reverses 2026-11-22), with the food shops.
  { id: "comer", es: "Comida y catering", en: "Food and catering", categories: [
    c("restaurantes", "Restaurantes", "Restaurants", { section: "restaurantes",
      subcategories: ["restaurantes:sodas", "restaurantes:pizza", "restaurantes:pollo", "restaurantes:hamburguesas", "restaurantes:mariscos", "restaurantes:mexicana", "restaurantes:china", "restaurantes:italiana", "restaurantes:japonesa", "restaurantes:carnes", "restaurantes:sandwiches", "restaurantes:asiatica"],
      services: ["restaurantes_comida", "mariscos", "pizzeria", "comida_rapida", "comida_asiatica"] }),
    c("cafeterias", "Cafeterías", "Coffee shops", { section: "cafes", link: "cafes:cafeterias", services: ["cafeterias"] }),
    c("panaderias", "Panaderías y postres", "Bakeries and desserts", { link: "cafes:postres", services: ["panaderia"] }),
    c("bares", "Bares", "Bars", { link: "cafes:bares" }),
    c("supermercados", "Supermercados", "Supermarkets", { section: "supermercados", services: ["supermercados_minisuper"] }),
    c("pulperias", "Pulperías y minisúper", "Corner stores", { section: "pulperias" }),
    c("mercados", "Mercados y carnicerías", "Markets and butchers", { section: "mercados-y-carnicerias", services: ["carnicerias_verdulerias"] }),
    c("comida-eventos", "Catering y chefs", "Catering and chefs", { icon: "utensils-crossed", services: ["catering", "chef", "bartending"] }),
    c("comida-encargo", "Comida por encargo", "Food to order", { icon: "cake", services: ["panaderias", "preparacion_de_comidas"] }),
  ] },
  { id: "comercios", es: "Compras", en: "Shopping", categories: [
    c("tiendas", "Tiendas", "Stores", { section: "tiendas" }),
    c("tiendas-moda", "Moda", "Fashion", { link: "tiendas:moda" }),
    c("tiendas-tecnologia", "Tecnología y celulares", "Technology and phones", { link: "tiendas:tecnologia" }),
    c("tiendas-hogar", "Hogar y decoración", "Home and decor", { link: "tiendas:hogar" }),
    c("tiendas-deportes", "Deportes y bicicletas", "Sports and bicycles", { link: "tiendas:deportes" }),
    c("tiendas-libros", "Libros y papelería", "Books and stationery", { link: "tiendas:libros", services: ["papelerias_librerias"] }),
    c("tiendas-regalos", "Regalos, juguetes y fiestas", "Gifts, toys and parties", { link: "tiendas:regalos" }),
    c("floristerias", "Tiendas de flores", "Flower shops", { link: "tiendas:floristerias" }),
    c("tiendas-departamentos", "Tiendas por departamentos y bazares", "Department and variety stores", { link: "tiendas:departamentos" }),
    c("ferreterias", "Ferreterías", "Hardware stores", { section: "ferreterias", services: ["ferreterias"] }),
    c("centros-comerciales", "Centros comerciales", "Shopping centers", { section: "centros-comerciales" }),
    c("opticas", "Ópticas", "Opticians", { link: "salud:opticas", services: ["optica_lentes"] }),
  ] },
  { id: "servicios-publicos", es: "Trámites y documentos", en: "Paperwork and documents", categories: [
    c("oficinas-publicas", "Oficinas públicas", "Public offices", { section: "tramites" }),
    c("gestoria", "Gestoría de trámites", "Paperwork services", { icon: "file-check", services: ["gestoria_tramites", "tramitacion_de_pasaportes_y_visados"] }),
  ] },
];

/** Database group ids that are not tree groups (older or renamed groups) → the tree group of their services. */
const DB_GROUP_ALIASES: Readonly<Record<string, string>> = {
  bienestar: "salud", jardin: "hogar", transporte: "automotriz", restaurantes: "comer", restaurantes_comida: "comer",
  hogar_y_muebles: "hogar", agricultura_y_agroindustria: "agricultura", compras: "comercios", autos: "automotriz", viajes: "turismo",
};

/** Duplicate service ids → their live id (taxonomy study 1.5; mirrors SERVICE_ID_ALIASES of the catalogue cleanup,
 * src/lib/data/service-id-aliases.ts + migration 700). Only LIVE ids are listed in the tree; a duplicate still in the
 * catalogue resolves to its live id's group and category, never gets a row of its own, and still widens a group search. */
export const DUPLICATE_SERVICE_IDS: Readonly<Record<string, string>> = {
  cafeteria: "cafeterias", farmacia: "farmacias", gasolinera: "gasolineras", cctv: "camaras_seguridad",
  control_plagas: "fumigacion", sublimacion_y_personalizacion: "sublimaciones", sistemas_de_seguridad: "alarmas",
  sistemas_de_riego: "riego_automatizado",
  preparacion_para_examenes_de_admision: "preparacion_universitaria", quiropodia: "podologia",
};
export const isDuplicateServiceId = (id: string) => id in DUPLICATE_SERVICE_IDS;

const GROUP_BY_ID = new Map(GROUP_TREE.map((g) => [g.id, g]));
const SERVICE_PLACE = new Map<string, { group: TreeGroup; category: TreeCategory }>();
const SECTION_PLACE = new Map<string, { group: TreeGroup; category: TreeCategory }>();
for (const group of GROUP_TREE) for (const category of group.categories) {
  for (const id of category.services ?? []) if (!SERVICE_PLACE.has(id)) SERVICE_PLACE.set(id, { group, category });
  if (category.section && !SECTION_PLACE.has(category.section)) SECTION_PLACE.set(category.section, { group, category });
}
for (const [duplicate, live] of Object.entries(DUPLICATE_SERVICE_IDS)) {
  const placed = SERVICE_PLACE.get(live);
  if (placed && !SERVICE_PLACE.has(duplicate)) SERVICE_PLACE.set(duplicate, placed);
}

/** Division ids in the order shown. */
export const TREE_GROUP_IDS: readonly string[] = GROUP_TREE.map((g) => g.id);
const SERVICE_ORDER = new Map(GROUP_TREE.flatMap((g) => g.categories.flatMap((cat) => [...(cat.services ?? [])])).map((id, i) => [id, i]));
/** Position of a service in the tree (the unlisted ones last). */
export const treeServiceOrder = (id: string): number => SERVICE_ORDER.get(id) ?? SERVICE_ORDER.size;

export const treeGroup = (id: string | null | undefined): TreeGroup | null => (id ? GROUP_BY_ID.get(id) ?? null : null);
export const treeGroupLabel = (id: string, locale: string): string | null => {
  const g = treeGroup(id);
  return g ? (locale === "en" ? g.en : g.es) : null;
};
/** Group and category of a service listed in the tree, or null (an admin category approved after this list). */
export const treeServicePlace = (serviceId: string) => SERVICE_PLACE.get(serviceId) ?? null;
/** Group and category of a place section. */
export const treeSectionPlace = (section: string) => SECTION_PLACE.get(section) ?? null;

/** Tree group of a service: its place in the tree, else the group the catalogue gives it (database group id, aliased). */
export function treeGroupOfService(serviceId: string, catalogueGroupId?: string | null): string {
  const placed = SERVICE_PLACE.get(serviceId);
  if (placed) return placed.group.id;
  const id = catalogueGroupId ?? "";
  return DB_GROUP_ALIASES[id] ?? id;
}

/** The service ids of the catalogue that belong to a tree group, in tree order (then the unlisted ones, alphabetically). */
export function treeGroupServiceIds(groupId: string, catalogue: readonly { id: string; groupId?: string | null }[]): string[] {
  const all = catalogue.filter((x) => treeGroupOfService(x.id, x.groupId) === groupId).map((x) => x.id);
  // Services only: the business ids (restaurantes_comida…) are listed by their section, never among the professionals. A
  // group left with nothing else («comercios», old ?grupo= links) keeps them, or the search would lose its filter.
  const services = all.filter((id) => !isBusinessServiceId(id));
  const inGroup = new Set(services.length ? services : all);
  // A duplicate id follows its live id (it keeps the providers not yet moved by the cleanup in the group's search).
  const ordered = (treeGroup(groupId)?.categories ?? []).flatMap((cat) => (cat.services ?? []).flatMap((id) => [id, ...Object.keys(DUPLICATE_SERVICE_IDS).filter((d) => DUPLICATE_SERVICE_IDS[d] === id)]).filter((id) => inGroup.has(id)));
  const listed = new Set(ordered);
  return [...ordered, ...[...inGroup].filter((id) => !listed.has(id)).sort()];
}

/** Every place section in tree order (the order sections are listed in). */
export const TREE_SECTIONS: readonly string[] = GROUP_TREE.flatMap((g) => g.categories.flatMap((cat) => (cat.section ? [cat.section] : [])));

/** Section of a link (subcategory or view). */
export function treeLinkSection(link: string): string | null {
  return subcategoryByKey(link)?.section ?? TREE_VIEWS[link]?.section ?? null;
}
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

/** A service division as every menu lists it: its services, one row each. `label` null: a database group outside the tree
 * (the caller names it from the catalogue). */
export type ServiceDivision = { id: string; label: Bilingual | null; services: string[] };

/**
 * THE SERVICE DIVISIONS (owner 2026-12-21): every visible service of the catalogue, exactly once, in its division. The only
 * ids left out are the ones that ARE a business (LEGACY_BUSINESS_CATEGORIES: their accounts are on the section page, see
 * profile-accounts.ts) and the duplicate ids. A service is never dropped because its category also has a business section.
 */
export function serviceDivisions(catalogue: readonly { id: string; groupId?: string | null }[]): ServiceDivision[] {
  const services = catalogue.filter((x) => !isBusinessServiceId(x.id) && !isDuplicateServiceId(x.id));
  const tree = GROUP_TREE.map((g): ServiceDivision => ({ id: g.id, label: { es: g.es, en: g.en }, services: services.length ? treeGroupServiceIds(g.id, services) : [] }));
  const others = new Map<string, string[]>();
  for (const x of services) {
    const id = treeGroupOfService(x.id, x.groupId);
    if (!GROUP_BY_ID.has(id)) others.set(id, [...(others.get(id) ?? []), x.id]);
  }
  return [...tree, ...[...others].map(([id, ids]): ServiceDivision => ({ id, label: null, services: ids }))].filter((d) => d.services.length > 0);
}

/** Route of a category's businesses: its filtered view, its section, or null when that section is off. */
export function placeHref(category: TreeCategory, enabled: readonly string[], linkShown?: (link: string) => boolean): string | null {
  const { link, section } = category;
  const linkSection = link ? treeLinkSection(link) : null;
  if (link && linkSection && ((isTreeView(link) && enabled.length > 0) || enabled.includes(linkSection)) && (!linkShown || isTreeView(link) || linkShown(link))) return treeLinkHref(link);
  return section && enabled.includes(section) ? `/${section}` : null;
}

export const PLACES_GROUP_LABEL: Bilingual = { es: "Negocios y lugares", en: "Businesses and places" };

/** `visual`: id of its photo and icon (section-visuals.ts). `id`: the «lugar:» id of the Categorías rows. */
export type FirstLevelPlace = { key: string; id: string; label: Bilingual; href: string; visual: string; section: string; groupId: string };

/** FIRST LEVEL (owner 2026-12-21): every business type, one tap to its results, in tree order, outside every division. */
export function firstLevelPlaces(enabled: readonly string[], linkShown?: (link: string) => boolean): FirstLevelPlace[] {
  return GROUP_TREE.flatMap((g) => g.categories.flatMap((cat): FirstLevelPlace[] => {
    const href = placeHref(cat, enabled, linkShown);
    if (!href) return [];
    const visual = cat.link && href !== `/${cat.section}` ? cat.link : cat.section!;
    return [{ key: cat.key, id: `lugar:${visual}`, label: { es: cat.es, en: cat.en }, href, visual, section: visual.split(":")[0], groupId: g.id }];
  }));
}

/** ONE NAME PER SECTION, everywhere a person reads it (menus, home, cards, forms, suggestions): the name of its category in
 * the tree. /cafes holds three categories, so the whole section has its own name. PLACE_SECTIONS.nameEs mirrors the database. */
export const SECTION_LABELS: Readonly<Record<string, Bilingual>> = {
  ...Object.fromEntries(GROUP_TREE.flatMap((g) => g.categories.flatMap((cat) => (cat.section ? [[cat.section, { es: cat.es, en: cat.en }]] : [])))),
  cafes: { es: "Cafeterías, panaderías y bares", en: "Coffee shops, bakeries and bars" },
};
