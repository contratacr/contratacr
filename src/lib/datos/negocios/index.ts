import {lugaresDeBorrador} from './aqui';
import {PUBLICO} from '../copias';
import type {Cambio} from '../decidir';
import {autoriza,corta,DIA,entre,enTexto,esPedido,maneja,olvidaRecibos,recibo,texto,uuidDe} from '../directorio';
import {Falla} from '../errores';
import {argumentos,type Area,type Fila,type Fuera,type Lectura} from '../tipos';
import {valor} from '../valores';
import {administrador,dejaSinEncargado,nivelSin,reclamoEnLugar} from './encargados';
import {creaEquipo,creaPropio,pideAlta} from './altas';
import {borraBorradores} from './borrador';
import {compruebaTelefono,mandaAlTelefono,permisoDeFarmacia} from './comprobaciones';
import {cambiaAtributos,cambiaPropio} from './duenno';
import {carga,cargaExtras,prepara,preparaExtras,reclasifica} from './importar';
import {cambiaLugar} from './lugar';
import {decideReporte,reporta,resuelve,sueltaReportes} from './reportes';
import {abreReclamo,abreRevisado,cierra,decideEquipo,fila as cola_reclamos,leeCierre,mandaCodigo,opciones,retira,revisa,revisaCodigo,vence,ver,type Cierre} from './reclamos';
import {bitacora,denuncias,documentos,encargados,fotos,historial,horas,lugares,origen,reclamos,recibos,sucesos,chequeos,permisosSalud,reportes as reportesDeLugar,lotes,filasDeLote,lotesExtra,filasExtra} from './tablas';

// The photos of the businesses, the documents of the claims and who manages a place (docs/infra/puerta-de-datos.md). The place and who manages it are read from the tables of the area; the review a photo goes with is asked of Supabase until the reviews are here.
const TOPES={resena:5,dia:20,lugar:80,denuncias:20,documentos:5,documentosDia:20};
const objeto=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const limpio=(v:string|null)=>corta((v??'').replace(/\s+/g,' '))||null;
const sha=async(s:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
const F=fotos.en,D=denuncias.en;
/** dir_photo_json */
const comoFoto=(m:Fila):Fila=>({id:m.id,status:m.status==='active'?'approved':m.status,origin:m.origin,caption:m.caption,width:m.width,height:m.height,reviewId:m.review_id,revision:m.revision,createdAt:m.created_at,category:m.category});
/** dir_place_public is not null, for a place as Supabase has it now. */
async function publico(x:Fuera,p:Fila):Promise<boolean>{
 if(p.status!=='published'&&p.status!=='closed_permanently')return false;
 const v=(await x.lee(`dir_verticals?select=active,requires_license&id=eq.${String(p.vertical_id)}`))[0];
 return !!v&&v.active===true&&(v.requires_license!==true||p.verification_level==='license_verified');
}
// These functions only run with the area here: the place and who manages it are its own.
const lugarPor=async(x:Fuera,por:'id'|'slug',v:unknown):Promise<Fila|undefined>=>(await x.negocios!.lugares(por,[String(v)]))[0];

/** dir_place_photo_add. The lock of the place is the step. */
async function sube(c:Cambio,{p_actor,p_member,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid photo');
 if(p_actor===null||!objeto(p_input)||!esPedido(p_input,'actionId','mediaId','slug','review','caption','sha256','width','height','path1600','path800','path320','url','store','category'))throw mal();
 const i=p_input,actor=p_actor as string,humano=(p_member??p_actor) as string,aid=uuidDe(i,'actionId'),mid=uuidDe(i,'mediaId'),cap=limpio(texto(i,'caption')),base=`dir-places/${mid}/`;
 const ruta=(k:string,lado:number)=>[`${base}${lado}.webp`,`${base}${lado}.jpg`].includes(texto(i,k)??'');
 if(!aid||!mid||['width','height'].some(k=>k in i&&typeof i[k]!=='number')||!/^[a-f0-9]{64}$/.test(texto(i,'sha256')??'')||('review' in i&&typeof i.review!=='boolean')
  ||!entre(cap??'x',1,200)||/(https?:\/\/|www\.)/i.test(cap??'')||!ruta('path1600',1600)||!ruta('path800',800)||!ruta('path320',320)||!['supabase','r2'].includes(texto(i,'store')??'supabase')
  ||('category' in i&&!['menu','food','interior','exterior','other'].includes(texto(i,'category')??''))||!new RegExp(`^https://[a-z0-9.-]+(:[0-9]+)?/api/fotos-lugar/${mid}$`).test(texto(i,'url')??''))throw mal();
 const prior=await recibo(c,recibos,actor,aid,i);if(prior)return prior;
 const slug=texto(i,'slug'),p=slug&&/^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/.test(slug)?await lugarPor(c.fuera,'slug',slug):undefined;
 if(!p||!await publico(c.fuera,p))throw new Falla('P0002','Place not found');
 // Who publishes at once: a manager of the claimed place, or a team member allowed to publish listings.
 let propia=false;
 if(p_member!==null&&p_member!==p_actor){await autoriza(c.fuera,p_actor,p_member,p.id,'listing.publish');propia=true;}
 else propia=p.claim_status==='claimed'&&await maneja(c.fuera,p.id,p_actor);
 let resena:string|null=null;
 if(i.review===true){
  if(propia)throw new Falla('42501','The business cannot attach photos to reviews',{hint:'dir_review_own_place'});
  // Its reviews may be in another area: they are asked where the mirror leaves them.
  resena=((await c.fuera.lee(`dir_reviews?select=id&place_id=eq.${String(p.id)}&author_id=eq.${humano}&moderation_status=eq.published&limit=1`))[0]?.id as string|undefined)??null;
  if(!resena)throw new Falla('P0002','Review first',{hint:'dir_photo_review_missing'});
  if(await c.cuenta(fotos,"t.place_id=?1 and t.review_id=?2 and t.status in('pending','active')",p.id,resena)>=TOPES.resena)throw new Falla('54000','Too many review photos',{hint:'dir_photo_review_cap'});
 }
 if(await c.una(fotos,{id:mid}))throw new Falla('23505','Photo id reused',{hint:'dir_photo_duplicate'});
 if(await c.cuenta(fotos,"t.place_id=?1 and t.sha256=?2 and t.status in('pending','active')",p.id,texto(i,'sha256')))throw new Falla('23505','Same photo already on this place',{hint:'dir_photo_duplicate'});
 if(await c.cuenta(fotos,'t.uploader_id=?1 and t.created_at>?2',humano,c.hace(DIA))>=TOPES.dia)throw new Falla('54000','Too many photos today',{hint:'dir_photo_cap'});
 if(await c.cuenta(fotos,"t.place_id=?1 and t.status in('pending','active')",p.id)>=TOPES.lugar)throw new Falla('54000','Too many photos on this place',{hint:'dir_photo_place_cap'});
 const entero=(k:string)=>valor('entero',texto(i,k),true);
 const m=await c.inserta(fotos,{id:mid,place_id:p.id,kind:'photo',url:texto(i,'url'),alt_es:cap,alt_en:cap,source_id:propia?'owner':'community',sort:propia?0:10,status:propia?'active':'pending',origin:propia?'owner':'user',
  uploader_id:humano,member_id:p_member!==null&&p_member!==p_actor?p_member:null,review_id:resena,sha256:texto(i,'sha256'),width:entero('width'),height:entero('height'),path_1600:texto(i,'path1600'),path_800:texto(i,'path800'),path_320:texto(i,'path320'),caption:cap,photo_store:texto(i,'store')??'supabase',category:texto(i,'category')});
 if(propia)await c.inserta(origen,{place_id:p.id,field:'media',source_id:'owner',source_ref:`photo:${mid}`,observed_at:c.ahora,action_id:aid});
 const result={ok:true,photo:comoFoto(m)};
 await c.inserta(recibos,{actor_id:actor,action_id:aid,input:i,result});return result;
}
/** dir_place_photo_remove */
async function quita(c:Cambio,{p_actor,p_member,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid photo');
 if(p_actor===null||!objeto(p_input)||!esPedido(p_input,'actionId','mediaId'))throw mal();
 const i=p_input,actor=p_actor as string,humano=(p_member??p_actor) as string,aid=uuidDe(i,'actionId'),mid=uuidDe(i,'mediaId');if(!aid||!mid)throw mal();
 const prior=await recibo(c,recibos,actor,aid,i);if(prior)return prior;
 let m=await c.una(fotos,{id:mid});
 if(!m||m.origin==='seed'||!['pending','active','hidden'].includes(String(m.status)))throw new Falla('P0002','Photo not found');
 let puede=m.uploader_id===humano;
 if(!puede&&m.origin==='owner'){
  if(p_member!==null&&p_member!==p_actor){await autoriza(c.fuera,p_actor,p_member,m.place_id,'listing.publish');puede=true;}
  else puede=await maneja(c.fuera,m.place_id,p_actor);
 }
 if(!puede)throw new Falla('42501','Not your photo',{hint:'dir_photo_not_owner'});
 m=await c.cambia(fotos,m,{status:'removed',revision:Number(m.revision)+1,updated_at:c.ahora});
 const result={ok:true,photo:comoFoto(m)};
 await c.inserta(recibos,{actor_id:actor,action_id:aid,input:i,result});return result;
}
/** dir_place_photo_flag_create */
async function denuncia(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid flag');
 if(!objeto(p_input)||!esPedido(p_input,'flagId','mediaId','reason','message','visitorHash'))throw mal();
 const i=p_input,actor=p_actor as string|null,vh=texto(i,'visitorHash'),fid=uuidDe(i,'flagId'),mid=uuidDe(i,'mediaId'),msg=limpio(texto(i,'message')),reason=texto(i,'reason')??'';
 if(!fid||!mid||!['not_this_place','offensive','private_info','copyright','spam','other'].includes(reason)||!entre(msg??'x',1,500)||(reason==='other'&&!entre(msg??'',5,500))
  ||(actor===null)===(vh===null)||(vh!==null&&!/^[a-f0-9]{64}$/.test(vh)))throw mal();
 const quien=actor??vh!,h=await sha(enTexto({who:quien,media:mid,reason,message:msg}));
 const prior=await c.una(denuncias,{id:fid});if(prior){if(prior.input_hash!==h)throw new Falla('22023','Flag id reused');return {ok:true};}
 const m=await c.una(fotos,{id:mid});if(!m||m.status!=='active')throw new Falla('P0002','Photo not found');
 const p=await lugarPor(c.fuera,'id',m.place_id);if(!p||!await publico(c.fuera,p))throw new Falla('P0002','Photo not found');
 if(actor!==null&&m.uploader_id===actor)throw new Falla('42501','Cannot report your own photo',{hint:'dir_photo_own_flag'});
 if(await c.una(denuncias,actor!==null?{media_id:mid,reporter_id:actor}:{media_id:mid,visitor_hash:vh}))return {ok:true};
 // Who reported is one of two columns: each one has its index.
 if(await c.cuenta(denuncias,`t.${actor!==null?'reporter_id':'visitor_hash'}=?1 and t.created_at>?2`,quien,c.hace(DIA))>=TOPES.denuncias)throw new Falla('54000','Too many flags',{hint:'dir_flag_cap'});
 await c.inserta(denuncias,{id:fid,media_id:mid,reporter_id:actor,visitor_hash:vh,reason,message:msg,input_hash:h});return {ok:true};
}
/** dir_admin_photo_moderate */
async function modera(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid moderation');
 if(p_actor===null||!objeto(p_input)||!esPedido(p_input,'actionId','mediaId','decision','reason','expectedStatus'))throw mal();
 const i=p_input,actor=p_actor as string,aid=uuidDe(i,'actionId'),mid=uuidDe(i,'mediaId'),dec=texto(i,'decision')??'',why=corta(texto(i,'reason')??'')||null,exp=texto(i,'expectedStatus')??'';
 if(!aid||!mid||!['approve','reject','remove','restore','dismiss'].includes(dec)||!['pending','approved','hidden'].includes(exp)||(why===null?!['approve','dismiss'].includes(dec):!entre(why,3,1000)))throw mal();
 const prior=await recibo(c,recibos,actor,aid,i);if(prior)return prior;
 let m=await c.una(fotos,{id:mid});if(!m||m.origin==='seed')throw new Falla('P0002','Photo not found');
 if(m.uploader_id===actor||await maneja(c.fuera,m.place_id,actor))throw new Falla('42501','Staff cannot moderate their own place or photo',{hint:'dir_review_self_moderation'});
 if((m.status==='active'?'approved':m.status)!==exp)throw new Falla('PT409','Photo changed');
 const DE:Record<string,[string,string]>={approve:['pending','active'],reject:['pending','rejected'],remove:['active','hidden'],restore:['hidden','active'],dismiss:['active','active']};
 const [desde,hasta]=DE[dec]!;if(m.status!==desde)throw new Falla('PT409','Photo changed');
 const abiertas=await c.filas(denuncias,{media_id:mid,status:'open'}),before={status:m.status,openFlags:abiertas.length};
 if(dec!=='dismiss'){
  m=await c.cambia(fotos,m,{status:hasta,revision:Number(m.revision)+1,moderated_by:actor,moderated_at:c.ahora,moderation_reason:why,updated_at:c.ahora});
  if(dec==='approve')await c.inserta(origen,{place_id:m.place_id,field:'media',source_id:'community',source_ref:`photo:${mid}`,observed_at:m.created_at,action_id:aid});
 }
 if(dec==='remove'||dec==='dismiss'||dec==='restore')for(const f of abiertas)await c.cambia(denuncias,f,{status:dec==='remove'?'upheld':'dismissed',resolved_by:actor,resolved_at:c.ahora,resolution_action:aid});
 const after={...comoFoto(m),decision:dec};
 await c.inserta(bitacora,{actor_id:actor,action_id:aid,kind:'photo',target_id:mid,place_id:m.place_id,decision:dec,reason:why,before,after});
 await c.inserta(recibos,{actor_id:actor,action_id:aid,input:i,result:after});return after;
}

/** dir_claim_upload_record. The lock of the claim is the step. */
async function documento(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>new Falla('22023','Invalid upload'),ajeno=()=>new Falla('42501','Upload belongs to someone else',{hint:'dir_claim_upload_foreign'});
 // Without a size, Postgres goes on and it is the insert that misses it.
 if(p_actor===null||!objeto(p_input)||('size' in p_input&&typeof p_input.size!=='number')||!esPedido(p_input,'claimId','path','kind','mime','size','sha256'))throw mal();
 const i=p_input,actor=p_actor as string,cid=uuidDe(i,'claimId'),path=texto(i,'path')??'';
 if(!cid||!/^dir-claims\/[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,100}$/.test(path)||path.slice(0,48)!==`dir-claims/${cid}/`)throw mal();
 const u=await c.una(documentos,{path});
 if(u){
  // As in SQL, what is not said does not differ.
  if(u.uploader_id!==actor||u.claim_id!==cid||['sha256','kind'].some(k=>texto(i,k)!==null&&u[k]!==texto(i,k)))throw ajeno();
  return {path,kind:u.kind};
 }
 if(await c.una(reclamos,{id:cid})||await c.cuenta(documentos,'t.claim_id=?1 and t.uploader_id<>?2',cid,actor))throw ajeno();
 if(await c.cuenta(documentos,'t.claim_id=?1',cid)>=TOPES.documentos||await c.cuenta(documentos,'t.uploader_id=?1 and t.created_at>?2',actor,c.hace(DIA))>=TOPES.documentosDia)throw new Falla('54000','Too many uploads',{hint:'dir_claim_upload_cap'});
 const size=i.size as number|undefined;if(size!==undefined&&(!Number.isInteger(size)||Math.abs(size)>2_147_483_647))throw mal();
 try{await c.inserta(documentos,{path,claim_id:cid,uploader_id:actor,kind:texto(i,'kind'),mime:texto(i,'mime'),size:size??null,sha256:texto(i,'sha256')});}
 catch(e){if(e instanceof Falla&&e.code==='23514')throw mal();throw e;}
 return {path,kind:texto(i,'kind')};
}

const L=lugares.en,SITIO_LUGAR=`(select p.id from ${L} p where p.slug=?1 and ${PUBLICO})`;
/** dir_place_photos_public */
async function publicas(x:Lectura,{p_slug}:Fila):Promise<unknown>{
 if(typeof p_slug!=='string'||!/^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/.test(p_slug))return null;
 const [p,fs]=await x.db.batch<Fila>([x.db.prepare(`select p.id from ${L} p where p.slug=?1 and ${PUBLICO}`).bind(p_slug),x.db.prepare(`select m.* from ${F} m where m.place_id=${SITIO_LUGAR} and m.status='active' and m.origin<>'seed' order by m.sort,m.created_at desc,m.id`).bind(p_slug)]);
 return p!.results.length?fs!.results.map(comoFoto):null;
}
/** dir_place_photo_object */
async function objetoDe(x:Lectura,{p_id,p_staff}:Fila):Promise<unknown>{
 const filtro=p_staff===true?"m.status<>'removed'":`m.status='active' and ${PUBLICO}`;
 const m=(await x.db.prepare(`select m.path_1600,m.path_800,m.path_320,m.status,m.photo_store,m.attribution from ${F} m join ${L} p on p.id=m.place_id where m.id=?1 and m.origin<>'seed' and ${filtro}`).bind(p_id).all<Fila>()).results[0];
 return m?{path1600:m.path_1600,path800:m.path_800,path320:m.path_320,status:m.status,store:m.photo_store,attribution:m.attribution==null?null:JSON.parse(String(m.attribution))}:null;
}
/** dir_admin_photo_queue */
async function cola(x:Lectura,{p_filter,p_limit}:Fila):Promise<unknown>{
 const most=Math.min(Math.max(Number(p_limit??50),1),200),filtro=p_filter??'pending',ultima=`(select max(f.created_at) from ${D} f where f.media_id=m.id and f.status='open')`;
 // The reported ones go by the moment of their report, from the index of the open reports; the others by the day they were added, which has its own.
 const reportadas=`select m.id,${ultima} k from ${F} m where m.id in(select f.media_id from ${D} f where f.status='open') and m.origin<>'seed'`;
 const otras=(w:string)=>`select * from(select m.id,m.created_at k from ${F} m where ${w} order by m.created_at desc limit ?1)`;
 const sin=`not exists(select 1 from ${D} f where f.media_id=m.id and f.status='open')`;
 const ids=filtro==='flagged'?reportadas:filtro==='pending'?`select * from(select m.id,coalesce(${ultima},m.created_at) k from ${F} m where m.status='pending' and m.origin<>'seed' order by k desc limit ?1)`:`${reportadas} and m.status<>'removed' union all ${otras(`m.origin<>'seed' and m.status<>'removed' and ${sin}`)}`;
 // A reported one that was removed is still in the reports, not among all.
 const {results}=await x.db.prepare(`select i.k,m.*,p.slug,p.name place from(select * from(${ids}) order by k desc limit ?1) i cross join ${F} m on m.id=i.id join ${L} p on p.id=m.place_id order by i.k desc`).bind(most).all<Fila>();if(!results.length)return [];
 const abiertas=await x.abre(denuncias,(await x.db.prepare(`select f.* from json_each(?1) j cross join ${D} f where f.media_id=j.value and f.status='open' order by f.created_at desc`).bind(JSON.stringify(results.map(m=>m.id))).all<Fila>()).results);
 const resenas=results.map(m=>m.review_id).filter(v=>typeof v==='string'),comentarios=new Map(resenas.length?(await x.fuera.lee(`dir_reviews?select=id,comment&id=in.(${[...new Set(resenas)].join(',')})`)).map(r=>[r.id,r.comment]):[]);
 return results.map(r=>{const m:Fila={...r,attribution:r.attribution==null?null:JSON.parse(String(r.attribution))},mias=abiertas.filter(f=>f.media_id===m.id),a=(m.attribution??{}) as Fila,de=(k:string,si='')=>a[k]==null?si:String(a[k]);
  return {...comoFoto(m),slug:m.slug,placeName:m.place,uploaderId:m.uploader_id,reviewComment:comentarios.get(m.review_id)??null,openFlags:mias.length,flags:mias.map(f=>({reason:f.reason,message:f.message,at:f.created_at})),
   ...m.origin==='openverse'||m.origin==='commons'?{attribution:m.attribution,caption:m.origin==='openverse'?`${de('note')} Fuente: ${de('provider','Openverse')} ${de('sourceUrl')} · ${de('author','sin autor')} · ${de('license')}`:null}:{}};});
}

const solo=['service_role'] as const,escritura=(args:string,f:(c:Cambio,a:Fila)=>Promise<unknown>)=>({args:argumentos(args),pueden:solo,escribe:f});
export const negocios:Area={
 nombre:'negocios',tablas:[lugares,horas,historial,encargados,reclamos,sucesos,fotos,denuncias,documentos,origen,recibos,bitacora,chequeos,permisosSalud,reportesDeLugar,lotes,filasDeLote,lotesExtra,filasExtra],
 funciones:{
  dir_report_create:escritura('p_actor:uuid? p_slug:texto p_input:json',reporta),
  dir_report_resolve:{args:argumentos('p_actor:uuid p_input:json'),pueden:solo,escribe:resuelve},
  dir_admin_report_resolve:{args:argumentos('p_actor:uuid p_input:json'),pueden:solo,copias:['dir_verticals'],escribe:decideReporte},
  dir_claim_upload_record:escritura('p_actor:uuid p_input:json',documento),
  dir_claim_open:escritura('p_actor:uuid p_input:json',abreReclamo),
  dir_claim_open_reviewed:escritura('p_actor:uuid p_input:json',abreRevisado),
  dir_claim_send_code:escritura('p_actor:uuid p_input:json',mandaCodigo),
  dir_claim_verify_code:escritura('p_actor:uuid p_input:json',revisaCodigo),
  dir_claim_withdraw:escritura('p_actor:uuid p_input:json',retira),
  dir_claim_review:escritura('p_actor:uuid p_input:json',revisa),
  dir_admin_claim_decide:escritura('p_actor:uuid p_input:json',decideEquipo),
  dir_claim_expire_due:escritura('p_actor:uuid p_input:json',vence),
  dir_claim_read:{args:argumentos('p_actor:uuid p_claim:uuid'),pueden:solo,lee:ver},
  dir_claim_options:{args:argumentos('p_slug:texto'),pueden:solo,lee:opciones},
  dir_claim_queue:{args:argumentos('p_limit:entero?'),pueden:solo,lee:cola_reclamos},
  dir_account_draft_places:{args:argumentos('p_user:uuid'),pueden:solo,lee:(x,a)=>lugaresDeBorrador(x.fuera,String(a.p_user))},
  dir_claim_place_set:escritura('p_place:uuid p_actor:uuid p_action:uuid p_claim_status:texto p_level:texto p_claim:uuid',reclamoEnLugar),
  dir_place_photo_add:escritura('p_actor:uuid p_member:uuid p_input:json',sube),
  dir_place_photo_remove:escritura('p_actor:uuid p_member:uuid p_input:json',quita),
  dir_place_photo_flag_create:escritura('p_actor:uuid p_input:json',denuncia),
  dir_admin_photo_moderate:escritura('p_actor:uuid p_input:json',modera),
  dir_place_photos_public:{args:argumentos('p_slug:texto'),pueden:solo,copias:['dir_places'],lee:publicas},
  dir_place_mutate:{args:argumentos('p_actor:uuid p_input:json'),pueden:solo,copias:['dir_verticals'],escribe:cambiaLugar},
  dir_place_owner_create:{args:argumentos('p_actor:uuid p_input:json'),pueden:solo,copias:['dir_verticals'],escribe:creaPropio},
  dir_place_self_signup:{args:argumentos('p_actor:uuid p_input:json'),pueden:solo,copias:['dir_verticals'],escribe:pideAlta},
  dir_admin_place_create:{args:argumentos('p_actor:uuid p_input:json'),pueden:solo,copias:['dir_verticals'],escribe:creaEquipo},
  dir_import_reclassify:{args:argumentos('p_actor:uuid p_input:json'),pueden:solo,copias:['dir_verticals'],escribe:reclasifica},
  dir_import_stage:{args:argumentos('p_actor:uuid p_input:json'),pueden:solo,copias:['dir_verticals'],escribe:prepara},
  dir_import_commit:{args:argumentos('p_actor:uuid p_input:json'),pueden:solo,copias:['dir_verticals'],escribe:carga},
  dir_import_extras_stage:escritura('p_actor:uuid p_input:json',preparaExtras),
  dir_import_extras_commit:{args:argumentos('p_actor:uuid p_input:json'),pueden:solo,copias:['dir_verticals'],escribe:cargaExtras},
  dir_owner_place_update:escritura('p_actor:uuid p_member:uuid p_input:json',cambiaPropio),
  dir_owner_place_attributes_write:escritura('p_actor:uuid p_member:uuid p_input:json',cambiaAtributos),
  dir_owner_phone_send_code:{args:argumentos('p_actor:uuid p_input:json'),pueden:solo,escribe:mandaAlTelefono},
  dir_owner_phone_verify:{args:argumentos('p_actor:uuid p_input:json'),pueden:solo,copias:['dir_verticals'],escribe:compruebaTelefono},
  dir_admin_pharmacy_verify:{args:argumentos('p_actor:uuid p_input:json'),pueden:solo,copias:['dir_verticals'],escribe:permisoDeFarmacia},
  dir_place_manager_mutate:{args:argumentos('p_actor:uuid p_input:json'),pueden:solo,escribe:administrador},
  dir_place_photo_object:{args:argumentos('p_id:uuid p_staff:si?'),pueden:solo,copias:['dir_places'],lee:objetoDe},
  dir_admin_photo_queue:{args:argumentos('p_filter:texto? p_limit:entero?'),pueden:solo,copias:['dir_places'],lee:cola},
 },
 // dir_account_erase_photos, the photos' part of dir_account_erase_flags and, of dir_claims_end_with_account, the claims, the documents and what the account managed. Its files are taken away by the site, which reads their paths from what the mirror leaves in Supabase.
 // dir_account_erase_drafts
 olvidaAlFinal:borraBorradores,
 olvida:async(c,persona)=>{
  const suyas=await c.filas(fotos,{uploader_id:persona}),mias=suyas.filter(m=>m.origin==='user');
  const reportes=await c.filas(denuncias,{reporter_id:persona}),papeles=await c.filas(documentos,{uploader_id:persona}),codigos=await c.filas(chequeos,{user_id:persona});
  const avisados=await c.filas(reportesDeLugar,{reporter_id:persona});
  // Its captions in the log of the team, and in the receipt of who decided.
  const decididas=mias.length?await c.filas(bitacora,{sql:`t.kind='photo' and t.target_id in(select value from json_each(?1))`,valores:[JSON.stringify(mias.map(m=>m.id))]}):[];
  // Everything is read before anything is written. Who decided is never who uploaded, so these are not the receipts of this account.
  const delEquipo:Fila[]=[];
  for(const g of decididas){const r=await c.una(recibos,{actor_id:g.actor_id,action_id:g.action_id});if(r&&objeto(r.result)&&'caption' in r.result)delEquipo.push(r);}
  // Its claims, the open ones to be withdrawn (dir_claims_end_with_account), and the places those and what it managed are of.
  const reclamadas=await c.filas(reclamos,{claimant_id:persona},{orden:'t.place_id'}),abiertas=reclamadas.filter(r=>['open','code_sent'].includes(String(r.status)));
  const manejaba=await c.filas(encargados,{user_id:persona,status:'active'},{orden:'t.place_id'}),sitios=new Map<unknown,Cierre>();
  for(const x of [...abiertas,...manejaba])if(!sitios.has(x.place_id))sitios.set(x.place_id,await leeCierre(c,x.place_id));
  await olvidaRecibos(c,recibos,persona);
  await sueltaReportes(c,avisados);
  const cerradas=new Map<unknown,Fila>();
  for(const r of abiertas){const k=sitios.get(r.place_id)!,hecho=await cierra(c,r,k,{estado:'withdrawn',actor:persona,accion:crypto.randomUUID()});cerradas.set(r.id,hecho.r);sitios.set(r.place_id,{...k,p:hecho.p});}
  for(const r of reclamadas){const v=cerradas.get(r.id)??r;if([v.contact_email,v.note,v.otp_hash].some(x=>x!==null)||Object.keys(v.evidence as Fila).length)await c.cambia(reclamos,v,{contact_email:null,note:null,evidence:{},otp_hash:null,otp_expires_at:null});}
  for(const m of manejaba){
   await c.cambia(encargados,m,{status:'revoked',revoked_by:persona,revoked_at:c.ahora,revoke_reason:'left'});
   // While a dispute is open the team decides it first.
   const k=sitios.get(m.place_id)!;if(k.p.claim_status==='claimed'&&!k.activos.some(x=>x.user_id!==persona))await dejaSinEncargado(c,k,persona,crypto.randomUUID());
  }
  for(const r of delEquipo){const {caption:_,...result}=r.result as Fila;void _;await c.cambia(recibos,r,{result});}
  for(const g of decididas){const after=g.after as Fila;if(!('caption' in after))continue;const {caption:_,...queda}=after;void _;await c.cambia(bitacora,g,{after:queda});}
  for(const m of mias)if(m.status!=='removed'||[m.caption,m.alt_es,m.alt_en].some(v=>v!==null))await c.cambia(fotos,m,{status:'removed',caption:null,alt_es:null,alt_en:null,revision:Number(m.revision)+1,updated_at:c.ahora});
  for(const d of papeles)await c.borra(documentos,d);
  for(const k of codigos)await c.borra(chequeos,k);
  for(const f of reportes)await c.cambia(denuncias,f,{reporter_id:null,visitor_hash:await sha(crypto.randomUUID()),input_hash:'0'.repeat(64),message:f.status==='open'?f.message:null});
 },
};
