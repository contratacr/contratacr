import {EN_EL_SITIO as OFICIOS,llano,NEGOCIO,SUYO,hayNegocio} from '@/lib/asistente/para-un-negocio';
import {objetivoDe} from '@/lib/asistente/objetivo';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import type {ToolResult} from '@/lib/asistente/types';

/**
 * A KIND OF BUSINESS IS NAMED AND IT IS NOT WHAT THEY LOOK FOR: a job in one, somebody to work in theirs, premises or equipment to open one,
 * one that is for sale, a table or a room in one, a reservation already made. Read by the parts of the sentence (para-un-negocio.ts has the
 * rest: the service for one). What ContrataCR does not have is said, with what is closest. Rules only, pure.
 */
type L='es'|'en';
export type Pide={tipo:'empleo';puesto:string;/** They bring their résumé: not one to write. */deja:boolean}|{tipo:'vacante'|'local'|'en_venta'|'abrir'|'mesa'|'mesa_o_mueble'|'cuarto'|'mi_reserva'}|{tipo:'equipo';/** The nearest category there is. */cerca:string|null}|{tipo:'como_reservar';hotel:boolean};
const plano=(t:string)=>llano(t).replace(/'/g,'').replace(/[^a-z0-9?,.]+/g,' ').replace(/ ?([?,.]) ?/g,' $1 ').replace(/\s+/g,' ').trim();
const NEG=`(?:${NEGOCIO}|(?<=\\b(?:un|una|el|la|a|an|the|del|al|mi|my|our|nuestro|any|algun|existing|small|new|pequeno) )(?:cafe|bar|salon|super|local|taller|kiosko))(?![a-z])`,UN=`(?:(?:un[oa]?s?|el|la|los|las|al?|del|an?|the|any|some|algun[oa]?s?|cualquier|${SUYO}) )?(?:(?:pequen[oa]|nuev[oa]|small|new|buen[oa]|good|existing|propi[oa]) )?`;
const r=(s:string)=>new RegExp(`\\b(?:${s})(?![a-z])`);
/** Who works on the payroll of a business, not a trade that is hired for one job. */
const PUESTO='barber[oa]s?|chefs?|cociner[oa]s?|farmaceutic[oa]s?|meser[oa]s?|saloner[oa]s?|cajer[oa]s?|recepcionistas?|entrenador(?:a|es|as)?|instructor(?:a|es|as)?|panader[oa]s?|reposter[oa]s?|estilistas?|manicuristas?|bartenders?|baristas?|mucamas?|camarer[oa]s?|dependient[ea]s?|vendedor(?:a|es|as)?|ayudantes?|asistentes?|auxiliar(?:es)?|miscelane[oa]s?|bodeguer[oa]s?|carnicer[oa]s?|secretari[oa]s?|gerentes?|cooks?|waiters?|waitress(?:es)?|cashiers?|receptionists?|trainers?|instructors?|bakers?|barbers?|hairdressers?|stylists?|dishwashers?|servers?|clerks?|helpers?|assistants?|managers?|massage therapists?';
const OFICIO=`(?:${PUESTO}|enfermer[oa]s?|masajistas?|mecanic[oa]s?|guardas?|conserjes?|mensajer[oa]s?|nurses?|housekeepers?|mechanics?|staff|gente|personal)`;
const BUSCO='busc\\w*|ocup\\w*|necesit\\w*|quier\\w*|quisiera|looking for|need|want|seeking',PLATA=/[₡$]\s?\d|\b\d+ ?(?:mil|colones|dolares|dollars)\b/;
const ALGUIEN=r('alguien|quien|someone|somebody|who can|me (?:ayude|haga)');

/** What they already did, told for a résumé. */
const YA_FUE=/\b(?:hice|hizo|trabaje|fui|estuve|worked|did|ponga|agregue)\b/;
/** The person wants to work there. */
const TRABAJAR=r(`(?:quier\\w*|quisiera|necesit\\w*|ocup\\w*|busc\\w*|gustaria|want|need|like|love|entrar) (?:a |to )?(?:trabajar|bretear|laborar|work) (?:de|como|en|in|at|as)`),EMPIEZA=/^(?:trabajar|bretear|work) (?:de|como|en|los|las|in|at|as|weekends)\b/;
const BRETE=r('(?:busc\\w*|ocup\\w*|necesit\\w*|quier\\w*|hay|consegui\\w*|algun|un) (?:una? )?(?:pega|brete|camello|chamba)'),JOB=r(`(?:looking for|need|want|find|get|any|search\\w*)(?: [a-z]+){0,4} (?:jobs?|work(?! (?:done|on|for|from)))|(?:part|full) ?time (?:work|job)|${OFICIO} jobs?`),POR_HACER=r('(?:do|doing|finish|fix|for|paint\\w*) (?:a |the |this |small )+(?:[a-z]+ )?jobs?');
const SOY=r(`(?:soy|somos|im|i am|trabajo como|trabajo de) (?:un |una |a |an )?(?:[a-z]+ )?${OFICIO}`),SE_OFRECE=new RegExp(`^(?:[a-z]+ )?${OFICIO} (?:con|with|de|sin)?(?: [a-z0-9]+){0,4} ?(?:buscando|busca|looking for|seeking) `);
const DEJAR_CV=r(`(?:dej|entreg|llev|mand|envi|drop|leave|send|submit)\\w*(?: off)?(?: [a-z]+){0,2} (?:curriculum|cv|resume)(?: [a-z]+){0,2} (?:en|a|para|at|to|for|in) ${UN}${NEG}`),PRACTICA=r(`(?:practicas?(?: profesional(?:es)?)?|pasantias?|internships?)(?: [a-z]+){0,2} (?:en|in|at|para|with) ${UN}${NEG}`);
const EN_UNO=r(`(?:en|in|at|para|for|de) ${UN}${NEG}`),CONTRATA=new RegExp(`${NEG}(?: [a-z]+){0,2} (?:que |who |q )?(?:(?:este|estan?|is|are) )?(?:contrat\\w+|hiring|ocupen? (?:gente|personal|${OFICIO})|necesiten? (?:gente|personal|${OFICIO})|(?:looking for|need|needs) (?:a |an |some )?(?:${OFICIO}))(?![a-z])`),PREGUNTA=/\?|\b(?:any|algun[oa]?s?|cual(?:es)?|que|which)\b/;
/** Somebody to work in theirs. */
const PARA_ATENDER=r(`(?:${BUSCO}|contrat\\w*|se (?:busca|ocupa|necesita|solicita)|hire|hiring) (?:a |to hire )?(?:un[oa]?s?|an?|some|\\d+)? ?(?:muchach[oa]s?|chic[oa]s?|senor[a]?|joven(?:es)?|personas?|gente|alguien|someone|somebody|person|people|girl|guy)(?: [a-z]+){0,2} (?:que|q|k|para|to|who)(?: (?:me|nos|can|will))? (?:atiend\\w*|atender|trabaj\\w*|work|attend|run|serve)(?: [a-z]+){0,2} ${UN}${NEG}`);
const CONTRATO=r(`(?:${BUSCO}|contrat\\w*|se (?:busca|ocupa|necesita|solicita)|hire|hiring) (?:a |to hire )?(?:un[oa]?s?|an?|some|\\d+)? ?(?:buen[oa] |good )?(?:${PUESTO})(?: [a-z]+){0,3} (?:para|pa|en|for|in|at) ${UN}${NEG}`),GERENTE=new RegExp(`^(?:${PUESTO})(?: [a-z]+)? (?:para|for) (?:${SUYO}) ${NEG}`);

/** «¿Se ocupa cocinero en alguna soda?», «necesitan cajeros en algún súper?»: any of them, so it is who asks for work. */
const EN_ALGUNO=new RegExp(`\\b(?:en|in|at|para|for) (?:algun[oa]?s?|any|cual(?:quier|es)?|que) ${NEG}`);
/** «Quiero entrar a una farmacia como dependiente». */
const ENTRAR=r(`(?:entrar|entro|ingresar|get in(?:to)?|start|join)(?: (?!de\\b|como\\b|as\\b)[a-z]+){0,4} (?:como|de|as) (?:un |una |a |an )?${OFICIO}`);
/** «Vacante de panadero», «hay puestos de misceláneo», «barista openings»: the board; to publish or fill one is the form. */
const VACANTES=r(`(?:vacantes?|puestos?|plazas?|openings?|vacanc(?:y|ies)|positions?) (?:de|para|for|as) (?:un |una |a |an )?${OFICIO}|${OFICIO} (?:openings?|vacanc(?:y|ies)|positions?)`),LA_TIENE=/\b(?:tengo|tenemos|i have|we have)(?: (?:un|una|a|an|otra|dos|two))? (?:vacantes?|puestos?|plazas?|openings?|vacanc(?:y|ies)|positions?)\b/,LA_OFRECE=r(`public\\w*|publi[qc]\\w*|anunci\\w*|pon(?:er|go|gan)|post(?:ing)?|crear|create|subir|llenar|fill|ofre\\w*|offer\\w*|teng[oa]|tenemos|tiene|abr\\w*|i have|we have|carta|curriculum|cv|resume|letter|${SUYO}`);

/** Premises: with what they are for, or with the rent. A trade that works on them is not this. */
const LOCAL='(?:local(?:es|cito)?(?: comercial(?:es)?)?|espacio|terreno|lote|edificio|bodega|cocina industrial|(?:commercial|retail|shop|store|office) space|space|storefronts?|land|lot|building|place to rent|(?:casa|house)(?: [a-z]+)?|place)';
const PONER='(?:poner|pongo|abrir|abro|montar|monte|hacer|instalar|iniciar|empezar|open(?:ing)?|start(?:ing)?|set up|put|build|run)',OBRA=/\b(?:pint\w*|remodel\w*|limpi\w*|fumig\w*|dise[n]\w*|constru\w*|repar\w*|arregl\w*|decor\w*|clean\w*|paint\w*|design\w*|renovat\w*|abogad\w*|contrato|lawyer|contract|segur\w*|insur\w*|rotul\w*|plano\w*)\b/;
const LOCAL_PARA=new RegExp(`\\b${LOCAL}(?: [a-z]+){0,4} (?:para|pa|to|for|donde)(?: (?:un|una|mi|my|a))? ?(?:${PONER} )?${UN}${NEG}`),CASA=/\b(?:casa|house|place|espacio|space|edificio|building)\b/,RENTA=/\b(?:alquil\w*|rent\w*|leas\w*|arrend\w*)\b/;
const LOCAL_EN_ALQUILER=/\b(?:alquil\w*|rent|renting|leas\w*|arrend\w*|compr\w*|venta de) (?:de )?(?:un |una |a |el |the )?(?:local(?:es|cito)?(?= (?:comercial|para|en|de|$))|local(?:es|cito)?$|local comercial|commercial space|storefront|retail space|cocina industrial)|\b(?:local(?:es)?(?: comercial(?:es)?)?|commercial space|retail space|storefronts?|cocina industrial) (?:en alquiler|para alquilar|en venta|for rent|for lease|to rent|for sale)\b/;
const EN_VENTA=new RegExp(`\\b(?:traspas\\w*|comprar|compro|se vende|venden?|vendo|vender|venta|buy(?:ing)?|purchase|acquire|sell(?:ing)?)(?: de)? ${UN}${NEG}(?! (?:chairs?|equipment|sign|supplies|gift|de ropa))|\\b${NEG}(?: business)? (?:en (?:venta|traspaso)|for sale|que (?:vendan|traspasen|esten vendiendo))\\b`),COMPRA_AHI=/\b(?:venden?|vende|compro|comprar)\b.*\b(?:en|in|at|de|para|for)\b/;
/** What a business is fitted with. */
const EQUIPO='(?:equipos?|maquinas?|maquinaria|hornos?|freidoras?|planchas?|sillas?|sillones|camillas?|vitrinas?|mostrador(?:es)?|estantes?|estanterias?|refrigerador(?:es|as)?|congelador(?:es)?|mesas?|mobiliario|muebles|utensilios|cajas? registradoras?|insumos|equipment|ovens?|chairs?|tables?|machines?|fridges?|freezers?|shel(?:f|ves)|counters?|display cases?|cash registers?|supplies)';
const PARA_EQUIPAR=new RegExp(`\\b${EQUIPO}\\b(?: [a-z]+){0,4} (?:para|pa|de|for)(?: ${PONER})? ${UN}(?:${NEG}|(?:barber[oa]s?|estilistas?)(?![a-z]))`),EQUIPO_EN=new RegExp(`\\b(?:${NEG}|barber|salon|bar|cafe) (?:equipment|chairs?|supplies|ovens?|furniture|machines?)\\b`);
const ARREGLO=/\b(?:repar\w*|arregl\w*|instal\w*|mantenimiento|limpi\w*|lav\w*|fabric\w*|haga|hacen?|hagan|tapi[zc]\w*|carpinter\w*|tecnico|fix\w*|repair\w*|clean\w*|upholster\w*|install\w*|servic\w*)\b/,DANADO=/\b(?:no (?:me )?(?:sirve|enfria|funciona|prende|calienta)|dan[oa]\w*|quebr\w*|broke\w*|not working|stopped|leak\w*)\b/;
const CERCA:[RegExp,string][]=[[/\b(?:alquil\w*|rent\w*)\b/,'Alquiler de maquinaria y equipo'],[/\b(?:refriger\w*|congelador\w*|fridges?|freezers?)\b/,'Refrigeración'],[/\b(?:camillas?|(?:dental|medic)\w*)\b/,'Venta de equipo médico y dental'],[/\b(?:sillas?|sillones|mesas?|mostrador\w*|estant\w*|vitrinas?|mobiliario|muebles|chairs?|tables?|counters?|shel\w+|furniture|display)\b/,'Muebles']];
/** To open one: advice, permits, what it takes. */
const ABRIR=new RegExp(`\\b(?:abrir|poner|montar|iniciar|emprender|empezar|open(?:ing)?|start(?:ing)?|set up) (?:un[oa]?|an?|my own|mi propi[oa]) (?:[a-z]+ )?${NEG}|\\b(?:abrir|montar|open|start) (?:mi|my) (?:[a-z]+ )?${NEG}(?!.*\\b(?:lunes|martes|miercoles|jueves|viernes|sabados?|domingos?|feriados?|temprano|a las|(?:mon|tues|wednes|thurs|fri|satur|sun)days?|late|early|at \\d+)\\b)`),GENERICO=/\b(?:abrir|poner|open|start|iniciar|emprender|montar|set up|starting|opening) (?:una?|an?|mi|my)(?: \w+)? (?:negocios?|negocito|emprendimiento|empresa|business|company|compania)\b/,CONSEJO=/\b(?:permisos?|requisitos?|tramites?|patente|que (?:ocupo|necesito|se necesita|se ocupa)|cuanto (?:cuesta|sale|ocupo|vale)|como hago|por donde|ayud\w*|asesor\w*|permits?|licen[sc]es?|requirements?|how much|what do i need|help)\b/;
const EN_EL_SITIO=/\b(?:contrata ?cr|aqui|aca|en (?:la|esta|el|este) (?:app|pagina|sitio|plataforma|web|directorio)|here|on (?:the|this) (?:app|site|page|platform)|registr\w*|anunci\w*|public\w*|list my)\b/;

const RESERVAR='(?:reserv(?:ar|o|e|eme|arme|as)|resrvar|reserbar|apart(?:ar|o|e|eme|arme)|separ(?:ar|e|eme)|book|reserve|agendar)';
const MIA=/\b(?:cancel\w*|anul\w*|(?:cambi|mov|muev|modific|pospon|reprogram|chang|modif|reschedul)\w*(?: [a-z]+){0,3}?) (?:(?:de|para|of|for) )?(?:mi|la|una|my|the|our|esa|nuestra)(?: [a-z]+)? ?(?:reserva(?:cion)?|reservation|booking)\b|\b(?:cancel\w*|anul\w*) (?:mi|la|una|my|the|our|nuestra) (?:mesa|table)\b|\b(?:cambi|mov|muev|chang|mov)\w* (?:(?:la|el|the|my|mi) )?(?:hora|dia|fecha|time|date|day)(?: [a-z]+)? (?:de|para|of|for) (?:mi|la|my|the|our|nuestra) (?:mesa|table)\b/;
/** A reservation of theirs, not a nature reserve: nothing after it, or when, where and what it is. */
const LA_RESERVA='(?:mi|la|una|my|the|our|nuestra) (?:reserva(?:cion)?|reservation|booking)(?= ?(?:$|[?,.]| (?:del? (?:la |las |el |mi |esta |hoy|hotel|restaurante|soda|mesa|cena)|(?:de )?(?:hoy|manana|esta)|en (?:el|la|un|una) (?:hotel|restaurante|soda|bar)|para|a (?:las?|tiempo)|que|y|pero|porque|tonight|today|tomorrow|at|for|on time|because|and|but)))';
/** «No puedo llegar a la reserva», «running late for our booking», «somos dos más para la reserva». */
const NO_LLEGO=r(`(?:(?:no|ya no) (?:voy a |vamos a |va a |van a )?(?:pued\\w*|podemos|poder|podre\\w*|pud\\w*|alcanz\\w*|lleg\\w*|ir\\w*|asist\\w*)|lleg\\w* (?:un poco |algo |mas |como )?tarde|tarde|atrasad[oa]s?|retrasad[oa]s?|(?:cant|cannot|can not|wont|will not|not able to|unable to|wont be able to) [a-z]+|late|(?:somos|seremos|vamos|iremos|agreg\\w*|sum\\w*|add\\w*|we are|were|well be)(?: [a-z0-9]+){0,2} (?:mas|menos|more|less|fewer)(?: [a-z]+)?)(?: (?!reserv|book)[a-z]+){0,3} ${LA_RESERVA}`);
const COMO=new RegExp(`^(?:(?:hola|buenas|mae|hello|hi|disculpe) )*(?:y )?(?:como|se puede|puedo|pueden|es posible|permiten?|can (?:i|you|we)|how|do you|is it possible)\\b(?: [a-z]+){0,5} (?:${RESERVAR}|reserva(?:cion|r|s|ciones)?|reservations?|booking)\\b`),POR_AQUI=/\b(?:en linea|online|por aqui|aqui|en la (?:app|pagina)|en esta (?:app|pagina)|this (?:app|site|page|website)|the (?:app|site|website)|here|contrata ?cr)\b/;
const MESA=new RegExp(`\\b${RESERVAR}\\b(?: [a-z]+){0,2} (?:mesa|table|mesita)(?![a-z])|\\b(?:reservas?|reservacion|reservation|booking) (?:de|for|para) (?:una |a )?(?:mesa|table)\\b`),MESA_PARA=/\b(?:mesa|table) (?:para|pa|for|de) (?:\d+|dos|tres|cuatro|cinco|seis|ocho|diez|two|three|four|five|six|eight|ten)\b/;
/** «Hacer una reserva para el sábado», «make a reservation»: to book, not a nature reserve. */
const HACER_UNA=/\b(?:hac(?:er|erme|eme)|haga(?:me)?|pedir|quiero|quisiera|ocupo|necesito|busco|make|making|get|need|want) (?:to make |hacer )?(?:una |a |an |la )?(?:reserva(?:cion)?|reservation|booking)\b(?! (?:natural|biologica|forestal|absoluta|de (?:vida|agua|la biosfera|aves|animales)))/,DE_PLATO=/\b(?:cen\w*|almuerz\w*|almorz\w*|desayun\w*|brunch|dinner|lunch|breakfast|comer|personas?|people|sodas?|restaurant\w*|cafeterias?|pizzerias?|marisquerias?)\b/,DE_OTRO=/\b(?:tours?|vuelos?|flights?|canchas?|salon|carro|car|avion|bus|ferry|cita|spa|parque|park|volcan|cancha|sala|clase|class|excursion\w*|camping|natural|aves|biologica)\b/;
/** «Tengo una reserva y no puedo llegar»: one already made, unless they look for something. */
const YA_RESERVE=/\b(?:tengo|tenemos|hice|hicimos|i have|we have|i made|we made) (?:una |un |a )?(?:reserva(?:cion)?|reservation|booking)\b(?! (?:natural|biologica|forestal))/,BUSCA_ALGO=/\b(?:ocup\w*|necesit\w*|busc\w*|quien|donde (?:hay|venden|como)|need|looking|find|who)\b/;
/** «¿Dónde veo la reserva?», «where do I see my booking». */
const DONDE_LA_VEO=/\b(?:donde|como|where|how|can i|do i|puedo|quiero|want to)\b(?: [a-z]+){0,3} (?:ve[or]|revis\w*|encuentr\w*|busc\w*|consult\w*|mir\w*|see|check|find|view) (?:mis?|la|las|el estado de (?:la|mi)|my|the) (?:reservas?|reservacion(?:es)?|reservations?|bookings?)(?= ?(?:$|[?,.]| (?:que|despues|luego|later|after|i made|hoy|de (?:la mesa|mesa|hoy|manana)|para|for|now|ahora)))/;
const SALIDA=/\b(?:hoy|manana|noche|tonight|today|tomorrow|vista|view|cen\w*|almuerz\w*|almorz\w*|dinner|lunch|brunch|terraza|afuera|outside|lunes|martes|miercoles|jueves|viernes|sabado|domingo|a las \d+|at \d+|cumple\w*|aniversario|birthday|anniversary)\b/,MUEBLE=/\b(?:compr\w*|vend\w*|alquil\w*|rent\w*|madera|comedor|sillas|chairs|manteles?|fabric\w*|repar\w*|arregl\w*|haga|hagan|hacer|buy|sell\w*|wood\w*|dining|toldos?|billar|pool|ping|masajes?|massage|dibujo)\b/;
const CUARTO=new RegExp(`\\b${RESERVAR}\\b(?: [a-z]+){0,2} (?:habitacion(?:es)?|habitasion|cuartos?|cabinas?|(?<!meeting |conference )rooms?|suites?)(?![a-z])`),ES_HOTEL=/\b(?:hotel\w*|hostal\w*|hostel\w*|cabinas?|habitacion\w*|cuartos?|rooms?|airbnb|hospedaje)\b/;

/** «Soy cajera», and nothing else: a position, not the bank nor the shop. */
const SOY_SOLO=new RegExp(`^(?:(?:hola|buenas|hi|hello|yo) )*(?:soy|trabajo como|im|i am|i work as) (?:un |una |a |an )?(${PUESTO})(?: (?:con|with) (?:mucha |a lot of )?(?:experiencia|experience))?$`);
export const puestoSolo=(text:string):string|null=>SOY_SOLO.exec(plano(text).replace(/ ?[.,]$/,''))?.[1]??null;
const existe=(que:string)=>{const o=objetivoDe(que,'es');return o?.etiqueta.es??null;};
export function loQuePide(text:string,locale:L='es'):Pide|null{
 if(text.length>220||PLATA.test(text))return null;
 const t=plano(text),neg=hayNegocio(text)||new RegExp(NEG).test(t),soy=SOY.test(t);
 // A reservation already made, or how they are made.
 if(MIA.test(t)||NO_LLEGO.test(t)||DONDE_LA_VEO.test(t)||YA_RESERVE.test(t)&&!BUSCA_ALGO.test(t))return {tipo:'mi_reserva'};
 if(COMO.test(t)&&(neg||POR_AQUI.test(t)||/\b(?:mesa|table)\b/.test(t))&&!ALGUIEN.test(t)&&(POR_AQUI.test(t)||/^(?:\w+ ){0,2}(?:como|how|se puede|es posible|is it)\b/.test(t)))return {tipo:'como_reservar',hotel:ES_HOTEL.test(t)};
 if(MESA.test(t)&&!MUEBLE.test(t))return {tipo:'mesa'};
 if(MESA_PARA.test(t)&&!MUEBLE.test(t))return {tipo:locale==='en'||SALIDA.test(t)||neg?'mesa':'mesa_o_mueble'};
 if(CUARTO.test(t)&&!/\b(?:reunion\w*|ensayo|meeting|conference)\b/.test(t))return {tipo:'cuarto'};
 if(HACER_UNA.test(t)&&!DE_OTRO.test(t)&&!ALGUIEN.test(t)){
  if(ES_HOTEL.test(t))return {tipo:'cuarto'};
  if(DE_PLATO.test(t))return {tipo:'mesa'};
  // Of what, they did not say: where a table is booked.
  if(!neg&&/^(?:[a-z]+ ){0,5}(?:reserva(?:cion)?|reservation|booking)(?: (?:para|for|on|el|este|the|this|hoy|manana|today|tonight|tomorrow|sabado|domingo|lunes|martes|miercoles|jueves|viernes|(?:satur|sun|mon|tues|wednes|thurs|fri)day|noche|por favor|please))* ?[?.]?$/.test(t))return {tipo:'como_reservar',hotel:false};
 }
 // Work: theirs, or somebody for theirs.
 const alguno=EN_ALGUNO.test(t)&&!r(`${SUYO} (?:${NEG})`).test(t);
 if(!soy&&!alguno&&(PARA_ATENDER.test(t)||CONTRATO.test(t)||GERENTE.test(t)||VACANTES.test(t)&&LA_TIENE.test(t)))return {tipo:'vacante'};
 const abre=ABRIR.exec(t);
 const quiereEmpleo=!abre&&!YA_FUE.test(t)&&(!ALGUIEN.test(t)&&(TRABAJAR.test(t)||EMPIEZA.test(t))||BRETE.test(t)||alguno&&CONTRATO.test(t)||ENTRAR.test(t)&&!ALGUIEN.test(t)&&r(BUSCO+'|gustaria|like|love|puedo|como').test(t)||VACANTES.test(t)&&!LA_OFRECE.test(t)||JOB.test(t)&&!ALGUIEN.test(t)&&!POR_HACER.test(t)&&(neg||r(OFICIO).test(t))
  ||neg&&(DEJAR_CV.test(t)||PRACTICA.test(t)||CONTRATA.test(t)&&PREGUNTA.test(t)||(soy||SE_OFRECE.test(t))&&(r(BUSCO+'|buscando').test(t)||r('ocupen?|contrat\\w*').test(t))));
 if(quiereEmpleo){const oficio=r(OFICIO).exec(t)?.[0],donde=EN_UNO.test(t)||neg?new RegExp(NEG).exec(t)?.[0]:null;return {tipo:'empleo',puesto:oficio&&!/^(?:gente|personal|staff)$/.test(oficio)?oficio:donde??'empleo',deja:DEJAR_CV.test(t)};}
 if(EN_EL_SITIO.test(t))return null;
 if((LOCAL_PARA.test(t)&&(!CASA.test(t)||RENTA.test(t)||new RegExp(`\\b${PONER}\\b`).test(t)||r(BUSCO).test(t)&&!/\b(?:casa|house)\b/.test(t))||LOCAL_EN_ALQUILER.test(t))){
  const i=t.search(new RegExp(`\\b${LOCAL}\\b`));
  if(!OBRA.test(t.slice(0,Math.max(0,i))))return {tipo:'local'};
 }
 const equipa=PARA_EQUIPAR.test(t)||EQUIPO_EN.test(t);
 if(!neg&&!equipa&&!GENERICO.test(t))return null;
 const parte=EN_VENTA.exec(t)?.[0];
 if(parte&&!(COMPRA_AHI.test(parte)&&!/\bventa de\b/.test(parte)))return {tipo:'en_venta'};
 if(equipa&&!ARREGLO.test(t)&&!DANADO.test(t)){
  // «Equipo de sonido para un bar»: a category of its own.
  const de=/\bequipos? de ([a-z ]+?) (?:para|pa)\b/.exec(t)?.[1];if(de&&objetivoDe(de,'es')?.servicio)return null;
  const n=CERCA.find(([re])=>re.test(t))?.[1];
  // «Muebles para mi cafetería»: that category exists by that name.
  if(n==='Muebles'&&/\b(?:muebles|furniture)\b/.test(t)&&existe(n))return null;
  return {tipo:'equipo',cerca:n?existe(n):null};
 }
 if(abre&&!GENERICO.test(t)||GENERICO.test(t)&&CONSEJO.test(t)){
  // «We are opening a café and need an accountant», «abogado para abrir un bar»: that trade.
  const resto=t.replace(ABRIR,' ').replace(GENERICO,' ').replace(/\b(?:permisos?|tramites?|requisitos?|ministerio de salud|patente|permits?|licen[sc]es?)\b/g,' '),o=/[a-z]{4}/.test(resto)?objetivoDe(resto,locale):null;
  return o?.servicio&&(OFICIOS.has(o.servicio)&&!['consultoria','gestoria_tramites'].includes(o.servicio))||objetivoDe(text,locale)?.servicio==='notaria'?null:{tipo:'abrir'};
 }
 return null;
}

type Texto=ToolResult&{kind:'answer'};
const cat=(l:L,id:string)=>`${prefijoDeIdioma(l)}/profesionales/${id}`;
/** What is said before the list of the closest category; null = the answer has no list. */
export const aviso=(p:Pide,l:L):{que:string;texto:string}|null=>{const t=(es:string,en:string)=>l==='en'?en:es;
 switch(p.tipo){
  case 'local':return {que:'Bienes raíces',texto:t('ContrataCR no tiene una lista de locales ni terrenos en alquiler o en venta. Lo más cercano es quien trabaja en bienes raíces.','ContrataCR has no list of premises or land for rent or sale. The closest is somebody who works in real estate.')};
  case 'en_venta':return {que:'Bienes raíces',texto:t('ContrataCR no tiene una lista de negocios en venta o en traspaso. Lo más cercano es quien trabaja en bienes raíces.','ContrataCR has no list of businesses for sale. The closest is somebody who works in real estate.')};
  case 'equipo':return p.cerca?{que:p.cerca,texto:t('ContrataCR no tiene una categoría de equipo para negocios. Esto es lo más cercano.','ContrataCR has no category for business equipment. This is the closest.')}:null;
  case 'mesa':return {que:'Restaurantes',texto:t('Abra el que le guste para reservar ahí mismo, si recibe reservas, o para ver su teléfono.','Open the one you like to book there, if it takes reservations, or to see its phone number.')};
  case 'cuarto':return {que:'Hoteles',texto:t('Las habitaciones no se reservan en ContrataCR: abra el que le guste y comuníquese directamente.','Rooms are not booked on ContrataCR: open the one you like and contact it directly.')};
  default:return null;
 }};
/** The answers with no search. */
export function respuestaDeLoQuePide(p:Pide,l:L,publicar:{label:string;text:string}):Texto|null{
 const t=(es:string,en:string)=>l==='en'?en:es,x=prefijoDeIdioma(l);
 switch(p.tipo){
  case 'equipo':return {kind:'answer',text:t('ContrataCR no tiene una categoría de equipo para negocios. Puede publicar una solicitud gratis y le responde quien lo tenga.','ContrataCR has no category for business equipment. You can post a free request and whoever has it will answer you.'),followUps:[publicar]};
  case 'abrir':return {kind:'answer',text:t('Para abrir un negocio, aquí encuentra a quien le ayude con la asesoría, los permisos y las cuentas. Cuando lo tenga, puede registrarlo gratis en ContrataCR.','To open a business, here you find people who help with advice, permits and accounting. Once you have it, you can list it on ContrataCR for free.'),
   items:[{title:t('Consultoría empresarial','Business consulting'),href:cat(l,'consultoria')},{title:t('Permisos y trámites','Permits and paperwork'),href:cat(l,'gestoria-tramites')},{title:t('Contabilidad','Accounting'),href:cat(l,'contabilidad')},{title:t('Registrar mi negocio','List my business'),href:`${x}/registro/profesional?negocio=1`}]};
  case 'mi_reserva':return {kind:'answer',text:t('Si reservó la mesa en ContrataCR, en "Mis reservas" puede ver su estado o cancelarla; para cambiarla, cancélela y haga otra. Si reservó sin cuenta, use el enlace privado que recibió. Si reservó por teléfono o en otra página, comuníquese con el lugar.','If you booked the table on ContrataCR, "My reservations" shows its status and lets you cancel it; to change it, cancel it and book again. If you booked without an account, use the private link you received. If you booked by phone or on another site, contact the place.'),href:`${x}/mis-reservas`,ctaLabel:t('Ver mis reservas','See my reservations')};
  case 'como_reservar':return p.hotel?{kind:'answer',text:t('Las habitaciones no se reservan en ContrataCR. Abra la página del hotel y comuníquese directamente.','Rooms are not booked on ContrataCR. Open the page of the hotel and contact it directly.'),href:`${x}/hospedaje`,ctaLabel:t('Ver hospedaje','See places to stay')}
   :{kind:'answer',text:t('La mesa se reserva en la página de cada restaurante, si recibe reservas en ContrataCR. Si no, ahí está su teléfono.','You book a table on the page of each restaurant, if it takes reservations on ContrataCR. If not, its phone number is there.'),href:`${x}/restaurantes`,ctaLabel:t('Ver restaurantes','See restaurants')};
  default:return null;
 }
}
