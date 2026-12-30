import {expect,test} from 'playwright/test';
import {ownerFixture,origin} from './pro-round2-fixture';

/** «Crear cobro» from a project (2026-12-29: looked as if it never finished loading): with a slow answer it waits with one skeleton,
 * asks once, recovers from a failure, saves, and the saved one opens from Cobros. */
for(const width of [390,1280])test(`an invoice created from a project with slow answers is saved and opens again (${width})`,async({page})=>{
 test.setTimeout(300000);page.setDefaultNavigationTimeout(90000);await page.setViewportSize({width,height:900});const f=await ownerFixture(page.context(),'cobro');
 let delay=5000,fail=false;const asked:string[]=[];
 await page.route(/\/api\/pro\/invoice-drafts\?.*sourceId=/,async route=>{asked.push(route.request().url());await new Promise(done=>setTimeout(done,delay));if(fail){fail=false;await route.fulfill({status:500,json:{error:'No se pudo cargar'}});return;}await route.continue();});
 const form=page.locator('#pro-invoice-draft'),dialog=page.getByRole('dialog',{name:'Cobro',exact:true});
 const open=async()=>{await page.locator('[data-job-menu]').getByRole('button').filter({visible:true}).first().click({timeout:60000});await page.getByRole('menuitem',{name:'Crear cobro',exact:true}).filter({visible:true}).click();};
 try{
  await page.goto(`${origin}/es/dashboard/pro/trabajo/${f.workId}`);await expect(page.locator('[data-job-gate="open"]')).toBeVisible({timeout:90000});
  for(let turn=0;turn<3;turn++){
   asked.length=0;fail=turn===1;await open();await expect(dialog.locator('[data-panel-loading]')).toBeVisible({timeout:15000});await expect(form).toHaveCount(0);
   if(turn===1){await expect(dialog.getByRole('button',{name:'Volver a cargar',exact:true})).toBeEnabled({timeout:20000});await dialog.getByRole('button',{name:'Volver a cargar',exact:true}).click();}
   await expect(form).toBeVisible({timeout:20000});await expect(dialog).toHaveCount(1);expect(asked.length).toBeLessThanOrEqual(turn===1?3:2);
   if(turn<2){await dialog.getByRole('button',{name:'Cerrar',exact:true}).click();await expect(dialog).toHaveCount(0);await expect(page.locator('[data-job-workspace-nav]')).toBeVisible();}
  }
  delay=0;
  await form.getByLabel('Concepto del cobro',{exact:true}).fill('zx concepto');await form.getByLabel('Total previsto en colones',{exact:true}).fill('45000');await form.getByLabel('Notas del cobro (opcional)',{exact:true}).fill('zx notas del cobro');
  await dialog.getByRole('button',{name:/^(Guardar|Crear) cobro$/}).click();
  await expect.poll(async()=>(await f.db.from('pro_invoice_drafts').select('title,notes,total_cents,work_id').eq('user_id',f.owner.id)).data,{timeout:30000}).toEqual([{title:'zx concepto',notes:'zx notas del cobro',total_cents:4500000,work_id:f.workId}]);
  await page.goto(`${origin}/es/dashboard/pro?tab=pro_billing`).catch(()=>page.goto(`${origin}/es/dashboard/pro?tab=pro_billing`));
  await page.getByRole('button',{name:'Editar cobro: zx concepto',exact:true}).click({timeout:60000});await expect(dialog).toBeVisible();
  // On phones its data is folded; on computers it is in view.
  const data=dialog.getByRole('button',{name:'Datos del cobro',exact:true});await expect(form.or(data).first()).toBeAttached({timeout:30000});if(await data.isVisible()&&await data.getAttribute('aria-expanded')!=='true')await data.click();
  await expect(form.getByLabel('Concepto del cobro',{exact:true})).toHaveValue('zx concepto');await expect(form.getByLabel('Notas del cobro (opcional)',{exact:true})).toHaveValue('zx notas del cobro');
 }finally{await f.cleanup();}
});
