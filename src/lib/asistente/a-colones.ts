/**
 * DOLLARS TO COLONES, AFTER THEIR OWN ACCOUNT (round 122). With the rate they say, never one of our own; without it, it is asked. The amount is the
 * total written above, or the one they dictated; when it cannot be added for sure, the total is asked. «Y súmele el IVA» goes on from there. Pure.
 */
import {enDosMonedas} from '@/lib/asistente/cuenta-mixta';
type L='es'|'en';
type Turno={role:string;content:string};
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const PIDE=/\b(?:a|en|to|in|into) colones\b/,NO_ES=/\b(?:pag\w*|cobr\w*|pay|paid|charge\w*)(?: \w+)? (?:en|in) colones\b/,IVA=/\b(?:iva|vat|tax|impuesto)\b/;
/** Something else is changed in the same breath («y quite los escombros», «más el envío», «con 10 % de descuento»). The 13 % of IVA is not that. */
const DEL_IVA=/(?:\b(?:mas|plus|sume\w*|add|agreg\w*|con|with) )?(?:\b(?:el|the) )?(?:13 ?% )?(?:\bde )?\b(?:iva|vat|tax|impuesto)\b(?: (?:del |of )?13 ?%)?/g,OTRO_CAMBIO=/\b(?:quit\w*|saque\w*|sin (?:el|la|los|las)|remove|take (?:out|off)|without|descuent\w*|discount|rebaj\w*|mas|plus|sumele|agreg\w*|add|incluy\w*|include|menos|less|off)\b|%/;
const cambia=(x:string)=>OTRO_CAMBIO.test(llano(x).replace(DEL_IVA,' '));
const MARCA={es:'En colones, con el tipo de cambio de ₡',en:'In colones, at the rate of ₡'},FALTA_TASA=/(?:¿A cuánto quiere el tipo de cambio\?|What exchange rate do you want to use\?|Cuando tenga el tipo de cambio|When you have the rate)/,FALTA_TOTAL=/(?:necesito el total en dólares|I need the total in dollars)/;
/** «1,200», «1.200», «347.80»: three digits after a mark are thousands. */
const num=(x:string)=>Number(x.replace(/[.,](?=\d{3}(?!\d))/g,'').replace(',','.'));
const cifra=(v:number,l:L)=>{const [e,d]=(Math.round(v*100)/100).toFixed(2).split('.') as [string,string];return `${e.replace(/\B(?=(\d{3})+$)/g,l==='es'?'.':',')}${d==='00'?'':`${l==='es'?',':'.'}${d}`}`;};
const colon=(v:number,l:L)=>cifra(Math.round(v),l);
/** The rate they say: «a 505», «use 498», «el tipo de cambio póngalo en 505», or the number alone. */
function tasaDe(x:string,/** The question that was just asked. */ult=''):number|null{
 const t=llano(x),m=/(?:tipo de cambio|\bcambio\b|exchange rate|\brate\b)[^\d$]{0,25}(\d{3}(?:[.,]\d{1,2})?)(?!\d)/.exec(t)
  ??/\b(?:a|al|at|use|usa|use el|con) (?:₡ ?)?(\d{3}(?:[.,]\d{1,2})?)(?![\d%]| ?(?:cada|each|c\/|mil\b|dolares|dollars|usd))/.exec(t)
  ??(/¿A cuánto quiere el tipo|What exchange rate|Cuando tenga el tipo|When you have the rate/.test(ult)?/^\D{0,30}?(\d{3}(?:[.,]\d{1,2})?)(?: colones)?\D{0,12}$/.exec(t):null)
  ??/^\W*(?:(?:es|esta|como|its|it is|is) )?(?:(?:a|at) )?(?:₡ ?)?(\d{3}(?:[.,]\d{1,2})?)(?: colones)?(?: (?:por|el|per|a) (?:dolar|dollar))?\W*$/.exec(t),v=m?num(m[1]!):0;
 return v>=300&&v<=900?v:null;
}
const dolaresEn=(x:string):number[]=>[...llano(x).matchAll(/\$ ?(\d[\d.,]*\d|\d)|(?<![\d.,])(\d[\d.,]*\d|\d) ?(?:dolares|dollars|usd|bucks)\b/g)].map(m=>num(m[1]??m[2]!));
/** The last total in dollars of an account written above. */
const totalEscrito=(d:string,l:L):number|null=>{const m=[...d.matchAll(/(?:Total: |Monto: |Amount: | = |\): )\$(\d[\d.,]*\d|\d)/g)].at(-1)?.[1];return m?Number(l==='es'?m.replace(/\./g,'').replace(',','.'):m.replace(/,/g,'')):null;};
export function aColones(texto:string,historia:readonly Turno[],l:L,/** Adds up what they dictated: an account with its total, or null. */suma:(dichos:string[])=>string|null):string|null{
 const t=llano(texto),es=l==='es',ult=historia.findLast(h=>h.role==='assistant')?.content??'',iva=IVA.test(t),pide=PIDE.test(t)&&!NO_ES.test(t),tasa=tasaDe(texto,ult),corto=t.split(/\s+/).length<=12;
 /* Half now, or between several: the whole account has its own way (cuenta-de-la-charla.ts). */if([...historia.filter(h=>h.role==='user').map(h=>h.content),texto].some(x=>/\b(?:half|mitad|up ?front|adelanto|anticipo|deposit|split|dividi\w*|entre (?:los|las|dos|tres|cuatro|\d))\b/.test(llano(x))))return null;
 /* Then it is not only a conversion: the account is redone by whoever redoes accounts. */if(cambia(texto))return null;
 /* Dollars and colones in the same account: its total is not the one in dollars (cuenta-mixta.ts). */if(enDosMonedas([...historia.filter(h=>h.role==='user').map(h=>h.content),texto].map(x=>/\b(?:cambio|rate)\b/i.test(x)?'':x)))return null;
 const hecha=ult.startsWith(MARCA[l]),esperaTasa=FALTA_TASA.test(ult),esperaTotal=FALTA_TOTAL.test(ult);
 /* «Y súmele el IVA», on the colones just given. */
 if(hecha&&iva&&!tasa&&corto&&!/\b(?:sin|no|without)\b/.test(t)){
  if(/13 ?%/.test(ult))return es?'Ese monto en colones ya lleva el 13 % de IVA; no se lo sumo dos veces.':'That amount in colones already has the 13% VAT; I do not add it twice.';
  const c=[...ult.matchAll(/₡(\d[\d.,]*\d|\d)/g)].at(-1)?.[1];if(!c)return null;const v=Number(es?c.replace(/\./g,'').replace(',','.'):c.replace(/,/g,''));
  return `${MARCA[l]}${[...ult.matchAll(/₡(\d[\d.,]*)/g)][0]![1]!.replace(/[.,]$/,'')}:\n${es?'Con el 13 % de IVA':'With the 13% VAT'} (₡${colon(v*.13,l)}): ₡${colon(Math.round(v)+Math.round(v*.13),l)}.`;
 }
 const otraTasa=hecha&&!!tasa&&corto;
 if(!pide&&!(esperaTasa&&(tasa||/\b(?:no se|no lo se|dont know|not sure)\b/.test(t)))&&!(esperaTotal&&(dolaresEn(texto).length===1||/^\W*\d[\d.,]*\W*$/.test(t)))&&!otraTasa)return null;
 const rate=tasa??(esperaTotal?num(/₡(\d[\d.,]*\d)/.exec(ult)?.[1]??'0')||null:null)??[...historia].reverse().filter(h=>h.role==='user'&&PIDE.test(llano(h.content))).map(h=>tasaDe(h.content)).find(Boolean)??null;
 /* The amount: what this message says, what is written above, or what they dictated. */
 const solo=esperaTotal?/^\W*(\d[\d.,]*\d|\d)\W*$/.exec(t)?.[1]:undefined,aqui=solo&&num(solo)>0?[num(solo)]:dolaresEn(texto),escrito=[...historia].reverse().filter(h=>h.role==='assistant').map(h=>/₡/.test(h.content)&&!h.content.startsWith(MARCA[l])?null:totalEscrito(h.content,l)).find(x=>x!==null&&x!==undefined)??null;
 /* A change told after the last total written above, or after the dictation: that total no longer stands. */const desde=historia.findLastIndex(h=>h.role==='assistant'&&totalEscrito(h.content,l)!==null),dictada=historia.findIndex(h=>h.role==='user'&&dolaresEn(h.content).length>0),cambiado=historia.slice(desde>=0?desde+1:dictada+1).some(h=>h.role==='user'&&cambia(h.content)&&!PIDE.test(llano(h.content)));
 let usd:number|null=aqui.length===1?aqui[0]!:null,conIva=false,haber=aqui.length>0;
 if(usd===null&&(esperaTasa||otraTasa)){const d=/\$(\d[\d.,]*\d|\d)/.exec(ult)?.[1];if(d){usd=Number(es?d.replace(/\./g,'').replace(',','.'):d.replace(/,/g,''));conIva=/13 ?%/.test(ult);haber=true;}}
 if(usd===null&&escrito!==null&&!cambiado){usd=escrito;haber=true;conIva=/(?:IVA|VAT) \(/.test([...historia].reverse().find(h=>h.role==='assistant'&&totalEscrito(h.content,l)!==null)!.content);}
 if(usd===null){
  const suyos=historia.filter(h=>h.role==='user').map(h=>h.content),todos=[...suyos,texto];haber=todos.some(x=>dolaresEn(x).length>0);
  if(!haber||todos.some(x=>/₡|\bcolones\b(?!.*(?:cambio|rate))/.test(llano(x))&&!PIDE.test(llano(x))))return null;
  const limpios=suyos.filter(x=>!PIDE.test(llano(x))&&!tasaDe(x)),c=cambiado?null:suma(limpios);
  if(c){usd=totalEscrito(c,l);conIva=/(?:IVA|VAT) \(/.test(c);}
  const sueltos=limpios.flatMap(dolaresEn);if(usd===null&&!cambiado&&sueltos.length===1&&!limpios.some(x=>/\b(?:cada|each|hora|hour|noche|night|por dia|a day|x)\b|%/.test(llano(x))))usd=sueltos[0]!;
 }
 if(!haber)return null;
 if(usd===null)return es?`Para pasarlo a colones${rate?` a ₡${cifra(rate,l)}`:''} necesito el total en dólares, porque no lo puedo sumar con seguridad. Escríbame ese total${rate?'':' y a cuánto quiere el tipo de cambio'}.`:`To put it in colones${rate?` at ₡${cifra(rate,l)}`:''}, I need the total in dollars, because I cannot add it up for sure. Write me that total${rate?'':' and the exchange rate you want'}.`;
 const masIva=iva&&!conIva&&!/\b(?:sin|without) (?:el )?(?:iva|vat|tax)\b/.test(t),llevaIva=conIva;
 /* Asked already, and they do not have it: said shorter, not the same again. */
 if(!rate&&esperaTasa)return es?`Cuando tenga el tipo de cambio, dígamelo y le paso $${cifra(usd,l)}${llevaIva?' (ya con el 13 % de IVA)':''} a colones.`:`When you have the rate, tell me and I put $${cifra(usd,l)}${llevaIva?' (13% VAT included)':''} in colones.`;
 if(!rate)return es?`¿A cuánto quiere el tipo de cambio? No le pongo uno por mi cuenta; puede usar el de su banco. Con ese dato le paso $${cifra(usd,l)}${llevaIva?' (ya con el 13 % de IVA)':''} a colones.`:`What exchange rate do you want to use? I do not set one myself; you can use your bank's. With it I put $${cifra(usd,l)}${llevaIva?' (13% VAT included)':''} in colones.`;
 const c=usd*rate,linea=`$${cifra(usd,l)} × ${cifra(rate,l)} = ₡${colon(c,l)}${llevaIva?es?' (ya con el 13 % de IVA)':' (13% VAT included)':''}.`;
 return `${MARCA[l]}${cifra(rate,l)}:\n${linea}${masIva?`\n${es?'Con el 13 % de IVA':'With the 13% VAT'} (₡${colon(c*.13,l)}): ₡${colon(Math.round(c)+Math.round(c*.13),l)}.`:''}`;
}
