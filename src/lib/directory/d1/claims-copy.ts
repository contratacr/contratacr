import 'server-only';
import {queryArea} from '@/lib/data-d1';
import {textOrder,value} from '@/lib/data-d1/read';
import type {PlaceOfManager,WaitingClaim} from './claims';
import {ACTIVE_MANAGER,uuid} from './private-copy';

// Claims that wait and who manages what, from their private copy in Cloudflare D1 (docs/infra/reclamos-d1.md). Off unless CLAIMS_D1_SYNC,
// CLAIMS_D1_READ, REVIEWS_D1_SYNC (the places and who manages them) and PLACE_D1_SYNC (the brands) are 1. The copy has no RLS: every query below that says something about
// someone carries the person of the session (?1). An error, or an identifier that is not one: the door asks the database.

const TO_REVIEW="status='open' and method in('document_review','hacienda_juridica')";
const ask=async(what:string,sql:string,args:readonly unknown[]=[])=>(await queryArea('reclamos',what,[{sql,args}]))?.[0]??null;
const count=async(what:string,sql:string,args?:readonly unknown[])=>{const r=await ask(what,sql,args);return r&&Number(r[0]!.n);};

/** businessPlaces (business-access.ts) before its order. */
export const placesOfManager=(actor:string)=>ask('own places',`select p.id,p.slug,p.name,p.vertical_id vertical,m.role,p.status from dir_place_managers m join dir_places p on p.id=m.place_id
 where m.user_id=?1 and m.status='active' and p.claim_status='claimed'`,[uuid(actor)]) as Promise<PlaceOfManager[]|null>;

/** openClaims (open-claims.ts): the limit is of claims, before their places. */
export const openClaims=(actor:string)=>ask('own claims',`select p.slug,p.name,c.method from(select * from dir_claim_states where claimant_id=?1 and status in('open','code_sent') order by created_at desc limit 5) c
 join dir_places p on p.id=c.place_id order by c.created_at desc`,[uuid(actor)]) as Promise<WaitingClaim[]|null>;

/** What dir_claim_open looks at first (272): published, that nobody has or is claiming, and not one of theirs. */
export async function placeToClaim(actor:string,slug:string):Promise<{id:string;name:string;free:boolean;mine:number}|null>{
 const p=(await ask('place to claim',`select p.id,p.name,p.status='published' and p.claim_status='unclaimed' and not ${ACTIVE_MANAGER('p.id','?2')} and not exists(select 1 from dir_claim_states c where c.place_id=p.id and c.status in('open','code_sent')) free,
  (select count(*) from dir_claim_states c where c.claimant_id=?2 and c.status in('open','code_sent')) mine from dir_places p where p.slug=?1`,[slug,uuid(actor)]))?.[0];
 return p?{id:String(p.id),name:String(p.name),free:p.free===1,mine:Number(p.mine)}:null;
}

export const claimsSince=(since:string)=>count('claims of a period','select count(*) n from dir_claim_states where created_at>=?1',[value('id',since,'created_at')]);
export const claimsToReview=(before?:string)=>count('claims to review',`select count(*) n from dir_claim_states where ${TO_REVIEW}${before===undefined?'':' and created_at<?1'}`,before===undefined?[]:[value('id',before,'created_at')]);

const QUEUES:Record<string,string>={dir_claim_queue:`dir_claim_states where ${TO_REVIEW}`,dir_admin_brand_claim_queue:'dir_brand_claims_waiting'};
/** True: nobody waits in that queue. Null: not known. */
export async function queueIsEmpty(name:string):Promise<boolean|null>{
 if(!Object.hasOwn(QUEUES,name))return null;
 const n=await count('is a queue empty',`select exists(select 1 from ${QUEUES[name]}) n`);
 return n===null?null:n===0;
}

/** dir_brand_manager_read: dir_brand_snapshot of each active brand that `actor` manages, by name. */
export async function brandsOfManager(actor:unknown):Promise<Record<string,unknown>[]|null>{
 const rows=await ask('own brands',`select b.*,c.wikidata,c.revision,(select count(*) from dir_place_brands x where x.brand_id=b.id) n from dir_brand_managers m join dir_brands b on b.id=m.brand_id left join dir_claimed_brands c on c._k=b._k
  where m.user_id=?1 and m.status='active' and b.status='active'`,[uuid(actor)]);
 // A brand with a manager is a claimed one: if it is not, the database answers.
 if(!rows||rows.some(b=>b.revision===null))return null;
 return rows.sort((x,y)=>textOrder(x.name,y.name)).map(b=>({id:b.id,slug:b.slug,name:b.name,wikidata:b.wikidata,status:b.status,mergedInto:b.merged_into,website:b.website,descriptionEs:b.description_es,
  descriptionEn:b.description_en,claimStatus:b.claim_status,revision:b.revision,branches:b.n}));
}
/** What dir_claim_review looks at (272): it waits for the team, it is of somebody else, and nobody manages the place. */
export const claimToDecide=async(actor:string,id:string)=>((await ask('claim to decide',`select p.name,c.created_at from dir_claim_states c join dir_places p on p.id=c.place_id where c.id=?1 and c.claimant_id<>?2 and c.${TO_REVIEW}
 and not exists(select 1 from dir_place_managers m where m.place_id=c.place_id and m.status='active')`,[uuid(id),uuid(actor)]))?.[0] as {name:string;created_at:string}|undefined)??null;
