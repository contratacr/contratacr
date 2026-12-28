import {test,expect,type Locator,type Page} from 'playwright/test';
import {mkdirSync} from 'node:fs';
import sharp from 'sharp';
import {collectPageErrors,expectNoHorizontalOverflow,gotoOK} from './helpers';
import {local,login,origin} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {completeAdminMfa} from './admin-mfa-helper';
import {regressionAdminClient} from './seed';

// 940 (2026-12-27): the review of a professional carries up to 5 photos. They are written with the review, wait for the team,
// and once approved they are shown inside the review and open in the viewer of the app. LOCAL stack only.
const jpeg=(color:string,w=1200,h=900)=>sharp({create:{width:w,height:h,channels:3,background:color}}).jpeg().toBuffer();
const dir=process.env.REVIEW_PHOTOS_SHOTS_DIR;

test('review of a professional with photos: written, pending, approved in the panel, shown in the profile, removed',async({browser},info)=>{
 test.setTimeout(300000);local(info.project.use.baseURL);
 const shot=async(page:Page,name:string)=>{if(!dir)return;mkdirSync(dir,{recursive:true});await page.screenshot({path:`${dir}/${name}-${info.project.name}.png`});};
 /** Every thumbnail inside `scope` arrived. */
 const arrived=(scope:Locator)=>expect.poll(()=>scope.locator('img').evaluateAll(all=>all.length>0&&all.every(i=>(i as HTMLImageElement).naturalWidth>0)),{timeout:20000}).toBe(true);
 const db=regressionAdminClient(),options={...info.project.use,baseURL:origin};
 let pro:DisposableAccount|undefined,client:DisposableAccount|undefined,staff:DisposableAccount|undefined;
 const contexts=await Promise.all([0,1,2].map(()=>browser.newContext(options)));
 const [c,s,g]=contexts;
 try{
  pro=await createDisposableAccount({prefix:'review-photos-pro',professional:true,publicDiscoverable:true});
  client=await createDisposableAccount({prefix:'review-photos-client'});
  staff=await createDisposableAccount({prefix:'review-photos-staff',admin:true});
  const slug=(await db.from('professionals').select('slug').eq('id',pro.professionalId!).single().throwOnError()).data!.slug as string;
  const url=`/profesionales/${slug}?tab=resenas`;

  // Without an account nothing about photos is offered.
  const guest=await g!.newPage();await gotoOK(guest,url);
  await guest.locator('#perfil-resenas').getByRole('button',{name:/^5 estrellas/}).first().click({timeout:45000});
  await expect(guest.locator('#perfil-resenas textarea').first()).toBeVisible();
  await expect(guest.locator('[data-review-photos]')).toHaveCount(0);

  await login(c!,client);const p=await c!.newPage(),errors=collectPageErrors(p);
  await gotoOK(p,url);const box=p.locator('#perfil-resenas');
  await box.getByRole('button',{name:/^5 estrellas/}).first().click({timeout:45000});
  const fields=box.locator('[data-review-photos]');await expect(fields).toBeVisible();
  await box.locator('textarea').first().fill('Trabajo muy ordenado y a tiempo.');
  await fields.locator('[data-photo-input]').setInputFiles([{name:'antes.jpg',mimeType:'image/jpeg',buffer:await jpeg('#8ab17d')},{name:'despues-con-un-nombre-de-archivo-bastante-largo.jpg',mimeType:'image/jpeg',buffer:await jpeg('#e76f51',900,1200)}]);
  await expect(fields.locator('[data-review-photo-rights]')).toBeVisible();
  await fields.scrollIntoViewIfNeeded();await expectNoHorizontalOverflow(p);await shot(p,'1-formulario');
  // The permission is asked before anything is saved.
  await box.getByRole('button',{name:'Enviar reseña'}).click();
  await expect(box.getByText('Confirme que tomó estas fotos')).toBeVisible();
  expect((await db.from('reviews').select('id').eq('professional_id',pro.professionalId!)).data).toEqual([]);
  await fields.locator('[data-review-photo-rights] input').check();
  await box.getByRole('button',{name:'Enviar reseña'}).click();
  await expect(p.locator('[data-review-photos-result]')).toContainText('Sus 2 fotos quedaron pendientes de revisión.',{timeout:60000});
  await p.locator('[data-review-photos-result]').scrollIntoViewIfNeeded();await shot(p,'2-enviada');
  const rows=(await db.from('review_photos').select('id,status,reviews!inner(professional_id)').eq('reviews.professional_id',pro.professionalId!).order('created_at').throwOnError()).data!;
  expect(rows.map(r=>r.status)).toEqual(['pending','pending']);
  // Waiting: whoever wrote it sees them, nobody else does.
  const file=(id:string)=>`/api/reviews/fotos/${id}?s=320`;
  expect((await c!.request.get(file(rows[0]!.id))).status()).toBe(200);
  expect((await g!.request.get(file(rows[0]!.id))).status()).toBe(404);
  await gotoOK(p,url);await expect(p.locator('[data-review-own-photo="pending"]')).toHaveCount(2,{timeout:45000});
  await expect(p.locator('[data-review-photo-list]')).toHaveCount(0);
  await p.locator('[data-review-own-photos]').scrollIntoViewIfNeeded();await arrived(p.locator('[data-review-own-photos]'));await expectNoHorizontalOverflow(p);await shot(p,'3-en-revision');

  // The team decides in the panel.
  await login(s!,staff);const a=await s!.newPage();await gotoOK(a,'/admin/resenas');await completeAdminMfa(a,staff.email);
  await a.getByRole('button',{name:/^Fotos por revisar/}).click();
  const card=a.locator('article,li,div').filter({has:a.locator('[data-admin-review-photo]')}).filter({hasText:'Trabajo muy ordenado y a tiempo.'}).last();
  await expect(card.locator('[data-admin-review-photo="pending"]')).toHaveCount(2,{timeout:45000});
  await card.locator('[data-admin-review-photo]').first().scrollIntoViewIfNeeded();await arrived(card);await expectNoHorizontalOverflow(a);await shot(a,'4-panel');
  a.on('dialog',d=>void d.accept('No muestra el trabajo'));
  await card.locator('[data-admin-photo-decision="approve"]').first().click();
  await expect(card.locator('[data-admin-review-photo="approved"]')).toHaveCount(1);
  await card.locator('[data-admin-photo-decision="reject"]').click();
  await expect(card.locator('[data-admin-review-photo="rejected"]')).toHaveCount(1);
  await card.locator('[data-admin-review-photo="rejected"]').getByRole('button',{name:'Publicar'}).click();
  await expect(card.locator('[data-admin-review-photo="approved"]')).toHaveCount(2);await shot(a,'5-panel-decidido');

  // Everybody sees them inside the review; they open in the viewer, in the same tab.
  await gotoOK(guest,url);const list=guest.locator('[data-review-photo-list="2"]');await expect(list).toBeVisible({timeout:45000});
  await expect(list.locator('img').first()).toHaveAttribute('alt',/^Foto 1 de la reseña de /);
  await list.scrollIntoViewIfNeeded();await arrived(list);await expectNoHorizontalOverflow(guest);await shot(guest,'6-perfil');
  await list.getByRole('button').first().click();
  await expect(guest.getByRole('dialog').locator('img').first()).toBeVisible();expect(g!.pages()).toHaveLength(1);await shot(guest,'7-visor');
  await guest.keyboard.press('Escape');await expect(guest.getByRole('dialog')).toHaveCount(0);

  // Whoever wrote it takes one away.
  await gotoOK(p,url);await expect(p.locator('[data-review-own-photo="approved"]')).toHaveCount(2,{timeout:45000});
  await p.getByRole('button',{name:'Quitar la foto 1'}).click();await shot(p,'8-quitar');await p.locator('[data-review-photo-remove]').click();
  await expect(p.locator('[data-review-own-photo]')).toHaveCount(1);await expect(p.locator('[data-review-photo-list="1"]')).toBeVisible();
  await gotoOK(guest,url);await expect(guest.locator('[data-review-photo-list="1"]')).toBeVisible({timeout:45000});
  // A hidden review takes its photos with it, also by their own address.
  const left=(await db.from('review_photos').select('id,reviews!inner(professional_id)').eq('reviews.professional_id',pro.professionalId!).eq('status','approved').throwOnError()).data!;
  await db.from('reviews').update({moderation_status:'hidden'}).eq('professional_id',pro.professionalId!).throwOnError();
  expect((await g!.request.get(file(left[0]!.id),{headers:{'cache-control':'no-cache'}})).status()).toBe(404);
  // English.
  await db.from('reviews').update({moderation_status:'published'}).eq('professional_id',pro.professionalId!).throwOnError();
  await gotoOK(p,`/en${url}`);await expect(p.locator('[data-review-own-photo]')).toHaveCount(1,{timeout:45000});
  await expect(p.locator('[data-review-photos]')).toContainText('Up to 5 photos.');await p.locator('[data-review-photos]').scrollIntoViewIfNeeded();await arrived(p.locator('[data-review-own-photos]'));await shot(p,'9-ingles');
  expect(errors()).toEqual([]);
 }finally{for(const x of contexts)await x.close();for(const account of [client,staff,pro])await cleanupDisposableAccount(account);}
});
