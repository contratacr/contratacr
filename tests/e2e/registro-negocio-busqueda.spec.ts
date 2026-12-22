import {test,expect,type Page} from 'playwright/test';
import {collectPageErrors,expectNoHorizontalOverflow,gotoOK,waitForInteractivePage} from './helpers';

// One registration (owner 2026-12-16): «Ofrezco servicios» → the professional form, whose optional «Nombre comercial o
// de su negocio» searches the directory (/api/negocio/buscar, MOCKED here: 3+ characters, debounced, up to 5 places with
// name, address and photo). Picking one shows «¿Es su negocio? Reclámelo» and, after the account exists, the form goes to
// the place's existing claim page (data-business-claim-target). No match keeps the typed name as business_name.
// /registro/empresa redirects to the form with this field focused. Directory off: plain field, nothing searched.

type Hit={slug:string;name:string;area:string;address:string|null;verticalId:string;claimable:boolean;photo:{url:string;kind:'logo'|'photo'}|null};
const hit=(n:number,extra:Partial<Hit>={}):Hit=>({slug:`soda-prueba-${n}`,name:`Soda Prueba ${n}`,area:'Heredia, Heredia',address:`Calle ${n}, frente al parque`,verticalId:'restaurant',claimable:true,photo:null,...extra});
const SIX:Hit[]=[hit(1,{photo:{url:'https://example.com/logo.png',kind:'logo'}}),hit(2,{claimable:false}),hit(3),hit(4),hit(5),hit(6)];

async function mockSearch(page:Page,answer:(q:string)=>Hit[]){
 const queries:string[]=[];
 await page.route('**/api/negocio/buscar**',async route=>{
  const url=new URL(route.request().url());queries.push(url.searchParams.get('q')??'');
  // The professional form asks for at most 5 with photos.
  expect(url.searchParams.get('limit')).toBe('5');expect(url.searchParams.get('fotos')).toBe('1');
  await route.fulfill({json:{items:answer(url.searchParams.get('q')??'').slice(0,Number(url.searchParams.get('limit')??8))}});
 });
 await page.route('https://example.com/**',route=>route.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64')}));
 return queries;
}

async function openForm(page:Page){
 await gotoOK(page,'/registro/profesional');
 await waitForInteractivePage(page);
 const field=page.locator('#registro-nombre-negocio');
 await expect(field).toBeVisible({timeout:30_000});
 const on=await page.locator('[data-business-name-search="on"]').count()>0;
 test.skip(!on,'business search needs the directory on');
 return field;
}

test('business-name search: 3+ characters, up to 5 places with name, address and photo; picking one links the claim',async({page})=>{
 const errors=collectPageErrors(page);
 const queries=await mockSearch(page,q=>q.toLowerCase().startsWith('soda')?SIX:[]);
 const field=await openForm(page);
 await expect(page.getByLabel(/Nombre comercial o de su negocio/)).toHaveAttribute('id','registro-nombre-negocio');
 await field.fill('So');
 await page.waitForTimeout(700);
 expect(queries).toEqual([]);
 await expect(page.locator('[data-business-results]')).toHaveCount(0);

 await field.fill('Soda');
 const results=page.locator('[data-business-results]');
 await expect(results).toBeVisible();
 await expect(results.locator('[data-business-result]')).toHaveCount(5);
 expect(queries.at(-1)).toBe('Soda');
 const first=results.locator('[data-business-result="soda-prueba-1"]');
 await expect(first).toContainText('Soda Prueba 1');
 await expect(first).toContainText('Calle 1, frente al parque · Heredia, Heredia');
 await expect(first.locator('img')).toHaveCount(1);
 // Already managed: listed, but cannot be picked.
 await expect(results.locator('[data-business-result="soda-prueba-2"]')).toBeDisabled();
 await expect(results.locator('[data-business-result="soda-prueba-2"]')).toContainText('Este negocio ya tiene responsable.');
 // Names and addresses wrap: nothing is cut with an ellipsis.
 for(const el of await results.locator('[data-business-result] span').all())expect(await el.evaluate(n=>getComputedStyle(n).textOverflow)).not.toBe('ellipsis');
 await expectNoHorizontalOverflow(page);

 await page.locator('[data-business-result="soda-prueba-3"]').click();
 const claim=page.locator('[data-business-claim="soda-prueba-3"]');
 await expect(claim).toBeVisible();
 await expect(claim).toContainText('¿Es su negocio? Reclámelo');
 await expect(claim).toContainText('Soda Prueba 3');
 await expect(claim).toHaveAttribute('data-business-claim-target','/negocios/soda-prueba-3/reclamar');
 await expect(field).toHaveValue('Soda Prueba 3');
 await expect(results).toHaveCount(0);

 // «Ver negocio» opens its page over the form and comes back to the same point.
 await claim.locator('[data-business-claim-preview]').click();
 await expect(page.locator('[data-business-preview="soda-prueba-3"]')).toHaveAttribute('src',/\/negocios\/soda-prueba-3$/);
 await page.locator('[data-business-preview-yes]').click();
 await expect(page.locator('[data-business-preview]')).toHaveCount(0);
 await expect(field).toHaveValue('Soda Prueba 3');
 // «No es mi negocio»: the field goes back to what was typed and that place is not offered again (owner 2026-12-22).
 await claim.locator('[data-business-claim-undo]').click();
 await expect(page.locator('[data-business-claim]')).toHaveCount(0);
 await expect(field).toHaveValue('Soda');
 await expect(results).toBeVisible();
 await expect(results.locator('[data-business-result="soda-prueba-3"]')).toHaveCount(0);
 expect(errors()).toEqual([]);
});

test('business-name search: no match keeps the typed name and nothing to claim',async({page})=>{
 const queries=await mockSearch(page,()=>[]);
 const field=await openForm(page);
 await field.fill('Taller Nuevo Zeta');
 await expect.poll(()=>queries.length).toBeGreaterThan(0);
 await page.waitForTimeout(400);
 await expect(page.locator('[data-business-results]')).toHaveCount(0);
 await expect(page.locator('[data-business-claim]')).toHaveCount(0);
 await expect(field).toHaveValue('Taller Nuevo Zeta');
});

test('old /registro/empresa links land on «Ofrezco servicios» with the business-name field focused',async({page})=>{
 await page.goto('/registro/empresa?redirect=%2Flistas');
 await page.waitForURL(/\/registro\/profesional\?negocio=1&redirect=%2Flistas$/);
 await waitForInteractivePage(page);
 await expect(page.locator('#registro-nombre-negocio')).toBeFocused({timeout:30_000});
});
