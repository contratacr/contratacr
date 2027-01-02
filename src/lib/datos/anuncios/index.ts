import {md5} from '../../pro/core/md5';
import type {Cambio} from '../decidir';
import {BORRADO,derivado,enTexto,entre,esPedido,maneja,texto,uuidDe} from '../directorio';
import {Falla} from '../errores';
import {argumentos,type Area,type Fila,type Fuera,type Lectura,type Tabla} from '../tipos';
import {canonica,intentaUuid,saca,valorDe} from '../valores';
import {anuncios,avisos,financiamientos,fotos,guardados,historia,pedidos,propiedades,recibos,reportesAnuncio,topes,vehiculos,vendedores,vistasDia,vistasVistas} from './tablas';

// The functions of the listings of vehicles and properties (310, 598, 599, 818 and 819 of Supabase) over D1. What the locks of Postgres promised is what was read being still the same when it is saved.
// Still in Supabase and asked there: makes and models, the exchange rate, the team of a business, and the places and who manages them while `negocios` is not here.
const DIA=86_400_000,HEX=/^[a-f0-9]{64}$/,CODIGO=/^[2-9a-hjkmnp-z]{6}$/,PUBLICOS=['published','reserved'],SIN_MODERAR=['clear','approved'];
const NADA_DE='00000000-0000-0000-0000-000000000000';
const objeto=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const tiene=(o:Fila,k:string)=>Object.hasOwn(o,k);
const enCr=(ahora:string)=>new Date(Date.parse(ahora)-6*3_600_000).toISOString().slice(0,10);
const masDias=(ahora:string,n:number)=>new Date(Date.parse(ahora)+n*DIA).toISOString().replace('Z','+00:00').replace(/\.?0+\+00:00$/,'+00:00');
const codigo=(v:unknown)=>String(v??'').replace(/^ +| +$/g,'').toLowerCase();
const noEsta=(que='Listing not found')=>new Falla('P0002',que);
const cambiado=(que='Listing changed')=>new Falla('PT409',que);
const malo=(que:string,hint?:string)=>new Falla('22023',que,hint?{hint}:{});
const vence=(l:Fila,ahora:string)=>l.expires_at!==null&&Date.parse(String(l.expires_at))<=Date.parse(ahora);
const visible=(l:Fila,ahora:string,estados:readonly string[]=PUBLICOS)=>estados.includes(String(l.status))&&SIN_MODERAR.includes(String(l.moderation_status))&&!vence(l,ahora);

// --- What is asked outside of the area
const TOPES:Record<string,number>={private_active_per_vertical:2,min_photos_publish:4,price_outlier_pct:50,financing_max_age_days:180,reports_to_review:3};
const porDefecto=(k:string)=>TOPES[k]??5;
const tope=async(c:Cambio,k:string)=>Number((await c.una(topes,{key:k}))?.value??porDefecto(k));
type Lugar={id:string;slug:string;name:string;status:string;vertical_id:string};
async function lugaresDe(x:Fuera,ids:readonly unknown[]):Promise<Lugar[]>{
 const u=[...new Set(ids.filter((i):i is string=>typeof i==='string'))];if(!u.length)return [];
 return (x.negocios?await x.negocios.lugares('id',u):await x.lee(`dir_places?select=id,slug,name,status,vertical_id&id=in.(${u.join(',')})&order=id&limit=1000`)) as Lugar[];
}
const lugarDe=async(x:Fuera,id:unknown)=>(await lugaresDe(x,[id]))[0]??null;
async function cambioDelDolar(x:Fuera,ahora:string):Promise<{usd:number;dia:string}|null>{
 const r=await x.llama('dir_fx_usd_crc',{p_on:ahora.slice(0,10)}) as {usd_crc:number|string|null;rate_date:string}[]|null,f=r?.[0];
 return f&&f.usd_crc!==null?{usd:Number(f.usd_crc),dia:f.rate_date}:null;
}
/** round(price*rate), over the four decimals of the rate. */
const enColones=(precio:unknown,usd:number)=>Number((BigInt(Number(precio))*BigInt(Math.round(usd*10_000))+BigInt(5_000))/BigInt(10_000));

// --- Helpers of 310
const CAMPOS_ANUNCIO:Record<string,string>={vertical:'vertical',sellerKind:'seller_kind',placeId:'place_id',title:'title',description:'description',priceMinor:'price_minor',currency:'currency',countryCode:'country_code',adminArea1:'admin_area_1',adminArea2:'admin_area_2',adminArea3:'admin_area_3',locality:'locality',lat:'lat',lng:'lng'};
const CAMPOS_VEHICULO:Record<string,string>={makeId:'make_id',modelId:'model_id',version:'version',year:'year',condition:'condition',mileageKm:'mileage_km',transmission:'transmission',fuel:'fuel',drivetrain:'drivetrain',engineCc:'engine_cc',doors:'doors',seats:'seats',color:'color',acceptsTradeIn:'accepts_trade_in',sellerFinancing:'seller_financing',marchamoCurrentDeclared:'marchamo_current_declared',rtvCurrentDeclared:'rtv_current_declared',taxesPaidDeclared:'taxes_paid_declared',platePrivate:'plate_private',vinPrivate:'vin_private'};
const CAMPOS_PROPIEDAD:Record<string,string>={operation:'operation',propertyType:'property_type',bedrooms:'bedrooms',bathrooms:'bathrooms',parkingSpaces:'parking_spaces',builtM2:'built_m2',lotM2:'lot_m2',floors:'floors',yearBuilt:'year_built',furnished:'furnished',petsAllowed:'pets_allowed',inCondominium:'in_condominium',hoaFeeMinor:'hoa_fee_minor',minLeaseMonths:'min_lease_months',amenities:'amenities',cadastralPlanPrivate:'cadastral_plan_private',folioRealPrivate:'folio_real_private'};
/** dir_listing_remap and jsonb_populate_record: the names of the columns, each value as its column takes it. */
function pasa(v:unknown,mapa:Record<string,string>,t:Tabla,que:string,sin:readonly string[]=[]):Fila{
 if(v===null||v===undefined)return {};
 if(!objeto(v))throw malo('Invalid listing fields');
 for(const k of Object.keys(v))if(!tiene(mapa,k)||sin.includes(k))throw malo(`Unknown listing field ${k}`);
 const out:Fila={};
 for(const [k,x] of Object.entries(v)){
  const col=t.columnas[mapa[k]!]!;
  try{
   if(col.tipo==='lista'){if(x!==null&&!Array.isArray(x)&&typeof x!=='string')throw new Error();out[mapa[k]!]=x===null?null:valorDe(col,x);}
   else if(col.tipo==='json'){out[mapa[k]!]=x===null?null:valorDe({tipo:'numero',nula:true,medida:[9,6]},x);}
   else out[mapa[k]!]=valorDe(col,x);
  }catch{throw malo(que);}
 }
 return out;
}
const recorta=(v:unknown)=>v===null||v===undefined?null:String(v).replace(/^ +| +$/g,'')||null;
/** dir_listing_prepare */
async function prepara(c:Cambio,l:Fila,cambioDePrecio:boolean):Promise<Fila>{
 const o={...l,title:l.title==null?null:String(l.title).replace(/^ +| +$/g,''),description:recorta(l.description),admin_area_1:recorta(l.admin_area_1),admin_area_2:recorta(l.admin_area_2),admin_area_3:recorta(l.admin_area_3),locality:recorta(l.locality)} as Fila;
 if(o.title===null)throw malo('Title required');
 if((o.place_id??null)!==null){
  if(o.seller_kind!=='business')throw malo('Only businesses link a place');
  const p=await lugarDe(c.fuera,o.place_id);
  if(!p||p.status==='removed'||p.vertical_id!==(o.vertical==='vehiculos'?'vehicle_dealer':'real_estate'))throw malo('Invalid place for this listing');
 }
 const lat=o.lat??null,lng=o.lng??null;
 if((lat===null)!==(lng===null))throw malo('Invalid coordinates');
 if(o.country_code==='CR'&&lat!==null&&!(Number(lat)>=5&&Number(lat)<=11.5&&Number(lng)>=-87.5&&Number(lng)<=-82.5))throw malo('Coordinates outside the country');
 if(o.currency==='CRC'){o.price_crc_norm=o.price_minor;o.fx_rate_date=null;o.fx_usd_crc=null;}
 else if(cambioDePrecio){const fx=await cambioDelDolar(c.fuera,c.ahora);o.price_crc_norm=fx?enColones(o.price_minor,fx.usd):null;o.fx_rate_date=fx?.dia??null;o.fx_usd_crc=fx?.usd??null;}
 return o;
}
/** dir_listing_vehicle_prepare */
async function preparaVehiculo(c:Cambio,v:Fila):Promise<Fila>{
 const id=(x:unknown)=>typeof x==='number'?x:null,marca=id(v.make_id),modelo=id(v.model_id);
 if(marca===null||!(await c.fuera.lee(`ref_vehicle_makes?select=id&id=eq.${marca}&active=is.true`)).length)throw malo('Unknown make');
 const m=modelo===null?undefined:(await c.fuera.lee(`ref_vehicle_models?select=vehicle_type&id=eq.${modelo}&make_id=eq.${marca}&active=is.true`))[0];
 if(!m)throw malo('Model does not belong to the make');
 if(v.year==null||Number(v.year)>Number(c.ahora.slice(0,4))+1)throw malo('Invalid year');
 if(v.condition==null)throw malo('Condition required');
 return {...v,vehicle_type:m.vehicle_type,version:recorta(v.version),color:recorta(v.color),plate_private:recorta(v.plate_private)?.toUpperCase()??null,vin_private:recorta(v.vin_private)?.toUpperCase()??null};
}
/** dir_listing_property_prepare */
function preparaPropiedad(p:Fila):Fila{
 if(p.operation==null||p.property_type==null)throw malo('Operation and property type required');
 if(p.operation==='sale'&&p.min_lease_months!=null)throw malo('Lease terms only for rentals');
 return {...p,amenities:p.amenities??[],cadastral_plan_private:recorta(p.cadastral_plan_private)?.toUpperCase()??null,folio_real_private:recorta(p.folio_real_private)?.toUpperCase()??null};
}
const entera=(t:Tabla,f:Fila)=>Object.fromEntries(Object.keys(t.columnas).map(k=>[k,f[k]??null]));
const sin=(f:Fila|null,k:string)=>f&&Object.fromEntries(Object.entries(f).filter(([x])=>x!==k));
/** dir_listing_snapshot */
const retrato=(l:Fila,v:Fila|null,p:Fila|null)=>({...entera(anuncios,l),vehicle:v&&sin(entera(vehiculos,v),'listing_id'),property:p&&sin(entera(propiedades,p),'listing_id')});
const detalle=async(c:Cambio,l:Fila)=>({v:await c.una(vehiculos,{listing_id:l.id}),p:await c.una(propiedades,{listing_id:l.id})});
/** dir_listing_result */
const resultado=(accion:string,l:Fila):Fila=>({action:accion,listingId:l.id,code:l.public_code,revision:l.revision,status:l.status,moderationStatus:l.moderation_status,publishedAt:l.published_at??null,expiresAt:l.expires_at??null});
const cuantasFotos=(c:Cambio,id:unknown)=>c.cuenta(fotos,"t.listing_id=?1 and t.status='active'",id);
/** dir_listing_publish_ready */
async function listo(c:Cambio,l:Fila,v:Fila|null,p:Fila|null,nFotos:number):Promise<Fila>{
 if(!SIN_MODERAR.includes(String(l.moderation_status)))throw malo('Listing is under moderation','dir_listing_moderation');
 if([...String(l.description??'')].length<20||l.admin_area_1==null||l.admin_area_2==null||(l.vertical==='vehiculos'&&!v)||(l.vertical==='inmuebles'&&!p))throw malo('Listing incomplete','dir_listing_incomplete');
 if(nFotos<await tope(c,'min_photos_publish'))throw malo('Not enough photos to publish','dir_listing_photos_missing');
 const o=await prepara(c,l,true);
 if(o.price_crc_norm==null)throw malo('No USD exchange rate on file','dir_listing_fx_missing');
 return o;
}
/** dir_listing_check_limits */
async function topesDe(c:Cambio,l:Fila,de:string|null,a:string){
 const vivos=['draft','published','reserved'];
 if(l.seller_kind==='private'&&vivos.includes(a)&&!vivos.includes(de??'')){
  if(await c.cuenta(anuncios,"t.seller_profile_id=?1 and t.vertical=?2 and t.seller_kind='private' and t.status in('draft','published','reserved') and t.id<>?3",l.seller_profile_id,l.vertical,l.id)>=await tope(c,'private_active_per_vertical'))
   throw new Falla('54000','Private sellers have reached their active listing limit',{hint:'dir_listing_limit_private'});
 }
 if(l.seller_kind==='business'&&PUBLICOS.includes(a)&&!PUBLICOS.includes(de??'')&&!(await c.una(vendedores,{profile_id:l.seller_profile_id}))?.business_verified){
  if(await c.cuenta(anuncios,"t.seller_profile_id=?1 and t.seller_kind='business' and t.status in('published','reserved') and t.id<>?2",l.seller_profile_id,l.id)>=await tope(c,'business_unverified_published'))
   throw new Falla('54000','Unverified businesses have reached their published listing limit',{hint:'dir_listing_limit_business_unverified'});
 }
}
/** dir_listing_transition_ok */
function puedePasar(de:string,a:string,vertical:string,operacion:string|null,por:'owner'|'staff'):boolean{
 if(por==='staff')return (de!=='suspended'&&a==='suspended')||(de==='suspended'&&(a==='draft'||a==='archived'));
 const pub=PUBLICOS.includes(de);
 return (de==='draft'&&(a==='published'||a==='archived'))||(de==='published'&&['reserved','draft','archived'].includes(a))||(de==='reserved'&&(a==='published'||a==='archived'))
  ||(pub&&a==='sold'&&(vertical==='vehiculos'||operacion==='sale'))||(pub&&a==='rented'&&vertical==='inmuebles'&&operacion==='rent')||(['expired','sold','rented','suspended'].includes(de)&&a==='archived')
  ||(de==='rented'&&a==='published'&&vertical==='inmuebles'&&operacion==='rent')||(de==='archived'&&a==='draft');
}
/** dir_listing_code: before anything is written. */
async function codigoNuevo(c:Cambio,id:string):Promise<string>{
 const letras='23456789abcdefghjkmnpqrstuvwxyz';
 for(let n=0;n<=50;n++){const h=md5(`ccr-listing-code:${id}:${n}`),s=Array.from({length:6},(_,i)=>letras[parseInt(h.slice(i*2,i*2+2),16)%31]).join('');if(!await c.cuenta(anuncios,'t.public_code=?1',s))return s;}
 throw cambiado('Could not allocate a public code');
}
/** What dir_listing_price_check would flag, read before anything is written. */
async function precioRaro(c:Cambio,l:Fila,v:Fila|null):Promise<{key:string;detail:Fila}|null>{
 if(l.vertical!=='vehiculos'||l.price_crc_norm==null||!v)return null;
 const filas=await c.lee([anuncios.en,vehiculos.en],['n'],`select o.price_crc_norm c0 from ${anuncios.en} o join ${vehiculos.en} w on w.listing_id=o.id where w.model_id=?1 and w.year=?2 and o.id<>?3 and o.seller_profile_id<>?4 and o.status in('published','reserved','sold') and o.moderation_status in('clear','approved') and o.price_crc_norm is not null order by 1`,v.model_id,v.year,l.id,l.seller_profile_id);
 const n=filas.length;if(n<await tope(c,'price_outlier_min_samples'))return null;
 const med=(Number(filas[(n-1)>>1]!.n)+Number(filas[n>>1]!.n))/2;
 if(Number(l.price_crc_norm)>=med*await tope(c,'price_outlier_pct')/100)return null;
 const key=String(l.price_crc_norm);
 return await c.cuenta(avisos,"t.listing_id=?1 and t.kind='price_outlier' and t.key=?2",l.id,key)?null:{key,detail:{priceCrcNorm:l.price_crc_norm,medianCrcNorm:Math.round(med),samples:n}};
}
const anota=(c:Cambio,l:Fila,accion:string,aid:string,actor:string,antes:unknown,despues:unknown)=>c.inserta(historia,{listing_id:l.id,action_id:aid,actor_id:actor,action:accion,revision:l.revision,before:antes,after:despues});
async function yaContestado(c:Cambio,actor:string,aid:string,input:unknown):Promise<unknown>{
 const r=await c.una(recibos,{actor_id:actor,action_id:aid});if(!r)return null;
 if(canonica(r.input)!==canonica(input))throw malo('Action id reused');return r.result;
}
const contesta=(c:Cambio,actor:string,aid:string,input:unknown,result:Fila)=>c.inserta(recibos,{actor_id:actor,action_id:aid,input,result});

// --- dir_listing_mutate
async function cambia(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>malo('Invalid listing action');
 if(p_actor===null||!objeto(p_input))throw mal();
 const i=p_input,actor=p_actor as string,act=texto(i,'action')??'';
 if(!['create','update','status','renew'].includes(act)||typeof i.revision!=='number')throw mal();
 const aid=uuidDe(i,'actionId'),lid=uuidDe(i,'listingId'),rev=i.revision;
 if(!aid||!lid||!Number.isInteger(rev)||rev<0)throw mal();
 const previo=await yaContestado(c,actor,aid,i);if(previo)return previo;
 const viejo=await c.una(anuncios,{id:lid});
 if(act==='create'){
  if(viejo||rev!==0)throw cambiado();
  const lm=pasa(i.listing,CAMPOS_ANUNCIO,anuncios,'Invalid listing fields');
  if(!['vehiculos','inmuebles'].includes(String(lm.vertical))||!['business','private'].includes(String(lm.seller_kind)))throw malo('Invalid vertical or seller kind');
  const carro=lm.vertical==='vehiculos',suyo=carro?'vehicle':'property',otro=carro?'property':'vehicle';
  if((tiene(i,suyo)&&!objeto(i[suyo]))||tiene(i,otro))throw malo('Vertical details required');
  if(lm.price_minor==null||lm.currency==null)throw malo('Price required');
  let l:Fila={...lm,id:lid,seller_profile_id:actor,country_code:lm.country_code??'CR',status:'draft',moderation_status:'clear'};
  l=await prepara(c,l,true);
  if(l.place_id!=null&&!await maneja(c.fuera,l.place_id,actor))throw new Falla('42501','You do not manage this place',{hint:'dir_listing_place_not_managed'});
  const vendedor=await c.una(vendedores,{profile_id:actor});
  await topesDe(c,l,null,'draft');
  const public_code=await codigoNuevo(c,lid);
  const det=carro?await preparaVehiculo(c,{accepts_trade_in:false,seller_financing:false,...quitaNulos(pasa(i.vehicle,CAMPOS_VEHICULO,vehiculos,'Invalid vehicle fields'))}):preparaPropiedad(pasa(i.property,CAMPOS_PROPIEDAD,propiedades,'Invalid property fields'));
  if(!vendedor)await c.inserta(vendedores,{profile_id:actor});
  const n=await c.inserta(anuncios,{...entera(anuncios,l),public_code,status_changed_at:c.ahora,revision:1,created_at:c.ahora,updated_at:c.ahora,published_at:null,expires_at:null,agent_profile_id:null});
  const d=await c.inserta(carro?vehiculos:propiedades,{...det,listing_id:lid});
  await anota(c,n,act,aid,actor,null,retrato(n,carro?d:null,carro?null:d));
  const result=resultado(act,n);await contesta(c,actor,aid,i,result);return result;
 }
 if(!viejo||viejo.seller_profile_id!==actor)throw noEsta();
 if(viejo.revision!==rev)throw cambiado();
 const {v,p}=await detalle(c,viejo),antes=retrato(viejo,v,p),estado=String(viejo.status);
 let l={...viejo},nv=v,np=p,cambioPrecio=false,raro:{key:string;detail:Fila}|null=null;
 const nFotos=await cuantasFotos(c,lid),siguiente=()=>({revision:Number(viejo.revision)+1,updated_at:c.ahora});
 if(act==='update'){
  if(['sold','rented','suspended'].includes(estado))throw malo('Listing cannot be edited in this status','dir_listing_locked');
  const lm=pasa(i.listing,CAMPOS_ANUNCIO,anuncios,'Invalid listing fields',['vertical','sellerKind','countryCode']);
  if((tiene(i,'vehicle')&&viejo.vertical!=='vehiculos')||(tiene(i,'property')&&viejo.vertical!=='inmuebles'))throw malo('Wrong vertical details');
  let tocado=false;
  if(Object.keys(lm).length){
   cambioPrecio='price_minor' in lm||'currency' in lm;
   l={...l,...lm};
   if(l.title==null||l.price_minor==null||l.currency==null)throw malo('Required field cleared');
   l=await prepara(c,l,cambioPrecio);tocado=true;
   if(l.place_id!=null&&l.place_id!==viejo.place_id&&!await maneja(c.fuera,l.place_id,actor))throw new Falla('42501','You do not manage this place',{hint:'dir_listing_place_not_managed'});
   if(l.place_id==null)l.agent_profile_id=null;
  }
  if(tiene(i,'vehicle')){
   const vm=pasa(i.vehicle,CAMPOS_VEHICULO,vehiculos,'Invalid vehicle fields');
   if(Object.keys(vm).length){const m={...v,...vm} as Fila;m.accepts_trade_in??=false;m.seller_financing??=false;nv=await preparaVehiculo(c,m);tocado=true;}
  }
  if(tiene(i,'property')){
   const pm=pasa(i.property,CAMPOS_PROPIEDAD,propiedades,'Invalid property fields');
   if(Object.keys(pm).length){if('operation' in pm&&pm.operation!==p?.operation)throw malo('The operation cannot change');np=preparaPropiedad({...p,...pm});tocado=true;}
  }
  if(!tocado)throw malo('Nothing to change');
  if(PUBLICOS.includes(estado))l=await listo(c,l,nv,np,nFotos);
  l={...l,...siguiente()};
  if(cambioPrecio&&PUBLICOS.includes(estado))raro=await precioRaro(c,l,nv);
 }else if(act==='status'){
  const a=texto(i,'status')??'';
  if(!puedePasar(estado,a,String(viejo.vertical),(p?.operation??null) as string|null,'owner'))throw malo('Invalid status transition','dir_listing_transition');
  await topesDe(c,viejo,estado,a);
  if(a==='published')l=await listo(c,l,v,p,nFotos);
  l={...l,status:a,status_changed_at:c.ahora,published_at:a==='published'?l.published_at??c.ahora:l.published_at,expires_at:a==='published'&&!PUBLICOS.includes(estado)?masDias(c.ahora,60):l.expires_at,...siguiente()};
  if(a==='published')raro=await precioRaro(c,l,v);
 }else{
  if(![...PUBLICOS,'expired'].includes(estado))throw malo('Only public or expired listings can be renewed','dir_listing_transition');
  if(estado==='expired')await topesDe(c,viejo,'expired','published');
  l=await listo(c,l,v,p,nFotos);
  l={...l,status:estado==='expired'?'published':estado,status_changed_at:estado==='expired'?c.ahora:l.status_changed_at,expires_at:masDias(c.ahora,60),...siguiente()};
  raro=await precioRaro(c,l,v);
 }
 if(raro&&SIN_MODERAR.includes(String(l.moderation_status)))l.moderation_status='review';
 const n=await c.cambia(anuncios,viejo,entera(anuncios,l));
 if(nv&&nv!==v)await c.cambia(vehiculos,v!,entera(vehiculos,nv));
 if(np&&np!==p)await c.cambia(propiedades,p!,entera(propiedades,np));
 if(raro)await c.inserta(avisos,{listing_id:lid,kind:'price_outlier',key:raro.key,detail:raro.detail});
 await anota(c,n,act,aid,actor,antes,retrato(n,nv,np));
 const result=resultado(act,n);await contesta(c,actor,aid,i,result);return result;
}
const quitaNulos=(o:Fila)=>Object.fromEntries(Object.entries(o).filter(([k,x])=>x!==null||!['accepts_trade_in','seller_financing'].includes(k)));

// --- dir_listing_assign_agent
async function asigna(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>malo('Invalid agent assignment');
 if(p_actor===null||!objeto(p_input))throw mal();
 const i=p_input,actor=p_actor as string;
 if(i.action!=='assign_agent'||typeof i.revision!=='number'||!tiene(i,'agentId')||(i.agentId!==null&&typeof i.agentId!=='string')||!esPedido(i,'action','actionId','listingId','revision','agentId'))throw mal();
 const aid=uuidDe(i,'actionId'),lid=uuidDe(i,'listingId'),agente=uuidDe(i,'agentId'),rev=i.revision;
 if(!aid||!lid||!Number.isInteger(rev)||rev<1||(typeof i.agentId==='string'&&!agente))throw mal();
 const previo=await yaContestado(c,actor,aid,i);if(previo)return previo;
 const l=await c.una(anuncios,{id:lid});
 if(!l||l.place_id==null||!await maneja(c.fuera,l.place_id,actor))throw noEsta();
 if(l.vertical!=='inmuebles')throw malo('Agents apply to property listings only','dir_listing_agent_vertical');
 if(l.revision!==rev)throw cambiado();
 if(l.status==='suspended')throw malo('Listing cannot be edited in this status','dir_listing_locked');
 if(agente===(l.agent_profile_id??null))throw malo('Nothing to change');
 if(agente!==null){
  const duenno=await duennoDe(c.fuera,c.lee.bind(c),l.place_id);
  const r=duenno?await c.fuera.llama('pro_role_of',{p_actor:agente,p_owner:duenno}):null;
  if(!['admin','manager','member'].includes(String(r)))throw malo('The agent is not an active member of the team','dir_listing_agent_not_member');
 }
 const {v,p}=await detalle(c,l),antes=retrato(l,v,p);
 const n=await c.cambia(anuncios,l,{agent_profile_id:agente,revision:Number(l.revision)+1,updated_at:c.ahora});
 await anota(c,n,'assign_agent',aid,actor,antes,retrato(n,v,p));
 const result={...resultado('assign_agent',n),agentId:agente};
 await contesta(c,actor,aid,i,result);return result;
}
type Lee=Cambio['lee'];
/** The owner of a place: from the table of `negocios` when it is here. */
async function duennoDe(x:Fuera,lee:Lee,lugar:unknown):Promise<string|null>{
 if(x.negocios){const r=await lee(['datos_dir_place_managers'],['u'],"select user_id c0 from datos_dir_place_managers where place_id=?1 and role='owner' and status='active' limit 1",lugar);return (r[0]?.u??null) as string|null;}
 return ((await x.lee(`dir_place_managers?select=user_id&place_id=eq.${String(lugar)}&role=eq.owner&status=eq.active&limit=1`))[0]?.user_id??null) as string|null;
}

// --- dir_listing_media_mutate
async function foto(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>malo('Invalid photo action'),malaFoto=()=>malo('Invalid photo');
 if(p_actor===null||!objeto(p_input))throw mal();
 const i=p_input,actor=p_actor as string,act=texto(i,'action')??'';
 if(!['add','remove','reorder'].includes(act)||!esPedido(i,'action','actionId','listingId','media','mediaId','order')||(act==='add')!==tiene(i,'media')||(act==='remove')!==tiene(i,'mediaId')||(act==='reorder')!==tiene(i,'order'))throw mal();
 const aid=uuidDe(i,'actionId'),lid=uuidDe(i,'listingId');if(!aid||!lid)throw mal();
 const previo=await yaContestado(c,actor,aid,i);if(previo)return previo;
 const l=await c.una(anuncios,{id:lid});
 if(!l||l.seller_profile_id!==actor)throw noEsta();
 if(['sold','rented','suspended'].includes(String(l.status)))throw malo('Listing cannot be edited in this status','dir_listing_locked');
 const activas=await c.filas(fotos,{listing_id:lid,status:'active'},{orden:'t.sort,t.id'}),n=activas.length;
 let nuevas=activas.map(f=>({id:f.id,sort:Number(f.sort)})),despues={status:l.moderation_status,revision:l.revision};
 if(act==='add'){
  const m=i.media;
  if(!objeto(m)||!esPedido(m,'id','sha256','width','height','path1600','path800','path320','exifStripped','altEs','altEn')||typeof m.width!=='number'||typeof m.height!=='number'||typeof m.exifStripped!=='boolean')throw malaFoto();
  if(!m.exifStripped)throw malo('Photo metadata must be removed','dir_listing_media_exif');
  const mid=uuidDe(m,'id'),sha=texto(m,'sha256')??'';
  if(!mid||!HEX.test(sha))throw malaFoto();
  if(await c.una(fotos,{id:mid}))throw new Falla('23505','Photo id already used');
  if(n>=30)throw new Falla('54000','Photo limit reached',{hint:'dir_listing_media_cap'});
  if(activas.some(f=>f.sha256===sha))throw new Falla('23505','This photo is already in the listing',{hint:'dir_listing_media_duplicate'});
  // The same image of another seller: looked for before it is written.
  const otra=(await c.lee([fotos.en,anuncios.en],['code'],`select o.public_code c0 from ${fotos.en} x join ${anuncios.en} o on o.id=x.listing_id where x.sha256=?1 and o.seller_profile_id<>?2 order by x.created_at limit 1`,sha,actor))[0]?.code;
  const marca=otra&&!await c.cuenta(avisos,"t.listing_id=?1 and t.kind='duplicate_photo' and t.key=?2",lid,sha);
  const {v,p}=await detalle(c,l);
  const ancho=Math.round(m.width),alto=Math.round(m.height);
  try{await c.inserta(fotos,{id:mid,listing_id:lid,sort:n,sha256:sha,width:ancho,height:alto,path_1600:texto(m,'path1600'),path_800:texto(m,'path800'),path_320:texto(m,'path320'),exif_stripped:true,alt_es:recorta(texto(m,'altEs')),alt_en:recorta(texto(m,'altEn')),uploaded_by:actor});}
  catch(e){if(e instanceof Falla&&['23514','23502','22P02','22003'].includes(e.code))throw malaFoto();throw e;}
  nuevas.push({id:mid,sort:n});
  if(marca){
   await c.inserta(avisos,{listing_id:lid,kind:'duplicate_photo',key:sha,detail:{otherCode:otra}});
   if(SIN_MODERAR.includes(String(l.moderation_status))){
    const x=await c.cambia(anuncios,l,{moderation_status:'review',revision:Number(l.revision)+1,updated_at:c.ahora});despues={status:x.moderation_status,revision:x.revision};
    await anota(c,x,'flag',derivado(aid,`flag:duplicate_photo:${sha}`),actor,retrato(l,v,p),{...retrato(x,v,p),flag:'duplicate_photo'});
   }
  }
 }else if(act==='remove'){
  const mid=uuidDe(i,'mediaId'),cual=activas.find(f=>f.id===mid);
  if(!cual)throw noEsta('Photo not found');
  if(PUBLICOS.includes(String(l.status))&&n-1<await tope(c,'min_photos_publish'))throw malo('A public listing needs its minimum photos','dir_listing_photos_missing');
  await c.cambia(fotos,cual,{status:'removed',sort:null,removed_by:actor,removed_at:c.ahora});
  for(const f of activas)if(Number(f.sort)>Number(cual.sort))await c.cambia(fotos,f,{sort:Number(f.sort)-1});
  nuevas=nuevas.filter(x=>x.id!==mid).map(x=>({id:x.id,sort:x.sort>Number(cual.sort)?x.sort-1:x.sort}));
 }else{
  const mala=()=>malo('Invalid photo order');
  if(!Array.isArray(i.order))throw mala();
  const ids=i.order.map(x=>intentaUuid(x));
  if(ids.length!==n||new Set(ids).size!==n||ids.some(x=>!x||!activas.some(f=>f.id===x)))throw mala();
  for(const [k,id] of ids.entries()){const f=activas.find(y=>y.id===id)!;if(Number(f.sort)!==k)await c.cambia(fotos,f,{sort:k});}
  nuevas=ids.map((id,k)=>({id,sort:k}));
 }
 nuevas.sort((a,b)=>a.sort-b.sort);
 const result={action:act,listingId:lid,photoCount:nuevas.length,moderationStatus:despues.status,revision:despues.revision,photos:nuevas};
 await contesta(c,actor,aid,i,result);return result;
}

// --- dir_listing_moderate
async function modera(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>malo('Invalid moderation action');
 if(p_actor===null||!objeto(p_input))throw mal();
 const i=p_input,actor=p_actor as string,act=texto(i,'action')??'',nota=recorta(texto(i,'note'));
 if(!['suspend','reinstate','moderation','seller'].includes(act)||[...nota??''].length>500)throw mal();
 const uno=(k:string)=>{if(i[k]==null)return null;const u=uuidDe(i,k);if(!u)throw mal();return u;};
 const aid=uno('actionId'),lid=uno('listingId'),pid=uno('profileId');
 if(!aid)throw mal();
 if(act==='seller'){if(!pid||typeof i.businessVerified!=='boolean')throw mal();}
 else if(!lid||typeof i.revision!=='number'||!Number.isInteger(i.revision))throw mal();
 const previo=await yaContestado(c,actor,aid,i);if(previo)return previo;
 let result:Fila;
 if(act==='seller'){
  const si=i.businessVerified as boolean,s=await c.una(vendedores,{profile_id:pid}),datos={business_verified:si,verified_by:si?actor:null,verified_at:si?c.ahora:null,note:nota,updated_at:c.ahora};
  if(s)await c.cambia(vendedores,s,datos);else await c.inserta(vendedores,{profile_id:pid,...datos});
  result={action:'seller',profileId:pid,businessVerified:si};
 }else{
  const l=await c.una(anuncios,{id:lid});if(!l)throw noEsta();
  if(l.revision!==i.revision)throw cambiado();
  const {v,p}=await detalle(c,l),antes=retrato(l,v,p);
  let datos:Fila;
  if(act==='moderation'){
   const ms=texto(i,'moderationStatus');
   if(ms===null||!['clear','review','approved','rejected'].includes(ms)||ms===l.moderation_status)throw malo('Invalid moderation status');
   datos={moderation_status:ms};
  }else{
   const a=act==='suspend'?'suspended':texto(i,'status')??'draft';
   if(!puedePasar(String(l.status),a,String(l.vertical),null,'staff'))throw malo('Invalid status transition','dir_listing_transition');
   datos={status:a,status_changed_at:c.ahora};
  }
  const n=await c.cambia(anuncios,l,{...datos,revision:Number(l.revision)+1,updated_at:c.ahora});
  await anota(c,n,act,aid,actor,antes,{...retrato(n,v,p),note:nota});
  result=resultado(act,n);
 }
 await contesta(c,actor,aid,i,result);return result;
}

// --- dir_listing_financing_set
async function financia(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>malo('Invalid financing');
 if(p_actor===null||!objeto(p_input))throw mal();
 const i=p_input,actor=p_actor as string,f=i.financing;
 if(typeof i.revision!=='number'||!tiene(i,'financing')||(f!==null&&!objeto(f))||!esPedido(i,'actionId','placeId','revision','financing'))throw mal();
 const aid=uuidDe(i,'actionId'),pid=uuidDe(i,'placeId'),rev=i.revision;
 if(!aid||!pid||!Number.isInteger(rev)||rev<0)throw mal();
 let tasa=0,plazo=0,prima=0,tipo='own',nombre:string|null=null;
 if(objeto(f)){
  if(!esPedido(f,'annualRatePct','maxTermMonths','minDownPaymentPct','providerKind','providerName')||typeof f.annualRatePct!=='number'||typeof f.maxTermMonths!=='number'||typeof f.minDownPaymentPct!=='number')throw mal();
  tasa=f.annualRatePct;prima=f.minDownPaymentPct;plazo=f.maxTermMonths;
  tipo=texto(f,'providerKind')??'own';nombre=recorta(texto(f,'providerName'));
  if(!['own','bank'].includes(tipo)||(tipo==='bank')!==(nombre!==null)||(nombre!==null&&!entre(nombre,2,80)))throw malo('Invalid financing provider','dir_listing_financing_provider');
  const dos=(x:number)=>Math.abs(x*100-Math.round(x*100))<1e-7;
  if(tasa<0||tasa>60||!dos(tasa)||!Number.isInteger(plazo)||plazo<1||plazo>120||prima<0||prima>90||!dos(prima))throw malo('Financing values out of range','dir_listing_financing_range');
 }
 const previo=await yaContestado(c,actor,aid,i);if(previo)return previo;
 const lugar=await lugarDe(c.fuera,pid);
 if(!lugar||lugar.status==='removed'||lugar.vertical_id!=='vehicle_dealer'||!await maneja(c.fuera,pid,actor))throw noEsta('Place not found');
 const cur=await c.una(financiamientos,{place_id:pid});
 if(Number(cur?.revision??0)!==rev)throw cambiado('Financing changed');
 const terminos={annual_rate_pct:tasa,max_term_months:plazo,min_down_payment_pct:prima,provider_kind:tipo,provider_name:nombre,declared_by:actor};
 let n:Fila;
 if(f===null){if(!cur||cur.status==='withdrawn')throw malo('Nothing to withdraw');n=await c.cambia(financiamientos,cur,{status:'withdrawn',revision:Number(cur.revision)+1,updated_at:c.ahora});}
 else if(!cur)n=await c.inserta(financiamientos,{place_id:pid,...terminos});
 else n=await c.cambia(financiamientos,cur,{...terminos,status:'active',declared_at:c.ahora,revision:Number(cur.revision)+1,updated_at:c.ahora});
 const result={placeId:pid,revision:n.revision,status:n.status,annualRatePct:n.annual_rate_pct,maxTermMonths:n.max_term_months,minDownPaymentPct:n.min_down_payment_pct,providerKind:n.provider_kind,providerName:n.provider_name,declaredAt:n.declared_at,declaredBySeller:true};
 await contesta(c,actor,aid,i,result);return result;
}

// --- The two jobs of the team
async function vencen(c:Cambio,{p_actor,p_limit}:Fila):Promise<unknown>{
 const limite=p_limit===null?500:Number(p_limit);
 if(p_actor===null||limite<1||limite>5000)throw malo('Invalid expiry run');
 // 100 in each call: one step of D1 has a size.
 const suyos=await c.filas(anuncios,{sql:"t.status in('published','reserved') and t.expires_at<=?1",valores:[c.ahora]},{orden:'t.expires_at',tope:Math.min(limite,100)});
 const conDetalle=await Promise.all(suyos.map(async l=>({l,...await detalle(c,l)})));
 for(const {l,v,p} of conDetalle){
  const n=await c.cambia(anuncios,l,{status:'expired',status_changed_at:c.ahora,revision:Number(l.revision)+1,updated_at:c.ahora});
  await anota(c,n,'expire',derivado(String(l.id),`expire:${String(l.revision)}`),p_actor as string,retrato(l,v,p),retrato(n,v,p));
 }
 return suyos.length;
}
async function dolar(c:Cambio,{p_actor}:Fila):Promise<unknown>{
 if(p_actor===null)throw malo('Invalid refresh');
 const fx=await cambioDelDolar(c.fuera,c.ahora);if(!fx)return 0;
 const suyos=await c.filas(anuncios,{sql:"t.currency='USD' and t.status in('draft','published','reserved') and t.fx_rate_date is not ?1",valores:[fx.dia]},{tope:200});
 for(const l of suyos)await c.cambia(anuncios,l,{price_crc_norm:enColones(l.price_minor,fx.usd),fx_rate_date:fx.dia,fx_usd_crc:fx.usd});
 return suyos.length;
}

// --- Visitors
async function visto(c:Cambio,{p_code,p_metric,p_visitor,p_actor}:Fila):Promise<unknown>{
 if(p_metric!=='view'||typeof p_visitor!=='string'||!HEX.test(p_visitor))throw malo('Invalid activity');
 const dia=enCr(c.ahora),l=await c.una(anuncios,{public_code:codigo(p_code)});
 if(!l||!visible(l,c.ahora)||l.seller_profile_id===p_actor)return {counted:false};
 const clave={listing_id:l.id,day:dia,metric:p_metric};
 if(await c.una(vistasVistas,{...clave,visitor_hash:p_visitor}))return {counted:false,id:l.id,day:dia};
 const total=await c.una(vistasDia,clave);
 const viejas=Math.random()<0.005?await c.filas(vistasVistas,{sql:'t.day<?1',valores:[enCr(new Date(Date.parse(c.ahora)-3*DIA).toISOString())]},{tope:200}):[];
 await c.inserta(vistasVistas,{...clave,visitor_hash:p_visitor});
 if(total)await c.cambia(vistasDia,total,{count:Number(total.count)+1});else await c.inserta(vistasDia,{...clave,count:1});
 for(const v of viejas)await c.borra(vistasVistas,v);
 return {counted:true,id:l.id,day:dia};
}
const pedidoJson=(r:Fila)=>({requestId:r.id,kind:r.kind,status:r.status,name:r.name,phone:r.phone,email:r.email,message:r.message,preferredDate:r.preferred_date,preferredSlot:r.preferred_slot,createdAt:r.created_at});
async function pide(c:Cambio,{p_actor,p_code,p_input}:Fila):Promise<unknown>{
 const mal=()=>malo('Invalid request');
 if(p_actor===null)throw new Falla('42501','Sign in first',{hint:'dir_listing_request_signin'});
 if(!objeto(p_input)||!esPedido(p_input,'requestId','kind','name','phone','email','message','preferredDate','preferredSlot'))throw mal();
 const i=p_input,rid=uuidDe(i,'requestId');if(!rid)throw mal();
 const l=await c.una(anuncios,{public_code:codigo(p_code)});
 if(!l||!visible(l,c.ahora,['published']))throw noEsta('Listing not available');
 const igual=await c.una(pedidos,{id:rid});
 if(igual){if(igual.listing_id!==l.id||igual.requester_id!==p_actor)throw mal();return {...pedidoJson(igual),duplicate:false};}
 if(l.seller_profile_id===p_actor)throw malo('Own listing','dir_listing_request_own');
 const k=texto(i,'kind');
 if(k===null||!(k==='interest'||(k==='test_drive'&&l.vertical==='vehiculos')||(k==='visit'&&l.vertical==='inmuebles')))throw malo('Invalid kind','dir_listing_request_kind');
 let dia:string|null=null,franja:string|null=null;
 if(k!=='interest'){
  const t=texto(i,'preferredDate')||null,mala=()=>malo('Invalid date','dir_listing_request_date');
  if(t!==null){
   try{dia=valorDe({tipo:'dia',nula:true},t) as string;}catch{throw mala();}
   const hoy=enCr(c.ahora);if(dia<hoy||dia>new Date(Date.parse(hoy)+60*DIA).toISOString().slice(0,10))throw mala();
  }
  franja=texto(i,'preferredSlot')||null;
 }else if(texto(i,'preferredDate')||texto(i,'preferredSlot'))throw mal();
 const abierto=(await c.filas(pedidos,{sql:"t.listing_id=?1 and t.requester_id=?2 and t.kind=?3 and t.status in('new','seen')",valores:[l.id,p_actor,k]},{orden:'t.created_at desc',tope:1}))[0];
 if(abierto)return {...pedidoJson(abierto),duplicate:true};
 if(await c.cuenta(pedidos,'t.requester_id=?1 and t.created_at>?2',p_actor,c.hace(DIA))>=10)throw new Falla('54000','Too many requests',{hint:'dir_listing_request_cap'});
 const r=await c.inserta(pedidos,{id:rid,listing_id:l.id,requester_id:p_actor,kind:k,name:String(texto(i,'name')??'').replace(/^ +| +$/g,''),phone:recorta(texto(i,'phone')),email:String(texto(i,'email')??'').replace(/^ +| +$/g,'').toLowerCase(),message:recorta(texto(i,'message')),preferred_date:dia,preferred_slot:franja});
 return {...pedidoJson(r),duplicate:false};
}
async function marca(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>malo('Invalid request');
 const i=objeto(p_input)?p_input:{},rid=uuidDe(i,'requestId'),st=texto(i,'status');
 if(!rid||(st!==null&&!['seen','closed'].includes(st)))throw mal();
 if(st===null)throw mal();
 const r=await c.una(pedidos,{id:rid}),l=r&&await c.una(anuncios,{id:r.listing_id});
 if(!r||!l||l.seller_profile_id!==p_actor)throw noEsta('Not found');
 if(r.status===st||(r.status==='closed'&&st==='seen'))return pedidoJson(r);
 return pedidoJson(await c.cambia(pedidos,r,{status:st,updated_at:c.ahora}));
}
async function guarda(c:Cambio,{p_actor,p_code,p_saved}:Fila):Promise<unknown>{
 if(p_actor===null)throw new Falla('42501','Sign in first');
 if(p_saved===null)throw malo('Invalid save');
 const l=await c.una(anuncios,{public_code:codigo(p_code)});
 if(!l)throw noEsta('Listing not available');
 const ya=await c.una(guardados,{listing_id:l.id,profile_id:p_actor});
 if(!p_saved){if(ya)await c.borra(guardados,ya);return {saved:false};}
 if(!visible(l,c.ahora))throw noEsta('Listing not available');
 if(l.seller_profile_id===p_actor)throw malo('Own listing','dir_listing_save_own');
 if(await c.cuenta(guardados,'t.profile_id=?1',p_actor)>=500)throw new Falla('54000','Too many saved');
 if(!ya)await c.inserta(guardados,{listing_id:l.id,profile_id:p_actor});
 return {saved:true};
}

// --- dir_listing_report_create
const sha=async(s:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
async function reporta(c:Cambio,{p_actor,p_code,p_input}:Fila):Promise<unknown>{
 const mal=()=>malo('Invalid report');
 if(!objeto(p_input)||!esPedido(p_input,'reportId','kind','message','email'))throw mal();
 const i=p_input,rid=uuidDe(i,'reportId'),correo=recorta(texto(i,'email'))?.toLowerCase()??null,clase=texto(i,'kind')??'',mensaje=String(texto(i,'message')??'').replace(/^ +| +$/g,'');
 if(!rid||!['wrong_info','duplicate','abuse','other'].includes(clase)||!entre(mensaje,5,2000)||(correo!==null&&(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)||[...correo].length>254)))throw mal();
 const no=()=>noEsta('Listing unavailable');
 if(typeof p_code!=='string'||!CODIGO.test(p_code))throw no();
 const l=await c.una(anuncios,{public_code:p_code});
 if(!l||!visible(l,c.ahora)||l.expires_at===null)throw no();
 const det=await detalle(c,l);
 if(l.vertical==='vehiculos'?!det.v:!det.p)throw no();
 const h=await sha(enTexto({code:p_code,actor:p_actor,kind:clase,message:mensaje,email:correo}));
 const antes=await c.una(reportesAnuncio,{id:rid});
 if(antes){if(antes.input_hash!==h)throw malo('Report id reused');return {ok:true};}
 if(await c.deOtra(reportesAnuncio,{id:rid}))throw malo('Report id reused');
 const demasiados=()=>new Falla('54000','Too many reports',{hint:'dir_listing_report_cap'}),ayer=c.hace(DIA);
 if(await c.cuenta(reportesAnuncio,'t.listing_id=?1 and t.created_at>?2',l.id,ayer)>=20)throw demasiados();
 // The e-mail is kept encrypted: the ones of the day are opened and compared, with those of the places, that are asked of Supabase.
 if(correo!==null){
  const mios=(await c.filas(reportesAnuncio,{sql:'t.contact_email is not null and t.created_at>?1',valores:[ayer]})).filter(r=>r.contact_email===correo).length;
  if(mios+(mios<5?(await c.fuera.lee(`dir_reports?${new URLSearchParams({select:'id',listing_id:'is.null',contact_email:`eq.${correo}`,created_at:`gt.${ayer}`,limit:'5'})}`)).length:0)>=5)throw demasiados();
 }
 // dir_listing_flag: whether it goes to review, decided with this report counted.
 let revisar:{key:string;n:number}|null=null;
 if(clase==='abuse'){
  const semana=c.hace(7*DIA),abiertos=await c.filas(reportesAnuncio,{sql:"t.listing_id=?1 and t.kind='abuse' and t.status='open' and t.created_at>?2",valores:[l.id,semana]});
  const quienes=new Set([...abiertos.map(r=>r.reporter_id??r.contact_email),p_actor??correo].filter(x=>x!=null)),t=await tope(c,'reports_to_review');
  const n=quienes.size,key=`abuse:${Math.floor(n/t)}`;
  if(n>=t&&!await c.cuenta(avisos,"t.listing_id=?1 and t.kind='reports' and t.key=?2",l.id,key))revisar={key,n};
 }
 await c.inserta(reportesAnuncio,{id:rid,listing_id:l.id,kind:clase,message:mensaje,contact_email:correo,reporter_id:p_actor,input_hash:h});
 if(revisar){
  await c.inserta(avisos,{listing_id:l.id,kind:'reports',key:revisar.key,detail:{reporters:revisar.n}});
  if(SIN_MODERAR.includes(String(l.moderation_status))){
   const x=await c.cambia(anuncios,l,{moderation_status:'review',revision:Number(l.revision)+1,updated_at:c.ahora});
   await anota(c,x,'flag',derivado(rid,`flag:reports:${revisar.key}`),(p_actor??NADA_DE) as string,retrato(l,det.v,det.p),{...retrato(x,det.v,det.p),flag:'reports'});
  }
 }
 return {ok:true};
}

// --- The accounts
/** dir_account_close_listings (with all, dir_account_erase_listings does it too). */
async function cierra(c:Cambio,{p_user,p_all}:Fila):Promise<unknown>{
 const suyos=(await c.filas(anuncios,{seller_profile_id:p_user})).filter(l=>PUBLICOS.includes(String(l.status))||(p_all===true&&!['archived','sold','rented'].includes(String(l.status))));
 const con=await Promise.all(suyos.map(async l=>({l,...await detalle(c,l)})));
 for(const {l,v,p} of con){
  const n=await c.cambia(anuncios,l,{status:'archived',status_changed_at:c.ahora,revision:Number(l.revision)+1,updated_at:c.ahora});
  await anota(c,n,'status',crypto.randomUUID(),p_user as string,retrato(l,v,p),retrato(n,v,p));
 }
 return undefined;
}
const PERSONALES=['title','description','lat','lng','locality','admin_area_3','adminArea3','plate_private','platePrivate','vin_private','vinPrivate','cadastral_plan_private','cadastralPlanPrivate','folio_real_private','folioRealPrivate','altEs','altEn'];
/** dir_listing_without_person */
export function sinDuenno(v:unknown):unknown{
 if(!objeto(v))return v;
 return Object.fromEntries(Object.entries(v).filter(([k])=>!PERSONALES.includes(k)).map(([k,x])=>[k,objeto(x)&&['listing','vehicle','property','media'].includes(k)?Object.fromEntries(Object.entries(x).filter(([y])=>!PERSONALES.includes(y))):x]));
}
/** dir_account_erase_listings, dir_account_erase_buyer_requests, their saves (saved_end_with_account) and their part of the reports. Everything is read before anything is written. */
async function olvida(c:Cambio,persona:string){
 const suyos=await c.filas(anuncios,{seller_profile_id:persona}),ids=JSON.stringify(suyos.map(l=>l.id)),en={sql:'t.listing_id in(select value from json_each(?1))',valores:[ids]};
 const agente=await c.filas(anuncios,{sql:'t.agent_profile_id=?1 and t.seller_profile_id<>?1',valores:[persona]});
 const con=await Promise.all(suyos.map(async l=>({l,...await detalle(c,l)})));
 const media=suyos.length?await c.filas(fotos,en):[],historias=suyos.length?await c.filas(historia,en):[];
 const propios=await c.filas(recibos,{actor_id:persona});
 const recibidas=await c.filas(pedidos,{sql:'t.requester_id=?1 or t.listing_id in(select value from json_each(?2))',valores:[persona,ids]});
 const mios=await c.filas(guardados,{profile_id:persona}),reportes=await c.filas(reportesAnuncio,{reporter_id:persona});
 for(const l of agente)await c.cambia(anuncios,l,{agent_profile_id:null});
 for(const {l,v,p} of con){
  const cerrar=!['archived','sold','rented'].includes(String(l.status));
  const cerrado=cerrar?{...l,status:'archived',status_changed_at:c.ahora,revision:Number(l.revision)+1,updated_at:c.ahora}:l;
  const n=await c.cambia(anuncios,l,{...entera(anuncios,cerrado),title:'Cuenta eliminada',description:null,lat:null,lng:null,locality:null,admin_area_3:null,agent_profile_id:null});
  if(cerrar)await anota(c,n,'status',crypto.randomUUID(),persona,sinDuenno(retrato(l,v,p)),sinDuenno(retrato(cerrado,v,p)));
  if(v&&(v.plate_private!==null||v.vin_private!==null))await c.cambia(vehiculos,v,{plate_private:null,vin_private:null});
  if(p&&(p.cadastral_plan_private!==null||p.folio_real_private!==null))await c.cambia(propiedades,p,{cadastral_plan_private:null,folio_real_private:null});
 }
 for(const m of media)await c.cambia(fotos,m,{status:'removed',sort:null,removed_by:m.removed_by??persona,removed_at:m.removed_at??c.ahora,alt_es:null,alt_en:null});
 for(const h of historias){const x={before:sinDuenno(h.before),after:sinDuenno(h.after)};if(canonica(x.before)!==canonica(h.before)||canonica(x.after)!==canonica(h.after))await c.cambia(historia,h,x);}
 for(const r of propios){const x={input:sinDuenno(r.input),result:sinDuenno(r.result)};if(canonica(x.input)!==canonica(r.input)||canonica(x.result)!==canonica(r.result))await c.cambia(recibos,r,x);}
 for(const r of recibidas)if(r.name!=='Cuenta eliminada'||r.status!=='closed')await c.cambia(pedidos,r,{name:'Cuenta eliminada',phone:null,email:'eliminada@anonimo.invalid',message:null,status:'closed',updated_at:c.ahora});
 for(const g of mios)await c.borra(guardados,g);
 // The words of an open report stay until the team closes it.
 for(const r of reportes)await c.cambia(reportesAnuncio,r,{reporter_id:null,contact_email:null,input_hash:'0'.repeat(64),message:r.status==='open'?r.message:BORRADO});
}

// --- Reading
/** Rows of a table of this area, as the API would give them, with what is encrypted opened. */
async function ve(x:Lectura,t:Tabla,resto:string,...valores:unknown[]):Promise<Fila[]>{
 const {results}=await x.db.prepare(`select t.* from ${t.en} t where ${resto}`).bind(...valores).all<Fila>();
 return x.abre(t,results.map(r=>Object.fromEntries(Object.entries(t.columnas).map(([k,c])=>[k,t.selladas?.includes(k)?r[k]:saca(c.tipo,r[k])]))));
}
const primero=async(x:Lectura,t:Tabla,resto:string,...v:unknown[])=>(await ve(x,t,resto,...v))[0]??null;
const numero=async(x:Lectura,sql:string,...v:unknown[])=>(await x.db.prepare(sql).bind(...v).all<{n:number}>()).results[0]?.n??0;
const topeVe=async(x:Lectura,k:string)=>Number((await primero(x,topes,'t.key=?1',k))?.value??porDefecto(k));
const fotosVe=(x:Lectura,id:unknown)=>ve(x,fotos,"t.listing_id=?1 and t.status='active' order by t.sort",id);
/** dir_listing_owner_item */
async function elemento(x:Lectura,l:Fila,actor:unknown,estado:string):Promise<Fila>{
 const mio=l.seller_profile_id===actor,si=(v:unknown)=>mio?v:null,media=await fotosVe(x,l.id),v=await primero(x,vehiculos,'t.listing_id=?1',l.id),p=await primero(x,propiedades,'t.listing_id=?1',l.id);
 return {id:l.id,code:l.public_code,revision:l.revision,status:estado,moderationStatus:l.moderation_status,title:l.title,description:l.description,priceMinor:l.price_minor,currency:l.currency,priceCrcNorm:l.price_crc_norm,fxRateDate:l.fx_rate_date,
  adminArea1:l.admin_area_1,adminArea2:l.admin_area_2,adminArea3:l.admin_area_3,locality:l.locality,lat:si(l.lat),lng:si(l.lng),placeId:l.place_id,agentId:l.agent_profile_id,sellerKind:l.seller_kind,mine:mio,canEdit:mio,photoCount:media.length,
  photos:media.map(m=>({id:m.id,sort:m.sort,path1600:m.path_1600,path800:m.path_800,path320:m.path_320,width:m.width,height:m.height,altEs:m.alt_es,altEn:m.alt_en})),
  publishedAt:l.published_at,expiresAt:l.expires_at,updatedAt:l.updated_at,
  vehicle:v&&{makeId:v.make_id,modelId:v.model_id,vehicleType:v.vehicle_type,version:v.version,year:v.year,condition:v.condition,mileageKm:v.mileage_km,transmission:v.transmission,fuel:v.fuel,drivetrain:v.drivetrain,engineCc:v.engine_cc,doors:v.doors,seats:v.seats,color:v.color,
   acceptsTradeIn:v.accepts_trade_in,sellerFinancing:v.seller_financing,marchamoCurrentDeclared:v.marchamo_current_declared,rtvCurrentDeclared:v.rtv_current_declared,taxesPaidDeclared:v.taxes_paid_declared,platePrivate:si(v.plate_private),vinPrivate:si(v.vin_private)},
  property:p&&{operation:p.operation,propertyType:p.property_type,bedrooms:p.bedrooms,bathrooms:p.bathrooms,parkingSpaces:p.parking_spaces,builtM2:p.built_m2,lotM2:p.lot_m2,floors:p.floors,yearBuilt:p.year_built,furnished:p.furnished,petsAllowed:p.pets_allowed,inCondominium:p.in_condominium,
   hoaFeeMinor:p.hoa_fee_minor,minLeaseMonths:p.min_lease_months,amenities:p.amenities,cadastralPlanPrivate:si(p.cadastral_plan_private),folioRealPrivate:si(p.folio_real_private)}};
}
const micros=(h:string)=>Math.floor(Date.parse(`${h.slice(0,19)}Z`)/1000)*1_000_000+Number((/\.(\d+)/.exec(h)?.[1]??'').padEnd(6,'0'));
/** The places that a person manages now, with their role, of one section. */
async function susLugares(x:Lectura,actor:string,seccion:string):Promise<{p:Lugar;role:string}[]>{
 const m=x.fuera.negocios?(await x.db.prepare(`select place_id,role from ${x.en('dir_place_managers')} where user_id=?1 and status='active' limit 1000`).bind(actor).all<{place_id:string;role:string}>()).results
  :await x.fuera.lee(`dir_place_managers?select=place_id,role&user_id=eq.${actor}&status=eq.active&limit=1000`) as {place_id:string;role:string}[];
 const l=await lugaresDe(x.fuera,m.map(y=>y.place_id));
 return m.flatMap(y=>{const p=l.find(z=>z.id===y.place_id);return p&&p.status!=='removed'&&p.vertical_id===seccion?[{p,role:y.role}]:[];}).sort((a,b)=>a.p.name<b.p.name?-1:a.p.name>b.p.name?1:a.p.id<b.p.id?-1:1);
}
/** The members of the teams of the owners of those places: who may be the agent of a property. */
async function agentes(x:Lectura,lugares:readonly {p:Lugar}[]){
 const duennos=new Map<string,string[]>();
 for(const {p} of lugares){const d=await duennoDe(x.fuera,async(_t,_c,sql,...v)=>(await x.db.prepare(sql).bind(...v).all<{c0:string}>()).results.map(r=>({u:r.c0})),p.id);if(d)duennos.set(d,[...duennos.get(d)??[],p.id]);}
 if(!duennos.size)return [];
 const equipo=await x.fuera.lee(`pro_company_members?select=member_user_id,member_name,member_email,owner_id&owner_id=in.(${[...duennos.keys()].join(',')})&active=is.true&role=in.(admin,manager,member)&limit=1000`);
 if(!equipo.length)return [];
 const vivos=new Set((await x.fuera.lee(`profiles?select=id,is_disabled&id=in.(${[...new Set(equipo.map(m=>String(m.member_user_id)))].join(',')})`)).filter(p=>!p.is_disabled).map(p=>String(p.id)));
 const out=new Map<string,{id:string;name:string;placeIds:Set<string>}>();
 for(const m of equipo){
  const id=String(m.member_user_id);if(!vivos.has(id))continue;
  const nombre=recorta(m.member_name)??String(m.member_email),y=out.get(id)??{id,name:nombre,placeIds:new Set<string>()};if(nombre<y.name)y.name=nombre;
  for(const l of duennos.get(String(m.owner_id))??[])y.placeIds.add(l);out.set(id,y);
 }
 return [...out.values()].sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:a.id<b.id?-1:1).map(a=>({...a,placeIds:[...a.placeIds].sort()}));
}
const porNombre=(a:Fila,b:Fila)=>String(a.name)<String(b.name)?-1:String(a.name)>String(b.name)?1:Number(a.id)-Number(b.id);
async function inventario(x:Lectura,{p_actor,p_vertical,p_filter,p_cursor,p_limit}:Fila){
 const filtro=x.dados.has('p_filter')?p_filter:'active',lim=p_limit===null?50:Number(p_limit),actor=p_actor as string,vertical=p_vertical as string;
 if(p_actor===null||!['vehiculos','inmuebles'].includes(vertical)||!['active','closed'].includes(String(filtro))||lim<1||lim>100)throw malo('Invalid inventory query');
 let desde:[number,string]|null=null;
 if(p_cursor!==null){const m=/^([0-9]{1,20})_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(String(p_cursor));if(!m)throw malo('Invalid cursor','dir_listing_cursor');desde=[Number(m[1]),m[2]!];}
 const lugares=await susLugares(x,actor,vertical==='vehiculos'?'vehicle_dealer':'real_estate');
 const places=lugares.map(({p,role})=>({id:p.id,name:p.name,slug:p.slug,role,placeStatus:p.status}));
 const agents=vertical==='inmuebles'?await agentes(x,lugares):[];
 let catalog:Fila|null=null,financing:Fila[]|null=null;
 if(vertical==='vehiculos'){
  const marcas=await x.fuera.lee('ref_vehicle_makes?select=id,name,slug&active=is.true&order=name,id&limit=1000'),modelos:Fila[]=[];
  for(let k=0;;k++){const r=await x.fuera.lee(`ref_vehicle_models?select=id,make_id,name,slug,vehicle_type&active=is.true&order=name,id&limit=1000&offset=${k*1000}`);modelos.push(...r);if(r.length<1000||k>=20)break;}
  const activas=new Set(marcas.map(m=>m.id));
  catalog={makes:marcas.map(m=>({id:m.id,name:m.name,slug:m.slug})),models:modelos.filter(m=>activas.has(m.make_id)).map(m=>({id:m.id,makeId:m.make_id,name:m.name,slug:m.slug,vehicleType:m.vehicle_type}))};
  const vieja=Date.parse(x.ahora)-await topeVe(x,'financing_max_age_days')*DIA;
  financing=(await ve(x,financiamientos,'t.place_id in(select value from json_each(?1)) order by t.place_id',JSON.stringify(places.map(p=>p.id)))).map(f=>({placeId:f.place_id,revision:f.revision,status:f.status,annualRatePct:f.annual_rate_pct,maxTermMonths:f.max_term_months,minDownPaymentPct:f.min_down_payment_pct,declaredAt:f.declared_at,stale:Date.parse(String(f.declared_at))<=vieja}));
 }
 // Their own, and the ones of the places they manage now (whatever the section of the place).
 const manejados=x.fuera.negocios?await x.fuera.negocios.manejados(actor):(await x.fuera.lee(`dir_place_managers?select=place_id&user_id=eq.${actor}&status=eq.active&limit=1000`)).map(m=>String(m.place_id));
 const todos=await ve(x,anuncios,'t.vertical=?1 and (t.seller_profile_id=?2 or t.place_id in(select value from json_each(?3))) order by t.updated_at desc,t.id desc',vertical,actor,JSON.stringify(manejados));
 const efectivo=(l:Fila)=>PUBLICOS.includes(String(l.status))&&vence(l,x.ahora)?'expired':String(l.status);
 const pagina=todos.filter(l=>(filtro==='active'?['draft','published','reserved']:['sold','rented','archived','suspended','expired']).includes(efectivo(l)))
  .filter(l=>!desde||micros(String(l.updated_at))<desde[0]||(micros(String(l.updated_at))===desde[0]&&String(l.id)<desde[1])).slice(0,lim+1);
 const items=await Promise.all(pagina.slice(0,lim).map(l=>elemento(x,l,actor,efectivo(l)))),ultimo=pagina[lim-1];
 const suyos=todos.filter(l=>l.seller_profile_id===actor);
 const comoNegocio=places.length>0||!!await numero(x,`select count(*) n from ${anuncios.en} where seller_profile_id=?1 and seller_kind='business'`,actor);
 return {vertical,filter:filtro,sellerKind:comoNegocio?'business':'private',businessVerified:!!(await primero(x,vendedores,'t.profile_id=?1',actor))?.business_verified,
  limits:{privateActivePerVertical:await topeVe(x,'private_active_per_vertical'),businessUnverifiedPublished:await topeVe(x,'business_unverified_published'),minPhotosToPublish:await topeVe(x,'min_photos_publish'),maxPhotos:30},
  counts:{active:suyos.filter(l=>['draft','published','reserved'].includes(String(l.status))).length,published:suyos.filter(l=>PUBLICOS.includes(String(l.status))&&l.expires_at!==null&&!vence(l,x.ahora)).length},
  places,agents,catalog,financing,items,nextCursor:pagina.length>lim&&ultimo?`${micros(String(ultimo.updated_at))}_${String(ultimo.id)}`:null};
}
async function cifras(x:Lectura,{p_actor,p_vertical,p_days}:Fila){
 const n=Number(p_days);
 if(p_actor===null||(p_vertical!==null&&!['vehiculos','inmuebles'].includes(String(p_vertical)))||![7,30,90].includes(n))throw malo('Invalid metrics query');
 const hasta=enCr(x.ahora),desde=new Date(Date.parse(hasta)-(n-1)*DIA).toISOString().slice(0,10);
 const suyos=await ve(x,anuncios,'t.seller_profile_id=?1 and t.vertical=?2 order by t.updated_at desc',p_actor,p_vertical);
 const items=await Promise.all(suyos.map(async l=>{
  const pedidas=(await x.db.prepare(`select kind,created_at from ${pedidos.en} where listing_id=?1`).bind(l.id).all<{kind:string;created_at:string}>()).results.filter(r=>{const d=enCr(r.created_at);return d>=desde&&d<=hasta;});
  return {listingId:l.id,code:l.public_code,views:await numero(x,`select coalesce(sum(count),0) n from ${vistasDia.en} where listing_id=?1 and metric='view' and day between ?2 and ?3`,l.id,desde,hasta),
   requests:Object.fromEntries(['interest','test_drive','visit'].map(k=>[k,pedidas.filter(r=>r.kind===k).length])),saves:await numero(x,`select count(*) n from ${guardados.en} where listing_id=?1`,l.id)};
 }));
 return {days:n,from:desde,to:hasta,items};
}
async function recibidas(x:Lectura,{p_actor,p_vertical}:Fila){
 const rs=await ve(x,pedidos,`t.listing_id in(select id from ${anuncios.en} where seller_profile_id=?1 and vertical=?2) order by t.created_at desc limit 200`,p_actor,p_vertical);
 const ls=new Map((await ve(x,anuncios,'t.seller_profile_id=?1 and t.vertical=?2',p_actor,p_vertical)).map(l=>[l.id,l]));
 return {items:rs.map(r=>{const l=ls.get(r.listing_id)!;return {...pedidoJson(r),listing:{id:l.id,code:l.public_code,title:l.title,status:l.status}};}),open:rs.filter(r=>r.status==='new').length};
}
const guardadoMio=async(x:Lectura,{p_actor,p_code}:Fila)=>({saved:!!await numero(x,`select count(*) n from ${guardados.en} s join ${anuncios.en} l on l.id=s.listing_id where s.profile_id=?1 and l.public_code=?2`,p_actor,codigo(p_code))});
/** dir_listing_fuzz: 305 to 495 metres away, always the same for a listing. */
function movido(id:string,lat:unknown,lng:unknown):[number|null,number|null]{
 if(lat===null)return [null,null];
 const h=md5(`ccr-listing-fuzz:${id}`),d=305+(parseInt(h.slice(0,4),16)%191),t=((parseInt(h.slice(4,8),16)%3600)/10)*Math.PI/180,R=6_371_008.8,g=180/Math.PI,cinco=(n:number)=>Math.round(n*1e5)/1e5;
 return [cinco(Number(lat)+d/R*Math.cos(t)*g),cinco(Number(lng)+d/R*Math.sin(t)/Math.cos(Number(lat)*Math.PI/180)*g)];
}
/** dir_listing_public, over what the views public_vehicle_listings and public_property_listings give. */
async function publico(x:Lectura,{p_code}:Fila):Promise<Fila|null>{
 if(typeof p_code!=='string'||!CODIGO.test(p_code))return null;
 const l=await primero(x,anuncios,'t.public_code=?1',p_code);
 if(!l||!visible(l,x.ahora)||l.expires_at===null)return null;
 const carro=l.vertical==='vehiculos',d=await primero(x,carro?vehiculos:propiedades,'t.listing_id=?1',l.id);if(!d)return null;
 let marca:Fila|undefined,modelo:Fila|undefined;
 if(carro){marca=(await x.fuera.lee(`ref_vehicle_makes?select=slug,name&id=eq.${String(d.make_id)}`))[0];modelo=(await x.fuera.lee(`ref_vehicle_models?select=slug,name&id=eq.${String(d.model_id)}`))[0];if(!marca||!modelo)return null;}
 const p=await lugarDe(x.fuera,l.place_id),abierto=!!p&&['published','closed_permanently'].includes(p.status),media=await fotosVe(x,l.id),[lat,lng]=movido(String(l.id),l.lat,l.lng);
 let financing:Fila|null=null;
 if(carro&&d.seller_financing&&p?.status==='published'){
  const f=await primero(x,financiamientos,"t.place_id=?1 and t.status='active' and t.declared_at>?2",l.place_id,new Date(Date.parse(x.ahora)-await topeVe(x,'financing_max_age_days')*DIA).toISOString());
  if(f)financing={annualRatePct:f.annual_rate_pct,maxTermMonths:f.max_term_months,minDownPaymentPct:f.min_down_payment_pct,providerKind:f.provider_kind,providerName:f.provider_name,declaredAt:f.declared_at,declaredBySeller:true,labelEs:'Declarada por el vendedor; ContrataCR no la comprueba.',labelEn:'Declared by the seller; not checked by ContrataCR.'};
 }
 const {listing_id:_a,plate_private:_b,vin_private:_c,cadastral_plan_private:_d,folio_real_private:_e,make_id:_f,model_id:_g,...detalles}=d;void [_a,_b,_c,_d,_e,_f,_g];
 return {vertical:l.vertical,code:l.public_code,seller_kind:l.seller_kind,place_slug:abierto?p!.slug:null,place_name:abierto?p!.name:null,seller_business_verified:l.seller_kind==='business'&&!!(await primero(x,vendedores,'t.profile_id=?1',l.seller_profile_id))?.business_verified,
  title:l.title,description:l.description,price_minor:l.price_minor,currency:l.currency,price_crc_norm:l.price_crc_norm,fx_rate_date:l.fx_rate_date,country_code:l.country_code,admin_area_1:l.admin_area_1,admin_area_2:l.admin_area_2,admin_area_3:l.admin_area_3,locality:l.locality,
  approx_lat:lat,approx_lng:lng,location_radius_m:lat===null?null:500,published_at:l.published_at,expires_at:l.expires_at,updated_at:l.updated_at,...carro?{make_slug:marca!.slug,make_name:marca!.name,model_slug:modelo!.slug,model_name:modelo!.name}:{},...detalles,status:l.status,
  photo_count:media.length,cover_path_800:media[0]?.path_800??null,cover_path_320:media[0]?.path_320??null,
  photos:media.map(m=>({path1600:m.path_1600,path800:m.path_800,path320:m.path_320,width:m.width,height:m.height,altEs:m.alt_es,altEn:m.alt_en})),financing};
}
async function enRevision(x:Lectura,{p_limit}:Fila){
 const ls=await ve(x,anuncios,"t.moderation_status='review' order by t.updated_at,t.id limit ?1",Math.min(Math.max(p_limit===null?50:Number(p_limit),1),200));
 return Promise.all(ls.map(async l=>({listingId:l.id,code:l.public_code,vertical:l.vertical,status:l.status,revision:l.revision,title:l.title,priceMinor:l.price_minor,currency:l.currency,priceCrcNorm:l.price_crc_norm,
  flags:(await ve(x,avisos,'t.listing_id=?1 order by t.id',l.id)).map(f=>({kind:f.kind,key:f.key,detail:f.detail,at:f.created_at})),openReports:await numero(x,`select count(*) n from ${reportesAnuncio.en} where listing_id=?1 and status='open'`,l.id)})));
}

const solo=['service_role'] as const,copias=['dir_places','dir_place_managers'];
const lee=(args:string,f:(x:Lectura,a:Fila)=>Promise<unknown>)=>({args:argumentos(args),pueden:solo,copias,lee:f});
const escribe=(args:string,f:(c:Cambio,a:Fila)=>Promise<unknown>)=>({args:argumentos(args),pueden:solo,copias,escribe:f});
export const anunciosArea:Area={
 nombre:'anuncios',tablas:[anuncios,vehiculos,propiedades,fotos,historia,recibos,avisos,pedidos,guardados,vendedores,topes,financiamientos,vistasDia,vistasVistas,reportesAnuncio],
 funciones:{
  dir_listing_mutate:escribe('p_actor:uuid p_input:json',cambia),
  dir_listing_assign_agent:escribe('p_actor:uuid p_input:json',asigna),
  dir_listing_media_mutate:escribe('p_actor:uuid p_input:json',foto),
  dir_listing_moderate:escribe('p_actor:uuid p_input:json',modera),
  dir_listing_financing_set:escribe('p_actor:uuid p_input:json',financia),
  dir_listing_expire_due:escribe('p_actor:uuid p_limit:entero?',vencen),
  dir_listing_fx_refresh:escribe('p_actor:uuid',dolar),
  dir_listing_activity_record:escribe('p_code:texto p_metric:texto p_visitor:texto p_actor:uuid?',visto),
  dir_listing_request_create:escribe('p_actor:uuid p_code:texto p_input:json',pide),
  dir_listing_request_set_status:escribe('p_actor:uuid p_input:json',marca),
  dir_listing_save_set:escribe('p_actor:uuid p_code:texto p_saved:si',guarda),
  dir_listing_report_create:escribe('p_actor:uuid? p_code:texto p_input:json',reporta),
  dir_account_close_listings:{...escribe('p_user:uuid p_all:si',cierra),nada:true},
  dir_listing_owner_list:lee('p_actor:uuid p_vertical:texto p_filter:texto? p_cursor:texto? p_limit:entero?',inventario),
  dir_listing_owner_metrics:lee('p_actor:uuid p_vertical:texto p_days:entero',cifras),
  dir_listing_request_owner_list:lee('p_actor:uuid p_vertical:texto',recibidas),
  dir_listing_saved_mine:lee('p_actor:uuid p_code:texto',guardadoMio),
  dir_listing_public:lee('p_code:texto',publico),
  dir_listing_review_queue:lee('p_limit:entero?',enRevision),
 },
 olvida:(c,persona)=>olvida(c,persona),
};
