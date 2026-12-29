/**
 * THE CATEGORY TREE (owner 2026-12-22): one tree for businesses and services, with the public category structure people know
 * from Yelp: the same 21 headings (Local Services divided in three) and, inside each one, the parent Yelp gives every category. Sources of the parents:
 * docs.developer.yelp.com/docs/resources-categories and business.yelp.com/resources/articles/yelp_category_list. Only the
 * structure is shared: names, texts, icons and design are ours. Data only; the functions are in group-tree.ts.
 *
 * - `y` is the Yelp category of the row. «~X» = Yelp has no such category: the row sits next to its closest one, X
 *   (docs/categorias.md lists every exception).
 * - A row is a SERVICE of the catalogue (`service`: professionals; its label is the catalogue's), a PLACE view (`section`
 *   with an optional `link`, `kind` or `cuisine`; businesses) or, with neither, the plain title of its `children`.
 * - `legacy`: catalogue ids that ARE that business type (LEGACY_BUSINESS_CATEGORIES): no row of their own, their accounts
 *   are listed by the place view and the service pickers offer them under this heading.
 * - The names are the ones people use in Costa Rica, not translations of Yelp (owner 2026-12-22: «Vida nocturna», «Vida
 *   activa»). `y` keeps the Yelp category.
 * - ONE ROW, ONE KIND OF BUSINESS (owner 2026-12-26: «si una persona quiere buscar solo panaderías, quiere buscar panaderías, no
 *   lo demás»). A section that holds different things (/cafes, /bancos, /pulperias) has no row: each of its types has its own,
 *   and the whole section is only the «Todos los tipos» of its filter. Two words for the same thing stay together
 *   (SAME_THING). tests/e2e/categorias-individuales-unit.spec.ts keeps both rules.
 * - A type that the data does not tell apart yet, but its name does (a barber shop filed as a hair salon), is a row by `q`:
 *   the word its businesses carry in their name.
 * - Ids and URLs never change. A kind with fewer than MIN_VALUE_PLACES places in the country is not listed (KINDS_NOT_LISTED).
 * - The headings are written here in the order of Yelp's «All Categories»; the order people SEE is HEADING_ORDER. Never payment.
 */
export type TreeRow = {
  key: string;
  y: string;
  es?: string;
  en?: string;
  service?: string;
  section?: string;
  /** A place subcategory ("cafes:bares") or view ("salud:opticas"): its URL and its name are the ones it already had. */
  link?: string;
  /** One value of attributes.kind, or several that are the same business («hardware,diy»: a hardware store). */
  kind?: string;
  cuisine?: string;
  /** Row by a word of the business's name; `one` is what its cards say. */
  q?: string;
  one?: { es: string; en: string };
  /** Services of the catalogue that join this business with another («Peluquería y barbería»): only their accounts whose name
   * or text has `q` are listed here; all of them are in the row that has the service. */
  shares?: readonly string[];
  legacy?: readonly string[];
  /** Services with the same intent as this business category (owner 2026-12-22: one row per intent, like Yelp). The row opens
   * the section's results, which list the professionals of these services and the businesses in separate blocks. */
  services?: readonly string[];
  /** Icon of a row without its own visual: a lucide name of category-tree-icons.ts or the service whose icon it shares. */
  icon?: string;
  children?: readonly TreeRow[];
};
export type TreeHeading = { id: string; y: string; es: string; en: string; children: readonly TreeRow[] };

type Extra = Pick<TreeRow, "legacy" | "services" | "shares" | "icon" | "children">;
const s = (service: string, y: string, children?: readonly TreeRow[]): TreeRow => ({ key: service, service, y, ...(children ? { children } : {}) });
/** A whole section. */
const p = (section: string, es: string, en: string, y: string, extra: Extra = {}): TreeRow => ({ key: `p-${section}`, section, es, en, y, ...extra });
/** A place subcategory or view that already had its own name and URL. */
const l = (link: string, y: string, extra: Extra = {}): TreeRow => ({ key: `p-${link}`, section: link.split(":")[0], link, y, ...extra });
const k = (section: string, kind: string, es: string, en: string, y: string, icon?: string, extra: Extra = {}): TreeRow => ({ key: `p-${section}-${kind.split(",")[0]}`, section, kind, es, en, y, ...(icon ? { icon } : {}), ...extra });
const porNombre = (section: string, q: string, es: string, en: string, one: { es: string; en: string }, y: string, extra: Extra = {}): TreeRow => ({ key: `p-${section}-q-${q}`, section, q, one, es, en, y, ...extra });
const cocina = (cuisine: string, es: string, en: string, y: string, extra: Extra = {}): TreeRow => ({ key: `p-cocina-${cuisine}`, section: "restaurantes", cuisine, es, en, y, ...extra });
/** A Yelp parent for which we have no page: a plain title over its children. */
const t = (key: string, es: string, en: string, y: string, children: readonly TreeRow[]): TreeRow => ({ key: `t-${key}`, es, en, y, children });

export const CATEGORY_TREE: readonly TreeHeading[] = [
  { id: "restaurantes", y: "Restaurants", es: "Restaurantes", en: "Restaurants", children: [
    p("restaurantes", "Restaurantes", "Restaurants", "Restaurants", { legacy: ["restaurantes_comida"] }),
    l("restaurantes:sodas", "~Latin American"),
    l("restaurantes:pizza", "Pizza", { legacy: ["pizzeria"] }),
    l("restaurantes:pollo", "Chicken Shop"),
    l("restaurantes:hamburguesas", "Burgers"),
    l("restaurantes:mariscos", "Seafood", { legacy: ["mariscos"] }),
    l("restaurantes:mexicana", "Mexican"),
    l("restaurantes:china", "Chinese"),
    l("restaurantes:italiana", "Italian"),
    l("restaurantes:sandwiches", "Sandwiches"),
    l("restaurantes:japonesa", "Japanese"),
    cocina("vegetariana", "Vegetariana", "Vegetarian", "Vegetarian", { icon: "leaf" }),
    l("restaurantes:carnes", "Steakhouses"),
    l("restaurantes:asiatica", "Asian Fusion", { legacy: ["comida_asiatica"] }),
    cocina("internacional", "Internacional", "International", "International"),
    cocina("americana", "Americana", "American", "American (Traditional)"),
    cocina("comida-rapida", "Comida rápida", "Fast food", "Fast Food", { legacy: ["comida_rapida"] }),
    cocina("caribena", "Caribeña", "Caribbean", "Caribbean"),
    cocina("india", "India", "Indian", "Indian"),
    cocina("mediterranea", "Mediterránea", "Mediterranean", "Mediterranean"),
    cocina("peruana", "Peruana", "Peruvian", "Peruvian"),
    cocina("desayunos", "Desayunos", "Breakfast", "Breakfast & Brunch"),
    cocina("argentina", "Argentina", "Argentinian", "Argentine"),
    cocina("francesa", "Francesa", "French", "French"),
    cocina("espanola", "Española", "Spanish", "Spanish"),
    cocina("arabe", "Árabe", "Middle Eastern", "Arabic"),
    // Yelp files these two under Food; here people look for them next to the restaurants, and «Supermercados» stays true to its name (owner 2026-12-22).
    l("cafes:cafeterias", "Coffee & Tea", { legacy: ["cafeterias"] }),
    k("cafes", "bakery", "Panaderías", "Bakeries", "Bakeries", "croissant", { legacy: ["panaderia"] }),
    k("cafes", "pastry", "Pastelerías", "Pastry shops", "Patisserie/Cake Shop", "cake", { services: ["panaderias"] }),
    k("cafes", "ice_cream", "Heladerías", "Ice cream shops", "Ice Cream & Frozen Yogurt", "ice-cream-cone"),
    cocina("postres", "Postres", "Dessert restaurants", "Desserts"),
    t("latina", "Latinoamericana", "Latin American", "Latin American", [cocina("colombiana", "Colombiana", "Colombian", "Colombian")]),
  ] },
  { id: "vida-nocturna", y: "Nightlife", es: "Bares y cervecerías", en: "Bars and nightlife", children: [
    l("cafes:bares", "Bars"),
    k("cafes", "pub", "Pubs y cervecerías", "Pubs and brewpubs", "Pubs", "beer"),
  ] },
  { id: "comercios", y: "Shopping", es: "Compras", en: "Shopping", children: [
    p("tiendas", "Tiendas", "Stores", "Shopping"),
    p("centros-comerciales", "Centros comerciales", "Shopping centers", "Shopping Centers"),
    k("tiendas", "clothes", "Tiendas de ropa", "Clothing stores", "Fashion", "shirt"),
    k("tiendas", "shoes", "Tiendas de zapatos", "Shoe stores", "Shoe Stores", "zapateria"),
    k("tiendas", "bags", "Bolsos y accesorios", "Bags and accessories", "Accessories"),
    k("tiendas", "second_hand", "Ropa americana y segunda mano", "Second-hand clothing", "Used, Vintage & Consignment"),
    k("tiendas", "jewelry", "Joyerías", "Jewelry stores", "Jewelry", "joyeria", { services: ["joyeria"] }),
    porNombre("tiendas", "reloj", "Relojerías", "Watch stores", { es: "Relojería", en: "Watch store" }, "Watches", { icon: "relojeria", services: ["relojeria"] }),
    k("tiendas", "electronics", "Tiendas de electrónica", "Electronics stores", "Electronics", "speaker"),
    k("tiendas", "mobile_phone", "Tiendas de celulares", "Mobile phone stores", "Mobile Phones", "tiendas:mobile_phone"),
    k("tiendas", "computer", "Tiendas de computadoras", "Computer stores", "Computers", "reparacion_computadoras"),
    s("suscripciones_y_licencias", "~Computers"),
    s("radios_de_comunicacion", "~Electronics"),
    s("venta_sistemas_de_sonido", "High Fidelity Audio Equipment"),
    // A hardware store sells materials, tools and home improvement: its four types in the data are one business.
    k("ferreterias", "hardware,building_materials,diy,trade", "Ferreterías", "Hardware stores", "Hardware Stores", undefined, { legacy: ["ferreterias"] }),
    k("tiendas", "furniture", "Mueblerías", "Furniture stores", "Furniture Stores", "sofa", { services: ["muebles"] }),
    k("tiendas", "mattress", "Tiendas de colchones", "Mattress stores", "Mattresses", "colchones_y_descanso", { services: ["colchones_y_descanso", "camas"] }),
    k("tiendas", "appliance", "Tiendas de electrodomésticos", "Appliance stores", "Appliances", "plug-zap"),
    k("tiendas", "home_decor", "Artículos para el hogar", "Home goods stores", "Home Decor"),
    k("ferreterias", "paint", "Tiendas de pinturas", "Paint stores", "Paint Stores", "paint-roller"),
    k("ferreterias", "tiles", "Pisos y azulejos", "Tiles and flooring", "~Kitchen & Bath", "pisos"),
    k("ferreterias", "electrical", "Material eléctrico", "Electrical supplies", "~Lighting Stores", "zap"),
    k("tiendas", "garden_centre", "Viveros y tiendas de plantas", "Plant nurseries and garden centers", "Nurseries & Gardening", "sprout", { services: ["viveros"] }),
    s("semillas", "~Nurseries & Gardening"),
    s("fertilizantes", "~Nurseries & Gardening"),
    s("velas", "Candle Stores"),
    s("productos_de_limpieza", "~Kitchen Supplies"),
    s("muebles_de_oficina", "Office Equipment"),
    l("tiendas:departamentos", "Department Stores"),
    k("tiendas", "variety_store", "Bazares y variedades", "Variety stores", "Discount Store"),
    k("tiendas", "sports", "Tiendas de deportes", "Sporting goods stores", "Sporting Goods", "tiendas:deportes"),
    k("tiendas", "bicycle", "Tiendas de bicicletas", "Bicycle shops", "Bikes", "bike", { services: ["accesorios_para_bicicletas"] }),
    k("tiendas", "outdoor", "Tiendas de aire libre", "Outdoor stores", "Outdoor Gear", "tent"),
    k("tiendas", "books", "Librerías", "Bookstores", "Bookstores", "book-a"),
    k("tiendas", "stationery", "Papelerías", "Stationery stores", "Cards & Stationery", "notebook-pen", { legacy: ["papelerias_librerias"] }),
    k("tiendas", "video_games", "Videojuegos", "Video games", "Video Game Stores", "gamepad-2"),
    k("tiendas", "crafts", "Arte y manualidades", "Arts and crafts", "Arts & Crafts", "brush"),
    k("tiendas", "fabric", "Telas y pasamanería", "Fabric and sewing supplies", "Fabric Stores", "spool"),
    k("tiendas", "gift", "Tiendas de regalos", "Gift shops", "Gift Shops", "tiendas:regalos"),
    k("tiendas", "toys", "Jugueterías", "Toy stores", "Toy Stores", "toy-brick"),
    k("tiendas", "baby", "Artículos para bebés", "Baby stores", "Baby Gear & Furniture", "baby"),
    l("tiendas:floristerias", "Florists", { services: ["floristeria"] }),
    k("tiendas", "cosmetics", "Tiendas de cosméticos y perfumes", "Cosmetics and perfume stores", "Cosmetics & Beauty Supply", "cosmeticos", { services: ["cosmeticos"] }),
    l("salud:opticas", "Eyewear & Opticians", { legacy: ["optica_lentes"] }),
    k("tiendas", "medical_supply", "Equipo médico", "Medical supply stores", "Medical Supplies", "venta_equipo_medico_dental", { services: ["venta_equipo_medico_dental"] }),
    k("tiendas", "musical_instrument", "Instrumentos musicales", "Musical instruments", "Musical Instruments & Teachers", "music"),
    k("tiendas", "photo", "Tiendas de fotografía", "Photo stores", "Photography Stores & Services", "camera"),
    s("sublimaciones", "Customized Merchandise"),
    s("casa_de_empenos", "Pawn Shops"),
    k("tiendas", "agrarian", "Agroservicios", "Farm supply stores", "Livestock Feed & Supply", "tractor"),
    s("maquinaria_agricola", "Farming Equipment"),
  ] },
  { id: "comer", y: "Food", es: "Supermercados", en: "Groceries", children: [
    p("supermercados", "Supermercados", "Supermarkets", "Grocery", { legacy: ["supermercados_minisuper"] }),
    k("pulperias", "pulperia", "Pulperías", "Corner stores", "Convenience Stores"),
    k("pulperias", "minisuper", "Minisúper", "Mini-markets", "~Convenience Stores", "shopping-basket"),
    s("cafe_gourmet", "Coffee & Tea Supplies"),
    k("cafes", "coffee_shop", "Tiendas de café", "Coffee stores", "~Coffee & Tea Supplies", "bean"),
    k("mercados-y-carnicerias", "butcher", "Carnicerías", "Butchers", "Meat Shops", undefined, { legacy: ["carnicerias_verdulerias"] }),
    k("mercados-y-carnicerias", "greengrocer", "Verdulerías y fruterías", "Greengrocers", "Fruits & Veggies", "apple"),
    k("mercados-y-carnicerias", "seafood", "Pescaderías", "Fish markets", "Seafood Markets", "fish"),
    k("mercados-y-carnicerias", "dairy", "Queserías y lácteos", "Cheese and dairy", "Cheese Shops", "milk"),
    k("mercados-y-carnicerias", "natural", "Tiendas naturistas", "Health food stores", "Health Markets", "leaf"),
    s("cacao", "~Chocolatiers & Shops"),
    k("mercados-y-carnicerias", "deli", "Delicatessen", "Delis", "Delicatessen", "ham"),
    k("mercados-y-carnicerias", "market", "Ferias y mercados", "Farmers markets", "Farmers Market", "wheat"),
    s("productos_agricolas", "~Farmers Market"),
    s("huevos", "~Farmers Market"),
    s("miel", "Honey"),
    k("pulperias", "kiosk", "Kioscos", "Kiosks", "Kiosk"),
    s("preparacion_de_comidas", "~Food Delivery Services"),
  ] },
  { id: "salud", y: "Health & Medical", es: "Salud y medicina", en: "Health and medical", children: [
    p("farmacias", "Farmacias", "Pharmacies", "Pharmacy", { legacy: ["farmacias"] }),
    k("salud", "clinic", "Clínicas", "Clinics", "Medical Centers", undefined, { children: [s("osteopatia", "Osteopaths")] }),
    k("salud", "hospital", "Hospitales", "Hospitals", "Hospitals"),
    k("salud", "doctors", "Consultorios médicos", "Medical practices", "Doctors", "medico_especialista", { services: ["medico_especialista"], children: [
      s("medicina_domicilio", "Family Practice"), s("pediatria", "Pediatricians"), s("cardiologia", "Cardiologists"),
      s("dermatologia", "Dermatologists"), s("ginecologia", "Obstetricians & Gynecologists"), s("urologia", "Urologists"), s("neurologia", "Neurologist"), s("oftalmologia", "Ophthalmologists"),
      s("neumologia", "Pulmonologist"), s("ortopedia", "Orthopedists"), s("psiquiatria", "Psychiatrists"), s("cirugia_general", "Surgeons"),
      s("cirugia_bariatrica", "~Surgeons"), s("cirugia_plastica", "Plastic Surgeons"), s("audiologia", "Audiologist"), s("podologia", "Podiatrists"),
    ] }),
    k("salud", "dentist", "Clínicas dentales", "Dental practices", "Dentists", "odontologia", { services: ["odontologia"], children: [s("ortodoncia", "Orthodontists")] }),
    s("nutricion", "Nutritionists", [s("nutricion_pediatrica", "~Nutritionists")]),
    k("salud", "physiotherapy", "Centros de fisioterapia", "Physiotherapy centers", "Physical Therapy", "fisioterapia", { services: ["fisioterapia"] }),
    t("salud-mental", "Salud mental", "Mental health", "Counseling & Mental Health", [k("salud", "psychology", "Centros de psicología", "Psychology centers", "Psychologists", "psicologia", { services: ["psicologia"] }), s("neuropsicologa", "~Psychologists")]),
    s("optometria", "Optometrists"),
    t("diagnostico", "Exámenes y diagnóstico", "Diagnostic services", "Diagnostic Services", [k("salud", "laboratory", "Laboratorios médicos", "Medical laboratories", "Laboratory Testing", "laboratorio_clinico", { services: ["laboratorio_clinico"] })]),
    s("terapia_lenguaje", "Speech Therapists"),
    s("terapia_ocupacional", "Occupational Therapy"),
    s("acupuntura", "Acupuncture"),
    s("consultoria_en_lactancia_materna", "Lactation Services"),
    s("enfermeria", "~Home Health Care"),
    s("cuidado_adultos", "Home Health Care"),
    s("cuidado_discapacidad", "Personal Care Services"),
    s("ambulancias_privadas", "Medical Transportation"),
  ] },
  { id: "belleza", y: "Beauty & Spas", es: "Belleza y spa", en: "Beauty and spas", children: [
    k("belleza", "hairdresser", "Salones de belleza", "Hair salons", "Hair Salons", undefined, { services: ["peluqueria", "belleza"] }),
    porNombre("belleza", "barber", "Barberías", "Barber shops", { es: "Barbería", en: "Barber shop" }, "Barbers", { icon: "peluqueria", shares: ["peluqueria"] }),
    s("unhas", "Nail Salons"),
    k("belleza", "beauty", "Centros de estética", "Beauty centers", "Skin Care", "belleza", { services: ["estetica_facial"] }),
    s("medicina_estetetica", "Medical Spas"),
    s("maquillaje", "Makeup Artists"),
    s("pestanas", "Eyelash Service"),
    s("depilacion", "Hair Removal"),
    s("bronceado", "Tanning"),
    s("spa", "Day Spas"),
    k("belleza", "massage", "Masajes", "Massage", "Massage", "masajes", { services: ["masajes"] }),
    k("belleza", "tattoo", "Tatuajes", "Tattoo studios", "Tattoo", "brush"),
    k("atracciones", "hot_spring", "Aguas termales", "Hot springs", "Hot Springs"),
  ] },
  { id: "hogar", y: "Home Services", es: "Servicios para el hogar", en: "Home services", children: [
    s("electricidad", "Electricians", [s("electromecanica", "~Electricians"), s("electricidad_industrial", "~Electricians")]),
    s("plomeria", "Plumbing", [s("bombas_agua", "~Plumbing"), s("drenajes_y_alcantarillados", "~Plumbing"), s("instalacion_y_certificacion_de_red_de_gl", "~Plumbing"), s("captacion_y_reuso_de_agua_de_lluvia", "~Plumbing")]),
    s("calentadores", "Water Heater Installation/Repair"),
    s("servicio_gas", "Propane"),
    s("limpieza_de_tanques_septicos", "Septic Services"),
    s("pintura", "Painters"),
    s("construccion", "General Contractors", [s("maestro_obras", "~General Contractors"), s("remodelacion", "~General Contractors")]),
    s("aire_acondicionado", "Heating & Air Conditioning/HVAC", [s("refrigeracion", "~Heating & Air Conditioning/HVAC")]),
    s("limpieza", "Home Cleaning", [s("limpieza_post_construccion", "~Home Cleaning"), s("desinfeccion", "~Home Cleaning")]),
    s("lavado_alfombras", "Carpet Cleaning", [s("lavado_muebles", "~Carpet Cleaning")]),
    s("lavanderia", "Laundry Services"),
    s("fumigacion", "Pest Control"),
    s("hidro_lavado_de_paredes_y_techos", "Pressure Washers"),
    s("limpieza_piscinas", "Pool Cleaners"),
    s("carpinteria", "Carpenters"),
    s("ebanisteria", "Cabinetry", [s("closets", "~Cabinetry")]),
    s("instalaciones_y_armado_de_muebles", "Furniture Assembly"),
    s("cerrajeria", "Keys & Locksmiths"),
    s("soldadura", "Metal Fabricators", [s("herreria", "~Metal Fabricators")]),
    s("cuidado_infantil", "Nanny Services"),
    s("jardineria", "Gardeners", [s("asesoria_en_huertas", "~Gardeners")]),
    s("paisajismo", "Landscaping"),
    s("poda_arboles", "Tree Services"),
    s("cesped_sintetico", "Artificial Turf"),
    s("riego_automatizado", "Irrigation"),
    s("pergolas", "Patio Coverings"),
    s("techos", "Roofing"),
    s("instalacion_de_canoas", "Gutter Services"),
    s("impermeabilizacion", "Waterproofing"),
    s("gypsum", "Drywall Installation & Repair"),
    s("pisos", "Flooring", [s("microcemento", "~Flooring"), s("pulido_de_concreto", "~Flooring")]),
    t("concreto", "Concreto y pavimento", "Concrete and paving", "Masonry/Concrete", [s("instalacion_de_adoquin_y_colocacion_de_a", "~Masonry/Concrete"), s("pavimentacion_asfaltica", "~Masonry/Concrete"), s("construccion_de_gaviones", "~Masonry/Concrete")]),
    s("ventanas_puertas", "Windows Installation"),
    s("vidrieria", "Glass & Mirrors"),
    s("cortinas_y_persianas", "Shades & Blinds"),
    s("portones_electricos", "Garage Door Services"),
    s("cercas_electricas", "Fences & Gates"),
    t("seguridad", "Sistemas de seguridad", "Security systems", "Security Systems", [s("camaras_seguridad", "~Security Systems"), s("alarmas", "~Security Systems"), s("monitoreo_alarmas", "~Security Systems"), s("control_acceso", "~Security Systems")]),
    s("sistemas_contra_incendio", "Fire Protection Services", [s("mantenimiento_de_extintores", "~Fire Protection Services")]),
    s("energia_solar_instalaciones", "Solar Installation"),
    s("domotica", "Home Automation"),
    s("redes_internet", "Home Network Installation"),
    k("tiendas", "telecom", "Agencias de telefonía e internet", "Phone and internet providers", "Internet Service Providers", "network"),
    s("alquiler_de_maquinaria_y_equipo", "Machine & Tool Rental"),
    s("recoleccion_de_chatarra", "Junk Removal & Hauling"),
    s("ascensores_y_escaleras_electricas", "Elevator Services"),
    s("inspeccion_de_propiedades", "Home Inspectors"),
    s("ingenieria_civil", "Structural Engineers"),
    s("bienes_raices", "Real Estate", [s("topografia", "Land Surveying")]),
  ] },
  // Yelp's «Local Services» is a mixed bag of 26 unrelated trades (owner 2026-12-22: «no me gusta, tiene que estar mejor dividido»).
  // Here it is three short headings a person recognises, and the rest moved to Servicios para el hogar and Servicios profesionales.
  { id: "servicios-locales", y: "Local Services", es: "Reparaciones", en: "Repairs", children: [
    s("reparacion_electrodomesticos", "Appliances & Repair"),
    s("reparacion_de_televisores", "Electronics Repair"),
    s("costura_y_arreglos_de_ropa", "Sewing & Alterations"),
    s("zapateria", "Shoe Repair"),
    s("tapiceria", "Furniture Reupholstery"),
    s("mecanica_bicicletas", "Bike Repair/Maintenance"),
    s("reparacion_de_plantas_electricas", "Generator Installation/Repair"),
    s("restauracion_de_piezas_decorativas", "Art Restoration"),
    s("mantenimiento_equipo_medico", "~Electronics Repair"),
  ] },
  { id: "tecnologia", y: "~Local Services", es: "Tecnología", en: "Technology", children: [
    s("reparacion_celulares", "Mobile Phone Repair"),
    s("reparacion_computadoras", "~IT Services & Computer Repair"),
    s("reparacion_impresoras", "~IT Services & Computer Repair"),
    s("soporte_tecnico", "~IT Services & Computer Repair"),
    s("tecnologia", "IT Services & Computer Repair", [s("consultoria_ti", "~IT Services & Computer Repair"), s("ciberseguridad", "~IT Services & Computer Repair")]),
    s("impresion_3d", "3D Printing"),
  ] },
  { id: "mudanzas-y-envios", y: "~Local Services", es: "Mudanzas y envíos", en: "Moving and delivery", children: [
    s("mudanzas", "Movers"),
    s("fletes", "~Movers"),
    s("mensajeria", "Couriers & Delivery Services", [s("logistica_y_distribucion", "~Couriers & Delivery Services")]),
  ] },
  { id: "eventos", y: "Event Planning & Services", es: "Eventos", en: "Event planning and services", children: [
    s("organizacion_eventos", "Party & Event Planning", [s("animacion_de_eventos", "~Party & Event Planning"), s("decoracion", "~Party & Event Planning")]),
    s("catering", "Caterers"),
    s("chef", "Personal Chefs"),
    s("bartending", "Bartenders"),
    s("dj_sonido", "DJs"),
    s("fotografia", "Photographers", [s("fotografia_eventos", "Event Photography"), s("fotografia_y_video_con_drones", "~Photographers")]),
    s("videografia", "Videographers"),
    s("animacion_infantil", "Party Characters"),
    s("maestro_ceremonias", "~Officiants"),
    s("alquiler_mobiliario", "Party Equipment Rentals", [s("audio_video", "Audio/Visual Equipment Rental")]),
    s("invitaciones_digitales", "~Cards & Stationery"),
    k("tiendas", "party", "Artículos para fiestas", "Party supply stores", "Party Supplies", "party-popper"),
  ] },
  { id: "arte", y: "Arts & Entertainment", es: "Arte y entretenimiento", en: "Arts and entertainment", children: [
    k("tours", "museum", "Museos", "Museums", "Museums", "landmark"),
    k("tours", "gallery", "Galerías de arte", "Art galleries", "Art Galleries", "brush"),
    s("cimarrona", "Marching Bands"),
    s("muralismo", "Street Art"),
  ] },
  { id: "vida-activa", y: "Active Life", es: "Deporte y paseos", en: "Sports and outings", children: [
    t("ejercicio", "Ejercicio y clases", "Fitness and instruction", "Fitness & Instruction", [
      k("gimnasios", "gym", "Gimnasios", "Gyms", "Gyms", undefined, { legacy: ["gimnasio"] }),
      k("gimnasios", "crossfit", "CrossFit y funcional", "CrossFit and functional", "~Gyms", "flame-kindling"),
      s("entrenamiento_personal", "Trainers"), s("entrenamiento_deportivo", "~Trainers"),
      k("gimnasios", "yoga", "Yoga", "Yoga", "Yoga", "yoga", { services: ["yoga"] }),
      k("gimnasios", "dance", "Academias y clases de baile", "Dance studios and classes", "Dance Studios", "clases_baile", { services: ["clases_baile"] }),
      k("gimnasios", "martial_arts", "Artes marciales", "Martial arts", "Martial Arts", "hand"),
    ]),
    k("gimnasios", "sports_centre", "Centros deportivos", "Sports centers", "Sports Clubs"),
    p("atracciones", "Atracciones", "Attractions", "~Active Life"),
    k("atracciones", "beach", "Playas", "Beaches", "Beaches", "sun"),
    k("atracciones", "park", "Parques", "Parks", "Parks", "leaf", { children: [k("atracciones", "national_park", "Parques nacionales y reservas", "National parks and reserves", "~Parks", "trees")] }),
    k("atracciones", "volcano", "Volcanes", "Volcanoes", "~Hiking"),
    k("atracciones", "waterfall", "Cataratas", "Waterfalls", "~Hiking", "waves"),
    k("atracciones", "viewpoint", "Miradores", "Viewpoints", "~Hiking", "eye"),
    k("atracciones", "cave", "Cuevas", "Caves", "~Hiking"),
    k("atracciones", "pool", "Balnearios y piscinas", "Swimming pools", "Swimming Pools", "waves"),
    k("atracciones", "theme_park", "Parques temáticos y acuáticos", "Theme and water parks", "Amusement Parks", "ferris-wheel"),
    k("atracciones", "zoo", "Zoológicos, acuarios y centros de rescate", "Zoos, aquariums and wildlife centers", "Zoos", "bird"),
  ] },
  { id: "profesional", y: "Professional Services", es: "Servicios profesionales", en: "Professional services", children: [
    s("legal", "Lawyers"),
    s("notaria", "Notaries"),
    s("contabilidad", "Accountants", [s("auditoria", "~Accountants")]),
    s("gestoria_tramites", "Gestorias"),
    s("avaluos", "Appraisal Services"),
    s("arquitectura", "Architects", [s("ingenieria_electrica", "~Architects"), s("ingenieria_mecanica", "~Architects"), s("ingenieria_industrial", "~Architects"), s("automatizacion_industrial", "~Architects")]),
    s("desarrollo_web", "Web Design"),
    s("diseno_apps", "Software Development"),
    s("diseno_grafico", "Graphic Design", [s("diseno", "~Graphic Design")]),
    s("marketing_digital", "Marketing", [s("call_center", "~Marketing"), s("vendedor", "~Marketing")]),
    s("publicidad", "Advertising"),
    s("rotulacion", "Signmaking"),
    k("tiendas", "copyshop", "Centros de copiado e impresión", "Copy and print shops", "Printing Services", "imprenta", { services: ["imprenta"] }),
    s("manufactura", "Machine Shops"),
    s("produccion_video", "Video/Film Production"),
    s("redaccion_contenido", "Editorial Services"),
    s("consultoria", "Business Consulting", [s("gestion_de_proyectos", "~Business Consulting"), s("consultoria_ambiental", "~Business Consulting"), s("consultoria_alimentaria", "~Business Consulting")]),
    s("recursos_humanos", "Employment Agencies"),
    s("elaboracion_de_curriculum", "Career Counseling"),
    s("asistente_administrativo", "Personal Assistants"),
    s("traduccion", "Translation Services"),
    s("limpieza_oficinas", "Office Cleaning"),
    s("guardas_seguridad", "Security Services"),
    s("investigacion_privada", "Private Investigation"),
    s("coaching", "Life Coach"),
  ] },
  { id: "automotriz", y: "Automotive", es: "Carros y motos", en: "Cars and motorcycles", children: [
    p("gasolineras", "Gasolineras", "Fuel stations", "Gas Stations", { legacy: ["gasolineras"] }),
    k("talleres", "repair", "Talleres mecánicos", "Auto repair shops", "Auto Repair", undefined, { services: ["mecanica"], children: [s("aire_acondicionado_automotriz", "~Auto Repair")] }),
    k("talleres", "parts", "Tiendas de repuestos", "Car parts stores", "Auto Parts & Supplies", "cog", { services: ["venta_repuestos_automotris"] }),
    k("talleres", "tyres", "Llanteras", "Tire shops", "Tires", "cambio_llantas", { services: ["cambio_llantas"] }),
    p("lavacar", "Lavacar", "Car washes", "Car Wash", { services: ["lavado_vehiculos"] }),
    s("detailing", "Auto Detailing"),
    p("parqueos", "Parqueos", "Parking", "Parking"),
    s("grua", "Towing"),
    k("talleres", "motorcycle_repair", "Talleres de motos", "Motorcycle repair shops", "Motorcycle Repair", "mecanica_de_motos", { services: ["mecanica_de_motos"] }),
    k("talleres", "inspection", "Revisión técnica vehicular", "Vehicle inspection", "Car Inspectors", "file-check"),
    s("electricidad_automotriz", "Auto Electric Services"),
    s("transmisiones_automaticas", "Transmission Repair"),
    s("alarmas_para_vehiculos", "Auto Security", [s("servicio_de_rastreo_por_gps", "~Auto Security")]),
    // Body work and car painting: its group, search words and photo; the production label («para techos») is the odd one out.
    s("hojalateria", "Body Shops"),
    t("vidrios", "Vidrios para vehículos", "Auto glass", "Auto Glass Services", [s("polarizado", "Car Window Tinting")]),
    s("tapiceria_automotriz", "Auto Upholstery"),
  ] },
  { id: "turismo", y: "Hotels & Travel", es: "Hoteles y viajes", en: "Hotels and travel", children: [
    p("hospedaje", "Hospedaje", "Lodging", "~Hotels"),
    k("hospedaje", "hotel", "Hoteles", "Hotels", "Hotels", undefined, { legacy: ["hotel"] }),
    k("hospedaje", "cabins", "Cabinas", "Cabins", "~Hotels", "house", { legacy: ["cabina"] }),
    k("hospedaje", "motel", "Moteles", "Motels", "~Hotels"),
    k("hospedaje", "guest_house", "Casas de huéspedes", "Guest houses", "Guest Houses", "house-plus"),
    k("hospedaje", "hostel", "Hostales", "Hostels", "Hostels", undefined, { legacy: ["hostel"] }),
    k("hospedaje", "vacation_rental", "Casas y apartamentos por días", "Vacation rentals", "Vacation Rentals", "key-round", { legacy: ["airbnb", "alquiler_vacacional"] }),
    k("hospedaje", "camping", "Lugares para acampar", "Campsites", "Campgrounds", "tent"),
    k("tours", "tour_operator", "Tours", "Tours", "Tours", undefined, { services: ["operador_turistico"], children: [s("guia_turistico", "~Tours")] }),
    k("transporte", "bus_station", "Terminales de buses", "Bus stations", "Bus Stations"),
    k("transporte", "ferry", "Terminales de ferry", "Ferry terminals", "Ferries", "ship"),
    s("transporte_privado", "Town Car Service"),
    k("transporte", "airport", "Aeropuertos", "Airports", "Airports", "plane"),
    k("transporte", "car_rental", "Alquiler de carros", "Car rental companies", "Car Rental", "alquiler_vehiculos", { services: ["alquiler_vehiculos"] }),
    t("viajes", "Servicios de viaje", "Travel services", "Travel Services", [
      k("tours", "travel_agency", "Agencias de viajes", "Travel agencies", "Travel Agents", "agencia_viajes", { services: ["agencia_viajes"] }),
      s("tramitacion_de_pasaportes_y_visados", "Passport & Visa Services"),
    ]),
  ] },
  { id: "educacion", y: "Education", es: "Educación", en: "Education", children: [
    p("educacion", "Centros educativos", "Schools and universities", "~Education"),
    k("educacion", "kindergarten", "Kínder y guarderías", "Preschools and daycares", "Preschools", "apple"),
    k("educacion", "school", "Escuelas", "Elementary schools", "Elementary Schools"),
    k("educacion", "college", "Colegios", "High schools", "Middle Schools & High Schools", "notebook-pen"),
    k("educacion", "university", "Universidades", "Universities", "Colleges & Universities"),
    s("tutorias", "Tutoring Centers"),
    s("matematicas", "~Private Tutors"),
    s("preparacion_universitaria", "Test Preparation"),
    s("capacitacion_empresarial", "~Adult Education"),
    k("educacion", "language_school", "Escuelas de idiomas", "Language schools", "Language Schools", "languages", { children: [
      s("idiomas", "~Language Schools"), s("clases_frances", "~Language Schools"), s("clases_portugues", "~Language Schools"), s("clases_mandarin", "~Language Schools"), s("clases_japones", "~Language Schools"),
    ] }),
    t("especializadas", "Academias y cursos", "Academies and courses", "Specialty Schools", [
      k("educacion", "driving_school", "Escuelas de manejo", "Driving schools", "Driving Schools", "traffic-cone", { services: ["clases_manejo"] }),
      k("educacion", "music_school", "Academias y clases de música", "Music schools and lessons", "~Specialty Schools", "music", { services: ["musica"] }),
      s("clases_cocina", "Cooking Schools"),
      s("capacitacion_en_manipulacion_de_alimento", "Food Safety Training"), s("clases_de_doblaje", "~Drama Schools"),
    ]),
  ] },
  { id: "mascotas", y: "Pets", es: "Mascotas", en: "Pets", children: [
    k("veterinarias", "veterinary", "Veterinarias", "Vets", "Veterinarians", undefined, { legacy: ["veterinaria"] }),
    k("veterinarias", "pet_shop", "Tiendas de mascotas", "Pet stores", "Pet Stores", "tiendas_mascotas", { legacy: ["tiendas_mascotas"] }),
    t("servicios-mascotas", "Servicios para mascotas", "Pet services", "Pet Services", [
      k("veterinarias", "grooming", "Peluquería canina y felina", "Pet grooming", "Pet Groomers", "peluqueria_canina", { services: ["peluqueria_canina"] }),
      s("cuido_mascotas", "Pet Sitting"), s("entrenamiento_canino", "Pet Training"), s("transporte_mascotas", "Pet Transportation"),
    ]),
  ] },
  { id: "dinero", y: "Financial Services", es: "Servicios financieros", en: "Financial services", children: [
    k("bancos", "bank", "Bancos", "Banks", "Banks & Credit Unions"),
    k("bancos", "atm", "Cajeros automáticos", "ATMs", "~Banks & Credit Unions", "credit-card"),
    k("bancos", "exchange", "Casas de cambio", "Currency exchange", "Currency Exchange", "hand-coins"),
    s("corredor_seguros", "Insurance"),
    s("asesoria_financiera", "Financial Advising"),
    s("asesoria_tributaria", "Tax Services"),
  ] },
  { id: "sabor-local", y: "Local Flavor", es: "Sabor local", en: "Local flavor", children: [] },
  { id: "servicios-publicos", y: "Public Services & Government", es: "Gobierno y trámites", en: "Government", children: [
    p("tramites", "Oficinas públicas", "Public offices", "~Public Services & Government"),
    k("tramites", "municipality", "Municipalidades", "Municipalities", "Municipality", "landmark"),
    k("tramites", "institution", "Instituciones públicas", "Public institutions", "~Civic Center"),
    k("tramites", "police", "Policía", "Police", "Police Departments", "shield"),
    k("tramites", "court", "Tribunales y juzgados", "Courts", "Courthouses", "scale"),
    k("tramites", "post_office", "Correos", "Post offices", "Post Offices", "mensajeria"),
    k("tramites", "registry", "Registros públicos", "Registry offices", "Registry Office", "file-check"),
    porNombre("tramites", "migracion", "Migración", "Immigration offices", { es: "Migración", en: "Immigration office" }, "~Registry Office", { icon: "plane" }),
  ] },
  { id: "medios", y: "Mass Media", es: "Medios de comunicación", en: "Mass media", children: [] },
  { id: "organizaciones-religiosas", y: "Religious Organizations", es: "Organizaciones religiosas", en: "Religious organizations", children: [] },
];

/** Short lists over the headings in «Más categorías», like Yelp's «More Categories» (owner's screenshots, 2026-12-22): rows
 * of the tree by key, in this order («Popular» = the three services most searched on ContrataCR, the head of DEMANDA_DE_SERVICIOS, not Yelp's). A row that is off (its section is closed) is left out. */

/**
 * ORDER IN WHICH THE HEADINGS ARE SHOWN (owner 2026-12-28: the first ones were almost all businesses): a heading of
 * services, then one of businesses, and so on. The only origin of that order (menus, /servicios, home tabs, pickers); the
 * order of CATEGORY_TREE above decides other things (which row a service belongs to) and is not what people see.
 * Services go by measured demand (DEMANDA_DE_SERVICIOS, people who searched in production, 2 Aug to 1 Oct 2026). There is
 * no measure of searches for businesses in the repository: their turn is a short curated list, not a measurement.
 */
export const HEADING_ORDER: readonly string[] = [
  "hogar", "restaurantes",
  "servicios-locales", "comer",
  "salud", "comercios",
  "profesional", "turismo",
  "mudanzas-y-envios", "vida-nocturna",
  "tecnologia", "vida-activa",
  // The rest: still in turns where there is one of each.
  "belleza", "automotriz", "eventos", "educacion", "mascotas", "dinero", "arte", "servicios-publicos",
  "sabor-local", "medios", "organizaciones-religiosas",
];

export const CATEGORY_SHORTCUTS: readonly { id: string; es: string; en: string; rows: readonly string[] }[] = [
  { id: "popular", es: "Popular", en: "Popular", rows: ["electricidad", "reparacion_electrodomesticos", "pintura"] },
  { id: "bebidas", es: "Bebidas y antojos", en: "Snacks & drinks", rows: ["p-cafes:cafeterias", "p-cafes:bares", "p-cafes-bakery"] },
  { id: "spas", es: "Spas y salones", en: "Spas & salons", rows: ["p-belleza-hairdresser", "p-belleza-massage", "spa"] },
  { id: "carro", es: "Servicios para el carro", en: "Auto services", rows: ["p-lavacar", "p-talleres-repair", "p-gasolineras"] },
];

/** Kinds without a row: almost no places (fewer than 5 of 42 328, 2026-12-14), or already what their section's or
 * subcategory's own row lists. The unit test checks that every kind of a section has a row or is here. */
export const KINDS_NOT_LISTED: Readonly<Record<string, readonly string[]>> = {
  ferreterias: ["bathroom"],
  hospedaje: ["apartment"],
  salud: ["blood_bank", "other"],
  veterinarias: ["boarding"],
  talleres: ["car_wash"],
  // barber: no place has it yet; those shops are the row by name «Barberías».
  belleza: ["barber", "nails", "spa"],
  gimnasios: ["pilates"],
  // The last five have their own rows in Atracciones.
  tours: ["attraction", "zoo", "water_park", "theme_park", "aquarium"],
  parqueos: ["public", "covered", "motorcycle", "truck"],
  lavacar: ["car_wash", "detailing", "self_service", "motorcycle_wash"],
  atracciones: ["other"],
  tiendas: ["other"],
  "centros-comerciales": ["mall", "plaza"],
  tramites: ["office"],
};

/** Rows whose name has two words for ONE kind of business (or what one same store sells): reviewed one by one. A new row with
 * «y» or a comma in its name must be split, or be added here with that reason (unit test). */
export const SAME_THING: readonly string[] = [
  "p-restaurantes:sodas", // a soda is where typical food is eaten
  "p-restaurantes:japonesa", "p-restaurantes:carnes", "p-cafes-pub", "p-tiendas-bags", "p-tiendas-second_hand", "p-ferreterias-tiles",
  "p-tiendas-garden_centre", "p-tiendas-variety_store", "p-tiendas-crafts", "p-tiendas-fabric", "p-tiendas-cosmetics",
  "p-mercados-y-carnicerias-greengrocer", "p-mercados-y-carnicerias-dairy", "p-mercados-y-carnicerias-market",
  "p-gimnasios-crossfit", "p-gimnasios-dance", "p-tiendas-telecom", "p-tiendas-copyshop", "p-hospedaje-vacation_rental",
  "p-atracciones-national_park", "p-atracciones-pool", "p-atracciones-theme_park", "p-atracciones-zoo",
  "p-educacion-kindergarten", "p-educacion-music_school", "p-veterinarias-grooming", "p-tramites-court",
];
