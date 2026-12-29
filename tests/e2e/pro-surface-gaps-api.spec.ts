import {test,expect,type APIRequestContext,type BrowserContext} from 'playwright/test';
import {local,login,origin,proOff} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {dirDb,hideSeededPlaces,postJson,trackPlace,uid} from './pro-dir-fixture';

// API contracts of five route handlers that had no regression owner (LOCAL Pro, directory ON, loopback Supabase).
// Owner of /api/negocio/crear/codigo, /api/negocio/crear/verificar, /api/pro/demo,
// /api/pro/integrations/hacienda-credentials and /api/review-reactions. Nothing here leaves the machine: SMS stays
// off (DIR_CLAIM_SMS_ENABLED unset, as in pro-local-regression.yml), the demo stays off (PRO_DEMO_ENABLED unset), no
// .p12 is ever saved and no external provider is called.
test.afterEach(()=>hideSeededPlaces());
const randomIp=()=>`10.${Math.floor(Math.random()*250)}.${Math.floor(Math.random()*250)}.${Math.floor(Math.random()*250)}`;
const bodyOf=async(r:{status:()=>number;json:()=>Promise<unknown>})=>({status:r.status(),body:await r.json().catch(()=>null) as Record<string,unknown>|null});

test('«Crear mi negocio» paso 2: phone code refused while SMS is off; verify gates origin, session, format and the owner draft',async({context,browser},info)=>{
 test.setTimeout(180000);local(info.project.use.baseURL);
 const db=dirDb();
 await context.setExtraHTTPHeaders({'x-forwarded-for':randomIp()});
 // Signed out: codigo checks origin first, then the SMS switch (before the session); verificar answers 401.
 const guest=await browser.newContext({baseURL:origin,extraHTTPHeaders:{'x-forwarded-for':randomIp()}});
 try{
  const foreign=await bodyOf(await guest.request.post(origin+'/api/negocio/crear/codigo',{headers:{Origin:'https://evil.example','content-type':'application/json'},data:{placeId:uid()}}));
  expect([foreign.status,foreign.body?.reason]).toEqual([403,'origin']);
  const anonCode=await postJson(guest,'/api/negocio/crear/codigo',{placeId:uid()});
  expect([anonCode.status,anonCode.body?.reason]).toEqual([400,'claim_sms_disabled']);
  const noOrigin=await bodyOf(await guest.request.post(origin+'/api/negocio/crear/verificar',{headers:{'content-type':'application/json'},data:{placeId:uid(),code:'123456'}}));
  expect([noOrigin.status,noOrigin.body?.reason]).toEqual([403,'origin']);
  const anonVerify=await postJson(guest,'/api/negocio/crear/verificar',{placeId:uid(),code:'123456'});
  expect([anonVerify.status,anonVerify.body?.reason]).toEqual([401,'login']);
 }finally{await guest.close();}

 const user=await createDisposableAccount({prefix:'gap-owner-create'});
 try{
  await login(context,user);
  // A real draft owned by this person (same API as /registro/empresa; "No es ninguno" answered up front).
  const tag=uid().slice(0,8);
  const created=await postJson(context,'/api/negocio/crear',{actionId:uid(),ignoreDuplicates:true,place:{vertical:'restaurant',name:`Soda Verificación ${tag}`,adminArea1:'Heredia',adminArea2:'Heredia',phone:'22601111'}});
  expect(created.status,JSON.stringify(created.body)).toBe(200);
  const placeId=String(created.body?.placeId);trackPlace(placeId,uid());
  expect(created.body?.status).toBe('pending_verification');
  // Even for the person's own draft, no code is generated or sent while SMS is off.
  const code=await postJson(context,'/api/negocio/crear/codigo',{placeId});
  expect([code.status,code.body?.reason]).toEqual([400,'claim_sms_disabled']);
  expect(code.body?.devCode).toBeUndefined();
  // verificar: strict body (6 digits, uuid, no extra keys), unknown place, and no code ever sent for this draft.
  for(const bad of [{placeId,code:'12345'},{placeId,code:'abcdef'},{placeId:'no-uuid',code:'123456'},{placeId,code:'123456',extra:1}]){
   const r=await postJson(context,'/api/negocio/crear/verificar',bad);expect([r.status,r.body?.reason],JSON.stringify(bad)).toEqual([400,'code_format']);
  }
  const unknown=await postJson(context,'/api/negocio/crear/verificar',{placeId:uid(),code:'123456'});
  expect([unknown.status,unknown.body?.reason]).toEqual([404,'not_found']);
  const noCode=await postJson(context,'/api/negocio/crear/verificar',{placeId,code:'123456'});
  expect([noCode.status,noCode.body?.reason]).toEqual([400,'claim_no_code_sent']);
  // Nothing was published by a guess.
  expect((await db.from('dir_places').select('status').eq('id',placeId).single().throwOnError()).data!.status).toBe('draft');
 }finally{await cleanupDisposableAccount(user);}
});

test('Pro demo route: answers 404 for entering and leaving while PRO_DEMO_ENABLED is off and never signs anyone in',async({context},info)=>{
 test.setTimeout(90000);local(info.project.use.baseURL);
 const req:APIRequestContext=context.request;
 const forms:Record<string,string>[]=[{accion:'entrar'},{accion:'salir'},{accion:'entrar',destino:'/dashboard/pro',idioma:'en'}];
 for(const form of forms){
  for(const headers of [{Origin:origin},{Origin:'https://evil.example'},{} as Record<string,string>]){
   const r=await req.post(origin+'/api/pro/demo',{form,headers,maxRedirects:0,timeout:45000});
   expect(r.status(),JSON.stringify({form,headers})).toBe(404);
   expect(await r.json()).toEqual({error:'No disponible'});
   expect(r.headers()['cache-control']).toContain('no-store');
   // The real safety property: no Supabase session cookie is ever written.
   expect(r.headersArray().filter(h=>h.name.toLowerCase()==='set-cookie'&&/sb-[^=]*-auth-token/.test(h.value))).toEqual([]);
  }
 }
 expect((await context.cookies(origin)).filter(c=>/^sb-.*-auth-token/.test(c.name))).toEqual([]);
 // Only POST exists (Next answers 405 for other methods; the Pro-off mirror stops it at the middleware with 404).
 expect((await req.get(origin+'/api/pro/demo',{maxRedirects:0,timeout:45000})).status()).toBe(proOff?404:405);
});

/** Pro owner (membership, professional row, workspace). `email` replaces the @contratacr.test address before sign-in. */
async function proOwner(context:BrowserContext,prefix:string,email?:string){
 const owner=await createDisposableAccount({prefix}),db=dirDb();
 try{
  const current=await db.auth.admin.getUserById(owner.id);
  expect((await db.auth.admin.updateUserById(owner.id,{...(email?{email,email_confirm:true}:{}),user_metadata:{...current.data.user!.user_metadata,is_provider:true,role:'professional'}})).error).toBeNull();
  const account={...owner,email:email??owner.email};
  await db.from('profiles').update({is_provider:true,role:'professional',...(email?{email}:{})}).eq('id',owner.id).throwOnError();
  await db.from('pro_memberships').insert({user_id:owner.id,status:'active'}).throwOnError();
  await db.from('professionals').insert({profile_id:owner.id,category_id:'desarrollo_web',business_name:'Gaps '+owner.id.slice(0,8),slug:'gap-'+owner.id,whatsapp:'',provincia_id:'al',canton_id:'al-at',verification_status:'pending',is_banned:false,is_available:true}).throwOnError();
  await login(context,account);
  for(const endpoint of ['/api/auth/session-mfa','/api/auth/registration-state',...(proOff?[]:['/api/pro/access'])])expect((await context.request.get(origin+endpoint,{timeout:45000})).status()).toBe(200);
  return account;
 }catch(error){await cleanupDisposableAccount(owner);throw error;}
}
const HACIENDA='/api/pro/integrations/hacienda-credentials';
// Zod-valid shape; the bytes are not a real .p12 (never reaches the parser in these tests).
const saveBody=()=>({action:'save',actionId:uid(),environment:'sandbox',username:'cpf-01-0000-0000@stag.comprobanteselectronicos.go.cr',password:'x',pin:'1234',p12Base64:'A'.repeat(200)});

test('Hacienda credentials: status only for the owner, strict writes, and «Próximamente» for a real (non-internal) account',async({context,browser},info)=>{
 test.setTimeout(180000);local(info.project.use.baseURL);
 if(proOff){expect((await context.request.get(origin+HACIENDA)).status()).toBe(404);return;}
 const guest=await browser.newContext({baseURL:origin});
 try{expect((await guest.request.get(origin+HACIENDA,{timeout:45000})).status()).toBe(401);}finally{await guest.close();}
 let tester:DisposableAccount|undefined;
 try{
  // Internal tester (@contratacr.test): the real screens.
  tester=await proOwner(context,'gap-hacienda-tester');
  const req=context.request,h={Origin:origin,'X-Pro-Expected-Actor':tester.id};
  const status=await bodyOf(await req.get(origin+HACIENDA,{headers:h,timeout:45000}));
  expect(status.status,JSON.stringify(status.body)).toBe(200);
  expect(status.body?.credentials).toEqual({sandbox:null,production:null});
  expect(typeof status.body?.keyConfigured).toBe('boolean');expect(typeof status.body?.productionAllowed).toBe('boolean');
  expect(JSON.stringify(status.body)).not.toMatch(/password|"pin"|p12/i);
  expect((await req.get(origin+HACIENDA+'?x=1',{headers:h,timeout:45000})).status()).toBe(400);
  expect((await req.get(origin+HACIENDA,{headers:{...h,'X-Pro-Expected-Actor':uid()},timeout:45000})).status()).toBe(403);
  expect((await req.post(origin+HACIENDA,{headers:{'X-Pro-Expected-Actor':tester.id,'content-type':'application/json'},data:saveBody(),timeout:45000})).status()).toBe(403);
  for(const bad of [{...saveBody(),environment:'staging'},{...saveBody(),p12Base64:'short'},{...saveBody(),extra:true},{action:'delete',environment:'sandbox'}]){
   const r=await bodyOf(await req.post(origin+HACIENDA,{headers:{...h,'content-type':'application/json'},data:bad,timeout:45000}));
   expect([r.status,r.body?.reason],JSON.stringify(bad)).toEqual([400,'invalid']);
  }
  // Removing is idempotent and returns the status view.
  const removed=await bodyOf(await req.post(origin+HACIENDA,{headers:{...h,'content-type':'application/json'},data:{action:'delete',actionId:uid(),environment:'sandbox'},timeout:45000}));
  expect([removed.status,removed.body?.credentials]).toEqual([200,{sandbox:null,production:null}]);
 }finally{await cleanupDisposableAccount(tester);}

 // A real business account (not @contratacr.test): reading and removing stay allowed; saving is «Próximamente».
 const realContext=await browser.newContext({baseURL:origin});
 let real:DisposableAccount|undefined;
 try{
  real=await proOwner(realContext,'gap-hacienda-real',`gap-hacienda-${uid().slice(0,12)}@example.test`);
  const req=realContext.request,h={Origin:origin,'X-Pro-Expected-Actor':real.id,'content-type':'application/json'};
  expect((await req.get(origin+HACIENDA,{headers:{'X-Pro-Expected-Actor':real.id},timeout:45000})).status()).toBe(200);
  const soon=await bodyOf(await req.post(origin+HACIENDA,{headers:h,data:saveBody(),timeout:45000}));
  expect([soon.status,soon.body?.reason]).toEqual([409,'coming_soon']);
  expect(String(soon.body?.error)).toContain('no está disponible');
  const removed=await bodyOf(await req.post(origin+HACIENDA,{headers:h,data:{action:'delete',actionId:uid(),environment:'production'},timeout:45000}));
  expect([removed.status,removed.body?.credentials]).toEqual([200,{sandbox:null,production:null}]);
 }finally{await cleanupDisposableAccount(real);await realContext.close();}
});

test('Review reactions: counts are public, toggling needs a session, never on one\'s own review or profile',async({context,browser},info)=>{
 test.setTimeout(180000);local(info.project.use.baseURL);
 const db=dirDb();
 await context.setExtraHTTPHeaders({'x-forwarded-for':randomIp()});
 let pro:DisposableAccount|undefined,reactor:DisposableAccount|undefined;
 try{
  pro=await createDisposableAccount({prefix:'gap-react-pro',professional:true});reactor=await createDisposableAccount({prefix:'gap-react-user'});
  const insert=async(row:Record<string,unknown>)=>(await db.from('reviews').insert({professional_id:pro!.professionalId!,moderation_status:'published',rating:5,...row}).select('id').single().throwOnError()).data!.id as string;
  const review=await insert({client_id:null,comment:'Muy buen trabajo.',client_name_snapshot:'Laura Gómez'});
  const own=await insert({client_id:reactor.id,comment:'Trabajo puntual.'});
  const get=(req:APIRequestContext,query:string)=>req.get(origin+'/api/review-reactions?'+query,{timeout:45000}).then(bodyOf);

  // GET: kind and ids are validated; unknown ids are simply absent.
  for(const q of ['kind=lugar&ids='+review,'kind=pro','kind=pro&ids=no-uuid'])expect((await get(context.request,q)).status,q).toBe(400);
  expect(await get(context.request,'kind=pro&ids='+uid())).toEqual({status:200,body:{reactions:{}}});

  const guest=await browser.newContext({baseURL:origin,extraHTTPHeaders:{'x-forwarded-for':randomIp()}});
  try{
   const counts=await get(guest.request,'kind=pro&ids='+review);
   expect(counts).toEqual({status:200,body:{reactions:{[review]:{gracias:0,me_encanta:0,uy:0,mine:[]}}}});
   const foreign=await bodyOf(await guest.request.post(origin+'/api/review-reactions',{headers:{Origin:'https://evil.example','content-type':'application/json'},data:{kind:'pro',reviewId:review,reaction:'gracias',on:true}}));
   expect([foreign.status,foreign.body?.reason]).toEqual([403,'origin']);
   // The body is validated before the session: a bad body is 400 even signed out, a good one 401.
   expect((await postJson(guest,'/api/review-reactions',{kind:'pro',reviewId:review,reaction:'wow',on:true})).status).toBe(400);
   const anon=await postJson(guest,'/api/review-reactions',{kind:'pro',reviewId:review,reaction:'gracias',on:true});
   expect([anon.status,anon.body?.reason]).toEqual([401,'reaction_login']);
  }finally{await guest.close();}

  await login(context,reactor);
  for(const bad of [{kind:'pro',reviewId:review,reaction:'gracias'},{kind:'pro',reviewId:review,reaction:'gracias',on:true,extra:1},{kind:'perfil',reviewId:review,reaction:'gracias',on:true}])
   expect((await postJson(context,'/api/review-reactions',bad)).status,JSON.stringify(bad)).toBe(400);
  const on=await postJson(context,'/api/review-reactions',{kind:'pro',reviewId:review,reaction:'gracias',on:true});
  expect(on).toEqual({status:200,body:{reviewId:review,reaction:'gracias',count:1,mine:true}});
  // Idempotent: the same reaction twice still counts once.
  expect((await postJson(context,'/api/review-reactions',{kind:'pro',reviewId:review,reaction:'gracias',on:true})).body?.count).toBe(1);
  expect((await get(context.request,'kind=pro&ids='+review)).body).toEqual({reactions:{[review]:{gracias:1,me_encanta:0,uy:0,mine:['gracias']}}});
  const off=await postJson(context,'/api/review-reactions',{kind:'pro',reviewId:review,reaction:'gracias',on:false});
  expect(off).toEqual({status:200,body:{reviewId:review,reaction:'gracias',count:0,mine:false}});
  const mine=await postJson(context,'/api/review-reactions',{kind:'pro',reviewId:own,reaction:'me_encanta',on:true});
  expect([mine.status,mine.body?.reason]).toEqual([403,'reaction_own']);
  const missing=await postJson(context,'/api/review-reactions',{kind:'pro',reviewId:uid(),reaction:'uy',on:true});
  expect([missing.status,missing.body?.reason]).toEqual([404,'not_found']);

  // The professional cannot react on their own profile.
  const proContext=await browser.newContext({baseURL:origin,extraHTTPHeaders:{'x-forwarded-for':randomIp()}});
  try{
   await login(proContext,pro);
   const self=await postJson(proContext,'/api/review-reactions',{kind:'pro',reviewId:review,reaction:'uy',on:true});
   expect([self.status,self.body?.reason]).toEqual([403,'reaction_self']);
  }finally{await proContext.close();}
  expect((await db.from('review_reactions').select('reaction').eq('review_id',review).throwOnError()).data).toEqual([]);
 }finally{await cleanupDisposableAccount(reactor);await cleanupDisposableAccount(pro);}
});
