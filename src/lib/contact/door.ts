import 'server-only';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {createAdminClient} from '@/lib/supabase/admin';
import type {LiveSession} from '@/lib/session/gateway';
import type {D1Database} from '@/lib/directory/d1/read';
import {keysOf,open,seal,stateKey,type Contact,type Kind} from './seal';
export type {Contact};

// The only door to the contact details of people that are in D1 (docs/infra/datos-de-contacto.md). Supabase still has everything and is the one that knows; copy.ts brings here what changes there.
// Without the database or its key, with `mode` in another thing than `on`, or with a copy that is old or did not compare well, a read answers null and whoever asks goes on with Supabase.
// Who may read something private is decided here again, each time, and nothing of it is given without being noted: both go in one transaction. Private: the contact of a request, that of an account and that of a quote.
// The number of a publication and those of a professional profile are given by the site to whoever asks, with an hourly limit: they are not noted, and they are read here only where that saves a question to Supabase.
export type ContactEnv={CONTACTO_D1?:D1Database;CONTACT_KEYS?:string};
/** Who asks, as knownSession says it. */
export type Asker=Pick<LiveSession,'disabled'|'missing'|'enrolled'|'level'>&{user:{id:string}};
export type Answer={given:true;phone:string;/** They also accept calls. */call:boolean}|{given:false;why:'account'|'not_professional'|'own'|'not_chosen'|'closed'};
export type RequestFacts={client_id:string;status:string;contact_mode:string|null;allow_direct_contact:boolean|null;allow_phone_contact:boolean|null;accepted_professional_id:string|null};
type Professional={id:string;is_banned:boolean|null}|null;
/** What whoever asks has just read in the database, in this same request: it is not asked again. */
export type Facts={pro:Professional;request:RequestFacts;/** Not chosen, but the client accepted it when they published and three days went by (projects/respaldo-whatsapp.ts). */backup?:boolean};
const WAIT_MS=1_500,/** The job runs every minute: an older copy may lack a change. */FRESH_MS=5*60_000,UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const inTime=<T>(p:Promise<T>)=>withPromiseTimeout(p,WAIT_MS,'contact-d1-timeout');
const failed=(what:string,e:unknown)=>{console.error('[contact]',what,e instanceof Error?e.name:'failed');return null;};// never a detail: it could carry a contact
const has=(modes:string,kind:Kind)=>`(select count(*) from contact_state where(k='schema' and v='1') or(k='${stateKey(kind,'mode')}' and v in(${modes})))=2`;
const reads=(kind:Kind)=>`${has("'on'",kind)} and exists(select 1 from contact_state where k='${stateKey(kind,'trust')}' and v='1') and exists(select 1 from contact_state where k='${stateKey(kind,'fresh')}' and cast(v as integer)>?1)`;
const keeps=(kind:Kind)=>has("'compare','on'",kind),READS=reads('request'),KEEPS=keeps('request');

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
export function mayRead(reader:string,pro:Professional,r:RequestFacts,backup=false):Exclude<Answer,{given:true}>['why']|null{
 if(!pro||pro.is_banned)return'not_professional';
 if(r.client_id===reader)return'own';
 const chosen=r.contact_mode==='proposals'&&r.accepted_professional_id===pro.id;
 if(r.contact_mode==='proposals'&&!chosen&&!(backup&&r.status==='open'&&!r.accepted_professional_id))return'not_chosen';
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
  const why=mayAct(who)?mayRead(who.user.id,pro,request,facts?.backup===true):'account',from="from contacts where kind='request' and item=?2 and owner=?3";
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

type Kept={item:string;owner:string;key_name:string;sealed:string};
const NONE:ReadonlyMap<string,Contact>=new Map();
const opened=async(keys:NonNullable<ReturnType<typeof keysOf>>,kind:Kind,rows:Kept[])=>new Map(await Promise.all(rows.map(async r=>[r.item,await open(keys,kind,r.item,r.owner,r.key_name,r.sealed)] as const)));
const IN='item in(select value from json_each(?2))';

/** What anybody may ask the site for, by its number; `owner`: only what is of that account. Whatever is not in the answer is asked to Supabase: all of it when this is off. */
async function shared(env:ContactEnv,kind:'job'|'offer'|'professional',items:readonly string[],owner:string|null,now:number):Promise<ReadonlyMap<string,Contact>>{
 const db=env.CONTACTO_D1,keys=keysOf(env.CONTACT_KEYS),ids=items.filter(i=>UUID.test(i));if(!db||!keys||!ids.length)return NONE;
 try{
  const {results}=await inTime(db.prepare(`select item,owner,key_name,sealed from contacts where kind=?3 and ${IN} and(?4 is null or owner=?4) and ${reads(kind)}`).bind(now-FRESH_MS,JSON.stringify(ids),kind,owner).all<Kept>());
  return await opened(keys,kind,results);
 }catch(e){failed('read',e);return NONE;}
}
export type Publication='job'|'offer';
/** The own numbers of some publications of `owner`: for that person, who edits them, or for the link that anybody may ask for. */
export const publicationNumbers=(env:ContactEnv,kind:Publication,owner:string,ids:readonly string[],now=Date.now())=>shared(env,kind,ids,owner,now);
/** The contact of a professional profile, for whoever the site already gives it to. */
export const professionalContact=async(env:ContactEnv,id:string,now=Date.now())=>(await shared(env,'professional',[id],null,now)).get(id)??null;

/** The number of a publication that its owner has just corrected and Supabase has already saved: their form must not start from the old one. What was there before a new one, or without this, the copy brings. */
export async function correctPublication(env:ContactEnv,kind:Publication,owner:string,id:string,phone:string|null,now=Date.now()):Promise<void>{
 const db=env.CONTACTO_D1,keys=keysOf(env.CONTACT_KEYS);if(!db||!keys||!UUID.test(id))return;
 try{
  if(!phone){await forgetPublication(env,kind,owner,id);return;}
  const {key,sealed}=await seal(keys,kind,id,owner,{phone,email:null});
  await inTime(db.prepare(`insert into contacts(kind,item,owner,key_name,sealed,at) select ?1,?2,?3,?4,?5,?6 where ${keeps(kind)} and not exists(select 1 from contact_gone where owner=?3)
   on conflict(kind,item) do update set key_name=excluded.key_name,sealed=excluded.sealed,at=excluded.at where contacts.owner=excluded.owner`).bind(kind,id,owner,key,sealed,now).run());
 }catch(e){failed('save',e);}
}

/** Why somebody may see the contact of an account: a client chose their proposal, or the person applied to their job. As whoever asks has just read it. */
export type Bond={by:'proposal'|'application';/** Whose contact it is. */owner:string;/** Whose proposal was chosen, or whose job it is. */reader:string;state:string|null};
export const bondOpens=(reader:string,b:Bond)=>b.reader===reader&&(b.by==='proposal'?b.state==='accepted':b.state!=='withdrawn');
/** The phone and the e-mail of some accounts, each one noted. Whatever is not in the answer is asked to Supabase. */
export async function readAccounts(env:ContactEnv,who:Asker,bonds:readonly Bond[],now=Date.now()):Promise<ReadonlyMap<string,Contact>>{
 const db=env.CONTACTO_D1,keys=keysOf(env.CONTACT_KEYS);if(!db||!keys||!mayAct(who))return NONE;
 const owners=[...new Set(bonds.filter(b=>bondOpens(who.user.id,b)&&UUID.test(b.owner)).map(b=>b.owner))];if(!owners.length)return NONE;
 try{
  const from=`from contacts where kind='account' and ${IN} and owner=item and ${reads('account')}`,list=JSON.stringify(owners);
  const [,rows]=await inTime(db.batch<Kept>([db.prepare(`insert into contact_reads(at,reader,kind,item,owner,given,why) select ?3,?4,kind,item,owner,1,'' ${from}`).bind(now-FRESH_MS,list,now,who.user.id),
   db.prepare(`select item,owner,key_name,sealed ${from}`).bind(now-FRESH_MS,list)]));
  return await opened(keys,'account',rows?.results??[]);
 }catch(e){failed('read',e);return NONE;}
}

/** The phone and e-mail that whoever asks wrote in their own quotes, each one noted: nobody else gets them here. Whatever is not in the answer is as Supabase says. */
export async function readQuoteContacts(env:ContactEnv,who:Asker,ids:readonly string[],now=Date.now()):Promise<ReadonlyMap<string,Contact>>{
 const db=env.CONTACTO_D1,keys=keysOf(env.CONTACT_KEYS),wanted=ids.filter(i=>UUID.test(i));if(!db||!keys||!mayAct(who)||!wanted.length)return NONE;
 try{
  const list=JSON.stringify(wanted),from=(owner:string)=>`from contacts where kind='quote' and ${IN} and owner=${owner} and ${reads('quote')}`;
  const [,rows]=await inTime(db.batch<Kept>([db.prepare(`insert into contact_reads(at,reader,kind,item,owner,given,why) select ?3,?4,kind,item,owner,1,'' ${from('?4')}`).bind(now-FRESH_MS,list,now,who.user.id),
   db.prepare(`select item,owner,key_name,sealed ${from('?3')}`).bind(now-FRESH_MS,list,who.user.id)]));
  return await opened(keys,'quote',rows?.results??[]);
 }catch(e){failed('read',e);return NONE;}
}

/** What its maker has just saved in a quote: their list must not show the one from before. Never over the quote of another account. Without this, the copy brings it. */
export async function saveQuoteContact(env:ContactEnv,who:Asker,id:string,contact:Contact,now=Date.now()):Promise<void>{
 const db=env.CONTACTO_D1,keys=keysOf(env.CONTACT_KEYS);if(!db||!keys||!UUID.test(id)||!mayAct(who))return;
 try{
  if(!contact.phone&&!contact.email){await forget(env,'quote',who.user.id,id);return;}
  const {key,sealed}=await seal(keys,'quote',id,who.user.id,contact);
  await inTime(db.prepare(`insert into contacts(kind,item,owner,key_name,sealed,at) select 'quote',?1,?2,?3,?4,?5 where ${keeps('quote')} and not exists(select 1 from contact_gone where owner=?2)
   on conflict(kind,item) do update set key_name=excluded.key_name,sealed=excluded.sealed,at=excluded.at where contacts.owner=excluded.owner`).bind(id,who.user.id,key,sealed,now).run());
 }catch(e){failed('save',e);}
}

const forget=async(env:ContactEnv,kind:Kind,owner:string,id:string)=>{if(env.CONTACTO_D1)await inTime(env.CONTACTO_D1.prepare('delete from contacts where kind=?1 and item=?2 and owner=?3').bind(kind,id,owner).run());};
/** With one's own request, when it is deleted. Throws; copy.ts also brings what was deleted. */
export const forgetRequest=(env:ContactEnv,who:Asker,id:string):Promise<void>=>forget(env,'request',who.user.id,id);
/** The same with a job or a promotion. */
export const forgetPublication=(env:ContactEnv,kind:Publication,owner:string,id:string):Promise<void>=>forget(env,kind,owner,id);

/** With one's own quote, when it is deleted. Never fails the deletion: copy.ts also brings what was deleted. */
export const forgetQuote=(env:ContactEnv,who:Asker,id:string):Promise<void>=>forget(env,'quote',who.user.id,id).catch(e=>{failed('forget',e);});

/** Everything of an account that leaves: its contacts, and who read them or what it read. For the job that deletes accounts, also with `mode` in `off`. Throws: it must be tried again. */
export async function forgetPerson(env:ContactEnv,person:string,now=Date.now()):Promise<void>{
 const db=env.CONTACTO_D1;if(!db)return;
 await db.batch([db.prepare('insert into contact_gone(owner,at) values(?1,?2) on conflict(owner) do nothing').bind(person,now),
  db.prepare('delete from contacts where owner=?1').bind(person),db.prepare('delete from contact_reads where owner=?1 or reader=?1').bind(person)]);
 // What waited to be sent (first.ts), where its migration is.
 await db.prepare('delete from sealed_writes where actor=?1').bind(person).run().catch(e=>{if(!/no such table/i.test(String(e)))throw e;});
}
