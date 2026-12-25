import 'server-only';
import {areaRead} from '@/lib/data-d1';
import type {FoundPlace,LookupRow,NamedPlace,PhoneRow} from './business-copy';

// The door to the data of a business (contact, address, hours, details) copied in Cloudflare D1. The queries and their permissions are
// in business-copy.ts, loaded only when the copy is on: every route that shows them carries this file.
type Args=Record<string,unknown>;

/** The answer of one function, or null: ask the database. The person of `p_actor` must come from the session. */
export async function businessFromCopy(name:string,args:Args):Promise<{data:unknown;error:null}|null>{
 if(!areaRead('negocio'))return null;
 const data=await import('./business-copy').then(m=>m.businessAnswerFromCopy(name,args)).catch(()=>undefined);
 return data===undefined?null:{data,error:null};
}
/** `db` for those same functions: the same `db` while the copy is off. What decides a write keeps using `db`. */
export function readBusiness<T extends {rpc(name:string,args?:Args):unknown}>(db:T):Pick<T,'rpc'>{
 if(!areaRead('negocio'))return db;
 const rpc=async(name:string,args:Args={})=>await businessFromCopy(name,args)??await (db.rpc(name,args) as PromiseLike<unknown>);
 return {rpc} as unknown as Pick<T,'rpc'>;
}
/** Published places whose name has every one of these words (normalised), or null. For anyone. */
export const lookupFromCopy=async(o:{words:string[];province?:string;canton?:string;/** The only health kinds shown; null: all. */healthKinds:readonly string[]|null;limit:number}):Promise<LookupRow[]|null>=>
 areaRead('negocio')?import('./business-copy').then(m=>m.lookupFromCopy(o)).catch(()=>null):null;
/** The published places whose normalised name has every one of these words, each written in any of its ways: up to `limit` with their brands, and how
 * many there are, or null. For anyone. */
export const namedFromCopy=async(words:string[][],limit:number):Promise<{total:number;rows:NamedPlace[]}|null>=>areaRead('negocio')?import('./business-copy').then(m=>m.namedFromCopy(words,limit)).catch(()=>null):null;
/** The places, in any state, whose name has these words in this order, or null. Only for the team: the caller has checked it. */
export const staffSearchFromCopy=async(q:string,limit:number):Promise<FoundPlace[]|null>=>areaRead('negocio')?import('./business-copy').then(m=>m.staffSearchFromCopy(q,limit)).catch(()=>null):null;
/** How many published places have a phone, and those whose phone is `wrong`, or null. Only for the team: the caller has checked it. */
export const phonesFromCopy=async(wrong:(phone:string)=>boolean):Promise<{total:number;rows:PhoneRow[]}|null>=>areaRead('negocio')?import('./business-copy').then(m=>m.phonesFromCopy(wrong)).catch(()=>null):null;
