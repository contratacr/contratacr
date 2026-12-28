import {byPassword} from './entrar';
import {LEADS,No,UUID,forgive,iso,limit,netOf,mailOf,partsOf,plainObject,sameText,spend,type Caller,type Deps,type Part} from './base';
import {change,create,goodEmail,goodPassword,remove,rewrite,taken} from './personas';
import {again,close,mustBeSure,open,settled,personJson,publicKey,renew,whoIs,whole,type Me,type Row} from './fichas';
import {LIFE_MS,browserKey,confirm,knowBrowser,known,makeCode,mayWrite,send,takeCode,takeLink,type Kind} from './codigos';
import {challenge,enroll,unenroll,verify} from './factores';
import {back,exchange,fromIdToken,start} from './ida';

// The accounts server, over D1 (docs/infra/cuentas-d1.md, section 12). It answers what supabase-js asks, with the same addresses, shapes and errors, so that no
// screen, cookie nor published application changes. Everybody comes in through puerta.ts. Nothing that arrives here is ever written in a log.

const HOUR=3_600_000,QUARTER=900_000;
type Body=Record<string,unknown>;
const json=(body:unknown,status=200,headers:Record<string,string>={})=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store',...headers}});
const empty=(status=204)=>new Response(null,{status,headers:{'Cache-Control':'private, no-store'}});
export const refusal=(e:No)=>json({code:e.status,error_code:e.why,msg:e.message},e.status,e.wait?{'Retry-After':String(e.wait)}:{});

const KINDS:Record<string,readonly Kind[]>={signup:['signup','magiclink'],email:['magiclink','signup'],magiclink:['magiclink'],recovery:['recovery'],email_change:['email_new','email_old']};
const bearer=(r:Request)=>/^Bearer (\S+)$/i.exec(r.headers.get('authorization')??'')?.[1]??null;
/** "876000h", as Go writes it; "none" lets the account in again. */
function until(v:unknown,now:number):string|null{
 if(v==='none')return null;
 const m=typeof v==='string'?/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(v):null,s=m?Number(m[1]??0)*3600+Number(m[2]??0)*60+Number(m[3]??0):0;
 if(!s)throw new No(400,'validation_failed','invalid format for ban duration');
 return iso(Math.min(now+s*1000,Date.UTC(2999,0,1)));
}

/** Who leads now. Throws if D1 does not answer: then nobody knows, and nobody is let in nor put out. */
export async function leads(db:Deps['db']):Promise<boolean>{
 const {results}=await db.prepare("select k,v from account_state where k in('leads','settling')").all<{k:string;v:string}>(),lead=results.find(r=>r.k==='leads');
 if(!lead)throw new Error('accounts: no state');
 // Between leading and the last comparison nobody is attended: it takes seconds, and it can still be undone (minuto.ts, settle).
 if(lead.v==='1'&&results.length>1)throw new Error('accounts: being moved');
 return lead.v==='1';
}

/** `path`: what follows `/auth/v1`. */
export async function serve(d:Deps,request:Request,path:string,caller:Caller):Promise<Response>{
 try{return await route(d,request,path.replace(/\/+$/,'')||'/',{...caller,ip:netOf(caller.ip)});}
 catch(e){
  if(e instanceof No)return refusal(e);
  // Only the kind of error: a detail could carry an e-mail.
  console.error('[cuentas]',request.method,path.split('/').slice(0,3).map(p=>UUID.test(p)?':id':p).join('/'),e instanceof Error?e.name:'failed');
  return refusal(new No(503,'unexpected_failure','The accounts are not available right now'));
 }
}

async function route(d:Deps,r:Request,path:string,caller:Caller):Promise<Response>{
 const q=new URL(r.url).searchParams,key=`${r.method} ${path}`;
 if(key==='GET /.well-known/jwks.json')return json({keys:[d.sign,...d.accept].map(publicKey)});
 if(key==='GET /callback'||key==='POST /callback'){
  const said=r.method==='POST'?new URLSearchParams(await limited(r)):q;
  return new Response(null,{status:303,headers:{Location:await back(d,said),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
 }
 if(key==='GET /authorize'){await limit(d,'trip-ip',caller.ip,120,HOUR);return new Response(null,{status:302,headers:{Location:await start(d,q,null),'Cache-Control':'no-store'}});}
 let body:Body={};
 if(r.method==='POST'||r.method==='PUT'){const raw=await limited(r);if(raw)try{body=plainObject(JSON.parse(raw))??{};}catch{throw new No(400,'bad_json','Could not parse request body as JSON');}}
 if(path.startsWith('/admin/')){
  // Never from outside, whatever key it brings.
  if(!caller.inside||!d.service||!sameText(bearer(r)??'',d.service))throw new No(403,'not_admin','User not allowed');
  return administer(d,key,q,body);
 }
 const me=()=>whoIs(d,bearer(r));
 switch(key){
  case 'POST /token':return json(await token(d,q.get('grant_type')??'',body,caller,me));
  case 'POST /signup':return json(await signUp(d,body,caller));
  case 'POST /otp':return json(await enterByMail(d,body,caller));
  case 'POST /recover':return json(await recover(d,body,caller));
  case 'POST /resend':return json(await resend(d,body,caller));
  case 'POST /verify':return json(await proveMail(d,body,caller));
  case 'GET /user':{const w=await me();return json(personJson(w,await waitingMail(d,w.row.id)));}
  case 'PUT /user':return json(await changeMe(d,await me(),body,caller));
  case 'POST /logout':{
   const which=q.get('scope')??'global',who=await me();if(which!=='global'&&which!=='local'&&which!=='others')throw new No(400,'validation_failed','Unsupported logout scope');
   await close(d,who.row.id,who.session.id,which);await d.later(()=>d.mirror(who.row.id));return empty();
  }
  case 'GET /user/identities/authorize':{const who=await me();sure(who);return json({url:await start(d,q,who)});}
  case 'POST /factors':return json(await enroll(d,await me(),body,d.draw));
 }
 const [,,factor,what]=path.split('/');
 if(path.startsWith('/factors/')&&factor){
  if(r.method==='POST'&&what==='challenge')return json(challenge(await me(),factor,d.now()));
  if(r.method==='POST'&&what==='verify')return json(await verify(d,await me(),factor,body.code,caller.device));
  if(r.method==='DELETE'&&!what){const who=await me(),gone=await unenroll(d,who.row.id,factor,who);await d.later(()=>d.mirror(who.row.id));return json(gone);}
 }
 throw new No(404,'not_found','Not found');
}
async function limited(r:Request):Promise<string>{
 if(Number(r.headers.get('content-length')??0)>100_000)throw new No(413,'validation_failed','Too large');
 const t=await r.text();if(t.length>100_000)throw new No(413,'validation_failed','Too large');return t;
}
/** Half inside, without the second factor, is not enough to add a way in. */
const sure=(me:Me)=>{if(me.enrolled&&me.level!=='aal2')throw new No(403,'insufficient_aal','AAL2 session is required');};

async function token(d:Deps,grant:string,b:Body,c:Caller,me:()=>Promise<Me>):Promise<Body>{
 switch(grant){
  case 'password':{
   const email=mailOf(b.email),plain=typeof b.password==='string'?b.password:'',no=()=>new No(400,'invalid_credentials','Invalid login credentials');
   if(!plain)throw new No(400,'validation_failed','missing password');
   if(!email)throw no();
   const own=await known(d,email,c.device);
   // Of one address against one account, few; against one account from anywhere, more, so that nobody can leave somebody else outside with a handful of tries.
   // A browser that already entered this account only answers for itself, and so does the site, which asks for whoever is inside (verify-current-password.ts).
   const pair=`${own??c.ip??'?'}:${email}`;await limit(d,'enter',pair,10,QUARTER);
   if(!own&&!c.inside){await limit(d,'enter-ip',c.ip,200,QUARTER);await limit(d,'enter-account',email,100,HOUR);}
   await spend(d,'enter',await partsOf(d,'enter',c.ip,email,own||c.inside?email:null));
   const found=await byPassword(d.db,email,plain.length>1000?plain.slice(0,1000):plain,d.matches,d.now());
   // Whoever knows the password shows that this browser may keep it when the e-mail is confirmed.
   if('refused' in found&&found.was&&c.device)await d.db.prepare('update people set made_by=?3 where email=?1 and password=?2 and confirmed_at is null').bind(email,found.was,await browserKey(d,c.device)).run();
   if('refused' in found)throw found.refused==='user_banned'?new No(400,'user_banned','User is banned'):found.refused==='email_not_confirmed'?new No(400,'email_not_confirmed','Email not confirmed'):no();
   const session=await open(d,found.person,'password',found.was);await forgive(d,'enter',pair);return {...await seen(d,session,c),weak_password:null};
  }
  case 'refresh_token':await limit(d,'renew-ip',c.ip,2_000,HOUR);return seen(d,await renew(d,b.refresh_token),c);
  case 'id_token':{
   await limit(d,'trip-ip',c.ip,120,HOUR);let mine:string|null=null;
   if(b.link_identity===true){const who=await me();sure(who);mine=who.row.id;}
   return seen(d,await open(d,await fromIdToken(d,b,mine),'oauth'),c);
  }
  case 'pkce':{
   const to=await exchange(d,b,()=>whoIs(d,c.session??null));if(to.session)await d.later(()=>d.mirror(to.person));
   return seen(d,to.session?await again(d,to.person,to.session):await open(d,to.person,'oauth'),c);
  }
 }
 throw new No(400,'validation_failed','unsupported_grant_type');
}

/** Remembers the browser that has just entered. It is only a help: without it the session is given all the same. */
async function seen(d:Deps,given:Body,c:Caller):Promise<Body>{
 const person=c.device?settled(given):null;if(person)await knowBrowser(d,person,c.device).catch(()=>{});return given;
}

async function signUp(d:Deps,b:Body,c:Caller):Promise<Body>{
 const email=goodEmail(b.email),password=goodPassword(b.password);
 await limit(d,'new-ip',c.ip,60,HOUR);const parts=await mayWrite(d,email,c.ip,await known(d,email,c.device));
 await spend(d,'enter',await partsOf(d,'enter',c.ip,email,null));
 const hash=await d.hash(password),{results:[there]}=await d.db.prepare('select id,confirmed_at from people where email=?1').bind(email).all<Row>();
 // Somebody who already has an account is not told so to whoever asks: it looks like a new one, without ways in, as today.
 if(there?.confirmed_at)return {...personJson({row:{id:crypto.randomUUID(),email,app_meta:'{"provider":"email","providers":["email"]}',user_meta:JSON.stringify(plainObject(b.data)??{}),created_at:iso(d.now())} as Row,identities:[],factors:[]}),confirmation_sent_at:iso(d.now())};
 const made_by=c.device?await browserKey(d,c.device):null,user_meta={...plainObject(b.data),email,email_verified:false,phone_verified:false};
 if(there&&!await rewrite(d,there.id,hash,made_by,user_meta)){
  // Of another browser: it stays as it is, and the answer is the one of a new account, without saying whose nor its number.
  await send(d,parts,there.id,'signup',email);const id=crypto.randomUUID(),at=iso(d.now());
  return personJson({row:{id,email,app_meta:'{"provider":"email","providers":["email"]}',user_meta:JSON.stringify({...user_meta,sub:id}),created_at:at} as Row,identities:[{id:crypto.randomUUID(),provider:'email',provider_id:id,email,data:JSON.stringify({...user_meta,sub:id}),created_at:at,last_sign_in_at:at}],factors:[]},{confirmation_sent_at:at});
 }
 let w=there?await whole(d,there.id):null;
 if(w)await d.later(()=>d.mirror(there!.id));
 else w=await create(d,{email,password:hash,confirmed:false,user_meta,made_by,identity:{provider:'email',provider_id:'',data:user_meta}});
 await send(d,parts,w.row.id,'signup',email);
 return personJson(w,{confirmation_sent_at:iso(d.now())});
}
async function enterByMail(d:Deps,b:Body,c:Caller):Promise<Body>{
 const email=goodEmail(b.email),parts=await mayWrite(d,email,c.ip,await known(d,email,c.device));
 const {results:[p]}=await d.db.prepare(`select id,banned_until from people where email=?1 and ${LEADS}`).bind(email).all<Row>();
 if(p?.banned_until&&p.banned_until>iso(d.now()))throw new No(403,'user_banned','User is banned');
 let id=p?.id;
 if(!id){
  if(b.create_user===false)throw new No(422,'otp_disabled','Signups not allowed for otp');
  await limit(d,'new-ip',c.ip,60,HOUR);
  const data={...plainObject(b.data),email,email_verified:false,phone_verified:false};
  id=(await create(d,{email,password:null,confirmed:false,user_meta:data,made_by:c.device?await browserKey(d,c.device):null,identity:{provider:'email',provider_id:'',data}})).row.id;
 }
 await send(d,parts,id,'magiclink',email);return {};
}
async function recover(d:Deps,b:Body,c:Caller):Promise<Body>{
 const email=goodEmail(b.email),parts=await mayWrite(d,email,c.ip,await known(d,email,c.device));
 const {results:[p]}=await d.db.prepare('select id from people where email=?1').bind(email).all<Row>();
 if(p)await send(d,parts,p.id,'recovery',email);
 return {};
}
async function resend(d:Deps,b:Body,c:Caller):Promise<Body>{
 if(b.type!=='signup'&&b.type!=='email_change')throw new No(400,'validation_failed','Missing one of these types: signup, email_change');
 const email=goodEmail(b.email),parts=await mayWrite(d,email,c.ip,await known(d,email,c.device));
 const {results:[p]}=await d.db.prepare("select id,confirmed_at,json_extract(app_meta,'$.needs_password') asks from people where email=?1").bind(email).all<Row&{asks:number|null}>();
 if(!p)return {};
 // Also whoever confirmed it and has no password yet: it was cut half way.
 if(b.type==='signup'){if(!p.confirmed_at||p.asks)await send(d,parts,p.id,'signup',email);return {};}
 // The same change, with the hour it had, to whoever has not answered yet.
 const {results:[m]}=await d.db.prepare('select before,next,old_ok,new_ok,expires_at from mail_changes where user_id=?1 and expires_at>?2').bind(p.id,d.now()).all<Moving>();
 if(m)await writeBoth(d,parts,p.id,m);
 return {};
}
type Moving={before:string|null;next:string;old_ok:number;new_ok:number;expires_at:number};
async function writeBoth(d:Deps,parts:readonly Part[],person:string,m:Moving){
 const {before,next}=m;
 if(before&&!m.old_ok)await send(d,parts,person,'email_old',next,{from:before,next},m.expires_at);
 if(!m.new_ok)await send(d,parts,person,'email_new',next,{from:before??next,next},m.expires_at);
}
/** A change that starts takes the place of the one before, with what had been answered. */
async function askNewMail(d:Deps,parts:readonly Part[],person:string,before:string|null,next:string){
 const m:Moving={before,next,old_ok:before?0:1,new_ok:0,expires_at:d.now()+LIFE_MS};
 await d.db.batch([d.db.prepare("delete from codes where user_id=?1 and kind in('email_new','email_old')").bind(person),
  d.db.prepare(`insert into mail_changes(user_id,before,next,old_ok,new_ok,expires_at) select ?1,?2,?3,?4,0,?5 where ${LEADS} on conflict(user_id) do update set before=excluded.before,next=excluded.next,old_ok=excluded.old_ok,new_ok=0,expires_at=excluded.expires_at`).bind(person,before,next,m.old_ok,m.expires_at)]);
 await writeBoth(d,parts,person,m);
}
const waitingMail=async(d:Deps,person:string)=>{const {results:[n]}=await d.db.prepare('select next from mail_changes where user_id=?1 and expires_at>?2').bind(person,d.now()).all<{next:string}>();return n?{new_email:n.next}:{};};

async function proveMail(d:Deps,b:Body,c:Caller):Promise<Body>{
 const kinds=typeof b.type==='string'&&Object.hasOwn(KINDS,b.type)?KINDS[b.type]!:null;if(!kinds)throw new No(400,'validation_failed','Verify requires a verification type');
 const used=b.token_hash!==undefined?await takeLink(d,b.token_hash,kinds):await takeCode(d,goodEmail(b.email),b.token,kinds,c.ip);
 if(used.kind==='email_new'||used.kind==='email_old'){
  // What counts is what each side answered, not which letters are left.
  const side=used.kind==='email_new'?'new_ok':'old_ok';
  const {results:[m]}=await d.db.prepare(`update mail_changes set ${side}=1 where user_id=?1 and next=?2 and expires_at>?3 and before is (select email from people where id=?1) and ${LEADS} returning old_ok,new_ok`).bind(used.user_id,used.email,d.now()).all<Moving>();
  if(!m)throw new No(403,'otp_expired','Token has expired or is invalid');
  if(!m.old_ok||!m.new_ok)return {msg:'Confirmation link accepted. Please proceed to confirm link sent to the other email',code:200};
  await change(d,used.user_id,{email:used.email,confirm:true});
  return seen(d,await open(d,used.user_id,'otp'),c);
 }
 await confirm(d,used,c.device??null);
 return seen(d,await open(d,used.user_id,'otp'),c);
}

async function changeMe(d:Deps,me:Me,b:Body,caller:Caller):Promise<Body>{
 const id=me.row.id,email=typeof b.email==='string'&&b.email?goodEmail(b.email):null,next=email&&email!==me.row.email?email:null,c:Parameters<typeof change>[2]={};
 if(b.app_metadata!==undefined)throw new No(403,'not_admin','User not allowed');
 if(b.data!==undefined)c.user_meta=plainObject(b.data)??{};
 let parts:readonly Part[]=[],w=me as Parameters<typeof personJson>[0];
 if(next||b.password){mustBeSure(me);await limit(d,'my-keys',id,20,HOUR);}
 if(b.password){
  const plain=goodPassword(b.password);await spend(d,'enter',await partsOf(d,'enter',caller.ip,id,id));
  if(me.row.password&&await d.matches(plain,me.row.password))throw new No(422,'same_password','New password should be different from the old password.');
  c.password=await d.hash(plain);
 }
 if(next){const {results}=await d.db.prepare('select 1 from people where email=?1').bind(next).all();if(results.length)throw taken();parts=await mayWrite(d,next,caller.ip,`person:${id}`,id);}
 if(c.password||c.user_meta)w=await change(d,id,c,me.session.id,c.password?me.row.password:undefined);
 if(c.password&&(!me.enrolled||me.level==='aal2'))await knowBrowser(d,id,caller.device);
 if(next)await askNewMail(d,parts,id,me.row.email,next);
 await d.later(()=>d.mirror(id));
 return personJson(w,await waitingMail(d,id));
}

/** What the code of the server does with accounts that are not of whoever asks. Each route has already looked at who that is. */
async function administer(d:Deps,key:string,q:URLSearchParams,b:Body):Promise<Response>{
 if(key==='GET /admin/users'){
  const page=Math.max(1,Number(q.get('page'))||1),per=Math.min(1000,Math.max(1,Number(q.get('per_page'))||50));
  const [n,p]=await d.db.batch([d.db.prepare('select count(*) n from people'),d.db.prepare('select id from people order by created_at desc,id limit ?1 offset ?2').bind(per,(page-1)*per)]);
  const total=Number(n!.results[0]?.n??0),ids=JSON.stringify(p!.results.map(x=>x.id)),of='in(select value from json_each(?1))';
  const [rows,ways,factors]=await d.db.batch<Record<string,string>>([d.db.prepare(`select * from people where id ${of} order by created_at desc,id`).bind(ids),d.db.prepare(`select * from identities where user_id ${of} order by created_at,id`).bind(ids),d.db.prepare(`select id,user_id,name,status,created_at from factors where user_id ${of} order by created_at,id`).bind(ids)]);
  const mine=(list:Record<string,string>[],id:string)=>list.filter(x=>x.user_id===id) as never[],last=Math.max(1,Math.ceil(total/per)),to=(n:number,rel:string)=>`<${d.issuer}/admin/users?page=${n}&per_page=${per}>; rel="${rel}"`;
  return json({users:rows!.results.map(row=>personJson({row:row as unknown as Row,identities:mine(ways!.results,row.id!),factors:mine(factors!.results,row.id!)})),aud:'authenticated'},200,{'x-total-count':String(total),link:[...page<last?[to(page+1,'next')]:[],to(last,'last')].join(', ')});
 }
 if(key==='POST /admin/users'){
  const w=await create(d,{email:goodEmail(b.email),password:b.password?await d.hash(goodPassword(b.password)):null,confirmed:b.email_confirm===true,user_meta:{...plainObject(b.user_metadata),email_verified:true},identity:{provider:'email',provider_id:'',data:{email:goodEmail(b.email),email_verified:b.email_confirm===true,phone_verified:false}}});
  return json(personJson(w));
 }
 if(key==='POST /admin/generate_link'){
  const email=goodEmail(b.email),kind=b.type;if(kind!=='recovery'&&kind!=='magiclink')throw new No(400,'validation_failed','Unsupported link type');
  const {results:[p]}=await d.db.prepare('select id from people where email=?1').bind(email).all<Row>();if(!p)throw new No(404,'user_not_found','User with this email not found');
  const {code,link}=await makeCode(d,p.id,kind,email),w=(await whole(d,p.id))!;
  return json({...personJson(w),action_link:`${d.site}/auth/callback?token_hash=${link}&type=${kind}`,...(code?{email_otp:code}:{}),hashed_token:link,redirect_to:d.site,verification_type:kind});
 }
 const [method,at]=key.split(' '),[,,users,id,factors,factor]=at!.split('/');
 if(users==='users'&&id&&UUID.test(id)){
  const w=await whole(d,id);if(!w)throw new No(404,'user_not_found','User not found');
  if(factors==='factors'){
   if(method==='GET'&&!factor)return json((personJson(w).factors as unknown[]|undefined)??[]);
   if(method==='DELETE'&&factor){const gone=await unenroll(d,id,factor,null);await d.mirror(id);return json(gone);}
  }else if(!factors){
   if(method==='GET')return json(personJson(w));
   if(method==='DELETE'){await remove(d,id);await d.mirror(id);return json({});}
   if(method==='PUT'){
    const next=await change(d,id,{...(b.email?{email:goodEmail(b.email)}:{}),...(b.password?{password:await d.hash(goodPassword(b.password))}:{}),confirm:b.email_confirm===true,...(b.ban_duration?{ban:until(b.ban_duration,d.now())}:{}),
     ...(b.user_metadata!==undefined?{user_meta:b.user_metadata}:{}),...(b.app_metadata!==undefined?{app_meta:b.app_metadata}:{})});
    await d.mirror(id);return json(personJson(next));
   }
  }
 }
 throw new No(404,'not_found','Not found');
}
