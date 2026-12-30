import {test,expect} from 'playwright/test';
import {expectNoHorizontalOverflow,gotoOK} from './helpers';
import {local,origin,ownerFixture,shot} from './pro-round2-fixture';

// 2026-12-30: a project may be charged as a whole and also by progress, for extras. It is not prevented, but whoever charges reads it before
// (src/components/pro/over-agreed.tsx). Disposable account, loopback only; nothing is issued, e-mailed or charged.
test.beforeEach(({},info)=>{local(info.project.use.baseURL);test.setTimeout(600000);});
for(const language of ['es','en'] as const)test(`Charging over the agreed amount is said before saving, and may go on [${language}]`,async({page},info)=>{
 const en=language==='en',project=info.project.name,f=await ownerFixture(page.context(),`dem${language}`),headers={Origin:origin,'X-Pro-Expected-Actor':f.owner.id},query='?'+new URLSearchParams({kind:'work',sourceId:f.workId});
 try{
  const agreed=await page.request.post('/api/pro/client-operations',{headers,data:{kind:'agreement',clientId:f.clientId,workId:f.workId,actionId:crypto.randomUUID(),revision:1,amountCents:10000000}});expect(agreed.status(),await agreed.text()).toBe(200);
  const costs=`/${language}/dashboard/pro?`+new URLSearchParams({tab:'pro_agenda',cita:f.workId,vistaTrabajo:'costs'}),dialog=page.getByRole('dialog',{name:en?'Bill from project':'Preparar cobro del proyecto'}),warning=page.locator('[data-over-agreed]'),percent=dialog.getByLabel(en?'Progress % to bill':'% de avance a cobrar');
  const open=async()=>{await gotoOK(page,costs);await page.locator('[data-work-billing-open]').first().click();await expect(dialog).toBeVisible();};
  // All of it for the first time: nothing to say.
  await open();await percent.fill('100');await expect(dialog.locator('[data-work-billing-estimate]')).toHaveText(en?'₡100,000':'₡100.000');await page.waitForTimeout(1500);await expect(warning).toHaveCount(0);
  // Charged as a whole, and then half of it by progress.
  const source=(await (await page.request.get('/api/pro/invoice-drafts'+query)).json()).source,whole=await page.request.post('/api/pro/invoice-drafts',{headers,data:{action:'create',kind:'work',sourceId:f.workId,clientId:source.clientId,fingerprint:source.fingerprint,title:'Trabajo entero',notes:'',receiver:source.receiver}});expect(whole.status(),await whole.text()).toBe(200);
  await open();await percent.fill('50');await expect(dialog.locator('[data-over-agreed]')).toContainText(en?'This invoice goes over the agreed amount':'Con este cobro se pasa de lo acordado');
  await expect(dialog.locator('[data-over-agreed]')).toContainText(en?'Agreed: ₡100,000. Other invoices for this project: ₡100,000. This invoice: ₡50,000.':'Acordado: ₡100.000. Otros cobros de este proyecto: ₡100.000. Este cobro: ₡50.000.');
  await dialog.locator('[data-over-agreed]').scrollIntoViewIfNeeded();await shot(page,`cobro-de-mas-avance-${language}`,project);await expectNoHorizontalOverflow(page);
  // It goes on, and the invoice says it too.
  await dialog.locator('[data-work-billing-create]').click();await expect(page).toHaveURL(/factura=[0-9a-f-]{36}/);const invoice=page.getByRole('dialog',{name:en?'Invoice':'Cobro',exact:true});
  await expect(invoice.locator('[data-over-agreed]')).toBeVisible({timeout:45000});await invoice.locator('[data-over-agreed]').scrollIntoViewIfNeeded();await shot(page,`cobro-de-mas-cobro-${language}`,project);await expectNoHorizontalOverflow(page);
 }finally{await f.cleanup();}
});
