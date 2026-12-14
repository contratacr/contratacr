// Run: node --test scripts/pro/demo/target.test.mjs
// Target mode of the Pro demo seed (2026-12-14). Offline: production refusal, id namespacing, run diff and record merge.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('./seed-pro-demo.mjs',import.meta.url));
const run=(args,env)=>spawnSync(process.execPath,[script,...args],{encoding:'utf8',env:{PATH:process.env.PATH,...env}});

test('production is refused, by target name and by project ref',()=>{
 let r=run(['production','--target-email-env','PRO_DEMO_TARGET_EMAIL','--apply'],{PRO_DEMO_TARGET_EMAIL:'someone@example.com'});
 assert.equal(r.status,2);assert.match(r.stderr,/production is refused/);
 r=run(['test','--target-email-env','PRO_DEMO_TARGET_EMAIL'],{NEXT_PUBLIC_SUPABASE_URL:'https://kskueodxaksxvjrysouw.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'x',TARGET_ENV:'test',PRO_DEMO_TARGET_EMAIL:'someone@example.com'});
 assert.equal(r.status,2);assert.match(r.stderr,/production project/);
 r=run(['test','--remove','--apply','--target-email-env','PRO_DEMO_TARGET_EMAIL'],{NEXT_PUBLIC_SUPABASE_URL:'https://oqheayqqprpciqdvdaqo.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'x',TARGET_ENV:'test'});
 assert.equal(r.status,2);assert.match(r.stderr,/not both/);
 assert.doesNotMatch(r.stdout+r.stderr,/someone@example\.com/,'the e-mail is never printed');
});

test('target ids are namespaced per account and never equal the demo ids',async()=>{
 // A fresh copy of lib.mjs per case (module state): same file, different query string.
 const fresh=tag=>import(`./lib.mjs${String.fromCharCode(63)}${tag}`);
 const lib=await fresh('demo');
 const demo=[lib.uuid('core:x'),lib.tid('p1')];
 assert.equal(demo[1],'ejemplo-p1');
 const a=await fresh('a'),b=await fresh('b');
 a.configureTarget({ownerId:'00000000-0000-4000-8000-00000000000a',ownerEmail:'a@example.com',ownerName:'Ana Pérez'});
 b.configureTarget({ownerId:'00000000-0000-4000-8000-00000000000b',ownerEmail:'b@example.com',ownerName:'Beto Mora'});
 const ia=[a.uuid('core:x'),a.tid('p1')],ib=[b.uuid('core:x'),b.tid('p1')];
 for(const v of ia)assert.ok(!demo.includes(v)&&!ib.includes(v));
 assert.deepEqual(ia,[a.uuid('core:x'),a.tid('p1')],'stable across calls');
 assert.equal(a.DEMO_NAME,'ContrataCR');assert.ok(a.RECORDED.uuids.has(ia[0])&&a.RECORDED.tids.has(ia[1]));
 assert.ok(a.ACCOUNTS.filter(x=>x.kind!=='owner').every(x=>x.email.endsWith('@contratacr.test')&&!x.email.includes('.demo@')));
 assert.equal(a.ACCOUNTS.find(x=>x.kind==='owner').existing,true);
});

test('run diff records only rows that appeared; merge is a union',async()=>{
 const {snapshotDiff,mergeManifest,emptyManifest}=await import('./target.mjs');
 const tables={pro_a:{col:'owner_id',by:'owner',key:'id'},pro_s:{col:'user_id',by:'owner',key:null,sig:'revision'},pro_t:{col:'user_id',by:'owner',key:null},pro_w:{col:'owner_id',by:'owner',key:null,work:true},pro_workspaces:{col:'user_id',by:'owner',key:null}};
 const before={pro_a:{keys:new Set(['own1']),count:1},pro_s:{keys:null,count:0},pro_t:{keys:null,count:1},pro_w:{keys:null,count:0},pro_workspaces:{keys:null,count:0}};
 const after={pro_a:{keys:new Set(['own1','new1']),count:2},pro_s:{keys:null,count:1},pro_t:{keys:null,count:1},pro_w:{keys:null,count:1},pro_workspaces:{keys:null,count:1}};
 const d=snapshotDiff(before,after,tables);
 assert.deepEqual(d.rows,{pro_a:{col:'owner_id',by:'owner',key:'id',ids:['new1']}});
 assert.deepEqual(d.singletons,[{table:'pro_s',col:'user_id',by:'owner',sig:'revision'}],'existing settings, project-keyed rows and the workspace are never recorded as settings');
 const m=mergeManifest(mergeManifest(emptyManifest('o','s'),{...d,uuids:['u1'],tids:[],accounts:[],availability:[],uploads:[]}),{rows:{pro_a:{col:'owner_id',by:'owner',key:'id',ids:['new1','new2']}},uuids:['u1','u2'],singletons:[{table:'pro_s',col:'user_id',by:'owner',sig:'revision',seen:'[9]'}],uploads:[{bucket:'b',path:'p'}]});
 assert.deepEqual(m.rows.pro_a.ids,['new1','new2']);assert.equal(m.singletons.length,1);assert.equal(m.singletons[0].seen,undefined,'first signature wins');assert.deepEqual(m.uuids,['u1','u2']);assert.equal(m.uploads.length,1);
});
