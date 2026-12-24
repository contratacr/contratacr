import {test,expect,type BrowserContext} from 'playwright/test';
import {collectPageErrors,expectNoHorizontalOverflow,gotoOK,waitForInteractivePage} from './helpers';
import {local,login,origin} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {openPlaceTab,claimByEmail,dirDb,hideSeededPlaces,label,postJson,seedPlace,uid} from './pro-dir-fixture';

// Yelp parity Y20/Y21/Y33 (migration 581): a signed-in person writes to a claimed business and asks for a quote that
// also goes to another business THEY tick (same section, nearest first, none ticked by default, an unclaimed place is
// never offered); each business sees only its own conversation in «Mi negocio › Mensajes» and replies; the person reads
// it in the single «Mensajes» inbox (2026-12-11); the business writes once in private to the author of a review. Notices in the app and on the phone. Idempotent sends, links and offensive text refused, strangers refused. Owner of /dashboard/negocio/
// mensajes, /mis-mensajes, /api/lugar/[slug]/mensajes, /api/mis-mensajes and /api/negocio/mensajes.
test.afterEach(()=>hideSeededPlaces());

async function noticeFor(db:ReturnType<typeof dirDb>,userId:string,type:string,count:number){
 const n=(await db.from('notifications').select('id,data').eq('user_id',userId).eq('type',type).order('created_at')).data??[];
 expect(n.length,`${type} for ${userId}`).toBe(count);
 for(const row of n){
  expect((row.data as {push_suppressed?:boolean}).push_suppressed).toBeUndefined();
  expect((await db.from('notification_push_outbox').select('status').eq('notification_id',row.id)).data?.map(r=>r.status)).toEqual(['pending']);
 }
 return n.map(r=>r.data as {link:string;thread_id:string});
}

for(const language of ['es','en'] as const)test(`messages and quote requests between people and businesses, private review message [${language}]`,async({page,context,browser},info)=>{
 test.setTimeout(300000);local(info.project.use.baseURL);
 const en=language==='en',t=(es:string,english:string)=>en?english:es,prefix=en?'/en':'',db=dirDb(),tag=label();
 const a=`soda-mensajes-a-${tag}`,b=`soda-mensajes-b-${tag}`,c=`soda-mensajes-c-${tag}`;
 // Far from the shared default point, B right next to A; C is not claimed.
 await seedPlace(db,{slug:a,vertical:'restaurant',name:`Soda Mensajes A ${tag}`,lat:10.31,lng:-85.2});
 await seedPlace(db,{slug:b,vertical:'restaurant',name:`Soda Mensajes B ${tag}`,lat:10.3105,lng:-85.2});
 await seedPlace(db,{slug:c,vertical:'restaurant',name:`Soda Mensajes C ${tag}`,lat:10.3101,lng:-85.2});
 const errors=collectPageErrors(page);
 let ownerA:DisposableAccount|undefined,ownerB:DisposableAccount|undefined,customer:DisposableAccount|undefined;
 const contexts:BrowserContext[]=[];
 try{
  ownerA=await createDisposableAccount({prefix:'dir-msg-owner-a'});await login(context,ownerA);await claimByEmail(context,a);
  ownerB=await createDisposableAccount({prefix:'dir-msg-owner-b'});const bc=await browser.newContext({baseURL:origin});contexts.push(bc);await login(bc,ownerB);await claimByEmail(bc,b);
  customer=await createDisposableAccount({prefix:'dir-msg-customer'});const cc=await browser.newContext({baseURL:origin});contexts.push(cc);await login(cc,customer);
  const cp=await cc.newPage();const cpErrors=collectPageErrors(cp);

  // Signed out: only the sign-in row.
  {const guest=await browser.newContext({baseURL:origin});const g=await guest.newPage();await gotoOK(g,`${prefix}/negocios/${a}`);await openPlaceTab(g,'info');
   await expect(g.locator('[data-place-message-login]')).toBeVisible();await guest.close();}
  // An unclaimed place shows no message box and refuses messages.
  await gotoOK(cp,`${prefix}/negocios/${c}`);await openPlaceTab(cp,'info');await expect(cp.locator('[data-place-message-box]')).toHaveCount(0);
  expect((await postJson(cc,`/api/lugar/${c}/mensajes`,{actionId:uid(),kind:'message',body:'Hola'})).status).toBe(404);

  // Quote request from A's page, also sent to B (ticked by the person); C is not offered.
  await gotoOK(cp,`${prefix}/negocios/${a}`);await openPlaceTab(cp,'info');
  const box=cp.locator('[data-place-message-box]');await expect(box).toBeVisible();
  await box.locator('[data-place-message-start="quote"]').click();
  const form=box.locator('[data-place-message-form="quote"]');
  await expect(form.locator(`[data-place-quote-candidate="${b}"]`)).toBeVisible({timeout:30000});
  await expect(form.locator(`[data-place-quote-candidate="${c}"]`)).toHaveCount(0);
  await expect(form.locator(`[data-place-quote-candidate="${b}"]`)).not.toBeChecked();
  await form.getByLabel(t('¿Qué necesita?','What do you need?')).fill(t('Almuerzo para 25 personas','Lunch for 25 people'));
  await form.getByLabel(t('Detalles (cantidad, fecha, lugar)','Details (quantity, date, place)')).fill(t('El viernes a mediodía, casados variados.','Friday at noon, assorted casados.'));
  await form.locator(`[data-place-quote-candidate="${b}"]`).check();
  await form.getByRole('button',{name:t('Enviar a 2 negocios','Send to 2 businesses')}).click();
  await expect(box.locator('[data-place-message-sent="2"]')).toBeVisible();
  await expectNoHorizontalOverflow(cp);
  const quotes=(await db.from('dir_place_threads').select('id,place_id,request_group,kind').eq('customer_id',customer.id).eq('kind','quote')).data!;
  expect(quotes.length).toBe(2);expect(new Set(quotes.map(q=>q.request_group)).size).toBe(1);
  const noticeA=await noticeFor(db,ownerA.id,'dir_quote_received',1),noticeB=await noticeFor(db,ownerB.id,'dir_quote_received',1);
  expect(noticeA[0]!.thread_id).not.toBe(noticeB[0]!.thread_id);

  // A plain message to A; the same action again is a replay, not a second message.
  const actionId=uid(),msg={actionId,kind:'message',body:t('¿Abren el domingo?','Are you open on Sunday?')};
  const first=await postJson(cc,`/api/lugar/${a}/mensajes`,msg);expect(first.status,JSON.stringify(first.body)).toBe(200);
  const again=await postJson(cc,`/api/lugar/${a}/mensajes`,msg);expect(again.body?.replayed).toBe(true);
  const threadId=(first.body!.threads as {threadId:string}[])[0]!.threadId;
  expect((await db.from('dir_place_thread_messages').select('id').eq('thread_id',threadId)).data!.length).toBe(1);
  expect((await postJson(cc,`/api/lugar/${a}/mensajes`,{actionId:uid(),kind:'message',body:'Vea www.ejemplo.com'})).status).toBe(400);
  expect((await postJson(cc,`/api/lugar/${a}/mensajes`,{actionId:uid(),kind:'message',body:'Son unos idiotas'})).status).toBe(422);
  expect((await postJson(cc,`/api/lugar/${a}/mensajes`,{actionId:uid(),kind:'message',body:'Hola',alsoSlugs:[b]})).status).toBe(400);
  expect((await postJson(cc,`/api/lugar/${a}/mensajes`,{actionId:uid(),kind:'quote',subject:'Pastel',body:'Para 10',alsoSlugs:[c]})).status).toBe(400);
  // The business cannot write to itself.
  expect((await postJson(context,`/api/lugar/${a}/mensajes`,{actionId:uid(),kind:'message',body:'Hola'})).status).toBe(403);

  // Owner A: two conversations (quote + message); opens the message from the notice link and replies.
  const linkA=(await noticeFor(db,ownerA.id,'dir_message_received',1))[0]!.link;
  expect(linkA).toBe(`/dashboard/negocio/mensajes?conversacion=${threadId}`);
  // While the list is on its way: rows with the shape of the list, never a loose «Cargando...».
  let releaseList=()=>{};const heldList=new Promise<void>(done=>{releaseList=done;});
  await page.route('**/api/negocio/mensajes?placeId=*',async route=>{await heldList;await route.continue().catch(()=>{});});
  try{
   await gotoOK(page,`${prefix}/dashboard/negocio/mensajes?lugar=${a}`);
   const waiting=page.locator('[data-place-threads="loading"]');await expect(waiting).toBeVisible({timeout:30000});
   await expect(waiting.locator('.ccr-skeleton-shimmer').first()).toBeVisible();
   await expect(waiting.getByText(/^(Cargando|Loading)\.\.\.$/)).toHaveCount(0);
  }finally{releaseList();}
  await expect(page.locator('[data-place-threads="2"]')).toBeVisible({timeout:30000});
  await gotoOK(page,`${prefix}${linkA}`);
  const thread=page.locator(`[data-place-thread="${threadId}"][data-place-thread-side="business"]`);await expect(thread).toBeVisible({timeout:30000});
  await expect(thread.locator('[data-place-message="customer"]')).toContainText(t('¿Abren el domingo?','Are you open on Sunday?'));
  await thread.getByLabel(t('Su respuesta','Your reply')).fill(t('Sí, de 8:00 a 14:00.','Yes, from 8:00 to 14:00.'));
  await thread.getByRole('button',{name:t('Enviar','Send')}).click();
  await expect(thread.locator('[data-place-message="business"]')).toContainText(t('de 8:00 a 14:00','from 8:00 to 14:00'));
  await expectNoHorizontalOverflow(page);
  // Owner B sees only its own quote and cannot open A's conversation.
  {const r=await bc.request.get(`/api/negocio/mensajes?placeId=${quotes.find(q=>q.id===noticeB[0]!.thread_id)!.place_id}`);expect(r.status()).toBe(200);
   expect(((await r.json()).threads as unknown[]).length).toBe(1);}
  expect((await bc.request.get(`/api/mis-mensajes?conversacion=${threadId}`)).status()).toBe(403);
  expect((await postJson(bc,'/api/mis-mensajes',{actionId:uid(),threadId,body:'Hola'})).status).toBe(403);

  // The customer reads the reply and answers. 2026-12-11 (testing-notes «Un solo «Mensajes»»): business conversations live in
  // the single inbox /mensajes, mixed with the chats; the notice link /mis-mensajes?conversacion=<id> lands there on the
  // same conversation; opening one replaces the address (no history step) and «← Mensajes» returns to the list.
  const linkC=(await noticeFor(db,customer.id,'dir_message_received',1))[0]!.link;expect(linkC).toBe(`/mis-mensajes?conversacion=${threadId}`);
  await gotoOK(cp,`${prefix}/mensajes`);
  const rows=cp.locator('[data-place-inbox-row]').filter({visible:true});
  await expect(rows).toHaveCount(3,{timeout:30000});
  const rowC=cp.locator(`[data-place-inbox-row="${threadId}"]`);
  await expect(rowC).toHaveAttribute('data-unread','true');
  await rowC.click();
  await expect(cp).toHaveURL(new RegExp(`/mensajes\\?conversacion=${threadId}$`));
  const mine=cp.locator(`[data-place-inbox-thread] [data-place-thread="${threadId}"][data-place-thread-side="customer"]`);await expect(mine).toBeVisible({timeout:30000});
  await expect(mine.locator('[data-place-message="business"]')).toContainText(t('de 8:00 a 14:00','from 8:00 to 14:00'));
  await mine.getByLabel(t('Su respuesta','Your reply')).fill(t('Perfecto, gracias.','Great, thanks.'));
  await mine.getByRole('button',{name:t('Enviar','Send')}).click();
  await expect(mine.locator('[data-place-message="customer"]')).toHaveCount(2);
  // «← Mensajes» back to the list; the conversation is read.
  await mine.locator('[data-place-thread-back]').click();
  await expect(rowC).toBeVisible();
  await expect(rowC).not.toHaveAttribute('data-unread','true');
  await expectNoHorizontalOverflow(cp);
  // The old notice link opens the same conversation inside /mensajes.
  await gotoOK(cp,`${prefix}${linkC}`);
  await expect(cp).toHaveURL(new RegExp(`/mensajes\\?conversacion=${threadId}$`));
  await expect(cp.locator(`[data-place-inbox-thread] [data-place-thread="${threadId}"]`)).toBeVisible({timeout:30000});
  // One notice per conversation (migration 806): the new message replaces the one already read.
  await noticeFor(db,ownerA.id,'dir_message_received',1);

  // Private message to the author of a review, once until they answer.
  const rv=await postJson(cc,`/api/lugar/${a}/resenas`,{actionId:uid(),rating:3,comment:t('La comida bien, la atención lenta.','Food was fine, service was slow.')});
  expect(rv.status,JSON.stringify(rv.body)).toBe(200);const reviewId=rv.body!.reviewId as string;
  await gotoOK(page,`${prefix}/dashboard/negocio/resenas?lugar=${a}`);
  await waitForInteractivePage(page);
  const pm=page.locator(`[data-business-review="${reviewId}"] [data-reviewer-message="${reviewId}"]`);await expect(pm).toBeVisible({timeout:30000});
  await pm.getByRole('button',{name:t('Escribir en privado','Write privately')}).click();
  await pm.getByLabel(t('Mensaje privado a quien escribió la reseña (no se publica)','Private message to the reviewer (not published)')).fill(t('Gracias por su reseña. Le invitamos un café en su próxima visita.','Thank you for your review. Coffee is on us on your next visit.'));
  await pm.getByRole('button',{name:t('Enviar mensaje privado','Send private message')}).click();
  await expect(page.locator('[data-reviewer-message-sent]')).toBeVisible();
  const second=await postJson(context,'/api/negocio/mensajes',{actionId:uid(),reviewId,body:'Otro mensaje'});
  expect([second.status,second.body?.reason]).toEqual([409,'message_wait']);
  const reviewThread=(await db.from('dir_place_threads').select('id,kind,created_by').eq('review_id',reviewId).single()).data!;
  expect([reviewThread.kind,reviewThread.created_by]).toEqual(['review','business']);
  expect((await postJson(bc,'/api/negocio/mensajes',{actionId:uid(),reviewId,body:'No soy el negocio'})).status).toBe(403);
  await gotoOK(cp,`${prefix}/mensajes?conversacion=${reviewThread.id}`);
  await expect(cp.locator(`[data-place-inbox-thread] [data-place-thread="${reviewThread.id}"] [data-place-thread-review]`)).toContainText(t('la atención lenta','service was slow'));

  // Signed out, the old «Mis mensajes» address (now /mensajes) goes to sign in; the API answers 401.
  {const guest=await browser.newContext({baseURL:origin});const g=await guest.newPage();await g.goto(`${prefix}/mis-mensajes`);await expect(g).toHaveURL(/\/login\?redirect=/);
   expect((await guest.request.get('/api/mis-mensajes')).status()).toBe(401);await guest.close();}
  expect(errors()).toEqual([]);expect(cpErrors()).toEqual([]);
 }finally{
  for(const x of contexts)await x.close().catch(()=>{});
  for(const x of [customer,ownerB,ownerA])await cleanupDisposableAccount(x);
 }
});
