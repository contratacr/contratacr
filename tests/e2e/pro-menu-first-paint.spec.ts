import {test,expect,type Page,type Route} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {emptyBusiness} from '../../src/lib/pro/business';

/**
 * The bar of a phone and the first actions of the home are fixed, so the page brings them already drawn: it does not wait for the session, the record, the
 * access probe or the code of the panel. The server checks the access before writing it, so nobody else ever receives it.
 */
const address='/dashboard/pro?tab=pro_tools',firstOnes='[data-pro-start-button="quote"], [data-barra-negocio-opcion]',homeInHtml=/<button[^>]*data-pro-start-button="quote"/;
/** The bar is of the downloaded app (owner 2026-12-30); a phone browser has the ☰ of the header instead. */
async function asApp(page:Page,baseURL:string){await page.context().addCookies([{name:'ccr_platform',value:'native',url:baseURL}]);await page.addInitScript(()=>localStorage.setItem('ccr:native-first-run-onboarding:v12','1'));}
async function account(page:Page,baseURL:string,access:boolean){
 expect(baseURL).toMatch(/^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/?$/);expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
 const owner=await createDisposableAccount({prefix:'pro-first-paint'}),db=regressionAdminClient();
 try{
  const user=(await db.auth.admin.getUserById(owner.id)).data.user!;expect((await db.auth.admin.updateUserById(owner.id,{user_metadata:{...user.user_metadata,role:'professional',is_provider:true}})).error).toBeNull();
  await db.from('profiles').update({role:'professional',is_provider:true}).eq('id',owner.id).throwOnError();
  await db.from('professionals').insert({profile_id:owner.id,category_id:'desarrollo_web',business_name:'Menú en la primera pintura',slug:'first-paint-'+owner.id,whatsapp:'',provincia_id:'al',canton_id:'al-at',verification_status:'pending'}).throwOnError();
  // Pro turned off for the account: without any row, the first visit gives a professional its free membership (proLaunchGrant).
  if(!access)await db.from('pro_memberships').insert({user_id:owner.id,status:'inactive'}).throwOnError();
  if(access){await db.from('pro_memberships').insert({user_id:owner.id,status:'active'}).throwOnError();await db.from('pro_workspaces').insert({user_id:owner.id,document:emptyBusiness(),revision:1}).throwOnError();}
  const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>page.context().addCookies(cookies.map(cookie=>({name:cookie.name,value:cookie.value,url:baseURL,sameSite:'Lax' as const})))}});
  expect((await auth.auth.signInWithPassword({email:owner.email,password:owner.password})).error).toBeNull();
  for(const path of ['/api/auth/session-mfa','/api/auth/registration-state'])expect((await page.request.get(path)).status()).toBe(200);
  return owner;
 }catch(error){await cleanupDisposableAccount(owner);throw error;}
}

test('Only an account with access receives the menu in the page',async({page,browser,baseURL})=>{
 test.setTimeout(90000);const allowed=await account(page,baseURL!,true),other=await browser.newContext({baseURL:baseURL!}),otherPage=await other.newPage();let denied:Awaited<ReturnType<typeof account>>|undefined;
 try{
  const mine=await page.request.get(address);expect(mine.status()).toBe(200);expect(await mine.text()).toMatch(homeInHtml);
  // Any other section brings the frame with its menu, and none of the actions of the home (2026-12-29).
  const section=await (await page.request.get('/dashboard/pro?tab=pro_clients')).text();expect(section).not.toMatch(homeInHtml);expect(section).toContain('data-pro-menu-group="sales"');
  const signedOut=await otherPage.request.get(address);expect(signedOut.url()).toContain('/login');expect(await signedOut.text()).not.toMatch(/data-pro-start-button|data-pro-menu-group|data-negocio-panel/);
  denied=await account(otherPage,baseURL!,false);
  expect(await (await otherPage.request.get(address)).text()).not.toMatch(/data-pro-start-button|data-pro-menu-group|data-negocio-panel/);
  // In a browser too: it lands on Mi panel and no row of the business is painted on the way.
  await otherPage.addInitScript(()=>{new MutationObserver(()=>{if(document.querySelector('[data-pro-start-button],[data-pro-tools],[data-negocio-panel]'))sessionStorage.setItem('business-seen','1');}).observe(document,{childList:true,subtree:true});});
  await otherPage.goto(address);await expect(otherPage).toHaveURL(/\/dashboard\/profesional/);await otherPage.waitForTimeout(1500);expect(await otherPage.evaluate(()=>sessionStorage.getItem('business-seen'))).toBeNull();
 }finally{await other.close();if(denied)await cleanupDisposableAccount(denied);await cleanupDisposableAccount(allowed);}
});

test('The menu is there before any answer, works at once and does not move or blink when the panel arrives',async({page,baseURL})=>{
 test.skip((page.viewportSize()?.width??0)>=1024,'On a computer the menu is the column (pro-panel-aparte.spec.ts).');
 test.setTimeout(90000);const owner=await account(page,baseURL!,true),held:Route[]=[];let open=false;
 const release=async()=>{open=true;for(const route of held.splice(0))await route.continue().catch(()=>{});};
 try{
  await asApp(page,baseURL!);
  await page.route(url=>['/api/pro/access','/api/me/professional','/api/pro/field-flow'].includes(url.pathname),async route=>{if(open)return route.continue().catch(()=>{});held.push(route);});
  // From the first paint on, every frame has the menu.
  await page.addInitScript(()=>{const state=window as Window&{__menu?:{seen:boolean;lost:number}};state.__menu={seen:false,lost:0};const look=()=>{const shown=[...document.querySelectorAll('[data-pro-start-button="quote"]')].some(row=>row.getClientRects().length>0);if(shown)state.__menu!.seen=true;else if(state.__menu!.seen)state.__menu!.lost+=1;requestAnimationFrame(look);};requestAnimationFrame(look);});
  await page.goto(address);const first=page.locator('[data-pro-start-button="quote"]').filter({visible:true}),bar=page.locator('[data-barra-negocio]');
  await expect(first).toBeVisible();await expect(bar).toBeVisible();await expect.poll(()=>held.length).toBeGreaterThan(0);
  await page.waitForLoadState('load');await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(700);
  const before=(await first.boundingBox())!,rows=await page.locator(firstOnes).filter({visible:true}).allInnerTexts();
  await release();await expect(page.locator('[data-pro-tools]')).toBeVisible();await page.waitForTimeout(700);
  const after=(await first.boundingBox())!;expect(await page.locator(firstOnes).filter({visible:true}).allInnerTexts()).toEqual(rows);
  for(const side of ['x','y','width','height'] as const)expect(Math.abs(after[side]-before[side]),side+' of the first row').toBeLessThanOrEqual(1);
  expect((await page.evaluate(()=>(window as Window&{__menu?:{lost:number}}).__menu!.lost))).toBe(0);
 }finally{await release();await page.unrouteAll({behavior:'ignoreErrors'});await cleanupDisposableAccount(owner);}
});

test('The bar tapped before the panel arrives opens its section',async({page,baseURL})=>{
 test.skip((page.viewportSize()?.width??0)>=1024,'On a computer the menu is the column (pro-panel-aparte.spec.ts).');
 test.setTimeout(90000);const owner=await account(page,baseURL!,true),held:Route[]=[];let open=false;
 const release=async()=>{open=true;for(const route of held.splice(0))await route.continue().catch(()=>{});};
 try{
  await asApp(page,baseURL!);
  await page.route(url=>['/api/pro/access','/api/me/professional'].includes(url.pathname),async route=>{if(open)return route.continue().catch(()=>{});held.push(route);});
  await page.goto(address);await expect.poll(()=>held.length).toBeGreaterThan(0);
  await page.locator('[data-barra-negocio-opcion="customers"]').click();await expect(page).toHaveURL(/tab=pro_clients/);
  await release();await expect(page.locator('[data-pro-kept="pro_clients"]')).toHaveCount(1);
 }finally{await release();await page.unrouteAll({behavior:'ignoreErrors'});await cleanupDisposableAccount(owner);}
});
