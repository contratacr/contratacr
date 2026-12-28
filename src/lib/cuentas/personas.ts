import {No,LEADS,iso,mailOf,plainObject,type Deps} from './base';
import {whole,type Whole} from './fichas';

// Making, changing and deleting an account.

const UNIQUE=/unique|constraint/i;
export const taken=()=>new No(422,'email_exists','A user with this email address has already been registered');
const weak=(m:string)=>new No(422,'weak_password',m);
/** 8 characters, as the settings of today, and 72 bytes, where bcrypt stops looking. */
export function goodPassword(v:unknown):string{
 if(typeof v!=='string'||!v)throw new No(400,'validation_failed','Signup requires a valid password');
 if([...v].length<8)throw weak('Password should be at least 8 characters.');
 if(new TextEncoder().encode(v).length>72)throw new No(400,'validation_failed','Password cannot be longer than 72 characters');
 return v;
}
export function goodEmail(v:unknown):string{const e=mailOf(v);if(!e)throw new No(400,'email_address_invalid','Unable to validate email address: invalid format');return e;}
/** One level, as today: a value replaces the one there was and null takes it away. */
export function merged(now:string,change:unknown):string{
 const o={...JSON.parse(now) as Record<string,unknown>,...plainObject(change)};for(const k of Object.keys(o))if(o[k]===null)delete o[k];
 const s=JSON.stringify(o);if(s.length>65_536)throw new No(400,'validation_failed','user_metadata is too large');return s;
}

export type Identity={provider:string;provider_id:string;data:Record<string,unknown>};
export type New={email:string;password:string|null;confirmed:boolean;user_meta:Record<string,unknown>;identity:Identity;id?:string;/** The browser that wrote the password (codigos.ts, browserKey). */made_by?:string|null};
const addIdentity=(d:Deps,person:string,email:string|null,i:Identity)=>d.db.prepare('insert into identities(id,user_id,provider,provider_id,email,data,created_at,last_sign_in_at) select ?1,id,?3,?4,?5,?6,?7,?7 from people where id=?2').bind(crypto.randomUUID(),person,i.provider,i.provider_id,email,JSON.stringify(i.data),iso(d.now()));

/** The account is only made if Supabase takes it too: its profile and everything else hang from there. */
export async function create(d:Deps,n:New):Promise<Whole>{
 const id=n.id??crypto.randomUUID(),at=iso(d.now()),identity=n.identity.provider==='email'?{...n.identity,provider_id:id,data:{sub:id,...n.identity.data}}:n.identity;
 try{
  const [made]=await d.db.batch<{id:string}>([d.db.prepare(`insert into people(id,email,confirmed_at,password,app_meta,user_meta,created_at,updated_at,in_supabase,made_by,born_here) select ?1,?2,?3,?4,?5,?6,?7,?7,0,?8,1 where ${LEADS} returning id`)
   .bind(id,n.email,n.confirmed?at:null,n.password,JSON.stringify({provider:identity.provider,providers:[identity.provider]}),merged('{}',n.identity.provider==='email'?{...n.user_meta,sub:id}:n.user_meta),at,n.made_by??null),addIdentity(d,id,n.email,identity)]);
  if(!made!.results.length)throw new No(503,'unexpected_failure','Accounts are not here');
 }catch(e){if(e instanceof Error&&!(e instanceof No)&&UNIQUE.test(e.message))throw taken();throw e;}
 if(!await d.mirror(id)){
  await d.db.prepare('delete from people where id=?1').bind(id).run();
  throw new No(500,'unexpected_failure','Database error saving new user');
 }
 return (await whole(d,id))!;
}

/** Another way in for the same account. */
export async function link(d:Deps,person:string,email:string|null,i:Identity):Promise<void>{
 const w=await whole(d,person);if(!w)throw new No(404,'user_not_found','User not found');
 const app=JSON.parse(w.row.app_meta) as Record<string,unknown>,providers=[...new Set([...Array.isArray(app.providers)?app.providers as string[]:[],i.provider])];
 try{
  // What the person already says of themselves stays: the provider only fills what is empty.
  await d.db.batch([addIdentity(d,person,email,i),d.db.prepare('update people set app_meta=?2,user_meta=?3,updated_at=?4 where id=?1').bind(person,JSON.stringify({...app,providers}),merged(JSON.stringify({...i.data,...JSON.parse(w.row.user_meta) as object}),{}),iso(d.now()))]);
 }catch(e){if(e instanceof Error&&UNIQUE.test(e.message))throw new No(422,'identity_already_exists','Identity is already linked to another user');throw e;}
}
/** Somebody made an account with this e-mail and never showed that it was theirs. Whoever does takes it as new: without its password, sessions, factors, codes nor other ways in.
 * What was written in it goes too, or stays, as in codigos.ts, confirm. */
export async function claim(d:Deps,person:string,email:string,i:Identity):Promise<void>{
 const at=iso(d.now()),mine='?1 in(select id from people where confirmed_at is null)';
 await d.db.batch([...['sessions','factors','identities','codes','devices','mail_changes'].map(t=>d.db.prepare(`delete from ${t} where user_id=?1 and ${mine}`).bind(person)),addIdentity(d,person,email,i),
  d.db.prepare(`update people set password=null,made_by=null,fresh=born_here,confirmed_at=?2,updated_at=?2,app_meta=?3,user_meta=json_set(json_patch(?4,user_meta),'$.email_verified',json('true')) where id=?1 and confirmed_at is null`).bind(person,at,JSON.stringify({provider:i.provider,providers:[i.provider]}),merged('{}',i.data))]);
}

export type Change={email?:string;password?:string;confirm?:boolean;ban?:string|null;user_meta?:unknown;app_meta?:unknown};
/** Changes what is said here and nothing else; if the account changed meanwhile, it looks again. `keep`: the session that goes on after a new password. */
export async function change(d:Deps,person:string,c:Change,keep:string|null=null,was?:string|null):Promise<Whole>{
 for(let turn=0;turn<4;turn++){
  const w=await whole(d,person);if(!w)throw new No(404,'user_not_found','User not found');
  if(was!==undefined&&w.row.password!==was)throw new No(409,'conflict','The password changed meanwhile');
  const at=iso(d.now()),r=w.row,email=c.email??r.email,statements=[
   d.db.prepare(`update people set email=?2,password=?3,confirmed_at=?4,banned_until=?5,app_meta=?6,user_meta=?7,updated_at=?8 where id=?1 and ${LEADS} and email is ?9 and password is ?10 and confirmed_at is ?11 and banned_until is ?12 and app_meta=?13 and user_meta=?14 returning id`)
    .bind(person,email,c.password??r.password,c.confirm&&!r.confirmed_at?at:r.confirmed_at,c.ban===undefined?r.banned_until:c.ban,c.app_meta===undefined&&!c.password?r.app_meta:merged(r.app_meta,{...plainObject(c.app_meta),...(c.password?{needs_password:null}:{})}),
     merged(r.user_meta,{...plainObject(c.user_meta),...(c.email?{email}:{})}),at,r.email,r.password,r.confirmed_at,r.banned_until,r.app_meta,r.user_meta)];
  if(c.email&&c.email!==r.email)statements.push(d.db.prepare("update identities set email=?2,data=json_set(data,'$.email',?2,'$.email_verified',json('true')) where user_id=?1 and provider='email' and exists(select 1 from people where id=?1 and email=?2)").bind(person,email),
   ...['codes','mail_changes'].map(t=>d.db.prepare(`delete from ${t} where user_id=?1 and exists(select 1 from people where id=?1 and email=?2)`).bind(person,email)));
  // A new password leaves every other device outside, and what was sent to enter without it.
  // The browsers that were known too: this one is written again after (servidor.ts).
  if(c.password)statements.push(d.db.prepare('delete from devices where user_id=?1 and exists(select 1 from people where id=?1 and password=?2)').bind(person,c.password),
   d.db.prepare('update sessions set ended_at=?2 where user_id=?1 and ended_at is null and id<>?3 and exists(select 1 from people where id=?1 and password=?4)').bind(person,at,keep??'',c.password),
   d.db.prepare("delete from codes where user_id=?1 and kind in('recovery','magiclink') and exists(select 1 from people where id=?1 and password=?2)").bind(person,c.password));
  try{const [done]=await d.db.batch(statements);if(done!.results.length)return (await whole(d,person))!;}
  catch(e){if(e instanceof Error&&UNIQUE.test(e.message))throw taken();throw e;}
 }
 throw new No(409,'conflict','The account is changing');
}
/** An account that nobody confirmed, and somebody signs up again with its e-mail: what the last one wrote takes the place of what was there, only in the browser that wrote it.
 * From any other one nothing changes; the code goes all the same, and whoever has the e-mail puts a password of her own (codigos.ts, confirm). */
export async function rewrite(d:Deps,person:string,password:string,made_by:string|null,user_meta:Record<string,unknown>):Promise<boolean>{
 const {results}=await d.db.prepare(`update people set password=?2,made_by=?3,user_meta=?4,updated_at=?5 where id=?1 and confirmed_at is null and made_by is not null and made_by=?3 and ${LEADS} returning id`).bind(person,password,made_by,merged('{}',{...user_meta,sub:person}),iso(d.now())).all();
 return results.length>0;
}
export async function remove(d:Deps,person:string):Promise<void>{
 const {results}=await d.db.prepare(`delete from people where id=?1 and ${LEADS} returning id`).bind(person).all();
 if(!results.length)throw new No(404,'user_not_found','User not found');
}
