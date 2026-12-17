// Run: node --test scripts/asistente/redactar_carta.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {getTool,proponer,applyConfirmed,toolsFor,conServidor,dbFalsa,ctxDe,cliente,visitante} from './_crear-helpers.mjs';

const carta=[
 'Estimado equipo de selección:',
 'Les escribo para postularme al puesto de recepcionista en Hotel Montaña. Tengo tres años de experiencia atendiendo clientes.',
 'En mi trabajo anterior atendí la recepción de una clínica, manejé la agenda y respondí llamadas y correos todos los días.',
 'Me interesa su hotel porque recibe turistas de muchos países y me gustaría aportar mi trato amable y mi inglés intermedio.',
 'Quedo a su disposición para conversar. Muchas gracias por su tiempo.',
 'Saludos cordiales,',
].join('\n\n');
const base={puesto:'Recepcionista',lugar_trabajo:'Hotel Montaña',destinatario:'',carta};

test('redactar_carta: live, signed_in; draft card in first person with optional save',async()=>{
 const t=getTool('redactar_carta');
 assert.equal(t.status,'live');assert.equal(t.auth,'signed_in');assert.equal(t.write,true);assert.equal(typeof t.apply,'function');
 assert.ok(!toolsFor({user:visitante}).some(x=>x.name==='redactar_carta'));
 const db=dbFalsa({userId:'u-cliente'});conServidor({db});
 const r=await proponer('redactar_carta',base,ctxDe(cliente));
 assert.equal(r.kind,'confirm');assert.equal(r.card.confirmLabel,'Guardar carta en Mi panel');
 assert.equal(r.card.title,'Carta de presentación: Recepcionista en Hotel Montaña');
 const texto=r.card.fields.find(x=>x.label==='Carta').value;
 assert.match(texto,/^Les escribo/,'greeting left to the template');assert.doesNotMatch(texto,/Saludos cordiales/);
 assert.equal(texto.split('\n\n').length,4);assert.equal(db.writes.length,0);
});

test('validation: too short asks for more; too long asks to shorten',async()=>{
 assert.equal((await proponer('redactar_carta',{...base,carta:'Quiero el puesto.'},ctxDe(cliente))).kind,'question');
 const largo=await proponer('redactar_carta',{...base,carta:Array(4).fill('x'.repeat(700)).join('\n\n')},ctxDe(cliente));
 assert.equal(largo.kind,'question');assert.match(largo.text,/2200/);
});

test('apply saves a new letter split into the editor parts',async()=>{
 const db=dbFalsa({userId:'u-cliente',tablas:{profiles:{full_name:'Ana Mora'}}});conServidor({db});
 const r=await applyConfirmed({tool:'redactar_carta',input:{...base,destinatario:'Sra. López'}},ctxDe(cliente));
 assert.equal(r.ok,true);assert.match(r.href,/tab=carta$/);
 const w=db.writes[0];
 assert.equal(w.tabla,'cv_documents');assert.equal(w.payload.tipo,'carta');assert.equal(w.payload.titulo,'Recepcionista · Hotel Montaña');
 const c=w.payload.datos.carta;
 assert.match(c.apertura,/^Les escribo/);assert.match(c.porQueEncajo,/clínica/);assert.match(c.porQueLaEmpresa,/hotel/);assert.match(c.cierre,/Muchas gracias/);
 assert.equal(c.puesto,'Recepcionista');assert.equal(c.empresa,'Hotel Montaña');assert.equal(c.destinatario,'Sra. López');
 assert.equal(w.payload.datos.cv.nombre,'Ana Mora');
});
