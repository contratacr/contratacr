import {test,expect,type BrowserContext,type Page} from 'playwright/test';
import {ownerFixture,local,login,origin,shot,type Owner} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {expectNoHorizontalOverflow} from './helpers';
import {crTodayISO} from '../../src/lib/time-cr';
import {RULE_KEYS,type HomeGuide} from '../../src/lib/pro/home-guide';

// The home of «Mi negocio» (owner 2026-12-29): the first steps (three at most since 2026-12-31) with the next one, and «Sugerencias» read from the records of the business.
// Disposable accounts, loopback only.
test.beforeEach(({},info)=>{local(info.project.use.baseURL);test.setTimeout(600000);});
const day=(days:number)=>new Date(Date.parse(crTodayISO()+'T12:00:00Z')+days*86400000).toISOString().slice(0,10);
const read=async(context:BrowserContext)=>{const answer=await context.request.get(origin+'/api/pro/home-guide',{timeout:120000});return {status:answer.status(),guide:answer.ok()?await answer.json() as HomeGuide:null};};
const business=(context:BrowserContext,owner:string)=>context.addCookies([{name:'ccr_pro_ws',value:owner,url:origin,httpOnly:true,sameSite:'Lax' as const}]);
/** The bar or the buttons, if they moved after they were painted (inside the bar the text may change). */
const watchJumps=(page:Page)=>page.addInitScript(()=>{const jumps:string[]=[];Object.assign(window,{__jumps:jumps});new PerformanceObserver(list=>{for(const entry of list.getEntries() as (PerformanceEntry&{hadRecentInput:boolean;sources?:{node:Node|null}[]})[])if(!entry.hadRecentInput)for(const source of entry.sources??[]){const node=source.node instanceof Element?source.node:source.node?.parentElement;if(node?.matches('[data-pro-steps]')||node?.closest('[data-pro-start]'))jumps.push((node as HTMLElement).outerHTML.slice(0,120));}}).observe({type:'layout-shift',buffered:true});});
const jumps=(page:Page)=>page.evaluate(()=>(window as unknown as {__jumps:string[]}).__jumps);

/** One record for every suggestion. */
async function fill(f:Owner,customer:DisposableAccount){
 const {db}=f,owner=f.owner.id,long=new Date(Date.now()-5*86400000).toISOString();
 const professional=(await db.from('professionals').select('id').eq('profile_id',owner).single().throwOnError()).data!;
 const context=(await db.rpc('pro_private_estimate_context',{p_actor:owner,p_client:f.clientId,p_kind:null,p_id:null}).throwOnError()).data as {client:{id:string};clientFingerprint:string;source:unknown;issuer:Record<string,unknown>};
 const publication=async(status:string,created:string)=>{const estimate=crypto.randomUUID(),id=crypto.randomUUID();
  await db.rpc('pro_private_estimate_mutate',{p_actor:owner,p_input:{action:'save',actionId:crypto.randomUUID(),estimateId:estimate,revision:0,clientId:context.client.id,refreshClient:false,clientFingerprint:context.clientFingerprint,source:context.source,issuer:{...context.issuer,issuerName:'Emisor'},title:'Cotización '+status,notes:'',currency:'CRC',validUntil:null,lines:[{id:crypto.randomUUID(),description:'Pintura',unit:'m²',qtyMilli:1000,unitPriceCents:100000,discountBps:0,taxBps:1300,catalogProductId:null}]}}).throwOnError();
  await db.from('pro_private_estimate_publications').insert({owner_id:owner,id,estimate_id:estimate,client_id:f.clientId,version:1,estimate_revision:1,content:{title:'Cotización '+status,customer:{name:'Cliente cotizado'},currency:'CRC',totalCents:113000},content_hash:'a'.repeat(64),created_at:created}).throwOnError();
  await db.from('pro_private_estimate_publication_states').upsert({publication_id:id,revision:1,status,recipient_id:status==='accepted'?customer.id:null}).throwOnError();return estimate;};
 const waiting=await publication('awaiting_claim',long),accepted=await publication('accepted',long);await publication('awaiting_claim',new Date().toISOString());
 const draft=crypto.randomUUID();
 await db.from('pro_invoice_drafts').insert({user_id:owner,id:draft,client_id:f.clientId,source_kind:'direct',source_id:draft,title:'Cobro vencido',notes:'',receiver_name:'Cliente que debe',receiver_identification:'',receiver_email:'',receiver_phone:'',receiver_address:'',total_cents:500000,material_count:0,material_cost:0,basis:'manual',source_fingerprint:'x',revision:1}).throwOnError();
 await db.from('pro_invoice_preparation').upsert({user_id:owner,draft_id:draft,issuer_name:'',issuer_id_type:'',issuer_id:'',issuer_email:'',issuer_phone:'',issuer_address:'',issuer_activity:'',planned_date:day(-10),sale_condition:'cash',credit_days:0,payment_method:'',order_reference:''}).throwOnError();
 await db.from('pro_appointment_requests').insert({id:crypto.randomUUID(),professional_id:professional.id,owner_id:owner,client_user_id:customer.id,client_name:'Cliente de mañana',professional_name:'Negocio',service:'Visita',duration_minutes:60,location_kind:'agree',location_text:'',note:'',requested_start:day(1)+'T09:00:00-06:00',status:'requested',revision:0}).throwOnError();
 const supplier=crypto.randomUUID();
 await db.from('pro_expense_suppliers').insert({user_id:owner,id:supplier,name:'Ferretería'}).throwOnError();
 await db.from('pro_internal_expenses').insert({user_id:owner,id:crypto.randomUUID(),supplier_id:supplier,supplier_name:'Ferretería',expense_date:day(0),currency:'CRC',concept:'Pintura sin comprobante',amount_cents:10000}).throwOnError();
 return {waiting,accepted,draft};
}
const shaped=(context:BrowserContext,label:string)=>ownerFixture(context,label,(document,{clientId})=>{
 document.clients.push({id:'sin-'+label,name:'Cliente sin datos',email:'',phone:'',notes:'',archived:false},{id:'otro-'+label,name:'Otro cliente',email:'otro@example.test',phone:'',notes:'',archived:false});
 document.products=[{id:'prod-'+label,sku:'S-1',name:'Servicio sin precio',stock:0,minimum:0,cost:0,price:0,archived:false,itemType:'service'}];
 document.work.push({id:'hecho-'+label,clientId,client:'Cliente con trabajo hecho',service:'Trabajo terminado',stage:'completed',start:day(-3)+'T09:00:00-06:00',end:day(-3)+'T10:00:00-06:00',cancelled:false});
});

for(const language of ['es','en'] as const)test(`The bar of steps says what is next, opens its list and goes away when they are done [${language}]`,async({page,context},info)=>{
 const en=language==='en',t=(es:string,english:string)=>en?english:es,f=await ownerFixture(context,language+crypto.randomUUID().slice(0,6)),home=`/${language}/dashboard/pro?tab=pro_tools`;
 try{
  await watchJumps(page);await page.goto(home);
  const bar=page.locator('[data-pro-steps]');
  // None of the three is done: the first is the logo and the details of the business.
  await expect(bar).toContainText(t('0 de 3 listos','0 of 3 done'));await expect(bar.locator('[data-pro-steps-next]')).toHaveText(t('Agregue los datos y el logo de su negocio','Add your business details and logo'));
  // Painted by the server, before any script.
  expect(await (await context.request.get(origin+home)).text()).toContain(t('0 de 3 listos','0 of 3 done'));
  await expect(page.locator('[data-pro-hoy="listo"]')).toBeVisible({timeout:60000});await expectNoHorizontalOverflow(page);await shot(page,'inicio-pasos-'+language,info.project.name);
  expect(await jumps(page)).toEqual([]);
  await bar.locator('[data-pro-steps-open]').click();await expect(page).toHaveURL(/pasos=1/);
  const list=page.locator('[data-pro-steps-list]');await expect(list.locator('[data-pro-step][data-done="false"]')).toHaveCount(3);await expect(list.locator('[data-pro-step][data-done="true"]')).toHaveCount(0);await expect(list.locator('[data-pro-steps-progress]')).toHaveText(t('0 de 3 listos','0 of 3 done'));
  await expectNoHorizontalOverflow(page);await shot(page,'lista-pasos-'+language,info.project.name);
  // Each step opens its own form, and «back» returns to the list.
  await list.locator('[data-pro-step="product"]').click();await expect(page).toHaveURL(/tab=pro_inventory/);await expect(page.getByRole('dialog').filter({visible:true}).last()).toBeVisible({timeout:60000});await shot(page,'paso-producto-'+language,info.project.name);
  await page.goto(home+'&pasos=1');await list.locator('[data-pro-step="business"]').click();await expect(page).toHaveURL(/empresa=perfil/);
  await page.goBack();await expect(list).toBeVisible();await page.goBack();
  await page.goto(home+'&pasos=1');await list.locator('[data-pro-step="quote"]').click();await expect(page).toHaveURL(/tab=(?:pro_estimates|quotes)/);
  // Everything but the last one.
  await f.db.from('professionals').update({call_phone:'88888888'}).eq('profile_id',f.owner.id).throwOnError();
  await f.db.from('pro_document_branding').upsert({owner_id:f.owner.id,logo_path:f.owner.id+'/'+crypto.randomUUID()+'.jpg',logo_sha256:'a'.repeat(64),logo_bytes:10}).throwOnError();
  await f.db.from('pro_products').insert({user_id:f.owner.id,id:'p1',sku:'1',name:'Servicio',stock:0,minimum:0,cost:0,price:10,archived:false}).throwOnError();
  await page.goto(home);await expect(bar).toContainText(t('2 de 3 listos','2 of 3 done'),{timeout:60000});await expect(bar.locator('[data-pro-steps-next]')).toHaveText(t('Haga su primera cotización','Make your first quote'));
  expect(await jumps(page)).toEqual([]);
  await f.db.from('pro_private_estimates').insert({owner_id:f.owner.id,id:crypto.randomUUID(),client_id:f.clientId,client_snapshot:{id:f.clientId},issuer:{},title:'Primera',notes:'',currency:'CRC',subtotal_cents:0,discount_cents:0,tax_cents:0,total_cents:0,revision:1}).throwOnError();
  // Said once, in the same place; the next time it is gone, even when a record is deleted later.
  await page.goto(home);await expect(page.locator('[data-pro-steps="done"]')).toBeVisible({timeout:60000});await expect(page.locator('[data-pro-hoy="listo"]')).toBeVisible({timeout:60000});expect(await jumps(page)).toEqual([]);await shot(page,'pasos-listos-'+language,info.project.name);
  await f.db.from('pro_products').delete().eq('user_id',f.owner.id).throwOnError();
  await page.goto(home);await expect(page.locator('[data-pro-hoy="listo"]')).toBeVisible({timeout:60000});await expect(bar).toHaveCount(0);expect(await jumps(page)).toEqual([]);
 }finally{await page.goto('about:blank').catch(()=>null);await f.cleanup();}
});

test('«Ocultar» takes the first steps away for good',async({page,context},info)=>{
 const f=await ownerFixture(context,'hide'+crypto.randomUUID().slice(0,6)),home='/es/dashboard/pro?tab=pro_tools';
 try{
  await page.goto(home);const bar=page.locator('[data-pro-steps]');await expect(bar).toContainText('0 de 3 listos');
  await expect(page.locator('[data-pro-hoy="listo"]')).toBeVisible({timeout:60000});await shot(page,'pasos-ocultar',info.project.name);
  await bar.locator('[data-pro-steps-hide]').click();await expect(bar).toHaveCount(0);await expect(page).not.toHaveURL(/pasos=1/);
  // Remembered: not painted by the server, and not brought back by the answer, even in a browser that forgot.
  await page.reload();await expect(page.locator('[data-pro-hoy="listo"]')).toBeVisible({timeout:60000});await expect(bar).toHaveCount(0);
  await context.clearCookies({name:'ccr_pasos_negocio'});await page.evaluate(()=>localStorage.clear());
  await page.goto(home);await expect(page.locator('[data-pro-hoy="listo"]')).toBeVisible({timeout:60000});await expect(bar).toHaveCount(0,{timeout:60000});
 }finally{await page.goto('about:blank').catch(()=>null);await f.cleanup();}
});

for(const language of ['es','en'] as const)test(`Suggestions come from the records, open their screen and learn from being closed [${language}]`,async({page,context},info)=>{
 const en=language==='en',t=(es:string,english:string)=>en?english:es,label=language+crypto.randomUUID().slice(0,6),f=await shaped(context,label),customer=await createDisposableAccount({prefix:'guide-customer'}),home=`/${language}/dashboard/pro?tab=pro_tools`;
 try{
  const made=await fill(f,customer),{status,guide}=await read(context);expect(status).toBe(200);
  expect(guide!.suggestions.map(row=>row.kind)).toEqual(RULE_KEYS);
  const by=(kind:string)=>guide!.suggestions.find(row=>row.kind===kind)!;
  expect(by('invoice_overdue')).toMatchObject({id:made.draft,name:'Cliente que debe',days:10});expect(by('quote_waiting')).toMatchObject({id:made.waiting,days:5});expect(by('quote_accepted').id).toBe(made.accepted);
  expect(by('customer_without_contact').name).toBe('Cliente sin datos');expect(by('project_without_invoice').name).toBe('Cliente con trabajo hecho');
  await page.goto(home);const section=page.locator('[data-pro-hoy]'),rows=section.locator('[data-pro-suggestion]');
  await expect(rows).toHaveCount(3,{timeout:60000});await expect(rows.nth(0)).toContainText(t('Cobro vencido de Cliente que debe','Overdue invoice for Cliente que debe'));await expect(rows.nth(0)).toContainText(t('Venció hace 10 días.','It was due 10 days ago.'));
  await section.scrollIntoViewIfNeeded();await expectNoHorizontalOverflow(page);
  expect(await rows.evaluateAll(all=>all.every(row=>{const [open,close]=[...row.children].map(node=>node.getBoundingClientRect());return close!.left>=open!.right&&close!.top<open!.bottom;}))).toBe(true);await shot(page,'sugerencias-'+language,info.project.name,true);
  // The home keeps its order: the steps, the sections, the list of today with the suggestions as rows of it.
  expect(await page.evaluate(()=>['[data-pro-steps]','[data-pro-tiles]','[data-pro-hoy]'].map(name=>document.querySelector(name)!.getBoundingClientRect().top).every((top,i,all)=>!i||top>=all[i-1]!))).toBe(true);
  // Closed: the next one comes in. The one of a quote that is in the list takes the row of the quote. It stays closed after a reload,
  // without the table of migration 954.
  await rows.nth(1).locator('[data-pro-suggestion-close]').click();
  await expect(rows).toHaveCount(3);expect(await rows.evaluateAll(all=>all.map(row=>row.getAttribute('data-pro-suggestion')))).toEqual(['quote_waiting','invoice_overdue','quote_accepted']);
  await page.reload();await expect(rows).toHaveCount(3,{timeout:60000});await expect(section.locator('[data-pro-suggestion="appointment_tomorrow"]')).toHaveCount(0);
  // Each opens its record.
  await section.locator('[data-pro-suggestion="quote_waiting"] button').first().click();await expect.poll(()=>page.url()).toContain(made.waiting);await expect(page.getByLabel(t('Servicio o título','Service or title')).filter({visible:true})).toHaveValue('Cotización awaiting_claim',{timeout:60000});await shot(page,'sugerencia-cotizacion-'+language,info.project.name);
  await page.goBack();await expect(rows.first()).toHaveAttribute('data-pro-suggestion',/invoice_overdue|quote_waiting/,{timeout:60000});
  await section.locator('[data-pro-suggestion="invoice_overdue"] button').first().click();await expect.poll(()=>page.url()).toContain(made.draft);await expect(page.getByText('Cliente que debe').filter({visible:true}).first()).toBeVisible({timeout:60000});
  // What it used comes first the next time.
  await page.goto(home);await expect(rows.first()).toBeVisible({timeout:60000});expect((await rows.evaluateAll(all=>all.map(row=>row.getAttribute('data-pro-suggestion')))).slice(0,2).sort()).toEqual(['invoice_overdue','quote_waiting']);
 }finally{await page.goto('about:blank').catch(()=>null);await f.cleanup();await cleanupDisposableAccount(customer);}
});

test('Nobody else sees them: another account, and a member only what the role allows',async({context,browser},info)=>{
 test.skip(info.project.name!=='chromium-desktop','one permission check is enough');
 const label='perm'+crypto.randomUUID().slice(0,6),f=await shaped(context,label),people:DisposableAccount[]=[],contexts:BrowserContext[]=[];
 const enter=async()=>{const account=await createDisposableAccount({prefix:'guide-person'}),own=await browser.newContext({baseURL:origin});people.push(account);contexts.push(own);await login(own,account);return {account,own};};
 try{
  const customer=await enter();await fill(f,customer.account);
  // Signed out, without Pro, and with the name of the business written by hand.
  const out=await browser.newContext({baseURL:origin});contexts.push(out);expect((await read(out)).status).toBe(401);
  expect((await read(customer.own)).status).toBe(403);await business(customer.own,f.owner.id);expect([401,403]).toContain((await read(customer.own)).status);
  const other=await browser.newContext({baseURL:origin});contexts.push(other);const g=await ownerFixture(other,'otra'+label);
  try{const answer=await read(other);expect(answer.status).toBe(200);expect(answer.guide!.suggestions).toEqual([]);expect(answer.guide!.scope).toBe(g.owner.id+':'+g.owner.id);await business(other,f.owner.id);const forged=await read(other);expect(JSON.stringify(forged)).not.toContain('Cliente que debe');}finally{await g.cleanup();}
  const {account,own}=await enter();
  await f.db.from('pro_company_members').insert({owner_id:f.owner.id,member_user_id:account.id,member_name:'Persona',member_email:account.email,role:'member'}).throwOnError();await business(own,f.owner.id);
  const as=async(role:string)=>{await f.db.from('pro_company_members').update({role}).eq('owner_id',f.owner.id).eq('member_user_id',account.id).throwOnError();const answer=await read(own);expect(answer.status,role).toBe(200);return answer.guide!;};
  const member=await as('member'),money=['invoice_overdue','project_without_invoice','expense_without_receipt'];
  for(const kind of [...money,'team_invite'])expect(member.suggestions.map(row=>row.kind),kind).not.toContain(kind);
  expect(member.steps?.map(step=>step.key)??[]).not.toContain('business');
  const reader=await as('read_only');expect(reader.steps??null).toBeNull();expect(reader.suggestions).toEqual([]);
  const admin=await as('admin');for(const kind of money)expect(admin.suggestions.map(row=>row.kind)).toContain(kind);expect(admin.scope).toBe(f.owner.id+':'+account.id);
  // What is saved is checked, and only from the site.
  const post=(data:unknown,origin_=origin)=>context.request.post(origin+'/api/pro/home-guide',{headers:{Origin:origin_},data});
  expect((await post({kinds:{},hidden:{}})).status()).toBe(200);expect((await post({kinds:{x:1},hidden:{}})).status()).toBe(400);expect((await post({kinds:{},hidden:{}},'https://evil.test')).status()).toBe(403);
 }finally{for(const one of contexts)await one.close();for(const account of people)await cleanupDisposableAccount(account);await f.cleanup();}
});
