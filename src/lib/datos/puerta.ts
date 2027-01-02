import {withPromiseTimeout} from '../promise-timeout';
import {conAvisos} from '../realtime/observar';
import {withKnownConflictCode} from '../supabase/conflict-code';
import {areaDe,delEspejo} from './areas';
export {areaDe};// the door of the scripts of the team (api/datos/rest/v1) asks it too
import type {Peticion} from './peticion';
import {quienPide} from './quien';
import type {Quien} from './tipos';

// The door of the data (docs/infra/puerta-de-datos.md): what a client of Supabase asks to /rest/v1 of an area that is saved in D1 is answered by the engine, which lives in its own Worker (DATOS).
// Only accountsFetch (cuentas/puerta.ts) loads this file, in the server and with DATA_DOOR_D1=1. Off, nothing is asked nor loaded.
// Where each area is, is said by D1 (datos_areas), not by this file nor by a variable: changing it there is enough to go back.

type Aviso={id:string;user_id:string;type:string;title:string;message:string;data?:Record<string,unknown>;llave:string};
type Respuesta={paso:'base'|'yendo'}|{estado:number;cabeceras:Record<string,string>;cuerpo:string|null;avisos?:boolean};
export type Datos={pide(p:Peticion,q:Quien):Promise<Respuesta>;estado(area:string):Promise<string>;envia(area:string):Promise<boolean>;avisos():Promise<Aviso[]>;avisados(ids:string[],fallaron?:string[]):Promise<void>;olvida(persona:string):Promise<void>};
type Contexto={env?:{DATOS?:Datos};ctx?:{waitUntil(p:Promise<unknown>):void}};
const contexto=()=>(globalThis as Record<symbol,unknown>)[Symbol.for('__cloudflare-context__')] as Contexto|undefined;

/** How long "it is in Supabase" is believed without asking. A trip lasts longer than this (pase.ts), so nobody goes on with an old answer. */
const RECUERDO_MS=10_000,ESPERA_MS=10_000;
const enBase=new Map<string,number>();
/** Tests only. */
export const olvidaRecuerdo=()=>enBase.clear();

const fuera=(status:number,code:string,message:string)=>new Response(JSON.stringify({code,details:null,hint:null,message}),{status,headers:{'content-type':'application/json; charset=utf-8'}});
const RUTA='/rest/v1/';
/** Null: Supabase, as always. */
export async function responde(input:RequestInfo|URL,init:RequestInit|undefined,pide:typeof fetch):Promise<Response|null>{
 const base=process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/,''),address=typeof input==='string'?input:input instanceof URL?input.href:input.url;if(!base||!address.startsWith(base+RUTA))return null;
 const url=new URL(address),ruta=url.pathname.slice(RUTA.length),metodo=(init?.method??(input instanceof Request?input.method:'GET')).toUpperCase(),area=areaDe(ruta,metodo);if(!area||delEspejo(ruta,metodo,url.searchParams))return null;
 if((enBase.get(area.area)??0)>Date.now())return null;
 const w=contexto(),datos=w?.env?.DATOS;
 try{
  // The variable is on and there is no engine: nobody knows where these rows are.
  if(!datos)throw new Error('no engine');
  // Asked before looking at who it is, unless it was here a moment ago: that has a cost, and an area that is still in Supabase does not fall because the accounts do not answer.
  const enSupabase=async()=>await withPromiseTimeout(datos.estado(area.area),ESPERA_MS,'datos: late')==='base';
  if(enBase.get(area.area)!==0&&await enSupabase())return recuerda(area.area);
  const request=new Request(input,init);let quien:Quien|null;
  try{quien=await quienPide(request.headers,pide);}catch(e){if(await enSupabase())return recuerda(area.area);throw e;}
  if(!quien)return fuera(401,'PGRST301','No suitable key or wrong key type');
  const cabeceras=Object.fromEntries(['accept','prefer','range','accept-profile','content-profile'].flatMap(h=>request.headers.has(h)?[[h,request.headers.get(h)!]]:[]));
  const r=await withPromiseTimeout(datos.pide({metodo,ruta,consulta:url.search,cabeceras,cuerpo:metodo==='GET'||metodo==='HEAD'?null:await request.text()},quien),ESPERA_MS,'datos: late');
  if('paso' in r)return r.paso==='base'?recuerda(area.area):null;
  enBase.set(area.area,0);// known not to be in Supabase: the next one does not ask apart
  // Not in the middleware: it writes nothing, and avisar brings what does not run there.
  if(r.avisos&&process.env.NEXT_RUNTIME!=='edge'){const p=entregaAvisos().catch(e=>{console.error('[datos] avisos',e instanceof Error?e.message:'failed');});if(w?.ctx?.waitUntil)w.ctx.waitUntil(p);else await p;}
  const answer=new Response([204,304].includes(r.estado)?null:r.cuerpo,{status:r.estado,headers:r.cabeceras});
  // As the clients that go to Supabase: the code of "reload", and whoever has a page open.
  return conAvisos(async()=>withKnownConflictCode(answer))(input,init);
 }catch(e){
  // With a write nobody knows whether it was saved; with a reading, Supabase may be behind. In both, "try again".
  console.error('[datos]',metodo,ruta,e instanceof Error?e.message.slice(0,160):'failed');return fuera(503,'DATOS2','The data is not available right now. Try again.');
 }
}
const recuerda=(area:string)=>{enBase.set(area,Date.now()+RECUERDO_MS);return null;};

/** Whether this area is leaving Supabase, is not there, or nobody can say: nothing is then left in an old queue that writes its tables there. With the door off, never. */
export async function fueraDeSupabase(area:string):Promise<boolean>{
 if(process.env.DATA_DOOR_D1!=='1')return false;const datos=contexto()?.env?.DATOS;if(!datos)return true;
 return await withPromiseTimeout(datos.estado(area),ESPERA_MS,'datos: late').then(e=>e!=='base',()=>true);
}

/** The notices of what the engine saved. avisar() gives each one once, so doing this twice gives nothing twice. How many. */
export async function entregaAvisos():Promise<number>{
 const datos=contexto()?.env?.DATOS;if(process.env.DATA_DOOR_D1!=='1'||!datos)return 0;
 const all=await datos.avisos();if(!all.length)return 0;
 // A block, not an early return: webpack only leaves out of the middleware build what is inside a branch that is never true there (avisar reaches node:crypto).
 if(process.env.NEXT_RUNTIME!=='edge'){
  const [{avisar},{createAdminClient}]=await Promise.all([import('../notifications/avisar'),import('../supabase/admin')]),done:string[]=[],mal:string[]=[];
  for(const a of all){const {error}=await avisar(createAdminClient(),a).catch(()=>({error:{code:'threw'}}));if(error){console.error('[datos] aviso',error.code??'failed');mal.push(a.id);}else done.push(a.id);}
  await datos.avisados(done,mal);return done.length;
 }
 return 0;
}
/** An account that is being deleted (account-deletion/process.ts): what it has in the areas of D1, and Supabase knows it before it deletes its own. Throws if it could not. */
export async function olvidaEnDatos(persona:string):Promise<void>{
 if(process.env.DATA_DOOR_D1!=='1')return;const datos=contexto()?.env?.DATOS;if(!datos)throw new Error('datos: no engine');await datos.olvida(persona);
}

// With an area in D1, what a trigger of Supabase derives from its rows (professionals.work_hours) exists when the mirror brings them, a moment after saving. A cache that is renewed before that keeps the old
// value, and nothing renews it again. This renews it once Supabase has the rows (docs/infra/puerta-de-datos.md).
const LLEGADA_MS=8_000;

/** `renueva` runs now, after the rows were sent; if they could not be, it runs again when they get there. It never fails the save. With the door off it only runs, as always.
 * `despues`: the later tries, after the answer. A Worker keeps them for 30 seconds; the mirror of each minute goes on alone, without renewing. */
export async function alLlegar(area:string,renueva:()=>Promise<unknown>,despues:readonly number[]=[3_000,10_000]):Promise<void>{
 const w=contexto(),datos=process.env.DATA_DOOR_D1==='1'?w?.env?.DATOS:undefined;
 const llego=async()=>!datos||await withPromiseTimeout(datos.envia(area),LLEGADA_MS,'datos: late').catch(()=>false);
 const ya=await llego();await renueva();if(ya)return;
 const luego=(async()=>{
  for(const ms of despues){await new Promise(ok=>setTimeout(ok,ms));if(await llego())return void await renueva();}
  console.error('[datos] llegada',area,'Supabase does not have it yet');
 })().catch(e=>console.error('[datos] llegada',area,e instanceof Error?e.message.slice(0,160):'failed'));
 if(w?.ctx?.waitUntil)w.ctx.waitUntil(luego);else await luego;
}
