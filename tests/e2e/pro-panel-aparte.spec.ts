import {test,expect,type Page} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {ownerFixture,local,login,origin,shot} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {completeAdminMfa} from './admin-mfa-helper';
import {crTodayISO} from '../../src/lib/time-cr';
import {expectInstantLoad} from './instant-load';

// Owner 2026-12-29: «Mi negocio» opens in a panel of its own, with the look of the administration panel, on a computer and on a phone.
// ROUND2_SHOTS_DIR saves the pictures of each section at 390, 1280 and 1440 px.
const SECTIONS:[string,string][]=[['inicio','pro_tools'],['clientes','pro_clients'],['cotizaciones','pro_estimates'],['citas','pro_agenda'],['proyectos','pro_projects'],['pagos','pro_payments']];
const frame=(page:Page)=>page.locator('[data-negocio-panel]');
const title=(page:Page)=>page.locator('[data-panel-section-title]').filter({visible:true});
const back=(page:Page)=>page.locator('[data-native-back="dashboard-section"], [data-panel-desktop-back]').filter({visible:true}).first();
const settled=(page:Page)=>expect.poll(()=>page.evaluate(()=>[...document.querySelectorAll('[data-panel-loading],.animate-pulse')].some(e=>e.getClientRects().length)),{timeout:90000}).toBe(false);

test.beforeEach(({},info)=>{local(info.project.use.baseURL);test.setTimeout(900000);});

for(const width of [390,1280,1440])test(`«Mi negocio» is its own panel at ${width} px`,async({page})=>{
 await page.setViewportSize({width,height:width===390?844:900});const phone=width<1024;
 const f=await ownerFixture(page.context(),'panel'+randomBytes(3).toString('hex'));
 try{
  for(const [name,tab] of SECTIONS){
   await page.goto(`${origin}/es/dashboard/pro?tab=${tab}`,{timeout:180000});
   await expect(frame(page)).toBeVisible({timeout:90000});await expect(page.locator(`[data-dashboard-current="${tab}"]`)).toBeVisible();
   await expect(page.locator('[data-dashboard-identity-card], .ccr-app-header')).toHaveCount(0);
   await settled(page);await page.waitForTimeout(1500);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),`${name}: sideways scroll`).toBeLessThanOrEqual(0);
   await shot(page,`${name}`,String(width));
  }
  // A step at a time: section → home → Mi panel, and the frame is the same node all along.
  await page.goto(`${origin}/es/dashboard/profesional`,{timeout:180000});
  const row=page.getByTestId('panel-tab-pro_tools').filter({visible:true});await expect(row).toBeVisible({timeout:90000});await row.click();
  await expect(page).toHaveURL(/\/dashboard\/pro\?tab=pro_tools$/,{timeout:90000});await settled(page);
  // The frame is in the server's HTML: wait until the page answers to a tap (the body of the home is drawn in the browser).
  await expect(page.locator('[data-pro-kept="pro_tools"]')).toHaveCount(1,{timeout:90000});
  await frame(page).evaluate(node=>{(node as HTMLElement).dataset.sameFrame='1';});
  if(phone){
   await page.locator('[data-barra-negocio-opcion="menu"]').click();const menu=page.locator('[data-negocio-menu-abierto]');await expect(menu).toBeVisible();await page.waitForTimeout(500);await shot(page,'menu',String(width));
   await page.goBack();await expect(menu).toHaveCount(0);await expect(page).toHaveURL(/tab=pro_tools$/);
   await page.locator('[data-barra-negocio-opcion="menu"]').click();await menu.locator('[data-pro-hub-entry="customers"]').click();
  }else await page.locator('[data-negocio-lateral] [data-pro-hub-entry="customers"]').click();
  await expect(title(page)).toHaveText('Clientes');await expect(page.locator('[data-same-frame]')).toHaveCount(1);await settled(page);
  await back(page).click();await expect(title(page)).toHaveText('Mi negocio');await expect(page).toHaveURL(/tab=pro_tools$/);
  if(phone)await page.locator('[data-barra-negocio-opcion="menu"]').click();await page.locator('[data-negocio-salir]').filter({visible:true}).click();
  await expect(page).toHaveURL(/\/dashboard\/profesional/,{timeout:90000});await expect(page.getByTestId('panel-tab-pro_tools').filter({visible:true})).toBeVisible({timeout:90000});
  // The old addresses open the section in the new panel, without a stop in the history.
  await page.goto(`${origin}/es/dashboard/profesional?tab=pro_clients`,{timeout:180000});
  await expect(page).toHaveURL(/\/dashboard\/pro\?tab=pro_clients$/,{timeout:90000});await expect(title(page)).toHaveText('Clientes');
  await page.goto(`${origin}/es/dashboard/pro?tab=statistics`,{timeout:180000});await expect(page).toHaveURL(/\/dashboard\/profesional\?tab=statistics$/);
 }finally{await f.cleanup();}
});

test('The frame, the menu and the home are painted at once',async({page})=>{
 const f=await ownerFixture(page.context(),'panel'+randomBytes(3).toString('hex'));
 try{await expectInstantLoad(page,`${origin}/es/dashboard/pro?tab=pro_tools`);}finally{await f.cleanup();}
});

// Every page under /dashboard/pro is inside the same frame (dashboard/pro/layout.tsx): opening one from another never draws it again.
for(const width of [390,1280])for(const en of [false,true])test(`The project and the other pages share the frame at ${width} px [${en?'en':'es'}]`,async({page})=>{
 await page.setViewportSize({width,height:width===390?844:900});const phone=width<1024,prefix=en?'/en':'',day=crTodayISO();
 const f=await ownerFixture(page.context(),'marco'+randomBytes(3).toString('hex'),(document,{clientId})=>{document.work.push({id:crypto.randomUUID(),clientId,client:'Cliente de hoy',service:'Visita de hoy',stage:'scheduled',start:day+'T09:00:00-06:00',end:day+'T10:00:00-06:00',cancelled:false});});
 const mismatches:string[]=[];page.on('console',message=>{if(message.type()!=='error'||!/hydrat/i.test(message.text()))return;/* The picture of the test hides the caret with an inline style, and React lists its own advice with «- ». */const differences=message.text().split('\n').filter(line=>/^\s*[+-] {3,}\S/.test(line)&&!line.includes('caret-color'));if(differences.length)mismatches.push(differences.join('\n').slice(0,1500));});
 const mark=()=>frame(page).evaluate(node=>{(node as HTMLElement).dataset.sameFrame='1';}),same=()=>expect(page.locator('[data-same-frame]')).toHaveCount(1);
 const fits=async(name:string)=>expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),name+': sideways scroll').toBeLessThanOrEqual(0);
 const go=async(key:string)=>{if(phone){await page.locator('[data-barra-negocio-opcion="menu"]').click();await page.locator(`[data-negocio-menu-abierto] [data-pro-hub-entry="${key}"]`).click();}else await page.locator(`[data-negocio-lateral] [data-pro-hub-entry="${key}"]`).click();};
 /** The section marked in the menu: always in the page on a computer, behind the ☰ on a phone. */
 const current=async(text:string)=>{if(!phone)return expect(page.locator('[data-negocio-lateral] nav [aria-current="page"]')).toHaveText(text);await page.locator('[data-barra-negocio-opcion="menu"]').click();await expect(page.locator('[data-negocio-menu-abierto] nav [aria-current="page"]')).toHaveText(text);await page.keyboard.press('Escape');await expect(page.locator('[data-negocio-menu-abierto]')).toHaveCount(0);};
 try{
  // The home shows today's work, which the panel already had.
  await page.goto(`${origin}${prefix}/dashboard/pro?tab=pro_tools`,{timeout:180000});await settled(page);
  await expect(page.locator('[data-pro-day-rows]')).toContainText('Visita de hoy',{timeout:60000});await shot(page,'inicio-con-trabajo-'+(en?'en':'es'),String(width));
  // An open project: one frame, one <main>, one way back on screen, «Proyectos» marked.
  await page.goto(`${origin}${prefix}/dashboard/pro/trabajo/${f.workId}`,{timeout:180000});
  const job=page.locator('[data-negocio-panel] [data-job-route]');await expect(job).toBeVisible({timeout:120000});await settled(page);
  await expect(page.locator('main')).toHaveCount(1);await expect(page.locator('[data-independent-pro]')).toHaveCount(1);await expect(page.locator('.ccr-app-header')).toHaveCount(0);
  await expect(page.locator('[data-negocio-panel] [data-native-back], [data-panel-desktop-back]').filter({visible:true})).toHaveCount(1);await current(en?'Projects':'Proyectos');
  await fits('project');await shot(page,'proyecto-'+(en?'en':'es'),String(width));
  await mark();await go('customers');await expect(title(page)).toHaveText(en?'Customers':'Clientes');await same();await expect(page).toHaveURL(/\/dashboard\/pro\?tab=pro_clients$/);await settled(page);await expect(page.locator('[data-dashboard-current="pro_clients"]')).toContainText('Cliente ronda');
  // The browser's back and forward: the project and the list again, in the same frame; the list comes back without a skeleton.
  await page.goBack();await expect(job).toBeVisible({timeout:60000});await same();/* Opening the menu of a phone adds a step to the history and would end the way forward. */if(!phone)await current(en?'Projects':'Proyectos');
  await page.goForward();await expect(title(page)).toHaveText(en?'Customers':'Clientes');await expect(page.locator('[data-pro-kept="pro_clients"]')).toContainText('Cliente ronda',{timeout:1500});await same();
  await page.goBack();await expect(job).toBeVisible({timeout:60000});
  await back(page).click();
  await expect(job).toHaveCount(0,{timeout:60000});await expect(page).toHaveURL(/\/dashboard\/pro\?/);
  // The rest of the pages.
  for(const [path,name] of [['asistente',en?'Assistant':'Asistente'],['reservas-mesa',en?'Table reservations':'Reservas de mesa'],['menu',en?'Menu':'Menú'],['lugar',en?'My place':'Mi lugar']] as const){
   await page.goto(`${origin}${prefix}/dashboard/pro/${path}`,{timeout:180000});await expect(title(page)).toHaveText(name,{timeout:90000});await expect(page.locator('main')).toHaveCount(1);await expect(page.locator('h1').filter({visible:true})).toHaveCount(1);
   await expect(page.locator('[data-barra-negocio-opcion="menu"], [data-negocio-menu], [data-panel-desktop-back]').filter({visible:true})).toHaveCount(1);await page.waitForTimeout(1500);await fits(path);await shot(page,path+'-'+(en?'en':'es'),String(width));
  }
  await mark();await back(page).click();await expect(title(page)).toHaveText(en?'My business':'Mi negocio');await same();
  // «Equipo» of an account with Pro is the section of the menu.
  await page.goto(`${origin}${prefix}/dashboard/pro/equipo`,{timeout:180000});await expect(page).toHaveURL(/\/dashboard\/pro\?tab=pro_team$/,{timeout:90000});await expect(title(page)).toHaveText(en?'Team':'Equipo');
  expect(mismatches).toEqual([]);
 }finally{await f.cleanup();}
});

test('«Equipo» opens without Pro, outside the frame, and starts no membership; a member of a company gets the frame of that company',async({page,browser})=>{
 const f=await ownerFixture(page.context(),'equipo'+randomBytes(3).toString('hex')),db=regressionAdminClient();let person:Awaited<ReturnType<typeof createDisposableAccount>>|undefined;
 const context=await browser.newContext({baseURL:origin}),other=await context.newPage();
 try{
  person=await createDisposableAccount({prefix:'panel-person'});await db.from('profiles').update({is_provider:true,role:'professional'}).eq('id',person.id).throwOnError();await login(context,person);
  for(const path of ['equipo','menu','lugar']){await other.goto(`${origin}/es/dashboard/pro/${path}`,{timeout:180000});await expect(other).toHaveURL(new RegExp('/dashboard/pro/'+path+'$'));await expect(other.locator('main, [data-team-space]').first()).toBeVisible({timeout:90000});await expect(frame(other)).toHaveCount(0);}
  expect((await db.from('pro_memberships').select('user_id').eq('user_id',person.id).throwOnError()).data).toEqual([]);
  // Working in the owner's company: its frame, its name and its sections.
  await db.from('pro_company_members').insert({owner_id:f.owner.id,member_user_id:person.id,member_name:'Persona del equipo',member_email:person.email,role:'member'}).throwOnError();
  await context.addCookies([{name:'ccr_pro_ws',value:f.owner.id,url:origin,httpOnly:true,sameSite:'Lax'}]);
  await other.setViewportSize({width:1280,height:900});await other.goto(`${origin}/es/dashboard/pro?tab=pro_projects`,{timeout:180000});await expect(frame(other)).toBeVisible({timeout:90000});
  await expect(other.locator('[data-negocio-lateral]')).toContainText('Remodelaciones equipo');await expect(other.locator('[data-dashboard-current="pro_projects"]')).toContainText('Cliente ronda',{timeout:90000});await shot(other,'miembro','1280');
  await other.goto(`${origin}/es/dashboard/pro/trabajo/${f.workId}`,{timeout:180000});await expect(other.locator('[data-negocio-panel] [data-job-route]')).toBeVisible({timeout:120000});await expect(frame(other)).toHaveCount(1);
  // The first visit of a professional to the home starts the membership as before, and already draws the panel.
  await context.clearCookies({name:'ccr_pro_ws'});await db.from('pro_company_members').delete().eq('member_user_id',person.id).throwOnError();
  await other.goto(`${origin}/es/dashboard/pro?tab=pro_tools`,{timeout:180000});await expect(frame(other)).toHaveCount(1,{timeout:90000});
  expect((await db.from('pro_memberships').select('status').eq('user_id',person.id).throwOnError()).data).toEqual([{status:'active'}]);
 }finally{await context.close();await cleanupDisposableAccount(person);await f.cleanup();}
});

test('In the iPhone app nothing of the panel is under the clock, and the bar of the app does not cover it',async({page})=>{
 await page.setViewportSize({width:390,height:844});const f=await ownerFixture(page.context(),'reloj'+randomBytes(3).toString('hex'));
 try{
  // The app's own classes and an inset of 47 px, which env() does not give outside a device.
  await page.addInitScript(()=>{const put=()=>{const html=document.documentElement;if(!html)return;html.classList.add('ccr-native-app','ccr-ios-app');html.style.setProperty('--ccr-app-safe-top','47px');document.body?.classList.add('ccr-native-app');};put();document.addEventListener('DOMContentLoaded',put);});
  for(const path of ['?tab=pro_tools','?tab=pro_clients','/trabajo/'+f.workId]){
   await page.goto(`${origin}/es/dashboard/pro${path}`,{timeout:180000});await expect(title(page)).toBeVisible({timeout:90000});if(path.startsWith('/'))await expect(page.locator('[data-job-route]')).toBeVisible({timeout:120000});await settled(page);await page.evaluate(()=>document.documentElement.style.setProperty('--ccr-app-safe-top','47px'));await page.waitForTimeout(500);
   for(const part of [title(page),path==='?tab=pro_tools'?page.locator('[data-negocio-cabecera] [data-negocio-marca]'):back(page)])expect((await part.boundingBox())!.y,path).toBeGreaterThanOrEqual(47);
   await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));await page.waitForTimeout(400);
   const header=(await page.locator('[data-negocio-cabecera]').boundingBox())!;expect(Math.abs(header.y),path+': the header stays').toBeLessThanOrEqual(1);
   // At the end of the page nothing is painted over the last thing of it: what is at the bottom belongs to the panel.
   expect(await page.evaluate(()=>!!document.elementFromPoint(195,836)?.closest('[data-negocio-panel]')),path+': covered at the bottom').toBe(true);
   await shot(page,'reloj-'+(path.startsWith('/')?'proyecto':path.slice(9)),'390');
  }
  await page.evaluate(()=>window.scrollTo(0,0));await page.locator('[data-barra-negocio-opcion="menu"]').click();const menu=page.locator('[data-negocio-menu-abierto]');await expect(menu).toBeVisible();await page.waitForTimeout(500);
  expect((await menu.locator('button').first().boundingBox())!.y).toBeGreaterThanOrEqual(47);await shot(page,'reloj-menu','390');
 }finally{await f.cleanup();}
});

// Run against a server with PRO_ACCESS=admins (production's mode): the shared frame opens none of its pages to anyone else.
test('With access only for administrators, no page of the panel answers to a professional with Pro, and an administrator gets the frame',async({page,browser})=>{
 test.skip(process.env.PRO_ACCESS!=='admins','Needs a server with PRO_ACCESS=admins.');
 const db=regressionAdminClient(),pro=await createDisposableAccount({prefix:'panel-pro'}),admin=await createDisposableAccount({prefix:'panel-admin',admin:true}),context=await browser.newContext({baseURL:origin}),other=await context.newPage();
 const pages=['?tab=pro_tools','/equipo','/menu','/lugar','/reservas-mesa','/asistente','/trabajo/'+crypto.randomUUID()];
 try{
  await db.from('profiles').update({is_provider:true,role:'professional'}).eq('id',pro.id).throwOnError();await db.from('pro_memberships').insert({user_id:pro.id,status:'active'}).throwOnError();await login(page.context(),pro);
  for(const prefix of ['','/en'])for(const path of pages){
   const html=await (await page.request.get(`${origin}${prefix}/dashboard/pro${path}`,{timeout:180000})).text();expect(html,prefix+path).not.toContain('data-negocio-panel');
   await page.goto(`${origin}${prefix}/dashboard/pro${path}`,{timeout:180000});await page.waitForTimeout(800);await expect(frame(page),prefix+path).toHaveCount(0);
  }
  await login(context,admin);await other.goto('/admin',{timeout:180000});await completeAdminMfa(other,admin.email);
  for(const width of [1280,390]){
   await other.setViewportSize({width,height:width===390?844:900});await other.goto('/admin',{timeout:180000});await other.waitForTimeout(3000);await shot(other,'admin',String(width));
   await other.goto(`${origin}/dashboard/pro?tab=pro_tools`,{timeout:180000});await expect(frame(other)).toHaveCount(1,{timeout:90000});await expect(other.locator('[data-pro-kept="pro_tools"]')).toHaveCount(1,{timeout:90000});await shot(other,'admin-en-mi-negocio',String(width));
  }
  for(const path of ['/lugar','/asistente']){await other.goto(`${origin}/dashboard/pro${path}`,{timeout:180000});await expect(frame(other),path).toHaveCount(1,{timeout:90000});}
 }finally{await context.close();await cleanupDisposableAccount(pro);await cleanupDisposableAccount(admin);}
});
