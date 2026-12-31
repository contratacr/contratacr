import { prefersNativeIosAppBanner } from '../../src/lib/mobile/smart-app-banner';
import { test, expect } from 'playwright/test';
import { loginAs, gotoOK, waitForInteractivePage } from './helpers';
import { canRunSeededRegression } from './seed';
import { createDisposableAccount, cleanupDisposableAccount } from './disposable-account';

for (const native of [false, true]) {
  test(`menu header travels with options and closes without displacing the page (${native ? 'native' : 'web'})`,async({page,context,baseURL})=>{
    test.skip((page.viewportSize()?.width ?? 1280) >= 1024, 'The mobile drawer is not rendered on desktop.');
    if(native){await context.addCookies([{name:'ccr_platform',value:'native',url:baseURL!}]);await page.addInitScript(()=>{localStorage.setItem('ccr:native-first-run-onboarding:v12','1');const bridge={isNativePlatform:()=>true};Object.defineProperty(window,'Capacitor',{configurable:true,get:()=>bridge,set:value=>{Object.assign(bridge,value);bridge.isNativePlatform=()=>true;}});});}
    await page.goto('/');
    const banner=page.getByTestId('mobile-app-download');
    const showsDownloadBanner=!native && !prefersNativeIosAppBanner(await page.evaluate(()=>navigator.userAgent));
    if(showsDownloadBanner)await expect(banner).toBeVisible();
    const button=page.getByRole('button',{name:'Abrir menú'}).filter({visible:true}).first();
    await button.click();
    const menu=page.getByRole('dialog',{name:'Menú',exact:true});await expect(menu).toBeVisible();
    const header=menu.locator('.ccr-menu-fila-superior'),body=menu.locator('.ccr-menu-cuerpo');
    // WebKit can advance the compositor between consecutive geometry reads.
    // Bracket the body read with header reads without weakening the shared-motion check.
    const samples=await menu.evaluate(el=>new Promise<{before:number;after:number;body:number}[]>(resolve=>{const result:{before:number;after:number;body:number}[]=[];let frames=0;const sample=()=>{const header=el.querySelector('.ccr-menu-fila-superior')!,body=el.querySelector('.ccr-menu-cuerpo')!;const before=header.getBoundingClientRect().x;const bodyX=body.getBoundingClientRect().x;const after=header.getBoundingClientRect().x;result.push({before,after,body:bodyX});if(++frames<12)requestAnimationFrame(sample);else resolve(result)};requestAnimationFrame(sample)}));
    for(const sample of samples){expect(sample.body).toBeGreaterThanOrEqual(Math.min(sample.before,sample.after)-1);expect(sample.body).toBeLessThanOrEqual(Math.max(sample.before,sample.after)+1);}
    await expect.poll(async()=>Math.round((await menu.boundingBox())!.x)).toBe(0);
    // The download notice must not leave a 76px empty band in the menu.
    expect(await header.evaluate(el=>parseFloat(getComputedStyle(el).paddingTop))).toBeLessThan(20);
    // 2026-12-11 («Menú: Categorías primero»): «Buscar servicios» left the menu; «Categorías» (link to /servicios) is the first row, after «Inicio» (2026-12-26).
    await expect(menu.getByRole('button',{name:'Buscar servicios',exact:true})).toHaveCount(0);
    const options=menu.getByRole('navigation').first().getByRole('link');
    await expect(options.first()).toHaveText('Inicio');await expect(options.first()).toHaveAttribute('href','/');
    const categories=options.nth(1);
    await expect(categories).toHaveText('Servicios');await expect(categories).toHaveAttribute('href','/servicios');
    // 2026-12-16: no stagger. Options and footer are visible as the curtain opens, with no entrance animation of their own.
    expect(await body.evaluate(el=>[...el.querySelectorAll(':scope > nav > *, :scope > :not(nav)')].filter(n=>n.getAnimations().length>0||getComputedStyle(n).opacity!=='1').length)).toBe(0);
    // Geometry is checked once the curtain and the ☰→X morph settle.
    await menu.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>undefined))));
    await menu.getByRole('button',{name:'Ayuda y soporte'}).click();
    const top=(await header.boundingBox())!.y;
    await body.evaluate(el=>{el.scrollTop=el.scrollHeight});
    expect((await header.boundingBox())!.y).toBe(top);
    const socials=menu.getByTestId('mobile-menu-social-links');
    // Owner 2026-12-30: no network at the foot; Instagram is inside «Ayuda y soporte», already open here.
    await expect(socials).toHaveAccessibleName('Síganos');
    const footer=menu.locator('[data-mobile-menu-footer]');
    // Owner 2026-12-26: «Inicio» is an option. 2026-12-30: the foot sits right under the last option and is reached by scrolling.
    await expect(menu.locator('[data-menu-home]')).toHaveText('Inicio');
    await body.evaluate(el=>{el.scrollTop=el.scrollHeight});
    const foot=(await footer.boundingBox())!;expect(foot.y+foot.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    await expect(footer.getByRole('button',{name:'English',exact:true})).toBeVisible();
    await expect(footer.getByRole('link')).toHaveCount(0);
    const link=socials.getByRole('link',{name:'Instagram',exact:true});
    await expect(socials.getByRole('link')).toHaveCount(1);
    await link.scrollIntoViewIfNeeded();
    await expect(link).toHaveAttribute('href','https://www.instagram.com/contratacr/');await expect(link).toHaveAttribute('target','_blank');await expect(link).toHaveAttribute('rel','noopener noreferrer');
    expect(Math.round((await link.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
    await page.keyboard.press('Tab');
    expect(await menu.evaluate(el=>el.contains(document.activeElement))).toBe(true);
    await menu.getByRole('button',{name:'Cerrar menú'}).click();
    await expect(menu).toBeHidden();
    if(showsDownloadBanner)await expect(banner).toBeVisible();
    // 2026-12-11: the search sheet is opened from the page's own search field («¿Qué necesita?» on the home), not from the menu.
    await expect(async()=>{await page.getByRole('combobox',{name:'¿Qué necesita?',exact:true}).filter({visible:true}).first().click();await expect(page.locator('.ccr-native-search-panel')).toBeVisible({timeout:1500});}).toPass({timeout:15000});
    await expect(page.locator('.ccr-native-search-panel input').first()).toBeFocused();
    await page.locator('.ccr-native-search-panel').getByRole('button',{name:'Volver',exact:true}).click();
    await expect(page.locator('.ccr-native-search-panel')).toBeHidden();
    // «Categorías» closes the menu and opens the categories page.
    await button.click();
    await menu.getByRole('link',{name:'Servicios',exact:true}).click();
    await expect(menu).toBeHidden();
    await expect(page).toHaveURL(/\/servicios(?:\?|$)/);
    if(process.env.MENU_EVIDENCE_DIR){await button.click();await expect.poll(async()=>Math.round((await menu.boundingBox())!.x)).toBe(0);await page.screenshot({path:`${process.env.MENU_EVIDENCE_DIR}/${test.info().project.name}-${native?'native':'web'}.png`});await footer.screenshot({path:`${process.env.MENU_EVIDENCE_DIR}/${test.info().project.name}-${native?'native':'web'}-footer.png`});}
  });
}

for (const native of [false, true]) {
  test(`signed-in menu: account block above, language and sign-out right under the options (${native ? 'native' : 'web'})`, async ({page,context,baseURL}) => {
    test.skip((page.viewportSize()?.width ?? 1280) >= 1024, 'Mobile menu');
    test.skip(!canRunSeededRegression(), 'Isolated TEST account required');
    if (native) {
      await context.addCookies([{name:'ccr_platform',value:'native',url:baseURL!}]);
      await page.addInitScript(()=>localStorage.setItem('ccr:native-first-run-onboarding:v12','1'));
    }
    const account=await createDisposableAccount({prefix:'menu-footer'});
    try {
      await loginAs(page,account.email,account.password);
      await gotoOK(page,'/');await waitForInteractivePage(page);
      await page.getByRole('button',{name:'Abrir menú',exact:true}).filter({visible:true}).click();
      const menu=page.getByRole('dialog',{name:'Menú',exact:true});
      const body=menu.locator('.ccr-menu-cuerpo');
      await expect(menu).toBeVisible();
      await menu.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>undefined))));
      await body.evaluate(el=>{el.scrollTop=el.scrollHeight});
      const footer=menu.locator('[data-mobile-menu-footer]');
      const actions=footer.locator('[data-mobile-menu-account-actions]');
      await expect(actions.getByRole('button',{name:'English',exact:true})).toBeVisible();
      // 2026-12-11 («Menú en una sola pantalla», «Salir sin rojo»): the sign-out button is «Salir», as in Mi panel.
      await expect(actions.getByRole('button',{name:'Salir',exact:true})).toBeVisible();
      await expect(footer.getByRole('link')).toHaveCount(0);
      // Owner 2026-12-31: the account is the first row, like the rest: photo or person icon, «Mi panel», no arrow.
      const cuenta=menu.locator('[data-menu-account]');
      await expect(cuenta).toHaveCount(1);
      await expect(cuenta).toHaveAttribute('href',/\/dashboard\/profesional\?mode=(use|offer)$/);
      await expect(cuenta).toHaveText('Mi panel');
      expect(await cuenta.evaluate(el=>!!el.closest('[data-menu-filas]')&&el.classList.contains('ccr-menu-fila')&&el.parentElement!.firstElementChild===el)).toBe(true);
      await expect(menu.getByRole('navigation').first().getByRole('link',{name:'Mi panel',exact:true})).toHaveCount(1);
      // Line icons with no circle behind, no arrows on the rows that only navigate, the same thin line under every row.
      const filas=await menu.locator('[data-menu-filas] .ccr-menu-fila').evaluateAll(rows=>rows.map(row=>{
        const icon=getComputedStyle(row.querySelector('.ccr-menu-icono')!),css=getComputedStyle(row);
        return {fondo:icon.backgroundColor,imagen:icon.backgroundImage,color:icon.color,linea:`${css.borderBottomWidth} ${css.borderBottomColor}`,flecha:getComputedStyle(row,'::after').content,svgs:row.querySelectorAll('svg,.ccr-menu-icono img').length,abre:row.hasAttribute('aria-expanded')};
      }));
      expect(filas.length).toBeGreaterThanOrEqual(7);
      for(const fila of filas){
        expect(fila).toMatchObject({fondo:'rgba(0, 0, 0, 0)',imagen:'none',color:'rgb(22, 37, 67)',linea:'1px rgb(229, 233, 238)',flecha:'none'});
        expect(fila.svgs).toBe(fila.abre?2:1);
      }
      // English and «Salir» are plain text right under the last row: English on the left, «Salir» on the right.
      const geometry=await footer.evaluate(el=>{
        const [language,signOut]=[...el.querySelectorAll('[data-mobile-menu-account-actions] button')].map(b=>b.getBoundingClientRect());
        const middle=(r:DOMRect)=>r.top+r.height/2;
        return {background:getComputedStyle(el).backgroundColor,border:getComputedStyle(el).borderTopWidth,overflow:el.scrollWidth>el.clientWidth,
          sameLine:Math.abs(middle(language)-middle(signOut)),order:language.right<=signOut.left,
          bottom:signOut.bottom,viewport:innerHeight,
          gap:language.top-[...el.closest('.ccr-menu-cuerpo')!.querySelectorAll('[data-menu-filas] .ccr-menu-fila')].at(-1)!.getBoundingClientRect().bottom,
          buttons:[...el.querySelectorAll('button')].map(b=>{const css=getComputedStyle(b);return `${css.borderTopWidth} ${css.backgroundColor} ${css.color} ${css.fontSize} ${css.fontWeight}`}),
          targets:[...el.querySelectorAll('a,button')].map(a=>({width:a.getBoundingClientRect().width,height:a.getBoundingClientRect().height}))};
      });
      expect(geometry.background).toBe('rgb(255, 255, 255)');expect(geometry.border).toBe('0px');
      expect(geometry.overflow).toBe(false);
      expect(geometry.gap).toBeGreaterThanOrEqual(0);expect(geometry.gap).toBeLessThanOrEqual(12);
      expect(geometry.buttons).toEqual(Array(2).fill('0px rgba(0, 0, 0, 0) rgb(22, 37, 67) 15px 600'));
      expect(geometry.sameLine).toBeLessThan(1);expect(geometry.order).toBe(true);
      expect(geometry.bottom).toBeLessThanOrEqual(geometry.viewport-16);
      for(const target of geometry.targets){expect(Math.round(target.width)).toBeGreaterThanOrEqual(44);expect(Math.round(target.height)).toBeGreaterThanOrEqual(44);}
      if(process.env.MENU_EVIDENCE_DIR) {
        const prefix=`${process.env.MENU_EVIDENCE_DIR}/${test.info().project.name}-${native?'native':'web'}`;
        await page.screenshot({path:`${prefix}-con-sesion.png`});
        const help=await menu.getByRole('button',{name:'Ayuda y soporte',exact:true}).boundingBox();
        const viewport=page.viewportSize()!;
        const y=Math.max(0,Math.floor(help!.y)-12);
        await page.screenshot({path:`${prefix}-detalle.png`,clip:{x:0,y,width:viewport.width,height:viewport.height-y}});
      }
      await page.setViewportSize({width:320,height:568});
      await body.evaluate(el=>{el.scrollTop=el.scrollHeight});
      const smallLast=await actions.getByRole('button',{name:'Salir',exact:true}).boundingBox();
      expect(smallLast!.y+smallLast!.height).toBeLessThanOrEqual(552);
      await expect.poll(()=>footer.evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(false);
      // Unfolded help on a small phone: everything is still reached by scrolling.
      await menu.getByRole('button',{name:'Ayuda y soporte',exact:true}).click();
      for(const target of [menu.getByText('Política de privacidad',{exact:true}),actions.getByRole('button',{name:'Salir',exact:true})]){await target.scrollIntoViewIfNeeded();await expect(target).toBeInViewport({ratio:1});}
      await actions.getByRole('button',{name:'English',exact:true}).click();
      await expect(page).toHaveURL(/\/en(?:\/|$)/);
      await waitForInteractivePage(page);
      // The menu stays open through the language change (owner 2026-12-23): it is already there, in English.
      const english=page.getByRole('dialog',{name:'Menu',exact:true});
      await expect(english).toBeVisible();
      await english.locator('.ccr-menu-cuerpo').evaluate(el=>{el.scrollTop=el.scrollHeight});
      await expect(english.getByRole('button',{name:'Español',exact:true})).toBeVisible();
      const help=english.getByRole('button',{name:'Help and support',exact:true});
      if((await help.getAttribute('aria-expanded'))!=='true')await help.click();
      await expect(english.getByRole('navigation',{name:'Follow us',exact:true})).toBeVisible();
      await english.getByRole('button',{name:'Log out',exact:true}).click();
      await page.getByRole('button',{name:'Open menu',exact:true}).filter({visible:true}).click();
      await expect(page.getByRole('dialog',{name:'Menu',exact:true}).getByRole('button',{name:'Log out',exact:true})).toHaveCount(0);
    } finally {await cleanupDisposableAccount(account);}
  });
}

// QA 2026-12-23: with the menu open, the browser's back left the page with the menu on top. The menu now has one entry of
// the history while it is open (src/lib/cerrar-con-atras.ts): back closes it, the X takes that entry with it, and the next
// back leaves the page as always.
test('the browser back closes the menu, and a menu closed by its X leaves no entry behind', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1280) >= 1024, 'The mobile drawer is not rendered on desktop.');
  await page.addInitScript(() => localStorage.setItem('ccr:native-first-run-onboarding:v12', '1'));
  const profundidad = () => page.evaluate(() => Number(history.state?.ccrCapa ?? 0));
  const atras = () => page.evaluate(() => history.back());
  await gotoOK(page, '/ayuda');
  await gotoOK(page, '/');
  await waitForInteractivePage(page);
  const boton = page.getByRole('button', { name: 'Abrir menú' }).filter({ visible: true }).first();
  const menu = page.getByRole('dialog', { name: 'Menú', exact: true });

  await boton.click(); await expect(menu).toBeVisible(); await expect.poll(profundidad).toBe(1);
  await atras();
  await expect(menu).toBeHidden(); await expect.poll(profundidad).toBe(0);
  expect(new URL(page.url()).pathname).toBe('/');

  await boton.click(); await expect(menu).toBeVisible(); await expect.poll(profundidad).toBe(1);
  await menu.getByRole('button', { name: 'Cerrar menú' }).click();
  await expect(menu).toBeHidden(); await expect.poll(profundidad).toBe(0);
  // Escape closes it the same way.
  await boton.click(); await expect(menu).toBeVisible(); await expect.poll(profundidad).toBe(1);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden(); await expect.poll(profundidad).toBe(0);

  // A menu link opens its page; back from it returns to this page, with the menu closed and nothing left over.
  await boton.click(); await expect(menu).toBeVisible();
  await menu.getByRole('link', { name: 'Servicios', exact: true }).click();
  await expect(page).toHaveURL(/\/servicios(?:\?|$)/); await expect(menu).toBeHidden();
  await atras();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/');
  await expect.poll(profundidad).toBe(0); await expect(menu).toBeHidden();

  // One more back leaves the page, as always.
  await atras();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/ayuda');
});

// Sections mount two navbars (one per width) and both hear the same «open» event: only the one on screen takes an entry.
test('a section with two navbars adds a single history entry for the menu', async ({ page }) => {
  // WebKit skips an entry added without a tap (cerrar-con-atras.ts), and here nothing is tapped before.
  test.skip(test.info().project.name.startsWith('webkit'), 'On iPhone the entry waits for the first tap.');
  test.skip((page.viewportSize()?.width ?? 1280) >= 1024, 'The mobile drawer is not rendered on desktop.');
  await page.addInitScript(() => localStorage.setItem('ccr:native-first-run-onboarding:v12', '1'));
  const profundidad = () => page.evaluate(() => Number(history.state?.ccrCapa ?? 0));
  await gotoOK(page, '/ayuda');
  await gotoOK(page, '/servicios');
  await waitForInteractivePage(page);
  const menu = page.getByRole('dialog', { name: 'Menú', exact: true }).filter({ visible: true });
  await page.evaluate(() => window.dispatchEvent(new Event('ccr:open-mobile-menu')));
  await expect(menu).toHaveCount(1);
  await expect.poll(profundidad).toBe(1);
  await page.waitForTimeout(400);
  expect(await profundidad()).toBe(1);
  await page.evaluate(() => history.back());
  await expect(menu).toHaveCount(0); await expect.poll(profundidad).toBe(0);
  expect(new URL(page.url()).pathname).toBe('/servicios');
  await page.evaluate(() => history.back());
  await expect.poll(() => new URL(page.url()).pathname).toBe('/ayuda');
});

// 30-Dec-2026 (owner): every row has one comfortable height (52 to 60 px), never stretched to fill the screen, and the foot follows the
// last one; what does not fit scrolls.
for (const native of [false, true]) for (const signedIn of [false, true]) {
  test(`the rows of the menu are one comfortable height and the foot follows them (${native ? 'native' : 'web'}, ${signedIn ? 'signed in' : 'visitor'})`, async ({ page, context, baseURL }) => {
    test.skip((page.viewportSize()?.width ?? 1280) >= 1024, 'Mobile menu');
    test.skip(signedIn && !canRunSeededRegression(), 'Isolated TEST account required');
    if (native) {
      await context.addCookies([{ name: 'ccr_platform', value: 'native', url: baseURL! }]);
      await page.addInitScript(() => localStorage.setItem('ccr:native-first-run-onboarding:v12', '1'));
    }
    const account = signedIn ? await createDisposableAccount({ prefix: 'menu-rows' }) : null;
    try {
      if (account) await loginAs(page, account.email, account.password);
      await gotoOK(page, '/'); await waitForInteractivePage(page);
      await page.getByRole('button', { name: 'Abrir menú', exact: true }).filter({ visible: true }).first().click();
      const menu = page.getByRole('dialog', { name: 'Menú', exact: true }); await expect(menu).toBeVisible();
      const medir = () => menu.evaluate(el => {
        const rows = [...el.querySelectorAll('.ccr-menu-fila')].map(f => f.getBoundingClientRect()), body = el.querySelector('.ccr-menu-cuerpo')!;
        return { n: rows.length, min: Math.min(...rows.map(r => r.height)), max: Math.max(...rows.map(r => r.height)), gap: el.querySelector('[data-menu-pie]')!.getBoundingClientRect().top - rows.at(-1)!.bottom, sideways: body.scrollWidth > body.clientWidth };
      });
      for (const [width, height] of [[402, 874], [375, 667], [440, 956], [320, 568]]) {
        await page.setViewportSize({ width, height });
        await expect.poll(async () => { const m = await medir(); return m.max - m.min; }).toBeLessThan(1);
        const m = await medir();
        expect(m.min).toBeGreaterThanOrEqual(51.5);
        expect(m.max).toBeLessThanOrEqual(60.5);
        expect(Math.abs(m.gap)).toBeLessThan(2);
        expect(m.sideways).toBe(false);
        if (process.env.MENU_SHOTS) await page.screenshot({ path: `${process.env.MENU_SHOTS}/${native ? 'app' : 'web'}-${signedIn ? 'cuenta' : 'visita'}-${width}.png` });
      }
      // Unfolding the help does not move the rows above it.
      await page.setViewportSize({ width: 402, height: 874 });
      const before = await medir(); await menu.getByRole('button', { name: 'Ayuda y soporte' }).click();
      await expect(menu.getByText('Términos de uso')).toBeVisible();
      expect(Math.abs((await medir()).max - before.max)).toBeLessThan(0.5);
      if (process.env.MENU_SHOTS) await page.screenshot({ path: `${process.env.MENU_SHOTS}/${native ? 'app' : 'web'}-${signedIn ? 'cuenta' : 'visita'}-ayuda.png` });
    } finally { if (account) await cleanupDisposableAccount(account); }
  });
}

// 27-Dec-2026 (Isaac), with the fixed row height of 30-Dec-2026: signed out, every option and both buttons are reached (by scrolling
// inside the menu when the screen is short), and opening it on a scrolled page does not
// fix the page, which made Safari's toolbar grow back and the two buttons of the foot jump.
test('signed out, the whole menu is reachable and the page behind stays still', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1280) >= 1024, 'Mobile menu');
  await gotoOK(page, '/'); await waitForInteractivePage(page);
  // Scrolled again until it holds: a page still arriving can take a single scroll back to the top.
  await expect.poll(() => page.evaluate(() => { window.scrollTo(0, 900); return window.scrollY; })).toBeGreaterThan(500);
  await page.getByRole('button', { name: 'Abrir menú', exact: true }).filter({ visible: true }).first().click();
  const menu = page.getByRole('dialog', { name: 'Menú', exact: true }); await expect(menu).toBeVisible();
  // Sizes that Safari leaves for the page: iPhone 13 to 17, Plus and SE with the toolbar on sight.
  for (const [width, height] of [[390, 664], [402, 681], [430, 739], [375, 553]]) {
    await page.setViewportSize({ width, height });
    for (const nombre of ['Registrarme', 'Ingresar']) {
      const enlace = menu.getByRole('link', { name: nombre, exact: true });
      await enlace.scrollIntoViewIfNeeded();
      await expect(enlace, `${width}x${height}`).toBeInViewport({ ratio: 1 });
    }
    await menu.getByRole('button', { name: 'English', exact: true }).scrollIntoViewIfNeeded();
    await expect(menu.getByRole('button', { name: 'English', exact: true })).toBeInViewport({ ratio: 1 });
    if (process.env.MENU_SHOTS) await page.screenshot({ path: `${process.env.MENU_SHOTS}/cabe-${width}x${height}.png` });
  }
  expect(await page.evaluate(() => document.body.style.position)).not.toBe('fixed');
  const antes = await page.evaluate(() => window.scrollY); expect(antes).toBeGreaterThan(300);
  await page.mouse.move(100, 300); await page.mouse.wheel(0, 600).catch(() => {}); // Mobile WebKit has no wheel.
  await page.waitForTimeout(300);
  expect(Math.abs(await page.evaluate(() => window.scrollY) - antes)).toBeLessThan(2);
});
