import type {D1Database} from '../directory/d1/read';
import {fromBase64Url} from './llaves';

// Google and Apple (docs/infra/cuentas-d1.md). NOT CONNECTED. First, that what they send is theirs and for us; then, whose account it is.
export type Claims={sub:string;email:string|null;/** The provider says that this e-mail is of this person. */verified:boolean};
export type Provider={issuers:readonly string[];/** Ours, one for the site and one for each application. */audiences:readonly string[];keys:readonly (JsonWebKey&{kid?:string})[]};
const CHECK={RS256:{import:{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},verify:{name:'RSASSA-PKCS1-v1_5'}},ES256:{import:{name:'ECDSA',namedCurve:'P-256'},verify:{name:'ECDSA',hash:'SHA-256'}}} as const;
/** Null for anything that is not perfect. `nonce`: what we gave before going; the provider answers it as it is, or its SHA-256 (the applications). */
export async function readIdToken(token:string,p:Provider,nonce:string|null,now=Date.now()):Promise<Claims|null>{
 try{
  const [h,b,s,...more]=token.split('.');if(!h||!b||!s||more.length)return null;
  const json=(x:string)=>JSON.parse(new TextDecoder().decode(fromBase64Url(x))) as Record<string,unknown>,head=json(h),c=json(b);
  const how=Object.hasOwn(CHECK,String(head.alg))?CHECK[head.alg as keyof typeof CHECK]:null,key=p.keys.find(k=>k.kid&&k.kid===head.kid);if(!how||!key)return null;
  const {kty,crv,x,y,n,e}=key,k=await crypto.subtle.importKey('jwk',{kty,crv,x,y,n,e},how.import,false,['verify']);
  if(!await crypto.subtle.verify(how.verify,k,fromBase64Url(s),new TextEncoder().encode(`${h}.${b}`)))return null;
  const aud=[c.aud].flat();
  if(!p.issuers.includes(String(c.iss))||aud.length!==1||!p.audiences.includes(String(aud[0]))||typeof c.exp!=='number'||c.exp*1000<=now||typeof c.iat!=='number'||c.iat*1000>now+60_000||typeof c.sub!=='string'||!c.sub)return null;
  if(nonce!==null){const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(nonce)))].map(x=>x.toString(16).padStart(2,'0')).join('');if(c.nonce!==nonce&&c.nonce!==hash)return null;}
  else if(c.nonce!==undefined)return null;
  return {sub:c.sub,email:typeof c.email==='string'&&c.email?c.email.toLowerCase():null,verified:c.email_verified===true||c.email_verified==='true'};
 }catch{return null;}
}

export type Whose={how:'known'|'link'|/** Somebody signed up with this e-mail and never showed that it was theirs: whoever does takes the account, without the password,
 the sessions, the factors nor the other ways in that it had. */'claim';person:string}|{how:'new'}|{how:'refused';why:'user_banned'|'email_in_use'};
/** Decides, and writes nothing. The provider's number (`sub`) says who it is; the e-mail only when both sides have confirmed it. */
export async function whoseAccount(db:D1Database,provider:string,c:Claims,now=Date.now()):Promise<Whose>{
 const at=new Date(now).toISOString().replace('Z','000Z'),free=(p:{banned_until:string|null})=>!p.banned_until||p.banned_until<=at;type P={id:string;banned_until:string|null;confirmed_at:string|null};
 const [known,same]=await db.batch<P>([db.prepare('select p.id,p.banned_until,p.confirmed_at from identities i join people p on p.id=i.user_id where i.provider=?1 and i.provider_id=?2').bind(provider,c.sub),
  db.prepare('select id,banned_until,confirmed_at from people where email=?1').bind(c.email)]);
 const mine=known!.results[0],other=same!.results[0];
 if(mine)return free(mine)?{how:'known',person:mine.id}:{how:'refused',why:'user_banned'};
 if(!other)return {how:'new'};
 if(!c.verified)return {how:'refused',why:'email_in_use'};
 if(!free(other))return {how:'refused',why:'user_banned'};
 return {how:other.confirmed_at?'link':'claim',person:other.id};
}
