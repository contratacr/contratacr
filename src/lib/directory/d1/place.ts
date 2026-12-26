import 'server-only';
import {areaRead} from '@/lib/data-d1';
import type {PartName,PlaceParts} from './place-copy';
export type {PlaceParts};

// The door to the rest of the page of a place (photos, brand, menu, events, offers…) copied in Cloudflare D1. The queries and their
// permissions are in place-copy.ts, loaded only when the copy is on: every route that shows them carries this file.
type Args=Record<string,unknown>;

/** Several blocks of one page in a single question. Null when the copy is off; it resolves to null when the copy does not answer:
 * ask the database for each one. */
export const placeParts=<K extends PartName>(slug:string,parts:readonly K[]):Promise<Pick<PlaceParts,K>|null>|null=>areaRead('ficha')
 ?import('./place-copy').then(m=>m.placePartsFromCopy(slug,parts)).catch(()=>null):null;

/** The answer of one public function, or null: ask the database. Only what anyone may see: it takes no person. */
export async function placeFromCopy(name:string,args:Args):Promise<{data:unknown;error:null}|null>{
 if(!areaRead('ficha'))return null;
 const data=await import('./place-copy').then(m=>m.placeAnswerFromCopy(name,args)).catch(()=>undefined);
 return data===undefined?null:{data,error:null};
}
/** `db` for those same functions: the same `db` while the copy is off. What decides a write keeps using `db`. */
export function readPlace<T extends {rpc(name:string,args?:Args):unknown}>(db:T):Pick<T,'rpc'>{
 if(!areaRead('ficha'))return db;
 const rpc=async(name:string,args:Args={})=>await placeFromCopy(name,args)??await (db.rpc(name,args) as PromiseLike<unknown>);
 return {rpc} as unknown as Pick<T,'rpc'>;
}
/** The last 12 photos that a person uploaded, whatever their review says, or null. `actor` comes from the session. */
export const photosByFromCopy=async(actor:string)=>areaRead('ficha')?import('./place-copy').then(m=>m.photosByFromCopy(actor)).catch(()=>null):null;
