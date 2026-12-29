import {test,expect,type BrowserContext,type Page} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {ownerFixture,local,login,origin,shot} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';

// A member of a business sees and saves the records of THAT business (Clientes was empty with «Los datos cambiaron», 2026-12-29: the
// screens compared the owner's id with the person's own), and only them: another account, or one that left, gets nothing.
const PRIVATE='Dato privado del negocio';
test.beforeEach(({},info)=>{local(info.project.use.baseURL);test.setTimeout(900000);});
const cookie=(context:BrowserContext,owner:string)=>context.addCookies([{name:'ccr_pro_ws',value:owner,url:origin,httpOnly:true,sameSite:'Lax' as const}]);
/** The local development server drops an idle connection now and then: only that is asked again. */
const again=async<T,>(ask:()=>Promise<T>):Promise<T>=>{for(let i=0;;i++)try{return await ask();}catch(error){if(i>3||!/ECONNRESET|socket hang up/.test(String(error)))throw error;}};
const visibleErrors=(page:Page)=>page.evaluate(()=>[...document.querySelectorAll<HTMLElement>('[role="alert"]')].filter(node=>node.getClientRects().length>0&&node.id!=='__next-route-announcer__'&&!!node.innerText.trim()).map(node=>node.innerText.trim().slice(0,160)));

async function world(context:BrowserContext){
 const id=randomBytes(3).toString('hex'),f=await ownerFixture(context,'miembro'+id,document=>{document.clients[0]!.notes=PRIVATE;document.products=[{id:'p-'+id,sku:'P-'+id,name:'Pintura del negocio '+id,stock:5,minimum:1,cost:100,price:200,archived:false,itemType:'product'}];});
 const ctx=(await f.db.rpc('pro_private_estimate_context',{p_actor:f.owner.id,p_client:f.clientId,p_kind:null,p_id:null}).throwOnError()).data as {client:{id:string};clientFingerprint:string;source:unknown;issuer:Record<string,unknown>},estimateId=crypto.randomUUID();
 await f.db.rpc('pro_private_estimate_mutate',{p_actor:f.owner.id,p_input:{action:'save',actionId:crypto.randomUUID(),estimateId,revision:0,clientId:ctx.client.id,refreshClient:false,clientFingerprint:ctx.clientFingerprint,source:ctx.source,issuer:{...ctx.issuer,issuerName:'Negocio '+id},title:'Cotización del negocio '+id,notes:'',currency:'CRC',validUntil:null,lines:[{id:crypto.randomUUID(),description:'Pintura',unit:'m²',qtyMilli:1000,unitPriceCents:100000,discountBps:0,taxBps:1300,catalogProductId:null}]}}).throwOnError();
 return {...f,id,estimateId};
}
async function person(browser:import('playwright/test').Browser,provider=false){
 const account=await createDisposableAccount({prefix:'biz-member'}),context=await browser.newContext({baseURL:origin,viewport:{width:1280,height:900}});
 if(provider){const db=regressionAdminClient();await db.from('profiles').update({is_provider:true,role:'professional'}).eq('id',account.id).throwOnError();await db.from('pro_memberships').insert({user_id:account.id,status:'active'}).throwOnError();}
 await login(context,account);return {account,context};
}

test('a member works with the customers, products, quotes and projects of the business',async({context,browser})=>{
 const f=await world(context),people:DisposableAccount[]=[],contexts:BrowserContext[]=[];
 try{
  const m=await person(browser);people.push(m.account);contexts.push(m.context);
  await f.db.from('pro_company_members').insert({owner_id:f.owner.id,member_user_id:m.account.id,member_name:'Persona del equipo',member_email:m.account.email,role:'admin'}).throwOnError();await cookie(m.context,f.owner.id);
  const page=await m.context.newPage(),open=async(tab:string)=>{await page.goto(`${origin}/es/dashboard/pro?tab=${tab}`,{timeout:180000});await expect(page.locator(`[data-pro-kept="${tab}"]`)).toHaveCount(1,{timeout:90000});};
  const body=page.locator('.dashboard-section-content');
  await open('pro_clients');await expect(body).toContainText('Cliente ronda miembro'+f.id,{timeout:60000});expect(await visibleErrors(page)).toEqual([]);await shot(page,'miembro-clientes','1280');
  // A new customer is saved in the business, confirmed on screen, and not in the person's own account.
  await page.getByRole('button',{name:'Nuevo cliente',exact:true}).click();const form=page.getByRole('dialog',{name:'Nuevo cliente',exact:true});await form.getByLabel('Nombre',{exact:true}).fill('Cliente del miembro '+f.id);
  await form.getByRole('button',{name:/^Guardar/}).first().click();await expect(form).toHaveCount(0,{timeout:60000});await expect(body).toContainText('Cliente del miembro '+f.id,{timeout:60000});expect(await visibleErrors(page)).toEqual([]);
  const saved=(await f.db.from('pro_clients').select('user_id').eq('name','Cliente del miembro '+f.id).throwOnError()).data;expect(saved).toEqual([{user_id:f.owner.id}]);
  expect(await page.evaluate(()=>Object.keys(localStorage).filter(key=>/client-write/.test(key))),'nothing left to confirm').toEqual([]);
  await open('pro_inventory');await expect(body).toContainText('Pintura del negocio '+f.id,{timeout:60000});expect(await visibleErrors(page)).toEqual([]);await shot(page,'miembro-productos','1280');
  await open('pro_estimates');await expect(body).toContainText('Cotización del negocio '+f.id,{timeout:60000});await body.getByText('Cotización del negocio '+f.id).first().click();
  await expect(page.getByRole('dialog').filter({hasText:'Pintura'}).last()).toBeVisible({timeout:60000});expect(await visibleErrors(page)).toEqual([]);await shot(page,'miembro-cotizacion','1280');
  // A project created by the member is of the business.
  await open('pro_projects');await page.getByRole('button',{name:'Crear proyecto'}).filter({visible:true}).first().click();const create=page.locator('[data-project-create]');await expect(create).toBeVisible();
  const picker=create.getByRole('combobox').first();await picker.click();await page.getByRole('option').filter({hasText:'Cliente ronda miembro'+f.id}).first().click({timeout:30000});
  await create.locator('[name="service"]').fill('Proyecto del miembro '+f.id);await page.getByRole('dialog').filter({has:create}).getByRole('button',{name:'Crear proyecto',exact:true}).click();await expect(page.locator('[data-job-gate="open"]')).toBeVisible({timeout:90000});await expect(page.locator('[data-panel-section-title]').filter({visible:true})).toHaveText('Proyecto del miembro '+f.id);
  await page.goto(`${origin}/es/dashboard/pro/trabajo/${f.workId}/updates`,{timeout:180000});await expect(page.locator('[data-daily-logs]')).toBeVisible({timeout:90000});await page.waitForTimeout(2500);expect(await visibleErrors(page)).toEqual([]);
  // The rest of the menu. Archivos is left out: its library is closed to members except for the folders shared with them (company-folder-access.ts).
  for(const tab of ['pro_tools','pro_leads','pro_agenda','pro_billing','pro_payments','pro_tasks','pro_hours','pro_notifications','pro_expenses','pro_company','pro_reports','pro_team']){await open(tab);await page.waitForTimeout(3000);expect.soft(await visibleErrors(page),tab).toEqual([]);}
 }finally{for(const c of contexts)await c.close();for(const a of people)await cleanupDisposableAccount(a);await f.cleanup();}
});

test('another account, a role without the permission and a member who left get nothing of the business',async({context,browser})=>{
 const f=await world(context),people:DisposableAccount[]=[],contexts:BrowserContext[]=[];
 try{
  const paths=['catalog?kind=clients','catalog?kind=products','catalog?kind=clients&id='+f.clientId+'&option=1','private-estimates?view=detail&estimateId='+f.estimateId,'agenda?id='+f.workId,'projects-hub?statuses=open%2Cin_progress&q='];
  const nothing=async(c:BrowserContext,name:string)=>{for(const path of paths)for(const expected of [undefined,f.owner.id]){const r=await again(()=>c.request.get(origin+'/api/pro/'+path,{headers:expected?{'X-Pro-Expected-Actor':expected}:{},timeout:120000})),text=await r.text();for(const secret of [PRIVATE,'miembro'+f.id,'negocio '+f.id])expect(text,name+' '+path).not.toContain(secret);if(expected&&/^catalog|^private/.test(path))expect(r.status(),name+' '+path).toBe(403);}};
  const write=(c:BrowserContext,expected?:string)=>again(()=>c.request.patch(origin+'/api/pro/catalog',{headers:{Origin:origin,...expected?{'X-Pro-Expected-Actor':expected}:{}},data:{kind:'clients',revision:1,rows:[{id:f.clientId,name:'Cambiado',email:'',phone:'',notes:'',archived:false}],movements:[],importing:false},timeout:120000}));
  // An account with its own Pro that writes the cookie by hand.
  const other=await person(browser,true);people.push(other.account);contexts.push(other.context);await cookie(other.context,f.owner.id);
  await nothing(other.context,'other account');expect((await write(other.context,f.owner.id)).status()).toBe(403);
  const page=await other.context.newPage();await page.goto(`${origin}/es/dashboard/pro?tab=pro_clients`,{timeout:180000});await expect(page.locator('[data-pro-kept="pro_clients"]')).toHaveCount(1,{timeout:90000});await page.waitForTimeout(4000);await expect(page.locator('body')).not.toContainText('miembro'+f.id);
  // Read only: sees, does not change.
  const m=await person(browser,true);people.push(m.account);contexts.push(m.context);
  await f.db.from('pro_company_members').insert({owner_id:f.owner.id,member_user_id:m.account.id,member_name:'Solo lectura',member_email:m.account.email,role:'read_only'}).throwOnError();await cookie(m.context,f.owner.id);
  const seen=await again(()=>m.context.request.get(origin+'/api/pro/catalog?kind=clients',{headers:{'X-Pro-Expected-Actor':f.owner.id},timeout:120000}));expect(seen.status()).toBe(200);expect((await seen.json()).items).toHaveLength(1);expect((await write(m.context,f.owner.id)).status()).toBe(403);
  // Removed while the panel is open: the open screen asks for the business and is refused, instead of showing or saving in the person's own.
  const open=await m.context.newPage();await open.goto(`${origin}/es/dashboard/pro?tab=pro_clients`,{timeout:180000});await expect(open.locator('.dashboard-section-content')).toContainText('miembro'+f.id,{timeout:90000});
  await f.db.from('pro_company_members').delete().eq('member_user_id',m.account.id).throwOnError();await nothing(m.context,'left');expect((await write(m.context,f.owner.id)).status()).toBe(403);
  expect((await f.db.from('pro_clients').select('name').eq('user_id',f.owner.id).eq('id',f.clientId).single().throwOnError()).data).toEqual({name:'Cliente ronda miembro'+f.id});
 }finally{for(const c of contexts)await c.close();for(const a of people)await cleanupDisposableAccount(a);await f.cleanup();}
});
