// node --test scripts/directory/photo-screen.test.mjs — a collected photo is loaded only if the local screener accepted that exact file.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {makeScreen,loadScreen,screenPlan,screenError,sha256,acceptedFiles} from './photo-screen.mjs';
import {encodeImages} from './import-collected.mjs';
import {fingerprint,pickNext} from './load-prod-daily.mjs';
import {decide,contextOf} from './photo-screen/rules.mjs';

const R='/x/collector',A='a'.repeat(64),B='b'.repeat(64),C='c'.repeat(64),f=n=>`img/soda-x/0${n}-google-photo.jpg`;
const screen=makeScreen({files:{['collector/'+f(1)]:A,['collector/'+f(2)]:B,['collector/'+f(3)]:C,'collector/img/soda-x/09-web-logo.png':A}},
 {files:{['collector/'+f(3)]:{sha:C,reason:'posible-menor'},['collector/'+f(4)]:{sha:null,reason:'documento'}},sha:{[B]:'manual'}});

test('only an accepted file passes: rejected, rejected by content and unscreened do not',()=>{
 assert.equal(screen.accepted(R,f(1)),A);
 assert.equal(screen.accepted(R,f(2)),null,'same content as a rejected picture');
 assert.equal(screen.accepted(R,f(3)),null,'the permanent reject wins');
 assert.equal(screen.accepted(R,f(5)),null,'never screened');
 assert.equal(screen.accepted('/x/collector-web',f(1)),null,'same path in the other collector is another file');
 assert.equal(screen.accepted(R,'constructor'),null);
 const plan={images:[1,2,3,4,5].map(n=>({kind:'photo',file:f(n)})).concat({kind:'logo',file:'img/soda-x/09-web-logo.png'},{kind:'logo',file:'img/soda-x/08-web-logo.png'})};
 const out=screenPlan(plan,R,screen);
 assert.deepEqual(plan.images.map(i=>[i.kind,i.file]),[['photo',f(1)],['logo','img/soda-x/09-web-logo.png']]);
 assert.deepEqual(out,{'sin-revisar':3,'posible-menor':1,documento:1});
});

test('the bytes are checked again before encoding; an image that skipped the gate is refused',async()=>{
 const d=mkdtempSync(join(tmpdir(),'filtro-'));
 try{
  writeFileSync(join(d,'a.jpg'),'uno');
  const run=async img=>{const plan={placeId:'p',images:[{kind:'photo',source:'google-maps',file:'a.jpg',...img}]};await encodeImages(plan,d,{},()=>{throw new Error('encoded');},async()=>'id',null);return plan.images[0];};
  assert.match((await run({})).error,/sin revisar/);
  assert.match((await run({screenSha:sha256('otro')})).error,/cambió/);
  assert.match((await run({screenSha:sha256('uno')})).error,/encode: encoded/,'accepted bytes reach the encoder');
  assert.equal(screenError({screenSha:sha256('uno')},Buffer.from('uno')),null);
 }finally{rmSync(d,{recursive:true});}
});

test('no readable index = no image at all',()=>{
 const d=mkdtempSync(join(tmpdir(),'filtro-'));
 try{
  assert.ok(loadScreen(join(d,'nada')).error);
  writeFileSync(join(d,'aceptadas.json'),JSON.stringify({files:{['collector/'+f(1)]:A}}));
  const only=loadScreen(d);assert.ok(only.error,'the reject list is needed too');assert.equal(only.accepted(R,f(1)),null);
  writeFileSync(join(d,'rechazadas.json'),'{"files":{},');assert.equal(loadScreen(d).accepted(R,f(1)),null);
  writeFileSync(join(d,'rechazadas.json'),'{"files":{},"sha":{}}');assert.equal(loadScreen(d).error,null);assert.equal(loadScreen(d).accepted(R,f(1)),A);
 }finally{rmSync(d,{recursive:true});}
});

test('a newly accepted photo queues the place again; nothing accepted keeps the old fingerprint',()=>{
 const base=new Map([['soda-x',{id:'1',slug:'soda-x',status:'published',revision:1}]]),rec={slug:'soda-x',_root:R,collectedAt:'2026-12-20'};
 const review={keep:new Map([[f(1),null],[f(3),null]]),match:null},records=new Map([['soda-x',rec]]),reviews=new Map([['soda-x',review]]);
 const empty=makeScreen({files:{}},{files:{},sha:{}}),fp=fingerprint(base.get('soda-x'),rec,review),state={'soda-x':{fp}};
 assert.deepEqual(acceptedFiles(screen,R,review),[f(1)]);
 assert.equal(pickNext({base,records,reviews,state,n:5,screen:empty}).length,0);
 const again=pickNext({base,records,reviews,state,n:5,screen});
 assert.equal(again.length,1);assert.equal(again[0].isNew,false);
 assert.equal(pickNext({base,records,reviews,state:{'soda-x':{fp:again[0].fp}},n:5,screen}).length,0);
});

// ── Rules, on signals like the ones the two pictures QA found gave ──
const sig=o=>({k:'k',sha:A,w:1200,h:1600,faces:[],faces2:[],bodies:[],upper:[],person:0,labels:{},...o,text:{lines:0,chars:0,price:0,iban:0,clock:false,vocab:[],...o?.text}});
const shop={kind:'photo',school:false,private:false};
const why=(o,c=shop)=>decide(sig(o),c).reason??'ok';
test('rules: children, faces, papers and phone screens are rejected; menus, food and fronts are not',()=>{
 assert.equal(why({}),'ok');
 assert.equal(why({labels:{child:.94,people:.94},faces:[[.58,.24,.12,.07,.9]]}),'posible-menor');
 assert.equal(why({labels:{document:.97,screenshot:.97},text:{clock:true,chars:565,price:8,vocab:['banco','cuenta','saldo']}}),'captura-de-pantalla');
 assert.equal(why({text:{chars:300,vocab:['comprobante','monto']}}),'documento');
 assert.equal(why({faces:[[.4,.2,.1,.08,.9]]}),'cara-visible');
 assert.equal(why({labels:{people:.9},bodies:[[.2,.2,.3,.6,.8]]}),'persona-en-primer-plano');
 assert.equal(why({labels:{people:.8,child:.02},bodies:[[.2,.2,.05,.15,.8]]}),'ok','small distant people');
 assert.equal(why({labels:{document:.9,printed_page:.6},text:{chars:900,price:40,vocab:['orden']}}),'ok','menu');
 assert.equal(why({person:.6,labels:{food:.95}}),'ok','the person mask fires on food');
});
test('rules: the second face pass is required where there may be people, and finds the small faces',()=>{
 const cook={labels:{people:.7},faces2:[[.27,.31,.03,.034,.8]]};
 assert.equal(why(cook),'cara-visible');
 assert.equal(why({...cook,faces2:undefined}),'no-se-pudo-revisar','not scanned twice = not accepted');
 assert.equal(why({labels:{people:.05,document:.9},faces2:undefined,text:{chars:300,vocab:['saldo','monto']}}),'documento','another reason is final without that pass');
 assert.equal(why({faces2:undefined}),'ok','no sign of people: one pass is enough');
 assert.equal(why({labels:{people:.05},faces2:[[.1,.4,.05,.05,.9]]}),'ok','a face printed on a box, nobody around');
 assert.equal(why({faces2:undefined},{...shop,school:true}),'no-se-pudo-revisar');
 assert.equal(why({faces2:[[.5,.5,.01,.01,.5]]},{...shop,private:true}),'persona-en-lugar-sensible');
});
test('decidir: a reject by content spreads only when the picture itself is the problem; a failed scan is asked again',()=>{
 const d=mkdtempSync(join(tmpdir(),'filtro-'));
 try{
  mkdirSync(join(d,'filtro-fotos'));
  const place=(slug,vertical)=>{mkdirSync(join(d,'collector/data'),{recursive:true});writeFileSync(join(d,`collector/data/${slug}.json`),JSON.stringify({slug,name:slug,vertical}));return `collector/img/${slug}/01-google-photo.jpg`;};
  const soda=place('soda-uno','restaurant'),soda2=place('soda-dos','restaurant'),ferre=place('ferre-uno','hardware');
  const write=rows=>writeFileSync(join(d,'filtro-fotos/results.jsonl'),rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
  const run=()=>{execFileSync(process.execPath,[new URL('./photo-screen/filtro.mjs',import.meta.url).pathname,'decidir'],{env:{...process.env,FILTRO_ARCHIVO:d}});return ['aceptadas','rechazadas'].map(f=>JSON.parse(readFileSync(join(d,`filtro-fotos/${f}.json`),'utf8')));};
  const plate=k=>({...sig({labels:{food:.9}}),k}),kid=k=>({...sig({labels:{child:.9,people:.9}}),k,sha:B});
  write([plate(ferre),plate(soda),{k:soda2,sha:C,err:'vision:text'}]);
  let [ok,no]=run();
  assert.equal(no.files[ferre].reason,'no-corresponde');assert.equal(ok.files[soda],A,'the same plate is fine where it belongs');
  assert.equal(ok.files[soda2],undefined);assert.equal(no.files[soda2],undefined,'not a permanent reject');
  write([plate(ferre),plate(soda),{...sig({}),k:soda2,sha:C}]);
  assert.equal(run()[0].files[soda2],C,'accepted once it could be read');
  write([kid(ferre),{...sig({}),k:soda,sha:B}]);[ok,no]=run();
  assert.equal(ok.files[soda],undefined,'same bytes as a rejected picture');assert.equal(no.sha[B],'posible-menor');
  write([{...sig({}),k:soda,sha:B}]);assert.equal(run()[0].files[soda],undefined,'and it stays rejected');
 }finally{rmSync(d,{recursive:true});}
});
test('rules: any face is out in schools, churches and clinics; a failed scan is a reject',()=>{
 const tiny={faces:[[.5,.5,.01,.01,.5]]};
 assert.equal(why(tiny),'ok');
 for(const [name,vertical] of [['Escuela El Malinche','education'],['Kinder Arcoíris','retail'],['Parroquia San José','attraction'],['Clínica Dental Sol','retail'],['Dra. Mora','health']])
  assert.equal(why(tiny,contextOf({name,vertical},'x')),'persona-en-lugar-sensible',name);
 assert.equal(why({labels:{people:.3}},contextOf({name:'Colegio X',vertical:'education'},'x')),'persona-en-lugar-sensible');
 for(const labels of [{people:.18},{people:.021}]){assert.equal(why({labels},{...shop,school:true}),'persona-en-lugar-sensible','small children behind a gate');assert.equal(why({labels}),'ok');}
 assert.equal(why({labels:{people:.09}},{...shop,school:true,kind:'logo'}),'ok','a drawn crest');
 assert.equal(why({labels:{people:.33}},{...shop,private:true}),'persona-en-lugar-sensible','staff at a clinic counter');assert.equal(why({labels:{people:.33}},{...shop,private:true,kind:'logo'}),'ok');
 assert.equal(why({labels:{people:.01}},{...shop,school:true}),'ok','an empty school');
 assert.equal(decide({k:'k',err:'unreadable'},shop).ok,false);assert.equal(decide({k:'k',sha:A,w:1,h:1},shop).ok,false);assert.equal(decide(null,shop).ok,false);
 assert.equal(why({text:{chars:900,vocab:[]},labels:{document:.9}},{...shop,kind:'logo'}),'ok','a logo is text by nature');
});
