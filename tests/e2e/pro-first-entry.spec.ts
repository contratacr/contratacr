import {test,expect} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {ownerFixture,local,origin} from './pro-round2-fixture';
import {regressionAdminClient} from './seed';

// Owner 2026-12-28: the first time in «Mi negocio» asks two questions, one per screen, once per account; the home has
// three large buttons that open the form of each thing.
const forms:[string,RegExp][]=[['lead',/Agregar solicitud/],['quote',/cotización/i],['appointment',/cita/i]];
test('First entry asks once and the three large buttons open their form',async({page},info)=>{
 test.setTimeout(400000);local(info.project.use.baseURL);
 const f=await ownerFixture(page.context(),'entrada'+randomBytes(3).toString('hex'));
 try{
  const admin=regressionAdminClient(),account=await admin.auth.admin.getUserById(f.owner.id);
  await admin.auth.admin.updateUserById(f.owner.id,{user_metadata:{...account.data.user!.user_metadata,pro_welcomed:null}});
  // The session keeps the metadata it was signed with: sign in again.
  await page.context().clearCookies();await (await import('./pro-round2-fixture')).login(page.context(),f.owner);
  await page.goto(`${origin}/es/dashboard/pro?tab=pro_tools`);
  const welcome=page.locator('[data-pro-welcome]');
  await expect(welcome).toHaveAttribute('data-pro-welcome','1',{timeout:120000});
  await page.screenshot({path:info.outputPath('pregunta-1.png')});
  await page.getByTestId('welcome-alone').click();
  await expect(welcome).toHaveAttribute('data-pro-welcome','2');
  await page.screenshot({path:info.outputPath('pregunta-2.png')});
  await page.locator('[data-welcome-skip]').click();await expect(welcome).toHaveCount(0);
  await expect.poll(async()=>(await admin.auth.admin.getUserById(f.owner.id)).data.user?.user_metadata?.pro_welcomed).toBe(true);
  await page.reload();
  await expect(page.locator('[data-pro-start-button]')).toHaveCount(3,{timeout:90000});
  await page.waitForTimeout(2500);await expect(welcome).toHaveCount(0);
  await page.screenshot({path:info.outputPath('inicio.png'),fullPage:true});
  for(const [key,title] of forms){
   await page.goto(`${origin}/es/dashboard/pro?tab=pro_tools`);
   await page.locator(`[data-pro-start-button="${key}"]`).click({timeout:90000});
   const dialog=page.getByRole('dialog').filter({visible:true}).first();
   await expect.soft(dialog,key).toBeVisible({timeout:90000});
   await expect.soft(dialog,key).toContainText(title);
   await page.waitForTimeout(1500);await page.screenshot({path:info.outputPath(`crear-${key}.png`)});
  }
 }finally{await f.cleanup();}
});
