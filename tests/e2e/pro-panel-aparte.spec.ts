import {test,expect,type Page} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {ownerFixture,local,origin,shot} from './pro-round2-fixture';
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
   await page.locator('[data-negocio-menu]').click();const menu=page.locator('[data-negocio-menu-abierto]');await expect(menu).toBeVisible();await page.waitForTimeout(500);await shot(page,'menu',String(width));
   await page.goBack();await expect(menu).toHaveCount(0);await expect(page).toHaveURL(/tab=pro_tools$/);
   await page.locator('[data-negocio-menu]').click();await menu.locator('[data-pro-hub-entry="customers"]').click();
  }else await page.locator('[data-negocio-lateral] [data-pro-hub-entry="customers"]').click();
  await expect(title(page)).toHaveText('Clientes');await expect(page.locator('[data-same-frame]')).toHaveCount(1);await settled(page);
  await back(page).click();await expect(title(page)).toHaveText('Mi negocio');await expect(page).toHaveURL(/tab=pro_tools$/);
  if(phone)await back(page).click();else await page.locator('[data-negocio-salir]').click();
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
