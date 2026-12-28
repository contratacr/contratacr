import {randomUUID} from 'node:crypto';
import {test,expect,type Browser,type BrowserContext,type Page} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import {createClient} from '@supabase/supabase-js';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {directoryEnabled,expectNoHorizontalOverflow} from './helpers';
import {expectInstantLoad} from './instant-load';
import {cartaInicial,prellenar} from '../../src/lib/cv/documento';
import {normalizarPreguntas,preguntasSugeridas,textoDePregunta,validarRespuestas} from '../../src/lib/jobs/postulacion';

// Postularse a un empleo con CV y preguntas cortas (30-nov-2026, migración 660). Cubre: el empleador elige preguntas al
// editar; el candidato se postula con su CV de ContrataCR y con un archivo; el candidato sin CV va al generador (CV y
// carta) y vuelve con lo escrito; la lista «Postulantes» y sus estados; la tarjeta en Mensajes; los avisos de los dos
// lados; el texto de WhatsApp; y la privacidad (RLS: otra cuenta no lee la postulación). Cuentas desechables, se limpian.
const db=regressionAdminClient();
const PREGUNTAS=normalizarPreguntas([preguntasSugeridas(false)[0],preguntasSugeridas(false)[2],preguntasSugeridas(false)[4]]);
const PDF=Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

test.describe('@contract postulación: preguntas, respuestas y texto de WhatsApp',()=>{
 test('las respuestas se validan contra las preguntas y el texto para preguntar no lleva la postulación ni datos de contacto',()=>{
  expect(normalizarPreguntas([...PREGUNTAS,{id:'x',tipo:'texto',texto:'Cuarta',obligatoria:true}])).toHaveLength(3);
  expect(validarRespuestas(PREGUNTAS,{inicio:'De inmediato'}).ok).toBe(false);
  expect(validarRespuestas(PREGUNTAS,{inicio:'Mañana',transporte:'si'}).ok).toBe(false);
  const ok=validarRespuestas(PREGUNTAS,{inicio:'De inmediato',transporte:'si'});
  expect(ok.ok).toBe(true);
  const texto=textoDePregunta({en:false,saludo:'Ana',puesto:'Cajero'});
  expect(texto).toContain('Hola Ana, antes de postularme tengo una pregunta sobre la vacante de "Cajero"');
  // Es una pregunta, no una postulación: ni respuestas, ni nota, ni el enlace del currículum, ni datos de contacto.
  expect(texto).not.toMatch(/quiero postular|transporte|curr[ií]culum|https?:/i);
  expect(texto).not.toMatch(/@|\b\d{8}\b|c[eé]dula/i);
 });
});

type Fixture={employer:DisposableAccount;candidate:DisposableAccount;outsider:DisposableAccount;jobId:string;title:string};
async function signIn(page:Page,baseURL:string,account:DisposableAccount){
 const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>{await page.context().addCookies(cookies.map(c=>({name:c.name,value:c.value,url:baseURL,sameSite:'Lax' as const})));}}});
 expect((await auth.auth.signInWithPassword({email:account.email,password:account.password})).error).toBeNull();
}
async function contextFor(browser:Browser,baseURL:string,account:DisposableAccount):Promise<BrowserContext>{
 const context=await browser.newContext({baseURL});const page=await context.newPage();await signIn(page,baseURL,account);await page.close();return context;
}
/** A REST client with the person's own session: the same reads the browser can make (RLS applies). */
async function restAs(account:DisposableAccount){
 const client=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false}});
 expect((await client.auth.signInWithPassword({email:account.email,password:account.password})).error).toBeNull();
 return client;
}
async function fixture(prefix:string,{questions=PREGUNTAS}:{questions?:unknown[]}={}):Promise<Fixture>{
 const employer=await createDisposableAccount({prefix:`${prefix}-emp`,professional:true,publicDiscoverable:true});
 const candidate=await createDisposableAccount({prefix:`${prefix}-cand`});
 const outsider=await createDisposableAccount({prefix:`${prefix}-out`});
 const jobId=randomUUID(),title='Cajero de prueba '+jobId.slice(0,8);
 await db.from('professionals').update({business_name:'Empleador Postulaciones '+jobId.slice(0,6),whatsapp:'+50670009999'}).eq('id',employer.professionalId!).throwOnError();
 const category=(await db.from('professionals').select('category_id').eq('id',employer.professionalId!).single().throwOnError()).data!.category_id;
 await db.from('job_posts').insert({id:jobId,employer_id:employer.professionalId,service_category_id:category,title,description:'Vacante de prueba para postularse con CV y preguntas cortas, solo existe durante la prueba.',employment_type:'full_time',workplace_type:'remote',location_label:null,show_salary:false,openings:1,status:'published',responsibilities:['Atender la caja'],requirements:['Puntualidad'],benefits:[],screening_questions:questions}).throwOnError();
 return {employer,candidate,outsider,jobId,title};
}
async function cleanup(f:Fixture|undefined){
 if(!f)return;
 const apps=(await db.from('job_applications').select('id,conversation_id').eq('job_id',f.jobId)).data??[];
 await db.from('job_applications').delete().eq('job_id',f.jobId);
 for(const a of apps)if(a.conversation_id)await db.from('direct_conversations').delete().eq('id',a.conversation_id);
 await db.from('direct_conversations').delete().eq('client_id',f.candidate.id);
 const files=(await db.storage.from('professional-cvs').list(`${f.candidate.id}/postulaciones`)).data??[];
 for(const dir of files){const inner=(await db.storage.from('professional-cvs').list(`${f.candidate.id}/postulaciones/${dir.name}`)).data??[];if(inner.length)await db.storage.from('professional-cvs').remove(inner.map(x=>`${f.candidate.id}/postulaciones/${dir.name}/${x.name}`));}
 await db.from('job_posts').delete().eq('id',f.jobId);
 await db.from('cv_documents').delete().eq('user_id',f.candidate.id);
 for(const a of [f.candidate,f.outsider,f.employer])await cleanupDisposableAccount(a);
}
async function cvDocument(account:DisposableAccount,titulo='CV para cajero'){
 const cv=prellenar({nombre:'Candidata Prueba',correo:account.email,telefono:'',ubicacion:'Atenas, Alajuela',enlace:'',bio:'Atención al cliente y manejo de caja.',servicios:['Atención al cliente'],cv:{education:[],experience:[{title:'Cajera',organization:'Super Prueba',period:'2022 - 2025',description:'Cobro y cierre de caja.'}],skills:['Caja']},idiomas:[],certificaciones:[]},'es');
 const id=randomUUID();
 await db.from('cv_documents').insert({id,user_id:account.id,tipo:'cv',titulo,datos:{cv,carta:cartaInicial(cv)}}).throwOnError();
 return id;
}
const appOf=async(f:Fixture)=>(await db.from('job_applications').select('*').eq('job_id',f.jobId).eq('applicant_id',f.candidate.id).maybeSingle()).data;
const notices=async(userId:string,type:string)=>((await db.from('notifications').select('title,message,data').eq('user_id',userId).eq('type',type)).data??[]) as Array<{title:string;message:string;data:Record<string,unknown>}>;
/** «Postularme» goes one thing at a time (2026-12-26): resume, letter, questions, review. */
const enPaso=(page:Page,id:string)=>expect(page.getByTestId('postular-form')).toHaveAttribute('data-form-paso',id,{timeout:20000});
const siguiente=async(page:Page,id:string)=>{await page.locator('[data-pasos-siguiente]').click();await enPaso(page,id);};
const subir=async(page:Page,id:string)=>{await page.locator('[data-pasos-atras], [data-native-back="postular"]').filter({visible:true}).last().click();await enPaso(page,id);};
/** The page ignores a tap on «Enviar» in the first 0.6 s of the review, so a double tap on «Siguiente» does not send. */
const enviar=async(page:Page)=>{await page.waitForTimeout(700);await page.getByTestId('postular-enviar').click();};
async function answerQuestions(page:Page){
 const form=page.getByTestId('postular-form');
 await siguiente(page,'carta');await siguiente(page,'preguntas');
 await form.locator('[data-campo="pregunta-inicio"]').click();await page.locator('[data-opcion="De inmediato"]').click();
 await form.locator('[data-pregunta="transporte"]').getByRole('button',{name:'Sí',exact:true}).click();
 await form.locator('[data-pregunta="salario"]').getByRole('textbox').fill('450000 colones');
 await siguiente(page,'revisar');
 await form.getByTestId('postular-nota').fill('Puedo empezar el lunes.');
}

test.beforeEach(()=>{expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');});

test('employer adds up to three screening questions when editing the job',async({page,baseURL})=>{
 test.setTimeout(150000);
 const f=await fixture('jobapp-q',{questions:[]});
 try{
  await signIn(page,baseURL!,f.employer);
  await expectInstantLoad(page,`/es/empleos/${f.jobId}/editar`);
  const editor=page.getByTestId('preguntas-editor');
  // 2026-12-11 «Publicar empleo y promoción por pasos» (directory on): editing opens on «Revisar y guardar»; the
  // questions live in step 7, reached with «Editar» on the «Preguntas» row, and «Siguiente» goes back to the summary.
  const porPasos=await directoryEnabled(page.request);
  if(porPasos){await page.locator('[data-resumen-editar="preguntas"]').click();await expect(page.locator('[data-form-pasos="empleo"]')).toHaveAttribute('data-form-paso','7');}
  await editor.scrollIntoViewIfNeeded();
  await editor.locator('[data-pregunta-sugerida="inicio"]').click();
  await editor.locator('[data-pregunta-sugerida="licencia"]').click();
  await editor.getByTestId('pregunta-propia').click();
  await editor.getByRole('textbox',{name:'Pregunta 3'}).fill('¿Trabaja fines de semana?');
  // Three is the limit: the other suggestions are disabled.
  await expect(editor.locator('[data-pregunta-sugerida="transporte"]')).toBeDisabled();
  await expect(editor.getByTestId('pregunta-propia')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  if(porPasos){await page.locator('[data-pasos-siguiente]').click();await expect(page.locator('[data-resumen-fila="preguntas"]')).toContainText('3 preguntas');}
  await page.getByRole('button',{name:'Guardar cambios'}).click();
  await expect.poll(async()=>((await db.from('job_posts').select('screening_questions').eq('id',f.jobId).single()).data?.screening_questions as Array<{id:string}>|undefined)?.map(q=>q.id)).toEqual(['inicio','licencia','propia1']);
  const q=(await db.from('job_posts').select('screening_questions').eq('id',f.jobId).single()).data!.screening_questions as Array<{texto:string;tipo:string}>;
  expect(q[2]).toMatchObject({texto:'¿Trabaja fines de semana?',tipo:'si_no'});
 }finally{await cleanup(f);}
});

test('candidate applies with a ContrataCR CV: panel list, status change, message card, notifications and WhatsApp text',async({page,browser,baseURL})=>{
 test.setTimeout(240000);
 const f=await fixture('jobapp-cv');
 let employerCtx:BrowserContext|undefined;
 try{
  const cvId=await cvDocument(f.candidate);
  await signIn(page,baseURL!,f.candidate);
  // The job detail: «Postularme» alone (writing to the employer lives inside it) ; preparing the resume and the letter is only inside «Postularme».
  await expectInstantLoad(page,`/es/empleos/${f.jobId}`);
  await expect(page.getByTestId('job-postularme').filter({visible:true}).first()).toBeVisible();
  await expect(page.getByTestId('preparar-postulacion')).toHaveCount(0);

  await expectInstantLoad(page,`/es/empleos/${f.jobId}/postular`);
  await expect(page.getByTestId('postular-puesto')).toHaveText(f.title);
  await expect(page.locator(`[data-cv-doc="${cvId}"] input`)).toBeChecked();
  await expect(page.getByTestId('preparar-postulacion')).toBeVisible();
  await expect(page.getByTestId('postular-revisar-cv')).toContainText('Revisar mi CV');
  // The resume can be seen before sending it, without leaving the page.
  await page.getByTestId('cv-ver').first().click();
  await expect(page.getByTestId('ver-documento').locator('svg').first()).toBeVisible({timeout:20000});
  await page.getByRole('button',{name:'Cerrar'}).filter({visible:true}).first().click();
  await expect(page.getByTestId('ver-documento')).toHaveCount(0);
  await answerQuestions(page);
  await expectNoHorizontalOverflow(page);

  // The browser's back goes up one step and nothing is lost.
  await page.goBack();await enPaso(page,'preguntas');await subir(page,'carta');await subir(page,'cv');
  // The question before applying: only which job it is about, never the application or the candidate's contact data. Nothing is sent.
  let whatsappBody:Record<string,unknown>|null=null;
  await page.route('**/api/contact/whatsapp-link',async route=>{whatsappBody=route.request().postDataJSON();await route.fulfill({json:{href:'about:blank'}});});
  await page.getByTestId('postular-whatsapp').getByRole('button').click();
  await expect.poll(()=>whatsappBody).not.toBeNull();
  const wa=String(whatsappBody!.initialMessage);
  expect(wa).toContain(f.title);expect(wa).toContain('tengo una pregunta');expect(wa).not.toMatch(/quiero postular|De inmediato|transporte|Puedo empezar el lunes|https?:/i);
  expect(wa).not.toContain(f.candidate.email);
  await page.unroute('**/api/contact/whatsapp-link');
  for(const p of page.context().pages())if(p!==page)await p.close();

  await siguiente(page,'carta');await expect(page.getByTestId('postular-escribir-carta')).toContainText('Escribir una carta');
  await page.getByTestId('carta-ninguna').check();await siguiente(page,'preguntas');await siguiente(page,'revisar');
  await expect(page.locator('[data-resumen-fila="inicio"]')).toContainText('De inmediato');
  await enviar(page);
  await expect(page.getByTestId('postulacion-enviada')).toBeVisible({timeout:30000});
  await expect(page.getByTestId('postulacion-estado')).toHaveText('Recibida');
  const app=await appOf(f);
  expect(app).toMatchObject({status:'submitted',cv_source:'builder',cv_document_id:cvId,letter_source:'none',note:'Puedo empezar el lunes.'});
  expect((app!.answers as Array<{id:string;respuesta:string}>).map(a=>[a.id,a.respuesta])).toEqual([['inicio','De inmediato'],['transporte','si'],['salario','450000 colones']]);
  // One application per job and candidate.
  const again=await page.request.post('/api/jobs/applications',{headers:{origin:new URL(baseURL!).origin},multipart:{jobId:f.jobId,cvSource:'builder',cvDocumentId:cvId,answers:'{"inicio":"De inmediato","transporte":"si"}'}});
  expect(again.status()).toBe(409);

  // Notifications on both sides (bell rows that also feed app push).
  await expect.poll(async()=>(await notices(f.employer.id,'job_application')).length).toBe(1);
  expect((await notices(f.employer.id,'job_application'))[0]).toMatchObject({title:'Nueva postulación'});
  expect((await notices(f.candidate.id,'job_application_status')).map(n=>n.title)).toContain('Postulación enviada');
  // The card does not add a generic «Nuevo mensaje» on top of «Nueva postulación».
  expect(await notices(f.employer.id,'direct_message')).toHaveLength(0);

  // Employer: Mis empleos -> the job -> Postulantes.
  employerCtx=await contextFor(browser,baseURL!,f.employer);
  const ep=await employerCtx.newPage();
  await expectInstantLoad(ep,`/es/dashboard/profesional?mode=offer&tab=jobs&job=${f.jobId}&postulante=${app!.id}`);
  const row=ep.locator(`[data-postulante="${app!.id}"]`);
  await expect(row).toBeVisible({timeout:30000});
  await expect(row).toContainText('¿Cuándo puede empezar?');await expect(row).toContainText('De inmediato');await expect(row).toContainText('Puedo empezar el lunes.');
  await expect(row.getByTestId('postulante-cv')).toBeVisible();
  await expect(row.getByTestId('postulante-carta')).toHaveCount(0);
  const cvPdf=await employerCtx.request.get(`/api/jobs/applications/${app!.id}/documento?tipo=cv`);
  expect(cvPdf.status()).toBe(200);expect(cvPdf.headers()['content-type']).toBe('application/pdf');
  await expectNoHorizontalOverflow(ep);
  await row.getByTestId('postulante-estado').selectOption('shortlisted');
  await expect.poll(async()=>(await appOf(f))?.status).toBe('shortlisted');
  await expect.poll(async()=>(await notices(f.candidate.id,'job_application_status')).some(n=>/fue preseleccionada/.test(n.message))).toBe(true);
  // The employer cannot mark it withdrawn; that is the candidate's decision.
  expect((await employerCtx.request.patch('/api/jobs/applications',{headers:{origin:new URL(baseURL!).origin},data:{id:app!.id,status:'withdrawn'}})).status()).toBe(400);

  // The structured card in Messages, then a reply that notifies the candidate.
  await ep.goto(`/es/mensajes?conversation=${app!.conversation_id}`);
  const card=ep.getByTestId('tarjeta-postulacion').filter({visible:true});
  await expect(card).toBeVisible({timeout:30000});
  await expect(card).toContainText(f.title);await expect(card.getByTestId('tarjeta-cv')).toContainText('CV para cajero');await expect(card.getByTestId('tarjeta-carta')).toHaveCount(0);
  await expect(card).toContainText('¿Tiene transporte propio?');
  const composer=ep.getByRole('textbox',{name:/Escriba un mensaje|Mensaje/i}).filter({visible:true}).first();
  await composer.fill('Gracias, la llamamos esta semana.');
  await composer.press('Enter');
  await expect.poll(async()=>(await notices(f.candidate.id,'direct_message')).length,{timeout:20000}).toBe(1);

  // Candidate sees the new status on the same page (server render).
  await expectInstantLoad(page,`/es/empleos/${f.jobId}/postular`);
  await expect(page.getByTestId('postulacion-estado')).toHaveText('Preseleccionada');
 }finally{await employerCtx?.close();await cleanup(f);}
});

test('candidate applies with an uploaded file; RLS keeps the application private; withdrawing hides the CV',async({page,browser,baseURL})=>{
 test.setTimeout(200000);
 const f=await fixture('jobapp-file');
 let employerCtx:BrowserContext|undefined,outsiderCtx:BrowserContext|undefined;
 try{
  await signIn(page,baseURL!,f.candidate);
  await expectInstantLoad(page,`/es/empleos/${f.jobId}/postular`);
  // No CV yet: the direct path to the builder says «Crear mi CV».
  await expect(page.getByTestId('postular-crear-cv')).toHaveText(/Crear mi CV/);
  await page.getByTestId('cv-archivo').setInputFiles({name:'mi-cv.pdf',mimeType:'application/pdf',buffer:PDF});
  await expect(page.getByTestId('cv-opcion-archivo')).toBeChecked();
  await page.getByTestId('cv-ver-archivo').click();
  await expect(page.getByTestId('ver-documento').locator('canvas')).toHaveCount(1,{timeout:20000});
  await page.getByRole('button',{name:'Cerrar'}).filter({visible:true}).first().click();
  await answerQuestions(page);
  await enviar(page);
  await expect(page.getByTestId('postulacion-enviada')).toBeVisible({timeout:30000});
  const app=await appOf(f);
  expect(app).toMatchObject({cv_source:'upload',cv_file_mime:'application/pdf'});
  expect(String(app!.cv_file_path)).toMatch(new RegExp(`^${f.candidate.id}/postulaciones/${app!.id}/cv-`));

  employerCtx=await contextFor(browser,baseURL!,f.employer);
  outsiderCtx=await contextFor(browser,baseURL!,f.outsider);
  const doc=`/api/jobs/applications/${app!.id}/documento?tipo=cv`;
  expect((await employerCtx.request.get(doc)).status()).toBe(200);
  expect((await outsiderCtx.request.get(doc)).status()).toBe(404);
  expect((await outsiderCtx.request.patch('/api/jobs/applications',{headers:{origin:new URL(baseURL!).origin},data:{id:app!.id,status:'hired'}})).status()).toBe(404);

  // RLS: another account cannot read the row, the answers or the draft; nobody writes rows directly.
  const outsider=await restAs(f.outsider);
  expect((await outsider.from('job_applications').select('id,answers,note').eq('id',app!.id)).data).toEqual([]);
  expect((await outsider.from('job_application_drafts').select('*').eq('user_id',f.candidate.id)).data).toEqual([]);
  const candidate=await restAs(f.candidate);
  expect((await candidate.from('job_applications').select('id').eq('id',app!.id)).data).toHaveLength(1);
  // No direct writes: depending on the table grants the request is refused or matches no row (no UPDATE policy). Either way nothing changes.
  const blocked=(r:{error:unknown;data:unknown[]|null})=>r.error!==null||(r.data??[]).length===0;
  expect(blocked(await candidate.from('job_applications').update({status:'hired'}).eq('id',app!.id).select('id'))).toBe(true);
  const employer=await restAs(f.employer);
  expect((await employer.from('job_applications').select('id,answers').eq('id',app!.id)).data).toHaveLength(1);
  expect(blocked(await employer.from('job_applications').update({answers:[]}).eq('id',app!.id).select('id'))).toBe(true);
  const unchanged=await appOf(f);
  expect(unchanged).toMatchObject({status:'submitted'});expect((unchanged!.answers as unknown[]).length).toBe(3);
  // The file itself never goes out of storage directly.
  expect((await employer.storage.from('professional-cvs').download(String(app!.cv_file_path))).error).not.toBeNull();

  // Withdraw: the employer is told and no longer sees the CV.
  await page.getByTestId('postulacion-retirar').click();
  await page.getByRole('button',{name:'Retirar',exact:true}).click();
  await expect(page.getByTestId('postulacion-enviada')).toHaveAttribute('data-estado','withdrawn',{timeout:20000});
  expect((await appOf(f))).toMatchObject({status:'withdrawn',cv_source:null,cv_file_path:null});
  expect((await employerCtx.request.get(doc)).status()).toBe(404);
  await expect.poll(async()=>(await notices(f.employer.id,'job_application_status')).some(n=>n.title==='Postulación retirada')).toBe(true);
 }finally{await employerCtx?.close();await outsiderCtx?.close();await cleanup(f);}
});

test('candidate without a CV goes to the builder for the CV and the letter and comes back to the same application',async({page,baseURL})=>{
 test.setTimeout(240000);
 const f=await fixture('jobapp-trip');
 try{
  await signIn(page,baseURL!,f.candidate);
  await expectInstantLoad(page,`/es/empleos/${f.jobId}/postular`);
  await page.getByTestId('cv-archivo').setInputFiles({name:'mi-cv.pdf',mimeType:'application/pdf',buffer:PDF});
  await answerQuestions(page);await subir(page,'preguntas');await subir(page,'carta');await subir(page,'cv');
  // The draft is in the account before leaving.
  await page.getByTestId('postular-crear-cv').click();
  await page.waitForURL(/\/dashboard\/profesional\?tab=cv&postulacion=/,{timeout:30000});
  const back=page.getByTestId('cv-volver-postulacion-boton').filter({visible:true});
  await expect(back).toBeVisible({timeout:30000});
  // The builder opened a new resume from the account data; give it a headline and go back.
  const headline=page.getByLabel(/Titular|Puesto o titular|Headline/i).filter({visible:true}).first();
  if(await headline.count())await headline.fill('Cajera con experiencia');
  await back.click();
  await page.waitForURL(new RegExp(`/empleos/${f.jobId}/postular`),{timeout:30000});
  // Everything already written is still there, and the new CV is chosen.
  const form=page.getByTestId('postular-form');
  await enPaso(page,'cv');
  const cvRadio=form.locator('[data-cv-doc] input');
  await expect(cvRadio).toHaveCount(1);await expect(cvRadio).toBeChecked();
  await expect(page.getByTestId('postular-revisar-cv')).toBeVisible();
  await siguiente(page,'carta');
  // Now the letter: the builder opens a new letter for this job and company.
  await page.getByTestId('postular-escribir-carta').click();
  await page.waitForURL(/\/dashboard\/profesional\?tab=carta&postulacion=/,{timeout:30000});
  await expect(page.getByTestId('cv-volver-postulacion-boton').filter({visible:true})).toBeVisible({timeout:30000});
  await page.getByTestId('cv-volver-postulacion-boton').filter({visible:true}).click();
  await page.waitForURL(new RegExp(`/empleos/${f.jobId}/postular`),{timeout:30000});
  await enPaso(page,'carta');await expect(form.locator('[data-carta-doc] input')).toBeChecked();
  await siguiente(page,'preguntas');await expect(form.locator('[data-campo="pregunta-inicio"]')).toHaveText('De inmediato');
  // A reload paints the same filled form in one pass.
  await expectInstantLoad(page,`/es/empleos/${f.jobId}/postular`);
  // Coming from the letter it opens on the letter, also after a reload.
  await enPaso(page,'carta');await siguiente(page,'preguntas');await siguiente(page,'revisar');
  await expect(page.getByTestId('postular-nota')).toHaveValue('Puedo empezar el lunes.');
  // A letter with [brackets] left to fill in is not sent; the person is told why.
  await enviar(page);await enPaso(page,'carta');
  await expect(page.getByRole('alert').filter({hasText:'[corchetes]'})).toBeVisible({timeout:30000});
  expect(await appOf(f)).toBeFalsy();
  const {data:letter,error:letterError}=await db.from('cv_documents').select('id,datos').eq('user_id',f.candidate.id).eq('tipo','carta').single();
  expect(letterError).toBeNull();
  const filled=JSON.parse(JSON.stringify(letter!.datos),(_k,v)=>typeof v==='string'?v.replace(/\[[^\]]+\]/g,'completado'):v);
  expect((await db.from('cv_documents').update({datos:filled}).eq('id',letter!.id)).error).toBeNull();
  await siguiente(page,'preguntas');await siguiente(page,'revisar');
  await enviar(page);
  await expect(page.getByTestId('postulacion-enviada')).toBeVisible({timeout:30000});
  const app=await appOf(f);
  expect(app).toMatchObject({cv_source:'builder',letter_source:'builder'});
  expect((app!.letter_snapshot as {carta:{puesto:string}}).carta.puesto).toBe(f.title);
  // The draft is gone once sent.
  expect((await db.from('job_application_drafts').select('job_id').eq('user_id',f.candidate.id)).data).toEqual([]);
  // Employer panel and card show the CV and the letter as separate items.
  expect((await db.from('direct_messages').select('card').eq('conversation_id',app!.conversation_id).single()).data!.card).toMatchObject({type:'job_application',letter:{label:expect.any(String)}});
 }finally{await cleanup(f);}
});

// Where the round takes whoever published a job (docs/infra/reglas-de-publicaciones.md). Without the 937 table nobody is asked, so only the page, closing and publishing again are covered here.
test('is it still open: one tap closes the job, another one publishes it again, and only for its employer',async({page,browser,baseURL})=>{
 test.setTimeout(150000);
 const f=await fixture('jobapp-disp',{questions:[]});let other:BrowserContext|undefined;
 const estado=async()=>(await db.from('job_posts').select('status').eq('id',f.jobId).single().throwOnError()).data!.status;
 try{
  await signIn(page,baseURL!,f.employer);
  await page.setViewportSize({width:390,height:844});
  await expectInstantLoad(page,`/es/empleos/${f.jobId}/disponible`);
  const card=page.locator('[data-empleo-disponible]');
  await expect(card).toHaveAttribute('data-empleo-disponible','publicado');
  await expect(card.getByRole('heading',{name:'¿Sigue disponible?'})).toBeVisible();
  await expect(card).toContainText(f.title);
  await expectNoHorizontalOverflow(page);
  expect(await estado(),'opening the link changes nothing').toBe('published');
  await card.getByRole('button',{name:'Ya no, cerrar el empleo'}).click();
  await expect(card.getByRole('status')).toHaveText('Su empleo quedó cerrado.');
  expect(await estado()).toBe('closed');
  await page.goto(`/en/empleos/${f.jobId}/disponible`);
  await expect(card).toHaveAttribute('data-empleo-disponible','sin_publicar');
  await card.getByRole('button',{name:'Publish again'}).click();
  await expect(card.getByRole('status')).toBeVisible();
  expect(['published','pending_review']).toContain(await estado());
  other=await contextFor(browser,baseURL!,f.outsider);const op=await other.newPage();
  await op.goto(`/es/empleos/${f.jobId}/disponible`);
  await expect(op.locator('[data-empleo-disponible]')).toHaveCount(0);
 }finally{await other?.close();await cleanup(f);}
});
