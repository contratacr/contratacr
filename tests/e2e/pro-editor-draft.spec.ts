import {test,expect,type BrowserContext} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {emptyBusiness} from '../../src/lib/pro/business';
import {expectNoHorizontalOverflow,gotoOK} from './helpers';

test('Pro editor: saved identity, account-scoped recovery and confirmed quote verification without duplicates',async({page,baseURL},testInfo)=>{
 test.setTimeout(180000);
 expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
 const owner=await createDisposableAccount({prefix:'pro-draft-owner'}),other=await createDisposableAccount({prefix:'pro-draft-other'}),db=regressionAdminClient();
 async function login(context:BrowserContext,account:typeof owner){const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>{await context.addCookies(cookies.map(c=>({name:c.name,value:c.value,url:baseURL!,sameSite:'Lax' as const})));}}});expect((await auth.auth.signInWithPassword({email:account.email,password:account.password})).error).toBeNull();}
 try{
  for(const account of [owner,other]){
   const current=await db.auth.admin.getUserById(account.id);expect(current.error).toBeNull();expect((await db.auth.admin.updateUserById(account.id,{user_metadata:{...current.data.user!.user_metadata,role:'professional',is_provider:true}})).error).toBeNull();
   await db.from('profiles').update({is_provider:true,role:'professional'}).eq('id',account.id).throwOnError();
   await db.from('pro_memberships').insert({user_id:account.id,status:'active'}).throwOnError();
   await db.from('professionals').insert({profile_id:account.id,category_id:'desarrollo_web',business_name:'Borradores locales',slug:'draft-'+account.id,whatsapp:'',provincia_id:'al',canton_id:'al-at',verification_status:'pending'}).throwOnError();
  }
  const doc=emptyBusiness();doc.clients=[{id:'identified',name:'Cliente identificación guardada',identification:'101230456',email:'',phone:'',notes:'Preservar',archived:false},{id:'no-id',name:'Cliente sin identificación',email:'',phone:'',notes:'Preservar',archived:false}];
  await db.from('pro_workspaces').insert({user_id:owner.id,document:doc,revision:1}).throwOnError();
  // 2026-12-12 (owner decision): Mi panel «Cotizaciones» is always the classic section and the Pro «quote with link» editor is retired
  // (/api/pro/quote-create, «Cliente guardado», its ccr:pro:quote-draft / direct-quote-write recovery and the pro_quote_links it wrote).
  // The Pro quote editor now lives in the Pro space as a private estimate, so this spec checks the same promises there: the saved
  // customer from cliente=…, switching customers through the saved-customer search, an account-scoped local draft that survives a
  // reload, and no external identity lookup or quote write. The retired editor's cédula formatting, «Comprobar guardado» ACK
  // recovery, quotes/pro_quote_links rows and «Discard draft» assertions were deleted (nothing in the product reaches them anymore).
  let identityLookups=0;const retiredWrites:string[]=[];
  await page.route('**/api/cedula/**',route=>{identityLookups++;return route.fulfill({status:503,json:{error:'No external lookup allowed in this test'}});});
  page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()!=='POST')return;if(['/api/pro/quote-create','/api/quotes','/api/pro/quote-link'].includes(path))retiredWrites.push(path);});
  // A dirty private draft guards unload; accept only that prompt so reloads, account switches and cleanup never hang.
  page.on('dialog',dialog=>void (dialog.type()==='beforeunload'?dialog.accept():dialog.dismiss()).catch(()=>{}));
  await login(page.context(),owner);
  await gotoOK(page,'/es/dashboard/pro?'+new URLSearchParams({tab:'quotes',nueva:'1',cliente:'identified'}));
  await expect(page).toHaveURL(/nuevaEstimacion=/,{timeout:60000});await expect(page).toHaveURL(/cotizacionCliente=identified/);await expect(page).not.toHaveURL(/[?&]nueva=1/);
  const editor=page.locator('[data-private-estimate-editor]'),form=editor.locator('[data-private-estimate-form]');await expect(editor).toBeVisible({timeout:90000});
  const customer=form.getByRole('combobox',{name:'Cliente',exact:true});await expect(customer).toHaveValue('identified');await expect(form).toContainText('Cliente identificación guardada');
  await form.getByLabel('Buscar clientes guardados',{exact:true}).fill('sin identificación');await customer.selectOption('no-id');await expect(customer).toHaveValue('no-id');await expect(form).toContainText('Cliente sin identificación');
  await form.getByLabel('Buscar clientes guardados',{exact:true}).fill('identificación guardada');await customer.selectOption('identified');await expect(customer).toHaveValue('identified');await expect(form).toContainText('Cliente identificación guardada');
  const title=form.getByLabel('Servicio o título',{exact:true}),line=form.locator('[data-private-estimate-line]').first();
  await title.fill('Servicio que no debe perderse');await line.getByLabel('Descripción',{exact:true}).fill('Alcance que no debe perderse');await line.getByLabel('Precio unitario',{exact:true}).fill('2000');
  const plannedId=new URL(page.url()).searchParams.get('nuevaEstimacion')!;expect(plannedId).toMatch(/^[a-f0-9-]{36}$/);
  const draftKey=(actor:string)=>'ccr:pro:private-estimate-draft:v1:'+actor+':'+plannedId;
  const storedDraft=(actor:string)=>page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)||'null')?.draft??null,draftKey(actor));
  await expect.poll(async()=>(await storedDraft(owner.id))?.title).toBe('Servicio que no debe perderse');expect(await storedDraft(owner.id)).toMatchObject({clientId:'identified',lines:[{description:'Alcance que no debe perderse',price:'2000'}]});
  await page.reload();await expect(editor).toBeVisible({timeout:90000});await expect(title).toHaveValue('Servicio que no debe perderse');await expect(line.getByLabel('Descripción',{exact:true})).toHaveValue('Alcance que no debe perderse');await expect(customer).toHaveValue('identified');
  expect(identityLookups).toBe(0);expect(retiredWrites).toEqual([]);
  await expectNoHorizontalOverflow(page);await page.screenshot({path:testInfo.outputPath('quote-recovered-draft.png'),fullPage:true});
  // Another account in the same tab never sees the first account's draft, even for the same address.
  await page.context().clearCookies();await login(page.context(),other);await gotoOK(page,'/en/dashboard/pro?'+new URLSearchParams({tab:'quotes',nuevaEstimacion:plannedId}));
  await expect(editor).toBeVisible({timeout:90000});const otherTitle=form.getByLabel('Service or title',{exact:true});await expect(otherTitle).toHaveValue('');await expect(editor).not.toContainText('Servicio que no debe perderse');
  await otherTitle.fill('Draft to discard');await expect.poll(async()=>(await storedDraft(other.id))?.title).toBe('Draft to discard');
  await page.locator('[data-private-estimate-actions]').getByRole('button',{name:'Cancel',exact:true}).click();await page.getByRole('button',{name:'Discard changes',exact:true}).click();await expect(editor).toHaveCount(0);
  await expect.poll(()=>new URL(page.url()).searchParams.get('nuevaEstimacion')).toBeNull();expect(await storedDraft(other.id)).toBeNull();
  expect(identityLookups).toBe(0);expect(retiredWrites).toEqual([]);
  expect((await db.from('pro_clients').select('id,notes,identification').eq('user_id',owner.id).order('id').throwOnError()).data).toEqual([{id:'identified',notes:'Preservar',identification:'101230456'},{id:'no-id',notes:'Preservar',identification:null}]);
 }finally{await page.goto('about:blank');await cleanupDisposableAccount(owner);await cleanupDisposableAccount(other);}
});
