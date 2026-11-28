import {test,expect} from 'playwright/test';
import {gotoOK,expectNoHorizontalOverflow,onAppPageError} from './helpers';
import {ownerFixture,local,origin,headersFor} from './pro-round2-fixture';
import {proMoney} from '../../src/lib/pro/money';

// Billing fix (migration 563): a progress invoice from the agreed amount does not add IVA on top of it. The agreed amount
// already includes IVA (it is what the customer pays); with the project's default IVA (13 %) the draft shows net + IVA =
// the agreed share. Without a default IVA nothing changes. Loopback only; nothing is issued, sent or charged.
for(const language of ['es','en'] as const)test(`Progress invoice from the agreed amount keeps the agreed total with the project IVA [${language}]`,async({page},info)=>{
 test.setTimeout(300000);local(info.project.use.baseURL);const en=language==='en',id=language+crypto.randomUUID().slice(0,6);
 const f=await ownerFixture(page.context(),id);
 try{
  const runtime:string[]=[];onAppPageError(page,message=>runtime.push(message));
  const owner=f.owner.id,headers=headersFor(f.owner);
  // Agreed amount ₡1.130.000 (IVA included) and the project's default IVA 08 (13 %).
  const revision=(await f.db.from('pro_workspace_core').select('revision').eq('user_id',owner).single().throwOnError()).data!.revision as number;
  expect((await f.db.rpc('pro_record_client_operation',{p_user:owner,p_input:{actionId:crypto.randomUUID(),clientId:f.clientId,workId:f.workId,kind:'agreement',amountCents:113000000,note:'Acuerdo con IVA'},p_revision:revision})).error).toBeNull();
  const detail=await page.request.get(origin+'/api/pro/project-details?'+new URLSearchParams({view:'detail',workId:f.workId}),{headers});expect(detail.status()).toBe(200);
  const saved=await page.request.post(origin+'/api/pro/project-details',{headers,data:{action:'save',actionId:crypto.randomUUID(),workId:f.workId,revision:(await detail.json()).details.revision,color:null,typeId:null,code:null,budgetCents:null,address:null,billingAddress:null,shippingAddress:null,defaultVatCode:'08',tags:[]}});
  expect(saved.status(),await saved.text()).toBe(200);
  const sources=async()=>(await f.db.rpc('pro_invoice_billing_sources',{p_user:owner,p_work:f.workId})).data as {fingerprint:string;agreement:{totalCents:number;billedBps:number}};
  expect((await sources()).agreement).toMatchObject({totalCents:113000000,billedBps:0});
  const bill=async(bps:number)=>{const r=await f.db.rpc('pro_invoice_billing_create',{p_user:owner,p_input:{action:'create_billing',requestId:crypto.randomUUID(),workId:f.workId,fingerprint:(await sources()).fingerprint,title:'Avance '+bps/100+' %',notes:'',lines:[],agreementBps:bps,timeIds:[],expenseIds:[]}});expect(r.error).toBeNull();return r.data as string;};
  const draft=async(draftId:string)=>(await f.db.from('pro_invoice_drafts').select('total_cents,tax_cents').eq('user_id',owner).eq('id',draftId).single().throwOnError()).data!;

  // 30 %: ₡339.000 billed = ₡300.000 + ₡39.000 IVA (before the fix: ₡339.000 + 13 % = ₡383.070).
  const first=await bill(3000);
  expect(await draft(first)).toEqual({total_cents:33900000,tax_cents:3900000});
  const line=(await f.db.from('pro_invoice_edited_lines').select('tax_treatment,tax_rate,unit_price,quantity').eq('user_id',owner).eq('draft_id',first).single().throwOnError()).data!;
  expect({treatment:line.tax_treatment,rate:Number(line.tax_rate),price:Number(line.unit_price),quantity:Number(line.quantity)}).toEqual({treatment:'vat',rate:13,price:300000,quantity:1});
  // The rest (70 %): the two drafts add up to exactly the agreed amount, IVA included.
  const rest=await bill(7000);const second=await draft(rest);
  expect(Math.abs(second.total_cents-79100000)).toBeLessThanOrEqual(1);
  expect((await draft(first)).total_cents+second.total_cents).toBeGreaterThanOrEqual(113000000-1);expect((await draft(first)).total_cents+second.total_cents).toBeLessThanOrEqual(113000000+1);
  expect((await sources()).agreement.billedBps).toBe(10000);

  // Panel: the costs view shows the draft with the agreed share as its total.
  await gotoOK(page,`/${language}/dashboard/pro?`+new URLSearchParams({tab:'pro_agenda',cita:f.workId,vistaTrabajo:'costs'}));
  await page.locator('[data-work-billing-open]').first().click({timeout:90000});
  const dialog=page.getByRole('dialog').last();await expect(dialog.locator(`[data-work-billing-draft="${first}"]`)).toContainText(proMoney(339000,en),{timeout:60000});
  await expectNoHorizontalOverflow(page);await page.screenshot({path:info.outputPath(`progress-invoice-vat-${language}.png`),fullPage:true});
  expect(runtime).toEqual([]);
 }finally{await f.cleanup();}
});
