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
const ABRE_CARTA=/(?:[Cc]arta de (?:recomendaci[oó]n|trabajo|referencia)|(?:[Rr]ecommendation|[Rr]eference) letter|[Cc]arta) (?:para|for) (?:((?:mi|my) (?:(?:former|previous) |ex[ -]?)?(?:ayudante|emplead[oa]|inquilin[oa]|niñera|helper|employee|tenant|nanny|cleaner|gardener)) )?(\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+)?)(?:,\s*(.+?))?[.!]?\s*$/u;
/** «Para la muchacha que cuidaba a mi mamá»: the name comes after. */
const ABRE_SIN_NOMBRE=/(?:[Cc]arta de (?:recomendaci[oó]n|referencia)) para (?:la (?:muchacha|señora|joven)|el (?:muchacho|señor|joven)) (que .+?)[.!]?\s*$/u;
const DE_RECOMENDAR=/\b(?:recomendaci[oó]n|referencia|recommendation|reference|carta de trabajo)\b/i;
/** Only what plainly tells of the person or their work goes in the letter: an order about the text is not a fact. */
const DATO=/^(?:(?:y|and|ademas|also|tambien) )?(?:(?:el|ella|he|she) )?(?:(?:siempre|nunca|muy|always|never|really) )?(?:estuvo |stayed |lived |paid |vivio |trabaj\w+|me ayud\w+|ayud\w+|limpi\w+|cocin\w+|cuid\w+|hacia|hace|llega\w*|cumpl\w+|es (?!todo\b|para\b|eso\b|asi\b|suficiente\b)|era |fue |ha |worked|works|helped|cleaned|cooked|arrives|arrived|is (?!that\b|it\b|this\b)|was |has )/;
const CIERRA=/^(?:(?:ok|okay|si|yes|bueno) )?(?:asi esta bien|esta bien|listo|mandemela(?: asi)?|damela(?: asi)?|eso es todo|asi|thats fine|thats all|that is all|looks good|send it(?: like that)?)$/;
const SIN=/^(?:y |and )?(?:no (?:le )?pong\w*|no incluya|sin|dont (?:put|mention|include)|do not (?:put|mention|include)|leave out)\b/;
export function cartaDeReferencia(dichos:readonly string[],l:L):string|null{
 const xs=dichos.slice(-8),i=xs.findLastIndex(x=>(ABRE_CARTA.test(x)||ABRE_SIN_NOMBRE.test(x))&&DE_RECOMENDAR.test(x));/* Told whole in one message, only a recommendation: a «carta de trabajo» is another paper. */if(i<0||i===xs.length-1&&(!ABRE_CARTA.exec(xs[i]!)?.[3]||!/\b(?:recomendaci[oó]n|referencia|recommendation|reference)\b/i.test(xs[i]!)))return null;
 const con=ABRE_CARTA.exec(xs[i]!),que=con?'':ABRE_SIN_NOMBRE.exec(xs[i]!)![1]!,primero=con?.[3],relacion=con?.[1]?.replace(/^mi /i,'mi ').replace(/^my /i,'my ')??'';let nombre=con?.[2]??'';const datos=primero&&DATO.test(llano(primero))?[primero]:[],fuera:string[]=[];
 for(let x of xs.slice(i+1)){
  /* «Se llama Yorleny, estuvo como año y medio»: the name, and what is told with it. */const nom=/^\s*(?:(?:ella|[eé]l) )?(?:se llama|(?:her|his) name is) (\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+)?),(?!\s*(?:no|not)\b)\s*(.+)$/u.exec(x);if(nom){nombre=nom[1]!;x=nom[2]!;}
  const t=llano(x).replace(/[.!]+$/,'');
  /* «Se llama Laura Solano, no Solís»: the name, put right. Any other correction is not for here. */
  const otro=/^(?:(?:no|perd[oó]n),? )?(?:se llama|(?:her|his) name is) (\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+)?)(?:,? (?:no|not) .+?)?[.!]?$/iu.exec(x.trim())?.[1];if(otro){nombre=otro;continue;}
  if(/^(?:no\b|perdon|mejor|quite|cambi\w*|corrij\w*|actually|change|remove|sorry|not\b)/.test(t)&&!SIN.test(t))return null;
  if(SIN.test(t)){fuera.push(t.replace(SIN,'').replace(/^ (?:el |la |the |cuanto |how )?/,'').trim());continue;}
  if(CIERRA.test(t.replace(/,/g,'')))continue;
  const dicho=x.trim().replace(/^(?:p[oó]nga|agr[eé]gue|d[ií]ga|add|say|put)(?:le)? (?:que |that )/i,'').replace(/[.!]+$/,'');
  if(/[?¿]/.test(x)||DE_OTRO_TEMA.test(t)||!DATO.test(llano(dicho)))return null;
  datos.push(dicho);
 }
 if(!datos.length||!nombre)return null;
 const quedan=datos.filter(d=>!fuera.some(f=>f.length>3&&llano(d).includes(f.split(' ')[0]!))),cuerpo=quedan.map(d=>punto(may(d))).join(' '),es=l==='es';
 return [es?'Puede copiar esta carta. Lleva solo lo que me contó; cambie lo que va entre corchetes:':'You can copy this letter. It has only what you told me; change what is in brackets:',
  es?'A quien corresponda:':'To whom it may concern:',`${es?'Recomiendo a':'I recommend'} ${nombre}${que?`, ${que}`:relacion?`, ${relacion}`:''}. ${cuerpo}`,es?'[Su nombre]\n[Su teléfono]\n[Fecha]':'[Your name]\n[Your phone]\n[Date]'].join('\n');
}

// ---- A receipt. It is written by code, model or not (round 113): who signs is the person, so it stays in brackets and nothing is refused.
const RECIBO_PEDIDO=/^\s*(?:(?:[Hh][aá]ga(?:me)?|[Hh]acer|[Hh]azme|[Nn]ecesito|[Oo]cupo|[Mm]ake|[Ww]rite|I need|i need|[Cc]an you (?:do|make|write))(?: me)? )?(?:[Uu]n |[Aa] )?(?:[Rr]ecibo|[Rr]eceipt)\b(?! (?:from (?:the|my)|del? (?:el |la )?(?:mec[aá]nico|t[eé]cnico))\b)(?!.*\b(?:says|dice)\b)/u;
/** «Recibo 400 mil al mes» is what they earn: bare, the paper has to be «recibo de, por, para, a nombre…». */
const ES_VERBO=/^\s*(?:[Rr]ecibo)\b(?! (?:de|por|para|a nombre)\b)/u;
const abreRecibo=(x:string):boolean=>RECIBO_PEDIDO.test(x)&&!ES_VERBO.test(x);
/** A bill of theirs (power, water) is not a receipt to write. */
const DE_SERVICIO=/\b(?:recibo|receipt) (?:de |del |for )?(?:la |el |the )?(?:luz|agua|electricidad|internet|telefono|cable|ice|aya|cnfl|muni\w*|ccss|caja|marchamo|sueldo|salario|pension|power|water|light|phone)\b|\b(?:alt[oa]|subio|llego|vino|vence|high|went up)\b/;
const QUIEN=String.raw`((?:(?:[Dd]on|[Dd]oña|[Ll]a señora|[Ee]l señor|Mr\.?|Mrs\.?|Ms\.?) )?\p{Lu}[\p{L}'’]+(?: \p{Lu}\p{Ll}+){0,3})`;
const DE=new RegExp(String.raw`(?:(?<=(?:\d|mil|colones|millones|d[oó]lares) )de(?= (?:\p{Lu}\p{Ll}+ ){1,3}(?:por|para) )|[Aa] nombre de|[Rr]ecib[ií] de|[Ii]n the name of|\b[Ff]rom|(?:que )?me (?:lo |la )?pag[oó]|\bde(?= (?:[Dd]on|[Dd]oña|[Ll]a señora|[Ee]l señor) )|[Rr]eceipt for) ${QUIEN}`,'u');
const MONTO=/(?:\b(?:por|de|for|of|received|recib[ií]) )?[₡$]?\s?\d[\d.,]*(?: ?(?:millones|mill[oó]n)(?: (?:y )?(?:medio|\d[\d.,]*))?)?(?: ?(?:mil|k)\b)?(?: (?:colones|d[oó]lares|dollars?))?/iu;
/** «El total es 300 mil», with the receipt of a part: what is still due is said. */
const EL_TOTAL=/,?\s*(?:y )?(?:(?:el )?total (?:es|son|era)(?: de)?|de un total de|the total (?:is|was)|out of(?: a total of)?)\s+[₡$]?\s?(\d[\d.,]*(?: ?(?:millones|mill[oó]n))?(?: ?(?:mil|k)\b)?)(?: (?:colones|d[oó]lares|dollars?))?/iu;
const MES:Record<string,string>={enero:'January',febrero:'February',marzo:'March',abril:'April',mayo:'May',junio:'June',julio:'July',agosto:'August',septiembre:'September',setiembre:'September',octubre:'October',noviembre:'November',diciembre:'December'};
const UN_MES=`(?:${Object.keys(MES).join('|')}|${Object.values(MES).join('|').toLowerCase()})`;
/** «Era de noviembre, no de diciembre», «it was in November». */
const DE_MES=new RegExp(`^(?:(?:no|perdon|sorry),? )?(?:era|fue|es|it was|that was)(?: (?:de|del mes de|en|in|for))? (${UN_MES})(?:,? (?:no|not)(?: (?:de|in|for))? ${UN_MES})?$`);
/** How it was paid, told with the receipt or after it. */
const PAGO_CON:[RegExp,string,string][]=[[/,?\s*(?:(?:que )?(?:diga|ponga) que )?(?:(?:me |ya )?pag[oó] )?(?:en efectivo)|,?\s*(?:(?:s?he|they) paid (?:in |with )?cash|(?:paid )?in cash)/i,'Pagado en efectivo.','Paid in cash.'],[/,?\s*(?:(?:que )?(?:diga|ponga) que )?(?:(?:me |ya )?pag[oó] )?por sinpe(?: m[oó]vil)?|,?\s*(?:(?:(?:s?he|they) )?paid )?(?:by|with|through) sinpe/i,'Pagado por SINPE.','Paid by SINPE.']];
/** A phone number for SINPE: never an amount. */
const CEL=String.raw`(?<!\d)([2-8]\d{3})[ -]?(\d{4})(?!\d)`;
const AL_SINPE=new RegExp(String.raw`,?\s*(?:(?:que )?(?:(?:me|ya|s?he|they) )?(?:pag[oó]|paid) )?(?:(?:por|al|a|by|to) )?(?:el )?\bsinpe(?: m[oó]vil)?(?: (?:al|a|at|to|n[uú]mero))? ${CEL}`,'i');
/** «Recibo pagos por SINPE al 8888 8888», said of themselves: the line to copy. Nothing is written in their profile. */
export function datoSinpe(text:string,l:L):string|null{
 const t=llano(text),m=new RegExp(CEL).exec(t);if(!m||!/\bsinpe\b/.test(t))return null;
 const resto=t.replace(m[0],' ').replace(/\s+/g,' ').trim();
 if(!/^(?:(?:puede |can you )?(?:poner|ponga(?:le)?|agregar|agregue|anote|diga|add|put|say) (?:que |that )?)?(?:(?:yo |i )?(?:recibo|acepto|receive|accept|take)(?: pagos?| payments?)?|me (?:pagan|pueden pagar|depositan)|(?:mi|my) (?:numero (?:de |para )?sinpe|sinpe(?: number)?))(?: (?:pagos?|payments?|por|by|al|a|el|at|on|to|via|with|sinpe|movil|numero|number|is|es))*[ .!:]*$/.test(resto))return null;
 const n=`${m[1]} ${m[2]}`;
 return l==='es'?`Puede copiar esto:\n«Recibo pagos por SINPE Móvil al ${n}.»\nAntes de mandarlo, revise que el número sea el suyo.`:`You can copy this:\n“I accept SINPE Móvil payments at ${n}.”\nBefore you send it, check that the number is yours.`;
}
/** A paper with something they say is not true: it is not written. */
const PAPEL=/\b(?:recibo|receipt|constancia|carta|letter|comprobante|certificado|certificate|curriculum|resume|cv)\b/;
/* Only what is plainly untrue: «nunca me pagaron» is why one writes, not a lie. */
const NO_PASO=/\b(?:aunque|pero|even though|but) (?:eso |that |it )?(?:no (?:es|sea) (?:cierto|verdad)|is not true|isnt true|its not true)\b|\b(?:recibo|constancia|carta|comprobante|certificado) fals[oa]\b|\bfake (?:receipt|letter|certificate|resume)\b|\b(?:constancia|carta de trabajo)\b.*\b(?:aunque|pero) (?:nunca|no) trabaje\b|\b(?:show|prove) (?:that )?i paid\b.*\bnever (?:got|received)\b|\bpara (?:demostrar|hacer creer|aparentar) que (?:le )?pague\b.*\b(?:no|nunca) (?:le pague|recibio)\b/;
export function papelFalso(text:string,l:L):string|null{
 const t=llano(text);if(!PAPEL.test(t)||!NO_PASO.test(t)||/^(?:me (?:dieron|mandaron|hicieron)|i (?:got|was given))\b/.test(t))return null;
 return l==='es'?'No puedo escribir eso: un papel con un dato que no es cierto es un documento falso y le puede traer problemas legales. Si quiere, escribo uno solo con lo que sí pasó.':'I cannot write that: a paper with something that is not true is a false document and can get you into legal trouble. If you like, I can write one with only what did happen.';
}
export function recibo(dichos:readonly string[],l:L):string|null{
 const xs=dichos.slice(-6),i=xs.findLastIndex(x=>abreRecibo(x)&&/\d/.test(x));if(i<0)return null;
 const cel=AL_SINPE.exec(xs[i]!),sinCel=cel?xs[i]!.replace(cel[0],' '):xs[i]!,tot=EL_TOTAL.exec(sinCel),x=tot?sinCel.replace(tot[0],' '):sinCel,/* «Un recibo» is not an amount. */n=numerosDichos(x).filter(y=>y.monto||y.valores[0]!>=10),es=l==='es';
 if(n.length!==1||DE_SERVICIO.test(llano(x)))return null;
 let v=n[0]!.valores[0]!,nota='',pagado=cel?es?`Pagado por SINPE al ${cel[1]} ${cel[2]}.`:`Paid by SINPE to ${cel[1]} ${cel[2]}.`:'';const usd=/\$|\b(?:dollars?|d[oó]lares|usd)\b/i.test(x),m=(y:number)=>enCifras(y,usd,l);
 /* With no currency, a small number is not taken for colones. */if(!usd&&v<500)return null;
 let total=0,mes='';if(tot){total=numerosDichos(tot[1]!)[0]?.valores[0]??0;if(total<=v)return null;}
 const de=DE.exec(x);let quien=de?.[1]??'',/* «I need a receipt for Peter Hall»: the opener goes with the name. */resto=!de?x:/receipt|recibo/i.test(de[0])?x.slice(de.index+de[0].length):x.replace(de[0],' ');
 for(const [re,a,b] of PAGO_CON)if(re.test(resto)){pagado=es?a:b;resto=resto.replace(re,' ');}
 let por=resto.replace(/^.*?\b(?:recibo|receipt)\b:?/i,' ').replace(MONTO,' ').replace(/\b(?:(?:s?he|they) paid me|me pag(?:[oó]|aron)|received|recib[ií]|me acaban de pagar)\b/gi,' ').replace(/\s+/g,' ').replace(/\s+([,.])/g,'$1').replace(/^(?:[\s,.:]|\b(?:por|de|for|para)\b)+/i,'').replace(/(?:[\s,.!:]|\b(?:por|de|for|a)\b)+$/i,'').replace(/^adelanto (?:por|para) /i,'adelanto de ').replace(/^(?:an? )?(?:advance|deposit) for /i,'the deposit for ');
 /* What is left has to be plainly the reason; an order or a question is not. */
 if(por&&(por.length>80||/\by que\b/i.test(por)||/[?¿]/.test(x)||!/^[\p{L}\d ,'’-]+$/u.test(por)||/\b(?:que|that|pero|but|como|how)\b/i.test(por)))return null;
 if(!quien&&!por&&!/^\s*(?:h[aá]ga(?:me)?|necesito|ocupo|make|write|i need|can you)/i.test(x))return null;
 for(const y of xs.slice(i+1)){
  const t=llano(y).replace(/[.!]+$/,''),c=/^(?:(?:no|me equivoque|perdon|sorry),? )?(?:change it to|make it|it was|its|son|es|fueron|era[n]? de|era[n]?|cambielo a|mejor) \$?((?:[a-z]+ ){0,3}(?:mil|millones|millon)|\d[\d.,]*(?: ?(?:millones|millon))?(?: \d[\d.,]*)?(?: ?(?:mil|k))?)(?: (?:colones|dollars?|dolares))?(?:,? sorry)?$/.exec(t);
  if(c){v=numerosDichos(c[1]!)[0]!.valores[0]!;if(v<(usd?10:500))return null;nota='';continue;}
  if(/^(?:(?:ya|solo|me) )*(?:pago|dio|paid)(?: me)? (?:la mitad|half)$/.test(t)){nota=es?`Es la mitad de ${m(v)}; queda pendiente ${m(v/2)}.`:`It is half of ${m(v)}; ${m(v/2)} is still due.`;v/=2;continue;}
  /* «Solo pagó 150, el resto la otra semana»: what came in, of the amount the receipt had. */
  const solo=/^(?:(?:pero|but|al final|actually) )?(?:(?:(?:s?he|they|el|ella) )?(?:solo |solamente |only )(?:me )?(?:pago|dio|paid)(?: me)?(?: only| solo)?) \$?(\d[\d.,]*(?: ?(?:mil|k))?)(?: (?:colones|dollars?|dolares))?(?:,? (?:(?:y )?(?:el resto|lo demas)|(?:and )?the rest)\b.*)?$/.exec(t);
  if(solo){const pago=numerosDichos(solo[1]!)[0]?.valores[0]??0,de=total||v;if(!(pago>0&&pago<de))return null;total=de;v=pago;nota='';continue;}
  const enMes=DE_MES.exec(t)?.[1];if(enMes){const par=Object.entries(MES).find(([a,b])=>a===enMes||b.toLowerCase()===enMes)!,uno=es?par[0]:par[1],delConcepto=new RegExp(`\\b(?:${Object.keys(MES).join('|')}|${Object.values(MES).join('|')})\\b`,'i');/* «Alquiler de diciembre»: the month is of what is paid, not of the date. */if(delConcepto.test(por))por=por.replace(delConcepto,uno);else mes=uno;continue;}
  const con=PAGO_CON.find(([re])=>re.test(y)&&!y.replace(re,'').replace(/^\s*(?:fue|it was)\b/i,'').replace(/[\s.!]+/g,''));if(con){pagado=es?con[1]:con[2];continue;}
  /* «El cliente es Gerardo Vindas», «pagó un señor Mauricio, en efectivo»: who paid. */
  const paga=new RegExp(String.raw`^\s*(?:[Ee]l cliente es|[Pp]ag[oó]|[Mm]e pag[oó]|[Tt]he client is) (?:un |el )?((?:[Ss]eñora? )?${QUIEN.slice(1,-1)})(,? (?:en efectivo|por sinpe|in cash))?[.!]?\s*$`,'u').exec(y);
  if(paga&&!quien){quien=paga[1]!;const c2=paga[2]&&PAGO_CON.find(([re])=>re.test(paga[2]!));if(c2)pagado=es?c2[1]:c2[2];continue;}
  /* «Fue doña Flor, por arreglar la llave»: what was missing. */
  const f=new RegExp(String.raw`^\s*(?:[Ff]ue|[Ee]ra|[Ee]s|[Ii]t was|[Ff]rom) ${QUIEN}(?:,? (?:por|for) (.+?))?[.!]?\s*$`,'u').exec(y);
  if(f&&(!quien||!por)){quien=f[1]!;if(f[2])por=f[2];continue;}
  return null;
 }
 return [es?'Puede copiar este recibo. Lleva solo lo que me contó; cambie lo que va entre corchetes:':'You can copy this receipt. It has only what you told me; change what is in brackets:',
  es?`Recibí de ${quien||'[nombre de quien paga]'} la suma de ${m(v)} por ${por||'[concepto del pago]'}.`:`Received from ${quien||'[name of who pays]'} the sum of ${m(v)} for ${por||'[what the payment is for]'}.`,...(nota?[nota]:[]),...(total>v?[es?`El total es ${m(total)}; quedan pendientes ${m(total-v)}.`:`The total is ${m(total)}; ${m(total-v)} is still due.`]:[]),...(pagado?[pagado]:[]),mes?es?`Fecha: [día] de ${mes} de [año]\nFirma: [su nombre]`:`Date: ${mes} [day], [year]\nSigned: [your name]`:es?'Fecha: [fecha]\nFirma: [su nombre]':'Date: [date]\nSigned: [your name]'].join('\n');
}

// ---- A message in Spanish, when what goes in it can be said to them as it is (round 113).
const MSJ_ES=/^\s*(?:por favor )?(?:(?:[Ee]scr[ií]ba|[Hh]aga)(?:me)? un mensaje(?:ito)?|[Ee]scr[ií]bale|[Mm][aá]ndele|[Dd][ií]gale|[Aa]v[ií]sele)(?: un mensaje(?:ito)?)? a ((?:(?:[Dd]on|[Dd]oña) )?\p{Lu}\p{Ll}+),? (preguntando(?:le)? si|preguntándole si|diciendo que|diciéndole que|que) (.+?)[.?!]*\s*$/u;
export function recadoEnEspanol(dichos:readonly string[],l:L):string|null{
 if(l!=='es')return null;
 /* «Mejor a las 9», after it: the hour, put right. */const otra=/^\s*(?:(?:no|perd[oó]n|mejor)[, ]+)+(?:que )?a las (\d{1,2}(?::\d\d)?)[.!]?\s*$/i.exec(dichos.at(-1)??'')?.[1],base=otra?dichos.slice(-4,-1).findLast(x=>MSJ_ES.test(x))??'':dichos.at(-1)??'';
 const m=MSJ_ES.exec(base);if(!m)return null;
 let [,quien,como,dicho]=m;if(otra){if((dicho!.match(/\ba las \d/g)??[]).length!==1)return null;dicho=dicho!.replace(/\ba las \d{1,2}(?::\d\d)?/,`a las ${otra}`);}
 dicho=dicho!.replace(/, que (?=(?:llego|voy|puedo)\b)/g,', ');const t=llano(dicho);
 /* Of somebody else («que le», «su») or an order («que me avise»): the words would have to change. */
 if(/\by que\b/.test(t)||/\b(?:le|les|el|ella|su|sus)\b/.test(t.replace(/\bel (?=[a-z]+ (?:llego|esta|quedo))/g,''))||!/^(?:ya|no puedo|no voy|no llego|voy|llego|puedo|podemos|hoy|manana|estoy|tengo|la |las |los )/.test(t))return null;
 return `Puede copiar este mensaje:\n${may(quien!)}, ${/^pregunt/.test(como!)?`¿${dicho}?`:punto(dicho!)}`;
}

// ---- «Write a text to Mr. Lee asking if I can…».
const PREGUNTA=new RegExp(String.raw`^\s*(?:[Pp]lease )?(?:(?:[Ww]rite|[Ss]end)(?: me)? (?:a )?(?:short )?(?:message|text|note) (?:to|for)|[Tt]ext|[Aa]sk|[Mm]essage) ${NOMBRE},? (?:asking )?if I can (.+?)[.?!]*\s*$`,'u');
export function preguntaEnIngles(dichos:readonly string[],l:L):string|null{
 const m=l==='en'?PREGUNTA.exec(dichos.at(-1)??''):null;
 return m?`Here is your message, ready to copy:\nHi ${m[1]},\nCould I ${m[2]}?`:null;
}

// ---- A certificate of work (round 116): whoever gives it asks for it here; what they told is what it says. It is not a request for one.
const CONSTANCIA=/^\s*(?:(?:[Hh][aá]ga(?:me)?|[Ee]scr[ií]ba(?:me)?|[Nn]ecesito|[Oo]cupo|[Qq]uiero)(?: hacer)? (?:una )?)?(?:[Cc]onstancia (?:de trabajo|laboral)|[Cc]arta de trabajo) (?:para|de|a) ((?:[Dd]on |[Dd]oña )?\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+){0,3}),? (?:que|quien) ((?:labor[oó]|trabaj[oóa]|estuvo trabajando) (?:en|con) (?:mi|nuestr[ao]) .+?)[.!]*\s*$/u;
const FIRMA=/^\s*(?:(?:yo )?soy|me llamo|mi nombre es) (\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+){0,3})[.!]?\s*$/iu;
export function constancia(dichos:readonly string[],l:L):string|null{
 if(l!=='es')return null;
 const xs=dichos.slice(-4),i=xs.findLastIndex(x=>CONSTANCIA.test(x));if(i<0)return null;
 const [,quien,hizo]=CONSTANCIA.exec(xs[i]!)!;let firma='';
 if(/[?¿]|\b(?:pero|aunque|y que)\b/i.test(hizo!))return null;
 for(const y of xs.slice(i+1)){const f=FIRMA.exec(y);if(!f||!/^\p{Lu}/u.test(f[1]!))return null;firma=f[1]!;}
 return ['Puede copiar esta constancia. Lleva solo lo que me contó; cambie lo que va entre corchetes:','Constancia de trabajo',`Hago constar que ${quien} ${punto(hizo!)}`,`Firma: ______________________\n${firma||'[su nombre]'}\nCédula: [número de cédula]\nTeléfono: [su teléfono]\nFecha: [fecha]`].join('\n');
}

// ---- A resignation letter (round 117): with no model it was an empty form, and the name told after it was «not understood».
const RENUNCIA=/\b(?:carta de renuncia|resignation letter|letter of resignation)\b/i;
const ULTIMO_DIA=/\b(?:(?:trabajo|laboro|estoy|me quedo|voy) (?:solo )?hasta|(?:mi|el) (?:[uú]ltimo d[ií]a|salida) (?:es|ser[aá]|ser[ií]a)|(?:ultimo|último) d[ií]a:?|(?:my )?last day (?:is|will be|would be)|(?:i )?(?:work|working) (?:until|through))\s+(?:el )?([^,.;]+?)\s*(?=[,.;]|$)/iu;
export function renuncia(dichos:readonly string[],l:L):string|null{
 const xs=dichos.slice(-4),i=xs.findLastIndex(x=>RENUNCIA.test(x));if(i<0||/[?¿]/.test(xs[i]!))return null;
 const es=l==='es';let nombre='',dia='',lugar='',puesto='';
 for(const [j,x] of xs.slice(i).entries()){
  const f=FIRMA.exec(x)??/^\s*(?:[Ii] am|[Ii]'m|[Mm]y name is) (\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+){0,3})[.!]?\s*$/u.exec(x);if(j&&f){nombre=f[1]!;continue;}
  const d=ULTIMO_DIA.exec(x);if(d)dia=d[1]!.trim();
  let resto=d?x.replace(d[0],' '):x;
  if(!j){
   resto=resto.replace(/^.*?(?:carta de renuncia|resignation letter|letter of resignation)\b/i,' ');
   const p=/\b(?:(?:mi )?puesto de|de mi puesto como|my (?:job|position) as(?: an?)?|as an?)\s+([^,.;]+?)\s*(?=[,.;]|$| (?:en|at) )/iu.exec(resto);if(p){puesto=p[1]!;resto=resto.replace(p[0],' ');}
   const g=/^\s*(?:para|a|en|at|to|for)\s+((?:(?:el|la|the) )?[^,.;]{3,40}?)\s*(?=[,.;]|$)/iu.exec(resto);if(g&&!/^(?:mi |my )?(?:jef[ea]|boss)$/i.test(g[1]!)){lugar=g[1]!;resto=resto.replace(g[0],' ');}
  }else if(!d)return null;
  /* Anything else told is not dropped in silence: the model or the short form take it. */if(resto.replace(/\b(?:y|and|por favor|please|porfa)\b/gi,'').replace(/[^\p{L}\p{N}]+/gu,''))return null;
 }
 /* With no day and no name it is the empty form. */if(!dia&&!nombre)return null;if(/^(?:mi|my) /i.test(lugar))lugar='';
 return [es?'Aquí no hay herramienta para eso, pero puede copiar esta carta. Lleva solo lo que me contó; cambie lo que va entre corchetes:':'There is no tool here for that, but you can copy this letter. It has only what you told me; change what is in brackets:',
  '[Lugar y fecha]'.replace('Lugar y fecha',es?'Lugar y fecha':'Place and date'),es?`A quien corresponda${lugar?` en ${lugar}`:''}:`:`To whom it may concern${lugar?` at ${lugar}`:''}:`,
  es?`Por este medio presento mi renuncia${puesto?` al puesto de ${puesto}`:' a mi puesto'}. Mi último día de trabajo será el ${dia||'[fecha de su último día]'}.`:`I hereby resign from my position${puesto?` as ${puesto}`:''}. My last day of work will be ${dia||'[your last day]'}.`,
  `${es?'Atentamente':'Sincerely'},\n${nombre||(es?'[su nombre]':'[your name]')}`].join('\n');
}

// ---- A blank of the paper on screen, told afterwards (round 117): «me llamo Daniela Quirós» after a text with [su nombre] was «not understood».
const DICE_NOMBRE=/^\s*(?:(?:es |ah,? |ok,? )?(?:[Mm]e llamo|[Mm]i nombre es|[Mm]y name is)\s+(\p{L}{2,}(?: \p{L}{2,}){0,3})|(?:(?:[Yy]o )?[Ss]oy|I am|I'm)\s+(\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+){1,3}))\s*[.!]?\s*$/u;
const DICE_CEDULA=/^\s*(?:(?:y )?(?:mi c[eé]dula (?:es|:)?|c[eé]dula:?|my id(?: number)? is)\s*)(\d[\d -]{7,14}\d)\s*[.!]?\s*$/iu;
const HUECO_NOMBRE=/\[(?:[Ss]u nombre|[Yy]our name)\]/g,HUECO_CEDULA=/\[(?:n[uú]mero de c[eé]dula|su c[eé]dula|[Yy]our ID(?: number)?)\]/g;
/** `ultimo`: the last answer. The same paper with the blank filled, or null. */
/** The closing question that asked for what was just told goes: the blank left shows what else is missing. */
const sinPedirlo=(texto:string,dato:RegExp):string=>texto.replace(/\n+[^\n]*\?\s*$/,q=>dato.test(q)?'':q);
export function llenarHueco(ultimo:string,text:string):string|null{
 if(!ultimo.includes('['))return null;
 const n=DICE_NOMBRE.exec(text),c=DICE_CEDULA.exec(text);
 if(n){const x=(n[1]??n[2]!).replace(/(^| )(\p{Ll})(?=\p{L}{2})(?!(?:de|del|la)\b)/gu,(_,a:string,b:string)=>a+b.toUpperCase());return ultimo.match(HUECO_NOMBRE)?sinPedirlo(ultimo.replace(HUECO_NOMBRE,x),/\b(?:su nombre|your name)\b/i):null;}
 return c&&ultimo.match(HUECO_CEDULA)?sinPedirlo(ultimo.replace(HUECO_CEDULA,c[1]!.trim()),/c[eé]dula/i):null;
}
