import {expect,test,type Locator,type Page} from 'playwright/test';
import {elegir} from './helpers';
import {ownerFixture,origin,type Owner} from './pro-round2-fixture';

/**
 * «Más datos» only hides what is optional (2026-12-29): what is typed there is saved also when it is closed again, a form
 * saves without ever opening it, and changing one visible field later loses nothing that is hidden. Read from the database.
 */
const TABLES=['pro_workspaces','pro_clients','pro_lead_center_records','pro_private_estimates','pro_private_estimate_items','pro_work_tasks','pro_internal_expenses','pro_expense_suppliers'];
async function stored(f:Owner){
 const out:string[]=[];
 for(const table of TABLES)for(const column of ['user_id','owner_id']){const answer=await f.db.from(table).select('*').eq(column,f.owner.id);if(!answer.error)out.push(JSON.stringify(answer.data));}
 return out.join('\n');
}
const saved=async(f:Owner,marks:string[])=>expect.poll(async()=>{const all=await stored(f);return marks.filter(mark=>!all.includes(mark));},{timeout:30000}).toEqual([]);
const more=(form:Locator)=>form.getByRole('button',{name:/^(Más datos|Notas y datos de su negocio)$/});
/** Once saved, leaving asks nothing: the warning is only for what is being written or saved. */
const free=(page:Page)=>expect.poll(()=>page.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),{timeout:20000}).toBe(true);
async function start(page:Page,tab:string,button:RegExp){
 if(page.url().includes('/dashboard/pro'))await free(page);
 await page.goto(`${origin}/es/dashboard/pro?tab=${tab}`);await page.getByRole('button',{name:button}).filter({visible:true}).first().click({timeout:60000});
 const form=page.getByRole('dialog').last();await expect(form.getByRole('button',{name:/^Guardar/}).last()).toBeVisible({timeout:60000});return form;
}
async function save(page:Page,form:Locator){await form.getByRole('button',{name:/^Guardar/}).last().click();}
/** Opens every fold, writes, and closes «Más datos» again: what is saved was out of sight. */
async function typeHidden(form:Locator,folds:string[],fields:[string,string][]){
 for(const button of await more(form).all())await button.click();
 for(const fold of folds)await form.getByRole('button',{name:fold,exact:true}).click();
 for(const [label,value] of fields){const field=form.getByLabel(label,{exact:true});await field.fill(value);}
 for(const button of await more(form).all())await button.click();
 for(const [label] of fields)await expect(form.getByLabel(label,{exact:true,})).toBeHidden();
}
for(const width of [390,1280])test(`customer, product, appointment, request, quote, task and expense keep what is hidden (${width})`,async({page})=>{
 test.setTimeout(500000);page.setDefaultNavigationTimeout(90000);await page.setViewportSize({width,height:900});const f=await ownerFixture(page.context(),'datos');
 try{
  await test.step('customer',async()=>{
   const form=await start(page,'pro_clients',/^Nuevo cliente$/);await form.getByLabel('Nombre',{exact:true}).fill('zx cliente');
   await typeHidden(form,['Datos del negocio (opcionales)'],[['Nombre comercial','zx comercial'],['Grupo de clientes','zx grupo'],['Dirección','zx direccion cliente'],['Notas','zx notas cliente']]);
   await save(page,form);await saved(f,['zx cliente','zx comercial','zx grupo','zx direccion cliente','zx notas cliente']);
   await expect(page.getByRole('dialog').getByLabel('Nombre',{exact:true})).toHaveCount(0);
   // One visible field changed later, with the rest out of sight.
   const id=((await f.db.from('pro_clients').select('*').eq('user_id',f.owner.id)).data??[]).find(row=>JSON.stringify(row).includes('zx cliente'))!;
   await free(page);await page.goto(`${origin}/es/dashboard/pro?tab=pro_clients&editar=${id.id??id.client_id}`);const edit=page.getByRole('dialog').last(),name=edit.getByLabel('Nombre',{exact:true});await expect(name).toHaveValue('zx cliente',{timeout:60000});
   await name.fill('zx cliente cambiado');await save(page,edit);await saved(f,['zx cliente cambiado','zx comercial','zx grupo','zx direccion cliente','zx notas cliente']);
  });
  await test.step('product',async()=>{
   const form=await start(page,'pro_inventory',/^(Nuevo producto|Nuevo producto o servicio|Agregar)$/);await form.getByLabel('Nombre',{exact:true}).fill('zx producto');await form.getByLabel(/^Precio unitario/).fill('4321');
   await typeHidden(form,['Datos del catálogo (opcionales)'],[['Existencias iniciales','37'],['Mínimo','13'],['Costo unitario ₡','1234'],['Código','zx-codigo'],['Etiqueta','zx categoria'],['Unidad de medida','zx unidad']]);
   await save(page,form);await saved(f,['zx producto','4321','1234','zx-codigo','zx categoria','zx unidad']);
   const document=(await f.db.from('pro_workspaces').select('document').eq('user_id',f.owner.id).single()).data!.document as {products:{name:string;stock:number;minimum:number;cost:number}[]};
   expect(document.products.find(item=>item.name==='zx producto')).toMatchObject({stock:37,minimum:13,cost:1234});
  });
  await test.step('appointment, without opening the fold',async()=>{
   const form=await start(page,'pro_agenda',/^Nueva cita$/);await elegir(form.getByRole('combobox',{name:'Cliente',exact:true}),{label:'Cliente ronda datos'});await form.getByLabel('Proyecto',{exact:true}).fill('zx cita');await expect(more(form)).toHaveAttribute('aria-expanded','false');
   await save(page,form);await saved(f,['zx cita']);
  });
  await test.step('request',async()=>{
   const form=await start(page,'pro_leads',/^Agregar solicitud$/);await elegir(form.getByRole('combobox',{name:'Cliente',exact:true}),{label:'Cliente ronda datos'});await form.getByLabel('Servicio o proyecto',{exact:true}).fill('zx solicitud');
   await typeHidden(form,[],[['Descripción (opcional)','zx descripcion'],['Dirección (opcional)','zx direccion solicitud'],['Cómo llegó el cliente (opcional)','zx origen'],['Tipo de proyecto (opcional)','zx tipo'],['Monto estimado (opcional)','7654'],['Presupuesto del cliente (opcional)','8765'],['Ganancia estimada (opcional)','987']]);
   await save(page,form);await saved(f,['zx solicitud','zx descripcion','zx direccion solicitud','zx origen','zx tipo','765400','876500','98700']);
  });
  await test.step('quote: save, search and edit',async()=>{
   const form=await start(page,'pro_estimates',/^(Nueva cotización|Crear cotización)$/);await elegir(form.getByRole('combobox',{name:'Cliente',exact:true}),{label:'Cliente ronda datos'});
   await form.getByLabel('Servicio o título',{exact:true}).fill('zx cotizacion');await form.getByLabel('Descripción',{exact:true}).fill('zx linea');await form.getByLabel('Precio unitario',{exact:true}).fill('5000');
   await typeHidden(form,[],[['Notas (opcional)','zx notas cotizacion'],['Teléfono (opcional)','8888-1234'],['Dirección (opcional)','zx direccion negocio']]);
   await save(page,form);await saved(f,['zx cotizacion','zx linea','zx notas cotizacion','zx direccion negocio']);
   // While it is being saved the page asks before leaving; once it says «guardada» nothing is asked.
   await expect(page.getByRole('status').filter({hasText:'Cotización guardada'})).toBeVisible({timeout:30000});await expect(page.getByRole('button',{name:'Nueva cotización',exact:true}).filter({visible:true})).toBeEnabled({timeout:20000});
   const id=((await f.db.from('pro_private_estimates').select('id').eq('owner_id',f.owner.id)).data??[])[0]!.id;
   await free(page);await page.goto(`${origin}/es/dashboard/pro?tab=pro_estimates`);const row=page.getByRole('button',{name:/zx cotizacion/}).filter({visible:true}).first();await expect(row).toBeVisible({timeout:60000});
   const search=page.getByRole('textbox',{name:/^Buscar/}).filter({visible:true}).first();await search.fill('no existe nada');await expect(row).toBeHidden({timeout:20000});await search.fill('zx coti');await expect(row).toBeVisible({timeout:20000});
   await page.getByRole('article').filter({has:row}).getByRole('button',{name:/^Acciones de cotización/}).first().click();await page.getByRole('menuitem',{name:'Editar',exact:true}).filter({visible:true}).click();const edit=page.locator('[data-private-estimate-editor]');const title=edit.getByLabel('Servicio o título',{exact:true});await expect(title).toHaveValue('zx cotizacion',{timeout:30000});
   await title.fill('zx cotizacion editada');await save(page,page.getByRole('dialog').last());await saved(f,['zx cotizacion editada','zx linea','zx notas cotizacion','zx direccion negocio']);expect(((await f.db.from('pro_private_estimates').select('id').eq('owner_id',f.owner.id)).data??[]).map(item=>item.id)).toEqual([id]);
  });
  await test.step('task',async()=>{
   await free(page);await page.goto(`${origin}/es/dashboard/pro/trabajo/${f.workId}/tasks`);await page.getByRole('button',{name:'Nueva tarea',exact:true}).click({timeout:60000});const form=page.locator('[data-work-task-form]');await form.getByLabel('Tarea',{exact:true}).fill('zx tarea');
   await typeHidden(form,[],[['Notas (opcional)','zx notas tarea']]);await save(page,form);await saved(f,['zx tarea','zx notas tarea']);
  });
  await test.step('expense',async()=>{
   const form=await start(page,'pro_expenses',/^Nuevo gasto$/);await form.getByRole('button',{name:'Nuevo proveedor',exact:true}).click();await form.getByLabel('Nombre del proveedor',{exact:true}).fill('zx proveedor');await form.getByLabel('Concepto',{exact:true}).fill('zx gasto');await form.getByLabel(/^Importe total/).fill('2500');
   await more(form).click();await form.getByLabel('Se cobra al cliente',{exact:true}).check();await elegir(form.getByRole('combobox',{name:'Medio de pago del gasto',exact:true}),{index:1});await more(form).click();
   const sent=page.waitForRequest(request=>request.method()==='POST'&&/\/api\/pro\/expense/.test(request.url())&&/zx gasto/.test(request.postData()??''));
   await save(page,form);const body=(await sent).postData()!;expect(body).toMatch(/billable/);await saved(f,['zx gasto','zx proveedor']);
  });
 }finally{await f.cleanup();}
});
