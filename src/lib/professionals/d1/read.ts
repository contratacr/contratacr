import type {D1Database,D1Statement} from '../../directory/d1/read';
import {PRO_SCHEMA} from './sync';

// The public search, the public page and the opening hours of professionals from the copy in Cloudflare D1
// (docs/infra/profesionales-d1.md). `null` or an error = not answered here: the caller asks the database as before.

export type CopyOptions={now?:number;/** Host of the database this copy must come from. */source:string;maxAgeMs:number};
type Json=Record<string,unknown>;

/** One round trip: is the copy complete, recent and of this database, and the answer. */
async function ask<T>(db:D1Database,o:CopyOptions,statement:D1Statement):Promise<T[]|null>{
 const [state,data]=await db.batch<Json>([db.prepare("select k,v from pro_state where k in('schema','source','complete','fresh_at','hold')"),statement]);
 const st=new Map(state!.results.map(r=>[r.k,String(r.v)]));
 if(st.get('schema')!==PRO_SCHEMA||st.get('complete')!=='1'||st.get('source')!==o.source||st.get('hold')!=='0'||Number(st.get('fresh_at'))<(o.now??Date.now())-o.maxAgeMs)return null;
 return data!.results as T[];
}

const VALUE:Record<string,string>={category_id:'cat',provincia_id:'prov',canton_id:'cant',verification_status:'ver'};
const FLAG:Record<string,string>={videoconsulta:'vid',coverage_country:'country'};
const TAG:Record<string,string>={professions:'p',services:'s',insurance_networks:'i',coverage_provincias:'cp',search_provincias:'sp',search_cantones:'sc'};
const TEXT:Record<string,string>={bio:'bio',business_name:'bn'};
const ORDER:Record<string,string>={rating_avg:'ra',review_count:'rc',is_verified:'verified',created_at:'created',hourly_rate:'hr'};
/** True for every profile in the copy (prof_sync_public, migration 793). */
const ALWAYS=new Set(['is_banned.eq.false','oculto_del_buscador.eq.false','verification_status.neq.rejected']);
export class NotInCopy extends Error{}
const no=(what:string):never=>{throw new NotInCopy(what);};

/** The part of the supabase-js query builder that searchProfessionals uses, over the copy: the search writes its filters once
 * and both sources answer the same question. Anything else throws, and the database answers. */
export class CopySearch{
 private where:string[]=[];private args:unknown[]=[];private sort:string[]=[];private max=500;
 from(table:string){return table==='professionals'?this:no(table);}
 select(columns:string){void columns;return this;}
 private bind(v:unknown){this.args.push(v);return '?'+this.args.length;}
 private any(parts:readonly string[]):string{
  const groups=new Map<string,string[]>(),out:string[]=[];
  for(const part of parts){
   const [,column,op,value]=/^(\w+)\.(eq|cs|ilike)\.([\s\S]*)$/.exec(part)??no(part);
   if(op==='eq'&&FLAG[column!]&&(value==='true'||value==='false'))out.push(`p.${FLAG[column!]}=${+(value==='true')}`);
   else if(op==='ilike'&&TEXT[column!]&&/^%[^%_\\]+%$/.test(value!))out.push(`instr(p.${TEXT[column!]},${this.bind(value!.slice(1,-1).toLowerCase())})>0`);
   else{
    const v=op==='eq'&&VALUE[column!]?value!
     :op==='cs'&&column==='services'?/^\[\{"category":"([^"\\]+)"\}\]$/.exec(value!)?.[1]
     :op==='cs'&&TAG[column!]?/^\{([^{}",\\\s]+)\}$/.exec(value!)?.[1]:undefined;
    if(v===undefined)no(part);
    groups.set(column!,[...(groups.get(column!)??[]),v!]);
   }
  }
  // One parameter for all the values of a column: a whole group of services is dozens of them, and D1 takes 100.
  for(const [column,values] of groups){
   const list=`(select value from json_each(${this.bind(JSON.stringify(values))}))`;
   out.push(VALUE[column]?`p.${VALUE[column]} in ${list}`:`p.id in(select t.id from pro_tag t where t.k='${TAG[column]}' and t.v in ${list})`);
  }
  return '('+out.join(' or ')+')';
 }
 eq(column:string,value:unknown){if(!ALWAYS.has(`${column}.eq.${value}`))this.where.push(this.any([`${column}.eq.${value}`]));return this;}
 neq(column:string,value:unknown){return ALWAYS.has(`${column}.neq.${value}`)?this:no(column);}
 or(filters:string){this.where.push(this.any(filters.split(',')));return this;}
 overlaps(column:string,values:readonly string[]){
  if(!TAG[column])no(column);
  this.where.push(`p.id in(select t.id from pro_tag t where t.k='${TAG[column]}' and t.v in (select value from json_each(${this.bind(JSON.stringify(values))})))`);return this;
 }
 order(column:string,o:{ascending?:boolean;nullsFirst?:boolean}={}){
  // Without nullsFirst, Postgres puts nulls first when descending and last when ascending.
  const down=o.ascending===false;
  this.sort.push(`p.${ORDER[column]??no(column)} ${down?'desc':'asc'} nulls ${o.nullsFirst??down?'first':'last'}`);return this;
 }
 limit(n:number){this.max=n;return this;}
 /** Ties: newest first (the database has no rule for them). */
 async run(db:D1Database,o:CopyOptions):Promise<Json[]|null>{
  const rows=await ask<{s:string}>(db,o,db.prepare(`select p.s from pro p${this.where.length?' where '+this.where.join(' and '):''} order by ${[...this.sort,'p.created desc','p.id'].join(',')} limit ${this.max}`).bind(...this.args));
  return rows&&rows.map(r=>JSON.parse(r.s) as Json);
 }
}

/** `card`: the same row as the search; `rest`: what only the page shows. null also when nobody has that address here (it may be
 * a profile that is not listed, a mistyped address...): the database decides. */
export async function profileRow(db:D1Database,slug:string,o:CopyOptions):Promise<{card:Json;rest:Json;hours:unknown}|null>{
 const r=(await ask<{s:string;d:string;wh:string|null}>(db,o,db.prepare('select p.s,p.d,p.wh from pro_name n join pro p on p.id=n.id where n.slug=?1').bind(slug)))?.[0];
 return r?{card:JSON.parse(r.s),rest:JSON.parse(r.d),hours:r.wh?JSON.parse(r.wh):null}:null;
}
/** What the count of professionals by trade and province looks at (lib/queries/supply.ts), one row for each profile that is listed. */
export async function supplyRows(db:D1Database,o:CopyOptions):Promise<Json[]|null>{
 const rows=await ask<Record<string,string|number|null>>(db,o,db.prepare("select cat,prov,country,ver,s->'$.professions' professions,s->'$.coverage_provincias' areas from pro"));
 const list=(v:unknown)=>typeof v==='string'?JSON.parse(v) as unknown:null;
 return rows&&rows.map(r=>({category_id:r.cat,professions:list(r.professions),provincia_id:r.prov,coverage_provincias:list(r.areas),coverage_country:r.country===1,verification_status:r.ver}));
}
/** What the profile of these professionals says today, for whoever saved them. Without the ones that are not public: the database decides about those. */
export type TodayRow={id:string;business_name:string|null;videoconsulta:boolean|null;coverage_country:boolean|null};
export async function todayRows(db:D1Database,ids:readonly string[],o:CopyOptions):Promise<TodayRow[]|null>{
 const rows=await ask<{r:string}>(db,o,db.prepare("select json_object('id',id,'business_name',s->'$.business_name','videoconsulta',s->'$.videoconsulta','coverage_country',s->'$.coverage_country') r from pro where id in(select value from json_each(?1))").bind(JSON.stringify(ids)));
 return rows&&rows.map(r=>JSON.parse(r.r) as TodayRow);
}
export async function hoursRows(db:D1Database,o:CopyOptions):Promise<{id:string;work_hours:unknown}[]|null>{
 const rows=await ask<{id:string;wh:string}>(db,o,db.prepare('select id,wh from pro where wh is not null'));
 return rows&&rows.map(r=>({id:r.id,work_hours:JSON.parse(r.wh)}));
}
