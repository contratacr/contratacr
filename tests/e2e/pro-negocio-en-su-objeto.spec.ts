import {test,expect,type Page} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {isMobile,ownerFixture,local,origin,shot} from './pro-round2-fixture';
import {proOpenPhoneMenu} from './helpers';
import {placeOf} from '../../src/lib/pro/core/routes';

// A business in its own object (docs/infra/negocio-en-objetos.md, section 7): the page says it with its first data, and nothing is offered whose route
// is not connected there. Here the page is told so in the browser, over the database: what is checked is what is shown and what is asked. Pictures with ROUND2_SHOTS_DIR.
test.use({serviceWorkers:'block'});
/** The first data of the page arrives in pieces through `__next_f`: whatever says that the business is in the database is made to say its object. */
const inItsObject=()=>{
 const list:unknown[]=[],said='"enSuObjeto":false';let push=Array.prototype.push.bind(list) as (...items:unknown[])=>number,kept='';
 // A piece may end in the middle of what is looked for: that end waits for the next piece.
 const told=(item:unknown)=>{if(!Array.isArray(item)||typeof item[1]!=='string')return item;let text=kept+item[1];kept='';if(text.includes(said)){(window as unknown as {said:boolean}).said=true;text=text.replaceAll(said,'"enSuObjeto":true');}for(let n=said.length-1;n>0;n--)if(text.endsWith(said.slice(0,n))){kept=text.slice(-n);text=text.slice(0,-n);break;}return [item[0],text];};
 Object.defineProperty(list,'push',{get:()=>(...items:unknown[])=>push(...items.map(told)),set:next=>{push=next;}});(window as unknown as {__next_f:unknown}).__next_f=list;
};
const settled=(page:Page)=>expect.poll(()=>page.evaluate(()=>[...document.querySelectorAll('[data-panel-loading],.animate-pulse,.ccr-skeleton-shimmer')].some(e=>e.getClientRects().length)).catch(()=>true),{timeout:90000}).toBe(false);

test.beforeEach(({},info)=>{local(info.project.use.baseURL);test.setTimeout(600000);});
for(const there of [false,true])test(`What a business is offered ${there?'in its object: only what works':'in the database: as always'}`,async({page},info)=>{
 const f=await ownerFixture(page.context(),'objeto'+randomBytes(3).toString('hex'),(document,{workId})=>{const work=document.work.find(w=>w.id===workId)!;work.stage='scheduled';work.start='2026-12-20T09:00:00-06:00';work.end='2026-12-20T11:00:00-06:00';}),asked=new Set<string>();
 try{
  await f.db.from('pro_business_prefs').upsert({user_id:f.owner.id,simple_mode:true}).throwOnError();
  if(there)await page.addInitScript(inItsObject);
  page.on('request',r=>{const url=new URL(r.url());if(url.pathname.startsWith('/api/pro/')&&placeOf(url.pathname)==='waits')asked.add(url.pathname);});
  const open=async(query:string,name:string)=>{await page.goto(origin+'/dashboard/pro?'+query,{timeout:180000});await settled(page);await expect(page.locator('[role="alert"]:visible').filter({hasText:/\S/})).toHaveCount(0);if(there)expect(await page.evaluate(()=>(window as unknown as {said?:boolean}).said)).toBe(true);await shot(page,(there?'objeto-':'base-')+name,info.project.name,true);},job=(view:string)=>`tab=pro_agenda&cita=${f.workId}`+(view?`&vistaTrabajo=${view}`:'');
  const shown=async(what:ReturnType<Page['locator']>)=>there?expect(what).toHaveCount(0):expect(what.first()).toBeAttached({timeout:30000});

  await open('tab=pro_tools','inicio');
  await open('tab=pro_leads','solicitudes');await page.getByRole('button',{name:'Opciones de solicitudes'}).first().click();await expect(page.getByRole('menuitem',{name:'Importar archivo'})).toBeVisible();await shown(page.getByRole('menuitem',{name:'Formulario de contacto'}));
  await open('tab=pro_billing','cobros');await page.getByRole('button',{name:'Opciones de cobros'}).first().click();await expect(page.getByText('Recibos de pagos',{exact:true}).first()).toBeVisible();await shown(page.getByText('Cobros recurrentes',{exact:true}));
  await open('tab=pro_tasks','tareas');await shown(page.locator('[data-multi-schedule-toggle]'));
  await open('tab=pro_reports','estadisticas');await page.getByRole('combobox',{name:'Tipo de reporte'}).or(page.getByRole('button',{name:'Tipo de reporte'})).first().click();await expect(page.getByRole('option',{name:/IVA/}).first()).toBeVisible();await shown(page.getByRole('option',{name:/pagar/i}));await page.keyboard.press('Escape');await shown(page.locator('[data-pro-report-saved]'));
  await open(job(''),'trabajo');
  await open(job('tasks'),'trabajo-tareas');await expect(page.locator('[data-work-task-view="plan"]')).toBeVisible();await shown(page.locator('[data-work-task-view="punch"]'));
  await open(job('costs'),'trabajo-costos');await shown(page.locator('[data-work-billing-open]'));
  await open(job('client'),'trabajo-client');await expect(page.locator('[data-client-dashboard-section="showPaymentPlan"]')).toBeAttached();await shown(page.locator('[data-client-dashboard-section="showFinances"]'));
  for(const view of ['files','notes','details','delivery'])await open(job(view),'trabajo-'+view);
  // With every module on, the same: no entry of the menu and no section of a job that waits.
  await f.db.from('pro_business_prefs').upsert({user_id:f.owner.id,simple_mode:false}).throwOnError();
  await open('tab=pro_tools','completo-inicio');if(isMobile(page))await proOpenPhoneMenu(page);await expect(page.getByRole('link',{name:'Proyectos',exact:true}).first()).toBeAttached();await shown(page.getByRole('link',{name:'Proveedores',exact:true}));
  await open(job(''),'completo-trabajo');await open(job('files'),'completo-archivos');await open('tab=pro_company','completo-empresa');
  if(there)expect([...asked],'nothing that waits is asked').toEqual([]);
 }finally{await f.cleanup();}
});
