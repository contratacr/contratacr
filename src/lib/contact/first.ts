import 'server-only';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {D1Database} from '@/lib/directory/d1/read';
import {areaWasFirst,refreshAreas} from '@/lib/data-d1';
import type {Area} from '@/lib/data-d1/areas';
import {refusedText} from '@/lib/data-d1/refused-text';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {createAdminClient} from '@/lib/supabase/admin';
import {CONFLICT_CODE,DATABASE_CONFLICT_CODE} from '@/lib/supabase/conflict-code';
import {databaseAnswered,refusedForGood} from './answered';
import {contactEnv} from './door';
import {PARTS,type Part} from './parts';
import {keysOf,openText,sealText,type Keys} from './seal';

// What a person saves with contact details in it, first in the encrypted base and then in Supabase (docs/infra/negocio-primero-d1.md): a business that is created or corrected, a claim, a table that is booked (docs/infra/reservas-primero-d1.md), what is written to support (docs/infra/soporte-primero-d1.md), a review without an account (docs/infra/resenas-sin-cuenta-primero-d1.md), and the vehicles and properties of a seller (docs/infra/anuncios-primero-d1.md).
// The whole call is sealed, sent at once, and leaves with the answer of Supabase; what Supabase could never keep is not sealed; only when Supabase does not answer it waits, and whoever saved it is told that it was saved. Supabase goes on
// knowing: the same function as always decides, with the receipt of `act`, so that sent twice it is done once (955, 960, 961, 963, 980, 985 and 986).
// Nothing of what it says goes to a log, and nothing is worked out from it outside the seal. `actor` always comes from the session.
type Admin=Pick<SupabaseClient,'rpc'|'from'>;
export type Wrong={code?:string;hint?:string;message:string};
export type Call='dir_place_owner_create'|'dir_owner_place_update'|'dir_place_mutate'|'dir_claim_open_reviewed'|'dir_reservation_request'|'dir_reservation_decide'|'support_open_once'|'support_reply_once'|'enqueue_email_delivery'|/** Not a function: an unsubscription, a row of `email_bajas` (docs/infra/correo-do.md, section 8). */'email_baja'|'dir_place_contact_record'|'dir_review_submit'|'dir_listing_mutate'|'dir_listing_media_mutate'|'dir_admin_claim_decide'|'dir_admin_review_moderate'|'dir_admin_report_resolve';
type Said={call:Call;input:Record<string,unknown>;/** What whoever saved it was told. */answer:unknown;/** The business, to tell them later if it is refused. */name:string|null;/** What is needed to finish or to tell it later, and Supabase does not get. */more?:Record<string,unknown>;/** What Supabase answered, once it has it and what follows is still to be done. */result?:unknown};
export type Waiting=Said&{actor:string;act:string;item:string;/** Put aside for the team (0004): whoever saved it was told and still sees it, and it holds nobody. */parked?:true};
type Row={actor:string;act:string;part:Part;item:string;key_name:string;sealed:string;at:number;next_at:number;tries:number;lease:number;refused:number;/** 0005: they already know that it was refused, and it only stays for its private link. */told?:number;/** 0005: Supabase has it, and what follows from it is still to be done (after.ts). */arrived?:number;/** 0004: how many times in its turn the database answered and did not take it. */answered:number;/** 0004: since when, without a silence in between; of one that arrived or was refused, since when it is to be told. */since:number;/** 0004: put aside for the team. */parked:number;/** 0004: whoever saved it was told that it is detained. */warned:number;link?:string|null};
/** Who saves without an account: the hash of their device, which Supabase also has. */
const VISITOR='visitor:';
export const visitorActor=(hash:string)=>VISITOR+hash;
export const isVisitor=(actor:string)=>actor.startsWith(VISITOR);
/** `answered`: the database did answer, and did not take it now; without it, nobody knows whether it is there. */
type Sent={how:'done';data:unknown}|{how:'no';error:Wrong}|{how:'later';answered?:true}|{how:'missing'};
/** What waits of the same item before this one, and of the same person in the same part. */
export type Before={ahead:Waiting[];own:Waiting[]};
/** `usual`: what the route does without this, whole. `ok`: whether it was saved; null, it did not say. */
export type Write<T>={part:Part;actor:string;act:string;item:string;call:Call;input:Record<string,unknown>;
 /** Only what the recent copies say that is clearly allowed: the answer to give, and the name. Null: Supabase decides, as always. */
 judge:(before:Before)=>Promise<Pick<Said,'answer'|'name'|'more'>|null>;/** `judge` counts what waits of the same item: this one does not need it to be sent first. */beside?:true;/** At most these waiting of its part without a private link: over that, `usual`, as without this. */most?:number;/** The hash of the private link that whoever saved it receives (0005): it opens this one for whoever has it. */link?:string;/** What the same person writes one after another: when what waits of the same item cannot be sent, this one waits behind it, in order, instead of being tried again. */behind?:true;usual:()=>PromiseLike<T>;ok:(answer:T)=>boolean|null};
/** `waits`: Supabase does not have it yet, and what follows from it is done when it arrives (after.ts). */
export type Outcome<T>={usual:T}|{data:unknown;waits?:true}|{error:Wrong};
/** With one of these Supabase said no; without a code of the database, it did not answer. */
export const saidNo=(code:string|undefined)=>/^(P0002|22023|23505|23514|40001|42501|54000)$/.test(code??'');
/** The answer to what no database could keep, or to what it refuses for what it says: the one of an invalid form. */
export const INVALID_TEXT='invalid_text';
const invalid=():Wrong=>({code:'22023',hint:INVALID_TEXT,message:'Invalid text'});

const DB_MS=1_500,/** How long somebody waits for Supabase. */SEND_MS=6_000,/** After this, a request that was left behind does nothing in Supabase. */UNTIL_MS=20_000,LEASE_MS=60_000,MINUTE=60_000,LATEST_MS=15*MINUTE,/** How long somebody waits for another one that is on its way: what that one may take. */TURN_MS=DB_MS+SEND_MS,POLL_MS=150,/** Times that it is judged again because another entered. */ROUNDS=6;
const /** With the database answering, this many times in its turn (more than two hours), or this long, and it is put aside. */ANSWERED_MOST=12,ANSWERED_MS=6*3_600_000,/** Of one person at a time. */MOST=10,/** Six hours of trying to tell are enough. */TELL_MS=6*3_600_000;
const PENDING:Wrong={message:'write pending'},REUSED:Wrong={code:'22023',message:'Action id reused'},/** Of another person, in this same queue. Nothing is said of it. */TAKEN:Wrong={code:'22023',message:'Number in use'};
const rest=(ms:number)=>new Promise<void>(ok=>setTimeout(ok,Math.max(0,ms)));
/** It is still to be sent: not refused, not there already, not put aside. */
const live=(r:Row)=>!r.refused&&!r.arrived&&!r.parked;
const inTime=<T>(p:Promise<T>)=>withPromiseTimeout(p,DB_MS,'sealed-writes-timeout');
const noted=(what:string,e?:unknown)=>console.error('[sealed]',what,e instanceof Error?e.name:'');// never a detail: it could carry a contact
/** Those that the route of the team changes. */
const TEAM:Area[]=['resenas','negocio','preguntas','reclamos','colas'];
/** The copies that each one changes. */
const AREAS:Record<Call,()=>Area[]>={dir_place_owner_create:()=>['resenas','negocio','reclamos'],dir_place_mutate:()=>['resenas','negocio'],dir_claim_open_reviewed:()=>['resenas','negocio','reclamos'],
 dir_reservation_request:()=>['contactos'],dir_reservation_decide:()=>['contactos'],support_open_once:()=>['estados'],support_reply_once:()=>['estados'],enqueue_email_delivery:()=>[],email_baja:()=>[],dir_place_contact_record:()=>[],dir_review_submit:()=>['resenas'],dir_listing_mutate:()=>['guardados','anuncios','inventario'],dir_listing_media_mutate:()=>['guardados','anuncios','inventario'],
 dir_admin_claim_decide:()=>TEAM,dir_admin_review_moderate:()=>TEAM,dir_admin_report_resolve:()=>TEAM,
 dir_owner_place_update:()=>areaWasFirst('horarios')?['negocio','horarios']:['negocio']};
/** The function that receives each one, when it is not that of 955. */
const DOOR:Partial<Record<Call,string>>={dir_reservation_request:'dir_first_apply_reservation',dir_reservation_decide:'dir_first_apply_reservation',support_open_once:'support_first_apply',support_reply_once:'support_first_apply',enqueue_email_delivery:'mail_first_apply',dir_place_contact_record:'dir_first_apply_guest',dir_review_submit:'dir_first_apply_guest',dir_admin_claim_decide:'dir_first_apply_team',dir_admin_review_moderate:'dir_first_apply_team',dir_admin_report_resolve:'dir_first_apply_team',dir_listing_mutate:'dir_first_apply_listing',dir_listing_media_mutate:'dir_first_apply_listing'};

type Base={db:D1Database;keys:Keys};
async function base():Promise<Base|null>{
 const {CONTACTO_D1:db,CONTACT_KEYS}=await contactEnv(),keys=keysOf(CONTACT_KEYS);
 return db&&keys?{db,keys}:null;
}
const opened=async(keys:Keys,r:Row):Promise<Waiting>=>({...JSON.parse(await openText(keys,`write:${r.part}`,`${r.act}:${r.item}`,r.actor,r.key_name,r.sealed)) as Said,actor:r.actor,act:r.act,item:r.item,...(r.parked?{parked:true as const}:{})});
/** The hour at which the cédula was looked up is of each try: it does not make it another request. What is written to support has its own digest: a retry uploads its files again. */
const same=(a:Pick<Said,'call'|'input'>,b:Pick<Said,'call'|'input'>)=>{const text=(x:Pick<Said,'call'|'input'>)=>JSON.stringify(x.call.startsWith('support_')?[x.call,x.input.content,x.input.ticketId]:[x.call,x.input],(k,v:unknown)=>k==='checkedAt'?undefined:v);return text(a)===text(b);};

async function ask(admin:Admin,w:Pick<Waiting,'actor'|'call'|'input'>):Promise<Sent>{
 try{
  // Twice is once and the first date stays: it needs no receipt, and it never gets too old.
  if(w.call==='email_baja'){
   const r=await withPromiseTimeout(Promise.resolve(admin.from('email_bajas').upsert(w.input,{onConflict:'correo',ignoreDuplicates:true})),SEND_MS),code=r.error?.code??'';
   return!r.error?{how:'done',data:null}:databaseAnswered(code,r.status)?{how:'later',answered:true}:{how:'later'};
  }
  const r=await withPromiseTimeout(admin.rpc(DOOR[w.call]??'dir_first_apply',{p_call:w.call,p_actor:isVisitor(w.actor)?null:w.actor,p_input:w.input,p_until:new Date(Date.now()+UNTIL_MS).toISOString()}),SEND_MS);
  if(r.error){
   const code=r.error.code??'';
   if(code==='PGRST202'||code==='42883')return{how:'missing'};
   if(refusedForGood(code))return{how:'no',error:code===DATABASE_CONFLICT_CODE?{...r.error,code:CONFLICT_CODE}:saidNo(code)?{code,hint:r.error.hint||undefined,message:r.error.message}:invalid()};
   return databaseAnswered(code,(r as {status?:number}).status)?{how:'later',answered:true}:{how:'later'};
  }
  const a=r.data as {ok?:unknown;result?:unknown;code?:string;hint?:string|null;message?:string}|null;
  // Copied now. Before the call the copies are not held back, as writeArea does: without an answer, the next person could not be judged by them; what waits is shown to whoever saved it.
  if(a?.ok===true){const areas=AREAS[w.call]();if(areas.length)await refreshAreas(...areas);return{how:'done',data:a.result};}
  return a?.ok===false?{how:'no',error:{code:a.code===DATABASE_CONFLICT_CODE?CONFLICT_CODE:a.code,hint:a.hint??undefined,message:a.message??'refused'}}:{how:'later',answered:true};
 }catch{return{how:'later'};}
}
const drop=(db:D1Database,r:Pick<Row,'actor'|'act'>)=>inTime(db.prepare('delete from sealed_writes where actor=?1 and act=?2').bind(r.actor,r.act).run()).catch(e=>noted('drop',e));// if it stays, it is sent again and has its receipt
/** Something else of the same item waits before it. One that was put aside is before nobody, except a case that is not open yet: what is written in it goes after it. */
const EARLIER='exists(select 1 from sealed_writes p where p.part=sealed_writes.part and p.item=sealed_writes.item and p.refused=0 and p.arrived=0 and(p.parked=0 or p.act=p.item) and(p.at<sealed_writes.at or(p.at=sealed_writes.at and p.act<sealed_writes.act)))';
/** Sends one that waits. `aside`: also if it was put aside. `here`: whoever saved it is waiting for this answer, and hears a refusal now; if not, it is left noted and they are told. `hold`: whoever sends it goes on with what follows.
 * `busy`: somebody else is sending it, or it is no longer to be sent, or, of what goes in order, another is before. */
async function deliver({db,keys}:Base,admin:Admin,r:Row,here:boolean,hold=false,aside=false):Promise<Sent|{how:'busy'}>{
 const now=Date.now(),mine=(await inTime(db.prepare(`update sealed_writes set lease=?3,tries=tries+1 where actor=?1 and act=?2 and refused=0 and arrived=0 and(parked=0 or ?5=1) and lease<=?4${r.part==='support'?` and not ${EARLIER}`:''} returning tries,next_at,answered,since`).bind(r.actor,r.act,now+LEASE_MS,now,aside?1:0).all<Tried>())).results[0];
 if(!mine)return{how:'busy'};
 // One that does not open will not open later either: it counts as an answer.
 let sent:Sent={how:'later',answered:true},w:Waiting|undefined;try{w=await opened(keys,r);sent=await ask(admin,w);}catch(e){noted('open',e);}
 return finish({db,keys},r,sent,{...mine,due:mine.next_at<=now},here,!here&&w&&DOOR[w.call]?{w,hold}:null);
}
type Tried=Pick<Row,'tries'|'next_at'|'answered'|'since'>;
/** `due`: it was its turn. Those who send it before, because they need it, do not use up its tries. `follows`: whoever sends it only needed it to arrive: the notices of its route are given by the job of every minute. */
async function finish({db,keys}:Base,r:Pick<Row,'actor'|'act'|'item'|'part'>,sent:Sent,t:Tried&{due:boolean},here:boolean,follows:{w:Waiting;hold:boolean}|null=null):Promise<Sent>{
 const now=Date.now();
 if(sent.how==='done'&&follows){
  // With what Supabase answered: it is not asked again, and what is there is never taken for refused.
  const {call,input,answer,name,more}=follows.w;
  await sealText(keys,`write:${r.part}`,`${r.act}:${r.item}`,r.actor,JSON.stringify({call,input,answer,name,more,result:sent.data??null})).then(({key,sealed})=>inTime(db.prepare('update sealed_writes set arrived=1,lease=?3,next_at=?4,since=?4,key_name=?5,sealed=?6 where actor=?1 and act=?2')
   .bind(r.actor,r.act,follows.hold?now+LEASE_MS:0,now,key,sealed).run())).catch(e=>noted('arrived',e));// if it is not noted, it is sent again and has its receipt
 }else if(sent.how==='done'||(sent.how==='no'&&here))await drop(db,r);
 else if(sent.how==='no')await inTime(db.prepare('update sealed_writes set lease=0,next_at=?3,since=?3,refused=1 where actor=?1 and act=?2').bind(r.actor,r.act,now).run()).catch(e=>noted('refused',e));
 else{
  // Only what the database answered counts: while it is away, nothing is put aside, however long it takes.
  const spoken=sent.how==='missing'||sent.how==='later'&&sent.answered===true,answered=t.answered+(spoken&&t.due?1:0),since=spoken?t.since||now:0;
  const aside=spoken&&t.due&&(answered>=ANSWERED_MOST||(answered>2&&now-since>=ANSWERED_MS));if(aside)noted('put aside');
  // One that is put aside is due at once, to tell whoever saved it. One that already was goes on so.
  await inTime(db.prepare('update sealed_writes set lease=0,next_at=case when parked=1 then next_at else ?3 end,answered=?4,since=?5,parked=max(parked,?6) where actor=?1 and act=?2').bind(r.actor,r.act,aside?now:now+Math.min(MINUTE*2**Math.max(0,t.tries-1),LATEST_MS),answered,since,aside?1:0).run()).catch(e=>noted('later',e));
 }
 return sent;
}
const one=async(db:D1Database,actor:string,act:string)=>(await inTime(db.prepare('select * from sealed_writes where actor=?1 and act=?2').bind(actor,act).all<Row>())).results[0];
/** Sends one that is before, or waits while somebody else sends it. `gone`: nothing of it is before any more. `silent`: the database does not answer. `stuck`: it answers, and this one is not taken now: nobody
 * waits for it, since what it asks for never undoes something newer. */
async function settle(b:Base,r:Row,until:number):Promise<'gone'|'silent'|'stuck'>{
 const how=(s:Sent)=>s.how==='done'||s.how==='no'?'gone' as const:s.how==='later'&&!s.answered?'silent' as const:'stuck' as const;
 for(;;){
  const sent=await deliver(b,createAdminClient(),r,false);if(sent.how!=='busy')return how(sent);
  const left=await one(b.db,r.actor,r.act);if(!left||!live(left))return'gone';
  // It is behind another one, which was tried before and has said how the database is; or whoever was sending it has just finished.
  if(left.lease<=Date.now()){if(r.part==='support')return'stuck';if(left.next_at>Date.now())return left.since?'stuck':'silent';}
  if(Date.now()>=until)return'stuck';
  await rest(POLL_MS);
 }
}

/** One that this person already sent, the same or another tap of it. Null: it is no longer here, or it was put aside and its door goes on not taking it, and Supabase says: it has its receipt. */
async function again(b:Base,r:Row,w:Pick<Said,'call'|'input'>):Promise<{data:unknown;waits?:true}|{error:Wrong}|null>{
 const said=await opened(b.keys,r),until=Date.now()+TURN_MS;if(!same(said,w))return{error:REUSED};
 if(r.arrived)return null;
 if(r.refused){await drop(b.db,r);return null;}
 for(;;){
  const sent=await deliver(b,createAdminClient(),r,true,false,!!r.parked);
  if(sent.how==='done')return{data:sent.data};
  if(sent.how==='no')return{error:sent.error};
  // A case has the key of its send as its number only by its own door (961).
  if(sent.how!=='busy')return r.parked&&said.call!=='support_open_once'&&(sent.how==='missing'||sent.answered)?null:{data:said.answer,waits:true};
  await rest(POLL_MS);
  const left=await one(b.db,r.actor,r.act);if(!left||left.arrived)return null;
  // Nobody is sending it: it waits behind another, or was left for later. After a while, it is saved all the same.
  if((!left.refused&&left.lease<=Date.now())||Date.now()>=until)return{data:said.answer,waits:true};
 }
}

/** What waits, as `judge` receives it. Null: one does not open, and nobody can count it. */
const openAll=(b:Base,rows:Row[])=>Promise.all(rows.map(r=>opened(b.keys,r))).catch(()=>null);
const nameOf=(r:Pick<Row,'actor'|'act'>)=>`${r.actor} ${r.act}`;
/** Saves it first in D1 when it is on and clearly allowed; if not, `usual`, after what waited of the same item, unless that cannot be sent for a reason of its own. Whatever fails here ends in `usual`, whose receipt is the same. */
export async function firstHere<T>(w:Write<T>):Promise<Outcome<T>>{
 let left:{r:Row;/** Also when it is refused: they are hearing it now. */either:boolean}[]=[];
 const usual=async():Promise<Outcome<T>>=>{const answer=await w.usual(),saved=left.length?w.ok(answer):null;for(const {r,either} of left)if(saved||(saved===false&&either))await drop(db,r);return{usual:answer};},actor=w.actor.toLowerCase(),act=w.act.toLowerCase(),item=w.item.toLowerCase(),b=await base();if(!b)return{usual:await w.usual()};
 const {db,keys}=b,on=process.env[PARTS[w.part]]==='1',until=Date.now()+TURN_MS;let seen:Set<string>|null=null;
 for(let round=0;;round++){
  let mode='0',rows:Row[],after=false,free=false,ruled:Pick<Said,'answer'|'name'|'more'>|null=null;
  const rule=async(ahead:Row[])=>{
   if(!w.beside)return w.judge({ahead:[],own:[]}).catch(()=>null);
   const [a,own]=await Promise.all([openAll(b,ahead),openAll(b,rows.filter(r=>live(r)&&r.actor===actor&&r.part===w.part))]);
   return a&&own?w.judge({ahead:a,own}).catch(()=>null):null;
  };
  try{
   const [state,waits]=await inTime(db.batch<Row&{v:string}>([db.prepare('select v from contact_state where k=?1').bind(`first:${w.part}`),
    db.prepare(`select * from sealed_writes where(part=?1 and item=?2) or actor=?3${w.link?' or link=?4':''} order by at`).bind(w.part,item,actor,...w.link?[w.link]:[])]));
   mode=on?state?.results[0]?.v??'0':'0';rows=waits?.results??[];
   const before=rows.find(r=>r.actor===actor&&r.act===act);
   // What was put aside, or refused, of what is saved now by the usual way is no longer needed.
   left=before?.parked?[{r:before,either:true}]:w.link?rows.filter(r=>r.link===w.link&&r.actor===actor&&(r.parked||r.refused)).map(r=>({r,either:false})):[];
   if(before){const a=await again(b,before,w);return a??usual();}
   /** The same number, of somebody else. */
   const foreign=(r:Row)=>r.actor!==actor&&(!!w.link&&r.link===w.link||r.part===w.part&&r.item===item&&r.act===act);
   if(rows.some(r=>!live(r)&&foreign(r)))return{error:TAKEN};
   // What is written in a case goes after what the same person wrote, and after the case itself although it was put aside.
   const ahead=rows.filter(r=>w.behind?r.part===w.part&&r.item===item&&r.actor===actor&&(live(r)||(!!r.parked&&!r.refused&&!r.arrived&&r.act===r.item)):live(r)&&(r.part===w.part&&r.item===item||!!w.link&&r.link===w.link));
   // It was not taken, and nobody entered: it is for another reason. It never goes ahead of what is before it.
   if(seen&&(round>=ROUNDS||rows.every(r=>seen!.has(nameOf(r)))))return w.behind&&ahead.length?{error:PENDING}:usual();
   if(mode==='1'&&refusedText(w.input))return{error:invalid()};
   // Those of the same item are counted by `judge`; one with the same private link is another try of the same thing, and goes before.
   if(w.beside&&mode==='1'&&ahead.length&&!ahead.some(r=>r.link===w.link))ruled=await rule(ahead);
   if(!ruled)for(const r of ahead){
    // One that has just failed is not tried again while they wait.
    if(w.behind&&mode==='1'&&(after||r.parked||(r.next_at>Date.now()&&r.lease<=Date.now()))){after=true;continue;}
    if(r.parked)return{error:PENDING};
    const how=await settle(b,r,until);if(how==='gone')continue;
    if(w.behind&&mode==='1'){after=true;continue;}
    if(how==='silent')return{error:PENDING};
    if(foreign(r))return{error:TAKEN};
    // Supabase answers, and it decides this one.
    free=true;
   }
  }catch(e){noted('read',e);return usual();}
  if(free||(mode!=='1'&&mode!=='compare'))return usual();
  // Comparing, a text that cannot be kept is not one that would have been accepted here.
  ruled??=refusedText(w.input)?null:await rule([]);
  if(mode==='compare'){
   const answer=await w.usual(),saved=w.ok(answer);
   if(saved!==null)await inTime(db.prepare("insert into contact_state(k,v) values(?1,'1') on conflict(k) do update set v=cast(cast(contact_state.v as integer)+1 as text)").bind(`first:${w.part}_${saved===!!ruled?'same':ruled?'db_no':'d1_no'}`).run()).catch(e=>noted('count',e));
   return{usual:answer};
  }
  if(!ruled)return after?{error:PENDING}:usual();
  const said:Said={call:w.call,input:w.input,...ruled},known:string[]=[...new Set([...seen??[],...rows.map(nameOf)])];
  let kept:Row|undefined;
  try{
   const {key,sealed}=await sealText(keys,`write:${w.part}`,`${act}:${item}`,actor,JSON.stringify(said)),now=Date.now();
   // Its switch is looked at here again: going back counts for what is about to be saved. In this same statement, nobody of the same item, or of the same person, entered since it was judged.
   kept=await entered(db,actor,act,sealed,db.prepare(`insert into sealed_writes(actor,act,part,item,key_name,sealed,at,next_at,tries,lease${w.link?',link':''}) select ?1,?2,?3,?4,?5,?6,?7,?7,1,?8${w.link?',?12':''}
    where exists(select 1 from contact_state where k=?9 and v='1') and not exists(select 1 from contact_gone where owner=?1) and(select count(*) from sealed_writes where actor=?1 and parked=0)<${MOST} and ${IN_TIME('?10')}${w.most?` and(select count(*) from(select 1 from sealed_writes where part=?3 and link is null and parked=0 limit ${w.most}))<${w.most}`:''}
    and not exists(select 1 from sealed_writes x where x.part=?3 and(x.item=?4 or x.actor=?1) and x.refused=0 and x.actor||' '||x.act not in(select value from json_each(?11))) on conflict(actor,act) do nothing returning *`)
    .bind(actor,act,w.part,item,key,sealed,now,after?0:now+LEASE_MS,`first:${w.part}`,now+DB_MS,JSON.stringify(known),...w.link?[w.link]:[]));
  }catch(e){noted('save',e);return after?{error:PENDING}:usual();}
  // The other of two taps arrived first, or somebody else entered: it is looked at again.
  if(!kept){if(after&&round>=ROUNDS)return{error:PENDING};seen=new Set(known);continue;}
  if(after)return{data:ruled.answer,waits:true};
  const sent=await finish(b,kept,await ask(createAdminClient(),{actor,call:w.call,input:w.input}),{...kept,due:true},true);
  if(sent.how==='done')return{data:sent.data};
  if(sent.how==='no')return{error:sent.error};
  // Without 955 nothing of this may be told as saved.
  if(sent.how==='missing'){await drop(db,kept);return usual();}
  return{data:ruled.answer,waits:true};
 }
}
/** One that is saved later than this is not: whoever asked has already been told something else. */
const IN_TIME=(until:string)=>`(julianday('now')-2440587.5)*86400000<${until}`;
/** Saves one, and when the answer does not arrive looks whether it is there, once it can no longer enter. Undefined: it is not. Throws: it cannot be known. */
async function entered(db:D1Database,actor:string,act:string,sealed:string,insert:ReturnType<D1Database['prepare']>):Promise<Row|undefined>{
 const from=Date.now();
 try{return(await inTime(insert.all<Row>())).results[0];}
 catch(e){
  if(/constraint|no such/i.test(String(e)))throw e;
  noted('save',e);await rest(from+DB_MS+100-Date.now());const r=await one(db,actor,act);return r?.sealed===sealed?r:undefined;
 }
}

/** Of what nobody waits for on a screen (an e-mail): at most these, and none bigger than what a row holds. */
const KEPT=500,LARGEST=1_000_000;
/** Keeps what Supabase did not take, to be sent later by the job of every minute (docs/infra/correo-do.md, section 8). Only while its switch is in `1`. False: it was not kept. */
export async function keepSealed(w:Said&{part:Part;actor:string;act:string;item:string}):Promise<boolean>{
 if(process.env[PARTS[w.part]]!=='1')return false;
 try{
  const b=await base();if(!b||refusedText(w.input))return false;
  const {call,input,answer,name,more}=w,{key,sealed}=await sealText(b.keys,`write:${w.part}`,`${w.act}:${w.item}`,w.actor,JSON.stringify({call,input,answer,name,more}));if(sealed.length>LARGEST)return false;
  const now=Date.now();
  await entered(b.db,w.actor,w.act,sealed,b.db.prepare(`insert into sealed_writes(actor,act,part,item,key_name,sealed,at,next_at) select ?1,?2,?3,?4,?5,?6,?7,?7
   where exists(select 1 from contact_state where k=?8 and v='1') and(substr(?4,1,5)='baja:' or(select count(*) from sealed_writes where part=?3 and parked=0)<${KEPT}) and ${IN_TIME('?9')} on conflict(actor,act) do nothing returning *`).bind(w.actor,w.act,w.part,w.item,key,sealed,now,`first:${w.part}`,now+DB_MS));
  return !!await one(b.db,w.actor,w.act);
 }catch(e){noted('keep',e);return false;}
}
/** Before an account is deleted: the e-mails for its address that Supabase does not have yet. One that does not open cannot be sent either. */
export async function forgetKeptMail(address:string):Promise<void>{
 const b=await base();if(!b)return;
 // A few at a time: each one may be as big as a row.
 for(let from='';;){
  const {results}=await b.db.prepare("select * from sealed_writes where part='mail' and actor=?1 and act>?2 order by act limit 20").bind(visitorActor('mail'),from).all<Row>().catch(e=>{if(/no such table/i.test(String(e)))return{results:[] as Row[]};throw e;});
  for(const r of results)if(await opened(b.keys,r).then(w=>w.input.recipient===address.trim().toLowerCase(),()=>false))await b.db.prepare('delete from sealed_writes where actor=?1 and act=?2').bind(r.actor,r.act).run();
  if(results.length<20)return;from=results.at(-1)!.act;
 }
}

/** What waits of a business, or of a case, in its part, before something else is done with it: false, Supabase does not answer. One that it does not take now holds nobody. */
export async function settleItem(item:string,part:Part='places'):Promise<boolean>{
 const b=await base();if(!b)return true;
 try{
  const {results}=await inTime(b.db.prepare('select * from sealed_writes where part=?1 and item=?2 and refused=0 order by at').bind(part,item.toLowerCase()).all<Row>()),until=Date.now()+TURN_MS;
  for(const r of results)if(live(r)&&await settle(b,r,until)==='silent')return false;
  return true;
 }catch(e){noted('settle',e);return true;/* what waits asks for the revision it knew: nothing old undoes something new */}
}
/** What this person saved and Supabase does not have yet, to show it to them alone. What is due is sent before, until one is not answered. `item`: only of that business. Also what was put aside (`parked`). */
export async function waitingOf(actor:string,part:Part,item?:string):Promise<Waiting[]>{
 const b=await base();if(!b)return[];
 try{
  const {results}=await inTime(b.db.prepare('select * from sealed_writes where actor=?1 and part=?2 and refused=0 and(?3 is null or item=?3) order by at').bind(actor.toLowerCase(),part,item?.toLowerCase()??null).all<Row>()),out:Waiting[]=[];let silent=false;
  // One that does not open does not hide the others.
  for(const r of results){
   if(r.arrived)continue;
   if(live(r)&&!silent&&r.next_at<=Date.now()){const sent=await deliver(b,createAdminClient(),r,false);if(sent.how==='done'||sent.how==='no')continue;silent=sent.how==='later'&&!sent.answered;}
   await opened(b.keys,r).then(w=>out.push(w),e=>noted('open',e));
  }
  return out;
 }catch(e){noted('waiting',e);return[];}
}
/** The one of a private link, for whoever has it: what waits, or was refused. What is due is sent before. Null: Supabase knows. */
export async function waitingAt(link:string):Promise<Waiting&{at:number;refused:boolean}|null>{
 const b=await base();if(!b)return null;
 try{
  const r=(await inTime(b.db.prepare('select * from sealed_writes where link=?1').bind(link).all<Row>())).results[0];if(!r||r.arrived)return null;
  if(live(r)&&r.next_at<=Date.now()){const how=(await deliver(b,createAdminClient(),r,false)).how;if(how==='done')return null;if(how==='no')r.refused=1;}
  return{...await opened(b.keys,r),at:r.at,refused:r.refused===1};
 }catch(e){noted('link',e);return null;}
}
/** How many were put aside, for the team (/admin/salud). Null: this base is not here. Throws. */
export async function putAside():Promise<number|null>{
 const db=(await contactEnv()).CONTACTO_D1;return db?(await inTime(db.prepare('select count(*) n from sealed_writes where parked=1').bind().all<{n:number}>())).results[0]?.n??0:null;
}

/** How to tell somebody that what they saved was refused later. */
function told(w:Waiting){
 if(w.call.startsWith('dir_admin_'))return{que:'decision' as const,link:'/admin/directorio'};
 if(w.call==='support_open_once'||w.call==='support_reply_once')return{que:'caso' as const,link:'/soporte'};
 if(w.call==='dir_reservation_request')return{que:'reserva' as const,link:`/negocios/${encodeURIComponent(String(w.input.slug))}`};
 if(w.call==='dir_reservation_decide')return{que:'reserva_negocio' as const,link:`/dashboard/negocio/reservas?lugar=${encodeURIComponent(String(w.more?.slug))}`};
 if(w.call==='dir_listing_mutate'||w.call==='dir_listing_media_mutate')return{que:'anuncio' as const,link:`/dashboard/pro/inventario/${w.more?.vertical==='inmuebles'?'inmuebles':'vehiculos'}`};
 if(w.call==='dir_claim_open_reviewed')return{que:'reclamo' as const,link:`/negocios/${encodeURIComponent(String(w.input.slug))}`};
 return w.call==='dir_owner_place_update'?{que:'contacto_negocio' as const,link:'/dashboard/negocio/perfil'}:{que:'negocio' as const,link:'/dashboard/negocio'};
}
/** The same, of one that does not open. */
const OF_PART:Partial<Record<Part,{que:ReturnType<typeof told>['que'];link:string}>>={places:{que:'negocio',link:'/dashboard/negocio'},claims:{que:'reclamo',link:'/dashboard/negocio'},reservations:{que:'reserva',link:'/mis-reservas'},support:{que:'caso',link:'/soporte'},listings:{que:'anuncio',link:'/dashboard/pro'},team:{que:'decision',link:'/admin/directorio'}};
/** One that arrived, to finish what follows from it: what Supabase answered went with it. Another round may have it. */
async function there({db,keys}:Base,r:Row):Promise<Sent|{how:'busy'}>{
 const now=Date.now(),mine=await inTime(db.prepare('update sealed_writes set lease=?3 where actor=?1 and act=?2 and lease<=?4 returning act').bind(r.actor,r.act,now+LEASE_MS,now).all());
 return mine.results.length?{how:'done',data:(await opened(keys,r)).result}:{how:'busy'};
}
/** What only its part knows how to do later. `arrived`: the notices that its route gives when Supabase answers at once; false, not now. `tell`: to somebody without an account, that it was refused, or that it is detained (`held`).
 * `stays`: until when its private link goes on saying that it was refused. */
export type After={arrived:(admin:Admin,w:Waiting,data:unknown)=>Promise<boolean>;tell?:(w:Waiting,held?:true)=>void|Promise<void>;stays?:(w:Waiting)=>number;/** What a refused one left behind. It may be asked again. */refused?:(admin:Admin,w:Waiting)=>Promise<void>};
/** In each lap, at most these of each one, in this order: what somebody is waiting for goes out although thousands of others wait. Of the e-mails, what is before the number says what they are for. */
/** The unsubscriptions go first: what else waits looks at them. */
const TURNS:[Part,string?][]=[['mail','baja:'],['mail','security:'],['reservations'],['mail','support:'],['support'],['team'],['places'],['claims'],['mail'],['listings'],['guests']],TURN=5;
const /** How long a round goes on, lap after lap. */ROUND_MS=25_000,/** One after another without an answer: it is away, and the rest is for the next minute. */SILENCES=3,/** It is not looked at again until somebody changes it. */NEVER=8_640_000_000_000_000;
async function dueNow(db:D1Database):Promise<Row[]>{
 const now=Date.now(),got=await db.batch<Row>(TURNS.map(([part,mark])=>db.prepare(`select * from sealed_writes where part=?1 and next_at<=?2 and lease<=?2${mark?' and substr(item,1,length(?3))=?3':''} order by next_at limit ${TURN}`).bind(part,now,...mark?[mark]:[])));
 return[...new Map(got.flatMap(g=>g.results).map(r=>[nameOf(r),r])).values()];
}
/** When a table that is asked for starts (Costa Rica): it is in its item. Null: it is something else. */
const startOf=(r:Pick<Row,'part'|'item'>)=>{const m=r.part==='reservations'&&/:(\d{4}-\d\d-\d\d):(\d\d:\d\d)$/.exec(r.item);return m?Date.parse(`${m[1]}T${m[2]}:00-06:00`):null;};
/** Tells the team that something was put aside. Never throws. */
export type Team=()=>Promise<void>;
/** One of which only the notices are missing, and does not open: its key is not here. Nobody is told that it was not saved, and it is not erased. */
async function unread(db:D1Database,r:Row,team:Team):Promise<void>{
 const answered=r.answered+1,aside=answered>=ANSWERED_MOST;if(aside)noted('put aside');
 await db.prepare('update sealed_writes set lease=0,answered=?3,next_at=?4,parked=?5,warned=?5 where actor=?1 and act=?2').bind(r.actor,r.act,answered,aside?NEVER:Date.now()+Math.min(MINUTE*2**answered,LATEST_MS),aside?1:0).run();if(aside)await team();
}
/** Tells somebody that what they saved was refused, or, `held`, that it is detained and the team looks at it. False: not now. */
async function tellThem(admin:Admin,r:Row,w:Waiting|null,after:After|null,held?:true):Promise<boolean>{
 // Without an account there is no bell: it is told by e-mail, if they left one, and in their private link.
 if(isVisitor(r.actor)){if(w)await after?.tell?.(w,held);return true;}
 const {avisarNoSeGuardo}=await import('@/lib/notifications/no-se-guardo');
 return avisarNoSeGuardo(admin,{...(w?told(w):OF_PART[r.part]!),llave:`sellado:${r.act}`,userId:r.actor,nombre:w?.name??null,...held?{detenido:true}:{}}).catch(()=>false);
}
/** Every minute (minute.ts, after.ts), whatever the variables say: sends what waits, tells once what was refused, and once what was put aside. How many were finished. */
export async function drainSealed(admin:Admin,afterOf:(part:Part)=>Promise<After|null>=async()=>null,team:Team=async()=>{}):Promise<number>{
 const b=await base();if(!b)return 0;
 const until=Date.now()+ROUND_MS,seen=new Set<string>();let done=0,silent=0;
 for(;;){
  // One that was put aside in this round is told in it.
  const lap=(await dueNow(b.db)).filter(r=>{const k=`${nameOf(r)} ${r.parked}`;return!seen.has(k)&&seen.add(k);});if(!lap.length)return done;
  for(const r of lap){
   if(Date.now()>until||silent>=SILENCES)return done;
   try{const how=await turn(b,admin,afterOf,team,r);if(how==='done')done++;if(how==='silent')silent++;else if(how!=='untried')silent=0;}catch(e){noted('drain',e);}
  }
 }
}
/** `silent`: the database did not answer. `untried`: it was not asked. */
async function turn(b:Base,admin:Admin,afterOf:(part:Part)=>Promise<After|null>,team:Team,r:Row):Promise<'done'|'silent'|'later'|'untried'>{
 const write=(set:string,...v:unknown[])=>b.db.prepare(`update sealed_writes set ${set} where actor=?1 and act=?2`).bind(r.actor,r.act,...v as string[]).run();
 const starts=startOf(r),late=!r.refused&&!r.arrived&&starts!==null&&starts<=Date.now();
 if(r.parked&&!late){
  if(!r.warned&&!r.refused&&!r.arrived)await team();
  const said=!!r.warned||!!r.refused||!!r.arrived||await tellThem(admin,r,await opened(b.keys,r).catch(()=>null),await afterOf(r.part),true);
  await write('warned=?3,next_at=?4',said?1:0,said?r.refused||r.arrived?NEVER:starts??NEVER:Date.now()+MINUTE);return'untried';
 }
 let refused=r.refused===1,since=r.since||r.at;
 if(!refused){
  if(r.arrived&&!await opened(b.keys,r).catch(()=>null)){await unread(b.db,r,team);return'untried';}
  const sent=r.arrived?await there(b,r):await deliver(b,admin,r,false,true,late);if(!r.arrived)since=Date.now();
  // It goes behind another: it does not take the place of what can be sent.
  if(sent.how==='busy'){await b.db.prepare('update sealed_writes set next_at=?3 where actor=?1 and act=?2 and lease<=?4').bind(r.actor,r.act,Date.now()+MINUTE,Date.now()).run();return'untried';}
  if(sent.how==='done'&&DOOR[(await opened(b.keys,r)).call]){
   const told=await(await afterOf(r.part))?.arrived(admin,await opened(b.keys,r),sent.data).catch(e=>{noted('after',e);return false;});
   if(told||Date.now()-since>TELL_MS){await drop(b.db,r);return'done';}
   await write('lease=0,next_at=?3',Date.now()+MINUTE);return'later';
  }
  if(sent.how==='done'){if(r.part==='places')await import('@/lib/directory/d1').then(m=>m.renewDirectoryPlace(r.item)).catch(()=>{});return'done';}
  refused=sent.how==='no';
  if(!refused){
   if(sent.how==='later'&&!sent.answered)return'silent';
   if(!late)return'later';
   // The table was for an hour that has passed, and the database answers without taking it: it was not done.
   refused=true;await write('refused=1,parked=0,since=?3,next_at=?3',since);
  }
 }
 if(r.told){await drop(b.db,r);return'done';}
 const w=await opened(b.keys,r).catch(()=>null),after=await afterOf(r.part);
 if(!w&&isVisitor(r.actor)){await unread(b.db,r,team);return'untried';}
 if(w)await after?.refused?.(admin,w).catch(e=>noted('refused after',e));
 const said=await tellThem(admin,r,w,after),stays=w&&after?.stays?.(w)||0;
 if(!said&&Date.now()-since<=TELL_MS){await write('next_at=?3',Date.now()+MINUTE);return'later';}
 if(stays>Date.now())await write('told=1,next_at=?3',stays);else await drop(b.db,r);
 return'done';
}
