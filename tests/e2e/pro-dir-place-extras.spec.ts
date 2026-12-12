import {test,expect} from 'playwright/test';
import {collectPageErrors,expectNoHorizontalOverflow,gotoOK} from './helpers';
import {local} from './pro-round2-fixture';
import {dirDb,hideSeededPlaces,label,openPlaceTab,seedPlace} from './pro-dir-fixture';

// Yelp parity Y04/Y06: the place map (preview, big map, Escape) and the map of a section's results; «Negocios similares cerca» (same section, nearest first, only published places) and «Compartir»
// (copy link / send to friends / suggest an edit) on a place page. The hidden place never shows as similar.
test.afterEach(()=>hideSeededPlaces());

for(const language of ['es','en'] as const)test(`place page extras: similar businesses nearby and share sheet [${language}]`,async({page},info)=>{
 test.setTimeout(180000);local(info.project.use.baseURL);
 const en=language==='en',t=(es:string,english:string)=>en?english:es,prefix=en?'/en':'',db=dirDb(),tag=label();
 const a=`soda-similar-a-${tag}`,b=`soda-similar-b-${tag}`,c=`soda-similar-c-${tag}`;
 // An isolated point, so the nearest places are the ones seeded here.
 await seedPlace(db,{slug:a,vertical:'restaurant',name:`Soda Similar A ${tag}`,lat:10.62,lng:-85.44});
 await seedPlace(db,{slug:b,vertical:'restaurant',name:`Soda Similar B ${tag}`,lat:10.6205,lng:-85.44});
 await seedPlace(db,{slug:c,vertical:'restaurant',name:`Soda Similar C ${tag}`,lat:10.621,lng:-85.44},{publish:false});
 const errors=collectPageErrors(page);
 await gotoOK(page,`${prefix}/negocios/${a}`);
 // 2026-12-11: two runs briefly found a second, hidden copy of this section (not reachable by role; probably the
 // streamed Suspense content before it is swapped in), so only the shown one is read.
 const similar=page.locator('[data-similar-places]').filter({visible:true});await expect(similar).toBeVisible({timeout:30000});
 await expect(similar.locator(`[data-similar-place="${b}"]`)).toHaveAttribute('href',`${prefix}/negocios/${b}`);
 await expect(similar.locator(`[data-similar-place="${a}"]`)).toHaveCount(0);
 await expect(similar.locator(`[data-similar-place="${c}"]`)).toHaveCount(0);
 await expect(similar.locator(`[data-similar-place="${b}"]`)).toContainText(`Soda Similar B ${tag}`);
 // Owner 2026-12-10: titled after the section («Restaurantes similares», like «Profesionales similares»), not the generic
 // «Negocios similares cerca» (negocios/[slug]/page.tsx similarTitle).
 await expect(similar.getByRole('heading',{level:2})).toHaveText(t('Restaurantes similares','Similar restaurants'));
 // «Compartir»: inline from lg (computers); on phones it lives in the «…» menu of the bar.
 if((page.viewportSize()?.width??1366)>=1024){
  await page.locator('[data-place-header] [data-share-button]').click();
  const sheet=page.locator('[data-share-sheet]');await expect(sheet).toBeVisible();
  await expect(sheet.locator('[data-share-copy]')).toContainText(t('Copiar enlace','Copy link'));
  await expect(sheet.locator('[data-share-send]')).toContainText(t('Enviar a amigos','Send to friends'));
  await expect(sheet.locator('[data-share-suggest]')).toHaveAttribute('href','#sugerir-cambio');
  await page.keyboard.press('Escape');await expect(sheet).toHaveCount(0);
 }
 // Y04: the place's map in «Ubicación» opens big and closes with Escape (one pin: the place).
 await openPlaceTab(page,'location');
 await expect(page.locator('[data-place-location] [data-places-map="1"]')).toBeAttached({timeout:30000});
 await page.locator('[data-place-map-open]').filter({visible:true}).first().click();
 const big=page.locator('[data-place-map-dialog]');await expect(big).toBeVisible();
 await expect(big.locator('[data-places-map="1"]')).toBeAttached();
 await page.keyboard.press('Escape');await expect(big).toHaveCount(0);
 await expect(page).toHaveURL(new RegExp(`/negocios/${a}`));
 await similar.locator(`[data-similar-place="${b}"]`).click();
 await expect(page).toHaveURL(new RegExp(`/negocios/${b}$`));
 // Y04: the section list draws its results on a map (the two published places, never the draft one).
 await gotoOK(page,`${prefix}/restaurantes?q=${tag}`);
 await expect(page.locator(`[data-search-item="p:${a}"]`).filter({visible:true})).toHaveCount(1);
 await expect(page.locator('[data-places-map="2"]').first()).toBeAttached({timeout:30000});
 await expectNoHorizontalOverflow(page);
 expect(errors()).toEqual([]);
});
