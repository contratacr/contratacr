import 'server-only';
import {areaRead} from '@/lib/data-d1';
import type {PlaceRequestRows} from '../place-request';

// The door to the queues of the team copied in Cloudflare D1 (docs/infra/colas-d1.md). The queries are in queues-copy.ts, loaded only when the
// copy is on. What people write in a report is here: every call brings the administrator that getApiAdmin has just verified (role, account
// not disabled and second step), never an id of the browser.
type Args=Record<string,unknown>;
type Admin={id:string};
export type ReportToResolve={name:string;status:string;revision:number};
const verified=(admin:Admin|null|undefined)=>{if(!admin?.id)throw new Error('queues: administrators only');};

/** `db` for reading the queues: the same `db` while the copy is off. What decides keeps using `db`. */
export function readQueues<T extends {rpc(name:string,args?:Args):unknown}>(admin:Admin,db:T):Pick<T,'rpc'>{
 verified(admin);
 if(!areaRead('colas'))return db;
 const rpc=async(name:string,args:Args={})=>{
  const data=await import('./queues-copy').then(m=>m.queueFromCopy(name,args)).catch(()=>undefined);
  return data===undefined?await (db.rpc(name,args) as PromiseLike<unknown>):{data,error:null};
 };
 return {rpc} as unknown as Pick<T,'rpc'>;
}
/** The drafts that people asked to add and who asked, or null: ask the database. */
export async function placeRequestsFromCopy(admin:Admin):Promise<PlaceRequestRows|null>{
 verified(admin);
 return areaRead('colas')?import('./queues-copy').then(m=>m.placeRequestsFromCopy()).catch(()=>null):null;
}
/** An open report and the place it is about, as they are now, or null: ask the database (docs/infra/equipo-primero-d1.md). */
export async function reportToResolveFromCopy(admin:Admin,id:string):Promise<ReportToResolve|null>{
 verified(admin);
 return areaRead('colas')?import('./queues-copy').then(m=>m.reportToResolve(id)).catch(()=>null):null;
}
