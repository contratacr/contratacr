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
type Dictada={renglones:{que:string;v:number;/** «4 abanicos a 18 mil cada uno». */n?:number;uno?:number}[];cliente:string;/** What they said of the job, with no figure. */nota?:string;/** Of a hundred, what is paid first. */ahora:number;usd:boolean;crc:boolean;iva:boolean};
const trozos=(x:string)=>x.split(/\n|;|,(?!\d{3}(?!\d))|\s+(?:y|and|\+)\s+(?=\p{L})/iu).map(y=>y.trim()).filter(Boolean);
function renglon(x:string):{que:string;v:number}|null{const m=RENGLON.exec(x.replace(/^(?:plus|m[aá]s|and|y)\s+/i,''));if(!m)return null;const n=numerosDichos(m[2]!.replace(/\$/,''));return n.length===1&&n[0]!.valores[0]!>0&&!numerosDichos(m[1]!).some(k=>k.valores[0]!==1)&&!/\b(?:a|at|por|x|cada|each|per)$/i.test(m[1]!.trim())?{que:m[1]!.trim(),v:n[0]!.valores[0]!}:null;}
/** «The client wants half now», «40 % de adelanto». */
const AHORA=/\b(half|(?:la )?mitad|(\d{1,2}) ?(?:%|percent|por ?ciento))\b.*\b(?:now|up ?front|ahora|adelant\w*|deposit|de entrada|al (?:inicio|empezar|principio))\b|\b(?:adelanto|deposit) (?:de |del |of )?(?:la |a )?(mitad|half|(\d{1,2}) ?(?:%|percent|por ?ciento))/;
/**
 * THE SAME, TOLD (round 105): «ocupo una cotización para pintar una casa, mano de obra 180 mil y pintura 95 mil», «3 visitas al mes de 22 mil», «she wants the hallway too,
 * 60 more». It answered with painters or asked for the province. Every number has to be of a line, and «en 54 mil», with no «cada uno», is not one: it can be the total.
 */
const PIDE_UNA=/\b(?:coti[zs]a\w*|proforma|presupuesto|quote|estimate)\b/,NO_ES_SUYA=/\b(?:me (?:cotiz\w+|pasaron|mandaron|dieron|cobran?)|busco|buscando|quien|recomiend\w*|looking for|find|someone|charges? me|quoted|caro|expensive|cuanto (?:cuesta|vale|cobran?)|curriculum|carta|mensaje|recibo|descuento|discount)\b/;
const POR_UNO=/^(.*?)(?<![\d.,])(\d{1,3}|dos|tres|cuatro|cinco|seis|two|three|four|five|six) (\p{L}[\p{L}\p{M} ]{2,40}?) (?:a|at|de) ([$₡]?\s?\d[\d.,]*(?: ?(?:mil|k|thousand))?)(?: ?(?:colones|d[oó]lares|dollars?|usd))?(?: (?:cada un[oa]|each|c\/u))?$/iu;
const SU_PRECIO=/^(?:(?:la|el|the|y|and|con|with|es|son) )*(\p{L}[\p{L}\p{M} ]{2,40}?)(?: (?:son|is|en|vale|cuesta|a|costs?))? ([$₡]?\s?\d[\d.,]*(?: ?(?:mil|k|thousand))?)(?: ?(?:colones|d[oó]lares|dollars?|usd))?$/iu,MAS_DE=/^[$₡]?\s?\d[\d.,]*(?: ?(?:mil|k|thousand))?(?: ?(?:colones|d[oó]lares|dollars?|usd))? (?:m[aá]s|more|extra)$/iu;
const DE_QUIEN=/^(?:(?:es|son|its|it is) )?(?:para|for) ((?:don|doña|mrs?|ms)\.? \p{L}+)\.?$/iu,NOTA=/\b(?:el cliente (?:pone|compra|da)|(?:solo|solamente) (?:es )?(?:la )?mano de obra|(?:the )?client (?:buys|provides|supplies)|labor only|only labor)\b/;
export function leerContada(dichos0:readonly string[]):Dictada|null{
 const dichos=conCambiosPuestos(dichos0),L=(x:string)=>llano(x),precio=(x:string)=>numerosDichos(x.replace(/\$/,''))[0]?.valores[0]??0;
 const i=dichos.findLastIndex(x=>PIDE_UNA.test(L(x))&&/\d/.test(x)||/\b(?:mano de obra|labor)\b/.test(L(x))&&/\bmaterial\w*\b/.test(L(x))&&numerosDichos(x).length===2);if(i<0||dichos.length-i>8)return null;
 /* Only when this message says a figure, puts one right or asks for the total. */const ultimo=dichos0.at(-1)??'';if(!/\d/.test(ultimo)&&!/^(?:(?:deme|cual es|cuanto es|cuanto seria|y|the|whats|ok|entonces|en|give me) )*(?:el |the )?total(?: por favor| please)?$|^cuanto (?:seria|es) todo$|^(?:(?:deme|mandeme|escriba(?:me)?|send me|give me|write(?: me)?|quiero|ya|ok) )*(?:el |the )?(?:texto(?: final)?|final text|text)(?: por favor| please)?$/.test(L(ultimo).replace(/[?.!¿¡]/g,''))&&!DE_QUIEN.test(ultimo.trim())&&!NOTA.test(L(ultimo)))return null;
 const k:Dictada={renglones:[],cliente:'',ahora:0,usd:false,crc:false,iva:false};
 for(const x of dichos.slice(i)){
  const t=L(x);if(!/\d/.test(x)&&!/\b(?:iva|tax|vat)\b/.test(t)){if(NO_ES_SUYA.test(t)&&x===dichos[i])return null;const p=DE_QUIEN.exec(x.trim());if(p)k.cliente=p[1]!;else if(NOTA.test(t))k.nota=x.trim().replace(/^(?:(?:ah|y|ok|bueno|oh|and),? )+/i,'');
   /* «Quite la pintura»: a line that goes; the other readers know how to take it out. */else if(/\b(?:quit\w*|saqu\w*|elimin\w*|borr\w*|sin|ya no|olvid\w*|cancel\w*|remove|take (?:it |that )?out|drop|delete|without|forget)\b/.test(t)||x!==dichos[i]&&k.renglones.some(r=>L(r.que).split(' ').some(w=>w.length>3&&t.includes(w.slice(0,5)))))return null;continue;}
  /* «Quítele 5 mil», «take 20 off»: an amount that comes off, never one more line. */if(x!==dichos[i]&&/^(?:(?:y|and|ahora|ok|bueno|mejor|ah),? )*(?:quit|rebaj|rest|baj|descuent|take|knock|subtract|remove|less\b|menos\b)/.test(t))return null;
  if(NO_ES_SUYA.test(t)||/[?¿]|%|\b(?:iva|tax|vat|horas?|hours?|hora|si|if|menos|less|mitad|half|metros?|m2|adelanto|total|entre|telefono|cedula|cuantos?|how much)\b/.test(t))return null;
  if(DOLARES.test(t))k.usd=true;if(COLONES.test(t)||/\b(?:thousand colones)\b/.test(t))k.crc=true;let previo='';
  for(const y0 of x.split(/\n|;|,(?!\d)|:|\s+(?:y|and|\+)\s+(?=\p{L})/iu).map(z=>z.trim().replace(/[.!]+$/,'')).filter(Boolean)){
   const y=y0.replace(/ (?:al mes|a month|por favor|please)(?= |$)/giu,''),n=numerosDichos(y).filter(z=>/\d/.test(y.slice(z.index,z.end))||z.valores[0]!>1);if(!n.length){const p=/ (?:para|for) ((?:don|doña|mrs?|ms)\.? \p{L}+)$/iu.exec(y);if(p)k.cliente=p[1]!.replace(/^mrs?\b|^ms\b/i,z=>z[0]!.toUpperCase()+z.slice(1)).replace(/ \p{L}/u,z=>z.toUpperCase());previo=y;continue;}
   const u=n.length===2?POR_UNO.exec(y):null;if(u){const c=numerosDichos(u[2]!)[0]?.valores[0]??0,p=precio(u[4]!);if(!(c>0&&p>0))return null;k.renglones.push({que:`${u[2]} ${u[3]}`,v:c*p,n:c,uno:p});continue;}
   if(n.length!==1)return null;
   if(MAS_DE.test(y)&&previo&&k.renglones.length){k.renglones.push({que:previo.replace(/^(?:(?:she|he|they|ella|el|también|tambien|also|quieren?|wants?|the|la|los|las) )+/iu,'').replace(/ (?:too|also|también|tambien)$/iu,''),v:precio(y)});continue;}
   const s=SU_PRECIO.exec(y);if(!s||PIDE_UNA.test(L(s[1]!))||/\b(?:cada|each|para|for|son|cobro|charge|casa|calle|apartamento|ruta|kilometro)\b/.test(L(s[1]!)))return null;k.renglones.push({que:s[1]!,v:precio(s[2]!)});
  }
 }
 const chico=k.crc||!k.usd?500:1;return !k.renglones.length||k.usd&&k.crc||!k.usd&&!k.crc||k.renglones.some(r=>!(r.v>=chico))&&!k.usd||k.renglones.length===1&&!k.renglones[0]!.n?null:k;
}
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
  ...k.renglones.map(r=>`• ${may(r.que)}: ${r.n?`${r.n} × ${m(r.uno!)} = `:''}${m(r.v)}`),...(k.iva?[`Subtotal: ${m(suma)}`,`${es?'IVA':'VAT'} (13%): ${m(iva)}`]:[]),`Total: ${m(suma+(k.iva?iva:0))}`,...(k.ahora?[`${es?'Adelanto':'Now'} (${k.ahora}${es?' ':''}%): ${m((suma+(k.iva?iva:0))*k.ahora/100)}. ${es?'Queda':'Left'}: ${m((suma+(k.iva?iva:0))*(100-k.ahora)/100)}`]:[]),
  ...(k.nota?[`${es?'Anote también':'Write down too'}: "${k.nota}".`]:[]),
  ...(sabe?[]:[es?'¿Son colones o dólares?':'Is that in colones or in dollars?']),
  es?`Aquí no se guarda nada: escríbala usted en la herramienta Cotizaciones.${k.iva?' Confirme con su contador si debe cobrar IVA.':''}`:`Nothing is saved here: write it yourself in the Quotes tool.${k.iva?' Check with your accountant if you have to charge VAT.':''}`].join('\n');
}
