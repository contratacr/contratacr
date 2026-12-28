import {test,expect,type Download,type Page} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import sharp from 'sharp';
import {mkdirSync} from 'node:fs';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {expectNoHorizontalOverflow} from './helpers';

// The assistant end to end against the LOCAL stack with disposable accounts. By default it only guides: the button to the tool, empty.
// With ASISTENTE_FLUJOS=on, the guided flows (docs/asistente/plan.md, "Hacer cosas en la conversación"): the chat asks, shows the summary, and
// only the tap on the card writes. The rules read these messages; no model is needed.
test.use({serviceWorkers:'block'});
const db=regressionAdminClient();
// Every test asks a lot from one address: its own count of requests, as each person has on their phone.
test.beforeEach(async({page})=>{await page.setExtraHTTPHeaders({'x-ccr-rate-limit-namespace':`flujos-${crypto.randomUUID().slice(0,16)}`});});
let client:DisposableAccount,pro:DisposableAccount;let slug='';
/** Its own name each time: searches are kept five minutes, and after a failure the accounts are made again. */
const NEGOCIO=`Tubos Flujo ${crypto.randomUUID().replace(/[^a-f]/g,'').padEnd(5,'f').slice(0,5).toUpperCase()}`;
const shots=process.env.FLOW_SHOTS_DIR;

async function signIn(page:Page,baseURL:string,a:DisposableAccount){
 const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>{await page.context().addCookies(cookies.map(c=>({name:c.name,value:c.value,url:baseURL,sameSite:'Lax' as const})));}}});
 expect((await auth.auth.signInWithPassword({email:a.email,password:a.password})).error).toBeNull();
}
/** The forms inside the chat are off by default (src/lib/asistente/a-la-herramienta.ts). Their tests stay for the day they come back: start the
 *  server and this run with ASISTENTE_FLUJOS=on. */
const conFlujos=process.env.ASISTENTE_FLUJOS?.trim()==='on',soloConFlujos=()=>test.skip(!conFlujos,'the chat has no forms: ASISTENTE_FLUJOS is off'),soloGuia=()=>test.skip(conFlujos,'only when the assistant just guides');
const panel=(page:Page)=>page.locator('[data-ai-concierge-messages], [data-assistant-thread]').last();
async function abrir(page:Page,path:string){
 await page.addInitScript(()=>localStorage.setItem('contratacr:consent:ai:v1',JSON.stringify({version:'2026-10-19',choice:'accepted',at:new Date().toISOString()})));
 await page.goto(path,{waitUntil:'domcontentloaded',timeout:90000});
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

async function pdf(d:Download,nombre:string){expect(d.suggestedFilename()).toMatch(/\.pdf$/);if(shots){mkdirSync(shots,{recursive:true});await d.saveAs(`${shots}/${nombre}.pdf`);}}

test.beforeAll(async()=>{
 client=await createDisposableAccount({prefix:'flujo-cliente'});
 await db.from('profiles').update({phone:'+50670009988',cedula:`1${String(Date.now()).slice(-8)}`,client_identity_status:'verified'}).eq('id',client.id).throwOnError();
 pro=await createDisposableAccount({prefix:'flujo-pro',professional:true,publicDiscoverable:true,categoryId:'plomeria'});
 await db.from('professionals').update({business_name:NEGOCIO,category_id:'plomeria',professions:['plomeria'],provincia_id:'al',canton_id:'al-al',oculto_del_buscador:false}) .eq('id',pro.professionalId!).throwOnError();
 // The database writes the address again from the business name.
 slug=(await db.from('professionals').select('slug').eq('id',pro.professionalId!).single().throwOnError()).data!.slug;
});
test.afterAll(async()=>{
 await db.from('quotes').delete().eq('professional_id',pro.professionalId!);await db.from('cv_documents').delete().eq('user_id',pro.id);
 await db.from('direct_conversations').delete().eq('client_id',client.id);
 await db.from('projects').delete().eq('client_id',client.id);
 await db.from('job_posts').delete().eq('employer_id',pro.professionalId!);
 await db.from('professional_offers').delete().eq('professional_id',pro.professionalId!);
 for(const a of [client,pro])await cleanupDisposableAccount(a);
});

test('post a request: facts taken from the message, photo, change, summary, confirm',async({page,baseURL},info)=>{
 soloConFlujos();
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
 soloConFlujos();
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

for(const en of [false,true]){
const t=(es:string,ingles:string)=>en?ingles:es,L=en?'en':'es';
test(`quote from a professional, from their profile and without an account [${L}]`,async({page},info)=>{
 soloConFlujos();
 test.setTimeout(240000);await abrir(page,`${en?'/en':''}/profesionales/${slug}`);
 await di(page,t('Quiero una cotización para arreglar una fuga en el baño, para hoy','I want a quote to fix a leak in the bathroom today'));
 await expect(tarjeta(page)).toContainText(NEGOCIO,{timeout:60000});await captura(page,'cotizacion-resumen-'+L,info.project.name);
 await tarjeta(page).locator('[data-asistente-confirmar]').click();
 const enlace=panel(page).getByRole('link',{name:t('Abrir WhatsApp','Open WhatsApp')});await expect(enlace).toBeVisible({timeout:60000});await captura(page,'cotizacion-lista-'+L,info.project.name);
 expect(decodeURIComponent((await enlace.getAttribute('href'))!)).toMatch(en?/leak/i:/fuga/i);await expect(enlace).toHaveAttribute('target','_blank');
});

test(`job and promotion of a professional [${L}]`,async({page,baseURL},info)=>{
 soloConFlujos();
 test.setTimeout(300000);await signIn(page,baseURL!,pro);
 // Promotions only take https photos and the local storage is http: only the address changes here.
 await page.route('**/api/upload/photo',async route=>{const r=await route.fetch(),j=await r.json();await route.fulfill({response:r,json:{...j,url:String(j.url).replace(/^http:/,'https:')}});});
 await abrir(page,en?'/en/asistente':'/asistente');
 await di(page,t('Publicar un empleo de ayudante de plomería en Alajuela, presencial, tiempo completo, sin experiencia, 350 mil al mes','Post a job for a plumbing assistant in Alajuela, on site, full time, no experience needed, 350,000 per month'));
 await expect(panel(page)).toContainText(t('requisitos','what you require'),{timeout:60000});await di(page,t('Ayudar en instalaciones y reparaciones, de lunes a viernes de 7 a 4.','Help with installations and repairs, Monday to Friday from 7 to 4.'));
 await expect(tarjeta(page)).toBeVisible({timeout:60000});await captura(page,'empleo-resumen-'+L,info.project.name);await tarjeta(page).locator('[data-asistente-confirmar]').click();
 await expect(page.locator('[data-asistente-confirm][data-estado="done"]')).toHaveCount(1,{timeout:90000});
 const jobs=await db.from('job_posts').select('title, salary_min, employment_type').eq('employer_id',pro.professionalId!).eq('title',t('Ayudante de plomería','Plumbing assistant')).throwOnError();expect(jobs.data).toEqual([{title:t('Ayudante de plomería','Plumbing assistant'),salary_min:350000,employment_type:'full_time'}]);
 await di(page,t('Publicar una promoción de limpieza de tanques a 15 mil, antes 20 mil, hasta el 15 de enero, en Alajuela','Publish a promotion for tank cleaning at 15,000, before 20,000, until January 15, in Alajuela'));
 await expect(panel(page)).toContainText(t('paquete','a package'),{timeout:60000});await chip(page,t('Servicio','Service'));await expect(panel(page)).toContainText(t('Qué incluye','What does it include'),{timeout:60000});await di(page,t('Incluye vaciado, lavado y desinfección del tanque.','Includes emptying, washing and disinfecting the tank.'));
 await expect(panel(page)).toContainText(t('foto real','real photo'),{timeout:60000});await foto(page);
 await expect(tarjeta(page)).toBeVisible({timeout:60000});await captura(page,'promocion-resumen-'+L,info.project.name);await tarjeta(page).locator('[data-asistente-confirmar]').click();
 await expect(page.locator('[data-asistente-confirm][data-estado="done"]')).toHaveCount(2,{timeout:90000});await captura(page,'promocion-lista-'+L,info.project.name);
 const ofertas=await db.from('professional_offers').select('title, price_now, price_before, valid_until').eq('professional_id',pro.professionalId!).eq('title',t('Limpieza de tanques','Tank cleaning')).throwOnError();expect(ofertas.data).toEqual([{title:t('Limpieza de tanques','Tank cleaning'),price_now:15000,price_before:20000,valid_until:expect.stringMatching(/-01-15$/)}]);
});
}

const cual=(page:Page,re:RegExp)=>page.locator('[data-asistente-chips]').last().getByRole('button',{name:re}).click();
for(const en of [false,true])test(`résumé and quote as PDF: one row changed, a lost answer, waiting text [${en?'en':'es'}]`,async({page,baseURL},info)=>{
 soloConFlujos();
 test.setTimeout(300000);await signIn(page,baseURL!,pro);const t=(es:string,ingles:string)=>en?ingles:es,p=info.project.name+(en?'-en':'-es');
 await abrir(page,en?'/en/asistente':'/asistente');
 await di(page,t('Quiero hacer mi currículum','Make my resume'));await expect(panel(page)).toContainText(t('¿Qué puesto busca','What position are you looking'),{timeout:60000});
 await di(page,t('Cajera','Cashier'));await expect(panel(page)).toContainText(t('Cuénteme de un trabajo','Tell me about a job'),{timeout:60000});
 await di(page,t('Cajera en Walmart de 2019 a 2022, atendía clientes','Cashier at Walmart from 2019 to 2022, served customers'));
 await chip(page,t('Sí, agregar','Yes, add'));await expect(page.locator('[data-asistente-chips]').last()).toContainText(t('Omitir','Skip'));
 await di(page,t('Salonera en Soda Lila de 2017 a 2018, servía mesas','Waiter at Soda Lila from 2017 to 2018, served tables'));
 await chip(page,t('No, eso es todo','No, that is all'));await expect(panel(page)).toContainText(t('¿Qué estudió','What did you study'),{timeout:60000});await chip(page,t('Omitir','Skip'));
 await expect(panel(page)).toContainText(t('¿Qué sabe hacer bien','What are you good at'),{timeout:60000});await di(page,'Excel, Word');
 await expect(panel(page)).toContainText(t('¿Qué idiomas habla','Which languages do you speak'),{timeout:60000});await chip(page,t('Omitir','Skip'));
 await expect(panel(page)).toContainText(t('¿Qué diseño prefiere','Which design do you prefer'),{timeout:60000});
 // Slow answer: it says what it is doing, and there is nothing to press twice.
 await page.route('**/api/asistente',async route=>{await new Promise(r=>setTimeout(r,2600));await route.continue();},{times:1});
 await chip(page,t('Omitir','Skip'));await expect(page.locator('[data-asistente-espera]')).toHaveText(t('Redactando su currículum...','Writing your resume...'),{timeout:5000});await captura(page,'cv-espera',p);
 await expect(tarjeta(page)).toContainText('Soda Lila',{timeout:60000});
 await di(page,t('Cambiar experiencia','Change experience'));await cual(page,/Soda Lila/);await captura(page,'cv-cual',p);await chip(page,t('Lugar','Place'));await expect(panel(page)).toContainText(t('Ahora dice: Soda Lila','Now it says: Soda Lila'),{timeout:60000});
 await di(page,'Soda Rosa');await expect(tarjeta(page)).toContainText('Soda Rosa',{timeout:60000});await expect(tarjeta(page)).toContainText('Walmart');await captura(page,'cv-resumen',p);
 // The server did it but the answer was lost: the same button gives the file.
 await page.route('**/api/asistente',async route=>{await route.fetch();await route.abort();},{times:1});
 await tarjeta(page).locator('[data-asistente-confirmar]').click();await expect(tarjeta(page).locator('[data-asistente-confirmar]')).toBeEnabled({timeout:60000});
 await tarjeta(page).locator('[data-asistente-confirmar]').click();await expect(page.locator('[data-asistente-descargar]')).toBeVisible({timeout:60000});
 const baja=page.waitForEvent('download');await page.locator('[data-asistente-descargar]').click();await pdf(await baja,'cv-'+p);await captura(page,'cv-listo',p);
 expect((await db.from('cv_documents').select('id').eq('user_id',pro.id).eq('tipo','cv').eq('titulo',t('Cajera','Cashier')).throwOnError()).data,'the repeat did not make another one').toHaveLength(1);
 await di(page,t('Hágame una cotización para Rosa Mora: 3 tomas a 15 mil cada una y mano de obra 40 mil, más IVA','Make a quote for Rosa Mora: 3 outlets at 15,000 each and labor 40,000, plus tax'));
 await expect(panel(page)).toContainText(t('¿Agrego algo más','Anything else to add'),{timeout:60000});await chip(page,t('Omitir','Skip'));
 await expect(tarjeta(page)).toContainText('96 050',{timeout:60000});await captura(page,'cot-resumen',p);
 await di(page,t('Cambiar trabajos','Change work'));await cual(page,/40 000/);await di(page,t('mano de obra 50 mil','labor 50,000'));
 await expect(tarjeta(page)).toContainText('107 350',{timeout:60000});await tarjeta(page).locator('[data-asistente-confirmar]').click();
 await expect(page.locator('[data-asistente-descargar]')).toHaveCount(2,{timeout:60000});const otra=page.waitForEvent('download');await page.locator('[data-asistente-descargar]').last().click();await pdf(await otra,'cot-'+p);await captura(page,'cot-lista',p);
});

test('no verified ID: the form opens filled with the photo; and applying to a job with its questions',async({page,baseURL},info)=>{
 soloConFlujos();
 test.setTimeout(300000);const otro=await createDisposableAccount({prefix:'flujo-sin-id'});
 try{
  await signIn(page,baseURL!,otro);await abrir(page,'/asistente');
  await di(page,'Publicar una solicitud de un plomero en Alajuela para arreglar una fuga en el baño, para hoy');await expect(panel(page)).toContainText('fotos',{timeout:60000});await foto(page);
  await expect(panel(page)).toContainText('número de WhatsApp',{timeout:60000});await di(page,'7000-9911');await tarjeta(page).locator('[data-asistente-confirmar]').click();
  await panel(page).getByRole('button',{name:'Terminar la solicitud'}).click();await page.waitForURL(/publicar-solicitud/,{timeout:60000});
  await expect(page.locator('[data-publicar-pasos]')).toBeVisible({timeout:60000});await captura(page,'sin-id-formulario',info.project.name);
  for(let i=0;i<8&&!await page.locator('#cedula-del-proyecto').isVisible();i++){const s=page.locator('[data-publicar-siguiente]');if(await s.isVisible()&&await s.isEnabled())await s.click();await page.waitForTimeout(500);}
  await expect(page.locator('#cedula-del-proyecto')).toBeVisible();await expect(page.locator('[data-resumen-fila="opcionales"]')).toContainText(/1 foto/);await captura(page,'sin-id-revisar',info.project.name);
  expect((await db.from('projects').select('id').eq('client_id',otro.id).throwOnError()).data).toHaveLength(0);

  const {data:job}=await db.from('job_posts').insert({employer_id:pro.professionalId!,title:'Chofer de reparto',description:'Repartir pedidos en Alajuela de lunes a viernes, con licencia al día.',employment_type:'full_time',experience_level:'any',workplace_type:'onsite',location_label:'Alajuela',currency:'CRC',show_salary:false,openings:1,status:'published',screening_questions:[{id:'licencia',tipo:'si_no',texto:'¿Tiene licencia B1?',obligatoria:true}]}).select('id').single().throwOnError();
  await db.from('cv_documents').insert({user_id:otro.id,tipo:'cv',titulo:'Chofer',datos:{cv:{nombre:'Ana Prueba',titular:'Chofer',habilidades:['Manejo'],experiencia:[],educacion:[],idiomas:[],idioma:'es'}}}).throwOnError();
  await page.evaluate(()=>{sessionStorage.clear();});await abrir(page,`/empleos/chofer-de-reparto-${job!.id.slice(0,8)}`);
  await di(page,'Quiero postularme');await expect(panel(page)).toContainText('licencia B1',{timeout:60000});await chip(page,'Sí');await expect(panel(page)).toContainText('nota para quien contrata',{timeout:60000});await chip(page,'Omitir');
  await expect(tarjeta(page)).toContainText('Chofer de reparto',{timeout:60000});await captura(page,'postular-resumen',info.project.name);await tarjeta(page).locator('[data-asistente-confirmar]').click();
  await expect(panel(page)).toContainText('quedó enviada',{timeout:90000});
  expect((await db.from('job_applications').select('id').eq('job_id',job!.id).eq('applicant_id',otro.id).throwOnError()).data).toHaveLength(1);
 }finally{await db.from('job_applications').delete().eq('applicant_id',otro.id);await db.from('direct_conversations').delete().eq('client_id',otro.id);await db.from('cv_documents').delete().eq('user_id',otro.id);await cleanupDisposableAccount(otro);}
});

// Account tasks (docs/asistente/plan.md): the rows of the account change only with the tap, and the screens show it afterwards.
const lista=(page:Page,n:number)=>expect(page.locator('[data-asistente-confirm][data-estado="done"]')).toHaveCount(n,{timeout:90000});
for(const en of [false,true])test(`price, a new service, hours, areas and a support case [${en?'en':'es'}]`,async({page,baseURL},info)=>{
 soloConFlujos();
 test.setTimeout(300000);const t=(es:string,ingles:string)=>en?ingles:es,p=info.project.name+(en?'-en':'-es');
 await db.from('professionals').update({professions:['plomeria'],category_id:'plomeria',services:[{id:'svc_1',category:'plomeria',name:'Fontanería',active:true,priceType:'a_convenir',years:4,months:0,startedAt:'2022-12'}],
  workplaces:[{id:'w1',name:'Alajuela, Alajuela',address:'',level:'canton',provinciaId:'al',cantonId:'al-al',homeService:true,receivesClients:false}],provincia_id:'al',canton_id:'al-al',coverage_country:false}).eq('id',pro.professionalId!).throwOnError();
 await db.from('pro_appointment_schedules').delete().eq('owner_id',pro.id).throwOnError();
 const fila=async()=>(await db.from('professionals').select('professions, services, search_cantones, coverage_provincias, workplaces').eq('id',pro.professionalId!).single().throwOnError()).data!;
 await signIn(page,baseURL!,pro);await abrir(page,en?'/en/asistente':'/asistente');
 await di(page,t('Cambiar el precio de mi servicio a 25 mil por hora','Change the price of my service to 25,000 per hour'));
 await expect(tarjeta(page)).toContainText(t('₡25.000','₡25,000'),{timeout:60000});await captura(page,'cuenta-precio',p);expect((await fila()).services[0].priceAmount).toBeUndefined();
 await tarjeta(page).locator('[data-asistente-confirmar]').dblclick();await lista(page,1);
 expect((await fila()).services).toEqual([expect.objectContaining({id:'svc_1',priceAmount:25000,priceType:'por_hora',years:4,startedAt:'2022-12'})]);
 await di(page,t('Agregar un servicio','Add a service'));await expect(panel(page)).toContainText(t('Qué servicio quiere agregar','Which service do you want to add'),{timeout:60000});await captura(page,'cuenta-servicio-pregunta',p);
 await di(page,t('electricidad','electrical work'));await chip(page,t('Consultar precio','Price on request'));await expect(panel(page)).toContainText(t('de experiencia en eso','been doing it'),{timeout:60000});await di(page,t('3 años','3 years'));await chip(page,t('Omitir','Skip'));
 await expect(tarjeta(page)).toContainText(t('3 años','3 years'),{timeout:60000});await captura(page,'cuenta-servicio-resumen',p);await tarjeta(page).locator('[data-asistente-confirmar]').click();await lista(page,2);
 expect(await fila()).toMatchObject({professions:['plomeria','electricidad'],services:[{id:'svc_1',priceAmount:25000},{category:'electricidad',years:3,active:true}]});
 await di(page,t('Cambiar mi horario','Change my hours'));await chip(page,t('Lunes a viernes de 8 am a 5 pm','Monday to Friday from 8 am to 5 pm'));
 await expect(tarjeta(page)).toContainText(t('Lunes a viernes: 8 am a 5 pm','Monday to Friday: 8 am to 5 pm'),{timeout:60000});await di(page,t('sábado de 8 a 12','Saturday from 8 to 12'));
 await expect(tarjeta(page)).toContainText(t('Sábado: 8 am a 12 pm','Saturday: 8 am to 12 pm'),{timeout:60000});await captura(page,'cuenta-horario',p);await tarjeta(page).locator('[data-asistente-confirmar]').click();await lista(page,3);
 const h=await page.request.get('/api/horario-de-atencion');expect((await h.json()).weekly).toHaveLength(6);
 await di(page,t('Agregar Heredia y toda la provincia de Cartago a mis zonas','Add Heredia and all of Cartago province to my areas'));
 await expect(tarjeta(page)).toContainText('Cartago',{timeout:60000});await captura(page,'cuenta-zonas',p);await tarjeta(page).locator('[data-asistente-confirmar]').click();await lista(page,4);
 const z=await fila();expect(z.coverage_provincias).toContain('ca');expect(z.search_cantones).toContain('al-al');expect(z.workplaces.length).toBeGreaterThan(2);
 await di(page,t('Quiero reportar un problema','I want to report a problem'));await chip(page,t('Otro','Other'));await expect(panel(page)).toContainText(t('Cuénteme qué pasó','Tell me what happened'),{timeout:60000});await di(page,t('No puedo ver las fotos de mi galería en el teléfono.','I cannot see the photos of my gallery on my phone.'));
 await expect(tarjeta(page)).toBeVisible({timeout:60000});await captura(page,'cuenta-soporte',p);await tarjeta(page).locator('[data-asistente-confirmar]').click();await lista(page,5);
 expect((await db.from('support_tickets').select('topic').eq('user_id',pro.id).throwOnError()).data!.length).toBeGreaterThan(0);await captura(page,'cuenta-lista',p);
 // The screens of the account show what changed here, without a reload by hand.
 await page.goto(`${en?'/en':''}/dashboard/profesional?tab=services`,{waitUntil:'domcontentloaded'});await expect(page.locator('main, body').first()).toContainText(/25[.,]000/,{timeout:60000});await captura(page,'cuenta-mis-servicios',p);
});

test('proposal for a request, and favorites from the page that is open',async({page,baseURL},info)=>{
 soloConFlujos();
 test.setTimeout(300000);const p=info.project.name;
 const {data:s}=await db.from('projects').insert({client_id:client.id,title:'Arreglar una fuga',description:'Fuga en el baño de la casa.',category_id:'plomeria',provincia_id:'al',canton_id:'al-al',status:'open',contact_mode:'proposals',guided_answers:{issue:'leak',area:'bathroom',when:'this_week'},allow_direct_contact:true,allow_phone_contact:false}).select('id').single().throwOnError();
 await signIn(page,baseURL!,pro);await abrir(page,`/solicitudes/arreglar-una-fuga-${s!.id.slice(0,8)}`);
 await di(page,'Me interesa, cobro de 40 a 60 mil y puedo mañana');await expect(panel(page)).toContainText('mensaje corto para el cliente',{timeout:60000});await di(page,'Incluye materiales y garantía de tres meses.');
 await expect(tarjeta(page)).toContainText('Arreglar una fuga',{timeout:60000});await captura(page,'propuesta-resumen',p);
 const mias=async()=>(await db.from('proposals').select('price, price_max, message').eq('project_id',s!.id).throwOnError()).data!;expect(await mias()).toHaveLength(0);
 await tarjeta(page).locator('[data-asistente-confirmar]').click();await lista(page,1);expect(await mias()).toEqual([expect.objectContaining({price:40000,price_max:60000})]);await captura(page,'propuesta-lista',p);
 await page.context().clearCookies();await page.evaluate(()=>{sessionStorage.clear();});await signIn(page,baseURL!,client);await abrir(page,`/profesionales/${slug}`);
 await di(page,'Guardar en favoritos');await expect(tarjeta(page)).toContainText(NEGOCIO,{timeout:60000});await captura(page,'favorito-resumen',p);await tarjeta(page).locator('[data-asistente-confirmar]').click();await lista(page,1);
 const guardados=async()=>(await db.from('saved_professionals').select('professional_id').eq('client_id',client.id).throwOnError()).data!;expect(await guardados()).toEqual([{professional_id:pro.professionalId}]);
 await di(page,'Quitar de favoritos');await expect(tarjeta(page)).toContainText(NEGOCIO,{timeout:60000});await tarjeta(page).locator('[data-asistente-confirmar]').click();await lista(page,2);expect(await guardados()).toHaveLength(0);
});

test('quote from a profile delivered in Messages',async({page,baseURL},info)=>{
 soloConFlujos();
 test.setTimeout(240000);await db.from('user_push_tokens').insert({user_id:pro.id,token:`flujo-${Date.now()}`,platform:'android',is_active:true,last_seen_at:new Date().toISOString()}).throwOnError();
 try{
  await signIn(page,baseURL!,client);await abrir(page,`/profesionales/${slug}`);
  await di(page,'Quiero una cotización de plomería para arreglar una fuga en el baño, para hoy');await expect(panel(page)).toContainText('fotos',{timeout:60000});await chip(page,'Omitir');
  await expect(tarjeta(page)).toContainText(NEGOCIO,{timeout:60000});await tarjeta(page).locator('[data-asistente-confirmar]').click();
  const enlace=panel(page).getByRole('button',{name:'Ver la conversación'});await expect(enlace).toBeVisible({timeout:90000});await captura(page,'cotizacion-mensajes',info.project.name);
  await enlace.click();await page.waitForURL(/mensajes\?conversation=/,{timeout:60000});await expect(page.locator('body')).toContainText(NEGOCIO,{timeout:60000});await page.waitForTimeout(1500);await captura(page,'cotizacion-conversacion',info.project.name);
 }finally{await db.from('user_push_tokens').delete().eq('user_id',pro.id);}
});

for(const en of [false,true])test(`cover letter in the conversation [${en?'en':'es'}]`,async({page,baseURL},info)=>{
 soloConFlujos();
 test.setTimeout(240000);const t=(es:string,ingles:string)=>en?ingles:es,p=info.project.name+(en?'-en':'-es');await signIn(page,baseURL!,client);await abrir(page,en?'/en/asistente':'/asistente');
 await di(page,t('Hágame una carta de presentación para el puesto de recepcionista en Hotel Lila','Make a cover letter for the receptionist position at Hotel Lila'));
 await expect(panel(page)).toContainText(t('Si tiene el anuncio','If you have the job post'),{timeout:60000});await chip(page,t('Omitir','Skip'));
 await expect(panel(page)).toContainText(t('Qué quiere que sepan de usted','What should they know about you'),{timeout:60000});await di(page,t('Trabajé tres años en la recepción de una clínica y hablo inglés.','I worked three years at the front desk of a clinic and I speak Spanish.'));
 await expect(tarjeta(page)).toContainText('Hotel Lila',{timeout:60000});await expect(tarjeta(page)).not.toContainText(/\[[^\]]*\]/);await captura(page,'carta-resumen',p);
 await di(page,t('Agregue que tengo disponibilidad inmediata','Add that I am available immediately'));await expect(tarjeta(page)).toContainText(t('disponibilidad inmediata','available immediately'),{timeout:60000});
 await tarjeta(page).locator('[data-asistente-confirmar]').click();await expect(page.locator('[data-asistente-descargar]')).toBeVisible({timeout:90000});
 const baja=page.waitForEvent('download');await page.locator('[data-asistente-descargar]').click();await pdf(await baja,'carta-'+p);await captura(page,'carta-lista',p);
 await db.from('cv_documents').delete().eq('user_id',client.id);
});

test('a need, its details, and «Publicar una solicitud» opens the form empty',async({page,baseURL},info)=>{
 soloGuia();test.setTimeout(240000);const p=info.project.name;await signIn(page,baseURL!,client);await abrir(page,'/asistente');
 // Only the last message keeps its buttons: under the list it is «Publicar solicitud», and under the detail «Publicar una solicitud», once.
 const publicar=panel(page).getByRole('button',{name:'Publicar solicitud',exact:true}),conDetalle=panel(page).getByRole('button',{name:'Publicar una solicitud',exact:true});
 await di(page,'necesito que alguien me arregle una fuga de agua en la cocina en Atenas');await expect(panel(page)).toContainText(/fontanería/i,{timeout:60000});await expect(publicar.last()).toBeVisible({timeout:60000});
 await di(page,'es una fuga debajo del fregadero, desde ayer');await expect(conDetalle).toHaveCount(1,{timeout:60000});await expect(publicar).toHaveCount(0);await expect(panel(page).getByRole('button',{name:'¿Cómo lo contacto?',exact:true})).toHaveCount(1);await expect(panel(page)).toContainText('debajo del fregadero');await expect(panel(page)).not.toContainText('en todo Costa Rica');await captura(page,'hilo-lista',p);
 await conDetalle.click();await publicar.last().click({timeout:60000});
 await expect(page).toHaveURL(/\/publicar-solicitud$/,{timeout:60000});await expect(page.locator('body')).not.toContainText('debajo del fregadero');
});

// The assistant only guides (docs/asistente/rondas.md, round 30): the button to the tool, empty, and nothing of what was told goes with it.
for(const en of [false,true])test(`each thing to do opens its own tool, empty [${en?'en':'es'}]`,async({page,baseURL},info)=>{
 soloGuia();test.setTimeout(300000);const t=(es:string,ingles:string)=>en?ingles:es,p=en?'/en':'';await signIn(page,baseURL!,pro);
 for(const [dicho,boton,ruta] of [
  [t('Hágame una cotización para Rosa Mora: 3 tomas a 15 mil cada una','Make a quote for Rosa Mora: 3 outlets at 15,000 each'),t('Ir a Cotizaciones','Open Quotes'),/* /cotizar, and from there the editor of a professional. */'/dashboard/profesional'],
  [t('Quiero hacer mi currículum','Make my resume'),t('Hacer mi currículum','Make my resume'),'/dashboard/profesional'],
  [t('Publicar un empleo de ayudante de plomería','Post a job for a plumbing assistant'),t('Publicar empleo','Post a job'),'/empleos/publicar'],
  [t('Cambiar mi horario','Change my hours'),t('Editar mi horario','Edit my hours'),'/dashboard/profesional'],
 ] as const){
  await page.evaluate(()=>sessionStorage.clear()).catch(()=>{});await abrir(page,`${p}/asistente`);await di(page,dicho);
  await expect(page.locator('[data-asistente-confirm]')).toHaveCount(0);
  const ir=panel(page).getByRole('button',{name:boton,exact:true}).last();await expect(ir).toBeVisible({timeout:60000});
  await ir.click();
  await expect.poll(()=>new URL(page.url()).pathname,{timeout:60000}).toBe(p+ruta);await expect(page.locator('body')).not.toContainText('Rosa Mora');
 }
 await captura(page,`solo-guia-${en?'en':'es'}`,info.project.name);
});

test('favorites: a job, a promotion, a request and a business, like their own button',async({page,baseURL},info)=>{
 soloConFlujos();
 test.setTimeout(300000);const manana=new Date(Date.now()+20*86400000).toISOString().slice(0,10);
 const {data:j}=await db.from('job_posts').insert({employer_id:pro.professionalId!,title:'Ayudante favorito',description:'Ayudar en instalaciones de lunes a viernes, en Alajuela.',employment_type:'full_time',experience_level:'any',workplace_type:'onsite',location_label:'Alajuela',currency:'CRC',show_salary:false,openings:1,status:'published'}).select('id').single().throwOnError();
 const {data:o}=await db.from('professional_offers').insert({professional_id:pro.professionalId!,title:'Promoción favorita',description:'Incluye materiales y garantía.',offer_type:'service_offer',service_label:'Plomería',price_now:15000,price_before:20000,currency:'CRC',valid_until:manana,status:'published'}).select('id').single().throwOnError();
 const {data:s}=await db.from('projects').insert({client_id:pro.id,title:'Pintar la sala',description:'Pintar una sala de tamaño mediano.',category_id:'pintura',provincia_id:'al',canton_id:'al-al',status:'open',allow_direct_contact:true,allow_phone_contact:false}).select('id').single().throwOnError();
 const {data:lugar}=await db.from('dir_places').select('slug').eq('status','published').limit(1).maybeSingle();
 try{
  await signIn(page,baseURL!,client);let n=0;
  for(const [ruta,nombre] of [[`/empleos/ayudante-favorito-${j!.id.slice(0,8)}`,'Ayudante favorito'],[`/promociones/promocion-favorita-${o!.id.slice(0,8)}`,'Promoción favorita'],[`/solicitudes/pintar-la-sala-${s!.id.slice(0,8)}`,'Pintar la sala'],...(lugar?[[`/negocios/${lugar.slug}`,'']]:[])] as [string,string][]){
   await abrir(page,ruta);await di(page,'Guardar en favoritos');await expect(tarjeta(page)).toContainText(nombre||'Guardar en favoritos',{timeout:60000});await tarjeta(page).locator('[data-asistente-confirmar]').click();await lista(page,++n);await expect(panel(page)).toContainText('en sus favoritos.');
  }
  const {data}=await db.from('saved_items').select('item_type, item_id, snapshot').eq('user_id',client.id).throwOnError();
  expect(data!.map(x=>`${x.item_type}:${x.item_id}:${x.snapshot.title}`).sort()).toEqual([`job:${j!.id}:Ayudante favorito`,`offer:${o!.id}:Promoción favorita`,`project:${s!.id}:Pintar la sala`].sort());
  if(lugar){const r=await page.request.get(`/api/listas?slug=${lugar.slug}`);expect((await r.json()).items.filter((x:{hasPlace:boolean})=>x.hasPlace).map((x:{name:string})=>x.name)).toEqual(['Quiero ir']);}
  else info.annotations.push({type:'note',description:'no published business in this database'});
  await page.goto('/dashboard/profesional?tab=saved',{waitUntil:'domcontentloaded'});for(const [pestana,nombre] of [['Empleos','Ayudante favorito'],['Promociones','Promoción favorita'],['Solicitudes','Pintar la sala']]){await page.getByRole('button',{name:pestana,exact:true}).or(page.getByRole('tab',{name:pestana,exact:true})).first().click({timeout:60000});await expect(page.locator('body')).toContainText(nombre!,{timeout:60000});}await captura(page,'favoritos-panel',info.project.name);
 }finally{await db.from('saved_items').delete().eq('user_id',client.id);await db.from('projects').delete().eq('id',s!.id);await db.from('job_posts').delete().eq('id',j!.id);await db.from('professional_offers').delete().eq('id',o!.id);}
});

test('Mi perfil saves the areas with the same library as the assistant',async({page,baseURL},info)=>{
 test.setTimeout(240000);
 await db.from('professionals').update({workplaces:[{id:'w1',name:'Alajuela, Alajuela',address:'',level:'canton',provinciaId:'al',cantonId:'al-al',homeService:true,receivesClients:false}],provincia_id:'al',canton_id:'al-al',coverage_country:false}).eq('id',pro.professionalId!).throwOnError();
 await signIn(page,baseURL!,pro);await page.goto('/dashboard/profesional?tab=profile&mode=offer&focus=location',{waitUntil:'domcontentloaded',timeout:90000});
 await page.getByRole('button',{name:'Agregar otra zona',exact:true}).or(page.getByRole('button',{name:'Un cantón',exact:true})).first().click({timeout:60000});await captura(page,'ubicacion',info.project.name);
 await page.getByRole('button',{name:'Elija una provincia',exact:true}).click();await page.getByRole('option',{name:'Heredia',exact:true}).click();await page.getByRole('button',{name:'Elija un cantón',exact:true}).click();await page.getByRole('option',{name:'Barva',exact:true}).click();
 await page.getByRole('button',{name:'Agregar zona',exact:true}).click();await page.getByRole('button',{name:'Guardar cambios',exact:true}).click();
 await expect.poll(async()=>(await db.from('professionals').select('search_cantones').eq('id',pro.professionalId!).single().throwOnError()).data!.search_cantones,{timeout:60000}).toEqual(['al-al','he-ba']);
 const {data}=await db.from('professionals').select('provincia_id, canton_id, service_type, coverage_country, coverage_areas, workplaces').eq('id',pro.professionalId!).single().throwOnError();
 expect(data).toMatchObject({provincia_id:'al',canton_id:'al-al',service_type:'mobile',coverage_country:false});expect(data!.workplaces).toHaveLength(2);
});

for(const en of [false,true])test(`prepared conversations: the examples of each screen, tapped to a result and back [${en?'en':'es'}]`,async({page,baseURL},info)=>{
 test.setTimeout(660000);
 const p=en?'/en':'',ejemplo=(n:string)=>page.locator('[data-asistente-starters]').last().getByRole('button',{name:n,exact:true}),dice=(r:RegExp)=>expect(panel(page)).toContainText(r,{timeout:60000});
 // No step may fail.
 const fallas:string[]=[];page.on('response',async r=>{if(r.url().endsWith('/api/asistente')&&r.status()>=400)fallas.push(`${r.status()}`);});
 // Searches are kept five minutes: wait until this one knows the new account.
 await expect.poll(async()=>(await page.request.post('/api/asistente',{headers:{origin:new URL(baseURL!).origin},data:{action:'propose',text:en?'plumber in Alajuela':'plomero en Alajuela',locale:en?'en':'es',platform:'web',history:[]}})).text(),{timeout:360000,intervals:[2000,5000,10000]}).toContain(NEGOCIO);
 await abrir(page,`${p}/asistente`);
 await expect(page.locator('[data-asistente-starters]').last().getByRole('button')).toHaveCount(4);
 await captura(page,`guiada-inicio-${en?'en':'es'}`,info.project.name);
 // A tap before the page is ready does nothing: again until it is sent.
 await expect(async()=>{const b=ejemplo(en?'Find a professional':'Encontrar un profesional');if(await b.isVisible())await b.click({timeout:2000});await expect(b).toHaveCount(0,{timeout:2000});}).toPass({timeout:60000});
 await dice(en?/What do you need\?/:/¿Qué necesita\?/);await chip(page,en?'Plumbing':'Fontanería');
 await dice(en?/Where\?/:/¿En qué lugar\?/);await expect(page.locator('[data-asistente-chips]').last()).toContainText(en?'Use my location':'Usar mi ubicación');await captura(page,`guiada-zona-${en?'en':'es'}`,info.project.name);await chip(page,'Alajuela');
 await dice(new RegExp(NEGOCIO));await captura(page,`guiada-resultado-${en?'en':'es'}`,info.project.name);
 // Opening the result and coming back: the conversation is still there.
 await panel(page).getByRole('link',{name:new RegExp(NEGOCIO)}).first().click();await expect(page).toHaveURL(new RegExp(`/${slug}$`),{timeout:60000});
 await page.goBack();await dice(new RegExp(NEGOCIO));
 expect(fallas).toEqual([]);
});
test('prepared conversations: the same examples on every page, and a profile answers about itself only while it is open',async({page},info)=>{
 test.setTimeout(300000);
 const ejemplos=()=>page.locator('[data-asistente-starters]').last();
 await abrir(page,'/empleos');await expect(ejemplos()).toContainText('Buscar empleo');
 await ejemplos().getByRole('button',{name:'Buscar empleo',exact:true}).click();await expect(panel(page)).toContainText('¿Qué trabajo busca?',{timeout:60000});
 await page.evaluate(()=>sessionStorage.clear());
 await abrir(page,`/profesionales/${slug}`);await expect(ejemplos().getByRole('button')).toHaveText(['Encontrar un profesional','Dónde comer','Publicar una solicitud','Buscar empleo']);
 const pregunta=()=>di(page,'¿Qué servicios ofrece?');
 await pregunta();await expect(panel(page)).toContainText(`${NEGOCIO} ofrece: Fontanería`,{timeout:60000});
 await captura(page,'guiada-perfil',info.project.name);
 // The search of a service has the same shape of address: no profile is assumed there.
 await abrir(page,'/profesionales/plomeria');await pregunta();await expect(panel(page)).toContainText('¿De cuál negocio o profesional?',{timeout:60000});
});
