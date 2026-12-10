/**
 * 2026-12-10 (owner decision: Pro sends electronic invoices DIRECTLY to Hacienda for each business): encryption at
 * rest of each business's ATV API password, «llave criptográfica» (.p12) and PIN.
 * AES-256-GCM through Web Crypto (works on Cloudflare Workers and Node). The key is server-only:
 * PRO_HACIENDA_CREDENTIALS_KEY = 32 random bytes in base64 (`openssl rand -base64 32`).
 * Envelope (text): `v1.<iv base64url, 12 bytes>.<ciphertext+tag base64url>`. The additional authenticated data binds
 * every ciphertext to its owner, environment and field, so a value cannot be moved to another business, environment
 * or column. Nothing here logs or returns a secret; no 'server-only' import so the unit spec can exercise it.
 */
export const CREDENTIALS_KEY_ENV='PRO_HACIENDA_CREDENTIALS_KEY';
export const ENVELOPE_PATTERN=/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/;
export type CredentialEnvironment='sandbox'|'production';
export type CredentialField='password'|'p12'|'pin';
export class CredentialsKeyMissing extends Error{constructor(){super('Hacienda credentials key missing or invalid');this.name='CredentialsKeyMissing';}}
export class CredentialsDecryptError extends Error{constructor(){super('Hacienda credentials could not be decrypted');this.name='CredentialsDecryptError';}}

const b64url=(bytes:Uint8Array)=>{let s='';for(const byte of bytes)s+=String.fromCharCode(byte);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
const fromB64=(text:string)=>{const normal=text.replace(/-/g,'+').replace(/_/g,'/'),padded=normal+'='.repeat((4-normal.length%4)%4),bin=atob(padded),out=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);return out;};
/** Raw key bytes from the env value, or null unless it is base64 of exactly 32 bytes. */
export function credentialsKeyBytes(value:string|undefined|null):Uint8Array|null{
 const text=(value??'').trim();if(!text||!/^[A-Za-z0-9+/_-]+={0,2}$/.test(text))return null;
 try{const bytes=fromB64(text.replace(/=+$/,''));return bytes.length===32?bytes:null;}catch{return null;}
}
export const credentialsKeyPresent=(env:Record<string,string|undefined>=process.env)=>credentialsKeyBytes(env[CREDENTIALS_KEY_ENV])!==null;
async function importKey(raw:Uint8Array){return globalThis.crypto.subtle.importKey('raw',raw as BufferSource,{name:'AES-GCM'},false,['encrypt','decrypt']);}
const aad=(owner:string,environment:CredentialEnvironment,field:CredentialField)=>new TextEncoder().encode(`ccr-hacienda-credentials:v1|${owner}|${environment}|${field}`);
/** Encrypts bytes or text. Throws CredentialsKeyMissing when the server key is absent or malformed. */
export async function encryptCredential(plain:Uint8Array|string,context:{owner:string;environment:CredentialEnvironment;field:CredentialField},keyValue:string|undefined=process.env[CREDENTIALS_KEY_ENV]):Promise<string>{
 const raw=credentialsKeyBytes(keyValue);if(!raw)throw new CredentialsKeyMissing();
 const iv=globalThis.crypto.getRandomValues(new Uint8Array(12)),data=typeof plain==='string'?new TextEncoder().encode(plain):plain;
 const sealed=new Uint8Array(await globalThis.crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(context.owner,context.environment,context.field),tagLength:128},await importKey(raw),data as BufferSource));
 return `v1.${b64url(iv)}.${b64url(sealed)}`;
}
/** Decrypts an envelope to bytes. Any tampering, other owner/environment/field or wrong key → CredentialsDecryptError. */
export async function decryptCredential(envelope:string,context:{owner:string;environment:CredentialEnvironment;field:CredentialField},keyValue:string|undefined=process.env[CREDENTIALS_KEY_ENV]):Promise<Uint8Array>{
 const raw=credentialsKeyBytes(keyValue);if(!raw)throw new CredentialsKeyMissing();
 if(!ENVELOPE_PATTERN.test(envelope))throw new CredentialsDecryptError();
 const [,ivText,sealedText]=envelope.split('.');
 try{return new Uint8Array(await globalThis.crypto.subtle.decrypt({name:'AES-GCM',iv:fromB64(ivText!) as BufferSource,additionalData:aad(context.owner,context.environment,context.field),tagLength:128},await importKey(raw),fromB64(sealedText!) as BufferSource));}
 catch{throw new CredentialsDecryptError();}
}
export const decryptCredentialText=async(envelope:string,context:{owner:string;environment:CredentialEnvironment;field:CredentialField},keyValue?:string)=>new TextDecoder().decode(await decryptCredential(envelope,context,keyValue??process.env[CREDENTIALS_KEY_ENV]));

/** What the screens may see of one environment's credentials: never a username, password, .p12 or PIN. */
export type CredentialStatus={environment:CredentialEnvironment;configured:true;certificateIdNumber:string;certificateSubject:string;certificateExpiresAt:string|null;updatedAt:string;createdAt:string};
const STATUS_KEYS=['environment','certificateIdNumber','certificateSubject','certificateExpiresAt','updatedAt','createdAt'] as const;
/** Whitelist mapper (the SQL status read already omits secrets; this keeps the API answer safe even if a row had more). */
export function credentialStatusView(row:Record<string,unknown>|null|undefined):CredentialStatus|null{
 if(!row||(row.environment!=='sandbox'&&row.environment!=='production'))return null;
 const pick=Object.fromEntries(STATUS_KEYS.map(key=>[key,row[key]===undefined||row[key]===null?null:String(row[key])]));
 return {environment:row.environment,configured:true,certificateIdNumber:String(pick.certificateIdNumber??''),certificateSubject:String(pick.certificateSubject??''),certificateExpiresAt:pick.certificateExpiresAt,updatedAt:String(pick.updatedAt??''),createdAt:String(pick.createdAt??'')};
}
/** Cédula digits from a Costa Rica signing certificate subject (serialNumber=CPJ-3-101-123456 / CPF-01-0234-0567 / NITE…). */
export function cedulaFromSubject(subject:string){
 const serial=/(?:^|[\n,/]\s*)serialNumber\s*=\s*([^\n,/]+)/i.exec(subject)?.[1]??'';
 // Personas físicas: CPF-01-0234-0567 → 0102340567 → 102340567 (the 9-digit cédula of the emisor settings).
 let digits=serial.replace(/\D/g,'');if(digits.length===10&&digits.startsWith('0'))digits=digits.slice(1);
 return digits.length>=9&&digits.length<=12?digits:'';
}
/** 3101123456 → 3-101-123456 · 102340567 → 1-0234-0567 · other lengths unchanged. */
export function formatCedula(digits:string){
 if(/^\d{10}$/.test(digits))return `${digits[0]}-${digits.slice(1,4)}-${digits.slice(4)}`;
 if(/^\d{9}$/.test(digits))return `${digits[0]}-${digits.slice(1,5)}-${digits.slice(5)}`;
 return digits;
}
