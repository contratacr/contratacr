import {test,expect,type Browser,type BrowserContext,type Page} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {emptyBusiness} from '../../src/lib/pro/business';
import {expectNoHorizontalOverflow} from './helpers';
import {expectInstantLoad} from './instant-load';
import {crNow,workStatus,workStatusText,type WorkBlock} from '../../src/lib/work-hours';

// Horario de atención (2026-11-29, migration 630). One source of truth: the hours a professional sets in the panel are
// the rows the Pro appointment calendar books from (pro_appointment_schedules); professionals.work_hours is the trigger
// copy the search reads. Covers: panel editor + in-app nudge, public profile status, search chips that only narrow,
// booking slots inside the hours and the assistant answer. ES and EN. Synthetic accounts only, cleaned up.
test.describe.configure({mode:'serial'});
const db=regressionAdminClient();
const allDay=(days=[1,2,3,4,5,6,7]):WorkBlock[]=>days.map(weekday=>({weekday,start:'00:00',end:'23:45'}));
// All-day blocks end at 23:45: in the last quarter hour of the Costa Rica day nobody «attends now».
const lateNight=()=>crNow().minute>=23*60+30;

async function signedIn(browser:Browser,baseURL:string,account:DisposableAccount):Promise<BrowserContext>{
 const context=await browser.newContext({baseURL});
 const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>{await context.addCookies(cookies.map(c=>({name:c.name,value:c.value,url:baseURL,sameSite:'Lax' as const})));}}});
 expect((await auth.auth.signInWithPassword({email:account.email,password:account.password})).error).toBeNull();
 return context;
}
async function signInPage(page:Page,baseURL:string,account:DisposableAccount){
 const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>{await page.context().addCookies(cookies.map(c=>({name:c.name,value:c.value,url:baseURL,sameSite:'Lax' as const})));}}});
 expect((await auth.auth.signInWithPassword({email:account.email,password:account.password})).error).toBeNull();
}
/** Saves hours through the real endpoint (the same one the panel uses), which also refreshes the public caches. */
async function saveHours(browser:Browser,baseURL:string,account:DisposableAccount,weekly:WorkBlock[],closedDates:string[]=[]){
 const context=await signedIn(browser,baseURL,account);
 try{
  const current=await (await context.request.get('/api/horario-de-atencion')).json();expect(current.available).toBe(true);
  const r=await context.request.post('/api/horario-de-atencion',{headers:{origin:baseURL},data:{revision:current.revision,weekly,closedDates}});
  expect(r.status()).toBe(200);return await r.json();
 }finally{await context.close();}
}
async function provider(prefix:string,name:string,category?:string){
 const account=await createDisposableAccount({prefix,professional:true,publicDiscoverable:true});
 // With a category (assistant fixtures) the profile also sits in the canton of Alajuela (al-al): "en Alajuela" resolves to that canton. The service row carries the category too: search derives professions from services.
 await db.from('professionals').update({business_name:name,oculto_del_buscador:false,...(category?{category_id:category,professions:[category],provincia_id:'al',canton_id:'al-al',services:[{id:'work-hours-service',category,name:'Regression service',active:true,price:'Consultar precio',priceType:'a_convenir',modalities:['presencial','videoconsulta'],startedAt:'2020-01'}]}:{})}).eq('id',account.professionalId!).throwOnError();
 return account;
}
const slugOf=async(id:string)=>(await db.from('professionals').select('slug').eq('id',id).single().throwOnError()).data!.slug as string;
const otherDays=()=>[1,2,3,4,5,6,7].filter(d=>d!==crNow().weekday);

for(const locale of ['es','en'] as const){
 const en=locale==='en';

 test(`panel: the nudge opens «Horario de atención», presets and a day off save to the booking schedule (${locale})`,async({page,baseURL},info)=>{
  test.setTimeout(150000);expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
  const owner=await provider('work-hours-panel','Horario Panel '+Date.now());
  try{
   // New professionals start without hours: the column exists (630) and is NULL.
   expect((await db.from('professionals').select('work_hours').eq('id',owner.professionalId!).single().throwOnError()).data!.work_hours).toBeNull();
   await signInPage(page,baseURL!,owner);
   await expectInstantLoad(page,`/${locale}/dashboard/profesional?mode=offer`);
   // 2026-12-11 («Horario de atención: orden»): «Agregue su horario» is one more step of «Le faltan pasos», not a card of
   // its own. The panel home only shows the «Le faltan N pasos» strip; the step lives in the checklist (tab=completion).
   const stepsLeft=page.getByRole('button',{name:en?/^\d+ steps? left$/:/^Le faltan? \d+ pasos?$/}).filter({visible:true}).first();
   await expect(stepsLeft).toBeVisible();
   await expect(page.locator('[data-completion-step="hours"]').filter({visible:true})).toHaveCount(0);
   await page.screenshot({path:info.outputPath(`panel-nudge-${locale}.png`)});
   await stepsLeft.click();
   await expect(page).toHaveURL(/tab=completion/);
   const nudge=page.locator('[data-completion-step="hours"]').filter({visible:true});
   await expect(nudge).toHaveCount(1);
   await expect(nudge).toContainText(en?'Add your working hours':'Agregue su horario de atención');
   await expect(nudge).toContainText(en?'So you show up when people look for someone available today.':'Así aparece cuando buscan quién atiende hoy.');
   // Right after registration people land on the checklist (tab=completion): the step is there too, once, on every width.
   await page.goto(`/${locale}/dashboard/profesional?mode=offer&tab=completion`);
   await expect(nudge).toHaveCount(1);
   await page.screenshot({path:info.outputPath(`panel-completion-nudge-${locale}.png`)});
   // The step row itself is the button (no «Publicar mi horario» any more).
   await nudge.click();
   const editor=page.locator('[data-work-hours-editor]').filter({visible:true});
   await expect(editor).toBeVisible();await expect(page.locator('[data-completion-step="hours"]')).toHaveCount(0);
   await editor.locator('[data-preset="weekdays"]').click();await editor.locator('[data-preset="saturday"]').click();
   await expect(editor.getByRole('switch',{name:en?'Sunday: closed':'Domingo: cerrado',exact:true})).toHaveAttribute('aria-checked','false');
   // Split Friday: morning and afternoon.
   const friday=editor.locator('[data-work-day="5"]');
   await friday.getByLabel(en?'Friday: until':'Viernes: hasta',{exact:true}).selectOption('12:00');
   await friday.getByRole('button',{name:en?'Add another range':'Agregar otra franja',exact:true}).click();
   await expect(friday.getByLabel(en?'Friday: from':'Viernes: desde',{exact:true})).toHaveCount(2);
   await friday.getByLabel(en?'Friday: from':'Viernes: desde',{exact:true}).nth(1).selectOption('14:00');
   await friday.getByLabel(en?'Friday: until':'Viernes: hasta',{exact:true}).nth(1).selectOption('18:00');
   const dayOff=new Date(Date.parse(crNow().date+'T12:00:00Z')+10*86400000).toISOString().slice(0,10);
   // 2026-12-11 «Fechas especiales, más ordenadas»: «+ Agregar fecha especial» opens a card (fecha, «Ese día», Agregar).
   await editor.locator('[data-special-add]').click();const card=editor.locator('[data-special-form]');
   await card.getByLabel(en?/^(Date|Day off)$/:/^(Fecha|Día libre)$/).fill(dayOff);
   const closed=card.getByRole('radio',{name:en?'Day off':'No atiendo',exact:true});if(await closed.count())await closed.click();
   await card.getByRole('button',{name:en?'Add':'Agregar',exact:true}).click();
   await expect(editor.locator(`[data-closed-date="${dayOff}"]`)).toBeVisible();
   await expectNoHorizontalOverflow(page);await page.screenshot({path:info.outputPath(`panel-editor-${locale}.png`),fullPage:true});
   const saved=page.waitForResponse(r=>r.url().includes('/api/horario-de-atencion')&&r.request().method()==='POST');
   await editor.getByRole('button',{name:en?'Save hours':'Guardar horario',exact:true}).click();
   expect((await saved).status()).toBe(200);
   // 2026-12-11: opened from a «Le faltan pasos» step, saving returns to that checklist (handleSaved → goToCompletionChecklist);
   // opened on its own it stays with «Horario guardado».
   await expect(page).toHaveURL(/[?&]tab=completion/);
   const expected=[1,2,3,4].map(weekday=>({weekday,start:'08:00',end:'17:00'})).concat([{weekday:5,start:'08:00',end:'12:00'},{weekday:5,start:'14:00',end:'18:00'},{weekday:6,start:'08:00',end:'12:00'}]);
   // The canonical row (what clients book from) and the derived search copy are the same hours.
   const row=(await db.from('pro_appointment_schedules').select('weekly,closed_dates,duration_minutes,revision').eq('owner_id',owner.id).single().throwOnError()).data!;
   expect(row).toEqual({weekly:expected,closed_dates:[dayOff],duration_minutes:60,revision:1});
   expect((await db.from('professionals').select('work_hours').eq('id',owner.professionalId!).single().throwOnError()).data!.work_hours).toEqual({weekly:expected,closedDates:[dayOff]});
   // Nobody writes the derived copy directly (guard trigger keeps it).
   await db.from('professionals').update({work_hours:{weekly:[],closedDates:[]}}).eq('id',owner.professionalId!).throwOnError();
   expect((await db.from('professionals').select('work_hours').eq('id',owner.professionalId!).single().throwOnError()).data!.work_hours).toEqual({weekly:expected,closedDates:[dayOff]});
   // Endpoint contract: foreign origin, overlaps and a stale revision are refused.
   expect((await page.request.post('/api/horario-de-atencion',{headers:{origin:'https://invalid.example'},data:{revision:1,weekly:[],closedDates:[]}})).status()).toBe(403);
   expect((await page.request.post('/api/horario-de-atencion',{headers:{origin:baseURL!},data:{revision:1,weekly:[{weekday:1,start:'08:00',end:'12:00'},{weekday:1,start:'11:00',end:'13:00'}],closedDates:[]}})).status()).toBe(400);
   expect((await page.request.post('/api/horario-de-atencion',{headers:{origin:baseURL!},data:{revision:0,weekly:[],closedDates:[]}})).status()).toBe(409);
   // With hours the step is gone for good (2026-12-11: checked in the checklist, where the other steps still show).
   await page.goto(`/${locale}/dashboard/profesional?mode=offer&tab=completion`);
   await expect(page.locator('[data-completion-step]').filter({visible:true}).first()).toBeVisible();
   await expect(page.locator('[data-completion-step="hours"]')).toHaveCount(0);

   // Public profile: the status line like places, in Costa Rica time, painted with the page.
   const slug=await slugOf(owner.professionalId!);
   await page.context().clearCookies();
   await expectInstantLoad(page,`/${locale}/profesionales/${slug}`);
   const block=page.locator('[data-profile-work-hours]').filter({visible:true}).first();
   await expect(block).toBeVisible();
   const status=workStatus({weekly:expected,closedDates:[dayOff]},Date.now())!;
   await expect(block.locator('[data-work-status]')).toContainText(workStatusText(status,en).label);
   await block.locator('summary').click();
   await expect(block).toContainText(en?'Monday to Thursday':'Lunes a jueves');
   await expect(block).toContainText(en?'Sunday':'Domingo');
   await expectNoHorizontalOverflow(page);await page.screenshot({path:info.outputPath(`profile-status-${locale}.png`),fullPage:true});
  }finally{await page.goto('about:blank');await cleanupDisposableAccount(owner);}
 });

 test(`search: «Atiende hoy» and «Atiende ahora» only narrow the results, in the same order (${locale})`,async({page,browser,baseURL},info)=>{
  test.setTimeout(180000);test.skip(lateNight(),'All-day fixtures end at 23:45 Costa Rica time.');
  const token='Atencion'+Date.now().toString(36);
  const solo='Solo'+Date.now().toString(36).split('').reverse().join('');
  const names=['Alfa','Beta','Gama'].map(n=>`${token} ${n}`).concat(`${token} ${solo}`);
  const pros:DisposableAccount[]=[];
  try{
   for(const [i,name] of names.entries())pros.push(await provider('work-hours-search-'+i,name));
   await saveHours(browser,baseURL!,pros[0],allDay());
   await saveHours(browser,baseURL!,pros[1],allDay());
   await saveHours(browser,baseURL!,pros[2],allDay(otherDays()));
   // pros[3] publishes no hours.
   const url=`/${locale}/buscar?q=${encodeURIComponent(token)}&regression=1`;
   await expectInstantLoad(page,url);
   const cards=page.locator('[data-pro-id]');
   await expect(cards).toHaveCount(4);
   const order=await cards.evaluateAll(els=>els.map(e=>e.getAttribute('data-pro-id')));
   // 2026-12-11: on phones the «Atiende hoy / ahora» options live in the «Filtros» sheet (desktop: the filter sidebar).
   const chip=async(key:string)=>{const c=page.locator(`[data-chip="${key}"]`).filter({visible:true}).first();if(!(await c.isVisible().catch(()=>false)))await page.locator('[data-chip="filters"]').filter({visible:true}).first().click();await expect(c).toBeVisible();return c;};
   await expect(page.locator(`#pro-card-${pros[0].professionalId} [data-work-status="now"]`).filter({visible:true}).first()).toBeVisible();
   await expect(page.locator(`#pro-card-${pros[2].professionalId} [data-work-status="off"]`).filter({visible:true}).first()).toBeVisible();
   await expect(page.locator(`#pro-card-${pros[3].professionalId} [data-work-status]`)).toHaveCount(0);
   await page.screenshot({path:info.outputPath(`search-chips-${locale}.png`),fullPage:true});
   const expectedNow=order.filter(id=>id===pros[0].professionalId||id===pros[1].professionalId);
   await (await chip('works-today'));await (await chip('works-now')).click();await expect(page).toHaveURL(/atiende=ahora/);
   await expect(cards).toHaveCount(2);
   expect(await cards.evaluateAll(els=>els.map(e=>e.getAttribute('data-pro-id')))).toEqual(expectedNow);
   await expect(await chip('works-now')).toHaveAttribute('aria-pressed','true');
   await page.screenshot({path:info.outputPath(`search-now-${locale}.png`),fullPage:true});
   await (await chip('works-today')).click();await expect(page).toHaveURL(/atiende=hoy/);
   await expect(cards).toHaveCount(2);
   expect(await cards.evaluateAll(els=>els.map(e=>e.getAttribute('data-pro-id')))).toEqual(expectedNow);
   await (await chip('works-today')).click();await expect(page).not.toHaveURL(/atiende=/);
   await expect(cards).toHaveCount(4);
   // The «load more» endpoint applies the same filter.
   const more=await (await page.request.get(`/api/buscar/results?q=${encodeURIComponent(token)}&regression=1&atiende=ahora&offset=0`)).json();
   expect(more.total).toBe(2);expect(more.professionals.map((p:{professional:{id:string}})=>p.professional.id)).toEqual(expectedNow);
   expect(more.professionals[0].workStatus.state).toBe('now');
   // Too few results with hours: no chips at all (and a requested filter is ignored, never an empty list).
   await page.goto(`/${locale}/buscar?q=${encodeURIComponent(solo)}&regression=1&atiende=hoy`);
   await expect(page.locator(`#pro-card-${pros[3].professionalId}`).filter({visible:true}).first()).toBeVisible();
   await expect(page.locator('[data-chip="works-today"]')).toHaveCount(0);
  }finally{await page.goto('about:blank');for(const p of pros)await cleanupDisposableAccount(p);}
 });

 test(`booking: a Pro calendar only offers slots inside the working hours and not on days off (${locale})`,async({page,browser,baseURL},info)=>{
  test.setTimeout(150000);
  const owner=await provider('work-hours-booking','Horario Citas '+Date.now());
  try{
   await db.from('pro_memberships').insert({user_id:owner.id,status:'active'}).throwOnError();
   await db.from('pro_appointment_preferences').insert({owner_id:owner.id,enabled:true,revision:1}).throwOnError();
   await db.from('pro_workspaces').insert({user_id:owner.id,document:emptyBusiness(),revision:1}).throwOnError();
   // Days off: the next three weekdays after tomorrow, so at least one lands inside the queried months.
   const start=crNow().date;const plus=(n:number)=>new Date(Date.parse(start+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
   const isoDay=(d:string)=>{const w=new Date(d+'T12:00:00Z').getUTCDay();return w===0?7:w;};
   const closed=[2,3,4,5,6,7,8].map(plus).filter(d=>isoDay(d)<=5).slice(0,3);
   await saveHours(browser,baseURL!,owner,[1,2,3,4,5].map(weekday=>({weekday,start:'08:00',end:'17:00'})),closed);
   const months=[...new Set([start.slice(0,7),plus(9).slice(0,7)])];
   const days:{day:string;count:number;slots:{start:string}[]}[]=[];
   for(const month of months){
    const r=await page.request.get('/api/pro/appointment-requests?'+new URLSearchParams({view:'calendar',professional:owner.professionalId!,month,duration:'60'}));
    expect(r.status()).toBe(200);const body=await r.json();expect(body.enabled).toBe(true);days.push(...body.days);
   }
   expect(days.length).toBeGreaterThan(0);
   for(const d of days){
    expect(isoDay(d.day),`${d.day} is a weekday`).toBeLessThanOrEqual(5);
    expect(closed).not.toContain(d.day);
    for(const s of d.slots){const local=new Date(Date.parse(s.start)-6*3600000);const minute=local.getUTCHours()*60+local.getUTCMinutes();expect(minute).toBeGreaterThanOrEqual(8*60);expect(minute).toBeLessThanOrEqual(16*60);}
   }
   const full=days.find(d=>d.day!==start);expect(full?.count).toBe(9);
   const saturday=[1,2,3,4,5,6,7].map(plus).find(d=>isoDay(d)===6)!;
   const sat=await (await page.request.get('/api/pro/appointment-requests?'+new URLSearchParams({view:'slots',professional:owner.professionalId!,day:saturday,duration:'60'}))).json();
   expect(sat.slots).toEqual([]);
   // Public profile: the status line and the existing «Agendar» call to action from the same schedule.
   await page.goto(`/${locale}/profesionales/${await slugOf(owner.professionalId!)}`);
   await expect(page.locator('[data-profile-work-hours]').filter({visible:true}).first()).toBeVisible();
   await expect(page.locator('[data-profile-book]').filter({visible:true}).first()).toBeVisible();
   await page.screenshot({path:info.outputPath(`booking-profile-${locale}.png`),fullPage:true});
  }finally{await page.goto('about:blank');await cleanupDisposableAccount(owner);}
 });

 test(`assistant: «abogado que trabaje hoy» lists confirmed hours first, then «horario sin confirmar» (${locale})`,async({page,browser,baseURL})=>{
  test.setTimeout(150000);test.skip(lateNight(),'All-day fixtures end at 23:45 Costa Rica time.');
  const stamp=Date.now();
  const open=await provider('work-hours-ai-open','Bufete Abierto '+stamp,'legal');
  const closed=await provider('work-hours-ai-closed','Bufete Cerrado '+stamp,'legal');
  const unknown=await provider('work-hours-ai-unknown','Bufete Sin Horario '+stamp,'legal');
  try{
   await saveHours(browser,baseURL!,open,allDay());
   await saveHours(browser,baseURL!,closed,allDay(otherDays()));
   const ask=async(message:string,history:{role:'user'|'assistant';content:string}[]=[])=>{
    const r=await page.request.post('/api/ai-assistant',{headers:{origin:baseURL!,'content-type':'application/json','x-forwarded-for':`198.51.100.${(stamp%200)+(en?20:10)}`},
     data:{aiConsent:{accepted:true,version:'2026-10-19'},message,history,locale,pagePath:en?'/en':'/',platform:'native',regression:true}});
    expect(r.status()).toBe(200);return await r.json() as {answer:string;action?:string;searchHref:string|null;professionals:{id:string;hours?:string|null;hoursConfirmed?:boolean}[]};
   };
   // Without a zone the assistant asks for it first; the «hoy» of that question carries into the answer with the zone.
   const seen=(r:unknown)=>JSON.stringify(r).slice(0,1500);
   const body=await ask('Necesito un abogado que trabaje hoy en Alajuela');
   const ids=body.professionals.map(p=>p.id);
   expect(ids,seen(body)).toContain(open.professionalId);
   const first=await ask('Necesito un abogado que trabaje hoy');
   expect(first.professionals??[],seen(first)).toEqual([]);
   const followUp=await ask('Alajuela',[{role:'user',content:'Necesito un abogado que trabaje hoy'},{role:'assistant',content:first.answer}]);
   expect(followUp.professionals.map(p=>p.id),seen(followUp)).toContain(open.professionalId);
   expect(followUp.professionals.map(p=>p.id)).not.toContain(closed.professionalId);
   expect(ids).not.toContain(closed.professionalId);
   // Confirmed first, then unconfirmed, never mixed.
   const flags=body.professionals.map(p=>p.hoursConfirmed);
   expect(flags).toEqual([...flags].sort((a,b)=>Number(b)-Number(a)));
   const mine=body.professionals.find(p=>p.id===open.professionalId)!;
   expect(mine.hoursConfirmed).toBe(true);/* 2026-12-11 «Horas en formato 12 horas» */expect(mine.hours).toMatch(en?/^Available now · closes at 11:45 pm$/:/^Atiende ahora · cierra a las 11:45 pm$/);
   for(const p of body.professionals.filter(p=>!p.hoursConfirmed))expect(p.hours).toBe(en?'Hours not confirmed':'Horario sin confirmar');
   expect(body.answer).toMatch(en?/available today, with confirmed hours/:/atiende(n)? hoy con horario confirmado/);
   expect(body.searchHref).toContain('atiende=hoy');
   // «ahora» uses the «Atiende ahora» filter; a question without a time keeps the plain search (no hours labels).
   const nowBody=await ask('Abogado disponible ahora en Alajuela');
   expect(nowBody.professionals.map(p=>p.id)).not.toContain(closed.professionalId);
   expect(nowBody.searchHref).toContain('atiende=ahora');
   const plain=await ask('Necesito un abogado en Alajuela');
   expect(plain.professionals.every(p=>p.hours===undefined)).toBe(true);
  }finally{for(const p of [open,closed,unknown])await cleanupDisposableAccount(p);}
 });
}
