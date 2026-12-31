import {test,expect,type Page} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {gotoOK} from './helpers';

// Owner 2026-12-22: «Preparar cotización» in a request opened the quote, and «←» went to Herramientas instead of the request.
// The arrow of a panel section returns to the screen the section was opened from; inside the panel it keeps its own way up.
const path=(page:Page)=>{const u=new URL(page.url());return u.pathname+u.search;};
async function tap(page:Page,href:string){
 await page.waitForFunction(()=>typeof (window.history.state as {ccrN?:number}|null)?.ccrN==='number');
 await page.evaluate(to=>{(window as unknown as {next?:{router?:{push(h:string):void}}}).next?.router?.push(to);},href);
}
test('the arrow of a panel section returns to the screen it was opened from',async({page,baseURL})=>{
 test.skip(process.env.NEXT_PUBLIC_SUPABASE_URL!=='http://127.0.0.1:54321','local stack only');
 test.setTimeout(90_000);
 await page.setViewportSize({width:390,height:844});
 const owner=await createDisposableAccount({prefix:'panel-arrow'}),db=regressionAdminClient();
 try{
  const user=(await db.auth.admin.getUserById(owner.id)).data.user!;
  await db.auth.admin.updateUserById(owner.id,{user_metadata:{...user.user_metadata,role:'professional',is_provider:true}});
  await db.from('profiles').update({is_provider:true,role:'professional'}).eq('id',owner.id).throwOnError();
  await db.from('professionals').insert({profile_id:owner.id,category_id:'redes_internet',business_name:'Flecha local',slug:'flecha-'+owner.id,whatsapp:'',provincia_id:'al',canton_id:'al-al',verification_status:'pending',is_banned:false}).throwOnError();
  const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>{await page.context().addCookies(cookies.map(c=>({name:c.name,value:c.value,url:baseURL!,sameSite:'Lax' as const})));}}});
  expect((await auth.auth.signInWithPassword({email:owner.email,password:owner.password})).error).toBeNull();
  await page.addInitScript(()=>localStorage.setItem('ccr:native-first-run-onboarding:v12','1'));
  const arrow=page.locator('[data-ccr-section-back],[data-native-back="dashboard-section"]').filter({visible:true}).first();

  await gotoOK(page,'/solicitudes?location=Alajuela');
  await tap(page,'/dashboard/profesional?mode=offer&tab=quotes');
  await expect(page.getByText('Cotizaciones').filter({visible:true}).first()).toBeVisible({timeout:20_000});
  await arrow.click();
  await expect.poll(()=>path(page)).toBe('/solicitudes?location=Alajuela');

  // The quote editor itself, opened by the button of a request: closing it returns to the request.
  await tap(page,'/dashboard/profesional?tab=quotes&nueva=1&volverProyecto=%2Fsolicitudes');
  const editor=page.getByRole('dialog').first();await expect(editor).toBeVisible({timeout:20_000});
  await editor.getByRole('button',{name:/cerrar|volver/i}).first().click();
  await expect.poll(()=>path(page)).toBe('/solicitudes?location=Alajuela');

  // A section opened inside the panel still goes up inside the panel.
  await tap(page,'/dashboard/profesional');
  // The arrow adds no history (QA 2026-12-23: it pushed ?tab=home, so the browser's Back returned to the section just
  // left): opened from the list, it is one step back to the list's own entry.
  const profundidad=()=>page.evaluate(()=>(window.history.state as {ccrN?:number}|null)?.ccrN??null);
  await expect(page.getByTestId('panel-tab-tools').filter({visible:true})).toBeVisible({timeout:20_000});
  const enLaLista=await profundidad(),largo=await page.evaluate(()=>window.history.length);
  await page.getByTestId('panel-tab-tools').filter({visible:true}).click();
  await expect.poll(()=>path(page)).toContain('tab=tools');
  await arrow.click();
  await expect.poll(()=>new URL(page.url()).pathname).toBe('/dashboard/profesional');
  await expect(page.getByTestId('panel-tab-tools').filter({visible:true})).toBeVisible();
  await expect.poll(profundidad).toBe(enLaLista);
  expect(await page.evaluate(()=>window.history.length)).toBe(largo+1);
  // The browser's Back from the list leaves the panel; it does not reopen the section.
  await page.goBack();
  await expect.poll(()=>path(page)).toBe('/solicitudes?location=Alajuela');
  await page.goForward();
  await expect(page.getByTestId('panel-tab-tools').filter({visible:true})).toBeVisible({timeout:20_000});
  // The photo carries the pencil and opens «Mi perfil»; the admin entry is only for admins.
  await expect(page.locator('[data-panel-admin]')).toHaveCount(0);
  await expect(page.locator('[data-panel-grupo="administracion"]')).toHaveCount(0);
  await page.locator('[data-panel-edit-profile]').click();
  await expect.poll(()=>path(page)).toContain('tab=profile');
  // «Cambiar portada» sits beside the photo and is solved right there (owner 2026-12-23): it opened another section before.
  const foto=(n:number)=>`https://example.com/obra-${n}.jpg`;
  await db.from('professionals').update({portfolio_items:[{id:'a',profession:'redes_internet',title:'Uno',photos:[foto(1),foto(2)]},{id:'b',profession:'redes_internet',title:'Dos',photos:[foto(3)]}],portfolio_urls:[foto(1),foto(2),foto(3)]}).eq('profile_id',owner.id).throwOnError();
  const cover=page.locator('[data-profile-change-cover]').filter({visible:true});
  if(!(await cover.isVisible().catch(()=>false)))await page.locator('#basic, [data-profile-section="basic"], button:has-text("Datos básicos")').filter({visible:true}).first().click();
  await cover.click();
  const picker=page.locator('[data-cover-picker]');
  await expect(picker.locator('[data-cover-photo]')).toHaveCount(3);
  await expect(picker.locator('[data-cover-upload]')).toBeEnabled();
  if(process.env.QA_SHOT)await page.screenshot({path:process.env.QA_SHOT.replace('.png','-portada.png')});
  await picker.locator('[data-cover-photo]').nth(2).click();
  await expect(picker).toHaveCount(0);
  expect(path(page)).toContain('tab=profile');
  // The chosen photo leads; no case and no photo is lost.
  const saved=(await db.from('professionals').select('portfolio_items,portfolio_urls').eq('profile_id',owner.id).single().throwOnError()).data!;
  expect(saved.portfolio_urls).toEqual([foto(3),foto(1),foto(2)]);
  expect((saved.portfolio_items as {id:string}[]).map(c=>c.id)).toEqual(['b','a']);
  // An admin finds the admin panel inside Mi panel, and no longer in the header menus.
  // Only the screen is checked: a real admin account asks for its second step first, and that stays. The browser is told the role.
  await page.route(/\/api\/me\/(profile|professional\?campos=cuenta)$/,async route=>{const r=await route.fetch();const body=await r.json();await route.fulfill({response:r,json:{...body,profile:{...body.profile,role:'admin'}}});});
  await page.evaluate(()=>{sessionStorage.clear();for(const k of Object.keys(localStorage))if(/dashboard|capacidad|panel/i.test(k))localStorage.removeItem(k);});
  await gotoOK(page,'/dashboard/profesional');
  await expect(page.locator('[data-panel-admin]').filter({visible:true})).toBeVisible({timeout:20_000});
  // Its own group with a title, after «Cuenta y ayuda» and before «Salir» (owner 2026-12-31).
  const grupo=page.locator('[data-panel-grupo="administracion"]').filter({visible:true});
  await expect(grupo.locator('p')).toHaveText('Administración');
  await expect(grupo.locator('[data-panel-admin]')).toHaveText('Panel de administración');
  expect(await grupo.evaluate(e=>[e.previousElementSibling?.getAttribute('data-panel-grupo'),e.nextElementSibling?.getAttribute('data-panel-grupo')])).toEqual(['account','salir']);
  if(process.env.QA_SHOT)await page.screenshot({path:process.env.QA_SHOT,fullPage:true});
  await expect(page.locator('header a[href="/admin"], nav a[href="/admin"]:not([data-panel-admin])')).toHaveCount(0);
 }finally{await cleanupDisposableAccount(owner);}
});
