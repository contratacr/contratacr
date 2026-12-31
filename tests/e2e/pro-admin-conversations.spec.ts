import {expect,test} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {completeAdminMfa} from './admin-mfa-helper';
import {cleanupDisposableAccount,createDisposableAccount} from './disposable-account';
import {local,origin,ownerFixture} from './pro-round2-fixture';

// Owner 2026-12-31: test conversations out of «Conversaciones por responder», without touching them (migration 893).
test.use({serviceWorkers:'block'});
test('waiting conversations: a test account is hidden and can be shown again',async({page},info)=>{
 local(info.project.use.baseURL);test.skip(info.project.name!=='chromium-mobile','One phone run.');test.setTimeout(300000);
 const tag=randomBytes(3).toString('hex');
 const f=await ownerFixture(page.context(),'conv'+tag),client=await createDisposableAccount({prefix:'conv-client'});
 const db=f.db,pro=await createDisposableAccount({prefix:'conv-pro'});
 try{
  await db.from('profiles').update({role:'admin'}).eq('id',f.owner.id).throwOnError();
  await db.from('profiles').update({full_name:'Cliente Prueba '+tag}).eq('id',client.id).throwOnError();
  await db.from('profiles').update({full_name:'Profesional Prueba '+tag,is_provider:true,role:'professional'}).eq('id',pro.id).throwOnError();
  const row=await db.from('professionals').insert({profile_id:pro.id,category_id:'desarrollo_web',business_name:'Conv '+tag,slug:'conv-'+pro.id,whatsapp:'',provincia_id:'al',canton_id:'al-at'}).select('id').single().throwOnError();
  const chat=await db.from('direct_conversations').insert({client_id:client.id,professional_id:row.data!.id,professional_profile_id:pro.id}).select('id').single().throwOnError();
  await db.from('direct_messages').insert({conversation_id:chat.data!.id,sender_id:client.id,body:'Hola'}).throwOnError();
  await page.goto(`${origin}/es/admin/conversaciones`);await completeAdminMfa(page,f.owner.email);
  await page.goto(`${origin}/es/admin/conversaciones`);
  const card=page.locator(`[data-waiting-conversation="${chat.data!.id}"]`);
  // Oldest first, 50 per page: this one is new, so it may be on a later page of a used database.
  for(let n=0;n<10;n++){await expect(page.getByText(/esperan? respuesta/).first()).toBeVisible({timeout:60000});if(await card.count())break;await page.getByRole('button',{name:'Siguiente'}).click();}
  await expect(card).toContainText(`Cliente Prueba ${tag} espera a Profesional Prueba ${tag}`);
  await page.screenshot({path:info.outputPath('conversaciones.png')});
  await card.locator(`[data-hide-test-account="${client.id}"]`).click();
  const list=page.locator('[data-hidden-test-accounts]');await list.locator('summary').click();
  await expect(list).toContainText('Cliente Prueba '+tag);await expect(card).toHaveCount(0);
  // The conversation is untouched and the account can come back.
  expect((await db.from('direct_messages').select('id').eq('conversation_id',chat.data!.id)).data).toHaveLength(1);
  await list.locator('li',{hasText:tag}).getByRole('button',{name:'Mostrar de nuevo'}).click();
  await expect(page.locator('li',{hasText:tag})).toHaveCount(0);
 }finally{await db.from('direct_conversations').delete().eq('client_id',client.id);await cleanupDisposableAccount(client);await cleanupDisposableAccount(pro);await f.cleanup();}
});
