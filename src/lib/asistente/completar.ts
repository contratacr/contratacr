import {pideFactura,temaDeCuenta} from '@/lib/asistente/limites';
import {noEraEso} from '@/lib/asistente/correccion';
import {objetivoDe} from '@/lib/asistente/objetivo';
import {conLugar,esNombreDeLugar,lugarDe,lugarDudoso,lugarEnFrase,planBusqueda,yaAclarado,type LugarDudoso} from '@/lib/asistente/tools/buscar/entender';

/**
 * A message that only means something after the one before, written in full: «Poás» after «un plomero en San Pedro», «y también el correo»
 * after «cambiar mi teléfono», «Pavas» alone. The rest of the assistant reads the full one, and never guesses from the loose words. Pure.
 */
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
/** Said around a place and nothing else: «no, el de Poás», «it's the one in Barva». */
const ALREDEDOR=/^(?:(?:no|si|es|era|seria|perdon|disculpe|digo|mejor|el|la|lo|que|esta|queda|de|del|en|por|canton|provincia|distrito|barrio|yes|its|it|is|sorry|i|mean|meant|the|one|in|at|from|near|canton|province|y|and|pero|but|a|al|to)(?: |$))*$/;
const soloAlrededor=(t:string,frase:string)=>ALREDEDOR.test(` ${fold(t)} `.replace(` ${frase} `,' ').replace(/\s+/g,' ').trim());
/** Names of a district that alone say nothing about a place. */
const NO_DICE_LUGAR=/^(?:oriental|occidental|central|mercado|catedral|hospital|carmen|colon|jardin|volcan|granja)$/;
/** «Pavas», «mejor en Escalante»: a place and nothing else. */
export function lugarSolo(text:string,idioma:'es'|'en'):{etiqueta:string;/** As it was written. */frase:string}|null{
 const t=fold(text);if(!t||t.split(' ').length>8||/\?\s*$/.test(text)&&!/^(?:y|and|en|in|what about|how about|que tal)\b/.test(t))return null;
 const hit=lugarEnFrase(text);if(hit)return soloAlrededor(text,hit.frase)?{etiqueta:hit.lugar.etiqueta,frase:hit.frase}:null;
 // A neighbourhood or a district without «en» before it; «hospital» or «flores» are also things.
 const suelto=t.replace(/^(?:(?:no|si|mejor|perdon|digo|sorry|yes|y|and|ok|pero|but|then|what about|how about|que tal) )+/,''),l=suelto.split(' ').length<=4&&!NO_DICE_LUGAR.test(suelto)&&esNombreDeLugar(suelto)&&!objetivoDe(suelto,idioma)?lugarEnFrase(`en ${suelto}`):null;
 return l&&l.frase===suelto?{etiqueta:l.lugar.etiqueta,frase:suelto}:null;
}
/** Of the places with one name, the ones that match what was answered. */
function elegidos(d:LugarDudoso,text:string,/** Which one was just asked. */preguntado:boolean):LugarDudoso['sitios']{
 // «The Heredia one, not Pérez Zeledón»: the one they rule out is not the answer.
 const nombres=[...new Set(d.sitios.flatMap(l=>[l.canton,l.provincia]).filter((n):n is string=>!!n).map(fold))],todo=` ${fold(text)} `,sinNo=nombres.reduce((x,n)=>x.replace(new RegExp(` (?:y |and )?(?:no|not) (?:(?:el|la|the|that|in|en|de|of|one) )*${n}(?= )`),' '),todo),t=nombres.some(n=>sinNo.includes(` ${n} `))?sinNo:todo,dicho=(n:string|null)=>!!n&&t.includes(` ${fold(n)} `),limpio=(n:string)=>ALREDEDOR.test(t.replace(` ${fold(d.nombre)} `,' ').replace(` ${fold(n)} `,' ').replace(/\s+/g,' ').trim());
 const canton=d.sitios.filter(l=>l.canton!==l.provincia&&dicho(l.canton)&&fold(l.canton!)!==fold(d.nombre)&&limpio(l.canton!));if(canton.length)return canton;
 const provincia=d.sitios.filter(l=>dicho(l.provincia)&&limpio(l.provincia)&&(!d.habitual||preguntado));
 return provincia.length>1&&provincia.some(l=>l.canton===l.provincia)?provincia.filter(l=>l.canton===l.provincia):provincia;
}
/** The data of one's own account that are said after another: «y el correo», «my password too». */
const DATO='(?:correo(?: electronico)?|email|e ?mail|contrasena|clave|password|nombre|name|foto|photo|picture|telefono|celular|phone(?: number)?|numero|number)',CUAL:[RegExp,string,string][]=[[/correo|mail/,'correo','email'],[/contrasena|clave|password/,'contraseña','password'],[/nombre|^name/,'nombre','name'],[/foto|photo|picture/,'foto','photo'],[/./,'teléfono','phone number']];
const OTRO_DATO=new RegExp(`^(?:(?:y|e|and|ok|bueno|tambien|also|ahora|now|que|what|how|about|hay|pero|but|quiero|i want to|need to|cambiar|cambie|change|then|entonces|con) )*(?:(?:el|la|mi|the|my) )?(${DATO})(?: (?:tambien|also|too|as well|de (?:la|mi) cuenta|on my account|please|por favor|porfa))*$`);
/** «Cambiar mi correo»: something of the account that is changed there. */
const DE_CUENTA=/\b(?:cambi\w*|actualiz\w*|chang\w*|updat\w*)\b.{0,16}\b(?:mi|my)\b.{0,12}\b(?:correo|email|contrasena|password|clave|nombre|name|foto|photo|telefono|phone|numero|number)\b/;

/** `antes`: what was written before, already in full, oldest first. */
export function completar(text:string,antes:readonly string[],idioma:'es'|'en'):string{
 const previo=antes.at(-1)??'',t=fold(text);if(!t||t.length>80)return text;
 const dudoso=previo?lugarDudoso(previo):null;
 if(dudoso){
  const l=elegidos(dudoso,text,!dudoso.habitual||!!lugarSolo(previo,idioma));
  if(l.length)return conLugar(previo,dudoso.frase,l.length===1?l[0]!.etiqueta:`${dudoso.nombre}, ${l[0]!.provincia}`);
  // None of them: another place for the same need.
  const otro=dudoso.habitual?null:lugarSolo(text,idioma);if(otro&&!lugarDudoso(text)&&!lugarSolo(previo,idioma))return conLugar(previo,dudoso.frase,otro.etiqueta);
 }
 // «El de Heredia», after «en Santo Domingo»: which one it is, not the whole province.
 const cerca=previo&&!dudoso?lugarEnFrase(previo):null,prov=cerca?.lugar.cantonId&&cerca.lugar.canton!==cerca.lugar.provincia?fold(cerca.lugar.provincia):'';
 if(prov&&new RegExp(`^(?:(?:no|si|es|era|yes|its|it is|perdon|sorry) )*(?:(?:el|la) (?:de|que (?:esta|queda) en)|(?:the|that) one in|(?:the )?(?=${prov} one)) ?${prov}(?: one)?$`).test(t))return `${idioma==='en'?'in':'en'} ${cerca!.frase}`;
 const dato=OTRO_DATO.exec(t)?.[1];
 if(dato&&(temaDeCuenta(previo)==='telefono'||DE_CUENTA.test(fold(previo)))){const x=CUAL.find(([r])=>r.test(dato))!;return idioma==='en'?`change my ${x[2]}`:`cambiar mi ${x[1]}`;}
 // «Bueno, una cotización entonces», after being told that invoices are not made here.
 if(pideFactura(previo)&&(/^(?:\w+ ){0,5}(?:cotizacion|proforma|quote|estimate)\b/.test(t)&&t.split(' ').length<=6||/^(?:(?:ok|bueno|si|yes) ?)*(?:dele|dale|si|yes|sure|hagamosla|lets do it|esta bien)?$/.test(t)))return idioma==='en'?'make a quote':'hacer una cotización';
 if(!lugarEnFrase(text)){const l=lugarSolo(text,idioma);if(l)return `${idioma==='en'?'in':'en'} ${l.frase}`;}
 // «Not that», and then «a surf instructor»: something else, where they were looking.
 if(noEraEso(previo)&&/^(?:un|una|unos|unas|a|an|some) /.test(t)&&t.split(' ').length<=8&&!/\?\s*$/.test(text)&&!lugarEnFrase(text)){
  const donde=antes.slice(-4,-1).map(x=>lugarEnFrase(x)).findLast(Boolean);
  if(donde)return `${text.trim().replace(/[.!]+$/,'')} ${idioma==='en'?'in':'en'} ${donde.lugar.etiqueta}`;
 }
 // «Montes de Oca», and then «un dentista».
 if(previo&&t.split(' ').length<=8&&!/\?\s*$/.test(text)&&antes.every(x=>lugarSolo(x,idioma))&&!lugarEnFrase(text)){
  const l=lugarSolo(previo,idioma),plan=l?planBusqueda(text,idioma):null;
  if(l&&plan?.confianza==='alta')return `${text.trim().replace(/[.!]+$/,'')} ${idioma==='en'?'in':'en'} ${lugarDudoso(previo)?l.frase:l.etiqueta}`;
 }
 return text;
}
/** The whole conversation, the last messages read with the ones before. */
export const completarTodos=(mensajes:readonly string[],idioma:'es'|'en'):string[]=>mensajes.reduce<string[]>((l,m,i)=>[...l,i<mensajes.length-6?m:completar(m,l,idioma)],[]);
/** The place has to be asked: its name is in several cantons and nothing says which. `cerca`: where the last search was. */
export function lugarPorPreguntar(text:string,idioma:'es'|'en',cerca?:string,/** As it was written. */escrito=text,/** What was said on both sides: which of them it is was already settled. */dicho:readonly string[]=[]):{texto:string}|LugarDudoso|null{
 const d=lugarDudoso(text);if(!d)return null;
 const zona=cerca?lugarDe(cerca):null,suyo=zona?.cantonId?d.sitios.find(l=>l.cantonId===zona.cantonId):null;
 const ya=suyo??yaAclarado(d,dicho);if(ya)return {texto:conLugar(text,d.frase,ya.etiqueta)};
 return d.habitual&&(!lugarSolo(escrito,idioma)||/\b(?:en|por|de|in|near|around|at)\b/i.test(escrito))?null:d;
}
