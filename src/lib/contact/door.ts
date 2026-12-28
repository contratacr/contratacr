import 'server-only';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {createAdminClient} from '@/lib/supabase/admin';
import type {LiveSession} from '@/lib/session/gateway';
import type {D1Database} from '@/lib/directory/d1/read';
import {keysOf,open,seal,type Contact} from './seal';
export type {Contact};

// The only door to the contact details of people that are in D1 (docs/infra/datos-de-contacto.md). Supabase still has everything and is the one that knows; copy.ts brings here what changes there.
// Without the database or its key, with `mode` in another thing than `on`, or with a copy that is old or did not compare well, a read answers null and whoever asks goes on with Supabase.
// Who may read is decided here again, each time. And nothing is given without being noted: both go in one transaction.
export type ContactEnv={CONTACTO_D1?:D1Database;CONTACT_KEYS?:string};
/** Who asks, as knownSession says it. */
export type Asker=Pick<LiveSession,'disabled'|'missing'|'enrolled'|'level'>&{user:{id:string}};
export type Answer={given:true;phone:string;/** They also accept calls. */call:boolean}|{given:false;why:'account'|'not_professional'|'own'|'not_chosen'|'closed'};
export type RequestFacts={client_id:string;status:string;contact_mode:string|null;allow_direct_contact:boolean|null;allow_phone_contact:boolean|null;accepted_professional_id:string|null};
type Professional={id:string;is_banned:boolean|null}|null;
/** What whoever asks has just read in the database, in this same request: it is not asked again. */
export type Facts={pro:Professional;request:RequestFacts};
const WAIT_MS=1_500,/** The job runs every minute: an older copy may lack a change. */FRESH_MS=5*60_000,UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const inTime=<T>(p:Promise<T>)=>withPromiseTimeout(p,WAIT_MS,'contact-d1-timeout');
const failed=(what:string,e:unknown)=>{console.error('[contact]',what,e instanceof Error?e.name:'failed');return null;};// never a detail: it could carry a contact
const has=(modes:string)=>`(select count(*) from contact_state where(k='schema' and v='1') or(k='mode' and v in(${modes})))=2`;
const READS=`${has("'on'")} and exists(select 1 from contact_state where k='trust' and v='1') and exists(select 1 from contact_state where k='fresh' and cast(v as integer)>?1)`,KEEPS=has("'compare','on'");

/** The database and the key of this Worker; nothing outside the main one, or where they do not exist. */
export async function contactEnv():Promise<ContactEnv>{
 try{
  const {getCloudflareContext}=await import('@opennextjs/cloudflare'),{CONTACTO_D1,CONTACT_KEYS}=getCloudflareContext().env as ContactEnv;
  return{CONTACTO_D1,CONTACT_KEYS};
 }catch{return{};/* no Worker */}
}
/** An account that is closed, or lacks its second factor, may do nothing here. */
const mayAct=(who:Asker)=>!who.disabled&&!who.missing&&(!who.enrolled||who.level==='aal2');

/** The same rule as /api/contact/project-lead: the test asks both the same things. */
export function mayRead(reader:string,pro:Professional,r:RequestFacts):Exclude<Answer,{given:true}>['why']|null{
 if(!pro||pro.is_banned)return'not_professional';
 if(r.client_id===reader)return'own';
 const chosen=r.contact_mode==='proposals'&&r.accepted_professional_id===pro.id;
 if(r.contact_mode==='proposals'&&!chosen)return'not_chosen';
 const working=chosen&&r.status==='in_progress';
 return working||(r.status==='open'&&r.allow_direct_contact===true)?null:'closed';
}

async function requestOf(id:string):Promise<RequestFacts|null>{
 const {data,error}=await createAdminClient().from('projects').select('client_id,status,contact_mode,allow_direct_contact,allow_phone_contact,accepted_professional_id').eq('id',id).maybeSingle();
 if(error)throw error;
 return data as RequestFacts|null;
}

/** Keeps the contact of one's own request as soon as it is published; what changes later is brought by copy.ts. `owner`: whose it is, if it was just saved. False: not theirs. Null: not here; it is in Supabase. */
export async function saveRequestContact(env:ContactEnv,who:Asker,id:string,contact:Contact,now=Date.now(),owner?:string):Promise<boolean|null>{
 const db=env.CONTACTO_D1,keys=keysOf(env.CONTACT_KEYS);if(!db||!keys)return null;
 try{
  if(!UUID.test(id)||!mayAct(who)||(owner??(await requestOf(id))?.client_id)!==who.user.id)return false;
  const {key,sealed}=await seal(keys,'request',id,who.user.id,contact);
  const [on]=await inTime(db.batch<{n:number}>([db.prepare(`select count(*) n from contact_state where k='mode' and ${KEEPS}`),
   db.prepare(`insert into contacts(kind,item,owner,key_name,sealed,at) select 'request',?1,?2,?3,?4,?5 where ${KEEPS} and not exists(select 1 from contact_gone where owner=?2) on conflict(kind,item) do nothing`).bind(id,who.user.id,key,sealed,now)]));
  return on?.results[0]?.n===1?true:null;
 }catch(e){return failed('save',e);}
}

/** The phone of whoever published a request, for a professional. Null: ask Supabase, as today. */
export async function readRequestContact(env:ContactEnv,who:Asker,id:string,now=Date.now(),facts?:Facts):Promise<Answer|null>{
 const db=env.CONTACTO_D1,keys=keysOf(env.CONTACT_KEYS);if(!db||!keys||!UUID.test(id))return null;
 try{
  let pro=facts?.pro??null,request=facts?.request??null;
  if(!facts){
   const [mine,asked]=await Promise.all([createAdminClient().from('professionals').select('id,is_banned').eq('profile_id',who.user.id).maybeSingle(),requestOf(id)]);
   if(mine.error)throw mine.error;
   pro=mine.data as Professional;request=asked;
  }
  if(!request)return null;
  const why=mayAct(who)?mayRead(who.user.id,pro,request):'account',from="from contacts where kind='request' and item=?2 and owner=?3";
  const [on,,row]=await inTime(db.batch<{n:number;key_name:string;sealed:string}>([db.prepare(`select count(*) n from contact_state where k='mode' and ${READS}`).bind(now-FRESH_MS),
   db.prepare(`insert into contact_reads(at,reader,kind,item,owner,given,why) select ?4,?5,kind,item,owner,?6,?7 ${from} and ${READS}`).bind(now-FRESH_MS,id,request.client_id,now,who.user.id,why?0:1,why??''),
   ...why?[]:[db.prepare(`select key_name,sealed ${from} and ${READS}`).bind(now-FRESH_MS,id,request.client_id)]]));
  if(on?.results[0]?.n!==1)return null;
  if(why)return{given:false,why};
  const kept=row?.results[0];if(!kept)return null;
  const {phone}=await open(keys,'request',id,request.client_id,kept.key_name,kept.sealed);
  return phone?{given:true,phone,call:request.allow_phone_contact===true}:null;
 }catch(e){return failed('read',e);}
}

/** With one's own request, when it is deleted. Throws; copy.ts also brings what was deleted. */
export async function forgetRequest(env:ContactEnv,who:Asker,id:string):Promise<void>{
 if(env.CONTACTO_D1)await inTime(env.CONTACTO_D1.prepare("delete from contacts where kind='request' and item=?1 and owner=?2").bind(id,who.user.id).run());
}

/** Everything of an account that leaves: its contacts, and who read them or what it read. For the job that deletes accounts, also with `mode` in `off`. Throws: it must be tried again. */
export async function forgetPerson(env:ContactEnv,person:string,now=Date.now()):Promise<void>{
 const db=env.CONTACTO_D1;if(!db)return;
 await db.batch([db.prepare('insert into contact_gone(owner,at) values(?1,?2) on conflict(owner) do nothing').bind(person,now),
  db.prepare('delete from contacts where owner=?1').bind(person),db.prepare('delete from contact_reads where owner=?1 or reader=?1').bind(person)]);
}
