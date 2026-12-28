import type {D1Database} from '../directory/d1/read';
import {bring,compare,lateKeys,toKeep,type Accounts} from './traer';
import {mirrorWaiting,type Mirror} from './espejo';
import {iso,patient} from './base';
import {secretsOf,type AccountsEnv} from './secretos';

// Each minute (docs/infra/cuentas-d1.md, section 12). Off without ACCOUNTS_D1=1.
//  * D1 leads: what is waiting goes to Supabase, and what no longer serves is deleted.
//  * Supabase leads and somebody wrote `ask` in D1: 'bring' brings and compares everything; 'lead' does that, closes the accounts of Supabase, brings and compares again, and
//    only then makes D1 lead, and compares once more: if anything is different, Supabase leads again by itself. `last` says how it went, only with counts.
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
 const db=patient(env.CUENTAS_D1,20_000),state=await stateOf(db);
 const here=state.get('leads')==='1',ask=state.get('ask') as Ask|undefined,guarded=state.get('guard')==='1';
 if(!here&&!guarded&&ask!=='bring'&&ask!=='lead')return 'rest';
 const set=(k:string,v:string)=>db.prepare('insert into account_state(k,v) values(?1,?2) on conflict(k) do update set v=excluded.v').bind(k,v).run(),drop=(k:string)=>db.prepare('delete from account_state where k=?1').bind(k).run();
 const note=(v:object)=>set('last',JSON.stringify({at:iso(now()),...v}));
 let secrets:Awaited<ReturnType<typeof secretsOf>>;
 // Without all of its keys, the one of the mail too, it does not start.
 try{secrets=await secretsOf(env);}
 catch(e){if(here)throw e;await drop('ask');await note({ok:false,why:e instanceof Error&&e.message.startsWith('accounts: ')?e.message.slice(10):'ACCOUNTS_KEYS'});return 'failed';}
 // One at a time: `busy` is who has it and until when. It is written again before each step; whoever lost it changes nothing else, and one that was cut lets the next one in.
 const mine=crypto.randomUUID(),HELD="k='busy' and substr(v,15)=?1 and cast(substr(v,1,13) as integer)>?2",upTo=()=>`${now()+HOLD_MS} ${mine}`;
 const {results:taken}=await db.prepare("insert into account_state(k,v) values('busy',?1) on conflict(k) do update set v=excluded.v where cast(substr(account_state.v,1,13) as integer)<=?2 returning k").bind(upTo(),now()).all();
 if(!taken.length)return 'busy';
 const still=async()=>{const {results}=await db.prepare(`update account_state set v=?3 where ${HELD} returning k`).bind(mine,now(),upTo()).all();if(!results.length)throw new Refused('took too long');};
 try{return await turnOf();}finally{await db.prepare("delete from account_state where k='busy' and substr(v,15)=?1").bind(mine).run().catch(()=>{});}

 async function turnOf():Promise<string>{
 // Read again: whoever had it before may have changed it.
 const state=await stateOf(db),here=state.get('leads')==='1',guarded=state.get('guard')==='1',ask=state.get('ask') as Ask|undefined;
 const {keys}=secrets,m:Mirror={db,keys,url:env.NEXT_PUBLIC_SUPABASE_URL!,service:env.SUPABASE_SERVICE_ROLE_KEY!,fetcher,now};
 const rpc=async(name:string,body:object)=>{await still();const r=await fetcher(`${m.url}/rest/v1/rpc/${name}`,{method:'POST',cache:'no-store',signal:AbortSignal.timeout(25_000),headers:{apikey:m.service,Authorization:`Bearer ${m.service}`,'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw new Refused(`${name.slice(9)} ${r.status}`);return r.json() as Promise<unknown>;};
 /** While D1 leads Supabase takes no account from anybody else. Written here first when closing and last when opening: if this is cut, the next minute knows that it has to open it.
  * Returns the number of this closing: `accounts_guarded` says the same one as long as nobody opened it. */
 const guard=async(on:boolean)=>{await still();if(on)await set('guard','1');const n=String(await rpc('accounts_guard',{p_on:on}));if(!on){await still();await set('guard','0');}return n;};
 const stillClosed=async(n:string)=>{if(String(await rpc('accounts_guarded',{}))!==n)throw new Refused('Supabase was opened');};
 const read=async()=>toKeep(await rpc('accounts_export',{}) as Parameters<typeof toKeep>[0],keys);
 /** Supabase once more, now that D1 leads: the keys that it gave meanwhile, and that nothing else is different. Until this ends D1 answers nobody (servidor.ts, leads), so if it
  * does not end well Supabase leads again and nothing is lost. */
 const settle=async(closing:string):Promise<'leads'|'different'|'stays'>=>{
  let different:Awaited<ReturnType<typeof compare>>=[],why:string|undefined;
  try{
   const all=await read();await still();await lateKeys(db,all);
   different=await compare(db,all,keys,true);await stillClosed(closing);
  }catch(e){why=whyOf(e);}
  await still();
  if(!why&&!different.length){await drop('settling');await note({ok:true,leads:true,different});return 'leads';}
  console.error('[cuentas] the change did not end well',why??different.map(x=>x.table).join(','));
  const [gone]=await db.batch([db.prepare(`update account_state set v='0' where k='leads' and not exists(select 1 from person_changes where done<v) and exists(select 1 from account_state where ${HELD}) returning v`).bind(mine,now()),db.prepare("delete from account_state where k='settling'")]);
  // With something of its own waiting to go, D1 goes on: the queue and 'back' take it from there.
  const back=gone!.results.length>0;await note({ok:false,leads:!back,different,...(why?{why}:{})});
  return back?'different':'stays';
 };
 if(here){
  if(!guarded)await guard(true).catch(e=>{console.error('[cuentas] Supabase is not closed',whyOf(e));});
  const half=state.get('settling'),said=half?await settle(half):'done';
  if(said==='different'){await drop('ask');await guard(false);return said;}
  const left=await mirrorWaiting(m);await tidy(db,now());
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
 if(state.has('settling'))await drop('settling');
 if(guarded)await guard(false);
 if(ask!=='bring'&&ask!=='lead')return 'rest';
 // Asked once: if it fails it is asked again by hand, with the reason in `last`.
 await drop('ask');
 const whole=async()=>{const all=await read();if(!await bring(db,all,still))throw new Refused('D1 leads');return {all,different:await compare(db,all,keys)};};
 let closed=false;
 try{
  let {all,different}=await whole();
  if(ask==='lead'&&!different.length){
   // Once more with Supabase closed: from here to the end nothing can change there without being seen.
   closed=true;const closing=await guard(true);({all,different}=await whole());
   if(!different.length){
    await stillClosed(closing);
    const [led]=await db.batch<{v:string}>([db.prepare(`update account_state set v='1' where k='leads' and exists(select 1 from account_state where k='complete' and v='1') and not exists(select 1 from person_changes where done<v) and exists(select 1 from account_state where ${HELD}) returning v`).bind(mine,now()),
     db.prepare("insert into account_state(k,v) select 'settling',?1 from account_state where k='leads' and v='1' on conflict(k) do update set v=excluded.v").bind(closing)]);
    if(!led!.results.length)throw new Refused('incomplete');
    // Cut from here on, the next minute ends it.
    closed=false;const said=await settle(closing);closed=said==='different';return said;
   }
  }
  await note({ok:!different.length,brought:Object.fromEntries((Object.keys(all) as (keyof Accounts)[]).map(t=>[t,all[t].length])),different});
  return different.length?'different':'brought';
 }catch(e){await note({ok:false,why:whyOf(e)});return 'failed';}
 finally{if(closed)await guard(false).catch(()=>{});}
 }
}
/** Longer than any step may take: 25 s of Supabase, 20 of D1. */
const HOLD_MS=120_000;
const stateOf=async(db:D1Database)=>new Map((await db.prepare("select k,v from account_state where k in('leads','ask','guard','settling')").all<{k:string;v:string}>()).results.map(r=>[r.k,r.v]));
class Refused extends Error{}
const whyOf=(e:unknown)=>e instanceof Refused?e.message:e instanceof Error?e.name:'failed';
