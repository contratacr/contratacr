// Run: node --test scripts/asistente/publicar_empleo.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {getTool,proponer,applyConfirmed,parseCalls,toolsFor,conServidor,dbFalsa,ctxDe,cliente,pro,visitante} from './_crear-helpers.mjs';

const detalle='Atender mesas y caja en una soda familiar. Horario de lunes a sábado de 7 a 3. Se pide experiencia en servicio al cliente.';
const base={puesto:'Salonera',lugar:'Grecia',detalle,jornada:'',modalidad:'',salario:'350 mil',periodo:'',contratante:'Soda La Esquina',whatsapp:'8888-1234'};

test('publicar_empleo: live, signed_in, write with apply',()=>{
 const t=getTool('publicar_empleo');
 assert.equal(t.status,'live');assert.equal(t.auth,'signed_in');assert.equal(t.write,true);assert.equal(typeof t.apply,'function');
 assert.ok(!toolsFor({user:visitante}).some(x=>x.name==='publicar_empleo'));
});

test('client: the card says it goes to admin review (pending_review) and saves nothing',async()=>{
 const llamadas=conServidor();
 const r=await proponer('publicar_empleo',base,ctxDe(cliente));
 assert.equal(r.kind,'confirm');assert.equal(r.card.confirmLabel,'Enviar a revisión');
 const f=Object.fromEntries(r.card.fields.map(x=>[x.label,x.value]));
 assert.match(f['Al confirmar'],/revisión.*aprueba/);
 assert.equal(f.Publica,'Soda La Esquina');assert.equal(f['WhatsApp de contacto'],'88881234');
 assert.match(f.Lugar,/^Grecia, Alajuela \(Presencial\)$/);assert.equal(f.Jornada,'Tiempo completo');assert.equal(f.Salario,'₡350 000 por mes');
 assert.equal(f['Descripción'],detalle);assert.equal(llamadas.rutas.length,0);
});

test('professional: published right away, no contact fields',async()=>{
 conServidor();
 const r=await proponer('publicar_empleo',{...base,contratante:'',whatsapp:'',salario:'300 a 400 mil',modalidad:'remote',lugar:''},ctxDe(pro));
 assert.equal(r.card.confirmLabel,'Publicar empleo');
 const f=Object.fromEntries(r.card.fields.map(x=>[x.label,x.value]));
 assert.equal(f.Publica,undefined);assert.equal(f.Lugar,'Remoto');assert.equal(f.Salario,'₡300 000 a ₡400 000 por mes');
 assert.match(f['Al confirmar'],/de inmediato/);
});

test('validation: short description, missing place, client without contact',async()=>{
 conServidor();
 assert.equal((await proponer('publicar_empleo',{...base,detalle:'Salonera.'},ctxDe(cliente))).kind,'question');
 assert.equal((await proponer('publicar_empleo',{...base,lugar:''},ctxDe(cliente))).kind,'question');
 assert.match((await proponer('publicar_empleo',{...base,contratante:''},ctxDe(cliente))).text,/nombre de quién/);
 assert.match((await proponer('publicar_empleo',{...base,whatsapp:'123'},ctxDe(cliente))).text,/WhatsApp/);
 const [c]=parseCalls({tool_calls:[{name:'publicar_empleo',arguments:{puesto:'Chofer',jornada:'siempre'}}]},toolsFor({user:cliente}));
 assert.equal(c.input.jornada,'','unknown enum ignored');
 assert.equal(parseCalls({tool_calls:[{name:'publicar_empleo',arguments:{puesto:''}}]},toolsFor({user:cliente})).length,0);
});

test('apply (client): POST /api/jobs/posts without employer_id; review message',async()=>{
 const llamadas=conServidor({ruta:()=>({ok:true,status:200,data:{id:'j-1',status:'pending_review',enRevision:true}})});
 const r=await applyConfirmed({tool:'publicar_empleo',input:base},ctxDe(cliente));
 assert.equal(r.ok,true);assert.match(r.text,/revisión/);assert.equal(r.href,'/empleos/mis-empleos');
 const b=llamadas.rutas[0].body;
 assert.equal(llamadas.rutas[0].path,'/api/jobs/posts');assert.equal(b.employer_id,undefined);
 assert.equal(b.employer_name,'Soda La Esquina');assert.equal(b.contact_whatsapp,'88881234');
 assert.equal(b.employment_type,'full_time');assert.equal(b.workplace_type,'onsite');assert.equal(b.salary_min,350000);assert.equal(b.salary_period,'monthly');
 assert.equal(b.openings,1);assert.equal(b.currency,'CRC');assert.equal(b.status,'published','the route turns a client post into pending_review');
});

test('apply (professional): sends its own employer_id; route errors pass through',async()=>{
 const db=dbFalsa({userId:'u-pro',tablas:{professionals:{id:'pro-1'}}});
 const llamadas=conServidor({db,ruta:()=>({ok:true,status:200,data:{id:'j-2',status:'published',enRevision:false}})});
 const r=await applyConfirmed({tool:'publicar_empleo',input:base},ctxDe(pro));
 assert.equal(r.ok,true);assert.equal(r.href,'/empleos/j-2');assert.equal(llamadas.rutas[0].body.employer_id,'pro-1');
 assert.equal(llamadas.rutas[0].body.employer_name,undefined);
 conServidor({ruta:()=>({ok:false,status:400,data:{error:'Revise la información del empleo e inténtelo nuevamente.'}})});
 const e=await applyConfirmed({tool:'publicar_empleo',input:base},ctxDe(cliente));
 assert.equal(e.ok,false);assert.match(e.error,/Revise la información/);
});
