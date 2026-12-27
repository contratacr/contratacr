import {enCifras} from '@/lib/asistente/documento-y-montos';
import type {NumeroDicho} from '@/lib/asistente/cuenta-leida';

/**
 * WHAT IS LEFT, AND WHO PUTS WHAT (27-Dec-2026, round 74). The reading had one shape only: lines that are added up. «Sold 14 lunches, spent 21 thousand» came
 * out as a total of both, and «two of the five come for the last night» as equal parts. Two shapes more: money that comes in and money that goes out, and a
 * split where somebody puts a fixed amount or stays fewer nights. As in cuenta-leida.ts, the model only says what each number is, every number has to be of
 * the person and have its place, and the operation is made here, in sight. What does not fit is asked, and never worked out. Pure.
 */
type L='es'|'en';
type Linea={veces:number[];precio:number};
const llano=(x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/\s+/g,' ').trim();
const ENTRA=/\b(?:vend(?!edor)\w*|sold|sell\w*|sales|gan[aeo]\w*|earn\w*|made|make money|saqu?e|sacamos|ingres\w*|entraron|cobr[oe]|cobramos|i charge|me (?:pag|dieron)\w*|hice|profit|took in)\b/;
const SALE=/\b(?:gast\w*|spen[dt]\w*|cost\w*|compr\w*|bought|buy\w*|pague|pagamos|i paid|inverti\w*|invest\w*|se me (?:fue|fueron)|se fueron|le (?:meti|puse)|materiales?|materials?|supplies|gasolina|ingredientes?|ingredients|expenses?)\b/;
const QUEDA=/\b(?:gan[aeo]\w*|earn\w*|profit\w*|made?|make money|(?:me|nos) qued\w*|libres?|ganancia\w*|utilidad\w*|perd\w*|los[et]\w*|come out ahead|left (?:over|for me)|clear(?:ed)?)\b/;
/** Money that came in and money that went out, in what they told: the two are never added up. */
export const entraYSale=(dichos:readonly string[]):boolean=>{const xs=dichos.map(llano),t=xs.join(' . ');return ENTRA.test(t)&&SALE.test(t)&&(QUEDA.test(xs.at(-1)??'')||xs.some(x=>/\b(?:vend(?!edor)\w*|sold|sell\w*|sales|saque|sacamos)\b/.test(x)));};
/** Asked, when the reading has no place for something. */
export const FALTA_DE_GANANCIA:Record<L,string>={es:'cuánto entró en total y cuánto gastó en total',en:'how much came in, in all, and how much you spent, in all'};
const lista=(x:unknown):Record<string,unknown>[]=>(Array.isArray(x)?x:x?[x]:[]).filter((y):y is Record<string,unknown>=>!!y&&typeof y==='object');
const num=(x:unknown)=>typeof x==='number'&&Number.isFinite(x)&&x>0&&x<=1e9?x:null;
const PAGO_CON=/\b(?:pague|pago|pagamos|pagaron|pago el|di|dio|doy|dieron|paid|pay|gave) (?:(?:him|her|them|le|les) )?(?:con|with|un billete|dos billetes|a \w+ bill)\b/;
const OTRO_PUSO=/\b(?:(?:mi|my|el|la|un[oa]?|one|otr[oa]|don|dona) (?:\w+ ){1,3}|^|\. )(?:ya |solo |already |only |just )*(?:puso|dio|aporto|pago|paid|put in|chipped in|gave|threw in)\b|\b\w+ (?:already|only|just) (?:put in|paid|gave|chipped in|threw in)\b/,YO_PUSE=/\b(?:yo (?:ya )?(?:puse|di|pague)|ya puse|ya di|i (?:already |only |just )?(?:put|paid|gave|chipped))\b/;
const CUENTA='(\\d{1,2}|dos|two|tres|three|cuatro|four|cinco|five|seis|six)';
const CUANTOS:Record<string,number>={un:1,uno:1,una:1,one:1,dos:2,two:2,tres:3,three:3,cuatro:4,four:4,cinco:5,five:5,seis:6,six:6};
/** Only one of the two sides was told, or nobody puts anything different: a sum like any other. */
/** «Cuánto le cobro al cliente», with what they spent and their work: the two go in. */
const LE_COBRO=/\b(?:cuanto (?:le |les )?(?:cobro|cobrar\w*|debo cobrar)|(?:how much|what) (?:do|should|can) i charge)\b/;
export function comoSuma(crudo:unknown,dichos:readonly string[]=[]):unknown{
 let o=crudo as Record<string,unknown>|null;if(!o||typeof o!=='object'||o.falta)return crudo;
 /* «90 a day, 3 days, 6 of us»: the days told in another place of the reading. */if(o.clase==='reparto'){
  const uno=lista(o.renglones),g=lista(o.grupos),v=Array.isArray(uno[0]?.veces)?uno[0].veces.map(num):[];
  if(uno.length===1&&!num(uno[0]!.precio)&&v.length>1&&v.every(Boolean)){const p=Math.max(...v as number[]);o={...o,renglones:[{precio:p,veces:v.filter((_,i)=>i!==v.indexOf(p))}]};}
  else if(!uno.length&&num(o.precio)&&(o.veces||g.length&&[o.pagado].flat().some(num)&&new Set(g.map(x=>x.noches)).size===1))o={...o,veces:undefined,grupos:undefined,precio:undefined,renglones:[{precio:o.precio,veces:o.veces??[g[0]!.noches]}]};
 }
 const todo=llano(dichos.join(' . ')),pagado=[o.pagado].flat().map(num).filter((x):x is number=>!!x),lineas=lista(o.renglones);
 /* «Pagué con 40 mil»: handed over, and what they want is the change. */if(o.clase==='suma'&&pagado.length===1&&!o.entrega&&PAGO_CON.test(todo)&&lineas.length)return {...o,pagado:undefined,entrega:[[1,pagado[0]]],pide:'vuelto'};
 /* «Mi suegra solo puso 6 mil», «Dave already put in 60»: somebody else's part, and the rest goes between the others. */
 if((o.clase==='reparto'||o.clase==='suma'&&!!num(o.personas))&&pagado.length===1&&!lista(o.fijos).length&&!lista(o.grupos).length&&OTRO_PUSO.test(todo)&&!YO_PUSE.test(todo))o={...o,clase:'reparto',pagado:undefined,fijos:[{cuantas:1,monto:pagado[0]}]};
 if(o.clase==='reparto'&&pagado.length&&o.pagado&&!lista(o.fijos).length&&!lista(o.grupos).length)return {...o,clase:'suma',renglones:lineas.length?o.renglones:[{precio:o.precio}],pide:'cada_uno'};
 /* The one who put something was taken off the count, and they said how many they are. */if(o.clase==='reparto'&&lista(o.fijos).length===1){const p=num(o.personas),son=new RegExp(`\\b${CUENTA}\\b(?= of us| people| personas)|\\b(?:somos|eramos|fuimos|entre|we are|were|between) ${CUENTA}\\b`).exec(todo),v=son?CUANTOS[(son[1]??son[2])!]??Number(son[1]??son[2]):0;if(p&&v===p+1)o={...o,personas:v};}
 crudo=o;
 if(o.clase==='ganancia'){const a=lista(o.entra),b=lista(o.sale);if(a.length&&b.length&&LE_COBRO.test(llano(dichos.at(-1)??'')))return {clase:'suma',renglones:[...b,...a],sin_usar:o.sin_usar,pide:'total'};if(a.length&&b.length||!a.length&&!b.length)return crudo;return {clase:'suma',renglones:a.length?a:b,sin_usar:o.sin_usar,pide:'total'};}
 if(o.clase==='reparto'&&!lista(o.fijos).length&&!lista(o.grupos).length&&(lista(o.renglones).length||num(o.precio)))return {clase:'suma',renglones:lista(o.renglones).length?o.renglones:[{precio:o.precio}],sin_usar:o.sin_usar,personas:o.personas,pide:'cada_uno'};
 /* Everybody stays the same nights. */const g=lista(o.grupos),noches=new Set(g.map(x=>x.noches));if(o.clase==='reparto'&&g.length&&noches.size===1&&!lista(o.fijos).length&&num(o.precio))return {clase:'suma',renglones:[{precio:o.precio,veces:[...noches]}],sin_usar:o.sin_usar,personas:o.personas??g.reduce((a,x)=>a+(num(x.cuantas)??0),0),pide:'cada_uno'};
 return crudo;
}
/** How many are the ones who stay less, by their own words: «dos llegan hasta la última noche», «my brother is only staying 2 nights». null = not said. */
function losQueVienenMenos(todo:string):number|null{
 const n='(\\d{1,2}|un[oa]?|one|dos|two|tres|three|cuatro|four|cinco|five|seis|six)',menos='(?:solo|solamente|nada mas|only|just|llegan? (?:hasta|el|la|los)|viene[n]?|se va[n]?|come[s]?|arriv\\w*|leav\\w*|join\\w*|not staying|se queda[n]? (?:solo |solamente )?(?:la|el|una|un|1|\\d)|(?:is |are )?staying (?:for )?(?:the first|one|1))';
 const m=new RegExp(`\\b${n} (?!noches?|nights?|dias?|days?|mil\\b)(?:(?!\\d)[^\\s.]+ ){0,4}?${menos}\\b`).exec(todo);if(m)return CUANTOS[m[1]!]??Number(m[1]);
 return /\b(?:mi|my) (?!famil)\w+ (?:\w+ ){0,3}(?:solo|only|just|llega|viene|se va|comes?|leaves?|se queda (?:la|una|un))\b/.test(todo)?1:null;
}
/** The text, what has to be asked, or null: it is neither of the two. */
export function gananciaOReparto(crudo:unknown,dichos:readonly string[],ns:readonly NumeroDicho[],l:L):{texto:string}|{falta:string}|null{
 const o=crudo as Record<string,unknown>|null,es=l==='es';if(!o||o.clase!=='ganancia'&&o.clase!=='reparto')return null;
 const ganancia=o.clase==='ganancia',todo=llano(dichos.join(' . ')),grande=ns.some(n=>n.v>=1000),usd=/\$|\b(?:dolar\w*|dollars?|usd|bucks)\b/.test(todo),crc=/₡|\bcolon(?:es)?\b/.test(todo),aMedias:number[]=[],usados:number[]=[];
 const falta=(x:string)=>({falta:x}),duda=falta(typeof o.falta==='string'&&o.falta.trim()?o.falta.replace(/["“”«».?!¿¡]+/g,'').replace(/\s+/g,' ').trim().slice(0,120):ganancia?FALTA_DE_GANANCIA[l]:es?'cuántas personas son, cuánto es en total y qué pone o cuántas noches se queda quien no paga igual':'how many people you are, how much it is in all, and what the one who does not pay the same puts or how many nights they stay');
 if(usd&&crc)return falta(es?'el tipo de cambio que quiere usar, porque hay dólares y colones':'the exchange rate you want to use, because there are dollars and colones');
 let mal=typeof o.falta==='string'&&!!o.falta.trim();
 /* «La compré en 60», next to thousands: sixty thousand, and it is said so. */const usa=(x:unknown,monto=false):number=>{const n=num(x);if(!n){mal=true;return 0;}if(ns.some(y=>y.v===n)){usados.push(n);if(monto&&grande&&!usd&&n<1000)mal=true;return n;}if(monto&&grande&&n>=1000&&ns.some(y=>y.v===n/1000)){usados.push(n/1000);aMedias.push(n/1000);return n;}mal=true;return 0;};
 const linea=(x:Record<string,unknown>):Linea=>({precio:usa(x.precio,true),veces:(Array.isArray(x.veces)?x.veces:x.veces===undefined||x.veces===null?[]:[x.veces]).filter(v=>v!==1).map(v=>usa(v))});
 const monto=(x:Linea)=>x.veces.reduce((a,b)=>a*b,x.precio),n=(v:number)=>{const y=String(Math.round(v*100)/100);return es?y.replace('.',','):y;},m=(v:number)=>usd||crc||grande?enCifras(usd?Math.round(v*100)/100:Math.round(v),usd,l):n(v);
 const enOp=(xs:Linea[])=>{const t=xs.reduce((a,x)=>a+monto(x),0),op=xs.map(x=>[...x.veces.map(n),m(x.precio)].join(' × ')).join(' + ');return xs.length>1||xs[0]!.veces.length?`${op} = ${m(t)}`:m(t);};
 /* Every amount told has its place. */const sinUsar=(Array.isArray(o.sin_usar)?o.sin_usar:[]).map(num),sobra=()=>ns.some(x=>x.fuerte&&!usados.includes(x.v)&&!usados.includes(x.v/1000)&&!sinUsar.includes(x.v)),notas=()=>[...(aMedias.length?[es?`Tomé ${[...new Set(aMedias)].map(x=>`${n(x)} como ${n(x)} mil`).join(' y ')}. Si no es así, dígamelo.`:`I took ${[...new Set(aMedias)].map(x=>`${n(x)} as ${n(x)} thousand`).join(' and ')}. If that is not right, tell me.`]:[]),...(!usd&&!crc&&!grande?[es?'¿Son colones o dólares?':'Is that in dollars or colones?']:[])];
 if(ganancia){
  const entra=lista(o.entra).map(linea),sale=lista(o.sale).map(linea);
  /* «Vendo el bolso en 20 mil y gasto 8 mil en tela», «hice 3»: whether the 8 are for one or for all of them. */if(mal||!entra.length||!sale.length||entra.length+sale.length>12||sobra())return duda;
  const a=entra.reduce((t,x)=>t+monto(x),0),b=sale.reduce((t,x)=>t+monto(x),0),d=a-b;
  return {texto:[es?`Entró: ${enOp(entra)}.`:`Came in: ${enOp(entra)}.`,es?`Gastó: ${enOp(sale)}.`:`Spent: ${enOp(sale)}.`,`${m(a)} − ${m(b)} = ${d<0?'−':''}${m(Math.abs(d))}.`,d>0?es?`Le quedan ${m(d)}, con lo que me contó.`:`You are left with ${m(d)}, from what you told me.`:d<0?es?`Gastó ${m(-d)} más de lo que entró.`:`You spent ${m(-d)} more than what came in.`:es?'Quedó igual: ni ganó ni perdió.':'You broke even.',...notas()].join('\n')};
 }
 /* Who they are: said, or one that is named («my brother»), or the rest of the ones that were said. */const personas=usa(o.personas);if(mal||personas<2||personas>60||!Number.isInteger(personas))return duda;
 const cuantas=(x:unknown,otras:number):number=>{const v=num(x);if(!v||!Number.isInteger(v)){mal=true;return 0;}if(v!==1&&v!==personas-otras&&!ns.some(y=>y.v===v))mal=true;else usados.push(v);return v;};
 const grupos=lista(o.grupos);
 if(grupos.length){
  const precio=usa(o.precio,true),xs=grupos.map(g=>({p:num(g.cuantas)??0,t:num(g.noches)??0})),max=Math.max(...xs.map(x=>x.t));usados.push(max,...xs.flatMap(x=>[x.p,x.t]));
  if(mal||xs.some(x=>!Number.isInteger(x.p)||!Number.isInteger(x.t)||x.p<1||x.t<1)||xs.reduce((a,x)=>a+x.p,0)!==personas||!ns.some(y=>y.v===max)||xs.some(x=>x.t!==max&&x.t!==1&&!ns.some(y=>y.v===x.t))||xs.some(x=>x.p!==1&&!ns.some(y=>y.v===x.p)&&!xs.some(y=>y!==x&&personas-y.p===x.p))||sobra())return duda;
  const ts=[...new Set(xs.map(x=>x.t))].sort((a,b)=>a-b);if(ts.length!==2)return falta(es?'qué noches se queda cada quien':'which nights each person stays');
  /* Read once the right way and once the other way round, with the same words (round 74): their words decide. */if(losQueVienenMenos(todo)!==xs.filter(x=>x.t===ts[0]).reduce((a,x)=>a+x.p,0))return falta(es?'cuántas personas se quedan menos noches, y cuántas noches son':'how many people stay fewer nights, and how many nights that is');
  const [corta,larga]=ts as [number,number],quedan=xs.filter(x=>x.t===larga).reduce((a,x)=>a+x.p,0),vienen=personas-quedan,todos=precio/personas,solos=precio/quedan,A=corta*todos,B=A+(larga-corta)*solos,noches=(k:number)=>es?`${k} ${k===1?'noche':'noches'}`:`${k} ${k===1?'night':'nights'}`;
  return {texto:[es?`Repartiendo cada noche solo entre quienes están: ${n(larga)} × ${m(precio)} = ${m(larga*precio)} en total.`:`Splitting each night only between those who are there: ${n(larga)} × ${m(precio)} = ${m(larga*precio)} in all.`,
   es?`${noches(corta)} entre ${personas}: ${m(todos)} por persona cada noche.`:`${noches(corta)} between ${personas}: ${m(todos)} per person a night.`,es?`${noches(larga-corta)} entre ${quedan}: ${m(solos)} por persona cada noche.`:`${noches(larga-corta)} between ${quedan}: ${m(solos)} per person a night.`,
   es?`${quedan===1?'Quien se queda':`Los ${quedan} que se quedan`} ${noches(larga)} ${quedan===1?'pone':'ponen'} ${m(B)}${quedan===1?'':' cada uno'}.`:`${quedan===1?'The one who stays':`The ${quedan} who stay`} ${noches(larga)} ${quedan===1?'pays':'pay'} ${m(B)}${quedan===1?'':' each'}.`,
   es?`${vienen===1?'Quien se queda':`Los ${vienen} que se quedan`} ${noches(corta)} ${vienen===1?'pone':'ponen'} ${m(A)}${vienen===1?'':' cada uno'}.`:`${vienen===1?'The one who stays':`The ${vienen} who stay`} ${noches(corta)} ${vienen===1?'pays':'pay'} ${m(A)}${vienen===1?'':' each'}.`,...notas()].join('\n')};
 }
 const total=(lista(o.renglones).length||!num(o.precio)?lista(o.renglones):[{precio:o.precio}]).map(linea),fijos=lista(o.fijos).map(x=>({p:cuantas(x.cuantas??1,0),monto:usa(x.monto,true)}));
 if(mal||!total.length||!fijos.length||sobra())return duda;
 const T=total.reduce((a,x)=>a+monto(x),0),F=fijos.reduce((a,x)=>a+x.p*x.monto,0),resto=personas-fijos.reduce((a,x)=>a+x.p,0);if(resto<1||F>=T)return duda;
 const op=enOp(total);
 return {texto:[`Total: ${op}.`,es?`Menos ${fijos.map(x=>x.p>1?`${x.p} × ${m(x.monto)}`:m(x.monto)).join(' y ')} que ya ${F&&fijos.length===1&&fijos[0]!.p===1?'pone una persona':'ponen otros'}: ${m(T)} − ${m(F)} = ${m(T-F)}.`:`Less ${fijos.map(x=>x.p>1?`${x.p} × ${m(x.monto)}`:m(x.monto)).join(' and ')} that ${fijos.length===1&&fijos[0]!.p===1?'one person pays':'others pay'}: ${m(T)} − ${m(F)} = ${m(T-F)}.`,resto===1?es?`La otra persona pone ${m(T-F)}.`:`The other person pays ${m(T-F)}.`:es?`Entre ${resto===personas-1?`las otras ${resto} personas`:`las ${resto} que quedan`}: ${m(T-F)} ÷ ${resto} = ${m((T-F)/resto)} cada una.`:`Between the other ${resto}: ${m(T-F)} ÷ ${resto} = ${m((T-F)/resto)} each.`,...notas()].join('\n')};
}
