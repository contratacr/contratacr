/**
 * Two offers to choose between (round 113): with no model they were added up, or asked whose quote it was. Each one is read apart, with its
 * own tax, hours and materials, and they are compared; a part that is not one plain amount = null. Never a quote of their own. Pure.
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
export function compararOfertas(dichos:readonly string[],l:L):string|null{
 const xs=dichos.slice(-4),desde=xs.findIndex(x=>UNA.test(llano(x)));if(desde<0)return null;
 const suyos=xs.slice(desde),todo=llano(suyos.join(' . ')),a=UNA.exec(todo)!;
 if(!DE_OFERTA.test(todo)||PROPIA.test(todo)||/\b(?:third|el tercer[oa]?|otro tercer[oa])\b/.test(todo))return null;
 const resto=todo.slice(a.index+a[0].length),b=OTRA.exec(resto);if(!b)return null;
 const corte=a.index+a[0].length+b.index,pregunta=/(?:\. |, |\? |¿)?(?:(?:y|so|and) )?(?:cual|which|who|que me conviene)\b.*$/;
 const una=lee(todo.slice(a.index,corte)),otra=lee(todo.slice(corte).replace(pregunta,''));
 /* The last message has to bring the second offer or ask which one. */
 const ultimo=llano(suyos.at(-1)!);if(!una||!otra||!(CUAL.test(ultimo)||OTRA.test(ultimo)&&/\d/.test(ultimo)))return null;
 const crudo=suyos.join(' '),usd=/\$|\b(?:dollars?|dolares|usd)\b/i.test(llano(crudo));if(usd&&/₡|\bcolones\b|\bmil\b/i.test(crudo))return null;
 if(!usd&&(una.base<500||otra.base<500))return null;
 const es=l==='es',m=(y:number)=>enCifras(y,usd,l);
 const linea=(n:string,o:Oferta)=>`• ${n}: ${m(o.total)}${o.iva?es?` (${m(o.base)} más 13 % de IVA)`:` (${m(o.base)} plus 13% VAT)`:o.horas?es?` (por ${o.horas} horas)`:` (for ${o.horas} hours)`:''}`;
 const dif=Math.abs(una.total-otra.total),cual=una.total<otra.total?es?'La primera':'The first one':es?'La segunda':'The second one';
 return [linea(es?'Primera':'First',una),linea(es?'Segunda':'Second',otra),dif?es?`${cual} sale ${m(dif)} menos.`:`${cual} costs ${m(dif)} less.`:es?'Las dos salen igual.':'Both cost the same.',
  es?'Antes de escoger, confirme por escrito que las dos incluyan lo mismo y si el precio ya trae el IVA.':'Before choosing, confirm in writing that both include the same and whether the price already has VAT.'].join('\n');
}
