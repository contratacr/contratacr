import {conCambiosPuestos} from '@/lib/asistente/dato-corregido';
import {conNumeros} from '@/lib/asistente/cuenta-en-el-texto';
import {enCifras} from '@/lib/asistente/documento-y-montos';

/**
 * SHORT SUMS THAT CAME OUT WRONG WITH NO MODEL (28-Dec-2026, round 104): the VAT already inside a price, what is paid first, so many payments, what is won by
 * selling, a job shared after its expenses, the hours of each day, how many of each thing said after its price, and the area of «4 por 5 y medio». The other readers gave the total
 * without the last thing they said, or added the expenses to what came in. As in cuenta-en-el-texto.ts: every number needs its place, or there is no answer. Pure.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'');
const D='#(\\d+(?:\\.\\d+)?)',IVA=/\b(?:iva|vat|(?:sales )?tax|impuesto)\b/;
const DIA='(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo|(?:mon|tues|wednes|thurs|fri|satur|sun)day)';
const raiz=(w:string)=>w.replace(/(?:es|s)$/,'').slice(0,7);
/** «5 y medio», «3 and a half»: with its half. Not «un millón y medio» nor an hour. */
const conMedios=(x:string)=>x.replace(/(?<!\b(?:las?|at) )(?<![\d.,])\b(\d{1,3})((?: (?:metros?|meters?|horas?|hours?))?) (?:y medi[oa]|and a half)\b(?! mill)/giu,'$1.5$2');
export function cuentaCorta(dichos0:readonly string[],l:L):string|null{
 const es=l==='es',todos=conCambiosPuestos(dichos0).filter(x=>x.trim()),dichos=todos.slice(-6),ultimo=llano(dichos0.at(-1)??'');if(!dichos.length||ultimo.length>220||todos.slice(0,-6).some(x=>/#(?!1\b)/.test(conNumeros(x))))return null;
 const crudo=llano(dichos.join(' . ')),usd=/\$|\b(?:dolar\w*|dollars?|bucks|usd)\b/.test(crudo),crc=/₡|\bcolon(?:es)?\b/.test(crudo);if(usd&&crc)return null;
 const M=(n:number)=>{const x=Math.round(n*100)/100;return usd||crc||es&&x>=100?enCifras(x,usd,l):x.toLocaleString(es?'de-DE':'en-US',{maximumFractionDigits:2});},N=(n:number)=>n.toLocaleString(es?'de-DE':'en-US',{maximumFractionDigits:2}),monto=(v:number)=>usd||!es&&!crc?v>=12:v>=500;
 let t=dichos.map(x=>conNumeros(conMedios(x).replace(/(\d) ?(?:por ?ciento|percent)\b/gi,'$1%'))).join(' . ').replace(/#1 (?=[a-z])/g,'un ').replace(/\bun (?=#\d)/g,'');
 const saca=(re:RegExp):RegExpExecArray|null=>{const m=re.exec(t);if(m)t=t.replace(m[0],' ~ ');return m;},resto=()=>(t.match(/#\d+(?:\.\d+)?/g)??[]).map(x=>+x.slice(1)).filter(v=>v!==1),uno=()=>{const r=resto();return r.length===1&&monto(r[0]!)?r[0]!:null;};
 // THE AREA.
 if(/\b(?:metros cuadrados|m2|square met\w*|area)\b/.test(crudo)){
  const ps:[number,number][]=[];for(;;){const m=saca(new RegExp(`${D}(?: ?(?:metros?|meters?|m))? ?(?:por|x|by) ?${D}(?: ?(?:metros?|meters?|m)\\b)?`));if(!m)break;ps.push([+m[1]!,+m[2]!]);}
  if(!ps.length||resto().length||ps.length===1&&ps[0]!.every(Number.isInteger)||ps.flat().some(v=>v>200)||/\b(?:menos|less|minus|cada|each|precio|cobr\w*|price)\b/.test(crudo))return null;
  const T=ps.reduce((a,[x,y])=>a+x*y,0),u=es?'metros cuadrados':'square meters';return ps.length===1?`${N(ps[0]![0])} × ${N(ps[0]![1])} = ${N(T)} ${u}.`:`${ps.map(([x,y])=>`${N(x)} × ${N(y)} = ${N(x*y)}`).join('\n')}\n${ps.map(([x,y])=>N(x*y)).join(' + ')} = ${N(T)} ${u}.`;
 }
 // «And if that amount already has it?»: the VAT inside a price.
 if(IVA.test(crudo)&&/\b(?:incluid[oa]s?|(?:ya|le) (?:lo )?(?:trae|lleva|tiene)|lo trae|included|includes|already (?:has|in))\b/.test(ultimo)&&/\b(?:cuanto|cual|que parte|how much|what|y si|and if|sin)\b/.test(`${ultimo} ${crudo}`)){
  saca(/#13 ?(?:%|por ?ciento|percent)/);const v=uno();if(v===null)return null;const s=v/1.13;
  return es?`Si ${M(v)} ya trae el 13 % de IVA:\nSin IVA: ${M(v)} ÷ 1,13 = ${M(s)}.\nIVA: ${M(v)} − ${M(s)} = ${M(v-s)}.`:`If ${M(v)} already has the 13% VAT in it:\nWithout VAT: ${M(v)} ÷ 1.13 = ${M(s)}.\nVAT: ${M(v)} − ${M(s)} = ${M(v-s)}.`;
 }
 const conIva=IVA.test(crudo)&&!/\b(?:sin|no|without|incluid[oa]|included)\b/.test(crudo);if(IVA.test(crudo)&&!conIva)return null;
 const cierra=(op:string,T:number)=>`${op} = ${M(T)}.${conIva?`\n${es?'Con el 13 % de IVA':'With the 13% VAT'} (${M(T*.13)}): ${M(T*1.13)}.`:''}`;
 if(/\b(?:descuento|discount|rebaj\w*|propina|tip|interes(?:es)?|interest)\b/.test(crudo))return null;
 // HOW MANY OF EACH, after what each one costs.
 {const precio=new Map<string,number>(),orden:string[]=[];let x=t;const partes=x.split(' . '),fin=partes.findLastIndex(y=>/\b(?:son|fueran|serian|for|of|are)\b/.test(y)&&/#\d/.test(y)&&!/#\d{3}/.test(y));
  if(fin>0&&partes.slice(fin+1).every(y=>!/#(?!13\b)\d/.test(y))){x=partes.slice(0,fin).join(' . ');for(const m of x.matchAll(new RegExp(`${D} (?:por|for|to) (?:(?!(?:un|una|el|la|cada|a|the|each)\\b)[a-z]+ (?=[a-z]))?(?:(?:un|una|el|la|cada|a|the|each) )?([a-z]{4,})`,'g')))if(monto(+m[1]!)&&!precio.has(raiz(m[2]!))){precio.set(raiz(m[2]!),+m[1]!);orden.push(m[2]!);}
   const cuantos=[...partes[fin]!.matchAll(/(?:#(\d{1,2})|\b(?:un|una|one|a|el|la|the)) ([a-z]{4,})/g)].map(m=>({n:+(m[1]??1),r:raiz(m[2]!)})),nums=(partes[fin]!.match(/#\d+/g)??[]).length;
   if(precio.size>=2&&(x.match(/#(?!1\b)\d+/g)??[]).length===precio.size&&cuantos.length===precio.size&&nums<=cuantos.length&&cuantos.every(c=>precio.has(c.r))&&cuantos.some(c=>c.n>1)){const T=cuantos.reduce((a,c)=>a+c.n*precio.get(c.r)!,0);return cierra(cuantos.map(c=>c.n===1?M(precio.get(c.r)!):`${c.n} × ${M(precio.get(c.r)!)}`).join(' + '),T);}}}
 // THE HOURS OF EACH DAY.
 if(/\b(?:por hora|la hora|an hour|per hour|hourly|cada hora)\b/.test(crudo)&&(crudo.match(new RegExp(`\\b${DIA}\\b`,'g'))??[]).length>=2){
  const hs:number[]=[];for(;;){const m=saca(new RegExp(`\\b${DIA}s?(?: (?!#)[a-z]+){0,3} ${D}(?: ?(?:horas?|hours?|hrs?|h)\\b)?|${D} ?(?:horas?|hours?|hrs?|h) (?:(?:el|on|the) )?${DIA}\\b`));if(!m)break;hs.push(+(m[1]??m[2])!);}
  const v=uno();if(v===null||hs.length<2||hs.some(h=>h>16))return null;const H=hs.reduce((a,b)=>a+b,0);return cierra(`(${hs.map(N).join(' + ')}) × ${M(v)} = ${N(H)} × ${M(v)}`,H*v);
 }
 if(conIva)return null;
 // WHAT IS WON: bought for so much, sold for so much, less what was spent.
 {const c=/\b(?:compr(?:e|o|amos)|me costo|costo|bought|cost me|paid)\b/.exec(t),v=/\b(?:vend(?:o|i|emos|imos|erlo|erla)|sold|sell(?:ing)?)\b/.exec(t);
  if(c&&v&&/\b(?:gan[oaeé]\w*|queda|utilidad|profit|make|earn|made)\b/.test(crudo)&&!/\b(?:cada|each|c\/u|somos|entre|docena|dozen)\b/.test(crudo)){
   const A=saca(new RegExp(`\\b(?:compr(?:e|o|amos)|me costo|costo|bought|cost me|paid)\\b[^#~]{0,50}${D}`)),B=saca(new RegExp(`\\b(?:vend\\w*|sold|sell\\w*)\\b[^#~]{0,40}${D}`));if(!A||!B)return null;
   const gastos=[...t.matchAll(new RegExp(`\\b(?:pag\\w*|gast\\w*|menos|envio|pay|paid|spent|shipping|less|plus|mas)\\b[^#~]{0,25}${D}`,'g'))].map(m=>+m[1]!);if(gastos.length!==resto().length)return null;
   const xs=[+A[1]!,...gastos],T=+B[1]!-xs.reduce((a,b)=>a+b,0);if(!xs.every(monto)||!monto(+B[1]!))return null;
   return `${M(+B[1]!)} − ${xs.map(M).join(' − ')} = ${T<0?'−':''}${M(Math.abs(T))}. ${T<0?es?'Con eso pierde.':'That is a loss.':es?'Eso es lo que le gana.':'That is what you make.'}`;
  }}
 // A JOB SHARED, after what was spent.
 if(/\b(?:(?:me|nos) pag\w+|cobr(?:e|amos)|gan(?:e|amos)|(?:got|were|was) paid|paid (?:me|us)|we (?:made|got|earned))\b/.test(crudo)&&/\b(?:gast\w+|spent)\b/.test(crudo)&&!/\b(?:mitad|medio tiempo|doble|half|twice|double|puso|horas?|hours?|dias?|days?|ayudante|helper)\b/.test(crudo)){
  const G=saca(new RegExp(`\\b(?:gast\\w+|spent)\\b[^#~]{0,20}${D}`)),P=saca(new RegExp(`\\b(?:somos|eramos|entre(?: los)?|(?:there (?:are|were)|we are|we were|between|split)(?: the)?) ${D}|${D} of us\\b`)),v=uno();
  if(!G||!P||v===null)return null;const n=+(P[1]??P[2])!,g=+G[1]!;if(n<2||n>30||g>=v||!monto(g))return null;
  return `${M(v)} − ${M(g)} = ${M(v-g)}.\n${es?`Entre ${n}`:`Between ${n}`}: ${M(v-g)} ÷ ${n} = ${M((v-g)/n)} ${es?'cada uno. Si alguien puso los gastos, se le devuelven aparte.':'each. Whoever paid the expenses gets them back apart.'}`;
 }
 if(/\b(?:cada un[oa]|each|metros?|somos|entre|gast\w*)\b/.test(crudo))return null;
 // SO MANY PAYMENTS.
 {const m=saca(new RegExp(`\\b(?:en|in|a) ${D} (?:pagos|cuotas|tractos|partes|payments|installments|parts)\\b`));if(m){const n=+m[1]!,v=uno();return v===null||n<2||n>60||/\b(?:mitad|half|adelant\w*|por ?ciento|percent|up ?front|deposit)\b|%/.test(crudo)?null:`${M(v)} ÷ ${n} = ${M(v/n)} ${es?'cada pago.':'each payment.'}`;}}
 // WHAT IS PAID FIRST. The last way they said it is the one.
 if(/\b(?:adelant\w*|ahora|al (?:inicio|empezar|terminar|final)|de entrada|up ?front|now|deposit|when (?:done|finished))\b/.test(crudo)&&!/\b(?:me|le|ya) (?:dio|di|pag\w*|abon\w*|adelant[oe])\b|\b(?:gave|already paid|(?:me|nos) (?:dieron|cobran?|cotiz\w*)|quoted? (?:me|us)|(?:charges|wants|asks)|eso (?:era|es) el|mucho|normal|risky|too much|fair)\b/.test(crudo)&&/\b(?:vale|cuesta|son|cobro|total|precio|trabajo (?:de|es|en)|job (?:is|of)|costs?|its|i charge|price)\b[^#~]{0,25}#\d/.test(t)){
  let pct=0;for(const m of t.matchAll(/#(\d+(?:\.\d+)?) ?(?:%|por ?ciento|percent)|\b(?:la mitad|half)\b/g))pct=m[1]?+m[1]:50;if(!(pct>0&&pct<100))return null;
  t=t.replace(/#\d+(?:\.\d+)? ?(?:%|por ?ciento|percent)/g,' ');const v=uno();if(v===null)return null;
  return `${es?`Al empezar (${N(pct)} %)`:`First (${N(pct)}%)`}: ${M(v*pct/100)}.\n${es?'Después':'Then'}: ${M(v)} − ${M(v*pct/100)} = ${M(v-v*pct/100)}.`;
 }
 return null;
}
