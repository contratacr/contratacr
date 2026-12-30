import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {palabras} from '@/lib/asistente/plegar';
import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import {esDatoDelTrabajo} from '@/lib/asistente/dato-del-trabajo';
import type {Memoria} from '@/lib/asistente/memoria';

/**
 * PARTS OF A REQUEST THAT WERE LOST (25-Dec-2026, round 48). «Noted» is only for a condition of the work; who can come today, what is included, the
 * rain, «another one», where a trip ends and «have it towed» each have what to do. Rules only, pure: route.ts says it.
 */
const fold=unaVezPorTexto((t:string)=>palabras(t).replace(/\b(?:q|k|ke)\b/g,'que'),200);
const w=(x:string)=>new RegExp(`\\b(?:${x})\\b`);
export type Parte=
 /** Who can and when: nobody's calendar is seen. */
 |{p:'disponible';cuando:'hoy'|'manana'|'dia'|'ya'}|{p:'lluvia'}|{p:'incluye'}|/** When it would be ready, how long it takes. */{p:'plazo'}|/** What if the work is bad. */{p:'mal'}
 /** Not that one: the rest of the list. n: its position, 0 = the one they were talking about. */
 |{p:'otros';n:number}
 /** Where the trip ends. */
 |{p:'destino';lugar:string}
 /** A detail of the need that is open, whatever trade its words are of. */
 |{p:'detalle'};
const HOY=w('hoy|ahora|ahorita|ya mismo|de una vez|esta (?:tarde|noche|manana)|today|now|right away|tonight|this (?:morning|afternoon|evening)|ya$'),MANANA=w('manana|tomorrow'),DIA=w('lunes|martes|miercoles|jueves|viernes|sabado|domingo|fin de semana|(?:mon|tues|wednes|thurs|fri|satur|sun)day|weekend|next week|la (?:otra|proxima) semana|esta semana|this week');
const PUEDE=/^(?:(?:y|and|pero|but|ok|entonces|so|sera que|will|es que) )*(?:(?:hoy|manana|el \w+|para hoy|esta (?:tarde|noche|semana)) (?:mismo )?se (?:puede|podra|podria)|(?:quien|quienes|alguien|cual|alguno|who|anyone|someone|any of them|ellos|they|do they|can they|will they|are they|cuando|when|a que hora|what time) .{0,14}\b(?:pued(?:e|en|a|an)|podr\w*|vien\w*|veng\w*|venir|lleg\w*|disponible\w*|atiend\w*|trabaj\w*|can|come|available|free|get here|make it|work)|(?:pued(?:e|en|a|an)|podr\w*|vien\w*|tienen (?:campo|espacio|disponibilidad)|hay (?:campo|espacio)|estan disponibles)|cuanto (?:\w+ )?(?:dur|tard)\w* (?:\w+ )?(?:en )?(?:llegar|venir)|how (?:fast|soon|quickly|long) (?:\w+ ){0,5}(?:get here|come|arrive|be here|get to me)|(?:can|could|will) (?:he|she|you|they|anyone|someone|somebody|one of them) .{0,12}(?:come|make it|get here|do it))\b/;
const APURO=/^(?:(?:y|and|pero|but|ok|es que|ya|que|lo|la|it|its|needs?|tiene) )*(?:(?:sea|seria|es|quiero|ocupo|necesito|para|to be|must be|need (?:it|someone|him|them)|i need (?:it|someone)|ser) (?:\w+ ){0,3}(?:hoy|ahora|ahorita|rapido|urgente|ya|pronto|mismo|today|now|asap|quick\w*|fast|soon|urgent)|(?:es )?urgente|urge|casi (?:es )?de noche|es de noche|asap|its getting dark|me (?:quede|qued[oe]) (?:afuera|encerrad[oa]|botad[oa])|(?:im |i am |we are |were )?(?:locked out|stranded)|hoy mismo|rapido)(?: (?:si se puede|por favor|please|if possible|mismo|que se pueda|hoy|possible))?$/;
const LLUVIA=/^(?:(?:y|and|pero|but) )*(?:que pasa |what (?:happens )?)?(?:si|if|when|cuando) (?:it |esta |ese dia |that day )*(?:llueve|lloviendo|rains?|is raining)/;
const INCLUYE=/^(?:(?:y|and|pero|but|ok) )*(?:(?:si )?(?:ellos|ellas|el|ella|do they|will they|does (?:he|she|it)|they|quien|who|yo|debo|do i|tengo que|tienen? que|hay que|eso|el precio|the price)(?: \w+)?(?: \w+)? )?(?:ya )?(?:tra(?:en|e|er|iga\w*)|pon(?:en|e)|llev(?:an|a|ar) (?:sus|las|los|el|la)|carg(?:an|a|ar)|baj(?:an|a) (?:las|los|el|la)|incluye\w*|dan (?:el|los|las) (?:material\w*|herramient\w*)|bring\w*|suppl(?:y|ies)|provides?|carr(?:y|ies)|load|includes?|included|buy the materials?|compr(?:o|an|ar) (?:yo )?(?:el|los) material\w*)\b/;
const PLAZO=/^(?:(?:y|and|pero|but|ok|oiga|mas o menos|como) )*(?:para cuando|cuando (?:\w+ ){0,3}(?:list[oa]s?|entreg\w*|termin\w*)|cuanto (?:\w+ )?(?:dur(?:a|an|aria)|tard(?:a|an|aria))|how long (?:\w+ ){0,3}(?:take|last)\w*|when (?:\w+ ){0,4}(?:ready|done|finished))\b/,MAL=/^(?:(?:y|and|pero|but) )*(?:que pasa |what (?:happens )?)?(?:si|if) (?:\w+ ){0,3}(?:no (?:me |nos )?(?:gust\w*|sirv\w*|qued\w* bien)|queda\w* mal|sale\w* mal|se vuelve a \w+|se (?:vuelve a )?(?:dan\w*|quiebr\w*)|(?:dont|do not) like (?:it|the work|how)|(?:goes|is) wrong|breaks|its bad)\b/;
const NO_ESE=/^(?:(?:no|y|mmm+|ay|ok|pero|and|but|well|nah|gracias) )*(?:(?:mejor|prefiero|quiero|deme|dame|muestreme|enseneme|show me|give me|id rather|how about|que tal) (?:el |a |un |the )?(?:otr[oa]s?|another(?: one)?|other(?: ones?)?|someone else|a different one)|otr[oa] mejor|(?:another|a different)(?: one)?(?: instead)?|someone else|(?:ese|esa|el (?:primer[oa]?|segundo|tercero)|la (?:primera|segunda|tercera)|that one|the (?:first|second|third)(?: one)?) no(?: me (?:gusta|convence|sirve))?|no me (?:gust[ao]|convence|sirve) (?:el (?:primer[oa]?|segundo|tercero)|la (?:primera|segunda|tercera)|ese|esa)|(?:i )?(?:dont|do not|didnt) (?:really )?(?:like|want) (?:the (?:first|second|third)(?: one)?|that one|him|her))(?: (?:por favor|please|entonces|then|mejor|instead))?$/;
const VIAJA=/gr[uú]a|tow|flete|carga|mudanza|transport|moving|freight|chofer|driver|taxi|shuttle/i,A_DONDE=/^(?:(?:y|and|pero|es que|we are|were|im|i am|ok) )*(?:(?:voy|vamos|iriamos|es|seria|me llev\w*|nos llev\w*|hasta|quiero ir|queremos ir|tengo que ir|going|headed|heading|need to (?:get|go)|want to go|take (?:me|us)|its|it is|drop (?:me|us)(?: off)?) )*(?:para|a|al|hasta|hacia|to|in|at) /;
const DETALLE=/^(?:(?:y|es que|and|also|pero|but|ok|nosotros|we|i|yo) )*(?:tengo|tenemos|hay|vivo en|vivimos en|es|son|seria|its|it is|we have|i have|have|there (?:is|are)|i live (?:in|on)|we live (?:in|on)) (?:\w+ ){0,3}(?:perr\w*|gat[oa]s?|nin[oa]s?|hij[oa]s?|bebe|segundo|tercer|cuarto piso|piso|planta|cuartos|habitaciones|apartamento|casa|patio|condominio|parqueo|dogs?|cats?|kids?|baby|floor|bedrooms?|apartment|condo|yard|garden|parking)(?: (?:chiquit[oa]s?|pequen[oa]s?|grandes?|brav[oa]s?|piso|planta|small|big|large|old|viej[oa]s?|nivel(?:es)?|alto))?$/;
const POR=['primer','segund','tercer'],BY=['first','second','third'];
/** What the message asks of the list on screen. null = the rest of the assistant reads it. */
export function parteDelPedido(text:string,m:Memoria|null):Parte|null{
 if(m?.tool!=='buscar_opciones'||!m.items.length)return null;
 const t=fold(text),n=t.split(' ').length;if(!t||n>12)return null;
 const servicio=m.items.some(x=>/\/profesionales\//.test(x.href));
 if(NO_ESE.test(t)){const i=[...POR,...BY].findIndex(x=>t.includes(x));return {p:'otros',n:i<0?0:i%3+1};}
 const que=m.input.que??'',lugar=lugarEnFrase(text);
 if(VIAJA.test(que)&&A_DONDE.test(t)&&!/\b(?:desde|from|salgo|sale)\b/.test(t)){const d=lugar??lugarEnFrase(`en ${t.replace(A_DONDE,'')}`);if(d&&!/^(?:en|in) /.test(t))return {p:'destino',lugar:d.lugar.etiqueta};}
 if(!servicio)return null;
 if(LLUVIA.test(t))return {p:'lluvia'};
 // «Twice a week»: agreed with each one.
 if(!lugar&&/^(?:(?:y|and) )?(?:pued\w*|podr\w*|can|could|will|do|does|vien\w*)\b.*\b(?:una vez (?:a|al|por|cada)\b|(?:dos|tres|\d) veces|once (?:a|every)|twice|\w+ times|por semana|al mes|(?:a|every|per) (?:week|month)|cada (?:semana|mes|quince))\b/.test(t))return {p:'plazo'};
 if(MAL.test(t)&&!/\b(?:quien|who|garant\w*|warrant\w*)\b/.test(t))return {p:'mal'};
 if(!lugar&&PLAZO.test(t)&&!HOY.test(t)&&!/\b(?:veng\w*|vien\w*|venir|lleg\w*|contest\w*|respond\w*|come|get here|reply|answer|solicitud|request)\b/.test(t))return {p:'plazo'};
 if(!lugar&&(PUEDE.test(t)&&(/\b(?:llegar|venir|how (?:fast|soon|quickly|long))\b/.test(t)&&/\b(?:cuanto|how)\b/.test(t)||HOY.test(t)||MANANA.test(t)||DIA.test(t)||/\b(?:disponible\w*|available|campo|espacio)\b/.test(t))||APURO.test(t)))return {p:'disponible',cuando:MANANA.test(t)&&!/\besta manana\b/.test(t)?'manana':HOY.test(t)&&!/\b(?:ahora|ahorita|now)\b/.test(t)?'hoy':DIA.test(t)?'dia':'ya'};
 if(!lugar&&(INCLUYE.test(t)||/\?/.test(text)&&n<=8&&/^(?:(?:y|and) )?(?:\w+ ){1,5}(?:ellos|ellas)$/.test(t)&&!/\b(?:con|de|a|para|por|sin) ell[oa]s$/.test(t))&&!/^ya /.test(t)&&!/\b(?:seguro|insurance|factura|iva|garantia|warranty|impuesto|tax)\b/.test(t))return {p:'incluye'};
 if(!lugar&&esDatoDelTrabajo(text))return {p:'detalle'};
 return !lugar&&n<=8&&DETALLE.test(t)&&!/veterin|mascota|pet|nin|baby|cuido|bienes|inmobil/i.test(que)?{p:'detalle'}:null;
}
const CARRO=w('carro|carros|auto|moto|vehiculo|camion|pick ?up|buseta|car|truck|van|vehicle|motorcycle|suv|varad\\w*|varo|me vare|mecanic\\w*|taller'),GRUA=/\b(?:grua|(?:que )?(?:(?:alguien |ellos )?(?:me |se )?(?:lo|la) (?:puedan? |pueden )?(?:llev(?:en|e|an|ar)|remolqu\w*|recoj\w*|jal\w*|mov\w*)|llevarl[oa]|llevarse(?:lo|la)|remolcar\w*|jalarl[oa])|(?:tow|towed|towing)|(?:haul|take|bring|get) (?:it|my car|the car) (?:to|out)|pick (?:it|the car) up)\b/;
/** «Que se lo lleven», about a car that does not run: the tow truck, from where the car is. */
export function pideGrua(text:string,antes:readonly string[],m:Memoria|null):{lugar:string;hasta:string}|null{
 const t=fold(text);if(t.split(' ').length>16||!GRUA.test(t)||/\bgrua\b/.test(t))return null;
 const previas=antes.slice(-4).map(fold);if(![t,...previas].some(x=>CARRO.test(x))&&!/mec[aá]nic|taller|auto/i.test(m?.input.que??''))return null;
 if(![...previas,t].some(x=>/\b(?:var\w*|botad\w*|no (?:me )?(?:prende|arranca|enciende|camina)|choc\w*|pista|grua|wont start|(?:doesnt|didnt|not) start\w*|broke\w*|broken|stuck|stranded|dead|crash\w*|flat|taller|mecanic\w*|mechanic|shop)\b/.test(x)))return null;
 const aqui=lugarEnFrase(text)?.lugar.etiqueta??'',antesLugar=m?.input.lugar||antes.slice(-4).map(x=>lugarEnFrase(x)?.lugar.etiqueta).findLast(Boolean)||'',destino=!!aqui&&/\b(?:a|al|hasta|to|para)\b/.test(t);
 return {lugar:destino?antesLugar:aqui||antesLugar,hasta:destino?aqui:''};
}
/** «Que me recojan en el aeropuerto»: who drives, not which airports there are. */
export const pideTraslado=(text:string):boolean=>{const t=fold(text);return /\b(?:aeropuerto|airport)\b/.test(t)&&/\b(?:(?:me|nos) (?:\w+ )?(?:recoj\w*|recog\w*|llev\w*|traig\w*|busqu\w*|esper\w*)|recoger(?:me|nos)|llevar(?:me|nos)|traslado|pick (?:me|us) up|pick ?up|drop (?:me|us) off|(?:a )?ride|transfer|take (?:me|us))\b/.test(t)&&!/\b(?:taxi|uber|rent\w*|alquil\w*|shuttle|equipaje|carga)\b/.test(t);};
/** «Handyman to hang a mirror», «que me cuelgue la tele»: hanging and putting up is one trade, with nothing to ask back. The place may have been said before. */
export function pideColgar(text:string,antes:readonly string[]):{lugar:string}|null{
 const COLGAR=/\b(?:cuelg\w*|colgar\w*|colg\w*|instal\w*|pon(?:er|ga|gan|e)(?:me|le)?|fij\w*|arm(?:ar|e|en)(?:me)?|hang\w*|mount\w*|put(?:ting)? up|install\w*|assembl\w*|put together)\b(?: \w+){0,3} (?:espejos?|cuadros?|tele(?:visor(?:es)?|visi?on)?|tvs?|television|pantalla|repisas?|estantes?|muebles?|mirrors?|pictures?|shelf|shelves|paintings?|furniture|curtain rods?|bookcase|wardrobe)\b/,SERVICIO=/\b(?:handy ?m[ae]n|handyperson|mil ?usos|todero|alguien|quien|ocupo|necesito|busco|someone|somebody|who|need|looking for|find)\b/,OTRO=/\b(?:carro|car|empleo|trabajo de|job|vendo|vende\w*|comprar|tiendas?|store|buy|baratos?|usad[oa]s?|segunda mano|electricista|carpinter\w*|electrician|carpenter|how (?:do|to)|como)\b/;
 const t=fold(text),VARIOS=/\b(?:handy ?m[ae]n|handyperson|mil ?usos|todero)\b/,previa=antes.slice(-2).some(x=>VARIOS.test(fold(x)));if(t.split(' ').length>22||!COLGAR.test(t)||OTRO.test(t)||!SERVICIO.test(t)&&!previa)return null;
 return {lugar:lugarEnFrase(text)?.lugar.etiqueta??antes.slice(-3).map(x=>lugarEnFrase(x)?.lugar.etiqueta).findLast(Boolean)??''};
}
/** «Y si es de noche?», right after a price or the visit. */
export const cobraMasDeNoche=(text:string,antes:readonly string[],dicho:string):boolean=>{const t=fold(text);return t.split(' ').length<=12&&/\b(?:de noche|en la noche|domingos?|feriados?|fin de semana|at night|on (?:a )?(?:sundays?|weekends?|holidays?)|after hours)\b/.test(t)&&(/\b(?:cobr\w*|cuesta|sale|vale|mas caro|charge\w*|cost\w*|more expensive|extra)\b/.test(t)||/^(?:(?:y|and|pero|but) )?(?:si|if|de|en|que tal|what if|at|on)\b/.test(t)&&/₡|\$\d|precio publicado|published price/.test(dicho)&&antes.some(x=>/\b(?:cuanto|precio|cobr\w*|how much|price|cost|charge)\b/.test(fold(x))))&&!/\b(?:busco|ocupo|necesito|need|looking|quien|who|es[ea]|primer\w*|segund\w*|that one|he|she|abr\w*|open)\b/.test(t);};
