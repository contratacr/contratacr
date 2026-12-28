import {byPassword} from './entrar';
import {LEADS,No,UUID,forgive,iso,limit,mailOf,plainObject,sameText,type Caller,type Deps} from './base';
import {change,create,goodEmail,goodPassword,remove,taken} from './personas';
import {close,mustBeSure,open,personJson,publicKey,renew,whoIs,whole,type Me,type Row} from './fichas';
import {confirm,makeCode,mayWrite,send,takeCode,takeLink,type Kind} from './codigos';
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
 const {results:[r]}=await db.prepare("select v from account_state where k='leads'").all<{v:string}>();
 if(!r)throw new Error('accounts: no state');return r.v==='1';
}

/** `path`: what follows `/auth/v1`. */
export async function serve(d:Deps,request:Request,path:string,caller:Caller):Promise<Response>{
 try{return await route(d,request,path.replace(/\/+$/,'')||'/',caller);}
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
  case 'PUT /user':return json(await changeMe(d,await me(),body));
  case 'POST /logout':{
   const which=q.get('scope')??'global',who=await me();if(which!=='global'&&which!=='local'&&which!=='others')throw new No(400,'validation_failed','Unsupported logout scope');
   await close(d,who.row.id,who.session.id,which);await d.later(()=>d.mirror(who.row.id));return empty();
  }
  case 'GET /user/identities/authorize':{const who=await me();sure(who);return json({url:await start(d,q,who.row.id)});}
  case 'POST /factors':return json(await enroll(d,await me(),body,d.draw));
 }
 const [,,factor,what]=path.split('/');
 if(path.startsWith('/factors/')&&factor){
  if(r.method==='POST'&&what==='challenge')return json(challenge(await me(),factor,d.now()));
  if(r.method==='POST'&&what==='verify')return json(await verify(d,await me(),factor,body.code));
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
   await limit(d,'enter-ip',c.ip,200,QUARTER);if(!email)throw no();
   // Of one address against one account, few; against one account from anywhere, more, so that nobody can leave somebody else outside with a handful of tries.
   const pair=`${c.ip??'?'}:${email}`;await limit(d,'enter',pair,10,QUARTER);await limit(d,'enter-account',email,100,HOUR);
   const found=await byPassword(d.db,email,plain.length>1000?plain.slice(0,1000):plain,d.matches,d.now());
   if('refused' in found)throw found.refused==='user_banned'?new No(400,'user_banned','User is banned'):found.refused==='email_not_confirmed'?new No(400,'email_not_confirmed','Email not confirmed'):no();
   const session=await open(d,found.person,'password',found.was);await forgive(d,'enter',pair);return {...session,weak_password:null};
  }
  case 'refresh_token':await limit(d,'renew-ip',c.ip,2_000,HOUR);return renew(d,b.refresh_token);
  case 'id_token':{
   await limit(d,'trip-ip',c.ip,120,HOUR);let mine:string|null=null;
   if(b.link_identity===true){const who=await me();sure(who);mine=who.row.id;}
   return open(d,await fromIdToken(d,b,mine),'oauth');
  }
  case 'pkce':return open(d,await exchange(d,b),'oauth');
 }
 throw new No(400,'validation_failed','unsupported_grant_type');
}

async function signUp(d:Deps,b:Body,c:Caller):Promise<Body>{
 const email=goodEmail(b.email),password=goodPassword(b.password);
 await limit(d,'new-ip',c.ip,60,HOUR);await mayWrite(d,email,c.ip);
 const hash=await d.hash(password),{results:[known]}=await d.db.prepare('select id,confirmed_at from people where email=?1').bind(email).all<Row>();
 // Somebody who already has an account is not told so to whoever asks: it looks like a new one, without ways in, as today.
 if(known?.confirmed_at)return {...personJson({row:{id:crypto.randomUUID(),email,app_meta:'{"provider":"email","providers":["email"]}',user_meta:JSON.stringify(plainObject(b.data)??{}),created_at:iso(d.now())} as Row,identities:[],factors:[]}),confirmation_sent_at:iso(d.now())};
 let w=known?await whole(d,known.id):null;
 if(!w)w=await create(d,{email,password:hash,confirmed:false,user_meta:{...plainObject(b.data),email,email_verified:false,phone_verified:false},identity:{provider:'email',provider_id:'',data:{...plainObject(b.data),email,email_verified:false,phone_verified:false}}});
 await send(d,w.row.id,'signup',email);
 return personJson(w,{confirmation_sent_at:iso(d.now())});
}
async function enterByMail(d:Deps,b:Body,c:Caller):Promise<Body>{
 const email=goodEmail(b.email);await mayWrite(d,email,c.ip);
 const {results:[p]}=await d.db.prepare(`select id,banned_until from people where email=?1 and ${LEADS}`).bind(email).all<Row>();
 if(p?.banned_until&&p.banned_until>iso(d.now()))throw new No(403,'user_banned','User is banned');
 let id=p?.id;
 if(!id){
  if(b.create_user===false)throw new No(422,'otp_disabled','Signups not allowed for otp');
  await limit(d,'new-ip',c.ip,60,HOUR);
  const data={...plainObject(b.data),email,email_verified:false,phone_verified:false};
  id=(await create(d,{email,password:null,confirmed:false,user_meta:data,identity:{provider:'email',provider_id:'',data}})).row.id;
 }
 await send(d,id,'magiclink',email);return {};
}
async function recover(d:Deps,b:Body,c:Caller):Promise<Body>{
 const email=goodEmail(b.email);await mayWrite(d,email,c.ip);
 const {results:[p]}=await d.db.prepare('select id from people where email=?1').bind(email).all<Row>();
 if(p)await send(d,p.id,'recovery',email);
 return {};
}
async function resend(d:Deps,b:Body,c:Caller):Promise<Body>{
 if(b.type!=='signup'&&b.type!=='email_change')throw new No(400,'validation_failed','Missing one of these types: signup, email_change');
 const email=goodEmail(b.email);await mayWrite(d,email,c.ip);
 const {results:[p]}=await d.db.prepare('select id,confirmed_at from people where email=?1').bind(email).all<Row>();
 if(!p)return {};
 if(b.type==='signup'){if(!p.confirmed_at)await send(d,p.id,'signup',email);return {};}
 const {results:[going]}=await d.db.prepare("select email from codes where user_id=?1 and kind='email_new' and expires_at>?2").bind(p.id,d.now()).all<{email:string}>();
 if(going)await askNewMail(d,p.id,email,going.email);
 return {};
}
async function askNewMail(d:Deps,person:string,from:string|null,next:string){
 if(from)await send(d,person,'email_old',next,{from,next});
 await send(d,person,'email_new',next,{from:from??next,next});
}
const waitingMail=async(d:Deps,person:string)=>{const {results:[n]}=await d.db.prepare("select email from codes where user_id=?1 and kind='email_new' and expires_at>?2").bind(person,d.now()).all<{email:string}>();return n?{new_email:n.email}:{};};

async function proveMail(d:Deps,b:Body,c:Caller):Promise<Body>{
 const kinds=typeof b.type==='string'&&Object.hasOwn(KINDS,b.type)?KINDS[b.type]!:null;if(!kinds)throw new No(400,'validation_failed','Verify requires a verification type');
 const used=b.token_hash!==undefined?await takeLink(d,b.token_hash,kinds):await takeCode(d,goodEmail(b.email),b.token,kinds,c.ip);
 if(used.kind==='email_new'||used.kind==='email_old'){
  // The other half is still waiting: nothing changes until both have answered.
  const {results}=await d.db.prepare("select 1 from codes where user_id=?1 and kind in('email_new','email_old')").bind(used.user_id).all();
  if(results.length)return {msg:'Confirmation link accepted. Please proceed to confirm link sent to the other email',code:200};
  await change(d,used.user_id,{email:used.email,confirm:true});
  return open(d,used.user_id,'otp');
 }
 await confirm(d,used);
 return open(d,used.user_id,'otp');
}

async function changeMe(d:Deps,me:Me,b:Body):Promise<Body>{
 const id=me.row.id,email=typeof b.email==='string'&&b.email?goodEmail(b.email):null,next=email&&email!==me.row.email?email:null,c:Parameters<typeof change>[2]={};
 if(b.app_metadata!==undefined)throw new No(403,'not_admin','User not allowed');
 if(b.data!==undefined)c.user_meta=plainObject(b.data)??{};
 let w=me as Parameters<typeof personJson>[0];
 if(next||b.password){mustBeSure(me);await limit(d,'my-keys',id,20,HOUR);}
 if(b.password){
  const plain=goodPassword(b.password);
  if(me.row.password&&await d.matches(plain,me.row.password))throw new No(422,'same_password','New password should be different from the old password.');
  c.password=await d.hash(plain);
 }
 if(next){const {results}=await d.db.prepare('select 1 from people where email=?1').bind(next).all();if(results.length)throw taken();await mayWrite(d,next,null);}
 if(c.password||c.user_meta)w=await change(d,id,c,me.session.id,c.password?me.row.password:undefined);
 if(next){await d.db.prepare("delete from codes where user_id=?1 and kind in('email_new','email_old')").bind(id).run();await askNewMail(d,id,me.row.email,next);}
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
  return json({...personJson(w),action_link:`${d.site}/auth/callback?token_hash=${link}&type=${kind}`,email_otp:code,hashed_token:link,redirect_to:d.site,verification_type:kind});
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
