import {test,expect} from 'playwright/test';
import {collectPageErrors,gotoOK} from './helpers';
import {local,login} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {claimByEmail,dirDb,hideSeededPlaces,label,seedPlace} from './pro-dir-fixture';
import {randomIp} from './pro-dir-features-fixture';

// «Mi negocio › Contacto, horario y descripción» (2026-12-23): its editors save against the same place revision. Saving the
// contact and then the amenities (or the hours) answered «La ficha cambió mientras editaba» and dropped what was marked.
// And leaving with edits, by a link, the arrow or the browser's back, lost them without asking.
test.afterEach(()=>hideSeededPlaces());

test('business page editors: one save does not undo the next, and leaving with edits asks first',async({page,context},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 const db=dirDb(),tag=label(),slug=`soda-editores-${tag}`,errors=collectPageErrors(page);
 const {placeId}=await seedPlace(db,{slug,vertical:'restaurant',name:`Soda Editores ${tag}`,phone:'+506 2244 0042'});
 let owner:DisposableAccount|undefined;
 try{
  owner=await createDisposableAccount({prefix:'dir-editores'});await login(context,owner);await claimByEmail(context,slug);
  await context.setExtraHTTPHeaders(randomIp());
  await gotoOK(page,'/dashboard/negocio');
  await gotoOK(page,`/dashboard/negocio/perfil?lugar=${slug}`);
  const contact=page.locator('[data-business-contact-form]'),hours=page.locator('[data-business-hours-form]'),attrs=page.locator('[data-business-attributes-form][data-ready]');
  await expect(contact).toBeVisible({timeout:60000});await expect(attrs).toBeVisible({timeout:30000});

  // Marked first, saved last: the two saves in between must not take it away.
  await attrs.locator('label:has([data-business-attr-option="wifi:yes"])').click();
  await contact.locator('input[name="addressLine"]').fill('Costado norte del parque');
  await contact.getByRole('button',{name:'Guardar contacto'}).click();
  await expect(page.locator('[data-business-profile-msg="ok"]')).toBeVisible({timeout:20000});
  await hours.locator('[data-business-day="1"] input[type="checkbox"]').uncheck();
  await hours.getByRole('button',{name:'Guardar horario'}).click();
  await expect(hours.locator('[data-business-profile-msg="ok"]')).toBeVisible({timeout:20000});
  await attrs.getByRole('button',{name:'Guardar comodidades'}).click();
  await expect(attrs.locator('[data-business-attributes-msg="ok"]')).toBeVisible({timeout:20000});
  const stored=(await db.from('dir_places').select('attributes,address_line').eq('id',placeId).single()).data as {attributes:Record<string,unknown>;address_line:string};
  expect(stored).toMatchObject({attributes:{wifi:true},address_line:'Costado norte del parque'});

  // Everything saved: nothing asks. With an edit, the browser's back asks; «Seguir editando» keeps the text.
  const ask=page.getByRole('dialog').filter({hasText:'cambios sin guardar'});
  await page.waitForTimeout(500);// The guard takes its own history entry away for a quarter of a second after a save.
  await page.locator('#business-about').fill('Comida casera desde 1998');
  await page.waitForTimeout(300);
  await page.goBack();
  await expect(ask).toBeVisible();
  await ask.getByRole('button',{name:'Seguir editando'}).click();
  await expect(ask).toHaveCount(0);
  await expect(page.locator('#business-about')).toHaveValue('Comida casera desde 1998');
  if((page.viewportSize()?.width??0)<1024){
   await page.locator('[data-ccr-section-back]').filter({visible:true}).click();
   await expect(ask).toBeVisible();
   await ask.getByRole('button',{name:'Salir sin guardar'}).click();
   await expect(page).toHaveURL(/\/dashboard\/negocio$/);
  }
  expect(errors()).toEqual([]);
 }finally{await cleanupDisposableAccount(owner);}
});
