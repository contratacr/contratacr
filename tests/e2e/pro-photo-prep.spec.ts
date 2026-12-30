import {test,expect,type BrowserContext} from 'playwright/test';
import {randomBytes} from 'node:crypto';
import {createServerClient} from '@supabase/ssr';
import sharp from 'sharp';
import {scanMetadata} from '../../src/lib/directory/photo-pipeline';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';
import {emptyBusiness} from '../../src/lib/pro/business';
import {crTodayISO} from '../../src/lib/time-cr';
import {gotoOK} from './helpers';
import type {WorkFilesPage} from '../../src/lib/pro/work-files';

// Pro photos prepared in the browser (2026-11-30, src/lib/pro/photo-prep.ts; docs/security-review.md "Pro photos in
// the Worker"). The Worker has no image library, so the browser must send a clean JPEG: EXIF orientation applied,
// fitted inside 1600 px, no EXIF/GPS. This spec reads the request body itself (what reaches the server), then the
// stored file. A HEIC the browser cannot decode shows the "usted" message and sends nothing. The same tests run on WebKit
// (Safari engine) in the webkit-mobile project: dispatch Pro Local with webkit=true. Delivery photos are reduced to the
// 2 MiB the server stores.
// WebKit sends page requests through the app's service worker, where page.route() cannot see them: block it here
// so the specs read the exact request body the browser sends.
test.use({serviceWorkers:'block'});
const origin=process.env.PRO_LOCAL_ORIGIN??'http://127.0.0.1:3185',api='/api/pro/work-files',bucket='pro-work-files';
const GPS={IFD0:{Artist:'PRIVATE_PHOTO_PREP_EXIF',ImageDescription:'LOCAL ONLY'},IFD3:{GPSLatitudeRef:'N',GPSLatitude:'9/1 56/1 1234/100',GPSLongitudeRef:'W',GPSLongitude:'84/1 5/1 678/100'}};
const has=(bytes:Uint8Array,text:string)=>Buffer.from(bytes).includes(Buffer.from(text,'latin1'));
function local(baseURL:string|undefined){expect(baseURL).toBe(origin);expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');}
async function login(context:BrowserContext,actor:DisposableAccount){const auth=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{cookies:{getAll:()=>[],setAll:async cookies=>context.addCookies(cookies.map(cookie=>({name:cookie.name,value:cookie.value,url:origin,sameSite:'Lax' as const})))}});const result=await auth.auth.signInWithPassword({email:actor.email,password:actor.password});expect(result.error).toBeNull();}
async function fixture(context:BrowserContext){
 const owner=await createDisposableAccount({prefix:'photo-prep-owner'}),db=regressionAdminClient();
 try{
  const account=await db.auth.admin.getUserById(owner.id);expect((await db.auth.admin.updateUserById(owner.id,{user_metadata:{...account.data.user!.user_metadata,is_provider:true,role:'professional'}})).error).toBeNull();
  await db.from('profiles').update({is_provider:true,role:'professional'}).eq('id',owner.id).throwOnError();await db.from('pro_memberships').insert({user_id:owner.id,status:'active'}).throwOnError();
  // Same Pro owner shape as pro-work-files.spec.ts: the job file and delivery writers require a professional profile.
  await db.from('professionals').insert({profile_id:owner.id,category_id:'desarrollo_web',business_name:'Fotos locales',slug:'photo-prep-'+owner.id,whatsapp:'',provincia_id:'al',canton_id:'al-at',verification_status:'pending',is_banned:false,is_available:true}).throwOnError();
  const workId=crypto.randomUUID(),day=crTodayISO(),document=emptyBusiness();
  document.clients=[{id:'photo-prep-client',name:'Cliente local de fotos',email:'',phone:'',notes:'',archived:false}];
  document.work=[{id:workId,clientId:'photo-prep-client',client:'Cliente local de fotos',service:'Remodelación local de baño',stage:'scheduled',start:day+'T09:00:00-06:00',end:day+'T10:00:00-06:00',cancelled:false}];
  await db.from('pro_workspaces').insert({user_id:owner.id,document,revision:1}).throwOnError();await login(context,owner);
  for(const endpoint of ['/api/auth/session-mfa','/api/auth/registration-state','/api/pro/access'])expect((await context.request.get(origin+endpoint,{timeout:45000})).status()).toBe(200);
  expect((await context.request.get(origin+'/api/pro/client-operations?'+new URLSearchParams({workId,clientId:'photo-prep-client'}),{timeout:45000})).status()).toBe(200);
  return {owner,db,workId};
 }catch(error){await cleanupDisposableAccount(owner);throw error;}
}
async function cleanup(f:Awaited<ReturnType<typeof fixture>>){
 try{const paths=(await f.db.from('pro_work_files').select('object_path').eq('owner_id',f.owner.id).throwOnError()).data!.map(row=>row.object_path as string);
  for(const path of paths)expect(path.startsWith(f.owner.id+'/')).toBe(true);if(paths.length)expect((await f.db.storage.from(bucket).remove(paths)).error).toBeNull();}
 finally{await cleanupDisposableAccount(f.owner);}
}

for(const language of ['es','en'] as const)test(`Pro photo is prepared in the browser: orientation applied, 1600 px, EXIF/GPS removed before upload [${language}]`,async({page,baseURL})=>{
 test.setTimeout(240000);local(baseURL);const en=language==='en',f=await fixture(page.context());
 try{
  // 2400×1200 stored sideways with EXIF orientation 6 (rotate 90°): shown as 1200×2400, so the prepared photo is 800×1600.
  // Left half red, right half blue: after the 90° clockwise turn red is on top (orientation applied in the right direction).
  const source=await sharp({create:{width:2400,height:1200,channels:3,background:'#0000ff'}}).composite([{input:{create:{width:1200,height:1200,channels:3,background:'#ff0000'}},left:0,top:0}]).jpeg({quality:90}).withExif(GPS).withMetadata({orientation:6}).toBuffer();
  expect(has(source,'PRIVATE_PHOTO_PREP_EXIF')).toBe(true);expect((await sharp(source).metadata()).orientation).toBe(6);expect(scanMetadata(source)).toContain('gps');
  const uploads:Record<string,unknown>[]=[];
  await page.route('**/api/pro/work-files**',async route=>{const req=route.request();if(req.method()==='POST'){const input=req.postDataJSON();if(input.action==='upload')uploads.push(input);}return route.continue();});
  await gotoOK(page,`/${language}/dashboard/pro?tab=pro_agenda&cita=${f.workId}&vistaTrabajo=updates`);
  const files=page.locator('[data-work-files]'),form=files.locator('[data-work-file-form]');await expect(files).toBeVisible({timeout:45000});
  // HEIC that Chromium cannot decode: clear message, nothing sent.
  await files.getByRole('button',{name:en?'Attach file':'Adjuntar archivo',exact:true}).click();
  const heic=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypheic'),Buffer.from([0,0,0,0]),Buffer.from('mif1heic'),Buffer.alloc(64)]);
  await form.getByLabel(en?'File':'Archivo',{exact:true}).setInputFiles({name:'IMG_0001.HEIC',mimeType:'image/heic',buffer:heic});
  await expect(files).toContainText(en?'This browser cannot convert HEIC photos.':'Este navegador no puede convertir fotos HEIC.');expect(uploads).toEqual([]);
  // Phone photo with GPS and orientation.
  await form.getByLabel(en?'File':'Archivo',{exact:true}).setInputFiles({name:'obra-baño.jpg',mimeType:'image/jpeg',buffer:source});
  await expect(form).toContainText('obra-baño.jpg');
  await form.getByRole('button',{name:en?'Save file':'Guardar archivo',exact:true}).click();
  await expect.poll(()=>uploads.length,{timeout:45000}).toBe(1);
  const sent=Buffer.from(String(uploads[0].data),'base64'),sentMeta=await sharp(sent).metadata();
  expect(sentMeta.format).toBe('jpeg');expect([sentMeta.width,sentMeta.height]).toEqual([800,1600]);
  expect(sentMeta.exif).toBeUndefined();expect(sentMeta.orientation).toBeUndefined();
  expect(scanMetadata(sent)).toEqual([]);for(const marker of ['PRIVATE_PHOTO_PREP_EXIF','Exif\0'])expect(has(sent,marker)).toBe(false);
  const pixel=async(top:number)=>[...await sharp(sent).extract({left:400,top,width:1,height:1}).raw().toBuffer()];
  const [tr,,tb]=await pixel(100),[br,,bb]=await pixel(1500);expect(tr).toBeGreaterThan(200);expect(tb).toBeLessThan(60);expect(br).toBeLessThan(60);expect(bb).toBeGreaterThan(200);
  await expect(form).toHaveCount(0,{timeout:45000});
  const read=await page.request.get(api+'?'+new URLSearchParams({workId:f.workId}),{headers:{'X-Pro-Expected-Actor':f.owner.id}});expect(read.status()).toBe(200);
  const items=(await read.json() as WorkFilesPage).items;expect(items).toHaveLength(1);expect(items[0]).toMatchObject({name:'obra-baño.jpg',mimeType:'image/jpeg',ready:true});
  const stored=await page.request.get(api+'?'+new URLSearchParams({fileId:items[0].id}),{headers:{'X-Pro-Expected-Actor':f.owner.id}});expect(stored.status()).toBe(200);
  const bytes=await stored.body(),meta=await sharp(bytes).metadata();
  expect(meta.format).toBe('jpeg');expect([meta.width,meta.height]).toEqual([800,1600]);expect(meta.exif).toBeUndefined();expect(has(bytes,'PRIVATE_PHOTO_PREP_EXIF')).toBe(false);
 }finally{await cleanup(f);}
});

for(const language of ['es','en'] as const)test(`Delivery photo over the stored cap is reduced before upload [${language}]`,async({page,baseURL})=>{
 test.setTimeout(240000);local(baseURL);const en=language==='en',f=await fixture(page.context()),cap=2*1024*1024;
 try{
  // Clean 1600 px JPEG of noise, over 2 MiB: nothing to strip or resize, only its weight is the problem.
  const noise=await sharp(randomBytes(1600*1600*3),{raw:{width:1600,height:1600,channels:3}}).jpeg({quality:95}).toBuffer();expect(noise.length).toBeGreaterThan(cap);
  const sent:Buffer[]=[];await page.route('**/api/pro/work-delivery**',async route=>{const req=route.request();if(req.method()==='POST'){const input=req.postDataJSON();if(input.action==='photo')sent.push(Buffer.from(String(input.data),'base64'));}return route.continue();});
  await gotoOK(page,`/${language}/dashboard/pro?tab=pro_agenda&cita=${f.workId}&vistaTrabajo=delivery`);const report=page.locator('[data-work-delivery]');
  await report.getByRole('button',{name:en?'Create report':'Crear constancia',exact:true}).click({timeout:45000});
  await report.getByLabel(en?'Upload private photo':'Subir foto privada',{exact:true}).setInputFiles({name:'acabado.jpg',mimeType:'image/jpeg',buffer:noise});
  await expect.poll(()=>sent.length,{timeout:60000}).toBe(1);expect(sent[0].length).toBeLessThanOrEqual(cap);expect((await sharp(sent[0]).metadata()).format).toBe('jpeg');expect(scanMetadata(sent[0])).toEqual([]);
  await expect(report).toContainText(en?'Private photo saved.':'Foto privada guardada.',{timeout:45000});
  const rows=(await f.db.from('pro_work_delivery_photos').select('object_path,size_bytes,ready').eq('owner_id',f.owner.id).throwOnError()).data!;expect(rows).toHaveLength(1);expect(rows[0].ready).toBe(true);expect(rows[0].size_bytes).toBeLessThanOrEqual(cap);
  expect((await f.db.storage.from('pro-work-delivery').remove(rows.map(row=>row.object_path as string))).error).toBeNull();
 }finally{await cleanup(f);}
});
