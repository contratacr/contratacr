import type {D1Database} from '../directory/d1/read';
import {base64Url,fromBase64Url,openKeys,type Keys} from './llaves';
import type {SigningKey,Social} from './base';

// The secrets of the accounts, in one value of the Worker, ACCOUNTS_KEYS, because a Worker has room for few (128). JSON:
//  pepper, vault   the two keys of llaves.ts                      sign     private ES256 JWK, with its kid: the same one that was imported in Supabase
//  accept          public keys of tokens that are still going around, if any
//  google          {client, audiences[], secret}                  apple    {client, audiences[], team, key, p8}
//  resend          key of the service that sends the codes. Without it the accounts do not start: any other way of sending keeps a copy of the code
export type AccountsEnv={ACCOUNTS_D1?:string;CUENTAS_D1?:D1Database;ACCOUNTS_KEYS?:string;NEXT_PUBLIC_SUPABASE_URL?:string;NEXT_PUBLIC_APP_URL?:string;SUPABASE_SERVICE_ROLE_KEY?:string;/** Origins, between spaces, that may also receive whoever signs in. */ACCOUNTS_ORIGINS?:string;/** Where the provider comes back to, if it is not `<site>/api/cuentas/v1`. */ACCOUNTS_HERE?:string};
type Written={pepper:string;vault:string;sign:SigningKey;accept?:SigningKey[];google?:{client:string;audiences?:string[];secret?:string};apple?:{client:string;audiences?:string[];team?:string;key?:string;p8?:string};resend:string};
export type Secrets={keys:Keys;written:Written};

// Kept once it is ready, never while it is being made: a request of a Worker cannot wait for the work of another.
let kept:{text:string;secrets:Secrets}|null=null;
export async function secretsOf(env:AccountsEnv):Promise<Secrets>{
 const text=env.ACCOUNTS_KEYS??'';
 if(kept?.text===text)return kept.secrets;
 const w=JSON.parse(text) as Written;
 if(w.sign?.kty!=='EC'||w.sign.crv!=='P-256'||!w.sign.d||!w.sign.kid)throw new Error('accounts: signing key');
 if(typeof w.resend!=='string'||!w.resend)throw new Error('accounts: mail key');
 const secrets={keys:await openKeys(w.pepper,w.vault),written:w};
 kept={text,secrets};return secrets;
}

type Jwks={at:number;keys:SigningKey[]};
const known=new Map<string,Jwks>();
const WHERE={
 google:{jwks:'https://www.googleapis.com/oauth2/v3/certs',issuers:['https://accounts.google.com','accounts.google.com'],authorize:'https://accounts.google.com/o/oauth2/v2/auth',token:'https://oauth2.googleapis.com/token',scope:'openid email profile'},
 apple:{jwks:'https://appleid.apple.com/auth/keys',issuers:['https://appleid.apple.com'],authorize:'https://appleid.apple.com/auth/authorize',token:'https://appleid.apple.com/auth/token',scope:'name email'},
} as const;
/** The public keys of the provider, for an hour; an old set is better than none if it does not answer. */
async function keysAt(url:string,fetcher:typeof fetch,now:number):Promise<SigningKey[]>{
 const k=known.get(url);if(k&&now-k.at<3_600_000)return k.keys;
 try{
  const r=await fetcher(url,{signal:AbortSignal.timeout(4_000)});if(!r.ok)throw new Error('keys');
  const {keys}=await r.json() as {keys:SigningKey[]};known.set(url,{at:now,keys});return keys;
 }catch(e){if(k&&now-k.at<86_400_000)return k.keys;throw e;}
}
export async function socialOf(s:Secrets,name:string,fetcher:typeof fetch,now:number):Promise<Social|null>{
 if(name!=='google'&&name!=='apple')return null;
 const w=s.written[name];if(!w?.client)return null;
 const {jwks,...at}=WHERE[name];
 return {...at,client:w.client,audiences:[w.client,...w.audiences??[]],keys:await keysAt(jwks,fetcher,now),secret:name==='google'?async()=>s.written.google!.secret??'':t=>appleSecret(s.written.apple!,t)};
}
/** Apple asks for a signed note instead of a password: made each time, so none expires in six months. */
async function appleSecret(a:NonNullable<Written['apple']>,now:number):Promise<string>{
 const part=(v:unknown)=>base64Url(new TextEncoder().encode(JSON.stringify(v))),at=Math.floor(now/1000);
 const body=`${part({alg:'ES256',kid:a.key})}.${part({iss:a.team,iat:at,exp:at+300,aud:'https://appleid.apple.com',sub:a.client})}`;
 const k=await crypto.subtle.importKey('pkcs8',fromBase64Url((a.p8??'').replace(/-----[^-]+-----|\s/g,'').replace(/=+$/,'')),{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 return `${body}.${base64Url(new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},k,new TextEncoder().encode(body))))}`;
}
