import type {D1Database} from '../directory/d1/read';
import {bring,compare,toKeep,type Accounts} from './traer';
import {mirrorWaiting,type Mirror} from './espejo';
import {iso} from './base';
import {secretsOf,type AccountsEnv} from './secretos';

// Each minute (docs/infra/cuentas-d1.md, section 12). Off without ACCOUNTS_D1=1.
//  * D1 leads: what is waiting goes to Supabase, and what no longer serves is deleted.
//  * Supabase leads and somebody wrote `ask`='bring' in D1: everything is brought and compared once. `last` says how it went, only with counts.

async function tidy(db:D1Database,now:number){
 await db.batch([db.prepare('delete from attempts where until<=?1').bind(now),db.prepare('delete from codes where expires_at<=?1').bind(now),db.prepare('delete from flows where expires_at<=?1').bind(now),db.prepare('delete from grants where expires_at<=?1').bind(now),
  // Ended a month ago, and already told to Supabase.
  db.prepare("delete from sessions where id in(select s.id from sessions s where s.ended_at<?1 and not exists(select 1 from person_changes c where c.user_id=s.user_id and c.done<c.v) limit 500)").bind(iso(now-30*86_400_000)),
  db.prepare("delete from factors where status<>'verified' and created_at<?1").bind(iso(now-86_400_000))]);
}

export async function runAccountsMinute(env:AccountsEnv,fetcher:typeof fetch=fetch,now=()=>Date.now()):Promise<string>{
 const db=env.CUENTAS_D1;if(env.ACCOUNTS_D1!=='1'||!db)return 'off';
 const {results}=await db.prepare("select k,v from account_state where k in('leads','ask')").all<{k:string;v:string}>(),state=new Map(results.map(r=>[r.k,r.v]));
 if(state.get('leads')!=='1'&&state.get('ask')!=='bring')return 'rest';
 const {keys}=await secretsOf(env),m:Mirror={db,keys,url:env.NEXT_PUBLIC_SUPABASE_URL!,service:env.SUPABASE_SERVICE_ROLE_KEY!,fetcher,now};
 if(state.get('leads')==='1'){
  const left=await mirrorWaiting(m);await tidy(db,now());
  if(left)console.error('[cuentas] accounts waiting for Supabase',left);
  return left?'waiting':'done';
 }
 // Asked once: if it fails it is asked again by hand, with the reason in `last`.
 await db.prepare("delete from account_state where k='ask'").run();
 const note=(v:unknown)=>db.prepare("insert into account_state(k,v) values('last',?1) on conflict(k) do update set v=excluded.v").bind(JSON.stringify({at:iso(now()),...v as object})).run();
 try{
  const r=await fetcher(`${m.url}/rest/v1/rpc/accounts_export`,{method:'POST',cache:'no-store',signal:AbortSignal.timeout(25_000),headers:{apikey:m.service,Authorization:`Bearer ${m.service}`,'Content-Type':'application/json'},body:'{}'});
  if(!r.ok){await note({ok:false,why:`export ${r.status}`});return 'failed';}
  const all=await toKeep(await r.json() as Parameters<typeof toKeep>[0],keys);
  if(!await bring(db,all)){await note({ok:false,why:'D1 leads'});return 'failed';}
  const different=await compare(db,all,keys);
  await note({ok:!different.length,brought:Object.fromEntries((Object.keys(all) as (keyof Accounts)[]).map(t=>[t,all[t].length])),different});
  return different.length?'different':'brought';
 }catch(e){await note({ok:false,why:e instanceof Error?e.name:'failed'});return 'failed';}
}
