import type {Cambio} from '../decidir';
import {esObjeto} from '../curriculum/jsonb';
import {Falla} from '../errores';
import {misFichas,retirados} from '../fuera';
import {sinSancion} from '../moderacion';
import {cuentaDe} from '../promociones';
import {columnas,type Permisos,type Quien,type Tabla} from '../tipos';

// What clients ask for and the proposals to it (migrations 010, 261, 650, 660, 938, 941 and 942 of Supabase). Only the site writes them; its owner and the professionals read them.
// Encrypted: the name, the phone and the e-mail kept with each one, and who it is for when it is for somebody else.
const uno=(v:unknown,...all:string[])=>all.includes(String(v)),ahora=(x:{ahora:string})=>x.ahora,azar=()=>crypto.randomUUID(),no=()=>false,todas:Permisos={select:true,insert:true,update:true,delete:true};
const VEN='id client_id category_id title description provincia_id canton_id budget_min budget_max timeline status created_at updated_at work_done_at completed_at accepted_professional_id client_identity_status archived_by_client for_someone_else beneficiary_is_minor contact_mode target_professional_id chosen_at'.split(' ');
/** The row of another table that has to be there. All of them are still in Supabase. */
const HAY:Record<string,string>={client_id:'profiles',provincia_id:'provincias',canton_id:'cantones',accepted_professional_id:'professionals',target_professional_id:'professionals',professional_id:'professionals',professional_user_id_snapshot:'profiles'};
async function existen(c:Cambio,t:string,vieja:Record<string,unknown>|null,nueva:Record<string,unknown>,cuales:readonly string[]):Promise<void>{
 for(const k of cuales){
  const v=nueva[k];if(v===null||v===vieja?.[k])continue;
  if(!(await c.fuera.lee(`${HAY[k]}?select=id&id=eq.${encodeURIComponent(String(v))}`)).length)throw new Falla('23503',`insert or update on table "${t}" violates foreign key constraint "${t}_${k}_fkey"`,{details:`Key (${k})=(${String(v)}) is not present in table "${HAY[k]}".`});
 }
}
export const solicitudes:Tabla={permisos:{authenticated:{select:VEN},service_role:todas},
 nombre:'projects',en:'datos_projects',clave:['id'],
 columnas:columnas('id:uuid client_id:uuid category_id:texto? title:texto description:texto provincia_id:texto? canton_id:texto? budget_min:entero? budget_max:entero? timeline:texto? photo_urls:lista? status:texto created_at:hora updated_at:hora work_done_at:hora? completed_at:hora? accepted_professional_id:uuid? client_identity_status:texto archived_by_client:si for_someone_else:si beneficiary_name:texto? beneficiary_dob:dia? beneficiary_is_minor:si client_name_snapshot:texto? client_email_snapshot:texto? client_phone_snapshot:texto? created_source_host:texto? created_app_environment:texto? created_supabase_project_ref:texto? allow_direct_contact:si allow_phone_contact:si guided_answers:json contact_mode:texto target_professional_id:uuid? chosen_at:hora?'),
 selladas:['beneficiary_name','beneficiary_dob','client_name_snapshot','client_email_snapshot','client_phone_snapshot'],
 pone:{id:azar,photo_urls:()=>[],status:()=>'open',created_at:ahora,updated_at:ahora,client_identity_status:()=>'unverified',archived_by_client:no,for_someone_else:no,beneficiary_is_minor:no,allow_direct_contact:()=>true,allow_phone_contact:no,guided_answers:()=>({}),contact_mode:()=>'whatsapp_direct'},
 relaciones:[{tabla:'profiles',aqui:'client_id',alla:'id',uno:true,llave:'projects_client_id_fkey'},{tabla:'professionals',aqui:'accepted_professional_id',alla:'id',uno:true,llave:'projects_accepted_professional_id_fkey'},{tabla:'professionals',aqui:'target_professional_id',alla:'id',uno:true,llave:'projects_target_professional_id_fkey'},
  {tabla:'proposals',aqui:'id',alla:'project_id',uno:false,llave:'proposals_project_id_fkey',alBorrar:'borra'},{tabla:'request_whatsapp_backup',aqui:'id',alla:'project_id',uno:false,llave:'request_whatsapp_backup_project_id_fkey',alBorrar:'borra'}],
 // The review of the work stays, without its request (035).
 cuelgan:[{tabla:'reviews',columna:'project_id'}],
 sabe:async(x,q)=>{const [mias,fuera]=await Promise.all([misFichas(x,q),retirados(x,'project')]);return {mias,fuera};},
 // "Clients can view their projects", "Open projects visible to authenticated users", "Target professional reads the direct request" and moderation_visibility.
 lee:(q:Quien,s)=>q.persona?{$y:[{$o:[{client_id:q.persona},{$y:[{status:'open'},{$es:['target_professional_id','nula']}]},{$es:['target_professional_id','en',s.mias]}]},{$no:{$es:['id','en',s.fuera]}}]}:false,
 revisa:f=>!uno(f.client_identity_status,'verified','pending','unverified')?'projects_client_identity_status_check':!uno(f.contact_mode,'whatsapp_direct','proposals')?'projects_contact_mode_check':!esObjeto(f.guided_answers)?'projects_guided_answers_object'
  :!uno(f.status,'open','in_progress','awaiting_confirmation','completed','cancelled')?'projects_status_check':null,
 antes:async(vieja,nueva,c)=>{if(!nueva)return vieja;await sinSancion(c,{persona:nueva.client_id as string|null,...vieja?{kind:'project',id:String(nueva.id)}:{}});return nueva;},
 despues:async(vieja,nueva,c)=>{if(nueva)await existen(c,'projects',vieja,nueva,['client_id','provincia_id','canton_id','accepted_professional_id','target_professional_id']);},
};
/** What a proposal says: a restricted professional does not change it (enforce_answer_write, 660). */
const DICE=['price','price_max','needs_visit','start_when','message'];
// The grants are open and there is no policy to write: with a session nothing is saved nor changed, and somebody without one is stopped at the requests, which are not for them.
export const propuestas:Tabla={permisos:{anon:todas,authenticated:todas,service_role:todas},
 nombre:'proposals',en:'datos_proposals',clave:['id'],
 columnas:columnas('id:uuid project_id:uuid professional_id:uuid price:entero? message:texto status:texto created_at:hora archived_by_professional:si professional_user_id_snapshot:uuid? professional_name_snapshot:texto? professional_email_snapshot:texto? created_source_host:texto? created_app_environment:texto? created_supabase_project_ref:texto? withdrawn_at:hora? withdraw_reason:texto? price_max:entero? needs_visit:si start_when:texto? updated_at:hora'),
 selladas:['professional_name_snapshot','professional_email_snapshot'],unicas:{proposals_project_id_professional_id_key:['project_id','professional_id']},
 pone:{id:azar,status:()=>'pending',created_at:ahora,updated_at:ahora,archived_by_professional:no,needs_visit:no},
 relaciones:[{tabla:'projects',aqui:'project_id',alla:'id',uno:true,llave:'proposals_project_id_fkey'},{tabla:'professionals',aqui:'professional_id',alla:'id',uno:true,llave:'proposals_professional_id_fkey'},{tabla:'profiles',aqui:'professional_user_id_snapshot',alla:'id',uno:true,llave:'proposals_professional_user_id_snapshot_fkey'}],
 sabe:async(x,q)=>({mias:await misFichas(x,q)}),
 // "Project owners can view proposals", when they can see the request, and "Pros can view their proposals".
 lee:(q,s)=>({$o:[{$hay:{tabla:'projects',une:{id:'project_id'},y:{client_id:q.persona}}},{$es:['professional_id','en',s.mias]}]}),
 revisa:f=>(f.price!==null&&Number(f.price)<0)||(f.price_max!==null&&(f.price===null||Number(f.price_max)<Number(f.price)))?'proposals_price_range_check':f.start_when!==null&&!uno(f.start_when,'today','tomorrow','this_week','next_week','this_month','to_agree')?'proposals_start_when_check':!uno(f.status,'pending','accepted','declined')?'proposals_status_check':null,
 antes:async(vieja,nueva,c)=>{if(!nueva)return vieja;if(!vieja||DICE.some(k=>vieja[k]!==nueva[k]))await sinSancion(c,{persona:await cuentaDe(c,nueva.professional_id)});return nueva;},
 despues:async(vieja,nueva,c)=>{if(nueva)await existen(c,'proposals',vieja,nueva,['professional_id','professional_user_id_snapshot']);},
};
/** The client accepted, when publishing, that whoever answered may write by WhatsApp after three days (938). */
export const respaldos:Tabla={permisos:{service_role:{select:true,insert:true}},
 nombre:'request_whatsapp_backup',en:'datos_request_whatsapp_backup',clave:['project_id'],columnas:columnas('project_id:uuid accepted_at:hora'),pone:{accepted_at:ahora},
 relaciones:[{tabla:'projects',aqui:'project_id',alla:'id',uno:true,llave:'request_whatsapp_backup_project_id_fkey'}],
};
