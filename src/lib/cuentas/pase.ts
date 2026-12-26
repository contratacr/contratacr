import {base64Url} from './llaves';
import type {Person} from './entrar';

// While the data is still in Supabase, its rules (auth.uid(), the second factor) need a token of the person. The Worker makes it, with a key
// that Supabase knows (docs/infra/cuentas-d1.md, section 5), for one request: it never reaches the browser. NOT CONNECTED.
/** Null when the second factor is missing: Supabase could not know it, because the factor is no longer there. */
export async function passFor(p:Person,key:JsonWebKey&{kid?:string},issuer:string,now=Date.now()):Promise<string|null>{
 if(p.pending)return null;
 const s=Math.floor(now/1000),part=(v:unknown)=>base64Url(new TextEncoder().encode(JSON.stringify(v)));
 const body=`${part({alg:'ES256',typ:'JWT',kid:key.kid})}.${part({iss:issuer,sub:p.id,aud:'authenticated',exp:s+120,iat:s,email:p.email??'',phone:'',app_metadata:p.app_meta,user_metadata:p.user_meta,role:'authenticated',aal:p.aal,amr:p.amr,session_id:p.session,is_anonymous:false})}`;
 const {kty,crv,x,y,d}=key,k=await crypto.subtle.importKey('jwk',{kty,crv,x,y,d},{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 return `${body}.${base64Url(new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},k,new TextEncoder().encode(body))))}`;
}
