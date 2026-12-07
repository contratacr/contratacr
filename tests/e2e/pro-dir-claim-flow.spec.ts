import {test,expect,type Page} from 'playwright/test';
import {collectPageErrors,expectNoHorizontalOverflow,openLoginForm,waitForInteractivePage} from './helpers';
import {local,login,origin} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {openPlaceTab,dirDb,hideSeededPlaces,label,readClaimMailbox,seedPlace} from './pro-dir-fixture';

// One linear claim flow (owner 2026-12-07). Before: place → «Reclamar esta empresa gratis» → claim page that showed the
// business again with an «Inicie sesión para reclamar» button → sign-in → the same claim page again. Now: «Reclamar
// este negocio gratis» → (signed out) sign-in ONCE, whose ?redirect= is the claim step of this same place → «Paso 1
// de 3» choose how to verify → «Paso 2 de 3» code → «Paso 3 de 3» confirmation. Signed in: straight to «Paso 1 de 3».
// The redirect is an internal path built by the server from a validated slug; external targets are refused by login.
test.afterEach(()=>hideSeededPlaces());

async function seedClaimable(page:Page){
 const db=dirDb(),tag=label(),slug=`soda-flujo-${tag}`;
 await seedPlace(db,{slug,vertical:'restaurant',name:`Soda Flujo ${tag}`,phone:'+506 2244 0010',email:`sodaflujo${tag}@negocio-e2e.test`});
 await page.context().setExtraHTTPHeaders({'x-forwarded-for':`10.${Math.floor(Math.random()*250)}.${Math.floor(Math.random()*250)}.${Math.floor(Math.random()*250)}`});
 return {db,slug};
}
async function tapClaimRow(page:Page,slug:string){
 await page.goto(`${origin}/negocios/${slug}`);await waitForInteractivePage(page);await openPlaceTab(page,'info');
 const row=page.locator('[data-place-claim-link] a');
 await expect(row).toHaveText('Reclamar este negocio gratis');
 await row.click();
}
async function finishByEmailCode(page:Page,slug:string,db:ReturnType<typeof dirDb>){
 await expect(page.locator('[data-place-claim][data-ready]')).toBeVisible({timeout:45000});
 await expect(page.locator('[data-claim-step]')).toHaveText('Paso 1 de 3');
 await expect(page.getByRole('link',{name:/Inicie sesión/})).toHaveCount(0);
 await page.getByRole('button',{name:'Enviar código al correo'}).click();
 await expect(page.locator('[data-claim-step]')).toHaveText('Paso 2 de 3');
 const place=(await db.from('dir_places').select('id').eq('slug',slug).single()).data!;
 const claim=(await db.from('dir_place_claims').select('id').eq('place_id',place.id).eq('status','code_sent').single()).data!;
 const mail=await readClaimMailbox(page.context(),claim.id);
 await page.getByLabel('Código de 6 dígitos').fill(mail.code!);
 await page.getByRole('button',{name:'Confirmar código'}).click();
 await expect(page.locator('[data-claim-step]')).toHaveText('Paso 3 de 3');
 await expect(page.locator('[data-place-claim-done="done"]')).toContainText('usted ya administra esta ficha');
 await expect(page.getByRole('heading',{name:'Negocio reclamado'})).toBeVisible();
 await expectNoHorizontalOverflow(page);
}

test('claim signed out: one sign-in, then straight to the verification step of the same place',async({page},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 const errors=collectPageErrors(page),{db,slug}=await seedClaimable(page);
 const user=await createDisposableAccount({prefix:'dir-claim-flow-out'});
 try{
  await tapClaimRow(page,slug);
  await page.waitForURL(/\/login\?redirect=/);
  expect(new URL(page.url()).searchParams.get('redirect')).toBe(`/negocios/${slug}/reclamar`);
  await waitForInteractivePage(page);
  await expect(page.locator('[data-login-context]')).toHaveText('Inicie sesión para reclamar este negocio');
  await openLoginForm(page);
  const main=page.locator('main');
  await main.locator('input[type="email"]').fill(user.email);
  await main.locator('input[type="password"]').fill(user.password);
  const terms=main.getByRole('checkbox');if(await terms.isVisible())await terms.check();
  await main.getByRole('button',{name:/Ingresar|Sign in/i}).first().click();
  // Lands directly on the claim step: no place page in between, no second «Inicie sesión».
  await page.waitForURL(new RegExp(`/negocios/${slug}/reclamar$`),{timeout:45000});
  await finishByEmailCode(page,slug,db);
  expect((await db.from('dir_places').select('claim_status').eq('slug',slug).single()).data!.claim_status).toBe('claimed');
  expect(errors()).toEqual([]);
 }finally{await cleanupDisposableAccount(user);}
});

test('claim signed in: the claim row opens the verification step directly',async({page},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 const errors=collectPageErrors(page),{db,slug}=await seedClaimable(page);
 const user=await createDisposableAccount({prefix:'dir-claim-flow-in'});
 const seen:string[]=[];page.on('framenavigated',f=>{if(f===page.mainFrame())seen.push(new URL(f.url()).pathname);});
 try{
  await login(page.context(),user);
  await tapClaimRow(page,slug);
  await page.waitForURL(new RegExp(`/negocios/${slug}/reclamar$`));
  await finishByEmailCode(page,slug,db);
  expect(seen.filter(p=>p.endsWith('/login'))).toEqual([]);
  expect(errors()).toEqual([]);
 }finally{await cleanupDisposableAccount(user);}
});

test('claim redirect: only this place\'s internal claim path, never an external target',async({page},info)=>{
 test.setTimeout(120000);local(info.project.use.baseURL);
 const {slug}=await seedClaimable(page);
 const r=await page.request.get(`${origin}/en/negocios/${slug}/reclamar`,{maxRedirects:0});
 expect(r.status()).toBeGreaterThanOrEqual(300);expect(r.status()).toBeLessThan(400);
 const to=new URL(r.headers()['location']!,origin);
 expect(to.pathname).toBe('/en/login');expect(to.searchParams.get('redirect')).toBe(`/en/negocios/${slug}/reclamar`);
 // A crafted claim path with a foreign host is not a place: 404, never a redirect elsewhere.
 const bad=await page.request.get(`${origin}/negocios/%2F%2Fevil.example/reclamar`,{maxRedirects:0});
 expect(bad.headers()['location']??'').not.toContain('evil.example');
});
