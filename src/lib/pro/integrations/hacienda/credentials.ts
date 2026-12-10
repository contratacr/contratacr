import 'server-only';
import type {createAdminClient} from '@/lib/supabase/admin';
import {readPkcs12,P12Error,type P12Material} from './pkcs12';
import {cedulaFromSubject,credentialStatusView,decryptCredential,decryptCredentialText,encryptCredential,type CredentialEnvironment,type CredentialStatus} from './credentials-crypto';

/**
 * 2026-12-10: each business's own Hacienda credentials (ATV API user/password, .p12 and PIN) per environment, stored
 * encrypted in pro_hacienda_credentials (migration 730) and decrypted only here, on the server, when a document is
 * signed or sent. Replaces the single-emitter PRO_HACIENDA_SANDBOX_* / PRO_HACIENDA_PROD_* env vars and the .p12 read
 * from disk. Never logs, returns or stores a secret in clear.
 */
type Db=ReturnType<typeof createAdminClient>;
export type CredentialsOverview={sandbox:CredentialStatus|null;production:CredentialStatus|null};
export type HaciendaCredentials={username:string;password:string;p12:Buffer;pin:string};
export class CredentialsDbError extends Error{constructor(readonly code:string){super('hacienda credentials db');this.name='CredentialsDbError';}}
async function rpc<T>(db:Db,name:string,args:Record<string,unknown>):Promise<T>{
 const result=await db.rpc(name,args);
 if(result.error)throw new CredentialsDbError((result.error as {code?:string}).code||'db');
 return result.data as T;
}
function overview(rows:unknown):CredentialsOverview{
 const list=Array.isArray(rows)?rows.map(row=>credentialStatusView(row as Record<string,unknown>)).filter((row):row is CredentialStatus=>!!row):[];
 return {sandbox:list.find(row=>row.environment==='sandbox')??null,production:list.find(row=>row.environment==='production')??null};
}
export async function credentialsOverview(db:Db,owner:string){return overview(await rpc<unknown>(db,'pro_hacienda_credentials_status',{p_actor:owner}));}
export async function hasCredentials(db:Db,owner:string,environment:CredentialEnvironment){return !!(await credentialsOverview(db,owner))[environment];}

export type CertificateInfo={subject:string;idNumber:string;expiresAt:string|null};
/** Opens the .p12 with the PIN (existing parser): it must hold a private key and its certificate, not expired. */
export function inspectP12(bytes:Buffer,pin:string):CertificateInfo&{material:P12Material}{
 let material:P12Material;
 try{material=readPkcs12(bytes,pin);}
 catch(error){if(error instanceof P12Error)throw error;throw new P12Error('El archivo no es una llave criptográfica .p12 válida o el PIN no es correcto.');}
 const subject=material.certificate.subject.replace(/\n/g,', ').slice(0,1000),expires=new Date(material.certificate.validTo);
 const expiresAt=Number.isNaN(expires.getTime())?null:expires.toISOString();
 if(expiresAt&&Date.parse(expiresAt)<Date.now())throw new P12Error('La llave criptográfica ya venció. Genere una nueva en el ATV.');
 return {subject,idNumber:cedulaFromSubject(material.certificate.subject),expiresAt,material};
}
export async function saveCredentials(db:Db,owner:string,by:string,input:{environment:CredentialEnvironment;username:string;password:string;p12:Buffer;pin:string}){
 const certificate=inspectP12(input.p12,input.pin),context=(field:'password'|'p12'|'pin')=>({owner,environment:input.environment,field});
 const [passwordEnc,p12Enc,pinEnc]=await Promise.all([encryptCredential(input.password,context('password')),encryptCredential(new Uint8Array(input.p12),context('p12')),encryptCredential(input.pin,context('pin'))]);
 const rows=await rpc<unknown>(db,'pro_hacienda_credentials_save',{p_actor:owner,p_by:by,p_input:{environment:input.environment,username:input.username,passwordEnc,p12Enc,pinEnc,
  certificateSubject:certificate.subject,certificateIdNumber:certificate.idNumber,certificateExpiresAt:certificate.expiresAt}});
 return {credentials:overview(rows),certificate:{idNumber:certificate.idNumber,expiresAt:certificate.expiresAt}};
}
export async function deleteCredentials(db:Db,owner:string,environment:CredentialEnvironment){return overview(await rpc<unknown>(db,'pro_hacienda_credentials_delete',{p_actor:owner,p_environment:environment}));}
/** Decrypted credentials of one business and environment, or null when the business has not entered them. */
export async function loadCredentials(db:Db,owner:string,environment:CredentialEnvironment):Promise<HaciendaCredentials|null>{
 const row=await rpc<{username:string;passwordEnc:string;p12Enc:string;pinEnc:string}|null>(db,'pro_hacienda_credentials_secret',{p_actor:owner,p_environment:environment});
 if(!row)return null;
 const context=(field:'password'|'p12'|'pin')=>({owner,environment,field});
 const [password,p12,pin]=await Promise.all([decryptCredentialText(row.passwordEnc,context('password')),decryptCredential(row.p12Enc,context('p12')),decryptCredentialText(row.pinEnc,context('pin'))]);
 return {username:row.username,password,p12:Buffer.from(p12),pin};
}
