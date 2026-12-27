import 'server-only';
import {areaRead} from '@/lib/data-d1';
import type {OnlineRow} from '../price-compare';

// The door to the price comparator (/precios, its entry in the menu and the assistant), copied in Cloudflare D1 (docs/infra/comparador-d1.md; off by
// default). The queries are in comparator-copy.ts, loaded only when the copy is on. Only what anyone may see: it takes no person, and it never writes.
type Args=Record<string,unknown>;
type Answer={data:unknown;error:{code?:string}|null};
type Client={rpc(name:string,args?:Args):unknown};
const copy=()=>areaRead('comparador')?import('./comparator-copy').catch(()=>null):null;

/** `db` for public_price_search, public_price_overview, public_price_compare and public_price_history: the same `db` while the copy is off. */
export function readComparator<T extends Client>(db:T):{rpc(name:string,args:Args):PromiseLike<Answer>}{
 const ask=(name:string,args:Args)=>db.rpc(name,args) as PromiseLike<Answer>;
 return {rpc:async(name,args)=>{const m=await copy();return m?m.readerFromCopy(name,args,()=>ask(name,args)):ask(name,args);}};
}
/** What the stores publish on their websites now, of these products or of every one in the catalogue (null). `ask`: the database; `whole` false: it could not read all of it. */
export async function storeOffers(slugs:string[]|null,catalogued:boolean,ask:()=>Promise<{rows:OnlineRow[];whole:boolean}>):Promise<OnlineRow[]>{
 const m=await copy();return m?m.offersFromCopy(slugs,catalogued,ask):(await ask()).rows;
}
export type ListedItem={slug:string;name:string;presentation:string|null;kind:string};
/** The products of «Mi lista» that may be shown. */
export async function listedItems(slugs:string[],ask:()=>PromiseLike<{data:ListedItem[]|null;error:{code?:string}|null}>):Promise<{data:ListedItem[]|null;error:{code?:string}|null}>{
 const m=await copy();return m?m.itemsFromCopy(slugs,ask):ask();
}
/** Whether there is something to compare, for the menus. An answer that is kept for everybody. `ask` throws when the database does not know. */
export async function somethingToCompare(ask:()=>Promise<boolean>):Promise<boolean>{
 const m=await copy();return m?m.comparableFromCopy(ask):ask();
}
