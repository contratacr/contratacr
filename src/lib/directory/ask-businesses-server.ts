import 'server-only';
import {createHash} from 'node:crypto';
import type {createAdminClient} from '@/lib/supabase/admin';
import {accountsNotListed,loadSectionAccounts} from './section-accounts';
import {ASK_MAX_RECIPIENTS,ASK_RUBROS,askCanton,type AskListed,type AskReach,type AskRubro} from './ask-businesses';

type Db=ReturnType<typeof createAdminClient>;
type Row={id:string;slug:string;name:string;admin_area_1:string|null;admin_area_2:string|null;kind:string|null;phone:string|null;rating_count:number|null};
const COLUMNS='id,slug,name,admin_area_1,admin_area_2,phone,rating_count,kind:attributes->>kind';
const plain=(v:string|null)=>(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const chunks=<T,>(list:T[])=>Array.from({length:Math.ceil(list.length/100)},(_,i)=>list.slice(i*100,i*100+100));
const hash=(text:string)=>createHash('sha256').update(text).digest('hex');

function ofRubroIn(row:Row,rubro:AskRubro,cantonId:string){
 const def=ASK_RUBROS[rubro],place=askCanton(cantonId)!;
 return (row.kind?(def.kinds as readonly string[]).includes(row.kind):def.untyped)
  &&plain(row.admin_area_2)===plain(place.canton.name)&&(!row.admin_area_1||plain(row.admin_area_1)===plain(place.province.name));
}

/** The businesses that can get the question: published, claimed, of that kind and canton, with an open account that manages
 *  them. Whoever asks never gets their own. */
export async function askRecipients(db:Db,rubro:AskRubro,cantonId:string,actor:string|null):Promise<Row[]>{
 const found:Row[]=[];
 for(let offset=0;;offset+=1000){
  const r=await db.from('dir_places').select(COLUMNS).eq('vertical_id',ASK_RUBROS[rubro].vertical).eq('status','published').eq('claim_status','claimed').order('id').range(offset,offset+999);
  if(r.error)throw new Error('ask_unavailable');
  const rows=(r.data??[]) as unknown as Row[];found.push(...rows.filter(row=>ofRubroIn(row,rubro,cantonId)));
  if(rows.length<1000)break;
 }
 const managers:{place_id:string;user_id:string}[]=[],closed=new Set<string>();
 for(const ids of chunks(found.map(p=>p.id))){
  const r=await db.from('dir_place_managers').select('place_id,user_id').in('place_id',ids).eq('status','active');
  if(r.error)throw new Error('ask_unavailable');
  managers.push(...(r.data??[]) as {place_id:string;user_id:string}[]);
 }
 for(const ids of chunks([...new Set(managers.map(m=>m.user_id))])){
  const r=await db.from('profiles').select('id,is_disabled').in('id',ids);
  if(r.error)throw new Error('ask_unavailable');
  for(const p of (r.data??[]) as {id:string;is_disabled:boolean|null}[])if(p.is_disabled)closed.add(p.id);
 }
 return found.filter(p=>{const own=managers.filter(m=>m.place_id===p.id);return own.some(m=>!closed.has(m.user_id))&&!own.some(m=>m.user_id===actor);});
}

/** With more than the maximum, which ones get it changes from one question to the next, and a retry picks the same ones. */
export const askPick=(rows:Row[],actionId:string)=>rows.map(row=>({row,key:hash(`${actionId}:${row.id}`)})).sort((a,b)=>a.key<b.key?-1:1).slice(0,ASK_MAX_RECIPIENTS).map(x=>x.row);

/** One id per question and business: the database takes an id once, so a retry never writes twice. */
export function askActionId(actionId:string,placeId:string){
 const h=hash(`${actionId}:${placeId}`);
 return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;
}

/** Businesses of the kind in the canton for the person to call or write: the places, and the professional profiles that the
 *  list of that kind also shows (section-accounts.ts). Nothing is sent to any of them. */
async function askListed(db:Db,rubro:AskRubro,cantonId:string):Promise<AskListed[]>{
 const {canton}=askCanton(cantonId)!;
 const r=await db.from('dir_places').select(COLUMNS).eq('vertical_id',ASK_RUBROS[rubro].vertical).eq('status','published').ilike('admin_area_2',canton.name).order('id').limit(500);
 if(r.error)throw new Error('ask_unavailable');
 return ((r.data??[]) as unknown as Row[]).filter(row=>ofRubroIn(row,rubro,cantonId))
  .sort((a,b)=>Number(!!b.phone)-Number(!!a.phone)||(b.rating_count??0)-(a.rating_count??0))
  .slice(0,12).map(({slug,name})=>({slug,name,path:`/negocios/${slug}`}));
}
async function askProfiles(rubro:AskRubro,cantonId:string):Promise<AskListed[]>{
 const {canton,province}=askCanton(cantonId)!,def=ASK_RUBROS[rubro];
 const found=await loadSectionAccounts(def.path.slice(1),{kind:def.kinds.join(','),province:province.name,canton:canton.name});
 return (await accountsNotListed(found,[])).accounts.filter(a=>a.slug).slice(0,12)
  .map(a=>({slug:a.slug,name:a.businessName||a.fullName,path:`/profesionales/${a.slug}`}));
}

export async function askReach(db:Db,rubro:AskRubro,cantonId:string,actor:string|null):Promise<AskReach>{
 const total=(await askRecipients(db,rubro,cantonId,actor)).length;
 return {total,reach:Math.min(total,ASK_MAX_RECIPIENTS),places:total?[]:[...await askProfiles(rubro,cantonId),...await askListed(db,rubro,cantonId)]};
}
