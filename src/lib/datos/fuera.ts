import {Detenida,NoSabe} from './errores';
import type {Campo} from './peticion';
import {columnas,type Entorno,type Fila,type Fuera,type Quien,type Tabla} from './tipos';

// People whose truth is still in Supabase, seen from a table that is already here: `professionals(slug,profiles(full_name,is_disabled))`. They are asked there, at that moment, with one question for
// each embed whatever the number of rows: whether an account is closed or banned is never read from a copy. When their area comes here, their definition moves to it and this file goes away.
// NEVER contact details: these are all the columns there are. Whoever needs a phone or an e-mail asks for it apart, by its own way and with its own permission.
const uno=(tabla:string,aqui:string,llave:string)=>({tabla,aqui,alla:'id',uno:true,llave});
export const profiles:Tabla={nombre:'profiles',en:'',fuera:true,clave:['id'],columnas:columnas('id:uuid full_name:texto avatar_url:texto? role:texto is_disabled:si created_at:hora')};
export const professionals:Tabla={nombre:'professionals',en:'',fuera:true,clave:['id'],relaciones:[uno('profiles','profile_id','professionals_profile_id_fkey')],
 columnas:columnas('id:uuid profile_id:uuid slug:texto business_name:texto? public_business_name_only:si category_id:texto? account_type:texto rating_avg:numero? review_count:entero? portfolio_urls:lista? is_verified:si? verification_status:texto is_banned:si oculto_del_buscador:si created_at:hora')};
export const employerProfiles:Tabla={nombre:'employer_profiles',en:'',fuera:true,clave:['id'],suya:'profile_id',relaciones:[uno('profiles','profile_id','employer_profiles_profile_id_fkey')],
 columnas:columnas('id:uuid profile_id:uuid display_name:texto created_at:hora updated_at:hora')};
export const ajenas:readonly Tabla[]=[profiles,professionals,employerProfiles];

/** One embed of one row, waiting for its answer. */
export type Ajeno={en:Fila;k:string;t:Tabla;alla:string;valor:string;pide:string};
/** What is asked of them, in the words of the API: only columns of the lists above. */
export function pideDe(t:Tabla,campos:readonly Campo[]):string{
 return campos.map(f=>{
  if('todo' in f||'cuenta' in f)throw new NoSabe(`all of ${t.nombre}: say which columns`);
  if(f.k==='_k')throw new NoSabe('the name _k in an embed of another area');if('columna' in f){if(f.camino.length||!Object.hasOwn(t.columnas,f.columna))throw new NoSabe(`${f.columna} of ${t.nombre} from another area (contact details are asked apart)`);return f.k===f.columna?f.k:`${f.k}:${f.columna}`;}
  const r=t.relaciones?.find(x=>(x.tabla===f.hija||x.aqui===f.hija)&&(!f.pista||f.pista===x.llave||f.pista===x.aqui)),child=r&&ajenas.find(x=>x.nombre===r.tabla);if(!r||!child)throw new NoSabe(`${f.hija} inside ${t.nombre}`);
  return `${f.k}:${child.nombre}!${r.llave}(${pideDe(child,f.campos)})`;
 }).join(',');
}

/** A question to the API of Supabase. `como`: with the key of the site, or as anybody. */
export async function lee(e:Entorno,ruta:string,como:'sitio'|'nadie'='sitio'):Promise<Fila[]>{
 const f=e.fuente,llave=como==='sitio'?f?.llave:f?.publica;if(!f||!llave)throw new Detenida('What is in Supabase cannot be asked');
 let r:Response;try{r=await f.fetcher(`${f.url.replace(/\/+$/,'')}/rest/v1/${ruta}`,{headers:{apikey:llave,authorization:`Bearer ${llave}`},signal:AbortSignal.timeout(8_000)});}catch{throw new Detenida('Supabase did not answer');}
 if(!r.ok)throw new Detenida(`Supabase answered ${r.status}`);return await r.json() as Fila[];
}
/** A function that only reads. */
export async function llama(e:Entorno,nombre:string,args:Fila):Promise<unknown>{
 const f=e.fuente;if(!f)throw new Detenida('What is in Supabase cannot be asked');
 let r:Response;try{r=await f.fetcher(`${f.url.replace(/\/+$/,'')}/rest/v1/rpc/${nombre}`,{method:'POST',headers:{apikey:f.llave,authorization:`Bearer ${f.llave}`,'content-type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(8_000)});}catch{throw new Detenida('Supabase did not answer');}
 if(!r.ok)throw new Detenida(`Supabase answered ${r.status}`);return r.json();
}

/** Puts each one in its place. The site sees them all; anybody else, what Supabase shows to somebody without a session, and what is their own. */
export async function trae(e:Entorno,all:readonly Ajeno[],quien:Quien):Promise<void>{
 const groups=new Map<string,Ajeno[]>();for(const a of all){const k=`${a.t.nombre} ${a.alla} ${a.pide}`;groups.set(k,[...groups.get(k)??[],a]);}
 await Promise.all([...groups.values()].map(async g=>{
  const {t,alla,pide}=g[0]!,ids=[...new Set(g.map(a=>a.valor))],found=new Map<string,Fila>();
  for(let i=0;i<ids.length;i+=100){
   // `_k` is ours: a column of the site may have any other name.
   const q=(mas='')=>`${t.nombre}?${new URLSearchParams({select:`_k:${alla},${pide}`,[alla]:`in.(${ids.slice(i,i+100).join(',')})`})}${mas}`;
   const rows=quien.rol==='service_role'?await lee(e,q()):[...await lee(e,q(),'nadie'),...t.suya&&quien.persona?await lee(e,q(`&${t.suya}=eq.${quien.persona}`)):[]];
   for(const {_k,...row} of rows)found.set(String(_k),row);
  }
  for(const a of g)a.en[a.k]=found.get(a.valor)??null;
 }));
}

/** What a decision asks of Supabase, each thing once. Deciding again asks again: what changed meanwhile may be that (decidir.ts). */
export function memoria(e:Entorno):Fuera{
 const m=new Map<string,Promise<unknown>>(),una=<T>(k:string,f:()=>Promise<T>)=>{let p=m.get(k) as Promise<T>|undefined;if(!p)m.set(k,p=f());return p;};
 return {lee:r=>una(r,()=>lee(e,r)),llama:(n,a)=>una(`${n} ${JSON.stringify(a)}`,()=>llama(e,n,a))};
}
/** The public profiles of a person, also the ones that moderation took down. Only for what in Postgres is a function `security definer`; no policy of today is. */
export const todasMisFichas=async(x:Fuera,q:Quien):Promise<string[]>=>q.persona?(await x.lee(`professionals?select=id&profile_id=eq.${q.persona}`)).map(r=>String(r.id)):[];
/** For `sabe` of a table: the public profiles of who asks, as the policies see them. `exists(select 1 from professionals …)` obeys moderation_visibility: one that was taken down is not there, not even for its owner. */
export async function misFichas(x:Fuera,q:Quien):Promise<string[]>{
 const all=await todasMisFichas(x,q);if(!all.length)return all;
 const held=new Set((await x.lee(`moderation_holds?select=target_id&target_type=eq.professional&active=is.true&target_id=in.(${all.join(',')})`)).map(r=>String(r.target_id)));return all.filter(id=>!held.has(id));
}
/** And what moderation took down of a kind (content_is_held). There are few; with more than these, nothing is answered. */
export async function retirados(x:Fuera,kind:string):Promise<string[]>{
 const out:string[]=[];for(let i=0;i<5;i++){const r=await x.lee(`moderation_holds?select=target_id&target_type=eq.${encodeURIComponent(kind)}&active=is.true&order=target_id&limit=1000&offset=${i*1000}`);out.push(...r.map(y=>String(y.target_id)));if(r.length<1000)return out;}
 throw new Detenida('Too many things taken down');
}
