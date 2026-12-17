import {test,expect} from 'playwright/test';
import {collectPageErrors,expectNoHorizontalOverflow,gotoOK} from './helpers';
import {local} from './pro-round2-fixture';
import {dirDb,hideSeededPlaces,label,postJson,seedPlace,uid} from './pro-dir-fixture';

// One registration (owner 2026-12-16, directory on): «Ofrezco servicios» → the professional form, whose optional
// «Nombre comercial o de su negocio» finds the business in the directory (/api/negocio/buscar, real data here) and links
// the existing claim page (/negocios/<slug>/reclamar) after the account is created. /registro/empresa only redirects to
// that field. /api/negocio/crear (owner-created drafts, 2026-12-09) still refuses signed-out callers.
// BUSINESS_SIGNUP_SHOTS_DIR=<dir> saves the screens at 390 and 1280.
test.afterEach(()=>hideSeededPlaces());
const shotsDir=process.env.BUSINESS_SIGNUP_SHOTS_DIR;

test('sign-up: «Ofrezco servicios» finds a directory business by name and links its claim page',async({page,context},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 const db=dirDb(),tag=label(),slug=`soda-alta-${tag}`;
 await seedPlace(db,{slug,vertical:'restaurant',name:`Soda Alta ${tag}`});
 await context.setExtraHTTPHeaders({'x-forwarded-for':`10.${Math.floor(Math.random()*250)}.${Math.floor(Math.random()*250)}.${Math.floor(Math.random()*250)}`});
 const errors=collectPageErrors(page);
 const shot=async(name:string)=>{if(!shotsDir)return;for(const width of [390,1280]){await page.setViewportSize({width,height:width>800?900:844});
  await page.screenshot({path:`${shotsDir}/4-${name}-${width}.png`,fullPage:true});}};

 // Choice screen: both cards are links, no second question.
 await gotoOK(page,'/registro');
 await expect(page.getByRole('link',{name:/Busco servicios/})).toHaveAttribute('href',/\/registro\/cliente/);
 await expect(page.locator('[data-register-pro]')).toHaveAttribute('href',/\/registro\/profesional$/);
 await shot('registro');

 // The old business sign-up address lands on the form with the business-name field focused.
 await gotoOK(page,'/registro/empresa');
 await page.waitForURL(/\/registro\/profesional\?negocio=1$/);
 const field=page.locator('#registro-nombre-negocio');
 await expect(field).toBeFocused({timeout:30000});
 const pick=page.locator(`[data-business-result="${slug}"]`);
 // Typed again until the page is hydrated (a value typed before hydration is not searched).
 await expect(async()=>{await field.fill(`Soda Alta ${tag}`);await expect(pick).toBeVisible({timeout:4000});}).toPass({timeout:45000});
 await pick.click();
 await expect(page.locator(`[data-business-claim="${slug}"]`)).toHaveAttribute('data-business-claim-target',`/negocios/${slug}/reclamar`);
 await expectNoHorizontalOverflow(page);
 await shot('registro-negocio');
 // Nothing is claimed by picking it: the place stays unclaimed until the claim page verifies it.
 expect((await db.from('dir_places').select('claim_status').eq('slug',slug).single()).data).toMatchObject({claim_status:'unclaimed'});
 expect((await postJson(page,'/api/negocio/crear',{actionId:uid(),place:{vertical:'restaurant',name:'X',adminArea1:'Heredia',adminArea2:'Heredia',phone:'22601111'}})).status).toBe(401);
 expect(errors()).toEqual([]);
});
