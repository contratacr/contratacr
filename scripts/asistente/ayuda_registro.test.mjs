// Run: node --test scripts/asistente/ayuda_registro.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {getTool,proponer,applyConfirmed,parseCalls,toolsFor,ctxDe,cliente,pro,visitante} from './_crear-helpers.mjs';

test('ayuda_registro: live, public, never writes',async()=>{
 const t=getTool('ayuda_registro');
 assert.equal(t.status,'live');assert.equal(t.auth,'public');assert.equal(t.write,false);assert.equal(t.apply,undefined);
 assert.ok(toolsFor({user:visitante}).some(x=>x.name==='ayuda_registro'));
 assert.equal((await applyConfirmed({tool:'ayuda_registro',input:{tema:'elegir',negocio:''}},ctxDe(cliente))).ok,false);
});

test('unified sign-up: «Busco servicios» and «Ofrezco servicios» link to the right step',async()=>{
 const elegir=await proponer('ayuda_registro',{tema:'elegir',negocio:''},ctxDe(visitante));
 assert.equal(elegir.kind,'answer');assert.equal(elegir.href,'/registro');
 assert.match(elegir.text,/"Busco servicios".*"Ofrezco servicios"/);
 const cli=await proponer('ayuda_registro',{tema:'registrarse_cliente',negocio:''},ctxDe(visitante));
 assert.equal(cli.href,'/registro/cliente');assert.equal(cli.ctaLabel,'Busco servicios');
 const prof=await proponer('ayuda_registro',{tema:'registrarse_profesional',negocio:''},ctxDe(visitante));
 assert.equal(prof.href,'/registro/profesional');assert.match(prof.text,/Nombre comercial o de su negocio/);
 const negocio=await proponer('ayuda_registro',{tema:'registrarse_profesional',negocio:'Soda La Esquina'},ctxDe(visitante));
 assert.equal(negocio.href,'/registro/profesional?negocio=1','focuses the business field');assert.match(negocio.text,/Soda La Esquina/);
 assert.ok(!/empresa/i.test(prof.text+negocio.text+elegir.text),'«negocio», never «empresa»');
});

test('login, password and signed-in variants; English prefix',async()=>{
 assert.equal((await proponer('ayuda_registro',{tema:'iniciar_sesion',negocio:''},ctxDe(visitante))).href,'/login');
 assert.equal((await proponer('ayuda_registro',{tema:'recuperar_contrasena',negocio:''},ctxDe(visitante))).href,'/olvide-contrasena');
 assert.match((await proponer('ayuda_registro',{tema:'registrarse_profesional',negocio:''},ctxDe(cliente))).href,/mode=offer/);
 assert.match((await proponer('ayuda_registro',{tema:'registrarse_profesional',negocio:''},ctxDe(pro))).text,/ya ofrece/);
 assert.equal((await proponer('ayuda_registro',{tema:'registrarse_cliente',negocio:''},{...ctxDe(visitante),locale:'en'})).href,'/en/registro/cliente');
});

test('validation: unknown topic is dropped',()=>{
 const offered=toolsFor({user:visitante});
 assert.equal(parseCalls({tool_calls:[{name:'ayuda_registro',arguments:{tema:'hackear'}}]},offered).length,0);
 assert.equal(parseCalls({tool_calls:[{name:'ayuda_registro',arguments:{tema:'elegir'}}]},offered).length,1,'negocio optional');
});
