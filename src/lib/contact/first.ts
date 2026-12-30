import 'server-only';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {D1Database} from '@/lib/directory/d1/read';
import {areaWasFirst,refreshAreas} from '@/lib/data-d1';
import type {Area} from '@/lib/data-d1/areas';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {createAdminClient} from '@/lib/supabase/admin';
import {CONFLICT_CODE,DATABASE_CONFLICT_CODE} from '@/lib/supabase/conflict-code';
import {contactEnv} from './door';
import {PARTS,type Part} from './parts';
import {keysOf,openText,sealText,type Keys} from './seal';

// What a person saves with contact details in it, first in the encrypted base and then in Supabase (docs/infra/negocio-primero-d1.md): a business that is created or corrected, a claim, a table that is booked (docs/infra/reservas-primero-d1.md), what is written to support (docs/infra/soporte-primero-d1.md), and a review without an account (docs/infra/resenas-sin-cuenta-primero-d1.md).
// The whole call is sealed, sent at once, and leaves with the answer of Supabase; only when Supabase does not answer it waits, and whoever saved it is told that it was saved. Supabase goes on
// knowing: the same function as always decides, with the receipt of `act`, so that sent twice it is done once (955, 960, 961, 963 and 980).
// Nothing of what it says goes to a log, and nothing is worked out from it outside the seal. `actor` always comes from the session.
type Rpc=Pick<SupabaseClient,'rpc'>;
type Admin=Pick<SupabaseClient,'rpc'|'from'>;
export type Wrong={code?:string;hint?:string;message:string};
export type Call='dir_place_owner_create'|'dir_owner_place_update'|'dir_place_mutate'|'dir_claim_open_reviewed'|'dir_reservation_request'|'dir_reservation_decide'|'support_open_once'|'support_reply_once'|'enqueue_email_delivery'|'dir_place_contact_record'|'dir_review_submit';
type Said={call:Call;input:Record<string,unknown>;/** What whoever saved it was told. */answer:unknown;/** The business, to tell them later if it is refused. */name:string|null;/** What is needed to finish or to tell it later, and Supabase does not get. */more?:Record<string,unknown>};
export type Waiting=Said&{actor:string;act:string;item:string};
type Row={actor:string;act:string;part:Part;item:string;key_name:string;sealed:string;at:number;next_at:number;tries:number;lease:number;refused:number;/** 0005: they already know that it was refused, and it only stays for its private link. */told?:number;/** 0005: Supabase has it, and what follows from it is still to be done (after.ts). */arrived?:number};
/** Who saves without an account: the hash of their device, which Supabase also has. */
const VISITOR='visitor:';
export const visitorActor=(hash:string)=>VISITOR+hash;
export const isVisitor=(actor:string)=>actor.startsWith(VISITOR);
type Sent={how:'done';data:unknown}|{how:'no';error:Wrong}|{how:'later'}|{how:'missing'};
/** `usual`: what the route does without this, whole. `ok`: whether it was saved; null, it did not say. */
export type Write<T>={part:Part;actor:string;act:string;item:string;call:Call;input:Record<string,unknown>;
 /** Only what the recent copies say that is clearly allowed: the answer to give, and the name. Null: Supabase decides, as always. */
 judge:()=>Promise<Pick<Said,'answer'|'name'|'more'>|null>;/** The hash of the private link that whoever saved it receives (0005): it opens this one for whoever has it. */link?:string;/** What the same person writes one after another: when what waits of the same item cannot be sent, this one waits behind it, in order, instead of being tried again. */behind?:true;usual:()=>PromiseLike<T>;ok:(answer:T)=>boolean|null};
/** `waits`: Supabase does not have it yet, and what follows from it is done when it arrives (after.ts). */
export type Outcome<T>={usual:T}|{data:unknown;waits?:true}|{error:Wrong};
/** With one of these Supabase said no; without a code of the database, it did not answer. */
export const saidNo=(code:string|undefined)=>/^(P0002|22023|23505|23514|40001|42501|54000)$/.test(code??'');

const DB_MS=1_500,/** How long somebody waits for Supabase. */SEND_MS=6_000,/** After this, a request that was left behind does nothing in Supabase. */UNTIL_MS=20_000,LEASE_MS=60_000,MINUTE=60_000,LATEST_MS=15*MINUTE;
const /** Of one person at a time. */MOST=10,GROUP=20,/** Six hours of trying to tell are enough. */TELL_MS=6*3_600_000;
const PENDING:Wrong={message:'write pending'},REUSED:Wrong={code:'22023',message:'Action id reused'};
const inTime=<T>(p:Promise<T>)=>withPromiseTimeout(p,DB_MS,'sealed-writes-timeout');
const noted=(what:string,e?:unknown)=>console.error('[sealed]',what,e instanceof Error?e.name:'');// never a detail: it could carry a contact
/** The copies that each one changes. */
const AREAS:Record<Call,()=>Area[]>={dir_place_owner_create:()=>['resenas','negocio','reclamos'],dir_place_mutate:()=>['resenas','negocio'],dir_claim_open_reviewed:()=>['resenas','negocio','reclamos'],
 dir_reservation_request:()=>['contactos'],dir_reservation_decide:()=>['contactos'],support_open_once:()=>['estados'],support_reply_once:()=>['estados'],enqueue_email_delivery:()=>[],dir_place_contact_record:()=>[],dir_review_submit:()=>['resenas'],
 dir_owner_place_update:()=>areaWasFirst('horarios')?['negocio','horarios']:['negocio']};
/** The function that receives each one, when it is not that of 955. */
const DOOR:Partial<Record<Call,string>>={dir_reservation_request:'dir_first_apply_reservation',dir_reservation_decide:'dir_first_apply_reservation',support_open_once:'support_first_apply',support_reply_once:'support_first_apply',enqueue_email_delivery:'mail_first_apply',dir_place_contact_record:'dir_first_apply_guest',dir_review_submit:'dir_first_apply_guest'};

type Base={db:D1Database;keys:Keys};
async function base():Promise<Base|null>{
 const {CONTACTO_D1:db,CONTACT_KEYS}=await contactEnv(),keys=keysOf(CONTACT_KEYS);
 return db&&keys?{db,keys}:null;
}
const opened=async(keys:Keys,r:Row):Promise<Waiting>=>({...JSON.parse(await openText(keys,`write:${r.part}`,`${r.act}:${r.item}`,r.actor,r.key_name,r.sealed)) as Said,actor:r.actor,act:r.act,item:r.item});
/** The hour at which the cédula was looked up is of each try: it does not make it another request. What is written to support has its own digest: a retry uploads its files again. */
const same=(a:Pick<Said,'call'|'input'>,b:Pick<Said,'call'|'input'>)=>{const text=(x:Pick<Said,'call'|'input'>)=>JSON.stringify(x.call.startsWith('support_')?[x.call,x.input.content,x.input.ticketId]:[x.call,x.input],(k,v:unknown)=>k==='checkedAt'?undefined:v);return text(a)===text(b);};

async function ask(admin:Rpc,w:Pick<Waiting,'actor'|'call'|'input'>):Promise<Sent>{
 try{
  const r=await withPromiseTimeout(admin.rpc(DOOR[w.call]??'dir_first_apply',{p_call:w.call,p_actor:isVisitor(w.actor)?null:w.actor,p_input:w.input,p_until:new Date(Date.now()+UNTIL_MS).toISOString()}),SEND_MS);
  if(r.error)return{how:r.error.code==='PGRST202'||r.error.code==='42883'?'missing':'later'};
  const a=r.data as {ok?:unknown;result?:unknown;code?:string;hint?:string|null;message?:string}|null;
  // Copied now. Before the call the copies are not held back, as writeArea does: without an answer, the next person could not be judged by them; what waits is shown to whoever saved it.
  if(a?.ok===true){const areas=AREAS[w.call]();if(areas.length)await refreshAreas(...areas);return{how:'done',data:a.result};}
  return a?.ok===false?{how:'no',error:{code:a.code===DATABASE_CONFLICT_CODE?CONFLICT_CODE:a.code,hint:a.hint??undefined,message:a.message??'refused'}}:{how:'later'};
 }catch{return{how:'later'};}
}
const drop=(db:D1Database,r:Pick<Row,'actor'|'act'>)=>inTime(db.prepare('delete from sealed_writes where actor=?1 and act=?2').bind(r.actor,r.act).run()).catch(e=>noted('drop',e));// if it stays, it is sent again and has its receipt
/** Something else of the same item waits before it. */
const EARLIER='exists(select 1 from sealed_writes p where p.item=sealed_writes.item and p.refused=0 and p.arrived=0 and(p.at<sealed_writes.at or(p.at=sealed_writes.at and p.act<sealed_writes.act)))';
/** Sends one that waits. `here`: whoever saved it is waiting for this answer, and hears a refusal now; if not, it is left noted and they are told. `busy`: somebody else is sending it, or, of what goes in order, another is before. */
async function deliver({db,keys}:Base,admin:Rpc,r:Row,here:boolean):Promise<Sent|{how:'busy'}>{
 const now=Date.now(),mine=await inTime(db.prepare(`update sealed_writes set lease=?3,tries=tries+1 where actor=?1 and act=?2 and refused=0 and lease<=?4${r.part==='support'?` and not ${EARLIER}`:''} returning tries`).bind(r.actor,r.act,now+LEASE_MS,now).all<{tries:number}>());
 if(!mine.results[0])return{how:'busy'};
 let sent:Sent,follows=false;try{const w=await opened(keys,r);follows=!here&&!!DOOR[w.call];sent=await ask(admin,w);}catch(e){noted('open',e);sent={how:'later'};}
 return finish(db,r,sent,mine.results[0].tries,here,follows);
}
async function finish(db:D1Database,r:Pick<Row,'actor'|'act'>,sent:Sent,tries:number,here:boolean,follows=false):Promise<Sent>{
 // Whoever sends it here only needed it to arrive: the notices of its route are given by the job of every minute.
 if(sent.how==='done'&&follows)await inTime(db.prepare('update sealed_writes set arrived=1,lease=0,next_at=?3 where actor=?1 and act=?2').bind(r.actor,r.act,Date.now()).run()).catch(e=>noted('arrived',e));// if it is not noted, it is sent again and has its receipt
 else if(sent.how==='done'||(sent.how==='no'&&here))await drop(db,r);
 else await inTime(db.prepare('update sealed_writes set lease=0,next_at=?3,refused=?4 where actor=?1 and act=?2').bind(r.actor,r.act,sent.how==='no'?Date.now():Date.now()+Math.min(MINUTE*2**Math.max(0,tries-1),LATEST_MS),sent.how==='no'?1:0).run()).catch(e=>noted('later',e));
 return sent;
}
const one=async(db:D1Database,actor:string,act:string)=>(await inTime(db.prepare('select * from sealed_writes where actor=?1 and act=?2').bind(actor,act).all<Row>())).results[0];

/** One that this person already sent, the same or another tap of it. Null: it is no longer here, and Supabase has its receipt. */
async function again(b:Base,r:Row,w:Pick<Said,'call'|'input'>):Promise<{data:unknown;waits?:true}|{error:Wrong}|null>{
 const said=await opened(b.keys,r);if(!same(said,w))return{error:REUSED};
 if(r.arrived)return null;
 if(r.refused){await drop(b.db,r);return null;}
 for(let i=0;i<8;i++){
  const sent=await deliver(b,createAdminClient(),r,true);
  if(sent.how==='done')return{data:sent.data};
  if(sent.how==='no')return{error:sent.error};
  if(sent.how!=='busy')return{data:said.answer,waits:true};
  await new Promise(ok=>setTimeout(ok,400));
  const left=await one(b.db,r.actor,r.act);if(!left)return null;
  // Nobody is sending it: it waits behind another.
  if(!left.refused&&!left.arrived&&left.lease<=Date.now())return{data:said.answer,waits:true};
 }
 return{error:PENDING};
}

/** Saves it first in D1 when it is on and clearly allowed; if not, `usual`, after what waited of the same business. Whatever fails here ends in `usual`, whose receipt is the same. */
export async function firstHere<T>(w:Write<T>):Promise<Outcome<T>>{
 const usual=async():Promise<Outcome<T>>=>({usual:await w.usual()}),actor=w.actor.toLowerCase(),act=w.act.toLowerCase(),item=w.item.toLowerCase(),b=await base();if(!b)return usual();
 const {db,keys}=b,on=process.env[PARTS[w.part]]==='1';
 let mode='0',rows:Row[],after=false;
 try{
  const [state,waits]=await inTime(db.batch<Row&{v:string}>([db.prepare('select v from contact_state where k=?1').bind(`first:${w.part}`),db.prepare('select * from sealed_writes where item=?1 or actor=?2 order by at').bind(item,actor)]));
  mode=on?state?.results[0]?.v??'0':'0';rows=waits?.results??[];
  const before=rows.find(r=>r.actor===actor&&r.act===act);
  if(before){const a=await again(b,before,w);return a??usual();}
  for(const r of rows)if(r.item===item&&!r.refused&&!r.arrived){
   // One that has just failed is not tried again while they wait.
   if(!(w.behind&&(after||r.next_at>Date.now()))&&['done','no'].includes((await deliver(b,createAdminClient(),r,false)).how))continue;
   if(!w.behind||mode!=='1')return{error:PENDING};
   after=true;
  }
 }catch(e){noted('read',e);return usual();}
 if(mode!=='1'&&mode!=='compare')return usual();
 const ruled=await w.judge().catch(()=>null);
 if(mode==='compare'){
  const answer=await w.usual(),saved=w.ok(answer);
  if(saved!==null)await inTime(db.prepare("insert into contact_state(k,v) values(?1,'1') on conflict(k) do update set v=cast(cast(contact_state.v as integer)+1 as text)").bind(`first:${w.part}_${saved===!!ruled?'same':ruled?'db_no':'d1_no'}`).run()).catch(e=>noted('count',e));
  return{usual:answer};
 }
 if(!ruled)return after?{error:PENDING}:usual();
 const now=Date.now(),said:Said={call:w.call,input:w.input,...ruled};
 let kept:Row|undefined;
 try{
  const {key,sealed}=await sealText(keys,`write:${w.part}`,`${act}:${item}`,actor,JSON.stringify(said));
  // Its switch is looked at here again: going back counts for what is about to be saved.
  kept=(await inTime(db.prepare(`insert into sealed_writes(actor,act,part,item,key_name,sealed,at,next_at,tries,lease${w.link?',link':''}) select ?1,?2,?3,?4,?5,?6,?7,?7,1,?8${w.link?',?10':''}
   where exists(select 1 from contact_state where k=?9 and v='1') and not exists(select 1 from contact_gone where owner=?1) and(select count(*) from sealed_writes where actor=?1)<${MOST} on conflict(actor,act) do nothing returning *`)
   .bind(actor,act,w.part,item,key,sealed,now,after?0:now+LEASE_MS,`first:${w.part}`,...w.link?[w.link]:[]).all<Row>())).results[0];
  // The other of two taps arrived first.
  if(!kept){const other=await one(db,actor,act);if(!other)return after?{error:PENDING}:usual();return await again(b,other,w)??usual();}
 }catch(e){noted('save',e);return after?{error:PENDING}:usual();}
 if(after)return{data:ruled.answer,waits:true};
 const sent=await finish(db,kept,await ask(createAdminClient(),{actor,call:w.call,input:w.input}),1,true);
 if(sent.how==='done')return{data:sent.data};
 if(sent.how==='no')return{error:sent.error};
 // Without 955 nothing of this may be told as saved.
 if(sent.how==='missing'){await drop(db,kept);return usual();}
 return{data:ruled.answer,waits:true};
}

/** Of what nobody waits for on a screen (an e-mail): at most these, and none bigger than what a row holds. */
const KEPT=500,LARGEST=1_000_000;
/** Keeps what Supabase did not take, to be sent later by the job of every minute (docs/infra/correo-do.md, section 8). Only while its switch is in `1`. False: it was not kept. */
export async function keepSealed(w:Said&{part:Part;actor:string;act:string;item:string}):Promise<boolean>{
 if(process.env[PARTS[w.part]]!=='1')return false;
 try{
  const b=await base();if(!b)return false;
  const {call,input,answer,name,more}=w,{key,sealed}=await sealText(b.keys,`write:${w.part}`,`${w.act}:${w.item}`,w.actor,JSON.stringify({call,input,answer,name,more}));if(sealed.length>LARGEST)return false;
  await inTime(b.db.prepare(`insert into sealed_writes(actor,act,part,item,key_name,sealed,at,next_at) select ?1,?2,?3,?4,?5,?6,?7,?7
   where exists(select 1 from contact_state where k=?8 and v='1') and(select count(*) from sealed_writes where part=?3)<${KEPT} on conflict(actor,act) do nothing`).bind(w.actor,w.act,w.part,w.item,key,sealed,Date.now(),`first:${w.part}`).run());
  return !!await one(b.db,w.actor,w.act);
 }catch(e){noted('keep',e);return false;}
}
/** Before an account is deleted: the e-mails for its address that Supabase does not have yet. One that does not open cannot be sent either. */
export async function forgetKeptMail(address:string):Promise<void>{
 const b=await base();if(!b)return;
 const {results}=await b.db.prepare("select * from sealed_writes where part='mail'").bind().all<Row>().catch(e=>{if(/no such table/i.test(String(e)))return{results:[] as Row[]};throw e;});
 for(const r of results)if(await opened(b.keys,r).then(w=>w.input.recipient===address.trim().toLowerCase(),()=>false))await b.db.prepare('delete from sealed_writes where actor=?1 and act=?2').bind(r.actor,r.act).run();
}

/** What waits of a business, before something else is done with it: false, it could not be sent now. */
export async function settleItem(item:string):Promise<boolean>{
 const b=await base();if(!b)return true;
 try{
  const {results}=await inTime(b.db.prepare('select * from sealed_writes where item=?1 and refused=0 order by at').bind(item.toLowerCase()).all<Row>());
  for(const r of results)if(!r.arrived&&!['done','no'].includes((await deliver(b,createAdminClient(),r,false)).how))return false;
  return true;
 }catch(e){noted('settle',e);return true;/* what waits asks for the revision it knew: nothing old undoes something new */}
}
/** What this person saved and Supabase does not have yet, to show it to them alone. What is due is sent before. `item`: only of that business. */
export async function waitingOf(actor:string,part:Part,item?:string):Promise<Waiting[]>{
 const b=await base();if(!b)return[];
 try{
  const {results}=await inTime(b.db.prepare('select * from sealed_writes where actor=?1 and part=?2 and refused=0 and(?3 is null or item=?3) order by at').bind(actor.toLowerCase(),part,item?.toLowerCase()??null).all<Row>()),out:Waiting[]=[];
  for(const r of results)if(!r.arrived&&(r.next_at>Date.now()||!['done','no'].includes((await deliver(b,createAdminClient(),r,false)).how)))out.push(await opened(b.keys,r));
  return out;
 }catch(e){noted('waiting',e);return[];}
}
/** The one of a private link, for whoever has it: what waits, or was refused. What is due is sent before. Null: Supabase knows. */
export async function waitingAt(link:string):Promise<Waiting&{at:number;refused:boolean}|null>{
 const b=await base();if(!b)return null;
 try{
  const r=(await inTime(b.db.prepare('select * from sealed_writes where link=?1').bind(link).all<Row>())).results[0];if(!r||r.arrived)return null;
  if(!r.refused&&r.next_at<=Date.now()){const how=(await deliver(b,createAdminClient(),r,false)).how;if(how==='done')return null;if(how==='no')r.refused=1;}
  return{...await opened(b.keys,r),at:r.at,refused:r.refused===1};
 }catch(e){noted('link',e);return null;}
}

/** One that arrived is asked for again, to know what was answered: it has its receipt. */
async function repeat({db,keys}:Base,admin:Rpc,r:Row):Promise<Sent>{
 const now=Date.now(),mine=await inTime(db.prepare('update sealed_writes set lease=?3 where actor=?1 and act=?2 and lease<=?4 returning act').bind(r.actor,r.act,now+LEASE_MS,now).all());
 return mine.results.length?ask(admin,await opened(keys,r)):{how:'later'};
}

/** How to tell somebody that what they saved was refused later. */
function told(w:Waiting){
 if(w.call==='support_open_once'||w.call==='support_reply_once')return{que:'caso' as const,link:'/soporte'};
 if(w.call==='dir_reservation_request')return{que:'reserva' as const,link:`/negocios/${encodeURIComponent(String(w.input.slug))}`};
 if(w.call==='dir_reservation_decide')return{que:'reserva_negocio' as const,link:`/dashboard/negocio/reservas?lugar=${encodeURIComponent(String(w.more?.slug))}`};
 if(w.call==='dir_claim_open_reviewed')return{que:'reclamo' as const,link:`/negocios/${encodeURIComponent(String(w.input.slug))}`};
 return w.call==='dir_owner_place_update'?{que:'contacto_negocio' as const,link:'/dashboard/negocio/perfil'}:{que:'negocio' as const,link:'/dashboard/negocio'};
}
/** What only its part knows how to do later. `arrived`: the notices that its route gives when Supabase answers at once; false, not now. `tell`: to somebody without an account, that it was refused.
 * `stays`: until when its private link goes on saying that it was refused. */
export type After={arrived:(admin:Admin,w:Waiting,data:unknown)=>Promise<boolean>;tell?:(w:Waiting)=>void|Promise<void>;stays?:(w:Waiting)=>number};
/** Every minute (minute.ts, after.ts), whatever the variables say: sends what waits, and tells once what was refused. How many were finished. */
export async function drainSealed(admin:Admin,afterOf:(part:Part)=>Promise<After|null>=async()=>null):Promise<number>{
 const b=await base();if(!b)return 0;
 const {results}=await b.db.prepare('select * from sealed_writes where next_at<=?1 and lease<=?1 order by next_at limit ?2').bind(Date.now(),GROUP).all<Row>();
 let done=0;
 for(const r of results){
  try{
   let refused=r.refused===1;
   if(!refused){
    const sent=r.arrived?await repeat(b,admin,r):await deliver(b,admin,r,false);
    // It goes behind another: it does not take the place of what can be sent.
    if(sent.how==='busy'){await b.db.prepare('update sealed_writes set next_at=?3 where actor=?1 and act=?2 and lease<=?4').bind(r.actor,r.act,Date.now()+MINUTE,Date.now()).run();continue;}
    if(sent.how==='done'&&DOOR[(await opened(b.keys,r)).call]){
     const told=await(await afterOf(r.part))?.arrived(admin,await opened(b.keys,r),sent.data).catch(e=>{noted('after',e);return false;});
     if(told||Date.now()-r.at>TELL_MS){await drop(b.db,r);done++;}else await b.db.prepare('update sealed_writes set lease=0,next_at=?3 where actor=?1 and act=?2').bind(r.actor,r.act,Date.now()+MINUTE).run();
     continue;
    }
    if(sent.how==='done'){done++;if(r.part==='places')await import('@/lib/directory/d1').then(m=>m.renewDirectoryPlace(r.item)).catch(()=>{});continue;}
    refused=sent.how==='no';
   }
   if(!refused)continue;
   if(r.told){await drop(b.db,r);done++;continue;}
   const w=await opened(b.keys,r).catch(()=>null),{avisarNoSeGuardo}=await import('@/lib/notifications/no-se-guardo');
   const after=await afterOf(r.part);
   // Without an account there is no bell: it is told by e-mail, if they left one, and in their private link.
   const said=w&&isVisitor(w.actor)?(await after?.tell?.(w),true):w?await avisarNoSeGuardo(admin,{...told(w),llave:`sellado:${r.act}`,userId:r.actor,nombre:w.name}).catch(()=>false):false;
   const stays=w&&after?.stays?.(w)||0;
   if(said||Date.now()-r.at>TELL_MS){if(stays>Date.now())await b.db.prepare('update sealed_writes set told=1,next_at=?3 where actor=?1 and act=?2').bind(r.actor,r.act,stays).run();else await drop(b.db,r);done++;}
   else await b.db.prepare('update sealed_writes set next_at=?3 where actor=?1 and act=?2').bind(r.actor,r.act,Date.now()+MINUTE).run();
  }catch(e){noted('drain',e);}
 }
 return done;
}
