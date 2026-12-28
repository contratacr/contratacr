import {test} from 'node:test';
import assert from 'node:assert/strict';
import {provenanceRef} from './import-collected.mjs';
import {parseDaySpec,parseGoogleHours,phoneCandidates,phoneDecision,reviewIndex,keptImages,categoryOf,planPlace,sizeGuard,selectTakedown,websiteOf,estimateDbBytes,authorIsOtherBusiness,weakAlta,logoBackground,IMPORTER,MB} from './import-collected.mjs';

test('Google hours: inherited a. m./p. m., noon, overnight, split shifts, 24 h, closed',()=>{
 assert.deepEqual(parseDaySpec('De 12 a 10:30 p. m.'),[[720,1350]]);
 assert.deepEqual(parseDaySpec('De 2:30 a 5:30 p. m.'),[[870,1050]]);
 assert.deepEqual(parseDaySpec('De 9 a. m. a 5 p. m.'),[[540,1020]]);
 assert.deepEqual(parseDaySpec('De 10 a. m. a 1:30 a. m.'),[[600,90]]);
 assert.deepEqual(parseDaySpec('De 5 p. m. a 2:30 a. m.'),[[1020,150]]);
 assert.deepEqual(parseDaySpec('De 7:40 a. m. a 12:30 p. m., De 2:30 a 5:30 p. m.'),[[460,750],[870,1050]]);
 assert.deepEqual(parseDaySpec('De 6 p. m. a 12 a. m.'),[[1080,1440]]);
 assert.deepEqual(parseDaySpec('Abierto las 24 horas'),[[0,1440]]);
 assert.deepEqual(parseDaySpec('Cerrado'),[]);
 assert.equal(parseDaySpec('De 9 a. m. a 11 a. m. (feriado)'),null);
 assert.equal(parseDaySpec('De 9 a 5'),null);// no meridian at all: ambiguous
 assert.equal(parseDaySpec('De 5 p. m. a 9 a. m.'),null);// overnight past 06:00 is suspicious (same rule as OSM)
 const ok=parseGoogleHours(['sábado, De 12 a 10:30 p. m.','domingo, De 12 a 9:30 p. m.','lunes, Cerrado','martes, De 12 a 9:30 p. m.','miércoles, De 12 a 9:30 p. m.','jueves, De 12 a 9:30 p. m.','viernes, De 12 a 10:30 p. m.']);
 assert.equal(ok.ok,true);
 assert.equal(ok.slots.length,6);
 assert.deepEqual(ok.slots[0],{weekday:0,opens:'12:00',closes:'21:30'});
 assert.ok(!ok.slots.some(s=>s.weekday===1));
 const h24=parseGoogleHours(['sábado Abierto las 24 horas','domingo Abierto las 24 horas','lunes Abierto las 24 horas','martes Abierto las 24 horas','miércoles Abierto las 24 horas','jueves Abierto las 24 horas','viernes Abierto las 24 horas']);
 assert.equal(h24.slots.length,7);assert.deepEqual(h24.slots[3],{weekday:3,opens:'00:00',closes:'24:00'});
 assert.equal(parseGoogleHours(['lunes, Cerrado']).ok,false);// incomplete week
 assert.equal(parseGoogleHours([]).ok,false);
});

test('phones: fill only when the DB is empty and every source agrees; anything else is a conflict for the report',()=>{
 const rec={google:{phone:'2289 4101',placeUrl:'https://www.google.com/maps/place/x'},web:[{finalUrl:'https://x.cr/',phones:['22894101']}]};
 const c=phoneCandidates(rec);
 assert.deepEqual(c.map(x=>x.phone),['+50622894101','+50622894101']);
 assert.deepEqual(phoneDecision(null,c),{action:'fill',phone:'+50622894101',source:'google-maps',sourceUrl:'https://www.google.com/maps/place/x'});
 assert.equal(phoneDecision('+506 2289-4101',c).action,'same');
 assert.equal(phoneDecision('+506 4700-1898',c).action,'conflict');
 assert.equal(phoneDecision(null,[...c,{phone:'+50640022502',source:'website'}]).action,'conflict');
 assert.equal(phoneDecision(null,[]).action,'none');
});

const rec={slug:'alma',name:'Alma',vertical:'restaurant',collectedAt:'2026-12-12T10:00:00Z',match:{confidence:'alta'},
 google:{placeUrl:'https://www.google.com/maps/place/alma',phone:'21001743',website:'http://www.almadearbol.com/',hours:[],
  kept:[{kind:'logo',origin:'google',sourceUrl:'https://www.google.com/maps/place/alma',file:'img/alma/01-google-logo.png'},
   {kind:'exterior',origin:'google',sourceUrl:'https://www.google.com/maps/place/alma',file:'img/alma/02-google-photo.jpg'},
   {kind:'comida',origin:'google',sourceUrl:'https://www.google.com/maps/place/alma',file:'img/alma/05-google-photo.jpg'},
   {kind:'menú',origin:'google',sourceUrl:'http://insecure.example/x',file:'img/alma/06-google-photo.jpg'}]},
 web:[{finalUrl:'https://almadearbol.com/',phones:[],kept:[{kind:'logo',origin:'web',sourceUrl:'https://almadearbol.com/',file:'img/alma/12-web-logo.webp'}]}],
 social:[{network:'facebook',kept:[{kind:'logo',origin:'facebook',sourceUrl:'https://www.facebook.com/alma',file:'img/alma/13-facebook-profilecover.jpg'}]}]};

test('review → files: pilot numbers and collector paths; only kept images, https credit, one logo by priority',()=>{
 const idx=reviewIndex({alma:{keep:{'1':'logo','2':'exterior','6':'menú','13':'logo'},drop:{'5':'excedente'}}});
 const imgs=keptImages(rec,idx.get('alma'));
 assert.deepEqual(imgs.map(i=>i.file),['img/alma/02-google-photo.jpg','img/alma/01-google-logo.png']);// 05 dropped, 06 no https, logo: google beats facebook
 assert.equal(imgs[0].source,'google-maps');assert.equal(imgs[0].category,'exterior');
 const col=reviewIndex({batch:'001',places:{alma:{keep:['img/alma/05-google-photo.jpg','img/alma/12-web-logo.webp','img/alma/01-google-logo.png'],drop:[]}}});
 const imgs2=keptImages(rec,col.get('alma'));
 assert.deepEqual(imgs2.map(i=>[i.file,i.kind,i.source]),[['img/alma/05-google-photo.jpg','photo','google-maps'],['img/alma/12-web-logo.webp','logo','website']]);
 assert.deepEqual(keptImages(rec,undefined),[]);// no review → nothing
 assert.equal(categoryOf('menú',null,'hardware'),'other');assert.equal(categoryOf('menu',null,'restaurant'),'menu');
 assert.equal(categoryOf('rótulo/logo',null,'restaurant'),'exterior');assert.equal(categoryOf(null,'photo','fuel'),null);
});

const live=(over={})=>({place:{id:'p1',slug:'alma',status:'published',claim_status:'unclaimed',verification_level:'imported',phone:null,website:null,revision:3,...over},managers:0,hoursCount:0,logoRows:0,mediaIds:new Set()});
const review=reviewIndex({alma:{keep:{'1':'logo','2':'exterior'}}}).get('alma');

test('plan gates: claimed, managed, unpublished, closed, not «alta»',()=>{
 assert.equal(planPlace(rec,live({claim_status:'claimed'}),review).skip,'claimed');
 assert.equal(planPlace(rec,{...live(),managers:1},review).skip,'claimed');
 assert.equal(planPlace(rec,live({verification_level:'verified'}),review).skip,'claimed');
 assert.equal(planPlace(rec,live({status:'hidden'}),review).skip,'not-published');
 assert.equal(planPlace(rec,null,review).skip,'not-found');
 const closed=planPlace({...rec,google:{...rec.google,status:'Cerrado permanentemente'}},live(),review);
 assert.equal(closed.skip,'closed');assert.equal(closed.report[0].type,'cerrado-permanentemente');assert.equal(closed.images.length,0);
 const media=planPlace({...rec,match:{confidence:'media'}},live(),review);
 assert.deepEqual(media.fields,{});assert.equal(media.report[0].type,'coincidencia-no-alta');assert.equal(media.images.length,2);// the person kept them
 const hand=planPlace(rec,live(),{...review,match:'sin coincidencia (corregido a mano)'});assert.deepEqual(hand.fields,{});
});

test('plan fills only empty fields and reports phone conflicts',()=>{
 const p=planPlace(rec,live(),review);
 assert.equal(p.fields.phone.value,'+50621001743');assert.equal(p.fields.phone.source,'google-maps');
 assert.equal(p.fields.website.value,'http://www.almadearbol.com/');
 assert.equal(p.fields.hours,undefined);
 const full=planPlace(rec,live({phone:'+506 4000 0000',website:'https://almadearbol.com'}),review);
 assert.equal(full.fields.phone,undefined);assert.equal(full.fields.website,undefined);
 assert.equal(full.report.find(r=>r.type==='telefono-en-conflicto').db,'+506 4000 0000');
 const withHours={...rec,google:{...rec.google,hours:['sábado, De 9 a. m. a 5 p. m.','domingo, Cerrado','lunes, De 9 a. m. a 5 p. m.','martes, De 9 a. m. a 5 p. m.','miércoles, De 9 a. m. a 5 p. m.','jueves, De 9 a. m. a 5 p. m.','viernes, De 9 a. m. a 5 p. m.']}};
 assert.equal(planPlace(withHours,live(),review).fields.hours.value.length,6);
 assert.equal(planPlace(withHours,{...live(),hoursCount:2},review).fields.hours,undefined);
 assert.equal(planPlace(rec,{...live(),logoRows:1},review).images.some(i=>i.kind==='logo'),false);
 assert.equal(websiteOf({google:{website:'http://www.facebook.com/x'}}),null);
 assert.equal(websiteOf({google:{website:'https://www.google.co.cr/search?q=hotel'}}),null);
 assert.equal(websiteOf({google:{website:'https://x.cr/?a='+'b'.repeat(500)}}),null);
 assert.equal(websiteOf({google:{website:'https://sites.google.com/view/x'}}),'https://sites.google.com/view/x');
 assert.equal(websiteOf({google:{website:'https://x.cr',websiteIsSocial:true}}),null);
 assert.ok(estimateDbBytes(p,live().place)>0);
});

test('size guard: warn at 80 %, abort at 90 % (now or after the batch)',()=>{
 const limits={dbMb:500,storageMb:1024};
 assert.equal(sizeGuard({dbBytes:100*MB,storageBytes:100*MB},limits).level,'ok');
 assert.equal(sizeGuard({dbBytes:400*MB,storageBytes:100*MB},limits).level,'warn');
 assert.equal(sizeGuard({dbBytes:450*MB,storageBytes:100*MB},limits).level,'abort');
 assert.equal(sizeGuard({dbBytes:100*MB,storageBytes:900*MB},limits).level,'warn');
 assert.equal(sizeGuard({dbBytes:100*MB,storageBytes:900*MB},limits,{db:0,storage:30*MB}).level,'abort');
 assert.equal(sizeGuard({dbBytes:399*MB,storageBytes:0},limits,{db:2*MB,storage:0}).level,'warn');
});

test('takedown selects only this importer\'s live rows, by place and/or source',()=>{
 const rows=[{id:'a',place_id:'p1',status:'active',attribution:{importer:IMPORTER,source:'google-maps'}},
  {id:'b',place_id:'p1',status:'active',attribution:{importer:IMPORTER,source:'facebook'}},
  {id:'c',place_id:'p2',status:'active',attribution:{importer:IMPORTER,source:'google-maps'}},
  {id:'d',place_id:'p1',status:'removed',attribution:{importer:IMPORTER,source:'google-maps'}},
  {id:'e',place_id:'p1',status:'active',attribution:{source:'logo-import'}}];
 assert.deepEqual(selectTakedown(rows,{placeId:'p1'}).map(r=>r.id),['a','b']);
 assert.deepEqual(selectTakedown(rows,{source:'google-maps'}).map(r=>r.id),['a','c']);
 assert.deepEqual(selectTakedown(rows,{placeId:'p1',source:'facebook'}).map(r=>r.id),['b']);
});

test('provenanceRef keeps source_ref within 120 characters',()=>{
 const g='https://www.google.com/maps/place/Santa+Anita+Ala+Gas/@10.01,-84.21,17z/data=!3m1!4b1!4m6!3m5!1s0x8fa0f9cf47dbfef1:0xbbc0a8ab744a1e03!8m2';
 assert.equal(provenanceRef(g),'gmaps:0x8fa0f9cf47dbfef1:0xbbc0a8ab744a1e03');
 assert.equal(provenanceRef('https://x.cr/'+'a'.repeat(300)).length,120);
 assert.equal(provenanceRef(''),null);
});

test('photos whose author is another business go to the report, unless a person labelled them',()=>{
 const place={name:'Ferretería y Depósito San Josecito',match:{confidence:'alta',googleName:'Ferreteria y Deposito San Josecito'}};
 assert.equal(authorIsOtherBusiness('Restaurante las Carnalitas.',place),true);
 assert.equal(authorIsOtherBusiness('Salón comunal San Gabriel',{name:'Pinturas Vastalux Calle Blancos',match:{googleName:'Calle Blancos'}}),true);
 assert.equal(authorIsOtherBusiness('Francisco Frias',place),false);assert.equal(authorIsOtherBusiness(null,place),false);
 assert.equal(authorIsOtherBusiness('Ferretería San Josecito',place),false);
 assert.equal(authorIsOtherBusiness('ferreteria delsur',{name:'Ferretería Del Sur'}),false);
 const photo={kind:'photo',origin:'google',sourceUrl:'https://www.google.com/maps/place/alma',author:'Hotel La Paz'};
 const r={...rec,google:{...rec.google,kept:[{...photo,file:'img/alma/02-google-photo.jpg'},{...photo,file:'img/alma/03-google-photo.jpg',author:'Ana Mora'}]},web:[],social:[]};
 const auto=reviewIndex({places:{alma:{keep:['img/alma/02-google-photo.jpg','img/alma/03-google-photo.jpg']}}}).get('alma');
 const p=planPlace(r,live(),auto);
 assert.deepEqual(p.images.map(i=>i.file),['img/alma/03-google-photo.jpg']);
 assert.deepEqual(p.report.find(x=>x.type==='foto-de-otro-negocio').images,[{file:'img/alma/02-google-photo.jpg',author:'Hotel La Paz'}]);
 assert.equal(planPlace(r,live(),reviewIndex({alma:{keep:{'2':'interior','3':'exterior'}}}).get('alma')).images.length,2);
});

test('a weak «alta» (part of the name, other phone, more than 300 m) fills nothing until a person confirms it',()=>{
 const match={confidence:'alta',nameScore:0.67,phoneMatch:false,distanceM:1241,googleName:'La Torre Sala de Eventos'};
 assert.equal(weakAlta(match),true);
 for(const ok of [{nameScore:1},{phoneMatch:true},{distanceM:300},{distanceM:null}])assert.equal(weakAlta({...match,...ok}),false);
 const auto=reviewIndex({places:{alma:{keep:['img/alma/02-google-photo.jpg']}}}).get('alma');
 const p=planPlace({...rec,match},live(),auto);
 assert.deepEqual(p.fields,{});assert.deepEqual(p.images,[]);
 assert.equal(p.report[0].type,'coincidencia-no-alta');assert.equal(p.report[0].weak,true);
 const confirmed=planPlace({...rec,match},live(),{...auto,match:'alta'});
 assert.equal(confirmed.fields.phone.value,'+50621001743');assert.equal(confirmed.images.length,1);
});

test('logo tile: white, navy for a white transparent logo, none when nothing shows',async()=>{
 const {default:sharp}=await import('sharp');
 const logo=(fill,bg)=>sharp({create:{width:200,height:200,channels:4,background:bg}}).composite([{input:Buffer.from(`<svg width="200" height="200"><rect x="40" y="80" width="120" height="40" fill="${fill}"/></svg>`)}]).png().toBuffer();
 const clear={r:0,g:0,b:0,alpha:0},white={r:255,g:255,b:255,alpha:1};
 assert.equal(await logoBackground(await logo('#c00',clear),sharp),'#ffffff');
 assert.equal(await logoBackground(await logo('#fff',clear),sharp),'#162543');
 assert.equal(await logoBackground(await sharp(await logo('#fff',white)).removeAlpha().png().toBuffer(),sharp),null);
});

test('una ficha cortada a la mitad sigue con las fotos que faltan, sin pasar del máximo',async()=>{
 const {pendingImages}=await import('./import-collected.mjs'),{derivedUuid}=await import('../../src/lib/directory/photo-pipeline.ts');
 const images=()=>[...Array.from({length:8},(_,i)=>({kind:'photo',source:'google-maps',file:`img/a/${i+1}-x.jpg`,category:i===7?'menu':'interior'})),{kind:'logo',file:'img/a/9-logo.png'}],id=i=>derivedUuid('dir-place-collected','p','google-maps',`${i}-x.jpg`),names=l=>l.filter(i=>i.kind==='photo').map(i=>Number(i.file.split('/').pop()[0]));
 const first=await pendingImages(images(),{photoRows:0,mediaIds:new Set()},6,'p',derivedUuid);assert.deepEqual(names(first),[8,1,2,3,4,5]);assert.equal(first.filter(i=>i.kind==='logo').length,1);assert.equal(first[0].mediaId,await id(8));
 assert.deepEqual(names(await pendingImages(images(),{photoRows:3,mediaIds:new Set([await id(8),await id(1),await id(2)])},6,'p',derivedUuid)),[3,4,5]);
 assert.deepEqual(names(await pendingImages(images(),{photoRows:6,mediaIds:new Set()},6,'p',derivedUuid)),[]);
 assert.equal(names(await pendingImages(images(),undefined,Infinity,'p',derivedUuid)).length,8);
});
test('los archivos de una foto solo se quitan si la base la rechazó con seguridad',async()=>{
 const {applyPlan}=await import('./import-collected.mjs');
 const run=async(error,exists=[])=>{const removed=[],bucket={upload:async path=>({error:exists.includes(path)?{statusCode:'409'}:null}),remove:async p=>{removed.push(...p);return{error:null};}},db={storage:{from:()=>bucket},from:()=>({insert:async()=>({error})})};
  const v=n=>({path:`dir-listings/m/${n}.webp`,bytes:new Uint8Array(1),contentType:'image/webp'}),plan={fields:{},images:[{kind:'photo',file:'a',mediaId:'m',source:'google-maps',photo:{sha256:'s',width:1,height:1,variants:{320:v(320),800:v(800),1600:v(1600)}}}]};
  await applyPlan(db,plan,{place:{id:'p',revision:1},mediaIds:new Set()},{logoUrlOf:null,args:{}}).catch(()=>{});return removed.length;};
 assert.equal(await run(null),0);assert.equal(await run({code:'23514',message:'x'}),3);assert.equal(await run({code:'23505'}),3);
 for(const code of ['','08006',undefined])assert.equal(await run({code,message:'fetch failed'}),0);
 assert.equal(await run({code:'23514',message:'x'},['dir-places/m/320.webp','dir-places/m/800.webp','dir-places/m/1600.webp']),0,'what was there before is not taken away');
});
