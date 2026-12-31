import type {Cambio} from '../decidir';
import {canonica} from '../valores';
import type {Fila} from '../tipos';
import {lugaresDeBorrador} from './aqui';
import {retrato} from './encargados';
import {historial,horas,lugares,origen,recibos} from './tablas';

// dir_account_erase_drafts (819): what the account created, or was the last one to manage, that was never published and nobody else manages nor claims, is left with nothing of it. It is a step of its own, after the
// claims and what the account managed: that way their lines of the history are there to be blanked too, and the other areas asked which drafts they were before their names were gone (trabajador.ts).
const sin=(llaves:readonly string[])=>(v:unknown):unknown=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).filter(([k])=>!llaves.includes(k))):v;
export const sinLugar=sin(['slug','name','adminArea3','locality','addressLine','lat','lng','phone','website','email','attributes','hours']);
const reciboSinLugar=sin(['place','hours','slug']);
export async function borraBorradores(c:Cambio,persona:string):Promise<void>{
 // Not while the places are on their way here: they are still Supabase's, its own erasing (999) takes them, and on a closed table that stops the deletion, which is tried again.
 if(!c.fuera.negocios)return;
 const ids=await lugaresDeBorrador(c.fuera,persona);if(!ids.length)return;
 // Everything is read before anything is written.
 const propios=await c.filas(recibos,{actor_id:persona}),todos=[];
 const tocados=new Map<string,Fila>();
 for(const id of ids){
  const p=(await c.una(lugares,{id}))!,h=await c.filas(horas,{place_id:id}),historia=await c.filas(historial,{place_id:id});
  // The receipts of whoever changed it, by its history; those of the person, by the business they name.
  const llaves=new Map([...historia,...propios].map(r=>[`${String(r.actor_id)} ${String(r.action_id)}`,r]));
  for(const x of llaves.values()){
   const r=await c.una(recibos,{actor_id:x.actor_id,action_id:x.action_id}),input=r?.input as Fila|undefined;
   if(r&&String(input?.placeId)===id)tocados.set(`${String(r.actor_id)} ${String(r.action_id)}`,r);
  }
  todos.push({p,h,historia});
 }
 for(const {p,h,historia} of todos){
  const antes=retrato(p,h),accion=crypto.randomUUID();
  for(const x of h)await c.borra(horas,x);
  const n=await c.cambia(lugares,p,{status:'removed',name:'Cuenta eliminada',slug:`eliminado-${accion.replaceAll('-','')}`,admin_area_3:null,locality:null,address_line:null,lat:null,lng:null,location_precision:'unknown',
   phone:null,website:null,email:null,attributes:{},revision:Number(p.revision)+1,updated_at:c.ahora});
  if(antes.status!=='removed')await c.inserta(origen,{place_id:p.id,field:'status',source_id:'contratacr',source_ref:'account-deleted',action_id:accion});
  await c.inserta(historial,{place_id:p.id,action_id:accion,actor_id:persona,action:'status',revision:n.revision,before:sinLugar(antes),after:sinLugar(retrato(n,[]))});
  for(const x of historia){const before=sinLugar(x.before),after=sinLugar(x.after);if(canonica(before)!==canonica(x.before)||canonica(after)!==canonica(x.after))await c.cambia(historial,x,{before,after});}
 }
 for(const r of tocados.values()){const input=reciboSinLugar(r.input),result=reciboSinLugar(r.result);if(canonica(input)!==canonica(r.input)||canonica(result)!==canonica(r.result))await c.cambia(recibos,r,{input,result});}
}
