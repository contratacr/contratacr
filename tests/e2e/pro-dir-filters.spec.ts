import {test,expect,type Page} from 'playwright/test';
import {mkdirSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {collectPageErrors,expectNoHorizontalOverflow,gotoOK,waitForInteractivePage} from './helpers';
import {local,origin} from './pro-round2-fixture';
import {dirDb,hideSeededPlaces,label,seedPlace} from './pro-dir-fixture';

// 2026-11-27 (owner «aplica tus recomendaciones», migration 546, src/lib/directory/section-filters.ts): section filter
// chips with data. Every filter returns only matching places (API over the real imported data + synthetic places),
// friendly empty state, combinations with «Abierto ahora» and «Más cercanos», state in the URL across reload and Back,
// whole chip labels at 390/360 px, and «Abierto ahora» only where the hours coverage reaches the threshold.
test.afterEach(()=>hideSeededPlaces());
const shots=process.env.FILTER_SHOTS_DIR??join(homedir(),'dl/out-filters');
const ALL_DAY=[0,1,2,3,4,5,6].map(weekday=>({weekday,opens:'00:00',closes:'24:00'}));
type Item={key:string;slug:string;name:string;attributes?:Record<string,unknown>};
const api=async(page:Page,qs:string)=>{const r=await page.request.get(`${origin}/api/directorio/search?${qs}`);expect(r.status(),qs).toBe(200);return (await r.json()).items as Item[];};
const attr=(it:Item,k:string)=>it.attributes?.[k];
// «Salud» exists only with DIR_HEALTH_ENABLED (off by default in a production build such as the Pro Local CI server): read
// the server's own flag from /salud (200 on, 404 off; same probe as pro-dir-verticals) and skip the health checks when off.
async function healthEnabled(page:Page){const status=(await page.request.get(`${origin}/salud`,{maxRedirects:0})).status();
 expect([200,404],'/salud status').toContain(status);return status===200;}
const sectionsOn=async(page:Page,sections:string[])=>(await healthEnabled(page))?sections:sections.filter(s=>s!=='salud');
// Section pages are heavy on the dev server: a navigation can be aborted while the previous page still hydrates.
const open=async(page:Page,path:string)=>expect(async()=>{await gotoOK(page,path);}).toPass({timeout:60000});
// 2026-12-11 (owner, testing-notes «Pantallas públicas en computadora iguales al teléfono» › «Filtros … solo Filtros y ya»
// and 2026-12-10 «Filtros estilo Yelp»): no chips next to the title or over the map any more. Computers (≥ 1024 px) show
// every filter group in an always-open «Filtros» sidebar left of the results; phones have only the «Filtros» button, whose
// sheet holds the same groups, names and order. Each tap applies at once by replacing the URL (no extra «Atrás» step).
const isPhone=(page:Page)=>(page.viewportSize()?.width??1366)<1024;
/** The panel that holds the filter groups: the sidebar (computers) or the «Filtros» sheet, opened after hydration (phones). */
async function filtersPanel(page:Page){
 if(!isPhone(page))return page.locator('[data-results-sidebar] [data-filters-sidebar]');
 const sheet=page.locator('[data-chip-sheet]');
 const button=page.locator('[data-chip-row="places"] [data-chip="filters"]').filter({visible:true}).first();
 await expect(async()=>{if(!(await sheet.isVisible()))await button.click();await expect(sheet).toBeVisible({timeout:2000});}).toPass({timeout:30000});
 return sheet;
}
/** One option of the panel; a long group shows five options until «Ver todas», so it is expanded when needed. */
async function option(page:Page,group:string,key:string){
 const panel=await filtersPanel(page),o=panel.locator(`[data-filter-group="${group}"] [data-chip="${key}"]`).first();
 if(!(await o.isVisible())){const more=panel.locator(`[data-filter-more="${group}"]`);if(await more.count()&&(await more.getAttribute('aria-expanded'))!=='true')await more.click();}
 await expect(o).toBeVisible();
 return o;
}

type Stats={total:number;withHours:number;cuisines:{value:string;count:number}[];brands:{value:string;label:string;count:number}[];soda:number;atm:number;public:number;reservations:number};
/** The same numbers the chips are built from (dir_section_filter_stats). A seeded CI database has no imported OSM data:
 *  the data-dependent checks follow these numbers instead of assuming the local import. */
async function stats(section:string):Promise<Stats>{const {data,error}=await dirDb().rpc('dir_section_filter_stats',{p_vertical:section});expect(error).toBeNull();return data as Stats;}
const brandCount=(s:Stats,v:string)=>s.brands.find(b=>b.value===v)?.count??0;
const cuisineCount=(s:Stats,v:string)=>s.cuisines.find(b=>b.value===v)?.count??0;

// Real-data checks (local imported OSM data): every result of the first page matches the filter.
// The 4th value: how many places the stats say match (the first page must then not be empty); null = not counted there.
const REAL:[string,string,(it:Item)=>boolean,((s:Stats)=>number)|null][]=[
 ['restaurantes','cuisine=pizza',it=>Array.isArray(attr(it,'cuisines'))&&(attr(it,'cuisines') as string[]).includes('pizza'),s=>cuisineCount(s,'pizza')],
 ['restaurantes','soda=1',it=>attr(it,'soda')===true,s=>s.soda],
 ['bancos','brand=bcr',it=>attr(it,'brand')==='BCR',s=>brandCount(s,'bcr')],
 ['bancos','atm=1',it=>attr(it,'atm')===true||attr(it,'kind')==='atm',s=>s.atm],
 ['gasolineras','brand=delta',it=>attr(it,'brand')==='Delta',s=>brandCount(s,'delta')],
 ['supermercados','brand=auto-mercado',it=>attr(it,'chain')==='Auto Mercado',s=>brandCount(s,'auto-mercado')],
 ['salud','public=1',it=>attr(it,'publicService')===true,s=>s.public],
 ['educacion','public=1',it=>attr(it,'publicService')===true,s=>s.public],
 ['hospedaje','kind=cabins',it=>attr(it,'kind')==='cabins',null],
];

test('every section filter returns only matching places (API, real data and synthetic places)',async({page},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 const healthOn=await healthEnabled(page);
 if(!healthOn)expect((await page.request.get(`${origin}/api/directorio/search?vertical=salud&public=1`)).status(),'health search while DIR_HEALTH_ENABLED is off').toBe(404);
 for(const [section,qs,ok,expected] of REAL.filter(([section])=>healthOn||section!=='salud')){
  const items=await api(page,`vertical=${section}&${qs}&limit=50`);
  if(expected&&expected(await stats(section))>0)expect(items.length,`${section}?${qs} has data`).toBeGreaterThan(0);
  const bad=items.filter(it=>!ok(it)).map(it=>it.name);
  expect(bad,`${section}?${qs}`).toEqual([]);
 }
 // A filter of another section is refused, not ignored.
 expect((await page.request.get(`${origin}/api/directorio/search?vertical=bancos&cuisine=pizza`)).status()).toBe(400);
 expect((await page.request.get(`${origin}/api/directorio/search?vertical=restaurantes&cuisine=Pizza!`)).status()).toBe(400);

 const db=dirDb(),tag=label();
 const seed=(slug:string,vertical:Parameters<typeof seedPlace>[1]['vertical'],name:string,attributes:Record<string,unknown>)=>
  seedPlace(db,{slug:`e2e-flt-${slug}-${tag}`,vertical,name:`${name} ${tag}`,attributes});
 await seed('pizza','restaurant','Soda Filtro Pizza',{cuisines:['pizza'],soda:true});
 await seed('china','restaurant','Restaurante Filtro China',{cuisines:['china']});
 await seed('bcr','banking','Banco Filtro Uno',{kind:'bank',brand:'BCR',atm:true});
 await seed('bac','banking','Banco Filtro Dos',{kind:'bank',brand:'BAC'});
 await seed('ccss','health','EBAIS Filtro',{kind:'clinic',publicService:true});
 await seed('privada','health','Clinica Filtro',{kind:'clinic'});
 await seed('delta','fuel','Estacion Filtro Uno',{brand:'Delta'});
 await seed('sinmarca','fuel','Estacion Filtro Dos',{});
 await seed('am','grocery','Super Filtro Uno',{chain:'Auto Mercado'});
 await seed('mxm','grocery','Super Filtro Dos',{chain:'Más x Menos'});
 await seed('mep','education','Escuela Filtro Uno',{kind:'school',publicService:true});
 await seed('priv','education','Escuela Filtro Dos',{kind:'school'});
 await seed('cab','lodging','Cabinas Filtro',{kind:'cabins'});
 await seed('hot','lodging','Hotel Filtro',{kind:'hotel'});
 const only=async(section:string,qs:string,expected:string[])=>{
  const got=(await api(page,`vertical=${section}&q=${tag}&${qs}`)).map(it=>it.slug).sort();
  expect(got,`${section}?${qs}`).toEqual(expected.map(s=>`e2e-flt-${s}-${tag}`).sort());
 };
 await only('restaurantes','cuisine=pizza',['pizza']);
 await only('restaurantes','cuisine=china',['china']);
 await only('restaurantes','soda=1',['pizza']);
 await only('restaurantes','reservations=1',[]);
 await only('bancos','brand=bcr',['bcr']);
 await only('bancos','atm=1',['bcr']);
 if(healthOn)await only('salud','public=1',['ccss']);
 await only('gasolineras','brand=delta',['delta']);
 await only('supermercados','brand=mas-x-menos',['mxm']);
 await only('educacion','public=1',['mep']);
 await only('hospedaje','kind=cabins',['cab']);
});

test('chips filter the list, keep the state in the URL across reload and Back, and the empty state is friendly',async({page},info)=>{
 test.setTimeout(300000);local(info.project.use.baseURL);
 const db=dirDb(),tag=label(),errors=collectPageErrors(page);
 await seedPlace(db,{slug:`e2e-flt-open-${tag}`,vertical:'restaurant',name:`Soda Chip Abierta ${tag}`,attributes:{cuisines:['pizza'],soda:true}},{hours:ALL_DAY});
 await seedPlace(db,{slug:`e2e-flt-other-${tag}`,vertical:'restaurant',name:`Restaurante Chip Otro ${tag}`,attributes:{cuisines:['china']}});
 const item=(s:string)=>page.locator(`[data-search-item="p:e2e-flt-${s}-${tag}"]`).filter({visible:true});
 // 2026-12-11: a chosen option of a one-choice group (Ordenar, Tipo de comida…) carries aria-current="true"; an on/off
 // option (Horario, Servicios y facilidades) too: they are links, where aria-pressed is not valid (2026-12-22). «Sodas y comida típica» is the first «Tipo de comida» (2026-12-10).
 const chosen=async(group:string,key:string)=>expect(await option(page,group,key)).toHaveAttribute('aria-current','true');

 await open(page,`/restaurantes?q=${tag}`);
 await expect(item('open')).toHaveCount(1);await expect(item('other')).toHaveCount(1);
 const st=await stats('restaurantes');
 // Tap «Sodas y comida típica» (offered with ≥ 5 sodas; a seeded CI database has none: then through the URL, where it shows
 // chosen). A tap replaces the URL in place: no new history entry (testing-notes 2026-12-11 «Botón atrás en los resultados»).
 if(st.soda>=5){await waitForInteractivePage(page);const before=await page.evaluate(()=>history.length);await (await option(page,'cuisine','soda')).click();
  await expect(page).toHaveURL(/[?&]soda=1/);expect(await page.evaluate(()=>history.length),'a filter tap adds no Back step').toBe(before);}
 else await open(page,`/restaurantes?q=${tag}&soda=1`);
 await expect(page).toHaveURL(/[?&]soda=1/);
 await expect(item('open')).toHaveCount(1);await expect(item('other')).toHaveCount(0);
 await chosen('cuisine','soda');
 // One type of food at a time (2026-12-10, places-section-home.tsx): picking «China» in the panel replaces «Sodas».
 if(cuisineCount(st,'china')>=5){await (await option(page,'cuisine','cuisine-china')).click();
  await expect(page).toHaveURL(/cuisine=china/);await expect(page).not.toHaveURL(/soda=1/);
  await expect(item('other')).toHaveCount(1);await expect(item('open')).toHaveCount(0);}
 // Both filters in the URL (a shared link): no soda serves Chinese food here → friendly empty state.
 await open(page,`/restaurantes?q=${tag}&soda=1`);
 await open(page,`/restaurantes?q=${tag}&soda=1&cuisine=china`);
 const empty=page.getByRole('status').filter({hasText:'No encontramos resultados con estos filtros.'});
 await expect(empty).toBeVisible();
 await expect(empty).toContainText('Pruebe con menos filtros u otra zona.');
 await expect(empty.getByRole('link',{name:'Limpiar filtros'})).toBeVisible();
 // Reload keeps it; Back (to the previous address opened) returns to the soda-only list with «Sodas» still chosen.
 await page.reload();await expect(page).toHaveURL(/cuisine=china/);await expect(empty).toBeVisible();
 await page.goBack();
 await expect(page).toHaveURL(/soda=1/);await expect(page).not.toHaveURL(/cuisine=/);
 await expect(item('open')).toHaveCount(1);await chosen('cuisine','soda');

 // «Abierto ahora» from the URL (combination): the 24 h soda stays; the option shows on (Horario) to remove it.
 await open(page,`/restaurantes?q=${tag}&cuisine=pizza&openNow=1`);
 await expect(item('open')).toHaveCount(1);await expect(item('other')).toHaveCount(0);
 await chosen('hours','open-now');
 // Empty with «Abierto ahora» + another filter: a button removes only «Abierto ahora».
 // 2026-12-11: label restored to the app's text (places-section-home.tsx); an earlier bulk edit had turned it into «Limpiar».
 await open(page,`/restaurantes?q=${tag}&cuisine=china&soda=1&openNow=1`);
 await expect(page.locator('[data-empty-remove="open-now"]')).toHaveText('Quitar "Abierto ahora"');
 // «Más cercanos» with a position keeps the filters (Ordenar and Tipo de comida show their choice).
 await open(page,`/restaurantes?q=${tag}&cuisine=pizza&openNow=1&sort=distance&lat=9.93&lng=-84.08`);
 await expect(item('open')).toHaveCount(1);await expect(item('other')).toHaveCount(0);
 await chosen('sort','sort-distance');
 await expect(await option(page,'sort','sort-distance')).toContainText('Más cercanos');
 await chosen('cuisine','cuisine-pizza');
 // A filter of another section is not one /bancos reads: ignored (2026-11-30, same as an ad tag), the list shows.
 await open(page,`/bancos?cuisine=pizza`);
 await expect(page.locator('[data-search-problem]')).toHaveCount(0);
 await expect(page.locator('[data-search-results="bancos"]').first()).toBeAttached();
 // This section's own filter with a value it does not accept: controlled message, no page error.
 await open(page,`/restaurantes?cuisine=Pizza!`);
 await expect(page.locator('[data-search-problem="invalid"]')).toContainText('Revise los filtros e intente de nuevo.');
 expect(errors()).toEqual([]);
});

test('«Abierto ahora» shows only where enough places have hours; the value lists come from the data',async({page},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 for(const section of await sectionsOn(page,['restaurantes','bancos','gasolineras','supermercados','salud','educacion','hospedaje','tiendas'])){
  const s=await stats(section);const useful=s.withHours>=20&&s.withHours/s.total>=0.3;
  await open(page,`/${section}`);
  const n=await page.locator('[data-results-sidebar] [data-chip="open-now"]').count();
  expect(n>0,`${section}: ${s.withHours}/${s.total} with hours`).toBe(useful);
 }
 // Bancos: «Banco» lists the banks with ≥ 5 places by count; «Con cajero» with ≥ 5; no price filter at fuel stations.
 // 2026-12-11: read from the «Filtros» groups (the sidebar, server-rendered at every width; on phones the same groups open
 // in the sheet) instead of the old chip menus next to the title. Hidden «Ver todas» options are still in the DOM.
 const side=page.locator('[data-results-sidebar] [data-filters-sidebar]');
 const banks=await stats('bancos'),listed=banks.brands.filter(b=>b.count>=5);
 await open(page,'/bancos');
 await expect(side.locator('[data-filter-group="options"] [data-chip="atm"]')).toHaveCount(banks.atm>=5?1:0);
 if(banks.atm>=5)await expect(side.locator('[data-chip="atm"]')).toHaveText('Con cajero');
 await expect(side.locator('[data-filter-group="brand"]')).toHaveCount(listed.length>1?1:0);// one bank alone is no choice (2026-12-22)
 if(listed.length>1){
  await expect(side.locator('[data-filter-group="brand"] h3')).toHaveText('Banco');
  const names=(await side.locator('[data-filter-group="brand"] [data-chip^="brand-"]').allTextContents()).map(x=>x.trim());
  expect(names[0]).toMatch(/^Todos los bancos/);
  expect(names.slice(1)).toEqual(listed.map(b=>b.label));// count order, same labels
 }
 const fuel=await stats('gasolineras');
 await open(page,'/gasolineras');
 if(fuel.brands.filter(b=>b.count>=5).length>1)await expect(side.locator('[data-filter-group="brand"] h3')).toHaveText('Marca');
 // Fuel prices are national (ARESEP): no price order and no price form in the panel.
 await expect(page.locator('[data-chip^="sort-price"], [data-price-range-form]')).toHaveCount(0);
 const rest=await stats('restaurantes');
 await open(page,'/en/restaurantes');
 if(rest.cuisines.filter(c=>c.count>=5).length>1)await expect(side.locator('[data-filter-group="cuisine"] h3')).toHaveText('Cuisine');
 if(rest.reservations>=1)await expect(side.locator('[data-chip="reservations"]')).toHaveText('Takes reservations');
});

// 2026-12-11: phones have no chip rail any more, only the «Filtros» button (testing-notes «Filtros … solo Filtros y ya» and
// 2026-12-10 «Filtros estilo Yelp»: «que ningún texto salga cortado a 360 px»). Checked: the button and every heading and
// option of its sheet (long groups expanded with «Ver todas») show whole labels, no ellipsis, nothing wider than the sheet,
// and the page does not scroll sideways.
for(const width of [390,360])test(`filters at ${width} px: whole labels, no ellipsis, no page overflow`,async({page},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 await page.setViewportSize({width,height:844});
 const clipped=(els:Element[])=>els.flatMap(el=>{const t=(el as HTMLElement).innerText;
  const cut=el.scrollWidth>el.clientWidth+1||/…|\.\.\./.test(t)||getComputedStyle(el).textOverflow==='ellipsis';return cut?[t]:[];});
 for(const section of await sectionsOn(page,['restaurantes','bancos','hospedaje','gasolineras','supermercados','salud','educacion'])){
  await open(page,`/${section}`);
  const button=page.locator('[data-chip-row="places"] [data-chip="filters"]').filter({visible:true});
  await expect(button).toHaveCount(1);
  expect(await button.evaluateAll(clipped),`${section} «Filtros» at ${width}px`).toEqual([]);
  await expectNoHorizontalOverflow(page);
  const sheet=await filtersPanel(page);
  const more=sheet.locator('[data-filter-more][aria-expanded="false"]');
  while(await more.count())await more.first().click();
  const options=sheet.locator('[data-filter-group] a, [data-filter-group] button, [data-filter-group] h3, h2');
  expect(await options.count()).toBeGreaterThan(0);
  expect(await options.evaluateAll(clipped),`${section} sheet at ${width}px`).toEqual([]);
  const panel=sheet.locator('[data-filter-groups]').first();
  expect(await panel.evaluate(el=>{const p=el.parentElement!;return p.scrollWidth-p.clientWidth;}),`${section} sheet scrolls sideways`).toBeLessThanOrEqual(1);
  await expectNoHorizontalOverflow(page);
  if(width===390&&['restaurantes','bancos','hospedaje'].includes(section)){
   mkdirSync(shots,{recursive:true});
   await sheet.screenshot({path:join(shots,`${section}-filters-390-${info.project.name}.png`)});
   await page.screenshot({path:join(shots,`${section}-390-${info.project.name}.png`)});
  }
 }
});

test('directory off: section pages answer 404 and /buscar keeps its own chips (production unchanged)',async({page},info)=>{
 local(info.project.use.baseURL);
 const r=await page.request.get(`${origin}/restaurantes?cuisine=pizza`);
 if(r.status()===404){expect((await page.request.get(`${origin}/api/directorio/search?vertical=restaurantes&cuisine=pizza`)).status()).toBe(404);return;}
 // Directory on (this run): /buscar does not take the section chips (they live only on the section pages).
 await open(page,'/buscar?q=restaurantes');
 for(const k of ['soda','reservations','atm','public'])await expect(page.locator(`[data-chip="${k}"]`)).toHaveCount(0);
 await expect(page.locator('[data-chip-menu="cuisine"], [data-chip-menu="brand"]')).toHaveCount(0);
});
