import {test,expect} from 'playwright/test';
import {collectPageErrors,gotoOK,expectNoHorizontalOverflow,elegir} from './helpers';
import {local,origin} from './pro-round2-fixture';
import {regressionAdminClient} from './seed';
import {hideSeededPlaces,openPlaceTab,trackPlace} from './pro-dir-fixture';

// Multivertical F1/F2 (LOCAL Pro): canonical place page /negocios/<slug>. Draft → 404; published → page with hours,
// verification label and OSM attribution; pharmacy without license_verified → public with a neutral «permit not verified»
// note (owner decision 2026-11-17); public report (idempotent
// reportId) and removal request accepted → 404. Loopback only; seed data is synthetic.
// DRAFT: not run yet (written while the full regression was running). Owner of /[locale]/negocios and
// /api/lugar/[slug]/reporte in verify-app-surface-ownership.mjs.
test.afterEach(()=>hideSeededPlaces());

for(const language of ['es','en'] as const)test(`F1/F2: place page, attribution, report and removal [${language}]`,async({page},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 const en=language==='en',t=(es:string,english:string)=>en?english:es,db=regressionAdminClient(),staff=crypto.randomUUID(),label=crypto.randomUUID().slice(0,8);
 const slug='soda-e2e-'+label,placeId=crypto.randomUUID(),pharmacyId=crypto.randomUUID(),prefix=en?'/en':'';
 const mutate=async(input:Record<string,unknown>)=>{const r=await db.rpc('dir_place_mutate',{p_actor:staff,p_input:{actionId:crypto.randomUUID(),...input}});if(r.error)throw r.error;return r.data as {revision:number};};
 trackPlace(placeId,staff);trackPlace(pharmacyId,staff);
 const errors=collectPageErrors(page);
 let rev=(await mutate({action:'create',placeId,revision:0,source:{id:'osm',ref:'node/e2e'+label},verificationLevel:'imported',
  place:{slug,vertical:'restaurant',name:'Soda E2E '+label,adminArea1:'San José',locality:'San José',addressLine:'Avenida Central',lat:9.933,lng:-84.08,phone:'+506 2200 0001'}})).revision;
 expect((await page.request.get(origin+prefix+'/negocios/'+slug)).status()).toBe(404);// draft
 rev=(await mutate({action:'hours',placeId,revision:rev,hours:[{weekday:1,opens:'08:00',closes:'17:00'}]})).revision;
 rev=(await mutate({action:'status',placeId,revision:rev,status:'published'})).revision;
 // 2026-11-27: the old address /lugar/<slug> answers a permanent 308 to /negocios/<slug>, keeping the query.
 const old=await page.request.get(origin+prefix+'/lugar/'+slug+'?ref=e2e',{maxRedirects:0});
 expect(old.status()).toBe(308);expect(new URL(old.headers()['location'],origin).pathname+new URL(old.headers()['location'],origin).search).toBe(prefix+'/negocios/'+slug+'?ref=e2e');
 await gotoOK(page,prefix+'/negocios/'+slug);await openPlaceTab(page,'info');
 await expect(page.getByRole('heading',{level:1})).toHaveText('Soda E2E '+label);
 await expect(page.locator('[data-place-verification]')).toHaveCount(0);// 2026-11-27: no «No reclamado» label; the claim box at the end invites the owner
 await expect(page.locator('[data-place-claim-link]')).toBeVisible();
 // 2026-11-27: no footer data credit on the page (the map's attribution control and the Terms carry the OSM/ODbL credit).
 await expect(page.locator('[data-place-sources]')).toHaveCount(0);
 await expect(page.locator('section[aria-labelledby="place-hours"] dt',{hasText:t('Lunes','Monday')})).toBeVisible();
 // 2026-11-19 (Yelp biz-page model): rating line, open status, action bar, side card with «Llamar» and the compact
 // claim link, the section-colour hero instead of an empty photo box, and the phones' fixed action bar.
 await expect(page.locator('[data-rating-line="none"]')).toHaveText(t('Sin reseñas todavía','No reviews yet'));
 await expect(page.locator('[data-place-open-status]')).toHaveCount(1);
  // 2026-11-26 (owner: card-like header): no tile without photos; ONE chip row (Llamar…, Guardar, Compartir) replaces the
 // phones' fixed bar; the side card keeps «Llamar» from lg and the claim link (after the tabs on phones).
 // 2026-11-26 (identity card like the professional profile): without photos the round avatar is the section tile.
 await expect(page.locator('[data-place-header] [data-place-avatar="monogram"]')).toHaveCount(1);// 2026-12-10 (owner): no logo and no photo → the monogram
 // Phones: Guardar/Compartir/Agregar fotos live in the bar's «…» sheet (owner 2026-11-26); inline from lg.
 if(!info.project.name.includes('mobile'))await expect(page.locator('[data-place-actions-bar] [data-share-button]')).toBeVisible();
 await expect(page.locator('[data-place-contact-buttons] [data-place-contact="call"]')).toHaveAttribute('href','tel:+50622000001');
 await expect(page.locator('[data-place-side-card] [data-place-side-row="phone"] [data-place-contact="call"]')).toHaveAttribute('href','tel:+50622000001');
 // 2026-11-27: the claim box and «Sugerir un cambio» sit only at the end of «Información», never in the side card.
 // 2026-12-11: business pages have no tab panels any more (testing-notes «Fichas y perfiles planos» 2026-12-10 and «Perfiles
 // en computadora iguales al teléfono»): «Información» is the flat [data-place-info] section, still ending with the claim row.
 await expect(page.locator('[data-place-info] [data-place-info-end] [data-place-claim-link]')).toBeVisible();
 await expect(page.locator('[data-place-side-card] [data-place-claim-link], [data-place-side-card] [data-place-suggest]')).toHaveCount(0);
 await expect(page.locator('[data-place-mobile-bar]')).toHaveCount(0);
 await expectNoHorizontalOverflow(page);
 const robots=await page.locator('meta[name="robots"]').getAttribute('content');expect(robots).not.toContain('noindex');// indexing rule 2026-11-18 (DIR_INDEX_IMPORTED): an imported place with a phone/hours is indexable
 // pharmacy: published but not license_verified → public, with a neutral note (owner decision 2026-11-17)
 const ph=await mutate({action:'create',placeId:pharmacyId,revision:0,place:{slug:'farmacia-e2e-'+label,vertical:'pharmacy',name:'Farmacia E2E '+label}});
 await mutate({action:'status',placeId:pharmacyId,revision:ph.revision,status:'published'});
 await gotoOK(page,prefix+'/negocios/farmacia-e2e-'+label);
 await openPlaceTab(page,'info');
 await expect(page.locator('[data-pharmacy-license="unverified"]')).toContainText(t('Permiso sin verificar por ContrataCR.','License not verified by ContrataCR.'));
 await expect(page.locator('[data-place-verification]')).toHaveCount(0);
 await gotoOK(page,prefix+'/negocios/'+slug);await openPlaceTab(page,'info');
 // report through the real form; a second identical POST with the same reportId is accepted once
 // 2026-11-27: «Sugerir un cambio» opens the form in correction mode (data reasons only, no removal request);
 // «Reportar» (the «…» menu, #reportar) opens «Reportar un problema o pedir el retiro» with every reason.
 await page.waitForLoadState('networkidle');await page.locator('[data-place-suggest]').click();
 await expect(page.locator('details[data-place-report]')).toHaveAttribute('open','');
 await expect(page.getByLabel(t('¿Qué hay que cambiar?','What needs to change?')).locator('option[value="removal_request"]')).toHaveCount(0);
 await page.evaluate(()=>window.location.replace('#reportar'));
 await expect(page.getByLabel(t('Motivo','Reason'))).toBeVisible();
 await elegir(page.getByLabel(t('Motivo','Reason')),'removal_request');
 await page.getByLabel(t('Detalle','Details')).fill(t('Soy el dueño y pido retirar la ficha.','I own it and request removal.'));
 await page.getByRole('button',{name:t('Enviar reporte','Send report')}).click();
 await expect(page.locator('[data-place-report="sent"]')).toBeVisible();
 const reports=(await db.from('dir_reports').select('id,kind').eq('place_id',placeId).throwOnError()).data!;expect(reports).toHaveLength(1);
 const bad=await page.request.post(origin+'/api/lugar/'+slug+'/reporte',{headers:{Origin:origin},data:{reportId:crypto.randomUUID(),kind:'spam',message:'x'}});expect(bad.status()).toBe(400);
 const resolved=await db.rpc('dir_report_resolve',{p_actor:staff,p_input:{actionId:crypto.randomUUID(),reportId:reports[0].id,decision:'accept',revision:rev}});expect(resolved.error).toBeNull();
 expect((await page.request.get(origin+prefix+'/negocios/'+slug)).status()).toBe(404);
 expect(errors()).toEqual([]);
});

// Owner 2026-11-27: «al refrescar el navbar se mueve» and «también deberían de salir los iconos de las redes sociales».
// (1) On a phone the bar of /negocios is «← Sección ···» from the FIRST paint: the server HTML (JavaScript off) already has
// the back arrow, the centred title and the «…», at the same pixels as after hydration, and never the logo or the ☰.
// (2) Social links stored in attributes.social (and a «website» that is really a Facebook page) show as links:
// https only, the network's own host, new tab, rel="noopener noreferrer"; a foreign host is never shown. Synthetic seed.
// 2026-12-11: they are rows of «Contacto» inside «Información» (testing-notes 2026-12-10 «Barra de secciones unida a la
// cabecera, Información primero, redes en una fila» and 2026-12-11 «Perfiles en computadora iguales al teléfono»: the
// header icon row was removed); Google Maps and Waze live in «Cómo llegar».
test('place header pixel-stable from first paint; social links from real data only',async({page,browser},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 const db=regressionAdminClient(),staff=crypto.randomUUID(),label=crypto.randomUUID().slice(0,8),placeId=crypto.randomUUID(),slug='soda-redes-'+label;
 const mutate=async(input:Record<string,unknown>)=>{const r=await db.rpc('dir_place_mutate',{p_actor:staff,p_input:{actionId:crypto.randomUUID(),...input}});if(r.error)throw r.error;return r.data as {revision:number};};
 trackPlace(placeId,staff);const errors=collectPageErrors(page);
 const rev=(await mutate({action:'create',placeId,revision:0,source:{id:'osm',ref:'node/e2e-redes-'+label},verificationLevel:'imported',
  place:{slug,vertical:'restaurant',name:'Soda Redes '+label,adminArea1:'San José',lat:9.933,lng:-84.08,phone:'+506 2200 0002',website:'https://www.facebook.com/sodaredes'+label,
   attributes:{social:{instagram:'@sodaredes'+label,tiktok:'https://www.tiktok.com/@sodaredes'+label}}}})).revision;
 await mutate({action:'status',placeId,revision:rev,status:'published'});
 const box=async(p:import('playwright/test').Page)=>p.evaluate(()=>{const q=(s:string)=>{const e=[...document.querySelectorAll(`header[data-testid="landing-navbar"] ${s}`)].find(x=>x.getBoundingClientRect().width>0);if(!e)return null;const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(n=>Math.round(n*2)/2);};
  return {back:q('[data-ccr-section-back]'),title:q('[data-ccr-section-title]'),menu:q('[data-ccr-section-menu]'),burger:q('[data-ccr-menu-burger]'),logo:q('a[aria-label="ContrataCR"]')};});
 const phone={viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3};
 const cold=await browser.newContext({...phone,javaScriptEnabled:false});
 try{
  const first=await cold.newPage();await first.goto(origin+'/negocios/'+slug,{waitUntil:'load'});await first.evaluate(()=>document.fonts.ready);
  const ssr=await box(first);
  expect(ssr.back,'server paints the back arrow').not.toBeNull();expect(ssr.menu,'server paints the «…»').not.toBeNull();
  expect(ssr.burger).toBeNull();expect(ssr.logo).toBeNull();
  // 2026-12-11 (testing-notes 2026-12-10 «Parte de arriba de los perfiles»): the bar says «Volver a resultados», centred, the
  // same on professional and business profiles (was the section name, «Restaurantes»).
  await expect(first.locator('[data-ccr-section-title]')).toHaveText('Volver a resultados');
  const warm=await browser.newContext(phone);
  try{
   const p=await warm.newPage();
   await p.addInitScript(()=>{(window as unknown as {__ls:number[]}).__ls=[];new PerformanceObserver(l=>{for(const e of l.getEntries() as unknown as {value:number;sources:{currentRect:DOMRectReadOnly;previousRect:DOMRectReadOnly}[]}[])
    if(e.sources.some(s=>s.previousRect.top<70||s.currentRect.top<70))(window as unknown as {__ls:number[]}).__ls.push(e.value);}).observe({type:'layout-shift',buffered:true});});
   await p.goto(origin+'/negocios/'+slug,{waitUntil:'load'});await p.reload({waitUntil:'load'});
   await expect(p.locator('header[data-testid="landing-navbar"][data-hydrated="true"]')).toHaveCount(1,{timeout:45000});await p.waitForTimeout(500);
   expect(await box(p),'header boxes after hydration = first paint').toEqual(ssr);
   expect(await p.evaluate(()=>(window as unknown as {__ls:number[]}).__ls.reduce((a,b)=>a+b,0)),'header CLS').toBe(0);
   // Social links (2026-12-11): rows of «Contacto» in «Información» — Facebook (from the website), Instagram (handle → link),
   // TikTok — each to the network's own https address, in a new tab, without referrer.
   const contact=p.locator('[data-place-info] [data-place-contact-block]');await expect(contact).toBeVisible();
   for(const [n,href] of [['facebook','https://www.facebook.com/sodaredes'+label],['instagram','https://www.instagram.com/sodaredes'+label],['tiktok','https://www.tiktok.com/@sodaredes'+label]]){
    const a=contact.locator(`[data-place-row="${n}"]`);await expect(a).toHaveAttribute('href',href);await expect(a).toHaveAttribute('target','_blank');await expect(a).toHaveAttribute('rel','noopener noreferrer');}
   await expect(contact.locator('[data-place-row]')).toHaveCount(3);
   // The seed has no street address: the «<name> · <address>» line is omitted (it would repeat the area, 2026-11-27).
   await expect(p.locator('[data-place-address-line]')).toHaveCount(0);
   // The Facebook page is not offered a second time as «Sitio web».
   await expect(p.locator('[data-place-row="website"], [data-place-action="website"], [data-place-contact="website"]')).toHaveCount(0);
   // Google Maps and Waze (2026-12-11): behind «Cómo llegar» (the phone sheet), no longer icons in the header.
   const go=p.locator('[data-place-directions-cta]').filter({visible:true}).first(),apps=p.locator('[data-place-directions-options]');
   await expect(async()=>{if(!(await apps.isVisible()))await go.click();await expect(apps).toBeVisible({timeout:2000});}).toPass({timeout:30000});
   await expect(apps.locator('[data-directions-app="google"]')).toHaveAttribute('href',/^https:\/\/www\.google\.com\/maps\//);
   await expect(apps.locator('[data-directions-app="waze"]')).toHaveAttribute('href',/^https:\/\/waze\.com\//);
  }finally{await warm.close();}
 }finally{await cold.close();}
 // Computers (2026-12-11: the same page as the phone, bigger): the same «Contacto» rows, and no icon row in the header.
 await page.setViewportSize({width:1280,height:900});await gotoOK(page,'/negocios/'+slug);
 await expect(page.locator('[data-place-info] [data-place-contact-block] [data-place-row]')).toHaveCount(3);
 await expect(page.locator('[data-place-info] [data-place-contact-block] [data-place-row="instagram"]')).toBeVisible();
 await expect(page.locator('[data-place-header] [data-place-social]')).toHaveCount(0);
 expect(errors()).toEqual([]);
});
