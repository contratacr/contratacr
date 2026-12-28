import {base64Url,fromBase64Url} from './llaves';
import {readIdToken,whoseAccount,type Claims} from './proveedor';
import {LEADS,No,iso,type Deps,type Social} from './base';
import {claim,create,link,type Identity} from './personas';
import type {Me} from './fichas';

// Google and Apple. Two ways: the page or the phone already has what the provider signed (enterWith), or the browser goes there and comes back (start, back, exchange).

const TRIP_MS=10*60_000,GRANT_MS=5*60_000;
const fact=(c:Record<string,unknown>,k:string)=>typeof c[k]==='string'&&c[k]?c[k] as string:null;

/** Whose account it is, made or joined if it has to be. `mine`: somebody who is inside and adds this way in. */
export async function enterWith(d:Deps,provider:string,c:Claims,said:Record<string,unknown>,mine:string|null):Promise<string>{
 const name=fact(said,'full_name')??fact(said,'name'),photo=fact(said,'picture'),email=c.email;
 const identity:Identity={provider,provider_id:c.sub,data:{iss:fact(said,'iss'),sub:c.sub,provider_id:c.sub,...(email?{email,email_verified:c.verified}:{}),phone_verified:false,...(name?{name,full_name:name}:{}),...(photo?{picture:photo,avatar_url:photo}:{})}};
 for(let turn=0;turn<2;turn++){
  const w=await whoseAccount(d.db,provider,c,d.now());
  if(mine){
   if(w.how==='known'&&w.person===mine)return mine;
   if(w.how==='known'||(w.how==='refused'&&w.why==='user_banned'))throw new No(422,'identity_already_exists','Identity is already linked to another user');
   // The e-mail of the provider may be of a third account: this way in goes to whoever is inside, never to that one.
   await link(d,mine,email,identity);return mine;
  }
  if(w.how==='refused')throw w.why==='user_banned'?new No(403,'user_banned','User is banned'):new No(422,'email_exists','A user with this email address has already been registered');
  try{
   if(w.how==='known'){await d.db.prepare(`update identities set data=?3,last_sign_in_at=?4 where provider=?1 and provider_id=?2 and ${LEADS}`).bind(provider,c.sub,JSON.stringify(identity.data),iso(d.now())).run();return w.person;}
   if(w.how==='link'){await link(d,w.person,email,identity);return w.person;}
   if(w.how==='claim'){await claim(d,w.person,email!,identity);return w.person;}
   if(!email||!c.verified)throw new No(422,'provider_email_needs_verification','The provider did not confirm an email');
   return (await create(d,{email,password:null,confirmed:true,user_meta:identity.data,identity})).row.id;
  }catch(e){if(turn||!(e instanceof No)||!['email_exists','identity_already_exists'].includes(e.why))throw e;/* the same person, twice at once: look again */}
 }
 throw new No(409,'conflict','The account is changing');
}

export async function fromIdToken(d:Deps,body:Record<string,unknown>,mine:string|null):Promise<string>{
 const name=String(body.provider??''),p=await d.social(name),token=body.id_token;
 if(!p)throw new No(400,'provider_disabled',`Provider (issuer "${name}") is not enabled`);
 const c=typeof token==='string'&&token.length<8192?await readIdToken(token,p,typeof body.nonce==='string'&&body.nonce?body.nonce:null,d.now()):null;
 if(!c)throw new No(400,'bad_oauth_callback','Bad ID token');
 return enterWith(d,name,c,JSON.parse(new TextDecoder().decode(fromBase64Url((token as string).split('.')[1]!))) as Record<string,unknown>,mine);
}

/** Where to leave somebody who comes back: only this site's own door. */
export function goodReturn(d:Deps,to:string|null):string{
 try{const u=new URL(to??'');if([d.site,...d.origins].includes(u.origin)&&/^\/(?:(?:es|en)\/)?auth\/callback$/.test(u.pathname)&&!u.username)return u.href;}catch{/* not an address */}
 return `${d.site}/auth/callback`;
}
/** The address of the provider. `mine`: whoever is inside and adds it. */
export async function start(d:Deps,q:URLSearchParams,mine:Me|null):Promise<string>{
 const name=q.get('provider')??'',p=await d.social(name),challenge=q.get('code_challenge')??'';
 if(!p)throw new No(400,'validation_failed','Unsupported provider: provider is not enabled');
 // Without it, whoever stole the way back would be inside.
 if(!/^[A-Za-z0-9_-]{43}$/.test(challenge)||q.get('code_challenge_method')?.toLowerCase()!=='s256')throw new No(400,'validation_failed','PKCE with S256 is required');
 const state=d.keys.fresh(),nonce=d.keys.fresh();
 const {results}=await d.db.prepare(`insert into flows(k,provider,redirect_to,challenge,nonce,link_user,link_session,expires_at) select ?1,?2,?3,?4,?5,?6,?7,?8 where ${LEADS} returning k`).bind(await d.keys.seal(`state:${state}`),name,goodReturn(d,q.get('redirect_to')),challenge,nonce,mine?.row.id??null,mine?.session.id??null,d.now()+TRIP_MS).all();
 if(!results.length)throw new No(503,'unexpected_failure','Accounts are not here');
 const u=new URL(p.authorize);
 for(const [k,v] of Object.entries({client_id:p.client,redirect_uri:`${d.here}/callback`,response_type:'code',scope:p.scope,state,nonce,...(name==='apple'?{response_mode:'form_post'}:{prompt:'select_account'})}))u.searchParams.set(k,v);
 return u.href;
}
/** The provider sends the person back. Always an address: with a code for the browser that started, or with what went wrong. */
export async function back(d:Deps,q:URLSearchParams):Promise<string>{
 const {results:[f]}=await d.db.prepare(`delete from flows where k=?1 and expires_at>?2 and ${LEADS} returning provider,redirect_to,challenge,nonce,link_user,link_session`).bind(await d.keys.seal(`state:${q.get('state')??''}`),d.now()).all<{provider:string;redirect_to:string;challenge:string;nonce:string;link_user:string|null;link_session:string|null}>();
 const to=new URL(f?.redirect_to??goodReturn(d,null));
 const no=(why:string,code:string)=>{to.searchParams.set('error',why);to.searchParams.set('error_code',code);to.searchParams.set('error_description',why);return to.href;};
 if(!f)return no('invalid_request','bad_oauth_state');
 const code=q.get('code');if(!code)return no(q.get('error')==='access_denied'||q.get('error')==='user_cancelled_authorize'?'access_denied':'server_error','bad_oauth_callback');
 try{
  const p=await d.social(f.provider);if(!p)return no('server_error','provider_disabled');
  const token=await idToken(d,p,code),c=token?await readIdToken(token,p,f.nonce,d.now()):null;if(!c)return no('server_error','bad_oauth_callback');
  const said=JSON.parse(new TextDecoder().decode(fromBase64Url(token!.split('.')[1]!))) as Record<string,unknown>;
  // Apple says the name only the first time, and beside the token.
  try{const n=(JSON.parse(q.get('user')??'{}') as {name?:{firstName?:string;lastName?:string}}).name;if(n)said.full_name=`${n.firstName??''} ${n.lastName??''}`.trim().slice(0,120);}catch{/* nothing said */}
  // Adding it to an account waits for the browser that asked (exchange): whoever is here may be somebody else.
  const wait:Waiting|null=f.link_user?{provider:f.provider,claims:c,said,session:f.link_session!}:null;
  const person=f.link_user??await enterWith(d,f.provider,c,said,null),pass=d.keys.fresh();
  await d.db.prepare('insert into grants(k,user_id,challenge,link,expires_at) values(?1,?2,?3,?4,?5)').bind(await d.keys.seal(`grant:${pass}`),person,f.challenge,wait&&JSON.stringify(wait),d.now()+GRANT_MS).run();
  to.searchParams.set('code',pass);return to.href;
 }catch(e){return no('server_error',e instanceof No?e.why:'unexpected_failure');}
}
async function idToken(d:Deps,p:Social,code:string):Promise<string|null>{
 const r=await d.fetcher(p.token,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},signal:AbortSignal.timeout(8_000),
  body:new URLSearchParams({grant_type:'authorization_code',code,client_id:p.client,client_secret:await p.secret(d.now()),redirect_uri:`${d.here}/callback`}).toString()});
 const said=r.ok?await r.json() as {id_token?:unknown}:null;return typeof said?.id_token==='string'?said.id_token:null;
}
type Waiting={provider:string;claims:Claims;said:Record<string,unknown>;session:string};
/** Only the browser that started has what the challenge was made from. Whatever happens, the code served once.
 * A way in is added here, and only to the session that asked for it, which must be the one that this browser still has (`me`). */
export async function exchange(d:Deps,body:Record<string,unknown>,me:()=>Promise<Me>):Promise<{person:string;/** The session goes on: nobody signed in. */session:string|null}>{
 const code=typeof body.auth_code==='string'?body.auth_code:'',proof=typeof body.code_verifier==='string'?body.code_verifier:'';
 const {results:[g]}=await d.db.prepare(`delete from grants where k=?1 and ${LEADS} returning user_id,challenge,link,expires_at`).bind(await d.keys.seal(`grant:${code}`)).all<{user_id:string;challenge:string;link:string|null;expires_at:number}>();
 if(!g)throw new No(404,'flow_state_not_found','invalid flow state, no valid flow state found');
 if(g.expires_at<=d.now())throw new No(403,'flow_state_expired','invalid flow state, flow state has expired');
 if(base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(proof))))!==g.challenge)throw new No(403,'bad_code_verifier','code challenge does not match previously saved code verifier');
 if(!g.link)return {person:g.user_id,session:null};
 const w=JSON.parse(g.link) as Waiting,who=await me();
 if(who.row.id!==g.user_id||who.session.id!==w.session)throw new No(403,'session_not_found','The session that asked for this is not the one that came back');
 if(who.enrolled&&who.level!=='aal2')throw new No(403,'insufficient_aal','AAL2 session is required');
 await enterWith(d,w.provider,w.claims,w.said,g.user_id);
 return {person:g.user_id,session:w.session};
}
