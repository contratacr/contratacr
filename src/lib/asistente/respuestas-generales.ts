import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {enCifras} from '@/lib/asistente/documento-y-montos';

/**
 * PLAIN QUESTIONS (27-Dec-2026, round 71): what to say of an aguinaldo, of SINPE for a visitor, of a septic tank, or of «a guy for stuff around the house»,
 * which got a list of lawyers or the menu. Only what has an official source, read on 27-Dec-2026, or a sum made here:
 *  - aguinaldo: Law 2412, articles 1 to 4 (a month of salary a year, on the average of the twelve months before 1 December, extra hours included; from one
 *    month of work; in proportion to the time served; within the first twenty days of December).
 *  - SINPE Móvil and the simplified record account: Banco Central (bccr.fi.cr): an account in colones, an active mobile line, and what each entity asks; the
 *    simplified one takes a passport.
 *  - septic tank: EPA, «How to care for your septic system»: pumped every three to five years, inspected at least every three. Nothing of Costa Rica was found.
 * For the rest it is said that it is not known, and who does know. The texts are in messages (asistenteApi, gen…): this gives the key. Pure.
 */
type L='es'|'en';
export type General={clave:string;datos?:Record<string,string>;/** What to look for, as a button. */busca?:'septico'|'techos'|'inodoro'|'pintura';/** Said again with the thing they were talking about, and looked for. */di?:'septico';/** The jobs of a handyman, as buttons. */trabajos?:boolean};
const llano=(x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/\s+/g,' ').trim();
const AGUINALDO=/\b(?:aguinaldos?|christmas bonus|(?:thirteenth|13th) (?:month|salary))\b/,SINPE=/\bsinpe\b/,VISITA=/\b(?:turistas?|tourists?|extranjer[oa]s?|foreigners?|pasaporte|passport|sin (?:cedula|dimex|residencia|cuenta)|visiting|visitors?|non ?resident|not a resident|without (?:residency|an? (?:\w+ )?account)|dont have (?:residency|an? (?:\w+ )?account)|no tengo (?:cedula|dimex|cuenta|residencia))\b/;
const SEPTICO=/\b(?:tanques? septicos?|septicos?|septic)\b/,CADA_CUANTO=/\b(?:cada cuant[oa]s?|cada que tanto|how often|how frequently|how many years|cuando (?:toca|hay que|se (?:vacia|limpia))|when (?:should|do) (?:i|you|we))\b/;
const CUANDO=/\b(?:cuando|que dia|que fecha|hasta cuando|plazo|when|deadline|by what date|what day|tarde|late)\b/,PAGA=/\b(?:pag(?:o|ar|arle|arles|amos)|pay|paying)\b/;
/** A paper or a person for it is not a question of how much it is. */
const OTRA_COSA=/\b(?:carta|letter|escrib\w*|write|draft|abogad[oa]s?|lawyers?|contador(?:a|es)?|accountants?|curriculum|resume|cotiz\w*)\b/;
const MESES=['enero|january|jan','febrero|february|feb','marzo|march','abril|april','mayo|may','junio|june','julio|july','agosto|august','se(?:p)?tiembre|september|sept?','octubre|october|oct','noviembre|november|nov','diciembre|december|dec'];
const POR_DIA=/^ ?(?:(?:mil|k|colones|dolares|dollars?|bucks|usd) ?)*(?:por|al|el|la|a|an|per|each|cada|\/) ?(?:dia|day|visita|visit|vez|time)\b/,POR_MES=/^ ?(?:(?:mil|k|colones|dolares|dollars?|bucks|usd) ?)*(?:por|al|el|a|per|each|cada|\/) ?(?:mes|month)\b/,POR_SEMANA=/^ ?(?:(?:mil|k|colones|dolares|dollars?|bucks|usd) ?)*(?:por|al|a la|la|a|per|each|cada|\/) ?(?:semana|week)\b/,DIAS_SEMANA=/^ ?(?:dias?|days?|veces|times) (?:por|a|a la|per|each|cada|\/|de la|in the) ?(?:semana|week)\b/;
/** The month they came in, as its place in the year; -1 = not said. */
const SE_LO_DAN=/\b(?:dar|den|dan|pagar|paguen|pagan|pay|paid|give|get|recib\w*)\b(?: \w+){0,3} (?:en|in|hasta|until) (?:enero|febrero|diciembre|january|february|december)\b/;
const NO_LO_DIERON=/\b(?:(?:no|nunca|ni) (?:me |nos |le |se )?(?:l[oa]s? )?(?:han?|quieren?|quiso|quisieron|pag\w*|dieron|dio|dan|dep\w*)|(?:havent|hasnt|didnt|dont|wont|never|not) (?:\w+ ){0,3}(?:pa(?:id|y)|given?|got\w*|received?)|me l[oa] deben|nothing yet)\b/;
const ENTRO=(t:string)=>SE_LO_DAN.test(t)?-1:MESES.findIndex(x=>new RegExp(`\\b(?:desde(?: el)?|en|since|in|from|entre|entro|started|empec\\w*|empezo)(?: \\w+){0,3} (?:${x})\\b`).test(t));
/** What they earned from 1 December to 30 November, divided by 12. null = something is missing (`falta`). */
function cuentaDeAguinaldo(dichos:readonly string[],l:L):{texto:string}|{falta:('monto'|'dias'|'desde')[]}{
 const t=dichos.map(llano).join(' . '),usd=/\$|\b(?:dolar\w*|dollars?|usd|bucks)\b/.test(t),ns=numerosDichos(t).map(n=>({v:n.valores[0]!,tras:t.slice(n.end),antes:t.slice(0,n.index)}));
 const plata=(v:number)=>!usd&&v<1000?v*1000:v,m=(v:number)=>enCifras(usd?Math.round(v*100)/100:Math.round(v),usd,l),n1=(v:number)=>{const x=String(Math.round(v*10)/10);return l==='es'?x.replace('.',','):x;};
 const porSemana=ns.findLast(n=>POR_SEMANA.test(n.tras)&&!DIAS_SEMANA.test(n.tras)),montos=ns.filter(n=>n.v>=1000||usd&&/^ ?(?:dolares|dollars?|bucks|usd)\b/.test(n.tras)||/[$₡] ?$/.test(n.antes)||/^ ?(?:mil|k)\b/.test(n.tras)),mes=ns.findLast(n=>POR_MES.test(n.tras)),todo=ns.findLast(n=>/\b(?:en total|total)\b/.test(n.antes.slice(-25)+n.tras.slice(0,25))&&n.v>=(usd?50:10000));
 const semana=ns.findLast(n=>DIAS_SEMANA.test(n.tras))?.v??(/\b(?:una vez (?:por|a la) semana|un dia (?:por|a la) semana|once a week|one day a week|weekly)\b/.test(t)?1:/\b(?:twice a week|dos veces (?:por|a la) semana)\b/.test(t)?2:/\b(?:lunes a viernes|(?:monday|mon) (?:to|through|thru|-) (?:friday|fri)|entre semana|weekdays)\b/.test(t)?5:/\b(?:lunes a sabados?|(?:monday|mon) (?:to|through|thru|-) (?:saturday|sat))\b/.test(t)?6:new Set(t.match(/\b(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?=s?\b)/g)??[]).size||null);
 const entro=ENTRO(t),cuantos=ns.findLast(n=>/^ ?(?:meses|months)\b/.test(n.tras))?.v??null,entero=/\b(?:todo el ano|el ano (?:entero|completo)|all year|(?:the )?(?:whole|full|entire) year|(?:hace|tengo|llevo|for|over|mas de) (?:\w+ ){0,2}(?:anos?|years?))\b/.test(t);
 /* December is the first of the twelve, and what is after November is of the next one. */const meses=entero?12:cuantos!==null?Math.min(12,cuantos):entro>=0?entro===11?12:11-entro:null;
 /* «Once a week for 20 bucks»: that is what the visit is. */const dia=ns.findLast(n=>POR_DIA.test(n.tras))??(semana===1&&montos.length===1&&!mes?montos[0]:undefined);
 const sueldo=!mes&&!dia&&!porSemana&&!usd&&montos.length===1&&plata(montos[0]!.v)>=150000&&/\b(?:gano|me pagan|mi (?:salario|sueldo)(?: es)?(?: de)?|i (?:make|earn)|my salary is) (?:como |unos |about )?$/.test(montos[0]!.antes)&&!/\b(?:quincen\w*|biweekly|fortnight\w*|two weeks)\b/.test(t)?montos[0]:undefined;
 const cierra=(gano:number,op:string)=>({texto:`${op} = ${m(gano)}\n${m(gano)} ÷ 12 = ${m(gano/12)}`});
 if(todo&&!dia&&!mes)return {texto:`${m(plata(todo.v))} ÷ 12 = ${m(plata(todo.v)/12)}`};
 const delMes=mes??sueldo;
 if(delMes&&meses)return cierra(plata(delMes.v)*meses,`${m(plata(delMes.v))} × ${n1(meses)} ${l==='es'?'meses':'months'}`);
 if(porSemana&&!dia&&meses){const sem=Math.round(meses*52/12);return cierra(plata(porSemana.v)*sem,`${m(plata(porSemana.v))} × ${sem} ${l==='es'?'semanas':'weeks'}`);}
 if(dia&&semana&&semana<=7&&meses){const sem=Math.round(meses*52/12);return cierra(plata(dia.v)*semana*sem,`${m(plata(dia.v))} × ${n1(semana)} ${l==='es'?semana===1?'día':'días':semana===1?'day':'days'} × ${sem} ${l==='es'?'semanas':'weeks'}`);}
 return {falta:[...(dia||delMes||porSemana?[]:['monto' as const]),...(delMes||semana||porSemana?[]:['dias' as const]),...(meses?[]:['desde' as const])]};
}
/** Said in Costa Rica: what somebody who writes in English has to ask for. */
const EN_ESPANOL:readonly (readonly [RegExp,string])[]=[[/\bgutters?\b/,'canoas'],[/\bdownspouts?\b/,'bajantes'],[/\bdry ?wall|sheet ?rock\b/,'gypsum'],[/\bsepti[ck]\b/,'tanque séptico'],[/\b(?:faucet|tap)\b/,'llave de agua'],[/\b(?:breakers?|electrical panel|fuse box)\b/,'caja de breakers'],[/\b(?:lawn|grass|yard)\b/,'zacate'],[/\bgates?\b/,'portón'],[/\b(?:screens?|bug screens?)\b/,'cedazo'],[/\bsinks?\b/,'fregadero'],[/\btoilets?\b/,'servicio sanitario'],[/\btiles?\b/,'cerámica'],[/\blocks?(?:mith)?\b/,'cerrajero'],[/\bweld\w*\b/,'soldador'],[/\b(?:mason|bricklayer|concrete|masonry)\b/,'albañil'],[/\b(?:carpenter|cabinets?|woodwork\w*)\b/,'ebanista'],[/\bplumb\w*\b/,'fontanero'],[/\belectric\w*\b/,'electricista'],[/\b(?:nanny|babysit\w*)\b/,'niñera'],[/\bfumigat\w*|exterminator|pest control\b/,'fumigador'],[/\btow\w*\b/,'grúa'],[/\b(?:upholster\w*)\b/,'tapicero'],[/\b(?:seamstress|tailor|alterations?)\b/,'costurera'],[/\broof\w*\b/,'techo'],[/\bhandy ?m[ae]n\b/,'todero']];
const COMO_SE_LLAMA=/\b(?:(?:called|call (?:it|them|that|him|her)|say (?:it|that|this)?|name for|word for|the word)\b.*\b(?:in )?(?:spanish|here|costa rica)|(?:in )?spanish (?:for|word|name)|how do (?:i|you) say)\b/;
/** «Stuff around the house», «alguien que haga de todo»: several small jobs, by any name. */
const VARIAS=/\b(?:(?:stuff|things|(?:odd|small|little|random|different|various|several) (?:jobs?|repairs?|things|fixes)|repairs|fixes|projects|chores|bits and pieces) (?:(?:i |we )?(?:need|want) (?:done )?|to (?:do|fix|get done) |that need\w* (?:\w+ )?)?(?:around|at|in|for) (?:the|my|our) (?:house|home|place|apartment|apt|condo|casa)|(?:varias|muchas|unas|algunas|varios|muchos|unos) (?:cos(?:as|illas|itas)|arregl(?:os|itos)|reparaciones|trabajitos) (?:de|en|por|para) (?:la|mi|el|toda la) (?:casa|apartamento|apto)|(?:haga|hace|hacen|que haga) (?:de todo|un poco de todo)|fix(?:es)? (?:a bit of )?everything|a bit of everything)\b/;
/** «I need a guy», and nothing else. */
const ALGUIEN=/^(?:(?:hola|buenas|hi|hello|hey|ok|so|disculpe|please|por favor|es que) )*(?:i need|need|i want|looking for|im looking for|do you have|can you find me|find me|busco|ocupo|necesito|ando buscando|quiero) (?:a )?(?:a guy|guy|someone|somebody|a person|a man|a worker|alguien|una persona|un senor|una senora|un muchacho|a alguien|un trabajador)(?: (?:to help|to help me|help|que me ayude|para que me ayude|please|por favor|urgent\w*|aqui|here))?$/;
const APLICAR=/\b(?:pag(?:o|ar|a)|cuesta|cobran?|costo|gratis|pay|costs?|fee|free|charge)\b.*\b(?:aplicar|postular\w*|apply\w*|application)\b|\b(?:aplicar|postular\w*|apply\w*)\b.*\b(?:pag(?:o|ar|a)|cuesta|cobran?|gratis|pay|costs?|fee|free|charge)\b/;
const UNO_MAS=/^(?:(?:y|and|mas|plus|also|tambien|ah|ay) )*(?:lo otro|el otro|la otra|otro|otra|the other(?: one)?|another|falta\w*)? ?(?:(?:es|son|era|eran|fue|fueron|is|was|are|were|de|of) )*\d+(?:[.,]\d+)?(?: (?:mas|more|colones|dolares|dollars|bucks|usd))?$/,DE_ELLOS=/^(?:(?:y|and|ok|so|entonces) )*(?:(?:cuant[oa]s? (?:es|son|seria|da|suma)|total|en total|whats the total|how much is (?:it|that)|sum[ea]l[oa]s?)(?: (?:todo|eso|en total|total))?|(?:(?:son|es|en|its|theyre|in) )?(?:dolares|colones|dollars|bucks|usd))$/;
/** Only numbers: nobody can tell of what. */
const SOLO_NUMEROS=/^(?:(?:son|eran|es|serian|its|they are|theyre|it was) )?\d+(?:[.,]\d+)?(?:(?: ?(?:,|y|e|and|mas|\+|con) ?)\d+(?:[.,]\d+)?)+$/;
/** Questions that brought a list of who mows the lawn: whether the tax goes on it, how often it is due, the day of the garbage. A price with a number is a sum, and is not here. */
function deQuienLoLleva(t:string):General|null{
 if(/\b(?:busc\w*|ocupo|necesito|recomiend\w*|looking for|i need|find|quien|who|cotiz\w*|quote)\b/.test(t)||t.split(' ').length>18)return null;
 if(/\b(?:iva|vat|sales tax)\b/.test(t)&&!numerosDichos(t).length&&/\b(?:cobr\w*|charg\w*|pag\w*|pay\w*|tengo que|have to|deb[eo]\w*|lleva|legal)\b/.test(t)&&/^(?:(?:y|and|pero|but) )*(?:me|le|les|se|tengo|debo|deben?|puede\w*|es|hay|can|do|does|is|are|should|am|why|por que|cuando|when)\b/.test(t))return {clave:'genPregunteHacienda'};
 if(/\b(?:tap water|agua del (?:tubo|chorro)|water here)\b/.test(t)&&/\b(?:safe|drink|potable|tomar|toma|segura)\b/.test(t))return {clave:'genPregunteLuz'};
 if(/\b(?:basura|garbage|trash|recycl\w*|reciclaje)\b/.test(t)&&/\b(?:que dias?|cuando|a que hora|what days?|when|what time|which day)\b/.test(t))return {clave:'genPregunteMuni'};
 if(CADA_CUANTO.test(t)&&!/\b(?:pag\w*|pay|paid|llam\w*|call|visit\w*|clases?|class(?:es)?|lessons?|medic\w*|pastill\w*|pills?|dose|dosis|vacun\w*|vaccin\w*|desparasit\w*|deworm\w*|perr\w*|gat[oa]s?|dog|cat|puppy|bebe|baby|nin\w*|kid|doctor|dentist\w*|publi\w*|post\w*|contratacr|\bcv\b|curriculum|resume)\b/.test(t)&&/\b(?:cada|often|frequently|toca|service|revis\w*|mantenimiento|maintenance)\b/.test(t)||/^(?:(?:y|and|mas o menos) )*(?:cuanto (?:dura|tiempo dura|me dura)|how long (?:does|do|will|should))\b.*\b(?:pintura|pintada|paint(?: job)?|techos?|roof|baterias?|battery|llantas|tires|filtros?|filter|calentador|water heater|impermeabiliz\w*|sealant|sellador|barniz|varnish)\b/.test(t)&&!/\b(?:tarda|take|llevar|to (?:paint|do|install))\b/.test(t))return {clave:'genCadaCuanto'};
 return null;
}
/** «Son 45 y 20», «y lo otro eran 15», «cuánto es»: only small numbers, added up as they come, and it is asked what money they are. */
function sumaSuelta(dichos:readonly string[],l:L):General|null{
 const xs:string[]=[];for(const x of [...dichos].reverse()){const y=llano(x).replace(/[?!¿¡.]+$/g,'').trim();if(!SOLO_NUMEROS.test(y)&&!UNO_MAS.test(y)&&!DE_ELLOS.test(y))break;xs.unshift(y);}
 const ns=xs.flatMap(x=>numerosDichos(x).map(n=>n.valores[0]!)),t=xs.join(' '),usd=/\$|\b(?:dolares|dollars?|usd|bucks)\b/.test(t),crc=/₡|\bcolones\b/.test(t);if(ns.length<2||ns.length>12||usd&&crc)return null;
 const n=(v:number)=>usd||crc?enCifras(v,usd,l):l==='es'?String(v).replace('.',','):String(v);
 return {clave:usd||crc?'genSuma':'genSumaMoneda',datos:{cuenta:`${ns.map(n).join(' + ')} = ${n(Math.round(ns.reduce((a,b)=>a+b,0)*100)/100)}`}};
}
/**
 * Round 72, sources read on 27-Dec-2026:
 *  - marchamo: La República and Diario Extra (cut-off of the INS): the one of 2027 is paid until 31 December 2026; later with surcharges on each part, and
 *    going around without it brings a fine and the vehicle can be taken off the road.
 *  - dollars or colones: La Nación, on article 48 of the law of the Banco Central: a price can be set in foreign money, and paying in it is not an obligation.
 *  - a toilet that keeps running: EPA WaterSense and the water office of New York: the flapper or the fill valve, and the test with food colouring.
 *  - painting: Bob Vila (United States): a professional, about a day for an average room; 4 hours or more between coats. Nothing of a whole house was found.
 */
const BUSCA_A=/\b(?:busc\w*|ocupo|necesito|recomiend\w*|looking for|i need|need (?:a|an|someone)|find|hire|contrat\w*|cotiz\w*|quote|quien (?:me |lo |la )?(?:arregl|repar|hac|pint|pued)\w*|who (?:can|does|fixes))\b/;
/** «Whats 13% on 46500»: the percent alone, and the amount with it. */
const PORCENTAJE=/^(?:(?:y|and|ok|so|hi|hola|oiga|hey|like|como|por ejemplo|digamos|say|for example) )*(?:(?:whats|what is|how much is|calculate|cuanto (?:es|seria|da)|cual es|calcul\w*|saque\w*) )?(?:the |el |un )?(\d{1,2}(?:[.,]\d{1,2})?) ?(?:%|percent|por ?ciento) (?:of|on|de|sobre|a|para) (?:the |los |las |un total de )?([$₡]? ?\d[\d.,]*(?: ?(?:k|mil))?)( (?:colones|crc|dolares|dollars?|usd|bucks))?$/;
function porcentaje(text:string,l:L):General|null{
 const t=llano(text).replace(/[?!¿¡]+/g,' ').replace(/[.,]+(?=\s|$)/g,' ').replace(/\s+/g,' ').trim(),m=PORCENTAJE.exec(t);if(!m)return null;
 const p=Number(m[1]!.replace(',','.')),v=numerosDichos(m[2]!.replace(/\$/,'').trim())[0]?.valores[0],usd=/\$/.test(m[2]!)||/dolar|dollar|usd|bucks/.test(m[3]??''),crc=/₡|mil/.test(m[2]!)||/colones|crc/.test(m[3]??'');if(!v||!p||usd&&crc)return null;
 const n=(x:number)=>usd||crc?enCifras(x,usd,l):(Math.round(x*100)/100).toLocaleString(l==='es'?'de-DE':'en-US',{maximumFractionDigits:2}),parte=Math.round(v*p)/100;
 return {clave:usd||crc?'genPorcentaje':'genPorcentajeMoneda',datos:{pct:l==='es'?String(p).replace('.',','):String(p),monto:n(v),parte:n(parte),total:n(v+parte)}};
}
/** How the one who does it is called here. */
const OFICIOS:readonly (readonly [RegExp,es:string,en:string,busca?:'techos'])[]=[
 [/\b(?:techos?|canoas?|bajantes?|goteras?|zinc|laminas|roofs?|gutters?)\b/,'hojalatero','roofer','techos'],[/\b(?:tuber\w*|canos?|inodoros?|sanitarios?|llaves? de agua|pipes?|toilets?|faucets?)\b/,'fontanero','plumber'],[/\b(?:electricidad|enchufes?|breakers?|cables|luces|wiring|outlets?)\b/,'electricista','electrician'],
 [/\b(?:cerraduras?|chapas?|llavines?|locks?)\b/,'cerrajero','locksmith'],[/\b(?:muebles de madera|madera|closets?|cabinets?|wood)\b/,'ebanista','cabinetmaker'],[/\b(?:tapiz\w*|forr\w* (?:muebles|sillones)|sillones|upholster\w*)\b/,'tapicero','upholsterer'],[/\b(?:portones?|verjas?|suelda|soldar|gates?|weld\w*)\b/,'soldador','welder'],
 [/\b(?:ropa|ruedos?|vestidos?|clothes|hem)\b/,'costurera','seamstress'],[/\b(?:zapatos?|shoes?)\b/,'zapatero','shoemaker'],[/\b(?:plagas?|cucarachas?|comejen|termitas?|bugs|pests?|termites)\b/,'fumigador','exterminator'],[/\b(?:paredes|muros?|tapias?|cemento|concrete|walls?|bricks?)\b/,'albañil','mason'],
];
const QUIEN_ES=/\b(?:como (?:se (?:le )?(?:llama|dice)|le (?:llaman|dicen))(?: a)? (?:el|la|los|al|quien|a quien|la persona|alguien|el senor|la senora)(?: (?:que|q|quien))? |que (?:nombre|oficio) (?:tiene|es) (?:el|la|quien)(?: que)? |what (?:do you call|is|are|do they call) (?:the |a )?(?:person|guy|one|someone|people|worker|man) (?:who|that) |whats (?:the|a) (?:person|guy|one) (?:who|that) )/;
const INODORO=/\b(?:inodoro|sanitario|servicio sanitario|escusado|excusado|taza del bano|toilet)\b/,CORRE=/\b(?:no (?:deja|para|termina) de (?:correr|llenarse|botar|salir|sonar|tirar)|(?:se )?queda (?:corriendo|botando|tirando)|(?:bota|corre|tira|sale) (?:\w+ )?(?:todo el (?:tiempo|dia)|siempre|sin parar)|(?:keeps?|wont stop|constantly|always|is|still) (?:on )?(?:running|filling|refilling)|runs (?:all the time|constantly|nonstop|all (?:day|night))|running (?:all the time|constantly|nonstop|toilet))\b/;
const REBALSA=/\b(?:rebals\w*|derram\w*|inund\w*|tapad\w*|atascad\w*|overflow\w*|flood\w*|clog\w*|leak\w* (?:on|onto) the floor|por el piso|on the floor)\b/;
const MONEDAS=/\b(?:dolares|dollars?|usd)\b.*\b(?:o|or|vs|y|and)\b.*\bcolones\b|\bcolones\b.*\b(?:o|or|vs|y|and)\b.*\b(?:dolares|dollars?|usd)\b/;
/** «¿Le pago en dólares o en colones al pintor?», «how long does it take to paint a house»: each has its answer, and not a list. */
function deRonda72(t:string,hoy:string,l:L,era:(k:string)=>boolean):General|null{
 if(t.split(' ').length>18)return null;
 /* What comes after each one. */const corta=t.split(' ').length<=9;
 if(corta&&['genMarchamo','genMarchamoLuego'].some(era)&&/\b(?:atras\w*|tarde|late|no (?:lo )?pago|dont pay|miss\w*|despues|after|multa|fine|penalty)\b/.test(t))return {clave:'genMarchamoTarde'};
 if(corta&&era('genInodoro')&&/\b(?:car[oa]|cuest\w*|cuanto|cobr\w*|sale|expensive|cost\w*|how much|price|cheap)\b/.test(t))return {clave:'genInodoroPrecio',busca:'inodoro'};
 if(corta&&era('genMonedaTienda')&&/\b(?:colones|dolares|dollars|card|tarjeta)\b/.test(t))return {clave:'genMonedaTiendaSi'};
 if(/\b(?:dolares|dollars?|usd)\b/.test(t)&&/\b(?:supermercados?|super|tiendas?|sodas?|restaurantes?|comercios?|supermarkets?|stores?|shops?|grocery|restaurants?|bus|buses|taxi)\b/.test(t)&&/\b(?:pag\w*|pay\w*|acept\w*|accept\w*|recib\w*|take|use|usar)\b/.test(t)&&!numerosDichos(t).length&&!BUSCA_A.test(t))return {clave:'genMonedaTienda'};
 if(/\bmarchamos?\b/.test(t)&&(/\b(?:cuando|hasta que (?:dia|fecha)|que (?:dia|fecha)|fecha|plazo|vence\w*|when|due|deadline|by what|last day|what (?:day|date)|ultimo dia|late|tarde|atras\w*|expire\w*)\b/.test(t))&&!BUSCA_A.test(t)){const [a,m]=hoy.split('-').map(Number) as [number,number];return m>=11?{clave:'genMarchamo',datos:{sigue:String(a+1),anio:String(a)}}:{clave:'genMarchamoLuego',datos:{anio:String(a)}};}
 if(QUIEN_ES.test(t)&&!/\b(?:busc\w*|ocupo|necesito|i need|looking for)\b/.test(t)){const o=OFICIOS.find(([r])=>r.test(t));if(o)return {clave:'genOficio',datos:{palabra:o[1],ingles:l==='en'?o[2]:''},...(o[3]?{busca:o[3]}:{})};}
 if(BUSCA_A.test(t))return null;
 if(MONEDAS.test(t)&&/\b(?:pag\w*|pay\w*|cobr\w*|charg\w*|mejor|better|usar?|use|llev\w*|bring|carry|acept\w*|accept\w*|take)\b/.test(t)&&!numerosDichos(t).length&&!/\b(?:cuanto|how much|cambi\w*|exchange|rate|convert\w*|contratacr)\b/.test(t))return {clave:'genMoneda'};
 if(INODORO.test(t)&&CORRE.test(t)&&!REBALSA.test(t)&&!/\b(?:cuanto|how much|cobr\w*|cost\w*|price|precio)\b/.test(t))return {clave:'genInodoro',busca:'inodoro'};
 if(/^(?:(?:y|and|mas o menos|about|oiga|hola|hi) )*(?:cuant[oa]s? (?:tiempo |dias |horas |semanas )?(?:se )?(?:dura\w*|tarda\w*|toma|lleva|ocupa\w*|es)|en cuant[oa]s? (?:tiempo|dias)|how (?:long|many (?:days|hours|weeks))|que tanto (?:dura\w*|tarda\w*))\b/.test(t)&&/\b(?:pint(?:ar|ando|en|an)|to paint|painting|paint (?:a|my|the|our))\b/.test(t)&&/\b(?:casas?|cuartos?|apartamentos?|apto|paredes|fachada|habitaci\w*|house|home|rooms?|bedrooms?|apartment|condo|walls?|exterior|interior|outside|inside)\b/.test(t)&&!/\b(?:cuesta|cobra\w*|cost\w*|charge|last|seca\w*|dry)\b/.test(t))return {clave:'genPintar',busca:'pintura'};
 return null;
}
/** The answer that has to go first, before a sum or a search takes one of its words. */
export function respuestaGeneral(text:string,o:{antes:readonly string[];/** What the assistant said, in order. */dichos:readonly string[];l:L;/** «2026-12-27». */hoy:string;/** There is a list on the screen: «how often» is a question for them. */lista?:boolean;/** Whether an answer was the one of that key. */era:(dicho:string,clave:string)=>boolean}):General|null{
 const t=llano(text).replace(/[?!¿¡.]+/g,' ').replace(/\s+/g,' ').trim(),previos=o.antes.slice(-3).map(llano),ultimo=o.dichos.at(-1)??'',era=(k:string)=>!!ultimo&&o.era(ultimo,k);
 const pct=porcentaje(text,o.l);if(pct)return pct;
 if(t.length>280||OTRA_COSA.test(t))return null;
 const r72=deRonda72(t,o.hoy,o.l,era);if(r72)return r72;
 const deAguinaldo=['genAguinaldo','genAguinaldoFalta','genAguinaldoCuenta','genAguinaldoCuando'].some(era);
 /* «Y no me han dado nada»: what to do when it was not paid. */if((deAguinaldo||AGUINALDO.test(t))&&NO_LO_DIERON.test(t)&&!numerosDichos(t).length)return {clave:/-12-(?:2[1-9]|3[01])$/.test(o.hoy)?'genAguinaldoTarde':'genAguinaldoCuando'};
 if(AGUINALDO.test(t)||deAguinaldo&&(CUANDO.test(t)||SE_LO_DAN.test(t)||numerosDichos(t).length>0||/\b(?:semana|week|desde|since|ano|year|lunes|martes|miercoles|jueves|viernes|monday|tuesday|wednesday|thursday|friday)\b/.test(t)||ENTRO(t)>=0)){
  const pasado=/-12-(?:2[1-9]|3[01])$/.test(o.hoy),cuando=(CUANDO.test(t)||SE_LO_DAN.test(t))&&!/\b(?:cuant[oa]|how much)\b/.test(t);
  if(cuando&&!numerosDichos(t).length)return {clave:pasado?'genAguinaldoTarde':'genAguinaldoCuando'};
  const k=cuentaDeAguinaldo([...o.antes.slice(-5),text],o.l);
  if('texto' in k)return {clave:'genAguinaldoCuenta',datos:{cuenta:k.texto}};
  /* They gave something of it: only the rest is asked. */if(k.falta.length<3)return {clave:'genAguinaldoFalta',datos:{falta:k.falta.join(',')}};
  return deAguinaldo?null:{clave:pasado?'genAguinaldoYa':'genAguinaldo'};
 }
 if(SINPE.test(t)&&(VISITA.test(t)||previos.some(x=>VISITA.test(x))))return {clave:'genSinpe'};
 if(PAGA.test(t)&&/\b(?:como|how|what|que|puedo|can i)\b/.test(t)&&(era('genSinpe')||VISITA.test(t)&&/\b(?:tourist|turista|sin cuenta|without)\b/.test(t))&&!/\b(?:contratacr|marchamo|impuesto\w*|tax\w*|multa|fine|visa)\b/.test(t))return {clave:'genPagar'};
 if(CADA_CUANTO.test(t)&&(SEPTICO.test(t)||previos.at(-1)!==undefined&&SEPTICO.test(previos.at(-1)!)&&!/\b(?:pint\w*|paint|techo|roof|filtro|filter|carro|car|perro|dog)\b/.test(t)))return {clave:'genSeptico',busca:'septico'};
 if(era('genSeptico')||era('genSepticoGente')){
  if(/\b(?:quien|who|alguien|somebody|someone|find|busque\w*)\b/.test(t)&&t.split(' ').length<=12)return {clave:'genSeptico',di:'septico'};
  if(era('genSeptico')&&/\b(?:somos|vivimos|we are|were|there are|its (?:just )?(?:me|us)|solo|only)\b/.test(t)&&t.split(' ').length<=10)return {clave:'genSepticoGente',busca:'septico'};
 }
 if(o.l==='en'&&COMO_SE_LLAMA.test(t)||/\b(?:what (?:are|is|do you call) (?:they|it|that|them|this)(?: called)? in spanish)\b/.test(t)){const de=[t,...[...previos].reverse()].map(x=>EN_ESPANOL.find(([r])=>r.test(x))?.[1]).find(Boolean);if(de)return {clave:'genEnEspanol',datos:{palabra:de}};}
 if(['genNumeros','genSuma','genSumaMoneda'].some(era)){const s=sumaSuelta([...o.antes.slice(-8),text],o.l);if(s&&(UNO_MAS.test(t)||DE_ELLOS.test(t)))return s;}
 if(ALGUIEN.test(t))return {clave:'genAlguien',trabajos:true};
 if(VARIAS.test(t)&&t.split(' ').length<=22)return {clave:'genVarias',trabajos:true};
 if(APLICAR.test(t)&&t.split(' ').length<=14&&!/\b(?:permiso|visa|residenc\w*|credito|loan|prestamo|permit|beca|scholarship)\b/.test(t)||/^(?:y |and |but |pero )*(?:(?:hay|ocupo|tengo) (?:que )?pagar(?: algo)?|do i (?:have to |need to )?pay(?: anything| something)?|is it free|es gratis)(?: (?:para|to|por|for) (?:eso|it|that|aplicar|apply))?$/.test(t)&&previos.slice(-1).some(x=>/\b(?:brete|empleos?|jobs?|vacantes?|aplicar|apply|postular\w*)\b/.test(x)))return {clave:'genAplicar'};
 return (o.lista?null:deQuienLoLleva(t))??(SOLO_NUMEROS.test(t)&&!/ = [₡$]?\d/.test(ultimo)&&!/\?/.test(ultimo)&&numerosDichos(t).length<5?{clave:'genNumeros'}:null);
}
/** Who does know, when it is not known here. The offices of Costa Rica, each by what it is in charge of. */
const QUIEN:readonly (readonly [RegExp,string])[]=[
 [/\b(?:iva|vat|hacienda|impuestos?|tax(?:es)?|factura electronica|declaracion|tribut\w*)\b/,'Hacienda'],
 [/\b(?:visa|residenc\w*|migracion|immigration|dimex|pasaporte|passport|tourist stamp|border run|nomad)\b/,'Migracion'],
 [/\b(?:salario\w*|vacaciones|cesantia|preaviso|horas extras?|feriado\w*|patron\w*|overtime|minimum wage|severance|holiday pay|labor law|employee|empleada)\b/,'Trabajo'],
 [/\b(?:permisos? (?:de|para) (?:construc\w*|constru\w*|remodel\w*)|patente|tapia|lindero|uso de suelo|building permit|zoning|property line|basura|garbage|trash|recycl\w*|reciclaje)\b/,'Muni'],
 [/\b(?:asegur\w*|ccss|la caja|seguro social|ebais|social security)\b/,'Caja'],
 [/\b(?:garantia\w*|warranty|devolucion|refund|consumidor|consumer)\b/,'Tienda'],
 [/\b(?:licencia de conducir|drivers? licen[sc]e|marchamo|dekra|riteve|rtv|placas?|license plate)\b/,'Carro'],
 [/\b(?:medicina|medicamento|dosis|pastilla|medicine|dose|pills?)\b/,'Farmacia'],
 [/\b(?:recibo (?:de|del) (?:luz|agua)|water bill|electric(?:ity)? bill|medidor|meter|apagon|power outage|corte de agua|tap water|agua del tubo|agua potable)\b/,'Luz'],
];
/** What is not known here, said as it is, with who does know it: in place of «I cannot help with that» or of a list that answers nothing. */
export function loQueNoSe(text:string):General{
 const t=llano(text),de=QUIEN.find(([r])=>r.test(t))?.[1];
 return de?{clave:`genPregunte${de}`}:CADA_CUANTO.test(t)?{clave:'genCadaCuanto'}:{clave:'genNoSe'};
}
