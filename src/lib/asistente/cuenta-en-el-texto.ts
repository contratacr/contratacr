import {enCifras} from '@/lib/asistente/documento-y-montos';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';

/**
 * THREE SUMS THAT ARE WHOLE IN THE TEXT (27-Dec-2026, round 77): the change of a purchase, a tip split between people, and a bill where somebody already put
 * something. In round 75 the reading of the model gave the total and not the change, left the tip out, and split what one of them had already paid. Here no
 * model is asked: every number has to have its place (a line, a bill, the percent, how many they are, what one put), and with one left over there is no
 * answer and the other readers go on. The operation is shown. Pure.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'');
/** Each number of the message as «#3800», whatever way it was written. */
export const conNumeros=(x:string):string=>{let r='',i=0;for(const n of numerosDichos(x)){r+=`${x.slice(i,n.index)} #${n.valores[0]} `;i=n.end;}return llano(r+x.slice(i)).replace(/[₡$]/g,' ').replace(/\b(?:colon(?:es)?|dolar(?:es)?|dollars?|bucks|usd|crc)\b/g,' ').replace(/\bcada +#1\b/g,'cada uno').replace(/\beach +#1\b/g,'each').replace(/(?<!\b(?:si|if) +)#1 +(?=(?:(?:de (?:ellos|ellas|nosotros)|of (?:us|them)) )?(?:(?:ya|solo|already|only) )*(?:puso|pago|dio|aporto|paid|put|gave|chipped)\b)/g,'uno ').replace(/\buno (?:de (?:ellos|ellas|nosotros)|of (?:us|them)) /g,'uno ').replace(/(#\d+) s\b/g,'$1').replace(/ +/g,' ').replace(/ ([,.;:!?%])/g,'$1').trim();};
const AJENO=/\b(?:busc\w*|ocup\w*|necesit\w*|recomiend\w*|need|looking for|donde|where|iva|vat|tax(?:es)?|impuestos?|descuento|discount|off|rebaj\w*|incluid[oa]|included|adelant\w*|abon\w*|prima|deposit\w*|cuotas?|payments|cotiz\w*|quote|proforma|factura|invoice|por hora|an hour|la hora|metros?|cada noche|noches?|nights?|km)\b/;
const PIDE=/\b(?:cuant[oa]s?|cual|vuelto|total|how much|whats|what is|what do|change|cada un[oa]|each|per person|por persona|everyone else|los demas|the rest|divid\w*|split|repart\w*)\b/;
const PAGO=/\b(?:(?:pag(?:o|ue|amos|aron|an|a)|voy a pagar|(?:i |we |ill )?(?:paid|pay)|paying) (?:con|with)|(?:le |les )?(?:di|doy|dimos)|(?:i |we )?(?:gave|handed)(?: (?:him|her|them))?)\b/;
const CORRIGE=/(?:\b(?:ah no|ay no|no,|perdon|digo|mejor dicho|sorry|i mean|actually|no wait|oh no)\b|\bno,)/g;
const PROPINA=/\b(?:propina|tip|gratuity)\b/;
const PERSONAS=/\b(?:somos|eramos|fuimos|seremos|we are|we were|were|there are)(?: (?:como|solo|only))? #(\d+)(?: (?:personas|amigos|people|friends|of us))?|#(\d+) (?:of us|personas|people|amigos|friends|guests|invitados)\b|\b(?:entre|between|among)(?: (?:los|las|the|nosotros|us))? #(\d+)(?: (?:personas|amigos|people|friends|of us))?|\b(?:split|divided|dividid[oa]) (?:it )?(?:by|into?|en) #(\d+)(?: ways)?|\bsplit #(\d+) ways/g;
const PUSO=/\b((?:(?:mi|my) )?[a-z]+) (?:(?:ya|solo|solamente|nada mas|already|only|just|had|has) )*(?:puso|pone|aporto|aporta|dio|pago|put in|put|puts in|chipped in|threw in|gave|gives|paid|pays)(?: (?:in|ya|solo|only|just))? #(\d+(?:\.\d+)?)/;
/** «Dos ya pusieron 9 mil cada uno», «two of us already paid 20 each». */
const PUSIERON=/#(\d+) (?:(?:de (?:ellos|ellas|nosotros)|of (?:us|them)|personas|people|amigos|friends) )?(?:(?:ya|solo|already|only|have|had) )*(?:pusieron|pagaron|dieron|aportaron|put in|put|paid|gave|chipped in) #(\d+(?:\.\d+)?) (?:cada un[oa]|each|c\/u)\b/;
/** «The birthday girl doesn't pay», «dos no pagan»: how many of them put nothing. null = it was said and it is not known how many. Round 93: 6 were still 6. */
const NO_PAGA=/(?:#(\d+) (?:[a-z]+ ){0,3}?|\b((?:los|las|the|my|mis) [a-z]+s(?: [a-z]+)?) |)(?:\bno (?:van? a |tienen? que )?(?:pagan?|pagar|ponen?|poner)\b(?! (?:mas|menos|nada mas))|\b(?:doesnt|does not|dont|do not|isnt|is not|arent|wont|will not|not) (?:have to |going to )?(?:pay(?:ing)?|chip(?:ping)? in|put(?:ting)? in)\b|\b(?:is|are|va|van) (?:gratis|free)\b)/;
function noPagan(textos:readonly string[]):number|null{
 const xs=[...new Set(textos)].filter(x=>NO_PAGA.test(x));if(!xs.length)return 0;if(xs.length>1)return null;const m=NO_PAGA.exec(xs[0]!)!;
 return m[1]?+m[1]:/* «The kids don't pay»: how many are they? */m[2]&&!/\b(?:doesnt|does not|isnt|is not)\b/.test(m[0])||/\b(?:ponen|pagan|van|dont|arent|are)\b/.test(m[0])?null:1;
}
/** What is handed over, bill by bill; null = something of it was not understood. */
function entregado(trozo:string,miles:boolean):[number,number][]|null{
 // «Uno de 20 mil y uno de 10 mil... ah no, dos de 20»: what comes after the correction.
 const cortes=[...trozo.matchAll(CORRIGE)].map(m=>m.index!+m[0].length).filter(i=>trozo.slice(i).includes('#')),x=cortes.length?trozo.slice(cortes.at(-1)):trozo,out:[number,number][]=[];
 let r=x.replace(/#(\d+) (?:billetes? de |bills? of |de |of )?#(\d+)s?(?: bills?)?/g,(_,n:string,v:string)=>{out.push([+n,+v]);return ' ';});
 r=r.replace(/^(?:\W|\b(?:un|a|el|the|con|with|billete de|bill of)\b)*#(\d+(?:\.\d+)?)/,(_,v:string)=>{out.push([1,+v]);return ' ';});
 r=r.replace(/\b(?:y|and|mas|plus) (?:(?:un|a|another|otro)(?: billete)? )?(?:de |of )?#(\d+)/g,(_,v:string)=>{out.push([1,+v]);return ' ';});
 if(!out.length||r.includes('#')||out.some(([n])=>n<1||n>20))return null;
 // «Dos de 20», after amounts in thousands: these are bills of 20 thousand.
 const listos=out.map(([n,v]):[number,number]=>[n,miles&&v<1000?v*1000:v]);
 return miles&&out.some(([,v])=>v<1000&&![1,2,5,10,20].includes(v))?null:listos;
}
/** «4 pollos a 3800 y un saco en 14500»: what is multiplied and what goes once. */
function lineas(texto:string,dolares:boolean):{ls:[number,number][];resto:string}{
 const ls:[number,number][]=[];
 let r=texto.replace(/#(\d+) ((?!de #|of #)[a-z]+(?: [a-z]+){0,3}?) (?:a|at|de a|cada un[oa] (?:a|en)) #(\d+(?:\.\d+)?)(?: (?:cada un[oa]|each|c\/u))?/g,(todo,n:string,cosa:string,p:string)=>{if(+n>200||!dolares&&+p<100||/\b(?:mas|plus|y|and|por|for|en)\b/.test(cosa))return todo;ls.push([+n,+p]);return ' ';});
 // «Un saco de arroz en 14500»: the «un» is not a figure.
 r=r.replace(/(?<!\b(?:de|of) )#1 (?=[a-z])/g,' ');return {ls,resto:r};
}
export function cuentaEnElTexto(dichos:readonly string[],l:L):string|null{
 const es=l==='es',ultimo=llano(dichos.at(-1)??'');if(!/\d|[a-z]/.test(ultimo)||ultimo.length>220)return null;
 // The messages with numbers, back from the last one, with at most one in between without them.
 const suyos:string[]=[];let vacios=0;for(const x of [...dichos].reverse()){if(numerosDichos(x).length){suyos.unshift(x);vacios=0;}else if(++vacios>1)break;if(suyos.length===6)break;}
 if(!suyos.length||!numerosDichos(dichos.at(-1)!).length&&!PIDE.test(ultimo))return null;
 const crudo=llano(suyos.join(' . ')),dolares=/\$|\b(?:dolar\w*|dollars?|bucks|usd)\b/.test(crudo),colones=/₡|\bcolon(?:es)?\b/.test(crudo);
 if(dolares&&colones||AJENO.test(crudo.replace(/\b(?:need|necesit\w*|ocup\w*) (?:to )?(?=(?:split|share|divid\w*|repart\w*)\b)/g,' '))||AJENO.test(ultimo))return null;
 const M=(n:number)=>dolares||colones||es&&n>=100?enCifras(Math.round(n*100)/100,dolares,l):(Math.round(n*100)/100).toLocaleString(es?'de-DE':'en-US',{maximumFractionDigits:2}),veces=(xs:readonly [number,number][])=>xs.map(([n,v])=>n===1?M(v):`${n} × ${M(v)}`).join(' + '),suma=(xs:readonly [number,number][])=>xs.reduce((a,[n,v])=>a+n*v,0);
 const textos=suyos.map(conNumeros),monto=(v:number)=>dolares||!es&&!colones?v>=1:v>=100;
 // THE CHANGE.
 const ip=textos.findIndex(x=>PAGO.test(x)&&x.slice(x.search(PAGO)).includes('#'));
 const cual=ip<0?null:PAGO.exec(textos[ip]!)!,seguro=!!cual&&(/(?:con|with)$/.test(cual[0])||/\b(?:billetes?|bills?|vuelto|change)\b/.test(crudo));
 if(cual&&seguro&&!PROPINA.test(crudo)&&!new RegExp(PERSONAS.source).test(textos.join(' . '))){
  const m=textos[ip]!,desde=cual.index+cual[0].length,hasta=m.slice(desde).search(/[,.;?]? ?\b(?:cuanto|cual|how much|whats|what is)\b/),pago=m.slice(desde,hasta<0?undefined:desde+hasta),compra=[...textos.slice(0,ip),m.slice(0,cual.index),hasta<0?'':m.slice(desde+hasta),...textos.slice(ip+1)].join(' . ');
  const {ls,resto}=lineas(compra,dolares),sueltos=[...resto.matchAll(/#(\d+(?:\.\d+)?)/g)].map(x=>+x[1]!);
  if(sueltos.some(v=>!monto(v))||/#\d+ (?:cada|each)\b/.test(resto)||new RegExp(CORRIGE.source).test(compra))return null;
  const todo:[number,number][]=[...ls,...sueltos.map((v):[number,number]=>[1,v])],T=suma(todo),b=entregado(pago,!dolares&&T>=1000);if(!todo.length||!b)return null;
  const D=suma(b),largo=todo.length>1||todo[0]![0]>1,compro=largo?`${veces(todo)} = ${M(T)}.`:es?`Compra: ${M(T)}.`:`Purchase: ${M(T)}.`,dio=b.length>1||b[0]![0]>1?es?`\nPaga con ${veces(b)} = ${M(D)}.`:`\nPaid with ${veces(b)} = ${M(D)}.`:'';
  return `${compro}${dio}\n${D<T?es?`Con ${M(D)} no alcanza: faltan ${M(T-D)}.`:`${M(D)} is not enough: ${M(T-D)} is missing.`:`${es?'Vuelto':'Change'}: ${M(D)} − ${M(T)} = ${M(D-T)}.`}`;
 }
 // HOW MANY THEY ARE, said once.
 let t=textos.join(' . ');if(new RegExp(CORRIGE.source).test(t))return null;
 const elResto=/\b(?:resto|the rest|remaining|los demas|the others)\b[^.#]{0,25}#\d|#\d+ of us (?:will |can )?(?:split|share|divide)|\b(?:entre|between) (?:los |the )?(?:otros|other) #/.test(t);t=t.replace(/\b(entre|between) (?:los |the )?(?:otros|other) #/g,'$1 #');
 const varios=PUSIERON.exec(t);if(varios)t=t.replace(varios[0],' ');
 const ps=[...t.matchAll(PERSONAS)].map(m=>+(m[1]??m[2]??m[3]??m[4]??m[5])!);t=t.replace(PERSONAS,' ');if(new Set(ps).size>1||ps.some(n=>n<2||n>60||!Number.isInteger(n)))return null;const fuera=noPagan(dichos.slice(-8).map(conNumeros));if(fuera===null||fuera&&(!ps[0]||ps[0]-fuera<2))return null;const N=(ps[0]??0)-fuera;
 // THE TIP.
 if(PROPINA.test(t)){
  const p=/#(\d+(?:\.\d+)?)(?:%| ?por ?ciento| percent)|#(\d+) (?=de propina)|\b(?:propina|tip) (?:de|del|of)(?: el)? #(\d+)%/.exec(t);if(!p)return null;const pct=+(p[1]??p[2]??p[3])!;t=t.replace(p[0],' ');
  const {ls,resto}=lineas(t,dolares),vs=[...resto.matchAll(/#(\d+(?:\.\d+)?)/g)].map(x=>+x[1]!);if(pct<1||pct>40||PUSO.test(resto)||vs.some(v=>!monto(v))||ls.length+vs.length!==1)return null;
  const todo:[number,number][]=ls.length?ls:[[1,vs[0]!]],T=suma(todo),P=T*pct/100;
  return [`${ls.length?`${veces(todo)} = ${M(T)}.\n`:''}${es?`Propina de ${pct} %`:`${pct}% tip`}: ${M(P)}.`,`Total: ${M(T)} + ${M(P)} = ${M(T+P)}.`,...(N?[es?`Entre ${N}: ${M(T+P)} ÷ ${N} = ${M((T+P)/N)} cada persona.`:`Between ${N}: ${M(T+P)} ÷ ${N} = ${M((T+P)/N)} each.`]:[])].join('\n');
 }
 if(varios){
  const k=+varios[1]!,v=+varios[2]!,{ls,resto}=lineas(t,dolares),vs=[...resto.matchAll(/#(\d+(?:\.\d+)?)/g)].map(y=>+y[1]!);if(!N||k<1||k>=N||PUSO.test(resto)||ls.length+vs.length!==1||vs.some(y=>!monto(y))||/\b(?:falta\w*|debe\w*|debo|owes?)\b/.test(`${crudo} ${ultimo}`))return null;
  const T=ls.length?suma(ls):vs[0]!,A=k*v,R=N-k;if(A>=T||T>=1000&&v<100&&!dolares)return null;
  return `${ls.length?`${veces(ls)} = ${M(T)}.`:`Total: ${M(T)}.`}\n${es?'Menos lo que ya pusieron':'Less what they already put in'}: ${k} × ${M(v)} = ${M(A)}. ${M(T)} − ${M(A)} = ${M(T-A)}.\n${R===1?es?`La otra persona pone ${M(T-A)}.`:`The other person puts ${M(T-A)}.`:`${es?`Entre los otros ${R}`:`Between the other ${R}`}: ${M(T-A)} ÷ ${R} = ${M((T-A)/R)} ${es?'cada persona':'each'}.`}`;
 }
 // WHAT ONE OF THEM PUT.
 const x=PUSO.exec(t);if(!x||!N||/^(?:yo|i|we|ya|me|nos|le|les|que|cliente|client|customer|they|cuanto)$/.test(x[1]!)||/* «Cuánto le falta a él»: that is another figure (cuenta-de-una-parte.ts). *//\b(?:falta\w*|debe\w*|debo|owes?|cada un[oa] (?:puso|pago|dio))\b/.test(`${crudo} ${ultimo}`)||/\b(?:cliente|client|customer)\b/.test(crudo))return null;
 const A=+x[2]!,{ls,resto}=lineas(t.replace(x[0],' '),dolares),vs=[...resto.matchAll(/#(\d+(?:\.\d+)?)/g)].map(y=>+y[1]!);if(PUSO.test(resto)||ls.length+vs.length!==1||vs.some(v=>!monto(v)))return null;
 const T=ls.length?suma(ls):vs[0]!,quedan=elResto?N:N-1;if(A>=T||T>=1000&&A<100&&!dolares||quedan<1)return null;
 return `${ls.length?`${veces(ls)} = ${M(T)}.`:`Total: ${M(T)}.`}\n${es?`Menos ${M(A)} que ya puso una persona`:`Less ${M(A)} that one person put in`}: ${M(T)} − ${M(A)} = ${M(T-A)}.\n${quedan===1?es?`La otra persona pone ${M(T-A)}.`:`The other person puts ${M(T-A)}.`:`${es?`Entre ${elResto?quedan:`los otros ${quedan}`}`:`Between ${elResto?quedan:`the other ${quedan}`}`}: ${M(T-A)} ÷ ${quedan} = ${M((T-A)/quedan)} ${es?'cada persona':'each'}.`}`;
}
