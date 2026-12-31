// The --api mode of the backfills and of osm-filter-attributes: the same choice of places as their SQL, read and written through supabase-js (and, with DATA_DOOR_URL, the data door:
// docs/infra/puerta-de-datos.md). There is no transaction to roll back: without --apply nothing is written. Who each OSM reference is comes from the copy in Supabase (a few seconds behind);
// each place that is going to change is read again by its id, where it is written.
import {createHash} from 'node:crypto';
import {todas,trozos} from './api-db.mjs';
import {mutate} from './lean-audit.mjs';

export const uuidOf=s=>{const h=createHash('sha256').update(s).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;};
const COLS='id,name,vertical_id,status,claim_status,revision,phone,attributes';

/** Rows of `table` whose `column` is one of `values`, 200 at a time (a `dir_places` read by id is answered where it is written). */
export async function porValores(db,table,cols,column,values,order,more=q=>q){
 const out=[];
 for(const part of trozos([...new Set(values)],200))out.push(...await todas(()=>more(db.from(table).select(cols).in(column,part)).order(order)));
 return out;
}
export const conEncargado=async(db,ids)=>new Set((await porValores(db,'dir_place_managers','id,place_id','place_id',ids,'id',q=>q.eq('status','active'))).map(m=>m.place_id));

/** For each candidate ({ref,phone,attrs}) the place its reference names and what is still empty of it, as `target`/`patch` of the SQL: not removed, unclaimed, without a manager. */
export async function porRellenar(db,cand){
 const names=await porValores(db,'dir_field_provenance','id,source_ref,place_id','source_ref',cand.map(c=>c.ref),'id',q=>q.eq('source_id','osm').eq('field','name'));
 names.sort((a,b)=>a.id-b.id);
 const ids=[...new Set(names.map(n=>n.place_id))];
 const places=new Map((await porValores(db,'dir_places',COLS,'id',ids,'id')).map(p=>[p.id,p])),managed=await conEncargado(db,ids),todo=[];
 for(const c of [...cand].sort((a,b)=>a.ref.localeCompare(b.ref))){
  const p=names.filter(n=>n.source_ref===c.ref).map(n=>places.get(n.place_id)).find(x=>x&&x.status!=='removed'&&x.claim_status==='unclaimed'&&!managed.has(x.id));
  if(!p)continue;
  const news=Object.fromEntries(Object.entries(c.attrs).filter(([k])=>!Object.hasOwn(p.attributes,k))),place={};
  if(p.phone===null&&c.phone!==null)place.phone=c.phone;
  if(Object.keys(news).length)place.attributes={...p.attributes,...news};
  if(Object.keys(place).length)todo.push({ref:c.ref,pid:p.id,vertical:p.vertical_id,revision:p.revision,place});
 }
 return todo;
}

/** One dir_place_mutate for each: with its own action id, as the SQL. One that changed meanwhile is left for the next run. */
export async function escribe(db,todo,{actionKey,actor,lean,audit,importer}){
 let done=0,changed=0;
 for(const t of todo){
  const source=t.ref?{id:'osm',ref:t.ref,observedAt:new Date().toISOString()}:{id:'contratacr'};
  try{await mutate(db,{action:'update',actionId:t.aid??uuidOf(`${actionKey}:${t.ref}`),placeId:t.pid,revision:t.revision,place:t.place,source},{lean,audit,importer,actor});done++;}
  catch(e){if(!/Place changed/.test(e.message))throw e;changed++;}
 }
 if(changed)console.log(`Cambiaron mientras tanto (quedan para la próxima corrida) / changed meanwhile: ${changed}`);
 return done;
}
