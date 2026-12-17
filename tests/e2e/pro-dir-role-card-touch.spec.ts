import {test,expect,type Locator} from 'playwright/test';
import {gotoOK,waitForInteractivePage} from './helpers';

// «¿Cómo quiere empezar?» on phones: hover rules of .ccr-tarjeta-rol apply only with (hover: hover) and (pointer: fine),
// so a finger resting on a card never leaves it looking raised (owner 2026-12-07). One registration (owner 2026-12-16):
// the two cards say only «Ofrezco servicios» / «Busco servicios»; there is no second «Profesional / Negocio» question.
test.beforeEach(({},info)=>{test.skip(!info.project.name.includes('mobile'),'touch devices only');});

async function settled(card:Locator){
 await expect.poll(()=>card.evaluate(el=>el.getAnimations({subtree:true}).filter(a=>a.playState==='running').length)).toBe(0);
 return card.evaluate(el=>{const s=getComputedStyle(el);return {transform:s.transform,shadow:s.boxShadow};});
}

test('choice on touch: no card looks hovered or raised, and the cards use the person’s words',async({page})=>{
 await gotoOK(page,'/registro');
 await waitForInteractivePage(page);
 const cards=page.locator('[data-register-pro],[data-register-client]');
 await expect(cards).toHaveText([/^\s*Ofrezco servicios\s*$/,/^\s*Busco servicios\s*$/]);
 for(const card of await cards.all()){
  await card.hover();const style=await settled(card);
  expect(['none','matrix(1, 0, 0, 1, 0, 0)']).toContain(style.transform);
  expect(style.shadow).not.toContain('-28px');
 }
 expect(await page.evaluate(()=>matchMedia('(hover: hover) and (pointer: fine)').matches)).toBe(false);
 await page.locator('[data-register-pro]').tap();
 await page.waitForURL(/\/registro\/profesional$/);
});
