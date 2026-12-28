# Íconos por servicio (2026-12-10)

Dueño: «Electricidad tiene ícono de mueble». Antes cada servicio mostraba el ícono de su GRUPO (el sillón de Hogar para plomeros, electricistas, cerrajeros...). Ahora cada servicio tiene su propio ícono de lucide-react en `src/lib/data/category-icons.ts` (`CATEGORY_ICONS`), y todas las pantallas lo leen con `categoryIcon(id)` (`src/lib/visuals/section-visuals.ts`): chips de búsqueda, tarjetas, menús, listas del árbol de grupos y pines del mapa. Un servicio sin entrada (categoría personalizada del admin) usa el ícono de su grupo. Los íconos de los grupos (fichas de grupo) no cambian. No se usa Sparkles.

280 servicios con ícono propio; 269 cambian respecto al ícono de grupo anterior; 11 ya coincidían.

## Secciones del directorio (src/lib/visuals/section-visuals.ts)

| sección | antes | después | por qué |
|---|---|---|---|
| salud | Heart | Stethoscope | Un corazón se lee como «favoritos» en un pin de mapa; el estetoscopio dice salud/clínica. La ficha del grupo Salud conserva el corazón. |
| restaurantes:sandwiches | EggFried | Sandwich | Un huevo frito no decía sándwich. |
| el resto (restaurantes, cafés, bares, supermercados, pulperías, ferreterías, farmacias, gasolineras, talleres, bancos, hospedaje, tours, gimnasios, veterinarias, belleza, parqueos, lavacar, atracciones, tiendas, centros comerciales, mercados y carnicerías, trámites, educación, transporte) | | sin cambio | Ya eran la elección más clara. |

## Tabla completa: antes y después

| id | etiqueta (es) | antes | después | por qué |
|---|---|---|---|---|
| plomeria | Plomería | Armchair (grupo hogar) | ShowerHead | Regadera: agua y tuberías |
| electricidad | Electricidad | Armchair (grupo hogar) | Zap | Rayo: corriente eléctrica (antes el sillón de Hogar) |
| construccion | Construcción | HardHat (grupo construccion_ingenieria) | BrickWall | Muro de ladrillos |
| maestro_obras | Maestro de obras | HardHat (grupo construccion_ingenieria) | HardHat | Sin cambio (ya era el adecuado) |
| pintura | Pintura | Armchair (grupo hogar) | PaintRoller | Rodillo de pintar |
| carpinteria | Carpintería | Armchair (grupo hogar) | Hammer | Martillo: obra en madera |
| ebanisteria | Ebanistería | Armchair (grupo hogar) | Ruler | Ícono propio del oficio en vez del genérico del grupo |
| tapiceria | Tapicería de muebles | Armchair (grupo hogar) | Sofa | Sofá: aquí sí es mueble tapizado |
| remodelacion | Remodelación | HardHat (grupo construccion_ingenieria) | HousePlus | Ícono propio del oficio en vez del genérico del grupo |
| techos | Techos y cubiertas | Armchair (grupo hogar) | House | Casa con techo |
| pisos | Pisos y revestimientos | Armchair (grupo hogar) | Grid2x2 | Ícono propio del oficio en vez del genérico del grupo |
| impermeabilizacion | Impermeabilización | Armchair (grupo hogar) | Umbrella | Ícono propio del oficio en vez del genérico del grupo |
| fumigacion | Fumigación | Armchair (grupo hogar) | Bug | Ícono propio del oficio en vez del genérico del grupo |
| control_plagas | Control de plagas exterior | Armchair (grupo hogar) | Bug | Ícono propio del oficio en vez del genérico del grupo |
| cerrajeria | Cerrajería | Armchair (grupo hogar) | KeyRound | Llave |
| aire_acondicionado | Aire acondicionado | Armchair (grupo hogar) | AirVent | Ducto de aire |
| calentadores | Calentadores de agua | Armchair (grupo hogar) | ThermometerSun | Ícono propio del oficio en vez del genérico del grupo |
| bombas_agua | Bombas de agua | Armchair (grupo hogar) | Gauge | Ícono propio del oficio en vez del genérico del grupo |
| ventanas_puertas | Ventanas y puertas | Armchair (grupo hogar) | DoorOpen | Ícono propio del oficio en vez del genérico del grupo |
| vidrieria | Vidriería | Armchair (grupo hogar) | Frame | Ícono propio del oficio en vez del genérico del grupo |
| soldadura | Soldadura | Armchair (grupo hogar) | FlameKindling | Ícono propio del oficio en vez del genérico del grupo |
| herreria | Herrería | Armchair (grupo hogar) | Anvil | Ícono propio del oficio en vez del genérico del grupo |
| gypsum | Gypsum y drywall | Armchair (grupo hogar) | PanelTop | Ícono propio del oficio en vez del genérico del grupo |
| servicio_gas | Servicio de gas | Armchair (grupo hogar) | Flame | Ícono propio del oficio en vez del genérico del grupo |
| reparacion_electrodomesticos | Reparación de electrodomésticos | Armchair (grupo hogar) | WashingMachine | Ícono propio del oficio en vez del genérico del grupo |
| cortinas_y_persianas | Cortinas y persianas | Armchair (grupo hogar) | Blinds | Ícono propio del oficio en vez del genérico del grupo |
| reparacion_de_plantas_electricas | Reparación de plantas eléctricas | Armchair (grupo hogar) | BatteryCharging | Ícono propio del oficio en vez del genérico del grupo |
| electromecanica | Electromecánica | Armchair (grupo hogar) | Cog | Ícono propio del oficio en vez del genérico del grupo |
| ingenieria_civil | Ingeniería civil | HardHat (grupo construccion_ingenieria) | Construction | Ícono propio del oficio en vez del genérico del grupo |
| ingenieria_electrica | Ingeniería eléctrica | HardHat (grupo construccion_ingenieria) | CircuitBoard | Ícono propio del oficio en vez del genérico del grupo |
| ingenieria_mecanica | Ingeniería mecánica | HardHat (grupo construccion_ingenieria) | Settings | Ícono propio del oficio en vez del genérico del grupo |
| arquitectura | Arquitectura | HardHat (grupo construccion_ingenieria) | DraftingCompass | Ícono propio del oficio en vez del genérico del grupo |
| topografia | Topografía | HardHat (grupo construccion_ingenieria) | LandPlot | Ícono propio del oficio en vez del genérico del grupo |
| jardineria | Jardinería | Armchair (grupo hogar) | Sprout | Brote de planta |
| poda_arboles | Poda de árboles | Armchair (grupo hogar) | TreeDeciduous | Ícono propio del oficio en vez del genérico del grupo |
| paisajismo | Paisajismo | Armchair (grupo hogar) | Trees | Ícono propio del oficio en vez del genérico del grupo |
| limpieza_piscinas | Limpieza de piscinas | Armchair (grupo hogar) | WavesLadder | Ícono propio del oficio en vez del genérico del grupo |
| riego_automatizado | Riego automatizado | Armchair (grupo hogar) | Droplets | Ícono propio del oficio en vez del genérico del grupo |
| limpieza | Limpieza | Sparkles (grupo limpieza) | SprayCan | Aerosol de limpieza |
| limpieza_oficinas | Limpieza de oficinas | Sparkles (grupo limpieza) | Building | Ícono propio del oficio en vez del genérico del grupo |
| desinfeccion | Desinfección y sanitización | Sparkles (grupo limpieza) | ShieldCheck | Ícono propio del oficio en vez del genérico del grupo |
| lavado_alfombras | Lavado de alfombras y tapetes | Sparkles (grupo limpieza) | Brush | Ícono propio del oficio en vez del genérico del grupo |
| lavado_muebles | Lavado de muebles | Sparkles (grupo limpieza) | Sofa | Sofá: lavado de muebles |
| limpieza_post_construccion | Limpieza post-construcción | Sparkles (grupo limpieza) | BrushCleaning | Ícono propio del oficio en vez del genérico del grupo |
| lavado_vehiculos | Lavado de vehículos | Car (grupo automotriz) | Droplets | Ícono propio del oficio en vez del genérico del grupo |
| tecnologia | Tecnología | Laptop (grupo tecnologia) | Cpu | Ícono propio del oficio en vez del genérico del grupo |
| reparacion_computadoras | Reparación de computadoras | Laptop (grupo tecnologia) | Laptop | Sin cambio (ya era el adecuado) |
| redes_internet | Redes e internet | Laptop (grupo tecnologia) | Wifi | Ícono propio del oficio en vez del genérico del grupo |
| camaras_seguridad | Cámaras de seguridad | Shield (grupo seguridad) | Cctv | Ícono propio del oficio en vez del genérico del grupo |
| cctv | Circuito cerrado CCTV | Shield (grupo seguridad) | Cctv | Ícono propio del oficio en vez del genérico del grupo |
| domotica | Domótica y smart home | Laptop (grupo tecnologia) | HouseWifi | Ícono propio del oficio en vez del genérico del grupo |
| desarrollo_web | Desarrollo web | Laptop (grupo tecnologia) | Code | Ícono propio del oficio en vez del genérico del grupo |
| diseno_grafico | Diseño gráfico | Palette (grupo creatividad) | PenTool | Ícono propio del oficio en vez del genérico del grupo |
| diseno_apps | Desarrollo de apps móviles | Laptop (grupo tecnologia) | AppWindow | Ícono propio del oficio en vez del genérico del grupo |
| soporte_tecnico | Soporte técnico | Laptop (grupo tecnologia) | Headset | Ícono propio del oficio en vez del genérico del grupo |
| ciberseguridad | Ciberseguridad | Laptop (grupo tecnologia) | Lock | Ícono propio del oficio en vez del genérico del grupo |
| consultoria_ti | Consultoría TI | Laptop (grupo tecnologia) | MonitorCog | Ícono propio del oficio en vez del genérico del grupo |
| reparacion_celulares | Reparación de celulares | Laptop (grupo tecnologia) | Smartphone | Ícono propio del oficio en vez del genérico del grupo |
| reparacion_impresoras | Reparación de impresoras | Laptop (grupo tecnologia) | Printer | Ícono propio del oficio en vez del genérico del grupo |
| venta_sistemas_de_sonido | Sistemas de audio | Store (grupo comercios) | Speaker | Ícono propio del oficio en vez del genérico del grupo |
| impresion_3d | Impresión 3D | Laptop (grupo tecnologia) | Box | Ícono propio del oficio en vez del genérico del grupo |
| audio_video | Audio y video profesional | Palette (grupo creatividad) | Video | Ícono propio del oficio en vez del genérico del grupo |
| contabilidad | Contabilidad y finanzas | Briefcase (grupo profesional) | Calculator | Calculadora |
| legal | Abogados y servicios legales | Briefcase (grupo profesional) | Scale | Balanza de la justicia |
| notaria | Notaría | Briefcase (grupo profesional) | Stamp | Ícono propio del oficio en vez del genérico del grupo |
| auditoria | Auditoría | Briefcase (grupo profesional) | ClipboardCheck | Ícono propio del oficio en vez del genérico del grupo |
| asesoria_financiera | Asesoría financiera | Briefcase (grupo profesional) | PiggyBank | Ícono propio del oficio en vez del genérico del grupo |
| corredor_seguros | Corredor de seguros | Briefcase (grupo profesional) | ShieldCheck | Ícono propio del oficio en vez del genérico del grupo |
| asesoria_tributaria | Asesoría tributaria | Briefcase (grupo profesional) | Receipt | Ícono propio del oficio en vez del genérico del grupo |
| consultoria | Consultoría empresarial | Briefcase (grupo profesional) | BriefcaseBusiness | Ícono propio del oficio en vez del genérico del grupo |
| traduccion | Traducción e interpretación | Briefcase (grupo profesional) | Languages | Ícono propio del oficio en vez del genérico del grupo |
| recursos_humanos | Recursos humanos | Briefcase (grupo profesional) | Users | Ícono propio del oficio en vez del genérico del grupo |
| marketing_digital | Marketing digital | Palette (grupo creatividad) | TrendingUp | Ícono propio del oficio en vez del genérico del grupo |
| diseno | Diseño y arte | Palette (grupo creatividad) | Palette | Sin cambio (ya era el adecuado) |
| publicidad | Publicidad | Palette (grupo creatividad) | Megaphone | Ícono propio del oficio en vez del genérico del grupo |
| redaccion_contenido | Redacción de contenido | Palette (grupo creatividad) | PenLine | Ícono propio del oficio en vez del genérico del grupo |
| fotografia | Fotografía profesional | Palette (grupo creatividad) | Camera | Cámara |
| produccion_video | Producción de video | Palette (grupo creatividad) | Clapperboard | Ícono propio del oficio en vez del genérico del grupo |
| capacitacion_empresarial | Capacitación empresarial | Briefcase (grupo profesional) | Presentation | Ícono propio del oficio en vez del genérico del grupo |
| gestoria_tramites | Gestoría de trámites | Briefcase (grupo profesional) | FileCheck | Ícono propio del oficio en vez del genérico del grupo |
| bienes_raices | Bienes raíces | Briefcase (grupo profesional) | Handshake | Ícono propio del oficio en vez del genérico del grupo |
| avaluos | Avalúos | Briefcase (grupo profesional) | BadgeDollarSign | Ícono propio del oficio en vez del genérico del grupo |
| consultoria_ambiental | Consultoría ambiental | Briefcase (grupo profesional) | Recycle | Ícono propio del oficio en vez del genérico del grupo |
| automatizacion_industrial | Automatización industrial | HardHat (grupo construccion_ingenieria) | Bot | Ícono propio del oficio en vez del genérico del grupo |
| sistemas_contra_incendio | Sistemas contra incendios | HardHat (grupo construccion_ingenieria) | FireExtinguisher | Ícono propio del oficio en vez del genérico del grupo |
| coaching | Coaching | BookOpen (grupo educacion) | Target | Ícono propio del oficio en vez del genérico del grupo |
| mantenimiento_equipo_medico | Mantenimiento de equipo médico | Briefcase (grupo profesional) | HeartPulse | Ícono propio del oficio en vez del genérico del grupo |
| venta_equipo_medico_dental | Venta de equipo médico y dental | Store (grupo comercios) | Stethoscope | Ícono propio del oficio en vez del genérico del grupo |
| entrenamiento_personal | Entrenamiento personal | Heart (grupo salud) | Dumbbell | Ícono propio del oficio en vez del genérico del grupo |
| entrenamiento_deportivo | Entrenamiento deportivo | Heart (grupo salud) | Medal | Ícono propio del oficio en vez del genérico del grupo |
| nutricion | Nutrición y dietética | Heart (grupo salud) | Apple | Ícono propio del oficio en vez del genérico del grupo |
| masajes | Masajes terapéuticos | Heart (grupo salud) | HandHeart | Ícono propio del oficio en vez del genérico del grupo |
| psicologia | Psicología | Heart (grupo salud) | Brain | Ícono propio del oficio en vez del genérico del grupo |
| psiquiatria | Psiquiatría | Heart (grupo salud) | BrainCog | Ícono propio del oficio en vez del genérico del grupo |
| fisioterapia | Fisioterapia | Heart (grupo salud) | Activity | Ícono propio del oficio en vez del genérico del grupo |
| odontologia | Odontología | Heart (grupo salud) | Smile | Ícono propio del oficio en vez del genérico del grupo |
| ortodoncia | Ortodoncia | Heart (grupo salud) | SmilePlus | Ícono propio del oficio en vez del genérico del grupo |
| pediatria | Pediatría | Heart (grupo salud) | Baby | Ícono propio del oficio en vez del genérico del grupo |
| optometria | Optometría | Heart (grupo salud) | Eye | Ícono propio del oficio en vez del genérico del grupo |
| optica_lentes | Óptica y lentes | Heart (grupo salud) | Glasses | Ícono propio del oficio en vez del genérico del grupo |
| enfermeria | Enfermería | Heart (grupo salud) | Syringe | Ícono propio del oficio en vez del genérico del grupo |
| medicina_domicilio | Medicina general | Heart (grupo salud) | Stethoscope | Ícono propio del oficio en vez del genérico del grupo |
| medico_especialista | Médico especialista | Heart (grupo salud) | BadgeCheck | Ícono propio del oficio en vez del genérico del grupo |
| cardiologia | Cardiología | Heart (grupo salud) | HeartPulse | Ícono propio del oficio en vez del genérico del grupo |
| laboratorio_clinico | Laboratorio clínico | Heart (grupo salud) | TestTube | Ícono propio del oficio en vez del genérico del grupo |
| ambulancias_privadas | Ambulancias privadas | Heart (grupo salud) | Ambulance | Ambulancia |
| terapia_lenguaje | Terapia del lenguaje | Heart (grupo salud) | MessageCircleMore | Ícono propio del oficio en vez del genérico del grupo |
| terapia_ocupacional | Terapia ocupacional | Heart (grupo salud) | Puzzle | Ícono propio del oficio en vez del genérico del grupo |
| podologia | Podología | Heart (grupo salud) | Bandage | Ícono propio del oficio en vez del genérico del grupo |
| acupuntura | Acupuntura y medicina alternativa | Heart (grupo salud) | Leaf | Ícono propio del oficio en vez del genérico del grupo |
| cuidado_adultos | Cuidado de adultos mayores | HeartHandshake (grupo cuidado) | HeartHandshake | Sin cambio (ya era el adecuado) |
| cuidado_discapacidad | Cuidado de personas con discapacidad | HeartHandshake (grupo cuidado) | Accessibility | Ícono propio del oficio en vez del genérico del grupo |
| cuidado_infantil | Cuidado infantil y niñera | HeartHandshake (grupo cuidado) | ToyBrick | Ícono propio del oficio en vez del genérico del grupo |
| veterinaria | Veterinaria | PawPrint (grupo mascotas) | PawPrint | Sin cambio (ya era el adecuado) |
| peluqueria_canina | Peluquería canina y grooming | PawPrint (grupo mascotas) | Bath | Ícono propio del oficio en vez del genérico del grupo |
| cuido_mascotas | Cuido y paseo de mascotas | PawPrint (grupo mascotas) | Dog | Ícono propio del oficio en vez del genérico del grupo |
| belleza | Belleza | Scissors (grupo belleza) | Scissors | Sin cambio (ya era el adecuado) |
| peluqueria | Peluquería y barbería | Scissors (grupo belleza) | Scissors | Sin cambio (ya era el adecuado) |
| maquillaje | Maquillaje | Scissors (grupo belleza) | Paintbrush | Ícono propio del oficio en vez del genérico del grupo |
| unhas | Uñas y manicure | Scissors (grupo belleza) | Hand | Ícono propio del oficio en vez del genérico del grupo |
| pestanas | Pestañas | Scissors (grupo belleza) | Eye | Ícono propio del oficio en vez del genérico del grupo |
| depilacion | Depilación | Scissors (grupo belleza) | Feather | Ícono propio del oficio en vez del genérico del grupo |
| estetica_facial | Estética facial | Scissors (grupo belleza) | ScanFace | Ícono propio del oficio en vez del genérico del grupo |
| spa | Spa | Scissors (grupo belleza) | Flower2 | Ícono propio del oficio en vez del genérico del grupo |
| bronceado | Bronceado | Scissors (grupo belleza) | Sun | Ícono propio del oficio en vez del genérico del grupo |
| costura_y_arreglos_de_ropa | Costura y arreglos de ropa | Shirt (grupo moda_y_cuidado_personal) | Spool | Ícono propio del oficio en vez del genérico del grupo |
| lavanderia | Lavandería | Sparkles (grupo limpieza) | Shirt | Ícono propio del oficio en vez del genérico del grupo |
| zapateria | Zapatería | Shirt (grupo moda_y_cuidado_personal) | Footprints | Ícono propio del oficio en vez del genérico del grupo |
| relojeria | Relojería | Shirt (grupo moda_y_cuidado_personal) | Watch | Ícono propio del oficio en vez del genérico del grupo |
| joyeria | Joyería | Shirt (grupo moda_y_cuidado_personal) | Gem | Ícono propio del oficio en vez del genérico del grupo |
| tutorias | Tutorías académicas | BookOpen (grupo educacion) | GraduationCap | Birrete: enseñanza |
| idiomas | Clases de inglés | BookOpen (grupo educacion) | Languages | Ícono propio del oficio en vez del genérico del grupo |
| clases_frances | Clases de francés | BookOpen (grupo educacion) | Languages | Ícono propio del oficio en vez del genérico del grupo |
| clases_portugues | Clases de portugués | BookOpen (grupo educacion) | Languages | Ícono propio del oficio en vez del genérico del grupo |
| clases_mandarin | Clases de mandarín | BookOpen (grupo educacion) | Languages | Ícono propio del oficio en vez del genérico del grupo |
| clases_japones | Clases de japonés | BookOpen (grupo educacion) | Languages | Ícono propio del oficio en vez del genérico del grupo |
| musica | Clases de música | BookOpen (grupo educacion) | Music | Ícono propio del oficio en vez del genérico del grupo |
| matematicas | Matemáticas y ciencias | BookOpen (grupo educacion) | Sigma | Ícono propio del oficio en vez del genérico del grupo |
| preparacion_universitaria | Preparación universitaria | BookOpen (grupo educacion) | BookOpen | Sin cambio (ya era el adecuado) |
| clases_manejo | Clases de manejo | BookOpen (grupo educacion) | Car | Ícono propio del oficio en vez del genérico del grupo |
| clases_baile | Clases de baile | BookOpen (grupo educacion) | Music2 | Ícono propio del oficio en vez del genérico del grupo |
| clases_cocina | Clases de cocina y repostería | BookOpen (grupo educacion) | ChefHat | Ícono propio del oficio en vez del genérico del grupo |
| mudanzas | Mudanzas | Car (grupo automotriz) | Truck | Camión de mudanza |
| fletes | Fletes y carga | Car (grupo automotriz) | Container | Ícono propio del oficio en vez del genérico del grupo |
| mensajeria | Mensajería y delivery | Car (grupo automotriz) | Package | Ícono propio del oficio en vez del genérico del grupo |
| transporte_privado | Transporte privado | Car (grupo automotriz) | CarTaxiFront | Ícono propio del oficio en vez del genérico del grupo |
| alquiler_vehiculos | Alquiler de vehículos | Car (grupo automotriz) | Car | Sin cambio (ya era el adecuado) |
| transporte_mascotas | Transporte de mascotas | PawPrint (grupo mascotas) | Car | Ícono propio del oficio en vez del genérico del grupo |
| fotografia_eventos | Fotografía de eventos | CalendarDays (grupo eventos) | Camera | Ícono propio del oficio en vez del genérico del grupo |
| videografia | Videografía de eventos | CalendarDays (grupo eventos) | Video | Ícono propio del oficio en vez del genérico del grupo |
| organizacion_eventos | Organización de eventos | CalendarDays (grupo eventos) | CalendarDays | Sin cambio (ya era el adecuado) |
| dj_sonido | DJ y sonido | CalendarDays (grupo eventos) | Disc3 | Ícono propio del oficio en vez del genérico del grupo |
| chef | Chef privado y cocina | CalendarDays (grupo eventos) | ChefHat | Ícono propio del oficio en vez del genérico del grupo |
| catering | Catering y banquetes | CalendarDays (grupo eventos) | UtensilsCrossed | Ícono propio del oficio en vez del genérico del grupo |
| decoracion | Decoración de eventos | CalendarDays (grupo eventos) | Flower2 | Ícono propio del oficio en vez del genérico del grupo |
| alquiler_mobiliario | Alquiler de mobiliario | CalendarDays (grupo eventos) | Armchair | Ícono propio del oficio en vez del genérico del grupo |
| maestro_ceremonias | Maestro de ceremonias | CalendarDays (grupo eventos) | Mic | Ícono propio del oficio en vez del genérico del grupo |
| floristeria | Floristería | Store (grupo comercios) | Flower | Ícono propio del oficio en vez del genérico del grupo |
| animacion_infantil | Animación infantil | CalendarDays (grupo eventos) | PartyPopper | Ícono propio del oficio en vez del genérico del grupo |
| bartending | Bartending | CalendarDays (grupo eventos) | Martini | Ícono propio del oficio en vez del genérico del grupo |
| guardas_seguridad | Guardas de seguridad | Shield (grupo seguridad) | ShieldCheck | Ícono propio del oficio en vez del genérico del grupo |
| alarmas | Instalación de alarmas | Shield (grupo seguridad) | BellRing | Ícono propio del oficio en vez del genérico del grupo |
| monitoreo_alarmas | Monitoreo de alarmas | Shield (grupo seguridad) | Radar | Ícono propio del oficio en vez del genérico del grupo |
| cercas_electricas | Cercas eléctricas | Shield (grupo seguridad) | Fence | Ícono propio del oficio en vez del genérico del grupo |
| control_acceso | Control de acceso | Shield (grupo seguridad) | FingerprintPattern | Ícono propio del oficio en vez del genérico del grupo |
| investigacion_privada | Investigación privada | Shield (grupo seguridad) | ScanSearch | Ícono propio del oficio en vez del genérico del grupo |
| mecanica | Mecánica automotriz | Car (grupo automotriz) | Wrench | Llave inglesa: igual que Talleres |
| mecanica_bicicletas | Mecánica de bicicletas | Car (grupo automotriz) | Bike | Ícono propio del oficio en vez del genérico del grupo |
| hojalateria | Hojalatería y pintura de carros | Car (grupo automotriz) | PaintBucket | Balde de pintura de carrocería |
| electricidad_automotriz | Electricidad automotriz | Car (grupo automotriz) | BatteryCharging | Ícono propio del oficio en vez del genérico del grupo |
| tapiceria_automotriz | Tapicería automotriz | Car (grupo automotriz) | Armchair | Ícono propio del oficio en vez del genérico del grupo |
| detailing | Detailing de autos | Car (grupo automotriz) | CarFront | Ícono propio del oficio en vez del genérico del grupo |
| polarizado | Polarizado | Car (grupo automotriz) | Contrast | Ícono propio del oficio en vez del genérico del grupo |
| cambio_llantas | Cambio de llantas | Car (grupo automotriz) | CircleDot | Ícono propio del oficio en vez del genérico del grupo |
| grua | Servicio de grúa | Car (grupo automotriz) | TriangleAlert | Triángulo de emergencia en carretera |
| agencia_viajes | Agencia de viajes | Map (grupo turismo) | Plane | Ícono propio del oficio en vez del genérico del grupo |
| guia_turistico | Guía turístico | Map (grupo turismo) | Compass | Ícono propio del oficio en vez del genérico del grupo |
| operador_turistico | Operador turístico | Map (grupo turismo) | Map | Sin cambio (ya era el adecuado) |
| alquiler_vacacional | Alquiler vacacional | Map (grupo turismo) | TreePalm | Ícono propio del oficio en vez del genérico del grupo |
| restaurantes_comida | Restaurantes y comida | Store (grupo comercios) | Utensils | Ícono propio del oficio en vez del genérico del grupo |
| cafeterias | Cafeterías | Store (grupo comercios) | Coffee | Ícono propio del oficio en vez del genérico del grupo |
| panaderias | Pastelería y repostería | Store (grupo comercios) | Cake | Ícono propio del oficio en vez del genérico del grupo |
| panaderia | Panadería | Store (grupo comercios) | Croissant | Ícono propio del oficio en vez del genérico del grupo |
| farmacias | Farmacias | Store (grupo comercios) | Pill | Pastilla: igual que la sección |
| gasolineras | Gasolineras | Store (grupo comercios) | Fuel | Surtidor: igual que la sección |
| supermercados_minisuper | Supermercados y minisúper | Store (grupo comercios) | ShoppingCart | Ícono propio del oficio en vez del genérico del grupo |
| ferreterias | Ferreterías | Store (grupo comercios) | Hammer | Ícono propio del oficio en vez del genérico del grupo |
| papelerias_librerias | Papelerías y librerías | Store (grupo comercios) | NotebookPen | Ícono propio del oficio en vez del genérico del grupo |
| carnicerias_verdulerias | Carnicerías y verdulerías | Store (grupo comercios) | Beef | Ícono propio del oficio en vez del genérico del grupo |
| tiendas_mascotas | Tiendas de mascotas | Store (grupo comercios) | Bone | Ícono propio del oficio en vez del genérico del grupo |
| accesorios_para_bicicletas | Accesorios para bicicletas | Tag (grupo undefined) | Bike | Ícono propio del oficio en vez del genérico del grupo |
| airbnb | Airbnb | Tag (grupo undefined) | House | Ícono propio del oficio en vez del genérico del grupo |
| aire_acondicionado_automotriz | Aire acondicionado automotriz | Tag (grupo undefined) | Snowflake | Ícono propio del oficio en vez del genérico del grupo |
| alquiler_de_maquinaria_y_equipo | Alquiler de maquinaria y equipo | Tag (grupo undefined) | Forklift | Ícono propio del oficio en vez del genérico del grupo |
| animacion_de_eventos | Animacion de eventos | Tag (grupo undefined) | Drama | Ícono propio del oficio en vez del genérico del grupo |
| ascensores_y_escaleras_electricas | Ascensores y escaleras electricas | Tag (grupo undefined) | ArrowUpDown | Ícono propio del oficio en vez del genérico del grupo |
| asesoria_en_huertas | Asesoria en huertas | Tag (grupo undefined) | Carrot | Ícono propio del oficio en vez del genérico del grupo |
| audiologia | Audiologia | Tag (grupo undefined) | Ear | Ícono propio del oficio en vez del genérico del grupo |
| cabina | Cabina | Tag (grupo undefined) | Camera | Ícono propio del oficio en vez del genérico del grupo |
| cacao | Cacao | Tag (grupo undefined) | Cookie | Ícono propio del oficio en vez del genérico del grupo |
| cafe_gourmet | Cafe gourmet | Tag (grupo undefined) | Coffee | Ícono propio del oficio en vez del genérico del grupo |
| capacitacion_en_manipulacion_de_alimento | Capacitacion en manipulacion de alimento | Tag (grupo undefined) | Utensils | Ícono propio del oficio en vez del genérico del grupo |
| captacion_y_reuso_de_agua_de_lluvia | Captacion y reuso de agua de lluvia | Tag (grupo undefined) | CloudRain | Ícono propio del oficio en vez del genérico del grupo |
| casa_de_empenos | Casa de empenos | Tag (grupo undefined) | HandCoins | Ícono propio del oficio en vez del genérico del grupo |
| cesped_sintetico | Cesped sintetico | Tag (grupo undefined) | Leaf | Ícono propio del oficio en vez del genérico del grupo |
| cimarrona | Cimarrona | Tag (grupo undefined) | Drum | Ícono propio del oficio en vez del genérico del grupo |
| cirugia_bariatrica | Cirugia bariatrica | Tag (grupo undefined) | Weight | Ícono propio del oficio en vez del genérico del grupo |
| cirugia_general | Cirugia general | Tag (grupo undefined) | Cross | Ícono propio del oficio en vez del genérico del grupo |
| cirugia_plastica | Cirugia plastica | Tag (grupo undefined) | Cross | Ícono propio del oficio en vez del genérico del grupo |
| closets | Closets | Tag (grupo undefined) | DoorClosed | Ícono propio del oficio en vez del genérico del grupo |
| colchones_y_descanso | Colchones y descanso | Tag (grupo undefined) | BedDouble | Ícono propio del oficio en vez del genérico del grupo |
| comida_asiatica | Comida asiatica | Tag (grupo undefined) | CookingPot | Ícono propio del oficio en vez del genérico del grupo |
| comida_rapida | Comida rapida | Tag (grupo undefined) | Hamburger | Ícono propio del oficio en vez del genérico del grupo |
| construccion_de_gaviones | Construccion de gaviones | Tag (grupo undefined) | Boxes | Ícono propio del oficio en vez del genérico del grupo |
| consultoria_en_lactancia_materna | Consultoria en lactancia materna | Tag (grupo undefined) | Baby | Ícono propio del oficio en vez del genérico del grupo |
| cosmeticos | Cosmeticos | Tag (grupo undefined) | Brush | Ícono propio del oficio en vez del genérico del grupo |
| dermatologia | Dermatologia | Tag (grupo undefined) | Sun | Ícono propio del oficio en vez del genérico del grupo |
| drenajes_y_alcantarillados | Drenajes y alcantarillados | Tag (grupo undefined) | Droplet | Ícono propio del oficio en vez del genérico del grupo |
| elaboracion_de_curriculum | Elaboracion de curriculum | Tag (grupo undefined) | FileUser | Ícono propio del oficio en vez del genérico del grupo |
| electricidad_industrial | Electricidad industrial | Tag (grupo undefined) | Factory | Ícono propio del oficio en vez del genérico del grupo |
| energia_solar_instalaciones | Energia solar instalaciones | Tag (grupo undefined) | SolarPanel | Ícono propio del oficio en vez del genérico del grupo |
| entrenamiento_canino | Entrenamiento canino | Tag (grupo undefined) | Award | Ícono propio del oficio en vez del genérico del grupo |
| fertilizantes | Fertilizantes | Tag (grupo undefined) | FlaskConical | Ícono propio del oficio en vez del genérico del grupo |
| fotografia_y_video_con_drones | Fotografia y video con drones | Tag (grupo undefined) | Drone | Ícono propio del oficio en vez del genérico del grupo |
| gestion_de_proyectos | Gestion de proyectos | Tag (grupo undefined) | Kanban | Ícono propio del oficio en vez del genérico del grupo |
| gimnasio | Gimnasio | Tag (grupo undefined) | Dumbbell | Ícono propio del oficio en vez del genérico del grupo |
| ginecologia | Ginecologia | Tag (grupo undefined) | Venus | Ícono propio del oficio en vez del genérico del grupo |
| hostel | Hostel | Tag (grupo undefined) | BedSingle | Ícono propio del oficio en vez del genérico del grupo |
| hotel | Hotel | Tag (grupo undefined) | Hotel | Ícono propio del oficio en vez del genérico del grupo |
| huevos | Huevos | Tag (grupo undefined) | Egg | Ícono propio del oficio en vez del genérico del grupo |
| ingenieria_industrial | Ingenieria industrial | Tag (grupo undefined) | Factory | Ícono propio del oficio en vez del genérico del grupo |
| inspeccion_de_propiedades | Inspeccion de propiedades | Tag (grupo undefined) | ClipboardList | Ícono propio del oficio en vez del genérico del grupo |
| instalacion_de_adoquin_y_colocacion_de_a | Instalacion de adoquin y colocacion de a | Tag (grupo undefined) | Grid3x3 | Ícono propio del oficio en vez del genérico del grupo |
| instalacion_de_canoas | Instalacion de canoas | Tag (grupo undefined) | Droplet | Ícono propio del oficio en vez del genérico del grupo |
| instalacion_y_certificacion_de_red_de_gl | Instalacion y certificacion de red de gl | Tag (grupo undefined) | Flame | Ícono propio del oficio en vez del genérico del grupo |
| instalaciones_y_armado_de_muebles | Instalaciones y armado de muebles | Tag (grupo undefined) | Drill | Ícono propio del oficio en vez del genérico del grupo |
| invitaciones_digitales | Invitaciones digitales | Tag (grupo undefined) | Mail | Ícono propio del oficio en vez del genérico del grupo |
| limpieza_de_tanques_septicos | Limpieza de tanques septicos | Tag (grupo undefined) | Trash2 | Ícono propio del oficio en vez del genérico del grupo |
| mantenimiento_de_extintores | Mantenimiento de extintores | Tag (grupo undefined) | FireExtinguisher | Ícono propio del oficio en vez del genérico del grupo |
| maquinaria_agricola | Maquinaria agricola | Tag (grupo undefined) | Tractor | Ícono propio del oficio en vez del genérico del grupo |
| mariscos | Mariscos | Tag (grupo undefined) | Fish | Ícono propio del oficio en vez del genérico del grupo |
| mecanica_de_motos | Mecanica de motos | Tag (grupo undefined) | Gauge | Ícono propio del oficio en vez del genérico del grupo |
| medicina_estetetica | Medicina estetetica | Tag (grupo undefined) | Syringe | Ícono propio del oficio en vez del genérico del grupo |
| microcemento | Microcemento | Tag (grupo undefined) | Layers | Ícono propio del oficio en vez del genérico del grupo |
| miel | Miel | Tag (grupo undefined) | Hexagon | Ícono propio del oficio en vez del genérico del grupo |
| muebles | Muebles | Tag (grupo undefined) | Sofa | Sofá: aquí sí es mueble |
| muebles_de_oficina | Muebles de oficina | Tag (grupo undefined) | Armchair | Ícono propio del oficio en vez del genérico del grupo |
| muralismo | Muralismo | Tag (grupo undefined) | PaintbrushVertical | Ícono propio del oficio en vez del genérico del grupo |
| neumologia | Neumologia | Tag (grupo undefined) | Wind | Ícono propio del oficio en vez del genérico del grupo |
| neurologia | Neurologia | Tag (grupo undefined) | BrainCircuit | Ícono propio del oficio en vez del genérico del grupo |
| neuropsicologa | Neuropsicologa | Tag (grupo undefined) | Brain | Ícono propio del oficio en vez del genérico del grupo |
| nutricion_pediatrica | Nutricion pediatrica | Tag (grupo undefined) | Apple | Ícono propio del oficio en vez del genérico del grupo |
| oftalmologia | Oftalmologia | Tag (grupo undefined) | ScanEye | Ícono propio del oficio en vez del genérico del grupo |
| ortopedia | Ortopedia | Tag (grupo undefined) | Bone | Ícono propio del oficio en vez del genérico del grupo |
| osteopatia | Osteopatia | Tag (grupo undefined) | Hand | Ícono propio del oficio en vez del genérico del grupo |
| pavimentacion_asfaltica | Pavimentacion asfaltica | Tag (grupo undefined) | Route | Ícono propio del oficio en vez del genérico del grupo |
| pergolas | Pergolas | Tag (grupo undefined) | Tent | Ícono propio del oficio en vez del genérico del grupo |
| pizzeria | Pizzeria | Tag (grupo undefined) | Pizza | Ícono propio del oficio en vez del genérico del grupo |
| portones_electricos | Portones electricos | Tag (grupo undefined) | DoorClosed | Ícono propio del oficio en vez del genérico del grupo |
| preparacion_de_comidas | Preparacion de comidas | Tag (grupo undefined) | CookingPot | Ícono propio del oficio en vez del genérico del grupo |
| productos_agricolas | Productos agricolas | Tag (grupo undefined) | Wheat | Ícono propio del oficio en vez del genérico del grupo |
| productos_de_limpieza | Productos de limpieza | Tag (grupo undefined) | ShoppingBasket | Ícono propio del oficio en vez del genérico del grupo |
| pulido_de_concreto | Pulido de concreto | Tag (grupo undefined) | Grid2x2 | Ícono propio del oficio en vez del genérico del grupo |
| radios_de_comunicacion | Radios de comunicacion | Tag (grupo undefined) | Radio | Ícono propio del oficio en vez del genérico del grupo |
| recoleccion_de_chatarra | Recoleccion de chatarra | Tag (grupo undefined) | Recycle | Ícono propio del oficio en vez del genérico del grupo |
| refrigeracion | Refrigeracion | Tag (grupo undefined) | Snowflake | Ícono propio del oficio en vez del genérico del grupo |
| reparacion_de_televisores | Reparacion de televisores | Tag (grupo undefined) | Tv | Ícono propio del oficio en vez del genérico del grupo |
| restauracion_de_piezas_decorativas | Restauracion de piezas decorativas | Tag (grupo undefined) | Brush | Ícono propio del oficio en vez del genérico del grupo |
| rotulacion | Rotulacion | Tag (grupo undefined) | Signpost | Ícono propio del oficio en vez del genérico del grupo |
| semillas | Semillas | Tag (grupo undefined) | Sprout | Ícono propio del oficio en vez del genérico del grupo |
| servicio_de_rastreo_por_gps | Servicio de rastreo por gps | Tag (grupo undefined) | Navigation | Ícono propio del oficio en vez del genérico del grupo |
| sublimaciones | Sublimaciones | Tag (grupo undefined) | Stamp | Ícono propio del oficio en vez del genérico del grupo |
| suscripciones_y_licencias | Suscripciones y licencias | Tag (grupo undefined) | FileKey | Ícono propio del oficio en vez del genérico del grupo |
| tramitacion_de_pasaportes_y_visados | Tramitacion de pasaportes y visados | Tag (grupo undefined) | BookUser | Ícono propio del oficio en vez del genérico del grupo |
| transmisiones_automaticas | Transmisiones automaticas | Tag (grupo undefined) | Settings | Ícono propio del oficio en vez del genérico del grupo |
| urologia | Urologia | Tag (grupo undefined) | Droplet | Ícono propio del oficio en vez del genérico del grupo |
| velas | Velas | Tag (grupo undefined) | Flame | Ícono propio del oficio en vez del genérico del grupo |
| venta_repuestos_automotris | Venta repuestos automotris | Tag (grupo undefined) | Cog | Ícono propio del oficio en vez del genérico del grupo |
| viveros | Viveros | Tag (grupo undefined) | Flower2 | Ícono propio del oficio en vez del genérico del grupo |
| yoga | Yoga | Tag (grupo undefined) | PersonStanding | Ícono propio del oficio en vez del genérico del grupo |
| camas | Camas | Tag (grupo undefined) | Bed | Ícono propio del oficio en vez del genérico del grupo |
