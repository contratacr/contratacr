import {test,expect,type Page} from 'playwright/test';

// Directory app, WS5: the /solicitudes board on phones (the "Proyectos" hub until 2026-12-10) and the "Asistente" screen (/asistente). Both need the
// directory flag (DIR_ENABLED: on in development / the test preview). The assistant backend is mocked: no model, no data.
// Runs in Pro Local Regression (playwright.pro-local.config.ts, directory on). It was directory-app-projects-assistant.spec.ts
// until 2026-11-30: Regression Tests builds with the directory off, where /asistente answers 404 and there is no hub.
// 2026-12-16: one assistant for the whole site (POST /api/asistente → {replies:[{kind,text,…}]}).
const mock=async(page:Page,text='Puedo ayudarle a encontrar un profesional.')=>{
 await page.route('**/api/asistente',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({replies:[{kind:'answer',text}]})}));
};
const accept=async(page:Page)=>{await page.getByRole('button',{name:/^(De acuerdo|Agree|Accept)/i}).first().click({timeout:1500}).catch(()=>{});};

test.describe('mobile 390',()=>{
 test.use({viewport:{width:390,height:844}});

 // 2026-12-11: the Yelp-style «Proyectos» hub of /solicitudes was removed on purpose (f32360b1b, testing-notes 2026-12-10
 // «Solicitudes: lista en el teléfono con toda la información» and «Solicitudes igual a Empleos»): phones show the board,
 // with the same header as /empleos (search, then «Publicar una solicitud»). These two tests now check that board.
 test('Solicitudes on the phone: the board with search and «Publicar una solicitud», no hub, no sideways scroll',async({page})=>{
  await page.goto('/solicitudes');await accept(page);
  await expect(page.getByRole('heading',{level:1,name:'Solicitudes'})).toBeVisible();
  await expect(page.locator('[data-projects-hub]')).toHaveCount(0);
  await expect(page.getByRole('textbox',{name:'¿Qué solicitud busca?'})).toBeVisible();
  const post=page.locator('[data-solicitudes-publicar]').filter({visible:true}).first();
  await expect(post).toHaveText('Publicar una solicitud');
  await expect(post).toHaveAttribute('href',/\/publicar-solicitud\?desde=proyectos$/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
 });

 test('Solicitudes board in English and the community address shows the same board',async({page})=>{
  await page.goto('/en/solicitudes');await accept(page);
  await expect(page.getByRole('heading',{level:1,name:'Requests'})).toBeVisible();
  await expect(page.locator('[data-solicitudes-publicar]').filter({visible:true}).first()).toHaveText('Post a request');
  await page.goto('/solicitudes?vista=comunidad');
  await expect(page.locator('[data-projects-hub]')).toHaveCount(0);
  await expect(page.getByRole('heading',{level:1,name:'Solicitudes'})).toBeVisible();
 });

 test('Asistente: anonymous, greeting, one list of start rows, reply',async({page})=>{
  await mock(page);
  await page.goto('/asistente');await accept(page);
  const s=page.locator('[data-assistant-screen]');
  await expect(s.locator('[data-assistant-greeting]')).toHaveText('¿En qué le ayudo?');
  // One list, no duplicate chips: five rows for a visitor («Agregar un servicio» is for professionals only).
  await expect(s.locator('[data-asistente-fila]')).toHaveCount(5);
  await expect(s.locator('[data-asistente-starters]')).toHaveCount(0);
  await expect(s.locator('[data-asistente-fila="servicio"]')).toHaveCount(0);
  await expect(s.locator('[data-asistente-fila] [data-icono-tono]').nth(0)).toHaveAttribute('data-icono-tono','cielo');
  await expect(s.locator('[data-asistente-fila] [data-icono-tono]').nth(1)).toHaveAttribute('data-icono-tono','hielo');
  await s.locator('[data-asistente-fila="buscar"]').click();
  await expect(s.getByPlaceholder('Pregunte lo que quiera...')).toHaveValue('Busco ');
  const input=s.getByPlaceholder('Pregunte lo que quiera...');
  await input.fill('Necesito un electricista');await input.press('Enter');
  await expect(s.getByText('Puedo ayudarle a encontrar un profesional.')).toBeVisible();
  // History panel keeps the conversation locally.
  await s.locator('[data-assistant-history]').click();
  await expect(s.locator('[data-assistant-panel]').getByText('Necesito un electricista')).toBeVisible();
 });

 test('Asistente ?q= auto-sends and offers Solicitar cotización',async({page})=>{
  await mock(page);
  await page.goto('/asistente?q=necesito%20un%20plomero&cat=plomeria');await accept(page);
  const s=page.locator('[data-assistant-screen]');
  await expect(s.getByText('necesito un plomero')).toBeVisible();
  await expect(s.getByText('Puedo ayudarle a encontrar un profesional.')).toBeVisible();
  await expect(s.locator('[data-assistant-quote]')).toHaveText('Solicitar cotización');
  await s.locator('[data-assistant-quote]').click();
  await expect(page).toHaveURL(/\/publicar-solicitud\?categoria=plomeria/);
 });

 test('Asistente in English',async({page})=>{
  await page.goto('/en/asistente');await accept(page);
  const s=page.locator('[data-assistant-screen]');
  await expect(s.getByPlaceholder('Ask anything...')).toBeVisible();
  await expect(s.locator('[data-asistente-fila="buscar"]')).toContainText('Find a professional or business');
 });
});

test.describe('desktop 1280',()=>{
 test.use({viewport:{width:1280,height:900}});

 test('/solicitudes keeps the board and /asistente is a centered column',async({page})=>{
  await mock(page);
  await page.goto('/solicitudes');await accept(page);
  await expect(page.getByRole('heading',{name:'Solicitudes',exact:true}).first()).toBeVisible();
  await expect(page.locator('[data-projects-hub]')).toBeHidden();
  await page.goto('/asistente');
  const s=page.locator('[data-assistant-screen]');
  const box=await s.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(721);
  await expect(s.getByPlaceholder('Pregunte lo que quiera...')).toBeVisible();
 });
});
