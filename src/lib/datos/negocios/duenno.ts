import {ATTR_QUESTION_KEYS} from '../../directory/place-questions';
import type {Cambio} from '../decidir';
import {autoriza,corta,esPedido,letras,texto,uuidDe} from '../directorio';
import {Falla} from '../errores';
import type {Fila} from '../tipos';
import {cambiaLugar} from './lugar';

// What whoever manages a business changes of it (283 and 582): contact, hours and attributes. Both end in dir_place_mutate with the source `owner`.
const objeto=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const HORA=/^([01][0-9]|2[0-3]):[0-5][0-9]$/;
async function editable(c:Cambio,actor:unknown,miembro:unknown,lugar:string):Promise<Fila>{
 const p=await autoriza(c.fuera,actor,miembro,lugar,'listing.publish');
 if(!['published','draft','hidden'].includes(String(p.status)))throw new Falla('42501','Place cannot be edited',{hint:'dir_tool_not_manager'});
 return p;
}
/** dir_owner_place_update */
export async function cambiaPropio(c:Cambio,{p_actor,p_member,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid place change'),horas=()=>new Falla('22023','Invalid hours');
 if(p_actor===null||!objeto(p_input)||typeof p_input.revision!=='number')throw mal();
 const i=p_input,act=texto(i,'action'),aid=uuidDe(i,'actionId'),pid=uuidDe(i,'placeId');
 if(!aid||!pid||(act!=='contact'&&act!=='hours'))throw mal();
 let cambio:Fila;
 if(act==='contact'){
  const pl=i.place;
  if(!esPedido(i,'actionId','placeId','revision','action','place')||!objeto(pl)||!Object.keys(pl).length||!esPedido(pl,'phone','website','email','addressLine')
   ||Object.values(pl).some(v=>v!==null&&(typeof v!=='string'||letras(v)>500)))throw mal();
  cambio={action:'update',place:Object.fromEntries(Object.entries(pl).map(([k,v])=>[k,v===null?null:corta(v as string)||null]))};
 }else{
  const h=i.hours;
  if(!esPedido(i,'actionId','placeId','revision','action','hours')||!Array.isArray(h)||h.length>28
   ||h.some(x=>!objeto(x)||!esPedido(x,'weekday','opens','closes')||!/^[0-6]$/.test(texto(x,'weekday')??'')||!HORA.test(texto(x,'opens')??'')||!HORA.test(texto(x,'closes')??'')))throw horas();
  cambio={action:'hours',hours:h};
 }
 await editable(c,p_actor,p_member,pid);
 const r=await cambiaLugar(c,{p_actor,p_input:{...cambio,actionId:aid,placeId:pid,revision:i.revision,source:{id:'owner'}}}) as Fila;
 return {placeId:pid,revision:r.revision,action:act};
}
/** dir_owner_place_attributes_write */
export async function cambiaAtributos(c:Cambio,{p_actor,p_member,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid attributes');
 if(p_actor===null||!objeto(p_input)||typeof p_input.revision!=='number'||!objeto(p_input.attributes)||!esPedido(p_input,'actionId','placeId','revision','attributes'))throw mal();
 const i=p_input,aid=uuidDe(i,'actionId'),pid=uuidDe(i,'placeId'),pide=i.attributes as Fila;
 if(!aid||!pid||!Object.keys(pide).length)throw mal();
 const p=await editable(c,p_actor,p_member,pid),llaves=ATTR_QUESTION_KEYS[String(p.vertical_id)]??[],a:Fila={...p.attributes as Fila};
 for(const [k,v] of Object.entries(pide)){
  if(!llaves.includes(k)||(v!==null&&typeof v!=='boolean'))throw mal();
  if(k==='sinpe'){
   const pm=(Array.isArray(a.paymentMethods)?a.paymentMethods:[]).filter(x=>x!=='sinpe');if(v===true)pm.push('sinpe');
   // null: no statement about SINPE (the key disappears when no other method is listed).
   if(v===null&&!pm.length)delete a.paymentMethods;else a.paymentMethods=pm;
  }else if(v===null)delete a[k];else a[k]=v;
 }
 const r=await cambiaLugar(c,{p_actor,p_input:{action:'update',actionId:aid,placeId:pid,revision:i.revision,source:{id:'owner'},place:{attributes:a}}}) as Fila;
 return {placeId:pid,revision:r.revision};
}
