import type {ToolContext} from '@/lib/asistente/types';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';

/**
 * Ayudas compartidas de las herramientas «crear» (docs/asistente/plan.md). Este archivo no importa nada del servidor
 * arriba: todo lo pesado se carga con `await import()` dentro de las funciones, así el registro sigue puro y los tests de
 * node lo cargan sin red. Los tests reemplazan `servidor` por dobles.
 */

export type RespuestaRuta={ok:boolean;status:number;data:Record<string,unknown>};
type Handler=(req:never)=>Promise<Response|undefined>;
// Cliente Supabase mínimo que usan las herramientas (el real es el de @supabase/ssr con la sesión de la persona).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ClienteDb=any;

export const servidor={
 /** Supabase con la sesión (cookies) de la persona: todo lo que lee o escribe pasa por RLS. */
 async db():Promise<ClienteDb>{
  const {createClient}=await import('@/lib/supabase/server');
  return createClient();
 },
 /** The person of the session, for what only needs to know who it is. Whoever needs the e-mail asks `auth.getUser`. */
 async persona(db:ClienteDb):Promise<{id:string}|null>{
  return process.env.SESSION_DOORS_D1==='1'?(await (await import('@/lib/session/gateway')).personAtDoor(db)).person:(await db.auth.getUser()).data.user;
 },
 /**
  * Llama un handler de ruta EXISTENTE (el mismo código que usa el formulario) con la sesión de la petición del asistente.
  * Así publicar una solicitud o un empleo desde el asistente pasa por las mismas validaciones, RLS y auditoría.
  */
 async ruta(cargar:()=>Promise<Handler>,path:string,body:unknown,ctx:ToolContext):Promise<RespuestaRuta>{
  if(!ctx.req)return {ok:false,status:0,data:{}};
  const [{NextRequest},handler]=await Promise.all([import('next/server'),cargar()]);
  const headers=new Headers(ctx.req.headers);
  headers.set('content-type','application/json');headers.delete('content-length');
  const req=new NextRequest(new URL(path,ctx.req.url),{method:'POST',headers,body:JSON.stringify(body)});
  const res=await handler(req as never);
  const data=await res?.json().catch(()=>({})) as Record<string,unknown>;
  return {ok:!!res?.ok,status:res?.status??0,data:data&&typeof data==='object'?data:{}};
 },
 /** Reads with the GET of an existing route, with the session of the person. */
 async consulta(cargar:()=>Promise<Handler>,path:string,ctx:ToolContext):Promise<RespuestaRuta>{
  if(!ctx.req)return {ok:false,status:0,data:{}};
  const handler=await cargar(),headers=new Headers(ctx.req.headers);headers.delete('content-type');headers.delete('content-length');
  const res=await handler(new Request(new URL(path,ctx.req.url),{headers}) as never);
  const data=await res?.json().catch(()=>({})) as Record<string,unknown>;
  return {ok:!!res?.ok,status:res?.status??0,data:data&&typeof data==='object'?data:{}};
 },
 /** The same, for a route that receives a form (multipart). */
 async formulario(cargar:()=>Promise<Handler>,path:string,campos:Record<string,string>,ctx:ToolContext):Promise<RespuestaRuta>{
  if(!ctx.req)return {ok:false,status:0,data:{}};
  const handler=await cargar(),headers=new Headers(ctx.req.headers),form=new FormData();
  headers.delete('content-type');headers.delete('content-length');
  for(const [k,v] of Object.entries(campos))form.set(k,v);
  const res=await handler(new Request(new URL(path,ctx.req.url),{method:'POST',headers,body:form}) as never);
  const data=await res?.json().catch(()=>({})) as Record<string,unknown>;
  return {ok:!!res?.ok,status:res?.status??0,data:data&&typeof data==='object'?data:{}};
 },
 /** Whether a professional answers in the app (the same check as «Solicitar cotización»); in doubt, no: WhatsApp. */
 async recibeEnLaApp(viewerId:string,professionalId:string,profileId:string):Promise<boolean>{
  try{const {contactAvailability}=await import('@/lib/direct-chat/availability');return (await contactAvailability(viewerId,[{id:professionalId,profileId}],true))[professionalId]===true;}catch{return false;}
 },
 /** The newest record of today with these values, for a «Confirmar» whose answer was lost. RLS and the owner column keep it own. */
 async reciente(tabla:string,valores:Record<string,string>,columnas='id'):Promise<Record<string,unknown>|null>{
  let q=(await this.db()).from(tabla).select(columnas);
  for(const [k,v] of Object.entries(valores))q=q.eq(k,v);
  const {data}=await q.gte('created_at',new Date(Date.now()-86400000).toISOString()).order('created_at',{ascending:false}).limit(1);
  return data?.[0]??null;
 },
 /** The private data of the own account. `phone` and `cedula` cannot be read from the tables with a session (migration 047). */
 async miPerfil(ctx:ToolContext):Promise<Record<string,unknown>|null>{
  if(!ctx.user)return null;
  const {data}=await (await this.db()).rpc('get_my_profile'),p=Array.isArray(data)?data[0]:data;
  return p&&p.id===ctx.user.id?p:null;
 },
 /** Vacía la caché de perfiles públicos después de cambiar un perfil (mejor esfuerzo). */
 async refrescarPerfiles(){
  try{const {invalidateProfessionalCache}=await import('@/lib/cache/professional-revision');await invalidateProfessionalCache();}catch{/* la ficha se refresca sola al vencer */}
  await (await import('@/lib/data-d1')).refreshAreas('enlaces','barra','personas','propia');// el nombre del negocio, en su dirección, en la barra y en Mensajes
 },
};

export const prefijo=(ctx:Pick<ToolContext,'locale'>)=>prefijoDeIdioma(ctx.locale);
/** The text in the language of the conversation. */
export const l=(ctx:Pick<ToolContext,'locale'>,es:string,en:string)=>({es,en})[ctx.locale];
export const SESION=(ctx:Pick<ToolContext,'locale'>)=>l(ctx,'Su sesión expiró. Inicie sesión nuevamente.','Your session expired. Sign in again.');
export const SIN_PERFIL=(ctx:Pick<ToolContext,'locale'>)=>l(ctx,'No encontramos su perfil profesional. Ábralo desde Mi panel.','We could not find your professional profile. Open it from My panel.');

const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const palabras=(t:string)=>fold(t).replace(/[^\p{L}\p{N}]+/gu,' ').trim();

export type Lugar={provinciaId:string;cantonId:string|null;etiqueta:string};
/**
 * Provincia o cantón de Costa Rica, explícito (como resolveLocationIntent de /api/ai-assistant): «es» no es Escazú.
 * El cantón gana a la provincia cuando el texto nombra los dos.
 */
export async function resolverLugar(texto:string):Promise<Lugar|null>{
 const q=palabras(texto);if(!q)return null;
 const {allLocationSuggestions,resolveLocation}=await import('@/lib/data/location-search');
 // Igual que resolveLocationIntent: primero el nombre exacto («Heredia» es la provincia); si no, el lugar nombrado
 // dentro del texto, cantón antes que provincia y el que aparece primero («Escazú, San José» es Escazú).
 const directo=resolveLocation(texto.trim());
 const t=` ${q} `;
 const hallado=directo&&palabras(directo.label)===q?directo:allLocationSuggestions().filter(item=>t.includes(` ${palabras(item.label)} `)).sort((a,b)=>{
  if(a.type!==b.type)return a.type==='canton'?-1:1;
  return t.indexOf(` ${palabras(a.label)} `)-t.indexOf(` ${palabras(b.label)} `)||b.label.length-a.label.length;
 })[0];
 if(!hallado)return null;
 if(hallado.type==='canton'){
  const provincia=(hallado as {provinceId?:string}).provinceId??'';
  const sub=(hallado as {sublabel?:string}).sublabel;
  return {provinciaId:provincia,cantonId:hallado.id,etiqueta:sub&&palabras(sub)!==palabras(hallado.label)?`${hallado.label}, ${sub}`:hallado.label};
 }
 return {provinciaId:hallado.id,cantonId:null,etiqueta:hallado.label};
}

/** Servicio del catálogo a partir de las palabras de la persona («fontanero» → plomería). */
export async function resolverServicio(texto:string,locale:'es'|'en'='es'):Promise<{id:string;label:string}|null>{
 if(!texto.trim())return null;
 const {resolveCategoryIntent,getCategoryLabel}=await import('@/lib/data/categories');
 const hallado=resolveCategoryIntent(texto,locale)??resolveCategoryIntent(texto,'es');
 const id=hallado?.id??(await import('@/lib/asistente/objetivo')).objetivoDe(texto,locale)?.servicio;
 return id?{id,label:getCategoryLabel(id,locale)}:null;
}

/**
 * Montos en colones como los dice la gente: «₡25 000», «25.000», «25 mil», «25k», «1,5 millones», «medio millón».
 * Devuelve hasta dos montos de ₡100 o más (un rango «300 a 400 mil» comparte la unidad del final). Nunca adivina: sin números, [].
 */
/** An amount in dollars is never read as colones. */
export const EN_DOLARES=/(?:\$|\busd\b)\s*\d|\d\s*(?:k|mil|thousand)?\s*(?:usd|d[oó]lar(?:es)?|dollars?|bucks)\b/i;
export function montos(texto:string):number[]{
 if(EN_DOLARES.test(texto))return [];
 const t=fold(texto).replace(/medio millon|half a million/g,'500000').replace(/(\d\s*)thousand\b/g,'$1mil').replace(/(\d\s*)million\b/g,'$1millon').replace(/(\d)[.,\s](?=\d{3}(\D|$))/g,'$1');
 const unidadFinal=/millon|millones/.test(t)?1_000_000:/\bmil\b|\d\s*k\b/.test(t)?1000:1;
 const out:number[]=[];
 for(const m of t.matchAll(/(\d+(?:[.,]\d+)?)\s*(millon(?:es)?|mil\b|k\b)?/g)){
  const n=Number(m[1]!.replace(',','.'));if(!Number.isFinite(n)||n<=0)continue;
  // Sin unidad propia, toma la del final solo si es la primera mitad de un rango («300 a 400 mil»).
  const enRango=/^\s*(a|to|-|–|hasta|y)\s*\d/.test(t.slice((m.index??0)+m[0].length));
  const unidad=m[2]?.startsWith('millon')?1_000_000:m[2]==='mil'||m[2]==='k'?1000:enRango?unidadFinal:1;
  // Menos de ₡100 no es un monto («3 cuartos»): se ignora.
  const v=Math.round(n*unidad);if(v>=100&&v<=100_000_000_000)out.push(v);
  if(out.length===2)break;
 }
 return out;
}
export const colones=(n:number,en=false)=>'₡'+String(n).replace(/\B(?=(\d{3})+(?!\d))/g,en?',':'.');

/** Fecha AAAA-MM-DD válida y no pasada; '' si no sirve. */
export function fechaValida(fecha:string,hoy:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(fecha))return '';
 const d=new Date(fecha+'T00:00:00Z');if(Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==fecha)return '';
 return fecha<hoy?'':fecha;
}
export const fechaLarga=(fecha:string)=>{const [y,m,d]=fecha.split('-');return `${Number(d)}/${Number(m)}/${y}`;};

/** Lista separada por comas, punto y coma o renglones, sin repetidos. */
export const lista=(texto:string,max:number)=>[...new Map(texto.split(/[,;\n•]/).map(v=>v.trim().replace(/^[-–]\s*/,'').replace(/[.]+$/,'')).filter(Boolean).map(v=>[fold(v),v])).values()].slice(0,max);
