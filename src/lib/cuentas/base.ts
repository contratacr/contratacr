import type {D1Database} from '../directory/d1/read';
import type {Keys} from './llaves';
import type {Matches} from './entrar';
import type {Provider} from './proveedor';

// What the accounts in D1 share (docs/infra/cuentas-d1.md, section 12). Nothing here knows of Next or of Cloudflare: entorno.ts brings it, and the tests bring their own.

export type SigningKey=JsonWebKey&{kid?:string};
export type Letter='signup'|'magiclink'|'recovery'|'email_change';
export type Social=Provider&{/** Ours for the site: who the code of the provider is for. */client:string;authorize:string;token:string;scope:string;secret:(now:number)=>Promise<string>};
export type Deps={
 db:D1Database;keys:Keys;
 /** Signs the tokens. Supabase must have the same key while it has data (section 12). */
 sign:SigningKey;/** Public keys of tokens that are still going around, besides ours. */ accept:readonly SigningKey[];
 /** `<supabase>/auth/v1`: the tokens say what they said. */ issuer:string;
 /** Where the e-mails and the providers come back to. */ site:string;/** Other origins that may receive somebody who signs in. */ origins:readonly string[];
 /** Where the site answers what the accounts server used to: the address that Google and Apple must know is `<here>/callback`. */ here:string;
 social:(name:string)=>Promise<Social|null>;
 matches:Matches;hash:(plain:string)=>Promise<string>;
 letter:(l:{kind:Letter;to:string;code:string;link:string;from?:string;next?:string})=>Promise<boolean>;
 /** The picture of an address, for the phone that reads it. */ draw:(uri:string)=>Promise<string>;
 /** Sends an account to Supabase as D1 has it now. False: it could not, and it waits. */ mirror:(person:string)=>Promise<boolean>;
 /** After the answer, if there is a way. */ later:(work:()=>Promise<unknown>)=>Promise<void>;
 /** The server's own key. */ service:string;
 fetcher:typeof fetch;now:()=>number;
};
/** Who asks. `inside`: the code of the server, that is the only one that may administer. `ip`: null where nobody knows it. */
export type Caller={inside:boolean;ip:string|null};

/** An answer that is a "no", as the accounts server of today says it. */
export class No extends Error{
 constructor(readonly status:number,readonly why:string,message:string,readonly wait?:number){super(message);}
}
export const LEADS="(select v from account_state where k='leads')='1'";
/** Times as Postgres gives them to us, so that they compare as text. */
export const iso=(ms:number)=>new Date(ms).toISOString().replace('Z','000Z');
export const UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const mailOf=(v:unknown):string|null=>{
 if(typeof v!=='string')return null;const e=v.trim().toLowerCase();
 return e.length<=254&&/^[^\s@"<>]+@[^\s@"<>]+\.[^\s@"<>]+$/.test(e)?e:null;
};
export const plainObject=(v:unknown):Record<string,unknown>|null=>typeof v==='object'&&v!==null&&!Array.isArray(v)?v as Record<string,unknown>:null;
export const sameText=(a:string,b:string)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};

/** One more of `what` for `who`; past the limit, no. The count is made before the work, so many at once do not slip through. */
export async function limit(d:Deps,what:string,who:string|null,most:number,windowMs:number):Promise<void>{
 if(who===null)return;
 const now=d.now(),k=await d.keys.seal(`limit:${what}:${who}`);
 const {results:[r]}=await d.db.prepare('insert into attempts(k,until,n) values(?1,?2,1) on conflict(k) do update set n=case when until<=?3 then 1 else n+1 end,until=case when until<=?3 then ?2 else until end returning n,until').bind(k,now+windowMs,now).all<{n:number;until:number}>();
 if(!r||r.n>most)throw new No(429,'over_request_rate_limit','Request rate limit reached',Math.max(1,Math.ceil(((r?.until??now)-now)/1000)));
}
export const forgive=async(d:Deps,what:string,who:string)=>{await d.db.prepare('delete from attempts where k=?1').bind(await d.keys.seal(`limit:${what}:${who}`)).run();};
