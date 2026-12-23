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
const TRABAJO_DE=/\b(?:publi\w*|poner|subir|crear|post|create|publish) (?:un |una |a )?(?:trabajo|trabajito|job) (?:de|for|of) (?:un |una |a )?((?:\w+ ?){1,4})/,DE_PLANILLA=/\b(?:empleo|vacante|puesto|plaza|salario|sueldo|jornada|tiempo completo|medio tiempo|full time|part time|por mes|al mes|planilla)\b/,DE_OFICIO=/^(?:\w+(?:ero|era|or|ora|ista|ante|ente|ico|ica|er|ist|ian)s?)\b/;
export function esTrabajoPorHacer(texto:string):boolean{
 const t=fold(texto),que=TRABAJO_DE.exec(t)?.[1]?.trim();if(!que||DE_PLANILLA.test(t)||DE_OFICIO.test(que))return false;
 const o=objetivoDe(que.replace(/ (?:en|in|para|for) .*$/,''),'es');return !!o?.servicio&&acceptsRequests(o.servicio)&&certezaDe(que.replace(/ (?:en|in|para|for) .*$/,''))==='segura';
}
export function flujoDe(texto:string):Flujo|null{const t=fold(texto),primero=FLUJOS.find(x=>x.empieza.test(t))??null;
 // «Una carta para este anuncio: … enviar currículum»: the document named first, not the one the ad asks for.
 const carta=t.search(/\b(?:carta|cover letter)\b/),cv=t.search(/\b(?:curricul\w*|cv|hoja de vida|resume)\b/);
 const f=primero===hacer_cv&&carta>=0&&carta<cv&&hacer_carta.empieza.test(t)?hacer_carta:primero===hacer_carta&&cv>=0&&cv<carta&&hacer_cv.empieza.test(t)?hacer_cv:primero;
 return f===publicar_empleo&&esTrabajoPorHacer(texto)?crear_solicitud:f;}
