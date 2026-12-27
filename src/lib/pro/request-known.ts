import type {User} from '@supabase/supabase-js';
import {headers} from 'next/headers';
import type {ProPermission} from './permission-answer';
import {PRO_WS_HEADERS,proKnownSignature,sameSignature} from './workspace-gate';

// What the middleware already asked about the account of THIS request (request-gate.ts, docs/infra/pro-permiso-una-pregunta.md, section 9). The header is removed from every
// request that comes in and is believed only with the signature of the gate. Used once, soon, and only for the account the route confirmed on its own with the accounts server.
const SOON_MS=10_000;
type Known={at:number;person:string;known:ProPermission};
type RequestHeaders=Awaited<ReturnType<typeof headers>>;
/** Each request has its own headers object: nothing passes from one to another. */
const used=new WeakSet<RequestHeaders>(),confirmed=new WeakMap<RequestHeaders,User>();

async function read():Promise<{of:RequestHeaders;said:Known}|null>{
 try{
  const of=await headers(),[text,signature]=(of.get(PRO_WS_HEADERS.known)??'').split('.');
  if(!text||!signature||!sameSignature(await proKnownSignature(text),signature))return null;
  const said=JSON.parse(atob(text)) as Known,age=Date.now()-said.at;
  return age>=0&&age<SOON_MS?{of,said}:null;
 }catch{return null;}
}
/** Once: whoever asks again in the same request, after changing something, asks the database. */
export async function permissionOfThisRequest(account:string):Promise<ProPermission|null>{
 const mine=await read();if(!mine||mine.said.known.account!==account||used.has(mine.of))return null;
 used.add(mine.of);return mine.said.known;
}
/** The accounts server has just said who this is, in this request. */
export async function rememberPerson(user:User):Promise<void>{
 const mine=await read();if(mine&&mine.said.person===user.id)confirmed.set(mine.of,user);
}
/** That person, for the check of the team a moment later. Null: ask. */
export async function personOfThisRequest():Promise<User|null>{
 const mine=await read();return mine?confirmed.get(mine.of)??null:null;
}
