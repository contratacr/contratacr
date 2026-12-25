import type {Safe} from './traer';

// The two keys that only the Worker has: `pepper` for the HMAC of session keys, `vault` (32 bytes) for the secrets of the second factor.
const utf8=(s:string)=>new TextEncoder().encode(s);
export const base64Url=(b:Uint8Array)=>btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export const fromBase64Url=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
export type Keys=Safe&{/** The key that a session of Supabase gets here: always the same, so two tabs at once end with the same one. */adopted:(session:string)=>Promise<string>;fresh:()=>string};

export async function openKeys(pepper:string,vault:string):Promise<Keys>{
 const v=fromBase64Url(vault);if(pepper.length<32||v.length!==32)throw new Error('accounts: keys');
 const mac=await crypto.subtle.importKey('raw',utf8(pepper),{name:'HMAC',hash:'SHA-256'},false,['sign']),aes=await crypto.subtle.importKey('raw',v,'AES-GCM',false,['encrypt','decrypt']);
 const sign=async(s:string)=>base64Url(new Uint8Array(await crypto.subtle.sign('HMAC',mac,utf8(s))));
 return {seal:key=>sign(`key:${key}`),adopted:session=>sign(`adopted:${session}`),fresh:()=>base64Url(crypto.getRandomValues(new Uint8Array(32))),
  // The row is part of what is authenticated: a secret copied to another row does not open.
  async hide(id,secret){const iv=crypto.getRandomValues(new Uint8Array(12));return `${base64Url(iv)}.${base64Url(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf8(id)},aes,utf8(secret))))}`;},
  async show(id,hidden){const [iv,data]=hidden.split('.');return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:fromBase64Url(iv!),additionalData:utf8(id)},aes,fromBase64Url(data!)));}};
}
