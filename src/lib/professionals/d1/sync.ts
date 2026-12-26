import type {D1Database,D1Statement} from '../../directory/d1/read';
import {sourceHost,supabaseRpc,type DirectorySyncEnv,type SourceRpc} from '../../directory/d1/sync';
import {businessNameOnly} from '../public-name';

// Keeps the copy of the public professional profiles in Cloudflare D1 up to date (docs/infra/profesionales-d1.md). Same design as
// the directory (directory/d1/sync.ts), in the same D1 database with its own tables. Every minute, and right after a decision
// of the panel (index.ts): the changes the source noted, those that left first. On the first load, once a day and after a gap:
// fingerprints of every profile, and only the data of those that differ.

export const PRO_SCHEMA='1';
export type ProfessionalsSyncEnv=DirectorySyncEnv&{PROFESSIONALS_D1_SYNC?:string;PROFESSIONALS_D1_READ?:string;NEXT_INC_CACHE_R2_BUCKET?:{put(key:string,value:string):Promise<unknown>}};
type Json=Record<string,unknown>;
type Service={active?:boolean;category?:string;name?:string;priceAmount?:number|null};
/** One profile as prof_sync_export (migration 793) returns it, with its fingerprint. */
export type SourceProfile={h:string;p:Json&{id:string;slug:string};x:Json;k:{created:number;provincia_id:string|null;canton_id:string|null;search_provincias:string[]|null;search_cantones:string[]|null;names:string[]}};
export type ProfilesAnswer={at:number;rows:SourceProfile[];gone:string[]};
type Changes=ProfilesAnswer&{ids:number[];gap:boolean;more:boolean};
export type ProfessionalsSyncReport={ran:boolean;written:number;removed:number;compared:number;complete:boolean;reason?:string};

const ROWS=25,LIST=200,RUN_MS=20_000,LEASE_MS=60_000,DAY_MS=86_400_000;
/** A comparison that would remove more than this is not believed: the pages go back to the source until someone looks. */
const suspicious=(gone:number,total:number)=>gone>Math.max(20,total*0.2);
const strings=(v:unknown):string[]=>Array.isArray(v)?v.filter((x):x is string=>typeof x==='string'):[];

/** The columns of the copy. What the application would drop before answering a visitor is not kept: services that are off
 * leave only their category (it decides which trades are shown), certifications only their number in the card; a profile
 * that shows only the business name keeps that name in place of the person's. */
export function encodeProfile({h,p,x,k}:SourceProfile){
 const {full_name,avatar_url,province,canton,portfolio_items,certifications,cv_profile,social_links,work_hours,coverage_areas,...card}=p;
 const services=Array.isArray(p.services)?(p.services as (Service|null)[]).filter((s):s is Service=>!!s&&typeof s==='object').map(s=>s.active!==false&&(s.category||s.name)?s:{category:s.category,active:false}):p.services;
 const priced=Array.isArray(services)&&services.some(s=>s.active!==false&&typeof s.priceAmount==='number'&&s.priceAmount>0);
 const s={...card,services,pricing:priced?null:p.pricing,whatsapp:'',hasWhatsapp:x.hasWhatsapp,hasCallPhone:x.hasCallPhone,followers:x.followers,
  coverage_areas:Array.isArray(coverage_areas)?(coverage_areas as Json[]).map(a=>({level:a?.level??(a?.cantonId?'canton':''),cantonName:a?.cantonName})):null,
  certifications:Array.isArray(certifications)?certifications.map(()=>0):null,
  profiles:{full_name:businessNameOnly(p)??full_name,avatar_url},provincias:province==null?null:{name:province},cantones:canton==null?null:{name:canton}};
 const d={portfolio_items,certifications,cv_profile,social_links,phone:x.phone,cvFile:x.cvFile,moved:x.moved,reviews:x.reviews,offers:x.offers,jobs:x.jobs};
 const lower=(v:unknown)=>typeof v==='string'?v.toLowerCase():null;
 const tags=([['p',p.professions],['s',Array.isArray(p.services)?(p.services as (Service|null)[]).map(y=>y?.category):[]],['i',p.insurance_networks],['cp',p.coverage_provincias],['sp',k.search_provincias],['sc',k.search_cantones]] as const)
  .flatMap(([kind,values])=>[...new Set(strings(values))].map(v=>[kind,v]));
 return {id:p.id,names:[...new Set([p.slug,...k.names])],tags,row:{h,ver:p.verification_status??null,cat:p.category_id??null,prov:k.provincia_id,cant:k.canton_id,vid:+(p.videoconsulta===true),country:+(p.coverage_country===true),
  ra:p.rating_avg??null,rc:p.review_count??null,verified:p.is_verified==null?null:+(p.is_verified as boolean),hr:p.hourly_rate??null,created:k.created,bio:lower(p.bio),bn:lower(p.business_name),
  wh:work_hours==null?null:JSON.stringify(work_hours),s:JSON.stringify(s),d:JSON.stringify(d)}};
}
const COLUMNS=['h','ver','cat','prov','cant','vid','country','ra','rc','verified','hr','created','bio','bn','wh','s','d'] as const;
const ID="json_extract(j.value,'$.id')";
// Neither removed nor written by a newer answer.
const ALLOWED=`not exists(select 1 from pro_gone g where g.id=${ID} and g.at>=?2) and not exists(select 1 from pro o where o.id=${ID} and o.at>?2)`;
const IDS='(select value from json_each(?1))';

async function store(db:D1Database,profiles:readonly SourceProfile[],at:number,run:number):Promise<void>{
 if(!profiles.length)return;
 const rows=JSON.stringify(profiles.map(encodeProfile));
 // A bound value holds 2 MB at most.
 if(rows.length>600_000&&profiles.length>1){const half=profiles.length>>1;await store(db,profiles.slice(0,half),at,run);return store(db,profiles.slice(half),at,run);}
 const old=`(select ${ID} from json_each(?1) j where ${ALLOWED})`;
 await db.batch([
  db.prepare(`delete from pro_tag where id in ${old}`).bind(rows,at),
  db.prepare(`delete from pro_name where id in ${old}`).bind(rows,at),
  db.prepare(`insert or ignore into pro_tag(k,v,id) select json_extract(t.value,'$[0]'),json_extract(t.value,'$[1]'),${ID} from json_each(?1) j cross join json_each(j.value,'$.tags') t where ${ALLOWED}`).bind(rows,at),
  db.prepare(`insert or replace into pro_name(slug,id) select t.value,${ID} from json_each(?1) j cross join json_each(j.value,'$.names') t where ${ALLOWED}`).bind(rows,at),
  db.prepare(`insert into pro(id,at,seen,${COLUMNS.join(',')}) select ${ID},?2,?3,${COLUMNS.map(c=>`json_extract(j.value,'$.row.${c}')`).join(',')} from json_each(?1) j where ${ALLOWED}`
   +` on conflict(id) do update set ${['at','seen',...COLUMNS].map(c=>`${c}=excluded.${c}`).join(',')}`).bind(rows,at,run),
 ]);
}
async function remove(db:D1Database,ids:readonly string[],at:number):Promise<number>{
 if(!ids.length)return 0;
 const s=JSON.stringify(ids),[r]=await db.batch([db.prepare(`delete from pro where id in ${IDS} and at<=?2`).bind(s,at),
  ...['pro_tag','pro_name'].map(t=>db.prepare(`delete from ${t} where id in ${IDS} and id not in(select id from pro)`).bind(s)),
  db.prepare('insert into pro_gone(id,at) select value,?2 from json_each(?1) where true on conflict(id) do update set at=max(at,excluded.at)').bind(s,at)]);
 return r?.meta?.changes??0;
}
/** Removals first, then the profiles. How many profiles really left. */
export async function applyProfiles(db:D1Database,r:ProfilesAnswer,run:number):Promise<number>{
 if(!Array.isArray(r?.rows)||!Array.isArray(r.gone)||!Number.isSafeInteger(r.at))throw new Error('prof_sync answer');
 const removed=await remove(db,r.gone,r.at);
 await store(db,r.rows,r.at,run);
 return removed;
}
const setState=(db:D1Database,values:Record<string,string|number>):D1Statement[]=>Object.entries(values).map(([k,v])=>db.prepare('insert into pro_state(k,v) values(?1,?2) on conflict(k) do update set v=excluded.v').bind(k,String(v)));

/** Copies what the source noted, page by page. Returns only when there is nothing left, or `late` (caughtUp=false). Used by the
 * cron and, without waiting for it, by the panel: `at` puts their answers in order. `confirm` false: the next run confirms. */
export async function takeChanges(db:D1Database,rpc:SourceRpc,run:number,late:()=>boolean,clock:()=>number=Date.now,confirm=true):Promise<{written:number;removed:number;caughtUp:boolean;gap:boolean}>{
 const out={written:0,removed:0,caughtUp:false,gap:false};let done:number[]=[];
 while(!late()){
  const askedAt=clock(),r=await rpc('prof_sync_changes',{p_done:done,p_limit:ROWS}) as Changes;
  if(!Array.isArray(r?.ids))throw new Error('prof_sync_changes answer');
  // The source was not noting changes: compare everything, from a minute later (a change being saved right now is not noted).
  if(r.gap){out.gap=true;run++;await db.batch(setState(db,{complete:0,walk_on:1,walk_run:run,walk_cursor:'',walk_from:askedAt+50_000}));}
  out.removed+=await applyProfiles(db,r,run);out.written+=r.rows.length;done=r.ids;
  // Nothing more was noted: up to date as of this question. A failed refresh of the panel before it is covered too.
  if(!r.more){out.caughtUp=true;await db.batch([...setState(db,{fresh_at:askedAt}),db.prepare("update pro_state set v='0' where k='hold' and cast(v as integer)<?1").bind(askedAt)]);
   if(!done.length||!confirm)break;
   // Tells the source that these notes were copied, and takes whatever came meanwhile.
  }else out.caughtUp=false;
 }
 return out;
}

/** Costa Rica hour, for the daily comparison. */
const hourCR=(now:number)=>new Date(now-6*3_600_000).getUTCHours();

const comparisonDue=(st:Map<string,string>,now:number)=>now-Number(st.get('walk_done_at')??0)>DAY_MS*0.8&&[2,3,4].includes(hourCR(now));

/** The copy is complete and only waits for changes: the question of the minute (cron/pending.ts) can speak for it. */
export async function copyReady(db:D1Database,source:string,now:number):Promise<boolean>{
 const st=new Map((await db.prepare('select k,v from pro_state').all<{k:string;v:string}>()).results.map(r=>[r.k,r.v]));
 return st.get('schema')===PRO_SCHEMA&&!!source&&st.get('source')===source&&st.get('complete')==='1'&&st.get('walk_on')!=='1'&&!(Number(st.get('pause_until')??0)>now)&&!comparisonDue(st,now);
}
/** Nothing changed until `askedAt`: as at the end of takeChanges. Never earlier than what another run already said. */
export async function copyQuiet(db:D1Database,askedAt:number):Promise<void>{
 await db.prepare("update pro_state set v=case k when 'hold' then '0' else ?1 end where(k='fresh_at' and cast(v as integer)<cast(?1 as integer)) or (k='hold' and v<>'0' and cast(v as integer)<cast(?1 as integer))").bind(String(askedAt)).run();
}

export async function syncProfessionalsCopy(db:D1Database,rpc:SourceRpc,source:string,clock:()=>number=Date.now):Promise<ProfessionalsSyncReport>{
 const report:ProfessionalsSyncReport={ran:false,written:0,removed:0,compared:0,complete:false},begun=clock();
 const read=async()=>new Map((await db.prepare('select k,v from pro_state').all<{k:string;v:string}>()).results.map(r=>[r.k,r.v]));
 let st=await read();const n=(k:string)=>Number(st.get(k)??0);
 if(st.get('schema')!==PRO_SCHEMA)return {...report,reason:'schema'};
 if(!source||(st.get('source')&&st.get('source')!==source))return {...report,reason:'source'};// never two databases in one copy
 if(n('pause_until')>begun)return {...report,reason:'paused'};
 const lease=await db.prepare("update pro_state set v=?1 where k='lease' and cast(v as integer)<?2").bind(String(begun+LEASE_MS),begun).run();
 if(lease.meta?.changes!==1)return {...report,reason:'busy'};
 report.ran=true;
 const late=()=>clock()-begun>RUN_MS;
 try{
  if(!st.get('source'))await db.batch(setState(db,{source}));
  const c=await takeChanges(db,rpc,n('walk_run'),late,clock);report.written=c.written;report.removed=c.removed;
  st=await read();const now=clock();
  if(c.caughtUp&&st.get('walk_on')!=='1'&&(st.get('complete')!=='1'||comparisonDue(st,now))){
   await db.batch(setState(db,{walk_on:1,walk_run:n('walk_run')+1,walk_cursor:'',walk_from:now}));st=await read();
  }
  while(c.caughtUp&&st.get('walk_on')==='1'&&n('walk_from')<=clock()&&!late()){
   const run=n('walk_run'),r=await rpc('prof_sync_list',{p_after:st.get('walk_cursor')||null,p_limit:LIST}) as {at:number;rows:[string,string][];next:string|null};
   if(!Array.isArray(r?.rows))throw new Error('prof_sync_list answer');
   const ids=JSON.stringify(r.rows.map(x=>x[0])),[,have]=await db.batch<{id:string;h:string}>([db.prepare(`update pro set seen=?2 where id in ${IDS} and seen<>?2`).bind(ids,run),db.prepare(`select id,h from pro where id in ${IDS}`).bind(ids)]);
   const known=new Map(have!.results.map(x=>[x.id,x.h])),want=r.rows.filter(([id,h])=>known.get(id)!==h).map(x=>x[0]);report.compared+=r.rows.length;
   for(let i=0;i<want.length;i+=ROWS){
    // The page is asked for again when there was no time for all of it: what is already copied is skipped then.
    if(late())return report;
    const a=await rpc('prof_sync_rows',{p_ids:want.slice(i,i+ROWS)}) as ProfilesAnswer;report.removed+=await applyProfiles(db,a,run);report.written+=a.rows.length;
   }
   if(r.next){await db.batch(setState(db,{walk_cursor:r.next}));st.set('walk_cursor',r.next);continue;}
   const [left,total]=await db.batch<{id:string;n:number}>([db.prepare('select id from pro where seen<?1').bind(run),db.prepare('select count(*) n from pro')]);
   const lost=left!.results.map(x=>x.id);
   if(suspicious(lost.length,total!.results[0]?.n??0)){
    console.error('[profesionales-d1] comparison would remove too many profiles; copy switched off');
    await db.batch(setState(db,{complete:0,walk_on:0,pause_until:clock()+DAY_MS}));
   }else{
    report.removed+=await remove(db,lost,r.at);
    await db.batch([...setState(db,{complete:1,walk_on:0,walk_cursor:'',walk_done_at:clock()}),db.prepare('delete from pro_gone where at<?1').bind(r.at-2*DAY_MS*1000)]);
   }
   break;
  }
 }catch(e){
  // The next minute tries again: one small question a minute is no load.
  report.reason=e instanceof Error?e.message.slice(0,120):'failed';
  console.error('[profesionales-d1] sync stopped',report.reason);
 }finally{
  report.complete=(await read().catch(()=>st)).get('complete')==='1';
  await db.prepare("update pro_state set v='0' where k='lease'").run().catch(()=>{});
 }
 return report;
}

/** Cron entry (cloudflare-worker.js). Does nothing without PROFESSIONALS_D1_SYNC=1 and the database. */
export async function runProfessionalsCopySync(env:ProfessionalsSyncEnv):Promise<void>{
 if(env.PROFESSIONALS_D1_SYNC!=='1'||!env.DIRECTORIO_D1||!env.SUPABASE_SERVICE_ROLE_KEY)return;
 const host=sourceHost(env.NEXT_PUBLIC_SUPABASE_URL),r=await syncProfessionalsCopy(env.DIRECTORIO_D1,supabaseRpc(env),host);
 // Somebody left without the panel saying so: the lists kept for five minutes are not used any more either
 // (the same mark as invalidateProfessionalCache, lib/cache/professional-revision.ts).
 if(r.removed&&r.complete&&env.PROFESSIONALS_D1_READ==='1')await env.NEXT_INC_CACHE_R2_BUCKET?.put(`professional-revision/v1/${host}`,crypto.randomUUID());
}
