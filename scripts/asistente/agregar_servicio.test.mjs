// Run: node --test scripts/asistente/agregar_servicio.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {getTool,proponer,applyConfirmed,parseCalls,toolsFor,conServidor,dbFalsa,ctxDe,cliente,pro} from './_crear-helpers.mjs';

const base={servicio:'electricista',precio:'25 mil',unidad:'por_hora',descripcion:'',experiencia:''};

test('agregar_servicio: live, professional only, write with apply',async()=>{
 const t=getTool('agregar_servicio');
 assert.equal(t.status,'live');assert.equal(t.auth,'professional');assert.equal(t.write,true);assert.equal(typeof t.apply,'function');
 assert.equal((await proponer('agregar_servicio',base,ctxDe(cliente))).kind,'answer','client refused');
 assert.equal((await applyConfirmed({tool:'agregar_servicio',input:base},ctxDe(cliente))).ok,false);
});

test('propose: card with catalog service and «Desde» price; saves nothing',async()=>{
 const db=dbFalsa({userId:'u-pro'});conServidor({db});
 const r=await proponer('agregar_servicio',{...base,descripcion:'Instalaciones y revisiones.',experiencia:'5 años'},ctxDe(pro));
 assert.equal(r.kind,'confirm');assert.equal(r.card.confirmLabel,'Guardar servicio');
 const f=Object.fromEntries(r.card.fields.map(x=>[x.label,x.value]));
 assert.equal(f.Servicio,'Electricidad');assert.match(f.Precio,/^Desde ₡25\.000 \/hora/);assert.equal(f.Experiencia,'5 años');
 assert.equal(db.writes.length,0);
 const sin=await proponer('agregar_servicio',{...base,precio:''},ctxDe(pro));
 assert.match(Object.fromEntries(sin.card.fields.map(x=>[x.label,x.value])).Precio,/Consultar precio/);
});

test('validation: unknown service asks; empty service is dropped; bad unit is ignored',async()=>{
 assert.equal((await proponer('agregar_servicio',{...base,servicio:'zxqv'},ctxDe(pro))).kind,'question');
 const offered=toolsFor({user:pro});
 assert.equal(parseCalls({tool_calls:[{name:'agregar_servicio',arguments:{servicio:''}}]},offered).length,0);
 const [c]=parseCalls({tool_calls:[{name:'agregar_servicio',arguments:{servicio:'pintor',unidad:'por_siglo'}}]},offered);
 assert.equal(c.input.unidad,'');
});

test('apply adds the service like the Services editor (professions + services + category_id)',async()=>{
 const db=dbFalsa({userId:'u-pro',tablas:{professionals:{id:'pro-1',professions:['pintura'],services:[{id:'svc_a',name:'Pintura',category:'pintura',priceType:'a_convenir'}]}}});
 const llamadas=conServidor({db});
 const r=await applyConfirmed({tool:'agregar_servicio',input:{...base,experiencia:'3'}},ctxDe(pro));
 assert.equal(r.ok,true);assert.match(r.href,/tab=services$/);assert.equal(llamadas.refrescos,1);
 const w=db.writes[0];
 assert.equal(w.op,'update');assert.deepEqual(w.filtros,[['id','pro-1']]);
 assert.deepEqual(w.payload.professions,['pintura','electricidad']);assert.equal(w.payload.category_id,'pintura');
 const nuevo=w.payload.services.find(s=>s.category==='electricidad');
 assert.equal(nuevo.priceAmount,25000);assert.equal(nuevo.priceType,'por_hora');assert.equal(nuevo.active,true);
 assert.equal(nuevo.years,3);assert.equal(nuevo.startedAt,'2023-12');assert.match(nuevo.id,/^svc_/);
 assert.ok(w.payload.services.some(s=>s.id==='svc_a'),'other services kept');
});

test('apply on an existing service keeps its id, state and price when no price is given',async()=>{
 const db=dbFalsa({userId:'u-pro',tablas:{professionals:{id:'pro-1',professions:['electricidad'],services:[{id:'svc_e',category:'electricidad',priceAmount:30000,priceType:'por_hora',price:'₡30 000/hora',active:false,imageUrl:'x.jpg'}]}}});
 conServidor({db});
 const r=await applyConfirmed({tool:'agregar_servicio',input:{...base,precio:'',descripcion:'Revisiones eléctricas.'}},ctxDe(pro));
 assert.equal(r.ok,true);assert.match(r.text,/actualizamos/);
 const [s]=db.writes[0].payload.services;
 assert.equal(s.id,'svc_e');assert.equal(s.active,false);assert.equal(s.priceAmount,30000);assert.equal(s.imageUrl,'x.jpg');assert.equal(s.description,'Revisiones eléctricas.');
 assert.deepEqual(db.writes[0].payload.professions,['electricidad']);
});
