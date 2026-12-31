import {expect,test} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {completeAdminMfa} from './admin-mfa-helper';
import {local,origin,ownerFixture} from './pro-round2-fixture';

// Owner 2026-12-31: the administration panel has the same phone header and side menu as «Mi negocio».
test.use({serviceWorkers:'block'});
test('Admin on a phone: ☰ opens the side menu, it closes by swiping, and a section opens from it',async({page},info)=>{
 local(info.project.use.baseURL);test.skip((page.viewportSize()?.width??1366)>=640,'Phone menu');test.setTimeout(300000);
 const f=await ownerFixture(page.context(),'admin'+randomBytes(3).toString('hex'));
 try{
  await f.db.from('profiles').update({role:'admin'}).eq('id',f.owner.id).throwOnError();
  await page.goto(`${origin}/es/admin`);
  await completeAdminMfa(page,f.owner.email);
  const header=page.locator('[data-admin-cabecera]'),drawer=page.locator('[data-negocio-menu-abierto]');
  await expect(header).toBeVisible({timeout:90000});
  await expect(header.getByText('Panel admin',{exact:true})).toBeVisible();
  await expect(page.locator('nav.ccr-native-bottom-nav:visible')).toHaveCount(0);
  await page.screenshot({path:info.outputPath('admin-cabecera.png')});
  await header.locator('[data-admin-menu]').click();
  await expect(drawer).toBeVisible();await page.waitForTimeout(400);
  await page.screenshot({path:info.outputPath('admin-menu.png')});
  await drawer.evaluate(el=>{const t=(x:number)=>new Touch({identifier:1,target:el,clientX:x,clientY:300});
   const fire=(type:string,x:number)=>el.dispatchEvent(new TouchEvent(type,{bubbles:true,touches:type==='touchend'?[]:[t(x)],changedTouches:[t(x)]}));
   fire('touchstart',300);fire('touchmove',200);fire('touchend',120);});
  await expect(drawer).toHaveCount(0);
  await header.locator('[data-admin-menu]').click();
  await drawer.getByRole('link',{name:'Usuarios',exact:true}).click();
  await page.waitForURL(/\/admin\/usuarios/,{timeout:60000});
  await expect(drawer).toHaveCount(0);
  // One step back leaves the section: the menu left no entry behind.
  await page.goBack();
  await expect(page).toHaveURL(/\/admin\/?$/);
 }finally{await f.cleanup();}
});
