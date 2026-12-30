import {plegado,cifra} from '@/lib/asistente/plegar';
import {conRojos} from '@/lib/quote-ai';
import {comoLoDijo} from '@/lib/asistente/como-lo-dijo';
import {loDelCliente} from '@/lib/asistente/renglon-dudoso';
import {conJerga} from '@/lib/asistente/cuenta-de-la-charla';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {enSignos,inicioDeLaCuenta,OTRO} from '@/lib/asistente/cuenta-exacta';
/**
 * EVERY NUMBER AND EVERY CHANGE HAS ITS PLACE IN THE TOTAL, OR THERE IS NO TOTAL (round 129). Many rules can write a sum, and each one leaves out what it
 * does not know. This reads none of their formulas: it takes the messages and the answer, and looks for one piece of the messages that the answer does
 * not account for. A number that is nowhere and that no later one replaced; a payment that was added, or a line that was taken off; a price per hour,
 * night or person with no number of them; a change that changed nothing. That piece is what is asked. Pure.
 */
type L='es'|'en';type Num={v:number;m:string;u:string;tras:string};type Pieza={dice:string;t:string;ns:Num[];j:number;pago:boolean};
const PAGO=/\b(?:(?:me|nos|le|les|ya|he|she|they|i|we|client[ea]?|customer|already|habia\w*|has|have|ha|han)(?: (?:just|already|ya|lo|le|me|ha|han|has|have))* (?:di|dio|dieron|dado|pag(?:o|ue|ado|aron)|abon\w+|adelant\w+|deposit\w+|gave|paid|sent|transf\w+|hizo sinpe|sinpe[oa]\w*|puso|pone|doy|da|apart[eo]|put in)|(?:di|abone|deposite|pague|pone|doy)(?= )|(?:de|como|as a) (?:adelanto|anticipo|prima|abono|deposit)|(?:adelanto|anticipo|prima|abono|deposit|down payment|up ?front)|(?:gave|paid) (?:me|him|her|us|them))\b/;
const MENOS=/\b(?:descuent\w*|discount|off|menos|less|minus|rebaj\w*|baj(?:o|a|e|ar\w*|el[oe]s?)|quit\w*|take|knock\w*|devol\w*|refund\w*)\b/;
/** Something they said before is no longer so. */
const CAMBIA=/\b(?:mejor|perdon|digo|sorry|actually|wait|instead|en vez|al final|i mean|era[n]?|equivo\w*|cambi\w*|change\w*|make (?:it|that|them)|bueno|no,|corri\w+|solo|only|just|ahora|now|entonces|then|son|fueron|sale|subi\w*|baj\w*|deje\w*|pong\w*|serian|es|is|its|theyre|are)\b/;
/** It cannot be only one more line: it puts something in the place of something. */
const CORRIGE=/\b(?:perdon|digo|sorry|actually|wait|instead|en vez de|i mean|eran|equivo\w*|mejor (?:son|en|a|solo|que sean)|make that|bueno (?:el|la|los|las|no|son)|except\w*|menos (?:el|la|los|las)|but the)\b/,MAS=/\b(?:mas|agreg\w*|sum\w*|add|plus|also|tambien|another|otr[oa]s?|extra|aparte|ademas|incluy\w*)\b/;
/** A piece with no number, and one of these: it may change the account. */
const TOCA=/\b[a-z]{3,} (?:ya )?no$|\b(?:take (?:it |the [a-z ]+ )?(?:out|off)|scratch|no (?:se )?l[aeo]s? [a-z]+|no (?:va|van|quier\w*|l[aeo]s? (?:cobr|quier|ocup|llev|voy)\w*|se (?:l[aeo]s? )?cobr\w*|paga|pone|cuenta|vino|lleg\w*|entra)|ya no|doesnt|does not|(?:dont|do not) (?:want|need|charge)|(?:didnt|did not) (?:come|show|do|finish)|quit\w*|remove\w*|drop\w*|cancel\w*|borr\w*|skip\w*|leave (?:it |that |the [a-z]+ )?(?:out|off)|falt[oe] (?:a|un)\w*|missed|gratis|free|(?<!\b(?:el|un|del|al|mi|su) )regal\w*|doble|double|twice|triple|mitad|half|tercera parte|third|quarter|tercio|(?:cada|each|every|per|por) (?:noche|dia|persona|viaje|visita|night|day|person|trip|visit|week|semana|mes|month)|both|ambos|ambas|los dos|las dos|otr[oa] (?:[a-z]+ )?(?:igual|mas)|another one|lo mismo|the same|igual (?:en|para|que)|last (?:week|day|visit|one)|ultim[oa] (?:dia|semana|visita|hora)|(?:l[oa]|un[oa]) (?:trajo|pone|compra)\w*|will buy|buys|tip|propina|(?:sin|without) (?:el|la|los|las|the|cobrar)|excepto|except|en vez|instead)\b/;
const PIDE=/\b(?:cuant[oa]s?|how much|total|whats?|cual|saldo|balance|sum[ae]\w*|add (?:it|them) up|calcul\w*)\b/,NADA=/^(?:(?:hola|buenas|hi|hello|gracias|thanks|por favor|please|porfa|ok|okay|listo|si|yes|no|bueno|perfecto|mae|diay|ya|that|it|y|and|sin|iva|vat|tax|impuesto|without) ?)*$/;
const NUMERO='#[\\d.]+|dos|tres|two|three',NIEGA=/\b(?:no|not|dont|doesnt|didnt|falt[oe]|missed|sin|without|ya no|quit\w*|remove\w*|drop\w*|cancel\w*|borr\w*|skip\w*|leave|except\w*)\b/;
/** What the answer has for each of those words. */
const EVIDENCIA:[RegExp,RegExp][]=[
 [/\b(?:mitad|half)\b/,/50 ?%|mitad|half|partes|parts|\b\d+[.,]5\b|÷ ?2\b/i],[/\b(?:gratis|free|regal\w*)\b/,/gratis|free|rest[eé]|took/i],[/\b(?:doble|double|twice|triple)\b/,/doble|double|partes|parts|shares|[23] ×/i],[/\b(?:tercera parte|third|tercio|quarter)\b/,/33|÷ ?[34]|25 ?%|tercera|third/i],[/\b(?:tip|propina)\b/,/propina|tip|con eso|with that/i],[/\b(?:both|ambos|ambas|l[oa]s dos)\b/,/2 ×|÷ ?2\b/],
 [/\b(?:iva|vat|tax|impuesto\w*)\b/,/iva|vat|tax/i]];
const UNIDADES:[string,RegExp][]=[['h',/^(?:horas?|hours?|hrs?)$/],['d',/^(?:dias?|days?)$/],['n',/^(?:noches?|nights?)$/],['p',/^(?:personas?|people|person|cabezas?|heads?|guests?|invitad[oa]s?)$/],['s',/^(?:semanas?|weeks?)$/],['m',/^(?:metros?|meters?|m2)$/],['x',/^(?:mes|meses|months?)$/],['v',/^(?:viajes?|trips?)$/],['w',/^(?:visitas?|visits?)$/],['z',/^(?:docenas?|dozens?)$/],['k',/^(?:kilos?|km|kilometros?|kilometers?)$/]];
const unidad=(w:string)=>UNIDADES.find(([,r])=>r.test(w))?.[0]??'',raiz=(w:string)=>w.replace(/(?:es|s)$/,'').slice(0,6),COMUN=/^(?:final|pero|when|cada|para|como|este|esta|that|this|with|each|colones|dolares|dollars?|total|cuant\w*|much|tambien|also|plus|quite\w*|agreg\w*|cotiz\w*|quote|estimate|cobr\w*|charge\w*|mejor|solo|only|just|ahora|entonces|from|them|they|have|seria\w*|want\w*|quier\w*|cliente\w*|client\w*|make|change\w*|cambi\w*|equivo\w*|dije|perdon|sorry|wrong|eran|sean|ahora|mejor|more|fueron)$/;
const MENUDA=/^(?:uno|sin|out|off|take|has|her|his|him|can|all|any|but|too|ese|esa|esos|esas|two|dos|van|the|and|los|las|del|por|con|for|its|son|una|que|mas|not|was|are|usd|now|ya)$/,raices=(t:string,n=4)=>[...new Set(t.replace(/[¢$#%][\d.]+/g,' ').split(/[^a-z]+/).filter(w=>w.length>=n&&!MENUDA.test(w)&&!COMUN.test(w)&&!/^[hdnpsmxk]$/.test(unidad(w))).map(raiz))];
const comparte=(a:string,b:string)=>{const x=raices(a),y=raices(b);return x.some(w=>y.includes(w));};
/** «Treinta y cinco», «tres horas y media»: one number, and not two pieces. */
const CORTE=new RegExp(`[;:\\n]+|[.!?](?=\\s|$)|,(?!\\d)|(?<!hundred|thousand|ciento|cientos)\\s(?=(?:y|and|pero|but|plus|m[aá]s) (?!(?:un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|medi[oa]|half|a (?:half|quarter)|quinientos|[a-z]+cientos|pico|[a-z]+ (?:hundred|tejas)|\\d+ tejas)(?![\\p{L}])))`,'iu');
/** Numbers of it that are no part of a sum: how long the price is good for, a size, a time, «not 22». */
const FUERA=/\b(?:(?:garantia|validez|valid[ao]?|vale|good|warranty|guarantee|entrega|listo|dura\w*|tarda\w*|takes)(?: (?:de|for|por|en|in|hasta|is|es))* #\d+ [a-z]+|(?:not|no)(?: eran?| son)? [¢$#][\d.]+(?: [a-z]+)?$|(?:hace|desde hace) #\d+ [a-z]+|not #\d+(?= (?:i|as|like)\b)|#\d+ [a-z]+ ago|\bun[oa]? (?:[a-z]+ )?de #\d+(?= [a-z]+ (?:a|en|por) | (?:a|en|por) [¢$#])|#[\d.]+ por_ #[\d.]+|(?:de|from) [¢#]\d+ (?:a|to) [¢#]\d+)/g;
function enPiezas(dichos:readonly string[],l:L):Pieza[]{
 const porMetro=dichos.some(x=>/\b(?:metros?|meters?|m2|m²|sq|square)\b/i.test(x)&&/\b(?:el|por|per|a|an|each|al) (?:metro|meter|m2|m²|sq|square)/i.test(x));
 return dichos.flatMap((x,j)=>{const xs=x.split(CORTE).map(y=>y?.trim()).filter(Boolean) as string[];
  /* «11 mil, no perdón, 12 500»: said together. */for(let q=xs.length-1;q>0;q--)if(/^(?:(?:no|hm+|mm+|perdon|digo|mejor|sorry|wait|actually|i mean|ah|uy|oh) ?)+$/.test(plegado(xs[q-1]!)))xs.splice(q-1,2,`${xs[q-1]}, ${xs[q]}`);
  /* «Tierra y abono 28 mil»: one thing. */for(let q=xs.length-1;q>0;q--)if(/^(?:y|and) /i.test(xs[q]!)&&/\d/.test(xs[q]!)&&!/\d/.test(xs[q-1]!)&&xs[q-1]!.split(' ').length<4&&!TOCA.test(plegado(xs[q-1]!)))xs.splice(q-1,2,`${xs[q-1]} ${xs[q]}`);
  /* «Falta la visita, 9 mil»: the same. */for(let q=xs.length-1;q>0;q--)if(/^(?:a |en |son |at |for )?[₡$]?\d[\d.,]*(?: ?mil| ?k)?(?: colones| dolares| dollars)?$/i.test(xs[q]!)&&!/\d/.test(xs[q-1]!)&&xs[q-1]!.split(' ').length<6&&!TOCA.test(plegado(xs[q-1]!)))xs.splice(q-1,2,`${xs[q-1]}, ${xs[q]}`);
  let pago=false;const jardin=/\b(?:jardin\w*|zacate|cesped|plantas?|tierra|poda\w*|sacos?)\b/.test(plegado(dichos.join(' ')));return xs.map(dice=>{
   const y=conJerga(comoLoDijo([plegado(conRojos(dice))])[0]??dice,[]),t=(enSignos(y,l)??y.replace(/(?<![\d.,])\d[\d.,]*/g,z=>`#${cifrasDe(z)[0]??0}`)).replace(FUERA,' ').replace(porMetro?/$^/:/#[\d.]+ (?:por_ #[\d.]+ ?)?(?:metros?|meters?|m|cm|pulgadas|inch\w*|feet|ft)\b/g,' ');
   pago=PAGO.test(jardin?t.replace(/\babono\b/g,' '):t)||pago&&/^(?:(?:y|and|a|un[oa]?|otr[oa]s?|another|despues|luego|hoy|ayer|then|today|yesterday|later) )*[¢$#][\d.]+(?: (?:hoy|ayer|today|yesterday))?$/.test(t.trim());return {dice,t,j,pago,ns:[...t.matchAll(/([¢$#%])(\d+(?:\.\d+)?)(?: ([a-z]+))?/g)].map(m=>({v:Number(m[2]),m:m[1]!,u:unidad(m[3]??''),tras:m[3]??''}))};});});
}
const de=(x:number,ys:readonly number[])=>ys.some(y=>Math.abs(y-x)<.011);
/** Every number that an answer shows. */
export const cifrasDe=(t:string):number[]=>[...t.matchAll(/(?<![\d.,])\d[\d.,]*(?: ?mil\b)?/g)].map(x=>{const n=x[0].replace(/ ?mil$/,'').replace(/[.,]+$/,'').replace(/[.,](?=\d{3}(?!\d))/g,'').replace(',','.');return Number(n)*(/mil$/.test(x[0])?1000:1);});
/** An answer with a sum of theirs, and not a price of the guide, a law or a list. */
export const daUnaSuma=(t:string):boolean=>(/(?:= ?[₡$]?\d|\): [₡$]\d|\btotal: ?[₡$]?\d|÷|(?:quedan|faltan?|left|is left)\b[^\n]*[₡$]?\d|(?:es|is) [₡$]\d)/i.test(t)&&/[₡$]\d|\btotal: \d/i.test(t)||/(?:la (?:cantidad|suma) de|the amount of) [₡$]?\d/i.test(t))&&!/^(?:Va en |It goes in )/.test(t)&&!/\bLey \d|\bLaw \d|publicados|published|9-1-1|aguinaldo/i.test(t);
/** That piece is of the account, and not one more thing they tell: an amount, or a change. */
export const esDeLaCuenta=(p:string):boolean=>/[$₡] ?\d|\b(?:mil|thousand|hundred)\b|\b(?:at|to|a) \d{2,}\b(?! ?(?:cm|m|metros?|meters?|km|am|pm|de la|del)\b)|\d off\b|\d ?(?:mil|k|rojos?|tejas?)\b|(?<!\d)(?!(?:19|20)\d\d(?!\d))\d[\d.,]*\d{3}(?! ?(?:metros?|meters?|personas|people|kilos?|km)\b)(?!\d)/i.test(p)||(t=>TOCA.test(t)||CORRIGE.test(t)||/\b(?:iva|vat|tax|mejor|mas|more)\b/.test(t))(plegado(p));
/** The first piece of the messages that this answer does not explain. null = all of it has its place. */
export function sinExplicar(texto:string,antes:readonly string[],respuesta:string,l:L):string|null{
 const todo=[...antes,texto],i=inicioDeLaCuenta(todo);if(i<0)return null;
 const todas=enPiezas(todo.slice(i).map(x=>loDelCliente(x)?.queda??x),l).filter((p,_,t)=>/* «Mejor no», «as it was»: what they said just before does not count. */!t.some(z=>z.j===p.j+1&&/^(?:no |pero )?(?:mejor (?:no|como estaba|asi)$|mejor no\b|rather not|never ?mind|(?:leave|keep) it (?:as|the way) it was)/.test(z.t))),ps=/* Another client: another account. */todas.slice(Math.max(0,todas.findLastIndex((p,q)=>q>0&&OTRO.test(p.t)))),r=respuesta.replace(/^.*(?:Son los montos que usted|These are the amounts you gave).*$/gm,''),vistas=[...cifrasDe(r),...numerosDichos(r).flatMap(n=>n.valores)],vuelto=/\b(?:vuelto|change)\b/i.test(r);
 if(/1[.,]13\b/.test(r)&&/\b(?:iva|vat|tax|impuesto)\b/.test(plegado(texto)))return null;
 /** An amount, and not how many. */const enDolares=ps.some(p=>p.ns.some(n=>n.m==='$')),plata=(n:Num)=>n.m==='¢'||n.m==='$'||n.m==='#'&&(n.v>=50&&!(enDolares&&n.v<1000&&/^[a-z]{4,}s$/.test(n.tras)&&n.tras!=='colones')||enDolares&&n.v>=5&&!n.tras),todos=ps.flatMap((p,q)=>p.ns.map(n=>({n,p,q}))),cuentas=todos.filter(y=>!plata(y.n)&&y.n.m==='#').map(y=>y.n.v);
 const esta=(n:Num)=>de(n.v,vistas)&&!(n.m!=='#'&&n.m!=='%'&&soloResultado(n.v))||n.m!=='%'&&n.v<1000&&(de(n.v*1000,vistas)||n.v<100&&de(n.v*1e6,vistas))||n.m==='%'&&(n.v===50&&/mitad|half/i.test(r)||todos.some(y=>plata(y.n)&&[1,1000].some(x=>de(y.n.v*x*n.v/100,vistas))));
 /* A price that is only the result of something else is not there. */const soloResultado=(v:number)=>{const x=cifra(v,l).replace(/[.,]/g,'[.,]');return / × /.test(r)&&!new RegExp(`(?<!= ?[₡$]?|[\\d.,])${x}(?![\\d.,]*\\d)`).test(r)&&new RegExp(`= ?[₡$]?${x}(?![\\d.,]*\\d)`).test(r);};
 /* Written as what it multiplies, or as what is left of it. */
 const alguna=(...xs:number[])=>xs.some(x=>de(x,vistas));
 /* How many, and not how much. */const sueltas=cifrasDe(r.replace(/[₡$]\d[\d.,]*/g,' ')),hay=(...xs:number[])=>xs.some(x=>de(x,sueltas));
 const dentro=(n:Num,p:Pieza):boolean=>{
  if(plata(n))return cuentas.some(c=>c>1&&alguna(n.v/c,n.v*1000/c,c*n.v,c*n.v*1000));
  if(n.m!=='#')return false;
  if(n.v>1&&todos.some(y=>plata(y.n)&&alguna(Math.round(y.n.v/n.v),Math.round(y.n.v*1000/n.v))))return true;
  if(p.ns.some(y=>y!==n&&plata(y)&&alguna(y.v*n.v,y.v*n.v*1000)||y!==n&&alguna(/* «Six thousand eight hundred». */n.v+y.v,n.v*1000+y.v,n.v+y.v*1000)&&Math.max(n.v,y.v)>=1000))return true;
  if(cuentas.some(c=>c!==n.v&&hay(Math.abs(n.v-c),n.v+c,...ps.some(z=>/\b(?:gratis|free|half|medi[oa])\b/.test(z.t))?[n.v-c/2,c-n.v/2,c*n.v-c,c*n.v-n.v]:[])||c!==n.v&&c>1&&n.v>1&&hay(c*n.v)))return true;
  if(todos.some(y=>y.n.m==='#'&&y.n!==n&&!y.n.tras&&y.q>ps.indexOf(p)&&hay(n.v-y.n.v)))return true;
  /* «Two extra days, and that was 60 dollars». */if(/#\d+ (?:extra [a-z]+|[a-z]+ (?:extra|de mas))\b/.test(p.t)&&ps.some(z=>z.j===p.j&&z.ns.some(plata)&&!/\b(?:cada|each|at|per|por)\b/.test(z.t)))return true;
  if(hay(n.v+.5,n.v+1,n.v+1.5)&&ps.some(z=>z.j>p.j&&/\b(?:mas|more|otr[oa]|another)\b/.test(z.t)))return true;
  if(hay(n.v-.5)&&ps.some(z=>/\b(?:medi[oa]|half)\b/.test(z.t)))return true;
  /* One of them does not count. */if(n.v>1&&hay(n.v-1)&&(/otros|others?\b|entre|between|÷/i.test(r)&&!ps.some(z=>/\bno paga\b/.test(z.t))||ps.some(z=>/\b(?:un[oa]?|one)\b.* (?:menos|less|fewer)\b/.test(z.t)||TOCA.test(z.t)&&/\b(?:un[oa]?|one|l[oa])\b/.test(z.t))))return true;
  /* «Two gardens, one at 180 and the other at 210». */return !p.ns.some(y=>y!==n&&plata(y))&&todos.filter(y=>plata(y.n)&&y.p.j===p.j).length===n.v;
 };
 /* All of it in one figure: the total of a message to copy, or what goes to another currency. */const enTodo=(m:string)=>[true,false].some(por=>{if(!por&&ps.some(p=>/\b(?:cada|each|c\/u)\b/.test(p.t)&&p.ns.some(plata)&&p.ns.some(y=>!plata(y)&&y.m==='#'&&y.v>1)))return false;let mas=0,menos=0;for(const {n,p} of todos)if(plata(n)&&!(n.v>=300&&n.v<900&&new RegExp(`(?:cambio de|rate of) ₡${n.v}|(?:at|a) ${n.v} (?:per|por)|× ${n.v} =`).test(r))&&(m==='$')===(n.m==='$'||n.m==='#'&&enDolares)&&!p.pago){const u=unidad(/^(?: (?:colones|dolares))? (?:por|la|el|al|per|an?|the|each|cada) ([a-z]+)/.exec(p.t.slice(p.t.indexOf(`${n.m}${n.v}`)+`${n.m}${n.v}`.length))?.[1]??''),c=por?p.ns.find(y=>y!==n&&!plata(y)&&y.m==='#')?.v??todos.find(y=>u&&y.n.u===u&&!plata(y.n))?.n.v??1:1;if(MENOS.test(p.t))menos+=n.v;else mas+=n.v*c;}const baja=todos.find(y=>y.n.m==='%'&&MENOS.test(y.p.t))?.n.v??0;const cambio=m==='$'?todos.map(y=>y.n.v).filter(v=>v>=300&&v<900):[];return [1,...cambio].some(x=>de(Math.round(mas*x*100)/100,vistas)||de(Math.round((mas-menos)*x*100)/100,vistas)||x>1&&de(Math.round((mas-menos)*x*1.13),vistas))||!!baja&&ps.some(p=>{const v=p.ns.find(plata)?.v,c=p.ns.find(y=>!plata(y)&&y.m==='#')?.v??1;return !!v&&de(mas-v*c*baja/100,vistas);});}),dolares=enTodo('$'),colones=enTodo('¢');
 const usados=new Map<number,Pieza>(),ultimo=ps.at(-1)?.j??0,/* What is paid now is asked about, or it is only said. */restan=/\b(?:queda\w*|falta\w*|resta\w*|left|owes?|balance|saldo|debe\w*|adelant\w*|anticipo|deposit|up ?front|now)\b/.test(plegado(texto)),aparte=(p:Pieza)=>p.pago&&p.j<ultimo&&!restan;
 /* Several payments, or several bills, told as one. */const pagos=ps.filter(p=>p.pago||vuelto&&/billete|bill|note|^y |^and |un[oa] de/.test(p.t)).flatMap(p=>p.ns.filter(plata)).map(n=>n.v<1000&&vistas.some(v=>v>=1000)?n.v*1000:n.v),juntos=pagos.length>1&&de(pagos.reduce((a,b)=>a+b,0),vistas);
 for(const [k,{n,p,q}] of todos.entries()){
  /* «A cake for 40 people and 3 dozens at 9500»: the cake has no price. */if(!plata(n)&&n.m==='#'&&n.v>1&&!p.ns.some(plata)&&/\b(?:para|for) #/.test(p.t)&&(z=>z&&z.j===p.j&&/^(?:y|and|mas|plus) /.test(z.t)&&z.ns.some(plata)&&z.ns.some(y=>!plata(y)))(ps[q+1])&&!esta(n))return p.dice;
  if(esta(n)||dentro(n,p)||juntos&&p.pago||vuelto&&/billete|bill|note|\b(?:uno de|di|dio|dieron|doy|gave|give|paid|pag\w*|ando)\b/.test(ps.filter(z=>z.j===p.j).map(z=>z.t).join(' '))||n.v===1&&n.m==='#'||n.m==='%'&&aparte(p)||(plata(n)&&(n.m==='$'||n.m==='#'&&enDolares)||!plata(n)&&p.ns.some(y=>y.m==='$')?dolares:colones)&&!p.pago)continue;
  /* What the job is, before any price. */if(!plata(n)&&n.m==='#'&&!n.u&&!p.ns.some(plata)&&!todos.some((y,z)=>z<k&&plata(y.n))&&!/\b(?:somos|eramos|entre|of us|we are|we were)\b/.test(p.t)&&!ps.some(z=>/\b(?:cada|each|c\/u)\b/.test(z.t)||comparte(p.t,z.t)&&z!==p))continue;
  if(n.m==='%'&&ps.some((z,x)=>x>q&&(n.v===13?/\b(?:sin|no|without) .*(?:iva|vat|tax)\b/:/\b(?:sin|no|without) .*(?:discount|descuento|rebaja)\b/).test(z.t)))continue;
  if(ps.some((z,x)=>x>q&&(TOCA.test(z.t)||!z.ns.length&&NIEGA.test(z.t))&&(comparte(p.t,z.t)||!z.ns.length&&!raices(z.t).length)))continue;
  /* «Five hours each night», and one night was longer. */if(!plata(n)&&/#\d+ [a-z]+ (?:cada|each|every|por|per) (?:noche|dia|night|day|semana|week)\b/.test(p.t)&&!todos.some(y=>/^[ndsv]$/.test(y.n.u)&&y.n.u!==n.u&&(esta(y.n)||dentro(y.n,y.p))))return p.dice;
  /* A later one of the same kind took its place. */const toma=(por:(y:typeof todos[number])=>boolean)=>todos.findIndex((y,z)=>z>k&&(!usados.has(z)||/* Changed twice. */comparte(usados.get(z)!.t,p.t)&&comparte(p.t,y.p.t)||/\b(?:de cada|of each)\b/.test(y.p.t))&&(esta(y.n)||dentro(y.n,y.p))&&(y.n.m==='%')===(n.m==='%')&&(plata(n)===plata(y.n)||'#'===y.n.m&&y.n.v>=10)&&por(y)),mismo=toma(y=>comparte(p.t,y.p.t)||!!n.u&&n.u===y.n.u),otro=mismo>=0?mismo:toma(y=>!MAS.test(y.p.t)&&(CAMBIA.test(y.p.t)||ps.some(z=>z.j===y.p.j&&CORRIGE.test(z.t))));
  if(otro>=0){usados.set(otro,p);continue;}
  return p.dice;
 }
 /* The same figure of two things is there twice. */
 for(const [k,{n,p,q}] of todos.entries()){
  if(n.m==='%'||p.pago||vuelto||n.v<2||PIDE.test(p.t)||CORRIGE.test(p.t)||!/[×+]/.test(r))continue;const antes=todos.slice(0,k).filter(y=>y.n.v===n.v&&y.n.m===n.m&&y.q!==q&&!y.p.pago&&!comparte(y.p.t,p.t)&&!(n.u&&n.u===y.n.u));
  if(antes.length&&raices(p.t).length&&(v=>v>0&&v<=antes.length)(vistas.filter(v=>v===n.v||n.v<1000&&plata(n)&&v===n.v*1000).length)&&!(n.m==='#'&&!plata(n)&&!p.ns.some(plata)&&/÷/.test(r))&&!de(n.v*(p.ns.find(y=>y!==n)?.v??-1),vistas))return p.dice;
 }
 /* VAT that they asked for, or did not want. */{const x=ps.findLast(p=>/\b(?:iva|vat|tax|impuestos?)\b/.test(p.t)&&!/\b(?:inclu\w*|lleva\w*|cuanto|how much|do i|debo|hay que|solo|only|ya|antes|before)\b/.test(p.t)),mas=/(?:con el 13|with the 13)[^\n]*(?:iva|vat)|(?:iva|vat) (?:\(|del? 13)|13 ?% (?:iva|vat|de iva)|iva: 13 ?%/i.test(r);if(x&&/\b(?:sin|no|not|without)\b/.test(x.t)===mas&&!(mas&&ps.some(z=>z.j>x.j&&/\b13\b|\biva\b|\bvat\b/i.test(z.dice)))&&!(x.j<ultimo&&!mas&&ps.at(-1)!.t.includes('$')&&!/=/.test(r)))return x.dice;}
 /* «Que deje el 50»: of a hundred, or thousands? */for(const {n,p} of todos)if(p.pago&&n.m==='#'&&n.v>=10&&n.v<100&&/\b(?:el|al|un) #/.test(p.t)&&de(n.v*1000,vistas))return p.dice;
 /* The other way round: a line of money whose figure they never gave as money («delivery on January 20», a phone, a size). */for(const m of r.matchAll(/^• [^\d\n]*: [₡$]?(\d[\d.,]*)$|(?:^|\+ )[₡$](\d[\d.,]*)(?= \+| = )/gm)){const v=cifrasDe(m[1]??m[2]!)[0]!;if(!todos.some(y=>y.n.m!=='%'&&(de(y.n.v,[v])||de(y.n.v*1000,[v]))||todos.some(z=>de(y.n.v*z.n.v,[v])))){const x=ps.find(p=>cifrasDe(p.dice).some(w=>w===v||w*1000===v));if(x)return x.dice;}}
 /* A payment is taken off, and only a payment or a discount is. */
 for(const {n,p} of todos){
  if(!plata(n)||vuelto)continue;const x=cifra(n.v<1000&&n.m!=='$'&&!de(n.v,vistas)?n.v*1000:n.v,l).replace(/[.,]/g,'[.,]'),resta=new RegExp(`\\b(?:Menos|Less) [₡$]?${x}(?![\\d.,]*\\d)(?: (?:que ya se dio|already given)|: )`,'i').test(r),suma=new RegExp(`(?:^|\\+ ?|× ?|^• [^\\d\\n]*: )[₡$]?${x}(?![\\d.,]*\\d)`,'m').test(r),mas=ps.some(z=>z!==p&&z.ns.some(y=>y.v===n.v));
  if(resta&&(!p.pago&&!MENOS.test(p.t)||/\b(?:tip|propina)\b/.test(p.t))&&!mas||suma&&(p.pago||/\b(?:rebaj\w*|descuent\w*|discount|minus|less)\b/.test(p.t))&&!mas&&/\+|^• /m.test(r)&&todos.some(y=>y.q<ps.indexOf(p)&&plata(y.n)&&!y.p.pago))return p.dice;
 }
 /** How many times it is there as a price, and not as a result. */const lineas=r.replace(/^(?:sub)?total\b.*$/gim,''),veces=(v:number)=>[...lineas.matchAll(/(?:^|[+×÷:−] ?)[₡$]?(\d[\d.,]*)(?! ?[%×])/gm)].filter(x=>[v,...v<1000&&!enDolares?[v*1000]:[]].includes(cifrasDe(x[1]!)[0]!)).length;
 const deLaCosa=(z:Pieza,rs:string[])=>rs.length>0&&rs.every(w=>raices(z.t,3).includes(w));
 for(const [q,p] of ps.entries()){
  const rs=raices(p.t,3),cosa=ps.slice(0,q).findLast(z=>z.j<p.j&&z.ns.some(plata)&&!z.pago&&!MENOS.test(z.t)&&deLaCosa(z,rs)),precio=cosa?.ns.findLast(plata),n=p.ns.find(plata),c=p.ns.find(y=>!plata(y)&&y.m==='#');
  if(!cosa||!precio||p.pago||MENOS.test(p.t)||PIDE.test(p.t)||!/[×+]|^• /m.test(r))continue;
  const otros=(v:number)=>ps.filter(z=>z!==p&&z!==cosa&&!deLaCosa(z,rs)&&z.ns.some(y=>plata(y)&&y.v===v)).length;
  /* How many of it there are. */const por=[...r.matchAll(/(\d[\d.,]*) × [₡$]?(\d[\d.,]*)/g)].filter(x=>[precio.v,...enDolares?[]:[precio.v*1000]].includes(cifrasDe(x[2]!)[0]!)).map(x=>cifrasDe(x[1]!)[0]!);
  /* Another price for what already had one. */if(n&&!c&&!(n.m==='#'&&por.includes(n.v))&&!MAS.test(p.t)&&(veces(n.v)!==1+otros(n.v)||n.v!==precio.v&&veces(precio.v)>otros(precio.v))&&!ps.slice(q+1).some(z=>deLaCosa(z,rs)&&(z.ns.some(plata)||NIEGA.test(z.t))))return p.dice;
  /* Another count of it: the last one, with what was added later. */if(c&&!n){let hay_=0;for(const z of ps.filter(z=>deLaCosa(z,rs)||z===p)){const x=z.ns.find(y=>!plata(y)&&y.m==='#');if(x)hay_=/\b(?:mas|more)\b/.test(z.t)?hay_+x.v:x.v;}if(hay_>1&&(por.length?!por.includes(hay_):!hay(hay_))&&!ps.slice(q+1).some(z=>deLaCosa(z,rs)&&NIEGA.test(z.t)))return p.dice;}
  /* Taken out, and its price is still there. */if(!p.ns.length&&NIEGA.test(p.t)&&!NADA.test(p.t)&&!/^(?:y |and )?(?:no|not|sin) (?:de|en|from|in)\b/.test(p.t)&&!/rest[eé] \d|took \d+ off|gratis|free/i.test(r)&&veces(precio.v)>otros(precio.v))return p.dice;
 }
 for(const [q,p] of ps.entries()){
  const monto=p.ns.find(plata),antesDe=ps.slice(0,q),rs=raices(p.t,3);
  if(monto&&(monto.m!=='#'||monto.v>=1000)&&!vuelto&&!p.pago&&!MENOS.test(p.t)&&!MAS.test(p.t)&&esta(monto)){
   /* A change that changed nothing: what it speaks of is still there. */
   if(q&&CORRIGE.test(p.t)&&antesDe.every(z=>z.ns.every(n=>esta(n)||dentro(n,z)))&&antesDe.some(z=>z.ns.some(plata)))return p.dice;
   /* Two prices for one thing, and both are in the sum. */if(rs.length&&!p.ns.some(n=>!plata(n))&&antesDe.some(z=>z.j<p.j&&z.ns.some(n=>plata(n)&&n.v!==monto.v&&esta(n))&&rs.every(w=>raices(z.t,3).includes(w))))return p.dice;
   if(/\b(?:wants|quoted|instead|quiere (?:cobrar\w*|que|q)|pide)\b/.test(p.t)&&/\+/.test(r))return p.dice;
  }
  /* A price for each hour, night or person: how many of them? */
  for(const m of p.t.matchAll(/[¢$#][\d.]+ (?:colones |dolares )?((?:(?:por|la|el|al|per|an?|the|each|every|cada|x) |\/ ?)[a-z]+(?: (?:por|per|each|cada) [a-z]+)*)/g))for(const w of m[1]!.split(/[ /]+/)){
   const u=unidad(w);if(!u||!/×/.test(r))continue;
   if(!todos.some(y=>y.n.u===u)&&ps.some(z=>[...z.t.matchAll(new RegExp(`(?:^|[ ,])(?:${NUMERO}) ([a-z]+)`,'g'))].some(x=>!unidad(x[1]!)&&x[1]!=='colones'))&&/\b(?:per|por|each|cada|an?|la|el) [a-z]+ (?:per|por|each|cada)\b/.test(m[1]!))return p.dice;
   const otra=ps.slice(q+1).find(z=>z.j>p.j&&new RegExp(`[¢$#][\\d.]+ (?:(?:por|la|el|al|per|an?|the|each|cada)|/) ?${w}\\b`).test(z.t)),v=otra?.ns.find(plata);
   if(otra&&v&&monto&&v.v!==monto.v&&esta(v)&&esta(monto)&&!raices(otra.t).length)return otra.dice;
  }
  /* «Is it free?», «I throw in the edging for free»: nothing that had a price. */if(/^(?:is|do|does|can|could|es|se|puedo|hay|how|donde|where) /.test(p.t)&&!p.ns.length||/\b(?:gratis|free|regal\w*)\b/.test(p.t)&&rs.length&&!/\b(?:un[oa]?|one|primer\w*|first|two|dos|ultim\w*|last)\b|#/.test(p.t)&&!antesDe.some(z=>z.ns.length&&comparte(z.t,p.t)))continue;
  const niega=!p.ns.length&&!/^(?:y |and )?(?:no|not|sin) (?:de|en|from|in)\b/.test(p.t)&&NIEGA.test(p.t)&&antesDe.some(z=>z.ns.some(plata)&&comparte(z.t,p.t));
  /* Something about a line, said later, that no rule here knows: it may change it. */if(!p.ns.length&&!TOCA.test(p.t)&&!niega&&!p.pago&&!PIDE.test(p.t)&&!p.dice.includes('?')&&!/^(?:y |and )?(?:no|not|sin) (?:de|en|from|in)\b/.test(p.t)&&!/\b(?:sol[oa]|only) (?:sobre|on|a|de)\b|already took out|ya (?:rest[eé]|quit[eé])/i.test(r)&&(z=>z&&z.ns.every(n=>esta(n)))(antesDe.findLast(z=>z.j<p.j&&z.ns.some(plata)&&comparte(z.t,p.t))))return p.dice;
  if(!TOCA.test(p.t)&&!niega||NADA.test(p.t)||aparte(p)||/* Nothing had a price yet. */!todos.some(y=>y.p.j<=p.j&&plata(y.n))||p.ns.some(n=>n.m==='%'||plata(n))&&MENOS.test(p.t)||/\b(?:iva|vat|tax|impuesto)\b/.test(p.t)&&NIEGA.test(p.t)&&!/(?:con|with)[^\n]*(?:iva|vat)|(?:iva|vat) \(/i.test(r)||PIDE.test(p.t)&&!NIEGA.test(p.t))continue;
  if(p.ns.some(n=>n.m==='%'&&esta(n)))continue;const pruebas=EVIDENCIA.filter(([a])=>a.test(p.t));if(pruebas.length){if(pruebas.every(([a,b])=>b.test(r)||(a.test('tip')||a.test('quarter'))&&ps.some(z=>z.j===p.j&&z.ns.some(n=>plata(n)&&esta(n)))||a.test('half')&&todos.some(y=>plata(y.n)&&(de(y.n.v/2,vistas)||de(y.n.v*500,vistas)))||a.test('free')&&cuentas.some(c=>c>1&&hay(c-1)||cuentas.some(d=>c!==d&&hay(c*d-c,c*d-d)))||a.test('half')&&cuentas.some(c=>hay(c-.5)||cuentas.some(d=>c!==d&&hay(c-d/2)))||a.test('twice')&&cuentas.some(c=>de(c*2,vistas)))||todos.some(y=>y.q>q&&y.n.m==='%'&&esta(y.n)))continue;return p.dice;}
  /* «Cada noche», next to a count of hours: how many nights? */if(/\b(?:cada|each|every|per|por) (?:noche|dia|night|day|persona|person)\b/.test(p.t)){const u=unidad(/\b(?:cada|each|every|per|por) (noche|dia|night|day|persona|person)\b/.exec(p.t)![1]!);if(todos.some(y=>y.n.u===u)||p.ns.some(plata)||!p.ns.length)continue;return p.dice;}
  if(p.ns.length&&!NIEGA.test(p.t))continue;
  /* Taken out: its number is not there. */const suyas=antesDe.filter(z=>z.ns.length&&comparte(z.t,p.t));/* «El balanceo no lo hice»: it never had a price. */if(!suyas.length&&rs.length&&/\bno (?:se )?l[aeo]s? |\bl[oa]s? (?:puso|pone|trajo|compro|compra)\b|^(?:y |and )?(?:quitar|removing) /.test(p.t))continue;if((suyas.length?suyas:antesDe).some(z=>z.ns.some(n=>!esta(n)))||/rest[eé] \d|took \d+ off|no va\b|is out|gratis|free/i.test(r))continue;
  return p.dice;
 }
 return null;
}
