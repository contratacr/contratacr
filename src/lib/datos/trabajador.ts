import {keysOf} from '../contact/seal';
import type {D1Database} from '../directory/d1/read';
import {razon} from './errores';
import {apartadas,avisosDados,avisosPendientes,limpiaSellos,quedan,refleja,reflejaTodo,sueltaAjenas,tablasDelArea,type AvisoPendiente} from './espejo';
import {decide} from './decidir';
import {atiende,estadoDeArea,type Estado,type Respuesta} from './motor';
import {viaja,vigila} from './pase';
import type {Peticion} from './peticion';
import {REGISTRO,tablaDe} from './registro';
import type {Entorno,Quien} from './tipos';

// The engine with what its Worker has (cloudflare-worker-datos.js).
export type EnvDatos={DATOS_D1:D1Database;CONTACTO_D1?:D1Database;CONTACT_KEYS?:string;NEXT_PUBLIC_SUPABASE_URL?:string;SUPABASE_SERVICE_ROLE_KEY?:string;NEXT_PUBLIC_SUPABASE_ANON_KEY?:string};
export const entornoDe=(env:EnvDatos):Entorno=>({db:env.DATOS_D1,contacto:env.CONTACTO_D1,claves:keysOf(env.CONTACT_KEYS),
 ...env.NEXT_PUBLIC_SUPABASE_URL&&env.SUPABASE_SERVICE_ROLE_KEY?{fuente:{url:env.NEXT_PUBLIC_SUPABASE_URL,llave:env.SUPABASE_SERVICE_ROLE_KEY,publica:env.NEXT_PUBLIC_SUPABASE_ANON_KEY,fetcher:(i,o)=>fetch(i,o)}}:{}});
type Sigue={waitUntil(p:Promise<unknown>):void};
const calla=(p:Promise<unknown>,what:string)=>p.catch(e=>console.error(JSON.stringify({datos:what,why:razon(e)})));

export async function pide(env:EnvDatos,ctx:Sigue,p:Peticion,q:Quien):Promise<Respuesta>{
 const e=entornoDe(env),r=await atiende(e,p,q);if('guardo' in r&&r.guardo&&e.fuente)ctx.waitUntil(calla(refleja(e),'espejo'));return r;
}
/** For who has to act when Supabase already has what was saved (llegada.ts): sends what waits and says whether nothing of this area is left. One question when nothing was. */
export async function envia(env:EnvDatos,area:string):Promise<boolean>{
 const e=entornoDe(env),tablas=tablasDelArea(area).map(t=>t.nombre);if(!await quedan(e.db,tablas))return true;if(!e.fuente)return false;
 await calla(reflejaTodo(e,3),'espejo');return !await quedan(e.db,tablas);
}
export const estado=(env:EnvDatos,area:string):Promise<Estado>=>estadoDeArea(env.DATOS_D1,area);
export const avisos=(env:EnvDatos):Promise<AvisoPendiente[]>=>avisosPendientes(entornoDe(env));
export const avisados=(env:EnvDatos,ids:readonly string[],fallaron?:readonly string[])=>avisosDados(entornoDe(env),ids,fallaron);

/** An account that is being deleted: here first, and Supabase knows it before it deletes its own (its triggers and cascades would find closed tables). Throws if it could not. */
export async function olvida(env:EnvDatos,persona:string):Promise<void>{
 const e=entornoDe(env);
 // What a trip had to set aside is of nobody any more.
 await e.db.prepare('delete from datos_apartadas where instr(clave,?1) or instr(coalesce(fila,\'\'),?1)').bind(persona).run();
 // First in every area: one that cannot be sent now does not leave the others as they were.
 const suyas=[];for(const a of REGISTRO){
  const s=await estadoDeArea(e.db,a.nombre);if(s==='base'||!a.olvida)continue;
  await decide(e,a.nombre,{rol:'service_role',persona:null},tablaDe,async c=>{c.marcas.add('olvida');c.persona=persona;return a.olvida!(c,persona,a.antesDeOlvidar?await a.antesDeOlvidar(c.fuera,persona):null);});suyas.push(a);
 }
 // A second step, when what every area took away in the first is already saved.
 for(const a of suyas)if(a.olvidaAlFinal)await decide(e,a.nombre,{rol:'service_role',persona:null},tablaDe,async c=>{c.marcas.add('olvida');c.persona=persona;return a.olvidaAlFinal!(c,persona);});
 for(const a of suyas){
  // Only its own rows are waited for; one of somebody else that does not get in does not stop this. If one of them needs another that is still waiting, everything is sent once.
  const tablas=tablasDelArea(a.nombre),names=tablas.map(t=>t.nombre);await reflejaTodo(e,20,persona);await sueltaAjenas(e,tablas,persona);if(await quedan(e.db,names,persona)){await reflejaTodo(e);await reflejaTodo(e,20,persona);await sueltaAjenas(e,tablas,persona);}
  if(await quedan(e.db,names,persona))throw new Error(`datos: Supabase does not have the last of ${a.nombre}`);
 }
}
/** Each minute. With every area in `base` and nothing waiting, one question. */
export async function minuto(env:EnvDatos):Promise<void>{
 const e=entornoDe(env),{results:[r]}=await e.db.prepare("select exists(select 1 from datos_areas where estado<>'base') a,exists(select 1 from datos_espejo) b,exists(select 1 from datos_sobras)+exists(select 1 from datos_apartadas) c").all<{a:number;b:number;c:number}>();
 if(!r?.a&&!r?.b&&!r?.c)return;
 if(e.fuente){await calla(reflejaTodo(e),'espejo');await calla(vigila(e),'vigila');await calla(viaja(e).then(l=>{for(const x of l)console.log(JSON.stringify({datos:'viaje',...x}));}),'viaje');}
 await calla(limpiaSellos(e),'limpieza');
 const left=await apartadas(e.db);if(left.espejo||left.avisos||left.aparte)console.error(JSON.stringify({datos:'apartadas',...left}));
}
