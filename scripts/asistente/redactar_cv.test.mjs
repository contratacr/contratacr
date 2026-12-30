// Run: node --test scripts/asistente/redactar_cv.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {getTool,proponer,applyConfirmed,toolsFor,conServidor,dbFalsa,ctxDe,cliente,visitante} from './_crear-helpers.mjs';

const base={
 titular:'Electricista residencial',
 resumen:'Soy electricista con experiencia en instalaciones residenciales. Trabajo con orden y cumplo los plazos.',
 experiencia:'Electricista | Electro Rápido | 2020 - Actualidad | Hice instalaciones en casas y locales.\nAyudante | Constructora Vargas | 2018 - 2020',
 educacion:'Técnico en electricidad | INA | 2017',
 habilidades:'Instalaciones eléctricas, lectura de planos, atención al cliente',
 idiomas:'Español nativo, inglés básico',
};

test('redactar_cv: live, signed_in; propose is a draft card with optional save',async()=>{
 const t=getTool('redactar_cv');
 assert.equal(t.status,'live');assert.equal(t.auth,'signed_in');assert.equal(t.write,true);assert.equal(typeof t.apply,'function');
 assert.ok(!toolsFor({user:visitante}).some(x=>x.name==='redactar_cv'));
 const db=dbFalsa({userId:'u-cliente'});conServidor({db});
 const r=await proponer('redactar_cv',base,ctxDe(cliente));
 assert.equal(r.kind,'confirm');assert.equal(r.card.confirmLabel,'Guardar en mi currículum');
 const f=Object.fromEntries(r.card.fields.map(x=>[x.label,x.value]));
 assert.equal(f.Perfil,base.resumen,'first person text kept whole');
 assert.match(f.Experiencia,/^Electricista — Electro Rápido \(2020 - Actualidad\)\nHice instalaciones/);
 assert.match(f['Educación'],/INA/);assert.equal(f.Habilidades,'Instalaciones eléctricas, lectura de planos, atención al cliente');
 assert.equal(db.writes.length,0,'propose never saves');
});

test('validation: nothing to write asks for the data; empty sections are left out',async()=>{
 assert.equal((await proponer('redactar_cv',{titular:'',resumen:'',experiencia:'',educacion:'',habilidades:'',idiomas:''},ctxDe(cliente))).kind,'question');
 const solo=await proponer('redactar_cv',{titular:'',resumen:base.resumen,experiencia:'',educacion:'',habilidades:'',idiomas:''},ctxDe(cliente));
 assert.deepEqual(solo.card.fields.map(x=>x.label),['Perfil','Antes de usarlo']);
});

test('apply saves a new CV in cv_documents with the editor shape {cv, carta}',async()=>{
 const db=dbFalsa({userId:'u-cliente',email:'ana@example.com',tablas:{profiles:{full_name:'Ana Mora'}}});conServidor({db});
 const r=await applyConfirmed({tool:'redactar_cv',input:base},ctxDe(cliente));
 assert.equal(r.ok,true);assert.match(r.href,/tab=cv$/);
 const w=db.writes[0];
 assert.equal(w.tabla,'cv_documents');assert.equal(w.op,'insert');assert.equal(w.payload.tipo,'cv');
 assert.equal(w.payload.titulo,'Currículum: Electricista residencial');
 const {cv,carta}=w.payload.datos;
 assert.equal(cv.nombre,'Ana Mora');assert.equal(cv.correo,'ana@example.com');assert.equal(cv.idioma,'es');
 assert.equal(cv.titular,'Electricista residencial');assert.equal(cv.resumen,base.resumen);
 assert.equal(cv.experiencia.length,2);assert.equal(cv.experiencia[0].organization,'Electro Rápido');
 assert.equal(cv.educacion[0].title,'Técnico en electricidad');assert.deepEqual(cv.idiomas,['Español nativo','inglés básico']);
 assert.ok(cv.habilidades.includes('lectura de planos'));assert.equal(typeof carta.apertura,'string');
});

test('apply: another session or the document limit fail cleanly',async()=>{
 conServidor({db:dbFalsa({userId:'otra'})});
 assert.equal((await applyConfirmed({tool:'redactar_cv',input:base},ctxDe(cliente))).ok,false);
 conServidor({db:dbFalsa({userId:'u-cliente',error:{message:'cv_documents_limit'}})});
 const r=await applyConfirmed({tool:'redactar_cv',input:base},ctxDe(cliente));
 assert.equal(r.ok,false);assert.match(r.error,/máximo/);
});

test('a resume or a letter saved twice with the same card is one document',async()=>{
 for(const [tool,input,tipo] of [['redactar_cv',{titular:'Cocinera',resumen:'Cocino desde hace 5 años.',experiencia:'Cocinera en Soda Prueba',educacion:'',habilidades:'',idiomas:''},'cv'],['redactar_carta',{puesto:'Cocinera',lugar_trabajo:'',destinatario:'',carta:'Tengo 5 años de cocinar en restaurantes pequeños y me encargo de las compras, la limpieza y el menú de cada semana.\n\nMe gustaría trabajar con ustedes porque busco un puesto fijo cerca de mi casa y puedo empezar de inmediato, también los fines de semana.'},'carta']]){
  /* The table with its key, and the read that only sees one's own rows. */const filas=new Map(),ajenas=new Set(),db=dbFalsa({userId:cliente.id,tablas:{profiles:{full_name:'Ana Prueba'}}}),de=db.from;let vuelta=0;
  db.from=t=>{const q=de(t);if(t!=='cv_documents')return q;q.insert=async p=>{vuelta++;const id=p.id??`x${vuelta}`;if(filas.has(id)||ajenas.has(id))return {data:null,error:{code:'23505',message:'duplicate key'}};filas.set(id,p);return {data:null,error:null};};
   const f={};q.eq=(k,v)=>{f[k]=v;return q;};q.maybeSingle=async()=>{const x=filas.get(f.id);return {data:x&&x.tipo===f.tipo?{id:f.id}:null,error:null};};return q;};
  conServidor({db});const ctx=ctxDe(cliente),r=await proponer(tool,{...input,id:'no-es-una-llave'},ctx),card=r.card;assert.ok(card,JSON.stringify(r));assert.match(card.input.id,/^[0-9a-f-]{36}$/,tool);
  const a=await applyConfirmed({tool,input:card.input},ctx),b=await applyConfirmed({tool,input:card.input},ctx);assert.equal(a.ok,true,JSON.stringify(a));assert.deepEqual(b,a);assert.equal(filas.size,1);
  /* Another draft is another document, and the key of somebody else is not «saved». */const otra=(await proponer(tool,input,ctx)).card;assert.notEqual(otra.input.id,card.input.id);assert.equal((await applyConfirmed({tool,input:otra.input},ctx)).ok,true);assert.equal(filas.size,2);
  const suya='00000000-0000-4000-8000-000000000009';ajenas.add(suya);assert.equal((await applyConfirmed({tool,input:{...card.input,id:suya}},ctx)).ok,false);assert.equal([...filas.values()].every(x=>x.tipo===tipo),true);
 }
});
