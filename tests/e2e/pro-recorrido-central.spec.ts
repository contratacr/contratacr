import {test,expect} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {gotoOK} from './helpers';
import {emptyBusiness} from '../../src/lib/pro/business';

// El recorrido central de «Administrar mi negocio» en modo sencillo (CRM sin factura electrónica, 2026-12-27):
// trabajo con fecha → recordatorio → terminado → importe → pago registrado → recibo. Un paso a la vez, sin quedarse sin salida.
test('del trabajo con fecha al recibo, con el siguiente paso siempre a la vista',async({page,baseURL})=>{
 test.setTimeout(420000);expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
 const owner=await createDisposableAccount({prefix:'pro-recorrido'}),db=regressionAdminClient(),client='cliente-'+crypto.randomUUID(),work=crypto.randomUUID();
 try{
  await db.from('profiles').update({is_provider:true,role:'professional'}).eq('id',owner.id).throwOnError();await db.from('pro_memberships').insert({user_id:owner.id,status:'active'}).throwOnError();
  await db.from('professionals').insert({profile_id:owner.id,category_id:'redes_internet',business_name:'Recorrido central',slug:'recorrido-'+owner.id,whatsapp:'',provincia_id:'al',canton_id:'al-al',verification_status:'pending',is_banned:false}).throwOnError();
  const account=await db.auth.admin.getUserById(owner.id);expect((await db.auth.admin.updateUserById(owner.id,{user_metadata:{...account.data.user!.user_metadata,is_provider:true}})).error).toBeNull();
  const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>{await page.context().addCookies(cookies.map(c=>({name:c.name,value:c.value,url:baseURL!,sameSite:'Lax' as const})));}}});
  expect((await auth.auth.signInWithPassword({email:owner.email,password:owner.password})).error).toBeNull();
  await db.from('pro_business_prefs').upsert({user_id:owner.id,simple_mode:true},{onConflict:'user_id'}).throwOnError();
  await db.from('pro_workspaces').insert({user_id:owner.id,document:{...emptyBusiness(),clients:[{id:client,name:'Cliente de prueba',email:'',phone:'80000000',notes:'',archived:false}]},revision:1}).throwOnError();
  await page.setViewportSize({width:390,height:844});
  await gotoOK(page,'/es/dashboard/pro?tab=pro_agenda');
  const agenda=await (await page.request.get('/api/pro/agenda?day=2030-03-04&month=2030-03&mode=day')).json();
  const saved=await page.request.patch('/api/pro/agenda',{headers:{origin:baseURL!},data:{revision:agenda.revision,work:{id:work,client:'Cliente de prueba',service:'Pintura de sala',stage:'scheduled',start:'2030-03-04T15:00:00.000Z',end:'2030-03-04T17:00:00.000Z',clientId:client,cancelled:false}}});
  expect(saved.status(),await saved.text()).toBe(200);

  await gotoOK(page,'/es/dashboard/pro/trabajo/'+work);
  const next=page.locator('[data-work-next-step]');
  // Antes de la visita: recordar la cita y avisar que va en camino, por WhatsApp.
  await expect(next.locator('[data-pro-whatsapp-template="reminder"]')).toHaveAttribute('href',/wa\.me\/50680000000/,{timeout:90000});
  await expect(next.locator('[data-pro-whatsapp-template="on_way"]')).toBeVisible();
  // Terminado sin importe: pide el importe, no dice que ya no se debe nada.
  await next.locator('[data-work-next-action="finish"]').click();
  await page.getByRole('button',{name:'Sí, finalizar',exact:true}).click();
  await next.locator('[data-work-next-action="amount"]').click({timeout:25000});
  let form=page.getByRole('dialog',{name:'Importe acordado'});await form.getByLabel('Monto en colones').fill('50000');await form.getByRole('button',{name:'Guardar'}).click();
  await expect(form).toHaveCount(0,{timeout:30000});
  // Con saldo: enviar el cobro o anotar el pago.
  await gotoOK(page,'/es/dashboard/pro/trabajo/'+work);
  await expect(next.locator('[data-pro-whatsapp-template="invoice"]')).toHaveAttribute('href',/50/,{timeout:60000});
  await next.locator('[data-work-next-action="collect"]').click();
  form=page.getByRole('dialog',{name:'Registrar abono'});await form.getByLabel('Monto en colones').fill('50000');await form.getByRole('button',{name:'Guardar'}).click();
  // El recibo es lo siguiente, sin buscarlo entre los movimientos.
  await page.locator('[data-payment-receipt]').click({timeout:60000});
  const receipt=page.getByRole('dialog',{name:'Recibo de pago'});await expect(receipt).toContainText('50.000',{timeout:30000});
  await expect(receipt.locator('[data-pro-whatsapp-template="receipt"]')).toHaveAttribute('href',/wa\.me\/50680000000/);
  // Pagado: el paso siguiente ya no pide nada.
  await gotoOK(page,'/es/dashboard/pro/trabajo/'+work);
  await expect(next).toContainText('no hay saldo pendiente',{timeout:60000});await expect(next.locator('[data-flow-step]')).toHaveAttribute('data-flow-step','paid');
 }finally{await cleanupDisposableAccount(owner);}
});
