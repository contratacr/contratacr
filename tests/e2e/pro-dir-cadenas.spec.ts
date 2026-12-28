import {test,expect,type Page} from 'playwright/test';
import {expectNoHorizontalOverflow,gotoOK} from './helpers';
import {expectInstantLoad} from './instant-load';
import {local,origin} from './pro-round2-fixture';
import {dirDb,hideSeededPlaces,label,seedPlace} from './pro-dir-fixture';

// Dueño, 27-dic-2026: tres "Pizza Hut" seguidas parecían un error. Una tarjeta por cadena con "N sucursales"; las demás se
// abren ahí mismo (src/lib/directory/chains.ts). La regla y las páginas se prueban sin servidor en tests/search/cadenas.test.mjs.
test.beforeEach(({},info)=>local(info.project.use.baseURL));
test.afterEach(()=>hideSeededPlaces());
const LIST='.ccr-search-results-list';
const cards=(page:Page)=>page.locator(`${LIST} [data-search-item^="p:"]:visible`);
const line=(page:Page)=>page.locator('[data-chain-toggle]:visible');
const numbers=async(page:Page)=>(await cards(page).locator('h3').allTextContents()).map(x=>Number(/(\d+)\. /.exec(x)?.[1]));

/** `n` restaurants of the same zone; the ones in `branches` are of one chain. The last six characters of the slug set the order. */
async function seed(n:number,branches:number[]){
 const db=dirDb(),id=label(),zone=`Zona${id}`,brand='Ready Pizza';// as in production: a restaurant carries no brand, its name is the one of the list
 for(let i=1;i<=n;i++){
  const own=branches.includes(i);
  await seedPlace(db,{slug:`e2e-cad-${id}-${String(i).padStart(6,'0')}`,vertical:'restaurant',name:own?brand:`Local ${i} ${id.toUpperCase()}`,locality:zone,adminArea2:'Santa Ana',
   addressLine:`Calle ${i}, contiguo al parque`,lat:9.93+i/200,lng:-84.18,attributes:own?{cuisines:['pizza']}:{}});
 }
 return {zone,brand,slug:(i:number)=>`e2e-cad-${id}-${String(i).padStart(6,'0')}`};
}

test('una cadena ocupa una tarjeta y sus sucursales se abren ahí mismo',async({page})=>{
 test.setTimeout(180_000);
 const s=await seed(5,[2,3,5]);
 for(const [prefix,label3] of [['','3 sucursales'],['/en','3 branches']] as const){
  await gotoOK(page,`${origin}${prefix}/restaurantes?q=${s.zone}&vista=lista`);
  await expect(cards(page)).toHaveCount(3);
  expect(await numbers(page)).toEqual([1,2,3]);
  await expect(line(page)).toHaveText(label3);
  await expect(line(page)).toHaveAttribute('aria-expanded','false');
  const card=cards(page).filter({has:line(page)}),before=(await card.boundingBox())!;
  await line(page).click();
  const rows=page.locator('[data-branch-slug]:visible');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Calle 3, contiguo al parque');
  await expect(rows.nth(1)).toContainText('Calle 5, contiguo al parque');
  await expect(page.locator('[data-chain-all]:visible'),'están todas: no hay enlace a más').toHaveCount(0);
  expect(Math.abs((await card.boundingBox())!.y-before.y),'la tarjeta no se mueve al abrir').toBeLessThan(2);
  await expectNoHorizontalOverflow(page);
 }
 // Volver atrás: abierta, como se dejó.
 await page.locator('[data-branch-slug]:visible a').first().click();
 await expect(page).toHaveURL(new RegExp(`/negocios/${s.slug(3)}`));
 await page.goBack();
 await expect(page.locator('[data-branch-slug]:visible')).toHaveCount(2);
 // El mapa las tiene todas, con el número de su tarjeta.
 const html=await (await page.request.get(`${origin}/restaurantes?q=${s.zone}`)).text();
 for(const i of [1,2,3,4,5])expect(html).toContain(s.slug(i));
});

// Así están las fichas en producción: sin marca; cuenta el nombre exacto de la lista (src/lib/directory/known-chains.ts).
test('dos "Pizza Hut" sin marca en la ficha son una cadena; dos sodas del mismo nombre, no',async({page})=>{
 test.setTimeout(120_000);
 const db=dirDb(),id=label(),zone=`Zona${id}`;
 for(const [i,name] of ['Pizza Hut','Soda La Central','Pizza Hut','Soda La Central'].entries())
  await seedPlace(db,{slug:`e2e-cad-${id}-${String(i+1).padStart(6,'0')}`,vertical:'restaurant',name,locality:zone,adminArea2:'Santa Ana',addressLine:`Calle ${i+1}`,lat:9.93+i/100,lng:-84.18,attributes:{cuisines:['pizza']}});
 await gotoOK(page,`${origin}/restaurantes?q=${zone}&vista=lista`);
 await expect(cards(page)).toHaveCount(3);
 await expect(line(page)).toHaveText('2 sucursales');
});

test('al buscar la cadena por su nombre sale cada sucursal con su dirección',async({page})=>{
 test.setTimeout(120_000);
 const s=await seed(4,[1,2,4]);
 for(const path of [`/restaurantes?q=${encodeURIComponent(s.brand)}&vista=lista`,`/buscar?q=${encodeURIComponent(s.brand)}`]){
  await gotoOK(page,`${origin}${path}`);
  await expect(page.locator('[data-business-mix-streaming], [data-results-streaming]')).toHaveCount(0,{timeout:20_000});
  await expect(cards(page),path).toHaveCount(3);
  await expect(line(page)).toHaveCount(0);
  for(const i of [1,2,4])await expect(cards(page).filter({hasText:`Calle ${i}, contiguo al parque`}),path).toHaveCount(1);
 }
});

test('una sucursal que llega con otra página se junta con su tarjeta: nada se repite ni se pierde',async({page})=>{
 test.setTimeout(240_000);
 const s=await seed(26,[2,5,23]);
 await gotoOK(page,`${origin}/restaurantes?q=${s.zone}&vista=lista`);
 // Con la copia D1 se sabe el total desde el inicio; sin ella no se dice un número hasta tener la lista completa.
 await expect(line(page)).toHaveText(/^(3 sucursales|Más sucursales)$/);
 await line(page).click();
 await expect(page.locator('[data-chain-all]:visible')).toHaveText(`Buscar "${s.brand}"`);
 await expect(async()=>{await cards(page).last().scrollIntoViewIfNeeded();await expect(cards(page)).toHaveCount(24,{timeout:3000});}).toPass({timeout:60_000});
 expect(await numbers(page)).toEqual(Array.from({length:24},(_,i)=>i+1));
 await expect(line(page)).toHaveCount(1);
 await expect(line(page)).toHaveText('3 sucursales');
 await expect(page.locator(`[data-branch-slug="${s.slug(23)}"]:visible`)).toHaveCount(1);
 await expect(page.locator('[data-chain-all]:visible')).toHaveCount(0);
});

test('la lista con cadenas pinta de una vez',async({page})=>{
 test.setTimeout(120_000);
 const s=await seed(3,[1,2]);
 await expectInstantLoad(page,`${origin}/restaurantes?q=${s.zone}&vista=lista`);
});
