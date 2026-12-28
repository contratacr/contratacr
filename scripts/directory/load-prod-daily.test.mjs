// node --test scripts/directory/load-prod-daily.test.mjs — gate, selection and create input of the daily loader (2026-12-14).
import test from 'node:test';
import assert from 'node:assert/strict';
import {targetGate,pickNext,createInput,fingerprint,actionId,unfinished,mayHide,r2Ledger} from './load-prod-daily.mjs';
import {auditEntry,estimateDbBytes} from './import-collected.mjs';
import {splitJsonl,viaBase} from './dir-archive-r2.mjs';

test('prod is refused without the explicit flag; R2 Worker must match the environment',()=>{
 assert.equal(targetGate({host:'kskueodxaksxvjrysouw.supabase.co',prodOk:false}).ok,false);
 assert.equal(targetGate({host:'kskueodxaksxvjrysouw.supabase.co',prodOk:true,r2Via:'https://test.contratacr.com',apply:true}).ok,false);
 assert.equal(targetGate({host:'kskueodxaksxvjrysouw.supabase.co',prodOk:true,r2Via:'https://contratacr.com',apply:true}).ok,true);
 assert.equal(targetGate({host:'oqheayqqprpciqdvdaqo.supabase.co',r2Via:'https://contratacr.com'}).ok,false);
 assert.equal(targetGate({host:'oqheayqqprpciqdvdaqo.supabase.co',apply:true}).ok,false);
 assert.equal(targetGate({host:'oqheayqqprpciqdvdaqo.supabase.co',apply:false}).ok,true);
 assert.equal(targetGate({host:'otro.supabase.co'}).ok,false);
 assert.equal(targetGate({host:'127.0.0.1',r2Via:'http://127.0.0.1:1',apply:true}).ok,true);
 for(const host of ['127.0.0.1','oqheayqqprpciqdvdaqo.supabase.co','kskueodxaksxvjrysouw.supabase.co'])assert.equal(targetGate({host,prodOk:true,r2Via:host==='127.0.0.1'?'https://contratacr.com':'http://127.0.0.1:1',apply:true}).ok,false,host);
 assert.throws(()=>viaBase('https://contratacr.com',false));
 assert.equal(viaBase('https://test.contratacr.com/',false),'https://test.contratacr.com');
});

test('next N: only reviewed places of the base, new or changed since the state',()=>{
 const base=new Map([['a',{id:'1',slug:'a',status:'published',revision:1}],['b',{id:'2',slug:'b',status:'published',revision:1}],
  ['c',{id:'3',slug:'c',status:'hidden',revision:1}],['d',{id:'4',slug:'d',status:'closed_permanently',revision:1}]]);
 const reviews=new Map([['a',{keep:new Map(),match:'alta'}],['b',{keep:new Map(),match:'alta'}],['c',{keep:new Map()}],['d',{keep:new Map()}],['zz',{keep:new Map()}]]);
 const records=new Map([['b',{priority:1}],['a',{priority:2}]]);
 const state={a:{fp:fingerprint(base.get('a'),records.get('a'),reviews.get('a'))}};
 assert.deepEqual(pickNext({base,records,reviews,state,n:10}).map(p=>p.slug),['b','d']);
 assert.deepEqual(pickNext({base,records,reviews,state:{},n:1}).map(p=>p.slug),['b']);
 base.get('a').revision=2;
 assert.ok(pickNext({base,records,reviews,state,n:10}).some(p=>p.slug==='a'&&!p.isNew));
});

test('a bus stop filed as parking is not loaded',()=>{
 const row=(name,vertical_id)=>({status:'published',revision:1,name,vertical_id});
 const base=new Map([['a',row('Parada de buses de Higuito','parking')],['b',row('Parqueo Terminal de Buses','parking')],['c',row('Parada de buses de Higuito','transport')]]);
 const reviews=new Map([...base.keys()].map(k=>[k,{keep:new Map(),match:'ok'}]));
 assert.deepEqual(pickNext({base,records:new Map(),reviews,state:{},n:10}).map(p=>p.slug),['b','c']);
});

test('create input keeps id, slug and the original source reference (dedupe)',()=>{
 const sources=new Map([['osm',{id:'osm',kind:'osm',active:true,allows_phone:true}]]);
 const row={id:'0f0e0d0c-0000-4000-8000-000000000001',slug:'soda-x-abc123',vertical_id:'restaurant',name:'Soda X',country_code:'CR',currency:'CRC',
  address_line:null,locality:'Atenas',admin_area_1:'Alajuela',lat:'9.98',lng:'-84.38',location_precision:'exact',phone:'+50622222222',attributes:{},status:'published'};
 const i=createInput(row,{source_id:'osm',source_ref:'node/1'},sources);
 assert.equal(i.placeId,row.id);assert.equal(i.place.slug,row.slug);assert.equal(i.source.ref,'node/1');assert.equal(i.verificationLevel,'imported');
 assert.equal(i.place.lat,9.98);assert.equal('addressLine' in i.place,false);
 assert.equal(i.actionId,actionId('load-prod-daily',row.id,'create'));
 assert.match(i.actionId,/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('lean: audit line carries the snapshots; the estimate drops receipt and history',()=>{
 const e=auditEntry('x','actor',{actionId:'a',placeId:'p',action:'update'},{revision:2,lean:true,audit:{before:{r:1},after:{r:2}}});
 assert.equal(e.leanApplied,true);assert.deepEqual(e.before,{r:1});assert.equal('audit' in e.result,false);
 const plan={images:[],fields:{phone:{value:'1'}}};
 assert.ok(estimateDbBytes(plan,{name:'x'.repeat(500)},{lean:true})<estimateDbBytes(plan,{name:'x'.repeat(500)},{lean:false}));
});

test('archive parts are whole lines',()=>{
 const text=Array.from({length:5000},(_,i)=>JSON.stringify({i}))+'';
 const lines=Array.from({length:5000},(_,i)=>JSON.stringify({i})+'\n').join('');
 const parts=splitJsonl(lines,10000);
 assert.ok(parts.length>1);assert.equal(parts.reduce((s,p)=>s+p.lines,0),5000);assert.ok(text);
});

test('a run that was cut: only what this loader left half-way is finished, and what was undone does not come back',()=>{
 const row={id:'1',slug:'a',status:'published',revision:1},mark={pending:true,id:'1',tanda:'t'},live=(over,more={})=>({place:{id:'1',status:'draft',revision:1,claim_status:'unclaimed',verification_level:'imported',...over},managers:0,hoursCount:0,...more});
 const none={status:false,hours:false};
 assert.deepEqual(unfinished(mark,row,live(),5),{status:true,hours:true});
 assert.deepEqual(unfinished(mark,row,live(),0),{status:true,hours:false});
 assert.deepEqual(unfinished(mark,row,live({status:'published',revision:2}),5),{status:false,hours:true});
 assert.deepEqual(unfinished(mark,row,live({status:'published',revision:3},{hoursCount:5}),5),none);
 // Of somebody else, touched by the team, or with an owner.
 assert.deepEqual(unfinished(undefined,row,live(),5),none);
 assert.deepEqual(unfinished({fp:'x',id:'1'},row,live(),5),none);
 assert.deepEqual(unfinished(mark,row,live({id:'2'}),5),none);
 assert.deepEqual(unfinished(mark,row,live({status:'hidden',revision:2}),5),none);
 assert.deepEqual(unfinished(mark,row,live({claim_status:'claimed'}),5),none);
 assert.deepEqual(unfinished(mark,row,live({}, {managers:1}),5),none);
 const base=new Map([['a',row]]),pick=state=>pickNext({base,records:new Map(),reviews:new Map(),state,n:9,includeUnreviewed:true});
 assert.deepEqual(pick({a:mark}).map(p=>p.isNew),[true]);assert.equal(pick({a:{...mark,undone:true}}).length,0);assert.equal(pick({a:{fp:'other',undone:true}}).length,0);
 assert.equal(mayHide(live({status:'published'})),true);assert.equal(mayHide(live({verification_level:'verified'})),false);assert.equal(mayHide(live({claim_status:'claim_pending'})),false);assert.equal(mayHide(live({status:'removed'})),false);assert.equal(mayHide(live({}, {managers:1})),false);
});

test('lo subido a R2 se cuenta una vez, también después de un corte, y nunca pasa el tope',async()=>{
 const {appendFileSync,mkdtempSync,readFileSync,rmSync}=await import('node:fs'),{tmpdir}=await import('node:os'),{join}=await import('node:path'),dir=mkdtempSync(join(tmpdir(),'r2-')),file=join(dir,'a','carga.r2.jsonl'),p=(id,bytes)=>({id,bytes});
 try{
  let l=r2Ledger(file,100);assert.equal(l.take([p('a',30),p('b',30)]),true);assert.equal(l.take([p('a',30),p('b',30)]),true,'the same ones, after a cut');assert.equal(l.used,60);assert.equal(l.take([]),true);
  // Cut while writing: what is whole counts, and the next one does not stick to the half line.
  appendFileSync(file,'{"id":"c","by');l=r2Ledger(file,100);assert.equal(l.used,60);assert.equal(l.take([p('d',40)]),true,'exactly the limit');assert.equal(r2Ledger(file,100).used,100);
  // It does not fit: nothing of that business goes in, nor anything after it; what is already there does not ask for room.
  assert.equal(l.take([p('a',30),p('e',1)]),false);assert.equal(l.full,true);assert.equal(l.take([p('a',30)]),true);assert.equal(l.used,100);assert.doesNotMatch(readFileSync(file,'utf8'),/"e"/);
  // Another run writes in the same one.
  const other=r2Ledger(file,200);l=r2Ledger(file,200);assert.equal(other.take([p('f',90)]),true);l.read();assert.equal(l.used,190);assert.equal(l.take([p('g',20)]),false);
  // With more room it goes on.
  assert.equal(r2Ledger(file,300).take([p('g',20)]),true);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
