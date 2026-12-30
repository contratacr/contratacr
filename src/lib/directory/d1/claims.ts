import 'server-only';
import {areaRead} from '@/lib/data-d1';

// The door to the claims that wait and to who manages what, copied in Cloudflare D1 (docs/infra/reclamos-d1.md). The queries are in
// claims-copy.ts, loaded only when the copy is on. They are for showing: whoever is about to write, or to see something that is not theirs, is
// checked by the database (dir_tool_authorize and the functions of each write), as always.
type Args=Record<string,unknown>;
type Client={rpc(name:string,args?:Args):unknown};
export type PlaceOfManager={id:string;slug:string;name:string;vertical:string;role:'owner'|'manager';status:string};
export type WaitingClaim={slug:string;name:string;method:string};
const copy=<T>(work:(m:typeof import('./claims-copy'))=>Promise<T|null>):Promise<T|null>|null=>areaRead('reclamos')?import('./claims-copy').then(work).catch(()=>null):null;

/** The claimed places that `actor` (from the session) actively manages, unordered, or null: ask the database. */
export const placesOfManagerFromCopy=async(actor:string):Promise<PlaceOfManager[]|null>=>copy(m=>m.placesOfManager(actor));
/** The claims of `actor` (from the session) that wait, newest first, at most 5, or null: ask the database. */
export const openClaimsFromCopy=async(actor:string):Promise<WaitingClaim[]|null>=>copy(m=>m.openClaims(actor));
/** The place of that address and whether `actor` (from the session) may clearly claim it, with how many claims of theirs wait; or null: ask the database. Nothing of who else claimed it. */
export const placeToClaimFromCopy=async(actor:string,slug:string):Promise<{id:string;name:string;free:boolean;mine:number}|null>=>copy(m=>m.placeToClaim(actor,slug));
/** How many claims were opened since then, or null: ask the database. Only a number. */
export const claimsSinceFromCopy=async(since:string):Promise<number|null>=>copy(m=>m.claimsSince(since));
/** How many claims wait for the team, those opened before `before` if it is given, or null: ask the database. Only a number. */
export const claimsToReviewFromCopy=async(before?:string):Promise<number|null>=>copy(m=>m.claimsToReview(before));

/** `db` for reading the two queues of claims: the copy only knows that one is empty. With something in it, the database answers, with its
 * documents and notes. `admin`: the one that getApiAdmin has just verified (role, account not disabled and second step). */
export function readClaimQueues<T extends Client>(admin:{id:string},db:T):Pick<T,'rpc'>{
 if(!admin?.id)throw new Error('claims: administrators only');
 if(!areaRead('reclamos'))return db;
 const rpc=async(name:string,args:Args={})=>await copy(m=>m.queueIsEmpty(name))===true?{data:[],error:null}:await (db.rpc(name,args) as PromiseLike<unknown>);
 return {rpc} as unknown as Pick<T,'rpc'>;
}
/** `db` for reading the brands of whoever manages one (dir_brand_manager_read): the same `db` while the copy is off. */
export function readOwnBrands<T extends Client>(db:T):Pick<T,'rpc'>{
 if(!areaRead('reclamos'))return db;
 const rpc=async(name:string,args:Args={})=>{
  const data=name==='dir_brand_manager_read'?await copy(m=>m.brandsOfManager(args.p_actor)):null;
  return data?{data,error:null}:await (db.rpc(name,args) as PromiseLike<unknown>);
 };
 return {rpc} as unknown as Pick<T,'rpc'>;
}
/** A claim that the team may clearly decide, or null: ask the database. Not one of `actor` (from getApiAdmin), nor one that takes the place away from somebody. */
export const claimToDecideFromCopy=async(actor:string,id:string):Promise<{name:string;created_at:string}|null>=>copy(m=>m.claimToDecide(actor,id));
