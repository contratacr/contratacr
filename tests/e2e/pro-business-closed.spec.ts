import {test,expect,type Page} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {completeAdminMfa} from './admin-mfa-helper';
import {regressionAdminClient} from './seed';

/**
 * «Mi negocio» written by hand in Mi panel. Without access it is the normal Mi panel: no name, no notice, no jump between
 * screens, and «atrás» does not come back to the old address. An administrator keeps opening it.
 * With PRO_ACCESS=admins (test and production) the server decides, so the name is not painted even for one frame; with
 * PRO_ACCESS=all (the local suite) the panel learns it from /api/pro/access and the wait keeps the section's title.
 */
const byServer=process.env.PRO_ACCESS==='admins';
const SECTIONS=['pro_tools','pro_clients','pro_tasks','pro_billing','pro','pro_tools&grupo=sales'];
async function enter(page:Page,baseURL:string,kind:'client'|'professional'|'admin'){
 expect(baseURL).toMatch(/^http:\/\/(?:127\.0\.0\.1|localhost):3185\/?$/);expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
 const owner=await createDisposableAccount({prefix:'business-closed',admin:kind==='admin'}),db=regressionAdminClient();
 try{
  if(kind==='professional'){
   const user=(await db.auth.admin.getUserById(owner.id)).data.user!;expect((await db.auth.admin.updateUserById(owner.id,{user_metadata:{...user.user_metadata,role:'professional',is_provider:true}})).error).toBeNull();
   await db.from('profiles').update({role:'professional',is_provider:true}).eq('id',owner.id).throwOnError();
   await db.from('professionals').insert({profile_id:owner.id,category_id:'desarrollo_web',business_name:'Panel normal',slug:'closed-'+owner.id,whatsapp:'',provincia_id:'al',canton_id:'al-at',verification_status:'pending'}).throwOnError();
   // Turned off by hand: without any row the first visit would give it the free membership (proLaunchGrant).
   await db.from('pro_memberships').insert({user_id:owner.id,status:'inactive'}).throwOnError();
  }
  const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>page.context().addCookies(cookies.map(cookie=>({name:cookie.name,value:cookie.value,url:baseURL,sameSite:'Lax' as const})))}});
  expect((await auth.auth.signInWithPassword({email:owner.email,password:owner.password})).error).toBeNull();
  if(kind==='admin'){await page.goto('/admin');await completeAdminMfa(page,owner.email);}
  return owner;
 }catch(error){await cleanupDisposableAccount(owner);throw error;}
}

for(const kind of ['client','professional'] as const)test(`Without access, a business address is the normal Mi panel [${kind}]`,async({page,baseURL})=>{
 test.setTimeout(150000);const owner=await enter(page,baseURL!,kind);
 try{
  // Everything painted at any moment, even for one frame: business content, the notice, and the open section of Mi panel.
  await page.addInitScript(()=>{
   const seen:string[]=[],sections:string[]=[];Object.assign(window,{__seen:seen,__sections:sections});
   const look=()=>{
    const text=document.body?.innerText??'';
    for(const [name,found] of [['business',!!document.querySelector('[data-pro-tools],[data-pro-hub-group],[data-pro-workspace]')],['notice',/Estas herramientas no están disponibles|These tools aren't available/.test(text)],['name',/^(?:Mi negocio|My business)$/m.test(text)]] as const)if(found&&!seen.includes(name))seen.push(name);
    const open=document.querySelector<HTMLElement>('[data-dashboard-current]')?.dataset.dashboardCurrent;if(open&&sections.at(-1)!==open)sections.push(open);
    requestAnimationFrame(look);};requestAnimationFrame(look);
  });
  const phone=(page.viewportSize()?.width??0)<1024,first=kind==='client'?'sent_projects':'received_requests';
  for(const prefix of ['','/en'])for(const section of SECTIONS){
   await page.goto(prefix+'/dashboard/profesional?tab=saved');await expect(page.locator('[data-dashboard-current="saved"]')).toBeVisible();
   await page.goto(prefix+'/dashboard/profesional?tab='+section);
   await expect.poll(()=>{const url=new URL(page.url());return url.pathname+url.search;}).toBe(prefix+'/dashboard/profesional');
   await expect(page.getByTestId('panel-tab-'+first).filter({visible:true}).first()).toBeVisible();
   await expect(page.locator('[data-dashboard-current]')).toHaveAttribute('data-dashboard-current',phone?'home':first);
   await page.waitForTimeout(400);
   const {seen,sections}=await page.evaluate(()=>{const log=window as never as {__seen:string[];__sections:string[]};return {seen:log.__seen,sections:log.__sections};});
   expect(seen.filter(item=>byServer||item!=='name'),prefix+section).toEqual([]);
   if(byServer)expect(new Set(sections).size,prefix+section+' '+sections.join(' > ')).toBeLessThanOrEqual(phone?1:2);
   expect(await page.locator('body').innerText()).not.toMatch(/^(?:Mi negocio|My business)$/m);
   await page.goBack();await expect(page.locator('[data-dashboard-current="saved"]')).toBeVisible();expect(new URL(page.url()).searchParams.get('tab')).toBe('saved');
  }
  // The old client address, and the free quotes under their old name: they are not «Mi negocio».
  await page.goto('/dashboard/cliente?tab=pro_tools');await expect(page.locator('[data-dashboard-current="sent_projects"]')).toBeVisible();
  if(kind==='professional'){await page.goto('/dashboard/profesional?tab=pro_quotes');await expect(page.locator('[data-dashboard-current="quotes"]')).toBeVisible();}
 }finally{await cleanupDisposableAccount(owner);}
});

test('An administrator with access keeps opening «Mi negocio» from the same addresses',async({page,baseURL})=>{
 test.setTimeout(150000);const owner=await enter(page,baseURL!,'admin');
 try{
  for(const prefix of ['','/en'])for(const path of ['/dashboard/profesional?tab=pro_tools','/dashboard/pro?tab=pro_tools']){
   await page.goto(prefix+path);await expect(page.locator('[data-pro-tools]').filter({visible:true}).first()).toBeVisible();await expect(page.locator('[data-negocio-lateral] [data-pro-menu-group="sales"], [data-pro-tools] [data-pro-hub-group="sales"]').filter({visible:true}).first()).toBeVisible();
   await page.waitForTimeout(800);const url=new URL(page.url());expect(url.searchParams.get('tab')).toBe('pro_tools');/* Both addresses end in the business panel (2026-12-29). */expect(url.pathname).toBe(prefix+'/dashboard/pro');
  }
 }finally{await cleanupDisposableAccount(owner);}
});
