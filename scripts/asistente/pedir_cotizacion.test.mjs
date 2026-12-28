// node --test scripts/asistente/pedir_cotizacion.test.mjs — quote from one professional, and applying to a job.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';
const {applyConfirmed,conServidor,dbFalsa,ctxDe,cliente,visitante}=await import('./_crear-helpers.mjs');
import {conversar,valorDe} from './_flujos.mjs';
const src=new URL('../../src/',import.meta.url).href;
const motor=await import(src+'lib/asistente/flujos/motor.ts'),{getFlujo}=await import(src+'lib/asistente/flujos/registro.ts'),{decidir}=await import(src+'lib/asistente/decidir.ts');
const flujo=getFlujo('pedir_cotizacion'),postular=getFlujo('postularme'),registry={applyConfirmed};
const ficha=(professions=['plomeria'],profile_id='u-otro')=>({id:'pro-9',profile_id,business_name:'Tubos Rojas',category_id:null,professions,profiles:{full_name:'X'}});
const con=(o={},p=ficha())=>conServidor({db:dbFalsa({userId:cliente.id,tablas:{professionals:p}}),ruta:path=>({ok:true,status:200,data:path==='/api/projects'?{id:'p-1',conversationId:'c-1'}:{href:'https://wa.me/50688887777?text=x'}}),...o});
const perfil={profesional:'tubos-rojas'},msg='Quiero una cotización para arreglar una fuga en el baño, para hoy';

test('on a profile «pedir cotización» starts it; elsewhere it does not',()=>{
 const o={pagina:'es',user:null,anterior:null};
 assert.equal(decidir('Pedir una cotización',{...o,slug:'tubos-rojas',path:'/tubos-rojas'}).flujo,'pedir_cotizacion');
 assert.notEqual(decidir('Pedir una cotización',o).flujo,'pedir_cotizacion');
 assert.equal(decidir('quiero postularme',{...o,path:'/empleos/chofer-0a1b2c3d'}).flujo,'postularme');
 assert.notEqual(decidir('quiero postularme',o).flujo,'postularme');
});
test('with an account and in the app: goes to messages',async()=>{
 const ll=con();const c=conversar(motor,flujo,ctxDe(cliente));await c.abre(msg,perfil);await c.dice('omitir');
 assert.equal(c.ultima.kind,'confirm');assert.equal(valorDe(c.ultima,'Para'),'Tubos Rojas');assert.equal(ll.rutas.length,0);
 const r=await c.confirma(registry);assert.equal(r.href,'/mensajes?conversation=c-1');
 const b=ll.rutas[0].body;assert.deepEqual([b.targetProfessionalId,b.categoryId,b.guided,b.guidedAnswers.issue],['pro-9','plomeria',true,'leak']);
});
test('without an account: the message ready for WhatsApp, no sign in',async()=>{
 const ll=con();const c=conversar(motor,flujo,ctxDe(visitante));await c.abre(msg,perfil);
 assert.equal(c.ultima.kind,'confirm');assert.equal(c.ultima.card.pideSesion,undefined);
 const r=await c.confirma(registry);assert.match(r.href,/^https:\/\/wa\.me/);assert.equal(ll.rutas[0].path,'/api/contact/whatsapp-link');assert.match(ll.rutas[0].body.initialMessage,/fuga/i);
});
test('a profile that is no longer available: the reason, and the request goes nowhere else',async()=>{
 for(const quien of [visitante,cliente]){const ll=con({enLaApp:false,ruta:()=>({ok:false,status:404,data:{error:'Este perfil ya no está disponible en ContrataCR.',unavailable:true}})});const c=conversar(motor,flujo,ctxDe(quien));await c.abre(msg,perfil);if(quien===cliente)await c.dice('omitir');
  const r=await c.confirma(registry);assert.equal(r.ok,false);assert.match(r.error,/ya no está disponible/);assert.deepEqual(ll.rutas.map(x=>x.path),['/api/contact/whatsapp-link']);}
});
test('several services are asked; step by step in English; correction and cancel',async()=>{
 con({},ficha(['plomeria','pintura']));const c=conversar(motor,flujo,ctxDe(cliente,{locale:'en'}));await c.abre('get a quote',perfil);
 assert.deepEqual(c.ultima.chips.map(x=>x.label).slice(0,2),['Plumbing','Painting']);
 for(const p of ['Plumbing','A leak or drip','Bathroom','Today','skip','skip']){assert.equal(c.ultima.kind,'question',p);assert.doesNotMatch(c.ultima.text,/[¿ñ]/);await c.dice(p);}
 assert.equal(c.ultima.kind,'confirm');await c.dice('change service to painting');assert.equal(c.ultima.kind,'question');
 assert.equal((await c.dice('cancel')).via,'cancelado');
});
test('own profile, a place without requests and no profile open',async()=>{
 for(const p of [ficha(['plomeria'],cliente.id),ficha(['restaurantes_comida']),null]){con({},p);const c=conversar(motor,flujo,ctxDe(cliente));await c.abre('pedir cotización',p?perfil:{});assert.equal(c.ultima.kind,'answer');}
});

const empleo={id:'0a1b2c3d-0000-4000-8000-000000000000',title:'Chofer',screening_questions:[{id:'q1',tipo:'si_no',texto:'¿Tiene licencia?',obligatoria:true}]};
const conEmpleo=(cvs)=>conServidor({db:dbFalsa({userId:cliente.id,tablas:{job_posts:[empleo],cv_documents:cvs}}),ruta:()=>({ok:true,status:200,data:{conversationId:'c-2'}})});
test('apply to the open job: its questions, the only résumé, and nothing sent before the tap',async()=>{
 const ll=conEmpleo([{id:'cv-1',titulo:'Mi CV'}]);const c=conversar(motor,postular,ctxDe(cliente));await c.abre('quiero postularme',{empleo:'chofer-0a1b2c3d'});
 assert.match(c.ultima.text,/licencia/);await c.dice('Sí');await c.dice('omitir');assert.equal(c.ultima.kind,'confirm');assert.equal(valorDe(c.ultima,'Empleo'),'Chofer');assert.equal(valorDe(c.ultima,'Currículum'),'Mi CV');assert.equal(ll.rutas.length,0);
 const r=await c.confirma(registry);assert.equal(r.ok,true);const b=ll.rutas[0].body;
 assert.deepEqual([b.jobId,b.cvSource,b.cvDocumentId,JSON.parse(b.answers)[0].respuesta],[empleo.id,'builder','cv-1','si']);
 conEmpleo([]);const d=conversar(motor,postular,ctxDe(cliente));await d.abre('quiero postularme',{empleo:'chofer-0a1b2c3d'});assert.equal(d.ultima.kind,'answer');assert.match(d.ultima.href,/\/postular$/);
});
