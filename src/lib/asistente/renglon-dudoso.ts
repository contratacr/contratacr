import {unaVezConTodo} from '@/lib/asistente/una-vez';
import {enLinea as llano} from '@/lib/asistente/plegar';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
/** What the client buys and «3 cortinas 75 mil»: read the same by the sum and by the text of the quote (round 89). Rules only, pure. */
type L='es'|'en';
/** What the client puts: things, never a payment («the client pays 200 up front», «el cliente paga el resto»). */
const QUIEN='(?:(?:(?:el|la|los|the|my|mi) )?(?:client[ea]s?|clients?|customers?|homeowners?|(?:house )?owners?|duen[oa])|ellos|ellas|ella|she|they|la senora|el senor)',VERBO='(?:compran?|pone[n]?|trae[n]?|consigue[n]?|pagan?|buy(?:s|ing)?|get(?:s|ting)?|bring(?:s|ing)?|suppl(?:y|ies)|provid(?:es?|ing)|pay(?:s|ing)? for|cover(?:s|ing)?)',PLATA='(?:adelanto|anticipo|mitad|resto|saldo|total|trabajo|iva|impuestos?|deposito|pago|cuota|mano|hora|rest|half|job|work|labou{0,1}r|balance|deposit|tax|vat|remainder|mil|thousand|colones|dolares|dollars?|bucks|cada|each|un[oa]|metros?|meters?|dias?|days?|hours?|por|for|con|with|pero|but|que|son|como)';
const LO_PONE=[
 new RegExp(`(?<![a-z\\d])(?:(?:el|la|los|las|the) )?(?!${PLATA}\\b)[a-z]{3,}(?:(?:,| y| and)? (?:(?:el|la|los|las|the|de) )?(?!${PLATA}\\b|l[oa]s?\\b)[a-z]{3,}){0,4} (?:(?:l[oa]s? )(?:va a |van a )?${VERBO} ${QUIEN}|(?:is|are) (?:bought|paid|provided|supplied|covered) by ${QUIEN})`),
 new RegExp(`${QUIEN} (?:(?:will|is going to|is|are|va a|ya|already|also|tambien|mismo) )*${VERBO} (?:(?:el|la|los|las|the|his|her|their|all the|all|su|sus|todo el|todos los) )(?!${PLATA}\\b)[a-z]{3,}(?: (?:y|and|de|of) (?:(?:el|la|los|las|the) )?(?!${PLATA}\\b)[a-z]{3,}){0,3}`)];
/** The same with the price said first: «la pintura vale 40 mil y la compra el cliente», «80 dollars of paint that the client buys». */
const CIFRA='[₡$]? ?\\d[\\d.,]*(?: ?(?:mil|k)\\b)?(?: (?:colones|dolares|dollars|bucks))?',CERCA='(?:(?:como|unos|unas|about|around|like|roughly|some|en) )*',COSA=`(?:(?:el|la|los|las|the) )?((?!${PLATA}\\b|l[oa]s?\\b)[a-z]{3,}(?: (?:(?:y|and|de|of) )?(?!${PLATA}\\b|y\\b|and\\b|vale|cuesta|sale)[a-z]{3,}){0,2}?)`;
const ANTES=new RegExp(`(?:^|[,;.] ?| y | and )(?:(?:y|and|mas|plus) )?(?:${CERCA}${CIFRA} (?:de|of|for|en|para) ${COSA}|${COSA} (?:(?:vale[n]?|cuesta[n]?|sale[n]?|son|es|is|are|costs?) )?${CERCA}${CIFRA})[,;.]? (?:(?:y|and|que|that|which|pero|but|eso|esos|esa|esas|those|ya) )*(?:(?:(?:l[oa]s? )?(?:va a |van a )?${VERBO} ${QUIEN})|${QUIEN} (?:(?:will|is going to|is|are|va a|van a|l[oa]s?|already|ya) )*${VERBO}(?: (?:it|them|that|those|himself|herself))?|(?:is|are) (?:bought|paid|provided|supplied|covered)(?: for)? by ${QUIEN})(?=$|[,;.]| y | and )`);
/** The message without that and without the figure that goes with it («como 40 mil», «about 120», «son 40 mil»). */
function leerLoDelCliente(x:string):{queda:string;/** «El cliente pone la pintura», with no figure. */dice:string}|null{
 const t=llano(x);if(!/\d|\bmil\b/.test(t)||/\b(?:ayudante|companer[oa]|soci[oa]|helper|partner|cowork\w*)\b/.test(t))return null;
 const limpio=(q:string)=>q.replace(/\s+/g,' ').trim().replace(/^(?:y|and|pero|but|,)\s+/i,'').replace(/^[,;.\s]+/,'').replace(/[,;\s]+$/,''),y=(y0=>y0.length===t.length?y0:t)(/* Same length: their own accents and capitals. */x.normalize('NFC').replace(/['’´`]/g,'').replace(/\s+/g,' ').trim());
 {const m=ANTES.exec(t),cosa=m?.[1]??m?.[2];if(m&&cosa)return {queda:limpio(`${y.slice(0,m.index)} ${y.slice(m.index+m[0].length)}`),dice:/\b(?:the|by|buys?|buying|they|she)\b/.test(m[0])?`the client provides: ${cosa}`:`lo pone el cliente: ${cosa}`};}
 for(const r of LO_PONE){const m=r.exec(t);if(!m)continue;
  const cola=t.slice(m.index+m[0].length),c=/^[,;:]? *(?:\(|- ?)?(?:(?:como|unos|unas|son|es|cuesta[n]?|vale[n]?|sale[n]?|that is|thats|its|it is|about|around|like|roughly|some|que|which|are|costs?|en|por|de|for|at|mas o menos) )*[₡$]? ?\d[\d.,]*(?: ?(?:mil|k))?(?: (?:colones|dolares|dollars|bucks))?(?: (?:mas o menos|aprox\w*|or so))?\)?/.exec(cola);
  if(!c)return null;const queda=`${y.slice(0,m.index).replace(/[\s,;]+(?:y|and|pero|but)?\s*$/i,'')} ${y.slice(m.index+m[0].length+c[0].length)}`.replace(/\s+/g,' ').trim();
  return {queda:queda.replace(/^(?:y|and|pero|but|,)\s+/i,'').replace(/^[,;.\s]+/,''),dice:y.slice(m.index,m.index+m[0].length).trim()};}
 return null;
}
export const loDelCliente=unaVezConTodo(leerLoDelCliente,100);
/** «3 cortinas 75 mil»: of the three, or each one? */
const SUELTO=/^(?:(?:son|serian|it is|its|y|and) )?(\d{1,3}) ([a-z]{4,}(?: [a-z]{3,}){0,2}?),? (?:(?:en|for|por) )?([₡$]? ?\d[\d.,]*(?: ?(?:mil|k))?(?: (?:colones|dolares|dollars|bucks))?)$/,UNIDAD=/^(?:horas?|dias?|metros?|hours?|days?|meters?|semanas?|weeks?|meses|months?|anos?|years?|mil|colones|dolares|dollars|bucks|personas?|people|km|kilos?|por|para|libras?)\b/;
export const CADA:Record<L,string>={es:'Por unidad',en:'Each one'}; export const TODO:Record<L,string>={es:'Por todo',en:'For all of them'}; const ES_CADA=/^(?:(?:es|son|por|si|yes|its|for|no) )*(?:cada (?:un[oa]|cual)|each(?: one)?|por unidad|la unidad|per (?:unit|piece))$/,ES_TODO=/^(?:(?:es|son|si|yes|its|no) )*(?:(?:por|para|for) )?(?:tod[oa]s?|todo junto|l[oa]s \d+|en total|all(?: of them| \d+)?|the \d+|everything|together)$/;
export function cadaOTodo(xs:readonly string[],l:L):{xs:string[];falta:string|null;respondio:boolean;/** The message that answered it. */j:number}|null{
 const i=xs.findIndex(x=>{const m=SUELTO.exec(llano(x).replace(/[.!]+$/,''));return !!m&&Number(m[1])>1&&!UNIDAD.test(m[2]!)&&!/\b(?:a|at|cada|each)\b/.test(m[2]!)&&numerosDichos(m[3]!).length===1&&(numerosDichos(m[3]!)[0]!.monto||/dolar|dollar|bucks|\$/.test(m[3]!)||numerosDichos(m[3]!)[0]!.valores[0]!>=1000);});if(i<0)return null;
 const m=SUELTO.exec(llano(xs[i]!).replace(/[.!]+$/,''))!,j=xs.findIndex((x,n)=>n>i&&(ES_CADA.test(llano(x).replace(/[.!]+$/,''))||ES_TODO.test(llano(x).replace(/[.!]+$/,''))));
 if(j<0)return {xs:[...xs],falta:l==='es'?`¿${m[3]!.trim().replace('dolares','dólares')} es por todo o por unidad?`:`Is ${m[3]!.trim()} for all of them or for each one?`,respondio:false,j};
 const cada=ES_CADA.test(llano(xs[j]!).replace(/[.!]+$/,''));return {xs:xs.map((x,n)=>n===i?cada?l==='es'?`${m[1]} ${m[2]} a ${m[3]} cada una`:`${m[1]} ${m[2]} at ${m[3]} each`:`${m[2]} ${m[3]}`:n===j?'':x),falta:null,respondio:j===xs.length-1,j};
}
/** The lines of the quote with that question answered: for its text. */
export const conCadaUna=(xs:readonly string[],l:L):readonly string[]=>{const c=cadaOTodo(xs,l);return c&&!c.falta?c.xs:xs;};
