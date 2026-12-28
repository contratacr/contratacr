import type {D1Database} from '../directory/d1/read';
import {bring,compare,lateKeys,toKeep,type Accounts} from './traer';
import {mirrorWaiting,type Mirror} from './espejo';
import {iso,patient} from './base';
import {secretsOf,type AccountsEnv} from './secretos';

// Each minute (docs/infra/cuentas-d1.md, section 12). Off without ACCOUNTS_D1=1.
//  * D1 leads: what is waiting goes to Supabase, and what no longer serves is deleted.
//  * Supabase leads and somebody wrote `ask` in D1: 'bring' brings and compares everything; 'lead' does that, closes the accounts of Supabase, brings and compares again, and
//    only then makes D1 lead, and compares once more. `last` says how it went, only with counts.
//  * D1 leads and `ask`='back': when Supabase has everything, it opens and leads again.

async function tidy(db:D1Database,now:number){
 await db.batch([db.prepare('delete from attempts where until<=?1').bind(now),db.prepare('delete from codes where expires_at<=?1').bind(now),db.prepare('delete from mail_changes where expires_at<=?1').bind(now),db.prepare('delete from devices where at<?1').bind(now-400*86_400_000),db.prepare('delete from flows where expires_at<=?1').bind(now),db.prepare('delete from grants where expires_at<=?1').bind(now),
  // Ended a month ago, and already told to Supabase.
  db.prepare("delete from sessions where id in(select s.id from sessions s where s.ended_at<?1 and not exists(select 1 from person_changes c where c.user_id=s.user_id and c.done<c.v) limit 500)").bind(iso(now-30*86_400_000)),
  db.prepare("delete from factors where status<>'verified' and created_at<?1").bind(iso(now-86_400_000))]);
}

type Ask='bring'|'lead'|'back';
export async function runAccountsMinute(env:AccountsEnv,fetcher:typeof fetch=fetch,now=()=>Date.now()):Promise<string>{
 if(env.ACCOUNTS_D1!=='1'||!env.CUENTAS_D1)return 'off';
 const db=patient(env.CUENTAS_D1,20_000),{results}=await db.prepare("select k,v from account_state where k in('leads','ask','guard','settling')").all<{k:string;v:string}>(),state=new Map(results.map(r=>[r.k,r.v]));
 const here=state.get('leads')==='1',ask=state.get('ask') as Ask|undefined,guarded=state.get('guard')==='1';
 if(!here&&!guarded&&ask!=='bring'&&ask!=='lead')return 'rest';
 const set=(k:string,v:string)=>db.prepare('insert into account_state(k,v) values(?1,?2) on conflict(k) do update set v=excluded.v').bind(k,v).run(),drop=(k:string)=>db.prepare('delete from account_state where k=?1').bind(k).run();
 const note=(v:object)=>set('last',JSON.stringify({at:iso(now()),...v}));
 let secrets:Awaited<ReturnType<typeof secretsOf>>;
 // Without all of its keys, the one of the mail too, it does not start.
 try{secrets=await secretsOf(env);}
 catch(e){if(here)throw e;await drop('ask');await note({ok:false,why:e instanceof Error&&e.message.startsWith('accounts: ')?e.message.slice(10):'ACCOUNTS_KEYS'});return 'failed';}
 const {keys}=secrets,m:Mirror={db,keys,url:env.NEXT_PUBLIC_SUPABASE_URL!,service:env.SUPABASE_SERVICE_ROLE_KEY!,fetcher,now};
 const rpc=async(name:string,body:object)=>{const r=await fetcher(`${m.url}/rest/v1/rpc/${name}`,{method:'POST',cache:'no-store',signal:AbortSignal.timeout(25_000),headers:{apikey:m.service,Authorization:`Bearer ${m.service}`,'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw new Refused(`${name.slice(9)} ${r.status}`);return r.json() as Promise<unknown>;};
 /** While D1 leads Supabase takes no account from anybody else. Written here first when closing and last when opening: if this is cut, the next minute knows that it has to open it. */
 const guard=async(on:boolean)=>{if(on)await set('guard','1');await rpc('accounts_guard',{p_on:on});if(!on)await set('guard','0');};
 const read=async()=>toKeep(await rpc('accounts_export',{}) as Parameters<typeof toKeep>[0],keys);
 /** Supabase once more, now that D1 leads: the keys that it gave meanwhile, and that nothing else is different. */
 const settle=async()=>{
  const all=await read();await lateKeys(db,all);await drop('settling');
  const moved=async()=>new Set((await db.prepare('select user_id from person_changes').all<{user_id:string}>()).results.map(r=>r.user_id));
  const different=await compare(db,all,keys,moved);
  if(different.length)console.error('[cuentas] different after the change',different.map(x=>x.table).join(','));
  await note({ok:!different.length,leads:true,different});return different.length?'different':'leads';
 };
 if(here){
  if(!guarded)await guard(true);
  const said=state.get('settling')?await settle():'done',left=await mirrorWaiting(m);await tidy(db,now());
  if(left)console.error('[cuentas] accounts waiting for Supabase',left);
  if(ask==='back'&&!left){
   // Open first: whoever signs in the moment after must be able to. If something changed here meanwhile, it stays and is tried in the next minute.
   await guard(false);
   const {results:gone}=await db.prepare("update account_state set v='0' where k='leads' and not exists(select 1 from person_changes where done<v) returning v").all();
   if(!gone.length){await guard(true);return 'waiting';}
   await drop('ask');await note({ok:true,leads:false});return 'back';
  }
  return left?'waiting':said;
 }
 // Supabase leads, and it was left closed: somebody went back by hand, or a change was cut.
 if(guarded)await guard(false);
 if(ask!=='bring'&&ask!=='lead')return 'rest';
 // Asked once: if it fails it is asked again by hand, with the reason in `last`.
 await drop('ask');
 const whole=async()=>{const all=await read();if(!await bring(db,all))throw new Refused('D1 leads');return {all,different:await compare(db,all,keys)};};
 let closed=false;
 try{
  let {all,different}=await whole();
  if(ask==='lead'&&!different.length){
   // Once more with Supabase closed: from here to the end nothing can change there without being seen.
   closed=true;await guard(true);({all,different}=await whole());
   if(!different.length){
    const [led]=await db.batch<{v:string}>([db.prepare("update account_state set v='1' where k='leads' and exists(select 1 from account_state where k='complete' and v='1') returning v"),db.prepare("insert into account_state(k,v) select 'settling','1' from account_state where k='leads' and v='1' on conflict(k) do nothing")]);
    if(!led!.results.length)throw new Refused('incomplete');
    closed=false;
    try{return await settle();}catch(e){await note({ok:false,leads:true,why:whyOf(e)});return 'different';/* the next minute goes on */}
   }
  }
  await note({ok:!different.length,brought:Object.fromEntries((Object.keys(all) as (keyof Accounts)[]).map(t=>[t,all[t].length])),different});
  return different.length?'different':'brought';
 }catch(e){await note({ok:false,why:whyOf(e)});return 'failed';}
 finally{if(closed)await guard(false).catch(()=>{});}
}
class Refused extends Error{}
const whyOf=(e:unknown)=>e instanceof Refused?e.message:e instanceof Error?e.name:'failed';
