import {expect,test,type Page} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {ownerFixture,local,origin} from './pro-round2-fixture';
import {proOpenPhoneMenu} from './helpers';

// Owner 2026-12-31: entering a section showed another one first and then jumped. Whatever it is reached from, the first screen that
// changes is already the requested one: its title, and its skeleton or itself. Never its title over the section that is left, nor a third.
type Cuadro={titulo:string;cuerpos:string;esqueleto:boolean};
const grabar=()=>{
 const w=window as unknown as {__cuadros:Cuadro[]};w.__cuadros=[];
 const visible=(e:Element)=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 const mirar=()=>{
  const main=document.querySelector('#contenido');
  if(main){
   const titulo=[...document.querySelectorAll('[data-panel-section-title]')].filter(visible).map(e=>e.textContent?.trim()).join(',');
   const cuerpos=[...main.querySelectorAll('[data-pro-kept]:not([data-pro-entrando])')].filter(e=>[...e.querySelectorAll('*')].some(visible)).map(e=>e.getAttribute('data-pro-kept')!).join('+');
   const esqueleto=[...main.querySelectorAll('[data-panel-loading],[data-pro-section-loading],.ccr-skeleton-shimmer')].some(visible);
   const antes=w.__cuadros[w.__cuadros.length-1];
   if(!antes||antes.titulo!==titulo||antes.cuerpos!==cuerpos||antes.esqueleto!==esqueleto)w.__cuadros.push({titulo,cuerpos,esqueleto});
  }
  requestAnimationFrame(mirar);
 };
 requestAnimationFrame(mirar);
};
const quieto=async(page:Page)=>{let antes=-1,igual=0;await expect.poll(async()=>{const n=await page.evaluate(()=>(window as unknown as {__cuadros:Cuadro[]}).__cuadros.length);igual=n===antes?igual+1:0;antes=n;return igual;},{timeout:90000,intervals:[400]}).toBeGreaterThan(3);};
async function entra(page:Page,donde:string,titulo:string,cuerpo:string,tocar:()=>Promise<void>){
 await quieto(page);
 const desde=await page.evaluate(()=>{const w=window as unknown as {__cuadros:Cuadro[]};w.__cuadros.splice(0,w.__cuadros.length-1);return w.__cuadros[0];});
 await tocar();
 // With slow answers (below), what was left does not stay on screen waiting for them.
 await expect(page.locator(`[data-pro-kept="${desde.cuerpos}"]:not([data-pro-entrando]) > * >> visible=true`),donde).toHaveCount(0,{timeout:900});
 await expect(page.locator(`[data-pro-kept="${cuerpo}"]:not([data-pro-entrando])`),donde).toHaveCount(1,{timeout:90000});await quieto(page);
 const cuadros=await page.evaluate(()=>(window as unknown as {__cuadros:Cuadro[]}).__cuadros);
 const contado=donde+' '+JSON.stringify(cuadros);
 for(const cuadro of cuadros.slice(1)){
  // Still the screen that was left (the menu closing over it), or already the one asked for: title and body together.
  if(cuadro.titulo===desde.titulo)expect(['',desde.cuerpos],contado).toContain(cuadro.cuerpos);
  else{expect(cuadro.titulo,contado).toBe(titulo);expect(['',cuerpo],contado).toContain(cuadro.cuerpos);expect(cuadro.cuerpos!==''||cuadro.esqueleto,contado).toBe(true);}
 }
 expect(cuadros.at(-1),contado).toMatchObject({titulo,cuerpos:cuerpo});
}

test.describe('Mi negocio: the section asked for, at once',()=>{
 test.beforeEach(({},info)=>{local(info.project.use.baseURL);test.setTimeout(600000);});

 test('from a tile, «Para hoy», the menu and the arrow',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.addInitScript(grabar);
  const marca='vez'+randomBytes(3).toString('hex'),hoy=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Costa_Rica'}).format(new Date());
  const f=await ownerFixture(page.context(),marca,doc=>{Object.assign(doc.work[0],{stage:'scheduled',start:hoy+'T15:00:00.000Z',end:hoy+'T16:00:00.000Z'});});
  try{
   await page.goto(`${origin}/es/dashboard/pro?tab=pro_tools`,{timeout:180000});await expect(page.locator('[data-pro-hoy="listo"]')).toHaveCount(1,{timeout:120000});
   await page.route('**/api/pro/**',async route=>{if(route.request().method()==='GET')await new Promise(listo=>setTimeout(listo,2000));await route.continue().catch(()=>{});});
   const flecha=()=>page.locator('[data-negocio-cabecera] [data-native-back]').click();
   const fila=async(clave:string)=>{const menu=await proOpenPhoneMenu(page);await menu.locator(`[data-pro-hub-entry="${clave}"]`).click();};
   await entra(page,'tile Proyectos','Proyectos','pro_projects',()=>page.locator('[data-pro-tile="projects"]').click());
   await entra(page,'arrow home','Mi negocio','pro_tools',flecha);
   await entra(page,'tile Cobros','Cobros','pro_billing',()=>page.locator('[data-pro-tile="billing"]').click());
   await entra(page,'menu Equipo','Equipo','pro_team',()=>fila('team'));
   await entra(page,'menu Sitio web','Sitio web','pro_company',()=>fila('website'));
   await entra(page,'menu Inicio','Mi negocio','pro_tools',()=>fila('home'));
   await entra(page,'menu Clientes','Clientes','pro_clients',()=>fila('customers'));
   await entra(page,'menu Proyectos, ya vista','Proyectos','pro_projects',()=>fila('projects'));
   await entra(page,'arrow home','Mi negocio','pro_tools',flecha);
   // Today's appointment opens as its project, inside the same frame.
   await entra(page,'«Para hoy», la cita','Remodelación de cocina '+marca,'job:'+f.workId,()=>page.locator('[data-pro-fila="cita"] [data-fila-de-registro]').first().click());
  }finally{await f.cleanup();}
 });
});
