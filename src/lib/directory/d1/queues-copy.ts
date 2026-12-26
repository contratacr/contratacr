import 'server-only';
import {queryArea} from '@/lib/data-d1';
import {textOrder} from '@/lib/data-d1/read';
import type {PlaceRequestRows} from '../place-request';
import {dirNormalize} from './encode';
import {Ask,PUBLIC,answer} from './private-copy';

// The queues of the team from their private copy in Cloudflare D1 (docs/infra/colas-d1.md): the same answers as the SQL functions of migrations
// 277, 285, 287, 288 and 541. Off unless QUEUES_D1_SYNC, QUEUES_D1_READ and the copies of the four areas it reads are 1. Like those functions,
// these queries show places in any state and what was hidden: only queues.ts calls them, with an administrator already verified.

type Row=Record<string,unknown>;
type Args=Record<string,unknown>;
const limitOf=(v:unknown,fallback=50,max=200)=>v==null?fallback:Number.isSafeInteger(v)?Math.min(Math.max(v as number,1),max):(()=>{throw new Ask();})();
const filterOf=(v:unknown,known:readonly string[]):string=>v==null?known[0]!:typeof v==='string'&&known.includes(v)?v:(()=>{throw new Ask();})();
const textOf=(v:unknown):string|null=>v==null?null:typeof v==='string'?v:(()=>{throw new Ask();})();
const parse=(v:unknown)=>v==null?null:JSON.parse(v as string);
const monthAgo=()=>new Date(Date.now()-30*86_400_000).toISOString().replace('Z','+00:00');
const ask=async(what:string,sql:string,args:readonly unknown[])=>(await queryArea('colas',what,[{sql,args}]))?.[0];
/** The open reports `f` of something, as a list. */
const flags=(table:string,which:string,order='desc')=>`(select json_group_array(json_object('reason',f.reason,'message',f.message,'at',f.created_at)) from(select * from ${table} where ${which} order by created_at ${order}) f) flags`;

/** dir_admin_review_queue */
async function reviews(a:Args){
 const filter=filterOf(a.p_filter,['flagged','hidden','recent']);
 const rows=await ask('reviews',`select r.*,p.slug,p.name place_name,${PUBLIC} place_public,d.moderated_at,coalesce((select max(f.created_at) from dir_open_review_flags f where f.review_id=r.id),r.updated_at) k,`
  +`${flags('dir_open_review_flags','review_id=r.id')} from dir_reviews r join dir_places p on p.id=r.place_id left join dir_review_decisions d on d._k=r._k`
  +{flagged:' where r.id in(select review_id from dir_open_review_flags)',hidden:" where r.moderation_status='hidden' or r.owner_reply_status='hidden'",recent:''}[filter]+' order by k desc limit ?1',[limitOf(a.p_limit)]);
 return rows?.map(r=>{const open=parse(r.flags) as unknown[];return {reviewId:r.id,slug:r.slug,placeName:r.place_name,placePublic:r.place_public===1,name:r.author_name_snapshot,guest:r.author_id===null,rating:r.rating,comment:r.comment,
  status:r.moderation_status,reason:r.moderation_reason,ownerReply:r.owner_reply,replyStatus:r.owner_reply_status,replyRevision:r.owner_reply_revision,createdAt:r.created_at,moderatedAt:r.moderated_at,openFlags:open.length,flags:open};});
}

/** dir_admin_report_queue: the oldest first. */
async function reports(a:Args){
 const rows=await ask('reports','select r.*,p.slug,p.name,p.vertical_id,p.status,p.verification_level,p.locality,p.admin_area_1,p.admin_area_2,d.revision,d.address_line,d.phone,d.website,d.email,'
  +'c.n from dir_open_reports r join(select place_id,count(*) n from dir_open_reports group by place_id) c on c.place_id=r.place_id join dir_places p on p.id=r.place_id join dir_place_details d on d._k=p._k order by r.created_at limit ?1',[limitOf(a.p_limit)]);
 return rows?.map(r=>({reportId:r.id,kind:r.kind,message:r.message,contactEmail:r.contact_email,signedIn:r.signed_in===1,createdAt:r.created_at,openReports:r.n,
  place:{placeId:r.place_id,slug:r.slug,name:r.name,vertical:r.vertical_id,status:r.status,revision:r.revision,verificationLevel:r.verification_level,addressLine:r.address_line,locality:r.locality,adminArea1:r.admin_area_1,
   adminArea2:r.admin_area_2,phone:r.phone,website:r.website,email:r.email}}));
}

/** dir_admin_photo_queue: never those that came with the import (they have no row in dir_photo_details). */
async function photos(a:Args){
 const filter=filterOf(a.p_filter,['pending','flagged','recent']);
 const rows=await ask('photos',`select m.id,m.status,m.origin,m.caption,m.created_at,m.category,m.uploader_id,m.attribution,x.width,x.height,x.review_id,x.revision,p.slug,p.name place_name,(select r.comment from dir_reviews r where r.id=x.review_id) review_comment,`
  +`coalesce((select max(f.created_at) from dir_open_photo_flags f where f.media_id=m.id),m.created_at) k,${flags('dir_open_photo_flags','media_id=m.id')}`
  +' from dir_photo_details x join dir_place_media m on m._k=x._k join dir_places p on p.id=m.place_id'
  +{pending:" where m.status='pending'",flagged:' where m.id in(select media_id from dir_open_photo_flags)',recent:" where m.status<>'removed'"}[filter]+' order by k desc limit ?1',[limitOf(a.p_limit)]);
 return rows?.map(m=>{
  const open=parse(m.flags) as unknown[],from=parse(m.attribution) as Row|null,said=(k:string,none:string)=>from?.[k]==null?none:String(from[k]);
  return {id:m.id,status:m.status==='active'?'approved':m.status,origin:m.origin,caption:m.caption,width:m.width,height:m.height,reviewId:m.review_id,revision:m.revision,createdAt:m.created_at,category:m.category,
   slug:m.slug,placeName:m.place_name,uploaderId:m.uploader_id,reviewComment:m.review_comment,openFlags:open.length,flags:open,
   ...(m.origin==='openverse'||m.origin==='commons'?{attribution:from,caption:m.origin==='commons'?null:`${said('note','')} Fuente: ${said('provider','Openverse')} ${said('sourceUrl','')} · ${said('author','sin autor')} · ${said('license','')}`}:{})};
 });
}

/** dir_admin_qa_queue */
async function questions(a:Args){
 const filter=filterOf(a.p_filter,['flagged','hidden','recent']),recent=filter==='recent';
 const rows=await ask('questions',`select i.*,p.slug,p.name place_name,${flags('dir_open_qa_flags','target_kind=i.kind and target_id=i.id','asc')} from(`
  +'select \'question\' kind,q.id,q.place_id,d.author_id,q.author_name_snapshot name,q.body,0 is_owner,q.status,d.moderation_reason reason,q.created_at at,null question from dir_questions q join dir_question_details d on d._k=q._k'
  +' union all select \'answer\',w.id,q.place_id,d.author_id,w.author_name_snapshot,w.body,w.is_owner,w.status,d.moderation_reason,w.created_at,q.body from dir_answers w join dir_answer_details d on d._k=w._k join dir_questions q on q._k=json_array(w.question_id)'
  +`) i join dir_places p on p.id=i.place_id where ${{flagged:'exists(select 1 from dir_open_qa_flags f where f.target_kind=i.kind and f.target_id=i.id)',hidden:"i.status='hidden'",recent:'i.at>?2'}[filter]} order by i.at desc limit ?1`,
  [limitOf(a.p_limit),...(recent?[monthAgo()]:[])]);
 return rows?.map(i=>({targetKind:i.kind,targetId:i.id,slug:i.slug,placeName:i.place_name,authorId:i.author_id,name:i.name,body:i.body,isOwner:i.is_owner===1,status:i.status,reason:i.reason,createdAt:i.at,question:i.question,flags:parse(i.flags)}));
}

/** dir_admin_event_queue */
async function events(a:Args){
 const filter=filterOf(a.p_filter,['new','hidden','recent']),recent=filter==='recent';
 const rows=await ask('events','select e.id,e.title,e.starts_at,e.ends_at,e.price_text,e.description,e.status,e.moderation_status,d.moderation_reason,d.reviewed,d.revision,d.updated_at,p.slug,p.name place_name from dir_events e join dir_event_details d on d._k=e._k join dir_places p on p.id=e.place_id where '
  +{new:"d.reviewed=0 and e.moderation_status='published'",hidden:"e.moderation_status='hidden'",recent:'d.updated_at>?2'}[filter]+' order by d.updated_at desc limit ?1',[limitOf(a.p_limit),...(recent?[monthAgo()]:[])]);
 return rows?.map(e=>({id:e.id,title:e.title,startsAt:e.starts_at,endsAt:e.ends_at,priceText:e.price_text,description:e.description,status:e.status,moderationStatus:e.moderation_status,moderationReason:e.moderation_reason,
  revision:e.revision,updatedAt:e.updated_at,slug:e.slug,placeName:e.place_name,reviewed:e.reviewed===1}));
}

// Names are ordered here, by the rules of the database: more than this is left to it.
const FOUND_MAX=5000;
/** dir_admin_brand_queue: those with more places first, and 40 places of each. */
async function brands(a:Args){
 const q=textOf(a.p_query),found=await ask('brands',`select b.*,d.wikidata,d.revision,(select count(*) from dir_place_brands x where x.brand_id=b.id) n from dir_brands b join dir_brand_details d on d._k=b._k`
  +` where b.status='active' and(?1 is null or instr(d.name_normalized,?1)>0) limit ${FOUND_MAX+1}`,[q===null?null:dirNormalize(q)]);
 if(!found||found.length>FOUND_MAX)return undefined;
 const shown=found.sort((x,y)=>Number(y.n)-Number(x.n)||textOrder(x.name,y.name)).slice(0,limitOf(a.p_limit)),ids=JSON.stringify(shown.map(b=>b.id));
 const more=shown.length?await queryArea('colas','places of the brands',[{sql:'select x.brand_id,s.source,count(*) n from dir_place_brands x join dir_place_brand_sources s on s._k=x._k where x.brand_id in(select value from json_each(?1)) group by 1,2',args:[ids]},
  {sql:'select * from(select x.brand_id,p.slug,p.name,s.source,p.admin_area_1,row_number() over(partition by x.brand_id order by x.place_id) i from dir_place_brands x join dir_place_brand_sources s on s._k=x._k join dir_places p on p.id=x.place_id'
   +' where x.brand_id in(select value from json_each(?1))) where i<=40',args:[ids]}]):[[],[]];
 if(!more)return undefined;
 return shown.map(b=>{const from=more[0]!.filter(s=>s.brand_id===b.id);return {id:b.id,slug:b.slug,name:b.name,wikidata:b.wikidata,status:b.status,mergedInto:b.merged_into,website:b.website,descriptionEs:b.description_es,descriptionEn:b.description_en,
  claimStatus:b.claim_status,revision:b.revision,branches:b.n,sources:from.length?Object.fromEntries(from.map(s=>[s.source,s.n])):null,
  branchList:more[1]!.filter(p=>p.brand_id===b.id).sort((x,y)=>textOrder(x.name,y.name)).map(p=>({slug:p.slug,name:p.name,source:p.source,province:p.admin_area_1}))};});
}

/** dir_admin_pharmacy_queue: pharmacies without a verified permit. */
async function pharmacies(a:Args){
 const q=dirNormalize(textOf(a.p_query)),offset=Math.max(Number.isSafeInteger(a.p_offset)?a.p_offset as number:0,0);
 const found=await ask('pharmacies',"select p.id,p.slug,p.name,p.status,p.verification_level,p.claim_status,p.locality,p.admin_area_1,p.admin_area_2,d.revision,d.address_line,d.phone,d.attributes,d.name_normalized from dir_places p join dir_place_details d on d._k=p._k"
  +` where p.vertical_id='pharmacy' and p.verification_level<>'license_verified' and p.status in('draft','published') limit ${FOUND_MAX+1}`,[]);
 if(!found||found.length>FOUND_MAX)return undefined;
 const rows=found.filter(p=>!q||(p.name_normalized as string).includes(q)||dirNormalize(p.locality as string|null).includes(q))
  .sort((x,y)=>Number(x.claim_status==='unclaimed')-Number(y.claim_status==='unclaimed')||textOrder(x.name_normalized,y.name_normalized)||textOrder(x.id,y.id));
 return {total:rows.length,items:rows.slice(offset,offset+limitOf(a.p_limit,30,100)).map(p=>({placeId:p.id,slug:p.slug,name:p.name,status:p.status,revision:p.revision,verificationLevel:p.verification_level,claimStatus:p.claim_status,
  locality:p.locality,adminArea1:p.admin_area_1,adminArea2:p.admin_area_2,addressLine:p.address_line,phone:p.phone,licenseNumber:(parse(p.attributes) as Row|null)?.licenseNumber??null}))};
}

/** dir_admin_moderation_log: the last decisions. */
async function log(a:Args){
 const rows=await ask('log','select l.*,p.name,p.slug from dir_moderation_log l left join dir_places p on p.id=l.place_id order by l.id desc limit ?1',[limitOf(a.p_limit,30)]);
 return rows?.map(l=>({kind:l.kind,decision:l.decision,reason:l.reason,targetId:l.target_id,placeName:l.name,placeSlug:l.slug,actorId:l.actor_id,at:l.at}));
}

const READERS:Record<string,(a:Args)=>Promise<unknown>>={dir_admin_review_queue:reviews,dir_admin_report_queue:reports,dir_admin_photo_queue:photos,dir_admin_qa_queue:questions,dir_admin_event_queue:events,
 dir_admin_brand_queue:brands,dir_admin_pharmacy_queue:pharmacies,dir_admin_moderation_log:log};
/** The answer to one of those functions, or undefined: ask the database. */
export const queueFromCopy=async(name:string,args:Args):Promise<unknown>=>Object.hasOwn(READERS,name)?answer(()=>READERS[name]!(args)):undefined;

/** The same rows as placeRequestQueue (place-request.ts): the last 200 requests, and their places that are still drafts. */
export async function placeRequestsFromCopy():Promise<PlaceRequestRows|null>{
 const last='select r.place_id,r.actor_id,r.place_created_at from dir_place_requests r order by r.created_at desc limit 200';
 const got=await queryArea('colas','place requests',[{sql:last,args:[]},{sql:'select p.id,p.slug,p.name,p.vertical_id,p.admin_area_1,p.admin_area_2,d.admin_area_3,d.address_line,d.phone,d.website,d.attributes,d.revision,p.claim_status,r.place_created_at created_at'
  +` from(select place_id,max(place_created_at) place_created_at from(${last}) group by place_id) r join dir_places p on p.id=r.place_id join dir_place_details d on d._k=p._k where p.status='draft' order by r.place_created_at desc limit 100`,args:[]}]);
 return got&&{places:got[1]!.map(p=>({...p,attributes:parse(p.attributes)})) as PlaceRequestRows['places'],byPlace:new Map(got[0]!.map(r=>[r.place_id as string,r.actor_id as string]))};
}
