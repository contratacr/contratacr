import {certezaDe} from '@/lib/asistente/objetivo';
import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import {nombraDia,pideDia} from '@/lib/asistente/dias';
import {cualDeLaLista,type Accion} from '@/lib/asistente/interpretar';
import type {Memoria} from '@/lib/asistente/memoria';

/**
 * WHAT WAS UNDERSTOOD IS CHECKED AGAINST THE WORDS (25-Dec-2026, round 45), whoever read it: the rules or the model. «More options» needs somebody
 * asking for others, «open now» is not «on Sundays», deleting the account needs an account in the message, and what is on screen (the ratings) is
 * not denied. What does not pass goes to what it can be, or to the model when only the rules said it. Pure.
 */
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const PREGUNTA=/\?\s*$/;
/** They want others: said with one of these words, or by turning down the ones shown. */
const PIDE_OTROS=/\b(?:otr[oa]s?|mas|more|others?|another|else|different|distint[oa]s?|diferentes?|alternativas?|alternatives?|opcion(?:es)?|options?|ningun[oa]?|none|neither|nobody|nothing|nada|nadie|no (?:hay|me|sirven?|es|son|quiero)|(?:dont|didnt|not) (?:like|want|trust|work|it|that|these|those|this)|too (?:far|expensive|pricey|big|small|busy|old|fancy|much)|muy|demasiado|ya (?:los |las |lo |la )?(?:vi|llame|escribi|probe|fui|conozco)|(?:already|ive) (?:saw|seen|called|tried)|aparte|besides|other than|any(?:one|thing) (?:cheaper|closer|better|like)|any$)\b/;
/** What the last words ask for: «ya llamé a la agencia y sale carísimo, otra opción». */
const TERMINA_EN_OTROS=/(?<!\b(?:is|its|or|that|thats|es|for|de|para|with|con) )\b(?:(?:alguna |hay |any )?otras? opcion(?:es)?|algun[oa]? otr[oa]|(?:an)?other options?|someone else|somewhere else|something else|anyone else|alguien mas)$/;
const RESENAS=/\b(?:resenas?|reviews?|ratings?|calificacion(?:es)?|estrellas|stars|opiniones)\b/;
const CUENTA=/\b(?:cuenta|account|perfil|profile|registro|registrad[oa]|usuario|mis datos|my data|my info\w*|darme de baja|irme|salir(?:me)?|borrarme|quitarme|leave|quit|unsubscribe|todo lo mio)\b/;
const DE_DATOS=/\b(?:telefono|celular|numero|whatsapp|correo|direccion|datos|informacion|cedula|identificacion|privad[oa]|privacidad|phone|number|e ?mail|address|data|info|information|private|privacy|personal|anonym\w*|anonim[oa]|quien (?:me )?ve|who (?:can )?sees?)\b/;
/** «La solicitud», «publicar lo que ocupo»: what «it» may be in the next messages. */
const HABLA_DE_SOLICITUD=/\b(?:solicitud\w*|publi(?:c|qu)\w*|request|post(?:ed|ing)?|me (?:coticen|manden (?:precios?|propuestas?))|(?:pon(?:er|go)|sub(?:ir|o)) lo que (?:ocupo|necesito|busco)|get quotes)\b/;
const LA='(?:la|lo|it|that|esa|eso)',QUITA='(?:borr|quit|elimin|cierr|cerr|baj|cancel|delet|remov|clos)',CAMBIA='(?:edit|cambi|corrij|corrig|modific|chang|updat)';
const conPronombre=(v:string)=>new RegExp(`\\b(?:la|lo) (?:\\w+ ){0,2}?${v}\\w*|\\b${v}\\w{0,4}(?:l[ao])\\b|\\b(?:${v}\\w*|take) ${LA}\\b|\\btake ${LA} (?:down|off)\\b`);
const LA_QUITA=conPronombre(QUITA),LA_CAMBIA=conPronombre(CAMBIA);
/** «¿Cómo la borro si ya consigo a alguien?», after talking about posting a request: that request. */
export function deSuSolicitud(text:string,antes:readonly string[]):'cerrar'|'editar_solicitud'|null{
 const t=fold(text);if(t.split(' ').length>16||CUENTA.test(t)||/\b(?:cita|reserva\w*|booking|resena|review|foto|curriculum|carta|cotizacion)\b/.test(t)||!antes.slice(-4).some(x=>HABLA_DE_SOLICITUD.test(fold(x))))return null;
 return LA_QUITA.test(t)?'cerrar':LA_CAMBIA.test(t)&&/\b(?:como|puedo|se puede|donde|how|can|where|despues|later)\b/.test(t)?'editar_solicitud':null;
}
/** Something kept with the heart: a place, a profile. Never a file nor money. */
const GUARDA=/\b(?:favorit[oa]s?|favou?rites?|(?:guard(?:o|ar|e|arl[oa]s?|ad[oa]s?)|sav(?:e|ed|ing)|bookmark\w*) (?:\w+ ){0,3}(?:perfil(?:es)?|lugar(?:es)?|negocios?|restaurantes?|sodas?|hoteles|profesional(?:es)?|places?|profiles?|restaurants?|businesses|pros|listings?|lista|list)|(?:lugares|perfiles|places|profiles|ones) (?:que )?(?:me gust\w+|i like[d]?|guard\w+|i saved?))\b/;
export const hablaDeFavoritos=(text:string)=>GUARDA.test(fold(text));

/** `segura`: false when only the rules said it, so the model can still read the message (null). */
export function comprobar(accion:Accion|null,text:string,m:Memoria|null,antes:readonly string[],leida:boolean):Accion|null{
 const t=fold(text),lista=m?.tool==='buscar_opciones'&&m.items.length>0;
 if(lista&&!lugarEnFrase(text)&&t.split(' ').length<=14&&!certezaDe(text)&&TERMINA_EN_OTROS.test(t))return {a:'mas'};
 // Of one of them, its own hours.
 if(lista&&nombraDia(text)&&t.split(' ').length<=12&&accion&&['pregunta_a_todos','dato'].includes(accion.a)&&cualDeLaLista(text,m)>0)return {a:'detalle',n:cualDeLaLista(text,m),tema:'horario'};
 if(lista&&accion?.a==='detalle'&&!accion.n&&accion.tema==='horario'){
  if(nombraDia(text))return {a:'dia'};
  // «¿Y ahora está abierto alguno?»: which ones, not which one.
  if(/\b(?:abiert[oa]s?|open)\b/.test(t)&&/\b(?:ahora|ahorita|hoy|now|today)\b/.test(t)&&/\b(?:algun[oa]?s?|any|cual(?:es)?|which)\b/.test(t))return {a:'abierto'};
 }
 // «That one is too far, anything closer to that mall?»: where, not a phone.
 if(lista&&accion&&(accion.a==='dato'||accion.a==='pregunta_a_todos'||accion.a==='detalle'&&!accion.n)&&!lugarEnFrase(text)&&/\b(?:too far|muy lejos|queda lejos|quedan lejos|closer to|nearer to|mas cerca)\b/.test(t))return {a:'cerca'};
 if(lista&&pideDia(text)&&t.split(' ').length<=12&&!lugarEnFrase(text)&&(!accion?!certezaDe(text):accion.a==='abierto'||accion.a==='dato'||accion.a==='pregunta_a_todos'||accion.a==='detalle'&&!accion.n))return {a:'dia'};
 if(!accion)return null;
 // «Does that change anything?»: a question is not «show me more».
 if(accion.a==='mas'&&lista&&PREGUNTA.test(text)&&!PIDE_OTROS.test(t))return leida?{a:'pregunta_a_todos'}:null;
 // The ratings are next to each name.
 if(lista&&RESENAS.test(t)&&(accion.a==='pregunta_a_todos'||accion.a==='dato'||accion.a==='detalle'&&!accion.n))return {a:'mejor'};
 if(accion.a==='sitio'&&accion.tema==='eliminar_cuenta'&&!CUENTA.test(t)){const x=deSuSolicitud(text,antes);return x?{a:'sitio',tema:x}:/\b(?:borr|elimin|delet|cerrar|close)/.test(t)?accion:{a:'no_claro'};}
 if(accion.a==='fija'&&accion.tema==='ccr_datos'&&!DE_DATOS.test(t))return [...antes.slice(-3),text].some(hablaDeFavoritos)?{a:'sitio',tema:'favoritos'}:antes.slice(-2).some(x=>DE_DATOS.test(fold(x)))?accion:{a:'fija',tema:'ccr_sin_dato'};
 return accion;
}
