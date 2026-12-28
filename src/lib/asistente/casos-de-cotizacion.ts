import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {enCifras} from '@/lib/asistente/documento-y-montos';
import {CADA,TODO,cadaOTodo,loDelCliente} from '@/lib/asistente/renglon-dudoso';
import {leCobraron} from '@/lib/asistente/de-quien-la-cotizacion';
import {conDobleCambio} from '@/lib/asistente/cambia-de-idea';
import {conCantidades,DUDA_DE_CANTIDAD} from '@/lib/asistente/cantidad-que-cambia';
import {cuentaCorrida} from '@/lib/asistente/cuenta-corrida';
import {cuentaDeLaCharla} from '@/lib/asistente/cuenta-de-la-charla';
/**
 * WHAT CHANGED THE TOTAL OF A QUOTE AND WAS ADDED UP WRONG (27-Dec-2026, round 89). What the client buys was one more line; the hours of the last person
 * were the hours of all; two currencies had no answer; and «3 cortinas 75 mil» can be read in two ways. Their messages are written here in the way the
 * two readers of amounts already understand, and those do the sum. null = nothing of this in the chat. Rules only, pure.
 */
type L='es'|'en';
export type CasoDeCotizacion={caso:string;texto:string;/** One question, with its two answers. */chips?:string[]};
const llano=(x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/\s+/g,' ').trim();
const TOTAL:Record<L,string>={es:'cuánto es el total',en:'how much is the total'};
const PIDE=/\b(?:cuant[oa]s?|total|suma\w*|how much|whats|what (?:do|does|is)|add (?:it|them) up)\b/;
/** «Marta 5 horas y Julio 3 horas», with one rate for each hour: the hours of all of them. */
const HORAS=/(?<![\d.,])(\d{1,3}(?:[.,]\d)?) ?(?:horas?|hours?|hrs?)\b/g,LA_HORA=/\d[\d.,]*(?: ?(?:mil|k))?(?: (?:colones|dolares|dollars|bucks))? ?(?:la|por|cada|an?|per|each|every|\/) ?(?:hora|hour|hr)\b/;
function horasDeTodos(xs:readonly string[]):{xs:string[];dice:string;ultimo:number}|null{
 const ts=xs.map(llano),i=ts.findIndex(t=>!LA_HORA.test(t)&&[...t.matchAll(HORAS)].length>1&&!/\b(?:no|perdon|sorry|mejor|wait|o|or|luego|manana|ayer|today|yesterday)\b/.test(t)),j=ts.findIndex((t,n)=>n>=i&&LA_HORA.test(t)&&[...t.matchAll(HORAS)].length===0);
 if(i<0||j<0||ts.filter(t=>LA_HORA.test(t)).length!==1||ts.some((t,n)=>n!==i&&n!==j&&[...t.matchAll(HORAS)].length))return null;
 if(numerosDichos(xs[i]!).some(n=>n.monto))return null;const hs=[...ts[i]!.matchAll(HORAS)].map(m=>Number(m[1]!.replace(',','.'))),q=hs.reduce((a,b)=>a+b,0),r=/^(.*?)((?:[₡$] ?)?\d[\d.,]*(?: ?(?:mil|k))?(?: (?:colones|dolares|dollars|bucks))?)/.exec(ts[j]!)![2]!,en=/hour|hr/.test(ts[j]!);
 const ys=xs.map((x,n)=>n===i?'':n===j?en?`${q} hours at ${r} an hour`:`${q} horas a ${r} la hora`:x);return {xs:ys,dice:`${hs.map(h=>en?String(h):String(h).replace('.',',')).join(' + ')} = ${en?`${q} hours`:`${String(q).replace('.',',')} horas`}.`,ultimo:Math.max(i,j)};
}
/** What changes one amount: with it, the amount alone is not the total. */
const NO_SOLO=/%|\b(?:iva|vat|tax(?:es)?|impuestos?|por ?ciento|percent|mitad|half|tercio|third|descuento|discount|rebaja|off|adelant\w*|deposit\w*|cada|each|per|por (?:hora|dia|metro)|la hora|an hour|a day|dias?|days?|horas?|hours?|metros?|meters?)\b/;
const IVA_DENTRO=/\b(?:iva|impuestos?|vat|tax(?:es)?) (?:ya )?(?:va |viene |esta |is |are )?(?:already )?(?:inclu\w*|dentro)\b|\b(?:inclu\w+|including) (?:el |the )?(?:iva|impuestos?|vat|tax)\b/;
/** The amounts of each currency apart: no exchange rate is made up. */
const DOLARES=/\$ ?\d|\d[\d.,]*(?: ?(?:mil|k))? ?(?:dolares|dollars?|usd|bucks)\b/,COLONES=/₡|\d ?(?:mil|k)?(?: |$)?(?:colones|crc)\b|\d ?mil\b(?! (?:dolares|dollars))|\d thousand\b(?! (?:dollars|bucks))/,TASA=/\b(?:tipo de cambio|exchange rate|(?:el|per|por|a|the) (?:dolar|dollar))\b/,TASA_DE=/^(?:(?:y|and|con|with|use) )*(?:(?:el |the |un |an )?(?:tipo de cambio|exchange rate|dolar|dollar)(?: (?:es|esta|is|de|of|a|en|at))* ₡? ?(\d{3}(?:[.,]\d{1,2})?)(?: colones)?|(?:a |at )?₡? ?(\d{3}(?:[.,]\d{1,2})?)(?: colones)? (?:el|por|per|a|the|for a) (?:dolar|dollar))$/;
function dosMonedas(xs0:readonly string[],l:L):CasoDeCotizacion|null{
 const tasas=xs0.flatMap(x=>{const m=TASA_DE.exec(llano(x));return m?[Number((m[1]??m[2])!.replace(',','.'))]:[];}),xs=xs0.filter(x=>!TASA_DE.test(llano(x)));if(tasas.length>1)return null;
 const ts=xs.map(llano);if(!ts.some(t=>DOLARES.test(t))||!ts.some(t=>COLONES.test(t))||ts.some(t=>TASA.test(t)||/\bo\b|\bor\b/.test(t)&&/\d/.test(t)))return null;
 const dol:string[]=[],col:string[]=[];
 for(const x of xs)for(const y of x.split(/,\s+|;\s*|\s+(?:y|and|más|mas|plus)\s+(?=\p{L}|[₡$\d])/iu)){const t=llano(y),d=DOLARES.test(t),c=COLONES.test(t);if(d&&c)return null;if(d)dol.push(y);else if(c)col.push(y);else if(numerosDichos(y).some(n=>n.monto)||/\d/.test(y))return null;else if(NO_SOLO.test(t))return null;}
 /* «La visita $50», and later «la visita es 25 mil»: a change, not one more line. A figure with no name: of what? */const vistos=new Set<string>();
 for(const y of [...dol,...col]){const ps=llano(y).replace(/[₡$]? ?\d[\d.,]*(?: ?(?:mil|k)\b)?/g,' ').split(/[^a-z]+/).filter(w=>w.length>3&&!/^(?:colones|dolares|dollars?|bucks|cada|each|mano|obra|para|este|esta|vale|cuesta|cost|costs|with|from|thousand|quote|cotizacion|make|hacer)$/.test(w)).map(w=>w.slice(0,6));if(!ps.length&&!/mano de obra|labou{0,1}r/.test(llano(y))||ps.some(w=>vistos.has(w)))return null;ps.forEach(w=>vistos.add(w));}
 const suma=(ys:string[],usd:boolean)=>{/* One amount alone is its own total. */const ns=ys.flatMap(y=>numerosDichos(y).filter(n=>!/^(?:una?|an?|one)$/i.test(y.slice(n.index,n.end).trim())));if(ns.length===1&&ns[0]!.valores.length===1)return enCifras(ns[0]!.valores[0]!,usd,l);const r=cuentaDeLaCharla([...ys,TOTAL[l]],l);return r&&'texto' in r?r.suma:null;},a=suma(dol,true),b=suma(col,false);if(!a||!b)return null;
 /* Their own rate. */if(tasas.length){const v=(x:string)=>Number(l==='es'?x.replace(/[^\d,]/g,'').replace(',','.'):x.replace(/[^\d.]/g,'')),c=Math.round(v(a)*tasas[0]!),m=(n:number)=>enCifras(n,false,l);return {caso:'dos_monedas',texto:`${a} × ${m(tasas[0]!)} = ${m(c)}.\n${m(c)} + ${b} = ${m(c+v(b))}.`};}
 return {caso:'dos_monedas',texto:l==='es'?`En dólares: ${a}. En colones: ${b}. No los sumo, porque son dos monedas. Si quiere un solo total, ponga todo en la misma.`:`In dollars: ${a}. In colones: ${b}. I do not add them up, because they are two currencies. If you want one total, put everything in the same one.`};
}
/** Their messages with what the client buys taken out: for the text to copy and its total. */
export const sinLoQuePoneElCliente=(xs:readonly string[]):string[]=>xs.map(x=>loDelCliente(x)?.queda??x);
/** `xs`: every message of theirs since the quote began, the last one included. */
export function casoDeCotizacion(xs0:readonly string[],l:L):CasoDeCotizacion|null{
 const ultimo=xs0.at(-1)??'',pide=PIDE.test(llano(ultimo)),es=l==='es';if(!ultimo||ultimo.length>240)return null;
 const suma=(xs:readonly string[]):string|null=>{const ys=xs.filter(x=>x.trim()).map(x=>/^(?:(?:y|and|con|with|mas|plus) )+(?:(?:el|the) )?(?:iva|vat|tax)$/.test(llano(x).replace(/[.!?¿]+/g,''))?es?'más iva':'plus tax':x),solo=ys.flatMap(y=>numerosDichos(y).filter(n=>!/^(?:una?|an?|one)$/i.test(y.slice(n.index,n.end).trim())).map(n=>({n,y})));/* One amount alone. */if(solo.length===1&&!ys.some(y=>NO_SOLO.test(llano(y)))&&(solo[0]!.n.monto||DOLARES.test(llano(solo[0]!.y))))return `Total: ${enCifras(solo[0]!.n.valores[0]!,DOLARES.test(llano(solo[0]!.y)),l)}.`;const con=PIDE.test(llano(ys.at(-1)??''))?ys:[...ys,TOTAL[l]],r=cuentaDeLaCharla(con,l);return r&&'texto' in r?r.texto:r?null:cuentaCorrida(con,l);};
 const quitados=xs0.map(x=>loDelCliente(x)?.queda??null),hay=quitados.findLastIndex(x=>x!==null),n=xs0.length;let xs=xs0.map((x,i)=>quitados[i]??x);
 {/* It changed, and it is not known what: no total. */const d=conCantidades(xs).duda;if(d>=0&&(d===n-1||pide))return {caso:'cantidad_dudosa',texto:DUDA_DE_CANTIDAD[l]};}
 const doble=conDobleCambio(xs);xs=doble.xs;
 const h=horasDeTodos(xs);if(h)xs=h.xs;
 const c0=cadaOTodo(xs,l),c=c0?.falta&&!pide?null:c0;
 if(c?.falta)return {caso:'cada_o_todo',texto:c.falta,chips:[TODO[l],CADA[l]]};
 if(c)xs=c.xs;
 // Only when it is asked, or when this message is the one that changes it.
 const ahora=hay===n-1||doble.ultimo===n-1||h?.ultimo===n-1||!!c?.respondio;
 if(hay>=0||doble.ultimo>=0||h||c){
  if(!pide&&!ahora&&!/\d|\b(?:iva|vat|tax)\b/.test(llano(ultimo)))return null;
  /* «2 días a 30 mil y 2.5 a 40 mil», in one message: line by line. */const r=suma(xs)??(doble.ultimo>=0?suma(xs.flatMap(x=>x.split(/\s+(?:y|and)\s+(?=\d)/iu))):null);const k=conCantidades(xs0);if(k.ultimo>=0&&(!r||k.nuevos.some(v=>v!==1&&!new RegExp(`(?<![\\d.,])${String(v).replace('.','[.,]')} ×|× ${String(v).replace('.','[.,]')}(?![\\d.,]*\\d)`).test(r))))return !r&&k.suave?null:{caso:'cantidad_dudosa',texto:DUDA_DE_CANTIDAD[l]};return r?{caso:hay>=0?'lo_pone_el_cliente':h?'horas_de_todos':c?'cada_o_todo':'doble_cambio',texto:`${hay===n-1?es?'Eso no lo sumo, porque lo pone el cliente. ':'I do not add that, because the client pays for it. ':''}${h?`${h.dice}\n`:''}${r}`}:null;
 }
 if(pide&&/\b(?:iva|vat|tax)\b/.test(llano(ultimo))&&xs.some(x=>IVA_DENTRO.test(llano(x)))&&!xs.some(leCobraron)){const r=cuentaCorrida(xs,l);if(r&&/IVA ya va incluido|VAT is already in it/.test(r))return {caso:'iva_dentro',texto:r};}
 /* Not asked: only when the other reader would put the two in one figure. */return pide||/\d|\bmil\b/.test(llano(ultimo))&&cuentaCorrida(xs,l)!==null?dosMonedas(xs,l):null;
}
