// Lean directory writes for every importer (docs/infra/directory-lean.md): helpers, the run-test-data sample plan and the
// run-seed.zsh guard (with a fake psql: no database).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,chmodSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
import {leanArgs,withLean,leanSql,mutateEachSql,collectMutateEach,lastJson,batchAuditEntries,rowReport,taggedJson,projectTag,saveAudit,stripAudit,SYSTEM_ACTOR,osmPlaceRefs} from './lean-audit.mjs';
import {planSteps} from './run-test-data.mjs';

test('lean is the default; --full-audit turns it off', () => {
 assert.equal(leanArgs([]).fullAudit,false);
 assert.deepEqual(leanArgs(['--full-audit','--audit-dir','/x','--r2-via','https://test.contratacr.com/']),{fullAudit:true,auditDir:'/x',r2Via:'https://test.contratacr.com',audit:[]});
 assert.deepEqual(withLean({a:1}),{a:1,lean:true});assert.deepEqual(withLean({a:1},false),{a:1});
 assert.equal(leanSql(false),'');
 const sql=mutateEachSql({inputSql:"jsonb_build_object('action','update')",fromSql:'from patch'});
 assert.match(sql,/dir_place_mutate\('c0a7f0e5-0000-4000-8000-000000000536'::uuid,i\)/);assert.match(sql,/\|\|'\{"lean":true\}'::jsonb i from patch/);
 assert.doesNotMatch(mutateEachSql({inputSql:'x',fromSql:'from y',lean:false}),/lean/);
});

test('psql output: JSON lines and tagged lines', () => {
 assert.deepEqual(lastJson('BEGIN\n[{"a":1}]\nCOMMIT\n'),[{a:1}]);
 assert.throws(()=>lastJson('BEGIN\nCOMMIT'));
 assert.deepEqual(taggedJson('f\nstage|{"lean":true}\ncommit|{"counts":{}}\nnoise'),{stage:{lean:true},commit:{counts:{}}});
 assert.deepEqual(taggedJson('moved tours>attraction|{"moved":2}'),{'moved tours>attraction':{moved:2}});
});

test('audit lines: place calls, batch receipts, history and import rows', () => {
 const audit=[];
 const n=collectMutateEach([{input:{action:'update',actionId:'a1',placeId:'p1',lean:true},data:{revision:2,lean:true,audit:{before:{v:1},after:{v:2}}}}],{importer:'t',audit});
 assert.equal(n,1);assert.equal(audit[0].before.v,1);assert.equal(audit[0].after.v,2);assert.equal(audit[0].result.audit,undefined);assert.equal(audit[0].leanApplied,true);
 const lines=batchAuditEntries('t',SYSTEM_ACTOR,'dir_import_commit',{actionId:'c1',batchId:'b1',lean:true},{counts:{accepted:1},lean:true,audit:{
  calls:[{input:{action:'create',actionId:'x',placeId:'p2'},result:{revision:0,lean:true},before:null,after:{name:'A'}}],rows:[{batch_id:'b1',row_no:1,vertical_id:'pharmacy',status:'accepted',reason:null}]}});
 assert.deepEqual(lines.map(l=>l.kind??l.action),['receipt','create','import_row']);
 assert.equal(lines[0].result.audit,undefined,'the receipt does not repeat the audit');
 assert.equal(lines[1].after.name,'A');
 const hist=batchAuditEntries('t',SYSTEM_ACTOR,'dir_import_reclassify',{actionId:'r1'},{moved:1,lean:true,audit:{calls:[{placeId:'p3',ref:'node/1',revision:4,before:{v:'tours'},after:{v:'attraction'}}]}});
 assert.equal(hist[1].kind,'history');assert.equal(hist[1].before.v,'tours');
 assert.deepEqual(rowReport([{vertical_id:'retail',status:'accepted'},{vertical_id:'retail',status:'duplicate',reason:'already_imported'},{vertical_id:'retail',status:'accepted'}]),{'retail accepted':2,'retail duplicate:already_imported':1});
 assert.deepEqual(stripAudit({a:1,audit:{}}),{a:1});
});

test('project tag from the Supabase URL, the pooler user or the direct host', () => {
 assert.equal(projectTag({supabaseUrl:'https://oqheayqqprpciqdvdaqo.supabase.co'}),'oqheayqqprpciqdvdaqo');
 assert.equal(projectTag({pgUser:'postgres.oqheayqqprpciqdvdaqo',pgHost:'aws-0-us-east-1.pooler.supabase.com'}),'oqheayqqprpciqdvdaqo');
 assert.equal(projectTag({pgUser:'postgres',pgHost:'db.oqheayqqprpciqdvdaqo.supabase.co'}),'oqheayqqprpciqdvdaqo');
 assert.equal(projectTag({pgUser:'postgres',pgHost:'127.0.0.1'}),'127-0-0-1');
});

test('saveAudit writes gzip JSONL (mode 600) and nothing when there is no line', async () => {
 const dir=mkdtempSync(join(tmpdir(),'lean-audit-'));
 assert.equal(await saveAudit({audit:[],auditDir:dir},dir,'x',null,'t'),null);
 const info=await saveAudit({audit:[{a:1},{b:2}],auditDir:dir},dir,'oqheayqqprpciqdvdaqo.supabase.co',null,'backfill-contacts');
 assert.match(info.file,/backfill-contacts-oqheayqqprpciqdvdaqo-.*\.jsonl\.gz$/);
 assert.equal(gunzipSync(readFileSync(info.file)).toString(),'{"a":1}\n{"b":2}\n');
});

test('OSM references come from the name provenance, paged by id', async () => {
 const pages=[[{id:1,source_ref:'node/1',place_id:'p1'},{id:2,source_ref:'node/2',place_id:'p2'}],[{id:3,source_ref:'way/3',place_id:'p3'}]];const seen=[];
 const q={select(){return q;},eq(k,v){seen.push([k,v]);return q;},not(){return q;},gt(_k,v){seen.push(['gt',v]);return q;},order(){return q;},limit(){return Promise.resolve({data:pages.shift()??[],error:null});}};
 const refs=await osmPlaceRefs({from(t){seen.push(['from',t]);return q;}},{page:2});
 assert.deepEqual(refs.map(r=>r.source_ref),['node/1','node/2','way/3']);
 assert.deepEqual(seen.filter(s=>s[0]==='from').map(s=>s[1]),['dir_field_provenance','dir_field_provenance']);
 assert.ok(seen.some(s=>s[0]==='field'&&s[1]==='name'));assert.deepEqual(seen.filter(s=>s[0]==='gt').map(s=>s[1]),[0,2]);
});

test('run-test-data: sample mode by default (no new places), --full opts in; audit dir to every step', () => {
 const steps=planSteps({pois:'p.json',areas:'a.json',apply:true,auditDir:'/tmp/a'});
 const [script,args]=steps[0];
 assert.equal(script,'osm-import-sections.mjs');assert.ok(args.includes('--sample'));
 for(const [,a] of steps){assert.ok(a.includes('--apply'));assert.equal(a[a.indexOf('--audit-dir')+1],'/tmp/a');assert.ok(!a.includes('--full-audit'));}
 assert.ok(!planSteps({pois:'p',areas:'a',apply:false,full:true,auditDir:'/d'})[0][1].includes('--sample'));
 assert.ok(planSteps({pois:'p',areas:'a',apply:false,fullAudit:true,auditDir:'/d'}).every(([,a])=>a.includes('--full-audit')&&!a.includes('--apply')));
 const withKey=planSteps({pois:'p',areas:'a',apply:false,auditDir:'/d',env:{X:1},api:new URL('https://oqheayqqprpciqdvdaqo.supabase.co'),serviceKey:'k'});
 assert.deepEqual(withKey.filter(([,,e])=>e.SUPABASE_SERVICE_ROLE_KEY).map(([s])=>s),['osm-reclassify-cleanup.mjs'],'the key goes to one step only');
});

test('run-seed.zsh refuses a directory that already has places', {skip:spawnSync('zsh',['-c','true']).status!==0&&'zsh missing'}, () => {
 const dir=mkdtempSync(join(tmpdir(),'seed-guard-')),fake=join(dir,'psql');
 const run=(places,extra={})=>{
  writeFileSync(fake,`#!/bin/sh\nfor a in "$@"; do case "$a" in *dir_places*) echo ${places}; exit 0;; --version) echo "psql (fake) 16"; exit 0;; esac; done\necho ran-seed\n`);chmodSync(fake,0o755);
  return spawnSync('zsh',['scripts/directory/seed/run-seed.zsh','test'],{encoding:'utf8',env:{...process.env,SEED_DB_URL:'postgresql://postgres:pw@127.0.0.1:54322/postgres',SEED_ALLOW_LOCAL:'1',SEED_PSQL:fake,SEED_SQL_DIR:dir,SEED_LOG_DIR:join(dir,'logs'),...extra}});
 };
 const refused=run(312);assert.equal(refused.status,3,refused.stderr);assert.match(refused.stderr,/ya tiene 312 lugares/);assert.doesNotMatch(refused.stdout,/ran-seed/);
 const empty=run(0);assert.equal(empty.status,0,empty.stderr);assert.match(empty.stdout,/ran-seed/);
 const forced=run(312,{SEED_DIRECTORY_FORCE:'1'});assert.equal(forced.status,0,forced.stderr);assert.match(forced.stdout,/ran-seed/);
});
