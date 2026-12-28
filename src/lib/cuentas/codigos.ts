import {LEADS,No,iso,limit,partsOf,spend,spent,type Part,type Deps,type Letter} from './base';

// The codes and links that travel by e-mail. D1 only has their HMAC; each one serves once, for an hour, and dies after a few wrong tries.

/** `email_new` and `email_old`: a change of e-mail is confirmed from both. */
export type Kind='signup'|'magiclink'|'recovery'|'email_new'|'email_old';
export const LIFE_MS=3_600_000;
const TRIES=10,MINUTE=60_000,HOUR=3_600_000,DAY=24*HOUR;
/** Their letters only show a button: they have no code that could be guessed. */
const ONLY_LINK:readonly Kind[]=['recovery','email_new','email_old'];

const sixDigits=()=>{const limitOf=4_294_000_000;let n:number;do{n=crypto.getRandomValues(new Uint32Array(1))[0]!;}while(n>=limitOf);return String(n%1_000_000).padStart(6,'0');};
const codeKey=(d:Deps,person:string,kind:Kind,code:string)=>d.keys.seal(`code:${person}:${kind}:${code}`),linkKey=(d:Deps,link:string)=>d.keys.seal(`link:${link}`);

export async function makeCode(d:Deps,person:string,kind:Kind,email:string,expires=d.now()+LIFE_MS):Promise<{code:string;link:string}>{
 const code=ONLY_LINK.includes(kind)?'':sixDigits(),link=[...crypto.getRandomValues(new Uint8Array(32))].map(b=>b.toString(16).padStart(2,'0')).join('');
 const {results}=await d.db.prepare(`insert into codes(user_id,kind,email,code_k,link_k,expires_at) select ?1,?2,?3,?4,?5,?6 where ${LEADS} on conflict(user_id,kind) do update set email=excluded.email,code_k=excluded.code_k,link_k=excluded.link_k,expires_at=excluded.expires_at,tries=0 returning kind`)
  .bind(person,kind,email,code?await codeKey(d,person,kind,code):'',await linkKey(d,link),expires).all();
 if(!results.length)throw new No(503,'unexpected_failure','Accounts are not here');
 return {code,link};
}
/** Asked with the e-mail and before looking for it: the answer is the same whether it has an account or not.
 * `own`: a browser that already signed in to that account, or whoever is inside. It has a count of its own, which nobody else can use up.
 * Returns from where the letter is spent, if there is one (send). */
export async function mayWrite(d:Deps,email:string,ip:string|null,own:string|null=null,/** Whose browser it is. */account=email):Promise<Part[]>{
 const who=own?`${own}:${email}`:`${ip??'?'}:${email}`;
 try{await limit(d,'letter',who,1,MINUTE);}
 catch(e){if(e instanceof No&&e.wait)throw new No(429,'over_email_send_rate_limit',`For security purposes, you can only request this after ${e.wait} seconds.`,e.wait);throw e;}
 try{
  await limit(d,'letters',who,5,HOUR);await limit(d,'letters-day',who,10,DAY);
  if(!own){await limit(d,'letters-ip',ip,60,HOUR);await limit(d,'letters-mail',email,20,DAY);}
  const parts=await partsOf(d,'letters',ip,email,own?account:null);
  if(await spent(d,'letters',parts)){console.error('[cuentas] no more letters today');throw new No(429,'over_email_send_rate_limit','Email rate limit exceeded');}
  return parts;
 }
 catch(e){if(e instanceof No)throw new No(429,'over_email_send_rate_limit','Email rate limit exceeded',e.wait);throw e;}
}
export async function send(d:Deps,parts:readonly Part[],person:string,kind:Kind,email:string,more:{from?:string;next?:string}={},expires?:number):Promise<void>{
 await spend(d,'letters',parts);
 const {code,link}=await makeCode(d,person,kind,email,expires),letter:Letter=kind==='email_new'||kind==='email_old'?'email_change':kind;
 if(!await d.letter({kind:letter,to:kind==='email_old'?more.from!:email,code,link,...more}))throw new No(500,'unexpected_failure',kind==='signup'?'Error sending confirmation email':'Error sending email');
}

const expired=()=>new No(403,'otp_expired','Token has expired or is invalid');
export type Used={user_id:string;kind:Kind;email:string};
/** The code that somebody wrote. Each try counts before it is looked at. */
export async function takeCode(d:Deps,email:string,code:unknown,kinds:readonly Kind[],ip:string|null):Promise<Used>{
 await limit(d,'code-ip',ip,120,HOUR);
 if(typeof code!=='string'||!/^\d{6}$/.test(code))throw expired();
 const list=JSON.stringify(kinds);
 const {results}=await d.db.prepare(`update codes set tries=tries+1 where kind in(select value from json_each(?2)) and tries<${TRIES} and expires_at>?3 and ${LEADS} and code_k<>'' and user_id=(select id from people where email=?1) returning user_id,kind,email,code_k`).bind(email,list,d.now()).all<Used&{code_k:string}>();
 for(const r of results){
  if(await codeKey(d,r.user_id,r.kind,code)!==r.code_k)continue;
  const {results:[mine]}=await d.db.prepare('delete from codes where user_id=?1 and kind=?2 and code_k=?3 returning user_id,kind,email').bind(r.user_id,r.kind,r.code_k).all<Used>();
  if(mine)return mine;
 }
 throw expired();
}
export async function takeLink(d:Deps,link:unknown,kinds:readonly Kind[]):Promise<Used>{
 if(typeof link!=='string'||!/^[0-9a-f]{64}$/.test(link))throw expired();
 const {results:[mine]}=await d.db.prepare(`delete from codes where link_k=?1 and expires_at>?2 and kind in(select value from json_each(?3)) and ${LEADS} returning user_id,kind,email`).bind(await linkKey(d,link),d.now(),JSON.stringify(kinds)).all<Used>();
 if(!mine)throw expired();
 return mine;
}

/** Whoever has the e-mail showed it. If nobody had confirmed this account, whoever wrote its password may be somebody else: it only stays if it was written in this same browser
 * (`device`). If not it goes, with the name and everything else that was written there, and the page asks for all of it again (`needs_password`, `onboarding_completed`). */
export async function confirm(d:Deps,u:Used,device:string|null):Promise<void>{
 const mine='(made_by is not null and made_by=?3)',at=iso(d.now()),begun="'sub',id,'email',email,'email_verified',json('true'),'phone_verified',json('false')";
 await d.db.batch([d.db.prepare(`update people set password=case when ${mine} then password else null end,app_meta=case when password is null or ${mine} then app_meta else json_set(app_meta,'$.needs_password',json('true')) end,made_by=null,
  confirmed_at=?2,updated_at=?2,fresh=case when ${mine} then 0 else 1 end,user_meta=case when ${mine} then json_set(user_meta,'$.email_verified',json('true')) else json_object(${begun},'onboarding_completed',json('false')) end where id=?1 and email=?4 and confirmed_at is null and ${LEADS}`).bind(u.user_id,at,device?await browserKey(d,device):null,u.email),
  d.db.prepare(`update identities set data=(select json_object(${begun}) from people where id=?1) where user_id=?1 and provider='email' and exists(select 1 from people where id=?1 and fresh=1 and confirmed_at=?2)`).bind(u.user_id,at)]);
}
export const browserKey=(d:Deps,device:string)=>d.keys.seal(`browser:${device}`);
/** This browser entered all the way: with the second factor, if there is one. */
export async function knowBrowser(d:Deps,person:string,device:string|null|undefined):Promise<void>{
 if(!device)return;
 await d.db.prepare("insert into devices(k,user_id,at) select ?1,id,?3 from people where id=?2 on conflict(k,user_id) do update set at=excluded.at where excluded.at-devices.at>86400000").bind(await browserKey(d,device),person,d.now()).run();
}
/** The browser, if it already entered this account; null for anybody else. */
export async function known(d:Deps,email:string,device:string|null|undefined):Promise<string|null>{
 if(!device)return null;
 const k=await browserKey(d,device),{results}=await d.db.prepare('select 1 from devices where k=?1 and user_id=(select id from people where email=?2)').bind(k,email).all();return results.length?k:null;
}
