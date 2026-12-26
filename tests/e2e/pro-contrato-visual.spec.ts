import {test,expect} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {gotoOK} from './helpers';

// Candado DE PANTALLA del contrato visual de «Administrar mi negocio» (docs/pro/contrato-visual-mi-negocio.md), EN MODO
// INFORME. Abre cada sección a 390 px con un negocio recién creado y mide lo que el contrato pide: que esté dentro del
// armazón de Mi panel, sin desborde, y cuántos controles nativos, <details>, tablas y alturas de botón distintas tiene.
// Hoy solo exige el armazón y que no haya desborde; lo demás se adjunta como informe (contrato-visual.json). Cuando una
// tanda del plan cierra una sección, su clave pasa a CERRADAS y desde ahí se exige todo.
const SECCIONES:Record<string,string>={
 inicio:'tab=pro_tools',ventas:'tab=pro_tools&grupo=sales',trabajo:'tab=pro_tools&grupo=work',negocio:'tab=pro_tools&grupo=business',
 solicitudes:'tab=pro_leads',clientes:'tab=pro_clients',citas:'tab=pro_agenda',cotizaciones:'tab=pro_estimates',facturacion:'tab=pro_billing',pagos:'tab=pro_payments',
 proyectos:'tab=pro_projects',tareas:'tab=pro_tasks',horas:'tab=pro_hours',productos:'tab=pro_inventory',gastos:'tab=pro_expenses',archivos:'tab=pro_files',equipo:'tab=pro_team',
 avisos:'tab=pro_notifications',proveedores:'tab=pro_company&empresa=proveedores',documentos:'tab=pro_company&empresa=documentos',plantillas:'tab=pro_company&empresa=plantillas',
};
/** Secciones que ya cumplen el contrato en pantalla: aquí cualquier control nativo o <details> rompe la prueba. */
const CERRADAS=new Set<string>(['inicio','ventas','negocio']);

type Medida={seccion:string|null;desborde:boolean;selects:number;details:number;tablas:number;alturas:Record<string,number>;filasDeRegistro:number;filasDeNavegacion:number;vacios:number;titulosPropios:number};

test('cada sección de Mi negocio vive en el armazón de Mi panel y no desborda a 390 px',async({page,baseURL},testInfo)=>{
 test.setTimeout(600000);expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
 const owner=await createDisposableAccount({prefix:'pro-contrato-visual'}),db=regressionAdminClient();
 try{
  await db.from('profiles').update({is_provider:true,role:'professional'}).eq('id',owner.id).throwOnError();await db.from('pro_memberships').insert({user_id:owner.id,status:'active'}).throwOnError();
  await db.from('professionals').insert({profile_id:owner.id,category_id:'redes_internet',business_name:'Contrato visual',slug:'contrato-'+owner.id,whatsapp:'',provincia_id:'al',canton_id:'al-al',verification_status:'pending',is_banned:false}).throwOnError();
  const account=await db.auth.admin.getUserById(owner.id);expect((await db.auth.admin.updateUserById(owner.id,{user_metadata:{...account.data.user!.user_metadata,is_provider:true}})).error).toBeNull();
  const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>{await page.context().addCookies(cookies.map(c=>({name:c.name,value:c.value,url:baseURL!,sameSite:'Lax' as const})));}}});
  expect((await auth.auth.signInWithPassword({email:owner.email,password:owner.password})).error).toBeNull();
  await page.setViewportSize({width:390,height:844});
  const informe:Record<string,Medida>={};
  for(const [clave,query] of Object.entries(SECCIONES)){
   await gotoOK(page,'/es/dashboard/pro?'+query);
   const cuerpo=page.locator('[data-dashboard-current]');
   await expect(cuerpo,`${clave}: fuera del armazón de Mi panel`).toBeVisible({timeout:60000});
   await expect(page.locator('[data-panel-loading]'),`${clave}: el esqueleto no se fue`).toHaveCount(0,{timeout:30000});
   const medida=await page.evaluate(():Medida=>{
    const main=document.querySelector('[data-dashboard-current]')!;
    const visibles=(selector:string)=>[...main.querySelectorAll<HTMLElement>(selector)].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0;});
    const alturas:Record<string,number>={};for(const b of visibles('button,[role=button]').filter(b=>b.textContent?.trim())){const h=String(Math.round(b.getBoundingClientRect().height));alturas[h]=(alturas[h]??0)+1;}
    return {seccion:main.getAttribute('data-dashboard-current'),desborde:document.documentElement.scrollWidth>window.innerWidth+1,selects:visibles('select').length,details:visibles('details').length,tablas:visibles('table').length,alturas,
     filasDeRegistro:visibles('[data-fila-de-registro]').length,filasDeNavegacion:visibles('[class*="min-h-[60px]"][class*="rounded-2xl"]').length,vacios:visibles('.ccr-empty-state').length,titulosPropios:visibles('h1').length};
   });
   informe[clave]=medida;
   expect(medida.desborde,`${clave}: desborda a lo ancho a 390 px`).toBe(false);
   if(CERRADAS.has(clave)){
    expect.soft(medida.selects,`${clave}: <select> nativo`).toBe(0);expect.soft(medida.details,`${clave}: <details> nativo`).toBe(0);
    expect.soft(medida.tablas,`${clave}: tabla en teléfono`).toBe(0);expect.soft(medida.titulosPropios,`${clave}: <h1> propio`).toBe(0);
   }
  }
  await testInfo.attach('contrato-visual.json',{body:JSON.stringify(informe,null,1),contentType:'application/json'});
  const pendientes=Object.entries(informe).filter(([clave,m])=>!CERRADAS.has(clave)&&(m.selects||m.details||m.tablas||m.titulosPropios)).map(([clave,m])=>`${clave}: select ${m.selects}, details ${m.details}, tablas ${m.tablas}, h1 ${m.titulosPropios}`);
  testInfo.annotations.push({type:'contrato visual (informe)',description:pendientes.length?pendientes.join(' | '):'sin pendientes'});
 }finally{await cleanupDisposableAccount(owner);}
});
