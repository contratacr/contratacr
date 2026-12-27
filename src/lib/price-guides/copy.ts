import { getCategoryLabel } from "@/lib/data/categories";

type Pair = readonly [es: string, en: string];
/** Question of the H1 and what changes the price, per service. Every service in data.json needs an entry (the unit test checks it). */
export const GUIDE_COPY: Record<string, { question: Pair; factors: readonly Pair[] }> = {
  plomeria: {
    question: ["¿Cuánto cuesta un fontanero en Costa Rica?", "How much does a plumber cost in Costa Rica?"],
    factors: [
      ["Qué tan tapada está la tubería y si hace falta equipo especial.", "How badly the pipe is blocked and whether special equipment is needed."],
      ["El tamaño del tanque séptico y la distancia que recorre el camión.", "The size of the septic tank and how far the truck travels."],
      ["La hora: de noche, en feriados y en emergencias suele costar más.", "The time: nights, holidays and emergencies usually cost more."],
    ],
  },
  construccion: {
    question: ["¿Cuánto cuesta construir una casa en Costa Rica?", "How much does it cost to build a house in Costa Rica?"],
    factors: [
      ["Los acabados: pisos, ventanas, cocina y baños.", "The finishes: floors, windows, kitchen and bathrooms."],
      ["El terreno: pendiente, tipo de suelo y acceso para los materiales.", "The lot: slope, type of soil and access for materials."],
      ["La zona: en la costa los materiales y el transporte suelen costar más.", "The area: materials and transport usually cost more on the coast."],
      ["Lo que incluye la cotización: planos, permisos y conexiones suelen ir aparte.", "What the quote includes: plans, permits and utility connections are usually separate."],
    ],
  },
  pintura: {
    question: ["¿Cuánto cuesta pintar una casa en Costa Rica?", "How much does it cost to paint a house in Costa Rica?"],
    factors: [
      ["El tamaño de la casa y la altura de las paredes.", "The size of the house and the height of the walls."],
      ["El estado de las paredes: reparar y lijar toma más tiempo.", "The condition of the walls: repairs and sanding take more time."],
      ["Si el precio incluye la pintura y los materiales o solo la mano de obra.", "Whether the price includes paint and materials or labor only."],
    ],
  },
  aire_acondicionado: {
    question: ["¿Cuánto cuesta instalar o dar mantenimiento a un aire acondicionado en Costa Rica?", "How much does it cost to install or service an air conditioner in Costa Rica?"],
    factors: [
      ["La capacidad del equipo.", "The capacity of the unit."],
      ["La distancia entre la unidad de adentro y la de afuera: la tubería adicional se cobra aparte.", "The distance between the indoor and outdoor units: extra piping is charged separately."],
      ["La altura y el acceso al lugar de instalación.", "The height and the access to the installation spot."],
      ["Si hay que preparar la conexión eléctrica.", "Whether the electrical connection has to be prepared."],
    ],
  },
  fumigacion: {
    question: ["¿Cuánto cuesta fumigar una casa en Costa Rica?", "How much does it cost to fumigate a house in Costa Rica?"],
    factors: [
      ["El tamaño de la casa.", "The size of the house."],
      ["La plaga: comején, chinches o cucaracha alemana requieren otro tratamiento.", "The pest: termites, bed bugs or German cockroaches need a different treatment."],
      ["La cantidad de visitas y la garantía.", "The number of visits and the warranty."],
    ],
  },
  reparacion_electrodomesticos: {
    question: ["¿Cuánto cuesta la revisión de un electrodoméstico en Costa Rica?", "How much does an appliance check cost in Costa Rica?"],
    factors: [
      ["La distancia: algunos negocios cobran más fuera de su zona.", "The distance: some businesses charge more outside their area."],
      ["Si acepta la reparación: varios negocios descuentan la revisión del total.", "Whether you accept the repair: several businesses deduct the check from the total."],
      ["Los repuestos, que se cotizan después de la revisión.", "The spare parts, which are quoted after the check."],
    ],
  },
  jardineria: {
    question: ["¿Cuánto cuesta un jardinero en Costa Rica?", "How much does a gardener cost in Costa Rica?"],
    factors: [
      ["El tamaño del jardín y cada cuánto se le da mantenimiento.", "The size of the garden and how often it is maintained."],
      ["El tipo de zacate.", "The type of grass."],
      ["La cantidad y la distancia de entrega.", "The amount and the delivery distance."],
      ["La preparación del terreno y la instalación, que se cobran aparte.", "Preparing the ground and installing it, which are charged separately."],
    ],
  },
  limpieza: {
    question: ["¿Cuánto cuesta la limpieza de una casa en Costa Rica?", "How much does house cleaning cost in Costa Rica?"],
    factors: [
      ["Si contrata a una persona directamente o a un negocio, que incluye personal y seguros.", "Whether you hire a person directly or a business, which includes staff and insurance."],
      ["La zona y la cantidad de horas.", "The area and the number of hours."],
      ["El tipo de limpieza: una limpieza profunda cuesta más que una regular.", "The type of cleaning: a deep cleaning costs more than a regular one."],
      ["Quién pone los productos y el equipo.", "Who provides the products and equipment."],
    ],
  },
  camaras_seguridad: {
    question: ["¿Cuánto cuesta instalar cámaras de seguridad en Costa Rica?", "How much does it cost to install security cameras in Costa Rica?"],
    factors: [
      ["La cantidad de cámaras y los metros de cable.", "The number of cameras and the length of cable."],
      ["La altura y el tipo de pared.", "The height and the type of wall."],
      ["Si son inalámbricas o van conectadas a un grabador.", "Whether they are wireless or connected to a recorder."],
    ],
  },
  mudanzas: {
    question: ["¿Cuánto cuesta una mudanza en Costa Rica?", "How much does moving cost in Costa Rica?"],
    factors: [
      ["La distancia y el tamaño del camión.", "The distance and the size of the truck."],
      ["La cantidad de muebles y si hay que desarmarlos.", "The amount of furniture and whether it has to be taken apart."],
      ["Las gradas, el ascensor y el espacio para parquear.", "Stairs, elevator and parking space."],
      ["La cantidad de ayudantes.", "The number of helpers."],
    ],
  },
  lavado_vehiculos: {
    question: ["¿Cuánto cuesta lavar un carro o limpiar su tapicería en Costa Rica?", "How much does a car wash or upholstery cleaning cost in Costa Rica?"],
    factors: [
      ["El tamaño del carro.", "The size of the car."],
      ["Si limpian solo los asientos o también el techo, los paneles y el piso.", "Whether they clean only the seats or also the ceiling, panels and floor."],
      ["Las manchas y los olores difíciles.", "Difficult stains and smells."],
    ],
  },
  masajes: {
    question: ["¿Cuánto cuesta un masaje en Costa Rica?", "How much does a massage cost in Costa Rica?"],
    factors: [
      ["La duración de la sesión.", "The length of the session."],
      ["El tipo de masaje: el de tejido profundo suele costar más que el relajante.", "The type of massage: deep tissue usually costs more than relaxing."],
      ["Si es en el local o a domicilio.", "Whether it is at the spa or at your home."],
    ],
  },
  fisioterapia: {
    question: ["¿Cuánto cuesta una sesión de fisioterapia en Costa Rica?", "How much does a physical therapy session cost in Costa Rica?"],
    factors: [
      ["La primera cita, que incluye la valoración y suele costar más.", "The first appointment, which includes the assessment and usually costs more."],
      ["Si es en el consultorio o a domicilio.", "Whether it is at the clinic or at your home."],
      ["Los paquetes de varias sesiones, que bajan el precio de cada una.", "Packages of several sessions, which lower the price of each one."],
    ],
  },
  belleza: {
    question: ["¿Cuánto cuesta el esmaltado de uñas en gel en Costa Rica?", "How much does gel nail polish cost in Costa Rica?"],
    factors: [
      ["Si incluye el manicure completo o solo el esmaltado.", "Whether it includes the full manicure or only the polish."],
      ["El diseño y el largo de las uñas.", "The design and length of the nails."],
      ["Si hay que quitar un esmalte anterior.", "Whether an old polish has to be removed."],
    ],
  },
  fotografia: {
    question: ["¿Cuánto cuesta una sesión de fotos en Costa Rica?", "How much does a photo session cost in Costa Rica?"],
    factors: [
      ["La duración y la cantidad de fotos editadas que le entregan.", "The length and the number of edited photos you receive."],
      ["Si es en estudio o en exteriores.", "Whether it is in a studio or outdoors."],
      ["El traslado y la entrada al lugar.", "Travel and the entrance fee to the location."],
    ],
  },
  contabilidad: {
    question: ["¿Cuánto cuesta un contador en Costa Rica?", "How much does an accountant cost in Costa Rica?"],
    factors: [
      ["La cantidad de facturas y movimientos al mes.", "The number of invoices and transactions per month."],
      ["Si hay planilla.", "Whether there is a payroll."],
      ["Si incluye estados financieros o solo las declaraciones.", "Whether it includes financial statements or only the tax returns."],
    ],
  },
  notaria: {
    question: ["¿Cuánto cuesta constituir una sociedad en Costa Rica?", "How much does it cost to set up a company in Costa Rica?"],
    factors: [
      ["El tipo de sociedad y el capital.", "The type of company and its capital."],
      ["Si el precio incluye timbres, registro, publicación y libros.", "Whether the price includes stamps, registration, publication and books."],
      ["La asesoría adicional que necesite.", "Any additional advice you need."],
    ],
  },
  peluqueria_canina: {
    question: ["¿Cuánto cuesta el grooming de un perro en Costa Rica?", "How much does dog grooming cost in Costa Rica?"],
    factors: [
      ["El tamaño y el peso del perro.", "The size and weight of the dog."],
      ["El tipo de pelo y si tiene nudos.", "The type of coat and whether it is matted."],
      ["Si es solo baño o también corte.", "Whether it is only a bath or also a haircut."],
    ],
  },
  legal: {
    question: ["¿Cuánto cuesta un abogado en Costa Rica?", "How much does a lawyer cost in Costa Rica?"],
    factors: [
      ["El tipo de caso y su complejidad.", "The type of case and how complex it is."],
      ["El monto en discusión: algunos honorarios son un porcentaje.", "The amount in dispute: some fees are a percentage."],
      ["Los timbres y gastos, que se pagan aparte.", "Stamps and expenses, which are paid separately."],
    ],
  },
  psicologia: {
    question: ["¿Cuánto cuesta una consulta de psicología en Costa Rica?", "How much does a psychology session cost in Costa Rica?"],
    factors: [
      ["Si es una sesión individual, de pareja o de familia.", "Whether it is an individual, couple or family session."],
      ["La duración de la sesión.", "The length of the session."],
      ["La especialidad y la experiencia del profesional.", "The professional's specialty and experience."],
      ["Las evaluaciones y los informes, que se cobran aparte.", "Assessments and reports, which are charged separately."],
    ],
  },
  nutricion: {
    question: ["¿Cuánto cuesta un nutricionista en Costa Rica?", "How much does a nutritionist cost in Costa Rica?"],
    factors: [
      ["Si es la primera consulta o una de seguimiento.", "Whether it is a first visit or a follow-up."],
      ["Si es presencial o virtual.", "Whether it is in person or online."],
      ["Lo que incluye: plan de alimentación, mediciones y seguimiento.", "What it includes: meal plan, measurements and follow-up."],
    ],
  },
  maquillaje: {
    question: ["¿Cuánto cuesta el maquillaje para un evento en Costa Rica?", "How much does event makeup cost in Costa Rica?"],
    factors: [
      ["El tipo de evento: novia, quinceañera o graduación.", "The type of event: wedding, quinceañera or graduation."],
      ["Si incluye peinado, pestañas o prueba.", "Whether it includes hairstyle, lashes or a trial."],
      ["Si es en el salón o a domicilio.", "Whether it is at the salon or at your home."],
    ],
  },
  desarrollo_web: {
    question: ["¿Cuánto cuesta una página web en Costa Rica?", "How much does a website cost in Costa Rica?"],
    factors: [
      ["La cantidad de páginas y si lleva tienda o reservas.", "The number of pages and whether it has a store or bookings."],
      ["Si se usa una plantilla o un diseño propio.", "Whether it uses a template or a custom design."],
      ["El dominio, el alojamiento y el mantenimiento, que suelen ir aparte.", "The domain, hosting and maintenance, which are usually separate."],
    ],
  },
  peluqueria: {
    question: ["¿Cuánto cuesta un corte de cabello en Costa Rica?", "How much does a haircut cost in Costa Rica?"],
    factors: [
      ["El largo del cabello.", "The length of the hair."],
      ["Si incluye barba, cejas o lavado.", "Whether it includes beard, eyebrows or a wash."],
      ["La experiencia del barbero o estilista.", "The experience of the barber or stylist."],
    ],
  },
  cuido_mascotas: {
    question: ["¿Cuánto cuesta un hotel para perros en Costa Rica?", "How much does dog boarding cost in Costa Rica?"],
    factors: [
      ["El peso del perro.", "The weight of the dog."],
      ["La temporada: en vacaciones y fin de año suele costar más.", "The season: holidays and year end usually cost more."],
      ["El tipo de habitación y los servicios incluidos.", "The type of room and the services included."],
    ],
  },
  veterinaria: {
    question: ["¿Cuánto cuesta una consulta veterinaria en Costa Rica?", "How much does a vet visit cost in Costa Rica?"],
    factors: [
      ["Los exámenes y medicamentos, que se cobran aparte.", "Tests and medicines, which are charged separately."],
      ["Si es una emergencia o fuera de horario.", "Whether it is an emergency or after hours."],
      ["Si lo atiende un especialista.", "Whether a specialist sees your pet."],
    ],
  },
  traduccion: {
    question: ["¿Cuánto cuesta una traducción oficial en Costa Rica?", "How much does an official translation cost in Costa Rica?"],
    factors: [
      ["La cantidad de palabras o páginas.", "The number of words or pages."],
      ["Los idiomas y si el texto es técnico.", "The languages and whether the text is technical."],
      ["La urgencia.", "How urgent it is."],
    ],
  },
  reparacion_computadoras: {
    question: ["¿Cuánto cuesta reparar o formatear una computadora en Costa Rica?", "How much does it cost to repair or reinstall a computer in Costa Rica?"],
    factors: [
      ["Si hay que respaldar los archivos.", "Whether your files need a backup."],
      ["Los repuestos, que se cobran aparte.", "Parts, which are charged separately."],
      ["Si lo hacen en el taller o van a su casa.", "Whether it is done at the shop or at your home."],
    ],
  },
  electricidad: {
    question: ["¿Cuánto cuesta un electricista en Costa Rica?", "How much does an electrician cost in Costa Rica?"],
    factors: [
      ["Si es una revisión, un cambio sencillo o cableado nuevo.", "Whether it is a check, a simple replacement or new wiring."],
      ["El estado de la instalación y del tablero eléctrico.", "The condition of the wiring and the electrical panel."],
      ["Los materiales: varios negocios cobran aparte el tomacorriente, la lámpara o el breaker.", "The materials: several businesses charge separately for the outlet, light fixture or breaker."],
      ["Si aceptan descontar la visita cuando usted aprueba el trabajo.", "Whether the visit is deducted when you approve the work."],
    ],
  },
  cerrajeria: {
    question: ["¿Cuánto cuesta un cerrajero en Costa Rica?", "How much does a locksmith cost in Costa Rica?"],
    factors: [
      ["La hora: de noche y en la madrugada suele costar más.", "The time: nights and early mornings usually cost more."],
      ["Si la puerta solo se cerró de golpe o está con llave.", "Whether the door just slammed shut or is locked with a key."],
      ["El tipo de cerradura, que casi siempre se cobra aparte.", "The type of lock, which is almost always charged separately."],
      ["La distancia hasta su casa o su carro.", "The distance to your home or car."],
    ],
  },
  techos: {
    question: ["¿Cuánto cuesta reparar una gotera o limpiar las canoas en Costa Rica?", "How much does it cost to repair a roof leak or clean the gutters in Costa Rica?"],
    factors: [
      ["La altura de la casa y la inclinación del techo.", "The height of the house and the slope of the roof."],
      ["Los metros de canoa y qué tan tapadas están.", "The length of the gutters and how clogged they are."],
      ["Si además hay que reparar goteras, uniones o bajantes.", "Whether leaks, joints or downspouts also need repair."],
    ],
  },
  mecanica: {
    question: ["¿Cuánto cuesta el cambio de aceite y otros trabajos de mecánica en Costa Rica?", "How much do an oil change and other car repairs cost in Costa Rica?"],
    factors: [
      ["El tipo de aceite: el sintético cuesta más que el mineral.", "The type of oil: synthetic costs more than mineral."],
      ["La marca, el modelo y el tamaño del motor.", "The make, model and engine size."],
      ["Si el precio incluye el filtro, los repuestos y la mano de obra.", "Whether the price includes the filter, parts and labor."],
    ],
  },
  clases_manejo: {
    question: ["¿Cuánto cuesta un curso de manejo en Costa Rica?", "How much does a driving course cost in Costa Rica?"],
    factors: [
      ["La cantidad de horas de práctica.", "The number of practice hours."],
      ["La matrícula y el alquiler del carro para el examen, que pueden cobrarse aparte.", "Registration and the car for the test, which may be charged separately."],
      ["Si paga de contado o en cuotas.", "Whether you pay in full or in installments."],
    ],
  },
  odontologia: {
    question: ["¿Cuánto cuesta un dentista en Costa Rica?", "How much does a dentist cost in Costa Rica?"],
    factors: [
      ["El estado de los dientes y las encías, que se revisa antes de dar el precio final.", "The condition of the teeth and gums, checked before the final price is given."],
      ["El tamaño de la resina y la pieza que se trata.", "The size of the filling and the tooth being treated."],
      ["Las radiografías y la valoración, que pueden cobrarse aparte.", "X-rays and the first assessment, which may be charged separately."],
    ],
  },
  reparacion_celulares: {
    question: ["¿Cuánto cuesta cambiar la pantalla de un celular en Costa Rica?", "How much does a phone screen replacement cost in Costa Rica?"],
    factors: [
      ["El modelo del celular.", "The phone model."],
      ["La calidad del repuesto: original o compatible.", "The quality of the part: original or compatible."],
      ["La garantía y si hay otros daños.", "The warranty and whether there is other damage."],
    ],
  },
  grua: {
    question: ["¿Cuánto cuesta una grúa en Costa Rica?", "How much does a tow truck cost in Costa Rica?"],
    factors: [
      ["Los kilómetros del traslado.", "The distance of the tow."],
      ["El peso y el tamaño del vehículo.", "The weight and size of the vehicle."],
      ["La hora, el lugar y si el carro está trabado o volcado.", "The time, the place and whether the car is stuck or overturned."],
    ],
  },
  musica: {
    question: ["¿Cuánto cuestan las clases de música en Costa Rica?", "How much do music lessons cost in Costa Rica?"],
    factors: [
      ["Lo que dura cada clase y cuántas recibe al mes.", "The length of each lesson and how many you take per month."],
      ["Si son individuales o en grupo.", "Whether they are private or in a group."],
      ["El instrumento y la matrícula, si la cobran.", "The instrument and the registration fee, if there is one."],
    ],
  },
  entrenamiento_personal: {
    question: ["¿Cuánto cobra un entrenador personal en Costa Rica?", "How much does a personal trainer charge in Costa Rica?"],
    factors: [
      ["La cantidad de sesiones por semana.", "The number of sessions per week."],
      ["Si entrena en su casa, al aire libre o en un gimnasio.", "Whether you train at home, outdoors or at a gym."],
      ["La distancia que recorre el entrenador.", "How far the trainer travels."],
    ],
  },
  podologia: {
    question: ["¿Cuánto cuesta una consulta de podología en Costa Rica?", "How much does a podiatry visit cost in Costa Rica?"],
    factors: [
      ["Si afecta un lado de la uña o los dos.", "Whether it affects one side of the nail or both."],
      ["Si hace falta un procedimiento con anestesia.", "Whether a procedure with anesthesia is needed."],
      ["Las citas de control y las curaciones.", "Follow-up visits and dressings."],
    ],
  },
  estetica_facial: {
    question: ["¿Cuánto cuesta una limpieza facial en Costa Rica?", "How much does a facial cost in Costa Rica?"],
    factors: [
      ["Los pasos y los equipos que incluye.", "The steps and equipment it includes."],
      ["El tipo de piel.", "The type of skin."],
      ["Lo que dura la sesión.", "The length of the session."],
    ],
  },
  depilacion: {
    question: ["¿Cuánto cuesta la depilación en Costa Rica?", "How much does hair removal cost in Costa Rica?"],
    factors: [
      ["La zona del cuerpo.", "The area of the body."],
      ["El método: el láser se cobra distinto que la cera.", "The method: laser is priced differently from wax."],
      ["Si contrata varias zonas juntas.", "Whether you book several areas together."],
    ],
  },
  pestanas: {
    question: ["¿Cuánto cuestan las pestañas y el laminado de cejas en Costa Rica?", "How much do lashes and brow lamination cost in Costa Rica?"],
    factors: [
      ["La técnica y el volumen.", "The technique and the volume."],
      ["Si es una aplicación nueva o un retoque.", "Whether it is a new set or a refill."],
      ["Si incluye el tinte.", "Whether the tint is included."],
    ],
  },
  optometria: {
    question: ["¿Cuánto cuesta un examen de la vista en Costa Rica?", "How much does an eye exam cost in Costa Rica?"],
    factors: [
      ["Si es un examen general o uno especializado.", "Whether it is a general or a specialized exam."],
      ["Si es para lentes de contacto.", "Whether it is for contact lenses."],
      ["Si la óptica lo ofrece gratis: varias cadenas lo hacen. Pregunte si debe comprar los anteojos.", "Whether the store offers it for free: several chains do. Ask if you have to buy the glasses."],
    ],
  },
  avaluos: {
    question: ["¿Cuánto cuesta un avalúo en Costa Rica?", "How much does a property appraisal cost in Costa Rica?"],
    factors: [
      ["El tipo y el tamaño de la propiedad.", "The type and size of the property."],
      ["La ubicación.", "The location."],
      ["Para qué se necesita el informe y con qué urgencia.", "What the report is for and how soon you need it."],
    ],
  },
  tutorias: {
    question: ["¿Cuánto cuesta una tutoría en Costa Rica?", "How much does tutoring cost in Costa Rica?"],
    factors: [
      ["La materia y el nivel: escuela, colegio o universidad.", "The subject and the level: elementary, high school or university."],
      ["Si es individual o en grupo.", "Whether it is private or in a group."],
      ["Si es virtual, en un centro o a domicilio.", "Whether it is online, at a center or at your home."],
    ],
  },
  medico_especialista: {
    question: ["¿Cuánto cuesta una consulta con un médico especialista en Costa Rica?", "How much does a specialist doctor visit cost in Costa Rica?"],
    factors: [
      ["La especialidad y la experiencia del médico.", "The specialty and the doctor's experience."],
      ["Si incluye exámenes, como un ultrasonido o la revisión del fondo de ojo.", "Whether it includes exams, such as an ultrasound or a retina check."],
      ["Si es una primera consulta o un control.", "Whether it is a first visit or a follow-up."],
      ["En una colonoscopia, una gastroscopia o una vasectomía: si el monto incluye la sedación, la sala, las biopsias y el control. Las páginas no lo dicen; pregúntelo.", "For a colonoscopy, a gastroscopy or a vasectomy: whether the amount includes sedation, the room, biopsies and the follow-up. The pages do not say it; ask."],
    ],
  },
  psiquiatria: {
    question: ["¿Cuánto cuesta una consulta con un psiquiatra en Costa Rica?", "How much does a psychiatrist visit cost in Costa Rica?"],
    factors: [
      ["Si es la primera consulta o un control.", "Whether it is the first visit or a follow-up."],
      ["Lo que dura la cita.", "The length of the appointment."],
      ["Si es virtual o en el consultorio.", "Whether it is online or at the office."],
    ],
  },
  pediatria: {
    question: ["¿Cuánto cuesta una consulta con un pediatra en Costa Rica?", "How much does a pediatrician visit cost in Costa Rica?"],
    factors: [
      ["Si es un control de rutina o una consulta por enfermedad.", "Whether it is a routine checkup or a sick visit."],
      ["Las vacunas, que se cobran aparte.", "Vaccines, which are charged separately."],
      ["Si atiende en el consultorio, en un hospital o a domicilio.", "Whether the visit is at the office, at a hospital or at your home."],
    ],
  },
  medicina_domicilio: {
    question: ["¿Cuánto cuesta una consulta con un médico general en Costa Rica?", "How much does a general doctor visit cost in Costa Rica?"],
    factors: [
      ["Si es en el consultorio o a domicilio: la visita a la casa suele costar más.", "Whether it is at the office or at your home: home visits usually cost more."],
      ["El horario: noches, fines de semana y feriados.", "The time: nights, weekends and holidays."],
      ["Los procedimientos y los medicamentos, que se cobran aparte.", "Procedures and medicines, which are charged separately."],
    ],
  },
  ortodoncia: {
    question: ["¿Cuánto cuesta la ortodoncia en Costa Rica?", "How much does orthodontic treatment cost in Costa Rica?"],
    factors: [
      ["El tipo de frenillos o alineadores.", "The type of braces or aligners."],
      ["Lo que dura el tratamiento y si los controles mensuales están incluidos.", "The length of the treatment and whether the monthly visits are included."],
      ["Los estudios iniciales y los retenedores.", "The initial studies and the retainers."],
    ],
  },
  terapia_lenguaje: {
    question: ["¿Cuánto cuesta la terapia del lenguaje en Costa Rica?", "How much does speech therapy cost in Costa Rica?"],
    factors: [
      ["Si es una valoración o una sesión de terapia.", "Whether it is an assessment or a therapy session."],
      ["Lo que dura cada sesión y cuántas hacen falta.", "The length of each session and how many are needed."],
      ["Si es en el consultorio, a domicilio o virtual.", "Whether it is at the office, at your home or online."],
    ],
  },
  cuidado_infantil: {
    question: ["¿Cuánto cobra una niñera en Costa Rica?", "How much does a babysitter cost in Costa Rica?"],
    factors: [
      ["La zona y la distancia que tiene que viajar.", "The area and how far the person has to travel."],
      ["La cantidad y la edad de los niños.", "The number and the age of the children."],
      ["El horario: de noche y en fines de semana suele costar más.", "The schedule: nights and weekends usually cost more."],
      ["Si también cocina, limpia o ayuda con las tareas.", "Whether the person also cooks, cleans or helps with homework."],
    ],
  },
  unhas: {
    question: ["¿Cuánto cuestan el manicure y el pedicure en Costa Rica?", "How much do a manicure and a pedicure cost in Costa Rica?"],
    factors: [
      ["El tipo de esmaltado: regular, en gel o ninguno.", "The type of polish: regular, gel or none."],
      ["Si es una versión spa, con exfoliación y masaje.", "Whether it is a spa version, with a scrub and massage."],
      ["Los diseños y el retiro del esmaltado anterior.", "Designs and the removal of the old polish."],
    ],
  },
};

const pick = ([es, english]: Pair, locale: string) => ({ es, en: english })[locale] ?? es;
export function guideQuestion(service: string, locale: string): string {
  const copy = GUIDE_COPY[service];
  if (copy) return pick(copy.question, locale);
  const name = getCategoryLabel(service, locale).toLowerCase();
  return pick([`¿Cuánto cuesta el servicio de ${name} en Costa Rica?`, `How much does ${name} cost in Costa Rica?`], locale);
}
export function guideFactors(service: string, locale: string): string[] {
  return (GUIDE_COPY[service]?.factors ?? []).map((f) => pick(f, locale));
}
