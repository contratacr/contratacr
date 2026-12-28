// A server failure leaves one row in client_errors, without personal data and without ever adding another error; and a
// role that cannot be read does not take the page down (the layout decides with the factors and the token).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {serverErrorRow,saveServerError}=await import('../../src/lib/errors/server-error.ts');
const {mfaWithoutRole}=await import('../../src/lib/auth/mfa-without-role.ts');
const {onRequestError}=await import('../../src/instrumentation.ts');

test('the row: prefix, digest, route without parameters and nothing personal',()=>{
 const error=Object.assign(new Error('duplicate key (email)=(ana@example.com) for "Ana Solís", phone +506 8888-1234, id 3f2b1c4d-1111-2222-3333-444455556666'),{digest:'872398073'});
 const row=serverErrorRow(error,'/[locale]/dashboard/profesional?tab=pro_clients&q=Ana','production');
 assert.equal(row.origen,'boundary');assert.equal(row.pathname,'/[locale]/dashboard/profesional');
 assert.match(row.message,/^servidor: duplicate key/);assert.match(row.stack,/^digest:872398073/);
 for(const personal of ['ana@example.com','Ana Solís','8888','3f2b1c4d','q=Ana'])assert.ok(!JSON.stringify(row).includes(personal),personal);
 assert.equal(serverErrorRow({message:'canceling statement due to statement timeout',code:'57014'},'').message,'servidor: canceling statement due to statement timeout (57014)');
});

test('saving never throws, and one failure is written once a minute',async()=>{
 const rows=[];
 await saveServerError(new Error('uno'),'/a',async row=>{rows.push(row);},null,1000);
 await saveServerError(new Error('uno'),'/a',async row=>{rows.push(row);},null,2000);
 assert.equal(rows.length,1);
 await saveServerError(new Error('uno'),'/a',async row=>{rows.push(row);},null,62000);
 assert.equal(rows.length,2);
 await assert.doesNotReject(saveServerError(new Error('dos'),'/a',async()=>{throw new Error('base caída');},null,63000));
 await assert.doesNotReject(saveServerError(null,'/a',()=>{throw new Error('x');},null,64000));
});

test('the hook of Next never throws, whatever it receives or cannot load',async()=>{
 const before=process.env.NEXT_RUNTIME;
 try{for(const runtime of [undefined,'nodejs','edge']){if(runtime)process.env.NEXT_RUNTIME=runtime;else delete process.env.NEXT_RUNTIME;
  await assert.doesNotReject(onRequestError(undefined,{},undefined));await assert.doesNotReject(onRequestError(new Error('x'),{},{routePath:'/x'}));}}
 finally{if(before)process.env.NEXT_RUNTIME=before;else delete process.env.NEXT_RUNTIME;}
});

test('without the role: factors and token decide the second factor, never as administrator',()=>{
 const factors=[{factor_type:'totp',status:'verified'}];
 assert.deepEqual(mfaWithoutRole({id:'u'},null),{userId:'u',authenticated:true,isAdmin:false,enrolled:false,required:false});
 assert.equal(mfaWithoutRole({id:'u',factors},'aal1').required,true);
 assert.equal(mfaWithoutRole({id:'u',factors},'aal2').required,false);
 assert.equal(mfaWithoutRole(null,'aal2').authenticated,false);
});

test('the layout of every page reads the second factor through the safe door',()=>{
 const layout=readFileSync(new URL('../../src/app/[locale]/layout.tsx',import.meta.url),'utf8');
 assert.ok(layout.includes('await pageSessionMfa()'));assert.ok(!layout.includes('await getSessionMfa()'));
});
