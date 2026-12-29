import {expect,test,type Page} from 'playwright/test';
import {ownerFixture,origin} from './pro-round2-fixture';

/**
 * Opening a project from the list, its sections, and coming back (owner 2026-12-29: «abrir un proyecto parpadea»): no document
 * load, the frame does not move, the list comes back as it was, and what is painted neither changes nor jumps.
 * The page is sampled on every animation frame, so a state that lasts one frame is seen too.
 */
type Sample={at:number;title:string;titleTop:number;client:string;clientTop:number;period:string;periodLeft:number;stage:string;skeleton:'opening'|'none';content:boolean;nextTop:number;asideLeft:number;blank:boolean};
async function record(page:Page){
 await page.evaluate(()=>{
  const w=window as unknown as {__samples:unknown[];__stop:boolean};w.__samples=[];w.__stop=false;const start=performance.now();
  const seen=(selector:string)=>[...document.querySelectorAll<HTMLElement>(selector)].find(node=>node.getClientRects().length>0&&getComputedStyle(node).visibility==='visible');
  const top=(node?:HTMLElement)=>node?Math.round(node.getBoundingClientRect().top+window.scrollY):-1;
  const look=()=>{
   const title=seen('[data-panel-section-title]'),client=seen('[data-job-client]'),period=seen('[data-work-period]'),opening=seen('[data-job-opening]'),next=seen('[data-work-next-step]'),aside=seen('[data-negocio-lateral]');
   w.__samples.push({at:Math.round(performance.now()-start),title:title?.textContent??'',titleTop:top(title),client:client?.textContent??'',clientTop:top(client),period:period?.textContent??'',periodLeft:period?Math.round(period.getBoundingClientRect().left):-1,stage:seen('[data-work-stage]')?.textContent??'',skeleton:opening?'opening':'none',content:!!seen('[data-job-page]'),nextTop:top(next),asideLeft:aside?Math.round(aside.getBoundingClientRect().left):-1,blank:!title});
   if(!w.__stop)requestAnimationFrame(look);
  };look();
 });
}
async function samples(page:Page):Promise<Sample[]>{return page.evaluate(()=>{const w=window as unknown as {__samples:Sample[];__stop:boolean};w.__stop=true;return w.__samples;});}
const said=(values:(string|number)[])=>values.filter((value,index)=>value!==''&&value!==-1&&value!==values[index-1]);
const once=(list:Sample[],key:keyof Sample)=>said([...new Set(list.map(item=>item[key] as string|number))]);

async function world(page:Page){
 const start=new Date(Date.now()-86400000),end=new Date(start.getTime()+7200000);
 return ownerFixture(page.context(),'apertura',(document,{workId,clientId})=>{
  document.work=[{...document.work[0]!,id:workId,clientId,stage:'scheduled',start:start.toISOString(),end:end.toISOString()},
   ...Array.from({length:14},(_,index)=>({...document.work[0]!,id:crypto.randomUUID(),service:'Proyecto de relleno '+(index+1)}))];
 });
}
for(const width of [390,1280])test(`a project opens over its list and comes back without a reload or a jump (${width})`,async({page})=>{
 test.setTimeout(240000);page.setDefaultNavigationTimeout(90000);await page.setViewportSize({width,height:900});
 const f=await world(page),asked:string[]=[];
 page.on('request',request=>{const url=new URL(request.url());if(/^\/api\/pro\/(agenda|field-flow|work-header)$/.test(url.pathname)&&request.method()==='GET')asked.push(url.pathname.slice(9)+url.search);});
 try{
  // The first visit loads the code; what is measured is the next opening, as in daily use.
  await page.goto(`${origin}/es/dashboard/pro/trabajo/${f.workId}`);await expect(page.locator('[data-job-gate="open"]')).toBeVisible({timeout:90000});
  await page.goto(`${origin}/es/dashboard/pro?tab=pro_projects`);
  const row=page.locator(`[data-project-card="${f.workId}"]`);await expect(row).toBeVisible({timeout:60000});
  await page.locator('[data-projects-search]').filter({visible:true}).first().fill('cocina');await expect(page.locator('[data-project-card]')).toHaveCount(1);
  await page.locator('[data-projects-search]').filter({visible:true}).first().fill('');await expect(page.locator('[data-project-card]').nth(10)).toBeVisible();
  await row.scrollIntoViewIfNeeded();await page.waitForTimeout(700);
  await page.evaluate(()=>{(window as unknown as {__same:boolean}).__same=true;});
  const placed=await row.evaluate(node=>node.getBoundingClientRect().top),listTitle=await page.locator('[data-panel-section-title]').filter({visible:true}).evaluate(node=>node.getBoundingClientRect().top);

  asked.length=0;await record(page);
  const shots=process.env.SHOTS;let shooting=!!shots;const series=(async()=>{for(let i=0;shooting&&i<14;i++){await page.screenshot({path:`${shots}/${width}-${String(i).padStart(2,'0')}.png`,caret:'initial'});await page.waitForTimeout(60);}})();
  await row.getByText('Remodelación de cocina apertura').click();
  await expect(page.locator('[data-job-gate="open"]')).toBeVisible({timeout:30000});await page.waitForTimeout(1500);shooting=false;await series;
  const open=await samples(page),after=open.slice(open.findIndex(item=>item.title==='Remodelación de cocina apertura'));
  expect(await page.evaluate(()=>(window as unknown as {__same?:boolean}).__same),'no document load').toBe(true);
  expect(new URL(page.url()).pathname).toMatch(new RegExp('/dashboard/pro/trabajo/'+f.workId+'$'));
  expect(open.every(item=>!item.blank),'the frame never leaves').toBe(true);
  expect(once(open,'title')).toEqual(['Proyectos','Remodelación de cocina apertura']);
  expect(new Set(open.map(item=>item.asideLeft)).size,'the menu does not move').toBe(1);
  expect(new Set(after.map(item=>item.titleTop)).size).toBe(1);
  for(const key of ['client','period','clientTop','periodLeft','stage','nextTop'] as const)expect(once(after,key),key+' is painted once and stays').toHaveLength(1);
  expect(after[0]!.client,'the customer comes with the row').toBe('Cliente ronda apertura');expect(after[0]!.period).not.toBe('');
  const waits=said(after.map(item=>item.skeleton));expect(waits.lastIndexOf('opening'),'one skeleton, never again after the content').toBeLessThanOrEqual(0);
  expect(asked.filter(item=>item.startsWith('agenda')),'the record is asked once').toEqual(['agenda?id='+f.workId]);
  expect(asked.filter(item=>item.startsWith('field-flow')).length).toBeLessThanOrEqual(1);
  expect(asked.filter(item=>item.startsWith('work-header'))).toHaveLength(1);

  // A section, and back to the project.
  await record(page);await page.locator('[data-job-workspace-nav]').getByRole('button',{name:'Contratos',exact:true}).click();
  await expect(page.locator('[data-panel-section-title]').filter({visible:true})).toHaveText('Contratos');await page.waitForTimeout(800);
  await page.locator('[data-native-back="dashboard-section"],[data-panel-desktop-back]').filter({visible:true}).click();
  await expect(page.locator('[data-job-workspace-nav]')).toBeVisible();await page.waitForTimeout(500);
  const section=await samples(page);expect(once(section,'title')).toEqual(['Remodelación de cocina apertura','Contratos']);
  expect(section.every(item=>!item.blank&&item.skeleton==='none')).toBe(true);
  // Each of the two screens has its own place for the customer (a section also says the project's name), and keeps it.
  for(const title of once(section,'title'))expect(once(section.filter(item=>item.title===title),'clientTop'),String(title)).toHaveLength(1);
  expect(once(section,'stage')).toHaveLength(1);

  // Back to the list: the same rows, at the same place.
  await page.evaluate(()=>{const w=window as unknown as {__list:string[];__end:boolean};w.__list=[];w.__end=false;const look=()=>{const list=[...document.querySelectorAll('[data-project-card]')].filter(node=>node.getClientRects().length>0).length,wait=[...document.querySelectorAll('[data-projects-loading],[data-panel-loading]')].filter(node=>node.getClientRects().length>0).length;w.__list.push(list+'/'+wait);if(!w.__end)requestAnimationFrame(look);};look();});
  await page.locator('[data-native-back="dashboard-section"],[data-panel-desktop-back]').filter({visible:true}).click();
  await expect(row).toBeVisible();await page.waitForTimeout(1200);
  const list=await page.evaluate(()=>{const w=window as unknown as {__list:string[];__end:boolean};w.__end=true;return [...new Set(w.__list)];});
  expect(list,'the list is there whole in its first frame').toEqual(['0/0','15/0']);
  expect(await page.evaluate(()=>(window as unknown as {__same?:boolean}).__same)).toBe(true);
  expect(Math.abs(await row.evaluate(node=>node.getBoundingClientRect().top)-placed)).toBeLessThan(3);
  expect(Math.abs(await page.locator('[data-panel-section-title]').filter({visible:true}).evaluate(node=>node.getBoundingClientRect().top)-listTitle)).toBeLessThan(3);
 }finally{await f.cleanup();}
});
test('a direct link to a project draws one skeleton in the frame of the panel, and its arrow opens the list without a reload',async({page})=>{
 test.setTimeout(240000);page.setDefaultNavigationTimeout(90000);await page.setViewportSize({width:1280,height:900});const f=await world(page);
 try{
  await page.goto(`${origin}/es/dashboard/pro/trabajo/${f.workId}`,{waitUntil:'commit'});await page.waitForFunction(()=>!!document.querySelector('[data-panel-section-title]'));
  await record(page);await expect(page.locator('[data-job-gate="open"]')).toBeVisible({timeout:90000});await page.waitForTimeout(1500);
  const all=await samples(page);expect(all.every(item=>!item.blank)).toBe(true);expect(new Set(all.map(item=>item.asideLeft)).size).toBe(1);
  for(const key of ['title','client','period','clientTop','stage','nextTop'] as const)expect(once(all,key),key).toHaveLength(1);
  const waits=said(all.map(item=>item.skeleton));expect(waits.filter(item=>item==='opening').length).toBeLessThanOrEqual(1);
  await page.evaluate(()=>{(window as unknown as {__same:boolean}).__same=true;});
  await page.locator('[data-panel-desktop-back]').filter({visible:true}).click();await expect(page.locator('[data-project-card]').first()).toBeVisible({timeout:30000});
  expect(await page.evaluate(()=>(window as unknown as {__same?:boolean}).__same)).toBe(true);
 }finally{await f.cleanup();}
});
test('back, forward, the form and a project that does not load keep the panel in the same document',async({page})=>{
 test.setTimeout(240000);page.setDefaultNavigationTimeout(90000);await page.setViewportSize({width:1280,height:900});const f=await world(page);
 const title=page.locator('[data-panel-section-title]').filter({visible:true}),gate=page.locator('[data-job-gate="open"]').filter({visible:true}),arrow=page.locator('[data-panel-desktop-back]').filter({visible:true}),nav=page.locator('[data-job-workspace-nav]').filter({visible:true});
 const name='Remodelación de cocina apertura',same=()=>page.evaluate(()=>(window as unknown as {__same?:boolean}).__same);
 try{
  await page.goto(`${origin}/es/dashboard/pro?tab=pro_projects`);await page.locator(`[data-project-card="${f.workId}"]`).getByText(name).click();await expect(gate).toBeVisible({timeout:60000});
  await page.evaluate(()=>{(window as unknown as {__same:boolean}).__same=true;});
  // The browser's own buttons, across a section, the project and the list.
  await nav.getByRole('button',{name:'Contratos',exact:true}).click();await expect(title).toHaveText('Contratos');
  await page.goBack();await expect(title).toHaveText(name);await expect(nav).toBeVisible();
  await page.goForward();await expect(title).toHaveText('Contratos');
  await page.goBack();await page.goBack();await expect(title).toHaveText('Proyectos');await expect(page.locator('[data-project-card]')).toHaveCount(15);
  await page.goForward();await expect(title).toHaveText(name);await expect(gate).toBeVisible();expect(await same()).toBe(true);
  // The form of the project opens over it, a change is asked about, and closing it leaves the project as it was.
  await page.goto(`${origin}/es/dashboard/pro/trabajo/${f.workId}?editar=${f.workId}`);const form=page.getByRole('dialog');await expect(form).toBeVisible({timeout:60000});
  await form.getByRole('button',{name:/^Cerrar/}).first().click();await expect(form).toHaveCount(0);await expect(gate).toBeVisible({timeout:30000});await expect(title).toHaveText(name);
  // A project that cannot be read says so, with a title, and the arrow still leaves.
  await page.route('**/api/pro/agenda?id=*',route=>route.fulfill({status:500,json:{error:'x'}}));await page.goto(`${origin}/es/dashboard/pro/trabajo/${f.workId}`);
  await expect(page.locator('[data-job-unavailable]')).toBeVisible({timeout:60000});await expect(title).toHaveText('Proyecto');await page.unroute('**/api/pro/agenda?id=*');
  await page.locator('[data-job-unavailable]').getByRole('button',{name:'Reintentar'}).click();await expect(nav).toBeVisible({timeout:30000});await expect(title).toHaveText(name);
  await arrow.click();await expect(title).toHaveText('Proyectos');
 }finally{await f.cleanup();}
});
