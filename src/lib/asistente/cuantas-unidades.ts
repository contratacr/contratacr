import {enCifras} from '@/lib/asistente/documento-y-montos';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';

/**
 * HOW MANY BOXES (27-Dec-2026, round 73). «A box covers 1.5 metres and the room is 12» is a sum too: what is needed, by what each one covers, rounded up,
 * and its price if they said it. The model only says which number is which (cuenta-leida.ts); every number has to be of the person. Pure.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const enPlural=(x:string,k:number,l:L)=>k===1||/s$/.test(x)?x:l==='es'?x.replace(/ón$/,'on')+(/[aeiouáéó]$/.test(x)?'s':'es'):x+(/(?:x|ch|sh)$/.test(x)?'es':'s');
export function cuantasUnidades(crudo:unknown,dichos:readonly string[],l:L):string|null{
 const o=crudo as Record<string,unknown>|null;if(!o||o.clase!=='cantidad')return null;
 const todo=llano(dichos.join(' . ')),hay=new Set(dichos.flatMap(d=>numerosDichos(llano(d)).flatMap(n=>n.valores))),n=(x:unknown)=>typeof x==='number'&&Number.isFinite(x)&&x>0&&(x===1||hay.has(x))?x:null;
 const necesita=(x=>x.length>1?x.filter(v=>v!==1):x)(Array.isArray(o.necesita)?o.necesita:[o.necesita]).map(n),cubre=n(o.cubre),precio=o.precio===undefined||o.precio===null||o.precio===0?0:n(o.precio);
 if(!necesita.length||necesita.length>4||necesita.some(x=>!x)||!cubre||precio===null)return null;
 /* «14 shirts at 9 each» covers nothing: it is a sum, and what else goes in it («25 for the design») would be left out. */if(cubre===1)return null;
 /* A figure of money that found no place, or a tax or a discount: the other reading. */const usados=[...necesita,cubre,precio];if([...hay].some(v=>v>=100&&!usados.includes(v))||/%|\b(?:iva|vat|descuento|discount)\b/.test(todo))return null;
 const xs=necesita as number[],total=xs.reduce((a,b)=>a*b,1),justo=total/cubre,k=Math.ceil(justo-1e-9);if(k<1||k>100000)return null;
 const num=(v:number)=>{const y=String(Math.round(v*100)/100);return l==='es'?y.replace('.',','):y;},usd=/\$|\b(?:dolar\w*|dollars?|usd|bucks)\b/.test(todo),crc=/₡|\bcolon(?:es)?\b/.test(todo)||precio>=1000,plata=(v:number)=>usd||crc?enCifras(v,usd&&!crc,l):num(v);
 const que=typeof o.unidad==='string'&&/^\p{L}{3,20}$/u.test(o.unidad)&&todo.includes(llano(o.unidad).slice(0,4))?enPlural(o.unidad,k,l):l==='es'?'unidades':'units',es=l==='es',out:string[]=[];
 if(xs.length>1)out.push(`${xs.map(num).join(' × ')} = ${num(total)}.`);
 out.push(`${num(total)} ÷ ${num(cubre)} = ${num(justo)}${Math.abs(justo-k)>1e-6?es?`: ocupa ${k} ${que}, porque no se compran partidas`:`: you need ${k} ${que}, rounded up`:` ${que}`}.`);
 if(precio)out.push(`${k} × ${plata(precio)} = ${plata(k*precio)}.`);
 out.push(es?'Es la cantidad justa. Pregunte cuánto conviene llevar de más por cortes o desperdicio.':'That is the exact amount. Ask how much extra to take for cuts and waste.');
 return out.join('\n');
}
