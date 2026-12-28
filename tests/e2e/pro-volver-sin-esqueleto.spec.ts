import {test,expect,type Page} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {ownerFixture,local,origin} from './pro-round2-fixture';

// Owner 2026-12-28: every section of «Administrar mi negocio» flickered on return. A visited section stays mounted
// (pro-keep-alive.tsx): going back to it shows what was loaded, and it refreshes quietly.
const SECTIONS:[string,string][]=[['sales','leads'],['sales','customers'],['sales','agenda'],['sales','quotes'],['sales','billing'],['work','projects'],['business','files'],['business','expenses'],['business','reports']];

async function settle(page:Page){
 await page.waitForLoadState('networkidle',{timeout:15000}).catch(()=>{});await page.waitForTimeout(600);
 await page.waitForFunction(()=>![...document.querySelectorAll('[data-panel-loading],.animate-pulse')].some(e=>e.getClientRects().length),undefined,{timeout:45000});
}
// Inside the app (no document load), the way the menu moves.
const go=(page:Page,url:string)=>page.evaluate(to=>{history.pushState(null,'',to);window.dispatchEvent(new PopStateEvent('popstate'));},url);
const onScreen=(page:Page)=>page.evaluate(()=>{const shown=(e:Element)=>e.getClientRects().length>0;
 const body=document.querySelector('[data-dashboard-current]') as HTMLElement|null;
 const buttons=[...document.querySelectorAll('button')].filter(b=>shown(b)&&(b.closest('[data-dashboard-current]')||b.closest('[id^="pro-"]')||b.closest('[data-pro-section-actions-slot]')));
 return {text:(body?.innerText||'').trim().length,actions:buttons.map(b=>(b.getAttribute('aria-label')||b.innerText||'').trim()).filter(Boolean).sort()};});
test('A section of Mi negocio shows no skeleton when you come back to it',async({page},info)=>{
 test.setTimeout(600000);local(info.project.use.baseURL);
 const f=await ownerFixture(page.context(),'volver'+randomBytes(3).toString('hex'));
 try{
  // A plain goto: the shared gotoOK helper opens collapsed filters by itself, which would read as a changed screen.
  await page.goto(`${origin}/es/dashboard/pro?tab=pro_tools&grupo=sales`);
  for(const [group,key] of SECTIONS){
   // Inside the app (no document load): the group screen, the section, back, and the section again.
   await go(page,`/es/dashboard/pro?tab=pro_tools&grupo=${group}`);
   const entry=page.locator(`[data-pro-group-screen="${group}"] [data-pro-hub-entry="${key}"]`).filter({visible:true});
   await expect(entry).toBeVisible({timeout:90000});await settle(page);
   await entry.click();await expect(entry).toBeHidden({timeout:90000});await settle(page);
   const first=await onScreen(page);
   await page.goBack();await expect(entry).toBeVisible();await settle(page);
   await page.evaluate(()=>{const seen=window as unknown as {__skeletons:number};seen.__skeletons=0;
    new MutationObserver(()=>{if([...document.querySelectorAll('[data-panel-loading],.animate-pulse,[data-skeleton]')].some(e=>e.getClientRects().length))seen.__skeletons++;}).observe(document.body,{subtree:true,childList:true,attributes:true});});
   await entry.click();await expect(entry).toBeHidden();await page.waitForTimeout(2500);
   expect.soft(await page.evaluate(()=>(window as unknown as {__skeletons:number}).__skeletons),`${key}: skeleton on return`).toBe(0);
   // Not blank, and the same header buttons and main actions as the first time (none lost, none doubled).
   await settle(page);const again=await onScreen(page);
   expect.soft(again.text,`${key}: content on return`).toBeGreaterThan(20);
   expect.soft(again.actions,`${key}: actions on return`).toEqual(first.actions);
   await page.screenshot({path:info.outputPath(`volver-${key}.png`)});
   if(process.env.ROUND2_SHOTS_DIR)await page.screenshot({path:`${process.env.ROUND2_SHOTS_DIR}/volver-${key}-390.png`});
  }
  // A kept section is not stale: what changed meanwhile shows when it is opened again.
  const row=await f.db.from('pro_workspaces').select('document,revision').eq('user_id',f.owner.id).single().throwOnError();
  const doc=row.data!.document as {clients:unknown[]};doc.clients.push({id:'volver-nuevo',name:'Cliente agregado después',email:'',phone:'',notes:'',archived:false});
  // The view does not take an update of `document`: replace the row.
  await f.db.from('pro_workspaces').delete().eq('user_id',f.owner.id).throwOnError();
  await f.db.from('pro_workspaces').insert({user_id:f.owner.id,document:doc,revision:1}).throwOnError();
  await go(page,'/es/dashboard/pro?tab=pro_clients');
  await expect.soft(page.getByText('Cliente agregado después').filter({visible:true}),'customers: new client shows').toBeVisible({timeout:30000});
  // What was discarded does not come back.
  await go(page,'/es/dashboard/pro?tab=pro_leads');await settle(page);
  await page.getByRole('button',{name:'Agregar solicitud',exact:true}).filter({visible:true}).click();
  const editor=page.getByRole('dialog',{name:'Agregar solicitud',exact:true});await editor.getByRole('textbox',{name:'Servicio o proyecto'}).fill('Texto que se descarta');
  await editor.getByRole('button',{name:'Cerrar',exact:true}).first().click();
  await page.getByRole('dialog',{name:'¿Descartar cambios de la solicitud?',exact:true}).getByRole('button',{name:'Descartar',exact:true}).click();
  await expect(editor).toBeHidden();
  await go(page,'/es/dashboard/pro?tab=pro_clients');await settle(page);await go(page,'/es/dashboard/pro?tab=pro_leads');await settle(page);
  await expect.soft(page.getByRole('dialog').filter({visible:true}),'leads: no editor after discard').toHaveCount(0);
  await page.getByRole('button',{name:'Agregar solicitud',exact:true}).filter({visible:true}).click();
  await expect.soft(editor.getByRole('textbox',{name:'Servicio o proyecto'}),'leads: clean form').toHaveValue('');
 }finally{await f.cleanup();}
});

// The two screens that open as a window (visit preparation and frequent services) keep their last answer too.
const OVERLAYS:[string,string][]=[['work','preparation'],['business','services']];
test('Preparar visitas and Servicios frecuentes show no skeleton when opened again',async({page},info)=>{
 test.setTimeout(400000);local(info.project.use.baseURL);
 const f=await ownerFixture(page.context(),'volver'+randomBytes(3).toString('hex'));
 try{
  await page.goto(`${origin}/es/dashboard/pro?tab=pro_tools&grupo=work`);
  for(const [group,key] of OVERLAYS){
   await go(page,`/es/dashboard/pro?tab=pro_tools&grupo=${group}`);
   const entry=page.locator(`[data-pro-group-screen="${group}"] [data-pro-hub-entry="${key}"]`).filter({visible:true}),dialog=page.getByRole('dialog').filter({visible:true});
   await expect(entry).toBeVisible({timeout:90000});await settle(page);
   await entry.click();await expect(dialog).toBeVisible({timeout:90000});await settle(page);
   await page.goBack();await expect(dialog).toHaveCount(0);await expect(entry).toBeVisible();await settle(page);
   await page.evaluate(()=>{const seen=window as unknown as {__skeletons:number};seen.__skeletons=0;
    new MutationObserver(()=>{if([...document.querySelectorAll('[data-panel-loading],.animate-pulse,[data-skeleton]')].some(e=>e.getClientRects().length))seen.__skeletons++;}).observe(document.body,{subtree:true,childList:true,attributes:true});});
   await entry.click();await expect(dialog).toBeVisible();await page.waitForTimeout(2500);
   expect.soft(await page.evaluate(()=>(window as unknown as {__skeletons:number}).__skeletons),`${key}: skeleton on return`).toBe(0);
   await page.goBack();await expect(dialog).toHaveCount(0);
  }
 }finally{await f.cleanup();}
});
