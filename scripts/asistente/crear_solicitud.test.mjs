// Run: node --test scripts/asistente/crear_solicitud.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {getTool,proponer,applyConfirmed,parseCalls,toolsFor,conServidor,ctxDe,cliente,visitante} from './_crear-helpers.mjs';

const base={servicio:'fontanero',lugar:'Heredia',detalle:'hay una fuga debajo del fregadero',fecha:'',urgencia:'',presupuesto:''};

test('crear_solicitud: live, signed_in, write with apply',()=>{
 const t=getTool('crear_solicitud');
 assert.equal(t.status,'live');assert.equal(t.auth,'signed_in');assert.equal(t.write,true);assert.equal(typeof t.apply,'function');
 assert.ok(!toolsFor({user:visitante}).some(x=>x.name==='crear_solicitud'),'not offered to visitors');
});

test('propose returns a «Confirmar» card with service, place, description, date and budget, and never saves',async()=>{
 const llamadas=conServidor();
 const r=await proponer('crear_solicitud',{...base,fecha:'2026-12-18',presupuesto:'50 mil'},ctxDe(cliente));
 assert.equal(r.kind,'confirm');
 assert.equal(r.card.tool,'crear_solicitud');assert.equal(r.card.confirmLabel,'Publicar solicitud');
 const f=Object.fromEntries(r.card.fields.map(x=>[x.label,x.value]));
 assert.equal(f.Servicio,'Plomería');assert.equal(f.Lugar,'Heredia');
 assert.match(f['Descripción'],/^Hay una fuga debajo del fregadero\. Para el 18\/12\/2026\. Presupuesto: ₡50 000\.$/);
 assert.equal(f['Cuándo'],'Para el 18/12/2026');assert.equal(f.Presupuesto,'₡50 000');
 assert.deepEqual(r.card.input.servicio,'fontanero');
 assert.equal(llamadas.rutas.length,0,'propose never calls the publish route');
});

test('canton wins over province; urgency without date',async()=>{
 conServidor();
 const r=await proponer('crear_solicitud',{...base,lugar:'Escazú, San José',urgencia:'urgente'},ctxDe(cliente));
 const f=Object.fromEntries(r.card.fields.map(x=>[x.label,x.value]));
 assert.match(f.Lugar,/^Escazú/);assert.equal(f['Cuándo'],'Urgente');
});

test('validation: asks one question for missing or unknown data',async()=>{
 conServidor();
 assert.equal((await proponer('crear_solicitud',{...base,lugar:''},ctxDe(cliente))).kind,'question');
 assert.match((await proponer('crear_solicitud',{...base,lugar:'Narnia'},ctxDe(cliente))).text,/Narnia/);
 assert.equal((await proponer('crear_solicitud',{...base,detalle:''},ctxDe(cliente))).kind,'question');
 assert.equal((await proponer('crear_solicitud',{...base,servicio:'zxqv'},ctxDe(cliente))).kind,'question');
 const largo=await proponer('crear_solicitud',{...base,detalle:'a'.repeat(320)},ctxDe(cliente));
 assert.equal(largo.kind,'question');assert.match(largo.text,/300/);
 const pasada=await proponer('crear_solicitud',{...base,fecha:'2026-12-01'},ctxDe(cliente));
 assert.ok(!pasada.card.fields.some(x=>x.label==='Cuándo'),'past date ignored');
 assert.equal(parseCalls({tool_calls:[{name:'crear_solicitud',arguments:{servicio:''}}]},toolsFor({user:cliente})).length,0,'empty service dropped');
});

test('a visitor gets «no disponible», never a card',async()=>{
 const r=await proponer('crear_solicitud',base,ctxDe(visitante));
 assert.equal(r.kind,'answer');
 assert.equal((await applyConfirmed({tool:'crear_solicitud',input:base},ctxDe(visitante))).ok,false);
});

test('apply publishes through POST /api/projects with the resolved ids',async()=>{
 const llamadas=conServidor({ruta:()=>({ok:true,status:200,data:{id:'p-1',success:true}})});
 const r=await applyConfirmed({tool:'crear_solicitud',input:{...base,presupuesto:'₡75.000',urgencia:'esta_semana'}},ctxDe(cliente));
 assert.equal(r.ok,true);assert.match(r.href,/tab=sent_projects&project=p-1$/);
 assert.equal(llamadas.rutas[0].path,'/api/projects');
 const b=llamadas.rutas[0].body;
 assert.equal(b.categoryId,'plomeria');assert.equal(b.provinciaId,'he');assert.equal(b.cantonId,null);
 assert.equal(b.budgetMax,75000);assert.equal(b.timeline,'esta_semana');assert.match(b.description,/Esta semana\. Presupuesto: ₡75 000\.$/);
});

test('apply passes the route error through (missing WhatsApp or ID)',async()=>{
 conServidor({ruta:()=>({ok:false,status:400,data:{error:'Necesitamos su WhatsApp para que le puedan responder.'}})});
 const r=await applyConfirmed({tool:'crear_solicitud',input:base},ctxDe(cliente));
 assert.equal(r.ok,false);assert.match(r.error,/WhatsApp/);
 const malo=await applyConfirmed({tool:'crear_solicitud',input:{...base,lugar:''}},ctxDe(cliente));
 assert.equal(malo.ok,false,'apply re-validates the card');
});

test('montos: amounts as people say them, never guessed',async()=>{
 const {comun}=await import('./_crear-helpers.mjs');
 assert.deepEqual(comun.montos('50 mil'),[50000]);assert.deepEqual(comun.montos('₡75.000'),[75000]);
 assert.deepEqual(comun.montos('300 a 400 mil'),[300000,400000]);assert.deepEqual(comun.montos('1,5 millones'),[1500000]);
 assert.deepEqual(comun.montos('medio millón'),[500000]);assert.deepEqual(comun.montos('25k'),[25000]);
 assert.deepEqual(comun.montos('3 cuartos por 50 mil'),[50000],'«3» is not an amount (only ranges share the unit)');
 assert.deepEqual(comun.montos('lo que cobre'),[]);
});
