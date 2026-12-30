import {test,expect} from 'playwright/test';
import {collectPageErrors,gotoOK,expectNoHorizontalOverflow,elegir,proSpaceTitle} from './helpers';
import {ownerFixture,local,shot} from './pro-round2-fixture';
import {guides} from '../../src/lib/pro/help-content';

// «Guías» (owner 2026-12-29): the help center and the training are one screen of short guides. Disposable account, loopback only.
for(const language of ['es','en'] as const)test(`Guides: search, sections, steps and the screen of each one [${language}]`,async({page},info)=>{
 test.setTimeout(420000);local(info.project.use.baseURL);const label=language+crypto.randomUUID().slice(0,6),t=(es:string,en:string)=>language==='en'?en:es,f=await ownerFixture(page.context(),label);
 try{
  const errors=collectPageErrors(page),screen=page.locator('[data-guides]'),guide=(key:string)=>screen.locator(`[data-guide="${key}"]`),url=(view:string)=>`/${language}/dashboard/pro?tab=pro_company&empresa=${view}`;
  await gotoOK(page,url('ayuda'));await expect(screen).toBeVisible({timeout:90000});await expect(proSpaceTitle(page)).toHaveText(t('Guías','Guides'));
  await expect(screen.locator('[data-guide]')).toHaveCount(guides.length);await expect(page.locator('[data-guide-video]')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);await shot(page,'guias-'+language,info.project.name,true);
  // The search: with accents or not, and nothing found says so with the way to support.
  const search=screen.getByRole('textbox');await search.fill(t('cotizacion','quote'));await expect(guide('quote')).toBeVisible();expect(await screen.locator('[data-guide]').count()).toBeLessThan(guides.length);
  await search.fill('zzzz');await expect(screen.locator('[data-guides-empty]')).toBeVisible();await expect(screen.locator('[data-guides-support]')).toBeVisible();await search.fill('');
  // One section, one guide open, and its screen.
  await elegir(screen.locator('[data-guides-area]'),'money');await expect(screen.locator('[data-guides-of]')).toHaveCount(1);
  await guide('expense').getByRole('button').first().click();await expect(guide('expense').locator('ol li')).toHaveCount(3);await expect(guide('expense').locator('video')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);await shot(page,'guia-abierta-'+language,info.project.name);
  await guide('expense').locator('[data-guide-go]').click();await expect(page).toHaveURL(/tab=pro_expenses/,{timeout:60000});await expect(proSpaceTitle(page)).toHaveText(t('Gastos','Expenses'),{timeout:60000});
  // The old address of the training leads here.
  await gotoOK(page,url('formacion'));await expect(screen).toBeVisible({timeout:90000});await expect(page).toHaveURL(/empresa=ayuda/);await expect(proSpaceTitle(page)).toHaveText(t('Guías','Guides'));
  await screen.locator('[data-guides-support]').getByRole('button').click();await expect(page).toHaveURL(/empresa=soporte/,{timeout:60000});
  expect(errors()).toEqual([]);
 }finally{await f.cleanup();}
});
