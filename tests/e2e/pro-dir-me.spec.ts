import {test,expect} from 'playwright/test';
import {collectPageErrors,expectNoHorizontalOverflow,gotoOK} from './helpers';
import {local,login,origin} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {dirDb,hideSeededPlaces,label,postJson,seedPlace,uid} from './pro-dir-fixture';
import {registerMeListsTests} from './me-lists-suite';

// Yelp parity Y19: «Yo» with the directory ON (Pro Local Regression). The shared Me/lists cases (me-lists-suite.ts, also
// registered by directory-app-me-lists.spec.ts) plus «Mis reseñas»: the person's own published reviews, newest first,
// with the place link, stars, "editada" and "el negocio respondió"; empty state for a new account. ES/EN.
registerMeListsTests();
test.afterEach(()=>hideSeededPlaces());

for(const language of ['es','en'] as const)test(`Yo: Mis reseñas lists my own reviews [${language}]`,async({page,context},info)=>{
 test.setTimeout(180000);local(info.project.use.baseURL);
 const en=language==='en',t=(es:string,english:string)=>en?english:es,prefix=en?'/en':'',db=dirDb(),tag=label();
 const a=`soda-mis-resenas-a-${tag}`,b=`soda-mis-resenas-b-${tag}`;
 await seedPlace(db,{slug:a,vertical:'restaurant',name:`Soda Mis Reseñas A ${tag}`});
 await seedPlace(db,{slug:b,vertical:'restaurant',name:`Soda Mis Reseñas B ${tag}`});
 const errors=collectPageErrors(page);let user:DisposableAccount|undefined;
 try{
  user=await createDisposableAccount({prefix:'dir-me-reviews'});await login(context,user);
  await gotoOK(page,`${prefix}/yo`);
  await expect(page.locator('[data-me-reviews-empty]')).toContainText(t('Todavía no ha reseñado ningún negocio','You have not reviewed any business yet'));
  const r1=await postJson(context,`/api/lugar/${a}/resenas`,{actionId:uid(),rating:4,comment:t('Buen café y atención amable.','Good coffee and friendly service.')});expect(r1.status,JSON.stringify(r1.body)).toBe(200);
  const r2=await postJson(context,`/api/lugar/${b}/resenas`,{actionId:uid(),rating:2.5,comment:t('La espera fue muy larga.','The wait was very long.')});expect(r2.status,JSON.stringify(r2.body)).toBe(200);
  await page.reload();
  const list=page.locator('[data-me-reviews="2"]');await expect(list).toBeVisible();
  const rows=list.locator('[data-me-review]');await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText(`Soda Mis Reseñas B ${tag}`);await expect(rows.first()).toContainText('2.5 ★');
  await expect(rows.nth(1)).toContainText(t('Buen café y atención amable.','Good coffee and friendly service.'));
  await expect(rows.first().getByRole('link')).toHaveAttribute('href',`${prefix}/negocios/${b}#resenas`);
  await expectNoHorizontalOverflow(page);
  expect(errors()).toEqual([]);void origin;
 }finally{await cleanupDisposableAccount(user);}
});
