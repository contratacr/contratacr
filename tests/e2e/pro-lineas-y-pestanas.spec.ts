import {expect,test,type Page} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {ownerFixture,local,origin} from './pro-round2-fixture';

// Owner 2026-12-31: a loose line at the end of a section or under an empty notice, and the tabs of a section cut by the header.
const sueltas=(page:Page)=>page.evaluate(()=>{
 const main=document.querySelector('#contenido')!,visible=(e:Element)=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 const contenido=[...main.querySelectorAll('h2,h3,p,a,button,input,span,label')].filter(visible).map(e=>e.getBoundingClientRect().top);
 // A flat line with nothing left below it.
 return [...main.querySelectorAll('*')].filter(e=>{const c=getComputedStyle(e);return visible(e)&&c.borderBottomWidth==='1px'&&c.borderBottomColor==='rgb(236, 238, 241)';})
  .filter(e=>!contenido.some(top=>top>=e.getBoundingClientRect().bottom-1)).map(e=>e.tagName+' '+e.textContent?.slice(0,40));
});

test.describe('Mi negocio: no loose lines, whole tabs',()=>{
 test.beforeEach(({},info)=>{local(info.project.use.baseURL);test.setTimeout(600000);});

 test('empty sections end without a line and the tabs stay under the header',async({page})=>{
  await page.setViewportSize({width:390,height:560});await page.addInitScript(()=>localStorage.setItem('pro-simple-mode','true'));
  const f=await ownerFixture(page.context(),'lin'+randomBytes(3).toString('hex'),doc=>{doc.clients.push({...doc.clients[0],id:doc.clients[0].id+'-b',name:'Segundo cliente',email:'segundo@example.test'});});
  try{
   await f.db.from('pro_business_prefs').upsert({user_id:f.owner.id,simple_mode:true}).throwOnError();
   for(const [tab,listo] of [['pro_billing','.ccr-empty-state'],['pro_payments','.ccr-empty-state'],['pro_clients','[data-pro-kept="pro_clients"]'],['pro_company&empresa=perfil','[data-pro-kept="pro_company"] h3'],['pro_company&empresa=contabilidad','[data-accounting-csv]']]){
    await page.goto(`${origin}/es/dashboard/pro?tab=${tab}`,{timeout:180000});await expect(page.locator(listo).filter({visible:true}).first(),tab).toBeVisible({timeout:120000});
    await expect.poll(()=>sueltas(page),{message:tab,timeout:15000}).toEqual([]);
    // Between two rows the line stays.
    if(tab==='pro_clients'){await expect(page.locator('#contenido article').filter({visible:true})).toHaveCount(2);expect(await page.locator('#contenido article').filter({visible:true}).first().evaluate(e=>getComputedStyle(e).borderBottomWidth)).toBe('1px');await page.screenshot({path:test.info().outputPath('clientes.png')});}
   }
   for(const tab of ['pro_billing','pro_expenses']){
    await page.goto(`${origin}/es/dashboard/pro?tab=${tab}`,{timeout:180000});
    const pestanas=page.locator('[data-filter-layout="vistas"]').filter({visible:true});await expect(pestanas,tab).toBeVisible({timeout:120000});
    await expect(page.locator('.ccr-empty-state').filter({visible:true}).first()).toBeVisible({timeout:120000});
    await page.evaluate(()=>window.scrollTo({top:400,behavior:'instant'}));await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(80);
    const cabecera=await page.locator('[data-negocio-cabecera]').boundingBox(),caja=await pestanas.boundingBox();
    expect(Math.abs(caja!.y-(cabecera!.y+cabecera!.height)),tab).toBeLessThanOrEqual(1);
    // Nothing is drawn over them.
    expect(await pestanas.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/4,r.y+r.height/2));}),tab).toBe(true);
    await page.screenshot({path:test.info().outputPath(tab+'.png')});
   }
  }finally{await f.cleanup();}
 });
});
