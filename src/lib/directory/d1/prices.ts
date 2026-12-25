import 'server-only';
import {areaRead} from '@/lib/data-d1';

// The door to the prices of a place, the national ones and the queue of price reports, copied in Cloudflare D1 (docs/infra/precios-d1.md; off by
// default). The queries are in prices-copy.ts, loaded only when the copy is on. What decides a write keeps asking the database.
type Args=Record<string,unknown>;
type Client={rpc(name:string,args?:Args):unknown};

/** The answer of public_price_current, or null: ask the database. Only what anyone may see: it takes no person. */
export async function pricesFromCopy(name:string,args:Args):Promise<{data:unknown;error:null}|null>{
 if(name!=='public_price_current'||!areaRead('precios'))return null;
 const data=await import('./prices-copy').then(m=>m.currentPrices(args)).catch(()=>undefined);
 return data===undefined?null:{data,error:null};
}
/** For the entry points to the prices (price-availability-server.ts), or null: ask the database. Answers that are kept for everybody. */
export const pricedInTwoPlaces=async():Promise<boolean|null>=>areaRead('precios')?import('./prices-copy').then(m=>m.pricedInTwoPlaces()).then(r=>r??null).catch(()=>null):null;
export const pricedPlacesFromCopy=async(vertical:string,enough:number):Promise<number|null>=>areaRead('precios')?import('./prices-copy').then(m=>m.pricedPlaces(vertical,enough)).then(r=>r??null).catch(()=>null):null;
/** `db` for that same function: the same `db` while the copy is off. */
export function readPrices<T extends Client>(db:T):Pick<T,'rpc'>{
 if(!areaRead('precios'))return db;
 const rpc=async(name:string,args:Args={})=>await pricesFromCopy(name,args)??await (db.rpc(name,args) as PromiseLike<unknown>);
 return {rpc} as unknown as Pick<T,'rpc'>;
}
/** `db` for reading the price reports (dir_admin_price_queue). `admin`: the one that getApiAdmin has just verified (role, account not disabled
 * and second step), never an id of the browser. */
export function readPriceQueue<T extends Client>(admin:{id:string},db:T):Pick<T,'rpc'>{
 if(!admin?.id)throw new Error('price queue: administrators only');
 if(!areaRead('precios'))return db;
 const rpc=async(name:string,args:Args={})=>{
  const data=name==='dir_admin_price_queue'?await import('./prices-copy').then(m=>m.priceReports(args)).catch(()=>undefined):undefined;
  return data===undefined?await (db.rpc(name,args) as PromiseLike<unknown>):{data,error:null};
 };
 return {rpc} as unknown as Pick<T,'rpc'>;
}
