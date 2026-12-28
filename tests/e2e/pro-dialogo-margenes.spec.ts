import {test,expect} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {gotoOK} from './helpers';
import {ownerFixture,local,origin} from './pro-round2-fixture';

// Owner 2026-12-28: «¿Descartar cambios de la solicitud?» had a white strip under its buttons on the iPhone (the safe
// area was reserved twice in a dialog that never touches the edge). Under the buttons, the same margin as at the sides.
for(const app of [false,true])test(`Discard dialog: the margin under the buttons equals the side margin (${app?'app on an iPhone with home bar':'web'})`,async({page},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 await page.setViewportSize({width:390,height:844});
 const f=await ownerFixture(page.context(),'margen'+randomBytes(3).toString('hex'));
 try{
  await gotoOK(page,`${origin}/es/dashboard/pro?tab=pro_leads`);
  const add=page.getByRole('button',{name:'Agregar solicitud',exact:true}).first();await expect(add).toBeEnabled({timeout:90000});await add.click();
  const editor=page.getByRole('dialog',{name:'Agregar solicitud',exact:true});await expect(editor).toBeVisible({timeout:60000});
  await editor.getByRole('textbox',{name:'Servicio o proyecto'}).fill('Pintura de sala');
  // The home bar of an iPhone: env() is 0 in the browser, so the variable stands in for it.
  if(app)await page.evaluate(()=>{document.documentElement.classList.add('ccr-native-app');document.documentElement.style.setProperty('--ccr-safe-bottom','34px');});
  await editor.getByRole('button',{name:'Cerrar',exact:true}).first().click();
  const dialog=page.getByRole('dialog',{name:'¿Descartar cambios de la solicitud?',exact:true});await expect(dialog).toBeVisible();
  await page.waitForTimeout(600);
  const margins=await dialog.evaluate(node=>{const box=node.getBoundingClientRect(),footer=node.querySelector('.ccr-pie-modal')!,f=footer.getBoundingClientRect(),all=[...footer.querySelectorAll('button')].map(b=>b.getBoundingClientRect());
   return {left:Math.min(...all.map(r=>r.left))-box.left,right:box.right-Math.max(...all.map(r=>r.right)),bottom:box.bottom-Math.max(...all.map(r=>r.bottom)),top:Math.min(...all.map(r=>r.top))-f.top};});
  await info.attach('margins',{body:JSON.stringify(margins),contentType:'application/json'});
  await dialog.screenshot({path:info.outputPath('discard.png')});
  if(process.env.ROUND2_SHOTS_DIR)await page.screenshot({path:`${process.env.ROUND2_SHOTS_DIR}/descartar-solicitud-${app?'app':'web'}-390.png`});
  expect(Math.abs(margins.bottom-margins.left),JSON.stringify(margins)).toBeLessThanOrEqual(1.5);
  expect(Math.abs(margins.right-margins.left),JSON.stringify(margins)).toBeLessThanOrEqual(1.5);
  expect(Math.abs(margins.top-margins.bottom),JSON.stringify(margins)).toBeLessThanOrEqual(2);
 }finally{await f.cleanup();}
});
