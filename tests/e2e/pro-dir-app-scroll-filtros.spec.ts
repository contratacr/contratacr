import {test,expect,type Page} from 'playwright/test';
import {gotoOK} from './helpers';
import {dirDb,hideSeededPlaces,label,seedPlace} from './pro-dir-fixture';

// Owner 2026-12-23, on his phone: (1) in the app the section menu of a business stayed on the first tab all the way down,
// because there `main` scrolls and not the window; (2) an empty white band showed above the fixed buttons; (3) clearing a
// filter looked like a full reload and moved the open sheet.
test.afterEach(()=>hideSeededPlaces());
test.use({viewport:{width:390,height:664},hasTouch:true});
async function comoEnElApp(page:Page,baseURL:string){
 await page.context().addCookies([{name:'ccr_platform',value:'native',url:baseURL}]);
 await page.addInitScript(()=>{Object.assign(window,{Capacitor:{isNativePlatform:()=>true,getPlatform:()=>'ios',isPluginAvailable:()=>false,Plugins:{}}});localStorage.setItem('ccr:native-first-run-onboarding:v12','1');});
}
test('in the app the menu of a business follows the scroll and no empty band shows',async({page,baseURL})=>{
 test.setTimeout(90_000);
 const slug='menu-app-'+label();
 await seedPlace(dirDb(),{slug,vertical:'restaurant',name:'Soda Menú App',phone:'+50622220000',addressLine:'100 m norte del parque'},{hours:[1,2,3,4,5,6].map(weekday=>({weekday,opens:'08:00',closes:'18:00'}))});
 await comoEnElApp(page,baseURL!);
 await gotoOK(page,'/negocios/'+slug);
 const activa=page.locator('[data-spy-tabs] [role="tab"][aria-selected="true"], [data-spy-tabs] [aria-current]').filter({visible:true}).first();
 await expect(activa).toBeVisible({timeout:20_000});
 const primera=await activa.innerText();
 const bajar=()=>page.evaluate(()=>{const caja=[document.querySelector('main'),document.scrollingElement].find(e=>e&&e.scrollHeight>e.clientHeight+5&&/(auto|scroll)/.test(getComputedStyle(e).overflowY))??document.scrollingElement!;caja.scrollTo({top:caja.scrollHeight,behavior:'instant'});});
 await expect(async()=>{await bajar();expect(await activa.innerText()).not.toBe(primera);}).toPass({timeout:20_000});
 // Any band of similar businesses on screen has something inside.
 expect(await page.locator('[data-similar-band]').filter({visible:true}).evaluateAll(l=>l.filter(e=>!e.textContent?.trim()).length)).toBe(0);
});
test('clearing a filter changes only the results: same sheet, same height, no reload',async({page})=>{
 test.setTimeout(90_000);
 await seedPlace(dirDb(),{slug:'limpiar-'+label(),vertical:'restaurant',name:'Soda Limpiar',attributes:{soda:true}});
 await gotoOK(page,'/restaurantes?soda=1');
 const fila=page.locator('[data-results-count-row]').filter({visible:true}).first(),limpiar=page.locator('[data-count-clear]').filter({visible:true}).first();
 await expect(limpiar).toBeVisible({timeout:20_000});
 await page.waitForTimeout(1500);
 const antes=(await fila.boundingBox())!.y;
 await page.evaluate(()=>{const w=window as unknown as {__cargas:number;__viva:boolean};w.__viva=true;w.__cargas=0;const f=()=>{if(document.querySelector('.ccr-page-route-loading'))w.__cargas++;requestAnimationFrame(f);};f();});
 await limpiar.click();
 await expect.poll(()=>new URL(page.url()).search).toBe('');
 await expect(limpiar).toHaveCount(0,{timeout:20_000});
 expect(await page.evaluate(()=>{const w=window as unknown as {__cargas:number;__viva:boolean};return [w.__viva,w.__cargas];})).toEqual([true,0]);
 expect(Math.abs((await fila.boundingBox())!.y-antes)).toBeLessThanOrEqual(2);
});
