/**
 * WITH NO MODEL (round 112): a message to somebody told in English, a reference letter and a receipt told in pieces. They ended in «I did not quite
 * get that» or in a list of plumbers. Only what they said goes in the text; anything that is not clearly one of these = null. Pure.
 */
import {enCifras} from '@/lib/asistente/documento-y-montos';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {DE_OTRO_TEMA} from '@/lib/asistente/otra-carta';

type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').trim();
const may=(x:string)=>x.charAt(0).toUpperCase()+x.slice(1);
const punto=(x:string)=>/[.!?]$/.test(x)?x:`${x}.`;

// ---- A message in English.
const NOMBRE="((?:Mrs?\\.? |Ms\\.? |Dr\\.? )?\\p{Lu}[\\p{L}'’]+(?: \\p{Lu}\\p{Ll}+)?)";
const ABRE_MSJ=new RegExp(`^\\s*(?:[Pp]lease |[Cc]an you |[Cc]ould you )?(?:(?:[Ww]rite|[Ss]end|[Dd]raft)(?: me)? (?:a |an )?(?:short )?(?:message|text|note) (?:to|for)|[Tt]ext|[Tt]ell|[Mm]essage) (?:my (?:client|customer|boss|tenant|landlord|neighbou?r) )?${NOMBRE},? (?:(?:that|saying|to say)(?: that)? )?((?:[Ii]\\b|[Ii]['’]|[Tt]he |[Ww]e\\b|[Mm]y |[Yy]our?\\b|[Ii]t |[Tt]here |[Ss]?[Hh]e ).+)$`,'u');
const RESPONDE=/^\s*(?:please )?(?:help me )?(?:reply|answer|respond) (?:to )?(?:a|my|the) (?:client|customer)\s*:\s*((?:i|we)\b.+?)(?:,\s*(?:and )?offer (.+?))?[.!]?\s*$/i;
/** What is said of the person who reads it, said to them; with anything else in third person, it is not written. */
function aElla(x:string):string|null{
 const t=x.replace(/\b(?:s?he) owes\b/gi,'you owe').replace(/\b(?:s?he) has\b/gi,'you have').replace(/\b(?:s?he) paid\b/gi,'you paid');
 return /\b(?:s?he|him|her|his|hers)\b/i.test(t)?null:t;
}
const DIAS=/\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tonight|tomorrow)\b/i;
/** A change to the message before; null = not one. */
function cambia(cuerpo:string,x:string):string|null{
 const t=x.trim().replace(/[.!]+$/,'');
 let m=/^(?:please )?change (.+?) to (.+)$/i.exec(t);
 if(m)return cuerpo.toLowerCase().includes(m[1]!.toLowerCase())?cuerpo.replace(new RegExp(m[1]!.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i'),m[2]!):null;
 m=/^(?:no,? )?(?:make it|say) (\d+)$/i.exec(t);if(m)return (cuerpo.match(/\d[\d,.]*/g)??[]).length===1?cuerpo.replace(/\d[\d,.]*\d|\d/,m[1]!):null;
 m=/^(?:no,? )?(?:say|make it) (\p{L}+)(?: instead)?$/iu.exec(t);if(m)return DIAS.test(m[1]!)&&DIAS.test(cuerpo)?cuerpo.replace(DIAS,may(m[1]!.toLowerCase())):null;
 if(/^(?:please )?(?:dont|don't|do not) (?:mention|include|put|say) (?:the )?(?:amount|price|money)$|^(?:remove|take out|delete) the (?:part about the )?(?:amount|price|money)(?: part)?$/i.test(t)){
  const partes=cuerpo.split(/(?<=[.!?])\s+|,?\s+and\s+(?=(?:you|i|we|the)\b)/i),quedan=partes.filter(p=>!/\d.*(?:colones|dollars?)|[$₡]\s?\d|\b(?:owe|money|amount|price|cost)\w*\b/i.test(p));
  return quedan.length&&quedan.length<partes.length?quedan.map(punto).join(' '):null;
 }
 m=/^(?:also )?add (?:that )?((?:i|we|the|my|you|it)\b.+)$/i.exec(t);if(m){const y=aElla(m[1]!);return y?`${punto(cuerpo)} ${punto(may(y))}`:null;}
 return null;
}
export function recadoEnIngles(dichos:readonly string[],l:L):string|null{
 if(l!=='en')return null;
 const xs=dichos.slice(-8),i=xs.findLastIndex(x=>ABRE_MSJ.test(x)||RESPONDE.test(x));if(i<0)return null;
 const a=ABRE_MSJ.exec(xs[i]!),r=a?null:RESPONDE.exec(xs[i]!),dicho=a?aElla(a[2]!):r![2]?`${r![1]}. Could we do it ${r![2]} instead?`:r![1]!;if(!dicho)return null;
 let cuerpo=punto(may(dicho.trim()).replace(/\bi\b/g,'I'));
 for(const x of xs.slice(i+1)){const y=cambia(cuerpo,x);if(!y)return null;cuerpo=punto(y);}
 return `Here is your message, ready to copy:\nHi ${a?a[1]:'[name]'},\n${cuerpo}`;
}

// ---- A reference letter, in pieces.
const ABRE_CARTA=/(?:[Cc]arta de (?:recomendaci[oó]n|trabajo|referencia)|(?:[Rr]ecommendation|[Rr]eference) letter|[Cc]arta) (?:para|for) (?:mi (?:ayudante|empleada|empleado) |my (?:helper|employee) )?(\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+)?)(?:,\s*(.+?))?[.!]?\s*$/u;
const DE_RECOMENDAR=/\b(?:recomendaci[oó]n|referencia|recommendation|reference|carta de trabajo)\b/i;
/** Only what plainly tells of the person or their work goes in the letter: an order about the text is not a fact. */
const DATO=/^(?:(?:y|and|ademas|also|tambien) )?(?:(?:el|ella|he|she) )?(?:(?:siempre|nunca|muy|always|never|really) )?(?:trabaj\w+|me ayud\w+|ayud\w+|limpi\w+|cocin\w+|cuid\w+|hacia|hace|llega\w*|cumpl\w+|es (?!todo\b|para\b|eso\b|asi\b|suficiente\b)|era |fue |ha |worked|works|helped|cleaned|cooked|arrives|arrived|is (?!that\b|it\b|this\b)|was |has )/;
const CIERRA=/^(?:(?:ok|okay|si|yes|bueno) )?(?:asi esta bien|esta bien|listo|mandemela(?: asi)?|damela(?: asi)?|eso es todo|asi|thats fine|thats all|that is all|looks good|send it(?: like that)?)$/;
const SIN=/^(?:y |and )?(?:no (?:le )?pong\w*|no incluya|sin|dont (?:put|mention|include)|do not (?:put|mention|include)|leave out)\b/;
export function cartaDeReferencia(dichos:readonly string[],l:L):string|null{
 const xs=dichos.slice(-8),i=xs.findLastIndex(x=>ABRE_CARTA.test(x)&&DE_RECOMENDAR.test(x));if(i<0||i===xs.length-1)return null;
 const [,dado,primero]=ABRE_CARTA.exec(xs[i]!)!;let nombre=dado!;const datos=primero&&DATO.test(llano(primero))?[primero]:[],fuera:string[]=[];
 for(const x of xs.slice(i+1)){
  const t=llano(x).replace(/[.!]+$/,'');
  /* «Se llama Laura Solano, no Solís»: the name, put right. Any other correction is not for here. */
  const otro=/^(?:(?:no|perd[oó]n),? )?(?:se llama|(?:her|his) name is) (\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+)?)(?:,? (?:no|not) .+?)?[.!]?$/iu.exec(x.trim())?.[1];if(otro){nombre=otro;continue;}
  if(/^(?:no\b|perdon|mejor|quite|cambi\w*|corrij\w*|actually|change|remove|sorry|not\b)/.test(t)&&!SIN.test(t))return null;
  if(SIN.test(t)){fuera.push(t.replace(SIN,'').replace(/^ (?:el |la |the |cuanto |how )?/,'').trim());continue;}
  if(CIERRA.test(t.replace(/,/g,'')))continue;
  const dicho=x.trim().replace(/^(?:ponga|agregue|diga|add|say|put)(?:le)? (?:que |that )/i,'').replace(/[.!]+$/,'');
  if(/[?¿]/.test(x)||DE_OTRO_TEMA.test(t)||!DATO.test(llano(dicho)))return null;
  datos.push(dicho);
 }
 if(!datos.length)return null;
 const quedan=datos.filter(d=>!fuera.some(f=>f.length>3&&llano(d).includes(f.split(' ')[0]!))),cuerpo=quedan.map(d=>punto(may(d))).join(' '),es=l==='es';
 return [es?'Puede copiar esta carta. Lleva solo lo que me contó; cambie lo que va entre corchetes:':'You can copy this letter. It has only what you told me; change what is in brackets:',
  es?'A quien corresponda:':'To whom it may concern:',`${es?'Recomiendo a':'I recommend'} ${nombre}. ${cuerpo}`,es?'[Su nombre]\n[Su teléfono]\n[Fecha]':'[Your name]\n[Your phone]\n[Date]'].join('\n');
}

// ---- A receipt.
const ABRE_RECIBO=/^\s*(?:(?:h[aá]game|hacer|necesito|ocupo|make|write|i need)(?: me)? )?(?:un |a )?(?:recibo|receipt) (?:de|por|for) .*?\d/i;
const DE=/(?:a nombre de|recib[ií] de|\bfrom) (\p{Lu}\p{L}+(?: \p{Lu}\p{L}+){0,3})/u;
export function recibo(dichos:readonly string[],l:L):string|null{
 const xs=dichos.slice(-6),i=xs.findLastIndex(x=>ABRE_RECIBO.test(x));if(i<0)return null;
 const x=xs[i]!,n=numerosDichos(x),de=DE.exec(x),por=/(?:\bpor|\bfor) ([\p{L}][\p{L} ]{2,60}?)[.!]?\s*$/u.exec(x.replace(de?.[0]??'\0',''))?.[1];
 if(n.length!==1||!de||!por)return null;
 let v=n[0]!.valores[0]!,nota='';const usd=/\$|\b(?:dollars?|d[oó]lares|usd)\b/i.test(x),es=l==='es',m=(y:number)=>enCifras(y,usd,l);
 /* With no currency, a small number is not taken for colones. */if(!usd&&v<500)return null;
 for(const y of xs.slice(i+1)){
  const t=llano(y).replace(/[.!]+$/,''),c=/^(?:no,? )?(?:change it to|make it|it was|fueron|era[n]?|cambielo a|mejor) (\d[\d.,]*(?: ?(?:mil|k))?)(?: (?:colones|dollars?|d[oó]lares))?$/.exec(t);
  if(c){v=numerosDichos(c[1]!)[0]!.valores[0]!;if(v<(usd?10:500))return null;nota='';continue;}
  if(/^(?:(?:ya|solo|me) )*(?:pago|dio|paid)(?: me)? (?:la mitad|half)$/.test(t)){nota=es?`Es la mitad de ${m(v)}; queda pendiente ${m(v/2)}.`:`It is half of ${m(v)}; ${m(v/2)} is still due.`;v/=2;continue;}
  return null;
 }
 return [es?'Puede copiar este recibo. Lleva solo lo que me contó; cambie lo que va entre corchetes:':'You can copy this receipt. It has only what you told me; change what is in brackets:',
  es?`Recibí de ${de[1]} la suma de ${m(v)} por ${por}.`:`Received from ${de[1]} the sum of ${m(v)} for ${por}.`,...(nota?[nota]:[]),es?'Fecha: [fecha]\nFirma: [su nombre]':'Date: [date]\nSigned: [your name]'].join('\n');
}
