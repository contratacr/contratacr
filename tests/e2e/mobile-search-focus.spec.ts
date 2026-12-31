import { test, expect, type Page } from 'playwright/test';
import {directoryEnabled, waitForInteractivePage} from './helpers';

declare global { interface Window { __searchFocusTrace: { tag: string; to: string | null }[]; } }
const routes = [
 { path:'/profesionales', query:'Cámaras' },
 { path:'/solicitudes', query:'web' },
 { path:'/empleos', query:'Téc' },
 { path:'/promociones', query:'web' },
];
async function openSearch(page: Page, path: string) {
 // Directory on (test only, 0eb6a9582): phones open the Proyectos hub at /solicitudes; the board with this search is
 // ?vista=comunidad. Production (off) keeps /solicitudes.
 await page.goto(path==='/solicitudes'&&await directoryEnabled(page.request)?'/solicitudes?vista=comunidad':path);
 await waitForInteractivePage(page);
 if(path==='/profesionales') {
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('ccr:open-native-search')));
 } else await page.getByPlaceholder(/^Buscar (empleo|promoción|solicitud)/).filter({visible:true}).tap();
 const panel=page.locator(path==='/profesionales'?'.ccr-native-search-panel':'.ccr-hoja-buscador');
 await expect(panel).toBeVisible();
 await expect(panel.locator('input').first()).toBeFocused();
 return panel;
}
async function traceFocus(page: Page) {
 await page.evaluate(()=>{
  window.__searchFocusTrace=[];
  document.addEventListener('focusout',event=>window.__searchFocusTrace.push({tag:(event.target as Element).tagName,to:(event.relatedTarget as Element|null)?.tagName??null}));
 });
}
for(const native of [false,true])for(const route of routes) {
 test(`${native?'app':'mobile web'} ${route.path}: selections transfer focus directly in both directions`,async({page,context,baseURL})=>{
  test.skip((page.viewportSize()?.width??1280)>=1024,'Mobile search sheet');
  if(native)await context.addCookies([{name:'ccr_platform',value:'native',url:baseURL!}]);
  await page.addInitScript(()=>localStorage.setItem('ccr:native-first-run-onboarding:v12','1'));
  let panel=await openSearch(page,route.path);
  await panel.locator('input').first().fill(route.query);await traceFocus(page);
  const choice=route.path==='/profesionales'?panel.getByRole('option').first():panel.locator('button').filter({hasText:route.path==='/empleos'?/Técnico/:/web/i}).first();
  await choice.tap();await expect(panel).toBeVisible();await expect(panel.locator('input').nth(1)).toBeFocused();
  expect(await page.evaluate(()=>window.__searchFocusTrace.some(e=>e.to!=='INPUT'))).toBe(false);
  // Fresh sheet: choosing location first must keep it open and focus service.
  panel=await openSearch(page,route.path);await panel.locator('input').nth(1).fill('Alajuela');await traceFocus(page);
  await (route.path==='/profesionales'?panel.getByRole('option').filter({hasText:'Alajuela'}).first():panel.getByRole('button',{name:/^Alajuela(?:\s|$)/}).first()).tap();
  await expect(panel).toBeVisible();await expect(panel.locator('input').first()).toBeFocused();
  expect(await page.evaluate(()=>window.__searchFocusTrace.some(e=>e.to!=='INPUT'))).toBe(false);
 });
}
// Owner 2026-12-31: changing field in the search screen cut the field off and made the screen jump. Its fields are pinned at
// the top: with the keyboard up nothing may scroll them «into view», and each stays whole where it was.
for (const native of [false, true]) for (const route of [routes[0], routes[1]]) {
  test(`${native ? 'app' : 'mobile web'} ${route.path}: changing field with the keyboard up never moves the search screen`, async ({ page, context, baseURL }) => {
    test.skip((page.viewportSize()?.width ?? 1280) > 768, 'Phone keyboard');
    if (native) await context.addCookies([{ name: 'ccr_platform', value: 'native', url: baseURL! }]);
    await page.addInitScript(() => localStorage.setItem('ccr:native-first-run-onboarding:v12', '1'));
    const panel = await openSearch(page, route.path);
    await page.evaluate(() => {
      const w = window as unknown as { __movidas: string[] };
      w.__movidas = [];
      const original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (arg?: boolean | ScrollIntoViewOptions) {
        if (this instanceof HTMLInputElement) w.__movidas.push(this.getAttribute('aria-label') ?? this.placeholder);
        original.call(this, arg);
      };
      Object.defineProperty(window.visualViewport!, 'height', { configurable: true, get: () => 390 });
      Object.defineProperty(window.visualViewport!, 'offsetTop', { configurable: true, get: () => 0 });
      window.visualViewport!.dispatchEvent(new Event('resize'));
    });
    const fields = panel.locator('input');
    const boxes = async () => [await fields.nth(0).boundingBox(), await fields.nth(1).boundingBox()];
    const before = await boxes();
    for (const index of [1, 0, 1, 0]) {
      await fields.nth(index).tap();
      await expect(fields.nth(index)).toBeFocused();
      // The checks of the focused field run at 0, 90, 260 and 450 ms.
      await page.waitForTimeout(600);
      expect(await boxes()).toEqual(before);
    }
    expect(await page.evaluate(() => (window as unknown as { __movidas: string[] }).__movidas)).toEqual([]);
  });
}
test('professional search stays over old results while navigation is pending, including same-search submission',async({page})=>{
 test.skip((page.viewportSize()?.width??1280)>=1024,'Mobile search sheet');
 const panel=await openSearch(page,'/profesionales');
 await panel.locator('input').nth(1).fill('Alajuela');await panel.getByRole('option').filter({hasText:'Alajuela'}).first().tap();
 await panel.getByLabel(/^(Servicio|Servicios, restaurantes y más)$/).fill('Cámaras');
 let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
 await page.route('**/*',async route=>{if(route.request().headers().rsc==='1')await gate;await route.continue();});
 const initial=page.url();await panel.getByRole('option').filter({hasText:'Cámaras de seguridad'}).first().tap();
 await expect(panel).toBeVisible();expect(page.url()).toBe(initial);
 await page.evaluate(()=>{
  const state=window as unknown as {__searchPaints:{fixed:boolean;overlay:boolean}[]};state.__searchPaints=[];
  const sample=()=>{if(location.pathname.includes('/camaras-seguridad/alajuela'))state.__searchPaints.push({fixed:document.body.style.position==='fixed',overlay:document.documentElement.classList.contains('ccr-native-search-overlay-open')});if(state.__searchPaints.length<20)requestAnimationFrame(sample);};requestAnimationFrame(sample);
 });
 release();await page.waitForURL(/\/camaras-seguridad\/alajuela/);await expect(panel).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>(window as unknown as {__searchPaints:unknown[]}).__searchPaints.length)).toBeGreaterThanOrEqual(20);
 expect(await page.evaluate(()=>(window as unknown as {__searchPaints:{fixed:boolean;overlay:boolean}[]}).__searchPaints.some(frame=>frame.fixed||frame.overlay))).toBe(false);
 await page.unrouteAll({behavior:'wait'});
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('ccr:open-native-search')));await expect(panel).toBeVisible();
 await panel.getByLabel(/^(Servicio|Servicios, restaurantes y más)$/).fill('Cámaras');await panel.getByRole('option').filter({hasText:'Cámaras de seguridad'}).first().tap();
 // Selecting the same completed search dismisses it without another Enter.
 await expect(panel).toHaveCount(0);
});

test('hidden desktop navbar never opens a second professional search sheet',async({page})=>{
 test.skip((page.viewportSize()?.width??1280)>=1024,'Mobile search sheet');
 for(const path of ['/solicitudes','/empleos','/promociones']) {
  await page.goto(path);await waitForInteractivePage(page);
  const before=await page.evaluate(()=>({position:document.body.style.position,overflow:document.body.style.overflow}));
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('ccr:open-native-search',{detail:{atendido:false}})));
  const panel=page.locator('.ccr-native-search-panel');await expect(panel).toHaveCount(1);await expect(panel).toBeVisible();
  await panel.locator('button').first().tap();await expect(panel).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>({position:document.body.style.position,overflow:document.body.style.overflow}))).toEqual(before);
 }
});

test('Enter in location submits marketplace search without a service',async({page})=>{
 test.skip((page.viewportSize()?.width??1280)>=1024,'Mobile search sheet');
 for(const path of ['/solicitudes','/empleos','/promociones']) {
  const panel=await openSearch(page,path);const location=panel.locator('input').nth(1);
  await location.fill('Alajuela');await location.press('Enter');
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL(/location=Alajuela/);
 }
});

test.describe('viewport sizing',()=>{
 test.use({hasTouch:true});
 test('search suggestions use the visual viewport and keep an overflow cue visible while idle',async({page})=>{
 await page.setViewportSize({width:390,height:700});
 for(const path of ['/profesionales','/solicitudes']) {
  const panel=await openSearch(page,path);
  const location=panel.locator('input').nth(1);
  await location.fill('San');
  await page.evaluate(()=>{
   // Exercise the viewport observer itself. Writing its CSS output races the
   // pending focus/scroll events, which correctly restore the real 700px height.
   Object.defineProperty(window.visualViewport!, 'height', {configurable:true,get:()=>360});
   Object.defineProperty(window.visualViewport!, 'offsetTop', {configurable:true,get:()=>0});
   window.visualViewport!.dispatchEvent(new Event('resize'));
  });
  const list=panel.locator('.ccr-search-suggestions-scroll');
  const indicator=panel.locator('[data-persistent-scroll-indicator]');
  await expect(indicator).toBeVisible();
  await expect.poll(async()=>(await panel.boundingBox())!.height).toBe(360);
  const bounds=await panel.boundingBox();
  const listBounds=await list.boundingBox();
  expect(listBounds!.y+listBounds!.height).toBeLessThanOrEqual(bounds!.y+bounds!.height);
  // The old reservation removed another 64px on top of the browser's viewport.
  expect(bounds!.y+bounds!.height-listBounds!.y-listBounds!.height).toBeLessThan(24);
  const before=await indicator.locator('div').evaluate(n=>parseFloat(n.style.top));
  await list.evaluate(n=>{n.scrollTop=n.scrollHeight;});
  await expect.poll(()=>indicator.locator('div').evaluate(n=>parseFloat(n.style.top))).toBeGreaterThan(before);
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  await expect(indicator).toBeVisible();
  await location.fill('Atenas');
  await expect(indicator).toHaveCount(0);
  if(path==='/profesionales') {
   await location.fill('Lugar que no existe 987654');
   await expect(panel.getByRole('status')).toHaveText('No encontramos ese lugar. Pruebe con su cantón o provincia.');
   await expect(panel.getByRole('option')).toHaveCount(0);
  }
 }
});
});
