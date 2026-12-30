import {test,expect} from 'playwright/test';
import {collectPageErrors,gotoOK,expectNoHorizontalOverflow} from './helpers';
import {ownerFixture,local,headersFor,origin,shot} from './pro-round2-fixture';

// Round 13 (row 74): the saved progress of the old training and Pro support on the platform's
// own ticket thread (topic "pro", priority, first-response TARGET). Disposable accounts, loopback only; no email goes out.
for(const language of ['es','en'] as const)test(`Round 13: training marks and one support for both spaces [${language}]`,async({page},info)=>{
 test.setTimeout(600000);local(info.project.use.baseURL);const en=language==='en',label=language+crypto.randomUUID().slice(0,6),t=(es:string,english:string)=>en?english:es;
 const f=await ownerFixture(page.context(),label);
 try{
  const errors=collectPageErrors(page),h=headersFor(f.owner),url=(view:string)=>`/${language}/dashboard/pro?`+new URLSearchParams({tab:'pro_company',empresa:view});
  // (1) The guides have their own spec (pro-guias.spec.ts). What was marked in the old training stays in the account.
  const training=origin+'/api/pro/company-training',marks=async()=>(await f.db.from('pro_training_progress').select('lesson_key').eq('owner_id',f.owner.id)).data;
  expect((await page.request.post(training,{headers:h,data:{lessonKey:'l_first_quote',completed:true}})).status()).toBe(200);expect(await marks()).toEqual([{lesson_key:'l_first_quote'}]);
  expect((await page.request.post(training,{headers:h,data:{lessonKey:'no_existe',completed:true}})).status()).toBe(400);
  expect((await page.request.post(training,{headers:{Origin:'https://evil.test'},data:{lessonKey:'l_team',completed:true}})).status()).toBe(403);
  expect((await page.request.post(training,{headers:h,data:{lessonKey:'l_first_quote',completed:false}})).status()).toBe(200);expect(await marks()).toEqual([]);
  // (3) Support is the one of Mi panel (owner 2026-12-30): same cases on both sides, those of «Mi negocio» marked.
  await f.db.from('support_tickets').insert({user_id:f.owner.id,name:'Ana',email:f.owner.email??'ana@contratacr.test',subject:'Caso de Mi panel',message:'Escrito desde Mi panel.',topic:'subject5',last_reply_role:'user'}).throwOnError();
  await gotoOK(page,url('soporte'));
  const hub=page.locator('[data-company-hub="soporte"]');await expect(hub.getByText('Escrito desde Mi panel.')).toBeVisible({timeout:90000});
  await hub.getByRole('button',{name:t('Contactar soporte','Contact support')}).click();
  const dialog=page.getByRole('dialog');await dialog.locator('[data-campo="subject"]').click();
  await page.getByRole('option').last().click();await dialog.locator('[data-campo="message"]').fill(t('No me carga la cotización.','My quote does not load.'));
  await expect(dialog.locator('[data-campo="name"]')).not.toHaveValue('');await dialog.locator('button[type=submit]').click();
  await expect(hub.locator('[data-tiquete-negocio]')).toHaveCount(1,{timeout:60000});
  expect((await f.db.from('support_tickets').select('topic,pro_priority').eq('user_id',f.owner.id).eq('topic','pro').single()).data).toMatchObject({topic:'pro',pro_priority:null});
  await expect(hub.locator('[data-tiquete]')).toHaveCount(2);await expect(page.locator('[data-sla-target]')).toHaveCount(0);
  await gotoOK(page,`/${language}/dashboard/profesional?tab=soporte`);
  await expect(page.locator('[data-tiquete]')).toHaveCount(2,{timeout:90000});await expect(page.locator('[data-tiquete-negocio]')).toHaveCount(1);
  // A suggestion (owner 2026-12-29), from Mi panel too: a case like any other, told apart by its subject.
  await page.getByRole('button',{name:t('Contactar soporte','Contact support')}).click();
  const form=page.locator('form').filter({has:page.locator('[data-campo="message"]')});
  await form.getByRole('button',{name:t('Tengo una sugerencia','I have a suggestion')}).click();
  await form.getByLabel(t('¿Qué le gustaría tener?','What would you like to have?')).fill(t('Recordatorios por correo','Email reminders'));
  await form.getByLabel(t('¿Para qué lo usaría?','What would you use it for?')).fill(t('Para no olvidar las visitas.','So I do not forget visits.'));
  await expect(form.locator('[data-campo="name"]')).not.toHaveValue('');await shot(page,'sugerencia-'+language,info.project.name);
  await form.locator('button[type=submit]').click();
  await expect(page.locator('[data-tiquete]')).toHaveCount(3,{timeout:60000});
  expect((await f.db.from('support_tickets').select('subject').eq('user_id',f.owner.id).like('subject',t('Sugerencia:','Suggestion:')+'%').single()).data!.subject).toContain(t('Recordatorios por correo','Email reminders'));
  await expectNoHorizontalOverflow(page);
  // Validation and the open-ticket cap.
  expect((await page.request.post(origin+'/api/pro/company-support',{headers:h,data:{subject:'x',message:'hola',priority:'normal'}})).status()).toBe(400);
  expect((await page.request.post(origin+'/api/pro/company-support',{headers:h,data:{subject:'Asunto válido',message:'Mensaje válido',priority:'high'}})).status()).toBe(400);
  expect(errors()).toEqual([]);
 }finally{await f.cleanup();}
});
