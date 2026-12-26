import {test,expect,type BrowserContext} from 'playwright/test';
import {createServerClient} from '@supabase/ssr';
import {createDisposableAccount,cleanupDisposableAccount} from './disposable-account';
import {stabilizeLocalProRuntime} from './pro-local-stable-runtime';
import {regressionAdminClient} from './seed';
import {emptyBusiness} from '../../src/lib/pro/business';
import {expectNoHorizontalOverflow,onAppPageError,esperarElegido} from './helpers';

// 2026-12-12 (owner decision, final): the Pro «quote with link» editor is retired — /api/pro/quote-create, its atomic
// direct/project write journal (ccr:pro:direct-quote-write, «Comprobar guardado» replays, the «Cliente guardado» select)
// and the /api/quotes editor driven from Pro. This spec covered only that editor's lost-acknowledgement recovery, so those
// assertions were deleted, not faked. Recovery of the current Pro quote (private estimate) writes is covered by
// pro-private-estimates-journey.spec.ts. «Preparar cotización» on a marketplace project (/proyectos/<id>) keeps its own
// coverage in pro-project-journey.spec.ts.
// What remains here: the old direct entry (Pro space tab=quotes&nueva=1&cliente=…) opens «Nueva cotización privada» for the
// same customer, saving creates one private estimate, and nothing reaches the retired writers.
const labels={
 es:{dialog:'Nueva cotización privada',customer:'Cliente',title:'Servicio o título',description:'Descripción',price:'Precio unitario',save:'Guardar borrador'},
 en:{dialog:'New private quote',customer:'Customer',title:'Service or title',description:'Description',price:'Unit price',save:'Save draft'},
};

for(const language of ['es','en'] as const)test(`Direct Pro quote entry opens the private estimate editor for the same customer [${language}]`,async({page,baseURL},info)=>{
 // WebKit dev HMR full reloads interrupted goto in the 11-nov run (category C).
 await stabilizeLocalProRuntime(page.context(),baseURL!);
 test.setTimeout(180000);expect(baseURL).toMatch(/^http:\/\/(?:127\.0\.0\.1|localhost):3185\/?$/);expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
 const owner=await createDisposableAccount({prefix:'atomic-quote-owner'}),db=regressionAdminClient(),text=labels[language],prefix=language==='en'?'/en':'/es';
 const linkedContact='private-direct-customer',retired:string[]=[],runtimeErrors:string[]=[];let bodyError:unknown;
 async function login(context:BrowserContext){const client=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>context.addCookies(cookies.map(cookie=>({name:cookie.name,value:cookie.value,url:baseURL!,sameSite:'Lax' as const})))}});expect((await client.auth.signInWithPassword({email:owner.email,password:owner.password})).error).toBeNull();}
 try{
  const auth=await db.auth.admin.getUserById(owner.id);expect((await db.auth.admin.updateUserById(owner.id,{user_metadata:{...auth.data.user!.user_metadata,role:'professional',is_provider:true}})).error).toBeNull();await db.from('profiles').update({role:'professional',is_provider:true}).eq('id',owner.id).throwOnError();await db.from('pro_memberships').insert({user_id:owner.id,status:'active'}).throwOnError();
  const professional=(await db.from('professionals').insert({profile_id:owner.id,category_id:'redes_internet',business_name:'Atomic quote fixture',slug:'atomic-quote-'+owner.id,whatsapp:'',provincia_id:'al',canton_id:'al-al',verification_status:'pending',is_banned:false}).select('id').single().throwOnError()).data!;
  const workspaceDocument=emptyBusiness();workspaceDocument.clients=[{id:linkedContact,name:'Private contact '+language,email:'',phone:'',notes:'Keep private contact notes',archived:false}];await db.from('pro_workspaces').insert({user_id:owner.id,document:workspaceDocument,revision:1}).throwOnError();
  await db.from('notification_once_receipts').insert({user_id:owner.id,type:'resena_google',status:'historical_unknown',sent_at:null}).throwOnError();
  await login(page.context());onAppPageError(page,message=>runtimeErrors.push(message));
  page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()==='POST'&&['/api/pro/quote-create','/api/quotes','/api/pro/quote-link'].includes(path))retired.push(path);});

  await page.goto(prefix+'/dashboard/pro?'+new URLSearchParams({tab:'quotes',nueva:'1',cliente:linkedContact}));
  await expect.poll(()=>new URL(page.url()).searchParams.get('nuevaEstimacion'),{timeout:90000}).toMatch(/^[0-9a-f-]{36}$/);
  const estimateId=new URL(page.url()).searchParams.get('nuevaEstimacion')!;expect(new URL(page.url()).searchParams.get('nueva')).toBeNull();expect(new URL(page.url()).searchParams.get('cotizacionCliente')).toBe(linkedContact);
  const dialog=page.getByRole('dialog',{name:text.dialog}),editor=page.locator('[data-private-estimate-editor]'),form=editor.locator('[data-private-estimate-form]');
  await expect(dialog).toBeVisible({timeout:90000});await esperarElegido(form.getByRole('combobox',{name:text.customer,exact:true}),linkedContact,{timeout:60000});
  await form.getByLabel(text.title,{exact:true}).fill('Private direct quote '+language);
  const line=form.locator('[data-private-estimate-line]').first();await line.getByLabel(text.description,{exact:true}).fill('Private direct item '+language);await line.getByLabel(text.price,{exact:true}).fill('1234');
  await expectNoHorizontalOverflow(page);
  await page.locator('[data-private-estimate-actions]').getByRole('button',{name:text.save,exact:true}).click();
  await expect(editor).toHaveCount(0,{timeout:60000});
  await expect(page.locator(`[data-sales-estimate="private_estimate:${estimateId}"]`)).toContainText('Private direct quote '+language,{timeout:60000});
  const stored=(await db.from('pro_private_estimates').select('client_id,title').eq('owner_id',owner.id).throwOnError()).data!;
  expect(stored).toEqual([{client_id:linkedContact,title:'Private direct quote '+language}]);
  expect((await db.from('quotes').select('id').eq('professional_id',professional.id).throwOnError()).data).toEqual([]);
  expect((await db.from('pro_direct_project_quote_actions').select('action_id').eq('actor_id',owner.id).throwOnError()).data).toEqual([]);
  expect(retired).toEqual([]);
  await page.screenshot({path:info.outputPath('direct-private-quote-'+language+'.png'),fullPage:true});expect(runtimeErrors).toEqual([]);
 }catch(error){bodyError=error;await page.screenshot({path:info.outputPath('failure-before-cleanup.png'),fullPage:true}).catch(()=>{});throw error;}finally{
  await page.goto('about:blank').catch(()=>{});try{await cleanupDisposableAccount(owner);}catch(error){throw new AggregateError(bodyError?[bodyError,error]:[error],'Direct quote fixture cleanup failed',{cause:bodyError});}
 }
});
