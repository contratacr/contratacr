// Run: node --test scripts/pro/admin-gate.test.mjs
// Pro «admins only» gate (owner 2026-12-14). Pure unit tests, no network: access-mode defaults (fail closed in production),
// the admin decision (role admin + not disabled + TOTP session, like getAdminAccess) and the exempt paths.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {registerHooks} from 'node:module';

const root=fileURLToPath(new URL('../../',import.meta.url));
// Each flag is a module constant: evaluate enabled.ts in a fresh process per environment.
function flags(env){
 const code=`import('${root}src/lib/pro/enabled.ts').then(m=>console.log(JSON.stringify({on:m.PRO_ENABLED,mode:m.PRO_ACCESS_MODE,adminsOnly:m.PRO_ADMINS_ONLY,pub:m.PRO_PUBLIC_ENABLED})))`;
 const clean=Object.fromEntries(Object.entries(process.env).filter(([k])=>!['PRO_ENABLED','PRO_ACCESS','NODE_ENV'].includes(k)));
 const r=spawnSync(process.execPath,['--input-type=module','-e',code],{encoding:'utf8',env:{...clean,...env}});
 assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);
}

test('access mode: production build without PRO_ACCESS is admins only (fail closed)',()=>{
 assert.deepEqual(flags({PRO_ENABLED:'true',NODE_ENV:'production'}),{on:true,mode:'admins',adminsOnly:true,pub:false});
});
test('access mode: test Worker sets PRO_ACCESS=all and keeps Pro open as today',()=>{
 assert.deepEqual(flags({PRO_ENABLED:'true',PRO_ACCESS:'all',NODE_ENV:'production'}),{on:true,mode:'all',adminsOnly:false,pub:true});
});
test('access mode: explicit admins on test, unset in development, Pro off',()=>{
 assert.equal(flags({PRO_ENABLED:'true',PRO_ACCESS:'admins',NODE_ENV:'production'}).adminsOnly,true);
 assert.deepEqual(flags({NODE_ENV:'development'}),{on:true,mode:'all',adminsOnly:false,pub:true});
 assert.deepEqual(flags({PRO_ENABLED:'false',NODE_ENV:'production'}),{on:false,mode:'admins',adminsOnly:false,pub:false});
 assert.equal(flags({PRO_ENABLED:'true',PRO_ACCESS:'everyone',NODE_ENV:'production'}).mode,'admins','unknown value fails closed');
});

const src=new URL('../../src/',import.meta.url).href;
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith('@/'))return next(src+spec.slice(2)+(/\.[a-z]+$/i.test(spec)?'':'.ts'),ctx);
 return next(spec,ctx);
}});
const {adminGateAllows}=await import(`${root}src/lib/pro/admin-gate.ts`);
const {isProAdminGateExempt,isProOnlyPath}=await import(`${root}src/lib/pro/enabled.ts`);
const now=1_800_000_000;
const mfa={aal:'aal2',amr:[{method:'totp',timestamp:now-60}]};
const sub='0b9c7d6e-1f2a-4b3c-8d4e-5f6a7b8c9d0e';

test('admin decision: only a verified admin with a TOTP session passes',()=>{
 assert.equal(adminGateAllows({sub,claims:mfa,profile:{role:'admin',is_disabled:false}},now),true);
 assert.equal(adminGateAllows({sub,claims:mfa,profile:{role:'professional',is_disabled:false}},now),false,'not admin');
 assert.equal(adminGateAllows({sub,claims:mfa,profile:{role:'admin',is_disabled:true}},now),false,'disabled admin');
 assert.equal(adminGateAllows({sub,claims:{aal:'aal1',amr:[{method:'password',timestamp:now}]},profile:{role:'admin'}},now),false,'no second factor');
 assert.equal(adminGateAllows({sub:null,claims:null,profile:null},now),false,'signed out');
 assert.equal(adminGateAllows({sub,claims:mfa,profile:null},now),false,'no profile row');
});

test('exempt paths: only signed webhooks and the e-mail unsubscribe',()=>{
 for(const p of ['/api/pro/integrations/webhooks/tilopay','/api/pro/integrations/webhooks/esign','/api/pro/marketing-unsubscribe','/api/pro/marketing-unsubscribe/one-click','/baja-pro'])
  assert.equal(isProAdminGateExempt(p),true,p);
 for(const p of ['/dashboard/pro','/dashboard/pro/trabajo/x','/api/pro/access','/api/pro/workspace','/api/pro/integrations','/api/pro/marketing','/pagar','/sitio/x','/dashboard/mi-proyecto/1'])
  {assert.equal(isProAdminGateExempt(p),false,p);assert.equal(isProOnlyPath(p),true,p);}
 // /herramientas is a public page with free tools (owner 2026-12-16): not Pro-only, it hides its Pro bits itself.
 assert.equal(isProOnlyPath('/herramientas'),false);
});
