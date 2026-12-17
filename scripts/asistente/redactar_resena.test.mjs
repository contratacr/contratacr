// Run: node --test scripts/asistente/redactar_resena.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {getTool,proponer,applyConfirmed,parseCalls,toolsFor,ctxDe,cliente,visitante} from './_crear-helpers.mjs';

const base={destino:'Juan Pérez',experiencia:'Me arregló una fuga, llegó a tiempo pero dejó sucio',estrellas:'4',texto:'Juan llegó a la hora acordada y arregló la fuga del baño. El trabajo quedó bien, aunque al final dejó algo de suciedad.'};

test('redactar_resena: live, signed_in, draft only (never publishes)',async()=>{
 const t=getTool('redactar_resena');
 assert.equal(t.status,'live');assert.equal(t.auth,'signed_in');assert.equal(t.write,false);assert.equal(t.apply,undefined);
 assert.ok(!toolsFor({user:visitante}).some(x=>x.name==='redactar_resena'));
 assert.equal((await applyConfirmed({tool:'redactar_resena',input:base},ctxDe(cliente))).ok,false,'no write path');
});

test('propose returns a copyable draft with the rating; the person posts it',async()=>{
 const r=await proponer('redactar_resena',base,ctxDe(cliente));
 assert.equal(r.kind,'draft');assert.equal(r.copyLabel,'Copiar reseña');
 assert.match(r.title,/Juan Pérez.*publíquela usted/);
 assert.equal(r.text,base.texto+'\n\nCalificación: 4 de 5 estrellas.');
 assert.equal(r.href,'/pautas-de-resenas');
 const sinTexto=await proponer('redactar_resena',{...base,texto:'',estrellas:''},ctxDe(cliente));
 assert.equal(sinTexto.text,base.experiencia,'falls back to her own words');
});

test('validation: too little to go on asks; missing required fields are dropped',async()=>{
 assert.equal((await proponer('redactar_resena',{...base,experiencia:'bien',texto:''},ctxDe(cliente))).kind,'question');
 assert.equal(parseCalls({tool_calls:[{name:'redactar_resena',arguments:{destino:'Juan'}}]},toolsFor({user:cliente})).length,0);
 assert.equal((await proponer('redactar_resena',base,ctxDe(visitante))).kind,'answer','visitor refused');
});
