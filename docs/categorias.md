# Categorías de ContrataCR

Archivo generado con `node scripts/directory/categorias-doc.mjs` a partir de `src/lib/directory/category-tree.ts`. No se edita a mano.

## Reglas

1. Un solo árbol para negocios y servicios, con los mismos 21 encabezados de Yelp y, dentro de cada uno, la categoría madre que usa Yelp (decisión del dueño, 2026-12-22). Solo se comparte la estructura: los textos, los íconos y el diseño son nuestros.
2. Fuentes: https://docs.developer.yelp.com/docs/resources-categories y https://business.yelp.com/resources/articles/yelp_category_list/.
3. Un encabezado abre sus categorías; una categoría abre sus resultados con un toque.
4. Mismo árbol, nombres y orden en la portada, Categorías (`/servicios`), el menú de computadora, "Más categorías", las sugerencias y los selectores de servicios.
5. Los 21 encabezados siempre se muestran; uno vacío abre un aviso tranquilo. Una categoría sin contenido no se lista.
6. Una sola fila por intención, como Yelp: el tipo de negocio y el servicio que hace lo mismo son una categoría ("Talleres mecánicos" incluye la mecánica automotriz). Su página muestra a los profesionales y a los negocios en bloques separados, y las direcciones de antes siguen funcionando.
7. Los servicios conservan el nombre del catálogo. Los id y las direcciones no cambian.
8. En una página de resultados, profesionales y negocios siguen en bloques separados.
9. Orden de los encabezados: el de «All Categories» de Yelp (capturas del dueño, 2026-12-22). Nunca por pago. "Más categorías" abre con cuatro listas cortas, como Yelp: Popular, Bebidas y antojos, Spas y salones, y Servicios para el carro («Popular» son los tres servicios más buscados en ContrataCR). La portada muestra undefined y "Más" abre el resto.

## Resumen: 21 encabezados, 26 categorías con negocios y profesionales, 235 solo de servicios y 134 solo de negocios

| Encabezado | Yelp | Id | Las dos cosas | Solo servicios | Solo negocios |
| --- | --- | --- | --- | --- | --- |
| Restaurantes | Restaurants | `restaurantes` | 0 | 0 | 27 |
| Bares y cervecerías | Nightlife | `vida-nocturna` | 0 | 0 | 2 |
| Compras | Shopping | `comercios` | 8 | 11 | 35 |
| Supermercados y comida | Food | `comer` | 1 | 6 | 15 |
| Salud y medicina | Health & Medical | `salud` | 0 | 34 | 1 |
| Belleza y spa | Beauty & Spas | `belleza` | 3 | 7 | 2 |
| Servicios para el hogar | Home Services | `hogar` | 0 | 62 | 1 |
| Reparaciones y otros servicios | Local Services | `servicios-locales` | 1 | 35 | 0 |
| Eventos | Event Planning & Services | `eventos` | 0 | 15 | 1 |
| Arte y entretenimiento | Arts & Entertainment | `arte` | 0 | 2 | 2 |
| Deporte y paseos | Active Life | `vida-activa` | 2 | 2 | 15 |
| Servicios profesionales | Professional Services | `profesional` | 0 | 31 | 0 |
| Carros y motos | Automotive | `automotriz` | 5 | 10 | 3 |
| Hoteles y viajes | Hotels & Travel | `turismo` | 3 | 3 | 12 |
| Educación | Education | `educacion` | 2 | 11 | 6 |
| Mascotas | Pets | `mascotas` | 1 | 3 | 3 |
| Servicios financieros | Financial Services | `dinero` | 0 | 3 | 2 |
| Sabor local | Local Flavor | `sabor-local` | 0 | 0 | 0 |
| Servicios públicos y gobierno | Public Services & Government | `servicios-publicos` | 0 | 0 | 7 |
| Medios de comunicación | Mass Media | `medios` | 0 | 0 | 0 |
| Organizaciones religiosas | Religious Organizations | `organizaciones-religiosas` | 0 | 0 | 0 |

## Restaurantes

- Restaurantes · negocios `/restaurantes` (cuentas de `restaurantes_comida`) · Restaurants
- Sodas y comida típica · negocios `/restaurantes?soda=1` · sin equivalente en Yelp, junto a Latin American
- Pizza · negocios `/restaurantes?cuisine=pizza` (cuentas de `pizzeria`) · Pizza
- Pollo · negocios `/restaurantes?cuisine=pollo` · Chicken Shop
- Hamburguesas · negocios `/restaurantes?cuisine=hamburguesas` · Burgers
- Mariscos · negocios `/restaurantes?cuisine=mariscos` (cuentas de `mariscos`) · Seafood
- Mexicana · negocios `/restaurantes?cuisine=mexicana` · Mexican
- China · negocios `/restaurantes?cuisine=china` · Chinese
- Italiana · negocios `/restaurantes?cuisine=italiana` · Italian
- Sándwiches · negocios `/restaurantes?cuisine=sandwiches` · Sandwiches
- Japonesa y sushi · negocios `/restaurantes?cuisine=japonesa` · Japanese
- Vegetariana · negocios `/restaurantes?cuisine=vegetariana` · Vegetarian
- Carnes y parrilla · negocios `/restaurantes?cuisine=carnes` · Steakhouses
- Asiática · negocios `/restaurantes?cuisine=asiatica` (cuentas de `comida_asiatica`) · Asian Fusion
- Internacional · negocios `/restaurantes?cuisine=internacional` · International
- Americana · negocios `/restaurantes?cuisine=americana` · American (Traditional)
- Comida rápida · negocios `/restaurantes?cuisine=comida-rapida` (cuentas de `comida_rapida`) · Fast Food
- Caribeña · negocios `/restaurantes?cuisine=caribena` · Caribbean
- India · negocios `/restaurantes?cuisine=india` · Indian
- Mediterránea · negocios `/restaurantes?cuisine=mediterranea` · Mediterranean
- Peruana · negocios `/restaurantes?cuisine=peruana` · Peruvian
- Desayunos · negocios `/restaurantes?cuisine=desayunos` · Breakfast & Brunch
- Argentina · negocios `/restaurantes?cuisine=argentina` · Argentine
- Francesa · negocios `/restaurantes?cuisine=francesa` · French
- Española · negocios `/restaurantes?cuisine=espanola` · Spanish
- Árabe · negocios `/restaurantes?cuisine=arabe` · Arabic
- **Latinoamericana** (solo título) · Latin American
  - Colombiana · negocios `/restaurantes?cuisine=colombiana` · Colombian

## Bares y cervecerías

- Bares · negocios `/cafes?kind=bar,pub` · Bars
  - Pubs y cervecerías · negocios `/cafes?kind=pub` · Pubs

## Compras

- Tiendas · negocios `/tiendas` · Shopping
- Centros comerciales · negocios `/centros-comerciales` · Shopping Centers
- Moda · negocios `/tiendas?kind=clothes,shoes,jewelry,bags,second_hand` · Fashion
  - Tiendas de zapatos · negocios `/tiendas?kind=shoes` · Shoe Stores
  - Bolsos y accesorios · negocios `/tiendas?kind=bags` · Accessories
  - Ropa americana y segunda mano · negocios `/tiendas?kind=second_hand` · Used, Vintage & Consignment
- Joyerías y relojerías · profesionales de `joyeria`, `relojeria` y negocios `/tiendas?kind=jewelry` · Jewelry
- Tecnología y celulares · negocios `/tiendas?kind=mobile_phone,telecom,electronics,computer,video_games,photo` · sin equivalente en Yelp, junto a Electronics
  - Electrónica · negocios `/tiendas?kind=electronics` · Electronics
  - Tiendas de celulares · negocios `/tiendas?kind=mobile_phone` · Mobile Phones
  - Tiendas de computadoras · negocios `/tiendas?kind=computer` · Computers
- Licencias de software · servicio `suscripciones_y_licencias` · sin equivalente en Yelp, junto a Computers
- Radios de comunicación · servicio `radios_de_comunicacion` · sin equivalente en Yelp, junto a Electronics
- Sistemas de audio · servicio `venta_sistemas_de_sonido` · High Fidelity Audio Equipment
- Hogar y decoración · negocios `/tiendas?kind=furniture,mattress,home_decor,appliance` · Home & Garden
  - Ferreterías · negocios `/ferreterias` (cuentas de `ferreterias`) · Hardware Stores
  - Mueblerías · profesionales de `muebles` y negocios `/tiendas?kind=furniture` · Furniture Stores
  - Tiendas de colchones · profesionales de `colchones_y_descanso`, `camas` y negocios `/tiendas?kind=mattress` · Mattresses
  - Tiendas de electrodomésticos · negocios `/tiendas?kind=appliance` · Appliances
  - Decoración, cocina y ropa de cama · negocios `/tiendas?kind=home_decor` · Home Decor
  - Tiendas de pinturas · negocios `/ferreterias?kind=paint` · Paint Stores
  - Pisos y azulejos · negocios `/ferreterias?kind=tiles` · sin equivalente en Yelp, junto a Kitchen & Bath
  - Material eléctrico · negocios `/ferreterias?kind=electrical` · sin equivalente en Yelp, junto a Lighting Stores
  - Viveros y tiendas de plantas · profesionales de `viveros` y negocios `/tiendas?kind=garden_centre` · Nurseries & Gardening
  - Semillas · servicio `semillas` · sin equivalente en Yelp, junto a Nurseries & Gardening
  - Fertilizantes · servicio `fertilizantes` · sin equivalente en Yelp, junto a Nurseries & Gardening
  - Velas artesanales · servicio `velas` · Candle Stores
  - Productos de limpieza · servicio `productos_de_limpieza` · sin equivalente en Yelp, junto a Kitchen Supplies
- Muebles de oficina · servicio `muebles_de_oficina` · Office Equipment
- Tiendas por departamentos y bazares · negocios `/tiendas?kind=department_store,variety_store` · Department Stores
  - Bazares y variedades · negocios `/tiendas?kind=variety_store` · Discount Store
- Deportes y bicicletas · negocios `/tiendas?kind=sports,outdoor,bicycle` · Sporting Goods
  - Tiendas de bicicletas · profesionales de `accesorios_para_bicicletas` y negocios `/tiendas?kind=bicycle` · Bikes
  - Pesca, buceo y aire libre · negocios `/tiendas?kind=outdoor` · Outdoor Gear
- Libros y papelería · negocios `/tiendas?kind=books,stationery,copyshop` (cuentas de `papelerias_librerias`) · Books, Mags, Music & Video
  - Librerías · negocios `/tiendas?kind=books` · Bookstores
  - Videojuegos · negocios `/tiendas?kind=video_games` · Video Game Stores
- Manualidades, arte y marcos · negocios `/tiendas?kind=crafts` · Arts & Crafts
  - Papelerías · negocios `/tiendas?kind=stationery` · Cards & Stationery
  - Telas y pasamanería · negocios `/tiendas?kind=fabric` · Fabric Stores
- Regalos, juguetes y fiestas · negocios `/tiendas?kind=gift,toys,baby,party,crafts` · sin equivalente en Yelp, junto a Flowers & Gifts
  - Tiendas de regalos · negocios `/tiendas?kind=gift` · Gift Shops
  - Jugueterías · negocios `/tiendas?kind=toys` · Toy Stores
  - Artículos para bebés · negocios `/tiendas?kind=baby` · Baby Gear & Furniture
- Floristerías · profesionales de `floristeria` y negocios `/tiendas?kind=florist` · Florists
- Tiendas de cosméticos y perfumes · profesionales de `cosmeticos` y negocios `/tiendas?kind=cosmetics` · Cosmetics & Beauty Supply
- Ópticas · negocios `/salud?kind=optician` (cuentas de `optica_lentes`) · Eyewear & Opticians
- Equipo médico · profesionales de `venta_equipo_medico_dental` y negocios `/tiendas?kind=medical_supply` · Medical Supplies
- Instrumentos musicales · negocios `/tiendas?kind=musical_instrument` · Musical Instruments & Teachers
- Tiendas de fotografía · negocios `/tiendas?kind=photo` · Photography Stores & Services
- Sublimación · servicio `sublimaciones` · Customized Merchandise
- Casa de empeños · servicio `casa_de_empenos` · Pawn Shops
- Agroservicios · negocios `/tiendas?kind=agrarian` · Livestock Feed & Supply
- Maquinaria agrícola · servicio `maquinaria_agricola` · Farming Equipment

## Supermercados y comida

- Supermercados · negocios `/supermercados` (cuentas de `supermercados_minisuper`) · Grocery
- Pulperías y minisúper · negocios `/pulperias` · Convenience Stores
- Cafeterías · negocios `/cafes?kind=cafe,coffee_shop` (cuentas de `cafeterias`) · Coffee & Tea
- Café gourmet · servicio `cafe_gourmet` · Coffee & Tea Supplies
- Panaderías y postres · negocios `/cafes?kind=bakery,pastry,ice_cream` (cuentas de `panaderia`) · Bakeries
  - Pastelerías · profesionales de `panaderias` y negocios `/cafes?kind=pastry` · Patisserie/Cake Shop
  - Heladerías · negocios `/cafes?kind=ice_cream` · Ice Cream & Frozen Yogurt
  - Postres · negocios `/restaurantes?cuisine=postres` · Desserts
- Mercados y carnicerías · negocios `/mercados-y-carnicerias` (cuentas de `carnicerias_verdulerias`) · sin equivalente en Yelp, junto a Specialty Food
  - Carnicerías · negocios `/mercados-y-carnicerias?kind=butcher` · Meat Shops
  - Verdulerías y fruterías · negocios `/mercados-y-carnicerias?kind=greengrocer` · Fruits & Veggies
  - Pescaderías y marisquerías · negocios `/mercados-y-carnicerias?kind=seafood` · Seafood Markets
  - Quesos y lácteos · negocios `/mercados-y-carnicerias?kind=dairy` · Cheese Shops
  - Tiendas naturistas · negocios `/mercados-y-carnicerias?kind=natural` · Health Markets
  - Cacao · servicio `cacao` · sin equivalente en Yelp, junto a Chocolatiers & Shops
- Quesos, embutidos y gourmet · negocios `/mercados-y-carnicerias?kind=deli` · Delicatessen
- Ferias y mercados · negocios `/mercados-y-carnicerias?kind=market` · Farmers Market
- Productos agrícolas · servicio `productos_agricolas` · sin equivalente en Yelp, junto a Farmers Market
- Huevos · servicio `huevos` · sin equivalente en Yelp, junto a Farmers Market
- Miel · servicio `miel` · Honey
- Kioscos · negocios `/pulperias?kind=kiosk` · Kiosk
- Preparación de comidas · servicio `preparacion_de_comidas` · sin equivalente en Yelp, junto a Food Delivery Services

## Salud y medicina

- Farmacias · negocios `/farmacias` (cuentas de `farmacias`) · Pharmacy
- Osteopatía · servicio `osteopatia` · Osteopaths
- Médico especialista · servicio `medico_especialista` · Doctors
  - Medicina general · servicio `medicina_domicilio` · Family Practice
  - Pediatría · servicio `pediatria` · Pediatricians
  - Cardiología · servicio `cardiologia` · Cardiologists
  - Dermatología · servicio `dermatologia` · Dermatologists
  - Ginecología · servicio `ginecologia` · Obstetricians & Gynecologists
  - Urología · servicio `urologia` · Urologists
  - Neurología · servicio `neurologia` · Neurologist
  - Neumología · servicio `neumologia` · Pulmonologist
  - Ortopedia · servicio `ortopedia` · Orthopedists
  - Psiquiatría · servicio `psiquiatria` · Psychiatrists
  - Cirugía general · servicio `cirugia_general` · Surgeons
  - Cirugía bariátrica · servicio `cirugia_bariatrica` · sin equivalente en Yelp, junto a Surgeons
  - Cirugía plástica · servicio `cirugia_plastica` · Plastic Surgeons
  - Audiología · servicio `audiologia` · Audiologist
  - Podología · servicio `podologia` · Podiatrists
- Odontología · servicio `odontologia` · Dentists
  - Ortodoncia · servicio `ortodoncia` · Orthodontists
- Nutrición · servicio `nutricion` · Nutritionists
  - Nutrición pediátrica · servicio `nutricion_pediatrica` · sin equivalente en Yelp, junto a Nutritionists
- Fisioterapia · servicio `fisioterapia` · Physical Therapy
- **Salud mental** (solo título) · Counseling & Mental Health
  - Psicología · servicio `psicologia` · Psychologists
  - Neuropsicología · servicio `neuropsicologa` · sin equivalente en Yelp, junto a Psychologists
- Optometría · servicio `optometria` · Optometrists
- **Exámenes y diagnóstico** (solo título) · Diagnostic Services
  - Laboratorio clínico · servicio `laboratorio_clinico` · Laboratory Testing
- Terapia del lenguaje · servicio `terapia_lenguaje` · Speech Therapists
- Terapia ocupacional · servicio `terapia_ocupacional` · Occupational Therapy
- Acupuntura y medicina alternativa · servicio `acupuntura` · Acupuncture
- Consultoría en lactancia materna · servicio `consultoria_en_lactancia_materna` · Lactation Services
- Enfermería · servicio `enfermeria` · sin equivalente en Yelp, junto a Home Health Care
- Cuidado de adultos mayores · servicio `cuidado_adultos` · Home Health Care
- Cuidado de personas con discapacidad · servicio `cuidado_discapacidad` · Personal Care Services
- Ambulancias privadas · servicio `ambulancias_privadas` · Medical Transportation

## Belleza y spa

- Salones de belleza y barberías · profesionales de `peluqueria`, `belleza` y negocios `/belleza` · Hair Salons
- Uñas y manicure · servicio `unhas` · Nail Salons
- Centros de estética · profesionales de `estetica_facial` y negocios `/belleza?kind=beauty` · Skin Care
- Medicina estética · servicio `medicina_estetetica` · Medical Spas
- Maquillaje · servicio `maquillaje` · Makeup Artists
- Pestañas · servicio `pestanas` · Eyelash Service
- Depilación · servicio `depilacion` · Hair Removal
- Bronceado · servicio `bronceado` · Tanning
- Spa · servicio `spa` · Day Spas
- Masajes · profesionales de `masajes` y negocios `/belleza?kind=massage` · Massage
- Tatuajes · negocios `/belleza?kind=tattoo` · Tattoo
- Aguas termales · negocios `/atracciones?kind=hot_spring` · Hot Springs

## Servicios para el hogar

- Electricidad · servicio `electricidad` · Electricians
  - Electromecánica · servicio `electromecanica` · sin equivalente en Yelp, junto a Electricians
  - Electricidad industrial · servicio `electricidad_industrial` · sin equivalente en Yelp, junto a Electricians
- Plomería · servicio `plomeria` · Plumbing
  - Bombas de agua · servicio `bombas_agua` · sin equivalente en Yelp, junto a Plumbing
  - Drenajes y alcantarillados · servicio `drenajes_y_alcantarillados` · sin equivalente en Yelp, junto a Plumbing
  - Instalación de redes de glp · servicio `instalacion_y_certificacion_de_red_de_gl` · sin equivalente en Yelp, junto a Plumbing
  - Captación y reúso de agua de lluvia · servicio `captacion_y_reuso_de_agua_de_lluvia` · sin equivalente en Yelp, junto a Plumbing
- Calentadores de agua · servicio `calentadores` · Water Heater Installation/Repair
- Pintura · servicio `pintura` · Painters
- Construcción · servicio `construccion` · General Contractors
  - Maestro de obras · servicio `maestro_obras` · sin equivalente en Yelp, junto a General Contractors
  - Remodelación · servicio `remodelacion` · sin equivalente en Yelp, junto a General Contractors
- Aire acondicionado · servicio `aire_acondicionado` · Heating & Air Conditioning/HVAC
  - Refrigeración · servicio `refrigeracion` · sin equivalente en Yelp, junto a Heating & Air Conditioning/HVAC
- Limpieza del hogar · servicio `limpieza` · Home Cleaning
  - Limpieza post-construcción · servicio `limpieza_post_construccion` · sin equivalente en Yelp, junto a Home Cleaning
  - Desinfección y sanitización · servicio `desinfeccion` · sin equivalente en Yelp, junto a Home Cleaning
- Hidrolavado · servicio `hidro_lavado_de_paredes_y_techos` · Pressure Washers
- Limpieza de piscinas · servicio `limpieza_piscinas` · Pool Cleaners
- Mudanzas · servicio `mudanzas` · Movers
  - Fletes y carga · servicio `fletes` · sin equivalente en Yelp, junto a Movers
- Carpintería · servicio `carpinteria` · Carpenters
- Ebanistería · servicio `ebanisteria` · Cabinetry
  - Closets · servicio `closets` · sin equivalente en Yelp, junto a Cabinetry
- Instalaciones y armado de muebles · servicio `instalaciones_y_armado_de_muebles` · Furniture Assembly
- Cerrajería · servicio `cerrajeria` · Keys & Locksmiths
- Jardinería · servicio `jardineria` · Gardeners
  - Asesoría en huertas · servicio `asesoria_en_huertas` · sin equivalente en Yelp, junto a Gardeners
- Paisajismo · servicio `paisajismo` · Landscaping
- Poda de árboles · servicio `poda_arboles` · Tree Services
- Césped sintético · servicio `cesped_sintetico` · Artificial Turf
- Riego automatizado · servicio `riego_automatizado` · Irrigation
- Pérgolas y ranchos · servicio `pergolas` · Patio Coverings
- Techos y cubiertas · servicio `techos` · Roofing
- Instalación y reparación de canoas · servicio `instalacion_de_canoas` · Gutter Services
- Impermeabilización · servicio `impermeabilizacion` · Waterproofing
- Gypsum y drywall · servicio `gypsum` · Drywall Installation & Repair
- Pisos y revestimientos · servicio `pisos` · Flooring
  - Microcemento · servicio `microcemento` · sin equivalente en Yelp, junto a Flooring
  - Pulido de concreto · servicio `pulido_de_concreto` · sin equivalente en Yelp, junto a Flooring
- **Concreto y pavimento** (solo título) · Masonry/Concrete
  - Instalación de adoquines · servicio `instalacion_de_adoquin_y_colocacion_de_a` · sin equivalente en Yelp, junto a Masonry/Concrete
  - Pavimentación asfáltica · servicio `pavimentacion_asfaltica` · sin equivalente en Yelp, junto a Masonry/Concrete
  - Construcción de gaviones · servicio `construccion_de_gaviones` · sin equivalente en Yelp, junto a Masonry/Concrete
- Ventanas y puertas · servicio `ventanas_puertas` · Windows Installation
- Vidriería · servicio `vidrieria` · Glass & Mirrors
- Cortinas y persianas · servicio `cortinas_y_persianas` · Shades & Blinds
- Portones eléctricos · servicio `portones_electricos` · Garage Door Services
- Cercas eléctricas · servicio `cercas_electricas` · Fences & Gates
- **Sistemas de seguridad** (solo título) · Security Systems
  - Cámaras de seguridad · servicio `camaras_seguridad` · sin equivalente en Yelp, junto a Security Systems
  - Alarmas para casas y negocios · servicio `alarmas` · sin equivalente en Yelp, junto a Security Systems
  - Monitoreo de alarmas · servicio `monitoreo_alarmas` · sin equivalente en Yelp, junto a Security Systems
  - Control de acceso · servicio `control_acceso` · sin equivalente en Yelp, junto a Security Systems
- Sistemas contra incendios · servicio `sistemas_contra_incendio` · Fire Protection Services
  - Mantenimiento de extintores · servicio `mantenimiento_de_extintores` · sin equivalente en Yelp, junto a Fire Protection Services
- Sistemas de energía solar · servicio `energia_solar_instalaciones` · Solar Installation
- Domótica y smart home · servicio `domotica` · Home Automation
- Redes e internet · servicio `redes_internet` · Home Network Installation
- Agencias de telefonía e internet · negocios `/tiendas?kind=telecom` · Internet Service Providers
- Inspección de propiedades · servicio `inspeccion_de_propiedades` · Home Inspectors
- Ingeniería civil · servicio `ingenieria_civil` · Structural Engineers
- Bienes raíces · servicio `bienes_raices` · Real Estate
  - Topografía · servicio `topografia` · Land Surveying

## Reparaciones y otros servicios

- Reparación de electrodomésticos · servicio `reparacion_electrodomesticos` · Appliances & Repair
- Servicios de TI · servicio `tecnologia` · IT Services & Computer Repair
  - Reparación de computadoras · servicio `reparacion_computadoras` · sin equivalente en Yelp, junto a IT Services & Computer Repair
  - Reparación de celulares · servicio `reparacion_celulares` · Mobile Phone Repair
  - Soporte técnico · servicio `soporte_tecnico` · sin equivalente en Yelp, junto a IT Services & Computer Repair
  - Reparación de impresoras · servicio `reparacion_impresoras` · sin equivalente en Yelp, junto a IT Services & Computer Repair
  - Consultoría TI · servicio `consultoria_ti` · sin equivalente en Yelp, junto a IT Services & Computer Repair
  - Ciberseguridad · servicio `ciberseguridad` · sin equivalente en Yelp, junto a IT Services & Computer Repair
- Reparación de televisores · servicio `reparacion_de_televisores` · Electronics Repair
  - Mantenimiento de equipo médico · servicio `mantenimiento_equipo_medico` · sin equivalente en Yelp, junto a Electronics Repair
- Fumigación · servicio `fumigacion` · Pest Control
- Lavandería · servicio `lavanderia` · Laundry Services
- Lavado de alfombras y tapetes · servicio `lavado_alfombras` · Carpet Cleaning
  - Lavado de muebles · servicio `lavado_muebles` · sin equivalente en Yelp, junto a Carpet Cleaning
- Costura y arreglos de ropa · servicio `costura_y_arreglos_de_ropa` · Sewing & Alterations
- Zapatería · servicio `zapateria` · Shoe Repair
- Mensajería y delivery · servicio `mensajeria` · Couriers & Delivery Services
  - Logística y distribución · servicio `logistica_y_distribucion` · sin equivalente en Yelp, junto a Couriers & Delivery Services
- Notaría · servicio `notaria` · Notaries
- Gestoría de trámites · servicio `gestoria_tramites` · Gestorias
- Cuidado infantil y niñera · servicio `cuidado_infantil` · Nanny Services
- Centros de copiado e impresión · profesionales de `imprenta` y negocios `/tiendas?kind=copyshop` · Printing Services
- Impresión 3D · servicio `impresion_3d` · 3D Printing
- Soldadura · servicio `soldadura` · Metal Fabricators
  - Herrería · servicio `herreria` · sin equivalente en Yelp, junto a Metal Fabricators
- Manufactura industrial · servicio `manufactura` · Machine Shops
- Alquiler de maquinaria y equipo · servicio `alquiler_de_maquinaria_y_equipo` · Machine & Tool Rental
- Reparación de plantas eléctricas · servicio `reparacion_de_plantas_electricas` · Generator Installation/Repair
- Cilindro de gas · servicio `servicio_gas` · Propane
- Limpieza de tanques sépticos · servicio `limpieza_de_tanques_septicos` · Septic Services
- Recolección de chatarra · servicio `recoleccion_de_chatarra` · Junk Removal & Hauling
- Mecánica de bicicletas · servicio `mecanica_bicicletas` · Bike Repair/Maintenance
- Tapicería de muebles · servicio `tapiceria` · Furniture Reupholstery
- Restauración de piezas decorativas · servicio `restauracion_de_piezas_decorativas` · Art Restoration
- Ascensores y escaleras eléctricas · servicio `ascensores_y_escaleras_electricas` · Elevator Services
- Avalúos · servicio `avaluos` · Appraisal Services

## Eventos

- Organización de eventos · servicio `organizacion_eventos` · Party & Event Planning
  - Animación de eventos · servicio `animacion_de_eventos` · sin equivalente en Yelp, junto a Party & Event Planning
  - Decoración · servicio `decoracion` · sin equivalente en Yelp, junto a Party & Event Planning
- Catering y banquetes · servicio `catering` · Caterers
- Chef privado y cocina · servicio `chef` · Personal Chefs
- Bartending · servicio `bartending` · Bartenders
- DJ y sonido · servicio `dj_sonido` · DJs
- Fotografía profesional · servicio `fotografia` · Photographers
  - Fotografía de eventos · servicio `fotografia_eventos` · Event Photography
  - Fotografía y video con drones · servicio `fotografia_y_video_con_drones` · sin equivalente en Yelp, junto a Photographers
- Animación infantil · servicio `animacion_infantil` · Party Characters
- Maestro de ceremonias · servicio `maestro_ceremonias` · sin equivalente en Yelp, junto a Officiants
- Alquiler de mobiliario · servicio `alquiler_mobiliario` · Party Equipment Rentals
  - Audio y video profesional · servicio `audio_video` · Audio/Visual Equipment Rental
- Invitaciones digitales · servicio `invitaciones_digitales` · sin equivalente en Yelp, junto a Cards & Stationery
- Artículos para fiestas · negocios `/tiendas?kind=party` · Party Supplies

## Arte y entretenimiento

- Museos · negocios `/tours?kind=museum` · Museums
- Galerías de arte · negocios `/tours?kind=gallery` · Art Galleries
- Cimarrona · servicio `cimarrona` · Marching Bands
- Muralismo · servicio `muralismo` · Street Art

## Deporte y paseos

- **Ejercicio y clases** (solo título) · Fitness & Instruction
  - Gimnasios · negocios `/gimnasios` (cuentas de `gimnasio`) · Gyms
  - CrossFit y funcional · negocios `/gimnasios?kind=crossfit` · sin equivalente en Yelp, junto a Gyms
  - Entrenamiento personal · servicio `entrenamiento_personal` · Trainers
  - Entrenamiento deportivo · servicio `entrenamiento_deportivo` · sin equivalente en Yelp, junto a Trainers
  - Yoga · profesionales de `yoga` y negocios `/gimnasios?kind=yoga` · Yoga
  - Academias y clases de baile · profesionales de `clases_baile` y negocios `/gimnasios?kind=dance` · Dance Studios
  - Artes marciales · negocios `/gimnasios?kind=martial_arts` · Martial Arts
- Centros deportivos · negocios `/gimnasios?kind=sports_centre` · Sports Clubs
- Atracciones · negocios `/atracciones` · sin equivalente en Yelp, junto a Active Life
- Playas · negocios `/atracciones?kind=beach` · Beaches
- Parques · negocios `/atracciones?kind=park` · Parks
  - Parques nacionales y reservas · negocios `/atracciones?kind=national_park` · sin equivalente en Yelp, junto a Parks
- Volcanes · negocios `/atracciones?kind=volcano` · sin equivalente en Yelp, junto a Hiking
- Cataratas · negocios `/atracciones?kind=waterfall` · sin equivalente en Yelp, junto a Hiking
- Miradores · negocios `/atracciones?kind=viewpoint` · sin equivalente en Yelp, junto a Hiking
- Cuevas · negocios `/atracciones?kind=cave` · sin equivalente en Yelp, junto a Hiking
- Balnearios y piscinas · negocios `/atracciones?kind=pool` · Swimming Pools
- Parques temáticos y acuáticos · negocios `/atracciones?kind=theme_park` · Amusement Parks
- Zoológicos, acuarios y centros de rescate · negocios `/atracciones?kind=zoo` · Zoos

## Servicios profesionales

- Abogados y servicios legales · servicio `legal` · Lawyers
- Contabilidad y finanzas · servicio `contabilidad` · Accountants
  - Auditoría · servicio `auditoria` · sin equivalente en Yelp, junto a Accountants
- Arquitectura · servicio `arquitectura` · Architects
  - Ingeniería eléctrica · servicio `ingenieria_electrica` · sin equivalente en Yelp, junto a Architects
  - Ingeniería mecánica · servicio `ingenieria_mecanica` · sin equivalente en Yelp, junto a Architects
  - Ingeniería industrial · servicio `ingenieria_industrial` · sin equivalente en Yelp, junto a Architects
  - Automatización industrial · servicio `automatizacion_industrial` · sin equivalente en Yelp, junto a Architects
- Desarrollo web · servicio `desarrollo_web` · Web Design
- Desarrollo de apps móviles · servicio `diseno_apps` · Software Development
- Diseño gráfico · servicio `diseno_grafico` · Graphic Design
  - Diseño y arte · servicio `diseno` · sin equivalente en Yelp, junto a Graphic Design
- Marketing digital · servicio `marketing_digital` · Marketing
  - Call center · servicio `call_center` · sin equivalente en Yelp, junto a Marketing
  - Vendedor · servicio `vendedor` · sin equivalente en Yelp, junto a Marketing
- Publicidad · servicio `publicidad` · Advertising
- Rotulación · servicio `rotulacion` · Signmaking
- Producción de video · servicio `produccion_video` · Video/Film Production
- Redacción de contenido · servicio `redaccion_contenido` · Editorial Services
- Consultoría empresarial · servicio `consultoria` · Business Consulting
  - Gestión de proyectos · servicio `gestion_de_proyectos` · sin equivalente en Yelp, junto a Business Consulting
  - Consultoría ambiental · servicio `consultoria_ambiental` · sin equivalente en Yelp, junto a Business Consulting
  - Consultoría para negocios de alimentos · servicio `consultoria_alimentaria` · sin equivalente en Yelp, junto a Business Consulting
- Recursos humanos · servicio `recursos_humanos` · Employment Agencies
- Elaboración de currículum · servicio `elaboracion_de_curriculum` · Career Counseling
- Asistente administrativo · servicio `asistente_administrativo` · Personal Assistants
- Traducción e interpretación · servicio `traduccion` · Translation Services
- Limpieza de oficinas · servicio `limpieza_oficinas` · Office Cleaning
- Guardas de seguridad · servicio `guardas_seguridad` · Security Services
- Investigación privada · servicio `investigacion_privada` · Private Investigation
- Coaching · servicio `coaching` · Life Coach

## Carros y motos

- Gasolineras · negocios `/gasolineras` (cuentas de `gasolineras`) · Gas Stations
- Talleres mecánicos · profesionales de `mecanica` y negocios `/talleres` · Auto Repair
  - Aire acondicionado automotriz · servicio `aire_acondicionado_automotriz` · sin equivalente en Yelp, junto a Auto Repair
- Tiendas de repuestos · profesionales de `venta_repuestos_automotris` y negocios `/talleres?kind=parts` · Auto Parts & Supplies
- Llanteras · profesionales de `cambio_llantas` y negocios `/talleres?kind=tyres` · Tires
- Lavacar · profesionales de `lavado_vehiculos` y negocios `/lavacar` · Car Wash
- Detallado automotriz · servicio `detailing` · Auto Detailing
- Parqueos · negocios `/parqueos` · Parking
- Servicio de grúa · servicio `grua` · Towing
- Talleres de motos · profesionales de `mecanica_de_motos` y negocios `/talleres?kind=motorcycle_repair` · Motorcycle Repair
- Revisión técnica vehicular · negocios `/talleres?kind=inspection` · Car Inspectors
- Electricidad automotriz · servicio `electricidad_automotriz` · Auto Electric Services
- Transmisiones automáticas · servicio `transmisiones_automaticas` · Transmission Repair
- Alarmas para vehículos · servicio `alarmas_para_vehiculos` · Auto Security
  - Rastreo gps · servicio `servicio_de_rastreo_por_gps` · sin equivalente en Yelp, junto a Auto Security
- Hojalatería para techos · servicio `hojalateria` · Body Shops
- **Vidrios para vehículos** (solo título) · Auto Glass Services
  - Polarizado · servicio `polarizado` · Car Window Tinting
- Tapicería automotriz · servicio `tapiceria_automotriz` · Auto Upholstery

## Hoteles y viajes

- Hospedaje · negocios `/hospedaje` · sin equivalente en Yelp, junto a Hotels
- Hoteles · negocios `/hospedaje?kind=hotel` (cuentas de `hotel`) · Hotels
- Cabinas · negocios `/hospedaje?kind=cabins` (cuentas de `cabina`) · sin equivalente en Yelp, junto a Hotels
- Moteles · negocios `/hospedaje?kind=motel` · sin equivalente en Yelp, junto a Hotels
- Casas de huéspedes · negocios `/hospedaje?kind=guest_house` · Guest Houses
- Hostales · negocios `/hospedaje?kind=hostel` (cuentas de `hostel`) · Hostels
- Casas y apartamentos por días · negocios `/hospedaje?kind=vacation_rental` (cuentas de `airbnb`) · Vacation Rentals
- Lugares para acampar · negocios `/hospedaje?kind=camping` · Campgrounds
- Tours y museos · profesionales de `operador_turistico` y negocios `/tours` · Tours
  - Guía turístico · servicio `guia_turistico` · sin equivalente en Yelp, junto a Tours
- Transporte y terminales · negocios `/transporte` · Transportation
  - Terminales de buses · negocios `/transporte?kind=bus_station` · Bus Stations
  - Terminales de ferry · negocios `/transporte?kind=ferry` · Ferries
  - Transporte privado · servicio `transporte_privado` · Town Car Service
- Aeropuertos · negocios `/transporte?kind=airport` · Airports
- Alquiler de carros · profesionales de `alquiler_vehiculos` y negocios `/transporte?kind=car_rental` · Car Rental
- **Servicios de viaje** (solo título) · Travel Services
  - Agencias de viajes · profesionales de `agencia_viajes` y negocios `/tours?kind=travel_agency` · Travel Agents
  - Tramitación de pasaportes y visados · servicio `tramitacion_de_pasaportes_y_visados` · Passport & Visa Services

## Educación

- Centros educativos · negocios `/educacion` · sin equivalente en Yelp, junto a Education
- Kínder y guarderías · negocios `/educacion?kind=kindergarten` · Preschools
- Escuelas · negocios `/educacion?kind=school` · Elementary Schools
- Colegios · negocios `/educacion?kind=college` · Middle Schools & High Schools
- Universidades · negocios `/educacion?kind=university` · Colleges & Universities
- Tutorías académicas · servicio `tutorias` · Tutoring Centers
- Preparación universitaria · servicio `preparacion_universitaria` · Test Preparation
- Capacitación empresarial · servicio `capacitacion_empresarial` · sin equivalente en Yelp, junto a Adult Education
- Escuelas de idiomas · negocios `/educacion?kind=language_school` · Language Schools
  - Clases de inglés · servicio `idiomas` · sin equivalente en Yelp, junto a Language Schools
  - Clases de francés · servicio `clases_frances` · sin equivalente en Yelp, junto a Language Schools
  - Clases de portugués · servicio `clases_portugues` · sin equivalente en Yelp, junto a Language Schools
  - Clases de mandarín · servicio `clases_mandarin` · sin equivalente en Yelp, junto a Language Schools
  - Clases de japonés · servicio `clases_japones` · sin equivalente en Yelp, junto a Language Schools
- **Academias y cursos** (solo título) · Specialty Schools
  - Escuelas de manejo · profesionales de `clases_manejo` y negocios `/educacion?kind=driving_school` · Driving Schools
  - Academias y clases de música · profesionales de `musica` y negocios `/educacion?kind=music_school` · sin equivalente en Yelp, junto a Specialty Schools
  - Clases de cocina y repostería · servicio `clases_cocina` · Cooking Schools
  - Capacitación en manipulación de alimentos · servicio `capacitacion_en_manipulacion_de_alimento` · Food Safety Training
  - Clases de doblaje · servicio `clases_de_doblaje` · sin equivalente en Yelp, junto a Drama Schools

## Mascotas

- Veterinarias y tiendas de mascotas · negocios `/veterinarias` · sin equivalente en Yelp, junto a Pets
  - Veterinarias · negocios `/veterinarias?kind=veterinary` (cuentas de `veterinaria`) · Veterinarians
  - Tiendas de mascotas · negocios `/veterinarias?kind=pet_shop` (cuentas de `tiendas_mascotas`) · Pet Stores
- **Servicios para mascotas** (solo título) · Pet Services
  - Peluquería canina y felina · profesionales de `peluqueria_canina` y negocios `/veterinarias?kind=grooming` · Pet Groomers
  - Cuido y paseo de mascotas · servicio `cuido_mascotas` · Pet Sitting
  - Entrenamiento canino · servicio `entrenamiento_canino` · Pet Training
  - Transporte de mascotas · servicio `transporte_mascotas` · Pet Transportation

## Servicios financieros

- Bancos y cajeros · negocios `/bancos` · Banks & Credit Unions
- Casas de cambio · negocios `/bancos?kind=exchange` · Currency Exchange
- Corredor de seguros · servicio `corredor_seguros` · Insurance
- Asesoría financiera · servicio `asesoria_financiera` · Financial Advising
- Asesoría tributaria · servicio `asesoria_tributaria` · Tax Services

## Sabor local

Sin contenido por ahora.

## Servicios públicos y gobierno

- Oficinas públicas · negocios `/tramites` · sin equivalente en Yelp, junto a Public Services & Government
- Municipalidades · negocios `/tramites?kind=municipality` · Municipality
- Instituciones públicas · negocios `/tramites?kind=institution` · sin equivalente en Yelp, junto a Civic Center
- Policía · negocios `/tramites?kind=police` · Police Departments
- Tribunales y juzgados · negocios `/tramites?kind=court` · Courthouses
- Correos · negocios `/tramites?kind=post_office` · Post Offices
- Registro y migración · negocios `/tramites?kind=registry` · Registry Office

## Medios de comunicación

Sin contenido por ahora.

## Organizaciones religiosas

Sin contenido por ahora.

## Categorías unidas: 26

| Categoría | Encabezado | Página | Servicios que incluye |
| --- | --- | --- | --- |
| Joyerías y relojerías | Compras | `/tiendas?kind=jewelry` | Joyería (`joyeria`), Relojería (`relojeria`) |
| Mueblerías | Compras | `/tiendas?kind=furniture` | Muebles (`muebles`) |
| Tiendas de colchones | Compras | `/tiendas?kind=mattress` | Colchones y descanso (`colchones_y_descanso`), Camas (`camas`) |
| Viveros y tiendas de plantas | Compras | `/tiendas?kind=garden_centre` | Viveros (`viveros`) |
| Tiendas de bicicletas | Compras | `/tiendas?kind=bicycle` | Accesorios para bicicletas (`accesorios_para_bicicletas`) |
| Floristerías | Compras | `/tiendas?kind=florist` | Floristería (`floristeria`) |
| Tiendas de cosméticos y perfumes | Compras | `/tiendas?kind=cosmetics` | Cosméticos y cuidado personal (`cosmeticos`) |
| Equipo médico | Compras | `/tiendas?kind=medical_supply` | Venta de equipo médico y dental (`venta_equipo_medico_dental`) |
| Pastelerías | Supermercados y comida | `/cafes?kind=pastry` | Pastelería y repostería (`panaderias`) |
| Salones de belleza y barberías | Belleza y spa | `/belleza` | Peluquería y barbería (`peluqueria`), Servicios de belleza (`belleza`) |
| Centros de estética | Belleza y spa | `/belleza?kind=beauty` | Estética facial (`estetica_facial`) |
| Masajes | Belleza y spa | `/belleza?kind=massage` | Masajes terapéuticos (`masajes`) |
| Centros de copiado e impresión | Reparaciones y otros servicios | `/tiendas?kind=copyshop` | Impresión y fotocopias (`imprenta`) |
| Yoga | Deporte y paseos | `/gimnasios?kind=yoga` | Yoga (`yoga`) |
| Academias y clases de baile | Deporte y paseos | `/gimnasios?kind=dance` | Clases de baile (`clases_baile`) |
| Talleres mecánicos | Carros y motos | `/talleres` | Mecánica automotriz (`mecanica`) |
| Tiendas de repuestos | Carros y motos | `/talleres?kind=parts` | Repuestos automotrices (`venta_repuestos_automotris`) |
| Llanteras | Carros y motos | `/talleres?kind=tyres` | Llantas y aros (`cambio_llantas`) |
| Lavacar | Carros y motos | `/lavacar` | Lavado de vehículos (`lavado_vehiculos`) |
| Talleres de motos | Carros y motos | `/talleres?kind=motorcycle_repair` | Mecánica de motos (`mecanica_de_motos`) |
| Tours y museos | Hoteles y viajes | `/tours` | Operador turístico (`operador_turistico`) |
| Alquiler de carros | Hoteles y viajes | `/transporte?kind=car_rental` | Alquiler de vehículos (`alquiler_vehiculos`) |
| Agencias de viajes | Hoteles y viajes | `/tours?kind=travel_agency` | Agencia de viajes (`agencia_viajes`) |
| Escuelas de manejo | Educación | `/educacion?kind=driving_school` | Clases de manejo (`clases_manejo`) |
| Academias y clases de música | Educación | `/educacion?kind=music_school` | Clases de música (`musica`) |
| Peluquería canina y felina | Mascotas | `/veterinarias?kind=grooming` | Peluquería canina (`peluqueria_canina`) |

## Excepciones: 94 categorías nuestras sin una igual en Yelp

Van junto a la más cercana.

| Categoría | Id o dirección | Encabezado | Junto a (Yelp) |
| --- | --- | --- | --- |
| Sodas y comida típica | `/restaurantes?soda=1` | Restaurantes | Latin American |
| Tecnología y celulares | `/tiendas?kind=mobile_phone,telecom,electronics,computer,video_games,photo` | Compras | Electronics |
| Licencias de software | `suscripciones_y_licencias` | Compras | Computers |
| Radios de comunicación | `radios_de_comunicacion` | Compras | Electronics |
| Pisos y azulejos | `/ferreterias?kind=tiles` | Compras | Kitchen & Bath |
| Material eléctrico | `/ferreterias?kind=electrical` | Compras | Lighting Stores |
| Semillas | `semillas` | Compras | Nurseries & Gardening |
| Fertilizantes | `fertilizantes` | Compras | Nurseries & Gardening |
| Productos de limpieza | `productos_de_limpieza` | Compras | Kitchen Supplies |
| Regalos, juguetes y fiestas | `/tiendas?kind=gift,toys,baby,party,crafts` | Compras | Flowers & Gifts |
| Mercados y carnicerías | `/mercados-y-carnicerias` | Supermercados y comida | Specialty Food |
| Cacao | `cacao` | Supermercados y comida | Chocolatiers & Shops |
| Productos agrícolas | `productos_agricolas` | Supermercados y comida | Farmers Market |
| Huevos | `huevos` | Supermercados y comida | Farmers Market |
| Preparación de comidas | `preparacion_de_comidas` | Supermercados y comida | Food Delivery Services |
| Cirugía bariátrica | `cirugia_bariatrica` | Salud y medicina | Surgeons |
| Nutrición pediátrica | `nutricion_pediatrica` | Salud y medicina | Nutritionists |
| Neuropsicología | `neuropsicologa` | Salud y medicina | Psychologists |
| Enfermería | `enfermeria` | Salud y medicina | Home Health Care |
| Electromecánica | `electromecanica` | Servicios para el hogar | Electricians |
| Electricidad industrial | `electricidad_industrial` | Servicios para el hogar | Electricians |
| Bombas de agua | `bombas_agua` | Servicios para el hogar | Plumbing |
| Drenajes y alcantarillados | `drenajes_y_alcantarillados` | Servicios para el hogar | Plumbing |
| Instalación de redes de glp | `instalacion_y_certificacion_de_red_de_gl` | Servicios para el hogar | Plumbing |
| Captación y reúso de agua de lluvia | `captacion_y_reuso_de_agua_de_lluvia` | Servicios para el hogar | Plumbing |
| Maestro de obras | `maestro_obras` | Servicios para el hogar | General Contractors |
| Remodelación | `remodelacion` | Servicios para el hogar | General Contractors |
| Refrigeración | `refrigeracion` | Servicios para el hogar | Heating & Air Conditioning/HVAC |
| Limpieza post-construcción | `limpieza_post_construccion` | Servicios para el hogar | Home Cleaning |
| Desinfección y sanitización | `desinfeccion` | Servicios para el hogar | Home Cleaning |
| Fletes y carga | `fletes` | Servicios para el hogar | Movers |
| Closets | `closets` | Servicios para el hogar | Cabinetry |
| Asesoría en huertas | `asesoria_en_huertas` | Servicios para el hogar | Gardeners |
| Microcemento | `microcemento` | Servicios para el hogar | Flooring |
| Pulido de concreto | `pulido_de_concreto` | Servicios para el hogar | Flooring |
| Instalación de adoquines | `instalacion_de_adoquin_y_colocacion_de_a` | Servicios para el hogar | Masonry/Concrete |
| Pavimentación asfáltica | `pavimentacion_asfaltica` | Servicios para el hogar | Masonry/Concrete |
| Construcción de gaviones | `construccion_de_gaviones` | Servicios para el hogar | Masonry/Concrete |
| Cámaras de seguridad | `camaras_seguridad` | Servicios para el hogar | Security Systems |
| Alarmas para casas y negocios | `alarmas` | Servicios para el hogar | Security Systems |
| Monitoreo de alarmas | `monitoreo_alarmas` | Servicios para el hogar | Security Systems |
| Control de acceso | `control_acceso` | Servicios para el hogar | Security Systems |
| Mantenimiento de extintores | `mantenimiento_de_extintores` | Servicios para el hogar | Fire Protection Services |
| Reparación de computadoras | `reparacion_computadoras` | Reparaciones y otros servicios | IT Services & Computer Repair |
| Soporte técnico | `soporte_tecnico` | Reparaciones y otros servicios | IT Services & Computer Repair |
| Reparación de impresoras | `reparacion_impresoras` | Reparaciones y otros servicios | IT Services & Computer Repair |
| Consultoría TI | `consultoria_ti` | Reparaciones y otros servicios | IT Services & Computer Repair |
| Ciberseguridad | `ciberseguridad` | Reparaciones y otros servicios | IT Services & Computer Repair |
| Mantenimiento de equipo médico | `mantenimiento_equipo_medico` | Reparaciones y otros servicios | Electronics Repair |
| Lavado de muebles | `lavado_muebles` | Reparaciones y otros servicios | Carpet Cleaning |
| Logística y distribución | `logistica_y_distribucion` | Reparaciones y otros servicios | Couriers & Delivery Services |
| Herrería | `herreria` | Reparaciones y otros servicios | Metal Fabricators |
| Animación de eventos | `animacion_de_eventos` | Eventos | Party & Event Planning |
| Decoración | `decoracion` | Eventos | Party & Event Planning |
| Fotografía y video con drones | `fotografia_y_video_con_drones` | Eventos | Photographers |
| Maestro de ceremonias | `maestro_ceremonias` | Eventos | Officiants |
| Invitaciones digitales | `invitaciones_digitales` | Eventos | Cards & Stationery |
| CrossFit y funcional | `/gimnasios?kind=crossfit` | Deporte y paseos | Gyms |
| Entrenamiento deportivo | `entrenamiento_deportivo` | Deporte y paseos | Trainers |
| Atracciones | `/atracciones` | Deporte y paseos | Active Life |
| Parques nacionales y reservas | `/atracciones?kind=national_park` | Deporte y paseos | Parks |
| Volcanes | `/atracciones?kind=volcano` | Deporte y paseos | Hiking |
| Cataratas | `/atracciones?kind=waterfall` | Deporte y paseos | Hiking |
| Miradores | `/atracciones?kind=viewpoint` | Deporte y paseos | Hiking |
| Cuevas | `/atracciones?kind=cave` | Deporte y paseos | Hiking |
| Auditoría | `auditoria` | Servicios profesionales | Accountants |
| Ingeniería eléctrica | `ingenieria_electrica` | Servicios profesionales | Architects |
| Ingeniería mecánica | `ingenieria_mecanica` | Servicios profesionales | Architects |
| Ingeniería industrial | `ingenieria_industrial` | Servicios profesionales | Architects |
| Automatización industrial | `automatizacion_industrial` | Servicios profesionales | Architects |
| Diseño y arte | `diseno` | Servicios profesionales | Graphic Design |
| Call center | `call_center` | Servicios profesionales | Marketing |
| Vendedor | `vendedor` | Servicios profesionales | Marketing |
| Gestión de proyectos | `gestion_de_proyectos` | Servicios profesionales | Business Consulting |
| Consultoría ambiental | `consultoria_ambiental` | Servicios profesionales | Business Consulting |
| Consultoría para negocios de alimentos | `consultoria_alimentaria` | Servicios profesionales | Business Consulting |
| Aire acondicionado automotriz | `aire_acondicionado_automotriz` | Carros y motos | Auto Repair |
| Rastreo gps | `servicio_de_rastreo_por_gps` | Carros y motos | Auto Security |
| Hospedaje | `/hospedaje` | Hoteles y viajes | Hotels |
| Cabinas | `/hospedaje?kind=cabins` | Hoteles y viajes | Hotels |
| Moteles | `/hospedaje?kind=motel` | Hoteles y viajes | Hotels |
| Guía turístico | `guia_turistico` | Hoteles y viajes | Tours |
| Centros educativos | `/educacion` | Educación | Education |
| Capacitación empresarial | `capacitacion_empresarial` | Educación | Adult Education |
| Clases de inglés | `idiomas` | Educación | Language Schools |
| Clases de francés | `clases_frances` | Educación | Language Schools |
| Clases de portugués | `clases_portugues` | Educación | Language Schools |
| Clases de mandarín | `clases_mandarin` | Educación | Language Schools |
| Clases de japonés | `clases_japones` | Educación | Language Schools |
| Academias y clases de música | `/educacion?kind=music_school` | Educación | Specialty Schools |
| Clases de doblaje | `clases_de_doblaje` | Educación | Drama Schools |
| Veterinarias y tiendas de mascotas | `/veterinarias` | Mascotas | Pets |
| Oficinas públicas | `/tramites` | Servicios públicos y gobierno | Public Services & Government |
| Instituciones públicas | `/tramites?kind=institution` | Servicios públicos y gobierno | Civic Center |

"Clínicas y consultorios" (`/salud`) y sus tipos están en el árbol, pero la sección está apagada (`DIR_HEALTH_ENABLED`); mientras tanto se ven los servicios (Odontología, Fisioterapia...) y las ópticas, en Compras.
