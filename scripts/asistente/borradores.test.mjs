// Round 140: the four drafting tools kept only what the model reads to choose them; the answer is always the manual tool.
// Run: node --test scripts/asistente/borradores.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {getTool,proponer,applyConfirmed,toolsFor,ctxDe,pro,visitante} from './_crear-helpers.mjs';

const CASOS=[['redactar_cv','signed_in','/dashboard/profesional?tab=cv&nuevo=1',{titular:'Mesero'}],['redactar_carta','signed_in','/dashboard/profesional?tab=carta&nuevo=1',{puesto:'Recepcionista',carta:'x'}],
 ['redactar_resena','signed_in','/buscar',{destino:'Acme',experiencia:'bien'}],['configurar_perfil','professional','/dashboard/profesional?tab=profile',{tema:'descripcion',contenido:'Soy electricista'}]];

test('the four are still offered to who could use them, with their parameters',()=>{
 for(const [id,auth] of CASOS){const t=getTool(id);
  assert.equal(t.status,'live');assert.equal(t.auth,auth);assert.equal(t.write,false);assert.ok(t.description.length>40&&Object.keys(t.parameters.properties).length);
  assert.ok(!toolsFor({user:visitante}).some(x=>x.name===id));assert.ok(toolsFor({user:pro}).some(x=>x.name===id),id);}
});
test('each answers with its manual tool, with the flows off and on, and nothing is saved',async()=>{
 const antes=process.env.ASISTENTE_FLUJOS;
 try{for(const flujos of ['','on']){process.env.ASISTENTE_FLUJOS=flujos;
  for(const [id,,ruta,input] of CASOS){
   const r=await proponer(id,input,ctxDe(pro));
   assert.equal(r.kind,'answer',`${id} ${flujos}`);assert.ok(r.href.endsWith(ruta),`${id} ${r.href}`);
   assert.equal((await applyConfirmed({tool:id,input},ctxDe(pro))).ok,false);
 }}}finally{process.env.ASISTENTE_FLUJOS=antes??'';}
});
