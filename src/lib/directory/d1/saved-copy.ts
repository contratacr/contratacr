import 'server-only';
import {queryArea} from '@/lib/data-d1';
import {Ask,PUBLIC,answer,slugOf,uuid} from './private-copy';
import type {SavedListingRow} from './saved';

// Saved lists and saved listings from their private copy in Cloudflare D1 (docs/infra/guardados-d1.md): the same answers as the
// SQL functions of migrations 286 and 599. Off unless SAVED_D1_SYNC, SAVED_D1_READ and REVIEWS_D1_SYNC (the places) are 1. The copy
// has no RLS and no function that checks: every query below carries its own permission (own list, own save, or the link of a list that
// is shared now) and shows only places that are public. A link that the copy does not know is asked to the database.

type Row=Record<string,unknown>;
type Args=Record<string,unknown>;
const area=(p:Row)=>[p.locality,p.admin_area_1].filter(x=>x!==null).join(', ');

/** Only the active lists of `p_actor`. */
async function mine(a:Args){
 const actor=uuid(a.p_actor),slug=a.p_slug==null?null:slugOf(a.p_slug);
 const got=await queryArea('guardados','lists',[
  {sql:`select l.id,l.name,l.revision,l.share_token,l.created_at,exists(select 1 from dir_saved_list_items i join dir_places p on p.id=i.place_id where i.list_id=l.id and i.removed_at is null and p.slug=?2) has_place`
   +` from dir_saved_lists l where l.owner_id=?1 and l.status='active' order by l.created_at`,args:[actor,slug]},
  {sql:`select i.list_id,p.slug,p.name,p.vertical_id,p.locality,p.admin_area_1 from dir_saved_lists l join dir_saved_list_items i on i.list_id=l.id join dir_places p on p.id=i.place_id`
   +` where l.owner_id=?1 and l.status='active' and i.removed_at is null and ${PUBLIC} order by i.added_at desc`,args:[actor]}]);
 if(!got)return undefined;
 const places=new Map<unknown,Row[]>();
 for(const p of got[1]!){const one={slug:p.slug,name:p.name,vertical:p.vertical_id,area:area(p)},l=places.get(p.list_id);if(l)l.push(one);else places.set(p.list_id,[one]);}
 return got[0]!.map(l=>{const its=places.get(l.id)??[];
  return {listId:l.id,name:l.name,revision:l.revision,shareToken:l.share_token,createdAt:l.created_at,count:its.length,hasPlace:slug===null?null:l.has_place===1,places:its};});
}

/** Whoever has the link, only while it is shared: the name and the public places; never the owner nor the id of the list. */
async function shared(a:Args){
 const token=a.p_token;if(typeof token!=='string'||!/^[a-f0-9]{32}$/.test(token))throw new Ask();
 const SHARED="l.share_token=?1 and l.status='active'";
 const got=await queryArea('guardados','shared list',[
  {sql:`select l.name from dir_saved_lists l where ${SHARED}`,args:[token]},
  {sql:`select p.slug,p.name,p.vertical_id,v.name_es,v.name_en,p.locality,p.admin_area_1,p.rating_avg,p.rating_count from dir_saved_lists l join dir_saved_list_items i on i.list_id=l.id join dir_places p on p.id=i.place_id`
   +` join dir_verticals v on v.id=p.vertical_id where ${SHARED} and i.removed_at is null and ${PUBLIC} order by i.added_at desc`,args:[token]}]);
 const list=got?.[0]![0];if(!list)return undefined;
 return {name:list.name,places:got![1]!.map(p=>({slug:p.slug,name:p.name,vertical:p.vertical_id,verticalNameEs:p.name_es,verticalNameEn:p.name_en,area:area(p),rating:p.rating_avg,ratingCount:p.rating_count}))};
}

/** Whether `p_actor` saved that listing. */
async function listingSaved(a:Args){
 if(typeof a.p_code!=='string')throw new Ask();
 const got=await queryArea('guardados','saved listing',[{sql:'select exists(select 1 from dir_listing_saves s join dir_listings l on l.id=s.listing_id where s.profile_id=?1 and l.public_code=?2) saved',args:[uuid(a.p_actor),a.p_code.trim().toLowerCase()]}]);
 return got?{saved:got[0]![0]!.saved===1}:undefined;
}

const READERS:Record<string,(a:Args)=>Promise<unknown>>={dir_saved_lists_mine:mine,dir_saved_list_public:shared,dir_listing_saved_mine:listingSaved};
/** The answer to one of those functions, or undefined: ask the database. */
export const savedFromCopy=async(name:string,args:Args):Promise<unknown>=>Object.hasOwn(READERS,name)?answer(()=>READERS[name]!(args)):undefined;

/** See saved.ts. As in the route, the last 100 are chosen before looking at which are still public. */
export async function savedListingsFromCopy(actor:string):Promise<SavedListingRow[]|null>{
 const got=await queryArea('guardados','saved listings',[{sql:'select l.id,l.public_code,l.title,l.vertical,l.price_minor,l.currency,l.status,l.moderation_status,l.expires_at from'
  +' (select listing_id,created_at from dir_listing_saves where profile_id=?1 order by created_at desc limit 100) s join dir_listings l on l.id=s.listing_id order by s.created_at desc',args:[actor]}]);
 return got&&got[0]! as SavedListingRow[];
}
