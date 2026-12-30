import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {sinComillas} from '@/lib/asistente/plegar';
/** A discount in the middle of a quote (27-Dec-2026, round 82). Rules only, pure. */
const plano=unaVezPorTexto((t:string)=>sinComillas(t).replace(/[^a-z0-9%]+/g,' ').trim(),200);
/** The discount the client asks for is not agreed until the person says so (round 82). */
const PIDE_REBAJA=/\b(?:quiere\w*|pid\w*|pregunt\w*|wants?|asks?|asked|asking)\b.*(?:\b(?:baj(?:e|en|ar|arle|o)|rebaj\w*|descuento|menos|discount|off|lower|less)\b)/;
const SI_REBAJA=/^(?:(?:ok|okay|bueno|si|yes|sure|fine|dele|listo|esta bien|all right|lets) )*(?:haga(?:le|sela|selo)|hagamosle|apliquel\w*|apliqu\w*|deselo|dele|pongale|(?:si )?(?:se )?(?:la |lo )?(?:acepto|le hago|le doy)|give (?:it to )?(?:him|her|them)|apply|take|do)\b(?: (?:it|the|el|la|esa|ese|that|un|a|de|\d{1,2}%?|por ciento|percent|off|discount|descuento|rebaja|menos|him|her|them|to))*$/;
const NO_REBAJA=/\b(?:no (?:le |se |la |lo |voy a )*(?:baj\w*|acepto|hago|doy|rebaj\w*|puedo)|sin (?:descuento|rebaja)|(?:no|dont|do not|wont|cant) (?:\w+ ){0,3}(?:discount|give|lower))\b/;
export const pctDe=(x:string)=>/(\d{1,2}(?:[.,]\d)?) ?(?:%|por ?ciento|percent)/i.exec(x)?.[1]??null;
export const rebajaPedida=(x:string):boolean=>PIDE_REBAJA.test(plano(x))&&!!pctDe(x);
/** What was settled of it with this message: the percent, «no», or nothing. The figure is the one they asked for, or the one said now. */
export function rebajaResuelta(x:string,pedida:string|undefined):string|'no'|null{
 if(!pedida||rebajaPedida(x))return null;const t=plano(x);if(t.split(' ').length>10)return null;if(NO_REBAJA.test(t))return 'no';return SI_REBAJA.test(t)?pctDe(x)??(/\d/.test(t)?null:pctDe(pedida)):null;
}
/** For the sum: what the client asked for does not count; what was agreed does. */
export function conRebajaAcordada(todo:readonly string[],l:'es'|'en'):string[]{
 let pedida:string|undefined;return todo.flatMap(x=>{if(rebajaPedida(x)){pedida=x;return [];}const r=rebajaResuelta(x,pedida);if(!r)return [x];pedida=undefined;return r==='no'?[]:[l==='es'?`con ${r}% de descuento`:`with ${r}% off`];});
}
/** The same, leaving the one that is still pending: the sum shows it both ways, with and without. */
export function conRebajaResuelta(todo:readonly string[]):string[]{
 const xs=[...todo];let i=-1;todo.forEach((x,j)=>{if(rebajaPedida(x)){i=j;return;}const r=rebajaResuelta(x,i<0?undefined:todo[i]);if(!r)return;const en=/\b(?:client wants|customer|off|discount|wants|asks?)\b/i.test(todo[i]!);xs[i]=r==='no'?'':en?`with ${r}% off`:`con ${r}% de descuento`;xs[j]=j===todo.length-1?en?'how much is the total':'cuánto es el total':'';i=-1;});
 return xs;
}
