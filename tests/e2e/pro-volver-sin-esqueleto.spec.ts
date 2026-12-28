import {test,expect,type Page} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {gotoOK} from './helpers';
import {ownerFixture,local,origin} from './pro-round2-fixture';

// Owner 2026-12-28: every section of «Administrar mi negocio» flickered on return. A visited section stays mounted
// (pro-keep-alive.tsx): going back to it shows what was loaded, and it refreshes quietly.
const SECTIONS:[string,string][]=[['sales','leads'],['sales','customers'],['sales','agenda'],['sales','quotes'],['sales','billing'],['work','projects'],['business','expenses'],['business','reports']];

async function settle(page:Page){
 await page.waitForLoadState('networkidle',{timeout:15000}).catch(()=>{});await page.waitForTimeout(600);
 await page.waitForFunction(()=>![...document.querySelectorAll('[data-panel-loading],.animate-pulse')].some(e=>e.getClientRects().length),undefined,{timeout:45000});
}
test('A section of Mi negocio shows no skeleton when you come back to it',async({page},info)=>{
 test.setTimeout(600000);local(info.project.use.baseURL);
 const f=await ownerFixture(page.context(),'volver'+randomBytes(3).toString('hex'));
 try{
  await gotoOK(page,`${origin}/es/dashboard/pro?tab=pro_tools&grupo=sales`);
  for(const [group,key] of SECTIONS){
   // Inside the app (no document load): the group screen, the section, back, and the section again.
   await page.evaluate(url=>{history.pushState(null,'',url);window.dispatchEvent(new PopStateEvent('popstate'));},`/es/dashboard/pro?tab=pro_tools&grupo=${group}`);
   const entry=page.locator(`[data-pro-group-screen="${group}"] [data-pro-hub-entry="${key}"]`).filter({visible:true});
   await expect(entry).toBeVisible({timeout:90000});await settle(page);
   await entry.click();await page.waitForURL(url=>!url.search.includes(`grupo=${group}`));await settle(page);
   await page.goBack();await expect(entry).toBeVisible();await settle(page);
   await page.evaluate(()=>{const seen=window as unknown as {__skeletons:number};seen.__skeletons=0;
    new MutationObserver(()=>{if([...document.querySelectorAll('[data-panel-loading],.animate-pulse,[data-skeleton]')].some(e=>e.getClientRects().length))seen.__skeletons++;}).observe(document.body,{subtree:true,childList:true,attributes:true});});
   await entry.click();await page.waitForURL(url=>!url.search.includes(`grupo=${group}`));await page.waitForTimeout(2500);
   expect.soft(await page.evaluate(()=>(window as unknown as {__skeletons:number}).__skeletons),`${key}: skeleton on return`).toBe(0);
  }
 }finally{await f.cleanup();}
});
