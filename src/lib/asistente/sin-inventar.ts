import {cifra,plegado} from '@/lib/asistente/plegar';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {losCorregidos} from '@/lib/asistente/dato-corregido';
import {enDolares} from '@/lib/asistente/de-quien-la-cotizacion';
/** Errors that the blind reading of round 135 found, also in the version of before. Pure. */
type L='es'|'en';

/** Dollars and colones to be added, with no exchange rate: it is asked for, and nothing is added. */
const PIDE_SUMA=/\b(?:total(?:es)?|todo junto|sum[ae]\w*|altogether|in all|add (?:it|them|those|these|up)|cuanto (?:es|sale|seria|queda|pago|le pago|debo) todo)\b/,
 CON_TIPO=/\b(?:tipo de cambio|al cambio|exchange|rate|dolar (?:a|esta|vale|en)|at \d{3} (?:colones )?(?:per|a|to the) dollar)\b/;
export function dosMonedas(texto:string,antes:readonly string[],l:L):string|null{
 const t=plegado(texto);if(!PIDE_SUMA.test(t)||/\b(?:o|or|cual|which|cheaper|mas barato)\b/.test(t))return null;
 /* «¿Cuánto es en total?», with the amounts told before. */const xs=/\d/.test(texto)?[texto]:[...antes.slice(-2),texto];let usd=false,crc=false;
 for(const x of xs)for(const n of numerosDichos(x)){
  if(enDolares(x,n))usd=true;else if(/[₡¢]\s*$/.test(x.slice(0,n.index))||/^\s*colones\b/i.test(x.slice(n.end))||n.monto&&n.valores[0]!>=1000)crc=true;
 }
 if(!usd||!crc||xs.some(x=>CON_TIPO.test(plegado(x))))return null;
 return l==='es'?'Una parte está en dólares y otra en colones: sin el tipo de cambio no las puedo sumar. Dígame a cuánto le toman el dólar (el tipo de cambio) y le saco el total.':'Part of it is in dollars and part in colones: without the exchange rate I cannot add them. Tell me the exchange rate you are using and I work out the total.';
}

/** «Half upfront plus 15000 for materials», and then how much to hand over: half of the price, plus that. Not half of the two together. */
const MITAD=/\b(?:half|(?:la )?mitad)(?: (?:of it|up ?front|now|first|de adelanto|por adelantado|adelantad[oa]|ahora|ya|al inicio))* (?:plus|and|mas|y) [₡$]? ?(\d[\d.,]*)( ?(?:mil|k)\b)?(?: colones)? (?:for|de|para|por|en) (?:the |los |las )?(materials?|materiales)\b/,
 PRECIO=/\b(?:quoted?|quotes?|charges?|is|costs?|price|cotizo|cobra|sale en|cuesta|vale|precio(?: es)?(?: de)?) [₡$]? ?(\d[\d.,]*)( ?(?:mil|k)\b)?/;
export function mitadMasMateriales(texto:string,antes:readonly string[],l:L):string|null{
 const t=plegado(texto);if(!/\b(?:how much|cuanto)\b/.test(t))return null;
 const x=[...antes.slice(-2),texto].map(plegado).findLast(y=>MITAD.test(y));if(!x||x!==t&&/\d/.test(t.replace(/\b\d{1,2}(?:st|nd|rd|th)\b/g,'')))return null;
 const m=MITAD.exec(x)!,p=PRECIO.exec(x.slice(0,m.index));if(!p)return null;
 const v=(n:string,mil?:string)=>Number(n.replace(/[.,](?=\d{3}(?!\d))/g,'').replace(',','.'))*(mil?1000:1),total=v(p[1]!,p[2]),mas=v(m[1]!,m[2]);if(!(total>=1000&&mas>0))return null;
 const s=/\$/.test(x)?'$':'₡',d=(n:number)=>`${s}${cifra(n,l)}`,r=d(total/2+mas);
 return l==='es'?`La mitad de ${d(total)} es ${d(total/2)}; más ${d(mas)} de materiales: ${r}.`:`Half of ${d(total)} is ${d(total/2)}; plus ${d(mas)} for materials: ${r}.`;
}

/** An account that was changed after it was told: a figure taken back, another one in its place, or another client. */
const CAMBIA=/^(?:(?:no|ah|ay|y|and|ok|entonces),? )*(?:en realidad|mejor\b|perdon|sorry|actually|quit|cambi|corri|remove|change|sin (?:el|la) (?!iva)|son \d|(?:(?:la|el|las|los|the) )?[a-z][a-z ]{2,28} (?:es|son|is|sale en|queda en) [₡$]?\d)|\b(?:ya no|me equivoque|instead|without the|otr[oa] client[ea]|(?:another|new) (?:client|customer)|ahora (?:para|a)|now for)\b|, no \d/;
export const cambioLaCuenta=(antes:readonly string[],texto:string):boolean=>[...antes.slice(-6),texto].some((x,i,xs)=>i>0&&CAMBIA.test(plegado(x))&&xs.slice(0,i).some(y=>/\d/.test(y)));

/**
 * What an answer of the model must show after a change (round 136): the new figures of the slips they said were slips. Null: one of the changes has no old figure
 * to check against (something taken off, another client), and it stays with the tool.
 */
export function cifrasNuevas(antes:readonly string[],texto:string,previo=''):number[]|null{
 const xs=[...antes.slice(-6),texto],nuevas:number[]=[];
 for(const [i,x] of xs.entries()){const t=plegado(x);if(!i||!CAMBIA.test(t)||!xs.slice(0,i).some(y=>/\d/.test(y)))continue;
  const c=/\b(?:perdon|sorry|actually|mejor|en realidad)\b/.test(t)&&losCorregidos(xs.slice(0,i+1),true).cs.find(y=>y.turno===i);if(!c)return null;nuevas.push(c.nuevo);}
 /* Said after it, and the answer before already had them: what comes next is built on that one. */return !CAMBIA.test(plegado(texto))&&nuevas.every(v=>numerosDichos(previo).some(n=>n.valores.includes(v)))?[]:nuevas;
}

/** Nothing is noted nor saved in a chat: a sentence that says so goes out. */
const ANOTADO=/[^.\n!?]*(?<![\p{L}])(?:(?:su|el|tu) [^.\n]{0,30}\bqueda(?:n)? (?:anotad|guardad|registrad|apuntad)[oa]s?|(?:lo )?(?:anot|guard|apunt)é(?![\p{L}])|i(?:['’]ve| have)? (?:noted|saved|written down) (?:your|the|it)|your [^.\n]{0,30}\b(?:is|has been) (?:noted|saved|recorded))[^.\n!?]*[.!]?/giu;
export const sinAnotado=(t:string):string=>t.replace(ANOTADO,'').replace(/\n{3,}/g,'\n\n').trim()||t;

/** Today's date on a paper of theirs, when they gave no date nor asked for it, is made up: it goes back to a blank. */
export function sinFechaInventada(t:string,dichos:readonly string[],l:L,ahora=new Date()):string{
 const suyo=plegado(dichos.join(' . '));if(!/\b(?:recib\w*|receipt|carta|letter|cobro|mensaje|message|constancia)\b/.test(suyo)||/* Or they gave a date of their own, with its month. */ /\b(?:hoy|today|fecha\w*|dates?|dated|enero|febrero|marzo|abril|mayo|junio|julio|agosto|se(?:p|)tiembre|octubre|noviembre|diciembre|january|february|march|april|june|july|august|september|october|november|december)\b/.test(suyo))return t;
 const hoy=new Intl.DateTimeFormat(l==='es'?'es-CR':'en-US',{timeZone:'America/Costa_Rica',day:'numeric',month:'long',year:'numeric'}).format(ahora);
 /* Their own day of the month, not the 30 of «30,000». */return new RegExp(`(?<![\\d.,])${new Intl.DateTimeFormat('en-US',{timeZone:'America/Costa_Rica',day:'numeric'}).format(ahora)}(?![.,]?\\d)`).test(suyo)?t:t.replaceAll(hoy,l==='es'?'[fecha]':'[date]');
}
