import {test,expect} from 'playwright/test';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {emptyBusiness} from '../../src/lib/pro/business';
import {expectNoHorizontalOverflow,gotoOK} from './helpers';
for(const locale of ['es','en'])test(`Search availability keeps the historical compact three-day preview (${locale})`,async({page},info)=>{
 test.setTimeout(120000);expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
 const owner=await createDisposableAccount({prefix:'compact-calendar',professional:true,publicDiscoverable:true}),db=regressionAdminClient(),en=locale==='en',name='AgendaCompacta'+Date.now();
 try{
 await db.from('professionals').update({business_name:name,oculto_del_buscador:false}).eq('id',owner.professionalId!).throwOnError();await db.from('pro_memberships').insert({user_id:owner.id,status:'active'}).throwOnError();await db.from('pro_appointment_preferences').insert({owner_id:owner.id,enabled:true,revision:1}).throwOnError();
 const document=emptyBusiness(),days=Array.from({length:4},(_,i)=>new Date(Date.now()+(i+1)*86400000).toISOString().slice(0,10));document.availability=days.map(day=>({start:day+'T08:00:00-06:00',end:day+'T17:00:00-06:00'}));await db.from('pro_workspaces').insert({user_id:owner.id,document,revision:1}).throwOnError();expect((await db.rpc('pro_appointment_schedule_record',{p_actor:owner.id,p_input:{revision:0,actionId:crypto.randomUUID(),durationMinutes:60,weekly:[],closedDates:[]}})).error).toBeNull();
 const before=(await db.from('pro_availability').select('*').eq('user_id',owner.id).order('start').throwOnError()).data;
 const api=await page.request.get('/api/pro/appointment-requests?'+new URLSearchParams({view:'calendar',professional:owner.professionalId!,month:days[0].slice(0,7),duration:'60'}));expect(api.status()).toBe(200);const calendar=await api.json();expect(calendar.days[0]).toMatchObject({day:days[0],count:9});expect(calendar.days[0].slots).toHaveLength(3);
 await gotoOK(page,`/${locale}/buscar?q=${name}`);
 // Below the fold (the mobile results sheet sits under the map) the hours load only once the card scrolls into view, like a real visitor.
 await page.locator('article',{hasText:name}).first().scrollIntoViewIfNeeded();const preview=page.locator('[data-availability-preview]');await expect(preview).toBeVisible();await expect(preview.locator('[data-preview-day]')).toHaveCount(3);await expect(preview.locator('[data-preview-slot]')).toHaveCount(9);await expect(preview.locator('[data-preview-more]')).toHaveText(['+6','+6','+6']);await expect(preview.locator('[data-preview-day]').first().locator('[data-preview-slot]')).toHaveText(['08:00','09:00','10:00']);expect((await preview.locator('[data-preview-slot]').first().boundingBox())!.height).toBeLessThan(28);await expectNoHorizontalOverflow(page);await page.screenshot({path:info.outputPath('compact-search-'+locale+'.png'),fullPage:true});
 await preview.getByRole('button',{name:en?'Next days':'Días siguientes',exact:true}).click();await expect(preview.locator('[data-preview-day]')).toHaveCount(1);await preview.getByRole('button',{name:en?'Previous days':'Días anteriores',exact:true}).click();await expect(preview.locator('[data-preview-day]')).toHaveCount(3);
 await preview.locator('[data-preview-more]').first().click();const dialog=page.getByRole('dialog');await expect(dialog.getByRole('button',{name:days[0],exact:true})).toHaveAttribute('aria-pressed','true');await dialog.getByRole('button',{name:en?'Close':'Cerrar',exact:true}).click();await preview.locator('[data-preview-slot]').first().click();await expect(dialog.getByRole('button',{name:en?'Back to time selection':'Volver al horario',exact:true})).toBeVisible();await expect(dialog).toContainText(/8:00/);
 expect((await db.from('pro_availability').select('*').eq('user_id',owner.id).order('start').throwOnError()).data).toEqual(before);expect((await db.from('pro_appointment_requests').select('id').eq('owner_id',owner.id).throwOnError()).data).toEqual([]);expect((await db.from('notifications').select('id').eq('user_id',owner.id).throwOnError()).data).toEqual([]);
 }finally{await page.goto('about:blank');await cleanupDisposableAccount(owner);}
});

// Month end and year end (2026-11-30): a day of the next month opened the dialog on the current month, where it does not
// exist. The browser clock is fixed and the availability API answers for that date, so this never depends on today.
// The last case is 1 January in UTC and still 31 December in Costa Rica.
for(const locale of ['es','en'])for(const [label,now,next,withToday] of [['month end','2026-11-30T15:00:00Z','2026-12',false],['month end with hours left today','2026-11-30T15:00:00Z','2026-12',true],['year end','2026-12-31T15:00:00Z','2027-01',false],['year end, already January in UTC','2027-01-01T03:00:00Z','2027-01',false]] as const)test(`Search availability opens next month's days: ${label} (${locale})`,async({page},info)=>{
 test.setTimeout(120000);expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
 const owner=await createDisposableAccount({prefix:'month-end',professional:true,publicDiscoverable:true}),db=regressionAdminClient(),en=locale==='en',name='FinDeMes'+Date.now();
 const today=new Date(Date.parse(now)-6*3600000).toISOString().slice(0,10),current=today.slice(0,7);
 const slots=(day:string)=>Array.from({length:3},(_,i)=>({start:`${day}T${String(15+i).padStart(2,'0')}:00:00-06:00`,end:`${day}T${16+i}:00:00-06:00`}));
 const months:Record<string,string[]>={[current]:withToday?[today]:[],[next]:['01','02','03','04'].map(d=>`${next}-${d}`)};
 try{
  await db.from('professionals').update({business_name:name,oculto_del_buscador:false}).eq('id',owner.professionalId!).throwOnError();
  await page.route(url=>url.pathname==='/api/pro/appointment-requests',async route=>{
   const q=new URL(route.request().url()).searchParams;expect(route.request().method()).toBe('GET');expect(q.get('professional')).toBe(owner.professionalId);
   if(q.get('view')==='calendar')return route.fulfill({json:{enabled:true,durationMinutes:60,directBooking:true,days:(months[q.get('month')!]??[]).map(day=>({day,count:9,slots:slots(day)}))}});
   const day=q.get('day')!;return route.fulfill({json:{enabled:true,durationMinutes:60,directBooking:true,truncated:false,slots:(months[day.slice(0,7)]??[]).includes(day)?slots(day):[]}});
  });
  await page.clock.setFixedTime(new Date(now));
  // The suite's stored cookie choice is stamped with the real time; before it (a fixed past date) it reads as "unknown" and
  // the cookie notice opens over the card on phones. The same refusal, stamped at the fixed time, as a returning visitor.
  await page.addInitScript(at=>{for(const purpose of ['analytics','advertising'])localStorage.setItem(`contratacr:consent:${purpose}:v1`,JSON.stringify({version:'2026-10-29',choice:'declined',at}));},new Date(now).toISOString());
  await gotoOK(page,`/${locale}/buscar?q=${name}`);
  const card=page.locator('article',{hasText:name}).first();await card.scrollIntoViewIfNeeded();
  const preview=card.locator('[data-availability-preview]'),dialog=page.getByRole('dialog'),day=(d:string)=>dialog.getByRole('button',{name:d,exact:true}),close=()=>dialog.getByRole('button',{name:en?'Close':'Cerrar',exact:true}).click();
  const all=[...months[current],...months[next]],firstNext=all.indexOf(`${next}-01`);
  await expect(page.locator('[data-cookie-banner]')).toHaveCount(0);
  await expect(preview.locator('[data-preview-day]')).toHaveCount(3);
  // "+N" of the 2nd of next month: that day, not the first one of the month, with its own times.
  await preview.locator('[data-preview-more]').nth(firstNext+1).click();
  await expect(day(`${next}-02`)).toHaveAttribute('aria-pressed','true');await expect(day(`${next}-01`)).toHaveAttribute('aria-pressed','false');
  await expect(dialog.locator('button[aria-pressed]').filter({hasText:/:00/})).toHaveCount(3);
  await page.screenshot({path:info.outputPath('month-end-'+locale+'.png')});
  // The preview behind the dialog keeps the same days; closing and opening again works the same way.
  await close();await expect(dialog).toBeHidden();await expect(preview.locator('[data-preview-day]')).toHaveCount(3);
  await preview.locator('[data-preview-more]').nth(firstNext).click();await expect(day(`${next}-01`)).toHaveAttribute('aria-pressed','true');await close();await expect(dialog).toBeHidden();
  // The button without a day opens on the first available one, even when the current month has none left.
  await card.getByRole('button',{name:en?'View availability':'Ver disponibilidad',exact:true}).click();await expect(day(all[0])).toHaveAttribute('aria-pressed','true');await close();await expect(dialog).toBeHidden();
  // A time of next month: details first, and going back shows its month with the day and the time still chosen.
  await preview.locator('[data-preview-day]').nth(firstNext).locator('[data-preview-slot]').first().click();
  await dialog.getByRole('button',{name:en?'Back to time selection':'Volver al horario',exact:true}).click();
  await expect(day(`${next}-01`)).toHaveAttribute('aria-pressed','true');
  await expect(dialog.locator('button[aria-pressed="true"]').filter({hasText:/3:00/})).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
 }finally{await page.goto('about:blank');await cleanupDisposableAccount(owner);}
});
