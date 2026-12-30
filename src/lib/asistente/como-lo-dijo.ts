import {unaVezConTodo} from '@/lib/asistente/una-vez';
import {sinComillas as llano} from '@/lib/asistente/plegar';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';

/**
 * AMOUNTS AS PEOPLE SAY THEM, WRITTEN SO THAT THEY CAN BE ADDED UP (27-Dec-2026, round 93). Three totals of new conversations were wrong because one message
 * says something about another one: «me dio 100», after 280 mil; «3 horas y media»; «2 más al mismo precio»; «a 1300, y más de 100 a 1200». Each one is
 * written over the line it speaks of, before anybody reads the sum, so that the model, the rules and the text have the same numbers. Only when there is
 * one way to read it; if not, the message stays as it is. What goes free and nobody can price is asked about: a total that leaves it out is false. Pure.
 */
type L='es'|'en';
const LETRA:Record<string,number>={un:1,una:1,one:1,dos:2,two:2,tres:3,three:3,cuatro:4,four:4,cinco:5,five:5,seis:6,six:6,siete:7,seven:7,ocho:8,eight:8,nueve:9,nine:9,diez:10,ten:10};
const CUANTOS='(\\d{1,3}|una?|one|dos|two|tres|three|cuatro|four|cinco|five|seis|six|siete|seven|ocho|eight|nueve|nine|diez|ten)',n=(x:string)=>LETRA[x.toLowerCase()]??Number(x);
const DOLAR=/\$|\b(?:dolar\w*|dollars?|usd|bucks)\b/;
/** «3 horas y media», «two hours and a half»: the half goes with its number. */
const Y_MEDIA=new RegExp(`(?<![\\d.,\\p{L}])${CUANTOS} (horas?|d[ií]as?|metros?|semanas?|mes(?:es)?|hours?|days?|meters?|weeks?|months?) (?:y medi[oa]|and a half)(?!\\p{L})`,'giu');
/** «Me dio 100», next to 280 mil: a hundred thousand. Only after a verb of paying, with nothing behind it that says what else it is. */
const PAGO=/((?<!\p{L})(?:(?:me|le|nos|les|ya|he|she|they|i|we) )*(?:di[oó]|dieron|pag\p{L}+|abon\p{L}+|adelant\p{L}+|deposit\p{L}+|gave|paid) (?:(?:me|como|de|un|unos|about|like) )*)(\d{2,3})(?= ?(?:$|[.,](?!\d)|[;!?]|(?:y|and|de|por|por adelantado|para|ya|ayer|hoy|today|yesterday|up ?front|pero|but|m[aá]s|more)(?!\p{L})))(?! de (?:los|las|esos))/giu;
const MILLONES=/((?<!\p{L})(?:(?:(?:me|le|nos|les|ya|después|luego) )*(?:di[oó]|dieron|pag\p{L}+|abon\p{L}+|adelant\p{L}+|deposit\p{L}+) |(?:luego|después) ))(\d{1,2})(?= ?(?:$|[.,](?!\d)|[;!?]|(?:y|m[aá]s|de adelanto|ayer|hoy)(?!\p{L})))/giu;
function conMiles(xs:readonly string[]):string[]{
 const t=llano(xs.join(' . '));if(DOLAR.test(t))return [...xs];
 const mayor=Math.max(0,...xs.flatMap(x=>numerosDichos(x)).map(y=>y.valores[0]!).filter(v=>v<1e9));if(mayor<20000)return [...xs];const enMillones=mayor>=2e6&&/\bmillon(?:es)?\b/.test(t);
 return xs.map(x=>x.replace(PAGO,(todo,a:string,v:string)=>Number(v)>=20&&Number(v)*1000<mayor?`${a}${v} mil`:todo)/* «Me dieron 5», of 12 millones. */.replace(MILLONES,(todo,a:string,v:string)=>enMillones&&Number(v)*1e6<mayor?`${a}${v} ${v==='1'?'millón':'millones'}`:todo));
}
/** «a 1300 cada uno, y si son más de 100 a 1200»: the price of how many they are. */
const DESDE=/\b(?:mas de|arriba de|a partir de|desde|over|more than|above|from) (\d{1,4})\b|\b(\d{1,4}) (?:o mas|or more)\b/,ESTRICTO=/^(?:mas de|arriba de|over|more than|above)/;
/** Not the «uno» of «cada uno». */
const deCifras=(x:string)=>numerosDichos(x).filter(y=>/\d/.test(x.slice(y.index,y.end)));
function porCantidad(xs:readonly string[]):string[]{
 return xs.map((x,i)=>{
  const t=llano(x),m=DESDE.exec(t);if(!m)return x;const tope=Number(m[1]??m[2]),ns=deCifras(x).map(y=>y.valores[0]!),ps=ns.filter(v=>v!==tope);if(ns.length!==3||ps.length!==2||!/\b(?:cada un[oa]|each|c\/u|a|at)\b/.test(t))return x;
  /* The condition goes with the price that is next to it. */const donde=m.index,pos=deCifras(t).filter(y=>y.valores[0]!==tope).map(y=>({v:y.valores[0]!,i:y.index})),segundo=pos[1]!;if(!segundo||segundo.i<donde&&!/\b(?:si|if|when|cuando|para|for|por)\b/.test(t.slice(segundo.i,donde)))return x;
  const cuantos=[...new Set(xs.filter((_,j)=>j!==i).flatMap(y=>[...llano(y).matchAll(/(?<![\d.,₡$])(\d{1,4}) (?!mil\b|k\b|colones|dolares|dollars|de cada|%|por ?ciento)[a-z]{3,}/g)].map(z=>Number(z[1]))))];if(cuantos.length!==1)return x;
  const llega=ESTRICTO.test(m[0])?cuantos[0]!>tope:cuantos[0]!>=tope;return `a ${(llega?segundo:pos[0]!).v} ${/\b(?:each|at)\b/.test(t)?'each':'cada uno'}${DOLAR.test(t)?/\bdolar/.test(t)?' dólares':' dollars':''}`;
 });
}
/** «2 más al mismo precio», after «3 abanicos en 54 mil»: five at 18 000 each. */
const IGUAL=/\b(?:(?:al?|por el|con el) mismo precio|(?:the |at the )?same (?:price|rate)|al mismo valor)\b/,MAS=new RegExp(`\\b${CUANTOS} (?:(?!y |and )[a-z]+ )?(?:mas|more|others?|otr[oa]s)\\b|\\b(?:otr[oa]s|another) ${CUANTOS}\\b`);
function alMismoPrecio(xs:readonly string[]):string[]{
 const out=[...xs];
 xs.forEach((x,i)=>{
  const t=llano(x),m=IGUAL.test(t)?MAS.exec(t):null;if(!m)return;const mas=n(m[1]??m[2]!);
  const lineas=out.flatMap((y,j)=>{if(j>=i||!y)return [];const r=/(?<![\d.,₡$])(\d{1,3}|dos|tres|cuatro|cinco|seis|two|three|four|five|six) (\p{L}{3,}(?: \p{L}+){0,3}?) (?:en|por|for|a|at) /iu.exec(y),ns=numerosDichos(y);return r&&ns.length===2&&ns[1]!.valores[0]!>n(r[1]!)?[{j,c:n(r[1]!),cosa:r[2]!,p:ns[1]!.valores[0]!,cada:/\b(?:cada un[oa]|each|c\/u|apiece)\b|\b(?:a|at) [₡$]?\d/.test(llano(y)),y}]:[];});
  if(lineas.length!==1||!(mas>0))return;const {j,c,cosa,p,cada,y}=lineas[0]!,uno=cada?p:p/c;if(!cada&&!Number.isInteger(DOLAR.test(llano(y))?uno*100:uno))return;
  const en=/\b(?:each|for|at|more|the|same)\b/.test(`${t} ${llano(y)}`);out[j]=`${y.slice(0,y.search(new RegExp(`(?<![\\d.,])(?:\\d{1,3}|${Object.keys(LETRA).join('|')}) `,'iu')))}${c+mas} ${cosa} ${en?'at':'a'} ${DOLAR.test(llano(y))?'$':''}${uno} ${en?'each':'cada uno'}`;out[i]='';
 });
 return out;
}
/** «20,5 dólares la hora» was added up as 20 and then 5 (round 105). Not a list: «3,5 y 7 horas». */
const DECIMAL=/(?<![\d.,])(\d{1,4}),(\d{1,2})(?= ?(?:d[oó]lar|usd|dollar|colones|mil(?!\p{L})|horas?|hours?|metros?|m2|kilos?|kg|%|la hora|el metro))/giu;
export const comoLoDijo=unaVezConTodo((dichos:readonly string[]):string[]=>{
 const a=dichos.map((x,i)=>x.replace(DECIMAL,'$1.$2').replace(Y_MEDIA,(todo,c:string,u:string)=>/* «Al final son 2 días y medio», after 3 days: a change (cantidad-que-cambia.ts). */dichos.slice(0,i).some(y=>new RegExp(`\\b${CUANTOS} ${llano(u).slice(0,3)}`,'i').test(llano(y)))?todo:`${n(c)}.5 ${/s$/i.test(u)?u:`${u}${/mes$/i.test(u)?'es':'s'}`}`)),b=conMiles(alMismoPrecio(porCantidad(a)));
 /* The last one was written over another: what is left to say is that they want the total. */if(!b.at(-1)?.trim()&&dichos.at(-1)?.trim())b[b.length-1]='total';return b;
},40);
/** «The first class is free»: one of the things that are being counted. «Free delivery» takes nothing away. */
const LIBRE=/\b(?:primer[oa]?|first|second|segund[oa]|tercer[oa]?|third|ultim[oa]|last|una?|one|dos|two|\d{1,2}) (?:de (?:las|los|ellas|ellos|esas|esos) |of (?:the|them|those) )?(?:(?!and |y |cotizaci|quote|estimate|visita de|consulta)[a-z]+ ){0,2}?(?:(?:is|are|es|son|va|van|sale|salen|seria|on|for|goes) )*(?:(?:de|por|como) )?(?:gratis|free|regalad[oa]s?|for free)\b/;
export function loQueVaGratis(dichos:readonly string[],l:L):string|null{
 const i=dichos.findLastIndex(x=>LIBRE.test(llano(x)));if(i<0||dichos.slice(i+1).some(x=>numerosDichos(x).length))return null;
 /* Its price is in the same message: the readers of the sum take it from there. */if(numerosDichos(dichos[i]!).some(y=>y.monto||y.valores[0]!>=20))return null;
 if(dichos.slice(0,i).flatMap(x=>numerosDichos(x)).length<2)return null;
 return l==='es'?'cuánto se resta por lo que va gratis: cuántas horas o unidades son, o qué monto':'how much comes off for what is free: how many hours or units it is, or what amount';
}
