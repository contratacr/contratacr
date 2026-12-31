import {dirNormalize} from '../../directory/d1/encode';
import type {Cambio} from '../decidir';
import {derivado,DIA,esPedido,recibo,texto,uuidDe} from '../directorio';
import {Falla} from '../errores';
import type {Fila} from '../tipos';
import {retrato} from './encargados';
import {otroPaso,type Estado} from './lugar';
import {cierra,mete} from './reclamos';
import {bitacora,horas,lugares,reclamos,recibos} from './tablas';

// The three ways a business is born: its owner adds it (680), somebody asks for it with documents (272) and the team (536).
const objeto=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const L=lugares.en,R=reclamos.en;
/** The id is taken: a place that is there. Read before writing it. */
const hay=async(c:Cambio,pid:string):Promise<Estado>=>{const p=await c.una(lugares,{id:pid});return {p,h:p?await c.filas(horas,{place_id:pid}):[]};};
/** The places with this name, whatever else. */
const tocayos=(c:Cambio,nombre:string)=>c.filas(lugares,{name_normalized:nombre});
const mismaZona=(x:Fila,zona:string)=>x.admin_area_2!==null&&dirNormalize(x.admin_area_2 as string)===zona;
const esHorario=(v:unknown):v is unknown[]=>Array.isArray(v)&&v.length>0;

/** dir_place_owner_create: a draft of its owner, with the claim approved in the same step. */
export async function creaPropio(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid business');
 if(typeof p_actor!=='string'||!objeto(p_input))throw mal();
 const i=p_input,aid=uuidDe(i,'actionId'),cid=uuidDe(i,'claimId'),pid=uuidDe(i,'placeId'),pl=i.place;
 if(!aid||!cid||!pid||!objeto(pl)||!esPedido(i,'actionId','claimId','placeId','place','hours')||('hours' in i&&!Array.isArray(i.hours)))throw mal();
 const previo=await recibo(c,recibos,p_actor,aid,i);if(previo)return previo;
 if(await c.cuenta(reclamos,"t.claimant_id=?1 and t.method='owner_created' and t.created_at>?2",p_actor,c.hace(DIA))>=3)throw new Falla('54000','Too many new businesses',{hint:'dir_signup_cap'});
 const suyos=await c.lee([R,L],['lugar','nombre','zona','estado'],`select p.id c0,p.name_normalized c1,p.admin_area_2 c2,p.status c3 from ${R} t join ${L} p on p.id=t.place_id where t.claimant_id=?1 and t.method='owner_created'`,p_actor);
 if(suyos.filter(x=>x.estado==='draft').length>=5)throw new Falla('54000','Too many unpublished businesses',{hint:'dir_signup_open_cap'});
 const nombre=dirNormalize(texto(pl,'name')),zona=dirNormalize(texto(pl,'adminArea2'));
 // Only published places block, besides this person's own drafts.
 if(texto(pl,'adminArea2')!==null&&(await tocayos(c,nombre)).some(x=>x.status==='published'&&mismaZona(x,zona)))throw new Falla('23505','This business may already be listed',{hint:'dir_place_possible_duplicate'});
 if(suyos.some(x=>x.estado==='draft'&&x.nombre===nombre&&dirNormalize(x.zona as string|null)===zona))throw new Falla('23505','You already created this business',{hint:'dir_owner_create_own_pending'});
 let e=await otroPaso(c,p_actor,{action:'create',actionId:derivado(aid,'owner-create-place'),placeId:pid,revision:0,place:pl,source:{id:'owner'}},await hay(c,pid));
 if(esHorario(i.hours))e=await otroPaso(c,p_actor,{action:'hours',actionId:derivado(aid,'owner-create-hours'),placeId:pid,revision:e.p.revision,hours:i.hours,source:{id:'owner'}},e);
 const hecho=await mete(c,{actor:p_actor,aid,cid,p:e.p,metodo:'owner_created',correo:null,disputa:false,propio:false,nota:null,prueba:{},h:async()=>e.h});
 await cierra(c,hecho.r,{p:hecho.p,h:hecho.h,activos:[],nivel:String(hecho.p.verification_level)},{estado:'approved',actor:p_actor,accion:derivado(aid,'owner-approve')});
 const result={placeId:pid,slug:e.p.slug,claimId:cid,placeStatus:'draft'};
 await c.inserta(recibos,{actor_id:p_actor,action_id:aid,input:i,result});return result;
}

/** dir_place_self_signup: a draft and an open claim for the team to review. */
export async function pideAlta(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid business');
 if(typeof p_actor!=='string'||!objeto(p_input))throw mal();
 const i=p_input,aid=uuidDe(i,'actionId'),cid=uuidDe(i,'claimId'),pid=uuidDe(i,'placeId'),m=texto(i,'method'),pl=i.place;
 if(!aid||!cid||!pid||!objeto(pl)||m===null||!['document_review','hacienda_juridica'].includes(m)||!esPedido(i,'actionId','claimId','placeId','place','method','evidence','note')
  ||('note' in i&&typeof i.note!=='string')||[...(texto(i,'note')??'')].length>1000)throw mal();
 const previo=await recibo(c,recibos,p_actor,aid,i);if(previo)return previo;
 if(await c.cuenta(reclamos,'t.claimant_id=?1 and t.self_signup=1 and t.created_at>?2',p_actor,c.hace(DIA))>=3)throw new Falla('54000','Too many new businesses',{hint:'dir_signup_cap'});
 const nombre=dirNormalize(texto(pl,'name')),zona=texto(pl,'adminArea2'),lat=typeof pl.lat==='number'?pl.lat:null,lng=typeof pl.lng==='number'?pl.lng:null;
 const cerca=(x:Fila)=>lat!==null&&lng!==null&&x.lat!==null&&Math.abs(Number(x.lat)-lat)<0.0007&&Math.abs(Number(x.lng)-lng)<0.0007;
 if((await tocayos(c,nombre)).some(x=>x.vertical_id===texto(pl,'vertical')&&x.status!=='removed'&&(cerca(x)||mismaZona(x,dirNormalize(zona)))))throw new Falla('23505','This business may already be listed',{hint:'dir_place_possible_duplicate'});
 const e=await otroPaso(c,p_actor,{action:'create',actionId:derivado(aid,'signup-place'),placeId:pid,revision:0,place:pl,source:{id:'owner'}},await hay(c,pid));
 const hecho=await mete(c,{actor:p_actor,aid,cid,p:e.p,metodo:m,correo:null,disputa:false,propio:true,nota:texto(i,'note'),prueba:i.evidence===undefined||i.evidence===null?{}:i.evidence,h:async()=>e.h});
 const result={...hecho.result,placeId:pid,slug:e.p.slug,placeStatus:'draft'};
 await c.inserta(recibos,{actor_id:p_actor,action_id:aid,input:i,result});return result;
}

/** dir_admin_place_create: the team writes a place and publishes it. Its receipt is the log of the team. */
export async function creaEquipo(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid place');
 if(typeof p_actor!=='string'||!objeto(p_input))throw mal();
 const i=p_input,pl=i.place,horario=i.hours===undefined?[]:i.hours,aid=uuidDe(i,'actionId');
 if(!objeto(pl)||!Array.isArray(horario)||!esPedido(i,'actionId','place','hours')||'slug' in pl||'email' in pl||!aid)throw mal();
 const previo=await c.una(bitacora,{actor_id:p_actor,action_id:aid});
 if(previo){
  const a=previo.after as Fila;
  if(previo.kind!=='place'||canonico(a.input)!==canonico(i))throw new Falla('22023','Action id reused');return a.result;
 }
 const pid=derivado(aid,'place'),base=dirNormalize(texto(pl,'name')).replaceAll(' ','-').slice(0,60).replace(/^-+|-+$/g,'');
 const slug=`${base.length<2?'lugar':base}-${pid.replaceAll('-','').slice(0,6)}`,source={id:'equipo'};
 let e=await otroPaso(c,p_actor,{action:'create',actionId:derivado(aid,'create'),placeId:pid,revision:0,source,place:{...pl,slug}},await hay(c,pid));
 if(horario.length)e=await otroPaso(c,p_actor,{action:'hours',actionId:derivado(aid,'hours'),placeId:pid,revision:e.p.revision,source,hours:horario},e);
 e=await otroPaso(c,p_actor,{action:'status',actionId:derivado(aid,'publish'),placeId:pid,revision:e.p.revision,source,status:'published'},e);
 const result={placeId:pid,slug:e.p.slug,revision:e.p.revision,status:e.p.status,vertical:texto(pl,'vertical')};
 await c.inserta(bitacora,{actor_id:p_actor,action_id:aid,kind:'place',target_id:pid,place_id:pid,decision:'create',reason:null,before:null,after:{input:i,result,snapshot:retrato(e.p,e.h)}});
 return result;
}
const canonico=(v:unknown):string=>JSON.stringify(v,(_,x)=>(x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x as Fila).sort(([a],[b])=>a<b?-1:a>b?1:0)):x));
