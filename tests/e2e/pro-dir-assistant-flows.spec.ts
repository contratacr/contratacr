import {test,expect,type Page} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import sharp from 'sharp';
import {mkdirSync} from 'node:fs';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {expectNoHorizontalOverflow} from './helpers';

// Guided flows of the assistant (docs/asistente/flujos.md), end to end against the LOCAL stack with disposable accounts:
// the chat asks, shows the summary, and only the tap on the card writes. The rules read these messages; no model is needed.
test.use({serviceWorkers:'block'});
const db=regressionAdminClient();
let client:DisposableAccount,pro:DisposableAccount;let slug='';
const shots=process.env.FLOW_SHOTS_DIR;

async function signIn(page:Page,baseURL:string,a:DisposableAccount){
 const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>{await page.context().addCookies(cookies.map(c=>({name:c.name,value:c.value,url:baseURL,sameSite:'Lax' as const})));}}});
 expect((await auth.auth.signInWithPassword({email:a.email,password:a.password})).error).toBeNull();
}
const panel=(page:Page)=>page.locator('[data-ai-concierge-messages], [data-assistant-thread]').last();
async function abrir(page:Page,path:string){
 await page.addInitScript(()=>localStorage.setItem('contratacr:consent:ai:v1',JSON.stringify({version:'2026-10-19',choice:'accepted',at:new Date().toISOString()})));
 await page.goto(path,{waitUntil:'domcontentloaded'});
 if(!/asistente/.test(path)){await page.waitForLoadState('load');await expect(async()=>{await page.evaluate(()=>window.dispatchEvent(new Event('contratacr:open-ai')));await expect(panel(page)).toBeVisible({timeout:3000});}).toPass({timeout:60000});}
 await expect(panel(page)).toBeVisible({timeout:60000});
}
async function di(page:Page,texto:string){
 const caja=page.getByRole("textbox",{name:/Escriba qué necesita|Tell us what you need/}).last(),enviar=page.getByRole("button",{name:/^(Enviar|Send)/}).last();
 // Typed before hydration it would be lost.
 await expect(async()=>{await caja.fill(texto);await expect(enviar).toBeEnabled({timeout:1500});}).toPass({timeout:60000});await caja.press("Enter");
}
const chip=(page:Page,nombre:string|RegExp)=>page.locator('[data-asistente-chips]').last().getByRole('button',{name:nombre,exact:typeof nombre==='string'}).click();
async function foto(page:Page){
 const png=await sharp({create:{width:900,height:700,channels:3,background:{r:40,g:120,b:190}}}).composite([{input:Buffer.from('<svg width="900" height="700"><circle cx="450" cy="350" r="220" fill="#fc3"/></svg>')}]).jpeg().toBuffer();
 await panel(page).locator('[data-asistente-fotos] input[type=file]').last().setInputFiles({name:'trabajo.jpg',mimeType:'image/jpeg',buffer:png});
}
const tarjeta=(page:Page)=>page.locator('[data-asistente-confirm][data-estado="open"], [data-asistente-confirm]:not([data-estado="done"]):not([data-estado="replaced"]):not([data-estado="cancelled"])').last();
async function captura(page:Page,nombre:string,proyecto:string){await expectNoHorizontalOverflow(page);if(!shots)return;mkdirSync(shots,{recursive:true});await page.waitForTimeout(700);await page.screenshot({path:`${shots}/${nombre}-${proyecto}.png`});}

test.beforeAll(async()=>{
 client=await createDisposableAccount({prefix:'flujo-cliente'});
 await db.from('profiles').update({phone:'+50670009988',cedula:`1${String(Date.now()).slice(-8)}`,client_identity_status:'verified'}).eq('id',client.id).throwOnError();
 pro=await createDisposableAccount({prefix:'flujo-pro',professional:true,publicDiscoverable:true});
 await db.from('professionals').update({business_name:'Tubos Flujo',category_id:'plomeria',professions:['plomeria'],provincia_id:'al',canton_id:'al-al',oculto_del_buscador:false}) .eq('id',pro.professionalId!).throwOnError();
 // The database writes the address again from the business name.
 slug=(await db.from('professionals').select('slug').eq('id',pro.professionalId!).single().throwOnError()).data!.slug;
});
test.afterAll(async()=>{
 await db.from('direct_conversations').delete().eq('client_id',client.id);
 await db.from('projects').delete().eq('client_id',client.id);
 await db.from('job_posts').delete().eq('employer_id',pro.professionalId!);
 await db.from('professional_offers').delete().eq('professional_id',pro.professionalId!);
 for(const a of [client,pro])await cleanupDisposableAccount(a);
});

test('post a request: facts taken from the message, photo, change, summary, confirm',async({page,baseURL},info)=>{
 test.setTimeout(240000);await signIn(page,baseURL!,client);await abrir(page,'/asistente');
 await di(page,'Publicar una solicitud de un plomero en Alajuela para arreglar una fuga en el baño, para hoy');
 await expect(panel(page)).toContainText('fotos',{timeout:60000});await captura(page,'solicitud-fotos',info.project.name);
 await foto(page);
 await expect(tarjeta(page)).toBeVisible({timeout:60000});await expect(tarjeta(page)).toContainText('Una fuga o goteo');await captura(page,'solicitud-resumen',info.project.name);
 const antes=await db.from('projects').select('id').eq('client_id',client.id);expect(antes.data).toHaveLength(0);
 await tarjeta(page).locator('[data-asistente-editar]').click();await chip(page,/para cuándo/i);await chip(page,'Esta semana');
 await expect(tarjeta(page)).toContainText('Esta semana',{timeout:60000});
 await tarjeta(page).locator('[data-asistente-confirmar]').dblclick();
 await expect(page.locator('[data-asistente-confirm][data-estado="done"]')).toBeVisible({timeout:90000});await captura(page,'solicitud-lista',info.project.name);
 const {data}=await db.from('projects').select('category_id, provincia_id, guided_answers, photo_urls').eq('client_id',client.id).throwOnError();
 expect(data,'a double tap posts once').toHaveLength(1);expect(data![0]).toMatchObject({category_id:'plomeria',provincia_id:'al',guided_answers:{issue:'leak',area:'bathroom',when:'this_week'}});expect(data![0]!.photo_urls).toHaveLength(1);
 // Navigating keeps the conversation.
 await page.reload();await expect(panel(page)).toContainText('Una fuga o goteo',{timeout:60000});
});

test('without an account, in English: the summary, sign in at the end and the same point afterwards',async({page,baseURL},info)=>{
 test.setTimeout(240000);await abrir(page,'/en/asistente');
 await di(page,'I want to post a request');await expect(panel(page)).toContainText('Which service do you need',{timeout:60000});
 await di(page,'plumbing');for(const o of ['A leak or drip','Bathroom','Today','Skip'])await chip(page,o);
 await chip(page,'Alajuela');await expect(tarjeta(page)).toBeVisible({timeout:60000});
 await expect(tarjeta(page).locator('[data-asistente-confirmar]')).toHaveText('Sign in and continue');await captura(page,'en-sin-sesion',info.project.name);
 await tarjeta(page).locator('[data-asistente-confirmar]').click();await page.waitForURL(/login/,{timeout:60000});
 const destino=new URL(page.url()).searchParams;expect([...destino.values()].join(' ')).toContain('borrador=1');
 await signIn(page,baseURL!,client);await page.goto('/en/asistente?borrador=1',{waitUntil:'domcontentloaded'});
 await expect(panel(page)).toContainText('photos',{timeout:60000});await chip(page,'Skip');
 await expect(tarjeta(page).locator('[data-asistente-confirmar]')).toHaveText('Post',{timeout:60000});await captura(page,'en-con-sesion',info.project.name);
});

test('quote from a professional, from their profile and without an account',async({page},info)=>{
 test.setTimeout(240000);await abrir(page,`/profesionales/${slug}`);
 await di(page,'Quiero una cotización para arreglar una fuga en el baño, para hoy');
 await expect(tarjeta(page)).toContainText('Tubos Flujo',{timeout:60000});await captura(page,'cotizacion-resumen',info.project.name);
 await tarjeta(page).locator('[data-asistente-confirmar]').click();
 await expect(page.locator('a[href*="wa.me"], a[href*="whatsapp"]').filter({hasText:'Abrir WhatsApp'})).toBeVisible({timeout:60000});await captura(page,'cotizacion-lista',info.project.name);
});

test('job and promotion of a professional',async({page,baseURL},info)=>{
 test.setTimeout(300000);await signIn(page,baseURL!,pro);
 // Promotions only take https photos and the local storage is http: only the address changes here.
 await page.route('**/api/upload/photo',async route=>{const r=await route.fetch(),j=await r.json();await route.fulfill({response:r,json:{...j,url:String(j.url).replace(/^http:/,'https:')}});});
 await abrir(page,'/asistente');
 await di(page,'Publicar un empleo de ayudante de plomería en Alajuela, presencial, tiempo completo, sin experiencia, 350 mil al mes');
 await expect(panel(page)).toContainText('requisitos',{timeout:60000});await di(page,'Ayudar en instalaciones y reparaciones, de lunes a viernes de 7 a 4.');
 await expect(tarjeta(page)).toBeVisible({timeout:60000});await captura(page,'empleo-resumen',info.project.name);await tarjeta(page).locator('[data-asistente-confirmar]').click();
 await expect(page.locator('[data-asistente-confirm][data-estado="done"]')).toHaveCount(1,{timeout:90000});
 const jobs=await db.from('job_posts').select('title, salary_min, employment_type').eq('employer_id',pro.professionalId!).throwOnError();expect(jobs.data).toEqual([{title:'Ayudante de plomería',salary_min:350000,employment_type:'full_time'}]);
 await di(page,'Publicar una promoción de limpieza de tanques a 15 mil, antes 20 mil, hasta el 15 de enero, en Alajuela');
 await expect(panel(page)).toContainText('paquete',{timeout:60000});await chip(page,'Servicio');await expect(panel(page)).toContainText('Qué incluye',{timeout:60000});await di(page,'Incluye vaciado, lavado y desinfección del tanque.');
 await expect(panel(page)).toContainText('foto real',{timeout:60000});await foto(page);
 await expect(tarjeta(page)).toBeVisible({timeout:60000});await captura(page,'promocion-resumen',info.project.name);await tarjeta(page).locator('[data-asistente-confirmar]').click();
 await expect(page.locator('[data-asistente-confirm][data-estado="done"]')).toHaveCount(2,{timeout:90000});await captura(page,'promocion-lista',info.project.name);
 const ofertas=await db.from('professional_offers').select('title, price_now, price_before').eq('professional_id',pro.professionalId!).throwOnError();expect(ofertas.data).toEqual([{title:'Limpieza de tanques',price_now:15000,price_before:20000}]);
});
