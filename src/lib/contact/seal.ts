// What a contact says, encrypted before it is saved (docs/infra/datos-de-contacto.md). The key is a secret of the Worker: whoever has only the database, or a copy of it, reads nothing.
// Server only; without that marker, like data-d1, because the job of every minute (cloudflare-worker.js) also carries it.
// CONTACT_KEYS="name:base64 name:base64": 32 bytes each. The last one seals; all of them open, so that a key can be changed without losing anything.
export type Contact={phone:string|null;email:string|null;/** Only of a professional profile: the number for calls, when it is another one. */call?:string|null};
/** What a contact is of. `request`, `job` and `offer`: a publication. `account`: a person. `professional`: a professional profile. `quote`: what a professional wrote of their client in one. */
export type Kind='request'|'job'|'offer'|'account'|'professional'|'quote';
/** The row of contact_state of each kind: those of requests came first and have no kind in their name. */
export const stateKey=(kind:Kind,name:'mode'|'fresh'|'trust'|'pass'|'done')=>kind==='request'?name:`${name}:${kind}`;
export type Keys={last:string;all:Map<string,Uint8Array<ArrayBuffer>>};
const b64=(b:Uint8Array)=>btoa(String.fromCharCode(...b)),bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));

/** Null when they are missing or any is wrong: then nothing is saved or opened here. */
export function keysOf(text:unknown):Keys|null{
 if(typeof text!=='string'||!text.trim())return null;
 const all=new Map<string,Uint8Array<ArrayBuffer>>();let last='';
 for(const pair of text.trim().split(/\s+/)){
  const m=/^([a-z0-9]{1,16}):([A-Za-z0-9+/]{43}=)$/.exec(pair);if(!m||all.has(m[1]!))return null;
  all.set(last=m[1]!,bytes(m[2]!));
 }
 return{last,all};
}
const asKey=(raw:Uint8Array<ArrayBuffer>,what:'encrypt'|'decrypt')=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,[what]);
/** Whose it is goes in the seal: a row moved to another request, or to another person, does not open. */
const mark=(kind:string,item:string,owner:string)=>new TextEncoder().encode(JSON.stringify([kind,item,owner]));

/** Any text of `owner`, sealed as a contact is. Also what somebody saved with contact details in it (first.ts). */
export async function sealText(keys:Keys,kind:string,item:string,owner:string,text:string):Promise<{key:string;sealed:string}>{
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const out=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:mark(kind,item,owner)},await asKey(keys.all.get(keys.last)!,'encrypt'),new TextEncoder().encode(text)));
 let said='';for(let i=0;i<out.length;i+=8192)said+=String.fromCharCode(...out.subarray(i,i+8192));
 return{key:keys.last,sealed:`${b64(iv)}.${btoa(said)}`};
}
export async function openText(keys:Keys,kind:string,item:string,owner:string,key:string,sealed:string):Promise<string>{
 const raw=keys.all.get(key),[iv,said]=sealed.split('.');if(!raw||!iv||!said)throw new Error('unknown key');
 return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv),additionalData:mark(kind,item,owner)},await asKey(raw,'decrypt'),bytes(said)));
}
export const seal=(keys:Keys,kind:string,item:string,owner:string,contact:Contact)=>sealText(keys,kind,item,owner,JSON.stringify([contact.phone,contact.email,...contact.call==null?[]:[contact.call]]));
export async function open(keys:Keys,kind:string,item:string,owner:string,key:string,sealed:string):Promise<Contact>{
 const [phone,email,call]=JSON.parse(await openText(keys,kind,item,owner,key,sealed)) as [string|null,string|null,string?];
 return call===undefined?{phone,email}:{phone,email,call};
}
