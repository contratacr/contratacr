import { verticalName } from "@/lib/directory/section-name";
import {createAdminClient} from '@/lib/supabase/admin';
import {writeArea} from '@/lib/data-d1';
import {sealedFirst} from '@/lib/contact/parts';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {dirDbError,dirEnabledOnly,dirFail,dirOk} from '@/lib/directory/public-route';
import {DIR_HEALTH_ENABLED,healthKindPublic} from '@/lib/directory/feature-flags';
import {PLACE_SECTIONS} from '@/lib/directory/place-verticals';
import {suspendedBusiness} from '@/lib/directory/suspended-business';
import {buildOwnerCreate,isMissingFunction,nameWords,normName,ownerCreateIds} from '@/lib/directory/owner-create';

// «Crear mi negocio» (owner 2026-12-09): POST {actionId, place, hours?, ignoreDuplicates?} → dir_place_owner_create
// (migration 680). Signed-in only; same-origin; per-account limiter here + daily/open caps in SQL.
// Likely duplicates (published places of the same canton sharing a significant word of the name) answer 409
// possible_duplicates with the list, unless the person already answered "No es ninguno" (ignoreDuplicates). The same
// normalized name in the same canton is always refused (409 duplicate_exact, also checked in SQL).
// Answer: {placeId, slug} — the place is a DRAFT owned by the person until the phone is verified.
type Row={slug:string;name:string;vertical_id:string;locality:string|null;admin_area_1:string|null;admin_area_2:string|null;kind:string|null};
export async function POST(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const user=await safeGetUser(await createClient());if(!user)return dirFail(401,'login','Inicie sesión para crear su negocio.');
 const suspended=await suspendedBusiness(req,user.id);if(suspended)return suspended;
 const limited=await enforceRateLimit(req,'dir-owner-create-'+user.id,10,60*60_000);if(limited)return limited;
 let raw:unknown;try{raw=await proBoundedJson(req,8192);}catch{return dirFail(400,'invalid');}
 const built=buildOwnerCreate(raw);
 if(!built.ok)return dirFail(400,'invalid_'+built.field.replace(/[^a-zA-Z0-9]/g,'').slice(0,30),'Revise los datos.');
 const vertical=String(built.place.vertical);
 // Ópticas (2026-12-09): with Salud off only the public health kinds (optician) can be created; every other one is refused.
 if(vertical==='health'&&!healthKindPublic((built.place.attributes as Record<string,unknown>|undefined)?.kind))return dirFail(400,'invalid_vertical','Revise los datos.');
 const name=String(built.place.name),ids=await ownerCreateIds(user.id,built.actionId,name);
 const input={actionId:built.actionId,placeId:ids.placeId,claimId:ids.claimId,place:{...built.place,slug:ids.slug},...(built.hours.length?{hours:built.hours}:{})};
 const usual=()=>create(req,user.id,built,input);
 if(!sealedFirst('places'))return usual();
 const r=await (await import('@/lib/directory/negocio-primero')).createFirst(user.id,input,usual);
 return 'usual' in r?r.usual:'error' in r?refused(r.error):created(r.data);
}
const refused=(error:{code?:string;hint?:string})=>{
 if(isMissingFunction(error))return dirFail(503,'migration_missing','Crear un negocio no está disponible en este momento.');
 if(error.hint==='dir_place_possible_duplicate')return Response.json({error:'Este negocio ya aparece en ContrataCR.',reason:'duplicate_exact',items:[]},{status:409,headers:{'Cache-Control':'no-store, private'}});
 return dirDbError(error);
};
const created=(data:unknown)=>{const out=data as {placeId:string;slug:string};return dirOk({ok:true,placeId:out.placeId,slug:out.slug,status:'pending_verification'});};
async function create(req:Request,actor:string,built:Extract<ReturnType<typeof buildOwnerCreate>,{ok:true}>,input:object){
 const db=createAdminClient(),name=String(built.place.name),canton=String(built.place.adminArea2);
 const profile=await db.from('profiles').select('is_disabled').eq('id',actor).maybeSingle();
 if(profile.error)return dirFail(503,'unavailable');
 if(!profile.data||profile.data.is_disabled)return dirFail(403,'forbidden','Sin acceso.');

 // Likely duplicates in the same canton (published places only: drafts are never shown to other people).
 const words=nameWords(name);
 let q=db.from('dir_places').select('slug,name,vertical_id,locality,admin_area_1,admin_area_2,kind:attributes->>kind').eq('status','published').ilike('admin_area_2',canton.replace(/[%_\\]/g,'\\$&'));
 if(words.length)q=q.or(words.map(w=>`name_normalized.like.%${w}%`).join(','));else q=q.eq('name_normalized',normName(name));
 // With Salud off the non-public health rows are dropped below, so ask for more first (they must not crowd out real duplicates).
 const dup=await q.order('name').limit(DIR_HEALTH_ENABLED?6:20);
 if(dup.error)return dirDbError(dup.error);
 // Health places other than the public kinds stay out while Salud is off (filtered here: the query already has its own OR).
 const rows=((dup.data??[]) as Row[]).filter(p=>p.vertical_id!=='health'||healthKindPublic(p.kind)).slice(0,6);
 const en=new URL(req.url).searchParams.get('locale')==='en';
 const items=rows.map(p=>{const s=PLACE_SECTIONS.find(x=>x.id===p.vertical_id),optica=!DIR_HEALTH_ENABLED&&p.vertical_id==='health';return {slug:p.slug,name:p.name,section:optica?(en?'Opticians':'Ópticas'):s?(verticalName(s.id,en)):'',
  area:[p.locality??p.admin_area_2,p.admin_area_1].filter(Boolean).join(', '),exact:normName(p.name)===normName(name)};});
 if(items.some(i=>i.exact))return Response.json({error:'Este negocio ya aparece en ContrataCR.',reason:'duplicate_exact',items},{status:409,headers:{'Cache-Control':'no-store, private'}});
 if(items.length&&!built.ignoreDuplicates)return Response.json({error:'Puede que su negocio ya aparezca.',reason:'possible_duplicates',items},{status:409,headers:{'Cache-Control':'no-store, private'}});

 const r=await writeArea(['resenas','negocio','reclamos'],()=>db.rpc('dir_place_owner_create',{p_actor:actor,p_input:input}));
 return r.error?refused(r.error):created(r.data);
}
