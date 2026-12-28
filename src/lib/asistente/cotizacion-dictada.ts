import {conCambiosPuestos} from '@/lib/asistente/dato-corregido';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {enCifras} from '@/lib/asistente/documento-y-montos';

/**
 * «QUOTE: GARDEN CLEANUP 85, TREE TRIMMING 140» (27-Dec-2026, round 72). It listed gardeners and wrote the message the other way round. Whoever writes
 * «quote:» and lines with their price is making one: the lines are added up here, and what comes after («for Mrs Smith», «thats in usd», «plus 13% tax»)
 * goes on with it. Anything that is not clearly one of those = null, and the others read it. Pure; nothing is saved.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/\s+/g,' ').trim();
const ABRE=/^\s*(?:(?:una?|a|an|my|mi)\s+)?(?:quote|estimate|bid|cotizaci[oó]n|proforma|presupuesto)\s*:\s*/i;
const DOLARES=/\$|\b(?:usd|dolar(?:es)?|dollars?|bucks)\b/,COLONES=/₡|\b(?:colon(?:es)?|crc|mil)\b/;
/** «Garden cleanup 85», «poda 140 mil»: a name and then one price. */
const RENGLON=/^(\p{L}[\p{L}\p{M} '’/-]{2,60}?)[ :=-]*([$₡]?\s?\d[\d.,]*(?:\s?(?:k|mil))?)(?:\s?(?:colones|crc|usd|d[oó]lares|dollars?|bucks))?\.?$/iu;
const PARA=/^(?:(?:es|its|it is|this is) )?(?:para|for|a nombre de) ((?:don|doña|dona|señora?|senora?|mrs?|ms|miss|la|el|the) )?(\p{L}[\p{L}'’. -]{1,40})$/iu;
const MONEDA=/^(?:(?:son|es|en|its|it is|thats|that is|theyre|all|todo|in|eso|is|btw|perdon|sorry) )*(?:usd|us dollars|dolar(?:es)?|dollars?|bucks|colones|crc)(?: btw| please| por favor)?$/;
const IMPUESTO=/^(?:(?:y|and|ok|now|ahora|pero|but) )*(?:(?:add|plus|with|include|mas|con|sume(?:le)?|agregue(?:le)?|pongale|ponga)(?: (?:el|the|a|un))? ?)+(?:13 ?%?(?: (?:de )?(?:iva|vat|tax|sales tax|impuestos?))?|(?:iva|vat|(?:sales )?tax|impuestos?)(?: (?:de(?:l)? |of )?13 ?%?)?)(?: please| por favor)?$/;
type Dictada={renglones:{que:string;v:number}[];cliente:string;/** Of a hundred, what is paid first. */ahora:number;usd:boolean;crc:boolean;iva:boolean};
const trozos=(x:string)=>x.split(/\n|;|,(?!\d{3}(?!\d))|\s+(?:y|and|\+)\s+(?=\p{L})/iu).map(y=>y.trim()).filter(Boolean);
function renglon(x:string):{que:string;v:number}|null{const m=RENGLON.exec(x.replace(/^(?:plus|m[aá]s|and|y)\s+/i,''));if(!m)return null;const n=numerosDichos(m[2]!.replace(/\$/,''));return n.length===1&&n[0]!.valores[0]!>0&&!numerosDichos(m[1]!).some(k=>k.valores[0]!==1)&&!/\b(?:a|at|por|x|cada|each|per)$/i.test(m[1]!.trim())?{que:m[1]!.trim(),v:n[0]!.valores[0]!}:null;}
/** «The client wants half now», «40 % de adelanto». */
const AHORA=/\b(half|(?:la )?mitad|(\d{1,2}) ?(?:%|percent|por ?ciento))\b.*\b(?:now|up ?front|ahora|adelant\w*|deposit|de entrada|al (?:inicio|empezar|principio))\b|\b(?:adelanto|deposit) (?:de |del |of )?(?:la |a )?(mitad|half|(\d{1,2}) ?(?:%|percent|por ?ciento))/;
export function leerDictada(dichos0:readonly string[]):Dictada|null{
 const dichos=conCambiosPuestos(dichos0);
 const i=dichos.findLastIndex(x=>ABRE.test(x));if(i<0||dichos.length-i>8)return null;
 const k:Dictada={renglones:[],cliente:'',ahora:0,usd:false,crc:false,iva:false};
 for(const [j,x] of dichos.slice(i).entries()){
  {const m=j?AHORA.exec(llano(x)):null;if(m&&numerosDichos(x).length<=1){k.ahora=Number(m[2]??m[4]??50);continue;}}
  for(const y of trozos(j?x:x.replace(ABRE,''))){
   const t=llano(y).replace(/[.!]+$/,'');
   if(IMPUESTO.test(t)){k.iva=true;continue;}
   if(MONEDA.test(t)){k.usd=DOLARES.test(t);k.crc=!k.usd;continue;}
   const r=renglon(y);if(r){k.renglones.push(r);if(DOLARES.test(t))k.usd=true;else if(COLONES.test(t))k.crc=true;continue;}
   const p=PARA.exec(y.replace(/[.!]+$/,''));if(p){k.cliente=`${p[1]??''}${p[2]}`.trim();continue;}
   return null;
  }
  // The first message has to have the lines.
  if(!j&&!k.renglones.length)return null;
 }
 return k.usd&&k.crc?null:k;
}
/** «Garden cleanup: $85», the subtotal, the tax when they asked for it, and the total. */
export function decirDictada(k:Dictada,l:L):string{
 const es=l==='es',/* Thousands with no currency are colones only when they write in Spanish. */sabe=k.usd||k.crc||es&&k.renglones.every(r=>r.v>=1000),m=(v:number)=>{const x=Math.round(v*100)/100;return sabe?enCifras(x,k.usd,l):x.toLocaleString(es?'de-DE':'en-US',{maximumFractionDigits:2});};
 const suma=k.renglones.reduce((a,r)=>a+r.v,0),iva=Math.round(suma*13)/100,may=(x:string)=>x.charAt(0).toUpperCase()+x.slice(1);
 return [es?`Esta es la cuenta de su cotización${k.cliente?` para ${k.cliente}`:''}, con los montos que me dio:`:`This is what your quote adds up to${k.cliente?` for ${k.cliente}`:''}, with the amounts you gave me:`,
  ...k.renglones.map(r=>`• ${may(r.que)}: ${m(r.v)}`),...(k.iva?[`Subtotal: ${m(suma)}`,`${es?'IVA':'VAT'} (13%): ${m(iva)}`]:[]),`Total: ${m(suma+(k.iva?iva:0))}`,...(k.ahora?[`${es?'Adelanto':'Now'} (${k.ahora}${es?' ':''}%): ${m((suma+(k.iva?iva:0))*k.ahora/100)}. ${es?'Queda':'Left'}: ${m((suma+(k.iva?iva:0))*(100-k.ahora)/100)}`]:[]),
  ...(sabe?[]:[es?'¿Son colones o dólares?':'Is that in colones or in dollars?']),
  es?`Aquí no se guarda nada: escríbala usted en la herramienta Cotizaciones.${k.iva?' Confirme con su contador si debe cobrar IVA.':''}`:`Nothing is saved here: write it yourself in the Quotes tool.${k.iva?' Check with your accountant if you have to charge VAT.':''}`].join('\n');
}
