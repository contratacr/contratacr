import {bitacoraDe,entre,nunca,pone,recibosDe} from '../directorio';
import {columnas,type Fila,type Tabla} from '../tipos';

// The main data of the businesses (migrations 289, 547 and later of Supabase): only its photos, their reports and the documents of the claims for now. The rest of the area is listed in docs/infra/puerta-de-datos.md.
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
/** Where each datum of a place came from: here only what the photos say ("media"); the rest comes with the business itself. */
export const origen:Tabla={permisos:{service_role:{select:true,insert:true}},
 nombre:'dir_field_provenance_negocios',alla:'dir_field_provenance',en:'datos_dir_field_provenance_negocios',pk:'dir_field_provenance_pkey',clave:['id'],auto:'id',desde:4_000_000_000_000,parte:'field=eq.media',
 columnas:columnas('id:grande place_id:uuid field:texto source_id:texto source_ref:texto? observed_at:hora? action_id:uuid recorded_at:hora'),pone:pone('recorded_at'),
 revisa:f=>f.field!=='media'?'dir_field_provenance_field_check':f.source_ref!==null&&!entre(f.source_ref,1,120)?'dir_field_provenance_source_ref_check':null,
 antes:(v,n)=>{if(!v)return n;throw nunca();},
};
export const recibos=recibosDe('negocios','input->>mediaId=not.is.null');
/** The log never changes, except to take out the words of who deletes their account. */
export const bitacora:Tabla={...bitacoraDe('negocios','kind=in.(photo)',4_000_000_000_000),antes:(v,n,c)=>{if(!v||(n&&c.marcas.has('olvida')))return n;throw nunca();}};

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
