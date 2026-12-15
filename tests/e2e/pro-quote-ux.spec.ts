import { test,expect,type BrowserContext } from 'playwright/test';
import { createServerClient } from '@supabase/ssr';
import { createDisposableAccount,cleanupDisposableAccount } from './disposable-account';
import { regressionAdminClient } from './seed';
import { expectNoHorizontalOverflow ,hideNextDevOverlay,retryInterruptedNavigation,proSpaceUrl} from './helpers';
import { emptyBusiness } from '../../src/lib/pro/business';

test('Pro quote UX: six exact states, filtered recovery and retrying the selected detail',async({page,baseURL},testInfo)=>{hideNextDevOverlay(page);retryInterruptedNavigation(page);
 test.setTimeout(120000);
 expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
 const owner=await createDisposableAccount({prefix:'pro-quote-ux'}),db=regressionAdminClient();
 async function login(context:BrowserContext){const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>{await context.addCookies(cookies.map(c=>({name:c.name,value:c.value,url:baseURL!,sameSite:'Lax' as const})));}}});expect((await auth.auth.signInWithPassword({email:owner.email,password:owner.password})).error).toBeNull();}
 try{
  await db.from('profiles').update({is_provider:true}).eq('id',owner.id).throwOnError();
  await db.from('pro_memberships').insert({user_id:owner.id,status:'active'}).throwOnError();
  const professional=await db.from('professionals').insert({profile_id:owner.id,category_id:'desarrollo_web',business_name:'Negocio UX',slug:'quote-ux-'+owner.id,whatsapp:'',provincia_id:'al',canton_id:'al-at',verification_status:'pending'}).select('id').single().throwOnError();
  const quotes=['sent','withdrawn'].map((status,i)=>({id:crypto.randomUUID(),professional_id:professional.data!.id,client_id:null,client_name:'Cliente UX '+i,client_phone:'',public_code:'quote-ux-'+owner.id+'-'+i,quote_number:i+1,title:'Servicio UX '+i,items:[{description:'Servicio',quantity:1,unit_price:1000}],tax_mode:'exento',subtotal:1000,tax_amount:0,total:1000,status}));
  // 2026-12-12 (owner decision): Mi panel «Cotizaciones» is ALWAYS the classic section, also for Pro members; Pro quotes live in
  // the Pro space (/dashboard/pro?tab=quotes), whose list is the private-estimate sales list. The connected Pro list this spec used
  // to drive inside Mi panel (six-option status select, filtered-search recovery, cursor paging with retry) no longer exists in either
  // place, so those steps were deleted; the Pro space list's filters, search and paging are covered by
  // pro-private-estimate-commercial-list-journey.spec.ts. Kept here: the classic empty state, both lists showing these quotes,
  // the explicit legacy discriminator and retrying a failed detail, now in the Pro space.
  await login(page.context());await page.goto('/es/dashboard/profesional?tab=quotes');await expect(page.getByText('Aún no tiene cotizaciones',{exact:true})).toBeVisible({timeout:60000});await expect(page.locator('[data-pro-sales-workspace]')).toHaveCount(0);
  await db.from('quotes').insert(quotes).throwOnError();
  for(const en of [false,true]){
   // Classic Mi panel list: the customer is the row title and the quote title its subtitle (quotes-section.tsx).
   await page.goto(`/${en?'en':'es'}/dashboard/profesional?tab=quotes`);await expect(page.getByText('Cliente UX 0',{exact:true})).toBeVisible({timeout:60000});await expect(page.getByText('Servicio UX 0',{exact:true})).toBeVisible();await expect(page.locator('[data-pro-sales-workspace]')).toHaveCount(0);
   // Pro space list: the same quotes appear as earlier quotes with link.
   await page.goto(`/${en?'en':'es'}/dashboard/pro?tab=quotes`);const proList=page.locator('[data-private-estimates-workspace]');
   for(const quote of quotes)await expect(proList.locator(`[data-sales-estimate="standard:${quote.id}"]`)).toContainText(quote.title,{timeout:60000});
   await expectNoHorizontalOverflow(page);await page.screenshot({path:testInfo.outputPath(`quotes-simple-${en?'en':'es'}.png`),fullPage:true});
  }
  // A legacy ID may itself be a UUID: the explicit URL discriminator must win.
  const legacy=emptyBusiness();legacy.clients.push({id:'legacy-client',name:'Cliente anterior UX',email:'',phone:'',notes:'',archived:false});legacy.quotes.push({id:quotes[0].id,clientId:'legacy-client',title:'Cotización anterior UUID UX',lines:[{description:'Servicio anterior',quantity:1,price:750,tax:0}],status:'accepted',validUntil:'2026-12-01'});
  legacy.work.push({id:'legacy-appointment',clientId:'legacy-client',client:'Cliente anterior UX',service:'Cita con cotización anterior',stage:'scheduled',start:'2026-11-01T09:00:00-06:00',end:'2026-11-01T10:00:00-06:00',quoteId:quotes[0].id,cancelled:false});
  await db.from('pro_workspaces').insert({user_id:owner.id,document:legacy,revision:1}).throwOnError();
  // From a Mi panel job, «View quote» opens the legacy quote in the Pro space (navigatePro), with legacy=1.
  await page.goto('/en/dashboard/profesional?tab=pro_agenda&cita=legacy-appointment');await expect(page.getByRole('dialog')).toContainText('Cita con cotización anterior');await page.getByRole('button',{name:'View quote',exact:true}).click();await expect(page).toHaveURL(proSpaceUrl('quotes'));await expect(page).toHaveURL(/legacy=1/);await expect(page.getByRole('dialog')).toContainText('Cotización anterior UUID UX',{timeout:60000});await expect(page.getByRole('dialog')).not.toContainText('Servicio UX 0');
  await page.goto('/es/dashboard/pro?tab=quotes&cotizacion='+quotes[0].id+'&legacy=1');await expect(page.getByRole('dialog')).toContainText('Cotización anterior UUID UX',{timeout:60000});await expect(page.getByRole('dialog')).not.toContainText('Servicio UX 0');
  // Only the detail transport is interrupted: authentication and the successful retry use the real local backend.
  let detailRequests=0;
  await page.route('**/api/pro/quotes?*',async route=>{const url=new URL(route.request().url());if(url.searchParams.get('id')===quotes[1].id){detailRequests++;if(detailRequests===1){await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Temporary test failure'})});return;}}await route.continue();});
  await page.goto('/en/dashboard/pro?tab=quotes&cotizacion='+quotes[1].id);
  const failed=page.getByRole('dialog');await expect(failed.getByRole('alert')).toContainText('This quote could not be loaded',{timeout:60000});await failed.getByRole('button',{name:'Retry',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('Servicio UX 1');expect(detailRequests).toBe(2);
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect.poll(()=>new URL(page.url()).searchParams.get('cotizacion')).toBeNull();
  expect((await db.from('quotes').select('id,status').eq('professional_id',professional.data!.id).throwOnError()).data).toEqual(expect.arrayContaining(quotes.map(q=>({id:q.id,status:q.status}))));

 }finally{await page.goto('about:blank');await cleanupDisposableAccount(owner);}
});
