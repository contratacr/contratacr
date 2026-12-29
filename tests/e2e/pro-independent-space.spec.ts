import {test,expect,type BrowserContext} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {emptyBusiness} from '../../src/lib/pro/business';
import {gotoOK,expectNoHorizontalOverflow,onAppPageError,proSpaceBack,proGoToSection,proOpenFromHome,proSpaceTitle,PRO_SPACE_HOME_URL} from './helpers';
import {stabilizeLocalProRuntime} from './pro-local-stable-runtime';

// Owner 2026-12-12: ContrataCR Pro is part of Mi panel. The business groups are Mi panel's own groups, every section
// opens inside Mi panel (one header, one menu) and the old /dashboard/pro addresses render Mi panel with the same section.
for(const language of ['es','en'] as const)test(`Business sections inside Mi panel: groups, draft guard, back and access [${language}]`,async({page,browser,baseURL},info)=>{
 test.setTimeout(180000);expect(baseURL).toBe('http://127.0.0.1:3185');expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
 await stabilizeLocalProRuntime(page.context(),baseURL!);
 const owner=await createDisposableAccount({prefix:'pro-space-entry'}),db=regressionAdminClient(),en=language==='en',prefix=en?'/en':'/es';
 const others:BrowserContext[]=[];
 try{
  const account=await db.auth.admin.getUserById(owner.id);
  expect((await db.auth.admin.updateUserById(owner.id,{user_metadata:{...account.data.user!.user_metadata,is_provider:true,role:'professional'}})).error).toBeNull();
  await db.from('profiles').update({is_provider:true,role:'professional'}).eq('id',owner.id).throwOnError();
  await db.from('pro_memberships').insert({user_id:owner.id,status:'active'}).throwOnError();
  await db.from('professionals').insert({profile_id:owner.id,category_id:'desarrollo_web',business_name:'Empresa local Pro',slug:'independent-'+owner.id,whatsapp:'',provincia_id:'al',canton_id:'al-at',verification_status:'pending'}).throwOnError();
  await db.from('pro_workspaces').insert({user_id:owner.id,document:emptyBusiness(),revision:1}).throwOnError();
  const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>page.context().addCookies(cookies.map(c=>({name:c.name,value:c.value,url:baseURL!,sameSite:'Lax' as const})))}});
  expect((await auth.auth.signInWithPassword({email:owner.email,password:owner.password})).error).toBeNull();
  for(const endpoint of ['/api/auth/session-mfa','/api/auth/registration-state'])expect((await page.request.get(endpoint)).status()).toBe(200);
  const writes:string[]=[],errors:string[]=[];
  page.on('request',req=>{const path=new URL(req.url()).pathname;if(req.method()==='POST'&&(path.startsWith('/api/pro/')||path==='/api/quotes'))writes.push(path);});
  onAppPageError(page,message=>errors.push(message));
  await gotoOK(page,prefix+'/dashboard/profesional?tab=home');
  const phone=(page.viewportSize()?.width??1366)<1024;
  // One row opens the business panel: no «ContrataCR Pro» row, no «Inicio de Pro», no «Volver a ContrataCR», no Pro bars.
  // Owner 2026-12-12: Mi panel is production's list plus ONE row «Mi negocio»; no Citas row, no groups in it.
  await expect(page.getByTestId('panel-tab-pro_tools').filter({visible:true})).toHaveText(en?/^My business$/:/^Mi negocio$/);
  await expect(page.getByTestId('panel-tab-pro_agenda')).toHaveCount(0);
  await expect(page.locator('[data-pro-hub-group]').filter({visible:true})).toHaveCount(0);
  await proOpenFromHome(page,en?'Customers':'Clientes',{en});
  await expect(page).toHaveURL(/\/dashboard\/pro\?tab=pro_clients/);
  await expect(proSpaceTitle(page)).toHaveText(en?'Customers':'Clientes');
  await expect(page.locator('[data-independent-pro]')).toHaveCount(1);await expect(page.locator('[data-pro-tab-bar], [data-dashboard-identity-card], [data-testid^="panel-tab-"]')).toHaveCount(0);
  await expect(page.getByText(/Volver a ContrataCR|Back to ContrataCR|Inicio de Pro|Pro home/)).toHaveCount(0);
  await page.getByRole('button',{name:en?'New customer':'Nuevo cliente',exact:true}).click();
  const form=page.getByRole('dialog',{name:en?'New customer':'Nuevo cliente',exact:true});
  await form.getByLabel(en?'Name':'Nombre',{exact:true}).fill('LOCAL UNSAVED PRO DRAFT');
  const path=page.url();
  // Leaving the section with a draft is guarded (the section's row in the column on desktop, «←» on phones).
  await proGoToSection(page,'pro_projects',en?'Projects':'Proyectos',{en,dispatch:true});
  await expect(page).toHaveURL(path);await expect(form).toBeVisible();await expect(form.getByRole('alert')).toContainText(en?'Save or cancel':'Guarde o cancele');
  await form.getByRole('button',{name:en?'Cancel':'Cancelar',exact:true}).click();
  const discard=page.getByRole('dialog').last().getByRole('button',{name:en?'Discard changes':'Descartar cambios',exact:true});await expect(discard).toBeVisible();await discard.click();await expect(form).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({path:info.outputPath('pro-in-panel-'+language+'.png'),fullPage:false});
  // The browser's back returns to the previous screen of the business: the home on a computer, the group's screen on a phone.
  await page.goBack();if(phone){await expect(page).toHaveURL(/\/dashboard\/pro\?(?:.*&)?grupo=sales/);await expect(page.locator('[data-pro-group-screen="sales"]')).toBeVisible();}else await expect(page).toHaveURL(PRO_SPACE_HOME_URL);
  await expect(proSpaceTitle(page)).toHaveText(phone?(en?'Customers and sales':'Clientes y ventas'):(en?'My business':'Mi negocio'));
  // Phones: «←» goes group → «Mi negocio» → the panel list it was opened from (owner 2026-12-12).
  if(phone){await proSpaceBack(page,en);await expect(proSpaceTitle(page)).toHaveText(en?'My business':'Mi negocio');await page.locator('[data-native-back="dashboard-section"], [data-ccr-section-back]').filter({visible:true}).first().click();await expect(page).toHaveURL(/\/dashboard\/profesional(?:\?tab=home)?$/);}
  // Both addresses open the section in the business panel.
  for(const place of ['pro','profesional']){await gotoOK(page,prefix+'/dashboard/'+place+'?tab=pro_clients');await expect(proSpaceTitle(page)).toHaveText(en?'Customers':'Clientes');await expect(page).toHaveURL(/\/dashboard\/pro\?tab=pro_clients/);await expect(page.locator('[data-independent-pro]')).toHaveCount(1);}
  expect(writes).toEqual([]);expect(errors).toEqual([]);
  // Server-side access, including a preserved post-login destination.
  const anon=await browser.newContext({baseURL});others.push(anon);const anonymousPage=await anon.newPage();
  await anonymousPage.goto(prefix+'/dashboard/pro?tab=pro_clients');await expect(anonymousPage).toHaveURL(/\/login\?redirect=/);
  expect(new URL(anonymousPage.url()).searchParams.get('redirect')).toContain('/dashboard/pro?tab=pro_clients');
  await db.from('pro_memberships').update({status:'inactive'}).eq('user_id',owner.id).throwOnError();
  await page.goto(prefix+'/dashboard/pro');await expect(page).toHaveURL(/\/dashboard\/profesional\?tab=home/);
  await db.from('pro_memberships').update({status:'active'}).eq('user_id',owner.id).throwOnError();
  await db.from('profiles').update({is_disabled:true}).eq('id',owner.id).throwOnError();
  await page.goto(prefix+'/dashboard/pro');await expect(page).not.toHaveURL(/\/dashboard\/pro(?:\?|$)/);
 }finally{await page.goto('about:blank').catch(()=>{});await Promise.all(others.map(context=>context.close()));await cleanupDisposableAccount(owner);}
});
