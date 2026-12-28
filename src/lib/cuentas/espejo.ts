import type {D1Database} from '../directory/d1/read';
import type {Keys} from './llaves';
import {iso} from './base';
import {renewalKey,type Row,type Session} from './fichas';

// Supabase receives each account as it is in D1 (945), so that its rules and what hangs from auth.users go on working and going back is one change. Triggers of D1 note
// who changed (0002): no path can forget. What cannot be sent waits, and minuto.ts sends it.

export type Mirror={db:D1Database;keys:Keys;url:string;service:string;fetcher:typeof fetch;now:()=>number};
const WAIT_MS=4_000;

/** Blocked or deleted: it goes first. */
const URGENT="(not exists(select 1 from people p where p.id=person_changes.user_id) or exists(select 1 from people p where p.id=person_changes.user_id and p.banned_until is not null))";
/** An account that begins again: only what whoever confirmed it showed, the e-mail or what the provider says. `onboarding_completed`: the rest is asked. */
function begun(p:Row,identities:Record<string,unknown>[]){
 const plain={sub:p.id,email:p.email,email_verified:true,phone_verified:false},data=(i:Record<string,unknown>)=>i.provider==='email'?plain:JSON.parse(i.data as string) as Record<string,unknown>,other=identities.find(i=>i.provider!=='email');
 return {data,user_meta:other?data(other):{...plain,onboarding_completed:false}};
}
/** One account, whole, as it is at this moment. True if Supabase has it, or if there was nothing to send. */
async function copy(m:Mirror,person:string):Promise<boolean>{
 try{
  const [change,people,identities,factors,sessions]=await m.db.batch<Record<string,unknown>>([
   m.db.prepare("select v,done,(select v from account_state where k='leads') leads from person_changes where user_id=?1").bind(person),
   m.db.prepare('select * from people where id=?1').bind(person),
   m.db.prepare('select id,provider,provider_id,data,created_at,last_sign_in_at from identities where user_id=?1').bind(person),
   m.db.prepare("select id,name,secret,created_at from factors where user_id=?1 and status='verified'").bind(person),
   m.db.prepare('select id,aal,amr,factor_id,created_at,not_after,seed,n from sessions where user_id=?1 and ended_at is null and (not_after is null or not_after>?2)').bind(person,iso(m.now()))]);
  const c=change!.results[0] as {v:number;done:number;leads:string}|undefined;
  if(!c||c.leads!=='1'||c.done>=c.v)return true;
  const p=people!.results[0] as unknown as Row|undefined,json=(v:unknown)=>JSON.parse(v as string) as unknown;
  const again=p?.fresh?begun(p,identities!.results):null;
  const body={id:person,v:c.v,new:p?.in_supabase===0,...(again?{clean:true,begun:{user_meta:again.user_meta,identities:identities!.results.map(i=>({...i,data:again.data(i)}))}}:{}),person:p?{email:p.email,password:p.password,confirmed_at:p.confirmed_at,banned_until:p.banned_until,app_meta:json(p.app_meta),user_meta:json(p.user_meta),last_sign_in_at:p.last_sign_in_at,created_at:p.created_at}:null,
   identities:identities!.results.map(i=>({...i,data:json(i.data)})),
   factors:await Promise.all(factors!.results.map(async f=>({...f,secret:await m.keys.show(f.id as string,f.secret as string)}))),
   sessions:await Promise.all((sessions!.results as unknown as Session[]).map(async s=>({id:s.id,aal:s.aal,amr:json(s.amr),factor_id:s.factor_id,created_at:s.created_at,not_after:s.not_after,
    // Number 0 is the key that Supabase gave: it already has it.
    key:s.seed&&s.n>0?await renewalKey(m,{id:s.id,seed:s.seed},s.n):null,before:s.seed&&s.n>1?await renewalKey(m,{id:s.id,seed:s.seed},s.n-1):null})))};
  const r=await m.fetcher(`${m.url}/rest/v1/rpc/accounts_apply`,{method:'POST',cache:'no-store',signal:AbortSignal.timeout(WAIT_MS),headers:{apikey:m.service,Authorization:`Bearer ${m.service}`,'Content-Type':'application/json'},body:JSON.stringify({p:body})});
  if(!r.ok){console.error('[cuentas] copy to Supabase',r.status);return false;}
  const said=await r.json() as unknown;
  if(said!=='ok'&&said!=='old'&&said!=='again'&&said!=='absent')return false;
  await m.db.batch([
   // Supabase had it and does not any more: the deletion of the account ends there. Never one that it has not received yet.
   ...said==='absent'&&p?.in_supabase===1?[m.db.prepare('delete from people where id=?1').bind(person)]:[],
   m.db.prepare('update people set in_supabase=1 where id=?1 and in_supabase=0').bind(person),
   // Supabase made it again, or keeps it because it already has something.
   ...again?[...said==='again'?identities!.results.map(i=>m.db.prepare('update identities set data=?2 where id=?1 and exists(select 1 from people where id=?3 and fresh=1)').bind(i.id,JSON.stringify(again.data(i)),person)):[],
    m.db.prepare('update people set fresh=0,user_meta=coalesce(?2,user_meta) where id=?1 and fresh=1').bind(person,said==='again'?JSON.stringify(again.user_meta):null)]:[],
   m.db.prepare(`update person_changes set tries=0,next_at=0,done=max(done,${said==='absent'?'v':'?2'}) where user_id=?1`).bind(...said==='absent'?[person]:[person,c.v])]);
  return said!=='absent';
 }catch(e){console.error('[cuentas] copy to Supabase',e instanceof Error?e.name:'failed');return false;}
}
/** One account. One that fails waits longer each time, up to an hour (five minutes if it is a block or a deletion), and from the fifth on it is named in the log: somebody has to look. */
export async function mirror(m:Mirror,person:string):Promise<boolean>{
 if(await copy(m,person))return true;
 try{
  const now=m.now(),{results:[r]}=await m.db.prepare(`update person_changes set tries=tries+1,last_at=?2,next_at=?2+min(60000*(1<<min(tries,6)),case when ${URGENT} then 300000 else 3600000 end) where user_id=?1 and done<v returning tries`).bind(person,now).all<{tries:number}>();
  if(r&&(r.tries===5||r.tries>5&&r.tries%12===0))console.error('[cuentas] an account cannot be copied to Supabase',person,r.tries);
 }catch{/* it is still waiting, and is tried again */}
 return false;
}

/** Those that are waiting and whose turn it is: blocks and deletions first, and then the one that was tried longest ago. Returns how many still are. */
export async function mirrorWaiting(m:Mirror,most=40):Promise<number>{
 const {results}=await m.db.prepare(`select user_id from person_changes where done<v and next_at<=?2 order by ${URGENT} desc,last_at,user_id limit ?1`).bind(most,m.now()).all<{user_id:string}>();
 for(let i=0;i<results.length;i+=5)await Promise.all(results.slice(i,i+5).map(r=>mirror(m,r.user_id)));
 const {results:[left]}=await m.db.prepare('select count(*) n from person_changes where done<v').all<{n:number}>();return left?.n??0;
}
