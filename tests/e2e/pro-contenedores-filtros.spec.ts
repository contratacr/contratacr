import {test,expect,type BrowserContext,type Locator} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import {stabilizeLocalProRuntime} from './pro-local-stable-runtime';
import {gotoOK,expectNoHorizontalOverflow,openProFilters,closeProFilters} from './helpers';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {conBotonDePropuesta} from '../../src/lib/projects/solicitud-view';

// Container and filter rule (2026-12-31): flat lists and forms; one filters button that opens a sheet.
const origin=process.env.PRO_LOCAL_ORIGIN??'http://127.0.0.1:3185';
const borders=(element:Locator)=>element.evaluate(el=>{const s=getComputedStyle(el);return [s.borderLeftWidth,s.borderRightWidth,s.boxShadow];});

test('flat rows of the public tools and flat support form on phones',async({page},info)=>{
 await gotoOK(page,'/es/herramientas');
 const row=page.locator('[data-tools-entry]').first();await expect(row).toBeVisible();
 expect(await borders(row)).toEqual(['0px','0px','none']);
 await gotoOK(page,'/es/soporte');
 const card=page.locator('main form > div').first();await expect(card).toBeVisible();
 expect((await borders(card))[0]).toBe(info.project.name.includes('mobile')?'0px':'1px');
});

test('vehicle filters: a button and a sheet on phones, the column on computers',async({page},info)=>{
 await gotoOK(page,'/es/vehiculos');
 const toggle=page.locator('[data-filters-toggle]'),type=page.locator('[data-search-filters] select[name="type"]');
 if(info.project.name.includes('mobile')){
  await expect(type).toBeHidden();await toggle.click();
  const sheet=page.getByRole('dialog',{name:'Filtros',exact:true});await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('link',{name:'Limpiar',exact:true})).toBeVisible();
  await type.selectOption('pickup');await sheet.getByRole('button',{name:'Cerrar',exact:true}).click();
  // Closing loses nothing, and «Ver resultados» submits the same form.
  await expect(type).toHaveValue('pickup');await toggle.click();
  await Promise.all([page.waitForURL(/type=pickup/),sheet.getByRole('button',{name:'Ver resultados',exact:true}).click()]);
  await expect(toggle).toHaveAccessibleName('Filtros (1)');
 }else{await expect(toggle).toBeHidden();await expect(type).toBeVisible();}
 await expectNoHorizontalOverflow(page);
});

test('a guest or an account without a profile does not get a second «Enviar propuesta»',()=>{
 const open={status:'open',own:null,sinPermiso:false} as const;
 for(const viewer of ['guest','user'] as const)expect(conBotonDePropuesta({...open,viewer} as never)).toBe(false);
 expect(conBotonDePropuesta({...open,viewer:'professional'} as never)).toBe(true);
});

async function login(context:BrowserContext,actor:DisposableAccount){const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>context.addCookies(cookies.map(cookie=>({name:cookie.name,value:cookie.value,url:origin,sameSite:'Lax' as const})))}});const result=await auth.auth.signInWithPassword({email:actor.email,password:actor.password});expect(result.error).toBeNull();}

test('Mi negocio: the filters are a sheet and Files keeps one main action',async({page,baseURL})=>{
 expect(baseURL).toBe(origin);expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
 await stabilizeLocalProRuntime(page.context(),origin);
 const owner=await createDisposableAccount({prefix:'containers-owner'}),db=regressionAdminClient();
 try{
  const account=await db.auth.admin.getUserById(owner.id);expect((await db.auth.admin.updateUserById(owner.id,{user_metadata:{...account.data.user!.user_metadata,is_provider:true,role:'professional'}})).error).toBeNull();
  await db.from('profiles').update({is_provider:true,role:'professional'}).eq('id',owner.id).throwOnError();await db.from('pro_memberships').insert({user_id:owner.id,status:'active'}).throwOnError();
  await db.from('professionals').insert({profile_id:owner.id,category_id:'desarrollo_web',business_name:'Contenedores locales',slug:'containers-'+owner.id,whatsapp:'',provincia_id:'al',canton_id:'al-at',verification_status:'pending',is_banned:false,is_available:true}).throwOnError();
  await login(page.context(),owner);
  await gotoOK(page,'/es/dashboard/pro?tab=pro_files');
  const tools=page.locator('[data-company-files-tools]');await expect(tools).toBeVisible({timeout:90000});
  await expect(tools.locator('button')).toHaveCount(2);await expect(tools.getByRole('button',{name:'Subir archivo',exact:true})).toBeVisible();
  await tools.getByRole('button',{name:'Más opciones de archivos',exact:true}).click();
  for(const name of ['Subir varios','Nueva carpeta','Papelera'])await expect(page.getByRole('menuitem',{name,exact:true})).toBeVisible();
  await page.keyboard.press('Escape');
  // Closed, no filter is on the page; open, one sheet with «Limpiar» and «Ver resultados».
  await expect(page.locator('[data-pro-filters-body]')).toHaveCount(0);
  const toggle=page.locator('[data-pro-filters-toggle]').filter({visible:true});await expect(toggle).toHaveAccessibleName('Filtros');
  const sheet=await openProFilters(page);await expect(sheet.getByRole('button',{name:'Limpiar',exact:true})).toBeDisabled();
  await sheet.getByRole('switch',{name:'Solo favoritos',exact:true}).click();await sheet.getByRole('button',{name:'Limpiar',exact:true}).click();
  await expect(sheet.getByRole('switch',{name:'Solo favoritos',exact:true})).not.toBeChecked();
  await sheet.getByRole('switch',{name:'Solo favoritos',exact:true}).click();await closeProFilters(page);
  await expect(toggle).toHaveAccessibleName('Filtros (1)');
  await expectNoHorizontalOverflow(page);
 }finally{await page.goto('about:blank').catch(()=>{});await cleanupDisposableAccount(owner);}
});
