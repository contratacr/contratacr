import {md5} from '../pro/core/md5';
import type {Cambio} from './decidir';
import {Falla} from './errores';
import {columnas,type Fila,type Fuera,type Tabla} from './tipos';
import {canonica,intentaUuid} from './valores';

// What the areas of the directory have in common. Its receipts (dir_place_actions) and the log of the team (dir_moderation_log) are written by all of them: each area keeps its own part, in its own table.
// All of it is only of the site: RLS without a policy, and a function for each thing.

export const DIA=86_400_000;
export const pone=(...cols:string[])=>Object.fromEntries(cols.map(c=>[c,(x:{ahora:string})=>x.ahora]));
export const nunca=()=>new Falla('23514','Directory history, receipts and provenance are immutable');
/** A json as Postgres writes it: a space after each colon and comma, and its keys by length and then by their bytes. */
const bytes=new TextEncoder();
const porBytes=(a:Uint8Array,b:Uint8Array)=>{if(a.length!==b.length)return a.length-b.length;const i=a.findIndex((x,k)=>x!==b[k]);return i<0?0:a[i]!-b[i]!;};
export const enTexto=(v:unknown):string=>Array.isArray(v)?`[${v.map(enTexto).join(', ')}]`:typeof v==='object'&&v!==null?`{${Object.entries(v).map(([k,x])=>({k,x,b:bytes.encode(k)})).sort((x,y)=>porBytes(x.b,y.b)).map(({k,x})=>`${JSON.stringify(k)}: ${enTexto(x)}`).join(', ')}}`:JSON.stringify(v);
/** `->>` */
export const texto=(o:Fila,k:string):string|null=>o[k]==null?null:typeof o[k]==='object'?enTexto(o[k]):String(o[k]);
/** btrim(): only spaces. */
export const corta=(s:string)=>s.replace(/^ +| +$/g,'');
/** btrim(regexp_replace(…,'\s+',' ','g')) */
export const limpio=(o:Fila,k:string)=>corta((texto(o,k)??'').replace(/\s+/g,' '));
export const letras=(s:unknown)=>[...String(s)].length;
export const entre=(s:unknown,a:number,b:number)=>{const n=letras(s);return n>=a&&n<=b;};
export const uuidDe=(o:Fila,k:string)=>intentaUuid(texto(o,k));
/** An object with only these names. */
export const esPedido=(v:unknown,...nombres:string[]):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v)&&Object.keys(v).every(k=>nombres.includes(k));

const PERSONALES=['email','note','evidence','documents','codeHash','destination','destinationMasked','authorName','comment','subject','body','visitorHash','caption'];
/** dir_receipt_without_person */
export function sinPersona(v:unknown):unknown{
 if(typeof v!=='object'||v===null||Array.isArray(v))return v;const o=Object.fromEntries(Object.entries(v).filter(([k])=>!PERSONALES.includes(k)));
 if(typeof o.photo==='object'&&o.photo&&!Array.isArray(o.photo)){const {caption:_,...photo}=o.photo as Fila;void _;o.photo=photo;}return o;
}
/** dir_derived_uuid: the same name for the same thing. */
export const derivado=(base:string,label:string)=>{const h=md5(`ccr-dir:${base}:${label}`);return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;};
/** The receipts of an area. `parte`: which ones, as in datos_tablas. */
export const recibosDe=(area:string,parte:string):Tabla=>({permisos:{service_role:{select:true,insert:true}},
 nombre:`dir_place_actions_${area}`,alla:'dir_place_actions',en:`datos_dir_place_actions_${area}`,pk:'dir_place_actions_pkey',clave:['actor_id','action_id'],parte,
 columnas:columnas('actor_id:uuid action_id:uuid input:json result:json created_at:hora'),pone:pone('created_at'),
 antes:(v,n,c)=>{if(!v||(n&&c.marcas.has('olvida')))return n;throw nunca();},
});
/** dir_action_receipt: what was already answered to this same request. */
export async function recibo(c:Cambio,t:Tabla,actor:string,accion:string,input:Fila):Promise<unknown>{
 const r=await c.una(t,{actor_id:actor,action_id:accion});
 if(!r){if(await c.deOtra(t,{actor_id:actor,action_id:accion}))throw new Falla('22023','Action id reused');return null;}
 if(canonica(r.input)!==canonica(input))throw new Falla('22023','Action id reused');return r.result;
}
/** When its account is deleted. */
export async function olvidaRecibos(c:Cambio,t:Tabla,persona:string):Promise<void>{
 for(const r of await c.filas(t,{actor_id:persona})){const n={input:sinPersona(r.input),result:sinPersona(r.result)};if(canonica(n.input)!==canonica(r.input)||canonica(n.result)!==canonica(r.result))await c.cambia(t,r,n);}
}
/** What the team decided. `desde`: its numbers, that no other area nor Supabase gives. */
export const bitacoraDe=(area:string,parte:string,desde:number):Tabla=>({permisos:{service_role:{select:true,insert:true}},
 nombre:`dir_moderation_log_${area}`,alla:'dir_moderation_log',en:`datos_dir_moderation_log_${area}`,pk:'dir_moderation_log_pkey',clave:['id'],auto:'id',desde,parte,
 columnas:columnas('id:grande actor_id:uuid action_id:uuid kind:texto target_id:uuid place_id:uuid? decision:texto reason:texto? before:json? after:json at:hora'),
 unicas:{dir_moderation_log_actor_id_action_id_key:['actor_id','action_id']},pone:pone('at'),
 revisa:f=>f.reason!==null&&!entre(f.reason,1,1000)?'dir_moderation_log_reason_check':null,
 antes:(v,n)=>{if(!v)return n;throw nunca();},
});
/** The places that somebody manages, now: from their table when `negocios` is here, and asked of Supabase while it is not. Never from the copy. */
export async function administra(x:Fuera,persona:unknown):Promise<Set<string>>{
 if(typeof persona!=='string')return new Set();if(x.negocios)return new Set(await x.negocios.manejados(persona));const r=await x.lee(`dir_place_managers?select=place_id&user_id=eq.${persona}&status=eq.active&limit=1000`);return new Set(r.map(m=>String(m.place_id)));
}
/** Whether a person manages this place now. */
export async function maneja(x:Fuera,lugar:unknown,persona:unknown):Promise<boolean>{
 if(typeof persona!=='string')return false;if(x.negocios)return (await x.negocios.manejados(persona,String(lugar))).length>0;
 return (await x.lee(`dir_place_managers?select=id&place_id=eq.${String(lugar)}&user_id=eq.${persona}&status=eq.active&limit=1`)).length>0;
}
/** dir_business_role_of and dir_business_allows: whether a member of a team may do this for the business. */
export async function permite(x:Fuera,miembro:string,duenno:string,que:string):Promise<boolean>{
 const r=await x.llama('dir_business_role_of',{p_member:miembro,p_owner:duenno});return typeof r==='string'&&await x.llama('dir_business_allows',{p_role:r,p_capability:que})===true;
}
/** dir_tool_authorize: the manager of a claimed place, or a person of their team whose role allows it. The team is of Supabase. */
export async function autoriza(x:Fuera,actor:unknown,miembro:unknown,lugar:unknown,que:'read'|'listing.publish'|'work.write'):Promise<Fila>{
 if(typeof actor!=='string'||typeof lugar!=='string')throw new Falla('22023','Invalid tool access');
 const p=(x.negocios?await x.negocios.lugares('id',[lugar]):await x.lee(`dir_places?select=id,slug,name,vertical_id,claim_status&id=eq.${lugar}`))[0];
 if(!p)throw new Falla('P0002','Place not found');
 if(p.claim_status!=='claimed'||!await maneja(x,lugar,actor))throw new Falla('42501','Only the manager of a claimed place',{hint:'dir_tool_not_manager'});
 if(typeof miembro==='string'&&miembro!==actor&&!await permite(x,miembro,actor,que))throw new Falla('42501','Role does not allow this',{hint:'dir_tool_role'});
 return p;
}
export const BORRADO='[Contenido eliminado por solicitud del usuario]',NADIE='Cuenta eliminada';
