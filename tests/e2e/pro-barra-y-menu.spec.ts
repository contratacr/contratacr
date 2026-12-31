import {test,expect,type BrowserContext,type Page} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {ownerFixture,local,login,origin,shot} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {proMenuGroups} from '../../src/lib/pro/pro-menu';
import {proOpenPhoneMenu} from './helpers';

// Owner 2026-12-29: the menu is the only place with the whole list; the home says what to do today; the header says where the person is; and
// nothing floats at the foot of a phone, in the app either (owner 2026-12-31). Pictures with ROUND2_SHOTS_DIR.
const HIDDEN=/Próximamente|Coming soon|factura(?:ción)? electrónica|electronic invoic|e-invoic|Cobros en línea|Online payments|Correo masivo|Email campaigns|QuickBooks|\bPro\b/i;
const label=(prefix:string)=>prefix+randomBytes(3).toString('hex');
/** The header is painted before its code arrives: tap until the menu answers. */
const openMenu=(page:Page)=>expect(async()=>{await page.locator('[data-negocio-menu]').dispatchEvent('click');await expect(page.locator('[data-negocio-menu-abierto]')).toBeVisible({timeout:3000});}).toPass({timeout:120000});
const settled=(page:Page)=>expect.poll(()=>page.evaluate(()=>[...document.querySelectorAll('[data-panel-loading],.animate-pulse')].some(e=>e.getClientRects().length)),{timeout:90000}).toBe(false);
const floating=(page:Page)=>page.locator('.ccr-native-bottom-nav, [data-directory-tabs], [data-barra-negocio]').filter({visible:true});
/** The downloaded app: its class is on the page before the first paint. */
const asApp=async(context:BrowserContext)=>{await context.addCookies([{name:'ccr_platform',value:'native',url:origin}]);await context.addInitScript(()=>localStorage.setItem('ccr:native-first-run-onboarding:v12','1'));};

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

 for(const en of [false,true])test(`The app: the ☰, the arrows and no bar at the foot [${en?'en':'es'}]`,async({page})=>{
  await page.setViewportSize({width:390,height:844});await asApp(page.context());const prefix=en?'/en':'/es',language=en?'en':'es';
  const f=await ownerFixture(page.context(),label('barra'));
  try{
   await page.goto(`${origin}${prefix}/dashboard/pro?tab=pro_tools`,{timeout:180000});await expect(page.locator('[data-pro-tools]')).toBeVisible({timeout:120000});await page.waitForTimeout(1500);
   const foot=()=>page.locator('#contenido').evaluate(node=>parseFloat(getComputedStyle(node).paddingBottom));
   await expect(floating(page)).toHaveCount(0);await openMenu(page);await page.goBack();await expect(page.locator('[data-negocio-menu-abierto]')).toHaveCount(0);expect(await foot()).toBeLessThanOrEqual(32);
   const trigger=page.locator('[data-negocio-menu]');await expect(trigger).toBeVisible();
   await shot(page,'app-inicio-'+language,'390');
   await openMenu(page);const menu=page.locator('[data-negocio-menu-abierto]');await page.waitForTimeout(400);
   await expect(menu.locator('[data-pro-hub-entry]').first()).toHaveText(en?'Home':'Inicio');expect(await menu.innerText()).not.toMatch(HIDDEN);
   await expect(menu.locator('[data-negocio-salir]')).toBeInViewport();
   await page.goBack();await expect(menu).toHaveCount(0);await expect(trigger).toBeVisible();
   await trigger.click();await menu.locator('[data-pro-hub-entry="customers"]').click();await expect(page).toHaveURL(/tab=pro_clients$/,{timeout:60000});await page.waitForTimeout(800);
   await expect(page.locator('[data-negocio-cabecera] [data-native-back]')).toBeVisible();await expect(floating(page)).toHaveCount(0);
   await page.locator('[data-negocio-cabecera] [data-native-back]').click();await expect(page).toHaveURL(/tab=pro_tools$/);
   // Mensajes, opened from here, is part of «Mi negocio»: no bar, and its arrow comes back.
   await page.locator('[data-negocio-avisos] a').first().click();await expect(page).toHaveURL(/\/mensajes/,{timeout:90000});
   await expect(page.locator('html[data-desde-mi-negocio]')).toHaveCount(1,{timeout:90000});await expect(floating(page)).toHaveCount(0);
   await shot(page,'app-mensajes-'+language,'390');
   await page.locator('header [data-native-back], header :is(button,a)[aria-label^="Volver"], header :is(button,a)[aria-label^="Back"]').filter({visible:true}).first().click();
   await expect(page).toHaveURL(/tab=pro_tools$/,{timeout:90000});await expect(floating(page)).toHaveCount(0);
   // Outside «Mi negocio» the bar of the app is the same as ever.
   await page.goto(`${origin}${prefix}/servicios`,{timeout:180000});await expect(page.locator('.ccr-native-bottom-nav')).toBeVisible({timeout:90000});
    await page.goto(`${origin}${prefix}/mensajes`,{timeout:180000});await expect(page.locator('.ccr-native-bottom-nav')).toBeVisible({timeout:90000});
   await expect(page.locator('html[data-desde-mi-negocio]')).toHaveCount(0);
  }finally{await f.cleanup();}
 });

 for(const en of [false,true])test(`A computer: the column has the whole menu [${en?'en':'es'}]`,async({page})=>{
  await page.setViewportSize({width:1280,height:900});const f=await ownerFixture(page.context(),label('columna')),prefix=en?'/en':'/es';
  try{
   await page.goto(`${origin}${prefix}/dashboard/pro?tab=pro_tools`,{timeout:180000});await expect(page.locator('[data-pro-hoy="listo"]')).toHaveCount(1,{timeout:120000});await settled(page);
   const column=page.locator('[data-negocio-lateral]');await expect(floating(page)).toHaveCount(0);await expect(column.locator('[data-pro-hub-entry]').first()).toHaveText(en?'Home':'Inicio');
   expect(await column.locator('[data-pro-menu-group] [data-pro-hub-entry]').allInnerTexts()).toEqual(proMenuGroups(en,null).flatMap(group=>group.items.map(item=>item.label)));
   await expect(column.locator('[data-negocio-salir]')).toBeInViewport();await expect(column).toContainText('Remodelaciones');expect(await page.locator('[data-negocio-panel]').innerText()).not.toMatch(HIDDEN);
   await shot(page,'inicio-'+(en?'en':'es'),'1280');
   await column.locator('[data-pro-hub-entry="help_center"]').click();await expect(page.locator('[data-guides]')).toBeVisible({timeout:90000});await shot(page,'ayuda-'+(en?'en':'es'),'1280');
  }finally{await f.cleanup();}
 });

 test('In the browser of a phone no bar floats: the menu is in the header and no room is left at the foot',async({page})=>{
  await page.setViewportSize({width:390,height:844});const f=await ownerFixture(page.context(),label('navegador'));
  try{
   await page.goto(`${origin}/es/dashboard/pro?tab=pro_tools`,{timeout:180000});await expect(page.locator('[data-pro-hoy="listo"]')).toHaveCount(1,{timeout:120000});await settled(page);
   await expect(floating(page)).toHaveCount(0);await expect(page.locator('[data-negocio-menu]')).toBeVisible();
   expect(await page.locator('#contenido').evaluate(node=>parseFloat(getComputedStyle(node).paddingBottom))).toBeLessThanOrEqual(32);
   await shot(page,'navegador-inicio','390');
   await page.locator('[data-negocio-menu]').click();const menu=page.locator('[data-negocio-menu-abierto]');await expect(menu).toBeVisible();await page.waitForTimeout(400);
  }finally{await f.cleanup();}
 });

 test('The phone menu closes with a swipe, and «Editar perfil» comes back here',async({page})=>{
  await page.setViewportSize({width:390,height:844});const f=await ownerFixture(page.context(),label('desliza'));
  try{
   await page.goto(`${origin}/es/dashboard/pro?tab=pro_tools`,{timeout:180000});await expect(page.locator('[data-pro-tools]')).toBeVisible({timeout:90000});await page.waitForTimeout(1500);
   await openMenu(page);const menu=page.locator('[data-negocio-menu-abierto]');await page.waitForTimeout(400);
   // A swipe to the left closes it, following the finger; a vertical drag is the list's scroll (owner 2026-12-31).
   const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
   const drag=async(from:[number,number],to:[number,number],midway?:()=>Promise<void>)=>{const at=(k:number)=>[{x:from[0]+(to[0]-from[0])*k,y:from[1]+(to[1]-from[1])*k,id:1}];await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:at(0)});for(let i=1;i<=10;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:at(i/10)});await page.waitForTimeout(16);}await midway?.();await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(500);};
   await drag([200,600],[190,300]);await expect(menu).toBeVisible();
   await drag([300,400],[270,400]);await expect(menu).toBeVisible();expect(Math.round((await menu.boundingBox())!.x)).toBe(0);
   await drag([300,400],[120,405],async()=>{expect((await menu.boundingBox())!.x).toBeLessThan(-100);});await expect(menu).toHaveCount(0);await expect(page).toHaveURL(/tab=pro_tools$/);
   // «Editar perfil», «Ver mi perfil» and the statistics open in this app, and their arrow comes back to this screen.
   const here=`${origin}/es/dashboard/pro?tab=pro_company&empresa=perfil`,arrow=page.locator('[data-ccr-section-back], [data-native-back="dashboard-section"]').filter({visible:true});
   await page.goto(here,{timeout:180000});
   for(const [name,there] of [['Editar perfil',/\/dashboard\/profesional\?.*tab=profile/],['Ver mi perfil',/\/profesionales\//],['Estadísticas de mi perfil',/tab=statistics/]] as const){
    const open=page.getByRole('button',{name}).or(page.getByRole('link',{name}));await open.first().click({timeout:90000});await expect(page).toHaveURL(there,{timeout:120000});await arrow.first().click({timeout:90000});
    await expect(page).toHaveURL(/\/dashboard\/pro\?tab=pro_company&empresa=perfil$/,{timeout:90000});
   }
  }finally{await f.cleanup();}
 });

 test('The home with nothing pending says so',async({page})=>{
  await page.setViewportSize({width:390,height:844});const f=await ownerFixture(page.context(),label('calma'));
  try{await page.goto(`${origin}/es/dashboard/pro?tab=pro_tools`,{timeout:180000});await expect(page.locator('[data-pro-hoy-vacio]')).toContainText('Hoy no tiene pendientes',{timeout:120000});await settled(page);await shot(page,'inicio-sin-pendientes','390');}finally{await f.cleanup();}
 });

 test('The computer account menu has «Mi negocio» only for who can open it, with no question of its own',async({page,browser})=>{
  const f=await ownerFixture(page.context(),label('cuenta')),plain=await createDisposableAccount({prefix:'cuenta-cliente'}),context=await browser.newContext({baseURL:origin}),other=await context.newPage();
  try{
   await login(context,plain);
   // The phone menu has no «Mi negocio» row since 2026-12-30: it is a row of Mi panel.
   for(const width of [1280])for(const [who,shown] of [[page,true],[other,false]] as const){
    await who.setViewportSize({width,height:width===390?844:900});const asked:string[]=[],listen=(request:{url:()=>string})=>{const path=new URL(request.url()).pathname;if(path.startsWith('/api/pro/'))asked.push(path);};who.on('request',listen);
    await who.goto(origin+'/es',{timeout:180000});await who.waitForTimeout(1500);
    await who.locator('[data-account-menu-button]').filter({visible:true}).first().click();
    const row=who.locator('[data-account-pro]').filter({visible:true});await who.waitForTimeout(700);
    await expect(row).toHaveCount(shown?1:0);if(shown){await expect(row).toHaveText('Mi negocio');await shot(who,'menu-de-la-cuenta',String(width));}
    expect(asked).toEqual([]);who.off('request',listen);
    if(shown){await row.click();await expect(who).toHaveURL(/\/dashboard\/pro/,{timeout:90000});await expect(who.locator('[data-negocio-panel]')).toBeVisible({timeout:90000});}
   }
  }finally{await context.close();await cleanupDisposableAccount(plain);await f.cleanup();}
 });

 test('A member sees in the menu only what its role opens',async({page,browser})=>{
  const f=await ownerFixture(page.context(),label('rol')),db=regressionAdminClient(),person=await createDisposableAccount({prefix:'rol-miembro'}),context=await browser.newContext({baseURL:origin}),other=await context.newPage();
  await asApp(context);
  try{
   await db.from('profiles').update({is_provider:true,role:'professional'}).eq('id',person.id).throwOnError();await login(context,person);
   await db.from('pro_company_members').insert({owner_id:f.owner.id,member_user_id:person.id,member_name:'Persona del equipo',member_email:person.email,role:'member'}).throwOnError();
   await context.addCookies([{name:'ccr_pro_ws',value:f.owner.id,url:origin,httpOnly:true,sameSite:'Lax'}]);await other.setViewportSize({width:390,height:844});
   await other.route('**/api/pro/team-roles**',async route=>{const answer=await route.fetch(),body=await answer.json();if(body?.workspace)body.workspace.denied={...body.workspace.denied,finance:['view']};await route.fulfill({response:answer,json:body});});
   await other.goto(`${origin}/es/dashboard/pro?tab=pro_tools`,{timeout:180000});await expect(other.locator('html[data-pro-denied~="finance:view"]')).toHaveCount(1,{timeout:90000});
   const menu=await proOpenPhoneMenu(other);for(const key of ['billing','payments','expenses','accounting'])await expect(menu.locator(`[data-pro-hub-entry="${key}"]`),key).toBeHidden();await expect(menu.locator('[data-pro-hub-entry="customers"]')).toBeVisible();
  }finally{await context.close();await cleanupDisposableAccount(person);await f.cleanup();}
 });
});
