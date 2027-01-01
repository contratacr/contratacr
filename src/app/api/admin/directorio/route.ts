import {z} from 'zod';
import {getApiAdmin} from '@/lib/auth/admin';
import {createAdminClient} from '@/lib/supabase/admin';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {alLlegar} from '@/lib/datos/puerta';
import {STAFF_DECISION_RPC,STAFF_QUEUES,staffDecisionSchema} from '@/lib/directory/moderation-schemas';
import {dirDbError,dirFail,dirOk} from '@/lib/directory/public-route';
import {photoStaffDecisionSchema} from '@/lib/directory/place-photos';
import {photoDbError} from '@/lib/directory/place-photos-server';
import {FEATURE_STAFF_QUEUES,FEATURE_STAFF_RPC,featureStaffDecisionSchema} from '@/lib/directory/place-features';
import {hideFromDirectoryCopy} from '@/lib/directory/d1';
import {areaWasFirst,readArea,settleArea,writeArea} from '@/lib/data-d1';
import type {InQueue} from '@/lib/directory/reply-write';
import {staffSearchFromCopy} from '@/lib/directory/d1/business';
import {readClaimQueues} from '@/lib/directory/d1/claims';
import {placeRequestsFromCopy,readQueues} from '@/lib/directory/d1/queues';
import {readPriceQueue} from '@/lib/directory/d1/prices';
import {sealedFirst} from '@/lib/contact/parts';
import {DIR_ENABLED,DIR_HEALTH_ENABLED} from '@/lib/directory/feature-flags';
import {buildPlaceCreateInput} from '@/lib/directory/admin-place-create';
import {placeRequestDecisionSchema,placeRequestQueue} from '@/lib/directory/place-request';
import {notifyPlaceRequestDecision} from '@/lib/directory/place-request-notice';

// LOCAL PRO ONLY (multivertical M1, development only): staff queue of the public directory. Administrators with a
// verified MFA session only (getApiAdmin, checked on EVERY request; never trusted from the browser).
//  GET ?queue=places&q=<name> (2026-12-21) → up to 25 places by normalized name, with their active managers.
//  GET ?queue=claims|reviews[&filter=flagged|hidden|recent]|prices[&status=pending|published]|reports|pharmacies[&q=&offset=]|log
//  POST staffDecisionSchema → dir_admin_* (idempotent actionId; expected state/revision CAS → 409 reason reload;
//       every decision lands in the immutable dir_moderation_log with its reason).
// Place features round (2026-11-17): GET ?queue=questions[&filter=flagged|hidden|recent]|events[&filter=new|hidden|recent]|brands[&q=]|brand_claims;
//  POST featureStaffDecisionSchema (qa, event, brand_merge, brand_split, brand_claim) → dir_admin_* (same guarantees).
// 2026-11-26: POST {kind:'place_create'} → dir_admin_place_create (a place added by hand by the team; admin-place-create.ts).
export async function GET(req:Request){
 if(!DIR_ENABLED)return new Response(null,{status:404});
 const admin=await getApiAdmin();if(!admin)return dirFail(403,'forbidden','Se requiere acceso administrativo verificado.');
 const sp=new URL(req.url).searchParams;
 // 2026-11-27: places that people asked to add at sign-up («Empresa o local»), still drafts → place-request.ts.
 if(sp.get('queue')==='place_requests'){const r=await placeRequestQueue(createAdminClient(),await placeRequestsFromCopy(admin));return 'error' in r&&r.error?dirDbError(r.error):dirOk({items:'items' in r?r.items:[]});}
 // 2026-12-21: find a business by name (admin search): name, section, status, claim, verification, active managers.
 if(sp.get('queue')==='places')return placeSearch(sp.get('q')??'');
 // Launch round (2026-11-18): place photos (pending approval / reported / recent) → dir_admin_photo_queue.
 if(sp.get('queue')==='photos'){
  const filter=z.enum(['pending','flagged','recent']).catch('pending').parse(sp.get('filter')??'pending');
  const db=createAdminClient(),r=await readQueues(admin,db).rpc('dir_admin_photo_queue',{p_filter:filter,p_limit:100});if(r.error)return photoDbError(r.error);
  // Who uploaded each one (2026-12-31); without the name the queue still answers.
  const rows=(r.data??[]) as {uploaderId?:string|null}[],ids=[...new Set(rows.flatMap(x=>x.uploaderId?[x.uploaderId]:[]))];
  const people=ids.length?await db.from('profiles').select('id,full_name,email').in('id',ids):{data:[]};
  const byId=new Map((people.data??[]).map(x=>[x.id as string,(x.full_name||x.email) as string]));
  return dirOk({items:rows.map(x=>({...x,uploaderName:byId.get(x.uploaderId??'')??null}))});
 }
 const queue=z.enum([...STAFF_QUEUES,...FEATURE_STAFF_QUEUES]).safeParse(sp.get('queue'));
 if(!queue.success)return dirFail(400,'invalid');
 // `queues`: the same `db` while their copy is off (docs/infra/colas-d1.md). `claims`: the copy only answers
 // an empty queue (reclamos-d1.md); claims are otherwise asked to the database.
 const db=createAdminClient(),queues=readQueues(admin,db),claims=readClaimQueues(admin,db);
 switch(queue.data){
  case 'claims':{
   const r=await claims.rpc('dir_claim_queue',{p_limit:100});if(r.error)return dirDbError(r.error);
   const rows=await left(admin.id,'claim',(r.data??[]) as {claimantId:string}[]);
   const ids=[...new Set(rows.map(c=>c.claimantId))];
   const people=ids.length?await db.from('profiles').select('id,full_name,email').in('id',ids):{data:[],error:null};
   if(people.error)return dirFail(503,'unavailable');
   const byId=new Map((people.data??[]).map(p=>[p.id as string,p]));
   return dirOk({items:rows.map(c=>{const p=byId.get(c.claimantId);return {...c,claimantName:p?.full_name??null,claimantEmail:p?.email??null};})});
  }
  case 'reviews':{
   const filter=z.enum(['flagged','hidden','recent']).catch('flagged').parse(sp.get('filter')??'flagged');
   const r=await queues.rpc('dir_admin_review_queue',{p_filter:filter,p_limit:100});if(r.error)return dirDbError(r.error);
   const items=await left(admin.id,'review',r.data as InQueue[]);
   return dirOk({items:areaWasFirst('respuestas')?await (await import('@/lib/directory/reply-write')).withWaitingReplies(items):items});
  }
  case 'prices':{
   const status=z.enum(['pending','published']).catch('pending').parse(sp.get('status')??'pending');
   const r=await readPriceQueue(admin,db).rpc('dir_admin_price_queue',{p_status:status,p_limit:100});return r.error?dirDbError(r.error):dirOk({items:r.data});
  }
  case 'reports':{const r=await queues.rpc('dir_admin_report_queue',{p_limit:100});return r.error?dirDbError(r.error):dirOk({items:await left(admin.id,'report',r.data as unknown[])});}
  case 'pharmacies':{
   const q=(sp.get('q')??'').replace(/[^\p{L}\p{N} .'-]/gu,'').trim().slice(0,80),offset=Math.max(0,Math.min(100000,Number(sp.get('offset'))||0));
   const r=await queues.rpc('dir_admin_pharmacy_queue',{p_query:q||null,p_limit:20,p_offset:offset});return r.error?dirDbError(r.error):dirOk(r.data);
  }
  case 'log':{const r=await queues.rpc('dir_admin_moderation_log',{p_limit:30});return r.error?dirDbError(r.error):dirOk({items:r.data});}
  case 'questions':{
   const filter=z.enum(['flagged','hidden','recent']).catch('flagged').parse(sp.get('filter')??'flagged');
   const r=await queues.rpc('dir_admin_qa_queue',{p_filter:filter,p_limit:100});return r.error?dirDbError(r.error):dirOk({items:r.data});
  }
  case 'events':{
   const filter=z.enum(['new','hidden','recent']).catch('new').parse(sp.get('filter')??'new');
   const r=await queues.rpc('dir_admin_event_queue',{p_filter:filter,p_limit:100});return r.error?dirDbError(r.error):dirOk({items:r.data});
  }
  case 'brands':{
   const q=(sp.get('q')??'').replace(/[^\p{L}\p{N} .'-]/gu,'').trim().slice(0,80);
   const r=await queues.rpc('dir_admin_brand_queue',{p_query:q||null,p_limit:60});return r.error?dirDbError(r.error):dirOk({items:r.data});
  }
  case 'brand_claims':{const r=await claims.rpc('dir_admin_brand_claim_queue',{p_limit:100});return r.error?dirDbError(r.error):dirOk({items:r.data});}
 }
}
type Decided={data:unknown;error:{code?:string;hint?:string;message:string}|null;waits?:true};
async function decide(actor:string,kind:string,input:{actionId:string},usual:()=>PromiseLike<Decided>):Promise<Decided>{
 if(!sealedFirst('team'))return usual();
 const m=await import('@/lib/directory/equipo-primero');return m.isTeamKind(kind)?m.teamFirst(actor,kind,JSON.parse(JSON.stringify(input)),usual):usual();
}
/** The queue of whoever has just decided, without what waits (docs/infra/equipo-primero-d1.md). */
const left=async<T>(actor:string,kind:'claim'|'review'|'report',items:T[]):Promise<T[]>=>sealedFirst('team')?(await import('@/lib/directory/equipo-primero')).withoutDecided(actor,kind,items??[]):items;
export async function POST(req:Request){
 if(!DIR_ENABLED)return new Response(null,{status:404});
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const admin=await getApiAdmin();if(!admin)return dirFail(403,'forbidden','Se requiere acceso administrativo verificado.');
 let raw:unknown;try{raw=await proBoundedJson(req,8192);}catch{return dirFail(400,'invalid');}
 const rawKind=(raw as {kind?:unknown})?.kind;
 // 2026-11-26 (owner, «los agregamos nosotros»): the team creates a published place by hand → dir_admin_place_create
 // (create + hours + publish in one transaction, source `equipo`, logged in dir_moderation_log kind 'place').
 if(rawKind==='place_create'){
  const built=buildPlaceCreateInput(raw);
  if(!built.ok)return dirFail(400,'invalid_'+built.field.replace(/[^a-zA-Z0-9]/g,'').slice(0,30),'Revise los datos.');
  if(!DIR_HEALTH_ENABLED&&built.input.place.vertical==='health')return dirFail(400,'invalid_vertical','Revise los datos.');
  const r=await writeArea(['resenas','negocio','colas'],()=>createAdminClient().rpc('dir_admin_place_create',{p_actor:admin.id,p_input:JSON.parse(JSON.stringify(built.input))}));
  return r.error?dirDbError(r.error):dirOk(r.data);
 }
 // 2026-11-27: publish or reject a requested place (draft → published / removed) with the ordinary status action.
 if(rawKind==='place_request'){
  const f=placeRequestDecisionSchema.safeParse(raw);if(!f.success)return dirFail(400,'invalid','Revise los datos.');
  // Its hours or services that D1 saved first have the same revision: they go before (docs/infra/lo-del-dueno-primero-d1.md, section 8).
  if(areaWasFirst('horarios'))await settleArea('horarios',[f.data.placeId],true);
  const r=await writeArea(['resenas','negocio','colas'],()=>createAdminClient().rpc('dir_place_mutate',{p_actor:admin.id,p_input:{action:'status',actionId:f.data.actionId,placeId:f.data.placeId,revision:f.data.revision,
   source:{id:'contratacr'},status:f.data.decision==='publish'?'published':'removed'}}));
  if(r.error)return dirDbError(r.error);
  await hideFromDirectoryCopy(r.data);
  // The requester is told (in-app + e-mail; idempotent, never fails the decision).
  await notifyPlaceRequestDecision(createAdminClient(),{placeId:f.data.placeId,decision:f.data.decision});
  return dirOk(r.data);
 }
 if(rawKind==='photo'){
  const f=photoStaffDecisionSchema.safeParse(raw);
  if(!f.success)return dirFail(400,f.error.issues[0]?.path[0]==='reason'?'reason_required':'invalid','Revise los datos.');
  const {kind:_k,...input}=f.data;void _k;
  const r=await writeArea(['ficha','negocio','colas'],()=>createAdminClient().rpc('dir_admin_photo_moderate',{p_actor:admin.id,p_input:JSON.parse(JSON.stringify(input))}));
  return r.error?photoDbError(r.error):dirOk(r.data);
 }
 if(typeof rawKind==='string'&&rawKind in FEATURE_STAFF_RPC){
  const f=featureStaffDecisionSchema.safeParse(raw);
  if(!f.success)return dirFail(400,f.error.issues[0]?.path[0]==='reason'?'reason_required':'invalid','Revise los datos.');
  const {kind:k,...input}=f.data;
  const r=await writeArea(['ficha','preguntas','reclamos','colas'],()=>createAdminClient().rpc(FEATURE_STAFF_RPC[k],{p_actor:admin.id,p_input:JSON.parse(JSON.stringify(input))}));
  return r.error?dirDbError(r.error):dirOk(r.data);
 }
 const body=staffDecisionSchema.safeParse(raw);
 if(!body.success)return Response.json({error:body.error.issues[0]?.message??'Revise los datos.',reason:body.error.issues[0]?.path[0]==='reason'?'reason_required':'invalid'},{status:400,headers:{'Cache-Control':'no-store, private'}});
 const {kind,...input}=body.data;
 // The answer of a business that the queue shows may still be on its way (docs/infra/lo-del-dueno-primero-d1.md, section 7).
 if('target' in input&&input.target==='reply'&&areaWasFirst('respuestas'))await (await import('@/lib/directory/reply-write')).replyArrives(input.reviewId);
 const usual=()=>writeArea(['resenas','negocio','preguntas','reclamos','precios','comparador','colas'],()=>createAdminClient().rpc(STAFF_DECISION_RPC[kind],{p_actor:admin.id,p_input:JSON.parse(JSON.stringify(input))}));
 // Saved first in the encrypted base, only after the check above (docs/infra/equipo-primero-d1.md).
 const result=await decide(admin.id,kind,input,usual);
 if(result.error)return dirDbError(result.error);
 // With the prices in D1, what was decided is shown by Supabase: the answer waits until it has it.
 if(kind==='price')await alLlegar('precios',async()=>{});
 if('waits' in result&&result.waits)return dirOk({...(result.data as object),waits:true});
 // Hidden, closed or removed by a report: out of the D1 copy before the answer (docs/infra/directorio-d1.md).
 await hideFromDirectoryCopy(result.data);
 return dirOk(result.data);
}

/** Same folding as the SQL dir_normalize(): lower case, no accents, only [a-z0-9] separated by single spaces. */
function normalizeName(v:string){
 return v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim().slice(0,80);
}
async function placeSearch(raw:string){
 const q=normalizeName(raw);
 if(q.length<2)return dirOk({items:[]});
 const db=createAdminClient();
 // Whoever asks was already checked as an administrator (GET). The copy: docs/infra/negocio-d1.md, off by default.
 const copied=await staffSearchFromCopy(q,25);
 const r=copied?{data:copied,error:null}:await db.from('dir_places').select('id,slug,name,vertical_id,status,claim_status,verification_level,locality,admin_area_1,admin_area_2,rating_avg,rating_count,updated_at')
  .ilike('name_normalized',`%${q.replace(/ /g,'%')}%`).order('name').order('id').limit(25);
 if(r.error)return dirDbError(r.error);
 const places=r.data??[];
 const ids=places.map(p=>p.id as string);
 const managers=ids.length?await readArea('resenas',db).from('dir_place_managers').select('place_id,user_id,role').in('place_id',ids).eq('status','active'):{data:[],error:null};
 if(managers.error)return dirDbError(managers.error);
 const userIds=[...new Set((managers.data??[]).map(m=>m.user_id as string))];
 const people=userIds.length?await db.from('profiles').select('id,full_name,email').in('id',userIds):{data:[],error:null};
 if(people.error)return dirFail(503,'unavailable');
 const byId=new Map((people.data??[]).map(p=>[p.id as string,p]));
 return dirOk({items:places.map(p=>({...p,managers:(managers.data??[]).filter(m=>m.place_id===p.id).map(m=>{const person=byId.get(m.user_id as string);
  return {userId:m.user_id,role:m.role,name:person?.full_name??null,email:person?.email??null};})}))});
}
