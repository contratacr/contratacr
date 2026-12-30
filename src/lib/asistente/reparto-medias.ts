import {enCifras} from '@/lib/asistente/documento-y-montos';
import {cuantosPonen} from '@/lib/asistente/papel-final';
import {leer} from '@/lib/asistente/reparto-desigual';

/**
 * SOME PAY HALF, AND SOMEBODY ALREADY PUT IN A PART (28-Dec-2026, round 95). «6 people, 540, two kids go half price, one adult already paid 100»: the model
 * lost one adult and gave 146.67 each, and asked again it gave another figure. With the total, how many they are and how many pay half there is only one
 * sum, so it is done here: what was already paid comes off, and what is left is divided among the others. Anything not said for sure = null. Pure.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/\s+/g,' ').trim();
const N:Record<string,number>={un:1,una:1,uno:1,one:1,a:1,dos:2,two:2,tres:3,three:3,cuatro:4,four:4,cinco:5,five:5,seis:6,six:6,siete:7,seven:7,ocho:8,eight:8,nueve:9,nine:9,diez:10,ten:10},C='(\\d{1,2}|un|una|uno|one|a|dos|two|tres|three|cuatro|four|cinco|five|seis|six|siete|seven|ocho|eight|nueve|nine|diez|ten)',num=(w:string)=>N[w]??Number(w);
const MENOR='(?:nin[oa]s?|chiquit[oa]s?|menores|kids?|children|child)',MITAD='(?:la mitad|half|a mitad de (?:precio|tarifa)|(?:a )?medio precio|half[- ]price)';
/** «Two kids», «4 adultos»: people, and never an amount. */
const GENTE=new RegExp(`(?<![\\d.,\\p{L}])${C} (?=${MENOR.replace('nin','ni[nñ]')}\\b|adult|grandes\\b|person|people|friends|amig)`,'giu');
/** «2 son niños», «two of them are kids»: two kids. */
const NOMBRA=/(?<![\d.,])(\d{1,2}|un[oa]?|one|dos|two|tres|three|cuatro|four) (?:(?:de (?:ell[oa]s|los \w+)|of (?:them|us)) )?(?:son|es|are|is) (ni[nñ][oa]s?|chiquit[oa]s?|menores|kids?|child(?:ren)?)(?!\p{L})/giu;
const PAGAN_MITAD=new RegExp(`\\b(?:pagan?|ponen?|van?|son|entran?|cuestan?|pays?|puts? in|goe?s?|get in|cost|are|at|a|for) (?:solo |only |just |for |como )?${MITAD}(?! (?:de (?:lo|los|las|el|la|precio de)|del|of|the))|\\b${MITAD.replace('la mitad|half|','')}`);
const NO_ES=/\b(?:cotiz\w*|quote|client\w*|customer\w*|curriculum|resume|carta|letter|descuento|discount|propina|tip|iva|tax\w*|adelant\w*|up ?front|noche|noches|nights?|dias|days|cada (?:nin|adult)\w*|por persona|per person|each ticket|la entrada (?:es|vale|cuesta))\b/;
const PAGO=new RegExp(`\\b${C}(?: (?:de (?:los|las|ell[oa]s)|of (?:us|them|the)))?(?: (adult\\w*|grandes?|${MENOR}|person\\w*|amig[oa]|friend))? (?:already |ya )(?:paid|put(?: in)?|gave|pago|puso|dio|adelanto|deposito)\\b`);
const PIDE=/\b(?:cuant\w+|how much|total|whats?|toca|falta|left|cada (?:un[oa]|quien|cual)|each|repart\w*|split)\b/;
export function repartoConMedias(todos:readonly string[],l:L):string|null{
 const xs=todos.slice(-8).map(x=>x.replace(NOMBRA,'$1 $2')),ts=xs.map(llano),ultimo=ts.at(-1)??'',junto=ts.join(' . ');if(!PAGAN_MITAD.test(junto)||NO_ES.test(junto)||ultimo.split(' ').length>30)return null;
 const n=cuantosPonen(xs);if(!n)return null;
 // How many pay half: the number that goes with it, or all the children when they were counted.
 const iMitad=ts.findIndex(t=>PAGAN_MITAD.test(t));if(ts.filter(t=>PAGAN_MITAD.test(t)).length>1)return null;
 const frase=ts[iMitad]!,antes=frase.slice(0,PAGAN_MITAD.exec(frase)!.index).split(/[,.;]|\b(?:and|y) (?=\d|the |los |las )/).filter(x=>x.trim()).at(-1)??frase.slice(0,PAGAN_MITAD.exec(frase)!.index),menores=new RegExp(`\\b${C} ${MENOR}\\b`).exec(junto),de=new RegExp(`(?:^|\\b(?:the|los|las|only|solo) )${C}\\b(?! (?:mil|dollars|colones))`).exec(antes.trim())?.[1];
 const k=de?num(de):new RegExp(`\\b${MENOR}\\b`).test(antes)&&menores?num(menores[1]!):0,ninos=new RegExp(`\\b${MENOR}\\b`).test(antes);if(!k||k>=n)return null;
 // The amounts: the total, and at most what somebody already put in.
 const ms=xs.map((x,i)=>leer(x.replace(GENTE,' '),i)),pago=ts.map((t,i)=>({m:PAGO.exec(t),i})).filter(p=>p.m);if(pago.length>1||ms.some(m=>m.raro))return null;
 const pagado=pago[0]?ms[pago[0].i]!.ms:[],resto=ms.flatMap((m,i)=>i===pago[0]?.i?[]:m.ms);if(resto.length!==1||pago[0]&&(pagado.length!==1||num(pago[0].m![1]!)!==1))return null;
 const T=resto[0]!.v,X=pagado[0]?.v??0;if(X>=T)return null;
 const ultimoDato=Math.max(iMitad,pago[0]?.i??0,ms.findIndex(m=>m.ms.length>0));if(ultimoDato!==xs.length-1&&!PIDE.test(ultimo))return null;
 const quien=pago[0]?.m![2]??'',eraMenor=new RegExp(`^${MENOR}$`).test(quien);if(eraMenor&&!ninos)return null;
 if(pago[0]&&!eraMenor&&!/^(?:adult|grande)/.test(quien)&&ninos)return null;
 const enteros=n-k-(pago[0]&&!eraMenor?1:0),medios=k-(eraMenor?1:0),partes=enteros+medios*0.5,falta=T-X;if(enteros<0||partes<=0)return null;
 const crudo=xs.join(' '),usd=/\$|\b(?:d[oó]lar\w*|dollars?|bucks|usd)\b/i.test(crudo),crc=/₡|\bcolon(?:es)?\b/i.test(crudo);if(usd&&crc)return null;
 const es=l==='es',M=(v:number)=>usd||crc||es&&T>=1000?enCifras(usd?Math.round(v*100)/100:Math.round(v),usd,l):(Math.round(v*100)/100).toLocaleString(es?'es-ES':'en-US',{maximumFractionDigits:2,useGrouping:true}),una=falta/partes,p=es?String(partes).replace('.',','):String(partes);
 const A=es?ninos?enteros===1?'adulto':'adultos':enteros===1?'persona completa':'personas completas':ninos?enteros===1?'adult':'adults':enteros===1?'full share':'full shares',B=es?ninos?medios===1?'niño':'niños':'a la mitad':ninos?medios===1?'child':'kids':medios===1?'half share':'half shares';
 const cuentas=es?`${enteros} ${A} y ${medios} ${B} son ${p} partes: ${M(falta)} ÷ ${p} = ${M(una)}.`:`${enteros} ${A} and ${medios} ${B} make ${p} shares: ${M(falta)} ÷ ${p} = ${M(una)}.`;
 const cada=es?`${enteros?ninos?`Cada adulto pone ${M(una)}`:`Quien paga completo pone ${M(una)}`:''}${enteros&&medios?' y ':''}${medios?ninos?`cada niño ${M(una/2)}`:`quien paga la mitad, ${M(una/2)}`:''}.`:`${enteros?ninos?`Each adult pays ${M(una)}`:`Each full payer puts in ${M(una)}`:''}${enteros&&medios?' and ':''}${medios?ninos?`each kid ${M(una/2)}`:`each half payer ${M(una/2)}`:''}.`;
 if(!X)return `${cuentas}\n${cada.replace(/^\p{Ll}/u,c=>c.toUpperCase())}`;
 return `${es?`Faltan ${M(falta)}: ${M(T)} − ${M(X)} que ya puso una persona. Entre los demás, `:`There is ${M(falta)} left: ${M(T)} − ${M(X)} that one person already paid. Among the others, `}${cuentas}\n${cada.replace(/^\p{Ll}/u,c=>c.toUpperCase())}`;
}
