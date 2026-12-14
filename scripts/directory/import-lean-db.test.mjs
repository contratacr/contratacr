// Migration 771 (lean batch imports) on an in-memory PGlite: the local directory SQL, then 770 and 771 as shipped.
// Lean (system actor) = places and provenance written, no receipts, no history, import rows deleted and returned in
// result.audit; any other actor = exactly as before. Never touches a shared database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const SYS='c0a7f0e5-0000-4000-8000-000000000536',OTHER='11111111-1111-4111-8111-111111111111';
const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
async function setup(){
 const {PGlite}=await import(process.env.PRO_PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite();
 await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');
 for(const f of['docs/pro/sql/directory-core-local.sql','docs/pro/sql/directory-claims-local.sql','docs/pro/sql/directory-import-local.sql','docs/pro/sql/directory-import-extras-local.sql',
  'supabase/migrations/770_dir_place_mutate_lean.sql','supabase/migrations/771_dir_import_lean.sql'])await db.exec(await readFile(f,'utf8'));
 await db.exec('set role service_role');
 return db;
}
const one=async(db,sql,params)=>(await db.query(sql,params)).rows[0];
const count=async(db,t)=>Number((await one(db,`select count(*) n from public.${t}`)).n);
const rows=(prefix,n)=>Array.from({length:n},(_,i)=>({ref:`node/${prefix}${i+1}`,vertical:'pharmacy',name:`Farmacia Prueba ${prefix}${i+1}`,lat:9.9+i*0.01,lng:-84.1,adminArea1:'San José'}));
const stage=(actor,id,batchRows,lean)=>({actionId:uuid(id),batchId:uuid(id+1),sourceId:'osm',fileName:'f.json',fileSha256:String(id%10).repeat(64),part:1,rows:batchRows,...(lean?{lean:true}:{})});

test('771: lean stage + commit keep places and provenance, drop receipts/history and return the rows', async()=>{
 const db=await setup();
 const a0=await count(db,'dir_place_actions'),h0=await count(db,'dir_place_history');
 const s=(await one(db,'select public.dir_import_stage($1,$2) r',[SYS,stage(SYS,100,rows('a',3),true)])).r;
 assert.equal(s.lean,true);
 const c=(await one(db,'select public.dir_import_commit($1,$2) r',[SYS,{actionId:uuid(110),batchId:uuid(101),publish:true,lean:true}])).r;
 assert.equal(c.lean,true);assert.equal(c.counts.accepted,3);
 assert.equal(c.audit.calls.length,6,'create + publish per row');
 assert.ok(c.audit.calls.every(x=>x.result.lean===true&&x.after&&x.input.lean===true));
 assert.equal(c.audit.rows.length,3);assert.equal(c.audit.rows[0].source_ref,'node/a1');
 assert.equal(await count(db,'dir_place_actions'),a0,'no receipts');assert.equal(await count(db,'dir_place_history'),h0,'no history');
 assert.equal(await count(db,'dir_import_rows'),0,'rows deleted');
 assert.equal((await one(db,"select status from public.dir_import_batches where id=$1",[uuid(101)])).status,'committed');
 assert.equal(Number((await one(db,"select count(*) n from public.dir_places where status='published'")).n),3);
 assert.equal(Number((await one(db,"select count(*) n from public.dir_field_provenance where source_id='osm' and field='name'")).n),3);
 // A later batch with the same refs sees them through provenance (rows are gone): duplicates, nothing new.
 await one(db,'select public.dir_import_stage($1,$2) r',[SYS,{...stage(SYS,200,rows('a',3),true),fileSha256:'b'.repeat(64)}]);
 const d=(await one(db,'select public.dir_import_commit($1,$2) r',[SYS,{actionId:uuid(210),batchId:uuid(201),lean:true}])).r;
 assert.equal(d.counts.duplicate,3);assert.equal(d.audit.calls.length,0);
 // Reclassify, lean: moved, no history row, before/after in the audit.
 const r=(await one(db,'select public.dir_import_reclassify($1,$2) r',[SYS,{actionId:uuid(300),sourceId:'osm',from:'pharmacy',to:'health',rows:[{ref:'node/a1'}],lean:true}])).r;
 assert.equal(r.moved,1,JSON.stringify(r));assert.equal(r.lean,true);assert.equal(r.audit.calls.length,1);assert.ok(r.audit.calls[0].before&&r.audit.calls[0].after);
 assert.equal(await count(db,'dir_place_history'),h0);assert.equal(await count(db,'dir_place_actions'),a0);
});

test('771: lean from another actor is ignored (receipts and history as before)', async()=>{
 const db=await setup();
 const a0=await count(db,'dir_place_actions');
 const s=(await one(db,'select public.dir_import_stage($1,$2) r',[OTHER,stage(OTHER,400,rows('o',2),true)])).r;
 assert.equal(s.lean,undefined);
 const c=(await one(db,'select public.dir_import_commit($1,$2) r',[OTHER,{actionId:uuid(410),batchId:uuid(401),lean:true}])).r;
 assert.equal(c.lean,undefined);assert.equal(c.audit,undefined);
 assert.equal(await count(db,'dir_import_rows'),2,'rows kept');
 assert.ok(await count(db,'dir_place_actions')>a0+2,'stage + commit + per-place receipts');
 assert.ok(await count(db,'dir_place_history')>0);
});

test('771: lean extras commit deletes and returns the extra rows', async()=>{
 const db=await setup();
 await one(db,'select public.dir_import_stage($1,$2) r',[SYS,stage(SYS,500,rows('x',1),true)]);
 await one(db,'select public.dir_import_commit($1,$2) r',[SYS,{actionId:uuid(510),batchId:uuid(501),publish:true,lean:true}]);
 const h0=await count(db,'dir_place_history'),a0=await count(db,'dir_place_actions');
 const xs={actionId:uuid(600),batchId:uuid(601),sourceId:'osm',fileName:'x.json',fileSha256:'c'.repeat(64),part:1,lean:true,
  rows:[{ref:'node/x1',websiteRaw:'https://farmacia.example.cr',website:'https://farmacia.example.cr'}]};
 const s=(await one(db,'select public.dir_import_extras_stage($1,$2) r',[SYS,xs])).r;assert.equal(s.lean,true);
 const c=(await one(db,'select public.dir_import_extras_commit($1,$2) r',[SYS,{actionId:uuid(610),batchId:uuid(601),lean:true}])).r;
 assert.equal(c.lean,true);assert.equal(c.website.applied,1);assert.equal(c.audit.calls.length,1);assert.equal(c.audit.rows.length,1);
 assert.equal(await count(db,'dir_import_extra_rows'),0);
 assert.equal(await count(db,'dir_place_history'),h0);assert.equal(await count(db,'dir_place_actions'),a0);
 assert.equal((await one(db,"select website from public.dir_places where name='Farmacia Prueba x1'")).website,'https://farmacia.example.cr');
});
