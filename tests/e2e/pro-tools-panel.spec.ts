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
const PRO_GROUPS=['sales','work','money','company'];
const back=(page:Page)=>page.locator('[data-ccr-section-back], [data-native-back="dashboard-section"]').filter({visible:true}).first();
const barTitle=(page:Page)=>page.locator('[data-ccr-section-title]').filter({visible:true}).first();
const hydrated=(page:Page)=>page.waitForFunction(()=>{try{return (JSON.parse(sessionStorage.getItem('ccr:pila-rutas')??'[]') as string[]).some(r=>r.split('?')[0]===(location.pathname.replace(/\/$/,'')||'/'));}catch{return false;}},null,{timeout:30_000});
const search=(page:Page)=>new URL(page.url()).searchParams;
/** Every row label wraps instead of being cut: no ellipsis, nothing wider than its box. */
async function noCutText(page:Page,scope:string){
 const bad=await page.locator(scope).evaluateAll(nodes=>nodes.flatMap(node=>[...node.querySelectorAll('[data-tools-entry] span, [data-tools-group-tile] span, [data-tools-pro-row] span')].filter(el=>{
  const s=getComputedStyle(el);return s.textOverflow==='ellipsis'||el.scrollWidth>el.clientWidth+1||el.getBoundingClientRect().right>window.innerWidth;
 }).map(el=>el.textContent)));
 expect(bad).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
}

test.describe('Herramientas: public page signed out, «Mi panel» section signed in',()=>{
 test.use({viewport:{width:390,height:844},isMobile:true,hasTouch:true,navigationTimeout:120_000});
 test.beforeAll(()=>{mkdirSync(out,{recursive:true});});

 // 2026-12-11 («Herramientas: ContrataCR Pro en una sola fila», «Cómo se ofrece Pro», «Herramientas: «Administrar mi
 // negocio» como las demás»): the root is ONE list — the free tools (Cotizaciones, Currículum, Carta) and the row
 // «Administrar mi negocio». That row opens its own screen (?vista=pro) with the entry button and the four Pro groups;
 // a Pro group's arrow returns to that screen. There is no «free» group tile any more.
 test('signed out: free tools and «Administrar mi negocio», its Pro groups, «← group» bar, a tool asks to sign in',async({page,baseURL})=>{
  test.setTimeout(120_000);local(baseURL);
  await page.goto(origin+'/herramientas');
  for(const key of ['quotes-free','cv','letter'])await expect(page.locator(`[data-tools-free] [data-tools-entry="${key}"]`)).toBeVisible();
  const proRow=page.locator('[data-tools-pro-row]');
  await expect(proRow).toHaveText('Administrar mi negocio');
  await expect(page.locator('[data-tools-group-tile]')).toHaveCount(0);
  await noCutText(page,'main');
  await expect(page.locator('footer').filter({visible:true})).toHaveCount(0);
  await hydrated(page);
  await proRow.click();
  await expect(page).toHaveURL(/\/herramientas\?vista=pro$/);
  await expect(barTitle(page)).toHaveText('ContrataCR Pro');
  expect(decodeURIComponent(await page.locator('[data-pro-open]').getAttribute('href')??'')).toMatch(/\/login\?redirect=\/dashboard\/pro$/);
  for(const id of PRO_GROUPS)await expect(page.locator(`[data-tools-group-tile="${id}"]`)).toBeVisible();
  await expect(page.locator('[data-tools-group-tile]')).toHaveCount(PRO_GROUPS.length);
  await noCutText(page,'main');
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
  await expect(page).toHaveURL(/\/herramientas\?vista=pro$/);
  await expect(page.locator('[data-tools-group-tile="sales"]')).toBeVisible();
  await back(page).click();
  await expect(page).toHaveURL(/\/herramientas$/);
  // Opened directly, the arrow lands on the previous screen or, with none, on «ContrataCR Pro» (fallback ?vista=pro).
  await page.goto(origin+'/herramientas?grupo=money');await hydrated(page);
  await expect(barTitle(page)).toHaveText('Finanzas');
  await back(page).click();
  await expect(page).toHaveURL(/\/herramientas(\?vista=pro)?$/);
  await page.goto(origin+'/herramientas?grupo=sales');
  await page.locator('[data-tools-entry="customers"]').click();
  await expect(page).toHaveURL(/\/login\?/);
  expect(decodeURIComponent(page.url())).toContain('/dashboard/pro?tab=pro_clients');
 });

 // A plain account moves with history.pushState; a Pro member through the Pro navigation (pushProPath / backPro).
 for(const who of ['client','pro member'] as const)test(`signed in (${who}): /herramientas opens the panel section; one list, «Administrar mi negocio» enters Pro; CV comes back to the list`,async({page,baseURL,context})=>{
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
   // A client account has no Pro groups: a Pro group address shows its plain list (2026-12-11: the free rows, no tiles).
   else{await expect(page.locator('[data-tools-free] [data-tools-entry="cv"]')).toBeVisible();await expect(page.locator('[data-tools-group]')).toHaveCount(0);await expect(barTitle(page)).toHaveText('Herramientas');}
   await page.goBack();await expect.poll(()=>new URL(page.url()).pathname).toBe('/');
   await page.goto(origin+'/herramientas?grupo=nada');
   await expect(page).toHaveURL(/\/dashboard\/profesional\?tab=tools$/);
   // 2026-12-11 («Herramientas en el panel», «Administrar mi negocio» como las demás): one list — Cotizaciones (only for
   // who offers services), Currículum, Carta and, for professionals, ONE row «Administrar mi negocio» straight into Pro.
   // No group tiles any more. Clients keep only what they can use (CV and letter); nothing opens the Pro space.
   const freeRows=page.locator('[data-tools-free] [data-tools-entry]');
   await expect(freeRows).toHaveCount(pro?3:2);
   for(const key of pro?['quotes-free','cv','letter']:['cv','letter'])await expect(page.locator(`[data-tools-free] [data-tools-entry="${key}"]`)).toBeVisible();
   await expect(page.locator('[data-tools-group-tile]')).toHaveCount(0);
   await expect(page.locator('[data-tools-pro-row]')).toHaveCount(pro?1:0);
   if(pro)await expect(page.locator('[data-tools-pro-row]')).toHaveText('Administrar mi negocio');
   else expect(await page.locator('[data-tools-panel] a[href*="/dashboard/pro"]').count()).toBe(0);
   await expect(barTitle(page)).toHaveText('Herramientas');
   await noCutText(page,'[data-tools-panel]');
   await expect(page.locator('.ccr-dashboard-footer footer').filter({visible:true})).toHaveCount(0);
   await page.screenshot({path:join(out,`panel-herramientas-${pro?'pro':'cliente'}-390.png`),fullPage:true});
   if(pro){
    // «Administrar mi negocio» → its screen in Mi panel (/dashboard/pro on the split Workers); Back returns to the list.
    await page.locator('[data-tools-pro-row]').click();
    await expect(page).toHaveURL(/\/dashboard\/(?:pro|profesional)\?tab=pro_tools$/,{timeout:30_000});
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard\/profesional\?tab=tools$/);
    await expect(page.locator('[data-tools-pro-row]')).toBeVisible();
    // A professional keeps Cotizaciones as a panel section: it opens there and its arrow returns to the list.
    await page.locator('[data-tools-entry="quotes-free"]').click();
    await expect(page).toHaveURL(/\/dashboard\/profesional\?tab=quotes/);
    await back(page).click();
    await expect(page).toHaveURL(/\/dashboard\/profesional\?tab=tools$/);
    await expect(page.locator('[data-tools-pro-row]')).toBeVisible();
   }
   // Free row CV (panel section) → arrow → the list it was opened from.
   await page.locator('[data-tools-free] [data-tools-entry="cv"]').click();
   await expect(page).toHaveURL(/tab=cv/);
   // A new account gets a first CV opened in its editor: the first arrow closes the editor (existing behaviour).
   await back(page).click();
   if(search(page).get('tab')==='cv'){await expect(page.locator('[data-tools-group]')).toHaveCount(0);await back(page).click();}
   // Usually history (the list); if the editor's own entry consumed it, the old fallback is the «Búsqueda de empleo» group.
   await expect(page).toHaveURL(/tab=tools(&grupo=free)?$/);
   if(search(page).get('grupo')==='free'){await expect(barTitle(page)).toHaveText('Búsqueda de empleo');await back(page).click();await expect(page).toHaveURL(/tab=tools$/);}
   await expect(page.locator('[data-tools-free]')).toBeVisible();
   await back(page).click();
   await expect.poll(()=>search(page).get('tab')).not.toBe('tools');
   // Services first (owner 2026-12-02): the drawer Herramientas is the same accordion as the computer menu (Cotizaciones,
   // Crear currículum, Carta de presentación); the Pro tool groups are reached from the account menu above.
   await page.goto(origin+'/');
   await page.getByRole('button',{name:/menú|menu/i}).first().click();
   await page.locator('[data-testid="menu-herramientas"]').filter({visible:true}).first().click();
   // 2026-12-10 (owner, Pro on): the menu's «Herramientas» opens its own page (the panel section when signed in),
   // no longer an unfolding list.
   await expect(page).toHaveURL(/\/herramientas|[?&]tab=tools/);await expect(page.locator('[data-tools-free]')).toBeVisible();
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
  // 2026-12-11: the list is the free rows (a client: CV and letter), no group tiles and no Pro row.
  await expect(page.locator('[data-tools-free] [data-tools-entry="cv"]')).toBeVisible();
  await expect(page.locator('[data-tools-free] [data-tools-entry="letter"]')).toBeVisible();
  await expect(page.locator('[data-tools-group-tile]')).toHaveCount(0);
  await expect(page.locator('[data-tools-pro-row]')).toHaveCount(0);
  // The group is still reachable by its address (old links); its in-page back link returns to the list.
  await page.goto(origin+'/dashboard/profesional?tab=tools&grupo=free',{timeout:120_000});
  await expect(page.locator('[data-tools-group-heading]')).toHaveText('Búsqueda de empleo');
  await page.locator('[data-tools-back]').click();
  await expect(page).toHaveURL(/tab=tools$/);
  await expect(page.locator('[data-tools-free] [data-tools-entry="cv"]')).toBeVisible();
 }finally{await cleanupDisposableAccount(actor);}
});
});
