import { hasBrokenVisibleText, repairVisibleText } from "@/lib/text/repair-visible-text";
import { ALL_ROUND, ALL_ROUND_TRADES, SERVICE_SEARCH_ALIASES } from "@/lib/data/service-search-aliases";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";
import { normalizeIntentText, stripSearchNoise } from "@/lib/directory/vertical-vocabulary";

export type CategoryItem = {
  id: string;
  label: string;
  keywords: string[];
};

export type CategoryGroup = {
  id: string;
  label: string;
  emoji: string;
  items: CategoryItem[];
};

export const CATEGORY_GROUP_ICON_KEYS: Record<string, string> = {
  hogar: "armchair",
  construccion_ingenieria: "hard-hat",
  limpieza: "sparkles",
  salud: "heart",
  bienestar: "heart-handshake",
  automotriz: "car",
  tecnologia: "laptop",
  profesional: "briefcase",
  comercios: "store",
  creatividad: "palette",
  eventos: "calendar-days",
  educacion: "book-open",
  transporte: "truck",
  agricultura: "wheat",
  turismo: "map",
  mascotas: "paw-print",
  jardin: "leaf",
  belleza: "star",
  moda_y_cuidado_personal: "shirt",
  seguridad: "shield",
  cuidado: "heart-handshake",
  restaurantes: "utensils",
  otras: "tag",
};

const BASE_CATEGORY_GROUPS: CategoryGroup[] = [
  {
    id: "hogar",
    label: "Hogar y construcción",
    emoji: "🏠",
    items: [
      { id: "plomeria", label: "Fontanería", keywords: ["plomeria", "plomero", "plomera", "fontanero", "fontanera", "fontaneria", "tuberias", "canerias", "grifo", "fuga", "sanitarios", "agua", "lavamanos", "inodoro"] },
      { id: "electricidad", label: "Electricidad", keywords: ["electricista", "cableado", "circuitos", "enchufes", "apagadores", "tablero", "breaker", "luz"] },
      { id: "construccion", label: "Construcción", keywords: ["albanil", "constructor", "obra", "mamposterita", "concreto", "bloques", "cimientos"] },
      { id: "maestro_obras", label: "Maestro de obras", keywords: ["maestro de obra", "encargado de obra", "supervision de obra", "construccion", "remodelacion"] },
      { id: "pintura", label: "Pintura", keywords: ["pintor", "pintura de paredes", "barniz", "repello", "pintura exterior", "empaste"] },
      { id: "carpinteria", label: "Carpintería", keywords: ["carpintero", "muebles de madera", "puertas", "marcos", "cocinas de madera", "closets", "pergola", "pergolas", "rancho", "ranchos", "rancho de madera", "deck", "decks", "gazebo", "kiosco", "cobertizo"] },
      { id: "ebanisteria", label: "Ebanistería", keywords: ["ebanista", "muebles finos", "muebles a la medida", "madera fina", "ebanistero"] },
      { id: "tapiceria", label: "Tapicería de muebles", keywords: ["tapicero", "tapiceria de muebles", "retapizar sillones", "sillones", "sillas", "sofas", "muebles tapizados", "cojines", "cabeceras"] },
      { id: "remodelacion", label: "Remodelación", keywords: ["renovacion", "ampliacion", "mejoras del hogar", "reforma", "renovar"] },
      { id: "techos", label: "Techos y cubiertas", keywords: ["techo", "cubierta", "zinc", "tejas", "goteras", "infiltraciones", "canal", "canaleta", "techo de terraza", "terraza techada", "toldo"] },
      { id: "pisos", label: "Pisos y revestimientos", keywords: ["piso", "ceramica", "porcelana", "madera", "laminado", "terrazo", "colocar piso"] },
      { id: "impermeabilizacion", label: "Impermeabilización", keywords: ["impermeabilizar", "humedad", "filtraciones", "goteras", "sello", "azotea"] },
      { id: "fumigacion", label: "Fumigación", keywords: ["plagas", "cucarachas", "termitas", "mosquitos", "chinches", "hormigas", "ratones"] },
      { id: "cerrajeria", label: "Cerrajería", keywords: ["cerrajero", "llaves", "candados", "cerradura", "chapas", "seguridad de puertas"] },
      { id: "aire_acondicionado", label: "Aire acondicionado", keywords: ["AC", "climatizacion", "frio", "ventilacion", "HVAC", "refrigeracion"] },
      { id: "calentadores", label: "Calentadores de agua", keywords: ["calentador de agua", "ducha electrica", "calefon", "termotanque"] },
      { id: "bombas_agua", label: "Bombas de agua", keywords: ["bomba de agua", "bomba sumergible", "tanque de agua", "presion de agua", "hidroneumatico", "sistemas de bombeo", "sistema de bombeo", "estacion de bombeo", "pozo profundo", "bomba industrial"] },
      { id: "ventanas_puertas", label: "Ventanas y puertas", keywords: ["vidrio", "aluminio", "puertas corredizas", "ventaneria", "instalacion de ventanas"] },
      { id: "vidrieria", label: "Vidriería", keywords: ["vidriero", "vidrios", "cristal", "espejos", "ventanas de vidrio", "puertas de vidrio"] },
      { id: "soldadura", label: "Soldadura", keywords: ["soldador", "hierro", "metal", "estructuras metalicas", "herreria", "rejas"] },
      { id: "herreria", label: "Herrería", keywords: ["herrero", "rejas", "portones", "barandas", "estructuras metalicas", "hierro"] },
      { id: "gypsum", label: "Gypsum y drywall", keywords: ["cielo raso", "tabiques", "divisiones", "drywall", "tablaroca", "plycem"] },
      { id: "servicio_gas", label: "Servicio de gas", keywords: ["gas", "cilindro de gas", "tanque de gas", "recarga de gas", "instalacion de gas", "tropigas", "zeta gas", "gas licuado"] },
      { id: "reparacion_electrodomesticos", label: "Reparación de electrodomésticos", keywords: ["electrodomesticos", "refrigeradora", "refri", "lavadora", "secadora", "microondas", "cocina electrica", "lavaplatos", "reparacion de linea blanca"] },
      { id: "cortinas_y_persianas", label: "Cortinas y persianas", keywords: ["cortinas", "persianas", "blackout", "roller", "cortinas enrollables", "persianas verticales", "cortineros", "toldos", "cortinas a la medida"] },
      { id: "reparacion_de_plantas_electricas", label: "Reparación de plantas eléctricas", keywords: ["planta electrica", "plantas electricas", "generador", "generadores", "mantenimiento de generadores", "planta de emergencia", "grupo electrogeno", "transferencia automatica"] },
      { id: "electromecanica", label: "Electromecánica", keywords: ["electromecanico", "servicios electromecanicos", "mantenimiento electromecanico", "motores electricos", "bobinado", "tableros electricos", "trifasico", "centro de control de motores"] },
      { id: "ingenieria_civil", label: "Ingeniería civil", keywords: ["ingeniero", "estructuras", "planos", "calculo estructural", "obra civil"] },
      { id: "ingenieria_electrica", label: "Ingeniería eléctrica", keywords: ["ingeniero electrico", "planos electricos", "diseno electrico", "cargas electricas", "sistema electrico", "planta electrica", "media tension", "alta tension", "subestacion", "acometida electrica", "banco de capacitores"] },
      { id: "ingenieria_mecanica", label: "Ingeniería mecánica", keywords: ["ingeniero mecanico", "sistemas mecanicos", "ventilacion", "equipos mecanicos", "mantenimiento industrial"] },
      { id: "arquitectura", label: "Arquitectura", keywords: ["arquitecto", "diseno arquitectonico", "planos", "renders", "diseño de casa"] },
      { id: "topografia", label: "Topografía", keywords: ["topografo", "levantamiento topografico", "catastro", "mediciones", "plano catastral"] },
    ],
  },
  {
    id: "jardin",
    label: "Jardín y exterior",
    emoji: "🌿",
    items: [
      { id: "jardineria", label: "Jardinería", keywords: ["jardinero", "jardinera", "jardin", "grama", "plantas", "podado", "mantenimiento de jardin", "cesped", "flores"] },
      { id: "poda_arboles", label: "Poda de árboles", keywords: ["arbol", "poda", "tala", "arborista", "ramas"] },
      { id: "paisajismo", label: "Paisajismo", keywords: ["paisaje", "diseno de jardin", "decoracion exterior", "jardin ornamental"] },
      { id: "limpieza_piscinas", label: "Limpieza de piscinas", keywords: ["piscina", "alberca", "mantenimiento de piscina", "quimica de piscina", "pool"] },
      { id: "riego_automatizado", label: "Riego automatizado", keywords: ["sistema de riego", "aspersor", "goteo", "irrigacion"] },
      { id: "control_plagas", label: "Control de plagas exterior", keywords: ["plagas exterior", "fumigacion exterior", "pesticidas", "herbicidas", "hormiguero"] },
    ],
  },
  {
    id: "limpieza",
    label: "Limpieza",
    emoji: "🧹",
    items: [
      { id: "limpieza", label: "Limpieza del hogar", keywords: ["limpiador", "limpiadora", "limpieza de casa", "hogar", "servicio domestico", "empleada domestica", "empleado domestico", "aseo", "mucama"] },
      { id: "limpieza_oficinas", label: "Limpieza de oficinas", keywords: ["limpieza comercial", "empresa", "edificio", "bodega", "local comercial"] },
      { id: "desinfeccion", label: "Desinfección y sanitización", keywords: ["desinfectante", "esterilizacion", "sanitizacion", "higiene"] },
      { id: "lavado_alfombras", label: "Lavado de alfombras y tapetes", keywords: ["alfombra", "tapete", "moqueta", "steam cleaning", "vapor"] },
      { id: "lavado_muebles", label: "Lavado de muebles", keywords: ["muebles", "sillones", "sofas", "colchones", "tapiceria de muebles", "limpieza de muebles"] },
      { id: "limpieza_post_construccion", label: "Limpieza post-construcción", keywords: ["obra", "escombros", "construccion", "polvo de obra"] },
      { id: "lavado_vehiculos", label: "Lavado de vehículos", keywords: ["lavado", "auto lavado", "lavado express", "lavado de carro", "lavar carro", "lavar auto", "limpieza de vehiculo"] },
    ],
  },
  {
    id: "tecnologia",
    label: "Tecnología",
    emoji: "💻",
    items: [
      { id: "tecnologia", label: "TI", keywords: ["tecnologia", "TI", "informatica", "sistemas", "servicios tecnologicos", "IT"] },
      { id: "reparacion_computadoras", label: "Reparación de computadoras", keywords: ["computadora", "laptop", "PC", "Mac", "tecnico en computo", "notebook"] },
      { id: "redes_internet", label: "Redes e internet", keywords: ["WiFi", "router", "red", "cableado estructurado", "internet", "fibra"] },
      { id: "camaras_seguridad", label: "Cámaras de seguridad", keywords: ["CCTV", "vigilancia", "camaras", "circuito cerrado", "DVR", "NVR"] },
      { id: "domotica", label: "Domótica y smart home", keywords: ["automatizacion del hogar", "smart home", "IoT", "casa inteligente"] },
      { id: "desarrollo_web", label: "Desarrollo web", keywords: ["programador web", "pagina web", "sitio web", "website", "aplicacion web", "web app", "desarrollador", "desarrollador de software", "diseñador web", "WordPress", "React", "programacion"] },
      { id: "diseno_grafico", label: "Diseño gráfico", keywords: ["disenador", "logos", "branding", "publicidad", "arte", "identidad visual", "flyers"] },
      { id: "diseno_apps", label: "Desarrollo de apps móviles", keywords: ["aplicacion movil", "app", "apps", "iOS", "Android", "programador", "desarrollo movil", "diseño de apps", "app movil"] },
      { id: "soporte_tecnico", label: "Soporte técnico", keywords: ["IT", "soporte", "tecnico", "help desk", "mantenimiento de equipo", "asistencia tecnica"] },
      { id: "ciberseguridad", label: "Ciberseguridad", keywords: ["seguridad informatica", "seguridad digital", "auditoria de seguridad", "hacking etico", "proteccion de datos"] },
      { id: "consultoria_ti", label: "Consultoría TI", keywords: ["consultor de TI", "consultoria tecnologia", "sistemas", "infraestructura TI", "asesoria tecnologica"] },
      { id: "reparacion_celulares", label: "Reparación de celulares", keywords: ["celular", "telefono", "smartphone", "pantalla quebrada", "bateria", "iPhone", "Android"] },
      { id: "reparacion_impresoras", label: "Reparación de impresoras", keywords: ["impresora", "fotocopiadora", "fotocopiadoras", "copiadora", "multifuncional", "toner", "cartucho", "atasco de papel", "mantenimiento impresora"] },
      { id: "venta_sistemas_de_sonido", label: "Sistemas de audio", keywords: ["sistema de sonido", "sistemas de sonido", "parlantes", "bocinas", "amplificador", "venta de sonido", "sonido para local"] },
      { id: "impresion_3d", label: "Impresión 3D", keywords: ["impresion tridimensional", "FDM", "prototipo", "modelado 3D"] },
      { id: "audio_video", label: "Audio y video profesional", keywords: ["sonido", "video", "instalacion AV", "pantallas", "proyectores", "sala de cine"] },
    ],
  },
  {
    id: "profesional",
    label: "Servicios para negocios",
    emoji: "💼",
    items: [
      { id: "contabilidad", label: "Contabilidad y finanzas", keywords: ["contador", "CPA", "finanzas", "declaracion de renta", "tributacion", "libros contables", "impuestos", "hacienda"] },
      { id: "legal", label: "Abogados y servicios legales", keywords: ["abogado", "notario", "asesor legal", "juridico", "contratos", "derecho", "bufete", "tramites", "liberar hipoteca", "cancelar hipoteca", "levantamiento de hipoteca", "prenda de vehiculo", "liberar prenda", "cancelar prenda", "registro nacional vehiculo"] },
      { id: "notaria", label: "Notaría", keywords: ["notario publico", "notaria publica", "escrituras", "autenticaciones", "traspasos", "protocolizacion"] },
      { id: "auditoria", label: "Auditoría", keywords: ["auditor", "auditoria financiera", "revision contable", "control interno", "cumplimiento"] },
      { id: "asesoria_financiera", label: "Asesoría financiera", keywords: ["asesor financiero", "finanzas personales", "inversiones", "presupuesto", "plan financiero"] },
      { id: "corredor_seguros", label: "Corredor de seguros", keywords: ["seguros", "polizas", "broker de seguros", "asesor de seguros", "seguro medico", "seguro auto"] },
      { id: "asesoria_tributaria", label: "Asesoría tributaria", keywords: ["impuestos", "tributacion", "hacienda", "IVA", "renta", "declaraciones"] },
      { id: "consultoria", label: "Consultoría empresarial", keywords: ["consultor", "asesor de negocios", "estrategia empresarial", "gestion", "plan de negocios"] },
      { id: "traduccion", label: "Traducción e interpretación", keywords: ["traductor", "interprete", "traduccion", "idiomas", "english", "frances"] },
      { id: "recursos_humanos", label: "Recursos humanos", keywords: ["reclutamiento", "seleccion de personal", "RRHH", "HR", "planilla", "nomina"] },
      { id: "marketing_digital", label: "Marketing digital", keywords: ["community manager", "redes sociales", "publicidad digital", "SEO", "SEM", "Google Ads", "Instagram"] },
      { id: "diseno", label: "Diseño y arte", keywords: ["diseno", "diseño", "arte", "artista", "ilustracion", "ilustración", "creativo", "creativa", "visual", "logo", "logos", "branding", "diseño / arte", "diseno y arte"] },
      { id: "publicidad", label: "Publicidad", keywords: ["publicista", "campañas publicitarias", "anuncios", "medios", "estrategia publicitaria"] },
      { id: "redaccion_contenido", label: "Redacción de contenido", keywords: ["redactor", "copywriter", "contenido web", "blogs", "textos", "articulos"] },
      { id: "fotografia", label: "Fotografía profesional", keywords: ["fotografo", "fotografia", "retrato", "foto profesional", "sesion de fotos"] },
      { id: "produccion_video", label: "Producción de video", keywords: ["videografo", "video", "edicion de video", "filmacion", "YouTube", "reels"] },
      { id: "capacitacion_empresarial", label: "Capacitación empresarial", keywords: ["capacitador", "talleres empresariales", "formacion empresarial", "entrenamiento corporativo"] },
      { id: "gestoria_tramites", label: "Gestoría de trámites", keywords: ["gestor", "tramites", "permisos", "municipalidad", "hacienda", "CCSS", "documentos"] },
      { id: "bienes_raices", label: "Bienes raíces", keywords: ["agente inmobiliario", "corredor de propiedades", "compra y venta", "arrendamiento", "alquiler", "propiedades"] },
      { id: "avaluos", label: "Avalúos", keywords: ["avaluador", "valoracion", "tasacion", "avaluo de propiedad", "peritaje"] },
      { id: "consultoria_ambiental", label: "Consultoría ambiental", keywords: ["consultor ambiental", "SETENA", "impacto ambiental", "permisos ambientales", "sostenibilidad"] },
      { id: "automatizacion_industrial", label: "Automatización industrial", keywords: ["plc", "tableros de control", "variadores de frecuencia", "scada", "robotica industrial", "lineas de produccion", "neumatica", "instrumentacion industrial", "automatizacion de procesos"] },
      { id: "sistemas_contra_incendio", label: "Sistemas contra incendios", keywords: ["sistema contra incendio", "contra incendios", "deteccion de incendios", "rociadores", "sprinklers", "hidrantes", "bomba contra incendios", "detectores de humo", "alarma de incendio"] },
      { id: "coaching", label: "Coaching", keywords: ["coach", "coaching profesional", "coaching personal", "mentoria", "desarrollo personal"] },
      { id: "mantenimiento_equipo_medico", label: "Mantenimiento de equipo médico", keywords: ["mantenimiento de equipo medico", "equipos medicos", "equipo dental", "sillon dental", "autoclave", "esterilizador", "rayos x dental", "compresor dental", "calibracion de equipo medico", "mantenimiento preventivo de equipo medico", "reparacion de equipo medico", "ingenieria biomedica", "ingeniero biomedico", "ingenieria medica", "electromedicina", "monitor de signos vitales", "microscopio dental"] },
      { id: "venta_equipo_medico_dental", label: "Venta de equipo médico y dental", keywords: ["venta de equipo medico dental", "equipo medico y dental", "equipo dental", "insumos medicos", "insumos dentales", "suministros medicos", "instrumental medico", "instrumental dental", "distribuidor de equipo medico", "unidad dental", "autoclave", "camillas de examinacion"] },
    ],
  },
  {
    id: "salud",
    label: "Salud y bienestar",
    emoji: "🩺",
    items: [
      { id: "entrenamiento_personal", label: "Entrenamiento personal", keywords: ["entrenador", "personal trainer", "fitness", "gym", "ejercicio", "pesas", "crossfit", "fuerza"] },
      { id: "entrenamiento_deportivo", label: "Entrenamiento deportivo", keywords: ["entrenador de futbol", "coach deportivo", "futbol", "natacion", "tenis", "baloncesto", "deporte", "preparador fisico", "atletismo"] },
      { id: "nutricion", label: "Nutrición y dietética", keywords: ["nutricionista", "dietista", "dieta", "alimentacion saludable", "plan de comida", "bajar de peso"] },
      { id: "masajes", label: "Masajes terapéuticos", keywords: ["masajista", "masaje terapeutico", "relajante", "deportivo", "descontracturante", "reflexologia"] },
      { id: "psicologia", label: "Psicología", keywords: ["psicologo", "psicoterapeuta", "psicoterapia", "terapeuta", "salud mental", "terapia", "counseling", "ansiedad", "depresion", "bienestar emocional"] },
      { id: "psiquiatria", label: "Psiquiatría", keywords: ["psiquiatra", "salud mental", "medicacion", "depresion", "ansiedad", "consulta psiquiatrica"] },
      { id: "fisioterapia", label: "Fisioterapia", keywords: ["fisioterapeuta", "rehabilitacion", "terapia fisica", "kinesiologia", "dolor de espalda"] },
      { id: "odontologia", label: "Odontología", keywords: ["dentista", "odontologo", "dientes", "muela", "limpieza dental", "ortodoncia", "endodoncia", "caries", "clinica dental", "consultorio dental"] },
      { id: "ortodoncia", label: "Ortodoncia", keywords: ["ortodoncista", "frenillos", "brackets", "alineadores", "tratamiento dental"] },
      { id: "pediatria", label: "Pediatría", keywords: ["pediatra", "medico de ninos", "salud infantil", "control de nino sano", "vacunas", "bebe"] },
      { id: "optometria", label: "Optometría", keywords: ["optometrista", "examen de la vista", "anteojos", "lentes", "graduacion de lentes", "vision"] },
      { id: "optica_lentes", label: "Óptica y lentes", keywords: ["optica", "lentes", "anteojos", "aros", "lentes de contacto", "graduacion"] },
      { id: "enfermeria", label: "Enfermería", keywords: ["enfermero", "enfermera", "cuidados a domicilio", "inyecciones", "curaciones", "sondas"] },
      { id: "medicina_domicilio", label: "Medicina general", keywords: ["doctor", "medico", "medico general", "consulta medica", "medico a domicilio", "visita medica", "medicina general", "consultorio medico", "clinica medica"] },
      { id: "medico_especialista", label: "Médico especialista", keywords: ["especialista medico", "cirujano", "medico cirujano", "cardiologo", "corazon", "dermatologo", "ginecologo", "internista", "traumatologo", "especialidad medica"] },
      { id: "cardiologia", label: "Cardiología", keywords: ["cardiologo", "corazon", "cardiaco", "electrocardiograma", "ecocardiograma", "arritmia", "holter", "prueba de esfuerzo", "cardiopatia", "infarto", "soplo cardiaco", "marcapasos"] },
      { id: "laboratorio_clinico", label: "Laboratorio clínico", keywords: ["laboratorio", "examenes de sangre", "analisis clinicos", "pruebas medicas", "toma de muestras"] },
      { id: "ambulancias_privadas", label: "Ambulancias privadas", keywords: ["ambulancia", "traslado medico", "emergencia privada", "transporte medico", "paramedico"] },
      { id: "terapia_lenguaje", label: "Terapia del lenguaje", keywords: ["terapeuta del lenguaje", "logopeda", "fonoaudiologo", "lenguaje", "habla", "tartamudez"] },
      { id: "terapia_ocupacional", label: "Terapia ocupacional", keywords: ["terapeuta ocupacional", "terapia ocupacional", "rehabilitacion", "estimulacion", "motora fina"] },
      { id: "podologia", label: "Podología", keywords: ["podologo", "pies", "unas de los pies", "callos", "cuidado de pies", "pie diabetico"] },
      { id: "acupuntura", label: "Acupuntura y medicina alternativa", keywords: ["acupuntura", "medicina alternativa", "medicina china", "agujas", "terapias alternativas", "homeopatia"] },
      { id: "cuidado_adultos", label: "Cuidado de adultos mayores", keywords: ["cuidado de adultos mayores", "anciano", "tercera edad", "acompanante", "cuidador"] },
      { id: "cuidado_discapacidad", label: "Cuidado de personas con discapacidad", keywords: ["cuidador", "discapacidad", "asistente personal", "cuido especial", "necesidades especiales"] },
      { id: "cuidado_infantil", label: "Cuidado infantil y niñera", keywords: ["ninera", "babysitter", "nanny", "canguro", "cuido de ninos", "guarderia en casa"] },
      { id: "veterinaria", label: "Veterinaria", keywords: ["veterinario", "animales", "mascotas", "perros", "gatos", "clinica veterinaria", "consulta veterinaria"] },
      { id: "peluqueria_canina", label: "Peluquería canina y grooming", keywords: ["groomer", "grooming", "bano de mascotas", "estetica canina", "perros", "peluqueria de perros"] },
      { id: "cuido_mascotas", label: "Cuido y paseo de mascotas", keywords: ["pet sitting", "paseo de perros", "dog walker", "cuido de mascotas", "guarderia de perros", "cuidador de mascotas"] },
    ],
  },
  {
    id: "belleza",
    label: "Belleza y estética",
    emoji: "💅",
    items: [
      { id: "belleza", label: "Servicios de belleza", keywords: ["belleza", "estetica", "salon de belleza", "cuidado personal"] },
      { id: "peluqueria", label: "Peluquería y barbería", keywords: ["barbero", "estilista", "corte de pelo", "cabello", "coloracion", "mechas", "peluquero"] },
      { id: "maquillaje", label: "Maquillaje", keywords: ["maquillista", "makeup", "maquillaje artistico", "novia", "maquillaje de noche"] },
      { id: "unhas", label: "Uñas y manicure", keywords: ["nail tech", "manicure", "pedicure", "unas acrilicas", "gel", "nail art", "semipermanente"] },
      { id: "pestanas", label: "Pestañas", keywords: ["extensiones de pestanas", "lifting de pestanas", "lash", "laminated"] },
      { id: "depilacion", label: "Depilación", keywords: ["depiladora", "cera", "laser", "hilo", "sugaring", "depilacion definitiva"] },
      { id: "estetica_facial", label: "Estética facial", keywords: ["esteticista", "limpieza facial", "faciales", "tratamientos de piel", "dermapen", "hidrafacial"] },
      { id: "spa", label: "Spa", keywords: ["spa", "relajacion", "tratamientos corporales", "faciales", "bienestar", "day spa"] },
      { id: "bronceado", label: "Bronceado", keywords: ["autobronceado", "spray tan", "bronceado artificial", "cama de bronceado"] },
    ],
  },
  {
    id: "moda_y_cuidado_personal",
    label: "Moda y cuidado personal",
    emoji: "🧵",
    items: [
      { id: "costura_y_arreglos_de_ropa", label: "Costura y arreglos de ropa", keywords: ["costurera", "sastreria", "sastre", "arreglos de ropa", "ruedos", "ajustes de ropa"] },
      { id: "lavanderia", label: "Lavandería", keywords: ["lavado de ropa", "planchado", "lavaseco", "dry cleaning", "ropa", "edredones"] },
      { id: "zapateria", label: "Zapatería", keywords: ["zapatero", "reparacion de zapatos", "suelas", "tacones", "calzado"] },
      { id: "relojeria", label: "Relojería", keywords: ["relojero", "reparacion de relojes", "bateria de reloj", "relojes"] },
      { id: "joyeria", label: "Joyería", keywords: ["joyero", "reparacion de joyas", "anillos", "cadenas", "oro", "plata"] },
    ],
  },
  {
    id: "educacion",
    label: "Educación y clases",
    emoji: "📚",
    items: [
      { id: "tutorias", label: "Tutorías académicas", keywords: ["tutor", "clases particulares", "apoyo escolar", "reforzamiento", "clases de apoyo", "profe particular"] },
      { id: "idiomas", label: "Clases de inglés", keywords: ["ingles", "english", "english program", "profesor de ingles", "clases de ingles", "English teacher", "learn english"] },
      { id: "clases_frances", label: "Clases de francés", keywords: ["frances", "francés", "profesor de frances", "clases de frances", "learn french", "french teacher"] },
      { id: "clases_portugues", label: "Clases de portugués", keywords: ["portugues", "portugués", "profesor de portugues", "clases de portugues", "learn portuguese", "portuguese teacher"] },
      { id: "clases_mandarin", label: "Clases de mandarín", keywords: ["mandarin", "mandarín", "chino", "profesor de mandarin", "clases de mandarin", "learn mandarin", "mandarin teacher"] },
      { id: "clases_japones", label: "Clases de japonés", keywords: ["japones", "japonés", "profesor de japones", "clases de japones", "learn japanese", "japanese teacher"] },
      { id: "musica", label: "Clases de música", keywords: ["profesor de musica", "guitarra", "piano", "canto", "bateria", "violín", "clases de musica"] },
      { id: "matematicas", label: "Matemáticas y ciencias", keywords: ["matematicas", "fisica", "quimica", "ciencias", "profesor de mate", "algebra", "calculo"] },
      { id: "preparacion_universitaria", label: "Preparación universitaria", keywords: ["preparacion para la UCR", "TEC", "examen de admision", "PICCTT", "admision universitaria"] },
      { id: "clases_manejo", label: "Clases de manejo", keywords: ["conduccion", "licencia", "manejar", "autoescuela", "clase de conducir"] },
      { id: "clases_baile", label: "Clases de baile", keywords: ["baile", "salsa", "bachata", "danza", "coreografia", "academia de baile"] },
      { id: "clases_cocina", label: "Clases de cocina y repostería", keywords: ["chef", "gastronomia", "cocina", "reposteria", "pasteleria", "panaderia"] },
    ],
  },
  {
    id: "transporte",
    label: "Mudanzas y transporte",
    emoji: "🚚",
    items: [
      { id: "mudanzas", label: "Mudanzas", keywords: ["mudanza", "transporte de muebles", "flete", "carga", "camion de mudanza"] },
      { id: "fletes", label: "Fletes y carga", keywords: ["flete", "carga", "transporte de mercancia", "pick up", "camioneta de carga"] },
      { id: "mensajeria", label: "Mensajería y delivery", keywords: ["mensajero", "courier", "entrega", "delivery", "despachos"] },
      { id: "transporte_privado", label: "Transporte privado", keywords: ["taxi", "chofer", "transporte ejecutivo", "traslado privado", "viajes privados"] },
      { id: "alquiler_vehiculos", label: "Alquiler de vehículos", keywords: ["rent a car", "alquiler de carro", "alquiler de autos", "vehiculos", "carro de alquiler"] },
      { id: "transporte_mascotas", label: "Transporte de mascotas", keywords: ["taxi para mascotas", "traslado de animales", "pet taxi"] },
    ],
  },
  {
    id: "eventos",
    label: "Eventos",
    emoji: "🎉",
    items: [
      { id: "fotografia_eventos", label: "Fotografía de eventos", keywords: ["fotografo de bodas", "quinceaneras", "eventos", "fotografia social", "quinceañera"] },
      { id: "videografia", label: "Videografía de eventos", keywords: ["videografo de bodas", "filmacion de eventos", "video de boda", "video social"] },
      { id: "organizacion_eventos", label: "Organización de eventos", keywords: ["organizador de eventos", "event planner", "coordinacion de eventos", "bodas", "fiestas"] },
      { id: "dj_sonido", label: "DJ y sonido", keywords: ["DJ", "musica para eventos", "sonido", "disc jockey", "equipo de sonido"] },
      { id: "chef", label: "Chef privado y cocina", keywords: ["chef privado", "cocina para eventos", "comida por encargo", "cocinero", "gastronomia", "meal prep", "cena privada", "comida a domicilio"] },
      { id: "catering", label: "Catering y banquetes", keywords: ["comida para eventos", "banquetes", "servicio de alimentacion", "lunch", "buffet"] },
      { id: "decoracion", label: "Decoración de eventos", keywords: ["decorador de eventos", "flores", "globos", "ambientacion", "bodas", "decoracion"] },
      { id: "alquiler_mobiliario", label: "Alquiler de mobiliario", keywords: ["mesas", "sillas", "manteleria", "mobiliario para eventos", "alquiler de sillas"] },
      { id: "maestro_ceremonias", label: "Maestro de ceremonias", keywords: ["animador", "presentador", "MC", "moderador", "protocolo"] },
      { id: "floristeria", label: "Floristería", keywords: ["flores", "arreglos florales", "ramos", "decoracion floral", "florista"] },
      { id: "animacion_infantil", label: "Animación infantil", keywords: ["payaso", "pintacaritas", "pinta caritas", "show infantil", "mago", "pinata", "cumpleanos", "shows para ninos"] },
      { id: "bartending", label: "Bartending", keywords: ["bartender", "cocteles", "barra de bebidas", "barman", "cocteleria"] },
    ],
  },
  {
    id: "seguridad",
    label: "Seguridad",
    emoji: "🔐",
    items: [
      { id: "guardas_seguridad", label: "Guardas de seguridad", keywords: ["guarda de seguridad", "vigilante", "seguridad privada", "vigilancia", "condominio"] },
      { id: "alarmas", label: "Instalación de alarmas", keywords: ["alarma de casa", "sistema de seguridad", "sensores", "alarma de robo"] },
      { id: "monitoreo_alarmas", label: "Monitoreo de alarmas", keywords: ["monitoreo", "central de monitoreo", "respuesta de alarmas", "seguridad electronica"] },
      { id: "cercas_electricas", label: "Cercas eléctricas", keywords: ["cerca electrica", "cercado electrico", "seguridad perimetral", "instalacion de cerca"] },
      { id: "cctv", label: "Circuito cerrado CCTV", keywords: ["camaras", "circuito cerrado", "vigilancia", "DVR", "monitoreo"] },
      { id: "control_acceso", label: "Control de acceso", keywords: ["control de acceso", "tarjetas de acceso", "biometria", "lector de huella", "porton"] },
      { id: "investigacion_privada", label: "Investigación privada", keywords: ["investigador privado", "detective privado", "investigacion", "seguimiento", "verificacion"] },
    ],
  },
  {
    id: "automotriz",
    label: "Vehículos y movilidad",
    emoji: "🚗",
    items: [
      { id: "mecanica", label: "Mecánica automotriz", keywords: ["mecanico", "mecanica", "mecanicos", "mecanico automotriz", "taller mecanico", "taller", "pasos de corriente", "paso de corriente", "bateria descargada", "arrancar el carro", "motor", "frenos", "transmision", "aceite", "servicio de auto"] },
      { id: "mecanica_bicicletas", label: "Mecánica de bicicletas", keywords: ["bicicleta", "bicicletas", "bici", "bicis", "cleta", "cletas", "mecanico de bicicletas", "reparacion de bicicletas", "taller de bicicletas", "frenos de bicicleta", "cadena de bicicleta", "llantas de bicicleta", "mountain bike", "ciclismo", "bicycle", "bike", "bike repair", "bicycle repair", "bicycle mechanic", "bike mechanic"] },
      { id: "hojalateria", label: "Hojalatería y pintura de carros", keywords: ["hojalatero", "chapisteria", "enderezado y pintura", "latoneria", "carroceria", "abolladuras", "pintura de carro"] },
      { id: "electricidad_automotriz", label: "Electricidad automotriz", keywords: ["electrico automotriz", "bateria", "alternador", "luces del carro", "alarmas para carro"] },
      { id: "tapiceria_automotriz", label: "Tapicería automotriz", keywords: ["tapicero automotriz", "asientos", "asientos de carro", "tela de carro", "cuero", "interior de carro", "tapizado automotriz", "techo de carro"] },
      { id: "detailing", label: "Detailing de autos", keywords: ["detailing", "pulidura", "encerado", "limpieza profunda de auto", "pulir carro"] },
      { id: "polarizado", label: "Polarizado", keywords: ["polarizado de carros", "polarizar", "lamina solar", "tinte de ventanas"] },
      { id: "cambio_llantas", label: "Cambio de llantas", keywords: ["llantas", "neumaticos", "cambio de caucho", "vulcanizadora", "rin", "goma"] },
      { id: "grua", label: "Servicio de grúa", keywords: ["grua", "remolque", "asistencia en carretera", "traslado de vehiculo", "carro varado"] },
    ],
  },
  {
    id: "turismo",
    label: "Turismo",
    emoji: "🧭",
    items: [
      { id: "agencia_viajes", label: "Agencia de viajes", keywords: ["viajes", "paquetes turisticos", "boletos", "vacaciones", "tour"] },
      { id: "guia_turistico", label: "Guía turístico", keywords: ["guia turistico", "guia local", "tour guide", "excursiones", "recorridos"] },
      { id: "operador_turistico", label: "Operador turístico", keywords: ["operador de tours", "tours", "excursiones", "turismo aventura", "paquetes"] },
      { id: "alquiler_vacacional", label: "Alquiler vacacional", keywords: ["casa de vacaciones", "cabina", "villa", "hospedaje vacacional", "airbnb", "air bnb", "aribnb", "arbnb", "alojamiento", "hospedaje", "renta vacacional"] },
    ],
  },
  {
    id: "comercios",
    label: "Comercios",
    emoji: "🏪",
    items: [
      { id: "restaurantes_comida", label: "Restaurantes y comida", keywords: ["restaurante", "restaurantes", "soda", "sodas", "comida", "almuerzo", "cena", "casado", "comida rapida", "comida a domicilio", "delivery de comida"] },
      { id: "cafeterias", label: "Cafeterías", keywords: ["cafeteria", "cafe", "coffee shop", "desayuno", "meriendas", "pasteles de cafeteria"] },
      // OJO con los ids: `panaderias` (plural) es la PASTELERÍA y `panaderia` (singular) es
      // el PAN. En agosto 2026 el servicio original "Panaderías y reposterías" se dividió;
      // los profesionales que ya estaban hacían queques, así que conservaron su id y el pan
      // se abrió aparte. Renombrar un id habría sacado a esa gente de sus búsquedas.
      { id: "panaderias", label: "Pastelería y repostería", keywords: ["pasteleria", "pastelero", "pastelera", "reposteria", "repostero", "repostera", "queque", "queques", "queque de cumpleanos", "queque de boda", "torta", "tortas", "pastel", "pasteles", "cupcakes", "postres", "bizcocho", "brownies", "reposteria fina"] },
      { id: "panaderia", label: "Panadería", keywords: ["panaderia", "pan", "panadero", "panadera", "pan casero", "pan artesanal", "bolleria", "pan dulce", "baguette", "pan de masa madre"] },
      { id: "farmacias", label: "Farmacias", keywords: ["farmacia", "medicamentos", "recetas", "botica", "medicina", "farmaceutica"] },
      { id: "gasolineras", label: "Gasolineras", keywords: ["gasolinera", "combustible", "gasolina", "diesel", "estacion de servicio", "servicentro"] },
      { id: "supermercados_minisuper", label: "Supermercados y minisúper", keywords: ["supermercado", "super", "minisuper", "pulperia", "abarrotes", "conveniencia"] },
      { id: "ferreterias", label: "Ferreterías", keywords: ["ferreteria", "herramientas", "materiales", "construccion", "pintura", "tornillos"] },
      { id: "papelerias_librerias", label: "Papelerías y librerías", keywords: ["papeleria", "libreria", "utiles", "cuadernos", "impresiones", "fotocopias"] },
      { id: "carnicerias_verdulerias", label: "Carnicerías y verdulerías", keywords: ["carniceria", "verduleria", "frutas", "verduras", "carne", "pollo", "pescaderia"] },
      { id: "tiendas_mascotas", label: "Tiendas de mascotas", keywords: ["tienda de mascotas", "alimento para mascotas", "pet shop", "accesorios para mascotas", "concentrado"] },
    ],
  },
];

/* ─── Flat list of all category items ─── */
type CategorySegmentDefinition = Omit<CategoryGroup, "items"> & {
  labelEn: string;
  iconKey: string;
};

// PRODUCTION catalogue grouping (directory off). While the directory is on, every directory screen groups services with
// the group tree instead (src/lib/directory/group-tree.ts, taxonomy study 2026-12-09); this list and its overrides stay
// for production, the admin, Pro and the forms.
const CATEGORY_SEGMENTS: CategorySegmentDefinition[] = [
  { id: "hogar", label: "Hogar", labelEn: "Home", emoji: "🏠", iconKey: "armchair" },
  { id: "construccion_ingenieria", label: "Construcción", labelEn: "Construction", emoji: "👷", iconKey: "hard-hat" },
  { id: "limpieza", label: "Limpieza", labelEn: "Cleaning", emoji: "🧹", iconKey: "sparkles" },
  // 2026-12-03: "Salud" + "Bienestar" + "Salud y bienestar" (places) are ONE group. The old "bienestar" id still resolves here.
  { id: "salud", label: "Salud y bienestar", labelEn: "Health and wellness", emoji: "🩺", iconKey: "heart" },
  { id: "belleza", label: "Belleza", labelEn: "Beauty & aesthetics", emoji: "✨", iconKey: "star" },
  { id: "moda_y_cuidado_personal", label: "Moda", labelEn: "Fashion", emoji: "👕", iconKey: "shirt" },
  { id: "automotriz", label: "Vehículos y transporte", labelEn: "Vehicles and transport", emoji: "🚗", iconKey: "car" },
  { id: "tecnologia", label: "Tecnología", labelEn: "Technology", emoji: "💻", iconKey: "laptop" },
  { id: "seguridad", label: "Seguridad", labelEn: "Security", emoji: "🛡️", iconKey: "shield" },
  { id: "cuidado", label: "Cuidado", labelEn: "Care", emoji: "🤝", iconKey: "heart-handshake" },
  { id: "profesional", label: "Servicios para negocios", labelEn: "Business services", emoji: "💼", iconKey: "briefcase" },
  { id: "comercios", label: "Comercios", labelEn: "Shops", emoji: "🏪", iconKey: "store" },
  { id: "creatividad", label: "Creatividad", labelEn: "Creative", emoji: "🎨", iconKey: "palette" },
  { id: "eventos", label: "Eventos", labelEn: "Events", emoji: "🎉", iconKey: "calendar-days" },
  { id: "educacion", label: "Educación", labelEn: "Education", emoji: "📚", iconKey: "book-open" },
  { id: "turismo", label: "Turismo", labelEn: "Tourism", emoji: "🧭", iconKey: "map" },
  { id: "mascotas", label: "Mascotas", labelEn: "Pets", emoji: "🐾", iconKey: "paw-print" },
];

const SOURCE_GROUP_SEGMENT_OVERRIDES: Record<string, string> = {
  jardin: "hogar",
  belleza: "belleza",
  moda_y_cuidado_personal: "moda_y_cuidado_personal",
  seguridad: "seguridad",
  restaurantes: "comercios",
  hogar_y_muebles: "hogar",
  restaurantes_comida: "comercios",
  agricultura_y_agroindustria: "agricultura",
  transporte: "automotriz",
  bienestar: "salud",
};

const CATEGORY_SEGMENT_OVERRIDES: Record<string, string> = {
  construccion: "construccion_ingenieria",
  maestro_obras: "construccion_ingenieria",
  remodelacion: "construccion_ingenieria",
  ingenieria_civil: "construccion_ingenieria",
  ingenieria_electrica: "construccion_ingenieria",
  ingenieria_mecanica: "construccion_ingenieria",
  arquitectura: "construccion_ingenieria",
  topografia: "construccion_ingenieria",
  entrenamiento_personal: "salud",
  entrenamiento_deportivo: "salud",
  masajes: "salud",
  acupuntura: "salud",
  coaching: "educacion",
  belleza: "belleza",
  peluqueria: "belleza",
  maquillaje: "belleza",
  unhas: "belleza",
  pestanas: "belleza",
  depilacion: "belleza",
  estetica_facial: "belleza",
  spa: "belleza",
  bronceado: "belleza",
  costura_y_arreglos_de_ropa: "moda_y_cuidado_personal",
  lavanderia: "limpieza",
  sistemas_contra_incendio: "construccion_ingenieria",
  automatizacion_industrial: "construccion_ingenieria",
  floristeria: "comercios",
  venta_equipo_medico_dental: "comercios",
  venta_sistemas_de_sonido: "comercios",
  cuidado_infantil: "cuidado",
  cuidado_adultos: "cuidado",
  cuidado_discapacidad: "cuidado",
  zapateria: "moda_y_cuidado_personal",
  relojeria: "moda_y_cuidado_personal",
  joyeria: "moda_y_cuidado_personal",
  veterinaria: "mascotas",
  peluqueria_canina: "mascotas",
  cuido_mascotas: "mascotas",
  transporte_mascotas: "mascotas",
  marketing_digital: "creatividad",
  diseno: "creatividad",
  publicidad: "creatividad",
  redaccion_contenido: "creatividad",
  fotografia: "creatividad",
  produccion_video: "creatividad",
  diseno_grafico: "creatividad",
  audio_video: "creatividad",
  lavado_vehiculos: "automotriz",
  alarmas: "seguridad",
  monitoreo_alarmas: "seguridad",
  cercas_electricas: "seguridad",
  cctv: "seguridad",
  control_acceso: "seguridad",
  camaras_seguridad: "seguridad",
  guardas_seguridad: "seguridad",
  investigacion_privada: "seguridad",
};

function getCategorySegmentId(itemId: string, sourceGroupId: string): string {
  return CATEGORY_SEGMENT_OVERRIDES[itemId] || SOURCE_GROUP_SEGMENT_OVERRIDES[sourceGroupId] || sourceGroupId;
}

/** Groups of the directory group tree that exist only as database rows (migration 690): kept as they are, never folded
 * by name into a production segment ("Comida y bebida" would otherwise become "comercios"). */
const TREE_ONLY_GROUP_IDS = new Set(["comer", "dinero", "servicios-publicos"]);

function normalizeSegmentGroupId(groupId?: string | null, label?: string | null): string {
  if (groupId && TREE_ONLY_GROUP_IDS.has(groupId)) return groupId;
  const id = normalizeCategoryGroupId(groupId, label);
  if (isOtherCategoryGroup(id, label)) return CUSTOM_GROUP_ID;
  if (SOURCE_GROUP_SEGMENT_OVERRIDES[id]) return SOURCE_GROUP_SEGMENT_OVERRIDES[id];

  const normalized = normalizeText(`${groupId ?? ""} ${label ?? ""}`);
  if (normalized.includes("ingenieria") || normalized.includes("arquitectura") || normalized.includes("topografia")) return "construccion_ingenieria";
  if (normalized.includes("hogar") && (normalized.includes("mueble") || normalized.includes("construccion"))) return "hogar";
  if (normalized.includes("jardin") || normalized.includes("exterior")) return "hogar";
  if (normalized.includes("belleza") || normalized.includes("estetica")) return "belleza";
  if (
    normalized.includes("moda") ||
    normalized.includes("cuidado personal") ||
    normalized.includes("costura") ||
    normalized.includes("lavanderia") ||
    normalized.includes("zapateria") ||
    normalized.includes("relojeria") ||
    normalized.includes("joyeria")
  ) return "moda_y_cuidado_personal";
  if (normalized.includes("restaurante") || normalized.includes("comida") || normalized.includes("farmacia") || normalized.includes("gasolinera") || normalized.includes("comercio")) return "comercios";
  if (normalized.includes("agricultura") || normalized.includes("agroindustria") || normalized === "agro") return "agricultura";
  if (normalized.includes("seguridad")) return "seguridad";
  return id;
}

// A group with no category is never shown (owner 2026-12-09): "Agro" had none, so it is no longer a segment.
export const CATEGORY_GROUPS: CategoryGroup[] = CATEGORY_SEGMENTS.map((segment) => ({
  id: segment.id,
  label: segment.label,
  emoji: segment.emoji,
  items: BASE_CATEGORY_GROUPS.flatMap((group) =>
    group.items
      .filter((item) => getCategorySegmentId(item.id, group.id) === segment.id)
      .map((item) => ({ ...item }))
  ),
})).filter((group) => group.items.length > 0);

export const ALL_CATEGORIES: (CategoryItem & { groupId: string; groupLabel: string })[] =
  CATEGORY_GROUPS.flatMap((g) =>
    g.items.map((item) => ({ ...item, groupId: g.id, groupLabel: g.label }))
  );

/* ─── "Otro" category fallback ─── */
export const OTHER_CATEGORY: CategoryItem = {
  id: "otro",
  label: "Otro servicio",
  keywords: ["otro", "otro servicio", "otra especialidad", "no encontre", "diferente"],
};

/* ─── Admin-approved CUSTOM categories (dynamic overlay) ───────────────────────
   The fixed catalog above is the base. When an admin approves a user's
   "¿No ves tu categoría?" suggestion it becomes a real, selectable/searchable
   category WITHOUT a code deploy: it's stored as an approved `category_suggestions`
   row and loaded at runtime into this registry (client-side, via
   `useCustomCategories`). `searchCategories` + `getCategoryLabel` consult it so an
   approved custom category behaves like any built-in one. Stays empty on the
   server (no fetch) — there `getCategoryLabel` falls back to a clean slug label. */
const CUSTOM_GROUP_ID = "otras";
let CUSTOM_CATEGORIES: (CategoryItem & { groupId: string; groupLabel: string; labelEn?: string })[] = [];
let CATEGORY_CATALOG_OVERRIDES = new Map<string, { label?: string; labelEn?: string; groupId?: string; keywords?: string[]; isHidden?: boolean }>();
let CATEGORY_FEATURE_OVERRIDES = new Map<string, { esSalud?: boolean; supportsVideoconsulta?: boolean; isHidden?: boolean }>();
let CUSTOM_CATEGORY_GROUPS: { id: string; label: string; labelEn?: string; iconKey?: string; sortOrder?: number; isHidden?: boolean }[] = [];
const customListeners = new Set<() => void>();
let version = 0;
/** Another number each time the catalogue is set: what was read with the last one is of no use. */
export const versionDelCatalogo = (): number => version;

export function setCategoryFeatureOverrides(
  list: { id: string; esSalud?: boolean; supportsVideoconsulta?: boolean; isHidden?: boolean }[],
  silencioso = false,
): void {
  version++;
  CATEGORY_FEATURE_OVERRIDES = new Map(
    list
      .filter((c) => c && c.id)
      .map((c) => [c.id, { esSalud: c.esSalud, supportsVideoconsulta: c.supportsVideoconsulta, isHidden: c.isHidden }])
  );
  if (!silencioso) avisarCambioDeCatalogo();
}

/** Avisa a quien esté suscrito al registro. Se llama sola tras cada cambio, y a
 *  mano después de una instalación silenciosa, ya fuera del render. */
export function avisarCambioDeCatalogo(): void {
  customListeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
}

export function setCustomCategories(
  list: { id: string; label: string; labelEn?: string; groupId?: string; keywords?: string[]; esSalud?: boolean; supportsVideoconsulta?: boolean; isHidden?: boolean }[],
  groups: { id: string; label: string; labelEn?: string; iconKey?: string; sortOrder?: number; isHidden?: boolean }[] = [],
  /** Sin avisar a los suscriptores: para instalar el catálogo DURANTE un render
   *  (avisar ahí sería actualizar otros componentes a mitad de un render). */
  silencioso = false,
): void {
  const normalizedGroups = new Map<string, { id: string; label: string; labelEn?: string; iconKey?: string; sortOrder?: number; isHidden?: boolean }>();
  for (const group of groups) {
    if (!group?.id || !group.label || group.isHidden) continue;
    const id = normalizeSegmentGroupId(group.id, group.label);
    if (isOtherCategoryGroup(id, group.label)) continue;
    normalizedGroups.set(id, {
      ...group,
      id,
      iconKey: resolveCategoryGroupIconKey(id, group.label, group.iconKey),
      label: isOtherCategoryGroup(id, group.label) ? "Otras categorías" : repairVisibleText(group.label),
      labelEn: isOtherCategoryGroup(id, group.label) ? "Other categories" : repairVisibleText(group.labelEn),
      sortOrder: isOtherCategoryGroup(id, group.label) ? Number.MAX_SAFE_INTEGER : group.sortOrder,
    });
  }
  CUSTOM_CATEGORY_GROUPS = Array.from(normalizedGroups.values());
  const fixedById = new Map(ALL_CATEGORIES.map((category) => [category.id, category]));
  const fixedIds = new Set(fixedById.keys());
  CATEGORY_CATALOG_OVERRIDES = new Map(
    list
      .filter((c) => c && c.id && !c.isHidden && (c.label || c.labelEn || c.groupId))
      .map((c) => [c.id, {
        label: repairVisibleText(c.label),
        labelEn: repairVisibleText(c.labelEn),
        groupId: fixedById.get(c.id)?.groupId ?? (c.groupId ? normalizeSegmentGroupId(c.groupId) : undefined),
        keywords: c.keywords,
        isHidden: c.isHidden,
      }])
  );
  CUSTOM_CATEGORIES = list
    .filter((c) => c && c.id && c.label && c.groupId && !c.isHidden && !fixedIds.has(c.id))
    .map((c) => {
      const groupId = normalizeSegmentGroupId(c.groupId);
      return {
        id: c.id,
        label: repairVisibleText(c.label),
        labelEn: repairVisibleText(c.labelEn),
        keywords: c.keywords ?? [],
        groupId,
        groupLabel: getCategoryGroupLabel(groupId),
      };
    });
  const mergedFeatureOverrides = new Map(CATEGORY_FEATURE_OVERRIDES);
  for (const c of list) {
    if (!c?.id) continue;
    mergedFeatureOverrides.set(c.id, {
      ...mergedFeatureOverrides.get(c.id),
      esSalud: c.esSalud,
      supportsVideoconsulta: c.supportsVideoconsulta,
      isHidden: c.isHidden,
    });
  }
  CATEGORY_FEATURE_OVERRIDES = mergedFeatureOverrides;
  version++;
  if (!silencioso) avisarCambioDeCatalogo();
}

export function getCustomCategories(): (CategoryItem & { groupId: string; groupLabel: string; labelEn?: string })[] {
  return CUSTOM_CATEGORIES;
}

export function isOtherCategoryGroup(groupId?: string | null, label?: string | null): boolean {
  if (groupId === CUSTOM_GROUP_ID || groupId === "otras_categorias") return true;
  const normalized = normalizeText(`${groupId ?? ""} ${label ?? ""}`).replace(/[^a-z]/g, "");
  return normalized === "otrascategorias" || normalized === "othercategories";
}

export function normalizeCategoryGroupId(groupId?: string | null, label?: string | null): string {
  const id = (groupId || "").trim();
  return isOtherCategoryGroup(id, label) ? CUSTOM_GROUP_ID : id;
}

export function resolveCategoryGroupIconKey(groupId?: string | null, label?: string | null, iconKey?: string | null): string | undefined {
  if (groupId === "salud") return "heart"; // its name now contains "bienestar": one icon for the merged group
  const normalized = normalizeText(`${groupId ?? ""} ${label ?? ""}`);
  if (normalized.includes("construccion") || normalized.includes("ingenieria") || normalized.includes("arquitectura")) return "hard-hat";
  if (normalized.includes("hogar") && normalized.includes("muebles")) return "armchair";
  if (normalized.includes("comerc") || normalized.includes("tienda") || normalized.includes("farmacia") || normalized.includes("gasolinera")) return "store";
  if (normalized.includes("restaurante") || normalized.includes("comida") || normalized.includes("catering")) return "utensils";
  if (normalized.includes("agricultura") || normalized.includes("agroindustria") || normalized.includes("agro")) return "wheat";
  if (normalized.includes("bienestar")) return "heart-handshake";
  if (normalized.includes("fitness") || normalized.includes("gimnasio")) return "dumbbell";
  if (normalized.includes("creativ")) return "palette";
  if (normalized.includes("mascota") || normalized.includes("veterin")) return "paw-print";
  return iconKey || CATEGORY_GROUP_ICON_KEYS[groupId ?? ""] || undefined;
}

export function sortCategoryGroups<T extends { id: string; label?: string; sortOrder?: number }>(groups: T[]): T[] {
  return [...groups].sort((a, b) => {
    const aOther = isOtherCategoryGroup(a.id, a.label);
    const bOther = isOtherCategoryGroup(b.id, b.label);
    if (aOther !== bOther) return aOther ? 1 : -1;
    return (a.sortOrder ?? 100) - (b.sortOrder ?? 100) || (a.label ?? "").localeCompare(b.label ?? "");
  });
}

export function getAllCategoryGroups(): { id: string; label: string; labelEn?: string; iconKey?: string; sortOrder?: number }[] {
  const fixed = CATEGORY_GROUPS.map((group, index) => ({
    id: group.id,
    label: group.label,
    labelEn: CATEGORY_GROUP_LABELS_EN[group.id],
    iconKey: resolveCategoryGroupIconKey(group.id, group.label, CATEGORY_GROUP_ICON_KEYS[group.id]),
    sortOrder: (index + 1) * 10,
  }));
  const fixedIds = new Set(fixed.map((group) => group.id));
  // A database group with no category is not listed (2026-12-09: the group-tree groups comer, dinero and
  // servicios-publicos exist in the table for the admin before any category is filed there; migration 690).
  const usedGroupIds = new Set([
    ...CUSTOM_CATEGORIES.map((category) => category.groupId),
    ...Array.from(CATEGORY_CATALOG_OVERRIDES.values()).map((override) => override.groupId),
  ]);
  const custom = CUSTOM_CATEGORY_GROUPS.filter((group) => !fixedIds.has(group.id) && usedGroupIds.has(group.id));
  const knownIds = new Set([...fixedIds, ...custom.map((group) => group.id)]);
  const missingGroups = Array.from(
    new Set([
      ...CUSTOM_CATEGORIES.map((category) => category.groupId),
      ...Array.from(CATEGORY_CATALOG_OVERRIDES.values()).map((override) => override.groupId).filter(Boolean),
    ])
  )
    .map((id) => normalizeSegmentGroupId(id))
    .filter((id): id is string => typeof id === "string" && !!id && !knownIds.has(id) && !isOtherCategoryGroup(id))
    .map((id) => ({
      id,
      label: getCategoryGroupLabel(id),
      labelEn: getCategoryGroupLabel(id, "en"),
      sortOrder: isOtherCategoryGroup(id) ? Number.MAX_SAFE_INTEGER : 100,
    }));
  return sortCategoryGroups([...fixed, ...custom, ...missingGroups]);
}

/** Subscribe to custom-category registry changes (used by the client hook). */
export function subscribeCustomCategories(fn: () => void): () => void {
  customListeners.add(fn);
  return () => { customListeners.delete(fn); };
}

/** The full catalog = fixed taxonomy + admin-approved custom categories. */
export function getAllCategories(): (CategoryItem & { groupId: string; groupLabel: string })[] {
  const fixed = ALL_CATEGORIES
    .filter((category) => CATEGORY_FEATURE_OVERRIDES.get(category.id)?.isHidden !== true && CATEGORY_CATALOG_OVERRIDES.get(category.id)?.isHidden !== true)
    .map((category) => {
      const override = CATEGORY_CATALOG_OVERRIDES.get(category.id);
      const groupId = override?.groupId || category.groupId;
      return {
        ...category,
        label: (() => {
          const repairedOverride = repairVisibleText(override?.label);
          return repairedOverride && !hasBrokenVisibleText(repairedOverride)
            ? repairedOverride
            : category.label;
        })(),
        keywords: override?.keywords ?? category.keywords,
        groupId,
        groupLabel: getCategoryGroupLabel(groupId),
      };
    });
  const catalog = CUSTOM_CATEGORIES.length
    ? [...fixed, ...CUSTOM_CATEGORIES.map((category) => ({
        ...category,
        label: repairVisibleText(category.label),
        labelEn: repairVisibleText(category.labelEn),
        groupLabel: repairVisibleText(category.groupLabel),
      }))]
    : fixed;
  return catalog.map((category) => ({
    ...category,
    keywords: [...new Set([...category.keywords, ...(SERVICE_SEARCH_ALIASES[category.id] ?? [])])],
  }));
}

/* ─── Normalize text for accent-insensitive comparison ─── */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/* ─── Canonical category ID from a name ───
   The ONE way to turn a category name into an id, so generated ids are consistent
   everywhere (e.g. the "¿No ves tu categoría?" suggestion → approval flow). It's
   the name lowercased with words joined by underscores, accents stripped and any
   other char dropped — e.g. "Plomería" → "plomeria", "Amor bueno" → "amor_bueno".
   NO prefix (the old `sg_` was a leftover "suggestion" tag). Falls back to
   "categoria" if the name has no usable characters. */
const ENGLISH_SERVICE_TERMS: Record<string, string> = {
  abogado: "Lawyer",
  abogados: "Lawyers",
  acupuntura: "Acupuncture",
  agencia: "Agency",
  aire: "Air",
  alquiler: "Rental",
  alarmas: "Alarms",
  ambiental: "Environmental",
  ambulancias: "Ambulances",
  arquitectura: "Architecture",
  asesoria: "Advisory",
  auditoria: "Auditing",
  automotriz: "Auto",
  avaluos: "Appraisals",
  baile: "Dance",
  belleza: "Beauty",
  bombas: "Pumps",
  calentadores: "Water heaters",
  camaras: "Cameras",
  cardiologia: "Cardiology",
  carpinteria: "Carpentry",
  catering: "Catering",
  clases: "Classes",
  cocina: "Cooking",
  computadoras: "Computers",
  construccion: "Construction",
  consultoria: "Consulting",
  contabilidad: "Accounting",
  corredor: "Broker",
  costura: "Sewing",
  cuidado: "Care",
  decoracion: "Decoration",
  depilacion: "Hair removal",
  desarrollo: "Development",
  diseno: "Design",
  electrica: "Electrical",
  electricas: "Electrical",
  electricidad: "Electrical",
  enfermeria: "Nursing",
  eventos: "Events",
  financiera: "Financial",
  fisioterapia: "Physical therapy",
  floristeria: "Florist",
  fotografia: "Photography",
  fumigacion: "Pest control",
  gas: "Gas",
  gestoria: "Errand services",
  grafico: "Graphic",
  grua: "Tow truck",
  hogar: "Home",
  impermeabilizacion: "Waterproofing",
  investigacion: "Investigation",
  infantil: "Childcare",
  ingenieria: "Engineering",
  jardin: "Garden",
  jardineria: "Gardening",
  joyeria: "Jewelry",
  lavanderia: "Laundry",
  legal: "Legal",
  limpieza: "Cleaning",
  maquillaje: "Makeup",
  mecanica: "Mechanical",
  masajes: "Massage",
  medicina: "Medicine",
  medico: "Medical",
  mensajeria: "Courier",
  mobiliario: "Furniture",
  monitoreo: "Monitoring",
  movil: "Mobile",
  notaria: "Notary",
  nutricion: "Nutrition",
  odontologia: "Dentistry",
  optica: "Optical",
  ortodoncia: "Orthodontics",
  pediatria: "Pediatrics",
  peluqueria: "Hair salon",
  pintura: "Painting",
  piscinas: "Pools",
  plomeria: "Plumbing",
  podologia: "Podiatry",
  psicologia: "Psychology",
  reparacion: "Repair",
  seguridad: "Security",
  servicio: "Service",
  seguros: "Insurance",
  soporte: "Support",
  spa: "Spa",
  tecnico: "Tech",
  terapia: "Therapy",
  tributaria: "Tax",
  transporte: "Transport",
  turismo: "Tourism",
  veterinaria: "Veterinary",
  viajes: "Travel",
  video: "Video",
  web: "Web",
};

const ENGLISH_SERVICE_PHRASES: Record<string, string> = {
  "aire acondicionado": "Air conditioning",
  "alarmas de seguridad": "Security alarms",
  "alquiler de vehiculos": "Vehicle rental",
  "alquiler vacacional": "Vacation rental",
  "ambulancias privadas": "Private ambulances",
  "asesoria financiera": "Financial advisory",
  "asesoria tributaria": "Tax advisory",
  "bombas de agua": "Water pumps",
  "camaras de seguridad": "Security cameras",
  "capacitacion empresarial": "Business training",
  "cercas electricas": "Electric fences",
  "belleza y estetica": "Beauty & aesthetics",
  "servicios de belleza": "Beauty services",
  "clases de cocina": "Cooking classes",
  "clases de manejo": "Driving lessons",
  "clases de baile": "Dance classes",
  "clases de musica": "Music lessons",
  "consultoria empresarial": "Business consulting",
  "control de acceso": "Access control",
  "control de plagas": "Pest control",
  "corredor de seguros": "Insurance broker",
  "costura y arreglos de ropa": "Sewing and clothing alterations",
  "cuidado de adultos": "Adult care",
  "cuidado de adultos mayores": "Senior care",
  "cuidado infantil": "Childcare",
  "desarrollo de apps moviles": "Mobile app development",
  "desarrollo web": "Web development",
  "diseno de apps": "App design",
  "diseno grafico": "Graphic design",
  "electricidad automotriz": "Auto electrical",
  "guia turistico": "Tour guide",
  "fotografia de eventos": "Event photography",
  "ingenieria electrica": "Electrical engineering",
  "ingenieria mecanica": "Mechanical engineering",
  "investigacion privada": "Private investigation",
  "laboratorio clinico": "Clinical laboratory",
  "limpieza de alfombras": "Carpet cleaning",
  "limpieza de casas": "House cleaning",
  "lavado de muebles": "Upholstery cleaning",
  "limpieza de oficinas": "Office cleaning",
  "limpieza de piscinas": "Pool cleaning",
  "limpieza del hogar": "Home cleaning",
  "limpieza post construccion": "Post-construction cleaning",
  "maestro de ceremonias": "Master of ceremonies",
  "maestro de obras": "Construction foreman",
  "mecanica de bicicletas": "Bicycle repair",
  "mecanica automotriz": "Auto mechanics",
  "medicina general": "General medicine",
  "medico especialista": "Medical specialist",
  "mensajeria express": "Express courier",
  "monitoreo de alarmas": "Alarm monitoring",
  "optica y lentes": "Optical store and lenses",
  "organizacion de eventos": "Event planning",
  "preparacion universitaria": "College prep",
  "produccion de video": "Video production",
  "redes e internet": "Networking and internet",
  "redes internet": "Networking and internet",
  "reparacion de celulares": "Phone repair",
  "reparacion de computadoras": "Computer repair",
  "reparacion de impresoras": "Printer repair",
  "redaccion de contenido": "Content writing",
  "servicio tecnico": "Technical support",
  "servicio de grua": "Tow truck service",
  "soporte tecnico": "Tech support",
  "tecnologia ti": "IT",
  "transporte privado": "Private transportation",
  "transporte de mascotas": "Pet transport",
  "venta de computadoras": "Computer sales",
  "venta de componentes": "Computer parts sales",
};

const ENGLISH_CONNECTORS: Record<string, string> = {
  con: "with",
  contra: "against",
  de: "of",
  del: "of",
  e: "and",
  en: "in",
  para: "for",
  por: "by",
  y: "and",
};

export function autoEnglishCategoryLabel(label: string): string {
  const normalized = normalizeText(label)
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const phrase = ENGLISH_SERVICE_PHRASES[normalized];
  if (phrase) return phrase;

  const translated = label
    .trim()
    .split(/\s+/)
    .map((word) => {
      const clean = normalizeText(word).replace(/[^a-z0-9]/g, "");
      const connector = ENGLISH_CONNECTORS[clean];
      if (connector) return connector;
      const match = ENGLISH_SERVICE_TERMS[clean];
      if (match) return match;
      const raw = word.replace(/[^\p{L}\p{N}]/gu, "");
      return raw ? raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase() : "";
    })
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return translated || label;
}

export function slugifyCategory(name: string): string {
  const slug = (name ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // strip accents/diacritics
    .replace(/[^a-z0-9]+/g, "_")      // any run of non-alphanumerics → one underscore
    .replace(/^_+|_+$/g, "")          // trim leading/trailing underscores
    .slice(0, 40)
    .replace(/_+$/g, "");             // re-trim if slice cut mid-underscore
  return slug || "categoria";
}

export function searchTextScore(term: string, query: string, exact: number, starts: number, contains: number): number {
  const q = normalizeText(query.trim());
  if (!q) return 0;
  const normalized = normalizeText(term);
  if (!normalized) return 0;
  if (normalized === q) return exact;
  if (normalized.startsWith(q)) return starts;

  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (tokens.some((token) => token === q || token.startsWith(q))) return starts;

  const slashParts = normalized.split(/\s*[/-]\s*/).filter(Boolean);
  if (slashParts.some((part) => part === q || part.startsWith(q))) return starts;

  if (q.includes(" ") && normalized.includes(q)) return contains;
  if (normalized.includes(` ${q} `) || normalized.endsWith(` ${q}`)) return contains;

  return 0;
}

function damerauLevenshteinDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const matrix = Array.from({ length: rows }, () => Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i += 1) matrix[i][0] = i;
  for (let j = 0; j < cols; j += 1) matrix[0][j] = j;

  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        matrix[i][j] = Math.min(matrix[i][j], matrix[i - 2][j - 2] + 1);
      }
    }
  }
  return matrix[a.length][b.length];
}

function searchTypoScore(term: string, query: string, score: number): number {
  const queryWords = normalizeText(query).split(/[^a-z0-9]+/).filter((word) => word.length >= 5);
  if (queryWords.length !== 1) return 0;
  const termWords = normalizeText(term).split(/[^a-z0-9]+/).filter((word) => word.length >= 5);
  const queryWord = queryWords[0];
  return termWords.some((word) => {
    const lengthGap = Math.abs(word.length - queryWord.length);
    if (lengthGap > 2) return false;
    const maxDistance = Math.min(word.length, queryWord.length) >= 7 ? 2 : 1;
    return damerauLevenshteinDistance(word, queryWord) <= maxDistance;
  }) ? score : 0;
}

const SEARCH_WORD_SUFFIX_GROUPS = [
  ["eria", "ero", "era", "eros", "eras"],
  ["aria", "ario", "arias", "arios"],
  ["ologia", "ologo", "ologa", "ologos", "ologas"],
  ["ografia", "ografo", "ografa", "ografos", "ografas"],
  ["ica", "ico", "icas", "icos"],
] as const;

function singularSearchWord(word: string): string {
  if (word.length >= 6 && word.endsWith("es")) return word.slice(0, -2);
  if (word.length >= 5 && word.endsWith("s")) return word.slice(0, -1);
  return word;
}

function searchWordRoots(word: string): Set<string> {
  const normalized = normalizeText(word).replace(/[^a-z0-9]/g, "");
  const variants = new Set([normalized, singularSearchWord(normalized)]);
  const roots = new Set<string>();
  for (const variant of variants) {
    if (variant.length >= 3) roots.add(variant);

    for (const suffixes of SEARCH_WORD_SUFFIX_GROUPS) {
      for (const suffix of suffixes) {
        if (!variant.endsWith(suffix)) continue;
        const root = variant.slice(0, -suffix.length);
        if (root.length >= 3) roots.add(root);
      }
    }
  }
  return roots;
}

function searchMorphologyScore(term: string, query: string, score: number): number {
  const queryWords = normalizeText(query).split(/[^a-z0-9]+/).filter((word) => word.length >= 4);
  const termWords = normalizeText(term).split(/[^a-z0-9]+/).filter((word) => word.length >= 4);
  if (queryWords.length !== 1 || termWords.length === 0) return 0;

  const queryRoots = searchWordRoots(queryWords[0]);
  return termWords.some((word) => {
    const termRoots = searchWordRoots(word);
    return [...queryRoots].some((root) => termRoots.has(root));
  }) ? score : 0;
}

/** Literal service names outrank synonyms, including an exact synonym of a
 * different service. Keep typo/morphology matches below exact keywords. */
export function categoryLabelSearchScore(
  item: CategoryItem,
  query: string,
  locale?: string,
): number {
  return Math.max(0, ...[getCategoryLabel(item.id, locale), item.label]
    .filter(Boolean)
    .map((label) => searchTextScore(label, query, 120, 115, 112)));
}

/* ─── Fuzzy search across all categories (fixed + custom) by label + keywords ─── */
export function categorySearchScore(
  item: CategoryItem & { groupId: string; groupLabel: string },
  query: string,
  locale?: string,
): number {
  const q = normalizeText(query.trim());
  if (!q) return 0;
  const serviceLabels = [getCategoryLabel(item.id, locale), item.label].filter(Boolean);
  const groupLabels = [item.groupLabel, getCategoryGroupLabel(item.groupId), getCategoryGroupLabel(item.groupId, locale)].filter(Boolean);
  const serviceScore = Math.max(categoryLabelSearchScore(item, q, locale), ...serviceLabels.map((term) => Math.max(
    searchMorphologyScore(term, q, 82),
    searchTypoScore(term, q, 76),
  )));
  const keywordScore = Math.max(0, ...item.keywords.map((term) => Math.max(
    searchTextScore(term, q, 110, 45, 28),
    searchMorphologyScore(term, q, 68),
    searchTypoScore(term, q, 72),
  )));
  const groupScore = Math.max(0, ...groupLabels.map((term) => searchTextScore(term, q, 38, 28, 18)));
  return Math.max(serviceScore, keywordScore, groupScore);
}

export function searchCategories(query: string, locale?: string): (CategoryItem & { groupId: string; groupLabel: string })[] {
  const pool = getAllCategories();
  if (!query.trim()) return pool;
  return pool
    .map((item, index) => ({ item, index, score: categorySearchScore(ALL_ROUND_TRADES.includes(item.id) ? { ...item, keywords: [...item.keywords, ...ALL_ROUND] } : item, query, locale) }))
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((match) => match.item);
}

const NATURAL_QUERY_ALIASES: Record<string, string[]> = {
  limpieza: ["limpieza", "limpiar mi casa", "limpiar casa", "limpiar el hogar", "limpieza de mi casa", "asear mi casa", "servicio domestico", "clean my house", "clean my home", "house cleaned", "home cleaned"],
  limpieza_oficinas: ["limpiar oficina", "limpieza de oficina", "aseo de oficina", "limpiar local"],
  plomeria: ["arreglar fuga", "tengo una fuga", "arreglar tubo", "tuberia reventada", "se revento una tuberia", "revento una tuberia", "destapar inodoro", "destapar caneria", "arreglar lavamanos", "fix a water leak", "fix leak", "burst pipe", "water leak", "clogged toilet"],
  electricidad: ["arreglar luz", "poner enchufe", "instalar toma", "problema electrico", "se fue la luz", "no tengo luz en media casa", "cambiar breaker", "electricista", "electrician"],
  pintura: ["pintar mi casa", "pintar cuarto", "pintar pared", "pintar sala", "paint my house", "paint my living room", "paint a room"],
  jardineria: ["cortar zacate", "cortar el zacate", "arreglar jardin", "limpiar jardin", "mantenimiento jardin"],
  mudanzas: ["mudarme", "hacer mudanza", "mover muebles", "necesito mudanza"],
  lavado_muebles: ["lavar sillon", "lavar sillones", "limpiar sofa", "lavar colchon", "lavado de muebles"],
  reparacion_computadoras: ["arreglar computadora", "arreglar laptop", "mi computadora no enciende", "reparar pc", "reparar laptop", "repair my laptop", "fix my laptop", "repair computer", "fix computer"],
  reparacion_celulares: ["arreglar celular", "pantalla quebrada", "cambiar pantalla", "reparar telefono", "mi celular no carga", "my phone screen is broken", "phone screen is broken"],
  reparacion_impresoras: ["arreglar impresora", "mantenimiento impresora", "impresora atascada", "cambiar toner"],
  bombas_agua: ["sistemas de bombeo", "sistema de bombeo", "estacion de bombeo", "necesito una bomba de agua"],
  tiendas_mascotas: ["alimento para mascotas", "comida para perro", "comida para gato", "donde comprar concentrado"],
  cardiologia: ["cardiologo", "ver un cardiologo", "especialista del corazon", "me hacen un electrocardiograma", "revisar el corazon", "cardiologist", "heart specialist"],
  mantenimiento_equipo_medico: ["reparar equipo medico", "arreglar equipo medico", "reparar sillon dental", "arreglar autoclave", "calibrar equipo medico", "mantenimiento de equipo dental", "tecnico de equipo medico", "ingeniero biomedico", "repair medical equipment", "dental chair repair", "service medical equipment"],
  venta_equipo_medico_dental: ["comprar equipo medico", "comprar equipo dental", "donde comprar un autoclave", "vender equipo medico", "buy medical equipment", "dental equipment supplier"],
  redes_internet: [
    "redes",
    "especialista en redes",
    "profesional en redes",
    "tecnico en redes",
    "ingeniero de redes",
    "network specialist",
    "network technician",
    "arreglar wifi",
    "mejorar internet",
    "instalar router",
    "poner internet",
    "problemas de wifi",
  ],
  ciberseguridad: ["seguridad informatica", "proteger datos", "auditoria seguridad", "hacking etico"],
  cuidado_infantil: ["cuidar ninos", "cuidar mi hijo", "necesito ninera", "buscar ninera"],
  cuidado_adultos: ["cuidar adulto mayor", "cuidado para adulto mayor", "acompanar adulto mayor", "care for an older adult", "elderly care", "senior care"],
  veterinaria: ["llevar mascota al doctor", "doctor para perro", "doctor para gato", "veterinario para mascota", "veterinario a domicilio", "veterinarian", "veterinarian at home"],
  peluqueria_canina: ["banar perro", "cortar pelo perro", "grooming perro"],
  medicina_domicilio: ["doctor a domicilio", "medico a domicilio", "consulta medica"],
  medico_especialista: ["medico especialista", "especialista medico", "medico cirujano", "cirujano", "necesito un cirujano", "dermatologo", "ginecologo", "cardiologo", "traumatologo"],
  psiquiatria: ["psiquiatra", "consulta psiquiatrica", "medico salud mental"],
  laboratorio_clinico: ["examen de sangre", "laboratorio de sangre", "pruebas de laboratorio", "toma de muestras"],
  ambulancias_privadas: ["ambulancia privada", "traslado medico", "ocupo ambulancia"],
  fisioterapia: ["terapia fisica", "dolor de espalda", "fisioterapeuta", "necesito un fisioterapeuta", "physiotherapist", "physical therapist"],
  psicologia: ["necesito psicologo", "terapia psicologica", "hablar con psicologo", "psicologo en linea", "psychologist", "online psychologist"],
  contabilidad: ["contador", "contabilidad para mi negocio", "contabilidad negocio", "ayuda contable", "accountant", "accounting for my business"],
  traduccion: ["traducir contrato", "traducir documento", "traducir al ingles", "traducir al español", "traductor", "interprete", "translate a contract", "translate a document", "translator", "interpreter"],
  legal: ["abogado", "asesoria legal", "servicios legales", "liberar hipoteca", "liberar hipoteca de carro", "cancelar hipoteca de carro", "levantar hipoteca de carro", "liberar prenda", "cancelar prenda", "cancelacion de prenda", "tramite legal de vehiculo", "registro nacional carro", "abogado para tramite", "lawyer", "attorney", "legal advice", "i need a lawyer"],
  notaria: ["notario publico", "autenticar documento", "hacer escritura", "traspaso de propiedad"],
  asesoria_tributaria: ["ayuda con hacienda", "declaracion de renta", "declaracion de iva", "impuestos"],
  corredor_seguros: ["corredor de seguros", "comprar seguro", "poliza", "seguro medico", "seguro de carro"],
  clases_manejo: ["aprender a manejar", "clases de conducir", "clases de manejo"],
  clases_baile: ["aprender a bailar", "clases de salsa", "clases de bachata", "academia de baile"],
  idiomas: ["i want to learn english", "learn english"],
  clases_frances: ["i want to learn french", "learn french"],
  clases_portugues: ["i want to learn portuguese", "learn portuguese"],
  clases_mandarin: ["i want to learn mandarin", "learn mandarin", "learn chinese"],
  clases_japones: ["i want to learn japanese", "learn japanese"],
  tutorias: ["clases particulares", "ayuda con tareas", "tutor para mi hijo"],
  costura_y_arreglos_de_ropa: ["hacer ruedo", "arreglar pantalon", "costurera", "sastre", "ajustar vestido", "arreglos de ropa"],
  lavanderia: ["lavar ropa", "planchado", "lavaseco", "lavar edredon"],
  diseno: ["diseño arte", "diseno arte", "diseño y arte", "diseno y arte", "diseño / arte", "necesito diseño", "necesito arte", "arte digital", "ilustracion", "ilustración", "artista", "diseñador"],
  fotografia: ["tomar fotos profesionales", "sesion de fotos", "fotografo profesional"],
  fotografia_eventos: ["fotografo para boda", "fotografo para evento", "fotos de quinceanos", "i need a photographer for my wedding", "photographer for my wedding"],
  organizacion_eventos: ["organizar boda", "organizar fiesta", "event planner", "coordinador de eventos"],
  dj_sonido: ["musica para fiesta", "dj para fiesta", "sonido para evento", "dj for a party", "sound for event"],
  catering: ["comida para evento", "comida para fiesta", "banquete para evento"],
  mecanica: ["arreglar carro", "mecanico para carro", "mecanico en atenas", "revisar motor", "cambio de aceite", "mechanic", "mechanic in atenas", "my car will not start", "car will not start"],
  mecanica_bicicletas: ["arreglar bicicleta", "reparar bici", "mecanico de bicicletas", "taller de bicicletas", "arreglar cleta"],
  grua: [
    "ocupo grua",
    "carro varado",
    "carro quedo varado",
    "carro quedo botado",
    "el carro quedo botado",
    "remolcar carro",
    "asistencia en carretera",
  ],
  polarizado: ["polarizar carro", "poner polarizado", "lamina solar carro"],
  detailing: ["pulir el carro", "quiero pulir el carro", "pulir carro", "encerar el carro", "detallado de carro"],
  aire_acondicionado: ["arreglar aire acondicionado", "instalar aire acondicionado", "mantenimiento de aire"],
  soporte_tecnico: ["la compu no conecta"],
  fumigacion: ["hay cucarachas en la cocina"],
  herreria: ["quiero rejas para la casa"],
  arquitectura: ["necesito planos para construir"],
  desarrollo_web: ["i need a website for my business"],
};

export const NATURAL_SERVICE_SCENARIOS: Record<string, string[]> = {
  plomeria: ["se me sale agua debajo del lavamanos"],
  electricidad: ["quiero poner luces nuevas en la cocina"],
  pintura: ["la sala necesita otro color"],
  carpinteria: ["necesito un mueble de madera a la medida"],
  ebanisteria: ["quiero muebles finos para la oficina"],
  techos: ["se mete agua cuando llueve"],
  pisos: ["quiero cambiar la ceramica del apartamento"],
  impermeabilizacion: ["tengo humedad en la pared y quiero sellarla"],
  fumigacion: ["hay cucarachas en la casa"],
  cerrajeria: ["me quede afuera y no abre la puerta"],
  aire_acondicionado: ["el cuarto no enfria"],
  calentadores: ["la ducha ya no calienta"],
  bombas_agua: ["no sube agua al tanque"],
  ventanas_puertas: ["quiero cambiar puertas corredizas"],
  vidrieria: ["se quebro un vidrio grande"],
  soldadura: ["necesito unir unas piezas de metal"],
  herreria: ["quiero rejas para la ventana"],
  gypsum: ["quiero dividir un cuarto con pared liviana"],
  servicio_gas: ["la cocina de gas no prende bien"],
  reparacion_electrodomesticos: ["la lavadora dejo de funcionar"],
  cardiologia: ["necesito un especialista del corazon"],
  cortinas_y_persianas: ["quiero poner cortinas nuevas en la sala"],
  reparacion_de_plantas_electricas: ["la planta electrica no arranca cuando se va la luz"],
  electromecanica: ["se quemo el motor electrico de la maquina"],
  automatizacion_industrial: ["necesito automatizar una linea de produccion"],
  sistemas_contra_incendio: ["hay que instalar rociadores contra incendios en la bodega"],
  venta_sistemas_de_sonido: ["quiero un sistema de sonido para el local"],
  mantenimiento_equipo_medico: ["el sillon dental de la clinica dejo de funcionar"],
  venta_equipo_medico_dental: ["quiero equipar un consultorio dental nuevo"],
  jardineria: ["el patio esta lleno de zacate alto"],
  poda_arboles: ["las ramas estan pegando al techo"],
  paisajismo: ["quiero que el jardin se vea bonito y disenado"],
  limpieza_piscinas: ["el agua de la piscina esta verde"],
  riego_automatizado: ["quiero aspersores automaticos"],
  control_plagas: ["hay hormigueros en el patio"],
  alarmas: ["quiero sensores contra robos"],
  monitoreo_alarmas: ["necesito que vigilen la alarma"],
  cercas_electricas: ["quiero poner electricidad en la cerca"],
  construccion: ["quiero levantar una pared nueva"],
  maestro_obras: ["necesito alguien que supervise la obra"],
  remodelacion: ["quiero cambiar la cocina y el bano"],
  ingenieria_civil: ["necesito calculos y planos estructurales"],
  ingenieria_electrica: ["necesito planos electricos"],
  ingenieria_mecanica: ["ocupo revisar ventilacion y equipos mecanicos"],
  arquitectura: ["quiero disenar mi casa antes de construir"],
  topografia: ["necesito medir un terreno"],
  limpieza: [
    "la casa ocupa aseo general",
    "mi casa esta muy sucia necesito limpiarla",
    "la casa esta muy sucia",
  ],
  limpieza_oficinas: ["la oficina queda sucia todos los dias"],
  desinfeccion: ["quiero sanitizar el local"],
  lavado_alfombras: ["la alfombra tiene manchas"],
  lavado_muebles: ["el sofa tiene manchas"],
  limpieza_post_construccion: ["termino la obra y quedo polvo por todo lado"],
  nutricion: ["quiero comer mejor y bajar grasa"],
  psicologia: ["necesito hablar con alguien por ansiedad"],
  psiquiatria: ["creo que necesito medicina para ansiedad"],
  fisioterapia: ["me duele la rodilla despues de correr"],
  odontologia: ["me duele una muela"],
  ortodoncia: ["quiero enderezarme los dientes"],
  pediatria: ["mi bebe necesita control medico"],
  optometria: ["veo borroso y necesito revisar la vista"],
  optica_lentes: ["necesito comprar lentes graduados"],
  enfermeria: ["ocupo que me pongan una inyeccion"],
  medicina_domicilio: ["me siento enfermo y quiero consulta general"],
  medico_especialista: ["tengo una mancha en la piel"],
  laboratorio_clinico: ["ocupo examenes de sangre"],
  ambulancias_privadas: ["necesito trasladar un paciente"],
  terapia_lenguaje: ["mi hijo no pronuncia bien"],
  terapia_ocupacional: ["mi hijo necesita ayuda con motora fina"],
  podologia: ["tengo callos en los pies"],
  cuidado_adultos: ["mi abuelita necesita compania y ayuda"],
  cuidado_discapacidad: ["necesito apoyo para una persona con discapacidad"],
  cuidado_infantil: ["ocupo que cuiden a mi hijo unas horas"],
  coaching: ["quiero mejorar metas y habitos"],
  entrenamiento_personal: ["ocupo entrenar para ponerme fuerte"],
  entrenamiento_deportivo: ["quiero mejorar para jugar futbol"],
  masajes: ["tengo la espalda contracturada"],
  acupuntura: ["quiero terapia con agujas"],
  belleza: ["quiero arreglarme para una fiesta"],
  peluqueria: ["ocupo cortarme el pelo"],
  maquillaje: ["quiero maquillaje para una boda"],
  unhas: ["quiero hacerme acrilicas"],
  pestanas: ["quiero extensiones en los ojos"],
  depilacion: ["quiero quitarme vello"],
  estetica_facial: ["quiero limpieza facial"],
  spa: ["quiero un dia de relajacion"],
  bronceado: ["quiero verme mas bronceada"],
  costura_y_arreglos_de_ropa: ["el pantalon me queda largo"],
  lavanderia: ["tengo mucha ropa para lavar y planchar"],
  zapateria: ["se despego la suela del zapato"],
  relojeria: ["mi reloj se detuvo"],
  joyeria: ["se rompio una cadena de oro"],
  lavado_vehiculos: ["el carro esta muy sucio"],
  mudanzas: ["me cambio de apartamento"],
  fletes: ["ocupo llevar una cama a otra provincia"],
  mensajeria: ["necesito enviar un paquete hoy"],
  transporte_privado: ["ocupo que me lleven al aeropuerto"],
  alquiler_vehiculos: ["quiero alquilar un carro"],
  mecanica: ["el carro hace un ruido en el motor"],
  mecanica_bicicletas: ["la bicicleta no frena"],
  hojalateria: ["choque y se dano la lata"],
  electricidad_automotriz: ["el carro no enciende por algo electrico"],
  tapiceria: ["quiero retapizar un sillon"],
  tapiceria_automotriz: ["quiero retapizar los asientos del carro"],
  detailing: ["quiero pulir y dejar bonito el carro"],
  polarizado: ["quiero poner lamina oscura a los vidrios"],
  cambio_llantas: ["se me poncho una llanta"],
  grua: ["el carro quedo varado"],
  tecnologia: ["ocupo ayuda con computadoras del negocio"],
  reparacion_computadoras: ["la laptop esta lentisima"],
  redes_internet: ["el wifi no llega al cuarto"],
  camaras_seguridad: ["quiero ver mi casa desde el celular"],
  domotica: ["quiero controlar luces desde el telefono"],
  desarrollo_web: ["necesito una pagina para mi negocio"],
  diseno_apps: ["quiero una app para clientes"],
  soporte_tecnico: ["la compu de la oficina no conecta"],
  ciberseguridad: ["me preocupa que hackeen mi negocio"],
  consultoria_ti: ["necesito ordenar sistemas del negocio"],
  reparacion_celulares: ["el celular no carga"],
  reparacion_impresoras: ["la impresora se atasca"],
  impresion_3d: ["quiero fabricar un prototipo plastico"],
  cctv: ["quiero camaras conectadas para vigilancia"],
  control_acceso: ["quiero controlar quien entra al edificio"],
  contabilidad: ["ocupo ayuda con libros contables"],
  legal: ["necesito revisar un contrato"],
  notaria: ["necesito autenticar una firma"],
  auditoria: ["quiero revisar cuentas del negocio"],
  asesoria_financiera: ["quiero ordenar mis finanzas"],
  corredor_seguros: ["necesito escoger una poliza"],
  asesoria_tributaria: ["hacienda me pide declaraciones"],
  consultoria: ["quiero mejorar mi negocio"],
  traduccion: ["necesito pasar un documento a ingles"],
  recursos_humanos: ["ocupo contratar personal"],
  capacitacion_empresarial: ["quiero capacitar al equipo"],
  gestoria_tramites: ["necesito ayuda con permisos municipales"],
  bienes_raices: ["quiero vender una propiedad"],
  avaluos: ["necesito saber cuanto vale mi casa"],
  consultoria_ambiental: ["necesito permisos de setena"],
  guardas_seguridad: ["ocupo guardas para un local"],
  investigacion_privada: ["necesito investigar a una persona"],
  restaurantes_comida: ["quiero comer algo cerca"],
  cafeterias: ["busco un lugar para cafe"],
  panaderias: ["ocupo un queque de cumpleanos"],
  panaderia: ["quiero pan artesanal recien horneado"],
  farmacias: ["necesito comprar medicinas"],
  gasolineras: ["ocupo echar gasolina"],
  supermercados_minisuper: ["necesito comprar diario"],
  ferreterias: ["ocupo tornillos y pintura"],
  papelerias_librerias: ["necesito utiles y copias"],
  carnicerias_verdulerias: ["ocupo carne y verduras"],
  tiendas_mascotas: ["necesito comida para mi perro"],
  diseno_grafico: ["quiero un logo bonito"],
  audio_video: ["ocupo sonido profesional"],
  marketing_digital: ["quiero que mi negocio salga en redes"],
  diseno: ["necesito una ilustracion"],
  publicidad: ["quiero anunciar mi negocio"],
  redaccion_contenido: ["necesito textos para la pagina"],
  fotografia: ["quiero fotos para mi perfil"],
  produccion_video: ["quiero grabar un video para redes", "quiero grabar video para redes"],
  fotografia_eventos: ["ocupo fotos de la boda"],
  videografia: ["quiero video de la boda"],
  organizacion_eventos: ["necesito que me organicen la fiesta"],
  dj_sonido: ["ocupo musica y parlantes"],
  chef: ["quiero comida preparada en mi casa"],
  catering: ["necesito comida para muchos invitados"],
  decoracion: ["quiero decorar el salon"],
  alquiler_mobiliario: ["ocupo mesas y sillas para alquilar"],
  maestro_ceremonias: ["necesito alguien que dirija el evento"],
  floristeria: ["quiero arreglos de flores"],
  animacion_infantil: ["ocupo entretenimiento para ninos"],
  bartending: ["quiero tragos para la fiesta"],
  tutorias: ["mi hijo necesita ayuda en clases"],
  idiomas: ["quiero aprender ingles"],
  clases_frances: ["quiero aprender frances"],
  clases_portugues: ["quiero aprender portugues"],
  clases_mandarin: ["quiero aprender mandarin", "quiero aprender chino"],
  clases_japones: ["quiero aprender japones"],
  musica: ["quiero aprender guitarra"],
  matematicas: ["necesito ayuda con mate"],
  preparacion_universitaria: ["ocupo prepararme para examen de admision"],
  clases_manejo: ["quiero aprender a manejar"],
  clases_baile: ["quiero aprender salsa"],
  clases_cocina: ["quiero aprender a cocinar"],
  agencia_viajes: ["quiero planear vacaciones"],
  guia_turistico: ["quiero alguien que me ensene un parque nacional"],
  operador_turistico: ["busco tour de un dia"],
  alquiler_vacacional: ["busco una casa para quedarme en la playa"],
  veterinaria: ["mi perro esta enfermo"],
  peluqueria_canina: ["mi perro ocupa bano y corte"],
  cuido_mascotas: ["necesito que paseen a mi perro"],
  transporte_mascotas: ["ocupo llevar mi mascota al veterinario"],
};

const NATURAL_STOPWORDS = new Set([
  "necesito", "ocupo", "quiero", "busco", "buscar", "alguien", "persona", "servicio", "servicios",
  "para", "por", "favor", "que", "me", "mi", "mis", "un", "una", "uno", "el", "la", "los", "las",
  "de", "del", "en", "con", "a", "al", "hacer", "tengo", "need", "looking", "look", "for", "someone",
  "service", "services", "to", "my", "the", "a", "an", "and", "please", "want", "house", "home",
]);

const TOKEN_ROOTS: Record<string, string> = {
  limpiar: "limpiez", limpio: "limpiez", limpia: "limpiez", limpieza: "limpiez",
  pintar: "pint", pintura: "pint", pintor: "pint", paint: "pint", painting: "pint",
  arreglar: "repar", reparar: "repar", reparacion: "repar", repair: "repar", repairing: "repar", fix: "repar", fixing: "repar",
  cuidar: "cuid", cuido: "cuid", cuidado: "cuid", care: "cuid", caregiving: "cuid",
  construir: "constru", construccion: "constru",
  moving: "mov", move: "mov", mover: "mud", mudanza: "mud",
  cleaning: "clean", clean: "clean", cleaned: "clean", plumbing: "plumb", plumber: "plumb",
};
// Words people write: «constructor» must not find what every object inherits.
for (const words of [TOKEN_ROOTS, ENGLISH_SERVICE_PHRASES, ENGLISH_CONNECTORS, ENGLISH_SERVICE_TERMS]) Object.setPrototypeOf(words, null);

function queryTokens(text: string): string[] {
  return normalizeText(text)
    .replace(/[^a-z0-9ñ\s]/g, " ")
    .split(/\s+/)
    .map((token) => TOKEN_ROOTS[token] ?? token)
    .filter((token) => token.length > 2 && !NATURAL_STOPWORDS.has(token));
}

function termsForCategory(item: CategoryItem & { groupId: string; groupLabel: string }, locale?: string): string[] {
  return [
    item.label,
    getCategoryLabel(item.id, locale),
    item.groupLabel,
    getCategoryGroupLabel(item.groupId, locale),
    ...item.keywords,
    ...(NATURAL_QUERY_ALIASES[item.id] ?? []),
    ...(NATURAL_SERVICE_SCENARIOS[item.id] ?? []),
  ];
}

/** The query without «cerca de mí», «24 horas» or a trailing «en <cantón>»; untouched when it has none. */
function withoutSearchNoise(query: string): string {
  const stripped = stripSearchNoise(query);
  return stripped === normalizeIntentText(query) ? query.trim() : stripped;
}

// The terms of the catalogue as they are compared, each one normalized once. Bounded: it only saves time.
const COMPARABLE_TERMS = new Map<string, string>();
function comparableTerm(value: string): string {
  let known = COMPARABLE_TERMS.get(value);
  if (known === undefined) {
    known = normalizeText(value).replace(/[^a-z0-9ñ\s]/g, " ").replace(/\s+/g, " ").trim();
    if (COMPARABLE_TERMS.size >= 20000) COMPARABLE_TERMS.clear();
    COMPARABLE_TERMS.set(value, known);
  }
  return known;
}

/**
 * Resolve explicit service language without fuzzy scoring. Natural examples
 * remain authoritative even when wrapped in a greeting, quantity or question.
 */
export function resolveStrongCategoryIntent(
  query: string,
  locale?: string,
): (CategoryItem & { groupId: string; groupLabel: string }) | null {
  const raw = withoutSearchNoise(query);
  if (raw.length < 2) return null;
  // The same phrase is asked several times in one answer. The three catalogs are new objects every time they change.
  if (strongIntents?.custom !== CUSTOM_CATEGORIES || strongIntents.catalog !== CATEGORY_CATALOG_OVERRIDES || strongIntents.features !== CATEGORY_FEATURE_OVERRIDES || strongIntents.byQuery.size >= 1000) {
    strongIntents = { custom: CUSTOM_CATEGORIES, catalog: CATEGORY_CATALOG_OVERRIDES, features: CATEGORY_FEATURE_OVERRIDES, byQuery: new Map() };
  }
  const key = `${locale ?? ""}|${raw}`;
  let found = strongIntents.byQuery.get(key);
  if (found === undefined) {
    found = findStrongCategoryIntent(raw, locale);
    if (key.length <= 400) strongIntents.byQuery.set(key, found);
  }
  return found && { ...found };
}

type CatalogCategory = CategoryItem & { groupId: string; groupLabel: string };
type IntentTerms = { item: CatalogCategory; labels: string[]; aliases: string[]; scenarios: string[]; contained: string[] };
let strongIntents: { custom: object; catalog: object; features: object; byQuery: Map<string, CatalogCategory | null>; terms?: Map<string, IntentTerms[]>; inside?: Map<string, { byTerm: Map<string, number>; words: number }> } | null = null;

/** Every service with its terms ready to compare. Built once per catalogue and language, not once per phrase. */
function intentTerms(locale?: string): IntentTerms[] {
  const byLocale = (strongIntents!.terms ??= new Map());
  let known = byLocale.get(locale ?? "");
  if (!known) {
    known = getAllCategories().map((item) => {
      const labels = [item.label, getCategoryLabel(item.id, locale)].map(comparableTerm);
      const aliases = [...item.keywords, ...(NATURAL_QUERY_ALIASES[item.id] ?? [])].map(comparableTerm);
      const scenarios = (NATURAL_SERVICE_SCENARIOS[item.id] ?? []).map(comparableTerm);
      const contained = [...labels, ...aliases, ...scenarios].filter((term) => term.length >= 4 && (term.includes(" ") || labels.includes(term)));
      return { item, labels, aliases, scenarios, contained };
    });
    byLocale.set(locale ?? "", known);
  }
  return known;
}

/** Each term that can be said inside a longer phrase, with the first service that has it. */
function containedTerms(locale?: string): { byTerm: Map<string, number>; words: number } {
  const byLocale = (strongIntents!.inside ??= new Map());
  let known = byLocale.get(locale ?? "");
  if (!known) {
    known = { byTerm: new Map<string, number>(), words: 0 };
    for (const [order, { contained }] of intentTerms(locale).entries()) for (const term of contained) {
      if (!known.byTerm.has(term)) known.byTerm.set(term, order);
      known.words = Math.max(known.words, term.split(" ").length);
    }
    byLocale.set(locale ?? "", known);
  }
  return known;
}

function findStrongCategoryIntent(raw: string, locale?: string): CatalogCategory | null {
  const pool = intentTerms(locale);
  const q = normalizeText(raw).replace(/[^a-z0-9ñ\s]/g, " ").replace(/\s+/g, " ").trim();

  for (const { item, labels } of pool) if (labels.includes(q)) return item;
  for (const { item, aliases } of pool) if (aliases.includes(q)) return item;
  for (const { item, scenarios } of pool) if (scenarios.includes(q)) return item;

  // The longest term said inside the phrase; between two as long, the first service of the catalogue. Looked up by the words of
  // the phrase, not by trying every term of the catalogue.
  const { byTerm, words: most } = containedTerms(locale), said = q.split(" ");
  let best: { order: number; length: number } | null = null;
  for (let from = 0; from < said.length; from++) {
    let term = "";
    for (let n = 0; n < most && from + n < said.length; n++) {
      term = n ? `${term} ${said[from + n]}` : said[from];
      const order = byTerm.get(term);
      if (order !== undefined && (!best || term.length > best.length || (term.length === best.length && order < best.order))) best = { order, length: term.length };
    }
  }
  return best ? pool[best.order].item : null;
}

/** Whether a word (or its stem: «developer» / «development») is in any name, keyword or alias of the catalogue. */
// Read once per catalogue: the approved services are a new array every time they change (setCustomCategories).
let catalogueWords: { from: object; words: Set<string> } | null = null;
function catalogueKnowsWord(pool: (CategoryItem & { groupId: string; groupLabel: string })[], word: string): boolean {
  if (catalogueWords?.from !== CUSTOM_CATEGORIES) {
    catalogueWords = { from: CUSTOM_CATEGORIES, words: new Set(pool.flatMap((item) => [...termsForCategory(item, "es"), ...termsForCategory(item, "en")]).flatMap(queryTokens)) };
  }
  const { words } = catalogueWords;
  if (words.has(word)) return true;
  if (word.length < 5) return false;
  const stem = word.slice(0, Math.max(5, word.length - 3));
  for (const known of words) if (known.startsWith(stem)) return true;
  return false;
}

/** Words of a short text without connecting words («Redes Bahía») that no service uses; empty for a request in plain words. */
export function wordsOutsideCatalogue(text: string): string[] {
  const words = normalizeText(text).replace(/[^a-z0-9ñ\s]/g, " ").trim().split(/\s+/);
  if (words.length < 2 || words.length > 4 || words.some((word) => NATURAL_STOPWORDS.has(word) && word.length > 1)) return [];
  const pool = getAllCategories();
  return queryTokens(text).filter((token) => !catalogueKnowsWord(pool, token));
}

export function resolveCategoryIntent(query: string, locale?: string): (CategoryItem & { groupId: string; groupLabel: string }) | null {
  const raw = withoutSearchNoise(query);
  if (raw.length < 2) return null;
  const pool = getAllCategories();
  const q = normalizeText(raw);

  // Translation actions must beat generic language terms. Without this
  // disambiguation, "traducir un contrato al ingles" can match language
  // lessons because the request also contains "ingles".
  const requestsTranslation = /\b(traducir|traduccion|traductor|traductora|interpretar|interpretacion|interprete|translate|translation|translator|interpreter)\b/.test(q);
  if (requestsTranslation) {
    const translation = pool.find((item) => item.id === "traduccion");
    if (translation) return translation;
  }

  const matchingGroup = getAllCategoryGroups().find((group) => {
    const labels = [group.label, group.labelEn, getCategoryGroupLabel(group.id), getCategoryGroupLabel(group.id, "en")].filter(Boolean);
    return labels.some((label) => normalizeText(String(label)) === q);
  });
  if (matchingGroup) {
    const firstInGroup = pool.find((item) => item.groupId === matchingGroup.id);
    if (firstInGroup) return firstInGroup;
  }

  const strongIntent = resolveStrongCategoryIntent(raw, locale);
  if (strongIntent) return strongIntent;

  // A canonical service label must always beat a keyword or alias owned by an
  // earlier item (for example, "Herrería" is also a Soldadura keyword).
  for (const item of pool) {
    const labels = [item.label, getCategoryLabel(item.id, locale)];
    if (labels.some((term) => normalizeText(term) === q)) return item;
  }
  for (const item of pool) {
    const aliases = [...item.keywords, ...(NATURAL_QUERY_ALIASES[item.id] ?? [])];
    if (aliases.some((term) => normalizeText(term) === q)) return item;
  }
  for (const item of pool) {
    const scenarios = NATURAL_SERVICE_SCENARIOS[item.id] ?? [];
    if (scenarios.some((term) => normalizeText(term) === q)) return item;
  }

  // Natural requests commonly wrap the exact service label in a sentence
  // ("I need appliance repair", "Busco reparación de computadoras"). Prefer
  // the longest complete label or multi-word alias before scoring generic
  // words such as "repair". Single-word aliases stay in the scored fallback so
  // terms such as "red" cannot create unrelated partial matches.
  const paddedQuery = ` ${q} `;
  const containedLabelMatch = pool
    .map((item) => {
      const canonicalLabels = [item.label, getCategoryLabel(item.id, locale)].map((term) => normalizeText(term));
      return {
        item,
        labels: [...canonicalLabels, ...item.keywords, ...(NATURAL_QUERY_ALIASES[item.id] ?? [])]
          .map((term) => normalizeText(term))
          .filter((term) => term.length >= 4 && (term.includes(" ") || canonicalLabels.includes(term)) && paddedQuery.includes(` ${term} `)),
      };
    })
    .filter((candidate) => candidate.labels.length > 0)
    .sort((a, b) => Math.max(...b.labels.map((label) => label.length)) - Math.max(...a.labels.map((label) => label.length)))[0];
  if (containedLabelMatch) return containedLabelMatch.item;

  // The scored fallback only takes evidence that really names a service (2026-12-22: "McDonald's" opened Maestro de
  // ceremonias through the keyword "MC", "Smart Fit" opened Domótica through "smart home", "Taco Bell" Belleza):
  // - a term inside the query has to be a whole word of it (its plural counts), never the start of another word;
  // - half-typed words only count when the query is that single word;
  // - two or three bare words with one the catalogue does not know («Smart Fit», «Pizza Hut») read as a NAME: one loose
  //   word of a longer term («smart home», «clases de pizza») is not enough there. A request («que me corten el zacate»)
  //   carries connecting words and keeps the loose match.
  const comparableQuery = ` ${q.replace(/[^a-z0-9ñ\s]/g, " ").replace(/\s+/g, " ").trim()} `;
  const namedInQuery = (term: string) => ["", "s", "es"].some((plural) => comparableQuery.includes(` ${term}${plural} `));
  let best: { item: (CategoryItem & { groupId: string; groupLabel: string }); score: number } | null = null;
  const tokens = queryTokens(raw);
  const several = tokens.length > 1;
  const typedWords = comparableQuery.trim().split(" ");
  // A half-typed word («electr») is the first suggested service whose one-word NAME starts with it: adding up every
  // keyword gave the one with the longest keyword list (Electromecánica) instead of the plain trade (Electricidad).
  if (typedWords.length === 1) {
    const started = searchCategories(raw, locale).find((item) => [item.label, getCategoryLabel(item.id, locale)].some((label) => normalizeText(label).startsWith(q) && !label.trim().includes(" ")));
    if (started) return started;
  }
  const readsAsName = several && typedWords.length <= 3 && !typedWords.some((word) => NATURAL_STOPWORDS.has(word) && word.length > 1)
    && tokens.some((token) => !catalogueKnowsWord(pool, token));
  for (const item of pool) {
    const terms = termsForCategory(item, locale);
    let score = 0;
    for (const term of terms) {
      const normalizedTerm = normalizeText(term);
      const directScore = Math.max(
        searchTextScore(term, q, 80, 30, 30),
        normalizedTerm && namedInQuery(normalizedTerm) ? 30 : 0,
      );
      if (directScore > 0) score += directScore;
      const termTokens = queryTokens(term);
      const whole = tokens.filter((token) => termTokens.includes(token));
      if (readsAsName && termTokens.length > 1 && whole.length < 2) continue;
      for (const token of tokens) {
        if (whole.includes(token)) score += 12;
        else if (termTokens.some((t) => t.startsWith(token) && (!several || t.length - token.length <= 2))) score += 7;
      }
    }
    if (score > (best?.score ?? 0)) best = { item, score };
  }

  return best && best.score >= 14 ? best.item : null;
}

/* ─── English labels for the fixed taxonomy ───
   Spanish (in CATEGORY_GROUPS above) stays the source of truth; these are the
   per-language English labels so categories/services also render in English.
   Apply everywhere via getCategoryLabel(id, locale) / getCategoryGroupLabel. */
export const CATEGORY_LABELS_EN: Record<string, string> = {
  otro: "Other service",
  // Hogar y construcción
  plomeria: "Plumbing", electricidad: "Electrical", construccion: "Construction",
  maestro_obras: "Construction foreman",
  pintura: "Painting", carpinteria: "Carpentry", ebanisteria: "Fine woodworking", remodelacion: "Remodeling",
  techos: "Roofing", pisos: "Flooring", impermeabilizacion: "Waterproofing",
  fumigacion: "Pest control", cerrajeria: "Locksmith", aire_acondicionado: "Air conditioning",
  calentadores: "Water heaters", bombas_agua: "Water pumps", ventanas_puertas: "Windows & doors",
  vidrieria: "Glasswork", soldadura: "Welding", herreria: "Metalwork",
  gypsum: "Gypsum and drywall", servicio_gas: "Gas service",
  reparacion_electrodomesticos: "Appliance repair",
  ingenieria_electrica: "Electrical engineering", ingenieria_mecanica: "Mechanical engineering",
  // Jardín y exterior
  jardineria: "Gardening", poda_arboles: "Tree pruning", paisajismo: "Landscaping",
  limpieza_piscinas: "Pool cleaning", riego_automatizado: "Automated irrigation",
  control_plagas: "Outdoor pest control",
  // Limpieza
  limpieza: "Home cleaning", limpieza_oficinas: "Office cleaning",
  desinfeccion: "Disinfection & sanitizing", lavado_alfombras: "Carpet & rug cleaning",
  lavado_muebles: "Upholstery cleaning", limpieza_post_construccion: "Post-construction cleaning",
  lavado_vehiculos: "Car washing",
  // Tecnología
  reparacion_computadoras: "Computer repair", redes_internet: "Networks & internet",
  tecnologia: "IT",
  camaras_seguridad: "Security cameras", domotica: "Smart home automation",
  desarrollo_web: "Web development", diseno_grafico: "Graphic design", diseno_apps: "Mobile app development",
  soporte_tecnico: "Tech support", ciberseguridad: "Cybersecurity", consultoria_ti: "IT consulting",
  reparacion_celulares: "Phone repair", reparacion_impresoras: "Printer repair",
  impresion_3d: "3D printing", audio_video: "Professional audio & video",
  // Servicios profesionales
  contabilidad: "Accounting & finance", legal: "Lawyers & legal services",
  notaria: "Notary services", auditoria: "Auditing",
  asesoria_financiera: "Financial advisory", corredor_seguros: "Insurance broker",
  asesoria_tributaria: "Tax advisory",
  ingenieria_civil: "Civil engineering", arquitectura: "Architecture", topografia: "Surveying",
  consultoria: "Business consulting", traduccion: "Translation & interpreting",
  recursos_humanos: "Human resources", marketing_digital: "Digital marketing",
  diseno: "Design and art", publicidad: "Advertising", redaccion_contenido: "Content writing",
  fotografia: "Professional photography", produccion_video: "Video production",
  capacitacion_empresarial: "Business training", gestoria_tramites: "Administrative errands",
  bienes_raices: "Real estate", avaluos: "Appraisals",
  consultoria_ambiental: "Environmental consulting", coaching: "Coaching",
  // Salud y bienestar
  entrenamiento_personal: "Personal training", entrenamiento_deportivo: "Sports training",
  nutricion: "Nutrition & dietetics",
  masajes: "Therapeutic massage", psicologia: "Psychology", psiquiatria: "Psychiatry",
  fisioterapia: "Physical therapy",
  odontologia: "Dentistry", ortodoncia: "Orthodontics", pediatria: "Pediatrics",
  optometria: "Optometry", optica_lentes: "Optical store & lenses",
  enfermeria: "Nursing", medicina_domicilio: "General medicine",
  medico_especialista: "Medical specialist",
  cardiologia: "Cardiology", laboratorio_clinico: "Clinical laboratory",
  ambulancias_privadas: "Private ambulances",
  terapia_lenguaje: "Speech therapy", terapia_ocupacional: "Occupational therapy",
  podologia: "Podiatry", acupuntura: "Acupuncture & alternative medicine",
  cuidado_adultos: "Elderly care", cuidado_discapacidad: "Disability care",
  cuidado_infantil: "Childcare and nanny",
  veterinaria: "Veterinary", peluqueria_canina: "Dog grooming", cuido_mascotas: "Pet sitting & dog walking",
  // Belleza y estética
  belleza: "Beauty services",
  peluqueria: "Hair & barber", maquillaje: "Makeup", unhas: "Nails and manicure",
  pestanas: "Eyelashes", depilacion: "Hair removal", estetica_facial: "Facial aesthetics",
  spa: "Spa", bronceado: "Tanning",
  // Moda y cuidado personal
  costura_y_arreglos_de_ropa: "Sewing and clothing alterations",
  lavanderia: "Laundry", zapateria: "Shoe repair", relojeria: "Watch repair",
  joyeria: "Jewelry repair",
  // Educación y clases
  tutorias: "Academic tutoring", idiomas: "English lessons",
  clases_frances: "French lessons", clases_portugues: "Portuguese lessons",
  clases_mandarin: "Mandarin lessons", clases_japones: "Japanese lessons",
  musica: "Music lessons",
  matematicas: "Math & science", preparacion_universitaria: "University prep",
  clases_manejo: "Driving lessons", clases_baile: "Dance classes",
  clases_cocina: "Cooking & baking classes",
  // Mudanzas y transporte
  mudanzas: "Moving", fletes: "Freight & hauling", mensajeria: "Courier & delivery",
  transporte_privado: "Private transportation", alquiler_vehiculos: "Vehicle rental",
  transporte_mascotas: "Pet transport",
  // Eventos
  fotografia_eventos: "Event photography", videografia: "Event videography",
  organizacion_eventos: "Event planning", chef: "Private chef & cooking",
  dj_sonido: "DJ & sound", catering: "Catering & banquets", decoracion: "Event decoration",
  alquiler_mobiliario: "Event furniture rental", maestro_ceremonias: "Master of ceremonies",
  floristeria: "Florist",
  animacion_infantil: "Kids entertainment", bartending: "Bartending",
  // Comercios
  restaurantes_comida: "Restaurants & food",
  cafeterias: "Coffee shops",
  panaderias: "Pastry & cakes",
  panaderia: "Bakery",
  farmacias: "Pharmacies",
  gasolineras: "Gas stations",
  supermercados_minisuper: "Supermarkets & convenience stores",
  ferreterias: "Hardware stores",
  papelerias_librerias: "Stationery & bookstores",
  carnicerias_verdulerias: "Butcher shops & produce stores",
  tiendas_mascotas: "Pet stores",
  // Seguridad
  guardas_seguridad: "Security guards", alarmas: "Alarm installation",
  monitoreo_alarmas: "Alarm monitoring", cercas_electricas: "Electric fences",
  cctv: "Closed-circuit CCTV", control_acceso: "Access control",
  investigacion_privada: "Private investigation",
  cortinas_y_persianas: "Curtains & blinds",
  reparacion_de_plantas_electricas: "Generator repair",
  electromecanica: "Electromechanical services",
  automatizacion_industrial: "Industrial automation",
  sistemas_contra_incendio: "Fire protection systems",
  venta_sistemas_de_sonido: "Audio systems",
  mantenimiento_equipo_medico: "Medical equipment maintenance",
  venta_equipo_medico_dental: "Medical & dental equipment sales",
  // Vehículos y movilidad
  mecanica: "Auto mechanics", mecanica_bicicletas: "Bicycle repair",
  hojalateria: "Body work & car painting",
  electricidad_automotriz: "Auto electrical", tapiceria: "Furniture upholstery",
  tapiceria_automotriz: "Automotive upholstery",
  detailing: "Car detailing", polarizado: "Window tinting", cambio_llantas: "Tire change",
  grua: "Tow truck service",
  // Turismo
  agencia_viajes: "Travel agency", guia_turistico: "Tour guide",
  operador_turistico: "Tour operator", alquiler_vacacional: "Vacation rental",
};

export const CATEGORY_GROUP_LABELS_EN: Record<string, string> = {
  hogar: "Home",
  construccion_ingenieria: "Construction",
  limpieza: "Cleaning",
  salud: "Health and wellness",
  automotriz: "Vehicles and transport",
  tecnologia: "Technology",
  profesional: "Business",
  comercios: "Shops",
  creatividad: "Creative",
  eventos: "Events",
  educacion: "Education",
  transporte: "Transport",
  agricultura: "Agro",
  turismo: "Tourism",
  mascotas: "Pets",
  jardin: "Garden & outdoor",
  belleza: "Beauty & aesthetics",
  moda_y_cuidado_personal: "Fashion",
  seguridad: "Security",
  cuidado: "Care",
  restaurantes: "Restaurants & food",
};

/** Acronyms the admin catalogue stores in lower case («Rastreo gps»). */
const ACRONYMS = /\b(?:gps|glp|lp(?= gas))\b/gi;
/** The word people use in Costa Rica for a name of the catalogue (owner 2026-12-22). By text, so a new name set in the admin wins. */
const COSTA_RICAN_NAMES: Readonly<Record<string, string>> = {
  Bartending: "Bartenders",
  "Cilindro de gas": "Cilindros de gas",
  "Casa de empeños": "Casas de empeño",
  Muralismo: "Murales",
  Vendedor: "Vendedores",
};
function repairCategoryLabel(label: string, locale?: string): string {
  const text = repairVisibleText(label).replace(ACRONYMS, (x) => x.toUpperCase());
  return locale !== "en" && COSTA_RICAN_NAMES[text] ? COSTA_RICAN_NAMES[text] : text;
}

/* ─── La familia a la que pertenece un servicio ─── */
// Un servicio no tiene icono propio: hereda el de su familia. Con cientos de
// servicios y unas quince familias, inventar un pictograma por servicio daría
// dibujos ambiguos (¿cómo se distingue "Abogados" de "Notariado"?); el icono
// sirve para decir de qué rubro es, y para eso el de la familia basta.
export function getCategoryGroupId(id: string): string | undefined {
  const catalogo = ALL_CATEGORIES.find((c) => c.id === id);
  if (catalogo) return catalogo.groupId;
  const custom = CUSTOM_CATEGORIES.find((c) => c.id === id);
  return custom?.groupId;
}

/** ¿Es un servicio del catálogo (el del código o uno creado desde el panel)?
 *  Decide si /profesionales/<x> es la búsqueda de ese servicio o un perfil. */
export function esServicioDelCatalogo(id: string): boolean {
  return ALL_CATEGORIES.some((c) => c.id === id)
    || CUSTOM_CATEGORIES.some((c) => c.id === id)
    || CATEGORY_CATALOG_OVERRIDES.has(id);
}

/* ─── Get category label from ID (locale-aware) ─── */
/** Listed in the catalogue right now (code or admin-created, not flagged hidden in the database). */
function isVisibleCategoryId(id: string): boolean {
  if (CATEGORY_FEATURE_OVERRIDES.get(id)?.isHidden === true || CATEGORY_CATALOG_OVERRIDES.get(id)?.isHidden === true) return false;
  return ALL_CATEGORIES.some((c) => c.id === id) || CUSTOM_CATEGORIES.some((c) => c.id === id);
}

export function getCategoryLabel(id: string, locale?: string): string {
  // A duplicate id (service-id-aliases.ts, taxonomy 2026-12-09) shows its live service's name once it is hidden (migration
  // 700). While it is still visible in the catalogue it keeps its own name, so a list never shows two identical rows.
  const live = canonicalServiceId(id);
  if (live !== id && !isVisibleCategoryId(id)) return getCategoryLabel(live, locale);
  const override = CATEGORY_CATALOG_OVERRIDES.get(id);
  if (override) {
    if (locale === "en" && override.labelEn) return repairCategoryLabel(override.labelEn, "en");
    if (override.label) return repairCategoryLabel(override.label);
  }
  if (locale === "en" && CATEGORY_LABELS_EN[id]) return repairCategoryLabel(CATEGORY_LABELS_EN[id], "en");
  if (id === "otro") return locale === "en" ? "Other service" : "Otro servicio";
  const found = ALL_CATEGORIES.find((c) => c.id === id);
  if (found) return repairCategoryLabel(found.label);
  // Admin-approved custom category (loaded on the client) — its real label.
  const custom = CUSTOM_CATEGORIES.find((c) => c.id === id);
  if (custom) return repairCategoryLabel(locale === "en" && custom.labelEn ? custom.labelEn : custom.label, locale);
  // Unknown id → a readable label (never the raw key). New custom-category ids are
  // a clean slug (no prefix), but LEGACY ones were slugged as `sg_<name>`, so strip
  // that prefix before de-slugging (e.g. "sg_vendedor_de_botellas" → "Vendedor de
  // botellas") for back-compat — this is the server-side fallback when the dynamic
  // registry isn't loaded.
  return repairCategoryLabel(id
    .replace(/^sg_/, "")
    .replace(/_/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase()));
}

/** La dirección pública de un servicio y su vuelta: viven en
 *  `lib/data/category-slug.ts` (sin dependencias) para que el middleware pueda
 *  usarlas sin arrastrar el catálogo entero al borde. */
export { categorySlug } from "@/lib/data/category-slug";

/* ─── Get category GROUP label from group ID (locale-aware) ─── */
export function getCategoryGroupLabel(groupId: string, locale?: string): string {
  if (isOtherCategoryGroup(groupId)) return locale === "en" ? "Other categories" : "Otras categorías";
  const custom = CUSTOM_CATEGORY_GROUPS.find((group) => group.id === groupId);
  if (custom) return repairCategoryLabel(locale === "en" && custom.labelEn ? custom.labelEn : custom.label, locale);
  if (locale === "en" && CATEGORY_GROUP_LABELS_EN[groupId]) return repairCategoryLabel(CATEGORY_GROUP_LABELS_EN[groupId]);
  const g = CATEGORY_GROUPS.find((x) => x.id === groupId);
  return repairCategoryLabel(g?.label ?? groupId);
}

/* ─── Health categories (es_salud) — drive DOB behaviour. AUTHORITATIVE flag,
   never inferred from names; mirrors categories.es_salud in the DB (migration 036).
   ONLY genuinely MEDICAL/CLINICAL services (a patient is treated and clinical age
   matters) and CARE of a vulnerable person (a minor / an older or disabled adult,
   where the age is central to the request). Pure WELLNESS/fitness services are NOT
   medical and must NEVER ask for a date of birth — e.g. `entrenamiento_personal`
   (personal trainer) and `masajes` (massage) were removed for that reason. ─── */
const HEALTH_CATEGORY_IDS = new Set<string>([
  // Clinical / medical (patient + clinical age)
  "nutricion", "psicologia", "fisioterapia", "enfermeria",
  "psiquiatria", "odontologia", "ortodoncia", "pediatria", "optometria", "optica_lentes",
  "medicina_domicilio", "terapia_lenguaje", "terapia_ocupacional",
  "podologia", "acupuntura", "medico_especialista", "cardiologia", "laboratorio_clinico", "ambulancias_privadas",
  // Care of a vulnerable person (age is central — minor / older / disabled adult)
  "cuidado_adultos", "cuidado_discapacidad", "cuidado_infantil",
]);

/** True if the category is a health/medical category (DOB relevant). */
export function isHealthCategory(id?: string | null): boolean {
  if (!id) return false;
  const override = CATEGORY_FEATURE_OVERRIDES.get(id)?.esSalud;
  return typeof override === "boolean" ? override : HEALTH_CATEGORY_IDS.has(id);
}

/** True if ANY of the professional's categories is a health category. */
export function anyHealthCategory(ids?: (string | null | undefined)[]): boolean {
  return (ids ?? []).some((id) => isHealthCategory(id));
}

/* ─── Get category IDs that match a text query (for search page) ─── */
/*
   Video consult categories. This is an explicit allow-list: some health services
   need in-person care, while some non-health services work very well remotely.
*/
const VIDEO_CONSULT_CATEGORY_IDS = new Set<string>([
  "nutricion", "psicologia", "fisioterapia", "medicina_domicilio",
  "psiquiatria", "medico_especialista", "cardiologia", "terapia_lenguaje", "terapia_ocupacional",
  "contabilidad", "legal", "consultoria", "traduccion",
  "notaria", "auditoria", "asesoria_financiera", "corredor_seguros",
  "asesoria_tributaria", "recursos_humanos", "marketing_digital", "publicidad",
  "diseno", "redaccion_contenido", "capacitacion_empresarial", "gestoria_tramites",
  "bienes_raices", "consultoria_ambiental", "coaching",
  "arquitectura", "ingenieria_civil", "ingenieria_electrica", "ingenieria_mecanica",
  "desarrollo_web", "diseno_grafico", "diseno_apps", "soporte_tecnico",
  "ciberseguridad", "consultoria_ti",
  "tutorias", "idiomas", "clases_frances", "clases_portugues", "clases_mandarin", "clases_japones", "musica", "matematicas",
  "preparacion_universitaria", "entrenamiento_personal",
]);

export function supportsVideoConsultCategory(id?: string | null): boolean {
  if (!id) return false;
  const override = CATEGORY_FEATURE_OVERRIDES.get(id)?.supportsVideoconsulta;
  return typeof override === "boolean" ? override : VIDEO_CONSULT_CATEGORY_IDS.has(id);
}

export function anyVideoConsultCategory(ids?: (string | null | undefined)[]): boolean {
  return (ids ?? []).some((id) => supportsVideoConsultCategory(id));
}

const HEALTH_SUGGESTION_TERMS = [
  "medic", "doctor", "clinica", "consulta", "salud", "terapia", "terapeuta",
  "psicolog", "nutric", "fisioter", "odont", "pediatr", "optometr",
  "psiquiatr", "ortodon", "laboratorio", "ambulancia", "enfermer", "paciente",
  "rehabilit", "lenguaje", "ocupacional", "optica", "lentes",
  "podolog", "acupunt", "cuidad", "adulto mayor", "nino", "niño",
  "discapacidad",
];

const VIDEO_CONSULT_SUGGESTION_TERMS = [
  ...HEALTH_SUGGESTION_TERMS,
  "asesor", "consult", "contab", "finanza", "legal", "abogado",
  "marketing", "publicidad", "redaccion", "diseno", "diseño", "web", "app", "program", "soporte",
  "tutor", "clase", "idioma", "profesor", "coach", "arquitect",
  "ingenier", "ciberseguridad", "tribut", "impuesto", "notari", "auditor",
];

export function classifySuggestedCategory(name: string): {
  healthLikely: boolean;
  videoConsultLikely: boolean;
} {
  const q = normalizeText(name);
  if (!q) return { healthLikely: false, videoConsultLikely: false };
  const includesAny = (terms: string[]) => terms.some((term) => q.includes(normalizeText(term)));
  const healthLikely = includesAny(HEALTH_SUGGESTION_TERMS);
  return {
    healthLikely,
    videoConsultLikely: healthLikely || includesAny(VIDEO_CONSULT_SUGGESTION_TERMS),
  };
}

export function getMatchingCategoryIds(query: string): string[] {
  if (!query.trim()) return [];
  const normalizedQuery = normalizeText(query);
  const inferred = resolveCategoryIntent(query);
  const embeddedMatches = ALL_CATEGORIES.filter((category) => {
    const terms = [category.label, ...(category.keywords ?? [])]
      .filter((term): term is string => !!term)
      .filter((term) => term.length >= 3);
    return terms.some((term) =>
      searchTextScore(term, normalizedQuery, 120, 90, 55) > 0 ||
      searchTextScore(normalizedQuery, term, 120, 90, 55) > 0
    );
  }).map((category) => category.id);
  return [...new Set([
    ...(inferred ? [inferred.id] : []),
    ...embeddedMatches,
    ...searchCategories(query).map((c) => c.id),
  ])];
}

/* ── ARRANQUE EN EL NAVEGADOR ────────────────────────────────────────────────
   El documento trae el catálogo operativo en <script id="ccr-catalogo"> (lo pone
   src/app/layout.tsx). Se instala AQUÍ, al evaluarse el módulo, y no en un
   efecto: un efecto corre DESPUÉS del primer render, y ese primer render —la
   hidratación— tiene que producir exactamente los mismos textos que pintó el
   servidor. Este módulo se evalúa antes de que ningún componente pueda pedirle
   un nombre, así que para entonces el registro ya está lleno.
   En silencio: todavía no hay nadie suscrito, y no hay a quién avisar. */
let catalogoDeArranqueEnTexto: string | null = null;

/** Mete en ESTE registro el catálogo que venga en texto. Es idempotente: con el
 *  mismo texto no vuelve a instalar nada. Lo usan los dos arranques —el del
 *  navegador (abajo) y el del render del servidor en la capa de cliente
 *  (`components/util/catalogo-del-servidor.tsx`)— para que los dos lados
 *  escriban exactamente los mismos nombres. */
export function instalarCatalogoDesdeTexto(texto: string | null | undefined, silencioso = true): void {
  if (!texto || texto === catalogoDeArranqueEnTexto) return;
  try {
    const d = JSON.parse(texto) as { categoryFlags?: unknown; categories?: unknown; groups?: unknown };
    if (Array.isArray(d.categoryFlags)) setCategoryFeatureOverrides(d.categoryFlags as Parameters<typeof setCategoryFeatureOverrides>[0], silencioso);
    if (Array.isArray(d.categories)) {
      setCustomCategories(
        d.categories as Parameters<typeof setCustomCategories>[0],
        (Array.isArray(d.groups) ? d.groups : []) as Parameters<typeof setCustomCategories>[1],
        silencioso,
      );
    }
    // Vuelto a texto, es idéntico al cuerpo de /api/categories/approved: la
    // revalidación posterior lo reconoce por igualdad y no reinstala nada.
    catalogoDeArranqueEnTexto = JSON.stringify(d);
  } catch {
    // Sin catálogo de arranque todo sigue como antes: lo completa la red.
  }
}

if (typeof document !== "undefined") {
  instalarCatalogoDesdeTexto(document.getElementById("ccr-catalogo")?.textContent);
}

/** El catálogo con el que arrancó esta página, en texto (o null). */
export function catalogoDeArranque(): string | null {
  return catalogoDeArranqueEnTexto;
}
