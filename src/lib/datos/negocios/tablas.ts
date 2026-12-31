import {dirNormalize} from '../../directory/d1/encode';
import {bitacoraDe,enTexto,entre,letras,nunca,pone,recibosDe} from '../directorio';
import {Falla} from '../errores';
import {sumaAlLlegar} from '../promedio';
import {columnas,type Fila,type Tabla} from '../tipos';

// The main data of the businesses (migrations 270, 272 and later of Supabase): the place, its hours, its history, who manages it, its photos, their reports and the documents of the claims. What is left of the area is
// listed in docs/infra/puerta-de-datos.md.
// RLS without a policy: only the site. `review_id` and `source_id` have their keys only in Supabase: reviews are of another area and the sources are not copied.
const permisos={service_role:{select:true,insert:true,update:true}} as const,unoDe=(a:readonly string[],v:unknown)=>a.includes(String(v));
const enlace=(s:string)=>/(https?:\/\/|www\.)/i.test(s),HEX=/^[a-f0-9]{64}$/;
const objeto=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
/** A check of Postgres passes with a null: only what is surely false fails it. */
const entreLados=(v:unknown)=>v===null||(Number(v)>=200&&Number(v)<=1600);
const ruta=(v:unknown,lado:number)=>v===null||new RegExp(`^dir-places/[0-9a-f-]{36}/${lado}\\.(webp|jpg)$`).test(String(v));
/** dir_place_media_upload_shape */
export function formaDeSubida(f:Fila):boolean{
 const a=(objeto(f.attribution)?f.attribution:{}) as Fila,de=(k:string)=>a[k]==null?'':String(a[k]),o=String(f.origin),ajena=o==='commons'||o==='openverse'||o==='collected';
 if(!unoDe(['seed','owner','user','commons','openverse','collected'],o))return false;
 if(o!=='seed'&&!((f.sha256===null||HEX.test(String(f.sha256)))&&entreLados(f.width)&&entreLados(f.height)&&ruta(f.path_1600,1600)&&ruta(f.path_800,800)&&ruta(f.path_320,320)&&(ajena||f.uploader_id!==null)))return false;
 if(ajena&&(f.uploader_id!==null||(o==='openverse'?false:!unoDe(['active','hidden','removed'],f.status))))return false;
 if(o==='commons'&&!(de('source')==='wikimedia-commons'&&de('license').length>0&&/^https:\/\/commons\.wikimedia\.org\//.test(de('sourceUrl'))))return false;
 if(o==='openverse'&&!(de('source')==='openverse'&&de('license').length>0&&/^https:\/\//.test(de('sourceUrl'))))return false;
 if(o==='collected'&&!(unoDe(['google-maps','facebook','instagram','website'],de('source'))&&/^https:\/\//.test(de('sourceUrl'))))return false;
 return !(o==='owner'&&f.review_id!==null)&&(f.caption===null||(entre(f.caption,1,200)&&!enlace(String(f.caption))))&&(f.moderation_reason===null||entre(f.moderation_reason,3,1000))&&Number(f.revision)>0&&(f.status!=='pending'||o==='user'||o==='openverse');
}
export const fotos:Tabla={permisos,
 nombre:'dir_place_media',en:'datos_dir_place_media',clave:['id'],
 columnas:columnas('id:uuid place_id:uuid kind:texto url:texto alt_es:texto? alt_en:texto? source_id:texto sort:corto status:texto created_at:hora origin:texto uploader_id:uuid? member_id:uuid? review_id:uuid? sha256:texto? width:entero? height:entero? path_1600:texto? path_800:texto? path_320:texto? caption:texto? revision:entero moderated_by:uuid? moderated_at:hora? moderation_reason:texto? updated_at:hora photo_store:texto attribution:json? category:texto?'),
 pone:{sort:()=>0,status:()=>'active',origin:()=>'seed',revision:()=>1,photo_store:()=>'supabase',...pone('created_at','updated_at')},
 unicas:{dir_place_media_dedupe:['place_id','sha256']},
 // In the order of their names, as Postgres checks them.
 revisa:f=>{const t='dir_place_media_';return f.alt_en!==null&&!entre(f.alt_en,0,200)?`${t}alt_en_check`:f.alt_es!==null&&!entre(f.alt_es,0,200)?`${t}alt_es_check`
  :f.attribution!==null&&!objeto(f.attribution)?`${t}attribution_shape`:f.category!==null&&!unoDe(['menu','food','interior','exterior','other'],f.category)?`${t}category`
  :!unoDe(['photo','logo'],f.kind)?`${t}kind_check`:!unoDe(['supabase','r2'],f.photo_store)?`${t}photo_store`:!unoDe(['active','hidden','pending','rejected','removed'],f.status)?`${t}status_v2`
  :!formaDeSubida(f)?`${t}upload_shape`:!(/^https:\/\/[^\s"<>]{8,}$/.test(String(f.url))&&entre(f.url,0,1000))?`${t}url_check`:null;},
 relaciones:[{tabla:'dir_places',aqui:'place_id',alla:'id',uno:true,llave:'dir_place_media_place_id_fkey'},{tabla:'dir_place_media_flags',aqui:'id',alla:'media_id',uno:false,llave:'dir_place_media_flags_media_id_fkey'}],
};
export const denuncias:Tabla={permisos,
 nombre:'dir_place_media_flags',en:'datos_dir_place_media_flags',clave:['id'],
 columnas:columnas('id:uuid media_id:uuid reporter_id:uuid? visitor_hash:texto? reason:texto message:texto? input_hash:texto status:texto resolved_by:uuid? resolved_at:hora? resolution_action:uuid? created_at:hora'),
 selladas:['message'],
 unicas:{dir_place_media_flags_person:['media_id','reporter_id'],dir_place_media_flags_device:['media_id','visitor_hash']},
 pone:{status:()=>'open',...pone('created_at')},
 revisa:f=>{const t='dir_place_media_flags_';return (f.reporter_id===null)===(f.visitor_hash===null)?`${t}check`:(f.status==='open')!==(f.resolved_at===null)?`${t}check1`:(f.resolved_by===null)!==(f.resolved_at===null)?`${t}check2`
  :!HEX.test(String(f.input_hash))?`${t}input_hash_check`:f.message!==null&&!entre(f.message,1,500)?`${t}message_check`:!unoDe(['not_this_place','offensive','private_info','copyright','spam','other'],f.reason)?`${t}reason_check`
  :!unoDe(['open','upheld','dismissed'],f.status)?`${t}status_check`:f.visitor_hash!==null&&!HEX.test(String(f.visitor_hash))?`${t}visitor_hash_check`:null;},
 // zz_text_ends (dir_report_text_ends): the words of a report whose person left go away when it is closed.
 antes:(v,n)=>v&&n&&v.status==='open'&&n.status!=='open'&&v.input_hash==='0'.repeat(64)?{...n,message:null}:n,
 relaciones:[{tabla:'dir_place_media',aqui:'media_id',alla:'id',uno:true,llave:'dir_place_media_flags_media_id_fkey'}],
};
const juntas=(f:Fila,...k:string[])=>k.map(x=>String(f[x]??'')).join(' ');
const largo=(v:unknown,a:number,b:number)=>v===null||entre(v,a,b);
const cumple=(v:unknown,r:RegExp)=>v===null||r.test(String(v));
export const lugares:Tabla={permisos,
 nombre:'dir_places',en:'datos_dir_places',clave:['id'],unicas:{dir_places_slug_key:['slug']},llega:sumaAlLlegar,
 // The phone and the e-mail of a draft or of a hidden place are not public: all of them are kept encrypted.
 selladas:['phone','email'],
 columnas:columnas('id:uuid slug:texto vertical_id:texto name:texto name_normalized:texto? country_code:texto currency:texto admin_area_1:texto? admin_area_2:texto? admin_area_3:texto? locality:texto? address_line:texto? lat:numero(9,6)? lng:numero(9,6)? location_precision:texto phone:texto? website:texto? email:texto? attributes:json status:texto verification_level:texto rating_avg:numero(3,2)? rating_count:entero revision:entero created_at:hora updated_at:hora claim_status:texto search_haystack:texto?'),
 // `search_tsv` is only of the search, which Supabase answers over the mirror.
 generadas:{name_normalized:f=>dirNormalize(f.name as string),search_haystack:f=>{const a=(objeto(f.attributes)?f.attributes:{}) as Fila,de=(k:string)=>a[k]==null?'':typeof a[k]==='object'?enTexto(a[k]):String(a[k]);
  return dirNormalize(`${juntas(f,'name','locality','admin_area_2','address_line')} ${de('brand')} ${de('chain')} ${de('cuisines')}`);}},
 pone:{country_code:()=>'CR',currency:()=>'CRC',location_precision:()=>'unknown',attributes:()=>({}),status:()=>'draft',verification_level:()=>'unverified',rating_count:()=>0,revision:()=>1,claim_status:()=>'unclaimed',...pone('created_at','updated_at')},
 // In the order of the names of the constraints, as Postgres checks them.
 revisa:f=>{const t='dir_places_';return !largo(f.address_line,1,300)?`${t}address_line_check`:!largo(f.admin_area_1,1,80)?`${t}admin_area_1_check`:!largo(f.admin_area_2,1,80)?`${t}admin_area_2_check`:!largo(f.admin_area_3,1,80)?`${t}admin_area_3_check`
  :!objeto(f.attributes)||new TextEncoder().encode(enTexto(f.attributes)).length>16_384?`${t}attributes_check`:(f.lat===null)!==(f.lng===null)?`${t}check`:f.lat===null&&f.location_precision!=='unknown'?`${t}check1`:(f.rating_avg===null)!==(f.rating_count===0)?`${t}check2`
  :!unoDe(['unclaimed','claim_pending','claimed','disputed'],f.claim_status)?`${t}claim_status_check`:!cumple(f.country_code,/^[A-Z]{2}$/)?`${t}country_code_check`:!cumple(f.currency,/^[A-Z]{3}$/)?`${t}currency_check`
  :!(cumple(f.email,/^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/)&&largo(f.email,0,254))?`${t}email_check`:f.lat!==null&&Math.abs(Number(f.lat))>90?`${t}lat_check`:f.lng!==null&&Math.abs(Number(f.lng))>180?`${t}lng_check`
  :!largo(f.locality,1,80)?`${t}locality_check`:!unoDe(['exact','street','locality','area','unknown'],f.location_precision)?`${t}location_precision_check`:!entre(String(f.name).replace(/^ +| +$/g,''),2,160)?`${t}name_check`
  :!cumple(f.phone,/^\+?[0-9][0-9 ()-]{6,22}$/)?`${t}phone_check`:f.rating_avg!==null&&(Number(f.rating_avg)<0||Number(f.rating_avg)>5)?`${t}rating_avg_check`:Number(f.rating_count)<0?`${t}rating_count_check`:Number(f.revision)<=0?`${t}revision_check`
  :!cumple(f.slug,/^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/)?`${t}slug_check`:!unoDe(['draft','published','hidden','closed_permanently','removed'],f.status)?`${t}status_check`:!unoDe(['unverified','imported','claimed','verified','license_verified'],f.verification_level)?`${t}verification_level_check`
  :!(cumple(f.website,/^https?:\/\/[^\s"<>]{3,}$/)&&largo(f.website,0,500))?`${t}website_check`:null;},
 relaciones:[{tabla:'dir_verticals',aqui:'vertical_id',alla:'id',uno:true,llave:'dir_places_vertical_id_fkey'},{tabla:'dir_place_hours',aqui:'id',alla:'place_id',uno:false,llave:'dir_place_hours_place_id_fkey'},
  {tabla:'dir_place_managers',aqui:'id',alla:'place_id',uno:false,llave:'dir_place_managers_place_id_fkey'},{tabla:'dir_place_media',aqui:'id',alla:'place_id',uno:false,llave:'dir_place_media_place_id_fkey'}],
};
const delLugar=(llave:string)=>[{tabla:'dir_places',aqui:'place_id',alla:'id',uno:true,llave}] as const;
/** The hours are replaced as a set: deleted and written again. */
export const horas:Tabla={permisos:{service_role:{select:true,insert:true,delete:true}},
 nombre:'dir_place_hours',en:'datos_dir_place_hours',clave:['place_id','weekday','seq'],
 columnas:columnas('place_id:uuid weekday:corto seq:corto opens:reloj closes:reloj'),
 revisa:f=>f.opens===f.closes?'dir_place_hours_check':Number(f.seq)<0||Number(f.seq)>3?'dir_place_hours_seq_check':Number(f.weekday)<0||Number(f.weekday)>6?'dir_place_hours_weekday_check':null,
 relaciones:delLugar('dir_place_hours_place_id_fkey'),
};
export const historial:Tabla={permisos:{service_role:{select:true,insert:true}},
 nombre:'dir_place_history',en:'datos_dir_place_history',clave:['id'],auto:'id',
 // They carry the phone and the e-mail of the place.
 selladas:['before','after'],
 columnas:columnas('id:grande place_id:uuid action_id:uuid actor_id:uuid action:texto revision:entero before:json? after:json at:hora'),pone:pone('at'),
 revisa:f=>!unoDe(['create','update','status','hours','verify','report'],f.action)?'dir_place_history_action_check':null,
 // The only change it takes (dir_erasure_guard): the erasing of an account takes the place out of it (borrador.ts).
 antes:(v,n,c)=>{if(!v||(n&&c.marcas.has('olvida')&&Object.keys(n).every(k=>k==='before'||k==='after'||n[k]===v[k])))return n;throw nunca();},
 relaciones:delLugar('dir_place_history_place_id_fkey'),
};
/** Who manages a place. `claim_id` has its key only in Supabase. */
export const encargados:Tabla={permisos,
 nombre:'dir_place_managers',en:'datos_dir_place_managers',clave:['id'],
 columnas:columnas('id:uuid place_id:uuid user_id:uuid role:texto status:texto claim_id:uuid? granted_by:uuid granted_at:hora revoked_by:uuid? revoked_at:hora? revoke_reason:texto?'),
 unicas:{dir_place_managers_one_owner:['place_id'],dir_place_managers_active:['place_id','user_id']},
 pone:{status:()=>'active',...pone('granted_at')},
 revisa:f=>{const t='dir_place_managers_';return (f.status==='active')!==(f.revoked_at===null)?`${t}check`:(f.status==='active')!==(f.revoke_reason===null)?`${t}check1`:f.role==='owner'&&f.claim_id===null?`${t}check2`
  :f.revoke_reason!==null&&!unoDe(['dispute','owner_removed','left','staff'],f.revoke_reason)?`${t}revoke_reason_check`:!unoDe(['owner','manager'],f.role)?`${t}role_check`:!unoDe(['active','revoked'],f.status)?`${t}status_check`:null;},
 // dir_place_managers_guard
 antes:(v,n)=>{
  if(!v)return n;if(!n)throw new Falla('23514','Managers are revoked, never deleted');
  if(['id','place_id','user_id','role','claim_id','granted_by','granted_at'].some(k=>n[k]!==v[k])||v.status==='revoked')throw new Falla('23514','Manager rows only move from active to revoked');
  return n;
 },
 relaciones:delLugar('dir_place_managers_place_id_fkey'),
};

/** Where each datum of a place came from: only this area writes it. */
const CAMPOS=['name','vertical','address','admin_areas','location','phone','website','email','attributes','hours','media','status','verification'];
export const origen:Tabla={permisos:{service_role:{select:true,insert:true}},
 nombre:'dir_field_provenance_negocios',alla:'dir_field_provenance',en:'datos_dir_field_provenance_negocios',pk:'dir_field_provenance_pkey',clave:['id'],auto:'id',desde:4_000_000_000_000,parte:'field=in.(name,vertical,address,admin_areas,location,phone,website,email,attributes,hours,media,status,verification)',
 columnas:columnas('id:grande place_id:uuid field:texto source_id:texto source_ref:texto? observed_at:hora? action_id:uuid recorded_at:hora'),pone:pone('recorded_at'),
 revisa:f=>!unoDe(CAMPOS,f.field)?'dir_field_provenance_field_check':f.source_ref!==null&&!entre(f.source_ref,1,120)?'dir_field_provenance_source_ref_check':null,
 antes:(v,n)=>{if(!v)return n;throw nunca();},
};
/** The receipts of this area: of its photos, of who manages and of the claims. A brand claim also carries `claimId`: it is told apart by what only a claim of a place has, and that is left after its person is taken out of it. The one of a code keeps where it was sent,
 * so what was asked and what was answered go to the encrypted base. */
export const recibos:Tabla={...recibosDe('negocios','and=(or(input->>mediaId.not.is.null,and(input->>userId.not.is.null,input->>placeId.not.is.null),and(input->>claimId.not.is.null,input->>brandSlug.is.null,or(input->>method.not.is.null,result->>sendsLeft.not.is.null,result->>verified.not.is.null,result->>verificationLevel.not.is.null,result->>placeStatus.not.is.null)),and(input->>placeId.not.is.null,input->>revision.not.is.null,result->>verificationLevel.not.is.null),result->>expired.not.is.null,and(input->>reportId.not.is.null,result->>reportId.not.is.null),and(input->>sourceId.not.is.null,input->>from.not.is.null,result->>moved.not.is.null)))'),selladas:['input','result']};
/** The log never changes, except to take out the words of who deletes their account. */
// Its snapshots of a place carry its phone and e-mail.
export const bitacora:Tabla={...bitacoraDe('negocios','kind=in.(photo,claim,place,permit,report)',4_000_000_000_000),selladas:['before','after'],antes:(v,n,c)=>{if(!v||(n&&c.marcas.has('olvida')))return n;throw nunca();}};

/** dir_reports, the ones of a place (270): what somebody told the team, and how to answer them. The ones of a listing (310) stay in Supabase. */
export const reportes:Tabla={permisos,
 nombre:'dir_reports_negocios',alla:'dir_reports',en:'datos_dir_reports_negocios',pk:'dir_reports_pkey',clave:['id'],parte:'listing_id=is.null',
 columnas:columnas('id:uuid place_id:uuid kind:texto message:texto contact_email:texto? reporter_id:uuid? input_hash:texto status:texto resolution_note:texto? resolved_by:uuid? resolved_at:hora? created_at:hora'),
 selladas:['message','contact_email','resolution_note'],
 pone:{status:()=>'open',...pone('created_at')},
 revisa:f=>{const t='dir_reports_';return (f.status==='open')!==(f.resolved_at===null)?`${t}check`:!(cumple(f.contact_email,/^[^@\s]+@[^@\s]+\.[^@\s]+$/)&&largo(f.contact_email,0,254))?`${t}contact_email_check`:!HEX.test(String(f.input_hash))?`${t}input_hash_check`
  :!unoDe(['wrong_info','closed','duplicate','removal_request','abuse','other'],f.kind)?`${t}kind_check`:!entre(f.message,5,2000)?`${t}message_check`:!largo(f.resolution_note,0,1000)?`${t}resolution_note_check`:!unoDe(['open','accepted','rejected'],f.status)?`${t}status_check`:null;},
 // zz_text_ends (dir_report_text_ends)
 antes:(v,n)=>v&&n&&v.status==='open'&&n.status!=='open'&&v.reporter_id===null&&v.input_hash==='0'.repeat(64)?{...n,message:'[Contenido eliminado por solicitud del usuario]'}:n,
 relaciones:delLugar('dir_reports_place_id_fkey'),
};

const RUTA_DOC=/^dir-claims\/[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,100}$/;
/** dir_claim_uploads (277): who uploaded which document for a claim. The file is in the private storage; never changed, and only the erasing of an account takes a row. */
export const documentos:Tabla={
 nombre:'dir_claim_uploads',en:'datos_dir_claim_uploads',clave:['path'],permisos:{service_role:{select:true,insert:true}},
 columnas:columnas('path:texto claim_id:uuid uploader_id:uuid kind:texto mime:texto size:entero sha256:texto created_at:hora'),pone:pone('created_at'),
 // The checks, in the order of their names, as Postgres looks at them.
 revisa:f=>String(f.path).slice(0,48)!==`dir-claims/${String(f.claim_id)}/`?'dir_claim_uploads_check'
  :!unoDe(['municipal_license','legal_personhood','health_permit','utility_bill','other'],f.kind)?'dir_claim_uploads_kind_check'
  :!unoDe(['image/jpeg','image/png','image/webp','image/gif','application/pdf'],f.mime)?'dir_claim_uploads_mime_check'
  :!RUTA_DOC.test(String(f.path))?'dir_claim_uploads_path_check'
  :!HEX.test(String(f.sha256))?'dir_claim_uploads_sha256_check'
  :Number(f.size)<1||Number(f.size)>4_194_304?'dir_claim_uploads_size_check':null,
 // A delete goes on only if this gives a row.
 antes:(v,n,c)=>{if(!v)return n;if(!n&&c.marcas.has('olvida'))return v;throw nunca();},
};

const CODIGO=['phone_listed','email_listed','email_domain'],ABIERTO=['open','code_sent'];
const PERSONAL=['contact_email','note','evidence','otp_hash','otp_expires_at','updated_at'];
/** The claims of a place (272, 680 and 817). */
export const reclamos:Tabla={permisos,
 nombre:'dir_place_claims',en:'datos_dir_place_claims',clave:['id'],unicas:{dir_place_claims_one_open:['place_id']},
 columnas:columnas('id:uuid place_id:uuid claimant_id:uuid method:texto status:texto is_dispute:si self_signup:si contact_email:texto? evidence:json note:texto? otp_hash:texto? otp_expires_at:hora? otp_sends:corto otp_attempts:corto otp_last_sent_at:hora? decision_reason:texto? reviewed_by:uuid? reviewed_at:hora? expires_at:hora created_at:hora updated_at:hora resolved_at:hora?'),
 selladas:['contact_email','evidence','note','otp_hash'],
 pone:{status:()=>'open',is_dispute:()=>false,self_signup:()=>false,evidence:()=>({}),otp_sends:()=>0,otp_attempts:()=>0,...pone('created_at','updated_at')},
 // In the order of the names of the constraints, as Postgres checks them.
 revisa:f=>{const t='dir_place_claims_',abierto=unoDe(ABIERTO,f.status),codigo=unoDe(CODIGO,f.method),revisado=unoDe(['document_review','hacienda_juridica'],f.method);
  return abierto!==(f.resolved_at===null)?`${t}check`:(f.otp_hash===null)!==(f.otp_expires_at===null)?`${t}check1`:f.is_dispute&&!revisado?`${t}check2`:f.self_signup&&!revisado?`${t}check3`
  :f.reviewed_by!==null&&f.reviewed_by===f.claimant_id?`${t}check4`:(f.reviewed_by===null)!==(f.reviewed_at===null)?`${t}check5`:!codigo&&(f.otp_sends!==0||f.otp_hash!==null)?`${t}code_only_check`
  :f.status==='code_sent'&&!codigo?`${t}code_status_check`:!(cumple(f.contact_email,/^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/)&&largo(f.contact_email,0,254))?`${t}contact_email_check`:!largo(f.decision_reason,1,1000)?`${t}decision_reason_check`
  :!(f.method==='email_domain'?f.contact_email!==null||!abierto:f.contact_email===null)?`${t}email_check`:!objeto(f.evidence)||new TextEncoder().encode(enTexto(f.evidence)).length>8192?`${t}evidence_check`
  :!codigo&&f.method!=='owner_created'&&!revisado?`${t}method_check`:!largo(f.note,1,1000)?`${t}note_check`:Number(f.otp_attempts)<0||Number(f.otp_attempts)>5?`${t}otp_attempts_check`:!cumple(f.otp_hash,HEX)?`${t}otp_hash_check`
  :Number(f.otp_sends)<0||Number(f.otp_sends)>3?`${t}otp_sends_check`:f.status==='approved'&&!codigo&&f.method!=='owner_created'&&f.reviewed_by===null?`${t}reviewer_check`:!unoDe([...ABIERTO,'approved','rejected','expired','withdrawn'],f.status)?`${t}status_check`:null;},
 // dir_place_claims_guard: a closed claim is final, except for taking out what is of the person whose account is deleted.
 antes:(v,n,c)=>{
  if(!v)return n;if(!n)throw new Falla('23514','Claims are never deleted');
  const cambia=(k:string)=>JSON.stringify(n[k])!==JSON.stringify(v[k]),ya={...n,updated_at:c.ahora};
  if(c.marcas.has('olvida')&&!unoDe(ABIERTO,v.status)&&enTexto(n.evidence)==='{}'&&[n.contact_email,n.note,n.otp_hash,n.otp_expires_at].every(x=>x===null)&&!Object.keys(n).some(k=>!PERSONAL.includes(k)&&cambia(k)))return ya;
  if(['id','place_id','claimant_id','method','is_dispute','self_signup','created_at','contact_email','evidence'].some(cambia))throw new Falla('23514','Claim identity is immutable');
  if(!unoDe(ABIERTO,v.status))throw new Falla('23514','A closed claim is final');
  if(Number(n.otp_attempts)<Number(v.otp_attempts)||Number(n.otp_sends)<Number(v.otp_sends))throw new Falla('23514','Claim counters never decrease');
  return ya;
 },
 relaciones:delLugar('dir_place_claims_place_id_fkey'),
};
export const sucesos:Tabla={permisos:{service_role:{select:true,insert:true}},
 nombre:'dir_place_claim_events',en:'datos_dir_place_claim_events',clave:['id'],auto:'id',
 columnas:columnas('id:grande claim_id:uuid actor_id:uuid event:texto from_status:texto? to_status:texto at:hora'),pone:pone('at'),
 revisa:f=>!unoDe(['opened','code_sent','code_failed','approved','rejected','expired','withdrawn'],f.event)?'dir_place_claim_events_event_check':null,
 antes:(v,n)=>{if(!v)return n;throw nunca();},
 relaciones:[{tabla:'dir_place_claims',aqui:'claim_id',alla:'id',uno:true,llave:'dir_place_claim_events_claim_id_fkey'}],
};
/** The code to the phone of a business its owner added (680, 750): one row a place. */
export const chequeos:Tabla={permisos,
 nombre:'dir_place_phone_checks',en:'datos_dir_place_phone_checks',clave:['place_id'],selladas:['otp_hash'],
 columnas:columnas('place_id:uuid user_id:uuid otp_hash:texto? otp_expires_at:hora? otp_attempts:corto sends:corto window_started_at:hora last_sent_at:hora? verified_at:hora? created_at:hora'),
 pone:{otp_attempts:()=>0,sends:()=>0,...pone('window_started_at','created_at')},
 revisa:f=>{const t='dir_place_phone_checks_';return (f.otp_hash===null)!==(f.otp_expires_at===null)?`${t}check`:Number(f.otp_attempts)<0||Number(f.otp_attempts)>5?`${t}otp_attempts_check`
  :f.otp_hash!==null&&!HEX.test(String(f.otp_hash))?`${t}otp_hash_check`:Number(f.sends)<0||Number(f.sends)>3?`${t}sends_check`:null;},
 relaciones:delLugar('dir_place_phone_checks_place_id_fkey'),
};
/** The health permits of the pharmacies (277): never changed. */
export const permisosSalud:Tabla={permisos:{service_role:{select:true,insert:true}},
 nombre:'dir_place_permits',en:'datos_dir_place_permits',clave:['id'],
 columnas:columnas('id:uuid place_id:uuid permit_number:texto authority:texto evidence:json verified_by:uuid action_id:uuid created_at:hora'),pone:pone('created_at'),
 antes:(v,n)=>{if(!v)return n;throw nunca();},
 relaciones:delLugar('dir_place_permits_place_id_fkey'),
};

// The bulk loads (271, 278): the batch and its rows, between `stage` and `commit`. A commit of the importer (lean, the only one that is answered here) takes its rows out; the batch stays.
const SHA=/^[a-f0-9]{64}$/,WEB=/^https?:\/\/[^\s"<>]{3,}$/,CORREO=/^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/,REF=/^[A-Za-z0-9:/._-]{1,120}$/;
const lote=(nombre:string,estados:readonly string[]):Tabla=>({permisos,nombre,en:`datos_${nombre}`,clave:['id'],unicas:{[`${nombre}_source_id_file_sha256_part_key`]:['source_id','file_sha256','part']},
 columnas:columnas('id:uuid source_id:texto file_name:texto file_sha256:texto part:entero status:texto row_count:entero created_by:uuid action_id:uuid created_at:hora committed_by:uuid? committed_at:hora?'),
 pone:{part:()=>1,status:()=>'staged',...pone('created_at')},
 revisa:f=>(f.status==='committed')!==(f.committed_at!==null)?`${nombre}_check`:!entre(f.file_name,1,200)?`${nombre}_file_name_check`:!SHA.test(String(f.file_sha256))?`${nombre}_file_sha256_check`
  :Number(f.part)<1||Number(f.part)>1000?`${nombre}_part_check`:Number(f.row_count)<1||Number(f.row_count)>5000?`${nombre}_row_count_check`:!unoDe(estados,f.status)?`${nombre}_status_check`:null,
});
export const lotes=lote('dir_import_batches',['staged','committed','cancelled']),lotesExtra=lote('dir_import_extra_batches',['staged','committed']);
const delLote=(de:string,llave:string)=>[{tabla:de,aqui:'batch_id',alla:'id',uno:true,llave}] as const;
export const filasDeLote:Tabla={permisos:{service_role:{select:true,insert:true,update:true,delete:true}},
 nombre:'dir_import_rows',en:'datos_dir_import_rows',clave:['batch_id','row_no'],selladas:['phone'],
 columnas:columnas('batch_id:uuid row_no:entero source_ref:texto vertical_id:texto? name:texto? name_normalized:texto? admin_area_1:texto? admin_area_2:texto? admin_area_3:texto? locality:texto? address_line:texto? lat:numero(9,6)? lng:numero(9,6)? location_precision:texto phone:texto? attributes:json? status:texto reason:texto? duplicate_of_place:uuid? duplicate_of_row:entero? place_id:uuid? decided_at:hora?'),
 generadas:{name_normalized:f=>f.name===null||f.name===undefined?'':dirNormalize(f.name as string)},
 pone:{location_precision:()=>'exact'},
 relaciones:delLote('dir_import_batches','dir_import_rows_batch_id_fkey'),
};
export const filasExtra:Tabla={permisos:{service_role:{select:true,insert:true,update:true,delete:true}},
 nombre:'dir_import_extra_rows',en:'datos_dir_import_extra_rows',clave:['batch_id','row_no'],selladas:['email_raw','email'],
 columnas:columnas('batch_id:uuid row_no:entero source_ref:texto hours_raw:texto? hours:json? website_raw:texto? website:texto? place_id:uuid? hours_status:texto website_status:texto email_raw:texto? email:texto? email_edited_at:hora? email_status:texto decided_at:hora?'),
 pone:{email_status:()=>'none'},
 revisa:f=>!REF.test(String(f.source_ref))?'dir_import_extra_rows_source_ref_check':f.website!==null&&!(WEB.test(String(f.website))&&letras(f.website)<=500)?'dir_import_extra_rows_website_check'
  :f.email!==null&&!(CORREO.test(String(f.email))&&letras(f.email)<=254)?'dir_import_extra_rows_email_shape':null,
 relaciones:delLote('dir_import_extra_batches','dir_import_extra_rows_batch_id_fkey'),
};
