// Run: node --test scripts/pro/quote-contact-client.test.mjs
// Quotes sent to a contact without a saved Pro client can be scheduled: src/lib/pro/quote-contact-client.ts decides
// which client the quote links to (reuse by id, e-mail or phone; otherwise a new one with a stable id). Pure, no DB.
import test from 'node:test';
import assert from 'node:assert/strict';
import {quoteClientPlan,quoteClientId,quoteEmail,quotePhoneKey} from '../../src/lib/pro/quote-contact-client.ts';

const q={id:'11111111-1111-4111-8111-111111111111',client_name:'  Ana   Pérez ',client_phone:'+506 8888-1234',client_email:'Ana@Example.COM'};

test('creates a client from the quote contact with a stable id', () => {
 const plan=quoteClientPlan(q,[]);
 assert.deepEqual(plan,{clientId:'quote-'+q.id,create:{id:'quote-'+q.id,name:'Ana Pérez',email:'ana@example.com',phone:'+506 8888-1234',notes:'',archived:false}});
 assert.equal(quoteClientPlan(q,[]).clientId,plan.clientId,'same id on retry');
});

test('a quote of a ContrataCR user uses the same id as their appointment requests', () => {
 assert.equal(quoteClientId({...q,client_id:'u1'}),'reservation-u1');
 assert.deepEqual(quoteClientPlan({...q,client_id:'u1'},[{id:'reservation-u1',email:'',phone:'',archived:false}]),{clientId:'reservation-u1',create:null});
});

test('reuses an active client with the same e-mail or phone; never an archived one', () => {
 assert.deepEqual(quoteClientPlan(q,[{id:'c1',email:'ana@example.com',phone:'',archived:false}]),{clientId:'c1',create:null});
 assert.deepEqual(quoteClientPlan(q,[{id:'c2',email:'',phone:'88881234',archived:false}]),{clientId:'c2',create:null});
 assert.equal(quoteClientPlan(q,[{id:'c3',email:'ana@example.com',phone:'',archived:true}]).create?.id,'quote-'+q.id);
});

test('an archived client with the quote id is reported, not recreated', () => {
 assert.deepEqual(quoteClientPlan(q,[{id:'quote-'+q.id,email:'',phone:'',archived:true}]),{error:'archived'});
});

test('missing or invalid contact data still gives a valid client', () => {
 const plan=quoteClientPlan({id:'x'},[]);
 assert.deepEqual(plan.create,{id:'quote-x',name:'Cliente',email:'',phone:'',notes:'',archived:false});
 assert.equal(quoteEmail('no es correo'),'');assert.equal(quotePhoneKey('123'),'');assert.equal(quotePhoneKey('(506) 2222-3333'),'22223333');
 assert.equal(quoteClientPlan({id:'y',client_phone:'1234'},[{id:'c',email:'',phone:'1234',archived:false}]).clientId,'quote-y','short numbers never match');
});
