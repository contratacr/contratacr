import {test,expect} from 'playwright/test';
import {collectPageErrors,expectNoHorizontalOverflow,gotoOK} from './helpers';
import {local,login,origin} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {openPlaceTab,claimByEmail,dirDb,hideSeededPlaces,label,postJson,seedPlace,uid} from './pro-dir-fixture';

// Yelp parity Y18/Y39 (migration 603): the owner publishes offers in «Mi negocio › Ofertas» (one for everybody, one
// "al hacer check-in"), they show on the place page and in the sections' "Ofertas" filter (offers=1) without changing
// the order; a customer checks in with the browser location (within 200 m → verified; coordinates never stored), sees
// the check-in offer, and the place lands in "He estado"; once per day; the owner cannot check in; ending an offer
// removes it. Owner of /dashboard/negocio/ofertas, /api/negocio/ofertas and /api/lugar/[slug]/checkin.
test.afterEach(()=>hideSeededPlaces());
const crDay=(plus:number)=>new Date(Date.now()+plus*86400000).toLocaleDateString('en-CA',{timeZone:'America/Costa_Rica'});

for(const language of ['es','en'] as const)test(`offers and check-in [${language}]`,async({page,context,browser},info)=>{
 test.setTimeout(300000);local(info.project.use.baseURL);
 const en=language==='en',t=(es:string,english:string)=>en?english:es,prefix=en?'/en':'',db=dirDb(),tag=label();
 const slug=`soda-ofertas-${tag}`,other=`soda-sin-ofertas-${tag}`,lat=10.45,lng=-84.99;
 const {placeId}=await seedPlace(db,{slug,vertical:'restaurant',name:`Soda Ofertas ${tag}`,lat,lng});
 await seedPlace(db,{slug:other,vertical:'restaurant',name:`Soda Sin Ofertas ${tag}`,lat:lat+0.001,lng});
 const errors=collectPageErrors(page);let owner:DisposableAccount|undefined,customer:DisposableAccount|undefined;
 try{
  owner=await createDisposableAccount({prefix:'dir-offers-owner'});await login(context,owner);await claimByEmail(context,slug);
  await gotoOK(page,`${prefix}/dashboard/negocio/ofertas?lugar=${slug}`);
  const form=page.locator('[data-business-offer-form]');await expect(page.locator('[data-business-offers][data-ready]')).toBeVisible({timeout:30000});
  await form.getByLabel(t('Título','Title')).fill(t('Café gratis con el desayuno','Free coffee with breakfast'));
  await form.getByLabel(t('Condiciones','Terms')).fill(t('De lunes a viernes, de 7:00 a 10:00.','Monday to Friday, 7:00 to 10:00.'));
  await form.getByRole('button',{name:t('Publicar promoción','Publish promotion')}).click();
  await expect(form.locator('[data-business-offer-msg="ok"]')).toBeVisible();
  await form.getByLabel(t('Título','Title')).fill(t('10 % al hacer check-in','10 % off when you check in'));
  await form.getByLabel(t('Condiciones','Terms')).fill(t('Muestre su check-in al pagar.','Show your check-in when paying.'));
  await form.locator('[data-business-offer-checkin]').check();
  await form.getByRole('button',{name:t('Publicar promoción','Publish promotion')}).click();
  await expect(page.locator('[data-business-offer][data-status="active"]')).toHaveCount(2);
  await expectNoHorizontalOverflow(page);
  // Bad dates and links are refused.
  expect((await postJson(context,'/api/negocio/ofertas',{op:'create',offerId:uid(),placeId,title:'Oferta vieja',terms:'x',startsOn:crDay(-10),endsOn:crDay(-5),onCheckin:false})).status).toBe(400);
  expect((await postJson(context,'/api/negocio/ofertas',{op:'create',offerId:uid(),placeId,title:'Vea www.ejemplo.com',terms:'x',startsOn:crDay(0),endsOn:crDay(3),onCheckin:false})).status).toBe(400);
  // The owner cannot check in at their own place.
  expect((await postJson(context,`/api/lugar/${slug}/checkin`,{})).status).toBe(403);

  // «Ofertas» filter: only the place with an offer; the plain list keeps both (same order rules).
  const all=await page.request.get(`${origin}/api/directorio/search?vertical=restaurantes&q=${tag}`);expect(all.status()).toBe(200);
  const allSlugs=((await all.json()).items as {slug:string}[]).map(i=>i.slug);expect(allSlugs).toEqual(expect.arrayContaining([slug,other]));
  const only=await page.request.get(`${origin}/api/directorio/search?vertical=restaurantes&q=${tag}&offers=1`);expect(only.status()).toBe(200);
  expect(((await only.json()).items as {slug:string}[]).map(i=>i.slug)).toEqual([slug]);

  // A customer sees the offers, checks in with the location and gets the check-in offer; the place goes to «He estado».
  customer=await createDisposableAccount({prefix:'dir-offers-customer'});
  const cc=await browser.newContext({baseURL:origin,geolocation:{latitude:lat+0.0005,longitude:lng},permissions:['geolocation']});await login(cc,customer);
  const cp=await cc.newPage();const cErrors=collectPageErrors(cp);
  await gotoOK(cp,`${prefix}/negocios/${slug}`);await openPlaceTab(cp,'info');
  const offers=cp.locator('[data-place-offers="2"]');await expect(offers).toBeVisible();
  await expect(offers).toContainText(t('Café gratis con el desayuno','Free coffee with breakfast'));
  await expect(offers).toContainText(t('Al hacer check-in','When you check in'));
  const box=cp.locator('[data-place-checkin][data-ready]');await expect(box).toBeVisible({timeout:30000});
  await box.locator('[data-place-checkin-location]').check();
  await box.locator('[data-place-checkin-button]').click();
  await expect(box.locator('[data-place-checkin-done="verified"]')).toBeVisible({timeout:30000});
  await expect(box.locator('[data-place-checkin-offers="1"]')).toContainText(t('10 % al hacer check-in','10 % off when you check in'));
  await expectNoHorizontalOverflow(cp);
  const rows=(await db.from('dir_place_checkins').select('verified').eq('place_id',placeId).eq('user_id',customer.id)).data!;
  expect(rows).toEqual([{verified:true}]);
  // Raw coordinates are never stored: the table has no coordinate columns.
  const cols=await db.from('dir_place_checkins').select('*').eq('place_id',placeId).limit(1);expect(Object.keys(cols.data![0]!).sort()).toEqual(['created_at','day','id','place_id','user_id','verified']);
  // Same day again: still one check-in.
  expect((await postJson(cc,`/api/lugar/${slug}/checkin`,{})).status).toBe(200);
  expect((await db.from('dir_place_checkins').select('id').eq('place_id',placeId).eq('user_id',customer.id)).data!.length).toBe(1);
  await expect.poll(async()=>{const l=await cc.request.get(`${origin}/api/listas?slug=${slug}`);const j=await l.json();return (j.items as {name:string;hasPlace:boolean|null}[]).find(x=>x.name==='He estado')?.hasPlace??false;},{timeout:20000}).toBe(true);
  await cp.reload();await openPlaceTab(cp,'info');await expect(cp.locator('[data-place-checkin-done]')).toBeVisible({timeout:30000});
  // 2026-12-11 (testing-notes 2026-12-10 «Check-in solo donde sirve»): a place without a «al hacer check-in» offer shows no
  // check-in box at all, signed in or not. Far away → not verified is still checked there, through the same API the box uses
  // (the location is 5 km off).
  await gotoOK(cp,`${prefix}/negocios/${other}`);await openPlaceTab(cp,'info');
  await expect(cp.locator('[data-place-info]')).toBeVisible();await expect(cp.locator('[data-place-checkin]')).toHaveCount(0);
  const far=await postJson(cc,`/api/lugar/${other}/checkin`,{lat:lat+0.05,lng});
  expect(far.status).toBe(200);expect(far.body?.verified).toBe(false);
  expect(cErrors()).toEqual([]);

  // Ending the everyday offer removes it from the page.
  await page.reload();
  const everyday=page.locator('[data-business-offer][data-status="active"]').filter({hasText:t('Café gratis','Free coffee')});
  await everyday.locator('[data-business-offer-end]').click();
  await expect(page.locator('[data-business-offer][data-status="ended"]')).toHaveCount(1);
  await cp.goto(`${prefix}/negocios/${slug}`);await openPlaceTab(cp,'info');await expect(cp.locator('[data-place-offers="1"]')).toBeVisible();
  await cc.close();
  expect(errors()).toEqual([]);
 }finally{for(const a of [customer,owner])await cleanupDisposableAccount(a);}
});
