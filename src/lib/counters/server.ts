import type {D1Database} from '@/lib/directory/d1/read';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import type {SupabaseClient} from '@supabase/supabase-js';
import {enqueueVisit,forgetVisits,type Visit} from './visit-queue';
import {BEAT_MS,addDays,countInObject,counterOf,crDay,type CounterKind,type CounterNamespace,type CountRow} from './shared';

// The request side of the visit counters in Durable Objects (docs/infra/contadores-do.md). Off by default.
//  COUNTERS_DO_WRITE=1: every count also goes to the object of the place or listing; the database still counts and leads.
//  COUNTERS_DO_READ=1 (with the first): the owner's and the panel's figures come from the objects and the D1 summary, once
//  the cron has brought the history. Anything missing, slow or failing answers with the database's figures.
// The caller has already authorised whoever reads: nothing here decides who may see a place or a listing.
const WRITE_MS=3_000,READ_MS=2_500,MAX_LISTINGS=100;

const writing=()=>process.env.COUNTERS_DO_WRITE==='1';
export const countersRead=()=>writing()&&process.env.COUNTERS_DO_READ==='1';

type Env={COUNTERS?:CounterNamespace;DATOS_D1?:D1Database};
async function cloudflare():Promise<{env:Env;waitUntil?:(p:Promise<unknown>)=>void}|null>{
 try{
  const {getCloudflareContext}=await import('@opennextjs/cloudflare');
  const c=getCloudflareContext() as unknown as {env:Env;ctx?:{waitUntil(p:Promise<unknown>):void}};
  return {env:c.env,waitUntil:c.ctx?p=>c.ctx!.waitUntil(p):undefined};
 }catch{return null;/* next dev, next start: no Worker */}
}

/** After the database counted (or found it already counted): the same visit for the object, with its own once per device and
 * day. `data` is the answer of the database function; without `id` and `day` (not published, the business's own visit, or
 * SQL 821 not applied) nothing is counted. After the response; never throws. */
export async function recordVisit(kind:CounterKind,data:unknown,metric:string,visitor:string):Promise<void>{
 if(!writing())return;
 const {id,day}=(data??{}) as {id?:unknown;day?:unknown};
 if(typeof id!=='string'||typeof day!=='string')return;
 const cf=await cloudflare(),ns=cf?.env.COUNTERS;if(!ns)return;
 const work=withPromiseTimeout(countInObject(ns,cf.env.DATOS_D1,kind,id,day,metric,visitor),WRITE_MS,'visit counter: write timeout').catch(e=>{console.error('[counters] not counted',e instanceof Error?e.message.slice(0,120):'failed');});
 if(cf.waitUntil)cf.waitUntil(work);else await work;
}

const QUEUE_MS=1_500,RECORD={lugar:'dir_place_activity_record',anuncio:'dir_listing_activity_record'} as const;
/** Counts one visit or contact. Off (the default), in the database at once, as always. With VISITS_D1_WRITE=1 and `mode` in D1 (docs/infra/visitas-en-grupo.md), `on` leaves it in D1, which
 * sends them in groups, and `compare` counts here and only checks. The rules (public, not the business's own, once a day) are always those of the database. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function countVisit(db:SupabaseClient<any,any,any>,visit:Omit<Visit,'day'>):Promise<{counted:boolean;error:{code?:string;message:string}|null}>{
 // With the data door on, a listing is counted where its rows are (area `anuncios`), not left in the queue.
 const cf=process.env.VISITS_D1_WRITE==='1'&&!(visit.kind==='anuncio'&&process.env.DATA_DOOR_D1==='1')?await cloudflare():null,d1=cf?.env.DATOS_D1,v={...visit,day:crDay(Date.now())};
 // False also when D1 did not answer in time. It may have it: the same visit then reaches the database twice, and is one.
 const leave=async(known?:boolean)=>!!d1&&withPromiseTimeout(import('@/lib/directory/d1/sync').then(({sourceHost})=>enqueueVisit(d1,sourceHost(process.env.NEXT_PUBLIC_SUPABASE_URL),v,known)),QUEUE_MS,'visit: write timeout')
  .catch(e=>{console.warn('[visits] counted in the database',e instanceof Error?e.message.slice(0,120):'failed');return false;});
 if(await leave())return {counted:true,error:null};
 const {kind,item,metric,visitor,actor}=visit;
 const r=await db.rpc(RECORD[kind],{[kind==='lugar'?'p_slug':'p_code']:item,p_metric:metric,p_visitor:visitor,p_actor:actor});
 if(r.error)return {counted:false,error:r.error};
 const said=(r.data??{}) as {counted?:boolean;id?:unknown;day?:unknown};
 await recordVisit(kind,said,metric,visitor);
 if(d1){
  if(typeof said.day==='string')v.day=said.day;
  const checked=leave(said.counted===true||!!said.id);
  if(cf!.waitUntil)cf!.waitUntil(checked);else await checked;
 }
 return {counted:said.counted===true,error:null};
}
/** An account that is deleted: nothing of it is left waiting. Never set, the queue was never used; `0` (going back), it may still have something. */
export async function forgetWaitingVisits(userId:string):Promise<void>{
 const d1=process.env.VISITS_D1_WRITE?(await cloudflare())?.env.DATOS_D1:undefined;
 if(d1)await forgetVisits(d1,userId).catch(e=>console.warn('[account-deletion] waiting visits',e instanceof Error?e.message.slice(0,120):'failed'));
}

/** The bindings, only when the figures may be read from them: the history is in and the cron has not stopped. */
async function ready():Promise<{ns:CounterNamespace;db:D1Database}|null>{
 if(!countersRead())return null;
 const env=(await cloudflare())?.env,ns=env?.COUNTERS,db=env?.DATOS_D1;if(!ns||!db)return null;
 const state=new Map((await db.prepare("select k,v from activity_state where k in('ready','beat')").all<{k:string;v:string}>()).results.map(r=>[r.k,r.v]));
 return state.get('ready')==='1'&&Date.now()-Number(state.get('beat')??0)<BEAT_MS?{ns,db}:null;
}
/** `read`, or `otherwise` when the copy cannot answer. */
async function fromObjects<T>(otherwise:T,read:(c:{ns:CounterNamespace;db:D1Database})=>Promise<T>):Promise<T>{
 if(!countersRead())return otherwise;
 try{
  return await withPromiseTimeout((async()=>{const c=await ready();return c?await read(c):otherwise;})(),READ_MS,'visit counter: read timeout');
 }catch(e){console.error('[counters] read from the database',e instanceof Error?e.message.slice(0,120):'failed');return otherwise;}
}

type Totals=Record<string,number>;
type PlaceStats={from:string;to:string;days:number;totals:Totals;previous:Totals;daily:{day:string;metrics:Totals}[]};
/** The answer of dir_owner_place_stats (which authorised the person) with the counts of the place's object: same periods. */
export function placeStatsFrom<T extends PlaceStats>(stats:T,placeId:string):Promise<T>{
 return fromObjects(stats,async({ns})=>{
  const rows:CountRow[]=await counterOf(ns,'lugar',placeId).daily(addDays(stats.from,-stats.days),stats.to);
  const zero=()=>Object.fromEntries(Object.keys(stats.totals).map(m=>[m,0])) as Totals,totals=zero(),previous=zero(),days=new Map<string,Totals>();
  for(const r of rows){
   if(r.day<stats.from){previous[r.metric]=(previous[r.metric]??0)+r.count;continue;}
   totals[r.metric]=(totals[r.metric]??0)+r.count;
   days.set(r.day,{...days.get(r.day),[r.metric]:r.count});
  }
  return {...stats,totals,previous,daily:[...days].sort((a,b)=>b[0].localeCompare(a[0])).map(([day,metrics])=>({day,metrics}))};
 });
}

type ListingMetrics={from:string;to:string;items:{listingId:string;views:number}[]};
/** The answer of dir_listing_owner_metrics (only the person's own listings) with the views of each listing's object. */
export function listingViewsFrom<T>(answer:T):Promise<T>{
 return fromObjects(answer,async({ns})=>{
  const {from,to,items}=answer as unknown as ListingMetrics;
  if(!items?.length||items.length>MAX_LISTINGS)return answer;
  const views=await Promise.all(items.map(async i=>(await counterOf(ns,'anuncio',i.listingId).daily(from,to)).reduce((n,r)=>n+(r.metric==='view'?r.count:0),0)));
  return {...answer,items:items.map((i,n)=>({...i,views:views[n]!}))} as T;
 });
}

/** For the panel, which reads every place at once: the daily summary in D1. Null: ask the database. */
export function placeActivitySummary(fromDay:string):Promise<{place_id:string;day:string;metric:string;count:number}[]|null>{
 return fromObjects<{place_id:string;day:string;metric:string;count:number}[]|null>(null,async({db})=>
  (await db.prepare("select item as place_id,day,metric,count from activity_daily where kind='lugar' and day>=?1 order by day,item,metric").bind(fromDay).all<{place_id:string;day:string;metric:string;count:number}>()).results);
}
