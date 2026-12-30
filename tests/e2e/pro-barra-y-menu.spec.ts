import {test,expect,type BrowserContext,type Page} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {ownerFixture,local,login,origin,shot} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {proMenuGroups} from '../../src/lib/pro/pro-menu';
import {proOpenPhoneMenu} from './helpers';
import {crTodayISO} from '../../src/lib/time-cr';

// Owner 2026-12-29: the menu is the only place with the whole list; the home says what to do today; the header says where the person is; and
// a phone has a bar with the sections of every day. Pictures with ROUND2_SHOTS_DIR.
const HIDDEN=/Próximamente|Coming soon|factura(?:ción)? electrónica|electronic invoic|e-invoic|Cobros en línea|Online payments|Correo masivo|Email campaigns|QuickBooks|\bPro\b/i;
const label=(prefix:string)=>prefix+randomBytes(3).toString('hex');
const settled=(page:Page)=>expect.poll(()=>page.evaluate(()=>[...document.querySelectorAll('[data-panel-loading],.animate-pulse')].some(e=>e.getClientRects().length)),{timeout:90000}).toBe(false);
const bar=(page:Page)=>page.locator('[data-barra-negocio]');
/** The bar is of the downloaded app only (owner 2026-12-30): the class it reads is on the page before the first paint. */
const asApp=async(context:BrowserContext)=>{await context.addCookies([{name:'ccr_platform',value:'native',url:origin}]);await context.addInitScript(()=>localStorage.setItem('ccr:native-first-run-onboarding:v12','1'));};
const offset=(page:Page)=>bar(page).evaluate(node=>new DOMMatrixReadOnly(getComputedStyle(node).transform).m42);

test('The menu follows a project from the request to the money, and names nothing that does not work',()=>{
 for(const en of [false,true])for(const simple of [false,true]){
  const groups=proMenuGroups(en,{menu:true,reservations:true,place:true},simple),keys=groups.flatMap(group=>group.items.map(item=>item.key));
  expect(new Set(keys).size).toBe(keys.length);
  expect(groups.flatMap(group=>[group.label,group.hint,...group.items.map(item=>item.label)]).join(' · ')).not.toMatch(HIDDEN);
  const flow=['leads','customers','agenda','quotes','projects','billing'];expect(keys.filter(key=>flow.includes(key))).toEqual(flow);
 }
 expect(proMenuGroups(false,null).map(group=>group.key)).toEqual(['sales','work','money','business','marketing','settings','help']);
});

test.describe('the panel',()=>{
 test.beforeEach(({},info)=>{local(info.project.use.baseURL);test.setTimeout(600000);});

 for(const en of [false,true])test(`A phone: home, header, menu and bar [${en?'en':'es'}]`,async({page})=>{
  await page.setViewportSize({width:390,height:844});await asApp(page.context());const prefix=en?'/en':'/es',language=en?'en':'es',day=crTodayISO();
  const f=await ownerFixture(page.context(),label('barra'),(document,{clientId})=>{document.work.push({id:crypto.randomUUID(),clientId,client:'Cliente de hoy',service:'Visita de hoy',stage:'scheduled',start:day+'T09:00:00-06:00',end:day+'T10:00:00-06:00',cancelled:false});});
  try{
   await page.goto(`${origin}${prefix}/dashboard/pro?tab=pro_tools`,{timeout:180000});await expect(bar(page)).toBeVisible({timeout:90000});await expect(page.locator('[data-pro-hoy="listo"]')).toHaveCount(1,{timeout:90000});await settled(page);
   // The home: three first actions and today; no list of sections and no row of tabs.
   await expect(page.locator('[data-pro-start-button]')).toHaveCount(3);await expect(page.locator('[data-pro-day-rows]')).toContainText('Visita de hoy');
   await expect(page.locator('[data-pro-tools] :is([data-pro-hub-group],[data-pro-hub-entry]), [data-negocio-riel]')).toHaveCount(0);
   // The header: the symbol of ContrataCR leads to its home, and the title says the name of the panel.
   await expect(page.locator('[data-negocio-cabecera] [data-negocio-marca]')).toHaveAttribute('href',en?'/en':'/');await expect(page.locator('[data-negocio-cabecera] [data-panel-section-title]')).toHaveText(en?'My business':'Mi negocio');
   // The bar takes the place of the one of ContrataCR, with its size.
   await expect(page.locator('.ccr-native-bottom-nav, [data-directory-tabs]').filter({visible:true})).toHaveCount(0);
   const options=bar(page).locator('[data-barra-negocio-opcion]');await expect(options).toHaveText(en?['Home','Customers','Appointments','Invoices','Menu']:['Inicio','Clientes','Citas','Cobros','Menú']);
   for(const option of await options.all()){const box=(await option.boundingBox())!;expect(box.height).toBeGreaterThanOrEqual(40);expect(box.width).toBeGreaterThanOrEqual(44);expect(await option.evaluate(node=>node.scrollWidth<=node.clientWidth),await option.innerText()).toBe(true);}
   await expect(bar(page).locator('[aria-current="page"]')).toHaveText(en?'Home':'Inicio');
   await shot(page,'inicio-'+language,'390');
   for(const [key,tab,title] of [['customers','pro_clients',en?'Customers':'Clientes'],['agenda','pro_agenda',en?'Appointments':'Citas'],['billing','pro_billing',en?'Invoices':'Cobros']] as const){
    await bar(page).locator(`[data-barra-negocio-opcion="${key}"]`).click();await expect(page).toHaveURL(new RegExp('tab='+tab+'$'),{timeout:60000});await expect(page.locator('[data-negocio-cabecera] [data-panel-section-title]')).toHaveText(title);
    await expect(bar(page).locator('[aria-current="page"]')).toHaveCount(1);await expect(bar(page).locator(`[data-barra-negocio-opcion="${key}"]`)).toHaveAttribute('aria-current','page');
    await expect(page.locator('[data-negocio-cabecera] [data-native-back]')).toBeVisible();await settled(page);
    // The last thing of the page ends above the bar.
    await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));await page.waitForTimeout(300);
    const gap=await page.evaluate(()=>{const node=document.querySelector<HTMLElement>('[data-barra-negocio]')!,top=innerHeight-node.offsetHeight+node.querySelector<HTMLElement>(':scope > div')!.offsetTop,last=[...document.querySelectorAll('#contenido :is(a,button,p,li,h2,h3)')].filter(node=>node.getClientRects().length&&getComputedStyle(node).position!=='fixed'&&!node.closest('.ccr-barra-accion,[data-boton-flotante]')).map(node=>node.getBoundingClientRect().bottom);return top-Math.max(...last);});
    if(await bar(page).isVisible())expect(gap,key+': covered by the bar').toBeGreaterThanOrEqual(0);
    await shot(page,key+'-'+language,'390');
    // Back at the top the bar is there again.
    await page.evaluate(()=>window.scrollTo(0,0));await expect.poll(()=>offset(page)).toBe(0);
   }
   // With the keyboard open the bar gives its place.
   // (Read in the same turn: viewport-environment.tsx puts the attribute back with the real keyboard.)
   expect(await page.evaluate(()=>{const html=document.documentElement,node=document.querySelector('[data-barra-negocio]')!,look=()=>getComputedStyle(node).display;const before=look();html.setAttribute('data-keyboard-visible','');const during=look();html.removeAttribute('data-keyboard-visible');return [before==='none',during==='none',look()==='none'];})).toEqual([false,true,false]);
   // The menu: every section, the way back at its foot, focus inside, and closed by Escape and by Back.
   // Only one way to it: the ☰ of the header waits for the screens where the bar steps aside.
   await expect(page.locator('[data-negocio-menu]')).toBeHidden();await page.evaluate(()=>document.body.classList.add('ccr-con-barra-accion'));await expect(page.locator('[data-negocio-menu]')).toBeVisible();await expect(bar(page)).toBeHidden();await page.evaluate(()=>document.body.classList.remove('ccr-con-barra-accion'));
   const trigger=bar(page).locator('[data-barra-negocio-opcion="menu"]');await trigger.click();const menu=page.locator('[data-negocio-menu-abierto]');await expect(menu).toBeVisible();await page.waitForTimeout(400);
   await expect(menu.locator('[data-pro-hub-entry]').first()).toHaveText(en?'Home':'Inicio');expect(await menu.innerText()).not.toMatch(HIDDEN);
   await expect(menu.locator('[data-negocio-salir]')).toBeInViewport();expect(await page.evaluate(()=>!!document.activeElement?.closest('[data-negocio-menu-abierto]'))).toBe(true);
   for(let i=0;i<6;i++)await page.keyboard.press('Shift+Tab');expect(await page.evaluate(()=>!!document.activeElement?.closest('[data-negocio-menu-abierto]'))).toBe(true);
   await shot(page,'menu-'+language,'390');
   await page.keyboard.press('Escape');await expect(menu).toHaveCount(0);await expect(trigger).toBeFocused();
   await trigger.click();await expect(menu).toBeVisible();await page.goBack();await expect(menu).toHaveCount(0);await expect(page).toHaveURL(/tab=pro_billing$/);
   await bar(page).locator('[data-barra-negocio-opcion="home"]').click();await expect(page).toHaveURL(/tab=pro_tools$/);
   // An old address of a group that is gone opens the home, not an empty screen.
   await page.goto(`${origin}${prefix}/dashboard/pro?tab=pro_tools&grupo=soon`,{timeout:180000});await expect(page.locator('[data-pro-start-button]')).toHaveCount(3,{timeout:90000});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  }finally{await f.cleanup();}
 });

 for(const en of [false,true])test(`A computer: the column has the whole menu and there is no bar [${en?'en':'es'}]`,async({page})=>{
  await page.setViewportSize({width:1280,height:900});const f=await ownerFixture(page.context(),label('columna')),prefix=en?'/en':'/es';
  try{
   await page.goto(`${origin}${prefix}/dashboard/pro?tab=pro_tools`,{timeout:180000});await expect(page.locator('[data-pro-hoy="listo"]')).toHaveCount(1,{timeout:120000});await settled(page);
   const column=page.locator('[data-negocio-lateral]');await expect(bar(page)).toBeHidden();await expect(column.locator('[data-pro-hub-entry]').first()).toHaveText(en?'Home':'Inicio');
   expect(await column.locator('[data-pro-menu-group] [data-pro-hub-entry]').allInnerTexts()).toEqual(proMenuGroups(en,null).flatMap(group=>group.items.map(item=>item.label)));
   await expect(column.locator('[data-negocio-salir]')).toBeInViewport();await expect(column).toContainText('Remodelaciones');expect(await page.locator('[data-negocio-panel]').innerText()).not.toMatch(HIDDEN);
   await shot(page,'inicio-'+(en?'en':'es'),'1280');
   await column.locator('[data-pro-hub-entry="help_center"]').click();await expect(page.locator('[data-guides]')).toBeVisible({timeout:90000});await shot(page,'ayuda-'+(en?'en':'es'),'1280');
  }finally{await f.cleanup();}
 });

 test('In the app the bar slides away while reading down and comes back on the way up, like the one of ContrataCR',async({page})=>{
  await page.setViewportSize({width:390,height:844});await asApp(page.context());const f=await ownerFixture(page.context(),label('retira'));
  try{
   await page.goto(`${origin}/es/dashboard/pro?tab=pro_tools`,{timeout:180000});await expect(bar(page)).toBeVisible({timeout:90000});await expect(page.locator('[data-pro-hoy="listo"]')).toHaveCount(1,{timeout:90000});await settled(page);
   // A long page, whatever this account has today.
   await page.evaluate(()=>{const space=document.createElement('div');space.style.height='2000px';document.querySelector('#contenido')!.appendChild(space);});
   await page.mouse.move(195,400);for(let i=0;i<6;i++){await page.evaluate(()=>window.scrollBy(0,80));await page.waitForTimeout(30);}
   await expect.poll(()=>offset(page)).toBeGreaterThan(44);await expect(page.locator('body')).toHaveClass(/ccr-barra-negocio-oculta/);
   await shot(page,'barra-retirada','390');
   for(let i=0;i<5;i++){await page.evaluate(()=>window.scrollBy(0,-40));await page.waitForTimeout(16);}
   await expect.poll(()=>offset(page)).toBe(0);await expect(page.locator('body')).not.toHaveClass(/ccr-barra-negocio-oculta/);
  }finally{await f.cleanup();}
 });

 test('In the browser of a phone no bar floats: the menu is in the header and no room is left at the foot',async({page})=>{
  await page.setViewportSize({width:390,height:844});const f=await ownerFixture(page.context(),label('navegador'));
  try{
   await page.goto(`${origin}/es/dashboard/pro?tab=pro_tools`,{timeout:180000});await expect(page.locator('[data-pro-hoy="listo"]')).toHaveCount(1,{timeout:120000});await settled(page);
   await expect(bar(page)).toBeHidden();await expect(page.locator('[data-negocio-menu]')).toBeVisible();
   expect(await page.locator('#contenido').evaluate(node=>parseFloat(getComputedStyle(node).paddingBottom))).toBeLessThanOrEqual(32);
   await shot(page,'navegador-inicio','390');
   await page.locator('[data-negocio-menu]').click();await expect(page.locator('[data-negocio-menu-abierto]')).toBeVisible();
  }finally{await f.cleanup();}
 });

 test('The home with nothing pending says so',async({page})=>{
  await page.setViewportSize({width:390,height:844});const f=await ownerFixture(page.context(),label('calma'));
  try{await page.goto(`${origin}/es/dashboard/pro?tab=pro_tools`,{timeout:180000});await expect(page.locator('[data-pro-hoy-vacio]')).toContainText('Hoy no tiene pendientes',{timeout:120000});await settled(page);await shot(page,'inicio-sin-pendientes','390');}finally{await f.cleanup();}
 });

 test('The account menu has «Mi negocio» only for who can open it, with no question of its own',async({page,browser})=>{
  const f=await ownerFixture(page.context(),label('cuenta')),plain=await createDisposableAccount({prefix:'cuenta-cliente'}),context=await browser.newContext({baseURL:origin}),other=await context.newPage();
  try{
   await login(context,plain);
   for(const width of [1280,390])for(const [who,shown] of [[page,true],[other,false]] as const){
    await who.setViewportSize({width,height:width===390?844:900});const asked:string[]=[],listen=(request:{url:()=>string})=>{const path=new URL(request.url()).pathname;if(path.startsWith('/api/pro/'))asked.push(path);};who.on('request',listen);
    await who.goto(origin+'/es',{timeout:180000});await who.waitForTimeout(1500);
    if(width===1280)await who.locator('[data-account-menu-button]').filter({visible:true}).first().click();else await who.locator('button[aria-label="Abrir menú"]').filter({visible:true}).first().click();
    const row=who.locator(width===1280?'[data-account-pro]':'[data-drawer-pro]').filter({visible:true});await who.waitForTimeout(700);
    await expect(row).toHaveCount(shown?1:0);if(shown){await expect(row).toHaveText('Mi negocio');await shot(who,'menu-de-la-cuenta',String(width));}
    expect(asked).toEqual([]);who.off('request',listen);
    if(shown){await row.click();await expect(who).toHaveURL(/\/dashboard\/pro/,{timeout:90000});await expect(who.locator('[data-negocio-panel]')).toBeVisible({timeout:90000});}
   }
  }finally{await context.close();await cleanupDisposableAccount(plain);await f.cleanup();}
 });

 test('A member sees in the menu and in the bar only what its role opens',async({page,browser})=>{
  const f=await ownerFixture(page.context(),label('rol')),db=regressionAdminClient(),person=await createDisposableAccount({prefix:'rol-miembro'}),context=await browser.newContext({baseURL:origin}),other=await context.newPage();
  await asApp(context);
  try{
   await db.from('profiles').update({is_provider:true,role:'professional'}).eq('id',person.id).throwOnError();await login(context,person);
   await db.from('pro_company_members').insert({owner_id:f.owner.id,member_user_id:person.id,member_name:'Persona del equipo',member_email:person.email,role:'member'}).throwOnError();
   await context.addCookies([{name:'ccr_pro_ws',value:f.owner.id,url:origin,httpOnly:true,sameSite:'Lax'}]);await other.setViewportSize({width:390,height:844});
   await other.route('**/api/pro/team-roles**',async route=>{const answer=await route.fetch(),body=await answer.json();if(body?.workspace)body.workspace.denied={...body.workspace.denied,finance:['view']};await route.fulfill({response:answer,json:body});});
   await other.goto(`${origin}/es/dashboard/pro?tab=pro_tools`,{timeout:180000});await expect(other.locator('html[data-pro-denied~="finance:view"]')).toHaveCount(1,{timeout:90000});
   await expect(bar(other).locator('[data-barra-negocio-opcion]').filter({visible:true})).toHaveText(['Inicio','Clientes','Citas','Menú']);
   const menu=await proOpenPhoneMenu(other);for(const key of ['billing','payments','expenses','accounting'])await expect(menu.locator(`[data-pro-hub-entry="${key}"]`),key).toBeHidden();await expect(menu.locator('[data-pro-hub-entry="customers"]')).toBeVisible();
  }finally{await context.close();await cleanupDisposableAccount(person);await f.cleanup();}
 });
});
