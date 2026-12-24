import 'server-only';
import {areaRead} from '@/lib/data-d1';

// The door to the saved lists and saved listings copied in Cloudflare D1. The queries and their permissions are in saved-copy.ts,
// loaded only when the copy is on: every route that shows them carries this file.
type Args=Record<string,unknown>;

/** `db` for reading what people saved: the same `db` while the copy is off. The person of `p_actor` must come from the session,
 * never from the browser. What decides a write keeps using `db`. */
export function readSaved<T extends {rpc(name:string,args?:Args):unknown}>(db:T):Pick<T,'rpc'>{
 if(!areaRead('guardados'))return db;
 const rpc=async(name:string,args:Args={})=>{
  const data=await import('./saved-copy').then(m=>m.savedFromCopy(name,args)).catch(()=>undefined);
  return data===undefined?await (db.rpc(name,args) as PromiseLike<unknown>):{data,error:null};
 };
 return {rpc} as unknown as Pick<T,'rpc'>;
}

export type SavedListingRow={id:string;public_code:string;title:string;vertical:string;price_minor:number;currency:string;status:string;moderation_status:string;expires_at:string|null};
/** The last 100 listings that a person saved, newest first, or null: ask the database. `actor` comes from the session; the
 * caller drops those that are no longer public. */
export const savedListingsFromCopy=async(actor:string):Promise<SavedListingRow[]|null>=>areaRead('guardados')?import('./saved-copy').then(m=>m.savedListingsFromCopy(actor)).catch(()=>null):null;
