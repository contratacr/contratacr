import type {Cambio} from '../decidir';
import {entre,pone} from '../directorio';
import {Falla} from '../errores';
import {retirados} from '../fuera';
import {columnas,type Fila,type Tabla} from '../tipos';

// Reviews of professionals (migrations 001, 034 to 036, 063, 100, 134, 170, 208, 217, 261, 604, 780 and 940 of Supabase). review_reactions stays in Supabase.
// Stage 1: this area is not in registro.ts nor in areas.ts (docs/infra/puerta-de-datos.md). Restrictions and holds of moderation, and who has a professional profile, are asked of Supabase.

/** What the browser reads and writes, column by column (780). The e-mail of whoever wrote is sealed and never theirs to read. */
const VE=['id','professional_id','client_id','rating','comment','created_at','edited_at','job_title','project_id','whatsapp_contact_id','moderation_status'];
const ESCRIBE=['professional_id','client_id','rating','comment','job_title','whatsapp_contact_id','client_name_snapshot','client_email_snapshot','created_source_host','created_app_environment','created_supabase_project_ref'];
const CAMBIA=['rating','comment','edited_at'];

/** content_is_held('review', id) */
export const retenida=async(c:Cambio,id:unknown)=>(await c.fuera.lee(`moderation_holds?select=target_id&target_type=eq.review&active=is.true&target_id=eq.${String(id)}`)).length>0;
export const restringida=async(c:Cambio,persona:unknown)=>(await c.fuera.lee(`moderation_restrictions?${new URLSearchParams({select:'user_id',user_id:`eq.${String(persona)}`,expires_at:`gt.${c.ahora}`,limit:'1'})}`)).length>0;
/** The professional profile of a review, whatever moderation did with it: as the triggers and `security definer` functions see it. */
export const ficha=async(c:Pick<Cambio,'fuera'>,id:unknown)=>(await c.fuera.lee(`professionals?select=profile_id,is_banned&id=eq.${String(id)}`))[0]??null;

/** enforce_moderation_write (261): of whoever writes it too. */
async function sancion(v:Fila|null,n:Fila,c:Cambio):Promise<void>{
 if(n.client_id!==null&&await restringida(c,n.client_id))throw new Falla('42501','Cuenta restringida temporalmente; consulta soporte.');
 if(v&&await retenida(c,n.id))throw new Falla('42501','Contenido retirado por moderación; solicita revisión en soporte.');
}

export const resenas:Tabla={
 nombre:'reviews',en:'datos_reviews',clave:['id'],
 columnas:columnas('id:uuid professional_id:uuid client_id:uuid? rating:numero(2,1) comment:texto created_at:hora edited_at:hora? job_title:texto? booking_id:uuid? project_id:uuid? client_name_snapshot:texto? client_email_snapshot:texto? created_source_host:texto? created_app_environment:texto? created_supabase_project_ref:texto? whatsapp_contact_id:uuid? moderation_status:texto moderation_reason:texto? moderated_at:hora? moderated_by:uuid?'),
 selladas:['client_email_snapshot'],
 unicas:{reviews_cliente_profesional_uidx:['client_id','professional_id'],reviews_client_booking_uidx:['client_id','booking_id'],reviews_client_project_uidx:['client_id','project_id'],reviews_whatsapp_contact_uidx:['whatsapp_contact_id']},
 pone:{id:()=>crypto.randomUUID(),moderation_status:()=>'published',...pone('created_at')},
 permisos:{anon:{select:VE},authenticated:{select:VE,insert:ESCRIBE,update:CAMBIA},service_role:{select:true,insert:true,update:true,delete:true}},
 sabe:async x=>({fuera:await retirados(x,'review')}),
 // "Published reviews are publicly viewable" (170), and moderation_visibility (261), which hides what was taken down also from its author.
 lee:(q,s)=>({$y:[{$o:[{moderation_status:'published'},{client_id:q.persona}]},{$no:{$es:['id','en',s.fuera]}}]}),
 escribe:(q,que)=>q.persona&&que!=='delete'?{client_id:q.persona}:false,
 revisa:f=>{const r=Number(f.rating);return f.moderation_status!=='published'&&f.moderation_status!=='hidden'?'reviews_moderation_status_check':r<0.5||r>5||r*2!==Math.floor(r*2)?'reviews_rating_check':null;},
 antes:async(v,n,c)=>{
  if(!n)return v;await sancion(v,n,c);
  if((!v||v.professional_id!==n.professional_id)&&!await ficha(c,n.professional_id))throw new Falla('23503','insert or update on table "reviews" violates foreign key constraint "reviews_professional_id_fkey"');
  return n;
 },
 relaciones:[{tabla:'professionals',aqui:'professional_id',alla:'id',uno:true,llave:'reviews_professional_id_fkey'},{tabla:'profiles',aqui:'client_id',alla:'id',uno:true,llave:'reviews_client_id_fkey'},
  {tabla:'review_photos',aqui:'id',alla:'review_id',uno:false,llave:'review_photos_review_id_fkey',alBorrar:'borra'},{tabla:'review_helpful_votes',aqui:'id',alla:'review_id',uno:false,llave:'review_helpful_votes_review_id_fkey',alBorrar:'borra'}],
};
const suya=(llave:string)=>({tabla:'reviews',aqui:'review_id',alla:'id',uno:true,llave});
/** Only the site (940). */
export const fotos:Tabla={
 nombre:'review_photos',en:'datos_review_photos',clave:['id'],
 columnas:columnas('id:uuid review_id:uuid uploader_id:uuid status:texto slot:corto? sha256:texto width:entero height:entero path_1600:texto path_800:texto path_320:texto photo_store:texto moderated_by:uuid? moderated_at:hora? moderation_reason:texto? created_at:hora updated_at:hora'),
 unicas:{review_photos_slot:['review_id','slot'],review_photos_same:['review_id','sha256']},
 pone:{status:()=>'pending',photo_store:()=>'supabase',...pone('created_at','updated_at')},
 permisos:{service_role:{select:true,insert:true,update:true,delete:true}},
 revisa:f=>{
  const t='review_photos_',mal=(k:string,n:string)=>!new RegExp(`^resenas/${String(f.id)}/${n}\\.(webp|jpg)$`).test(String(f[k])),lado=(k:string)=>Number(f[k])<200||Number(f[k])>1600;
  return !['pending','approved','rejected','hidden','removed'].includes(String(f.status))?`${t}status_check`:f.slot!==null&&(Number(f.slot)<1||Number(f.slot)>5)?`${t}slot_check`:(f.status==='pending'||f.status==='approved')!==(f.slot!==null)?`${t}check`
   :!/^[a-f0-9]{64}$/.test(String(f.sha256))?`${t}sha256_check`:lado('width')?`${t}width_check`:lado('height')?`${t}height_check`:mal('path_1600','1600')||mal('path_800','800')||mal('path_320','320')?`${t}check1`
   :f.photo_store!=='supabase'&&f.photo_store!=='r2'?`${t}photo_store_check`:f.moderation_reason!==null&&!entre(f.moderation_reason,5,1000)?`${t}moderation_reason_check`:null;
 },
 relaciones:[suya('review_photos_review_id_fkey')],
};
/** Only the site, that never deletes one (604): a vote that is taken back stays, off. */
export const votos:Tabla={
 nombre:'review_helpful_votes',en:'datos_review_helpful_votes',clave:['review_id','voter_id'],columnas:columnas('review_id:uuid voter_id:uuid active:si created_at:hora updated_at:hora'),pone:{active:()=>true,...pone('created_at','updated_at')},
 permisos:{service_role:{select:true,insert:true,update:true}},
 relaciones:[suya('review_helpful_votes_review_id_fkey')],
};
