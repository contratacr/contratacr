import {certezaDe} from '@/lib/asistente/objetivo';
import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import {nombraDia,pideDia} from '@/lib/asistente/dias';
import {cualDeLaLista,type Accion} from '@/lib/asistente/interpretar';
import type {Memoria} from '@/lib/asistente/memoria';
import {claveDeAccion,pideConsejo,pideOficio,preguntaSiEsBueno,toca} from '@/lib/asistente/toca';
import {SIN_MATAR} from '@/lib/asistente/cabe';
import {objetivoDe} from '@/lib/asistente/objetivo';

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

/** Round 61: a question of time, of the way to pay or of a size («de 12 mil sirve», of an air conditioner). */
const NO_ES_PRECIO=/\bcuanto (?:(?:tiempo|se|me|nos) )*(?:dura\w*|tarda\w*|demora\w*|aguanta\w*)\b|\bhow long\b|\bway to pay\b|^(?:(?:y|and|uno|una|one) )*(?:de |con |a )?\d+ ?(?:mil|k|btu)?(?: btu)? (?:me )?(?:sirve|alcanza|basta|es suficiente|(?:is )?enough|works)$/;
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
 // «No las quiero matar», with who fumigates on screen.
 if(lista&&SIN_MATAR.test(t)&&/^(?:Fumigaci|Pest)/.test(m.input.que??''))return {a:'no_sirve'};
 if(lista&&pideAVarios(t))return {a:'como_pido'};
 if(lista&&preguntaSiEsBueno(text)&&cualDeLaLista(text,m)>0)return {a:'bueno',n:cualDeLaLista(text,m)};
 // «Find me one, same area», about the list of just now.
 if(lista&&t.split(' ').length<=9&&!PIDE_OTROS.test(t)&&(!accion||accion.a==='mas')&&/^(?:(?:ok|yes|si|please|por favor|entonces|then) )*(?:find|get|show|busqueme|busque|consigame|deme|muestreme) (?:me )?(?:one|un[oa]?)\b/.test(t)&&/\b(?:same (?:area|place|zone)|there|misma zona|mismo lugar|ahi)\b/.test(t)&&!certezaDe(text))return {a:'buscar',servicio:'',lugar:'',repite:true};
 // «¿Quién la hace?», «who builds them»: those of the list.
 if(lista&&t.split(' ').length<=4&&/^(?:(?:y|and|entonces|ok) )*(?:quien(?:es)? (?:l[oa]s? )(?:hace[n]?|arregla[n]?|instala[n]?|construye[n]?|repara[n]?)|who (?:does|do|builds?|makes?|fixes|installs?) (?:it|that|them|those|this))$/.test(t))return {a:'buscar',servicio:'',lugar:'',repite:true};
 // «Que admita perros», about the places on screen: what only they can say.
 if(lista&&t.split(' ').length<=7&&/^(?:(?:pero|y|and|but) )*(?:que|q|that) (?:admit\w*|acept\w*|permit\w*|dej\w*|accepts?|allows?|takes?)\b/.test(t)&&(!accion||!accion.a.startsWith('pregunta')))return {a:'pregunta_a_todos'};
 const consejo=m?.tool==='buscar_opciones'&&(!accion||['fija','pregunta_a_todos','dato','sin_categoria','no_claro','otra_cosa','detalle','mas'].includes(accion.a)||accion.a==='buscar'&&!accion.lugar)&&!!objetivoDe(m.input.que??'','es')?.servicio?pideConsejo(text,m.input.que):null;
 if(consejo)return {a:'consejo',cual:consejo};
 if(!accion)return null;
 // Work for somebody that no category does: said like that, and the request is the way out.
 if((accion.a==='sin_categoria'||accion.a==='fija'&&accion.tema==='fuera')&&pideOficio(text))return {a:'no_sirve'};
 // A breakfast place «with vegan options» is still a breakfast place.
 if(lista&&accion.a==='buscar'&&accion.servicio&&!accion.lugar&&CON_ALGO.test(t)&&DIETA.test(t)&&deComer(m.input.que)&&deComer(accion.servicio)&&!DIETA.test(fold(m.input.que??'')))return {a:'ademas',otra:accion.servicio};
 // Round 61: how long it takes, how it is paid or whether «de 12 mil» is enough is not its price.
 if(leida&&m?.tool==='buscar_opciones'&&accion.a==='precio'&&NO_ES_PRECIO.test(t)&&!/\b(?:precios?|cobr\w*|cuest\w*|how much|prices?|charg\w*|costs?)\b/.test(t))return {a:'dato'};
 // «Does that change anything?»: a question is not «show me more».
 if(accion.a==='mas'&&lista&&PREGUNTA.test(text)&&!PIDE_OTROS.test(t))return leida?{a:'pregunta_a_todos'}:null;
 // The ratings are next to each name.
 if(lista&&(RESENAS.test(t)||preguntaSiEsBueno(text))&&(accion.a==='pregunta_a_todos'||accion.a==='dato'||accion.a==='detalle'&&!accion.n))return {a:'mejor'};
 if(accion.a==='sitio'&&accion.tema==='eliminar_cuenta'&&!CUENTA.test(t)){const x=deSuSolicitud(text,antes);return x?{a:'sitio',tema:x}:/\b(?:borr|elimin|delet|cerrar|close)/.test(t)&&toca('sitio:eliminar_cuenta',text,antes)?accion:{a:'no_claro'};}
 if(accion.a==='fija'&&accion.tema==='ccr_datos'&&!DE_DATOS.test(t))return [...antes.slice(-3),text].some(hablaDeFavoritos)?{a:'sitio',tema:'favoritos'}:antes.slice(-2).some(x=>DE_DATOS.test(fold(x)))?accion:{a:'fija',tema:'ccr_sin_dato'};
 // A fixed answer only for its own question (toca.ts).
 const clave=claveDeAccion(accion);
 if(clave&&!toca(clave,text,antes)){
  if(!leida)return null;
  if(lista&&PREGUNTA.test(text))return {a:'pregunta_a_todos'};
  return lista?{a:'dato'}:pideConsejo(text)?{a:'consejo',cual:pideConsejo(text)!}:PREGUNTA.test(text)&&/^fija:ccr_|^sitio:/.test(clave)?{a:'fija',tema:'ccr_sin_dato'}:{a:'no_claro'};
 }
 return accion;
}
/** «Can I ask several of them for a quote at once?». */
const pideAVarios=(t:string)=>t.split(' ').length<=16&&/\b(?:vari[oa]s|a tod[oa]s|a la vez|al mismo tiempo|several|all of them|at once|at the same time|multiple|more than one|mas de un[oa]|(?:a|de|of|ask|with) (?:dos|tres|cuatro|cinco|two|three|four|five)|(?:two|three|four|five) of them)\b/.test(t)&&/\b(?:cotiz\w*|cotic\w*|precios?|presupuestos?|quotes?|prices?|estimates?)\b/.test(t)&&/\b(?:pedir\w*|pido|pida\w*|solicit\w*|preguntar\w*|ask|get|request|cotic\w*)\b/.test(t);
const CON_ALGO=/^(?:(?:y|pero|and|but|ojala|ideally|uno|one) )*(?:con|with|que (?:tenga\w*|haya|ofrezca\w*|sirvan?)|(?:that|which) (?:has|have|serves?|offers?)|(?:tienen?|hay|do they have|have)) /,DIETA=/\b(?:vegan\w*|vegetarian\w*|sin gluten|gluten free|keto|kosher|halal|light|saludable\w*|healthy)\b/;
const deComer=(que?:string)=>['restaurantes','cafes'].includes(objetivoDe(que??'','es')?.pagina?.section??objetivoDe(que??'','en')?.pagina?.section??'');
