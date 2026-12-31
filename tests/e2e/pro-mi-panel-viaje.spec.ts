import {expect,test} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {local,origin,ownerFixture} from './pro-round2-fixture';

// Owner 2026-12-31: «se traba mi panel y todo click que uno quiera hacer haga el intento de clickear en mi negocio». «Mi
// negocio» is another page: while it loads, Mi panel stays on sight and answers. The last tap wins.
test.use({serviceWorkers:'block'});
test('Mi panel: while «Mi negocio» loads, tapping another row cancels that trip',async({page},info)=>{
 local(info.project.use.baseURL);test.skip((page.viewportSize()?.width??1366)>=640,'Phone menu');test.setTimeout(300000);
 const f=await ownerFixture(page.context(),'viaje'+randomBytes(3).toString('hex'));
 try{
  await page.goto(`${origin}/es/dashboard/profesional`);
  const negocio=page.locator('[data-testid="panel-tab-pro_tools"]:visible'),otra=page.locator('[data-testid="panel-tab-tools"]:visible');
  await expect(negocio).toBeVisible({timeout:90000});await expect(otra).toBeVisible();
  await otra.scrollIntoViewIfNeeded();await page.waitForTimeout(3000);
  const destino=(await otra.boundingBox())!;
  let pedida=false;
  await page.route(/\/dashboard\/pro\?/,async route=>{pedida=true;await new Promise(listo=>setTimeout(listo,5000));await route.continue().catch(()=>{});});
  await negocio.tap({noWaitAfter:true});
  await expect.poll(()=>pedida).toBe(true);
  // By position: a locator would wait for the pending page.
  await page.touchscreen.tap(destino.x+80,destino.y+destino.height/2);
  await page.waitForTimeout(8000);
  expect(new URL(page.url()).pathname).toBe('/dashboard/profesional');
  expect(new URL(page.url()).searchParams.get('tab')).toBe('tools');
  // And it is not left stuck: «Mi negocio» can be asked for again.
  await page.unrouteAll({behavior:'ignoreErrors'});
  await page.goBack();
  await negocio.tap();
  await page.waitForURL(/\/dashboard\/pro\?tab=pro_tools/,{timeout:60000});
 }finally{await f.cleanup();}
});
