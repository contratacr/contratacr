import {unaVezConTodo,unaVezLeido} from '@/lib/asistente/una-vez';
import {enLinea as llano} from '@/lib/asistente/plegar';
import {conCambiosDeIdea,REGALO} from '@/lib/asistente/cambia-de-idea';
import {conRebajaResuelta} from '@/lib/asistente/rebaja';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {ES_GRATIS} from '@/lib/asistente/documento-en-curso';
import {repartidos} from '@/lib/asistente/cuentas-claras';
import {enCifras} from '@/lib/asistente/documento-y-montos';
import {enDuda,palabrasDeMas,sinOtros} from '@/lib/asistente/no-es-cuenta';

/**
 * EVERY AMOUNT OF THE CHAT HAS A PLACE, OR THERE IS NO TOTAL (26-Dec-2026, round 66). The other readers left out what they did not understand and
 * added up the rest: «they want a second shooter too, that's three hundred flat» was not in the total, and nobody said so. Here each number of each
 * message gets one place (a line, what was paid, the bills, a part, how many people), and what has none is told back with their own words and asked.
 * It answers the last question only when nothing is pending. Rules only, pure: the operation goes in sight, and no price is made up.
 */
type L='es'|'en';
type Num={v:number;monto:boolean;dol:boolean;pct:boolean;/** «un tucán», told back. */dicho?:string};
type Linea={q:number;p:number;de:string;/** One price for several of them, and how many. */junto?:string};
type Lectura={ls:Linea[];pagado:number;dado:number;adel:number;extra:number;desc:number;rebaja:number;iva:boolean;cuotas:number;entre:number;pct:number;tomados:string[];pendientes:string[];/** Amounts that another one took the place of. */viejos:number[];dol:boolean;crc:boolean;tarifa:{p:number;u:string;trozo:string}|null;suelta:{q:number;u:string;trozo?:string}|null;/** How many they are, said without asking to split it. */gente:number;/** Of how much the bills are, before saying how many. */billete:number;/** How many of the payments are made. */hechas:number;/** «What is left after gas»: that expense, taken out. */resta:number;/** It is not a sum. */nada:boolean};
export type DeLaCharla={/** What was not understood, in their words. */falta:string}|{texto:string;/** What the lines add up to, as it is written. */suma:string;/** The prices that another one took the place of. */cambiados:string[];billetes:boolean;/** Split in payments or between people: the other readers may leave it out. */partes:number};
/** Money as it is said here: «dos tucanes» are 10 000, «cinco tejas» 500, «un rojo» 1000, «twenty grand». */
const leerJerga=unaVezLeido((x:string):{y:string;tomados:string[]}=>{const tomados:string[]=[],y=x
 .replace(/\b(daughters?|my|her|mi|su|la|fiesta de) quince(?:s|anera)?\b(?! (?:mil|colones|dias|dolares|horas|metros|tejas?|rojos?|tucanes|personas|cada))/g,'$1 fiesta').replace(/\bthou\b/g,'thousand').replace(/\brojitos\b/g,'rojos').replace(/(\d) ?mil ?(\d{3})(?!\d)/g,'$1$2').replace(/\b(\d{1,2}) hundred(?: (?:and|n|&) (\d{1,2}))? (?:thousand|k|mil)\b/g,(_,a:string,b?:string)=>String((Number(a)*100+Number(b??0))*1000)).replace(/\b(\d{1,3}) (?:mil|thousand) (\d) hundred\b/g,(_,a:string,b:string)=>String(Number(a)*1000+Number(b)*100))
 .replace(/\b(\d{1,3}) (quinientos|doscientos|trescientos|cuatrocientos|seiscientos|setecientos|ochocientos|novecientos)\b/g,(_,a:string,b:string)=>String(Number(a)*1000+numerosDichos(b)[0]!.valores[0]!))
 // «7 rojos y 5 tejas».
 .replace(/\b(\d+|[a-z]+) (?:rojos?|mil) y (\d|[a-z]+) tejas?\b/g,(m,a:string,b:string)=>{const x=numerosDichos(a)[0]?.valores[0],y=numerosDichos(b)[0]?.valores[0];return x&&y&&y<10?String(x*1000+y*100):m;})
 .replace(/(?<!\d)(\d{1,3})((?: \d{3})+)(?![ ]?\d)/g,(_,a:string,b:string)=>a+b.replace(/ /g,''))
 .replace(/\b(\d+|un) millon(?:es)? (\d{3})(?![\d.,]*\d| ?mil)/g,(_,a:string,b:string)=>String((a==='un'?1:Number(a))*1e6+Number(b)*1000)).replace(/\b(\d+) point (\d+)\b/g,'$1.$2').replace(/\bmil y (un[oa]?|[a-z]+|\d) tejas?\b/g,(m,a:string)=>{const n=/^un/.test(a)?1:numerosDichos(a)[0]?.valores[0];return n&&n<10?`mil ${n}00`:m;})
 .replace(/\b([a-z]+|\d+) (tucan(?:es|cito)?|tejas?)( y medi[oa])?\b(?! (?:a|de|para|en) )/g,(m,a:string,b:string,c?:string)=>{const n=/^un[oa]?$/.test(a)?1:numerosDichos(a)[0]?.valores[0];if(!n)return m;const v=(n+(c?0.5:0))*(/^tuc/.test(b)?5000:100);tomados.push(`${m}=${v}`);return `₡${v}`;})
 .replace(/\bun(?:os)? (?:rojo|rojito|mil)\b/g,'1000 colones').replace(/\bmedio rojo\b/g,'500 colones').replace(/\bmil pesos\b/g,'mil').replace(/\brojitos\b/g,'rojos')
 .replace(/\b([a-z]+|\d+) rojos?\b/g,(m,a:string)=>/^\d+$/.test(a)||numerosDichos(a).length?`${a} mil`:m)
 .replace(/\b(\d{1,2}) (?:and a half|y medi[oa]) (?=(?:hours?|hrs?|days?|weeks?|months?|horas?|dias?|semanas?|metros?|meters?|yards?)\b)/g,'$1.5 ').replace(/\b(\d{1,2}) (horas?|dias?|semanas?|metros?|kilos?|hours?|days?|weeks?) (?:y medi[oa]|and a half)\b/g,'$1.5 $2') .replace(/\ba grand and a half\b/g,'1500').replace(/((?:\b[a-z]+[ -]){0,2}(?:\b[a-z]+|\d+)) (?:and a half (?:thousand|grand|k)|(?:thousand|grand) and a half)\b/g,(m,a:string)=>{const n=numerosDichos(a).at(-1);return n&&n.end===a.length?`${a.slice(0,n.index)}${(n.valores[0]!+0.5)*1000}`:m;}).replace(/\ba grand\b/g,'1 thousand').replace(/\bgrand\b/g,'thousand').replace(/\ba thousand\b/g,'one thousand')
 .replace(/(\d)\s*(?:mil|k)\b/g,'$1 mil').replace(/(\d)([a-z])/g,'$1 $2');return {y,tomados};},100);
/** `tomados`: here goes what each word was read as. */
export const conJerga=(x:string,tomados:string[]):string=>{const r=leerJerga(x);tomados.push(...r.tomados);return r.y;};
/** A word for money that no number goes with: somebody said an amount, and it was not read. */
const PLATA_SIN_LEER=/\b(?:un(?:os|as|a)?|a|par de|couple(?: of)?|medi[oa]|and|y) (?:tucan\w*|tejas?|rojos?|grand|fiver|tenner|quinientos|cincuenton|millon\w*|melon(?:es)? y medio|hundred|thousand|miles)\b/;
const UNIDAD='(?:horas?|hours?|hrs?|dias?|days?|noches?|nights?|semanas?|weeks?|mes(?:es)?|months?|personas?|people|metros?|m2|mts?|meters?|clases?|lessons?|visitas?|visits?|viajes?|trips?|cuartos?|rooms?|libras?|kilos?|pounds?|litros?|galon(?:es)?|gallons?|piezas?|unidad(?:es)?|pares?|bolsas?|bags?|sacos?|sacks?|rollos?|rolls?|docenas?|dozens?|laminas?|sheets?|loads?|cajas?|boxes|box)';
const raiz=(w:string)=>w.replace(/(?:es|s)$/,'').slice(0,5);
/** By the unit: «a 4 mil la libra», «cada una». «La visita 6500» is only its name. */
const CADA_R=new RegExp(`\\b(?:cada|c\\/ ?u|each|apiece|every|por unidad|la unidad)\\b|\\b(?:per|por) ${UNIDAD}\\b|#\\d+ (?:mil |colones |dolares |dollars? )?(?:la|el|al|an?|x) ${UNIDAD}\\b|#\\d+ (?:mil |colones )?(?:por|per) (?!adelantad|tod|eso|mes|la |el |l[oa]s |un)[a-z]{3,}[^r\\W]\\b|\\b(?:la|el|the) ${UNIDAD} (?:(?:sale|va|esta|is) )?(?:a|en|at) #`);
const DE_BILLETES=/#\d+ (?:twenties|tens|fives|fifties)\b|#\d+ (?:billetes?|notes|bills)\b|\bbilletes?\b|#\d+ (?:mil |colones |dollar )?(?:bills?|notes?)\b|\b(?:notes?|bills?) of #/;
const DA=/\b(?:pag(?:o|a|an|ue|aron|ando)(?: \w+)? con|(?:me|nos|le|les) (?:estan?|estoy) (?:dando|pagando)|(?:me|nos|le|les) (?:dio|dieron|da|dan|di|doy|entreg\w+|pas[oe]\w*|pag(?:o|a|aron|ue))|dio|dieron|(?:i|he|she|they|we|client|customer)(?: just)? (?:g[ia]ves?|hand(?:s|ed)?|paid|pays?|passed)|gave me|(?:paid|paying|pays?) (?:me )?(?:with|in)|hand(?:s|ed)? me|con (?=(?:un |#)))\b/;
const PAGO=/\b(?:(?:les?|me) (?:doy|dan?|pago|paga|deposit[oa]) (?:otr[oa]s?|another)|(?:i )?(?:give|pay|gave|paid) (?:him|her|them|me) (?:another|other)|(?:habia\w*|hemos|han|ha|he) (?:dado|pagado|abonado|adelantado)|(?:ya )?(?:apart|reserv|separ)(?:e|o|amos) (?:\w+ ){0,3}con|(?:ya )?(?:me|le|les|nos) (?:di|dio|dieron|pag(?:o|ue|aron|amos)|adelant\w*|abon\w*|deposit\w*|dej(?:o|e|aron)|transf\w*|sinpe\w*|hi[cz]\w* (?:un )?sinpe)|ya (?:di|pague|pago|pagaron|cobre|abone|deposite|recibi|puse)|(?:di|abone|deposite|adelante|recibi) (?:ya )?|de (?:adelanto|anticipo|entrada|prima|sena)|(?:un |el |el primer )?(?:adelanto|anticipo|abono|deposito) (?:de|fue|por|son|era)|(?:i|he|she|they|we|already|client|customer)(?: have| has|ve)?(?: already)? (?:paid|gave|put|sent|sent over|put down)|^(?:and )?(?:already )?(?:paid|gave|sent)|gave (?:me|him|her|them)|paid me|(?:a |the )?(?:deposit|down payment|advance) (?:of|was|is)|as a deposit|(?:doy|dejo|pago|pay|put) (?:hoy |ahora )?(?=#))\b/;
const POR_COSA=/#\d+(?: mil| colones| dolares| dollars)? (?:por|for|de|en|in) (?!(?:adelant\w*|anticipo|entrada|prima|abono|sena|sinpe|efectivo|cash|advance|deposit|now|hoy|today|ayer|lunes|martes)\b)[a-z]/;
const ADEL=/\b(?:adelant\w*|anticipo|entrada|prima|sena|deposit\w*|up ?front|down|in advance|now|ahora|hoy|inicial|al inicio|al empezar|para (?:empezar|arrancar|reservar|apartar)|to start|first|de una vez|antes|before|start\w*)\b/,REBAJA=/\b(?:(?:les?|yo) hago|descuent\w*|rebaj\w*|menos|discount|off|less|quit\w*|bajo|barato|knock\w*)\b/,EXTRA=/\b(?:propina|tip|extra|bono|bonus|recargo|comision|aguinaldo|aumento|mas|more|encima|surcharge|commission|imprevistos|ganancia|utilidad|markup)\b/,YA=/\b(?:ya|already|dio|dieron|di|pague|pagaron|pago|paid|gave|cobre|recibi|received|got|abon\w*)\b/;
const PARTES=/(?:\b(?:en|in|into|a) )?#(\d+) (?:\w+ )?(?:tantos|mitades|pagos?|partes?|tractos?|cuotas?|quincenas?|mensualidades|abonos|meses|semanas|payments?|installments?|parts|instalments?|weeks|months|chunks|checks|paychecks)\b/,GENTE='(?:personas?|gente|vecin[oa]s|herman[oa]s|amig[oa]s|companer[oa]s|compas|soci[oa]s|familias?|casas?|apartamentos?|aptos?|inquilin[oa]s|prim[oa]s|hij[oa]s|people|friends|neighbors|roommates|siblings|brothers|sisters|families|households|partners|cousins|coworkers|units|apartments|houses)';
const REPARTE=/\b(?:cada (?:un[oa]|quien|cual|vecin\w*|person\w*|herman\w*|famil\w*|apart\w*|casa|soci\w*)|c\/ ?u|each|per (?:person|head|house|family)|por (?:cabeza|persona|casa)|a (?:como|cuanto) (?:nos |les )?(?:toca|sale)|(?:nos|me|le) (?:toca|tocaria)|dividi\w*|reparti\w*|split\w*|share|a medias|mi parte|my (?:part|share|half)|ponemos|pone)\b/;
/** The last message asks for a figure of these amounts. */
const PIDE=/\b(?:totali[cz]\w*|all in|its what|what did i (?:make|earn|charge)|que me queda|en cuanto|a cuanto|a como|de (?:a )?cuanto|cuant[oa]s?|(?:un |el |the |gran |grand )?total(?! (?:es|son|de|is|was|fue|seria de)\b| (?:de )?[₡$]?\d)|sum(?:a|e|elo|eme|emelo|ar|eme\w*)|sum it|how much|hm|(?:add|tally|total) (?:(?:it|them|that|those|all|everything) )*(?:up|together)|(?:add|tally|total) (?:it|them|those|everything)$|whats (?:that|it|left|due|my|the|his|her|each|still)|what (?:do|does|would|will|did|is|should) (?:i|we|he|she|they|it|that|this|each|the|my|hers?|his)|(?:el |mi |su )?vuelto|(?:my|the|his|her|their) change|change (?:do|should|is|to|back|will)|(?:el |mi )?saldo|(?:the )?balance|(?:lo que|cuanto) (?:me |le |nos )?(?:falta|resta|queda)|queda (?:debiendo|pendiente)|(?:stays|is|still) pending|devuelvo|(?:get|give) back)\b|^\W*(?:(?:y|and|so|entonces|ok) )*(?:cada (?:un[oa]|quien|cual)|each(?: one)?|per person|por (?:persona|cabeza)|(?:el )?vuelto|change|total|restante)\W*$/;
const NO_PIDE=/\b(?:cuanto (?:cobran?|cuestan?|valen?|tiempo|dura\w*|tarda\w*)|how (?:long|many)|how much (?:do|does|would|should|is) (?:an? (?!month|week)|they (?:charge|cost)|people|\w+ers?|plumb\w*|it cost)|should (?:i|we) (?:charge|pay|offer|expect|ask)|should (?:it|that|a|the) cost|deberia|conviene|normal|caro|barato|fair|expensive|cheap|cuanto (?:es )?lo justo|a (?:como|cuanto) cobran?|cobran? (?:la gente|normalmente|usualmente)|o cuanto|(?:en|in|to|a) (?:dolares|dollars))\b/,PERIODO=/\b(?:al (?:mes|ano)|por (?:semana|mes|quincena)|mensual\w*|a (?:month|year|week)|per (?:month|week|year))\b/;
/** What they would say to change something already told. */
const CORRIGE=/\b(?:pong[ao]n?l[oa]s?|make (?:them|those)|como estaban?|subio|aumento a|bajo a|medi mal|(?:ah|ay|oh|uy|bueno)?,? ?no,? (?:eran?|son|fueron|it was|they were)|perdon|digo|mejor|corrij\w*|corrig\w*|equivo\w*|actually|sorry|i mean\w*|make (?:it|that)|wait|en vez|en lugar|instead|no (?:eran?|son|es|fueron|fue)|cambi(?:ele|eme|emos)|cambi(?:e|ar|a) (?:el|la|los|las) (?:[a-z]+ ){1,4}(?:a|por|en) (?=[#\d₡$])|change (?:the )?(?:[a-z]+ ){1,3}to (?=[#\d₡$])|dejel\w*|dejem\w*|scratch|wrong|not)\b/,FUERA=/\b(?:quit(?:e|ele|eme|emos|emosle|elo|ela|en)|saqu(?:e|ele|eme|emos|elo|ela)|sin (?:el|la|los|las)|elimin\w*|borr\w*|ya no|remove|drop|skip|leave out|take (?:out|off)|without|cancel\w*|forget)\b/,GRATIS=/\b(?:gratis|free|regal\w*|cortesia|no (?:se )?(?:l[aeo]s? )?cobr\w*|no charge|on (?:the house|me)|not charg\w*|waiv\w*|va por mi cuenta)\b/;
const palabras=(x:string)=>x.split(/[^a-z]+/).filter(w=>w.length>3&&!/^(?:cada|para|como|esta|este|that|this|with|colones|dolares|dollars?|pesos|total|cuanto|much|para|tambien|also|plus|ademas|fueron|salio|cobr\w*|costo|cost|vale|cuesta|sale|serian|mejor|digo|perdon|quite\w*|sorry|actually|make|change|mil)$/.test(w)).map(raiz);
/** «Me falta un monto», in the words of the answer: what comes next is that part again (see `conAclaraciones`). */
const PREGUNTA={es:(x:string)=>`No se lo puedo sumar con seguridad: no entendí bien esta parte: "${x}". Escríbame solo esa parte, con el monto en números (por ejemplo, "transporte 15 mil"), o dígame "no va" si no se suma. Así le doy el total completo.`,en:(x:string)=>`I cannot add it up safely: I did not understand this part: "${x}". Write only that part, with the amount in digits (for example, "transport 15 thousand"), or say "leave it out" if it does not count. Then I give you the whole total.`};
export const preguntaPorLaParte=(x:string,l:L)=>PREGUNTA[l](x);
export const NO_SE_SUMA:Record<L,string>={es:'No va',en:'Leave it out'};
const PREGUNTADA=/(?:no entendí bien esta parte|I did not understand this part): "([^"]+)"/;
const NO_VA=/^(?:no|nada|esa? no|no va|no cuenta|no se suma|olvide\w*|dejel\w* (?:asi|fuera)|sin eso|quitel\w*|skip|leave (?:it|that) out|ignore|forget|nothing|it does not count|doesnt count|not included)\b/;
/** Their messages with each part that was asked again in the place of the one that was not understood. */
export function conAclaraciones(turnos:readonly {role:string;content:string}[],ultimo:string):{dichos:string[];aclaro:boolean;/** Asked, and never answered. */abierta:string|null}{
 const dichos:string[]=[];let falta:string|null=null,aclaro=false,abierta:string|null=null;
 for(const h of [...turnos,{role:'user',content:ultimo}]){
  if(h.role!=='user'){falta=PREGUNTADA.exec(h.content)?.[1]??null;if(falta)abierta=falta;continue;}
  aclaro=false;const y=h.content.trim(),i=falta?dichos.findLastIndex(x=>x.replace(/"/g,'').includes(falta!)):-1;
  /* An answer to that part speaks of it, or is only its number. Any other thing is one more message, and that part is still missing. */
  const noVa=NO_VA.test(llano(y))&&!/^(?:no|sin) (?:tax|vat|iva|impuesto|discount|descuento)/.test(llano(y))&&!numerosDichos(y).some(n=>n.monto)&&/* «No doors»: that is of another line. */!palabras(llano(y).replace(NO_VA,' ')).some(w=>!palabras(llano(falta??'')).includes(w)&&dichos.some(d=>palabras(llano(d)).includes(w))),dePlata=(t:string)=>/[$₡]\s?\d|\b(?:a|en|at|to|por|for|son|es|is) \d+\s*$/i.test(t)||numerosDichos(conJerga(llano(t),[])).some(n=>n.monto||n.valores[0]!>=1000),suyas=palabras(llano(y)),deEso=!suyas.length&&(!/%|\b(?:iva|vat|tax|off|less|menos|half|mitad|por ?ciento)\b/.test(llano(y))||/%|\b(?:off|less|menos|por ?ciento)\b/.test(llano(falta??'')))||palabras(llano(falta??'')).some(w=>suyas.includes(w));
  if(i>=0&&(noVa||numerosDichos(conJerga(llano(y),[])).length&&deEso&&(dePlata(y)||!dePlata(falta!))&&/* Something else put right. */!/^(?:espere|un momento|wait|hold on|ah|oh|uy|perdon|sorry)\b/.test(llano(y))&&!(/\b(?:mas|more|another|otr[oa]s?)\b/.test(llano(y))&&!/\b(?:mas|more|another|otr[oa]s?|also|tambien)\b/.test(llano(falta!)))&&/* «Ya me depositó 20 mil»: a payment is not that part. */!(PAGO.test(llano(y))&&!PAGO.test(llano(falta!))))){const queda=dichos[i]!.replace(/"/g,'').replace(falta!,noVa?' ':y);dichos[i]=/* What was around it speaks of it. */noVa&&!numerosDichos(queda).length?'':queda;aclaro=true;abierta=null;}else dichos.push(h.content);
  falta=null;
 }
 return {dichos,aclaro,abierta};
}
const VACIA=():Lectura=>({ls:[],pagado:0,dado:0,adel:0,extra:0,desc:0,rebaja:0,iva:false,cuotas:0,entre:0,pct:0,tomados:[],pendientes:[],viejos:[],dol:false,crc:false,tarifa:null,suelta:null,gente:0,billete:0,hechas:0,resta:0,nada:false});
/** The piece of the message with its numbers taken out: «mano de obra #0». */
function enPiezas(x:string,tomados:string[]):{t:string;ns:Num[];mal:boolean}{
 let y=conJerga(llano(x).replace(/[¿¡?!"()]/g,' ').replace(/\s+/g,' ').trim(),tomados);if(/\b(?:rest\w*|demas|saldo|falta\w*|iguales|equal|remaining|balance|pagar\w*|dividi\w*)\b/.test(y))y=y.replace(/\b(en|in|over) (\d+) (?:semanas?|meses|quincenas|weeks|months)\b/g,'$1 $2 cuotas');const crudo=y;y=sinOtros(y.replace(/\bm2\b/g,'metros').replace(/\bm3\b/g,'metros')/* «3 x 2,20 m»: a size. */.replace(/(?<![\d.,$])\d{1,2}(?:[.,]\d{1,2})? ?(?:m |mts |metros )?(?:x|por|by) ?\d{1,2}(?:[.,]\d{1,2})?(?![\d.,]*\d| ?(?:mil|k|colones|dolar|dollar|%|por ?ciento))/g,' ')/* «Quiere los dos». */.replace(/\b(l[oa]s|the) (?:dos|tres|cuatro|two|three|four)(?= ?$| (?:que|y|and|para|en)\b)/g,'$1')).replace(/\s+/g,' ');
 const ns:Num[]=[];let t='',i=0,mal=false;
 // «Fix the gate 35000» is not the number of a gate: an amount is not taken out in silence.
 for(const m of crudo.matchAll(/(?<![\d.,#-])(\d{2,3}[.,]?000|\d{1,3} mil)(?![\d-])/g)){const v=numerosDichos(crudo).find(n=>n.index<=m.index!&&n.end>m.index!)?.valores[0];if(v!==undefined&&!numerosDichos(y).some(n=>n.valores.includes(v)))mal=true;}
 for(const n of numerosDichos(y)){
  const s=y.slice(n.index,n.end);if(n.index<i||!n.monto&&/^\s*(?:years?|anos?|anitos|km|kilometros?|minutos?|minutes?|cuadras|blocks|(?:dias|semanas|meses|days|weeks|months) (?:de garantia|warranty|of warranty))\b/.test(y.slice(n.end)))continue;if(/^(?:un[oa]?|an?|one)$/.test(s.trim()))continue;
  let v=n.valores[0]!,fin=n.end;const antes=y.slice(i,n.index),despues=y.slice(n.end),media=n.valores.length===2&&/^\s*[a-z]+ (?:y medi[ao]|and a half)\b/.test(despues);
  if(media)v=n.valores[1]!;else if(n.valores.length>1&&!/(?:mil|thousand) (?:\d{3}|[a-z]*(?:cientos|cientas|quinientos)|[a-z]+ hundred|cien)\b/.test(s))mal=true;
  const simbolo=/[$]\s?$/.test(antes),pal=/^\s*(?:dolares|dollars?|usd|bucks)\b/.test(despues),pct=/^\s*(?:%|por ?ciento|porciento|percent|pct)/.exec(despues);if(pct)fin+=pct[0].length;const deIva=/\b(?:iva|vat|tax) (?:del?|of)(?: el)? ?$/.test(antes)&&v===13&&!n.monto;
  t+=`${antes.replace(/[$₡]\s?$/,'')} #${ns.length} `;ns.push({v,monto:n.monto||simbolo||pal,dol:simbolo||pal,pct:!!pct||deIva});i=fin;
 }
 return {t:(t+y.slice(i)).replace(/\s+/g,' ').trim(),ns,mal};
}
/** «La cumbrera 11.000, no perdón, 12.500»: the second one. */
const SE_CORRIGE=/(?<![\d.,])\d[\d.,]*(?: ?mil| ?k)?(?: (?:tucan(?:es)?|rojos?|tejas?)(?: y medio)?)?,? (?=(?:[a-z]+[, ]+){0,3}(?:perd[oó]n|digo|sorry|mentiras?|i mean|wait|espere|corrijo|(?:ay|ah|oh|uy) no)\b)(?:(?:ay|ah|oh|uy|no|perd[oó]n|digo|sorry|mentiras?|i mean|wait|espere|corrijo|p[oó]ngale|ponga|eran?|son|it was|its|make it)[, ]+){1,5}(?=[₡$]?\d[\d.,]*(?: ?mil| ?k)?(?: colones| dollars| d[oó]lares)?(?:\s*$|[,.;]| y ))/gi;
const NEXO=/ (?:y|and|mas|plus|ademas|tambien|also|pero|but|\+) /;
/** The question itself, after the amounts. */
const PIDE_AL_FINAL=/(?:^|[\s,.])(?:(?:en|a|de) )?(?:cuant[oa]s?|a como|total|how much|whats|what do)\b[^\d]*$/;
/** One message more. `ultima`: what they ask at the end, that says what the amounts are for. */
function lee(k:Lectura,texto0:string,ultima:string,esUltimo:boolean):void{
 const texto=repartidos(texto0.replace(SE_CORRIGE,'')/* «Gelatinas 20, a 600 cada una». */.replace(/(?<!\p{L})(\p{L}{4,}) (\d{1,3}), (?:a|at) (?=[₡$]?\d[\d.,]*(?: ?mil| ?k)? (?:cada un[oa]|c\/u|each))/giu,'$2 $1 a ')),trozos=texto.split(/[;\n]|,(?!\d{3}(?!\d))|\.(?!\d)|[?!]/).map(x=>x.trim()).filter(Boolean),leidos=trozos.map(x=>({x,...enPiezas(x,k.tomados)})),M=leidos.map(p=>p.t).join(' , '),deTodo=llano(texto);
 const montos=leidos.flatMap(p=>p.ns).filter(n=>!n.pct&&(n.monto||n.v>=100));
 const pendiente=(x:string)=>{const y=(texto===texto0?x:texto0.trim()).replace(/"/g,'');if(!k.pendientes.includes(y))k.pendientes.push(y);};
 const quiereVuelto=/\b(?:vuelt\w*|change|devuelv\w*|devolver\w*)\b/.test(ultima);
 // «Normalmente cobro 10 mil de visita, pero a él no se la voy a cobrar»: all of it stays out.
 if(/\b(?:normalmente|siempre|usually|normally|casi siempre|por lo general)\b.*\b(?:pero|but)\b.*\b(?:no (?:se )?(?:l[aeo]s? )?(?:voy a )?cobr\w*|(?:wont|not|dont) (?:going to |gonna )?charg\w*|gratis|free)\b/.test(deTodo))return;
 // Two offers, a range, somebody else's price: which one is of this sum?
 if(montos.length&&enDuda(deTodo.replace(PIDE_AL_FINAL,' ').replace(/(\b\d+ pares a [\d.,]+(?: mil| colones)?) el par\b/g,'$1').replace(/^((?:\S+ ){0,5}\d[\d.,]*(?: mil| colones)?) el (?:paquete|combo)(?=$|[ ,.])/,'$1').replace(/\b(?:mas de|presupuesto de|budget (?:for|of)) (?=[a-z])/g,' ').replace(/\b(?:bill|recibo) (?=is|was|es|fue|came)/g,'total ').replace(/\b(?:todo junto|en total|total|flat|todo|a cada un[oa]|en otr[oa]s?)\b/g,' ').replace(/\b(?:por|for) (?:all|both)\b/g,' '))&&!DE_BILLETES.test(M)&&!/\b(?:entre|between) #\d+\b(?! (?:y|and))/.test(M)){pendiente(leidos.find(p=>p.ns.some(n=>n.monto||n.v>=100))!.x);return;}
 const sonBilletes=DE_BILLETES.test(M);let dando=false,pagando=false;const tenia=k.ls.length;
 const condicion=montos.length>0&&k.ls.length>0&&/\b(?:si (?:es|son|vuelv\w*|no|hay|se|quier\w*|acept\w*|el|la|los|ella|ellos)|if)\b/.test(deTodo);if(condicion){pendiente(leidos.find(p=>p.ns.some(n=>n.monto||n.v>=100))!.x);return;}
 const llevaCorrige=(CORRIGE.test(deTodo)||/ no #\d+(?: [a-z]+)?(?: ,|$)/.test(M)&&/\b(?:eran?|son|fueron)\b/.test(M))&&leidos.some(p=>p.ns.some(n=>!n.pct));
 for(const p of leidos){
  if(p.mal){pendiente(p.x);continue;}
  // «Fui dos veces, pero la segunda no la cobro»: nothing to add.
  if(!p.ns.length&&/\b(?:buddy|friends?|amig[oa]s?|compas?|herman[oa]|brother|sister|son|hij[oa]|prim[oa]|cousin|cunad[oa]|help\w*|ayud\w*)\b/.test(p.t)&&GRATIS.test(p.t))continue;
  if(GRATIS.test(p.t)&&!p.ns.some(n=>n.monto||n.v>=100)&&/\b(?:segund[oa]|otr[oa]|visita|vez|veces|times|second|other|trip|visit)\b/.test(M)&&!k.ls.some(x=>palabras(x.de).some(w=>palabras(p.t).includes(w))))continue;
  // An amount with something next to it that changes it («y pico», «half of», «8000 más que él»), or fewer of what was counted.
  if(p.ns.length&&(/#\d+ (?:[a-z]+ )?(?:y pico|and change)\b|#\d+ (?:y |and )?(?:pico|resto|tanto|algo|medi[oa]|change|a half|something|point|coma)\b(?! hora)|\b(?:tiempo y medio|time and a half|double time|tiempo doble)\b|#\d+ ?\/ ?#|\b(?:half|mitad|doble|double|tercio|third|quarter) (?:of|de|del) (?:l[oa]s? |the )?#|#\d+(?: mil| colones)? (?:mas|menos|more|less) (?:que|than)\b/.test(p.t)||k.ls.some(x=>x.q!==1)&&/#\d+ (?:[a-z]+ )?(?:mas|more|extra|menos|less|fewer)\b(?! (?:a|at|de|por|for) #)/.test(p.t)&&!/\b(?:cobr\w*|vale\w*|cuesta\w*|costs?|descuento|rebaj\w*)\b/.test(p.t)&&p.ns.length===1&&!p.ns[0]!.pct&&!p.ns[0]!.monto&&p.ns[0]!.v<100||llevaCorrige&&k.ls.some(x=>x.q!==1)&&/\b(?:last|first|second|ultim[oa]|primer[oa]?|segund[oa]|un[oa] de|one of)\b/.test(p.t)&&p.ns.some(n=>n.monto)||/\bon top of (?:that|the|this)\b/.test(p.t)&&/\b(?:half|deposit|mitad|percent)\b|%/.test(M)||/\b(?:devolvi\w*|devuelt\w*|regres\w*|returned|sent back)\b/.test(p.t)||GRATIS.test(p.t)&&!/\b(?:iva|vat|tax)\b/.test(p.t)||/\b(?:round\w*|redonde\w*|cerr(?:ar|emos|amos)\w*|(?:pone|pongo|ponga|pays?) (?:solo |only )?#)/.test(p.t)&&/#\d+/.test(p.t)&&k.ls.length&&!/#\d+ ?(?:cada|each)/.test(p.t)&&!p.ns.some(n=>n.pct)||/\ble (?:di|pague)\b.*\bme (?:dio|devolvio)\b/.test(p.t))){pendiente(p.x);continue;}
  // «Un cuarto de lo que quede después de la gasolina»: that expense goes out first.
  {const h=/\b(half|(?:a |one )?quarter|(?:a |one )?third|mitad|cuarta parte|un cuarto|tercera parte|un tercio|#(\d+)) (?:of|de) (?:whats left|what is left|what remains|the rest|lo que (?:queda|quede|sobra|sobre)|el resto)(?: (?:after|despues de|quitando|sin) (?:(?:the|la|el|los|las|paying|pagar) )*([a-z]+))?/.exec(p.t),n=h?.[2]!==undefined?p.ns[Number(h[2])]:null;
   if(h&&k.ls.length&&(!h[2]||n?.pct)){const de=h[3]?k.ls.filter(x=>palabras(x.de).includes(raiz(h[3]!))||x.de.includes(` ${h[3]} `)||x.de.startsWith(`${h[3]} `)):[];if(h[3]&&de.length!==1){pendiente(p.x);continue;}for(const x of de){k.resta+=x.q*x.p;k.ls=k.ls.filter(y=>y!==x);}k.pct=n?n.v:/half|mitad/.test(h[1]!)?50:/quarter|cuart/.test(h[1]!)?25:100/3;continue;}}
  if(/\b(?:tipo de cambio|exchange rate|el dolar)\b/.test(p.t)&&p.ns.length){k.nada=true;return;}
  p.ns.forEach(n=>{if(n.dol)k.dol=true;else if(n.monto&&!n.pct)k.crc=k.crc||n.v>=1000;});
  // «Uno se echó para atrás»: one less to split it.
  if((k.entre>2||k.gente>2)&&/\b(?:un[oa]|one)(?: \w+){0,3} (?:se echo (?:para )?atras|ya no|no (?:va|paga|pone|quiere|puede|viene)|se (?:salio|fue|quito)|backed out|dropped out|bailed|is out|isnt (?:in|paying)|cant|wont)\b/.test(p.t)&&!p.ns.length){if(k.entre)k.entre--;if(k.gente)k.gente--;continue;}
  if(/\b(?:mitad y mitad|fifty fifty|half and half|(?:a|por) mitades)\b/.test(p.t))k.entre=2;
  // «Ya me hizo 3», of the 8 payments.
  {const h=/\b(?:ya|already|made|paid|hizo|hecho|pago|van)\b(?: \w+){0,3} #(\d+)(?: (?:pagos?|cuotas?|payments?|of (?:them|those)|de (?:esos|ellos|ellas)))?$/.exec(p.t),n=h&&p.ns[Number(h[1])];if(n&&k.cuotas>1&&!n.monto&&n.v<k.cuotas&&p.ns.length===1){k.hechas=n.v;continue;}}
  // «Solo ando billetes de 20 mil», and then «le doy tres».
  {const b=/\b(?:billetes?|notes?|bills?) (?:de |of )(?:a )?#(\d+)$/.exec(p.t),n=b&&p.ns[Number(b[1])];if(n&&p.ns.length===1&&!DA.test(p.t.replace(/\bcon\b/g,' '))&&/\b(?:billetes|notes|bills)\b/.test(p.t)&&!k.dado){k.billete=n.v>=1000||k.dol||n.v<1?n.v:n.v*1000;continue;}
   const c=/\b(?:doy|dio|dan|di|pago|entrego|give|gave|hand|pay)(?: \w+){0,2} #(\d+)(?: (?:billetes|de esos|of them|notes|bills))?$/.exec(p.t),q=c&&p.ns[Number(c[1])];if(q&&k.billete&&!q.monto&&q.v<=30&&p.ns.length===1){k.dado+=q.v*k.billete;continue;}}
  // «Weekly cleaning 14000, I had 4 this month», «11000 per class, I took 9»: that many of what was just told.
  {const h=/^(?:(?:i|we|y|and|he|she|they|ya|ha|have|has) )*(?:had|took|did|tuve|tuvimos|llev[oe]|llevamos|fueron|hubo|hice|hicimos|vino|came) (?:como )?#(\d+)(?: (?:this|these|en este|este|en el|times|veces|clases|classes|visits|visitas|of them|de esas|de esos)\b.*)?$/.exec(p.t),n=h&&p.ns[Number(h[1])],de=k.ls.at(-1);
   if(n&&!n.monto&&n.v>1&&n.v<=60&&p.ns.length===1){if(k.tarifa){k.ls.push({q:n.v,p:k.tarifa.p,de:k.tarifa.trozo});k.tarifa=null;continue;}if(k.ls.length>tenia&&de&&de.q===1){de.q=n.v;continue;}pendiente(p.x);continue;}}
  // «La mitad ahora», «half up front», «between my brother and me».
  if(!p.ns.some(n=>n.pct))if(/\b(?:la mitad|half|mitad)\b/.test(p.t)&&(ADEL.test(p.t)||YA.test(p.t)||/\b(?:pid\w*|pag\w*|pay\w*|wants?|asks?|quier\w*|exig\w*|doy|dar|give)\b/.test(p.t)))k.adel=50;else if(/\b(?:un tercio|tercera parte|(?:a|one) third)\b/.test(p.t)&&ADEL.test(p.t))k.adel=100/3;
  if(!p.ns.length){
   if(PLATA_SIN_LEER.test(p.t)){pendiente(p.x);continue;}
   if(/\b(?:iva|vat|sales tax)\b/.test(p.t)&&/\b(?:mas|con|plus|with|agreg\w*|add|sum\w*|pong\w*|met\w*|si)\b/.test(p.t)&&!/\b(?:sin|no|without|inclu\w*)\b/.test(p.t))k.iva=true;
   if(k.ls.length&&FUERA.test(p.t)){const ws=palabras(p.t),van=k.ls.filter(x=>palabras(x.de).some(w=>ws.includes(w)));if(van.length===1&&k.ls.length>1){k.ls=k.ls.filter(x=>x!==van[0]);k.viejos.push(van[0]!.p);}else pendiente(p.x);}
   else if(k.ls.some(x=>x.q!==1)&&/\b(?:un[oa]|dos|tres|one|two) (?:de (?:ellas|ellos) |of them )?(?:no|menos|didnt|wasnt|less)\b/.test(p.t))pendiente(p.x);
   else if(k.ls.length&&GRATIS.test(p.t)){const ws=palabras(p.t);if(k.ls.some(x=>palabras(x.de).some(w=>ws.includes(w))))pendiente(p.x);}
   if(/\b(?:a medias|(?:entre|between) (?:los|las|the)? ?(?:dos|two|both)|(?:el|la|mi|my|the) \w+(?: \w+)? (?:y|and) (?:yo|me|i|mi|myself)|(?:me|yo) (?:and|y) (?:my|the|mi|el|la|otr[oa]) \w+|(?:with|con) (?:my|mi|el|la) \w+)\b/.test(p.t)&&REPARTE.test(`${M} ${ultima}`))k.entre=2;
   continue;
  }
  // The people it is split between, and in how many payments: neither is an amount.
  const usados=new Set<number>(),usa=(i:string|number)=>usados.add(Number(i)),reparte=REPARTE.test(`${M} ${ultima}`)&&!/\b(?:a|at|en) #\d+ (?:mil |colones )?(?:cada|each|c\/ ?u)\b|\bcada un[oa] (?:me |nos )?(?:paga|cuesta|sale|vale|cobro|va)\b|\beach (?:one )?(?:pays?|costs?)\b/.test(M);
  {const q=PARTES.exec(p.t);if(q&&!p.ns[Number(q[1])]!.pct&&p.ns[Number(q[1])]!.v<=60&&(/\b(?:rest\w*|demas|falta|saldo|lo otro|dividi\w*|split\w*|iguales|equal|pagos?|cuotas?|tractos?|quincenas?|mensualidades|installments?|payments?|instalments?|balance|abonos)\b/.test(p.t))&&!/\b(?:trabaj\w*|worked|vino)\b/.test(p.t)&&!new RegExp(`#\\d+ \\w+ (?:a|de|at) #`).test(p.t)){k.cuotas=p.ns[Number(q[1])]!.v;usa(q[1]!);}}
  {const s=/\bsplit(?:ting)? (?:that|it|the (?:rest|balance|remaining)|what\w* left) (?:in|into|by|over) #(\d+)$|\b(?:(?:lo otro|lo demas|el resto|eso|lo que falta|la otra parte)(?: \w+){0,4} en) #(\d+)$/.exec(p.t),i=s?Number(s[1]??s[2]):-1;if(i>=0&&!p.ns[i]!.monto&&p.ns[i]!.v<=60&&k.cuotas<2){k.cuotas=p.ns[i]!.v;usa(i);}}
  if(reparte&&k.cuotas<2){
   const g=/\b(?:somos|eramos|seriamos|seremos|vamos|son|there are|we are|were|its|entre|between|among|divid\w* (?:entre|en|by)|split \w* ?(?:by|between|among|with)?) (?:los |las |the |nosotr[oa]s |nosotros |us |como )*#(\d+)(?! mil)/.exec(p.t)??new RegExp(`#(\\d+) (?:of us|de nosotros|${GENTE})\\b`).exec(p.t);
   if(g&&!usados.has(Number(g[1]))&&!new RegExp(`#${g[1]} [a-z]+(?: [a-z]+)? (?:a|at|de) #\\d+(?: mil| colones)? (?:cada|each|c\\/)`).test(p.t)&&!p.ns[Number(g[1])]!.monto&&p.ns[Number(g[1])]!.v<=60){const mas=/\b(?:yo y|me and|y yo|and me|and i|and myself|conmigo|mas yo|plus me)\b/.test(p.t)&&!/\b(?:somos|we are|of us|en total|counting me)\b/.test(p.t)?1:0;k.entre=p.ns[Number(g[1])]!.v+mas;usa(g[1]!);}
   else if(/\b(?:entre (?:los|las)? ?dos|between (?:the )?(?:two|both)|(?:mi|my) \w+ (?:y|and) (?:yo|me|i)|a medias)\b/.test(p.t))k.entre=k.entre||2;
  }
  else{const g=/\b(?:somos|eramos|seriamos|fuimos|we are|there are|we were) (?:como )?#(\d+)|#(\d+) of us\b/.exec(p.t),i=g?Number(g[1]??g[2]):-1;if(i>=0&&!p.ns[i]!.monto){k.gente=p.ns[i]!.v;usa(i);}}
  // Percentages, by what they are said to be.
  const pcts=p.ns.map((n,i)=>({n,i})).filter(x=>x.n.pct&&!usados.has(x.i));
  /* «Adelanto del 35», without the sign. */p.ns.forEach((n,i)=>{if(!n.pct&&!n.monto&&!n.dol&&!usados.has(i)&&n.v>=5&&n.v<100&&new RegExp(`\\b(?:adelanto|anticipo|deposit|down payment|prima|entrada) (?:del?|of) #${i}(?! (?:mil|colones))`).test(p.t)&&!pcts.length&&(k.ls.some(x=>x.p>=1000)||montos.some(x=>x.v>=1000)))pcts.push({n,i});});
  for(const {n,i} of pcts){usa(i);
   if(/\b(?:iva|vat|tax|impuesto)\b/.test(p.t)&&n.v===13){k.iva=true;continue;}
   if(ADEL.test(p.t.replace(/\b(?:antes|before) (?:del?|the)? ?(?:iva|vat|tax)\b/g,' '))&&!REBAJA.test(p.t.replace(/\bmenos\b/,''))||YA.test(p.t)&&!REBAJA.test(p.t)&&!/\b(?:propina|tip|extra|bono)\b/.test(p.t)){if(k.adel&&k.adel!==n.v&&!CORRIGE.test(p.t)&&!/\b(?:pero|but|solo|only)\b/.test(p.t)){pendiente(p.x);continue;}k.adel=n.v;continue;}
   if(REBAJA.test(p.t)||/\b(?:baj(?:e|ar|arle|o|amos)|lower)\b/.test(p.t)){if((k.ls.length>1||montos.length>1)&&/\b(?:solo|only|just|nada mas)\b|(?:off|en|on|sobre|a) (?:the |la |el |l[oa]s )(?!total|todo)[a-z]/.test(p.t)){pendiente(p.x);continue;}if(k.desc){k.viejos.push(k.desc);if(!llevaCorrige){pendiente(p.x);continue;}}k.desc=n.v;continue;}
   if(EXTRA.test(p.t)||/\b(?:propina|tip|extra|bono|recargo|comision)\b/.test(ultima)){k.extra=n.v;continue;}
   if(ADEL.test(ultima)||/\b(?:rest|resto|demas|saldo|balance)\b/.test(ultima)||/\b(?:book|reserve|hold|secure|apartar|reservar|separar)\b/.test(p.t)||/\b(?:pide\w*|wants?|asks?|quiere|exige|cobra)\b/.test(p.t)&&!k.adel){k.adel=n.v;continue;}
   if(esUltimo||/^(?:(?:y |and )?(?:el |the )?#\d+ ?(?:de eso|of (?:that|it))?)$/.test(p.t)){k.pct=n.v;continue;}
   pendiente(p.x);
  }
  if(sonBilletes&&DA.test(p.t)||sonBilletes&&DE_BILLETES.test(p.t)||quiereVuelto&&DA.test(p.t)&&!/\b(?:me pag\w*|le pag\w*)\b.*\bpor\b/.test(p.t))dando=true;
  // The pieces of it: «mano de obra 45 mil y materiales 20».
  const partes=p.t.split(NEXO);
  for(let j=0;j<partes.length;j++){
   const c=partes[j]!.trim(),ids=[...c.matchAll(/#(\d+)/g)].map(m=>Number(m[1])).filter(i=>!usados.has(i));if(!ids.length)continue;
   // «Three gardens, 15k 22k and 18k»: one amount for each.
   if(!dando&&/#\d+ #\d+/.test(c)&&ids.filter(i=>p.ns[i]!.monto).length>=2&&ids.filter(i=>!p.ns[i]!.monto).every(i=>p.ns[i]!.v===p.ns.filter(n=>n.monto).length)){for(const i of ids){usa(i);if(p.ns[i]!.monto)k.ls.push({q:1,p:p.ns[i]!.v,de:c.replace(/#\d+/g,' ')});}continue;}
   const N=(i:number)=>p.ns[i]!,mil=(n:Num)=>{if(n.monto||n.v>=(dando?1000:100)||k.dol||n.v<5&&!dando)return n.v;const otro=[...k.ls.map(x=>x.p),...montos.map(x=>x.v)].some(v=>v>=1000);if(!otro)return n.v;k.tomados.push(`${n.v}=${n.v*1000}`);return n.v*1000;};
   if(/\b(?:son|es|era|fue|eran|cuesta|vale|sale|salio|quedo|quedamos|total|cobr\w*|is|was|cost\w*|charg\w*|la cuenta|the bill)\b/.test(c)&&!DA.test(c)&&!DE_BILLETES.test(c))dando=false;else if(j&&sonBilletes&&DA.test(c))dando=true;
   if(dando){
    // «Tres billetes de 20 mil y uno de 5 mil», «a 20000, a 10000 and a 5000».
    let r=c;const suma=(q:number,i:number)=>{k.dado+=q*mil(N(i));usa(i);};
    for(const m of c.matchAll(/#(\d+) (?:billetes? |notes? |bills? |twenties |tens |fives |fifties )?(?:de |of )?(?:a )?#(\d+)|#(\d+) #(\d+)(?: \w+)? ?(?:billetes?|notes?|bills?)/g)){suma(N(Number(m[1]??m[3])).v,Number(m[2]??m[4]));r=r.replace(m[0],' ');}
    for(const m of r.matchAll(/#(\d+)/g))if(!usados.has(Number(m[1])))suma(1,Number(m[1]));
    continue;
   }
   if(PAGO.test(c)&&!POR_COSA.test(c)||pagando&&/^(?:despues |luego |later |then |otr[oa]s? |another |hoy |ayer )*#\d+(?: mas| more)?(?: \w+)?$/.test(c)){if(ids.length>1){pendiente(p.x);break;}pagando=true;k.pagado+=mil(N(ids[0]!));usa(ids[0]!);continue;}
   if(tenia&&/\b(?:en total|total)\b/.test(c)&&!/\b(?:todo junto)\b/.test(c)&&/\b(?:total|en total) (?:es |son |de |is |fue |da |queda )?(?:en |a )?#|#\d+ (?:en total|total|in total)/.test(c)&&!esUltimo){pendiente(p.x);continue;}
   if(k.ls.length&&ids.length===1&&/\b(?:sacar\w*|restar\w*|restele|descontar\w*|minus|subtract|take out|menos) (?:\w+ ){0,2}#\d+/.test(c)&&N(ids[0]!).v>=100){k.rebaja+=mil(N(ids[0]!));usa(ids[0]!);continue;}
   if(REBAJA.test(c.replace(/\b(?:les?|yo) hago\b/g,' '))&&!/\b(?:barato|quit\w*)\b/.test(c)&&ids.length===1&&k.ls.length){k.rebaja+=mil(N(ids[0]!));usa(ids[0]!);continue;}
   const cada=CADA_R.test(c)||CADA_R.test(p.t)&&partes.length===1,[a,b]=ids;
   // «Make it 9, not 10»: the one that is denied has no place.
   if(ids.length===1&&/^(?:no|not|en vez de|en lugar de|instead of) #\d+(?: [a-z]+)?$/.test(c)){ids.forEach(usa);continue;}
   // Another amount for something that was already told.
   if(llevaCorrige&&(k.ls.length||ids.length>1)){
    // «No sorry, it was seven loads», «eran seis asientos, no cinco»: how many, of the line that is counted that way.
    const chicos=ids.map(N).filter(n=>!n.monto&&!n.dol&&n.v<1000),deEsa=k.ls.filter(x=>x.q!==1&&palabras(x.de).some(w=>palabras(p.t.replace(/#\d+/g,' ')).includes(w)));
    if(chicos.length===ids.length&&deEsa.length===1&&ids.length<=2&&(/\b(?:cambi|change)/.test(c)||!/ (?:a|at|en) #\d+(?: cada| each|$)/.test(c))){const q=ids.length===1?chicos[0]!:chicos.find(n=>n.v!==deEsa[0]!.q);if(q&&(ids.length===1||chicos.some(n=>n.v===deEsa[0]!.q))){deEsa[0]!.q=q.v;ids.forEach(usa);continue;}}
    const viejo=ids.map(N).find(n=>k.ls.some(x=>x.p===n.v||x.p===n.v*1000)),nuevos=ids.map(N).filter(n=>n!==viejo),ws=(x=>x.length?x:palabras(M.replace(/#\d+/g,' ')).filter(w=>w!=='subio'))(palabras(c.replace(/#\d+/g,' '))),con=viejo?k.ls.filter(x=>x.p===viejo.v||x.p===viejo.v*1000):k.ls.filter(x=>palabras(x.de).some(w=>ws.includes(w)));
    const cerca=nuevos.length===1&&!ws.length?[...k.ls].sort((x,y)=>Math.abs(Math.log(x.p/nuevos[0]!.v))-Math.abs(Math.log(y.p/nuevos[0]!.v)))[0]:undefined;
    const suyo=con.length===1?con[0]!:cerca&&Math.abs(Math.log(cerca.p/nuevos[0]!.v))<0.7?cerca:!con.length&&k.ls.length===1&&!ws.length?k.ls[0]!:null;
    if(nuevos.length===1&&suyo&&(nuevos[0]!.monto||nuevos[0]!.v>=100||suyo.p>=1000&&nuevos[0]!.v>=5)){const w=nuevos[0]!,igual=!w.monto&&!k.dol&&w.v<1000&&suyo.p>=1000&&Math.abs(Math.log(suyo.p/(w.v*1000)))<1;k.viejos.push(suyo.p);if(igual)k.tomados.push(`${w.v}=${w.v*1000}`);suyo.p=igual?w.v*1000:mil(w);ids.forEach(usa);continue;}
    if(!/\b(?:mas|plus|tambien|also)\b/.test(p.t)&&/\b(?:perdon|digo|corrij\w*|equivo\w*|actually|sorry|i mean\w*|make (?:it|that)|wait|en vez|en lugar|instead|no (?:eran?|son|fueron|fue)|cambie\w*|cambi(?:ar|a)|pong[ao]n?l[oa]s?|make them|como estaban?|dejel\w*|scratch|wrong|subio|medi mal)\b/.test(M)){pendiente(p.x);ids.forEach(usa);continue;}
   }
   // «Los manteles son 25», «las servilletas a 450»: of the line with that name.
   if(ids.length===1&&k.ls.length&&/^(?:y )?(?:l[oa]s?|el|the) [a-z ]+ (?:son|a|at|are|en) #\d+$/.test(c)){const ws=palabras(c.replace(/#\d+/g,' ')),con=k.ls.filter(x=>x.q!==1&&palabras(x.de).some(w=>ws.includes(w)));if(con.length===1){const n=N(a!);if(/ (?:son|are) #/.test(c)&&!n.monto&&n.v<100)con[0]!.q=n.v;else{k.viejos.push(con[0]!.p);con[0]!.p=n.v;}usa(a!);continue;}}
   if(ids.length===1){
    const n=N(a!),u=new RegExp(`#${a} (?:(?:mil|colones|dolares|dollars?) )?([a-z]+)`).exec(c)?.[1]??'',grande=n.monto||n.v>=100&&!new RegExp(`^${UNIDAD}$`).test(u);
    {const s=/(?:^| )([a-z]{4,}) (?:son|are|eran) #\d+$/.exec(c);if(s&&!n.monto&&!n.dol&&n.v<=500&&!/^(?:total|todo|todos|ellos|cuentas?|costs?|materiales|prices?|precios?)$/.test(s[1]!)&&/\b(?:cada|each|c\/ ?u)\b/.test(M)){usa(a!);k.suelta={q:n.v,u:s[1]!};continue;}}
    // «A 4 mil la libra» here and «3 libras» there: they meet by the unit.
    const tasa=cada?/ cada ([a-z]{4,})/.exec(c.slice(c.indexOf(`#${a}`)))?.[1]??new RegExp(`(?:por|la|el|al|cada|per|an?|every|each) (${UNIDAD}|[a-z]{4,})\\b(?!.*#)`).exec(c.slice(c.indexOf(`#${a}`)))?.[1]??/\b(?:cada|each|every|per|por) ([a-z]{3,}) /.exec(c)?.[1]??'':'';
    if(cada&&(grande||k.dol||/\b(?:charg\w*|cobr\w*|gan[oe]|pag\w*|earn\w*|paid|make|get)\b/.test(c)&&/ (?:an?|per|la|por|cada|each|every) (?:hora|hour|hr|dia|day)\b/.test(c)&&n.v>=5||k.ls.some(x=>x.p>=1000))){usa(a!);if(!k.suelta&&/\b(?:both|ambos|ambas|l[oa]s dos)\b/.test(M))k.suelta={q:2,u:tasa||'una'};const v=mil(n),deEllas=tasa?k.ls.filter(x=>x.q!==1&&palabras(x.de).includes(raiz(tasa))):[];if(!k.suelta&&deEllas.length===1){k.ls.push({q:deEllas[0]!.q,p:v,de:c.replace(/#\d+/g,' ')});continue;}if(k.suelta&&(!tasa||raiz(k.suelta.u)===raiz(tasa)||/^un[oa]$/.test(tasa))){k.ls.push({q:k.suelta.q,p:v,de:`${c} ${k.suelta.u}`});k.suelta=null;}else{if(k.tarifa)pendiente(k.tarifa.trozo);k.tarifa={p:v,u:tasa,trozo:p.x};}continue;}
    if(!grande&&(!k.dol||!n.dol&&new RegExp(`^${UNIDAD}$`).test(u))&&u&&!/^(?:de|por|para|en|for|of|in|y|and|colones|la|el|los|las|the|del|cuanto|total|mas|pesos|bucks)$/.test(u)){
     usa(a!);if(k.tarifa&&(!k.tarifa.u||raiz(k.tarifa.u)===raiz(u)||/^un[oa]$/.test(k.tarifa.u))){k.ls.push({q:n.v,p:k.tarifa.p,de:`${c} ${k.tarifa.trozo}`});k.tarifa=null;}else{k.suelta={q:n.v,u,trozo:p.x};}continue;}
    if(!grande&&!k.dol&&![...k.ls.map(x=>x.p),...montos.map(x=>x.v)].some(v=>v>=1000)&&!/^\S+(?: \S+){0,3} #\d+$/.test(c)&&!(k.ls.length&&/^(?:plus|mas|and|y|also|tambien) (?:otr[oa]s? |another )?#\d+ (?:for|de|por|en|in) [a-z]/.test(c))){pendiente(p.x);usa(a!);continue;}
    /* «450», next to thousands: 450, or 450 000? */if(!k.dol&&!n.monto&&(n.v<5||n.v>=100&&n.v<1000)&&[...k.ls.map(x=>x.p),...montos.map(x=>x.v)].some(v=>v>=1000)){pendiente(p.x);usa(a!);continue;}
    usa(a!);k.ls.push({q:1,p:mil(n),de:c.replace(/#\d+/g,' ')});
    // One price and one count told apart in the same message, with no «each»: of all of them.
    if(k.suelta&&p.ns.length>1){k.ls.at(-1)!.junto=`${String(k.suelta.q).replace('.',',')} ${k.suelta.u}`;k.suelta=null;}
    continue;
   }
   if(ids.length===2){
    const [x,y]=[N(a!),N(b!)],chico=!x.monto&&x.v<100?x:!y.monto&&y.v<100&&!(x.v<100&&!x.monto)?y:null,precio=chico===x?y:x,ic=chico===x?a!:b!,ip=chico===x?b!:a!;
    if(chico&&(precio.monto||precio.v>=100||precio.dol||k.dol)&&Number.isFinite(chico.v)){
     const entreLos=c.slice(c.indexOf(`#${a}`)+2+String(a).length-1,c.indexOf(`#${b}`)).trim(),v=mil(precio),multi=cada||/^(?:x|times)$/.test(entreLos)||/^(?:x|por|times) #\d+ (?:times|veces)/.test(c.slice(c.indexOf(`#${a}`)+3))||ic<ip&&/(?:^|\s)(?:a|at|x|@|de|of)$/.test(entreLos)||new RegExp(`#${ip} (?:la|el|per|an?|por|cada) (?!#)`).test(c)&&!new RegExp(`#${ip} (?:por|for) (?:l[oa]s|tod|the|all|both|[a-z]+[aei]r\\b)`).test(c),cosa=new RegExp(`#${ic} ([a-z]+(?: [a-z]+)?)`).exec(c)?.[1]?.replace(/ (?:de|q|que|a|por|for|en|for|at)$/,'')??'';
     usa(a!);usa(b!);
     if(multi)k.ls.push({q:chico.v,p:v,de:c.replace(/#\d+/g,' ')});else k.ls.push({q:1,p:v,de:c.replace(/#\d+/g,' '),...(cosa&&/#/.test(c)?{junto:`${String(chico.v).replace('.',',')} ${cosa}`}:{})});
     continue;
    }
   }
   pendiente(p.x);ids.forEach(usa);
  }
 }
}
/** They said that the prices already bring the tax: of the chat, never of a sentence that says they do not. */
const IVA_YA_DENTRO=/\b(?:ya |already )(?:traen?|llevan?|tienen?|viene[n]? con|has|have|includes?)\b[^.;]{0,20}\b(?:iva|vat|tax(?:es)?|impuestos?)\b|\b(?:iva|vat|tax(?:es)?|impuestos?) (?:ya )?(?:esta |viene |va |is |already )?inclu\w*|\binclu\w* (?:el |the )?(?:iva|vat|tax(?:es)?|impuestos?)\b|\b(?:ya (?:van? )?con (?:el )?iva|with (?:the )?(?:vat|tax) already)\b/;
const sinIvaDentro=(x:string)=>!/\b(?:no|not|sin|without|dont|doesnt)\b/.test(x)&&IVA_YA_DENTRO.test(x);
/** What the chat adds up to. null = the last message does not ask for it, or there is nothing to add up. */
export function cuentaDeLaCharla(dichos:readonly string[],l:L,aclaro=false,/** Another reader is about to give a figure: what is pending counts even if this one was not asked. */siempre=false):DeLaCharla|null{
 const crudo=dichos.at(-1)??'';if(crudo.length>300)return null;const u=llano(crudo).replace(/[¿?¡!]/g,' ');
 let iPide=dichos.length-1;if(!PIDE.test(u)){if(!aclaro&&!siempre)return null;iPide=dichos.findLastIndex(x=>PIDE.test(llano(x)));if(iPide<0){if(!siempre)return null;iPide=-1;}}
 const pide=llano(dichos[iPide]??'').replace(/[¿?¡!]/g,' ');if(!siempre&&NO_PIDE.test(pide))return null;
 const todos=dichos.slice(-30),previas=new Set(todos.slice(0,-1).flatMap(x=>palabras(llano(x)))),ultimoTrozo=llano(dichos[iPide]??'').replace(/[¿¡!]/g,' ').split(/[,;?]|\.(?!\d)/).filter(x=>PIDE.test(x)).at(-1)??pide,ajenas=/\btotal\b|\b(?:pending|pendiente|debiendo|owes?)\b|\bcuant[oa] (?:es|seria|me|le|suma|da|plata)\b/.test(ultimoTrozo)&&ultimoTrozo.trim().split(/\s+/).length<=9?[]:palabras(ultimoTrozo.replace(/\d+/g,' ')).filter(w=>!previas.has(w)&&palabrasDeMas(` ${w} `)>0);
 if(!siempre&&ajenas.length>2)return null;
 const k=VACIA();if(todos.some(x=>EN_DOLARES.test(llano(x))&&!/\bo\b|\bor\b|[?]/.test(llano(x))))k.dol=true;const soloIva=SOLO_IVA.test(ultimoTrozo);
 todos.forEach((x,i)=>lee(k,x,pide,i===todos.length-1));
 if(PERIODO.test(pide)&&k.cuotas<2)return null;
 // «62500 a month», split between five: of that month.
 if(k.tarifa&&!k.ls.length&&/^(?:mes|month|semana|week|quincena|dia|day|noche|night)/.test(k.tarifa.u)&&(REPARTE.test(pide)||k.adel||k.cuotas||k.extra)){k.ls.push({q:1,p:k.tarifa.p,de:k.tarifa.trozo});k.tarifa=null;}
 if(k.tarifa)k.pendientes.push(k.tarifa.trozo.replace(/"/g,''));
 // «5 bags of cement», with an amount next to it and nothing that says of which: not in silence.
 if(k.suelta?.trozo&&k.suelta.q>1&&k.ls.length&&!k.entre&&SE_CUENTA.test(llano(k.suelta.trozo)))k.pendientes.push(k.suelta.trozo.replace(/"/g,''));
 if(k.nada||/\b(?:gast\w*|spent|ganancia|profit)\b/.test(todos.map(llano).join(' '))&&/\b(?:queda\w*|gan\w*|left|profit)\b/.test(pide))return null;
 // «Y los 4 bancos, ¿cuánto?»: the price of something else.
 if(k.suelta&&enPiezas(todos.at(-1)!,[]).ns.some(n=>n.v===k.suelta!.q)&&!enPiezas(todos.at(-1)!,[]).ns.some(n=>n.monto))return null;
 if(k.gente&&!k.entre&&REPARTE.test(pide))k.entre=k.gente;
 const dol=k.dol&&!k.crc;if(k.dol&&k.crc)return null;
 if(!k.ls.length&&k.pagado&&(k.adel||k.pct)&&!k.pendientes.length&&!/\b(?:falta|queda|resto|left|owe|rest)\b/.test(pide)&&/\b(?:era|es|was|is) (?:the |el |un )?\d+ ?(?:%|por ?ciento|percent)/.test(todos.map(llano).join(' , '))){const x=k.adel||k.pct,T=k.pagado*100/x,M=(v:number)=>enCifras(k.dol?Math.round(v*100)/100:Math.round(v),k.dol,l);return {texto:l==='es'?`${M(k.pagado)} es el ${x} %: ${M(k.pagado)} ÷ ${x} × 100 = ${M(T)}. El total era ${M(T)}.`:`${M(k.pagado)} is ${x}%: ${M(k.pagado)} ÷ ${x} × 100 = ${M(T)}. The total was ${M(T)}.`,suma:M(T),cambiados:[],billetes:false,partes:0};}
 if(!k.ls.length&&!(k.pendientes.length&&(k.pagado||k.dado||k.adel||k.cuotas||k.desc||k.entre)))return null;
 if(k.pendientes.length&&!todos.some(x=>enPiezas(x,[]).ns.some(n=>n.monto||n.v>=100)))return null;
 if(k.pendientes.length)return {falta:k.pendientes[0]!};
 const es=l==='es',sinMoneda=!k.dol&&!k.crc,r1=(v:number)=>dol||sinMoneda?Math.round(v*100+1e-6)/100:Math.round(v+1e-6),m=(v:number)=>sinMoneda?String(r1(v)).replace('.',es?',':'.'):enCifras(r1(v),dol,l),n=(v:number)=>es?String(Math.round(v*100)/100).replace('.',','):String(Math.round(v*100)/100);
 const suma=k.ls.reduce((s,x)=>s+x.q*x.p,0);if(!(suma>0)||!Number.isFinite(suma)||suma>1e10)return null;
 let T=suma;const out:string[]=[];
 const reparte=REPARTE.test(pide)||k.entre>1,algo=k.desc||k.rebaja||k.iva||k.adel||k.extra||k.pagado||k.dado||k.cuotas||k.pct||reparte&&k.entre>1;
 if(k.ls.length===1&&k.ls[0]!.q===1){if(!algo&&!aclaro&&!soloIva&&!k.resta&&/* Something was taken out, and one is left. */!dichos.includes(''))return null;out.push(es?`Monto: ${m(T)}.`:`Amount: ${m(T)}.`);}else out.push(`${k.ls.map(x=>x.q===1?m(x.p):`${n(x.q)} × ${m(x.p)}`).join(' + ')} = ${m(T)}.`);
 for(const x of k.ls)if(x.junto)out.push(es?`Tomé ${m(x.p)} como el precio de ${x.junto} en total, no por unidad.`:`I took ${m(x.p)} as the price of ${x.junto} in all, not of each one.`);
 if(k.resta){out.push(es?`Menos ese gasto (${m(k.resta)}): ${m(T-k.resta)}.`:`Less that expense (${m(k.resta)}): ${m(T-k.resta)}.`);T-=k.resta;if(T<=0)return null;}
 if(k.desc){const d=T*k.desc/100;T-=d;out.push(es?`Con ${n(k.desc)} % menos (${m(d)}): ${m(T)}.`:`With ${n(k.desc)}% off (${m(d)}): ${m(T)}.`);}
 if(k.rebaja){out.push(es?`Con la rebaja: ${m(T)} − ${m(k.rebaja)} = ${m(T-k.rebaja)}.`:`With the discount: ${m(T)} − ${m(k.rebaja)} = ${m(T-k.rebaja)}.`);T-=k.rebaja;if(T<=0)return null;}
 /* With «plus VAT» said of something else in the same chat, it is not for this rule to say which is which. */const yaDentro=!k.iva&&todos.map(llano).some(sinIvaDentro);
 if(soloIva&&yaDentro){const d=T-T/1.13;out.push(es?`El IVA ya va incluido: son ${m(d)} de ese monto, y ${m(T-d)} sin IVA.`:`The VAT is already included: it is ${m(d)} of that amount, and ${m(T-d)} without it.`);if(sinMoneda)out.push(es?'¿Son colones o dólares?':'Is that in dollars or colones?');return {texto:out.join('\n'),suma:m(suma),cambiados:k.viejos.map(m),billetes:false,partes:0};}
 if(soloIva&&!yaDentro){const d=T*0.13;out.push(es?`Solo el IVA: 13 % de ${m(T)} = ${m(d)}.`:`Only the VAT: 13% of ${m(T)} = ${m(d)}.`);if(sinMoneda)out.push(es?'¿Son colones o dólares?':'Is that in dollars or colones?');return {texto:out.join('\n'),suma:m(suma),cambiados:k.viejos.map(m),billetes:false,partes:0};}
 if(k.iva){const d=T*0.13;T+=d;out.push(es?`Con el 13 % de IVA (${m(d)}): ${m(T)}.`:`With the 13% VAT (${m(d)}): ${m(T)}.`);}
 if(k.extra){const d=T*k.extra/100;out.push(es?`El ${n(k.extra)} % es ${m(d)}, y con eso son ${m(T+d)}.`:`${n(k.extra)}% is ${m(d)}, and with that it is ${m(T+d)}.`);T+=d;}
 if(k.pct){const d=T*k.pct/100;out.push(es?`El ${n(k.pct)} % es ${m(d)}.`:`${n(k.pct)}% is ${m(d)}.`);}
 let queda=T;
 if(k.adel){const d=T*k.adel/100;queda-=d;out.push(es?`El ${n(k.adel)} % es ${m(d)}, y quedan ${m(queda)}.`:`${n(k.adel)}% is ${m(d)}, and ${m(queda)} is left.`);}
 if(k.pagado){if(k.pagado>queda+0.5)return null;out.push(es?`Menos ${m(k.pagado)} que ya se dio: quedan ${m(queda-k.pagado)}.`:`Less ${m(k.pagado)} already given: ${m(queda-k.pagado)} is left.`);queda-=k.pagado;}
 if(k.cuotas>1){out.push(es?`${queda<T?'Lo que queda, en':'En'} ${k.cuotas} pagos iguales: ${m(queda/k.cuotas)} cada uno.`:`${queda<T?'What is left, in':'In'} ${k.cuotas} equal payments: ${m(queda/k.cuotas)} each.`);}
 if(k.hechas&&k.cuotas>k.hechas){const u=queda/k.cuotas;out.push(es?`Ya van ${k.hechas} (${m(u*k.hechas)}): faltan ${k.cuotas-k.hechas}, que son ${m(u*(k.cuotas-k.hechas))}.`:`${k.hechas} are done (${m(u*k.hechas)}): ${k.cuotas-k.hechas} are left, which is ${m(u*(k.cuotas-k.hechas))}.`);}
 if(k.entre>1)out.push(es?`Entre ${k.entre}: ${m(queda)} ÷ ${k.entre} = ${m(queda/k.entre)} cada uno.`:`Split between ${k.entre}: ${m(queda)} ÷ ${k.entre} = ${m(queda/k.entre)} each.`);else if(REPARTE.test(ultimoTrozo)&&!k.cuotas&&!/\bpone\b/.test(ultimoTrozo))return null;
 if(k.dado){const d=k.dado-queda;out.push(d<0?es?`Con ${m(k.dado)} no alcanza: faltan ${m(-d)}.`:`${m(k.dado)} is not enough: ${m(-d)} is missing.`:Math.abs(d)<0.005?es?'Es el monto exacto: no hay vuelto.':'It is the exact amount: there is no change.':es?`Vuelto: ${m(k.dado)} − ${m(queda)} = ${m(d)}.`:`Change: ${m(k.dado)} − ${m(queda)} = ${m(d)}.`);}
 else if(/\b(?:vuelt\w*|change)\b/.test(ultimoTrozo))return null;
 for(const x of new Set(k.tomados)){const [a,b]=x.split('=');if(k.ls.some(y=>y.p===Number(b))||k.dado||k.pagado)out.push(es?`Tomé "${a}" como ${enCifras(Number(b),false,l)}; si no es así, dígamelo.`:`I took "${a}" as ${enCifras(Number(b),false,l)}; tell me if that is not right.`);}
 if(sinMoneda)out.push(es?'¿Son colones o dólares?':'Is that in dollars or colones?');
 return {texto:out.join('\n'),suma:m(suma),cambiados:k.viejos.map(m),billetes:sonDeBilletes(todos),partes:k.entre>1?k.entre:k.cuotas>1?k.cuotas:0};
}
const EN_DOLARES=/\b(?:(?:in|en|son|its|its all|esta en|thats|those are|eran|fueron) (?:us )?(?:dolares|dollars|usd|bucks))\b/;
/** «¿Cuánto es solo el IVA?»: the tax alone. */
export const SOLO_IVA=/\b(?:(?:solo|solamente|nada mas|only|just)(?: \w+){0,3} (?:iva|vat|tax|impuesto)|(?:iva|vat|tax|impuesto) (?:solo|solito|nada mas|alone|only|by itself)|(?:cuanto|how much) (?:es|seria|is|would)(?: be)? (?:el|de|the|del) (?:iva|vat|tax|impuesto))\b/;
/** «Con el 13», «un 10 de descuento»: percentages, when the chat speaks of the tax or of a discount, and nothing says thousands. */
/** Square feet are a measure like meters («$2.50 per sq ft», «its 120 sq ft» was $122.50): the readers below know meters. Only to work it out, never shown. */
const enMetros=(x:string)=>x.replace(/\b(an?|per|each|the|every) (?:sq(?:uare|\.)? ?(?:ft|feet|foot|footage)|sqft|ft2)\b\.?/gi,'$1 meter').replace(/\bpie cuadrado\b/gi,'metro').replace(/\b(?:sq(?:uare|\.)? ?(?:ft|feet|foot|footage)|sqft|ft2)\b\.?/gi,'meters').replace(/\bpies? cuadrados?\b/gi,'metros');
/** What another message said, changed by a later one (round 81): «half day more» is of the days told before, and «delivery is free» takes its price out. '' = a message that is already applied. */
const UNO_MAS=/^(?:(?:ah|ok|y|and|oh|actually|mejor|perdon|sorry|es|son|fue|it was|plus|mas) )*(?:(half|medi[oa]|an?|one|un[oa]?|otr[oa]|another|\d{1,2}) (?:(half) )?(?:an? |medi[oa] )?(dia|day|hora|hour)s? (?:mas|more|extra)|(?:another|otr[oa]) (half|medi[oa]) (dia|day|hora|hour))$/;
const TOTAL={es:'cuánto es el total',en:'how much is the total'};
function conCambios(xs0:readonly string[]):string[]{
 const xs=[...xs0];
 xs.forEach((x,i)=>{
  const t=llano(x).replace(/[¿?¡!.,]+/g,' ').replace(/\s+/g,' ').trim(),m=i?UNO_MAS.exec(t):null,g=i&&!m?ES_GRATIS.exec(t)?.[1]:undefined,en=/\b(?:day|hour|half|more|is|are|free|for)s?\b/.test(t),ya=i===xs.length-1?TOTAL[en?'en':'es']:'';
  if(m){const suma=/^(?:half|medi)/.test(m[1]??m[4]!)||!!m[2]||/ medi[oa] /.test(` ${t} `)?0.5:/^\d/.test(m[1]!)?Number(m[1]):1,re=new RegExp(`(?<![\\d.,])(\\d{1,3}(?:[.,]5)?)(?= (?:${/^(?:dia|day)$/.test(m[3]??m[5]!)?'d[ií]as?|days?':'horas?|hours?'})\\b)`,'i'),j=xs.findLastIndex((y,k)=>k<i&&re.test(y));
   if(j>=0){xs[j]=xs[j]!.replace(re,y=>String(Number(y.replace(',','.'))+suma).replace('.',en?'.':','));xs[i]=ya;}return;}
  if(g){const w=g.slice(0,6),de=xs.slice(0,i).flatMap((y,k)=>y.split(/,\s+|;\s*|\s(?:y|and|mas|más|plus)\s/i).filter(p=>/\d/.test(p)&&llano(p).split(/[^a-z]+/).some(z=>z.startsWith(w))).map(p=>({k,p})));if(de.length===1){xs[de[0]!.k]=xs[de[0]!.k]!.replace(de[0]!.p,' ').replace(/(?:[,;]|\s(?:y|and|mas|más|plus))\s*$/i,'').trim();xs[i]=ya;}}
 });
 return xs;
}
/** «Solo va un ayudante», «forget the deck»: over what was told (cambia-de-idea.ts). */
const conIdea=(xs:readonly string[]):string[]=>{const c=conCambiosDeIdea(xs);if(c.ultimo===null)return c.xs;const ys=[...c.xs];ys[ys.length-1]=TOTAL[/\b(?:make|the|only|just|its|forget|actually|dollars?|for)\b/i.test(xs.at(-1)!)?'en':'es'];return ys;};
/** «Debo 40 mil y pagué 10 mil»: one's own payment is taken off, it was added up (round 83). */
const conDeuda=(xs:readonly string[]):string[]=>{let debe=false;return xs.map(x=>{const t=llano(x);if(/\b(?:debo|debia|quede debiendo|i owe|i owed)\b/.test(t))debe=true;return debe?x.replace(/(?<!\p{L})(?:ya )?(?:pagu[eé]|abon[eé]|di|deposit[eé])(?= (?:como )?[₡$]?\d)/giu,'ya he pagado').replace(/\bi(?: already)? paid(?= \$?\d)|\b(?:already )?paid(?= \$?\d)/gi,'have already paid'):x;});};
/** «I'll throw in the edging for free»: with no price told for it, the sum stays as it was. */
export const conRegalo=(xs:readonly string[]):string[]=>xs.map((x,i)=>{const w=REGALO.exec(llano(x).replace(/[.!]+$/,''))?.[1];if(!w||i===xs.length-1)return x;const r=w.split(' ').at(-1)!.slice(0,6);return xs.slice(0,i).some(y=>/\d/.test(y)&&llano(y).includes(r))?`${w} is free`:'';});
function leerConPorcentajes(xs1:readonly string[]):string[]{
 const xs=conCambios(conRegalo(conIdea(conRebajaResuelta(conDeuda(xs1))))).map(enMetros);
 const iva=xs.some(x=>/\b(?:iva|vat|tax|impuesto)\b/i.test(x)),no='(?![\\d.,]*\\d|\\s*(?:%|por ?ciento|percent|pct|mil|k\\b|rojos?|colones|d[oó]lar|dollar|usd|horas?|hours?|d[ií]as?|days?|metros?|cuotas?|pagos?))';
 /* Round 69: «falta agregarle el 13», with no word for the tax, was ₡13 000. A bare 13 that is added is the tax; «13 mil» or «13 metros» are not. */const SUMA_13=new RegExp(`\\b((?:agreg|sum|p[oó]ng|pon[eg]|falta|aplic|c[aá]rg|add|plus)\\w*(?: \\w+){0,3} (?:el|the) )13${no}(?! (?:de|of|\\p{L}+s)\\b)`,'iu');
 return xs.map(x0=>{const x=iva?x0:x0.replace(SUMA_13,'$113 % de iva');let y=x.replace(new RegExp(`\\b((?:un|el|con|a|del?|the|hago) )(\\d{1,2})${no}(?= (?:de |in |of )?(?:descuento|rebaja|menos|off|discount)\\b)`,'gi'),'$1$2 %').replace(new RegExp(`\\b((?:descuento|discount|rebaja) (?:del?|of) (?:un )?)(\\d{1,2})${no}`,'gi'),'$1$2 %');if(iva&&!/%/.test(y))y=y.replace(new RegExp(`\\b((?:con|m[aá]s|plus|with|el|the) (?:el |the )?)13${no}(?! \\p{L}+s\\b)`,'iu'),/\b(?:iva|vat|tax)\b/i.test(x)?'$113 %':'$113 % de iva');return y;});
}
export const conPorcentajes=unaVezConTodo(leerConPorcentajes,40);
/** Counted to be charged: «5 sacos de cemento», and not «3 cuartos» of the house that is painted. */
const SE_CUENTA=/^(?:y |and |mas |plus )?\d+ (?!(?:cuartos?|rooms?|bedrooms?|personas?|people|dias?|days?|horas?|hours?|semanas?|weeks?|meses|months)\b)[a-z]+(?: (?:de|of) [a-z ]+)?$/;
const sonDeBilletes=(xs:readonly string[])=>xs.some(x=>DE_BILLETES.test(enPiezas(x,[]).t));
/** The number that is seen is not the amount: «ciento y resto», «half of fifty thousand», «a fiver in thousands». */
export const montoAMedias=(x:string)=>/\b(?:y|and) (?:pico|resto|tanto|algo|change|something)\b|\b(?:half|mitad|doble|double|tercio|third|quarter) (?:of|de|del)\b|\b(?:fiver|tenner|quinienton|millonada)\b/.test(llano(x));
/** How many amounts of the chat another answer leaves out. Each change they asked for («déjelo a 2500») explains one that is not in sight. */
export function montosQueFaltan(dichos:readonly string[],respuesta:string):number{
 const vistos=respuesta.replace(/(\d)[.,](?=\d{3}(?!\d))/g,'$1');let faltan=0,cambios=0;
 for(const x of dichos){const t=llano(x);if(CORRIGE.test(t)||FUERA.test(t)||/^(?:y )?(?:l[oa]s?|el|the) [a-z ]+ (?:son|a|at|are|en) [₡$]?\d[\d.,]*$/.test(t))cambios++;for(const n of enPiezas(x,[]).ns)if((n.pct?!/\b(?:mitad|half|tercera parte|third)\b/i.test(respuesta):n.monto||n.v>=100)&&!new RegExp(`(?<!\\d)${String(n.v).replace('.','[.,]')}(?!\\d)`).test(vistos))faltan++;}
 return Math.max(0,faltan-cambios);
}
/** The lines they told, only when each amount has its place and there is nothing else in it. */
export function renglonesDe(dichos:readonly string[]):{q:number;p:number;de:string}[]|null{const k=VACIA();dichos.forEach(x=>lee(k,x,'',false));return k.pendientes.length||k.nada||k.tarifa||!k.ls.length||k.desc||k.rebaja||k.cuotas||k.entre?null:k.ls.map(({q,p,de})=>({q,p,de}));}
