import {test,expect,type Page} from 'playwright/test';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {origin,local,login,ownerFixture} from './pro-round2-fixture';
import {directoryActiveTab} from '../../src/components/mobile/directory-tabs-model';

// Herramientas (owner, 2026-11-27): signed out, /herramientas is the public page; signed in it is the «Herramientas»
// section of «Mi panel» (/dashboard/profesional?tab=tools[&grupo=]). Group screens have no second header on phones: the
// bar itself reads «← <group>» and goes back to the list. Phone width 390 px, no cut text. Loopback only.
const out=process.env.TOOLS_SHOTS_DIR??join(homedir(),'dl','out-tools');
const GROUPS=['sales','work','money','company','free'];
const back=(page:Page)=>page.locator('[data-ccr-section-back], [data-native-back="dashboard-section"]').filter({visible:true}).first();
const barTitle=(page:Page)=>page.locator('[data-ccr-section-title]').filter({visible:true}).first();
const hydrated=(page:Page)=>page.waitForFunction(()=>{try{return (JSON.parse(sessionStorage.getItem('ccr:pila-rutas')??'[]') as string[]).some(r=>r.split('?')[0]===(location.pathname.replace(/\/$/,'')||'/'));}catch{return false;}},null,{timeout:30_000});
const search=(page:Page)=>new URL(page.url()).searchParams;
/** Every row label wraps instead of being cut: no ellipsis, nothing wider than its box. */
async function noCutText(page:Page,scope:string){
 const bad=await page.locator(scope).evaluateAll(nodes=>nodes.flatMap(node=>[...node.querySelectorAll('[data-tools-entry] span, [data-tools-group-tile] span')].filter(el=>{
  const s=getComputedStyle(el);return s.textOverflow==='ellipsis'||el.scrollWidth>el.clientWidth+1||el.getBoundingClientRect().right>window.innerWidth;
 }).map(el=>el.textContent)));
 expect(bad).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
}

test.describe('Herramientas: public page signed out, «Mi panel» section signed in',()=>{
 test.use({viewport:{width:390,height:844},isMobile:true,hasTouch:true,navigationTimeout:120_000});
 test.beforeAll(()=>{mkdirSync(out,{recursive:true});});

 test('signed out: five groups, «← group» bar, back to the list, a tool asks to sign in',async({page,baseURL})=>{
  test.setTimeout(120_000);local(baseURL);
  await page.goto(origin+'/herramientas');
  for(const id of GROUPS)await expect(page.locator(`[data-tools-group-tile="${id}"]`)).toBeVisible();
  await noCutText(page,'main');
  await expect(page.locator('footer').filter({visible:true})).toHaveCount(0);
  await hydrated(page);
  await page.locator('[data-tools-group-tile="sales"]').click();
  await expect(page).toHaveURL(/\/herramientas\?grupo=sales$/);
  await expect(barTitle(page)).toHaveText('Clientes y ventas');
  // No second header on phones: no in-page back link and no repeated heading.
  await expect(page.locator('[data-tools-back]')).toBeHidden();
  await expect(page.locator('[data-tools-group-heading]')).toBeHidden();
  await expect(page.locator('[data-tools-entry]')).toHaveCount(4);
  await noCutText(page,'main');
  await back(page).click();
  await expect(page).toHaveURL(/\/herramientas$/);
  await expect(page.locator('[data-tools-group-tile="sales"]')).toBeVisible();
  // Opened directly, the arrow still lands on the list.
  await page.goto(origin+'/herramientas?grupo=money');await hydrated(page);
  await expect(barTitle(page)).toHaveText('Finanzas');
  await back(page).click();
  await expect(page).toHaveURL(/\/herramientas$/);
  await page.goto(origin+'/herramientas?grupo=sales');
  await page.locator('[data-tools-entry="customers"]').click();
  await expect(page).toHaveURL(/\/login\?/);
  expect(decodeURIComponent(page.url())).toContain('/dashboard/pro?tab=pro_clients');
 });

 // A plain account moves with history.pushState; a Pro member through the Pro navigation (pushProPath / backPro).
 for(const who of ['client','pro member'] as const)test(`signed in (${who}): /herramientas opens the panel section; group → tool → back; CV comes back to its group`,async({page,baseURL,context})=>{
  test.setTimeout(360_000);local(baseURL);
  let actor:DisposableAccount|undefined,cleanup=async()=>{await cleanupDisposableAccount(actor);};
  try{
   if(who==='pro member'){const o=await ownerFixture(context,'tools'+Date.now());actor=o.owner;cleanup=o.cleanup;}
   else{actor=await createDisposableAccount({prefix:'tools-panel'});await login(context,actor);}
   const pro=who==='pro member';
   // Server redirect (replace): the public page never paints and Back does not return to it.
   await page.goto(origin+'/');
   await page.goto(origin+'/herramientas?grupo=work');
   await expect(page).toHaveURL(/\/dashboard\/profesional\?tab=tools&grupo=work$/);
   if(pro){await expect(page.locator('[data-tools-group="work"]')).toBeVisible();await expect(barTitle(page)).toHaveText('Proyectos y trabajo');}
   // A client account has no Pro groups: a Pro group address shows its plain list.
   else{await expect(page.locator('[data-tools-group-tile="free"]')).toBeVisible();await expect(page.locator('[data-tools-group]')).toHaveCount(0);await expect(barTitle(page)).toHaveText('Herramientas');}
   await page.goBack();await expect.poll(()=>new URL(page.url()).pathname).toBe('/');
   await page.goto(origin+'/herramientas?grupo=nada');
   await expect(page).toHaveURL(/\/dashboard\/profesional\?tab=tools$/);
   await expect(page.locator('[data-tools-group-tile="free"]')).toBeVisible();
   // Clients keep only what they can use (CV and letter, like the old list); nothing opens the Pro space.
   await expect(page.locator('[data-tools-group-tile]')).toHaveCount(pro?GROUPS.length:1);
   await expect(barTitle(page)).toHaveText('Herramientas');
   await noCutText(page,'[data-tools-panel]');
   await expect(page.locator('.ccr-dashboard-footer footer').filter({visible:true})).toHaveCount(0);
   await page.screenshot({path:join(out,`panel-herramientas-${pro?'pro':'cliente'}-390.png`),fullPage:true});
   if(pro){
    // Group: own screen, «← group» bar, no second header.
    await page.locator('[data-tools-group-tile="sales"]').click();
    await expect(page).toHaveURL(/tab=tools&grupo=sales$/);
    await expect(barTitle(page)).toHaveText('Clientes y ventas');
    await expect(page.locator('[data-tools-back]')).toBeHidden();
    await expect(page.locator('[data-tools-group-heading]')).toBeHidden();
    await noCutText(page,'[data-tools-panel]');
    await page.screenshot({path:join(out,'panel-herramientas-ventas-390.png'),fullPage:true});
    // Pro tool → the Pro space; Back returns to the group.
    await page.locator('[data-tools-entry="customers"]').click();
    await expect.poll(()=>new URL(page.url()).pathname,{timeout:30_000}).toBe('/dashboard/pro');
    expect(search(page).get('tab')).toBe('pro_clients');
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard\/profesional\?tab=tools&grupo=sales$/);
    await expect(page.locator('[data-tools-group="sales"]')).toBeVisible();
    // A professional keeps Cotizaciones as a panel section: it opens there and its arrow returns to the group.
    await page.locator('[data-tools-entry="quotes"]').click();
    await expect(page).toHaveURL(/\/dashboard\/profesional\?tab=quotes/);
    await back(page).click();
    await expect(page).toHaveURL(/tab=tools&grupo=sales$/);
    await expect(page.locator('[data-tools-group="sales"]')).toBeVisible();
    // The bar's arrow goes back to the list.
    await back(page).click();
    await expect(page).toHaveURL(/\/dashboard\/profesional\?tab=tools$/);
   }
   // Free group → CV (panel section) → arrow → the group, not the list.
   await page.locator('[data-tools-group-tile="free"]').click();
   await expect(barTitle(page)).toHaveText('Búsqueda de empleo');
   if(!pro)expect(await page.locator('[data-tools-panel] a[href*="/dashboard/pro"]').count()).toBe(0);
   await page.screenshot({path:join(out,`panel-herramientas-empleo-${pro?'pro':'cliente'}-390.png`),fullPage:true});
   await page.locator('[data-tools-entry="cv"]').click();
   await expect(page).toHaveURL(/tab=cv/);
   // A new account gets a first CV opened in its editor: the first arrow closes the editor (existing behaviour).
   await back(page).click();
   if(search(page).get('tab')==='cv'){await expect(page.locator('[data-tools-group]')).toHaveCount(0);await back(page).click();}
   await expect(page).toHaveURL(/tab=tools&grupo=free$/);
   await expect(page.locator('[data-tools-group="free"]')).toBeVisible();
   await back(page).click();
   await expect(page).toHaveURL(/tab=tools$/);
   await back(page).click();
   await expect.poll(()=>search(page).get('tab')).not.toBe('tools');
   // Services first (owner 2026-12-02): the drawer Herramientas is the same accordion as the computer menu (Cotizaciones,
   // Crear currículum, Carta de presentación); the Pro tool groups are reached from the account menu above.
   await page.goto(origin+'/');
   await page.getByRole('button',{name:/menú|menu/i}).first().click();
   await page.locator('[data-testid="menu-herramientas"]').filter({visible:true}).first().click();
   await expect(page.locator('.ccr-menu-sub a[href$="/dashboard/profesional?tab=cv"]').filter({visible:true}).first()).toBeVisible();
  }finally{await cleanup();}
 });

 test('signed in: Mis listas and Mis reservas live in «Mi panel»; signed out keeps login / the guest page',async({page,baseURL,context})=>{
  test.setTimeout(360_000);local(baseURL);
  // Signed out: /listas asks to sign in and comes back; /mis-reservas explains the private link.
  await page.goto(origin+'/listas');
  await expect(page).toHaveURL(/\/login\?redirect=%2Flistas/);
  await page.goto(origin+'/mis-reservas');
  await expect(page.locator('[data-my-reservations-guest]')).toBeVisible();
  let actor:DisposableAccount|undefined;
  try{
   actor=await createDisposableAccount({prefix:'lists-panel'});await login(context,actor);
   // Panel menu: a new account has no reservations, so «Mis reservas» is not in the menu (owner 2026-12-11);
   // its old link still opens the section with the empty state that explains what it is for.
   await page.goto(origin+'/dashboard/profesional');
   await expect(page.locator('[data-testid="panel-tab-saved"]').filter({visible:true})).toBeVisible();
   await expect(page.locator('[data-testid="panel-tab-mis_reservas"]').filter({visible:true})).toHaveCount(0);
   await page.goto(origin+'/dashboard/profesional?tab=mis_reservas');
   await expect(page.locator('[data-panel-reservations]').getByText('Reservas de mesa y listas de espera que hizo en restaurantes de ContrataCR.',{exact:true})).toBeVisible();
   await page.goto(origin+'/');
   await page.getByRole('button',{name:/menú|menu/i}).first().click();
   const drawer=page.locator('[data-menu-cortina], [role="dialog"]').filter({visible:true}).first();
   await expect(drawer.getByRole('link',{name:/Mis listas|Mis reservas/})).toHaveCount(0);
   // /listas → Guardados → Mis listas (replace), bar «← Mis listas», arrow back to Guardados.
   await page.goto(origin+'/listas');
   await expect(page).toHaveURL(/\/dashboard\/profesional\?tab=saved&vista=listas$/);
   await expect(page.locator('[data-panel-lists]')).toBeVisible({timeout:30_000});
   await expect(barTitle(page)).toHaveText('Mis listas');
   // Directory on: the bar title wraps, never «…»; the directory bottom bar lights «Mis listas» here and «Yo» elsewhere in the panel.
   expect(await barTitle(page).evaluate(e=>getComputedStyle(e).textOverflow)).not.toBe('ellipsis');
   expect(directoryActiveTab('/dashboard/profesional',[],false,'?tab=saved&vista=listas')).toBe('listas');
   expect(directoryActiveTab('/dashboard/profesional',[],false,'?tab=mis_reservas')).toBe('yo');
   expect(directoryActiveTab('/listas')).toBe('listas');
   await page.screenshot({path:join(out,'panel-mis-listas-390.png'),fullPage:true});
   await back(page).click();
   await expect(page).toHaveURL(/\/dashboard\/profesional\?tab=saved$/);
   // From Guardados the row opens it again and the arrow returns to Guardados (history, not a new entry).
   await page.locator('[data-saved-companies]').click();
   await expect(page).toHaveURL(/tab=saved&vista=listas$/);
   await expect(page.locator('[data-panel-lists]')).toBeVisible({timeout:30_000});
   await back(page).click();
   await expect(page).toHaveURL(/tab=saved$/);
   await expect(page.locator('[data-saved-companies]')).toBeVisible();
   // /mis-reservas → its panel section.
   await page.goto(origin+'/mis-reservas');
   await expect(page).toHaveURL(/\/dashboard\/profesional\?tab=mis_reservas$/);
   await expect(page.locator('[data-panel-reservations][data-my-reservations-empty]')).toBeVisible({timeout:30_000});
   await expect(barTitle(page)).toHaveText('Mis reservas');
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
   await page.screenshot({path:join(out,'panel-mis-reservas-390.png'),fullPage:true});
   const api=await page.request.get(origin+'/api/mis-reservas');expect(api.status()).toBe(200);
   expect(JSON.stringify(await api.json())).not.toMatch(/"id"/);
  }finally{await cleanupDisposableAccount(actor);}
 });

test('desktop 1280: a group keeps its in-page back link and heading; the sidebar row returns to the list',async({page,baseURL,context})=>{
 test.setTimeout(240_000);local(baseURL);await page.setViewportSize({width:1280,height:900});
 let actor:DisposableAccount|undefined;
 try{
  actor=await createDisposableAccount({prefix:'tools-desk'});await login(context,actor);
  await page.goto(origin+'/dashboard/profesional?tab=tools&grupo=free',{timeout:120_000});
  await expect(page.locator('[data-tools-group-heading]')).toHaveText('Búsqueda de empleo');
  await expect(page.locator('[data-tools-back]')).toBeVisible();
  await page.screenshot({path:join(out,'panel-herramientas-empleo-1280.png')});
  await page.getByTestId('panel-tab-tools').filter({visible:true}).click();
  await expect(page).toHaveURL(/tab=tools$/);
  await expect(page.locator('[data-tools-group-tile="free"]')).toBeVisible();
  await page.locator('[data-tools-group-tile="free"]').click();
  await page.locator('[data-tools-back]').click();
  await expect(page).toHaveURL(/tab=tools$/);
 }finally{await cleanupDisposableAccount(actor);}
});
});
