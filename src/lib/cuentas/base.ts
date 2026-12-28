import type {D1Database,D1Statement} from '../directory/d1/read';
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
export type Caller={inside:boolean;ip:string|null;/** The secret of this browser (route of the site); null from the server. */device?:string|null;/** The session that this browser has, when it comes back from a provider. */session?:string|null};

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

/** One address, for the limits. A house or a phone has a whole /64 of IPv6: counted as one. Something that is not an address is counted as what it is. */
export function netOf(ip:string|null):string|null{
 if(ip===null||!ip.includes(':'))return ip;
 const v4=/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);if(v4)return v4[1]!;
 const [head='',tail]=ip.toLowerCase().split('%')[0]!.split('::'),a=head?head.split(':'):[],b=tail?tail.split(':'):[];
 const all=tail===undefined?a:[...a,...Array<string>(Math.max(0,8-a.length-b.length)).fill('0'),...b];
 return `${all.slice(0,4).map(x=>x.replace(/^0+(?=.)/,'')).join(':')}::/64`;
}

/** D1 with a limit of time of its own. Past it, it is as if it had failed: the request answers 503, which lets nobody in and signs nobody out. */
export function patient(db:D1Database,ms:number):D1Database{
 const raw=new WeakMap<object,D1Statement>();
 const within=<T>(work:Promise<T>)=>{let t:ReturnType<typeof setTimeout>;return Promise.race([work,new Promise<never>((_,no)=>{t=setTimeout(()=>no(new Error('accounts: D1 is late')),ms);})]).finally(()=>clearTimeout(t));};
 const wrap=(s:D1Statement):D1Statement=>{const w:D1Statement={bind:(...v)=>wrap(s.bind(...v)),all:<T,>()=>within(s.all<T>()),run:()=>within(s.run())};raw.set(w,s);return w;};
 return {prepare:q=>wrap(db.prepare(q)),batch:<T,>(l:D1Statement[])=>within(db.batch<T>(l.map(s=>raw.get(s)??s)))};
}

/** One more of `what` for `who`; past the limit, no. The count is made before the work, so many at once do not slip through. */
export async function limit(d:Deps,what:string,who:string|null,most:number,windowMs:number):Promise<number>{
 if(who===null)return 0;
 const now=d.now(),k=await d.keys.seal(`limit:${what}:${who}`);
 const {results:[r]}=await d.db.prepare('insert into attempts(k,until,n) values(?1,?2,1) on conflict(k) do update set n=case when until<=?3 then 1 else n+1 end,until=case when until<=?3 then ?2 else until end returning n,until').bind(k,now+windowMs,now).all<{n:number;until:number}>();
 if(!r||r.n>most)throw new No(429,'over_request_rate_limit','Request rate limit reached',Math.max(1,Math.ceil(((r?.until??now)-now)/1000)));
 return r.n;
}
/** The limit is already reached: asked without counting, so that the answer is the same for everybody. */
export async function full(d:Deps,what:string,who:string,most:number):Promise<boolean>{
 const {results}=await d.db.prepare('select 1 from attempts where k=?1 and until>?2 and n>=?3').bind(await d.keys.seal(`limit:${what}:${who}`),d.now(),most).all();return results.length>0;
}
export const forgive=async(d:Deps,what:string,who:string)=>{await d.db.prepare('delete from attempts where k=?1').bind(await d.keys.seal(`limit:${what}:${who}`)).run();};

const HOUR=3_600_000;
/** What everybody together may spend: passwords that are looked at in an hour, and letters that leave in a day. In parts, so that nobody can use up what the others need:
 *  known  browsers that already entered, and whoever is inside: the first `few` of each account
 *  first  the first `few` of each network
 *  rest   the ones after, from anybody
 * Whoever does not fit in one goes to the next. The sum is the most that it can cost. */
const TOGETHER={enter:{few:10,window:HOUR,known:3_000,first:3_000,rest:3_000},letters:{few:5,window:24*HOUR,known:500,first:800,rest:700}} as const;
export type Shared=keyof typeof TOGETHER;
export type Part='known'|'first'|'rest';
/** The parts for whoever asks, in order. `ip`: as netOf leaves it; here an IPv6 counts by /48, which is what one customer may receive. `account`: whose it is, if the browser is known. */
export async function partsOf(d:Deps,what:Shared,ip:string|null,email:string,account:string|null):Promise<Part[]>{
 const {few,window}=TOGETHER[what],starts=async(who:string)=>await limit(d,`${what}-few`,who,Infinity,window)<=few;
 const net=ip===null?`?:${email}`:ip.endsWith('::/64')?`${ip.split(':').slice(0,3).join(':')}::/48`:ip;
 return [...account!==null&&await starts(`known:${account}`)?['known' as const]:[],...await starts(net)?['first' as const]:[],'rest'];
}
export async function spend(d:Deps,what:Shared,parts:readonly Part[]):Promise<void>{
 const of=TOGETHER[what];
 for(const [i,p] of parts.entries())try{await limit(d,`${what}-all`,p,of[p],of.window);return;}catch(e){if(!(e instanceof No)||i===parts.length-1)throw e;}
}
/** Nothing is left for whoever asks: looked at without spending. */
export async function spent(d:Deps,what:Shared,parts:readonly Part[]):Promise<boolean>{
 for(const p of parts)if(!await full(d,`${what}-all`,p,TOGETHER[what][p]))return false;
 return true;
}
