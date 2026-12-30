import {test,expect} from 'playwright/test';
import {apiJson,gotoOK,loginAs,waitForInteractivePage} from './helpers';
import {requestToReview} from './guided-request';
import {canRunSeededRegression,regressionAdminClient} from './seed';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';

test('a client can open project and job publishing but cannot publish offers, nor jobs as a professional, without a professional profile',async({page})=>{
 test.skip(!canRunSeededRegression(),'Requires the isolated test client account');
 const account=await createDisposableAccount({prefix:'publication-access-client'});
 try {
 await loginAs(page,account.email,account.password);
 const admin=regressionAdminClient();
 const {data:profile}=await admin.from('profiles').select('id,role').eq('id',account.id).single();
 expect(profile?.role).toBe('client');
 const {data:professional}=await admin.from('professionals').select('id').eq('profile_id',profile!.id).maybeSingle();
 expect(professional).toBeNull();
 await gotoOK(page,'/publicar-solicitud');await waitForInteractivePage(page);
 await expect(page.locator('#publish-project-title')).toBeVisible();
 await expect(page.locator('#publish-project-title')).toHaveText('Cuéntenos qué necesita');
 await expect(page.locator('#publicar-frase')).toBeVisible();
 // In steps since 2026-12-28 (e7ae5b84): «Publicar solicitud» is the button of the last one.
 await gotoOK(page,'/publicar-solicitud?categoria=plomeria');await waitForInteractivePage(page);
 await requestToReview(page,'Necesito reparar una llave que gotea');
 await expect(page.getByRole('button',{name:/^Publicar solicitud$/}).last()).toBeVisible();
 expect(new URL(page.url()).pathname).toBe('/publicar-solicitud');
 const projects=await apiJson(page,'/api/projects?role=client');
 expect(projects.status).toBe(200);
 for(const [path,body]of [
  ['/api/jobs/posts',{employer_id:profile!.id}],
  ['/api/offers',{professional_id:profile!.id}],
 ] as const) {
  const result=await apiJson(page,path,{method:'POST',body});
  expect(result.status).toBe(403);
 }
 await page.goto('/promociones/publicar');
 await page.waitForURL(/\/registro\/profesional/);
 await expect(page.getByRole("heading",{name:/Ofrecer mis servicios|Create.*professional|Offer my services/i})).toBeVisible();
 await waitForInteractivePage(page);
 // A client publishes jobs too, reviewed by an administrator (migration 775).
 await page.goto('/empleos/publicar');
 await waitForInteractivePage(page);
 expect(new URL(page.url()).pathname).toBe('/empleos/publicar');
 await expect(page.getByRole('heading',{name:/Publicar empleo/i}).filter({visible:true}).first()).toBeVisible();
 // No project/form is submitted: this audit causes no contact notifications.
 } finally {await cleanupDisposableAccount(account);}
});
