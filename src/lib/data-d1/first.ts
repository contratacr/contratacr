import type {D1Database,D1Statement} from '../directory/d1/read';
import type {SourceRpc} from '../directory/d1/sync';
import {COPY_SCHEMA,notPending,removeStatements,storeStatements,type TableAnswer} from './sync';
import {PromiseTimeoutError,withPromiseTimeout} from '../promise-timeout';
import {AREAS,LED,TABLES,areaOf,decodeRow,sameContent,type Area} from './tables';

// Areas that D1 saves first (docs/infra/escrituras-d1.md). A write leaves the row and a note of its key in one transaction of D1;
// the note is what must still reach Supabase, and it is only deleted when Supabase has answered with the row that resulted.
//  · `leads` (copy_state) says whether D1 is the one that knows. Only the cron changes it: to 1 with the copy complete and recent
//    and the function of Supabase in place; to 0 with the switch off and nothing left to send. Every write looks at it in its own transaction.
//  · One note for each key, with what the row is when it is sent: ten quick taps are one or two calls, and the last one wins.
//  · One sender for each key at a time (`lease`), and Supabase refuses what arrives after its time: an old one never lands on a new one.
//  · The copy does not touch a key that has a note (sync.ts). It never writes a note itself: there is no way round in a circle.

export type LedChange={table:string;put:Record<string,unknown>[];/** What was already saved changes too. */replace?:boolean;/** Only these columns, in what was already saved. */set?:readonly string[]}|{table:string;del:string[]}
 /** One row, or, when this person already has one like it, the columns `set` in that one. `like`: a condition on that row `t`; `?3` is the new row. */
 |{table:string;one:Record<string,unknown>;like:string;set:readonly string[]}
 |Act;
/** An action of a person that is done once and only `when` it is allowed, over several rows (migration 0027). In every piece of SQL: `?1` the person,
 * `?4` the `args` (`arg`), `?2` and `?3` taken. `keys`: the notes, first the row that the others need in Supabase; `steps` say where
 * their condition goes; `answer`: what is kept and given again if the same action is asked again. */
export type Act={act:string;input:string;args:Record<string,unknown>;when:string;keys:readonly string[];/** More notes: a select of their `k`, asked before the steps. */keysOf?:string;steps:readonly ((done:string)=>string)[];answer:string;/** Whoever asked waits until it was sent once. */wait?:true};
export const arg=(name:string)=>`json_extract(?4,'$.${name}')`;
export type ActAnswer={value:unknown}|{error:{code:string;message:string}};
/** Rows whose `column` has one of `values`; with `of`, the identifier of a row of that table whose column has one of them. First the rows that depend on others. */
export type Forgotten={table:string;column:string;values:string[];of?:readonly [table:string,column:string]}[];

const LEASE_MS=20_000,/** What Supabase receives after this is refused; well before someone else may send it. */UNTIL_MS=12_000,TAKE=20,/** What a person did is remembered this long. */DAY_MS=86_400_000,GROUP=400_000,RUN_MS=15_000,FRESH_MS=3*60_000,LATE_MS=3_600_000,/** As one call to Supabase (copy.ts) and a little more. */SETTLE_MS=5_000,ASK_MS=1_500,/** As the reads (copy.ts). */RECENT_MS=10*60_000;
export const withoutPendingTable=(e:unknown)=>e instanceof Error&&/(no such (table|column)|has no column named).*(pending_writes|copy_state|first_actions|proposal_tells|application_tells|review_tells|reply_tells|dir_place_replies|dir_place_facts|revision|menu_version|origin|shared|created_at|acts|refused)/i.test(e.message);
const spec=(area:Area)=>LED[area]!;
/** area_apply (837) serves several areas: it is told the tables, only those that are sent, so that one whose function is not there yet does not hold back the others. */
const named=(area:Area,tables:readonly string[])=>spec(area).apply==='area_apply'?{p_tables:tables}:{};
const TOLD=(Object.keys(LED) as Area[]).filter(a=>LED[a]!.told).map(a=>`'${a}'`).join();
const count=(r:{meta?:{changes?:number}}|undefined)=>r?.meta?.changes??0;

/** The copy of an area can be believed: complete, of this database (`s`), with no write halfway and not older than `since`. */
const ready=(a:string,s:string,since:number)=>`(select count(*) from copy_state c where c.area=${a} and((c.k='schema' and c.v='${COPY_SCHEMA}') or (c.k='source' and c.v=${s}) or (c.k='complete' and c.v='1') or (c.k='walk_on' and c.v<>'1') or (c.k='hold' and c.v='0') or (c.k='fresh_at' and cast(c.v as integer)>=${Math.floor(since)})))=6`;
/** The same, as recent as a read asks, for what another area looks at. */
export const recentCopy=(area:Area,s:string,now:number)=>ready(`'${area}'`,s,now-RECENT_MS);
/** The same for the areas whose tables its reads join. */
const allReady=(area:Area,s:string,since:number)=>[area,...AREAS[area].needs??[]].map(a=>ready(`'${a}'`,s,since)).join(' and ');

/** D1 is the one that knows. */
export const leading=(area:Area,now:number)=>(a:string,s:string)=>`(select count(*) from copy_state c where c.area=${a} and((c.k='leads' and c.v='1') or (c.k='schema' and c.v='${COPY_SCHEMA}') or (c.k='source' and c.v=${s})))=3${spec(area).shared?` and ${allReady(area,s,now-RECENT_MS)}`:''}`;
/** Does an action and notes it. False: D1 is not the one that knows, or it is not clearly allowed, and nothing was written. */
export async function actInD1(db:D1Database,area:Area,source:string,owner:string,change:Act,now=Date.now()):Promise<ActAnswer|false>{
 const n=crypto.randomUUID(),who=[owner.toLowerCase(),change.act.toLowerCase(),n,JSON.stringify(change.args)],mine="area='"+area+"' and owner=?1 and id=?2";
 // In one transaction: the action is written only when it is allowed, and the rest only when it was written now.
 const done=`exists(select 1 from first_actions where ${mine} and n=?3) and ?4 is not null`;
 // Where what is refused is told (0051), the note also says every action it carries, and one that was refused is done again as if it were new.
 const told=!!spec(area).told,acts=told?[',acts',',json_array(?2)',",acts=json_insert(coalesce(pending_writes.acts,'[]'),'$[#]',?2)"]:['','',''];
 const [,...rest]=await db.batch<{n:string;input:string;result:string}>([
  ...(told?[db.prepare(`delete from first_actions where ${mine} and refused=1`).bind(who[0],who[1])]:[]),
  db.prepare(`insert into first_actions(area,owner,id,n,input,at) select '${area}',?1,?2,?3,?6,?7 where ?4 is not null and ${leading(area,now)(`'${area}'`,'?5')} and ${change.when} on conflict(area,owner,id) do nothing`).bind(...who,source,change.input,now),
  // A note that waits keeps its place: what others need is sent before them.
  ...change.keys.map((k,i)=>db.prepare(`insert into pending_writes(area,k,owner,n,at${acts[0]}) select '${area}',${k},?1,?3,?5${acts[1]} where ${done} on conflict(area,k) do update set owner=excluded.owner,n=excluded.n,next_at=0,tries=0${acts[2]}`).bind(...who,now+i)),
  ...(change.keysOf?[db.prepare(`insert into pending_writes(area,k,owner,n,at${acts[0]}) select '${area}',k.k,?1,?3,?5${acts[1]} from (${change.keysOf}) k where ${done} on conflict(area,k) do update set owner=excluded.owner,n=excluded.n,next_at=0,tries=0${acts[2]}`).bind(...who,now+change.keys.length)]:[]),
  ...change.steps.map(s=>db.prepare(s(done)).bind(...who)),
  db.prepare(`update first_actions set result=(${change.answer}) where ${mine} and n=?3 and ?4 is not null`).bind(...who),
  db.prepare(`select n,input,result from first_actions where ${mine}`).bind(who[0],who[1])]);
 const left=rest.at(-1)!.results[0];if(!left)return false;
 return left.n===n||left.input===change.input?{value:JSON.parse(left.result)}:{error:{code:'22023',message:'Action id reused'}};
}
/** What was answered to this same action, also when D1 is no longer the one that knows. False: it was not done here, or it was refused later. */
export async function answeredInD1(db:D1Database,area:Area,owner:string,change:Act):Promise<{value:unknown}|false>{
 const {results:[left]}=await db.prepare('select input,result from first_actions where area=?1 and owner=?2 and id=?3 and refused is null').bind(area,owner.toLowerCase(),change.act.toLowerCase()).all<{input:string;result:string}>();
 return left?.input===change.input&&{value:JSON.parse(left.result)};
}
/** Saves (or removes) and notes it. False: D1 is not the one that knows, and nothing was written. For `one`, the id of the row that was left. */
export async function saveInD1(db:D1Database,area:Area,source:string,owner:string,change:Exclude<LedChange,Act>,now=Date.now()):Promise<boolean|string>{
 const {table}=change,{tables,keys:natural}=spec(area),unique=tables[table]!,columns=Object.keys(TABLES[table]!),leads=leading(area,now);
 if('one' in change){
  const row=JSON.stringify({...change.one,id:crypto.randomUUID()}),found=`(select t.id from ${table} t where ${change.like} limit 1)`,of=(c:string)=>`json_extract(?3,'$.${c}')`;
  // In one transaction, so two taps at once leave one row.
  const [noted,,,left]=await db.batch<{id:string}>([
   db.prepare(`insert into pending_writes(area,k,owner,n,at) select ?1,json_array('${table}',coalesce(${found},${of('id')})),?4,?5,?6 where ${leads('?1','?2')} on conflict(area,k) do update set owner=excluded.owner,n=excluded.n,at=excluded.at,next_at=0,tries=0`).bind(area,source,row,owner.toLowerCase(),crypto.randomUUID(),now),
   db.prepare(`update ${table} set _h='',${change.set.map(c=>`${c}=${of(c)}`).join(',')} where id=${found} and ${leads('?1','?2')}`).bind(area,source,row),
   db.prepare(`insert into ${table}(_k,_h,_at,_seen,${columns.join(',')}) select json_array(${of('id')}),'',0,(select cast(v as integer) from copy_state where area=?1 and k='walk_run'),${columns.map(of).join(',')} where ${found} is null and ${leads('?1','?2')}`).bind(area,source,row),
   db.prepare(`select t.id from ${table} t where ${change.like} limit 1`).bind(null,null,row)]);
  return count(noted)>0&&(left!.results[0]?.id??true);
 }
 // Identifiers as the database writes them; twice the same one is once.
 const rows=new Map(('put' in change?change.put:[]).map(r=>{const o:Record<string,unknown>={...r,[unique[0]!]:owner};for(const c of unique)o[c]=String(o[c]).toLowerCase();return o;}).reverse().map(r=>[unique.map(c=>r[c]).join(),r]));
 const keys='del' in change?[[owner,...change.del].map(x=>x.toLowerCase())]:[...rows.values()].map(r=>unique.map(c=>String(r[c])));
 const at=new Date(now).toISOString().replace(/\.?0*Z$/,'+00:00');
 // `_k` as the source writes it (area_sync_sql).
 const made=JSON.stringify([...rows.values()].reverse().map(r=>{const id=crypto.randomUUID(),key=natural?.[table];return {...r,id,created_at:at,whole:1,_k:`[${(key?key.map(c=>r[c]):[id]).map(v=>JSON.stringify(v)).join(', ')}]`};}));
 const notes=JSON.stringify(keys.map(k=>JSON.stringify([table,...k])));
 const write='del' in change?db.prepare(`delete from ${table} where ${unique.map((c,i)=>`${c}=?${i+3}`).join(' and ')} and ${leads('?1','?2')}`).bind(area,source,...keys[0]!)
  :db.prepare(`insert into ${table}(_k,_h,_at,_seen,${columns.join(',')}) select json_extract(j.value,'$._k'),'',0,(select cast(v as integer) from copy_state where area='${areaOf(table)}' and k='walk_run'),${columns.map(c=>TABLES[table]![c]==='json'?`j.value->'$.${c}'`:`json_extract(j.value,'$.${c}')`).join(',')}`
   +` from json_each(?3) j where ${leads('?1','?2')} on conflict(${natural?.[table]?'_k':unique.join(',')}) do ${change.set?`update set _h='',${change.set.map(c=>`${c}=excluded.${c}`).join(',')}`:change.replace?`update set _h='',whole=1,${columns.filter(c=>TABLES[table]![c]==='json').map(c=>`${c}=excluded.${c}`).join(',')}`:'nothing'}`).bind(area,source,made);
 // The note goes first: without migration 0024 it is what fails, and withoutPendingTable knows it.
 const [noted]=await db.batch([db.prepare(`insert into pending_writes(area,k,owner,n,at) select ?1,j.value,?3,?4,?5 from json_each(?6) j where ${leads('?1','?2')} on conflict(area,k) do update set n=excluded.n,at=excluded.at,next_at=0,tries=0`).bind(area,source,owner.toLowerCase(),crypto.randomUUID(),now,notes),write]);
 return count(noted)>0;
}

type Taken={k:string;n:string;tries:number;table:string;row:Record<string,unknown>|null;owner:string;/** The actions that it carries. */acts:string[]};
type Answer={results:{k:string;ok:boolean}[];tables:(TableAnswer&{t:string})[]};
export type Delivery={sent:number;refused:number;/** Something was not sent, or its answer did not arrive. */failed:boolean};

/** Sends what is noted: of one person, or whatever is due. `force`: also what is waiting to be tried again. */
export async function deliver(db:D1Database,source:()=>SourceRpc,area:Area,o:{owner?:string;force?:boolean;clock?:()=>number}={}):Promise<Delivery>{
 const out:Delivery={sent:0,refused:0,failed:false},clock=o.clock??Date.now,begun=clock(),{apply,tables,take=TAKE,born,carry={},told}=spec(area),owner=o.owner?.toLowerCase()??null;
 let rpc:SourceRpc|undefined;
 while(clock()-begun<RUN_MS){
  const now=clock(),mark=crypto.randomUUID();
  // Taken and read in one transaction. A key that changes from here on gets another `n`, and is sent again.
  const [,...found]=await db.batch<Record<string,unknown>>([
   db.prepare('update pending_writes set lease=?2,taken=?3 where area=?1 and k in(select k from pending_writes where area=?1 and lease<=?4 and(?5=1 or next_at<=?4) and(?6 is null or owner=?6) order by at limit ?7)').bind(area,now+LEASE_MS,mark,now,o.force?1:0,owner,take),
   ...Object.entries(tables).map(([t,unique])=>db.prepare(`select p.k _pk,p.n _pn,p.tries _pt,p.owner _po${told?',p.acts _pa':''}${carry[t]?`,(${carry[t]}) _pc`:''},t.* from pending_writes p left join ${t} t on ${unique.map((c,i)=>`t.${c}=json_extract(p.k,'$[${i+1}]')`).join(' and ')} where p.area=?1 and p.taken=?2 and json_extract(p.k,'$[0]')='${t}'`).bind(area,mark))]);
  const taken:Taken[]=Object.keys(tables).flatMap((table,i)=>found[i]!.results.map(r=>({k:r._pk as string,n:r._pn as string,tries:Number(r._pt),table,owner:r._po as string,acts:r._pa==null?[]:JSON.parse(r._pa as string),row:r._k==null?null:{...decodeRow(table,r),...(born&&r._at===0?{born_here:true}:{}),...(carry[table]?{carried:r._pc==null?null:JSON.parse(r._pc as string)}:{})}})));
  if(!taken.length)return out;
  // What failed before goes alone: one that Supabase cannot read does not hold back the rest.
  const groups:Taken[][]=[];let size=0;
  for(const t of taken.sort((a,b)=>a.tries-b.tries)){
   const length=JSON.stringify(t.row).length,last=groups.at(-1);
   if(last&&!t.tries&&size+length<GROUP){last.push(t);size+=length;}else{groups.push([t]);size=length;}
  }
  let bad=0,again=taken.length===take;
  for(const [i,group] of groups.entries()){
   // No time left before the others may take them, or Supabase does not answer: what was not sent is free again.
   if(bad>1||clock()>now+UNTIL_MS-5_000){out.failed=true;await db.prepare('update pending_writes set lease=0 where area=?1 and taken=?2 and k in(select value from json_each(?3))').bind(area,mark,JSON.stringify(groups.slice(i).flat().map(t=>t.k))).run();break;}
   try{
    const a=await (rpc??=source())(apply,{...named(area,[...new Set(group.map(t=>t.table))]),p_writes:group.map(t=>({k:t.k,t:t.table,key:JSON.parse(t.k).slice(1),row:t.row})),p_until:new Date(now+UNTIL_MS).toISOString()}) as Answer;
    if(!Array.isArray(a?.results)||a.results.length!==group.length||!Array.isArray(a.tables)||a.tables.some(t=>!Object.hasOwn(tables,t.t)||!Number.isSafeInteger(t.at)))throw new Error(`${apply} answer`);
    const refused=a.results.filter(r=>!r.ok).map(r=>r.k);
    await owe(db,area,group.filter(t=>t.row&&refused.includes(t.k)),now);
    if(count((await db.batch(received(db,area,group,refused,a,mark))).at(-1)))again=true;
    out.sent+=group.length-refused.length;out.refused+=refused.length;
   }catch(e){
    // It may have been saved, or be on its way: nobody sends it again until its time is over (the lease stays).
    bad++;out.failed=true;console.error('[areas-d1] not sent yet',area,group.length,e instanceof Error?e.message.slice(0,120):'failed');
    const tries=Math.min(6,(group[0]!.tries??0)+1);
    await db.prepare('update pending_writes set tries=tries+1,next_at=?3 where area=?1 and taken=?2 and k in(select value from json_each(?4))').bind(area,mark,clock()+LEASE_MS*2**tries,JSON.stringify(group.map(t=>t.k))).run();
   }
  }
  if(out.failed||!again)return out;
 }
 return out;
}
/** Whether Supabase left it as it was sent. A 'no' to a change of something that was already there comes as the row it had. */
function taken(area:Area,t:Taken,refused:readonly string[],a:Answer):boolean{
 if(!t.row||refused.includes(t.k))return false;
 const key=(JSON.parse(t.k) as string[]).slice(1),unique=spec(area).tables[t.table]!,left=a.tables.find(x=>x.t===t.table)?.rows.find(({r})=>unique.every((c,i)=>String(r[c]).toLowerCase()===key[i]))?.r;
 const {empty='',already}=spec(area).told![t.table]!;
 // Where the row is found by what it is and not by its `id`, Supabase may have had it with another one.
 return left?sameContent(t.table,t.row,{...left,...(unique.includes('id')||!('id' in left)?{}:{id:t.row.id}),...(already&&left[already]===true?{[already]:t.row[already]}:{})}):t.row[empty]==='';
}
/** Who did what Supabase did not take is noted, to be told when they open that screen again, and those actions no longer count as done (docs/infra/lo-del-dueno-primero-d1.md, section 6). */
function told(db:D1Database,area:Area,group:readonly Taken[],refused:readonly string[],a:Answer):D1Statement[]{
 const {told:parts}=spec(area),lost=parts?group.filter(t=>t.acts.length&&!taken(area,t,refused,a)).map(t=>({owner:t.owner,part:parts[t.table]!.part,acts:t.acts})):[];if(!lost.length)return [];
 const text=JSON.stringify(lost),each="json_each(?1) j cross join json_each(j.value,'$.acts') i";
 return [db.prepare('delete from refused_changes where at<?1').bind(Date.now()-90*DAY_MS),
  db.prepare(`insert into refused_changes(actor,part,place_id,at) select x.input->>'$.actor',coalesce(x.input->>'$.part',j.value->>'$.part'),x.owner,max(x.at) from ${each} cross join first_actions x on x.area=?2 and x.owner=j.value->>'$.owner' and x.id=i.value where x.input->>'$.actor' is not null group by 1,2,3 on conflict(actor,part,place_id) do update set at=max(at,excluded.at)`).bind(text,area),
  db.prepare(`update first_actions set refused=1 where area=?2 and (owner,id) in(select j.value->>'$.owner',i.value from ${each})`).bind(text,area)];
}
/** What was done over a list that Supabase refused no longer counts as done: asked again, it is not answered that it is. Only what these notes carried: they keep the time of the first one. */
const undone=(db:D1Database,area:Area,keys:string):D1Statement[]=>area!=='guardados'?[]:[db.prepare(`delete from first_actions where area='guardados' and (owner,id) in(select x.owner,x.id from json_each(?1) j cross join pending_writes w on w.area='guardados' and w.k=j.value cross join first_actions x on x.area='guardados' and x.owner=w.owner
  where x.at>=w.at-1 and lower(x.input->>'$.listId')=json_extract(w.k,'$[1]') and(json_extract(w.k,'$[2]') is null or x.input->>'$.slug' in(select p.slug from dir_places p where p.id=json_extract(w.k,'$[2]'))))`).bind(keys)];
/** Whoever wrote these was told that they were saved (lib/reviews/votos-rechazados.ts). Before they leave the queue: stopped halfway, they are sent and noted again. */
async function owe(db:D1Database,area:Area,refused:readonly Taken[],now:number):Promise<void>{
 const {owed={}}=spec(area),notes=refused.filter(t=>Object.hasOwn(owed,t.table)).map(t=>{const k=JSON.parse(t.k) as string[];return {k:t.k,owner:t.owner,kind:area==='guardados'?'list':t.table==='review_reactions'?k[2]:t.table==='pro_review_votes'?'pro':'place',review:k[owed[t.table]!]};});
 if(!notes.length)return;
 try{await db.prepare("insert into refused_votes(owner,kind,review_id,k,at,next) select j.value->>'$.owner',j.value->>'$.kind',j.value->>'$.review',j.value->>'$.k',?2,?2 from json_each(?1) j where true on conflict(owner,kind,review_id) do update set k=excluded.k").bind(JSON.stringify(notes),now).run();}
 catch(e){if(!/no such table/i.test(String(e)))throw e;}// without 0045, as before
}
/** Supabase has them: the notes go, unless the key changed meanwhile, and the rows stay as Supabase answered them, with its time. */
function received(db:D1Database,area:Area,group:readonly Taken[],refused:readonly string[],a:Answer,mark:string):D1Statement[]{
 const {tables,within={}}=spec(area),keys=JSON.stringify(group.map(t=>t.k));
 // What depended on a row that Supabase does not take would wait for it forever.
 const orphans=Object.entries(within).flatMap(([child,[column,parent]])=>{
  const gone=refused.map(k=>JSON.parse(k) as string[]).filter(k=>k[0]===parent).map(k=>k[1]);if(!gone.length)return [];
  // When the note does not say its parent it stays, and brings what Supabase has: the row may have been there before, with another one.
  const at=tables[child]!.indexOf(column)+1;
  return [...(at?[db.prepare(`delete from pending_writes where area=?1 and json_extract(k,'$[0]')='${child}' and json_extract(k,'$[${at}]') in(select value from json_each(?2))`).bind(area,JSON.stringify(gone))]:[]),
   db.prepare(`delete from ${child} where ${column} in(select value from json_each(?1))`).bind(JSON.stringify(gone))];
 });
 return [...told(db,area,group,refused,a),...(refused.length?undone(db,area,JSON.stringify(refused)):[]),db.prepare('delete from pending_writes where area=?1 and k in(select value from json_each(?2)) and n in(select value from json_each(?3))').bind(area,keys,JSON.stringify(group.map(t=>t.n))),
  // The account or what was saved no longer exists: it does not stay here either.
  ...(refused.length?Object.entries(tables).map(([t,unique])=>db.prepare(`delete from ${t} where _k in(select x._k from json_each(?1) j cross join ${t} x on ${unique.map((c,i)=>`x.${c}=json_extract(j.value,'$[${i+1}]')`).join(' and ')} where json_extract(j.value,'$[0]')='${t}') and ${notPending(t,unique,c=>`${t}.${c}`)}`).bind(JSON.stringify(refused))):[]),...orphans,
  ...a.tables.flatMap(t=>[...removeStatements(db,t.t,t.gone,t.at,true),...storeStatements(db,t.t,t.rows,t.at,0,true)]),
  // Changed while it was being sent: free, to be sent now.
  spec(area).told?db.prepare("update pending_writes set lease=0,acts=(select json_group_array(i.value) from json_each(acts) i where i.key>=coalesce((select e.value->>1 from json_each(?4) e where e.value->>0=pending_writes.k),0)) where area=?1 and taken=?2 and k in(select value from json_each(?3))").bind(area,mark,keys,JSON.stringify(group.map(t=>[t.k,t.acts.length])))
   :db.prepare('update pending_writes set lease=0 where area=?1 and taken=?2 and k in(select value from json_each(?3))').bind(area,mark,keys)];
}

const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms));
/** Whether nothing of this person is left to send, after sending it. For a write that goes to Supabase first: whoever asked waits for it, so it takes `limit`
 * at most. Throws if D1 does not say in time whether there is something; false if there is and it was not sent. */
export async function settle(db:D1Database,source:()=>SourceRpc,area:Area,owner:string,limit=SETTLE_MS):Promise<boolean>{
 const end=Date.now()+limit,within=<T>(work:PromiseLike<T>,most=limit)=>withPromiseTimeout(work,Math.max(1,Math.min(most,end-Date.now())),'area copy: settle timeout');
 for(let i=0;i<4;i++){
  const {results}=await within(db.prepare('select 1 x from pending_writes where owner=?1 and area=?2 limit 1').bind(owner.toLowerCase(),area).all(),ASK_MS);
  if(!results.length)return true;
  if(i)await pause(400);// someone is sending it
  // Out of time, what is being sent goes on: its lease covers it.
  const r=await within(deliver(db,source,area,{owner,force:true})).catch(e=>{if(e instanceof PromiseTimeoutError)return {failed:true};throw e;});
  if(r.failed)return false;
 }
 return false;
}

/** See forgetFirst (copy.ts). Waits for what is being sent: it would land after the deletion. */
export async function forget(db:D1Database,area:Area,ids:()=>Promise<Forgotten>,wait=LEASE_MS+2_000):Promise<boolean>{
 const {results:[state]}=await db.prepare("select (select v from copy_state where area=?1 and k='leads') leads,exists(select 1 from pending_writes where area=?1) pending").bind(area).all<{leads:string|null;pending:number}>();
 if(state?.leads!=='1'&&!state?.pending)return false;
 const {tables}=spec(area),all=(await ids()).filter(x=>x.values.length).map(x=>({...x,at:tables[x.table]!.indexOf(x.column)+1,list:JSON.stringify(x.values.map(v=>v.toLowerCase())),
  among:(p:string)=>x.of?`(select o.id from ${x.of[0]} o where o.${x.of[1]} in(select value from json_each(${p})))`:`(select value from json_each(${p}))`}));
 // A column that is not in the key of the note: the rows of D1 say which notes.
 const which=(x:(typeof all)[number])=>`area=?1 and ${x.at?`json_extract(k,'$[0]')='${x.table}' and json_extract(k,'$[${x.at}]') in${x.among('?2')}`:`k in(select json_array('${x.table}',${tables[x.table]!.map(c=>`t.${c}`).join(',')}) from ${x.table} t where t.${x.column} in${x.among('?2')})`}`;
 for(const end=Date.now()+wait;all.length;){
  const now=Date.now(),busy=await db.batch<{n:number}>(all.map(x=>db.prepare(`select count(*) n from pending_writes where ${which(x)} and lease>?3`).bind(area,x.list,now)));
  if(!busy.some(r=>r.results[0]?.n))break;
  if(now>end)throw new Error('area copy: pending writes timeout');
  await pause(500);
 }
 if(all.length)await db.batch(all.flatMap(x=>[db.prepare(`delete from pending_writes where ${which(x)}`).bind(area,x.list),db.prepare(`delete from ${x.table} where ${x.column} in${x.among('?1')}`).bind(x.list)]));
 return true;
}

/** Every minute (sync.ts): sends what is left, also with the switches off, and says whether D1 is the one that knows. How many it sent. Never throws. */
export async function drainFirst(db:D1Database,rpc:SourceRpc,source:string,env:Record<string,unknown>,clock:()=>number=Date.now):Promise<number>{
 let sent=0;
 for(const area of Object.keys(LED) as Area[])try{
  const look=async()=>(await db.prepare("select (select v from copy_state where area=?1 and k='leads') leads,(select v from copy_state where area=?1 and k='schema') schema,(select count(*) from pending_writes where area=?1) n,(select min(at) from pending_writes where area=?1) oldest").bind(area).all<{leads:string|null;schema:string|null;n:number;oldest:number|null}>()).results[0]!;
  let now=await look();
  if(now.n){
   sent+=(await deliver(db,()=>rpc,area,{clock})).sent;now=await look();
   if(now.n&&now.oldest!==null&&clock()-now.oldest>LATE_MS)console.error('[areas-d1] writes waiting for more than an hour',area,now.n);
  }
  const {sync,read,write,also=[],needs=[]}=AREAS[area],wanted=now.schema===COPY_SCHEMA&&[sync,read,write!,...also,...needs.map(a=>AREAS[a].sync)].every(k=>env[k]==='1');// `schema`: the immediate switch
  // Where what is refused is told, also those that a note still carries stay.
  if(now.leads!==null&&(spec(area).within||spec(area).told))await db.prepare(spec(area).told?`delete from first_actions where area='${area}' and at<?1 and not exists(select 1 from pending_writes w,json_each(w.acts) i where w.area='${area}' and w.owner=first_actions.owner and i.value=first_actions.id)`
   :`delete from first_actions where area not in(${TOLD}) and at<?1 and not exists(select 1 from pending_writes w where w.n=first_actions.n)`).bind(clock()-DAY_MS).run();
  if(wanted&&now.leads==='0'){
   // Supabase must be able to receive them (836 to 839), and the copy must have everything: complete, recent and with no write halfway.
   await rpc(spec(area).apply,{...named(area,Object.keys(spec(area).tables).filter(t=>!spec(area).later?.includes(t))),p_writes:[],p_until:new Date(clock()+UNTIL_MS).toISOString()});
   const r=await db.prepare(`update copy_state set v='1' where area=?1 and k='leads' and v='0' and ${allReady(area,'?2',clock()-FRESH_MS)}`).bind(area,source).run();
   if(r.meta?.changes)console.log('[areas-d1] D1 saves first',area);
  }else if(!wanted&&now.leads==='1'){
   const r=await db.prepare("update copy_state set v='0' where area=?1 and k='leads' and not exists(select 1 from pending_writes where area=?1)").bind(area).run();
   if(r.meta?.changes)console.log('[areas-d1] Supabase saves first',area);
  }
 }catch(e){if(!withoutPendingTable(e))console.error('[areas-d1] pending writes',area,e instanceof Error?e.message.slice(0,120):'failed');}
 return sent;
}
