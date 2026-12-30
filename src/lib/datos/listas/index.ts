import type {Cambio} from '../decidir';
import {dirPlaces,PUBLICO} from '../copias';
import {Falla} from '../errores';
import {argumentos,type Area,type Fila,type Lectura} from '../tipos';
import {canonica,intentaUuid} from '../valores';
import {cambios,items,listas as tabla,recibos} from './tablas';

const HORA=3_600_000,NUEVAS={cambios:300,activas:50,alDia:30,lugares:500};
const mal=()=>new Falla('22023','Invalid list change'),tope=(m:string)=>new Falla('54000',m,{hint:'dir_list_cap'});

/** dir_saved_list_mutate (286). The advisory lock by person is the step itself: every reading below is read again in it. */
async function cambiaLista(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const actor=p_actor as string|null,input=p_input as Fila;
 if(actor===null)throw new Falla('42501','Sign in to save places',{hint:'dir_list_login'});
 const has=(k:string)=>Object.hasOwn(input,k),act=typeof input==='object'&&input&&!Array.isArray(input)?input.action:null;
 if(typeof act!=='string'||!['create','rename','delete','share_on','share_off','add','remove'].includes(act)||Object.keys(input).some(k=>!['actionId','action','listId','revision','name','slug'].includes(k))||(act!=='create'&&typeof input.revision!=='number'))throw mal();
 const text=(k:string)=>input[k]==null?null:typeof input[k]==='string'?input[k] as string:JSON.stringify(input[k]);
 const aid=intentaUuid(text('actionId')),lid=intentaUuid(text('listId')),rev=input.revision as number,name=(text('name')??'').replace(/\s+/g,' ').replace(/^ +| +$/g,''),long=[...name].length;
 if(act!=='create'&&(!Number.isInteger(rev)||Math.abs(rev)>2147483647))throw mal();
 if(!aid||!lid||(['create','rename'].includes(act)&&(long<1||long>80||/https?:\/\/|www\./i.test(name)))||['add','remove'].includes(act)!==has('slug')||(!['create','rename'].includes(act)&&has('name')))throw mal();
 const prior=await c.una(recibos,{actor_id:actor,action_id:aid});
 if(prior){if(canonica(prior.input)!==canonica(input))throw new Falla('22023','Action id reused');return prior.result;}
 if(await c.cuenta(cambios,'t.actor_id=?1 and t.at>?2',actor,c.hace(HORA))>=NUEVAS.cambios)throw tope('Too many changes');
 let l:Fila,pid:string|null=null;
 if(act==='create'){
  if(await c.una(tabla,{id:lid}))throw new Falla('22023','List id reused');
  if(await c.cuenta(tabla,"t.owner_id=?1 and t.status='active'",actor)>=NUEVAS.activas||await c.cuenta(tabla,'t.owner_id=?1 and t.created_at>?2',actor,c.hace(24*HORA))>=NUEVAS.alDia)throw tope('Too many lists');
  l=await c.inserta(tabla,{id:lid,owner_id:actor,name});
 }else{
  const old=await c.una(tabla,{id:lid});if(!old||old.owner_id!==actor||old.status!=='active')throw new Falla('P0002','List not found');
  if(old.revision!==rev)throw new Falla('PT409','List changed');
  const next={revision:rev+1};
  if(act==='add'||act==='remove'){
   const place=(await c.lee([dirPlaces.en],['id','open'],`select p.id c0,${PUBLICO} c1 from dir_places p where p.slug=?1`,String(text('slug'))))[0];
   if(!place)throw new Falla('P0002','Place unavailable');pid=place.id as string;
   const it=await c.una(items,{list_id:lid,place_id:pid});
   if(act==='add'){
    if(!place.open)throw new Falla('P0002','Place unavailable');
    if(it&&it.removed_at===null)throw new Falla('23505','Already saved',{hint:'dir_list_item_exists'});
    if(await c.cuenta(items,'t.list_id=?1 and t.removed_at is null',lid)>=NUEVAS.lugares)throw tope('List full');
    if(it)await c.cambia(items,it,{removed_at:null,added_at:c.ahora});else await c.inserta(items,{list_id:lid,place_id:pid});
   }else{
    if(!it||it.removed_at!==null)throw new Falla('P0002','Not in the list');
    await c.cambia(items,it,{removed_at:c.ahora});
   }
   l=await c.cambia(tabla,old,next);
  }else if(act==='rename'){if(old.name===name)throw new Falla('22023','Nothing to change');l=await c.cambia(tabla,old,{name,...next});}
  else if(act==='delete')l=await c.cambia(tabla,old,{status:'deleted',share_token:null,...next});
  else if(act==='share_on'){if(old.share_token!==null)throw new Falla('22023','Already shared');l=await c.cambia(tabla,old,{share_token:crypto.randomUUID().replaceAll('-',''),...next});}
  else{if(old.share_token===null)throw new Falla('22023','Not shared');l=await c.cambia(tabla,old,{share_token:null,...next});}
 }
 await c.inserta(cambios,{list_id:lid,actor_id:actor,action_id:aid,action:act,place_id:pid});
 const result={listId:l.id,revision:l.revision,status:l.status,name:l.name,shareToken:l.share_token};
 await c.inserta(recibos,{actor_id:actor,action_id:aid,input,result});
 return result;
}

const zona=(p:Fila)=>[p.locality,p.admin_area_1].filter(x=>x!==null).join(', ');
/** dir_saved_lists_mine. */
async function mias(x:Lectura,{p_actor,p_slug}:Fila):Promise<unknown>{
 const [ls,ps]=await x.db.batch<Fila>([
  x.db.prepare(`select l.id,l.name,l.revision,l.share_token,l.created_at,exists(select 1 from ${items.en} i join dir_places p on p.id=i.place_id where i.list_id=l.id and i.removed_at is null and p.slug=?2) has from ${tabla.en} l where l.owner_id=?1 and l.status='active' order by l.created_at,l.id`).bind(p_actor,p_slug),
  x.db.prepare(`select i.list_id,p.slug,p.name,p.vertical_id,p.locality,p.admin_area_1 from ${tabla.en} l join ${items.en} i on i.list_id=l.id join dir_places p on p.id=i.place_id where l.owner_id=?1 and l.status='active' and i.removed_at is null and ${PUBLICO} order by i.added_at desc`).bind(p_actor)]);
 const open=await x.abre(tabla,ls!.results);
 return open.map((l,i)=>{const its=ps!.results.filter(p=>p.list_id===l.id).map(p=>({slug:p.slug,name:p.name,vertical:p.vertical_id,area:zona(p)}));
  return {listId:l.id,name:l.name,revision:l.revision,shareToken:l.share_token,createdAt:l.created_at,count:its.length,hasPlace:p_slug===null?null:ls!.results[i]!.has===1,places:its};});
}
/** dir_saved_list_public: whoever has the link. */
async function compartida(x:Lectura,{p_token}:Fila):Promise<unknown>{
 if(typeof p_token!=='string'||!/^[a-f0-9]{32}$/.test(p_token))return null;
 const h=await x.huella(p_token),[l,ps]=await x.db.batch<Fila>([x.db.prepare(`select name from ${tabla.en} where share_token_h=?1 and status='active'`).bind(h),
  x.db.prepare(`select p.slug,p.name,p.vertical_id,v.name_es,v.name_en,p.locality,p.admin_area_1,p.rating_avg,p.rating_count from ${tabla.en} l join ${items.en} i on i.list_id=l.id join dir_places p on p.id=i.place_id join dir_verticals v on v.id=p.vertical_id where l.share_token_h=?1 and l.status='active' and i.removed_at is null and ${PUBLICO} order by i.added_at desc`).bind(h)]);
 return l!.results[0]?{name:l!.results[0].name,places:ps!.results.map(p=>({slug:p.slug,name:p.name,vertical:p.vertical_id,verticalNameEs:p.name_es,verticalNameEn:p.name_en,area:zona(p),rating:p.rating_avg,ratingCount:p.rating_count}))}:null;
}

export const listas:Area={
 nombre:'listas',tablas:[tabla,items,cambios,recibos],
 funciones:{
  dir_saved_list_mutate:{args:argumentos('p_actor:uuid p_input:json'),pueden:['service_role'],copias:['dir_places'],escribe:cambiaLista},
  dir_saved_lists_mine:{args:argumentos('p_actor:uuid p_slug:texto?'),pueden:['service_role'],copias:['dir_places'],lee:mias},
  dir_saved_list_public:{args:argumentos('p_token:texto'),pueden:['service_role'],copias:['dir_places'],lee:compartida},
 },
 // saved_end_with_account
 olvida:async(c,persona)=>{for(const l of await c.filas(tabla,{owner_id:persona,status:'active'}))await c.cambia(tabla,l,{status:'deleted',share_token:null,name:'-',revision:Number(l.revision)+1});},
};
