import type {Cambio} from '../decidir';
import {BORRADO,corta,DIA,enTexto,entre,esPedido,letras,recibo,texto,uuidDe,derivado} from '../directorio';
import {Falla} from '../errores';
import type {Fila} from '../tipos';
import {intentaUuid} from '../valores';
import {retrato} from './encargados';
import {otroPaso,type Estado} from './lugar';
import {bitacora,historial,horas,lugares,origen,recibos,reportes} from './tablas';

// Reports of a place: wrong data, closed, removal (dir_report_create and dir_report_resolve of 270, dir_admin_report_resolve of 277). The reports of a listing share the table in Supabase but are of the ads:
// they stay there, and here they are only asked about.
const objeto=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const CLASES=['wrong_info','closed','duplicate','removal_request','abuse','other'],CORREO=/^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const sha=async(s:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
const deAnuncio=(c:Cambio,filtros:Record<string,string>)=>c.fuera.lee(`dir_reports?${new URLSearchParams({select:'id',listing_id:'not.is.null',...filtros})}`);

/** dir_report_create. Anybody may call it through the site, with or without an account. */
export async function reporta(c:Cambio,{p_actor,p_slug,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid report');
 if(!objeto(p_input))throw mal();
 const i=p_input,rid=uuidDe(i,'reportId'),correo=corta(texto(i,'email')??'').toLowerCase()||null,clase=texto(i,'kind')??'',mensaje=corta(texto(i,'message')??'');
 if(!rid||!CLASES.includes(clase)||!entre(mensaje,5,2000)||(correo!==null&&(!CORREO.test(correo)||letras(correo)>254)))throw mal();
 const p=typeof p_slug==='string'?await c.una(lugares,{slug:p_slug}):null;
 if(!p||!['published','closed_permanently'].includes(String(p.status)))throw new Falla('P0002','Place unavailable');
 const h=await sha(enTexto({slug:p_slug,actor:p_actor,kind:clase,message:mensaje,email:correo}));
 const antes=await c.una(reportes,{id:rid});
 if(antes){if(antes.input_hash!==h)throw new Falla('22023','Report id reused');return {ok:true};}
 if((await deAnuncio(c,{id:`eq.${rid}`})).length)throw new Falla('22023','Report id reused');
 const demasiados=()=>new Falla('54000','Too many reports',{hint:'dir_report_cap'}),ayer=c.hace(DIA);
 if(await c.cuenta(reportes,'t.place_id=?1 and t.created_at>?2',p.id,ayer)>=20)throw demasiados();
 // The e-mail is kept encrypted: the ones of the day are opened and compared, with those of the ads.
 if(correo!==null){
  const mios=(await c.filas(reportes,{sql:'t.contact_email is not null and t.created_at>?1',valores:[ayer]})).filter(r=>r.contact_email===correo).length;
  if(mios+(mios<5?(await deAnuncio(c,{contact_email:`eq.${correo}`,created_at:`gt.${ayer}`,limit:'5'})).length:0)>=5)throw demasiados();
 }
 await c.inserta(reportes,{id:rid,place_id:p.id,kind:clase,message:mensaje,contact_email:correo,reporter_id:p_actor,input_hash:h});
 return {ok:true};
}

const estadoDe=async(c:Cambio,pid:unknown):Promise<Estado&{p:Fila}>=>{const p=(await c.una(lugares,{id:pid}))!;return {p,h:await c.filas(horas,{place_id:pid})};};
/** A change of status of the reported place, as one more action of dir_place_mutate in this step. */
const aEstado=(c:Cambio,actor:string,accion:string,pid:unknown,status:string,revision:unknown,e:Estado)=>
 otroPaso(c,actor,{action:'status',status,placeId:pid,revision,actionId:accion},e);

/** dir_report_resolve */
export async function resuelve(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid resolution');
 if(!objeto(p_input))throw mal();
 const i=p_input,actor=p_actor as string|null,aid=uuidDe(i,'actionId'),rid=uuidDe(i,'reportId'),dec=texto(i,'decision');
 if(actor===null||!aid||!rid||!['accept','reject'].includes(dec??'')||letras(texto(i,'note')??'')>1000)throw mal();
 const previo=await recibo(c,recibos,actor,aid,i);if(previo)return previo;
 const r=await c.una(reportes,{id:rid});if(!r)throw new Falla('P0002','Report not found');
 if(r.status!=='open')throw new Falla('PT409','Report already resolved');
 let place:unknown=null;
 if(dec==='accept'&&r.kind==='removal_request')place=(await aEstado(c,actor,derivado(aid,'removal'),r.place_id,'removed',i.revision,await estadoDe(c,r.place_id))).result;
 const status=dec==='accept'?'accepted':'rejected';
 await c.cambia(reportes,r,{status,resolution_note:corta(texto(i,'note')??'')||null,resolved_by:actor,resolved_at:c.ahora});
 const result={reportId:rid,status,place};
 await c.inserta(recibos,{actor_id:actor,action_id:aid,input:i,result});return result;
}

const DECISIONES=['fix','hide','close','remove','recategorize','reject'],CAMPOS=['name','addressLine','locality','adminArea1','adminArea2','adminArea3','phone','website','email','lat','lng','locationPrecision'];
const QUEDA:Record<string,string>={hide:'hidden',close:'closed_permanently',remove:'removed'};
/** dir_admin_report_resolve */
export async function decideReporte(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid resolution');
 if(p_actor===null||!objeto(p_input)||!esPedido(p_input,'actionId','reportId','decision','reason','revision','place','vertical'))throw mal();
 const i=p_input,actor=p_actor as string,aid=intentaUuid(texto(i,'actionId')),rid=intentaUuid(texto(i,'reportId')),dec=texto(i,'decision')??'',why=corta(texto(i,'reason')??'')||null,pl=i.place;
 // As in SQL, a revision that is not said passes here: whoever needs it refuses it.
 if(!aid||!rid||!DECISIONES.includes(dec)||why===null||!entre(why,3,1000)||(dec!=='reject'&&'revision' in i&&typeof i.revision!=='number')||('place' in i)!==(dec==='fix')||('vertical' in i)!==(dec==='recategorize')
  ||(dec==='fix'&&(!objeto(pl)||!Object.keys(pl).length||!esPedido(pl,...CAMPOS))))throw mal();
 const previo=await recibo(c,recibos,actor,aid,i);if(previo)return previo;
 const r=await c.una(reportes,{id:rid});if(!r)throw new Falla('P0002','Report not found');
 if(r.status!=='open')throw new Falla('PT409','Report already resolved',{hint:'dir_report_closed'});
 let e=await estadoDe(c,r.place_id);const antes=retrato(e.p,e.h),rev=i.revision;
 if(dec!=='reject'&&typeof rev==='number'&&e.p.revision!==rev)throw new Falla('PT409','Place changed');
 if(dec==='fix')e=await otroPaso(c,actor,{action:'update',actionId:derivado(aid,'fix'),placeId:e.p.id,revision:rev,place:pl,source:{id:'contratacr',ref:`report:${rid}`}},e);
 else if(QUEDA[dec]){
  if(e.p.status===QUEDA[dec])throw new Falla('22023','Nothing to change');
  e=await aEstado(c,actor,derivado(aid,'status'),e.p.id,QUEDA[dec],rev,e);
 }else if(dec==='recategorize'){
  const otra=texto(i,'vertical')??'',v=otra===e.p.vertical_id?undefined:(await c.fuera.lee(`dir_verticals?${new URLSearchParams({select:'id,attribute_keys',id:`eq.${otra}`,active:'is.true'})}`))[0];
  if(!v)throw new Falla('22023','Invalid vertical');
  const attributes=Object.fromEntries(Object.entries((e.p.attributes??{}) as Fila).filter(([k])=>(v.attribute_keys as string[]).includes(k)));
  const p=await c.cambia(lugares,e.p,{vertical_id:v.id,attributes,revision:Number(e.p.revision)+1,updated_at:c.ahora});e={p,h:e.h};
  await c.inserta(origen,{place_id:p.id,field:'vertical',source_id:'contratacr',source_ref:`report:${rid}`,action_id:aid});
  await c.inserta(historial,{place_id:p.id,action_id:aid,actor_id:actor,action:'update',revision:p.revision,before:antes,after:retrato(p,e.h)});
 }
 const status=dec==='reject'?'rejected':'accepted';
 await c.cambia(reportes,r,{status,resolution_note:why,resolved_by:actor,resolved_at:c.ahora});
 const result={reportId:rid,status,decision:dec,placeId:e.p.id,slug:e.p.slug,revision:e.p.revision,placeStatus:e.p.status,vertical:e.p.vertical_id};
 await c.inserta(bitacora,{actor_id:actor,action_id:aid,kind:'report',target_id:rid,place_id:e.p.id,decision:dec,reason:why,before:{...antes,report:r.kind},after:retrato(e.p,e.h)});
 await c.inserta(recibos,{actor_id:actor,action_id:aid,input:i,result});return result;
}

/** dir_records_end_with_account, its part of the reports: the words of an open one stay until the team closes it. */
export async function sueltaReportes(c:Cambio,suyos:readonly Fila[]):Promise<void>{
 for(const r of suyos)await c.cambia(reportes,r,{reporter_id:null,contact_email:null,input_hash:'0'.repeat(64),message:r.status==='open'?r.message:BORRADO});
}
