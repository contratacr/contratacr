import 'server-only';
import {areaWasFirst} from '@/lib/data-d1';
import {database} from '@/lib/data-d1/copy';
import {arg,type Act} from '@/lib/data-d1/first';
import {value} from '@/lib/data-d1/read';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {ATTR_QUESTION_KEYS} from '../place-questions';
import {ACTIVE_MANAGER} from './private-copy';

// The hours and the services of a business, saved first in D1 (docs/infra/lo-del-dueno-primero-d1.md, section 8). They share one revision with its contact, which is still written only in
// Supabase: here there is never a phone or an e-mail. What is not in `when` is asked to the database, which decides and gives its own error. The queue is by place: `?1` is the business.
type Row=Record<string,unknown>;
export type HoursWrite={action:'hours';actionId:string;placeId:string;revision:number;hours:{weekday:number;opens:string;closes:string}[]};
export type AttributesWrite={actionId:string;placeId:string;revision:number;attributes:Record<string,boolean|null>};

/** What both have in common. `set`: the column, and what it will say. */
function factsAct(actor:string,c:HoursWrite|AttributesWrite,part:'hours'|'attributes',args:Row,set:string,when:string,now:number):Act{
 const who=actor.toLowerCase();
 return {act:c.actionId,input:JSON.stringify({actor:who,part,change:c}),wait:true,keys:["json_array('dir_place_facts',?1)"],args:{...args,actor:who,revision:c.revision,at:value('id',new Date(now).toISOString(),'time')},
  // Nor over what the copy of the business has newer: its contact changed.
  when:`exists(select 1 from copy_state s where s.area='horarios' and s.k='${part}' and s.v='1')
   and exists(select 1 from dir_places p where p.id=?1 and p.status in('published','draft','hidden') and p.claim_status='claimed' and ${ACTIVE_MANAGER('p.id',arg('actor'))}${when})
   and exists(select 1 from dir_place_facts f where f.place_id=?1 and f.revision=${arg('revision')}) and exists(select 1 from dir_place_details d where d._k=json_array(?1) and d.revision<=${arg('revision')})`,
  steps:[done=>`update dir_place_facts set _h='',revision=revision+1,updated_at=${arg('at')},${set} where place_id=?1 and ${done}`],
  answer:`select json_object('placeId',f.place_id,'revision',f.revision${part==='hours'?",'action','hours'":''}) from dir_place_facts f where f.place_id=?1`};
}
/** dir_owner_place_update (283) with hours. null: only the database does it. */
export function hoursAct(actor:string,c:HoursWrite,now=Date.now()):Act|null{
 const days=new Map<number,number>();for(const h of c.hours)days.set(h.weekday,(days.get(h.weekday)??0)+1);
 if(c.hours.some(h=>h.opens===h.closes)||[...days.values()].some(n=>n>4))return null;
 const hours=c.hours.map(({weekday,opens,closes})=>({weekday,opens,closes})).sort((a,b)=>a.weekday-b.weekday||(a.opens<b.opens?-1:1));
 return factsAct(actor,c,'hours',{hours:JSON.stringify(hours)},`hours=${arg('hours')}`,'',now);
}
/** dir_owner_place_attributes_write (582): null takes a key away. null: only the database does it. */
export function attributesAct(actor:string,c:AttributesWrite,now=Date.now()):Act|null{
 const {sinpe,...rest}=c.attributes,keys=Object.keys(c.attributes),sections=Object.keys(ATTR_QUESTION_KEYS).filter(v=>keys.every(k=>ATTR_QUESTION_KEYS[v]!.includes(k)));
 if(!keys.length||!sections.length)return null;
 // SINPE Móvil is one more of the ways to pay; without any, and without an answer, there is no list.
 const others="from json_each(case when json_type(attributes,'$.paymentMethods')='array' then attributes->'$.paymentMethods' else '[]' end) m where m.value<>'sinpe'",list=`(select json_group_array(x.value) from(select m.value ${others}${sinpe?" union all select 'sinpe'":''}) x)`;
 const paid=sinpe===undefined?'attributes':sinpe===null?`case when exists(select 1 ${others}) then json_set(attributes,'$.paymentMethods',json(${list})) else json_remove(attributes,'$.paymentMethods') end`:`json_set(attributes,'$.paymentMethods',json(${list}))`;
 return factsAct(actor,c,'attributes',{patch:JSON.stringify(rest),sections:JSON.stringify(sections)},`attributes=json_patch(${paid},${arg('patch')})`,` and p.vertical_id in(select value from json_each(${arg('sections')}))`,now);
}

const ask=async<T>(sql:string,...args:unknown[]):Promise<T[]>=>{const db=await database();return db?(await withPromiseTimeout(db.prepare(sql).bind(...args).all<T>(),1_500,'read timeout')).results:[];};
/** The address of a business, here. undefined: not known. */
export const slugOfPlace=async(placeId:string):Promise<string|undefined>=>ask<{s:string}>('select p.slug s from dir_places p where p.id=?1',placeId.toLowerCase()).then(r=>r[0]?.s).catch(()=>undefined);

/** `p`, a row of dir_place_details just read from its copy (id, vertical_id, revision, hours, attributes, sources, updated_at, as they are there), with what D1 saved after it. Whoever asks has
 * already looked at who may see it. As it came when there is nothing later, or when something in between is not of here: then its contact may have changed too, and it is not known.
 * Nothing, not even a question, while D1 was never first. */
export async function withFacts<T extends Row>(p:T):Promise<T&{/** What changed. */later?:string[]}>{
 if(!areaWasFirst('horarios'))return p;
 try{
  const [f]=await ask<{revision:number;updated_at:string|null;hours:string;attributes:string;acts:string}>(`select f.revision,f.updated_at,f.hours,f.attributes,(select json_group_array(json_object('part',x.input->>'$.part','from',x.input->'$.change.revision')) from first_actions x
   where x.area='horarios' and x.owner=f.place_id and x.refused is null) acts from dir_place_facts f where f.place_id=?1 and f.revision>?2`,p.id,p.revision);
  if(!f)return p;
  const later=(JSON.parse(f.acts) as {part:string;from:number}[]).filter(a=>a.from>=Number(p.revision)&&a.from<f.revision);
  if(later.length!==f.revision-Number(p.revision))return p;
  const own=ATTR_QUESTION_KEYS[p.vertical_id as string]??[],others=Object.entries(JSON.parse(p.attributes as string) as Row).filter(([k])=>k!=='paymentMethods'&&!own.includes(k)),parts=[...new Set(later.map(a=>a.part))];
  return {...p,revision:f.revision,updated_at:f.updated_at??p.updated_at,hours:f.hours,attributes:JSON.stringify({...Object.fromEntries(others),...JSON.parse(f.attributes) as Row}),
   ...(p.sources===undefined?{}:{sources:JSON.stringify({...JSON.parse(p.sources as string) as Row,...Object.fromEntries(parts.map(x=>[x,'owner']))})}),later:parts};
 }catch{return p;}
}
