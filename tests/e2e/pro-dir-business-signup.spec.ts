import {test,expect} from 'playwright/test';
import {collectPageErrors,expectNoHorizontalOverflow,gotoOK} from './helpers';
import {local,login} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {dirDb,hideSeededPlaces,label,postJson,seedPlace,trackPlace,uid} from './pro-dir-fixture';
import {placeRequestQueue} from '@/lib/directory/place-request';

// Sign-up «Profesional» → «Profesional» or «Negocio» (owner 2026-11-27, wording 2026-12-07, directory on). Owner of
// /registro/empresa, /api/negocio/buscar and /api/negocio/crear: the business searches itself by name and claims it (existing claim page),
// or creates it (2026-12-09) → a DRAFT place owned by the person (source owner, not public) in the staff queue «Lugares nuevos».
// BUSINESS_SIGNUP_SHOTS_DIR=<dir> saves the screens at 390 and 1280.
test.afterEach(()=>hideSeededPlaces());
const shotsDir=process.env.BUSINESS_SIGNUP_SHOTS_DIR;

test('sign-up: Profesional asks independiente or empresa; empresa finds and claims, or requests a new place',async({page,context},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 const db=dirDb(),tag=label(),slug=`soda-alta-${tag}`;
 await seedPlace(db,{slug,vertical:'restaurant',name:`Soda Alta ${tag}`});
 await context.setExtraHTTPHeaders({'x-forwarded-for':`10.${Math.floor(Math.random()*250)}.${Math.floor(Math.random()*250)}.${Math.floor(Math.random()*250)}`});
 const errors=collectPageErrors(page);
 const shot=async(name:string)=>{if(!shotsDir)return;for(const width of [390,1280]){await page.setViewportSize({width,height:width>800?900:844});
  await page.screenshot({path:`${shotsDir}/4-${name}-${width}.png`,fullPage:true});}};

 // Choice screen: Cliente stays a link; Profesional opens the second question.
 await gotoOK(page,'/registro');
 await expect(page.getByRole('link',{name:/Busco servicios/})).toHaveAttribute('href',/\/registro\/cliente/);
 await shot('registro');
 await page.locator('[data-register-pro]').click();
 await expect(page.getByRole('heading',{name:'¿Cómo ofrece sus servicios?'})).toBeVisible();
 await expect(page.locator('[data-register-pro-kind-option=independiente]')).toHaveAttribute('href',/\/registro\/profesional$/);
 await expect(page.locator('[data-register-pro-kind-option=empresa]')).toHaveAttribute('href',/\/registro\/empresa$/);
 await expectNoHorizontalOverflow(page);
 await shot('registro-tipo');

 // Negocio: search by name → the claim page of the place.
 await page.locator('[data-register-pro-kind-option=empresa]').click();
 await expect(page.getByRole('heading',{name:'Agregar o reclamar mi negocio'})).toBeVisible();
 const hit=page.locator(`[data-business-claim="${slug}"]`);
 // Typed again until the page is hydrated (a value typed before hydration is not searched).
 await expect(async()=>{await page.locator('[data-business-search]').fill(`Soda Alta ${tag}`);await expect(hit).toBeVisible({timeout:4000});}).toPass({timeout:45000});
 await expect(hit).toHaveAttribute('href',`/negocios/${slug}/reclamar`);
 await shot('empresa-busqueda');
 // 2026-12-11: since 2026-12-09 («Crear mi negocio», testing-notes; business-signup.tsx) a business that does not show
 // up is CREATED by the person (owned at once, a draft until its phone is verified) instead of being requested to the team.
 // Not found, signed out: «Crear mi negocio» is a link to sign in ONCE, back here with the form open (?crear=1); the API refuses.
 await page.locator('[data-business-search]').fill(`Nada ${tag} zzz`);
 await expect(page.locator('[data-business-no-results]')).toBeVisible({timeout:30000});
 const createLogin=page.locator('[data-business-create-login]');
 await expect(createLogin).toHaveText('Crear mi negocio');
 expect(decodeURIComponent(await createLogin.getAttribute('href')??'')).toMatch(/\/login\?redirect=\/registro\/empresa\?crear=1$/);
 expect((await postJson(page,'/api/negocio/crear',{actionId:uid(),place:{vertical:'restaurant',name:'X',adminArea1:'Heredia',adminArea2:'Heredia',phone:'22601111'}})).status).toBe(401);

 const user=await createDisposableAccount({prefix:'dir-alta'});
 try{
  await login(context,user);
  await gotoOK(page,'/registro/empresa');
  const form=page.locator('[data-business-create-form]');
  await expect(async()=>{await page.locator('[data-business-create-open]').click({timeout:4000});await expect(form).toBeVisible({timeout:4000});}).toPass({timeout:45000});
  // «Paso 1 de 3: Datos del negocio»: each missing field is named, in order (name, then section).
  await expect(page.locator('[data-business-create-progress="1"] [data-business-create-step]')).toHaveText('Paso 1 de 3');
  await form.locator('[data-business-create-submit]').click();
  await expect(form.locator('[data-business-create-error]')).toHaveText('Escriba el nombre del negocio.');
  await form.locator('input[name=name]').fill(`Soda Creada ${tag}`);
  await form.locator('[data-business-create-submit]').click();
  await expect(form.locator('[data-business-create-error]')).toHaveText('Elija la sección.');
  await form.locator('select[name=vertical]').selectOption('restaurant');
  await form.locator('select[name=province]').selectOption('Heredia');
  await form.locator('select[name=canton]').selectOption({index:1});
  await form.locator('input[name=phone]').fill('2260-1111');
  await shot('empresa-solicitud');
  await form.locator('[data-business-create-submit]').click();
  // Likely duplicates of the same canton (local data may have one): «No es ninguno, crear mi negocio» continues.
  const verify=page.locator('[data-business-create="verify"]'),dups=page.locator('[data-business-create-duplicates="possible"]');
  await expect(verify.or(dups).first()).toBeVisible({timeout:30000});
  if(await dups.isVisible())await page.locator('[data-business-create-not-duplicate]').click();
  // «Paso 2 de 3»: already the person's; the phone code publishes it. «Continuar»/«Verificar después» leaves it pending.
  await expect(page.locator('[data-business-created]')).toContainText(`"Soda Creada ${tag}" ya está a su nombre.`);
  await page.locator('[data-owner-phone-skip]').click();
  await expect(page.locator('[data-business-create-done="pending"] [data-business-pending]')).toContainText('Pendiente de verificación');
  await shot('empresa-enviada');
  // A draft (not public) already claimed by this person, listed in the staff queue «Lugares nuevos» as owner-created.
  const row=(await db.from('dir_places').select('id,slug,status,phone,admin_area_1,claim_status').eq('name',`Soda Creada ${tag}`).single()).data as {id:string;slug:string;status:string;phone:string;admin_area_1:string;claim_status:string};
  trackPlace(row.id,uid());
  expect(row).toMatchObject({status:'draft',admin_area_1:'Heredia',claim_status:'claimed'});
  const queue=await placeRequestQueue(db as never);
  expect('items' in queue&&queue.items?.find(i=>i.placeId===row.id)).toMatchObject({name:`Soda Creada ${tag}`,requesterEmail:user.email,ownerCreated:true});
  expect((await page.request.get(`/negocios/${row.slug}`)).status()).toBe(404);
  // Bad data is refused with the field.
  const bad=await postJson(context,'/api/negocio/crear',{actionId:uid(),place:{vertical:'restaurant',name:`Soda ${tag}`,adminArea1:'Heredia',adminArea2:'Heredia'}});
  expect(bad.status).toBe(400);expect(bad.body?.reason).toBe('invalid_phone');
 }finally{await cleanupDisposableAccount(user);}
 expect(errors()).toEqual([]);
});
