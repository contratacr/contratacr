import {expect,test,type Page} from 'playwright/test';
import {randomUUID} from 'node:crypto';
import {regressionAdminClient} from './seed';
import {loginAs,gotoOK,elegir,esperarOpciones} from './helpers';

// The first day of a brand-new REAL business on an empty account, through the screens: customer, product,
// appointment, quote shared and accepted by the customer, project, task, hours, expense, invoice shown to the
// customer, manual payment, statistics, team invitation and payment plan. The e-mails are @example.com (not
// @contratacr.test) so the «Próximamente» gating applies, exactly as it would to a paying business. The other
// Pro specs load their customers straight into the database, which hid that none could be created on screen.
async function newClient(){
 const db=regressionAdminClient(),email=`cliente-${randomUUID().slice(0,8)}@example.com`,password=`Cliente!${randomUUID()}aA1`;
 const made=await db.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{role:'client',full_name:'María Cliente',onboarding_completed:true,cedula:''}});
 if(made.error)throw made.error;const id=made.data.user!.id;
 await db.from('profiles').upsert({id,email,full_name:'María Cliente',role:'client',is_provider:false,onboarding_completed:true},{onConflict:'id'}).throwOnError();
 return {id,email,password};
}
async function newBusiness(){
 const db=regressionAdminClient(),token=randomUUID().slice(0,8),email=`primer-dia-${token}@example.com`,password=`Primer!${randomUUID()}aA1`;
 const made=await db.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{role:'professional',full_name:'Negocio Primer Día',onboarding_completed:true,is_provider:true,cedula:''}});
 if(made.error)throw made.error;const id=made.data.user!.id;
 await db.from('profiles').upsert({id,email,full_name:'Negocio Primer Día',role:'professional',is_provider:true,onboarding_completed:true},{onConflict:'id'}).throwOnError();
 await db.from('professionals').insert({profile_id:id,category_id:'desarrollo_web',business_name:'Negocio Primer Día',slug:'primer-dia-'+token,whatsapp:'+50670009999',provincia_id:'al',canton_id:'al-at',verification_status:'pending',is_banned:false,is_available:false}).throwOnError();
 await db.from('pro_memberships').insert({user_id:id,status:'active'}).throwOnError();
 return {db,id,email,password,remove:async()=>{await db.auth.admin.deleteUser(id);}};
}
const open=async(page:Page,query:string)=>{await gotoOK(page,'/es/dashboard/pro?'+query);await page.waitForLoadState('networkidle').catch(()=>{});};

test('first day of a new business',async({page,browser,baseURL},info)=>{
 test.skip(info.project.name!=='chromium-desktop','Walks the computer layout; the phone navigation uses other controls.');
 test.setTimeout(360000);
 // This spec creates accounts with the service role: only ever against the local stack.
 expect(baseURL).toMatch(/^http:\/\/(?:127\.0\.0\.1|localhost):3185\/?$/);expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
 const biz=await newBusiness(),client=await newClient(),problems:string[]=[],extra=[client.id],customerContext=await browser.newContext();
 page.on('response',async r=>{const u=new URL(r.url());if(u.pathname.startsWith('/api/')&&r.status()>=400)problems.push(r.request().method()+' '+r.status()+' '+u.pathname+u.search+' '+(await r.text().catch(()=>'')).slice(0,160));});
 page.on('pageerror',e=>problems.push('PAGEERROR '+e.message));
 try{
  await loginAs(page,biz.email,biz.password);
  // 1. customer
  await open(page,'tab=pro_clients');
  await page.getByRole('button',{name:'Nuevo cliente',exact:true}).first().click();
  let d=page.getByRole('dialog');
  await d.getByLabel(/^Nombre/).first().fill('María Cliente');await d.getByLabel(/^Correo/).fill(client.email);
  await d.getByRole('button',{name:'Guardar',exact:true}).click();await expect(d).toHaveCount(0);
  await page.reload();await expect(page.getByRole('main')).toContainText('María Cliente');
  console.log('OK customer');
  // 2. product
  await open(page,'tab=pro_inventory');
  await page.getByRole('button',{name:'Nuevo producto o servicio',exact:true}).click();
  d=page.getByRole('dialog');await d.getByLabel('Nombre',{exact:true}).fill('Toma doble');await d.getByLabel(/^Precio unitario/).fill('4500');await d.getByLabel(/^Existencias iniciales/).fill('10');
  await d.getByRole('button',{name:'Guardar',exact:true}).click();await expect(d).toHaveCount(0);
  await page.reload();await expect(page.getByRole('main')).toContainText('Toma doble');
  console.log('OK product');
  // 3. appointment
  await open(page,'tab=pro_agenda');
  await page.getByRole('button',{name:'Nueva cita',exact:true}).first().click();d=page.getByRole('dialog',{name:'Nueva cita'});
  await esperarOpciones(d.getByLabel('Cliente',{exact:true}),2);await elegir(d.getByLabel('Cliente',{exact:true}),{label:'María Cliente'}).catch(async()=>{await elegir(d.getByLabel('Cliente',{exact:true}),{index:1});});
  await d.getByLabel('Proyecto',{exact:true}).fill('Visita de revisión');
  await d.getByRole('button',{name:'Guardar',exact:true}).click();await expect(d).toHaveCount(0,{timeout:20000});await page.waitForURL(/\/trabajo\//,{timeout:30000});
  // 4. quote
  await open(page,'tab=quotes');
  await page.getByRole('button',{name:'Nueva cotización',exact:true}).first().click();d=page.getByRole('dialog',{name:'Nueva cotización'});
  await elegir(d.getByLabel('Cliente',{exact:true}),{index:1});await d.getByLabel('Servicio o título').fill('Instalación eléctrica');await d.getByLabel('Descripción',{exact:true}).fill('Mano de obra');await d.getByLabel('Precio unitario',{exact:true}).fill('85000');
  await d.getByRole('button',{name:'Guardar borrador'}).click();await expect(page.getByRole('main')).toContainText('Instalación eléctrica');
  console.log('OK appointment and quote draft');
  await page.getByRole('article').filter({hasText:'Instalación eléctrica'}).getByRole('button',{name:'Vista previa'}).click();
  d=page.getByRole('dialog',{name:'Vista previa de la cotización'});
  const pdf=await page.request.get((await d.getByRole('link',{name:'Imprimir con su marca'}).getAttribute('href'))!);expect(pdf.status()).toBe(200);expect(await pdf.text()).toContain('Instalación eléctrica');
  await d.locator('[data-estimate-share-toggle]').click();
  // Without a linked account the dialog starts on «share by link»; this walk uses the e-mail and access code.
  await elegir(d.getByLabel('Destinatario de la cotización',{exact:true}),'manual');
  await d.getByRole('button',{name:'Enviar cotización'}).click();await page.getByRole('dialog',{name:'¿Compartir esta versión?'}).getByRole('button',{name:'Enviar cotización'}).click();
  await expect(page.getByLabel(/^Enlace del cliente/)).toHaveValue(/cotizaciones/);const link=await page.getByLabel(/^Enlace del cliente/).inputValue(),code=await page.getByLabel('Código de acceso').inputValue();
  console.log('OK quote shared');
  // 5. the customer opens the link and accepts
  const customer=await customerContext.newPage();
  customer.on('response',async r=>{const u=new URL(r.url());if(u.pathname.startsWith('/api/')&&r.status()>=400)problems.push('CUSTOMER '+r.request().method()+' '+r.status()+' '+u.pathname+u.search+' '+(await r.text().catch(()=>'')).slice(0,160));});
  await loginAs(customer,client.email,client.password);
  
  await customer.goto(link);await customer.locator('[data-estimate-claim-details] button[aria-expanded]').click();await customer.getByLabel('Código de acceso').fill(code);await customer.getByRole('button',{name:'Usar código'}).click();await customer.getByRole('dialog',{name:'¿Agregar esta cotización?'}).getByRole('button',{name:'Usar código'}).click();const printed=await customer.request.get((await customer.getByRole('link',{name:'Imprimir o guardar en PDF'}).getAttribute('href'))!);expect(printed.status()).toBe(200);
  await customer.getByRole('button',{name:'Aceptar cotización'}).click();
  const confirmAccept=customer.getByRole('dialog').filter({visible:true});await confirmAccept.last().waitFor();await confirmAccept.last().getByRole('button',{name:/Aceptar|Confirmar|Sí/}).last().click();
  await expect(customer.getByRole('main')).toContainText(/Aceptada/,{timeout:20000});console.log('OK customer accepted');
  // the professional sees it
  await open(page,'tab=quotes');await expect(page.getByRole('main')).toContainText(/Aceptada/);
  // 6. project
  await open(page,'tab=pro_projects');
  await page.getByRole('main').getByRole('button',{name:'Crear proyecto'}).first().click();d=page.getByRole('dialog',{name:'Crear proyecto'});
  await elegir(d.getByLabel('Cliente',{exact:true}),{index:1});await d.getByLabel('Nombre del proyecto o servicio').fill('Remodelación eléctrica');
  await d.getByRole('button',{name:'Crear proyecto'}).click();await page.waitForURL(/\/trabajo\//,{timeout:30000});
  const projectUrl=new URL(page.url()).pathname.replace(/\/(resumen|summary)$/,'');console.log('OK project '+projectUrl);
  // 7. task
  await open(page,'tab=pro_tasks');await page.getByRole('main').getByRole('button',{name:'Nueva tarea'}).first().click();await page.getByRole('article').filter({hasText:'Remodelación eléctrica'}).getByRole('button',{name:'Usar este proyecto'}).click();/* The form of that project arrives already open. */const task=page.getByRole('form',{name:'Nueva tarea'});await task.getByLabel('Tarea',{exact:true}).fill('Comprar materiales');await task.getByRole('button',{name:'Guardar'}).click();await expect(task).toHaveCount(0);
  await page.reload();await expect(page.getByRole('main')).toContainText('Comprar materiales');console.log('OK task');
  // 8. hours
    await gotoOK(page,projectUrl+'/time');const hours=page.getByRole('region',{name:'Horas'});await expect(hours).toBeVisible({timeout:30000});await hours.getByRole('button',{name:'Registrar tiempo'}).click();await hours.getByLabel('Horas (ej. 1,5)').fill('2');await hours.getByRole('button',{name:'Guardar',exact:true}).click();await expect(hours).toContainText(/2 h/,{timeout:20000});
  await page.reload();await expect(page.getByRole('region',{name:'Horas'})).toContainText(/2 h/,{timeout:30000});console.log('OK hours');
  // 9. expense with a new supplier
  await open(page,'tab=pro_expenses');await page.getByRole('button',{name:'Nuevo gasto',exact:true}).first().click();d=page.getByRole('dialog',{name:'Nuevo gasto'});
  await d.getByRole('button',{name:'Nuevo proveedor'}).click();await d.getByLabel('Nombre del proveedor').fill('Ferretería Central');await d.getByLabel('Concepto').fill('Cable y tomas');await d.getByLabel('Importe total ₡').fill('18500');
  await d.getByRole('button',{name:'Guardar',exact:true}).click();await expect(d).toHaveCount(0,{timeout:20000});
  await page.reload();await expect(page.getByRole('main')).toContainText('Cable y tomas');await expect(page.getByRole('main')).toContainText('Ferretería Central');console.log('OK expense and supplier');
  // 10. invoice draft from the project
  await open(page,'tab=pro_billing');await page.getByRole('button',{name:'Nuevo cobro',exact:true}).click();d=page.getByRole('dialog',{name:'Nuevo cobro'});
  await elegir(d.getByLabel('Cliente del cobro'),{index:1});await d.getByLabel('Concepto del cobro').fill('Instalación eléctrica');
  const saved=d.getByLabel('Agregar producto o servicio guardado');await esperarOpciones(saved,2);await elegir(saved,{index:1});await d.getByRole('button',{name:'Crear cobro'}).click();await expect(page.getByRole('dialog',{name:'Cobro',exact:true})).toBeVisible({timeout:30000});console.log('OK direct invoice draft');
  // 11. the project page: agreed amount, manual payment
  await gotoOK(page,projectUrl+'/costs');await page.getByRole('button',{name:'Definir importe para calcular resultado'}).click();d=page.getByRole('dialog',{name:'Importe acordado'});await d.getByLabel('Monto en colones').fill('96050');await d.getByRole('button',{name:'Guardar'}).click();await expect(d).toHaveCount(0,{timeout:20000});
  await expect(page.getByRole('region',{name:'Proyectos y saldos'})).toContainText('96.050');console.log('OK agreed amount');await page.waitForTimeout(2000);
  const row=page.getByText('Cotizar, cobrar o cambiar el importe',{exact:true}),bill=page.getByRole('button',{name:'Preparar cobro del proyecto'});if(!await bill.isVisible())await row.click();await bill.click();d=page.getByRole('dialog',{name:'Preparar cobro del proyecto'});await expect(d.getByRole('button',{name:'Crear cobro'})).toBeVisible({timeout:20000});await d.getByLabel('% de avance a cobrar').fill('100');await d.getByRole('button',{name:'Crear cobro'}).click();const invoiceDialog=page.getByRole('dialog',{name:'Cobro',exact:true});await expect(invoiceDialog).toContainText('96.050',{timeout:30000});const invoiceId=new URL(page.url()).searchParams.get('factura')!;console.log('OK invoice from project');
  await gotoOK(page,projectUrl+'/client');
  await page.getByRole('button',{name:'Invitar al cliente al proyecto'}).click();
  await expect(page.getByLabel('Enlace de invitación')).toHaveValue(/unirse-proyecto/,{timeout:20000});const invite=await page.getByLabel('Enlace de invitación').inputValue();console.log('OK invite created');
  await customer.goto(invite);await customer.getByRole('checkbox',{name:'Quiero unirme a este proyecto con esta cuenta'}).check();await customer.getByRole('button',{name:'Unirme al proyecto'}).click();await customer.getByRole('button',{name:'Ir a Mis proyectos'}).click();await customer.waitForTimeout(5000);const myProjects=customer.url();console.log('OK customer joined '+myProjects);
  // 12. the professional shows finances + the invoice, then records a payment
  await gotoOK(page,projectUrl+'/client');const finance=page.getByRole('switch',{name:/^Finanzas/});await expect(finance).toBeVisible({timeout:30000});const savedView=page.waitForResponse(r=>r.url().includes('/api/pro/client-dashboard')&&r.request().method()!=='GET',{timeout:20000});await finance.click();await page.getByRole('button',{name:'Guardar vista del cliente'}).click();expect((await savedView).status()).toBe(200);await page.reload();await expect(page.getByRole('switch',{name:/^Finanzas/})).toBeChecked({timeout:30000});console.log('OK client view saved');
  await gotoOK(page,projectUrl+'/costs?factura='+invoiceId);const draft=page.getByRole('dialog',{name:'Cobro',exact:true});
  await draft.getByRole('button',{name:'Mostrar en la cuenta del cliente'}).click();await expect(draft).toContainText('El cobro ya lo ve su cliente en el proyecto.',{timeout:20000});console.log('OK invoice shown to customer');
  await gotoOK(page,projectUrl+'/costs');const balances=page.getByRole('region',{name:'Proyectos y saldos'});await expect(balances).toContainText('96.050',{timeout:30000});
  await balances.getByRole('button',{name:'Registrar abono'}).click();d=page.getByRole('dialog',{name:'Registrar abono'});await d.getByLabel('Monto en colones').fill('40000');await d.getByRole('button',{name:'Guardar'}).click();await expect(d).toHaveCount(0,{timeout:20000});
  await page.reload();await expect(balances).toContainText('56.050',{timeout:30000});console.log('OK manual payment');
  // 13. the customer sees the invoice and the balance
  await customer.goto(myProjects);await customer.getByRole('button',{name:/Remodelación eléctrica/}).or(customer.getByRole('link',{name:/Remodelación eléctrica/})).first().click({timeout:30000});await expect(customer.getByRole('region',{name:'Finanzas del proyecto'})).toContainText('56.050',{timeout:30000});console.log('OK customer sees invoice and balance');
  // 14. statistics
  await open(page,'tab=pro_reports');await expect(page.getByRole('main')).toContainText('101.135',{timeout:30000});console.log('OK statistics');
  // 15. team invitation
  await open(page,'tab=pro_team');await page.getByRole('article').filter({hasText:'Remodelación eléctrica'}).getByRole('button',{name:'Administrar acceso'}).click();await page.getByRole('button',{name:'Crear invitación',disabled:false}).last().click();const member=await newClient();extra.push(member.id);await page.getByLabel('Correo',{exact:true}).fill(member.email);await page.getByRole('button',{name:'Crear código'}).click();await expect(page.getByLabel('Código de invitación',{exact:true})).toHaveValue(/^[a-f0-9]{64}$/,{timeout:20000});console.log('OK team invitation');
  // 16. «Próximamente»: the server refuses what is simulated for a real business
  const refused=await page.request.get('/api/pro/payment-links?view=reconciliation');expect(refused.status()).toBe(409);expect((await refused.json()).reason).toBe('coming_soon');console.log('OK online payments refused');
  // 17. payment plan on the project
  await gotoOK(page,projectUrl+'/costs');const newPlan=page.getByRole('button',{name:'Crear plan de pagos'});if(!await newPlan.isVisible())await page.getByText('Plan de pagos',{exact:true}).first().click();await newPlan.click();const plan=page.getByRole('dialog',{name:'Nuevo plan de pagos'});await plan.getByRole('button',{name:'Crear plan'}).click();await expect(plan).toHaveCount(0,{timeout:20000});
  await page.reload();const planRow=page.getByRole('main').getByText('Plan de pagos',{exact:true}).first();await expect(planRow).toBeVisible({timeout:30000});if(!await page.getByRole('region',{name:'Plan de pagos'}).isVisible())await planRow.click();await expect(page.getByRole('region',{name:'Plan de pagos'})).toContainText('18.68',{timeout:30000});console.log('OK payment plan');
  // A customer has no Pro membership, so /api/pro/access answers 403 for them; the one 409 above is asked on purpose.
  expect(problems.filter(line=>!line.includes('/api/pro/access')&&!line.includes('view=reconciliation'))).toEqual([]);
 }finally{
  console.log('PROBLEMS\n'+problems.join('\n'));await customerContext.close();await biz.remove().catch(()=>{});
  for(const id of extra)await biz.db.auth.admin.deleteUser(id).catch(()=>{});
 }
});
