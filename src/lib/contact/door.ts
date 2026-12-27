import 'server-only';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {createAdminClient} from '@/lib/supabase/admin';
import type {LiveSession} from '@/lib/session/gateway';
import type {D1Database} from '@/lib/directory/d1/read';
import {keysOf,open,seal,type Contact} from './seal';

// The only door to the contact details of people (docs/infra/datos-de-contacto.md). A trial: no route uses it, and there is no database or key anywhere. Without them, or with
// `mode` in `off`, every function answers null and whoever asks goes on with Supabase, which still has everything.
// The door does not trust whoever calls it: who may read is asked here, live, each time. And nothing is given without being noted: both go in one transaction.
export type ContactEnv={CONTACTO_D1?:D1Database;CONTACT_KEYS?:string};
/** Who asks, as knownSession says it. */
export type Asker=Pick<LiveSession,'disabled'|'missing'|'enrolled'|'level'>&{user:{id:string}};
export type Answer={given:true;phone:string;/** They also accept calls. */call:boolean}|{given:false;why:'account'|'not_professional'|'own'|'not_chosen'|'closed'};
type Request={client_id:string;status:string;contact_mode:string|null;allow_direct_contact:boolean|null;allow_phone_contact:boolean|null;accepted_professional_id:string|null};
type Professional={id:string;is_banned:boolean|null}|null;
const WAIT_MS=1_500,/** How long it is kept who read what. */KEPT_MS=180*86_400_000,UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const inTime=<T>(p:Promise<T>)=>withPromiseTimeout(p,WAIT_MS,'contact-d1-timeout');
const failed=(what:string,e:unknown)=>{console.error('[contact]',what,e instanceof Error?e.name:'failed');return null;};// never a detail: it could carry a contact
const isOn=async(db:D1Database)=>(await db.prepare("select count(*) n from contact_state where(k='schema' and v='1') or(k='mode' and v='on')").all<{n:number}>()).results[0]?.n===2;
/** An account that is closed, or lacks its second factor, may do nothing here. */
const mayAct=(who:Asker)=>!who.disabled&&!who.missing&&(!who.enrolled||who.level==='aal2');

/** The same rule as /api/contact/project-lead: the test asks both the same things. */
export function mayRead(reader:string,pro:Professional,r:Request):Exclude<Answer,{given:true}>['why']|null{
 if(!pro||pro.is_banned)return'not_professional';
 if(r.client_id===reader)return'own';
 const chosen=r.contact_mode==='proposals'&&r.accepted_professional_id===pro.id;
 if(r.contact_mode==='proposals'&&!chosen)return'not_chosen';
 const working=chosen&&r.status==='in_progress';
 return working||(r.status==='open'&&r.allow_direct_contact===true)?null:'closed';
}

async function requestOf(id:string):Promise<Request|null>{
 const {data,error}=await createAdminClient().from('projects').select('client_id,status,contact_mode,allow_direct_contact,allow_phone_contact,accepted_professional_id').eq('id',id).maybeSingle();
 if(error)throw error;
 return data as Request|null;
}

/** Keeps the contact of one's own request. It is written once, with the request, and never changes. False: not theirs. Null: not here; it is in Supabase. */
export async function saveRequestContact(env:ContactEnv,who:Asker,id:string,contact:Contact,now=Date.now()):Promise<boolean|null>{
 const db=env.CONTACTO_D1,keys=keysOf(env.CONTACT_KEYS);if(!db||!keys)return null;
 try{
  if(!await inTime(isOn(db)))return null;
  if(!UUID.test(id)||!mayAct(who)||(await requestOf(id))?.client_id!==who.user.id)return false;
  const {key,sealed}=await seal(keys,'request',id,who.user.id,contact);
  await inTime(db.prepare("insert into contacts(kind,item,owner,key_name,sealed,at) select 'request',?1,?2,?3,?4,?5 where not exists(select 1 from contact_gone where owner=?2) on conflict(kind,item) do nothing").bind(id,who.user.id,key,sealed,now).run());
  return true;
 }catch(e){return failed('save',e);}
}

/** The phone of whoever published a request, for a professional. Null: ask Supabase, as today. */
export async function readRequestContact(env:ContactEnv,who:Asker,id:string,now=Date.now()):Promise<Answer|null>{
 const db=env.CONTACTO_D1,keys=keysOf(env.CONTACT_KEYS);if(!db||!keys||!UUID.test(id))return null;
 try{
  if(!await inTime(isOn(db)))return null;
  const [{data:pro,error},request]=await Promise.all([createAdminClient().from('professionals').select('id,is_banned').eq('profile_id',who.user.id).maybeSingle(),requestOf(id)]);
  if(error)throw error;
  if(!request)return null;
  const why=mayAct(who)?mayRead(who.user.id,pro as Professional,request):'account';
  const note=db.prepare("insert into contact_reads(at,reader,kind,item,owner,given,why) select ?1,?2,kind,item,owner,?4,?5 from contacts where kind='request' and item=?3 and owner=?6").bind(now,who.user.id,id,why?0:1,why??'',request.client_id);
  if(why){await inTime(note.run());return{given:false,why};}
  const [,row]=await inTime(db.batch<{key_name:string;sealed:string}>([note,db.prepare("select key_name,sealed from contacts where kind='request' and item=?1 and owner=?2").bind(id,request.client_id)]));
  const kept=row?.results[0];if(!kept)return null;
  const {phone}=await open(keys,'request',id,request.client_id,kept.key_name,kept.sealed);
  return phone?{given:true,phone,call:request.allow_phone_contact===true}:null;
 }catch(e){return failed('read',e);}
}

/** With one's own request, when it is deleted. Throws: it must be tried again. */
export async function forgetRequest(env:ContactEnv,who:Asker,id:string):Promise<void>{
 await env.CONTACTO_D1?.prepare("delete from contacts where kind='request' and item=?1 and owner=?2").bind(id,who.user.id).run();
}

/** Everything of an account that leaves: its contacts, and who read them or what it read. For the job that deletes accounts, also with `mode` in `off`. Throws: it must be tried again. */
export async function forgetPerson(env:ContactEnv,person:string,now=Date.now()):Promise<void>{
 const db=env.CONTACTO_D1;if(!db)return;
 await db.batch([db.prepare('insert into contact_gone(owner,at) values(?1,?2) on conflict(owner) do nothing').bind(person,now),
  db.prepare('delete from contacts where owner=?1').bind(person),db.prepare('delete from contact_reads where owner=?1 or reader=?1').bind(person)]);
}

/** Once a day: what was kept long enough about who read what. */
export async function tidyReads(env:ContactEnv,now=Date.now()):Promise<void>{
 await env.CONTACTO_D1?.prepare('delete from contact_reads where at<?1').bind(now-KEPT_MS).run();
}
