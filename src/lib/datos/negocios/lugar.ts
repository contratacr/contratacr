import type {Cambio} from '../decidir';
import {corta,recibo,texto,uuidDe} from '../directorio';
import {Detenida,Falla,NoSabe} from '../errores';
import type {Fila,Fuera} from '../tipos';
import {hora,intentaUuid,valorDe} from '../valores';
import {retrato} from './encargados';
import {historial,horas,lugares,origen,recibos} from './tablas';

// The business itself (dir_place_mutate, 770 of Supabase): the team, the owner tools and the importer. Where a source and a vertical are said is still asked of Supabase.
const IMPORTADOR='c0a7f0e5-0000-4000-8000-000000000536';
const ACCIONES=['create','update','status','hours','verify'],ESTADOS=['draft','published','hidden','closed_permanently','removed'],PRECISION=['exact','street','locality','area','unknown'],NIVELES=['unverified','imported','claimed','verified','license_verified'];
const objeto=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const invalido=(m:string,hint?:string)=>new Falla('22023',m,hint?{hint}:undefined);
/** dir_text: a key that is not there keeps what there was, null or '' clears it, a string is trimmed; anything else keeps it. */
const campo=(pl:Fila,k:string,antes:unknown):string|null=>!(k in pl)?antes as string|null:pl[k]===null?null:typeof pl[k]==='string'?corta(pl[k] as string)||null:antes as string|null;
const una=async(x:Fuera,tabla:string,filtros:Record<string,string>):Promise<Fila|undefined>=>(await x.lee(`${tabla}?${new URLSearchParams(filtros)}`))[0];

/** What is looked at of the request before anything else. */
function pedido(p_input:Fila){
 const mal=()=>invalido('Invalid place action');
 const i=p_input,act=texto(i,'action'),pl=(i.place===undefined?{}:i.place) as Fila;
 if(act===null||!ACCIONES.includes(act)||typeof i.revision!=='number'||!objeto(pl))throw mal();
 const aid=uuidDe(i,'actionId'),pid=intentaUuid(texto(i,'placeId')),rev=i.revision;
 const fuente=objeto(i.source)?i.source:{},visto=texto(fuente,'observedAt');let obs:string|null=null;
 try{obs=visto===null?null:hora(visto);}catch{throw mal();}
 if(!aid||!pid||!Number.isInteger(rev)||rev<0||rev>2_147_483_647)throw mal();
 return {i,act,pl,aid,pid,rev,obs,src:texto(fuente,'id')??'contratacr',sref:corta(texto(fuente,'ref')??'')||null};
}
/** A place and its hours as they are in this step: as read, or as an action before in the same step left them. */
export type Estado={p:Fila|null;h:Fila[]};
export async function cambiaLugar(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 if(typeof p_actor!=='string'||!objeto(p_input))throw invalido('Invalid place action');
 const q=pedido(p_input);
 const previo=await recibo(c,recibos,p_actor,q.aid,p_input);if(previo)return previo;
 const ds=await fuenteDe(c,q.src),p=await c.una(lugares,{id:q.pid});
 // The hours are read before they are written: they go in both snapshots.
 return (await aplica(c,p_actor,q,ds,{p,h:p?await c.filas(horas,{place_id:q.pid}):[]})).result;
}
/** dir_place_mutate again, for a function that does several actions in its one step: the place and its hours are given, and nothing of them is read again. Its receipt is not looked up: the action ids are derived
 * from the one of that function, that answered already if this had been done. */
export async function otroPaso(c:Cambio,actor:string,input:Fila,estado:Estado):Promise<Estado&{p:Fila;result:Fila}>{
 const q=pedido(input);
 return aplica(c,actor,q,await fuenteDe(c,q.src),estado);
}
async function fuenteDe(c:Cambio,src:string):Promise<Fila>{
 const ds=await una(c.fuera,'dir_data_sources',{select:'id,kind,allows_phone',id:`eq.${src}`,active:'is.true'});
 if(!ds)throw invalido('Unknown data source');
 return ds;
}
async function aplica(c:Cambio,p_actor:string,{i,act,pl,aid,pid,rev,obs,src,sref}:ReturnType<typeof pedido>,ds:Fila,estado:Estado):Promise<Estado&{p:Fila;result:Fila}>{
 let {p,h}=estado;
 if(act==='create'){if(p||rev!==0)throw new Falla('PT409','Place changed');}
 else{if(!p)throw new Falla('P0002','Place not found');if(p.revision!==rev)throw new Falla('PT409','Place changed');}
 const antes=p?retrato(p,h):null;let campos:string[];
 if(act==='create'||act==='update'){
  let n:Fila;const toca:Fila={};
  if(act==='create'){
   const v=await una(c.fuera,'dir_verticals',{select:'id',id:`eq.${texto(pl,'vertical')??''}`,active:'is.true'});
   if(!v)throw invalido('Unknown vertical');
   const nivel=texto(i,'verificationLevel')??'unverified';
   if(!['unverified','imported'].includes(nivel)||(nivel==='imported'&&!['osm','official','partner'].includes(String(ds.kind))))throw invalido('Invalid verification level');
   n={id:pid,vertical_id:v.id,slug:texto(pl,'slug'),country_code:texto(pl,'countryCode')??'CR',currency:texto(pl,'currency')??'CRC',attributes:{},status:'draft',verification_level:nivel,name:null,admin_area_1:null,admin_area_2:null,admin_area_3:null,locality:null,address_line:null,lat:null,lng:null,location_precision:null,phone:null,website:null,email:null};
   campos=['name','vertical'];
  }else{
   if('vertical' in pl&&texto(pl,'vertical')!==p!.vertical_id)throw invalido('The vertical of a place cannot change');
   n={...p!};campos=[];
  }
  const pon=(k:string,v:unknown)=>{n[k]=v;toca[k]=v;};
  if('name' in pl){const s=texto(pl,'name');pon('name',s===null?null:corta(s));if(act==='update')campos.push('name');}
  if('slug' in pl&&act==='update')pon('slug',texto(pl,'slug'));
  if('addressLine' in pl||'locality' in pl){pon('address_line',campo(pl,'addressLine',n.address_line));pon('locality',campo(pl,'locality',n.locality));campos.push('address');}
  if(['adminArea1','adminArea2','adminArea3'].some(k=>k in pl)){for(const [k,col] of [['adminArea1','admin_area_1'],['adminArea2','admin_area_2'],['adminArea3','admin_area_3']] as const)pon(col,campo(pl,k,n[col]));campos.push('admin_areas');}
  if(['lat','lng','locationPrecision'].some(k=>k in pl)){
   if(['lat','lng'].some(k=>k in pl&&pl[k]!==null&&typeof pl[k]!=='number'))throw invalido('Invalid coordinates');
   for(const k of ['lat','lng'] as const)if(k in pl)pon(k,pl[k]===null?null:valorDe(lugares.columnas[k]!,pl[k]));
   const pide=texto(pl,'locationPrecision'),ya=n.location_precision;
   pon('location_precision',pide??(n.lat===null?'unknown':ya===null||ya==='unknown'?'exact':ya));
   if(!PRECISION.includes(String(n.location_precision))||(n.lat===null)!==(n.location_precision==='unknown'))throw invalido('Invalid location precision');
   // Without a longitude, as in SQL, only a latitude outside is refused here; the rest is of the check.
   if(n.country_code==='CR'&&n.lat!==null&&(!(Number(n.lat)>=5&&Number(n.lat)<=11.5)||(n.lng!==null&&!(Number(n.lng)>=-87.5&&Number(n.lng)<=-82.5))))throw invalido('Coordinates outside the country');
   campos.push('location');
  }
  if('phone' in pl){if(ds.allows_phone!==true&&typeof pl.phone==='string')throw invalido('This source does not allow phone numbers');pon('phone',campo(pl,'phone',n.phone));campos.push('phone');}
  if('website' in pl){pon('website',campo(pl,'website',n.website));campos.push('website');}
  if('email' in pl){pon('email',campo(pl,'email',n.email)?.toLowerCase()??null);campos.push('email');}
  if('attributes' in pl){
   const a=pl.attributes,v=await una(c.fuera,'dir_verticals',{select:'attribute_keys',id:`eq.${String(n.vertical_id)}`}),llaves=(v?.attribute_keys??[]) as string[];
   if(!objeto(a)||new TextEncoder().encode(JSON.stringify(a)).length>16_384||Object.keys(a).some(k=>!llaves.includes(k)))throw invalido('Invalid attributes for this vertical');
   pon('attributes',a);campos.push('attributes');
  }
  if(n.name===null)throw invalido('Name required');
  if(act==='create')p=await c.inserta(lugares,{...n,location_precision:n.location_precision??'unknown'});
  else{
   if(!campos.length&&!('slug' in pl))throw invalido('Nothing to change');
   p=await c.cambia(lugares,p!,{...toca,revision:Number(p!.revision)+1,updated_at:c.ahora});
  }
 }else if(act==='status'){
  const nuevo=texto(i,'status');
  if(nuevo===null||!ESTADOS.includes(nuevo)||nuevo===p!.status)throw invalido('Invalid status');
  // 'removed' is terminal for publication.
  if(p!.status==='removed'&&nuevo!=='hidden')throw invalido('A removed place cannot be published again','dir_place_removed');
  p=await c.cambia(lugares,p!,{status:nuevo,revision:Number(p!.revision)+1,updated_at:c.ahora});campos=['status'];
 }else if(act==='hours'){
  // Without `hours`, as in SQL, they are cleared.
  const nuevas=i.hours===undefined?[]:i.hours;
  if(!Array.isArray(nuevas)||nuevas.length>28)throw invalido('Invalid hours');
  const de=(x:unknown,k:string)=>(objeto(x)?texto(x,k):null),dias=new Map<string|null,unknown[]>();
  for(const x of nuevas){const d=de(x,'weekday');dias.set(d,[...dias.get(d)??[],x]);}
  for(const vieja of h)await c.borra(horas,vieja);
  h=[];
  try{
   for(const del of dias.values())for(const [seq,x] of [...del].sort((a,b)=>{const x1=de(a,'opens')??'',y1=de(b,'opens')??'';return x1<y1?-1:x1>y1?1:0;}).entries())h.push(await c.inserta(horas,{place_id:pid,weekday:de(x,'weekday'),seq,opens:de(x,'opens'),closes:de(x,'closes')}));
  }catch(e){if(e instanceof Falla&&!(e instanceof NoSabe)&&!(e instanceof Detenida))throw invalido('Invalid hours');throw e;}
  p=await c.cambia(lugares,p!,{revision:Number(p!.revision)+1,updated_at:c.ahora});campos=['hours'];
 }else{
  const nivel=texto(i,'verificationLevel');
  if(nivel===null||!NIVELES.includes(nivel)||nivel===p!.verification_level||ds.kind!=='staff')throw invalido('Invalid verification change');
  p=await c.cambia(lugares,p!,{verification_level:nivel,revision:Number(p!.revision)+1,updated_at:c.ahora});campos=['verification'];
 }
 const l=p!;
 for(const f of campos)await c.inserta(origen,{place_id:pid,field:f,source_id:src,source_ref:sref,observed_at:obs,action_id:aid});
 const despues=retrato(l,h),result={action:act,placeId:pid,slug:l.slug,revision:l.revision,status:l.status,verificationLevel:l.verification_level};
 // The importer keeps its own file of the changes: without receipt nor snapshots.
 if(texto(i,'lean')==='true'&&p_actor===IMPORTADOR)return {p:l,h,result:{...result,lean:true,audit:{before:antes,after:despues}}};
 await c.inserta(historial,{place_id:pid,action_id:aid,actor_id:p_actor,action:act,revision:l.revision,before:antes,after:despues});
 await c.inserta(recibos,{actor_id:p_actor,action_id:aid,input:i,result});
 return {p:l,h,result};
}
