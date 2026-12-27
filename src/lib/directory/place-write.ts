import 'server-only';
import type {SupabaseClient} from '@supabase/supabase-js';
import {areaWasFirst,areaWrite,settleArea,writeArea,writeLed} from '@/lib/data-d1';
import type {Act} from '@/lib/data-d1/first';
import type {AboutWrite,EventWrite,OfferWrite} from './d1/place-first';

// What whoever manages a business writes about it in Mi negocio (docs/infra/lo-del-dueno-primero-d1.md). With PLACE_D1_WRITE off (the default) the functions of the database
// save and read it, as always. On, and with the switch of that part in D1, D1 does it first when its recent copy says that it is allowed; the rest goes to those functions. What
// D1 saved first is sent before. `actor` comes from the session.
type Result<T=unknown>={data?:T|null;error:{code?:string;hint?:string;message:string}|null};
const first=()=>import('./d1/place-first');
async function change(placeId:string,act:(m:Awaited<ReturnType<typeof first>>)=>Act|null,write:()=>PromiseLike<Result>):Promise<Result>{
 // Where D1 was never first nothing waits, and nothing is asked.
 if(!areaWasFirst('ficha'))return writeArea('ficha',write);
 const r:Result&{value?:unknown}=await writeLed<Result>('ficha',placeId,act(await first()),write);
 return r.error||r.data!==undefined?r:{data:r.value,error:null};
}
async function own(placeId:string,copied:((m:Awaited<ReturnType<typeof first>>)=>Promise<unknown>)|null,read:()=>PromiseLike<Result>):Promise<Result>{
 const data=copied&&areaWrite('ficha')?await first().then(copied).catch(()=>null):null;
 return data?{data,error:null}:!areaWasFirst('ficha')||await settleArea('ficha',[placeId])?read():{data:null,error:{message:'write pending'}};
}

export const writeOffer=(db:SupabaseClient,actor:string,input:OfferWrite)=>change(input.placeId,m=>m.offerAct(actor,input),()=>db.rpc('dir_owner_offer_write',{p_actor:actor,p_member:null,p_input:input}));
export const readOffers=(db:SupabaseClient,actor:string,placeId:string)=>own(placeId,m=>m.offersOf(actor,placeId),()=>db.rpc('dir_owner_offers_read',{p_actor:actor,p_member:null,p_place:placeId}));

/** `member`: from Pro, where the permissions are by role: only the database. A change says the event, not the business: the queue is of the business. */
export async function writeEvent(db:SupabaseClient,actor:string,input:EventWrite,member:string|null=null):Promise<Result>{
 // Where D1 was never first nothing waits. One that is not there has nothing waiting either.
 const place=input.action==='create'?input.placeId:areaWasFirst('ficha')?await first().then(m=>m.placeOfEvent(input.eventId)).catch(()=>undefined)??input.eventId:input.eventId;
 return change(place,m=>member?null:m.eventAct(actor,input),()=>db.rpc('dir_event_mutate',{p_actor:actor,p_member:member,p_input:input}));
}
const eventsInDatabase=(db:SupabaseClient,actor:string,member:string|null,placeId:string)=>db.rpc('dir_events_owner_list',{p_actor:actor,p_member:member,p_place:placeId});
export const readEvents=(db:SupabaseClient,actor:string,placeId:string)=>own(placeId,m=>m.eventsOf(actor,placeId),()=>eventsInDatabase(db,actor,null,placeId));
export const readEventsInPro=(db:SupabaseClient,actor:string,member:string|null,placeId:string)=>own(placeId,null,()=>eventsInDatabase(db,actor,member,placeId));

export const writeAbout=(db:SupabaseClient,actor:string,input:AboutWrite&{actionId:string})=>change(input.placeId,m=>m.aboutAct(actor,input),()=>db.rpc('dir_owner_place_about_write',{p_actor:actor,p_member:null,p_input:input}));
export const readAbout=(db:SupabaseClient,actor:string,placeId:string)=>own(placeId,m=>m.aboutOf(actor,placeId),()=>db.rpc('dir_owner_place_about_read',{p_actor:actor,p_member:null,p_place:placeId}));
