import {test,expect,type Page} from 'playwright/test';
import sharp from 'sharp';
import {collectPageErrors,expectNoHorizontalOverflow,gotoOK} from './helpers';
import {local,login,origin} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {openPlaceTab,claimByEmail,dirDb,hideSeededPlaces,label,postJson,seedPlace,uid} from './pro-dir-fixture';
import {randomIp} from './pro-dir-features-fixture';

// Yelp parity Y08/Y11/Y35/Y36/Y40 and «Mis mensajes» entries (migration 582): the owner states the yes/no facts of the
// section (shown in «Servicios y facilidades», CAS, only the section's keys); a new table reservation is an in-app notice for
// the business (push suppressed); «Mi negocio › Fotos» uploads a real photo (published at once), removes the business's
// own photo, and only reports a customer's photo; anyone reports a photo from the lightbox; the public review guidelines
// page; business conversations inside the single «Mensajes» (2026-12-11). Owner of /dashboard/negocio/fotos and /pautas-de-resenas.
test.afterEach(()=>hideSeededPlaces());
const jpeg=(color:string)=>sharp({create:{width:1200,height:900,channels:3,background:color}}).jpeg().toBuffer();
const crDay=(plus:number)=>new Date(Date.now()+plus*86400000).toLocaleDateString('en-CA',{timeZone:'America/Costa_Rica'});
async function uploadIn(page:Page,file:{name:string;buffer:Buffer},en:boolean){
 await page.locator('[data-place-photo-open][data-ready]').filter({visible:true}).first().click();
 const panel=page.locator('[data-place-photo-panel]').filter({visible:true});
 if(await panel.locator('[data-place-photo-category]').count())await panel.locator('label:has([data-place-photo-category-option="interior"])').click();
 await panel.locator('[data-photo-input]').setInputFiles({name:file.name,mimeType:'image/jpeg',buffer:file.buffer});
 await panel.locator('[data-place-photo-rights] input').check();
 await panel.locator('[data-place-photo-submit]').click();
 await expect(page.locator('[data-place-photo-result]')).toBeVisible({timeout:45000});
 void en;
}

for(const language of ['es','en'] as const)test(`Mi negocio extras: amenities, reservation notice, photos and reports, review guidelines, Mis mensajes entries [${language}]`,async({page,context,browser},info)=>{
 test.setTimeout(300000);local(info.project.use.baseURL);
 const en=language==='en',t=(es:string,english:string)=>en?english:es,prefix=en?'/en':'',db=dirDb(),tag=label(),slug=`soda-extras-${tag}`;
 const {placeId}=await seedPlace(db,{slug,vertical:'restaurant',name:`Soda Extras ${tag}`,phone:'+506 2244 0041'});
 const errors=collectPageErrors(page);
 let owner:DisposableAccount|undefined,customer:DisposableAccount|undefined;
 try{
  owner=await createDisposableAccount({prefix:'dir-extras-owner'});await login(context,owner);await claimByEmail(context,slug);
  await context.setExtraHTTPHeaders(randomIp());

  // Y35: owner amenities, shown on the public page; keys outside the section are refused; stale revision → 409.
  await gotoOK(page,`${prefix}/dashboard/negocio/perfil?lugar=${slug}`);
  const attrs=page.locator('[data-business-attributes-form][data-ready]');await expect(attrs).toBeVisible({timeout:30000});
  await attrs.locator('[data-business-attr="wifi"] label:has([data-business-attr-option="wifi:yes"])').click();
  await attrs.locator('[data-business-attr="sinpe"] label:has([data-business-attr-option="sinpe:yes"])').click();
  await attrs.locator('[data-business-attr="terrace"] label:has([data-business-attr-option="terrace:yes"])').click();
  await attrs.getByRole('button',{name:t('Guardar comodidades','Save amenities')}).click();
  await expect(attrs.locator('[data-business-attributes-msg="ok"]')).toBeVisible();
  const stored=(await db.from('dir_places').select('attributes,revision').eq('id',placeId).single()).data as {attributes:Record<string,unknown>;revision:number};
  expect(stored.attributes).toMatchObject({wifi:true,terrace:true,paymentMethods:['sinpe']});
  expect((await postJson(context,'/api/negocio/perfil',{action:'attributes',actionId:uid(),placeId,revision:stored.revision,attributes:{pool:true}})).status).toBe(400);
  expect((await postJson(context,'/api/negocio/perfil',{action:'attributes',actionId:uid(),placeId,revision:1,attributes:{wifi:false}})).status).toBe(409);
  await expectNoHorizontalOverflow(page);
  const guest=await browser.newContext({baseURL:origin,extraHTTPHeaders:randomIp()});const g=await guest.newPage();
  await gotoOK(g,`${prefix}/negocios/${slug}`);await openPlaceTab(g,'info');
  // 2026-12-11 (testing-notes 2026-12-10 «Comodidades dentro de Información»): «Servicios y facilidades» is a block of «Información»
  // after the hours, drawn with the shared highlights grid (one [data-highlight=<key>] per amenity).
  const amen=g.locator('[data-place-info] [data-place-amenities]');
  await expect(amen.getByRole('heading',{name:t('Servicios y facilidades','Services and amenities'),exact:true})).toBeVisible();
  await expect(amen.locator('[data-highlight="wifi"]')).toContainText(t('Wifi','Wi-Fi'));
  await expect(amen.locator('[data-highlight="terrace"]')).toContainText(t('Terraza o mesas afuera','Outdoor seating'));
  await expect(amen.locator('[data-highlight="pay:sinpe"]')).toContainText('SINPE');

  // Y40: a reservation is an in-app notice for the business (push suppressed).
  const slots=[0,1,2,3,4,5,6].map(weekday=>({weekday,time:'19:00',capacity:10}));
  const on=await postJson(context,'/api/negocio/reservas',{op:'settings',input:{actionId:uid(),placeId,revision:0,enabled:true,waitlistEnabled:false,partyMax:6,horizonDays:30,minNoticeMinutes:0,slots}},{'X-Pro-Expected-Actor':owner.id});
  expect(on.status,JSON.stringify(on.body)).toBe(200);
  const reservationId=uid();
  const res=await postJson(guest,`/api/lugar/${slug}/reservas`,{kind:'booking',actionId:uid(),reservationId,day:crDay(2),time:'19:00',partySize:3,name:'Visita Extras',phone:'+506 8800 0411'});
  expect(res.status,JSON.stringify(res.body)).toBe(200);
  const notes=(await db.from('notifications').select('id,data').eq('user_id',owner.id).eq('type','dir_reservation_received')).data!;
  expect(notes.length).toBe(1);expect((notes[0]!.data as {push_suppressed:boolean;link:string})).toMatchObject({push_suppressed:true,link:'/dashboard/negocio/reservas'});
  expect((await db.from('notification_push_outbox').select('status').eq('notification_id',notes[0]!.id)).data?.map(r=>r.status)).toEqual(['suppressed']);
  {const np=await context.newPage();await gotoOK(np,`${prefix}/notificaciones`);
   await expect(np.getByText(t(`"Soda Extras ${tag}": reserva para 3 personas`,`"Soda Extras ${tag}": reservation for 3`))).toBeVisible({timeout:30000});await np.close();}

  // Y36: «Mi negocio › Fotos» upload (published at once) and removal of the business's own photo.
  await gotoOK(page,`${prefix}/dashboard/negocio/fotos?lugar=${slug}`);
  await expect(page.locator('[data-business-photos-empty]')).toBeVisible();
  await uploadIn(page,{name:'local.jpg',buffer:await jpeg('#3d5a80')},en);
  await page.reload();
  const ownList=page.locator('[data-business-photos="own"]');await expect(ownList).toHaveAttribute('data-count','1');
  const ownId=(await db.from('dir_place_media').select('id').eq('place_id',placeId).eq('origin','owner').eq('status','active').single()).data!.id as string;
  // A customer's photo, approved by staff, is listed apart: only reportable.
  customer=await createDisposableAccount({prefix:'dir-extras-customer'});
  const cc=await browser.newContext({baseURL:origin,extraHTTPHeaders:randomIp()});await login(cc,customer);
  {const buf=await jpeg('#ee6c4d');
   const up=await cc.request.post(`${origin}/api/lugar/${slug}/fotos`,{headers:{Origin:origin},multipart:{file:{name:'cliente.jpg',mimeType:'image/jpeg',buffer:buf},uploadId:uid(),category:'food'}});
   expect(up.status(),await up.text()).toBe(200);}
  const userRow=(await db.from('dir_place_media').select('id,status').eq('place_id',placeId).eq('origin','user').single()).data!;
  expect(userRow.status).toBe('pending');
  expect((await db.rpc('dir_admin_photo_moderate',{p_actor:uid(),p_input:{actionId:uid(),mediaId:userRow.id,decision:'approve',expectedStatus:'pending'}})).error).toBeNull();
  await page.reload();
  const theirs=page.locator('[data-business-photos="customer"]');await expect(theirs).toHaveAttribute('data-count','1');
  await expect(theirs.locator('[data-business-photo-actions="customer"]')).not.toContainText(t('Quitar foto','Remove photo'));
  await theirs.getByRole('button',{name:t('Reportar foto','Report photo')}).click();
  await theirs.locator('[data-business-photo-report-send]').click();
  await expect(theirs.locator('[data-business-photo-reported]')).toBeVisible();
  expect((await db.from('dir_place_media_flags').select('reporter_id').eq('media_id',userRow.id)).data?.map(r=>r.reporter_id)).toEqual([owner.id]);
  // The business cannot remove the customer's photo.
  expect((await postJson(context,`/api/lugar/${slug}/fotos`,{action:'remove',actionId:uid(),mediaId:userRow.id})).status).toBe(403);
  await expectNoHorizontalOverflow(page);

  // Y08: anyone reports a photo from the lightbox of the public page.
  await gotoOK(g,`${prefix}/negocios/${slug}`);await openPlaceTab(g,'photos');
  await expect(g.locator('[data-place-gallery][data-ready]')).toBeVisible({timeout:30000});
  await g.locator('[data-place-photo-thumb]').first().click();
  const box=g.locator('[data-place-lightbox]');await expect(box).toBeVisible();
  await box.locator('[data-photo-report]').click();
  await box.getByRole('button',{name:t('Enviar reporte','Send report')}).click();
  await expect(box.locator('[data-photo-report-sent]')).toBeVisible();
  expect((await db.from('dir_place_media_flags').select('id').in('media_id',[ownId,userRow.id]).is('reporter_id',null)).data!.length).toBe(1);
  await g.keyboard.press('Escape');

  // The owner removes their own photo; it leaves the public page.
  await gotoOK(page,`${prefix}/dashboard/negocio/fotos?lugar=${slug}`);
  await ownList.getByRole('button',{name:t('Quitar foto','Remove photo')}).click();
  await ownList.locator('[data-business-photo-remove-confirm]').click();
  await expect(ownList.locator('[data-business-photo-removed]')).toBeVisible();
  expect((await db.from('dir_place_media').select('status').eq('id',ownId).single()).data!.status).toBe('removed');

  // Y11: public review guidelines, linked from the report form of a review.
  await gotoOK(g,`${prefix}/pautas-de-resenas`);
  await expect(g.locator('[data-review-guidelines]')).toBeVisible();
  await expect(g.getByRole('heading',{level:1})).toHaveText(t('Pautas de las reseñas','Review guidelines'));
  await expect(g.locator('[data-guideline-section]')).toHaveCount(4);
  await expectNoHorizontalOverflow(g);await guest.close();

  // 2026-12-11 (testing-notes «Un solo «Mensajes»»): conversations with businesses live inside /mensajes, mixed with the
  // chats with professionals; «Yo» and «Mi panel» no longer have «Mensajes con negocios», and the old address
  // ?tab=mis_mensajes opens /mensajes. This customer has no business conversation yet: no business row there.
  const cp=await cc.newPage();
  await gotoOK(cp,`${prefix}/yo`);
  await expect(cp.locator('a[href$="/dashboard/profesional?tab=mis_mensajes"]')).toHaveCount(0);
  await expect(cp.getByText(t('Mensajes con negocios','Messages with businesses'))).toHaveCount(0);
  const row=cp.locator(`a[href="${prefix}/mensajes"]`).filter({hasText:t('Mensajes','Messages')}).filter({visible:true}).first();
  await expect(row).toBeVisible({timeout:45000});
  await row.click();
  await expect(cp).toHaveURL(new RegExp(`${prefix}/mensajes(\\?|$)`),{timeout:45000});
  await expect(cp.locator('[data-place-inbox-row]')).toHaveCount(0);
  await gotoOK(cp,`${prefix}/dashboard/profesional?tab=mis_mensajes`);
  await expect(cp).toHaveURL(new RegExp(`${prefix}/mensajes(\\?|$)`),{timeout:45000});
  await gotoOK(cp,`${prefix}/dashboard/profesional`);
  // Computers list the panel sections in the sidebar (phones open the panel home): wait for it before checking the absence.
  if((cp.viewportSize()?.width??1366)>=1024)await expect(cp.getByTestId('panel-tab-sent_projects').filter({visible:true})).toBeVisible({timeout:45000});
  await expect(cp.locator('[data-testid="panel-tab-mis_mensajes"]')).toHaveCount(0);
  await cc.close();
  expect(errors()).toEqual([]);
 }finally{
  for(const a of [customer,owner])await cleanupDisposableAccount(a);
 }
});
