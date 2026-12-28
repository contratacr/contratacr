// Run: node --test scripts/pro/field-flow.test.mjs
// «Mi negocio» sencillo (2026-12-16): template builder, wa.me number, 6-month review throttle,
// timeline merge/sort, flow «Siguiente paso», simple-mode default and tracking helpers. Pure, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as f from '../../src/lib/pro/field-flow.ts';

test('fillTemplate fills placeholders and drops empty ones cleanly',()=>{
 const text=f.fillTemplate(f.DEFAULT_WHATSAPP_TEMPLATES.quote,{cliente:'Ana',negocio:'Taller Mora',monto:'₡25 000',enlace:'https://contratacr.com/cotizacion/abc12345'});
 assert.equal(text,'Buen día, Ana. Le saluda Taller Mora. Le comparto la cotización por ₡25 000. Quedo atento a cualquier consulta. Puede verla aquí: https://contratacr.com/cotizacion/abc12345');
 assert.equal(f.fillTemplate('Hola {cliente}, gracias.',{}),'Hola, gracias.');
 assert.equal(f.fillTemplate('Enlace: {enlace}',{enlace:'https://x.cr/a'}),'Enlace: https://x.cr/a');
 // Sin enlace, la frase que lo anuncia no queda suelta.
 const sinEnlace=f.fillTemplate(f.DEFAULT_WHATSAPP_TEMPLATES.quote,{cliente:'Ana',negocio:'Taller Mora',monto:'₡25 000'});
 assert.ok(!sinEnlace.includes('Puede verla'));assert.ok(sinEnlace.endsWith('Quedo atento a cualquier consulta.'));
 assert.equal(f.fillTemplate(f.DEFAULT_WHATSAPP_TEMPLATES.receipt,{cliente:'Ana',negocio:'Taller Mora',monto:'₡25 000'}),'Buen día, Ana. Le saluda Taller Mora. Recibimos su pago de ₡25 000. Muchas gracias.');
 assert.equal(f.fillTemplate('{desconocido} {cliente}',{cliente:'Luis'}),'{desconocido} Luis');
 for(const key of f.WHATSAPP_TEMPLATE_KEYS){assert.ok(f.DEFAULT_WHATSAPP_TEMPLATES[key].includes('{negocio}'),key);assert.doesNotMatch(f.DEFAULT_WHATSAPP_TEMPLATES[key],/empresa|\bvos\b|\btú\b/i);}
});

test('resolveTemplates and templatesToStore keep only valid custom text',()=>{
 const t=f.resolveTemplates({quote:'  Mi texto {cliente}  ',on_way:'',nope:'x',review:'a'.repeat(1001)});
 assert.equal(t.quote,'Mi texto {cliente}');
 assert.equal(t.on_way,f.DEFAULT_WHATSAPP_TEMPLATES.on_way);
 assert.equal(t.review,f.DEFAULT_WHATSAPP_TEMPLATES.review);
 assert.deepEqual(f.resolveTemplates(null),f.DEFAULT_WHATSAPP_TEMPLATES);
 assert.deepEqual(f.templatesToStore({quote:f.DEFAULT_WHATSAPP_TEMPLATES.quote,invoice:'Factura {monto}',x:'y'}),{invoice:'Factura {monto}'});
});

test('whatsapp numbers are Costa Rican',()=>{
 assert.equal(f.whatsappNumber('8888-7777'),'50688887777');
 assert.equal(f.whatsappNumber('+506 8888 7777'),'50688887777');
 assert.equal(f.whatsappNumber('00506 8888 7777'),'50688887777');
 assert.equal(f.whatsappNumber('123'),null);
 assert.equal(f.whatsappNumber('+1 305 555 1234'),null);
 assert.equal(f.whatsappNumber(null),null);
 assert.equal(f.whatsappUrl('88887777','Hola, ¿cómo está?'),'https://wa.me/50688887777?text=Hola%2C%20%C2%BFc%C3%B3mo%20est%C3%A1%3F');
 assert.equal(f.whatsappUrl('',''),null);
 assert.equal(f.whatsappLogLine('Hola'),'Mensaje de WhatsApp enviado: Hola');
});

test('review requests at most once every 6 months, month ends included',()=>{
 assert.equal(f.reviewRequestAllowed(null),true);
 assert.equal(f.reviewRequestAllowed('no-date'),true);
 const now=new Date('2026-12-16T12:00:00Z');
 assert.equal(f.reviewRequestAllowed('2026-06-16T12:00:00Z',now),true);
 assert.equal(f.reviewRequestAllowed('2026-06-16T12:00:01Z',now),false);
 assert.equal(f.reviewRequestAllowed('2026-11-01T00:00:00Z',now),false);
 assert.equal(f.addMonths(new Date('2026-08-31T10:00:00Z'),6).toISOString(),'2027-02-28T10:00:00.000Z');
 assert.equal(f.addMonths(new Date('2027-08-31T10:00:00Z'),6).toISOString(),'2028-02-29T10:00:00.000Z');
 assert.equal(f.reviewRequestAllowed('2026-08-31T10:00:00Z',new Date('2027-02-28T09:59:59Z')),false);
 assert.equal(f.reviewRequestAllowed('2026-08-31T10:00:00Z',new Date('2027-02-28T10:00:00Z')),true);
 assert.equal(f.nextReviewDate('2026-01-31T00:00:00Z').toISOString(),'2026-07-31T00:00:00.000Z');
 assert.equal(f.nextReviewDate(null),null);
});

const row=(key,at,kind='work')=>({key,kind,id:key,title:key,status:'',at,total:null,body:null});
test('mergeTimeline sorts newest first, undated last, key as tiebreak, and pages with a cursor',()=>{
 const sources={
  work:[row('work:a','2026-12-10T10:00:00.000000Z'),row('work:b','2026-12-01T10:00:00.000000Z')],
  legacy:[row('legacy:z','','quote'),row('legacy:y','','quote')],
  activity:[row('activity:1','2026-12-10T10:00:00.000000Z','whatsapp'),row('activity:2','2026-12-15T08:00:00.000000Z','whatsapp')],
  invoice:[row('invoice:1','2026-12-05T10:00:00.000000Z','invoice')],
 };
 const all=f.mergeTimeline(sources,50);
 assert.deepEqual(all.items.map(r=>r.key),['activity:2','activity:1','work:a','invoice:1','work:b','legacy:y','legacy:z']);
 assert.equal(all.nextCursor,null);
 const first=f.mergeTimeline(sources,3);
 assert.deepEqual(first.items.map(r=>r.key),['activity:2','activity:1','work:a']);
 assert.deepEqual(first.nextCursor,{at:'2026-12-10T10:00:00.000000Z',key:'work:a'});
 const second=f.mergeTimeline(sources,3,first.nextCursor);
 assert.deepEqual(second.items.map(r=>r.key),['invoice:1','work:b','legacy:y']);
 const third=f.mergeTimeline(sources,3,second.nextCursor);
 assert.deepEqual(third.items.map(r=>r.key),['legacy:z']);
 assert.equal(third.nextCursor,null);
 assert.deepEqual(f.mergeTimeline({a:[row('work:a','1')],b:[row('work:a','1')]},5).items.length,1);
 assert.deepEqual(f.mergeTimeline(null).items,[]);
});

test('flowPosition gives one next step per record',()=>{
 assert.deepEqual(f.flowPosition({record:'request'}),{step:'request',action:'create_quote'});
 assert.deepEqual(f.flowPosition({record:'quote',status:'accepted'}),{step:'quote',action:'create_job'});
 assert.deepEqual(f.flowPosition({record:'quote',status:'draft'}),{step:'quote',action:null});
 assert.deepEqual(f.flowPosition({record:'job',finished:false}),{step:'job',action:'finish_job'});
 assert.deepEqual(f.flowPosition({record:'job',finished:true}),{step:'job',action:'create_invoice'});
 assert.deepEqual(f.flowPosition({record:'job',finished:true,cancelled:true}),{step:'job',action:null});
 assert.deepEqual(f.flowPosition({record:'invoice',balanceCents:5000}),{step:'invoice',action:'record_payment'});
 assert.deepEqual(f.flowPosition({record:'invoice',balanceCents:null}),{step:'invoice',action:'record_payment'});
 assert.deepEqual(f.flowPosition({record:'invoice',balanceCents:0}),{step:'paid',action:'ask_review'});
 assert.equal(f.FLOW_STEPS.length,5);
});

test('simple mode: new accounts ON, existing and internal testers OFF, saved value wins',()=>{
 assert.equal(f.simpleModeDefault({saved:null,internalTester:false,hasWork:false}),true);
 assert.equal(f.simpleModeDefault({saved:null,internalTester:false,hasWork:true}),false);
 assert.equal(f.simpleModeDefault({saved:undefined,internalTester:true,hasWork:false}),false);
 assert.equal(f.simpleModeDefault({saved:true,internalTester:true,hasWork:true}),true);
 assert.equal(f.simpleModeDefault({saved:false,internalTester:false,hasWork:false}),false);
 assert.equal(f.simpleHidesView(true,'takeoffs'),true);
 // First version offered (2026-12-27): quotes, tasks, files, costs, charges and notes stay; what follows leaves the menu of the job.
 for(const view of ['contracts','changes','time','updates','activity'])assert.equal(f.simpleHidesView(true,view),true,view);
 for(const view of ['estimates','tasks','files','costs','invoices','notes'])assert.equal(f.simpleHidesView(true,view),false,view);
 assert.equal(f.simpleHidesView(false,'takeoffs'),false);
});

test('tracking statuses, token and first name',()=>{
 assert.deepEqual(f.resolveTrackingStatuses(null),[...f.DEFAULT_TRACKING_STATUSES]);
 assert.deepEqual(f.resolveTrackingStatuses(['Recibido',' Listo ','Listo','']),['Recibido','Listo']);
 assert.deepEqual(f.resolveTrackingStatuses(['Solo']),[...f.DEFAULT_TRACKING_STATUSES]);
 const s=f.DEFAULT_TRACKING_STATUSES;
 assert.equal(f.trackingOpen(s,'En proceso'),true);assert.equal(f.trackingOpen(s,'Entregado'),false);
 assert.equal(f.trackingReady(s,'Listo para entregar'),true);assert.equal(f.trackingReady(s,'En proceso'),false);
 const token=f.trackingToken(new Uint8Array(32).fill(255));
 assert.match(token,f.TRACKING_TOKEN_PATTERN);assert.equal(token.length,43);
 assert.throws(()=>f.trackingToken(new Uint8Array(16)));
 assert.equal(f.firstName('  María  José Mora '),'María');assert.equal(f.firstName(null),'');
});
