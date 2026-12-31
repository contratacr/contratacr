import type {Cambio} from '../decidir';
import {derivado,esPedido,recibo,texto,uuidDe} from '../directorio';
import {Falla} from '../errores';
import type {Fila} from '../tipos';
import {encargados,historial,horas,lugares,origen,recibos} from './tablas';

// Who manages a place (272 and 817 of Supabase). None of this asks Supabase: it is all read and written in the same step.
const TOPE=10;

/** dir_place_manager_mutate: the owner adds and removes managers; a manager only leaves. */
export async function administrador(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid manager change');
 if(typeof p_actor!=='string'||!esPedido(p_input,'actionId','placeId','action','userId'))throw mal();
 const aid=uuidDe(p_input,'actionId'),lugar=uuidDe(p_input,'placeId'),otra=uuidDe(p_input,'userId'),que=texto(p_input,'action');
 if(!aid||!lugar||!otra||(que!=='add'&&que!=='revoke'))throw mal();
 const antes=await recibo(c,recibos,p_actor,aid,p_input);if(antes)return antes;
 const activos=await c.filas(encargados,{place_id:lugar,status:'active'}),de=(u:string)=>activos.find(m=>m.user_id===u),mio=de(p_actor),suyo=de(otra);
 if(!mio)throw new Falla('42501','Not a manager of this place');
 if(que==='add'){
  if(mio.role!=='owner')throw new Falla('42501','Only the owner adds managers');
  if(suyo)throw new Falla('23505','Already a manager');
  if(activos.length>=TOPE)throw new Falla('54000','Too many managers',{hint:'dir_manager_cap'});
  await c.inserta(encargados,{id:derivado(aid,'manager'),place_id:lugar,user_id:otra,role:'manager',granted_by:p_actor});
 }else{
  if(!suyo)throw new Falla('P0002','Not a manager');
  if(suyo.role==='owner')throw new Falla('42501','The owner changes only through a dispute',{hint:'dir_owner_fixed'});
  if(mio.role!=='owner'&&otra!==p_actor)throw new Falla('42501','Only the owner removes managers');
  await c.cambia(encargados,suyo,{status:'revoked',revoked_by:p_actor,revoked_at:c.ahora,revoke_reason:otra===p_actor?'left':'owner_removed'});
 }
 const result={placeId:lugar,userId:otra,action:que,managers:activos.length+(que==='add'?1:-1)};
 await c.inserta(recibos,{actor_id:p_actor,action_id:aid,input:p_input,result});
 return result;
}

/** dir_place_snapshot: the place as its history keeps it. */
export const retrato=(p:Fila,h:readonly Fila[]):Fila=>({slug:p.slug,vertical:p.vertical_id,name:p.name,countryCode:p.country_code,currency:p.currency,adminArea1:p.admin_area_1,adminArea2:p.admin_area_2,adminArea3:p.admin_area_3,locality:p.locality,addressLine:p.address_line,
 lat:p.lat,lng:p.lng,locationPrecision:p.location_precision,phone:p.phone,website:p.website,email:p.email,attributes:p.attributes,status:p.status,verificationLevel:p.verification_level,revision:p.revision,
 hours:[...h].sort((a,b)=>Number(a.weekday)-Number(b.weekday)||Number(a.seq)-Number(b.seq)).map(x=>({weekday:x.weekday,opens:String(x.opens).slice(0,5),closes:String(x.closes).slice(0,5)}))});

export type SinEncargado={p:Fila;h:Fila[];nivel:string};
/** What the verification of a place goes back to when nobody manages it: "claimed" only came from the claim. Read before anything is written. */
export async function nivelSin(c:Cambio,p:Fila):Promise<string>{
 const nivel=String(p.verification_level);if(nivel!=='claimed')return nivel;
 const antes=(await c.filas(historial,{place_id:p.id},{orden:'t.id desc'})).find(x=>(x.after as Fila).verificationLevel==='claimed'&&['unverified','imported'].includes(String((x.before as Fila|null)?.verificationLevel)));
 return antes?String((antes.before as Fila).verificationLevel):'unverified';
}
/** dir_place_without_manager: nobody manages it any more, so it is not claimed. */
export async function dejaSinEncargado(c:Cambio,{p,h,nivel}:SinEncargado,persona:string,accion:string):Promise<Fila>{
 const antes={...retrato(p,h),claimStatus:p.claim_status};
 if(p.verification_level==='claimed')await c.inserta(origen,{place_id:p.id,field:'verification',source_id:'contratacr',source_ref:'account-deleted',action_id:accion});
 const n=await c.cambia(lugares,p,{claim_status:'unclaimed',verification_level:nivel,revision:Number(p.revision)+1,updated_at:c.ahora});
 await c.inserta(historial,{place_id:p.id,action_id:accion,actor_id:persona,action:'verify',revision:n.revision,before:antes,after:{...retrato(n,h),claimStatus:n.claim_status}});
 return n;
}

const NIVELES=['unverified','imported','claimed','verified','license_verified'];
/** dir_claim_place_set (272), with the place and its hours already read: what a claim leaves in the place. The verification only goes up. */
export async function enLugar(c:Cambio,p:Fila,h:readonly Fila[],{actor,accion,estado,nivel:pide,reclamo}:{actor:unknown;accion:unknown;estado:unknown;nivel:unknown;reclamo:unknown}):Promise<Fila>{
 const antes={...retrato(p,h),claimStatus:p.claim_status};
 // A level that is not one of the list compares with nothing: it stays as it was.
 const nivel=pide!==null&&NIVELES.indexOf(String(pide))>NIVELES.indexOf(String(p.verification_level))?pide:p.verification_level;
 const n=await c.cambia(lugares,p,{claim_status:estado,verification_level:nivel,revision:Number(p.revision)+1,updated_at:c.ahora});
 if(nivel!==p.verification_level)await c.inserta(origen,{place_id:p.id,field:'verification',source_id:'contratacr',source_ref:reclamo===null?null:`claim:${String(reclamo)}`,action_id:accion});
 await c.inserta(historial,{place_id:p.id,action_id:accion,actor_id:actor,action:'verify',revision:n.revision,before:antes,after:{...retrato(n,h),claimStatus:n.claim_status,claimId:reclamo}});
 return n;
}
/** The function by its name: alone, only the site may call it, as in Postgres. */
export async function reclamoEnLugar(c:Cambio,{p_place,p_actor,p_action,p_claim_status,p_level,p_claim}:Fila):Promise<unknown>{
 const p=await c.una(lugares,{id:p_place});
 if(!p)throw new Falla('P0002','Place not found');
 return (await enLugar(c,p,await c.filas(horas,{place_id:p.id}),{actor:p_actor,accion:p_action,estado:p_claim_status,nivel:p_level,reclamo:p_claim})).revision;
}
