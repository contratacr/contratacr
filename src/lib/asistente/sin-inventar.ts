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
  const c=/\b(?:perdon|sorry|actually|mejor|en realidad|no \d+)\b/.test(t)&&losCorregidos(xs.slice(0,i+1),true).cs.find(y=>y.turno===i);if(c)nuevas.push(c.nuevo);/* Round 140: an earlier one with no old figure is done with, if the answer on screen has all it said. */else{const ns=numerosDichos(x).filter(n=>n.valores[0]!>1),hay=numerosDichos(previo).flatMap(p=>p.valores);if(i===xs.length-1||!ns.length||!ns.every(n=>n.valores.some(v=>hay.includes(v))))return null;}}
 /* Said after it, and the answer before already had them: what comes next is built on that one. */return !CAMBIA.test(plegado(texto))&&nuevas.every(v=>numerosDichos(previo).some(n=>n.valores.includes(v)))?[]:nuevas;
}

/* «Ahora para Luis»: another client keeps the tool. */export const otroCliente=(antes:readonly string[],texto:string):boolean=>[...antes.slice(-6),texto].some(x=>/otr[oa] client|(?:another|new) (?:client|customer)|ahora (?:para|a)\b|now for\b/.test(plegado(x)));
const totalDe=(x:string)=>((y?:string)=>y?Number(y.replace(/[.,](?=\d{3}(?!\d))/g,'').replace(',','.')):undefined)((x.match(/(?:total[^\d\n]{0,20}|= ?)[₡$]? ?\d[\d.,]*/gi)??x.match(/\d[\d.,]*/g))?.at(-1)?.match(/\d[\d.,]*\d|\d/g)?.at(-1)),renglones=(x:string):string[]=>x.replace(/[₡$]/g,'').match(/\d+ × \d[\d.,]*\d/g)??[];
/** After a change (round 137): the total of before is not shown again, and one thing taken off does not take two lines. */
export const esCambio=(texto:string):boolean=>(t=>/\d|mitad|half|quit|remove|take (?:off|out)|without|\bsin\b|ya no/.test(t)&&(CAMBIA.test(t)||/\b(?:agreg\w*|add|se me olvid\w*|falt[oó] contar|forgot)\b/.test(t)))(plegado(texto));
export function cambioMalHecho(texto:string,dichos:readonly string[],previo:string,nuevo:string):boolean{
 if(!esCambio(texto))return false;const t=plegado(texto);
 const a=totalDe(previo),sabe=[...dichos,previo].flatMap(x=>numerosDichos(x).flatMap(n=>n.valores));/* In a change of how many they are the total repeats, and the share is new. */return a!==undefined&&totalDe(nuevo)===a&&numerosDichos(nuevo).every(n=>n.valores.some(v=>sabe.includes(v)))||/\b(?:quit[ea]\w*|remove|take (?:off|out)) (?:un|una|one|a) /.test(t)&&!/ (?:y|and) /.test(t)&&renglones(previo).filter(x=>!renglones(nuevo).includes(x)).length>1;
}
/** «Kevin puso las carnes, 32 mil», after a split (round 140): what one paid is part of the total and counts as theirs; it is not taken off before splitting. */
export function unoPuso(texto:string,antes:readonly string[],l:L):string|null{
 const q=/^\W*(?:(?:pero|y|but|and|ah|oh),? )?(?:ya )?(?:(\p{L}+|(?:mi|my) \p{L}+) )??(?:ya )?(puso|puse|pag(?:[oó]|u[eé])|compr[oéó]|paid|bought|covered|brought|put in)(?!\p{L})/iu.exec(texto),t=plegado(texto);
 /* With no name it has to be their own («ya puse»); «nadie», «quién» or «ayer» are nobody. */const nombre=q?.[1]??(/^(?:puse|pagu[eé]|compr[eé])$/i.test(q?.[2]??'')?'yo':'');if(/^(?:ya|nadie|quien|quién|who|nobody|ayer|hoy|luego|despu[eé]s|no|si|sí|el|él|ella|he|she|they|se|me|le|todos|alguien|someone|everyone)$/i.test(nombre))return null;
 if(!nombre||!/\b(?:como qued\w*|como hacemos|cuanto|how much|now what|who owes|what now|leave)\b/.test(t)||/\b(?:aparte|extra|ademas|tambien|on top|separate\w*|also|besides|cada|each)\b/.test(t))return null;
 const montos=(x:string)=>numerosDichos(x).flatMap(n=>n.valores[0]!>=(/\$|dollars?|dolares/i.test(x)?5:1000)?[n.valores[0]!]:[]),suyo=montos(texto);if(suyo.length!==1)return null;
 for(const y of antes.slice(-3).reverse()){
  const p=plegado(y),m=/\b(?:somos|entre|between|split (?:it )?) ?(\d{1,2})\b|\b(\d{1,2}) (?:of us|people|personas|amigos|friends)\b/.exec(p),T=montos(y);if(!m)continue;
  const n=Number(m[1]??m[2]),x=suyo[0]!;if(T.length!==1||!(n>1&&x<T[0]!)||!/\b(?:cada|each|split|entre|a cuanto)\b/.test(p))return null;
  const s=/\$|dollars?|dolares/i.test(y)?'$':'₡',d=(v:number)=>`${s}${cifra(Math.round(v*100)/100,l)}`,c=T[0]!/n,yo=/^(?:yo|i)$/i.test(nombre),quien=yo?l==='es'?'usted':'you':nombre.replace(/^mi /i,'su ').replace(/^my /i,'your '),Q=quien[0]!.toUpperCase()+quien.slice(1),r=x-c;
  return l==='es'?`Lo que ${yo?'usted puso':`puso ${quien}`} es parte de los ${d(T[0]!)}, así que se reparte igual: ${d(T[0]!)} ÷ ${n} = ${d(c)} cada uno.\n${Q} ya puso ${d(x)}: ${r>0?`se le devuelven ${d(r)}`:r<0?`le falta poner ${d(-r)}`:'ya quedó al día'}. Los demás ponen ${d(c)} cada uno.\nSi eso iba aparte de la cuenta, dígamelo.`
   :`What ${yo?'you':quien} paid is part of the ${d(T[0]!)}, so the split stays the same: ${d(T[0]!)} ÷ ${n} = ${d(c)} each.\n${Q} already paid ${d(x)}: ${r>0?`${yo?'you get':'gets'} ${d(r)} back`:r<0?`${d(-r)} still to pay`:'all settled'}. The others pay ${d(c)} each.\nIf that was on top of the bill, tell me.`;
 }
 return null;
}

/** «Es solo la mitad», under a receipt: what it says came in, and the job is twice that. */
export function soloLaMitad(texto:string,previo:string,l:L):string|null{
 const m=/(?:la suma de|the sum of) ([₡$])(\d[\d.,]*\d)[^\n]*/.exec(previo);if(!m||!/^(?:(?:ah|pero|y|and|no|but),? )*(?:(?:es|era|fue|thats|that is|that was|its|it is) )?(?:solo|apenas|only|just) (?:la )?(?:mitad|half)\b/.test(plegado(texto).replace(/['’]/g,'')))return null;
 const d=(n:number)=>`${m[1]}${cifra(n,l)}`,v=Number(m[2]!.replace(/[.,](?=\d{3}(?!\d))/g,''));
 return previo.replace(m[0],`${m[0]}\n${l==='es'?`El total es ${d(2*v)}. Queda pendiente ${d(v)}.`:`The total is ${d(2*v)}. Still to pay: ${d(v)}.`}`);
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

/** A restaurant bill with the 10 % service and the VAT still to be put on (round 142): the VAT is on what was eaten, not on the service. A model chains the two. */
export function servicioEIva(texto:string,l:L):string|null{
 const t=plegado(texto),SERVICIO=/\b10 ?(?:%|por ciento|percent)? ?(?:de |del |for )?(?:servicio|service)\b|\b(?:servicio|service)(?: charge)?(?: (?:del?|of))? ?(?:el )?10 ?(?:%|por ciento|percent)/;
 if(!SERVICIO.test(t)||!/\b(?:iva|ivi|vat|tax|impuesto(?: de ventas)?)\b/.test(t)||!/\b(?:sin|mas|plus|without|before|con todo|with everything)\b|\+/.test(t))return null;
 if(!/\b(?:comer|comimos|comida|cen[ae]\w*|almuerz\w*|almorz\w*|restaurante|soda|mesero|salonero|consumo|dinner|lunch|meal|restaurant|we ate|la cuenta|the bill|the check)\b/.test(t))return null;
 if(/inclu|(?:encima|sobre) (?:del |el )?servicio|on (?:top of )?the service|mano de obra|labou?r|\b(?:propina|tip|descuento|discount|aparte|extra|ya (?:trae|lleva|tiene|pague|di))\b/.test(t))return null;
 const GENTE=/\b(?:vamos|somos|eramos|fuimos|entre|between|among|we are|we re|split (?:it )?(?:by )?) ?(?:los |las |the )?(\d{1,2})\b(?! ?%| ?mil)|\b(\d{1,2}) (?:personas|of us|people|amig[oa]s|friends)\b/.exec(t),n=Number(GENTE?.[1]??GENTE?.[2]??0);
 if(!n&&/\b(?:cada|each|per person|por persona|repart\w*|divid\w*|split)\b/.test(t))return null;
 const $=/\$|\b(?:dolar\w*|dollars?|usd)\b/i.test(texto),todos=numerosDichos(texto).map(x=>x.valores[0]!),base=todos.filter(v=>v>=($?20:1000));
 if(base.length!==1||todos.some(v=>v!==base[0]&&v!==1&&v!==10&&v!==13&&v!==n))return null;
 const b=base[0]!,red=(v:number)=>$?Math.round(v*100)/100:Math.round(v),d=(v:number)=>`${$?'$':'₡'}${cifra(v,l)}`,s=red(b*.1),i=red(b*.13),total=red(b+s+i),es=l==='es',cada=n>1?red(total/n):0;
 return `${d(b)} + ${es?'10 % de servicio':'10% service'} (${d(s)}) + ${es?'13 % de IVA':'13% VAT'} (${d(i)}) = ${d(total)} ${es?'en total':'in total'}.`+(cada?`\n${es?'Entre':'Split by'} ${n}: ${d(cada)} ${es?'cada uno':'each'}${Math.abs(cada*n-total)<.001?'':es?', redondeado':', rounded'}.`:'')+`\n${es?'El IVA se calcula sobre el consumo, no sobre el servicio.':'The VAT is charged on the food and drink, not on the service charge.'}`;
}
