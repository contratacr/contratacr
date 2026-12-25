import type {D1Database} from '../directory/d1/read';
import {COPY_SCHEMA} from './sync';
import {AREAS,LED,TABLES,decodeRow,type Area,type ColumnKind} from './tables';

// Answers a supabase-js query (its calls, in order) from the copies in Cloudflare D1 (docs/infra/areas-d1.md). Only plain
// reads of one table with the filters below; anything else throws NotInCopy and the source answers, as before.
// Whose rows these are is decided by the caller, exactly as with the service key: the copy has no permissions of its own.

export type Call=readonly [name:string,args:readonly unknown[]];
export type AreaOptions={now?:number;/** Host of the database this copy must come from. */source:string;maxAgeMs:number;/** Whoever asks wrote something that the copy may not have (writeArea). */apart?:boolean};
export type AreaAnswer={data:unknown;error:null;count:number|null;status:200;statusText:'OK'};
export class NotInCopy extends Error{}
const no=(what:string):never=>{throw new NotInCopy(what);};

/** Without a limit the API of the source cuts long answers by its own setting: those are left to it. */
const NO_LIMIT_MAX=1000,SORT_MAX=5000;
const UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i,TIME=/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(?:Z|\+00:00)$/;
// The database orders text by its own language rules (en_US), as in directory/d1/read.ts.
const collator=new Intl.Collator('en-US',{ignorePunctuation:true});
const binary=(a:unknown,b:unknown)=>(a as string)<(b as string)?-1:(a as string)>(b as string)?1:0;
/** Two texts in the order of the database. */
export const textOrder=(a:unknown,b:unknown):number=>collator.compare(a as string,b as string)||binary(a,b);
const quote=(c:string)=>`t.${c}`;

/** A value as the copy keeps it. An identifier or a time that the source would refuse is left to it, with its error. */
export function value(kind:ColumnKind,v:unknown,column:string):string|number{
 if(kind==='bool'&&typeof v==='boolean')return +v;
 if(kind==='num'&&typeof v==='number')return v;
 if(kind==='text'&&typeof v==='string')return v;
 if(kind==='date'&&typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v))return v;
 if(kind==='id'&&typeof v==='string'){
  if(UUID.test(v))return v.toLowerCase();
  const t=TIME.exec(v);if(t){const f=(t[2]??'').replace(/0+$/,'');return `${t[1]}${f&&'.'+f}+00:00`;}
 }
 return no(column);
}
type Order={column:string;desc:boolean;nullsFirst:boolean};

export function translate(table:string,calls:readonly Call[]){
 const spec=TABLES[table]??no(table),where:string[]=[],args:unknown[]=[],orders:Order[]=[];
 const kind=(c:unknown):ColumnKind=>typeof c==='string'&&Object.hasOwn(spec,c)&&spec[c]!=='json'?spec[c]!:no(String(c));
 const bind=(v:unknown)=>{args.push(v);return '?'+args.length;};
 let columns:string[]|null=null,count=false,single=false,from=0,limit:number|null=null;
 calls.forEach(([name,a],i)=>{
  const c=a[0] as string;
  if((name==='select')!==(i===0))no(name);// the first call says it is a read; insert, update, upsert, delete and rpc never are
  switch(name){
   case 'select':{
    const o=(a[1]??{}) as {count?:string;head?:boolean};
    if(o.count||o.head){if(o.count!=='exact'||o.head!==true)no('count');count=true;}
    const list=String(a[0]??'*').split(',').map(x=>x.trim());
    columns=list.length===1&&list[0]==='*'?Object.keys(spec):list.map(x=>Object.hasOwn(spec,x)?x:no(x));break;}
   case 'eq':where.push(`${quote(c)}=${bind(value(kind(c),a[1],c))}`);break;
   case 'neq':where.push(`${quote(c)}<>${bind(value(kind(c),a[1],c))}`);break;
   case 'gt':case 'gte':case 'lt':case 'lte':{
    const k=kind(c);if(k!=='id'&&k!=='num'&&k!=='date')no(c);
    where.push(`${quote(c)}${{gt:'>',gte:'>=',lt:'<',lte:'<='}[name]}${bind(value(k,a[1],c))}`);break;}
   case 'in':{
    const k=kind(c);if(!Array.isArray(a[1])||(k!=='id'&&k!=='text'))no(c);
    where.push(`${quote(c)} in(select value from json_each(${bind(JSON.stringify((a[1] as unknown[]).map(v=>value(k,v,c))))}))`);break;}
   case 'is':kind(c);where.push(a[1]===null?`${quote(c)} is null`:spec[c]==='bool'&&typeof a[1]==='boolean'?`${quote(c)}=${+a[1]}`:no(c));break;
   case 'not':kind(c);if(a[1]!=='is'||a[2]!==null)no('not');where.push(`${quote(c)} is not null`);break;
   case 'ilike':{
    const p=a[1];if(kind(c)!=='text'||typeof p!=='string'||!/^[\x20-\x7e]*$/.test(p)||/[*%\\]/.test(p))no(c);
    // D1 takes patterns of 50 bytes at most; without wildcards it is an equality.
    if(!(p as string).includes('_'))where.push(`lower(${quote(c)})=${bind((p as string).toLowerCase())}`);
    else{if((p as string).length>50)no(c);where.push(`${quote(c)} like ${bind(p)}`);}break;}
   case 'order':{
    kind(c);const o=(a[1]??{}) as Record<string,unknown>;if(Object.keys(o).some(x=>x!=='ascending'&&x!=='nullsFirst'))no('order');
    const desc=o.ascending===false;if(!orders.some(x=>x.column===c))orders.push({column:c,desc,nullsFirst:typeof o.nullsFirst==='boolean'?o.nullsFirst:desc});break;}
   case 'limit':if(!Number.isSafeInteger(a[0])||a.length>1)no('limit');limit=a[0] as number;break;
   case 'range':if(!Number.isSafeInteger(a[0])||!Number.isSafeInteger(a[1])||a.length>2)no('range');from=a[0] as number;limit=(a[1] as number)-from+1;break;
   case 'maybeSingle':single=true;break;
   default:no(name);
  }
 });
 const cond=where.length?` where ${where.join(' and ')}`:'';
 if(count){if(limit!==null||from||single)no('count');return {sql:`select count(*) n from ${table} t${cond}`,args,answer:(rows:Record<string,unknown>[]):AreaAnswer=>({data:null,error:null,count:Number(rows[0]!.n),status:200,statusText:'OK'})};}
 const cols=columns??no('select'),max=limit===null?NO_LIMIT_MAX:limit>NO_LIMIT_MAX?no('limit'):limit;
 // Text is ordered here, over every row of the answer; the rest by the copy.
 const here=orders.some(o=>spec[o.column]==='text'),fetched=[...new Set([...cols,...(here?orders.map(o=>o.column):[])])];
 const order=orders.length?` order by ${orders.map(o=>`${quote(o.column)} ${o.desc?'desc':'asc'} nulls ${o.nullsFirst?'first':'last'}`).join(',')}`:'';
 const sql=`select ${fetched.map(quote).join(',')} from ${table} t${cond}${here?` limit ${SORT_MAX+1}`:`${order} limit ${limit===null?max+1:max} offset ${from}`}`;
 return {sql,args,answer:(found:Record<string,unknown>[]):AreaAnswer=>{
  let rows=found;
  if(here){
   if(rows.length>SORT_MAX)no('too many to order');
   rows=[...rows].sort((a,b)=>{for(const o of orders){
    const x=a[o.column],y=b[o.column];if(x===y)continue;
    if(x==null||y==null)return (x==null)===o.nullsFirst?-1:1;
    const d=spec[o.column]==='text'?textOrder(x,y):binary(x,y);if(d)return o.desc?-d:d;
   }return 0;}).slice(from,limit===null?undefined:from+max);
  }
  if(limit===null&&rows.length>NO_LIMIT_MAX)no('long answer');
  const data=rows.map(r=>decodeRow(table,r,cols));
  if(single&&data.length>1)no('more than one');
  return {data:single?data[0]??null:data,error:null,count:null,status:200,statusText:'OK'};
 }};
}

/** The rows of each query, all of one moment, or null: the copy (or that of an area it needs) is not complete, recent and of this
 * database. One round trip. While D1 is the one that knows (`leads`, first.ts) its age does not matter: the database is the one behind;
 * it does where the database writes too (`shared`). */
export async function rowsFromCopy(db:D1Database,area:Area,queries:readonly {sql:string;args:readonly unknown[]}[],o:AreaOptions):Promise<Record<string,unknown>[][]|null>{
 const areas=[area,...AREAS[area].needs??[]];
 const [state,...rows]=await db.batch<Record<string,unknown>>([db.prepare("select area,k,v from copy_state where area in(select value from json_each(?1)) and k in('schema','source','complete','fresh_at','hold','leads')").bind(JSON.stringify(areas)),...queries.map(q=>q.args.length?db.prepare(q.sql).bind(...q.args):db.prepare(q.sql))]);
 const st=new Map(state!.results.map(r=>[`${r.area} ${r.k}`,String(r.v)]));
 for(const a of areas)if(st.get(`${a} schema`)!==COPY_SCHEMA||st.get(`${a} source`)!==o.source)return null;
  else if((st.get(`${a} leads`)!=='1'||LED[a]?.shared)&&(o.apart||st.get(`${a} complete`)!=='1'||st.get(`${a} hold`)!=='0'||!(Number(st.get(`${a} fresh_at`))>=(o.now??Date.now())-o.maxAgeMs)))return null;
 return rows.map(r=>r.results);
}
/** The answer to one query, or null as above. */
export async function answerFromCopy(db:D1Database,area:Area,table:string,calls:readonly Call[],o:AreaOptions):Promise<AreaAnswer|null>{
 if(!AREAS[area].tables.includes(table))no(table);
 const q=translate(table,calls);
 const rows=await rowsFromCopy(db,area,[q],o);
 return rows&&q.answer(rows[0]!);
}
