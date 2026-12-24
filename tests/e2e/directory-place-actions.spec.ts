import {test,expect} from 'playwright/test';
import {gotoOK,isMobileProject} from './helpers';
import {PLACE_ACTIONS,resolvePlaceActions,placeActionSpec,placeBarActions,placeCardActions,type PlaceActionInput} from '../../src/lib/directory/place-actions';
import {PLACE_SECTIONS,reviewsOn,sectionRatingSort} from '../../src/lib/directory/place-verticals';
import {placeSocialLinks,placeSocialUrl} from '../../src/lib/directory/place-social';
import {verticalAttributeSchemas} from '../../src/lib/directory/schemas';

// Botones principales por categoría (estilo app móvil de Yelp): el mapa vive en src/lib/directory/place-actions.ts.
// Regla: un botón existe solo si el lugar tiene el dato (nunca un botón muerto). Parte 1: el mapa puro. Parte 2: páginas
// reales (la primera ficha de cada categoría que tenga lugares) en móvil y escritorio, ES y EN.

const FULL:PlaceActionInput={slug:'x',name:'Lugar',verticalId:'restaurant',locale:'es',phone:'+506 2222-3333',website:'https://example.com',location:{lat:9.93,lng:-84.08},hasHours:true,hasMenu:true,hasPrices:true,reservation:true,order:{channel:'whatsapp',value:'+506 8888-7777'},reviewable:true};
const EMPTY:PlaceActionInput={slug:'x',name:'Lugar',verticalId:'restaurant',locale:'es'};

test('mapa de botones: cada sección tiene su juego y nunca hay botones muertos',()=>{
 for(const s of PLACE_SECTIONS){
  expect(PLACE_ACTIONS[s.id],`sección ${s.id} sin mapa`).toBeTruthy();
  for(const locale of ['es','en']){
   const full=resolvePlaceActions(placeActionSpec(s.id).side,{...FULL,verticalId:s.id,locale});
   expect(full.length).toBeGreaterThan(0);
   for(const a of full){expect(a.href.length,`${s.id}/${a.id}`).toBeGreaterThan(1);expect(a.label).toBeTruthy();}
   expect(placeBarActions({...FULL,verticalId:s.id,locale}).length).toBeLessThanOrEqual(4);
   expect(placeCardActions({...FULL,verticalId:s.id,locale}).length).toBeLessThanOrEqual(2);
   // Sin datos: solo puede quedar la reseña (y nada con enlace vacío).
   const none=resolvePlaceActions([...placeActionSpec(s.id).side,...placeActionSpec(s.id).bar],{...EMPTY,verticalId:s.id,locale});
   expect(none.every(a=>a.id==='review')).toBe(true);
  }
 }
});

// Redes sociales (dueño 2026-11-27): solo enlaces https del propio sitio de la red; un usuario («@soda») se vuelve enlace;
// nada de otros dominios, javascript: ni páginas de búsqueda. La «web» que en realidad es Facebook se muestra como su icono.
test('redes sociales del lugar: solo enlaces válidos de la propia red',()=>{
 expect(placeSocialUrl('instagram','@soda_tica')).toBe('https://www.instagram.com/soda_tica');
 expect(placeSocialUrl('facebook','http://m.facebook.com/sodatica/?ref=x')).toBe('https://www.facebook.com/sodatica');
 expect(placeSocialUrl('x','https://twitter.com/sodatica')).toBe('https://x.com/sodatica');
 for(const [n,v] of [['facebook','https://evil.example/facebook.com/a'],['facebook','javascript:alert(1)'],['facebook','https://www.facebook.com/search/top?q=a'],['instagram','https://www.facebook.com/a'],['youtube','https://www.youtube.com/']] as const)
  expect(placeSocialUrl(n,v),`${n} ${v}`).toBeNull();
 expect(placeSocialLinks({social:{instagram:'@a',x:'https://bad.example/a'}},'https://www.facebook.com/a').map(l=>l.network)).toEqual(['facebook','instagram']);
 expect(placeSocialLinks({},'https://example.com')).toEqual([]);
 expect(verticalAttributeSchemas.restaurant.safeParse({social:{facebook:'https://www.facebook.com/a'}}).success).toBe(true);
 expect(verticalAttributeSchemas.restaurant.safeParse({social:{facebook:'https://evil.example/a'}}).success).toBe(false);
 expect(verticalAttributeSchemas.restaurant.safeParse({social:{myspace:'a'}}).success).toBe(false);
});

test('sin reseñas (dueño 2026-11-26): trámites y centros comerciales nunca; educación y transporte solo en algunos tipos',()=>{
 expect(reviewsOn('government','municipality')).toBe(false);expect(reviewsOn('mall')).toBe(false);
 expect(reviewsOn('education','school')).toBe(false);expect(reviewsOn('education','college')).toBe(false);expect(reviewsOn('education','university')).toBe(true);
 expect(reviewsOn('transport','bus_station')).toBe(false);expect(reviewsOn('transport','car_rental')).toBe(true);
 expect(reviewsOn('attraction','waterfall')).toBe(true);expect(reviewsOn('restaurant')).toBe(true);
 for(const s of ['tramites','centros-comerciales','educacion','transporte'])expect(sectionRatingSort(s),s).toBe(false);
 for(const s of ['restaurantes','atracciones','tiendas','mercados-y-carnicerias'])expect(sectionRatingSort(s),s).toBe(true);
});

test('restaurantes: Reservar usa la herramienta de reservas o "Llamar para reservar", sin duplicar el teléfono',()=>{
 const withTool=resolvePlaceActions(['reserve','call'],{...FULL,order:null});
 expect(withTool.map(a=>a.id)).toEqual(['reserve','call']);expect(withTool[0]!.href).toBe('#place-reservations');
 const phoneOnly=resolvePlaceActions(['reserve','call'],{...FULL,reservation:false,order:null});
 expect(phoneOnly).toHaveLength(1);expect(phoneOnly[0]).toMatchObject({id:'reserve',label:'Llamar para reservar'});
 expect(resolvePlaceActions(['reserve'],{...FULL,reservation:false,phone:null})).toHaveLength(0);
 expect(resolvePlaceActions(['reserve'],{...FULL,reservation:false,phone:null,locale:'en'})).toHaveLength(0);
 expect(resolvePlaceActions(['reserve'],{...FULL,reservation:false,locale:'en'})[0]!.label).toBe('Call to reserve');
});

test('Cómo llegar ofrece Waze y Google Maps; WhatsApp y Cotizar salen del enlace del dueño',()=>{
 const [d]=resolvePlaceActions(['directions'],FULL);
 expect(d!.type).toBe('directions');expect(d!.maps!.waze).toContain('waze.com');expect(d!.maps!.google).toContain('google.com/maps');
 expect(resolvePlaceActions(['whatsapp'],{...FULL,order:null})).toHaveLength(0);
 const q=resolvePlaceActions(['quote','whatsapp'],{...FULL,verticalId:'hardware'});
 expect(q.map(a=>a.id)).toEqual(['quote']);expect(q[0]!.href).toMatch(/^https:\/\/wa\.me\/50688887777\?text=/);
 expect(resolvePlaceActions(['website'],{...FULL,website:'javascript:alert(1)'})).toHaveLength(0);
});

const SECTIONS=['restaurantes','farmacias','gasolineras','supermercados','talleres','salud','belleza'];
for(const locale of ['es','en'] as const)for(const section of SECTIONS)test(`ficha de ${section}: botones por categoría sin botones muertos [${locale}]`,async({page},info)=>{
 const prefix=locale==='en'?'/en':'';
 const res=await page.goto(`${prefix}/${section}`,{waitUntil:'domcontentloaded'});
 if(!res||res.status()>=400){test.skip(true,`${section} no está activa en este entorno`);return;}
 await gotoOK(page,`${prefix}/${section}`);
 const link=page.locator('a[href*="/negocios/"]').first();
 if(!(await link.count())){test.skip(true,`sin lugares en ${section}`);return;}
 const href=(await link.getAttribute('href'))!;
 await gotoOK(page,href);
 const mobile=isMobileProject(info);
 const chips=page.locator('[data-place-actions-bar]');
 await expect(page.locator('[data-place-page]')).toBeVisible();
 // 2026-11-27 (owner, «cuando hay foto la foto, si no el ícono mejorado»): exactly one round avatar — the first real photo,
 // else the section's improved icon; no placeholder.
 await expect(page.locator('[data-place-header] [data-place-avatar]')).toHaveCount(1);
 await expect(page.locator('[data-place-photo-placeholder]')).toHaveCount(0);
 // The card keeps its actions; «Reseñar» lives only inside Reseñas (owner 2026-11-26), not in the card; no fixed bottom bar.
 await expect(chips.locator('[data-place-write-review]')).toHaveCount(0);
 // Phones (owner 2026-12-10): the contact actions are a bar at the foot, all of them with somewhere to go.
 if(mobile){
  const foot=page.locator('.ccr-barra-accion').filter({visible:true});
  await expect(foot).toHaveCount(1);
  expect(await foot.locator('a,button').count()).toBeGreaterThan(0);
  for(const a of await foot.locator('a').all()){const h=await a.getAttribute('href');expect(h,'botón sin enlace').toBeTruthy();expect(h).not.toBe('#');}
 }else await expect(chips).toBeVisible();
 // 2026-12-14 (Yelp, two stacked cards): «Planifique su visita» holds only the place's ONE primary action (Reservar,
 // Pedir…) when it has one; call, WhatsApp, directions and website are rows of the second card.
 if(!mobile){
  await expect(page.locator('[data-place-side-card]')).toBeVisible();
  await expect(page.locator('[data-place-side-card] [data-place-side-actions], [data-place-side-card] [data-place-side-info]').first()).toBeVisible();
 }
 // Ningún botón de acción sin destino.
 for(const a of await page.locator('[data-place-side-card] a, [data-place-actions-bar] a').all()){
  const h=await a.getAttribute('href');expect(h,'botón sin enlace').toBeTruthy();expect(h).not.toBe('#');
 }
 // La ficha no se desborda (el encabezado global se mide aparte en navbar-brand-consistency).
 expect(await page.locator('[data-place-page]').evaluate(m=>m.scrollWidth<=m.clientWidth+1),'la ficha desborda').toBe(true);
 // Cómo llegar: elección de aplicación.
 // Waze and Google Maps icons in the card's icon row (2026-11-27); from lg «Cómo llegar» in the side card opens the app chooser.
 {const maps=chips.locator('[data-place-action="maps"]');if(await maps.count())await expect(maps).toHaveAttribute('href',/^https:/);}
 const cta=page.locator('[data-place-side-card]').locator('[data-place-directions-cta]').first();
 if(!mobile&&await cta.count()){
  // Clic real en el centro del botón (la barra es fija: sin el desplazamiento automático de Playwright).
  const opts=page.locator('[data-place-directions-options]');
  // Antes de hidratar el toque se pierde: se repite hasta que el menú abre (nunca se alterna dos veces).
  await expect(async()=>{
   if(!(await opts.count())){await cta.scrollIntoViewIfNeeded();const box=(await cta.boundingBox())!;await page.mouse.click(box.x+box.width/2,box.y+box.height/2);}
   await expect(opts).toBeVisible({timeout:1500});
  }).toPass({timeout:15000});
  // Apple Maps removed (owner 2026-11-27): Waze and Google Maps only.
  await expect(opts.locator('[data-directions-app]')).toHaveCount(2);
  await expect(opts.locator('[data-directions-app="apple"]')).toHaveCount(0);
  for(const app of ['waze','google'])await expect(opts.locator(`[data-directions-app="${app}"]`)).toHaveAttribute('href',/^https:/);
  await page.keyboard.press('Escape');await expect(opts).toHaveCount(0);
 }
});

// Ficha tipo app móvil: pestañas, «¿Ya visitó este lugar?» y hoja de compartir (ES y EN).
for(const locale of ['es','en'] as const)test(`ficha: estrellas de reseña, pestañas y hoja de compartir [${locale}]`,async({page},info)=>{
 const prefix=locale==='en'?'/en':'';
 const res=await page.goto(`${prefix}/restaurantes`,{waitUntil:'domcontentloaded'});
 if(!res||res.status()>=400){test.skip(true,'restaurantes no está activa en este entorno');return;}
 const link=page.locator('a[href*="/negocios/"]').first();
 if(!(await link.count())){test.skip(true,'sin lugares');return;}
 await gotoOK(page,(await link.getAttribute('href'))!);
 const en=locale==='en';
 // Pestañas: Reseñas, Información y Ubicación siempre; sin desbordar.
 // 2026-12-10: one page with its sections; the tabs take you to each one. Información first, with the location inside it.
 const tabs=page.locator('[data-spy-tab]');
 for(const id of ['informacion','seccion-resenas'])await expect(page.locator(`[data-spy-tab="${id}"]`)).toBeVisible();
 await expect(tabs.first()).toHaveAttribute('data-spy-tab','informacion');
 await expect(tabs.first()).toHaveAttribute('aria-current','true');
 await expect(page.locator('#informacion').getByRole('heading',{name:en?'Location':'Ubicación'}).first()).toBeAttached();
 // «¿Ya visitó este lugar?» (2026-11-27: the professional profile's own write card): a tap on the third star rates 3.0 and
 // opens the comment.
 const reviewsTab=page.locator('[data-spy-tab="seccion-resenas"]');
 await expect(async()=>{await reviewsTab.click({timeout:2000});await expect(reviewsTab).toHaveAttribute('aria-current','true',{timeout:1000});}).toPass({timeout:30000});
 const prompt=page.locator('[data-place-review-form][data-ready]');
 await expect(prompt).toContainText(en?/^Review /:/^Deje su reseña de /);
 await expect(prompt.getByRole('button',{name:en?/^[1-5] stars$/:/^[1-5] estrellas$/})).toHaveCount(5);
 await expect(async()=>{
  await prompt.getByRole('button',{name:en?'3 stars':'3 estrellas',exact:true}).click({timeout:1500});
  await expect(prompt.locator('textarea')).toBeVisible({timeout:1500});
  await expect(prompt).toContainText('3.0',{timeout:1500});
 }).toPass({timeout:15000});
 // Phones (owner 2026-11-27, «las opciones dentro de … deberían ser iguales al perfil profesional»): the bar's «…» opens the
 // shared MenuFicha sheet with Guardar · Compartir · Agregar fotos · Sugerir un cambio · Reportar (red).
 const phone=isMobileProject(info);
 if(phone){
  const sheet=page.locator('[data-menu-ficha]').filter({visible:true});
  await expect(async()=>{await page.locator('[data-ccr-section-menu]').filter({visible:true}).first().click();await expect(sheet).toBeVisible({timeout:1500});}).toPass({timeout:15000});
  expect((await sheet.getByRole('menuitem').allInnerTexts()).map(x=>x.trim())).toEqual(en?['Save','Share','Add photos','Suggest an edit','Report']:['Guardar','Compartir','Agregar fotos','Sugerir un cambio','Reportar']);
  await page.keyboard.press('Escape');await expect(sheet).toHaveCount(0);
  return;
 }
 // Computers: Hoja de compartir del chip row: Copiar enlace, Enviar a amigos, Sugerir un cambio.
 const btn=page.locator('[data-place-actions-bar] [data-share-button]');
 await expect(async()=>{await btn.click();await expect(page.locator('[data-share-sheet]')).toBeVisible({timeout:1500});}).toPass({timeout:15000});
 await expect(page.locator('[data-share-copy]')).toHaveText(en?'Copy link':'Copiar enlace');
 await expect(page.locator('[data-share-send]')).toHaveText(en?'Send to friends':'Enviar a amigos');
 await expect(page.locator('[data-share-suggest]')).toHaveText(en?'Suggest an edit':'Sugerir un cambio');
 await page.keyboard.press('Escape');await expect(page.locator('[data-share-sheet]')).toHaveCount(0);
 expect(await page.locator('[data-place-page]').evaluate(m=>m.scrollWidth<=m.clientWidth+1),'la ficha desborda').toBe(true);
});
