import 'server-only';
import type {createAdminClient} from '@/lib/supabase/admin';
import {areaRead,areaWasFirst,settleArea,writeArea,writeLed} from '@/lib/data-d1';
import type {Area} from '@/lib/data-d1/areas';
import {businessFromCopy} from './d1/business';
import {renewDirectoryPage,renewDirectoryPlace} from '@/lib/directory/d1';
import type {AttributesWrite,HoursWrite} from './d1/facts-first';
import {closeUnsaved} from './unsaved-changes';
import {sealedFirst} from '@/lib/contact/parts';

// The hours, the services and the contact of a business, which share one revision (docs/infra/lo-del-dueno-primero-d1.md, section 8). With PLACE_D1_WRITE off (the default) the functions of the
// database save and read them, as always. On, and with `hours` or `attributes` in D1, D1 saves those two first when its recent copies say that it is allowed. The contact is always for the
// database, after what D1 saved first; with BUSINESS_D1_WRITE, it waits in the encrypted base if the database does not answer (negocio-primero.ts). `actor` comes from the session.
type Db=ReturnType<typeof createAdminClient>;
type Result={data?:unknown;error:{code?:string;hint?:string;message:string}|null};
const first=()=>import('./d1/facts-first');
export type ContactWrite={action:'contact';actionId:string;placeId:string;revision:number;place:Record<string,string|null|undefined>};

/** What the copy of the business does not carry: only once D1 may be first. */
const too=():Area[]=>areaWasFirst('horarios')?['horarios']:[];
/** `write`: to the database, with both copies. */
async function save(actor:string,input:{actionId:string;placeId:string},part:'hours'|'attributes'|null,act:(m:Awaited<ReturnType<typeof first>>)=>ReturnType<Awaited<ReturnType<typeof first>>['hoursAct']>,write:()=>PromiseLike<Result>):Promise<Result>{
 // A contact that waits goes before: they share the revision. The contact itself looks at that in firstHere.
 if(part&&sealedFirst('places')&&!await (await import('@/lib/contact/first')).settleItem(input.placeId))return {error:{message:'write pending'}};
 if(!areaWasFirst('horarios')){const r=await write();if(!r.error)await renewDirectoryPlace(input.placeId);return r;}
 // The pages show it from the copy of the business.
 const change=part&&areaRead('negocio')?act(await first()):null,r:Result&{value?:unknown}=await writeLed<Result>('horarios',input.placeId,change,write,[]);
 if(r.error)return r;
 if(r.data!==undefined){await renewDirectoryPlace(input.placeId);return r;}
 // It was sent while they waited: when the database did not take it, it says why now, and there is nothing to tell them later.
 if(change&&await wasRefused(input)){await closeUnsaved(actor,{part:part!,placeId:input.placeId,at:Date.now()}).catch(()=>{});return write();}
 const slug=process.env.DIRECTORY_D1_READ==='1'?await (await first()).slugOfPlace(input.placeId):undefined;
 if(slug)await renewDirectoryPage(slug);
 return {data:r.value,error:null};
}
const wasRefused=async(c:{actionId:string;placeId:string})=>(await (await import('@/lib/data-d1/copy')).database())!.prepare("select 1 x from first_actions where area='horarios' and owner=?1 and id=?2 and refused=1").bind(c.placeId.toLowerCase(),c.actionId.toLowerCase()).all().then(r=>r.results.length>0,()=>false);

export const writeHours=(db:Db,actor:string,input:HoursWrite)=>save(actor,input,'hours',m=>m.hoursAct(actor,input),()=>writeArea(['negocio',...too()],()=>db.rpc('dir_owner_place_update',{p_actor:actor,p_member:null,p_input:input})));
export const writeAttributes=(db:Db,actor:string,input:AttributesWrite)=>save(actor,input,'attributes',m=>m.attributesAct(actor,input),()=>writeArea(['negocio',...too()],()=>db.rpc('dir_owner_place_attributes_write',{p_actor:actor,p_member:null,p_input:input})));
export const writeContact=(db:Db,actor:string,input:ContactWrite)=>save(actor,input,null,()=>null,async()=>{
 const usual=()=>writeArea(['negocio',...too()],()=>db.rpc('dir_owner_place_update',{p_actor:actor,p_member:null,p_input:input}));
 return sealedFirst('places')?(await import('./negocio-primero')).contactFirst(actor,input,usual):usual();
});

/** What whoever manages it sees in Mi negocio, with its revision: from the copy, or from the database once it has what D1 saved first. */
export async function readFacts(db:Db,actor:string,placeId:string,name:'dir_owner_place_read'|'dir_owner_place_attributes_read'):Promise<Result>{
 return sealedFirst('places')?(await import('./negocio-primero')).contactNow(actor,placeId,()=>factsOf(db,actor,placeId,name)):factsOf(db,actor,placeId,name);
}
async function factsOf(db:Db,actor:string,placeId:string,name:'dir_owner_place_read'|'dir_owner_place_attributes_read'):Promise<Result>{
 const args={p_actor:actor,p_member:null,p_place:placeId},copied=await businessFromCopy(name,args);if(copied)return copied;
 return !areaWasFirst('horarios')||await settleArea('horarios',[placeId])?db.rpc(name,args):{data:null,error:{message:'write pending'}};
}
