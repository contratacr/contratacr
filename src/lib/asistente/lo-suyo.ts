import {certezaDe} from '@/lib/asistente/objetivo';
import {temaDeContratacr,temaFijo} from '@/lib/asistente/limites';
import {asiente} from '@/lib/asistente/que-se-conserva';
import {delSitio,respuestaDelSitio,type TemaDelSitio} from '@/lib/asistente/sobre-el-sitio';
import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import type {Memoria} from '@/lib/asistente/memoria';
import type {AsistenteReply} from '@/lib/asistente/respuesta';
import {delDocumento,lo,type Clave,type DelDocumento,type Documento,type Quien,type Respuesta} from '@/lib/asistente/temas';

/**
 * WHAT THEY ALREADY HAVE HERE (25-Dec-2026, round 43): their request, their password, their account, the document they are making, somebody who
 * kept their money, and how the work is paid. Two readings, in this order:
 *   1. what the last answer was about (`hiloDe`), so «¿y cómo la mando?», «fue ayer» or «¿se borra todo?» are about that;
 *   2. a first message that can only be about it («pedí ayuda y nadie contesta», «la clave no me sirve», «me estafaron»).
 * Whoever says that they look for somebody is searching, whatever other word there is. Every fact is on the screen it links to, in the help
 * center or in the terms. It only says where things are: nothing is opened, filled or sent. Rules only, pure.
 */
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const palabras=(x:string)=>new Set(x.split(/\s+/));
const CORTO=160;
type Hilo='solicitud'|'clave'|'eliminar'|'reclamo'|'cotizacion'|'cv'|'carta';

const HILOS:[RegExp,Hilo][]=[
 [/eliminar cuenta"|la cuenta no se puede recuperar|delete account"|account cannot be recovered|despu[eé]s de eliminar la cuenta|after you delete the account/i,'eliminar'],
 [/contraseña|password|pida otro c[oó]digo|ask for another code/i,'clave'],
 [/\bOIJ\b|elija "Reportar"|choose "Report"|^Lo sentimos\. Primero|^We.re sorry\. First/,'reclamo'],
 [/Mis solicitudes|My requests/,'solicitud'],
 [/(?:herramienta|[Ee]n|a) Cotizaciones\b|Quotes tool|\b(?:[Ii]n|Open) Quotes\b/,'cotizacion'],
 [/Carta de presentaci[oó]n|Cover letter|(?:su|mi) carta\b|(?:your|my) letter\b/,'carta'],
 [/Curr[ií]culum\b|\bmi curr[ií]culum\b|Resume tool|\b(?:your|my) resume\b|\b[Ii]n Resume\b/,'cv'],
];
/** What the last answer was about. «Con mucho gusto» in between does not end it; a list, a question or something of theirs said back does. */
export function hiloDe(dichos:readonly string[]):Hilo|null{
 const x=dichos.findLast(d=>!/^(?:Con mucho gusto|You are welcome)/.test(d))??'';
 return /^(?:Anotado|Noted)|:$|\?$/.test(x)?null:HILOS.find(([r])=>r.test(x))?.[1]??null;
}

/** They look for somebody or something: a search. «Ya no la ocupo» and «¿y si la ocupo otra vez?» are about the request. */
const BUSCA=/\b(?:busc(?:o|a|amos|ando)|ocup(?:o|amos)|necesit(?:o|amos)|quien (?!(?:me )?(?:responde|devuelve|paga|garantiza|ayuda con (?:eso|esto))\b)|alguien (?:que|para)|recomiend\w*|looking for|need|find me|hire|contratar|(?:quiero|want) (?:un|una|a|an) (?!reembolso|refund))\b/;
const YA_NO=/\b(?:ya )?no (?:la |lo |me )?(?:ocupo|necesito|hace falta|quiero)\b|\b(?:i )?(?:dont|do not|no longer) (?:really )?(?:need|want) (?:it|that|this)?\b|\b(?:necesito|ocupo|need) (?:(?:tener|crear|to have|to create|to make) )?(?:una |an )?(?:cuenta|account)$|\b(?:si|if) (?:(?:despues|luego|mas adelante|la|lo|i|later) )*(?:vuelvo a )?(?:ocup\w+|necesit\w+|need)(?: it)?\b/;
const PREGUNTA=/^(?:(?:y|e|and|pero|but|ok|bueno|entonces|then|so|despues|luego|ah|oh|gracias|thanks|tambien|also|si|if|yes) )*(?:como|donde|cuando|cuanto|que|cual|es|son|esta|queda|hay|se|me|le|la|lo|les|puedo|puede|podria|tengo que|sirve|tiene|how|where|when|what|which|can|could|do|does|is|are|will|should|it|ya|dan|hacen|firman)\b/;
/** Words that say nothing by themselves around «la cierro». */
const SUELTAS=palabras('y e pero mejor entonces como hago hacer para puedo puede podria se la lo las los le me quiero quisiera tengo que debo donde ya ok bueno si claro and but or how i can could to it this that them the my mi una esa ese eso esto a solicitud solicitudes request requests post posting anuncio publicacion ad listing down off out please porfa por favor ahora now solo just want wanna would id like do yo usted desde aqui ahi voy asi rather prefiero de una vez then well mejorcito hoy');
const solo=(t:string,verbo:RegExp)=>{let hay=false;for(const w of t.split(' ')){if(verbo.test(w))hay=true;else if(!SUELTAS.has(w))return false;}return hay;};

// ---- Their request
const QUITAR=/^(?:cerr(?:ar|o|e)|cierr[oea]|quit(?:ar|o|e)|borr(?:ar|o|e)|elimin(?:ar|o|e)|cancel(?:ar|o|e)?|baj(?:ar|o|e)|(?:cerr|quit|borr|elimin|cancel|baj)ar(?:la|lo)|close|remove|delete|cancel|take|pull|withdraw)$/;
const DAR_DE_BAJA=/\b(?:(?:dar|doy|darl[ao])(?:l[ao])? (?:por (?:terminad|cerrad|finalizad)[ao]|de baja)|(?:terminar|finalizar|desactivar|ocultar)(?:l[ao])?|take (?:it|that|this) (?:down|off)|mark it as (?:done|closed))\b/;
const OTRA_VEZ=/\b(?:otra vez|de nuevo|again|repost|reopen|reabr\w*|volver a (?:poner\w*|publicar\w*|abrir\w*)|arrepient\w*|back up)\b|\b(?:si|if) (?:(?:despues|luego|mas adelante|la|lo|i|later) )+(?:ocupo|ocupara|necesito|necesitara|need)\b/;
const EDITAR=/\b(?:edit\w*|cambi(?:ar\w*|o (?:la|el|los|las|le)|e)|corrig\w*|correg\w*|corrij\w*|modific\w*|actualiz\w*|agreg\w*|ampli\w*|ponerle|(?:le |me )?falt(?:o|a|aron|an) (?:pon\w*|agreg\w*|dec\w*|unas?|los?|las?|fotos?|detalles?)|forgot to (?:add|put|say|mention)|change|add|fix|update|widen)\b|\b(?:otra|mas) (?:zona|fotos?)\b/;
const CUANDO=/\b(?:ayer|anteayer|antier|antes de ayer|hoy|anoche|hace|semanas?|dias?|mes|meses|horas?|lunes|martes|miercoles|jueves|viernes|sabado|domingo|yesterday|today|ago|weeks?|days?|months?|hours?|(?:mon|tues|wednes|thurs|fri|satur|sun)day|last)\b/;
const SIN_RESPUESTA=/\b(?:nadie|ningun[oa]? (?:me |ha |han )*(?:contest|respond|escri|llam)\w*|nada|no me (?:han |ha )?(?:contest|respond|escri|lleg|llam)\w*|no (?:han )?(?:contest|respond)\w*|nobody|no ?one|nothing|crickets|no (?:replies|answers|response|luck)|sin respuestas?|still waiting|sigo esperando|hasnt|havent)\b/;
const QUE_HAGO=/\b(?:que (?:hago|hacemos|puedo hacer|se puede hacer|sigue|mas hago)|ahora que|y entonces|what (?:do|can|should) (?:i|we)(?: do)?|now what|what now|any ideas)\b/;
const VER=/\b(?:ver|veo|encuentr\w*|esta|quedo|busco|see|find|check|revis\w*)\b/;
/** «Pedí un plomero por aquí», «puse lo de la pintura», «I asked for help here»: asked for it on this site. */
const PEDI=/\b(?:pedi|solicite|habia pedido|he pedido) (?:ayuda|ayudita|una solicitud)\b|\b(?:pedi|solicite|i asked for|requested)\b.*\b(?:aqui|en (?:la|esta) (?:pagina|app)|en contratacr|here|on (?:the|this) (?:site|app|page))\b|\b(?:i )?asked for help\b|(?<!\bno )\b(?:publique|puse (?:una |la |mi |un )?(?:solicitud|anuncio|publicacion|lo de)|(?:i )?posted (?:a|my|it|for|something|here)|what i posted|put up (?:a|my) (?:request|post|ad))\b/;
/** It was asked somewhere else, or it is another kind of request. */
const EN_OTRO_LADO=/\b(?:facebook|face|whatsapp|marketplace|instagram|grupo|group|encuentra24|municipalidad|banco|bank|uber|rappi|empleo|vacante|puesto|job|curriculum|cv|resume|beca|credito|prestamo|loan|visa|cita|reserva\w*|mesa|table|resena|review|promocion|foto|photo|comida|pizza|food)\b/;
const SU_SOLICITUD=/\b(?:mi|la|esa|my|the) (?:solicitud|request)\b|\b(?:una|a) (?:solicitud|request) (?:publicada|abierta|posted|open|up)\b|\b(?:lo que|what) (?:yo |i )?(?:publique|puse|posted|pedi)\b/;
const LO_CONSEGUI=/\b(?:(?:ya )?(?:lo |la )?(?:consegui|encontre|contrate|resolvi|halle)|(?:i )?(?:already )?(?:found|hired|got) (?:someone|somebody|one|a|the)|ya me (?:lo |la )?(?:hicieron|arreglaron|resolvieron))\b/;

// ---- Their password
const CLAVE=/\b(?:clave|contrasen(?:a|ia)|password)\b/;
const FALLA=/\b(?:no (?:me )?(?:sirve|funciona|acepta|agarra|deja|entra|reconoce|la acepta|la reconoce)|olvid\w*|no (?:me )?(?:acuerdo|recuerdo|se)\b|incorrect\w*|equivocad\w*|mala?|perdi|no puedo entrar|cant (?:log|sign|get) in|cambi\w*|recuper\w*|restablec\w*|reset\w*|doesnt work|not working|wont work|isnt working|wrong|forgot\w*|dont (?:remember|know)|lost|change|invalid\w*)\b/;
/** The key of something else. */
const OTRA_CLAVE=/\b(?:wi ?fi|internet|router|alarma\w*|alarm|banco|bank|bac|bcr|sinpe|tarjeta|card|cajero|celular|cel|telefono|phone|iphone|android|compu\w*|computer|laptop|tablet|porton\w*|gate|puerta|door|cerradura|lock|candado|caja fuerte|safe|garage|garaje|carro|car|facebook|face|instagram|whatsapp|gmail|hotmail|netflix|icloud|windows|excel|pdf|hacienda|ccss|caja|control|remote|camaras?|cameras?|casa|house|oficina|office)\b/;
const NO_LLEGA=/\b(?:no (?:me )?(?:ha |han )?(?:lleg|aparec|cae|cay|mand|entr)\w*|nunca (?:me )?lleg\w*|nada|nothing|never|no e ?mail|(?:doesnt|didnt|hasnt|havent|not|isnt|wont) (?:\w+ )?(?:come|came|arriv\w*|get\w*|receiv\w*|show\w*|coming))\b/;
const CODIGO=/\b(?:codigo|code)\b/;
const PUSO_CORREO=/\b(?:puse|meti|escribi|digite|ingrese|entered|typed|put) (?:in )?(?:el|mi|my|the) (?:correo|e ?mail)\b/;

// ---- Somebody kept their money
const ENGANO=/\b(?:(?:me|nos) (?:estaf\w*|timaron|timo|enganaron|engano|vieron la cara|tumbaron)|(?:i |we )?(?:was |were |got |been |have been )(?:scammed|ripped off|cheated|conned)|scammed (?:me|us)|ripped (?:me|us) off)\b/;
const DINERO='(?:(?:el|la|mi|los|un|the|my|our|half the) )?(?:adelanto|anticipo|deposito|plata|dinero|reales|platica|cincuenta|mitad|deposit|money|down payment|cash)';
const SE_LO_LLEVO=new RegExp(`\\b(?:se (?:me )?(?:llevo|llevaron|fue|fueron|robo|robaron|dejo|dejaron|perdio|quedo|quedaron|desaparecio)(?: con)?|agarro|agarraron|cogio|cobro|recibio|me robo|me robaron|ran off with|took off with|left with|disappeared with|vanished with|stole|kept|took) ${DINERO}\\b`);
/** «La señora que contraté me robó»: whoever they hired. */
const LO_CONTRATE=/\b(?:contrate|por aqui|de aqui|en esta pagina|en contratacr|hired|from here|on here|on this site)\b.*\b(?:me|nos) (?:robo|robaron)\b|\b(?:me|nos) (?:robo|robaron)\b.*\b(?:contrate|por aqui|de aqui)\b|\b(?:hired|from here)\b.*\b(?:stole|robbed)\b/;
const ABOGADO=/\b(?:abogad\w*|lawyers?|attorney|demand\w*|sue)\b/;
const PRUEBAS=/\b(?:tengo|guarde|i have|i kept|ive got)\b.*\b(?:mensajes|chats?|comprobantes?|recibos?|pruebas?|capturas?|audios?|numero|contrato|messages|receipts?|proof|screenshots?|number)\b/;
const BORRAR_PERFIL=/\b(?:borr\w*|elimin\w*|delete|remove)\b (?:mi |my )(?:perfil|profile|usuario|user)\b/;
const DEVOLVER=/\b(?:devuel\w*|devolv\w*|recuper\w*|reembols\w*|refund\w*|(?:get|give) (?:it|me|my|them|the)\b.*\bback|money back|responden por)\b/;

// ---- Paying, and what comes with it
const NO_ES_DEL_TRABAJO=/\b(?:luz|agua|marchamo|recibos?|impuestos?|iva|multa|ccss|caja|cuotas?|prestamo|planilla|bills?|tax(?:es)?|rent|alquiler|bus|peaje|electric\w*|internet|municipal\w*|banco|hipoteca|mortgage|empleados?|cliente|clientes|client|clients|aguinaldo|salario|primer[oa]?|segund[oa]|tercer[oa]?|first|second|third|hotel|entrada)\b/;
const COMO_PAGO=/\b(?:como|donde|cuando|a quien|how|where|when|who)\b(?: \w+){0,3} (?:pago|paga|pagar|pagarle|pagarles|pagamos|pay)(?: (?:a |al |a la )?(?:el|ella|ellos|le|him|her|them|eso|esto|it|for it|the \w+|senor\w*|trabajo|por aqui|aqui|here|ese|entonces|then))*$/;
const ADELANTADO=/^(?:(?:y|and|pero|ok) )*(?:tengo que|hay que|debo|puedo|es normal|se paga|le pago|me (?:piden?|cobran?)|pago|do i|should i|is it (?:normal|ok)|can i|do they).*\b(?:adelantado|adelanto|anticipo|por adelantado|upfront|up front|in advance|deposit|la mitad|half)\b|\b(?:pago|plata|dinero|pagar|pay|money)\b.*\b(?:antes o (?:despues|al final)|al (?:final|terminar)|before or after|when (?:its|it is|hes|they are) (?:done|finished)|at the end)\b/;
const QUIEN_RESPONDE=/\b(?:sale?|queda|salga|quede|goes|does it|go) (?:mal\w*|wrong|badly)\b/;
const GUARDA_LA_PLATA=/\b(?:contratacr|ustedes|you(?: guys)?|la (?:pagina|app)|the (?:site|app)) (?:me |le |nos )?(?:guard\w*|retien\w*|tien\w*|hold|holds|keep|keeps|protect\w*|proteg\w*|devuelv\w*|refund\w*)(?: \w+){0,2} (?:plata|dinero|pago|money|payments?|deposit)\b/;
const GARANTIA=/\b(?:garantias?|warrant(?:y|ies)|guarantees?|guaranteed|garantizan?)\b/;
const SEGURO=/\b(?:tienen?|traen?|hay|incluye\w*|cuentan? con|have|has|is there|carry) (?:un |algun |any |an )?(?:seguro|insurance)\b|\b(?:asegurad[oa]s|insured)\b|\bsi (?:se|alguien se) (?:accident|lastim|golpe|cae|cay|quiebr)\w*|\b(?:gets?|is) (?:hurt|injured)\b/;
const CONTRATO=/\b(?:(?:hacen|hay|firm\w*|dan|hago|se hace|hacer|sign|is there|need|do we|do they|give) (?:\w+ ){0,3}(?:contrato|contract))\b/;
const DE_ESO=/seguros|abogad|legal|notari|contab/i;

/** What is asked of the document, by its words: the first that fits. */
const OTRO_COSTO=/\b(?:curs\w*|clases?|ina|titul\w*|examen|carnet?|permiso|licencia|portacion|hoja de delincuencia|course|class(?:es)?|exam|license|permit)\b/;
const DEL_DOCUMENTO:[RegExp,DelDocumento][]=[
 [/\b(?:gratis|gratuit[oa]|free|cuesta|costo|vale|cobran|(?:hay que|tengo que) pagar|cost|pay)\b/,'gratis'],
 [/\b(?:cuenta|registrar\w*|account|sign up|log in|perfil|profile)\b/,'cuenta'],
 [/\b(?:pdf|descarg\w*|baj(?:o|a|ar|arla|arlo|arme)|imprim\w*|download\w*|print\w*|word)\b/,'descargar'],
 [/\b(?:cambi\w*|edit\w*|corrig\w*|correg\w*|corrij\w*|modific\w*|actualiz\w*|change|fix|update)\b/,'cambiar'],
 [/\b(?:mand\w*|envi\w*|compart\w*|whatsapp|(?:le |les )?lleg\w*|send|share|e ?mail|reciben?|gets? (?:it|this))\b/,'mandar'],
 [/\b(?:qued\w*|guard\w*|encuentr\w*|hallo|sav(?:e|ed|es)|find|stored?|ver|veo)\b/,'guardada'],
 [/\b(?:hago|hace|hacer\w*|llen\w*|uso|empiezo|abr\w*|start|use|fill|open|works?|do it)\b/,'abrir'],
];
/** A question even without its marks; «le hago un descuento» and «la tercera va por mi cuenta» are more of the document. */
const DEL_HILO=/^(?:(?:y|e|and|pero|but|ok|bueno|entonces|then|so|despues|luego|ah|oh|gracias|thanks|tambien|also) )*(?:como|donde|cuando|cuanto|que|cual|es gratis|hay que|tengo que|necesito cuenta|(?:la |lo |me la |me lo |se la |se lo |le )?(?:puedo|puede|podria)|(?:le|les|se|me) (?:llega|manda|envia|guarda|queda|borra|cobran)|queda|how|where|when|what|which|can|could|do|does|is|are|will|should|it (?:is|gets|goes))\b/;
const DICTADO=/\d|\b(?:descuento|discount|iva|vat|adelanto|deposit)\b/;
const NOMBRA:Record<Documento,RegExp>={cotizacion:/\b(?:cotiz\w*|proforma|presupuesto|quotes?|estimates?)\b/,cv:/\b(?:cv|curric\w*|hoja de vida|resumes?)\b/,carta:/\b(?:cartas?|letters?)\b/};
/** They ask for somebody, and who does it is known: a search, whatever else they tell. */
export const pideAOtro=(text:string,l:'es'|'en')=>BUSCA.test(fold(text).replace(YA_NO,' '))&&!!certezaDe(text,l);
const PERSONA=/\b(?:el|la|un|una|los|las|the|a|my|mi|ese|esa|that) (?:(?:senora?|don|tipo) )?(\w*(?:or|ora|er[oa]|ista|ic[oa]?|er|ian|man|person|guy))s?\b(?= (?:que|who|me|nos|lo|la|le|dejo|hizo|no|never|left|did|made|just|ya|se|i|my)\b)/;
const MAL_HECHO=/\b(?:dej(?:o|aron)|hizo|hicieron|arregl(?:o|aron)|pint(?:o|aron)|instal(?:o|aron)|repar(?:o|aron))\b(?: \w+){0,5} (?:peor|mal|mal[oa]|horrible|fe[oa]|desastre|a medi[ao]s?|botad[oa]|tirad[oa]|sin terminar|\w+(?:chad|cid)[oa]s?)\b|\b(?:left|did|made)\b(?: \w+){0,6} (?:worse|badly|unfinished|halfway|mess|terrible|awful|bad job)\b|\bno (?:volvio|volvieron|regreso|termino|terminaron)\b|\bnever (?:came back|finished|showed up|returned)\b/;
/** «El mecánico me dejó el carro peor»: the trade is who did it, not who they look for. The rules do not know, so they do not answer. */
export function dudaDeLoSuyo(text:string,l:'es'|'en'):boolean{
 const t=fold(text);return text.length<=CORTO&&!BUSCA.test(t.replace(YA_NO,' '))&&PERSONA.test(t)&&MAL_HECHO.test(t)&&!!certezaDe(text,l);
}
/** «Ya no ocupo plomero», and nothing else: the opposite of looking for one. */
const YA_NO_BUSCA=/^(?:(?:hola|buenas|gracias|thanks|hi|hello|yo) )*(?:ya no (?:ocup\w+|necesit\w+|quier\w+|busc\w+)|(?:i|we) (?:no longer need|(?:dont|do not) need|am no longer looking for)) (?!que\b|mi\b|mis\b|my\b)(?:\w+ ?){1,5}(?: anymore| any more)?$/;
export const yaNoBusca=(text:string,l:'es'|'en')=>!/[,;?]|\.\s*\S/.test(text)&&YA_NO_BUSCA.test(fold(text))&&(!!certezaDe(text,l)||/\b(?:trabajo|empleo|job|work)$/.test(fold(text)));
/** «Publiqué una solicitud de pintura»: it is done. Said with nothing asked, where it is. «Publique una solicitud», without the accent and with no time, may be an order: that stays the form. */
const YA_PUBLICO=/^(?:(?:hola|buenas|hi|hello|yo|i|ya|already|ayer|hoy|yesterday|today|just|have|ive) )*(?:publique|puse|hice|subi|cree|posted|published|submitted|put up|made) (?:una |la |mi |a |an |my |the )?(?:\w+ ){0,2}(?:solicitud|request)\b/;
/** «Lo que publiqué», «ya publiqué», «publiqué en…»: done already, so it is not the form to post. The words without that part; null = nothing of the kind. */
const YA_LO_PUBLICO=/(?:^|\s)(?:publiqué(?!\p{L})|(?:(?:lo|la|el|las|los) que|ya|ayer|hoy|q) (?:yo |lo |la )?public(?:o|ó|que|qué)(?!\p{L})|publique (?:en|por) (?:\p{L}+))(?: (?:en|por) (?:facebook|face|whatsapp|instagram|aqu[ií]|ah[ií]))?/iu;
export const sinLoPublicado=(text:string):string|null=>YA_LO_PUBLICO.test(text)?text.replace(YA_LO_PUBLICO,' ').replace(/\s+/g,' ').trim():null;
/** «Ya no quiero recibir correos», «stop sending me emails». */
const CORREOS=/\b(?:correos?|correitos?|e ?mails?|mails|newsletters?)\b/,BASTA=/\b(?:(?:no|dont|do not) (?:quiero|deseo|want|me (?:manden|envien|sigan)|longer want)|dej\w* de|(?:como )?(?:paro|parar|detener|evit\w*)|stop|unsubscribe|desuscrib\w*)\b.*\b(?:recib\w*|mand\w*|envi\w*|lleg\w*|get\w*|receiv\w*|send\w*|more|any|these|mas|esos|estos|correos)\b/,DE_OTRO=/\b(?:banco|bank|gmail|hotmail|outlook|yahoo|spam|clientes?|clients?|customers?|facebook|codigo|code|empresa|company)\b/;

export function loSuyo(text:string,o:{/** The document they are telling (documento-en-curso.ts), when the last answer does not name it. */doc?:'cotizacion'|'cv'|'carta'|null;/** What the assistant said, oldest first. */dichos:readonly string[];memoria:Memoria|null;quien:Quien;l:'es'|'en'}):Respuesta|null{
 const {l,quien}=o;if(text.length>CORTO)return null;
 const t=fold(text),n=t.split(' ').length;if(!t)return null;
 const fijo=temaFijo(text);if(fijo&&fijo!=='limite-legal')return null;
 const da=(c:Clave)=>lo(c,l,quien),sitio=(x:Exclude<TemaDelSitio,'negocio'>)=>respuestaDelSitio(x,l,text);
 const busca=BUSCA.test(t.replace(YA_NO,' ')),deDicho=busca?null:hiloDe(o.dichos),hilo=busca?null:deDicho??o.doc??null,ya=(r:Respuesta)=>o.dichos.some(d=>d.startsWith(r.text.slice(0,120)));
 if(hilo==='solicitud'&&n<=14&&!/\bno (?:publique|deje|haga)\b/.test(t)){
  if(OTRA_VEZ.test(t))return sitio('republicar');
  if(solo(t,QUITAR)||DAR_DE_BAJA.test(t)||YA_NO.test(t)&&n<=8)return sitio('cerrar');
  if(LO_CONSEGUI.test(t))return da('ya_consegui');
  if(EDITAR.test(t)&&!CLAVE.test(t))return sitio('editar_solicitud');
  if(QUE_HAGO.test(t)||n<=9&&(CUANDO.test(t)&&!/\b(?:abr\w*|open|para (?:el|la|este)|cambio|(?:es|seria) (?:el|para))\b/.test(t)||SIN_RESPUESTA.test(t))){const r=da('sin_avance');return ya(r)?da('escribales'):r;}
  if(asiente(text)||PREGUNTA.test(t)&&VER.test(t)&&n<=8&&!certezaDe(text,l))return da('ver_solicitud');
 }
 if(hilo==='clave'&&n<=16&&!OTRA_CLAVE.test(t)){
  if(/\b(?:google|apple|facebook)\b/.test(t))return da('con_google');
  if(/\b(?:cual|que|which|what) (?:correo|e ?mail)\b/.test(t))return sitio('correo_olvidado');
  if(NO_LLEGA.test(t)||/\b(?:donde|a cual|a que|where)\b.*\b(?:lleg\w*|mand\w*|sent|go|correo|e ?mail)\b/.test(t)||n<=9&&/\b(?:ya (?:lo |la )?(?:hice|intente|probe|puse|pedi)|sigue|igual|tried|still|same)\b/.test(t)){if(CODIGO.test(t)&&!ya(sitio('codigo')))return sitio('codigo');return ya(da('no_llega'))||ya(sitio('codigo'))?da('a_soporte'):da('no_llega');}
  if(n<=10&&(FALLA.test(t)||/\b(?:vieja|actual|anterior|de antes|tampoco|old|current|neither)\b/.test(t)))return da('no_recuerda');
  if(asiente(text))return da('clave');
 }
 if(hilo==='eliminar'&&n<=14){
  if(/\b(?:resenas?|reviews?|comentarios?|comments)\b/.test(t))return da(/\b(?:me (?:dejaron|han dejado|hicieron|pusieron|escribieron)|que tengo|mis clientes|i (?:got|have|received)|left me|my (?:clients|customers))\b/.test(t)?'resenas_mias':'resenas_al_borrar');
  if(/\b(?:arrepient\w*|deshac\w*|deshacer|recuper\w*|vuelv\w*|volver|undo|back|again|change my mind|reactiv\w*|temporal\w*|pausa|temporar\w*)\b/.test(t))return da('sin_vuelta');
  if(/\b(?:no puedo entrar|no me deja entrar|cant (?:log|sign|get) in)\b/.test(t))return da('sin_entrar');
  if((PREGUNTA.test(t)||/\?\s*$/.test(text))&&/\b(?:tod[oa]s?|borr\w*|elimin\w*|pierd\w*|pasa|mensajes|fotos|solicitudes|datos|everything|delet\w*|lose|lost|erased?|happens|data|photos|messages|requests)\b/.test(t))return da('que_se_borra');
  if(asiente(text))return sitio('eliminar_cuenta');
 }
 if(hilo==='reclamo'&&n<=16&&!ABOGADO.test(t)){
  if(DEVOLVER.test(t))return sitio('no_llego_y_cobro');
  if(!lugarSuelto(t)&&(QUE_HAGO.test(t)||/\b(?:report\w*|denunci\w*|quejar\w*|complain\w*)\b/.test(t)||ENGANO.test(t)||SE_LO_LLEVO.test(t)||PRUEBAS.test(t)||asiente(text)
   ||/^(?:(?:y|and|pero|but|es que|si|yes) )*(?:fue|era|by|it was|he|she|was|un|una|a|an|el|la|the|se|me|le|no|nunca|ya|hace|ayer|yesterday|last|from|de aqui|por|pague|i paid|contrate|i hired|never|they|ellos)\b/.test(t)&&!/\?\s*$/.test(text)))return da('reclamo_quien');
 }
 if((hilo==='cotizacion'||hilo==='cv'||hilo==='carta')&&n<=12&&!/\d{3}/.test(t)){
  const otro=(Object.keys(NOMBRA) as Documento[]).find(x=>NOMBRA[x].test(t));
  if((!otro||otro===hilo)&&(DEL_HILO.test(t)||/\?\s*$/.test(text))&&!DICTADO.test(t)&&!/\b(?:cuanto (?:le |les )?cobr\w*|hay|quien|who)\b/.test(t)){
   const que=DEL_DOCUMENTO.find(([r])=>r.test(t))?.[1];
   // «¿Cuánto cuesta un plomero?» names something else.
   /* «¿Cuánto cuesta un curso del INA?»: another thing, and not a trade with a published price. */if(que==='gratis'&&OTRO_COSTO.test(t))return {kind:'answer',text:l==='es'?'Ese costo no lo tengo verificado: confírmelo directamente con quien da el curso o hace el trámite. Lo que llevamos sigue igual; cuando quiera, sigamos.':'I have not verified that cost: confirm it directly with whoever gives the course or handles the paperwork. What we have so far is still the same; we can go on whenever you want.'};
   if(que&&!(que==='gratis'&&certezaDe(text,l)))return delDocumento(hilo,que,l,quien);
  }
  if(deDicho&&asiente(text))return delDocumento(hilo,'abrir',l,quien);
 }
 if(SU_SOLICITUD.test(t)&&/\b(?:ya no (?:me (?:sirve|interesa|hace falta)|la (?:ocupo|necesito|quiero))|(?:dont|no longer) need)\b/.test(t)&&!EN_OTRO_LADO.test(t)&&n<=14)return sitio('cerrar');
 if(BORRAR_PERFIL.test(t)&&!/\b(?:facebook|instagram|tiktok|banco|bank|google|linkedin|foto|photo)\b/.test(t)&&n<=10)return sitio('eliminar_cuenta');
 if(LO_CONSEGUI.test(t)&&SU_SOLICITUD.test(t)&&!EN_OTRO_LADO.test(t))return da('ya_consegui');
 if(busca)return null;
 if(YA_PUBLICO.test(t)&&(!/publique(?!\p{L})/iu.test(text)||CUANDO.test(t)||/\bya\b/.test(t))&&n<=12&&!EN_OTRO_LADO.test(t)&&!SIN_RESPUESTA.test(t)&&!/\?/.test(text)&&!EDITAR.test(t)&&!delSitio(text).temas.length)return da('ver_solicitud');
 if(CORREOS.test(t)&&BASTA.test(t)&&!DE_OTRO.test(t)&&n<=14)return sitio('menos_correos');
 // A first message, or one that leaves what came before.
 if(CLAVE.test(t)&&FALLA.test(t)&&!OTRA_CLAVE.test(t)&&n<=16)return da(/\b(?:correo|e ?mail|enlace|link)\b/.test(t)&&NO_LLEGA.test(t)?'no_llega':'clave');
 if(PUSO_CORREO.test(t)&&NO_LLEGA.test(t))return CODIGO.test(t)?sitio('codigo'):da('no_llega');
 if(/^(?:(?:quiero|como|puedo|i want to|how do i|can i) )*(?:report\w*|denunci\w*)\b/.test(t)&&!ABOGADO.test(t)&&ENGANO.test(t))return da('reclamo_quien');
 if((ENGANO.test(t)||SE_LO_LLEVO.test(t)||LO_CONTRATE.test(t))&&!ABOGADO.test(t)&&!/\b(?:como (?:evito|se)|how (?:do i|to) avoid|si me|if i|banco|bank|tarjeta|card|sinpe|carro|celular|casa|lote|patron|jefe|boss)\b/.test(t))return sitio('no_llego_y_cobro');
 if(!EN_OTRO_LADO.test(t)){
  if(PEDI.test(t)&&SIN_RESPUESTA.test(t))return da('sin_avance');
  if(SU_SOLICITUD.test(t)&&n<=8&&/\b(?:no (?:me )?(?:aparece|sale|la veo|la encuentro)|cant (?:see|find)|not showing|doesnt (?:show|appear))\b/.test(t))return da('ver_solicitud');
  if(SU_SOLICITUD.test(t)&&/^(?:(?:y|and|hola|hi|ok) )*(?:(?:quiero|quisiera|puedo|como|donde|how|where|can i|i want to|do i|i) )+(?:puedo |do i |can i |to )*(?:ver|veo|encuentro|esta|reviso|see|find|check)\b/.test(t)&&n<=10)return da('ver_solicitud');
 }
 return delPago(text,t,n,o);
}
/** «En Heredia», after a complaint: only where. */
const lugarSuelto=(t:string)=>/^(?:en|in) \w+(?: \w+)?$/.test(t);

function delPago(text:string,t:string,n:number,{l,quien,memoria,dichos}:{dichos:readonly string[];memoria:Memoria|null;quien:Quien;l:'es'|'en'}):Respuesta|null{
 if(n>16||NO_ES_DEL_TRABAJO.test(t))return null;
 if(COMO_PAGO.test(t)&&(temaDeContratacr(text)===null||!!memoria?.items.length&&!/\b(?:aqui|here)\b/.test(t))||GUARDA_LA_PLATA.test(t))return respuestaDelSitio('pago',l);
 if(ADELANTADO.test(t)&&!/\d/.test(t)&&!['cotizacion'].includes(hiloDe(dichos)??''))return lo('adelantado',l,quien);
 // The rest only means that with somebody in view: «¿hay garantía?» about nobody has its own answer.
 if(memoria?.tool!=='buscar_opciones'||!(PREGUNTA.test(t)||/^(?:(?:y|and|pero|but) )*(?:si|if|what if|que pasa si) /.test(t)||/\?\s*$/.test(text)))return null;
 if(GARANTIA.test(t)&&!/\b(?:en|under) (?:garantia|warranty)\b/.test(t)&&n<=10&&!/\b(?:algun[oa]?s?|cual(?:es)?|quien(?:es)?|any|which|who|one|con|with)\b/.test(t))return lo('garantia',l,quien);
 if(QUIEN_RESPONDE.test(t)&&n<=12)return lo('garantia',l,quien);
 if(DE_ESO.test(memoria.input.que??''))return null;
 if(SEGURO.test(t))return lo('seguro',l,quien);
 if(CONTRATO.test(t)&&n<=10)return lo('contrato',l,quien);
 return null;
}

/** «Sí», after a list and with nothing asked: of which one. */
export function siSinPregunta(text:string,dichos:readonly string[],m:Memoria|null,l:'es'|'en'):AsistenteReply|null{
 if(!m?.items.length||!asiente(text)||/\?|solicitud|\brequest/i.test(dichos.at(-1)??''))return null;
 const una=m.items.length===1?m.items[0]!.title:'';
 if(una)return {kind:'question',text:l==='en'?`Would you like to know more about ${una}?`:`¿Quiere saber más de ${una}?`,chips:[{label:una,text:una}]};
 return {kind:'question',text:lo('de_cual',l,{sesion:false,profesional:false}).text,chips:m.items.slice(0,5).map(x=>({label:x.title,text:x.title}))};
}

const EVENTO=/\b(?:boda|matrimonio|fiesta|evento|cumple\w*|quince ?anos|quinceanos|quinceanera|bautizo|graduacion|baby shower|aniversario|rezo|animacion|catering|dj|discomovil|payas\w*|wedding|party|event|birthday|graduation|anniversary|reception)\b/;
const MOBILIARIO=/\b(?:sillas?(?: y mesas?)?|mesas?(?: y sillas?)?|sillas? plasticas?|manteles?|manteleria|toldos?|carpas?|(?:folding )?chairs?(?: and tables?)?|tables?(?: and chairs?)?|tablecloths?|tents?|canop(?:y|ies))\b/;
/** «También ocupo sillas», for a party: they are rented. The text with that in place of the furniture, or the same one. */
export function mobiliarioDelEvento(text:string,antes:readonly string[],l:'es'|'en',/** What is on screen: more of the same is one more detail. */que=''):string{
 if(text.length>CORTO||/mobiliario|furniture rental/i.test(que))return text;
 const t=fold(text);
 if(!MOBILIARIO.test(t)||!(EVENTO.test(t)||/* Round 85: nobody rents a chair to keep it. */ /\b(?:alquil(?!o\b|amos\b)\w*|rent(?:ar|ing)?)\b/.test(t)&&!/\b(?:i|we) rent\b/.test(t)||antes.slice(-3).some(x=>EVENTO.test(fold(x))))||/\b(?:tapiz\w*|repar\w*|arregl\w*|pint\w*|barniz\w*|upholster\w*|repair\w*|fix\w*|compr\w*|buy|madera|reserv\w*|apart\w*|book\w*|restaurante?|ruedas|oficina|office|mesas? de|decor\w*|\d+ mil)\b/.test(t))return text;
 // Only the furniture and the words around it: «mesas para 40 personas, y que sirvan» says more.
 const donde=lugarEnFrase(text)?.frase??'',resto=(donde?` ${t} `.replace(` ${donde} `,' ').trim():t).replace(new RegExp(MOBILIARIO.source,'g'),' ').split(' ').filter(w=>w&&!/^(?:y|e|o|and|or|tambien|ademas|also|ocupo|ocupamos|necesito|necesitamos|busco|quiero|we|i|need|want|looking|for|las|los|la|el|unas|unos|the|some|a|un|una|de|que|alquil\w*|rent\w*|hay|donde|where|can|puedo|me|se|quien|who|para|to|too|as|well|es|is|it|its|boda|fiesta|evento|wedding|party|event|\d+|plasticas?|folding|personas|people|como|alquiler)$/.test(w));
 return resto.length>1?text:`${l==='en'?'event furniture rental':'ocupo alquiler de mobiliario'}${donde?` ${donde}`:''}`;
}
