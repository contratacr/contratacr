import 'server-only';
import {areaRead} from '@/lib/data-d1';
import type {PlaceInboxThread} from '../place-messages';

// The door to the table reservations and the conversations with a business copied in Cloudflare D1 (docs/infra/contactos-d1.md). The queries and
// their permissions are in contacts-copy.ts, loaded only when the copy is on: the layout of every page carries this file.
type Args=Record<string,unknown>;
type Client={rpc(name:string,args?:Args):unknown};
/** `db` for reading them: the same `db` while the copy is off. The person of `p_actor` must come from the session. */
export function readContacts<T extends Client>(db:T):Pick<T,'rpc'>{
 if(!areaRead('contactos'))return db;
 const rpc=async(name:string,args:Args={})=>{
  const data=await import('./contacts-copy').then(m=>m.contactsAnswerFromCopy(name,args)).catch(()=>undefined);
  return data===undefined?await (db.rpc(name,args) as PromiseLike<unknown>):{data,error:null};
 };
 return {rpc} as unknown as Pick<T,'rpc'>;
}
/** Conversations with something unread for `actor` (from the session), as customer and as manager, or null: ask the database. */
export const unreadThreadsFromCopy=async(actor:string):Promise<number|null>=>areaRead('contactos')?import('./contacts-copy').then(m=>m.unreadThreadsFromCopy(actor)).catch(()=>null):null;
/** Every conversation with a business of `actor` (from the session), with the stored address of each logo, or null: ask the database. */
export const inboxFromCopy=async(actor:string):Promise<PlaceInboxThread[]|null>=>areaRead('contactos')?import('./contacts-copy').then(m=>m.inboxFromCopy(actor)).catch(()=>null):null;
