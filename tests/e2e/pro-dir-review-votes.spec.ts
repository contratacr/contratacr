import {test,expect,type Page} from 'playwright/test';
import {readFileSync} from 'node:fs';
import {collectPageErrors,expectNoHorizontalOverflow,gotoOK,elegir,esperarElegido} from './helpers';
import {local,login,origin} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {openPlaceTab,dirDb,hideSeededPlaces,label,postJson,seedPlace,uid} from './pro-dir-fixture';

// Yelp parity Y12 + Y13 (migration 604, LOCAL Pro with the directory ON): «Útil» votes and review sorting, in the SAME
// components on a directory place (/negocios/<slug>, Reseñas tab) and on a professional profile (Reseñas tab).
// Sort: "Más recientes" (default, unchanged order), "Mejor calificadas", "Peor calificadas", "Más útiles". One vote per
// signed-in person per review, toggled on/off and kept across reloads; never on one's own review (403 vote_own);
// signed out the button leads to sign in. Owner of /api/lugar/[slug]/resenas/votos and /api/reviews/votos.
test.afterEach(()=>hideSeededPlaces());
// 2026-12-11 (owner 2026-12-10 «demasiada cosa», testing-notes «Reseñas … Se ocultaron ordenar, buscar en reseñas, filtro
// por estrellas, «Útil» y las reacciones (REVIEW_EXTRAS)»): with the switch off, the pages show no sort and no «Útil»
// button, and these tests check that plus the vote and sort APIs, which stay. With it back on, the full UI flow runs.
const EXTRAS=/export const REVIEW_EXTRAS = true\b/.test(readFileSync('src/components/professionals/review-section.tsx','utf8'));

const order=(page:Page)=>page.locator('[data-review-list] [data-review-helpful]').evaluateAll(els=>els.map(e=>e.getAttribute('data-review-helpful')??''));
const button=(page:Page,id:string)=>page.locator(`[data-review-list] [data-review-helpful="${id}"]`);
async function sortBy(page:Page,value:'recientes'|'mejor'|'peor'|'utiles',expected:string[]){
 await elegir(page.locator('[data-review-sort] select'),value);
 await expect.poll(()=>order(page),{timeout:20000}).toEqual(expected);
}
async function expectSortLabels(page:Page,en:boolean){
 const t=(es:string,english:string)=>en?english:es;
 await expect(page.locator('[data-review-sort]')).toContainText(t('Ordenar reseñas','Sort reviews'));
 await expect(page.locator('[data-review-sort] option')).toHaveText(en?['Most recent','Highest rated','Lowest rated','Most helpful']:['Más recientes','Mejor calificadas','Peor calificadas','Más útiles']);
 await esperarElegido(page.locator('[data-review-sort] select'),'recientes');
}
const randomIp=()=>`10.${Math.floor(Math.random()*250)}.${Math.floor(Math.random()*250)}.${Math.floor(Math.random()*250)}`;

for(const language of ['es','en'] as const)test(`Y12/Y13: place reviews sort and «Útil» votes [${language}]`,async({page,context,browser},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 const en=language==='en',prefix=en?'/en':'',db=dirDb(),tag=label(),slug=`soda-votos-${tag}`;
 await seedPlace(db,{slug,vertical:'restaurant',name:`Soda Votos ${tag}`,phone:'+506 2244 0031'});
 await context.setExtraHTTPHeaders({'x-forwarded-for':randomIp()});
 const errors=collectPageErrors(page);
 let voter:DisposableAccount|undefined;
 try{
  voter=await createDisposableAccount({prefix:'dir-vote'});
  const submit=async(actor:string,rating:number,comment:string,authorName:string)=>{
   const r=await db.rpc('dir_review_submit',{p_actor:actor,p_input:{actionId:uid(),reviewId:uid(),slug,revision:0,rating,comment,authorName}});
   expect(r.error).toBeNull();return (r.data as {reviewId:string}).reviewId;
  };
  // Oldest → newest: best (5), worst (2), the voter's own (4).
  const best=await submit(uid(),5,'Excelente servicio y comida caliente.','Laura Gómez');
  const worst=await submit(uid(),2,'La espera fue demasiado larga.','Pablo Rojas');
  const own=await submit(voter.id,4,'Buen lugar para almorzar.','Cuenta Votante');
  await login(context,voter);
  await gotoOK(page,`${prefix}/negocios/${slug}`);await openPlaceTab(page,'reviews');
  if(!EXTRAS){
   // Newest first, as in production; no sort control, no «Útil».
   await expect.poll(()=>page.locator('[data-review-list] [data-place-review]').evaluateAll(els=>els.map(e=>e.getAttribute('data-place-review'))),{timeout:45000}).toEqual([own,worst,best]);
   await expect(page.locator('[data-review-sort], [data-review-helpful], [data-review-actions]')).toHaveCount(0);
   await expectNoHorizontalOverflow(page);
   const mine=await postJson(context,`/api/lugar/${slug}/resenas/votos`,{reviewId:own,helpful:true});
   expect([mine.status,mine.body?.reason]).toEqual([403,'vote_own']);
   const vote=await postJson(context,`/api/lugar/${slug}/resenas/votos`,{reviewId:worst,helpful:true});
   expect([vote.status,vote.body?.helpful,vote.body?.votedByMe]).toEqual([200,1,true]);
   const again=await postJson(context,`/api/lugar/${slug}/resenas/votos`,{reviewId:worst,helpful:true});
   expect([again.status,again.body?.helpful,again.body?.votedByMe]).toEqual([200,1,true]);
   const off=await postJson(context,`/api/lugar/${slug}/resenas/votos`,{reviewId:worst,helpful:false});
   expect([off.status,off.body?.helpful,off.body?.votedByMe]).toEqual([200,0,false]);
   expect((await db.from('dir_review_helpful_votes').select('active').eq('review_id',worst)).data).toEqual([{active:false}]);
   for(const orden of ['recientes','mejor','peor','utiles'])expect((await context.request.get(`${origin}/api/lugar/${slug}/resenas?orden=${orden}`)).status(),orden).toBe(200);
   expect((await postJson(context,`/api/lugar/${slug}/resenas/votos`,{reviewId:'x',helpful:true})).status).toBe(400);
   expect((await context.request.get(`${origin}/api/lugar/${slug}/resenas?orden=otro`)).status()).toBe(400);
   const guest=await browser.newContext({baseURL:origin});
   try{const anon=await postJson(guest,`/api/lugar/${slug}/resenas/votos`,{reviewId:best,helpful:true});expect([anon.status,anon.body?.reason]).toEqual([401,'vote_login']);}
   finally{await guest.close();}
   expect(errors()).toEqual([]);
   return;
  }
  await expect(page.locator('[data-review-list] [data-review-helpful][data-ready]')).toHaveCount(3,{timeout:45000});
  await expectSortLabels(page,en);
  expect(await order(page)).toEqual([own,worst,best]);
  await sortBy(page,'mejor',[best,own,worst]);
  await sortBy(page,'peor',[worst,own,best]);
  // Own review: the button is shown but not clickable, and the API refuses.
  await expect(button(page,own)).toBeDisabled();
  const mine=await postJson(context,`/api/lugar/${slug}/resenas/votos`,{reviewId:own,helpful:true});
  expect([mine.status,mine.body?.reason]).toEqual([403,'vote_own']);
  // Vote, kept across a reload; vote again is idempotent; unvote, kept across a reload.
  await button(page,worst).click();
  await expect(button(page,worst)).toHaveAttribute('aria-pressed','true');await expect(button(page,worst)).toHaveAttribute('data-helpful-count','1');
  const again=await postJson(context,`/api/lugar/${slug}/resenas/votos`,{reviewId:worst,helpful:true});
  expect([again.status,again.body?.helpful,again.body?.votedByMe]).toEqual([200,1,true]);
  await page.reload();await openPlaceTab(page,'reviews');
  await expect(button(page,worst)).toHaveAttribute('data-helpful-count','1',{timeout:45000});await expect(button(page,worst)).toHaveAttribute('aria-pressed','true');
  await sortBy(page,'utiles',[worst,own,best]);
  await expectNoHorizontalOverflow(page);
  await button(page,worst).click();
  await expect(button(page,worst)).toHaveAttribute('aria-pressed','false');await expect(button(page,worst)).toHaveAttribute('data-helpful-count','0');
  await page.reload();await openPlaceTab(page,'reviews');
  await expect(button(page,worst)).toHaveAttribute('data-helpful-count','0',{timeout:45000});await expect(button(page,worst)).toHaveAttribute('aria-pressed','false');
  await sortBy(page,'recientes',[own,worst,best]);
  expect((await db.from('dir_review_helpful_votes').select('active').eq('review_id',worst)).data).toEqual([{active:false}]);
  // Bad input.
  expect((await postJson(context,`/api/lugar/${slug}/resenas/votos`,{reviewId:'x',helpful:true})).status).toBe(400);
  expect((await context.request.get(`${origin}/api/lugar/${slug}/resenas?orden=otro`)).status()).toBe(400);
  // Signed out: the button leads to sign in; the API answers 401.
  const guest=await browser.newContext({baseURL:origin});const g=await guest.newPage();
  try{
   await gotoOK(g,`${prefix}/negocios/${slug}`);await openPlaceTab(g,'reviews');
   await expect(g.locator(`[data-review-list] [data-review-helpful="${best}"][data-ready]`)).toBeVisible({timeout:45000});
   await button(g,best).click();
   await expect(g).toHaveURL(/\/login\?redirect=/,{timeout:30000});
   const anon=await postJson(guest,`/api/lugar/${slug}/resenas/votos`,{reviewId:best,helpful:true});
   expect([anon.status,anon.body?.reason]).toEqual([401,'vote_login']);
  }finally{await guest.close();}
  expect(errors()).toEqual([]);
 }finally{await cleanupDisposableAccount(voter);}
});

for(const language of ['es','en'] as const)test(`Y12/Y13: professional profile reviews sort and «Útil» votes [${language}]`,async({page,context,browser},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 const en=language==='en',prefix=en?'/en':'',db=dirDb();
 await context.setExtraHTTPHeaders({'x-forwarded-for':randomIp()});
 const errors=collectPageErrors(page);
 let owner:DisposableAccount|undefined,voter:DisposableAccount|undefined;
 try{
  // A real public professional (the same helper as pro-work-hours.spec.ts: professional row, public and discoverable);
  // reviews are seeded BEFORE the first visit (the profile is cached).
  owner=await createDisposableAccount({prefix:'pro-vote-owner',professional:true,publicDiscoverable:true});voter=await createDisposableAccount({prefix:'pro-vote-voter'});
  await db.from('professionals').update({business_name:'Prueba de votos '+owner.id.slice(0,8),oculto_del_buscador:false}).eq('id',owner.professionalId!).throwOnError();
  const slug=(await db.from('professionals').select('slug').eq('id',owner.professionalId!).single().throwOnError()).data!.slug as string;
  const pro={data:{id:owner.professionalId!}};
  const day=(n:number)=>new Date(Date.now()-n*86400000).toISOString();
  const insert=async(row:Record<string,unknown>)=>(await db.from('reviews').insert({professional_id:pro.data!.id,moderation_status:'published',...row}).select('id').single().throwOnError()).data!.id as string;
  const best=await insert({client_id:null,rating:5,comment:'Excelente trabajo y muy puntual.',client_name_snapshot:'Laura Gómez',created_at:day(3)});
  const worst=await insert({client_id:null,rating:1.5,comment:'No terminó a tiempo.',client_name_snapshot:'Pablo Rojas',created_at:day(1)});
  const own=await insert({client_id:voter.id,rating:4,comment:'Buen trabajo en general.',created_at:day(2)});
  await login(context,voter);
  await gotoOK(page,`${prefix}/profesionales/${slug}?tab=resenas`);
  if(!EXTRAS){
   const list=page.locator('[data-review-list]');
   for(const c of ['Excelente trabajo y muy puntual.','No terminó a tiempo.','Buen trabajo en general.'])await expect(list.getByText(c,{exact:true})).toBeVisible({timeout:45000});
   await expect(page.locator('[data-review-sort], [data-review-helpful]')).toHaveCount(0);
   await expectNoHorizontalOverflow(page);
   const mine=await postJson(context,'/api/reviews/votos',{reviewId:own,helpful:true});
   expect([mine.status,mine.body?.reason]).toEqual([403,'vote_own']);
   expect((await postJson(context,'/api/reviews/votos',{reviewId:worst,helpful:true})).status).toBe(200);
   expect((await postJson(context,'/api/reviews/votos',{reviewId:worst,helpful:false})).status).toBe(200);
   const oc=await browser.newContext({baseURL:origin});
   try{await login(oc,owner);const self=await postJson(oc,'/api/reviews/votos',{reviewId:best,helpful:true});expect([self.status,self.body?.reason]).toEqual([403,'vote_self']);}
   finally{await oc.close();}
   const guest=await browser.newContext({baseURL:origin});
   try{const anon=await postJson(guest,'/api/reviews/votos',{reviewId:best,helpful:true});expect([anon.status,anon.body?.reason]).toEqual([401,'vote_login']);}
   finally{await guest.close();}
   expect(errors()).toEqual([]);
   return;
  }
  await expect(page.locator('[data-review-list] [data-review-helpful][data-ready]')).toHaveCount(3,{timeout:45000});
  await expectSortLabels(page,en);
  // "Más recientes" keeps the list exactly as the profile loads it.
  const initial=await order(page);expect([...initial].sort()).toEqual([best,worst,own].sort());
  await sortBy(page,'mejor',[best,own,worst]);
  await sortBy(page,'peor',[worst,own,best]);
  await expect(button(page,own)).toBeDisabled();
  const mine=await postJson(context,'/api/reviews/votos',{reviewId:own,helpful:true});
  expect([mine.status,mine.body?.reason]).toEqual([403,'vote_own']);
  await button(page,worst).click();
  await expect(button(page,worst)).toHaveAttribute('aria-pressed','true');await expect(button(page,worst)).toHaveAttribute('data-helpful-count','1');
  await page.reload();
  await expect(button(page,worst)).toHaveAttribute('data-helpful-count','1',{timeout:45000});await expect(button(page,worst)).toHaveAttribute('aria-pressed','true');
  // Ties: newest first (own is 2 days old, best 3).
  await sortBy(page,'utiles',[worst,own,best]);
  await expectNoHorizontalOverflow(page);
  await button(page,worst).click();
  await expect(button(page,worst)).toHaveAttribute('aria-pressed','false');await expect(button(page,worst)).toHaveAttribute('data-helpful-count','0');
  await page.reload();
  await expect(button(page,worst)).toHaveAttribute('data-helpful-count','0',{timeout:45000});await expect(button(page,worst)).toHaveAttribute('aria-pressed','false');
  await sortBy(page,'mejor',[best,own,worst]);await sortBy(page,'recientes',initial);
  // The professional cannot vote on reviews of their own profile.
  const oc=await browser.newContext({baseURL:origin});
  try{await login(oc,owner);const self=await postJson(oc,'/api/reviews/votos',{reviewId:best,helpful:true});expect([self.status,self.body?.reason]).toEqual([403,'vote_self']);}
  finally{await oc.close();}
  // Signed out: the button leads to sign in; the API answers 401.
  const guest=await browser.newContext({baseURL:origin});const g=await guest.newPage();
  try{
   await gotoOK(g,`${prefix}/profesionales/${slug}?tab=resenas`);
   await expect(g.locator(`[data-review-list] [data-review-helpful="${best}"][data-ready]`)).toBeVisible({timeout:45000});
   await button(g,best).click();
   await expect(g).toHaveURL(/\/login\?redirect=/,{timeout:30000});
   const anon=await postJson(guest,'/api/reviews/votos',{reviewId:best,helpful:true});
   expect([anon.status,anon.body?.reason]).toEqual([401,'vote_login']);
  }finally{await guest.close();}
  expect(errors()).toEqual([]);
 }finally{await cleanupDisposableAccount(voter);await cleanupDisposableAccount(owner);}
});
