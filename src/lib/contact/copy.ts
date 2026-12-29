import type {D1Database,D1Statement} from '../directory/d1/read';
import {supabaseRpc,type SourceRpc} from '../directory/d1/sync';
import {keysOf,open,seal,stateKey,type Contact,type Kind} from './seal';

// Brings to the encrypted base what changes in Supabase, every minute, in the main Worker (docs/infra/datos-de-contacto.md). Supabase leads and only says what changed (931 for requests, 932 and 953 for the rest);
// here each one is sealed before it is saved. Then, from time to time, everything of each kind is compared with its copy: it counts, never says whose, and leaves the copy as Supabase has it.
// Only the job writes, one at a time: each write looks at the lease, so that a run that was left behind cannot put back an old phone.
export type ContactCopyEnv={CONTACTO_D1?:D1Database;CONTACT_KEYS?:string;NEXT_PUBLIC_SUPABASE_URL?:string;SUPABASE_SERVICE_ROLE_KEY?:string};
type Row={kind:Kind;id:string;owner:string|null;phone:string|null;email:string|null;call?:string|null};
type Kept={item:string;owner:string;key_name:string;sealed:string;at:number};
type Pass={after:string|null;same:number;/** Something else, another owner, or it does not open. */other:number;/** Supabase has it, the copy not. */missing:number;/** Only the copy has it. */extra:number;/** Sealed again with the last key. */resealed:number};
const KINDS:Kind[]=['request','job','offer','account','professional','quote'],TAKE=100,PAGE=200,RUN_MS=20_000,LEASE_MS=90_000,DAY_MS=86_400_000,/** While it is tried, or after a difference. */SOON_MS=10*60_000,/** How long it is kept who read what. */KEPT_MS=180*DAY_MS;
const LEASED="exists(select 1 from contact_state where k='lease' and v=?1)",START:Pass={after:null,same:0,other:0,missing:0,extra:0,resealed:0};
const put=(db:D1Database,lease:string,k:string,v:string)=>db.prepare(`update contact_state set v=?3 where k=?2 and ${LEASED}`).bind(lease,k,v);
const empty=(c:Contact)=>!c.phone&&!c.email&&!c.call,same=(a:Contact,b:Contact)=>a.phone===b.phone&&a.email===b.email&&(a.call??null)===(b.call??null);
/** Never the text of an error: it could carry a contact. Only the name of the function and its number. */
const said=(e:unknown)=>e instanceof Error?/^contact_copy_\w+ \d{3}$/.test(e.message)||e.message==='lease'||e.message==='no key'?e.message:e.name:'failed';

export async function runContactCopy(env:ContactCopyEnv,/** Nobody wrote anything since the last question (cron/still.ts). */rested=false,clock:()=>number=Date.now,rpc:SourceRpc=supabaseRpc(env)):Promise<void>{
 const db=env.CONTACTO_D1;if(!db)return;
 let lease='';
 try{
  const st=new Map((await db.prepare('select k,v from contact_state').all<{k:string;v:string}>()).results.map(r=>[r.k,r.v])),now=clock(),kinds=KINDS.filter(k=>['compare','on'].includes(st.get(stateKey(k,'mode'))??''));
  if(st.get('schema')!=='1')return;
  if(now-Number(st.get('tidied'))>DAY_MS)await db.batch([db.prepare('delete from contact_reads where at<?1').bind(now-KEPT_MS),db.prepare("update contact_state set v=?1 where k='tidied'").bind(String(now))]);
  if(rested||!kinds.length)return;
  const keys=keysOf(env.CONTACT_KEYS);if(!keys)throw new Error('no key');
  const mine=`${now+LEASE_MS}:${crypto.randomUUID()}`;
  if(!(await db.prepare("update contact_state set v=?1 where k='lease' and cast(v as integer)<?2 returning k").bind(mine,now).all()).results.length)return;
  lease=mine;
  /** All or nothing, and only while the lease is ours. */
  const write=async(list:D1Statement[])=>{const r=await db.batch<{n:number}>([...list,db.prepare(`select count(*) n from contact_state where k='lease' and v=?1`).bind(lease)]);if(r.at(-1)?.results[0]?.n!==1)throw new Error('lease');return r;};
  /** `asked`: when Supabase was asked. What its owner saved in the door after that is newer, and stays. */
  const keep=async(r:Row,asked:number):Promise<D1Statement>=>{
   if(!r.owner||empty(r))return db.prepare(`delete from contacts where kind=?2 and item=?3 and ${LEASED}`).bind(lease,r.kind,r.id);
   const {key,sealed}=await seal(keys,r.kind,r.id,r.owner,r);
   return db.prepare(`insert into contacts(kind,item,owner,key_name,sealed,at) select ?7,?2,?3,?4,?5,?6 where ${LEASED} and not exists(select 1 from contact_gone where owner=?3)
    on conflict(kind,item) do update set owner=excluded.owner,key_name=excluded.key_name,sealed=excluded.sealed,at=excluded.at where contacts.at<=excluded.at`).bind(lease,r.id,r.owner,key,sealed,asked,r.kind);
  };
  const newer=(rows:Row[],asked:number)=>db.prepare('select count(*) n from contacts where at>?1 and(kind,item) in(select json_extract(value,\'$[0]\'),json_extract(value,\'$[1]\') from json_each(?2))').bind(asked,JSON.stringify(rows.map(r=>[r.kind,r.id])));
  const ask=async<T>(name:string,args:Record<string,unknown>)=>{const a=await rpc(name,args);if(!Array.isArray(a))throw new Error(`${name} 000`);return a as T[];};

  // What changed. An answer without rows says that nothing was missing when it was asked.
  const more=kinds.some(k=>k!=='request');// requests alone do not need 932
  let done:{kind:Kind;id:string;v:string}[]=[],asked=now;
  for(;;){
   asked=clock();
   const rows=more?await ask<Row&{v:string}>('contact_copy_take_kinds',{p_kinds:kinds,p_done:done,p_limit:TAKE})
    :(await ask<Row&{v:string}>('contact_copy_take',{p_done:done,p_limit:TAKE})).map(r=>({...r,kind:'request' as const}));
   if(!rows.length)break;
   const wrote=await write([...await Promise.all(rows.map(r=>keep(r,asked))),newer(rows,asked)]);
   if(wrote.at(-2)?.results[0]?.n)return;// one was saved in between: nothing is given as done, and the next minute asks again
   done=rows.map(({kind,id,v})=>({kind,id,v}));
   if(clock()-now>RUN_MS)return;// the next minute goes on; without `fresh`, Supabase answers
  }
  await write(kinds.map(k=>put(db,lease,stateKey(k,'fresh'),String(asked))));

  // Everything of each kind against its copy, a page at a time.
  for(const kind of kinds){
   const key=(name:'mode'|'trust'|'pass'|'done')=>stateKey(kind,name),of=(name:'mode'|'trust'|'pass'|'done')=>st.get(key(name));
   const last=of('done')?JSON.parse(of('done')!) as {at:number}:null;let pass:Pass|null=of('pass')?JSON.parse(of('pass')!) as Pass:null;
   if(!pass&&(!last||now-last.at>(of('mode')==='on'&&of('trust')==='1'?DAY_MS:SOON_MS)))pass=START;
   while(pass&&clock()-now<=RUN_MS){
    const p:Pass={...pass},since=clock(),page={p_after:p.after,p_limit:PAGE};
    const rows=(await(kind==='request'?ask<Row&{waits:boolean}>('contact_copy_page',page):ask<Row&{waits:boolean}>('contact_copy_page_kind',{p_kind:kind,...page}))).map(r=>({...r,kind})),end=rows.length<PAGE,to=rows.at(-1)?.id??'';
    const kept=new Map((await db.prepare("select item,owner,key_name,sealed,at from contacts where kind=?4 and item>?1 and(?2=1 or item<=?3)").bind(p.after??'',end?1:0,to,kind).all<Kept>()).results.map(k=>[k.item,k]));
    const fix:Row[]=[];
    for(const r of rows){
     const k=kept.get(r.id);kept.delete(r.id);
     if(r.waits||(k&&k.at>since))continue;// it changed right now: the next minute brings it
     if(!k){if(!empty(r)){p.missing++;fix.push(r);}else p.same++;continue;}
     const c=await open(keys,kind,k.item,k.owner,k.key_name,k.sealed).catch(()=>null);
     if(!c||k.owner!==r.owner||!same(c,r)){p.other++;fix.push(r);}
     else{p.same++;if(k.key_name!==keys.last){p.resealed++;fix.push(r);}}
    }
    for(const k of kept.values())if(k.at<=since){p.extra++;fix.push({kind,id:k.item,owner:null,phone:null,email:null});}
    p.after=to;
    const {after:_,...count}=p;void _;
    await write([...await Promise.all(fix.map(r=>keep(r,since))),...end?[put(db,lease,key('pass'),''),put(db,lease,key('done'),JSON.stringify({at:clock(),...count})),put(db,lease,key('trust'),p.other?'0':'1')]:[put(db,lease,key('pass'),JSON.stringify(p))]]);
    pass=end?null:p;
   }
  }
 }catch(e){console.error('[contact] copy',said(e));}
 finally{if(lease)await db.prepare("update contact_state set v='' where k='lease' and v=?1").bind(lease).run().catch(()=>{});}
}
