import {test,expect,type Page} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {gotoOK,proOpenPhoneMenu,proSpaceTitle} from './helpers';
import {proMenuGroups} from '../../src/lib/pro/pro-menu';

// «Modo sencillo» del menú de «Administrar mi negocio» (primera versión que se ofrece, 2026-12-27): el recorrido central
// (solicitud → cliente → cita → cotización → trabajo → cobro) va primero en el menú y lo demás está en «Más».
// Nada se borra: las direcciones de lo que se oculta siguen abriendo su pantalla, con su título y su «←».
const SENCILLO:Record<string,string[]>={
 sales:['Solicitudes','Clientes','Citas','Cotizaciones','Trabajos','Cobros y pagos'],
 more:['Tareas','Gastos','Productos y servicios','Estadísticas de mi negocio','Documentos con su marca','Avisos y mensajes','Modo sencillo y módulos','Guías y soporte'],
};

test('el menú sencillo tiene el recorrido central y «Más», y ninguna lleva al asistente viejo',()=>{
 const sencillo=proMenuGroups(false,null,true);
 expect(sencillo.map(group=>group.key)).toEqual(Object.keys(SENCILLO));
 for(const group of sencillo)expect(group.items.map(item=>item.label),group.key).toEqual(SENCILLO[group.key]);
 expect(sencillo.flatMap(group=>group.items)).toHaveLength(14);
 // En inglés, lo mismo: mismos grupos y la misma cantidad de entradas.
 expect(proMenuGroups(true,null,true).map(group=>group.items.length)).toEqual([6,8]);
 const completo=proMenuGroups(false,null,false);
 expect(completo.map(group=>group.key)).toEqual(['sales','work','money','business','marketing','settings','help']);
 // Nada se borra: todo lo del menú sencillo abre lo mismo en el completo (misma pestaña y parámetros).
 const destino=(item:{tab:string;extra?:Record<string,string>})=>item.tab+'?'+new URLSearchParams(item.extra??{});
 const todos=new Set(completo.flatMap(group=>group.items).map(destino));
 for(const item of sencillo.flatMap(group=>group.items))expect(todos.has(destino(item)),item.label).toBe(true);
 for(const english of [false,true])for(const mode of [false,true])for(const item of proMenuGroups(english,{menu:true,reservations:true,place:true},mode).flatMap(group=>group.items)){
  expect(item.key).not.toBe('assistant');expect(item.href??'').not.toContain('asistente');
 }
});

/** El menú del teléfono (☰) con sus grupos y las entradas de uno; se cierra al terminar. */
async function menu(page:Page,grupos:string[],entradasDe?:Record<string,string[]>){
 const abierto=await proOpenPhoneMenu(page);
 await expect.poll(()=>abierto.locator('[data-pro-menu-group]').evaluateAll(nodos=>nodos.map(nodo=>nodo.getAttribute('data-pro-menu-group'))),{timeout:60000}).toEqual(grupos);
 for(const [grupo,nombres] of Object.entries(entradasDe??{}))await expect(abierto.locator(`[data-pro-menu-group="${grupo}"] [data-pro-hub-entry]`)).toHaveText(nombres);
 await page.keyboard.press('Escape');await expect(abierto).toHaveCount(0);
}
const COMPLETO=['sales','work','money','business','marketing','settings','help'];
const entradas=(page:Page,grupo:string)=>page.locator(`[data-pro-group-screen="${grupo}"] [data-pro-hub-entry]`);

test('el interruptor de Configuración cambia el menú, se guarda y lo oculto sigue abriendo por su dirección',async({page,baseURL})=>{
 test.setTimeout(420000);expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
 const owner=await createDisposableAccount({prefix:'pro-modo-sencillo'}),db=regressionAdminClient();
 try{
  await db.from('profiles').update({is_provider:true,role:'professional'}).eq('id',owner.id).throwOnError();await db.from('pro_memberships').insert({user_id:owner.id,status:'active'}).throwOnError();
  await db.from('professionals').insert({profile_id:owner.id,category_id:'redes_internet',business_name:'Modo sencillo',slug:'sencillo-'+owner.id,whatsapp:'',provincia_id:'al',canton_id:'al-al',verification_status:'pending',is_banned:false}).throwOnError();
  const account=await db.auth.admin.getUserById(owner.id);expect((await db.auth.admin.updateUserById(owner.id,{user_metadata:{...account.data.user!.user_metadata,is_provider:true}})).error).toBeNull();
  const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>{await page.context().addCookies(cookies.map(c=>({name:c.name,value:c.value,url:baseURL!,sameSite:'Lax' as const})));}}});
  expect((await auth.auth.signInWithPassword({email:owner.email,password:owner.password})).error).toBeNull();
  await page.setViewportSize({width:390,height:844});
  const modo=async()=>(await db.from('pro_business_prefs').select('simple_mode').eq('user_id',owner.id).maybeSingle()).data?.simple_mode;

  // Una cuenta interna de pruebas empieza con todo el menú (los negocios nuevos de verdad empiezan en sencillo: field-flow.test.mjs).
  await gotoOK(page,'/es/dashboard/pro?tab=pro_tools');
  await expect(page.locator('[data-pro-start-button]')).toHaveCount(3,{timeout:90000});await menu(page,COMPLETO);
  await expect(page.locator('[data-pro-hub-entry="assistant"]')).toHaveCount(0);

  // Configuración: el interruptor es lo primero que se ve, encendido (todo el menú).
  await gotoOK(page,'/es/dashboard/pro?tab=pro_tools&grupo=settings');
  const interruptor=page.getByTestId('pro-advanced-modules');
  await expect(interruptor).toBeVisible({timeout:60000});await expect(interruptor).toHaveAttribute('role','switch');await expect(interruptor).toHaveAttribute('aria-checked','true');
  await expect(interruptor).toContainText('Mostrar módulos avanzados');
  const caja=await interruptor.boundingBox(),primera=await entradas(page,'settings').first().boundingBox();
  expect(caja!.y).toBeLessThan(primera!.y);
  // Ya no vive dentro de Plantillas.
  await expect(page.locator('[data-simple-mode-setting]')).toHaveCount(0);

  // Apagarlo = Modo sencillo: se guarda y el menú queda con sus entradas exactas; Configuración pasa a ser «Más».
  await interruptor.click();
  await expect(interruptor).toHaveAttribute('aria-checked','false',{timeout:30000});
  await expect.poll(modo).toBe(true);
  await expect(entradas(page,'more')).toHaveText(SENCILLO.more);
  await gotoOK(page,'/es/dashboard/pro?tab=pro_tools');
  await menu(page,['sales','more'],SENCILLO);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1),'inicio: desborda').toBe(false);
  // Las direcciones de los grupos que ahora están en «Más» abren «Más».
  for(const grupo of ['more','work','money','business','settings','help']){
   await gotoOK(page,'/es/dashboard/pro?tab=pro_tools&grupo='+grupo);
   await expect(entradas(page,'more'),grupo).toHaveText(SENCILLO.more,{timeout:60000});await expect(proSpaceTitle(page),grupo).toHaveText('Más');
   expect(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1),grupo+': desborda').toBe(false);
  }
  // Abiertas por su dirección, las dos suben al inicio de Mi negocio (2026-12-29); desde su grupo, al grupo (más abajo).
  for(const [tab,titulo,grupo] of [['pro_projects','Trabajos',null],['pro_tasks','Tareas',null]] as const){
   await gotoOK(page,'/es/dashboard/pro?tab='+tab);await expect(proSpaceTitle(page)).toHaveText(titulo,{timeout:60000});
   const antes=page.url(),volver=page.locator('[data-native-back="dashboard-section"], [data-ccr-section-back]').filter({visible:true}).first();
   await expect(async()=>{if(page.url()===antes)await volver.click({timeout:5000});await expect.poll(()=>page.url(),{timeout:4000}).not.toBe(antes);}).toPass({timeout:30000});
   const llegada=new URL(page.url()).searchParams;expect(llegada.get('tab'),tab).toBe('pro_tools');expect(llegada.get('grupo'),tab).toBe(grupo);
  }
  // El título de la pantalla es el nombre de la entrada.
  for(const [query,titulo] of [['tab=pro_billing','Cobros y pagos'],['tab=pro_projects','Trabajos'],['tab=pro_notifications','Avisos y mensajes'],['tab=pro_editions','Modo sencillo y módulos'],['tab=pro_company&empresa=ayuda','Guías y soporte']] as const){
   await gotoOK(page,'/es/dashboard/pro?'+query);
   await expect(proSpaceTitle(page),query).toHaveText(titulo,{timeout:60000});
  }

  // Nada se borra: la dirección de una sección oculta abre su pantalla dentro de Mi panel, con su nombre, sin 404 ni rebote.
  for(const [query,titulo] of [['tab=pro_team','Equipo'],['tab=pro_hours','Horas'],['tab=pro_files','Archivos'],['tab=pro_payments','Cobros y pagos'],['tab=pro_company&empresa=proveedores','Proveedores'],['tab=pro_company&empresa=sitio','Sitio web'],['tab=pro_company&empresa=plantillas','Plantillas'],['tab=pro_tools&grupo=marketing','Marketing'],/* Un grupo que ya no existe abre el inicio. */['tab=pro_tools&grupo=soon','Mi negocio']] as const){
   await gotoOK(page,'/es/dashboard/pro?'+query);
   await expect(page.locator('[data-dashboard-current]'),query).toBeVisible({timeout:60000});
   await expect(proSpaceTitle(page),query).toHaveText(titulo,{timeout:60000});
   await page.waitForTimeout(1500);
   const url=new URL(page.url());expect(url.pathname,query).toMatch(/\/dashboard\/pro$/);
   for(const [name,value] of new URLSearchParams(query))expect(url.searchParams.get(name),query).toBe(value);
   await expect(page.getByText('Página no encontrada')).toHaveCount(0);
  }
  // «←» de una sección oculta sube al inicio de Mi negocio; un grupo oculto abierto por su dirección muestra todas sus entradas.
  await gotoOK(page,'/es/dashboard/pro?tab=pro_hours');
  await expect(proSpaceTitle(page)).toHaveText('Horas',{timeout:60000});
  // Un toque que cae antes de la hidratación no hace nada: se repite hasta que la dirección cambie (igual que `backOnce` en helpers).
  const horas=page.url(),flecha=page.locator('[data-native-back="dashboard-section"], [data-ccr-section-back]').filter({visible:true}).first();
  await expect(async()=>{if(page.url()===horas)await flecha.click({timeout:5000});await expect.poll(()=>page.url(),{timeout:4000}).not.toBe(horas);}).toPass({timeout:30000});
  const enInicio=()=>{const url=new URL(page.url());expect(url.pathname).toMatch(/\/dashboard\/pro$/);expect(url.searchParams.get('tab')).toBe('pro_tools');expect(url.searchParams.get('grupo')).toBeNull();};
  enInicio();await page.waitForTimeout(1500);enInicio();
  await gotoOK(page,'/es/dashboard/pro?tab=pro_tools&grupo=more');
  await expect(entradas(page,'more')).toHaveText(SENCILLO.more,{timeout:30000});
  await gotoOK(page,'/es/dashboard/pro?tab=pro_tools&grupo=marketing');
  await expect(entradas(page,'marketing')).toHaveText(['Perfil público','Formulario de contacto','Sitio web','Trabajos realizados','Resultados de marketing'],{timeout:60000});

  // Al volver a entrar el modo se conserva (se guardó en el negocio, no solo en este navegador).
  await page.evaluate(()=>localStorage.removeItem('pro-simple-mode'));
  // En un navegador que no conoce el modo, una sección abierta por su dirección igual toma su nombre sencillo.
  await gotoOK(page,'/es/dashboard/pro?tab=pro_billing');
  await expect(proSpaceTitle(page)).toHaveText('Cobros y pagos',{timeout:60000});
  await page.evaluate(()=>localStorage.removeItem('pro-simple-mode'));
  await gotoOK(page,'/es/dashboard/pro?tab=pro_tools');
  await menu(page,['sales','more'],SENCILLO);

  // Encenderlo de nuevo devuelve todo el menú.
  await gotoOK(page,'/es/dashboard/pro?tab=pro_tools&grupo=settings');
  await expect(interruptor).toHaveAttribute('aria-checked','false',{timeout:60000});
  await interruptor.click();
  await expect(interruptor).toHaveAttribute('aria-checked','true',{timeout:30000});
  await expect.poll(modo).toBe(false);
  await expect(entradas(page,'settings')).toHaveCount(8);
  await gotoOK(page,'/es/dashboard/pro?tab=pro_tools');
  await menu(page,COMPLETO);

  // «←» de «Estadísticas de mi negocio»: abierta por su dirección sube al inicio de Mi negocio; tocada
  // desde la pantalla del grupo Finanzas, vuelve a ese grupo, y ahí se queda (auditoría 2026-12-25, sección 3; panel aparte 2026-12-29).
  const flechaDe=async(desde:string)=>{const boton=page.locator('[data-native-back="dashboard-section"], [data-ccr-section-back]').filter({visible:true}).first();
   await expect(async()=>{if(page.url()===desde)await boton.click({timeout:5000});await expect.poll(()=>page.url(),{timeout:4000}).not.toBe(desde);}).toPass({timeout:30000});};
  const enNegocio=async()=>{const url=new URL(page.url());expect(url.pathname).toMatch(/\/dashboard\/pro$/);expect(url.searchParams.get('tab')).toBe('pro_tools');expect(url.searchParams.get('grupo')).toBe('money');};
  await gotoOK(page,'/es/dashboard/pro?tab=pro_reports');
  await expect(proSpaceTitle(page)).toHaveText('Estadísticas de mi negocio',{timeout:60000});
  await flechaDe(page.url());enInicio();await page.waitForTimeout(1500);enInicio();
  await gotoOK(page,'/es/dashboard/pro?tab=pro_tools&grupo=money');
  await expect(page.locator('[data-pro-group-screen="money"]')).toBeVisible({timeout:30000});
  await page.locator('[data-pro-group-screen="money"] [data-pro-hub-entry="reports"]').click();
  await expect.poll(()=>new URL(page.url()).searchParams.get('tab'),{timeout:30000}).toBe('pro_reports');
  await expect(proSpaceTitle(page)).toHaveText('Estadísticas de mi negocio',{timeout:60000});
  await flechaDe(page.url());await enNegocio();await page.waitForTimeout(1500);await enNegocio();
 }finally{await cleanupDisposableAccount(owner);}
});
