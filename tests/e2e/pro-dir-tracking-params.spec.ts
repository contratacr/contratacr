import {test,expect,type Page} from 'playwright/test';
import {collectPageErrors,gotoOK} from './helpers';
import {local} from './pro-round2-fixture';
import {dirDb,hideSeededPlaces,label,seedPlace} from './pro-dir-fixture';
import {parseSectionParams} from '@/lib/directory/search-schemas';

// 2026-11-30: /restaurantes?utm_source=fb (any ad or campaign link) answered «Revise los filtros» with no places. The
// section pages ignore what they do not read (search-schemas.ts parseSectionParams); a filter they read keeps its rules.
test.afterEach(()=>hideSeededPlaces());
const TAGS='utm_source=facebook&utm_medium=cpc&utm_campaign=lanzamiento&fbclid=IwAR0abc&gclid=Cj0K&ccr-check=1';
const keys=(page:Page)=>page.locator('[data-search-item]').evaluateAll(els=>els.map(e=>e.getAttribute('data-search-item')));

test('section parser: campaign tags and other sections\' filters are ignored, own filters keep their rules',()=>{
 const parse=(qs:string)=>parseSectionParams(new URLSearchParams(qs));
 const plain=parse('vertical=restaurantes&sort=best_rated&province=Heredia'),tagged=parse(`vertical=restaurantes&sort=best_rated&province=Heredia&${TAGS}&make=toyota`);
 expect(plain.parsed.ok).toBe(true);expect(tagged.parsed).toEqual(plain.parsed);
 expect([...tagged.kept.keys()].sort()).toEqual(['province','sort','vertical']);
 // A filter of another section (cuisine is a restaurant filter) is not this section's: ignored on /bancos.
 expect(parse('vertical=bancos&cuisine=pizza').parsed.ok).toBe(true);
 expect(parse('vertical=gasolineras&priceMin=1').parsed.ok).toBe(true);
 // This section's own filters still refuse a bad value.
 expect(parse('vertical=restaurantes&openNow=maybe').parsed).toMatchObject({ok:false,reason:'invalid',field:'openNow'});
 expect(parse('vertical=restaurantes&priceMin=9000&priceMax=1000').parsed.ok).toBe(false);
});

for(const language of ['es','en'] as const)test(`/restaurantes with ad and campaign tags lists the same places as without them [${language}]`,async({page},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 const prefix=language==='en'?'/en':'',tag=label(),errors=collectPageErrors(page);
 await seedPlace(dirDb(),{slug:`e2e-campana-${tag}`,vertical:'restaurant',name:`E2E campana ${tag}`,adminArea1:'Heredia',adminArea2:'Heredia',locality:'Heredia'});
 const q=`q=${encodeURIComponent('E2E campana '+tag)}`;
 await gotoOK(page,`${prefix}/restaurantes?${q}`);
 await expect(page.locator(`[data-search-item="p:e2e-campana-${tag}"]`)).toBeVisible();
 const plain=await keys(page);
 await gotoOK(page,`${prefix}/restaurantes?${q}&${TAGS}`);
 await expect(page.locator(`[data-search-item="p:e2e-campana-${tag}"]`)).toBeVisible();
 await expect(page.locator('[data-search-problem]')).toHaveCount(0);
 expect(await keys(page)).toEqual(plain);
 // The tags are not copied into the page's own links and form, and the address keeps them (the ad pixel reads fbclid).
 await expect(page.locator('main a[href*="utm_"], main a[href*="fbclid"], form[role="search"] input[name^="utm_"]')).toHaveCount(0);
 await expect(page).toHaveURL(/fbclid=IwAR0abc/);
 // Without the search text, the whole section list still shows.
 await gotoOK(page,`${prefix}/restaurantes?${TAGS}`);
 await expect(page.locator('[data-search-problem]')).toHaveCount(0);
 await expect(page.locator('[data-search-item]').first()).toBeVisible();
 expect(errors()).toEqual([]);
});
