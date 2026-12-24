import test from 'node:test';
import assert from 'node:assert/strict';
import {ctxDe,pro} from './_crear-helpers.mjs';
import {conversar} from './_flujos.mjs';
const motor=await import('../../src/lib/asistente/flujos/motor.ts');
const cv=(await import('../../src/lib/asistente/flujos/documentos/cv.ts')).default;
const {resumenSimple}=await import('../../src/lib/asistente/flujos/documentos/cv.ts');
const {sinRepetir}=await import('../../src/lib/asistente/flujos/documentos/afirmaciones.ts');
const {listaDicha}=await import('../../src/lib/asistente/flujos/documentos/historia.ts');
const {servidorDeDocumentos}=await import('../../src/lib/asistente/flujos/documentos/servidor.ts');
Object.assign(servidorDeDocumentos,{cuenta:async()=>({nombre:'Ana Solís',correo:'ana@example.com',telefono:'88880000',ubicacion:'Atenas',enlace:''}),ultimoCv:async()=>null});
// Seen in a browser on the test site, 2026-12-23.
test('«no, solo ese» closes the jobs, however it is said',async()=>{
 for(const no of ['no, solo ese','Solo ese','no, solo tuve ese','no he tenido otro','no, ningún otro','solo esa','just that one']){
  const c=conversar(motor,cv,ctxDe(pro));await c.abre('Hacer mi currículum');await c.dice('cajera');
  await c.dice('cajera en el Mega Super de Alajuela de 2019 a 2021, atendía la caja');
  assert.match(c.ultima.text,/otro trabajo/i,c.ultima.text);await c.dice(no);
  assert.match(c.ultima.text,/estudi/i,`${no} → ${c.ultima.text}`);assert.doesNotMatch(c.ultima.text,/no entend/i);
 }
});
test('a skill keeps its first word',()=>{
 assert.deepEqual(listaDicha('manejo de caja, soy puntual'),['Manejo de caja','Soy puntual']);
 assert.deepEqual(listaDicha('manejo Excel y Word').map(x=>x.toLowerCase()),['excel','word']);
});
test('the letter says each fact once',()=>{
 assert.deepEqual(sinRepetir(['Le escribo por el puesto de recepcionista.','Atendí clientes durante dos años en una tienda de ropa. Atendí clientes dos años en una tienda de ropa. Me gusta atender gente.']),
  ['Le escribo por el puesto de recepcionista.','Atendí clientes durante dos años en una tienda de ropa. Me gusta atender gente.']);
 const distintas=['Trabajé 2 años en una bodega. Trabajé 3 años en una bodega. Muchas gracias por su tiempo.'];assert.deepEqual(sinRepetir(distintas),distintas);
});
test('what they are is said with «soy»',()=>{
 assert.equal(resumenSimple({puesto:'Cajera',habilidades:['Manejo de caja','Puntual']},false),'Busco trabajo como cajera. Entre mis habilidades está manejo de caja. Soy puntual.');
});
