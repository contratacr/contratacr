import {base64UrlText} from '../session/cookie';
import {sessionInCopy} from '../session/local-person';
import type {Quien} from './tipos';

// Who asks for the data (docs/infra/puerta-de-datos.md). In Supabase the API checks the token and the rules of each table see it; here it is checked before the engine hears of it, and with more:
// the session is still open, the account is not closed, and it has its second factor if it needs one (public.enforce_session_mfa).

/** Null: the accounts say that the token is nobody. Throws when it cannot be known: nobody goes in, and nobody is told that they are nobody. */
export async function quienPide(cabeceras:Headers,pide:typeof fetch):Promise<Quien|null>{
 const key=cabeceras.get('apikey')??'',token=/^Bearer (.+)$/i.exec(cabeceras.get('authorization')??'')?.[1]??key,service=process.env.SUPABASE_SERVICE_ROLE_KEY,anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(service&&igual(token,service))return {rol:'service_role',persona:null};
 if(anon&&igual(token,anon))return {rol:'anon',persona:null};
 // The copy only says yes to an open session of an open account that lacks nothing.
 const known=await sessionInCopy(async()=>token);if(known)return {rol:'authenticated',persona:known.id.toLowerCase()};
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/+$/,''),r=await pide(`${url}/auth/v1/user`,{headers:{apikey:anon??'',authorization:`Bearer ${token}`},cache:'no-store'});
 if(r.status===401||r.status===403||r.status===404)return null;if(!r.ok||!service)throw new Error(`accounts ${r.status}`);
 const user=await r.json() as {id:string;factors?:{factor_type:string;status:string}[]};
 // The accounts server has just accepted this token: what it says is true.
 const {aal}=JSON.parse(base64UrlText(token.split('.')[1]??'')) as {aal?:string};
 const p=await pide(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=role,is_disabled`,{headers:{apikey:service,authorization:`Bearer ${service}`},cache:'no-store'});if(!p.ok)throw new Error(`profile ${p.status}`);
 const [profile]=await p.json() as {role:string|null;is_disabled:boolean|null}[];
 return {rol:'authenticated',persona:user.id.toLowerCase(),cerrada:!profile||!!profile.is_disabled,sinFactor:aal!=='aal2'&&(profile?.role==='admin'||!!user.factors?.some(f=>f.factor_type==='totp'&&f.status==='verified'))};
}
function igual(a:string,b:string):boolean{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
