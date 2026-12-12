import {test,expect} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {emptyBusiness} from '../../src/lib/pro/business';
import {crTodayISO} from '../../src/lib/time-cr';
import {gotoOK} from './helpers';

for(const language of ['es','en'] as const)test(`home omits summary even with work and keeps agenda accessible [${language}]`,async({page,baseURL},testInfo)=>{
 test.setTimeout(150000);expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
 const owner=await createDisposableAccount({prefix:'pro-home-summary'}),db=regressionAdminClient();
 try{
  await db.from('profiles').update({is_provider:true,role:'professional'}).eq('id',owner.id).throwOnError();await db.from('pro_memberships').insert({user_id:owner.id,status:'active'}).throwOnError();
  await db.from('professionals').insert({profile_id:owner.id,category_id:'redes_internet',business_name:'Resumen local',slug:'home-'+owner.id,whatsapp:'',provincia_id:'al',canton_id:'al-al',verification_status:'pending',is_banned:false}).throwOnError();
  const account=await db.auth.admin.getUserById(owner.id);expect((await db.auth.admin.updateUserById(owner.id,{user_metadata:{...account.data.user!.user_metadata,is_provider:true}})).error).toBeNull();
  const day=crTodayISO(),document=emptyBusiness();document.clients=[{id:'home-client',name:'Cliente del resumen',email:'',phone:'',notes:'Conservar',archived:false}];document.work=[{id:'home-work',clientId:'home-client',client:'Cliente del resumen',service:'Servicio de hoy',stage:'scheduled',start:day+'T09:00:00-06:00',end:day+'T10:00:00-06:00',cancelled:false}];await db.from('pro_workspaces').insert({user_id:owner.id,document,revision:1}).throwOnError();
  const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>{await page.context().addCookies(cookies.map(c=>({name:c.name,value:c.value,url:baseURL!,sameSite:'Lax' as const})));}}});expect((await auth.auth.signInWithPassword({email:owner.email,password:owner.password})).error).toBeNull();
  for(const endpoint of ['/api/auth/session-mfa','/api/auth/registration-state'])expect((await page.request.get(endpoint,{timeout:45000})).status()).toBe(200);
  const reads:string[]=[];page.on('request',r=>{if(r.method()==='GET'&&/\/api\/pro\/(agenda|appointment-requests)\?/.test(r.url()))reads.push(r.url());});
  const prefix=language==='en'?'/en':'',home=prefix+'/dashboard/profesional?tab=home';
  await gotoOK(page,home);await expect(page.locator('[data-dashboard-identity-card]')).toBeVisible();
  await expect(page.getByTestId('panel-tab-pro_agenda').filter({visible:true})).toBeVisible();
  // 2026-12-11 «Pantallas con sesión: computadora igual que el teléfono»: from 1024 px Mi panel has no «Inicio» and
  // ?tab=home opens Citas, so the agenda read there is the section itself (not a home summary). The phone keeps the
  // home list with no summary and no agenda/request reads.
  const desktop=(page.viewportSize()?.width??0)>=1024;
  await expect(page.locator('[data-pro-day]')).toHaveCount(0);
  // The home summary (ProDay) reads /api/pro/agenda with only day, month and mode; the Citas section adds after= and q=.
  if(desktop){await expect(page).toHaveURL(/[?&]tab=pro_agenda(?:&|$)/);expect(reads.filter(url=>/\/api\/pro\/agenda\?/.test(url)&&!new URL(url).searchParams.has('after'))).toEqual([]);}
  else expect(reads).toEqual([]);
  await page.screenshot({path:testInfo.outputPath('home-without-summary-'+language+'.png')});
  await page.getByTestId('panel-tab-pro_agenda').filter({visible:true}).click();
  await page.getByRole('combobox',{name:language==='en'?'Show appointments':'Mostrar citas'}).selectOption('confirmed');await expect(page.getByRole('button',{name:/Servicio de hoy/}).and(page.locator('button:not([aria-haspopup])'))).toBeVisible();
  await gotoOK(page,home);await expect(page.locator('[data-dashboard-identity-card]')).toBeVisible();await expect(page.locator('[data-pro-day]')).toHaveCount(0);
  expect((await db.from('pro_workspaces').select('document,revision').eq('user_id',owner.id).single().throwOnError()).data).toEqual({document,revision:1});
  expect((await db.from('notifications').select('id').eq('user_id',owner.id).throwOnError()).data).toEqual([]);
 }finally{await page.goto('about:blank');await cleanupDisposableAccount(owner);}
});
