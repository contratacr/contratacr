import {test,expect,type Page} from 'playwright/test';
import {collectPageErrors,expectNoHorizontalOverflow,gotoOK,waitForInteractivePage} from './helpers';
import {local,origin} from './pro-round2-fixture';
import {dirDb,hideSeededPlaces,label,seedPlace,uid,type Db} from './pro-dir-fixture';

// 2026-11-29 (Yelp parity Y02, migration 602): place-section filters «minimum rating» (ratingMin 3/3.5/4/4.5, places
// with at least one review), «price level» (priceLevel 1-4, attributes.priceLevel) and the distance selector (radiusKm
// 1/3/5/10/25 around the shared position). They only narrow the results: the order stays the same. Every check runs on
// the places seeded here (unique tag, q=<tag>), so the real data of the database never matters.
test.afterEach(()=>hideSeededPlaces());
type Item={key:string;slug:string;name:string};
const api=async(page:Page,qs:string)=>{const r=await page.request.get(`${origin}/api/directorio/search?${qs}`);expect(r.status(),qs).toBe(200);return (await r.json()).items as Item[];};
const open=async(page:Page,path:string)=>expect(async()=>{await gotoOK(page,path);}).toPass({timeout:60000});
// 2026-12-11 (owner, testing-notes «Filtros … solo Filtros y ya» and 2026-12-10 «Filtros estilo Yelp»): no chip menus any
// more. Computers (≥ 1024 px) show every filter group in the always-open «Filtros» sidebar left of the results; phones have
// only the «Filtros» button, whose sheet holds the same groups. A tap applies at once (URL replaced in place). Same helper
// as pro-dir-filters.spec.ts.
const isPhone=(page:Page)=>(page.viewportSize()?.width??1366)<1024;
/** The panel that holds the filter groups: the sidebar (computers) or the «Filtros» sheet, opened after hydration (phones). */
async function filtersPanel(page:Page){
 if(!isPhone(page))return page.locator('[data-results-sidebar] [data-filters-sidebar]');
 const sheet=page.locator('[data-chip-sheet]');
 const button=page.locator('[data-chip-row="places"] [data-chip="filters"]').filter({visible:true}).first();
 await expect(async()=>{if(!(await sheet.isVisible()))await button.click();await expect(sheet).toBeVisible({timeout:2000});}).toPass({timeout:30000});
 return sheet;
}
/** One option of a group of the panel (data-chip = the option's value, e.g. rating-4, price-level-2, distance-5). */
async function option(page:Page,group:string,key:string){
 const o=(await filtersPanel(page)).locator(`[data-filter-group="${group}"] [data-chip="${key}"]`).first();
 await expect(o).toBeVisible();
 return o;
}
const group=async(page:Page,id:string)=>(await filtersPanel(page)).locator(`[data-filter-group="${id}"]`);
const review=async(db:Db,slug:string,rating:number)=>{
 const r=await db.rpc('dir_review_submit',{p_actor:uid(),p_input:{actionId:uid(),reviewId:uid(),slug,revision:0,rating,comment:'Buena atención y comida bien servida.',authorName:'Ana Mora'}});
 expect(r.error,`review ${slug}`).toBeNull();
};
/** Four restaurants: A ★3, B ★4 ₡₡, C ★4.5 ₡₡₡, D no reviews ₡; F ★4.5 far away (Liberia) for the distance check. */
async function seedSet(){
 const db=dirDb(),tag=label(),slug=(k:string)=>`e2e-yrp-${k}-${tag}`;
 const seed=async(k:string,name:string,attributes:Record<string,unknown>,rating:number|null,where:Record<string,unknown>={})=>{
  await seedPlace(db,{slug:slug(k),vertical:'restaurant',name:`${name} ${tag}`,attributes,...where});if(rating!=null)await review(db,slug(k),rating);};
 await seed('a','Restaurante Tres',{},3);
 await seed('b','Restaurante Cuatro',{priceLevel:2},4);
 await seed('c','Restaurante Cinco',{priceLevel:3},4.5);
 await seed('d','Restaurante Nuevo',{priceLevel:1},null);
 await seed('f','Restaurante Lejano',{priceLevel:3},4.5,{adminArea1:'Guanacaste',adminArea2:'Liberia',locality:'Liberia',lat:10.635,lng:-85.437});
 return {tag,slug};
}

test('API: ratingMin and priceLevel narrow the results, keep the order, and bad values answer 400',async({page},info)=>{
 test.setTimeout(180000);local(info.project.use.baseURL);
 const {tag,slug}=await seedSet();
 const got=async(qs:string)=>(await api(page,`vertical=restaurantes&q=${tag}&limit=50${qs?'&'+qs:''}`)).map(it=>it.slug);
 const same=async(qs:string,keys:string[])=>expect((await got(qs)).sort(),qs).toEqual(keys.map(slug).sort());
 await same('',['a','b','c','d','f']);
 await same('ratingMin=3',['a','b','c','f']);
 await same('ratingMin=4',['b','c','f']);
 await same('ratingMin=4.5',['c','f']);
 await same('priceLevel=2',['b']);
 await same('priceLevel=1,3',['c','d','f']);
 await same('priceLevel=3,1,3',['c','d','f']);
 await same('priceLevel=2,3&ratingMin=4',['b','c','f']);
 await same('priceLevel=4',[]);
 // Distance: 5 km around San José leaves out the place in Liberia.
 await same('lat=9.933&lng=-84.08&radiusKm=5',['a','b','c','d']);
 await same('lat=9.933&lng=-84.08&radiusKm=5&ratingMin=4.5',['c']);
 // Narrowing only: each filtered list is the unfiltered one (same sort) with the other places removed.
 for(const sort of ['best_rated','relevance']){
  const all=await got(`sort=${sort}`);
  for(const qs of ['ratingMin=4','priceLevel=1,3','ratingMin=3&priceLevel=2,3']){
   const part=await got(`sort=${sort}&${qs}`);expect(part,`${sort} ${qs}`).toEqual(all.filter(s=>part.includes(s)));
  }
 }
 for(const bad of ['ratingMin=5','ratingMin=2','ratingMin=4.2','ratingMin=abc','priceLevel=5','priceLevel=0','priceLevel=two','priceLevel=','offers=2','radiusKm=5'])
  expect((await page.request.get(`${origin}/api/directorio/search?vertical=restaurantes&${bad}`)).status(),bad).toBe(400);
 expect((await page.request.get(`${origin}/api/directorio/facets?vertical=restaurantes&ratingMin=9`)).status()).toBe(400);
 const facets=await page.request.get(`${origin}/api/directorio/facets?vertical=restaurantes&q=${tag}&ratingMin=4`);
 expect(facets.status()).toBe(200);expect((await facets.json()).total).toBe(3);
});

// 2026-12-11: «Calificación» and «Promociones» are offered only while they are on (owner 2026-12-09: «Ordenar → Mejor
// calificados» covers the rating, and almost no business publishes promotions), so they come from the URL here and then
// change from the panel; «Nivel de precio» is the row of ₡ cells (several at once).
test('filters ES: rating, price level and promotions keep the state in the URL across reload; no horizontal overflow',async({page},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 const {tag,slug}=await seedSet(),errors=collectPageErrors(page);
 const item=(k:string)=>page.locator(`[data-search-item="p:${slug(k)}"]`).filter({visible:true});
 await open(page,`/restaurantes?q=${tag}`);
 await expect(item('a')).toHaveCount(1);await expect(item('d')).toHaveCount(1);
 await expect(await group(page,'sort')).toBeVisible();
 await expect(await group(page,'rating')).toHaveCount(0);
 await expect((await filtersPanel(page)).locator('[data-chip="offers"]')).toHaveCount(0);
 // Promociones on (from a link): shown as a chosen option of «Servicios y facilidades», to remove it.
 await open(page,`/restaurantes?q=${tag}&offers=1`);
 const offers=await option(page,'options','offers');
 await expect(offers).toHaveText('Promociones');await expect(offers).toHaveAttribute('aria-pressed','true');
 // Calificación on: the group shows with every minimum; tapping another one replaces it.
 await open(page,`/restaurantes?q=${tag}&ratingMin=4`);
 await expect((await group(page,'rating')).locator('h3')).toHaveText('Calificación');
 await expect(await option(page,'rating','rating-4')).toHaveAttribute('aria-current','true');
 await expect(await option(page,'rating','rating-4')).toHaveText('4+ estrellas');
 await expect(item('b')).toHaveCount(1);await expect(item('c')).toHaveCount(1);
 await expect(item('a')).toHaveCount(0);await expect(item('d')).toHaveCount(0);
 await waitForInteractivePage(page);
 await (await option(page,'rating','rating-4.5')).click();
 await expect(page).toHaveURL(/[?&]ratingMin=4\.5(&|$)/);
 await expect(item('c')).toHaveCount(1);await expect(item('b')).toHaveCount(0);
 await page.reload();
 await expect(page).toHaveURL(/ratingMin=4\.5/);await expect(item('c')).toHaveCount(1);await expect(item('b')).toHaveCount(0);
 await expect(await option(page,'rating','rating-4.5')).toHaveAttribute('aria-current','true');
 // Price level: offered where enough places have one (cached section stats); with a level in the URL it always shows.
 await open(page,`/restaurantes?q=${tag}&ratingMin=4&priceLevel=3`);
 await expect(await option(page,'price-level','price-level-3')).toHaveAttribute('aria-current','true');
 await expect(item('c')).toHaveCount(1);await expect(item('b')).toHaveCount(0);
 // Adding ₡₡ keeps both levels (multiple choice).
 await waitForInteractivePage(page);
 const two=await option(page,'price-level','price-level-2');
 await expect(two).toHaveAttribute('aria-label',/^₡₡ Moderado/);
 await two.click();
 await expect(page).toHaveURL(/priceLevel=2%2C3|priceLevel=2,3/);
 await expect(item('b')).toHaveCount(1);await expect(item('c')).toHaveCount(1);
 await page.reload();await expect(item('b')).toHaveCount(1);await expect(page).toHaveURL(/ratingMin=4/);
 await page.setViewportSize({width:390,height:844});await page.reload();
 await expectNoHorizontalOverflow(page);
 expect(errors()).toEqual([]);
});

test.describe('distance selector',()=>{
 test.use({geolocation:{latitude:9.933,longitude:-84.08},permissions:['geolocation'],locale:'es-CR'});
 // 2026-12-11: «Distancia» is a group of the «Filtros» panel. The note «Para filtrar por distancia necesitamos su
 // ubicación…» was removed on purpose (testing-notes, copy commit edfaa4c36): the position is still asked on choosing one.
 test('ES without a position asks for it and sets radiusKm; EN labels',async({page},info)=>{
  test.setTimeout(240000);local(info.project.use.baseURL);
  const {tag,slug}=await seedSet(),errors=collectPageErrors(page);
  const item=(k:string)=>page.locator(`[data-search-item="p:${slug(k)}"]`).filter({visible:true});
  await open(page,`/restaurantes?q=${tag}`);
  await expect((await group(page,'distance')).locator('h3')).toHaveText('Distancia');
  await expect(await option(page,'distance','distance-all')).toHaveAttribute('aria-current','true');
  await expect(page.locator('[data-chip-note="distance"]')).toHaveCount(0);
  await waitForInteractivePage(page);
  const five=await option(page,'distance','distance-5');
  await expect(five).toHaveText('Hasta 5 km');
  await five.click();
  await expect(page).toHaveURL(/radiusKm=5/);await expect(page).toHaveURL(/lat=9\.93/);
  await expect(item('a')).toHaveCount(1);await expect(item('f')).toHaveCount(0);
  await expect(await option(page,'distance','distance-5')).toHaveAttribute('aria-current','true');
  // With the position: another distance keeps lat/lng.
  await (await option(page,'distance','distance-25')).click();
  await expect(page).toHaveURL(/radiusKm=25/);await expect(page).toHaveURL(/lng=-84\.08/);
  await page.reload();await expect(page).toHaveURL(/radiusKm=25/);await expect(item('f')).toHaveCount(0);

  await open(page,`/en/restaurantes?q=${tag}&lat=9.93&lng=-84.08&radiusKm=10`);
  await expect(await option(page,'distance','distance-10')).toHaveText('Within 10 km');
  await expect(await option(page,'distance','distance-10')).toHaveAttribute('aria-current','true');
  await open(page,`/en/restaurantes?q=${tag}&lat=9.93&lng=-84.08&radiusKm=10&ratingMin=4.5&offers=1`);
  await expect((await group(page,'rating')).locator('h3')).toHaveText('Rating');
  await expect(await option(page,'rating','rating-4.5')).toHaveText('4.5+ stars');
  await expect(await option(page,'options','offers')).toHaveText('Promotions');
  await open(page,`/en/restaurantes?q=${tag}&lat=9.93&lng=-84.08&radiusKm=10&ratingMin=4.5`);
  await expect(page).toHaveURL(/ratingMin=4\.5/);await expect(page).toHaveURL(/radiusKm=10/);
  await expect(item('c')).toHaveCount(1);await expect(item('b')).toHaveCount(0);await expect(item('f')).toHaveCount(0);
  await open(page,`/en/restaurantes?q=${tag}&priceLevel=1`);
  await expect(await option(page,'price-level','price-level-1')).toHaveAttribute('aria-label',/^₡ Inexpensive/);
  await expect(await option(page,'price-level','price-level-1')).toHaveAttribute('aria-current','true');
  await expect(item('d')).toHaveCount(1);await expect(item('a')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  expect(errors()).toEqual([]);
 });
});
