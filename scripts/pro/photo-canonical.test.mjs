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
const browser=load(`export {isPreparedProPhoto,fitInside} from '@/lib/pro/photo-prep';`);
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
