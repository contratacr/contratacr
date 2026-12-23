import {test,expect} from 'playwright/test';
import {collectPageErrors,expectNoHorizontalOverflow,gotoOK} from './helpers';
import {local,login,origin} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {openPlaceTab,claimByEmail,dirDb,hideSeededPlaces,label,postJson,seedPlace,uid} from './pro-dir-fixture';

// Yelp parity Y30/Y32/Y35/Y40 (migrations 580/581): «Mi negocio» statistics (page visits and contact actions counted
// once per device and day, never for the business's own visits), the reviews inbox with the public reply and the
// unanswered filter, in-app notices of a new review and of the reply (push suppressed: nothing sent by push, e-mail or
// SMS), and the owner's «Sobre el negocio» shown on the public page (CAS, no links). Owner of /dashboard/negocio/
// estadisticas, /dashboard/negocio/resenas and /api/lugar/[slug]/actividad.
test.afterEach(()=>hideSeededPlaces());

async function suppressed(db:ReturnType<typeof dirDb>,userId:string,type:string){
 const n=(await db.from('notifications').select('id,data').eq('user_id',userId).eq('type',type)).data??[];
 expect(n.length,`${type} for ${userId}`).toBe(1);
 expect((n[0]!.data as {push_suppressed?:boolean}).push_suppressed).toBeUndefined();
 const o=(await db.from('notification_push_outbox').select('status').eq('notification_id',n[0]!.id)).data??[];
 expect(o.map(r=>r.status)).toEqual(['suppressed']);
 return n[0]!.data as {link:string};
}

for(const language of ['es','en'] as const)test(`Mi negocio insights: statistics, reviews inbox with notices, «Sobre el negocio» [${language}]`,async({page,context,browser},info)=>{
 test.setTimeout(300000);local(info.project.use.baseURL);
 const en=language==='en',t=(es:string,english:string)=>en?english:es,prefix=en?'/en':'',db=dirDb(),tag=label(),slug=`soda-estadisticas-${tag}`;
 await seedPlace(db,{slug,vertical:'restaurant',name:`Soda Estadísticas ${tag}`,phone:'+506 2244 0031',website:'https://soda-estadisticas.example.test'});
 const errors=collectPageErrors(page);
 let owner:DisposableAccount|undefined,customer:DisposableAccount|undefined;
 try{
  owner=await createDisposableAccount({prefix:'dir-insights-owner'});await login(context,owner);await claimByEmail(context,slug);
  const placeId=(await db.from('dir_places').select('id').eq('slug',slug).single()).data!.id as string;

  // A visitor opens the page (one view) and calls twice (one call: once per device and day).
  const guest=await browser.newContext({baseURL:origin});const g=await guest.newPage();
  const view=g.waitForResponse(r=>r.url().endsWith(`/api/lugar/${slug}/actividad`)&&r.request().method()==='POST');
  await gotoOK(g,`${prefix}/negocios/${slug}`);
  // Status only: reading the body of a request the page made can hang under request interception; the count is checked below.
  expect((await view).status()).toBe(200);
  expect((await postJson(guest,`/api/lugar/${slug}/actividad`,{metric:'call'})).body).toEqual({counted:true});
  expect((await postJson(guest,`/api/lugar/${slug}/actividad`,{metric:'call'})).body).toEqual({counted:false});
  expect((await postJson(guest,`/api/lugar/${slug}/actividad`,{metric:'view'})).body).toEqual({counted:false});
  expect((await postJson(guest,`/api/lugar/${slug}/actividad`,{metric:'likes'})).status).toBe(400);
  // The website button of the page counts as «website».
  const web=g.waitForResponse(r=>r.url().endsWith(`/api/lugar/${slug}/actividad`)&&(r.request().postData()??'').includes('website'));
  await openPlaceTab(g,'info');
  const [popup]=await Promise.all([g.context().waitForEvent('page',{timeout:10000}).catch(()=>null),g.locator('[data-place-row="website"]').click()]);
  await popup?.close();expect((await web).status()).toBe(200);
  await guest.close();
  // The owner's own visit is not counted.
  expect((await postJson(context,`/api/lugar/${slug}/actividad`,{metric:'view'})).body).toEqual({counted:false});

  await gotoOK(page,`${prefix}/dashboard/negocio/estadisticas?lugar=${slug}`);
  await expect(page.locator(`[data-business-stats-page="${slug}"]`)).toBeVisible();
  await expect(page.locator('[data-business-stat="view"]')).toHaveAttribute('data-value','1');
  await expect(page.locator('[data-business-stat="call"]')).toHaveAttribute('data-value','1');
  await expect(page.locator('[data-business-stat="website"]')).toHaveAttribute('data-value','1');
  await expect(page.locator('[data-business-stat="directions"]')).toHaveCount(0);
  await expect(page.locator('[data-business-stats-daily]')).toHaveAttribute('data-business-stats-daily','1');
  await expect(page.locator('[data-business-stat="view"]')).toContainText(t('Visitas a la ficha','Page visits'));
  await page.locator('[data-business-stats-days="7"]').click();
  await expect(page.locator('[data-business-stats-days="7"]')).toHaveAttribute('aria-current','page');
  await expect(page.locator('[data-business-stat="view"]')).toHaveAttribute('data-value','1');
  await expectNoHorizontalOverflow(page);

  // A customer with an account reviews: the owner gets one in-app notice (push suppressed) and sees it unanswered.
  customer=await createDisposableAccount({prefix:'dir-insights-customer'});
  const cc=await browser.newContext({baseURL:origin});await login(cc,customer);
  const rv=await postJson(cc,`/api/lugar/${slug}/resenas`,{actionId:uid(),rating:4,comment:t('Buen casado, la espera fue algo larga.','Good casado, the wait was a bit long.')});
  expect(rv.status,JSON.stringify(rv.body)).toBe(200);const reviewId=rv.body!.reviewId as string;
  const received=await suppressed(db,owner.id,'dir_review_received');
  expect(received.link).toBe(`/dashboard/negocio/resenas?lugar=${slug}`);

  await gotoOK(page,`${prefix}${received.link}&filtro=sin-responder`);
  await expect(page.locator(`[data-business-review="${reviewId}"]`)).toHaveAttribute('data-answered','no');
  const editor=page.locator(`[data-business-review="${reviewId}"] [data-owner-reply-editor="${reviewId}"][data-ready]`);await expect(editor).toBeVisible({timeout:45000});
  await editor.getByRole('button',{name:t('Responder como el negocio','Reply as the business')}).click();
  await editor.getByLabel(t('Respuesta pública del negocio (máximo 1000 caracteres, sin enlaces)','Public reply from the business (up to 1000 characters, no links)')).fill(t('Gracias. Ya sumamos personal a la cocina.','Thank you. We added kitchen staff.'));
  await editor.getByRole('button',{name:t('Publicar respuesta','Post reply')}).click();
  await expect(editor.locator('[data-owner-reply-saved]')).toBeVisible();
  await page.reload();
  await expect(page.locator(`[data-business-review="${reviewId}"]`)).toHaveCount(0);
  await expect(page.locator('[data-business-reviews-empty]')).toBeVisible();
  await page.locator('[data-business-reviews-filter="todas"]').click();
  await expect(page.locator(`[data-business-review="${reviewId}"]`)).toHaveAttribute('data-answered','yes');
  await expectNoHorizontalOverflow(page);
  const replied=await suppressed(db,customer.id,'dir_review_replied');expect(replied.link).toBe(`/negocios/${slug}#resenas`);
  // The notices read in the reader's language (straight quotes).
  {const cp=await cc.newPage();await gotoOK(cp,`${prefix}/notificaciones`);
   await expect(cp.getByText(t(`"Soda Estadísticas ${tag}" respondió su reseña.`,`"Soda Estadísticas ${tag}" replied to your review.`))).toBeVisible({timeout:30000});await cp.close();}
  // Statistics count the review too.
  await gotoOK(page,`${prefix}/dashboard/negocio/estadisticas?lugar=${slug}`);
  await expect(page.locator('[data-business-stat="reviews"]')).toHaveAttribute('data-value','1');

  // «Sobre el negocio»: saved, shown on the public page, CAS and no links.
  await gotoOK(page,`${prefix}/dashboard/negocio/perfil?lugar=${slug}`);
  const about=page.locator('[data-business-about-form][data-ready]');await expect(about).toBeVisible({timeout:30000});
  const aboutText=t('Cocina casera desde 1998. Casados, sopas y desayunos típicos.','Home cooking since 1998. Casados, soups and typical breakfasts.');
  await about.getByLabel(t('Cuente qué ofrece, desde cuándo y qué lo distingue. Aparece en "Información" de su ficha.','Tell what you offer, since when and what sets you apart. It shows under "Information" on your page.')).fill(aboutText);
  await about.getByRole('button',{name:t('Guardar descripción','Save description')}).click();
  await expect(about.locator('[data-business-about-msg="ok"]')).toBeVisible();
  expect((await postJson(context,'/api/negocio/perfil',{action:'about',actionId:uid(),placeId,revision:0,about:'Otro texto'})).status).toBe(409);
  expect((await postJson(context,'/api/negocio/perfil',{action:'about',actionId:uid(),placeId,revision:1,about:'Visite www.ejemplo.com'})).status).toBe(400);
  {const pp=await cc.newPage();await gotoOK(pp,`${prefix}/negocios/${slug}`);await openPlaceTab(pp,'info');
   await expect(pp.locator('[data-place-owner-about]')).toContainText(aboutText);await expectNoHorizontalOverflow(pp);await pp.close();}
  // Somebody else cannot read the statistics or the description of this place.
  const foreign=await cc.request.get(`/api/negocio/perfil?placeId=${placeId}&parte=descripcion`);expect(foreign.status()).toBe(403);
  {const fp=await cc.newPage();await gotoOK(fp,`${prefix}/dashboard/negocio/estadisticas`);await expect(fp.locator('[data-business-no-place]')).toBeVisible();await fp.close();}
  await cc.close();
  expect(errors()).toEqual([]);
 }finally{
  for(const a of [customer,owner])await cleanupDisposableAccount(a);
 }
});
