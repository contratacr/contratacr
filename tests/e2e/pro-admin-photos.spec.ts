import {expect,test} from 'playwright/test';
import {deflateSync} from 'node:zlib';
import {randomBytes} from 'node:crypto';
import {completeAdminMfa} from './admin-mfa-helper';
import {dirDb,label,seedPlace,uid} from './pro-dir-fixture';
import {local,origin,ownerFixture} from './pro-round2-fixture';

// Owner 2026-12-31: an administrator's photo is published at once; everybody else's waits for review, and nothing the
// account or the request says about itself changes that.
test.use({serviceWorkers:'block'});
function png(width:number,height:number){
 const crc=(b:Buffer)=>{let c=~0;for(const x of b){c^=x;for(let k=0;k<8;k++)c=(c>>>1)^(0xedb88320&-(c&1));}return ~c>>>0;};
 const chunk=(type:string,data:Buffer)=>{const body=Buffer.concat([Buffer.from(type),data]),out=Buffer.alloc(body.length+8);out.writeUInt32BE(data.length,0);body.copy(out,4);out.writeUInt32BE(crc(body),body.length+4);return out;};
 const head=Buffer.alloc(13);head.writeUInt32BE(width,0);head.writeUInt32BE(height,4);head[8]=8;head[9]=2;
 const rows=Buffer.concat(Array.from({length:height},()=>Buffer.concat([Buffer.from([0]),randomBytes(width*3)])));
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]);
}
test('photos: only a verified administrator skips the review',async({page,browser},info)=>{
 local(info.project.use.baseURL);test.skip(info.project.name!=='chromium-desktop','Server rule: once is enough.');test.setTimeout(300000);
 const db=dirDb(),slug='soda-foto-'+label();await seedPlace(db,{slug,vertical:'restaurant',name:'Soda Fotos'});
 const f=await ownerFixture(page.context(),'foto'+randomBytes(3).toString('hex'));
 const send=async(extra:Record<string,string>={})=>page.request.post(`${origin}/api/lugar/${slug}/fotos`,{headers:{Origin:origin},multipart:{uploadId:uid(),file:{name:'a.png',mimeType:'image/png',buffer:png(640,640)},...extra}});
 const stored=async(id:string)=>(await db.from('dir_place_media').select('status').eq('id',id).single()).data?.status;
 try{
  const common=await send();expect(common.status(),await common.text()).toBe(200);
  const first=(await common.json()).photo;expect(first.status).toBe('pending');expect(await stored(first.id)).toBe('pending');
  // Extra fields are refused, and what an account writes about itself counts for nothing.
  expect((await send({status:'active'})).status()).toBe(400);
  await db.auth.admin.updateUserById(f.owner.id,{user_metadata:{role:'admin'}});
  expect((await (await send()).json()).photo.status).toBe('pending');
  // The role alone, without the second step of this session, is not enough either.
  await db.from('profiles').update({role:'admin'}).eq('id',f.owner.id).throwOnError();
  const refused=await send();expect(refused.status()).toBe(403);expect((await refused.json()).code).toBe('MFA_REQUIRED');
  await page.goto(`${origin}/es/admin`);await completeAdminMfa(page,f.owner.email);
  const staff=(await (await send()).json()).photo;expect(staff.status).toBe('approved');expect(await stored(staff.id)).toBe('active');
  expect(await stored(first.id)).toBe('pending');
  // «Por revisar» is what the section opens on: two photos of somebody else, approved at once.
  const context=await browser.newContext(),other=await ownerFixture(context,'sube'+randomBytes(3).toString('hex'));
  try{
   const ids:string[]=[];
   for(let n=0;n<2;n++)ids.push((await (await context.request.post(`${origin}/api/lugar/${slug}/fotos`,{headers:{Origin:origin},multipart:{uploadId:uid(),file:{name:'b.png',mimeType:'image/png',buffer:png(640,640)}}})).json()).photo.id);
   await page.goto(`${origin}/es/admin/directorio`);
   const group=page.locator(`[data-admin-inbox-place="${slug}"]`);await expect(group).toBeVisible({timeout:60000});
   await expect(page.locator('[data-admin-inbox-tile="photos"]')).toBeVisible();
   // The photos themselves are on the screen, not only their boxes.
   await expect.poll(()=>group.locator('img').evaluateAll(all=>all.length>0&&all.every(i=>{const x=i as HTMLImageElement;x.loading='eager';return x.complete&&x.naturalWidth>0;})),{timeout:60000}).toBe(true);
   await page.setViewportSize({width:390,height:844});await group.scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath('negocios-telefono.png')});
   await page.setViewportSize({width:1366,height:900});await page.screenshot({path:info.outputPath('negocios-pc.png')});
   // The administrator's own earlier uploads are refused by the database: take them out of this business first.
   await db.from('dir_place_media').update({status:'removed'}).eq('uploader_id',f.owner.id).eq('status','pending').throwOnError();
   await page.reload();await group.locator('[data-admin-approve-all]').click();
   await expect(group).toHaveCount(0,{timeout:60000});
   for(const id of ids)expect(await stored(id)).toBe('active');
  }finally{await other.cleanup();await context.close();}
 }finally{await f.cleanup();}
});
