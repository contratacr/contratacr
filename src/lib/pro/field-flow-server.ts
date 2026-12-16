import type {createAdminClient} from '@/lib/supabase/admin';
import {enlacePerfil} from '@/lib/profile-url';
import {isProInternalTester} from './coming-soon';
import {resolveTemplates,resolveTrackingStatuses,simpleModeDefault,type WhatsAppTemplates} from './field-flow';

type Db=ReturnType<typeof createAdminClient>;
export type FieldFlowPrefs={simpleMode:boolean;templates:WhatsAppTemplates;trackingStatuses:string[]};

/** Per-business preferences. The first read stores the default (simple ON only for a new account without jobs). */
export async function loadFieldFlowPrefs(db:Db,user:{id:string;email?:string|null}):Promise<FieldFlowPrefs>{
 const row=await db.from('pro_business_prefs').select('simple_mode,whatsapp_templates,tracking_statuses').eq('user_id',user.id).maybeSingle();
 if(row.error)throw row.error;
 if(row.data)return {simpleMode:row.data.simple_mode,templates:resolveTemplates(row.data.whatsapp_templates),trackingStatuses:resolveTrackingStatuses(row.data.tracking_statuses)};
 const work=await db.from('pro_work').select('id',{head:true,count:'exact'}).eq('user_id',user.id).limit(1);
 const simpleMode=simpleModeDefault({saved:null,internalTester:isProInternalTester(user.email),hasWork:work.error?true:(work.count??0)>0});
 // A member session carries no e-mail: never store a default from it, only answer.
 if(user.email!==undefined)await db.from('pro_business_prefs').upsert({user_id:user.id,simple_mode:simpleMode},{onConflict:'user_id',ignoreDuplicates:true});
 return {simpleMode,templates:resolveTemplates(null),trackingStatuses:resolveTrackingStatuses(null)};
}

/** Business name and its ContrataCR review link (null without a public profile). */
export async function loadFieldFlowBusiness(db:Db,userId:string,origin:string){
 const [pro,profile]=await Promise.all([
  db.from('professionals').select('slug,business_name').eq('profile_id',userId).maybeSingle(),
  db.from('profiles').select('full_name').eq('id',userId).maybeSingle(),
 ]);
 const name=pro.data?.business_name?.trim()||profile.data?.full_name?.trim()||'';
 const slug=pro.data?.slug as string|undefined;
 return {name,reviewUrl:slug?enlacePerfil(slug,origin)+'?tab=resenas#resenas':null};
}

export async function lastReviewRequest(db:Db,userId:string,clientId:string):Promise<string|null>{
 const row=await db.from('pro_client_activity').select('created_at').eq('user_id',userId).eq('client_id',clientId).eq('kind','review_request').order('created_at',{ascending:false}).limit(1).maybeSingle();
 if(row.error)throw row.error;
 return row.data?.created_at??null;
}
