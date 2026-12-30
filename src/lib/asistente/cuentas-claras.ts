import {letraPorLetra} from '@/lib/asistente/plegar';
import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {conCantidad,enCifras,type Renglon} from '@/lib/asistente/documento-y-montos';
/**
 * THE AMOUNTS THEY SAID, KEPT AS A BOOK (26-Dec-2026, round 56). «60 mil, me adelantó 30 mil, ¿cuánto me debe?» was not understood, and neither was a
 * discount in colones or «7 mil la hora, 5 horas». Every number of every message has to have ONE place here: a line, a discount, what was paid, a
 * quantity. If one has none, or could have two, nothing is added up. The operation always goes in sight. Rules only, pure.
 */
type L='es'|'en';
const N_G='(\\d{1,3}|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|two|three|four|five|six|seven|eight|nine|ten|twelve)';
/** Phones and dates are no amounts. «4 días» stays when nothing says it is a term: it may be what the work is charged by. */
const sinOtrosNumeros=(x:string)=>{const y=x.replace(/\+?506[\s-]?/g,' ').replace(/(?<!\d)[2-8]\d{3}[\s-]?\d{4}(?!\d)/g,' ').replace(/(?<!\d)\d{1,2}(?=\s+de (?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre))/gi,' ');
 return /\b(?:vale|v[aá]lid\w*|valga|valid|vigencia|garant[ií]a|warranty|entreg\w*|listo|ready|plazo|hasta|duro|deliver\w*)\b/i.test(y)?y.replace(/(?<!\d)\d{1,3}(?=\s*(?:d[ií]as?|semanas?|mes(?:es)?|a[nñ]os?|days?|weeks?|months?|years?)(?!\p{L}))/giu,' '):y;};
/** Same length as the text, so the positions of the numbers are good for both. */
const llano=unaVezPorTexto((x:string)=>letraPorLetra(x).replace(/\n/g,'.'));
/** Round 58: «dos apartamentos, uno en 180 mil y el otro en 210»: each of them with its price, written as the list it is. Two prices of the same thing
 *  (two quotes, two options) are not a sum, and a count that does not match is left as it was. */
const V_='[₡$]?\\s?\\d[\\d.,]*\\d(?:\\s*(?:mil|k)(?!\\p{L}))?|[₡$]?\\s?\\d(?:\\s*(?:mil|k)(?!\\p{L}))?',PREP_='(?:\\s+(?:en|a|por|de|for|at|was|is|fue|cost[oó]|sali[oó] en))?\\s+';
const REPARTE=new RegExp(`(?:(?<!\\p{L})(\\d{1,2}|dos|tres|cuatro|two|three|four)\\s+(?:[\\p{L}]+\\s*){1,3}[,:;]?\\s*)?(?<!\\p{L})(?:un[oa]|one|(?:el |la |the )?(?:primer[oa]|first(?: one)?))${PREP_}(${V_})((?:\\s*(?:,|y|and|,\\s*y|,\\s*and)\\s*(?:el |la |the )?(?:otr[oa]|other(?: one)?|another(?: one)?|segund[oa]|second(?: one)?|tercer[oa]|third(?: one)?)${PREP_}(?:${V_}))+)(?=\\s*(?:$|[,.;?!]|(?:colones|d[oó]lares|dollars|cu[aá]nto|how|y|and|en)(?!\\p{L})))`,'iu');
/** Round 59: «uno a 15 mil y los otros dos a 20»: with «a», the price of each of the others. */
const LOS_OTROS=new RegExp(`(?:(?<!\\p{L})(\\d{1,2}|dos|tres|cuatro|cinco|two|three|four|five)\\s+[\\p{L}]+\\s*[,:;]?\\s*)?(?<!\\p{L})(?:un[oa]|one)\\s+(?:a|at|for)\\s+(${V_})\\s*(?:,|y|and|,\\s*y|,\\s*and)\\s*(?:l[oa]s |the )?(?:otr[oa]s |other )(\\d|dos|tres|cuatro|two|three|four)\\s+(?:a|at)\\s+(${V_})(?=\\s*(?:$|[,.;?!]))`,'iu');
const CUANTOS_:Record<string,number>={dos:2,two:2,tres:3,three:3,cuatro:4,four:4,cinco:5,five:5};
/** Round 61: «un pastel de 20 porciones a 18 mil y uno de 40 en 32 mil»: how big each one is, and not how many there are. */
const TAMANO=/(?<!\p{L})(un[oa]?|el|la|otr[oa]|one|an?|the|another)((?:\s+(?!de\s)\p{L}+){0,2})\s+(?:de|of|for)\s+\d{1,3}\s*(?:porciones|personas|pulgadas|litros|kilos|onzas|cm|servings|people|inch(?:es)?|liters|pounds)(?=\s+(?:a|en|at|for|por|is)\s)/giu,TAMANO_2=/(?<!\p{L})(un[oa]|otr[oa]|one|another)\s+(?:de|of|for)\s+\d{1,3}(?=\s+(?:a|en|at|for|por)\s+[₡$]?\d)/giu;
const sinTamano=(x:string)=>{const y=x.replace(TAMANO,'$1$2');return y===x?x:y.replace(TAMANO_2,'$1');};
export function repartidos(x0:string):string{const x=sinTamano(x0);
 {const m=LOS_OTROS.exec(x),k=(y?:string)=>y?CUANTOS_[y.toLowerCase()]??Number(y):null;if(m&&(k(m[1])===null||k(m[1])===k(m[3])!+1)){const mil=/(?:mil|k)$/i.test(m[2]!.trim()),b=m[4]!.trim();if(!mil||!/^\d$/.test(b))return `${x.slice(0,m.index)} ${m[2]!.trim()}, ${k(m[3])} a ${mil&&/^\d{2,3}$/.test(b)?`${b} mil`:b} cada uno ${x.slice(m.index+m[0].length)}`;}}
 if(/\b(?:cotiz\w*|proformas?|presupuest\w*|propuestas?|ofertas?|opcion\w*|precios?|compar\w*|barat\w*|mejor|quotes?|offers?|options?|prices?|cheaper|better|or|o)\b/i.test(x))return x;
 const m=REPARTE.exec(x);if(!m)return x;const vs=[m[2]!,...m[3]!.matchAll(new RegExp(V_,'giu'))].map(v=>(typeof v==='string'?v:v[0]).trim()),k=({dos:2,two:2,tres:3,three:3,cuatro:4,four:4} as Record<string,number>)[(m[1]??'').toLowerCase()]??(m[1]?Number(m[1]):vs.length);if(k!==vs.length)return x;
 // «180 mil y el otro en 210»: of the same thousands.
 const mil=vs.some(v=>/(?:mil|k)$/i.test(v)),ys=vs.map(v=>mil&&/^\d{1,3}$/.test(v)?`${v} mil`:v);if(mil&&vs.some(v=>/^\d$/.test(v)))return x;
 return `${x.slice(0,m.index)} ${ys.join(' + ')} ${x.slice(m.index+m[0].length)}`;
}
const UNIDAD:[string,RegExp][]=[['hora',/^(?:horas?|hours?|hrs?|h)\b/],['dia',/^(?:dias?|days?)\b/],['noche',/^(?:noches?|nights?)\b/],['semana',/^(?:semanas?|weeks?)\b/],['persona',/^(?:personas?|people|persons?|invitad[oa]s?|guests?)\b/],['metro',/^(?:metros?(?: cuadrados?)?|m2|mts?|square meters?|meters?)\b/],['clase',/^(?:clases?|lecciones|leccion|lessons?|classes|class)\b/],['visita',/^(?:visitas?|visits?)\b/],['viaje',/^(?:viajes?|trips?)\b/],['cuarto',/^(?:cuartos?|habitacion(?:es)?|rooms?|bedrooms?)\b/],['ventana',/^(?:ventanas?|windows?)\b/],['puerta',/^(?:puertas?|doors?)\b/],['arbol',/^(?:arbol(?:es)?|palmas?|trees?)\b/],['camara',/^(?:camaras?|cameras?)\b/]];
const unidad=(x:string)=>UNIDAD.find(([,r])=>r.test(x))?.[0];
const PAGO=/\b(?:me (?:ha |han |habia )?(?:dio|dieron|dado|pago|pagaron|pagado|adelant\w*|abon\w*|deposit\w*)|(?:ya )?le (?:di|pague|adelante|abone|deposite)|(?:he|she|they|client|customer|already|has|have) (?:already |has |have )?(?:paid|gave|given)|(?:paid|gave) me|i (?:already |have )?(?:paid|gave)|(?:un |el )?(?:adelanto|anticipo|abono|deposito) (?:de|fue)|(?:a |the )?(?:deposit|down payment) (?:of|was))\b/;
/** Already received, and not agreed for later. */
const YA_PAGO=/\b(?:me (?:ha |han |habia )?(?:dio|dieron|dado|pago|pagaron|pagado|adelanto|adelantaron|abono|abonaron|deposito|depositaron)|(?:ya )?le (?:di|pague|adelante|abone|deposite)|(?:paid|gave|given)|already)\b/;
const TRAS_PAGO=/^\s*(?:colones |dolares |dollars |bucks )?(?:de (?:adelanto|anticipo|abono)|por adelantado|up ?front|already|as a deposit|deposit|down)\b/;
const REBAJA=/\b(?:rebaj\w*|descuent\w*|menos|quit\w*|discount|less|minus|take|knock|rest\w*)\b/,TRAS_REBAJA=/^\s*(?:%|por ?ciento|percent)?\s*(?:colones |dolares |dollars? |bucks )?(?:menos|de (?:descuento|rebaja)|off|less|discount)\b/;
const RARO=/\b(?:presupuesto|budget|maximo|hasta|up to|entre|between|o sea|al mes|per month|otr[oa]s?|another|other|mas o menos|como unos|about|around|casi|almost|equivoque|en vez|instead|diferencia|difference|propina|tip|cambio de|tipo de cambio|exchange|antes (?:cobraba|era)|normalmente|usually|cuota|incluy\w*|incluid\w*|including|included|de (?:los|las|esos|esas) (?:cuales )?|of which|gast\w*|(?:me|nos) cost\w*|spent|cost me|ganan\w*|profit|prestamo|loan|salario|salary|iva incluido|sin iva|si fuera\w*|si \w+|if|opcional|optional|(?:de |en )(?:la )?notas?|no l[oa]s? sum\w*|dont (?:add|include|count)|pong\w*|cambi\w*|dejel\w*|change|set it|make it|suba|baje|o (?:a )?\d|or \d)\b/;
const AJENA=/\b(?:(?:me|nos) (?:pide\w*|cobr\w*|cotiz\w*|esta\w* (?:cobrando|pidiendo))|(?:quoted|charging|charged|charges|asking) (?:me|us)|wants to charge me|(?:hes|shes|he|she|they) (?:asks?|wants?|charges?))\b/;
const MIO=/\b(?:le (?:cobr\w*|hice|vendi)|cobr(?:o|e|ar\w*)|trabaje|(?:pinte|instale|repare|arregle|lave|limpie|corte|chapee|coloque|monte|hicimos|pintamos|instalamos)|i (?:painted|installed|fixed|cleaned|built|repaired|sewed)|me (?:debe\w*|adelant\w*|abon\w*|dio|dieron|pago|pagaron)|i (?:charge\w*|did|worked|sold)|owes?|vendi|(?:paid|gave) me)\b/;
const IVA=/\b(?:iva|impuestos? de ventas?|vat|(?:sales )?tax)\b/,NO_IVA=/\b(?:sin|no|not|dont|quit\w*|remove|skip|without|ya|inclu\w*|exent\w*|before)\b(?: \w+){0,4} (?:iva|tax|vat)\b|\b(?:iva|tax|vat)\b(?: \w+){0,3} (?:incl\w*|exent\w*|aparte)\b|\b(?:que es|what is) (?:el |the )?(?:iva|vat|tax)\b/;
const FIN='(?: (?:en|al|total|todo|eso|ahora|ya|final|entonces|a|pagar|cobrar|it|that|now|all|together|in|then|altogether|everything|the|please|por|favor))*$';
const TOTAL=new RegExp(`\\b(?:(?:cuanto|en cuanto|a cuanto|q|que) (?:me |le |se |nos |todo |seria |el )*(?:da|es|seria|sale|saldria|suma|sumaria|queda|quedaria|quedan|son|serian|total|va|van|vamos|llevo|llevamos)${FIN}|(?:^|y |and |so |ok )(?:how much|cuanto) (?:now|then|in total|ahora|entonces|en total)$|cual (?:es|seria) el total|(?:^|y |and |ok |el |the )total${FIN}|total de todo|cuanto (?:le |les )?(?:cobro|tengo que cobrar(?:le|les)?)${FIN}|whats the (?:(?:new|final|grand) )?(?:total|final|price)(?: price| amount| total)?|(?:cual|cuanto) (?:es|seria|queda) (?:el |de )?(?:final|precio final|total final)|how much (?:is|would|does|will) (?:that|it|this|all|the total|everything)(?: be| come to| add up to| cost)?${FIN}|add (?:it|that|them) (?:all )?up|sume(?:l[oa]s?)?|haga la suma|what does (?:it|that) (?:come|add) (?:up )?to)`);
const SALDO=/\b(?:cuanto (?:es lo que )?(?:me |le |les |nos |todavia |aun )*(?:falta\w*|deb(?:e|en|o|emos)|queda\w* (?:debiendo|pendiente|por (?:pagar|cobrar))|resta)|(?:cual es )?el saldo|how much (?:(?:more )?(?:does|do|is|will) )?(?:he|she|they|i|we|the client|the customer)? ?(?:still )?(?:owes?|left|remaining)|how much is (?:still )?(?:left|due|missing|remaining)|whats (?:still )?(?:left|due|the balance|owed)|the balance)\b/;
/** «A third up front». */
const TERCIO=/\b(?:un tercio|(?:la |una )?tercera parte|(?:a|one) third)\b/;
const ADELANTO=/\b(?:adelant\w*|anticipo|antes|up ?front|deposit|down payment|first|primero|para empezar|to start)\b/,MITAD=/\b(?:la mitad|half)\b/;
/** Something said before may not be so any more, and it is not said which amount: nothing is added up. */
const CAMBIA=/\b(?:quit\w*|saqu\w*|sac(?:o|ar\w*|a)|elimin\w*|borr\w*|cambi\w*|cancel\w*|descart\w*|ya no|no va\w*|no lleva\w*|no quier\w*|no hac\w*|no incluy\w*|remove|drop|skip|leave out|take out|scratch|forget|sin (?:l[oa]s?|el)|without|menos (?:l[oa]s?|el)|minus the|except|(?:pone|ponen|pondra|trae|traen|compra|compran|consigue|paga|pagan|provides?|supply|supplies|brings?|buys?|pays? for|covers?|has) (?:\w+ ){0,3}(?:el|la|cliente|ell[oa]s?|senora?|materials?|materiales|own|client|customer|paint|pintura)|(?:el|la|los|the) (?:cliente|client|customer|senora?|duen[oa]) (?:l[oa]s? )?(?:pone|trae|compra|consigue|da|provides?|supplies|brings?|buys?|has|is (?:buying|bringing|providing))|(?:client|customer|he|she|they) (?:will |is |are )?(?:provid\w*|supply\w*|bring\w*|buy\w*)|no (?:es|era|son|eran)|wrong|mistake|equivo\w*)\b/;
const QUITA_LINEA=/^(?:(?:y|and|pero|but|ok|mejor|entonces|then|perdon|sorry) )*(?:quit(?:e|ele|eme|emos|emosle)|saque(?:le|mos)?|elimine|borre|sin|remove|take out|drop|skip|without|leave out) (?:el |la |l[oa]s |the )?([a-z]{4,})(?: de [a-z]+)?$/;
/** An amount that takes the place of another one. */
const CORRIGE=/^(?:(?:ay|ah|uy|ok|bueno|oh) )?(?:no|nop|perdon|disculpe|mejor|digo|corrijo|sorry|actually|wait|oops|nope)\b|\b(?:mejor|perdon|digo|corrijo|corrij\w*|en realidad|actually|rather|i mean|make that|sorry|queda en|quedo en|dejemos\w*|dejamos\w*|lowered|subi\w*|baj(?:o|e|amos|emos))\b/;
/** Money that came in some way, or a price for all of it: not one more line. */
const NO_LINEA=/\b(?:i got|got (?:me )?[$\d]|received|recib\w*|sinpe|transf\w*|efectivo|cash|card|tarjeta|vuelto|saldo|balance|debia|debe)\b/,DE_TODO=/\b(?:precio|price|dej\w*|call it|even|redond\w*|round\w*|todo|tod[oa]s|total|all|everything|cerr\w*|acord\w*|deal|agreed|final|completo|en vez|solo|only|just|qued\w*|vale todo|let\w* (?:do|say))\b/;
/** Of one line only, and which one is not known here. */
const DE_PARTE=/\b(?:sol[oa]|solamente|nada mas|only|just)\b|\b(?:descuento|rebaja|menos|discount|off) (?:en|sobre|a|on|the|of|for) (?!(?:the |el |la )?(?:total|tod[oa]|everything|all|whole)\b)/;
const DE_UNO=/\b(un[oa]?|one|dos|two|\d{1,2}) (?:\w+ ){0,4}?(?:gratis|free|regalad[oa]s?|de regalo|on the house)\b/,SIN_COBRO=/\b(?:gratis|free|regal\w*|de regalo|on the house|cortesia|de gratis|(?:no|sin) (?:se )?(?:l[oa]s? |le )*(?:cobr\w*|charg\w*)|(?:not|wont|dont|no) charg\w*|no charge)\b/,NUM1:Record<string,number>={un:1,uno:1,una:1,one:1,dos:2,two:2};
/** «El descuento es sobre todo»: also of what was added after it. */
const REBAJA_TODO=/\b(?:a|en|de|sobre|on|off|for) (?:tod[oa](?!s? (?:el |la )?(?:mes|dia))|el total|(?:the )?(?:total|everything|all|whole))\b|\b(?:descuento|rebaja|discount) (?:general|total)\b/,DEL_DESCUENTO=/\b(?:descuento|rebaja|discount|off|por ?ciento|percent)\b|%/;
/** Round 62: «al final devolvieron 3», «they sent back 5», «una no la lavo»: fewer of what was counted. «Me cancelaron» is to be paid, so it is not here. */
const DE_MENOS=new RegExp(`\\b(?:(?:devolvi\\w*|regresaron|returned|sent back|gave back|brought back|took back|no (?:l[oa]s? |me |se )?(?:quisieron|quiso|quieren?|llevaron|llevo|llevan|entregue|entrego)|(?:didnt|dont|wont) (?:want|take|deliver)) (?:me |l[oa]s |the )?(?:${N_G}|un[oa]|one)|(?:${N_G}|un[oa]|one)(?: de (?:ell[oa]s|es[oa]s)| of them)? (?:(?:al final )?(?:no (?:l[oa]s? |se |me )?(?!(?:es|son|se|tengo|hay|incluy\\w*)\\b)[a-z]{3,}|(?:l[oa]s? )?devolvi\\w*)|(?:came|went|were sent|was sent) back|(?:was|were) returned))\\b`);
const cuantosSon=(x?:string)=>x?NUM_G[x]??Number(x):1;
/** What a price «per door» is for: the installation, the paint. */
const palabrasPara=(x:string)=>llano(x).split(/[^a-z]+/).filter(w=>w.length>3&&!/^(?:cada|para|cobr\w*|colones|dolares|dollars?|with|plus|como|esta|este|that|this|each|serian|tambien|also|mejor|digo|perdon|adelant\w*|rebaj\w*|descuent\w*|menos|pues|entonces|luego|ademas)$/.test(w));
/** What a line is of. */
const palabrasDe=(x:string)=>llano(x).split(/[^a-z]+/).filter(w=>w.length>3&&!/^(?:cada|unidad|para|cobr\w*|colones|dolares|dollars?|trabajo|hacer|hice|vendi|charge|sold|with|plus|quiero|senor\w*|cliente|client|como|esta|este|that|this|each|hagame|cotizacion|quote|worked|trabaje|horas?|hours?|dias?|metros?|personas?|instal\w*|pint(?:ar|arle)|serian|tambien|also|piezas?)$/.test(w)).map(w=>w.slice(0,5));
/** Round 64: «pintura 120 dólares, mano de obra 300, transporte 25»: every piece is a thing with its price, so it is told and not looked for. */
const PIEZA=/^(?:(?:y|and|mas|plus|son|seria\w*|hola|buenas) )*(?:(?:the|el|la|los|las) )?(?:\d{1,3} )?(?!(?:busco|ocupo|necesito|quiero|need|want|looking|cuanto|how|somos|me|le|les|they|he|she)\b)[a-z]{3,}(?: [a-z]+){0,4}?(?: (?:a|at|en|por|for|es|son|is|de))? [₡$]? ?\d[\d.,]*(?: ?(?:mil|k))?(?: (?:colones|dolares|dollars?|bucks|usd))?(?: (?:cada un[oa]|each|c u|la unidad))?$/;
export const listaDePrecios=(x:string):boolean=>{const ps=llano(x).replace(/['’]/g,'').replace(/[.\s]+$/,'').split(/\s*[;\n]\s*|,\s+|\s+(?:y|and|mas|plus|\+)\s+(?=(?:(?:the|el|la|los|las) )?(?:\d{1,3} )?[a-z])/).map(y=>y.trim()).filter(Boolean);return ps.length>=2&&!/[?¿]/.test(x)&&/* «Las sillas a 3500»: of each one, and how many was said before. */!ps.some(y=>/^(?:l[oa]s|the) [a-z]+s (?:a|at|en|son) /.test(y))&&ps.every(y=>PIEZA.test(y))&&(ps.length>2||/[₡$]|\b(?:mil|colones|dolares|dollars?)\b|\d{4}/.test(llano(x)));};
/** Round 64: overtime told by how it is paid («6 horas extra a tiempo y medio»), with the hour they gave before. */
const EXTRAS=/(?<!\p{L})(\d{1,3})\s+(?:horas?\s+extras?|extra\s+hours?|(?:hours?\s+(?:of\s+)?)?overtime(?:\s+hours?)?)(?:\s+(?:a|at|son|al|pagadas?\s+a))?\s+(tiempo\s+y\s+medio|time\s+and\s+a\s+half|doble|double(?:\s+time)?|1[.,]5)(?!\p{L})/iu,HORA_A=/(?<!\p{L})\d{1,3}\s+(?:horas?|hours?|hrs?)\s+(?:a|at|de)\s+([₡$]?)\s?(\d[\d.,]*)\s*(mil|k)?/iu;
export function conExtras(xs:readonly string[]):string[]{
 let hora:{v:number;dol:boolean}|null=null;
 return xs.map(x=>{const h=HORA_A.exec(x);if(h){const n=numerosDichos(`${h[2]}${h[3]?` ${h[3]}`:''}`)[0];if(n)hora={v:n.valores[0]!,dol:!!h[1]||/\b(?:d[oó]lares|dollars?|usd)\b/i.test(x)};}const e=hora&&EXTRAS.exec(x);if(!e||!hora)return x;const v=hora.v*(/^(?:doble|double)/i.test(e[2]!)?2:1.5);return x.replace(EXTRAS,`${e[1]} extras a ${hora.dol?`$${v}`:Math.round(v)} cada una`);});
}
export type Libro={renglones:Renglon[];dolares:boolean;/** In the order they were said. */rebajas:{valor:number;pct:boolean}[];/** There were lines already when the percent off was said: what comes after it is not discounted. */rebajaDicha?:boolean;pagado:number;/** «Me dieron la mitad». */pagoPct:number;iva:boolean;adelanto:number|null;/** Who writes is the one who pays. */ajena:boolean;/** The last message put something in. */movio:boolean;/** The last message took a whole line out. */quito?:boolean;/** The last message gave another price to one line, or took some of them back. */cambio?:boolean;/** How many were given back. */devueltos?:number;movioAdelanto:boolean;/** Received, and not agreed for later. */yaPagado:boolean;/** «La instalación va aparte», with no amount: it is said that the sum does not have it. */aparte?:string|null;tarifa:{precio:number;unidad:string}|null;suelta:{cantidad:number;unidad:string}|null;/** «30 mil por dos sillas»: read as the price of the two together, and it is said. */juntos?:{precio:number;dicho:string}[]};
/** The book of these messages, or null when one number of them cannot be placed with certainty. `false` = there is no amount. */
export function libroDe(mensajes:readonly string[],/** What the last sum already had (deLaCuentaDicha). */base?:Partial<Libro>|null,/** The words of the lines that are already in it. */yaDichas:readonly string[]=[]):Libro|null|false{
 const b:Libro={renglones:[],dolares:false,rebajas:[],pagado:0,pagoPct:0,iva:false,adelanto:null,ajena:false,movio:false,movioAdelanto:false,yaPagado:false,tarifa:null,suelta:null,...base,juntos:[]};let hay=!!base,colones=false;const vistas=new Set<string>(yaDichas);
 const enDolares=!!base?.dolares||mensajes.some(x=>/\$|\b(?:dolares|dollars?|usd|bucks)\b/i.test(llano(x)));
 for(const m0 of mensajes){const m=repartidos(m0)/* «Sume las dos»: how many lines there are is no amount. */.replace(/^(\W*(?:(?:ok|y|bueno)\W+)?sum\p{L}+\s+(?:l[oa]s|tod[oa]s l[oa]s))\s+(?:dos|tres|cuatro|\d)(?=\W*$)/iu,'$1');
  const texto=sinOtrosNumeros(m).replace(/[¿¡]/g,' ').replace(/\b(?:they|he|she|the client|the customer) (?:wants?|asked for) (?:it |me )?(?:cheaper|a discount|a lower price)(?:\s*[,.]|\s+(?:so|and))\s*/gi,' ').replace(/(?<!\p{L})(?:me pid(?:e|en|i[oó]|ieron)|(?:lo |la )?quieren?) (?:un descuento|una rebaja|m[aá]s barato)(?:\s*[,.]|\s+y)\s*/giu,' '),t=llano(texto),f=t.replace(/['’]/g,'').replace(/[^a-z0-9%₡$]+/g,' ').trim();b.movio=false;b.quito=false;b.cambio=false;b.movioAdelanto=false;let eraAparte=false;
  if(IVA.test(f)&&!NO_IVA.test(f)){b.iva=true;b.movio=true;}else if(NO_IVA.test(f))b.iva=false;
  // By the month, or something said not to be added: what is the total of that?
  if(/\b(?:mensual\w*|al mes|por mes|cada mes|monthly|(?:per|a|each) month|primer precio|first price|no l[oa]s? sum\w*|dont add (?:it|that|them))\b/.test(f)&&!IVA.test(f))return null;
  {const ap=/\b(?:sin (?:contar )?|con |y |mas )?(?:la |el |los |las )?((?!(?:va|van|es|son|cobro|cada|una|uno|todo|eso)\b)[a-z]{5,14}(?: de [a-z]{4,12})?) (?:va |van |es |son |se cobra |la cobro |lo cobro )?aparte\b/.exec(f);if(/\baparte\b/.test(f)&&!IVA.test(f)&&!numerosDichos(texto).some(n=>n.monto)){if(ap&&hay&&f.split(' ').length<=8){b.aparte=ap[1]!;b.movio=true;continue;}}else if(/\baparte\b/.test(f)&&!IVA.test(f)){/* «Aparte en 30 mil»: one more line, with its amount. */const conMonto=/\baparte\b\W*(?:en |a |por |son |de |cuesta |vale |cobro )?(?:otros )?[₡$]?\s?\d/.test(t)||/\d(?: ?mil| ?k)?(?: colones| dolares| dollars)? aparte\W*$/.test(t.trim());if(!ap&&!conMonto)return null;if(!conMonto)b.aparte=ap![1]!;}else if(b.aparte&&f.includes(b.aparte.slice(0,6))&&numerosDichos(texto).some(n=>n.monto)){b.aparte=null;eraAparte=true;}}
  const ns=numerosDichos(texto).filter(n=>!/^(?:un[oa]?|an?|one)$/.test(t.slice(n.index,n.end).trim())&&!(/^ciento$/.test(t.slice(n.index,n.end).trim())&&/\bpor\s*$/.test(t.slice(0,n.index)))&&!(IVA.test(f)&&n.valores[0]===13&&/^\s*(?:%|por ?ciento|percent|(?:de |del |of )?(?:el )?(?:iva|impuesto|vat|tax))/.test(t.slice(n.end)))).map(n=>/* «$120, 3 doors»: the comma is not of the number. */({...n,end:n.index+t.slice(n.index,n.end).replace(/[\s,;.]+$/,'').length}));
  // Round 62: fewer of the only thing that is counted, or of the one they name.
  {const m=hay&&!ns.some(n=>n.monto)&&!/[₡$]/.test(t)&&ns.length<2?DE_MENOS.exec(f):null;if(m){const k=cuantosSon(m.slice(1).find(Boolean)),con=b.renglones.filter(r=>r.contado&&!r.gratis),suyas=con.filter(r=>r.cosa?.some(c=>f.split(' ').some(w=>w.length>3&&w.slice(0,4)===c.slice(0,4)))),x=suyas.length===1?suyas[0]:con.length===1&&!suyas.length?con[0]:null;if(!x||!Number.isInteger(k)||k>=x.cantidad)return null;b.renglones=b.renglones.map(r=>r===x?{...r,cantidad:r.cantidad-k}:r);b.devueltos=(b.devueltos??0)+k;b.movio=true;b.cambio=true;continue;}}
  // «Mejor el portón en 50»: another price for the only line with that name, of the same thousands.
  if(hay&&ns.length===1&&ns[0]!.valores.length===1&&CORRIGE.test(f)&&!REBAJA.test(f)&&!PAGO.test(f)&&!SALDO.test(f)&&!IVA.test(f)&&!b.rebajas.length&&!/^\s*(?:%|por ?ciento|percent)/.test(t.slice(ns[0]!.end))&&/(?:^|\s)(?:en|a|por|at|for|to|es|son|is|its)\s*[₡$]?\s*$/.test(t.slice(0,ns[0]!.index))&&/^\s*(?:mil|k|colones|dolares|dollars?|bucks|usd)?\s*(?:$|[,.;!])/.test(t.slice(ns[0]!.end))){
   const n=ns[0]!,ws=palabrasDe(t.slice(0,n.index)),con=b.renglones.filter(r=>r.cosa?.some(c=>ws.includes(c.slice(0,5))));
   if(con.length===1){const v0=n.valores[0]!,v=!enDolares&&!n.monto&&v0>=10&&v0<1000&&con[0]!.precio>=1000?v0*1000:v0;if(!(v>0)||!enDolares&&v<100)return null;b.renglones=b.renglones.map(r=>r===con[0]?{...r,precio:v}:r);b.movio=true;b.cambio=true;continue;}
  }
  const gratis=DE_UNO.exec(f),enLista=listaDePrecios(m);
  // Something is not charged, and which one or how many is not understood: never added up as if it were.
  if(!gratis&&SIN_COBRO.test(f)&&!IVA.test(f)&&(hay||ns.length))return null;const otroPago=/^\s*(?:y |and )?(?:despues|luego|then|later|otros?|hoy|ayer)?\s*(?:otros? )?[₡$]?\s*$/,suyas:string[]=[];let pagoAntes=false;
  if(!ns.length&&!gratis){if(b.renglones.some(r=>r.tras)&&REBAJA_TODO.test(f)&&DEL_DESCUENTO.test(f)&&!/\b(?:no|not|isnt)\b/.test(f)){b.renglones=b.renglones.map(({tras:_t,...r})=>r);b.movio=true;continue;}if(MITAD.test(f)&&PAGO.test(f)&&hay){if(b.pagado||b.pagoPct)return null;if(YA_PAGO.test(f)){b.pagoPct=50;b.yaPagado=true;}else{b.adelanto=50;b.movioAdelanto=true;}b.movio=true;continue;}if((MITAD.test(f)||TERCIO.test(f))&&ADELANTO.test(f)&&!YA_PAGO.test(f)){b.adelanto=TERCIO.test(f)?100/3:50;b.movio=true;b.movioAdelanto=true;}/* Round 61: «quite los materiales», the only line with that name. */const fuera=QUITA_LINEA.exec(f)?.[1],suyo=fuera?b.renglones.filter(r=>r.cosa?.some(k=>k.slice(0,5)===fuera.slice(0,5))):[];if(suyo.length===1&&b.renglones.length>1&&!b.rebajas.length&&!b.pagado){b.renglones=b.renglones.filter(r=>r!==suyo[0]);for(const k of suyo[0]!.cosa!)vistas.delete(k.slice(0,5));b.movio=true;b.quito=true;continue;}
   if(hay&&CAMBIA.test(f)&&!IVA.test(f))return null;continue;}
  const esPct=(n:typeof ns[number])=>/^\s*(?:%|por ?ciento|percent)/.test(t.slice(n.end));
  const tras=(i:number)=>t.slice(ns[i]!.end,ns[i+1]?.index??t.length),corta=(x:string)=>x.split(/[,;:?!]|\.(?!\d)| (?:y|and|mas|plus|pero|but) /)[0]!,moneda=/^\s*(?:colones|dolares|dollars?|usd|bucks|cols)\b\s*/;
  const antesDe=(i:number)=>t.slice(i?ns[i-1]!.end:0,ns[i]!.index).split(/[,;:?!]|\.(?!\d)|(?:^| )(?:y|and|mas|plus|pero|but)(?= )/).at(-1)!;
  const plata=(i:number)=>{const n=ns[i]!;if(esPct(n))return false;const a=t.slice(0,n.index),d=t.slice(n.end);if(!enDolares)return n.monto||/* «6 refrescos a 800»: a price, with how many before it. */n.valores[0]!>=100&&i>0&&!ns[i-1]!.monto&&/^\s*[a-z]{4,}(?: [a-z]+)?\s+a\s*$/.test(t.slice(ns[i-1]!.end,n.index))&&/^\s*(?:$|[,.;?!]|(?:cada|colones|y|mas)\b)/.test(d);if(/\$\s*$/.test(a)||/^\s*(?:dolares|dollars?|usd|bucks)\b/.test(d))return true;if(enLista&&/[a-z]\s*$/.test(a)&&/^\s*(?:$|[,.;]|(?:y|and|mas|plus)\b)/.test(d))return true;if(!hay&&!ns.some((x,j)=>j!==i&&/\$\s*$|^\s*(?:dolares|dollars?|usd|bucks)\b/.test(j<i?t.slice(x.end):t.slice(0,x.index))||/\$\s*$/.test(t.slice(0,x.index))||/^\s*(?:dolares|dollars?|usd|bucks)\b/.test(t.slice(x.end))))return false;
   if(unidad(d.trim()))return false;return hay&&ns.length===1&&/^(?:(?:and|plus|y|mas) )*(?:the|a|an|el|la|my) (?:[a-z]+ ){1,2}(?:is|was|are|were|for|at|es|a|en)\s*$/.test(a.trimStart())&&/^\s*[.!]?\s*$/.test(d)||(/(?:^|\s)(?:plus|mas|at|me|charge|delivery|flete|envio|materials?|materiales|labor|(?:take|knock|taking) off|rebajo|less|minus)\s*$/.test(a)&&/^\s*(?:$|[,.;]|(?:for|in|of|per|each|apiece|an|por|cada|and|y|already|off|flat|now)\b)/.test(d))||/(?:^|[\s,])(?:and|plus|y|mas|,)\s+(?:a|an|the|one|un|una|el|la)\s+(?:[a-z]+\s+){1,2}(?:for|at|en|por|a|is)\s*$/.test(a)&&/^\s*(?:$|[,.;?!])/.test(d)||/(?:^|\s)(?:and|y)\s*$/.test(a)&&/^\s*(?:for|por) (?:the|a|an|el|la|un|una) /.test(d)||/^\s*(?:each|apiece|cada un[oa]|an? (?:hour|day)|per|off|less|already|up ?front|flat)\b/.test(d);};
  // «48 mil con 10 % menos, más mil del express»: the lines said after the discount do not have it, unless it is «of everything».
  const posPct=ns.find((n,i)=>esPct(n)&&(REBAJA.test(antesDe(i))||TRAS_REBAJA.test(corta(tras(i)))))?.index,eraDicha=!!b.rebajaDicha&&b.rebajas.some(x=>x.pct);let van=b.renglones.length,antesDelPct=van>0;
  const sella=(pos:number)=>{for(;van<b.renglones.length;van++){if(posPct===undefined||pos<posPct)antesDelPct=true;if(eraDicha||posPct!==undefined&&pos>posPct&&antesDelPct)b.renglones[van]={...b.renglones[van]!,tras:true};}};
  const usados=new Set<number>();let puso=false;
  if(ns.some((n,i)=>plata(i))){
   if(RARO.test(f.replace(/^(?:(?:y|and|pero|but|ok) )?(?:si|what if|if) (?:yo |i )?(?=(?:l[eo]s? |se l[oa] )?(?:rebaj\w*|descuent\w*|hago (?:un |una )?(?:descuento|rebaja)|take|knock|give))/,''))||/\b(?:cuanto|how much) (?:cuesta|cobran|vale|does|do)\b/.test(f)&&!SALDO.test(f)&&!TOTAL.test(f))return null;
   if(NO_LINEA.test(f)&&!SALDO.test(f)&&!PAGO.test(f)||/\bi got\b/.test(f))return null;
   if(hay&&DE_TODO.test(f.replace(new RegExp(TOTAL.source,'g'),' '))&&!PAGO.test(f)&&!REBAJA.test(f)&&!SALDO.test(f))return null;
   if(hay&&(CORRIGE.test(f)||CAMBIA.test(f)&&!REBAJA.test(f)))return null;
   if(AJENA.test(f)){if(hay)return null;b.ajena=true;}
   if(enDolares&&/\b(?:mil|colones)\b|₡/.test(t))return null;if(/\b(?:mil|colones)\b|₡/.test(t))colones=true;if(colones&&enDolares)return null;
  }
  for(let i=0;i<ns.length;i++){
   if(i)sella(ns[i-1]!.index);const n=ns[i]!;if(!plata(i))continue;if(n.valores.length>1)return null;
   const v=n.valores[0]!,pre=antesDe(i),resto=corta(tras(i)).replace(moneda,' ').trim(),toda=corta(tras(i));if(!(v>0))return null;
   usados.add(i);puso=true;
   // «10 mil menos solo en la instalación»: of a part.
   if((REBAJA.test(pre)||TRAS_REBAJA.test(toda))&&DE_PARTE.test(f))return null;
   if(PAGO.test(pre)||TRAS_PAGO.test(toda)||pagoAntes&&otroPago.test(t.slice(ns[i-1]!.end,n.index).replace(/^\s*(?:colones|dolares|dollars?|bucks)\b/,''))){if(REBAJA.test(pre)||b.pagoPct)return null;const ya=pagoAntes?b.yaPagado:YA_PAGO.test(`${pre} ${toda}`)&&!/\b(?:tiene que|debe|deberia|has to|must|should|would|quiero que)\b/.test(pre);if(b.pagado&&b.yaPagado!==ya)return null;b.yaPagado=ya;b.pagado+=v;pagoAntes=true;continue;}
   // Another amount in the message of a payment: of what is it?
   if(pagoAntes||/\b(?:falta\w*|left|remaining|queda\w*)\b/.test(pre)||b.renglones.length&&!eraAparte&&/(?:\b(?:son|serian|seria|total|da|es|equals?|thats|its)|=)\s*[₡$]?\s*$/.test(pre)||/^(?:en total|total|in total)\b/.test(resto)&&b.renglones.length)return null;
   if(REBAJA.test(pre)||TRAS_REBAJA.test(toda)){if(!hay&&!b.renglones.length||b.rebajas.length)return null;b.rebajas.push({valor:v,pct:false});continue;}
   // Round 58: «y la instalación, 20 mil por puerta», after «3 puertas a 45 mil»: as many as those, when only one line has that name and it says what it is for.
   {const w=/^(?:por|per|a la|al|la|el|cada|each|every)\s+(?:cada )?([a-z]{4,})\s*$/.exec(resto)?.[1]??/\b(?:por|per|cada|each)\s+([a-z]{4,})\s*(?:a|en|at|son|es)?\s*[₡$]?\s*$/.exec(pre)?.[1],con=w?b.renglones.filter(r=>r.contado&&!r.gratis&&r.cosa?.some(k=>k.slice(0,5)===w.slice(0,5))):[],otra=palabrasPara(pre).filter(x=>x.slice(0,5)!==w?.slice(0,5));
    if(w&&con.length===1&&otra.length&&!vistas.has(`+${otra[0]}`)&&!ns.some((x,j)=>j!==i&&!plata(j)&&!esPct(x))){vistas.add(`+${otra[0]}`);b.renglones.push({cantidad:con[0]!.cantidad,precio:v,contado:true,cosa:[otra[0]!]});continue;}}
   // The same thing with an amount again: a repeated line or a corrected one, and it is not added twice.
   {const jj=i-1,delante=jj>=0&&!plata(jj)&&!usados.has(jj)?`${antesDe(jj)} ${t.slice(ns[jj]!.end,n.index)}`:'';/* «La puerta a 45 mil», with the first lines out of sight: a new one, or a new price? */if(base&&!delante&&/^\s*(?:y |and )?(?:la|el|l[oa]s|the)\s+[a-z ]+\s(?:a|at|es|is|en)\s*[₡$]?\s*$/.test(pre)&&!/\b(?:mano de obra|labor)\b/.test(pre))return null;const ws=palabrasDe(`${delante} ${pre} ${resto}`);if(ws.some(w=>vistas.has(w)))return null;suyas.push(...ws);}
   const u=unidad(resto.replace(/^(?:la|el|al|por|cada|an?|per|each|every|the|\/)\s+(?:cada |the )?/,''));
   if(u&&/^(?:la|el|al|por|cada|an?|per|each|every|\/)\b/.test(resto)){
    if(b.tarifa||/ (?:por|per|al|a|each|cada) (?:cada )?(?:hora|dia|persona|semana|mes|hour|day|person|week|month|noche|night|metro)\b/.test(resto.slice(3)))return null;
    const k=ns.findIndex((x,j)=>!usados.has(j)&&!plata(j)&&!esPct(x)&&unidad(t.slice(x.end).trim())===u);
    if(k>=0){usados.add(k);b.renglones.push({cantidad:ns[k]!.valores.at(-1)!,precio:v,contado:true,cosa:[u]});}
    else if(b.suelta?.unidad===u){b.renglones.push({cantidad:b.suelta.cantidad,precio:v,contado:true,cosa:[u]});b.suelta=null;}
    else b.tarifa={precio:v,unidad:u};
    continue;
   }
   const cada=/^(?:cada (?:un[oa]|\w+)|c\s?\/\s?u|each|apiece|la unidad|por unidad)\b/.test(resto),j=i-1,previo=j>=0&&!usados.has(j)&&!plata(j)&&!esPct(ns[j]!)?ns[j]!:null,medio=previo?t.slice(previo.end,n.index):'';
   const junto=!!previo&&!/[,;.]| (?:y|and|mas|plus) /.test(medio)&&medio.trim().split(/\s+/).length<=6;
   if(junto){
    if(previo!.valores.length>1||!Number.isInteger(previo!.valores[0]!))return null;
    const cosa=medio.split(/[^a-z]+/).filter(w=>w.length>3);
    if(cada||/(?:^|\s)(?:a|at|@|de a)\s*[₡$]?\s*$/.test(medio)&&!/^(?:en total|total|tod[oa]s|por tod[oa]s|for (?:all|both))\b/.test(resto)){usados.add(j);b.renglones.push({cantidad:previo!.valores[0]!,precio:v,contado:true,cosa});continue;}
    return null;
   }
   // «Cada cámara 38 mil», «20 mil por cámara»: how many are there?
   if(cada||/\b(?:cada|each|every|por|per)\s+[a-z]+\s*[₡$]?\s*$/.test(pre)||/^(?:per|each|every|cada) /.test(resto)||/^por [a-z]+$/.test(resto)&&!/^por (?:\w+[aei]r(?:l[oa]s?|le)?|ir|tod[oa]s?|eso|mano|materiales|transporte|limpieza|pintura|ambos|ambas|adelantado)$/.test(resto))return null;
   // Said by a unit and by another («por persona por día»).
   // «The two chairs for 40», «por las 3 puertas»: one amount for all of them.
   const k=i+1;if(k<ns.length&&!plata(k)&&!esPct(ns[k]!)&&!/[,;.]| (?:y|and|mas|plus) /.test(tras(i))){if(/^\s*(?:colones |dolares |dollars )?(?:por|for) (?:l[oa]s|the|all|tod[oa]s l[oa]s)\s*$/.test(tras(i)))usados.add(k);else{
     // Round 57: «30 mil por dos sillas» is what the two cost together; how it was read goes under the sum. Never with a unit («por 2 días», «por 3 horas»).
     const dice=/^\s*([a-z]+)(?: |$)/.exec(corta(t.slice(ns[k]!.end)))?.[1];if(!/^\s*(?:colones |dolares |dollars )?(?:por|for)\s*$/.test(tras(i))||ns[k]!.valores.length!==1||!(ns[k]!.valores[0]!>1)||!dice||dice.length<4||unidad(dice)||/\b(?:cada|each|c\/u|per|apiece|un[oa]s?)\b/.test(t.slice(ns[k]!.end))||ns[k+1]&&!plata(k+1)&&!/[,;.]| (?:y|and|mas|plus) /.test(tras(k)))return null;
     usados.add(k);b.juntos!.push({precio:v,dicho:t.slice(ns[k]!.index,ns[k]!.end).trim()+' '+dice});}}
   b.renglones.push({cantidad:1,precio:v,contado:false,cosa:palabrasDe(`${pre} ${resto}`)});
  }
  if(ns.length)sella(ns.at(-1)!.index);
  for(let i=0;i<ns.length;i++){
   if(usados.has(i))continue;const n=ns[i]!,v=n.valores.at(-1)!,pre=antesDe(i),d=t.slice(n.end);
   if(esPct(n)){
    if(!(v>0&&v<=100))return null;const toda=corta(tras(i));
    if((REBAJA.test(pre)||TRAS_REBAJA.test(toda))&&DE_PARTE.test(f))return null;
    if(REBAJA.test(pre)||TRAS_REBAJA.test(toda)){if(b.rebajas.length&&!/\b(?:y si|mejor|what if|and if|what about)\b/.test(f)||v>=100)return null;b.rebajas=[{valor:v,pct:true}];}
    else if(PAGO.test(pre)){if(b.pagado||b.pagoPct)return null;if(YA_PAGO.test(f)){b.pagoPct=v;b.yaPagado=true;}else{b.adelanto=v;b.movioAdelanto=true;}}
    else if(ADELANTO.test(f)){b.adelanto=v;b.movioAdelanto=true;}
    // «Mejor el 5 %», after another discount.
    else if(b.rebajas.length===1&&b.rebajas[0]!.pct&&/\b(?:mejor|y si|what about|make it|what if)\b/.test(f)&&v<100)b.rebajas=[{valor:v,pct:true}];else return null;
    usados.add(i);puso=true;continue;
   }
   const u=unidad(d.trim());
   if(u&&b.tarifa?.unidad===u){b.renglones.push({cantidad:v,precio:b.tarifa.precio,contado:true,cosa:[u]});b.tarifa=null;puso=true;sella(n.index);continue;}
   if(gratis&&f.startsWith(t.slice(n.index,n.end).trim(),gratis.index))continue;
   // «Son 3 camas», after «2 camas a 60 mil».
   const c=b.renglones.length&&!puso&&ns.length===1&&/\b(?:son|eran|seria|serian|mejor|fueron|its|it is|it was|were|make it|actually|equivoque|puse mal)\b/.test(f)?(u?(x=>x.length===1&&x[0]!.cosa?.[0]===u?{...b,renglones:b.renglones.map(r=>r===x[0]?{...r,cantidad:v}:r)}:null)(b.renglones.filter(r=>r.contado)):conCantidad({renglones:b.renglones,dolares:b.dolares},texto)):null;
   // Round 57: «y si son 5», with one of them free: five in all, and the free one is still not charged.
   if(c&&b.renglones.some(r=>r.gratis)){const con=b.renglones.filter(r=>r.contado),x=c.renglones.find(r=>r.contado&&r.gratis);if(con.length!==1||!x||x.cantidad<=x.gratis!)return null;b.renglones=c.renglones.map(r=>r===x?{...r,cantidad:r.cantidad-r.gratis!}:r);puso=true;continue;}
   if(c){b.renglones=c.renglones;puso=true;continue;}
   if(u&&!b.renglones.length&&!b.suelta&&/\b(?:trabaj\w*|worked|did|hice|son|fueron|dure)\b/.test(f)){b.suelta={cantidad:v,unidad:u};continue;}
   if(hay&&/\b(?:en|in|into)\b/.test(pre)&&/^\s*(?:pagos?|partes?|cuotas|tractos|payments?|parts|installments)\b/.test(d))continue;
   if(hay||puso)return null;
  }
  // «I'll throw in one free»: one more, or one of those?
  if(gratis&&/\b(?:throw\w*|extra|additional\w*|adicional\w*|(?:le|les) regal\w*|incluy\w*|una? mas|one more|another)\b/.test(f))return null;
  if(gratis){const g=NUM1[gratis[1]!]??Number(gratis[1]),con=b.renglones.filter(r=>r.contado);if(con.length!==1||g>=con[0]!.cantidad){if(b.renglones.length)return null;}else{b.renglones=b.renglones.map(r=>r===con[0]?{...r,cantidad:r.cantidad-g,gratis:(r.gratis??0)+g}:r);puso=true;}}
  if(MITAD.test(f)){if(YA_PAGO.test(f)){if(b.pagado||b.pagoPct)return null;b.pagoPct=50;b.yaPagado=true;puso=true;}else if(ADELANTO.test(f)||/\b(?:ahora|al (?:terminar|final)|now|when (?:its |it is )?(?:done|finished)|at the end)\b/.test(f)){b.adelanto=50;b.movioAdelanto=true;puso=true;}}
  if(b.rebajas.some(x=>x.pct)){if(posPct!==undefined&&antesDelPct)b.rebajaDicha=true;if(REBAJA_TODO.test(f)&&(posPct!==undefined||DEL_DESCUENTO.test(f))){b.renglones=b.renglones.map(({tras:_t,...r})=>r);b.rebajaDicha=true;}}
  for(const w of suyas)vistas.add(w);
  if(puso){hay=hay||b.renglones.length>0||!!b.tarifa;b.movio=true;}
 }
 b.dolares=enDolares;
 // A rate with no number of hours is not an amount yet.
 return b.renglones.length&&!b.tarifa?b:hay?null:false;
}
/** Each step rounded as it is written, so that what is read adds up. */
export const cuentasDelLibro=(b:Libro)=>{const k=b.dolares?100:1,r1=(x:number)=>Math.round((x+Number.EPSILON)*k)/k,suma=r1(b.renglones.reduce((s,r)=>s+r.cantidad*r.precio,0)),fuera=r1(b.rebajas.some(r=>r.pct)?b.renglones.reduce((s,r)=>s+(r.tras?r.cantidad*r.precio:0),0):0),rebaja=r1(b.rebajas.reduce((s,r)=>s+(r.pct?(suma-fuera)*r.valor/100:r.valor),0)),base=r1(suma-rebaja),iva=b.iva?r1(base*0.13):0,total=r1(base+iva),pagado=b.pagado||r1(total*b.pagoPct/100);return {suma,fuera,rebaja,base,iva,total,pagado,queda:r1(total-pagado)};};
export const enPlata=(b:Libro,l:L)=>(x:number)=>enCifras(x,b.dolares,l);
const leido=(x:string)=>{const y=x.replace(/[₡$]/g,'').replace(/[.,]$/,'');return Number(/[.,]\d{1,2}$/.test(y)?y.replace(/[.,](?=\d{3})/g,'').replace(',','.'):y.replace(/[.,]/g,''));};
const PLATA_='[₡$][\\d.,]*\\d';
const SUMA_=new RegExp(`^((?:(?:[\\d.,]+ × )?${PLATA_}(?: \\+ )?)+) = ${PLATA_}`),SOLA_=new RegExp(`^(?:Monto|Amount|Hasta ahora solo me dijo|So far you only told me):? (${PLATA_})`),REBAJAS_=new RegExp(`(?:Con|With) ([\\d.,]+) ?% (?:menos|off)|(?:Con la rebaja|With the discount): ${PLATA_} − (${PLATA_})`,'g'),PAGADO_=new RegExp(`(Menos lo que ya se pagó|Less what was already paid|Con el adelanto|With the advance): ${PLATA_} − (${PLATA_})`);
/** The book inside one of our own answers: the messages that built it may be out of the history already, and a sum without them would be wrong. */
export function deLaCuentaDicha(dicho:string):Partial<Libro>|null{
 /* Cut by the history: what is missing could be a discount. */if(dicho.length>=395)return null;const suma=SUMA_.exec(dicho),sola=SOLA_.exec(dicho);if(!suma&&!sola)return null;
 const renglones:Renglon[]=(suma?.[1]??sola![1]!).split(' + ').map(x=>{const [a,b]=x.split(' × ');return b?{cantidad:Number(a!.replace(',','.')),precio:leido(b),contado:true}:{cantidad:1,precio:leido(a!),contado:false};});
 const g=/\(sin cobrar (?:la|las (\d+)) que van? gratis\)|\(not counting the (\d+) free\)/.exec(dicho),rebajas:Libro['rebajas']=[];if(g&&renglones.filter(r=>r.contado).length===1)renglones.find(r=>r.contado)!.gratis=Number(g[1]??g[2]??1);
 for(const m of dicho.matchAll(REBAJAS_))rebajas.push(m[1]?{valor:Number(m[1].replace(',','.')),pct:true}:{valor:leido(m[2]!),pct:false});
 // The last lines, up to the amount that was said to be without the discount.
 const fuera=/(?:Lo que agregó después|What you added later) \(([₡$][\d.,]*\d)\)/.exec(dicho);if(fuera){let falta=leido(fuera[1]!);for(let i=renglones.length-1;i>=0&&falta>0.004;i--){falta-=renglones[i]!.cantidad*renglones[i]!.precio;renglones[i]!.tras=true;}if(Math.abs(falta)>0.004)return null;}
 const p=PAGADO_.exec(dicho),a=/(?:La mitad|Half|La tercera parte|A third|El [\d.,]+ %|[\d.,]+%) (?:de|of) [₡$][\d.,]+ (?:es|is)/.exec(dicho)?.[0];
 return {renglones,dolares:/\$\d/.test(dicho),rebajas,rebajaDicha:rebajas.some(r=>r.pct),iva:/(?:Con el|With the) 13 ?%/.test(dicho),pagado:p?leido(p[2]!):0,yaPagado:!!p&&/^(?:Menos|Less)/.test(p[1]!),adelanto:a?/^(?:La mitad|Half)/.test(a)?50:/^(?:La t|A t)/.test(a)?100/3:Number(/[\d.,]+/.exec(a)![0].replace(',','.')):null,ajena:/Pida el total por escrito|Ask for the total in writing/.test(dicho)};
}
export type DelChat={/** What they told, as far as the history goes. */previos:readonly string[];/** The history is full: older messages are missing. */llena:boolean;/** The last answer of ours that had a sum, and what they told after it. */base?:Partial<Libro>|null;despues?:readonly string[]};
/** «Hacer una cotización»: where the dictation starts. «Haga la cotización» may come after the lines. */
const ABRE=/\b(?:una|a|an) (?:cotizacion|proforma|presupuesto|quote|estimate)\b|^\W*(?:cotizacion|proforma|quote|estimate)\W*$/;
/** The book of the chat. With the history full and no sum of ours in it, a line may be missing: null. */
export function libroDelChat(texto:string|null,o:DelChat):Libro|null|false{
 const suyo=texto?[texto]:[];/* Each message comes cut at 400 letters. */if(o.previos.some(x=>x.length>=395&&/\d|\b(?:mil|hundred|thousand)\b/.test(x)))return null;if(!o.llena)return libroDe([...o.previos,...suyo]);
 if(o.base?.renglones){// The names of the lines, from what is still there.
  const nombres=o.previos.flatMap(x=>{const b=libroDe([x]);return b?b.renglones:[];}),renglones=o.base.renglones.map(r=>({...r,cosa:nombres.find(y=>y.cosa&&y.precio===r.precio)?.cosa}));const lejos=o.previos.slice(0,Math.max(0,o.previos.length-(o.despues?.length??0))).filter(x=>numerosDichos(x).some(n=>n.monto)).flatMap(palabrasDe);return libroDe([...(o.despues??[]),...suyo],{...o.base,renglones},lejos);}
 const i=o.previos.findIndex(x=>ABRE.test(llano(x))&&!numerosDichos(x).some(n=>n.monto));if(!o.previos.length||i>=0&&libroDe(o.previos.slice(0,i))===false)return libroDe([...o.previos.slice(Math.max(0,i)),...suyo]);
 const b=libroDe([...o.previos,...suyo]);return b?null:b;
}
/** The answer, with the operation. `duda` = they ask for a figure and some number could not be placed. null = nothing is asked of it. */
export function cuentaClara(texto:string,chat:DelChat,o:{/** A quote or a charge is being talked about. */abierta:boolean;/** The last answers were a sum. */sumado:boolean;l:L}):{texto:string;ajena:boolean}|'duda'|null{
 const l=o.l,es=l==='es',t=llano(texto).replace(/['’]/g,'').replace(/[^a-z0-9%₡$]+/g,' ').trim(),n=t.split(' ').length,previos=chat.previos,todos=[...previos,texto],ft=todos.map(x=>llano(x).replace(/['’]/g,'').replace(/[^a-z0-9%₡$]+/g,' ').trim());
 if(n>40)return null;const propia=o.abierta||!!chat.base||ft.some(x=>MIO.test(x)||AJENA.test(x));
 // «El 15 % de 90 mil» is a sum of its own (cuentaDe).
 if(/(?:%|por ?ciento|percent) (?:de|of) [₡$]?\d/.test(t))return null;
 const saldo=SALDO.test(t),total=TOTAL.test(t)||/* «Cuánto son 3 sillas a 12 mil cada una»: with the price of each, it is a sum. *//^(?:(?:hola|buenas|y|and|hi|hello) )*(?:cuanto (?:es|son|da|dan|seria|serian)|how much (?:is|are|would be)) (?:\w+ ){1,6}(?:a|at|de) [₡$]?\d.*\b(?:cada un[oa]|c u|each|apiece)$/.test(t),mitad=MITAD.test(t)&&(ADELANTO.test(t)||/\b(?:cuanto|how much)\b/.test(t)),partes=/\b(?:en|in|into) (\d{1,2}|dos|tres|cuatro|two|three|four) (?:pagos?|partes?|cuotas|tractos|payments?|parts|installments)\b/.exec(t),pideAd=/\b(?:cuanto|how much|whats)\b.*\b(?:eso|adelanto|anticipo|that|deposit|cada (?:parte|pago|tracto)|(?:each|every|first) (?:part|payment|half)|primer pago)\b/.test(t)||mitad||/(?:%|por ?ciento|percent)/.test(t)&&ADELANTO.test(t)&&/\b(?:cuanto|how much)\b/.test(t);
 const iva=IVA.test(t)&&n<=8&&!NO_IVA.test(t)&&!/\b(?:que|what|quien|declar\w*|factur\w*)\b/.test(t),pide=saldo||total||mitad||!!partes||iva||pideAd||/\b(?:rebaj\w*|descuento|discount|off)\b/.test(t)&&/\b(?:cuanto|how much|y si|what if)\b/.test(t);
 /* «Son 4 cuartos a 25 mil cada uno»: told as a sum, by whoever pays or charges it. */const esLaCotizacion=/^(?:(?:the|my|la|mi) )?(?:quote|cotizacion|total) (?:is|es|was|fue|son)(?: (?:de|por|for))? [₡$]?\d/.test(t)&&IVA.test(t)&&!NO_IVA.test(t),contada=esLaCotizacion||listaDePrecios(texto)||/^(?:(?:hola|buenas|hi|hello|trabaje|hice|i worked|fueron|son) )*\d{1,3} (?:horas?|hours?|dias?|days?|noches?|nights?) (?:a|at|de) [₡$]?\d[\d.,]*(?: \d{3})?(?: ?(?:mil|k|colones|dolares|dollars))*$/.test(t)||/^(?:(?:hola|buenas|mire|vea|ok|hi|hello) )*(?:son|serian|fueron|theyre|they are|there are|its|it is) /.test(t)&&/\b(?:cada un[oa]|c u|each|apiece|la hora|por hora|(?:an|per) hour)\b/.test(t)||/* «3 puertas a 45 mil cada una», «two rooms at 40 dollars each and a hallway for 25»: a price of each is told, not looked for. */new RegExp(`^(?:(?:hola|buenas|hi|hello|ok) )*${N_G} [a-z]+(?: [a-z]+)? (?:a|at|de|en|por) [₡$]?[\\d]\\S*(?: \\d{3})?(?: (?:mil|colones|dolares|dollars|usd))? (?:cada un[oa]|c u|each|apiece|(?:la|por|cada) hora|(?:an|per) hour|(?:el|por|cada) dia|(?:a|per) day)\\b`).test(t);
 if(!propia&&!contada&&!(total||saldo||partes)||/\b(?:should|debo|deberia|conviene|esta bien|es normal|is it (?:ok|normal))\b/.test(t)&&!total&&!saldo)return null;
 const b=libroDelChat(texto,chat);/* «3 days at 120 a day», with no currency: which amounts are they? */if(b===false)return o.abierta&&total&&previos.slice(-4).some(x=>/(?:\b(?:a|at|en|por|for|plus|mas)|@) \d{2,}(?:$|\D)/.test(llano(x)))?'duda':null;
 // «5 ventanas a 30 mil cada una, ¿cuánto es?»: a sum, whoever charges it. Anything looser may be a price they ask for.
 if(!propia&&!esLaCotizacion&&!listaDePrecios(texto)&&!(b===null&&total&&n<=4)&&!(b&&b.renglones.some(r=>r.contado)))return null;
 if(b===null)return /* «How much a month», with their own amounts told by the visit. */o.abierta&&/^(?:y |and )*(?:cuanto|how much)(?: \w+){0,3} (?:a|per|al|por) (?:month|mes)$/.test(t)||pide&&(o.abierta||saldo||total&&n<=4)||o.abierta&&n<=12&&/\d/.test(t)&&(PAGO.test(t)||/\b(?:rebaj\w*|descuent\w*|menos|discount|off|minus)\b/.test(t))?'duda':null;
 const c0=cuentasDelLibro(b),quito=(!!b.quito||!!b.cambio)&&(o.abierta||propia);
 // Told, not asked: what they were paid, a rate with its hours, or a change after a sum.
 const cuenta=(contada&&b.movio&&!AJENA.test(t)&&!/\b(?:busco|ocupo|necesito|quiero|need|want|looking|hay|venden)\b/.test(t))||b.movio&&n<=22&&!/\b(?:busco|ocupo|necesito|quiero|hagame|haga|need|want|looking|quote|cotiza\w*|proforma|mensaje|message|carta)\b/.test(t.replace(/^(?:(?:the|my|la|mi) )?(?:quote|cotizacion) (?:is|es|was)(?: (?:de|por|for))? (?=[₡$]?\d)|\b(?:they|he|she|the client|the customer) wants? to (?:pay|give)\b/,'').replace(/\bwants? (?:it )?cheaper\b|\bquieren? (?:una rebaja|un descuento)\b/,''))&&(/* Before the first lines are out of the history: the sum so far, which the next one starts from. */o.abierta&&previos.length>=3&&b.renglones.length>1||c0.pagado>0||b.rebajas.length>0||b.movioAdelanto||o.sumado||/* «Son 4 cuartos a 25 mil cada uno, pero uno me lo dejan gratis»: all of it is told, and there is only one sum. */b.renglones.every(r=>r.contado)&&(b.renglones.some(r=>r.gratis)||/^(?:(?:hola|buenas|mire|vea|ok|hi|hello) )*(?:son|serian|fueron|vendi|hice|theyre|they are|there are|i sold|i did) \S+ /.test(t))||/* «Le cobré 85 mil por el sillón y 30 mil por dos sillas»: done and charged. */!b.ajena&&b.renglones.length>1&&/^(?:(?:hola|buenas|hi|hello) )?(?:ya )?(?:(?:(?:le|les) )?(?:cobre|hice|vendi|pinte|instale|repare|arregle|lave|limpie|corte|chapee|coloque|monte|hicimos|pintamos|instalamos)|i (?:charged|billed|sold|painted|installed|fixed|cleaned|built|repaired|did)) /.test(t)||/* «Cobré 3 puertas a 45 mil cada una». */!b.ajena&&b.renglones.some(r=>r.contado)&&b.renglones.every(r=>r.contado)&&/^(?:(?:hola|buenas) )?(?:ya )?(?:(?:le|les) )?(?:cobre|cobro|pinte|instale|vendi|hice) /.test(t)||b.renglones.length===1&&/^(?:hora|dia|noche|semana|persona|metro|clase|visita|viaje)$/.test(b.renglones[0]!.cosa?.[0]??''));
 if(!pide&&!cuenta&&!quito||b.ajena&&!pide)return null;
 const c=c0,m=enPlata(b,l);if(![c.suma,c.total].every(x=>Number.isFinite(x)&&x>0)||c.suma>1e10||c.base<=0||c.queda<0)return 'duda';
 const num=(x:number)=>es?String(x).replace('.',','):String(x),partesT=b.renglones.map(r=>r.contado?`${num(r.cantidad)} × ${m(r.precio)}`:m(r.precio)).join(' + '),out:string[]=[];
 if(b.renglones.length===1&&!b.renglones[0]!.contado&&(b.rebajas.length||b.iva||c0.pagado||b.adelanto||partes||quito))out.push(es?`Monto: ${m(c.suma)}.`:`Amount: ${m(c.suma)}.`);
 const g=b.renglones.reduce((s,r)=>s+(r.gratis??0),0);
 if(b.renglones.length>1||b.renglones[0]!.contado)out.push(`${partesT} = ${m(c.suma)}${g?es?` (sin cobrar ${g===1?'la que va gratis':`las ${g} que van gratis`})`:` (not counting the ${g} free)`:''}.`);
 if(b.devueltos)out.push(es?`Ya resté ${b.devueltos===1?'1 que no va':`${b.devueltos} que no van`}.`:`I already took out ${b.devueltos} that ${b.devueltos===1?'does':'do'} not count.`);
 if(b.aparte&&b.movio)out.push(es?`Ese total no incluye lo que va aparte (${b.aparte}): dígame el monto si quiere sumarlo.`:`That total does not include what goes separately (${b.aparte}).`);
 for(const j of b.juntos??[])out.push(es?`Tomé ${m(j.precio)} como el precio de ${j.dicho} en total, no por unidad.`:`I took ${m(j.precio)} as the price of ${j.dicho} in all, not of each one.`);
 for(const r of b.rebajas)out.push(r.pct&&c.fuera?((sobre,todo)=>es?`Con ${num(r.valor)} % menos en ${sobre} (${m(c.rebaja)}): ${m(c.base)}. Lo que agregó después (${m(c.fuera)}) va sin rebaja; si la rebaja es sobre todo, son ${todo}${b.iva?' antes del IVA':''}.`:`With ${num(r.valor)}% off ${sobre} (${m(c.rebaja)}): ${m(c.base)}. What you added later (${m(c.fuera)}) is not discounted; if the discount is on everything, it is ${todo}${b.iva?' before VAT':''}.`)(m(c.suma-c.fuera),m(c.suma-Math.round(c.suma*r.valor/100*(b.dolares?100:1))/(b.dolares?100:1))):r.pct?es?`Con ${num(r.valor)} % menos (${m(c.rebaja)}): ${m(c.base)}.`:`With ${num(r.valor)}% off (${m(c.rebaja)}): ${m(c.base)}.`:b.rebajas.length>1?es?'Ahí van las dos rebajas.':'That has both discounts in it.':es?`Con la rebaja: ${m(c.suma)} − ${m(r.valor)} = ${m(c.base)}.`:`With the discount: ${m(c.suma)} − ${m(r.valor)} = ${m(c.base)}.`);
 if(b.iva)out.push(es?`Con el 13 % de IVA (${m(c.iva)}): ${m(c.total)}.`:`With the 13% VAT (${m(c.iva)}): ${m(c.total)}.`);
 if(c.pagado)out.push(!b.yaPagado?es?`Con el adelanto: ${m(c.total)} − ${m(c.pagado)} = ${m(c.queda)}, que quedan para después.`:`With the advance: ${m(c.total)} − ${m(c.pagado)} = ${m(c.queda)}, left for later.`:es?`Menos lo que ya se pagó: ${m(c.total)} − ${m(c.pagado)} = ${m(c.queda)}. ${c.queda?`Faltan ${m(c.queda)}.`:'No queda nada pendiente.'}`:`Less what was already paid: ${m(c.total)} − ${m(c.pagado)} = ${m(c.queda)}. ${c.queda?`${m(c.queda)} is left.`:'Nothing is left to pay.'}`);
 if((pideAd||b.movioAdelanto)&&b.adelanto&&!c.pagado){const a=Math.round(c.total*b.adelanto/100*(b.dolares?100:1))/(b.dolares?100:1);out.push(es?`${b.adelanto===50?'La mitad':b.adelanto===100/3?'La tercera parte':`El ${num(b.adelanto)} %`} de ${m(c.total)} es ${m(a)}, y después quedan ${m(c.total-a)}.`:`${b.adelanto===50?'Half':b.adelanto===100/3?'A third':`${num(b.adelanto)}%`} of ${m(c.total)} is ${m(a)}, and then ${m(c.total-a)} is left.`);}
 if(partes){const k=({dos:2,two:2,tres:3,three:3,cuatro:4,four:4} as Record<string,number>)[partes[1]!]??Number(partes[1]);if(k>1){const d=c.queda/k;out.push(es?`En ${k} partes iguales: ${m(c.queda)} ÷ ${k} = ${m(d)}${Number.isInteger(b.dolares?Math.round(d*1e6)/1e4:d)?'':' (redondeado)'} cada una.`:`In ${k} equal parts: ${m(c.queda)} ÷ ${k} = ${m(d)}${Number.isInteger(b.dolares?Math.round(d*1e6)/1e4:d)?'':' (rounded)'} each.`);}}
 if(!out.length)return pide&&(total||saldo)?{texto:es?`Hasta ahora solo me dijo ${m(c.suma)}.`:`So far you only told me ${m(c.suma)}.`,ajena:b.ajena}:null;
 return {texto:out.join('\n'),ajena:b.ajena};
}

/** Round 58: «somos 6 y la cena salió en 84 mil, ¿cuánto le toca a cada uno?». One amount and one number of people; anything else is not divided. */
const GENTE_='(?:personas?|amig[oa]s|companer[oa]s|herman[oa]s|people|of us|friends|persons)';
const NUM_G:Record<string,number>={un:1,uno:1,una:1,one:1,dos:2,two:2,tres:3,three:3,cuatro:4,four:4,cinco:5,five:5,seis:6,six:6,siete:7,seven:7,ocho:8,eight:8,nueve:9,nine:9,diez:10,ten:10,doce:12,twelve:12};
const SOMOS=new RegExp(`\\b(?:(?:somos|eramos|fuimos|seriamos|vamos|we are|were|we were|there (?:are|were|is)) (?:como )?${N_G}(?: ${GENTE_})?|(?:entre|among|between|split (?:it )?(?:by|among|between|with)?|divid\\w* (?:it )?(?:entre|en|by|among|between)) (?:l[oa]s |the |us )?${N_G}(?: ${GENTE_})?|${N_G} ${GENTE_})\\b`);
const LE_TOCA=/\b(?:(?:cuanto|how much|whats)\b.{0,40}\b(?:cada (?:un[oa]|quien|persona)|por (?:persona|cabeza)|each|per person|apiece|nos toca|le toca|ponemos)|(?:dividi\w*|repart\w*|split)\b)/;
const PARTIDO=/^([₡$][\d.,]*\d) ÷ (\d+) = /;
export function entreVarios(texto:string,o:{dicho:string;/** What they told just before: the amount and the people may be there. */antes?:readonly string[];l:L}):string|null{
 if(o.antes?.length&&LE_TOCA.test(llano(texto))&&texto.trim().split(/\s+/).length<=9&&!numerosDichos(texto.replace(/\bun[oa]\b/gi,'')).length&&!PARTIDO.test(o.dicho))return entreVarios([...o.antes,texto].map(x=>x.trim().replace(/[.?!]+$/,'')).join(', '),{dicho:'',l:o.l});
 const t=llano(texto).replace(/['’]/g,'').replace(/[^a-z0-9%₡$.,]+/g,' ').replace(/[.,](?!\d)/g,'').trim(),n=t.split(' ').length,es=o.l==='es';if(n>30)return null;
 const di=(total:number,k:number,dol:boolean)=>{if(!(total>0)||!(k>1)||k>500||!Number.isInteger(k))return null;const c=total/k,r=dol?Math.round(c*100)/100:Math.round(c),m=(x:number)=>enCifras(x,dol,o.l);return `${m(total)} ÷ ${k} = ${m(r)}${Math.abs(r-c)>1e-9?es?' (redondeado)':' (rounded)':''} ${es?'cada persona':'each'}.`;};
 const antes=PARTIDO.exec(o.dicho);
 if(antes){
  const total=leido(antes[1]!),k=Number(antes[2]),dol=antes[1]!.startsWith('$'),q=new RegExp(`^(?:(?:y|and|pero|but|ok) )*(?:(?:si|what if|if|que tal si) )?(?:(un[oa]?|one)|${N_G}) (?:(?:de (?:ellos|nosotros)|of (?:them|us)|persona|person|amig[oa]|friend) )?(?:no (?:paga|pagan|pone|ponen|va|van|fue|fueron|viene|vienen|puede|pueden)|(?:se )?(?:fue|fueron)|falt[ao]n?|(?:doesnt|does not|dont|cant|isnt|wont|didnt) (?:pay|come|paying|coming|go))\\b`).exec(t);
  if(LE_TOCA.test(t)&&!numerosDichos(texto.replace(/\bun[oa]\b/gi,'')).length)return di(total,k,dol);
  if(/^(?:(?:y|and|pero|but) )*(?:(?:si|what if|if) )?(?:se (?:va|sale|baja)|(?:drops|leaves)) (?:un[oa]|one)$/.test(t))return di(total,k-1,dol);
  if(q)return di(total,k-NUM_G[q[1]??q[2]!]!||k-Number(q[2]),dol);
  // Round 59: «gas was another 48», after the first division: the new total, among the same people.
  const mas=/^(?:(?:y|and|mas|plus|ademas|also) )*(?:[a-z]+ ){1,4}(?:another|otros|otras|extra)(?: [₡$]?\d[\d.,]*| [a-z]+)(?: ?mil| k)?(?: ?(?:colones|dolares|dollars|bucks))?(?: mas| more| extra)?$/.test(t)?numerosDichos(texto):[];
  if(mas.length===1&&mas[0]!.valores.length===1&&(dol?!/\b(?:mil|colones)\b|₡/.test(t):mas[0]!.monto&&!/\$|\b(?:dolar|dollar|buck)/.test(t))&&!RARO.test(t.replace(/\b(?:another|otr[oa]s)\b/,''))){const v=mas[0]!.valores[0]!,x=di(total+v,k,dol),m=(y:number)=>enCifras(y,dol,o.l);return x&&`${x} (${m(total)} + ${m(v)} = ${m(total+v)}.)`;}
  const s=new RegExp(`^(?:(?:y|and|pero|but|ok|mejor|perdon|sorry) )*(?:(?:si|what if|if) )?(?:somos|fueramos|eramos|son|we are|were|we were|its) ${N_G}(?: ${GENTE_})?$`).exec(t);if(s)return di(total,NUM_G[s[1]!]??Number(s[1]),dol);
 }
 if(!(LE_TOCA.test(t)||new RegExp(`^(?:(?:y|hola|buenas|ok) )*entre ${N_G}(?: ${GENTE_})? (?:l[oa] |nos )?(?:pagamos|vamos a pagar|compramos|pusimos|ponemos)\\b`).test(t)||new RegExp(`^(?:(?:hola|buenas|ok|hi) )*(?:${N_G} of us|(?:somos|eramos|fuimos) ${N_G}(?: ${GENTE_})? y) (?:(?:we|nos|lo|la) )?(?:rented|paid|bought|booked|split|got|alquilamos|pagamos|compramos|pedimos)\\b`).test(t))||/\b(?:cobr(?:o|an?|ar\w*)|charge|cuesta|cuestan|vale|valen|cost|hora|hour|horas|hours|metro|hij[oa]s|boda|fiesta|catering|wedding|party|%|ciento|percent|propina|tip)\b|%/.test(t))return null;
 const g=SOMOS.exec(t);if(!g)return null;const dicho=g.slice(1).find(Boolean)!,k=NUM_G[dicho]??Number(dicho),dol=/\$|\b(?:dolares|dollars?|usd|bucks)\b/.test(t),y=texto.replace(new RegExp(`(?<![\\d.,])${dicho}(?![\\d.,]*\\d|\\s*(?:mil|k)\\b)`,'i'),' '),ns=numerosDichos(y).filter(x=>!/^(?:un[oa]?|an?|one)$/i.test(y.slice(x.index,x.end).trim()));
 if(ns.length!==1||ns[0]!.valores.length!==1||!(ns[0]!.monto||dol))return null;
 return di(ns[0]!.valores[0]!,k,dol);
}
/** «La mitad de 85 mil», «13 por ciento de 200 mil»: only arithmetic, of one amount that is said. */
export function parteDe(texto:string,l:L):string|null{
 const t=llano(texto).replace(/[¿?¡!]/g,' ').replace(/[.\s]+$/,'').trim(),m=/^(?:(?:y|and|ok) )*(?:(?:cuanto (?:es|son|seria|da)|cual es|what is|whats|what's|how much is|saque(?:me)?|calcule(?:me)?) )?(?:el |the )?(?:(la mitad|half)|(\d{1,2}(?:[.,]\d)?) ?(?:%|por ?ciento|percent)) (?:de|of) (?:los |las |the )?((?:₡|\$)?\s?\d.*)$/.exec(t);if(!m)return null;
 const ns=numerosDichos(m[3]!);if(ns.length!==1||ns[0]!.valores.length!==1||m[3]!.slice(ns[0]!.end).replace(/\b(?:colones|dolares|dollars|pesos|usd|crc)\b/g,'').trim()||m[3]!.slice(0,ns[0]!.index).replace(/[₡$\s]/g,''))return null;
 const x=ns[0]!.valores[0]!,dol=/\$|\b(?:dolares|dollars|usd)\b/.test(m[3]!);if(!ns[0]!.monto&&!dol&&!/₡|\bcolones\b/.test(m[3]!))return null;const p=m[1]?50:Number(m[2]!.replace(',','.')),r=x*p/100,c=dol?Math.round(r*100)/100:Math.round(r),z=(v:number)=>enCifras(v,dol,l),mas=Math.abs(c-r)>1e-6?l==='es'?' (redondeado)':' (rounded)':'';
 return m[1]?`${z(x)} ÷ 2 = ${z(c)}${mas}.`:`${String(p).replace('.',l==='es'?',':'.')}${l==='es'?' % de ':'% of '}${z(x)} = ${z(c)}${mas}.`;
}

/** Round 62: «me pagó con 30 mil, ¿cuánto le doy de vuelto?». The change is what they were given less the total they told; both in sight. */
const PIDE_VUELTO=/\b(?:(?:de )?vuelto|cuanto (?:le |les |tengo que |debo )*(?:devuelvo|devolver(?:le|les)?|regreso|regresar(?:le|les)?|doy de vuelta)\b(?!.* (?:hacienda|impuesto|iva))|(?:how much|whats the|what is the) change|change (?:do|should) i (?:give|get|return|owe|have to))\b/;
const LE_DAN=/(?<!\p{L})(?:(?:(?:me|nos) )?(?:pag\p{L}*|da|dan|dio|dieron|entreg\p{L}*)\s+(?:con\s+)?(?:un\s+billete\s+de|billete\s+de|uno\s+de|con)|con\s+(?:un\s+)?billete\s+de|(?:paid|pays|paying)\s+(?:me\s+)?with(?:\s+an?)?|(?:gave|hands?|handed)\s+me(?:\s+an?)?(?=\s+[₡$]?\d+\s+(?:bill|note|dollar bill)))\s+[₡$]?\s?$/u;
export function vueltoDe(texto:string,previos:readonly string[],l:L):string|null{
 const es=l==='es',pide=PIDE_VUELTO.test(llano(texto).replace(/['’]/g,'')),todos=[...previos.slice(-6),texto];if(texto.length>200)return null;
 const dado=(x:string)=>{for(const n of numerosDichos(x)){const m=LE_DAN.exec(llano(x).slice(0,n.index));if(m&&n.valores.length===1)return {v:n.valores[0]!,monto:n.monto,resto:`${x.slice(0,m.index)} ${x.slice(n.end).replace(/^\s*(?:mil|k|colones|d[oó]lares|dollars?|bucks)(?!\p{L})/iu,'')}`.replace(/\s+(?:y|and)\s*$/i,'').trim()};}return null;};
 const falta=es?'El vuelto es lo que le dieron menos el total. Dígame los dos montos, por ejemplo "son 7500 y me dan 10 mil", y se lo saco.':'The change is what they gave you less the total. Tell me both amounts, for example "it is $35 and they paid with a 50", and I work it out.',i=todos.findLastIndex(x=>!!dado(x));if(i<0)return pide&&/\b(?:cuanto|how much|whats|what is)\b/.test(llano(texto).replace(/['’]/g,''))&&todos.filter(x=>numerosDichos(x).length).length<2?falta:null;if(!pide&&i<todos.length-1)return null;
 // The payment before a new list of things is of another sale.
 const d=dado(todos[i]!)!,resto=todos.map((x,j)=>j===i?d.resto:x).filter(x=>numerosDichos(x).some(n=>!/^(?:un[oa]?|an?|one)$/i.test(x.slice(n.index,n.end).trim()))),dol=todos.some(x=>/\$|\b(?:dolares|dollars?|usd|bucks)\b/.test(llano(x)));
 let b=libroDe(resto);
 // «Son 7500»: one amount and nothing else is the total.
 if(!b&&resto.length===1){const ns=numerosDichos(resto[0]!);if(ns.length===1&&ns[0]!.valores.length===1&&(ns[0]!.monto||dol))b={renglones:[{cantidad:1,precio:ns[0]!.valores[0]!,contado:false}],dolares:dol,rebajas:[],pagado:0,pagoPct:0,iva:false,adelanto:null,ajena:false,movio:true,movioAdelanto:false,yaPagado:false,tarifa:null,suelta:null};}
 if(!b||b.pagado||b.pagoPct)return pide?falta:null;
 const c=cuentasDelLibro(b),m=enPlata(b,l),v=!dol&&!d.monto&&d.v<1000&&c.total>=1000?d.v*1000:d.v,n=(x:number)=>es?String(x).replace('.',','):String(x);if(!(c.total>0)||!(v>0))return null;
 const suma=b.renglones.length>1||b.renglones[0]!.contado?`${b.renglones.map(r=>r.contado?`${n(r.cantidad)} × ${m(r.precio)}`:m(r.precio)).join(' + ')} = ${m(c.suma)}.\n`:'',mas=c.total!==c.suma?es?`Total: ${m(c.total)}.\n`:`Total: ${m(c.total)}.\n`:'';
 return suma+mas+(v<c.total?es?`Con ${m(v)} no alcanza: ${m(c.total)} − ${m(v)} = ${m(c.total-v)}, que le faltan.`:`${m(v)} is not enough: ${m(c.total)} − ${m(v)} = ${m(c.total-v)} is missing.`:v===c.total?es?'Es el monto exacto: no hay vuelto.':'It is the exact amount: there is no change.':es?`Vuelto: ${m(v)} − ${m(c.total)} = ${m(v-c.total)}.`:`Change: ${m(v)} − ${m(c.total)} = ${m(v-c.total)}.`);
}
/** «2 días a 35 el día»: 35 thousand, 35 dollars? It is asked, and the answer counts for all the amounts that had none. */
const CON_MONEDA=/[₡$]|\b(?:mil|k|colones|dolares|dollars?|usd|crc|bucks)\b/,TASA=/(?<!\p{L})(a|at|en|por|for|plus|mas|más|and|y)\s+(\d{2,6})(?=\s*(?:$|[,.;?!]|(?:el|la|por|cada|an?|per|each|apiece|for|de|plus|mas|más|and|y)(?!\p{L})))/giu;
const MONEDA=/^(?:(?:son|en|es|they are|theyre|its|in|it is) )*(?:(dolares|dollars|usd)|(mil(?:es)?(?: de colones| colones)?|thousands?(?: of colones)?)|(colones))$/;
const monedaDicha=(x:string):'$'|'mil'|'crc'|null=>{const m=MONEDA.exec(llano(x).replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim());return m?m[1]?'$':m[2]?'mil':'crc':null;};
export const PREGUNTA_MONEDA:Record<L,string>={es:'¿En qué moneda son esos montos? Con eso se los sumo.',en:'Which currency are those amounts in? With that I can add them up.'};
export const MONEDAS:Record<L,readonly string[]>={es:['Colones','Miles de colones','Dólares'],en:['Dollars','Colones','Thousands of colones']};
/** Nobody said a currency and there is at least a price of something. */
export const faltaMoneda=(mensajes:readonly string[]):boolean=>!mensajes.some(x=>CON_MONEDA.test(llano(x))||numerosDichos(x).some(n=>n.monto))&&mensajes.some(x=>[...x.matchAll(TASA)].some(m=>/^(?:a|at|en|por|for)$/i.test(m[1]!)&&!/^\s*(?:de|personas|dias|days)/i.test(x.slice(m.index!+m[0].length))));
/** The messages with the currency they answered put on each amount, and that answer as «how much is it». */
export function conMoneda(mensajes:readonly string[]):string[]|null{
 const i=mensajes.findLastIndex(x=>!!monedaDicha(x));if(i<0||!faltaMoneda(mensajes.slice(0,i)))return null;const c=monedaDicha(mensajes[i]!)!;
 return mensajes.map((x,j)=>j===i?'cuánto es':CON_MONEDA.test(llano(x))?x:x.replace(TASA,(_m,p:string,v:string)=>`${p} ${c==='$'?`$${v}`:c==='mil'?`${v} mil`:`${v} colones`}`));
}
