import {plegado} from '@/lib/asistente/plegar';
import {fichaAbierta} from '@/lib/asistente/pagina';
import type {ToolResult} from '@/lib/asistente/types';

/**
 * Forma de las respuestas de /api/asistente y ayudas puras de la ruta (sin servidor: los tests de node las cargan).
 * Una respuesta es un ToolResult; la respuesta guiada de siempre agrega sus tarjetas de profesionales y la sugerencia
 * de servicio, y las preguntas pueden traer chips (respuestas de un toque).
 */
export type ProfesionalEnRespuesta={id:string;name:string;avatarUrl:string|null;service:string;location:string;verified:boolean;rating:number|null;reviewCount:number;price:string|null;profileHref:string;requestHref:string;actionHref:string;actionLabel:string;hours?:string|null;hoursConfirmed?:boolean};
export type AsistenteReply=
 |(Extract<ToolResult,{kind:'answer'}>&{professionals?:ProfesionalEnRespuesta[];suggestedService?:string|null;serviceId?:string|null;action?:string|null;selectedResultIndex?:number|null})
 |Extract<ToolResult,{kind:'question'}>
 |Extract<ToolResult,{kind:'confirm'}>
 |Extract<ToolResult,{kind:'draft'}>;

/** serviceId: el servicio que la respuesta guiada ya entendió en ese turno (lo usa al contestar «¿en qué zona?»). */
export type Turno={role:'user'|'assistant';content:string;serviceId?:string|null};
/** Últimos 8 turnos, 400 caracteres cada uno: lo demás no se manda. */
export function limpiarHistorial(raw:unknown,turnos=8,/** A resume does not fit in 400 (round 90). */largo=400):Turno[]{
 if(!Array.isArray(raw))return [];
 return raw.slice(-turnos).flatMap(item=>{
  const role=(item as {role?:unknown})?.role,content=(item as {content?:unknown})?.content,serviceId=(item as {serviceId?:unknown})?.serviceId;
  if((role!=='user'&&role!=='assistant')||typeof content!=='string'||!content.trim())return [];
  return [{role,content:content.trim().slice(0,largo),...(typeof serviceId==='string'&&/^[a-z0-9_-]{1,80}$/.test(serviceId)?{serviceId}:{})}];
 });
}
/** The whole chat, only for the rules that keep an account or a document of many messages (round 67); the model still gets the last 8. */
export const CHARLA_MAX=40,CHARLA_LARGO=900;
/** Presupuesto de entrada por petición: 1200 caracteres del mensaje y 2400 de historial (se quitan los más viejos). */
export function presupuestoDeTexto(text:string,history:Turno[]){
 const limpio=text.replace(/\s+/g,' ').trim().slice(0,1200);
 const out:Turno[]=[];let total=0;
 for(const turno of [...history].reverse()){if(total+turno.content.length>2400)break;total+=turno.content.length;out.unshift(turno);}
 return {text:limpio,history:out};
}

export type Superficie='inicio'|'perfil'|'negocio'|'resultados'|'asistente'|'otro';
const SUPERFICIES:readonly Superficie[]=['inicio','perfil','negocio','resultados','asistente','otro'];
/** Dónde se abrió el asistente (para los registros y la respuesta guiada). Solo una ruta relativa, nunca una URL externa. */
export function contextoDeApertura(raw:unknown):{surface:Superficie;path:string;slug:string|null}{
 const r=(raw??{}) as {surface?:unknown;path?:unknown;slug?:unknown};
 const path=typeof r.path==='string'&&r.path.startsWith('/')&&!r.path.startsWith('//')?r.path.slice(0,200):'/';
 // Whether a profile is open is read from the address, here and only here: what the browser says about it is not used.
 const ficha=fichaAbierta(path),slug=ficha?.tipo==='profesional'?ficha.slug:null,dicha=SUPERFICIES.includes(r.surface as Superficie)?r.surface as Superficie:'otro';
 const surface=slug?'perfil':dicha==='perfil'?'resultados':dicha;
 return {surface,path,slug};
}

const SERVICIOS_EJEMPLO={es:['Fontanería','Limpieza','Restaurantes','Ferreterías'],en:['Plumbing','Cleaning','Restaurants','Hardware stores']};
const PROVINCIAS=['San José','Alajuela','Cartago','Heredia','Guanacaste','Puntarenas','Limón'];
/** Chips para contestar de un toque cuando el asistente pregunta la zona o el servicio. */
export function chipsParaPregunta(text:string,locale:'es'|'en'='es'):string[]{
 const t=plegado(text);
 if(/\b(que necesita|que busca|what do you need|what are you looking for)\b/.test(t))return SERVICIOS_EJEMPLO[locale];
 if(/\b(zona|provincia|canton|distrito|donde|area|where|province)\b/.test(t))return PROVINCIAS;
 if(/\b(servicio|tipo de trabajo|service)\b/.test(t))return SERVICIOS_EJEMPLO[locale];
 return [];
}

const str=(v:unknown)=>typeof v==='string'&&v.trim()?v:null;
/** La respuesta guiada de /api/ai-assistant en la forma única. Sin enlace ni resultados y terminando en «?» es una pregunta. */
export function respuestaGuiadaAReplies(payload:Record<string,unknown>,locale:'es'|'en'='es'):AsistenteReply[]{
 const text=String(payload.answer??'').trim();
 const href=str(payload.searchHref),ctaLabel=str(payload.ctaLabel);
 const professionals=Array.isArray(payload.professionals)?payload.professionals as ProfesionalEnRespuesta[]:[];
 const suggestedService=str(payload.suggestedService);
 if(!href&&!professionals.length&&!suggestedService&&/\?\s*$/.test(text)){
  const chips=chipsParaPregunta(text,locale);
  return [{kind:'question',text,...(chips.length?{chips}:{})}];
 }
 return [{kind:'answer',text,href:href&&ctaLabel?href:null,ctaLabel:href&&ctaLabel?ctaLabel:null,professionals,suggestedService,serviceId:str(payload.serviceId),action:str(payload.action),selectedResultIndex:Number.isInteger(payload.selectedResultIndex)?payload.selectedResultIndex as number:null}];
}
