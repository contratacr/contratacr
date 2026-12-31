import 'server-only';
import {createHash} from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';
import {queryArea} from '@/lib/data-d1';
import {firstHere,settleItem,waitingOf,type Outcome,type Waiting} from '@/lib/contact/first';
import {fileBucket} from '@/lib/files';
import {ACTIVE_MANAGER} from './d1/private-copy';
import type {ListingPhotoFiles} from './d1/listings';
import {ACTIVE_STATUSES,LISTING_TTL_DAYS,PUBLISHED_STATUSES,canTransition,type ListingMutationInput,type ListingStatus,type ListingVertical,type PropertyOperation} from './listing-schemas';
import {MAX_LISTING_PHOTOS,type InventoryItem,type InventoryPage,type ListingMediaMutationInput} from './listing-inventory';
import {PHOTO_BUCKET} from './photo-pipeline';

// The vehicles and properties of a seller, with their photos, saved first in the encrypted base (docs/infra/anuncios-primero-d1.md). Only loaded where LISTINGS_D1_WRITE was ever set.
// Here is what the copies in D1 say that is clearly allowed; whatever they do not know, or is in doubt, goes to Supabase as always. Supabase decides again when it receives it (985).
type Input=Record<string,unknown>;
type Row=Record<string,unknown>;
type Media=Extract<ListingMediaMutationInput,{action:'add'}>['media'];
const saved=(r:Response)=>r.status>=500||r.status===429?null:r.ok;
const active=(s:unknown)=>ACTIVE_STATUSES.includes(s as ListingStatus),shown=(s:unknown)=>PUBLISHED_STATUSES.includes(s as ListingStatus);
const isOpen=async(actor:string)=>(await queryArea('avisos','account',[{sql:'select 1 x from account_states where id=?1 and is_disabled=0',args:[actor]}]))?.[0]?.length===1;
/** It is a dealer or an agency that this person manages now. */
const manages=async(actor:string,place:string,vertical:ListingVertical)=>(await queryArea('negocio','listing place',[{sql:`select 1 x from dir_places p where p.id=?1 and p.status<>'removed' and p.vertical_id=?3 and ${ACTIVE_MANAGER('p.id','?2')}`,args:[place.toLowerCase(),actor,vertical==='vehiculos'?'vehicle_dealer':'real_estate']}]))?.[0]?.length===1;
/** dir_listing_code (310), its first try. */
const codeOf=(id:string)=>{const h=createHash('md5').update(`ccr-listing-code:${id.toLowerCase()}:0`).digest();return Array.from({length:6},(_,i)=>'23456789abcdefghjkmnpqrstuvwxyz'[h[i]!%31]).join('');};
const later=()=>new Date(Date.now()+LISTING_TTL_DAYS*86_400_000).toISOString();
const inputOf=(w:Waiting)=>w.input as ListingMutationInput|ListingMediaMutationInput;
const isPhoto=(w:Waiting)=>w.call==='dir_listing_media_mutate';

type Facts={row?:Row;photos:Row[];seller?:Row;/** Of this person: how many are active in each vertical as a private seller, and how many a business shows. */count:Row;limits:Row};
async function factsOf(actor:string,listing:string):Promise<Facts|null>{
 const got=await queryArea('inventario','own listing',[{sql:'select * from listing_states where id=?1',args:[listing]},{sql:'select id,sha256,sort from listing_photo_states where listing_id=?1 order by sort',args:[listing]},
  {sql:'select * from listing_sellers where id=?1',args:[actor]},
  {sql:"select coalesce(sum(seller_kind='private' and vertical='vehiculos' and status in('draft','published','reserved')),0) vehiculos,coalesce(sum(seller_kind='private' and vertical='inmuebles' and status in('draft','published','reserved')),0) inmuebles,coalesce(sum(seller_kind='business' and status in('published','reserved')),0) shown from listing_states where seller_id=?1",args:[actor]},
  {sql:'select min(private_max) private_max,min(business_max) business_max,max(photos_min) photos_min from listing_sellers',args:[]}]);
 // The limits go with each seller: without any, nobody knows them here.
 return got&&got[4]![0]?.private_max!=null?{row:got[0]![0],photos:got[1]!,seller:got[2]![0],count:got[3]![0]!,limits:got[4]![0]!}:null;
}
/** A business needs the module of its edition; a private seller, none. */
const hasModule=(f:Facts,vertical:unknown,kind:unknown)=>kind==='private'||Number(f.seller?.[vertical==='vehiculos'?'autos':'homes'])===1;
/** Whether one more fits (dir_listing_check_limits). Whatever of theirs is still on its way counts as one more. */
const fits=(f:Facts,kind:unknown,vertical:unknown,from:string,to:string,own:number)=>kind==='private'
 ?!active(to)||active(from)||Number(f.count[vertical as ListingVertical])+own<Number(f.limits.private_max)
 :!shown(to)||shown(from)||Number(f.seller?.verified)===1||Number(f.count.shown)+own<Number(f.limits.business_max);
/** What publishing asks (dir_listing_publish_ready). */
const ready=(f:Facts)=>Number(f.row!.complete)===1&&['clear','approved'].includes(String(f.row!.moderation_status))&&f.photos.length>=Number(f.limits.photos_min);
/** Null: neither is touched. */
const modelOk=async(v:{makeId?:number;modelId?:number}|undefined)=>v?.makeId===undefined&&v?.modelId===undefined?true
 :v.makeId!==undefined&&v.modelId!==undefined&&(await queryArea('inventario','model',[{sql:'select 1 x from listing_models where id=?1 and make_id=?2',args:[v.modelId,v.makeId]}]))?.[0]?.length===1;

async function judge(actor:string,input:ListingMutationInput,own:Waiting[]):Promise<{answer:unknown;name:string|null;more:{vertical:unknown}}|null>{
 const listing=input.listingId.toLowerCase(),f=await factsOf(actor,listing);if(!f||!await isOpen(actor))return null;
 // Any of these may be one more: what waits is only photos and changes of others most of the time, and in doubt Supabase counts.
 const more=own.filter(w=>!isPhoto(w)&&inputOf(w).action!=='update').length;
 if(input.action==='create'){
  const l=input.listing,code=codeOf(listing);
  if(f.row||!hasModule(f,l.vertical,l.sellerKind)||!fits(f,l.sellerKind,l.vertical,'','draft',more)||!await modelOk(input.vehicle)||(l.placeId&&!await manages(actor,l.placeId,l.vertical)))return null;
  if((await queryArea('inventario','code',[{sql:'select 1 x from listing_states where code=?1',args:[code]}]))?.[0]?.length!==0)return null;
  return{answer:{action:'create',listingId:listing,code,revision:1,status:'draft',moderationStatus:'clear',publishedAt:null,expiresAt:null},name:l.title,more:{vertical:l.vertical}};
 }
 const r=f.row;if(!r||r.seller_id!==actor||Number(r.revision)!==input.revision||!hasModule(f,r.vertical,r.seller_kind))return null;
 const answer=(status:unknown,published:unknown=r.published_at,expires:unknown=r.expires_at)=>({action:input.action,listingId:listing,code:r.code,revision:input.revision+1,status,moderationStatus:r.moderation_status,publishedAt:published??null,expiresAt:expires??null});
 const vertical=r.vertical as ListingVertical,from=String(r.status);
 if(input.action==='update'){
  const l=input.listing??{},vehicle=input.vehicle??{},property=input.property??{};
  if(['sold','rented','suspended'].includes(from)||![l,vehicle,property].some(x=>Object.values(x).some(v=>v!==undefined)))return null;
  if((input.vehicle&&vertical!=='vehiculos')||(input.property&&vertical!=='inmuebles')||(input.property?.minLeaseMonths!=null&&r.operation!=='rent')||!await modelOk(input.vehicle))return null;
  const place=l.placeId===undefined?r.place_id as string|null:l.placeId;if(place&&(r.seller_kind!=='business'||!await manages(actor,place,vertical)))return null;
  if(shown(from)){
   if(!ready(f)||l.adminArea1===null||l.adminArea2===null||l.description===null||(l.description!==undefined&&l.description.length<20))return null;
   // In dollars it needs the rate of the day, which is not here: only one that already had it.
   if((l.currency??r.currency)==='USD'&&r.currency!=='USD')return null;
  }
  return{answer:answer(from),name:l.title??null,more:{vertical}};
 }
 if(input.action==='status'){
  const to=input.status;
  if(!canTransition(from as ListingStatus,to,vertical,r.operation as PropertyOperation|null,'owner')||!fits(f,r.seller_kind,vertical,from,to,more)||(to==='published'&&!ready(f)))return null;
  return{answer:to==='published'?answer(to,r.published_at??new Date().toISOString(),shown(from)?r.expires_at:later()):answer(to),name:null,more:{vertical}};
 }
 if(!['published','reserved','expired'].includes(from)||!ready(f)||!fits(f,r.seller_kind,vertical,from,from==='expired'?'published':from,more))return null;
 return{answer:answer(from==='expired'?'published':from,r.published_at,later()),name:null,more:{vertical}};
}
/** dir_listing_mutate. `usual`: the route, whole. */
export const listingFirst=(actor:string,input:ListingMutationInput,usual:()=>Promise<Response>):Promise<Outcome<Response>>=>firstHere({part:'listings',actor,act:input.actionId,item:input.listingId,beside:true,call:'dir_listing_mutate',input:input as unknown as Input,usual,ok:saved,
 // It asks for the revision of what is before it: that goes first.
 judge:({ahead,own})=>ahead.length?Promise.resolve(null):judge(actor.toLowerCase(),input,own)});

/** dir_listing_media_mutate: one photo that is already stored, or another order, or one less. A photo may wait next to other photos. */
export const photoFirst=(actor:string,input:ListingMediaMutationInput,usual:()=>Promise<Response>):Promise<Outcome<Response>>=>firstHere({part:'listings',actor,act:input.actionId,item:input.listingId,beside:true,call:'dir_listing_media_mutate',input:input as unknown as Input,usual,ok:saved,
 judge:async({ahead})=>{
  const added=ahead.map(inputOf);if(added.some(a=>a.action!=='add')||(ahead.length&&input.action!=='add'))return null;
  const me=actor.toLowerCase(),listing=input.listingId.toLowerCase(),f=await factsOf(me,listing),r=f?.row;
  if(!f||!r||r.seller_id!==me||['sold','rented','suspended'].includes(String(r.status))||!await isOpen(me)||(r.place_id&&!await manages(me,String(r.place_id),r.vertical as ListingVertical)))return null;
  let photos=f.photos.map(p=>String(p.id));const waits=added.map(a=>(a as {media:Media}).media);
  if(input.action==='add'){
   const m=input.media,all=[...f.photos.map(p=>({id:p.id,sha256:p.sha256})),...waits];
   if(all.length>=MAX_LISTING_PHOTOS||all.some(p=>p.id===m.id||p.sha256===m.sha256))return null;
   photos=[...photos,...waits.map(p=>p.id),m.id];
  }else if(input.action==='remove'){
   const id=input.mediaId.toLowerCase();if(!photos.includes(id)||(shown(r.status)&&photos.length-1<Number(f.limits.photos_min)))return null;
   photos=photos.filter(p=>p!==id);
  }else{
   const order=input.order.map(x=>x.toLowerCase());if(order.length!==photos.length||order.some(x=>!photos.includes(x)))return null;
   photos=order;
  }
  return{answer:{action:input.action,listingId:listing,photoCount:photos.length,moderationStatus:r.moderation_status,revision:Number(r.revision),photos:photos.map((id,sort)=>({id,sort}))},name:null,more:{vertical:r.vertical}};
 }});

/** Before something else is done with it in Supabase. False: what waits of it could not be sent. */
export const listingArrives=(listing:string)=>settleItem(listing,'listings');

/** What this person saved of their listings and Supabase does not have yet. Before reading the others: one that arrives now is among them. */
export const listingsWaiting=(actor:string)=>waitingOf(actor,'listings');
/** Their inventory with it. For anybody else, also who manages the same business, nothing changes. */
export function inventoryNow(page:InventoryPage,left:Waiting[]):InventoryPage{
 const items=page.items.map(i=>({...i})),counts={...page.counts},now=new Date().toISOString();
 for(const w of left){
  const c=inputOf(w),i=items.find(x=>x.id===c.listingId.toLowerCase());
  if(c.action==='create'){
   if(i||c.listing.vertical!==page.vertical)continue;
   const {title,priceMinor,currency,description,adminArea1,adminArea2,adminArea3,locality,placeId,sellerKind}=c.listing;
   // One that was put aside is not in Supabase, and cannot be changed yet.
   items.unshift({id:c.listingId.toLowerCase(),code:codeOf(c.listingId),revision:1,status:'draft',moderationStatus:'clear',title,priceMinor,currency,description,adminArea1,adminArea2,adminArea3,locality,placeId,agentId:null,sellerKind,mine:true,canEdit:!w.parked,
    photoCount:0,photos:[],publishedAt:null,expiresAt:null,updatedAt:now,vehicle:c.vehicle??null,property:c.property??null});
   counts.active++;continue;
  }
  if(!i||i.mine===false)continue;
  if(isPhoto(w)){
   let photos=[...i.photos??[]];
   if(c.action==='add'){if(!photos.some(p=>p.id===c.media.id))photos.push(c.media as Media&{sort:number});}
   else if(c.action==='remove')photos=photos.filter(p=>p.id!==c.mediaId.toLowerCase());
   else if(c.action==='reorder'){const at=(id:string)=>{const n=c.order.findIndex(x=>x.toLowerCase()===id);return n<0?photos.length:n;};photos.sort((a,b)=>at(a.id)-at(b.id));}
   i.photos=photos.map((p,sort)=>({...p,sort}));i.photoCount=photos.length;continue;
  }
  const m=c as ListingMutationInput;if(i.revision!==m.revision)continue;
  const before=i.status,said=w.answer as {publishedAt:string|null;expiresAt:string|null;status:ListingStatus};
  // What was not asked for is not there: it stays as it was.
  const put=(o:object|undefined)=>Object.fromEntries(Object.entries(o??{}).filter(([,v])=>v!==undefined));
  if(m.action==='update'){Object.assign(i,put(m.listing),m.listing?.placeId===null?{agentId:null}:{});if(m.vehicle&&i.vehicle)i.vehicle={...i.vehicle,...put(m.vehicle)};if(m.property&&i.property)i.property={...i.property,...put(m.property)};}
  else Object.assign(i,{status:said.status,publishedAt:said.publishedAt,expiresAt:said.expiresAt});
  /* One that was put aside is not on its way: what is saved now goes over what Supabase has. */
  if(!w.parked)i.revision++;
  counts.active+=+active(i.status)-+active(before);counts.published+=+shown(i.status)-+shown(before);
 }
 return{...page,items,counts};
}
/** Where a photo is that this person added and Supabase does not have yet: only they see it. */
export async function waitingPhoto(actor:string,id:string):Promise<ListingPhotoFiles|null>{
 for(const w of await waitingOf(actor,'listings')){const c=inputOf(w);if(c.action==='add'&&c.media.id===id.toLowerCase())return{path_1600:c.media.path1600,path_800:c.media.path800,path_320:c.media.path320};}
 return null;
}

type Admin=Pick<SupabaseClient,'rpc'|'from'>&Partial<Pick<SupabaseClient,'storage'>>;
const erase=async(admin:Admin,m:Media)=>{const r=await fileBucket(admin as SupabaseClient,PHOTO_BUCKET).remove([m.path1600,m.path800,m.path320]);if(r.error)throw new Error('files');};
/** A photo that was refused later: its files are of nobody, unless it is there after all. */
export async function listingRefused(admin:Admin,w:Waiting):Promise<void>{
 const c=inputOf(w);if(c.action!=='add')return;
 const {data,error}=await admin.from('dir_listing_media').select('id').eq('id',c.media.id).maybeSingle();
 if(error)throw new Error('row');if(!data)await erase(admin,c.media);
}
/** Before an account is deleted: the files of the photos that Supabase does not know, which it could not erase. Throws: it is tried again. */
export async function forgetWaitingPhotos(admin:Admin,person:string):Promise<void>{
 for(const w of await waitingOf(person,'listings')){const c=inputOf(w);if(c.action==='add')await listingRefused(admin,w);}
}
