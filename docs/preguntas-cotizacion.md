# Preguntas de cotización por servicio

Fuente: `src/lib/projects/guided-questions.ts` (2026-12-10). «Solicitar cotización» y «Publicar solicitud» hacen estas preguntas, una por pantalla, y mandan las respuestas al profesional (en el app o en el mensaje prellenado de WhatsApp).

Criterios:
- Lo que un profesional de Costa Rica necesita para dar precio y disponibilidad, tomando como referencia lo que preguntan Thumbtack, Angi y Houzz para cada oficio.
- 2 a 4 preguntas, 3 a 7 opciones cortas (40 caracteres como máximo), trato de usted. La zona no se pregunta porque ya se conoce.
- La primera pregunta es casi siempre «qué necesita» (en cuidado, niñera, clases, guardas y belleza es la persona, el horario, el alumno, el lugar o la ocasión): de ella sale el título de la solicitud («Plomería: una fuga o goteo»).
- Casi todos los conjuntos terminan con la fecha. Hay cuatro variantes: «¿Para cuándo lo necesita?» (hoy, esta semana, próximas 2 semanas, este mes, sin prisa, solo estoy cotizando), «¿Cuándo quiere empezar?» (clases, salud, servicios profesionales), «¿Cuándo es la fecha?» (eventos y viajes) y «¿Qué tan urgente es?» (cerrajería, grúa, mensajería). La única excepción es limpieza, que cierra con «¿Cada cuánto?».
- Ningún id existente de conjunto, pregunta u opción se borró ni se renombró, porque hay respuestas guardadas y pruebas que dependen de ellos. Solo se agregaron opciones y conjuntos.
- Desde el 2026-12-23 varias preguntas aceptan más de una opción (tabla `MULTI` en `src/lib/projects/guided-questions.ts`): lo que se necesita, sí; fechas, tamaños, presupuestos y lugares, no. Se guardan como ids separados por coma.
- Los 172 servicios que aceptan solicitudes (`acceptsRequests`) tienen un conjunto propio. `generic` queda solo para categorías nuevas o «otro». Los ids duplicados del catálogo (`fontaneria`, `tecnico_electricista`…) usan el conjunto de su id vivo (`canonicalServiceId`).

Servicios que cambiaron de conjunto porque el anterior no les servía. En sus solicitudes viejas el profesional ya no ve las respuestas que no existen en el conjunto nuevo. Sí ve la fecha y, cuando coincide, el lugar.
- `pisos`: de `building` a `flooring`.
- `soldadura` y `herreria`: de `building` a `metalwork`.
- `tapiceria`: de `carpentry` a `upholstery`.
- `lavado_alfombras` y `lavado_muebles`: de `cleaning` a `fabric_cleaning`.
- `reparacion_de_plantas_electricas`: de `electrical` a `generator`. Conserva `issue` (`install`, `other`), `place` y `when`.
- `ingenieria_electrica`: de `electrical` a `engineering`. Conserva `place` (`house`, `business`, `other`) y `when`.

## `plumbing`

Servicios: plomeria (Plomería), calentadores (Calentadores de agua), bombas_agua (Bombas de agua).

Por qué: Thumbtack/Angi piden tipo de problema y ubicación de la fuga; el plomero tico cotiza distinto una fuga, un destaqueo o un calentador. Se mantiene en 3 preguntas (lo exige la prueba e2e).

1. **¿Qué necesita?** (`issue`): Una fuga o goteo · Destaqueo de cañería o inodoro · Instalación de grifería o sanitario · Sin agua o poca presión · Calentador o ducha eléctrica · Tanque o bomba de agua · Otro
2. **¿En qué parte?** (`area`): Baño · Cocina · Pila o cuarto de pilas · Afuera o jardín · Tanque o bomba · Otro
3. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `electrical`

Servicios: electricidad (Electricidad), electromecanica (Electromecánica).

Por qué: El electricista necesita saber si es falla (visita urgente) o instalación (materiales), el tipo de inmueble y si lleva los materiales; se agregó cargador de carro eléctrico.

1. **¿Qué necesita?** (`issue`): Falla, corto o se va la luz · Instalación nueva o ampliar circuitos · Tomacorrientes o apagadores · Lámparas o iluminación · Breakers o tablero · Cargador de carro eléctrico · Otro
2. **¿Dónde necesita el trabajo?** (`place`): Casa · Apartamento · Oficina o local comercial · Otro
3. **¿Quién pone los materiales?** (`materials`): Tengo los materiales · Que el profesional los traiga · No sé, necesito que me asesoren
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `painting`

Servicios: pintura (Pintura).

Por qué: Interior/exterior y área (rangos en m²) son la base del precio por m² en CR; quién pone la pintura cambia el monto total.

1. **¿Qué hay que pintar?** (`scope`): Interior · Exterior · Interior y exterior · Otro (muebles, rejas, portones)
2. **¿De qué tamaño es?** (`size`): Un cuarto o una pared (hasta 40 m²) · Varios cuartos (40 a 150 m²) · Casa o local completo · Edificio o más de 300 m²
3. **¿Quién pone la pintura?** (`paint`): Yo la tengo · Que la incluya el profesional · No sé
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `carpentry`

Servicios: carpinteria (Carpintería), ebanisteria (Ebanistería).

Por qué: Tipo de mueble, material (madera, melamina, MDF) y si hay diseño/medidas: lo que pide Houzz para cotizar ebanistería.

1. **¿Qué necesita?** (`issue`): Mueble a medida · Cocina o clóset · Puertas · Deck, pérgola o cielo de madera · Reparación · Otro
2. **¿Qué material prefiere?** (`material`): Madera · Melamina · MDF o plywood · No sé
3. **¿Tiene diseño o medidas?** (`design`): Sí, tengo diseño y medidas · Tengo una foto de referencia · Necesito que me asesoren
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `upholstery`

Servicios: tapiceria (Tapicería de muebles), tapiceria_automotriz (Tapicería automotriz).

Por qué: Pieza, tipo de trabajo y quién pone la tela son lo que el tapicero necesita; sirve para muebles y carros.

1. **¿Qué hay que tapizar?** (`item`): Sillones o sofá · Sillas de comedor · Respaldar de cama · Asientos de carro · Lancha, moto u otro
2. **¿Qué trabajo es?** (`work`): Cambiar la tela o el cuero · Reparar (roto, espuma, resortes) · Hacer uno nuevo
3. **¿Quién pone la tela?** (`fabric`): Yo la tengo · Que el profesional la traiga · Necesito ver opciones
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `roof`

Servicios: techos (Techos y cubiertas), impermeabilizacion (Impermeabilización).

Por qué: Gotera vs. techo nuevo, material (zinc, teja, losa) y tamaño: lo mínimo para cotizar techos e impermeabilización.

1. **¿Qué necesita?** (`issue`): Una gotera · Cambiar el techo · Techo nuevo o ampliación · Canoas o bajantes · Impermeabilizar
2. **¿De qué es el techo?** (`material`): Láminas de zinc · Teja · Losa de concreto · No sé
3. **¿De qué tamaño?** (`size`): Una parte · Todo el techo · No sé
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `flooring`

Servicios: pisos (Pisos y revestimientos).

Por qué: Pisos: material y m² son la cotización; instalar vs. cambiar indica si hay que demoler.

1. **¿Qué necesita?** (`type`): Instalar piso nuevo · Cambiar el piso que tengo · Enchapar paredes (baño o cocina) · Pulir o reparar piso · Otro
2. **¿Qué material?** (`material`): Porcelanato · Cerámica · Vinílico o laminado · Madera · Piedra, terrazo o cemento pulido · No sé, necesito asesoría
3. **¿Cuántos metros cuadrados?** (`size`): Menos de 20 m² · 20 a 60 m² · 60 a 150 m² · Más de 150 m² · No sé
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `pests`

Servicios: fumigacion (Fumigación), control_plagas (Control de plagas exterior).

Por qué: Plaga, tipo de lugar y tamaño (m²) definen químicos y precio de fumigación.

1. **¿Qué plaga?** (`pest`): Cucarachas · Hormigas · Zancudos · Ratas o ratones · Comején · Murciélagos, abejas o avispas · Otra
2. **¿Dónde necesita el trabajo?** (`place`): Casa · Apartamento · Oficina o local comercial · Otro
3. **¿De qué tamaño es el lugar?** (`size`): Hasta 100 m² · 100 a 300 m² · Más de 300 m² o lote · No sé
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `locksmith`

Servicios: cerrajeria (Cerrajería).

Por qué: Cerrajería es urgente: qué necesita, dónde y qué tan urgente.

1. **¿Qué necesita?** (`issue`): Abrir una puerta · Cambiar llavín · Copia de llaves · Llaves de carro · Cerradura digital · Caja fuerte
2. **¿Dónde necesita el trabajo?** (`place`): Casa · Apartamento · Oficina o local comercial · Otro
3. **¿Qué tan urgente es?** (`when`): Ahora mismo · Hoy · Esta semana · Solo estoy cotizando

## `ac`

Servicios: aire_acondicionado (Aire acondicionado).

Por qué: Como Angi: tipo de trabajo, cantidad de equipos y tipo de equipo definen precio y repuestos.

1. **¿Qué necesita?** (`issue`): Instalación · Mantenimiento o limpieza · No enfría · Hace ruido o gotea · Cambiarlo de lugar
2. **¿Cuántos equipos?** (`units`): 1 · 2 o 3 · 4 o más
3. **¿Qué tipo de equipo?** (`type`): Minisplit · De ventana o portátil · Central · No sé
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `windows_doors`

Servicios: ventanas_puertas (Ventanas y puertas), vidrieria (Vidriería).

Por qué: Ventanas, puertas y vidrios: pieza, material (aluminio, templado, PVC) y cantidad.

1. **¿Qué necesita?** (`item`): Ventanas · Puertas · Cambiar un vidrio quebrado · Cancel o puerta de baño · Espejos · Otro
2. **¿Qué material?** (`material`): Aluminio y vidrio · Vidrio templado · PVC · Madera · No sé
3. **¿Cuántas piezas son?** (`quantity`): 1 · 2 o 3 · 4 o más
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `metalwork`

Servicios: soldadura (Soldadura), herreria (Herrería).

Por qué: Herrería/soldadura: pieza, nuevo vs. reparación (o motor de portón) y si incluye pintura anticorrosiva.

1. **¿Qué necesita?** (`item`): Portón · Verjas o rejas · Estructura o techo metálico · Escalera o baranda · Reparación o soldadura puntual · Otro
2. **¿Qué trabajo es?** (`work`): Hacerlo nuevo e instalarlo · Reparar lo que tengo · Poner motor a un portón
3. **¿Incluye pintura?** (`finish`): Sí, con pintura anticorrosiva · No, solo la estructura · No sé
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `building`

Servicios: gypsum (Gypsum y drywall), construccion (Construcción), maestro_obras (Maestro de obras), remodelacion (Remodelación).

Por qué: Tipo de obra, zona de la casa y si hay planos (CFIA) determinan alcance y visita.

1. **¿Qué tipo de obra?** (`type`): Obra nueva · Ampliación · Remodelación · Reparación
2. **¿Qué parte?** (`area`): Baño · Cocina · Casa completa · Cielos o paredes de gypsum · Tapia, cochera o exterior · Otro
3. **¿Tiene planos?** (`plans`): Sí, tengo planos · Necesito planos · No hacen falta
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `gas`

Servicios: servicio_gas (Servicio de gas).

Por qué: Gas LPG: recarga de cilindro, fuga o instalación son trabajos y urgencias distintas.

1. **¿Qué necesita?** (`issue`): Recarga o entrega de cilindro · Revisar una fuga u olor a gas · Instalar tubería o cocina de gas · Cambiar regulador o manguera · Otro
2. **¿Dónde necesita el trabajo?** (`place`): Casa · Apartamento · Oficina o local comercial · Otro
3. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `appliances`

Servicios: reparacion_electrodomesticos (Reparación de electrodomésticos).

Por qué: Aparato, falla y antigüedad (decide si vale la pena reparar y si hay repuestos).

1. **¿Qué aparato?** (`appliance`): Refrigeradora · Lavadora · Secadora · Cocina u horno · Microondas · Lavaplatos · Otro
2. **¿Qué le pasa?** (`issue`): No enciende · No enfría o no calienta · Hace ruido o bota agua · Instalación · Otro
3. **¿Qué antigüedad tiene?** (`age`): Menos de 3 años · 3 a 8 años · Más de 8 años · No sé
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `curtains`

Servicios: cortinas_y_persianas (Cortinas y persianas).

Por qué: Cortinas/persianas: tipo, número de ventanas y si hay que ir a medir.

1. **¿Qué necesita?** (`item`): Cortinas · Persianas · Cortinas blackout · Toldos · Reparar o reinstalar
2. **¿Cuántas ventanas?** (`windows`): 1 o 2 · 3 a 5 · 6 o más
3. **¿Tiene las medidas?** (`measure`): Sí, tengo las medidas · Tengo medidas aproximadas · Que el profesional venga a medir
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `generator`

Servicios: reparacion_de_plantas_electricas (Reparación de plantas eléctricas).

Por qué: Plantas eléctricas: el precio depende de instalación vs. mantenimiento y del tamaño de la planta (portátil, casa, comercial).

1. **¿Qué necesita?** (`issue`): Instalar una planta nueva · Mantenimiento preventivo · No arranca o se apaga · Transferencia automática · Otro
2. **¿Qué tamaño de planta?** (`size`): Portátil · Para una casa completa · Comercial o industrial · No sé
3. **¿Dónde necesita el trabajo?** (`place`): Casa · Apartamento · Oficina o local comercial · Otro
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `garden`

Servicios: jardineria (Jardinería), poda_arboles (Poda de árboles), paisajismo (Paisajismo).

Por qué: Tipo de trabajo (chapia, poda, corta de árbol), tamaño del área y frecuencia.

1. **¿Qué necesita?** (`issue`): Chapia o corta de zacate · Poda de árboles · Cortar o botar un árbol · Diseño o siembra · Mantenimiento · Otro
2. **¿De qué tamaño es el área?** (`size`): Pequeña (menos de 100 m²) · Mediana (100 a 500 m²) · Grande o lote
3. **¿Cada cuánto?** (`frequency`): Una vez · Cada semana · Cada quince días · Cada mes
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `pool`

Servicios: limpieza_piscinas (Limpieza de piscinas).

Por qué: Piscinas: problema (agua verde, equipo), tamaño y frecuencia del mantenimiento.

1. **¿Qué necesita?** (`issue`): Limpieza · Agua verde o turbia · Bomba, filtro o calentador · Reparación (fugas, azulejo) · Otro
2. **¿De qué tamaño?** (`size`): Jacuzzi · Pequeña (casa) · Grande (condominio u hotel)
3. **¿Cada cuánto?** (`frequency`): Una vez · Cada semana · Cada quince días · Cada mes
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `irrigation`

Servicios: riego_automatizado (Riego automatizado).

Por qué: Riego: instalar, automatizar o reparar y tamaño del área.

1. **¿Qué necesita?** (`issue`): Instalar riego nuevo · Automatizar el que tengo · Reparar fugas o aspersores · Mantenimiento
2. **¿De qué tamaño es el área?** (`size`): Pequeña (menos de 100 m²) · Mediana (100 a 500 m²) · Grande, finca o cultivo
3. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `engineering`

Servicios: ingenieria_civil (Ingeniería civil), ingenieria_electrica (Ingeniería eléctrica), ingenieria_mecanica (Ingeniería mecánica), arquitectura (Arquitectura), topografia (Topografía), automatizacion_industrial (Automatización industrial).

Por qué: Ingeniería/arquitectura/topografía: servicio (planos, permisos CFIA, inspección, levantamiento), tipo de proyecto y m².

1. **¿Qué necesita?** (`service`): Planos o diseño · Permisos (CFIA o municipalidad) · Inspección o dirección de obra · Levantamiento o plano catastrado · Estudio, cálculo o peritaje · Otro
2. **¿Para qué tipo de proyecto?** (`place`): Casa · Edificio o condominio · Local comercial u oficina · Industrial o bodega · Lote o finca · Otro
3. **¿De qué tamaño es?** (`size`): Menos de 100 m² · 100 a 300 m² · Más de 300 m² · No sé
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `fire_safety`

Servicios: sistemas_contra_incendio (Sistemas contra incendios).

Por qué: Sistemas contra incendio: extintores, detección, rociadores o revisión para permisos de Bomberos, según el tipo de inmueble.

1. **¿Qué necesita?** (`issue`): Extintores: compra o recarga · Detectores y alarma de incendio · Rociadores o red de hidrantes · Revisión para permisos de Bomberos · Otro
2. **¿Dónde lo necesita?** (`place`): Casa o condominio · Oficina o local comercial · Bodega o planta industrial · Otro
3. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `cleaning`

Servicios: limpieza (Limpieza del hogar), limpieza_oficinas (Limpieza de oficinas), desinfeccion (Desinfección y sanitización), limpieza_post_construccion (Limpieza post-construcción).

Por qué: Como Thumbtack: tipo de limpieza, lugar, tamaño (habitaciones u oficina) y frecuencia. La frecuencia cierra el conjunto en vez de «¿para cuándo?» (ya son 4 preguntas y no se puede quitar ninguna existente).

1. **¿Qué tipo de limpieza?** (`type`): General · Profunda · Después de construcción · Por mudanza · Desinfección
2. **¿Dónde necesita el trabajo?** (`place`): Casa · Apartamento · Oficina o local comercial · Otro
3. **¿De qué tamaño?** (`size`): 1 o 2 habitaciones · 3 habitaciones · 4 o más · Oficina o local pequeño · Oficina o local grande
4. **¿Cada cuánto?** (`frequency`): Una vez · Cada semana · Cada quince días · Cada mes

## `fabric_cleaning`

Servicios: lavado_alfombras (Lavado de alfombras y tapetes), lavado_muebles (Lavado de muebles).

Por qué: Lavado de muebles/alfombras se cobra por pieza: qué se lava y cuántas piezas.

1. **¿Qué hay que lavar?** (`item`): Sillones o sofá · Colchones · Alfombras o tapetes · Sillas · Interior de carro · Otro
2. **¿Cuánto es?** (`amount`): 1 o 2 piezas · 3 a 5 piezas · 6 o más piezas · Alfombra de pared a pared
3. **¿Dónde necesita el trabajo?** (`place`): Casa · Apartamento · Oficina o local comercial · Otro
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `fitness`

Servicios: entrenamiento_personal (Entrenamiento personal), entrenamiento_deportivo (Entrenamiento deportivo).

Por qué: Entrenador: objetivo, lugar y veces por semana.

1. **¿Cuál es su objetivo?** (`goal`): Bajar de peso · Ganar fuerza o masa muscular · Rendimiento en un deporte · Salud o rehabilitación · Otro
2. **¿Dónde prefiere entrenar?** (`mode`): En un gimnasio · A domicilio · Al aire libre · En línea
3. **¿Cuántas veces por semana?** (`frequency`): 1 · 2 o 3 · 4 o más
4. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `health`

Servicios: nutricion (Nutrición y dietética), fisioterapia (Fisioterapia), pediatria (Pediatría), optometria (Optometría), medicina_domicilio (Medicina general), medico_especialista (Médico especialista), cardiologia (Cardiología), laboratorio_clinico (Laboratorio clínico), terapia_lenguaje (Terapia del lenguaje), terapia_ocupacional (Terapia ocupacional), podologia (Podología), acupuntura (Acupuntura y medicina alternativa).

Por qué: Citas de salud: motivo, para quién (adulto, niño, adulto mayor) y modalidad. Sin opción de emergencia: eso no se cotiza.

1. **¿Qué necesita?** (`reason`): Primera consulta o valoración · Seguimiento o control · Tratamiento o terapia · Exámenes o pruebas · Otro
2. **¿Para quién es?** (`patient`): Una persona adulta · Un niño o niña · Un adolescente · Un adulto mayor
3. **¿Cómo prefiere la atención?** (`mode`): En el consultorio u oficina · A domicilio · En línea · Me da igual
4. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `wellness`

Servicios: masajes (Masajes terapéuticos), spa (Spa).

Por qué: Masajes/spa: tipo, cuántas personas y dónde.

1. **¿Qué busca?** (`issue`): Relajación · Terapéutico o descontracturante · Deportivo · Paquete de spa · Otro
2. **¿Para cuántas personas?** (`people`): 1 · 2 (pareja) · Grupo
3. **¿Dónde lo prefiere?** (`mode`): En el local · A domicilio · En un hotel o evento
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `therapy`

Servicios: psicologia (Psicología), psiquiatria (Psiquiatría).

Por qué: Psicología/psiquiatría: tipo de atención (individual, pareja, familia, niños) y modalidad.

1. **¿Qué tipo de atención busca?** (`reason`): Individual · De pareja · Familiar · Para un niño o adolescente · Valoración o informe
2. **¿Cómo prefiere la atención?** (`mode`): En el consultorio u oficina · A domicilio · En línea · Me da igual
3. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `dental`

Servicios: odontologia (Odontología), ortodoncia (Ortodoncia).

Por qué: Odontología: tratamiento (limpieza, dolor, frenillos, implantes) y paciente.

1. **¿Qué necesita?** (`reason`): Limpieza y revisión · Dolor, caries o calza · Extracción o muela del juicio · Frenillos u ortodoncia · Blanqueamiento o carillas · Implantes o prótesis · Otro
2. **¿Para quién es?** (`patient`): Una persona adulta · Un niño o niña · Un adulto mayor
3. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `care`

Servicios: enfermeria (Enfermería), cuidado_adultos (Cuidado de adultos mayores), cuidado_discapacidad (Cuidado de personas con discapacidad).

Por qué: Cuido y enfermería: a quién, horario (día, noche, interna) y frecuencia.

1. **¿A quién hay que cuidar?** (`patient`): Un adulto mayor · Una persona con discapacidad · Alguien en recuperación · Curaciones, inyecciones o sueros
2. **¿Qué horario?** (`schedule`): Algunas horas · Turno de día · Turno de noche · 24 horas o interna
3. **¿Cada cuánto?** (`frequency`): Una vez · Algunos días por semana · Todos los días
4. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `ambulance`

Servicios: ambulancias_privadas (Ambulancias privadas).

Por qué: Ambulancia privada: solo traslados programados o cobertura de eventos (emergencias van al 9-1-1) y movilidad del paciente.

1. **¿Qué necesita?** (`issue`): Traslado programado de paciente · Salida del hospital a la casa · Cobertura para un evento · Otro
2. **¿Cómo se moviliza el paciente?** (`mobility`): Camina · En silla de ruedas · En camilla · No aplica
3. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Este mes · Solo estoy cotizando

## `beauty`

Servicios: peluqueria (Peluquería y barbería), maquillaje (Maquillaje), unhas (Uñas y manicure), pestanas (Pestañas), depilacion (Depilación), estetica_facial (Estética facial), bronceado (Bronceado).

Por qué: Belleza: ocasión (día a día, evento, boda), cuántas personas y salón o domicilio; el servicio ya lo dice la categoría.

1. **¿Para qué ocasión?** (`occasion`): Para el día a día · Evento o fiesta · Boda (novia o cortejo) · Sesión de fotos
2. **¿Para cuántas personas?** (`people`): 1 · 2 o 3 · 4 o más
3. **¿Dónde lo prefiere?** (`mode`): En el salón · A domicilio · Me da igual
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `tailoring`

Servicios: costura_y_arreglos_de_ropa (Costura y arreglos de ropa).

Por qué: Costura: tipo de arreglo y cantidad de prendas.

1. **¿Qué necesita?** (`issue`): Ruedo o ajuste de talla · Cambiar cierre o reparar · Confección a medida · Vestido de fiesta o traje · Uniformes · Otro
2. **¿Cuántas prendas?** (`quantity`): 1 · 2 a 5 · 6 o más
3. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `item_repair`

Servicios: zapateria (Zapatería), relojeria (Relojería), joyeria (Joyería).

Por qué: Zapatería, relojería y joyería: reparación, cambio de pieza o a medida, y cantidad.

1. **¿Qué necesita?** (`issue`): Reparación · Cambio de pieza (batería, suela…) · Ajuste de tamaño o medida · Hacer una pieza a medida · Limpieza o mantenimiento · Otro
2. **¿Cuántas piezas son?** (`quantity`): 1 · 2 o 3 · 4 o más
3. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `moving`

Servicios: mudanzas (Mudanzas), fletes (Fletes y carga).

Por qué: Como Thumbtack/Angi: qué se mueve, qué ayuda y distancia (cantón, provincia, fuera del país).

1. **¿Qué hay que mover?** (`size`): Pocas cosas · Un apartamento · Una casa · Oficina o local · Carga o mercadería
2. **¿Qué ayuda necesita?** (`help`): Solo el transporte · Carga y descarga · También empacar
3. **¿A qué distancia?** (`distance`): Dentro del mismo cantón · Dentro de la provincia · A otra provincia · Fuera del país
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `courier`

Servicios: mensajeria (Mensajería y delivery).

Por qué: Mensajería: qué se envía, cada cuánto y urgencia.

1. **¿Qué hay que enviar?** (`item`): Documentos · Paquete pequeño · Paquete grande · Compras o diligencias
2. **¿Cada cuánto?** (`frequency`): Una vez · Varias veces por semana · Todos los días (empresa)
3. **¿Qué tan urgente es?** (`when`): Ahora mismo · Hoy · Esta semana · Para una fecha programada

## `transport`

Servicios: transporte_privado (Transporte privado).

Por qué: Transporte privado: tipo de viaje (aeropuerto, playa, por horas) y pasajeros (define el vehículo).

1. **¿Qué viaje necesita?** (`trip`): Al aeropuerto o desde él · Dentro de la ciudad · A otra provincia o a la playa · Por horas o por el día · Para un evento o grupo
2. **¿Cuántos pasajeros?** (`passengers`): 1 a 4 · 5 a 8 · 9 a 15 · 16 o más
3. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `mechanic`

Servicios: mecanica (Mecánica automotriz), hojalateria (Hojalatería y pintura de carros), electricidad_automotriz (Electricidad automotriz).

Por qué: Problema, tipo de vehículo y si puede llevarlo al taller o necesita grúa: lo que pide cualquier taller para dar precio.

1. **¿Qué necesita?** (`issue`): Mantenimiento o cambio de aceite · No arranca · Ruido, falla o luz en el tablero · Frenos o suspensión · Eléctrico, batería o aire · Golpe o pintura · Otro
2. **¿Qué tipo de vehículo?** (`vehicle`): Carro (sedán o hatchback) · SUV o pickup · Microbús o buseta · Camión · Moto · Otro
3. **¿Dónde lo revisan?** (`where`): Lo llevo al taller · A domicilio · No se mueve, necesita grúa · Lo que convenga
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `bike`

Servicios: mecanica_bicicletas (Mecánica de bicicletas).

Por qué: Bicicletas: servicio y tipo de bici (ruta, montaña, eléctrica).

1. **¿Qué necesita?** (`issue`): Mantenimiento general · Frenos o cambios · Llantas o neumáticos · Armar una bici · Otro
2. **¿Qué tipo de bicicleta?** (`type`): Ruta · Montaña · Urbana o de niño · Eléctrica o scooter
3. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `car_care`

Servicios: detailing (Detailing de autos), polarizado (Polarizado).

Por qué: Detailing y polarizado: servicio, tamaño del vehículo y si es a domicilio.

1. **¿Qué necesita?** (`issue`): Lavado completo · Limpieza profunda de interior · Pulido y encerado · Tratamiento cerámico · Polarizado · Otro
2. **¿Qué tipo de vehículo?** (`vehicle`): Carro (sedán o hatchback) · SUV o pickup · Microbús o buseta · Camión · Moto · Otro
3. **¿Dónde lo prefiere?** (`where`): Lo llevo al local · A domicilio · Me da igual
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `tires`

Servicios: cambio_llantas (Cambio de llantas).

Por qué: Llantas: servicio, vehículo y si está varado.

1. **¿Qué necesita?** (`issue`): Llantas nuevas · Reparar un ponchazo · Alineado y balanceo · Cambiar llanta por repuesto
2. **¿Qué tipo de vehículo?** (`vehicle`): Carro (sedán o hatchback) · SUV o pickup · Microbús o buseta · Camión · Moto · Otro
3. **¿Dónde lo prefiere?** (`where`): Lo llevo al taller · A domicilio · Estoy varado en carretera
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `tow`

Servicios: grua (Servicio de grúa).

Por qué: Grúa: qué pasó, tipo de vehículo (define la grúa) y urgencia.

1. **¿Qué pasó?** (`issue`): No arranca o se varó · Choque · Traslado programado · Está atascado o volcado
2. **¿Qué tipo de vehículo?** (`vehicle`): Carro (sedán o hatchback) · SUV o pickup · Microbús o buseta · Camión · Moto · Otro
3. **¿Qué tan urgente es?** (`when`): Ahora mismo · Hoy · Esta semana · Para una fecha programada

## `tech`

Servicios: tecnologia (TI), reparacion_computadoras (Reparación de computadoras), redes_internet (Redes e internet), soporte_tecnico (Soporte técnico), reparacion_celulares (Reparación de celulares), reparacion_impresoras (Reparación de impresoras).

Por qué: Equipo, falla y modalidad (domicilio, llevarlo, en línea).

1. **¿Qué equipo?** (`device`): Laptop · Computadora de escritorio · Celular o tableta · Impresora · Internet o red · Otro
2. **¿Qué le pasa?** (`issue`): Está lento · No enciende · Pantalla quebrada o falla · Virus o programas · Recuperar datos · Instalar o configurar · Otro
3. **¿Cómo prefiere la atención?** (`mode`): A domicilio · Llevo el equipo · En línea
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `security_systems`

Servicios: domotica (Domótica y smart home), camaras_seguridad (Cámaras de seguridad), alarmas (Instalación de alarmas), monitoreo_alarmas (Monitoreo de alarmas), cercas_electricas (Cercas eléctricas), cctv (Circuito cerrado CCTV), control_acceso (Control de acceso).

Por qué: Cámaras, alarmas, cercas eléctricas y domótica: sistema, nuevo vs. ampliar/reparar y tipo de inmueble.

1. **¿Qué sistema necesita?** (`system`): Cámaras de seguridad · Alarma · Cerca eléctrica · Control de acceso o portón · Casa inteligente (domótica) · Monitoreo 24/7 · Otro
2. **¿Qué hay que hacer?** (`work`): Instalar un sistema nuevo · Ampliar el que tengo · Reparar o revisar · Solo el servicio mensual
3. **¿Dónde necesita el trabajo?** (`place`): Casa · Apartamento · Oficina o local comercial · Otro
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `software`

Servicios: desarrollo_web (Desarrollo web), diseno_apps (Desarrollo de apps móviles).

Por qué: Desarrollo web/apps: tipo de proyecto, etapa y presupuesto en colones.

1. **¿Qué necesita?** (`issue`): Página web informativa · Tienda en línea · App para celular · Sistema a la medida · Mejorar algo que ya tengo · Otro
2. **¿En qué etapa está?** (`stage`): Solo tengo la idea · Tengo diseño o ejemplos · Ya existe y hay que mejorarlo
3. **¿Qué presupuesto tiene?** (`budget`): Menos de ₡300 000 · ₡300 000 a ₡1 000 000 · ₡1 000 000 a ₡3 000 000 · Más de ₡3 000 000 · No sé, necesito asesoría
4. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `it_services`

Servicios: ciberseguridad (Ciberseguridad), consultoria_ti (Consultoría TI).

Por qué: TI para empresas: necesidad y cantidad de usuarios (define el precio mensual).

1. **¿Qué necesita?** (`issue`): Revisión de seguridad · Respaldos y recuperación · Correo, nube o Microsoft/Google · Servidores o red de la empresa · Soporte mensual a la empresa · Otro
2. **¿Cuántas personas usan los equipos?** (`users`): 1 a 5 · 6 a 25 · 26 o más
3. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `print3d`

Servicios: impresion_3d (Impresión 3D).

Por qué: Impresión 3D: qué pieza, si hay archivo o hay que diseñarlo, y cantidad.

1. **¿Qué necesita imprimir?** (`issue`): Pieza o repuesto · Prototipo · Maqueta · Figura o regalo · Otro
2. **¿Tiene el archivo 3D?** (`file`): Sí, tengo el archivo · Necesito que lo diseñen · Tengo la pieza para copiarla
3. **¿Cuántas piezas son?** (`quantity`): 1 · 2 o 3 · 4 o más
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `guards`

Servicios: guardas_seguridad (Guardas de seguridad).

Por qué: Guardas: qué se cuida, horario y cantidad de oficiales.

1. **¿Qué hay que cuidar?** (`place`): Residencial o condominio · Comercio u oficina · Un evento · Obra en construcción · Otro
2. **¿Qué horario?** (`schedule`): Solo de noche · Solo de día · 24 horas · Solo el día del evento
3. **¿Cuántos oficiales?** (`guards`): 1 · 2 o 3 · 4 o más · Necesito asesoría
4. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `business_services`

Servicios: investigacion_privada (Investigación privada), consultoria (Consultoría empresarial), recursos_humanos (Recursos humanos), gestoria_tramites (Gestoría de trámites), consultoria_ambiental (Consultoría ambiental).

Por qué: Consultoría, RR. HH., trámites, ambiental, investigación: tipo de servicio, cliente y modalidad.

1. **¿Qué tipo de servicio?** (`type`): Una consulta o diagnóstico · Un proyecto puntual · Servicio mensual · Otro
2. **¿Para quién es el servicio?** (`client`): Para mí (persona física) · Para mi negocio o pyme · Para una empresa mediana o grande
3. **¿Cómo prefiere la atención?** (`mode`): En el consultorio u oficina · A domicilio · En línea · Me da igual
4. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `childcare`

Servicios: cuidado_infantil (Cuidado infantil y niñera).

Por qué: Niñera: horario, cantidad de niños y edades.

1. **¿Qué horario necesita?** (`schedule`): Algunas horas · Medio tiempo · Tiempo completo · Noches o fines de semana
2. **¿Cuántos niños?** (`kids`): 1 · 2 · 3 o más
3. **¿Qué edades?** (`age`): Bebé (menos de 1 año) · 1 a 5 años · 6 a 12 años · Varias edades
4. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `accounting`

Servicios: contabilidad (Contabilidad y finanzas), auditoria (Auditoría), asesoria_financiera (Asesoría financiera), asesoria_tributaria (Asesoría tributaria).

Por qué: Contabilidad: necesidad (mensual, renta/IVA, Hacienda) y tipo de cliente.

1. **¿Qué necesita?** (`issue`): Contabilidad mensual · Declaraciones (renta o IVA) · Inscribirme en Hacienda · Auditoría o estados financieros · Asesoría puntual · Otro
2. **¿Para quién es el servicio?** (`client`): Para mí (persona física) · Para mi negocio o pyme · Para una empresa mediana o grande
3. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `legal`

Servicios: legal (Abogados y servicios legales), notaria (Notaría).

Por qué: Abogados/notaría: rama y si es consulta, trámite o proceso.

1. **¿Qué tema es?** (`issue`): Familia, divorcio o pensión · Laboral · Propiedades o traspasos · Sociedades o contratos · Penal o tránsito · Migración o residencia · Otro
2. **¿Qué necesita?** (`type`): Una consulta · Un trámite o documento · Llevar un proceso o juicio
3. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `insurance`

Servicios: corredor_seguros (Corredor de seguros).

Por qué: Seguros: tipo de seguro y tipo de cliente.

1. **¿Qué seguro busca?** (`issue`): Vehículo · Casa · Gastos médicos · Vida · Empresa o riesgos del trabajo · Otro
2. **¿Para quién es el servicio?** (`client`): Para mí (persona física) · Para mi negocio o pyme · Para una empresa mediana o grande
3. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `translation`

Servicios: traduccion (Traducción e interpretación).

Por qué: Traducción: oficial/simple/interpretación, idioma y extensión.

1. **¿Qué necesita?** (`issue`): Traducción oficial de documentos · Traducción simple · Interpretación en persona o en línea · Página web o app
2. **¿Qué idioma?** (`language`): Inglés · Francés · Portugués · Otro
3. **¿De qué tamaño es?** (`size`): 1 a 5 páginas · 6 a 30 páginas · Más de 30 páginas · Por horas (interpretación)
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `coaching`

Servicios: capacitacion_empresarial (Capacitación empresarial), coaching (Coaching).

Por qué: Coaching y capacitación: tipo y modalidad.

1. **¿Qué tipo de acompañamiento?** (`issue`): Vida personal · Carrera o trabajo · Negocio o liderazgo · Capacitación para un equipo · Otro
2. **¿Cómo prefiere la atención?** (`mode`): En el consultorio u oficina · A domicilio · En línea · Me da igual
3. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `real_estate`

Servicios: bienes_raices (Bienes raíces), avaluos (Avalúos).

Por qué: Bienes raíces/avalúos: operación y tipo de propiedad.

1. **¿Qué necesita?** (`issue`): Vender · Comprar · Poner en alquiler · Alquilar · Avalúo
2. **¿Qué tipo de propiedad?** (`property`): Casa · Apartamento · Lote o finca · Local u oficina · Otro
3. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `equipment_service`

Servicios: mantenimiento_equipo_medico (Mantenimiento de equipo médico).

Por qué: Equipo médico: preventivo, reparación o calibración y tipo de equipo.

1. **¿Qué necesita?** (`issue`): Mantenimiento preventivo · Reparación · Instalación o calibración · Contrato de mantenimiento
2. **¿Qué equipo?** (`equipment`): Equipo dental · Equipo de laboratorio · Rayos X o imágenes · Equipo de consultorio u hospital · Otro
3. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `audio_install`

Servicios: venta_sistemas_de_sonido (Sistemas de audio).

Por qué: Sistemas de audio: dónde se instala y si incluye el equipo.

1. **¿Qué necesita?** (`issue`): Sonido o cine en casa · Sonido para local o restaurante · Iglesia, auditorio o salón · Sonido para carro · Reparar un equipo · Otro
2. **¿Qué incluye?** (`work`): Equipo e instalación · Solo instalación (tengo el equipo) · Asesoría para escoger
3. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `custom_order`

Servicios: floristeria (Floristería), panaderias (Pastelería y repostería).

Por qué: Pasteles y flores por encargo: ocasión, tamaño (personas) y entrega.

1. **¿Para qué ocasión?** (`occasion`): Cumpleaños · Boda o quince años · Aniversario o detalle · Empresa o evento · Condolencias · Otro
2. **¿De qué tamaño?** (`size`): Pequeño (hasta 10 personas) · Mediano (10 a 30 personas) · Grande (más de 30 personas) · Varias piezas o arreglos
3. **¿Cómo lo recibe?** (`delivery`): Lo recojo · Entrega a domicilio · Entrega en el lugar del evento
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `design`

Servicios: diseno_grafico (Diseño gráfico), diseno (Diseño y arte), publicidad (Publicidad).

Por qué: Diseño: entregable, estado de la marca y presupuesto en colones.

1. **¿Qué necesita?** (`issue`): Logo o marca · Diseños para redes sociales · Impresos, rótulos o empaques · Campaña o anuncios · Ilustración o arte · Otro
2. **¿Cómo está su marca?** (`stage`): Negocio nuevo, sin marca · Ya tengo logo y colores · Quiero renovarla
3. **¿Qué presupuesto tiene?** (`budget`): Menos de ₡300 000 · ₡300 000 a ₡1 000 000 · ₡1 000 000 a ₡3 000 000 · Más de ₡3 000 000 · No sé, necesito asesoría
4. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `photo_video`

Servicios: audio_video (Audio y video profesional), fotografia (Fotografía profesional), produccion_video (Producción de video), fotografia_eventos (Fotografía de eventos), videografia (Videografía de eventos).

Por qué: Foto/video: tipo de sesión, fotos o video, horas de cobertura y fecha.

1. **¿Qué necesita?** (`issue`): Boda · Evento o fiesta · Retratos o fotos familiares · Producto, negocio o propiedad · Video promocional o redes · Otro
2. **¿Qué quiere recibir?** (`deliverable`): Solo fotos · Solo video · Fotos y video
3. **¿Cuánto tiempo de cobertura?** (`duration`): 1 a 2 horas · Medio día · Día completo · No sé
4. **¿Cuándo es la fecha?** (`when`): Este mes · En 1 a 3 meses · En 3 a 6 meses · En más de 6 meses · Aún no tengo fecha

## `marketing`

Servicios: marketing_digital (Marketing digital), redaccion_contenido (Redacción de contenido).

Por qué: Mercadeo: servicio, proyecto puntual o mensual y presupuesto.

1. **¿Qué necesita?** (`issue`): Manejo de redes sociales · Anuncios en Facebook, Instagram o Google · Aparecer en Google (SEO) · Textos o contenido · Estrategia de mercadeo · Otro
2. **¿Qué tipo de contrato?** (`frequency`): Un proyecto puntual · Servicio mensual · No sé, necesito asesoría
3. **¿Qué presupuesto tiene?** (`budget`): Menos de ₡300 000 · ₡300 000 a ₡1 000 000 · ₡1 000 000 a ₡3 000 000 · Más de ₡3 000 000 · No sé, necesito asesoría
4. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `events`

Servicios: organizacion_eventos (Organización de eventos), dj_sonido (DJ y sonido), decoracion (Decoración de eventos), alquiler_mobiliario (Alquiler de mobiliario), maestro_ceremonias (Maestro de ceremonias), animacion_infantil (Animación infantil), bartending (Bartending).

Por qué: Eventos: tipo, invitados, lugar y fecha (se cotiza con meses de anticipación).

1. **¿Qué tipo de evento es?** (`event`): Boda · Cumpleaños · Quince años · Fiesta infantil · Evento de empresa · Otro
2. **¿Cuántas personas?** (`guests`): Hasta 30 · 31 a 80 · 81 a 150 · Más de 150 · Aún no sé
3. **¿Dónde será?** (`venue`): Salón o finca de eventos · En una casa · Al aire libre o playa · En una empresa u hotel · Aún no tengo lugar
4. **¿Cuándo es la fecha?** (`when`): Este mes · En 1 a 3 meses · En 3 a 6 meses · En más de 6 meses · Aún no tengo fecha

## `food_events`

Servicios: chef (Chef privado y cocina), catering (Catering y banquetes).

Por qué: Catering/chef: tipo de evento, personas, estilo de servicio y fecha.

1. **¿Qué tipo de evento es?** (`event`): Boda · Cumpleaños · Quince años · Fiesta infantil · Evento de empresa · Otro
2. **¿Cuántas personas?** (`guests`): Hasta 30 · 31 a 80 · 81 a 150 · Más de 150 · Aún no sé
3. **¿Qué tipo de servicio?** (`service`): Bocas o boquitas · Bufé · Plato fuerte servido · Chef en casa (cena privada) · Comidas de la semana
4. **¿Cuándo es la fecha?** (`when`): Este mes · En 1 a 3 meses · En 3 a 6 meses · En más de 6 meses · Aún no tengo fecha

## `tutoring`

Servicios: tutorias (Tutorías académicas), matematicas (Matemáticas y ciencias), preparacion_universitaria (Preparación universitaria).

Por qué: Tutorías: materia, nivel (escuela, colegio, U) y modalidad.

1. **¿Qué materia?** (`subject`): Matemáticas · Ciencias, física o química · Español o lectura · Inglés · Examen de admisión (UCR, TEC) · Otra
2. **¿Qué nivel?** (`level`): Escuela · Colegio · Universidad · Adulto
3. **¿Cómo prefiere las clases?** (`mode`): Presenciales en mi casa · Presenciales donde el profesor · En línea · Me da igual
4. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `language`

Servicios: idiomas (Clases de inglés), clases_frances (Clases de francés), clases_portugues (Clases de portugués), clases_mandarin (Clases de mandarín), clases_japones (Clases de japonés).

Por qué: Idiomas: objetivo, nivel actual y modalidad.

1. **¿Para qué lo necesita?** (`goal`): Conversación · Trabajo o entrevistas · Examen o certificación · Escuela, colegio o universidad · Viajes
2. **¿Qué nivel tiene?** (`level`): Desde cero · Básico · Intermedio · Avanzado
3. **¿Cómo prefiere las clases?** (`mode`): Presenciales en mi casa · Presenciales donde el profesor · En línea · Me da igual
4. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `lessons`

Servicios: musica (Clases de música), clases_baile (Clases de baile), clases_cocina (Clases de cocina y repostería).

Por qué: Música, baile y cocina: para quién, nivel y modalidad.

1. **¿Para quién son las clases?** (`student`): Un niño o niña · Un adolescente · Un adulto · Un grupo
2. **¿Qué nivel tiene?** (`level`): Desde cero · Sabe un poco · Avanzado
3. **¿Cómo prefiere las clases?** (`mode`): Presenciales en mi casa · Presenciales donde el profesor · En línea · Me da igual
4. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `driving`

Servicios: clases_manejo (Clases de manejo).

Por qué: Manejo: objetivo (aprender, practicar, vehículo para la prueba) y tipo de vehículo.

1. **¿Qué necesita?** (`goal`): Aprender desde cero · Practicar para la prueba · Vehículo para la prueba práctica · Perder el miedo a manejar
2. **¿En qué vehículo?** (`vehicle`): Carro de cambios · Carro automático · Moto
3. **¿Cuándo quiere empezar?** (`when`): Esta semana · Próximas 2 semanas · Este mes · Solo estoy cotizando

## `travel`

Servicios: agencia_viajes (Agencia de viajes), guia_turistico (Guía turístico), operador_turistico (Operador turístico).

Por qué: Viajes y tours: tipo de viaje, personas y fecha.

1. **¿Qué viaje busca?** (`trip`): Tour de un día · Paseo de varios días en Costa Rica · Viaje al exterior · Viaje de grupo o empresa
2. **¿Cuántas personas?** (`people`): 1 o 2 · 3 a 5 · 6 a 10 · 11 o más
3. **¿Cuándo es la fecha?** (`when`): Este mes · En 1 a 3 meses · En 3 a 6 meses · En más de 6 meses · Aún no tengo fecha

## `grooming`

Servicios: peluqueria_canina (Peluquería canina y grooming).

Por qué: Grooming: servicio, tamaño de la mascota y modalidad (local, domicilio, recogida).

1. **¿Qué servicio necesita?** (`issue`): Baño · Baño y corte · Uñas, oídos o glándulas · Baño medicado o antipulgas
2. **¿Qué mascota?** (`pet`): Perro pequeño (menos de 10 kg) · Perro mediano (10 a 25 kg) · Perro grande (más de 25 kg) · Gato · Varias mascotas · Otra
3. **¿Dónde lo prefiere?** (`mode`): Lo llevo al local · A domicilio o unidad móvil · Que lo recojan y lo traigan
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `pet_care`

Servicios: cuido_mascotas (Cuido y paseo de mascotas).

Por qué: Cuido de mascotas: servicio (paseos, hospedaje), mascota y frecuencia.

1. **¿Qué necesita?** (`issue`): Paseos · Visitas en mi casa · Hospedaje · Que se quede en mi casa · Adiestramiento
2. **¿Qué mascota?** (`pet`): Perro pequeño (menos de 10 kg) · Perro mediano (10 a 25 kg) · Perro grande (más de 25 kg) · Gato · Varias mascotas · Otra
3. **¿Cada cuánto?** (`frequency`): Una vez o un viaje · Algunos días por semana · Todos los días
4. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `pet_transport`

Servicios: transporte_mascotas (Transporte de mascotas).

Por qué: Transporte de mascotas: destino y tamaño de la mascota.

1. **¿Qué viaje necesita?** (`trip`): Al veterinario o grooming · Al aeropuerto (viaje o exportación) · Mudanza a otra provincia · Otro
2. **¿Qué mascota?** (`pet`): Perro pequeño (menos de 10 kg) · Perro mediano (10 a 25 kg) · Perro grande (más de 25 kg) · Gato · Varias mascotas · Otra
3. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

## `generic`

Servicios: (respaldo para servicios sin conjunto propio).

Por qué: Respaldo para servicios nuevos o «otro»: tipo de trabajo, lugar y fecha.

1. **¿Qué tipo de trabajo es?** (`type`): Reparación · Instalación o trabajo nuevo · Mantenimiento · Consulta o asesoría · Otro
2. **¿Dónde lo necesita?** (`place`): Casa · Apartamento · Oficina o local comercial · En línea · Otro
3. **¿Para cuándo lo necesita?** (`when`): Hoy · Esta semana · Próximas 2 semanas · Este mes · Sin prisa · Solo estoy cotizando

