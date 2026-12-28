import {base64Url,fromBase64Url} from './llaves';
import {LEADS,No,UUID,iso,type Deps,type SigningKey} from './base';

// The session as the site and the published applications already know it: a signed token of one hour and a renewal key, inside the same cookie, which supabase-js writes.

const LIFE=3600,KEPT=20;
type Text=string|null;
export type Row={id:string;email:Text;confirmed_at:Text;password:Text;banned_until:Text;app_meta:string;user_meta:string;last_sign_in_at:Text;created_at:string;updated_at:Text;in_supabase:number;fresh:number};
export type Session={id:string;user_id:string;aal:'aal1'|'aal2';amr:string;factor_id:Text;created_at:string;not_after:Text;ended_at:Text;seed:Text;n:number};
type Identity={id:string;provider:string;provider_id:string;email:Text;data:string;created_at:Text;last_sign_in_at:Text};
type Factor={id:string;name:Text;status:string;created_at:string};
export type Whole={row:Row;identities:Identity[];factors:Factor[]};
export type Me=Whole&{session:Session;/** What the session is worth now: `aal2` only while the account has a second factor. */level:'aal1'|'aal2';enrolled:boolean};

const free=(r:Pick<Row,'banned_until'>,now:number)=>!r.banned_until||r.banned_until<=iso(now);
const text=(v:unknown)=>base64Url(new TextEncoder().encode(JSON.stringify(v)));
const read=(part:string)=>JSON.parse(new TextDecoder().decode(fromBase64Url(part))) as Record<string,unknown>;
const EC={name:'ECDSA',namedCurve:'P-256'} as const,ES={name:'ECDSA',hash:'SHA-256'} as const,RSA={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'} as const;
export const publicKey=({kty,crv,x,y,n,e,kid,alg}:SigningKey)=>JSON.parse(JSON.stringify({kty,crv,x,y,n,e,kid,alg:alg??(kty==='RSA'?'RS256':'ES256'),use:'sig',key_ops:['verify']})) as SigningKey;

export async function whole(d:Deps,person:string):Promise<Whole|null>{
 const [p,i,f]=await d.db.batch([d.db.prepare('select * from people where id=?1').bind(person),
  d.db.prepare('select id,provider,provider_id,email,data,created_at,last_sign_in_at from identities where user_id=?1 order by created_at,id').bind(person),
  d.db.prepare('select id,name,status,created_at from factors where user_id=?1 order by created_at,id').bind(person)]);
 return p!.results[0]?{row:p!.results[0] as unknown as Row,identities:i!.results as unknown as Identity[],factors:f!.results as unknown as Factor[]}:null;
}

/** The person as supabase-js expects it. Never the password, nor the secret of a factor. */
export function personJson({row,identities,factors}:Whole,more:Record<string,unknown>={}):Record<string,unknown>{
 return {id:row.id,aud:'authenticated',role:'authenticated',email:row.email??'',phone:'',...(row.confirmed_at?{email_confirmed_at:row.confirmed_at,confirmed_at:row.confirmed_at}:{}),
  ...(row.last_sign_in_at?{last_sign_in_at:row.last_sign_in_at}:{}),...(row.banned_until?{banned_until:row.banned_until}:{}),app_metadata:JSON.parse(row.app_meta),user_metadata:JSON.parse(row.user_meta),
  identities:identities.map(i=>({identity_id:i.id,id:i.provider_id,user_id:row.id,identity_data:JSON.parse(i.data),provider:i.provider,last_sign_in_at:i.last_sign_in_at,created_at:i.created_at,updated_at:i.last_sign_in_at,...(i.email?{email:i.email}:{})})),
  ...(factors.length?{factors:factors.map(f=>({id:f.id,friendly_name:f.name??'',factor_type:'totp',status:f.status,created_at:f.created_at,updated_at:f.created_at}))}:{}),
  created_at:row.created_at,updated_at:row.updated_at??row.created_at,is_anonymous:false,...more};
}

const enrolled=(w:Whole)=>w.factors.some(f=>f.status==='verified');
async function sign(d:Deps,w:Whole,s:Session):Promise<{token:string;until:number}>{
 const at=Math.floor(d.now()/1000),until=at+LIFE,aal=s.aal==='aal2'&&enrolled(w)?'aal2':'aal1';
 const body=`${text({alg:'ES256',typ:'JWT',kid:d.sign.kid})}.${text({iss:d.issuer,sub:w.row.id,aud:'authenticated',exp:until,iat:at,email:w.row.email??'',phone:'',app_metadata:JSON.parse(w.row.app_meta),user_metadata:JSON.parse(w.row.user_meta),
  role:'authenticated',aal,amr:JSON.parse(s.amr),session_id:s.id,is_anonymous:false})}`;
 const {kty,crv,x,y,d:secret}=d.sign,key=await crypto.subtle.importKey('jwk',{kty,crv,x,y,d:secret},EC,false,['sign']);
 return {token:`${body}.${base64Url(new Uint8Array(await crypto.subtle.sign(ES,key,new TextEncoder().encode(body))))}`,until};
}

const ALPHABET='abcdefghijklmnopqrstuvwxyz234567';
/** The renewal key number `n` of a session: twelve characters, as those of Supabase, which would take it if we went back. */
export async function renewalKey(d:Pick<Deps,'keys'>,s:{id:string;seed:string},n:number):Promise<string>{
 const raw=fromBase64Url(await d.keys.seal(`renew:${s.id}:${s.seed}:${n}`));let bits='';for(const b of raw.slice(0,8))bits+=b.toString(2).padStart(8,'0');
 return Array.from({length:12},(_,i)=>ALPHABET[parseInt(bits.slice(i*5,i*5+5),2)]).join('');
}
async function give(d:Deps,w:Whole,s:Session):Promise<Record<string,unknown>>{
 const {token,until}=await sign(d,w,s);
 return {access_token:token,token_type:'bearer',expires_in:LIFE,expires_at:until,refresh_token:await renewalKey(d,{id:s.id,seed:s.seed!},s.n),user:personJson(w)};
}

/** Opens a session. `was`: the password that was right; if it changed meanwhile, or the account was blocked, there is none. */
export async function open(d:Deps,person:string,method:string,was:string|null=null):Promise<Record<string,unknown>>{
 // One that begins again: first Supabase forgets what somebody else had written, or nobody enters yet.
 const {results:[p]}=await d.db.prepare('select fresh from people where id=?1').bind(person).all<Row>();
 if(p?.fresh){if(!await d.mirror(person))throw new No(503,'unexpected_failure','The account is not ready yet');await d.db.prepare('update people set fresh=0 where id=?1').bind(person).run();}
 const now=d.now(),id=crypto.randomUUID(),seed=d.keys.fresh(),key=await renewalKey(d,{id,seed},1);
 const [made]=await d.db.batch<Session>([
  d.db.prepare(`insert into sessions(id,user_id,aal,amr,created_at,seed,n,refreshed_at) select ?1,p.id,'aal1',json_array(json_object('method',?2,'timestamp',?3)),?4,?5,1,?4 from people p
   where p.id=?6 and ${LEADS} and p.confirmed_at is not null and (p.banned_until is null or p.banned_until<=?4) and (?7 is null or p.password=?7) returning *`).bind(id,method,Math.floor(now/1000),iso(now),seed,person,was),
  d.db.prepare('insert into old_keys(k,session_id,n) select ?1,id,1 from sessions where id=?2').bind(await d.keys.seal(key),id),
  d.db.prepare('update people set last_sign_in_at=?2 where id=?1 and exists(select 1 from sessions where id=?3)').bind(person,iso(now),id)]);
 const s=made!.results[0],w=s&&await whole(d,person);
 if(!s||!w){const p=w??await whole(d,person);throw p&&!free(p.row,now)?new No(400,'user_banned','User is banned'):new No(400,'invalid_credentials','Invalid login credentials');}
 await d.later(()=>d.mirror(person));
 return give(d,w,s);
}

/** The session passed everything that its account asks for. */
export const settled=(given:Record<string,unknown>)=>{const u=given.user as {id:string;factors?:{status:string}[]};return !u.factors?.some(f=>f.status==='verified')||(read((given.access_token as string).split('.')[1]!)).aal==='aal2'?u.id:null;};

/** The next key of a session, from the one it has now. Null: somebody else moved it first. */
async function advance(d:Deps,w:Whole,s:Session):Promise<Record<string,unknown>|null>{
 const now=d.now(),seed=s.seed??d.keys.fresh(),n=s.n+1,next=await d.keys.seal(await renewalKey(d,{id:s.id,seed},n));
 const [moved]=await d.db.batch<Session>([d.db.prepare(`update sessions set n=?3,seed=?4,refreshed_at=?5 where id=?1 and n=?2 and seed is ?6 and ended_at is null and ${LEADS} returning *`).bind(s.id,s.n,n,seed,iso(now),s.seed),
  d.db.prepare('insert into old_keys(k,session_id,n) select ?1,id,n from sessions where id=?2 and n=?3 and seed=?4 on conflict(k) do nothing').bind(next,s.id,n,seed),
  d.db.prepare('delete from old_keys where session_id=?1 and n<?2').bind(s.id,n-KEPT)]);
 const mine=moved!.results[0];if(!mine)return null;
 await d.later(()=>d.mirror(s.user_id));
 return give(d,w,mine);
}
/** The same session with a new token, after something about it changed. The key that the browser has becomes the one before the last. */
export async function again(d:Deps,person:string,session:string):Promise<Record<string,unknown>>{
 for(let turn=0;turn<3;turn++){
  const {results:[s]}=await d.db.prepare('select * from sessions where id=?1 and user_id=?2 and ended_at is null').bind(session,person).all<Session>(),w=s&&await whole(d,person);
  if(!s||!w)throw new No(403,'session_not_found','Session from session_id claim in JWT does not exist');
  const next=await advance(d,w,s);if(next)return next;
 }
 throw new No(409,'conflict','The session is changing');
}

/** A session goes on. The key before the last one also serves, for two tabs that renew at once; an older one closes the session, because somebody else may have it. */
export async function renew(d:Deps,key:unknown):Promise<Record<string,unknown>>{
 const missing=new No(400,'refresh_token_not_found','Invalid Refresh Token: Refresh Token Not Found');
 if(typeof key!=='string'||!key||key.length>256)throw missing;
 const k=await d.keys.seal(key),now=d.now();
 for(let turn=0;turn<3;turn++){
  const {results:[s]}=await d.db.prepare(`select s.*,o.n used from old_keys o join sessions s on s.id=o.session_id where o.k=?1 and ${LEADS}`).bind(k).all<Session&{used:number}>();
  if(!s)throw missing;
  if(s.ended_at)throw missing;
  if(s.not_after&&s.not_after<=iso(now))throw new No(400,'session_expired','Invalid Refresh Token: Session Expired');
  const w=await whole(d,s.user_id);if(!w)throw missing;
  if(!free(w.row,now))throw new No(400,'user_banned','Invalid Refresh Token: User Banned');
  if(s.used===s.n-1)return give(d,w,s);
  if(s.used<s.n){
   await d.db.prepare(`update sessions set ended_at=?2 where id=?1 and ended_at is null and ${LEADS}`).bind(s.id,iso(now)).run();
   await d.later(()=>d.mirror(s.user_id));
   throw new No(400,'refresh_token_already_used','Invalid Refresh Token: Already Used');
  }
  const moved=await advance(d,w,s);if(moved)return moved;
  // The other tab was first: with what it left, this key is now the one before the last.
 }
 throw new No(409,'conflict','Too many concurrent token refresh requests on the same session or refresh token');
}

/** The session of a token, asked every time: whoever is blocked, deleted or signed out elsewhere is nobody from that moment. */
export async function whoIs(d:Deps,token:string|null):Promise<Me>{
 const bad=()=>new No(403,'bad_jwt','invalid JWT: unable to parse or verify signature');
 if(!token)throw new No(401,'no_authorization','This endpoint requires a valid Bearer token');
 let c:Record<string,unknown>;
 try{
  const [h,b,s,...more]=token.split('.');if(!h||!b||!s||more.length)throw bad();
  const head=read(h);c=read(b);
  const key=[d.sign,...d.accept].find(k=>k.kid&&k.kid===head.kid);
  // Of a key that is not here, nothing is known: "could not check" does not take the session away from anybody.
  if(!key){if(typeof head.kid==='string'&&c.iss===d.issuer)throw new No(503,'unexpected_failure','This token cannot be checked now');throw bad();}
  const rsa=key.kty==='RSA';if(head.alg!==(rsa?'RS256':'ES256'))throw bad();
  const {kty,crv,x,y,n,e}=key,k=await crypto.subtle.importKey('jwk',JSON.parse(JSON.stringify({kty,crv,x,y,n,e})) as JsonWebKey,rsa?RSA:EC,false,['verify']);
  if(!await crypto.subtle.verify(rsa?{name:RSA.name}:ES,k,fromBase64Url(s),new TextEncoder().encode(`${h}.${b}`)))throw bad();
 }catch(e){throw e instanceof No?e:bad();}
 const now=d.now();
 if(c.iss!==d.issuer||c.aud!=='authenticated'||c.role!=='authenticated'||typeof c.exp!=='number'||c.exp*1000<=now||typeof c.sub!=='string'||typeof c.session_id!=='string'||!UUID.test(c.sub))throw bad();
 const [found]=await d.db.batch<Session>([d.db.prepare(`select * from sessions where id=?1 and user_id=?2 and ended_at is null and (not_after is null or not_after>?3) and ${LEADS}`).bind(c.session_id,c.sub,iso(now))]);
 const w=await whole(d,c.sub),s=found!.results[0];
 if(!w)throw new No(403,'user_not_found','User from sub claim in JWT does not exist');
 if(!free(w.row,now))throw new No(403,'user_banned','User is banned');
 if(!s)throw new No(403,'session_not_found','Session from session_id claim in JWT does not exist');
 // The token of before the second factor does not become more because the session did.
 const has=enrolled(w),level=has&&s.aal==='aal2'&&c.aal==='aal2'?'aal2':'aal1';
 return {...w,session:s,level,enrolled:has};
}

/** What is asked of whoever has a second factor before touching what protects the account. */
export const mustBeSure=(me:Me)=>{if(me.enrolled&&me.level!=='aal2')throw new No(401,'insufficient_aal','AAL2 session is required to update email or password when MFA is enabled.');};

/** Closes sessions: this one, the others or all. */
export async function close(d:Deps,person:string,session:string|null,which:'local'|'others'|'global'):Promise<void>{
 const mine=which==='local'?'id=?2':which==='others'?'id<>?2':'?2=?2';
 await d.db.prepare(`update sessions set ended_at=?3 where user_id=?1 and ended_at is null and ${mine} and ${LEADS}`).bind(person,session??'',iso(d.now())).run();
}
