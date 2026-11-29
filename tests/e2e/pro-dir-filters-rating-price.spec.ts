import {test,expect,type Page} from 'playwright/test';
import {collectPageErrors,expectNoHorizontalOverflow,gotoOK} from './helpers';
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
/** Opens a chip menu (after hydration: retried until its options show) and picks one option by its label. */
async function pick(page:Page,menu:string,option:string){
 const link=page.getByRole('link',{name:option,exact:true}).filter({visible:true}).first();
 await expect(async()=>{if(!(await link.isVisible()))await page.locator(`[data-chip-menu="${menu}"]`).filter({visible:true}).first().click();
  await expect(link).toBeVisible({timeout:2000});}).toPass({timeout:30000});
 await link.click();
}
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

test('chips ES: rating, price level and promotions keep the state in the URL across reload; no horizontal overflow',async({page},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 const {tag,slug}=await seedSet(),errors=collectPageErrors(page);
 const item=(k:string)=>page.locator(`[data-search-item="p:${slug(k)}"]`).filter({visible:true});
 await open(page,`/restaurantes?q=${tag}`);
 await expect(item('a')).toHaveCount(1);await expect(item('d')).toHaveCount(1);
 await expect(page.locator('[data-chip="offers"]').filter({visible:true}).first()).toHaveText('Promociones');
 await expect(page.locator('[data-chip-menu="rating"]').filter({visible:true}).first()).toContainText('Calificación');
 await pick(page,'rating','4+ estrellas');
 await expect(page).toHaveURL(/[?&]ratingMin=4(&|$)/);
 await expect(item('b')).toHaveCount(1);await expect(item('c')).toHaveCount(1);
 await expect(item('a')).toHaveCount(0);await expect(item('d')).toHaveCount(0);
 await expect(page.locator('[data-chip-menu="rating"]').filter({visible:true}).first()).toContainText('4+ estrellas');
 await page.reload();
 await expect(page).toHaveURL(/ratingMin=4/);await expect(item('b')).toHaveCount(1);await expect(item('a')).toHaveCount(0);
 // Price level: the chip is offered where enough places have one (cached section stats); with a level in the URL it always shows.
 await open(page,`/restaurantes?q=${tag}&ratingMin=4&priceLevel=3`);
 const level=page.locator('[data-chip-menu="price-level"]').filter({visible:true}).first();
 await expect(level).toContainText('₡₡₡');
 await expect(item('c')).toHaveCount(1);await expect(item('b')).toHaveCount(0);
 // Adding ₡₡ from the menu keeps both levels (multiple choice).
 await pick(page,'price-level','₡₡ Moderado');
 await expect(page).toHaveURL(/priceLevel=2%2C3|priceLevel=2,3/);
 await expect(item('b')).toHaveCount(1);await expect(item('c')).toHaveCount(1);
 await page.reload();await expect(item('b')).toHaveCount(1);await expect(page).toHaveURL(/ratingMin=4/);
 await page.setViewportSize({width:390,height:844});await page.reload();
 await expectNoHorizontalOverflow(page);
 expect(errors()).toEqual([]);
});

test.describe('distance selector',()=>{
 test.use({geolocation:{latitude:9.933,longitude:-84.08},permissions:['geolocation'],locale:'es-CR'});
 test('ES without a position explains it, asks for it and sets radiusKm; EN labels',async({page},info)=>{
  test.setTimeout(240000);local(info.project.use.baseURL);
  const {tag,slug}=await seedSet(),errors=collectPageErrors(page);
  const item=(k:string)=>page.locator(`[data-search-item="p:${slug(k)}"]`).filter({visible:true});
  await open(page,`/restaurantes?q=${tag}`);
  const menu=page.locator('[data-chip-menu="distance"]').filter({visible:true}).first();
  await expect(menu).toContainText('Distancia');
  const note=page.locator('[data-chip-note="distance"]').filter({visible:true});
  await expect(async()=>{if(!(await note.count()))await menu.click();await expect(note).toBeVisible({timeout:2000});}).toPass({timeout:30000});
  await expect(note).toHaveText('Para filtrar por distancia necesitamos su ubicación; se la pediremos al elegir una opción.');
  await page.getByRole('link',{name:'Hasta 5 km',exact:true}).filter({visible:true}).first().click();
  await expect(page).toHaveURL(/radiusKm=5/);await expect(page).toHaveURL(/lat=9\.93/);
  await expect(item('a')).toHaveCount(1);await expect(item('f')).toHaveCount(0);
  await expect(page.locator('[data-chip-menu="distance"]').filter({visible:true}).first()).toContainText('Hasta 5 km');
  // With the position: no note; another distance keeps lat/lng.
  await pick(page,'distance','Hasta 25 km');
  await expect(page).toHaveURL(/radiusKm=25/);await expect(page).toHaveURL(/lng=-84\.08/);
  await expect(page.locator('[data-chip-note="distance"]').filter({visible:true})).toHaveCount(0);
  await page.reload();await expect(page).toHaveURL(/radiusKm=25/);await expect(item('f')).toHaveCount(0);

  await open(page,`/en/restaurantes?q=${tag}&lat=9.93&lng=-84.08&radiusKm=10`);
  await expect(page.locator('[data-chip-menu="distance"]').filter({visible:true}).first()).toContainText('Within 10 km');
  await expect(page.locator('[data-chip-menu="rating"]').filter({visible:true}).first()).toContainText('Rating');
  await expect(page.locator('[data-chip="offers"]').filter({visible:true}).first()).toHaveText('Promotions');
  await pick(page,'rating','4.5+ stars');
  await expect(page).toHaveURL(/ratingMin=4\.5/);await expect(page).toHaveURL(/radiusKm=10/);
  await expect(item('c')).toHaveCount(1);await expect(item('b')).toHaveCount(0);await expect(item('f')).toHaveCount(0);
  await open(page,`/en/restaurantes?q=${tag}&priceLevel=1`);
  await expect(page.locator('[data-chip-menu="price-level"]').filter({visible:true}).first()).toContainText('₡');
  await expect(item('d')).toHaveCount(1);await expect(item('a')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  expect(errors()).toEqual([]);
 });
});
