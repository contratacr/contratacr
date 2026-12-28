import type {D1Database} from '../directory/d1/read';
import type {Keys} from './llaves';

// Signing in, the second factor and the session, over the accounts of D1 (docs/infra/cuentas-d1.md). NOT CONNECTED: only the rehearsal
// and the tests use it. The limits of attempts go before, in the routes, as today. Answers are those of Supabase.
const LEADS="(select v from account_state where k='leads')='1'";
/** Not blocked, with the clock in `n`. */
const FREE=(p:string,n:string)=>`(${p}.banned_until is null or ${p}.banned_until<=${n})`;
const iso=(now:number)=>new Date(now).toISOString().replace('Z','000Z');
export type Refused='invalid_credentials'|'user_banned'|'email_not_confirmed';
/** `matches`: bcrypt of the site, given from outside. */
export type Matches=(plain:string,hash:string)=>Promise<boolean>;
/** bcrypt of nothing anyone knows: an e-mail without an account takes as long as one with it. */
const NOBODY='$2a$10$7EqJtq98hPqEX7fNZaFWoOhi5vQZ7sQ7Y5vA1zq8J8o4bE8b6m3yK';

/** The person, with the hash that was right: `openSession` only opens while it is still that one. */
export async function byPassword(db:D1Database,email:string,plain:string,matches:Matches,now=Date.now()):Promise<{person:string;was:string}|{refused:Refused;/** The password was right, but the e-mail is not confirmed. */was?:string}>{
 const {results:[p]}=await db.prepare(`select id,password,confirmed_at,${FREE('people','?2')} free from people where email=?1 and ${LEADS}`).bind(email.trim().toLowerCase(),iso(now)).all<{id:string;password:string|null;confirmed_at:string|null;free:number}>();
 const right=await matches(plain,p?.password??NOBODY)&&!!p?.password;
 if(p&&!p.free)return {refused:'user_banned'};
 if(!right)return {refused:'invalid_credentials'};
 return p!.confirmed_at?{person:p!.id,was:p!.password!}:{refused:'email_not_confirmed',was:p!.password!};
}

/** The key for the cookie, or null: blocked, deleted, or the password changed while it was being checked. */
export async function openSession(db:D1Database,keys:Keys,person:string,method:string,o:{was?:string;now?:number}={}):Promise<string|null>{
 const key=keys.fresh(),now=o.now??Date.now();
 const [r]=await db.batch<{id:string}>([db.prepare(`insert into sessions(id,user_id,k,aal,amr,created_at) select ?1,p.id,?2,'aal1',json_array(json_object('method',?3,'timestamp',?4)),?5 from people p where p.id=?6 and ${LEADS} and ${FREE('p','?5')} and (?7 is null or p.password=?7) returning id`)
   .bind(crypto.randomUUID(),await keys.seal(key),method,Math.floor(now/1000),iso(now),person,o.was??null),
  db.prepare('update people set last_sign_in_at=?2 where id=?1 and exists(select 1 from sessions where user_id=?1 and created_at=?2)').bind(person,iso(now))]);
 return r!.results.length?key:null;
}

export type Person={id:string;email:string|null;session:string;aal:'aal1'|'aal2';amr:{method:string;timestamp:number}[];/** Has a second factor and this session has not passed it. */pending:boolean;app_meta:Record<string,unknown>;user_meta:Record<string,unknown>};
/** Who is behind a key, asked every time: whoever is blocked, deleted or signed out elsewhere is nobody from that moment. */
export async function personOf(db:D1Database,keys:Keys,key:string,now=Date.now()):Promise<Person|null>{
 const {results:[r]}=await db.prepare(`select p.id,p.email,p.app_meta,p.user_meta,s.id session,s.aal,s.amr,exists(select 1 from factors f where f.user_id=p.id and f.status='verified') enrolled from sessions s join people p on p.id=s.user_id where s.k=?1 and s.ended_at is null and (s.not_after is null or s.not_after>?2) and ${FREE('p','?2')} and ${LEADS}`)
  .bind(await keys.seal(key),iso(now)).all<Record<string,string|number|null>>();
 if(!r)return null;
 // As today: aal2 is only believed while the account still has a second factor.
 const aal=r.aal==='aal2'&&r.enrolled?'aal2':'aal1';
 return {id:r.id as string,email:r.email as string|null,session:r.session as string,aal,amr:JSON.parse(r.amr as string),pending:!!r.enrolled&&aal!=='aal2',app_meta:JSON.parse(r.app_meta as string),user_meta:JSON.parse(r.user_meta as string)};
}

/** A browser that comes with the session of Supabase goes on with it, without signing in again and with its level. Null: ask Supabase, or sign in. */
export async function adopt(db:D1Database,keys:Keys,renewal:string,now=Date.now()):Promise<string|null>{
 const {results:[o]}=await db.prepare('select session_id from old_keys where k=?1').bind(await keys.seal(renewal)).all<{session_id:string}>();
 if(!o)return null;
 const key=await keys.adopted(o.session_id),k=await keys.seal(key);
 const {results}=await db.prepare(`update sessions set k=?2 where id=?1 and (k is null or k=?2) and ended_at is null and (not_after is null or not_after>?3) and ${LEADS} and exists(select 1 from people p where p.id=sessions.user_id and ${FREE('p','?3')}) returning id`).bind(o.session_id,k,iso(now)).all();
 return results.length?key:null;
}

/** Ends this session, the others of the same person, or all. Returns which ones: Supabase must close them too while going back is possible. */
export async function endSessions(db:D1Database,keys:Keys,key:string,which:'this'|'others'|'all',now=Date.now()):Promise<string[]>{
 const mine='(select user_id from sessions where k=?1 and ended_at is null)',list=which==='this'?'k=?1':`user_id=${mine}${which==='others'?' and k is not ?1':''}`;
 const [,ended]=await db.batch<{id:string}>([db.prepare(`delete from old_keys where ${LEADS} and session_id in(select id from sessions where ended_at is null and ${list})`).bind(await keys.seal(key)),
  db.prepare(`update sessions set ended_at=?2 where ended_at is null and ${LEADS} and ${list} returning id`).bind(await keys.seal(key),iso(now))]);
 return ended!.results.map(r=>r.id);
}

/** Only if it is still the one that was checked (`was`): of two changes at once, one. The other sessions end in the same transaction. */
export async function changePassword(db:D1Database,keys:Keys,key:string,was:string|null,hash:string,now=Date.now()):Promise<boolean>{
 const k=await keys.seal(key),me='(select user_id from sessions where k=?1 and ended_at is null)',now_='exists(select 1 from people where id='+me+' and password=?2)';
 const [changed]=await db.batch<{id:string}>([db.prepare(`update people set password=?2,updated_at=?4 where id=${me} and password is ?3 and ${LEADS} returning id`).bind(k,hash,was,iso(now)),
  db.prepare(`delete from old_keys where ${now_} and session_id in(select id from sessions where user_id=${me} and k is not ?1)`).bind(k,hash),
  db.prepare(`update sessions set ended_at=?3 where ended_at is null and k is not ?1 and user_id=${me} and ${now_}`).bind(k,hash,iso(now))]);
 return changed!.results.length>0;
}

const ALPHABET='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
/** The code of a step of 30 seconds (RFC 6238, SHA-1, six digits), as the authenticators calculate it. */
export async function codeAt(secret:string,step:number):Promise<string>{
 let bits='';for(const c of secret.replace(/=+$/,''))bits+=ALPHABET.indexOf(c).toString(2).padStart(5,'0');
 const raw=Uint8Array.from(bits.match(/.{8}/g)??[],b=>parseInt(b,2)),count=new DataView(new ArrayBuffer(8));count.setBigUint64(0,BigInt(step));
 const mac=new Uint8Array(await crypto.subtle.sign('HMAC',await crypto.subtle.importKey('raw',raw,{name:'HMAC',hash:'SHA-1'},false,['sign']),count.buffer));
 return String((new DataView(mac.buffer).getUint32(mac[19]!&15)&0x7fffffff)%1_000_000).padStart(6,'0');
}
/** The second factor of whoever has this session. A code serves once, also with two at the same time. */
export async function passSecondFactor(db:D1Database,keys:Keys,key:string,code:string,now=Date.now()):Promise<boolean>{
 const me=await personOf(db,keys,key,now);if(!me||!/^\d{6}$/.test(code))return false;
 const {results}=await db.prepare("select id,secret from factors where user_id=?1 and status='verified'").bind(me.id).all<{id:string;secret:string}>(),step=Math.floor(now/30_000);
 for(const f of results){
  const secret=await keys.show(f.id,f.secret);
  // One step before or after, for a clock that is a little off.
  for(const s of [step,step-1,step+1])if(await codeAt(secret,s)===code){
   const by=crypto.randomUUID();
   const [,up]=await db.batch<{id:string}>([db.prepare("update factors set last_step=?2,last_by=?3 where id=?1 and last_step<?2 and status='verified'").bind(f.id,s,by),
    db.prepare(`update sessions set aal='aal2',factor_id=?1,amr=json_insert(amr,'$[#]',json_object('method','totp','timestamp',?4)) where id=?3 and ended_at is null and ${LEADS} and exists(select 1 from factors where id=?1 and last_by=?2 and user_id=sessions.user_id) returning id`).bind(f.id,by,me.session,Math.floor(now/1000))]);
   return up!.results.length>0;
  }
 }
 return false;
}
