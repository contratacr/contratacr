import {test,expect,type Locator} from 'playwright/test';
import {gotoOK,waitForInteractivePage} from './helpers';

// «¿Cómo ofrece sus servicios?» on phones (owner 2026-12-07): the tap on «Ofrezco servicios» used to leave :hover stuck
// on the «Profesional» card that renders under the finger, so it looked selected. Hover rules of .ccr-tarjeta-rol now
// apply only with (hover: hover) and (pointer: fine), and the step moves focus to its heading, never to a card.
// Cards are «Profesional» / «Negocio», each with one subtitle line.
test.beforeEach(({},info)=>{test.skip(!info.project.name.includes('mobile'),'touch devices only');});

async function settled(card:Locator){
 await expect.poll(()=>card.evaluate(el=>el.getAnimations({subtree:true}).filter(a=>a.playState==='running').length)).toBe(0);
 return card.evaluate(el=>{const s=getComputedStyle(el);return {transform:s.transform,shadow:s.boxShadow};});
}

test('kind step on touch: no card looks hovered or raised, focus is on the heading',async({page})=>{
 await gotoOK(page,'/registro');
 await waitForInteractivePage(page);
 await page.locator('[data-register-pro]').tap();
 const kind=page.locator('[data-register-pro-kind]');
 await expect(kind.getByRole('heading',{name:'¿Cómo ofrece sus servicios?'})).toBeVisible();
 const cards=kind.locator('[data-register-pro-kind-option]');
 await expect(cards).toHaveText([/^Profesional\s*Con su nombre$/,/^Negocio\s*Agregar o reclamar mi negocio$/]);
 // The finger stays where «Ofrezco servicios» was: a pointer resting on each card must not raise it on touch.
 for(const card of await cards.all()){
  await card.hover();const style=await settled(card);
  expect(['none','matrix(1, 0, 0, 1, 0, 0)']).toContain(style.transform);
  expect(style.shadow).not.toContain('-28px');
 }
 await expect(page.locator('[data-pro-kind-heading]')).toBeFocused();
 expect(await page.evaluate(()=>!!document.activeElement?.closest('[data-register-pro-kind-option]'))).toBe(false);
 expect(await page.evaluate(()=>matchMedia('(hover: hover) and (pointer: fine)').matches)).toBe(false);
});
