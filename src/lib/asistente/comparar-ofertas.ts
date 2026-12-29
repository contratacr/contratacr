/**
 * Offers to choose between (round 113, three and more in round 115): they were added up, or asked whose quote it was. Each one is read apart,
 * with its own tax, hours and materials, and they are compared; a part that is not one plain amount = null. Never a quote of their own. Pure.
 */
import {enCifras} from '@/lib/asistente/documento-y-montos';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';

type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'');
const UNA=/\b(?:uno (?:me |de |cobra|pide|dice)|el primer[oa]?\b|primer \w+ (?:me )?(?:cobra|pide|dice)|first (?:one|\w+(?= (?:says|said|quoted|wants|charges)))|one \w+ (?:says|said|quoted|wants|charges)|option a\b|opcion a\b|(?:\w+ )?one (?:quoted|says|said|wants|charges)|un \w+ me (?:pide|cobra|dice))/;
const OTRA=/\b(?:(?:el |y )?otr[oa]\b|el segund[oa]\b|segund[oa] \w+ (?:me )?(?:cobra|pide|dice)|second\b|the other\b|option b\b|opcion b\b|(?:\w+ )?two (?:quoted|says|said|wants|charges)|another (?:one )?(?:quoted|says))/;
const DE_OFERTA=/\b(?:cobr\w*|pide[n]?|dice|quote[ds]?|says|said|charg\w*|wants|option|opcion|presupuestos?|ofertas?|proformas?)\b/,PROPIA=/\b(?:cotiza\w* (?:para|a)\b|proforma para|quote for|estimate for|(?:haga|hagame|make)\b.{0,20}\b(?:cotizacion|quote))/;
const CUAL=/\b(?:cual|cuál|which|who)\b|\bque (?:me )?(?:conviene|sale mejor)\b/;
const IVA=/(?:\b(?:mas|plus|sin|before|without)|\+) ?(?:el )?(?:iva\b|vat\b|tax\b|13 ?%)/,HORA=/\b(?:por hora|la hora|an hour|per hour|hourly)\b/,HORAS=/\b(\d{1,3}) (?:horas|hours)\b/,MATERIALES=/\b(?:materiales?|materials?|aparte|extra|ademas)\b/;

type Oferta={total:number;base:number;iva:boolean;horas?:number};
function lee(parte:string):Oferta|null{
 const horas=Number(HORAS.exec(parte)?.[1]??0),limpia=parte.replace(HORAS,' ').replace(/\b13 ?(?:%|por ciento|percent)/g,' ');
 const xs=numerosDichos(limpia).filter(n=>n.monto||n.valores[0]!>=100).map(n=>n.valores[0]!),iva=IVA.test(parte),porHora=HORA.test(parte);
 if(porHora&&(xs.length!==1||!horas))return null;
 if(!porHora&&!(xs.length===1||xs.length===2&&MATERIALES.test(parte)))return null;
 const base=porHora?xs[0]!*horas:xs.reduce((a,b)=>a+b,0);
 return {base,iva,total:iva?Math.round(base*113)/100:base,...(porHora?{horas}:{})};
}
/** Three or more: said as that, or named one by one. */
const VARIAS=/\b(?:(?:tres|cuatro|cinco|3|4|5|three|four|five) (?:cotizaciones|proformas|presupuestos|ofertas|quotes|estimates|offers)|me cotizaron|quoted me|i got quoted)\b/,NOMBRADA=/\b(?:don|dona) [a-z]+ (?:me )?(?:cobra|pide|dice) /;
const PARTE=/(?<!\d)[.;:]|[.;:](?!\d)|,(?!\d)|[?¿]| y (?=(?:el |la |un |una )?(?:otr|segund|tercer|cuart|don |dona |\$|\d))| and (?=(?:the |a |another |\$|\d))| (?=(?:el |la )?(?:otro|otra|segund[oa]|tercer[oa]?) )/;
const montos=(x:string)=>numerosDichos(x.replace(HORAS,' ').replace(/\b13 ?(?:%|por ciento|percent)/g,' ')).filter(n=>n.monto||n.valores[0]!>=100).length;
/** What weighs besides the price: that choice is not one of arithmetic. */
export const NO_SOLO_PRECIO=/\b(?:garantia|warranty|calidad|quality|experiencia|experience|recomend\w*|recommend\w*|tarda\w*|demora\w*|dias|days|semanas?|weeks?|pero|but)\b/i;
function varias(partes:string[],crudo:string,usd:boolean,l:L):string|null{
 const es=l==='es',ofertas:(Oferta&{texto:string})[]=[];
 /* Each one says whose it is, or is an amount and nothing else: «12000 por cada sillón» and «el tanque 10000» are lines of one offer. */
 if(partes.filter(montos).some((p,i)=>POR_PARTES.test(p)||i>0&&!DE_QUIEN.test(p)&&!SOLO_MONTO.test(p)))return null;
 for(const p of partes){if(!montos(p)){if(IVA.test(p)||/\b(?:iva|vat|tax)\b/.test(p))return null;continue;}const o=lee(p);if(!o||!usd&&o.base<500)return null;ofertas.push({...o,texto:p});}
 if(ofertas.length>5)return null;
 const nombres=[...crudo.matchAll(/\b(?:[Dd]on|[Dd]oña) \p{Lu}\p{Ll}+/gu)].map(x=>x[0]),orden=es?['Primera','Segunda','Tercera','Cuarta','Quinta']:['First','Second','Third','Fourth','Fifth'],m=(y:number)=>enCifras(y,usd,l);
 const n=ofertas.map((o,i)=>nombres.find(x=>o.texto.includes(llano(x)))??orden[i]!),menor=Math.min(...ofertas.map(o=>o.total)),baratas=ofertas.flatMap((o,i)=>o.total===menor?[n[i]!]:[]),sigue=Math.min(...ofertas.filter(o=>o.total>menor).map(o=>o.total));
 const con=ofertas.map(o=>/\b(?:con (?:los )?materiales|materiales incluidos|with materials|including materials)\b/.test(o.texto));
 return [...ofertas.map((o,i)=>`• ${may(n[i]!)}: ${m(o.total)}${o.iva?es?` (${m(o.base)} más 13 % de IVA)`:` (${m(o.base)} plus 13% VAT)`:o.horas?es?` (por ${o.horas} horas)`:` (for ${o.horas} hours)`:''}${con[i]?es?', con materiales':', with materials':''}`),
  baratas.length>1?es?`Las más baratas salen igual: ${m(menor)}.`:`The cheapest ones cost the same: ${m(menor)}.`:es?`La más barata es la ${/^d/i.test(baratas[0]!)?`de ${baratas[0]}`:baratas[0]!.toLowerCase()}: ${m(sigue-menor)} menos que la que le sigue.`:`The cheapest is ${/^d/i.test(baratas[0]!)?baratas[0]:`the ${baratas[0]!.toLowerCase()} one`}: ${m(sigue-menor)} less than the next.`,
  es?'Antes de escoger, confirme por escrito que todas incluyan lo mismo y si el precio ya trae el IVA.':'Before choosing, confirm in writing that they all include the same and whether the price already has VAT.'].join('\n');
}
const may=(x:string)=>x.charAt(0).toUpperCase()+x.slice(1);
/** The amounts of one offer (a deposit, the labour, what they have), not of several: three amounts alone do not say there are three offers. */
const DE_UNA_SOLA=/\b(?:adelanto|saldo|resto|anticipo|prima|mano de obra|labou?r|deposit|down payment|balance|tengo (?:solo )?\d+|falta|pague|pagaron|me pago|i paid|i have \$?\d+|total|suma|sum)\b/;
const POR_PARTES=/\b(?:por cada|cada un[oa]|each|el metro|por metro|per \w+|aparte|transporte|transport|delivery)\b/,DE_QUIEN=/\b(?:otr[oa]|segund[oa]|tercer[oa]?|cuart[oa]|primer[oa]?|uno|one|another|second|third|first|other|don|dona|option|opcion)\b/;
const SOLO_MONTO=/^(?:(?:y|and|o|or|\$|₡|\d[\d.,]*|k|mil|millon(?:es)?|colones|dolares|dollars|usd|mas|plus|sin|before|without|el|iva|vat|tax|con (?:los )?materiales|with materials)(?: |\b|$)|\+ ?)+$/;
export function compararOfertas(dichos:readonly string[],l:L,/** Before the model only three or more: two of them it answers. */soloVarias=false):string|null{
 const xs=dichos.slice(-4),desde=xs.findIndex(x=>{const t=llano(x);return UNA.test(t)||VARIAS.test(t)||NOMBRADA.test(t)&&OTRA.test(t);});if(desde<0)return null;
 const suyos=xs.slice(desde),todo=llano(suyos.join(' . ')),a=UNA.exec(todo),crudo=suyos.join(' ');
 if(!DE_OFERTA.test(todo)&&!VARIAS.test(todo)||PROPIA.test(todo))return null;
 const usd=/\$|\b(?:dollars?|dolares|usd)\b/i.test(llano(crudo));if(usd&&/₡|\bcolones\b|\bmil\b/i.test(crudo))return null;
 const partes=todo.replace(/(?:\. |, |\? |¿)?(?:(?:y|so|and) )?(?:cual|which|who|que me conviene|con cual)\b[^.]*/g,' ').split(PARTE).map(x=>x.trim()).filter(Boolean);
 /* Three or more are never folded into two: «un tercero» stops the way of two below. */if(partes.filter(montos).length>=3&&!DE_UNA_SOLA.test(todo)&&(CUAL.test(todo)||(!!a||NOMBRADA.test(todo))&&OTRA.test(todo.replace(/\b(?:el )?otro dia\b|\bthe other day\b/g,' ')))){/* Said once: «gracias» after it is not asking again. */const u=llano(suyos.at(-1)!),ahora=CUAL.test(u)||montos(u)>0&&(OTRA.test(u)||UNA.test(u)||VARIAS.test(u)||NOMBRADA.test(u));const tres=ahora?varias(partes,crudo,usd,l):null;if(tres)return tres;if(!ahora&&varias(partes,crudo,usd,l))return null;}
 if(soloVarias)return null;
 if(!a||/\b(?:third|tercer[oa]?)\b/.test(todo))return null;
 const resto=todo.slice(a.index+a[0].length),b=OTRA.exec(resto);if(!b)return null;
 const corte=a.index+a[0].length+b.index,pregunta=/(?:\. |, |\? |¿)?(?:(?:y|so|and) )?(?:cual|which|who|que me conviene)\b.*$/;
 const una=lee(todo.slice(a.index,corte)),otra=lee(todo.slice(corte).replace(pregunta,''));
 /* The last message has to bring the second offer or ask which one. */
 const ultimo=llano(suyos.at(-1)!);if(!una||!otra||!(CUAL.test(ultimo)||OTRA.test(ultimo)&&/\d/.test(ultimo)))return null;
 if(!usd&&(una.base<500||otra.base<500))return null;
 const es=l==='es',m=(y:number)=>enCifras(y,usd,l);
 const linea=(n:string,o:Oferta)=>`• ${n}: ${m(o.total)}${o.iva?es?` (${m(o.base)} más 13 % de IVA)`:` (${m(o.base)} plus 13% VAT)`:o.horas?es?` (por ${o.horas} horas)`:` (for ${o.horas} hours)`:''}`;
 const dif=Math.abs(una.total-otra.total),cual=una.total<otra.total?es?'La primera':'The first one':es?'La segunda':'The second one';
 return [linea(es?'Primera':'First',una),linea(es?'Segunda':'Second',otra),dif?es?`${cual} sale ${m(dif)} menos.`:`${cual} costs ${m(dif)} less.`:es?'Las dos salen igual.':'Both cost the same.',
  es?'Antes de escoger, confirme por escrito que las dos incluyan lo mismo y si el precio ya trae el IVA.':'Before choosing, confirm in writing that both include the same and whether the price already has VAT.'].join('\n');
}
