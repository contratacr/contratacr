// Run: node --test scripts/asistente/configurar_perfil.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {getTool,proponer,applyConfirmed,parseCalls,toolsFor,conServidor,dbFalsa,ctxDe,cliente,pro} from './_crear-helpers.mjs';

const bio='Soy electricista residencial en Heredia. Hago instalaciones, cambios de breakers y revisiones de cortos.';

test('configurar_perfil: live, professional only, write with apply',async()=>{
 const t=getTool('configurar_perfil');
 assert.equal(t.status,'live');assert.equal(t.auth,'professional');assert.equal(t.write,true);assert.equal(typeof t.apply,'function');
 assert.ok(!toolsFor({user:cliente}).some(x=>x.name==='configurar_perfil'));
 assert.equal((await proponer('configurar_perfil',{tema:'descripcion',contenido:bio},ctxDe(cliente))).kind,'answer','client refused');
});

test('descripcion: card shows the full text and saves nothing',async()=>{
 const db=dbFalsa({userId:'u-pro'});conServidor({db});
 const r=await proponer('configurar_perfil',{tema:'descripcion',contenido:bio},ctxDe(pro));
 assert.equal(r.kind,'confirm');assert.equal(r.card.confirmLabel,'Guardar descripción');
 assert.equal(r.card.fields[0].value,bio,'never truncated');assert.deepEqual(r.card.input,{tema:'descripcion',contenido:bio});
 assert.equal(db.writes.length,0);
});

test('validation: too short or too long asks; other topics link to their editor',async()=>{
 assert.equal((await proponer('configurar_perfil',{tema:'descripcion',contenido:'hola'},ctxDe(pro))).kind,'question');
 const largo=await proponer('configurar_perfil',{tema:'descripcion',contenido:'x'.repeat(801)},ctxDe(pro));
 assert.equal(largo.kind,'question');assert.match(largo.text,/800/);
 const horario=await proponer('configurar_perfil',{tema:'horario',contenido:'lunes a viernes 8 a 5'},ctxDe(pro));
 assert.equal(horario.kind,'answer');assert.match(horario.href,/tab=profile&mode=offer&focus=hours$/);
 assert.match((await proponer('configurar_perfil',{tema:'zonas',contenido:''},ctxDe(pro))).href,/focus=location$/);
 assert.match((await proponer('configurar_perfil',{tema:'fotos',contenido:''},ctxDe(pro))).href,/tab=photos$/);
 assert.match((await proponer('configurar_perfil',{tema:'verificar_cedula',contenido:''},ctxDe(pro))).href,/focus=verification$/);
 assert.equal(parseCalls({tool_calls:[{name:'configurar_perfil',arguments:{tema:'precio'}}]},toolsFor({user:pro})).length,0);
 assert.equal((await applyConfirmed({tool:'configurar_perfil',input:{tema:'horario',contenido:'x'}},ctxDe(pro))).ok,false,'link topics never write');
});

test('apply updates only the own professionals row (bio / business_name)',async()=>{
 const db=dbFalsa({userId:'u-pro',tablas:{professionals:{id:'pro-1'}}});const llamadas=conServidor({db});
 const r=await applyConfirmed({tool:'configurar_perfil',input:{tema:'descripcion',contenido:bio}},ctxDe(pro));
 assert.equal(r.ok,true);
 assert.deepEqual(db.writes,[{tabla:'professionals',op:'update',payload:{bio},filtros:[['id','pro-1']]}]);
 assert.equal(llamadas.refrescos,1);
 const n=await applyConfirmed({tool:'configurar_perfil',input:{tema:'nombre_negocio',contenido:'  Electro  Rápido '}},ctxDe(pro));
 assert.equal(n.ok,true);assert.deepEqual(db.writes[1].payload,{business_name:'Electro Rápido'});
});

test('apply refuses another session or a missing profile',async()=>{
 conServidor({db:dbFalsa({userId:'otra-cuenta',tablas:{professionals:{id:'pro-1'}}})});
 assert.equal((await applyConfirmed({tool:'configurar_perfil',input:{tema:'descripcion',contenido:bio}},ctxDe(pro))).ok,false);
 conServidor({db:dbFalsa({userId:'u-pro'})});
 assert.equal((await applyConfirmed({tool:'configurar_perfil',input:{tema:'descripcion',contenido:bio}},ctxDe(pro))).ok,false);
});
