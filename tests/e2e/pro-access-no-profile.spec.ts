import {test,expect,type Page,type Route} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {emptyBusiness} from '../../src/lib/pro/business';

/**
 * An account with Pro access and no public profile opens «Mi negocio» with the first answer about its record. It used to
 * wait for four more tries of that same question (2.8 s of skeleton). The other half: without access it never enters.
 */
async function account(page:Page,baseURL:string,access:boolean){
 expect(baseURL).toMatch(/^http:\/\/(?:127\.0\.0\.1|localhost):3185\/?$/);expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
 const owner=await createDisposableAccount({prefix:'pro-no-profile'}),db=regressionAdminClient();
 try{
  const user=(await db.auth.admin.getUserById(owner.id)).data.user!;expect((await db.auth.admin.updateUserById(owner.id,{user_metadata:{...user.user_metadata,role:'professional',is_provider:true}})).error).toBeNull();
  await db.from('profiles').update({role:'professional',is_provider:true}).eq('id',owner.id).throwOnError();
  if(access){await db.from('pro_memberships').insert({user_id:owner.id,status:'active'}).throwOnError();await db.from('pro_workspaces').insert({user_id:owner.id,document:emptyBusiness(),revision:1}).throwOnError();}
  expect((await db.from('professionals').select('id').eq('profile_id',owner.id).throwOnError()).data).toEqual([]);
  const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>page.context().addCookies(cookies.map(cookie=>({name:cookie.name,value:cookie.value,url:baseURL,sameSite:'Lax' as const})))}});
  expect((await auth.auth.signInWithPassword({email:owner.email,password:owner.password})).error).toBeNull();
  for(const path of ['/api/auth/session-mfa','/api/auth/registration-state'])expect((await page.request.get(path)).status()).toBe(200);
  return owner;
 }catch(error){await cleanupDisposableAccount(owner);throw error;}
}
// The whole record: alone, or in one request with the account row (campos=cuenta, my-account.ts). The bar's summary is not it.
const record=(url:URL)=>url.pathname==='/api/me/professional'&&[null,'cuenta'].includes(url.searchParams.get('campos'));
// The menu of the business: the rows of the home on a phone, the column on a computer (2026-12-29).
const groups='[data-pro-hub-group], [data-negocio-lateral] [data-pro-menu-group]';

test('With access and no public profile, Mi negocio opens with the first answer about the record',async({page,baseURL})=>{
 test.setTimeout(90000);const owner=await account(page,baseURL!,true);let release=()=>{};const held=new Promise<void>(resolve=>{release=resolve;});let answers=0;
 try{
  // Only the first question is answered: a screen that needs a second one would keep its skeleton.
  await page.route(record,async route=>{const first=answers===0;answers+=1;if(!first)await held;await route.continue().catch(()=>{});});
  await page.goto('/dashboard/profesional?tab=pro_tools');
  // The panel itself: on a phone the menu alone is painted before any answer (pro-menu-first-paint.spec.ts).
  await expect(page.locator('[data-pro-tools]').filter({visible:true}).first()).toBeVisible();await expect(page.locator(groups).filter({visible:true}).first()).toBeVisible();
  expect(answers).toBeGreaterThan(0);expect(new URL(page.url()).searchParams.get('tab')).toBe('pro_tools');
  // Past the time of the old retries it stays there and does not ask for the record again.
  const asked=answers;await page.waitForTimeout(3500);expect(answers).toBe(asked);
  await expect(page.locator(groups).filter({visible:true}).first()).toBeVisible();await expect(page).not.toHaveURL(/registro/);
 }finally{release();await page.unrouteAll({behavior:'ignoreErrors'});await cleanupDisposableAccount(owner);}
});

test('The menu preference is asked for together with the access and shows nothing before the access is confirmed',async({page,baseURL})=>{
 test.setTimeout(90000);const owner=await account(page,baseURL!,true);const waiting:Route[]=[];let open=false;
 try{
  await page.route('**/api/pro/access',async route=>{if(open)return route.continue();waiting.push(route);});
  const preference=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/pro/field-flow'&&response.request().method()==='GET');
  await page.goto('/dashboard/profesional?tab=pro_tools');expect((await preference).status()).toBe(200);
  expect(waiting.length).toBeGreaterThan(0);await page.waitForTimeout(1000);
  await expect(page.locator(groups)).toHaveCount(0);await expect(page.locator('[data-pro-tools]')).toHaveCount(0);
  open=true;for(const route of waiting)await route.continue().catch(()=>{});
  await expect(page.locator(groups).filter({visible:true}).first()).toBeVisible();
 }finally{await page.unrouteAll({behavior:'ignoreErrors'});await cleanupDisposableAccount(owner);}
});

test('Without access and without a public profile, Mi negocio never opens and the account goes to finish its registration',async({page,baseURL})=>{
 test.setTimeout(90000);const owner=await account(page,baseURL!,false);
 try{
  for(const path of ['/api/pro/access','/api/pro/field-flow'])expect([403,404]).toContain((await page.request.get(path)).status());
  // Remembers any business screen painted at any moment, even for one frame.
  await page.addInitScript(()=>{const look=()=>{if(document.querySelector('[data-pro-tools],[data-pro-hub-group],[data-pro-workspace]'))sessionStorage.setItem('business-seen','1');};new MutationObserver(look).observe(document,{childList:true,subtree:true});});
  let asked=0;page.on('request',request=>{if(record(new URL(request.url())))asked+=1;});
  await page.goto('/dashboard/profesional?tab=pro_tools');await expect(page).toHaveURL(/\/registro\/profesional/,{timeout:30000});
  expect(asked).toBeGreaterThanOrEqual(4);expect(await page.evaluate(()=>sessionStorage.getItem('business-seen'))).toBeNull();
 }finally{await cleanupDisposableAccount(owner);}
});
