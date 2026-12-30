import {test,expect} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {emptyBusiness} from '../../src/lib/pro/business';
import {crTodayISO} from '../../src/lib/time-cr';
import {gotoOK,PRO_SPACE_HOME_URL,proSpaceUrl,proSpaceBack,proOpenPhoneMenu} from './helpers';

for(const language of ['es','en'] as const)test(`panel sections open at top after scrolling; the list returns to the height it was left at [${language}]`,async({page,baseURL},testInfo)=>{
 test.skip((page.viewportSize()?.width ?? 1366)>=1024,'Mobile header contract; desktop brand covered separately.');
 test.setTimeout(180000);expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
 // A compact phone viewport makes Tools genuinely scrollable before activation (2026-12-11: a Pro group screen has
 // 4 rows at least, 2026-12-29; 360 px keeps it scrollable).
 await page.setViewportSize({width:page.viewportSize()!.width,height:360});
 const owner=await createDisposableAccount({prefix:'pro-home-summary'}),db=regressionAdminClient();
 try{
  await db.from('profiles').update({is_provider:true,role:'professional'}).eq('id',owner.id).throwOnError();await db.from('pro_memberships').insert({user_id:owner.id,status:'active'}).throwOnError();
  await db.from('professionals').insert({profile_id:owner.id,category_id:'redes_internet',business_name:'Resumen local',slug:'home-'+owner.id,whatsapp:'',provincia_id:'al',canton_id:'al-al',verification_status:'pending',is_banned:false}).throwOnError();
  const account=await db.auth.admin.getUserById(owner.id);expect((await db.auth.admin.updateUserById(owner.id,{user_metadata:{...account.data.user!.user_metadata,is_provider:true,role:'professional'}})).error).toBeNull();
  const day=crTodayISO(),workspaceDocument=emptyBusiness();workspaceDocument.clients=[{id:'home-client',name:'Cliente del resumen',email:'',phone:'',notes:'Conservar',archived:false}];workspaceDocument.work=[{id:'home-work',clientId:'home-client',client:'Cliente del resumen',service:'Servicio de hoy',stage:'scheduled',start:day+'T09:00:00-06:00',end:day+'T10:00:00-06:00',cancelled:false}];await db.from('pro_workspaces').insert({user_id:owner.id,document:workspaceDocument,revision:1}).throwOnError();
  const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>{await page.context().addCookies(cookies.map(c=>({name:c.name,value:c.value,url:baseURL!,sameSite:'Lax' as const})));}}});expect((await auth.auth.signInWithPassword({email:owner.email,password:owner.password})).error).toBeNull();
  for(const endpoint of ['/api/auth/session-mfa','/api/auth/registration-state'])expect((await page.request.get(endpoint,{timeout:45000})).status()).toBe(200);
  // «Solicitudes» is ONE row for a professional (received_requests; it holds the ones sent too), so there is no sent_projects row.
  for(const tab of ['pro_tools','jobs','offers','profile','received_requests','pro_agenda','quotes','pro_clients','pro_inventory','pro_expenses','pro_payments','pro_reports','statistics']) {
   await gotoOK(page,`/${language}/dashboard/profesional?tab=home&mode=offer`);
   await expect(page.getByTestId('panel-tab-pro_tools').filter({visible:true})).toBeVisible();
   const nested=['pro_agenda','quotes','pro_clients','pro_inventory','pro_expenses','pro_payments','pro_reports'].includes(tab);
   // 2026-12-11: «Herramientas en el panel» — ContrataCR Pro is one Mi panel row that enters Pro directly; its sections
   // live inside it; the screen of a group lists its sections as rows.
   const tools=page.locator('[data-pro-tools]'),group=['pro_agenda','quotes','pro_clients'].includes(tab)?'sales':tab==='pro_inventory'?'business':'money';
   if(nested){
    // A tap before hydration is a no-op on a slow runner, so tap again until Pro Inicio shows its groups.
    await expect(async()=>{if(!await tools.isVisible())await page.getByTestId('panel-tab-pro_tools').filter({visible:true}).click({timeout:5000});await expect(tools).toBeVisible({timeout:8000});}).toPass({timeout:60000});
    await expect(page).toHaveURL(PRO_SPACE_HOME_URL);
    // The rows of a group are on its own screen, by its address (2026-12-29: the home lists none).
    await gotoOK(page,`/${language}/dashboard/pro?tab=pro_tools&grupo=${group}`);
    await expect(page.locator(`[data-pro-group-screen="${group}"]`)).toBeVisible({timeout:30000});
   }
   const link=nested?tools.getByRole('button',{name:({pro_reports:language==='en'?'My business statistics':'Estadísticas de mi negocio',pro_agenda:language==='en'?'Appointments':'Citas',quotes:language==='en'?'Quotes':'Cotizaciones',pro_clients:language==='en'?'Customers':'Clientes',pro_inventory:language==='en'?'Products and services':'Productos y servicios',pro_expenses:language==='en'?'Expenses':'Gastos',pro_payments:language==='en'?'Payments':'Pagos',statistics:language==='en'?'Statistics':'Estadísticas'} as Record<string,string>)[tab],exact:true}):page.getByTestId('panel-tab-'+tab).filter({visible:true});
   await expect(link).toBeVisible();
   await page.evaluate(()=>{window.dispatchEvent(new Event('touchmove'));window.scrollTo({top:750,behavior:'instant'});document.querySelector('main')?.scrollTo({top:750,behavior:'instant'});});
   await expect.poll(()=>page.evaluate(()=>Math.max(window.scrollY,document.querySelector('main')?.scrollTop??0))).toBeGreaterThan(0);
   // The height the list is left at: Mi panel's list comes back to it (owner 2026-12-23, 76c83884).
   const alturaAlSalir=await page.evaluate(()=>Math.max(window.scrollY,document.querySelector('main')?.scrollTop??0));
   // Activate while scrolled; pointer click would first scroll the link into view.
   await link.dispatchEvent('click');
   // ContrataCR Pro opens the independent space (/dashboard/pro, own header): its
   // sections live at /dashboard/pro?tab=… and go back with the phone header «←» (section → group → Pro Inicio).
   const independent=tab==='pro_tools'||nested;
   await expect(page).toHaveURL(tab==='pro_tools'?PRO_SPACE_HOME_URL:nested?proSpaceUrl(tab):new RegExp('tab='+tab+'(?:&|$)'));
   await expect.poll(()=>page.evaluate(()=>Math.max(window.scrollY,window.document.querySelector('main')?.scrollTop??0))).toBeLessThanOrEqual(1);
   // The row-to-header movement (html[data-ccr-vt]) takes the pointer while it runs: a person taps «←» after it ends.
   await expect(page.locator('html[data-ccr-vt]')).toHaveCount(0,{timeout:15000});
   if(tab==='pro_tools')await (await proOpenPhoneMenu(page)).locator('[data-negocio-salir]').click();else if(independent)await proSpaceBack(page,language==='en');else{await expect(page.locator('[data-ccr-section-back]').filter({visible:true})).toBeVisible();await page.locator('[data-ccr-section-back]').filter({visible:true}).click();}
   await expect(page).toHaveURL(nested?PRO_SPACE_HOME_URL:/tab=home(?:&|$)/);
   // Back on «Mi negocio» (a screen, not the list) the page starts at the top; back on Mi panel's list it is at the
   // same height it was left at, and it stays there (no late jump to the top).
   const altura=()=>page.evaluate(()=>Math.max(window.scrollY,document.querySelector('main')?.scrollTop??0));
   // «Mi negocio» is another main section since it is a panel of its own (secciones-principales.ts): leaving it opens Mi panel at its top.
   if(nested||tab==='pro_tools')await expect.poll(altura).toBeLessThanOrEqual(1);
   else{await expect.poll(altura).toBeGreaterThanOrEqual(alturaAlSalir-2);expect(await altura()).toBeLessThanOrEqual(alturaAlSalir+2);await page.waitForTimeout(400);expect(Math.abs(await altura()-alturaAlSalir)).toBeLessThanOrEqual(2);}
  }
  await page.screenshot({path:testInfo.outputPath('panel-after-return-'+language+'.png')});
  expect((await db.from('pro_workspaces').select('document,revision').eq('user_id',owner.id).single().throwOnError()).data).toEqual({document:workspaceDocument,revision:1});
  expect((await db.from('notifications').select('id').eq('user_id',owner.id).throwOnError()).data).toEqual([]);
 }finally{await page.goto('about:blank');await cleanupDisposableAccount(owner);}
});
