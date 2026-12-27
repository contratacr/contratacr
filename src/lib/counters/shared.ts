import type {D1Database} from '../directory/d1/read';

// Visit and click counters of place pages and listings in Durable Objects (docs/infra/contadores-do.md): what the request
// side, the cron and the tests share.
export type CounterKind='lugar'|'anuncio';
export type CountRow={day:string;metric:string;count:number};
/** The object of one place or listing, as the Workers see it (class ContadorDeFicha, cloudflare-worker-limites.js). */
export type CounterStub={
 count(day:string,metric:string,visitor:string):Promise<{counted:boolean;total:number}>;
 daily(from:string,to:string):Promise<CountRow[]>;
 set(rows:readonly CountRow[]):Promise<void>;
 erase():Promise<void>;
};
export type CounterNamespace={idFromName(name:string):unknown;get(id:unknown):CounterStub};
export const counterOf=(ns:CounterNamespace,kind:CounterKind,item:string)=>ns.get(ns.idFromName(`${kind}:${item}`));

/** Where each kind counts today in the database. */
export const SOURCES:Record<CounterKind,{table:string;id:string;parent:string}>={
 lugar:{table:'dir_place_activity_daily',id:'place_id',parent:'dir_places'},
 anuncio:{table:'dir_listing_activity_daily',id:'listing_id',parent:'dir_listings'},
};
export const KINDS=Object.keys(SOURCES) as CounterKind[];

/** Costa Rica has no daylight saving time: UTC−6 all year. */
export const crDay=(ms:number)=>new Date(ms-6*3_600_000).toISOString().slice(0,10);
export const addDays=(day:string,n:number)=>new Date(Date.parse(day+'T12:00:00Z')+n*86_400_000).toISOString().slice(0,10);
/** The cron says it is alive every minute; after this long without it, what the objects hold is not trusted. */
export const BEAT_MS=15*60_000;

/** The daily summary in D1: the totals of one (place or listing, day, metric). `keep`: never lowers, for answers that may
 * arrive out of order. */
export const summaryUpsert=(keep:boolean)=>`insert into activity_daily(kind,item,day,metric,count) values(?1,?2,?3,?4,?5) on conflict(kind,item,day,metric) do update set count=${keep?'max(count,excluded.count)':'excluded.count'}`;

/** One visit that the database counted, or had counted already, for its object, which counts it once; and the day's total, not one more, for the summary: one lost there is healed by the next. */
export async function countInObject(ns:CounterNamespace,db:D1Database|undefined,kind:CounterKind,id:string,day:string,metric:string,visitor:string):Promise<void>{
 const r=await counterOf(ns,kind,id).count(day,metric,visitor);
 if(db&&r.total>0)await db.prepare(summaryUpsert(true)).bind(kind,id,day,metric,r.total).run();
}
