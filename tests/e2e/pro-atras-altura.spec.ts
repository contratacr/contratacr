import {expect,test} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {ownerFixture,local,origin} from './pro-round2-fixture';

// Owner 2026-12-31: going back inside «Mi negocio» is one screen per gesture, and the screen comes back where it was left, at once.
test.describe('Mi negocio: going back keeps the place',()=>{
 test.beforeEach(({},info)=>{local(info.project.use.baseURL);test.setTimeout(600000);});

 test('the home comes back scrolled, in one entry per screen',async({page})=>{
  await page.setViewportSize({width:390,height:560});
  const f=await ownerFixture(page.context(),'alt'+randomBytes(3).toString('hex'));
  try{
   await page.goto(`${origin}/es/dashboard/pro?tab=pro_tools`,{timeout:180000});await expect(page.locator('[data-pro-hoy="listo"]')).toHaveCount(1,{timeout:120000});
   const titulo=page.locator('[data-panel-section-title]').filter({visible:true});
   const posicion=()=>page.evaluate(()=>Math.round(window.scrollY));
   await page.evaluate(()=>window.scrollTo({top:150,behavior:'instant'}));await expect.poll(posicion).toBe(150);
   const entradas=()=>page.evaluate(()=>(window as unknown as {navigation:{currentEntry:{index:number}}}).navigation.currentEntry.index);
   const antes=await entradas();
   await page.locator('[data-pro-tile="customers"]').click();await expect(titulo).toHaveText('Clientes');await expect.poll(posicion).toBe(0);
   expect(await entradas()).toBe(antes+1);
   // The first painted frame of the home is already at its place: no travel from the top.
   await page.evaluate(()=>{const w=window as unknown as {__alturas:number[]};w.__alturas=[];const mirar=()=>{if([...document.querySelectorAll('[data-pro-tile]')].some(e=>e.getClientRects().length))w.__alturas.push(Math.round(window.scrollY));requestAnimationFrame(mirar);};requestAnimationFrame(mirar);});
   await page.goBack();await expect(titulo).toHaveText('Mi negocio');await expect.poll(posicion).toBe(150);
   expect(await page.evaluate(()=>(window as unknown as {__alturas:number[]}).__alturas[0])).toBe(150);
   expect(await entradas()).toBe(antes);
  }finally{await f.cleanup();}
 });
});
