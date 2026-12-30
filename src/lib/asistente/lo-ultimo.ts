import {pideDecirle,pideOtroTono} from '@/lib/asistente/otra-carta';
import {YA_SIN_MAS} from '@/lib/asistente/sin-cupo';
import {preguntaDelDocumento,SALIDA,SALUD} from '@/lib/asistente/documento-en-curso';

/**
 * THE LAST THING THEY TOLD (27-Dec-2026, round 72). With a slow model the letter came out without what the last message said, and nobody was told. Here the
 * last message is compared, part by part, with the text that goes out: a part with none of its words in it is named, to be added by hand. And when the
 * reading did not come, the text of before is given again with that part, in place of starting over. Pure.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/\s+/g,' ').trim();
/** Words that say nothing of the fact: «también trabajé…» is in any resume. */
const VACIA=/^(?:tambien|ademas|tengo|tenia|tuve|puedo|podria|quiero|trabaj\w*|para|pero|como|desde|hasta|donde|cuando|porque|entonces|bueno|ahora|este|esta|esto|eso|unos|unas|todo|toda|todos|todas|solo|algo|anos?|anitos|mes|meses|work\w*|also|have|had|with|that|this|then|well|just|some|from|been|years?|yrs?|months?|there|they|them|really|about|would|could|like|want|mae|diay)$/;
/** It asks for the text, takes something out or doubts: not one more fact. */
const NO_ES_DATO=/\b(?:keep (?:her|him|them)|que siga|texto?|show me|let me see|como queda\w*|version|resumen|carta|curricul\w*|cv|letter|resume|summary|escrib\w*|write|dem[ea]\w*|hag\w*|pong\w*|put|say|copi\w*|copy|quit\w*|borr\w*|saque\w*|remove|delete|take out|cambi\w*|change|gracias|thanks?|perdon|sorry|me equivoque|my mistake|ahi sigo|por escrito|dar (?:el )?permiso|listo|ready|creo|think|guess|maybe|quizas?|tal vez|no (?:se|estoy segur\w*|recuerdo|me acuerdo)|not sure|dont (?:know|remember)|traduc\w*|translat\w*|(?:ahora|now) (?:en|in)|mas (?:cort\w*|larg\w*|formal|bonit\w*)|(?:shorter|longer|formal|nicer|better)|ya (?:le )?dije|already told|stop asking|just (?:do|finish|write) it|(?:tantas|tiempo (?:de|para)(?: tantas)?) preguntas|yo que voy a saber)\b|^(?:(?:ok|just|please) )*(?:finish|wrap)\b|^(?:(?:y|and) )?(?:en|in) (?:ingles|english|espanol|spanish)$/;
/** «Redácteme un mensaje», «message for her»: with the words of the asking taken out, nothing is left. */
const DEL_PEDIDO=/^(?:redact\w*|mensaj\w*|messages?|textit?o?|text|cobr(?:o|ele|arle)|recordatorio|reminder|reclam(?:o|ele|arle)|complaint|quej(?:a|ese)|disculpa|apology|not(?:a|ita|e)|aviso|mand[ea]\w*|envi[ea]\w*|send|ayud\w*|help|favor|porfa\w*|please|pls|short|tarjeta|card|respuesta|reply|answer|ella|ellos|esa|ese|persona|person|para|ser|sea|suen\w*|sound\w*|make|write|something|bit|little|poquito|tono|tone)$/,DESTINATARIO=/\b(?:para|a|al|to|for|del?) (?:(?:mi|la|el|al|my|the|our|un|una|a) )?[a-z]+$/;
const SOLO_PIDE=(p:string):boolean=>{const pide=(x:string)=>x.split(/[^a-z0-9]+/).some(w=>DEL_PEDIDO.test(w)&&w.length>3),t=pide(p)?p.replace(DESTINATARIO,''):p;return pide(p)&&t.split(/[^a-z0-9]+/).filter(w=>w.length>3).every(w=>DEL_PEDIDO.test(w));};
/** «Eso es todo», «that's all», «ármelo»: they are closing, not telling (round 122). */
const CIERRA=/^(?:(?:ok|okay|bueno|y|and|ya|diay|di|mae|pues) )*(?:thats (?:all|it|everything|my stuff|what i got|all i(?:ve)? (?:got|have))|(?:eso |ya )?(?:es|seria) todo|eso (?:es|seria)|no (?:hay|tengo) (?:nada )?mas(?: (?:que|q|para|pa) \w+)?|arm(?:e|a)(?:me)?l[oa])(?: ya)?[.!]*$/;
const NEGADO=/^(?:(?:y|pero|and|but|yo|i) )*(?:no|nunca|jamas|never|dont|didnt|cant|cannot|wont|sin)\b/;
const palabras=(t:string)=>t.split(/[^a-z0-9]+/).filter(w=>/^\d+$/.test(w)||w.length>3&&!VACIA.test(w)).map(w=>/^\d+$/.test(w)?w:w.slice(0,4));
const esIngles=(t:string)=>(t.match(/\b(?:the|and|i|am|of|with|my|in|for)\b/g)??[]).length>(t.match(/\b(?:el|la|de|en|y|con|mi|para|una?|que)\b/g)??[]).length;
/** The parts of the last message that are not in `texto`, as they wrote them. */
export function sinPoner(texto:string,ultimo:string):string[]{
 const t=llano(texto),suyas=new Set(palabras(t)),u=llano(ultimo);if(!t||ultimo.length>400||/[?¿]/.test(ultimo))return [];
 // Another language: the words cannot be compared.
 if(u.split(' ').length>3&&esIngles(u)!==esIngles(t))return [];
 const partes=ultimo.split(/[,;\n]+|(?<!\b(?:mr|mrs|ms|dr|dra|sr|sra|srta|lic|ing|prof|st))\.(?=\s|$)|\s(?:y(?! medi[oa]\b)|and(?! a half\b)|pero|but)\s/i).map(x=>x.replace(/["“”«»]/g,'').replace(/\s+/g,' ').trim()).filter(Boolean),faltan=partes.filter(x=>{
  const p=llano(x),ws=palabras(p);return ws.length>0&&!(preguntaDelDocumento(x)&&!/^(?:i )?can (?:start|begin|work|travel|do|cover)\b/.test(p))&&!pideDecirle(x)&&!pideOtroTono(x)&&!SOLO_PIDE(p)&&!CIERRA.test(p)&&!YA_SIN_MAS.test(p)&&!NO_ES_DATO.test(p)&&!NEGADO.test(p)&&!SALUD.test(p)&&!SALIDA.test(p)&&!ws.some(w=>suyas.has(w));
 });
 /* «Tengo el curso pero se me venció»: all of it, as they wrote it. */return faltan.length>1&&faltan.length===partes.length&&ultimo.length<=160?[ultimo.replace(/["“”«»]/g,'').replace(/\s+/g,' ').trim()]:faltan.slice(0,3);
}
const citas=(xs:readonly string[],l:L)=>xs.map(x=>`"${x}"`).join(l==='es'?' y ':' and ');
/** Under the text: what it does not have. */
export const avisoSinPoner=(xs:readonly string[],l:L):string=>!xs.length?'':l==='es'?`No puse esto último que me contó: ${citas(xs,l)}. Si va en el texto, agréguelo usted al copiarlo.`:`I did not put in this last thing you told me: ${citas(xs,l)}. If it goes in the text, add it yourself when you copy it.`;
/** The text to copy of an answer; null if it has none, or it came cut. */
export const textoDado=(dicho:string):string|null=>/:\n"([^"]{20,})"/.exec(dicho)?.[1]??null;
/** «No, perdón, fueron 95 mil», and the text of before said 85: the new amount goes in it when there is only one in each; if not, it is told. */
const CORRIGE=/\b(?:perdon|digo|mentira|me equivoque|sorry|actually|i meant?|wait|en realidad)\b|^(?:ah |ay |oh )?no\b/,MONTO=/[₡$] ?\d[\d.,]*\d|\b\d[\d.,]*(?: ?mil\b| ?colones\b| ?dollars\b| ?d[oó]lares\b)/gi;
function conMontoNuevo(texto:string,ultimo:string):string|null{
 if(!CORRIGE.test(llano(ultimo)))return null;const viejos=texto.match(MONTO)??[],nuevos=ultimo.match(MONTO)??[];return viejos.length===1&&nuevos.length===1&&viejos[0]!==nuevos[0]?texto.replace(viejos[0]!,nuevos[0]!):null;
}
/** The reading did not come: the text of before, with what is missing from it. null = there was no text, or the last message has nothing to add. */
export function conLoDeAntes(previo:string,ultimo:string,l:L):string|null{
 /* Twice in a row: what was missing before is still missing. */const dado=textoDado(previo),texto=dado&&(conMontoNuevo(dado,ultimo)??dado),antes=esDeAntes(previo)?[...previo.split(/[;.] (?:Este es el texto|This is the text)/)[0]!.matchAll(/"([^"]+)"/g)].map(m=>m[1]!):[],nuevas=texto?sinPoner(texto,ultimo):[],xs=[...new Set([...antes,...nuevas])].slice(-4);if(!texto||!nuevas.length&&texto===dado)return null;
 if(!xs.length)return l==='es'?`Puede copiar este texto, ya con el cambio:\n"${texto}"`:`You can copy this text, with the change in it:\n"${texto}"`;
 return l==='es'?`No alcancé a poner lo último que me contó: ${citas(xs,l)}. Este es el texto que ya tenía; agréguele eso al copiarlo, o escríbame "escríbalo" y lo intento otra vez:\n"${texto}"`:`I did not get to put in the last thing you told me: ${citas(xs,l)}. This is the text I already had; add that when you copy it, or tell me "write it" and I try again:\n"${texto}"`;
}
export const esDeAntes=(d:string):boolean=>/^(?:No alcancé a poner lo último|I did not get to put in the last thing)/.test(d);
