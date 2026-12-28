import type {D1Database,D1Statement} from '../directory/d1/read';
import {supabaseRpc,type SourceRpc} from '../directory/d1/sync';
import {keysOf,open,seal,type Contact} from './seal';

// Brings to the encrypted base what changes in Supabase, every minute, in the main Worker (docs/infra/datos-de-contacto.md). Supabase leads and only says which requests changed (931);
// here each one is sealed before it is saved. Then, from time to time, every request is compared with its copy: it counts, never says whose, and leaves the copy as Supabase has it.
// Only the job writes, one at a time: each write looks at the lease, so that a run that was left behind cannot put back an old phone.
export type ContactCopyEnv={CONTACTO_D1?:D1Database;CONTACT_KEYS?:string;NEXT_PUBLIC_SUPABASE_URL?:string;SUPABASE_SERVICE_ROLE_KEY?:string};
type Row={id:string;owner:string|null;phone:string|null;email:string|null};
type Kept={item:string;owner:string;key_name:string;sealed:string};
type Pass={after:string|null;same:number;/** Something else, another owner, or it does not open. */other:number;/** Supabase has it, the copy not. */missing:number;/** Only the copy has it. */extra:number;/** Sealed again with the last key. */resealed:number};
const TAKE=100,PAGE=200,RUN_MS=20_000,LEASE_MS=90_000,DAY_MS=86_400_000,/** While it is tried, or after a difference. */SOON_MS=10*60_000,/** How long it is kept who read what. */KEPT_MS=180*DAY_MS;
const LEASED="exists(select 1 from contact_state where k='lease' and v=?1)",START:Pass={after:null,same:0,other:0,missing:0,extra:0,resealed:0};
const put=(db:D1Database,lease:string,k:string,v:string)=>db.prepare(`update contact_state set v=?3 where k=?2 and ${LEASED}`).bind(lease,k,v);
const empty=(c:Contact)=>!c.phone&&!c.email;
/** Never the text of an error: it could carry a contact. Only the name of the function and its number. */
const said=(e:unknown)=>e instanceof Error?/^contact_copy_\w+ \d{3}$/.test(e.message)||e.message==='lease'||e.message==='no key'?e.message:e.name:'failed';

export async function runContactCopy(env:ContactCopyEnv,/** Nobody wrote anything since the last question (cron/still.ts). */rested=false,clock:()=>number=Date.now,rpc:SourceRpc=supabaseRpc(env)):Promise<void>{
 const db=env.CONTACTO_D1;if(!db)return;
 let lease='';
 try{
  const st=new Map((await db.prepare('select k,v from contact_state').all<{k:string;v:string}>()).results.map(r=>[r.k,r.v])),now=clock(),mode=st.get('mode');
  if(st.get('schema')!=='1')return;
  if(now-Number(st.get('tidied'))>DAY_MS)await db.batch([db.prepare('delete from contact_reads where at<?1').bind(now-KEPT_MS),db.prepare("update contact_state set v=?1 where k='tidied'").bind(String(now))]);
  if(rested||(mode!=='compare'&&mode!=='on'))return;
  const keys=keysOf(env.CONTACT_KEYS);if(!keys)throw new Error('no key');
  const mine=`${now+LEASE_MS}:${crypto.randomUUID()}`;
  if(!(await db.prepare("update contact_state set v=?1 where k='lease' and cast(v as integer)<?2 returning k").bind(mine,now).all()).results.length)return;
  lease=mine;
  /** All or nothing, and only while the lease is ours. */
  const write=async(list:D1Statement[])=>{const r=await db.batch<{n:number}>([...list,db.prepare(`select count(*) n from contact_state where k='lease' and v=?1`).bind(lease)]);if(r.at(-1)?.results[0]?.n!==1)throw new Error('lease');};
  const keep=async(r:Row):Promise<D1Statement>=>{
   if(!r.owner||empty(r))return db.prepare(`delete from contacts where kind='request' and item=?2 and ${LEASED}`).bind(lease,r.id);
   const {key,sealed}=await seal(keys,'request',r.id,r.owner,{phone:r.phone,email:r.email});
   return db.prepare(`insert into contacts(kind,item,owner,key_name,sealed,at) select 'request',?2,?3,?4,?5,?6 where ${LEASED} and not exists(select 1 from contact_gone where owner=?3)
    on conflict(kind,item) do update set owner=excluded.owner,key_name=excluded.key_name,sealed=excluded.sealed,at=excluded.at`).bind(lease,r.id,r.owner,key,sealed,clock());
  };
  const ask=async<T>(name:string,args:Record<string,unknown>)=>{const a=await rpc(name,args);if(!Array.isArray(a))throw new Error(`${name} 000`);return a as T[];};

  // What changed. An answer without rows says that nothing was missing when it was asked.
  let done:{id:string;v:string}[]=[],asked=now;
  for(;;){
   asked=clock();
   const rows=await ask<Row&{v:string}>('contact_copy_take',{p_done:done,p_limit:TAKE});
   if(!rows.length)break;
   await write(await Promise.all(rows.map(keep)));
   done=rows.map(({id,v})=>({id,v}));
   if(clock()-now>RUN_MS)return;// the next minute goes on; without `fresh`, Supabase answers
  }
  await write([put(db,lease,'fresh',String(asked))]);

  // Every request against its copy, a page at a time.
  const last=st.get('done')?JSON.parse(st.get('done')!) as {at:number}:null;let pass:Pass|null=st.get('pass')?JSON.parse(st.get('pass')!) as Pass:null;
  if(!pass&&(!last||now-last.at>(mode==='on'&&st.get('trust')==='1'?DAY_MS:SOON_MS)))pass=START;
  while(pass&&clock()-now<=RUN_MS){
   const p:Pass={...pass},rows=await ask<Row&{waits:boolean}>('contact_copy_page',{p_after:p.after,p_limit:PAGE}),end=rows.length<PAGE,to=rows.at(-1)?.id??'';
   const kept=new Map((await db.prepare("select item,owner,key_name,sealed from contacts where kind='request' and item>?1 and(?2=1 or item<=?3)").bind(p.after??'',end?1:0,to).all<Kept>()).results.map(k=>[k.item,k]));
   const fix:Row[]=[];
   for(const r of rows){
    const k=kept.get(r.id);kept.delete(r.id);
    if(r.waits)continue;// it changed right now: the next minute brings it
    if(!k){if(!empty(r)){p.missing++;fix.push(r);}else p.same++;continue;}
    const c=await open(keys,'request',k.item,k.owner,k.key_name,k.sealed).catch(()=>null);
    if(!c||k.owner!==r.owner||c.phone!==r.phone||c.email!==r.email){p.other++;fix.push(r);}
    else{p.same++;if(k.key_name!==keys.last){p.resealed++;fix.push(r);}}
   }
   for(const item of kept.keys()){p.extra++;fix.push({id:item,owner:null,phone:null,email:null});}
   p.after=to;
   const {after:_,...count}=p;void _;
   await write([...await Promise.all(fix.map(keep)),...end?[put(db,lease,'pass',''),put(db,lease,'done',JSON.stringify({at:clock(),...count})),put(db,lease,'trust',p.other?'0':'1')]:[put(db,lease,'pass',JSON.stringify(p))]]);
   pass=end?null:p;
  }
 }catch(e){console.error('[contact] copy',said(e));}
 finally{if(lease)await db.prepare("update contact_state set v='' where k='lease' and v=?1").bind(lease).run().catch(()=>{});}
}
