import { test, expect } from 'playwright/test';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
import { readFileSync } from 'node:fs';
import { COOKIE_NOTICE_PREPAINT, COOKIE_NOTICE_PREPAINT_CSS } from '../../src/lib/privacy/cookie-notice-prepaint';

let script: string, css: string;
test.beforeAll(async () => {
 const result = await build({stdin:{contents:`import React from 'react'; import {createRoot} from 'react-dom/client'; import {CookiePreferences} from './src/components/privacy/cookie-preferences'; import {AdvertisingPreferences} from './src/components/privacy/advertising-preferences'; createRoot(document.getElementById('root')).render(<><main><h1>ContrataCR</h1><AdvertisingPreferences/></main><CookiePreferences/></>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,loader:{'.css':'empty'},jsx:'automatic',format:'iife',platform:'browser',tsconfig:'tsconfig.json',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'framework-boundaries',setup(b){
 b.onResolve({filter:/^(next-intl|@\/i18n\/navigation|next\/navigation)$/},args=>({path:args.path,namespace:'boundary'}));
 b.onLoad({filter:/.*/,namespace:'boundary'},args=>({contents:args.path==='next-intl'?`export const useLocale=()=>document.documentElement.lang;`:args.path==='next/navigation'?`export const usePathname=()=>null;`:`import React from 'react'; export const Link=({children,...props})=>React.createElement('a',props,children);`,resolveDir:process.cwd()}));
 }}]});
 script=result.outputFiles[0].text;
 css=(await postcss([tailwind()]).process(readFileSync('src/app/globals.css','utf8'),{from:'src/app/globals.css'})).css;
 // The app sets --font-sans to the bundled Inter (next/font/local in src/app/layout.tsx). Without it the harness fell back to
 // each OS's system font, so text measurements (wrapping, sheet height) depended on the machine instead of the product font.
 css=[400,500,600,700,800,900].map(weight=>`@font-face{font-family:"Inter harness";font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${readFileSync(`src/fuentes/inter-latin-${weight}.woff2`).toString('base64')}) format("woff2")}`).join('')+':root{--font-sans:"Inter harness"}'+css;
});
for(const locale of ['es','en']) for(const width of [320,390,768,1440]) test(`consent UI ${locale} ${width}: one Continuar button, close, no refusal button, independent purposes and reopening`,async({page})=>{
 await page.addInitScript(()=>{ if (!sessionStorage.getItem("consent-fixture-ready")) { localStorage.clear(); sessionStorage.setItem("consent-fixture-ready","1"); } });
 await page.setViewportSize({width,height:width===320?568:width===390?700:900});
 await page.route('**/api/privacy/**',r=>r.fulfill({status:200,json:{ok:true}}));
 await page.route('**/cookie-harness',r=>r.fulfill({contentType:'text/html',body:`<!doctype html><html lang="${locale}"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div></body></html>`}));
 await page.goto('http://localhost/cookie-harness');
 await page.addStyleTag({content:css}); await page.addScriptTag({content:script});
 const banner=page.locator('[data-cookie-banner]');await expect(banner).toBeVisible();
 await expect(banner.getByRole('heading',{name:locale==='en'?'Cookies and tracking pixels':'Cookies y píxeles de seguimiento',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>localStorage.getItem('contratacr:consent:advertising:v1'))).toBeNull();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 // A stable classic scrollbar gutter reduces the rendered root width even when clientWidth still reports the viewport.
 const box=await banner.boundingBox();expect(box).not.toBeNull();
 if(width<640){expect(box!.x).toBe(0);expect(box!.width).toBe(await page.evaluate(()=>document.documentElement.getBoundingClientRect().width));expect(Math.abs(box!.y+box!.height-page.viewportSize()!.height)).toBeLessThan(1);}
 else {expect(box!.x).toBeGreaterThan(0);expect(box!.width).toBeLessThan(width);expect(box!.y+box!.height).toBeLessThan(page.viewportSize()!.height);}
 // Like a retail notice: ONE prominent button plus a close X. Never a refusal button.
 const continuar=banner.getByRole('button',{name:locale==='en'?'Continue to site':'Continuar',exact:true});
 await expect(continuar).toBeVisible();
 await expect(banner.getByRole('button',{name:locale==='en'?'Close':'Cerrar',exact:true})).toBeVisible();
 await expect(banner.getByRole('button')).toHaveCount(2);
 await expect(banner.getByRole('button',{name:/rechaz|reject|decline|configur|settings/i})).toHaveCount(0);
 await expect(banner).toContainText(locale==='en'?'By browsing our site, you agree':'Al navegar por nuestro sitio, usted acepta');
 expect((await continuar.boundingBox())!.width).toBeGreaterThan(Math.min(width,380)*0.6);
 await expect(banner.getByRole('link',{name:locale==='en'?'Cookie Policy and Privacy Notice':'Política de cookies y Aviso de privacidad',exact:true})).toHaveAttribute('href',/privacidad#cookies/);
 // The settings stay reachable (footer / privacy policy button), outside the notice.
 await page.locator('main button').click();
 const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
 if(width===390){expect(await dialog.evaluate(n=>n.scrollHeight<=n.clientHeight)).toBe(true);}
 await expect(dialog.getByRole('button',{name:locale==='en'?'Back':'Volver',exact:true})).toBeVisible();
 await expect(dialog.getByRole('heading',{level:2})).toBeFocused();
 expect(await dialog.getByRole('heading',{level:2}).evaluate(n=>getComputedStyle(n).outlineStyle)).toBe('none');
 const back=dialog.getByRole('button',{name:locale==='en'?'Back':'Volver',exact:true});
 expect((await back.boundingBox())!.width).toBeLessThan(100);

 await page.screenshot({path:`/tmp/ccr-cookie-compact-settings-${locale}-${width}.png`});

 await expect(dialog.getByRole('heading',{name:locale==='en'?'Data privacy settings':'Configuración de privacidad',exact:true})).toBeVisible();
 await expect(dialog.locator('summary')).toHaveCount(3);
 const accept=dialog.getByRole('button',{name:locale==='en'?'Accept all':'Aceptar todas',exact:true});
 const save=dialog.getByRole('button',{name:locale==='en'?'Save':'Guardar',exact:true});
 const acceptBounds=(await accept.boundingBox())!,saveBounds=(await save.boundingBox())!;
 expect(Math.abs(acceptBounds.y-saveBounds.y)).toBeLessThan(1);
 expect(Math.abs(acceptBounds.width-saveBounds.width)).toBeLessThan(1);
 expect(Math.abs(acceptBounds.height-saveBounds.height)).toBeLessThan(1);
 expect(await save.evaluate(n=>getComputedStyle(n).backgroundColor)).toBe('rgb(0, 159, 217)');
 const statisticsInfo=dialog.locator('details').nth(1);await statisticsInfo.locator('summary').click();
 await expect(statisticsInfo.locator('p')).toContainText(locale==='en'?'not necessarily anonymous':'no son necesariamente anónimos');
 await expect(accept).toBeInViewport({ratio:1});
 await expect(save).toBeInViewport({ratio:1});
 await statisticsInfo.locator('summary').click();
 await expect(dialog.getByRole('checkbox')).toHaveCount(2);
 for(const checkbox of await dialog.getByRole('checkbox').all()) await expect(checkbox).toBeChecked();
 // Preselection is a draft, not a saved consent or permission to measure.
 expect(await page.evaluate(()=>['analytics','advertising'].map(p=>localStorage.getItem(`contratacr:consent:${p}:v1`)))).toEqual([null,null]);
 await dialog.getByRole('checkbox').last().uncheck();
 await dialog.getByRole('button',{name:locale==='en'?'Save':'Guardar',exact:true}).click();
 await expect(dialog).not.toBeVisible();await expect(banner).toHaveCount(0);
 const choices=await page.evaluate(()=>['analytics','advertising'].map(p=>JSON.parse(localStorage.getItem(`contratacr:consent:${p}:v1`)! ).choice));
 expect(choices).toEqual(['accepted','declined']);
 await page.locator('main button').click();await expect(dialog).toBeVisible();
 await expect(dialog.getByRole('checkbox').first()).toBeChecked();
 await expect(dialog.getByRole('checkbox').last()).not.toBeChecked();
 await dialog.getByRole('checkbox').first().uncheck();
 await dialog.getByRole('button',{name:locale==='en'?'Save':'Guardar',exact:true}).click();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('contratacr:consent:analytics:v1')!).choice)).toBe('declined');
 await page.locator('main button').click();await page.keyboard.press('Escape');await expect(dialog).not.toBeVisible();
 await page.locator('main button').click();
 await dialog.getByRole('button',{name:locale==='en'?'Accept all':'Aceptar todas',exact:true}).click();
 expect(await page.evaluate(()=>['analytics','advertising'].map(p=>JSON.parse(localStorage.getItem(`contratacr:consent:${p}:v1`)! ).choice))).toEqual(['accepted','accepted']);
 await page.evaluate(()=>localStorage.clear());await page.reload();await page.addStyleTag({content:css});await page.addScriptTag({content:script});
 await expect(banner).toBeVisible();
 await page.screenshot({path:`/tmp/ccr-cookies-${locale}-${width}.png`});
 await banner.getByRole('button',{name:locale==='en'?'Continue to site':'Continuar',exact:true}).click();
 await expect(banner).toHaveCount(0);
 expect(await page.evaluate(()=>['analytics','advertising'].map(p=>JSON.parse(localStorage.getItem(`contratacr:consent:${p}:v1`)! ).choice))).toEqual(['accepted','accepted']);
 expect(await page.evaluate(()=>['analytics','advertising'].map(p=>JSON.parse(localStorage.getItem(`contratacr:consent:${p}:v1`)! ).source))).toEqual(['click','click']);
});

const choicesOf=(page:import('playwright/test').Page)=>page.evaluate(()=>['analytics','advertising'].map(p=>{const raw=localStorage.getItem(`contratacr:consent:${p}:v1`);return raw?JSON.parse(raw):null;}));
async function openHarness(page:import('playwright/test').Page,locale:string,seed?:()=>void){
 await page.addInitScript(()=>{ if (!sessionStorage.getItem("consent-fixture-ready")) { localStorage.clear(); sessionStorage.setItem("consent-fixture-ready","1"); } });
 if(seed) await page.addInitScript(seed);
 await page.route('**/api/privacy/**',r=>r.fulfill({status:200,json:{ok:true}}));
 await page.route('**/cookie-harness',r=>r.fulfill({contentType:'text/html',body:`<!doctype html><html lang="${locale}"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div></body></html>`}));
 await page.goto('http://localhost/cookie-harness');
 await page.addStyleTag({content:css}); await page.addScriptTag({content:script});
}
// QA prod 2026-12-21 (item 1): the X keeps only the essential cookies, saved exactly like refusing both
// purposes in the settings, on the web and in the native app (where the X used to do nothing).
for(const native of [false,true]) test(`closing the notice with the X keeps only essential cookies${native?' (native app)':''}`,async({page})=>{
 await openHarness(page,'es',native?()=>{ document.documentElement.classList.add('ccr-native-app'); }:undefined);
 const banner=page.locator('[data-cookie-banner]');await expect(banner).toBeVisible();
 await banner.getByRole('button',{name:'Cerrar',exact:true}).click();
 await expect(banner).toHaveCount(0);
 const saved=await choicesOf(page);
 expect(saved.map(c=>c.choice)).toEqual(['declined','declined']);
 expect(saved.map(c=>c.source)).toEqual(['click','click']);
 expect(await page.evaluate(()=>document.cookie)).toContain('ccr_ads_consent_v2=declined');
 expect(await page.evaluate(()=>document.cookie)).toContain('ccr_statistics_consent_v1=declined');
 // The choice is kept: the notice does not come back on the next page load.
 await page.reload();await page.addStyleTag({content:css});await page.addScriptTag({content:script});
 await expect(page.locator('main h1')).toBeVisible();
 await expect(banner).toHaveCount(0);
});
test('the X never turns an earlier refusal into an acceptance',async({page})=>{
 await openHarness(page,'es',()=>{ localStorage.setItem('contratacr:consent:analytics:v1',JSON.stringify({version:'1999-01-01',choice:'declined',at:'2020-01-01T00:00:00.000Z'})); });
 const banner=page.locator('[data-cookie-banner]');await expect(banner).toBeVisible();
 await banner.getByRole('button',{name:'Cerrar',exact:true}).click();
 await expect(banner).toHaveCount(0);
 expect((await choicesOf(page)).map(c=>c.choice)).toEqual(['declined','declined']);
});
test('Continuar keeps a refusal that is still valid',async({page})=>{
 await openHarness(page,'es',()=>{ localStorage.setItem('contratacr:consent:advertising:v1',JSON.stringify({version:'2026-10-29',choice:'declined',at:new Date().toISOString()})); });
 const banner=page.locator('[data-cookie-banner]');await expect(banner).toBeVisible();
 await banner.getByRole('button',{name:'Continuar',exact:true}).click();
 const saved=await choicesOf(page);
 expect(saved.map(c=>c.choice)).toEqual(['accepted','declined']);
});
test('withdrawing from the footer settings stops measurement and the notice does not come back',async({page})=>{
 await openHarness(page,'es');
 await page.locator('[data-cookie-banner]').getByRole('button',{name:'Continuar',exact:true}).click();
 await page.locator('main button').click();
 const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
 for(const box of await dialog.getByRole('checkbox').all()) await box.uncheck();
 await dialog.getByRole('button',{name:'Guardar',exact:true}).click();
 expect((await choicesOf(page)).map(c=>c.choice)).toEqual(['declined','declined']);
 await expect(page.locator('[data-cookie-banner]')).toHaveCount(0);
 expect(await page.evaluate(()=>document.cookie)).toContain('ccr_ads_consent_v2=declined');
});

test('cookie notice stays compact on a phone: about 30 % of the screen at most, with a 44px close target', async ({ page }) => {
 // Runs in every project. In desktop Chromium on Linux the page keeps a classic 15 px scrollbar gutter (html{scrollbar-gutter:stable}),
 // so the fixed sheet is 375 px wide at a 390 px window, the same width as a 375 px phone (iPhone SE / mini).
 await page.addInitScript(()=>{ if (!sessionStorage.getItem("consent-fixture-ready")) { localStorage.clear(); sessionStorage.setItem("consent-fixture-ready","1"); } });
 await page.setViewportSize({width:390,height:844});
 await page.route('**/api/privacy/**',r=>r.fulfill({status:200,json:{ok:true}}));
 await page.route('**/cookie-harness',r=>r.fulfill({contentType:'text/html',body:`<!doctype html><html lang="es"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div></body></html>`}));
 // The app's own Inter files: without them Linux CI falls back to DejaVu Sans,
 // which is much wider, and the height measured nothing a visitor ever sees.
 await page.route('**/harness-fonts/*.woff2',r=>r.fulfill({contentType:'font/woff2',body:readFileSync(`src/fuentes/${new URL(r.request().url()).pathname.split('/').pop()}`)}));
 await page.goto('http://localhost/cookie-harness');
 await page.addStyleTag({content:css+[400,600,700,800].map(w=>`@font-face{font-family:"InterHarness";font-weight:${w};src:url("/harness-fonts/inter-latin-${w}.woff2") format("woff2")}`).join('')+`:root{--font-sans:"InterHarness"}`}); await page.addScriptTag({content:script});
 const banner=page.locator('[data-cookie-banner]');await expect(banner).toBeVisible();
 await page.evaluate(async()=>{await Promise.all([400,600,700,800].map(w=>document.fonts.load(`${w} 16px InterHarness`)));});
 expect(await page.evaluate(()=>document.fonts.check('400 16px InterHarness'))).toBe(true);
 const box=(await banner.boundingBox())!;
 // QA 2026-11-28: it took 38 % of a 375x667 phone; the copy is 12.5 px with tighter spacing on phones, about 25 % here.
 expect(box.height).toBeLessThanOrEqual(844*0.30);
 // The title keeps one line at that width: its reserved right padding only clears the close button, no more.
 expect((await page.locator('#cookie-title').boundingBox())!.height).toBeLessThan(30);
 const close=(await page.locator('[data-cookie-close]').boundingBox())!;
 expect(close.width).toBeGreaterThanOrEqual(44);expect(close.height).toBeGreaterThanOrEqual(44);
 const continuar=(await banner.getByRole('button',{name:'Continuar',exact:true}).boundingBox())!;
 expect(continuar.height).toBeGreaterThanOrEqual(44);
 // A short phone (667 px tall, the 38 % case of the QA): the notice stays near 30 % (about 205 px estimated with Inter metrics).
 await page.setViewportSize({width:390,height:667});
 expect((await banner.boundingBox())!.height).toBeLessThanOrEqual(667*0.32);
});

test('cookie notice title keeps one line on a 320 px phone', async ({ page }) => {
 // QA 2026-11-28: at 320 px the 18 px title wrapped to two lines. Below 360 px it is 14 px, so it fits beside the close button
 // even with desktop Chromium's 15 px scrollbar gutter (305 px sheet).
 await page.addInitScript(()=>{ if (!sessionStorage.getItem("consent-fixture-ready")) { localStorage.clear(); sessionStorage.setItem("consent-fixture-ready","1"); } });
 await page.setViewportSize({width:320,height:568});
 await page.route('**/api/privacy/**',r=>r.fulfill({status:200,json:{ok:true}}));
 await page.route('**/cookie-harness',r=>r.fulfill({contentType:'text/html',body:`<!doctype html><html lang="es"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div></body></html>`}));
 await page.goto('http://localhost/cookie-harness');
 await page.addStyleTag({content:css}); await page.addScriptTag({content:script});
 const banner=page.locator('[data-cookie-banner]');await expect(banner).toBeVisible();
 await page.evaluate(()=>document.fonts.ready);
 expect((await page.locator('#cookie-title').boundingBox())!.height).toBeLessThan(24);
 await expect(banner).toContainText('Al navegar por nuestro sitio, usted acepta');
 await expect(banner.getByRole('link',{name:'Política de cookies y Aviso de privacidad',exact:true})).toBeVisible();
});

// THE NOTICE FROM THE FIRST FRAME (2026-12-23). The server sends it hidden and the inline script of the root layout shows it
// before React to whoever has not answered. Here: the server's HTML, the real script, and hydration only when the test asks.
let serverHtml: string, hydrateScript: string;
test.beforeAll(async () => {
 const bundle=async(contents:string)=>(await build({stdin:{contents,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,jsx:'automatic',format:'iife',globalName:'harness',platform:'browser',tsconfig:'tsconfig.json',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'framework-boundaries',setup(b){
  b.onResolve({filter:/^(next-intl|@\/i18n\/navigation|next\/navigation)$/},args=>({path:args.path,namespace:'boundary'}));
  b.onLoad({filter:/.*/,namespace:'boundary'},args=>({contents:args.path==='next-intl'?`export const useLocale=()=>'es';`:args.path==='next/navigation'?`export const usePathname=()=>null;`:`import React from 'react'; export const Link=({children,...props})=>React.createElement('a',props,children);`,resolveDir:process.cwd()}));
 }}]})).outputFiles[0].text;
 const component=`import {CookiePreferences} from './src/components/privacy/cookie-preferences';`;
 const server=await bundle(`${component} import {renderToString} from 'react-dom/server.browser'; export const html=renderToString(<CookiePreferences/>);`);
 serverHtml=new Function('TextEncoder','MessageChannel',`${server};return harness.html;`)(TextEncoder,MessageChannel) as string;
 hydrateScript=await bundle(`${component} import {hydrateRoot} from 'react-dom/client'; hydrateRoot(document.getElementById('root'),<CookiePreferences/>);`);
});
async function openServerPage(page:import('playwright/test').Page,options:{native?:boolean;answered?:boolean;body?:string}={}){
 await page.setViewportSize({width:375,height:667});
 if(options.answered) await page.addInitScript(()=>{for(const p of ['analytics','advertising'])localStorage.setItem(`contratacr:consent:${p}:v1`,JSON.stringify({version:'2026-10-29',choice:'declined',at:new Date().toISOString()}));});
 await page.route('**/api/privacy/**',r=>r.fulfill({status:200,json:{ok:true}}));
 await page.route('**/cookie-harness',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><html lang="es"${options.native?' class="ccr-native-app"':''}><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><style>${COOKIE_NOTICE_PREPAINT_CSS}</style><script>${COOKIE_NOTICE_PREPAINT}</script></head><body><div id="root">${serverHtml}</div>${options.body??''}</body></html>`}));
 await page.goto('http://localhost/cookie-harness');
}
test('the notice is painted before React and does not move when React answers',async({page})=>{
 await openServerPage(page);
 const banner=page.locator('[data-cookie-banner]');await expect(banner).toBeVisible();
 const before=await banner.boundingBox();
 expect(await choicesOf(page)).toEqual([null,null]);
 await page.addScriptTag({content:hydrateScript});
 await expect(banner).not.toHaveAttribute('data-antes');
 await expect(banner).toBeVisible();
 expect(await banner.boundingBox()).toEqual(before);
 expect(await choicesOf(page)).toEqual([null,null]);
});
for(const [button,choice] of [['Cerrar','declined'],['Continuar','accepted']] as const) test(`a tap on ${button} before React hides the notice at once and is saved once React answers`,async({page})=>{
 await openServerPage(page);
 const banner=page.locator('[data-cookie-banner]');
 await banner.getByRole('button',{name:button,exact:true}).click();
 await expect(banner).toBeHidden();
 // Nothing is accepted without the component. A full reload before React: still answered, no second notice.
 expect(await choicesOf(page)).toEqual([null,null]);
 await page.reload();
 await expect(banner).toBeHidden();
 await page.addScriptTag({content:hydrateScript});
 await expect(banner).toHaveCount(0);
 const saved=await choicesOf(page);
 expect(saved.map(c=>c.choice)).toEqual([choice,choice]);
 expect(saved.map(c=>c.source)).toEqual(['click','click']);
});
test('whoever already answered never sees the notice, not even before React',async({page})=>{
 await openServerPage(page,{answered:true});
 const banner=page.locator('[data-cookie-banner]');
 await expect(banner).toBeHidden();
 await page.addScriptTag({content:hydrateScript});
 await expect(banner).toHaveCount(0);
});
test('native app: the notice waits for React, as before',async({page})=>{
 await openServerPage(page,{native:true});
 const banner=page.locator('[data-cookie-banner]');
 await expect(banner).toBeHidden();
 await page.addScriptTag({content:hydrateScript});
 await expect(banner).toBeVisible();
});
test('phones: the notice makes room for the first result and for a fixed contact strip before React',async({page})=>{
 await openServerPage(page,{body:`<div class="ccr-search-bottom-sheet" style="position:fixed;left:0;right:0;bottom:0;height:600px;transform:translate3d(0,max(0px,calc(600px - max(56dvh,min(var(--ccr-hoja-con-aviso,0px),70dvh)))),0)"><div class="ccr-search-card-slot" style="height:250px"></div><div class="ccr-search-card-slot" style="height:250px"></div></div>`});
 const notice=(await page.locator('[data-cookie-banner]').boundingBox())!,card=(await page.locator('.ccr-search-card-slot').first().boundingBox())!;
 expect(card.y+card.height).toBeLessThanOrEqual(notice.y+1);
 await page.unroute('**/cookie-harness');
 await openServerPage(page,{body:'<div class="ccr-barra-fija" style="position:fixed;left:0;right:0;bottom:0;height:90px"></div>'});
 const above=(await page.locator('[data-cookie-banner]').boundingBox())!;
 expect(above.y+above.height).toBeLessThanOrEqual(667-90+1);
});
