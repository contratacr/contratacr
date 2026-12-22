# Categorías de ContrataCR

Archivo generado con `node scripts/directory/categorias-doc.mjs` a partir de `src/lib/directory/group-tree.ts`. No se edita a mano.

## Reglas

1. Cada tipo de **negocio** (restaurantes, gasolineras, farmacias) es una sola categoría de primer nivel: un toque y se ven los resultados.
2. Los **servicios** van en divisiones y, dentro de cada una, sus servicios.
3. Profesionales y negocios nunca van en la misma lista, solo en bloques separados.
4. Un servicio nunca se oculta porque exista un negocio parecido: "Mecánica automotriz" (servicio) y "Talleres mecánicos" (negocio) aparecen los dos.
5. Un solo nombre por categoría en todas las pantallas. Los id y las direcciones no cambian.
6. Las cuentas que son un negocio pero se registraron con perfil profesional salen en la página de su sección, en el bloque "... con perfil en ContrataCR".

## Servicios: 20 divisiones, 264 servicios

### Hogar y jardín (45)

Id de la división: `hogar`

- Plomería (`plomeria`)
- Calentadores de agua (`calentadores`)
- Bombas de agua (`bombas_agua`)
- Cilindro de gas (`servicio_gas`)
- Instalación de redes de glp (`instalacion_y_certificacion_de_red_de_gl`)
- Drenajes y alcantarillados (`drenajes_y_alcantarillados`)
- Captación y reúso de agua de lluvia (`captacion_y_reuso_de_agua_de_lluvia`)
- Electricidad (`electricidad`)
- Sistemas de energía solar (`energia_solar_instalaciones`)
- Reparación de plantas eléctricas (`reparacion_de_plantas_electricas`)
- Electromecánica (`electromecanica`)
- Aire acondicionado (`aire_acondicionado`)
- Refrigeración (`refrigeracion`)
- Reparación de electrodomésticos (`reparacion_electrodomesticos`)
- Cerrajería (`cerrajeria`)
- Pintura (`pintura`)
- Pisos y revestimientos (`pisos`)
- Gypsum y drywall (`gypsum`)
- Impermeabilización (`impermeabilizacion`)
- Muralismo (`muralismo`)
- Techos y cubiertas (`techos`)
- Instalación y reparación de canoas (`instalacion_de_canoas`)
- Ventanas y puertas (`ventanas_puertas`)
- Vidriería (`vidrieria`)
- Herrería (`herreria`)
- Soldadura (`soldadura`)
- Portones eléctricos (`portones_electricos`)
- Cortinas y persianas (`cortinas_y_persianas`)
- Carpintería (`carpinteria`)
- Ebanistería (`ebanisteria`)
- Closets (`closets`)
- Tapicería de muebles (`tapiceria`)
- Instalaciones y armado de muebles (`instalaciones_y_armado_de_muebles`)
- Muebles (`muebles`)
- Muebles de oficina (`muebles_de_oficina`)
- Camas (`camas`)
- Colchones y descanso (`colchones_y_descanso`)
- Jardinería (`jardineria`)
- Poda de árboles (`poda_arboles`)
- Paisajismo (`paisajismo`)
- Césped sintético (`cesped_sintetico`)
- Riego automatizado (`riego_automatizado`)
- Pérgolas y ranchos (`pergolas`)
- Limpieza de piscinas (`limpieza_piscinas`)
- Fumigación (`fumigacion`)

### Construcción e ingeniería (22)

Id de la división: `construccion_ingenieria`

- Construcción (`construccion`)
- Maestro de obras (`maestro_obras`)
- Remodelación (`remodelacion`)
- Microcemento (`microcemento`)
- Pulido de concreto (`pulido_de_concreto`)
- Instalación de adoquines (`instalacion_de_adoquin_y_colocacion_de_a`)
- Pavimentación asfáltica (`pavimentacion_asfaltica`)
- Construcción de gaviones (`construccion_de_gaviones`)
- Alquiler de maquinaria y equipo (`alquiler_de_maquinaria_y_equipo`)
- Arquitectura (`arquitectura`)
- Ingeniería civil (`ingenieria_civil`)
- Ingeniería eléctrica (`ingenieria_electrica`)
- Electricidad industrial (`electricidad_industrial`)
- Ingeniería mecánica (`ingenieria_mecanica`)
- Ingeniería industrial (`ingenieria_industrial`)
- Automatización industrial (`automatizacion_industrial`)
- Manufactura industrial (`manufactura`)
- Topografía (`topografia`)
- Inspección de propiedades (`inspeccion_de_propiedades`)
- Sistemas contra incendios (`sistemas_contra_incendio`)
- Mantenimiento de extintores (`mantenimiento_de_extintores`)
- Ascensores y escaleras eléctricas (`ascensores_y_escaleras_electricas`)

### Limpieza (11)

Id de la división: `limpieza`

- Limpieza del hogar (`limpieza`)
- Limpieza de oficinas (`limpieza_oficinas`)
- Limpieza post-construcción (`limpieza_post_construccion`)
- Hidrolavado (`hidro_lavado_de_paredes_y_techos`)
- Desinfección y sanitización (`desinfeccion`)
- Productos de limpieza (`productos_de_limpieza`)
- Lavado de alfombras y tapetes (`lavado_alfombras`)
- Lavado de muebles (`lavado_muebles`)
- Lavandería (`lavanderia`)
- Limpieza de tanques sépticos (`limpieza_de_tanques_septicos`)
- Recolección de chatarra (`recoleccion_de_chatarra`)

### Salud y bienestar (38)

Id de la división: `salud`

- Medicina general (`medicina_domicilio`)
- Médico especialista (`medico_especialista`)
- Pediatría (`pediatria`)
- Cardiología (`cardiologia`)
- Dermatología (`dermatologia`)
- Ginecología (`ginecologia`)
- Urología (`urologia`)
- Neurología (`neurologia`)
- Neumología (`neumologia`)
- Ortopedia (`ortopedia`)
- Psiquiatría (`psiquiatria`)
- Cirugía general (`cirugia_general`)
- Cirugía bariátrica (`cirugia_bariatrica`)
- Cirugía plástica (`cirugia_plastica`)
- Medicina estética (`medicina_estetetica`)
- Odontología (`odontologia`)
- Ortodoncia (`ortodoncia`)
- Psicología (`psicologia`)
- Neuropsicología (`neuropsicologa`)
- Fisioterapia (`fisioterapia`)
- Terapia del lenguaje (`terapia_lenguaje`)
- Terapia ocupacional (`terapia_ocupacional`)
- Audiología (`audiologia`)
- Podología (`podologia`)
- Osteopatía (`osteopatia`)
- Acupuntura y medicina alternativa (`acupuntura`)
- Nutrición (`nutricion`)
- Nutrición pediátrica (`nutricion_pediatrica`)
- Consultoría en lactancia materna (`consultoria_en_lactancia_materna`)
- Optometría (`optometria`)
- Laboratorio clínico (`laboratorio_clinico`)
- Enfermería (`enfermeria`)
- Ambulancias privadas (`ambulancias_privadas`)
- Venta de equipo médico y dental (`venta_equipo_medico_dental`)
- Mantenimiento de equipo médico (`mantenimiento_equipo_medico`)
- Yoga (`yoga`)
- Entrenamiento personal (`entrenamiento_personal`)
- Entrenamiento deportivo (`entrenamiento_deportivo`)

### Belleza (11)

Id de la división: `belleza`

- Peluquería y barbería (`peluqueria`)
- Uñas y manicure (`unhas`)
- Servicios de belleza (`belleza`)
- Estética facial (`estetica_facial`)
- Maquillaje (`maquillaje`)
- Pestañas (`pestanas`)
- Depilación (`depilacion`)
- Bronceado (`bronceado`)
- Cosméticos y cuidado personal (`cosmeticos`)
- Spa (`spa`)
- Masajes terapéuticos (`masajes`)

### Arreglos de ropa, calzado y joyas (4)

Id de la división: `moda_y_cuidado_personal`

- Costura y arreglos de ropa (`costura_y_arreglos_de_ropa`)
- Zapatería (`zapateria`)
- Relojería (`relojeria`)
- Joyería (`joyeria`)

### Vehículos y transporte (22)

Id de la división: `automotriz`

- Mecánica automotriz (`mecanica`)
- Mecánica de motos (`mecanica_de_motos`)
- Hojalatería para techos (`hojalateria`)
- Electricidad automotriz (`electricidad_automotriz`)
- Aire acondicionado automotriz (`aire_acondicionado_automotriz`)
- Transmisiones automáticas (`transmisiones_automaticas`)
- Tapicería automotriz (`tapiceria_automotriz`)
- Polarizado (`polarizado`)
- Alarmas para vehículos (`alarmas_para_vehiculos`)
- Llantas y aros (`cambio_llantas`)
- Repuestos automotrices (`venta_repuestos_automotris`)
- Lavado de vehículos (`lavado_vehiculos`)
- Detallado automotriz (`detailing`)
- Servicio de grúa (`grua`)
- Mecánica de bicicletas (`mecanica_bicicletas`)
- Accesorios para bicicletas (`accesorios_para_bicicletas`)
- Mudanzas (`mudanzas`)
- Fletes y carga (`fletes`)
- Mensajería y delivery (`mensajeria`)
- Logística y distribución (`logistica_y_distribucion`)
- Transporte privado (`transporte_privado`)
- Alquiler de vehículos (`alquiler_vehiculos`)

### Tecnología (16)

Id de la división: `tecnologia`

- Reparación de computadoras (`reparacion_computadoras`)
- Reparación de celulares (`reparacion_celulares`)
- Reparación de impresoras (`reparacion_impresoras`)
- Reparación de televisores (`reparacion_de_televisores`)
- Servicios de TI (`tecnologia`)
- Soporte técnico (`soporte_tecnico`)
- Redes e internet (`redes_internet`)
- Consultoría TI (`consultoria_ti`)
- Ciberseguridad (`ciberseguridad`)
- Licencias de software (`suscripciones_y_licencias`)
- Desarrollo web (`desarrollo_web`)
- Desarrollo de apps móviles (`diseno_apps`)
- Domótica y smart home (`domotica`)
- Sistemas de audio (`venta_sistemas_de_sonido`)
- Radios de comunicación (`radios_de_comunicacion`)
- Impresión 3D (`impresion_3d`)

### Seguridad (8)

Id de la división: `seguridad`

- Cámaras de seguridad (`camaras_seguridad`)
- Alarmas para casas y negocios (`alarmas`)
- Monitoreo de alarmas (`monitoreo_alarmas`)
- Cercas eléctricas (`cercas_electricas`)
- Control de acceso (`control_acceso`)
- Guardas de seguridad (`guardas_seguridad`)
- Investigación privada (`investigacion_privada`)
- Rastreo gps (`servicio_de_rastreo_por_gps`)

### Cuidado de personas (3)

Id de la división: `cuidado`

- Cuidado de adultos mayores (`cuidado_adultos`)
- Cuidado de personas con discapacidad (`cuidado_discapacidad`)
- Cuidado infantil y niñera (`cuidado_infantil`)

### Servicios para negocios (18)

Id de la división: `profesional`

- Abogados y servicios legales (`legal`)
- Notaría (`notaria`)
- Contabilidad y finanzas (`contabilidad`)
- Asesoría tributaria (`asesoria_tributaria`)
- Auditoría (`auditoria`)
- Consultoría empresarial (`consultoria`)
- Gestión de proyectos (`gestion_de_proyectos`)
- Consultoría ambiental (`consultoria_ambiental`)
- Consultoría para negocios de alimentos (`consultoria_alimentaria`)
- Recursos humanos (`recursos_humanos`)
- Elaboración de currículum (`elaboracion_de_curriculum`)
- Capacitación empresarial (`capacitacion_empresarial`)
- Asistente administrativo (`asistente_administrativo`)
- Vendedor (`vendedor`)
- Call center (`call_center`)
- Traducción e interpretación (`traduccion`)
- Bienes raíces (`bienes_raices`)
- Avalúos (`avaluos`)

### Finanzas y seguros (3)

Id de la división: `dinero`

- Casa de empeños (`casa_de_empenos`)
- Corredor de seguros (`corredor_seguros`)
- Asesoría financiera (`asesoria_financiera`)

### Marketing, diseño y medios (14)

Id de la división: `creatividad`

- Marketing digital (`marketing_digital`)
- Publicidad (`publicidad`)
- Rotulación (`rotulacion`)
- Impresión y fotocopias (`imprenta`)
- Redacción de contenido (`redaccion_contenido`)
- Diseño gráfico (`diseno_grafico`)
- Diseño y arte (`diseno`)
- Sublimación (`sublimaciones`)
- Fotografía profesional (`fotografia`)
- Producción de video (`produccion_video`)
- Fotografía y video con drones (`fotografia_y_video_con_drones`)
- Audio y video profesional (`audio_video`)
- Restauración de piezas decorativas (`restauracion_de_piezas_decorativas`)
- Velas artesanales (`velas`)

### Eventos (11)

Id de la división: `eventos`

- Organización de eventos (`organizacion_eventos`)
- Decoración (`decoracion`)
- Floristería (`floristeria`)
- Alquiler de mobiliario (`alquiler_mobiliario`)
- Invitaciones digitales (`invitaciones_digitales`)
- DJ y sonido (`dj_sonido`)
- Cimarrona (`cimarrona`)
- Animación infantil (`animacion_infantil`)
- Animación de eventos (`animacion_de_eventos`)
- Maestro de ceremonias (`maestro_ceremonias`)
- Fotografía de eventos (`fotografia_eventos`)

### Educación y clases (14)

Id de la división: `educacion`

- Clases de inglés (`idiomas`)
- Clases de francés (`clases_frances`)
- Clases de portugués (`clases_portugues`)
- Clases de mandarín (`clases_mandarin`)
- Clases de japonés (`clases_japones`)
- Tutorías académicas (`tutorias`)
- Preparación universitaria (`preparacion_universitaria`)
- Clases de música (`musica`)
- Clases de baile (`clases_baile`)
- Clases de manejo (`clases_manejo`)
- Clases de cocina y repostería (`clases_cocina`)
- Capacitación en manipulación de alimentos (`capacitacion_en_manipulacion_de_alimento`)
- Clases de doblaje (`clases_de_doblaje`)
- Coaching (`coaching`)

### Turismo y viajes (3)

Id de la división: `turismo`

- Operador turístico (`operador_turistico`)
- Agencia de viajes (`agencia_viajes`)
- Guía turístico (`guia_turistico`)

### Mascotas (4)

Id de la división: `mascotas`

- Peluquería canina (`peluqueria_canina`)
- Cuido y paseo de mascotas (`cuido_mascotas`)
- Entrenamiento canino (`entrenamiento_canino`)
- Transporte de mascotas (`transporte_mascotas`)

### Agro (10)

Id de la división: `agricultura`

- Productos agrícolas (`productos_agricolas`)
- Café gourmet (`cafe_gourmet`)
- Cacao (`cacao`)
- Miel (`miel`)
- Huevos (`huevos`)
- Fertilizantes (`fertilizantes`)
- Semillas (`semillas`)
- Maquinaria agrícola (`maquinaria_agricola`)
- Viveros (`viveros`)
- Asesoría en huertas (`asesoria_en_huertas`)

### Comida y catering (5)

Id de la división: `comer`

- Catering y banquetes (`catering`)
- Chef privado y cocina (`chef`)
- Bartending (`bartending`)
- Pastelería y repostería (`panaderias`)
- Preparación de comidas (`preparacion_de_comidas`)

### Trámites y documentos (2)

Id de la división: `servicios-publicos`

- Gestoría de trámites (`gestoria_tramites`)
- Tramitación de pasaportes y visados (`tramitacion_de_pasaportes_y_visados`)

## Negocios y lugares: 34 categorías de primer nivel

| Categoría | Dirección | Servicios antiguos cuyas cuentas salen aquí |
| --- | --- | --- |
| Farmacias | `/farmacias` | `farmacias` |
| Gimnasios | `/gimnasios` | `gimnasio` |
| Salones de belleza y barberías | `/belleza` |  |
| Talleres mecánicos | `/talleres` |  |
| Lavacar | `/lavacar` |  |
| Gasolineras | `/gasolineras` | `gasolineras` |
| Parqueos | `/parqueos` |  |
| Transporte y terminales | `/transporte` |  |
| Bancos y cajeros | `/bancos` |  |
| Centros educativos | `/educacion` |  |
| Hospedaje | `/hospedaje` | `hotel`, `hostel`, `cabina`, `airbnb` |
| Atracciones | `/atracciones` |  |
| Tours y museos | `/tours` |  |
| Veterinarias y tiendas de mascotas | `/veterinarias` | `tiendas_mascotas`, `veterinaria` |
| Restaurantes | `/restaurantes` | `restaurantes_comida`, `pizzeria`, `mariscos`, `comida_asiatica`, `comida_rapida` |
| Cafeterías | `/cafes?kind=cafe,coffee_shop` | `cafeterias` |
| Panaderías y postres | `/cafes?kind=bakery,pastry,ice_cream` | `panaderia` |
| Bares | `/cafes?kind=bar,pub` |  |
| Supermercados | `/supermercados` | `supermercados_minisuper` |
| Pulperías y minisúper | `/pulperias` |  |
| Mercados y carnicerías | `/mercados-y-carnicerias` | `carnicerias_verdulerias` |
| Tiendas | `/tiendas` | `papelerias_librerias` |
| Moda | `/tiendas?kind=clothes,shoes,jewelry,bags,second_hand` |  |
| Tecnología y celulares | `/tiendas?kind=mobile_phone,telecom,electronics,computer,video_games,photo` |  |
| Hogar y decoración | `/tiendas?kind=furniture,mattress,home_decor,appliance` |  |
| Deportes y bicicletas | `/tiendas?kind=sports,outdoor,bicycle` |  |
| Libros y papelería | `/tiendas?kind=books,stationery,copyshop` | `papelerias_librerias` |
| Regalos, juguetes y fiestas | `/tiendas?kind=gift,toys,baby,party,crafts` |  |
| Tiendas de flores | `/tiendas?kind=florist` |  |
| Tiendas por departamentos y bazares | `/tiendas?kind=department_store,variety_store` |  |
| Ferreterías | `/ferreterias` | `ferreterias` |
| Centros comerciales | `/centros-comerciales` |  |
| Ópticas | `/salud?kind=optician` | `optica_lentes` |
| Oficinas públicas | `/tramites` |  |

"Clínicas y consultorios" (`/salud`) existe, pero está apagada (`DIR_HEALTH_ENABLED`); mientras tanto solo se ven las ópticas.
