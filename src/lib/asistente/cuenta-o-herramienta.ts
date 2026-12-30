import {tonoPedido} from '@/lib/asistente/tono';
import {palabras} from '@/lib/asistente/plegar';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {sinOtros} from '@/lib/asistente/no-es-cuenta';
import {cotizacionSinDueno,leCobraron,enDolares} from '@/lib/asistente/de-quien-la-cotizacion';
import {temaFijo} from '@/lib/asistente/limites';
import {cuentaSimple} from '@/lib/asistente/cuenta-simple';
import {enCifras} from '@/lib/asistente/documento-y-montos';
import {pedidoAparte} from '@/lib/asistente/pedido-aparte';
/**
 * MONEY: A SIMPLE SUM, OR THE TOOL (round 130). A sum that is one of the short list has its result (cuenta-simple.ts). Any other account —several lines, a
 * change, an advance, two clients, two currencies— is not added up here and nothing is asked piece by piece: a short answer and the button to the tool that
 * does it. What each text says of Quotes was looked up in its editor (quote-editor-modal.tsx): lines with quantity and price, the total as they are written,
 * VAT in three ways, a note, only colones; it has no place for a discount or an advance. There is no public tool for receipts or debts. Pure.
 */
type L='es'|'en';type Par=Record<L,string>;
export type DePlata={que:'resultado'|'cotizacion'|'recibo'|'cobro'|'cuenta'|'ofertas';texto:string;/** To collect: the only number of the chat is the amount that is owed. */uno?:string;/** The button to Quotes. */herramienta:boolean;resultados:number[]};
const INICIO:Record<'cotizacion'|'otraVez'|'elTotal'|'recibo'|'cobro'|'cuenta'|'cuentaOtra'|'ofertas'|'escriba'|'aparte'|'adelanto',Par>={
 cotizacion:{es:'Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su cantidad y su precio, y el total se suma solo.',en:'You do that in Quotes: put each job on its own line, with its quantity and price, and the total adds up by itself.'},
 otraVez:{es:'Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el total se vuelve a sumar solo.',en:'Put it that way in Quotes: change, add or remove that line and the total adds up again by itself.'},
 elTotal:{es:'El total le sale en Cotizaciones apenas pone los renglones. Aquí no se lo digo, para no darle un monto equivocado.',en:'Quotes shows you the total as soon as you enter the lines. I do not say it here, so as not to give you a wrong amount.'},
 recibo:{es:'Para el recibo, escríbame en un solo mensaje cuánto recibió, de quién y por qué. Por ejemplo: "recibo para Ana por 45 mil de pintura". Se lo dejo listo para copiar. Si tiene que sumar varios renglones, hágalo primero en Cotizaciones.',en:'For the receipt, write me in one message how much you received, from whom and what for. For example: "receipt from Ana for $90 for painting". I leave it ready to copy. If you have to add up several lines, do it first in Quotes.'},
 cobro:{es:'Puede copiar este mensaje y poner el monto que falta por pagar:\n"Hola. Le escribo por el pago del trabajo de [qué hizo]. Quedan pendientes [monto]. ¿Qué día me lo puede pagar?"\nSi tiene que sumar varios renglones, en Cotizaciones se suman solos.',en:'You can copy this message and put in the amount that is still due:\n"Hello. I am writing about the payment for [what you did]. [Amount] is still due. What day can you pay me?"\nIf you have to add up several lines, Quotes adds them by itself.'},
 cuenta:{es:'Esa cuenta sale mejor por partes. Escríbame una a la vez, por ejemplo "60 mil entre 4", "20 mil menos 7500" o "45 mil más IVA", y le digo cuánto da. Si son varios trabajos o productos, en Cotizaciones se suman solos.',en:'That one works better in parts. Write me one at a time, for example "$60 divided by 4", "$90 minus $35" or "$45 plus VAT", and I tell you what it comes to. If it has several jobs or products, Quotes adds them up by itself.'},
 cuentaOtra:{es:'Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, por ejemplo "60 mil entre 4". O ponga los renglones en Cotizaciones, que los suma solos.',en:'You can work that out step by step, with one simple sum in each message, for example "$60 divided by 4". Or put the lines in Quotes, which adds them up by itself.'},
 ofertas:{es:'Para escoger, compare lo mismo contra lo mismo: que cada una diga por escrito si trae los materiales, el IVA, la garantía y cuánto tarda. Si una viene sin IVA, escríbame solo ese precio, por ejemplo "75 mil más IVA", y le digo en cuánto queda.',en:'To choose, compare like with like: each one should say in writing whether it has the materials, the VAT and the warranty, and how long it takes. If one comes without VAT, write me only that price, for example "$75 plus VAT", and I tell you what it comes to.'},
 adelanto:{es:'Si quiere saber cuánto es el adelanto, escríbame el precio y la parte que le piden, por ejemplo "30% de 215 mil". Al pagarlo, pida un recibo con el monto y lo que falta.',en:'If you want to know how much the deposit is, write me the price and the part they ask for, for example "30% of $215". When you pay it, ask for a receipt with the amount and what is left.'},
 aparte:{es:'Eso no se lo puedo contestar aquí con seguridad. Su cuenta la sigue en Cotizaciones cuando guste.',en:'I cannot answer that here for sure. You can go on with your account in Quotes whenever you like.'},
 escriba:{es:'Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo le queda lista para enviar o descargar.',en:'I do not write it here: in Quotes you enter the lines, and there it is ready to send or download.'},
};
const NOTA:Record<'iva'|'baja'|'adelanto'|'dolares'|'dos',Par>={
 iva:{es:'El IVA se escoge ahí mismo.',en:'You choose the VAT right there.'},baja:{es:'Si hay descuento, ponga el precio ya rebajado.',en:'If there is a discount, enter the price already reduced.'},
 adelanto:{es:'El adelanto se anota en "Nota"; la herramienta no lo resta.',en:'Put the advance under "Note"; the tool does not take it off.'},dolares:{es:'Los precios van en colones; si le pagan en dólares, anótelo en "Nota".',en:'Prices go in colones; if you are paid in dollars, write it under "Note".'},dos:{es:'Haga una para cada cliente.',en:'Make one for each client.'},
};
const llano=(x:string)=>palabras(x),TODOS=Object.values(INICIO).flatMap(p=>[p.es,p.en]);
/** One of these answers, or a result: the account is what they are talking about. */
export const esDePlata=(d:string):boolean=>TODOS.some(t=>d.startsWith(t.slice(0,60)));
/** The tool was opened, or it was asked whose quote it is. */
const A_COTIZAR=/^(?:Las cotizaciones para sus clientes se hacen|Quotes for your clients are made|¿La cotización es para un cliente suyo|Is the quote for a client of yours|El monto lo pone usted|You set the amount)/;
export const esResultado=(d:string):boolean=>/^(?:(?:Así lo entendí|This is how I read it): |[₡$]?[\d.,]+ [×+÷−] |El \d[\d,]* % de |\d[\d.]*% (?:of|VAT on) )[^\n]*$/.test(d.trim());
const DOCUMENTO=/\b(?:lista de precios|price (?:list|sheet)|cotiz\w*|cotis\w*|proformas?|presupuestos?|facturas?|facturar\w*|facturit\w*|quotes?|quoting|estimates?|invoic\w*|bill (?:for|to|my|this|a|the|him|her|them|mr|mrs)|(?:make|write|prepare) (?:a|the|me a) bill)\b/,RECIBO=/\b(?:recib(?:o|os|ito)|comprobante|receipts?)\b(?! (?:de |del )?(?:la )?(?:luz|agua|ice|telefono|internet|pago de))/,
 ESCRITO=/\b(?:mensaj\w*|carta|nota|texto|recordatorio|escrib\w*|redact\w*|messages?|letter|note|text|reminder|write|draft|(?:el|un|the|a) whats\w*)\b/,DEUDA=/\b(?:cobr\w*|deb[eao]n?|deuda|pendiente|pag\w*|falta\w*|owes?|owed|owing|unpaid|collect|payment|pay|debt)\b/,
 PIDE=/\b(?:cuanto(?: \w+){0,3}? (?:es|son|da|dan|seria|serian|sale|salen|queda|quedan|quedaria|cobro|cobrar\w*|deben?|debo|falta|faltan|toca|tocaria|paga|pago|pone|ponemos|pagamos|gano|gane|gana\w*|sobra|va|voy|llevo|total|todo|vuelto|digo|hay que|me tienen (?:que|q)|cada|dar|doy|por (?:semana|mes|quincena|dia|persona)|devuelv\w*|devolver\w*|regres\w*)|en cuanto (?:(?:lo |la |los |las )?vendo|queda|sale|da)|de a (?:cuanto|como)|cuant[oa]s? plata|total(?:es)?|totalice|saldo|sum[ae]\w*|vuelto|la cuenta|las cuentas|calcul\w*|how much|whats? (?:left|the (?:total|balance|deposit|change)|each|my|his|her|that)|what (?:do|does|did) (?:i|we|he|she|they|it|each)|total(?:s|ed)?|add (?:it|them|this|that|these|those|up|the)|balance|sum|final (?:number|price|amount)|left over|per (?:person|couple|head)|(?:get|give) back|do i owe|cuanto era|do the math|calculate|work out|figure out)\b/,
 VENTA=/\b(?:client\w*|clienta\w*|customers?|cobr[oéea]\w*|cobrarle\w*|le (?:hice|instale|pinte|vendi|cobro|hago)|i (?:charge|did|bill|sold)|charging|vend[io]\w*|mano de obra|labor|labour|materiales|materials)\b/;
/** Not an account: what is fair, the law of the job, a price they look for, something they publish, a paper of the house. */
const LEY=/\b(?:salario\w*|sueldo\w*|aguinaldo|liquidacion|prestaciones|cesantia|preaviso|vacaciones|feriado|horas extras?|overtime|severance|salary|wages?|despid\w*|fired)\b/,OTROS=/\b(?:car[oa]s?|barat[oa]s?|normal|justo|fair|cheap\w*|expensive|reasonable|conviene|vale la pena|worth|publi\w*|anunci\w*|post|promo\w*|curricul\w*|cv|resume|hoja de vida|experiencia|contrato|rental agreement|lease|marchamo|estaf\w*|scam\w*|(?:tengo|mi|de) presupuesto|budget|constancia|(?:necesito|ocupo|quiero|need|want|get)(?: un| a)? (?:prestamo|loan)|prestan|como (?:le|les|hago|aviso)|(?:que|q) hago|how do i|what do i ask|should i (?:ask|charge)|legit|malas|calidad|a q(?:ue)? hora|tarifas?|abogad\w*|lawyer|usuario|contrasena)\b/,NO={test:(t:string)=>LEY.test(t)||OTROS.test(t)};
/** A place to rent, told or looked for. */
const DE_ALQUILER=/\b(?:alquil\w*|rent|rental|apartamento|apartment)\b/;
const BUSCA=/\b(?:busco|buscando|quien (?:me |les? )?(?:hace|haga|arregl\w*|repar\w*|pint\w*|instal\w*|puede|vende)|recomiend\w*|donde (?:consigo|hay|compro|encuentro)|looking for|find me|who (?:can|does|fixes|sells)|where can|recommend)\b/;
/** Of somebody else who charges them. */
const AJENA=/\b(?:(?:me|nos) (?:cotizaron|cotizo|dieron|pid\w*|cobra\w*|quiere\w* cobrar)|(?:he|she|they|\w+er|\w+or) (?:quoted|charged|charges|wants|is asking)|my \w+ (?:quoted|charged|wants))\b/;
const CAMBIO=/\b(?:mejor|cambi\w*|corri\w*|equivo\w*|perdon|digo|en vez|quit\w*|elimin\w*|borr\w*|agreg\w*|sum\w*|anad\w*|pong\w*|ponga\w*|falt\w*|olvid\w*|rebaj\w*|descuent\w*|iva|impuesto|adelant\w*|abon\w*|anticipo|deposit\w*|mas|menos|sin|son|eran|fueron|igual|gratis|regal\w*|mitad|resto|tractos|pagos|cuotas|dolares|colones|escrib\w*|escribal[oa]|listo|texto|write|done|finish\w*|otr[oa]s?|tambien|al final|actually|sorry|instead|change|remove|take|add|plus|minus|less|off|discount|tax|vat|advance|half|third|tercio|up ?front|rest|installments?|dollars?|also|another|forgot|wait|make it|leave|drop|skip\w*|free|same|without|with|more|no)\b/;
const A_NOMBRE=/^(?:(?:y|and|es|its|the client is|el cliente es|la clienta es) )*(?:(?:para|for|a nombre de) )?(?:don|dona|el senor|la senora|mr|mrs|ms|miss) [a-z]+(?: [a-z]+){0,3}$/;
const ESCRIBA=/\b(?:escrib\w*|listo|texto|write|done|finish\w*|text)\b/;
const OTRO_CLIENTE=/\b(?:otr[oa] client\w*|(?:para|a) (?:el|la) otr[oa]|dos clientes|another (?:client|customer)|other (?:client|customer)|new (?:client|customer)|two (?:clients|customers))\b/;
const UNO=/^(?:un|una|uno|an?|one)$/i,montos=(x:string)=>{const q=sinOtros(x);return numerosDichos(q).filter(n=>n.monto||enDolares(q,n)||/^\s*(?:₡|\$|colones|rojos?|tejas?|bucks)/i.test(q.slice(n.end))||/[₡¢$]\s*$/.test(q.slice(0,n.index)));},cifras=(x:string)=>{const q=sinOtros(x);return numerosDichos(q).filter(n=>!UNO.test(q.slice(n.index,n.end).trim()));};
/** «Tengo 50 mil para pintar la casa»: what they have to spend, not an account. */
const PARA_ALGO=/^(?:tengo|cuento con|i have|ive got) \$?\d[\d.,]*(?: ?(?:mil|k))?(?: \w+)? (?:para|to|for|de presupuesto)\b|\b(?:mi presupuesto|my budget)\b/;
/** Of a job that somebody did to them: «la vino a ver, cobro 15 mil y sigue sin enfriar». */
const DE_SU_CASO=/\b(?:vino|sigue (?:sin|igual)|quedo mal|no (?:volvio|termino|sirve|funciona)|no me (?:contesta|responde|atiende)|ni (?:contesta|responde)|desaparecio|(?:stopped|not|isnt|wont) (?:answer\w*|reply\w*|respond\w*)|ghosted|nunca (?:volvio|vino|termino)|never (?:came|finished|showed)|still (?:not|broken|leaking))\b/;
/** Another paper is being told: a phone number or a salary in it is of that paper. */
const PAPEL=/\b(?:carta|letter|curricul\w*|cv|resume|constancia|reclamo|complaint|papel (?:donde|que)|empleo|vacante|job (?:post|ad)|(?:busco|necesito|ocupo) (?:un |una )?(?:mesero|salonero|cocinero|ayudante|empleada))\b/;
const enOtroPapel=(texto:string,antes:readonly string[]):boolean=>{const t=llano(texto);return !DOCUMENTO.test(t)&&!RECIBO.test(t)&&!PIDE.test(t)&&antes.slice(-9).some(x=>{const y=llano(x);return PAPEL.test(y)&&!/\b(?:cobr\w*|collect|owes?)\b/.test(y);})&&!antes.slice(-3).some(x=>DOCUMENTO.test(llano(x)));};
/** Two or more offers to choose from, and none of them is theirs. */
const UNA=/\b(?:uno (?:me |de |cobra|pide|dice)|(?:el )?primer(?:o|a| \w+) (?:me )?(?:cobra|pide|dice|ofrece|cotizo)|first (?:one|\w+(?= (?:says|said|quoted|wants|charges)))|one \w+ (?:says|said|quoted|wants|charges)|op(?:tion|cion) (?:a|1)\b|(?:\w+ )?one (?:quoted|says|said|wants|charges)|un \w+ me (?:pide|cobra|dice)|(?:dos|tres|cuatro|[2-5]|two|three|four) (?:cotizaciones|proformas|presupuestos|ofertas|quotes|estimates|offers)|me cotizaron|quoted me)\b/,OTRA=/\b(?:otr[oa]|el segund[oa]|segund[oa] \w+|second|the other|op(?:tion|cion) (?:b|2)|another|cual|which)\b/;
const deOfertas=(xs:readonly string[]):boolean=>{const T=xs.map(llano).join(' . ');return UNA.test(T)&&OTRA.test(T)&&xs.flatMap(montos).length>0&&xs.flatMap(cifras).length>1&&!/\b(?:cotiza(?:r|cion)? (?:para|a)|proforma para|(?:quote|estimate) for|client\w*|customer)\b/.test(T);};
/** For an answer that did not understand it, with money in what they wrote or an account open: what to say instead. null = it stays. */
export function siNoSeEntendio(texto:string,o:{antes:readonly string[];ultima:string;l:L}):string|null{
 const t=llano(texto),{ultima,l}=o,abierta=esDePlata(ultima)||A_COTIZAR.test(ultima),hay=montos(texto).length>0;if(BUSCA.test(t)||PARA_ALGO.test(t)||OTRA_COSA.test(t)||RENGLON.test(t)!==true&&NECESITA.test(t))return null;
 if(enOtroPapel(texto,o.antes)||A_DOS.test(t))return null;
 if(A_COTIZAR.test(ultima)&&leCobraron(texto))return null;
 if(LEY.test(t))return hay&&PIDE.test(t)?INICIO.cuentaOtra[l]:null;
 const previos=o.antes.slice(-3).filter(x=>!NECESITA.test(llano(x))&&!PARA_ALGO.test(llano(x))&&!BUSCA.test(llano(x)));
 if(abierta&&/^\s*¿|\?\s*$/.test(texto)&&!cifras(texto).length&&!PIDE.test(t))return INICIO.aparte[l];
 /* One more amount of what they were telling. */if(cifras(texto).length&&o.antes.slice(-5).some(x=>RECIBO.test(llano(x))))return INICIO.recibo[l];
 if((cifras(texto).length||/\b(?:mitad|half|doble|double|gratis|free)\b/.test(t))&&previos.some(x=>montos(x).length>0||(hay||ENTRA.test(t))&&(REPARTE.test(llano(x))||ENTRA.test(llano(x)))))return INICIO.cuenta[l];
 if(RENGLON.test(t)||numerosDichos(texto).length>1&&(ENTRA.test(t)||/\b(?:(?:plus|mas|x|labor|parts) \d|a \d{3,})/.test(t)))return INICIO.cuenta[l];
 if(/\b(?:cuant[oa]s|how many) (?:horas|hours|dias|days|metros|meters)\b/.test(t)&&!/\bno se\b/.test(t)&&[texto,...o.antes.slice(-1)].some(x=>cifras(x).length>0))return INICIO.cuentaOtra[l];
 if(/^(?:cuanto (?:es|seria)|how much is|whats) (?:el vuelto|the change|la cuenta|the sum|la suma)$/.test(t))return INICIO.cuentaOtra[l];
 if(esPregunta(texto)||/\b(?:whats?|who|how|when|where|why|que es|cual|quien|cuando|donde|por que)\b/.test(t)&&!PIDE.test(t))return null;
 if(abierta&&(A_COTIZAR.test(ultima)||[INICIO.cotizacion,INICIO.otraVez,INICIO.elTotal,INICIO.escriba].some(p=>ultima.startsWith(p[l].slice(0,40)))))return INICIO.otraVez[l];
 if(abierta&&cifras(texto).length)return INICIO.cuentaOtra[l];
 /* The part of a sum that they told one message before: «y si se va uno», «one of us drove it two extra days for 60 more». */if(o.antes.slice(-2).some(abreCuenta))return INICIO.cuenta[l];
 if(cifras(texto).length&&o.antes.slice(-3).some(x=>DOCUMENTO.test(llano(x))))return INICIO.cotizacion[l];
 return hay&&!OTROS.test(t)&&!DE_ALQUILER.test(t)&&(cifras(texto).length>1||/\b(?:iva|vat|mitad|half)\b/.test(t)||PIDE.test(t))?INICIO.cuenta[l]:null;
}
/** «Ocupo un fontanero y hacerle un recibo a un inquilino»: two requests. */
const A_DOS=/^(?:ocupo|necesito|quiero|i need) (?:un|una|an?) \w+ (?:y|and) /;
/** Between several people. A «split», in Spanish, is an air conditioner. */
const REPARTE=/\b(?:splitting|split (?:it|the|a|an|this|that|\d+|between|among|with|evenly)|repart(?:ir\w*|imos|a|e|an|en|amos|alo|irl\w*)|dividi\w*|(?:somos|eramos|fuimos|we are|we were) \d|entre (?:los|las|todos|\d)|\w+ of us|mi \w+ y yo (?:pagamos|alquilamos|compramos))\b/;
/** What they need done, not an account. */const NECESITA=/\b(?:necesito|ocupo|quiero|quisiera|i need|need an?|i want|looking)\b/;
/** It asks for something that is not the figure: «y con iva?» is of the account. */
const esPregunta=(x:string):boolean=>/[?¿]/.test(x)&&!PIDE.test(llano(x))&&!/\b(?:iva|vat|tax|colones|dolares|dollars|usd)\b/.test(llano(x));
/** So much for each hour or day, with how many. */
const TARIFA=/\b\d[\d.,]*(?: (?:mil|colones|dolares|dollars))? (?:an?|per|the|la|el|por|al) (?:hour|hora|day|dia|night|noche|week|semana)\b/;
/** So many things at a price each. */
const RENGLON=/\b(?:\d+|dos|tres|cuatro|cinco|seis|two|three|four|five|six) (?:[a-z]+ ){1,6}(?:a|at|de|por|x) (?:\d+(?: \d{3})*(?: (?:mil|k|colones|dolares|dollars|cents|rojos))? (?:(?:[a-z]+ ){0,2}(?:cada un[oa]|each|c u|cu|apiece)|(?:el|la|por|an?|per) [a-z]+)\b|\d+(?: \d{3})?(?: mil|k)\b|\d+ \d{3}\b(?! (?:metros|kilometros|meters))|\d{4,}\b(?! (?:metros|meters)))|\b\d+ (?:horas|hours|hrs|dias|days|metros|meters|feet) (?:a|at|de) \d{2,}\b/;
/** What came in and what they spent, half now and half later, or a price with its tax. */
const ENTRA=/\b(?:vend[io]|sold|made|gaste|gastamos|spent|me costo|cost me)\b/,A_MEDIAS=/\b(?:mitad|half|tercio|third)\b.{0,30}\b(?:ahora|ya|empezar|inicio|terminar|now|up ?front|first|start|later)\b/,CON_IVA=/\b(?:iva|impuestos?|vat|tax)\b(?: \w+){0,2} (?:incluid\w*|included|in it)|\b(?:mas|plus|sin|con|before|without|with) (?:el |the )?(?:iva|impuestos?|vat|tax)\b/;
/** They make the quote: it is not one that they ask for. */
const HACE_COTIZACION=/\b(?:hacer(?:le)?|haciendo|haga\w*|hageme|hagam\w*|elaborar|prepar\w*|armar|armando|escrib\w*|apunte|make|making|do|doing|putting together|write|writing|prepare)\b[^.]{0,25}\b(?:cotiz\w*|cotis\w*|proforma|presupuesto|quote|estimate)\b|\b(?:cotizacion|cotisacion|proforma|quote|estimate)\b(?: \w+){0,3} (?:para|for|a) (?:don|dona|un cliente|una clienta|la senora|el senor|a (?:client|customer|lady|guy|man|woman)|mr|mrs|ms)\b|\b(?:voy a|tengo que|ocupo|necesito) cotizar(?:le)?\b|^(?:es )?para (?:la|una) (?:cotizacion|proforma)\b/;
/** «20 off of 35k», «35 con 5 de descuento»: it can be read in two ways, so it has no result, and it is not a search. */
const REBAJA=/\b\d+(?: (?:mil|k))? off (?:of |on |de )?\$?\d|\b\d+(?: \d{3})?(?: (?:mil|k|colones))? con \d+(?: \d{3})?(?: (?:mil|k|colones))? de (?:descuento|rebaja)\b/;
/** Two prices, each one per something: «$80 per half day, $140 full day». */
const POR_CADA=/\d (?:per|por) (?:half |cada )?[a-z]+/;
/** A letter or a message to collect, even if it names the invoices. */
const DE_COBRO=/\b(?:carta|mensaj\w*|nota|texto|recordatorio|letter|message|note|reminder)\b(?: \w+){0,8}? (?:de cobro|cobrar\w*|collect|hasnt paid|has not paid|didnt pay|owes?|no (?:me |nos )?(?:ha |han )?pag\w*|(?:me|nos) deben?)\b/;
const PARTE_DE=/\d ?(?:%|por ?ciento|percent) (?:de|del|of|sobre|on) (?:los |las |the )?[₡$]?\d/i;
/** «Adelanto del mueble», «tengo que dar el adelanto del mueble, 60 mil»: what is paid first, and not something they look for. */
const DEL_ADELANTO=/^(?:(?:es|el|un|the|a|para|for|tengo que|debo|voy a|hay que|i have to|i need to|me piden|dar|pagar|pay|give) )*(?:adelanto|anticipo|abono|prima|deposit|down payment|advance) (?:del?|para|for|on|of) (?:el |la |los |las |un |una |the |my |mi )?\w+(?: \d[\d ]*(?: mil| k)?(?: colones| dolares| dollars)?)?$|^(?:the |a )?(?:furniture|sofa|table) deposit$/;
/** Whether the model may read this message as one short sum (cuenta-leida.ts): it asks for a figure, it is no paper nor message, and it does not lean on an account of before. */
export function valeLeerla(texto:string,o:{antes:readonly string[];dichos:readonly string[]}):boolean{
 const t=llano(texto);if(DOCUMENTO.test(t)||RECIBO.test(t)||DE_COBRO.test(t)||ESCRITO.test(t)&&DEUDA.test(t)||NO.test(t)||BUSCA.test(t)||!PIDE.test(t)&&!PARTE_DE.test(texto)&&!/\b(?:cuanto|how much|what|iva|tax|vat|split|divid\w*|repart\w*|gan[oe]|queda)\b/.test(t))return false;
 if(!o.antes.slice(-3).some(x=>montos(x).length>0))return true;const u=o.dichos.at(-1)??'';
 return (esResultado(u)||[INICIO.cuenta,INICIO.cuentaOtra].some(p=>[p.es,p.en].some(y=>u.startsWith(y.slice(0,40)))))&&!/^(?:y|and|entonces|so|ahora|now|then|pero|but|con|with|mas|menos|plus|minus|tambien|also)\b|\b(?:eso|esos|esa|esas|ese|that|those|them|lo de antes|los otros|the others|the rest|el resto|tambien|also|lo mismo)\b/.test(t);
}
/** A message that begins an account, by itself or with what they had told. */
export function abreCuenta(x:string):boolean{
 const t=llano(x);if(NO.test(t)||BUSCA.test(t)||PARA_ALGO.test(t)||A_DOS.test(t)||/\b(?:garantia|warranty)\b/.test(t)&&!montos(x).length||DE_ALQUILER.test(t)&&!DOCUMENTO.test(t)&&!RECIBO.test(t)&&!PIDE.test(t)&&!REPARTE.test(t)&&!TARIFA.test(t))return false;
 const m=montos(x).length,n=cifras(x).length;
 /* «Necesito saber el 30% de 215000 para el adelanto del mueble»: a figure, not a piece of furniture. */if(m&&PARTE_DE.test(x)&&(PIDE.test(t)||/\b(?:saber|necesito|ocupo|need|adelanto|deposit)\b/.test(t)))return true;
 const n0=numerosDichos(x).filter(k=>!UNO.test(x.slice(k.index,k.end).trim())).length,ajena=leCobraron(x)||AJENA.test(t);
 if(REBAJA.test(t)||m&&DE_COBRO.test(t)||m&&/\bcobrar\w*\b/.test(t)&&/\bdeben?\b/.test(t)&&!ajena||n>1&&POR_CADA.test(t)&&!NECESITA.test(t)&&!/[?¿]/.test(x)&&!DE_SU_CASO.test(t))return true;
 if((DOCUMENTO.test(t)||RECIBO.test(t))&&(m||n>1)&&!ajena&&(!/\?/.test(x)||PIDE.test(t)||HAGA.test(t)))return true;
 if(RECIBO.test(t)&&HAGA.test(t)&&!ajena&&!/\bsinpe (?:movil )?(?:al|at|to)\b/.test(t))return true;
 if(!/[?¿]/.test(x)&&!ajena&&!leCobraron(x)&&HACE_COTIZACION.test(t)&&!/\b(?:tambien|also|ademas)\b/.test(t))return true;
 if(!NECESITA.test(t)&&!DE_SU_CASO.test(t)&&(RENGLON.test(t)||n>1&&ENTRA.test(t)||m&&(A_MEDIAS.test(t)||CON_IVA.test(t))))return true;
 if(n0>1&&/\b(?:ocupo|necesito|quiero|voy a|need to|want to|going to) (?:cobrar\w*|charge)\b/.test(t))return true;
 if(ESCRITO.test(t)&&DEUDA.test(t)&&m||REPARTE.test(t)&&(m||n>1)||n0>2&&m&&/\b(?:mano de obra|labor|materiales|materials)\b/.test(t)&&!ajena||TARIFA.test(t)&&n0>1&&(!ajena||/\?/.test(x))&&!NECESITA.test(t))return true;
 if(PIDE.test(t)&&(m&&(n0>1||!ajena||/\b(?:iva|vat|tax)\b/.test(t))||n>1&&VENTA.test(t)))return true;
 return !/[?¿]/.test(x)&&!leCobraron(x)&&!DE_SU_CASO.test(t)&&cifras(x).some(n=>n.monto||n.valores.some(v=>v<1950||v>2050))&&!/\bsinpe (?:movil )?(?:al|at|to)\b/.test(t)&&(!ESCRITO.test(t)||DOCUMENTO.test(t))&&cotizacionSinDueno(x)==='dictada';
}
/** A paper or a charge that is being told. */
const esCuenta=(t:string):boolean=>(DOCUMENTO.test(t)||RECIBO.test(t)||ESCRITO.test(t)&&DEUDA.test(t)||ABRE_SOLA.test(t))&&!BUSCA.test(t);
const HAGA=/\b(?:haga\w*|hagam\w*|hace|hacer\w*|necesito|ocupo|quiero|prepar\w*|escrib\w*|redact\w*|ayud\w*|make|write|need|want|prepare|draft|help|send)\b/;
/** «Necesito hacerle la cuenta a un cliente», with no amount yet. */
const ABRE_SOLA=/^(?:(?:hola|buenas|hi|hello|necesito|ocupo|quiero|tengo que|voy a|me ayuda\w*|a|i need to|i want to|help me) )*(?:hacer\w*|sacar\w*|pasar\w*|preparar\w*|make|do|prepare) (?:(?:le|la|una|las|the|a) )?(?:cuentas?|bill) (?:a|de|para|for) (?:(?:un|una|mi|la|el|a|my) )?(?:client\w*|customer)\b/;
const OTRA_COSA=/^(?:(?:ok|bueno|y|and|so) )*(?:gracias|muchas gracias|thanks|thank you|listo|perfecto|ok|hola|chao|bye)\b/;
/** What to say of a message about money. null = it is not one, or it is of something else that is open. */
export function dePlata(texto:string,o:{/** All they wrote before. */antes:readonly string[];/** All the assistant said. */dichos:readonly string[];l:L;/** A resume or a letter is being told. */papel?:boolean}):DePlata|null{
 const {l}=o,t=llano(texto);if(texto.length>1200)return null;
 const ultima=o.dichos.at(-1)??'',abierta=esDePlata(ultima)||A_COTIZAR.test(ultima),tras=abierta||esResultado(ultima)||/* One answer about something else in between. */(d=>esDePlata(d)||esResultado(d))(o.dichos.at(-2)??'');
 const simple=cuentaSimple(texto,l);
 /* With an account open, a line that is only told is one more line: its product is not the total. */if(simple&&(!abierta||simple.pide)&&!(!simple.pide&&o.antes.slice(-3).some(x=>montos(x).length>0||numerosDichos(x).length>1||!!esCuenta(llano(x))))&&!(tras&&/\b(?:en total|todo|total)\b/.test(t)))return {que:'resultado',texto:simple.texto,herramienta:false,resultados:simple.resultados};
 const di=(k:keyof typeof INICIO,que:DePlata['que'],notas:string[]=[]):DePlata=>({que,texto:[INICIO[k][l],...notas].join(' '),herramienta:true,resultados:[]});
 /* The message to collect or the receipt is on screen, and now they say how much came in, or another amount: nothing is taken off. */if(cifras(texto).length&&!/\b(?:dias|days|semanas|weeks|meses|months)\b/.test(t)&&/\b(?:pag\w*|dio|abon\w*|deposit\w*|paid|gave|sent|mand\w*|debe|owes?|son|eran|falta\w*|resto|rest)\b/.test(t)||/\b(?:mitad|half)\b/.test(t)){
  if(/^(?:Puede copiar este recibo|You can copy this receipt)/.test(ultima))return di('recibo','recibo');
  if(o.dichos.slice(-2).some(d=>/(?:Quedan pendientes|is still pending|Le escribo por el (?:pago|saldo)|I am writing about the (?:payment|\$|₡))/.test(d))&&!DOCUMENTO.test(t))return di('cobro','cobro');
 }
 if(o.papel&&!DE_COBRO.test(t)||!montos(texto).length&&(f=>!!f&&f!=='limite-legal'&&f!=='fuera')(temaFijo(texto))&&!(PIDE.test(t)&&o.antes.slice(-2).some(x=>cifras(x).length>1))||pedidoAparte(texto,l,true))return null;
 if((montos(texto).length||/\b(?:cual|which)\b/.test(t))&&(!esDePlata(ultima)||ultima.startsWith(INICIO.ofertas[l].slice(0,40)))&&deOfertas([...o.antes.slice(-3),texto]))return {que:'ofertas',texto:INICIO.ofertas[l],herramienta:false,resultados:[]};
 if(enOtroPapel(texto,o.antes))return null;
 const abre=abreCuenta(texto)||ABRE_SOLA.test(t)||DEL_ADELANTO.test(t),previos=o.antes.slice(-6),/* «6 sillas a 22 mil», «me dio 50 mil», «¿cuánto falta?»: told in several messages. */junta=!abre&&!NO.test(t)&&!/\b(?:cobran|do (?:they|you) charge|(?:it|this) cost)\b/.test(t)&&!(previos.some(x=>NECESITA.test(llano(x)))&&!previos.some(x=>montos(x).length>0))&&!BUSCA.test(t)&&PIDE.test(t)&&(montos(texto).length>0||t.split(' ').length<=25)&&(/\b(?:total|sum\w*|take|quedo?|left)\b/.test(t)&&previos.filter(x=>cifras(x).length>0&&!NO.test(llano(x))&&!NECESITA.test(llano(x))).length>1||previos.some(x=>(montos(x).length>0||cifras(x).length>1&&!NECESITA.test(llano(x))||cifras(x).some(n=>n.valores.some(v=>v>=2100))||/\b(?:owe|le debo|debo pagar)\b/.test(t)&&cifras(x).length>0)&&!NO.test(llano(x))&&!BUSCA.test(llano(x)))),
  pregunta=esPregunta(texto),/* Right after the tool was opened, and what the job is. */trabajo=A_COTIZAR.test(ultima)&&!/\b(?:perfil|profile|dejemos|telefono|phone)\b/.test(t)&&!pregunta&&!leCobraron(texto)&&!AJENA.test(t)&&!BUSCA.test(t)&&!NO.test(t)&&!NECESITA.test(t)&&!OTRA_COSA.test(t)&&!PARA_ALGO.test(t)&&t.split(' ').length<=12&&!/\b(?:en|in|cerca de|near) [a-z]+(?: [a-z]+)?$/.test(t),dePapel=!abre&&!leCobraron(texto)&&montos(texto).length>0&&!pregunta&&!BUSCA.test(t)&&!NO.test(t)&&!NECESITA.test(t)&&!PARA_ALGO.test(t)&&previos.slice(-4).some(x=>HACE_COTIZACION.test(llano(x))||/\b(?:cotizacion|quote) (?:rapida|en dolares|para|for)\b/.test(llano(x))&&!leCobraron(x)),sigue=tras&&(!OTRA_COSA.test(t)||cifras(texto).length>0)&&!BUSCA.test(t)&&(!LEY.test(t)||cifras(texto).length>0&&!PIDE.test(t))&&(!OTROS.test(t)||PIDE.test(t)&&cifras(texto).length>0)&&!PARA_ALGO.test(t)&&!pregunta&&(!leCobraron(texto)||PIDE.test(t))&&(cifras(texto).length>0||PIDE.test(t)||(CAMBIO.test(t)||VENTA.test(t))&&t.split(' ').length<=25||DOCUMENTO.test(t)||RECIBO.test(t)||/* «Para doña Ana»: whose quote it is. */A_NOMBRE.test(t)||esDePlata(ultima)&&/^\s*\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+){1,3}\s*$/u.test(texto))||DOCUMENTO.test(t)&&!pregunta&&o.dichos.slice(-4).some(esDePlata)&&t.split(' ').length<=8;
 if(!abre&&!junta&&!sigue&&!trabajo&&!dePapel)return null;
 if(DEL_ADELANTO.test(t)&&!tras&&!previos.some(x=>montos(x).length>0))return {...di('adelanto','cuenta'),herramienta:false};
 const todo=[...previos.filter(x=>montos(x).length||DOCUMENTO.test(llano(x))||RECIBO.test(llano(x))||VENTA.test(llano(x))),texto],T=todo.map(llano).join(' . ');
 const deRecibo=RECIBO.test(t)||!DOCUMENTO.test(t)&&previos.slice(-3).some(x=>RECIBO.test(llano(x))&&!DOCUMENTO.test(llano(x)))||sigue&&ultima.startsWith(INICIO.recibo[l].slice(0,40)),deCobro=ESCRITO.test(t)&&DEUDA.test(t)&&!DOCUMENTO.test(t)||DE_COBRO.test(t);
 if(deRecibo)return di('recibo','recibo');if(deCobro){const ns=todo.flatMap(x=>cifras(x).map(n=>({x,n}))),{x,n}=ns[0]??{};return {...di('cobro','cobro'),...(ns.length===1&&x&&n&&montos(x).length===1&&n.valores.length===1?{uno:enCifras(n.valores[0]!,enDolares(x,n),l)}:{})};}
 const suya=DOCUMENTO.test(T)||VENTA.test(T)||cotizacionSinDueno(texto)==='dictada'||/^(?:Eso se hace en|Póngalo así|El total le sale|You do that in|Put it that way|Quotes shows|Las cotizaciones|Quotes for|¿La cotiz|Is the quote|El monto lo pone|You set the amount)/.test(ultima),deOtro=!DOCUMENTO.test(T)&&!/^(?:Eso se hace en|You do that in)/.test(ultima)&&(todo.some(leCobraron)||AJENA.test(T)||/\b(?:somos|entre (?:los|las|\w+)|somos|we are|were \d|split|each of us|le debo|i owe|vuelto|billetes?|devuelvo|my change)\b/.test(T));
 if(!suya||deOtro)return di(tras&&esDePlata(ultima)?'cuentaOtra':'cuenta','cuenta');
 const ya=o.dichos.slice(-3).some(d=>d.startsWith(INICIO.cotizacion[l].slice(0,40))||d.startsWith(INICIO.otraVez[l].slice(0,40))),k=PIDE.test(t)&&!/\d/.test(t)&&(ya||tras)?'elTotal':ya?ESCRIBA.test(t)&&!/\d/.test(t)?'escriba':'otraVez':'cotizacion',en=k==='cotizacion'?T:t;
 const notas=([['dos',OTRO_CLIENTE],['iva',/\b(?:iva|impuestos?|vat|tax)\b/],['baja',/\b(?:descuent\w*|rebaj\w*|discount|off)\b/],['adelanto',/\b(?:adelant\w*|anticipo|abon\w*|deposit\w*|advance|up ?front|ya me (?:dio|pago|deposito)|already paid|(?:dio|dan|da|pago|paid|pays?|ahora|now)(?: \w+){0,2} (?:mitad|half))\b/],['dolares',/\b(?:dolares|dollars?|usd|bucks)\b/]] as const).filter(([y,r])=>r.test(en)||y==='dolares'&&/\$/.test(k==='cotizacion'?todo.join(' '):texto)).map(([y])=>NOTA[y][l]).slice(0,2);
 return di(k,'cotizacion',notas);
}
/** The message to collect, with the amount they said. */
const cobroVacio=(monto:string,l:L):string=>INICIO.cobro[l].split('\n').slice(0,2).join('\n').replace(l==='es'?'[monto]':'[Amount]',monto).replace(/ y poner el monto que falta por pagar| and put in the amount that is still due/,'');
const SALUDO=String.raw`((?:(?:[Dd]on|[Dd]oña|[Ss]eñora?|Mr\.?|Mrs\.?|Ms\.?|Miss) )?\p{Lu}[\p{L}'’]+(?: \p{Lu}\p{Ll}+){0,2})`;
const TONO={
 es:{como:['¿Qué día me lo puede pagar?','Le pido que me indique qué día lo va a pagar.'],suave:'Cuando pueda, me dice qué día le queda bien. Muchas gracias.',firme:'Necesito que me confirme qué día lo va a pagar.',hola:'Espero que esté bien.',sinpe:'Me puede pagar por SINPE al'},
 en:{como:['What day can you pay me?','Please tell me what day you will pay it.'],suave:'Whenever you can, let me know what day works for you. Thank you very much.',firme:'I need you to confirm what day you will pay it.',hola:'I hope you are well.',sinpe:'You can pay me by SINPE at'},
};
/** The message to collect, with what they said of it: to whom, how much, what for and since when (round 131). What was not said is not made up. */
export function cobroDe(monto:string,l:L,texto=''):string{
 const es=l==='es',x=texto.replace(/\s+/g,' ').trim(),nombre=new RegExp(String.raw`(?<=\b(?:a|para|from|to|for) )${SALUDO}`,'u').exec(x)?.[1]??'',n=numerosDichos(sinOtros(x)).find(k=>enCifras(k.valores[0]!,enDolares(x,k),l)===monto);
 const tras=n?x.slice(n.end).replace(nombre?new RegExp(` (?:a|para|from|to|for) ${nombre.replace(/[.]/g,'\\.')}`):/^$/,'').replace(/^(?:os?\b)?(?: ?(?:colones|d[oó]lares|dollars|usd|bucks))?/i,''):'',desde=/\b(?:desde|since) ((?:el |la |last )?[\p{L}\d]+(?: (?:de |del )?[\p{L}\d]+){0,4})/iu.exec(x)?.[1]?.replace(/ (?:y|and|por|for|que)\b.*$/i,'')??'';
 const por=/^ (?:(del) |(?:de|por|for) )((?:el |la |los |las |un |una |the |my |su )?\p{L}{3,}(?: \p{L}{2,}){0,5}?)(?=\s*(?:[,.;!]|$| (?:desde|since|que|y|and|from|a|para) ))/iu.exec(tras),que=por&&!/\b(?:usted|ayer|hoy|today|yesterday|\p{L}+[aei]rl[oa]s?)(?!\p{L})/iu.test(por[2]!)?`${por[1]?'el ':''}${por[2]}`:'';
 if(!nombre&&!que&&!desde)return cobroVacio(monto,l);
 return es?`Puede copiar este mensaje:\n"Hola${nombre?`, ${nombre}`:''}. Le escribo por el pago de ${monto}${que?` por ${que}`:''}${desde?`, pendiente desde ${desde}`:''}. ${TONO.es.como[0]}"`:`You can copy this message:\n"Hello${nombre?`, ${nombre}`:''}. I am writing about the payment of ${monto}${que?` for ${que}`:''}${desde?`, due since ${desde}`:''}. ${TONO.en.como[0]}"`;
}
/** «Más suave», «más firme», with a message to collect on screen: the same one, with its name, amount and reason, asked another way. null = it is not that. */
export function otroTonoDeCobro(texto:string,ultima:string):string|null{
 const quiere=tonoPedido(texto)??(/^(?:pero )?(?:que sea|h[aá]gal[oa]|p[oó]ngal[oa]|make it)\b.*\b(?:amable|suave|cordial|polite|kind|soft)\b/i.test(texto.trim())?'suave':null);if(!quiere||texto.length>200||!/^(?:Yo no envío mensajes\. |I do not send messages\. )?(?:Puede copiar est[ea]|You can copy this)/.test(ultima)||!/Le escribo por el (?:pago|saldo)|I am writing about the/.test(ultima))return null;
 /* Another amount is another account. */if(montos(texto).length)return null;
 const T=/Puede copiar/.test(ultima)?TONO.es:TONO.en,pide=[...T.como,T.suave,T.firme].find(x=>ultima.includes(x));if(!pide)return null;
 const fin=quiere==='suave'?T.suave:T.firme;let x=ultima.replace(` ${T.hola}`,'').replace(pide,fin);if(quiere==='suave')x=x.replace(/("(?:Hola|Hello)[^"\n]*?\.)(?= (?:Le escribo|I am writing))/,`$1 ${T.hola}`);
 const nombre=new RegExp(String.raw`(?:se llama|(?:his|her) name is) ${SALUDO}`,'u').exec(texto)?.[1];if(nombre)x=x.replace(/"(Hola|Hello)\./,`"$1, ${nombre}.`);
 const cel=/\bsinpe\b[^\d]{0,20}([2-8]\d{3})[ -]?(\d{4})(?!\d)/i.exec(texto);if(cel&&!x.includes(T.sinpe))x=x.replace(fin,`${T.sinpe} ${cel[1]}-${cel[2]}. ${fin}`);
 return x;
}
/** In the place of an answer with an amount that is not theirs. */
export const sinMonto=(l:L):string=>INICIO.cuenta[l];
/** The amounts of money an answer shows. */
export const montosDe=(t:string):number[]=>[...t.matchAll(/[₡$] ?(\d[\d.,]*\d|\d)|(\d[\d.,]*\d|\d) ?(?:colones|d[oó]lares|dollars|usd)\b|\btotal\b[^\d\n]{0,12}(\d[\d.,]*\d|\d)(?! ?%)/gi)].map(m=>{const x=(m[1]??m[2]??m[3])!;return Number(x.replace(/[.,](?=\d{3}(?!\d))/g,'').replace(',','.'));}).filter(Number.isFinite);
/** An amount in an answer that they did not say as it is (round 130): the first one, or null. `libres` = a result of the short list. */
export function montoAjeno(respuesta:string,dichos:readonly string[],libres:readonly number[]=[]):number|null{
 const suyos=new Set(libres);for(const x of dichos)for(const n of numerosDichos(x))for(const v of n.valores)suyos.add(v);
 return montosDe(respuesta).find(v=>!suyos.has(v))??null;
}
