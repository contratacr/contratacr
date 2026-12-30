import {versionDelCatalogo} from '@/lib/data/categories';
import {unaVezPorTexto,unaVezConTodo} from '@/lib/asistente/una-vez';
import {fold} from '@/lib/asistente/flujos/leer';
import {herramientaDeFlujo} from '@/lib/asistente/flujos/motor';
import {certezaDe,objetivoDe} from '@/lib/asistente/objetivo';
import {acceptsRequests} from '@/lib/data/accepts-requests';
import type {Flujo} from '@/lib/asistente/flujos/tipos';
import crear_solicitud from '@/lib/asistente/flujos/crear_solicitud';
import hacer_cotizacion from '@/lib/asistente/flujos/documentos/cotizacion';
import hacer_cv from '@/lib/asistente/flujos/documentos/cv';
import hacer_carta from '@/lib/asistente/flujos/documentos/carta';
import pedir_cotizacion from '@/lib/asistente/flujos/pedir_cotizacion';
import {agregar_servicio,cambiar_precio} from '@/lib/asistente/flujos/cuenta/servicios';
import cambiar_horario from '@/lib/asistente/flujos/cuenta/horario';
import cambiar_zonas from '@/lib/asistente/flujos/cuenta/zonas';
import caso_soporte from '@/lib/asistente/flujos/cuenta/soporte';
import enviar_propuesta from '@/lib/asistente/flujos/cuenta/propuesta';
import favorito from '@/lib/asistente/flujos/cuenta/favorito';
import {GUIADOS} from '@/lib/asistente/flujos/guiados';
import postularme from '@/lib/asistente/flujos/postularme';
import publicar_empleo from '@/lib/asistente/flujos/publicar_empleo';
import publicar_promocion from '@/lib/asistente/flujos/publicar_promocion';

/** Every guided flow, one line each. The first whose `empieza` matches the message starts. */
export const FLUJOS:readonly Flujo[]=[crear_solicitud,pedir_cotizacion,publicar_empleo,publicar_promocion,postularme,hacer_cotizacion,hacer_cv,hacer_carta,
 enviar_propuesta,cambiar_precio,cambiar_horario,cambiar_zonas,agregar_servicio,favorito,caso_soporte,...GUIADOS];

export {herramientaDeFlujo};
export const getFlujo=(id:string)=>FLUJOS.find(f=>f.id===id)??null;
export const flujoDePantalla=(pantalla:string|null)=>pantalla?FLUJOS.find(f=>f.pantalla===pantalla)??null:null;
/** «Publicar un trabajo de pintura»: work to be done, unless a position is named («de pintor», «puesto», «medio tiempo»). */
const TRABAJO_DE=/\b(?:publi\w*|poner|subir|crear|post|create|publish) (?:un |una |a )?(?:trabajo|trabajito|job) (?:de|for|of) (?:un |una |a )?((?:\w+ ?){1,4})/,DE_PLANILLA=/\b(?:empleo|vacante|puesto|plaza|salario|sueldo|jornada|tiempo completo|medio tiempo|full time|part time|por mes|al mes|planilla)\b/,DE_OFICIO=/^(?:\w+(?:ero|era|or|ora|ista|ante|ente|ico|ica|er|ist|ian)s?|(?:\w+ ){1,2}(?:assistant|helper)s?)\b/;
export function esTrabajoPorHacer(texto:string):boolean{
 const t=fold(texto),que=TRABAJO_DE.exec(t)?.[1]?.trim();if(!que||DE_PLANILLA.test(t)||DE_OFICIO.test(que))return false;
 const o=objetivoDe(que.replace(/ (?:en|in|para|for) .*$/,''),'es');return !!o?.servicio&&acceptsRequests(o.servicio)&&certezaDe(que.replace(/ (?:en|in|para|for) .*$/,''))==='segura';
}
/** The name of a document as people write it: «curiculo», «oja de vida», «resme», «cotizasion», «qoute», «carta pa pedir». Only the name is mended, never what they tell. */
export const conBuenaLetra=unaVezPorTexto((t:string)=>t.replace(/\bcurr?[iu]c?[uo]l(?!ar)\w*/g,'curriculum').replace(/\bh?oja (?:de|d) [vb]ida\b/g,'hoja de vida').replace(/\b(?:resme|resumme|rezume|resumee|reusme)\b/g,'resume')
 .replace(/\b(?:cotisacion|cotizasion|cotisasion|cotizacio|cotizaicon|cotisazion|cotizazion)\b/g,'cotizacion').replace(/\b(?:nesesito|nececito|nesecito|necesit|nesecsito)\b/g,'necesito').replace(/\b(?:qoute|quoute|qute)\b/g,'quote').replace(/\b(?:refrence|referance|refernce)(?= letter\b)/g,'reference').replace(/\b(?:aser|acer|haser)(?= (?:un|una|el|la|mi)\b)/g,'hacer').replace(/\bhaceme\b/g,'hagame').replace(/\barmame\b/g,'armeme').replace(/\bescribime\b/g,'escribame').replace(/\b(carta|cotizacion|curriculum) pa\b/g,'$1 para'),100);
/** «Quote: airport shuttle $95 one way»: with its price it is the one they make, not one they ask for. */
const CON_DOLARES=/^\s*(?:cotizaci[oó]n|proforma|quote|estimate)\b(?!.*\b(?:under|less than|below|budget|max\w*|menos de|presupuesto)\b).*(?:\$\s?\d|\d\s?\$)/i;
export const esDocumento=(id:string)=>id==='hacer_cv'||id==='hacer_carta';
/** «Una carta para este anuncio: … enviar currículum»: the document named first, not the one the ad asks for. */
export function documentoNombrado(texto:string):'hacer_cv'|'hacer_carta'|null{
 const t=conBuenaLetra(fold(texto)),carta=t.search(/\b(?:carta(?! de (?:vinos|menu))|(?:cover )?letter(?! size))\b/),cv=t.search(/\b(?:curricul\w*|cv|hoja de vida|resume)\b/);
 if(carta<0&&cv<0)return null;
 // «Ya tengo mi cv, ocupo la carta», «algo para mandar con el currículum»: there the résumé only goes along.
 const acompana=/\b(?:ya tengo|tengo|ya hice|con|junto (?:a|con)|adjunt\w*|ademas del?|envi\w*|mand\w*|adapt\w* a|already have|have|with|send|attach\w*|from|along with) (?:\w+ ){0,2}(?:curricul\w*|cv|hoja de vida|resume)\b/.test(t);
 return cv<0||carta>=0&&(carta<cv||acompana)?'hacer_carta':'hacer_cv';
}
/** With one document half done, naming the other («está en mi currículum») does not change to it: only asking for it does. */
export const pideDocumento=(texto:string)=>/^(?:(?:mejor|ahora|no|perdon|disculpe|ok|bueno|now|actually|instead|please|por favor|primero|first) )*(?:(?:me|le) )?(?:hac\w+|hag\w+|haz|cre[ae]\w*|arm[ae]\w*|prepar\w*|redact\w*|escrib\w*|quiero|necesito|ocupo|make|create|write|build|prepare|i (?:want|need)|need|want)\b.{0,24}\b(?:curricul\w*|cv|hoja de vida|resume|carta|cover letter)\b/.test(conBuenaLetra(fold(texto)));
function leerFlujo(texto:string):Flujo|null{const t=conBuenaLetra(fold(texto)),primero=FLUJOS.find(x=>x.empieza.test(t))??(CON_DOLARES.test(texto)?hacer_cotizacion:null);
 // «Ayúdeme con la carta para este trabajo».
 if(!primero&&documentoNombrado(texto)==='hacer_carta'&&/\b(?:trabajo|puesto|empleo|vacante|brete|aplicar|postular\w*|job|position|apply\w*)\b/.test(t)&&/\b(?:ayud\w*|necesit\w*|ocup\w*|quier\w*|hac\w*|hag\w*|para|help|need|want|write|make|for)\b/.test(t))return hacer_carta;
 const f=primero&&esDocumento(primero.id)?documentoNombrado(texto)==='hacer_carta'?hacer_carta:documentoNombrado(texto)==='hacer_cv'&&hacer_cv.empieza.test(t)?hacer_cv:primero:primero;
 return f===publicar_empleo&&esTrabajoPorHacer(texto)?crear_solicitud:f;}
export const flujoDe=unaVezConTodo(leerFlujo,100,versionDelCatalogo);
