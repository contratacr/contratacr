import {sinComillas} from '@/lib/asistente/plegar';
import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';

/**
 * NUMBERS THAT ARE NOT A SUM (26-Dec-2026, round 65). The readers of amounts knew what a sum looks like, and took for one more line whatever they
 * could not explain: a phone, «el otro me cobra 200 mil», «antes costaba 5000». A wrong amount is the worst thing the assistant can say, so before
 * any of them reads a message, this says what its numbers are:
 *  - 'ajeno': none is an amount (a date, an hour, a phone, an age, a distance). The sum that was open stays as it was.
 *  - 'dudoso': there are amounts, but they are not all of one sum (two offers, a range, a price of before, a condition, somebody else's). Nothing is
 *    added, and what was open is no longer sure.
 * Rules only, pure. When in doubt it says 'dudoso': the question goes on to whoever can read it.
 */
export type NoEs='ajeno'|'dudoso';
const llano=unaVezPorTexto((x:string)=>sinComillas(x).replace(/₡/g,' ').replace(/\b(?:q|k|ke)\b(?! ?\d)/g,'que').replace(/\s+/g,' ').trim(),200);
const MES='(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|se(?:p)?tiembre|octubre|noviembre|diciembre|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|aug|sept?|oct|nov|dec)';
/** What a number can be besides an amount; each one is taken out of the message. */
const OTROS:RegExp[]=[
 /(?:\+?506[ -]?)?(?<!\d)[2-8]\d{3}[ -]?\d{4}(?!\d)/g,/(?<!\d)[2-8]\d(?:[ -]\d\d){3}(?!\d)/g,/(?<!\d)\d[ -]\d{3,4}[ -]\d{3,4}(?!\d)/g,/(?<!\d)\d(?: \d\d?){4,}(?!\d)/g,
 /\b(?:telefono|tel|cel|celular|whatsapp|phone|numero|number|cedula|placa|modelo|model|codigo|code|pin|cuenta (?:iban|numero)|iban|gate(?= \d{1,3}(?![\d.,]))|vuelo|flight|ruta|route)(?: (?:es|is|de|del|al?|no|numero|number|#))* ?#?\d[\d -]*/g,
 /* Round 66: «limpieza de la casa 40 000» is a price, and it was taken out as the number of the house. */ /\b(?:casa|apto|apartamento|apartment|unit|piso|floor|talla|size|articulo|ley|grado|grade|sinpe)(?: (?:es|is|no|numero|number|#))* ?#?\d{1,3}(?![\d.,]*\d| ?(?:mil|k|colones|dolar|\d{3}\b))\b/g,
 new RegExp(`\\b(?:el |del |al |para el |on |the |on the )?\\d{1,2}(?:st|nd|rd|th)?(?: ?(?:de|of|/|-) ?| )${MES}\\b(?:(?: del?| of|,)? ?(?:19|20)\\d\\d)?`,'g'),new RegExp(`\\b${MES} (?:the )?\\d{1,2}(?:st|nd|rd|th)?(?![.,]?\\d| ?(?:mil|k)\\b)(?:,? (?:19|20)\\d\\d)?`,'g'),/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})\b/g,/\b\d{1,2}(?:st|nd|rd|th)\b/g,
 /\b(?:en|desde|hasta|del?|in|since|from|until|ano|year|para el|modelo) (?:el (?:ano )?|the year )?(?:19|20)(?!00)\d\d\b(?! ?(?:mil|colones|crc))/g,/\b(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday|dia|navidad) (?:the |el )?\d{1,2}\b(?!(?:[.,]\d| ?(?:mil|k\b|colones|dolar)))/g,
 /\b(?:a|de|desde|hasta|para|entre|antes de|despues de|sobre|tipo) las? \d{1,2}(?::?[0-5]\d)?(?: ?(?:y media|am|pm|a\.?m\.?|p\.?m\.?))?(?: (?:a|y|o|hasta) (?:las? )?\d{1,2}(?::?[0-5]\d)?(?: ?(?:am|pm|a\.?m\.?|p\.?m\.?))?)?/g,/\b\d{1,2}(?::[0-5]\d)? ?(?:am|pm|a\.m\.?|p\.m\.?|oclock)\b/g,/\b\d{1,2}:[0-5]\d\b/g,/\b(?:at|by|around|before|after|until) \d{1,2}(?![.,]\d)(?= ?(?:$|[.,?!]|and\b|or\b|in the\b|tomorrow|tonight|today))/g,
 /\b(?:de|from) \d{1,2}(?::?\d\d)? (?:a|to|until|hasta) \d{1,2}(?::?\d\d)?(?= ?(?:$|[.,?!]|y\b|and\b|de lunes|todos))/g,
 /\b(?:de |hace |por |tiene |tengo |con |im |am |is |are |of )?\d{1,3}(?: y medio)? (?:anos|anitos|ano|years?|yrs?)(?: old| de (?:edad|uso|experiencia|garantia|viej[oa]|casad[oa]s?))?\b(?: (?:warranty|guarantee))?/g,/\b(?:tengo|tiene|cumpl\w*|cumplio|im|shes|hes|is|turning|aged?|edad de) \d{1,2}(?= ?(?:$|[.,?!](?!\d)|y\b|and\b|but\b|pero\b))/g,
 /\b\d+(?:[.,]\d+)?(?: ?(?:mil|k))? ?(?:km|kms|kilometros?|cuadras?|millas?|miles|blocks away|minutos?|minutes?|mins?|segundos?|grados?|kilos? de peso|btu|litros?|voltios?|volts?|watts?|pulgadas?|inch\w*|cm|mm|centimetros?|caballos|cc|estrellas?|stars?)\b/g,/\b(?:cable|alambre|calibre|awg|gauge) \d{1,2}(?![\d.,]*\d| ?(?:mil|k|colones|metros|mts|m)\b)/g,/\b(?:km|kilometro) \d+(?: de la \d+)?/g,/\b\d+ ?(?:metros?|mts?|m) (?:al? |del? )?(?:norte|sur|este|oeste|del? (?:parque|iglesia|escuela|super))\b/g,
 /\b\d+ (?:dias|semanas|meses|days|weeks|months) (?:de garantia|de atraso|tarde|late|of warranty|warranty|ago|atras|para (?:que|la|el))\b/g,/\b(?:hace|en|dentro de|faltan|me atrase|tarda\w*|dura\w*|in|for|garantia de|le doy|esperar) \d+ (?:dias|semanas|meses|days|weeks|months)\b/g,
];
/** The same message without what is not an amount, for whoever reads it line by line (cuenta-de-la-charla.ts). */
export const sinOtros=unaVezPorTexto((x:string):string=>{let q=x;if(/\d/.test(x))for(const r of OTROS)q=q.replace(r,' ');return q;},100);
/** Two offers, a range, a condition, a price of another time or person, what is not charged, and a question that is not the total. */
const DUDAS:RegExp[]=[
 // Either one or the other.
 /\d.*\b(?:o|or)\b(?! (?:sea|menos|mas)\b).*\d/,/^(?:o|or)\b.*\d/,/\b(?:cual|which)(?: \w+){0,3} (?:mejor|barat\w*|conviene|better|cheaper|best)\b/,/\b(?:es mejor|sale mejor|is it better|better to|me conviene|(?:is|es|sale) (?:it |that )?(?:cheaper|mas barat[oa])|vs|versus|worth it)\b/,/\b(?:un[oa] |some |a )?nuev[oa] (?:de|por|en|sale|cuesta)\b|\ba new one\b/,
 // Of another person, place or job.
 /\b(?:el|la|the) otr[oa] (?:me |se |le |lo |la |cobr\w*|pid\w*|dice|dijo|cuesta|sale|es |esta |mae|senor\w*|\w*(?:ero|or|ista) )/,/\botr[oa] (?:(?:pintor|mae|senor\w*|taller|lado|lugar|tienda|hotel|muchach\w*|\w+(?:ero|ista|ador)) |me |por todo|\d+ (?:mil )?(?:por|todo))/,/\b(?:en otr[oa]s? (?:lados?|partes?|lugar\w*)|(?:other|another) (?:place|guy|one|person|company|quote|shop|cleaner|painter|driver|plumber)|somewhere else|someone else|elsewhere|por otra cosa|otra cuenta|something else|other job)\b/,/\b(?:mi|my) (?:prim[oa]|herman[oa]|amig[oa]|vecin[oa]|compa\w*|espos[oa]|cunad[oa]|tio|tia|brother|sister|cousin|friend|neighbor|wife|husband|roommate) (?:\w+ ){0,3}\$?\d/,
 // Before and now.
 /\b(?:antes (?:\w+ ){0,2}(?:\w+(?:aba|ia)n?|era|eran|\d)|costaba|valia|used to|last (?:year|time|month)|el (?:ano|mes) pasado|la (?:vez|semana) pasada|la otra vez|yesterday|raised it|went up|subio a|me (?:lo |la )?subi(?:o|eron)|aument\w*)\b/,
 // Ranges and bounds.
 /\b(?:entre|between) \$?\d[\d.,]*(?: ?mil| ?k)? (?:y|and) \$?\d/,/\b(?:de|desde|from) \$?\d[\d.,]*(?: ?mil| ?k)? (?:a|to|hasta) \$?\d[\d.,]*(?: ?(?:mil|k|colones|dolares|dollars)|\d{2})/,/\d(?: ?mil)? ?(?:-|a) ?\$?\d+ ?mil\b(?! (?:la|el|cada|por|c\/u))/,/\b(?:minim[oa]s?|maxim[oa]|minimum|maximum|max|at least|at most|por lo menos|al menos|como mucho|no mas de|up to|menos de|mas de|less than|more than|under|over|arriba de|debajo de|starting at|a partir de|depende|depends)\b/,/\bhasta (?:los |las )?\$?\d{2,}/,
 // Only in some case, or in steps.
 /\bsi (?:pasa\w*|acepta\w*|no\b|son mas|son menos|llev\w*|compr\w*|hay|es mas|fuera\w*|se pasa|quier\w*)|\bif (?:more|less|over|under|they|he|she|its|there|you|i buy)\b|\bonly if\b|\bunless\b|\ba menos que\b|\b(?:first|primer[oa]?s?) (?:\d+ )?(?:hora|hour|visita|visit|dia|day|clase|class|metro\w*|noche|night|mes|month)s?\b(?! (?:is |es |va )?(?:free|gratis)\W*$).*\b(?:y |and |then|luego|despues|las? (?:otr|demas|siguient)|after|rest|free|gratis)/,/\bfor (?:adults|kids|children|students|residents)\b|\bpara (?:adultos|ninos|estudiantes|residentes)\b|\beach way\b|\b2 ?(?:x|por) ?1\b|\bget one free\b/,
 // Not all of it: done, sold, lost, not charged, or not agreed yet.
 /\b(?:solo|solamente|nada mas|only|just)(?: \w+)? (?:hizo|hice|vin\w*|trabaj\w*|lleg\w*|fueron|estuv\w*|worked|did|came|stayed|showed|has|tiene|tengo|traj\w*|hay|quedan?|sirv\w*)\b/,/\b(?:y|solo|ya|and|only) (?:ya |i |only )?(?:vendi|sold)\b|^(?:vendi|i sold|sold) \d+$/,/\b(?:se me \w+|quemar\w*|mal[oa]s?|broken|defect\w*|ya (?:tengo|hice|van|llevo) (?:\w+ )?\d|ya tengo hech\w*|left to go|por definir|no me acuerdo|not sure|creo que|i think)\b/,/\d+ (?:mas|more|extra) (?:gratis|free|regalad\w*|de regalo)\b/,/\b(?:menos|except|excepto|salvo) (?:los |el |las |la |on )?(?:lunes|martes|miercoles|jueves|viernes|sabados?|domingos?|sundays?|saturdays?|feriados?|holidays?)\b/,/\b(?:paga|pays?|cobra) (?:el )?(?:doble|double)\b/,
 // One amount for all of them.
 /\d(?: ?(?:mil|colones|dolares|dollars|k))? (?:(?:por |x )?tod[oa]s?\b(?! (?:el|la|los|las) )|(?:for )?(?:all|everything|the lot|altogether)\b|en total\b|total\b(?! \?))/,/\b(?:for all|por todos|todo en|todos en|todas en|total de|a total of|flat) \$?\d|\b(?:the whole (?:thing|job)|todo el (?:trabajo|brete)) (?:for|at|por|en|a) \$?\d/,
 // Said as a joke, or asked something that is not how much it adds up to.
 /\b(?:ja(?:ja)+|je(?:je)+|ha(?:ha)+|lol|yeah right|si claro|que risa|ni loc[oa])\b/,/\b(?:es legal|es normal|esta bien|es (?:muy )?(?:caro|barato|mucho|poco|justo)|(?:muy|esta|too|so) (?:caro|barato|much|expensive|cheap)|is (?:that|it|this|\$?\d+) (?:good|ok|okay|fair|normal|a lot|too|legal|enough|expensive)|alcanza\w*|enough|que hago|que puedo hacer|what now|what do i do|(?:me )?quier\w* cobrar(?:me)?|(?:want|trying|wants) to charge|por ?que (?:me )?cobr\w*|why)\b/,/\b\d+ of us\b(?!.*\b(?:how much|each)\b)/,/\b(?:quien sabe|ningun[oa]?|none)\b/,
 /\b(?:l[aeo]s?|them|it) (?:venden?|dan?|consigue\w*|hacen?|sells?|does|do) (?:a|for|at|en|por) \$?\d/,/\b(?:bill|recibo|salary|salario|sueldo|alquiler|rent) (?:was|is|came|fue|es|vino|llego|sale)\b/,/(?<!\b\d{1,3} (?:docenas?|dozens?|pares|pairs?)\b.*)\d(?: ?mil| ?k| colones| dollars| dolares)? (?:el par|la docena|the pair|a pair|a dozen|el combo|el paquete)\b/,
 // «Cuánto cloro se le echa»: how much of something, and not how much it adds up to.
 /\bcuant[oa]s? (?!(?:es|era|seria|son|serian|va|van|queda\w*|da|dan|sale\w*|cobro|cobr\w*|pido|me|le|les|nos|se|cuesta|debo|debe|deben|pago|paga|falta\w*|toca|pone\w*|cada|total|todo|de|por|en|voy|llevo|vale|tengo|hay|mas|menos|tiempo|adelanto|vuelto|seria|dinero|plata|iva|y|es)\b)[a-zñ]{3,}/,/\bhow (?:much|many) (?!(?:is|its|it|does|do|did|would|will|should|i|we|he|she|they|now|total|in|for|each|per|left|change|more|money|tax|vat|do|altogether|are|was|to|deposit|a)\b)[a-z]{3,}/,
 // Money changed from one currency to another, for a fee.
 /\b(?:comision|(?:exchange|wire|transfer) fee|transferencia|remesa|western|tipo de cambio|exchange rate)\b/,/\b(?:almuerzo|almorzar|lunch|break|descanso)\b/,
 // Wanted or offered, not agreed; and what comes after «but».
 /\b(?:pero|but|aunque|although|sin embargo)\b(?!.*(?:%|\biva\b|\btax\b|descuent|discount|adelant|deposit|menos|gratis|free|regal|rebaj))/,/\b(?:mi |my )?(?:presupuesto|budget) (?:es|is|de|of|maximo)\b/,
];
/**
 * What a sum is told with. A list of what is NOT a sum never ends («la vecina las vende a 700», «my water bill was 63000»), so the other way too:
 * what is counted goes next to its number, and nearly every other word is one of these. With several that are not, somebody is telling something else.
 */
const DE_CUENTA=/^(?:a|al|an?|and|the|of|for|at|per|each|every|to|in|on|it|its|is|are|was|were|be|as|with|from|by|that|this|these|those|them|then|so|ok|okay|just|also|plus|minus|less|off|half|third|quarter|up|down|front|upfront|i|im|ill|ive|we|well|you|he|she|they|theyre|hes|shes|him|her|his|my|me|our|us|their|please|pls|plz|can|add|added|make|made|put|take|took|took|charge[ds]?|charging|cost|costs|pay|paid|pays|paying|gave|give|gives|got|bill|total|totals|sum|much|how|many|what|whats|will|would|does|do|did|is|price|priced|dollars?|usd|bucks|colones|crc|tax|vat|iva|sales|included?|including|includes|discount|deposit|advance|change|back|split|splitting|between|share|part|parts|payments?|installments?|rest|left|more|another|other|extra|extras|hours?|days?|weeks?|months?|times|twice|visits?|feet|foot|meters?|square|sq|yard|pieces?|units?|labor|labour|materials?|supplies|delivery|transport|quote|job|work|worked|client|customer|wants?|need|needs|now|actually|sorry|wait|no|not|dont|instead|only|btw|same|too|out|monthly|weekly|hourly|daily|bought|sold|sell|selling|buy|hi|hey|hello|thanks|quick|math|calculate|figure|come|comes|came|rate|flat|fixed|asking|said|says|and|or|de|del|la|las|lo|los|el|un|uno|una|unos|unas|y|e|en|con|sin|por|para|que|se|me|mi|mis|su|sus|le|les|nos|son|es|era|eran|fue|fueron|seria|serian|sera|esta|estan|cada|cu|mas|menos|tambien|ademas|otro|otra|otros|otras|extra|ya|ahi|ahora|ah|ay|diay|di|mae|bueno|ok|okey|si|no|entonces|pues|perdon|digo|mejor|mentira|espere|hola|buenas|gracias|porfa|favor|como|cuanto|cuantos|cuanta|cuantas|cual|todo|toda|todos|todas|total|suma|sumele|sume|sumar|agregue|agreguele|agregar|ponga|pongale|poner|puse|meta|metale|meto|quite|quitele|quito|saque|saqueme|cambie|cambiele|suba|baje|deje|dejelo|dejemos|haga|hagale|hago|hice|hicimos|hizo|hacer|haciendo|cobro|cobra|cobran|cobrar|cobre|cobrando|cobraria|cobrarle|cobro|pague|pago|paga|pagan|pagar|pagaron|pagaria|pagando|di|dio|dieron|dan|da|doy|dar|vale|valen|cuesta|cuestan|sale|salen|salio|salieron|queda|quedan|toca|tocan|va|van|voy|vamos|llevo|lleva|llevan|fui|vino|estuvo|trabaje|trabajo|trabajamos|trabajo|trabajos|brete|vendi|vende|vendo|compre|compro|compramos|piden|pide|pidio|pidieron|quiero|quiere|quieren|ocupo|necesito|tengo|hay|colones|colon|dolares|dolar|mil|miles|rojos|tejas|iva|impuesto|incluido|incluida|incluye|descuento|rebaja|rebajo|rebaje|adelanto|anticipo|prima|abono|vuelto|devolver|mitad|medias|resto|entre|reparto|repartir|repartimos|partes|parte|dividir|dividido|divida|personas|persona|horas?|dias?|semanas?|mes|meses|mensual|veces|visitas?|metros?|metro|cuadrados?|cuadrado|lineal|lineales|kilos?|piezas?|unidad|unidades|jornal|mano|obra|materiales|material|transporte|envio|flete|gasolina|cliente|clienta|cuenta|cuentas|precio|precios|presupuesto|cotizacion|cotizar|proforma|factura|eso|esos|esas|esa|este|estos|solo|nada|al|somos|yo|usted|ella|ellos|nosotros|vara|vaina|cosa|cosas|aparte|igual|mismo|hoy|ayer|saca|sacar|saqueme|digame|calcule|calculeme|cuadro|cm|mts?|m2)$/;
const OTRA_PREGUNTA=/\b(?:donde|where|quien(?:es)?|who|alguien|someone|anyone|sera (?:que|de|buen\w*|cierto)|could|may|might|when|cuando|would|ocupo (?:un |una )?(?:\w+ista|\w+ero|\w+or|alguien|tecnico)|conoce\w*|sabe\w* (?:de|si|donde|quien)|recomiend\w*|is (?:that|it|this)|are they|que tal|better)\b|\b(?:calidad|quality)\b/;
/** The words that no sum has a place for: neither what is counted, nor how a sum is told. */
export function palabrasDeMas(t:string):number{
 // What there is so many of, and what an amount is for: up to five words from the number.
 const u=t.replace(/[^a-z0-9ñ%$.,?;:/ ]+/g,' ').replace(/c ?\/ ?u\b/g,'cu').replace(/(\d[\d.,]*)((?: (?!a |at |y |and |pero |but |que |donde |where )[a-zñ]+){1,6})(?= (?:a|at|por|for|x|son|que)\b)/g,'$1').replace(/(\d[\d.,]*(?: ?mil| ?k| colones| dollars| dolares)?) (?:de|del|for|en|por|of|in|para) (?:(?:el|la|los|las|the) )?[a-zñ]+(?: (?:de |of )?[a-zñ]+)?/g,'$1').replace(/(?:^|[,.;:] ?|\b(?:y|and|mas|plus) )(?:(?:el|la|los|las|the) )?(?:[a-zñ]+ ){1,3}(?=(?:(?:son|es|a|at|is|are|sale|cuesta) )?\$?\d)/g,' ');
 return u.split(/[^a-zñ0-9]+/).filter(w=>w.length>1&&!/\d/.test(w)&&!DE_CUENTA.test(w)).length;
}
/** What a message with numbers is, when it is not one sum. null = it can be read as one (or it has no numbers). */
export const noEsCuenta=(texto:string):NoEs|null=>(leida??=unaVezPorTexto(leerNoEs))(texto);
let leida:((texto:string)=>NoEs|null)|undefined;
function leerNoEs(texto:string):NoEs|null{
 let y='',i=0;const ns=numerosDichos(texto).filter(n=>!/^(?:un[oa]?|an?|one)$/i.test(texto.slice(n.index,n.end).trim()));
 for(const n of ns){const s=texto.slice(n.index,n.end);y+=texto.slice(i,n.index)+(/\d/.test(s)?s:String(n.valores[0]));i=n.end;}
 const t=llano(y+texto.slice(i));if(/\b(?:pays?|paga|pagan|pone|ponen) (?:solo |only )?(?:la mitad|half|menos|less|double|el doble|nothing|nada)(?: (?:de|of) (?:lo que|what)\b|$)|\b(?:half the time|la mitad del tiempo|half of what|la mitad de lo que)\b|\b(?:que sea|seria|repartid[oa]) por (?:arbol|casa|persona|metro|familia|cuarto|uso)\b/.test(t))return 'dudoso';
 if(!/\d/.test(t))return /\b(?:con|with) (?:el |the )?(?:iva|tax|vat) (?:o|or) (?:sin|without)\b/.test(t)?'dudoso':null;
 const q=sinOtros(t.replace(/[¿?¡!]/g,m=>m==='?'?'?':' '));
 if(!/\d/.test(q))return 'ajeno';
 // «Estuvo de 7 a 1130»: hours by the clock, and not a range of prices.
 const u=/\b(?:hora|hour|estuvo|trabaj\w*|worked|vino)\b/.test(t)?t.replace(/\b(?:de|from) (?:las )?\d{1,2}(?::\d\d)?(?: ?[ap]m)? (?:a|to|until|hasta) (?:las )?\d{1,2}(?::?[0-5]\d)?(?: ?[ap]m)?(?![\d.,]*\d| ?(?:mil|k|colones|%|la hora|an hour))/g,' '):t;
 // «Paro media hora a almorzar, esa no se paga»: the hours that are not paid have their own place in the sum.
 if(/\b(?:no se (?:la |las )?pag\w*|not paid|unpaid)\b/.test(t)&&(t.match(/\d+(?:[.,]\d+)?/g)??[]).every(x=>Number(x.replace(',','.'))<=1))return null;
 const v=u.replace(/(?<!\d)(\d\d) ?%? ?[/-] ?(\d\d)(?!\d)/g,(x,a,b)=>Number(a)+Number(b)===100?' ':x);if(DUDAS.some(r=>r.test(v)))return 'dudoso';
 // Several words no sum has, and a question that is not how much it is: they went on to something else, with a price in it.
 const demas=palabrasDeMas(t);
 return demas>=2&&OTRA_PREGUNTA.test(t)||demas>=3&&/\?/.test(t)&&!/\b(?:cuanto|how much|total|how many)\b/.test(t)?'dudoso':null;
}
/** Whether the amounts of a message are of two offers, a range, a condition or another person's. */
export const enDuda=(t:string):boolean=>DUDAS.some(r=>r.test(t));
/** What was told before that still counts for a sum: without the numbers that are of nothing, and only what came after the last doubt. */
export function deLaMismaCuenta(mensajes:readonly string[]):string[]{
 const que=mensajes.map(noEsCuenta),i=que.lastIndexOf('dudoso');
 return mensajes.filter((_,j)=>j>i&&que[j]!=='ajeno');
}
