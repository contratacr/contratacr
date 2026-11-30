// Run: node --test scripts/pro/photo-canonical.test.mjs
// Pro photos without native modules in the Worker (2026-11-30): src/lib/pro/photo-canonical.ts (server) and the pure
// checks of src/lib/pro/photo-prep.ts (browser). sharp is only used here to build fixtures and for the Node branch.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';

const ROOT=fileURLToPath(new URL('../../',import.meta.url));
const require=createRequire(import.meta.url);
function load(source){
 const {buildSync}=require('esbuild');
 const out=buildSync({stdin:{contents:source,resolveDir:ROOT,loader:'ts'},bundle:true,write:false,platform:'node',format:'cjs',external:['sharp'],
  tsconfig:`${ROOT}tsconfig.json`,logLevel:'silent'});
 const mod={exports:{}};new Function('module','exports','require',out.outputFiles[0].text)(mod,mod.exports,require);return mod.exports;
}
const server=load(`export * from '@/lib/pro/photo-canonical';`);
const browser=load(`export {isPreparedProPhoto,fitInside} from '@/lib/pro/photo-prep';export {needsPhotoAgain,base64Bytes} from '@/lib/pro/photo-check';export {emptyDelivery} from '@/lib/pro/work-delivery';export {createDeliveryPhotoWrite,continueDeliveryPhotoWrite} from '@/lib/pro/delivery-photo-recovery';`);
const GPS={IFD0:{Artist:'PRIVATE_TEST_EXIF'},IFD3:{GPSLatitudeRef:'N',GPSLatitude:'9/1 56/1 1234/100',GPSLongitudeRef:'W',GPSLongitude:'84/1 5/1 678/100'}};
const img=(w,h)=>sharp({create:{width:w,height:h,channels:3,background:'#468'}});
const has=(b,s)=>Buffer.from(b).includes(Buffer.from(s,'latin1'));
function asWorker(run){
 const before=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'navigator',{value:{userAgent:'Cloudflare-Workers'},configurable:true});
 return Promise.resolve().then(run).finally(()=>{if(before)Object.defineProperty(globalThis,'navigator',before);else delete globalThis.navigator;});
}

test('Worker: a prepared JPEG (fits 1600 px, no metadata) is stored byte for byte', async()=>{
 const jpeg=await img(1600,900).jpeg({quality:80}).toBuffer();
 assert.equal(server.canonicalPhotoProblem(jpeg),null);
 assert.equal(browser.isPreparedProPhoto(jpeg),true);
 await asWorker(async()=>{assert.ok(server.inWorkerRuntime());const out=await server.proPhotoBytes(jpeg);assert.deepEqual(Buffer.from(out),jpeg);});
});

test('Worker: EXIF/GPS, unprepared formats, oversize, HEIC and junk are refused with their reason', async()=>{
 const cases=[
  ['metadata',await img(64,64).jpeg().withExif(GPS).toBuffer()],
  ['prepare',await img(64,64).png().toBuffer()],
  ['prepare',await img(64,64).webp().toBuffer()],
  ['prepare',await img(2000,1000).jpeg().toBuffer()],
  ['heic',Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypheic'),Buffer.alloc(32)])],
  ['type',Buffer.from('not an image at all')],
  ['prepare',Buffer.concat([await img(64,64).jpeg().toBuffer(),Buffer.from('TRAILING_DATA')])],
 ];
 await asWorker(async()=>{for(const [reason,bytes] of cases){
  await assert.rejects(server.proPhotoBytes(bytes),e=>e instanceof server.ProDocRejected&&e.reason===reason,reason);
  assert.ok(server.proDocRejectedMessage(new server.ProDocRejected(reason)).length>10);
 }});
 const small=await img(64,64).jpeg().toBuffer();
 await asWorker(async()=>{await assert.rejects(server.proPhotoBytes(small,{maxBytes:small.length-1}),e=>e.reason==='size');});
 assert.match(server.proPhotoRefusal(new server.ProDocRejected('metadata')),/ubicación/);
 assert.equal(server.proPhotoRefusal(new server.ProDocRejected('size')),null);
 assert.equal(browser.isPreparedProPhoto(cases[0][1]),false);
});

test('Node: sharp re-encodes as before (orientation, 1600 px, EXIF/GPS removed)', async()=>{
 assert.equal(server.inWorkerRuntime(),false);
 const raw=await img(3200,1600).jpeg().withExif(GPS).toBuffer();
 const out=await server.proPhotoBytes(raw);
 assert.equal(has(out,'PRIVATE_TEST_EXIF'),false);
 assert.deepEqual(server.photoSize(out),{width:1600,height:800});
 assert.equal(server.canonicalPhotoProblem(out),null);
});

test('fitInside matches sharp fit:inside without enlargement', ()=>{
 assert.deepEqual(browser.fitInside(4032,3024),{width:1600,height:1200});
 assert.deepEqual(browser.fitInside(800,600),{width:800,height:600});
 assert.deepEqual(browser.fitInside(1000,5000),{width:320,height:1600});
});

test('A photo an older page left pending must be chosen again; documents and prepared photos need not', async()=>{
 assert.equal(browser.needsPhotoAgain(await img(64,64).png().toBuffer()),true);
 assert.equal(browser.needsPhotoAgain(await img(64,64).jpeg().withExif(GPS).toBuffer()),true);
 assert.equal(browser.needsPhotoAgain(await img(64,64).jpeg().toBuffer()),false);
 assert.equal(browser.needsPhotoAgain(Buffer.from('%PDF-1.4\n%%EOF')),false);
 assert.deepEqual(Buffer.from(browser.base64Bytes(Buffer.from([1,2,255]).toString('base64'))),Buffer.from([1,2,255]));
});

test('Delivery retry refused with 400: an old unprepared photo is released only when the server never saved it', async()=>{
 const scope={accountId:'11111111-1111-4111-8111-111111111111',workId:'w1'},actionId='22222222-2222-4222-8222-222222222222';
 const run=async(bytes,type,get)=>{
  const raw=new Uint8Array(bytes).buffer,attempt={...await browser.createDeliveryPhotoWrite(scope,{name:'foto',type,bytes:raw},actionId),phase:'uncertain'};let removed=0;
  const store={read:async()=>null,advance:async()=>{},remove:async()=>{removed++;}};
  const request=async(url,init)=>init?.method==='POST'?new Response('{}',{status:400}):get();
  try{const r=await browser.continueDeliveryPhotoWrite({store,attempt,request,currentAccount:()=>scope.accountId,currentWork:()=>scope.workId,onCheckpoint:()=>{}});return [r.status,r.code,removed];}catch(e){return [e.kind,undefined,removed];}
 };
 const png=await img(16,16).png().toBuffer(),clean=await img(16,16).jpeg().toBuffer();
 assert.deepEqual(await run(png,'image/png',()=>new Response('x',{status:503})),['uncertain',undefined,0],'unknown state keeps the attempt');
 const view=photos=>()=>Response.json({side:'provider',workId:'w1',canPublish:false,revision:0,draft:browser.emptyDelivery(),internalNote:'',photos,versions:[],nextCursor:null});
 assert.deepEqual(await run(png,'image/png',view([])),['rejected',400,1],'never saved: released');
 assert.deepEqual(await run(png,'image/png',view([{id:actionId,name:'foto',ready:true}])),['uncertain',undefined,0],'already saved: kept');
 assert.deepEqual(await run(clean,'image/jpeg',()=>new Response('x',{status:503})),['uncertain',undefined,0],'a prepared photo keeps its old behaviour');
});
