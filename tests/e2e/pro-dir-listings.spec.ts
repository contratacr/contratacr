import {test,expect,type Page} from 'playwright/test';
import sharp from 'sharp';
import {collectPageErrors,expectNoHorizontalOverflow,gotoOK} from './helpers';
import {headersFor,local,login,origin,ownerFixture} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {chooseEdition,dirDb,hideSeededPlaces,label,seedListing,seedPlace,uid,vehicleModel,visibleHtml} from './pro-dir-fixture';

// Multivertical V1/V4/R1/V2 (LOCAL Pro): /vehiculos and /inmuebles landings with search, listing detail pages (no
// plate/VIN/plano/folio ever public, reserved listings visible with the «Reservado» badge, rent warning, approximate
// location), and the Pro inventory (module gate by edition, owner reader, publish needs 4 photos). Owner of
// /[locale]/(vehiculos|inmuebles), /[locale]/dashboard/pro/inventario/* and /api/pro/dir-listings(-photos).
// Owner decision 2026-11-16: classified listings are OFF (DIRECTORY_LISTINGS_ENABLED, src/lib/directory/feature-flags.ts).
// The first test proves every listing surface answers 404 while off; the others only run when the flag is on in
// both the server and this test process (DIRECTORY_LISTINGS_ENABLED=true).
const listingsOn=process.env.DIRECTORY_LISTINGS_ENABLED==='true';
test.afterEach(()=>hideSeededPlaces());

// Launch mirror: classified listings live in the Pro inventory and are flagged off for launch.
test.skip(process.env.E2E_PRO_OFF==='1','classified listings live in the Pro inventory and are flagged off for launch');
test('Listings flag OFF: every vehicle/property listing surface answers 404',async({page,context},info)=>{
 test.skip(listingsOn,'Classified listings are enabled in this run.');
 test.setTimeout(240000);local(info.project.use.baseURL);
 const db=dirDb(),tag=label(),hilux=await vehicleModel(db);
 // Even an existing published listing is not reachable.
 const v=await seedListing(db,uid(),{listing:{vertical:'vehiculos',sellerKind:'private',title:`Hilux apagado ${tag}`,description:'Anuncio que no debe ser público.',priceMinor:1000000000,currency:'CRC',adminArea1:'San José',adminArea2:'Escazú'},vehicle:{...hilux,year:2019,condition:'used'}});
 for(const prefix of ['','/en'])for(const path of ['/vehiculos','/inmuebles',`/vehiculos/v/hilux-${v.code}`,'/inmuebles/i/casa-abcdef'])
  expect((await page.request.get(origin+prefix+path)).status(),prefix+path).toBe(404);
 // The Pro inventory pages are behind login. dashboard/pro has a loading.tsx, so Next streams the not-found page
 // with HTTP 200: assert the not-found render (noindex, no inventory) instead of the status code.
 const user=await createDisposableAccount({prefix:'dir-flag-off'});
 try{
  await login(context,user);
  for(const prefix of ['','/en'])for(const path of ['/dashboard/pro/inventario/vehiculos','/dashboard/pro/inventario/inmuebles'])
  {const html=await (await context.request.get(origin+prefix+path)).text();
   expect(html,prefix+path).toContain('noindex');expect(html,prefix+path).not.toContain('data-listing-inventory');
   await gotoOK(page,prefix+path);await expect(page.locator('[data-listing-inventory]')).toHaveCount(0);}
 }finally{await cleanupDisposableAccount(user);}
 for(const api of ['/api/directorio/search?vertical=vehiculos','/api/directorio/search?vertical=inmuebles','/api/directorio/facets?vertical=vehiculos','/api/directorio/search?q=carros'])
  expect((await page.request.get(origin+api)).status(),api).toBe(404);
 expect((await context.request.get(origin+'/api/pro/dir-listings?vertical=vehiculos')).status()).toBe(404);
 expect((await context.request.post(origin+'/api/pro/dir-listings',{headers:{Origin:origin},data:{}})).status()).toBe(404);
 expect((await context.request.post(origin+'/api/pro/dir-listing-photos',{headers:{Origin:origin},data:{}})).status()).toBe(404);
 // Dealers and agencies are still places: their page works, without a listings block or a link to /vehiculos.
 const slug=`agencia-lugar-${tag}`;await seedPlace(db,{slug,vertical:'vehicle_dealer',name:`Agencia Lugar ${tag}`});
 await gotoOK(page,`/negocios/${slug}`);
 await expect(page.getByRole('heading',{level:1})).toHaveText(`Agencia Lugar ${tag}`);
 await expect(page.locator('a[href="/vehiculos"]')).toHaveCount(0);
 await expect(page.locator('#place-listings, [data-place-listings]')).toHaveCount(0);
});
for(const language of ['es','en'] as const)test(`V/R: public listings, details and reserved badge [${language}]`,async({page},info)=>{
 test.skip(!listingsOn,'Classified listings are OFF by owner decision.');
 test.setTimeout(300000);local(info.project.use.baseURL);
 const en=language==='en',t=(es:string,english:string)=>en?english:es,prefix=en?'/en':'',db=dirDb(),tag=label(),errors=collectPageErrors(page);
 const hilux=await vehicleModel(db);
 const v=await seedListing(db,uid(),{listing:{vertical:'vehiculos',sellerKind:'private',title:`Toyota Hilux E2E ${tag}`,description:'Único dueño, mantenimiento al día.',priceMinor:1850000000,currency:'CRC',adminArea1:'San José',adminArea2:'Escazú',lat:9.918,lng:-84.14},
  vehicle:{...hilux,version:'SR 4x4',year:2020,condition:'used',mileageKm:85000,transmission:'manual',fuel:'diesel',drivetrain:'4x4',platePrivate:'BKZ-987',vinPrivate:'JTFSS22P0B0987654'}});
 const p=await seedListing(db,uid(),{listing:{vertical:'inmuebles',sellerKind:'private',title:`Apartamento E2E ${tag}`,description:'Dos habitaciones, cerca del centro.',priceMinor:45000000,currency:'CRC',adminArea1:'Heredia',adminArea2:'Heredia',lat:10.0,lng:-84.11},
  property:{operation:'rent',propertyType:'apartment',bedrooms:2,bathrooms:1,builtM2:70,minLeaseMonths:12,cadastralPlanPrivate:'H-1234567-2020',folioRealPrivate:'4-123456-000'}},{status:'reserved'});
 // landing + search
 await gotoOK(page,`${prefix}/vehiculos?q=${encodeURIComponent('Hilux E2E '+tag)}`);
 await expect(page.getByRole('heading',{level:1})).toHaveText(t('Vehículos en Costa Rica','Vehicles in Costa Rica'));
 await expect(page.locator(`[data-search-item="l:${v.code}"]`)).toBeVisible();
 await expectNoHorizontalOverflow(page);
 await gotoOK(page,`${prefix}/inmuebles?operation=rent&q=${encodeURIComponent('Apartamento E2E '+tag)}`);
 await expect(page.getByRole('heading',{level:1})).toHaveText(t('Casas, apartamentos y lotes','Homes, apartments and land'));
 await expect(page.locator(`[data-search-item="l:${p.code}"]`)).toHaveAttribute('data-listing-status','reserved');
 await gotoOK(page,`${prefix}/inmuebles?operation=sale&q=${encodeURIComponent('Apartamento E2E '+tag)}`);
 await expect(page.locator(`[data-search-item="l:${p.code}"]`)).toHaveCount(0);
 // vehicle detail: a stale slug redirects to the canonical one; private fields never reach the page
 await gotoOK(page,`${prefix}/vehiculos/v/cualquier-cosa-${v.code}`);
 await expect(page).toHaveURL(new RegExp(`/vehiculos/v/toyota-hilux-e2e-${tag}-${v.code}$`));
 await expect(page.getByRole('heading',{level:1})).toHaveText(`Toyota Hilux E2E ${tag}`);
 await expect(page.locator('[data-listing-actions]')).toBeVisible();
 const vHtml=await page.content();for(const secret of ['BKZ-987','JTFSS22P0B0987654'])expect(vHtml).not.toContain(secret);
 await expectNoHorizontalOverflow(page);
 // property detail: reserved badge, rent warning, approximate location, no plano/folio
 await gotoOK(page,`${prefix}/inmuebles/i/x-${p.code}`);
 await expect(page.getByRole('heading',{level:1})).toHaveText(`Apartamento E2E ${tag}`);
 await expect(page.locator('[data-listing-reserved]').first()).toBeVisible();
 await expect(page.locator('[data-listing-rent-warning]')).toBeVisible();
 await expect(page.locator('[data-listing-location-approx]')).toBeVisible();
 const pHtml=await page.content();for(const secret of ['H-1234567-2020','4-123456-000'])expect(pHtml).not.toContain(secret);
 expect(await visibleHtml(page)).not.toContain('undefined');
 await expectNoHorizontalOverflow(page);
 // unknown code → 404
 expect((await page.request.get(`${origin}${prefix}/vehiculos/v/nada-zzzzzz`)).status()).toBe(404);
 expect(errors()).toEqual([]);
});

test('V2: Pro inventory, module gate and 4-photo rule',async({page,context},info)=>{
 test.skip(!listingsOn,'Classified listings are OFF by owner decision.');
 test.setTimeout(300000);local(info.project.use.baseURL);
 const tag=label(),f=await ownerFixture(context,'dir-'+tag);
 try{
  const db=f.db,owner=f.owner,headers=headersFor(owner),hilux=await vehicleModel(db);
  // Edition «servicios» (implicit) has no vehicle inventory: the route refuses with module_unavailable.
  const off=await context.request.get(`${origin}/api/pro/dir-listings?vertical=vehiculos`,{headers});
  expect(off.status()).toBe(403);expect((await off.json()).reason).toBe('module_unavailable');
  await chooseEdition(db,owner.id,'autos');
  const list=await context.request.get(`${origin}/api/pro/dir-listings?vertical=vehiculos`,{headers});
  expect(list.status(),await list.text()).toBe(200);
  expect((await context.request.get(`${origin}/api/pro/dir-listings?vertical=inmuebles`,{headers})).status()).toBe(403);
  // create through the route (draft), publish refused without photos (SQL rule), then 4 photo rows → publish OK
  const listingId=uid();
  const created=await context.request.post(`${origin}/api/pro/dir-listings`,{headers,data:{action:'create',actionId:uid(),listingId,revision:0,
   listing:{vertical:'vehiculos',sellerKind:'private',title:`Hilux inventario ${tag}`,description:'Bien cuidado, revisión técnica al día.',priceMinor:1500000000,currency:'CRC',adminArea1:'San José',adminArea2:'Escazú'},
   vehicle:{...hilux,year:2019,condition:'used'}}});
  expect(created.status(),await created.text()).toBe(200);
  const noPhotos=await context.request.post(`${origin}/api/pro/dir-listings`,{headers,data:{action:'status',actionId:uid(),listingId,revision:1,status:'published'}});
  expect(noPhotos.status()).toBe(422);expect((await noPhotos.json()).reason).toBe('photos_missing');
  // Not the seller → not found (no leak).
  const other=await context.request.post(`${origin}/api/pro/dir-listings`,{headers,data:{action:'status',actionId:uid(),listingId:uid(),revision:1,status:'published'}});
  expect(other.status()).toBe(404);
  // inventory page renders the owner's listing
  await gotoOK(page,'/dashboard/pro/inventario/vehiculos');
  await expect(page.locator('[data-listing-inventory="vehiculos"]')).toBeVisible({timeout:45000});
  await expect(page.locator('[data-inventory-item]').filter({hasText:`Hilux inventario ${tag}`})).toBeVisible({timeout:45000});
  await expectNoHorizontalOverflow(page);
  // a different seller's published listing is also not editable from this account
  const foreign=await seedPlace(db,{slug:`agencia-e2e-${tag}`,vertical:'vehicle_dealer',name:`Agencia E2E ${tag}`});
  const linked=await context.request.post(`${origin}/api/pro/dir-listings`,{headers,data:{action:'create',actionId:uid(),listingId:uid(),revision:0,
   listing:{vertical:'vehiculos',sellerKind:'business',placeId:foreign.placeId,title:`No es mi agencia ${tag}`,priceMinor:1000000000,currency:'CRC'},vehicle:{...hilux,year:2018,condition:'used'}}});
  expect(linked.status()).toBe(403);expect((await linked.json()).reason).toBe('listing_place_not_managed');
 }finally{await f.cleanup();}
});

// V3 + V5 (2026-11-28): real photo upload from the inventory editor (browser-made variants, private bucket), public
// gallery served by /api/anuncios/foto/<id> only while the listing is public, and buyer requests (test drive /
// interest) with the seller's inbox in the inventory. ES flow end to end; the EN request page is checked too.
// Random colour per photo: the anti-fraud rule flags a photo whose sha256 matches another seller's (earlier runs).
const rnd=()=>Math.floor(Math.random()*256);
const jpeg=(_hint:string)=>sharp({create:{width:1200,height:900,channels:3,background:{r:rnd(),g:rnd(),b:rnd()}}}).jpeg().toBuffer();
const imageLoaded=(page:Page,selector:string)=>expect.poll(()=>page.locator(selector).first().evaluate(img=>(img as HTMLImageElement).complete&&(img as HTMLImageElement).naturalWidth>0),{timeout:45000}).toBe(true);
test('V3/V5: inventory photo upload, public gallery and buyer requests',async({page,context,browser},info)=>{
 test.skip(!listingsOn,'Classified listings are OFF by owner decision.');
 test.setTimeout(420000);local(info.project.use.baseURL);
 const tag=label(),f=await ownerFixture(context,'dirp-'+tag),errors=collectPageErrors(page);
 const buyer=await createDisposableAccount({prefix:'dir-buyer'}),buyerContext=await browser.newContext({baseURL:origin}),anon=await browser.newContext({baseURL:origin});
 try{
  const db=f.db,owner=f.owner,headers=headersFor(owner),hilux=await vehicleModel(db);
  await chooseEdition(db,owner.id,'autos');
  const listingId=uid(),title=`Hilux con fotos ${tag}`;
  const created=await context.request.post(`${origin}/api/pro/dir-listings`,{headers,data:{action:'create',actionId:uid(),listingId,revision:0,
   listing:{vertical:'vehiculos',sellerKind:'private',title,description:'Bien cuidado, revisión técnica al día y llantas nuevas.',priceMinor:1500000000,currency:'CRC',adminArea1:'San José',adminArea2:'Escazú'},
   vehicle:{...hilux,year:2019,condition:'used'}}});
  expect(created.status(),await created.text()).toBe(200);const code=(await created.json()).code as string;expect(code).toMatch(/^[2-9a-hjkmnp-z]{6}$/);
  // Upload 4 photos from the editor.
  await gotoOK(page,'/dashboard/pro/inventario/vehiculos');
  const row=page.locator(`[data-inventory-item="${code}"]`);await expect(row).toBeVisible({timeout:45000});
  await row.getByRole('button',{name:/^Editar/}).click();
  const editor=page.locator('[data-inventory-editor="edit"]');await expect(editor.locator('[data-inventory-photos="0"]')).toBeVisible();
  await editor.locator('[data-inventory-photo-input]').setInputFiles(await Promise.all(['#264653','#2a9d8f','#e9c46a','#f4a261'].map(async(c,i)=>({name:`foto-${i+1}.jpg`,mimeType:'image/jpeg',buffer:await jpeg(c)}))));
  await expect(editor.locator('[data-inventory-photos="4"]')).toBeVisible({timeout:120000});
  await expect(editor.locator('[data-inventory-photo-error]')).toHaveCount(0);
  await imageLoaded(page,'[data-inventory-photo] img');
  await expectNoHorizontalOverflow(page);
  // Remove one, add it back: still 4.
  await editor.locator('[data-inventory-photo-remove]').last().click();await expect(editor.locator('[data-inventory-photos="3"]')).toBeVisible({timeout:45000});
  await editor.locator('[data-inventory-photo-input]').setInputFiles({name:'foto-5.jpg',mimeType:'image/jpeg',buffer:await jpeg('#e76f51')});
  await expect(editor.locator('[data-inventory-photos="4"]')).toBeVisible({timeout:60000});
  const media=(await db.from('dir_listing_media').select('id,exif_stripped').eq('listing_id',listingId).eq('status','active')).data??[];
  expect(media).toHaveLength(4);expect(media.every(m=>m.exif_stripped===true)).toBe(true);
  // Draft photos are private: anonymous 404, the seller 200.
  expect((await anon.request.get(`/api/anuncios/foto/${media[0].id}?s=320`)).status()).toBe(404);
  expect((await context.request.get(`${origin}/api/anuncios/foto/${media[0].id}?s=320`)).status()).toBe(200);
  await editor.getByRole('button',{name:'Cancelar'}).click();
  await row.locator('[data-inventory-action="published"]').click();
  await expect(row).toHaveAttribute('data-status','published',{timeout:45000});
  // Public gallery with real images.
  const pub=await anon.newPage();
  await gotoOK(pub,`/vehiculos/v/x-${code}`);
  await expect(pub.locator('[data-listing-gallery="4"]')).toBeVisible();await imageLoaded(pub,'[data-listing-gallery] img');
  const big=await anon.request.get(`/api/anuncios/foto/${media[0].id}?s=1600`);expect(big.status()).toBe(200);expect(big.headers()['content-type']).toMatch(/^image\/(webp|jpeg)$/);
  // Requests: anonymous → login; own listing refused; buyer sends a test-drive request once.
  // Canonical path (the x- slug above was redirected): /solicitar first sends a stale slug to the canonical one.
  const reqPath=`${new URL(pub.url()).pathname}/solicitar?accion=prueba`;
  const loginRedirect=await anon.request.get(reqPath,{maxRedirects:0});expect([302,303,307,308]).toContain(loginRedirect.status());
  expect(loginRedirect.headers()['location']).toContain('/login?redirect=');
  expect((await anon.request.post(`/api/anuncios/${code}/solicitud`,{headers:{Origin:origin},data:{requestId:uid(),kind:'interest',name:'Anónimo'}})).status()).toBe(401);
  const own=await context.request.post(`${origin}/api/anuncios/${code}/solicitud`,{headers:{Origin:origin},data:{requestId:uid(),kind:'interest',name:'Yo mismo'}});
  expect(own.status()).toBe(409);expect((await own.json()).reason).toBe('own_listing');
  await login(buyerContext,buyer);const bp=await buyerContext.newPage();
  await gotoOK(bp,`/vehiculos/v/x-${code}`);
  await bp.locator('[data-listing-schedule]').click();await expect(bp).toHaveURL(/\/solicitar\?accion=prueba$/);
  const form=bp.locator('[data-listing-request-form="test_drive"]');await expect(form).toBeVisible();
  await expect(form.getByRole('heading',{level:1})).toHaveText('Agendar prueba de manejo');
  await form.getByLabel('Nombre').fill('Comprador E2E '+tag);await form.getByLabel('Teléfono (opcional)').fill('8888 1234');
  await form.locator('[data-listing-request-slot]').selectOption('morning');
  await form.getByLabel('Mensaje (opcional, sin enlaces)').fill('Vea www.ejemplo.com');await form.locator('[data-listing-request-send]').click();
  await expect(form.locator('[data-listing-request-error]')).toContainText('enlaces');
  await form.getByLabel('Mensaje (opcional, sin enlaces)').fill('¿Puedo verlo el sábado?');await form.locator('[data-listing-request-send]').click();
  await expect(bp.locator('[data-listing-request-done="sent"]')).toBeVisible({timeout:45000});
  await expectNoHorizontalOverflow(bp);
  const again=await buyerContext.request.post(`${origin}/api/anuncios/${code}/solicitud`,{headers:{Origin:origin},data:{requestId:uid(),kind:'test_drive',name:'Comprador E2E'}});
  expect(again.status()).toBe(200);expect((await again.json()).duplicate).toBe(true);
  expect((await buyerContext.request.post(`${origin}/api/anuncios/${code}/solicitud`,{headers:{Origin:origin},data:{requestId:uid(),kind:'visit',name:'Comprador E2E'}})).status()).toBe(400);
  // EN request page.
  await gotoOK(bp,`/en/vehiculos/v/x-${code}/solicitar?accion=interes`);
  await expect(bp.locator('[data-listing-request-form="interest"]').getByRole('heading',{level:1})).toHaveText('I am interested in this listing');
  // Seller inbox in the inventory.
  await gotoOK(page,'/dashboard/pro/inventario/vehiculos');
  const inbox=page.locator('[data-listing-requests]');const item=inbox.locator('[data-listing-request]').filter({hasText:'Comprador E2E '+tag});
  await expect(item).toBeVisible({timeout:45000});await expect(item).toContainText('Prueba de manejo');await expect(item).toContainText(buyer.email);await expect(item).toContainText('8888 1234');
  await item.locator('[data-listing-request-seen]').click();await expect(item).toHaveAttribute('data-status','seen',{timeout:45000});
  await item.locator('[data-listing-request-close]').click();await expect(inbox.locator('[data-listing-request]').filter({hasText:'Comprador E2E '+tag})).toHaveCount(0,{timeout:45000});
  // Another account cannot change it.
  const requestId=(await db.from('dir_listing_requests').select('id').eq('listing_id',listingId).limit(1).single()).data!.id;
  expect((await buyerContext.request.post(`${origin}/api/pro/dir-listing-requests`,{headers:{Origin:origin},data:{requestId,status:'seen'}})).status()).not.toBe(200);
  // Archived → photos stop being public and the request page is gone.
  await row.locator('[data-inventory-action="archived"]').click();await page.getByRole('button',{name:'Confirmar'}).click();
  await expect(page.locator('[data-inventory-item]').filter({hasText:title})).toHaveCount(0,{timeout:45000});
  expect((await anon.request.get(`/api/anuncios/foto/${media[0].id}?s=800`)).status()).toBe(404);
  expect((await buyerContext.request.get(`${origin}${reqPath}`)).status()).toBe(404);
  expect(errors()).toEqual([]);
 }finally{await buyerContext.close();await anon.close();await cleanupDisposableAccount(buyer);await f.cleanup();}
});
