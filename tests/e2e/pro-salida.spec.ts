import {test,expect,type Page} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {ownerFixture,local,origin} from './pro-round2-fixture';

// «Volver a Mi panel» leaves «Mi negocio» from any of its screens (it went one section back, 2026-12-29), and leaves none of its entries
// behind: the arrow of Mi panel and the browser's Back never come back in.
const frame=(page:Page)=>page.locator('[data-negocio-panel]');
const ready=(page:Page,tab:string)=>expect(page.locator(`[data-pro-kept="${tab}"]`)).toHaveCount(1,{timeout:90000});
const outside=async(page:Page,name:string)=>{await expect(page,name).toHaveURL(/\/dashboard\/profesional(?:\?|$)/,{timeout:60000});await expect(page.getByTestId('panel-tab-pro_tools').filter({visible:true}),name).toBeVisible({timeout:90000});await page.waitForTimeout(1200);expect(new URL(page.url()).pathname,name).toMatch(/\/dashboard\/profesional$/);await expect(frame(page)).toHaveCount(0);};
test.beforeEach(({},info)=>{local(info.project.use.baseURL);test.setTimeout(600000);});

for(const phone of [false,true])test(`Mi negocio is left from every screen, without a loop [${phone?'phone':'computer'}]`,async({page})=>{
 await page.setViewportSize(phone?{width:390,height:844}:{width:1280,height:900});const f=await ownerFixture(page.context(),'salida'+randomBytes(3).toString('hex'));
 // The way in is not what is measured: a development server that drops a connection is asked again.
 const enter=()=>expect(async()=>{await page.goto(`${origin}/empleos`,{timeout:180000});await page.goto(`${origin}/dashboard/profesional`,{timeout:180000});const row=page.getByTestId('panel-tab-pro_tools').filter({visible:true});await expect(row).toBeVisible({timeout:30000});await page.waitForTimeout(800);await row.click();await expect(page).toHaveURL(/\/dashboard\/pro\?tab=pro_tools$/,{timeout:30000});await expect(page.locator('[data-pro-kept="pro_tools"]')).toHaveCount(1,{timeout:30000});}).toPass({timeout:240000});
 const open=async(key:string,tab:string)=>{if(phone){await page.locator('[data-barra-negocio-opcion="menu"]').click();await page.locator(`[data-negocio-menu-abierto] [data-pro-hub-entry="${key}"]`).click();}else await page.locator(`[data-negocio-lateral] [data-pro-hub-entry="${key}"]`).click();await expect(page).toHaveURL(new RegExp('tab='+tab+'$'),{timeout:30000});await ready(page,tab);};
 const home=async()=>{if(phone){await page.locator('[data-barra-negocio-opcion="menu"]').click();await page.locator('[data-negocio-menu-abierto] [data-pro-hub-entry="home"]').click();}else await page.locator('[data-negocio-lateral] [data-pro-hub-entry="home"]').click();await expect(page).toHaveURL(/tab=pro_tools$/);};
 const link=async()=>{if(phone){await page.locator('[data-barra-negocio-opcion="menu"]').click();await page.locator('[data-negocio-menu-abierto] [data-negocio-salir]').click({noWaitAfter:true});}else await page.locator('[data-negocio-lateral] [data-negocio-salir]').click({noWaitAfter:true});};
 const arrow=()=>page.locator('[data-negocio-cabecera] [data-native-back]').click();
 /** Out for good: Back in the browser goes to what was before Mi panel. */
 const noLoop=async(name:string,before:RegExp)=>{await page.goBack();await expect(page,name+': Back').toHaveURL(before,{timeout:30000});await expect(frame(page)).toHaveCount(0);};
 try{
  await enter();await open('customers','pro_clients');await link();await outside(page,'section');await noLoop('section',/\/empleos/);
  await enter();await open('customers','pro_clients');await open('agenda','pro_agenda');await open('projects','pro_projects');await link();await outside(page,'three sections');await noLoop('three sections',/\/empleos/);
  await enter();await link();await outside(page,'home');await noLoop('home',/\/empleos/);
  if(phone){
   await enter();await open('customers','pro_clients');await home();await link();await outside(page,'the home after a section');
   const up=page.locator('[data-native-back], [data-ccr-section-back]').filter({visible:true});if(await up.count()){await up.first().click();await page.waitForTimeout(2000);}await expect(frame(page),'the arrow of Mi panel').toHaveCount(0);
   await enter();await open('customers','pro_clients');await arrow();await expect(page).toHaveURL(/tab=pro_tools$/);/* The home has the logo in place of the arrow. */await expect(page.locator('[data-negocio-cabecera] [data-native-back]')).toHaveCount(0);await link();await outside(page,'arrow, menu');await noLoop('arrow, menu',/\/empleos/);
  }
  // After a project opened by its address (another document), and one opened from the list.
  await enter();await open('projects','pro_projects');await page.goto(`${origin}/dashboard/pro/trabajo/${f.workId}`,{timeout:180000});await expect(page.locator('[data-job-route]')).toBeVisible({timeout:120000});await open('customers','pro_clients');await link();await outside(page,'after a project');
  await enter();await open('projects','pro_projects');await page.locator(`[data-project-card="${f.workId}"]`).getByText('Remodelación de cocina').first().click();await expect(page).toHaveURL(new RegExp('/trabajo/'+f.workId+'(?:[?]|$)'),{timeout:60000});await expect(page.locator('[data-job-route]')).toBeVisible({timeout:120000});await link();await outside(page,'from a project');await noLoop('from a project',/\/empleos/);
  // Opened by its address, with nothing of Mi panel behind: Mi panel takes the place of the panel.
  await page.goto(`${origin}/empleos`,{timeout:180000});await page.goto(`${origin}/dashboard/pro?tab=pro_clients`,{timeout:180000});await ready(page,'pro_clients');await open('agenda','pro_agenda');await link();await outside(page,'direct');await noLoop('direct',/\/empleos/);
  // An editor with something written keeps the screen, and lets go once it is discarded.
  await enter();await open('customers','pro_clients');await page.getByRole('button',{name:'Nuevo cliente',exact:true}).click();const form=page.getByRole('dialog',{name:'Nuevo cliente',exact:true});await form.getByLabel('Nombre',{exact:true}).fill('SIN GUARDAR');const here=page.url();
  await page.locator(phone?'[data-negocio-cabecera] [data-native-back]':'[data-negocio-lateral] [data-negocio-salir]').dispatchEvent('click');await page.waitForTimeout(1000);expect(page.url()).toBe(here);await expect(form).toBeVisible();await expect(form.getByRole('alert')).toContainText('Guarde o cancele');
  await form.getByRole('button',{name:'Cancelar',exact:true}).click();await page.getByRole('dialog').last().getByRole('button',{name:'Descartar cambios',exact:true}).click();await expect(form).toHaveCount(0);await page.waitForTimeout(500);await link();await outside(page,'after discarding');await noLoop('after discarding',/\/empleos/);
 }finally{await f.cleanup();}
});
